"""Private side-chat utility. Reads local attachments, never connects to a space."""
import base64
import json
import sys
import zipfile
from datetime import datetime
from io import BytesIO
from pathlib import Path
from tempfile import NamedTemporaryFile

sys.dont_write_bytecode = True
from transport import (accept, check_acks, check_import, check_manifest, download, rehearse,
                       require, sha, split, suite_hash, upload)

ROOT = Path(__file__).resolve().parents[2]


def load(path):
    return json.loads(path.read_bytes())


def prepare(plan, folder, meta, native=False):
    raw = (ROOT / 'docs/reference-data.json').read_bytes()
    require(sha(raw) == plan['input']['sha256'], '样本文件摘要不符')
    sample = json.loads(raw)
    folder.mkdir(exist_ok=False)

    def write(name, data):
        (folder / name).write_text(json.dumps({**meta, **data}, ensure_ascii=False), encoding='utf-8')

    tables, files, index, digest = upload(sample)
    (folder/'tables.json').write_bytes(tables)
    write('begin.json', dict(manifest=index, manifestSha256=digest))
    if native:
        (folder/'native').mkdir(mode=0o700)
    for i, (key, data) in enumerate(files.items(), 1):
        if native:
            (folder/'native'/f'file-{i}.bin').write_bytes(data)
        for part in split(data, key, {'manifestSha256': digest}):
            write(f'file-{i}-{part["index"]}.json', part)
    # Never send the expected answers, code, or any local secrets to the space.
    schema = {key: list(fields) for key, fields in load(ROOT/'verification/expected/results.json').items()
              if key not in ('B01','B07')}
    write('operations.json', {'cases': plan['cases'], 'input': plan['input'], 'observedKeys': schema})


def baseline(snapshot):
    tables = snapshot['tables']
    shots = sorted(tables['shots'], key=lambda row: row['sort'])
    versions = {row['shot_id']: row for row in tables['takes']}
    files = {f['id']: base64.b64decode(f['base64'], validate=True) for f in snapshot['files']}
    require(len(files) == len(tables['files']) == len(snapshot['files']), '文件表与回读原件不符')
    require(set(files) == {f['id'] for f in tables['files']}, '原件与记录标识不符')
    for f in tables['files']:
        require(sha(files[f['id']]) == f['sha256'] and len(files[f['id']]) == f['size'],
                '文件表大小或摘要不符')
    require([s['sort'] for s in shots] == list(range(1,7)), '镜头序号缺失或重复')
    return dict(projects=len(tables['projects']), scenes=len(tables['outline_nodes']), assets=len(tables['assets']),
                files=len(files), versions=len(tables['takes']), seconds=[s['duration'] for s in shots],
                chosen=[s['sort'] for s in shots if s.get('chosen') == versions[s['id']]['id']],
                hashes=[sha(files[versions[s['id']]['file']]) for s in shots])


def archive(path, project_id, marker):
    # This limit only applies to the small, fixed verification sample.
    with zipfile.ZipFile(path) as z:
        names = z.namelist()
        require(len(set(names)) == len(names) <= 256 and sum(i.file_size for i in z.infolist()) <= 16*1024*1024,
                '固定样本 ZIP 重名或超限')
        entries = {name: z.read(name) for name in names}
    m = json.loads(entries['manifest.json'])
    require(entries['manifest.sha256'].decode().strip() == sha(entries['manifest.json']), '清单摘要不符')
    docs = set(entries) - {'manifest.json','manifest.sha256'} - {f['path'] for f in m['files']}
    require(docs == set(m['documents']) | {'README.md'} == set(m['documentHashes']) and
            all(m['documentHashes'][k] == dict(size=len(entries[k]), sha256=sha(entries[k])) for k in docs),
            '项目文档清单、大小或摘要不符')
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


def readiness(platform, roles, plan):
    required = {'business','inspect','begin','putChunk','commit','read','export','audit'}
    problems = ['role.'+r for r in sorted(required - set(roles.values()))]
    for action in platform.get('actions', []) if roles else []:
        properties = action['schema'].get('properties')
        if isinstance(properties, dict) and 'probeChallenge' in properties:
            problems.append('probe-only.' + action['name'])
    if not set(roles.values()) <= required | {'inject'}:
        problems.append('unclassified-action')
    for key, expected in [('kind','fullstack'),('shared',False),('slugAlias',plan['target']),
                          ('connectors',[]),('publicWebRead',False),('externalDispatch',False)]:
        value = platform.get(key)
        if type(value) is not type(expected) or value != expected:
            problems.append(key)
    for key in ('storageAlias','buildSource','isolationEvidence'):
        value = platform.get(key)
        if not isinstance(value, str) or value.strip().lower() in ('','unknown','null','n/a'):
            problems.append(key)
    try:
        created = datetime.fromisoformat(str(platform.get('createdAt')).replace('Z','+00:00'))
        if not created.tzinfo or created > datetime.fromisoformat(plan['createdAt'].replace('Z','+00:00')):
            problems.append('createdAt')
    except (TypeError, ValueError):
        problems.append('createdAt')
    return problems


