// Offline only. Execute the shipped handlers. No SDK, real credentials or network.
import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture,source,start,manual,target,sign,startContext,makeSigner} from './offline.mjs';
import {stripTypeScriptTypes} from 'node:module';

test('reject missing authentication before DB, no automatic empty tombstone',async t=>{
  const {api,viewer,count}=fixture(t);
  viewer.authenticated=false;
  assert.equal((await api.startInsert(start)).ok,false);
  assert.equal(count(),0);
  viewer.authenticated=true;
  for(const reason of ['finished','failed']) assert.equal((await api.closeProbe({reason})).ok,false);
  assert.equal((await api.inspect({})).state.tableState,'empty');
});

test('second page cannot close the active run or write using another credential',async t=>{
  const {api}=fixture(t);
  const a=await api.startInsert(start);
  assert.equal(a.ok,true);
  assert.equal((await api.startInsert(start)).code,'already-used');
  assert.equal((await api.closeProbe({reason:'failed'})).ok,false);
  assert.equal((await api.casUpdate({marker:'A',proof:await (await makeSigner())(a.runAlias,'cas:A')})).ok,false);
  assert.equal((await api.readState({})).state.seq,0);
  assert.equal((await api.lateUpdate({proof:await sign(a.runAlias,'lateUpdate')})).ok,false);
});

// Compile the original component's event handlers together. Only hooks, timers
// and RPC transport are injected. The local browser suite also clicks the JSX.
const app=source('client/src/App.tsx');
const fragment=app.slice(app.indexOf('  function confirmed('),app.indexOf('\n  return (\n    <div'));
assert(fragment.includes('async function closeWithoutRun()'));
const page=new Function('api','wait','start','manual','capture','data','crypto',`
  const START_PHRASE=start.phrase,CLOSE_PHRASE=manual.phrase,running=false,startedRef={current:false};
  const queryClient={invalidateQueries(){}},report=null;
  let phrase=START_PHRASE,now=1000000;
  const Date={now:()=>now},sleep=async ms=>{now+=ms;wait(ms)};
  const noop=()=>{},setCopyStatus=noop,setRunning=noop,setSteps=noop,setPhraseError=noop,setCountdown=noop;
  const setStep=(id,state)=>capture[id]=state,setNotice=m=>capture.notice=m;
  const setReport=s=>capture.report=JSON.parse(s);
  ${stripTypeScriptTypes(fragment)}
  return {run,manual:()=>{phrase=CLOSE_PHRASE;return closeWithoutRun()}};
`);

