import { t, tn, locale, getLang } from '../i18n';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Studio } from '../Studio';
import { DurationInput } from '../DurationInput';
import { position, resumeLink, resumeLabel, shotsLink, useProjectPosition } from '../resume';
import { useDraft, flushAll } from '../drafts';
import { api, db, fileUrl, invalidate, q, run, uploadFile, useQuery } from '../api';
import { nav, useRoute } from '../router';
import { AutoText, Icon, MoreButton, Select, showMenu, Sheet, useLocal } from '../ui';
import { openAi, type AiApply } from '../ai';
import { pickIdea, toCanvas } from '../pickers';
import { CaptureButton, QuickCapture } from './QuickCapture';
import { DownloadButton } from '../DownloadButton';
import { downloadProject } from '../download';
import { CanvasList } from './Canvas';
import { HomeEntryGlyph, MusePotLoader } from '../MusePot';
import { toast } from '../ui-store';
import { BIBLE_SECTIONS, OVERVIEW_FIELDS, PROJECT_STAGES, PROJECT_TYPES, SCRIPT_KINDS, SHOT_SIZES } from '../../shared/labels';
import type { Asset, Canvas, BibleEntry, Idea, OutlineNode, Project, ProjectIdea, ScriptElement, Series, Shot } from '../../shared/model';

const WRITING = [['script', '剧本'], ['story', '故事'], ['outline', '大纲']] as const;
const MATERIALS = [['overview', '概览'], ['board', '灵感板'], ['bible', '设定']] as const;
const TABS = [['shots', '分镜'], ['canvases', '画布'], ['script', '写作'], ['overview', '资料']] as const;

/** 把 AI 结构化候选追加为大纲/分镜/剧本行 */
async function appendStructured(projectId: string, r: AiApply, scene?: string) {
  if (r.kind === 'text') return;
  const table = r.kind === 'outline' ? 'outline_nodes' : r.kind === 'shots' ? 'shots' : 'script_elements';
  if (!await flushAll()) throw new Error('请先处理未保存的草稿');
  await api('/api/ai/append', { body: { ...r, project_id: projectId, outline_id: scene } });
  invalidate(`/api/t/${table}`);
  nav(`/projects/${projectId}/${r.kind === 'outline' ? 'outline' : 'script'}${r.kind === 'shots' ? '?mode=shots' + (scene ? '&scene=' + encodeURIComponent(scene) : '') : ''}`);
}

function ProjectHome({ p }: { p: Project }) {
  const base = '/projects/' + p.id;
  const { data: boards } = useQuery<Canvas[]>(q('canvases', { project_id: p.id }));
  const { data: shots } = useQuery<Shot[]>(q('shots', { project_id: p.id }));
  const entries = [
    ['storyboard', '分镜', shots?.length, shotsLink(p.id, localStorage.getItem('scene:' + p.id) || '')],
    ['canvas', '画布', boards?.length, boards?.length === 1 ? '/canvas/' + boards[0].id + '?back=' + encodeURIComponent(base) : base + '/canvases'],
  ] as const;
  return <section className="project-home">
    <div className="row project-intro">
      {p.cover && <img src={fileUrl(p.cover)} alt="" />}
      <div className="grow">
        <div className="muted">{t(p.type)} · {t(p.stage)}</div>
        {p.overview?.logline && <div className="clamp2">{p.overview.logline}</div>}
      </div>
    </div>
    <div className="project-entries">
      {entries.map(([kind, label, count, route]) => <button key={kind} className="card home-shortcut" aria-label={t(label)} onClick={() => nav(route)}>
        <span className="home-shortcut-stage" aria-hidden="true"><HomeEntryGlyph kind={kind} /></span>
        <span className="home-shortcut-foot"><strong className="home-shortcut-title">{t(label)}</strong>
          <span className="muted">{count}</span><Icon name="chevron" size={16} /></span>
      </button>)}
      <button className="btn line" onClick={() => nav(base + '/script')}><Icon name="edit" />{t('写作')}</button>
      <button className="btn line" onClick={() => nav(base + '/overview')}><Icon name="library" />{t('资料')}</button>
    </div>
    <button className="btn" onClick={() => nav(base + '/canvases')}><Icon name="canvas" size={16}/>{t('画布列表')}</button>
    {position(p.id, p.resume) && <button className="list-item" onClick={() => nav(resumeLink(p))}>
      <Icon name="play" size={16} />{t('继续创作')}<span className="muted ellipsis">{resumeLabel(p)}</span>
    </button>}
  </section>;
}

export function RenameProject({ project, close }: { project: Project; close: () => void }) {
  const [name, setName] = useState(project.title);
  const [busy, setBusy] = useState(false);
  async function save() {
    const title = name.trim();
    if (!title || busy) return;
    if (title === project.title) return close();
    setBusy(true);
    try {
      if (!await flushAll()) return toast('还有未同步的草稿，请先处理保存失败', 'err');
      if (await run(db.patch('projects', project.id, { title }, { base: { title: project.title } }))) close();
    } finally { setBusy(false); }
  }
  return <Sheet open onClose={() => { if (!busy) close(); }}>
    <form className="stack" onSubmit={e => { e.preventDefault(); void save(); }}>
      <div className="h2">{t('重命名')}</div>
      <input className="input" autoFocus aria-label={t('项目名')} value={name} onFocus={e => e.target.select()} onChange={e => setName(e.target.value)} disabled={busy} />
      <div className="between">
        <button type="button" className="btn" disabled={busy} onClick={close}>{t('取消')}</button>
        <button className="btn primary" disabled={!name.trim() || busy}>{t('保存')}</button>
      </div>
    </form>
  </Sheet>;
}

