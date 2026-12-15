import { t, tn, tParts } from '../i18n';
import '../composer.css';
import '../musepot.css';
import type { WireCurve } from '../MusePotEngine';
import {
  MusePotDotGrid,
  MusePotFxOverlay,
  MusePotHeaderBrand,
  MusePotMarkSvg,
  MusePotProgress,
  useMusePotTheme,
  type MusePotFxHandle,
  type MusePotSkin,
} from '../MusePot';
import { CaptureButton } from './QuickCapture';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { pendingSource, SourceReview } from '../SourceReview';
import { LongSwitch } from '../LongVideo';
import { longFor } from '../../shared/longVideo';
import { GenerationChoice } from '../ui';
import { VideoDuration } from '../DurationInput';
import { remember, position, flushPosition } from '../resume';
import { useDraft, flushAll } from '../drafts';
import { api, inputsSaved, trackInput, db, fileUrl, invalidate, mutateCache, q, run, uploadFile, useQuery } from '../api';
import { nav, useRoute } from '../router';
import { AutoText, Icon, MoreButton, Select, Sheet, showMenu, timeAgo, type MenuItem } from '../ui';
import { CanvasVideo, CardDownload, ClipPlayer, useCanvasVideos } from '../CanvasVideo';
import { useLocal } from '../ui';
import { Dialog, Review, ShotRename, Versions, useTakes, shotUrl } from '../Takes';
import { aspects, number, generationAspect, issue, type Spec } from '../../shared/studio';
import { isMediaCard, canvasInputs, canvasMedia, connectionKind, remapMentions, type Media, type MediaIndex } from '../../shared/canvasInputs';
import { ReferenceRail, useInputOrder, UploadReference, ReferencePicker, ShotImport, moveInput } from '../CanvasInputs';
import { DownloadButton } from '../DownloadButton';
import { MUSE_DROP } from '../Muse';
import { openAi } from '../ai';
import { NodeComposer, TextComposer } from '../NodeComposer';
import { dismissHints, pushUndo, toast } from '../ui-store';
import { EXT, GEN_MODES } from '../../shared/labels';
import type { Canvas, CanvasEdge, CanvasNode, GenInput, GenTask, Project, ResumePoint, Shot, SourceFields, Take, FileRow, Viewport, WhiteboxPoint } from '../../shared/model';

// ================= 画布列表 =================
export function CanvasList() {
  const { data: canvases } = useQuery<Canvas[]>(q('canvases'));
  const { data: projects } = useQuery<Project[]>(q('projects'));
  const [creating, setCreating] = useState(false);
  const [title, setTitle] = useState(''); const [pid, setPid] = useState('');
  const list = [...(canvases ?? [])].sort((a, b) => b.updated_at - a.updated_at);
  return (
    <div className="page">
      <div className="between"><h1 className="h1">{t('画布')}</h1><div className="row page-actions"><CaptureButton /><button className="btn primary" onClick={() => setCreating(true)}><Icon name="plus" size={18} />{t('新画布')}</button></div></div>
      <div className="list" style={{ marginTop: 16 }}>
        {list.map((c) => { const p = projects?.find((x) => x.id === c.project_id); return (
          <div key={c.id} className="list-item" onContextMenu={(e) => showMenu(e, [{ label: '删除画布', icon: 'trash', danger: true, fn: () => db.remove('canvases', c.id) }])}>
            <button className="list-open" aria-label={tParts(c.title)} onClick={() => nav(`/canvas/${c.id}`)}><Icon name="canvas" /><div className="grow"><div className="ellipsis">{tParts(c.title)}</div><div className="muted">{p ? t('项目：{name}', { name: p.title }) + ' · ' : ''}{timeAgo(c.updated_at)}</div></div>
            </button>
            <MoreButton items={() => [{ label: '删除画布', icon: 'trash', danger: true, fn: () => db.remove('canvases', c.id) }]} />
          </div>); })}
      </div>
      {canvases && !canvases.length && <div className="empty">{t('还没有画布')}</div>}
      <Sheet open={creating} onClose={() => setCreating(false)}>
        <div className="h2" style={{ marginBottom: 12 }}>{t('新画布')}</div>
        <div className="stack">
          <div><label className="label">{t('名称')}</label><input className="input" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t('未命名画布')} /></div>
          <div><label className="label">{t('关联项目（可空）')}</label><Select value={pid} options={[['', '不关联'], ...(projects ?? []).map((p) => [p.id, p.title] as [string, string])]} onChange={setPid} /></div>
          <button className="btn primary" onClick={async () => { const c = await db.create('canvases', { title: title.trim() || t('未命名画布'), project_id: pid || null }); setCreating(false); nav(`/canvas/${c.id}`); }}>{t('创建')}</button>
        </div>
      </Sheet>
    </div>
  );
}

// ================= 画布编辑器 =================
type Box = { x: number; y: number; w: number; h: number };
type Drag =
  | { kind: 'pan'; right?: boolean; moved?: boolean; target?: string; edge?: string; sx: number; sy: number; vx: number; vy: number }
  | { kind: 'move'; id: string; sx: number; sy: number; start: Record<string, Box>; moved: boolean; videoToggle?: HTMLElement }
  | { kind: 'resize'; id: string; sx: number; sy: number; start: Box }
  | { kind: 'link'; side: number; edge?: CanvasEdge; from: string; hover?: string; sx: number; sy: number; x: number; y: number }
  | { kind: 'marquee'; x0: number; y0: number; x1: number; y1: number; add: boolean }
  | { kind: 'pinch'; d0: number; z0: number; wx: number; wy: number };

const NODE_TYPES = {
  text: { label: '文本', icon: 'text' },
  image: { label: '图片', icon: 'image' },
  video: { label: '视频', icon: 'video' },
  whitebox: { label: '白模', icon: 'box' },
};
const MODE_LABEL = Object.fromEntries(GEN_MODES.map(([k, l]) => [k, l]));
function cardType(n:CanvasNode) {
  if(!isMediaCard(n))return n.type === 'text'?'text':'whitebox';
  return isVideoMode(n.data.mode)||(!n.data.mode&&n.type==='video')?'video':'image';
}
function nextTitle(type:'text'|'image'|'video',nodes:Iterable<CanvasNode>){
  const prefix=t(NODE_TYPES[type].label);
  const names=new Set(Array.from(nodes,n=>n.title));
  let index=1;
  while(names.has(prefix+' '+index))index++;
  return prefix+' '+index;
}
function remixData(t:Take,suggestedShot?:string):CanvasNode['data'] {
  const spec=t.spec;
  return {remixOf:t.id,suggestedShot,refs:spec.refs.map(({slot,sourceId,...r})=>r),
    params:{aspect:spec.aspect,duration:spec.seconds},
    mode:GEN_MODES.find(([,label])=>label===spec.mode)?.[0]??(spec.video?'t2v':'t2i'),
    prompt:spec.userPrompt??spec.prompt};
}
const remixTitle=(title:string)=>title.replace(/( · (再创作|Remix))+$/,'')+' · '+t('再创作');

