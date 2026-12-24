import { Picture } from './Media';
import { ManualTake } from './ManualTake';
import { t, tn, tParts, tMention, displayPrompt, storedPrompt } from './i18n';
import { usageLabel } from './LongVideo';
import { GenerationChoice } from './ui';
import { VideoDuration } from './DurationInput';
import { videoWarning, type Features, type Quote } from '../shared/longVideo';
import { useState, useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { api, db, ApiError, fileUrl, invalidate, q, useQuery } from './api';
import { nav } from './router';
import { ClipPlayer } from './CanvasVideo';
import { SaveReference } from './SaveReference';
import { DownloadButton } from './DownloadButton';
import { inSpace } from './transport';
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

export function Review({boards,analysisRevision,input,shot,node,close,quick:template,done,remix=false,version,retryOf}:{
  analysisRevision?:string; boards?:import('../shared/model').Canvas[];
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
  const [pending]=useState(()=>{try{return localStorage.getItem(receipt);}catch{return null;}});
  const [key,setKey]=useState<string>(()=>pending || crypto.randomUUID());
  const [sending,busy]=useState(false);
  const [unknown,check]=useState(!!pending);
  function forget(){
    try { if(localStorage.getItem(receipt)===key) localStorage.removeItem(receipt); } catch {}
  }
  const submitting=useRef(false);
  const [error,fail]=useState('');
  const [edit,editing]=useState(!!remix && !pending);
  const usage=useQuery<Quote>(unknown||edit?null:'/api/usage/'+(spec.previous?'long':spec.video?'video':'image'));
  const warning=issue(spec)||(!edit&&features?.[spec.video?'video':'image']===false?'当前工作台不支持此生成方式':'')||
    (spec.video?videoWarning(spec.seconds,usage.data,features,!!spec.previous):'');
  function removeRef(item:Ref){
    set(reviseSpec(spec,spec.refs.filter(r=>r!==item)));
  }
  async function submit() {
    if (submitting.current || (!unknown && (!usage.data || warning))) return;
    submitting.current=true;
    busy(true);
    let dispatched=false;
    try {
      if (!await flushAll()) throw new Error('请先处理未保存的内容');
      let task:Take;
      if(unknown) {
        task=await api<Take>('/api/t/takes/'+key,{signal:AbortSignal.timeout(8000)});
      } else {
        try { localStorage.setItem(receipt,key); } catch { unsaved(true); }
        dispatched=true;
        task=await api<Take>('/api/takes/render',{body:{id:key,analysisRevision,quote:usage.data,shot,node,quick,destination,spec,original:node?input:undefined,retryOf},signal:AbortSignal.timeout(10000)});
      }
      forget();
      invalidate('/api/t/takes','/api/t/canvas_nodes','/api/t/canvas_edges');
      if(unknown && JSON.stringify(spec)!==JSON.stringify(task.spec)) {
        setKey(crypto.randomUUID()); check(false); fail('上次任务已提交'); return;
      }
      if(draft)try{localStorage.removeItem(draft);}catch{}
      done?.(task); close();
    } catch (e) {
      if(unknown&&e instanceof ApiError&&e.status===404){forget();check(false);fail('未找到任务，可重新确认');}
      else if(unknown || (dispatched&&(!(e instanceof ApiError)||e.status>=500))){check(true);fail('提交状态未知');}
      else {if(dispatched){forget();invalidate('/api/usage/','/api/status');}fail(e instanceof ApiError&&e.status===404?'生成服务版本已更新，请刷新页面':(e as Error).message);}
    } finally {
      if(shot&&spec.video)invalidate('/api/t/shots','/api/t/canvases','/api/t/canvas_nodes','/api/canvas/');
      submitting.current=false;busy(false);
    }
  }
  const canEdit = !retryOf && (!!shot || !!node || !!quick);
  const caption=version?spec.label.match(/^(镜|Shot) \d+/)?.[0]??spec.label.replace(/( · (再创作|Remix))+$/,''):spec.label;
  const title = t(spec.previous?'续写':edit ? (remix?'再创作':'本次生成') : '确认生成')+' · '+tParts(caption);
  return <Dialog title={title+(version?' · '+t('基于 V{n}', { n: version }):'')} close={()=>{if(!sending)close();}}>
    <section className="v-stack">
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
        <div className="v-copy">{displayPrompt(spec.prompt,spec.refs)}</div>
      </>}
      {chooseBoard&&!unknown&&<Select label={t('分镜画布')} value={destination!} options={boards.map(b=>[b.id,tParts(b.title)] as [string,string])} onChange={selectBoard}/>}
      {spec.whitebox&&<div className="v-line">{spec.whitebox.points.map(p=>
        <span key={p.id} title={Math.round(p.x*100)+'%, '+Math.round(p.y*100)+'%'}>{p.label} · {p.angle}°</span>)}</div>}
      {!!spec.refs.length && <div><ReferenceCounts refs={spec.refs}/>
        {spec.refs.map((r,i)=><RefRow key={i} item={r} remove={unknown||sending||retryOf?undefined:()=>removeRef(r)}/>)}</div>}
      {!edit&&!unknown&&<div className="sub" role="status">{usage.data?usageLabel(usage.data):t(usage.error?'无法核对用量，请刷新':'正在核对用量')}</div>}
      {(warning||error||volatile)&&<div role="alert">{t(warning||error||'草稿仅在当前页面')}</div>}
    </section>
    <footer><button className="btn line" disabled={sending} onClick={()=>canEdit&&!edit&&!unknown?editing(true):close()}>{t(unknown?'关闭':canEdit&&!edit?'返回修改':'取消')}</button>
      <button className="btn primary" disabled={sending||(!unknown&&(!!warning||(!edit&&(!usage.data))))} onClick={()=>edit?editing(false):submit()}>{t(sending?'处理中…':unknown?'核对状态':edit?'核对参数':'确认生成')}</button></footer>
  </Dialog>;
}

export function Versions({items,target,close,canvas=false,newest=false,onRemix,onPlay}:{onPlay?:(video:HTMLVideoElement)=>void;items:Take[];target?:Shot;close:()=>void;canvas?:boolean;newest?:boolean;onRemix?:(item:Take)=>void}) {
  const [current,choose]=useState(items.find(t=>target?.chosen===t.id&&!canvas&&!newest)?.id || items.at(-1)!.id);
  const take=items.find(x=>x.id===current)!;
  const [seconds,measured]=useState(0);
  const {data:file}=useQuery<import('../shared/model').FileRow>(canvas&&!take.spec.video&&take.file?'/api/t/files/'+take.file:null);
  const [broken,setBroken]=useState<string>();
  const [attempt,reload]=useState(0);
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
  const context=[output?t('画布输出 {n}', { n: output }):'',version?tParts(label)+' V'+version:'',take.stage==='手动导回'?t('手动导回'):'',adopted?t('已采用'):''].filter(Boolean).join(' · ');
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
          {item.fileMissing?t('附件缺失'):item.spec.video?<ClipPlayer onPlay={e=>onPlay?.(e.currentTarget)} src={fileUrl(item.file)} poster={src(item)}/>:<Picture src={src(item)}/>}
          <figcaption>{t(i?'新版本':'当前采用')}</figcaption>
        </figure>)}</div> :
        <div className="v-screen">{take.fileMissing?t('附件缺失'):broken===take.file?
          <button className="btn" onClick={()=>{setBroken(undefined);reload(n=>n+1);}}><Icon name="refresh"/>{t('重新加载')}</button>
          :take.spec.video?<ClipPlayer onPlay={e=>onPlay?.(e.currentTarget)} key={take.file} poster={src(take)} src={fileUrl(take.file)+'?v='+attempt} autoPlay loop onError={()=>setBroken(take.file)} onLoadedMetadata={e=>measured(e.currentTarget.duration)}/>
          :<Picture key={take.file} src={fileUrl(take.file)+'?v='+attempt} onError={()=>setBroken(take.file)} alt={tParts(take.spec.label)}/>}</div>}
      <div className="v-line version-actions"><span className="sub grow">{t(take.spec.video?'视频':'图片')}　{take.spec.aspect}　{take.spec.video && seconds>0 && (!take.spec.previous && take.spec.seconds && Math.abs(take.spec.seconds-seconds)>.1?t('目标 {n} 秒', { n: take.spec.seconds })+' · '+t('实际 {n} 秒', { n: Math.round(seconds*10)/10 }):tn('{n} 秒', Math.round(seconds*10)/10))}</span>
        {!confirm&&take.file&&!take.fileMissing&&broken!==take.file&&<SaveReference key={take.file} file={take.file}
          title={(owner?.title||take.spec.label)+(items.length>1?' · V'+(items.indexOf(take)+1):'')}/>}
        {take.fileMissing?null:inSpace()||file?<DownloadButton url={fileUrl(take.file)} name={file?take.spec.label+(EXT[file.mime]??''):''}/>:<a href={fileUrl(take.file)+'?download=1'} download className="btn"><Icon name="download" size={16}/>{t('下载')}</a>}</div>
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
