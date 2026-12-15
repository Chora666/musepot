import { t, tn, getLang } from './i18n';
// AI 助手：选中内容后调用。只产出候选，用户编辑/局部采纳/重生成/取消，绝不自动覆盖原文。
import { useRef, useState } from 'react';
import { AiRows } from './AiRows';
import { BIBLE_SECTIONS, OVERVIEW_FIELDS } from '../shared/labels';
import type { BibleEntry, Project } from '../shared/model';
import { api, db, q, useQuery } from './api';
import { AutoText, Icon, Sheet } from './ui';
import { toast } from './ui-store';

type Struct = { outline: Record<string, string | number>[] | null; shots: Record<string, string | number>[] | null; script: { kind: string; text: string }[] | null };
type Cand = { label: string; text: string } & Struct;
export type ApplyMode = 'replace' | 'after' | 'append' | 'new-idea' | 'copy';
export type AiApply = { kind: 'text'; mode: ApplyMode; text: string } | { kind: 'outline' | 'shots' | 'script'; items: Record<string, unknown>[] };
export interface AiOpts { text: string; projectId?: string; action?: string; modes?: ApplyMode[]; structured?: boolean; onApply?: (r: AiApply) => void | Promise<void> }

let open: ((o: AiOpts) => void) | null = null;
export const openAi = (o: AiOpts) => open?.(o);

const MODE_LABEL: Record<ApplyMode, string> = { replace: '替换选中', after: '插入到后面', append: '追加到末尾', 'new-idea': '存为新灵感', copy: '复制' };

