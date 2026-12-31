import { Picture } from '../Media';
import { inSpace, type UploadProgress } from '../transport';
import { readVideoCover } from '../ManualTake';
import { t, tParts, displayPrompt, storedPrompt } from '../i18n';
import { MusePotProgress, type MusePotSkin } from '../MusePot';
import { useEffect, useRef, useState } from 'react';
import { pendingSource, SourceReview } from '../SourceReview';
import { GenerationChoice } from '../ui';
import { VideoDuration } from '../DurationInput';
import { useDraft, flushAll } from '../drafts';
import { trackInput, fileUrl, invalidate, q, run, uploadFile, useQuery } from '../api';
import { AutoText, Icon, MoreButton, Select, timeAgo, type MenuItem } from '../ui';
import { CardDownload, ClipPlayer } from '../CanvasVideo';
import { useLocal } from '../ui';
import { Dialog, generationFailure, useTakes, useReturnState } from '../Takes';
import { aspects, generationAspect, type Spec } from '../../shared/studio';
import { isMediaCard, canvasInputs, remapMentions, type Media, type MediaIndex } from '../../shared/canvasInputs';
import { ReferenceRail, useInputOrder, UploadReference, ReferencePicker, ShotImport, moveInput } from '../CanvasInputs';
import { DownloadButton } from '../DownloadButton';
import { openAi } from '../ai';
import { NodeComposer } from '../NodeComposer';
import { toast } from '../ui-store';
import { EXT, GEN_MODES } from '../../shared/labels';
import type { Asset, Canvas, CanvasEdge, CanvasNode, GenTask, SourceFields, Take, FileRow, WhiteboxPoint } from '../../shared/model';

export const NODE_TYPES = {
  text: { label: '文本', icon: 'text' },
  image: { label: '图片', icon: 'image' },
  video: { label: '视频', icon: 'video' },
  edit: { label: '剪辑', icon: 'cut' },
  whitebox: { label: '白模', icon: 'box' },
};
export function cardType(n:CanvasNode) {
  if(n.type==='edit')return 'edit';
  if(!isMediaCard(n))return n.type === 'text'?'text':'whitebox';
  return isVideoMode(n.data.mode)||(!n.data.mode&&n.type==='video')?'video':'image';
}
export function nextTitle(type:'text'|'image'|'video'|'edit',nodes:Iterable<CanvasNode>){
  const prefix=t(NODE_TYPES[type].label);
  const names=new Set(Array.from(nodes,n=>n.title));
  let index=1;
  while(names.has(prefix+' '+index))index++;
  return prefix+' '+index;
}
export function remixData(t:Take,suggestedShot?:string):CanvasNode['data'] {
  const spec=t.spec;
  return {remixOf:t.id,suggestedShot,refs:spec.refs.map(({slot,sourceId,...r})=>r),
    params:{aspect:spec.aspect,duration:spec.seconds},
    mode:GEN_MODES.find(([,label])=>label===spec.mode)?.[0]??(spec.video?'t2v':'t2i'),
    prompt:spec.userPrompt??spec.prompt};
}
export const isVideoMode = (mode?: string) => mode==='first_last'||GEN_MODES.some(([key, , type]) => key === mode && type === 'video');
const canReview = (status?: string) => status === 'webhook' || status === 'muse' || status === 'disconnected';
export const generationUnavailable = (mode?: string, status?: string) => mode !== 'whitebox_points' && !canReview(status);

export function CanvasAction({label,icon,onClick,cls=''}:{label:string;icon:string;onClick:()=>void;cls?:string}){
  return <button className={'btn canvas-action'+(cls?' '+cls:'')} aria-label={label} onClick={onClick}>
    <Icon name={icon} size={19}/><span>{label}</span>
  </button>;
}

export function CanvasTitle({ c }: { c?: Canvas }) {
  const [canvas, edit] = useDraft('canvases', c);
  return <input className="plain" value={canvas?.title ?? ''} onChange={(e) => edit({ title: e.target.value })} aria-label={t('画布名')} />;
}