const variants={
  'equal-size-changed-digest': r=>r.state.bodySha256='f'.repeat(64),
  'wrong-revoked-time': r=>r.state.revoked++,
  'wrong-close-alias': r=>r.state.closedCallAlias='other',
  'missing-close-alias': r=>r.state.closedCallAlias=null,
  'non-independent-read': r=>r.callAlias=r.state.closedCallAlias,
  'wrong-run': r=>r.state.runAlias='other',
  'wrong-reason': r=>r.state.reason='failed',
  'wrong-sequence': r=>r.state.seq++,
  'missing-read': ()=>{throw Error('offline');},
};
for(const scenario of ['normal','already-used','lost-start','cas-error','lost-close','manual-read-error',
  'manual-existing','manual-empty','expired-not-revoked','cas-same-call','cas-wrong-marker',
  'manual-wrong-alias','manual-missing-state',...Object.keys(variants)]) test('App → handlers → SQLite / '+scenario,async t=>{
  const {api,wait,db}=fixture(t);
  const calls=[],capture={};
  if(['already-used','manual-existing'].includes(scenario)) await api.startInsert(start);
  const proofs=[];
  let changed=false;
  const rpc=Object.fromEntries(Object.entries(api).map(([name,fn])=>[name,async args=>{
    calls.push(name);
    if(args.proof) proofs.push(args.proof);
    if(name==='casUpdate' && args.marker==='B' && scenario==='cas-error')
      return {ok:false,marker:'B',update:{rows:0},callAlias:'err',seq:null};
    if(name==='closeProbe' && scenario==='expired-not-revoked')throw Error('not delivered');
    const r=await fn(args);
    if(name==='casUpdate' && scenario==='cas-same-call')r.callAlias='same';
    if(name==='casUpdate' && scenario==='cas-wrong-marker')r.marker='A';
    if(name==='readState' && scenario==='manual-missing-state')return {ok:true,callAlias:r.callAlias};
    if(name==='readState' && scenario==='manual-wrong-alias')r.state.closedCallAlias='other';
    if(name==='startInsert'){

      if(scenario==='lost-start')throw Error('lost');
    }
    if(name==='closeProbe' && scenario==='lost-close')throw Error('lost');
    if(name==='readState' && scenario==='manual-read-error')throw Error('lost');
    if(name==='readState' && r.state.tableState==='closed' && Object.hasOwn(variants,scenario)){changed=true;variants[scenario](r);}
    return r;
  }]));
  const actions=page(rpc,wait,start,manual,capture,await api.inspect({}),crypto);
  await (scenario.startsWith('manual-')?actions.manual():actions.run());
  const report=capture.report;
  assert(report,scenario);
  assert.equal(report.entryReady,false);
  for(const key of ['casVerified','approved','dispatchCount'])assert.equal(report[key],null);
  const text=JSON.stringify(report);
  assert.doesNotMatch(text,/token|privateKey|publicKey|signature|startContext/);
  for(const proof of proofs) assert(!text.includes(proof.publicKey) && !text.includes(proof.signature));
  assert(!text.includes(target.slug) && !text.includes('fixture-build'));
  if(scenario==='normal'){
    assert.equal(report.result,'database-contract-observations-complete',text.slice(-600));
    assert.equal(capture.final,'pass');
    assert.deepEqual(calls,['startInsert','casUpdate','casUpdate','readState','writeLarge','readState','expiredUpdate','closeProbe','lateUpdate','readState']);
    assert.equal(report.steps.final.state.bodyBytes,524288);
    assert.equal(report.steps.final.state.bodySha256,report.steps.large.expectedSha256);
    assert.equal(report.steps.expiry.update.rows,0);
    assert.equal(report.steps.late.update.rows,0);
    assert.equal(report.steps.close.seq,3);
    const {scope}=db.prepare('SELECT scope FROM mp_r3_db_probe_test').get();
    assert.match(scope,/^[a-f0-9]{64}\.[a-f0-9]{64}$/);
    assert.equal(proofs.length,7);
    assert.equal(new Set(proofs.map(p=>p.publicKey)).size,1);
    return;
  }
  if(['manual-existing','manual-empty'].includes(scenario)){
    assert.equal(report.result,'closed');
    assert.equal(report.close.mode,scenario==='manual-empty'?'tombstone':'update');
    assert.equal((await api.startInsert(start)).code,'already-used');
    return;
  }
  if(scenario==='expired-not-revoked'){
    assert.equal(report.result,'expired-not-revoked');
    assert.equal(report.steps.failureRead.state.revoked,null);
    assert.equal(report.firstBlocker,'close:client-call-failed');
    assert.equal(calls.filter(n=>n==='closeProbe').length,1);
    assert.match(capture.notice,/尚未撤权/);
    return;
  }
  assert.equal(report.result,'close-unproven');
  assert.match(capture.notice,/关闭未证实/);
  assert.notEqual(capture.final,'pass');
  if(['already-used','lost-start'].includes(scenario)||scenario.startsWith('cas-')){
    assert.deepEqual(calls,scenario.startsWith('cas-')?['startInsert','casUpdate','casUpdate','readState']:['startInsert','readState']);
    assert.equal((await api.readState({})).state.revoked,null);
    if(scenario.startsWith('cas-'))assert.equal(report.firstBlocker,'cas:cas-unexpected');
  }
  if(Object.hasOwn(variants,scenario)){
    assert(changed,'final fault injection never reached');
    assert.match(report.firstBlocker,/^final:/);
  }
  if(scenario==='lost-close')assert.equal(calls.filter(n=>n==='closeProbe').length,1);
});

test('wrong stage, missing authority, expiry alone, late close cannot overwrite',async t=>{
  const {api,wait}=fixture(t);
  const {runAlias}=await api.startInsert(start);
  const finish={reason:'finished',proof:await sign(runAlias,'close:finished')};
  assert.equal((await api.closeProbe(finish)).ok,false);
  await api.casUpdate({proof:await sign(runAlias,'cas:A'),marker:'A'});
  await api.writeLarge({proof:await sign(runAlias,'writeLarge')});
  assert.equal((await api.closeProbe(finish)).ok,false);
  wait(121000);
  assert.equal((await api.expiredUpdate({proof:await sign(runAlias,'expiredUpdate')})).ok,true);
  const row=(await api.readState({})).state;
  assert(row.expired && row.revoked===null);
  assert.equal((await api.closeProbe({...finish,proof:await sign(runAlias,'writeLarge')})).ok,false);
  assert.equal((await api.closeProbe(finish)).ok,true);
  const closed=(await api.readState({})).state;
  assert.equal((await api.closeProbe(manual)).ok,false);
  assert.deepEqual((await api.readState({})).state,closed);
});