export function ProjectPage({ id, tab }: { id: string; tab: string }) {
  const { data: original, error } = useQuery<Project>(`/api/t/projects/${id}`);
  const [p, edit] = useDraft('projects', original);
  const { query, backToCanvas } = useRoute();
  const [menu, setMenu] = useState(false);
  const [renaming, setRenaming] = useState<Project | null>(null);
  useProjectPosition(original, tab, query);
  const shotsMode = tab === 'script' && query.get('mode') === 'shots';
  const home = tab === 'home';
  const sections = shotsMode || home || tab === 'canvases' ? null : WRITING.some(([key]) => key === tab) ? WRITING : MATERIALS;
  const active = sections ? sections[0][0] : shotsMode ? 'shots' : tab;
  const resume = query.has('resume') && original ? position(id, original.resume) : undefined;
  if (!p && error) return <div className="page empty">{error}</div>;
  if (p?.deleted_at) return <div className="page empty">{t('项目已移到回收站')}</div>;
  if (!p) return <MusePotLoader page />;
  const patch = (x: Partial<Project>) => db.patch('projects', id, x).then(() => invalidate(`/api/t/projects/${id}`));

  return (
    <div className="page project-page">
      <div className="row project-heading">
        <button className="icon-btn" onClick={() => nav('/projects')} aria-label={t('返回项目列表')}><Icon name="back" /></button>
        {home ? <h1 className="h2 grow ellipsis">{p.title}</h1> : tab==='overview' ?
          <input className="plain grow" value={p.title} onChange={(e) => edit({ title: e.target.value })} onBlur={() => { if (!p.title.trim()) edit({ title: t('未命名项目') }); }} aria-label={t('项目名')} /> :
          <button className="ellipsis grow" title={t('项目首页')} onClick={()=>nav('/projects/'+id,true)}>{p.title}</button>}
        <CaptureButton />
        {!shotsMode && !home && tab !== 'canvases' &&
          <button className="icon-btn" aria-label={t('上画布')} title={t('上画布')} onClick={() => toCanvas({ source: 'project', id })}><Icon name="canvas" /></button>}
        <button className="icon-btn" aria-label={t('项目菜单')} onClick={()=>setMenu(true)}><Icon name="more" /></button>
      </div>
      {renaming && <RenameProject project={renaming} close={() => setRenaming(null)} />}
      <Sheet open={menu} onClose={()=>setMenu(false)}>
        <div className="stack project-menu">
          <div className="between"><strong className="ellipsis">{p.title}</strong><button className="icon-btn" aria-label={t('关闭')} onClick={()=>setMenu(false)}><Icon name="close"/></button></div>
          <button className="btn" onClick={()=>{setMenu(false);setRenaming(p);}}><Icon name="edit" size={16}/>{t('重命名')}</button>
          <button className="btn" onClick={()=>{setMenu(false);void downloadProject(p);}}><Icon name="download" size={16}/>{t('导出项目包')}</button>
          <DownloadButton url={`/api/projects/${id}/export.md${getLang() === 'en' ? '?lang=en' : ''}`} name={`${p.title}.md`} label={t('导出 Markdown')} />
          <button className="btn" onClick={()=>{setMenu(false);void patch({stage:p.stage==='归档'?'修改':'归档'});}}><Icon name="archive"/>{t(p.stage==='归档'?'取消归档':'归档')}</button>
          <button className="btn danger" onClick={()=>{setMenu(false);void db.remove('projects',id);nav('/projects');}}><Icon name="trash"/>{t('删除项目')}</button>
        </div>
      </Sheet>
      {home ? <ProjectHome p={p} /> : <>
      <div className="project-nav">
        <div className="tabs" role="tablist" aria-label={t('项目')}>
          {TABS.map(([k, l]) => <button key={k} role="tab" data-tab={k==='shots'?k:undefined}
            aria-selected={active===k} className={active===k?'on':''}
            onClick={() => { if (active!==k) nav(k==='shots' ? shotsLink(id, localStorage.getItem('scene:' + id) || '') : `/projects/${id}/${k}`, true); }}>{t(l)}</button>)}
        </div>
        {backToCanvas && <button className="btn return-canvas" aria-label={t('返回画布')}
          onClick={async () => { if (await flushAll()) backToCanvas(); }}>
          <Icon name="back" size={16}/>{t('返回画布')}
        </button>}
      </div>
      {sections && <div className="seg project-sections" role="tablist" aria-label={t(sections===WRITING?'写作':'资料')}>
        {sections.map(([key,label]) => <button key={key} role="tab" data-tab={key} aria-selected={tab===key}
          className={tab===key?'on':''} onClick={() => nav(`/projects/${id}/${key}`, true)}>{t(label)}</button>)}
      </div>}
      <div className="project-content">
        {tab === 'canvases' && <CanvasList project={p} />}
        {tab === 'overview' && <div className="row wrap project-meta">
          <Select bare label={t('阶段')} value={p.stage} options={PROJECT_STAGES} onChange={(v) => patch({ stage: v })} />
          <Select bare label={t('类型')} value={p.type} options={PROJECT_TYPES} onChange={(v) => patch({ type: v })} />
        </div>}
        {tab === 'overview' && <OverviewTab p={p} patch={patch} />}
        {tab === 'board' && <BoardTab p={p} />}
        {tab === 'story' && <StoryTab p={p} focused={resume?.tab === 'story' && resume.focus} />}
        {tab === 'outline' && <OutlineTab p={p} />}
        {tab === 'script' && <ScriptTab p={p} expanded={resume?.tab === 'shots' ? resume.row : undefined} />}
        {tab === 'bible' && <BibleTab p={p} />}
      </div>
      </>}
    </div>
  );
}