export function NodeCaption({node,zoom}:{node:CanvasNode;zoom:number}) {
  const [v]=useDraft('canvas_nodes',node);
  const title=tParts(v.title.trim()||NODE_TYPES[cardType(v)].label);
  return <span className="node-caption ellipsis" title={title} style={{fontSize:13/zoom}}>{title}</span>;
}

function NodeNameInput({title,save,close}:{title:string;save:(title:string)=>void;close:()=>void}) {
  return <input autoFocus className="plain grow node-name-input" aria-label={t('节点名')} defaultValue={title}
    onFocus={e=>e.currentTarget.select()} onPointerDown={e=>e.stopPropagation()}
    onBlur={e=>{
      const name=e.currentTarget.value.trim();
      if(name&&name!==title)save(name);
      close();
    }}
    onKeyDown={e=>{
      if(e.nativeEvent.isComposing)return;
      if(e.key==='Escape'){e.stopPropagation();e.currentTarget.value=title;}
      if(e.key==='Enter'||e.key==='Escape')e.currentTarget.blur();
    }}/>;
}

export function TextHeading({n,title,source,menu,children}:{n:CanvasNode;title:string;children:React.ReactNode;source?:SourceFields|null;menu:()=>MenuItem[]}) {
  const [v,set]=useDraft('canvas_nodes',n);
  const [rename,setRename]=useState(false);
  const [review,setReview]=useState(false);
  return <>
    {rename?<NodeNameInput title={v.title===n.title?title:v.title} save={title=>set({title})} close={()=>setRename(false)}/>:children}
    <div className="composer-extras">
      <MoreButton items={()=>[
        {label:'改名',icon:'edit',fn:()=>setRename(true)},
        ...(n.origin_key?[{label:'源稿',icon:'text',fn:()=>setReview(true)}]:[]),...menu()
      ]}/>
      {review&&<Dialog title={t('源稿')} close={()=>setReview(false)}><SourceReview node={v} source={source}/></Dialog>}
    </div>
  </>;
}

export function TextBody({n}:{n:CanvasNode}) {
  const [v]=useDraft('canvas_nodes',n);
  return <div className="nb text-body">{v.data.text || <Icon name="text" size={28}/>}</div>;
}

export async function uploadedData(file:File,type:'image'|'video',progress?:UploadProgress):Promise<CanvasNode['data']> {
  const {id}=await uploadFile(file,file.name,progress);
  // A codec this browser cannot decode should not prevent keeping the original.
  const preview=type==='video'?await readVideoCover(file).catch(()=>undefined):undefined;
  const poster=type==='image'?id:preview?(await uploadFile(preview.frame,'poster.jpg')).id:undefined;
  return {file:id,mime:file.type,refs:[{name:file.name,file:id,media:type,
    use:type==='video'?'视频参考':'图片参考',poster}]};
}

export function libraryMediaData(file:Pick<FileRow,'id'|'name'|'mime'>,type:'image'|'video',poster?:string):CanvasNode['data'] {
  const cover=type==='image'?file.id:poster;
  return {file:file.id,mime:file.mime,refs:[{name:file.name,file:file.id,media:type,
    use:type==='video'?'视频参考':'图片参考',...(cover?{poster:cover}:{})}]};
}