def collect(plan, folder, meta, mode, key=None, source=None):
    def receipt(name):
        path = folder / (name+'.json')
        require(not path.is_symlink() and path.is_file() and path.stat().st_size <= 1024*1024,
                name+' 缺少原始回执或超限')
        data = path.read_bytes()
        record = json.loads(data)
        require(all(record.get(k) == v for k,v in meta.items()), name+' 回执版本、目标、样本或运行编号不符')
        return record, sha(data)

    def actions(profile):
        rows = profile['actions']
        require(rows and all(isinstance(a['name'], str) and a['name'].strip() and
                             isinstance(a['schema'], dict) and a['schema'] for a in rows), '动作缺少名称或 schema')
        require(len(set(a['name'] for a in rows)) == len(rows), '动作名重复')
        return {a['name']: a['role'] for a in rows}

    if mode == 'readiness':
        # A missing platform attachment must not conceal a missing guard.
        # Existing malformed or mismatched originals still fail verification.
        absent = [name for name in ('platform','guard')
                  if not (folder / (name+'.json')).exists() and not (folder / (name+'.json')).is_symlink()]
        platform = {} if 'platform' in absent else receipt('platform')[0]
        try:
            roles = actions(platform)
        except (ValueError, KeyError, TypeError):
            roles = {}
        missing = [name+'.json' for name in absent] + readiness(platform, roles, plan)
        if not roles:
            missing.append('actions.schema')
        try:
            guard, _ = receipt('guard')
        except (ValueError, KeyError, TypeError):
            guard = {}
        for key in ('private','isolated','empty','dispatchDisabled'):
            if guard.get(key) is not True:
                missing.append('guard.'+key)
        try:
            collect(plan, folder, meta, 'preflight')
        except (ValueError, KeyError, TypeError):
            missing.append('preflight')
        return dict(scope='diagnostic-only', blockers=missing)
    platform, inventory = receipt('platform')
    roles = actions(platform)
    problems = readiness(platform, roles, plan)
    require(not problems, '平台预检缺项或冲突 ' + ', '.join(problems))
    sample = load(ROOT / 'docs/reference-data.json')
    sequence = 0
    logs = set()

    def event(name, allowed):
        nonlocal sequence
        row, digest = receipt(name)
        require(row['inventorySha256'] == inventory and type(row['seq']) is int and row['seq'] > sequence
                and roles.get(row['action']) in allowed and isinstance(row['log'], str) and row['log'].strip(),
                name+' 动作、日志、顺序或清单绑定错误')
        require(row['log'].strip() not in logs, name+' 动作日志重复')
        logs.add(row['log'].strip())
        sequence = row['seq']
        proof = {k: row[k] for k in ('action','seq','log')}
        return row, dict(**proof, receiptSha256=digest)

    g, evidence = event('guard', {'inspect'})
    require(g['storageAlias'] == platform['storageAlias'] and
            all(g[k] is True for k in ('private','isolated','empty','dispatchDisabled')) and
            set(sample['tables']) <= set(g['counts']) and
            all(type(value) is int and value == 0 for value in g['counts'].values()),
            '未核实隔离、空库或禁止派发')
    guard = {k:g[k] for k in ('target','build','private','isolated','empty','dispatchDisabled')}
    guard.update(evidence=evidence, inventorySha256=inventory)
    if mode == 'preflight':
        return guard
    if mode == 'receive':
        row, _ = event(key, {'export'} if key == 'B07' else {'read'})
        spec = row['artifact']
        check_manifest(spec)
        if source:
            source = Path(source)
            require(source.is_file() and source.stat().st_size <= 1024*1024, '缺少完整输出或超限')
            raw = source.read_bytes()
            part = json.loads(raw)
            require(isinstance(part, dict) and all(part.get(k) == v for k,v in meta.items()) and part['id'] == key,
                    '回读分片不属于本轮文件')
            accept({key: spec}, {}, part)
            dest = folder/f"{key}-{part['index']}.json"
            if dest.exists():
                require(not dest.is_symlink() and load(dest) == part, '已有分片冲突')
            else:
                with NamedTemporaryFile(dir=folder, delete=False) as f:
                    f.write(raw)
                Path(f.name).replace(dest)
        missing = [i for i in range(1,len(spec['chunks'])+1) if not (folder/f'{key}-{i}.json').exists()]
        if not missing:
            download(key, spec, lambda name: receipt(name)[0])
        return dict(id=key, complete=not missing, missing=missing)
    if mode == 'pending':
        progress, _ = event('progress', {'putChunk','read'})
        missing = check_acks(progress, sample)
        return dict(runId=meta['runId'], complete=not missing, missing=missing)

    results = []
    project = None
    for case in plan['cases']:
        key = case['id']
        r, proof = event(key, {'export'} if key == 'B07' else {'read'})
        blocked = r.get('blocked','')
        observed = r.get('observed')
        if blocked:
            require(isinstance(blocked, str) and observed is None and 'artifact' not in r, '受限回执含实测')
        elif key in ('B01','B07'):
            data = download(key, r['artifact'], lambda name: receipt(name)[0])
            proof['artifactSha256'] = sha(data)
            if key == 'B01':
                require(r['readSession'] != r['writeSession'] and all(isinstance(r[k], str) and r[k].strip()
                        for k in ('readSession','writeSession')),
                        '需要新会话独立回读')
                imports, digest = receipt('import')
                require(imports['inventorySha256'] == inventory and roles.get(imports['action']) == 'commit'
                        and type(imports['seq']) is int and g['seq'] < imports['seq'] < r['seq']
                        and isinstance(imports['log'], str) and imports['log'].strip(), '导入回执错位')
                require(imports['log'].strip() not in logs, '导入动作日志重复')
                logs.add(imports['log'].strip())
                snapshot = json.loads(data)
                project = check_import(imports, sample, snapshot)
                proof['importSha256'] = digest
                observed = baseline(snapshot)
            else:
                require(project and r['projectId'] == project, '导出项目与 B01 不同')
                observed = archive(BytesIO(data), project, plan['input']['marker'])
        elif key in ('B08','B09'):
            require(roles.get(r['injectionAction']) == 'inject', '未声明隔离注入动作')
        results.append(dict(id=key, runId=r['runId'], evidence=proof, blocked=blocked, observed=observed))

    audit, audit_proof = event('audit', {'audit'})
    count = audit['dispatchCount']
    require(audit['dispatchDisabled'] is True and (count is None or
            (type(count) is int and count == 0 and audit['counter'] == 'durable-before-dispatch')),
            '派发计数异常或派发边界不明')
    formal, digest = receipt('formal')
    if formal.get('blocked'):
        release = dict(blocked=formal['blocked'], receiptSha256=digest)
    else:
        business = [a for a in platform['actions'] if a['role'] == 'business']
        by_name = lambda rows: sorted(rows, key=lambda a:a['name'])
        require(all(isinstance(formal[k], str) and formal[k].strip() for k in ('slugAlias','storageAlias','buildSource'))
                and formal['slugAlias'] != meta['target'] and formal['storageAlias'] != platform['storageAlias']
                and set(actions(formal).values()) == {'business'}
                and by_name(formal['actions']) == by_name(business), '正式版目标、存储、业务动作或临时入口异常')
        release = dict(target=formal['slugAlias'], receiptSha256=digest)
    return dict(**meta, environment='muse-isolated', guard=guard, dispatchScope='application',
                dispatchCount=count, platformDispatchCount=None, dispatchEvidence=audit_proof,
                release=release, results=results)


