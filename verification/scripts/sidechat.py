"""Private side-chat utility. Reads local attachments, never connects to a space."""
import base64
import hashlib
import json
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def load(path):
    return json.loads(path.read_bytes())


def sha(data):
    return hashlib.sha256(data).hexdigest()


def require(condition, message):
    if not condition:
        raise ValueError(message)


def prepare(plan, folder, meta):
    raw = (ROOT / 'docs/reference-data.json').read_bytes()
    require(sha(raw) == plan['input']['sha256'], '样本文件摘要不符')
    sample = json.loads(raw)
    folder.mkdir(exist_ok=False)

    def write(name, data):
        (folder / name).write_text(json.dumps({**meta, **data}, ensure_ascii=False), encoding='utf-8')

    write('tables.json', {'tables': sample['tables'], 'format': sample['format'], 'version': sample['version']})
    for i, file in enumerate(sample['files']):
        encoded = file['base64']
        chunks = [encoded[j:j+32768] for j in range(0, len(encoded), 32768)]
        for j, chunk in enumerate(chunks):
            write(f'file-{i+1}-{j+1}.json', {'id': file['id'], 'index': j+1, 'total': len(chunks), 'base64': chunk})
    # Never send the expected answers, code, or any local secrets to the space.
    schema = {key: list(fields) for key, fields in load(ROOT/'verification/expected/results.json').items()
              if key not in ('B01','B07')}
    write('operations.json', {'cases': plan['cases'], 'input': plan['input'], 'observedKeys': schema})


def baseline(snapshot):
    tables = snapshot['tables']
    shots = sorted(tables['shots'], key=lambda row: row['sort'])
    versions = {row['shot_id']: row for row in tables['takes']}
    files = {f['id']: sha(base64.b64decode(f['base64'], validate=True)) for f in snapshot['files']}
    require(len(files) == len(tables['files']) == len(snapshot['files']), '文件表与回读原件不符')
    require(set(files) == {f['id'] for f in tables['files']}, '原件与记录标识不符')
    require([s['sort'] for s in shots] == list(range(1,7)), '镜头序号缺失或重复')
    return dict(projects=len(tables['projects']), scenes=len(tables['outline_nodes']), assets=len(tables['assets']),
                files=len(files), versions=len(tables['takes']), seconds=[s['duration'] for s in shots],
                chosen=[s['sort'] for s in shots if s.get('chosen') == versions[s['id']]['id']],
                hashes=[files[versions[s['id']]['file']] for s in shots])


def archive(path, project_id, marker):
    # This limit only applies to the small, fixed verification sample.
    with zipfile.ZipFile(path) as z:
        names = z.namelist()
        require(len(set(names)) == len(names) <= 256 and sum(i.file_size for i in z.infolist()) <= 16*1024*1024,
                '固定样本 ZIP 重名或超限')
        entries = {name: z.read(name) for name in names}
    m = json.loads(entries['manifest.json'])
    project = json.loads(entries['01-project/project.json'])['project']
    invalid = sum(f['path'] not in entries or len(entries[f['path']]) != f['size'] or
                  sha(entries[f['path']]) != f['sha256'] for f in m['files'])
    media = {k for k in entries if k.startswith('07-media/') and not k.endswith('/')}
    originals = [f['sha256'] for f in load(ROOT/'docs/reference-data.json')['tables']['files']]
    same = sorted(sha(entries[k]) for k in media) == sorted(originals)
    graph = json.loads(entries['05-canvas/001/nodes.json'])
    edges = json.loads(entries['05-canvas/001/edges.json'])
    types = {row['id']: row['type'] for row in graph}
    return dict(format=m['format'], version=m['version'], projectMatches=m['projectId'] == project_id == project['id'],
                shots=len(json.loads(entries['04-storyboard/shots.json'])), nodes=len(graph),
                edges=len(edges), directions=[[types[e['from_id']],types[e['to_id']]] for e in edges],
                originalsMatch=same and media == {f['path'] for f in m['files']}, pending=m['pending'],
                files=len(m['files']), invalidFiles=invalid, missing=len(m['missing']),
                foreignContent=any(marker.encode() in data for data in entries.values()))


def collect(plan, folder, meta):
    def receipt(name):
        record = load(folder / (name+'.json'))
        require(all(record.get(k) == v for k,v in meta.items()), name+' 回执版本、目标、样本或运行编号不符')
        return record

    g = receipt('guard')
    guard = {k:g[k] for k in ('target','build','private','isolated','empty','dispatchDisabled','evidence')}
    audit = receipt('audit')
    require(audit['dispatchDisabled'] is True, '结束时未禁用派发')
    results = []
    for case in plan['cases']:
        key = case['id']
        r = receipt(key)
        blocked = r.get('blocked','')
        observed = r.get('observed')
        if not blocked:
            if key == 'B01':
                observed = baseline(r['snapshot'])
            if key == 'B07':
                observed = archive(folder/'project.zip', r['projectId'], plan['input']['marker'])
        results.append(dict(id=key, runId=r['runId'], evidence=r['evidence'], blocked=blocked, observed=observed))
    return dict(**meta, environment='muse-isolated', guard=guard, dispatchScope='application',
                dispatchCount=audit['dispatchCount'], platformDispatchCount=None, dispatchEvidence=audit['evidence'],
                results=results)


if __name__ == '__main__':
    if sys.argv[1:] == ['selftest']:
        sample = ROOT/'docs/reference-data.json'
        config = load(ROOT/'verification/fixtures/input.json')
        expected = load(ROOT/'verification/expected/results.json')
        require(sha(sample.read_bytes()) == config['sha256'], '样本文件摘要不符')
        observed = baseline(load(sample))
        require(observed == expected['B01'], '固定样本与 B01 标准不符')
        print(json.dumps(dict(source='sample-only', shots=len(observed['seconds']),
                              seconds=sum(observed['seconds']), chosen=observed['chosen'],
                              files=observed['files'], sha256=config['sha256'])))
        sys.exit(0)
    if len(sys.argv) != 4 or sys.argv[1] not in ('prepare','collect'):
        sys.exit('用法 python3 verification/scripts/sidechat.py selftest 或 prepare|collect 计划.json 目录')
    plan = load(Path(sys.argv[2]))
    require(plan['environment']=='muse-isolated' and plan['revision']==load(ROOT/'version.json')['revision']
            and plan['input']==load(ROOT/'verification/fixtures/input.json')
            and plan['cases']==load(ROOT/'verification/scenarios/cases.json'), '计划不是当前版本的隔离验证计划')
    meta = {k:plan[k] for k in ('revision','suite','target','build','runId')}
    meta['sampleSha256'] = plan['input']['sha256']
    if sys.argv[1]=='prepare':
        prepare(plan, Path(sys.argv[3]), meta)
    else:
        print(json.dumps(collect(plan, Path(sys.argv[3]), meta), ensure_ascii=False, indent=2))
