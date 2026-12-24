"""Attach a fixed synthetic video to a fresh Video 2 rehearsal, never to the product."""
import base64
import hashlib
import json
import subprocess
from tempfile import TemporaryDirectory
from pathlib import Path


def sha(value):
    return hashlib.sha256(value).hexdigest()


def compact(obj):
    return json.dumps(obj, ensure_ascii=False, separators=(',', ':'))


def extend(files, movie, dest):
    here = Path(__file__).parent
    # STAGE is measured separately from the mounted acceptance overlay.
    with TemporaryDirectory() as tmp:
        subprocess.run(['node', here.parents[3]/'tools/space-source.mjs', 'stage', tmp], check=True)
        for path in Path(tmp).rglob('*'):
            if path.is_file():
                files['STAGE/'+path.relative_to(tmp).as_posix()] = path.read_bytes()
    sample = json.loads((here.parents[3]/'docs/reference-data.json').read_bytes())
    video = movie.read_bytes()
    assert sha(video) == '313278c16f779a366ec60d8081e4ddd74029c55e233b8ea9691f3f765b4cb1c4'
    rows = [dict(kind=k, id=v['id'], value=v) for k, table in sample['tables'].items() for v in table]
    clip = dict(sample['tables']['files'][0], id='trainclip', name='train.mp4', path='trainclip.mp4',
                mime='video/mp4', size=len(video), sha256=sha(video))
    rows.append(dict(kind='files', id=clip['id'], value=clip))
    parts = {}
    chunks = [(f['id'], base64.b64decode(f['base64'])) for f in sample['files']] + [(clip['id'], video)]
    for key, data in chunks:
        for index, pos in enumerate(range(0, len(data), 131072)):
            part = data[pos:pos+131072]
            encoded = base64.b64encode(part)
            digest = sha(encoded)
            parts[digest] = encoded.decode()
            rows.append(dict(kind='_parts', id=f'{key}:{index}', value=dict(id=key, index=index, sha=sha(part), stored=digest)))
    assert len(parts) == 41
    body = compact(rows)
    # The input file stays outside the host kit and has no space or owner binding.
    with Path(str(dest)+'.input.json').open('x') as out:
        out.write(compact(dict(body=body, parts=parts)))
    server = 'host/server/src/actions.ts'
    code = files[server].decode()
    def splice(start, stop, replacement):
        nonlocal code
        i = code.index(start)
        code = code[:i] + replacement + code[code.index(stop, i):]
    code = code.replace('installer,packWorkspace,', 'installer,packWorkspace,storedData,')
    code = code.replace('import {makeSuite}', 'import {makeSuite,proofRun}').replace('import {seed,','import {contract,seed,')
    code = code.replace('const meta={source,','const meta={source,session:{revision:scope.version,build:scope.build,target:scope.target,runId:await proofRun(scope.user),...contract},')
    code = code.replace('const records=JSON.parse(body);','''if(await digestString(body)!==expectedBody)throw Error();
  const records=JSON.parse(body).filter((r:Row)=>r.id!=="trainclip"&&!String(r.id).startsWith("trainclip:"));''')
    code = code.replace('const body=n(row.seq)>0?await readFixed(ctx,scope,text(row.body)):null;', '''const body=n(row.seq)>0?text(row.body):null;
      const stats=body?(await largeBody(ctx,scope,body)).stats:null;''').replace('seq:n(row.seq),ledgerSeq','stats,seq:n(row.seq),ledgerSeq')
    splice('  transfer:defineAction', '  extract:defineAction', '  largeTransfer,\n')
    splice('      const expected=await packWorkspace', '      const rows=await db.all<Row>(sql`UPDATE mp_installation SET state=\'active\'', '''      const [row]=await db.all<Row>(sql`SELECT body FROM mp_installation WHERE scope=${scope.user} AND state='locked' AND seq=1 AND delivery IS NULL`);
      if(!row)return fail(409);
      const data=await largeBody(ctx,scope,text(row.body));
      const raw=JSON.stringify({...JSON.parse(data.raw),source:peer,destination:scope.user});
      const grant={...scope,peer,approved:true,verified:true,permission:"restore" as const,splitMedia:true,sha256:await digestString(raw)};
      if((await host.verifyWorkspace(grant,raw)).status!==200)return fail(409);
''')
    code = code.replace('export const Actions=',(here/'large-server.inc').read_text().replace('FIXTURE_SHA',sha(body.encode()))+'\nexport const Actions=')
    files[server] = code.encode()
    client = 'host/client/src/App.tsx'
    code = files[client].decode().replace('export function App(){',(here/'large-client.inc').read_text()+'\nexport function App(){\n  const pin=useRef<HTMLInputElement>(null);')
    code = code.replace('仅固定参考项目和六份附件','固定参考项目、六张图和一段视频').replace('Video 2 私有隔离验收','大文件迁移安装联验')
    splice('        {scope?button(', '          {button("运行隔离验收"', '''        <input ref={input} type="file" accept=".json" aria-label="迁移文件"/>
        {!scope&&<input ref={pin} maxLength={64} placeholder="源端清单 SHA-256"/>}
        {button("导入或复核",()=>upload(input.current?.files?.[0],scope,pin.current?.value??"",setNote))}
        {button("下载迁移包",()=>download(setNote))}
        {!scope&&<>
          {button("验证重放拒绝",()=>replay(input.current?.files?.[0],pin.current?.value??""))}
''')
    files[client] = code.replace('导出项目原件','提取六图基线').encode()
    code = files['check.mjs'].decode()
    splice("  assert.equal((await act(a,'transfer'", "  assert.equal((await rpc(b)).data.recordCount", (here/'large-check.inc').read_text())
    code = code.replace("  assert.equal((await act(b,'transfer',{packet:raw})).status,409);",
                        "  assert.equal((await act(b,'largeTransfer',{op:'restore',raw})).status,409);")
    code = code.replace("JSON.parse(raw).body,JSON.parse(copy).body", "JSON.parse(await packet(a)).body,JSON.parse(copy).body")
    code = code.replace("'transfer',{packet:f===a?'seed':raw}", "'largeTransfer',{op:'manifest'}")
    files['check.mjs'] = code.replace('44 rows, 6 files','80 rows, 7 files, 41 parts').encode()
    files['measure.mjs'] = (here/'measure.mjs').read_bytes()
    for path in [server, 'mock.mjs', 'capture.mjs']:
        files[path] = files[path].replace(b'musepot-film23-', b'musepot-load23-')

