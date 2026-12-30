import { request as fetch, inSpace, recordPreview } from './transport';
import { t, tn } from './i18n';
import { useEffect, useRef, useState, type ComponentPropsWithoutRef } from 'react';
import { SaveReference } from './SaveReference';
import { posterFrame, stopPreview, useInterruptedMedia, useMedia, useMediaProgress, useVideoPreview } from './Media';
import { fileUrl, q, useQuery } from './api';
import type { Take } from '../shared/model';
import { isPhoneLike, saveFrom } from './download';
import { toast } from './ui-store';
import { Icon } from './ui';
import { MusePotLoadCurtain, useMusePotTheme } from './MusePot';

type Clip =
  | { state: 'loading'; progress: number | null; request: Promise<Blob> }
  | { state: 'failed' }
  | { state: 'ready'; blob: Blob; src: string };

// Each mounted canvas owns its files. Card controls, the viewer and save all use this entry.
export function useCanvasVideos() {
  const files = useRef(new Map<string, Clip>());
  const player = useRef<HTMLVideoElement>();
  const [, refresh] = useState(0);
  useEffect(() => () => {
    for (const clip of files.current.values()) if (clip.state === 'ready') URL.revokeObjectURL(clip.src);
    files.current.clear();
  }, []);

  async function load(id: string) {
    const cache = files.current;
    const previous = cache.get(id);
    if (previous?.state === 'ready') return previous.blob;
    if (previous?.state === 'loading') return previous.request.catch(() => undefined);
    const pending: Clip = { state: 'loading', progress: null, request: null as unknown as Promise<Blob> };
    const request = fetch(fileUrl(id), {onProgress:(bytes,total)=>{
      if(cache.get(id)!==pending||total<=0)return;
      pending.progress=Math.min(.99,bytes/total);
      refresh(n=>n+1);
    }}).then(async response => {
      if (!response.ok) throw new Error();
      const total = Number(response.headers.get('content-length') || 0);
      if (response.body && total > 0) {
        const reader = response.body.getReader();
        const chunks: BlobPart[] = [];
        let loaded = 0;
        let lastNotify = 0;
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (value) {
            chunks.push(value);
            loaded += value.byteLength;
            const now = performance.now();
            if (now - lastNotify >= 100 && cache.get(id) === pending) {
              lastNotify = now;
              pending.progress = Math.min(0.99, loaded / total);
              refresh(n => n + 1);
            }
          }
        }
        const blob = new Blob(chunks, { type: response.headers.get('content-type') || 'video/mp4' });
        if (!blob.size) throw new Error();
        return blob;
      }
      const blob = await response.blob();
      if (!blob.size) throw new Error();
      return blob;
    });
    pending.request = request;
    cache.set(id, pending);
    refresh(n => n + 1);
    try {
      const blob = await request;
      if (cache.get(id) !== pending) return;
      const ready = [...cache].filter(([, clip]) => clip.state === 'ready');
      if (ready.length >= 3) {
        const oldest = ready.find(([, clip]) => clip.state === 'ready' && clip.src !== player.current?.src);
        if (oldest && oldest[1].state === 'ready') {
          URL.revokeObjectURL(oldest[1].src);
          cache.delete(oldest[0]);
        }
      }
      cache.set(id, { state: 'ready', blob, src: URL.createObjectURL(blob) });
      return blob;
    } catch {
      if (cache.get(id) !== pending) return;
      cache.set(id, { state: 'failed' });
    } finally {
      if (cache.has(id)) refresh(n => n + 1);
    }
  }
  function playing(video: HTMLVideoElement) {
    if (player.current !== video) player.current?.pause();
    player.current = video;
  }
  return { files: files.current, load, playing };
}

export function CardDownload({id}:{id:string}) {
  return <a className="card-download" href={fileUrl(id)+'?download=1'} download draggable={false}
    onClick={e=>{
      if(!inSpace())return;
      // Handle this before the host can intercept the link. The document fallback skips prevented events.
      e.preventDefault();
      saveFrom(fileUrl(id),'',null);
    }}
    aria-label={t('下载')} title={t('下载')} onPointerDown={e=>e.stopPropagation()}><Icon name="download" size={19}/></a>;
}

