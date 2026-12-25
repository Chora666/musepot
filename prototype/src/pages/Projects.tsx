import { Picture } from '../Media';
import { t } from '../i18n';
import { CaptureButton } from './QuickCapture';
import { useMemo, useRef, useState } from 'react';
import { db, fileUrl, q, useQuery } from '../api';
import { lastOpened, resumeLabel, resumeLink, shotsLink, useRecentProjects } from '../resume';
import { nav } from '../router';
import { Icon, MoreButton, Select, Sheet, showMenu, timeAgo, useLocal, type MenuItem } from '../ui';
import { BibleEditor, RenameProject } from './Project';
import { ProjectImport } from './ProjectImport';
import { downloadProject } from '../download';
import { PROJECT_STAGES, PROJECT_TYPES } from '../../shared/labels';
import type { Canvas, Project, Series } from '../../shared/model';

export function Projects() {
  useRecentProjects();
  const { data: projects } = useQuery<Project[]>(q('projects'));
  const { data: loose } = useQuery<Canvas[]>(q('canvases', { project_id: null }));
  const { data: series } = useQuery<Series[]>(q('series'));
  const [view, setView] = useLocal<'list' | 'cover'>('project-view', 'list');
  const [type, setType] = useLocal('project-type', '');
  const [stage, setStage] = useLocal('project-stage', '');
  const [creating, setCreating] = useState<null | { series_id: string }>(null);
  const [renaming, setRenaming] = useState<Project | null>(null);
  const [seriesEdit, setSeriesEdit] = useState<Series | 'new' | null>(null);
  const [seriesBible, setSeriesBible] = useState<Series | null>(null);

  const shown = useMemo(() => (projects ?? []).filter((p) => (!type || p.type === type) && (stage ? p.stage === stage : p.stage !== '归档')).sort((a, b) => lastOpened(b) - lastOpened(a)), [projects, type, stage]);
  const groups: { s: Series | null; items: Project[] }[] = [
    ...(series ?? []).map((s) => ({ s, items: shown.filter((p) => p.series_id === s.id) })),
    { s: null, items: shown.filter((p) => !p.series_id || !(series ?? []).some((s) => s.id === p.series_id)) },
  ];
  const menu = (p: Project): MenuItem[] => [
    { label: '重命名', icon: 'edit', fn: () => setRenaming(p) },
    { label: '导出项目包', icon: 'download', fn: () => downloadProject(p) },
    { label: p.stage === '归档' ? '取消归档' : '归档', icon: 'archive', fn: () => db.patch('projects', p.id, { stage: p.stage === '归档' ? '修改' : '归档' }) },
    { label: '删除', icon: 'trash', danger: true, fn: () => db.remove('projects', p.id) },
  ];

  const actions = (p: Project) => {
    const target = resumeLink(p);
    return <>
      {target !== shotsLink(p.id) &&
        <button className="btn resume-btn" aria-label={t('继续') + ' · ' + resumeLabel(p)} title={t('继续') + ' · ' + resumeLabel(p)} onClick={() => nav(target)}><span className="ellipsis">{resumeLabel(p, true)}</span><Icon name="play" size={14} /></button>}
      <MoreButton label={t('管理 {name}', { name: p.title })} items={() => menu(p)} />
    </>;
  };

  return (
    <div className="page">
      <div className="between"><h1 className="h1">{t('项目')}</h1>
        <div className="row page-actions">
          <CaptureButton />
          <MoreButton label={t('新建')} items={() => [{ label: '新系列', icon: 'folder', fn: () => setSeriesEdit('new') }]} />
          <button className="btn primary" onClick={() => setCreating({ series_id: '' })}><Icon name="plus" size={18} />{t('新项目')}</button>
        </div>
      </div>
      <div className="row wrap project-filters">
        <Select bare label={t('类型')} value={type} options={[['', '全部类型'], ...PROJECT_TYPES.map((t) => [t, t] as [string, string])]} onChange={setType} />
        <Select bare label={t('阶段')} value={stage} options={[['', '进行中'], ...PROJECT_STAGES.map((t) => [t, t] as [string, string])]} onChange={setStage} />
        <div className="seg" style={{ marginLeft: 'auto' }}><button className={view === 'list' ? 'on' : ''} onClick={() => setView('list')} aria-pressed={view === 'list'} aria-label={t('列表')}><Icon name="list" size={18} /></button><button className={view === 'cover' ? 'on' : ''} onClick={() => setView('cover')} aria-pressed={view === 'cover'} aria-label={t('封面')}><Icon name="grid" size={18} /></button></div>
      </div>
      {!!loose?.length && <button className="btn" onClick={() => nav('/canvas')}><Icon name="canvas" size={16} />{t('画布列表')}</button>}
      {groups.map(({ s, items }) => (s || items.length) ? (
        <section key={s?.id ?? 'solo'} className="section" style={{ marginTop: 24 }}>
          <div className="section-head">
            <div className="grow"><h2 className="h2">{s ? s.title : t('独立作品')}</h2>{s?.logline && <div className="sub">{s.logline}</div>}</div>
            {s && <div className="row" style={{ gap: 0 }}>
              <button className="btn" onClick={() => setCreating({ series_id: s.id })}><Icon name="plus" size={16} />{t('作品')}</button>
              <MoreButton items={() => [{ label: '系列公共设定', icon: 'library', fn: () => setSeriesBible(s) }, { label: '编辑系列', icon: 'edit', fn: () => setSeriesEdit(s) }, { label: '删除系列（作品保留为独立作品）', icon: 'trash', danger: true, fn: () => db.remove('series', s.id) }]} />
            </div>}
          </div>
          {view === 'list' ? (
            <div className="list">
              {items.map((p) => (
                <div key={p.id} className="list-item" onContextMenu={(e) => showMenu(e, menu(p))}>
                  <button className="list-open" aria-label={p.title} onClick={() => nav('/projects/' + p.id)}>
                  <span className="project-thumb" aria-hidden="true">{p.cover && <Picture key={p.cover} src={fileUrl(p.cover)} alt="" onError={e => { e.currentTarget.hidden = true; }} />}</span>
                  <div className="grow"><div className="ellipsis" style={{ fontWeight: 500 }}>{p.title}</div><div className="muted ellipsis">{t(p.type)} · {t(p.stage)} · {timeAgo(p.updated_at)}</div></div>
                  </button>
                  {actions(p)}
                </div>
              ))}
            </div>
          ) : (
            <div className="cards">
              {items.map((p) => (
                <div key={p.id} className="card" onContextMenu={(e) => showMenu(e, menu(p))}>
                  <button className="list-open" aria-label={p.title} onClick={() => nav('/projects/' + p.id)}>
                  <div className="cover project-thumb">{p.cover && <Picture key={p.cover} src={fileUrl(p.cover)} alt="" onError={e => { e.currentTarget.hidden = true; }} />}</div>
                  <div className="ellipsis" style={{ fontWeight: 500 }}>{p.title}</div><div className="muted">{t(p.type)} · {t(p.stage)}</div>
                  </button>
                  <div className="row">{actions(p)}</div>
                </div>
              ))}
            </div>
          )}
          {!items.length && <div className="empty">{t('这个系列还没有作品')}</div>}
        </section>
      ) : null)}
      {projects && !projects.length && <div className="empty">{t('还没有项目。可以新建，或从灵感「转为项目」。')}</div>}

      {renaming && <RenameProject project={renaming} close={() => setRenaming(null)} />}
      <NewProjectSheet state={creating} onClose={() => setCreating(null)} series={series ?? []} />
      <SeriesSheet s={seriesEdit} onClose={() => setSeriesEdit(null)} />
      <Sheet open={!!seriesBible} onClose={() => setSeriesBible(null)} wide>
        {seriesBible && <><div className="h2" style={{ marginBottom: 8 }}>{seriesBible.title} · {t('系列公共设定')}</div><div className="muted" style={{ marginBottom: 12 }}>{t('系列下所有作品的「设定」页都会继承这里的内容。')}</div><BibleEditor ownerType="series" ownerId={seriesBible.id} /></>}
      </Sheet>
    </div>
  );
}

