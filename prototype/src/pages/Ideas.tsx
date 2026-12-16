import { Picture, Sound, MediaLink } from '../Media';
import { t, tn } from '../i18n';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useDraft } from '../drafts';
import { api, db, fileUrl, invalidate, q, run, uploadFile, useQuery } from '../api';
import { nav, setQuery, useRoute } from '../router';
import { AutoText, Icon, MoreButton, Select, Sheet, showMenu, timeAgo, useLocal, type MenuItem } from '../ui';
import { openAi } from '../ai';
import { pickIdea, pickProject, toCanvas } from '../pickers';
import { CaptureButton, addIdeaToProject } from './QuickCapture';
import { LibraryTabs } from './Library';
import { MusePotLoader } from '../MusePot';
import { toast } from '../ui-store';
import { IDEA_STATUSES, PROJECT_TYPES } from '../../shared/labels';
import { CategoryManager, CategorySelect, useCategories } from '../categories';
import type { Idea, IdeaLink, Project, ProjectIdea, Series } from '../../shared/model';

type Filters = { cats: string[]; statuses: string[]; pinned: boolean; tag: string; withScoped: boolean };
const F0: Filters = { cats: [], statuses: [], pinned: false, tag: '', withScoped: false };

export function Ideas() {
  const { query } = useRoute();
  const sel = query.get('sel');
  const { data: ideas } = useQuery<Idea[]>(q('ideas'));
  const [search, setSearch] = useState('');
  const [f, setF] = useLocal<Filters>('idea-filters', F0);
  const [view, setView] = useLocal<'list' | 'card'>('idea-view', 'list');
  const [panel, setPanel] = useState(false);
  const [manage, setManage] = useState(false);
  const { cats, colorOf } = useCategories();
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  useEffect(() => { const h = () => searchRef.current?.focus(); window.addEventListener('studio:search', h); return () => window.removeEventListener('studio:search', h); }, []);

  const shown = useMemo(() => {
    const n = search.trim().toLowerCase();
    return (ideas ?? []).filter((i) =>
      (f.withScoped || !i.scope_project_id) &&
      (f.statuses.length ? f.statuses.includes(i.status) : i.status !== '已归档') &&
      (!f.cats.length || f.cats.includes(i.category)) && (!f.pinned || i.pinned) &&
      (!f.tag || i.tags.includes(f.tag)) &&
      (!n || i.text.toLowerCase().includes(n) || i.tags.some((t) => t.toLowerCase().includes(n)) || i.category.includes(n)),
    ).sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updated_at - a.updated_at);
  }, [ideas, search, f]);
  const allTags = useMemo(() => [...new Set((ideas ?? []).flatMap((i) => i.tags))].sort(), [ideas]);
  const activeFilters = f.cats.length + f.statuses.length + (f.pinned ? 1 : 0) + (f.tag ? 1 : 0) + (f.withScoped ? 1 : 0);

  const click = (e: React.MouseEvent, id: string) => {
    if (picked || e.metaKey || e.ctrlKey || e.shiftKey) {
      const s = new Set(picked ?? []); s.has(id) ? s.delete(id) : s.add(id); setPicked(s); return;
    }
    setQuery({ sel: id, project: null }, !sel);
  };
  const menuFor = (i: Idea): MenuItem[] => [
    { label: i.pinned ? '取消置顶' : '置顶', icon: 'pin', fn: () => db.patch('ideas', i.id, { pinned: !i.pinned }) },
    { label: '加入项目', icon: 'folder', fn: async () => { const p = await pickProject(t('加入项目')); if (p) await addIdeaToProject(i.id, p); } },
    { label: '上画布', icon: 'canvas', fn: () => toCanvas({ source: 'idea', id: i.id }) },
    { label: '多选', icon: 'check', fn: () => setPicked(new Set([i.id])) },
    'sep',
    { label: '归档', icon: 'archive', fn: () => db.patch('ideas', i.id, { status: '已归档' }) },
    { label: '删除', icon: 'trash', danger: true, fn: () => { if (sel === i.id) setQuery({ sel: null }); void db.remove('ideas', i.id); } },
  ];
  const pickedIds = [...(picked ?? [])];
  if (ideas?.length === 0 && !sel) return <div className="page">
    <h1 className="h1">{t('素材库')}</h1>
    <LibraryTabs active="ideas" />
    <div className="empty"><button className="btn line" onClick={()=>window.dispatchEvent(new Event('studio:capture'))}><Icon name="edit" />{t('记灵感')}</button></div>
  </div>;

  return (
    <div className="page">
      <div className="between"><h1 className="h1">{t('素材库')}</h1>
        <div className="row page-actions"><CaptureButton />
          <div className="seg"><button className={view === 'list' ? 'on' : ''} onClick={() => setView('list')} aria-label={t('列表')}><Icon name="list" size={18} /></button><button className={view === 'card' ? 'on' : ''} onClick={() => setView('card')} aria-label={t('卡片')}><Icon name="grid" size={18} /></button></div>
          <button className={'btn' + (picked ? ' line' : '')} onClick={() => setPicked(picked ? null : new Set())}>{t(picked ? '完成' : '选择')}</button>
        </div>
      </div>
      <LibraryTabs active="ideas" />
      <div className="row library-search" style={{ marginTop: 14 }}>
        <div className="row grow" style={{ background: 'var(--edit)', borderRadius: 'var(--r)', padding: '0 10px' }}>
          <Icon name="search" size={18} /><input ref={searchRef} className="plain" style={{ padding: '10px 0' }} placeholder={t('搜索灵感、标签')} value={search} onChange={(e) => setSearch(e.target.value)} />
          {search && <button className="icon-btn" onClick={() => setSearch('')} aria-label={t('清除')}><Icon name="close" size={16} /></button>}
        </div>
        <button className={'btn line'} onClick={() => setPanel(true)}><Icon name="filter" size={18} />{t('筛选')}{activeFilters ? ` ${activeFilters}` : ''}</button>
      </div>
      <div className="row wrap muted" style={{ marginTop: 8, gap: 12 }}>
        <span>{tn('{n} 条', shown.length)}</span>
        {f.cats.map((c) => <button key={c} className="tag" onClick={() => setF({ ...f, cats: f.cats.filter((x) => x !== c) })}>{t(c)} ×</button>)}
        {f.statuses.map((c) => <button key={c} className="tag" onClick={() => setF({ ...f, statuses: f.statuses.filter((x) => x !== c) })}>{t(c)} ×</button>)}
        {f.tag && <button className="tag" onClick={() => setF({ ...f, tag: '' })}>#{f.tag} ×</button>}
        {(activeFilters > 0 || search) && <button className="tag" onClick={() => {setF(F0);setSearch('');}}>{t('清除筛选')}</button>}
      </div>

      {picked && (
        <div className="row wrap" style={{ position: 'sticky', top: 0, zIndex: 4, background: 'var(--bg)', padding: '8px 0', borderBottom: '1px solid var(--line)', gap: 2 }}>
          <span className="muted" style={{ marginRight: 6 }}>{t('已选')} {picked.size}</span>
          <button className="btn" onClick={() => setPicked(new Set(shown.map((i) => i.id)))}>{t('全选')}</button>
          <button className="btn" disabled={picked.size < 2} onClick={async () => { const m = await run(api<Idea>('/api/ideas/merge', { body: { ids: pickedIds } }), '已合并，原灵感已归档并互链'); if (m) { invalidate('/api/t/'); setPicked(null); setQuery({ sel: m.id }); } }}><Icon name="merge" size={16} />{t('合并')}</button>
          <Select bare label={t('批量状态')} value="" options={[['', '设状态…'], ...IDEA_STATUSES.map((s) => [s, s] as [string, string])]} onChange={(v) => v && db.batch('ideas', pickedIds, { status: v })} />
          <CategorySelect value="" placeholder={t('设分类…')} onChange={(v) => { if (v) void db.batch('ideas', pickedIds, { category: v }); }} />
          <button className="btn" disabled={!picked.size} onClick={async () => { const p = await pickProject(t('加入项目')); if (p) { for (const id of pickedIds) await addIdeaToProject(id, p); } }}>{t('加入项目')}</button>
          <button className="btn" disabled={!picked.size} onClick={() => toCanvas({ source: 'ideas', ids: pickedIds })}>{t('上画布')}</button>
          <button className="btn" disabled={picked.size < 2} onClick={() => openAi({ text: (ideas ?? []).filter((i) => picked.has(i.id)).map((i, n) => t('灵感 {n}：{text}', { n: n + 1, text: i.text })).join('\n\n'), action: 'combine', modes: ['new-idea', 'copy'] })}><Icon name="ai" size={16} />{t('组合')}</button>
          <button className="btn danger" disabled={!picked.size} onClick={async () => { await db.batch('ideas', pickedIds, { status: '已归档' }); toast(tn('已归档 {n} 条', picked.size)); setPicked(new Set()); }}>{t('归档')}</button>
        </div>
      )}

      <div className={'split' + (sel ? ' has-detail' : '')} style={{ marginTop: 8 }}>
        <div>
          {view === 'list' ? (
            <div className="list">
              {shown.map((i) => (
                <div key={i.id} className={'list-item' + (sel === i.id ? ' sel' : '')} onClick={(e) => click(e, i.id)} onContextMenu={(e) => showMenu(e, menuFor(i))}>
                  {picked ? <span className={'check' + (picked.has(i.id) ? ' on' : '')} style={{ marginTop: 3 }}>{picked.has(i.id) && <Icon name="check" size={14} stroke={2.2} />}</span> : <span className="dot" style={{ background: colorOf(i.category), marginTop: 9 }} />}
                  <div className="grow">
                    <div className="clamp2">{i.text || t(i.audio ? '（语音灵感）' : '（图片灵感）')}</div>
                    <div className="row wrap muted" style={{ gap: 10 }}>
                      <span>{t(i.category)}</span><span>{t(i.status)}</span>{i.pinned && <span className="pin-mark" title={t('置顶')}><Icon name="pin" size={15} /></span>}
                      {i.images.length > 0 && <span>{tn('图 {n}', i.images.length)}</span>}{i.audio && <span>{t('语音')}</span>}
                      {i.tags.slice(0, 3).map((t) => <span key={t}>#{t}</span>)}<span>{timeAgo(i.updated_at)}</span>
                    </div>
                  </div>
                  {i.images[0] && <Picture src={fileUrl(i.images[0])} alt="" style={{ width: 52, height: 52, objectFit: 'cover', borderRadius: 'var(--r)' }} />}
                  {!picked && <div className="hover-actions" onClick={(e) => e.stopPropagation()}>
                    <button className="icon-btn idea-pin" aria-pressed={!!i.pinned} aria-label={t(i.pinned ? '取消置顶' : '置顶')} title={t(i.pinned ? '取消置顶' : '置顶')} onClick={() => db.patch('ideas', i.id, { pinned: !i.pinned })}><Icon name="pin" size={18} /></button>
                    <button className="icon-btn" title={t('上画布')} onClick={() => toCanvas({ source: 'idea', id: i.id })}><Icon name="canvas" size={18} /></button>
                    <MoreButton items={() => menuFor(i)} />
                  </div>}
                </div>
              ))}
            </div>
          ) : (
            <div className="cards">
              {shown.map((i) => (
                <div key={i.id} className={'card' + (sel === i.id || picked?.has(i.id) ? ' sel' : '')} onClick={(e) => click(e, i.id)} onContextMenu={(e) => showMenu(e, menuFor(i))}>
                  {i.images[0] && <div className="cover"><Picture src={fileUrl(i.images[0])} alt="" /></div>}
                  <div className="clamp4" style={{ fontSize: 15 }}>{i.text || t('（无文字）')}</div>
                  <div className="row muted" style={{ marginTop: 8, gap: 8 }}><span className="dot" style={{ background: colorOf(i.category) }} />{t(i.category)} · {t(i.status)}{i.pinned && <span className="pin-mark" title={t('置顶')}><Icon name="pin" size={15} /></span>}</div>
                </div>
              ))}
            </div>
          )}
          {ideas && !shown.length && <div className="empty">{t('没有符合条件的灵感')}</div>}
        </div>
        <div className={'detail-pane' + (sel ? ' open' : '')}>
          {sel && <IdeaDetail key={sel} id={sel} projectId={query.get('project')} onClose={() => setQuery({ sel: null, project: null })} />}
        </div>
      </div>

      <Sheet open={panel} onClose={() => setPanel(false)}>
        <div className="between"><span className="h2">{t('筛选')}</span><button className="btn" onClick={() => setF(F0)}>{t('重置')}</button></div>
        <div className="between" style={{ marginTop: 14 }}><span className="label" style={{ margin: 0 }}>{t('类型')}</span><button className="btn" onClick={() => { setPanel(false); setManage(true); }}><Icon name="edit" size={14} />{t('管理类型')}</button></div>
        <div className="row wrap" style={{ gap: 4 }}>{cats.map(({ name: c }) => <button key={c} className={'btn' + (f.cats.includes(c) ? ' line' : '')} onClick={() => setF({ ...f, cats: f.cats.includes(c) ? f.cats.filter((x) => x !== c) : [...f.cats, c] })}><span className="dot" style={{ background: colorOf(c) }} />{t(c)}</button>)}</div>
        <div className="label" style={{ marginTop: 14 }}>{t('状态（不选时隐藏已归档）')}</div>
        <div className="row wrap" style={{ gap: 4 }}>{IDEA_STATUSES.map((c) => <button key={c} className={'btn' + (f.statuses.includes(c) ? ' line' : '')} onClick={() => setF({ ...f, statuses: f.statuses.includes(c) ? f.statuses.filter((x) => x !== c) : [...f.statuses, c] })}>{t(c)}</button>)}</div>
        {allTags.length > 0 && <><div className="label" style={{ marginTop: 14 }}>{t('标签')}</div><Select value={f.tag} options={[['', '全部'], ...allTags.map((t) => [t, '#' + t] as [string, string])]} onChange={(v) => setF({ ...f, tag: v })} /></>}
        <div className="stack" style={{ marginTop: 14, gap: 4 }}>
          <button className="row btn" style={{ justifyContent: 'flex-start' }} onClick={() => setF({ ...f, pinned: !f.pinned })}><span className={'check' + (f.pinned ? ' on' : '')}>{f.pinned && <Icon name="check" size={14} />}</span>{t('只看置顶')}</button>
          <button className="row btn" style={{ justifyContent: 'flex-start' }} onClick={() => setF({ ...f, withScoped: !f.withScoped })}><span className={'check' + (f.withScoped ? ' on' : '')}>{f.withScoped && <Icon name="check" size={14} />}</span>{t('包含项目专属灵感')}</button>
        </div>
        <button className="btn primary" style={{ width: '100%', marginTop: 16 }} onClick={() => setPanel(false)}>{tn('查看 {n} 条', shown.length)}</button>
      </Sheet>
      <CategoryManager open={manage} onClose={() => { setManage(false); setPanel(true); }} />
    </div>
  );
}

export function IdeaDetail({ id, projectId, onClose }: { id: string; projectId: string | null; onClose: () => void }) {
  const { data: original } = useQuery<Idea>(`/api/t/ideas/${id}`);
  const { data: links } = useQuery<IdeaLink[]>(q('idea_links'));
  const { data: ideas } = useQuery<Idea[]>(q('ideas'));
  const { data: refs } = useQuery<ProjectIdea[]>(q('project_ideas', { idea_id: id }));
  const { data: projects } = useQuery<Project[]>(q('projects'));
  const [idea, edit] = useDraft('ideas', original);
  const text = idea?.text;
  const setText = (text: string) => edit({ text });
  const [toProject, setToProject] = useState(false);
  const ta = useRef<HTMLTextAreaElement>(null);
  const fileIn = useRef<HTMLInputElement>(null);
  if (!idea) return <MusePotLoader />;
  if (idea.deleted_at) return <div className="empty">{t('这条灵感已删除。')}<button className="btn" onClick={onClose}>{t('返回')}</button></div>;

  const linked = (links ?? []).filter((l) => l.a_id === id || l.b_id === id).map((l) => ({ link: l, idea: (ideas ?? []).find((i) => i.id === (l.a_id === id ? l.b_id : l.a_id)) })).filter((x) => x.idea);
  const usedIn = (refs ?? []).map((r) => ({ ref: r, p: (projects ?? []).find((p) => p.id === r.project_id) })).filter((x) => x.p);
  const derived = (projects ?? []).filter((p) => p.source_idea_id === id);
  const destination=projectId||idea.scope_project_id||(usedIn.length===1?usedIn[0].p?.id:undefined);
  const destinationName=projects?.find(p=>p.id===destination)?.title;
  const patch = (p: Partial<Idea>) => db.patch('ideas', id, p).then(() => invalidate(`/api/t/ideas/${id}`));

  const ai = () => {
    const el = ta.current; const cur = text ?? '';
    const [s, e] = el && el.selectionEnd > el.selectionStart ? [el.selectionStart, el.selectionEnd] : [0, cur.length];
    openAi({
      text: cur.slice(s, e), projectId: projectId || idea.scope_project_id || undefined, modes: el && e - s < cur.length ? ['replace', 'after', 'new-idea', 'copy'] : ['append', 'new-idea', 'copy'],
      onApply: (r) => { if (r.kind !== 'text') return; const t = text ?? ''; setText(r.mode === 'replace' ? t.slice(0, s) + r.text + t.slice(e) : r.mode === 'after' ? t.slice(0, e) + '\n' + r.text + t.slice(e) : t + '\n\n' + r.text); },
    });
  };

  return (
    <div className="stack" style={{ gap: 16 }}>
      <div className="between">
        <button className="btn back" onClick={onClose}><Icon name="back" size={18} />{t('返回')}</button>
        <div className="row" style={{ marginLeft: 'auto', gap: 0 }}>
          <button className="icon-btn idea-pin" aria-pressed={!!idea.pinned} onClick={() => patch({ pinned: !idea.pinned })} aria-label={t(idea.pinned ? '取消置顶' : '置顶')} title={t(idea.pinned ? '取消置顶' : '置顶')}><Icon name="pin" /></button>
          <button className="icon-btn" onClick={ai} title={t('AI（先选中文字可只处理选中部分）')} aria-label="AI"><Icon name="ai" /></button>
          <button className="btn line" onClick={() => toCanvas({ source: 'idea', id, project_id: destination })} aria-label={t('上画布')}>
            <Icon name="canvas" size={16}/>{t('上画布')}</button>
          <MoreButton items={() => [
            { label: '转为项目', icon: 'folder', fn: () => setToProject(true) },
            { label: '归档', icon: 'archive', fn: () => patch({ status: '已归档' }) },
            { label: '删除', icon: 'trash', danger: true, fn: () => { onClose(); void db.remove('ideas', id); } },
          ]} />
          <button className="icon-btn desk-only" onClick={onClose} aria-label={t('关闭')}><Icon name="close" /></button>
        </div>
      </div>
      {destinationName&&<div className="muted ellipsis" style={{textAlign:'right',marginTop:-10}}>→ {destinationName}</div>}
      <div className="row wrap idea-meta">
        <CategorySelect value={idea.category} onChange={(v) => patch({ category: v })} />
        <Select bare label={t('状态')} value={idea.status} options={IDEA_STATUSES} onChange={(v) => patch({ status: v })} />
        <span className="muted">{t('{time} 记下', { time: timeAgo(idea.created_at) })}</span>
      </div>
      <AutoText tref={ta} value={text ?? ''} onChange={(e) => setText(e.target.value)} style={{ fontSize: 18, lineHeight: 1.8 }} placeholder={t('写点什么…')} minRows={3} />
      <input className="plain muted" style={{ fontSize: 14 }} placeholder={t('# 标签（空格分隔）')} defaultValue={idea.tags.join(' ')} onChange={(e) => edit({ tags: e.target.value.split(/[,，\s#]+/).filter(Boolean) })} />
      {idea.audio && <Sound controls src={fileUrl(idea.audio)} style={{ width: '100%' }} />}
      <div>
        <div className="thumbs">
          {idea.images.map((f) => <div key={f} style={{ position: 'relative' }}><MediaLink href={fileUrl(f)} target="_blank" rel="noreferrer"><Picture src={fileUrl(f)} alt="" style={{ width: 96, height: 96 }} /></MediaLink><button className="icon-btn" style={{ position: 'absolute', right: -6, top: -6, width: 28, height: 28, background: 'var(--bg2)' }} onClick={() => patch({ images: idea.images.filter((x) => x !== f) })} aria-label={t('移除图片')}><Icon name="close" size={14} /></button></div>)}
          <button className="icon-btn" style={{ width: 96, height: 96, border: '1px dashed var(--line)' }} onClick={() => fileIn.current?.click()} aria-label={t('添加图片')}><Icon name="image" /></button>
        </div>
        <input ref={fileIn} type="file" accept="image/*" multiple hidden onChange={async (e) => { const ids: string[] = []; for (const f of Array.from(e.target.files ?? [])) { const r = await run(uploadFile(f, f.name)); if (r) ids.push(r.id); } e.target.value = ''; await patch({ images: [...idea.images, ...ids] }); }} />
      </div>

      <hr className="sep" />
      <div>
        <div className="between"><span className="label">{t('关联项目')}</span><button className="btn" onClick={async () => { const p = await pickProject(t('加入项目')); if (p) { await addIdeaToProject(id, p); invalidate('/api/t/project_ideas', `/api/t/ideas/${id}`); } }}><Icon name="plus" size={16} />{t('加入')}</button></div>
        {usedIn.map(({ ref, p }) => <div key={ref.id} className="between" style={{ padding: '6px 0' }}><button className="row" onClick={() => nav(`/projects/${p!.id}/board`)}><Icon name="folder" size={16} />{p!.title}<span className="muted">{ref.note}</span></button><button className="icon-btn" onClick={() => db.remove('project_ideas', ref.id, '已移出项目')} aria-label={t('移出')}><Icon name="close" size={16} /></button></div>)}
        {derived.map((p) => <div key={p.id} className="muted" style={{ padding: '4px 0' }}>{t('由此灵感转成项目：')}<button className="tag" style={{ color: 'var(--fg2)' }} onClick={() => nav(`/projects/${p.id}`)}>{p.title}</button></div>)}
        {!usedIn.length && !derived.length && <div className="muted">{t('还没有关联项目')}</div>}
      </div>
      <div>
        <div className="between"><span className="label">{t('关联灵感')}</span><button className="btn" onClick={async () => { const o = await pickIdea(t('关联到…'), [id, ...linked.map((l) => l.idea!.id)]); if (o) { await db.create('idea_links', { a_id: id, b_id: o }); } }}><Icon name="link" size={16} />{t('关联')}</button></div>
        {linked.map(({ link, idea: o }) => <div key={link.id} className="between" style={{ padding: '6px 0' }}><button className="ellipsis grow" style={{ textAlign: 'left' }} onClick={() => setQuery({ sel: o!.id, project: null }, true)}>{o!.text.slice(0, 60) || t('（无文字）')}</button><button className="icon-btn" onClick={() => db.remove('idea_links', link.id, '已取消关联')} aria-label={t('取消关联')}><Icon name="close" size={16} /></button></div>)}
        {!linked.length && <div className="muted">{t('还没有关联灵感')}</div>}
      </div>
      <ToProjectSheet open={toProject} onClose={() => setToProject(false)} idea={idea} />
    </div>
  );
}

function ToProjectSheet({ open, onClose, idea }: { open: boolean; onClose: () => void; idea: Idea }) {
  const [title, setTitle] = useState(idea.text.split('\n')[0].slice(0, 24));
  const [type, setType] = useState('创意短视频');
  const [series, setSeries] = useState('');
  const { data: allSeries } = useQuery<Series[]>(open ? q('series') : null);
  return (
    <Sheet open={open} onClose={onClose}>
      <div className="h2" style={{ marginBottom: 12 }}>{t('转为项目')}</div>
      <div className="stack">
        <div><label className="label">{t('项目名')}</label><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} /></div>
        <div><label className="label">{t('类型')}</label><Select value={type} options={PROJECT_TYPES} onChange={setType} /></div>
        {(allSeries?.length ?? 0) > 0 && <div><label className="label">{t('系列（可空）')}</label><Select value={series} options={[['', '无（独立作品）'], ...(allSeries ?? []).map((s) => [s.id, s.title] as [string, string])]} onChange={setSeries} /></div>}
        <div className="muted">{t('原灵感会保留，并作为项目的来源灵感出现在灵感板。')}</div>
        <button className="btn primary" onClick={async () => { const p = await run(api<Project>(`/api/ideas/${idea.id}/to-project`, { body: { title, type, series_id: series || null } })); if (p) { invalidate('/api/t/'); onClose(); nav(`/projects/${p.id}`); } }}>{t('创建项目')}</button>
      </div>
    </Sheet>
  );
}