function shouldIgnoreVideoClick(el: HTMLElement) {
  const now = Date.now();
  return (
    now - Number(el.dataset.dragSuppressed || 0) < 350 ||
    now - Number(el.dataset.handledTap || 0) < 350
  );
}

export function ClipPoster({src,videoId,progress,interrupted}:{
  src?:string; videoId?:string; progress?:number|null; interrupted?:boolean;
}){
  const [decoded,setDecoded]=useState<string>();
  const [broken,setBroken]=useState<string>();
  const [blank,setBlank]=useState<string>();
  const {skin}=useMusePotTheme();
  // Only a reference actually submitted for this video can stand in for a blank
  // poster. Don't follow current canvas wires or fetch the movie for a thumbnail.
  const replace=!!src&&blank===src;
  const {data,loading}=useQuery<Take[]>(replace&&videoId?q('takes'):null);
  const matches=data?.filter(take=>take.status==='done'&&take.spec.video&&take.file===videoId&&!take.fileMissing);
  const file=matches?.length===1?matches[0].spec.refs.find(r=>
    !r.missing&&r.media==='image'&&r.file&&r.file!==videoId)?.file:undefined;
  const fallback=useMedia(file?fileUrl(file):undefined);
  const url=replace?fallback:src;
  const failed=url==='data:,'||!!url&&broken===url||replace&&!file&&(!videoId||!loading);
  const ready=!!url&&decoded===url&&!failed;
  return <div className="clip-poster">
    {url&&!failed&&<img className="generation-video" src={url} draggable={false} alt=""
      style={{visibility:ready?'visible':'hidden'}} onLoad={e=>{
        try{
          if(posterFrame(e.currentTarget).blank){
            if(replace)setBroken(url);
            else setBlank(url);
          }else setDecoded(url);
        }catch{setBroken(url);}
      }} onError={()=>setBroken(url)}/>}
    {replace&&ready&&<span className="clip-reference">{t('参考图')}</span>}
    {interrupted?<span className="clip-status" role="status">{t('正在恢复连接…')}</span>:
      progress!==undefined?<MusePotLoadCurtain skin={skin} progress={progress}/>:
      !ready&&<span className="clip-status" role="status">{t(failed?'无法读取视频封面':'正在加载…')}</span>}
  </div>;
}

