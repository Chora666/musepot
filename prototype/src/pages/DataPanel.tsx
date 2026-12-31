import { t, tn, tParts, locale } from '../i18n';
import { useRef, useState } from 'react';
import { api, invalidate, run, useQuery } from '../api';
import { DownloadButton } from '../DownloadButton';
import { toast } from '../ui-store';
import { inPrivateSpace } from '../transport';
import { ask, Icon, Sheet } from '../ui';

/** 数据迁移：JSON 全量导出/导入（按 id 合并，不覆盖本地），Markdown 灵感导入 */
export function DataPanel() {
  const jsonIn = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const { data: trash, error } = useQuery<{ id: string; label: string; title: string; table: string; deleted_at: number }[]>(open ? '/api/trash' : null);
  const { data: storage } = useQuery<{ records: number; limit: number; files: number; unused: number }>(open && inPrivateSpace() ? '/api/storage' : null);
  const [busy, setBusy] = useState(false);
  const act = async (path: string, body: object, done: string) => {
    setBusy(true);
    if (await run(api(path, { body }), done)) invalidate('/api/');
    setBusy(false);
  };
  const mdIn = useRef<HTMLInputElement>(null);
  return (
    <details className="section data-panel">
      <summary>{t('数据管理')}</summary>
      <div className="row wrap" style={{ gap: 2 }}>
        <DownloadButton url="/api/export.json?files=1" name={`musepot-${new Date().toISOString().slice(0, 10)}.json`} label={t('JSON 备份')} />
        <DownloadButton url="/api/export.zip" name={`musepot-${new Date().toISOString().slice(0, 10)}.zip`} label={t('ZIP 备份')} />
        <button className="btn" onClick={() => setOpen(true)}>{t('回收站')}</button>
      </div>
      <div className="muted">{t('含已保存内容和附件，不含回收站。附件较多时建议用 ZIP。')}</div>
      <details>
        <summary>{t('导入')}</summary>
        <button className="btn" onClick={() => jsonIn.current?.click()}><Icon name="share" size={16} />{t('导入 JSON / ZIP')}</button>
        <button className="btn" onClick={() => mdIn.current?.click()}><Icon name="text" size={16} />{t('从 Markdown 导入灵感')}</button>
        <div className="muted">{t('按 ID 合并，已有数据不会被覆盖。Markdown 每段或列表项一条灵感，支持「## 分类名」和 #标签。')}</div>
      </details>
      <Sheet open={open} onClose={() => setOpen(false)}>
        <div className="between"><h2 className="h2">{t('回收站')}</h2><button className="btn" onClick={() => setOpen(false)}>{t('关闭')}</button></div>
        <p className="muted">{t('项目会一并恢复删除时的分镜、设定和画布。公共灵感和素材保留在原处。')}</p>
        {storage && <div className="between trash-usage">
          <span className="muted">{t('文件 {files} MB · 文字与索引已用 {percent}%', { files: mb(storage.files), percent: Math.ceil(storage.records / storage.limit * 100) })}</span>
          {storage.unused > 0 && <button className="btn line" disabled={busy} onClick={() => act('/api/storage/clean', {}, '已清理')}>{t('清理残留 {size} MB', { size: mb(storage.unused) })}</button>}
        </div>}
        {!!storage && storage.files > 1.8 * 2 ** 30 && <p className="muted">{t('文件接近或超过 2 GB，分享空间时可能超限。')}</p>}
        {error || (trash?.length === 0 && <div className="empty">{t('回收站为空')}</div>)}
        {trash?.map(r => <div key={r.table + r.id} className="list-item">
          <div className="grow">
            <div className="clamp2">{tParts(r.title)}</div>
            <div className="muted">{t(r.label)} · {new Date(r.deleted_at).toLocaleString(locale())}</div>
          </div>
          <button className="btn line" onClick={async () => {
            if (await run(api(`/api/t/${r.table}/${r.id}/restore`, { body: {} }), '已恢复')) invalidate('/api/');
          }}>{t('恢复')}</button>
          {inPrivateSpace() && <button className="btn danger" disabled={busy} onClick={async () => {
            if (await ask(t('永久删除「{title}」？仅由它使用的图片和视频会一并删除，无法恢复。', { title: r.title }), t('永久删除'))) void act('/api/trash/purge', { table: r.table, id: r.id }, '已永久删除');
          }}>{t('永久删除')}</button>}
        </div>)}
      </Sheet>
      <input ref={jsonIn} hidden type="file" accept="application/json,.json,.zip" onChange={async (e) => {
        const f = e.target.files?.[0]; e.target.value = ''; if (!f) return;
        const zip = f.name.toLowerCase().endsWith('.zip');
        const r = await run(api<Record<string, number>>(zip ? '/api/import.zip' : '/api/import.json', { raw: f, headers: { 'content-type': zip ? 'application/zip' : 'application/json' } }));
        if (r) { invalidate('/api/'); alertCounts(r); }
      }} />
      <input ref={mdIn} hidden type="file" accept=".md,.markdown,.txt,text/markdown,text/plain" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; const r = await run(api<{ ideas: number }>('/api/import/markdown', { raw: await f.text(), headers: { 'content-type': 'text/markdown' } })); if (r) { invalidate('/api/'); alertCounts(r); } }} />
    </details>
  );
}
const mb = (bytes: number) => (bytes / 1048576).toFixed(1);
function alertCounts(r: Record<string, number>) {
  const n = Object.values(r).reduce((a, b) => a + b, 0);
  toast(n ? tn('已导入 {n} 条（{detail}）', n, { detail: Object.entries(r).map(([k, v]) => `${k} ${v}`).join(', ') }) : t('没有新数据（id 都已存在）'));
}
