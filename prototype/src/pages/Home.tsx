import { Picture } from '../Media';
import { t, tn, locale, getLang } from '../i18n';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api, db, fileUrl, invalidate, q, run, useQuery } from '../api';
import { lastOpened, resumeLabel, resumeLink, useRecentProjects } from '../resume';
import { nav } from '../router';
import { AboutButton, Icon, timeAgo, useMedia } from '../ui';
import { useCategories } from '../categories';
import { openAi } from '../ai';
import { pickProject, toCanvas } from '../pickers';
import { QuickCapture, addIdeaToProject } from './QuickCapture';
import { DataPanel } from './DataPanel';
import { HomeEntryGlyph, MusePotLogoSvg, MusePotSkinSwitch, useMusePotTheme } from '../MusePot';
import type { Canvas, Idea, Project } from '../../shared/model';

function RecentProject({ project }: { project: Project }) {
  const phone = useMedia('(max-width: 767px), (pointer: coarse) and (max-height: 520px)');
  const banner = useRef<HTMLElement>(null);
  const [count, setCount] = useState(1);
  useEffect(() => {
    if (phone) return;
    const observer = new ResizeObserver(([entry]) => {
      const w = entry.contentRect.width;
      setCount(w >= 1240 ? 4 : w >= 800 ? 3 : w >= 500 ? 2 : 1);
    });
    observer.observe(banner.current!);
    return () => observer.disconnect();
  }, [phone]);
  return (
    <section ref={banner} className="recent-projects" aria-label={t('继续创作')}>
      <button className="resume-banner" onClick={() => nav(resumeLink(project))}>
        <ProjectStills key={project.id} project={project} count={phone ? 1 : count} />
        <span className="resume-copy" aria-live="polite">
          <strong className="ellipsis">{project.title}</strong>
          <span className="ellipsis">{resumeLabel(project)} · {timeAgo(lastOpened(project))}</span>
          <span className="resume-action"><Icon name="play" size={16} />{t('继续创作')}</span>
        </span>
      </button>
    </section>
  );
}

function ProjectStills({ project, count }: { project: Project; count: number }) {
  const [images, setImages] = useState<string[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    api<string[]>('/api/projects/' + project.id + '/previews', { signal: controller.signal })
      .then(ids => setImages([...new Set(project.cover ? [...ids, project.cover] : ids)]))
      .catch(() => { if (!controller.signal.aborted && project.cover) setImages([project.cover]); });
    return () => controller.abort();
  }, [project.id, project.cover]);
  return <span className="resume-stills" aria-hidden="true">
    {images.slice(0, count).map(id => <Picture key={id} src={fileUrl(id)} alt="" draggable={false}
      onError={() => setImages(prev => prev.filter(file => file !== id))} />)}
  </span>;
}