export function ClipPlayer({player, videoId, playback, ...props}:ComponentPropsWithoutRef<'video'> & {
  playback?:{current:{id:string;time:number;paused:boolean}|undefined};videoId?:string;player?:{readonly current: HTMLVideoElement | null}}) {
  const original=useMedia(props.src), thumbnail=useMedia(props.poster);
  const preview=useVideoPreview(props.autoPlay?props.src:undefined);
  const source=preview||original;
  const progress=useMediaProgress(props.src);
  const interrupted=useInterruptedMedia(props.src);
  const local=useRef<HTMLVideoElement>(null);
  const ref=player??local;
  const [paused,setPaused]=useState(true);
  const [muted,setMuted]=useState(true);
  const [time,setTime]=useState(0);
  const [duration,setDuration]=useState(0);
  const started=useRef<number>();
  useEffect(()=>{started.current=performance.now();},[props.src]);
  function toggle(){
    const video=ref.current;
    if(!video)return;
    if(playback&&videoId)playback.current={id:videoId,time:video.currentTime,paused:!video.paused};
    if(video.paused)void video.play().catch(()=>toast('视频无法播放','err'));
    else video.pause();
  }
  useEffect(()=>{
    const el=ref.current;
    if(!el)return;
    const onTap=()=>toggle();
    el.addEventListener('canvas-video-tap',onTap);
    return ()=>el.removeEventListener('canvas-video-tap',onTap);
  },[ref,source]);
  if(!source)return <ClipPoster src={thumbnail} videoId={videoId} progress={props.src?progress:undefined} interrupted={!!props.src&&interrupted}/>;
  return <div className="clip-player">
    <video {...props} src={source} poster={thumbnail} ref={ref} data-video-toggle="" playsInline muted={muted} disablePictureInPicture
      onError={e=>preview?stopPreview(props.src!):props.onError?.(e)}
      onClick={e=>{if(!shouldIgnoreVideoClick(e.currentTarget))toggle();}}
      onLoadedMetadata={e=>{
        const el=e.currentTarget,point=playback?.current;
        if(point&&point.id===videoId){
          if(point.time>0&&point.time<el.duration)el.currentTime=point.time;
          if(point.paused)el.pause();
        }
        props.onLoadedMetadata?.(e);
      }}
      autoPlay={props.autoPlay&&!(playback?.current?.id===videoId&&playback?.current?.paused)}
      onPlaying={()=>setPaused(false)} onPause={()=>setPaused(true)}
      onTimeUpdate={e=>{
        const video=e.currentTarget;
        if(playback&&videoId&&video.readyState>=1&&video.currentTime>0)
          playback.current={id:videoId,time:video.currentTime,paused:playback.current?.id===videoId&&playback.current.paused};
        if(preview&&!original&&started.current!==undefined&&video.played.length&&video.played.end(0)>video.played.start(0)){
          recordPreview(started.current);
          started.current=undefined;
        }
        setTime(video.currentTime);
      }}
      onDurationChange={e=>{
        const length=e.currentTarget.duration;
        setDuration(Number.isFinite(length)?length:0);
        props.onDurationChange?.(e);
      }}/>
    {preview&&!original&&<span className="clip-reference" style={{top:8,bottom:'auto',pointerEvents:'none'}} role="status">{t('正在加载…')} {Math.floor((progress??0)*100)}%</span>}
    <div className="clip-controls" onPointerDown={e=>e.stopPropagation()}>
      <button aria-label={t(paused?'播放视频':'暂停')} onClick={toggle}><Icon name={paused?'play':'pause'} size={18}/></button>
      <span>{Math.floor(time/60)}:{String(Math.floor(time%60)).padStart(2,'0')}</span>
      <input type="range" min={0} max={duration} step="any" value={time} aria-label={t('播放进度')} disabled={!duration}
        onChange={e=>{ref.current!.currentTime=e.target.valueAsNumber;setTime(e.target.valueAsNumber);}}/>
      <button aria-label={t(muted?'开启声音':'静音')} onClick={()=>setMuted(!muted)}><Icon name={muted?'mute':'sound'} size={18}/></button>
      {document.fullscreenEnabled&&<button className="clip-fullscreen" aria-label={t('切换全屏')} onClick={e=>{
        if(document.fullscreenElement)void document.exitFullscreen();
        else void e.currentTarget.closest('.clip-player')!.requestFullscreen();
      }}><Icon name="fit" size={17}/></button>}
    </div>
  </div>;
}

