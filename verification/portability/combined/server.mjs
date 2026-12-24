// Private diagnostic only. The client never supplies ctx, policy, identity, keys or adapters.
import {runtime,run} from '../probe.mjs';
import {dryRun} from '../media/probe.mjs';
import {measure,transactionReady} from './guards.mjs';

const nonempty=v=>typeof v==='string' && v.trim().length>0;
const requireOK=(ok,code)=>{if(!ok)throw Error(code);};
const key='combined-probe-64.bin';
const dbSteps=['closed','seed','resume','verify','seal'];
const mediaSteps=['put','reopen'];
const hash=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),
  n=>n.toString(16).padStart(2,'0')).join('');

function owner(ctx){
  const v=ctx.viewer;
  return v?.source==='local' && v.authenticated===true && v.isOwner===true &&
    nonempty(ctx.slug) && v.spaceSlug===ctx.slug && nonempty(v.userId) && v.userId===v.ownerUserId &&
    (v.delegate==null || v.delegate===false) && v.onBehalfOf==null;
}

// No database initialization, Blob calls, SDK calls, asset URLs or identifiers.
export async function inspect(ctx){
  const methods={
    generateMedia:typeof ctx.tool?.generate_media==='function',
    spawnTask:typeof ctx.agent?.spawnTask==='function',status:typeof ctx.agent?.status==='function',
    db:typeof ctx.db==='function',
    blobPut:typeof ctx.blobs?.put==='function',blobHead:typeof ctx.blobs?.head==='function',
    blobUrl:typeof ctx.blobs?.getUrl==='function'
  };
  const report={methods,viewerPresent:ctx.viewer!=null,ownerShape:owner(ctx),runtime:await runtime()};
  try{report.simulation=await dryRun();}
  catch{report.simulation=null;}
  return report;
}

async function authorize(ctx,host,p,scope){
  requireOK(owner(ctx),'Owner page required');
  requireOK(p?.ownerVerified===true && p.owner===ctx.viewer.userId &&
    p.target===ctx.slug && p.privateTest===true && p.entryReady===false &&
    p.buildVerified===true && nonempty(p.build) && p.version==='1.0.23' &&
    p.accessActive===true && Number.isSafeInteger(p.expiresAt) && p.expiresAt>Date.now() &&
    p.atomicClose===true && p.revokedAt===null && p.dispatchDisabled===true && p.dispatchCovered===true &&
    nonempty(p.run) && (!scope || (scope.user===p.owner && scope.target===p.target && scope.run===p.run && scope.build===p.build)),
    'Scope or authorization unavailable');
  requireOK(await measure(host)===0,'Dispatch count unavailable or nonzero');
}

async function initialPolicy(ctx,host){
  requireOK(owner(ctx),'Owner page required');
  const p=await host.policy();
  await authorize(ctx,host,p);
  return p;
}

// Private diagnostic metadata only. Never infer transaction support from a nested BEGIN.
export async function probeTransaction(ctx,host){
  const p=await initialPolicy(ctx,host);
  const scope={user:p.owner,target:p.target,build:p.build,version:p.version,run:p.run};
  const mode=p.transactionMode;
  requireOK(p.databaseIsolated===true && ['dedicated','native'].includes(mode) &&
    typeof host.store?.transaction==='function','Database not ready');
  requireOK(await host.claim('transactions',scope)===true,'Step unavailable');
  await authorize(ctx,host,await host.policy(),scope);
  const key='combined-rollback';
  const marker=Error('Rollback requested');
  const nonce=crypto.randomUUID();
  let rolledBack=false;
  try{
    await host.store.transaction(scope,async tx=>{
      requireOK(tx.entryReady===false && await tx.get('_meta',key)===null,'Diagnostic unavailable');
      await tx.put('_meta',key,nonce);
      requireOK(await tx.get('_meta',key)===nonce,'Diagnostic read failed');
      throw marker;
    });
  }catch(error){
    requireOK(error===marker,'Transaction not confirmed');
    rolledBack=true;
  }
  requireOK(rolledBack,'Rollback not confirmed');
  const empty=await host.store.transaction(scope,async tx=>
    tx.entryReady===false && await tx.get('_meta',key)===null);
  requireOK(empty===true,'Rollback not confirmed');
  await authorize(ctx,host,await host.policy(),scope);
  return {mode,boundRead:true,rollback:true,independentRead:true};
}

