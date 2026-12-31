import { Picture, stopPreview, useInterruptedMedia, useMedia, useMediaProgress, useVideoPreview } from '../Media';
import { t, tn } from '../i18n';
import { CaptureButton } from './QuickCapture';
import { useRef, useState, useSyncExternalStore } from 'react';
import { useDraft } from '../drafts';
import { api, db, fileUrl, invalidate, q, retryRead, uploadFile, useQuery } from '../api';
import { nav, setQuery, useRoute } from '../router';
import { AutoText, Icon, MoreButton, Select, showMenu, timeAgo } from '../ui';
import { DownloadButton } from '../DownloadButton';
import { MusePotLoader } from '../MusePot';
import { ASSET_KINDS } from '../../shared/labels';
import type { Asset, FileRow, Idea, Project, Shot } from '../../shared/model';

const formats = [['', '全部'], ['ideas', '灵感'], ['image', '图片'], ['video', '视频'], ['audio', '声音'], ['settings', '设定']] as const;

// Uploads outlive the open detail, so leaving and returning still shows them.
type Upload = { asset: string; file: File; sent: number; saved?: string; error?: string };
let uploads: Upload[] = [];
let sending = Promise.resolve();
const watchers = new Set<() => void>();
const showUploads = (next = [...uploads]) => { uploads = next; watchers.forEach(fn => fn()); };
const watchUploads = (fn: () => void) => { watchers.add(fn); return () => { watchers.delete(fn); }; };

async function send(row: Upload) {
  try {
    row.saved ??= (await uploadFile(row.file, row.file.name, (done, total) => { row.sent = done / total; showUploads(); })).id;
    for (let last = false; ; last = true) {
      // Read the current list: it may have changed during a long upload.
      const { files } = await api<Asset>(`/api/t/assets/${row.asset}`);
      if (files.includes(row.saved)) { invalidate('/api/t/assets'); break; }
      try { await db.patch('assets', row.asset, { files: [...files, row.saved] }, { base: { files } }); break; }
      catch (e) { if (last) throw e; }
    }
    invalidate('/api/t/files');
    showUploads(uploads.filter(u => u !== row));
  } catch (e) { row.error = (e as Error).message; showUploads(); }
}
function queue(rows: Upload[]) {
  showUploads([...uploads.filter(u => !rows.includes(u)), ...rows]);
  for (const row of rows) sending = sending.then(() => send(row));
}

export function LibraryTabs({ active }: { active: string }) {
  return <div className="tabs asset-tabs">
    {formats.map(([key, label]) => <button key={key} aria-pressed={active === key} className={active === key ? 'on' : ''}
      onClick={() => nav(key === 'ideas' ? '/ideas' : '/library' + (key ? '?format=' + key : ''))}>{t(label)}</button>)}
  </div>;
}

