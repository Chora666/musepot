import { Backdrop } from './Media';
import { inPrivateSpace, inSpace, request } from './transport';
import { saveFrom } from './download';
import { flushAll } from './drafts';
// 侧栏 Muse 对话：外壳、多对话、异步消息、卡与素材引用、写回画布、语音输入（第 1 期），
// 模式芯片、生成确认卡、进度与成片卡（第 2 期，见 MuseGen.tsx）。规则见 HANDOFF「侧栏 Muse 对话」。
import { getLang, t, tn, tParts } from './i18n';
import { directionName, directionSuggestion } from '../shared/agentDirection';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { api, fileUrl, invalidate, mutateCache, q, uploadFile, useQuery } from './api';
import { Icon, readLocal, showMenu, useMedia, type MenuItem } from './ui';
import { pushUndo, toast } from './ui-store';
import { nav, useRoute } from './router';
import { MusePotLoader, MusePotMarkSvg } from './MusePot';
import { VoiceButton } from './pages/VoiceButton';
import { voiceParts, keepPart, removeParts } from './dictation';
import type { Asset, Canvas, CanvasNode, ChatMessage, ChatMode, ChatRef, Conversation, Project } from '../shared/model';
import { askEdit } from './Editing';
import { GenCards, ModeChip } from './MuseGen';
import { editLabels } from '../shared/editing';
import { TemplateButton } from './TemplateButton';
import { DraftAssistant } from './ai';
import { AgentActions, captureLocation } from './WorkspaceAgent';
import './muse.css';