export function LibraryMediaPicker({type,close,pick}:{
  type?:'image'|'video';
  close:()=>void;
  pick:(asset:Asset,file:FileRow,mediaType:'image'|'video')=>void;
}) {
  const [search,setSearch]=useState('');
  const {data:assets}=useQuery<Asset[]>(q('assets'));
  const {data:files}=useQuery<FileRow[]>(q('files'));
  const byId=new Map((files??[]).map(f=>[f.id,f]));
  const needle=search.trim().toLowerCase();
  const entries=(assets??[]).slice().sort((a,b)=>b.updated_at-a.updated_at).flatMap(asset=>
    asset.files.flatMap(fid=>{
      const file=byId.get(fid);
      if(!file)return [];
      const mediaType:'image'|'video'|null=file.mime.startsWith('video/')?'video':file.mime.startsWith('image/')?'image':null;
      if(!mediaType||(type&&mediaType!==type))return [];
      const hay=[asset.title,asset.body,...asset.tags,file.name].join(' ').toLowerCase();
      if(needle&&!hay.includes(needle))return [];
      return [{asset,file,mediaType}];
    })
  );
  const emptyText=type==='image'?'素材库里还没有可用图片':type==='video'?'素材库里还没有可用视频':'素材库里还没有可用图片或视频';
  return <Dialog title={t(type?'从素材库选取':'从素材库加入')} close={close}>
    <section className="stack library-picker">
      <input className="input" placeholder={t('搜索素材')} value={search} onChange={e=>setSearch(e.target.value)} />
      {assets&&files&&!entries.length&&<div className="muted">{t(emptyText)}</div>}
      {entries.map(({asset,file,mediaType})=>(
        <button key={asset.id+':'+file.id} type="button" className="v-import library-picker-item" onClick={()=>pick(asset,file,mediaType)}>
          {mediaType==='image'?<Picture src={fileUrl(file.id)} alt=""/>:<Icon name="video"/>}
          <div className="grow" style={{minWidth:0}}>
            <div className="ellipsis">{asset.title||t('未命名')}</div>
            <div className="muted ellipsis">{file.name} · {(file.size/1048576).toFixed(1)} MB</div>
          </div>
          <small>{t(mediaType==='video'?'视频':'图片')}</small>
          <Icon name="plus" size={16}/>
        </button>
      ))}
    </section>
  </Dialog>;
}

function CardUpload({node,select,onUploaded,onPickLibrary}:{node:CanvasNode;select:()=>void;onUploaded?:()=>void;onPickLibrary?:()=>void}){
  const [v,set]=useDraft('canvas_nodes',node);
  const [progress,setProgress]=useState('');
  const current=useRef(v);
  current.current=v;
  const [busy,setBusy]=useState(false);
  const input=useRef<HTMLInputElement>(null);
  const type=cardType(v)==='video'?'video':'image';
  const label=t('上传{type}', { type: t(NODE_TYPES[type].label) });
  async function upload(file:File){
    if(!file.type.startsWith(type+'/'))return toast(t('请选取{type}文件', { type: t(NODE_TYPES[type].label) }),'err');
    setBusy(true);
    try{
      const data=await run(uploadedData(file,type,(count,total)=>
        setProgress(count===total?t('正在校验文件'):t('已确认分片 {count}/{total}',{count,total}))));
      if(!data)return;
      const latest=current.current;
      if(cardType(latest)!==type||latest.data.file)return toast('节点已变化，请重新上传','err');
      const refs=[...(latest.data.refs??[]),...data.refs!];
      set({data:{...latest.data,...data,refs}});
      await flushAll();
      onUploaded?.();
    }finally{setBusy(false);setProgress('');}
  }
  return <div className="card-upload">
    <Icon name={type} size={26}/>
    <div className="card-upload-actions">
      <button disabled={busy} onPointerDown={e=>e.stopPropagation()} onClick={()=>{select();input.current?.click();}}>
        {busy?<span className="spinner" aria-hidden="true"/>:<Icon name="share" size={17}/>}{label}
      </button>
      {onPickLibrary&&<button type="button" className="card-library-btn" disabled={busy} onPointerDown={e=>e.stopPropagation()} onClick={()=>{select();onPickLibrary();}}>
        <Icon name="library" size={17}/>{t('从素材库选取')}
      </button>}
    </div>
    {busy&&progress&&<span role="status">{progress}</span>}
    <input ref={input} hidden type="file" accept={type+'/*'} onChange={e=>{
      const file=e.target.files?.[0];e.target.value='';
      if(file)trackInput(upload(file));
    }}/>
  </div>;
}

