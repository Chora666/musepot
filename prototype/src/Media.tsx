import { useEffect, useState, useSyncExternalStore, type ComponentPropsWithoutRef, type ReactNode } from 'react';
import { inSpace, request } from './transport';

// Object URLs only live while a consumer is mounted. A repeated ID shares the same read.
type Entry = {users:Set<(url?:string)=>void>; url?:string; interrupted?:'auto'|'manual'};
const cache = new Map<string,Entry>();
const listeners=new Set<()=>void>();
const subscribe=(fn:()=>void)=>{listeners.add(fn);return ()=>{listeners.delete(fn);};};
const notify=()=>listeners.forEach(fn=>fn());
export function useInterruptedMedia(path?:string){
  return useSyncExternalStore(subscribe,()=>path?!!cache.get(path)?.interrupted:
    [...cache.values()].some(entry=>entry.interrupted==='manual'));
}
async function load(path:string,entry:Entry,recovering=false){
  if(recovering){
    entry.interrupted=undefined;
    notify();
  }
  try{
    const response=await request(path);
    if(!response.ok)throw Error('Missing media');
    const blob=await response.blob();
    if(!/^(image\/(png|jpeg|webp|gif|avif|bmp|heic|heif)|audio\/[\w.+-]+|video\/[\w.+-]+)$/i.test(blob.type.split(';')[0]))throw Error('Unsupported media');
    if(!entry.users.size)return;
    entry.url=URL.createObjectURL(blob);
  }catch(error){
    if(error instanceof DOMException&&error.name==='ConnectionInterrupted'){
      // Keep the src unset. Cover handlers remove failed images permanently.
      entry.interrupted=recovering?'manual':'auto';
      notify();
    }else entry.url='data:,';
  }
  for(const set of entry.users)set(entry.url);
}
export function retryInterruptedMedia(manual=false,target?:string){
  for(const [path,entry] of cache){
    if(target&&path!==target)continue;
    if(entry.interrupted&&(manual||entry.interrupted==='auto'))void load(path,entry,true);
  }
}
export function useMedia(path?:string) {
  const local = !inSpace() || !path?.startsWith('/api/files/');
  const [loaded,set]=useState<{path:string;url:string}>();
  useEffect(()=>{
    if(local || !path)return;
    const entry:Entry=cache.get(path)??{users:new Set()};
    const update=(url?:string)=>set(url?{path,url}:undefined);
    entry.users.add(update);
    if(!cache.has(path)){
      cache.set(path,entry);
      void load(path,entry);
    }else if(entry.url)update(entry.url);
    return ()=>{
      entry.users.delete(update);
      if(!entry.users.size){
        cache.delete(path);
        if(entry.interrupted)notify();
        if(entry.url?.startsWith('blob:'))URL.revokeObjectURL(entry.url);
      }
    };
  },[path,local]);
  return local?path:loaded&&loaded.path===path?loaded.url:undefined;
}

export function Picture(props:ComponentPropsWithoutRef<'img'>) {
  return <img {...props} src={useMedia(props.src)} />;
}
export function Sound(props:ComponentPropsWithoutRef<'audio'>) {
  return <audio {...props} src={useMedia(props.src)} />;
}
export function Movie(props:ComponentPropsWithoutRef<'video'>) {
  return <video {...props} src={useMedia(props.src)} />;
}
export function MediaLink(props:ComponentPropsWithoutRef<'a'>) {
  return <a {...props} href={useMedia(props.href)} />;
}
export function Backdrop({url,className,children}:{url?:string;className?:string;children?:ReactNode}){
  const media=useMedia(url);
  const Tag=className?'span':'i';
  return <Tag className={className} aria-hidden="true" style={media?{backgroundImage:'url('+media+')'}:undefined}>{children}</Tag>;
}
