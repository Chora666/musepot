import { request as fetch, inSpace } from './transport';
import { EXT } from '../shared/labels';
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
    const handle = inSpace() ? undefined : await (window as W).showSaveFilePicker?.({ suggestedName: name });
    if (!await flushAll()) throw new Error(t('还有未同步的草稿，请先处理保存失败'));
    toast(t('正在准备…'));
    const response = await fetch('/api/projects/' + encodeURIComponent(id) + '/export.zip', { cache: 'no-store' });
    if (!response.ok || !response.body) throw new Error(t('导出失败'));
    if (handle) {
      await response.body.pipeTo(await handle.createWritable());
      toast('已保存');
    } else {
      const file = new File([await response.blob()], name, { type: 'application/zip' });
      if (inSpace()) offerFile(file);
      else browserDownload(name, file);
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
    if (!url || !isPhoneLike() || !canShareFiles() || inSpace()) return;
    let off = false;
    fetch(url).then((r) => r.blob()).then((b) => { if (!off) setFile(new File([b], name, { type: b.type })); }).catch(() => {});
    return () => { off = true; };
  }, [url, name]);
  return file;
}

type W = Window & { showSaveFilePicker?: (o: { suggestedName: string }) => Promise<{ createWritable: () => Promise<FileSystemWritableFileStream> }> };

/** 必须在点击回调里直接调用（不要先 await 别的东西） */
const preparing=new Set<string>();
export function saveFrom(url: string, name: string, prefetched: File | null, prepare?: () => Promise<File>) {
  if (inSpace()) {
    if (prefetched) offerFile(prefetched);
    else if(!preparing.has(url)){
      preparing.add(url);
      toast('正在准备…');
      void (prepare ? prepare() : readFile(url, name)).then(offerFile).catch(e => toast(e.message, 'err')).finally(()=>preparing.delete(url));
    }
    return;
  }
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

async function readFile(url: string, name: string) {
  const response = await fetch(url);
  if (!response.ok) throw Error(t('下载失败'));
  const blob = await response.blob();
  const original=response.headers.get('x-file-name');
  return new File([blob], name || (original && decodeURIComponent(original)) || 'MusePot'+(EXT[blob.type]??''), {type: blob.type});
}

const mac = () => (location.protocol==='hatch-spaces:' || location.href.startsWith('blob:hatch-spaces:'))
  && /Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints<=1;

function offerFile(file: File) {
  if(!mac()&&!isPhoneLike()){browserDownload(file.name,file);return;}
  document.querySelector('.space-save')?.remove();
  const data = {files:[file]};
  let share = false;
  try { share = (mac() || isPhoneLike()) && canShareFiles() && navigator.canShare(data); } catch { /* use download */ }
  // Keep the action inside the active top layer, including the expanded player.
  const panel = document.createElement('div');
  panel.className = 'toast space-save';
  panel.setAttribute('role','status');
  const message = document.createElement('span');
  message.textContent = file.name;
  if (mac()) message.textContent += ' · ' + (share ? t('选择「拷贝」，再到访达的目标文件夹按 ⌘V 粘贴。')+' ' : '') + t('若无法拷贝，请在 Chrome 打开同一私人空间下载。');
  else if (share) message.textContent += ' · ' + t('在系统菜单中选择保存位置');
  const open = document.createElement('button');
  open.textContent = share ? t('打开系统菜单') : t('下载');
  const close = document.createElement('button');
  close.textContent = t('关闭');
  panel.append(message,open,close);
  const parent = Array.from(document.querySelectorAll('dialog:modal')).at(-1) ?? document.body;
  parent.appendChild(panel);
  open.onclick = async () => {
    open.disabled = true;
    clearTimeout(expiry);
    if (!share) { panel.remove(); browserDownload(file.name,file); return; }
    try {
      await navigator.share(data);
      if (!mac()) { panel.remove(); return; }
      message.textContent = t('若已选「拷贝」，请在访达打开目标文件夹并按 ⌘V 粘贴');
    } catch (e) {
      if ((e as Error).name === 'AbortError') { panel.remove(); return; }
      message.textContent = t('分享失败：{m}', {m:(e as Error).message});
    }
    open.onclick = null;
    open.remove();
    window.setTimeout(() => panel.remove(), 8000);
  };
  const expiry = window.setTimeout(() => { if (!open.disabled) panel.remove(); }, 60000);
  close.onclick = () => { clearTimeout(expiry); panel.remove(); };
}

function browserDownload(name: string, file: File | null, url = '') {
  const a = document.createElement('a');
  a.href = file ? URL.createObjectURL(file) : url + '?download=1';
  a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  if (file) setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  toast('已请求下载，请在浏览器的下载列表中确认');
}
