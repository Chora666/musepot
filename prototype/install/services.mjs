// Server only. Shared by the report, workspace and installed adapters.
export const serviceFeatures = {
  write:'MP-035', writeImages:'MP-035', associate:'MP-037',
  transcribe:'MP-026', dictation:'MP-026',
  image:'MP-048', referenceImage:'MP-048', video:'MP-049',
  longVideo:'MP-057', answer:'MP-063', chat:'MP-085', summarize:'MP-088', editing:'MP-068'
};

export function isGuidance(text,mode,useDirection){
  return !useDirection && mode==='chat' && /怎么|为什么|为何|哪里|如何|能否|是什么|在哪|how|where|why|what is/i.test(text) && !/(历史消息|之前|上次|记得|回忆|previously|last time|recall|remember|帮我|请把|创建|新建|整理|批量|重命名|改名|生成一|查询|状态|进度|失败|重试|status|几条|多少|列出|分析|制作|剪成|做一|create|list|rename|organize|make|build|analy[sz]e)/i.test(text);
}

const filled = value => typeof value==='string' && value.trim().length>0;
const reject = (status,message) => { throw Object.assign(Error(message),{status}); };

export function validServiceRoute(branch,{mode,completion}){
  if(branch==='answer'||branch==='summarize')return mode==='direct' && completion==='inline';
  return ['direct','delegate'].includes(mode) && ['inline','lookup','callback'].includes(completion);
}

// Called after the private business handler resolves ownership, files and revisions.
// The host supplies pure SDK argument builders and the separate first external call.
function serviceRouter(bindings, access, probe){
  async function run(branch,input){
    const binding=bindings?.[branch];
    if(!Object.hasOwn(serviceFeatures,branch) || !binding ||
       !validServiceRoute(branch,binding) ||
       typeof binding.prepare!=='function' || typeof binding.invoke!=='function')
      reject(501,'Missing binding: '+branch);
    const {mode,completion}=binding;
    if(await access?.authorize?.(branch,input)!==true)reject(403,'Service not authorized');
    if(mode==='delegate' && await access.isolated?.(branch,input)!==true)
      reject(403,'Delegation not isolated');
    if(completion==='callback' && await access.callbackReady?.(branch,input)!==true)
      reject(403,'Callback unavailable');
    const args=await binding.prepare(input);
    if(!args || typeof args!=='object' || Array.isArray(args) || !Object.keys(args).length)
      reject(400,'Invalid service arguments');
    if(probe)return {branch,mode,completion,stopAt:'beforeCall',dispatchCount:0,
      ...(branch==='answer' && {readOnly:true})};
    const result=await binding.invoke(args);
    if(branch==='answer' && (!filled(result?.text) || Object.keys(result).some(k=>!['text','candidates','target'].includes(k))))
      reject(422,'Invalid read-only reply');
    return result;
  }

  return {
    write:input=>run(input.images?.length?'writeImages':'write',input),
    image(input){
      if(!filled(input.prompt))reject(400,'Missing image prompt');
      if(input.references!==undefined&&!Array.isArray(input.references))reject(422,'Invalid references');
      return run(input.references?.length?'referenceImage':'image',input);
    },
    associate:input=>run('associate',input),
    transcribe:input=>run('transcribe',input),
    dictation:input=>run('dictation',input),
    video:input=>run('video',input),
    longVideo:input=>run('longVideo',input),
    editing:input=>run('editing',input),
    conversation(input){
      const {agent,control,data}=input;
      if(!filled(data?.text)||!filled(control?.mode))reject(400,'Missing chat message or mode');
      if(!isGuidance(data.text,control.mode,data.context?.useDirection))return run('chat',input);
      if(!data.context)reject(409,'Missing guidance context');
      return run('answer',{control,agent:{core:agent?.core,modules:agent?.modules,version:agent?.version,
        path:'answer',read:[],plans:[]},data});
    },
    summarize({instruction,previous,messages,consolidate}){
      if(!filled(instruction)||!Array.isArray(messages)||!messages.length)reject(400,'Missing history');
      return run('summarize',{instruction,previous,messages,consolidate});
    }
  };
}

// Select only at server composition time. Never expose a mode flag to a client.
export const probeServices=(bindings,access)=>serviceRouter(bindings,access,true);
export const bindServices=(bindings,access)=>serviceRouter(bindings,access,false);

// Host transaction must lock the original request and current resource revision.
// Caller identity comes from the authenticated runtime, never the callback body.
export async function acceptCallback(caller,event,store){
  if(caller?.verified!==true || !filled(caller.id) || caller.permission!=='callback')
    reject(403,'Unverified callback');
  if(!filled(event?.request_id))reject(400,'Missing request_id');
  return store.transaction(event.request_id, async tx=>{
    const task=tx.task;
    if(!task || task.caller!==caller.id || task.request_id!==event.request_id ||
       tx.entryReady!==true || tx.delegationEnabled!==true || tx.currentProject!==task.project)
      reject(403,'Unrelated callback');
    for(const key of ['taskId','user','target','build','version','project','session','branch','attempt','scope']){
      if(!filled(task[key]) || task[key]!==event[key])reject(403,'Callback mismatch: '+key);
    }
    if(task.branch==='chat' && (event.conversation_id!==task.session||tx.currentConversation!==task.session))
      reject(403,'Conversation mismatch');
    if(!Number.isSafeInteger(task.revision)||task.revision<0||task.revision!==event.revision)
      reject(409,'Callback version mismatch');
    if(task.state==='done')return {duplicate:true};
    if(task.state!=='running'||tx.currentRevision!==task.revision || tx.active!==true)
      reject(409,'Inactive task');
    if(event.error!=null || event.result==null || await tx.validate(event.result)!==true)reject(422,'Invalid result');
    await tx.complete(event.result);
    return {duplicate:false};
  });
}

