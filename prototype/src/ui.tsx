import { t, tn, locale } from './i18n';
import { revision } from '../../version.json';
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState, type ReactNode, type TextareaHTMLAttributes } from 'react';
import { createPortal } from 'react-dom';
import { useToasts } from './ui-store';
import { getPixelIconRects, PIXEL_ICON_GRIDS } from './PixelIcons';

// ---------- 细线图标 ----------
const P: Record<string, string> = {
  home: 'M4 11l8-6 8 6v8a1 1 0 0 1-1 1h-4v-6h-6v6H5a1 1 0 0 1-1-1z',
  idea: 'M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2V17h5v-1.1c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z',
  folder: 'M3 7a1 1 0 0 1 1-1h5l2 2h8a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z',
  canvas: 'M4 4h6v6H4zM14 14h6v6h-6zM10 7h4a3 3 0 0 1 3 3v4',
  library: 'M4 5h4v14H4zM10 5h4v14h-4zM16 6l3.5-1 3 13.5-3.5 1z',
  plus: 'M12 5v14M5 12h14', search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4', filter: 'M4 6h16M7 12h10M10 18h4',
  list: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01', grid: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  pin: 'M9 4h6l-1 6 3 3H7l3-3zM12 13v7', more: 'M5 12h.01M12 12h.01M19 12h.01', close: 'M6 6l12 12M18 6L6 18', check: 'M5 12l5 5 9-10',
  mic: 'M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3', image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15 9h.01',
  tag: 'M3 12V4h8l9 9-8 8zM7.5 7.5h.01', back: 'M15 5l-7 7 7 7', chevron: 'M9 6l6 6-6 6', down: 'M6 9l6 6 6-6', up: 'M6 15l6-6 6 6',
  ai: 'M12 3l1.8 4.7L18.5 9.5 13.8 11.3 12 16l-1.8-4.7L5.5 9.5l4.7-1.8zM18 15l.8 2.2L21 18l-2.2.8L18 21l-.8-2.2L15 18l2.2-.8z',
  download: 'M12 4v11M7 10l5 5 5-5M5 20h14', share: 'M12 15V3M8 7l4-4 4 4M5 12v7a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-7',
  trash: 'M5 7h14M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3', undo: 'M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3', link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1',
  pause: 'M8 5v14M16 5v14', mute: 'M4 10v4h4l5 4V6L8 10zM16 10l5 5M21 10l-5 5',
  play: 'M7 5l12 7-12 7z', refresh: 'M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7', fit: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  zin: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4M8 11h6M11 8v6', zout: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4M8 11h6',
  focus: 'M12 2v4M2 12h4M12 18v4M18 12h4M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M14 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0', unlink: 'M3 3l18 18M10 6l1-1a5 5 0 0 1 8 7l-1 1M14 18l-1 1a5 5 0 1 1-8-7l1-1', timer: 'M10 2h4M18 6l2-2M12 9v5l3 1M20 14a8 8 0 1 1-16 0 8 8 0 1 1 16 0', drag: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01', merge: 'M6 4v4a6 6 0 0 0 6 6 6 6 0 0 1 6 6v0M18 4v4a6 6 0 0 1-3 5.2',
  text: 'M5 6h14M12 6v13M9 19h6', video: 'M4 6h11v12H4zM15 10l5-3v10l-5-3z', box: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12L4 7.5', bolt: 'M13 3L5 14h6l-1 7 8-11h-6z',
  sidebar: 'M4 5h16v14H4zM9 5v14', star: 'M12 4l2.5 5 5.5.8-4 3.9.9 5.5-4.9-2.6-4.9 2.6.9-5.5-4-3.9 5.5-.8z', archive: 'M4 5h16v4H4zM5 9v10h14V9M10 13h4',
  copy: 'M8 8h11v11H8zM5 16V5h11', edit: 'M4 20h4L19 9l-4-4L4 16zM14 6l4 4', sound: 'M4 10v4h4l5 4V6L8 10zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11',
  stop: 'M7 7h10v10H7z', select: 'M4 4l6 16 2.5-6.5L19 11z',
};
export function Icon({ name, size = 20, stroke = 1.5 }: { name: keyof typeof P | keyof typeof PIXEL_ICON_GRIDS | string; size?: number; stroke?: number }) {
  const rects = getPixelIconRects(String(name));
  if (rects.length) {
    return (
      <svg className="ps-px-icon" width={size} height={size} viewBox="0 0 16 16" fill="currentColor" shapeRendering="crispEdges" aria-hidden="true">
        {rects.map(([x, y, w], i) => <rect key={i} x={x} y={y} width={w} height={1} />)}
      </svg>
    );
  }
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={stroke} strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={P[name] ?? ''} /></svg>;
}

