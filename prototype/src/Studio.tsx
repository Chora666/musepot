import { Picture, Movie } from './Media';
import { t, tn, tParts } from './i18n';
import { useMemo, useState, useEffect, useRef, type ReactNode } from 'react';
import { Icon, AutoText, Select, GenerationChoice, MoreButton } from './ui';
import { api, db, fileUrl, invalidate, q, run, uploadFile, useQuery } from './api';
import { inSpace } from './transport';
import { flushAll, useDraft } from './drafts';
import { nav, useRoute, setQuery } from './router';
import { DurationInput, VideoDuration } from './DurationInput';
import { TemplateButton } from './TemplateButton';
import { canvasMedia, type Media } from '../shared/canvasInputs';
import { Dialog, Review, ShotRename, Versions, src, useTakes } from './Takes';
import { ManualTake } from './ManualTake';
import { aspects, shotSpec, suggest, number, roles, issue, type Settings, type Role, type Analysis } from '../shared/studio';
import type { Shot, Project, Take, OutlineNode, Canvas, CanvasNode } from '../shared/model';

type Props={project:Project;scenes:OutlineNode[];expanded?:string;details:(s:Shot)=>ReactNode};

async function analyze(id:string,refresh=false,signal?:AbortSignal) {
  if(!await flushAll())throw Error('保存失败');
  return api<Analysis>('/api/shots/'+id+'/associations'+(refresh?'?refresh=1':''),{method:'POST',
    signal:signal?AbortSignal.any([signal,AbortSignal.timeout(30000)]):AbortSignal.timeout(30000)});
}

function SmartResults({result}:{result:Analysis}) {
  const sources=result.refs.filter(r=>r.shot);
  return <div className="smart-links">
    <div className="smart-summary" role="status"><b>{tn('已关联 {n} 镜',sources.length)}</b>
      <span>{t(result.source==='muse'?'Muse 分析':'本地分析')}</span></div>
    {!sources.length&&<p>{t('没有合适的分镜参考')}</p>}
    {result.refs.map((r,i)=><div className="smart-source" key={i}>
      {r.poster?<Picture src={fileUrl(r.poster)} alt=""/>:<span><Icon name={r.shot?'text':'library'} size={21}/></span>}
      <div><b>{r.shot?tParts(r.name):r.name}</b>
        <div className="smart-use">{r.use.split(' · ').map(x=>t(x)).join(' · ')}</div>
        {r.reason&&<div>{t(r.reason)}</div>}
        {r.text&&<div className="smart-note">{r.text}</div>}
      </div>
    </div>)}
  </div>;
}

