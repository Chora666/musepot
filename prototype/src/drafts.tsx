import { t } from './i18n';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { ApiError, api, dataChanged, db, invalidate } from './api';
import { ask, Sheet } from './ui';
import { toast } from './ui-store';
import { inSpace } from './transport';
import type { RowMap, TableName } from '../shared/model';

type Fields = Record<string, unknown>;
type Draft = {
  table: TableName; id: string; base: Fields; patch: Fields;
  timer?: number; saving?: Promise<boolean>; error?: string; conflict?: Fields; volatile?: boolean; sent?: Fields;
  stored?: string; revision?: number; unconfirmed?:boolean;
};
const prefix = 'musepot:pending:';
const pending = new Map<string, Draft>();
const listeners = new Set<() => void>();
let version = 0;
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
const emit = () => { version++; listeners.forEach(fn => fn()); };
const keyOf = (d: Draft) => prefix + d.table + ':' + d.id;

// The host can recreate its iframe on reload. Retain only the pending fields in
// this tab, separated by the verified installation. Never replay a recovered write.
let draftKey:CryptoKey|undefined;
let slot='', checkpointed=false, sequence=0;
function encode(bytes:Uint8Array){
  let binary='';
  for(const byte of bytes)binary+=String.fromCharCode(byte);
  return btoa(binary);
}
async function checkpoint(){
  if(!draftKey)return;
  const current=++sequence;
  checkpointed=false;
  try{
    if(!pending.size){window.sessionStorage.removeItem(slot);return;}
    const rows=[...pending.values()].map(({table,id,base,patch})=>({table,id,base,patch}));
    const iv=crypto.getRandomValues(new Uint8Array(12));
    const data=new TextEncoder().encode(JSON.stringify(rows));
    const sealed=await crypto.subtle.encrypt({name:'AES-GCM',iv},draftKey,data);
    if(sequence!==current)return;
    const bytes=new Uint8Array(12+sealed.byteLength);
    bytes.set(iv);bytes.set(new Uint8Array(sealed),12);
    window.sessionStorage.setItem(slot,encode(bytes));
    checkpointed=true;
  }catch{
    if(sequence===current)toast('本机草稿无法写入，请保持页面打开并尽快联网保存','err');
  }
  if(sequence===current&&[...pending.values()].some(d=>d.error))emit();
}

export async function restorePrivateDrafts(hash:string){
  if(slot||!inSpace()||!hash)return;
  window.addEventListener('beforeunload',event=>{
    if(pending.size&&!checkpointed){event.preventDefault();event.returnValue=true;}
  });
  try{
    // This separates installs in a shared origin. The ledger is not an access token.
    const derive=(purpose:string)=>crypto.subtle.digest('SHA-256',new TextEncoder().encode(purpose+hash));
    slot=prefix+encode(new Uint8Array(await derive('slot:')));
    draftKey=await crypto.subtle.importKey('raw',await derive('draft:'),'AES-GCM',false,['encrypt','decrypt']);
    const saved=window.sessionStorage.getItem(slot);
    if(!saved)return;
    const bytes=Uint8Array.from(atob(saved),c=>c.charCodeAt(0));
    const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.subarray(0,12)},draftKey,bytes.subarray(12));
    for(const {table,id,base,patch} of JSON.parse(new TextDecoder().decode(raw))){
      const d:Draft={table,id,base,patch,unconfirmed:true,error:'已恢复未同步草稿，请先核对。'};
      pending.set(keyOf(d),d);
    }
    checkpointed=!!pending.size;
  }catch{toast('无法读取本机草稿，请检查浏览器存储设置','err');}
}

