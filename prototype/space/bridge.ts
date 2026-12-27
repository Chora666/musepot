// The only boundary between the embedded client and the private space action.
import {recordRead} from '../src/transport';
export type Invoke = (input: {payload: string},signal?:AbortSignal) => Promise<{result: string}>;
const chunkSize = 128 * 1024;
type TransferInit = RequestInit & {onProgress?:(confirmed:number,total:number)=>void};
type Binary = {id:string;group?:number; size:number; sha:string; mime:string; name?:string};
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
export async function readInstallation(invoke:Invoke,version:string,signal:AbortSignal){
  const read=()=>invoke({payload:JSON.stringify({op:'installation',version})},signal);
  signal.throwIfAborted();
  try { return await read(); }
  catch(error) {
    if(signal.aborted||(error instanceof Error&&error.name==='AbortError')||
        (typeof error==='object'&&error!==null&&'status' in error))throw error;
    return read();
  }
}

export type LinkState = 'ready'|'checking'|'offline'|'changed'|'denied';
export function createTransport(invoke:Invoke, encode:Encode, personal=false) {
  if(typeof invoke!=='function') throw Error('Missing private workspace action');
  let revision:number|undefined;
  let queue=Promise.resolve();
  type Message={op:string;path?:string;[key:string]:unknown};
  const isRead=(message:Message)=>message.op==='get'||(message.op==='request'&&message.method==='GET');
  // The host owns the channel. Probe the same owner/build/ledger outside the write
  // queue: a paused upload itself holds that queue. A probe must never adopt a revision.
  let state:LinkState='ready', notify:((state:LinkState)=>void)|undefined;
  let checking:Promise<void>|undefined;
  let committing:Promise<Reply>|undefined;
  let last=Date.now(), epoch=0, busy=0;
  function report(next:LinkState){
    state=next;
    if(next==='denied'||next==='changed')discardPartial();
    notify?.(next);
  }
  const interrupted=()=>new DOMException('连接已中断','ConnectionInterrupted');
  const transient=[408,500,502,503,504];
  function httpStatus(error:unknown){
    if(!error||typeof error!=='object'||!('status' in error))return;
    const value=error.status;
    // An SDK transport failure can carry 0 or an empty status. Preserve
    // real HTTP denials, including numeric strings, as terminal responses.
    if(!personal||typeof value==='number'&&Number.isInteger(value)&&value>=100&&value<=599)return value;
    if(typeof value==='string'&&/^[1-5]\d\d$/.test(value))return Number(value);
  }
  const networkLoss=(e:unknown)=>!(e instanceof SyntaxError||
    e instanceof Error&&(e.name==='AbortError'||e.message==='Invalid space reply')||
    httpStatus(e)!==undefined);
  async function probe(){
    for(const [pause,deadline] of [[0,5000],[1000,10000],[3000,15000]] as const){
      if(pause)await new Promise(resolve=>setTimeout(resolve,pause));
      try{
        const before=revision;
        const reply=await attempt({op:'request',method:'GET',path:'/api/status'},null,deadline);
        if(reply.status===401||reply.status===403)return report('denied');
        if(reply.status===409)return report('changed');
        if(transient.includes(reply.status)){
          report('checking');
          continue;
        }
        if(reply.status!==200||!valid(reply.revision))return report('offline');
        // A probe may straddle our own commit in either direction. Only the
        // validated write can advance revision. Never wait on the whole queue
        // since a paused chunk or a lost-response lookup may need this probe.
        if(revision!==undefined&&reply.revision===revision+1&&committing)
          await committing.catch(()=>{});
        if(revision!==undefined&&reply.revision!==revision&&reply.revision!==before)return report('changed');
        epoch++;
        return report('ready');
      }catch(e){
        const status=httpStatus(e);
        if(status===401||status===403)return report('denied');
        if(status===409)return report('changed');
        if(!networkLoss(e)&&!transient.includes(Number(status)))break;
        report('checking');
      }
    }
    report('offline');
  }
  function check(silent=false){
    if(!checking){
      if(!silent)report('checking');
      checking=probe().finally(()=>{checking=undefined;last=Date.now();});
    }
    return checking;
  }
  function watch(listener:(s:LinkState)=>void){
    if(!personal)return;
    notify=listener;
    listener(state);
    const lost=()=>{if(state==='ready')report('offline');};
    const wake=()=>{
      if(document.hidden||!navigator.onLine||busy)return;
      if(state==='offline')void check();
      else if(state==='ready'&&revision!==undefined&&Date.now()-last>=45000)void check(true);
    };
    const timer=setInterval(()=>{if(Date.now()-last>=45000)wake();},15000);
    window.addEventListener('offline',lost);
    window.addEventListener('online',wake);
    window.addEventListener('focus',wake);
    document.addEventListener('visibilitychange',wake);
    return ()=>{
      notify=undefined;
      clearInterval(timer);
      window.removeEventListener('offline',lost);
      window.removeEventListener('online',wake);
      window.removeEventListener('focus',wake);
      document.removeEventListener('visibilitychange',wake);
    };
  }
  async function connected(signal?:AbortSignal|null){
    signal?.throwIfAborted();
    if(checking&&signal){
      let abort:()=>void;
      try{
        await Promise.race([checking,new Promise<never>((_,fail)=>{
          abort=()=>fail(signal.reason);
          signal.addEventListener('abort',abort,{once:true});
        })]);
      }finally{signal.removeEventListener('abort',abort!);}
    }else if(checking)await checking;
    signal?.throwIfAborted();
    if(state!=='ready')throw interrupted();
  }
  async function rpc(message:Message, signal?:AbortSignal|null):Promise<Reply> {
    if(isRead(message)){
      const before=revision;
      const reply=await tryRecoverable(message,signal);
      // Discard a slow task or private file snapshot overtaken by our own successful autosave.
      // Share the single read retry budget. Never mask a 409 or another tab's revision.
      if(reply&&!(reply.status===200&&before!==undefined&&reply.revision===before&&revision!==before&&
        (/^\/api\/gen\/(pending|result)\//.test(message.path??'')||personal&&message.path?.startsWith('/api/files/'))))return reply;
    }
    return attempt(message,signal);
  }
  // Only for reads and uncommitted parts. A missing reply requires reconciliation.
  async function tryRecoverable(message:Message,signal?:AbortSignal|null):Promise<Reply|undefined>{
    if(personal)await connected(signal);
    const started=epoch;
    try{
      const reply=await attempt(message,signal);
      if(!transient.includes(reply.status))return reply;
    }catch(error){
      const status=httpStatus(error);
      if(signal?.aborted||error instanceof SyntaxError||
        (error instanceof Error&&error.name==='AbortError')||
        (error instanceof Error&&error.message==='Invalid space reply')||
        (status!==undefined&&!transient.includes(Number(status))))throw error;
      if(personal&&networkLoss(error)){
        if(epoch===started&&state==='ready')void check();
        await connected(signal);
      }
    }
  }
  // Limit both normal reads and file workers. Status and the serial write queue
  // have independent capacity. A waiting read consumes none of its RPC timeout.
  let slots=3, quickGroups=0, slowLink=false;
  const waiting:Array<()=>void>=[], chunks:Array<()=>void>=[];
  function admit(){
    const reserve=slowLink?2:quickGroups>=2?0:1;
    while(slots){
      const next=waiting.shift()??(slots>reserve?chunks.shift():undefined);
      if(!next)return;
      slots--;
      next();
    }
  }
  async function attempt(message:Message, signal?:AbortSignal|null, deadline?:number):Promise<Reply> {
    if(!personal||deadline||!isRead(message))return send(message,signal,deadline);
    const chunk=message.op==='get';
    const queue=chunk?chunks:waiting;
    await new Promise<void>((resolve,reject)=>{
      signal?.throwIfAborted();
      const resume=()=>{signal?.removeEventListener('abort',cancel);resolve();};
      const cancel=()=>{
        queue.splice(queue.indexOf(resume),1);
        reject(signal?.reason);
      };
      queue.push(resume);
      signal?.addEventListener('abort',cancel,{once:true});
      admit();
    });
    try{
      await connected(signal);
      const start=performance.now();
      const reply=await send(message,signal);
      if(chunk){
        const elapsed=performance.now()-start;
        if(elapsed>=10000)slowLink=true;
        if(elapsed>=3000)quickGroups=0;
        else if(reply.status===200){
          quickGroups++;
          if(slowLink&&quickGroups>=2){
            slowLink=false;
            quickGroups=0;
          }
        }
      }
      return reply;
    }finally{
      slots++;
      admit();
    }
  }
  async function send(message:Message, signal?:AbortSignal|null, deadline?:number):Promise<Reply> {
    const resumable=message.op==='begin'||message.op==='put';
    const submitting=message.op==='commit'||message.path==='/api/takes/manual'||(message.method==='POST'&&message.path==='/api/t/projects');
    const reading=isRead(message);
    const started=performance.now();
    const timeout=AbortSignal.timeout(deadline??(message.path==='/api/takes/render'?180000:submitting?60000:30000));
    const active=signal?AbortSignal.any([signal,timeout]):timeout;
    active.throwIfAborted();
    let abort: (()=>void)|undefined;
    busy++;
    try {
      const response=invoke({payload:JSON.stringify(message)},personal&&(reading||resumable)?active:undefined);
      const {result}=await Promise.race([response,new Promise<never>((_,fail)=>{
        abort=()=>fail(active.reason);
        active.addEventListener('abort',abort,{once:true});
      })]);
      const reply=JSON.parse(result);
      if(!Number.isInteger(reply?.status)||reply.status<200||reply.status>599||(reply.status>=300&&reply.status<400))throw Error('Invalid space reply');
      if(reading)recordRead(message.path,reply.status,started);
      if(!reading&&!resumable&&(reply.status>=500||(reply.status<300&&!valid(reply.revision))))throw Error();
      return reply;
    } catch(e) {
      if(reading){
        const status=httpStatus(e);
        recordRead(message.path, signal?.aborted||e instanceof Error&&e.name==='AbortError'?'cancel':timeout.aborted?'timeout':
          e instanceof SyntaxError||e instanceof Error&&e.message==='Invalid space reply'?'invalid':
          typeof status==='number'&&Number.isInteger(status)&&status>=400&&status<=599?status:'network',started);
      }
      if(!reading&&!resumable)throw new DOMException('提交结果未知，请保留当前页面，复制未同步内容后再核对。','SaveUnconfirmed');
      // Some SDKs throw HTTP failures instead of returning an action reply.
      if(personal&&reading&&!signal?.aborted&&(message.op==='get'||message.path?.startsWith('/api/files/'))){
        const status=httpStatus(e);
        if(typeof status==='number'&&transient.includes(status))return {status};
      }
      if(personal&&reading&&!deadline&&!signal?.aborted&&networkLoss(e)){
        quickGroups=0;
        if(state==='ready')void check();
        if(message.op==='get'||message.path?.startsWith('/api/files/'))throw interrupted();
      }
      throw e;
    } finally {
      busy--;
      last=Date.now();
      if(abort)active.removeEventListener('abort',abort);
    }
  }
  function fileInterrupted(){
    quickGroups=0;
    if(state==='ready')void check();
    return interrupted();
  }
  async function read(file:Binary,caller?:AbortSignal|null,parts:Uint8Array[] = []) {
    if(!file.id||!valid(file.size)||!file.mime||!file.sha)throw Error('Invalid file metadata');
    // Stop only sibling requests for this file, including those waiting for a slot.
    const stop=personal?new AbortController():null;
    const signal=stop?(caller?AbortSignal.any([caller,stop.signal]):stop.signal):caller;
    const count=Math.ceil(file.size/chunkSize);
    const group=file.group===4?4:1;
    let next=0;
    async function receive(first:number,length:number,reply:Reply){
      if(personal&&transient.includes(reply.status))throw fileInterrupted();
      const batch=group>1?reply.data:[reply.data];
      if(reply.status!==200||!Array.isArray(batch)||batch.length!==length)throw Error('Missing file chunk');
      for(const [offset,part] of batch.entries()){
        const index=first+offset;
        if(part.id!==file.id||part.index!==index)throw Error('Wrong file chunk');
        const bytes=Uint8Array.from(atob(part.base64),c=>c.charCodeAt(0));
        if(bytes.length!==Math.min(chunkSize,file.size-index*chunkSize)||await hash(bytes.buffer)!==part.sha)
          throw Error('Invalid file chunk');
        signal?.throwIfAborted();
        parts[index]=bytes;
      }
    }
    async function worker() {
      while(next<count) {
        while(parts[next])next++;
        if(next>=count)return;
        const first=next;
        const limit=personal&&slowLink?1:personal&&quickGroups<2?Math.min(group,2):group;
        while(next<count&&next-first<limit&&!parts[next])next++;
        const length=next-first;
        try {
          const query=(index:number,size:number)=>({op:'get',id:file.id,index,...(group>1?{count:size}:{})});
          const reply=await tryRecoverable(query(first,length),signal);
          if(reply)await receive(first,length,reply);
          else {
            // Retry only the failed range, in smaller sequential batches on this worker.
            const step=Math.ceil(length/2);
            for(let offset=0;offset<length;offset+=step){
              const size=Math.min(step,length-offset);
              await receive(first+offset,size,await attempt(query(first+offset,size),signal));
            }
          }
        } catch(e) { next=count;stop?.abort();throw e; }
      }
    }
    const workers=Array.from({length:Math.min(Math.ceil(count/(personal?Math.min(group,2):group)),personal?3:4)},worker);
    try{await Promise.all(workers);}
    catch(e){
      if(personal)await Promise.allSettled(workers);
      throw e;
    }
    const blob=new Blob(parts,{type:file.mime});
    if(blob.size!==file.size||await hash(await blob.arrayBuffer())!==file.sha)throw Error('Invalid file digest');
    return blob;
  }
  // Only reuse verified bytes after a fresh owner-scoped metadata read.
  const recent=new Map<string,Blob|Uint8Array[]>();
  const loading=new Map<string,Promise<Blob>>();
  function discardPartial(){
    for(const [key,data] of recent)if(Array.isArray(data))recent.delete(key);
  }
  function remember(key:string,data:Blob|Uint8Array[]){
    // Keep the four home covers and the active preview under the old byte budget.
    const bytes=(value:Blob|Uint8Array[])=>value instanceof Blob?value.size:
      value.reduce((size,part)=>size+part.byteLength,0);
    let total=bytes(data);
    for(const entry of recent.values())total+=bytes(entry);
    for(const [oldest,entry] of recent){
      if(recent.size<(personal?5:2)&&total<=32*1024*1024)break;
      recent.delete(oldest);
      total-=bytes(entry);
    }
    recent.set(key,data);
  }
  async function media(file:Binary,signal:AbortSignal|null|undefined,force:boolean){
    if(file.group!==4||signal||!personal&&(force||file.size>16*1024*1024))return read(file,signal);
    const key=JSON.stringify([file.id,file.sha,file.mime,file.size]);
    const active=loading.get(key);
    if(active)return active;
    const cached=recent.get(key);
    recent.delete(key);
    if(!force&&cached instanceof Blob){
      recent.set(key,cached);
      return cached;
    }
    const parts=Array.isArray(cached)?cached:[];
    const pending=read(file,signal,parts);
    loading.set(key,pending);
    try{
      const blob=await pending;
      if(file.size<=16*1024*1024)remember(key,blob);
      return blob;
    }catch(error){
      if(personal&&file.size<=16*1024*1024&&parts.length&&state!=='changed'&&state!=='denied'&&
        error instanceof DOMException&&error.name==='ConnectionInterrupted')remember(key,parts);
      throw error;
    }finally{loading.delete(key);}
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
      const count=Math.ceil(size/chunkSize);
      let id:string|undefined;
      const done=new Set<number>();
      // begin returns the active upload for exactly this path, digest, size and MIME.
      // Never replay a timed-out put before consulting its persisted receipt.
      resume:for(let retries=0;;retries++){
        if(retries>2)throw new DOMException('分片等待超时。请保留当前文件，再次保存将核对并补传缺片。','UploadInterrupted');
        if(retries){
          signal?.throwIfAborted();
          await new Promise(resolve=>setTimeout(resolve,300*retries));
        }
        const begin=await tryRecoverable({op:'begin',path,size,sha,mime},signal);
        if(!begin)continue;
        if(begin.status>=400)return reject(begin.status,begin.error||'Upload unavailable');
        const state=begin.data as {id:string;received:number[]};
        if(typeof state?.id!=='string'||!state.id||(id&&state.id!==id)||!Array.isArray(state.received)||
           state.received.some(i=>!valid(i)||i>=count)||new Set(state.received).size!==state.received.length||
           [...done].some(i=>!state.received.includes(i)))throw Error('Invalid resume state');
        const progress=!id||done.size!==state.received.length;
        id=state.id;
        for(const i of state.received)done.add(i);
        if(progress)init.onProgress?.(done.size,count);
        for(let index=0;index<count;index++){
          if(done.has(index))continue;
          const buffer=await raw.slice(index*chunkSize,(index+1)*chunkSize).arrayBuffer();
          const digest=await hash(buffer);
          const part=await tryRecoverable({op:'put',id,index,sha:digest,base64:encode(new Uint8Array(buffer))},signal);
          if(!part)continue resume;
          if(part.status>=400)return reject(part.status,part.error||'Upload failed');
          const ack=part.data as {id:string;index:number;sha:string};
          if(ack?.id!==id||ack.index!==index||ack.sha!==digest)throw Error('Invalid chunk receipt');
          done.add(index);
          init.onProgress?.(done.size,count);
        }
        break;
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
      if(method==='POST'&&path==='/api/takes/attach'&&fields)
        lookup={table:'result',id:fields.id,matches:r=>r.node_id===fields.node&&r.file===fields.file&&r.status==='done'};
    }
    if(personal&&write)await connected(signal);
    const started=performance.now();
    let reply:Reply;
    try{
      const response=rpc(message,signal);
      if(personal&&write)committing=response;
      reply=await response;
    }catch(error){
      if(!lookup||signal?.aborted||!(error instanceof DOMException&&error.name==='SaveUnconfirmed'))throw error;
      // A revision increment alone could belong to another tab. Match the exact record as well.
      const attached=lookup.table==='result';
      const probe=await rpc({op:'request',method:'GET',path:attached?'/api/gen/result/'+lookup.id:'/api/t/'+lookup.table+'/'+lookup.id},signal)
        .catch(()=>{throw error;});
      if(attached){
        const data=probe.data as {stage:string;id:string;take:unknown};
        if(data?.stage!=='saved'||data.id!==lookup.id)throw error;
        probe.data=data.take;
      }
      const row=probe.data as Record<string,unknown>;
      if(probe.status!==200||probe.revision!==expected!+1||row?.id!==lookup.id||!lookup.matches(row))throw error;
      reply=probe;
    }finally{
      if(write)committing=undefined;
    }
    if(reply.status>=400)return reject(reply.status,reply.error||'Workspace action unavailable');
    if(!valid(reply.revision)){
      if(!write)recordRead(path,'invalid',started);
      throw Error('Missing workspace revision');
    }
    if(write){
      if(reply.revision!==expected!+1){
        throw new DOMException('提交结果未知，请保留当前页面，复制未同步内容后再核对。','SaveUnconfirmed');
      }
      revision=reply.revision;
    } else {
      revision??=reply.revision;
      if(revision!==reply.revision){
        recordRead(path,'conflict',started);
        return reject(409,'Workspace changed. Reopen to refresh.');
      }
    }
    const requested=path.match(/^\/api\/files\/([^/?]+)(?:\?|$)/)?.[1];
    if(!write && requested && reply.file?.id!==decodeURIComponent(requested)){
      recordRead(path,'invalid',started);
      throw Error('Wrong file receipt');
    }
    if(reply.file){
      const blob=await media(reply.file,signal,/[?&]v=[1-9]/.test(path)).catch(error=>{
        if(!write)recordRead(path,'file-failed',started);
        throw error;
      });
      if(!write)recordRead(path,'verified',started);
      const headers=new Headers({'content-length':String(blob.size),'x-missing-files':String(reply.missing??0)});
      if(reply.file.name)headers.set('x-file-name',encodeURIComponent(reply.file.name));
      return new Response(blob,{headers});
    }
    return reply.status===204?new Response(null,{status:204}):Response.json(reply.data??null,{status:reply.status});
  }
  const request=(path:string,init:TransferInit={})=>{
    if(!init.method||init.method==='GET')return queue.then(async()=>{
      if(!personal||!path.startsWith('/api/files/'))return perform(path,init);
      try{
        const reply=await perform(path,init);
        if(transient.includes(reply.status))throw fileInterrupted();
        if(!reply.ok)discardPartial();
        return reply;
      }catch(error){
        if(!(error instanceof DOMException&&error.name==='ConnectionInterrupted'))discardPartial();
        throw error;
      }
    });
    const response=queue.then(()=>perform(path,init));
    queue=response.then(()=>{},()=>{});
    return response;
  };
  return Object.assign(request,{watch,check});
}
