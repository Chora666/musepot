import { DirectionPicker } from './DirectionPicker';
import type { Direction } from '../shared/direction';
import { t, tn, getLang } from './i18n';
// AI 助手：选中内容后调用。只产出候选，用户编辑/局部采纳/重生成/取消，绝不自动覆盖原文。
import { useLayoutEffect, useRef, useState } from 'react';
import { WritingRail, type WritingRef } from './WritingRail';
import { AiRows } from './AiRows';
import { BIBLE_SECTIONS, OVERVIEW_FIELDS } from '../shared/labels';
import type { BibleEntry, Project } from '../shared/model';
import { api, db, invalidate, q, useQuery } from './api';
import { flushAll } from './drafts';
import { nav } from './router';
import { AutoText, Icon, Select, Sheet } from './ui';
import { toast } from './ui-store';

type Struct = { outline: Record<string, string | number>[] | null; shots: Record<string, string | number>[] | null; script: { kind: string; text: string }[] | null };
type Cand = { label: string; text: string } & Struct;
export type ApplyMode = 'replace' | 'replace-body' | 'new-node' | 'after' | 'append' | 'new-idea' | 'copy';
export type AiApply = { kind: 'text'; mode: ApplyMode; text: string } | { kind: 'outline' | 'shots' | 'script'; items: Record<string, unknown>[] };
export interface AiOpts { text: string; projectId?: string; action?: string; modes?: ApplyMode[]; structured?: boolean; onApply?: (r: AiApply) => void | Promise<void>;
  assets?: WritingRef[]; onAssets?: (refs:WritingRef[])=>void; brief?: string;
  template?: { id:string; title: string; guidance: string };
}

/** 把 AI 结构化候选追加为大纲/分镜/剧本行 */
export async function appendStructured(projectId: string, r: AiApply, scene?: string) {
  if (r.kind === 'text') return;
  const table = r.kind === 'outline' ? 'outline_nodes' : r.kind === 'shots' ? 'shots' : 'script_elements';
  if (!await flushAll()) throw new Error('请先处理未保存的草稿');
  await api('/api/ai/append', { body: { ...r, project_id: projectId, outline_id: scene } });
  invalidate(`/api/t/${table}`);
  nav(`/projects/${projectId}/${r.kind === 'outline' ? 'outline' : 'script'}${r.kind === 'shots' ? '?mode=shots' + (scene ? '&scene=' + encodeURIComponent(scene) : '') : ''}`);
}

let open: ((o: AiOpts) => void) | null = null;
export const openAi = (o: AiOpts) => open?.(o);

const MODE_LABEL: Record<ApplyMode, string> = { 'replace-body':'替换全文', 'new-node':'新建文本节点', replace: '替换选中', after: '插入到后面', append: '追加到末尾', 'new-idea': '存为新灵感', copy: '复制' };

export function DraftAssistant({text, projectId, disabled, update}: {
  text: string; projectId?: string; disabled?: boolean; update: (value: string) => void;
}) {
  return <button className="icon-btn" disabled={disabled} aria-label={t('AI 助手')} data-tip={t('AI 助手')}
    aria-haspopup="dialog" onClick={() => openAi({
      text, projectId, modes: text.trim() ? ['replace-body', 'append', 'copy'] : ['replace-body', 'copy'],
      onApply: r => {
        if (r.kind === 'text') update(r.mode === 'append' ? text + '\n\n' + r.text : r.text);
      },
    })}><Icon name="ai" size={18} /></button>;
}

const groups = [
  { title:'全部', keys:[] },
  { title:'创作', keys:['write','story'] },
  { title:'润色', keys:['polish','dialogue','absurd','emotion','sound','consistency'] },
  { title:'灵感', keys:['diverge','five','twist','combine'] },
  { title:'制作', keys:['shot_prompt','outline','script','shots'] },
];