export function AiHost() {
  const [opts, setOpts] = useState<AiOpts | null>(null);
  const [action, setAction] = useState<string | null>(null);
  const [cands, setCands] = useState<Cand[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { data: actions } = useQuery<{ key: string; label: string; shape: string | null; tags?: string[]; skillRef?: string | null; autoInjectOnGenerate?: boolean }[]>('/api/ai/actions');
  const [generation, setGeneration] = useState(0);
  const [saving, setSaving] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [brief, setBrief] = useState('');
  const request = useRef<AbortController>();
  const pid = opts?.projectId;
  const { data: project } = useQuery<Project>(pid ? '/api/t/projects/' + pid : null);
  const { data: own } = useQuery<BibleEntry[]>(pid ? q('bible_entries', { owner_type: 'project', owner_id: pid }) : null);
  const { data: inherited } = useQuery<BibleEntry[]>(project?.series_id ? q('bible_entries', { owner_type: 'series', owner_id: project.series_id }) : null);
  const overview = OVERVIEW_FIELDS.map(([key, label]) => {
    const value = project?.overview?.[key as keyof Project['overview']];
    return { id: 'overview.' + key, label: t('概览') + ' · ' + t(label), value };
  }).filter(x => x.value);
  const choices = [...overview, ...[...(own ?? []), ...(inherited ?? [])].map(b => ({
    id: b.id, label: [t(b.owner_type === 'project' ? '所属项目' : '系列'), t(BIBLE_SECTIONS.find(([k]) => k === b.section)?.[1] ?? ''), b.title].filter(Boolean).join(' · '),
    value: b.body,
  }))];
  const context = [...choices.filter(x => selected.includes(x.id)).map(x => x.label + '\n' + (x.value ?? '')), brief.trim()].filter(Boolean).join('\n\n');
  open = o => {
    request.current?.abort();
    setOpts(o); setCands(null); setErr(null); setAction(null); setSelected([]); setBrief(''); setBusy(false);
    if (o.action) void go(o, o.action, '');
  };
  const close = () => { if (!saving) { request.current?.abort(); setOpts(null); setBusy(false); } };

  async function go(o: AiOpts, a: string, background = context) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setAction(a); setBusy(true); setErr(null);
    try {
      const r = await api<{ candidates: Cand[] }>('/api/ai', { signal: controller.signal, body: { action: a, text: o.text, context: background, lang: getLang() } });
      if (!r.candidates?.length) throw new Error('没有生成候选，请重试');
      if (!controller.signal.aborted) { setGeneration(v => v + 1); setCands(r.candidates); }
    } catch (e) { if (!controller.signal.aborted) setErr((e as Error).message); }
    finally { if (!controller.signal.aborted) setBusy(false); }
  }

  async function apply(r: AiApply) {
    if (!opts || saving || busy) return;
    setSaving(true); setErr(null);
    try {
      if (r.kind === 'text' && r.mode === 'copy') { await navigator.clipboard.writeText(r.text); toast('已复制'); return; }
      if (r.kind === 'text' && r.mode === 'new-idea') { await db.create('ideas', { text: r.text, status: '待发展', category: '其他' }); toast('已存为新灵感'); return; }
      await opts.onApply?.(r);
      toast(r.kind === 'text' ? t('已采纳') : tn('已追加 {n} 条', r.items.length));
      close();
    } catch (e) {
      setErr((e as Error).message);
      toast((e as Error).message, 'err');
    } finally { setSaving(false); }
  }

  if (!opts) return null;
  const modes = opts.modes ?? ['copy', 'new-idea'];
  return (
    <Sheet open onClose={close} wide>
      <div className="between" style={{ marginBottom: 12 }}>
        <div className="row"><Icon name="ai" /><span className="h2">{t('AI 助手')}</span>{action && <span className="muted">· {t(actions?.find((a) => a.key === action)?.label ?? '')}</span>}</div>
        <button className="icon-btn" onClick={close} aria-label={t('关闭')}><Icon name="close" /></button>
      </div>
      <details className="ai-context">
        <summary>{t('原文、设定与补充要求')}{pid ? ' · ' + tn('已选 {n} 项背景', selected.length) : ''}</summary>
        <div className="draft-text">{opts.text}</div>
        {choices.length > 0 && <p className="sub">{t('勾选要随下次请求发送的内容。设定只发送文字。')}</p>}
        {choices.map(x => <label key={x.id} className="ai-choice">
          <input type="checkbox" checked={selected.includes(x.id)} aria-label={x.label}
            onChange={e => setSelected(e.target.checked ? [...selected, x.id] : selected.filter(id => id !== x.id))} />
          <span className="grow">{x.label}<span className="sub draft-text">{x.value}</span></span>
        </label>)}
        <AutoText className="textarea" aria-label={t('补充要求')} value={brief} placeholder={t('补充要求，如保留对白、控制在 5 镜内')} onChange={e => setBrief(e.target.value)} />
        {action && <button className="btn line" disabled={busy || saving} onClick={() => go(opts, action)}>{t('按当前要求重新生成')}</button>}
      </details>
      <div className="row wrap" style={{ gap: 4, marginBottom: 12 }}>
        {actions?.filter((a) => opts.structured || !a.shape).map((a) => (
          <button key={a.key} className={'btn' + (a.key === action ? ' line' : '')} disabled={busy || saving} onClick={() => go(opts, a.key)}>{t(a.label)}</button>
        ))}
      </div>
      {(() => {
        const curAction = actions?.find((a) => a.key === action);
        if (!curAction?.tags?.length) return null;
        return (
          <div className="row wrap muted" style={{ gap: 6, marginBottom: 10, fontSize: 12 }}>
            {curAction.tags.slice(0, 4).map((tag) => <code key={tag} style={{ fontSize: 11, opacity: 0.85 }}>{tag}</code>)}
            {curAction.key === 'shot_prompt' && <span>· {t('仅主动润色，生成时不自动注入')}</span>}
          </div>
        );
      })()}
      {busy && <div className="row muted"><span className="spinner" aria-hidden="true" /> {t('生成候选中…（不会改动原文）')}</div>}
      {err && <div className="stack"><div style={{ color: 'var(--danger)' }}>{err}</div>{action && !cands && <div><button className="btn line" onClick={() => go(opts, action)}><Icon name="refresh" size={16} />{t('重试')}</button></div>}</div>}
      {cands && (
        <fieldset className="stack ai-results" disabled={saving || busy} key={generation}>
          {busy && <span className="sub">{t('正在重新生成，成功后将替换当前候选。')}</span>}
          {cands.map((c, i) => {
            const structured = c.shots?.length || c.outline?.length || c.script?.length;
            return (
            <div className="cand" key={i}>
              <div className="between"><b style={{ fontSize: 15 }}>{c.label}</b><span className="muted">{t('可先编辑再采纳')}</span></div>
              <AutoText aria-label={t(structured ? '候选说明' : '候选正文')} value={c.text} onChange={(e) => setCands(cands.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} style={{ marginTop: 6 }} />
              {(['outline', 'shots', 'script'] as const).map((k) => c[k]?.length ? (
                <AiRows key={k} kind={k} initial={c[k]!} saving={saving}
                  apply={opts.structured && opts.onApply ? items => apply({ kind: k, items }) : undefined} />
              ) : null)}
              <div className="row wrap" style={{ marginTop: 8, gap: 4 }}>
                {modes.filter(m => !structured || m === 'copy' || m === 'new-idea').map((m) => <button key={m} className={'btn' + (m === modes[0] && opts.onApply && m !== 'copy' ? ' primary' : '')} disabled={saving} onClick={() => apply({ kind: 'text', mode: m, text: c.text })}>{t(structured ? (m === 'copy' ? '复制说明' : '说明存为灵感') : MODE_LABEL[m])}</button>)}
              </div>
            </div>
          ); })}
          {<div className="row"><button className="btn line" disabled={saving} onClick={() => action && go(opts, action)}><Icon name="refresh" size={16} />{t('重新生成')}</button><button className="btn" onClick={close}>{t('取消')}</button></div>}
        </fieldset>
      )}
      {!action && !busy && <div className="muted">{t('选一个方向开始。结果只作为候选，采纳前不会修改任何内容。')}</div>}
    </Sheet>
  );
}
