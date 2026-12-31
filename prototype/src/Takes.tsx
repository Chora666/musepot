import { Picture, useMedia, useMediaProgress, useInterruptedMedia, retryInterruptedMedia } from './Media';
import { ManualTake, readVideoCover } from './ManualTake';
import { t, tn, tParts, tMention, displayPrompt, storedPrompt } from './i18n';
import { usageLabel } from './LongVideo';
import { GenerationChoice } from './ui';
import { VideoDuration } from './DurationInput';
import { videoWarning, type Features, type Quote } from '../shared/longVideo';
import { useSyncExternalStore, useState, useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { api, db, ApiError, fileUrl, invalidate, q, uploadFile, useQuery } from './api';
import { nav } from './router';
import { ClipPlayer, ClipPoster } from './CanvasVideo';
import { SaveReference } from './SaveReference';
import { DownloadButton } from './DownloadButton';
import { inPrivateSpace, inSpace, storedUrl } from './transport';
import { EXT } from '../shared/labels';
import { Icon, Select, useModal } from './ui';
import { pushUndo } from './ui-store';
import { flushAll } from './drafts';
import { issue, number, aspects, generationAspect, type Ref, type Spec } from '../shared/studio';
import { reviseSpec, withMentions } from '../shared/canvasInputs';
import type { CanvasNode, Shot, Take } from '../shared/model';

export const src = (t: Take) => fileUrl(t.poster || t.file);
export const shotUrl = (s: Shot) => '/projects/'+s.project_id+'/script?mode=shots&scene='+(s.outline_id||'')+'&at='+s.id;

export function useTakes() {
  const {data = []} = useQuery<Take[]>(q('takes'));
  const busy = data.some(t=>t.status==='running');
  const previous = useRef(false);
  useEffect(()=>{
    if (previous.current && !busy) invalidate('/api/t/canvas_nodes','/api/t/canvas_edges');
    previous.current=busy;
    if (!busy) return;
    const timer=setInterval(()=>{if(!document.hidden)invalidate('/api/t/takes');},800);
    return ()=>clearInterval(timer);
  },[busy]);
  return data;
}

export function Dialog({title,close,children,wide=false}:{title:string;close:()=>void;children:ReactNode;wide?:boolean}) {
  const el=useModal();
  return createPortal(<dialog className={'v-dialog'+(wide?' large':'')} aria-label={title} ref={el}
    onCancel={e=>{e.preventDefault();close();}} onClick={e=>{if(e.target===el.current)close();}}>
    <div><header><b>{title}</b><button className="icon-btn" aria-label={t('关闭')} onClick={close}><Icon name="close"/></button></header>
    {children}</div>
  </dialog>,document.body);
}

export function ReferenceCounts({refs}:{refs:Ref[]}) {
  const count=refs.filter(r=>r.media||r.file||r.missing).length;
  return <div className="ref-counts">
    {count>0&&<span><Icon name="image" size={16}/>{t('参考素材')} · {count}</span>}
    {count<refs.length&&<span><Icon name="text" size={16}/>{t('文本上下文')} · {refs.length-count}</span>}
  </div>;
}

export function RefRow({item,remove}:{item:Ref;remove?:()=>void}) {
  const name=item.sourceId||item.shot?tParts(item.name):item.name;
  return <div className="v-ref">
    {item.poster ? <Picture src={fileUrl(item.poster)} alt=""/> : <Icon name={item.media??(item.file?'video':'text')}/>}
    <div className="grow">{item.mention&&<b className="ref-tag">{tMention(item.mention)} </b>}<b>{name}</b> <span className="sub">{tParts(item.use)}</span>
      {item.text && <div className="sub">{item.text}</div>}</div>
    {remove && <button className="icon-btn" aria-label={t('移除 {name}', { name })} onClick={remove}><Icon name="close" size={16}/></button>}
  </div>;
}

export function ShotRename({shot,label,close}:{shot:Shot;label:string;close:()=>void}) {
  const [name,set]=useState(shot.title||'');
  const [error,fail]=useState('');
  async function save(){
    if(!await flushAll())return;
    try{await db.patch('shots',shot.id,{title:name.trim()},{base:{title:shot.title}});close();}
    catch(e){fail((e as Error).message);}
  }
  return <Dialog title={t('分镜改名')} close={close}>
    <section><input autoFocus className="input" aria-label={t('分镜名称')} maxLength={50} placeholder={tParts(label)} value={name}
      onChange={e=>set(e.target.value)} onKeyDown={e=>{if(e.key==='Enter'&&!e.nativeEvent.isComposing)void save();}}/>
      {error&&<div role="alert">{t(error)}</div>}</section>
    <footer><button className="btn line" onClick={close}>{t('取消')}</button><button className="btn primary" onClick={save}>{t('保存')}</button></footer>
  </Dialog>;
}

type SpaceQuote=Quote&{native?:boolean;reference?:boolean;agent?:boolean};
type Segment={url:string;bytes:number;sha:string};
type SpaceResult={adopt?:boolean;parts?:Segment[];phase?:string;received?:number;count?:number;canRecover?:boolean;oversize?:number;id:string;node:string;stage:string;url?:string;mime:string;bytes:number;take?:Take;sha?:string;previous?:{id:string;sha:string}};
const resultIssue={
  waiting:'智能体处理中。画布会自动核对原任务，关闭后可重开继续。',
  blocked:'尚未收到可验证的文件，生成结果和原因未确认。请先核对原任务，勿重复生成。',
  model_overloaded:'Muse 模型繁忙，本次未生成文件。建议稍后再试。',
  quota_exceeded:'Muse 提示生成额度不足。请查看账号用量和重置时间。',
  generation_timeout:'Muse 已因超时停止生成，本次未生成文件。',
  return_failed:'工作台未收到完整文件。请先向 Muse 核对原件，勿重复生成。',
  generation_failed:'Muse 本次生成失败，没有生成文件。',
  wrongAction:'回调动作与本任务不符，未导入。',
  missingBlob:'已收到回执，但未找到对应的私有文件。请稍后核对。',
  lostTask:'宿主已找不到原任务。可核对并导回暂存文件，保留平台未确认标记。',
  unconfirmed:'已找到私有文件，但平台未确认任务完成。可单独导回，保留平台未确认标记。',
  unknown:'原任务暂无可核对的文件回执，请勿重复生成。',
  invalid:'宿主返回的文件信息不完整或不匹配，未导入。',
  unsaved:'宿主已返回文件信息，但回执保存未确认。请核对原任务。',
  unavailable:'暂时无法读取原任务的文件信息，请保留原任务。',
  address:'已取得文件信息，无法确认文件的同源地址。',
  read:'已取得文件信息，暂时无法读取原文件。',
  mismatch:'已取得文件信息，文件大小或类型不符，未导入。',
  decode:'已取得文件信息，文件解码失败，未导入。',
  upload:'已取得文件信息，工作台文件保存未确认。',
  attach:'文件已保存，候选写入未确认。请重开核对原任务。'
};
type ResultIssue=keyof typeof resultIssue;

type Notice={label:string;detail?:string;canRecover?:boolean;count?:string;failed?:boolean};
export function generationFailure(code:string|null):Notice|undefined{
  if(code==='model_overloaded')return {failed:true,label:'模型繁忙',detail:resultIssue.model_overloaded};
  if(code==='quota_exceeded')return {failed:true,label:'额度不足',detail:resultIssue.quota_exceeded};
  if(code==='generation_timeout')return {failed:true,label:'生成超时',detail:resultIssue.generation_timeout};
  if(code==='generation_failed')return {failed:true,label:'生成失败',detail:resultIssue.generation_failed};
}
const notices=new Map<string,Notice>();
const updates=new Set<()=>void>();
function subscribe(notify:()=>void){updates.add(notify);return ()=>{updates.delete(notify);};}
function report(id:string,notice:Notice){
  notices.set(id,notice);
  if(notices.size>100)notices.delete(notices.keys().next().value!);
  for(const notify of updates)notify();
}
export function useReturnState(id?:string){
  return useSyncExternalStore(subscribe,()=>id?notices.get(id):undefined);
}
function reportWait(id:string,r:SpaceResult){
  const count=r.count?String(r.received)+' / '+r.count:undefined;
  const label=r.phase==='queued'?'排队中':r.phase==='running'?'智能体执行中':r.phase==='returning'?'原片回传中':
    r.phase==='confirming'?'等待宿主确认':'已委托，等待状态';
  report(id,{label,count});
}

type Progress=(s:ResultIssue,sha?:string)=>void;
const collecting=new Map<string,{operation:Promise<Take>;listen:(step:Progress)=>void}>();
function collectSpaceResult(id:string,node:string,video:boolean,step:Progress,recover?:string){
  const key=node+':'+id;
  const active=collecting.get(key);
  if(active){active.listen(step);return active.operation;}
  // A manual check can join the automatic read. Both callers need the same failure stage.
  const listeners=[step];
  let latest:Parameters<Progress>|undefined;
  const operation=readSpaceResult(id,node,video,(...args)=>{
    latest=args;
    if(['address','read','mismatch','decode','upload','attach'].includes(args[0]))
      report(id,{label:args[0]==='attach'?'正在写回画布':args[0]==='upload'?'正在保存候选':'正在核验原件'});
    for(const notify of listeners)notify(...args);
  },recover).then(take=>{
    report(id,{label:'已写回画布'});
    return take;
  }).catch(e=>{
    const code=latest?.[0];
    if(code!=='waiting'&&code!=='blocked'&&code!=='return_failed'&&!generationFailure(code??null))report(id,{label:'需核对原任务',failed:true,detail:resultIssue[code??'unavailable']});
    throw e;
  }).finally(()=>collecting.delete(key));
  collecting.set(key,{operation,listen(notify){
    listeners.push(notify);
    if(latest)notify(...latest);
  }});
  return operation;
}

function clearPending(node:string,id:string){
  const key='musepot:studio:pending:node:'+node;
  try{if(localStorage.getItem(key)===id)localStorage.removeItem(key);}catch{}
}
type CanvasJob={id:string;node:string;agent?:boolean;video?:boolean;failure?:string};
export function useRecoverImages(canvas:string){
  const [jobs,setJobs]=useState<Map<string,string>>(()=>new Map());
  useEffect(()=>{
    if(!inSpace())return;
    let closed=false;
    let timer:number|undefined;
    let active=false,again=false,errors=0;
    const failures=new Map<string,number>();
    const stopped=new Set<string>();
    async function recover(){
      const tasks=await api<CanvasJob[]>('/api/gen/pending/'+canvas);
      if(closed)return false;
      const next=new Map(tasks.filter(task=>task.agent||task.failure).map(task=>[task.node,task.id]));
      setJobs(prev=>prev.size===next.size&&[...next].every(([node,id])=>prev.get(node)===id)?prev:next);
      errors=0;
      let more=false;
      for(const {id,node,video,failure} of tasks){
        if(closed)return;
        if(failure){
          clearPending(node,id);
          const notice=generationFailure(failure);
          if(notice&&notices.get(id)?.label!==notice.label){
            report(id,notice);
            invalidate('/api/t/gen_tasks');
            stopped.add(id);
          }
          continue;
        }
        if(stopped.has(id)||(failures.get(id)??0)>3)continue;
        let issue:ResultIssue|undefined;
        try{
          await collectSpaceResult(id,node,!!video,s=>{issue=s;});
          failures.delete(id);
          invalidate('/api/t/takes','/api/t/gen_tasks','/api/t/canvas_nodes','/api/t/canvas_edges');
          clearPending(node,id);
        }catch(e){
          if(issue==='waiting'){
            failures.delete(id);
            more=true;
          }else if(e instanceof ApiError&&![408,500,502,503,504].includes(e.status)){
            stopped.add(id);
          }else if(issue==='upload'&&e instanceof DOMException&&e.name==='UploadInterrupted'){
            // Only uncommitted parts can resume on the next explicit wake.
            failures.set(id,4);
          }else if(!issue||['missingBlob','unavailable','address','read','unknown','unconfirmed','lostTask'].includes(issue)){
            const count=(failures.get(id)??0)+1;
            failures.set(id,count);
            if(count<=3)more=true;
          }else{
            // Never replay an uncertain commit or attach, or accept an unconfirmed file.
            stopped.add(id);
          }
        }
      }
      return more;
    }
    async function start(){
      if(active){again=true;return;}
      active=true;
      const more=await recover().catch(()=>++errors<=3);
      active=false;
      if(closed)return;
      if(again){again=false;void start();}
      else if(more)timer=window.setTimeout(start,8000);
    }
    function wake(event?:Event){
      window.clearTimeout(timer);
      errors=0;
      failures.clear();
      if(event instanceof CustomEvent&&event.type==='musepot-agent')stopped.delete(event.detail);
      void start();
    }
    function visible(){if(document.visibilityState==='visible')wake();}
    const events=['musepot-agent','online','focus','pageshow'];
    for(const event of events)window.addEventListener(event,wake);
    document.addEventListener('visibilitychange',visible);
    start();
    return ()=>{
      closed=true;
      window.clearTimeout(timer);
      for(const event of events)window.removeEventListener(event,wake);
      document.removeEventListener('visibilitychange',visible);
    };
  },[canvas]);
  return jobs;
}

async function blobHash(blob:Blob){
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer())),
    b=>b.toString(16).padStart(2,'0')).join('');
}