export function GenerationFrame({node,jobId,media,stage,running,failed,edit,retry,watch,onPlay,skin,refUrl,busy,revealed,onUploaded,onPickLibrary}:{
  node:CanvasNode;
  onPlay:(element:HTMLVideoElement)=>void;
  jobId?:string;media?:Media;stage?:string;running:boolean;failed:boolean;edit:()=>void;retry:()=>void;watch:()=>void;
  skin:MusePotSkin;refUrl?:string;busy?:boolean;revealed?:boolean;onUploaded?:()=>void;onPickLibrary?:()=>void;
}){
  const [playing,play]=useState(false);
  const notice=useReturnState(jobId);
  if(notice&&!notice.failed&&notice.label!=='已写回画布'){
    running=true;
    stage=notice.label;
  }
  const video=media?.type==='video';
  // Keep the same poster subscription before and during explicit playback.
  const poster=video&&media.poster?fileUrl(media.poster):undefined;
  const playEl=useRef<HTMLButtonElement>(null);
  const canTapPlay=!!(media&&video&&!playing&&!running&&!failed);
  useEffect(()=>{
    const el=playEl.current;
    if(!el||!canTapPlay)return;
    const onTap=(ev:Event)=>{ev.stopPropagation();play(true);};
    el.addEventListener('canvas-video-tap',onTap);
    return ()=>el.removeEventListener('canvas-video-tap',onTap);
  },[canTapPlay]);
  return <div className={'generation-frame'+(!media?' empty':'')+(revealed?' musepot-just-revealed':'')}>
    {media&&(video?(media.poster||playing&&!running)&&
      <ClipPlayer src={playing&&!running?fileUrl(media.file):undefined} videoId={media.file} poster={poster} autoPlay onPlay={e=>onPlay(e.currentTarget)}
        onEnded={()=>play(false)} onError={()=>{play(false);toast('视频读取失败','err');}}/>:
      <Picture className="generation-image" draggable={false} src={fileUrl(media.file)} alt=""/>)}
    {running?<MusePotProgress stage={stage} count={notice?.count} skin={skin} refUrl={refUrl} busy={busy}/>:<>
      {notice?.failed&&!media?<button className="generation-retry" onPointerDown={e=>e.stopPropagation()} onClick={edit}>
        {t(notice.label)}</button>:failed?<button className="generation-retry" onPointerDown={e=>e.stopPropagation()} onClick={retry}>
        <Icon name="refresh" size={16}/>{t('生成失败 · 重试')}</button>
      :!media?<CardUpload node={node} select={edit} onUploaded={onUploaded} onPickLibrary={onPickLibrary}/>
      :video&&!playing&&<button ref={playEl} className="generation-play" data-video-toggle="" data-host-wake="" aria-label={t('播放视频')}
        onClick={e=>{
          const now=Date.now();
          if(now-Number(e.currentTarget.dataset.dragSuppressed||0)<350||now-Number(e.currentTarget.dataset.handledTap||0)<350)return;
          play(true);
        }}><Icon name="play" size={23}/></button>}
      {media&&(video||media.take)&&<CardDownload id={media.file}/>}
      {media?.take&&<button className="output-thumb" data-host-wake="" aria-label={t('查看结果')} title={t('查看结果')} onPointerDown={e=>e.stopPropagation()}
        onClick={()=>{play(false);watch();}}><Icon name="fit" size={18}/></button>}
    </>}
  </div>;
}

export function NodeBody({n,onRun}:{n:CanvasNode;onRun:()=>void}) {
  return <div className="nb">
    {n.data.points?.length ? <MiniPlan points={n.data.points}/> : n.data.layout}
    <button className="btn" disabled={n.data.status==='running'} onPointerDown={e=>e.stopPropagation()} onClick={onRun}>{t('生成')}</button>
  </div>;
}

function MiniPlan({ points }: { points: WhiteboxPoint[] }) {
  return <svg viewBox="0 0 300 200" style={{ width: '100%', height: '100%' }}>{points.map((p) => <g key={p.id}>{p.kind === 'camera' ? <rect x={p.x * 300 - 5} y={p.y * 200 - 4} width={10} height={8} fill="var(--accent)" /> : p.kind === 'prop' ? <rect x={p.x * 300 - 4} y={p.y * 200 - 4} width={8} height={8} fill="none" stroke="var(--amber)" /> : <circle cx={p.x * 300} cy={p.y * 200} r={5} fill="var(--blue)" />}<text x={p.x * 300 + 8} y={p.y * 200 - 6} fontSize={11} fill="var(--fg2)">{p.label}</text></g>)}</svg>;
}

