import { Picture, Sound } from '../Media';
import { t, locale } from '../i18n';
import { inSpace } from '../transport';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { api, db, fileUrl, invalidate, uploadFile } from '../api';
import { AutoText, Icon } from '../ui';
import { pushUndo, toast } from '../ui-store';
import { CAPTURE_PROMPTS } from '../../shared/labels';
import { CategorySelect } from '../categories';

import { keepPart, removeParts, voiceParts, wave } from '../dictation';
import { VoiceButton } from './VoiceButton';
import { DraftAssistant } from '../ai';

type Part = { status: 'pending' | 'silent' | 'failed' | 'interrupted' | 'done'; text?: string };
const inFlight = new Set<string>();
type Draft = { voice?: { id?: string; parts: Part[] }; text: string; category: string; tags: string; images: string[]; audio: string | null; transcribed?: boolean };
const EMPTY: Draft = { voice: undefined, transcribed: false, text: '', category: '其他', tags: '', images: [], audio: null };

// 首页和快速面板共享同一份草稿。异步附件只合并到最新输入。
const captures = new Map<string, { draft: Draft; busy: boolean; stored: boolean; saving?: boolean }>();
const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => { listeners.add(fn); return () => { listeners.delete(fn); }; };
function capture(key: string) {
  if (!captures.has(key)) {
    let draft = EMPTY;
    try { draft = JSON.parse(localStorage.getItem(key) ?? 'null') ?? EMPTY; } catch { /* 隐私模式 */ }
    captures.set(key, { draft, busy: false, stored: true });
  }
  return captures.get(key)!;
}

export function CaptureButton() {
  return <button className="icon-btn mobile-note" aria-label={t('记灵感')} onClick={() => window.dispatchEvent(new Event('studio:capture'))}><Icon name="edit" /></button>;
}

