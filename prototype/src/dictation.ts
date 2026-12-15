// Raw voice drafts stay in the current browser. Only saving an idea uploads its WAV attachment.
import { dictationMoved } from './migrate';
const cache = new Map<string, Blob[]>();
async function storage(id: string, operation: 'read' | 'write' | 'remove') {
  await dictationMoved;
  return new Promise<Blob[] | undefined>((resolve, reject) => {
    const open = indexedDB.open('musepot-dictation', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('audio');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('audio', operation === 'read' ? 'readonly' : 'readwrite');
      const store = tx.objectStore('audio');
      const request = operation === 'read' ? store.get(id) : operation === 'write' ? store.put(cache.get(id), id) : store.delete(id);
      tx.oncomplete = () => resolve(request.result);
      tx.onabort = () => reject(tx.error);
      db.close();
    };
  });
}
export async function voiceParts(id: string) {
  const parts = cache.get(id) ?? await storage(id, 'read');
  if (!parts) throw new Error('本机录音不可用');
  cache.set(id, parts);
  return parts;
}
export function keepPart(id: string, audio: Blob) {
  const parts = cache.get(id) ?? [];
  parts.push(audio);
  cache.set(id, parts);
  return storage(id, 'write');
}
export async function removeParts(id: string) {
  await storage(id, 'remove');
  cache.delete(id);
}
export function wave(parts: Blob[]) {
  const bytes = parts.reduce((sum, p) => sum + p.size, 0);
  const buffer = new ArrayBuffer(44);
  const header = new DataView(buffer);
  const label = (offset: number, s: string) => [...s].forEach((ch, i) => header.setUint8(offset + i, ch.charCodeAt(0)));
  label(0, 'RIFF'); header.setUint32(4, bytes + 36, true); label(8, 'WAVEfmt ');
  header.setUint32(16, 16, true); header.setUint16(20, 1, true); header.setUint16(22, 1, true);
  header.setUint32(24, 16000, true); header.setUint32(28, 32000, true);
  header.setUint16(32, 2, true); header.setUint16(34, 16, true);
  label(36, 'data'); header.setUint32(40, bytes, true);
  return new Blob([buffer, ...parts], { type: 'audio/wav' });
}

export async function recordPcm(stream: MediaStream, meter: (level: number, seconds: number) => void,
  segment: (audio: Blob, silent: boolean) => void, finish: () => void) {
  const context = new AudioContext({ sampleRate: 16000 });
  try {
    await context.resume();
    await context.audioWorklet.addModule('/dictation.js');
    const source = context.createMediaStreamSource(stream);
    const node = new AudioWorkletNode(context, 'dictation');
    let pcm = new Int16Array(80000), offset = 0, total = 0, peak = 0;
    let stopped = false, done = false;
    function flush() {
      if (offset) segment(new Blob([pcm.slice(0, offset)], { type: 'audio/pcm' }), peak < 100);
      offset = peak = 0;
    }
    function close() {
      if (done) return;
      done = true;
      flush();
      node.disconnect();
      void context.close();
      finish();
    }
    node.port.onmessage = ({ data }: MessageEvent<Int16Array | null>) => {
      if (done) return;
      if (!data) { close(); return; }
      let level = 0;
      for (const sample of data) {
        pcm[offset++] = sample;
        level = Math.max(level, Math.abs(sample));
        peak = Math.max(peak, Math.abs(sample));
        if (offset === pcm.length) flush();
      }
      total += data.length;
      meter(Math.min(1, level / 6000), Math.floor(total / 16000));
    };
    source.connect(node).connect(context.destination);
    const stop = () => {
      if (stopped) return;
      stopped = true;
      source.disconnect();
      stream.getTracks().forEach(t => t.stop());
      node.port.postMessage('flush');
      setTimeout(close, 400);
    };
    stream.getAudioTracks()[0].onended = stop;
    node.onprocessorerror = stop;
    return stop;
  } catch (e) {
    void context.close();
    throw e;
  }
}