export function AiHost() {
  const [opts, setOpts] = useState<AiOpts | null>(null);
  const [action, setAction] = useState<string | null>(null);
  const [cands, setCands] = useState<Cand[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { data: actions } = useQuery<{ key: string; label: string }[]>('/api/ai/actions');
  const [generation, setGeneration] = useState(0);
  const results = useRef<HTMLFieldSetElement>(null);
  useLayoutEffect(() => { results.current?.scrollIntoView({block:'nearest'}); }, [generation]);
  const [saving, setSaving] = useState(false);
  const [selected, setSelected] = useState<string[]>([]);
  const [brief, setBrief] = useState('');
  const [assets,setAssets] = useState<WritingRef[]>([]);
  const [group,setGroup] = useState(groups[0]);
  const request = useRef<AbortController>();
  const [direction,setDirection]=useState<Direction>();
  const pid = opts?.projectId;
  const [destination,setDestination]=useState('');
  const chooseProject = !pid && cands?.some(c=>c.shots?.length||c.script?.length||c.outline?.length);
  const projects = useQuery<Project[]>(chooseProject?q('projects'):null);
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
  const context = [...choices.filter(x => selected.includes(x.id)).map(x => x.label + '\n' + (x.value ?? '')), opts?.text.trim() ? brief.trim() : ''].filter(Boolean).join('\n\n');
  open = o => {
    request.current?.abort();
    setDirection(undefined);
    setOpts(o); setCands(null); setErr(null); setAction(null); setSelected([]); setBrief(o.brief??''); setBusy(false);
    setAssets(o.assets??[]);
    setDestination('');
    setGroup(groups.find(g=>g.keys.includes(o.action??''))??groups[0]);
    if (o.action && o.text.trim()) void go(o, o.action, o.brief??'', o.assets??[], o.text, {});
  };
  const close = () => { if (!saving) { request.current?.abort(); setOpts(null); setBusy(false); } };

  async function go(o: AiOpts, a: string, background = context, refs = assets, source = o.text.trim()?o.text:brief.trim(), local=direction) {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    if(a!==action)setCands(null);
    setAction(a); setBusy(true); setErr(null);
    try {
      const context = [o.template?.guidance, background].filter(Boolean).join('\n\n');
      const r = await api<{ candidates: Cand[] }>('/api/ai', { signal: controller.signal, body: { action: a, text: source, context, lang: getLang(),
        projectId:o.projectId, templateId:o.template?.id, direction:o.projectId?undefined:local,
        assets: refs.map(({id,version,image})=>({id,version,image})) } });
      if (!r.candidates?.length) throw new Error('没有生成候选，请重试');
      if (!controller.signal.aborted) { setGeneration(v => v + 1); setCands(r.candidates); }
    } catch (e) { if (!controller.signal.aborted) setErr(t((e as Error).message)); }
    finally { if (!controller.signal.aborted) setBusy(false); }
  }

  async function apply(r: AiApply) {
    if (!opts || saving || busy) return;
    setSaving(true); setErr(null);
    try {
      if (r.kind === 'text' && r.mode === 'copy') { await navigator.clipboard.writeText(r.text); toast('已复制'); return; }
      if (r.kind === 'text' && r.mode === 'new-idea') { await db.create('ideas', { text: r.text, status: '待发展', category: '其他' }); toast('已存为新灵感'); return; }
      if(r.kind!=='text'&&!opts.structured)await appendStructured(pid||destination,r);
      else await opts.onApply?.(r);
      toast(r.kind === 'text' ? t('已采纳') : tn('已追加 {n} 条', r.items.length));
      close();
    } catch (e) {
      setErr(t((e as Error).message));
      toast((e as Error).message, 'err');
    } finally { setSaving(false); }
  }

  if (!opts) return null;
  const modes = opts.modes ?? ['copy', 'new-idea'];
  const empty = !opts.text.trim();
  return (
    <Sheet open onClose={close} wide>
      <div className="between" style={{ marginBottom: 12 }}>
        <div className="row wrap"><Icon name="ai" /><span className="h2">{opts.template?.title ?? t('AI 助手')}</span>{action && (opts.template || (group !== groups[0] && !group.keys.includes(action))) && <span className="muted">· {t(actions?.find((a) => a.key === action)?.label ?? '')}</span>}</div>
        <button className="icon-btn" onClick={close} aria-label={t('关闭')}><Icon name="close" /></button>
      </div>
      <DirectionPicker key={pid} pid={pid} action={action??opts.action} text={opts.text.trim()||brief} template={opts.template?.id}
        disabled={busy||saving} local={direction} onApply={value=>{setDirection(value);setCands(null);setErr(null);}}/>
      <div className="writing-prompt">
        <textarea className="plain" rows={3} aria-label={t('补充要求')} value={brief}
          placeholder={t(empty?'描述想写的内容…':'补充要求，如保留对白、控制在 5 镜内')} onChange={e => setBrief(e.target.value)} />
        <WritingRail value={assets} onChange={refs=>{setAssets(refs);opts.onAssets?.(refs);}}/>
      </div>
      {(!empty || choices.length>0) && <details className="ai-context">
        <summary>{t(empty?'设定':choices.length?'原文与设定':'原文')}{selected.length ? ' · ' + tn('已选 {n} 项背景', selected.length) : ''}</summary>
        <div className="draft-text">{opts.text}</div>
        {choices.map(x => <label key={x.id} className="ai-choice">
          <input type="checkbox" checked={selected.includes(x.id)} aria-label={x.label}
            onChange={e => setSelected(e.target.checked ? [...selected, x.id] : selected.filter(id => id !== x.id))} />
          <span className="grow">{x.label}<span className="sub draft-text">{x.value}</span></span>
        </label>)}
      </details>}
      {!opts.template && <>
        <div className="row writing-groups">
          {groups.map(g=><button key={g.title} aria-pressed={g===group} onClick={()=>setGroup(g)}>{t(g.title)}</button>)}
        </div>
        <div className="writing-actions">
          {actions?.filter(a=>group===groups[0] || group.keys.includes(a.key)).map(a=>
            <button key={a.key} className={'btn'+(a.key===action?' line':'')} disabled={busy || saving || !(opts.text.trim()||brief.trim())}
              onClick={()=>go(opts,a.key)}>{t(a.label)}</button>)}
        </div>
      </>}
      {action&&!busy&&!err&&!cands&&<button className="btn line" onClick={()=>go(opts,action)}>{t('重新生成')}</button>}
      {busy && <div className="row muted"><span className="spinner" aria-hidden="true" /> {t('生成候选中…（不会改动原文）')}</div>}
      {err && <div className="stack"><div style={{ color: 'var(--danger)' }}>{err}</div>{action && !cands && <div><button className="btn line" onClick={() => go(opts, action)}><Icon name="refresh" size={16} />{t('重试')}</button></div>}</div>}
      {cands && (
        <fieldset ref={results} className="stack ai-results" disabled={saving || busy} key={generation}>
          {chooseProject && <Select label={t('选择项目')} value={destination} onChange={setDestination}
            options={[['',t('选择项目')],...(projects.data??[]).map(p=>[p.id,p.title] as [string,string])]}/>}
          {busy && <span className="sub">{t('正在重新生成，成功后将替换当前候选。')}</span>}
          {cands.map((c, i) => {
            const structured = c.shots?.length || c.outline?.length || c.script?.length;
            return (
            <div className="cand" key={i}>
              <div className="between"><b style={{ fontSize: 15 }}>{c.label}</b><span className="muted">{t('可先编辑再采纳')}</span></div>
              <AutoText aria-label={t(structured ? '候选说明' : '候选正文')} value={c.text} onChange={(e) => setCands(cands.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} style={{ marginTop: 6 }} />
              {(['outline', 'shots', 'script'] as const).map((k) => c[k]?.length ? (
                <AiRows key={k} kind={k} initial={c[k]!} saving={saving}
                  apply={pid || destination ? items => apply({ kind: k, items }) : undefined} />
              ) : null)}
              <div className="row wrap" style={{ marginTop: 8, gap: 4 }}>
                {modes.filter(m => !structured || m === 'copy' || m === 'new-idea').map((m) => <button key={m} className={'btn' + (m === modes[0] && opts.onApply && m !== 'copy' ? ' primary' : '')} disabled={saving} onClick={() => apply({ kind: 'text', mode: m, text: c.text })}>{t(structured ? (m === 'copy' ? '复制说明' : '说明存为灵感') : MODE_LABEL[m])}</button>)}
              </div>
            </div>
          ); })}
          {<div className="row"><button className="btn line" disabled={saving} onClick={() => action && go(opts, action)}><Icon name="refresh" size={16} />{t('重新生成')}</button><button className="btn" onClick={close}>{t('取消')}</button></div>}
        </fieldset>
      )}
    </Sheet>
  );
}