// ---------- 节点消息栏与连线 ----------
export function MediaComposer({ base,branch,failed, connect, media, n, source, canvas, edges, byId, genStatus, onRun, onResult, onClose, onDuplicate, onDelete }: { base?:Take;branch:(data:CanvasNode['data'])=>Promise<string|undefined>;connect:(from:string,to:string)=>Promise<void>; media:MediaIndex; n: CanvasNode; source?: SourceFields | null; canvas?: Canvas; edges: CanvasEdge[]; byId: Map<string, CanvasNode>; genStatus?: string; failed?:Take; onRun: (task?: GenTask, failed?:Take, checkId?:string) => void; onResult: (ids: string[]) => void; onClose: () => void; onDuplicate: () => void; onDelete: () => void }) {
  const [saved, patch] = useDraft('canvas_nodes', n);
  // 选中成片只打开本机草稿，主动发起再创作时才建独立媒体卡。
  const draftKey='canvas-remix:'+n.id;
  const [changes,change]=useLocal<CanvasNode['data']|null>(draftKey,null);
  const [creating,creatingNow]=useState(false);
  const [uploading,setUploading]=useState(false);
  const v:CanvasNode=base?{...n,data:changes??remixData(base)}:saved;
  const setV=(p:Partial<CanvasNode>)=>base?(p.data&&change(p.data)):patch(p);
  const whitebox=v.type==='whitebox';
  async function submit(){
    if(pendingResult)return onRun(undefined,undefined,lastTask.id);
    if(needsVideo)return setD({mode:'t2v'});
    if(!base)return onRun();
    if(creating)return;
    creatingNow(true);
    try{if(await branch(v.data))change(null);}finally{creatingNow(false);}
  }
  const output=media.available.get(n.id);
  const takes=useTakes();
  const localImage=!output?.missing&&output?.type==='image'&&!takes.some(t=>t.id===output.take&&t.node_id===n.id);
  const {data:file}=useQuery<FileRow>(localImage?'/api/t/files/'+output.file:null);
  const active=takes.find(t=>t.node_id===n.id && t.status==='running');
  const field=useRef<HTMLTextAreaElement>(null);
  function insertTag(tag:string){
    const input=field.current;
    if(!input)return;
    const start=input.selectionStart;
    const value=input.value.slice(0,start)+tag+' '+input.value.slice(input.selectionEnd);
    setD({prompt:storedPrompt(value,refs)});
    input.focus({preventScroll:true});
    requestAnimationFrame(()=>input.setSelectionRange(start+tag.length+1,start+tag.length+1));
  }
  const { data: tasks } = useQuery<GenTask[]>(q('gen_tasks', { node_id: n.id }));
  useEffect(() => { if (n.data.status) invalidate(q('gen_tasks', { node_id: n.id })); }, [n.data.status, n.id]);
  const d = v.data;
  function setD(p:Partial<CanvasNode['data']>){
    const data={...d,...p};
    if(p.params&&p.params.duration!==d.params?.duration)delete data.autoLongVideo;
    if(p.mode&&!isVideoMode(p.mode))delete data.autoLongVideo;
    if((p.mode||p.refs)&&p.prompt===undefined&&d.prompt?.includes('@')){
      const next=canvasInputs({...v,data},base?[]:edges,byId,media);
      data.prompt=remapMentions(d.prompt,refs,next.refs);
    }
    if(!base&&p.mode&&isMediaCard(v)&&!v.origin_key&&!d.file&&v.type!=='generate'){
      const type=isVideoMode(p.mode)?'video':'image';
      if(type!==v.type){
        const auto=/^(图片|视频|Image|Video) \d+$/.test(v.title);
        return setV({type,data,...(auto?{title:nextTitle(type,byId.values())}:{})});
      }
    }
    setV({data});
  }
  const {incoming,mode,refs,keys,muted}=canvasInputs(v,base?[]:edges,byId,media);
  const actions=useInputOrder(v,incoming,byId,media,refs,setD,!!base);
  function attach(ref:Spec['refs'][number]){
    setD({refs:[...(d.refs??[]),ref]});
  }
  const [rename,renaming]=useState(false);
  const hasVideo=refs.some(r=>r.media==='video');
  const unavailable = generationUnavailable(mode, genStatus);
  const isVideo = GEN_MODES.find((m) => m[0] === mode)?.[2] === 'video';
  const needsVideo=hasVideo&&!isVideo;
  const lastTask = [...(tasks ?? [])].sort((a, b) => b.created_at - a.created_at)[0];
  const notice=useReturnState(lastTask?.id);
  const pendingResult = inSpace() && lastTask?.status==='running' && ['image','referenceImage','video'].includes(lastTask.provider);
  const failure=lastTask?.status==='failed'&&inSpace()?generationFailure(lastTask.error):
    pendingResult&&notice?.label==='回传失败'?notice:undefined;

  return <NodeComposer failure={!active&&failure?.detail?t(failure.detail):undefined} field={field} value={displayPrompt(d.prompt??'',refs)} change={prompt=>setD({prompt:storedPrompt(prompt,refs)})}
    placeholder={t(isVideo?'描述视频…':'描述图片…')} close={onClose}
    heading={<>
        {!whitebox&&!rename?<div className="output-types" role="group" aria-label={t('生成类型')}>
          <button aria-pressed={!isVideo} disabled={hasVideo} title={hasVideo?t('请先移除视频'):undefined}
            onClick={()=>{if(isVideo)setD({mode:'t2i'});}}>{t('图片生成')}</button>
          <button aria-pressed={isVideo} onClick={()=>{if(!isVideo)setD({mode:'t2v'});}}>{t('视频生成')}</button>
        </div>:whitebox?<input className="plain h2" value={saved.title} onChange={e=>patch({title:e.target.value})} aria-label={t('节点名')}/>
          :<NodeNameInput title={saved.title} save={title=>patch({title})} close={()=>renaming(false)}/>}
        <div className="row composer-extras">
          {file&&localImage&&<DownloadButton url={fileUrl(output.file)} name={n.title+(EXT[file.mime]??'')}/>}
          <MoreButton items={() => [
          ...(!whitebox?[{label:'改名',icon:'edit',fn:()=>renaming(true)}]:[]),
          { label: '复制节点', icon: 'copy', fn: onDuplicate }, { label: '删除', icon: 'trash', danger: true, fn: onDelete }]} /></div>
    </>}
    rail={whitebox?<>
          <div><label className="label">{t('空间布局 / 人物点位 / 机位运动')}</label><AutoText className="textarea" minRows={4} value={d.layout ?? ''} onChange={(e) => setD({ layout: e.target.value })} placeholder={t('例：狭长走廊，左侧三扇门；阿杰从尽头走向镜头；机位从低角度缓推')} /></div>
          <PlanEditor points={d.points ?? []} onChange={(points) => setD({ points })} />
        </>:
          <div className="composer-rail">
            {!muted&&<>
            <UploadReference attach={attach} onBusy={setUploading}/>
            <ReferenceRail refs={refs} keys={keys} actions={actions} insert={insertTag} target={n.id} focus={onResult} snapshot={!!base}/>
            <ReferencePicker target={n.id} byId={byId} media={media} refs={refs} connect={connect}
              attach={attach} snapshot={!!base}/>
            </>}
            {canvas?.project_id&&<ShotImport project={canvas.project_id} data={d} refs={refs} takes={takes} apply={setD}/>}
            <button type="button" className="icon-btn"
              title={t('AI 润色提示词（含六段式镜头模板，不自动注入）')}
              aria-label={t('AI 润色提示词')}
              onClick={()=>openAi({
                text:(d.prompt??'').trim()||saved.title,
                projectId:canvas?.project_id||undefined,
                action:'shot_prompt',
                modes:['replace','append','copy'],
                onApply:r=>{
                  if(r.kind!=='text')return;
                  const cur=d.prompt??'';
                  setD({prompt:r.mode==='append'&&cur.trim()?cur+'\n\n'+r.text:r.text});
                },
              })}><Icon name="ai" size={18}/></button>
          </div>}
    controls={<>
        {needsVideo?<span className="video-input muted">{t('视频参考')}</span>:!whitebox?isVideo?
          <GenerationChoice label={t('参考方式')} options={['全能参考','无参考']} value={muted?'无参考':'全能参考'}
            onChange={choice=>setD({skipReferences:choice==='无参考'})}/>:
          <span className="generation-setting" aria-label={t('参考方式')}>{t(mode==='ref2i'?'图片参考':'无参考')}</span>:
          <Select bare label={t('生成模式')} value={mode} options={GEN_MODES.filter(([k])=>k.startsWith('whitebox')).map(([k,l])=>[k,l])} onChange={mode=>setD({mode})}/>}
        <GenerationChoice label={t('画幅')} options={aspects} value={generationAspect(d.params?.aspect)}
          onChange={aspect=>setD({params:{...d.params,aspect}})}/>
        {isVideo&&<VideoDuration label={t('目标时长（秒）')} value={d.params?.duration} onChange={duration=>setD({params:{...d.params,duration:duration??undefined}})}/>}
        </>}
    reason={unavailable?'service_unavailable':uploading?'uploading':creating||active||n.data.status==='running'?'running':''}
    disabled={creating || (!!base&&uploading) || !!active || unavailable || n.data.status === 'running'} submit={submit}
    label={t(pendingResult?(failure?'核对生成结果':notice?.label??'核对生成结果'):active||creating||n.data.status==='running'?'生成中…':unavailable?'生成服务未配置':needsVideo?'切换为视频':(n.data.status?'重新生成':'生成')+(isVideo?'视频':'图片'))}>
          {pendingSource(v,source)&&<SourceReview node={v} source={source}/>}
          {!pendingSource(v,source)&&n.origin_key&&!n.origin_key.includes(':img:')&&<details className="source-options"><summary>{t('源稿')}</summary><SourceReview node={v} source={source}/></details>}
        {failed && !active && <button className="btn line" disabled={unavailable} onClick={()=>onRun(undefined,failed)}>{t('生成失败 · 按原参数重试')}</button>}
        {!failed && !failure && !active && lastTask && <div className="stack" style={{ gap: 6 }}>
          <div className="muted">{t('最近任务：')}{t(pendingResult?notice?.label??'结果待核对':({ queued: '排队', running: '运行中', succeeded: '成功', failed: '失败' })[lastTask.status])} {pendingResult&&notice?.count} · {t('第 {n} 次', { n: lastTask.attempts })} · {timeAgo(lastTask.updated_at)}</div>
          {lastTask.status === 'succeeded' && lastTask.result_node_ids.some(id => byId.has(id)) && <button className="btn line" onClick={() => onResult(lastTask.result_node_ids.filter(id => byId.has(id)))}>{t('查看结果')}</button>}
          {lastTask.status === 'failed' && <><div style={{ color: 'var(--danger)', fontSize: 14 }}>{t(lastTask.error??'')}</div><button className="btn line" disabled={generationUnavailable(lastTask.mode, genStatus)} onClick={() => onRun(lastTask)}><Icon name="refresh" size={16} />{t('按原参数重试')}</button></>}
        </div>}
  </NodeComposer>;
}

