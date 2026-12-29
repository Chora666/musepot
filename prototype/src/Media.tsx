import { useEffect, useState, useSyncExternalStore, type ComponentPropsWithoutRef, type ReactNode } from 'react';
import { inPrivateSpace, inSpace, request } from './transport';
import { mp4Preview } from './mp4Preview';

// A decoded JPEG can still be an empty frame. Preserve dark scenes with even a
// small highlight instead of applying an average brightness threshold.
export function posterFrame(source:HTMLVideoElement|HTMLImageElement){
  const [w,h]='videoWidth' in source?[source.videoWidth,source.videoHeight]:[source.naturalWidth,source.naturalHeight];
  const canvas=document.createElement('canvas');
  canvas.width=Math.min(480,w);
  canvas.height=Math.max(1,Math.round(canvas.width*h/w));
  const ctx=canvas.getContext('2d')!;
  ctx.drawImage(source,0,0,canvas.width,canvas.height);
  const data=ctx.getImageData(0,0,canvas.width,canvas.height).data;
  for(let i=0;i<data.length;i+=4){
    if(data[i+3]&&(data[i]>2||data[i+1]>2||data[i+2]>2))return {canvas,blank:false};
  }
  return {canvas,blank:true};
}

// Object URLs only live while a consumer is mounted. A repeated ID shares the same read.
type Entry = {preview?:AbortController;users:Set<(url?:string)=>void>; url?:string; progress?:number; interrupted?:'auto'|'manual';stream?:ReturnType<typeof mp4Preview>};
const cache = new Map<string,Entry>();
const listeners=new Set<()=>void>();
const subscribe=(fn:()=>void)=>{listeners.add(fn);return ()=>{listeners.delete(fn);};};
const notify=()=>listeners.forEach(fn=>fn());
export function useMediaProgress(path?:string){
  return useSyncExternalStore(subscribe,()=>path?cache.get(path)?.progress??null:null);
}
export function useInterruptedMedia(path?:string){
  return useSyncExternalStore(subscribe,()=>path?!!cache.get(path)?.interrupted:
    [...cache.values()].some(entry=>entry.interrupted==='manual'));
}
async function load(path:string,entry:Entry,recovering=false){
  if(recovering){
    entry.interrupted=undefined;
    entry.progress=undefined;
    notify();
  }
  try{
    if(inPrivateSpace())entry.preview=new AbortController();
    const response=await request(path,{previewSignal:entry.preview?.signal,onPreview:(chunk,offset)=>entry.stream?.feed(chunk,offset),onProgress:(bytes,total)=>{
      if(cache.get(path)!==entry||total<=0)return;
      // Only a verified response can finish the preview.
      entry.progress=Math.min(.99,bytes/total);
      notify();
    }});
    if(!response.ok)throw Error('Missing media');
    const blob=await response.blob();
    if(!/^(image\/(png|jpeg|webp|gif|avif|bmp|heic|heif)|audio\/[\w.+-]+|video\/[\w.+-]+)$/i.test(blob.type.split(';')[0]))throw Error('Unsupported media');
    if(!entry.users.size)return;
    entry.url=URL.createObjectURL(blob);
    entry.stream?.finish();
  }catch(error){
    entry.stream?.close();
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
        entry.preview?.abort();
        cache.delete(path);
        if(entry.interrupted)notify();
        if(entry.url?.startsWith('blob:'))URL.revokeObjectURL(entry.url);
      }
    };
  },[path,local]);
  return local?path:loaded&&loaded.path===path?loaded.url:undefined;
}

// Register after useMedia has started its owner-scoped read. Only one player can
// attach a MediaSource, and other consumers always receive the verified Blob.
export function useVideoPreview(path?:string){
  const [preview,set]=useState<{path:string;url:string}>();
  useEffect(()=>{
    if(!path||!inPrivateSpace()||typeof MediaSource==='undefined')return;
    const entry=cache.get(path);
    if(!entry||entry.url||entry.stream)return;
    const stream=mp4Preview(url=>set(url?{path,url}:undefined));
    entry.stream=stream;
    return ()=>{entry.stream=undefined;stream.close();};
  },[path]);
  return preview&&preview.path===path?preview.url:undefined;
}
export function stopPreview(path:string){
  cache.get(path)?.stream?.close();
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