function Links({s,all,takes,close,save}:{s:Shot;all:Shot[];takes:Take[];close:()=>void;save:(v:Settings)=>void}) {
  const [prefs,set]=useState<Settings>(s.studio||{});
  const mode=prefs.mode||'智能';
  const active=mode==='指定'?suggest({...s,studio:prefs},all):[];
  const [result,display]=useState<Analysis>();
  const [error,fail]=useState(false);
  const [refresh,repeat]=useState(0);
  useEffect(()=>{
    if(mode!=='智能')return;
    const controller=new AbortController();
    const {signal}=controller;
    display(undefined);fail(false);
    analyze(s.id,refresh>0,signal).then(value=>{if(!signal.aborted)display(value);},
      ()=>{if(!signal.aborted)fail(true);});
    return ()=>controller.abort();
  },[mode,s.id,refresh]);
  const links=prefs.links||[];
  const [cross,more]=useState(false);
  const [preview,peek]=useState<string>();
  function change(id:string,uses:Role[],fixed?:string) {
    const next=links.filter(x=>x.id!==id);
    if(uses.length) next.push({id,uses,fixed});
    set({...prefs,links:next});
  }
  return <Dialog title={tParts(number(all.findIndex(x=>x.id===s.id)))+' · '+t('关联')} close={close}>
    <section className="v-stack">
      <div className="v-modes">{(['智能','指定','独立'] as const).map(m=>
        <button key={m} aria-pressed={mode===m} onClick={()=>{if(mode===m)return;repeat(0);peek(undefined);set({...prefs,mode:m});}}>{t(m==='独立'?'独立创作':m+'关联')}</button>)}</div>
      {mode==='智能'?(result?<SmartResults result={result}/>:error?
        <div className="v-alert" role="alert">{t('分析失败，请重试或指定关联')}</div>:
        <div className="v-isolated" role="status"><span className="spinner"/>{t('正在分析项目')}</div>):
        mode==='独立'?<div className="v-isolated"><Icon name="unlink" size={32}/>{t('仅当前镜头')}</div>:<div>
        {all.map((other,i)=>{
          const id=other.id;
          const link=active.find(l=>l.id===id);
          if(id===s.id||(!cross&&!link&&other.outline_id!==s.outline_id))return null;
          const versions=takes.filter(t=>t.shot_id===id&&t.status==='done');
          const selected=versions.find(t=>t.id===(link?.fixed||other.chosen));
          const thumbnail=selected||versions.at(-1);
          const inspecting=preview===id;
          return <div key={id} className={'v-source'+(link?' enabled':'')}>
            <div className="v-linkrow">
              {thumbnail?<button className="v-pick" aria-label={t('查看参考版本 {shot}', { shot: tParts(number(i)) })} aria-expanded={inspecting} onClick={()=>peek(inspecting?undefined:id)}>
                {link&&!selected?<Icon name="text"/>:<Picture src={src(thumbnail)} alt=""/>}
              </button>:<span className="v-pick"><Icon name="text"/></span>}
              <button className="v-line" aria-label={t(link?'移除{shot}':'关联{shot}', { shot: tParts(number(i)) })} aria-pressed={!!link}
                onClick={()=>{peek(undefined);change(id,link?[]:['人物']);}}>
                <span className="grow ellipsis"><b>{tParts(number(i))}</b>　{other.visual}</span>
                {link?.fixed&&<Icon name="pin" size={16}/>}<Icon name={link?'check':'plus'}/>
              </button>
            </div>
            {inspecting&&<div className="v-versions">
              <button aria-pressed={!!link&&!link.fixed} onClick={()=>change(id,link?.uses||['人物'])}>
                <Icon name="link" size={20}/><span>{t(other.chosen?'跟随采用版':'原稿文字')}</span>
              </button>
              {versions.map((v,j)=><button key={v.id} aria-pressed={link?.fixed===v.id} aria-label={t('固定 {shot} V{n}', { shot: tParts(number(i)), n: j+1 })}
                onClick={()=>change(id,link?.uses||['人物'],v.id)}><Picture src={src(v)} alt=""/>V{j+1} {v.id===other.chosen?'✓':''}</button>)}
            </div>}
            {link&&<>
              <div className="v-roles">{roles.map(k=><button key={k} aria-pressed={link.uses.includes(k)}
                onClick={()=>change(id,link.uses.includes(k)?link.uses.filter(x=>x!==k):[...link.uses,k],link.fixed)}>{t(k)}</button>)}</div>
              {versions.length>0&&<button className="v-mini" onClick={()=>peek(inspecting?undefined:id)}>
                {link.fixed?(selected?t('固定 V{n}', { n: versions.indexOf(selected)+1 }):t('版本失效')):t(other.chosen?'跟随采用版':'原稿文字')}
                <Icon name={inspecting?'up':'down'} size={15}/></button>}
            </>}
          </div>;
        })}
        {active.filter(l=>!all.some(x=>x.id===l.id)).map(l=><button className="btn danger" key={l.id} onClick={()=>change(l.id,[])}>{t('移除失效关联')}</button>)}
        {all.some(x=>x.outline_id!==s.outline_id)&&<button className="btn" onClick={()=>more(!cross)}>{t(cross?'仅看本场':'其他场景')}<Icon name="down"/></button>}
        {all.length===1 && <div className="empty">{t('还没有其他镜头')}</div>}
      </div>}
    </section>
    <footer>{mode==='智能'?<button className="btn" disabled={!result&&!error} onClick={()=>repeat(n=>n+1)}>
      <Icon name="refresh" size={16}/>{t('重新分析')}</button>:<button className="btn" onClick={close}>{t('取消')}</button>}
      <button className="btn primary" disabled={mode==='智能'&&!result} onClick={()=>{save(prefs);close();}}>{t('完成')}</button></footer>
  </Dialog>;
}

