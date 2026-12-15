import { t, tn } from './i18n';
// 灵感类型：内置 16 类 + 自定义类型（idea_categories 表）+ 灵感里出现但未登记的类型（如导入带来的）
import { useMemo, useState } from 'react';
import { api, db, invalidate, q, run, useQuery } from './api';
import { Icon, Select, Sheet } from './ui';
import { pushUndo } from './ui-store';
import { CATEGORY_COLORS, IDEA_CATEGORIES } from '../shared/labels';
import type { Idea, IdeaCategory } from '../shared/model';

export type Cat = { name: string; color: string; kind: 'builtin' | 'custom' | 'orphan'; id?: string; count: number };

const COLOR_VAR: Record<string, string> = { gray: 'var(--fg3)', sage: 'var(--accent)', amber: 'var(--amber)', blue: 'var(--blue)', violet: 'var(--violet)' };
const BUILTIN_COLOR: Record<string, string> = { 声音: 'blue', 音乐: 'blue', 台词: 'amber', 笑点: 'amber', 画面: 'violet', 视觉: 'violet', 梦境: 'violet' };
export const colorVar = (key: string) => COLOR_VAR[key] ?? COLOR_VAR.gray;

export function useCategories() {
  const { data: rows } = useQuery<IdeaCategory[]>(q('idea_categories'));
  const { data: ideas } = useQuery<Idea[]>(q('ideas'));
  return useMemo(() => {
    const count = new Map<string, number>();
    for (const i of ideas ?? []) count.set(i.category, (count.get(i.category) ?? 0) + 1);
    const cats: Cat[] = IDEA_CATEGORIES.map((name) => ({ name, color: BUILTIN_COLOR[name] ?? 'gray', kind: 'builtin' as const, count: count.get(name) ?? 0 }));
    for (const r of [...(rows ?? [])].sort((a, b) => a.sort - b.sort)) cats.push({ name: r.name, color: r.color, kind: 'custom', id: r.id, count: count.get(r.name) ?? 0 });
    const known = new Set(cats.map((c) => c.name));
    for (const [name, n] of count) if (name && !known.has(name)) cats.push({ name, color: 'gray', kind: 'orphan', count: n });
    const byName = new Map(cats.map((c) => [c.name, c]));
    return { cats, colorOf: (name: string) => colorVar(byName.get(name)?.color ?? 'gray') };
  }, [rows, ideas]);
}

const refresh = () => invalidate('/api/t/idea_categories', '/api/t/ideas');

export async function createCategory(name: string, color: string) {
  const r = await run(api<IdeaCategory>('/api/categories', { body: { name, color } }));
  refresh();
  return r;
}

// ---------- 新建 / 编辑类型的面板（全局，可从任意下拉里唤起） ----------
type EditState = { cat?: Cat; initial?: string; resolve: (name: string | null) => void };
let openEditor: ((s: EditState) => void) | null = null;
export const askNewCategory = (initial = '') => new Promise<string | null>((resolve) => openEditor?.({ initial, resolve }));

export function CategoryEditorHost() {
  const [st, setSt] = useState<EditState | null>(null);
  const [name, setName] = useState('');
  const [color, setColor] = useState('gray');
  openEditor = (s) => { setName(s.cat?.name ?? s.initial ?? ''); setColor(s.cat?.color ?? 'gray'); setSt(s); };
  if (!st) return null;
  const done = (v: string | null) => { st.resolve(v); setSt(null); };
  const save = async () => {
    const n = name.trim();
    if (!n) return;
    const c = st.cat;
    if (!c || c.kind === 'orphan') {
      // 新建；或把「未登记」类型收为自定义类型（灵感不动）
      if (await createCategory(n, color)) {
        if (c?.kind === 'orphan' && n !== c.name) await renameByName(c.name, n);
        done(n);
      }
      return;
    }
    if (c.id && color !== c.color) await db.patch('idea_categories', c.id, { color });
    if (c.id && n !== c.name) {
      const r = await run(api<{ from: string }>(`/api/categories/${c.id}/rename`, { body: { name: n } }));
      if (!r) return;
      refresh();
      pushUndo(t('已改名为「{name}」', { name: n }), async () => { await api(`/api/categories/${c.id}/rename`, { body: { name: r.from } }); refresh(); });
    }
    done(n);
  };
  const title = t(!st.cat ? '新建类型' : st.cat.kind === 'orphan' ? '登记为自定义类型' : '编辑类型');
  return (
    <Sheet open onClose={() => done(null)}>
      <div className="h2" style={{ marginBottom: 12 }}>{title}</div>
      <div className="stack">
        <div><label className="label">{t('名称（最多 12 字）')}</label><input className="input" autoFocus maxLength={12} value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.nativeEvent.isComposing) void save(); }} placeholder={t('例如：冷知识、转场点子')} /></div>
        <div><label className="label">{t('颜色')}</label>
          <div className="row" style={{ gap: 4 }}>
            {CATEGORY_COLORS.map(([k, l]) => (
              <button key={k} className={'btn' + (color === k ? ' line' : '')} onClick={() => setColor(k)} aria-pressed={color === k}><span className="dot" style={{ background: colorVar(k) }} />{l}</button>
            ))}
          </div>
        </div>
        {st.cat && st.cat.kind === 'custom' && st.cat.count > 0 && name.trim() !== st.cat.name && <div className="muted">{tn('{n} 条灵感会一起改为「{name}」，可撤销。', st.cat.count, { name: name.trim() || '…' })}</div>}
        <button className="btn primary" disabled={!name.trim()} onClick={save}>{t('保存')}</button>
      </div>
    </Sheet>
  );
}
async function renameByName(from: string, to: string) {
  const ids = (await api<Idea[]>(q('ideas', { category: from }))).map((i) => i.id);
  if (ids.length) await db.batch('ideas', ids, { category: to });
  refresh();
}

