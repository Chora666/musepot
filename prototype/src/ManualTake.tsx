import { useEffect, useRef, useState } from 'react';
import { t, tParts, tn } from './i18n';
import { api, ApiError, fileUrl, invalidate, uploadFile, useQuery } from './api';
import { Dialog } from './Takes';
import { Select } from './ui';
import { DownloadButton } from './DownloadButton';
import { VideoDuration } from './DurationInput';
import { Movie, Picture, posterFrame } from './Media';
import { toast } from './ui-store';
import { inSpace } from './transport';
import type { Shot, Take, FileRow } from '../shared/model';
import type { Spec } from '../shared/studio';

export async function readVideoCover(blob:Blob){
  const player=document.createElement('video');
  player.muted=true;
  player.playsInline=true;
  const src=URL.createObjectURL(blob);
  try{
    await new Promise<void>((ok,fail)=>{
      const timer=setTimeout(()=>fail(Error('视频读取超时')),20000);
      player.onloadeddata=()=>{clearTimeout(timer);ok();};
      player.onerror=()=>{clearTimeout(timer);fail(Error('视频解码失败'));};
      player.src=src;
    });
    return {seconds:player.duration,frame:await cover(player)};
  }finally{
    player.onloadeddata=player.onerror=null;
    player.removeAttribute('src');
    player.load();
    URL.revokeObjectURL(src);
  }
}

export async function cover(video:HTMLVideoElement) {
  let frame=posterFrame(video);
  // loadeddata may arrive before the first drawable frame. Only seek a local
  // video when necessary, and never block a deliberately black clip.
  const original=video.currentTime;
  const limit=Math.min(2,video.duration/2);
  for(const time of new Set([Math.min(.5,limit),limit])){
    if(!frame.blank||!(time>0))break;
    const ready=await new Promise<boolean>(resolve=>{
      function done(){
        clearTimeout(timer);
        video.removeEventListener('seeked',done);
        resolve(!video.seeking&&video.readyState>=2);
      }
      const timer=setTimeout(done,1500);
      video.addEventListener('seeked',done);
      video.currentTime=time;
    });
    if(!ready)break;
    frame=posterFrame(video);
  }
  if(video.isConnected&&video.paused&&video.currentTime!==original)video.currentTime=original;
  const {canvas}=frame;
  const image=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/jpeg',0.84));
  if(!image)throw Error('无法读取视频封面');
  return image;
}

