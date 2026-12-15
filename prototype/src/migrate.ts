// 早期版本以 onset、potshot 命名本机存储。启动时改用 musepot 名称，已有草稿和设置不丢。
const renames: [string, string][] = [['onset-v2:', 'musepot:studio:'], ['onset:', 'musepot:'], ['potshot-', 'musepot-']];
try {
  for (const key of Object.keys(localStorage)) {
    const rule = renames.find(([old]) => key.startsWith(old));
    if (!rule) continue;
    const next = rule[1] + key.slice(rule[0].length);
    if (localStorage.getItem(next) === null) localStorage.setItem(next, localStorage.getItem(key)!);
    localStorage.removeItem(key);
  }
} catch { /* 存储不可用时沿用默认值 */ }

const request = <T,>(r: IDBRequest<T>) => new Promise<T>((ok, fail) => { r.onsuccess = () => ok(r.result); r.onerror = () => fail(r.error); });
function openAudio(name: string) {
  const r = indexedDB.open(name, 1);
  r.onupgradeneeded = () => r.result.createObjectStore('audio');
  return request(r);
}
// 录音草稿从 onset-dictation 搬到 musepot-dictation，完成前不读写录音。
export const dictationMoved = (async () => {
  try {
    if (!(await indexedDB.databases()).some(d => d.name === 'onset-dictation')) return;
    const from = await openAudio('onset-dictation'), to = await openAudio('musepot-dictation');
    const old = from.transaction('audio').objectStore('audio');
    const [keys, values] = await Promise.all([request(old.getAllKeys()), request(old.getAll())]);
    const tx = to.transaction('audio', 'readwrite');
    keys.forEach((key, i) => tx.objectStore('audio').put(values[i], key));
    await new Promise<void>((ok, fail) => { tx.oncomplete = () => ok(); tx.onabort = () => fail(tx.error); });
    from.close(); to.close();
    indexedDB.deleteDatabase('onset-dictation');
  } catch { /* 搬迁失败时保留旧库，下次启动再试 */ }
})();
