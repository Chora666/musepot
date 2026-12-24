"""Private paired migration rehearsal. Input is a fresh prepare.mjs staging directory."""
from pathlib import Path
from hashlib import sha256
from zipfile import ZipFile, ZIP_DEFLATED
import json, sys

here = Path(__file__).resolve().parent
src, dest = map(Path, sys.argv[1:3])
dest.mkdir(exist_ok=False)
stage = src/'acceptance'
files = {p.relative_to(stage).as_posix():p.read_bytes() for p in (stage/'host').rglob('*')
         if p.is_file() and not p.name.startswith('acceptance.')}
digest = lambda data: sha256(data).hexdigest()
files['binding.json'] = (stage/'binding.json').read_bytes()
assert files['binding.json'] == files['host/binding.json']
for f in ['mock.mjs','capture.mjs','check.mjs','host/client/src/App.tsx','host/server/src/actions.ts']:
    if f=='mock.mjs':
        text=(stage/f).read_text().replace("'other':'offline'","'musepot-train-target':'musepot-train-source'")
    else:
        text=(here/Path(f).name).read_text()
    if f.endswith('actions.ts'):
        lab=files[f].decode()
        services=lab[lab.index('  verifyServices:'):lab.index('  transition:')]
        services=services.replace('灯塔末班船 · 联测','晚班列车').replace('灯塔远景','小雨摊开手里的车票。')
        services=services.replace('seq,routes,history:', 'seq,routes,simulation:await simulate(ctx,deny),history:')
        assert 'simulation:await simulate' in services
        text=text.replace('  // VERIFY_SERVICES',services).replace('import {mediaRequest,','import {mediaProviders,mediaRequest,')
        text+='\n'+(here/'video2.inc').read_text()
    if f.endswith('App.tsx'):
        text=text.replace('const acks=[];', '''const {session}=await decode(api.suiteBegin({phrase:"启动一次后台验证"}));
  if(!session)throw Error("session");
  const acks=[];''').replace('api.suiteChunk({id:', 'api.suiteChunk({session,id:').replace('api.runSuite({phrase:', 'api.runSuite({session,phrase:')
        text=text.replace('await decode(api.suiteRead({kind,index}))','await decode(kind==="B07"?api.suiteExport({index}):api.suiteRead({kind,index}))')
        text=text.replace('maxWidth:820','color:"#181818",background:"#fff",maxWidth:820').replace('私有隔离验收','Video 2 私有隔离验收')
        text=text.replace('train-"+','v23probe-"+')
    if f=='check.mjs':
        text=text.replace('  const acks=[];',"""  const {session}=await act(b,'suiteBegin',{phrase:'启动一次后台验证'});
  assert.ok(session);
  const state=await act(b,'inspect');
  assert.equal(state.services.simulation.length,3);
  assert.equal(state.applicationAttempts,0);
  console.log(JSON.stringify(state.services.simulation));
  const acks=[];""").replace("'suiteChunk',{id:", "'suiteChunk',{session,id:").replace("'runSuite',{phrase:", "'runSuite',{session,phrase:")
        text=text.replace('  assert.equal(end.phase',"""  assert.equal(JSON.parse(end.report).blocked,null);
  assert.equal(end.phase""")
    files[f]=text.replace('musepot-train-','musepot-film23-').encode()
files['host/parts.sql']=b'CREATE TABLE mp_transfer_parts (\n  scope TEXT NOT NULL, digest TEXT NOT NULL, base64 TEXT NOT NULL,\n  PRIMARY KEY(scope,digest)\n);\n'
large='--media' in sys.argv
if large:
    from large import extend
    extend(files, Path(sys.argv[sys.argv.index('--media')+1]), dest)
files['inventory.json']=json.dumps({k[5:]:digest(v) for k,v in files.items() if k.startswith('host/')}).encode()
for name in ['MUSE-REPORT.json','docs/space-install.md','ACCEPTANCE.md','docs/video2-upgrade.md']:
    files[name]=(here.parents[3]/name).read_bytes()
assert all(b'/Users/' not in v and not k.startswith('/') and '..' not in k for k,v in files.items())
files['SHA256SUMS']=''.join(f'{digest(v)}  {k}\n' for k,v in sorted(files.items())).encode()
for k,v in files.items():
    p=dest/k
    p.parent.mkdir(parents=True,exist_ok=True)
    p.write_bytes(v)
if '--zip' in sys.argv:
    out=here.parents[4]/('MusePot-v1.0.23-Install-Large.zip' if large else 'MusePot-v1.0.23-Video2-Migration-Test.zip')
    with ZipFile(out,'x',ZIP_DEFLATED) as z:
        for k,v in sorted(files.items()):z.writestr(k,v)
    print(out.name,len(files),out.stat().st_size,digest(out.read_bytes()))