// ---------- 概览 ----------
function OverviewTab({ p, patch }: { p: Project; patch: (x: Partial<Project>) => Promise<unknown> }) {
  const [, edit] = useDraft('projects', p);
  const ov = p.overview ?? {};
  const [all, setAll] = useState(false);
  const { data: series } = useQuery<Series[]>(q('series'));
  const fileIn = useRef<HTMLInputElement>(null);
  const fields = OVERVIEW_FIELDS.filter(([k]) => all || k === 'logline' || (ov as Record<string, string>)[k]);
  return (
    <div className="stack" style={{ gap: 18 }}>
      {fields.map(([k, l]) => (
        <div key={k}><label className="label">{t(l)}</label>
          <AutoText className="textarea" data-field={k} aria-label={t(l)} value={(ov as Record<string, string>)[k] ?? ''} onChange={(e) => edit({ overview: { ...ov, [k]: e.target.value } })} placeholder={t('可选')} /></div>
      ))}
      <div><button className="btn" aria-expanded={all} onClick={() => setAll(!all)}><Icon name={all ? 'up' : 'down'} size={16} />{t(all ? '收起' : '更多资料')}</button></div>
      {(all || p.series_id || p.cover) && <>
      <hr className="sep" />
      <div className="row wrap project-details">
        {((series?.length ?? 0) > 0 || !!p.series_id) && <div><label className="label">{t('系列')}</label><Select value={p.series_id ?? ''} options={[['', '无（独立作品）'], ...(series ?? []).map((s) => [s.id, s.title] as [string, string])]} onChange={(v) => patch({ series_id: v || null })} /></div>}
        <div className="project-cover"><label className="label">{t('封面')}</label>
          <div className="row wrap">
            {p.cover && <img src={fileUrl(p.cover)} alt="" style={{ width: 120, aspectRatio: '16/9', objectFit: 'cover', borderRadius: 'var(--r)' }} />}
            <span className="row">
              <button className="btn line" onClick={() => fileIn.current?.click()}><Icon name="image" size={16} />{t(p.cover ? '更换' : '上传')}</button>
              {p.cover && <button className="btn" onClick={() => patch({ cover: null })}>{t('移除')}</button>}
            </span>
            <input ref={fileIn} hidden type="file" accept="image/*" onChange={async (e) => { const f = e.target.files?.[0]; if (f) { const r = await run(uploadFile(f, f.name)); if (r) await patch({ cover: r.id }); } e.target.value = ''; }} />
          </div>
        </div>
      </div>
      </>}
    </div>
  );
}

// ---------- 灵感板 ----------
function BoardTab({ p }: { p: Project }) {
  const { data: refs } = useQuery<ProjectIdea[]>(q('project_ideas', { project_id: p.id }));
  const { data: ideas } = useQuery<Idea[]>(q('ideas'));
  const items = (refs ?? []).map((r) => ({ r, i: (ideas ?? []).find((x) => x.id === r.idea_id) })).filter((x) => x.i && !x.i.deleted_at).sort((a, b) => b.r.created_at - a.r.created_at);
  const toScene = async (i: Idea) => {
    const rows = await api<OutlineNode[]>(q('outline_nodes', { project_id: p.id }));
    await db.create('outline_nodes', { project_id: p.id, sort: rows.reduce((m, x) => Math.max(m, x.sort), 0) + 1, title: i.text.split('\n')[0].slice(0, 20), event: i.text, idea_ids: [i.id] });
    if (i.status !== '已使用') await db.patch('ideas', i.id, { status: '已使用' });
    toast('已转为大纲场景', undefined, { label: '查看', fn: () => nav(`/projects/${p.id}/outline`) });
  };
  return (
    <div>
      <div className="label">{t('记一条项目专属灵感')}</div>
      <QuickCapture scopeProjectId={p.id} onSaved={() => invalidate('/api/t/project_ideas', '/api/t/ideas')} />
      <div className="between" style={{ marginTop: 20 }}>
        <span className="h2">{t('灵感板')} <span className="muted">{items.length}</span></span>
        <button className="btn line" onClick={async () => { const id = await pickIdea(t('从灵感库引用'), items.map((x) => x.i!.id)); if (id) { await db.create('project_ideas', { project_id: p.id, idea_id: id }); const i = (ideas ?? []).find((x) => x.id === id); if (i && ['未整理', '待发展'].includes(i.status)) await db.patch('ideas', id, { status: '已关联' }); } }}><Icon name="link" size={16} />{t('引用灵感')}</button>
      </div>
      <div className="list" style={{ marginTop: 8 }}>
        {items.map(({ r, i }) => (
          <div key={r.id} className="list-item" onContextMenu={(e) => showMenu(e, [])}>
            <div className="grow" onClick={() => nav(`/ideas?sel=${i!.id}&project=${p.id}`)}>
              <div className="clamp4">{i!.text || t('（无文字）')}</div>
              <div className="row muted" style={{ gap: 10 }}><span>{t(i!.category)}</span><span>{t(i!.scope_project_id ? '项目专属' : '引用自灵感库')}</span>{r.note && <span>{r.note}</span>}</div>
              {i!.images.length > 0 && <div className="thumbs" style={{ marginTop: 6 }}>{i!.images.slice(0, 4).map((f) => <img key={f} src={fileUrl(f)} alt="" />)}</div>}
            </div>
            <div className="row" style={{ gap: 0 }}>
              <button className="btn" onClick={() => toScene(i!)}>{t('转场景')}</button>
              <MoreButton items={() => [
                { label: '上画布', icon: 'canvas', fn: () => toCanvas({ source: 'idea', id: i!.id, project_id: p.id }) },
                { label: 'AI 发散', icon: 'ai', fn: () => openAi({ text: i!.text, projectId: p.id, action: 'diverge', modes: ['new-idea', 'copy'] }) },
                { label: 'AI 六段式镜头提示词', icon: 'ai', fn: () => openAi({ text: i!.text, projectId: p.id, action: 'shot_prompt', modes: ['new-idea', 'copy'] }) },
                { label: '移出灵感板', icon: 'close', danger: true, fn: () => db.remove('project_ideas', r.id, '已移出') },
              ]} />
            </div>
          </div>
        ))}
        {!items.length && <div className="empty">{t('还没有灵感。上面记一条，或从灵感库引用。')}</div>}
      </div>
    </div>
  );
}

