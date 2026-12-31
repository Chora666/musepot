// The only boundary between the embedded client and the private space action.
import {storedUrl,recordFocus,recordRead,type TransferInit} from '../src/transport';
export type Invoke = (input: {payload: string},signal?:AbortSignal) => Promise<{result: string}>;
const chunkSize = 128 * 1024;
type Binary = {id:string;group?:number; bulk?:boolean; maxGroup?:number; size:number; sha:string; mime:string; name?:string;
  piece?:number; parts?:{url:string;bytes:number;sha:string}[]};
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

// Restrict recovery to the two read-only calls. Each attempt can be cancelled even
// when the host never settles its promise. An empty installation is a valid 503.
export async function readInstallation(invoke:Invoke,version:string,signal:AbortSignal,receipt?:{build:string;hash:string},recovering=false){
  const payload=JSON.stringify(receipt?
    {op:'ownerPrivate',mode:'status',version,build:receipt.build,hash:receipt.hash}:{op:'installation',version});
  const transient=[408,500,502,503,504];
  async function attempt(ms:number){
    signal.throwIfAborted();
    const timeout=new AbortController();
    const current=AbortSignal.any([signal,timeout.signal]);
    const timer=setTimeout(()=>timeout.abort(new DOMException('Read timed out','TimeoutError')),ms);
    try{
      const cancelled=new Promise<never>((_,fail)=>current.addEventListener('abort',()=>fail(current.reason),{once:true}));
      const response=await Promise.race([invoke({payload},current),cancelled]);
      current.throwIfAborted();
      return response;
    }finally{clearTimeout(timer);}
  }
  // A paused poll already has an outer deadline. Give a sleeping host one
  // uninterrupted request instead of restarting the short first-load budget.
  if(recovering&&!receipt)return attempt(30000);
  try{
    const response=await attempt(receipt?8000:3000);
    const reply=JSON.parse(response.result);
    if(!transient.includes(reply?.status)||(!receipt&&reply.status===503&&reply.data?.phase==='awaitingSync'))return response;
  }catch(error){
    const status=error&&typeof error==='object'&&'status' in error?error.status:undefined;
    if(signal.aborted||error instanceof SyntaxError||(error instanceof Error&&error.name==='AbortError')||
       (status!=null&&status!==0&&status!==''&&!transient.includes(Number(status))))throw error;
  }
  return attempt(receipt?16000:5000);
}