type CardProps=Props & {row:Shot;all:Shot[];takes:Take[];open:boolean;toggle:()=>void;send?:()=>void;preview?:Media;boards:Canvas[];move:(d:number)=>void};
function ShotCard({row,all,takes,details,open,toggle,move,send,preview,boards}:CardProps) {
  const [s,patch]=useDraft('shots',row);
  const [panel,show]=useState('');
  const [extra,expand]=useState(()=>sessionStorage.getItem('fields:'+row.id)==='1');
  useEffect(()=>{sessionStorage.setItem('fields:'+row.id,extra?'1':'0');},[extra,row.id]);
  const [validation,check]=useState(false);
  const prefs=s.studio||{};
  const change=(x:Settings)=>{
    const studio={...prefs,...x};
    const seconds=studio.target===undefined?s.duration:studio.target===''?null:Number(studio.target);
    if(studio.video===false||'target' in x||seconds!=null)delete studio.autoLongVideo;
    patch({studio});
  };
  const smart=(prefs.mode??'智能')==='智能';
  const [analysis,display]=useState<Analysis>();
  const spec=shotSpec(s,all,takes,undefined,undefined,smart?[]:undefined);
  if(smart&&analysis)spec.refs.unshift(...analysis.refs);
  const history=takes.filter(t=>t.shot_id===s.id);
  const versions=history.filter(t=>t.status==='done');
  const cover=versions.find(t=>t.id===s.chosen)||(s.canvas_group&&versions.findLast(t=>t.spec.video))||versions.at(-1);
  const latest=versions.at(-1);
  const pending=history.some(t=>t.status==='running');
  const failed=history.at(-1)?.status==='failed';
  const related=spec.refs.filter(r=>r.shot);
  const changed=cover && (smart?cover.spec.refs.some(r=>r.shot&&all.find(x=>x.id===r.shot)?.chosen!==(r.take??null)):
    related.some(r=>cover.spec.refs.some(p=>p.shot===r.shot&&p.take!==r.take)));
  const warning=issue(spec);
  const manual=useQuery<{generation?:string}>('/api/status').data?.generation==='disconnected';
  async function handoff(){
    if(await flushAll())show('manual');
  }
  const close=()=>{display(undefined);show('');};
  async function review() {
    check(true);
    if(warning&&(!smart||warning!=='请填写画面或添加参考'))return;
    if(smart){
      show('analyzing');
      return;
    }
    if (await flushAll()) show('review');
  }
  const locate=send&&<button className="icon-btn v-locate" title={t('定位分镜组')} aria-label={t('定位分镜组')} onClick={send}><Icon name="canvas" size={18}/></button>;
  useEffect(()=>{
    if(panel!=='analyzing')return;
    const controller=new AbortController();
    const {signal}=controller;
    analyze(s.id,false,signal).then(value=>{
      if(!signal.aborted){display(value);show('review');}
    },()=>{if(!signal.aborted)show('analysis-failed');});
    return ()=>controller.abort();
  },[panel,s.id]);
  const cardRef=useRef<HTMLElement>(null);
  useEffect(()=>{
    if(!open)return;
    const frame=requestAnimationFrame(()=>{
      const el=cardRef.current,main=el?.closest('main');
      if(!el||!main||document.documentElement.classList.contains('keyboard'))return;
      const top=(main.querySelector('.tabs')?.getBoundingClientRect().height??0)+8;
      const bottom=(document.querySelector('.bottom-nav')?.getBoundingClientRect().height||0);
      const r=el.getBoundingClientRect(),end=innerHeight-bottom-8;
      if(r.top<top)main.scrollTop+=r.top-top;
      else if(r.bottom>end)main.scrollTop+=Math.min(r.top-top,r.bottom-end);
    });
    return ()=>cancelAnimationFrame(frame);
  },[open]);
  return <article ref={cardRef} className={'v-shot'+(open?' current':'')} data-row={s.id}>
    <div className="v-head">
      <button className="v-toggle" onClick={toggle} aria-expanded={open}><span className="ellipsis" title={s.title||tParts(spec.label)}>{s.title||tParts(spec.label)}</span><Icon size={15} name={open?'up':'down'}/></button>
      <div className="v-duration">{open?<DurationInput label={t('{shot} 时长', { shot: tParts(spec.label) })} value={s.duration} onChange={duration=>patch({duration,...(prefs.target===undefined?{studio:{...prefs,autoLongVideo:undefined}}:{})})}/>:s.duration??'–'} {t('秒')}</div>
      <div className="grow"/>
      {changed&&<span className="v-change" title={t('关联来源有更新')}><Icon name="refresh" size={14}/>{t('更新')}</span>}
      {!open&&<button className={'v-link'+(changed?' changed':'')} title={t(spec.mode+'关联')} aria-label={t('{shot} 关联', { shot: tParts(spec.label) })} onClick={()=>show('links')}>
        <Icon name={spec.mode==='独立'?'unlink':spec.mode==='指定'?'pin':'link'} size={18}/>{related.length||t(spec.mode)}</button>}
      <MoreButton label={t('{shot} 更多', { shot: tParts(spec.label) })} items={()=>[
        {label:'手动交接',icon:'download',fn:handoff},
        {label:'分镜改名',icon:'edit',fn:()=>show('name')},
        ...(!open ? [
        {label:'镜头参数',icon:'edit',fn:()=>{toggle();expand(true);}},
        'sep' as const] : []),
        {label:'上移',icon:'up',fn:()=>move(-1)},{label:'下移',icon:'down',fn:()=>move(1)},
        {label:'删除镜头',danger:true,icon:'trash',fn:()=>db.remove('shots',s.id)}
      ]}/>
    </div>
    {!cover&&preview&&send&&<div className="v-cover"><button className="v-thumb" onClick={send} aria-label={t('查看分镜组')}>
      {preview.type==='video'&&!preview.poster?<Movie muted playsInline preload="metadata" src={fileUrl(preview.file)}/>:
        <Picture src={fileUrl(preview.poster||preview.file)} alt=""/>}
      {preview.type==='video'&&<span className="v-play"><Icon name="play" size={24}/></span>}
    </button></div>}
    {cover && <div className="v-cover"><button className="v-thumb" onClick={()=>show('versions')} aria-label={t('{shot} 版本', { shot: tParts(spec.label) })}>
      <Picture src={src(cover)} alt={s.visual}/>
      {s.chosen && <span className="v-approved"><Icon name="check" size={15} stroke={2.5}/>{t('已采用')}</span>}
      {cover.spec.video&&<span className="v-play"><Icon name="play" size={24}/></span>}
      {latest===cover&&<span className="v-count"><Icon name="copy" size={14}/>{versions.length}</span>}
    </button>
    {latest&&latest!==cover&&<button className="v-latest" onClick={()=>show('latest')} aria-label={t('{shot} 最新候选', { shot: tParts(spec.label) })}>
      <Picture src={src(latest)} alt=""/><Icon name={latest.spec.video?'play':'image'} size={15}/> V{versions.length}
    </button>}</div>}
    <div className="v-text">
      {open?<AutoText aria-label={t('画面')} data-field="visual" minRows={2} placeholder={t('写下这一镜的画面…')} value={s.visual} onChange={e=>patch({visual:e.target.value})}/>:
        <button className="v-brief" onClick={toggle}>{s.visual||t('写下这一镜的画面…')}</button>}
      <button className="v-info" aria-expanded={open&&extra} onClick={()=>{if(!open)toggle();expand(!open||!extra);}}>
        <span className="ellipsis">{t('镜头参数')}{s.review_token && ' · ' + t('待复核')}</span><Icon size={14} name={open&&extra?'up':'down'}/></button>
      {open&&extra&&details(s)}
    </div>
    {open&&<div className="v-extra">
      <button className="v-mini" aria-label={t('{shot} 关联', { shot: tParts(spec.label) })} onClick={()=>show('links')}>
        {related.slice(0,3).map(r=>r.poster?<Picture key={r.shot} src={fileUrl(r.poster)}/>:null)}
        {t(spec.mode+(spec.mode!=='独立'?'关联':'创作'))}</button>
      {locate}
      <label className="icon-btn" title={t('添加参考图')}><Icon name="image"/><input hidden type="file" accept="image/*" onChange={async e=>{
        const file=e.target.files?.[0]; if(!file)return;
        const result=await run(uploadFile(file,file.name));
        if(result)change({materials:[...(prefs.materials||[]),{file:result.id,name:file.name}]});
      }}/></label>
      {prefs.materials?.map(m=><button key={m.file} title={t('移除参考图')} onClick={()=>change({materials:prefs.materials?.filter(x=>x!==m)})}><Picture src={fileUrl(m.file)}/>×</button>)}
    </div>}
    <div className="v-controls">
      {!open&&locate}
      {open?<><Select bare label={t('{shot} 类型', { shot: tParts(spec.label) })} value={spec.video?'视频':'图片'} options={['视频','图片']} onChange={x=>change({video:x==='视频'})}/>
      <GenerationChoice label={t('{shot} 画幅', { shot: tParts(spec.label) })} options={aspects} value={spec.aspect} onChange={aspect=>change({aspect})}/>
      {spec.video&&<button className="v-time" aria-label={t('{shot} 本次目标时长', { shot: tParts(spec.label) })} title={t('本次目标时长')} onClick={()=>show('duration')}>
        {prefs.target!=null?(prefs.target?tn('{n} 秒',Number(prefs.target)):t('自动')):<Icon name="timer" size={17}/>}</button>}</>:<button className="v-summary" onClick={toggle}>
        {t(spec.video?'视频':'图片')} · {spec.aspect}{spec.video&&prefs.target!=null?' · '+(prefs.target?tn('{n} 秒',Number(prefs.target)):t('自动')):''}
      </button>}
      {manual&&<button className="btn line" onClick={handoff}>{t('手动交接')}</button>}
      {(!manual||!inSpace())&&<button className={'btn '+(open?'primary':'line')} data-agent-action={open?'shotGenerate':undefined} data-reason={pending?'running':''} disabled={pending} onClick={review}>
        {pending?<span className="spinner" aria-hidden="true"/>:<Icon name={failed?'refresh':'ai'} size={17}/>}
        {t(pending?history.find(x=>x.status==='running')?.stage||'生成中':failed?'重试':spec.video?'生成视频':'生成图片')}</button>}
    </div>
    {((validation&&warning)||failed)&&<div className="v-alert" role="alert">{t(warning||'生成失败，请核对后重试')}</div>}
    {panel==='links'&&<Links s={s} all={all} takes={takes} close={close} save={studio=>{display(undefined);patch({studio});}}/>}
    {panel==='name'&&<ShotRename shot={s} label={spec.label} close={close}/>}
    {panel==='manual'&&<ManualTake shot={s} input={spec} versions={versions} close={close} done={close}/>}
    {(panel==='analyzing'||panel==='analysis-failed')&&<Dialog title={t('智能关联')} close={close}>
      <section>{panel==='analyzing'?<div role="status">{t('正在分析项目')}</div>:<div role="alert">{t('分析失败，请重试或指定关联')}</div>}</section>
      <footer><button className="btn" onClick={close}>{t('取消')}</button>
        {panel==='analysis-failed'&&<button className="btn primary" onClick={()=>show('links')}>{t('关联')}</button>}</footer>
    </Dialog>}
    {panel==='review'&&<Review analysisRevision={smart?analysis?.revision:undefined} boards={send?undefined:boards} input={spec} shot={s.id} close={close}/>}
    {(panel==='versions'||panel==='latest')&&<Versions items={versions} target={s} newest={panel==='latest'} close={close}/>}
    {panel==='duration'&&<Dialog title={tParts(spec.label)+' · '+t('目标时长（秒）')} close={close}>
      <section><VideoDuration label={t('本次目标时长')} value={spec.seconds} onChange={seconds=>change({target:seconds==null?'':String(seconds)})}/>
      {warning&&<div role="alert">{warning}</div>}</section>
      <footer><button className="btn" onClick={()=>change({target:undefined})}>{t('跟随分镜')}</button><button className="btn primary" disabled={!!warning&&!!spec.prompt} onClick={close}>{t('完成')}</button></footer>
    </Dialog>}
  </article>;
}