async function readSpaceResult(id:string,node:string,video:boolean,step:Progress,recover?:string){
  const result=await api<SpaceResult>('/api/gen/result/'+id);
  if(result.id!==id||result.node!==node)throw Error();
  if(result.stage==='saved'&&result.take?.id===id&&result.take.node_id===node&&result.take.status==='done')return result.take;
  if(result.stage==='lostTask'||result.stage==='unconfirmed'){
    if(!recover||recover!==result.sha){step(result.stage,result.sha);throw Error();}
  }else if(result.stage!=='ready'){
    const failure=generationFailure(result.stage);
    if(failure){
      clearPending(node,id);
      report(id,failure);
      invalidate('/api/t/gen_tasks');
    }
    if(result.stage==='waiting')reportWait(id,result);
    if(result.stage==='blocked'||result.stage==='return_failed')report(id,{
      label:result.stage==='return_failed'?'回传失败':'结果待核对',failed:true,
      detail:result.oversize?t('原件 {size} MiB，超过 64 MiB 上限，未回传。请让 Muse 保留原件，勿重复生成。',{size:Math.ceil(result.oversize/104857.6)/10}):resultIssue[result.stage],
      canRecover:result.canRecover,
      count:result.count?String(result.received)+' / '+result.count:undefined
    });
    step(Object.hasOwn(resultIssue,result.stage)?result.stage as ResultIssue:'unavailable');
    throw Error();
  }
  step('address');
  if(!Number.isSafeInteger(result.bytes)||result.bytes<=0||result.bytes>64*1024*1024||!result.mime.startsWith(video?'video/':'image/'))throw Error();
  const segments=result.parts??[{url:result.url,bytes:result.bytes,sha:result.sha}];
  if(result.parts&&(!result.sha||segments.length!==Math.ceil(result.bytes/4194304)))throw Error();
  const files:Blob[]=[];
  for(const [i,part] of segments.entries()){
    step('address');
    const url=storedUrl(part.url);
    step('read');
    if(result.parts)report(id,{label:'正在核验原件',count:(i+1)+' / '+segments.length});
    const response=await fetch(url,{redirect:'error',cache:'no-store',signal:AbortSignal.timeout(60000)});
    if(!response.ok)throw Error('暂时无法读取生成文件');
    const raw=await response.blob();
    step('mismatch');
    if(raw.size!==part.bytes||raw.type!==result.mime&&(video||raw.type&&raw.type!=='application/octet-stream')||
       result.parts&&await blobHash(raw)!==part.sha)throw Error('生成文件与回执不一致');
    files.push(raw);
  }
  const blob=new Blob(files,{type:result.mime});
  if(blob.size!==result.bytes)throw Error();
  if(!video){
    const h=new Uint8Array(await blob.slice(0,12).arrayBuffer());
    const header=Array.from(h,b=>String.fromCharCode(b)).join('');
    const type=header.startsWith('RIFF')&&header.slice(8)==='WEBP'?'image/webp':
      header.startsWith('\x89PNG\r\n\x1a\n')?'image/png':header.startsWith('\xff\xd8\xff')?'image/jpeg':'';
    if(type!==result.mime)throw Error();
  }
  const sha=await blobHash(blob);
  if(result.sha&&result.sha!==sha)throw Error();
  step('decode');
  let frame:Blob|undefined,seconds:number|undefined;
  if(video){
    ({seconds,frame}=await readVideoCover(blob));
  }else{
    const decoded=await createImageBitmap(blob);
    decoded.close();
  }
  step('upload');
  // The space already holds a returned film. Only its cover is new.
  const kept=result.adopt&&result.previous?.sha!==sha;
  const file=result.previous?.sha===sha?result.previous:kept?{id:crypto.randomUUID().replaceAll('-','').slice(0,16)}:await uploadFile(blob,'MusePot-'+id+(EXT[blob.type]??''),(done,total)=>
    report(id,done===total?{label:'正在校验文件'}:{label:'正在保存候选',count:done+' / '+total}));
  if(frame)report(id,{label:'正在上传封面'});
  const poster=frame?(await uploadFile(frame,'poster.jpg')).id:undefined;
  step('attach');
  return api<Take>('/api/takes/attach',{body:{id,node,file:file.id,poster,seconds,sha,recover,...(kept&&{adopt:true})}});
}