function NewProjectSheet({ state, onClose, series }: { state: { series_id: string } | null; onClose: () => void; series: Series[] }) {
  const [title, setTitle] = useState('');
  const [type, setType] = useState('创意短视频');
  const [sid, setSid] = useState('');
  const [key, setKey] = useState<unknown>(null);
  const creating=useRef(false);
  const [failure,setFailure] = useState('');
  const [uncertain,setUncertain] = useState(false);
  if (state !== key) { setFailure(''); setKey(state); setSid(state?.series_id ?? ''); }
  const open = !!state;
  const [busy,setBusy] = useState(false);
  const [importing,setImporting] = useState(false);
  async function create(){
    if (busy || uncertain || creating.current) return;
    creating.current=true;
    setBusy(true);
    setFailure('');
    try {
      const p=await db.create('projects', { title: title.trim() || t('未命名项目'), type, series_id: sid || null, last_opened_at: Date.now() });
      setTitle(''); setSid(''); onClose(); nav('/projects/' + p.id);
    } catch (e) {
      if(e instanceof DOMException && e.name==='SaveUnconfirmed')setUncertain(true);
      else setFailure(t('项目创建失败，请检查连接后再试。'));
    } finally { creating.current=false; setBusy(false); }
  }
  return (
    <Sheet open={open} onClose={()=>{if(!busy){setImporting(false);onClose();}}}>
      <div className="h2" style={{ marginBottom: 12 }}>{importing?t('导入项目交接包'):t('新项目')}</div>
      <div className="stack">
        {!importing&&<>
        <div><label className="label">{t('名称')}</label><input className="input" disabled={busy||uncertain} autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t('未命名项目')} /></div>
        <div><label className="label">{t('类型')}</label><Select value={type} options={PROJECT_TYPES} onChange={setType} /></div>
        {series.length > 0 && <div><label className="label">{t('系列（可空）')}</label><Select value={sid} options={[['', '无（独立作品）'], ...series.map((s) => [s.id, s.title] as [string, string])]} onChange={setSid} /></div>}
        <button className="btn primary" disabled={busy||uncertain} onClick={create}>{busy?t('正在创建项目…'):t('创建')}</button>
        {uncertain?<div role="alert">{t('项目保存结果未确认，请重开工作台核对项目列表。')}</div>:
          failure&&<div role="alert">{failure}</div>}
        </>}
        {!state?.series_id && <ProjectImport close={()=>{setImporting(false);onClose();}} busy={busy} setBusy={setBusy} importing={importing} toggle={setImporting}/>}
      </div>
    </Sheet>
  );
}

function SeriesSheet({ s, onClose }: { s: Series | 'new' | null; onClose: () => void }) {
  const [title, setTitle] = useState(''); const [log, setLog] = useState('');
  const [key, setKey] = useState<unknown>(null);
  if (s !== key) { setKey(s); setTitle(s && s !== 'new' ? s.title : ''); setLog(s && s !== 'new' ? s.logline ?? '' : ''); }
  return (
    <Sheet open={!!s} onClose={onClose}>
      <div className="h2" style={{ marginBottom: 12 }}>{t(s === 'new' ? '新系列' : '编辑系列')}</div>
      <div className="stack">
        <div><label className="label">{t('系列名')}</label><input className="input" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} /></div>
        <div><label className="label">{t('一句话（可空）')}</label><input className="input" value={log} onChange={(e) => setLog(e.target.value)} /></div>
        <button className="btn primary" disabled={!title.trim()} onClick={async () => { if (s === 'new') await db.create('series', { title, logline: log }); else if (s) await db.patch('series', s.id, { title, logline: log }); onClose(); }}>{t('保存')}</button>
      </div>
    </Sheet>
  );
}