const isVideoMode = (mode?: string) => mode==='first_last'||GEN_MODES.some(([key, , type]) => key === mode && type === 'video');
const canReview = (status?: string) => status === 'webhook' || status === 'muse' || status === 'disconnected';
const generationUnavailable = (mode?: string, status?: string) => mode !== 'whitebox_points' && !canReview(status);
const isEditable = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));

export function CanvasPage({ id }: { id: string }) {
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
      return legacy?{viewport:JSON.parse(legacy)}:{};
    }catch{return {};}
  });
  const [vp, setVpState] = useState<Viewport>(session.viewport??{x:40,y:80,zoom:1});
  // 拖动起点读取最新视口：上一次平移的最后一步可能尚未渲染。
  const liveVp = useRef(vp);
  const setVp = useCallback((next: Viewport | ((v: Viewport) => Viewport)) => {
    liveVp.current = typeof next === 'function' ? next(liveVp.current) : next;
    setVpState(liveVp.current);
  }, []);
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
  const [pointSource, setLinkSource] = useState<string | null>(null);
  const [listSource, setListSource] = useState<string | null>(null);
  const linkSource = listSource ?? pointSource;
  const [listOpen, setListOpen] = useState(false);
  const [hoverNode,setHoverNode]=useState<string>();
  const [allEdges,setAllEdges]=useState(false);
  const [targetQuery, setTargetQuery] = useState('');
  const connecting = useRef(false);
  const [quickMode, setQuickMode] = useLocal('mode:'+id,'t2i');
  const [quickLong,setQuickLong]=useState(true);
  const [quickAspect,setQuickAspect]=useState(aspects[0]);
  const [quickDuration, setQuickDuration] = useLocal<number|null>('duration:'+id,null);
  const [prompt, setPrompt] = useLocal('draft:'+id,'');
  const [review, setReview] = useState<{ nid?: string; spec: Spec; retryOf?:string; longVideo?:boolean }>();
  const [selectMode, setSelectMode] = useState(false);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const fileIn = useRef<HTMLInputElement>(null);
  const pendingAdd = useRef<{ x: number; y: number } | null>(null);
  const [ready, setReady] = useState(false);
  const [focusIds,focusOn]=useState<string[]>();
  const mobileTarget = useRef<string>();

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
  const cardInputs=useMemo(()=>new Map(cards.map(n=>[n.id,n.data.refs??[]])),[cards]);

  useEffect(() => {
    if (!ready || !canvas) return;
    const view={canvas:id,viewport:vp,selected:[...sel],editing,composing:compose,
      width:wrap.current?.parentElement?.clientWidth,height:wrap.current?.parentElement?.clientHeight};
    if(canvas.project_id)remember(canvas.project_id,{...view,tab:'canvas',label:canvas.title.endsWith(' · 画布')?canvas.title:'画布 · '+canvas.title,back:back??undefined});
    try {sessionStorage.setItem('canvas-view:'+id,JSON.stringify({...view,edge:selEdge}));} catch { /* 仍可同步项目 */ }
  }, [ready, canvas?.project_id,canvas?.title, vp, sel, selEdge, id,back,editing,compose]);
  useEffect(() => () => { if (canvas?.project_id) flushPosition(canvas.project_id); }, [canvas?.project_id]);
  useEffect(() => {
    if (!ready) return;
    const timer = setTimeout(() => { void run(db.patch('canvases', id, { viewport: vp }, { silent: true })); }, 1200);
    return () => clearTimeout(timer);
  }, [ready, id, vp]);

  const rect = () => wrap.current!.getBoundingClientRect();
  const toWorld = useCallback((cx: number, cy: number) => { const r = rect(); return { x: (cx - r.left - vp.x) / vp.zoom, y: (cy - r.top - vp.y) / vp.zoom }; }, [vp]);
  const fit = useCallback((ids?: string[], grouping=false) => {
    const ns = ids?.length ? nodes.filter((n) => ids.includes(n.id)) : nodes;
    const el = wrap.current; if (!el || !ns.length) return;
    const r = el.getBoundingClientRect();
    const minX = Math.min(...ns.map((n) => n.x)), minY = Math.min(...ns.map((n) => n.y));
    const maxX = Math.max(...ns.map((n) => n.x + n.w)), maxY = Math.max(...ns.map((n) => n.y + n.h));
    const pad = Math.min(r.width < 768 ? 24 : 48, r.height / 6, r.width / 6);
    const head=grouping||(back&&ids&&ids.length>1)?64:0;
    const W = r.width - pad * 2, H = r.height - pad * 2-head;
    if(W<=0 || H<=0)return;
    const zoom = Math.min(1.15, W / (maxX - minX || 1), H / (maxY - minY || 1));
    setVp({ zoom, x: pad + (W - (maxX - minX) * zoom) / 2 - minX * zoom, y: head + pad + (H - (maxY - minY) * zoom) / 2 - minY * zoom });
  }, [nodes,back]);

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
      if (!lostSelection && saved.width === wrap.current?.parentElement?.clientWidth && saved.height === wrap.current?.parentElement?.clientHeight) {
        mobileTarget.current = selected.length === 1 ? selected[0] : undefined;
        setVp(saved.viewport);
      } else requestAnimationFrame(() => fit(selected));
    } else if (!session.viewport) {
      if (canvas.viewport) setVp(canvas.viewport);
      else if (wrap.current && wrap.current.clientWidth < 768 && nodes.length > 1) {
        fit([(nodes.find(n => n.data.mode) ?? nodes[0]).id]);
      } else fit();
    }
    setReady(true);
  }, [rawNodes, edges, edgeError, canvas, ready, source, sourceError, from]);
  // 等选中态提交后再消费定位参数，避免路由刷新时重放旧会话。
  useEffect(()=>{
    if(ready&&query.has('focus'))nav('/canvas/'+id+(back?'?back='+encodeURIComponent(back):''),true);
  },[ready,id,back]);
  useEffect(() => { if (canvasError && from) nav('/projects/' + from, true); }, [canvasError, from]);

  // 生成中：轮询节点状态
  useEffect(()=>{
    if(!focusIds || !focusIds.every(key=>byId.has(key)))return;
    setSel(new Set(focusIds));
    fit(focusIds);
    focusOn(undefined);
  },[focusIds,byId,fit]);

  // 侧栏 Muse 对话：选中的卡自动进输入盒；点卡名定位；上画布后播放现成的 ripple / wirePulse / spark。
  useEffect(()=>{
    window.dispatchEvent(new CustomEvent('musepot:selection',{detail:{canvasId:id,ids:[...sel]}}));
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
    const {x1,y1,x2,y2,cx1,cx2}=wire(a,b,vp.zoom);
    const x=(value:number)=>vp.x+value*vp.zoom;
    fxRef.current?.wirePulse({x1:x(x1),y1:vp.y+y1*vp.zoom,x2:x(x2),y2:vp.y+y2*vp.zoom,cx1:x(cx1),cx2:x(cx2)});
    const end=sparks&&worldToScreen(x2,y2);
    if(end)fxRef.current?.spark(end.x,end.y,sparks);
  }

  const zoomAt = (factor: number, cx?: number, cy?: number) => {
    const r = rect();
    const px = (cx ?? r.left + r.width / 2) - r.left;
    const py = (cy ?? r.top + r.height / 2) - r.top;
    setVp((v) => { const z = Math.min(3, Math.max(Math.min(0.1,v.zoom), v.zoom * factor)); return { zoom: z, x: px - ((px - v.x) / v.zoom) * z, y: py - ((py - v.y) / v.zoom) * z }; });
  };

  function nodeTemplate(type: 'image'|'video'|'text', at?: { x: number; y: number }, data: CanvasNode['data'] = {}, title?: string, linkFrom?: string) {
    const r = rect(); const c = at ?? toWorld(r.left + r.width / 2, r.top + r.height / 2);
    const size = type==='text'?{w:260,h:160}:{w:300,h:230};
    const x = c.x - size.w / 2;
    let y = c.y - size.h / 2;
    if (!at) {
      for (const other of [...nodes].sort((a, b) => a.y - b.y)) {
        if (other.y >= y + size.h + 24) break;
        if (other.x < x + size.w + 24 && other.x + other.w > x - 24) y = Math.max(y, other.y + other.h + 24);
      }
    }
    const output=linkFrom?media.available.get(linkFrom):undefined;
    const source=linkFrom?byId.get(linkFrom):undefined;
    const defaults=type==='text'?{text:''}:{mode:type==='video'?'t2v':'t2i',prompt:'',params:{
      aspect:output?.aspect||source?.data.params?.aspect||'16:9',
      duration:type==='video'?(output?.seconds??source?.data.params?.duration):undefined
    }};
    return { canvas_id:id,type,x,y,...size,title:title??nextTitle(type,nodes),data:{...defaults,...data} };
  }
  async function addNode(type: 'image'|'video'|'text', at?: { x: number; y: number }, data: CanvasNode['data'] = {}, title?: string, linkFrom?: string) {
    if(!await flushAll())return;
    const node = nodeTemplate(type, at, data, title, linkFrom);
    const n = linkFrom
      ? await api<CanvasNode>('/api/canvas/' + id + '/extend', { body: { from: linkFrom, node } })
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
      setVp(prev => ({ ...prev, y: height / 2 - (n.y + n.h / 2) * prev.zoom }));
    }
    clearPanels(); setSel(new Set([n.id]));
    const pt = worldToScreen(n.x + n.w / 2, n.y + n.h / 2);
    if (pt) fxRef.current?.ripple(pt.x, pt.y, 72);
    if (linkFrom) {
      const src = byId.get(linkFrom);
      if(src)pulseWire(src,n,18);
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
      const file=await run(uploadFile(f,f.name));
      if(!file)continue;
      const type=f.type.startsWith('video')?'video':'image';
      const center={x:x+(ids.length%cols)*(w+gap)+w/2,y:y+Math.floor(ids.length/cols)*(h+gap)+origin.h/2};
      const node=nodeTemplate(type,center,uploadedData(file.id,f,type),f.name.replace(/\.\w+$/,''));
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
      invalidate('/api/t/canvas_nodes');
      setSel(new Set([copy.id]));
    }
  }

  function editNode(n: CanvasNode) {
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
  function beginLink(from: string, showList = false) {
    if (showList) {
      setDrop(undefined);
      setListSource(from);
      setListOpen(true);
      return;
    }
    clearPanels(); setLinkSource(from); setListOpen(false);
  }
  function canConnect(from:string,to:string) {
    return !!connectionKind(from,to,liveEdges,byId,media);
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
        if(isMediaCard(target)){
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
    const control = target.closest('.clip-controls, dialog.clip-view:modal, a, button:not(.port):not([data-video-toggle]), textarea, input');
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
  const onNodeDown = (e: React.PointerEvent, n: CanvasNode) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    wrap.current!.setPointerCapture(e.pointerId);
    if (linkSource) {
      setDrag({ kind: 'pan', target: n.id, sx: e.clientX, sy: e.clientY, vx: liveVp.current.x, vy: liveVp.current.y });
      return;
    }
    // 工具条避开第一次按下的位置，防止第二击误入连接。
    setCompose(false); setSelectMode(false);
    if(!sel.has(n.id)||e.shiftKey||e.metaKey)setEditing(false);
    let s = sel;
    if (e.shiftKey || e.metaKey) { s = new Set(sel); s.has(n.id) ? s.delete(n.id) : s.add(n.id); }
    else if (!sel.has(n.id)) s = new Set([n.id]);
    const videoToggle = (e.target as Element).closest<HTMLElement>('[data-video-toggle]') ?? undefined;
    setSel(s); setSelEdge(null);
    setDrag({ kind: 'move', id: n.id, sx: e.clientX, sy: e.clientY, moved: false, videoToggle, start: Object.fromEntries(nodes.filter((x) => s.has(x.id)).map((x) => [x.id, { x: x.x, y: x.y, w: x.w, h: x.h }])) });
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
      drag.moved = true;
      setLocal(Object.fromEntries(Object.entries(drag.start).map(([k, b]) => [k, { ...b, x: Math.round(b.x + dx), y: Math.round(b.y + dy) }])));
    } else if (drag.kind === 'resize') {
      const dx = (e.clientX - drag.sx) / vp.zoom, dy = (e.clientY - drag.sy) / vp.zoom;
      const { minW, minH } = cardMinimum(byId.get(drag.id)!.type);
      setLocal({ [drag.id]: { ...drag.start, w: Math.max(minW, Math.round(drag.start.w + dx)), h: Math.max(minH, Math.round(drag.start.h + dy)) } });
    } else if (drag.kind === 'link') {
      const key = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-node]')?.dataset.node;
      const target = key && canConnect(drag.from,key) ? byId.get(key) : undefined;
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
      if (linkSource && d.kind === 'pan' && d.target) { await connect(linkSource, d.target); return; }
      if (d.kind === 'pan' && d.edge) return selectEdge(d.edge,e.clientX,e.clientY);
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
        await run(db.patch('canvas_nodes', d.id, { w, h }, { silent: true }));
      }
      invalidate('/api/t/canvas_nodes');
      setLocal(current => current === local ? {} : current);
    } else if (d.kind === 'link') {
      const hit = document.elementFromPoint(e.clientX, e.clientY);
      const el = hit?.closest<HTMLElement>('[data-node]');
      const to = el?.dataset.node;
      const distance = Math.hypot(e.clientX - d.sx, e.clientY - d.sy);
      if(d.edge){
        if(distance<5)selectEdge(d.edge.id,e.clientX,e.clientY);
        else if(to)await connect(d.from,to,d.edge);
        return;
      }
      if (to && to !== d.from) await connect(d.from, to);
      else if (distance < 5) beginLink(d.from);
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

  const addTools=(at?:{x:number;y:number})=>[
    ...(['text','image','video'] as const).map(type=>({
      label:t('{type}节点', { type: t(NODE_TYPES[type].label) }),icon:NODE_TYPES[type].icon,fn:()=>addNode(type,at)
    })),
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
  const activeTask=(id:string)=>takes.some(t=>t.node_id===id&&t.status==='running')||byId.get(id)?.data.status==='running';
  const failedTask=(id:string)=>{
    const task=takes.findLast(t=>t.node_id===id);
    return task?.status==='failed'?task:undefined;
  };
  const nodeMenu = (n: CanvasNode): MenuItem[] => [
    ...(isMediaCard(n) && !n.data.sourceTaskId && !activeTask(n.id) && !generationUnavailable(n.data.mode, status?.generation) ? [{ label: '生成', icon: 'play', fn: () => runGen(n.id) }] : []),
    { label: '复制节点', icon: 'copy', fn: () => duplicate(n) },
    { label: '删除', icon: 'trash', danger: true, fn: () => removeSelected(n.id) },
  ];

  const single = sel.size === 1 ? byId.get([...sel][0]) : undefined;
  const outputTake=single?.data.sourceTaskId?takes.find(t=>t.id===single.data.sourceTaskId&&t.status==='done'):undefined;
  const preview = drag?.kind === 'link' ? drag : drop;
  const origin = preview?.from ?? linkSource;
  const linked = new Set(origin ? liveEdges.filter(e => e.from_id === origin).map(e => e.to_id) : []);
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
    if(drop||!canConnect(origin,id))return '';
    return drag?.kind==='link'&&drag.hover===id?' link-hover':' link-target';
  }
  const targets = listOpen ? nodes.filter(n => !linkSource ||
    (canConnect(linkSource,n.id)&&n.title.toLowerCase().includes(targetQuery.trim().toLowerCase()))) : [];
  function closeList() { setListSource(null); setListOpen(false); setTargetQuery(''); setAllEdges(false); }
  const composing = !linkSource && !sel.size && !selEdge && compose;
  const floating=single&&(editing??true);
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
  useEffect(() => {
    if (!ready) return;
    function resize() {
      if (drag || !wrap.current || document.documentElement.classList.contains('keyboard')) return;
      const area = rect();
      if(floating&&single)return frameComposer(single);
      const clipped = (n: CanvasNode) => {
        const x = n.x * vp.zoom + vp.x, y = n.y * vp.zoom + vp.y;
        return x < 0 || y < 0 || x + n.w * vp.zoom > area.width || y + n.h * vp.zoom > area.height;
      };
      if (sel.size ? nodes.some(n => sel.has(n.id) && clipped(n)) : nodes.every(clipped)) fit([...sel]);
    }
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, [ready, drag, vp, nodes, sel, fit, floating]);

  function frameComposer(single:CanvasNode) {
      const area=rect();
      const bottom=area.width<660?60:8;
      const height=Math.max(40,area.height-Math.min(single.type==='text'?204:304,area.height*.56)-28-bottom);
      const grouped=single.origin_key?.startsWith('shot:')||shots.some(s=>s.canvas_group?.node_ids.includes(single.id));
      const zoom=grouped?Math.max(.1,Math.min(vp.zoom,(area.width-46)/single.w,(height-84)/single.h)):vp.zoom;
      const w=single.w*zoom,h=single.h*zoom;
      const x=w>area.width-46?(area.width-w)/2:Math.min(area.width-23-w,Math.max(23,single.x*zoom+vp.x));
      const y=h>height?10+(height-h)/2:Math.min(height+10-h,Math.max(grouped?88:28,single.y*zoom+vp.y));
      setVp({zoom,x:x-single.x*zoom,y:y-single.y*zoom});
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
  const projectShots=shots.filter(s=>s.project_id===canvas?.project_id).sort((a,b)=>a.sort-b.sort);
  const groups=projectShots.filter(s=>s.canvas_group?.canvas_id===id);
  const grouped=new Set(groups.flatMap(s=>s.canvas_group!.node_ids));
  const [choosing,chooseProject]=useState(false);
  const {data:projects=[]}=useQuery<Project[]>(choosing?q('projects'):null);
  const [renaming,renameGroup]=useState<Shot>();
  function shotLabel(s:Shot){return number(projectShots.findIndex(row=>row.id===s.id));}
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
    return <div key={s.id} data-shot-group={s.id} className={'shot-frame'+(members.some(n=>sel.has(n.id))?' active':'')}
      style={{left,top,width,height}}>
      {vp.zoom>=.1&&!linkSource&&<div className="shot-tag" onPointerDown={e=>e.stopPropagation()}>
        <button className="ellipsis" title={name} onClick={()=>{
          clearPanels();setEditing(false);setSel(new Set(members.map(n=>n.id)));
        }}>{name}</button>
        <MoreButton label={t('{name} 组操作', { name: tParts(name) })} items={()=>[
          {label:'查看分镜',icon:'back',fn:()=>leaveCanvas(shotUrl(s))},
          {label:'分镜改名',icon:'edit',fn:()=>renameGroup(s)},
          {label:'解除编组',icon:'unlink',fn:()=>changeGroup(s)}
        ]}/>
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
    const inset = top < 40 && isMediaCard(n) ? 54 : 0;
    const width = Math.min(n.w * vp.zoom, (wrap.current?.clientWidth ?? Infinity) - left);
    if (width <= 0 || left + width <= 0 || top + n.h * vp.zoom <= 0) return null;
    return <div className="node-delete-row" style={{
      width, transform: `scale(${1 / vp.zoom})`
    }}>
      <button className="node-delete" aria-label={t('删除节点')} title={t('删除节点')} style={{right: inset, top: Math.max(0, 44 - top)}}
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
      <div className={'canvas-wrap' + (linkSource ? ' connecting' : '')+(drag?.kind==='pan'&&drag.right?' panning':'')} ref={wrap}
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
              const active=selEdge===ed.id||origin===a.id||(trace?related:sel.has(a.id)||sel.has(b.id));
              const moving=drag?.kind==='link'&&drag.edge?.id===ed.id;
              return <g key={ed.id} data-edge={ed.id} className={'edge-group'+(moving?' moving':related?' related':neighbors.size?' muted-edge':'')}
                onContextMenu={e=>{e.preventDefault();selectEdge(ed.id,e.clientX,e.clientY);}}
                onPointerDown={e=>{
                  if(e.button!==0)return;
                  e.stopPropagation();
                  wrap.current!.setPointerCapture(e.pointerId);
                  if((e.target as Element).closest('.edge-tip')){
                    setDrag({kind:'link',side:curve.side,from:a.id,edge:ed,sx:e.clientX,sy:e.clientY,...toWorld(e.clientX,e.clientY)});
                    return;
                  }
                  setDrag({kind:'pan',edge:ed.id,sx:e.clientX,sy:e.clientY,vx:liveVp.current.x,vy:liveVp.current.y});
                }}>
                <path d={p} className="edge-hit" strokeWidth={(matchMedia('(pointer: coarse)').matches ? 44 : 24) / vp.zoom} /><path d={p} markerEnd={active ? 'url(#arrow-active)' : 'url(#arrow-plain)'} className={`edge ${ed.kind}${active ? ' sel' : ''}`} />
                {b.data.origin==='muse'
                  ?<g className="muse-edge-pot" transform={`translate(${mx-5/vp.zoom} ${my-21/vp.zoom}) scale(${1/vp.zoom})`}><MusePotMarkSvg height={14}/></g>
                  :<text x={mx} y={my - 6} fill="var(--fg2)" fontSize={Math.min(24, 13 / vp.zoom)} textAnchor="middle">{t('参考')}{inputs.length>1&&position>=0?` ${position+1}`:''}</text>}
                {!origin&&(!selEdge||selEdge===ed.id)&&<circle className={'edge-tip'+(selEdge===ed.id?' selected':'')}
                  cx={curve.x2+curve.endSide*7/vp.zoom} cy={curve.y2} r={8/vp.zoom} strokeWidth={12/vp.zoom}>
                  <title>{t('拖动改接')}</title>
                </circle>}
                {!drag&&!origin&&!selEdge&&<foreignObject className="edge-shortcut"
                  transform={`translate(${mx} ${my}) scale(${1/vp.zoom})`} x={-17} y={7} width={34} height={42}>
                  <button title={t('断开连线')} aria-label={t('断开 {name}', { name: a.title+' → '+b.title })}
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
            const ownResult=output?.take&&takes.some(t=>t.id===output.take&&t.node_id===n.id);
            if(vp.zoom<.1)return (
              <div key={n.id} data-node={n.id} className={'node'+selectionClass(n.id)}
                style={{left:n.x,top:n.y,width:n.w,height:n.h}}>
                <button className="map-pin" title={tParts(n.title)} aria-label={t('聚焦 {name}', { name: n.title })}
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
              {linked.has(n.id) && <span className="muted">{t('已连接')}</span>}{pendingSource(n, sources?.[n.id]) && <span style={{ color: 'var(--amber)' }}>{t('源稿有更新')}</span>}</div>
              {n.type==='text'?<TextBody n={n}/>:n.type==='whitebox'?<NodeBody n={n} onRun={()=>runGen(n.id)}/>:
                output?.missing&&!activeTask(n.id)?<div className="generation-frame empty"><span className="muted">{t('附件缺失')}</span></div>:
                output?.type==='video'&&!ownResult&&!activeTask(n.id)&&!failedTask(n.id)&&(!output.take||!n.origin_key?.startsWith('shot:'))?
                <CanvasVideo key={output.file} selected={single?.id===n.id} id={output.file} poster={output.poster} title={tParts(n.title)} prompt={n.data.prompt} requested={output.seconds??n.data.requestedDuration} videos={videos}/>:
                <GenerationFrame key={output?.file} node={box} media={output} onPlay={videos.playing} skin={skin}
                  refUrl={(() => {
                    const refs = cardInputs.get(n.id) ?? [];
                    const refFile = refs.find(rf => rf.poster || (rf.media === 'image' && rf.file));
                    const fid = refFile?.poster ?? (refFile?.media === 'image' ? refFile.file : undefined) ?? (output?.type === 'video' ? output.poster : output?.file);
                    return fid ? fileUrl(fid) : undefined;
                  })()}
                  busy={!!drag}
                  revealed={revealedIds.has(n.id)}
                  stage={takes.find(t=>t.node_id===n.id&&t.status==='running')?.stage} running={activeTask(n.id)} failed={!!failedTask(n.id)||n.data.status==='failed'}
                  edit={()=>{clearPanels();setSel(new Set([n.id]));setEditing(true);}}
                  onUploaded={()=>{const pt=worldToScreen(box.x+box.w/2,box.y+box.h/2);if(pt)fxRef.current?.spark(pt.x,pt.y,10);}}
                  retry={()=>runGen(n.id,undefined,failedTask(n.id))} watch={()=>setWatch(output?.take)}/>}
              {([-1,1] as const).map(side=>
                <button key={side} className={'port port-'+(side===1?'right':'left')} title={t('连接')}
                  aria-label={t(side===1?'右侧连接':'左侧连接')} style={{transform:`scale(${1/vp.zoom})`}}
                  onClick={e=>{if(e.detail===0)linkSource?void connect(linkSource,n.id):beginLink(n.id);}}
                  onPointerDown={e=>{
                    if(e.button!==0||linkSource)return;
                    e.stopPropagation();
                    wrap.current!.setPointerCapture(e.pointerId);
                    setDrag({kind:'link',side,from:n.id,sx:e.clientX,sy:e.clientY,...toWorld(e.clientX,e.clientY)});
                  }}/>)}
              <div className="resize" onPointerDown={(e) => { e.stopPropagation(); wrap.current!.setPointerCapture(e.pointerId); setDrag({ kind: 'resize', id: n.id, sx: e.clientX, sy: e.clientY, start: { x: n.x, y: n.y, w: n.w, h: n.h } }); }} />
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
        <CaptureButton />
        {!linkSource && <button className="btn canvas-action" aria-label={t('管理连线')} disabled={nodes.length < 2} onClick={() => setListOpen(true)}><Icon name="list" size={18} /><span className="desk-only">{t('管理连线')}</span></button>}
        <div className="canvas-buttons">
          {tools.map(tool => <button key={tool.icon} className={'icon-btn' + (tool.icon==='select'?' select-tool':'') + (tool.icon === 'select' && selectMode ? ' on' : '')}
            aria-label={t(tool.label)} onClick={tool.fn}><Icon name={tool.icon} size={21} /></button>)}
        </div>
        <div className="canvas-more">
          {selectMode?<button className="icon-btn on" aria-label={t('退出框选')} onClick={()=>setSelectMode(false)}><Icon name="select"/></button>
            :<MoreButton label={t('更多工具')} items={() => tools} />}
        </div>
      </div>
      {drop && <dialog className="drop-menu" aria-label={t('新建并连接')} ref={el => { if (el && !el.open) el.showModal(); }}
        style={{ left: `clamp(8px, ${drop.left}px, 100vw - 188px)`, top: `clamp(8px, ${drop.top}px, 100dvh - 332px)` }} onCancel={() => setDrop(undefined)}
        onPointerDown={e => e.stopPropagation()} onClick={e => { if (e.target === e.currentTarget) setDrop(undefined); }}>
        <div className="menu">
          <strong>{t('新建并连接')}</strong>
          {(media.available.get(drop.from)?.type==='video'||(!media.available.has(drop.from)&&cardType(byId.get(drop.from)!)==='video')?
            ['video'] as const:['image','video'] as const).map(type =>
            <button key={type} onClick={() => { setDrop(undefined); void run(addNode(type, drop, {}, undefined, drop.from)); }}>
              <Icon name={NODE_TYPES[type].icon} size={17} />{NODE_TYPES[type].label}
            </button>)}
          <hr /><button onClick={() => beginLink(drop.from, true)}>{t('连接已有节点')}</button>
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
            <CanvasAction label={t('连接')} icon="link" onClick={()=>beginLink(single.id)}/>
            <CanvasAction cls="pick-target" label={t('选目标')} icon="select" onClick={()=>beginLink(single.id,true)}/>
          </div> : edgeSel ? <div className="link-guide">
            <span className="ellipsis">{tParts(byId.get(edgeSel.from_id)?.title ?? '')}</span>→<span className="ellipsis">{tParts(byId.get(edgeSel.to_id)?.title ?? '')}</span>
          </div> : linkSource ? <div className="link-guide">
            <span className="ellipsis desk-only">{t('点选目标')} · {tParts(byId.get(linkSource)?.title ?? '')}</span>
            <button className="btn line" onClick={() => setListOpen(true)}>{t('选目标')}</button>
            <button className="btn" aria-label={t('取消连接')} onClick={() => setLinkSource(null)}>{t('取消')}</button>
          </div> : sel.size>1 ? <span>{t('已选')} · {sel.size}</span> : null}
        </div>
        <div className="canvas-zoom">
          <button className="icon-btn zoom-out" onClick={() => zoomAt(1 / 1.2)} aria-label={t('缩小')}><Icon name="zout" size={21} /></button>
          <span className="zoom-value">{vp.zoom<.01?'<1':Math.round(vp.zoom * 100)}%</span>
          <button className="icon-btn zoom-in" onClick={() => zoomAt(1.2)} aria-label={t('放大')}><Icon name="zin" size={21} /></button>
          <button className="icon-btn canvas-fit" onClick={fitAll} aria-label={t('适应全部')}><Icon name="fit" size={18} /><span>{t('适应全部')}</span></button>
        </div>
      </div>
      {listOpen && <Sheet open onClose={closeList}>
        <div className="stack connections" onPointerDown={e => e.stopPropagation()}>
          <div className="between"><strong>{t(linkSource ? '选择目标' : '画布连线')}</strong>
            <button className="btn" onClick={closeList}>{t('关闭')}</button></div>
          {!linkSource&&filterEdges&&<div className="seg">
            <button className={!allEdges?'on ellipsis':'ellipsis'} aria-pressed={!allEdges} onClick={()=>setAllEdges(false)}>{single?.title} · {localEdges.length}</button>
            <button className={allEdges?'on':''} aria-label={t('全部连线')} aria-pressed={allEdges} onClick={()=>setAllEdges(true)}>{t('全部')} · {liveEdges.length}</button>
          </div>}
          {!linkSource && (filterEdges&&!allEdges?localEdges:liveEdges).map(edge => {
            const label = byId.get(edge.from_id)?.title + ' → ' + byId.get(edge.to_id)?.title;
            return <div key={edge.id} className="row">
              <button className="btn line grow" aria-label={t('管理 {name}', { name: label })} title={label} onClick={() => {
                clearPanels(); closeList(); setSelEdge(edge.id);
              }}>
                <span className="ellipsis grow">{byId.get(edge.from_id)?.title}</span>→<span className="ellipsis grow">{byId.get(edge.to_id)?.title}</span>
                <span className="muted">{t('参考')}</span>
              </button>
              <button className="icon-btn" title={t('断开连线')} aria-label={t('断开 {name}', { name: label })} onClick={()=>disconnect(edge.id)}><Icon name="unlink" size={18}/></button>
            </div>;
          })}
          <div className="muted">{linkSource ? byId.get(linkSource)?.title + ' →' : t('新建连线')}</div>
          {linkSource && <input type="search" className="input" placeholder={t('搜索目标节点')} aria-label={t('搜索目标节点')}
            value={targetQuery} onChange={e => setTargetQuery(e.target.value)} />}
          {!targets.length && <span className="muted">{t('没有匹配的节点')}</span>}
          {targets.map(n =>
            <button key={n.id} className="btn line" aria-label={linkSource ? t('连接到 {name}', { name: n.title }) : t('从 {name} 连接', { name: n.title })}
              onClick={() => linkSource ? connect(linkSource, n.id) : beginLink(n.id)}>
              <span className="ellipsis grow">{tParts(n.title)}</span>{t(linkSource ? '连接到此处' : '连接 →')}</button>)}
        </div>
      </Sheet>}
      {composing && <div className="quick-gen">
        <label className="generation-choice">
          <select aria-label={t('生成类型')} value={quickMode} onChange={e => { setQuickLong(true); setQuickMode(e.target.value); }}>
            <option value="t2i">{t('图片')}</option><option value="t2v">{t('视频')}</option>
          </select>
          <Icon name="down" size={14}/>
        </label>
        <GenerationChoice label={t('画幅')} options={aspects} value={quickAspect} onChange={setQuickAspect}/>
        {quickMode === 't2v' && <VideoDuration label={t('目标时长（秒）')} value={quickDuration} onChange={seconds=>{
          setQuickDuration(seconds);
          setQuickLong(longFor(seconds));
        }}/>}
        {quickMode==='t2v'&&<LongSwitch seconds={quickDuration} enabled={quickLong} change={setQuickLong}/>}
        <textarea className="plain" rows={2} aria-label={t('快速提示词')} placeholder={t('描述你想要的画面…')} value={prompt} onChange={e => setPrompt(e.target.value)} />
        <button className="btn primary" disabled={!prompt.trim()} onClick={()=>{
          const video=quickMode==='t2v';
          const spec:Spec={prompt,video,seconds:video?quickDuration??undefined:undefined,aspect:quickAspect,refs:[],frame:0,label:canvas?.title||t('创作'),mode:'独立'};
          const longVideo=video&&longFor(quickDuration,quickLong);
          const error=issue(spec,longVideo);
          if(error)return toast(error,'err');
          setReview({spec,longVideo});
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
          {single?.type==='text'?<TextComposer key={single.id} node={single} projectId={canvas?.project_id||undefined} close={()=>setEditing(false)}
            heading={modes=><TextHeading n={savedNodes?.find(n=>n.id===single.id)??single} title={single.title}
              menu={()=>nodeMenu(single)} source={sources?.[single.id]}>{modes}</TextHeading>}/>:
          single && <MediaComposer base={outputTake} branch={async data=>{
            if(!outputTake||!await flushAll())return;
            const suggested=outputTake.shot_id||byOrigin(outputTake.node_id);
            const created=await run(addNode(isVideoMode(data.mode)?'video':'image',undefined,{...data,suggestedShot:suggested},remixTitle(outputTake.spec.label)));
            if(!created)return;
            await runGen(created.id);
            return created.id;
          }} connect={connect} key={single.id} n={single} media={media} source={sources?.[single.id]} canvas={canvas} edges={liveEdges} byId={byId} genStatus={status?.generation} failed={failedTask(single.id)} onRun={(task,failed) => runGen(single.id, task, failed)} onResult={focusOn} onClose={() => setSel(new Set())} onDuplicate={() => duplicate(single)} onDelete={() => removeSelected()} />}
          {edgeSel && <EdgeInspector e={edgeSel} edges={liveEdges} byId={byId} onClose={() => setSelEdge(null)} onDelete={() => removeSelected()} />}
        </div>
      )}
      {renaming&&<ShotRename shot={renaming} label={shotLabel(renaming)} close={()=>renameGroup(undefined)}/>}
      {choosing&&<Dialog title={t('选择所属项目')} close={()=>chooseProject(false)}>
        <section>{projects.map(p=><button key={p.id} className="list-item" onClick={()=>void changeGroup(undefined,p.id)}>{p.title}</button>)}
          {!projects.length&&<button className="btn" onClick={()=>leaveCanvas('/projects')}>{t('前往创建项目')}</button>}
        </section>
      </Dialog>}
      {review && <Review longVideo={review.longVideo} retryOf={review.retryOf} input={review.spec} node={review.nid} close={()=>setReview(undefined)}
        quick={review.nid ? undefined : video=>nodeTemplate(video?'video':'image')}
        done={task=>{
          if (!review.nid && task.node_id) {
            clearPanels();
            setPrompt(''); setQuickDuration(null); setQuickLong(true);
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

  async function runGen(nid:string, retry?:GenTask, failed?:Take) {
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
    const longVideo=!retry&&spec.video&&longFor(spec.seconds,!!failed?.options||node.data.autoLongVideo);
    const error=issue(spec,longVideo);
    if(error)return toast(error,'err');
    setReview({nid,spec,longVideo});
  }
}

function cardMinimum(type: CanvasNode['type']) {
  if (type === 'generate') return { minW: 280, minH: 200 };
  if (type === 'video') return { minW: 264, minH: 230 };
  return { minW: 224, minH: type === 'text' ? 112 : 180 };
}
// 方向只由起点和目标决定。节点移动后，连线自动选择相邻的一侧。
function wire(a:Box,b:Box,zoom:number) {
  const dir=a.x+a.w/2<=b.x+b.w/2?1:-1;
  const y1=a.y+a.h/2, y2=b.y+b.h/2;
  const gap=dir===1?b.x-a.x-a.w:a.x-b.x-b.w;
  const stacked=gap*zoom<56 && Math.abs(y2-y1)>(a.h+b.h)/2;
  const side=stacked?1:dir;
  const endSide=stacked?1:-dir;
  const x1=side===1?a.x+a.w:a.x;
  // 留出加号的点击范围，箭头可独立拖动改接。
  const inset=stacked?24/zoom:Math.min(24/zoom,Math.max(0,gap/3));
  const x2=(endSide===1?b.x+b.w:b.x)+endSide*inset;
  const bend=stacked?Math.max(x1,x2)+72/zoom:(x1+x2)/2;
  const cx1=bend,cx2=bend;
  return {x1,y1,x2,y2,cx1,cx2,side,endSide,mx:(x1+6*bend+x2)/8,my:(y1+y2)/2};
}

function wirePath({x1,y1,x2,y2,cx1,cx2}:WireCurve) {
  return `M${x1},${y1} C${cx1},${y1} ${cx2},${y2} ${x2},${y2}`;
}

function previewPath(a:Box,tip:{x:number;y:number;side:number},target:Box|undefined,zoom:number) {
  if(target)return wirePath(wire(a,target,zoom));
  const x1=tip.side===1?a.x+a.w:a.x;
  const dx=tip.side*Math.max(40,Math.abs(tip.x-x1)/2);
  return wirePath({x1,y1:a.y+a.h/2,x2:tip.x,y2:tip.y,cx1:x1+dx,cx2:tip.x-dx});
}

function CanvasAction({label,icon,onClick,cls=''}:{label:string;icon:string;onClick:()=>void;cls?:string}){
  return <button className={'btn canvas-action'+(cls?' '+cls:'')} aria-label={label} onClick={onClick}>
    <Icon name={icon} size={19}/><span>{label}</span>
  </button>;
}

function CanvasTitle({ c }: { c?: Canvas }) {
  const [canvas, edit] = useDraft('canvases', c);
  return <input className="plain" value={canvas?.title ?? ''} onChange={(e) => edit({ title: e.target.value })} aria-label={t('画布名')} />;
}

function NodeCaption({node,zoom}:{node:CanvasNode;zoom:number}) {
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

function TextHeading({n,title,source,menu,children}:{n:CanvasNode;title:string;children:React.ReactNode;source?:SourceFields|null;menu:()=>MenuItem[]}) {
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

function TextBody({n}:{n:CanvasNode}) {
  const [v]=useDraft('canvas_nodes',n);
  return <div className="nb text-body">{v.data.text || <Icon name="text" size={28}/>}</div>;
}

function uploadedData(id:string,file:File,type:'image'|'video'):CanvasNode['data'] {
  return {file:id,mime:file.type,refs:[{name:file.name,file:id,media:type,
    use:type==='video'?'视频参考':'图片参考',poster:type==='image'?id:undefined}]};
}

function CardUpload({node,select,onUploaded}:{node:CanvasNode;select:()=>void;onUploaded?:()=>void}){
  const [v,set]=useDraft('canvas_nodes',node);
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
      const saved=await run(uploadFile(file,file.name));
      if(!saved)return;
      const latest=current.current;
      if(cardType(latest)!==type||latest.data.file)return toast('节点已变化，请重新上传','err');
      const data=uploadedData(saved.id,file,type);
      const refs=[...(latest.data.refs??[]),...data.refs!];
      set({data:{...latest.data,...data,refs}});
      await flushAll();
      onUploaded?.();
    }finally{setBusy(false);}
  }
  return <div className="card-upload">
    <Icon name={type} size={26}/>
    <button disabled={busy} onPointerDown={e=>e.stopPropagation()} onClick={()=>{select();input.current?.click();}}>
      {busy?<span className="spinner" aria-hidden="true"/>:<Icon name="share" size={17}/>}{label}
    </button>
    <input ref={input} hidden type="file" accept={type+'/*'} onChange={e=>{
      const file=e.target.files?.[0];e.target.value='';
      if(file)trackInput(upload(file));
    }}/>
  </div>;
}

function GenerationFrame({node,media,stage,running,failed,edit,retry,watch,onPlay,skin,refUrl,busy,revealed,onUploaded}:{
  node:CanvasNode;
  onPlay:(element:HTMLVideoElement)=>void;
  media?:Media;stage?:string;running:boolean;failed:boolean;edit:()=>void;retry:()=>void;watch:()=>void;
  skin:MusePotSkin;refUrl?:string;busy?:boolean;revealed?:boolean;onUploaded?:()=>void;
}){
  const [playing,play]=useState(false);
  const video=media?.type==='video';
  const poster=video?media.poster:media?.file;
  const playEl=useRef<HTMLDivElement>(null);
  const canTapPlay=!!(media&&video&&!playing&&!running&&!failed);
  useEffect(()=>{
    const el=playEl.current;
    if(!el||!canTapPlay)return;
    const onTap=(ev:Event)=>{ev.stopPropagation();play(true);};
    el.addEventListener('canvas-video-tap',onTap);
    return ()=>el.removeEventListener('canvas-video-tap',onTap);
  },[canTapPlay]);
  return <div ref={playEl} data-video-toggle={canTapPlay?'':undefined} className={'generation-frame'+(!media?' empty':'')+(revealed?' musepot-just-revealed':'')}>
    {media&&(video&&playing&&!running?
      <ClipPlayer src={fileUrl(media.file)} autoPlay onPlay={e=>onPlay(e.currentTarget)}
        onEnded={()=>play(false)} onError={()=>{play(false);toast('视频读取失败','err');}}/>:
      poster&&<img className={video?'generation-video':'generation-image'} draggable={false} src={fileUrl(poster)} alt=""/>)}
    {running?<MusePotProgress stage={stage} skin={skin} refUrl={refUrl} busy={busy}/>:<>
      {failed?<button className="generation-retry" onPointerDown={e=>e.stopPropagation()} onClick={retry}>
        <Icon name="refresh" size={16}/>{t('生成失败 · 重试')}</button>
      :!media?<CardUpload node={node} select={edit} onUploaded={onUploaded}/>
      :video&&!playing&&<button className="generation-play" data-video-toggle="" aria-label={t('播放视频')}
        onClick={e=>{
          const now=Date.now();
          const host=playEl.current;
          if(host&&(now-Number(host.dataset.dragSuppressed||0)<350||now-Number(host.dataset.handledTap||0)<350))return;
          if(now-Number(e.currentTarget.dataset.dragSuppressed||0)<350||now-Number(e.currentTarget.dataset.handledTap||0)<350)return;
          play(true);
        }}><Icon name="play" size={23}/></button>}
      {media&&(video||media.take)&&<CardDownload id={media.file}/>}
      {media?.take&&<button className="output-thumb" aria-label={t('查看结果')} title={t('查看结果')} onPointerDown={e=>e.stopPropagation()}
        onClick={()=>{play(false);watch();}}><Icon name="fit" size={18}/></button>}
    </>}
  </div>;
}

function NodeBody({n,onRun}:{n:CanvasNode;onRun:()=>void}) {
  return <div className="nb">
    {n.data.points?.length ? <MiniPlan points={n.data.points}/> : n.data.layout}
    <button className="btn" disabled={n.data.status==='running'} onPointerDown={e=>e.stopPropagation()} onClick={onRun}>{t('生成')}</button>
  </div>;
}

function MiniPlan({ points }: { points: WhiteboxPoint[] }) {
  return <svg viewBox="0 0 300 200" style={{ width: '100%', height: '100%' }}>{points.map((p) => <g key={p.id}>{p.kind === 'camera' ? <rect x={p.x * 300 - 5} y={p.y * 200 - 4} width={10} height={8} fill="var(--accent)" /> : p.kind === 'prop' ? <rect x={p.x * 300 - 4} y={p.y * 200 - 4} width={8} height={8} fill="none" stroke="var(--amber)" /> : <circle cx={p.x * 300} cy={p.y * 200} r={5} fill="var(--blue)" />}<text x={p.x * 300 + 8} y={p.y * 200 - 6} fontSize={11} fill="var(--fg2)">{p.label}</text></g>)}</svg>;
}

// ---------- 节点消息栏与连线 ----------
function MediaComposer({ base,branch,failed, connect, media, n, source, canvas, edges, byId, genStatus, onRun, onResult, onClose, onDuplicate, onDelete }: { base?:Take;branch:(data:CanvasNode['data'])=>Promise<string|undefined>;connect:(from:string,to:string)=>Promise<void>; media:MediaIndex; n: CanvasNode; source?: SourceFields | null; canvas?: Canvas; edges: CanvasEdge[]; byId: Map<string, CanvasNode>; genStatus?: string; failed?:Take; onRun: (task?: GenTask, failed?:Take) => void; onResult: (ids: string[]) => void; onClose: () => void; onDuplicate: () => void; onDelete: () => void }) {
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
    setD({prompt:value});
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

  return <NodeComposer field={field} value={d.prompt??''} change={prompt=>setD({prompt})}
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
            {canvas?.project_id&&<ShotImport project={canvas.project_id} data={d} takes={takes} apply={setD}/>}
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
        {isVideo&&!whitebox&&<LongSwitch seconds={d.params?.duration} enabled={d.autoLongVideo} change={autoLongVideo=>setD({autoLongVideo})}/>}
        </>}
    disabled={creating || (!!base&&uploading) || !!active || unavailable || n.data.status === 'running'} submit={submit}
    label={t(active||creating||n.data.status==='running'?'生成中…':unavailable?'生成服务未配置':needsVideo?'切换为视频':(n.data.status?'重新生成':'生成')+(isVideo?'视频':'图片'))}>
          {pendingSource(v,source)&&<SourceReview node={v} source={source}/>}
          {!pendingSource(v,source)&&n.origin_key&&!n.origin_key.includes(':img:')&&<details className="source-options"><summary>{t('源稿')}</summary><SourceReview node={v} source={source}/></details>}
        {failed && !active && <button className="btn line" disabled={unavailable} onClick={()=>onRun(undefined,failed)}>{t('生成失败 · 按原参数重试')}</button>}
        {!failed && !active && lastTask && <div className="stack" style={{ gap: 6 }}>
          <div className="muted">{t('最近任务：')}{t(({ queued: '排队', running: '运行中', succeeded: '成功', failed: '失败' })[lastTask.status])} · {t('第 {n} 次', { n: lastTask.attempts })} · {timeAgo(lastTask.updated_at)}</div>
          {lastTask.status === 'succeeded' && lastTask.result_node_ids.some(id => byId.has(id)) && <button className="btn line" onClick={() => onResult(lastTask.result_node_ids.filter(id => byId.has(id)))}>{t('查看结果')}</button>}
          {lastTask.status === 'failed' && <><div style={{ color: 'var(--danger)', fontSize: 14 }}>{t(lastTask.error ?? '')}</div><button className="btn line" disabled={generationUnavailable(lastTask.mode, genStatus)} onClick={() => onRun(lastTask)}><Icon name="refresh" size={16} />{t('按原参数重试')}</button></>}
        </div>}
  </NodeComposer>;
}

function EdgeInspector({ e, edges, byId, onClose, onDelete }: { e: CanvasEdge; edges: CanvasEdge[]; byId: Map<string, CanvasNode>; onClose: () => void; onDelete: () => void }) {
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
