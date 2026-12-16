import { useSyncExternalStore } from 'react';
import { inSpace } from './transport';

const subs = new Set<() => void>();
window.addEventListener('hashchange', () => subs.forEach((s) => s()));
let route = '/';
let canvasReturn: string | undefined;
export const getHash = () => inSpace() ? route : location.hash.slice(1) || '/';

export function useRoute() {
  const hash = useSyncExternalStore((s) => { subs.add(s); return () => subs.delete(s); }, getHash);
  const [p, qs = ''] = hash.split('?');
  const steps = inSpace() ? 0 : history.state?.canvasSteps;
  const backToCanvas = inSpace() && canvasReturn ? () => {
    if (hash === getHash() && canvasReturn) nav(canvasReturn, true);
  } : steps > 0 ? () => { if (hash === getHash()) history.go(-steps); } : undefined;
  return { path: p.split('/').filter(Boolean), query: new URLSearchParams(qs), hash, backToCanvas };
}
export function nav(to: string, replace = false) {
  // 只在本次画布 → 项目访问中记录距离。换标签替换当前项，跨页跳转才增加一步。
  const project = to.match(/^\/projects\/([^/?]+)/)?.[1];
  const current = getHash();
  const fromCanvas = project && !replace && /^\/canvas\/[^/?]+/.test(current);
  const sameProject = project && current.match(/^\/projects\/([^/?]+)/)?.[1] === project;
  if (inSpace()) {
    canvasReturn = fromCanvas ? current : sameProject ? canvasReturn : undefined;
    route = to;
    subs.forEach(s => s());
    return;
  }
  const steps = sameProject && history.state?.canvasSteps;
  if (fromCanvas || steps || replace) {
    const state = fromCanvas ? { canvasSteps: 1 } : steps ? { canvasSteps: steps + (replace ? 0 : 1) } : null;
    if (replace) history.replaceState(state, '', '#' + to);
    else history.pushState(state, '', '#' + to);
    subs.forEach((s) => s());
  } else location.hash = to;
}
/** 修改当前路由的查询参数（默认 replace，不污染历史） */
export function setQuery(patch: Record<string, string | null>, push = false) {
  const [p, qs = ''] = getHash().split('?');
  const sp = new URLSearchParams(qs);
  for (const [k, v] of Object.entries(patch)) v == null ? sp.delete(k) : sp.set(k, v);
  const s = sp.toString();
  nav(p + (s ? '?' + s : ''), !push);
}
