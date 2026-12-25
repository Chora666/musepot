// Run from the extracted candidate root, with the product (never the acceptance overlay).
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fixture} from './mock.mjs';

assert.deepEqual(process.argv.slice(2),['hatch','offline','--product']);
const {tag:build,revision:version}=JSON.parse(readFileSync('hatch/binding.json'));
const tmp=mkdtempSync(join(tmpdir(),'musepot-owner-'));
const file=join(tmp,'owner.sqlite');
const read={op:'installation',version};
const save={op:'ownerCheck',version:read.version,build,confirm:'save-owner-check'};
let f;
const call=async(q,v)=>JSON.parse((await f.act('musepot',{payload:JSON.stringify(q)},v)).result);
const counts=()=>['mp_installation','mp_owner_check'].map(table=>f.db.prepare('select count(*) n from '+table).get().n);
try{
  f=fixture(file);
  const init={op:'ownerInstall',version:read.version,build,confirm:'initialize-ledger',checkedAt:1,previous:null};
  assert.equal((await call(init)).status,409);
  assert.equal((await call(save,null)).status,403);
  for(const bad of [{confirm:''},{build:'wrong'},{version:'old'},{report:{}},{entryReady:true}])
    assert.equal((await call({...save,...bad})).status,403);
  for(let i=0;i<2;i++){
    const empty=await call(read);
    assert.equal(empty.status,503);
    assert.equal(empty.data.ownerCheckAvailable,true);
    assert.equal(empty.data.entryReady,false);
  }
  assert.deepEqual(counts(),[0,0]);
  const starts=await Promise.all([call(save),call(save)]);
  assert.deepEqual(starts.map(x=>x.status).sort(),[201,409]);
  const receipt=await call(read);
  assert.equal(receipt.status,200);
  assert.equal(receipt.data.phase,'ownerChecked');
  assert.equal(receipt.data.entryReady,false);
  assert.equal(receipt.data.build,build);
  assert.equal(receipt.data.checkedAt,f.db.prepare('select checked_at from mp_owner_check').get().checked_at);
  assert.equal(receipt.data.services.candidates.length,7);
  assert.deepEqual(receipt.data.services.direct,[]);
  assert.deepEqual(receipt.data.services.manual,['referenceImage','video','longVideo']);
  assert.equal(f.calls,0);
  f.db.close();
  f=fixture(file);
  assert.deepEqual(await call(read),receipt);
  assert.equal((await call(save)).status,409);
  for(const op of ['syncReport','installationSync','deliver','activate','callback'])
    assert.equal((await call({op})).status,403);
  assert.equal((await call({op:'request',method:'GET',path:'/api/projects'})).status,403);
  assert.deepEqual(counts(),[0,1]);
  assert.equal(f.calls,0);
  init.checkedAt=receipt.data.checkedAt;
  for(const viewer of [null,{source:'local',authenticated:true,isOwner:true,userId:'owner',ownerUserId:'owner',spaceSlug:'offline',delegate:true}]){
    const queries=f.queries;
    assert.equal((await call(init,viewer)).status,403);
    assert.equal(f.queries,queries);
  }
  for(const bad of [{confirm:''},{previous:'x'},{checkedAt:1},{build:'wrong'},{version:'old'},{report:{}},{approved:true},{entryReady:true}])
    assert.ok([403,409].includes((await call({...init,...bad})).status));
  assert.deepEqual(counts(),[0,1]);
  const compete=async q=>assert.deepEqual((await Promise.all([call(q),call(q)])).map(r=>r.status).sort(),[201,409]);
  await compete(init);
  const a=(await call(read)).data;
  assert.equal(a.bootstrap.seq,1);
  assert.equal(a.recordCount,1);
  const confirm={...init,confirm:'confirm-readback',previous:a.bootstrap.hash};
  for(const bad of [init,{...confirm,previous:'wrong'},{...confirm,checkedAt:0},{...confirm,report:{}}])
    assert.ok([403,409].includes((await call(bad)).status));
  assert.equal((await call(read)).data.bootstrap.hash,a.bootstrap.hash);
  await compete(confirm);
  const b=(await call(read)).data;
  assert.equal(b.bootstrap.seq,2);
  assert.equal(b.recordCount,2);
  assert.equal(b.phase,'awaitingConfirmation');
  assert.equal(b.entryReady,false);
  assert.notEqual(b.bootstrap.hash,a.bootstrap.hash);
  f.db.close();
  f=fixture(file);
  const c=(await call(read)).data;
  assert.notEqual(c.bootstrap.readId,b.bootstrap.readId);
  c.bootstrap.readId=b.bootstrap.readId;
  assert.deepEqual(b,c);
  assert.deepEqual(counts(),[1,1]);
  assert.equal((await call(confirm)).status,409);
  assert.equal((await call({op:'deliver'})).status,403);
  assert.equal((await call({op:'request',method:'GET',path:'/api/projects'})).status,403);
  const host=await f.installer();
  const second=await host.load();
  assert.equal(second.report.progress[1].evidence,a.bootstrap.hash);
  assert.equal((await host.deliver({...host.scope,verified:true,permission:'deliver'},{},{})).status,409);
  const saved=JSON.stringify(second);
  f.db.prepare('update mp_installation set ledger=?').run(JSON.stringify({...second,hash:'changed'}));
  assert.equal((await call(read)).status,409);
  f.db.prepare('update mp_installation set ledger=?').run(saved);
  // Only an independent installer may continue beyond the fixed prefix.
  const next=await host.syncReport({...host.scope,verified:true,permission:'installationSync'},
    {...host.scope,progress:[...second.report.progress,{step:'0',item:'offline',result:'进行中',at:new Date().toISOString()}]},second);
  assert.equal(next.status,200);
  assert.equal((await call(read)).data.recordCount,3);
  assert.equal((await call(init)).status,409);
  assert.equal(f.calls,0);
  console.log(JSON.stringify({environment:'offline-only',build,starts:starts.map(x=>x.status),
    reopened:true,entryReady:false,installationRows:1,ownerRows:1,ownerSeq:[1,2],installerControl:3,external:0}));
}finally{
  f?.db.close();
  rmSync(tmp,{recursive:true,force:true});
}
