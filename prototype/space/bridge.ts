// The only boundary between the embedded client and the private space action.
export type Invoke = (input: {payload: string}) => Promise<{result: string}>;
const chunkSize = 128 * 1024;
type TransferInit = RequestInit & {onProgress?:(confirmed:number,total:number)=>void};
type Binary = {id:string; size:number; sha:string; mime:string; name?:string};
type Reply = {status:number; data?:unknown; error?:string; revision?:number; file?:Binary; missing?:number};
const hash = async (buffer: ArrayBuffer) => Array.from(
  new Uint8Array(await crypto.subtle.digest('SHA-256',buffer)),
  n => n.toString(16).padStart(2,'0')
).join('');
export type Encode = (bytes: Uint8Array) => string;
function reject(status:number, error:string) {
  return Response.json({error},{status});
}
const valid = (value:unknown):value is number => Number.isSafeInteger(value) && Number(value)>=0;

// Only a lost read can be repeated. Parse and validate the returned receipt outside this helper.
export async function readOnceMore(read:()=>ReturnType<Invoke>,signal:AbortSignal){
  signal.throwIfAborted();
  try { return await read(); }
  catch(error) {
    if(signal.aborted||(error instanceof Error&&error.name==='AbortError')||
        (typeof error==='object'&&error!==null&&'status' in error))throw error;
    return read();
  }
}