export function Home() {
  useRecentProjects();
  const { skin, setSkin } = useMusePotTheme();
  const { data: ideas } = useQuery<Idea[]>(q('ideas'));
  const { data: projects } = useQuery<Project[]>(q('projects'));
  const submitting = useRef(false);
  const [busy, setBusy] = useState(false);
  async function create() {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    const canvas = await run(api<Canvas>('/api/projects/quick-create', { body: { lang: getLang() } }));
    if (!canvas) {
      submitting.current = false;
      setBusy(false);
      return;
    }
    invalidate('/api/t/projects', '/api/t/canvases');
    nav('/canvas/' + canvas.id + '?back=' + encodeURIComponent('/projects/' + canvas.project_id));
  }
  const { colorOf } = useCategories();
  const live = useMemo(() => (ideas ?? []).filter((i) => !i.scope_project_id && i.status !== '已归档'), [ideas]);
  const recentIdeas = [...live].sort((a, b) => b.created_at - a.created_at).slice(0, 5);
  const recent = (projects ?? []).filter(p => p.stage !== '归档').sort((a,b) => lastOpened(b) - lastOpened(a))[0];
  const [seed, setSeed] = useState(() => Math.random());
  const random = live.length ? live[Math.floor(seed * live.length) % live.length] : null;
  const today = new Date().toLocaleDateString(locale(), { month: 'long', day: 'numeric', weekday: 'long' });

  const combine = () => {
    if (!random || live.length < 2) return;
    const others = live.filter((i) => i.id !== random.id);
    const other = others[Math.floor(Math.random() * others.length)];
    openAi({ text: t('灵感 A：{a}\n\n灵感 B：{b}', { a: random.text, b: other.text }), action: 'combine', modes: ['new-idea', 'copy'] });
  };

  return (
    <div className="page home-page">
      <header className="home-masthead">
        <div className="home-masthead-main">
          <h1 className="h1 musepot-home-masthead">
            <MusePotLogoSvg height={56} className="musepot-home-logo" />
          </h1>
          <p className="home-tagline">{t('专为你打造的私人影视创作台')}</p>
        </div>
        <div className="home-masthead-meta">
          <span className="muted">{today}</span>
          <span className="musepot-home-skin"><MusePotSkinSwitch skin={skin} onChange={setSkin} /></span>
        </div>
      </header>

      {recent && <RecentProject project={recent} />}

      <section className="home-deck" aria-label={t('常用入口')}>
        <button
          type="button"
          className="card home-shortcut"
          onClick={create} disabled={busy} aria-busy={busy}
        >
          <span className="home-shortcut-stage" aria-hidden="true">
            <HomeEntryGlyph kind="canvas" />
          </span>
          <span className="home-shortcut-foot">
            <strong className="home-shortcut-title">{t('快速创作')}</strong>
            <Icon name="chevron" size={16} />
          </span>
        </button>
        <button
          type="button"
          className="card home-shortcut"
          onClick={() => nav('/projects')}
        >
          <span className="home-shortcut-stage" aria-hidden="true">
            <HomeEntryGlyph kind="storyboard" />
          </span>
          <span className="home-shortcut-foot">
            <strong className="home-shortcut-title">{t('我的项目')}</strong>
            <Icon name="chevron" size={16} />
          </span>
        </button>
        <QuickCapture />
      </section>

      {recentIdeas.length > 0 && <section className="section">
        <div className="section-head"><h2 className="h2">{t('最近灵感')}</h2><button className="btn" onClick={() => nav('/ideas')}>{t('查看全部')}</button></div>
          <div className="list">
            {recentIdeas.map((i) => (
              <button key={i.id} className="list-item" style={{ textAlign: 'left', width: '100%' }} onClick={() => nav(`/ideas?sel=${i.id}`)}>
                <span className="dot" style={{ background: colorOf(i.category), marginTop: 9 }} />
                <div className="grow"><div className="clamp2">{i.text || t(i.audio ? '（语音）' : '（图片）')}</div><div className="muted">{t(i.category)} · {timeAgo(i.created_at)}</div></div>
              </button>
            ))}
          </div>
      </section>}

      {random && (
        <section className="section">
          <div className="section-head"><h2 className="h2">{t('随机翻阅')}</h2><span className="muted">{tn('{n} 条里的一条', live.length)}</span></div>
          <div className="random-card">
            <div className="muted" style={{ marginBottom: 6 }}>{t(random.category)} · {timeAgo(random.created_at)}</div>
            <div className="text clamp4" onClick={() => nav(`/ideas?sel=${random.id}`)} style={{ cursor: 'pointer' }}>{random.text || t('（无文字）')}</div>
            <div className="row wrap" style={{ marginTop: 12, gap: 2 }}>
              <button className="btn" onClick={() => setSeed(Math.random())}><Icon name="refresh" size={16} />{t('再来一条')}</button>
              <button className="btn" onClick={() => openAi({ text: random.text, action: 'diverge', modes: ['append', 'new-idea', 'copy'], onApply: async (r) => { if (r.kind === 'text') await db.patch('ideas', random.id, { text: random.text + '\n\n' + r.text, status: '待发展' }); } })}><Icon name="ai" size={16} />{t('继续发展')}</button>
              <button className="btn" onClick={async () => { const p = await pickProject(t('加入项目')); if (p) await addIdeaToProject(random.id, p); }}><Icon name="folder" size={16} />{t('加入项目')}</button>
              <button className="btn" disabled={live.length < 2} onClick={combine}><Icon name="merge" size={16} />{t('组合')}</button>
              <button className="btn" onClick={() => toCanvas({ source: 'idea', id: random.id })}><Icon name="canvas" size={16} />{t('上画布')}</button>
            </div>
          </div>
        </section>
      )}
      <DataPanel />
      <AboutButton />
    </div>
  );
}