export function Library() {
  const { query } = useRoute();
  const kind = query.get('kind') ?? '';
  const format = query.get('format') ?? '';
  const sel = query.get('sel');
  const { data: assets } = useQuery<Asset[]>(q('assets'));
  const [s, setS] = useState('');
  const { data: ideas } = useQuery<Idea[]>(!format && !kind ? q('ideas') : null);
  const { data: files = [] } = useQuery<FileRow[]>(format && format !== 'settings' ? q('files') : null);
  const matches = (text: string) => text.toLowerCase().includes(s.trim().toLowerCase());
  const media = new Set(files.filter(f => f.mime.startsWith(format + '/')).map(f => f.id));
  const shown = (assets ?? []).filter(a => (!kind || a.kind === kind) &&
    (!format || (format === 'settings' ? !['reference', 'sound'].includes(a.kind)
      : (format === 'audio' && a.kind === 'sound') || a.files.some(id => media.has(id)))) &&
    matches([a.title, a.body, ...a.tags].join(' '))).sort((a, b) => b.updated_at - a.updated_at);
  const notes = (ideas ?? []).filter(i => !i.scope_project_id && i.status !== '已归档' && matches([i.text, i.category, ...i.tags].join(' ')));
  const add = async (target: string) => {
    const a = await db.create('assets', { kind: target, title: '' });
    setQuery({ kind: target, format: null, sel: a.id }, true);
  };
  return (
    <div className="page">
      <div className="between"><h1 className="h1">{t('素材库')}</h1><div className="row page-actions"><CaptureButton /><button className="btn primary" onClick={e => showMenu(e, ASSET_KINDS.map(([k, label]) => ({ label, fn: () => add(k) })))}><Icon name="plus" size={18} />{t('新建素材')}</button></div></div>
      <LibraryTabs active={format} />
      <div className="row library-filters">
        <input className="input library-search" placeholder={t('搜索素材')} value={s} onChange={(e) => setS(e.target.value)} />
        <Select bare label={t('用途')} value={kind} options={[['', '全部用途'], ...ASSET_KINDS]} onChange={kind => setQuery({kind: kind || null, sel: null})} />
      </div>
      <div className={'split' + (sel ? ' has-detail' : '')} style={{ marginTop: 8 }}>
        <div className="list">
          {shown.map((a) => (
            <div key={a.id} className={'list-item' + (sel === a.id ? ' sel' : '')} onContextMenu={(e) => showMenu(e, [{ label: '删除', icon: 'trash', danger: true, fn: () => { if (sel === a.id) setQuery({ sel: null }); void db.remove('assets', a.id); } }])}>
              <button className="list-open" aria-label={a.title || t('未命名')} onClick={() => setQuery({ sel: a.id }, !sel)}>
              {a.files[0] ? <Thumb id={a.files.find(id => media.has(id)) ?? a.files[0]} /> : <Icon name={a.kind === 'sound' ? 'sound' : 'library'} />}
              <div className="grow"><div className="ellipsis">{a.title || t('未命名')}</div><div className="muted clamp2">{a.body || timeAgo(a.updated_at)}</div></div>
              </button>
              <MoreButton label={t('管理 {name}', { name: a.title || t('未命名') })} items={() => [{ label: '删除', icon: 'trash', danger: true, fn: () => { if (sel === a.id) setQuery({ sel: null }); void db.remove('assets', a.id); } }]} />
            </div>
          ))}
          {notes.map(i => <button key={i.id} className="list-item" onClick={() => nav('/ideas?sel=' + i.id)}>
            <Icon name="idea" /><span className="grow clamp2">{i.text || t(i.audio ? '（语音）' : '（图片）')}</span>
            <span className="muted">{t('灵感')}</span>
          </button>)}
          {assets && !shown.length && !notes.length && <div className="empty">{s || kind ?
            <button className="btn line" onClick={() => {setS(''); setQuery({kind:null});}}>{t('清除筛选')}</button> : t('暂无素材')}</div>}
        </div>
        <div className={'detail-pane' + (sel ? ' open' : '')}>{sel && <AssetDetail key={sel} id={sel} onClose={() => setQuery({ sel: null })} />}</div>
      </div>
    </div>
  );
}

function Thumb({ id }: { id: string }) {
  const { data: f } = useQuery<FileRow>(`/api/t/files/${id}`);
  if (f?.mime.startsWith('image')) return <Picture src={fileUrl(id)} alt="" style={{ width: 44, height: 44, objectFit: 'cover', borderRadius: 'var(--r)' }} />;
  return <Icon name={f?.mime.startsWith('audio') ? 'sound' : f?.mime.startsWith('video') ? 'video' : 'library'} />;
}