// ---------- 自动扩展文本框 ----------
export function AutoText(props: TextareaHTMLAttributes<HTMLTextAreaElement> & { minRows?: number; tref?: React.Ref<HTMLTextAreaElement> }) {
  const { minRows = 1, tref, className = 'plain', ...rest } = props;
  const ref = useRef<HTMLTextAreaElement | null>(null);
  useLayoutEffect(() => {
    const el = ref.current; if (!el) return;
    el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px';
  }, [props.value]);
  // 宽度变化（旋转、拉窗口、断点切换）时重算高度
  useEffect(() => {
    const el = ref.current; if (!el || typeof ResizeObserver === 'undefined') return;
    let w = el.clientWidth;
    const ro = new ResizeObserver(() => { if (el.clientWidth !== w) { w = el.clientWidth; el.style.height = 'auto'; el.style.height = el.scrollHeight + 'px'; } });
    ro.observe(el); return () => ro.disconnect();
  }, []);
  return <textarea rows={minRows} className={className} {...rest} ref={(el) => { ref.current = el; if (typeof tref === 'function') tref(el); else if (tref) (tref as React.MutableRefObject<HTMLTextAreaElement | null>).current = el; }} />;
}

export function useMedia(query: string) {
  const [m, setM] = useState(() => matchMedia(query).matches);
  useEffect(() => { const mq = matchMedia(query); const f = () => setM(mq.matches); mq.addEventListener('change', f); return () => mq.removeEventListener('change', f); }, [query]);
  return m;
}

// ---------- 底部面板（手机）/ 居中面板（电脑） ----------
export function useModal(open=true) {
  const ref=useRef<HTMLDialogElement>(null);
  useLayoutEffect(()=>{
    const dialog=ref.current;
    if(!open || !dialog)return;
    const origin=document.activeElement;
    dialog.showModal();
    const keepFocus=(event:KeyboardEvent)=>{
      if(event.key!=='Tab')return;
      const controls=Array.from(dialog.querySelectorAll<HTMLElement>(
        'button:enabled,input:enabled,textarea:enabled,select:enabled,a[href],video[controls],summary'
      )).filter(el=>el.tabIndex>=0 && el.getClientRects().length);
      if(!controls.length)return;
      const index=controls.indexOf(document.activeElement as HTMLElement);
      event.preventDefault();
      controls[index<0?0:(index+(event.shiftKey?-1:1)+controls.length)%controls.length].focus();
    };
    dialog.addEventListener('keydown',keepFocus);
    return ()=>{
      dialog.removeEventListener('keydown',keepFocus);
      dialog.close();
      if(origin instanceof HTMLElement && origin.isConnected)origin.focus({preventScroll:true});
    };
  },[open]);
  return ref;
}

export const AboutTools = createContext<ReactNode>(null);

export function AboutButton({ compact = false }: { compact?: boolean }) {
  const tools = useContext(AboutTools);
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return <>
    <button type="button" className="about-button" aria-label={t('关于')} aria-haspopup="dialog"
      data-tip={t('关于')} onClick={() => setOpen(true)}>
      {compact ? <span aria-hidden="true">ⓘ</span> : t('关于')}
    </button>
    <Sheet open={open} onClose={close} label={t('关于')}>
      <div className="about-content">
        <div className="between">
          <h2 className="h2">MusePot v{revision}</h2>
          <button type="button" className="icon-btn" aria-label={t('关闭')} onClick={close}><Icon name="close" /></button>
        </div>
        <div>Created by chora666</div>
        <div>Open Source · MIT License</div>
        <a href="https://github.com/Chora666/musepot" target="_blank" rel="noopener noreferrer">GitHub ↗</a>
        {tools}
      </div>
    </Sheet>
  </>;
}

export function Sheet({ open, onClose, children, wide, label }: { open: boolean; onClose: () => void; children: ReactNode; wide?: boolean; label?: string }) {
  const ref=useModal(open);
  if (!open) return null;
  return createPortal(<dialog className="sheet-root" aria-label={label} ref={ref}
    onCancel={e=>{e.preventDefault();e.stopPropagation();onClose();}} onClick={e=>{if(e.target===ref.current)onClose();}}>
    <div className={'sheet' + (wide ? ' wide' : '')}>{children}</div>
  </dialog>,document.body);
}

// The space's frame blocks the browser's own confirm box: it answers "no" without showing.
let openAsk: ((q: { text: string; action: string; done: (yes: boolean) => void } | null) => void) | null = null;
export const ask = (text: string, action: string) => new Promise<boolean>(done => openAsk ? openAsk({ text, action, done }) : done(false));
export function AskHost() {
  const [q, setQ] = useState<Parameters<NonNullable<typeof openAsk>>[0]>(null);
  openAsk = setQ;
  const answer = (yes: boolean) => { setQ(null); q?.done(yes); };
  return <Sheet open={!!q} onClose={() => answer(false)} label={q?.action}>
    <p>{q?.text}</p>
    <div className="row wrap" style={{ justifyContent: 'flex-end' }}>
      <button className="btn" onClick={() => answer(false)}>{t('取消')}</button>
      <button className="btn danger" onClick={() => answer(true)}>{q?.action}</button>
    </div>
  </Sheet>;
}

