import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {fixture} from './mock.mjs';
import assert from 'node:assert/strict';
const modulePath=resolve(process.argv[2],'host/server/src/cases.mjs');
const {seed,contract}=await import(pathToFileURL(modulePath));
const hashes=JSON.parse(readFileSync(resolve(process.argv[2],'source-hashes.json')));
assert.equal(hashes.bundle,createHash('sha256').update(readFileSync(modulePath)).digest('hex'));
assert.deepEqual(hashes.contract,contract);
const suite={session:'none',phrase:'启动一次后台验证'};
const [file]=seed().files;
const first={session:'none',id:file[0],index:1,data:file[1].slice(0,32768)};
const state={kind:'state',index:0};
const start={op:'start',phrase:'启动工作台联测'};
const open={op:'activate',phrase:''};
const seal={op:'seal',phrase:'结束工作台联测'};
const info={op:'installation',version:'1.0.23'};
const create={op:'request',method:'POST',path:'/api/projects/quick-create',expected:0,body:{}};
{
  const f=fixture();
  const act=async(...args)=>JSON.parse((await f.act(...args)).result);
  const a=await act('inspect'),b=await act('inspect');
  assert.deepEqual(a.session,b.session);
  assert.notEqual(a.call,b.call);
  for(const name of ['musepot','preview']){
    const payload=JSON.stringify({...info,op:'ownerCheck',build:a.build,confirm:'save-owner-check'});
    assert.equal((await act(name,{payload})).status,403);
  }
  for(const name of ['musepot','preview']){
    const payload=JSON.stringify({...info,op:'ownerInstall',build:a.build,checkedAt:1,previous:null,confirm:'initialize-ledger'});
    assert.equal((await act(name,{payload})).status,403);
  }
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM mp_owner_check').get().n,0);
  assert.deepEqual([a.installationRows,a.total],[0,0]);
  f.db.exec("INSERT INTO mp_bsuite VALUES ('other','other',0,0,'bound','','')");
  assert.equal((await act('inspect')).state,'foreign');
  assert.equal((await act('transition',start)).status,409);
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM mp_installation').get().n,0);
}
for(const end of ['seal','expire']){
  const f=fixture();
  const act=async(...args)=>JSON.parse((await f.act(...args)).result);
  const call=(op,q)=>act(op,{payload:JSON.stringify(q)});
  const change=args=>act('transition',args);
  assert.equal((await act('inspect',{},null)).state,'owner-required');
  assert.equal((await act('transition',start,null)).status,403);
  assert.equal((await act('verifyServices',{},null)).status,403);
  for(const [name,args] of [['runSuite',suite],['suiteRead',state],['suiteChunk',first]])
    assert.equal((await act(name,args,null)).status,403);
  for(const name of ['audit','suiteExport'])assert.equal((await act(name,{index:0},null)).status,403);
  assert.equal(f.queries,0);
  assert.equal((await act('audit')).status,409);
  assert.equal((await act('suiteExport',{index:0})).status,404);
  assert.equal((await act('suiteChunk',first)).status,409);
  assert.equal((await act('inspect')).state,'owner-empty');
  assert.equal((await call('musepot',info)).status,503);
  assert.equal((await change(open)).status,409);
  assert.equal((await change(start)).state,'prepared');
  assert.equal((await change(start)).status,409);
  assert.equal((await call('musepot',info)).data.recordCount,1);
  assert.equal((await call('preview',create)).status,403);
  assert.equal((await change(open)).state,'active');
  const progress=(await call('musepot',info)).data;
  assert.equal(progress.recordCount,3);
  assert.equal(progress.current,0);
  assert.equal(progress.rows[0].state,'running');
  assert.equal(progress.rows[1].state,'waiting');
  assert.equal((await call('musepot',info)).data.entryReady,false);
  assert.equal((await call('musepot',create)).status,403);
  assert.equal((await call('musepot',{op:'deliver',approved:true})).status,403);
  const both=await Promise.all([call('preview',create),call('preview',create)]);
  assert.deepEqual(both.map(r=>r.status).sort(),[200,409]);
  assert.equal((await act('verifyServices')).status,409);
  const items=JSON.parse(f.db.prepare('SELECT body FROM mp_installation').get().body);
  const project=items.find(r=>r.kind==='projects').value;
  project.title='灯塔末班船 · 联测';
  items.push({kind:'shots',value:{id:'abcd',project_id:project.id,visual:'灯塔远景'}});
  f.db.prepare('UPDATE mp_installation SET body=?').run(JSON.stringify(items));
  if(end==='seal'){
    const race=await Promise.all([act('verifyServices'),act('verifyServices')]);
    assert.deepEqual(race.map(r=>r.state??r.status).sort(),[409,'verified']);
    const {services,applicationAttempts,calibration}=await act('inspect');
    assert.equal(applicationAttempts,0);assert.equal(calibration,1);
    assert.deepEqual(Object.keys(services.routes).filter(id=>services.routes[id].probe),['write','writeImages','associate','image','answer','summarize','chat']);
    assert.equal(services.routes.answer.probe.readOnly,true);
    assert.equal(services.routes.chat.probe.stopAt,'beforeCall');
    for(const id of ['transcribe','dictation','video','longVideo','referenceImage','editing']){
      const route=services.routes[id];
      assert.equal(route.status,501);assert.equal(route.probe,null);
      assert.deepEqual([route.contract.denied,route.contract.foreign,route.contract.stale],[403,403,409]);
      assert.equal(route.contract.rejected,422);assert.match(route.contract.sha256,/^[a-f0-9]{64}$/);
    }
    assert.equal((await act('suiteRead',state)).phase,'empty');
    assert.equal((await act('suiteChunk',first)).status,409);
    const begin={phrase:suite.phrase};
    assert.equal((await act('suiteBegin',begin,null)).status,403);
    const {session}=await act('suiteBegin',begin);
    assert.ok(session);
    assert.equal((await act('suiteRead',state)).phase,'bound');
    assert.equal((await act('suiteBegin',begin)).status,409);
    suite.session=first.session=session;
    const mismatch=JSON.stringify({...JSON.parse(session),manifestSha256:'0'.repeat(64)});
    assert.equal((await act('suiteChunk',{...first,session:mismatch})).status,409);
    assert.equal((await act('suiteChunk',{...first,data:'wrong'})).status,422);
    assert.equal((await act('runSuite',suite)).status,409);
    for(const [id,value] of seed().files){
      for(let pos=0;pos<value.length;pos+=32768){
        const ack=await act('suiteChunk',{session,id,index:pos/32768+1,data:value.slice(pos,pos+32768)});
        assert.equal(ack.duplicate,false);
      }
    }
    assert.equal((await act('suiteChunk',first)).duplicate,true);
    assert.equal((await act('runSuite',{phrase:''})).status,403);
    assert.equal((await act('runSuite',{...suite,session:mismatch})).status,409);
    const claims=await Promise.all([act('runSuite',suite),act('runSuite',suite)]);
    // Promise.all preserves request order. Either request can claim the SQLite row.
    console.log('offline-only: runSuite',JSON.stringify(claims.map(({phase,status})=>({phase,status}))));
    const winner=claims.findIndex(r=>r.phase==='finished'&&r.status===undefined);
    assert.notEqual(winner,-1,'runSuite: expected one finished response');
    assert.deepEqual(claims[1-winner],{status:409,error:'Unavailable'});
    const result=claims[winner];
    const report=JSON.parse(result.report);
    assert.equal(Object.keys(report.results).length,16);
    assert.deepEqual(report.commits.map(c=>[c.importRound,c.seq,c.committed]),[[1,1,true],[2,2,true]]);
    assert.deepEqual(report.commits[0].idMap,report.commits[1].idMap);
    assert.equal(report.guards.before,report.guards.after);
    assert.equal(report.guards.foreignTarget,403);
    const stored=await act('suiteRead',state);
    assert.equal(stored.phase,'finished');
    assert.equal(stored.report,result.report);
    assert.equal((await act('suiteRead',{kind:'B07',index:0})).status,422);
    assert.ok((await act('suiteExport',{index:0})).data);
    assert.equal(f.calls,0);
  }else{
    f.db.exec('UPDATE mp_installation SET attempts=1');
    assert.equal((await act('verifyServices')).status,409);
    f.db.exec('UPDATE mp_installation SET attempts=0');
  }
  if(end==='expire'){
    f.db.exec('UPDATE mp_installation SET expires=0');
    assert.equal((await act('inspect')).state,'expired');
    assert.equal((await act('verifyServices')).status,409);
    assert.equal((await call('preview',{...create,expected:1})).status,403);
  }
  assert.equal((await act('audit')).status,409);
  assert.equal((await change(seal)).state,'sealed');
  const final=(await call('musepot',info)).data;
  assert.equal(final.entryReady,false);
  assert.equal(final.recordCount,end==='seal'?13:3);
  if(end==='seal'){
    assert.equal(final.phase,'blocked');
    assert.equal(final.current,9);
    assert.ok(final.rows.every(row=>row.state==='pending'));
  }
  const audit=await act('audit');
  assert.equal(audit.state,'sealed');
  assert.equal(audit.applicationAttempts,end==='seal'?0:null);
  assert.equal(audit.platformDispatchCount,null);
  assert.match(audit.hostDigest,/^[a-f0-9]{64}$/);
  assert.equal(audit.runId,end==='seal'?JSON.parse(suite.session).runId:null);
  assert.equal((await act('runSuite',suite)).status,409);
  assert.equal((await act('suiteChunk',first)).status,409);
  assert.equal((await act('suiteRead',state)).phase,end==='seal'?'finished':'empty');
  assert.equal((await call('preview',{...create,expected:1})).status,403);
  assert.equal((await call('musepot',{...create,expected:1})).status,403);
  assert.equal((await act('inspect')).counts.projects,1);
  assert.equal((await change(start)).status,409);
  assert.equal((await act('verifyServices')).status,409);
  assert.equal(!!(await act('inspect')).services,end==='seal');
  f.db.close();
  console.log('offline-only: official RPC locked, preview, CAS, '+end+' OK');
}
