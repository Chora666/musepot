import { inSpace, request as fetch, type UploadProgress } from './transport';
import { t } from './i18n';
import { useEffect, useSyncExternalStore } from 'react';
import { flushAll } from './drafts';
import type { RowMap, TableName } from '../shared/model';
import { toast, pushUndo } from './ui-store';

export const dataChanged = () => window.dispatchEvent(new Event('studio:changed'));

export class ApiError extends Error { constructor(msg: string, public status: number) { super(msg); } }

const inputWrites = new Set<Promise<unknown>>();
export function trackInput(operation:Promise<unknown>){
  inputWrites.add(operation);
  const clear=()=>inputWrites.delete(operation);
  operation.then(clear,clear);
}
export async function inputsSaved() {
  try {
    while(inputWrites.size) await Promise.all(inputWrites);
    return true;
  } catch { return false; }
}

export function api<T = unknown>(path: string, init: Parameters<typeof request>[1] = {}) {
  const operation=request<T>(path,init);
  if ((init.body!==undefined || init.method==='DELETE') &&
      (path.startsWith('/api/t/canvas_edges') || /^\/api\/canvas\/[^/]+\/(inputs|expand|extend|nodes|retarget)$/.test(path))) {
    trackInput(operation);
  }
  return operation;
}

async function request<T = unknown>(path: string, init: { method?: string; body?: unknown; raw?: BodyInit; headers?: Record<string, string>; signal?: AbortSignal; onProgress?:UploadProgress } = {}): Promise<T> {
  const res = await fetch(path, {
    onProgress: init.onProgress,
    signal: init.method === 'PATCH' ? AbortSignal.timeout(20000) : init.signal,
    method: init.method ?? (init.body !== undefined || init.raw ? 'POST' : 'GET'),
    headers: init.raw ? init.headers : init.body !== undefined ? { 'content-type': 'application/json' } : undefined,
    body: init.raw ?? (init.body !== undefined ? JSON.stringify(init.body) : undefined),
  });
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw new ApiError(data?.error ?? t('请求失败 {status}', { status: res.status }), res.status);
  if (path !== '/api/ai' && (init.body !== undefined || init.raw || init.method === 'DELETE')) dataChanged();
  return data as T;
}

// ---------- 极简查询缓存 ----------
type Entry = { primed?:boolean; stale?: boolean; interrupted?:boolean; data?: unknown; error?: string; status?:number; loading: boolean; subs: number };
const cache = new Map<string, Entry>();
// Seed the same cache as useQuery. No background writes or media downloads during launch.
export async function warmStart(keys:string[],signal:AbortSignal) {
  const results=await Promise.all(keys.map(async key=>{
    try {return {key,data:await api(key,{signal})};}
    catch(e){
      // Missing/deleted deep links still need the normal page's back navigation.
      if(e instanceof ApiError&&e.status===404&&key.split('/').length===5)return;
      throw e;
    }
  }));
  if(signal.aborted)return;
  for(const entry of results)if(entry&&!cache.has(entry.key))
    cache.set(entry.key,{data:entry.data,loading:false,subs:0,primed:true});
}
export function refreshProjects(){
  if(!cache.get('/api/t/projects')?.primed)invalidate('/api/t/projects');
}
let version = 0;
const listeners = new Set<() => void>();
const emit = () => { version++; listeners.forEach((l) => l()); };
const subscribe = (l: () => void) => { listeners.add(l); return () => listeners.delete(l); };

async function load(key: string) {
  const e: Entry = cache.get(key) ?? { loading: false, subs: 0 };
  cache.set(key, e);
  if (e.loading) { e.stale = true; return; }
  e.loading = true;
  do {
    e.stale = false;
    e.interrupted = false;
    try {
      const result = await api(key);
      if (!e.stale) { e.data = result; e.error = undefined; e.status=undefined; }
    } catch (err) {
      e.interrupted=err instanceof DOMException&&err.name==='ConnectionInterrupted';
      e.error = (err as Error)?.message||'Read failed';
      e.status=err instanceof ApiError?err.status:undefined;
    }
  } while (e.stale && e.subs > 0);
  e.loading = false;
  emit();
}

export function retryInterrupted(){
  for(const [key,e] of cache)if(e.interrupted&&e.subs>0)retryRead(key);
}

export function retryRead(key:string){
  const e=cache.get(key);
  if(!e||e.loading)return;
  e.error=undefined;
  e.status=undefined;
  void load(key);
  emit();
}

export function useQuery<T>(key: string | null): { data: T | undefined; error?: string; status?:number; loading: boolean } {
  useSyncExternalStore(subscribe, () => version);
  useEffect(() => {
    if (!key) return;
    const e = cache.get(key);
    if (!e || (e.data === undefined&&!e.loading)) void load(key);
    const entry = cache.get(key)!; entry.primed=false; entry.subs++;
    return () => { entry.subs--; };
  }, [key]);
  const e = key ? cache.get(key) : undefined;
  return { data: e?.data as T | undefined, error: e?.error, status:e?.status, loading: !e || e.loading };
}

