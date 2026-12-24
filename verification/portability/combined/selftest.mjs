// Offline-only fixtures. Never install on a host.
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {recordsDDL,sqliteStore} from '../../../prototype/install/records.mjs';
import {createBoundary,measure,transactionReady,closedAfterRevoke,roundStates} from './guards.mjs';
import {inspect,step,finishMedia,probeTransaction} from './server.mjs';
import {verifySample} from './client.mjs';

export async function offline(){
  const dir=mkdtempSync(join(tmpdir(),'mp-combined-'));
  const unique=new Set();
  let blob=null,digest=null,forbidden=0,puts=0;
  const trap=()=>{forbidden++;throw Error('SDK call');};
  const policy={ownerVerified:true,owner:'demo',target:'sandbox',privateTest:true,entryReady:false,
    buildVerified:true,build:'offline',version:'1.0.23',accessActive:true,expiresAt:Date.now()+60000,
    dispatchDisabled:true,dispatchCovered:true,run:'run',atomicClose:true,revokedAt:null,databaseIsolated:true,
    transactionMode:'dedicated',transactions:null,blobsIsolated:true,
    exclusiveKey:true,sameOriginRead:true};
  const ctx={slug:'sandbox',viewer:{source:'local',authenticated:true,isOwner:true,
    spaceSlug:'sandbox',userId:'demo',ownerUserId:'demo'},db:trap,tool:{generate_media:trap},
    agent:{spawnTask:trap,status:trap},blobs:{head:trap,put:(_,data)=>{puts++;blob=data.slice();},
      getUrl:()=>'/private/sample'}};
  const counter=(application=0)=>({application,calibration:0,
    read(k){return this[k];},increment(k){this[k]++;}});
  const host={boundary:await createBoundary(counter()),policy:()=>policy,
    claim:phase=>{if(unique.has(phase))return false;unique.add(phase);return true;},
    head:()=>blob?.length??null,recordDigest:(_,sha)=>{digest=sha;return true;},readDigest:()=>digest};
  const original={fetch:globalThis.fetch,location:globalThis.location,document:globalThis.document};
  try{
    const audit=await inspect({...ctx,viewer:null});
    assert.equal(audit.ownerShape,false);
    assert(audit.simulation && Object.values(audit.runtime).every(Boolean));
    const owner=await inspect(ctx);
    assert(owner.ownerShape && Object.values(owner.methods).every(Boolean));
    assert.deepEqual([puts,forbidden,unique.size],[0,0,0]);
    for(const viewer of [null,...[{source:'remote'},{isOwner:false},{userId:'x'},{authenticated:false},
      {delegate:true},{onBehalfOf:'x'},{spaceSlug:'other'}].map(v=>({...ctx.viewer,...v}))])
      await assert.rejects(step('put',{...ctx,viewer},host),/Owner/);
    for(const change of [{atomicClose:false},{ownerVerified:false},{owner:'other'},{buildVerified:false},{entryReady:true},
      {target:'x'},{privateTest:false},{expiresAt:0},{accessActive:false},{dispatchDisabled:false},
      {blobsIsolated:false},{exclusiveKey:false},{sameOriginRead:false}])
      await assert.rejects(step('put',ctx,{...host,policy:()=>({...policy,...change})}),/Scope|Blob/);
    for(const count of [1,null])
      await assert.rejects(step('put',ctx,{...host,boundary:await createBoundary(counter(count))}),/Dispatch/);
    const fake={...host,boundary:{read:()=>({attempts:0})},dispatchCount:()=>0};
    await assert.rejects(step('put',ctx,fake),/Dispatch/);
    await assert.rejects(createBoundary({read:()=>0,increment:()=>{}}),/calibration/);
    const logged=counter();
    const boundary=await createBoundary(logged);
    assert.deepEqual(await boundary.read(),{calibration:1,rejected:true,attempts:0});
    assert.equal(await boundary.deny(),false);
    assert.equal(logged.application,1);
    assert.equal(await measure({...host,boundary}),null);
    const proof={mode:'dedicated',boundRead:true,rollback:true,independentRead:true};
    for(const transactions of [true,{nestedRejected:true},...['busy','timeout','syntax'].map(mode=>({...proof,mode})),
      {...proof,rollback:false},{...proof,independentRead:false}]){
      assert(!transactionReady(transactions));
      await assert.rejects(step('closed',ctx,{...host,store:{transaction:trap},policy:()=>({...policy,transactions})}),/Database/);
    }
    await assert.rejects(step('closed',ctx,host),/Database/);
    await assert.rejects(step('put',ctx,{...host,policy:()=>({...policy,dispatchCovered:false})}),/Scope/);
    await assert.rejects(step('generate',ctx,host),/Unknown/);
    assert.equal(unique.size,0);

    for(const message of ['busy','timeout','syntax error']){
      const broken={transaction(){throw Error(message);}};
      await assert.rejects(probeTransaction(ctx,{...host,claim:()=>true,store:broken}),/not confirmed/);
    }
    let leaked=null;
    const broken={transaction:(_,fn)=>fn({entryReady:false,get:()=>leaked,put:(_k,_id,v)=>{leaked=v;}})};
    await assert.rejects(probeTransaction(ctx,{...host,claim:()=>true,store:broken}),/Rollback/);
    await assert.rejects(probeTransaction(ctx,{...host,store:broken,policy:()=>({...policy,transactionMode:null})}),/Database/);
    const backend=[];
    for(const phase of ['closed','seed','resume','verify','seal']){
      const db=new DatabaseSync(join(dir,'offline.db'));
      try{
        if(phase==='closed')db.exec(recordsDDL);
        const store=sqliteStore((s,args)=>db.prepare(s).all(...args),
          scope=>({...scope,entryReady:!['closed','seal'].includes(phase)}));
        if(phase==='closed'){
          policy.transactions=await probeTransaction(ctx,{...host,store});
          assert.deepEqual(policy.transactions,proof);
        }
        const result=await step(phase,ctx,{...host,store,policy:()=>({...policy,blobsIsolated:false})});
        assert(result.ok,JSON.stringify(result)); backend.push(result);
      }finally{db.close();}
    }
    assert(backend.slice(1,4).every(r=>r.fingerprint===backend[1].fingerprint));

    globalThis.document={baseURI:'https://demo.invalid/app/'};
    globalThis.location={origin:'https://demo.invalid'};
    globalThis.fetch=async (url,options)=>{
      assert.equal(url.href,'https://demo.invalid/private/sample');
      assert.equal(options.redirect,'error');
      assert.equal(options.cache,'no-store');
      return new Response(blob);
    };
    const first=await step('put',ctx,{...host,policy:()=>({...policy,transactions:false})});
    const media=[await verifySample(first)];
    await assert.rejects(step('put',ctx,host),/unavailable/);
    await assert.rejects(step('put',ctx,{...host,claim:()=>true}),/empty/);
    const second=await step('reopen',ctx,host);
    media.push(await verifySample(second));
    assert.equal(media[0].sha256,media[1].sha256);
    assert(!('url' in media[0]));
    let saved;
    const tx={phase:'put',pending:true,sha256:digest,policy:()=>policy,
      finishOnce(result){saved=result;this.pending=false;return true;}};
    const recorder={...host,withPendingMedia:(_,fn)=>fn(tx)};
    for(const change of [{revokedAt:1},{expiresAt:0},{accessActive:false},{run:'other'},{build:'other'}]){
      tx.policy=()=>({...policy,...change});
      for(const value of [media[0],null])await assert.rejects(finishMedia('put',ctx,recorder,value),/Scope/);
      assert.equal(saved,undefined);
    }
    tx.policy=()=>policy;
    await assert.rejects(finishMedia('reopen',ctx,recorder,null),/Claim/);
    assert.deepEqual(await finishMedia('put',ctx,recorder,media[0]),media[0]);
    await assert.rejects(finishMedia('put',ctx,recorder,null),/Claim/);
    tx.pending=true;
    assert.equal(await finishMedia('put',ctx,recorder,{...media[0],sha256:'bad'}),null);
    assert.equal(saved,null);
    const v={control:'revoked',gate:'closed',scopeDigest:'a'.repeat(64),readOnly:true,revokedAtCall:1,readAtCall:2};
    const report={backend,media,scopeDigest:'a'.repeat(64),blocked:[],evidence:{revocation:v}};
    assert(closedAfterRevoke(report));
    for(const change of [{gate:'open'},{gate:'never-created'},{readAtCall:1},{scopeDigest:'diff'},{readOnly:false}]){
      assert(!closedAfterRevoke({...report,evidence:{revocation:{...v,...change}}}));
    }
    assert.deepEqual(roundStates(report),['ok','ok','ok']);
    assert.equal(roundStates({...report,blocked:['put.failed']})[0],'failed');
    assert.equal(roundStates({...report,backend:[{phase:'closed',ok:false}]})[0],'failed');
    assert.equal(roundStates({...report,media:[]})[0],'partial');
    assert.equal(roundStates({...report,media:[media[0],media[0]]})[0],'failed');
    assert.equal(roundStates({...report,media:[media[0],{...media[1],sha256:'bad'}]})[1],'failed');
    assert.equal(roundStates({...report,backend:[],media:[],blocked:['put.blocked']})[0],'blocked');
    assert.equal(roundStates({...report,backend:[],media:[]})[0],'not_run');
    for(const url of ['https://other.invalid/k','//other.invalid/k','data:,bad','https://user@demo.invalid/k'])
      await assert.rejects(verifySample({...second,url}),/same-origin/);
    blob[0]^=1;
    await assert.rejects(verifySample(second),/mismatch/);
    blob=new Uint8Array(65);
    await assert.rejects(verifySample(second),/Oversized/);
    blob=new Uint8Array(63);
    await assert.rejects(verifySample(second),/Truncated/);
    assert.deepEqual([puts,forbidden],[1,0]);
    return {environment:'offline-only',audit,owner,backend,media};
  }finally{
    Object.assign(globalThis,original);
    rmSync(dir,{recursive:true,force:true});
  }
}
