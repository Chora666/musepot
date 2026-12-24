// Import only in a private, independently isolated diagnostic build.
import {run,runtime} from '../probe.mjs';
import {dryRun} from '../media/probe.mjs';
import {createBoundary} from '../combined/guards.mjs';
import {cell,snapshotStore} from './store.mjs';

const key='mp-r3-64.bin';
const text=x=>typeof x==='string'&&x.trim().length>0;
const hex=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const ensure=(value,reason)=>{if(!value)throw Error(reason);};
const sha=async data=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',data)),
  n=>n.toString(16).padStart(2,'0')).join('');

function owner(ctx,c){
  const v=ctx.viewer;
  return v?.source==='local' && v.authenticated===true && v.isOwner===true &&
    text(c.owner) && v.userId===c.owner && v.ownerUserId===c.owner &&
    v.spaceSlug===c.target && ctx.slug===c.target &&
    (v.delegate==null||v.delegate===false)&&v.onBehalfOf==null;
}

export function plan(backend,media){
  return [[...(backend?['closed','seed']:[]),...(media?['serverPut','browserVerifyPut']:[])],
    [...(backend?['resume']:[]),...(media?['serverReopen','browserVerifyReopen']:[])],
    ...(backend?[['verify','seal']]:[])];
}

async function identity(c){
  ensure([c.run,c.target,c.owner,c.build,c.storage,c.salt,c.sdkVersion].every(text)&&
    c.salt.length>=32 && hex(c.manifestSha256) && /^B[0-9]{2,4}$/.test(c.buildAlias) &&
    /^\d+\.\d+\.\d+$/.test(c.sdkVersion) && typeof c.backend==='boolean' && typeof c.media==='boolean','scope');
  const scopeDigest=await sha(new TextEncoder().encode(JSON.stringify(['r3',c.salt,c.run,c.target,
    c.owner,c.build,c.buildAlias,c.manifestSha256,c.sdkVersion,c.storage,c.backend,c.media,c.expiresAt])));
  return {version:'1.0.23',kit:'combined-zero-v3',scopeDigest,manifestSha256:c.manifestSha256,
    buildAlias:c.buildAlias,sdkVersion:c.sdkVersion,backend:c.backend,media:c.media};
}

// Only this read-only observer sees original capability shapes. Never inspect deny stubs.
export async function inspect(ctx,c){
  const methods={generateMedia:typeof ctx.tool?.generate_media==='function',
    spawnTask:typeof ctx.agent?.spawnTask==='function',status:typeof ctx.agent?.status==='function',
    db:typeof ctx.db==='function',blobPut:typeof ctx.blobs?.put==='function',
    blobHead:typeof ctx.blobs?.head==='function',blobUrl:typeof ctx.blobs?.getUrl==='function'};
  return {identity:await identity(c),entryReady:c.entryReady===false?false:null,
    viewerPresent:ctx.viewer!=null,ownerShape:owner(ctx,c),methods,runtime:await runtime(),
    simulation:await dryRun()};
}

function allowed(c){
  return c.entryReady===false && c.isolated===true && c.buildVerified===true &&
    c.dispatchCovered===true && c.casVerified===true && c.ownerVerified===true &&
    (c.backend||c.media) && (!c.media||(c.exclusiveKey===true&&c.privateSameOrigin===true));
}

export function rounds(identity,steps,pending,reason){
  return plan(identity.backend,identity.media).map(group=>{
    const count=group.filter(name=>steps.some(p=>p.phase===name)).length;
    if(count===group.length)return 'ok';
    if(group.includes(pending)&&reason)return 'failed';
    return count?'partial':reason?'blocked':'not_run';
  });
}