export function Studio(props:Props) {
  const {project:p,scenes}=props;
  const {query}=useRoute();
  const scene=query.get('scene')||'';
  const shotKey=q('shots',{project_id:p.id});
  const {data,error,loading}=useQuery<Shot[]>(shotKey);
  const [adding,setAdding]=useState(false);
  const {data:boards=[]}=useQuery<Canvas[]>(q('canvases',{project_id:p.id}));
  const takes=useTakes();
  const all=[...(data||[])].sort((a,b)=>a.sort-b.sort);
  const rows=all.filter(x=>!scene||x.outline_id===scene);
  const key='open:'+p.id+':'+scene;
  const [active,setActive]=useState(query.get('at')||props.expanded||sessionStorage.getItem(key)||'');
  const current=active;
  function select(id:string) { setActive(id);sessionStorage.setItem(key,id); }
  useEffect(()=>{
    localStorage.setItem('scene:'+p.id,scene);
    setActive(query.get('at')||props.expanded||sessionStorage.getItem(key)||'');
  },[scene,query.get('at')]);
  const {data:nodes=[]}=useQuery<CanvasNode[]>(all.some(s=>s.canvas_group)?q('canvas_nodes',{group_project:p.id}):null);
  const media=useMemo(()=>canvasMedia(nodes,[],takes,all).available,[nodes,takes,data]);
  const live=new Map(nodes.map(n=>[n.id,n.canvas_id]));
  function groupProps(row:Shot) {
    const group=row.canvas_group;
    if(!group||!boards.some(b=>b.id===group.canvas_id))return {};
    const ids=group.node_ids.filter(key=>live.get(key)===group.canvas_id);
    if(!ids.length)return {};
    const previews=ids.map(key=>media.get(key)).filter(m=>m&&!m.missing);
    return {preview:previews.findLast(m=>m?.type==='video')??previews.at(-1),send:async()=>{
      if(!await flushAll())return;
      const back='/projects/'+p.id+'/script?mode=shots&scene='+scene+'&at='+row.id;
      nav('/canvas/'+group.canvas_id+'?focus='+ids.join(',')+'&back='+encodeURIComponent(back));
    }};
  }
  async function add() {
    if(adding||!data||error||loading)return;
    setAdding(true);
    try {
      if(!await flushAll())return;
      const s=await run(db.create('shots',{project_id:p.id,outline_id:scene||null,sort:(all.at(-1)?.sort??0)+1,duration:4}));
      if(s){select(s.id);setQuery({at:s.id});}
    } finally { setAdding(false); }
  }
  return <>
    <div className="v-tools">
      <Select bare label={t('筛选场景')} value={scene} options={[[ '', '全部场景'],...scenes.map((o,i)=>[o.id,t('场 {n}', { n: i+1 })+' · '+o.title] as [string,string])]}
        onChange={scene=>setQuery({scene:scene||null,at:null,resume:null})}/>
      <span className="sub">{tn('{n} 镜', rows.length)} · {tn('{n} 秒', Number(rows.reduce((n,x)=>n+(x.duration||0),0).toFixed(2)))}</span>
      <div className="grow"/>
      <TemplateButton projectId={p.id} scene={scene || undefined} compact />
      {error&&<button className="btn line" onClick={()=>invalidate(shotKey)}>{t('分镜读取失败，重试')}</button>}
      <button className="btn line" disabled={adding||!data||!!error||loading} onClick={add}><Icon name="plus" size={17}/>{t('加一镜')}</button>
    </div>
    <div className="v-grid">{rows.map((row,i)=><ShotCard key={row.id} {...props} row={row} all={all} takes={takes} open={current===row.id}
      toggle={()=>select(current===row.id?'-':row.id)} boards={boards} {...groupProps(row)} move={async d=>{
        const other=rows[i+d]; if(!other||!await flushAll())return;
        await run(db.reorder('shots',[{id:row.id,sort:other.sort},{id:other.id,sort:row.sort}]));
      }}/>)}</div>
    {data&&!error&&!rows.length&&<div className="empty">{t('本场还没有分镜')}</div>}

  </>;
}
