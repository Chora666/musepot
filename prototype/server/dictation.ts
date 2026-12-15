import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';

// One sequential decoder for a live recording. Keep only results for idempotent reconnects.
const sessions = new Map<string, ReturnType<typeof openDecoder>>();

function openDecoder(id: string) {
  const child = spawn('python3.12', ['-I', '-B', 'server/transcribe.py', '--pcm'], { stdio: ['pipe', 'pipe', 'ignore'] });
  const lines = createInterface({ input: child.stdout });
  const results = new Map<number, Promise<{ text: string; elapsedMs: number }>>();
  let tail = Promise.resolve();
  let idle: NodeJS.Timeout | undefined;
  let closed = false;
  function close() {
    if (closed) return;
    closed = true;
    clearTimeout(idle);
    sessions.delete(id);
    child.kill();
    lines.close();
  }
  child.once('error', close);
  child.stdin.on('error', close);
  child.once('exit', close);
  function decode(pcm: Buffer) {
    return new Promise<{ text: string; elapsedMs: number }>((resolve, reject) => {
      if (closed) return reject(new Error('转写已中断'));
      const started = Date.now();
      const timer = setTimeout(close, 60000);
      function interrupted() {
        clearTimeout(timer);
        reject(new Error('转写不可用'));
      }
      lines.once('close', interrupted);
      lines.once('line', text => {
        lines.off('close', interrupted);
        clearTimeout(timer);
        resolve({ text: text.trim(), elapsedMs: Date.now() - started });
      });
      child.stdin.write(pcm.toString('base64') + '\n');
    });
  }
  function submit(index: number, pcm: Buffer) {
    const previous = results.get(index);
    if (previous) return previous;
    clearTimeout(idle);
    const task = tail.then(() => decode(pcm));
    results.set(index, task);
    tail = task.then(({ text }) => { if (!text) results.delete(index); }, () => results.delete(index)).then(() => {
      if (!closed) {
        clearTimeout(idle);
        idle = setTimeout(close, 90000);
      }
    });
    return task;
  }
  return { close, submit };
}

export function transcribeSegment(id: string, index: number, pcm: Buffer) {
  let decoder = sessions.get(id);
  if (!decoder) sessions.set(id, decoder = openDecoder(id));
  return decoder.submit(index, pcm);
}

export function endDictation(id: string) {
  sessions.get(id)?.close();
  return { ok: true };
}
