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
