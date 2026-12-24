import assert from 'node:assert/strict';
import test from 'node:test';
import {run} from './probe.mjs';

function fixture(){
  let calls=0,creates=0,blob=null;
  const trap=()=>{calls++; throw Error('Forbidden dispatch');};
  const ctx={slug:'space',viewer:{authenticated:true,isOwner:true,userId:'u',ownerUserId:'u',spaceSlug:'space'},
    blobs:{},tool:{generate_media:trap},agent:{spawnTask:trap,status:trap}};
  const host={enabled:true,entryReady:false,privateTest:true,slug:'space',owner:'u',isolatedStore:true,
    dispatchCount:()=>calls,read:()=>blob?.slice()??null,
    create:(_,bytes)=>{creates++;blob=bytes.slice();}};
  return {ctx,host,counts:()=>[calls,creates]};
}
test('offline only: route refusals, one synthetic blob, no SDK invocation',async()=>{
  const {host,ctx,counts}=fixture();
  const {result}=await run('inspect',ctx,host);
  assert(result.generateMedia && result.spawnTask && result.status && result.blobs);
  assert.equal(result.fixture.fixtureCalls,0);
  assert.equal(result.fixture.rejectedWrites,0);
  assert.equal(result.fixture.fixtureWrites,1);
  const first=await run('put',ctx,host);
  assert.deepEqual((await run('reopen',ctx,host)).result,first.result);
  await assert.rejects(run('put',ctx,host),/empty/);
  assert.deepEqual(counts(),[0,1]);
});
test('unknown or absent interfaces remain observable without calling them',async()=>{
  const {host,ctx}=fixture();
  const {result}=await run('inspect',{...ctx,tool:null,agent:null,blobs:null},host);
  for(const field of ['generateMedia','spawnTask','status','blobs'])assert.equal(result[field],false);
});
test('identity, isolation, revocation and dispatch guards precede writes',async()=>{
  const {host,ctx,counts}=fixture();
  for(const viewer of [null,...[{isOwner:false},{authenticated:false},{userId:'other'},
    {spaceSlug:'other'},{delegate:true},{onBehalfOf:'other'}].map(v=>({...ctx.viewer,...v}))])
    await assert.rejects(run('put',{...ctx,viewer},host),/owner/);
  for(const change of [{owner:'other'},{slug:'other'},{enabled:false},{entryReady:true},
    {privateTest:false},{isolatedStore:false},{dispatchCount:()=>null},{dispatchCount:()=>1}])
    await assert.rejects(run('put',ctx,{...host,...change}),/owner|Independent|Dispatch/);
  await assert.rejects(run('reopen',ctx,host),/Invalid blob/);
  await assert.rejects(run('generate',ctx,host),/Unknown/);
  assert.deepEqual(counts(),[0,0]);
});
test('corruption and missing final counter stop the experiment',async()=>{
  const {host,ctx}=fixture();
  let n=0;
  await assert.rejects(run('put',ctx,{...host,read:()=>n++?new Uint8Array(64):null}),/changed/);
  let i=0;
  await assert.rejects(run('inspect',ctx,{...host,dispatchCount:()=>i++?null:0}),/Dispatch/);
});
