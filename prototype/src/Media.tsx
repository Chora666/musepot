import { useEffect, useState, type ComponentPropsWithoutRef, type ReactNode } from 'react';
import { inSpace, request } from './transport';

// Object URLs only live while a consumer is mounted. A repeated ID shares the same read.
type Entry = {users:number; promise:Promise<string>};
const cache = new Map<string,Entry>();
export function useMedia(path?:string) {
  const local = !inSpace() || !path?.startsWith('/api/files/');
  const [loaded,set]=useState<{path:string;url:string}>();
  useEffect(()=>{
    if(local || !path)return;
    let item=cache.get(path);
    if(!item){
      const promise=request(path).then(async response=>{
        if(!response.ok)throw Error('Missing media');
        const blob=await response.blob();
        if(!/^(image\/(png|jpeg|webp|gif|avif|bmp|heic|heif)|audio\/[\w.+-]+|video\/[\w.+-]+)$/i.test(blob.type.split(';')[0]))throw Error('Unsupported media');
        return URL.createObjectURL(blob);
      });
      item={users:0,promise};
      cache.set(path,item);
    }
    const entry=item;
    entry.users++;
    let active=true;
    entry.promise.then(url=>{
      if(active)set({path,url});
    },()=>{ if(active)set({path,url:'data:,'}); });
    return ()=>{
      active=false;
      if(--entry.users===0){
        cache.delete(path);
        void entry.promise.then(url=>URL.revokeObjectURL(url),()=>{});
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