// ---------- 菜单（右键 / 更多） ----------
export type MenuItem = { label: string; icon?: string; fn: () => void; danger?: boolean } | 'sep';
type MenuState = { x: number; y: number; above?: boolean; items: MenuItem[] };
let openMenu: ((m: MenuState | null) => void) | null = null;
export function showMenu(e: { clientX: number; clientY: number; above?: boolean; preventDefault?: () => void; stopPropagation?: () => void }, items: MenuItem[]) {
  e.preventDefault?.(); e.stopPropagation?.();
  openMenu?.({ x: e.clientX, y: e.clientY, above:e.above, items });
}
export function MenuHost() {
  const [m, setM] = useState<MenuState | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState({ left: 0, top: 0 });
  const origin = useRef<HTMLElement | null>(null);
  openMenu = setM;
  useLayoutEffect(() => {
    if (!m || !ref.current) return;
    origin.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    ref.current.querySelector('button')?.focus({ preventScroll:true });
    const r = ref.current.getBoundingClientRect();
    setPos({ left: Math.max(8, Math.min(m.x, innerWidth - r.width - 8)), top: Math.max(8, Math.min(m.above ? m.y - r.height : m.y, innerHeight - r.height - 8)) });
  }, [m]);
  useEffect(() => {
    if (!m) return;
    const close = (e:Event) => { if (!ref.current?.contains(e.target as Node)) setM(null); };
    window.addEventListener('focusin',close);
    const t = setTimeout(() => { window.addEventListener('pointerdown', close); window.addEventListener('scroll', close, true); });
    return () => { clearTimeout(t); window.removeEventListener('focusin',close); window.removeEventListener('pointerdown', close); window.removeEventListener('scroll', close, true); };
  }, [m]);
  if (!m) return null;
  return createPortal(
    <div className="menu" ref={ref} style={m.above ? {...pos, maxHeight: Math.max(96, m.y - 8), overflowY: 'auto', maxWidth: 'calc(100vw - 16px)', overflowWrap: 'anywhere'} : pos} onKeyDown={e=>{
      if(e.key==='Escape'){ e.stopPropagation();setM(null);origin.current?.focus({preventScroll:true}); }
    }} onPointerDown={(e) => e.stopPropagation()}>
      {m.items.map((it, i) => it === 'sep' ? <hr key={i} /> : (
        <button key={i} className={it.danger ? 'btn danger' : ''} onClick={() => { setM(null); it.fn(); }}>{it.icon && <Icon name={it.icon} size={16} />}{t(it.label)}</button>
      ))}
    </div>, document.body);
}
export function MoreButton({ items, label = '更多' }: { items: () => MenuItem[]; label?: string }) {
  return <button className="icon-btn more-btn" aria-label={t(label)} onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); showMenu({ clientX: r.left, clientY: r.bottom + 4, stopPropagation: () => e.stopPropagation() }, items()); }}><Icon name="more" /></button>;
}

export function Toasts() {
  const ts = useToasts();
  return createPortal(<div className="toasts">{ts.map((x) => <div key={x.id} className={'toast' + (x.kind === 'err' ? ' err' : '')}><span>{t(x.text)}</span>{x.action && <button onClick={x.action.fn}>{t(x.action.label)}</button>}</div>)}</div>, document.body);
}

export function GenerationChoice({label,value,options,onChange}:{
  label:string;value:string;options:string[];onChange:(value:string)=>void
}) {
  return <label className="generation-choice">
    <select aria-label={t(label)} value={value} onChange={e=>onChange(e.target.value)}>
      {options.map(option=><option key={option} value={option}>{t(option)}</option>)}
    </select>
    <Icon name="down" size={14}/>
  </label>;
}

export function Select({ value, options, onChange, bare, label }: { value: string; options: (string | [string, string])[]; onChange: (v: string) => void; bare?: boolean; label?: string }) {
  return <select aria-label={label && t(label)} className={'select' + (bare ? ' bare' : '')} value={value} onChange={(e) => onChange(e.target.value)}>
    {options.map((o) => { const [v, l] = Array.isArray(o) ? o : [o, o]; return <option key={v} value={v}>{t(l)}</option>; })}
  </select>;
}

export function timeAgo(ts: number) {
  const s = (Date.now() - ts) / 1000;
  if (s < 60) return t('刚刚'); if (s < 3600) return tn('{n} 分钟前', Math.floor(s / 60)); if (s < 86400) return tn('{n} 小时前', Math.floor(s / 3600));
  if (s < 86400 * 7) return tn('{n} 天前', Math.floor(s / 86400));
  return new Date(ts).toLocaleDateString(locale(), { month: 'long', day: 'numeric' });
}

const volatileKeys=new Set<string>();
export function unsavedLocal(){return volatileKeys.size>0;}
export function readLocal<T>(key:string,init:T):T {
  try {return JSON.parse(localStorage.getItem(key)??'null')??init;}catch{return init;}
}
export function useLocal<T>(key: string, init: T): [T, (v: T) => void] {
  const [v,setV]=useState<T>(()=>readLocal(key,init));
  return [v,(next:T)=>{
    setV(next);
    try { localStorage.setItem(key,JSON.stringify(next)); volatileKeys.delete(key); }
    catch { volatileKeys.add(key); }
  }];
}
