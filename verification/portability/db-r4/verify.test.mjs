// Offline only. Execute the shipped handlers. No SDK, real credentials or network.
import test from 'node:test';
import assert from 'node:assert/strict';
import {fixture,source,start,manual,target} from './offline.mjs';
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
  assert.equal((await api.casUpdate({marker:'A',token:'f'.repeat(64)})).ok,false);
  assert.equal((await api.readState({})).state.seq,0);
  assert.equal((await api.lateUpdate({token:a.token})).ok,false);
});

// Compile the original component's event handlers together. Only hooks, timers
// and RPC transport are injected. The local browser suite also clicks the JSX.
const app=source('client/src/App.tsx');
const fragment=app.slice(app.indexOf('  function confirmed('),app.indexOf('\n  return (\n    <div'));
assert(fragment.includes('async function closeWithoutRun()'));
const page=new Function('api','wait','start','manual','capture',`
  const START_PHRASE=start.phrase,CLOSE_PHRASE=manual.phrase,running=false,startedRef={current:false};
  const queryClient={invalidateQueries(){}},data=null,report=null;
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
  let token;
  let changed=false;
  const rpc=Object.fromEntries(Object.entries(api).map(([name,fn])=>[name,async args=>{
    calls.push(name);
    if(name==='casUpdate' && args.marker==='B' && scenario==='cas-error')
      return {ok:false,marker:'B',update:{rows:0},callAlias:'err',seq:null};
    if(name==='closeProbe' && scenario==='expired-not-revoked')throw Error('not delivered');
    const r=await fn(args);
    if(name==='casUpdate' && scenario==='cas-same-call')r.callAlias='same';
    if(name==='casUpdate' && scenario==='cas-wrong-marker')r.marker='A';
    if(name==='readState' && scenario==='manual-missing-state')return {ok:true,callAlias:r.callAlias};
    if(name==='readState' && scenario==='manual-wrong-alias')r.state.closedCallAlias='other';
    if(name==='startInsert'){
      token=r.token;
      if(scenario==='lost-start')throw Error('lost');
    }
    if(name==='closeProbe' && scenario==='lost-close')throw Error('lost');
    if(name==='readState' && scenario==='manual-read-error')throw Error('lost');
    if(name==='readState' && r.state.tableState==='closed' && Object.hasOwn(variants,scenario)){changed=true;variants[scenario](r);}
    return r;
  }]));
  const actions=page(rpc,wait,start,manual,capture);
  await (scenario.startsWith('manual-')?actions.manual():actions.run());
  const report=capture.report;
  assert(report,scenario);
  assert.equal(report.entryReady,false);
  for(const key of ['casVerified','approved','dispatchCount'])assert.equal(report[key],null);
  const text=JSON.stringify(report);
  if(token)assert(!text.includes(token));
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
    assert(!JSON.stringify(db.prepare('SELECT scope FROM mp_r3_db_probe_test').get()).includes(token));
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
  const {token}=await api.startInsert(start);
  const finish={reason:'finished',token};
  assert.equal((await api.closeProbe(finish)).ok,false);
  await api.casUpdate({token,marker:'A'});
  await api.writeLarge({token});
  assert.equal((await api.closeProbe(finish)).ok,false);
  wait(121000);
  assert.equal((await api.expiredUpdate({token})).ok,true);
  const row=(await api.readState({})).state;
  assert(row.expired && row.revoked===null);
  assert.equal((await api.closeProbe({...finish,token:'a'.repeat(64)})).ok,false);
  assert.equal((await api.closeProbe(finish)).ok,true);
  const closed=(await api.readState({})).state;
  assert.equal((await api.closeProbe(manual)).ok,false);
  assert.deepEqual((await api.readState({})).state,closed);
});

test('manual revocation while unexpired independently blocks late SQL',async t=>{
  const {api}=fixture(t);
  const {token}=await api.startInsert(start);
  assert.equal((await api.closeProbe({...manual,phrase:''})).ok,false);
  assert.equal((await api.closeProbe(manual)).ok,true);
  const before=(await api.readState({})).state;
  assert(before.revoked && !before.expired && before.attempts===0);
  assert.equal((await api.lateUpdate({token})).update.rows,0);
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

test('refuse pre-existing rows and foreign owner even with a previous token',async t=>{
  const {db,api,viewer}=fixture(t);
  const {token}=await api.startInsert(start);
  viewer.userId=viewer.ownerUserId='new-owner';
  assert.equal((await api.inspect({})).ok,false);
  assert.equal((await api.closeProbe(manual)).ok,false);
  assert.equal((await api.casUpdate({token,marker:'A'})).ok,false);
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

test('concurrent starts yield exactly one credential and one rejection',async t=>{
  const {api}=fixture(t);
  const both=await Promise.all([api.startInsert(start),api.startInsert(start)]);
  assert.equal(both.filter(r=>r.ok && r.token).length,1);
  assert.equal(both.filter(r=>!r.ok && !r.token).length,1);
  assert.equal((await api.readState({})).state.revoked,null);
});