function AssetDetail({ id, onClose }: { id: string; onClose: () => void }) {
  const { data: a } = useQuery<Asset>(`/api/t/assets/${id}`);
  const [v, setV] = useDraft('assets', a);
  const fileIn = useRef<HTMLInputElement>(null);
  const rows = useSyncExternalStore(watchUploads, () => uploads).filter(u => u.asset === id);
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
      <div style={{ minWidth: 0 }}>
        <div className="between"><span className="label">{t('文件')}</span><button className="btn line asset-add-file" onClick={() => fileIn.current?.click()}><Icon name="plus" size={16} />{t('添加')}</button></div>
        <div className="stack" style={{ gap: 8, minWidth: 0 }}>{a.files.map((f) => <AssetFile key={f} id={f} onRemove={() => db.patch('assets', id, { files: a.files.filter((x) => x !== f) })} />)}
          {rows.map((u, i) => <div key={i} className="asset-upload">
            <div className="row"><span className="ellipsis grow">{u.file.name}</span>
              <span className="muted" role="status">{u.error ? t('上传失败') : u.sent || u === uploads.find(x => !x.error) ? t('正在上传') + ' ' + Math.floor(u.sent * 100) + '%' : t('等待上传')}</span>
              {u.error && <><button className="btn line" onClick={() => { u.error = undefined; queue([u]); }}>{t('重试')}</button>
                <button className="icon-btn" onClick={() => showUploads(uploads.filter(x => x !== u))} aria-label={t('移除')}><Icon name="close" size={16} /></button></>}
            </div>
            {u.error ? <span className="muted">{t(u.error)}</span> : <progress max={1} value={u.sent} aria-label={u.file.name} />}
          </div>)}</div>
        <input ref={fileIn} hidden type="file" multiple accept="image/*,audio/*,video/*" onChange={(e) => { queue(Array.from(e.target.files ?? [], file => ({ asset: id, file, sent: 0 }))); e.target.value = ''; }} />
      </div>
      {a.kind === 'sound' && <div><span className="label">{tn('用于（{n} 个镜头）', usedIn.length)}</span>
        {usedIn.map((s) => { const p = projects?.find((x) => x.id === s.project_id); return <button key={s.id} className="list-item" style={{ width: '100%', textAlign: 'left' }} onClick={() => nav(`/projects/${s.project_id}/script?mode=shots`)}><span className="grow ellipsis">{p?.title} · {s.visual || t('镜头')}</span><span className="muted">{s.sound}</span></button>; })}
        {!usedIn.length && <div className="muted">{t('在分镜卡展开后可关联这个声音')}</div>}
      </div>}
    </div>
  );
}

function AssetFile({ id, onRemove }: { id: string; onRemove: () => void }) {
  const key = `/api/t/files/${id}`;
  const { data: f, error, loading } = useQuery<FileRow>(key);
  if (!f) return <div className="asset-wait" role="status">{error && !loading
    ? <>{t('文件信息读取失败')}<button className="btn line" onClick={() => retryRead(key)}>{t('重试')}</button></> : t('正在加载…')}</div>;
  return (
    <div className="stack" style={{ gap: 4, minWidth: 0 }}>
      {/^(image|audio|video)/.test(f.mime) && <AssetMedia url={fileUrl(id)} type={f.mime.split('/')[0]} />}
      <div className="row" style={{ minWidth: 0 }}><span className="muted ellipsis grow">{f.name}</span><DownloadButton url={fileUrl(id)} name={f.name} /><button className="icon-btn" onClick={onRemove} aria-label={t('移除')}><Icon name="close" size={16} /></button></div>
    </div>
  );
}

function AssetMedia({ url, type }: { url: string; type: string }) {
  const original = useMedia(url);
  const preview = useVideoPreview(type === 'video' ? url : undefined);
  const progress = useMediaProgress(url), interrupted = useInterruptedMedia(url);
  const [broken, setBroken] = useState(false);
  const src = preview || original;
  const failed = broken || original === 'data:,';
  const style = { width: '100%', borderRadius: 'var(--r)' };
  return <>
    {src && !failed && (type === 'image' ? <img src={src} alt="" style={{ maxWidth: '100%', borderRadius: 'var(--r)' }} onError={() => setBroken(true)} />
      : type === 'audio' ? <audio controls src={src} style={{ width: '100%' }} onError={() => setBroken(true)} />
      : <video controls playsInline src={src} style={style} onError={() => preview ? stopPreview(url) : setBroken(true)} />)}
    {(failed || !original) && <div className={'asset-wait' + (src || type === 'audio' ? '' : ' tall')} role="status">
      {failed ? t('文件无法显示，可尝试下载') : interrupted ? t('正在恢复连接…') : t('正在加载…') + (progress === null ? '' : ' ' + Math.floor(progress * 100) + '%')}
    </div>}
  </>;
}
