import { request as fetch, inSpace } from './transport';
import { t, locale } from './i18n';
import { useEffect, useRef, useState } from 'react';
import { flushAll } from './drafts';
import { toast } from './ui-store';
import { Icon } from './ui';
import { isPhoneLike, saveFrom, saveLabel, usePrefetched } from './download';

/** 按设备分流的保存按钮：手机→分享面板（已预取）；电脑→选择保存位置 */
export function DownloadButton({ url, name, label, className = 'btn' }: { url: string; name: string; label?: string; className?: string }) {
  const dynamic = !url.startsWith('/api/files/');
  const file = usePrefetched(dynamic ? null : url, name);
  if (dynamic) return <ExportButton key={url + name} url={url} name={name} label={label ?? t('导出')} className={className} />;
  return <button className={className} onClick={() => saveFrom(url, name, file)}><Icon name="download" size={16} />{label ? `${label}` : saveLabel()}</button>;
}

function ExportButton({ url, name, label, className }: { url: string; name: string; label: string; className: string }) {
  const [snapshot, setSnapshot] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const revision = useRef(0);
  useEffect(() => {
    const reset = () => { revision.current++; setSnapshot(null); };
    window.addEventListener('studio:changed', reset);
    return () => window.removeEventListener('studio:changed', reset);
  }, []);

  async function prepare() {
    setBusy(true);
    try {
      if (!await flushAll()) throw new Error('还有未同步的草稿，请先处理保存失败');
      const rev = revision.current;
      const res = await fetch(url, { cache: 'no-store' });
      if (!res.ok) throw new Error((await res.json()).error || '导出失败');
      const blob = await res.blob();
      if (rev !== revision.current) throw new Error('内容已变化，请重新导出');
      return new File([blob], name, { type: blob.type });
    } finally { setBusy(false); }
  }
  function click() {
    if (snapshot) {
      saveFrom(url, name, snapshot);
      setSnapshot(null);
    } else if ((isPhoneLike() || inSpace()) && typeof navigator.canShare === 'function') {
      void prepare().then(setSnapshot).catch(e => toast(e.message, 'err'));
    } else saveFrom(url, name, null, prepare);
  }
  return <button className={className} disabled={busy} onClick={click}>
    <Icon name="download" size={16} />{busy ? t('正在准备…') : snapshot ? t(navigator.canShare({ files: [snapshot] }) ? '分享备份' : '下载备份') + ' · ' + new Date(snapshot.lastModified).toLocaleTimeString(locale()) : label}
  </button>;
}
