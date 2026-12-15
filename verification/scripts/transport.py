"""Offline byte checks for the fixed MusePot sample. No space access."""
import base64
import hashlib
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CHUNK = 24576  # 32768 Base64 characters
LIMIT = 16 * 1024 * 1024


def require(condition, message):
    if not condition:
        raise ValueError(message)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def suite_hash():
    sources = ['version.json', 'verification/fixtures/input.json', 'verification/scenarios/cases.json',
               'verification/expected/results.json', 'verification/scripts/verify.mjs',
               'verification/scripts/sidechat.py', 'verification/scripts/transport.py',
               'verification/reports/README.md']
    return sha(b''.join(hashlib.sha256((ROOT / s).read_bytes()).digest() for s in sources))


def manifest(data):
    return dict(size=len(data), sha256=sha(data),
                chunks=[sha(data[i:i+CHUNK]) for i in range(0, len(data), CHUNK)])


def upload(sample):
    tables = {k: sample[k] for k in ('tables', 'format', 'version')}
    raw = json.dumps(tables, ensure_ascii=False, separators=(',', ':')).encode()
    files = {f['id']: base64.b64decode(f['base64'], validate=True) for f in sample['files']}
    for f in sample['tables']['files']:
        data = files[f['id']]
        require(len(data) == f['size'] and sha(data) == f['sha256'], '输入文件与表不符')
    index = dict(tablesSha256=sha(raw), files={key: manifest(b) for key, b in files.items()})
    return raw, files, index, sha(json.dumps(index, sort_keys=True, separators=(',', ':')).encode())


def split(data, key, meta):
    parts = manifest(data)['chunks']
    for i, digest in enumerate(parts):
        yield dict(**meta, id=key, index=i+1, total=len(parts), sha256=digest,
                   base64=base64.b64encode(data[i*CHUNK:(i+1)*CHUNK]).decode())


def accept(index, received, part):
    key, i = part['id'], part['index']
    hashes = index[key]['chunks']
    require(type(i) is int and 1 <= i <= len(hashes) and part['total'] == len(hashes), '分片编号不匹配')
    data = base64.b64decode(part['base64'], validate=True)
    require(sha(data) == part['sha256'] == hashes[i-1], '分片摘要冲突')
    bucket = received.setdefault(key, {})
    duplicate = i in bucket
    bucket[i] = data
    return dict(id=key, index=i, sha256=part['sha256'], duplicate=duplicate,
                missing=[n for n in range(1, len(hashes)+1) if n not in bucket])


def assemble(spec, parts):
    require(set(parts) == set(range(1, len(spec['chunks'])+1)), '仍有缺片，禁止提交')
    data = b''.join(parts[n+1] for n in range(len(parts)))
    require(manifest(data) == spec, '文件大小或总摘要不符')
    return data


def check_manifest(spec):
    require(type(spec['size']) is int and 0 < spec['size'] <= LIMIT and
            len(spec['chunks']) == (spec['size']+CHUNK-1)//CHUNK, '样本分片清单超限或不完整')


def download(key, spec, read):
    check_manifest(spec)
    received = {}
    for i in range(1, len(spec['chunks'])+1):
        part = read(f'{key}-{i}')
        require(part['id'] == key and part['index'] == i, '回读分片错位')
        accept({key: spec}, received, part)
    return assemble(spec, received[key])


def check_acks(record, sample):
    _, _, index, digest = upload(sample)
    require(record['manifestSha256'] == digest and record['tablesSha256'] == index['tablesSha256'],
            '导入清单或数据表不属于本轮样本')
    missing = {key: list(range(1, len(spec['chunks'])+1)) for key,spec in index['files'].items()}
    for ack in record['acks']:
        key, i = ack['id'], ack['index']
        require(key in missing and type(i) is int and 1 <= i <= len(index['files'][key]['chunks']), '无效的分片确认')
        duplicate = i not in missing[key]
        if not duplicate:
            missing[key].remove(i)
        require(ack['sha256'] == index['files'][key]['chunks'][i-1] and ack['duplicate'] is duplicate and
                ack['missing'] == missing[key] and all(type(n) is int for n in ack['missing']),
                '分片确认、缺片或去重不符')
    return {key: parts for key,parts in missing.items() if parts}


def check_import(record, sample, snapshot):
    require(not check_acks(record, sample), '仍有缺片，禁止提交')
    rounds = record['commits']
    require([r['importRound'] for r in rounds] == [1, 2] and
            all(type(r['importRound']) is int and r['committed'] is True for r in rounds), '须有两轮独立提交')
    mapping = rounds[0]['idMap']
    require(mapping == rounds[1]['idMap'], '重复导入改变 ID 映射')
    for table, rows in sample['tables'].items():
        saved = snapshot['tables'][table]
        require(len(rows) == len(saved), '回读表行数不符 '+table)
        if not rows:
            continue
        ids = mapping[table]
        require(set(ids) == {r['id'] for r in rows} and len(set(ids.values())) == len(rows) and
                set(ids.values()) == {r['id'] for r in saved}, 'ID 映射不完整 '+table)
        targets = {r['id']: r for r in saved}
        for row in rows:
            for field, foreign in [('project_id','projects'), ('outline_id','outline_nodes'), ('chosen','takes'),
                                   ('shot_id','shots'), ('file','files'), ('canvas_id','canvases'),
                                   ('from_id','canvas_nodes'), ('to_id','canvas_nodes'),
                                   ('cover','files'), ('owner_id','projects')]:
                if field in row:
                    expected = mapping[foreign][row[field]] if row[field] else row[field]
                    require(targets[ids[row['id']]][field] == expected, '关联错位 '+field)
            if table == 'assets':
                require(targets[ids[row['id']]]['files'] == [mapping['files'][f] for f in row['files']],
                        '素材原件错位')
    return mapping['projects'][sample['tables']['projects'][0]['id']]


def rehearse(sample):
    _, files, index, digest = upload(sample)
    received = {}
    count = 0
    for key, data in files.items():
        parts = list(split(data, key, {}))
        first = parts[0]
        require(accept(index['files'], received, first)['missing'], '首片应有缺片')
        require(accept(index['files'], received, first)['duplicate'], '重复片未识别')
        for operation in (lambda: assemble(index['files'][key], received[key]),
                          lambda: accept(index['files'], received, dict(first, base64='AAAA'))):
            try:
                operation()
            except ValueError:
                continue
            raise ValueError('未拦截缺片或冲突片')
        for part in reversed(parts[1:]):
            accept(index['files'], received, part)
        require(assemble(index['files'][key], received[key]) == data, '重组错误')
        count += len(parts)
    raw = json.dumps(sample, ensure_ascii=False).encode()
    chunks = {'B01-'+str(p['index']): p for p in split(raw,'B01',{})}
    require(download('B01', manifest(raw), chunks.get) == raw, '分片回读错误')
    return dict(source='offline-only', files=len(files), chunks=count, manifestSha256=digest,
                checks=['missing', 'duplicate', 'conflict', 'resume', 'reassemble', 'readback'])