function persist(d: Draft) {
  const { table, id, patch, base } = d;
  try {
    if (pending.has(keyOf(d))) {
      d.stored = JSON.stringify({ table, id, base, patch });
      localStorage.setItem(keyOf(d), d.stored);
    } else if (localStorage.getItem(keyOf(d)) === d.stored) {
      // 其他标签页可能刚写入另一份草稿。
      localStorage.removeItem(keyOf(d));
    }
    d.volatile = false;
  } catch {
    if (!d.volatile) toast('本机草稿无法写入，请保持页面打开并尽快联网保存', 'err');
    d.volatile = true;
  }
  void checkpoint();
  d.revision = version + 1;
  emit();
}

function schedule(d: Draft, ms: number) {
  clearTimeout(d.timer);
  d.timer = window.setTimeout(() => void flush(d), ms);
}

// 同一行串行写入。请求返回后只移除已经确认的字段，保留等待期间的输入。
function flush(d: Draft): Promise<boolean> {
  clearTimeout(d.timer);
  if (d.saving) return d.saving;
  if (d.conflict||d.unconfirmed) return Promise.resolve(false);
  d.saving = (async () => {
    try {
      while (pending.get(keyOf(d)) === d) {
        const sent = d.sent = { ...d.patch };
        const saved = await db.patch(d.table, d.id, sent, { silent: true, base: d.base });
        for (const k of Object.keys(sent)) {
          if (d.patch[k] === sent[k]) { delete d.patch[k]; delete d.base[k]; }
          else d.base[k] = saved[k as keyof typeof saved];
        }
        d.error = undefined;
        if (!Object.keys(d.patch).length) pending.delete(keyOf(d));
        persist(d);
      }
      return true;
    } catch (e) {
      d.unconfirmed=e instanceof DOMException&&e.name==='SaveUnconfirmed';
      d.error = d.unconfirmed?'保存回执未确认，请先核对草稿。':e instanceof ApiError ? e.message : '连接中断';
      if (e instanceof ApiError && e.status === 409) {
        const row = await api<Fields>(`/api/t/${d.table}/${d.id}`).catch(() => null);
        if (row) d.conflict = row;
      }
      if (!d.unconfirmed && !d.conflict && (!(e instanceof ApiError) || e.status >= 500)) schedule(d, 5000);
      d.revision = version + 1;
      emit();
      return false;
    } finally { d.saving = undefined; }
  })();
  return d.saving;
}

// The workspace moved on. Drop drafts it already holds and keep those whose
// original values are untouched. Anything else could lose work, so stop there.
export async function settleDrafts(read:(path:string)=>Promise<Fields|undefined>) {
  for (const d of [...pending.values()]) {
    const row = await read(`/api/t/${d.table}/${d.id}`);
    if (pending.get(keyOf(d)) !== d) continue;
    if (!row || d.conflict) return false;
    const same = (k: string, v: unknown) => JSON.stringify(row[k]) === JSON.stringify(v);
    // An unanswered save landed only if every field it carried is there.
    if (d.unconfirmed) {
      const sent = d.sent ?? d.patch;
      if (!Object.keys(sent).every(k => same(k, sent[k]))) return false;
      for (const k of Object.keys(sent)) if (k in d.base) d.base[k] = row[k];
    }
    if (!Object.keys(d.patch).every(k => same(k, d.patch[k]) || same(k, d.base[k]))) return false;
    if (d.saving) continue;
    for (const k of Object.keys(d.patch)) if (same(k, d.patch[k])) { delete d.patch[k]; delete d.base[k]; }
    d.unconfirmed = false;
    d.error = undefined;
    if (Object.keys(d.patch).length) schedule(d, 600);
    else { clearTimeout(d.timer); pending.delete(keyOf(d)); }
    persist(d);
  }
  return true;
}

export function pendingFields(table:TableName,id:string) {
  return pending.get(prefix+table+':'+id)?.patch;
}

export async function flushAll() {
  const results = await Promise.all([...pending.values()].map(flush));
  return results.every(Boolean) && !pending.size;
}

