// Exercise the packaged handler, with the SDK and viewer simulated by mock.mjs.
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fixture} from './mock.mjs';
assert.deepEqual(process.argv.slice(2),['hatch','offline','--product']);
const build=JSON.parse(readFileSync('hatch/binding.json')).tag;
const dir=mkdtempSync(join(tmpdir(),'mp-private-')),file=join(dir,'private.sqlite');
let f=fixture(file);
const version='1.0.23';
const call=async(q,v)=>JSON.parse((await f.act('musepot',{payload:JSON.stringify(q)},v)).result);
const read=async()=> (await call({op:'installation',version})).data;
const install={op:'ownerPrivate',version,build,hash:'',mode:'install-private'};
const status=async()=> (await call({...install,mode:'status'})).data;
const rpc=request=>call({...install,mode:'rpc',request});
const get={op:'request',method:'GET',path:'/api/t/projects'};
const create={op:'request',method:'POST',path:'/api/projects/quick-create',expected:0,body:{}};
const row=()=>f.db.prepare('select * from mp_installation').get();
const race=async fn=>Promise.all([fn(),fn()]).then(pair=>pair.map(r=>r.status).sort());
try{
  assert.equal((await call(install)).status,403);
  assert.equal((await call({op:'ownerCheck',build,version,confirm:'save-owner-check'})).status,201);
  const init={op:'ownerInstall',version,build,checkedAt:(await read()).checkedAt,confirm:'initialize-ledger',previous:null};
  assert.equal((await call(init)).status,201);
  install.hash=(await read()).bootstrap.hash;
  assert.equal((await call(install)).status,403);
  assert.equal((await call({...init,previous:install.hash,confirm:'confirm-readback'})).status,201);
  install.hash=(await read()).bootstrap.hash;
  const before=row();
  const viewer={source:'local',authenticated:true,isOwner:true,userId:'owner',ownerUserId:'owner',spaceSlug:'offline'};
  const denied=async q=>{
    for(const v of [null,{...viewer,delegate:true},{...viewer,authenticated:false},{...viewer,spaceSlug:'other'},
      {...viewer,onBehalfOf:'peer'},{...viewer,userId:'other',ownerUserId:'other'}])
      assert.equal((await call(q,v)).status,403);
    for(const change of [{entryReady:true},{hash:'old'},{version:'old'},{build:'wrong'},{mode:'deliver'}])
      assert.equal((await call({...q,...change})).status,403);
  };
  await denied(install);
  assert.notEqual((await rpc(create)).status,200);
  assert.deepEqual(row(),before);
  const trial={...install,op:'ownerTrial',mode:'start-60m'};
  const installer=await f.installer(),prefix=await installer.load();
  const sync=async()=>(await f.installer()).syncReport({...installer.scope,verified:true,permission:'installationSync'},
    {...installer.scope,progress:[...prefix.report.progress,{step:'0',item:'offline race',result:'进行中',at:new Date().toISOString()}]},prefix);
  for(const other of [()=>call(trial),sync]){
    f.db.exec('savepoint competing');
    const [opened,rival]=await Promise.all([call(install),other()]);
    assert(opened.status===201?rival.status===409:
      [403,409].includes(opened.status)&&[200,201].includes(rival.status));
    assert.equal(row().state==='private',opened.status===201);
    f.db.exec('rollback to competing; release competing');
  }
  f.db.exec('savepoint test');
  assert.equal((await call(trial)).status,201);
  assert.equal((await call(install)).status,409);
  assert.equal((await call({...trial,mode:'rpc',request:create})).status,200);
  f.db.exec('update mp_owner_check set trial_until=1');
  assert.equal((await call(install)).status,409);
  assert.equal((await call({...trial,mode:'seal'})).status,201);
  assert.equal((await call(install)).status,201);
  assert.equal((await status()).projects,0);
  assert.deepEqual((await rpc(get)).data,[]);
  assert.equal((await call({...trial,mode:'rpc',request:get})).status,409);
  f.db.exec('rollback to test; release test');
  assert.deepEqual(await race(()=>call(install)),[201,409]);
  assert.equal((await status()).projects,0);
  assert.equal((await read()).privateInstalled,true);
  assert.equal((await read()).entryReady,false);
  assert.equal((await call(trial)).status,409);
  assert.equal((await call(create)).status,403);
  await denied({...install,mode:'rpc',request:create});
  for(const op of ['deliver','ownerTrial','installation','ownerInstall','syncReport','callback','service'])
    assert.equal((await rpc({op})).status,403);
  assert.deepEqual(await race(()=>rpc(create)),[200,409]);
  const saved=await status();
  assert.deepEqual([saved.state,saved.seq,saved.projects,saved.canvases,saved.entryReady],['private',1,1,1,false]);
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
  assert.equal((await call(install)).status,409);
  assert.equal(await (await f.installer()).load(),null);
  assert.notEqual((await sync()).status,200);
  assert.equal((await f.run('deliver')).reason,'host-lock-missing');
  assert.equal(row().ledger,before.ledger);
  assert.equal(row().delivery,null);
  assert.equal(row().state,'private');
  // Match the size of the 30-second test video with deterministic, distinct synthetic parts.
  const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
  const bytes=Buffer.alloc(4549075),chunk=128*1024;
  for(let i=0;i*chunk<bytes.length;i++)bytes[i*chunk]=i+1;
  const start={op:'begin',path:'/api/files?name=test.mp4',size:bytes.length,mime:'video/mp4',sha:hash(bytes)};
  const begin=await rpc(start);
  assert.equal(begin.status,200);
  const {id}=begin.data;
  const finish={...start,id,op:'commit',method:'POST',expected:1};
  for(let index=0;index<35;index++){
    const data=bytes.subarray(index*chunk,(index+1)*chunk);
    const put={op:'put',id,index,sha:hash(data),base64:data.toString('base64')};
    assert.equal((await rpc(put)).status,200);
    if(index===1){
      assert.equal((await rpc(finish)).status,409);
      f.db.close();
      f=fixture(file);
      assert.deepEqual((await rpc(start)).data,{id,received:[0,1]});
      assert.equal((await rpc(put)).status,200);
    }
  }
  assert.equal((await rpc(finish)).status,200);
  assert.equal((await rpc(finish)).status,409);
  assert.equal(f.db.prepare('SELECT count(*) n FROM mp_transfer_parts').get().n,35);
  assert(Buffer.byteLength(row().body)<65536);
  const snapshot=await status();
  f.db.close();
  f=fixture(file);
  assert.equal((await status()).digest,snapshot.digest);
  await denied({...install,mode:'rpc',request:{op:'get',id,index:0}});
  const parts=[];
  for(let index=0;index<35;index++){
    const {data}=await rpc({op:'get',id,index});
    const bytes=Buffer.from(data.base64,'base64');
    assert.equal(hash(bytes),data.sha);
    parts.push(bytes);
  }
  assert.deepEqual(Buffer.concat(parts),bytes);
  assert.equal(row().ledger,before.ledger);
  assert.equal(row().delivery,null);
  f.db.prepare('UPDATE mp_installation SET ledger=?').run(JSON.stringify({...JSON.parse(before.ledger),startedAt:1}));
  assert.equal((await rpc(get)).status,409);
  assert.equal(f.calls,0);
  console.log(JSON.stringify({environment:'offline-only',build,installed:true,mediaBytes:bytes.length,parts:parts.length,projects:1,canvases:1,reopened:true,
    entryReady:false,deliveryAuthorized:false,platformAttestation:null,external:0}));
}finally{f.db.close();rmSync(dir,{recursive:true,force:true});}
