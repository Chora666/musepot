// Bind once per private space. Browser builds continue using the same-origin API.
export type UploadProgress = (confirmed:number,total:number)=>void;
type Transport = (path: string, init?: RequestInit & {onProgress?:UploadProgress}) => Promise<Response>;
let host: Transport | undefined;
let privateSpace = false;
export const inSpace = () => !!host;
export const inPrivateSpace = () => privateSpace;

// Page-local diagnostics. Never keep a request, identifier, response body or exception text.
const records:string[]=[];
const tables=new Set(['projects','canvas_nodes','canvas_edges','canvases','takes','shots','ideas','files']);
export function recordRead(path:string|undefined,code:number|'timeout'|'cancel'|'invalid'|'network'|'conflict'|'file-failed'|'verified',started:number){
  const table=path?.split(/[/?]/)[3]??'';
  const stage=!path?'chunk':path==='/api/status'?'status':path.startsWith('/api/files/')?'media':
    path.startsWith('/api/t/canvases/')?'canvas':
    path.startsWith('/api/t/')&&tables.has(table)?table:'other';
  records.unshift([stage,code,Math.round(performance.now()-started)+' ms'].join(' · '));
  if(records.length>32)records.pop();
}
export const readSnapshot=()=>records.slice();
export function bindSpace(handler: Transport, personal=false) {
  if (host && handler !== host) throw Error('Reopen the workspace before changing space');
  host = handler;
  privateSpace = personal;
}
export function request(path: string, init?: RequestInit & {onProgress?:UploadProgress}) {
  return host ? host(path, init) : fetch(path, init);
}
