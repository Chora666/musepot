import { t } from '../i18n';
import { useEffect, useRef, useState } from 'react';
import { Icon } from '../ui';
import { toast } from '../ui-store';
import { recordPcm } from '../dictation';

export function VoiceButton({ busy, begin, end, part, fallback }: {
  busy: boolean; begin: () => boolean; end: () => void;
  part: (id: string, audio: Blob, silent: boolean) => void; fallback: (audio: Blob) => void;
}) {
  const [active, setActive] = useState(false);
  const [levels, setLevels] = useState<number[]>([]);
  const [seconds, setSeconds] = useState(0);
  const stop = useRef<(() => void) | null>(null);
  const press = useRef<number>();
  const held = useRef(false);
  const requesting = useRef(false);
  function release() {
    window.clearTimeout(press.current);
    requesting.current = false;
    stop.current?.();
  }
  useEffect(() => {
    const hide = () => { if (document.hidden) release(); };
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', release);
    return () => {
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('pagehide', release);
      release();
    };
  }, []);

  async function start() {
    if (busy || !begin()) return;
    requesting.current = true;
    setLevels([]);
    setSeconds(0);
    let stream: MediaStream | undefined;
    function finish() {
      stop.current = null;
      setActive(false);
      end();
    }
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!requesting.current) { stream.getTracks().forEach(t => t.stop()); finish(); return; }
      const id = crypto.randomUUID();
      try {
        stop.current = await recordPcm(stream, (level, time) => {
          setLevels(prev => [...prev.slice(-11), level]);
          setSeconds(time);
        }, (audio, silent) => part(id, audio, silent), finish);
      } catch {
        // Older WebViews can still record a single encoded clip.
        const mimeType = ['audio/webm;codecs=opus', 'audio/mp4'].find(t => MediaRecorder.isTypeSupported(t));
        const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
        const data: Blob[] = [];
        recorder.ondataavailable = e => data.push(e.data);
        recorder.start();
        const timer = window.setInterval(() => setSeconds(t => t + 1), 1000);
        recorder.onstop = () => {
          window.clearInterval(timer);
          stream?.getTracks().forEach(t => t.stop());
          stop.current = null;
          setActive(false);
          fallback(new Blob(data, { type: recorder.mimeType }));
        };
        stop.current = () => { if (recorder.state === 'recording') recorder.stop(); };
      }
      if (!requesting.current) stop.current();
      else setActive(true);
    } catch (e) {
      stream?.getTracks().forEach(t => t.stop());
      finish();
      toast(e instanceof DOMException && e.name === 'NotAllowedError' ? '请允许使用麦克风' : '麦克风不可用', 'err');
    }
  }

  const label = t(active ? '停止录音' : '语音输入');
  return <>
    <button className={'icon-btn voice-mic' + (active ? ' on' : '')} disabled={busy && !active && !requesting.current}
      aria-label={label} title={label} onContextMenu={e => e.preventDefault()}
      onPointerDown={e => {
        if (e.button !== 0 || !e.isPrimary) return;
        held.current = false;
        if (active || busy) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        press.current = window.setTimeout(() => { held.current = true; void start(); }, 350);
      }}
      onPointerUp={() => { window.clearTimeout(press.current); if (held.current) release(); }}
      onPointerCancel={release}
      onClick={e => {
        if (held.current && e.detail) return;
        if (active || requesting.current) release(); else void start();
      }}>
      <Icon name={active ? 'stop' : 'mic'} />
    </button>
    {active && <span role="timer" className="voice-meter" aria-label={t('录音中')}>
      <span aria-hidden>{levels.map((level, i) => <i key={i} style={{ height: 3 + 19 * level }} />)}</span>
      {String(Math.floor(seconds / 60)).padStart(2, '0')}:{String(seconds % 60).padStart(2, '0')}
    </span>}
  </>;
}