try {
  for (const key of Object.keys(localStorage).filter(k => k.startsWith(prefix))) {
    const stored = localStorage.getItem(key)!;
    const d: Draft = { ...JSON.parse(stored), stored };
    pending.set(key, d);
    schedule(d, 500);
  }
} catch { toast('无法读取本机草稿，请检查浏览器存储设置', 'err'); }
window.addEventListener('online', () => void flushAll());
window.addEventListener('pagehide', () => void flushAll());
document.addEventListener('visibilitychange', () => { if (document.hidden) void flushAll(); });

export function useDraft<K extends TableName, R extends RowMap[K] | undefined>(table: K, row: R) {
  const key = prefix + table + ':' + row?.id;
  useSyncExternalStore(subscribe, () => pending.get(key)?.revision ?? 0);
  const draft = pending.get(key);
  const value = (row && draft ? { ...row, ...draft.patch } : row) as R;
  useEffect(() => () => { const d = pending.get(key); if (d) void flush(d); }, [key]);
  function edit(changes: Partial<RowMap[K]>) {
    if (!row) return;
    const d: Draft = pending.get(key) ?? { table, id: row.id, base: {}, patch: {} };
    for (const [k, next] of Object.entries(changes)) {
      if (next === value![k as keyof typeof row]) continue;
      if (!(k in d.base)) d.base[k] = Reflect.get(row, k);
      d.patch[k] = next;
    }
    if (!Object.keys(d.patch).length) return;
    pending.set(key, d);
    persist(d);
    dataChanged();
    schedule(d, 600);
  }
  return [value, edit, draft?.error ? '保存失败' : draft ? '保存中' : '已保存'] as const;
}

export function SaveIssues() {
  useSyncExternalStore(subscribe, () => version);
  const [open, setOpen] = useState(false);
  const failed = [...pending.values()].filter(d => d.error);
  if (!failed.length) return null;
  return <>
    <button className="btn line" style={{ position: 'fixed', right: 12, top: 'calc(var(--safe-t) + var(--workspace-bar, 0px) + 8px)', zIndex: 75, background: 'var(--bg2)', color: 'var(--danger)' }} onClick={() => setOpen(true)}>
      {t('保存失败')} · {t(failed.some(d => d.conflict) ? '处理冲突' : '查看草稿')}
    </button>
    <Sheet open={open} onClose={() => setOpen(false)}>
      <h2 className="h2">{t('未同步的草稿')}</h2>
      {failed.map(d => <section key={keyOf(d)} className="section">
        <p>{t(d.error ?? '')} · {t(checkpointed?'已在本页暂存，关闭前请复制':d.volatile || inSpace() ? '仅在当前页面' : '已存到本机')}</p>
        {Object.keys(d.patch).map(k => <div key={k}>
          <div className="label">{t('本机')} · {k}</div>
          <textarea className="textarea" rows={inSpace()?6:undefined} readOnly value={format(d.patch[k])} />
          {d.conflict && <><div className="label">{t('服务器')}</div><textarea className="textarea" readOnly value={format(d.conflict[k])} /></>}
        </div>)}
        <div className="row wrap">
          <button className="btn primary" onClick={() => {
            if (d.conflict) {
              for (const k of Object.keys(d.base)) d.base[k] = d.conflict[k];
              d.conflict = undefined;
            }
            d.unconfirmed=false;
            void flush(d);
          }}>{t(d.conflict ? '用本机版本覆盖' : '重试保存')}</button>
          <button className="btn" onClick={async () => {
            if (d.saving || !await ask(t('放弃这份本机草稿，载入服务器内容？'), t('放弃本机草稿')) || d.saving) return;
            clearTimeout(d.timer);
            pending.delete(keyOf(d));
            persist(d);
            invalidate('/api/t/' + d.table);
          }}>{t('放弃本机草稿')}</button>
        </div>
      </section>)}
    </Sheet>
  </>;
}
const format = (v: unknown) => typeof v === 'string' ? v : JSON.stringify(v, null, 2);