/** 让匹配前缀的查询重新拉取（有订阅者的立即拉，其余作废） */
export function invalidate(...prefixes: string[]) {
  refreshQueries(prefixes,false);
}
function refreshQueries(prefixes:string[],background:boolean) {
  for (const [k, e] of cache) {
    if (!prefixes.some((p) => k.startsWith(p))) continue;
    // Focus and reconnect must not extend a private read or dismiss its retry prompt.
    if (background && inSpace() && e.subs > 0 && (e.loading || e.data === undefined)) continue;
    if (e.subs > 0) void load(k); else cache.delete(k);
  }
}
/** 乐观更新缓存中的列表 */
export function mutateCache<T>(prefix: string, fn: (rows: T[]) => T[]) {
  for (const [k, e] of cache) if (k.startsWith(prefix) && Array.isArray(e.data)) e.data = fn(e.data as T[]);
  emit();
}

// ---------- 表操作 ----------
export const q = <K extends TableName>(t: K, where: Record<string, string | null> = {}) => {
  const s = new URLSearchParams(Object.entries(where).map(([k, v]) => [k, v ?? 'null'])).toString();
  return `/api/t/${t}${s ? '?' + s : ''}`;
};
export const db = {
  create: async <K extends TableName>(t: K, data: Partial<RowMap[K]>) => { const r = await api<RowMap[K]>(`/api/t/${t}`, { body: data }); invalidate(`/api/t/${t}`); return r; },
  patch: async <K extends TableName>(t: K, id: string, data: Partial<RowMap[K]>, opts: { silent?: boolean; base?: Partial<RowMap[K]> } = {}) => {
    const path = `/api/t/${t}/${id}`;
    const r = await api<RowMap[K]>(path, { method: 'PATCH', body: { ...data, __base: opts.base } });
    const detail = cache.get(path);
    const latest = (row?: RowMap[K]) => row && row.updated_at > r.updated_at ? row : r;
    if (detail) { detail.data = latest(detail.data as RowMap[K]); detail.error = undefined; }
    for (const [k, e] of cache) if (k.startsWith(`/api/t/${t}`) && e.loading) e.stale = true;
    mutateCache<RowMap[K]>(`/api/t/${t}`, (rows) => rows.map(row => row.id === id ? latest(row) : row));
    if (t === 'projects' && 'story' in data) invalidate('/api/t/story_versions');
    if (t === 'outline_nodes' && !('collapsed' in data)) invalidate('/api/t/shots');
    if (t==='canvas_edges') invalidate('/api/t/canvas_nodes');
    if (!opts.silent) invalidate(`/api/t/${t}`);
    return r;
  },
  /** 软删除 + 撤销提示 */
  remove: async (t: TableName, id: string, label = '已删除', extraInvalidate: string[] = []) => {
    if (!await flushAll()) { toast('请先处理未保存的草稿，再删除内容', 'err'); return; }
    if(t==='canvas_edges')extraInvalidate.push('/api/t/canvas_nodes');
    const r = await run(api<{ cascade: { table: string; id: string }[] }>(`/api/t/${t}/${id}`, { method: 'DELETE' }));
    if (!r) return;
    invalidate('/api/trash', `/api/t/${t}`, ...extraInvalidate, ...r.cascade.map((c) => `/api/t/${c.table}`));
    const undo = async () => { await api(`/api/t/${t}/${id}/restore`, { body: {} }); invalidate('/api/trash', `/api/t/${t}`, ...extraInvalidate, ...r.cascade.map((c) => `/api/t/${c.table}`)); };
    pushUndo(label, undo);
    return true;
  },
  reorder: async (t: TableName, items: { id: string; sort: number }[]) => { await api(`/api/t/${t}/reorder`, { body: items }); invalidate(`/api/t/${t}`); },
  batch: async <K extends TableName>(t: K, ids: string[], patch: Partial<RowMap[K]>) => { await api(`/api/t/${t}/batch`, { body: { ids, patch } }); invalidate(`/api/t/${t}`); },
};

export async function uploadFile(file: Blob, name: string, onProgress?:UploadProgress) {
  return api<RowMap['files']>(`/api/files?name=${encodeURIComponent(name)}`, { raw: file, onProgress, headers: { 'content-type': file.type || 'application/octet-stream' } });
}
export const fileUrl = (id: string) => `/api/files/${id}`;

export function run<T>(p: Promise<T>, ok?: string): Promise<T | undefined> {
  return p.then((r) => { if (ok) toast(ok); return r; }, (e) => { toast((e as Error).message, 'err'); return undefined; });
}

// 回到前台时刷新（手机、电脑同时连同一服务时保持一致）
if (typeof window !== 'undefined') {
  let last = Date.now();
  const refresh = () => { if (document.visibilityState === 'visible' && Date.now() - last > 3000) { last = Date.now(); refreshQueries(['/api/t/', '/api/canvas/'],true); } };
  window.addEventListener('online', () => refreshQueries(['/api/t/'],true));
  window.addEventListener('focus', refresh);
  document.addEventListener('visibilitychange', refresh);
}