export type LinkState = 'ready'|'checking'|'offline'|'changed'|'denied';
// Reads one record for the page's own unsaved drafts. True once none of them can be lost.
export type Settle = (read:(path:string)=>Promise<Record<string,unknown>|undefined>)=>Promise<boolean>;
export function createTransport(invoke:Invoke, encode:Encode, personal=false) {
  if(typeof invoke!=='function') throw Error('Missing private workspace action');
  let revision:number|undefined;
  let queue=Promise.resolve();
  type Message={op:string;path?:string;[key:string]:unknown};
  const isRead=(message:Message)=>message.op==='get'||(message.op==='request'&&message.method==='GET');
  // The host owns the channel. Probe the same owner/build/ledger outside the write
  // queue: a paused upload itself holds that queue. A probe must never adopt a revision.
  let state:LinkState='ready', notify:((state:LinkState,moved?:boolean)=>void)|undefined, settle:Settle|undefined;
  let checking:Promise<void>|undefined;
  let committing:Promise<Reply>|undefined;
  let last=Date.now(), epoch=0, busy=0;
  let focusAfter=0;
  const waitingForLink=new Set<()=>void>();
  function report(next:LinkState,moved=false){
    state=next;
    if(next==='ready')focusAfter=0;
    if(next==='denied'||next==='changed')discardPartial();
    notify?.(next,moved);
    if(next==='ready'||next==='denied'||next==='changed')for(const resume of waitingForLink)resume();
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
  function requestFocus(button:HTMLButtonElement){
    if(!window.top||window.top===window)return;
    const start=performance.now();
    if(start<focusAfter)return;
    focusAfter=start+30000;
    try{
      window.top.focus();
      if(document.hasFocus())recordFocus('ignored',start);
      else{
        button.focus({preventScroll:true});
        recordFocus(document.hasFocus()&&document.activeElement===button?'returned':'lost',start);
      }
    }catch{recordFocus('blocked',start);}
  }
  // Another view, Muse or our own unacknowledged save moved the workspace on.
  // Follow it only when every local draft is saved there or still applies cleanly.
  async function follow(next:number){
    if(!settle||next<revision!)return false;
    if(committing)await committing.catch(()=>{});
    if(next<=revision!)return true;
    if(!await settle(async path=>{
      const reply=await attempt({op:'request',method:'GET',path},null,10000);
      if(transient.includes(reply.status))throw Object.assign(Error('Unavailable'),{status:reply.status});
      return reply.status===200?reply.data as Record<string,unknown>:undefined;
    }))return false;
    revision=next;
    return true;
  }
  async function probe(){
    for(const [pause,deadline] of [[0,5000],[1000,10000],[3000,15000]] as const){
      if(pause)await new Promise(resolve=>setTimeout(resolve,pause));
      // One foreground handback after a lost probe while the output dialog owns
      // focus. Never move focus away from text entry, another tab or window.
      if(pause===1000&&notify&&document.hasFocus?.()&&!document.hidden&&navigator.onLine){
        const owner=document.activeElement;
        if(owner instanceof HTMLButtonElement&&!owner.disabled&&
          owner.closest('dialog[open]')?.querySelector('[data-await-video="true"]'))requestFocus(owner);
      }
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
        const moved=revision!==undefined&&reply.revision!==revision&&reply.revision!==before;
        if(moved&&!await follow(reply.revision))return report('changed');
        epoch++;
        return report('ready',moved);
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
  function watch(listener:(s:LinkState,moved?:boolean)=>void,drafts?:Settle){
    if(!personal)return;
    notify=listener;
    settle=drafts;
    listener(state);
    const lost=()=>{if(state==='ready')report('offline');};
    const wake=()=>{
      if(document.hidden||!navigator.onLine||busy)return;
      if(state==='offline')void check();
      else if(state==='ready'&&revision!==undefined&&Date.now()-last>=45000)void check(true);
    };
    // Outside a stalled video dialog only deliberate read controls request focus.
    // Hand it back before the preview opens. Only probe() can confirm recovery.
    let lastView=Date.now();
    const activate=(event:MouseEvent)=>{
      if(state==='changed'||state==='denied'||!event.isTrusted||event.defaultPrevented||
         event.button!==0||event.metaKey||event.ctrlKey||event.altKey||event.shiftKey||
         document.hidden||!document.hasFocus()||!navigator.onLine||!window.top||window.top===window)return;
      const button=event.target instanceof Element&&event.target.closest<HTMLButtonElement>('button[data-host-wake]');
      if(!button||button.disabled||Date.now()-Number(button.dataset.dragSuppressed||0)<350||
         (document.activeElement!==button&&document.activeElement!==document.body))return;
      // The outer host can sleep even while the last background poll was healthy.
      const idle=Date.now()-lastView>=45000;
      lastView=Date.now();
      if(state==='ready'&&(!idle||revision===undefined))return;
      requestFocus(button);
      if(state==='ready')void check(true);
      else wake();
    };
    document.addEventListener('click',activate,true);
    const timer=setInterval(()=>{if(state==='offline'||Date.now()-last>=45000)wake();},15000);
    window.addEventListener('offline',lost);
    window.addEventListener('online',wake);
    window.addEventListener('focus',wake);
    window.addEventListener('pageshow',wake);
    document.addEventListener('visibilitychange',wake);
    return ()=>{
      notify=settle=undefined;
      for(const resume of waitingForLink)resume();
      document.removeEventListener('click',activate,true);
      clearInterval(timer);
      window.removeEventListener('offline',lost);
      window.removeEventListener('online',wake);
      window.removeEventListener('focus',wake);
      window.removeEventListener('pageshow',wake);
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
      // Discard a slow private read or task snapshot overtaken by our own successful autosave.
      // Share the single read retry budget. Never mask a 409 or another tab's revision.
      if(reply&&!(reply.status===200&&before!==undefined&&reply.revision===before&&revision!==before&&
        (/^\/api\/gen\/(pending|result)\//.test(message.path??'')||personal&&message.op==='request')))return reply;
    }
    return attempt(message,signal,undefined,true);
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
  let slots=3, quickGroups=0, slowLimit=0, steadyGroups=0;
  function narrow(count:number){
    quickGroups=steadyGroups=0;
    // Concurrent slow replies for the same width should only reduce it once.
    slowLimit=Math.min(slowLimit||4,count>4?4:count>2?2:1);
  }
  const waiting:Array<()=>void>=[], chunks:Array<()=>void>=[];
  function admit(){
    const reserve=slowLimit?2:quickGroups>=2?0:1;
    while(slots){
      const next=waiting.shift()??(slots>reserve?chunks.shift():undefined);
      if(!next)return;
      slots--;
      next();
    }
  }
  async function attempt(message:Message, signal?:AbortSignal|null, deadline?:number,retry=false):Promise<Reply> {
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
      const reply=await send(message,signal,undefined,retry&&!!message.path?.startsWith('/api/files/'));
      if(chunk){
        const elapsed=performance.now()-start;
        if(elapsed>=10000)narrow(Number(message.count));
        else if(reply.status!==200)quickGroups=steadyGroups=0;
        else{
          quickGroups=elapsed<3000?quickGroups+1:0;
          // High latency alone need not strand a file at one RPC per part.
          if(slowLimit&&++steadyGroups>=2){
            slowLimit=quickGroups>=2?0:Math.min(4,slowLimit*2);
            steadyGroups=quickGroups=0;
          }
        }
      }
      return reply;
    }finally{
      slots++;
      admit();
    }
  }
  async function send(message:Message, signal?:AbortSignal|null, deadline?:number,metadataRetry=false):Promise<Reply> {
    const resumable=message.op==='begin'||message.op==='put';
    const submitting=message.op==='commit'||message.path==='/api/takes/manual'||(message.method==='POST'&&message.path==='/api/t/projects');
    const reading=isRead(message);
    const started=performance.now();
    const part=personal&&(message.op==='get'||message.op==='put');
    const timeout=AbortSignal.timeout(deadline??(message.path==='/api/takes/render'?180000:submitting||part||metadataRetry||message.path==='/api/chat/send'?60000:30000));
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
      // An unsupported route is refused before anything is written, so it is not an unknown save.
      const unsupported=reply.status===501&&/^Unsupported /.test(reply.error??'');
      if(unsupported)reply.error='私人工作台暂不支持这项操作';
      if(!reading&&!resumable&&!unsupported&&(reply.status>=500||(reply.status<300&&!valid(reply.revision))))throw Error();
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
        if(message.op==='get')narrow(Number(message.count));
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
  // Videos stay in the space's file store. Each piece has its own address, so a
  // resumed read asks only for the missing ones.
  async function readHeld(file:Binary,signal?:AbortSignal|null,parts:Uint8Array[]=[],progress?:TransferInit['onProgress'],preview?:TransferInit['onPreview']){
    const list=file.parts!,piece=Number(file.piece);
    if(!valid(piece)||!piece||list.length!==Math.ceil(file.size/piece)||
      list.some((p,i)=>p.bytes!==Math.min(piece,file.size-i*piece)))throw Error('Invalid file metadata');
    const stop=new AbortController();
    const active=signal?AbortSignal.any([signal,stop.signal]):stop.signal;
    let next=0,prefix=0;
    const settled=()=>{
      while(preview&&file.mime==='video/mp4'&&parts[prefix]){preview(parts[prefix].slice(),prefix*piece);prefix++;}
      const confirmed=parts.reduce((sum,part)=>sum+part.byteLength,0);
      if(confirmed<file.size)progress?.(confirmed,file.size);
    };
    async function fetchPiece(index:number){
      const url=storedUrl(list[index].url);
      for(let tries=0;;tries++){
        await connected(active);
        try{
          const response=await fetch(url,{redirect:'error',cache:'no-store',signal:AbortSignal.any([active,AbortSignal.timeout(60000)])});
          if(response.ok)return new Uint8Array(await response.arrayBuffer());
          if(!transient.includes(response.status))throw Object.assign(Error('Missing stored file'),{status:response.status});
        }catch(error){
          if(active.aborted||httpStatus(error)!==undefined)throw error;
        }
        if(tries)throw fileInterrupted();
      }
    }
    async function take(index:number){
      if(parts[index])return;
      const bytes=await fetchPiece(index).catch(error=>{next=list.length;stop.abort(error);throw error;});
      if(bytes.length!==list[index].bytes||await hash(bytes.buffer)!==list[index].sha){
        const error=Error('Invalid file chunk');
        stop.abort(error);
        throw error;
      }
      active.throwIfAborted();
      parts[index]=bytes;
      settled();
    }
    async function worker(){while(next<list.length)await take(next++);}
    settled();
    // Playback starts from the first piece. Later ones would only slow it down.
    if(preview&&file.mime==='video/mp4')await take(0);
    const workers=Array.from({length:Math.min(3,list.length)},worker);
    try{await Promise.all(workers);}
    catch(e){await Promise.allSettled(workers);throw e;}
    const blob=new Blob(parts,{type:file.mime});
    if(blob.size!==file.size||await hash(await blob.arrayBuffer())!==file.sha)throw Error('Invalid file digest');
    return blob;
  }
  async function read(file:Binary,caller?:AbortSignal|null,parts:Uint8Array[] = [],progress?:TransferInit['onProgress'],preview?:TransferInit['onPreview']) {
    if(!file.id||!valid(file.size)||!file.mime||!file.sha)throw Error('Invalid file metadata');
    if(file.parts)return readHeld(file,caller,parts,progress,preview);
    // Stop only sibling requests for this file, including those waiting for a slot.
    const stop=personal?new AbortController():null;
    const signal=stop?(caller?AbortSignal.any([caller,stop.signal]):stop.signal):caller;
    const count=Math.ceil(file.size/chunkSize);
    const group=file.group===4?4:1;
    // Both endpoints must opt in. Never infer the host's response limit from its input limit.
    let wide=personal&&group===4&&file.bulk===true&&file.maxGroup===8&&!slowLimit;
    let confirmed=parts.reduce((n,part)=>n+part.byteLength,0);
    let next=0,prefix=0;
    function feed(){
      if(!preview||!personal||file.mime!=='video/mp4'||count<=8)return;
      while(parts[prefix]){
        preview(parts[prefix].slice(),prefix*chunkSize);
        prefix++;
      }
    }
    feed();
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
        confirmed+=bytes.byteLength;
      }
      // Completion belongs to the whole-file digest below.
      feed();
      if(confirmed<file.size)progress?.(confirmed,file.size);
    }
    async function worker() {
      while(next<count) {
        while(parts[next])next++;
        if(next>=count)return;
        const first=next;
        const limit=personal&&slowLimit?Math.min(group,slowLimit):wide?8:personal&&!file.bulk&&quickGroups<2?Math.min(group,2):group;
        while(next<count&&next-first<limit&&!parts[next])next++;
        const length=next-first;
        try {
          const query=(index:number,size:number)=>({op:'get',id:file.id,index,...(group>1?{count:size}:{})});
          const reply=await tryRecoverable(query(first,length),signal).catch(error=>{
            if(length<=4||signal?.aborted||httpStatus(error)!==413)throw error;
            return undefined;
          });
          if(reply&&!(length>4&&reply.status===413))await receive(first,length,reply);
          else {
            // Retry only the failed range, in smaller sequential batches on this worker.
            wide=false;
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
  const fileKey=(file:Pick<Binary,'id'|'sha'|'mime'|'size'>)=>JSON.stringify([file.id,file.sha,file.mime,file.size]);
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
      if(recent.size<(personal?5:2)&&total<=(personal?64:32)*1024*1024)break;
      recent.delete(oldest);
      total-=bytes(entry);
    }
    recent.set(key,data);
  }
  // A paused upload holds the serial write queue. Only the workspace watcher
  // probes while offline, and a detached watcher must release the queue.
  async function resumeLink(signal?:AbortSignal|null,upload=false){
    signal?.throwIfAborted();
    if(!upload&&state==='ready'&&!checking)void check();
    if(checking)await checking;
    if(state==='offline'&&notify){
      await new Promise<void>((resolve,reject)=>{
        signal?.throwIfAborted();
        const finish=()=>{
          clearTimeout(timer);
          waitingForLink.delete(finish);
          signal?.removeEventListener('abort',finish);
          if(!notify||state!=='ready')reject(signal?.reason??interrupted());
          else resolve();
        };
        const timer=upload?setTimeout(finish,300000):undefined;
        waitingForLink.add(finish);
        signal?.addEventListener('abort',finish,{once:true});
      });
    }
    await connected(signal);
  }
  async function media(file:Binary,{signal,onProgress:progress,onPreview,previewSignal}:TransferInit,force:boolean,path:string){
    if(file.group!==4||signal||!personal&&(force||file.size>16*1024*1024))return read(file,signal,[],progress);
    const key=fileKey(file);
    const active=loading.get(key);
    if(active)return active;
    const cached=recent.get(key);
    recent.delete(key);
    if(!force&&cached instanceof Blob){
      recent.set(key,cached);
      return cached;
    }
    const parts=Array.isArray(cached)?cached:[];
    const pending=(async()=>{
      if(!personal||force||!onPreview||!previewSignal||file.mime!=='video/mp4'||file.size<=8*chunkSize)
        return read(file,signal,parts,progress,force?undefined:onPreview);
      // revision advances only on a confirmed write by this tab. The probe
      // and the new receipt must agree with it, even after an earlier autosave.
      let sent=0,stalls=0,high=0;
      const feed=(bytes:Uint8Array,offset:number)=>{
        if(offset<sent)return;
        onPreview(bytes,offset);
        sent+=bytes.length;
      };
      for(let round=0;;round++){
        try{
          if(round){
            await resumeLink(previewSignal);
            const fresh=await rpc({op:'request',method:'GET',path},previewSignal);
            if(transient.includes(fresh.status))throw fileInterrupted();
            const next=fresh.file;
            if(fresh.status!==200||fresh.revision!==revision||
              !next||next.id!==file.id||next.sha!==file.sha||next.size!==file.size||next.mime!==file.mime||
              next.group!==file.group||next.bulk!==file.bulk||next.maxGroup!==file.maxGroup||next.piece!==file.piece)
              throw Error('Preview changed');
            // A private address may be signed for a few minutes only.
            file.parts=next.parts;
          }
          return await read(file,previewSignal,parts,progress,feed);
        }catch(error){
          if(previewSignal.aborted)throw interrupted();
          if(state==='denied'||state==='changed')throw Error('Preview unavailable');
          if(!sent||!(error instanceof DOMException&&error.name==='ConnectionInterrupted')||round>=8)throw error;
          const received=parts.filter(Boolean).length;
          stalls=received>high?0:stalls+1;
          if(stalls>=3)throw error;
          high=received;
        }
      }
    })();
    loading.set(key,pending);
    try{
      const blob=await pending;
      if(file.size<=(personal?64:16)*1024*1024)remember(key,blob);
      return blob;
    }catch(error){
      if(personal&&file.size<=64*1024*1024&&parts.length&&state!=='changed'&&state!=='denied'&&
        error instanceof DOMException&&error.name==='ConnectionInterrupted')remember(key,parts);
      throw error;
    }finally{loading.delete(key);}
  }
  async function perform(path:string,init:TransferInit,again=false):Promise<Response> {
    if(!path.startsWith('/api/'))throw Error('Unknown space path');
    const {signal,body}=init;
    const method=init.method??'GET';
    const write=method!=='GET';
    const expected=revision;
    if(write&&expected===undefined)return reject(409,'Reopen the workspace before saving');
    const input={method,path,expected:write?expected:undefined};
    let message;
    // A new file, or a draft that names the values it replaces, may follow a newer workspace.
    let mergeable=false;
    // A file sent from this page is already verified here. Show it without fetching it back.
    let uploaded:(()=>void)|undefined;
    let lookup:{table:string;id:string;matches:(row:Record<string,unknown>)=>boolean}|undefined;
    if(body!=null&&(typeof body!=='string'||path==='/api/import/markdown')){
      const raw=await new Response(body).blob();
      const mime=new Headers(init.headers).get('content-type')||raw.type||'application/octet-stream';
      const size=raw.size, sha=await hash(await raw.arrayBuffer());
      let step=chunkSize,count=Math.ceil(size/step);
      let id:string|undefined;
      const done=new Set<number>();
      let single=false;
      async function packet(index:number){
        const buffer=await raw.slice(index*step,(index+1)*step).arrayBuffer();
        return {index,sha:await hash(buffer),base64:encode(new Uint8Array(buffer))};
      }
      async function sendPart(message:Message){
        try{return await tryRecoverable(message,signal);}
        catch(error){
          if(!personal||!notify||signal?.aborted||!(error instanceof DOMException&&error.name==='ConnectionInterrupted'))throw error;
          await resumeLink(signal,true);
          // The last pair may already be durable. Re-enter begin, never replay it here.
          return undefined;
        }
      }
      // begin returns the active upload for exactly this path, digest, size and MIME.
      // Never replay a timed-out put before consulting its persisted receipt.
      resume:for(let retries=0;;retries++){
        if(retries>2)throw new DOMException('分片等待超时。请保留当前文件，再次保存将核对并补传缺片。','UploadInterrupted');
        if(retries){
          signal?.throwIfAborted();
          await new Promise(resolve=>setTimeout(resolve,300*retries));
        }
        const begin=await sendPart({op:'begin',path,size,sha,mime});
        if(!begin)continue;
        if(begin.status>=400)return reject(begin.status,begin.error||'Upload unavailable');
        const state=begin.data as {id:string;received:number[];pair?:boolean;piece?:number};
        // Files kept in the space's store take larger pieces, one at a time.
        step=state?.piece===1024*1024?state.piece:chunkSize;
        count=Math.ceil(size/step);
        if(typeof state?.id!=='string'||!state.id||(id&&state.id!==id)||!Array.isArray(state.received)||
           state.received.some(i=>!valid(i)||i>=count)||new Set(state.received).size!==state.received.length||
           [...done].some(i=>!state.received.includes(i)))throw Error('Invalid resume state');
        const progress=!id||done.size!==state.received.length;
        id=state.id;
        for(const i of state.received)done.add(i);
        if(progress)init.onProgress?.(done.size,count);
        for(let index=0;index<count;index++){
          if(done.has(index))continue;
          const first=await packet(index);
          const next=personal&&!single&&state.pair===true&&index+1<count&&!done.has(index+1)?await packet(index+1):undefined;
          const part=await sendPart({op:'put',id,...first,next}).catch(error=>{
            if(next&&!signal?.aborted&&httpStatus(error)===413)return undefined;
            throw error;
          });
          // Even after a rejected pair, read its receipts before reverting to single puts.
          if(!part||next&&part.status===413){single=true;continue resume;}
          if(part.status>=400)return reject(part.status,part.error||'Upload failed');
          type Ack={id:string;index:number;sha:string};
          const ack=part.data as Ack&{next?:Ack};
          if(ack?.id!==id||ack.index!==index||ack.sha!==first.sha||
            next&&(ack.next?.id!==id||ack.next.index!==next.index||ack.next.sha!==next.sha))throw Error('Invalid chunk receipt');
          done.add(index);
          if(next)done.add(next.index);
          init.onProgress?.(done.size,count);
        }
        break;
      }
      if(personal&&state==='offline')await resumeLink(signal,true);
      message={op:'commit',...input,id,sha,size,mime};
      if(path.startsWith('/api/files?')){
        lookup={table:'files',id,matches:r=>r.size===size&&r.mime===mime&&r.sha256===sha};
        mergeable=true;
        if(personal)uploaded=()=>remember(fileKey({id:id!,sha,mime,size}),raw.slice(0,size,mime));
      }
    }else{
      const fields=body==null?undefined:JSON.parse(body);
      const project=path==='/api/t/projects';
      mergeable=method==='PATCH'&&!!fields?.__base;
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
      // Find out right away whether an unanswered save landed.
      if(settle&&write&&!lookup&&error instanceof DOMException&&error.name==='SaveUnconfirmed')void check(true);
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
    if(settle&&write&&reply.status===409){
      // A refused save wrote nothing. Send it once more only after the revision really moved.
      await check(true);
      if(mergeable&&!again&&state==='ready'&&revision!==expected)return perform(path,init,true);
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
      uploaded?.();
    } else {
      revision??=reply.revision;
      // This read may already include a save whose receipt is still on its way.
      if(settle&&reply.revision===revision+1&&committing)await committing.catch(()=>{});
      if(revision!==reply.revision){
        if(settle&&!again){
          if(reply.revision>revision)await check(true);
          if(state==='ready')return perform(path,init,true);
        }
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
      const blob=await media(reply.file,init,/[?&]v=[1-9]/.test(path),path).catch(error=>{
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