// ---------- 故事 ----------
const TEMPLATES: Record<string, string> = {
  三幕: '## 第一幕 · 建置\n\n\n## 第二幕 · 对抗\n\n\n## 第三幕 · 解决\n\n',
  Hook: '## Hook · 钩子\n\n\n## Setup · 建立\n\n\n## Development · 发展\n\n\n## Twist · 反转\n\n\n## Payoff · 回报\n\n',
};
function StoryTab({ p, focused }: { p: Project; focused?: boolean }) {
  const [, editStory, status] = useDraft('projects', p);
  const text = p.story ?? '';
  const setText = (next: string | ((s: string) => string)) => editStory({ story: typeof next === 'string' ? next : next(text) });
  const [history, setHistory] = useState(false);
  const { data: versions } = useQuery<{ id: string; created_at: number; story: string }[]>(history ? q('story_versions', { project_id: p.id }) : null);
  const [focus, setFocus] = useState(!!focused);
  const ta = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setFocus(false); }; window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k); }, []);
  const chars = text.replace(/\s/g, '').length;
  const ai = () => {
    const el = ta.current; const [s, e] = el && el.selectionEnd > el.selectionStart ? [el.selectionStart, el.selectionEnd] : [0, text.length];
    if (!text.slice(s, e).trim()) { toast('先写点内容，或选中一段'); return; }
    openAi({
      text: text.slice(s, e), projectId: p.id, structured: true,
      modes: e - s < text.length ? ['replace', 'after', 'new-idea', 'copy'] : ['append', 'new-idea', 'copy'],
      onApply: async (r) => {
        if (r.kind !== 'text') return appendStructured(p.id, r);
        setText((t) => (r.mode === 'replace' ? t.slice(0, s) + r.text + t.slice(e) : r.mode === 'after' ? t.slice(0, e) + '\n\n' + r.text + t.slice(e) : t + '\n\n' + r.text));
      },
    });
  };
  const body = (
    <div className="writer">
      <div className="between story-tools">
        <div className="row" style={{ gap: 0 }}>
          <Select bare label={t('结构模板')} value="" options={[['', '模板'], ['三幕', '三幕'], ['Hook', 'Hook / Setup / Development / Twist / Payoff']]} onChange={(v) => { if (v) { setText((x) => (x.trim() ? x + '\n\n' : '') + t(TEMPLATES[v])); } }} />
        </div>
        <div className="row" style={{ gap: 0 }}>
          <button className="btn" onClick={() => setHistory(true)}>{t('历史版本')}</button>
          <span className="muted">{tn('{n} 字', chars)} · {t(status)}</span>
          <button className="icon-btn" onClick={ai} title={t('AI（可先选中一段）')} aria-label="AI"><Icon name="ai" /></button>
          <button className={'icon-btn' + (focus ? ' on' : '')} onClick={() => setFocus(!focus)} title={t('专注模式 (Esc 退出)')} aria-label={t('专注模式')}><Icon name="focus" /></button>
        </div>
      </div>
      <Sheet open={history} onClose={() => setHistory(false)}>
        <h2 className="h2">{t('故事历史版本')}</h2>
        <p className="muted">{t('保留最近 30 次修改前的正文。恢复后仍可找回当前版本。')}</p>
        {versions?.length === 0 && <p>{t('暂无历史版本')}</p>}
        {versions?.slice().reverse().map(v => <details key={v.id} className="section">
          <summary>{new Date(v.created_at).toLocaleString(locale())} · {tn('{n} 字', v.story.length)}</summary>
          <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{v.story || t('（空白）')}</p>
          <button className="btn line" onClick={async () => {
            if (!await flushAll()) return;
            setText(v.story);
            if (await flushAll()) { setHistory(false); toast('已恢复故事'); }
          }}>{t('恢复此版本')}</button>
        </details>)}
      </Sheet>
      <AutoText data-field="story" aria-label={t('故事正文')} tref={ta} value={text} onChange={(e) => setText(e.target.value)} placeholder={t('从这里开始写故事。自动保存。')} style={{ fontSize: 18, lineHeight: 1.9, minHeight: '50vh' }} />
    </div>
  );
  return focus ? <div className="focus-mode">{body}</div> : body;
}

