import { Movie, Picture, Backdrop } from './Media';
// 侧栏 Muse 对话（第 2 期）：模式芯片、生成确认卡、进度卡、成片卡。规则见 HANDOFF「侧栏 Muse 对话」。
// 回复里的提议只是提议：确认卡不预选拍摄方式，取消零派发；「生成」只派发一次，重复点击返回原任务；
// 进度只按后台回报的阶段；成片先当候选，用户点了才上画布。
import { t, tn } from './i18n';
import { useEffect, useRef, useState } from 'react';
import { api, ApiError, fileUrl, invalidate, useQuery } from './api';
import { Icon, showMenu } from './ui';
import { toast } from './ui-store';
import { MusePotProgress, useMusePotTheme } from './MusePot';
import { unavailable, type Features, defaultOptions, type Quote } from '../shared/longVideo';
import { OptionSwitch, usageLabel } from './LongVideo';
import type { ChatMessage, ChatMode, Take } from '../shared/model';

export const MODE_LABEL: Record<ChatMode, string> = { chat: '聊天', 'long-take': '一镜到底', director: '智能导演' };
const MODES = Object.keys(MODE_LABEL) as ChatMode[];
const clock = (from: number) => { const s = Math.max(0, Math.floor((Date.now() - from) / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

/** 顶栏标题右侧的模式芯片：点开切换，下一条消息起生效 */
export function ModeChip({ mode, change }: { mode: ChatMode; change: (m: ChatMode) => void }) {
  return <button className="muse-mode" aria-haspopup="menu" aria-label={t('对话模式 · {mode}', { mode: t(MODE_LABEL[mode]) })} data-tip={t('对话模式')}
    onClick={e => {
      const r = e.currentTarget.getBoundingClientRect();
      showMenu({ clientX: r.left, clientY: r.bottom + 4 }, MODES.map(m => ({ label: MODE_LABEL[m], icon: m === mode ? 'check' : undefined, fn: () => change(m) })));
    }}>{t(MODE_LABEL[mode])}<Icon name="down" size={12} /></button>;
}

type Drop = { message: string; index: number | 'take' };
export type GenProps = {
  m: ChatMessage; user?: ChatMessage;
  place: (m: ChatMessage, index: number | 'take') => void;
  locateNode: (id: string) => void;
  dropType: string;
};

/** 一条回复下的生成部分：提议 → 确认卡；确认后 → 一行摘要 + 进度卡 / 成片卡 */
export function GenCards(props: GenProps) {
  const { m } = props;
  const p = m.reply?.proposal;
  if (!p) return null;
  if (m.reply?.take) return <Running {...props} id={m.reply.take} />;
  if (p.state === 'cancelled') return <div className="muse-gen-line off">{t('已取消')}</div>;
  return <ConfirmCard {...props} />;
}

function refFiles(m: ChatMessage, user?: ChatMessage) {
  return (m.reply?.proposal?.refs ?? []).map(i => user?.refs[i]?.file).filter((f): f is string => !!f);
}

function ConfirmCard({ m, user }: GenProps) {
  const p = m.reply!.proposal!;
  const receipt = 'musepot:chat:pending:' + m.id;
  const [key, setKey] = useState(() => { try { return localStorage.getItem(receipt) || crypto.randomUUID(); } catch { return crypto.randomUUID(); } });
  const [unknown, setUnknown] = useState(() => { try { return !!localStorage.getItem(receipt); } catch { return false; } });
  const [mode, setMode] = useState<'long-take' | 'director'>();
  const [consistency, setConsistency] = useState(defaultOptions.enhanceConsistency);
  const [optimize, setOptimize] = useState(defaultOptions.autoOptimize);
  const [busy, setBusy] = useState(false);
  const files = refFiles(m, user);
  const n = p.segments ?? 1;
  const usage=useQuery<Quote>(unknown?null:'/api/usage/'+(p.long?'long':'video'));
  const features=useQuery<{features?:Features}>(unknown?null:'/api/status').data?.features;
  const blocked=unavailable(features,true,!!p.long,p.seconds==null,mode);
  const forget = () => { try { if (localStorage.getItem(receipt) === key) localStorage.removeItem(receipt); } catch { /* 本机存不下时只留在内存 */ } };

  async function confirm() {
    if (busy || (!unknown && (blocked || !usage.data || (p.long && !mode)))) return;
    setBusy(true);
    let sent = false;
    try {
      if (unknown) await api<Take>('/api/t/takes/' + key);
      else {
        try { localStorage.setItem(receipt, key); } catch { /* 忽略 */ }
        sent = true;
        await api<Take>('/api/chat/' + m.id + '/confirm', { body: { id: key, quote:usage.data, options: p.long ? { ...defaultOptions, mode, enhanceConsistency: consistency, autoOptimize: optimize } : undefined } });
      }
      forget();
      window.dispatchEvent(new CustomEvent('musepot:gen-confirmed', { detail: { message: m.id } }));
      invalidate('/api/t/messages', '/api/t/takes');
    } catch (e) {
      const status = e instanceof ApiError ? e.status : 0;
      if (unknown && status === 404) { forget(); setUnknown(false); setKey(crypto.randomUUID()); toast('未找到任务，可重新确认'); }
      else if (unknown || (sent && status !== 409 && status !== 400)) { setUnknown(true); toast('提交状态未知', 'err'); }
      else { if (sent) forget(); toast(t((e as Error).message), 'err'); invalidate('/api/t/messages','/api/usage/'); }
    } finally { setBusy(false); }
  }
  async function cancel() {
    try { await api('/api/chat/' + m.id + '/cancel', { body: {} }); forget(); invalidate('/api/t/messages'); }
    catch (e) { toast(t((e as Error).message), 'err'); }
  }

  return <div className="muse-gen" role="group" aria-label={t('确认生成')}>
    <div className="muse-tl" aria-hidden="true">
      {Array.from({ length: n }, (_, i) => {
        const f = files.length ? files[i % files.length] : undefined;
        return <Backdrop key={i} url={f ? fileUrl(f) : undefined}>
          {p.seconds != null && n > 1 && <b>{Math.round(p.seconds / n * i)}s</b>}</Backdrop>;
      })}
    </div>
    <div className="muse-gen-meta">
      <span>{[p.seconds == null ? t('自动时长') : tn('{n} 秒', p.seconds), p.segments && p.segments > 1 ? tn('{n} 段', p.segments) : ''].filter(Boolean).join(' · ')}</span>
      {!unknown&&<span>{usage.data?usageLabel(usage.data):t(usage.error?'无法核对用量，请刷新':'正在核对用量')}</span>}
    </div>
    {p.long && <div className="muse-modes" role="radiogroup" aria-label={t('拍摄方式')}>
      {(['long-take', 'director'] as const).map(k => <button key={k} role="radio" aria-checked={mode === k} disabled={unknown || busy || features?.[k]===false}
        className={mode === k ? 'on' : ''} onClick={() => setMode(k)}>
        <Icon name={k === 'long-take' ? 'video' : 'grid'} size={16} />{t(MODE_LABEL[k])}{features?.[k]===false&&t('（不可用）')}</button>)}
    </div>}
    {blocked&&!unknown&&<div role="alert">{t('当前工作台不支持此生成方式')}</div>}
    <div className="muse-gen-opts">
      {p.long && <>
        <OptionSwitch label="增强视觉一致性" on={consistency} change={setConsistency} disabled={unknown || busy} />
        <OptionSwitch label="自动审片优化" on={optimize} change={setOptimize} disabled={unknown || busy} />
      </>}
      <span className="grow" />
    </div>
    <div className="muse-gen-foot">
      {!unknown && <button className="btn ghost" disabled={busy} onClick={() => void cancel()}>{t('取消')}</button>}
      <button className="btn primary" disabled={busy || (!unknown && (blocked || !usage.data || (p.long && !mode)))} onClick={() => void confirm()}>{t(unknown ? '核对状态' : '生成')}</button>
    </div>
  </div>;
}

function Running({ m, user, place, locateNode, dropType, id }: GenProps & { id: string }) {
  const { skin } = useMusePotTheme();
  const take = useQuery<Take>('/api/t/takes/' + id).data;
  const [, tick] = useState(0);
  const was = useRef<string>();
  const [revealed, reveal] = useState(false);
  const [playing, play] = useState(false);
  const status = take?.status;
  const [measured,measure]=useState<number>();
  useEffect(() => {
    if (was.current === 'running' && status === 'done') { reveal(true); setTimeout(() => reveal(false), 700); }
    was.current = status;
    if (status !== 'running') return;
    // 只读查询原任务的阶段；隐藏页面时暂停（PERFORMANCE P6）
    const timer = setInterval(() => { if (document.hidden) return; invalidate('/api/t/takes'); tick(x => x + 1); }, 1000);
    return () => clearInterval(timer);
  }, [status]);
  if (!take) return null;
  const s = take.spec;
  const files = refFiles(m, user);
  const summary = [take.options?.mode ? t(MODE_LABEL[take.options.mode]) : t('视频'),
    s.seconds == null ? t('自动时长') : tn('{n} 秒', s.seconds),
    m.reply?.proposal?.segments && m.reply.proposal.segments > 1 ? tn('{n} 段', m.reply.proposal.segments) : ''].filter(Boolean).join(' · ');
  const ratio = s.aspect === '9:16' ? '9 / 16' : '16 / 9';
  const line = <div className="muse-gen-line"><Icon name="check" size={12} />{summary}</div>;
  if (take.status === 'running') return <>{line}
    <div className="muse-film running" title={take.id}>
      <div className="generation-frame muse-frame" style={{ aspectRatio: ratio }}><MusePotProgress stage={take.stage} skin={skin} refUrl={files[0] ? fileUrl(files[0]) : undefined} /></div>
      <div className="muse-wait" role="status">{t(take.stage || '生成中')}<span className="spinner" aria-hidden="true" /><span className="muse-t">{clock(take.created_at)}</span></div>
    </div></>;
  if (take.status === 'failed') return <>{line}
    <div className="muse-fail" title={take.id}><span className="muse-err">[!] {t('没做成')}</span><span className="muse-t">{t(take.stage || '')}</span>
      <button className="btn" onClick={() => { invalidate('/api/t/takes'); }}><Icon name="refresh" size={12} />{t('核对')}</button></div></>;
  const applied = m.applied?.take;
  const seconds = measured ?? take.actual_seconds ?? take.delivery?.seconds;
  const mismatch=seconds!=null && s.seconds!=null && Math.abs(seconds-s.seconds)>.1;
  const detail = take.delivery ? tn('{n} 帧', take.delivery.frames) + ' · SHA-256 ' + take.delivery.sha256.slice(0, 12) + '…' : undefined;
  return <>{line}
    <div className={'muse-cand muse-film' + (applied ? ' done' : '')} draggable={!applied}
      onDragStart={e => { e.dataTransfer.setData(dropType, JSON.stringify({ message: m.id, index: 'take' } satisfies Drop)); e.dataTransfer.effectAllowed = 'copy'; }}>
      <span className="muse-capt">{s.label}</span>
      {applied
        ? <><span className="muse-stub" /><button className="muse-port" aria-label={t('在画布上，点卡定位')} title={t('在画布上，点卡定位')} onClick={() => locateNode(applied)}><Icon name="check" size={12} /></button></>
        : <button className="muse-port" aria-label={t('上画布')} data-tip={t('上画布 · 或拖到画布')} onClick={() => place(m, 'take')}>+</button>}
      <div className={'generation-frame muse-frame' + (revealed ? ' musepot-just-revealed' : '')} style={{ aspectRatio: ratio }}>
        {playing
          ? <Movie src={fileUrl(take.file)} onDurationChange={e=>{const n=e.currentTarget.duration;if(Number.isFinite(n)&&n>0)measure(n);}} autoPlay controls playsInline aria-label={t('成片')} onEnded={() => play(false)} onError={() => { play(false); toast('视频读取失败', 'err'); }} />
          : <>{take.poster && <Picture src={fileUrl(take.poster)} alt="" draggable={false} />}
              <button className="generation-play" aria-label={t('播放视频')} onClick={() => play(true)}><Icon name="play" size={23} /></button>
              <span className="muse-dur">{seconds==null?t('时长待核实'):mismatch?
                t('目标 {n} 秒',{n:s.seconds!})+' · '+t('实际 {n} 秒',{n:+seconds.toFixed(3)}):seconds.toFixed(1)+'s'}</span></>}
      </div>
      {take.delivery && <div className="muse-pass" title={detail}><Icon name="check" size={12} />{t('审片通过')}</div>}
    </div></>;
}