export function EdgeInspector({ e, edges, byId, onClose, onDelete }: { e: CanvasEdge; edges: CanvasEdge[]; byId: Map<string, CanvasNode>; onClose: () => void; onDelete: () => void }) {
  const siblings = edges.filter((x) => x.to_id === e.to_id).sort((a, b) => a.ord - b.ord);
  return (
    <div className="stack">
      <div className="between"><span className="h2">{t('连线')}</span><button className="icon-btn" onClick={onClose} aria-label={t('关闭')}><Icon name="close" /></button></div>
      <div className="sub">{tParts(byId.get(e.from_id)?.title ?? '')} → {tParts(byId.get(e.to_id)?.title ?? '')}</div>
      {siblings.length>1&&<div><label className="label">{t('参考顺序')} · {siblings.indexOf(e)+1} / {siblings.length}</label>
        <div className="row">{[-1,1].map(delta=>{
          const i=siblings.indexOf(e);
          return <button key={delta} className="btn line" disabled={!siblings[i+delta]} onClick={()=>moveInput(siblings,i,i+delta)}>
            <Icon name={delta<0?'up':'down'} size={16}/>{t(delta<0?'提前':'延后')}</button>;
        })}</div>
      </div>}
      <button className="btn danger" onClick={onDelete}><Icon name="unlink" size={17}/>{t('断开连线')}</button>
    </div>
  );
}

