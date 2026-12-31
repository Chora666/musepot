import { t, tn, tParts, displayPrompt } from '../i18n';
import '../composer.css';
import '../musepot.css';
import { MusePotDotGrid, MusePotFxOverlay, MusePotHeaderBrand, MusePotMarkSvg, useMusePotTheme, type MusePotFxHandle } from '../MusePot';
import { CaptureButton } from './QuickCapture';
import { DirectionPicker } from '../DirectionPicker';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { pendingSource } from '../SourceReview';
import { GenerationChoice } from '../ui';
import { VideoDuration } from '../DurationInput';
import { remember, position, flushPosition } from '../resume';
import { flushAll } from '../drafts';
import { api, inputsSaved, db, fileUrl, invalidate, mutateCache, q, retryRead, run, useQuery } from '../api';
import { inPrivateSpace, inSpace } from '../transport';
import { nav, useRoute } from '../router';
import { Icon, MoreButton, Select, Sheet, showMenu, timeAgo, type MenuItem } from '../ui';
import { CanvasVideo, useCanvasVideos } from '../CanvasVideo';
import { useLocal } from '../ui';
import { Dialog, Review, ShotRename, Versions, useTakes, useRecoverImages, shotUrl } from '../Takes';
import { aspects, number, issue, type Spec } from '../../shared/studio';
import { isMediaCard, canvasInputs, canvasMedia, connectionKind, changedInputs } from '../../shared/canvasInputs';
import { EditHistory, EditCard, EditComposer, useEdits, editStatus, type EditSeed } from '../Editing';
import { MUSE_DROP } from '../Muse';
import { TextComposer } from '../NodeComposer';
import { dismissHints, pushUndo, toast } from '../ui-store';
import { GEN_MODES } from '../../shared/labels';
import type { Asset, Canvas, CanvasEdge, CanvasNode, FileRow, GenInput, GenTask, Project, ResumePoint, Shot, SourceFields, Take, Viewport } from '../../shared/model';

import { CanvasNavigator } from './CanvasNavigator';
import { type Box, cardMinimum, wire, wirePath, previewPath } from './canvasGeometry';
import { CanvasAction, CanvasTitle, NodeCaption, TextHeading, TextBody, uploadedData, libraryMediaData, LibraryMediaPicker, GenerationFrame, NodeBody, MediaComposer, EdgeInspector, cardType, nextTitle, remixData, isVideoMode, generationUnavailable, NODE_TYPES } from './CanvasCards';

// ================= 画布列表 =================
export function CanvasList({ project }: { project?: Project }) {
  const key=q('canvases', project ? { project_id: project.id } : {});
  const boards=useQuery<Canvas[]>(key);
  const canvases=boards.data;
  const { data: projects } = useQuery<Project[]>(project ? null : q('projects'));
  const open = (id: string) => nav('/canvas/' + id + (project ? '?back=' + encodeURIComponent('/projects/' + project.id + '/canvases') : ''));
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState(''); const [pid, setPid] = useState('');
  const list = [...(canvases ?? [])].sort((a, b) => b.updated_at - a.updated_at);
  return (
    <div className={project ? 'project-boards' : 'page'}>
      <div className="between">{project ? <h2 className="h2">{t('画布')}</h2> : <h1 className="h1">{t('画布列表')}</h1>}<div className="row page-actions">{!project && <CaptureButton />}<button className="btn primary" onClick={() => setCreating(true)}><Icon name="plus" size={18} />{t('新画布')}</button></div></div>
      <div className="list" style={{ marginTop: 16 }}>
        {inSpace()&&!canvases&&<ReadStage path={key} result={boards} label={t('画布列表')}/>}
        {list.map((c) => { const p = projects?.find((x) => x.id === c.project_id); return (
          <div key={c.id} className="list-item" onContextMenu={(e) => showMenu(e, [{ label: '删除画布', icon: 'trash', danger: true, fn: () => db.remove('canvases', c.id) }])}>
            <button className="list-open" aria-label={tParts(c.title)} onClick={() => open(c.id)}><Icon name="canvas" /><div className="grow"><div className="ellipsis">{tParts(c.title)}</div><div className="muted">{p ? t('项目：{name}', { name: p.title }) + ' · ' : ''}{timeAgo(c.updated_at)}</div></div>
            </button>
            <MoreButton items={() => [{ label: '删除画布', icon: 'trash', danger: true, fn: () => db.remove('canvases', c.id) }]} />
          </div>); })}
      </div>
      {canvases && !canvases.length && <div className="empty">{t('还没有画布')}</div>}
      <Sheet open={creating} onClose={() => setCreating(false)}>
        <div className="h2" style={{ marginBottom: 12 }}>{t('新画布')}</div>
        <div className="stack">
          <div><label className="label">{t('名称')}</label><input className="input" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t('未命名画布')} /></div>
          {!project && <div><label className="label">{t('关联项目（可空）')}</label><Select value={pid} options={[['', '不关联'], ...(projects ?? []).map((p) => [p.id, p.title] as [string, string])]} onChange={setPid} /></div>}
          <button className="btn primary" onClick={async () => { const c = await db.create('canvases', { title: title.trim() || t('未命名画布'), project_id: project?.id ?? (pid || null) }); setCreating(false); open(c.id); }}>{t('创建')}</button>
        </div>
      </Sheet>
    </div>
  );
}

// ================= 画布编辑器 =================
type Drag =
  | { kind: 'pan'; right?: boolean; moved?: boolean; target?: string; edge?: string; sx: number; sy: number; vx: number; vy: number }
  | { kind: 'move'; id?: string; group?: string; sx: number; sy: number; start: Record<string, Box>; moved: boolean; videoToggle?: HTMLElement }
  | { kind: 'resize'; id: string; sx: number; sy: number; start: Box; original:{w:number;h:number} }
  | { kind: 'link'; side: number; edge?: CanvasEdge; from: string; hover?: string; sx: number; sy: number; x: number; y: number }
  | { kind: 'marquee'; x0: number; y0: number; x1: number; y1: number; add: boolean }
  | { kind: 'pinch'; d0: number; z0: number; wx: number; wy: number };

const MODE_LABEL = Object.fromEntries(GEN_MODES.map(([k, l]) => [k, l]));
const remixTitle=(title:string)=>title.replace(/( · (再创作|Remix))+$/,'')+' · '+t('再创作');

const isEditable = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));

export function ReadStage({path,result,label,step,back}:{path:string;result:{error?:string;status?:number};label:string;step?:number;back?:string}){
  const failed=!!result.error;
  const code=result.status;
  const stop=code===403||code===401||code===404||code===409;
  return <section className="mp-restore">
    {step&&<div className="mp-step">{t('打开画布')} · {step} / 3</div>}
    <strong role={failed?'alert':'status'}>{failed?t('{label}读取失败',{label}):t('正在读取{label}…',{label})}</strong>
    {failed&&<div className="muted">{code===409?t('版本已变化，请先复制未同步内容，再重开核对。'):code===404?t('未找到记录，请返回核对。'):
      stop?t('请使用空间所有者账号重新打开。'):t('可在原页重读，现有内容会保留。')}</div>}
    {failed&&!stop&&<button className="btn primary" onClick={()=>retryRead(path)}>{t('重新读取')}</button>}
    {back&&<button className="btn" onClick={()=>nav(back,true)}>{t('返回')}</button>}
  </section>;
}

export function CanvasPage({id}:{id:string}){
  return inSpace()?<RestoreCanvas id={id}/>:<CanvasEditor id={id}/>;
}

// Keep editor effects (resume writes, media recovery, shortcuts) unmounted until the graph is ready.
function RestoreCanvas({id}:{id:string}){
  const from=useRoute().query.get('from');
  const detail='/api/t/canvases/'+id,project='/api/t/projects/'+from;
  const canvas=useQuery<Canvas>(detail);
  const source=useQuery<Project>(from?project:null);
  const structure=!!canvas.data&&(!from||!!source.data);
  const nodesPath=q('canvas_nodes',{canvas_id:id}),edgesPath=q('canvas_edges',{canvas_id:id});
  const nodes=useQuery<CanvasNode[]>(structure?nodesPath:null);
  const edges=useQuery<CanvasEdge[]>(structure?edgesPath:null);
  const takes=useQuery<Take[]>(nodes.data&&edges.data?q('takes'):null);
  const back=from?'/projects/'+from:'/canvas';
  if(!canvas.data)return <ReadStage step={1} path={detail} result={canvas} label={t('画布')} back={back}/>;
  if(from&&!source.data)return <ReadStage step={1} path={project} result={source} label={t('项目')} back="/projects"/>;
  if(!nodes.data)return <ReadStage step={2} path={nodesPath} result={nodes} label={t('节点')} back={back}/>;
  if(!edges.data)return <ReadStage step={2} path={edgesPath} result={edges} label={t('连线')} back={back}/>;
  if(!takes.data)return <ReadStage step={3} path={q('takes')} result={takes} label={t('候选结果')} back={back}/>;
  return <CanvasEditor id={id}/>;
}

