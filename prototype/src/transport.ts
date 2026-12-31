// Bind once per private space. Browser builds continue using the same-origin API.
export type UploadProgress = (confirmed:number,total:number)=>void;
export type TransferInit = RequestInit & {previewSignal?:AbortSignal;onProgress?:UploadProgress;onPreview?:(chunk:Uint8Array,offset:number)=>void};
type Transport = (path: string, init?: TransferInit) => Promise<Response>;
let host: Transport | undefined;
let privateSpace = false;
export const inSpace = () => !!host;
export const inPrivateSpace = () => privateSpace;

// Files in the space's own store. Its address must stay on this page's origin.
export function storedUrl(url?:string){
  if(!url||/[\s\\?#]/.test(url))throw Error('Invalid file address');
  if(!/^\.\/blobs\/[A-Za-z0-9_-][A-Za-z0-9._~=-]*$/.test(url)){
    const parsed=new URL(url);
    if(parsed.origin!==location.origin||parsed.protocol!=='https:'||parsed.username||parsed.password||
       !parsed.pathname.includes('/blobs/'))throw Error('Invalid file address');
  }
  return url;
}

// Page-local diagnostics. Never keep a request, identifier, response body or exception text.
const records:string[]=[];
function record(stage:string,code:string|number,started:number){
  records.unshift([stage,code,Math.round(performance.now()-started)+' ms'].join(' · '));
  if(records.length>32)records.pop();
}
export function recordFocus(code:'returned'|'ignored'|'blocked'|'lost',started:number){
  record('focus',code,started);
}
export function recordPreview(started:number){
  record('media','playing',started);
}
const tables=new Set(['projects','canvas_nodes','canvas_edges','canvases','takes','shots','ideas','files']);
export function recordRead(path:string|undefined,code:number|'timeout'|'cancel'|'invalid'|'network'|'conflict'|'file-failed'|'verified',started:number){
  const table=path?.split(/[/?]/)[3]??'';
  const stage=!path?'chunk':path==='/api/status'?'status':path.startsWith('/api/files/')?'media':
    path.startsWith('/api/t/canvases/')?'canvas':
    path.startsWith('/api/t/')&&tables.has(table)?table:'other';
  record(stage,code,started);
}
export const readSnapshot=()=>records.slice();
export function bindSpace(handler: Transport, personal=false) {
  if (host && handler !== host) throw Error('Reopen the workspace before changing space');
  host = handler;
  privateSpace = personal;
}
export function request(path: string, init?: TransferInit) {
  return host ? host(path, init) : fetch(path, init);
}
