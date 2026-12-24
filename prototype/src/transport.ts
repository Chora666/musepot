// Bind once per private space. Browser builds continue using the same-origin API.
export type UploadProgress = (confirmed:number,total:number)=>void;
type Transport = (path: string, init?: RequestInit & {onProgress?:UploadProgress}) => Promise<Response>;
let host: Transport | undefined;
export const inSpace = () => !!host;
export function bindSpace(handler: Transport) {
  if (host && handler !== host) throw Error('Reopen the workspace before changing space');
  host = handler;
}
export function request(path: string, init?: RequestInit & {onProgress?:UploadProgress}) {
  return host ? host(path, init) : fetch(path, init);
}