function CanvasEditor({ id }: { id: string }) {
  const spaceJobs=useRecoverImages(id);
  const { query } = useRoute();
  const from = query.get('from');
  const { data: source, error: sourceError } = useQuery<Project>(from ? '/api/t/projects/' + from : null);
  const { data: canvas, error: canvasError } = useQuery<Canvas>(`/api/t/canvases/${id}`);
  const sourceUrl = '/api/canvas/' + id + '/sources';
  const { data: sources } = useQuery<Record<string, SourceFields | null>>(sourceUrl);
  useEffect(() => () => invalidate(sourceUrl), [sourceUrl]);
  const { data: savedNodes } = useQuery<CanvasNode[]>(q('canvas_nodes', { canvas_id: id }));
  // 旧版自动编号只在画布显示时转换，改名时仍以库中的标题校验冲突。
  const rawNodes = useMemo(() => {
    const names = new Set(savedNodes?.map(n=>n.title));
    return savedNodes?.map(n=>{
      const match=n.type==='text' && /^笔记 ([1-9]\d{0,8})$/.exec(n.title);
      if(!match)return n;
      let index=Number(match[1]);
      while(names.has('文本 '+index))index++;
      const title='文本 '+index;
      names.add(title);
      return {...n,title};
    });
  },[savedNodes]);
  const { data: edges, error:edgeError } = useQuery<CanvasEdge[]>(q('canvas_edges', { canvas_id: id }));
  const { data: status } = useQuery<{ generation: string }>('/api/status');
  const wrap = useRef<HTMLDivElement>(null);
  const [session]=useState<Partial<ResumePoint>&{edge?:string}>(()=>{
    try {
      const current=sessionStorage.getItem('canvas-view:'+id);
      if(current)return JSON.parse(current)??{};
      const legacy=sessionStorage.getItem('vp:'+id);
      return legacy?{canvas:id,viewport:JSON.parse(legacy)}:{};
    }catch{return {};}
  });
  const [vp, setVpState] = useState<Viewport>(session.viewport??{x:40,y:80,zoom:1});
  // 拖动起点读取最新视口：上一次平移的最后一步可能尚未渲染。
  const [navigating,setNavigating]=useState(false);
  const liveVp = useRef(vp);
  // 继续原画布时，首屏和窗口适配只恢复本页视图，不占用工作台修订。
  const restoredView = useRef<{selection?:string}>();
  const layoutVp = useCallback((next: Viewport | ((v: Viewport) => Viewport)) => {
    liveVp.current = typeof next === 'function' ? next(liveVp.current) : next;
    setVpState(liveVp.current);
  }, []);
  const setVp = useCallback((next: Parameters<typeof layoutVp>[0]) => {
    restoredView.current=undefined;
    layoutVp(next);
  }, [layoutVp]);
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [selEdge, setSelEdge] = useState<string | null>(null);
  const [edgePoint,setEdgePoint]=useState<{x:number;y:number}>();
  const [local, setLocal] = useState<Record<string, Box>>({});
  const [drag, setDrag] = useState<Drag | null>(null);
  const videos = useCanvasVideos();
  const back=query.get('back');
  const returnTo=back && /^\/(projects\/|ideas\b|$)/.test(back) ? back : '/canvas';
  const returnLabel=returnTo.startsWith('/ideas')?'返回灵感':returnTo==='/'?'工作台':
    returnTo.includes('mode=shots')?'返回分镜':returnTo.startsWith('/projects/')?'返回项目':'画布列表';
  const takes=useTakes();
  const {data:shots=[]}=useQuery<Shot[]>(q('shots'));
  const [watch,setWatch]=useState<string>();
  const result=takes.find(t=>t.id===watch);
  const target=shots.find(s=>s.id===byOrigin(result?.node_id));
  function byOrigin(key?:string){
    const node=rawNodes?.find(n=>n.id===key);
    if(node?.origin_key?.startsWith('shot:'))return node.origin_key.slice(5);
    return shots.find(s=>key&&s.canvas_group?.node_ids.includes(key))?.id??node?.data.suggestedShot;
  }
  const [editing, setEditing] = useState<boolean>();
  const lastTap = useRef<{ id?: string; x: number; y: number; time: number }>();
  const [drop, setDrop] = useState<{ from: string; side: number; x: number; y: number; left: number; top: number }>();
  const [compose, setCompose] = useState<boolean|undefined>(()=>query.has('focus')?false:session.composing);
  const [inputFirst, setInputFirst] = useState(false);
  const [pointSource, setLinkSource] = useState<string | null>(null);
  const [listSource, setListSource] = useState<string | null>(null);
  const linkSource = listSource ?? pointSource;
  const [listOpen, setListOpen] = useState(false);
  const [hoverNode,setHoverNode]=useState<string>();
  const [allEdges,setAllEdges]=useState(false);
  const [targetQuery, setTargetQuery] = useState('');
  const connecting = useRef(false);
  const [quickMode, setQuickMode] = useLocal('mode:'+id,'t2i');
  const [quickAspect,setQuickAspect]=useState(aspects[0]);
  const [quickDuration, setQuickDuration] = useLocal<number|null>('duration:'+id,null);
  const [prompt, setPrompt] = useLocal('draft:'+id,'');
  const [review, setReview] = useState<{ nid?: string; spec: Spec; retryOf?:string; pendingJob?:string }>();
  const [selectMode, setSelectMode] = useState(false);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const fileIn = useRef<HTMLInputElement>(null);
  const pendingAdd = useRef<{ x: number; y: number } | null>(null);
  const [ready, setReady] = useState(false);
  const [focusIds,focusOn]=useState<string[]>();
  const mobileTarget = useRef<string>();
  const frameSize = useRef<{width:number;height:number}>();

  const nodes = useMemo(() => (rawNodes ?? []).map((n) => {
    const node = local[n.id] ? { ...n, ...local[n.id] } : n;
    const { minW, minH } = cardMinimum(node.type);
    // Legacy generation cards can be too short and extend underneath the result.
    if (node.type === 'generate' && (node.w < minW || node.h < minH))
      return { ...node, w: 320, h: 240 };
    return node.w < minW || node.h < minH
      ? { ...node, w: Math.max(minW, node.w), h: Math.max(minH, node.h) } : node;
  }), [rawNodes, local]);
  const byId = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const liveEdges = (edges ?? []).filter((e) => byId.has(e.from_id) && byId.has(e.to_id));
  const media=useMemo(()=>canvasMedia(rawNodes??[],edges??[],takes,shots),[rawNodes,edges,takes,shots]);
  const cards=useMemo(()=>{
    const source=new Map(rawNodes?.map(n=>[n.id,n]));
    return (rawNodes??[]).map(n=>{
      if(isMediaCard(n)){
        const {mode,activeRefs:refs}=canvasInputs(n,edges??[],source,media);
        return {...n,data:{...n.data,mode,refs}};
      }
      return n;
    });
  },[rawNodes,edges,media]);
  const outdated=useMemo(()=>edges?changedInputs(cards,media,takes):new Set<string>(),[edges,cards,media,takes]);
  const cardInputs=useMemo(()=>new Map(cards.map(n=>[n.id,n.data.refs??[]])),[cards]);

  useEffect(() => {
    if (!ready || !canvas || navigating) return;
    const view={canvas:id,viewport:vp,selected:[...sel],editing,composing:compose,
      width:wrap.current?.parentElement?.clientWidth,height:wrap.current?.parentElement?.clientHeight};
    const restored=restoredView.current;
    if(restored){
      const selection=JSON.stringify([view.selected,selEdge,!!editing,!!compose,back,canvas.title]);
      restored.selection??=selection;
      if(selection!==restored.selection)restoredView.current=undefined;
    }
    if(canvas.project_id&&!restoredView.current)remember(canvas.project_id,{...view,tab:'canvas',label:canvas.title.endsWith(' · 画布')?canvas.title:'画布 · '+canvas.title,back:back??undefined});
    try {sessionStorage.setItem('canvas-view:'+id,JSON.stringify({...view,edge:selEdge}));} catch { /* 仍可同步项目 */ }
  }, [ready, navigating, canvas?.project_id,canvas?.title, vp, sel, selEdge, id,back,editing,compose]);
  useEffect(() => () => { if (canvas?.project_id) flushPosition(canvas.project_id); }, [canvas?.project_id]);
  useEffect(() => {
    if (!ready || navigating || restoredView.current) return;
    const timer = setTimeout(() => { void run(db.patch('canvases', id, { viewport: vp }, { silent: true })); }, 1200);
    return () => clearTimeout(timer);
  }, [ready, navigating, id, vp]);

  const rect = () => wrap.current!.getBoundingClientRect();
  const toWorld = useCallback((cx: number, cy: number) => { const r = rect(); return { x: (cx - r.left - vp.x) / vp.zoom, y: (cy - r.top - vp.y) / vp.zoom }; }, [vp]);
  const fit = useCallback((ids?: string[], grouping=false, apply=setVp) => {
    const ns = ids?.length ? nodes.filter((n) => ids.includes(n.id)) : nodes;
    const el = wrap.current; if (!el || !ns.length) return;
    const r = el.getBoundingClientRect();
    const minX = Math.min(...ns.map((n) => n.x)), minY = Math.min(...ns.map((n) => n.y));
    const maxX = Math.max(...ns.map((n) => n.x + n.w)), maxY = Math.max(...ns.map((n) => n.y + n.h));
    const reversed=!ids?.length&&liveEdges.some(e=>{
      const a=byId.get(e.from_id)!;
      return a.x+a.w>=byId.get(e.to_id)!.x;
    });
    // 恢复选区时给卡下编辑区留出空间，手动「适应全部」会自行收起编辑区。
    const panel=apply===layoutVp?el.parentElement?.querySelector<HTMLElement>('.node-composer'):null;
    const height=r.height-(panel?panel.offsetHeight+(r.width<660?60:8)+12:0);
    const pad = Math.min(reversed?60:r.width < 768 ? 24 : 48, height / 6, r.width / 6);
    const head=grouping||(back&&ids&&ids.length>1)?64:0;
    let W = r.width - pad * 2, H = height - pad * 2-head;
    if(W<=0 || H<=0)return;
    const scale=()=>Math.min(1.15, W / (maxX - minX || 1), H / (maxY - minY || 1));
    let zoom=scale(), offset=0;
    // Keep the full scale when the map sits in unused space.
    const map=el.parentElement?.querySelector('.nav-panel')?.getBoundingClientRect();
    if(map && !ids?.length && map.width>184 && ns.some(n=>
      r.left+r.width/2+(n.x+n.w-(minX+maxX)/2)*zoom>map.left-24 &&
      r.top+height/2+(n.y-(minY+maxY)/2)*zoom<map.bottom+40)){
      const trimX=r.right-map.left, trimY=map.bottom-r.top;
      if(trimX/W<trimY/H && W>trimX)W-=trimX;
      else if(H>trimY){offset=trimY;H-=offset;}
      zoom=scale();
    }
    apply({ zoom, x: pad + (W - (maxX - minX) * zoom) / 2 - minX * zoom, y: offset + head + pad + (H - (maxY - minY) * zoom) / 2 - minY * zoom });
  }, [nodes,back,edges,byId,setVp]);

  useEffect(() => {
    if (ready || !rawNodes || !canvas || (from && !source && !sourceError)) return;
    if (canvas.deleted_at || (from && canvas.project_id !== from)) {
      nav(from ? '/projects/' + from : '/canvas', true);
      return;
    }
    const project=source&&position(source.id,source.resume);
    const saved=project?.canvas===id&&project.viewport?project:session;
    const focus=query.get('focus')?.split(',').filter(key=>byId.has(key));
    if(!focus?.length&&session.edge&&!edges&&!edgeError)return;
    if (focus?.length) {
      setSel(new Set(focus));
      const edit=!!back&&focus.length===1&&isMediaCard(byId.get(focus[0])!);
      setEditing(edit);
      if(!edit)requestAnimationFrame(() => fit(back?focus:wrap.current && wrap.current.clientWidth < 768 ? focus.slice(0,1) : focus));
    } else if (saved.canvas === id && saved.viewport) {
      const selected = saved.selected?.filter(key => byId.has(key)) ?? [];
      setSel(new Set(selected));
      setEditing(selected.length===1?saved.editing:false);
      setCompose(saved.composing);
      if(!selected.length&&!saved.composing&&liveEdges.some(e=>e.id===session.edge))setSelEdge(session.edge!);
      const lostSelection=selected.length!==(saved.selected?.length??0);
      mobileTarget.current = selected.length === 1 ? selected[0] : undefined;
      layoutVp(saved.viewport);
      // 选中某个结果并不等于请求只定位该卡。等编辑区挂载后再按新尺寸适配。
      frameSize.current={width:lostSelection?0:saved.width??0,height:saved.height??0};
    } else if (!session.viewport) {
      if (canvas.viewport) setVp(canvas.viewport);
      else if (wrap.current && wrap.current.clientWidth < 768 && nodes.length > 1) {
        fit([(nodes.find(n => n.data.mode) ?? nodes[0]).id]);
      } else fit();
    }
    if(inPrivateSpace()&&!focus?.length&&source?.resume?.tab==='canvas'&&source.resume.canvas===id&&project?.canvas===id)
      restoredView.current={};
    setReady(true);
  }, [rawNodes, edges, edgeError, canvas, ready, source, sourceError, from]);
  // 等选中态提交后再消费定位参数，避免路由刷新时重放旧会话。
  // 只有私人空间使用内存路由。在浏览器中提前消费同画布的深链接会丢失刷新目标。
  const privateFocus=inPrivateSpace()?query.get('focus'):null;
  useEffect(()=>{
    if(!ready||!query.has('focus'))return;
    nav('/canvas/'+id+(back?'?back='+encodeURIComponent(back):''),true);
    if(privateFocus&&/^[a-f0-9]{16}$/.test(privateFocus)){
      focusOn([privateFocus]);
      if(query.get('review')===privateFocus)void runGen(privateFocus).catch(e=>toast(e.message,'err'));
    }
  },[ready,id,back,privateFocus]);
  useEffect(() => { if (!inSpace() && canvasError && from) nav('/projects/' + from, true); }, [canvasError, from]);

  // 生成中：轮询节点状态
  useEffect(()=>{
    if(!focusIds || !focusIds.every(key=>byId.has(key)))return;
    setSel(new Set(focusIds));
    fit(focusIds);
    focusOn(undefined);
  },[focusIds,byId,fit]);

  // 侧栏 Muse 对话：选中的卡自动进输入盒；点卡名定位；上画布后播放现成的 ripple / wirePulse / spark。
  useEffect(()=>{
    const publish=()=>window.dispatchEvent(new CustomEvent('musepot:selection',{detail:{canvasId:id,ids:[...sel]}}));
    publish();
    window.addEventListener('musepot:read-selection',publish);
    return ()=>window.removeEventListener('musepot:read-selection',publish);
  },[id,sel]);
  useEffect(()=>()=>{window.dispatchEvent(new CustomEvent('musepot:selection',{detail:{canvasId:null,ids:[]}}));},[id]);
  const museFx=useRef<{node:string;from?:string}>();
  useEffect(()=>{
    const locate=(e:Event)=>{const d=(e as CustomEvent<{canvasId:string;nodeId:string}>).detail;if(d.canvasId===id){clearPanels();setEditing(false);focusOn([d.nodeId]);}};
    const applied=(e:Event)=>{const d=(e as CustomEvent<{node:CanvasNode;from?:string}>).detail;if(d.node.canvas_id===id)museFx.current={node:d.node.id,from:d.from};};
    window.addEventListener('musepot:locate',locate);window.addEventListener('musepot:applied',applied);
    return()=>{window.removeEventListener('musepot:locate',locate);window.removeEventListener('musepot:applied',applied);};
  });
  useEffect(()=>{
    const fx=museFx.current;const n=fx&&byId.get(fx.node);
    if(!fx||!n)return;
    museFx.current=undefined;
    focusOn([n.id]);
    requestAnimationFrame(()=>{
      const pt=worldToScreen(n.x+n.w/2,n.y+n.h/2);
      if(pt)fxRef.current?.ripple(pt.x,pt.y,72);
      const src=fx.from?byId.get(fx.from):undefined;
      if(src)pulseWire(src,n,14);
    });
  },[byId]);

  const running = nodes.some((n) => n.data.status === 'running');
  useEffect(() => { if (!running) return; const t = setInterval(() => invalidate(q('canvas_nodes', { canvas_id: id }), q('canvas_edges', { canvas_id: id })), 2000); return () => clearInterval(t); }, [running, id]);

  // MUSEPOT 全局双主题（明亮模式 / 黑暗模式）与事件驱动 ASCII 动效层
  const { skin } = useMusePotTheme();
  const showPerfHud = query.get('perf') === '1';
  const fxRef = useRef<MusePotFxHandle>(null);
  const [revealedIds, setRevealedIds] = useState<Set<string>>(new Set());
  const [videoPlaying, setVideoPlaying] = useState(false);
  const revealTimer = useRef<number>();
  const prevRunningIds = useRef<Set<string>>(new Set());

  useEffect(() => () => {
    window.clearTimeout(revealTimer.current);
  }, []);

  // Track video play/pause globally within canvas to pause FX during playback
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const onPlay = () => setVideoPlaying(true);
    const onPause = () => {
      const playingAny = Array.from(el.querySelectorAll('video')).some(v => !v.paused && !v.ended);
      setVideoPlaying(playingAny);
    };
    el.addEventListener('play', onPlay, true);
    el.addEventListener('pause', onPause, true);
    el.addEventListener('ended', onPause, true);
    return () => {
      el.removeEventListener('play', onPlay, true);
      el.removeEventListener('pause', onPause, true);
      el.removeEventListener('ended', onPause, true);
    };
  }, []);

  const worldToScreen = useCallback((wx: number, wy: number) => {
    const r = wrap.current?.getBoundingClientRect();
    if (!r) return null;
    return { x: r.left + vp.x + wx * vp.zoom, y: r.top + vp.y + wy * vp.zoom };
  }, [vp]);



  function pulseWire(a:Box,b:Box,sparks=0) {
    const screen=(n:Box)=>({x:vp.x+n.x*vp.zoom,y:vp.y+n.y*vp.zoom,w:n.w*vp.zoom,h:n.h*vp.zoom});
    const {segments,x2,y2}=wire(screen(a),screen(b),1);
    fxRef.current?.wirePulse(segments);
    if(sparks)fxRef.current?.spark(x2,y2,sparks);
  }

  const zoomAt = (factor: number, cx?: number, cy?: number) => {
    const r = rect();
    const px = (cx ?? r.left + r.width / 2) - r.left;
    const py = (cy ?? r.top + r.height / 2) - r.top;
    setVp((v) => { const z = Math.min(3, Math.max(Math.min(0.1,v.zoom), v.zoom * factor)); return { zoom: z, x: px - ((px - v.x) / v.zoom) * z, y: py - ((py - v.y) / v.zoom) * z }; });
  };

  function nodeTemplate(type: 'image'|'video'|'text'|'edit', at?: { x: number; y: number }, data: CanvasNode['data'] = {}, title?: string, linkFrom?: string, inputs?:EditSeed['inputs']) {
    const r = rect(); const c = at ?? toWorld(r.left + r.width / 2, r.top + r.height / 2);
    const size = type==='text'?{w:260,h:160}:{w:300,h:230};
    let x = c.x - size.w / 2;
    let y = c.y - size.h / 2;
    if (!at) {
      const sources=inputs?.map(s=>byId.get(s.id)).filter((n):n is CanvasNode=>!!n);
      if(sources?.length){
        x=Math.max(...sources.map(n=>n.x+n.w))+96;
        y=Math.min(...sources.map(n=>n.y));
      }
      for (const other of [...nodes].sort((a, b) => a.y - b.y)) {
        if (other.y >= y + size.h + 24) break;
        if (other.x < x + size.w + 24 && other.x + other.w > x - 24) y = Math.max(y, other.y + other.h + 24);
      }
    }
    const output=linkFrom?media.available.get(linkFrom):undefined;
    const source=linkFrom?byId.get(linkFrom):undefined;
    const defaults=type==='edit'?{editDraft:{prompt:'',duration:'',optimize:true}}:type==='text'?{text:''}:{mode:type==='video'?'t2v':'t2i',prompt:'',params:{
      aspect:output?.aspect||source?.data.params?.aspect||'16:9',
      duration:type==='video'?(output?.seconds??source?.data.params?.duration):undefined
    }};
    return { canvas_id:id,type,x,y,...size,title:title??nextTitle(type,nodes),data:{...defaults,...data} };
  }
  async function addNode(type: 'image'|'video'|'text'|'edit', at?: { x: number; y: number }, data: CanvasNode['data'] = {}, title?: string, linkFrom?: string, inputs?:EditSeed['inputs'], upstream=false) {
    if(!await flushAll())return;
    const node = nodeTemplate(type, at, data, title, upstream?undefined:linkFrom,inputs);
    const n = linkFrom
      ? await api<CanvasNode>('/api/canvas/' + id + '/extend', { body: upstream?{to:linkFrom,node}:{from:linkFrom,node,inputs} })
      : await db.create('canvas_nodes', node);
    if (linkFrom) {
      invalidate('/api/t/canvas_nodes', '/api/t/canvas_edges');
      pushUndo('已新建并连接', async () => {
        if (!await flushAll()) throw new Error('草稿未保存');
        await api('/api/t/canvas_nodes/' + n.id, { method: 'DELETE' });
        invalidate('/api/trash', '/api/t/canvas_nodes', '/api/t/canvas_edges');
        setSel(current => { const next = new Set(current); next.delete(n.id); return next; });
      });
    } else {
      pushUndo('已新建节点', async () => {
        if (!await flushAll()) throw new Error('草稿未保存');
        await api('/api/t/canvas_nodes/' + n.id, { method: 'DELETE' });
        invalidate('/api/trash', '/api/t/canvas_nodes', '/api/t/canvas_edges');
        setSel(current => { const next = new Set(current); next.delete(n.id); return next; });
      });
    }
    if (!at && wrap.current) {
      const height = rect().height;
      setVp(prev => ({ ...prev, x:inputs?.length?rect().width/2-(n.x+n.w/2)*prev.zoom:prev.x, y: height / 2 - (n.y + n.h / 2) * prev.zoom }));
    }
    clearPanels(); setSel(new Set([n.id]));
    const pt = worldToScreen(n.x + n.w / 2, n.y + n.h / 2);
    if (pt) fxRef.current?.ripple(pt.x, pt.y, 72);
    if (linkFrom) {
      const src = byId.get(linkFrom);
      if(src)upstream?pulseWire(n,src,18):pulseWire(src,n,18);
    }
    return n;
  }
  function importMedia(at?: { x: number; y: number }) {
    pendingAdd.current = at ?? null;
    fileIn.current!.click();
  }
  async function uploadMedia(files: FileList | null) {
    const batch=Array.from(files??[]);
    const at=pendingAdd.current??undefined;
    pendingAdd.current=null;
    if(!batch.length || !await flushAll())return;
    // 以一次选取为单位确定网格，面板收起和异步上传不再改变落点。
    const area=rect();
    const origin=nodeTemplate('image',at??toWorld(area.left+area.width/2,area.top+area.height/2));
    const gap=24, w=origin.w, h=Math.max(origin.h,cardMinimum('video').minH);
    const cols=Math.ceil(Math.sqrt(batch.length));
    const rows=Math.ceil(batch.length/cols);
    const x=origin.x-(cols-1)*(w+gap)/2;
    let y=origin.y-(rows-1)*(h+gap)/2;
    const bottom=rows*(h+gap);
    for(const n of [...nodes].sort((a,b)=>a.y-b.y)){
      if(n.y>=y+bottom)break;
      if(n.x<x+cols*(w+gap)&&n.x+n.w>x-gap)y=Math.max(y,n.y+n.h+gap);
    }
    const ids:string[]=[];
    for(const f of batch){
      if(!/^(image|video)\//.test(f.type))continue;
      const type=f.type.startsWith('video')?'video':'image';
      const data=await run(uploadedData(f,type));
      if(!data)continue;
      const center={x:x+(ids.length%cols)*(w+gap)+w/2,y:y+Math.floor(ids.length/cols)*(h+gap)+origin.h/2};
      const node=nodeTemplate(type,center,data,f.name.replace(/\.\w+$/,''));
      const created=await run(db.create('canvas_nodes',{...node,h:Math.max(node.h,cardMinimum(type).minH)}));
      if(created){
        ids.push(created.id);
        const pt=worldToScreen(center.x,center.y);
        if(pt)fxRef.current?.spark(pt.x,pt.y,10);
      }
    }
    if(ids.length){
      clearPanels();
      focusOn(ids);
    }
  }
  async function disconnect(edge: string) {
    const existing = liveEdges.find(e => e.id === edge);
    const a = existing ? byId.get(existing.from_id) : undefined;
    const b = existing ? byId.get(existing.to_id) : undefined;
    const mid = a && b ? worldToScreen((a.x + a.w + b.x) / 2, (a.y + a.h / 2 + b.y + b.h / 2) / 2) : null;
    if (!await db.remove('canvas_edges', edge, '已断开连线')) return;
    if (mid) fxRef.current?.scatter(mid.x, mid.y, 10);
    setSelEdge(current => current === edge ? null : current);
    if(listOpen) closeList();
  }
  async function removeSelected(target?: string) {
    const edge = target ? null : selEdge;
    const items = (target ? [target] : edge ? [] : [...sel]).map(id => ({ id }));
    if (edge) return disconnect(edge);
    if (!items.length || !await flushAll()) return;
    const scatterPts = items.slice(0, 4).map(({ id: nid }) => {
      const box = byId.get(nid);
      return box ? worldToScreen(box.x + box.w / 2, box.y + box.h / 2) : null;
    });
    const path = '/api/canvas/' + id + '/nodes';
    const refresh = () => invalidate('/api/trash', '/api/t/canvas_nodes', '/api/t/canvas_edges', '/api/t/takes', '/api/t/gen_tasks');
    const deleted = await run(api(path, { body: { action: 'delete', items } }));
    refresh();
    if (!deleted) return;
    for (const pt of scatterPts) if (pt) fxRef.current?.scatter(pt.x, pt.y, 10);
    setHoverNode(undefined);
    if (!target || sel.has(target) || selEdge) clearPanels();
    pushUndo(tn('已删除 {n} 项', items.length), async () => {
      try { await api(path, { body: { action: 'restore', items } }); }
      finally { refresh(); }
    });
  }
  async function duplicate(n: CanvasNode) {
    if(!await flushAll() || !await inputsSaved())return;
    const copy=await run(api<CanvasNode>('/api/canvas/'+n.id+'/duplicate',{body:{}}));
    if(copy){
      invalidate('/api/t/canvas_nodes','/api/t/canvas_edges');
      clearPanels(); setSel(new Set([copy.id]));
    }
  }

  function editNode(n: CanvasNode) {
    if(n.data.edit?.id===n.id){setHistory(n.id);return;}
    if(n.data.sourceTaskId&&takes.some(t=>t.id===n.data.sourceTaskId)){
      setWatch(n.data.sourceTaskId);
      return;
    }
    flushSync(() => { setSelEdge(null); setSel(new Set([n.id])); setEditing(true); });
    const panel = wrap.current?.parentElement?.querySelector('.inspector');
    const field = panel?.querySelector('textarea') ?? panel?.querySelector<HTMLInputElement>('.node-name-input');
    if(!matchMedia('(pointer:coarse)').matches)field?.focus({ preventScroll: true });
  }
  function clearPanels() {
    setSelectMode(false); setEditing(undefined); setDrop(undefined); setEdgePoint(undefined);
    setSel(new Set()); setSelEdge(null); setLinkSource(null); setCompose(false);
  }
  function selectEdge(id:string,x:number,y:number) {
    clearPanels();
    setSelEdge(id);
    setEdgePoint(toWorld(x,y));
  }
  function outputLocked(n:CanvasNode) {
    const item=media.available.get(n.id);
    return n.type==='edit'&&(!item||!!item.missing);
  }
  function beginLink(from: string, showList = false, upstream = false) {
    const anchor=byId.get(from);
    if(!anchor)return;
    if(!upstream&&outputLocked(anchor))return toast(t('请先完成剪辑'));
    setInputFirst(upstream);
    if (showList) {
      setDrop(undefined);
      setListSource(from);
      setListOpen(true);
      return;
    }
    clearPanels(); setLinkSource(from); setListOpen(false);
  }
  function canLink(start:string,other:string,upstream:boolean) {
    return !!connectionKind(upstream?other:start,upstream?start:other,liveEdges,byId,media);
  }
  function finishLink(start:string,other:string,upstream:boolean) {
    return upstream?connect(other,start):connect(start,other);
  }
  function hitNode(el:Element|null,side:number) {
    if(el?.closest(side===1?'.port-right':'.port-left'))return;
    return el?.closest<HTMLElement>('[data-node]')?.dataset.node;
  }
  async function connect(from: string, to: string, edge?:CanvasEdge) {
    const kind=connectionKind(from,to,liveEdges,byId,media);
    if (connecting.current || !kind)return;
    connecting.current = true;
    try {
      if(!await flushAll())return;
      if(edge){
        const path='/api/canvas/'+edge.id+'/retarget';
        const refresh=()=>invalidate('/api/t/canvas_edges','/api/t/canvas_nodes');
        const result=await run(api<{undoId:string}>(path,{body:{before:edge.to_id,to,version:edge.updated_at}}));
        refresh();
        if(result){
          clearPanels();
          pushUndo('已改接连线',async()=>{
            if(!await flushAll())throw new Error('请先保存草稿');
            await api(path,{body:{undoId:result.undoId}});
            refresh();
          });
        }
        return;
      }
      const inputs = liveEdges.filter(x => x.to_id === to);
      const target=byId.get(to)!;
      const ord = Math.max(-1, ...inputs.map(x => x.ord)) + 1;
      const ed = await run(db.create('canvas_edges', { canvas_id: id, from_id: from, to_id: to, kind, ord }));
      if(ed){
        invalidate('/api/t/canvas_nodes');
        clearPanels(); closeList();
        pushUndo('已连线', async () => {
          if (!await flushAll()) throw new Error('草稿未保存');
          await api('/api/t/canvas_edges/' + ed.id, { method: 'DELETE' });
          invalidate('/api/trash', '/api/t/canvas_edges', '/api/t/canvas_nodes');
          setSelEdge(current => current === ed.id ? null : current);
        });
        const src = byId.get(from);
        if(src)pulseWire(src,target,20);
        if(isMediaCard(target)||target.type==='edit'){
          setSel(new Set([target.id])); setEditing(true);
        }else setSelEdge(ed.id);
      }
    } finally { connecting.current = false; }
  }

  // 键盘：删除 / 适应 / 缩放 / 全选
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (isEditable(e.target) || document.querySelector('[role=dialog], dialog:modal')) return;
      if(drag?.kind==='link'){
        if(e.key==='Escape')setDrag(null);
        return;
      }
      const mod = e.metaKey || e.ctrlKey;
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); void removeSelected(); }
      else if (e.key === 'f' && !mod) fitAll();
      else if (e.key === '=' || e.key === '+') zoomAt(1.2);
      else if (e.key === '-') zoomAt(1 / 1.2);
      else if (mod && e.key === 'a') { e.preventDefault(); clearPanels(); setSel(new Set(nodes.map((n) => n.id))); }
      else if (e.key === 'Escape') {
        if(selectMode||drag?.kind==='marquee'){setDrag(null);setSelectMode(false);}
        else clearPanels();
      }
    };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }); // 每次渲染刷新闭包

  // 触控板捏合/滚轮
  useEffect(() => {
    const el = wrap.current; if (!el) return;
    const w = (e: WheelEvent) => {
      if ((e.target as HTMLElement).closest('.clip-view')) return;
      e.preventDefault();
      if (pointers.current.size || drop) return;
      lastTap.current = undefined;
      if (e.ctrlKey || e.metaKey) zoomAt(Math.exp(-e.deltaY * 0.01), e.clientX, e.clientY);
      else setVp((v) => ({ ...v, x: v.x - e.deltaX, y: v.y - e.deltaY }));
    };
    el.addEventListener('wheel', w, { passive: false }); return () => el.removeEventListener('wheel', w);
  });

  const projectShots=shots.filter(s=>s.project_id===canvas?.project_id).sort((a,b)=>a.sort-b.sort);
  const groups=projectShots.filter(s=>s.canvas_group?.canvas_id===id);
  const grouped=new Set(groups.flatMap(s=>s.canvas_group!.node_ids));
  const groupOf=new Map<string,Shot>();
  for(const s of groups)for(const key of s.canvas_group!.node_ids)groupOf.set(key,s);
  const expandGroupIds=(ids:Iterable<string>)=>{
    const out=new Set<string>();
    for(const key of ids){
      const g=groupOf.get(key);
      if(g){
        for(const m of g.canvas_group!.node_ids)if(byId.has(m))out.add(m);
      } else if(byId.has(key)){
        out.add(key);
      }
    }
    return out;
  };

  // ---------- 指针 ----------
  // 在节点和端口拦截事件之前登记触点，第二指接管正在进行的拖动。
  const onCanvasDown = (e: React.PointerEvent) => {
    const target=e.target as Element;
    // 切换卡片会在浏览器触发 blur 前卸载改名框。
    const active=document.activeElement;
    if(active instanceof HTMLInputElement&&active.matches('.node-heading input'))active.blur();
    if(e.button===2&&e.pointerType==='mouse'&&!isEditable(target)&&!target.closest('video,dialog:modal')){
      e.stopPropagation();
      e.preventDefault();
      lastTap.current=undefined;
      wrap.current!.setPointerCapture(e.pointerId);
      setDrag({kind:'pan',right:true,sx:e.clientX,sy:e.clientY,vx:liveVp.current.x,vy:liveVp.current.y,
        target:target.closest<HTMLElement>('[data-node]')?.dataset.node,
        edge:target.closest<SVGGElement>('[data-edge]')?.dataset.edge});
      return;
    }
    const control = target.closest('.clip-controls, dialog.clip-view:modal, a, button:not(.port):not([data-video-toggle]):not(.shot-tag-handle), textarea, input');
    if (control || e.button !== 0 || pointers.current.size) lastTap.current = undefined;
    if (e.pointerType !== 'touch' || control) return;
    if (pointers.current.size >= 2) { e.stopPropagation(); return; }
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    wrap.current!.setPointerCapture(e.pointerId);
    if (pointers.current.size !== 2) return;
    e.stopPropagation();
    setLocal({});
    const [a, b] = [...pointers.current.values()];
    const c = toWorld((a.x + b.x) / 2, (a.y + b.y) / 2);
    setDrag({ kind: 'pinch', d0: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), z0: vp.zoom, wx: c.x, wy: c.y });
  };
  const isBlank = (el: Element | null) => el === wrap.current || el?.matches('.canvas-layer, .canvas-layer > svg');
  const onBgDown = (e: React.PointerEvent) => {
    if (e.button !== 0 || !isBlank(e.target as Element)) return;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    if (!linkSource && (e.pointerType==='mouse'||e.shiftKey || selectMode)) { const w = toWorld(e.clientX, e.clientY); setDrag({ kind: 'marquee', x0: w.x, y0: w.y, x1: w.x, y1: w.y, add: e.shiftKey }); }
    else setDrag({ kind: 'pan', sx: e.clientX, sy: e.clientY, vx: liveVp.current.x, vy: liveVp.current.y });
  };
  const onGroupDown = (e: React.PointerEvent, g: Shot) => {
    if (e.button !== 0 || linkSource || selectMode) return;
    e.stopPropagation();
    wrap.current!.setPointerCapture(e.pointerId);
    const members = g.canvas_group!.node_ids.filter(key => byId.has(key));
    if (!members.length) return;
    setCompose(false); setSelectMode(false); setEditing(false); setSelEdge(null); closeList();
    const next = (e.shiftKey || e.metaKey) ? expandGroupIds([...sel, ...members]) : new Set(members);
    setSel(next);
    setDrag({
      kind: 'move',
      group: g.id,
      sx: e.clientX,
      sy: e.clientY,
      moved: false,
      start: Object.fromEntries([...next].map(k => { const x = byId.get(k)!; return [k, { x: x.x, y: x.y, w: x.w, h: x.h }]; })),
    });
  };
  const onNodeDown = (e: React.PointerEvent, n: CanvasNode) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    wrap.current!.setPointerCapture(e.pointerId);
    if (linkSource) {
      if(!hitNode(e.target as Element,inputFirst?-1:1))return;
      setDrag({ kind: 'pan', target: n.id, sx: e.clientX, sy: e.clientY, vx: liveVp.current.x, vy: liveVp.current.y });
      return;
    }
    // 工具条避开第一次按下的位置，防止第二击误入连接。
    setCompose(false); setSelectMode(false);
    if(!sel.has(n.id)||e.shiftKey||e.metaKey)setEditing(false);
    let s = sel;
    if (e.shiftKey || e.metaKey) { s = new Set(sel); s.has(n.id) ? s.delete(n.id) : s.add(n.id); }
    else if (!sel.has(n.id)) s = new Set([n.id]);
    const moveSet = expandGroupIds(s);
    const videoToggle = (e.target as Element).closest<HTMLElement>('[data-video-toggle]') ?? undefined;
    setSel(s); setSelEdge(null);
    setDrag({ kind: 'move', id: n.id, group: groupOf.get(n.id)?.id, sx: e.clientX, sy: e.clientY, moved: false, videoToggle, start: Object.fromEntries(nodes.filter((x) => moveSet.has(x.id)).map((x) => [x.id, { x: x.x, y: x.y, w: x.w, h: x.h }])) });
  };
  const onMove = (e: React.PointerEvent) => {
    if (e.pointerType === 'touch') {
      if (!pointers.current.has(e.pointerId)) return;
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    if (!drag) return;
    if (drag.kind === 'pinch') {
      const [a, b] = [...pointers.current.values()]; if (!a || !b) return;
      const r = rect(); const z = Math.min(3, Math.max(Math.min(0.1,drag.z0), drag.z0 * Math.hypot(a.x - b.x, a.y - b.y) / drag.d0));
      const cx = (a.x + b.x) / 2 - r.left, cy = (a.y + b.y) / 2 - r.top;
      setVp({ zoom: z, x: cx - drag.wx * z, y: cy - drag.wy * z });
    } else if (drag.kind === 'pan') {
      if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 5) return;
      drag.moved = true;
      setVp({ zoom: vp.zoom, x: drag.vx + e.clientX - drag.sx, y: drag.vy + e.clientY - drag.sy });
    }
    else if (drag.kind === 'move') {
      const dx = (e.clientX - drag.sx) / vp.zoom, dy = (e.clientY - drag.sy) / vp.zoom;
      if (!drag.moved && Math.hypot(dx, dy) * vp.zoom < 5) return;
      if (!drag.moved && drag.group) {
        setEditing(false);
        setSel(new Set(Object.keys(drag.start)));
      }
      drag.moved = true;
      setLocal(Object.fromEntries(Object.entries(drag.start).map(([k, b]) => [k, { ...b, x: Math.round(b.x + dx), y: Math.round(b.y + dy) }])));
    } else if (drag.kind === 'resize') {
      const dx = (e.clientX - drag.sx) / vp.zoom, dy = (e.clientY - drag.sy) / vp.zoom;
      const { minW, minH } = cardMinimum(byId.get(drag.id)!.type);
      setLocal({ [drag.id]: { ...drag.start, w: Math.max(minW, Math.round(drag.start.w + dx)), h: Math.max(minH, Math.round(drag.start.h + dy)) } });
    } else if (drag.kind === 'link') {
      const key = hitNode(document.elementFromPoint(e.clientX, e.clientY),drag.side);
      const target = key && canLink(drag.from,key,drag.side===-1) ? byId.get(key) : undefined;
      setDrag({ ...drag, ...toWorld(e.clientX,e.clientY), hover: target?.id });
    }
    else if (drag.kind === 'marquee') { const w = toWorld(e.clientX, e.clientY); setDrag({ ...drag, x1: w.x, y1: w.y }); }
  };
  const onUp = async (e: React.PointerEvent) => {
    if (e.pointerType === 'touch' && !pointers.current.delete(e.pointerId)) return;
    const d = drag;
    const prev = lastTap.current;
    lastTap.current = undefined;
    if (d?.kind === 'pinch' || (d?.kind === 'move' && d.moved) || d?.kind === 'resize') {
      mobileTarget.current = [...sel][0];
      if(sel.size===1&&floating)setEditing(false);
    }
    if (e.type === 'pointercancel' || e.type === 'lostpointercapture') {
      pointers.current.clear();
      setLocal({});
      setDrag(null);
      return;
    }
    const [remaining] = pointers.current.values();
    if (d?.kind === 'pinch' && remaining) {
      setDrag({ kind: 'pan', moved: true, sx: remaining.x, sy: remaining.y, vx: liveVp.current.x, vy: liveVp.current.y });
      return;
    }
    // 最后一次移动可能被并入松开事件，平移以松开位置收尾。
    if (d?.kind === 'pan' && d.moved) setVp(v => ({ ...v, x: d.vx + e.clientX - d.sx, y: d.vy + e.clientY - d.sy }));
    setDrag(null);
    if (!d) return;
    if(d.kind==='pan'&&d.right){
      if(d.moved||Math.hypot(e.clientX-d.sx,e.clientY-d.sy)>=5)return;
      if(d.edge)return selectEdge(d.edge,e.clientX,e.clientY);
      const n=d.target&&byId.get(d.target);
      if(n)showMenu(e,nodeMenu(n));
      else bgMenu(e);
      return;
    }
    // 指针捕获会把双击目标改为画布，按两次实际按下的对象配对。
    const blankClick=d.kind==='marquee'&&!d.add&&!selectMode&&!marquee(d);
    if (blankClick || ((d.kind === 'pan' || d.kind === 'move') && !d.moved && Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 5)) {
      if (linkSource && d.kind === 'pan' && d.target) { await finishLink(linkSource, d.target,inputFirst); return; }
      if (d.kind === 'pan' && d.edge) return selectEdge(d.edge,e.clientX,e.clientY);
      if (d.kind === 'move' && !d.id && d.group) return;
      const key = d.kind === 'move' ? d.id : undefined;
      if(key && sel.size>1 && !e.shiftKey && !e.metaKey)setSel(new Set([key]));
      if (d.kind === 'move' && d.videoToggle && !e.shiftKey && !e.metaKey) {
        d.videoToggle.dataset.handledTap = String(Date.now());
        d.videoToggle.dispatchEvent(new CustomEvent('canvas-video-tap', { bubbles: true }));
        return;
      }
      if(key&&!e.shiftKey&&!e.metaKey)setEditing(true);
      if (!key) { clearPanels(); dismissHints(); }
      const hit = document.elementFromPoint(e.clientX, e.clientY);
      if (linkSource || e.shiftKey || e.metaKey || (key ? hit?.closest<HTMLElement>('[data-node]')?.dataset.node !== key : !isBlank(hit))) return;
      if (prev && prev.id === key && e.timeStamp - prev.time <= 400 && Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < 14) {
        if (key) editNode(byId.get(key)!);
        else bgMenu(e);
      } else lastTap.current = { id: key, time: e.timeStamp, x: e.clientX, y: e.clientY };
      return;
    }
    if ((d.kind === 'move' && d.moved) || d.kind === 'resize') {
      if (d.kind === 'move') {
        if (d.videoToggle) d.videoToggle.dataset.dragSuppressed = String(Date.now());
        const items = Object.entries(local).map(([key, { x, y }]) => {
          const start = d.start[key];
          return { id: key, before: { x: start.x, y: start.y }, after: { x, y } };
        });
        if (items.length) {
          const moved = await run(api<CanvasNode[]>('/api/canvas/' + id + '/nodes', { body: { action: 'move', items } }));
          if (moved) {
            const saved = new Map(moved.map(n => [n.id, n]));
            mutateCache<CanvasNode>('/api/t/canvas_nodes', rows => rows.map(n => saved.get(n.id) ?? n));
          }
        }
      } else if (local[d.id]) {
        const { w, h } = local[d.id];
        await run(db.patch('canvas_nodes', d.id, { w, h }, { silent: true, base:d.original }));
      }
      invalidate('/api/t/canvas_nodes');
      setLocal(current => current === local ? {} : current);
    } else if (d.kind === 'link') {
      const hit = document.elementFromPoint(e.clientX, e.clientY);
      const to = hitNode(hit,d.side);
      const distance = Math.hypot(e.clientX - d.sx, e.clientY - d.sy);
      if(d.edge){
        if(distance<5)selectEdge(d.edge.id,e.clientX,e.clientY);
        else if(to)await connect(d.from,to,d.edge);
        return;
      }
      if (to && to !== d.from) await finishLink(d.from,to,d.side===-1);
      else if (distance < 5) beginLink(d.from,false,d.side===-1);
      else if (distance >= 56 && isBlank(hit)) {
        clearPanels();
        setDrop({ from: d.from, side:d.side, ...toWorld(e.clientX, e.clientY), left: Math.min(e.clientX, rect().right - 188), top: Math.min(e.clientY, rect().bottom - 332) });
      }
    } else if (d.kind === 'marquee') {
      const box = marquee(d);
      setSelectMode(false);
      if (!box) { if(!d.add){clearPanels();dismissHints();} return; }
      setSelEdge(null);
      setEditing(false);
      setSel(box.selection);
    }
  };

  const [history,setHistory]=useState<string>();
  const [libraryPick,setLibraryPick]=useState<{type?:'image'|'video';nodeId?:string;at?:{x:number;y:number}}|null>(null);
  async function attachLibraryMedia(asset:Asset,file:FileRow,mediaType:'image'|'video'){
    const target=libraryPick;
    setLibraryPick(null);
    if(!await flushAll())return;
    const knownPoster=mediaType==='video'?media.files.get(file.id)?.poster:undefined;
    const data=libraryMediaData(file,mediaType,knownPoster);
    const existing=target?.nodeId?byId.get(target.nodeId):undefined;
    if(existing&&cardType(existing)===mediaType&&!existing.data.file&&!media.available.get(existing.id)){
      const refs=[...(existing.data.refs??[]),...data.refs!];
      const ok=await run(db.patch('canvas_nodes',existing.id,{data:{...existing.data,...data,refs}}));
      if(ok){
        invalidate('/api/t/canvas_nodes');
        const pt=worldToScreen(existing.x+existing.w/2,existing.y+existing.h/2);
        if(pt)fxRef.current?.spark(pt.x,pt.y,10);
      }
      return;
    }
    const title=asset.title.trim()||file.name.replace(/\.\w+$/,'')||undefined;
    await addNode(mediaType,target?.at,data,title);
  }
  useEdits(nodes,id,openEdit);
  async function openEdit({inputs,prompt='',seconds,template}:EditSeed,at?:{x:number;y:number}){
    if(!await inputsSaved()||!await flushAll())return;
    const editDraft={prompt,template,duration:String(seconds??''),optimize:true};
    const made=await run(addNode('edit',at,{editDraft},undefined,inputs[0]?.id,inputs));
    if(made)setEditing(true);
  }
  const addTools=(at?:{x:number;y:number})=>[
    ...(['text','image','video','edit'] as const).map(type=>({
      label:t('{type}节点', { type: t(NODE_TYPES[type].label) }),icon:NODE_TYPES[type].icon,fn:()=>addNode(type,at)
    })),
    ...(nodes.some(n=>n.data.edit)?[{label:'剪辑记录',icon:'timer',fn:()=>setHistory('')}]:[]),
    {label:'从素材库加入',icon:'library',fn:()=>setLibraryPick({at})},
    {label:'批量导入',icon:'share',fn:()=>importMedia(at)}
  ];
  const bgMenu = (e: React.MouseEvent | { clientX: number; clientY: number }) => {
    const at = toWorld(e.clientX, e.clientY);
    const items: MenuItem[] = [
      ...addTools(at),
      'sep', { label: '适应全部 (F)', icon: 'fit', fn: fitAll },
    ];
    showMenu(e as React.MouseEvent, items);
  };
  const tasks=useMemo(()=>{
    const latest=new Map<string,Take>(),active=new Map<string,Take>(),results=new Map<string,Take>();
    for(const t of takes)if(t.node_id){
      latest.set(t.node_id,t);
      if(t.status==='running')active.set(t.node_id,t);
      if(t.status==='done')results.set(t.id,t);
    }
    return {latest,active,results};
  },[takes]);
  const activeTask=(id:string)=>tasks.active.has(id)||byId.get(id)?.data.status==='running';
  const failedTask=(id:string)=>{
    const task=tasks.latest.get(id);
    return task?.status==='failed'?task:undefined;
  };
  const nodeMenu = (n: CanvasNode): MenuItem[] => [
    ...(media.available.has(n.id)?[{label:'新建剪辑节点',icon:'cut',fn:()=>openEdit({inputs:(sel.has(n.id)?[...sel]:[n.id]).filter(key=>
      byId.get(key)?.type==='text'&&!byId.get(key)?.data.edit||media.available.has(key)).map(id=>({id}))})}]:[]),
    ...(isMediaCard(n) && !n.data.sourceTaskId && !activeTask(n.id) && !generationUnavailable(n.data.mode, status?.generation) ? [{ label: '生成', icon: 'play', fn: () => runGen(n.id) }] : []),
    { label: '复制节点', icon: 'copy', fn: () => duplicate(n) },
    { label: '删除', icon: 'trash', danger: true, fn: () => removeSelected(n.id) },
  ];

  const single = sel.size === 1 ? byId.get([...sel][0]) : undefined;
  const outputTake=single?.data.sourceTaskId?takes.find(t=>t.id===single.data.sourceTaskId&&t.status==='done'):undefined;
  const preview = drag?.kind === 'link' ? drag : drop;
  const origin = preview?.from ?? linkSource;
  const upstream=preview?preview.side===-1:inputFirst;
  const linked = new Set(origin ? liveEdges.filter(e => (upstream?e.to_id:e.from_id) === origin).map(e => upstream?e.from_id:e.to_id) : []);
  const trace=!origin&&!selEdge&&!drag?(hoverNode??single?.id):undefined;
  const neighbors=new Set<string>();
  if(trace)for(const e of liveEdges){
    if(e.from_id===trace)neighbors.add(e.to_id);
    if(e.to_id===trace)neighbors.add(e.from_id);
  }
  const localEdges=listOpen&&single?liveEdges.filter(e=>e.from_id===single.id||e.to_id===single.id):[];
  const filterEdges=localEdges.length>0&&localEdges.length<liveEdges.length;
  function marquee(d:Extract<Drag,{kind:'marquee'}>) {
    const x=Math.min(d.x0,d.x1), y=Math.min(d.y0,d.y1);
    const width=Math.abs(d.x1-d.x0), height=Math.abs(d.y1-d.y0);
    if(Math.hypot(width,height)*vp.zoom<5)return;
    const selection=new Set(d.add?sel:[]);
    for(const n of nodes)if(n.x<x+width && n.x+n.w>x && n.y<y+height && n.y+n.h>y)selection.add(n.id);
    return {x,y,width,height,selection};
  }
  const boxSelection=drag?.kind==='marquee'?marquee(drag):undefined;
  function selectionClass(id: string) {
    if(boxSelection)return boxSelection.selection.has(id)?' sel':'';
    if (!origin && (edgeSel?.from_id===id || edgeSel?.to_id===id)) return ' edge-end';
    if (!origin) return (sel.has(id)?' sel':'')+(neighbors.has(id)?' neighbor':'');
    if (origin === id) return ' sel';
    if(drop||!canLink(origin,id,upstream))return '';
    return drag?.kind==='link'&&drag.hover===id?' link-hover':' link-target';
  }
  const targets = listOpen ? nodes.filter(n => !linkSource ||
    (canLink(linkSource,n.id,inputFirst)&&n.title.toLowerCase().includes(targetQuery.trim().toLowerCase()))) : [];
  function closeList() { setListSource(null); setListOpen(false); setTargetQuery(''); setAllEdges(false); }
  const composing = !linkSource && !sel.size && !selEdge && compose;
  const floating=single&&single.data.edit?.id!==single.id&&(editing??true);
  const moving=drag?.kind==='link'||drag?.kind==='marquee'||drag?.kind==='pinch'||drag?.kind==='resize'||(drag?.kind==='move'&&drag.moved);
  const edgeSel = selEdge ? liveEdges.find((x) => x.id === selEdge) : undefined;
  const edgeStart=edgeSel&&byId.get(edgeSel.from_id),edgeEnd=edgeSel&&byId.get(edgeSel.to_id);
  const edgeCurve=edgeStart&&edgeEnd&&wire(edgeStart,edgeEnd,vp.zoom);
  const panelAnchor=single?{x:single.x+single.w/2,y:single.y+single.h}:edgeCurve&&{x:edgeCurve.mx,y:edgeCurve.my};
  const anchor = edgeSel && edgePoint && {x:vp.x+edgePoint.x*vp.zoom,y:vp.y+edgePoint.y*vp.zoom};
  // 浮条放在箭头另一侧，窄屏多条线共用端点时仍能拖动选中的线。
  function edgeMenuTop(y:number,target:CanvasNode,height:number){
    const tip=vp.y+(target.y+target.h/2)*vp.zoom;
    const above=y-66,below=y+20;
    if(above>=6&&(tip>=y||below+52>height))
      return tip<y&&tip>above-14?Math.max(6,tip-66):above;
    return Math.min(height-52,tip>=y&&tip<below+60?tip+20:below);
  }
  useLayoutEffect(() => {
    const frame=wrap.current?.parentElement;
    if(!ready||!frame)return;
    const resize=()=>{
      const width=frame.clientWidth,height=frame.clientHeight;
      if(!width||!height)return;
      const previous=frameSize.current;
      frameSize.current={width,height};
      if(!previous||(width===previous.width&&height===previous.height))return;
      if(drag||navigating||document.documentElement.classList.contains('keyboard'))return;
      // 只调整当前显示，后续主动平移、缩放或更换选区仍走正常保存路径。
      restoredView.current??={};
      fit(undefined,false,layoutVp);
    };
    resize();
    const observer=new ResizeObserver(resize);
    observer.observe(frame);
    return ()=>observer.disconnect();
  },[ready,drag,navigating,fit,layoutVp]);

  function frameComposer(single:CanvasNode) {
      const area=rect();
      const bottom=area.width<660?60:8;
      const height=Math.max(40,area.height-Math.min(single.type==='text'?204:304,area.height*.56)-28-bottom);
      const grouped=single.origin_key?.startsWith('shot:')||shots.some(s=>s.canvas_group?.node_ids.includes(single.id));
      const zoom=grouped?Math.max(.1,Math.min(vp.zoom,(area.width-46)/single.w,(height-84)/single.h)):vp.zoom;
      const w=single.w*zoom,h=single.h*zoom;
      const x=w>area.width-46?(area.width-w)/2:Math.min(area.width-23-w,Math.max(23,single.x*zoom+vp.x));
      const y=h>height?10+(height-h)/2:Math.min(height+10-h,Math.max(grouped?88:28,single.y*zoom+vp.y));
      layoutVp({zoom,x:x-single.x*zoom,y:y-single.y*zoom});
  }
  useEffect(() => {
    if (!ready) return;
    if (!single || !floating) { mobileTarget.current = undefined; return; }
    if (drag || mobileTarget.current === single.id) return;
    mobileTarget.current = single.id;
    frameComposer(single);
  }, [ready, single?.id, floating, drag]);
  async function leaveCanvas(to: string) {
    if (await inputsSaved() && await flushAll()) nav(to);
  }
  const tools = [
    { label: selectMode ? '退出框选' : '框选', icon: 'select', fn: () => {clearPanels();setSelectMode(!selectMode);} },
  ];
  if (canvas?.project_id) tools.unshift({ label: '项目分镜', icon: 'folder', fn: () => leaveCanvas(returnLabel==='返回分镜'?returnTo:'/projects/' + canvas.project_id + '/script?mode=shots') });
  const showDelete = !selEdge && !origin && !drag && !listOpen && vp.zoom >= .1;
  const [choosing,chooseProject]=useState(false);
  const {data:projects=[]}=useQuery<Project[]>(choosing?q('projects'):null);
  const [renaming,renameGroup]=useState<Shot>();
  function shotLabel(s:Shot){return tParts(number(projectShots.findIndex(row=>row.id===s.id)));}
  async function changeGroup(shot?:Shot,project_id=canvas?.project_id){
    if(!project_id){chooseProject(true);return;}
    if(!await inputsSaved()||!await flushAll())return;
    const body=shot?{shot:shot.id}:{project_id,node_ids:[...sel]};
    const result=await run(api<Shot>('/api/canvas/'+id+(shot?'/ungroup':'/group'),{body}));
    if(!result)return;
    chooseProject(false);
    invalidate('/api/t/shots','/api/t/canvases','/api/t/canvas_nodes','/api/canvas/');
    if(!shot&&nodes.some(n=>sel.has(n.id)&&n.y*vp.zoom+vp.y<90))fit([...sel],true);
  }
  function groupFrame(s:Shot){
    const members=s.canvas_group!.node_ids.flatMap(key=>byId.get(key)??[]);
    if(!members.length)return null;
    const left=Math.min(...members.map(n=>n.x))*vp.zoom+vp.x-12;
    const top=Math.min(...members.map(n=>n.y))*vp.zoom+vp.y-44;
    const width=Math.max(...members.map(n=>n.x+n.w))*vp.zoom+vp.x-left+12;
    const height=Math.max(...members.map(n=>n.y+n.h))*vp.zoom+vp.y-top+12;
    const name=s.title||shotLabel(s);
    const draggingGroup=drag?.kind==='move'&&drag.moved&&drag.group===s.id;
    return <div key={s.id} data-shot-group={s.id} className={'shot-frame'+(members.some(n=>sel.has(n.id))?' active':'')+(draggingGroup?' dragging':'')}
      style={{left,top,width,height}} onPointerDown={e=>onGroupDown(e,s)}>
      {vp.zoom>=.1&&!linkSource&&<div className="shot-tag">
        <button className="ellipsis shot-tag-handle" title={name} onPointerDown={e=>onGroupDown(e,s)} onClick={e=>{
          if(e.detail===0){clearPanels();setEditing(false);setSel(new Set(members.map(n=>n.id)));}
        }}>{name}</button>
        <span onPointerDown={e=>e.stopPropagation()}><MoreButton label={t('{name} 组操作', { name: tParts(name) })} items={()=>[
          {label:'查看分镜',icon:'back',fn:()=>leaveCanvas(shotUrl(s))},
          {label:'分镜改名',icon:'edit',fn:()=>renameGroup(s)},
          {label:'解除编组',icon:'unlink',fn:()=>changeGroup(s)}
        ]}/></span>
      </div>}
    </div>;
  }
  function groupDelete() {
    const area = wrap.current;
    if (!showDelete || sel.size < 2 || !area) return null;
    let right = -Infinity, top = Infinity;
    for (const id of sel) {
      const n = byId.get(id);
      if (!n) return null;
      const x = n.x * vp.zoom + vp.x, y = n.y * vp.zoom + vp.y;
      if (x >= area.clientWidth || y >= area.clientHeight || x + n.w * vp.zoom <= 0 || y + n.h * vp.zoom <= 0) continue;
      right = Math.max(right, x + n.w * vp.zoom);
      top = Math.min(top, y);
    }
    if (!Number.isFinite(right)) return null;
    const x=Math.max(0, Math.min(area.clientWidth, right) - 44), y=Math.max(0, top - 44);
    return <>{![...sel].some(key=>grouped.has(key))&&
      <button className="shot-group-action" style={{left:Math.max(0,x-104),top:x<104?y+44:y}}
        onPointerDown={e=>e.stopPropagation()} onClick={()=>void changeGroup()}><Icon name="select" size={16}/>{t('编为分镜')}</button>}
      <button className="node-delete" aria-label={t('删除所选')} title={tn('删除所选 {n} 个节点', sel.size)}
      style={{left:x,top:y}}
      onPointerDown={e => e.stopPropagation()} onClick={() => void removeSelected()}>
      <Icon name="trash" size={17} /><span>{sel.size}</span>
    </button></>;
  }
  function nodeDelete(n: CanvasNode) {
    const hovered = hoverNode === n.id && !sel.has(n.id);
    if (!showDelete || (!hovered && single?.id !== n.id)) return null;
    const top = n.y * vp.zoom + vp.y;
    const left = n.x * vp.zoom + vp.x;
    const width = Math.min(n.w * vp.zoom, (wrap.current?.clientWidth ?? Infinity) - left);
    // 顶边没有空位就保留菜单删除，不能把悬停按钮挪到用户即将点击的卡面上。
    if (top < 44 || width < 44 || left + width < 44) return null;
    return <div className="node-delete-row" style={{
      width, transform: `scale(${1 / vp.zoom})`
    }}>
      <button className="node-delete" aria-label={t('删除节点')} title={t('删除节点')} style={{right:0,top:0}}
        onPointerDown={e => e.stopPropagation()} onClick={() => void removeSelected(n.id)}>
        <Icon name="trash" size={17} />
      </button>
    </div>;
  }
  function fitAll() {
    setEditing(false);
    fit();
  }
  const linkFrom = preview ? byId.get(preview.from) : undefined;
  const dropTypes:('text'|'image'|'video')[]=!drop||!linkFrom?[]:upstream?
    (linkFrom.type==='edit'?['text','image','video']:cardType(linkFrom)==='image'?['text','image']:['text','image','video']):
    (media.available.get(drop.from)?.type==='video'||(!media.available.has(drop.from)&&cardType(linkFrom)==='video')?['video']:['image','video']);
  const runningIdList = nodes.filter(n => activeTask(n.id)).map(n => n.id);
  const runningKey = runningIdList.join(',');
  const anyCooking = runningIdList.length > 0;
  const anyFailed = nodes.some(n => !!failedTask(n.id) || n.data.status === 'failed');

  useEffect(() => {
    const curr = new Set(runningIdList);
    const prev = prevRunningIds.current;
    // Newly started tasks -> emit wire pulse along incoming edges + ripple on target
    const r = wrap.current?.getBoundingClientRect();
    for (const nid of curr) {
      if (!prev.has(nid)) {
        const dst = byId.get(nid);
        if (dst && r) {
          const p2 = worldToScreen(dst.x + dst.w / 2, dst.y + dst.h / 2);
          if (p2) fxRef.current?.ripple(p2.x, p2.y, 82);
          for (const ed of liveEdges) {
            if (ed.to_id === nid) {
              const src = byId.get(ed.from_id);
              if(src)pulseWire(src,dst);
            }
          }
        }
      }
    }
    // Completed tasks -> trigger fresh-take 1-bit reveal curtain & steam celebration
    const finished: string[] = [];
    for (const oldId of prev) {
      if (!curr.has(oldId)) finished.push(oldId);
    }
    if (finished.length && !anyFailed) {
      setRevealedIds(new Set(finished));
      window.clearTimeout(revealTimer.current);
      revealTimer.current = window.setTimeout(() => setRevealedIds(new Set()), 760);
    }
    prevRunningIds.current = curr;
  }, [runningKey, anyFailed]);

  return (
    <div className="canvas-frame" data-musepot={skin}>
      <div className={'canvas-wrap' + (linkSource ? ' connecting' : '') + (selectMode ? ' selecting' : '') + (drag?.kind==='pan'&&drag.right?' panning':'')} ref={wrap}
      onContextMenuCapture={e=>{
        if(e.button===2&&!isEditable(e.target)&&!(e.target as Element).closest('video,dialog:modal')){
          e.preventDefault();e.stopPropagation();
        }
      }}
      onPointerDownCapture={onCanvasDown} onPointerDown={onBgDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp}
      onLostPointerCapture={(e) => { if (pointers.current.has(e.pointerId)) void onUp(e); }}
      onDragOver={(e) => { if (e.dataTransfer.types.includes('Files')||e.dataTransfer.types.includes(MUSE_DROP)) e.preventDefault(); }}
      onDrop={(e) => {
        const cand=e.dataTransfer.getData(MUSE_DROP);
        if(cand){
          e.preventDefault();
          const at=toWorld(e.clientX,e.clientY);
          window.dispatchEvent(new CustomEvent('musepot:drop-candidate',{detail:{...JSON.parse(cand),canvasId:id,x:Math.round(at.x-130),y:Math.round(at.y-80)}}));
          return;
        }
        if (e.dataTransfer.files?.length) { e.preventDefault(); pendingAdd.current = toWorld(e.clientX, e.clientY); void uploadMedia(e.dataTransfer.files); } }}
      onContextMenu={(e) => { if (isBlank(e.target as Element)) bgMenu(e); }}>
        <MusePotDotGrid variant="canvas" skin={skin} vp={vp} busy={!!drag || videoPlaying} eventTargetRef={wrap} />
        <MusePotFxOverlay ref={fxRef} skin={skin} busy={!!drag || videoPlaying} showPerfHud={showPerfHud} />
        {groups.map(groupFrame)}
        <div className={'canvas-layer' + (vp.zoom < 0.7 ? ' overview' : '')} style={{ transform: `translate(${vp.x}px, ${vp.y}px) scale(${vp.zoom})` }}>
          <svg style={{ position: 'absolute', left: 0, top: 0, overflow: 'visible', width: 1, height: 1 }}>
            <defs>{['plain', 'active'].map(state =>
              <marker key={state} id={'arrow-' + state} markerUnits="userSpaceOnUse" markerWidth={11 / vp.zoom} markerHeight={11 / vp.zoom} viewBox="0 0 10 10" refX="10" refY="5" orient="auto">
                <path fill={state === 'active' ? 'var(--accent)' : 'var(--fg3)'} d="M0 0 L10 5 L0 10 Z" />
              </marker>)}</defs>
            {(edgeSel?[...liveEdges.filter(e=>e!==edgeSel),edgeSel]:liveEdges).map((ed) => { const a = byId.get(ed.from_id)!, b = byId.get(ed.to_id)!; const curve=wire(a,b,vp.zoom);
              const p=wirePath(curve);
              const inputs=cardInputs.get(b.id)??[];
              const position=inputs.findIndex(r=>r.sourceId===a.id);
              const {mx,my}=curve;
              const related=trace===a.id||trace===b.id;
              const active=selEdge===ed.id||origin===(upstream?b.id:a.id)||(trace?related:sel.has(a.id)||sel.has(b.id));
              const moving=drag?.kind==='link'&&drag.edge?.id===ed.id;
              return <g key={ed.id} data-edge={ed.id} className={'edge-group'+(moving?' moving':related?' related':neighbors.size?' muted-edge':'')}
                onContextMenu={e=>{e.preventDefault();selectEdge(ed.id,e.clientX,e.clientY);}}
                onPointerDown={e=>{
                  if(e.button!==0)return;
                  e.stopPropagation();
                  wrap.current!.setPointerCapture(e.pointerId);
                  if((e.target as Element).closest('.edge-tip')){
                    setDrag({kind:'link',side:1,from:a.id,edge:ed,sx:e.clientX,sy:e.clientY,...toWorld(e.clientX,e.clientY)});
                    return;
                  }
                  setDrag({kind:'pan',edge:ed.id,sx:e.clientX,sy:e.clientY,vx:liveVp.current.x,vy:liveVp.current.y});
                }}>
                <path d={p} className="edge-hit" strokeWidth={(matchMedia('(pointer: coarse)').matches ? 44 : 24) / vp.zoom} /><path d={p} markerEnd={active ? 'url(#arrow-active)' : 'url(#arrow-plain)'} className={`edge ${ed.kind}${active ? ' sel' : ''}`} />
                {b.data.origin==='muse'
                  ?<g className="muse-edge-pot" transform={`translate(${mx-5/vp.zoom} ${my-21/vp.zoom}) scale(${1/vp.zoom})`}><MusePotMarkSvg height={14}/></g>
                  :<text x={mx} y={my - 6} fill="var(--fg2)" fontSize={Math.min(24, 13 / vp.zoom)} textAnchor="middle">{t('参考')}{inputs.length>1&&position>=0?` ${position+1}`:''}</text>}
                {!origin&&(!selEdge||selEdge===ed.id)&&<circle className={'edge-tip'+(selEdge===ed.id?' selected':'')}
                  cx={curve.x2-7/vp.zoom} cy={curve.y2} r={8/vp.zoom} strokeWidth={12/vp.zoom}>
                  <title>{t('拖动改接')}</title>
                </circle>}
                {!drag&&!origin&&!selEdge&&<foreignObject className="edge-shortcut"
                  transform={`translate(${mx} ${my}) scale(${1/vp.zoom})`} x={-17} y={7} width={34} height={42}>
                  <button title={t('断开连线')} aria-label={t('断开 {name}', { name: tParts(a.title)+' → '+tParts(b.title) })}
                    onPointerDown={e=>e.stopPropagation()} onClick={()=>disconnect(ed.id)}><Icon name="unlink" size={17}/></button>
                </foreignObject>}
              </g>; })}
            {linkFrom && preview && <path d={previewPath(linkFrom,preview,drag?.kind==='link'&&drag.hover?byId.get(drag.hover):undefined,vp.zoom)} markerEnd="url(#arrow-active)" className="edge sel" strokeDasharray="5 5" />}
          </svg>
          {cards.map(card=>{
            const box=byId.get(card.id)!;
            const n={...box,data:card.data};
            const shot=n.origin_key?.startsWith('shot:')?shots.find(s=>s.id===n.origin_key!.slice(5)):undefined;
            const shotLabel=sources?.[n.id]?.title?.split(' · ')[0]??'原镜';
            const output=media.available.get(n.id);
            const ownResult=output?.take&&tasks.results.get(output.take)?.node_id===n.id;
            if(vp.zoom<.1)return (
              <div key={n.id} data-node={n.id} className={'node'+selectionClass(n.id)}
                style={{left:n.x,top:n.y,width:n.w,height:n.h}}>
                <button className="map-pin" title={tParts(n.title)} aria-label={t('聚焦 {name}', { name: tParts(n.title) })}
                  style={{transform:`scale(${1/vp.zoom})`}}
                  onPointerDown={e=>e.stopPropagation()}
                  onClick={()=>{clearPanels();setEditing(false);setSel(new Set([n.id]));fit([n.id]);}}>
                  <Icon name={NODE_TYPES[cardType(n)].icon} size={19}/>
                </button>
              </div>
            );
            return (
            <div key={n.id} data-node={n.id} role="group" aria-label={tParts(n.title)} className={'node' + selectionClass(n.id)} style={{ left: n.x, top: n.y, width: n.w, height: n.h }}
              onMouseDown={e => { if (!(e.target as Element).closest('button, input, textarea, a, .clip-view')) e.preventDefault(); }}
              onPointerEnter={e=>{if(e.pointerType==='mouse')setHoverNode(n.id);}}
              onPointerLeave={()=>setHoverNode(undefined)}
              onPointerDown={(e) => onNodeDown(e, n)} onContextMenu={(e) => { e.stopPropagation(); if(!isEditable(e.target))showMenu(e, nodeMenu(n)); }}>
              {nodeDelete(n)}
              <NodeCaption node={box} zoom={vp.zoom}/>
              <div className="nh">{shot&&<button className="node-shot" aria-label={t('返回分镜 {shot}', { shot: tParts(shotLabel) })} title={t('返回分镜 {shot}', { shot: tParts(shotLabel) })}
                onPointerDown={e=>e.stopPropagation()}
                onClick={()=>leaveCanvas(shotUrl(shot))}>
                <Icon name="back" size={19}/>
              </button>}
              {pendingSource(n, sources?.[n.id]) ? <span style={{ color: 'var(--amber)' }}>{t('源稿有更新')}</span>:
                outdated.has(n.id)?<span style={{color:'var(--amber)'}}>{t('上游已更新')}</span>:
                linked.has(n.id) && <span className="muted">{t('已连接')}</span>}</div>
              {n.type==='edit'&&n.data.edit&&<button className="cut-status" onPointerDown={e=>e.stopPropagation()} onClick={()=>setHistory(n.id)}>{editStatus(n.data.edit)}</button>}
              {(n.type==='edit'&&!output)||n.data.edit?.id===n.id?<EditCard node={n} open={()=>editNode(n)} count={liveEdges.filter(e=>e.to_id===n.id).length}/>:n.type==='text'?<TextBody n={n}/>:n.type==='whitebox'?<NodeBody n={n} onRun={()=>runGen(n.id)}/>:
                output?.missing&&!activeTask(n.id)&&!spaceJobs.has(n.id)?<div className="generation-frame empty"><span className="muted">{t('附件缺失')}</span></div>:
                output?.type==='video'&&!ownResult&&!activeTask(n.id)&&!spaceJobs.has(n.id)&&!failedTask(n.id)&&(!output.take||!n.origin_key?.startsWith('shot:'))?
                <CanvasVideo key={output.file} selected={single?.id===n.id} id={output.file} poster={output.poster} title={tParts(n.title)} prompt={n.type==='edit'?[n.data.edit,...n.data.editHistory??[]].find(e=>e?.file===output.file)?.prompt:displayPrompt(n.data.prompt??'',cardInputs.get(n.id)??[])} requested={output.seconds??n.data.requestedDuration} videos={videos}/>:
                <GenerationFrame key={output?.file} jobId={spaceJobs.get(n.id)} node={box} media={output} onPlay={videos.playing} skin={skin}
                  refUrl={(() => {
                    const refs = cardInputs.get(n.id) ?? [];
                    const refFile = refs.find(rf => rf.poster || (rf.media === 'image' && rf.file));
                    const fid = refFile?.poster ?? (refFile?.media === 'image' ? refFile.file : undefined) ?? (output?.type === 'video' ? output.poster : output?.file);
                    return fid ? fileUrl(fid) : undefined;
                  })()}
                  busy={!!drag}
                  revealed={revealedIds.has(n.id)}
                  stage={tasks.active.get(n.id)?.stage} running={activeTask(n.id)} failed={!!failedTask(n.id)||n.data.status==='failed'}
                  edit={()=>{clearPanels();setSel(new Set([n.id]));setEditing(true);}}
                  onPickLibrary={()=>{clearPanels();setSel(new Set([n.id]));setLibraryPick({type:cardType(n)==='video'?'video':'image',nodeId:n.id});}}
                  onUploaded={()=>{const pt=worldToScreen(box.x+box.w/2,box.y+box.h/2);if(pt)fxRef.current?.spark(pt.x,pt.y,10);}}
                  retry={()=>runGen(n.id,undefined,failedTask(n.id))} watch={()=>setWatch(output?.take)}/>}
              {([-1,1] as const).map(side=>{
                if(side===-1&&(n.type==='text'||media.fixed.has(n.id)||n.type==='whitebox'))return null;
                const locked=side===1&&outputLocked(n);
                const label=t(side===1?'输出 · 连接下游':'输入 · 连接上游');
                return <button key={side} className={'port port-'+(side===1?'right':'left')} disabled={locked}
                  title={locked?t('请先完成剪辑'):label} aria-label={label} style={{transform:`scale(${1/vp.zoom})`}}
                  onClick={e=>{
                    if(e.detail!==0)return;
                    if(!linkSource)beginLink(n.id,false,side===-1);
                    else if((side===1)===inputFirst)void finishLink(linkSource,n.id,inputFirst);
                  }}
                  onPointerDown={e=>{
                    if(e.button!==0||linkSource)return;
                    e.stopPropagation();
                    wrap.current!.setPointerCapture(e.pointerId);
                    setDrag({kind:'link',side,from:n.id,sx:e.clientX,sy:e.clientY,...toWorld(e.clientX,e.clientY)});
                  }}/>;})}
              <div className="resize" onPointerDown={(e) => { e.stopPropagation(); wrap.current!.setPointerCapture(e.pointerId); setDrag({ kind: 'resize', id: n.id, sx: e.clientX, sy: e.clientY, original:{w:card.w,h:card.h}, start: { x: n.x, y: n.y, w: n.w, h: n.h } }); }} />
            </div>
          );})}
          {boxSelection&&<div className="marquee" style={{
            position:'absolute',pointerEvents:'none',zIndex:5,
            left:boxSelection.x,top:boxSelection.y,width:boxSelection.width,height:boxSelection.height,
            background:'color-mix(in srgb, var(--ps-select, var(--accent)) 12%, transparent)',border:(1.5/vp.zoom)+'px solid var(--ps-select, var(--accent))'
          }}/>}
        </div>
        {groupDelete()}
        {edgeSel && anchor && !drag && wrap.current && anchor.x>=0 && anchor.y>=0 &&
          anchor.x<=wrap.current.clientWidth && anchor.y<=wrap.current.clientHeight &&
          <div className="edge-actions" role="group" aria-label={t('连线操作')}
            style={{left:`clamp(84px, ${anchor.x}px, 100% - 84px)`,
              top:edgeMenuTop(anchor.y,byId.get(edgeSel.to_id)!,wrap.current.clientHeight)}}>
          <button className="btn danger" aria-label={t('断开连线')} onClick={()=>disconnect(edgeSel.id)}><Icon name="unlink" size={17}/>{t('断开')}</button>
          <button className="btn" aria-label={t('管理连线')} onClick={()=>setEdgePoint(undefined)}>{t('管理')}</button>
        </div>}
      </div>

      <button className="icon-btn canvas-add" aria-label={t('添加节点')} title={t('添加节点')} onClick={e=>{
        const r=e.currentTarget.getBoundingClientRect();
        showMenu({clientX:r.left,clientY:r.top-6,above:true},[
          ...addTools(),'sep',
          {label:'快速生成',icon:'ai',fn:()=>{clearPanels();setCompose(true);}}
        ]);
      }}><Icon name="plus" size={21}/></button>

      <div className="canvas-tools">
        <button className="icon-btn" onClick={()=>leaveCanvas(returnTo)} aria-label={t(returnLabel)} ><Icon name="back" size={18} /></button>
        <MusePotHeaderBrand cooking={anyCooking} />
        <CanvasTitle c={canvas} />
        {canvas?.project_id&&<DirectionPicker key={canvas.project_id} pid={canvas.project_id} text="" badge/>}
        <CaptureButton />
        {!linkSource && <button className="btn canvas-action" data-agent-action="links" data-reason={nodes.length<2?'need_two_nodes':''} aria-label={t('管理连线')} disabled={nodes.length < 2} onClick={() => setListOpen(true)}><Icon name="list" size={18} /><span className="desk-only">{t('管理连线')}</span></button>}
        <div className="canvas-buttons">
          {tools.map(tool => <button key={tool.icon} className={'icon-btn' + (tool.icon==='select'?' select-tool':'') + (tool.icon === 'select' && selectMode ? ' on' : '')}
            aria-label={t(tool.label)} onClick={tool.fn}><Icon name={tool.icon} size={21} /></button>)}
        </div>
        <div className="canvas-more">
          {selectMode?<button className="icon-btn on" aria-label={t('退出框选')} onClick={()=>setSelectMode(false)}><Icon name="select"/></button>
            :<MoreButton label={t('更多工具')} items={() => tools} />}
        </div>
      </div>
      {history!==undefined&&<EditHistory nodes={nodes} selected={history} close={()=>setHistory(undefined)}
        locate={key=>{setHistory(undefined);clearPanels();setEditing(false);focusOn([key]);}}/>}
      {drop && <dialog className="drop-menu" aria-label={t('新建并连接')} ref={el => { if (el && !el.open) el.showModal(); }}
        style={{ left: `clamp(8px, ${drop.left}px, 100vw - 188px)`, top: `clamp(8px, ${drop.top}px, 100dvh - 332px)` }} onCancel={() => setDrop(undefined)}
        onPointerDown={e => e.stopPropagation()} onClick={e => { if (e.target === e.currentTarget) setDrop(undefined); }}>
        <div className="menu">
          <strong>{t(upstream?'新建上游':'新建并连接')}</strong>
          {dropTypes.map(type =>
            <button key={type} onClick={() => { setDrop(undefined); void run(addNode(type, drop, {}, undefined, drop.from,undefined,upstream)); }}>
              <Icon name={NODE_TYPES[type].icon} size={17} />{t(NODE_TYPES[type].label)}
            </button>)}
          {!upstream&&(media.available.has(drop.from)||byId.get(drop.from)?.type==='text'&&!byId.get(drop.from)?.data.edit)&&
            <button onClick={()=>openEdit({inputs:[{id:drop.from}]},drop)}><Icon name="cut"/>{t('剪辑')}</button>}
          <hr /><button onClick={() => beginLink(drop.from,true,upstream)}>{t('连接已有节点')}</button>
        </div>
      </dialog>}
      <div className="canvas-strip">
        <div className="canvas-context">
          {single && outputTake && !origin ?
            <div className="link-guide">
              <CanvasAction label={t('查看结果')} icon="fit" onClick={()=>setWatch(single.data.sourceTaskId)}/>
              {!floating&&<CanvasAction label={t('再创作')} icon="edit" onClick={()=>setEditing(true)}/>}
              <CanvasAction label={t('连接')} icon="link" onClick={()=>beginLink(single.id)}/>
            </div>
          : single && !origin ? <div className="link-guide node-actions">
            {!floating && <CanvasAction label={t(isMediaCard(single)?'参数':'编辑')} icon="edit" onClick={()=>editNode(single)}/>}
            <CanvasAction label={t('连接')} icon="link" onClick={()=>beginLink(single.id,false,outputLocked(single))}/>
            <CanvasAction cls="pick-target" label={t(outputLocked(single)?'选来源':'选目标')} icon="select" onClick={()=>beginLink(single.id,true,outputLocked(single))}/>
          </div> : edgeSel ? <div className="link-guide">
            <span className="ellipsis">{tParts(byId.get(edgeSel.from_id)?.title ?? '')}</span>→<span className="ellipsis">{tParts(byId.get(edgeSel.to_id)?.title ?? '')}</span>
          </div> : linkSource ? <div className="link-guide">
            <span className="ellipsis desk-only">{t(inputFirst?'点选来源':'点选目标')} · {tParts(byId.get(linkSource)?.title ?? '')}</span>
            <button className="btn line" onClick={() => setListOpen(true)}>{t(inputFirst?'选来源':'选目标')}</button>
            <button className="btn" aria-label={t('取消连接')} onClick={() => setLinkSource(null)}>{t('取消')}</button>
          </div> : sel.size>1 ? <span>{t('已选')} · {sel.size}</span> : null}
        </div>
        <CanvasNavigator stage={wrap} nodes={nodes} byId={byId} edges={liveEdges} selected={sel} vp={vp}
          move={setVp} dragging={setNavigating} zoom={zoomAt} fit={fitAll}/>
      </div>
      {listOpen && <Sheet open onClose={closeList}>
        <div className="stack connections" onPointerDown={e => e.stopPropagation()}>
          <div className="between"><strong>{t(linkSource ? inputFirst?'选择来源':'选择目标' : '画布连线')}</strong>
            <button className="btn" onClick={closeList}>{t('关闭')}</button></div>
          {!linkSource&&filterEdges&&<div className="seg">
            <button className={!allEdges?'on ellipsis':'ellipsis'} aria-pressed={!allEdges} onClick={()=>setAllEdges(false)}>{tParts(single?.title??'')} · {localEdges.length}</button>
            <button className={allEdges?'on':''} aria-label={t('全部连线')} aria-pressed={allEdges} onClick={()=>setAllEdges(true)}>{t('全部')} · {liveEdges.length}</button>
          </div>}
          {!linkSource && (filterEdges&&!allEdges?localEdges:liveEdges).map(edge => {
            const from=tParts(byId.get(edge.from_id)?.title??''),to=tParts(byId.get(edge.to_id)?.title??'');
            const label = from + ' → ' + to;
            return <div key={edge.id} className="row">
              <button className="btn line grow" aria-label={t('管理 {name}', { name: label })} title={label} onClick={() => {
                clearPanels(); closeList(); setSelEdge(edge.id);
              }}>
                <span className="ellipsis grow">{from}</span>→<span className="ellipsis grow">{to}</span>
                <span className="muted">{t('参考')}</span>
              </button>
              <button className="icon-btn" title={t('断开连线')} aria-label={t('断开 {name}', { name: label })} onClick={()=>disconnect(edge.id)}><Icon name="unlink" size={18}/></button>
            </div>;
          })}
          <div className="muted">{linkSource ? inputFirst?'→ '+tParts(byId.get(linkSource)?.title??''):tParts(byId.get(linkSource)?.title??'') + ' →' : t('新建连线')}</div>
          {linkSource && <input type="search" className="input" placeholder={t(inputFirst?'搜索来源节点':'搜索目标节点')} aria-label={t(inputFirst?'搜索来源节点':'搜索目标节点')}
            value={targetQuery} onChange={e => setTargetQuery(e.target.value)} />}
          {!targets.length && <span className="muted">{t('没有匹配的节点')}</span>}
          {targets.map(n =>
            <button key={n.id} className="btn line" aria-label={linkSource&&!inputFirst ? t('连接到 {name}', { name: tParts(n.title) }) : t('从 {name} 连接', { name: tParts(n.title) })}
              onClick={() => linkSource ? finishLink(linkSource,n.id,inputFirst) : beginLink(n.id)}>
              <span className="ellipsis grow">{tParts(n.title)}</span>{t(linkSource ? inputFirst?'作为来源':'连接到此处' : '连接 →')}</button>)}
        </div>
      </Sheet>}
      {composing && <div className="quick-gen">
        <label className="generation-choice">
          <select aria-label={t('生成类型')} value={quickMode} onChange={e => { setQuickMode(e.target.value); }}>
            <option value="t2i">{t('图片')}</option><option value="t2v">{t('视频')}</option>
          </select>
          <Icon name="down" size={14}/>
        </label>
        <GenerationChoice label={t('画幅')} options={aspects} value={quickAspect} onChange={setQuickAspect}/>
        {quickMode === 't2v' && <VideoDuration label={t('目标时长（秒）')} value={quickDuration} onChange={seconds=>{
          setQuickDuration(seconds);
        }}/>}
        <textarea className="plain" rows={2} aria-label={t('快速提示词')} placeholder={t('描述你想要的画面…')} value={prompt} onChange={e => setPrompt(e.target.value)} />
        <button className="btn primary" disabled={!prompt.trim()} onClick={()=>{
          const video=quickMode==='t2v';
          const spec:Spec={prompt,video,seconds:video?quickDuration??undefined:undefined,aspect:quickAspect,refs:[],frame:0,label:canvas?.title||t('创作'),mode:'独立'};
          const error=issue(spec);
          if(error)return toast(error,'err');
          setReview({spec});
        }}><Icon name="ai" size={18}/>{t('生成')}</button>
        <button className="icon-btn" aria-label={t('收起创作栏')} onClick={() => setCompose(false)}><Icon name="down" size={18} /></button>
      </div>}

      <input ref={fileIn} type="file" accept="image/*,video/*" multiple hidden onChange={(e) => { void uploadMedia(e.target.files); e.target.value = ''; }} />

      {(floating || (edgeSel && !edgePoint)) && (
        <div className={'inspector '+(edgeSel?'edge-panel':single?.type==='text'?'node-composer text-composer':'node-composer')}
          style={panelAnchor?{
            visibility:moving?'hidden':undefined,
            left:'clamp(var(--panel-left), '+(vp.x+panelAnchor.x*vp.zoom)+'px - var(--panel-w)/2, 100% - var(--panel-w) - 8px)',
            top:'clamp(4px, '+(vp.y+panelAnchor.y*vp.zoom+12)+'px, 100% - var(--panel-h) - var(--panel-bottom))'
          }:undefined}
          onPointerDown={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
          {single?.type==='edit'?<EditComposer key={single.id} node={single} edges={liveEdges} byId={byId} media={media} connect={connect}
            history={()=>setHistory(single.id)} focus={focusOn} close={()=>setEditing(false)}
            heading={children=><TextHeading n={single} title={single.title} menu={()=>nodeMenu(single)}>{children}</TextHeading>}/>:
          single?.type==='text'?<TextComposer key={single.id} node={single} projectId={canvas?.project_id||undefined} close={()=>setEditing(false)}
            create={async text=>{if(!await addNode('text',undefined,{text}))throw Error('草稿未保存');}}
            heading={modes=><TextHeading n={savedNodes?.find(n=>n.id===single.id)??single} title={single.title}
              menu={()=>nodeMenu(single)} source={sources?.[single.id]}>{modes}</TextHeading>}/>:
          single && <MediaComposer base={outputTake} branch={async data=>{
            if(!outputTake||!await flushAll())return;
            const suggested=outputTake.shot_id||byOrigin(outputTake.node_id);
            const created=await run(addNode(isVideoMode(data.mode)?'video':'image',undefined,{...data,suggestedShot:suggested},remixTitle(outputTake.spec.label)));
            if(!created)return;
            await runGen(created.id);
            return created.id;
          }} connect={connect} key={single.id} n={single} media={media} source={sources?.[single.id]} canvas={canvas} edges={liveEdges} byId={byId} genStatus={status?.generation} failed={failedTask(single.id)} onRun={(task,failed,checkId) => runGen(single.id, task, failed, checkId)} onResult={focusOn} onClose={() => setSel(new Set())} onDuplicate={() => duplicate(single)} onDelete={() => removeSelected()} />}
          {edgeSel && <EdgeInspector e={edgeSel} edges={liveEdges} byId={byId} onClose={() => setSelEdge(null)} onDelete={() => removeSelected()} />}
        </div>
      )}
      {renaming&&<ShotRename shot={renaming} label={shotLabel(renaming)} close={()=>renameGroup(undefined)}/>}
      {libraryPick&&<LibraryMediaPicker type={libraryPick.type} close={()=>setLibraryPick(null)} pick={(a,f,m)=>void attachLibraryMedia(a,f,m)}/>}
      {choosing&&<Dialog title={t('选择所属项目')} close={()=>chooseProject(false)}>
        <section>{projects.map(p=><button key={p.id} className="list-item" onClick={()=>void changeGroup(undefined,p.id)}>{p.title}</button>)}
          {!projects.length&&<button className="btn" onClick={()=>leaveCanvas('/projects')}>{t('前往创建项目')}</button>}
        </section>
      </Dialog>}
      {review && <Review pendingJob={review.pendingJob} retryOf={review.retryOf} input={review.spec} node={review.nid} close={()=>setReview(undefined)}
        quick={review.nid ? undefined : video=>nodeTemplate(video?'video':'image')}
        done={task=>{
          if (!review.nid && task.node_id) {
            clearPanels();
            setPrompt(''); setQuickDuration(null);
            focusOn([task.node_id]);
          }
          setSelectMode(false);
          setEditing(false);
        }}/>}
      {result && <Versions onPlay={videos.playing} items={result.node_id&&media.available.get(result.node_id)?.take===result.id?
        takes.filter(t=>t.node_id===result.node_id&&t.status==='done'&&t.file&&(!t.output_id||byId.has(t.output_id))):[result]} target={target} canvas close={()=>setWatch(undefined)}
        onRemix={item=>{
          setWatch(undefined);
          if(outputTake?.id===item.id){setEditing(true);return;}
          void run(addNode(item.spec.video?'video':'image',undefined,remixData(item,item.shot_id||byOrigin(item.node_id)),remixTitle(item.spec.label)));
        }}/>}
    </div>
  );

  async function runGen(nid:string, retry?:GenTask, failed?:Take, checkId?:string) {
    if(activeTask(nid) || !await inputsSaved() || !await flushAll())return;
    if(failed&&!failed.options)return setReview({nid,spec:failed.spec,retryOf:failed.id});
    const input=retry?.input??await run(api<GenInput>('/api/gen/preview/'+nid));
    if(!input)return;
    const node=await api<CanvasNode>('/api/t/canvas_nodes/'+nid);
    const refs=input.references.map(r=>r.ref??{
      name:r.name,use:'参考',text:r.text??undefined,file:byId.get(r.node_id)?.data.file
    });
    const shot=shots.find(s=>s.id===byOrigin(nid));
    const spec:Spec={prompt:input.prompt,video:isVideoMode(input.mode),seconds:input.params.duration,aspect:input.params.aspect||'16:9',
      refs,userPrompt:input.userPrompt,whitebox:input.whitebox,
      frame:takes.find(t=>t.id===node.data.remixOf)?.spec.frame ?? (shot?takes.find(t=>t.shot_id===shot.id)?.spec.frame:undefined) ?? media.files.get(refs.find(r=>r.file)?.file||'')?.frame ??
        [0,1,2,4,3,5][Math.max(0,(shot?.sort||1)-1)%6]??0,
      label:node.title,mode:MODE_LABEL[input.mode]};
    const error=issue(spec);
    if(error)return toast(error,'err');
    // A check must stay bound to the clicked task even if recovery just finished.
    setReview({nid,spec,pendingJob:checkId??input.pending});
  }
}