// Bind *fixed* actions in the trusted wrapper. The caller cannot supply c, query or blobs.
// blobs is a fixed-key adapter; head returns null only for proven absence.
export async function actions(ctx,c,query,blobs){
  ensure(owner(ctx,c)&&text(ctx.invocationId),'owner');
  const id=await identity(c);
  const call=ctx.invocationId;
  const db=cell(query,id.scopeDigest,call);
  const scope={user:c.owner,target:c.target,build:c.build,version:id.version};
  const order=plan(c.backend,c.media).flat();
  let calibration=0;
  const boundary=await createBoundary({
    read:k=>k==='calibration'?calibration:db.attempts(),
    increment:k=>k==='calibration'?++calibration:db.deny()
  });
  async function deny(){await boundary.deny();throw Error('dispatch');}
  const disabled=keys=>Object.freeze(Object.fromEntries(keys.map(k=>[k,deny])));
  // Facade for the adapter only. No raw tools, transport, DB or Blob client in the probe.
  const restricted=Object.freeze({
    agent:disabled(['spawnTask','send','status']),inference:disabled(['complete']),
    tool:disabled(['weather','sports_data','finance','finance_ticker','web_search','generate_media','saved_product_lists']),
    executePrivileged:deny
  });
  async function preflight(){
    ensure(allowed(c)&&c.approved===true,'unverified');
    const m=await boundary.read();
    ensure(m.calibration===1&&m.rejected&&m.attempts===0,'meter');
  }
  async function claim(phase){
    await preflight();
    const draft=await db.load(),s=draft.data;
    ensure(!s.pending && text(phase) && order[s.steps.length]===phase,'prerequisite');
    const token=crypto.randomUUID();
    s.pending={phase,token};
    await db.commit(draft);
    return token;
  }
  async function finish(phase,token,observed,next=null){
    await preflight();
    const draft=await db.load(),s=draft.data;
    ensure(s.pending?.phase===phase && s.pending.token===token && order[s.steps.length]===phase,'stale');
    s.steps.push({phase,observed});
    if(next)ensure(order[s.steps.length]===next.phase,'prerequisite');
    s.pending=next;
    await db.commit(draft,s.steps.length===order.length);
  }
  async function fail(reason,seq=null){
    await db.close(reason,seq);
    throw Error(reason);
  }
  async function backend(phase){
    ensure(['closed','seed','resume','verify','seal'].includes(phase),'phase');
    const token=await claim(phase);
    try{
      const result=await run(phase,{scope,caller:{...scope,verified:true,permission:'business'},
        privateTest:true,independentStorage:true,dispatchDisabled:true,
        dispatchCount:async()=> (await boundary.read()).attempts,store:snapshotStore(db,scope,phase,token)});
      ensure(result.ok&&result.dispatchCount===0,'backend');
      await finish(phase,token,result);
      return {phase,ok:true};
    }catch{return fail('backend-failed');}
  }
  async function media(phase){
    ensure(['serverPut','serverReopen'].includes(phase),'phase');
    const token=await claim(phase);
    try{
      let digest;
      if(phase==='serverPut'){
        ensure(await blobs.head(key)===null,'occupied');
        const bytes=crypto.getRandomValues(new Uint8Array(64));
        digest=await sha(bytes);
        ensure((await db.load()).data.pending?.token===token,'expired');
        await blobs.put(key,bytes,{contentType:'application/octet-stream'});
      }else{
        digest=(await db.load()).data.steps.find(v=>v.phase==='serverPut')?.observed.sha256;
      }
      ensure(hex(digest)&&await blobs.head(key)===64,'sample');
      const url=await blobs.getUrl(key);
      ensure(text(url),'locator');
      const put=phase==='serverPut';
      const challenge=crypto.randomUUID();
      await finish(phase,token,{bytes:64,sha256:digest},
        {phase:put?'browserVerifyPut':'browserVerifyReopen',token:challenge});
      return {challenge,receipt:{phase:put?'put':'reopen',sha256:digest,bytes:64,url}};
    }catch{return fail('media-failed');}
  }
  async function browser(phase,challenge,receipt){
    ensure(['browserVerifyPut','browserVerifyReopen'].includes(phase),'phase');
    await preflight();
    const {seq,data:s}=await db.load();
    ensure(s.pending?.phase===phase && s.pending.token===challenge,'stale');
    const previous=s.steps.at(-1),put=phase==='browserVerifyPut';
    if(receipt===null)return fail('browser-failed',seq);
    if(previous.phase!==(put?'serverPut':'serverReopen') || receipt?.phase!==(put?'put':'reopen') ||
      receipt.bytes!==64 || receipt.sha256!==previous.observed.sha256 ||
      receipt.channel!=='owner-page-same-origin'||Object.keys(receipt).length!==4)return fail('browser-mismatch',seq);
    await finish(phase,challenge,{bytes:64,sha256:receipt.sha256,channel:receipt.channel});
    return {phase,ok:true};
  }
  async function report(){
    const row=await db.read();
    const state=row&&JSON.parse(row.body);
    const steps=state?.steps??[];
    const terminal=row?.revoked!=null;
    const complete=steps.length===order.length&&!state?.pending;
    const observed=await boundary.read();
    const attempts=allowed(c)&&row&&row.attempts===observed.attempts?row.attempts:null;
    const pending=state?.pending?.phase??null,reason=row?.reason??null;
    return {identity:id,entryReady:c.entryReady===false?false:null,ownerShape:true,steps,
      pending,rounds:rounds(id,steps,pending,reason),expired:row?row.expired===1:null,
      casObserved:row?row.seq>=2&&row.reason!=='dispatch'&&steps.length>0:null,
      gateState:terminal?'closed':row?.expired?'expired':row?'temporary-only':'never-created',
      revoked:row?terminal:null,independentRead:terminal?text(row.closed_call)&&row.closed_call!==call:null,
      reason,complete,dispatchCount:attempts,
      calibration:observed.calibration,generatedModel:null,quotaAttribution:null,trustedHostCallback:null};
  }
  return {restricted,backend,media,browser,report,
    async start(){
      ensure(allowed(c)&&c.approved===true&&Object.values(await runtime()).every(Boolean),'unverified');
      await db.start(c.expiresAt);
    },
    async stop(){
      const row=await db.read();
      if(!row||row.revoked!=null)return false;
      const s=JSON.parse(row.body);
      return db.close(row.expired?'expired':s.steps.length===order.length&&!s.pending?'finished':'interrupted');
    }};
}