export function createTransport(invoke:Invoke, encode:Encode) {
  if(typeof invoke!=='function') throw Error('Missing private workspace action');
  let revision:number|undefined;
  let queue=Promise.resolve();
  type Message={op:string;path?:string;[key:string]:unknown};
  async function rpc(message:Message, signal?:AbortSignal|null):Promise<Reply> {
    const media=message.op==='get'||(message.op==='request'&&message.method==='GET'&&message.path?.startsWith('/api/files/'));
    if(!media)return attempt(message,signal,true);
    // Both metadata and each part get one fresh deadline after a transient fault.
    const transient=[408,500,502,503,504];
    try{
      const reply=await attempt(message,signal,false);
      if(!transient.includes(reply.status))return reply;
    }catch(error){
      if(signal?.aborted||error instanceof SyntaxError||
        (error instanceof Error&&error.name==='AbortError')||
        (error instanceof Error&&error.message==='Invalid space reply')||
        (typeof error==='object'&&error!==null&&'status' in error&&!transient.includes(Number(error.status))))throw error;
    }
    return attempt(message,signal,false);
  }
  async function attempt(message:Message, signal:AbortSignal|null|undefined, retryRead:boolean):Promise<Reply> {
    const resumable=message.op==='begin'||message.op==='put';
    const submitting=message.op==='commit'||message.path==='/api/takes/manual'||(message.method==='POST'&&message.path==='/api/t/projects');
    const reading=message.op==='get'||(message.op==='request'&&message.method==='GET');
    const timeout=AbortSignal.timeout(submitting?60000:30000);
    const active=signal?AbortSignal.any([signal,timeout]):timeout;
    active.throwIfAborted();
    let abort: (()=>void)|undefined;
    try {
      const send=()=>invoke({payload:JSON.stringify(message)});
      const response=reading&&retryRead?readOnceMore(send,active):send();
      const {result}=await Promise.race([response,new Promise<never>((_,fail)=>{
        abort=()=>fail(active.reason);
        active.addEventListener('abort',abort,{once:true});
      })]);
      const reply=JSON.parse(result);
      if(!Number.isInteger(reply?.status)||reply.status<200||reply.status>599||(reply.status>=300&&reply.status<400))throw Error('Invalid space reply');
      if(!reading&&!resumable&&(reply.status>=500||(reply.status<300&&!valid(reply.revision))))throw Error();
      return reply;
    } catch(e) {
      if(!reading&&!resumable)throw new DOMException('提交结果未知，请刷新核对后再决定是否重试。','SaveUnconfirmed');
      if(resumable&&timeout.aborted)throw Error('分片等待超时。请保留当前文件，再次保存将核对并补传缺片。');
      throw e;
    } finally { if(abort)active.removeEventListener('abort',abort); }
  }
  async function read(file:Binary,signal?:AbortSignal|null) {
    if(!file.id||!valid(file.size)||!file.mime||!file.sha)throw Error('Invalid file metadata');
    const count=Math.ceil(file.size/chunkSize);
    const parts:Uint8Array[]=[];
    let next=0;
    async function worker() {
      while(next<count) {
        const index=next++;
        try {
          const {status,data}=await rpc({op:'get',id:file.id,index},signal);
          const part=data as {id:string;index:number;base64:string;sha:string};
          if(status!==200||part.id!==file.id||part.index!==index)throw Error('Missing file chunk');
          const bytes=Uint8Array.from(atob(part.base64),c=>c.charCodeAt(0));
          if(bytes.length!==Math.min(chunkSize,file.size-index*chunkSize)||await hash(bytes.buffer)!==part.sha)
            throw Error('Invalid file chunk');
          parts[index]=bytes;
        } catch(e) { next=count; throw e; }
      }
    }
    await Promise.all(Array.from({length:Math.min(count,4)},worker));
    const blob=new Blob(parts,{type:file.mime});
    if(blob.size!==file.size||await hash(await blob.arrayBuffer())!==file.sha)throw Error('Invalid file digest');
    return blob;
  }
  async function perform(path:string,init:TransferInit) {
    if(!path.startsWith('/api/'))throw Error('Unknown space path');
    const {signal,body}=init;
    const method=init.method??'GET';
    const write=method!=='GET';
    const expected=revision;
    if(write&&expected===undefined)return reject(409,'Reopen the workspace before saving');
    const input={method,path,expected:write?expected:undefined};
    let message;
    let lookup:{table:string;id:string;matches:(row:Record<string,unknown>)=>boolean}|undefined;
    if(body!=null&&(typeof body!=='string'||path==='/api/import/markdown')){
      const raw=await new Response(body).blob();
      const mime=new Headers(init.headers).get('content-type')||raw.type||'application/octet-stream';
      const size=raw.size, sha=await hash(await raw.arrayBuffer());
      const begin=await rpc({op:'begin',path,size,sha,mime},signal);
      if(begin.status>=400)return reject(begin.status,begin.error||'Upload unavailable');
      const {id,received}=begin.data as {id:string;received:number[]};
      const count=Math.ceil(size/chunkSize);
      if(!id||!Array.isArray(received)||received.some(i=>!valid(i)||i>=count))throw Error('Invalid resume state');
      const done=new Set(received);
      init.onProgress?.(done.size,count);
      for(let index=0;index<count;index++){
        if(done.has(index))continue;
        const buffer=await raw.slice(index*chunkSize,(index+1)*chunkSize).arrayBuffer();
        const digest=await hash(buffer);
        const part=await rpc({op:'put',id,index,sha:digest,base64:encode(new Uint8Array(buffer))},signal);
        if(part.status>=400)return reject(part.status,part.error||'Upload failed');
        const ack=part.data as {id:string;index:number;sha:string};
        if(ack.id!==id||ack.index!==index||ack.sha!==digest)throw Error('Invalid chunk receipt');
        done.add(index);
        init.onProgress?.(done.size,count);
      }
      message={op:'commit',...input,id,sha,size,mime};
      if(path.startsWith('/api/files?'))lookup={table:'files',id,matches:r=>
        r.size===size&&r.mime===mime&&r.sha256===sha};
    }else{
      const fields=body==null?undefined:JSON.parse(body);
      const project=path==='/api/t/projects';
      if(method==='POST'&&fields&&(project||path==='/api/takes/manual')){
        const id=crypto.randomUUID().replaceAll('-','').slice(0,16);
        lookup={table:project?'projects':'takes',id,matches:r=>project
          ?r.title===fields.title&&r.type===(fields.type??'其他')&&r.series_id===(fields.series_id??null)
          :r.file===fields.file&&r.shot_id===fields.shot&&r.stage==='手动导回'&&r.status==='done'};
      }
      message={op:'request',...input,body:fields,createId:lookup?.id};
    }
    let reply:Reply;
    try{
      reply=await rpc(message,signal);
    }catch(error){
      if(!lookup||signal?.aborted||!(error instanceof DOMException&&error.name==='SaveUnconfirmed'))throw error;
      // A revision increment alone could belong to another tab. Match the exact record as well.
      const probe=await rpc({op:'request',method:'GET',path:'/api/t/'+lookup.table+'/'+lookup.id},signal)
        .catch(()=>{throw error;});
      const row=probe.data as Record<string,unknown>;
      if(probe.status!==200||probe.revision!==expected!+1||row?.id!==lookup.id||!lookup.matches(row))throw error;
      reply=probe;
    }
    if(reply.status>=400)return reject(reply.status,reply.error||'Workspace action unavailable');
    if(!valid(reply.revision))throw Error('Missing workspace revision');
    if(write){
      if(reply.revision!==expected!+1){
        throw new DOMException('提交结果未知，请刷新核对后再决定是否重试。','SaveUnconfirmed');
      }
      revision=reply.revision;
    } else {
      revision??=reply.revision;
      if(revision!==reply.revision)return reject(409,'Workspace changed. Reopen to refresh.');
    }
    const requested=path.match(/^\/api\/files\/([^/?]+)(?:\?|$)/)?.[1];
    if(!write && requested && reply.file?.id!==decodeURIComponent(requested))throw Error('Wrong file receipt');
    if(reply.file){
      const blob=await read(reply.file,signal);
      const headers=new Headers({'content-length':String(blob.size),'x-missing-files':String(reply.missing??0)});
      if(reply.file.name)headers.set('x-file-name',encodeURIComponent(reply.file.name));
      return new Response(blob,{headers});
    }
    return reply.status===204?new Response(null,{status:204}):Response.json(reply.data??null,{status:reply.status});
  }
  return (path:string,init:TransferInit={})=>{
    if(!init.method||init.method==='GET')return queue.then(()=>perform(path,init));
    const response=queue.then(()=>perform(path,init));
    queue=response.then(()=>{},()=>{});
    return response;
  };
}
