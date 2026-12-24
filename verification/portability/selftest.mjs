// Offline reference only. Never copy this simulated identity or gate into a host.
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {recordsDDL,sqliteStore} from '../../prototype/install/records.mjs';
import {run} from './probe.mjs';

const tmp=mkdtempSync(join(tmpdir(),'musepot-probe-'));
const scope={user:'sample',target:'offline',build:'offline-only',version:'1.0.23'};
const caller={...scope,verified:true,permission:'business'};
async function execute(phase,extra={}){
  const db=new DatabaseSync(join(tmp,'sample.sqlite'));
  try{
    if(phase==='closed')db.exec(recordsDDL);
    const store=sqliteStore((sql,args)=>db.prepare(sql).all(...args),
      ()=>({...scope,entryReady:!['closed','seal'].includes(phase)}));
    return await run(phase,{scope,caller,store,privateTest:true,independentStorage:true,
      dispatchDisabled:true,dispatchCount:()=>0,...extra});
  }finally{db.close();}
}

try{
  const blocked=await execute('seed',{independentStorage:false});
  assert.equal(blocked.ok,false);
  assert.equal(blocked.blocked,'test environment');
  assert.equal((await execute('seed',{dispatchCount:()=>1})).ok,false);
  assert.equal((await execute('seed',{caller:{...caller,permission:'installationSync'}})).ok,false);
  const phases=[];
  for(const name of ['closed','seed','resume','verify','seal']){
    const result=await execute(name);
    assert(result.ok,JSON.stringify(result));
    phases.push(result);
  }
  assert(phases[1].fingerprint&&phases.slice(1,4).every(r=>r.fingerprint===phases[1].fingerprint));
  console.log(JSON.stringify({environment:'offline-only',hostTested:false,phases},null,2));
}finally{rmSync(tmp,{recursive:true,force:true});}
