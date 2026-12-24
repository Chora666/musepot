// Private server only. No generation, task, status or callback transport.
import {probeServices, acceptCallback} from '../../../prototype/install/services.mjs';

const key = 'musepot-media-probe-v1.bin';
const requireTest = (ok,reason) => { if (!ok) throw Error(reason); };
const digest = async bytes => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),
  n=>n.toString(16).padStart(2,'0')).join('');

async function rejected(action,status) {
  try { await action(); }
  catch (e) { if(e.status===status)return status; throw e; }
  throw Error('Expected refusal '+status);
}

// Synthetic service calls against the original router. Never bind a host method here.
export async function dryRun() {
  let calls=0, writes=0, prepared=0;
  const invoke=()=>{ calls++; throw Error('Unexpected transport'); };
  const input={prompt:'A fictional blue cup on a white table',orientation:'square'};
  const direct={mode:'direct',completion:'inline',invoke,prepare:({prompt,orientation})=>{
    prepared++;
    return {prompt,options:{orientation}};
  }};
  const delegate={mode:'delegate',completion:'callback',prepare:invoke,invoke};
  const bindings={image:direct,video:delegate,longVideo:delegate,editing:delegate};
  const router=probeServices(bindings,{authorize:()=>true,isolated:()=>false,callbackReady:()=>false});
  const image=await router.image(input);
  const reference=await rejected(()=>router.image({...input,references:['fictional']}),501);
  const refusals={};
  for(const name of ['video','longVideo','editing'])
    refusals[name]=await rejected(()=>router[name](input),403);
  const noReturn=probeServices(bindings,{authorize:()=>true,isolated:()=>true,callbackReady:()=>false});
  const callbackGate=await rejected(()=>noReturn.video(input),403);
  const task={caller:'fixture',request_id:'req',taskId:'task',user:'test',target:'private',
    build:'b',version:'1.0.23',project:'p',session:'s',branch:'video',attempt:'try1',
    scope:'node',revision:1,state:'running'};
  const caller={verified:true,id:task.caller,permission:'callback'};
  const event={...task,result:'fixture'};
  const store={transaction:(_,fn)=>fn({task,entryReady:true,delegationEnabled:true,currentProject:'p',
    currentRevision:1,active:true,validate:()=>true,complete:()=>{writes++;task.state='done';}})};
  const missingCaller=await rejected(()=>acceptCallback(null,{...event,verified:true},store),403);
  const wrongTask=await rejected(()=>acceptCallback(caller,{...event,taskId:'other'},store),403);
  const wrongProject=await rejected(()=>acceptCallback(caller,{...event,project:'other'},store),403);
  const stale=await rejected(()=>acceptCallback(caller,{...event,revision:0},store),409);
  const rejectedWrites=writes;
  await acceptCallback(caller,event,store);
  const replay=await acceptCallback(caller,event,store);
  requireTest(image.stopAt==='beforeCall' && image.branch==='image' && prepared===1 && calls===0 &&
    rejectedWrites===0 && writes===1 && replay.duplicate===true,'Router mismatch');
  return {image,reference,refusals,callbackGate,missingCaller,wrongTask,wrongProject,stale,
    rejectedWrites,fixtureWrites:writes,duplicate:replay.duplicate,fixtureCalls:calls};
}

function guard(ctx,host) {
  const v=ctx?.viewer;
  requireTest(host?.enabled===true && host.entryReady===false && host.privateTest===true &&
    typeof host.slug==='string' && host.slug.trim() && ctx.slug===host.slug &&
    v?.authenticated===true && v.isOwner===true && v.spaceSlug===ctx.slug &&
    typeof v.userId==='string' && v.userId.trim() && v.userId===v.ownerUserId &&
    v.userId===host.owner && (v.delegate==null || v.delegate===false) && v.onBehalfOf==null,
    'Private test owner required');
}

// host is server-owned. Never spread a request into host, ctx or the blob adapter.
export async function run(phase,ctx,host) {
  guard(ctx,host);
  requireTest(await host.dispatchCount()===0,'Dispatch count missing or nonzero');
  let result;
  if(phase==='inspect'){
    result={generateMedia:typeof ctx.tool?.generate_media==='function',
      spawnTask:typeof ctx.agent?.spawnTask==='function',status:typeof ctx.agent?.status==='function',
      blobs:ctx.blobs!=null,fixture:await dryRun()};
  } else if(phase==='put'||phase==='reopen'){
    requireTest(ctx.blobs!=null && host.isolatedStore===true,'Independent blob store required');
    let expected;
    if(phase==='put'){
      requireTest(await host.read(key)===null,'Not an empty test key');
      const sample=crypto.getRandomValues(new Uint8Array(64));
      expected=await digest(sample);
      await host.create(key,sample);
    }
    const bytes=await host.read(key);
    requireTest(bytes instanceof Uint8Array && bytes.length===64,'Invalid blob');
    const sha256=await digest(bytes);
    if(phase==='put')requireTest(sha256===expected,'Blob changed');
    result={bytes:bytes.length,sha256};
  } else throw Error('Unknown phase');
  const dispatchCount=await host.dispatchCount();
  requireTest(dispatchCount===0,'Dispatch count missing or nonzero');
  return {phase,result,dispatchCount};
}
