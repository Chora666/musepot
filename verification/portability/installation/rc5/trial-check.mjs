// Run from the extracted kit. The same RPC and SQLite queries are used on both opens.
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fixture} from './mock.mjs';
assert.deepEqual(process.argv.slice(2),['hatch','offline','--product']);
const {tag:build,revision:version}=JSON.parse(readFileSync('hatch/binding.json'));
const tmp=mkdtempSync(join(tmpdir(),'mp-trial-'));
const file=join(tmp,'trial.sqlite');
let f=fixture(file);
const call=async(q,v)=>JSON.parse((await f.act('musepot',{payload:JSON.stringify(q)},v)).result);
const read=async()=> (await call({op:'installation',version})).data;
const trial={op:'ownerTrial',build,version,hash:'',mode:'start-60m'};
const status=async()=> (await call({...trial,mode:'status'})).data;
const rpc=request=>call({...trial,mode:'rpc',request});
const get={op:'request',method:'GET',path:'/api/t/projects'};
const create={op:'request',method:'POST',path:'/api/projects/quick-create',expected:0,body:{}};
const official=()=>f.db.prepare('select * from mp_installation').get();
try{
  assert.equal((await call(trial)).status,403);
  assert.equal((await call({op:'ownerCheck',build,version,confirm:'save-owner-check'})).status,201);
  const init={op:'ownerInstall',version,build,checkedAt:(await read()).checkedAt,confirm:'initialize-ledger',previous:null};
  assert.equal((await call(init)).status,201);
  trial.hash=(await read()).bootstrap.hash;
  assert.equal((await call(trial)).status,403);
  assert.equal((await call({...init,previous:trial.hash,confirm:'confirm-readback'})).status,201);
  trial.hash=(await read()).bootstrap.hash;
  const before=official();
  assert.equal((await status()).state,'unused');
  assert.equal((await rpc(create)).status,403);
  for(const bad of [{build:'x'},{hash:''},{mode:'start'},{entryReady:true},{version:'old'},{request:create}])
    assert.equal((await call({...trial,...bad})).status,403);
  const viewer={source:'local',authenticated:true,isOwner:true,userId:'owner',ownerUserId:'owner',spaceSlug:'offline'};
  for(const v of [null,{...viewer,delegate:true},{...viewer,authenticated:false},{...viewer,userId:'peer',ownerUserId:'peer'}])
    assert.equal((await call(trial,v)).status,403);
  const race=async fn=>Promise.all([fn(),fn()]).then(pair=>pair.map(r=>r.status).sort());
  assert.deepEqual(await race(()=>call(trial)),[201,409]);
  const host=await f.installer(), previous=await host.load();
  const next=async()=>(await f.installer()).syncReport({...host.scope,verified:true,permission:'installationSync'},
    {...host.scope,progress:[...previous.report.progress,{step:'0',item:'offline',result:'进行中',at:new Date().toISOString()}]},previous);
  assert.equal((await next()).status,409,'active trial must not lose its seal action');
  const start=await status();
  assert.equal(start.state,'active');
  assert(start.until>start.at&&start.until-start.at<=3600);
  assert.equal((await call(create)).status,403);
  for(const op of ['deliver','ownerTrial','installation','ownerInstall','syncReport','callback'])
    assert.equal((await rpc({op})).status,403);
  assert.deepEqual(await race(()=>rpc(create)),[200,409]);
  const saved=await status();
  assert.deepEqual([saved.seq,saved.projects,saved.canvases],[1,1,1]);
  const [project]=(await rpc(get)).data;
  assert.equal(f.calls,0);
  f.db.close();
  f=fixture(file);
  assert.deepEqual((await rpc(get)).data,[project]);
  const [canvas]=(await rpc({...get,path:'/api/t/canvases'})).data;
  assert.equal(canvas.project_id,project.id);
  const reopened=await status();
  assert.equal(saved.digest,reopened.digest);
  assert.notEqual(saved.readId,reopened.readId);
  assert.equal((await call(trial)).status,409);
  f.db.exec('SAVEPOINT expiry; UPDATE mp_owner_check SET trial_until=1');
  assert.equal((await status()).state,'expired');
  assert.equal((await next()).status,409);
  assert.equal((await rpc(get)).status,403);
  assert.equal((await rpc({...create,expected:1})).status,403);
  assert.equal((await call(trial)).status,409);
  f.db.exec('ROLLBACK TO expiry; RELEASE expiry');
  assert.equal((await call({...trial,mode:'seal'})).status,201);
  assert.equal((await rpc(get)).status,403);
  assert.equal((await rpc({...create,expected:1})).status,403);
  assert.equal((await call(trial)).status,409);
  const sealed=await status();
  assert.equal(sealed.state,'sealed');
  assert.equal(sealed.digest,saved.digest);
  assert.deepEqual(official(),before);
  assert.equal((await read()).entryReady,false);
  assert.equal((await next()).status,200);
  assert.equal(f.calls,0);
  console.log(JSON.stringify({environment:'offline-only',build,projects:1,canvases:1,reopened:true,
    sealed:true,expiry:'simulated',installationUnchanged:true,external:0}));
}finally{f.db.close();rmSync(tmp,{recursive:true,force:true});}
