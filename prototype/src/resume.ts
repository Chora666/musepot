import { request as fetch } from './transport';
import { useLayoutEffect } from 'react';
import type { Project, ResumePoint } from '../shared/model';
import { mutateCache, refreshProjects } from './api';
import { revealCaret } from './mobile';
import { tParts } from './i18n';

const names: Record<string, string> = { overview: '概览', board: '灵感板', story: '故事', outline: '大纲', script: '自由剧本', shots: '分镜', bible: '设定', canvas: '画布' };
const key = (id: string) => 'musepot:position:' + id;

export function position(id: string, remote?: ResumePoint | null): ResumePoint | undefined {
  try {
    const local = JSON.parse(localStorage.getItem(key(id)) ?? 'null');
    if (local && local.time > (remote?.time ?? 0)) return local;
  } catch { /* 仍可使用服务器位置 */ }
  return remote ?? undefined;
}

export const lastOpened = (p: Project) => Math.max(p.last_opened_at ?? 0, position(p.id, p.resume)?.time ?? 0) || p.created_at;
export function resumeLabel(p:Project, short=false) {
  const point=position(p.id,p.resume);
  const raw=point?.label || names[point?.tab??''] || p.type;
  return tParts(short?raw.replace(/^分镜 · /,''):raw);
}

export function shotsLink(project: string, scene = '') {
  return `/projects/${project}/script?mode=shots` + (scene ? '&scene=' + encodeURIComponent(scene) : '');
}

export function resumeLink(p: Project) {
  const pos = position(p.id, p.resume);
  const base = '/projects/' + p.id;
  if (!pos || !Object.hasOwn(names, pos.tab)) return shotsLink(p.id);
  if (pos.tab === 'canvas' && pos.canvas) return '/canvas/' + pos.canvas + '?from=' + encodeURIComponent(p.id) + (pos.back?'&back='+encodeURIComponent(pos.back):'');
  const query = new URLSearchParams({ resume: '1' });
  if (pos.tab === 'shots') {
    query.set('mode', 'shots');
    if (pos.scene) query.set('scene', pos.scene);
  }
  return base + '/' + (pos.tab === 'shots' ? 'script' : pos.tab) + '?' + query;
}

// 滚动和选区变化只发送最后一次位置，离开页面时立即发出尚未同步的记录。
const timers = new Map<string, number>();
export function remember(id: string, point: Omit<ResumePoint, 'time'>) {
  const data = JSON.stringify({ ...point, time: Date.now() });
  try { localStorage.setItem(key(id), data); } catch { /* 继续同步到项目库 */ }
  clearTimeout(timers.get(id));
  timers.set(id, window.setTimeout(() => sendPosition(id, data), 450));
}
function sendPosition(id: string, data: string) {
  clearTimeout(timers.get(id));
  timers.delete(id);
  void fetch('/api/projects/' + id + '/position', { method: 'POST', body: data, keepalive: true })
    .then(response => response.text())
    .catch(() => { /* 断网时保留本机位置 */ });
}
export function flushPosition(id: string) {
  if (!timers.has(id)) return;
  try {
    const data = localStorage.getItem(key(id));
    if (data) sendPosition(id, data);
  } catch { /* 保留原定时器 */ }
}
const flushPositions = () => timers.forEach((_, id) => flushPosition(id));
window.addEventListener('pagehide', flushPositions);
document.addEventListener('visibilitychange', () => { if (document.hidden) flushPositions(); });
export function useRecentProjects() {
  useLayoutEffect(refreshProjects, []);
}

export function useProjectPosition(project: Project | undefined, tab: string, query: URLSearchParams) {
  const id = project?.id;
  const mode = tab === 'script' && query.get('mode') === 'shots' ? 'shots' : tab;
  const scene = query.get('scene') || undefined;
  const at = query.get('at');
  const resume = query.has('resume');
  useLayoutEffect(() => {
    if (!id || !project || project.deleted_at) return;
    if (tab === 'home' || tab === 'canvases') {
      // 打开项目也更新首页顺序，保留上次创作的页签、镜号与光标。
      const time = Date.now();
      mutateCache<Project>('/api/t/projects', rows => rows.map(p => p.id === id ? { ...p, last_opened_at: time } : p));
      flushPosition(id);
      sendPosition(id, JSON.stringify({ tab, time }));
      return;
    }
    const main = document.querySelector('main')!;
    const previous = resume ? position(id, project.resume) : undefined;
    let point: Omit<ResumePoint, 'time'> = previous?.tab === mode ? { ...previous } : { tab: mode, scene };
    let restoring = !!(at || previous);
    function save() {
      if (restoring) return;
      const focus = main.querySelector('.focus-mode');
      if(mode==='shots') {
        const row=main.querySelector<HTMLElement>('.v-shot.current');
        if(row && row.dataset.row!==point.row)point={tab:mode,scene,row:row.dataset.row};
        const name=row?.querySelector('.v-toggle')?.textContent;
        point.label=name?'分镜 · '+name:'分镜';
      }
      point = { ...point, scroll: (focus ?? main).scrollTop, focus: !!focus };
      remember(id!, point);
    }
    function edit(event: Event) {
      if (restoring && event.type === 'focusin') return;
      const field = event.target;
      if (!(field instanceof HTMLTextAreaElement || field instanceof HTMLInputElement) || !field.dataset.field) return;
      restoring = false;
      point = { tab: mode, scene, row: field.closest<HTMLElement>('[data-row]')?.dataset.row,
        field: field.dataset.field, start: field.selectionStart ?? 0, end: field.selectionEnd ?? 0 };
      save();
    }
    function scroll(event: Event) {
      if (event.target === main || (event.target as Element).classList?.contains('focus-mode')) save();
    }
    function restore() {
      if (!restoring) return;
      const row = at || point.row;
      const section = row ? main.querySelector<HTMLElement>('[data-row="' + CSS.escape(row) + '"]') : main;
      if (!section) return;
      const field = point.field && section.querySelector<HTMLInputElement | HTMLTextAreaElement>('[data-field="' + CSS.escape(point.field) + '"]');
      const area = main.querySelector('.focus-mode') ?? main;
      area.scrollTop = point.scroll ?? 0;
      if (field) {
        const advanced = field.closest('details');
        if (advanced) advanced.open = true;
        field.focus({ preventScroll: true });
        field.setSelectionRange(point.start ?? 0, point.end ?? point.start ?? 0);
        revealCaret(field);
      } else if (row) {
        section.scrollIntoView({ block: 'center' });
      }
      restoring = false;
      if (at) point = { tab: mode, scene, row: at };
      save();
    }
    const observer = new MutationObserver(()=>{
      if(restoring)restore();
      else if(mode==='shots'&&main.querySelector('.v-shot.current'))save();
    });
    if(mode==='shots')observer.observe(main,{childList:true,subtree:true,attributes:true,attributeFilter:['aria-expanded']});
    if (restoring) {
      if(mode!=='shots')observer.observe(main, { childList: true, subtree: true });
      restore();
    } else save();
    const timeout = window.setTimeout(() => {
      if(mode!=='shots')observer.disconnect();
      if (restoring) { restoring = false; point = { tab: mode, scene }; save(); }
    }, 2500);
    for (const name of ['focusin', 'input', 'select']) main.addEventListener(name, edit);
    main.addEventListener('scroll', scroll, true);
    return () => {
      clearTimeout(timeout);
      observer.disconnect();
      for (const name of ['focusin', 'input', 'select']) main.removeEventListener(name, edit);
      main.removeEventListener('scroll', scroll, true);
      flushPosition(id!);
    };
  }, [id, mode, scene, at, resume]);
}