// ---------- 大纲 ----------
function useRows<T extends { id: string; sort: number }>(table: 'outline_nodes' | 'shots' | 'script_elements', projectId: string) {
  const { data } = useQuery<T[]>(q(table, { project_id: projectId }));
  return useMemo(() => [...(data ?? [])].sort((a, b) => a.sort - b.sort), [data]);
}
async function move(table: 'outline_nodes' | 'shots' | 'script_elements', rows: { id: string }[], from: number, to: number) {
  if (to < 0 || to >= rows.length || from === to) return;
  const next = [...rows]; const [x] = next.splice(from, 1); next.splice(to, 0, x);
  await db.reorder(table, next.map((r, i) => ({ id: r.id, sort: i + 1 })));
}

function OutlineTab({ p }: { p: Project }) {
  const rows = useRows<OutlineNode>('outline_nodes', p.id);
  const shots = useRows<Shot>('shots', p.id);
  const elements = useRows<ScriptElement>('script_elements', p.id);
  const { query } = useRoute();
  const [drag, setDrag] = useState<number | null>(null);
  const total = rows.reduce((s, r) => s + (r.duration ?? 0), 0);
  const add = () => db.create('outline_nodes', { project_id: p.id, sort: (rows.at(-1)?.sort ?? 0) + 1, title: t('场景 {n}', { n: rows.length + 1 }) });
  return (
    <div>
      <div className="between"><span className="muted">{tn('{n} 个节点', rows.length)}{total ? ' · ' + t('约 {d}', { d: fmtDur(total) }) : ''}</span>
        <div className="row" style={{ gap: 0 }}>
          <button className="btn" onClick={() => db.batch('outline_nodes', rows.map((r) => r.id), { collapsed: !rows.every((r) => r.collapsed) })}>{t(rows.every((r) => r.collapsed) ? '全部展开' : '全部折叠')}</button>
          <button className="btn line" onClick={add}><Icon name="plus" size={16} />{t('节点')}</button>
        </div>
      </div>
      {rows.map((o, i) => (
        <div key={o.id} className={query.get('at') === o.id ? 'target-scene' : ''} draggable={drag === i} onDragOver={(e) => e.preventDefault()} onDrop={() => { if (drag !== null) void move('outline_nodes', rows, drag, i); setDrag(null); }}>
          <OutlineItem o={o} n={i + 1} shots={shots.filter(s => s.outline_id === o.id)} heading={elements.find(e => e.kind === 'scene' && e.outline_id === o.id)?.id} onDragHandle={() => setDrag(i)} onMove={(d) => move('outline_nodes', rows, i, i + d)} />
        </div>
      ))}
      {!rows.length && <div className="empty">{t('还没有大纲。新建节点，或在故事页选中文字让 AI「转大纲」，或从灵感板「转场景」。')}</div>}
    </div>
  );
}