test('manual revocation while unexpired independently blocks late SQL',async t=>{
  const {api}=fixture(t);
  const {runAlias}=await api.startInsert(start);
  assert.equal((await api.closeProbe({...manual,expectedRun:runAlias,phrase:''})).ok,false);
  assert.equal((await api.closeProbe({...manual,expectedRun:runAlias})).ok,true);
  const before=(await api.readState({})).state;
  assert(before.revoked && !before.expired && before.attempts===0);
  assert.equal((await api.lateUpdate({proof:await sign(runAlias,'lateUpdate')})).update.rows,0);
  assert.deepEqual((await api.readState({})).state,before);
});

test('empty configuration, peer, delegate, wrong slug, empty ID all deny before DB', async t=>{
  const {viewer,count,api}=fixture(t);
  const original={...viewer};
  for(const deny of [{authenticated:false},{delegate:true},{onBehalfOf:'fixture'},{isOwner:false},
    {userId:'other'},{userId:' ',ownerUserId:' '},{spaceSlug:'other'},{source:'peer'}]){
    Object.assign(viewer,deny);
    assert.equal((await api.startInsert(start)).ok,false);
    Object.assign(viewer,original,{delegate:undefined,onBehalfOf:undefined});
  }
  const build=target.build;
  try {
    target.build='';
    assert.equal((await api.startInsert(start)).ok,false);
  } finally { target.build=build; }
  assert.equal(count(),0);
});

test('refuse pre-existing rows and foreign owner even with a previous signature',async t=>{
  const {db,api,viewer}=fixture(t);
  const {runAlias}=await api.startInsert(start);
  viewer.userId=viewer.ownerUserId='new-owner';
  assert.equal((await api.inspect({})).ok,false);
  assert.equal((await api.closeProbe(manual)).ok,false);
  assert.equal((await api.casUpdate({proof:await sign(runAlias,'cas:A'),marker:'A'})).ok,false);
  assert.equal(db.prepare('SELECT seq FROM mp_r3_db_probe_test').get().seq,0);
});

test('unexpected row is not an empty table',async t=>{
  const {db,api}=fixture(t);
  db.exec("INSERT INTO mp_r3_db_probe_test VALUES (2,'old',1,0,NULL,NULL,NULL,0,'{}')");
  assert.equal((await api.inspect({})).ok,false);
  assert.equal((await api.startInsert(start)).ok,false);
  assert.equal((await api.closeProbe(manual)).ok,false);
  assert.equal(db.prepare('SELECT count(*) AS n FROM mp_r3_db_probe_test').get().n,1);
});

test('concurrent starts yield exactly one run and one rejection',async t=>{
  const {api}=fixture(t);
  const other={...start,proof:await (await makeSigner())(startContext,'startInsert')};
  const both=await Promise.all([api.startInsert(start),api.startInsert(other)]);
  assert.equal(both.filter(r=>r.ok && r.runAlias).length,1);
  assert.equal(both.filter(r=>!r.ok && !r.runAlias).length,1);
  assert.equal((await api.readState({})).state.revoked,null);
});

test('missing viewer and Cloudflare viewer do not inspect storage or receive a start context',async t=>{
  for (const identity of [null,{source:'cloudflare'}]) {
    const {api,count}=fixture(t,false,identity);
    assert.equal((await api.inspect({})).startContext,null);
    assert.equal((await api.startInsert(start)).ok,false);
    assert.equal((await api.closeProbe(manual)).ok,false);
    assert.equal(count(),0);
  }
});

test('missing proof, old bearer, malformed key and tampered signature do not insert',async t=>{
  const {api,count}=fixture(t);
  for (const proof of [undefined,{...start.proof,publicKey:'04'},
    {...start.proof,publicKey:'04'+'0'.repeat(128)}, {...start.proof,signature:'0'.repeat(128)}]) {
    const reply=await api.startInsert({phrase:start.phrase,token:'a'.repeat(64),proof});
    assert.equal(reply.ok,false);
    assert.equal(reply.runAlias,null);
  }
  assert.equal(count(),0);
});