// A provider receives only a validated request. Wire direct, inline providers
// explicitly on the trusted server. No implied delegation or text-only fallbacks.
export function mediaRequest(branch,input){
  const check=ok=>{if(!ok)reject(422,'Invalid media request: '+branch);};
  const id=x=>filled(x)&&/^[a-zA-Z0-9_-]{1,96}$/.test(x);
  const clip=x=>id(x?.asset)&&Number.isSafeInteger(x?.revision)&&x.revision>=0;
  check(id(input?.requestId)&&id(input.project));
  const {requestId,project,prompt,seconds,source}=input;
  const base={requestId,project};
  const ref=x=>({asset:x.asset,revision:x.revision});
  switch(branch){
    case 'transcribe':
      check(clip(source)&&['audio/wav','audio/webm','audio/mp4'].includes(source.mime));
      return {...base,source:{...ref(source),mime:source.mime}};
    case 'dictation':{
      const {session,index,pcm,final}=input;
      check(id(session)&&Number.isSafeInteger(index)&&index>=0&&typeof final==='boolean'&&
        input.rate===16000&&Array.isArray(pcm)&&pcm.length<=80000&&(pcm.length||final)&&
        pcm.every(x=>Number.isInteger(x)&&x>=-32768&&x<=32767));
      return {...base,session,index,rate:16000,pcm:[...pcm],final};
    }
    case 'referenceImage':
      check(filled(prompt)&&Array.isArray(input.references)&&input.references.length>0&&input.references.every(clip));
      check(input.ratio===undefined||['16:9','9:16','1:1','4:3','3:4'].includes(input.ratio));
      return {...base,prompt,...(input.ratio?{ratio:input.ratio}:{}),references:input.references.map(r=>{
        check(r.use===undefined||(filled(r.use)&&r.use.length<=120));
        return {...ref(r),...(r.use?{use:r.use}:{})};
      })};
    case 'video':
    case 'longVideo':{
      check(filled(prompt)&&Number.isInteger(seconds)&&seconds>=4&&seconds<=30&&input.segments===undefined);
      const ratio=input.ratio??'16:9';
      check(['16:9','9:16'].includes(ratio)&&Array.isArray(input.references)&&input.references.every(clip));
      const references=input.references.map(r=>{
        check(r.role===undefined||r.role==='image'||r.role==='previous');
        return r.role?{...ref(r),role:r.role}:ref(r);
      });
      check(references.filter(r=>r.role==='previous').length===(branch==='longVideo'?1:0));
      return {...base,prompt,seconds,references,...(input.ratio!==undefined?{ratio}:{})};
    }
    case 'editing':{
      const {cuts}=input;
      check(Array.isArray(cuts)&&cuts.length>0&&cuts.every(c=>clip(c)&&Number.isSafeInteger(c.start)&&
        c.start>=0&&Number.isSafeInteger(c.end)&&c.end>c.start));
      return {...base,cuts:cuts.map(c=>({...ref(c),start:c.start,end:c.end}))};
    }
    default:reject(501,'Unknown media request');
  }
}

// Resolve grants on the trusted host, never from RPC data. A successful
// check is not a reservation: the provider must recheck on dispatch.
export function prepareMedia(branch,input,grant){
  const request=mediaRequest(branch,input);
  if(grant?.approved!==true||grant.branch!==branch||grant.requestId!==request.requestId||
     grant.project!==request.project)reject(403,'Media outside approved scope');
  if(branch==='dictation'){
    if(grant.session!==request.session||grant.closed!==false||grant.nextIndex!==request.index)
      reject(409,'Dictation session changed');
    return request;
  }
  const clips=request.source?[request.source]:request.cuts??request.references;
  if(!Array.isArray(grant.assets)||grant.assets.length!==clips.length)reject(403,'Media scope mismatch');
  for(const [index,clip] of clips.entries()){
    const item=grant.assets[index];
    if(item?.asset!==clip.asset)reject(403,'Unapproved media');
    if(item.revision!==clip.revision)reject(409,'Stale media');
    const image=['image/jpeg','image/png'].includes(item.mime)||(!request.cuts&&item.mime==='image/webp');
    const video=['video/mp4','video/webm'].includes(item.mime);
    if(clip.role==='previous'?(!video||item.role!=='previous'):request.source?item.mime!==clip.mime:request.cuts?!(image||video):!image)
      reject(422,'Media type mismatch');
    if(request.cuts&&(!Number.isSafeInteger(item.frames)||clip.end>item.frames))
      reject(422,'Cut outside approved frame range');
  }
  return request;
}
