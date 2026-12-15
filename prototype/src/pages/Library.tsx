import { t, tn } from '../i18n';
import { CaptureButton } from './QuickCapture';
import { useRef, useState } from 'react';
import { useDraft } from '../drafts';
import { db, fileUrl, q, run, uploadFile, useQuery } from '../api';
import { nav, setQuery, useRoute } from '../router';
import { AutoText, Icon, MoreButton, showMenu, timeAgo } from '../ui';
import { DownloadButton } from '../DownloadButton';
import { MusePotLoader } from '../MusePot';
import { ASSET_KINDS } from '../../shared/labels';
import type { Asset, FileRow, Project, Shot } from '../../shared/model';

export function Library() {
  const { query } = useRoute();
  const kind = query.get('kind') ?? 'character';
  const sel = query.get('sel');
  const { data: assets } = useQuery<Asset[]>(q('assets'));
  const [s, setS] = useState('');
  const shown = (assets ?? []).filter((a) => a.kind === kind && (!s || (a.title + a.body + a.tags.join(' ')).toLowerCase().includes(s.toLowerCase()))).sort((a, b) => b.updated_at - a.updated_at);
  const add = async () => { const a = await db.create('assets', { kind, title: '' }); setQuery({ sel: a.id }, true); };
  return (
    <div className="page">
      <div className="between"><h1 className="h1">{t('素材库')}</h1><div className="row page-actions"><CaptureButton /><button className="btn primary" onClick={add}><Icon name="plus" size={18} />{t('新建{kind}', { kind: t(ASSET_KINDS.find(([k])=>k===kind)?.[1] ?? '') })}</button></div></div>
      <div className="tabs asset-tabs" style={{ position: 'static' }}>
        {ASSET_KINDS.map(([k, l]) => <button key={k} className={k === kind ? 'on' : ''} onClick={() => setQuery({ kind: k, sel: null })}>{t(l)} <span className="muted">{(assets ?? []).filter((a) => a.kind === k).length || ''}</span></button>)}
      </div>
      <input className="input library-search" style={{ marginTop: 12 }} placeholder={t('搜索素材')} value={s} onChange={(e) => setS(e.target.value)} />
      <div className={'split' + (sel ? ' has-detail' : '')} style={{ marginTop: 8 }}>
        <div className="list">
          {shown.map((a) => (
            <div key={a.id} className={'list-item' + (sel === a.id ? ' sel' : '')} onContextMenu={(e) => showMenu(e, [{ label: '删除', icon: 'trash', danger: true, fn: () => { if (sel === a.id) setQuery({ sel: null }); void db.remove('assets', a.id); } }])}>
              <button className="list-open" aria-label={a.title || t('未命名')} onClick={() => setQuery({ sel: a.id }, !sel)}>
              {a.files[0] ? <Thumb id={a.files[0]} /> : <Icon name={a.kind === 'sound' ? 'sound' : 'library'} />}
              <div className="grow"><div className="ellipsis">{a.title || t('未命名')}</div><div className="muted clamp2">{a.body || timeAgo(a.updated_at)}</div></div>
              </button>
              <MoreButton label={t('管理 {name}', { name: a.title || t('未命名') })} items={() => [{ label: '删除', icon: 'trash', danger: true, fn: () => { if (sel === a.id) setQuery({ sel: null }); void db.remove('assets', a.id); } }]} />
            </div>
          ))}
          {assets && !shown.length && <div className="empty">{s?<button className="btn line" onClick={()=>setS('')}>{t('清除筛选')}</button>:t('暂无{kind}', { kind: t(ASSET_KINDS.find(([k])=>k===kind)?.[1] ?? '') })}</div>}
        </div>
        <div className={'detail-pane' + (sel ? ' open' : '')}>{sel && <AssetDetail key={sel} id={sel} onClose={() => setQuery({ sel: null })} />}</div>
      </div>
    </div>
  );
}

function Thumb({ id }: { id: string }) {
  const { data: f } = useQuery<FileRow>(`/api/t/files/${id}`);
  if (f?.mime.startsWith('image')) return <img src={fileUrl(id)} alt="" style={{ width: 44, height: 44, objectFit: 'cover', borderRadius: 'var(--r)' }} />;
  return <Icon name={f?.mime.startsWith('audio') ? 'sound' : f?.mime.startsWith('video') ? 'video' : 'library'} />;
}

function AssetDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const { data: a } = useQuery<Asset>(`/api/t/assets/${id}`);
  const [v, setV] = useDraft('assets', a);
  const fileIn = useRef<HTMLInputElement>(null);
  const { data: shots } = useQuery<Shot[]>(a?.kind === 'sound' ? q('shots') : null);
  const { data: projects } = useQuery<Project[]>(a?.kind === 'sound' ? q('projects') : null);
  if (!a || !v) return <MusePotLoader />;
  const usedIn = (shots ?? []).filter((s) => s.sound_asset_ids.includes(id));
  return (
    <div className="stack">
      <div className="between"><button className="btn back" onClick={onClose}><Icon name="back" size={18} />{t('返回')}</button>
        <div className="row" style={{ marginLeft: 'auto', gap: 0 }}><MoreButton items={() => [{ label: '删除', icon: 'trash', danger: true, fn: () => { onClose(); void db.remove('assets', id); } }]} /><button className="icon-btn desk-only" onClick={onClose} aria-label={t('关闭')}><Icon name="close" /></button></div>
      </div>
      <input className="plain h2" placeholder={t('名称')} value={v.title} onChange={(e) => setV({ title: e.target.value })} autoFocus={!a.title} />
      <AutoText className="textarea" minRows={5} placeholder={t('描述、设定、使用说明…')} value={v.body} onChange={(e) => setV({ body: e.target.value })} />
      <input className="plain muted" placeholder={t('# 标签（空格分隔）')} defaultValue={v.tags.join(' ')} onChange={(e) => setV({ tags: e.target.value.split(/\s+/).filter(Boolean) })} />
      <div>
        <div className="between"><span className="label">{t('文件')}</span><button className="btn" onClick={() => fileIn.current?.click()}><Icon name="plus" size={16} />{t('添加')}</button></div>
        <div className="stack" style={{ gap: 8 }}>{a.files.map((f) => <AssetFile key={f} id={f} onRemove={() => db.patch('assets', id, { files: a.files.filter((x) => x !== f) })} />)}</div>
        <input ref={fileIn} hidden type="file" multiple accept="image/*,audio/*,video/*" onChange={async (e) => { const ids: string[] = []; for (const f of Array.from(e.target.files ?? [])) { const r = await run(uploadFile(f, f.name)); if (r) ids.push(r.id); } e.target.value = ''; await db.patch('assets', id, { files: [...a.files, ...ids] }); }} />
      </div>
      {a.kind === 'sound' && <div><span className="label">{tn('用于（{n} 个镜头）', usedIn.length)}</span>
        {usedIn.map((s) => { const p = projects?.find((x) => x.id === s.project_id); return <button key={s.id} className="list-item" style={{ width: '100%', textAlign: 'left' }} onClick={() => nav(`/projects/${s.project_id}/script?mode=shots`)}><span className="grow ellipsis">{p?.title} · {s.visual || t('镜头')}</span><span className="muted">{s.sound}</span></button>; })}
        {!usedIn.length && <div className="muted">{t('在分镜卡展开后可关联这个声音')}</div>}
      </div>}
    </div>
  );
}

function AssetFile({ id, onRemove }: { id: string; onRemove: () => void }) {
  const { data: f } = useQuery<FileRow>(`/api/t/files/${id}`);
  if (!f) return null;
  return (
    <div className="stack" style={{ gap: 4 }}>
      {f.mime.startsWith('image') && <img src={fileUrl(id)} alt="" style={{ maxWidth: '100%', borderRadius: 'var(--r)' }} />}
      {f.mime.startsWith('audio') && <audio controls src={fileUrl(id)} style={{ width: '100%' }} />}
      {f.mime.startsWith('video') && <video controls playsInline src={fileUrl(id)} style={{ width: '100%', borderRadius: 'var(--r)' }} />}
      <div className="row"><span className="muted ellipsis grow">{f.name}</span><DownloadButton url={fileUrl(id)} name={f.name} /><button className="icon-btn" onClick={onRemove} aria-label={t('移除')}><Icon name="close" size={16} /></button></div>
    </div>
  );
}