function OutlineItem({ o, n, shots, heading, onDragHandle, onMove }: { o: OutlineNode; shots: Shot[]; heading?: string; n: number; onDragHandle: () => void; onMove: (d: number) => void }) {
  const [v, setV] = useDraft('outline_nodes', o);
  const pending = shots.filter(s => s.review_token).length;
  const { data: ideas } = useQuery<Idea[]>(q('ideas'));
  const f = (k: keyof OutlineNode, label: string) => <div><label className="label">{t(label)}</label><AutoText className="textarea" data-field={k} aria-label={t(label)} value={(v[k] as string) ?? ''} onChange={(e) => setV({ [k]: e.target.value })} /></div>;
  const toggle = () => db.patch('outline_nodes', o.id, { collapsed: !o.collapsed });
  return (
    <div className="outline-node" data-row={o.id}>
      <div className="row">
        <span className="icon-btn" style={{ cursor: 'grab' }} onPointerDown={onDragHandle} title={t('拖动排序')} aria-hidden><Icon name="drag" size={18} /></span>
        <span className="muted" style={{ width: 22 }}>{n}</span>
        <input className="plain" style={{ fontWeight: 500, fontSize: 17 }} value={v.title} onChange={(e) => setV({ title: e.target.value })} data-field="title" placeholder={t('节点名称')} />
        <DurationInput label={t('时长（秒）')} value={v.duration} onChange={duration => setV({ duration })} />
        <button className="icon-btn" onClick={toggle} aria-label={t(o.collapsed ? '展开' : '折叠')}><Icon name={o.collapsed ? 'down' : 'up'} size={18} /></button>
        <MoreButton items={() => [
          { label: '上移', icon: 'up', fn: () => onMove(-1) }, { label: '下移', icon: 'down', fn: () => onMove(1) },
          { label: '上画布', icon: 'canvas', fn: () => toCanvas({ source: 'outline', id: o.id }) },
          { label: 'AI 拆分镜', icon: 'ai', fn: () => openAi({ text: [v.title, v.location, v.characters, v.event, v.emotion].filter(Boolean).join('\n'), action: 'shots', projectId: o.project_id, structured: true, modes: ['copy'], onApply: (r) => appendStructured(o.project_id, r, o.id) }) },
          { label: '关联灵感', icon: 'link', fn: async () => { const id = await pickIdea(t('关联灵感'), o.idea_ids); if (id) await db.patch('outline_nodes', o.id, { idea_ids: [...o.idea_ids, id] }); } },
          'sep', { label: '删除', icon: 'trash', danger: true, fn: () => db.remove('outline_nodes', o.id) },
        ]} />
      </div>
      <div className="scene-summary">
        <button className="btn" onClick={() => nav(shotsLink(o.project_id, o.id))}>
          <Icon name="canvas" size={16} />{t('分镜')} · {tn('{n} 镜', shots.length)}
        </button>
        {shots.length > 0 && <span className="muted">{fmtDur(shots.reduce((sum, s) => sum + (s.duration ?? 0), 0))}</span>}
        {pending > 0 && <span className="sub">{tn('{n} 镜待复核', pending)}</span>}
        {heading && <button className="btn" onClick={() => nav(`/projects/${o.project_id}/script?at=${encodeURIComponent(heading)}`)}>{t('看剧本')}</button>}
      </div>
      {!o.collapsed && (
        <div className="grid">
          {f('location', '地点')}{f('characters', '人物')}{f('event', '事件')}{f('emotion', '情绪')}{f('function', '作用')}
          <div><label className="label">{t('关联灵感')}</label>
            {o.idea_ids.map((id) => { const i = (ideas ?? []).find((x) => x.id === id); return i ? <div key={id} className="row"><button className="ellipsis grow sub" style={{ textAlign: 'left' }} onClick={() => nav(`/ideas?sel=${id}&project=${o.project_id}`)}>{i.text.slice(0, 40)}</button><button className="icon-btn" onClick={() => db.patch('outline_nodes', o.id, { idea_ids: o.idea_ids.filter((x) => x !== id) })} aria-label={t('取消关联')}><Icon name="close" size={14} /></button></div> : null; })}
            <button className="btn" onClick={async () => { const id = await pickIdea(t('关联灵感'), o.idea_ids); if (id) await db.patch('outline_nodes', o.id, { idea_ids: [...o.idea_ids, id] }); }}><Icon name="plus" size={14} />{t('关联')}</button>
          </div>
        </div>
      )}
    </div>
  );
}
function fmtDur(seconds: number) {
  const ticks = Math.round(seconds * 100);
  return (ticks >= 6000 ? Math.floor(ticks / 6000) + t('分') : '') + (ticks % 6000) / 100 + t('秒');
}

function SceneLink({ scenes, id, project, change }: { scenes: OutlineNode[]; id: string | null; project: string; change: (id: string | null) => void }) {
  const linked = scenes.find(o => o.id === id);
  const options: [string, string][] = [['', '未关联场景'], ...scenes.map(sceneOption)];
  if (id && !linked) options.push([id, '原场景已移除']);
  return <div className="scene-link">
    <Select bare label={t('所属场景')} value={id ?? ''} options={options} onChange={v => change(v || null)} />
    {linked && <button className="btn" onClick={() => nav(`/projects/${project}/outline?at=${encodeURIComponent(linked.id)}`)}>{t('看大纲')}</button>}
  </div>;
}
const sceneOption = (o: OutlineNode, index: number): [string, string] => [o.id, t('场 {n}', { n: index + 1 }) + ' · ' + (o.title || t('未命名'))];

// ---------- 剧本 ----------
const NEXT_KIND: Record<string, string> = { scene: 'action', action: 'action', character: 'dialogue', dialogue: 'character', narration: 'action', vo: 'action', sfx: 'action', music: 'action', transition: 'scene', note: 'action' };
function ScriptTab({ p, expanded }: { p: Project; expanded?: string }) {
  const { query } = useRoute();
  const { data } = useQuery<OutlineNode[]>(q('outline_nodes', { project_id: p.id }));
  const scenes = useMemo(() => [...(data ?? [])].sort((a, b) => a.sort - b.sort), [data]);
  if (query.get('mode') !== 'shots') return <FreeScript p={p} scenes={scenes} />;
  return <Studio project={p} scenes={scenes} expanded={expanded}
    details={s => <ShotFields s={s} scenes={scenes} />} />;
}