export function CanvasVideo({ id, poster, title, prompt, requested, videos, selected }: {
  selected?:boolean;
  poster?: string;
  id: string; title: string; prompt?: string; requested?: number; videos: ReturnType<typeof useCanvasVideos>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const playBtn = useRef<HTMLButtonElement>(null);
  const [large, setLarge] = useState(false);
  const [actual, setActual] = useState<number>();
  const posterUrl=useMedia(poster ? fileUrl(poster) : undefined);
  function readDuration() {
    const seconds = video.current?.duration;
    setActual(seconds && Number.isFinite(seconds) && seconds > 0 ? seconds : undefined);
  }
  const [autoplay, setAutoplay] = useState(false);
  const clip = videos.files.get(id);
  const loaded = clip?.state === 'ready';
  const loadingRef = useRef(false);
  loadingRef.current = clip?.state === 'loading';
  function startLoad() {
    if (loadingRef.current) return;
    setAutoplay(true);
    void videos.load(id);
  }
  useEffect(() => {
    const btn = playBtn.current;
    if (!btn) return;
    const onTap = () => startLoad();
    btn.addEventListener('canvas-video-tap', onTap);
    return () => btn.removeEventListener('canvas-video-tap', onTap);
  }, [id, clip?.state]);
  const ext = loaded && clip.blob.type === 'video/webm' ? 'webm' : loaded && clip.blob.type === 'video/quicktime' ? 'mov' : 'mp4';
  const name = (title.replace(/[\\/:*?"<>|]/g, '_').trim() || t('视频')) + '.' + ext;
  // A cross-origin frame may expose a picker it cannot open.
  const embeddedDesktop = window.self !== window.top && !isPhoneLike();
  function save() {
    if (!loaded && (embeddedDesktop || isPhoneLike())) {
      void videos.load(id);
      toast('正在准备视频，完成后请再点「保存视频」');
      return;
    }
    const file = (blob: Blob) => new File([blob], name, { type: blob.type });
    saveFrom(fileUrl(id), name, loaded ? file(clip.blob) : null, async () => {
      const blob = await videos.load(id);
      if (!blob) throw new Error('视频读取失败');
      return file(blob);
    });
  }
  // Promote the same player into the browser's top layer, keeping its time and buffer.
  function expand() {
    const el = dialog.current!;
    el.close();
    el.showModal();
    setLarge(true);
    if (!loaded) { setAutoplay(true); void videos.load(id); } else if (video.current?.ended) video.current.currentTime = 0;
  }
  function close() {
    video.current?.pause();
    setAutoplay(false);
    dialog.current!.close();
    dialog.current!.show();
    setLarge(false);
  }
  const saveLabel = <><Icon name="download" size={16} />{t('保存视频')}</>;
  const saveButton = !inSpace() && embeddedDesktop && loaded
    ? <a className="btn primary" href={clip.src} download={name} onClick={() => toast('已请求下载，请在浏览器的下载列表中确认')}>{saveLabel}</a>
    : <button className="btn primary" onClick={save}>{saveLabel}</button>;
  return <dialog open ref={dialog} className="clip-view" aria-label={title} onCancel={e => { e.preventDefault(); close(); }}
    onPointerDown={e => { if (large) e.stopPropagation(); }} onContextMenu={e => { if (large) e.stopPropagation(); }}>
    {large && <header><button className="btn line" onClick={close}>{t('关闭')}</button><strong className="ellipsis grow">{title}</strong><SaveReference file={id} title={title}/>{saveButton}</header>}
    <div className="clip-frame">
      {loaded ? <ClipPlayer player={video} src={clip.src} poster={posterUrl} autoPlay={autoplay}
          onLoadedMetadata={readDuration} onDurationChange={readDuration} onPlay={e => videos.playing(e.currentTarget)} />
        : <div className="v-clip">
          {(poster||clip?.state==='loading')&&<ClipPoster src={posterUrl} videoId={id} progress={clip?.state==='loading'?clip.progress:undefined}/>}
          {inSpace()&&!poster&&!clip&&<span className="clip-status">{t('暂无封面，点击播放')}</span>}
          {!inSpace()&&selected&&!poster&&!clip&&<video muted playsInline disablePictureInPicture preload="metadata" aria-hidden="true"
            style={{position:'absolute',inset:0,pointerEvents:'none'}} src={fileUrl(id)}
            onLoadedMetadata={e=>{const el=e.currentTarget;if(Number.isFinite(el.duration))el.currentTime=Math.min(.5,el.duration/3);}}/>}
          {clip?.state !== 'loading' &&
            <button ref={playBtn} data-video-toggle="" className="v-play" aria-label={clip?.state==='failed'?undefined:t('播放视频')}
              onClick={e => { if (!shouldIgnoreVideoClick(e.currentTarget)) startLoad(); }}>
              {clip?.state==='failed'?t('读取失败，重新加载'):<Icon name="play" size={24}/>}
            </button>}
        </div>}
      {!large&&<CardDownload id={id}/>}
    </div>
    {(requested != null || actual != null) && <div className="clip-duration" style={{
      color: requested != null && actual != null && Math.abs(requested - actual) > 0.1 ? 'var(--amber)' : 'var(--fg2)' }}>
      {actual != null ? (requested!=null && Math.abs(requested-actual)>.1?t('目标 {n} 秒', { n: requested }) + ' · ' + t('实际 {n} 秒', { n: +actual.toFixed(3) }):tn('{n} 秒', +actual.toFixed(3))) : t('目标 {n} 秒', { n: requested ?? '' })}
    </div>}
    {!large && <button className="clip-expand" title={t('放大视频')} aria-label={t('放大视频')} onPointerDown={e => e.stopPropagation()} onClick={expand}><Icon name="fit" size={18}/></button>}
    {large && <section>
      <div className="muted">{t(loaded ? '本页已缓存' : '加载完成后即可保存')}</div>
      {loaded && isPhoneLike() && <p>{t('在分享菜单选择「存储视频」后可到「照片」查看。若已下载，请在「文件」里查找。')}</p>}
      {prompt && <details><summary>{t('生成提示词')}</summary>{prompt}</details>}
    </section>}
  </dialog>;
}