type RefIn = { kind: ChatRef['kind']; id: string; title?: string; mime?: string };
// Keep pixels out of drafts, message history and the textual prompt.
async function chatPreviews(refs: RefIn[]){
  const files=await api<{id:string;sha256:string;size:number}[]>('/api/chat/images?refs='+encodeURIComponent(JSON.stringify(refs)));
  const images=[];
  for(const {id,sha256,size} of files){
    const response=await request(fileUrl(id));
    if(!response.ok)throw Error('参考图读取失败');
    const blob=await response.blob();
    const hash=await crypto.subtle.digest('SHA-256',await blob.arrayBuffer());
    if(blob.size!==size||Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')!==sha256)
      throw Error('引用图片已变化，请重新选择');
    const bitmap=await createImageBitmap(blob).catch(()=>{throw Error('参考图读取失败');});
    try{
      const canvas=document.createElement('canvas');
      const ctx=canvas.getContext('2d');
      if(!ctx)throw Error('参考图读取失败');
      let dataBase64='';
      for(const edge of [1024,768,512,320]){
        const ratio=Math.min(1,edge/Math.max(bitmap.width,bitmap.height));
        canvas.width=Math.max(1,Math.round(bitmap.width*ratio));
        canvas.height=Math.max(1,Math.round(bitmap.height*ratio));
        ctx.fillStyle=getComputedStyle(document.documentElement).getPropertyValue('--media-fg').trim();
        ctx.fillRect(0,0,canvas.width,canvas.height);
        ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
        const jpeg=canvas.toDataURL('image/jpeg',0.84).split(',')[1];
        if(jpeg&&jpeg.length*files.length<=360000){dataBase64=jpeg;break;}
      }
      if(!dataBase64)throw Error('参考图读取失败');
      images.push({id,sha256,dataBase64});
    }finally{bitmap.close();}
  }
  return images;
}

type Queued = { context?: ReturnType<typeof captureLocation>; id: string; text: string; refs: RefIn[]; request_id: string };
type Draft = { text: string; refs: RefIn[]; noAuto?: boolean; choice?: {key:string; enabled:boolean} };
type Selection = { canvasId: string | null; ids: string[] };

export const MUSE_DROP = 'application/x-musepot-candidate';
const NEW = 'new';
const uid = () => (crypto.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36)).replace(/-/g, '');
const clock = (from: number) => { const s = Math.max(0, Math.floor((Date.now() - from) / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

/** 本机持久的小状态：读最新值不依赖闭包 */
function useStore<T>(key: string, init: T): [T, (fn: (v: T) => T) => void] {
  const [v, setV] = useState<T>(() => readLocal(key, init));
  const ref = useRef(v);
  return [v, (fn) => {
    ref.current = fn(ref.current);
    setV(ref.current);
    try { localStorage.setItem(key, JSON.stringify(ref.current)); } catch { /* 本机存不下时只留在内存 */ }
  }];
}

// 面板开合与未读标记，导航和快捷键共用
let openState = readLocal('muse-open', false);
let unreadState = false;
const subs = new Set<() => void>();
const emit = () => subs.forEach(s => s());
export function setMuseOpen(v: boolean) {
  openState = v; if (v) unreadState = false;
  try { localStorage.setItem('muse-open', JSON.stringify(v)); } catch { /* 忽略 */ }
  emit();
  // 画布按净视口让位：通知 FX 叠层等按窗口尺寸计算的部件
  requestAnimationFrame(() => window.dispatchEvent(new Event('resize')));
}
export const toggleMuse = () => setMuseOpen(!openState);
export function useMuseState() {
  const [, force] = useState(0);
  useEffect(() => { const f = () => force(n => n + 1); subs.add(f); return () => { subs.delete(f); }; }, []);
  return { open: openState, unread: unreadState };
}
function markUnread() { if (!openState) { unreadState = true; emit(); } }

/** 导航里的入口：「记灵感」正下方，快捷键 M */
export function MuseNavItem() {
  const { open, unread } = useMuseState();
  return <button className={'item muse-entry' + (open ? ' on' : '')} aria-label={t('问 Muse')} aria-expanded={open} onClick={toggleMuse} data-tip={t('问 Muse')}>
    <Icon name="ai" size={20} /><span className="label">{t('问 Muse')}</span><kbd>M</kbd>{unread && <i className="muse-mark" aria-label={t('有新回复')} />}
  </button>;
}

function Pot({ size = 16, cooking = false }: { size?: number; cooking?: boolean }) {
  return <span className="muse-pot"><MusePotMarkSvg height={size} cooking={cooking} /></span>;
}

function Thumb({ kind, file, frames, poster }: { kind: string; file?: string; frames?: string[]; poster?: string }) {
  if (frames?.length) return <span className="muse-frames" aria-hidden="true">{frames.slice(0, 3).map(f => <Backdrop key={f} url={fileUrl(f)} />)}</span>;
  if (file || poster) return <Backdrop className="muse-th" url={fileUrl(file ?? poster!)} />;
  return <span className={'muse-th ' + (kind === 'text' ? 'tx' : 'md')} aria-hidden="true"><Icon name={['text','video','image'].includes(kind) ? kind : kind === 'audio' ? 'sound' : 'box'} size={12} /></span>;
}

function UploadChip({ r, remove }: { r: RefIn & Partial<ChatRef>; remove?: () => void }) {
  const name = r.title || t('文件');
  const image = /^image\/(jpeg|png|gif|webp|avif)$/i.test(r.mime ?? '');
  const label = t('下载 {name}', { name });
  return <span className="muse-chip upload">
    <a className="muse-chip-main" href={fileUrl(encodeURIComponent(r.id)) + '?download=1'} download={name}
      onClick={e=>{if(inSpace()){e.preventDefault();saveFrom(fileUrl(r.id),name,null);}}} title={label} aria-label={label}>
      <Thumb kind={r.type ?? r.mime?.split('/')[0] ?? 'file'} file={image ? r.id : undefined} frames={r.frames} />
      <span className="muse-chip-name">{name}</span>{!remove && <Icon name="download" size={12} />}
    </a>
    {remove && <button className="muse-chip-x" onClick={remove} aria-label={t('去掉 {name}', { name })}><Icon name="close" size={12} /></button>}
  </span>;
}

/** 历史引用芯片：发送时的快照。原卡改过 → 强调色方块 + 刷新；原卡已删 → 变淡加斜纹 */
function HistoryChip({ r, onLocate, onRefresh }: { r: ChatRef; onLocate: () => void; onRefresh: () => void }) {
  const live = useQuery<CanvasNode | Asset>(r.kind === 'node' ? '/api/t/canvas_nodes/' + r.id : '/api/t/assets/' + r.id);
  const row = live.data;
  const gone = !!live.error || !!row?.deleted_at;
  let changed = false;
  if (row && !gone) {
    if (r.kind === 'node') {
      const n = row as CanvasNode;
      changed = n.title !== r.title || (n.data.text ?? n.data.prompt ?? undefined) !== r.text || (!!r.file && n.data.file !== undefined && n.data.file !== r.file);
    } else changed = (row as Asset).title !== r.title || ((row as Asset).body || undefined) !== r.text;
  }
  const when = new Date(r.at).toLocaleString(undefined, { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  const tip = gone ? t('原卡已删，只剩快照') : t('{when} 发送时的快照', { when });
  return <span className={'muse-chip' + (gone ? ' gone' : '')} title={tip}>
    <button className="muse-chip-main" disabled={gone} onClick={onLocate} aria-label={t('定位 {name}', { name: r.kind==='node'?tParts(r.title):r.title })}>
      {gone ? <span className="muse-th hatch" /> : <Thumb kind={r.type} file={r.file} frames={r.frames} />}<span className="muse-chip-name">{r.kind==='node'?tParts(r.title):r.title}</span>
    </button>
    {changed && <><i className="muse-dot" /><button className="muse-chip-x" onClick={onRefresh} aria-label={t('原卡改过，把新版放进输入框')} title={t('原卡改过，把新版放进输入框')}><Icon name="refresh" size={12} /></button></>}
  </span>;
}

function linkNames(text: string, refs: ChatRef[], locate: (r: ChatRef) => void): ReactNode[] {
  const names = [...new Set(refs.filter(r => r.kind === 'node').map(r => r.title))].filter(Boolean).sort((a, b) => b.length - a.length);
  if (!names.length) return [text];
  const re = new RegExp('(' + names.map(n => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')', 'g');
  return text.split(re).map((part, i) => {
    const r = names.includes(part) ? refs.find(x => x.title === part) : undefined;
    return r ? <button key={i} className="muse-lk" onClick={() => locate(r)}>{part}</button> : part;
  });
}

export function MusePanel() {
  const { open } = useMuseState();
  const mobile = useMedia('(max-width: 767px)');
  const { path, query } = useRoute();
  const [width, setWidth] = useStore('muse-width', 400);
  const [convId, setConv] = useStore<string | null>('muse-conversation', null);
  // 新对话还没建好时先记在本机；建好后以服务端保存的为准
  const [newMode, setNewMode] = useStore<ChatMode>('muse-new-mode', 'chat');
  const [drafts, setDrafts] = useStore<Record<string, Draft>>('muse-drafts', {});
  const filePicker = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState<string>();
  const [queues, setQueues] = useStore<Record<string, Queued[]>>('muse-queue', {});
  const [sel, setSel] = useState<Selection>({ canvasId: null, ids: [] });
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [editing, setEditing] = useState<string>();
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [browsing,setBrowsing]=useState(false);
  const [search,setSearch]=useState('');
  const [jump,setJump]=useState('');
  const [renaming, setRenaming] = useState(false);
  const [voice, setVoice] = useState<'idle' | 'rec' | 'busy'>('idle');
  const [, tick] = useState(0);
  const [tall, setTall] = useState(false);
  const sending = useRef(false);
  // 私人工作台同步等回复，先把发出的那句留在对话里。
  const [waiting, setWaiting] = useState<{ key: string; text: string }>();
  const ta = useRef<HTMLTextAreaElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const log = useRef<HTMLDivElement>(null);

  const convQuery = useQuery<Conversation[]>(q('conversations'));
  const convs = convQuery.data ?? [];
  const sorted = useMemo(() => [...convs].sort((a, b) => b.updated_at - a.updated_at), [convs]);
  // 刚建好的对话在列表刷新前先用发送结果顶上；列表确实刷新过仍找不到（已删除）才回到新对话
  const [created, setCreated] = useState<Conversation>();
  const conv = convs.find(c => c.id === convId) ?? (created?.id === convId ? created : undefined);
  useEffect(() => {
    if (convId && !convQuery.loading && convQuery.data && !convQuery.data.some(c => c.id === convId) && created?.id !== convId) setConv(() => null);
    if (created && convQuery.data?.some(c => c.id === created.id)) setCreated(undefined);
  }, [convId, convQuery.loading, convQuery.data, created]);
  const mode: ChatMode = !inSpace()&&(conv ? conv.mode : newMode)==='director'?'director':'chat';
  const messagePath=conv?q('messages',{conversation_id:conv.id}):null;
  const messageQuery=useQuery<ChatMessage[]>(messagePath);
  const msgs=messageQuery.data??[];
  const key = conv?.id ?? NEW;
  const draft = drafts[key] ?? { text: '', refs: [] };
  useLayoutEffect(() => {
    const field = ta.current;
    if (!field) return;
    field.style.height = 'auto';
    field.style.height = Math.min(168, field.scrollHeight) + 'px';
  }, [draft.text, open, width]);
  const queue = queues[conv?.id ?? NEW] ?? [];
  // 刚派发的回复还没出现在列表里时也算在忙，避免排队的消息抢跑
  const lastSent = useRef<{owner:string; id:string}>();
  const pending=msgs.find(m=>m.role==='muse'&&m.status==='running');
  const running=!!pending || (lastSent.current?.owner===key && !msgs.some(m=>m.id===lastSent.current?.id));
  const board = useQuery<Canvas>(path[0]==='canvas' && path[1] ? '/api/t/canvases/'+path[1] : null).data;
  const projectId=path[0]==='projects'?path[1]:board?.project_id||undefined;
  const project=useQuery<Project>(projectId?'/api/t/projects/'+projectId:null).data;
  const suggestion=useMemo(()=>directionSuggestion(draft.text,project?.direction),[draft.text,project?.direction]);
  const choiceKey=JSON.stringify([projectId??sel.canvasId,suggestion]);
  const choice=draft.choice?.key===choiceKey?draft.choice:undefined;
  const enabled=choice?.enabled===true;
  const activeCanvas=path[0]==='canvas'?path[1]:undefined;
  // The private editor announces its selection once the graph is ready.
  const canvasQuery = useQuery<CanvasNode[]>(activeCanvas&&(!inSpace()||sel.canvasId===activeCanvas) ? q('canvas_nodes', { canvas_id: activeCanvas }) : null);
  const canvasNodes = canvasQuery.data ?? [];
  const waitingForCanvas=!!activeCanvas&&(sel.canvasId!==activeCanvas||!canvasQuery.data&&!canvasQuery.error);
  const assets = useQuery<Asset[]>(q('assets')).data ?? [];
  const nodeById = useMemo(() => new Map(canvasNodes.map(n => [n.id, n])), [canvasNodes]);

  // 跟随画布选中
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<Selection>).detail;
      setSel(d);
      setDrafts(all => { const cur = all[key]; return cur?.noAuto ? { ...all, [key]: { ...cur, noAuto: false } } : all; });
    };
    window.addEventListener('musepot:selection', on);
    return () => window.removeEventListener('musepot:selection', on);
  }, [key]);
  useEffect(() => {
    // 直接打开画布时，首个选中事件可能早于侧栏订阅。
    if(activeCanvas)window.dispatchEvent(new Event('musepot:read-selection'));
    else setSel({canvasId:null,ids:[]});
  },[activeCanvas]);

  // 等待中：只读轮询任务状态；回来后照样接着显示，不重复派发
  const wasRunning = useRef(new Set<string>());
  useEffect(() => {
    for (const m of msgs) if (m.role === 'muse') {
      if (m.status === 'running') wasRunning.current.add(m.id);
      else if (wasRunning.current.delete(m.id)) {
        markUnread();
        if (!openState) toast(m.status === 'done' ? 'Muse 回复了' : '没收到回复', m.status === 'done' ? undefined : 'err', { label: '查看', fn: () => setMuseOpen(true) });
      }
    }
    if(lastSent.current?.owner===key&&msgs.some(m=>m.id===lastSent.current?.id))lastSent.current=undefined;
  }, [msgs,key]);

  // 等待只取这一条，避免长对话每秒全量传输。换会话时撤销轮询，不取消后台任务。
  useEffect(()=>{
    if(!pending||!messagePath)return;
    const controller=new AbortController();
    let reading=false;
    const timer=setInterval(async()=>{
      if(document.hidden||reading)return;
      reading=true;
      try{
        const row=await api<ChatMessage>('/api/t/messages/'+pending.id,{signal:controller.signal});
        if(controller.signal.aborted)return;
        if(row.deleted_at){invalidate(messagePath);return;}
        mutateCache<ChatMessage>(messagePath,rows=>rows.map(m=>m.id===row.id&&m.status==='running'?row:m));
      }catch{ /* 网络恢复后仍只核对原回复 */ }
      finally{reading=false;}
    },1000);
    return ()=>{clearInterval(timer);controller.abort();};
  },[pending?.id,messagePath]);

  // 排队：上一条回完再派发下一条
  useEffect(() => {
    if (!conv || !messageQuery.data || running || !queue.length || sending.current) return;
    const [next] = queue;
    setQueues(all => ({ ...all, [conv.id]: (all[conv.id] ?? []).filter(x => x.id !== next.id) }));
    void dispatch(next, conv.id);
  }, [conv?.id, running, queue.length, messageQuery.data, sending.current]);

  // 新消息出现时贴底
  // 回复到了（状态变化）也贴底；用户往上翻看时不打扰
  const tail = msgs.map(m => m.id + m.status).join() + '|' + queue.length;
  const pinned = useRef(true);
  useLayoutEffect(() => { pinned.current = true; }, [conv?.id, open]);
  useLayoutEffect(() => { const el = log.current; if (el && pinned.current) el.scrollTop = el.scrollHeight; }, [tail, conv?.id, open]);

  useLayoutEffect(()=>{
    if(!browsing && jump){
      const target=document.getElementById('chat-'+jump);
      target?.scrollIntoView({block:'center'});
      if(!window.matchMedia('(prefers-reduced-motion: reduce)').matches)target?.animate([{background:'var(--edit)'},{background:'transparent'}],{duration:1300});
      pinned.current=false;
      setJump('');
    }else if(!browsing && log.current && pinned.current)log.current.scrollTop=log.current.scrollHeight;
  },[browsing,jump]);
  // 画布把候选拖进来
  useEffect(() => {
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ message: string; index: number | 'take'; canvasId: string; x: number; y: number }>).detail;
      const m = msgs.find(x => x.id === d.message);
      if (m) void place(m, d.index, { canvas_id: d.canvasId, x: d.x, y: d.y });
    };
    window.addEventListener('musepot:drop-candidate', on);
    return () => window.removeEventListener('musepot:drop-candidate', on);
  });

  function setDraft(next: Partial<Draft>) {
    if(next.text!==undefined&&draft.choice&&(!choice||!next.text.trim()))next.choice=undefined;
    setDrafts(all => ({ ...all, [key]: { ...(all[key] ?? { text: '', refs: [] }), ...next } }));
  }

  const autoIds = draft.noAuto || !sel.canvasId ? [] : sel.ids.filter(id => nodeById.has(id));
  const draftRefs: RefIn[] = [...autoIds.map(id => ({ kind: 'node' as const, id })), ...draft.refs.filter(r => !(r.kind === 'node' && autoIds.includes(r.id)))];
  const canSend = uploading !== key && (!!draft.text.trim() || draft.refs.some(r => r.kind === 'upload'));

  async function attach(files: File[]) {
    if (!files.length || uploading) return;
    if (inSpace() && !inPrivateSpace()) return;
    setUploading(key);
    try {
      let slots = 12 - draftRefs.length;
      for (const file of files) {
        if (slots <= 0) { toast('每条消息最多添加 12 项参考', 'err'); break; }
        if (inPrivateSpace() && file.size > (/^(image\/(jpeg|png|webp)|video\/(mp4|webm))$/.test(file.type)?64*1024*1024:192*1024)) {
          toast(t('JPEG、PNG、WebP、MP4、WebM 最大 64 MiB，其他附件最大 192 KiB。'),'err');
          continue;
        }
        if (!file.size || file.size > 200 * 1024 * 1024) {
          toast(file.name + ' · ' + t(file.size ? '单个文件不能超过 200 MiB' : '空文件'), 'err');
          continue;
        }
        try {
          const { id, name, mime } = await uploadFile(file, file.name);
          const ref: RefIn = { kind: 'upload', id, title: name, mime };
          setDrafts(all => {
            const d = all[key] ?? { text: '', refs: [] };
            return { ...all, [key]: { ...d, refs: [...d.refs, ref] } };
          });
          slots--;
        } catch (e) { toast(file.name + ' · ' + t((e as Error).message), 'err'); }
      }
    } finally { setUploading(undefined); }
  }

  async function dispatch(item: Queued, conversation_id: string | null) {
    sending.current = true;
    if (inSpace()) setWaiting({ key: conversation_id ?? NEW, text: item.text });
    try {
      if(inPrivateSpace()&&!await flushAll())throw Error('请先处理未保存的内容');
      const refs=item.refs.map(({kind,id})=>({kind,id}));
      const images=inPrivateSpace()&&refs.length?await chatPreviews(refs):undefined;
      const r = await api<{ conversation: Conversation; messages: ChatMessage[] }>('/api/chat/send', { body: { conversation_id, text: item.text, refs, images, context:item.context, request_id: item.request_id, mode: conversation_id ? undefined : mode } });
      const reply=r.messages.find(m=>m.role==='muse');
      if(reply)lastSent.current={owner:r.conversation.id,id:reply.id};
      if (r.conversation && !conversation_id) {
        // 输入框必须和草稿、队列一起切换，避免下一次输入仍写回临时会话。
        const id = r.conversation.id;
        flushSync(() => {
          setDrafts(all => { const { [NEW]: d, ...rest } = all; return d && !rest[id]?.text ? { ...rest, [id]: d } : rest; });
          setQueues(all => { const { [NEW]: waiting = [], ...rest } = all; return { ...rest, [id]: [...(rest[id] ?? []), ...waiting] }; });
          setCreated(r.conversation);
          setConv(current => current ?? id);
        });
      }
      invalidate('/api/t/messages', '/api/t/conversations');
    } catch (e) {
      const status = (e as { status?: number }).status;
      if (status === 409 && conversation_id && /还没回完/.test((e as Error).message)) {
        setQueues(all => ({ ...all, [conversation_id]: [item, ...(all[conversation_id] ?? [])] }));
      } else {
        toast(t((e as Error).message), 'err');
        setDrafts(all => { const k = conversation_id ?? NEW; const d = all[k] ?? { text: '', refs: [] }; return { ...all, [k]: { ...d, text: d.text || item.text, refs: [...item.refs, ...d.refs] } }; });
      }
    } finally { sending.current = false; setWaiting(undefined); tick(n => n + 1); }
  }

  function send() {
    const text = draft.text.trim() || (inPrivateSpace()?t('请根据附件提供创作建议。'):'');
    if (!canSend) return;
    if (draftRefs.length > 12) { toast('每条消息最多添加 12 项参考', 'err'); return; }
    const context=captureLocation(path,query,autoIds);
    if(enabled&&suggestion)context.useDirection=suggestion;
    const item: Queued = { id: uid(), text, context, refs: draftRefs, request_id: uid() };
    pinned.current = true;
    setDrafts(all => ({ ...all, [key]: { text: '', refs: [] } }));
    if (running || sending.current || queue.length) setQueues(all => ({ ...all, [key]: [...(all[key] ?? []), item] }));
    else void dispatch(item, conv?.id ?? null);
  }

  function withdraw(item: Queued) {
    setQueues(all => ({ ...all, [key]: (all[key] ?? []).filter(x => x.id !== item.id) }));
    if (!draft.text) setDraft({ text: item.text, refs: [...item.refs, ...draft.refs] });
  }

  function locate(canvasId: string | undefined, nodeId: string) {
    if (!canvasId) return;
    if (sel.canvasId === canvasId) window.dispatchEvent(new CustomEvent('musepot:locate', { detail: { canvasId, nodeId } }));
    else nav('/canvas/' + canvasId + '?focus=' + nodeId);
    if (mobile) setTall(false);
  }
  async function locateNode(id: string) {
    const n = await api<CanvasNode>('/api/t/canvas_nodes/' + id).catch(() => undefined);
    if (!n || n.deleted_at) { toast('这张卡已经不在画布上了'); return; }
    locate(n.canvas_id, n.id);
  }
  const [applying,setApplying]=useState<string>();
  async function applyPlan(m:ChatMessage) {
    if(applying)return;
    if(m.applied.plan){
      if(mobile)setMuseOpen(false);
      return locateNode(m.applied.plan);
    }
    setApplying(m.id);
    try {
      if(!await flushAll())return;
      const {node,already}=await api<{node:CanvasNode;already:boolean}>('/api/chat/'+m.id+'/apply-plan',{body:{}});
      invalidate('/api/t/messages','/api/t/canvas_nodes','/api/t/canvas_edges','/api/t/projects','/api/t/canvases');
      const review=!already&&(m.reply?.plan?.kind==='image'||m.reply?.plan?.kind==='video');
      if(mobile)setMuseOpen(false);
      nav('/canvas/'+node.canvas_id+'?focus='+node.id+(review?'&review='+node.id:''));
    } catch(e) {
      invalidate('/api/t/messages');
      toast(t((e as Error).message),'err');
    } finally {setApplying(undefined);}
  }
  function locateRef(r: ChatRef) {
    if (r.kind === 'node') locate(r.canvas_id, r.id);
    else nav('/library?sel=' + r.id);
  }
  function addRef(r: RefIn) {
    if (draftRefs.length >= 12) { toast('每条消息最多添加 12 项参考', 'err'); return; }
    if (!draft.refs.some(x => x.kind === r.kind && x.id === r.id)) setDraft({ refs: [...draft.refs, r] });
    ta.current?.focus();
  }
  function unref(r: RefIn) {
    if (r.kind === 'node' && autoIds.includes(r.id)) setDraft({ noAuto: true, refs: draft.refs.filter(x => x.id !== r.id) });
    else setDraft({ refs: draft.refs.filter(x => !(x.kind === r.kind && x.id === r.id)) });
  }

  // 上画布：文字候选建文本卡；成片（index 为 'take'）建视频卡并把成片挂上去。都只在用户点击或拖放时发生
  async function place(m: ChatMessage, index: number | 'take', at?: { canvas_id: string; x: number; y: number }) {
    const film = index === 'take';
    const k = film ? undefined : m.reply?.candidates[index];
    if (!film && !k) return;
    const hasNodeRef = byId.get(m.reply_to!)?.refs.some(r => r.kind === 'node' && r.canvas_id);
    const where = at ?? (!hasNodeRef && sel.canvasId ? { canvas_id: sel.canvasId } : {});
    const body = film ? where : { index, text: edits[m.id + ':' + index] ?? k!.text, ...where };
    try {
      const r = await api<{ node: CanvasNode; edge: { from_id: string } | null; already: boolean }>('/api/chat/' + m.id + (film ? '/apply-take' : '/apply'), { body });
      invalidate('/api/t/messages', '/api/t/canvas_nodes', '/api/t/canvas_edges', '/api/t/takes');
      if (r.already) { locate(r.node.canvas_id, r.node.id); return; }
      window.dispatchEvent(new CustomEvent('musepot:applied', { detail: { node: r.node, from: r.edge?.from_id } }));
      if (sel.canvasId !== r.node.canvas_id) nav('/canvas/' + r.node.canvas_id + '?focus=' + r.node.id);
      pushUndo('已上画布', async () => {
        await api('/api/chat/' + m.id + (film ? '/unapply-take' : '/unapply'), { body: film ? {} : { index } });
        invalidate('/api/t/messages', '/api/t/canvas_nodes', '/api/t/canvas_edges', '/api/t/takes', '/api/trash');
      });
    } catch (e) { toast(t((e as Error).message), 'err'); }
  }

  async function check(m: ChatMessage) {
    try {
      const r = await api<ChatMessage>('/api/chat/' + m.id + '/check', { body: {} });
      invalidate('/api/t/messages');
      if (r.status === 'failed') toast('原任务还没有结果');
    } catch (e) { toast(t((e as Error).message), 'err'); }
  }
  async function resend(m: ChatMessage) {
    try { await api('/api/chat/' + m.id + '/resend', { body: { request_id: uid() } }); invalidate('/api/t/messages'); }
    catch (e) { toast(t((e as Error).message), 'err'); }
  }

  async function changeMode(next: ChatMode) {
    if (!conv) { setNewMode(() => next); return; }
    try { await api('/api/chat/conversations/' + conv.id + '/mode', { body: { mode: next } }); invalidate('/api/t/conversations'); }
    catch (e) { toast(t((e as Error).message), 'err'); }
  }
  function selectConversation(id:string|null){
    setBrowsing(false);
    setConv(()=>id);
    if(id)invalidate(q('messages',{conversation_id:id}));
  }
  function newConversation() {
    selectConversation(null);
    setTimeout(() => ta.current?.focus());
  }
  async function clearConv(c: Conversation) {
    try {
      const r = await api<{ ids: string[] }>('/api/chat/conversations/' + c.id + '/clear', { body: {} });
      lastSent.current=undefined;
      setQueues(all => ({ ...all, [c.id]: [] }));
      invalidate('/api/t/messages');
      pushUndo('已清空', async () => { await api('/api/chat/conversations/' + c.id + '/unclear', { body: { ids: r.ids } }); invalidate('/api/t/messages'); });
    } catch (e) { toast(t((e as Error).message), 'err'); }
  }
  async function removeConv(c: Conversation) {
    try {
      await api('/api/t/conversations/' + c.id, { method: 'DELETE' });
      setConv(() => null);
      invalidate('/api/t/conversations', '/api/t/messages', '/api/trash');
      pushUndo('对话已删除', async () => { await api('/api/t/conversations/' + c.id + '/restore', { body: {} }); setConv(() => c.id); invalidate('/api/t/conversations', '/api/t/messages', '/api/trash'); });
    } catch (e) { toast(t((e as Error).message), 'err'); }
  }
  async function rename(title: string) {
    setRenaming(false);
    if (!conv || !title.trim() || title.trim() === conv.title) return;
    await api('/api/t/conversations/' + conv.id, { method: 'PATCH', body: { title: title.trim().slice(0, 40) } }).catch(e => toast(t((e as Error).message), 'err'));
    invalidate('/api/t/conversations');
  }

  function refMenu(anchor: DOMRect, at = false) {
    const items: MenuItem[] = [];
    for (const n of canvasNodes) items.push({ label: tParts(n.title) || t('未命名'), icon: n.type === 'edit' ? 'cut' : n.type === 'text' ? 'text' : n.type === 'video' ? 'video' : 'image', fn: () => {
      if (at) setDraft({ text: draft.text.replace(/@$/, '') });
      addRef({ kind: 'node', id: n.id });
    } });
    const lib = assets.slice(-8).reverse();
    if (items.length && lib.length) items.push('sep');
    for (const a of lib) items.push({ label: a.title || t('素材'), icon: 'library', fn: () => {
      if (at) setDraft({ text: draft.text.replace(/@$/, '') });
      addRef({ kind: 'resource', id: a.id });
    } });
    if (!at && (!inSpace() || inPrivateSpace())) {
      if (items.length) items.unshift('sep');
      items.unshift({ label: t('上传文件'), icon: 'share', fn: () => filePicker.current?.click() });
    } else if (!items.length) items.push({ label: t('打开画布或素材库后可添加'), fn: () => {} });
    showMenu({ clientX: anchor.left, clientY: anchor.top - 6, above: true }, items);
  }

  // 语音：沿用记灵感的本机转写，结果写回输入框，不自动发送
  const voiceId = useRef<string>();
  async function voicePart(id: string, audio: Blob, silent: boolean) {
    voiceId.current = id;
    await keepPart(id, audio);
    if (silent) return;
    const index = (await voiceParts(id)).length - 1;
    try {
      const r = await api<{ text: string }>('/api/dictation/' + id + '/' + index, { raw: audio, headers: { 'content-type': 'audio/pcm' }, signal: AbortSignal.timeout(65000) });
      if (r.text?.trim()) setDrafts(all => { const d = all[key] ?? { text: '', refs: [] }; return { ...all, [key]: { ...d, text: (d.text ? d.text + ' ' : '') + r.text.trim() } }; });
    } catch (e) { toast(t((e as Error).message), 'err'); }
  }
  async function voiceFallback(audio: Blob) {
    setVoice('busy');
    try {
      const f = await uploadFile(audio, t('语音') + '.wav');
      const r = await api<{ text: string }>('/api/files/' + f.id + '/transcribe', { body: {} });
      if (r.text?.trim()) setDraft({ text: (draft.text ? draft.text + ' ' : '') + r.text.trim() });
    } catch (e) { toast(t((e as Error).message), 'err'); }
    finally { setVoice('idle'); }
  }
  function voiceEnd() {
    const id = voiceId.current; voiceId.current = undefined;
    if (id) { void api('/api/dictation/' + id, { method: 'DELETE' }).catch(() => {}); void removeParts(id).catch(() => {}); }
    setVoice('idle');
    ta.current?.focus();
  }

  // 拖动左缘改宽度 360–440
  function startResize(e: React.PointerEvent) {
    const x0 = e.clientX, w0 = width;
    const move = (ev: PointerEvent) => setWidth(() => Math.max(360, Math.min(440, w0 + x0 - ev.clientX)));
    const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.dispatchEvent(new Event('resize')); };
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
  }

  if (!open) return mobile ? <button className="muse-fab" aria-label={t('问 Muse')} onClick={() => setMuseOpen(true)}><Icon name="ai" size={20} />{unreadState && <i className="muse-mark" />}</button> : null;

  const editRefs=draftRefs.filter(r=>{
    const n=r.kind==='node'?nodeById.get(r.id):undefined;
    return n&&(n.type==='text'&&!n.data.edit||n.type==='image'||n.type==='video'||n.type==='edit'&&n.data.file&&!n.fileMissing||
      n.type==='generate'&&n.data.file&&!n.fileMissing);
  });

  const chipFor = (r: RefIn, auto: boolean) => {
    if (r.kind === 'upload') return <UploadChip key={r.id} r={r} remove={() => unref(r)} />;
    const n = r.kind === 'node' ? nodeById.get(r.id) : undefined;
    const a = r.kind === 'resource' ? assets.find(x => x.id === r.id) : undefined;
    if (!n && !a) return null;
    const name = n?.title ?? a?.title ?? '';
    return <span key={r.kind + r.id} className={'muse-chip' + (auto ? ' selref' : '')}>
      <button className="muse-chip-main" onClick={() => n ? locate(n.canvas_id, n.id) : nav('/library?sel=' + r.id)} aria-label={t('定位 {name}', { name })}>
        <Thumb kind={n?.type ?? 'asset'} file={n?.type === 'image' ? n.data.file : a?.files[0]} />
        <span className="muse-chip-name">{name}</span></button>
      <button className="muse-chip-x" onClick={() => unref(r)} aria-label={t('去掉 {name}', { name })}><Icon name="close" size={10} /></button>
    </span>;
  };

  const term=search.trim().toLowerCase();
  const matches=browsing?sorted.filter(c=>c.title.toLowerCase().includes(term)):[];
  const hits=browsing&&term?msgs.filter(m=>m.text.toLowerCase().includes(term)).reverse():[];
  const byId=new Map(msgs.map(m=>[m.id,m]));
  const body = browsing ? <section className="muse-history" onKeyDown={e=>{
    if(e.key==='Escape'){e.stopPropagation();setBrowsing(false);}
  }}>
    <header className="muse-head">
      <button className="muse-title" onClick={()=>setBrowsing(false)}><Icon name="down" size={16}/>{t('对话列表')}</button>
      <button className="btn ghost" onClick={newConversation}><Icon name="plus" size={15}/>{t('新对话')}</button>
    </header>
    <label className="mh-search"><Icon name="search" size={16}/>
      <input type="search" placeholder={t('搜索标题或当前对话内容')} aria-label={t('搜索标题或当前对话内容')} value={search} onChange={e=>setSearch(e.target.value)}/>
    </label>
    <div className="mh-scroll">
      {!!hits.length&&<h3>{t('本次对话中的消息')}</h3>}
      {hits.map(m=>{
        const at=Math.max(0,m.text.toLowerCase().indexOf(term)-15);
        return <button key={m.id} className="mh-hit" onClick={()=>{setJump(m.id);setBrowsing(false);}}>
          {at>0?'…':''}{m.text.slice(at,at+90)}</button>;
      })}
      {!!matches.length&&<h3>{t('全部对话')}</h3>}
      {matches.map(c=><button key={c.id} className="mh-row" aria-current={c.id===convId} onClick={()=>selectConversation(c.id)}>
        <span>{c.title}</span><time>{new Date(c.updated_at).toLocaleDateString(getLang(),{month:'short',day:'numeric'})}</time>
        {c.id===convId&&<Icon name="check" size={15}/>}
      </button>)}
      {!hits.length&&!matches.length&&<p>{term?t('未找到相关对话'):t('还没有对话')}</p>}
    </div>
    {conv&&!term&&<footer aria-label={conv.title}>
      <button onClick={()=>{setBrowsing(false);setRenaming(true);}}><Icon name="edit" size={14}/>{t('重命名')}</button>
      <button onClick={()=>{setBrowsing(false);void clearConv(conv);}}>{t('清空')}</button>
      <button onClick={()=>{setBrowsing(false);void removeConv(conv);}}><Icon name="trash" size={14}/>{t('删除')}</button>
    </footer>}
  </section> : <>
    <header className="muse-head">
      {renaming && conv
        ? <input className="muse-rename" autoFocus defaultValue={conv.title} aria-label={t('对话标题')}
            onBlur={e => void rename(e.currentTarget.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur(); if (e.key === 'Escape') { e.stopPropagation(); setRenaming(false); } }} />
        : <button className="muse-title" onClick={()=>{setSearch('');setBrowsing(true);}} aria-label={t('对话列表')}>
            <Pot size={18} cooking={running} /><span className="muse-title-t">{conv ? conv.title : t('新对话')}</span><Icon name="down" size={14} />
          </button>}
      {!inSpace()&&<ModeChip mode={mode} change={m => void changeMode(m)} />}
      <button className="icon-btn" onClick={newConversation} aria-label={t('新对话')} data-tip={t('新对话')}><Icon name="plus" size={16} /></button>
      <button className="icon-btn" onClick={() => setMuseOpen(false)} aria-label={t('收起')} data-tip={t('收起 · Esc')}><Icon name="close" size={16} /></button>
    </header>
    {!msgs.length && !queue.length && waiting?.key !== key
      ? <div className="muse-empty">
          <div className="muse-empty-w"><MusePotMarkSvg height={39} />{t('想聊哪一段？')}</div>
          {inPrivateSpace()&&<span className="sub">{t('试试建卡、改写选中卡或准备图片和视频。每条消息调用一次推理，生成需另行确认。')}</span>}
        </div>
      : <div className="muse-log" role="log" aria-live="polite" ref={log} onScroll={e => { const el = e.currentTarget; pinned.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80; }}>
          {msgs.map(m => {
            if (m.role === 'user') return <div key={m.id} id={'chat-'+m.id} className="muse-u">
              {m.text && <div className="muse-b">{m.text}</div>}
              {m.context?.useDirection&&<span className="sub">{directionName(m.context.useDirection,getLang())}</span>}
              {m.refs.some(r=>r.images?.length)&&<span className="sub">{tn('已随消息发送 {n} 张缩略图',new Set(m.refs.flatMap(r=>r.images??[])).size)}</span>}
              {!!m.refs.length && <div className="muse-refs">{m.refs.map(r => r.kind === 'upload' ? <UploadChip key={r.id} r={r} /> :
                <HistoryChip key={r.kind + r.id} r={r} onLocate={() => locateRef(r)} onRefresh={() => addRef({ kind: r.kind, id: r.id })} />)}</div>}
            </div>;
            const user = byId.get(m.reply_to!);
            const refs = user?.refs ?? [];
            const plan=inPrivateSpace()?m.reply?.plan:undefined;
            if (m.status === 'running' || m.status === 'pending') return <div key={m.id} className="muse-m" title={m.task_id ?? undefined}>
              <Pot cooking /><div className="muse-wait" role="status">{t(m.stage ?? '已收到')}<span className="spinner" aria-hidden="true" /><span className="muse-t">{clock(m.created_at)}</span></div>
            </div>;
            if (m.status === 'failed') return <div key={m.id} className="muse-m fail" title={m.task_id ?? undefined}>
              <Pot /><div className="muse-fail"><span className="muse-err">[!] {t('没收到')}</span>
                <button className="btn" onClick={() => void check(m)}><Icon name="refresh" size={12} />{t('核对')}</button>
                <button className="btn ghost muse-resend" onClick={() => void resend(m)}>{t('重新发送')}</button></div>
            </div>;
            return <div key={m.id} id={'chat-'+m.id} className="muse-m"><Pot /><div className="muse-col">
              {m.text && <div className="muse-tx">{linkNames(m.text, refs, locateRef)}</div>}
              {plan&&<div className="muse-plan">
                <strong>{plan.title}</strong>
                {!m.applied.plan&&<>
                  {plan.kind==='replace'&&<del>{refs.find(r=>r.kind==='node')?.text}</del>}
                  <div className="muse-tx">{plan.kind==='attach'
                    ?t(plan.nodeId?'将「{name}」加入已有节点':'新建{type}卡并加入「{name}」',{name:plan.fileName??plan.content,type:t(plan.media==='video'?'视频':'图片')})
                    :plan.content}</div>
                  {!plan.canvasId&&<small>{t(plan.projectId?'在此项目中新建画布':'新建项目和画布')}</small>}
                  {plan.aspect&&<small>{plan.aspect}{plan.seconds?' · '+plan.seconds+' s':''} · {t('预览后再确认生成')}</small>}
                </>}
                <button className={m.applied.plan?'btn line':'btn primary'} disabled={!!applying} onClick={()=>void applyPlan(m)}>
                  {applying===m.id&&<span className="spinner"/>}
                  {t(m.applied.plan?'定位卡片':plan.kind==='replace'?'确认修改':plan.kind==='text'?'创建文本卡':
                    plan.kind==='attach'?(plan.nodeId?'确认加入节点':plan.media==='video'?'新建视频卡并加入':'新建图片卡并加入'):
                    plan.kind==='image'?'建图片卡并预览':'建视频卡并预览')}
                </button>
              </div>}
              {user?.context&&<AgentActions message={m} context={user.context} locate={locate} close={()=>{if(mobile)setMuseOpen(false);}}/>}
              {m.reply?.edit && <button className="btn" disabled={waitingForCanvas} onClick={()=>{
                const edit=m.reply!.edit!;
                const selected=edit.refs.map(i=>refs[i]);
                if(!sel.canvasId||selected.some(r=>!r||r.canvas_id!==sel.canvasId||nodeById.get(r.id)?.updated_at!==r.version)){
                  toast(t('请回到原画布，核对素材版本'));return;
                }
                askEdit(sel.canvasId,{inputs:selected.map(({id,version})=>({id,version})),prompt:edit.prompt,seconds:edit.seconds,template:edit.template});
                if(mobile)setMuseOpen(false);
              }}>{t('创建剪辑节点')}</button>}
              {(m.reply?.candidates ?? []).map((k, i) => {
                const id = m.id + ':' + i;
                const applied = m.applied?.[i];
                const text = edits[id] ?? k.text;
                return <div key={i} className={'muse-cand' + (applied ? ' done' : '') + (expanded.has(id) || editing === id ? ' open' : '')}
                  draggable={!applied && editing !== id}
                  onDragStart={e => { e.dataTransfer.setData(MUSE_DROP, JSON.stringify({ message: m.id, index: i })); e.dataTransfer.effectAllowed = 'copy'; }}>
                  <span className="muse-capt">{k.label}</span>
                  {applied
                    ? <><span className="muse-stub" /><button className="muse-port" aria-label={t('在画布上，点卡定位')} title={t('在画布上，点卡定位')} onClick={() => void locateNode(applied)}><Icon name="check" size={12} /></button></>
                    : <><button className="muse-port" aria-label={t('上画布')} data-tip={t('上画布 · 或拖到画布')} onClick={() => void place(m, i)}>+</button>
                      <button className="muse-cp icon-btn" aria-label={t('复制')} data-tip={t('复制')} onClick={() => { void navigator.clipboard?.writeText(text).then(() => toast('已复制'), () => toast('复制失败', 'err')); }}><Icon name="copy" size={14} /></button></>}
                  {editing === id
                    ? <textarea className="muse-edit" autoFocus aria-label={t('改一改')} defaultValue={text}
                        onFocus={e => { const el = e.currentTarget; el.style.height = el.scrollHeight + 'px'; el.setSelectionRange(el.value.length, el.value.length); }}
                        onInput={e => { const el = e.currentTarget; el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; }}
                        onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); e.currentTarget.blur(); } }}
                        onBlur={e => { const v = e.currentTarget.value.trim(); setEdits(x => ({ ...x, [id]: v || k.text })); setEditing(undefined); }} />
                    : <div className="muse-body" role="button" tabIndex={0}
                        onClick={() => applied ? void locateNode(applied) : (setEditing(id), setExpanded(s => new Set(s).add(id)))}
                        onKeyDown={e => { if (e.key === 'Enter' && !applied) setEditing(id); }}>
                        <div className="muse-clamp">{text}</div></div>}
                </div>;
              })}
              <GenCards m={m} user={byId.get(m.reply_to!)} place={(x, i) => void place(x, i)} locateNode={id => void locateNode(id)} dropType={MUSE_DROP} />
            </div></div>;
          })}
          {waiting?.key === key && <>
            <div className="muse-u"><div className="muse-b">{waiting.text}</div></div>
            <div className="muse-m"><Pot cooking /><div className="muse-wait" role="status">{t('已收到')}<span className="spinner" aria-hidden="true" /></div></div>
          </>}
          {queue.map(item => <div key={item.id} className="muse-u queued">
            <button className="muse-wd" onClick={() => withdraw(item)} aria-label={t('撤回')} data-tip={t('撤回')}><Icon name="close" size={12} /></button>
            <div className="muse-b">{item.text || item.refs.map(r => r.title).filter(Boolean).join(', ')}</div>
          </div>)}
        </div>}
    <div className={'muse-box' + (voice === 'rec' ? ' rec' : '')} ref={box}
      onDragOver={e => { if (e.dataTransfer.types.includes('application/x-musepot-node') || (inPrivateSpace()&&e.dataTransfer.types.includes('Files'))) { e.preventDefault(); e.currentTarget.classList.add('dropping'); } }}
      onDragLeave={e => e.currentTarget.classList.remove('dropping')}
      onDrop={e => { e.currentTarget.classList.remove('dropping');
        if(inPrivateSpace()&&e.dataTransfer.files.length){e.preventDefault();e.stopPropagation();void attach(Array.from(e.dataTransfer.files));return;}
        const id = e.dataTransfer.getData('application/x-musepot-node'); if (id) { e.preventDefault(); addRef({ kind: 'node', id }); } }}>
      {suggestion&&choice?.enabled!==false&&<div className={'muse-direction'+(enabled?' active':'')}>
        <span aria-live="polite">{directionName(suggestion,getLang())}</span>
        <button aria-pressed={enabled} onClick={()=>{
          setDraft({choice:enabled?undefined:{key:choiceKey,enabled:true}}); ta.current?.focus();
        }}>{enabled?t('本次已启用'):t('本次启用')}</button>
        <button aria-label={t('忽略风格建议')} onClick={()=>{
          setDraft({choice:{key:choiceKey,enabled:false}}); ta.current?.focus();
        }}><Icon name="close" size={14}/></button>
      </div>}
      {inPrivateSpace()&&draftRefs.some(r=>r.kind==='upload'&&!r.mime?.startsWith('image/'))&&<small className="sub">{t('读取文件名和文本前 2000 字，不解读视频或声音。')}</small>}
      {!!draftRefs.length && <div className="muse-chips">
        {autoIds.length > 1
          ? <span className="muse-chip selref"><span className="muse-chip-main"><span className="muse-th md"><Icon name="select" size={12} /></span>{tn('{n} 张', autoIds.length)}</span>
              <button className="muse-chip-x" onClick={() => setDraft({ noAuto: true })} aria-label={t('去掉选中的卡')}><Icon name="close" size={10} /></button></span>
          : autoIds.map(id => chipFor({ kind: 'node', id }, true))}
        {draft.refs.filter(r => !(r.kind === 'node' && autoIds.includes(r.id))).map(r => chipFor(r, false))}
      </div>}
      {inPrivateSpace()&&draftRefs.some(r=>r.kind==='node'?!['text','video'].includes(nodeById.get(r.id)?.type??''):r.kind==='resource'||r.mime?.startsWith('image/'))&&
        <div className="sub">{t('发送时将所选图片的缩略图交给 Muse，最多 4 张。')}</div>}
      {voice === 'busy'
        ? <MusePotLoader label="转写中" />
        : <textarea ref={ta} className="muse-ta" rows={1} value={draft.text} placeholder={t('问 Muse…')} aria-label={t('问 Muse')}
            onChange={e => {
              const v = e.target.value; setDraft({ text: v });
              if (v.endsWith('@') && (e.nativeEvent as InputEvent).data === '@') refMenu(box.current!.getBoundingClientRect(), true);
            }}
            onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && e.keyCode !== 229) { e.preventDefault(); send(); }
              if (e.key === 'ArrowUp' && !draft.text && queue.length) { e.preventDefault(); withdraw(queue[queue.length - 1]); }
              if (e.key === 'Escape') { e.stopPropagation(); e.currentTarget.blur(); }
            }} />}
      <div className="muse-tools">
        <DraftAssistant text={draft.text} projectId={projectId} disabled={voice !== 'idle'} update={text => setDraft({text})} />
        <TemplateButton compact projectId={projectId} canvasEdit={!!activeCanvas}
          onEdit={template=>{
            if(waitingForCanvas||canvasQuery.error){toast(t('请回到原画布，核对素材版本'));return;}
            if(activeCanvas&&sel.canvasId){
              askEdit(sel.canvasId,{inputs:editRefs.map(({id})=>({id})),prompt:draft.text,template});
              if(mobile)setMuseOpen(false);
            }else{
              const intro=t('用已采用的素材创建剪辑草稿');
              const lines=draft.text.split('\n');
              if(lines[0]===intro&&Object.values(editLabels).some(label=>t(label)===lines[1]))lines.splice(0,2);
              setDraft({text:[intro,t(editLabels[template]),lines.join('\n')].filter(Boolean).join('\n')});
              ta.current?.focus();
            }
          }}
          assetIds={draftRefs.filter(r=>r.kind==='resource').map(r=>r.id)}
          scene={path[0] === 'projects' && query.get('mode') === 'shots' ? query.get('scene') || undefined : undefined}
          draft={draft.text} onApply={() => { if (mobile) setMuseOpen(false); }} />
        <input ref={filePicker} aria-label={t('上传文件')} type="file" hidden multiple onChange={e => {
          void attach(Array.from(e.target.files ?? []));
          e.target.value = '';
        }} />
        <button className="icon-btn" aria-label={t('添加参考')} data-tip={t('添加参考 · 或输入 @')} disabled={!!uploading || (key === NEW && sending.current)} onClick={e => refMenu(e.currentTarget.getBoundingClientRect())}>
          {uploading === key ? <span className="spinner" role="status" aria-label={t('正在上传')} /> : <Icon name="plus" size={16} />}
        </button>
        {sel.canvasId && editRefs.some(r=>nodeById.get(r.id)?.type!=='text') &&
          <button className="btn ghost" onClick={()=>{
            const inputs=editRefs.map(({id})=>({id}));
            askEdit(sel.canvasId!,{inputs,prompt:draft.text});
            if(mobile)setMuseOpen(false);
          }}>{t('新建剪辑节点')}</button>}
        <span className="grow" />
        {!inSpace()&&<span className="muse-voice"><VoiceButton busy={voice === 'busy'} begin={() => { setVoice('rec'); return true; }} end={voiceEnd} part={(id, audio, silent) => void voicePart(id, audio, silent)} fallback={audio => void voiceFallback(audio)} /></span>}
        <button className={'muse-send' + (canSend ? '' : ' off')} disabled={!canSend} onClick={send} aria-label={t('发送')} data-tip={t('发送 ⏎ · 换行 ⇧⏎')}><Icon name="up" size={16} /></button>
      </div>
    </div>
  </>;

  if (mobile) return <aside className={'muse-sheet' + (tall ? ' tall' : '')} aria-label={t('问 Muse')}>
    <button className="muse-grab" aria-label={tall ? t('收低') : t('拉高')} onClick={() => setTall(!tall)}><i /></button>
    {body}
  </aside>;
  return <aside className="muse-panel" aria-label={t('问 Muse')} style={{ width }}>
    <div className="muse-resize" onPointerDown={startResize} aria-hidden="true" />
    {body}
  </aside>;
}

