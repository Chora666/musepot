import { t } from './i18n';
// 下载按设备分流：手机走系统分享面板（文件须提前预取，点击时同步调用 share），电脑用 File System Access 选择保存位置，不支持时回退默认下载。
import { useEffect, useState } from 'react';
import { toast } from './ui-store';
import { flushAll } from './drafts';

const exporting = new Set<string>();
export async function downloadProject({ id, title }: { id: string; title: string }) {
  if (exporting.has(id)) return;
  exporting.add(id);
  try {
    const name = (title.replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').slice(0, 60) || 'MusePot') + '.zip';
    const handle = await (window as W).showSaveFilePicker?.({ suggestedName: name });
    if (!await flushAll()) throw new Error(t('还有未同步的草稿，请先处理保存失败'));
    toast(t('正在准备…'));
    const response = await fetch('/api/projects/' + encodeURIComponent(id) + '/export.zip', { cache: 'no-store' });
    if (!response.ok || !response.body) throw new Error(t('导出失败'));
    if (handle) {
      await response.body.pipeTo(await handle.createWritable());
      toast('已保存');
    } else {
      browserDownload(name, new File([await response.blob()], name, { type: 'application/zip' }));
    }
    if (Number(response.headers.get('x-missing-files'))) toast(t('项目包缺少部分文件，请查看 README.md'), 'err', undefined, 9000);
  } catch (e) {
    if ((e as Error).name !== 'AbortError') toast(t('保存失败：{m}', { m: (e as Error).message }), 'err');
  } finally { exporting.delete(id); }
}

export const isPhoneLike = () => matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 820;
const canShareFiles = () => typeof navigator.share === 'function' && typeof navigator.canShare === 'function';

export const saveLabel = () => t(isPhoneLike() ? (canShareFiles() ? '存到相册/文件' : '保存') : '下载…');

/** 手机端提前把文件拉成 File，供点击瞬间同步 share 使用 */
export function usePrefetched(url: string | null, name: string) {
  const [file, setFile] = useState<File | null>(null);
  useEffect(() => {
    setFile(null);
    if (!url || !isPhoneLike() || !canShareFiles()) return;
    let off = false;
    fetch(url).then((r) => r.blob()).then((b) => { if (!off) setFile(new File([b], name, { type: b.type })); }).catch(() => {});
    return () => { off = true; };
  }, [url, name]);
  return file;
}

type W = Window & { showSaveFilePicker?: (o: { suggestedName: string }) => Promise<{ createWritable: () => Promise<FileSystemWritableFileStream> }> };

/** 必须在点击回调里直接调用（不要先 await 别的东西） */
export function saveFrom(url: string, name: string, prefetched: File | null, prepare?: () => Promise<File>) {
  if (isPhoneLike() && canShareFiles()) {
    if (prefetched && navigator.canShare({ files: [prefetched] })) {
      navigator.share({ files: [prefetched] }).catch((e: Error) => { if (e.name !== 'AbortError') toast(t('分享失败：{m}', { m: e.message }), 'err'); });
      return;
    }
    if (!prefetched) { toast('文件还在准备，请稍后再点一次'); return; }
  }
  const w = window as W;
  if (w.showSaveFilePicker) {
    w.showSaveFilePicker({ suggestedName: name }).then(async (h) => {
      let blob: Blob | null = prefetched;
      if (!blob && prepare) blob = await prepare();
      if (!blob) {
        const response = await fetch(url);
        if (!response.ok) throw new Error('下载失败');
        blob = await response.blob();
      }
      const wr = await h.createWritable(); await wr.write(blob); await wr.close();
      toast('已保存');
    }).catch((e: Error) => { if (e.name !== 'AbortError') toast(t('保存失败：{m}', { m: e.message }), 'err'); });
    return;
  }
  if (prepare) void prepare().then(file => browserDownload(name, file)).catch(e => toast(e.message, 'err'));
  else browserDownload(name, prefetched, url);
}

function browserDownload(name: string, file: File | null, url = '') {
  const a = document.createElement('a');
  a.href = file ? URL.createObjectURL(file) : url + '?download=1';
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  if (file) setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  toast('已请求下载，请在浏览器的下载列表中确认');
}