// ---------- 类型下拉：带「+ 新建类型…」 ----------
const NEW = '__new__';
export function CategorySelect({ value, onChange, bare = true, placeholder }: { value: string; onChange: (v: string) => void; bare?: boolean; placeholder?: string }) {
  const { cats } = useCategories();
  const opts: [string, string][] = [
    ...(placeholder !== undefined ? [['', placeholder] as [string, string]] : []),
    ...cats.map((c) => [c.name, c.name] as [string, string]),
    ...(value && !cats.some((c) => c.name === value) ? [[value, value] as [string, string]] : []),
    [NEW, t('+ 新建类型…')],
  ];
  return <Select bare={bare} label={t('类型')} value={value} options={opts} onChange={async (v) => { if (v !== NEW) return onChange(v); const n = await askNewCategory(); if (n) onChange(n); }} />;
}

// ---------- 类型管理 ----------
export function CategoryManager({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { cats } = useCategories();
  const [removing, setRemoving] = useState<{ cat: Cat; to: string } | null>(null);
  const edit = (cat?: Cat) => openEditor?.({ cat, resolve: () => {} });
  const remove = async (cat: Cat, to: string) => {
    const r = await run(api<{ name: string; idea_ids: string[] }>(`/api/categories/${cat.id}/remove`, { body: { to } }));
    setRemoving(null);
    if (!r) return;
    refresh();
    pushUndo(t('已删除类型「{name}」', { name: t(r.name) }) + (r.idea_ids.length ? tn('，{n} 条灵感改为「{to}」', r.idea_ids.length, { to: t(to) }) : ''), async () => {
      await api(`/api/t/idea_categories/${cat.id}/restore`, { body: {} });
      if (r.idea_ids.length) await db.batch('ideas', r.idea_ids, { category: r.name });
      refresh();
    });
  };
  const custom = cats.filter((c) => c.kind === 'custom'), orphan = cats.filter((c) => c.kind === 'orphan'), builtin = cats.filter((c) => c.kind === 'builtin');
  const row = (c: Cat, actions: React.ReactNode) => (
    <div key={c.kind + c.name} className="between" style={{ minHeight: 44, borderBottom: '1px solid var(--line)' }}>
      <div className="row grow"><span className="dot" style={{ background: colorVar(c.color) }} /><span className="ellipsis">{t(c.name)}</span><span className="muted">{c.count || ''}</span></div>
      <div className="row" style={{ gap: 0 }}>{actions}</div>
    </div>
  );
  return (
    <Sheet open={open} onClose={onClose}>
      <div className="between" style={{ marginBottom: 8 }}><span className="h2">{t('灵感类型')}</span><button className="btn line" onClick={() => edit()}><Icon name="plus" size={16} />{t('新建')}</button></div>
      <div className="label" style={{ marginTop: 8 }}>{t('自定义')}</div>
      {custom.map((c) => removing?.cat.name === c.name ? (
        <div key={c.name} className="stack" style={{ padding: '10px 0', borderBottom: '1px solid var(--line)', gap: 8 }}>
          <div>{t('删除「{name}」', { name: t(c.name) })}{c.count ? tn('：{n} 条灵感改为', c.count) : t('？')}</div>
          <div className="row wrap">
            {c.count > 0 && <Select value={removing.to} label={t('改为')} options={cats.filter((x) => x.name !== c.name && x.kind !== 'orphan').map((x) => [x.name, x.name] as [string, string])} onChange={(to) => setRemoving({ ...removing, to })} />}
            <button className="btn danger" onClick={() => remove(c, removing.to)}>{t('确认删除')}</button>
            <button className="btn" onClick={() => setRemoving(null)}>{t('取消')}</button>
          </div>
        </div>
      ) : row(c, <>
        <button className="icon-btn" onClick={() => edit(c)} aria-label={t('编辑{name}', { name: t(c.name) })}><Icon name="edit" size={16} /></button>
        <button className="icon-btn" onClick={() => setRemoving({ cat: c, to: '其他' })} aria-label={t('删除{name}', { name: t(c.name) })}><Icon name="trash" size={16} /></button>
      </>))}
      {!custom.length && <div className="muted" style={{ padding: '6px 0' }}>{t('还没有自定义类型')}</div>}
      {orphan.length > 0 && <>
        <div className="label" style={{ marginTop: 16 }}>{t('未登记（导入的灵感带来的类型）')}</div>
        {orphan.map((c) => row(c, <button className="btn" onClick={() => edit(c)}>{t('登记')}</button>))}
      </>}
      <div className="label" style={{ marginTop: 16 }}>{t('内置（不可改动）')}</div>
      <div className="row wrap muted" style={{ gap: 12 }}>{builtin.map((c) => <span key={c.name} className="row" style={{ gap: 6 }}><span className="dot" style={{ background: colorVar(c.color) }} />{t(c.name)}{c.count ? ` ${c.count}` : ''}</span>)}</div>
    </Sheet>
  );
}
