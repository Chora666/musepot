// The only boundary between the embedded client and the private space action.
export type Invoke = (input: {payload: string}) => Promise<{result: string}>;
const chunkSize = 128 * 1024;
type Binary = {id:string; size:number; sha:string; mime:string; name?:string};
type Reply = {status:number; data?:unknown; error?:string; revision?:number; file?:Binary; missing?:number};
const hash = async (buffer: ArrayBuffer) => Array.from(
  new Uint8Array(await crypto.subtle.digest('SHA-256',buffer)),
  n => n.toString(16).padStart(2,'0')
).join('');
function encode(bytes:Uint8Array) {
  let data='';
  for(let i=0;i<bytes.length;i+=8192) data+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(data);
}
function reject(status:number, error:string) {
  return Response.json({error},{status});
}
const valid = (value:unknown):value is number => Number.isSafeInteger(value) && Number(value)>=0;

export function createTransport(invoke:Invoke) {
  if(typeof invoke!=='function') throw Error('Missing private workspace action');
  let revision:number|undefined;
  let queue=Promise.resolve();
  async function rpc(message:object, signal?:AbortSignal|null):Promise<Reply> {
    signal?.throwIfAborted();
    const response=invoke({payload:JSON.stringify(message)});
    let abort: (()=>void)|undefined;
    try {
      const {result}=await (signal ? Promise.race([response,new Promise<never>((_,fail)=>{
        abort=()=>fail(signal.reason);
        signal.addEventListener('abort',abort,{once:true});
      })]) : response);
      const reply=JSON.parse(result);
      if(!Number.isInteger(reply?.status)||reply.status<200||reply.status>599||(reply.status>=300&&reply.status<400))throw Error('Invalid space reply');
      return reply;
    } finally { if(abort)signal?.removeEventListener('abort',abort); }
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
  async function perform(path:string,init:RequestInit) {
    if(!path.startsWith('/api/'))throw Error('Unknown space path');
    const {signal,body}=init;
    const method=init.method??'GET';
    const write=method!=='GET';
    const expected=revision;
    if(write&&expected===undefined)return reject(409,'Reopen the workspace before saving');
    const input={method,path,expected:write?expected:undefined};
    let message:object;
    if(body!=null&&typeof body!=='string'){
      const raw=await new Response(body).blob();
      const mime=new Headers(init.headers).get('content-type')||raw.type||'application/octet-stream';
      const size=raw.size, sha=await hash(await raw.arrayBuffer());
      const begin=await rpc({op:'begin',path,size,sha,mime},signal);
      if(begin.status>=400)return reject(begin.status,begin.error||'Upload unavailable');
      const {id,received}=begin.data as {id:string;received:number[]};
      const count=Math.ceil(size/chunkSize);
      if(!id||!Array.isArray(received)||received.some(i=>!valid(i)||i>=count))throw Error('Invalid resume state');
      const done=new Set(received);
      for(let index=0;index<count;index++){
        if(done.has(index))continue;
        const buffer=await raw.slice(index*chunkSize,(index+1)*chunkSize).arrayBuffer();
        const digest=await hash(buffer);
        const part=await rpc({op:'put',id,index,sha:digest,base64:encode(new Uint8Array(buffer))},signal);
        if(part.status>=400)return reject(part.status,part.error||'Upload failed');
        const ack=part.data as {id:string;index:number;sha:string};
        if(ack.id!==id||ack.index!==index||ack.sha!==digest)throw Error('Invalid chunk receipt');
      }
      message={op:'commit',...input,id,sha,size,mime};
    }else message={op:'request',...input,body:body==null?undefined:JSON.parse(body)};
    const reply=await rpc(message,signal);
    if(reply.status>=400)return reject(reply.status,reply.error||'Workspace action unavailable');
    if(!valid(reply.revision))throw Error('Missing workspace revision');
    if(write){
      if(reply.revision!==expected!+1)throw Error('Invalid write receipt');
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
  return (path:string,init:RequestInit={})=>{
    if(!init.method||init.method==='GET')return queue.then(()=>perform(path,init));
    const response=queue.then(()=>perform(path,init));
    queue=response.then(()=>{},()=>{});
    return response;
  };
}