def main():
    if sys.argv[1:] in (['selftest'], ['rehearse']):
        sample = ROOT/'docs/reference-data.json'
        config = load(ROOT/'verification/fixtures/input.json')
        expected = load(ROOT/'verification/expected/results.json')
        require(sha(sample.read_bytes()) == config['sha256'], '样本文件摘要不符')
        observed = baseline(load(sample))
        require(observed == expected['B01'], '固定样本与 B01 标准不符')
        if sys.argv[1] == 'rehearse':
            print(json.dumps(rehearse(load(sample))))
            return
        print(json.dumps(dict(source='sample-only', suite=suite_hash(), shots=len(observed['seconds']),
                              seconds=sum(observed['seconds']), chosen=observed['chosen'],
                              files=observed['files'], sha256=config['sha256'])))
        sys.exit(0)
    receive = len(sys.argv) in (5,6) and sys.argv[1]=='receive' and sys.argv[4] in ('B01','B07')
    if not receive and (len(sys.argv) != 4 or sys.argv[1] not in ('prepare','native','collect','readiness','preflight','pending')):
        sys.exit('用法 python3 verification/scripts/sidechat.py selftest|rehearse 或 prepare|native|readiness|preflight|pending|collect 计划.json 目录 或 receive 计划.json 目录 B01|B07 [落盘文件]')
    plan = json.load(sys.stdin) if sys.argv[2]=='-' else load(Path(sys.argv[2]))
    require(plan['suite']==suite_hash() and plan['environment']=='muse-isolated' and plan['revision']==load(ROOT/'version.json')['revision']
            and plan['input']==load(ROOT/'verification/fixtures/input.json')
            and plan['cases']==load(ROOT/'verification/scenarios/cases.json'), '计划不是当前版本的隔离验证计划')
    require(sha((ROOT/'docs/reference-data.json').read_bytes()) == plan['input']['sha256'], '样本文件摘要不符')
    meta = {k:plan[k] for k in ('revision','suite','target','build','runId')}
    meta['sampleSha256'] = plan['input']['sha256']
    if sys.argv[1] in ('prepare','native'):
        prepare(plan, Path(sys.argv[3]), meta, sys.argv[1]=='native')
    else:
        result = collect(plan, Path(sys.argv[3]), meta, sys.argv[1], *sys.argv[4:])
        print(json.dumps(result, ensure_ascii=False, indent=2))
        if sys.argv[1] == 'readiness' and result['blockers']:
            sys.exit(2)
        if sys.argv[1] == 'pending' and not result['complete']:
            sys.exit(2)


if __name__ == '__main__':
    try:
        main()
    except (ValueError, KeyError, TypeError, OSError, zipfile.BadZipFile) as error:
        sys.exit('附件核验失败 ' + str(error))
