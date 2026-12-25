// Local SQLite only. Two connections, simulated authorities, no host claims.
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {steps} from '../prototype/install/progress.mjs';
import {fixture} from './mock.mjs';
assert.deepEqual(process.argv.slice(2),['hatch','offline','--product']);
const dir=mkdtempSync(join(tmpdir(),'rc6-activation-')),file=join(dir,'test.sqlite');
const {tag:build,revision:version}=JSON.parse(readFileSync('hatch/binding.json'));
let f=fixture(file);
const observer=new DatabaseSync(file,{readOnly:true});
const call=async q=>JSON.parse((await f.act('musepot',{payload:JSON.stringify(q)})).result);
const read=async()=> (await call({op:'installation',version})).data;
const raw=()=>observer.prepare('SELECT * FROM mp_installation').get();
const projects={op:'request',method:'GET',path:'/api/t/projects'};
const sync='installationSync';
try{
  const {scope}=await f.installer();
  const proof=at=>({...scope,verified:true,...at,limits:[]});
  const lock=(changes={})=>async(bound,run)=>{
    assert.deepEqual(bound,scope);
    return run({
      caller:async permission=>({...scope,verified:true,permission}),
      readback:async()=>{
        const row=raw(),{seq,hash}=JSON.parse(row.ledger);
        return {...proof({seq,hash}),entryReady:row.state==='ready'};
      },
      report:async()=>({...scope,progress:[...JSON.parse(raw().ledger).report.progress,...steps.map(step=>({
        step,item:'阶段结论',result:'通过',at:new Date().toISOString(),counts:'1/1',next:'offline',evidence:'fixture only'
      }))]}),
      review:async at=>({...proof(at),installationExit:0}),
      approval:async at=>({...proof(at),permission:'deliver',approved:true}),...changes
    });
  };
  assert.equal((await f.run(sync)).status,503);
  assert.equal((await f.run(sync,lock())).status,409);
  assert.equal((await call({op:'ownerCheck',version,build,confirm:'save-owner-check'})).status,201);
  const init={op:'ownerInstall',version,build,checkedAt:(await read()).checkedAt,confirm:'initialize-ledger',previous:null};
  assert.equal((await call(init)).status,201);
  assert.equal((await f.run(sync,lock())).status,409);
  assert.equal((await call({...init,previous:(await read()).bootstrap.hash,confirm:'confirm-readback'})).status,201);
  // At the handover boundary only one of starting a trial and advancing the ledger can win.
  const second=await read();
  const trial={op:'ownerTrial',build,version,hash:second.bootstrap.hash,mode:'start-60m'};
  const previousInstaller=await f.installer();
  const prefix=await previousInstaller.load();
  const actor={...scope,verified:true,permission:sync};
  const progress=[...prefix.report.progress,{step:'0',item:'offline race',result:'进行中',at:new Date().toISOString()}];
  f.db.exec('SAVEPOINT handover');
  const results=await Promise.all([call(trial),previousInstaller.syncReport(actor,{...scope,progress},prefix)]);
  assert([[201,409],[409,200]].some(pair=>pair.every((status,i)=>results[i].status===status)));
  f.db.exec('ROLLBACK TO handover; RELEASE handover');
  assert.equal((await read()).bootstrap.hash,second.bootstrap.hash);
  const before=raw();
  for(const op of ['runInstallation','installationSync','deliver','activate'])
    assert.equal((await call({op,approved:true,verified:true})).status,403);
  for(const delta of [{target:'another'},{permission:'deliver'},{verified:false},{build:'old'},{user:'another'}])
    assert.equal((await f.run(sync,lock({caller:async()=>({...scope,permission:sync,verified:true,...delta})}))).status,403);
  assert.equal((await f.run(sync,lock({readback:async()=>null}))).status,409);
  for(const delta of [{entryReady:true},{seq:1},{hash:'old'},{target:'wrong'},{verified:false},{build:'old'}]){
    const readback=async()=>({...proof({seq:2,hash:second.bootstrap.hash}),entryReady:false,...delta});
    assert.equal((await f.run(sync,lock({readback}))).reason,'readback-mismatch');
  }
  assert.equal((await f.run('deliver',lock())).status,409);
  assert.deepEqual(raw(),before);
  // Lost independent readback must stop here. Reopen read-only, no repeat write.
  let reads=0;
  const previous=JSON.parse(before.ledger);
  const lost=await f.run(sync,lock({readback:async()=>++reads===1?
    {...proof({seq:previous.seq,hash:previous.hash}),entryReady:false}:null}));
  assert.equal(lost.reason,'readback-unconfirmed');
  assert.equal(JSON.parse(raw().ledger).seq,3);
  assert.equal(f.calls,0);
  f.db.close();f=fixture(file);
  assert.equal((await read()).recordCount,12);
  assert.equal((await read()).entryReady,false);
  // A new explicit report after reconciliation, never a replay of the uncertain write.
  const append=await f.run(sync,lock({report:async at=>{
    assert.equal(at.seq,3);
    return {...scope,progress:[...JSON.parse(raw().ledger).report.progress,
      {step:'4',item:'阶段结论',result:'通过',at:new Date().toISOString(),counts:'1/1',next:'review',evidence:'offline recheck'}]};
  }}));
  assert.equal(append.status,200);
  assert.equal(append.data.seq,4);
  assert.equal(append.data.entryReady,false);
  const stored=raw();
  assert.equal(append.data.hash,JSON.parse(stored.ledger).hash);
  assert.equal((await read()).entryReady,false);
  assert.equal((await call(projects)).status,403);
  for(const rejected of [{review:async()=>null},{approval:async()=>null},
      {approval:async at=>({...proof(at),approved:true,permission:'deliver',hash:previous.hash})},
      {review:async at=>({...proof(at),installationExit:2})}]){
    assert.notEqual((await f.run('deliver',lock(rejected))).status,200);
    assert.deepEqual(raw(),stored);
  }
  assert.equal((await f.run('deliver',lock())).status,200);
  assert.equal((await f.run('deliver',lock())).status,409);
  assert.equal(f.calls,0);
  f.db.close();f=fixture(file);
  assert.equal((await read()).entryReady,true);
  assert.deepEqual((await call(projects)).data,[]);
  assert.equal((await call({op:'request',method:'POST',path:'/api/projects/quick-create',expected:0,body:{}})).status,200);
  assert.equal(f.calls,0);
  f.db.close();f=fixture(file);
  assert.equal((await call(projects)).data.length,1);
  assert.equal(f.calls,0);
  console.log(JSON.stringify({environment:'offline-only',build,simulatedAuthority:true,seq:append.data.seq,
    handoverRace:results.map(r=>r.status),readbackLossDetected:true,readyAfterReopen:true,projects:1,platformAttestation:null,external:0}));
}finally{observer.close();f.db.close();rmSync(dir,{recursive:true,force:true});}