function FreeScript({ p, scenes }: { p: Project; scenes: OutlineNode[] }) {
  const rows = useRows<ScriptElement>('script_elements', p.id);
  const [focusId, setFocusId] = useState<string | null>(null);
  const insertAfter = async (i: number, kind: string) => {
    const a = rows[i]?.sort ?? 0, b = rows[i + 1]?.sort;
    const el = await db.create('script_elements', { project_id: p.id, kind, text: '', sort: b === undefined ? a + 1 : (a + b) / 2 });
    setFocusId(el.id);
  };
  return (
    <div className="writer">
      {rows.map((el, i) => <ScriptEl scenes={scenes} key={el.id} el={el} autoFocus={focusId === el.id} onEnter={() => insertAfter(i, NEXT_KIND[el.kind] ?? 'action')} onRemove={() => { setFocusId(rows[i - 1]?.id ?? null); void db.remove('script_elements', el.id, '已删除元素'); }} projectId={p.id} />)}
      <div className="row script-add">
        {SCRIPT_KINDS.slice(0,4).map(([k, l]) => <button key={k} className="btn" onClick={() => insertAfter(rows.length - 1, k)}><Icon name="plus" size={14} />{t(l)}</button>)}
        <MoreButton label={t('更多剧本元素')} items={()=>SCRIPT_KINDS.slice(4).map(([k,label])=>({label,fn:()=>insertAfter(rows.length-1,k)}))} />
        <button className="icon-btn" title={t('AI 润色（含六段式镜头提示词）')} aria-label={t('AI 润色')} disabled={!rows.some(r => r.text.trim())} onClick={() => openAi({
          text: rows.map(r => r.text).filter(Boolean).join('\n'),
          projectId: p.id,
          action: 'shot_prompt',
          structured: true,
          modes: ['new-idea', 'copy'],
          onApply: (r) => (r.kind !== 'text' ? appendStructured(p.id, r) : undefined),
        })}><Icon name="ai" size={16} /></button>
      </div>
    </div>
  );
}
function ScriptEl({ el, autoFocus, onEnter, onRemove, projectId, scenes }: { scenes: OutlineNode[]; el: ScriptElement; autoFocus: boolean; onEnter: () => void; onRemove: () => void; projectId: string }) {
  const [{ text, outline_id }, edit] = useDraft('script_elements', el);
  const setText = (text: string) => edit({ text });
  const ta = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (autoFocus) ta.current?.focus(); }, [autoFocus]);
  const label = t(SCRIPT_KINDS.find((k) => k[0] === el.kind)?.[1] ?? el.kind);
  const cycle = (d: number) => { const i = SCRIPT_KINDS.findIndex((k) => k[0] === el.kind); void db.patch('script_elements', el.id, { kind: SCRIPT_KINDS[(i + d + SCRIPT_KINDS.length) % SCRIPT_KINDS.length][0] }); };
  return (
    <div data-row={el.id} className={'script-el ' + el.kind} onContextMenu={(e) => showMenu(e, [
      ...SCRIPT_KINDS.map(([k, l]) => ({ label: t('改为{kind}', { kind: t(l) }), fn: () => db.patch('script_elements', el.id, { kind: k }) })), 'sep',
      { label: 'AI 优化对白', icon: 'ai', fn: () => openAi({ text, action: 'dialogue', projectId, modes: ['replace', 'copy'], structured: true, onApply: (r) => (r.kind === 'text' ? setText(r.text) : appendStructured(projectId, r)) }) },
      { label: 'AI 六段式镜头提示词', icon: 'ai', fn: () => openAi({ text, action: 'shot_prompt', projectId, modes: ['replace', 'after', 'copy'], structured: true, onApply: (r) => (r.kind === 'text' ? setText(r.mode === 'after' && text.trim() ? text + '\n\n' + r.text : r.text) : appendStructured(projectId, r)) }) },
      { label: '删除', icon: 'trash', danger: true, fn: onRemove },
    ])}>
      <button className="kind" onClick={() => cycle(1)} title={t('点击切换类型')}>{label}</button>
      <AutoText data-field="text" tref={ta} value={text} onChange={(e) => setText(e.target.value)} placeholder={label}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void flushAll(); onEnter(); }
          else if (e.key === 'Tab') { e.preventDefault(); cycle(e.shiftKey ? -1 : 1); }
          else if (e.key === 'Backspace' && !text && !e.nativeEvent.isComposing) { e.preventDefault(); onRemove(); }
        }} />
      {el.kind === 'scene' && (scenes.length > 0 || outline_id) && <div className="script-scene">
        <SceneLink scenes={scenes} project={projectId} id={outline_id} change={id => edit({ outline_id: id })} />
        {outline_id && scenes.some(o => o.id === outline_id) && <button className="btn" onClick={() => nav(shotsLink(projectId, outline_id))}>{t('看分镜')}</button>}
      </div>}
    </div>
  );
}