/** 快速捕捉：一句话即可保存；草稿本地保存，误关可恢复；保存后可撤销。 */
export function QuickCapture({ autoFocus, onSaved, scopeProjectId }: { autoFocus?: boolean; onSaved?: () => void; scopeProjectId?: string }) {
  const key = 'capture-draft' + (scopeProjectId ? ':' + scopeProjectId : '');
  const { draft, busy, stored, saving } = useSyncExternalStore(subscribe, () => capture(key));
  const change = (patch: Partial<Draft>, loading = capture(key).busy, saving = false) => {
    const next = { ...capture(key).draft, ...patch };
    let stored = true;
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { stored = false; }
    captures.set(key, { draft: next, busy: loading, stored, saving });
    listeners.forEach(fn => fn());
  };
  const setBusy = (loading: boolean) => change({}, loading);
  const [more, setMore] = useState(!!(draft.tags || draft.images.length || draft.audio || draft.category !== '其他'));
  const [prompt] = useState(() => CAPTURE_PROMPTS[Math.floor(Math.random() * CAPTURE_PROMPTS.length)]);
  const ta = useRef<HTMLTextAreaElement>(null);
  const fileIn = useRef<HTMLInputElement>(null);
  useEffect(() => { if (autoFocus) setTimeout(() => ta.current?.focus(), 60); }, [autoFocus]);
  useEffect(() => { if (draft.audio) setMore(true); }, [draft.audio]);
  const up = (p: Partial<Draft>) => { if (!capture(key).saving) change(p); };

  async function save() {
    if (capture(key).busy || locked) return;
    const text = draft.text.trim();
    if (!text && !draft.images.length && !hasAudio) return;
    change({}, true, true);
    try {
      let audio = draft.audio;
      if (!audio && voice?.id) {
        audio = (await uploadFile(wave(await voiceParts(voice.id)), t('语音-') + new Date().toLocaleString(locale()) + '.wav')).id;
        change({ audio }, true, true);
      }
      const idea = await db.create('ideas', {
        text, category: draft.category, images: draft.images, audio, scope_project_id: scopeProjectId ?? null,
        tags: draft.tags.split(/[,，\s#]+/).map((t) => t.trim()).filter(Boolean),
      });
      if (scopeProjectId) invalidate('/api/t/project_ideas');
      change(EMPTY, false);
      if (voice?.id) {
        void removeParts(voice.id).catch(() => toast('本机录音草稿未清除', 'err'));
        void api('/api/dictation/' + voice.id, { method: 'DELETE' }).catch(() => {});
      }
      pushUndo('已记下', () => db.remove('ideas', idea.id, '已删除').then(() => invalidate('/api/t/project_ideas')));
      onSaved?.();
    } catch (e) { setBusy(false); toast((e as Error).message, 'err'); }
  }

  async function addImages(files: FileList | null) {
    if (!files?.length || capture(key).busy) return;
    setBusy(true);
    const ids: string[] = [];
    for (const f of Array.from(files)) { const r = await uploadFile(f, f.name).catch((e) => { toast(e.message, 'err'); return null; }); if (r) ids.push(r.id); }
    change({ images: [...capture(key).draft.images, ...ids] }, false); setMore(true);
  }

  const voice = draft.voice;
  const [preview, setPreview] = useState('');
  const pending = voice?.parts.some(p => p.status === 'pending');
  const candidate = voice?.parts.map(p => p.text).join('') || '';
  const locked = busy || pending || !!candidate;
  const hasAudio = !!(draft.audio || voice?.id);

  function updatePart(id: string, index: number, part: Part) {
    const current = capture(key).draft.voice;
    if (current?.id !== id) return;
    change({ voice: { id, parts: current.parts.map((old, i) => i === index ? part : old) } });
  }
  async function recognize(id: string, index: number) {
    const token = id + ':' + index;
    if (inFlight.has(token)) return;
    inFlight.add(token);
    updatePart(id, index, { status: 'pending' });
    try {
      const raw = (await voiceParts(id))[index];
      if (!raw) throw new Error('缺少录音段');
      const result = await api<{ text: string }>('/api/dictation/' + id + '/' + index, {
        raw, headers: { 'content-type': 'audio/pcm' }, signal: AbortSignal.timeout(65000),
      });
      const text = result.text?.trim();
      updatePart(id, index, text ? { status: 'done', text } : { status: 'failed' });
    } catch (e) {
      // Navigation can abort fetch before pagehide. Preserve the segment identity for reconnect.
      updatePart(id, index, { status: e instanceof TypeError ? 'interrupted' : 'failed' });
    }
    finally { inFlight.delete(token); }
  }
  function addPart(id: string, audio: Blob, silent: boolean) {
    const current = capture(key).draft;
    const parts = current.voice?.parts || [];
    void keepPart(id, audio).catch(() => toast('录音仅在本页可用', 'err'));
    change({ voice: { id, parts: [...parts, { status: silent ? 'silent' : 'pending' }] },
      ...(current.category === '其他' ? { category: '声音' } : {}) });
    if (!silent) void recognize(id, parts.length);
  }
  // Recover only interrupted requests. Completed segments and explicit failures stay untouched.
  useEffect(() => {
    const id = voice?.id;
    if (!id || (busy && !saving)) return;
    let disposed = false, url = '';
    voiceParts(id).then(parts => {
      if (disposed) return;
      url = URL.createObjectURL(wave(parts));
      setPreview(url);
    }).catch(() => toast('本机录音不可用', 'err'));
    const resume = () => {
      const current = capture(key).draft.voice;
      if (current?.id !== id) return;
      current.parts.forEach((p, i) => {
        if (p.status === 'pending' || (p.status === 'interrupted' && navigator.onLine)) void recognize(id, i);
      });
    };
    resume();
    window.addEventListener('online', resume);
    return () => {
      window.removeEventListener('online', resume);
      disposed = true; URL.revokeObjectURL(url); setPreview('');
    };
  }, [key, voice?.id, busy && !saving]);

  function finishVoice(accept: boolean) {
    const current = capture(key).draft;
    if (busy || pending || current.voice !== voice) return;
    const line = current.text && !current.text.endsWith('\n') ? '\n' : '';
    change({ text: accept ? current.text + line + candidate : current.text, transcribed: true,
      voice: voice?.id ? { id: voice.id, parts: [] } : undefined });
    if (accept) ta.current?.focus();
  }
  async function clearVoice() {
    if (voice?.id) {
      setBusy(true);
      try { await removeParts(voice.id); }
      catch { setBusy(false); toast('删除录音失败', 'err'); return; }
      void api('/api/dictation/' + voice.id, { method: 'DELETE' }).catch(() => {});
    }
    change({ audio: null, voice: undefined, transcribed: false }, false);
  }
  async function transcribe(id: string) {
    if (capture(key).draft.audio !== id) return;
    setBusy(true);
    try {
      const result = await api<{ text: string }>('/api/files/' + id + '/transcribe', {
        method: 'POST', signal: AbortSignal.timeout(65000),
      });
      const text = result.text?.trim();
      if (!text) { toast('没听清，录音已保留', 'err'); return; }
      change({ voice: { parts: [{ status: 'done', text }] } });
    } catch { toast('转写失败，录音已保留', 'err'); }
    finally { setBusy(false); }
  }
  async function wholeClip(blob: Blob) {
    try {
      const f = await uploadFile(blob, t('语音-') + new Date().toLocaleString(locale()) + (blob.type.includes('mp4') ? '.m4a' : '.webm'));
      change({ audio: f.id, transcribed: false, ...(capture(key).draft.category === '其他' ? { category: '声音' } : {}) });
      await transcribe(f.id);
    } catch (e) { setBusy(false); toast((e as Error).message, 'err'); }
  }

  return (
    <div className={'capture-box' + (!autoFocus && !scopeProjectId ? ' home-capture' : '')}>
      <AutoText readOnly={saving} tref={ta} value={draft.text} placeholder={t(prompt)} minRows={2} aria-label={t('记下灵感')}
        onChange={(e) => up({ text: e.target.value })}
        onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); void save(); } }} />
      {!!voice?.parts.length && <div className="voice-candidate" aria-label={t('转写候选')} aria-live="polite">
        <div>{voice.parts.map((p, i) => {
          const label = t('重试第 {n} 段', { n: i + 1 });
          if (p.status === 'failed' || p.status === 'interrupted') return <button key={i} className="icon-btn" title={label} aria-label={label}
            onClick={() => void recognize(voice.id!, i)}><Icon name="refresh" size={16} /></button>;
          if (p.status === 'pending') return <span key={i} className="voice-pending" role="status">{t('转写中…')}</span>;
          if (p.status === 'silent') return <span key={i} className="voice-silent">{t('静音')}</span>;
          return <span key={i}>{p.text}</span>;
        })}</div>
        {!!candidate && !busy && !pending && <div className="voice-actions">
          <button className="icon-btn" title={t('舍弃候选')} aria-label={t('舍弃候选')} onClick={() => finishVoice(false)}><Icon name="close" size={17} /></button>
          <button className="icon-btn on" title={t('插入文字')} aria-label={t('插入文字')} onClick={() => finishVoice(true)}><Icon name="check" size={19} /></button>
        </div>}
      </div>}
      {more && (
        <div className="stack" style={{ gap: 8, marginTop: 6 }}>
          <div className="row wrap">
            <CategorySelect value={draft.category} onChange={(v) => up({ category: v })} />
            <input className="plain" style={{ flex: 1, minWidth: 120, fontSize: 14, color: 'var(--fg2)' }} placeholder={t('标签，用空格分隔')} value={draft.tags} onChange={(e) => up({ tags: e.target.value })} />
          </div>
          {!!draft.images.length && <div className="thumbs">{draft.images.map((id) => <button key={id} onClick={() => up({ images: draft.images.filter((x) => x !== id) })} title={t('移除')}><Picture src={fileUrl(id)} alt="" /></button>)}</div>}
        </div>
      )}
      {hasAudio && (!busy || saving) && <div className="row">
        <Sound controls src={draft.audio ? fileUrl(draft.audio) : preview || undefined} style={{ height: 32, flex: 1 }} />
        {!inSpace() && draft.audio && !busy && !draft.transcribed && !voice && <button className="btn" onClick={() => void transcribe(draft.audio!)}>{t('转文字')}</button>}
        <button className="icon-btn" disabled={busy || pending} onClick={() => void clearVoice()} title={t('移除录音')} aria-label={t('移除录音')}><Icon name="trash" size={16} /></button>
      </div>}
      <div className="capture-tools">
        <DraftAssistant text={draft.text} projectId={scopeProjectId} disabled={locked} update={text => up({text})} />
        {!inSpace() && (!hasAudio || (busy && !saving)) && <VoiceButton key={key} busy={busy} begin={() => {
          if (capture(key).busy) return false;
          setBusy(true); return true;
        }} end={() => setBusy(false)} part={addPart} fallback={wholeClip} />}
        <button className="icon-btn" disabled={busy} onClick={() => fileIn.current?.click()} aria-label={t('添加图片')}><Icon name="image" /></button>
        <button className={'icon-btn' + (more ? ' on' : '')} onClick={() => setMore(!more)} aria-label={t('类型与标签')}><Icon name="tag" /></button>
        <input ref={fileIn} type="file" accept="image/*" multiple hidden onChange={(e) => { void addImages(e.target.files); e.target.value = ''; }} />
        {busy && draft.audio && !saving && <span className="muted" role="status">{t('转写中…')}</span>}
        <div className="grow" />
        {!stored ? <span className="muted">{t('草稿未写入本机')}</span> : draft.text && !busy && <span className="muted draft-saved" style={{ marginRight: 8 }}>{t('草稿已自动保存')}</span>}
        <button className="btn primary" disabled={locked || (!draft.text.trim() && !draft.images.length && !hasAudio)} onClick={save}>{t('保存')}</button>
      </div>
    </div>
  );
}

export async function addIdeaToProject(ideaId: string, projectId: string) {
  const ex = await api<unknown[]>(`/api/t/project_ideas?idea_id=${ideaId}&project_id=${projectId}`);
  if (ex.length) { toast('已在该项目中'); return; }
  await db.create('project_ideas', { project_id: projectId, idea_id: ideaId });
  const idea = await api<{ status: string }>(`/api/t/ideas/${ideaId}`);
  if (idea.status === '未整理' || idea.status === '待发展') await db.patch('ideas', ideaId, { status: '已关联' });
  toast('已加入项目');
}