// The host must also enforce the same policy atomically at each write/commit.
export async function step(phase,ctx,host){
  const backend=dbSteps.includes(phase);
  requireOK(backend||mediaSteps.includes(phase),'Unknown phase');
  const p=await initialPolicy(ctx,host);
  const scope={user:p.owner,target:p.target,build:p.build,version:p.version,run:p.run};
  if(backend){
    requireOK(p.databaseIsolated===true && transactionReady(p.transactions) && p.transactionMode===p.transactions.mode &&
      typeof host.store?.transaction==='function','Database not ready');
  }else{
    requireOK(p.blobsIsolated===true && p.exclusiveKey===true && p.sameOriginRead===true &&
      ['put','head','getUrl'].every(m=>typeof ctx.blobs?.[m]==='function'),'Blob not ready');
  }
  requireOK(await host.claim(phase,scope)===true,'Step unavailable');
  await authorize(ctx,host,await host.policy(),scope);
  let result;
  if(backend){
    result=await run(phase,{scope,caller:{...scope,verified:true,permission:'business'},
      store:host.store,privateTest:p.privateTest,independentStorage:p.databaseIsolated,
      dispatchDisabled:p.dispatchDisabled,dispatchCount:()=>measure(host)});
  }else{
    let sha256;
    if(phase==='put'){
      requireOK(await host.head(key)===null,'Sample key not confirmed empty');
      const bytes=crypto.getRandomValues(new Uint8Array(64));
      sha256=await hash(bytes);
      await authorize(ctx,host,await host.policy(),scope);
      await ctx.blobs.put(key,bytes,{contentType:'application/octet-stream'});
      await authorize(ctx,host,await host.policy(),scope);
      requireOK(await host.recordDigest(scope,sha256)===true,'Digest not recorded');
    }else{
      sha256=await host.readDigest(scope);
      requireOK(typeof sha256==='string' && /^[a-f0-9]{64}$/.test(sha256),'Missing digest');
    }
    requireOK(await host.head(key)===64,'Unexpected sample size');
    // Keep this temporary locator in the private page only. Never log/export it.
    const url=await ctx.blobs.getUrl(key);
    requireOK(nonempty(url),'Missing locator');
    result={phase,bytes:64,sha256,url};
  }
  await authorize(ctx,host,await host.policy(),scope);
  return result;
}

// Route both browser success and failure through the same locked pending claim.
// The server selects phase from the claim. A client cannot supply a new digest.
export async function finishMedia(phase,ctx,host,receipt){
  const p=await initialPolicy(ctx,host);
  const scope={user:p.owner,target:p.target,build:p.build,version:p.version,run:p.run};
  return host.withPendingMedia(scope,async tx=>{
    const current=await tx.policy();
    await authorize(ctx,host,current,scope);
    requireOK(current.blobsIsolated===true && current.exclusiveKey===true && current.sameOriginRead===true &&
      mediaSteps.includes(phase) && phase===tx.phase && tx.pending===true,'Claim unavailable');
    const valid=receipt?.phase===tx.phase && receipt.bytes===64 &&
      receipt.channel==='owner-page-same-origin' && /^[a-f0-9]{64}$/.test(tx.sha256) &&
      receipt.sha256===tx.sha256 && Object.keys(receipt).length===4;
    const result=valid?{phase:tx.phase,bytes:64,sha256:tx.sha256,channel:receipt.channel}:null;
    requireOK(await tx.finishOnce(result)===true,'Claim unavailable');
    return result;
  });
}