export function Review({boards,pendingJob,analysisRevision,input,shot,node,close,quick:template,done,remix=false,version,retryOf}:{
  pendingJob?:string;analysisRevision?:string; boards?:import('../shared/model').Canvas[];
  retryOf?:string; input:Spec;shot?:string;node?:string;close:()=>void;quick?:(video:boolean)=>Pick<CanvasNode,'canvas_id'|'title'|'x'|'y'|'w'|'h'>;done?:(task:Take)=>void;remix?:string|false;version?:number
}) {
  const draft=remix&&!input.previous?'musepot:studio:remix:'+remix:'';
  const [initial,set]=useState<Spec>(()=>{
    let current=input;
    if(draft)try{current=JSON.parse(localStorage.getItem(draft)||'null')||input;}catch{}
    if(!remix||input.previous)return current;
    return reviseSpec({...current,aspect:generationAspect(current.aspect)},current.refs);
  });
  const status=useQuery<{features?:Features}>('/api/status');
  const features=status.data?.features;
  const suggest=initial.video&&initial.seconds==null&&features?.video2&&!retryOf;
  const spec=suggest?{...initial,seconds:10}:initial;
  const [volatile,unsaved]=useState(false);
  useEffect(()=>{
    if(!draft)return;
    try {localStorage.setItem(draft,JSON.stringify(spec));unsaved(false);}
    catch {unsaved(true);}
  },[draft,spec]);
  const quick=template?.(spec.video);
  const [board,selectBoard]=useState('');
  const chooseBoard=spec.video&&boards&&boards.length>1;
  const destination=chooseBoard?(board||boards[0].id):undefined;
  const receipt='musepot:studio:pending:'+(quick?'canvas:'+quick.canvas_id:node?'node:'+node:remix?'remix:'+remix:'shot:'+shot);
  const [pending]=useState(()=>{try{return pendingJob||localStorage.getItem(receipt);}catch{return pendingJob??null;}});
  const [key,setKey]=useState<string>(()=>pending || crypto.randomUUID());
  const [sending,busy]=useState(false);
  const [unknown,check]=useState(!!pending);
  const notice=useReturnState(key);
  const [manifest,setManifest]=useState('');
  async function allowOriginal(){
    if(!node||!notice?.canRecover||submitting.current)return;
    const [size,sha,...hashes]=manifest.trim().split(/\s+/);
    submitting.current=true;
    busy(true);
    try{
      if(!await flushAll())throw Error();
      const reply=await api<{id:string}>('/api/takes/recover',{body:{id:key,node,size:Number(size),sha,hashes,confirm:'owner-file'}});
      if(reply.id!==key)throw Error();
      fail('');
      report(key,{label:'原片回传中',count:'0 / '+hashes.length});
      window.dispatchEvent(new CustomEvent('musepot-agent',{detail:key}));
    }catch{fail('未确认接收，请核对清单和原任务。');}
    finally{busy(false);submitting.current=false;}
  }
  const [staged,setStaged]=useState<string>();
  function forget(){
    try { if(localStorage.getItem(receipt)===key) localStorage.removeItem(receipt); } catch {}
  }
  const submitting=useRef(false);
  const [error,fail]=useState('');
  const [edit,editing]=useState(!!remix && !pending);
  const usage=useQuery<SpaceQuote>(unknown||edit?null:'/api/usage/'+(spec.previous?'long':spec.video?'video':'image'));
  const branch=spec.video?'video':spec.refs.some(r=>r.file)?'referenceImage':'image';
  const space=inSpace()&&!!node;
  const agent=space&&!!usage.data?.agent&&(branch==='video'?!usage.data.native:branch==='referenceImage'&&!usage.data.reference);
  const unavailable=branch==='video'?'此空间没有视频直连接口。可回到分镜使用手动交接。':
    branch==='referenceImage'?'此空间不支持带图生成，参考图已保留。':'此空间没有可用的文生图接口。';
  const warning=issue(spec)||(!edit&&inSpace()?
    !node?'请在画布的图片或视频节点中预览生成':usage.data&&!agent&&!(branch==='referenceImage'?usage.data.reference:usage.data.native)?unavailable:'':
    !edit&&features?.[spec.video?'video':'image']===false?'当前工作台不支持此生成方式':'')||
    (spec.video?videoWarning(spec.seconds,usage.data,features,!!spec.previous):'');
  function removeRef(item:Ref){
    set(reviseSpec(spec,spec.refs.filter(r=>r!==item)));
  }
  async function submit(recover?:string) {
    if (submitting.current || (!unknown && (!usage.data || warning))) return;
    submitting.current=true;
    fail('');
    setStaged(undefined);
    busy(true);
    let dispatched=false;
    let issue:ResultIssue|undefined;
    try {
      if (!await flushAll()) throw new Error('请先处理未保存的内容');
      let task:Take;
      if(space&&node){
        if(!unknown){
          try{localStorage.setItem(receipt,key);}catch{unsaved(true);}
          dispatched=true;
          const accepted=await api<SpaceResult>('/api/takes/render',{body:{id:key,node,branch,confirm:agent?'delegate-once':'generate-once',quote:usage.data,spec}});
          check(true);
          if(accepted.id!==key||accepted.node!==node)throw Error();
          if(accepted.stage==='waiting'){
            reportWait(key,accepted);
            forget();
            window.dispatchEvent(new Event('musepot-agent'));
            close();
            return;
          }
          if(accepted.stage!=='ready'){
            issue=accepted.stage==='invalid'||accepted.stage==='unsaved'?accepted.stage:'unknown';
            report(key,{label:'需核对原任务',failed:true,detail:resultIssue[issue]});
            throw Error();
          }
          issue='unavailable';
        }
        task=await collectSpaceResult(key,node,spec.video,(s,sha)=>{issue=s;if(sha)setStaged(sha);},recover);
      }else if(unknown) {
        task=await api<Take>('/api/t/takes/'+key,{signal:AbortSignal.timeout(8000)});
      } else {
        try { localStorage.setItem(receipt,key); } catch { unsaved(true); }
        dispatched=true;
        task=await api<Take>('/api/takes/render',{body:{id:key,analysisRevision,quote:usage.data,shot,node,quick,destination,spec,original:node?input:undefined,retryOf},signal:AbortSignal.timeout(10000)});
      }
      forget();
      invalidate('/api/t/takes','/api/t/canvas_nodes','/api/t/canvas_edges');
      if(!space && unknown && JSON.stringify(spec)!==JSON.stringify(task.spec)) {
        setKey(crypto.randomUUID()); check(false); fail('上次任务已提交'); return;
      }
      if(draft)try{localStorage.removeItem(draft);}catch{}
      done?.(task); close();
    } catch (e) {
      if(space&&(unknown||issue||dispatched&&(!(e instanceof ApiError)||e.status>=500))){
        check(true);
        fail(issue?'':'暂未确认结果。请重新打开工作台核对原任务，不要重复生成。');
      }
      else if(unknown&&e instanceof ApiError&&e.status===404){forget();check(false);fail('未找到任务，可重新确认');}
      else if(unknown || (dispatched&&(!(e instanceof ApiError)||e.status>=500))){check(true);fail('提交状态未知');}
      else {if(dispatched){forget();invalidate('/api/usage/','/api/status');}fail(e instanceof ApiError&&e.status===404?'生成服务版本已更新，请刷新页面':(e as Error).message);}
    } finally {
      if(space)invalidate('/api/t/gen_tasks');
      if(shot&&spec.video)invalidate('/api/t/shots','/api/t/canvases','/api/t/canvas_nodes','/api/canvas/');
      submitting.current=false;busy(false);
    }
  }
  const canEdit = !space && !retryOf && (!!shot || !!node || !!quick);
  const caption=version?spec.label.match(/^(镜|Shot) \d+/)?.[0]??spec.label.replace(/( · (再创作|Remix))+$/,''):spec.label;
  const title = t(space&&unknown?'核对生成结果':spec.previous?'续写':edit ? (remix?'再创作':'本次生成') : '确认生成')+' · '+tParts(caption);
  return <Dialog title={title+(version?' · '+t('基于 V{n}', { n: version }):'')} close={()=>{if(!sending)close();}}>
    {space&&unknown&&<div className="return-state" role={notice?.failed||error?'alert':'status'}>
      <b>{t(notice?.label??'结果待核对')} {notice?.count}</b>
      {notice?.label!=='已写回画布'&&<div>{t(error||notice?.detail||'已有生成任务，只核对并保存结果，不会再次调用生成。')}</div>}
    </div>}
    <section className="v-stack">
      {space&&unknown&&notice?.canRecover&&<details><summary>{t('补回已有原件')}</summary>
        <p>{t('请让 Muse 提供原件字节数、整件 SHA-256 和按 4 MiB 切分的各片 SHA-256，以空格分隔。确认后仅接收该文件，20 分钟内有效。')}</p>
        <textarea className="textarea" aria-label={t('原件清单')} value={manifest} onChange={e=>setManifest(e.target.value)} maxLength={1200}/>
        <button className="btn line" disabled={sending||!manifest.trim()} onClick={allowOriginal}>{t('确认接收原件')}</button>
      </details>}
      {space&&unknown&&notice?.label==='原片回传中'&&<small style={{overflowWrap:'anywhere'}}>{t('任务编号')} {key}</small>}
      {staged&&unknown&&notice?.failed&&<button className="btn line" disabled={sending} onClick={()=>submit(staged)}>{t('核对并导回暂存文件')}</button>}
      {suggest&&<span className="sub">{t('自动建议 10 秒，可返回修改')}</span>}
      {spec.previous&&<><b>{t('续写 · 仅生成新增片段')}</b>
        <div className="v-screen"><ClipPlayer src={fileUrl(spec.previous.file)} onLoadedMetadata={e=>{const el=e.currentTarget;el.currentTime=Math.max(0,el.duration-3);}}/></div>
        <span className="sub">{t('描述接下来的动作或机位。原片保留，拼接后另存为新版本。')}</span>
        {edit&&!spec.prompt&&<div className="v-line">
          <button type="button" className="btn line" onClick={()=>set({...spec,prompt:t('继续上一段的动作，')})}>{t('连续动作')}</button>
          <button type="button" className="btn line" onClick={()=>set({...spec,prompt:t('切换机位，')})}>{t('切换机位')}</button>
        </div>}</>}
      {edit ? <>
        <span className="sub">{t(spec.mode)}</span>
        <textarea className="textarea" aria-label={t(spec.previous?'续写提示词':remix?'再创作提示词':'本次提示词')} rows={5} value={displayPrompt(spec.userPrompt??spec.prompt,spec.refs)} onChange={e=>{
          const raw=storedPrompt(e.target.value,spec.refs);
          set(spec.userPrompt===undefined?{...spec,prompt:raw}:
            {...spec,userPrompt:raw,prompt:withMentions(raw,spec.refs)});
        }}/>
        <div className="v-line">
          {node||spec.previous?<span>{t(spec.video?'视频':'图片')}</span>:<Select label={t('类型')} value={spec.video?'视频':'图片'} options={['图片','视频']} onChange={x=>{set(quick?{...spec,video:x==='视频',seconds:x==='视频'?spec.seconds:undefined}:reviseSpec(spec,spec.refs,x==='视频'))}}/>}
          {spec.previous?<span>{spec.aspect}</span>:<GenerationChoice label={t('画幅')} options={aspects} value={spec.aspect} onChange={aspect=>set({...spec,aspect})}/> }
          {spec.video&&<VideoDuration label={t('秒')} value={spec.seconds} onChange={value=>{
            const seconds=value??undefined;
            set({...spec,seconds});
          }}/>}
        </div></> : <>
        <div className="v-line">
          <b>{[t(spec.video?'视频':'图片'),spec.aspect,spec.video && (spec.seconds==null?t('自动时长'):tn(spec.previous?'新增 {n} 秒':'{n} 秒',spec.seconds)),t('1 份')].filter(Boolean).join('　')}</b>
          <span className="sub">{t(spec.mode)}</span>
        </div>
        {space&&unknown?<details><summary>{t('查看生成提示词')}</summary><div className="v-copy">{displayPrompt(spec.prompt,spec.refs)}</div></details>:
          <div className="v-copy">{displayPrompt(spec.prompt,spec.refs)}</div>}
      </>}
      {chooseBoard&&!unknown&&<Select label={t('分镜画布')} value={destination!} options={boards.map(b=>[b.id,tParts(b.title)] as [string,string])} onChange={selectBoard}/>}
      {spec.whitebox&&<div className="v-line">{spec.whitebox.points.map(p=>
        <span key={p.id} title={Math.round(p.x*100)+'%, '+Math.round(p.y*100)+'%'}>{p.label} · {p.angle}°</span>)}</div>}
      {space&&!spec.video&&spec.userPrompt?.trim()&&spec.refs.some(r=>r.contextOnly)&&<div className="sub">{t('标为「剧本来源」的文字不发给本帧生成。')}</div>}
      {!!spec.refs.length && <div><ReferenceCounts refs={spec.refs}/>
        {spec.refs.map((r,i)=><RefRow key={i} item={r} remove={space||unknown||sending||retryOf?undefined:()=>removeRef(r)}/>)}</div>}
      {!edit&&!unknown&&!warning&&<div className="sub" role="status">{usage.data?usageLabel(usage.data):t(usage.error?'无法核对用量，请刷新':'正在核对用量')}</div>}
      {space&&!unknown&&!warning&&usage.data&&<div className="sub">{t(agent?'将本次生成所需的提示词和参考交给 Muse 智能体。参考图提供原件，智能体可在 20 分钟内按任务读取。无法核对原件时停止。它可能读取账号上下文并消耗额度。画布会自动核对并保存候选。模型和费用未知。':'确认后将发送本次生成所需的提示词与参考。宿主未说明模型版本、额度归属与费用。')}</div>}
      {!(space&&unknown)&&(warning||error||volatile)&&<div role="alert">{t(error||warning||'草稿仅在当前页面')}</div>}
    </section>
    <footer><button className="btn line" disabled={sending} onClick={()=>canEdit&&!edit&&!unknown?editing(true):close()}>{t(unknown?'关闭':canEdit&&!edit?'返回修改':'取消')}</button>
      <button className="btn primary" disabled={sending||(!unknown&&(!!warning||(!edit&&(!usage.data))))} onClick={()=>edit?editing(false):submit()}>{t(sending?'处理中…':unknown?'核对状态':edit?'核对参数':agent?'确认委托 Muse':'确认生成')}</button></footer>
  </Dialog>;
}