test('start signature is bound to the inspected owner and build',async t=>{
  const {api,viewer,count}=fixture(t);
  const old=target.build;
  try {
    target.build='next';
    assert.equal((await api.startInsert(start)).ok,false);
    target.build=old;
    viewer.userId=viewer.ownerUserId='other';
    assert.equal((await api.startInsert(start)).ok,false);
  } finally { target.build=old; }
  assert.equal(count(),0);
});

test('changed marker, run, action or key fails before CAS',async t=>{
  const {api,count}=fixture(t);
  const {runAlias}=await api.startInsert(start);
  const proof=await sign(runAlias,'cas:A');
  const other=await (await makeSigner())(runAlias,'cas:A');
  const before=count();
  for(const wrong of [await sign(runAlias,'cas:B'),await sign('other','cas:A'),
    {...proof,publicKey:other.publicKey},await sign(runAlias,'writeLarge')]){
    assert.equal((await api.casUpdate({marker:'A',proof:wrong})).ok,false);
  }
  assert.equal(count(),before);
  assert.equal((await api.casUpdate({proof,marker:'A'})).seq,1);
  assert.equal((await api.writeLarge({proof})).ok,false);
  assert.equal((await api.readState({})).state.seq,1);
});

test('repeated signed requests cannot advance twice',async t=>{
  const {api,wait}=fixture(t);
  const {runAlias}=await api.startInsert(start);
  assert.equal((await api.startInsert(start)).code,'already-used');
  const cas={marker:'A',proof:await sign(runAlias,'cas:A')};
  assert.equal((await api.casUpdate(cas)).update.rows,1);
  assert.equal((await api.casUpdate(cas)).update.rows,0);
  const large={proof:await sign(runAlias,'writeLarge')};
  assert.equal((await api.writeLarge(large)).seq,2);
  assert.equal((await api.writeLarge(large)).update.rows,0);
  wait(121000);
  const close={reason:'finished',proof:await sign(runAlias,'close:finished')};
  assert.equal((await api.closeProbe(close)).seq,3);
  assert.equal((await api.closeProbe(close)).ok,false);
  assert.equal((await api.readState({})).state.seq,3);
});

test('stale empty-page manual close cannot revoke another run',async t=>{
  const {api}=fixture(t);
  const empty=await api.inspect({});
  const {runAlias}=await api.startInsert(start);
  assert.equal((await api.closeProbe({...manual,expectedRun:empty.state.runAlias})).code,'stale-inspection');
  assert.equal((await api.readState({})).state.revoked,null);
  assert.equal((await api.closeProbe({...manual,expectedRun:runAlias})).ok,true);
});

test('App stops before start when Web Crypto signing is unavailable',async t=>{
  const {api,wait}=fixture(t);
  const capture={},calls=[];
  const rpc={readState:api.readState,startInsert:async args=>{calls.push('startInsert');return api.startInsert(args);}};
  await page(rpc,wait,start,manual,capture,await api.inspect({}),{}).run();
  assert.equal(capture.report.result,'close-unproven');
  assert.deepEqual(calls,[]);
  assert.equal((await api.inspect({})).state.tableState,'empty');
});

test('App only exports the public key and sends no private key or bearer over RPC',async t=>{
  const {api,wait}=fixture(t);
  const capture={},exports=[],sent=[];
  const subtle={
    generateKey:async (...args)=>{
      const pair=await crypto.subtle.generateKey(...args);
      assert.equal(pair.privateKey.extractable,false);
      return pair;
    },
    exportKey:(format,key)=>{exports.push(key.type);return crypto.subtle.exportKey(format,key);},
    sign:(...args)=>crypto.subtle.sign(...args),
  };
  const rpc=Object.fromEntries(Object.entries(api).map(([name,fn])=>[name,async args=>{
    sent.push(args);
    const reply=await fn(args);
    assert.doesNotMatch(JSON.stringify(reply),/token|privateKey|publicKey|signature/);
    return reply;
  }]));
  await page(rpc,wait,start,manual,capture,await api.inspect({}),{subtle}).run();
  assert.equal(capture.final,'pass');
  assert.deepEqual(exports,['public']);
  assert.equal(sent.length,10);
  for(const args of sent){
    assert(Object.keys(args).every(k=>['marker','phrase','reason','proof'].includes(k)));
    if(args.proof){
      assert.deepEqual(Object.keys(args.proof).sort(),['publicKey','signature']);
      assert.match(args.proof.publicKey,/^04[0-9a-f]{128}$/);
      assert.match(args.proof.signature,/^[0-9a-f]{128}$/);
    }
  }
});
