import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {plan} from '../../../scripts/verify.mjs';
import {ownerPlan,comparePair,reviewPair} from './paired-proof.mjs';

test('synthetic paired preflight requires both independent inventories and all four empty tables',t=>{
  const root=mkdtempSync(join(tmpdir(),'mp-pair-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const sample=JSON.parse(readFileSync(new URL('../../../../docs/reference-data.json',import.meta.url)));
  const write=(side,name,value)=>writeFileSync(join(root,side,name+'.json'),JSON.stringify(value));
  const ports=['business','inspect','begin','putChunk','commit','read','export','audit'];
  const guards={};
  for(const side of ['source','target']){
    mkdirSync(join(root,side));
    const {revision,suite,target,build,runId,input}=plan(side,'test');
    const meta={revision,suite,target,build,runId,sampleSha256:input.sha256};
    const source=side==='source';
    const obs={build,state:'owner-empty',entryReady:false,parts:0,suiteRows:0,backend:'empty',installation:503,
      officialBusiness:403,platformDispatchCount:null,invocation:(source?'a':'b').repeat(64),source,session:meta,
      key:(source?'1':'2').repeat(64),peer:(source?'2':'1').repeat(64)};
    assert.throws(()=>ownerPlan({...obs,parts:1}));
    assert.throws(()=>ownerPlan(obs));
    const hash=createHash('sha256').update(obs.key+'-'+suite).digest('hex');
    meta.runId=hash.slice(0,32).replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/,'$1-$2-$3-$4-$5');
    const p=ownerPlan(obs);
    write(side,'owner-empty',obs);
    write(side,'plan',p);
    const platform={...meta,kind:'fullstack',shared:false,slugAlias:side,storageAlias:'store-'+side,
      buildSource:'test',isolationEvidence:'fixture',connectors:[],publicWebRead:false,externalDispatch:false,
      createdAt:p.createdAt,actions:ports.map(role=>({name:role,role,schema:{type:'object'}}))};
    const inventorySha256=createHash('sha256').update(JSON.stringify(platform)).digest('hex');
    write(side,'platform',platform);
    const counts=Object.fromEntries(Object.keys(sample.tables).map(k=>[k,0]));
    guards[side]={...meta,inventorySha256,storageAlias:platform.storageAlias,private:true,empty:true,
      isolated:true,dispatchDisabled:true,action:'inspect',seq:1,log:'test-'+side,
      counts:{...counts,mp_installation:0,mp_owner_check:0,mp_bsuite:0,mp_transfer_parts:0}};
  }
  const observed=ports.map(name=>({name,schema:{type:'object'}}));
  write('source','actions',observed);
  const partial=comparePair(root);
  assert.ok(partial.blockers.includes('target.guard.json'));
  assert.deepEqual(partial.missingOriginals,['source.guard.json','target.guard.json']);
  assert.equal(partial.builderActions.source,ports.length);
  assert.equal(partial.builderActions.target,null);
  for(const side of Object.keys(guards))write(side,'guard',guards[side]);
  assert.deepEqual(comparePair(root).blockers,[]);
  write('target','actions',observed.toReversed());
  assert.deepEqual(comparePair(root).blockers,[]);
  for(const rows of [observed.slice(1),[...observed,{name:'extra',schema:{type:'object'}}],
    observed.map((r,i)=>i?r:{...r,schema:{type:'string'}})]){
    write('target','actions',rows);
    assert.deepEqual(comparePair(root).blockers,['target.actions.mismatch']);
  }
  write('target','actions',observed);
  write('target','guard',{...guards.target,log:guards.source.log});
  assert.deepEqual(comparePair(root).blockers,['reused-log']);
  write('target','guard',{...guards.target,counts:{...guards.target.counts,mp_owner_check:1}});
  assert.deepEqual(comparePair(root).blockers,['target.preflight']);
  const missing=structuredClone(guards.target);
  delete missing.counts.mp_owner_check;
  write('target','guard',missing);
  assert.deepEqual(comparePair(root).blockers,['target.counts.mp_owner_check']);
  delete guards.target.counts.mp_transfer_parts;
  write('target','guard',guards.target);
  assert.deepEqual(comparePair(root).blockers,['target.counts.mp_transfer_parts']);
  write('target','guard',guards.source);
  assert.ok(comparePair(root).blockers.includes('target.guard.binding'));
  rmSync(join(root,'target','platform.json'));
  rmSync(join(root,'target','guard.json'));
  const absent=comparePair(root);
  assert.deepEqual(absent.missingOriginals,['target.platform.json','target.guard.json']);
  assert.ok(absent.blockers.includes('target.preflight'));
  assert.equal(absent.builderActions.target,ports.length);
  assert.throws(()=>reviewPair(root,'production'));
  const incomplete=reviewPair(root,'simulation');
  assert.equal(incomplete.code,1);
  assert.equal(incomplete.host.status,'unverified');
  assert.equal(incomplete.product.status,'unverified');
  assert.deepEqual(incomplete.platform.missingOriginals,absent.missingOriginals);
  assert.equal(incomplete.platform.dispatchCount,null);
  assert.equal(incomplete.deliveryAuthorized,false);
  assert.equal(incomplete.issue,'missing-source0');
  const load=(side)=>JSON.parse(readFileSync(join(root,side,'owner-empty.json')));
  const target=load('target');
  mkdirSync(join(root,'backend'));
  write('backend','report',{});
  write('','artifacts',{report:{}});
  write('','source0',target);
  write('','target0a',target);
  assert.equal(reviewPair(root,'simulation').issue,'source-baseline-mismatch');
  write('','source0',load('source'));
  assert.equal(reviewPair(root,'muse-isolated').issue,'report-mismatch');
});