export function Versions({items,target,close,canvas=false,newest=false,onRemix,onPlay}:{onPlay?:(video:HTMLVideoElement)=>void;items:Take[];target?:Shot;close:()=>void;canvas?:boolean;newest?:boolean;onRemix?:(item:Take)=>void}) {
  const [current,choose]=useState(items.find(t=>target?.chosen===t.id&&!canvas&&!newest)?.id || items.at(-1)!.id);
  const take=items.find(x=>x.id===current)!;
  const [seconds,measured]=useState(0);
  const {data:file}=useQuery<import('../shared/model').FileRow>(canvas&&!take.spec.video&&take.file?'/api/t/files/'+take.file:null);
  const [broken,setBroken]=useState<string>();
  const [attempt,reload]=useState(0);
  const path=take.file&&!take.fileMissing?fileUrl(take.file)+(inSpace()&&!attempt?'':'?v='+attempt):undefined;
  const poster=useMedia(path&&take.spec.video&&take.poster?fileUrl(take.poster):undefined);
  const preview=useMedia(path);
  const progressive=canvas&&take.spec.video&&inPrivateSpace()&&!!path;
  const playback=useRef<{id:string;time:number;paused:boolean}>();
  const progress=useMediaProgress(path);
  const interrupted=useInterruptedMedia(path);
  const failed=!!path&&interrupted||preview==='data:,'||!!preview&&broken===preview;
  const [confirm,ask]=useState(false);
  const [error,fail]=useState('');
  const [busy,lock]=useState(false);
  const [remix,setRemix]=useState(false);
  const [extend,setExtend]=useState(false);
  const [manual,setManual]=useState(false);
  const features=useQuery<{features?:Features}>(take.spec.video?'/api/status':null).data?.features;
  const {data:shots=[]}=useQuery<Shot[]>(q('shots'));
  const {data:projects=[]}=useQuery<import('../shared/model').Project[]>(q('projects'));
  const [choice,setPick]=useState<string>();
  const owner=shots.find(x=>x.id===take.shot_id);
  const pick=owner?.id??choice??(take.shot_id?'':target?.id??'');
  const shotNumbers=new Map<string,string>();
  for(const p of projects)shots.filter(x=>x.project_id===p.id).sort((a,b)=>a.sort-b.sort)
    .forEach((x,i)=>shotNumbers.set(x.id,p.title+' · '+tParts(number(i))));
  const s=shots.find(x=>x.id===pick);
  const {data:boards}=useQuery<import('../shared/model').Canvas[]>(s&&(remix||extend)&&!s.canvas_group?q('canvases',{project_id:s.project_id}):null);
  const all=useTakes();
  const old=all.find(x=>x.id===s?.chosen);
  const label=s?number(shots.filter(x=>x.project_id===s.project_id).sort((a,b)=>a.sort-b.sort).findIndex(x=>x.id===s.id)):'';
  const adopted=old?.id===take.id;
  const output=take.node_id?all.filter(x=>x.node_id===take.node_id).findIndex(x=>x.id===take.id)+1:0;
  const version=owner?all.filter(x=>x.shot_id===take.shot_id&&x.status==='done').findIndex(x=>x.id===take.id)+1:0;
  const context=[output?t('画布输出 {n}', { n: output }):'',version?tParts(label)+' V'+version:'',take.stage==='手动导回'?t('手动导回'):take.stage==='暂存导回 · 平台未确认'?t('暂存导回 · 平台未确认'):'',adopted?t('已采用'):''].filter(Boolean).join(' · ');
  async function locate(){
    if(!take.canvas_id||!take.node_id||!s||!await flushAll())return;
    const node=await api<import('../shared/model').CanvasNode>('/api/t/canvas_nodes/'+take.node_id).catch(()=>null);
    if(!node||node.deleted_at){fail('来源卡不可用');return;}
    nav('/canvas/'+take.canvas_id+'?focus='+node.id+'&back='+encodeURIComponent(shotUrl(s)));
  }
  async function apply() {
    if (!s || busy) return;
    if (old && !confirm) {ask(true);return;}
    lock(true);
    const previous=s.chosen??null;
    const update=async (take:string|null,expect:string|null,undoId?:string)=>{
      const result=await api<{undoId?:string}>('/api/takes/adopt',{body:{shot:s.id,take,previous:expect,undoId}});
      invalidate('/api/t/shots','/api/t/takes','/api/t/canvas_nodes');
      return result.undoId;
    };
    try {
      if (!await flushAll()) throw new Error('请先保存原稿');
      const undoId=await update(take.id,previous);
      if(undoId)pushUndo(t('已采用')+' · '+tParts(label),async()=>{await update(previous,take.id,undoId);});
      close();
    } catch(e){fail((e as Error).message);lock(false);}
  }
  const duration=seconds||take.actual_seconds;
  if(manual&&owner)return <ManualTake shot={owner} input={{...take.spec,prompt:''}} versions={items.filter(v=>v.shot_id===owner.id)}
    extend={take} close={()=>setManual(false)} done={close}/>;
  const extendWarning=features?.continuation!==true?'当前服务不支持续写':
    duration&&(duration<4||duration>30)?'前片须为 4–30 秒':'';
  if(extend&&take.file)return <Review boards={boards} input={{video:true,mode:'独立',aspect:take.spec.aspect,frame:take.spec.frame,
    prompt:'',seconds:10,label:take.spec.label,refs:[],previous:{take:take.id,file:take.file}}}
    shot={owner?.id} node={owner?undefined:take.node_id??undefined} remix={take.id} close={()=>setExtend(false)} done={close}/>;
  if(remix) return <Review boards={boards} input={{...take.spec,previous:undefined}} shot={s?.id} remix={take.id} version={items.indexOf(take)+1} close={()=>setRemix(false)} done={close}/>;
  return <Dialog title={context||tParts(take.spec.label)} close={close} wide>
    <section className="v-stack">
      {confirm && old ? <div className="v-compare">{[old,take].map((item,i)=><figure key={item.id}>
          {item.fileMissing?t('附件缺失'):item.spec.video?<ClipPlayer onPlay={e=>onPlay?.(e.currentTarget)} videoId={item.file} src={fileUrl(item.file)} poster={src(item)}/>:<Picture src={src(item)}/>}
          <figcaption>{t(i?'新版本':'当前采用')}</figcaption>
        </figure>)}</div> :
        <div className="v-screen" data-await-video={progressive&&!preview&&!failed?'true':undefined}>{take.fileMissing?t('附件缺失'):preview==='data:,'?t('媒体读取失败'):failed?
          <button className="btn" data-host-wake="" onClick={()=>{
            if(interrupted)retryInterruptedMedia(true,path);
            else {setBroken(undefined);reload(n=>n+1);}
          }}><Icon name="refresh"/>{t('重新加载')}</button>
          :!preview&&!progressive?take.spec.video?<ClipPoster src={poster} videoId={take.file} progress={progress}/>:<span role="status" className="sub">{t('正在加载…')}</span>
          :take.spec.video?<ClipPlayer onPlay={e=>onPlay?.(e.currentTarget)} key={take.file} videoId={take.file} playback={progressive?playback:undefined} poster={poster} src={progressive?path:preview} autoPlay loop onError={()=>setBroken(preview)} onLoadedMetadata={e=>measured(e.currentTarget.duration)}/>
          :<Picture key={take.file} src={preview} onError={()=>setBroken(preview)} alt={tParts(take.spec.label)}/>}</div>}
      <div className="v-line version-actions"><span className="sub grow">{t(take.spec.video?'视频':'图片')}　{take.spec.aspect}　{take.spec.video && seconds>0 && (!take.spec.previous && take.spec.seconds && Math.abs(take.spec.seconds-seconds)>.1?t('目标 {n} 秒', { n: take.spec.seconds })+' · '+t('实际 {n} 秒', { n: Math.round(seconds*10)/10 }):tn('{n} 秒', Math.round(seconds*10)/10))}</span>
        {!confirm&&take.file&&!take.fileMissing&&!failed&&(!progressive||preview)&&<SaveReference key={take.file} file={take.file}
          title={(owner?.title||take.spec.label)+(items.length>1?' · V'+(items.indexOf(take)+1):'')}/>}
        {take.fileMissing||progressive&&!preview?null:inSpace()||file?<DownloadButton url={fileUrl(take.file)} name={file?take.spec.label+(EXT[file.mime]??''):''}/>:<a href={fileUrl(take.file)+'?download=1'} download className="btn"><Icon name="download" size={16}/>{t('下载')}</a>}</div>
      {!confirm && items.length>1 && <div className="v-versions">{items.map((v,i)=><button key={v.id} aria-pressed={take.id===v.id} onClick={()=>{choose(v.id);measured(0);setPick(undefined);fail('');}}>
        <Picture src={src(v)}/>V{i+1} {v.id===s?.chosen&&'✓'}</button>)}</div>}
      {take.stage==='手动导回'&&take.spec.previous&&<span className="sub">{t('仅含新增片段，原片保留。')}</span>}
      {!confirm&&take.stage!=='手动导回'&&take.spec.previous&&seconds>0&&<button className="btn line" onClick={e=>{
        const video=e.currentTarget.closest('section')?.querySelector('video');
        if(video){video.currentTime=Math.max(0,seconds-(take.spec.seconds??0)-2);void video.play().catch(()=>fail('视频读取失败'));}
      }}>{t('接缝预览')}</button>}
      {!confirm&&!canvas&&!take.spec.whitebox&&take.canvas_id&&take.node_id&&<button className="btn line" onClick={locate}><Icon name="canvas" size={16}/>{t('画布来源')}</button>}
      <details><summary>{t('生成参数与参考')}</summary><div className="v-copy">{displayPrompt(take.spec.prompt,take.spec.refs)}</div><ReferenceCounts refs={take.spec.refs}/>{take.spec.refs.map((r,i)=><RefRow key={i} item={r}/>)}</details>
      {canvas && !owner && !confirm && <div className="v-line result-target">
        {old&&<Picture src={src(old)} alt={t('当前成片')} width={48} height={34}/>}
        <Select label={t('回填镜头')} value={pick} options={[['','选择分镜'],...shots.map(x=>[x.id,shotNumbers.get(x.id)+' · '+x.visual] as [string,string])]} onChange={setPick}/>
      </div>}
      {error && <div role="alert">{t(error)}</div>}
    </section>
    <footer>
      {!confirm&&take.spec.video&&take.file&&!take.fileMissing&&(owner||take.node_id)&&!take.spec.whitebox&&
        (owner&&features?.continuation!==true?<button className="btn line" onClick={()=>setManual(true)}>{t('手动续写')}</button>:
        <button className="btn line" disabled={!!extendWarning} title={t(extendWarning||'续写')} onClick={()=>setExtend(true)}>{t('续写')}</button>)}
      {confirm?<button className="btn line" onClick={()=>ask(false)}>{t('返回')}</button>:!take.spec.whitebox&&<button className="btn line" onClick={()=>onRemix?onRemix(take):setRemix(true)}>{t('再创作')}</button>}
      <button className="btn primary" disabled={adopted||busy||!s} onClick={apply}>{adopted?t('已采用'):confirm?t('替换{shot} 成片', { shot: tParts(label) }):t(canvas?'设为分镜成片':'采用')}</button>
    </footer>
  </Dialog>;
}
