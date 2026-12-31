import { t } from './i18n';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useMobileEditing } from './mobile';
import { flushAll, SaveIssues } from './drafts';
import { useRoute, nav } from './router';
import { AboutButton, AskHost, Icon, MenuHost, Sheet, Toasts, useLocal, useMedia, unsavedLocal } from './ui';
import { AiHost } from './ai';
import { PickerHost } from './pickers';
import { CategoryEditorHost } from './categories';
import { undoLast, toast } from './ui-store';
import { QuickCapture } from './pages/QuickCapture';
import { Home } from './pages/Home';
import { Ideas } from './pages/Ideas';
import { Projects } from './pages/Projects';
import { ProjectPage } from './pages/Project';
import { CanvasList, CanvasPage } from './pages/Canvas';
import { Library } from './pages/Library';
import { MusePotDotGrid, MusePotLogoSvg, MusePotSkinSwitch, useMusePotTheme } from './MusePot';
import { MuseNavItem, MusePanel, toggleMuse } from './Muse';

const NAV = [['/', 'home', '工作台'], ['/projects', 'folder', '项目'], ['/library', 'library', '素材库']] as const;

const isEditable = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(t.tagName));

export function App() {
  useMobileEditing();
  const { skin, setSkin } = useMusePotTheme();
  const { path, hash, query } = useRoute();
  const [capture, setCapture] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const shortcutRef = useRef<HTMLDivElement>(null);
  // null = 跟随屏幕（平板收起、电脑展开）；手动切换后记住
  const [collapsedPref, setCollapsed] = useLocal<boolean | null>('sidebar-collapsed', null);
  const tablet = useMedia('(max-width: 1023px)');
  const main = useRef<HTMLElement>(null);
  const section = path[0] === 'ideas' ? '/library' : path[0] === 'canvas' ? '/projects' : '/' + (path[0] ?? '');
  const fullBleed = path[0] === 'canvas' && !!path[1];
  const isHome = !['ideas', 'projects', 'canvas', 'library'].includes(path[0] ?? '');
  const [canvasExpanded,expandCanvas]=useState(false);
  useEffect(()=>expandCanvas(false),[fullBleed,path[1]]);
  const collapsed = fullBleed ? !canvasExpanded : collapsedPref ?? tablet;
  useEffect(() => { if (collapsed) setShortcutsOpen(false); }, [collapsed]);
  useEffect(() => {
    if (!shortcutsOpen) return;
    const onDown = (e: PointerEvent) => {
      if (!shortcutRef.current?.contains(e.target as Node)) setShortcutsOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShortcutsOpen(false);
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [shortcutsOpen]);

  function captureIdea() {
    const field = main.current?.querySelector<HTMLTextAreaElement>('.home-capture textarea');
    if (field) field.focus();
    else setCapture(true);
  }

  // 全局快捷键
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (document.querySelector('dialog:modal')) {
        if(mod&&e.key.toLowerCase()==='s')e.preventDefault();
        return;
      }
      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        if (e.target instanceof Element && e.target.closest('.capture-box')) {
          toast(t('快速捕捉请点保存或按 ⌘↩'));
        } else void flushAll().then(ok => {
          if(!ok)return;
          if(unsavedLocal())toast(t('无法保存到本机'),'err');
          else toast(t(document.querySelector('.quick-gen')?'已存本机':'已保存'),undefined,undefined,1300);
        });
        return;
      }
      if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); nav('/ideas'); setTimeout(() => window.dispatchEvent(new Event('studio:search')), 50); return; }
      if (isEditable(e.target)) return;
      if (mod && e.key.toLowerCase() === 'z' && !e.shiftKey) { e.preventDefault(); undoLast(); return; }
      if (mod || e.altKey) return;
      if (e.key === 'n') { e.preventDefault(); captureIdea(); }
      if (e.key === 'm') { e.preventDefault(); toggleMuse(); }
      if (e.key === '/') { e.preventDefault(); nav('/ideas'); setTimeout(() => window.dispatchEvent(new Event('studio:search')), 50); }
    };
    window.addEventListener('keydown', k);
    window.addEventListener('studio:capture', captureIdea);
    return () => {
      window.removeEventListener('keydown', k);
      window.removeEventListener('studio:capture', captureIdea);
    };
  }, []);

  // 返回时保留滚动位置（按路径记忆，含旋转/窗口变化后）
  const pathKey = path.join('/') + (path[0] === 'projects' && query.has('mode') ? '?' + query.get('mode') + ':' + (query.get('scene') ?? '') : '');
  const targeted = query.has('resume') || query.has('at');
  useLayoutEffect(() => {
    const el = main.current; if (!el) return;
    if (targeted) return;
    const saved = Number(sessionStorage.getItem('scroll:' + pathKey) ?? 0);
    let tries = 0, frame = 0;
    const restore = () => { el.scrollTop = saved; if (el.scrollTop < saved - 2 && tries++ < 20) frame = requestAnimationFrame(restore); };
    restore();
    const onScroll = () => sessionStorage.setItem('scroll:' + pathKey, String(el.scrollTop));
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => { cancelAnimationFrame(frame); el.removeEventListener('scroll', onScroll); };
  }, [pathKey, targeted]);

  let page;
  if (path[0] === 'ideas') page = <Ideas />;
  else if (path[0] === 'projects' && path[1]) page = <ProjectPage key={path[1]} id={path[1]} tab={path[2] ?? 'home'} />;
  else if (path[0] === 'projects') page = <Projects />;
  else if (path[0] === 'canvas' && path[1]) page = <CanvasPage key={path[1]} id={path[1]} />;
  else if (path[0] === 'canvas') page = <CanvasList />;
  else if (path[0] === 'library') page = <Library />;
  else page = <Home />;

  return (
    <div className={'app' + (collapsed ? ' collapsed' : ' expanded')} data-hash={hash}>
      {!fullBleed && <MusePotDotGrid variant={isHome ? 'home' : 'page'} skin={skin} />}
      <nav className="sidebar" aria-label={t('主导航')}>
        <div className="brand"><span className="musepot-sidebar-brand"><MusePotLogoSvg height={24} /></span><button className="icon-btn" onClick={() => {
          if(fullBleed)expandCanvas(collapsed);
          else setCollapsed(!collapsed);
        }} aria-label={t('切换侧栏')} aria-expanded={!collapsed} title={collapsed?undefined:t('收起侧栏')} data-tip={t('展开侧栏')}><Icon name="sidebar" size={18} /></button></div>
        {NAV.map(([to, icon, label]) => (
          <button key={to} className={'item' + (section === to ? ' on' : '')} onClick={() => nav(to)} aria-label={t(label)} data-tip={t(label)}><Icon name={icon} size={22} stroke={1.8} /><span className="label">{t(label)}</span></button>
        ))}
        <button className="item capture" aria-label={t('记灵感')} onClick={captureIdea} data-tip={t('记灵感')}><Icon name="edit" /><span className="label">{t('记灵感')}</span><kbd>N</kbd></button>
        <MuseNavItem />
        <div className="grow" />
        <div className="musepot-sidebar-foot">
          <MusePotSkinSwitch skin={skin} onChange={setSkin} compact={collapsed} />
          <AboutButton compact={collapsed} />
          {!collapsed && (
            <div className="musepot-shortcut-wrap" ref={shortcutRef}>
              <button
                type="button"
                className={'musepot-shortcut-btn' + (shortcutsOpen ? ' on' : '')}
                aria-label={t('快捷键说明')}
                aria-expanded={shortcutsOpen}
                title={t('快捷键')}
                onClick={() => setShortcutsOpen(v => !v)}
              >
                <Icon name="keyboard" size={16} />
              </button>
              {shortcutsOpen && (
                <div className="musepot-shortcut-pop" role="dialog" aria-label={t('快捷键')}>
                  <div className="ps-key-row"><span>{t('搜索')}</span><span><kbd>/</kbd> <kbd>⌘K</kbd></span></div>
                  <div className="ps-key-row"><span>{t('记灵感')}</span><span><kbd>N</kbd></span></div>
                  <div className="ps-key-row"><span>{t('问 Muse')}</span><span><kbd>M</kbd></span></div>
                  <div className="ps-key-row"><span>{t('保存')}</span><span><kbd>⌘S</kbd></span></div>
                  <div className="ps-key-row"><span>{t('撤销')}</span><span><kbd>⌘Z</kbd></span></div>
                </div>
              )}
            </div>
          )}
        </div>
      </nav>
      <main className={'main' + (fullBleed ? ' full' : '')} ref={main}>{page}</main>
      <nav className="bottom-nav" aria-label={t('底部导航')}>
        {NAV.map(([to, icon, label]) => <button key={to} className={section === to ? 'on' : ''} onClick={() => nav(to)}><Icon name={icon} size={22} stroke={1.8} />{t(label)}</button>)}
      </nav>
      {/* 放在底栏之后：styles.css 用 .main.full + .bottom-nav 在画布内隐藏底栏 */}
      <MusePanel />
      <Sheet open={capture} onClose={() => setCapture(false)}>
        <QuickCapture autoFocus onSaved={() => setCapture(false)} />
      </Sheet>
      <AiHost />
      <PickerHost />
      <CategoryEditorHost />
      <MenuHost />
      <SaveIssues />
      <AskHost />
      <Toasts />
    </div>
  );
}