// 白模平面点位编辑器：点击空白添加，拖动移动，选中后可改名/类型/朝向
function PlanEditor({ points, onChange }: { points: WhiteboxPoint[]; onChange: (p: WhiteboxPoint[]) => void }) {
  const svg = useRef<SVGSVGElement>(null);
  const [cur, setCur] = useState<string | null>(null);
  const [kind, setKind] = useState<WhiteboxPoint['kind']>('person');
  const dragging = useRef<string | null>(null);
  const pos = (e: React.PointerEvent) => { const r = svg.current!.getBoundingClientRect(); return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) }; };
  const sel = points.find((p) => p.id === cur);
  const up = (p: Partial<WhiteboxPoint>) => onChange(points.map((x) => (x.id === cur ? { ...x, ...p } : x)));
  return (
    <div>
      <div className="between"><label className="label">{t('俯视点位（点空白处添加）')}</label><Select bare label={t('添加类型')} value={kind} options={[['person', '人物'], ['camera', '机位'], ['prop', '道具']]} onChange={(k) => setKind(k as WhiteboxPoint['kind'])} /></div>
      <svg ref={svg} className="plan" viewBox="0 0 300 200"
        onPointerDown={(e) => { if (e.target !== svg.current) return; const p = pos(e); const np: WhiteboxPoint = { id: Math.random().toString(36).slice(2, 8), label: kind === 'camera' ? t('机位{n}', { n: points.filter((x) => x.kind === 'camera').length + 1 }) : kind === 'prop' ? t('道具') : t('人物{n}', { n: points.filter((x) => x.kind === 'person').length + 1 }), kind, x: p.x, y: p.y, angle: kind === 'camera' ? -90 : 90 }; onChange([...points, np]); setCur(np.id); }}
        onPointerMove={(e) => { if (dragging.current) { const p = pos(e); onChange(points.map((x) => (x.id === dragging.current ? { ...x, ...p } : x))); } }}
        onPointerUp={() => { dragging.current = null; }}>
        {points.map((p) => { const a = (p.angle * Math.PI) / 180, cx = p.x * 300, cy = p.y * 200; return (
          <g key={p.id} onPointerDown={(e) => { e.stopPropagation(); (e.currentTarget.ownerSVGElement as SVGSVGElement).setPointerCapture(e.pointerId); dragging.current = p.id; setCur(p.id); }} style={{ cursor: 'move' }}>
            <line x1={cx} y1={cy} x2={cx + Math.cos(a) * 16} y2={cy + Math.sin(a) * 16} stroke={p.kind === 'camera' ? 'var(--accent)' : 'var(--blue)'} strokeWidth={2} />
            {p.kind === 'camera' ? <rect x={cx - 6} y={cy - 5} width={12} height={10} fill="var(--accent)" /> : p.kind === 'prop' ? <rect x={cx - 5} y={cy - 5} width={10} height={10} fill="none" stroke="var(--amber)" strokeWidth={1.5} /> : <circle cx={cx} cy={cy} r={6} fill="var(--blue)" />}
            {cur === p.id && <circle cx={cx} cy={cy} r={11} fill="none" stroke="var(--fg)" strokeDasharray="2 2" />}
            <text x={cx + 9} y={cy - 8} fontSize={10} fill="var(--fg2)">{p.label}</text>
          </g>); })}
      </svg>
      {sel && <div className="row wrap" style={{ marginTop: 8, gap: 8 }}>
        <input className="input" style={{ flex: 1, minWidth: 100 }} value={sel.label} onChange={(e) => up({ label: e.target.value })} aria-label={t('点位名')} />
        <label className="row muted" style={{ fontSize: 13 }}>{t('朝向')}<input type="range" min={-180} max={180} value={sel.angle} onChange={(e) => up({ angle: Number(e.target.value) })} /></label>
        <button className="icon-btn" onClick={() => { onChange(points.filter((x) => x.id !== cur)); setCur(null); }} aria-label={t('删除点位')}><Icon name="trash" size={16} /></button>
      </div>}
    </div>
  );
}
