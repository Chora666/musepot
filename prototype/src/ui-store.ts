import { t } from './i18n';
import { useSyncExternalStore } from 'react';

export type Toast = { id: number; text: string; kind?: 'err'; action?: { label: string; fn: () => void } };
let toasts: Toast[] = [];
const subs = new Set<() => void>();
const set = (t: Toast[]) => { toasts = t; subs.forEach((s) => s()); };
let n = 0;
export function toast(text: string, kind?: 'err', action?: Toast['action'], ms = 4000) {
  const t = { id: ++n, text, kind, action };
  const visible=text==='已连线'?toasts.filter(x=>x.text!==text):toasts;
  set([...visible.slice(-2), t]);
  setTimeout(() => set(toasts.filter((x) => x.id !== t.id)), ms);
}
export function dismissHints() {
  if (toasts.length) set(toasts.filter(t => t.kind === 'err' || t.action));
}
export const useToasts = () => useSyncExternalStore((s) => { subs.add(s); return () => subs.delete(s); }, () => toasts);

// 撤销栈：删除 / 快速捕捉保存 都可撤销；Cmd/Ctrl+Z（非输入框焦点时）撤销最近一步
const undoStack: { label: string; fn: () => Promise<void> | void }[] = [];
export function pushUndo(label: string, fn: () => Promise<void> | void) {
  const item = { label, fn };
  undoStack.push(item);
  if (undoStack.length > 30) undoStack.shift();
  toast(label, undefined, { label: '撤销', fn: () => void undoAt(item) }, 6000);
}
async function undoAt(item: (typeof undoStack)[number]) {
  const i = undoStack.indexOf(item);
  if (i < 0) return;
  undoStack.splice(i, 1);
  try {
    await item.fn();
    toast('已撤销');
  } catch (e) {
    undoStack.push(item);
    toast(t('撤销失败，请重试：{m}', { m: t((e as Error).message) }), 'err');
  }
}
export function undoLast() { const it = undoStack[undoStack.length - 1]; if (it) void undoAt(it); else toast('没有可撤销的操作'); }