export function ManualTake({shot,input,versions,close,done,extend}:{
  shot:Shot;input:Spec;versions:Take[];close:()=>void;done:()=>void;extend?:Take
}){
  const [revision]=useState(shot.updated_at);
  const [mode,setMode]=useState(extend?'extend':input.video?'video':'image');
  const clips=versions.filter(v=>v.spec.video&&v.file&&!v.fileMissing);
  const [source,select]=useState(extend?.id??clips.at(-1)?.id??'');
  const previous=mode==='extend'?clips.find(v=>v.id===source):undefined;
  const {data:originalClip}=useQuery<FileRow>(previous?.file?'/api/t/files/'+previous.file:null);
  const video=mode!=='image';
  const aspect=previous?.spec.aspect??input.aspect;
  // A short editing beat can suggest a legal clip without modifying the shot or an explicit target.
  const inherited=shot.studio?.target===undefined&&input.seconds!=null&&input.seconds>0&&input.seconds<4;
  const [seconds,duration]=useState<number|null>(extend?10:inherited?4:input.seconds??null);
  const [prompt,describe]=useState(extend?'':input.prompt);
  const [refs,change]=useState(()=>(shot.studio?.materials??[]).map(m=>({...m,use:t('参考图')})));
  const [file,choose]=useState<File>();
  const [url,preview]=useState('');
  const [ready,loaded]=useState(false);
  const submitting=useRef(false);
  const [saving,busy]=useState(false);
  const [progress,report]=useState('');
  const [uncertain,lock]=useState(false);
  const saved=useRef<{file:File;original:string;poster?:string}|null>(null);
  const [error,fail]=useState('');
  const [copyNote,setCopyNote]=useState('');
  const player=useRef<HTMLVideoElement>(null);
  const text=useRef<HTMLTextAreaElement>(null);
  useEffect(()=>{
    if(!file){preview('');return;}
    const link=URL.createObjectURL(file);
    preview(link);
    return ()=>URL.revokeObjectURL(link);
  },[file]);
  const warning=shot.updated_at!==revision?'镜头已变化，请刷新':
    mode==='extend'&&!previous?'请核对续写来源':
    refs.length>20||refs.some(r=>!r.use.trim())?'请核对交接参数':
    video&&seconds!=null&&(!Number.isInteger(seconds)||seconds<4||seconds>30)?'请填写 4–30 的整数秒':'';
  const instructions=[t(previous?'续写':video?'生成视频':'生成图片'),aspect,
    video&&(seconds==null?t('自动时长'):tn(previous?'新增 {n} 秒':'{n} 秒',seconds))].filter(Boolean).join(' · ');
  const handoff=[instructions,previous&&t('沿用所附前片的结尾，只生成下一段。'),
    ...refs.map((r,i)=>t('参考图 {n}',{n:i+1})+' · '+r.use.trim()),prompt.trim()].filter(Boolean).join('\n');
  useEffect(()=>setCopyNote(''),[handoff]);
  async function copy(){
    try{await navigator.clipboard.writeText(handoff);}
    catch{
      const field=text.current;
      if(!field||field.value!==handoff)return;
      field.focus();
      field.select();
      // Some embedded browsers only support copying the current selection.
      let copied=false;
      try{copied=document.execCommand('copy');}catch{ /* Keep the selection for manual copying. */ }
      if(!copied){setCopyNote('已选中交接内容。按 ⌘C 或 Ctrl+C，手机长按选区并选择复制。');return;}
    }
    if(text.current?.value===handoff)setCopyNote('已复制交接内容');
  }
  async function save(){
    if(!file||saving||submitting.current||uncertain||warning||!ready)return;
    submitting.current=true;
    busy(true);fail('');
    try{
      report(t('准备上传'));
      if(saved.current?.file!==file){
        const original=await uploadFile(file,file.name,(count,total)=>
          report(count===total?t('正在校验文件'):t('已确认分片 {count}/{total}',{count,total})));
        saved.current={file,original:original.id};
      }
      const result=saved.current;
      if(video&&!result.poster){
        report(t('正在上传封面'));
        result.poster=(await uploadFile(await cover(player.current!),'poster.jpg')).id;
      }
      report(t('正在保存候选'));
      await api('/api/takes/manual',{body:{shot:shot.id,project:shot.project_id,revision,file:result.original,
        poster:result.poster,video,aspect,seconds:video?seconds:undefined,prompt,label:input.label,
        previous:previous&&{take:previous.id,file:previous.file},refs:refs.map(({file,use})=>({file,use:use.trim()}))}});
      invalidate('/api/t/takes','/api/t/files');
      toast(t('已导回为候选，原版本保留'));
      done();
    }catch(e){
      const message=(e as Error).message;
      if(e instanceof DOMException&&e.name==='SaveUnconfirmed')lock(true);
      else submitting.current=false;
      if(inSpace()&&e instanceof ApiError&&e.status===413){
        fail(message==='Upload size limit'
          ?'文件超出当前空间上限。请保留原件，将副本压缩至 192 KiB 以内或改选小文件。'
          :'空间无法保存本次导回。请保留原件，检查可用存储后重试。');
      }else fail(message);
      busy(false);
    }
  }
  const invalid=()=>{loaded(false);fail('无法预览，请重新选文件');};
  return <Dialog title={t('手动交接')+' · '+tParts(input.label)} close={()=>{if(!saving)close();}}>
    <section className="v-stack manual-take">
      <span className="sub">{t('复制内容并自行附上素材。这里不会发送消息或发起生成。')}</span>
      <fieldset disabled={saving||uncertain} className="v-stack">
        <div className="v-line">
          <Select label="交接类型" value={mode} options={[[ 'image','图片'],['video','视频'],['extend','续写']]}
            onChange={v=>{setMode(v);choose(undefined);loaded(false);fail('');if(v==='extend')duration(10);}}/>
          <b>{aspect}</b>
          {video&&<VideoDuration label={t(previous?'新增时长':'本次目标时长')} value={seconds} onChange={duration}/>}
        </div>
        {mode==='extend'&&(clips.length?<><Select label="选择前片" value={source} onChange={select}
          options={clips.map(c=>[c.id,t('基于 V{n}',{n:versions.indexOf(c)+1})])}/>
          {previous&&<><Movie controls playsInline src={fileUrl(previous.file)}/>
            <DownloadButton url={fileUrl(previous.file)} name={originalClip?.mime==='video/webm'?'previous.webm':'previous.mp4'} label={t('保存前片')}/></>}</>:
          <span>{t('先为这镜导回一个视频，再选择续写。')}</span>)}
        {refs.map((r,i)=><div className="manual-ref" key={r.file}>
          <Picture src={fileUrl(r.file)} alt={r.name}/>
          <input className="input" aria-label={t('参考图 {n} 用途',{n:i+1})} value={r.use} maxLength={120}
            onChange={e=>change(refs.map((v,j)=>j===i?{...v,use:e.target.value}:v))}/>
          <DownloadButton url={fileUrl(r.file)} name={String(i+1)+'-'+r.name} label={t('保存')}/>
          <button className="icon-btn" aria-label={t('移除 {name}',{name:r.name})} onClick={()=>change(refs.filter(v=>v!==r))}>×</button>
        </div>)}
        <textarea className="textarea" aria-label={t('本次提示词')} rows={3} maxLength={8000} value={prompt} onChange={e=>describe(e.target.value)}/>
        <textarea ref={text} readOnly aria-label={t('交接内容')} className="v-copy" rows={4} value={handoff}/>
        <button className="btn line" disabled={!!warning||!prompt.trim()} onClick={copy}>{t('复制交接内容')}</button>
        {copyNote&&<span role="status" className="sub">{t(copyNote)}</span>}
        <b>{t('导回本镜')}</b>
        <span className="sub">{t('仅添加候选。续写请导入新增片段，原片不变，不自动拼接。')}</span>
        {inSpace()&&<span className="sub">{t('启用分片时最高 32 MiB，否则为 192 KiB。迁移大文件需要两端都启用分片。')}</span>}
        <input key={mode} aria-label={t('选择导回文件')} type="file" accept={video?'video/mp4,video/webm':'image/jpeg,image/png,image/webp'}
          onChange={e=>{
            const f=e.target.files?.[0];loaded(false);fail('');
            if(f&&(!(video?['video/mp4','video/webm']:['image/jpeg','image/png','image/webp']).includes(f.type)||!f.size)){
              choose(undefined);fail('请核对导回文件类型');return;
            }
            if(f&&inSpace()&&f.size>32*1024*1024){choose(undefined);fail('文件超过 32 MiB。请保留原件，压缩副本或改选小文件。');return;}
            choose(f);
          }}/>
        {url&&file&&(video?<video ref={player} src={url} controls playsInline preload="auto" onLoadedData={()=>loaded(true)} onError={invalid}/>:
          <img src={url} alt={t('导回预览')} onLoad={()=>loaded(true)} onError={invalid}/>)}
      </fieldset>
    </section>
    {saving&&<div role="status" className="sub">{progress}</div>}
    {(warning||error)&&<div role="alert" className="manual-error">{t(warning||error)}</div>}
    <footer><button className="btn line" disabled={saving} onClick={close}>{t('取消')}</button>
      <button className="btn primary" disabled={!ready||!!warning||saving||uncertain} onClick={save}>{t(saving?'处理中…':'保存为候选')}</button></footer>
  </Dialog>;
}