function ShotFields({ s, scenes }: { s: Shot; scenes: OutlineNode[] }) {
  const [v,setV] = useDraft('shots', s);
  const { data: sounds } = useQuery<Asset[]>(q('assets', { kind: 'sound' }));
  const fld = (k: keyof Shot, label: string, cls = '') => (
    <div className={'field ' + cls}><label className="label">{t(label)}</label><AutoText data-field={k} aria-label={t(label)} value={(v[k] as string) ?? ''} onChange={(e) => setV({ [k]: e.target.value })} /></div>
  );
  return (
    <div className="shot-fields">
      <SceneLink scenes={scenes} project={s.project_id} id={v.outline_id} change={id => setV({ outline_id: id })} />
      {v.review_token && <button className="btn line" onClick={() => setV({review_token:null})}>{t('场景已修改 · 确认复核')}</button>}
      {fld('dialogue', '台词')}
      <details className="shot-advanced">
        <summary>{t('高级选项')}<Icon name="down" size={16} /></summary>
        <div className="shot-camera">
          <div><label className="label">{t('景别')}</label><Select label={t('景别')} value={v.shot_size} options={[['', '—'], ...SHOT_SIZES.map((x) => [x, x] as [string, string])]} onChange={(x) => setV({ shot_size: x })} /></div>
          <div><label className="label" htmlFor={'move-' + s.id}>{t('运镜')}</label><input id={'move-' + s.id} className="input" data-field="camera_move" value={v.camera_move} onChange={(e) => setV({ camera_move: e.target.value })} placeholder={t('慢推')} /></div>
        </div>
        {fld('action', '动作')}{fld('sound', '声音', 'sound-field')}{fld('music', '音乐', 'sound-field')}{fld('transition', '转场')}
        <div className="field">
          <div className="between" style={{ marginBottom: 4 }}>
            <label className="label" style={{ marginBottom: 0 }}>{t('自定义提示词')}</label>
            <button type="button" className="btn" style={{ padding: '2px 8px', minHeight: 28, fontSize: 12 }}
              onClick={() => openAi({
                text: (v.ai_prompt ?? '').trim() || [v.visual, v.shot_size, v.camera_move, v.action, v.sound].filter(Boolean).join(' · '),
                projectId: s.project_id,
                action: 'shot_prompt',
                modes: ['replace', 'append', 'copy'],
                onApply: (r) => {
                  if (r.kind !== 'text') return;
                  const cur = v.ai_prompt ?? '';
                  setV({ ai_prompt: r.mode === 'append' && cur.trim() ? cur + '\n\n' + r.text : r.text });
                },
              })}><Icon name="ai" size={14} />{t('六段式润色')}</button>
          </div>
          <AutoText data-field="ai_prompt" aria-label={t('自定义提示词')} value={v.ai_prompt ?? ''} onChange={(e) => setV({ ai_prompt: e.target.value })} />
        </div>
        {fld('note', '备注')}
        <div className="field"><label className="label">{t('素材库 · 声音')}</label>
          <div className="row wrap" style={{ gap: 4 }}>
            {(sounds ?? []).map((a) => { const on = v.sound_asset_ids.includes(a.id); return <button key={a.id} className={'btn' + (on ? ' line' : '')} onClick={() => setV({ sound_asset_ids: on ? v.sound_asset_ids.filter((x) => x !== a.id) : [...v.sound_asset_ids, a.id] })}><Icon name="sound" size={14} />{a.title || t('未命名')}</button>; })}
            {sounds && !sounds.length && <span className="muted">{t('素材库里还没有声音素材')}</span>}
          </div>
        </div>
      </details>
    </div>
  );
}

// ---------- 设定 Bible ----------
function BibleTab({ p }: { p: Project }) {
  return <BibleEditor ownerType="project" ownerId={p.id} inheritFrom={p.series_id} />;
}
export function BibleEditor({ ownerType, ownerId, inheritFrom }: { ownerType: 'project' | 'series'; ownerId: string; inheritFrom?: string | null }) {
  const { data: own } = useQuery<BibleEntry[]>(q('bible_entries', { owner_type: ownerType, owner_id: ownerId }));
  const { data: inherited } = useQuery<BibleEntry[]>(inheritFrom ? q('bible_entries', { owner_type: 'series', owner_id: inheritFrom }) : null);
  const [openSec, setOpenSec] = useLocal<string[]>('bible-open', ['character', 'world']);
  return (
    <div style={ownerType === 'series' ? { maxWidth: 860 } : undefined}>
      {inheritFrom && <div className="muted" style={{ marginBottom: 12 }}>{t('标「系列」的条目继承自系列公共设定（在项目页→系列菜单里编辑）。')}</div>}
      {BIBLE_SECTIONS.map(([k, l]) => {
        const mine = (own ?? []).filter((b) => b.section === k), inh = (inherited ?? []).filter((b) => b.section === k);
        const isOpen = openSec.includes(k);
        return (
          <div key={k} style={{ borderBottom: '1px solid var(--line)', padding: '6px 0' }}>
            <div className="between">
              <button className="row grow" style={{ minHeight: 44 }} onClick={() => setOpenSec(isOpen ? openSec.filter((x) => x !== k) : [...openSec, k])}>
                <Icon name={isOpen ? 'down' : 'chevron'} size={16} /><span style={{ fontWeight: 500 }}>{t(l)}</span><span className="muted">{mine.length + inh.length || ''}</span>
              </button>
              <button className="icon-btn" onClick={async () => { await db.create('bible_entries', { owner_type: ownerType, owner_id: ownerId, section: k, title: '' }); if (!isOpen) setOpenSec([...openSec, k]); }} aria-label={t('添加{section}', { section: t(l) })}><Icon name="plus" size={18} /></button>
            </div>
            {isOpen && <div className="stack" style={{ padding: '4px 0 12px 26px' }}>
              {inh.map((b) => <div key={b.id}><div className="row"><b>{b.title || t('未命名')}</b><span className="muted">{t('系列')}</span></div><div className="sub" style={{ whiteSpace: 'pre-wrap' }}>{b.body}</div></div>)}
              {mine.map((b) => <BibleItem key={b.id} b={b} />)}
              {!mine.length && !inh.length && <div className="muted">{t('空')}</div>}
            </div>}
          </div>
        );
      })}
    </div>
  );
}
function BibleItem({ b }: { b: BibleEntry }) {
  const [v, setV] = useDraft('bible_entries', b);
  return (
    <div>
      <div className="row"><input className="plain" style={{ fontWeight: 500 }} placeholder={t('名称')} value={v.title} onChange={(e) => setV({ title: e.target.value })} autoFocus={!b.title} />
        <button className="icon-btn" onClick={() => db.remove('bible_entries', b.id)} aria-label={t('删除')}><Icon name="trash" size={16} /></button></div>
      <AutoText className="plain sub" value={v.body} onChange={(e) => setV({ body: e.target.value })} placeholder={t('描述…')} />
    </div>
  );
}
