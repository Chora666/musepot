// 侧栏 Muse 对话：普通问答与后台委托分流，回复只是候选。
// 对话任务本身不派发媒体生成。第 2 期的生成提议只有在确认卡上确认后，才经 studio.render 派发一次；
// 写回画布只在用户点击后新建卡和连线。
import { execFile } from 'node:child_process';
import { createReadStream, readFileSync, rmSync, statSync } from 'node:fs';
import { open } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { compact, recall } from './chatMemory.ts';
import { editTemplates } from '../shared/editing.ts';
import { z } from 'zod';
import { Location, Destination, Plan } from '../shared/workspaceAgent.ts';
import { snapshotContext, queryFor, instruction } from './workspaceAgent.ts';
import { checkTarget, previewPlan } from './agentPlans.ts';
import type { ChatMessage, ChatMode, ChatProposal, ChatRef, CanvasNode } from '../shared/model.ts';
import { checkTakeBudget, skillFiles, verifyBundle } from '../../tools/video-workbench.mjs';
import { aspects, type Spec } from '../shared/studio.ts';
import { clipSeconds, longFor, maxSeconds, type Options } from '../shared/longVideo.ts';
import { render } from './studio.ts';
import { FILES_DIR, get, insert, list, newId, restore, softDelete, tx, update } from './db.ts';
import { saveFile } from './files.ts';
import { chatStages, getHost, type ChatInput, type ChatStage } from './production.ts';
import { recycle } from './recovery.ts';

const bad = (message: string, status = 400) => Object.assign(new Error(message), { status });
const run = promisify(execFile);

// 服务重启后，进行中的回复没有执行者，标成失败，只能由用户核对原任务。
for (const m of list('messages', { status: 'running' })) update('messages', m.id, { status: 'failed', stage: null, error: '任务中断，请核对' });

const Reply = z.object({
  plan:Plan.optional(), target:Destination.optional(),
  edit: z.strictObject({
    template: z.enum(editTemplates).optional(),
    prompt: z.string().trim().max(4000),
    seconds: z.number().positive().refine(n=>Number.isSafeInteger(n*24)).nullable(),
    refs: z.array(z.number().int().min(0)).min(1).max(12),
  }).optional(),
  text: z.string().max(8000),
  candidates: z.array(z.object({ label: z.string().trim().min(1).max(40), text: z.string().trim().min(1).max(8000) })).max(8),
  // 第 2 期：生成提议。时长 null 为自动；超过 10 秒须按 24 fps 整帧
  proposal: z.object({
    prompt: z.string().trim().min(1).max(4000),
    seconds: z.number().positive().max(maxSeconds).refine(n => n <= clipSeconds || Number.isSafeInteger(n * 24)).nullable(),
    aspect: z.string().refine(a => aspects.includes(a)),
    refs: z.array(z.number().int().min(0)).max(12),
  }).optional(),
});
type ReplyIn = z.infer<typeof Reply>;
export const chatModes = ['chat', 'long-take', 'director'] as const;
const Mode = z.enum(chatModes);
const Send = z.object({
  context: Location.optional(),
  conversation_id: z.string().nullish(),
  text: z.string().max(8000),
  refs: z.array(z.object({ kind: z.enum(['node', 'resource', 'upload']), id: z.string() })).max(12).default([]),
  request_id: z.string().regex(/^[\w-]{8,64}$/),
  // 只在新建对话时采用；已有对话一律用服务端保存的模式
  mode: Mode.optional(),
});

function mediaFile(n: CanvasNode) {
  if (n.data.file) return get('files', n.data.file);
  const take = list('takes', { node_id: n.id, status: 'done' }).at(-1);
  return take ? get('files', take.file) : undefined;
}

// 视频不直传，抽首、中、尾三帧（Muse §3）。抽不出来就只带文字。
async function frames(file: { path: string; name: string }, upload = false) {
  const src = path.join(FILES_DIR, file.path);
  try {
    const input = upload ? ['-protocol_whitelist', 'file', '-format_whitelist', 'matroska,webm,avi,mpeg,mpegts,flv,asf,ogg,mov,mp4,m4a,3gp,3g2,mj2'] : [];
    const { stdout } = await run('ffprobe', ['-v', 'error', ...input, '-show_entries', 'format=duration', '-of', 'csv=p=0', src]);
    const d = Number(stdout.trim());
    if (!(d > 0)) return undefined;
    const ids: string[] = [];
    for (const [i, at] of [0, d / 2, Math.max(0, d - 0.1)].entries()) {
      const out = path.join(FILES_DIR, newId() + '.frame.jpg');
      await run('ffmpeg', ['-v', 'error', '-y', '-ss', at.toFixed(3), ...input, '-i', src, '-frames:v', '1', '-q:v', '3', out]);
      const row = saveFile(readFileSync(out), file.name.replace(/\.\w+$/, '') + `-${['首', '中', '尾'][i]}帧.jpg`, 'image/jpeg');
      rmSync(out, { force: true });
      ids.push(row.id);
    }
    return ids;
  } catch { return undefined; }
}

function uploaded(id: string) {
  const f = get('files', id);
  if (!f || f.deleted_at || path.basename(f.path) !== f.path ||
      statSync(path.join(FILES_DIR, f.path), { throwIfNoEntry: false })?.size !== f.size) throw bad('附件缺失', 409);
  return f;
}

async function snapshot(ref: Pick<ChatRef, 'kind' | 'id'>): Promise<ChatRef> {
  const at = Date.now();
  if (ref.kind === 'upload') {
    const f = uploaded(ref.id);
    const base: ChatRef = { kind: 'upload', id: f.id, title: f.name, version: f.updated_at, at,
      type: 'file', mime: f.mime, attachment: { size: f.size, sha256: f.sha256 ?? undefined } };
    if (/^image\/(jpeg|png|gif|webp|avif)$/i.test(f.mime)) return { ...base, type: 'image', file: f.id };
    if (f.mime.startsWith('audio/')) return { ...base, type: 'audio' };
    // 浏览器常把 TypeScript 标为 video/mp2t。只附有效 UTF-8 的有界摘录，原件由任务按需读取。
    const file = await open(path.join(FILES_DIR, f.path), 'r');
    try {
      const { buffer, bytesRead } = await file.read(Buffer.alloc(Math.min(f.size, 16384)));
      const truncated = f.size > bytesRead;
      const text = new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, bytesRead), { stream: truncated });
      if (text && !/[\x00-\x08\x0b\x0e-\x1f]/.test(text))
        return { ...base, type: 'text', text, attachment: { ...base.attachment!, truncated } };
    } catch (e) { if (!(e instanceof TypeError)) throw e; }
    finally { await file.close(); }
    if (f.mime.startsWith('video/')) return { ...base, type: 'video', frames: await frames(f, true) };
    return base;
  }
  if (ref.kind === 'resource') {
    const a = get('assets', ref.id);
    if (!a || a.deleted_at) throw bad('引用的素材已删除', 409);
    const f = a.files[0] ? get('files', a.files[0]) : undefined;
    return { kind: 'resource', id: a.id, version: a.updated_at, at, title: a.title || '素材', type: a.kind ?? 'asset', text: a.body || undefined,
      ...(f?.mime.startsWith('image/') ? { file: f.id, mime: f.mime } : {}) };
  }
  const n = get('canvas_nodes', ref.id);
  if (!n || n.deleted_at) throw bad('引用的卡已删除', 409);
  const base: ChatRef = { kind: 'node', id: n.id, version: n.updated_at, at, title: n.title, type: n.type, canvas_id: n.canvas_id,
    text: n.data.text ?? n.data.prompt ?? undefined };
  const f = n.type === 'text' ? undefined : mediaFile(n);
  if (f?.mime.startsWith('image/')) return { ...base, file: f.id, mime: f.mime };
  if (f?.mime.startsWith('video/')) {
    const ids = await frames(f);
    return ids ? { ...base, frames: ids } : base;
  }
  return base;
}

const busy = (conversation_id: string) => list('messages', { conversation_id, role: 'muse', status: 'running' }).length > 0;
const title = (text: string, refs: ChatRef[]) => (text.split(/[。！？!?\n]/)[0].trim() || refs[0]?.title || '新对话').slice(0, 24);

// 规则正文：只读校验过的同版规则包，只拼共同规则和唯一选定模式（Muse §5.3）。聊天模式不附规则。
const readSkill = (name: string) => readFileSync(new URL('../../skills/' + name, import.meta.url), 'utf8');
async function rulesFor(mode: ChatMode): Promise<ChatInput['rules']> {
  if (mode === 'chat') return null;
  try {
    const manifest = JSON.parse(readSkill('manifest.json'));
    const files: Record<string, string> = Object.fromEntries(skillFiles.map((name: string) => [name, readSkill(name)]));
    await verifyBundle(manifest, files);
    const own = manifest.modes[mode];
    if (typeof own !== 'string') throw Error();
    return { version: manifest.version, mode, files: { 'video-workflow.md': files['video-workflow.md'], [own]: files[own] } };
  } catch { throw bad('长视频规则缺失或校验失败，请恢复同版规则包后重试', 409); }
}
const modeOf = (conversation_id: string): ChatMode => {
  const m = get('conversations', conversation_id)?.mode ?? 'chat';
  if (!(chatModes as readonly string[]).includes(m)) throw bad('对话模式不明，请重新选择', 409);
  return m as ChatMode;
};

// 估算段数只作确认卡显示：每段至多 10 秒，接点预留 0.5 秒（与 longVideo.ts 同一算法）
function segmentsFor(seconds: number | null) {
  if (seconds === null) return null;
  if (!longFor(seconds)) return 1;
  const slots = [{ maxFrames: 24 * clipSeconds, trimFrames: 0 }];
  while (checkTakeBudget(seconds * 24, [], slots).netGap > 0) slots.push({ maxFrames: 24 * clipSeconds, trimFrames: 12 });
  return slots.length;
}
/** 提议冻结在回复里：只接受用户那条消息里带图片的引用，段数与是否长视频由服务端算 */
function proposalOf(reply: ReplyIn, user: ChatMessage): ChatProposal | undefined {
  const p = reply.proposal;
  if (!p) return undefined;
  if (new Set(p.refs).size !== p.refs.length || p.refs.some(i => !user.refs[i]?.file)) throw Error('proposal refs');
  return { prompt: p.prompt, seconds: p.seconds, aspect: p.aspect, refs: p.refs, segments: segmentsFor(p.seconds), long: longFor(p.seconds) };
}
function done(id: string, reply: ReplyIn) {
  const m = get('messages', id) as ChatMessage;
  const user = get('messages', m.reply_to!) as ChatMessage;
  if(m.deleted_at||user.deleted_at||get('conversations',m.conversation_id)?.deleted_at)throw bad('对话已删除',404);
  const edit = reply.edit;
  if (edit) {
    const refs = edit.refs.map(i=>user.refs[i]);
    if (reply.proposal || new Set(edit.refs).size!==refs.length ||
        !refs.some(r=>r?.file||r?.frames?.length)||refs.some(r=>r?.kind!=='node'||(!r.file&&!r.frames?.length&&r.type!=='text')||
          (edit.template==='still'&&r.frames?.length)||
          !r.canvas_id||r.canvas_id!==refs[0].canvas_id)) throw Error('edit refs');
  }
  const proposal = proposalOf(reply, user);
  if(reply.plan&&(proposal||edit||reply.candidates.length))throw Error('Ambiguous plan');
  const target=reply.target?checkTarget(user.context!,reply.target):undefined;
  const preview=reply.plan?previewPlan(id,m.task_id,user.context!,reply.plan):undefined;
  const saved=update('messages', id, { status: 'done', stage: null, error: null, text: reply.text, reply: { target, preview, candidates: reply.candidates, ...(edit ? { edit } : {}), ...(proposal ? { proposal } : {}) } });
  const host=getHost();
  if(host?.summarize)void compact(user,host.summarize.bind(host));
  return saved;
}

function dispatch(muse: ChatMessage, user: ChatMessage, rules: ChatInput['rules']) {
  const host = getHost();
  const context=user.context??undefined;
  const mode=rules?.mode??'chat';
  const agent=context?instruction(context,user.text,mode,!!host?.answer):undefined;
  if(agent?.path!=='answer'&&!host?.chat)throw bad('对话服务未连接，请检查 Muse 工作台连接',409);
  const input: ChatInput = {
    control: { requestId: muse.request_id!, taskId: muse.task_id!, conversationId: user.conversation_id, mode: rules?.mode ?? 'chat', writeBack: 'candidates' },
    rules, ...(agent ? { agent } : {}),
    data: { ...(context ? { context } : {}), text: user.text, refs: user.refs, ...recall(user) },
  };
  const progress = (stage: ChatStage) => {
    if (chatStages.includes(stage) && get('messages', muse.id)?.status === 'running') update('messages', muse.id, { stage });
  };
  // 仅本条显式上传的文件可读。结束或删除任务后关闭原件访问。
  async function* attachment(id: string) {
    const ref = user.refs.find(r => r.kind === 'upload' && r.id === id);
    const active = () => {
      const task = get('messages', muse.id);
      if (!task || task.deleted_at || task.status !== 'running' || task.task_id !== muse.task_id ||
          get('conversations', user.conversation_id)?.deleted_at !== null) throw bad('附件缺失', 409);
    };
    active();
    if (!ref) throw bad('附件缺失', 409);
    const f = uploaded(id);
    if (f.updated_at !== ref.version || (f.sha256 ?? undefined) !== ref.attachment?.sha256) throw bad('附件缺失', 409);
    for await (const chunk of createReadStream(path.join(FILES_DIR, f.path))) {
      active();
      yield chunk;
    }
  }
  void (async () => {
    try {
      const fast=agent?.path==='answer';
      const reply = Reply.parse(fast?await host!.answer!(structuredClone(input),attachment):
        await host!.chat!(structuredClone(input),progress,context?queryFor(muse,context,user.refs):undefined,attachment));
      if(fast&&(reply.plan||reply.edit||reply.proposal))throw Error('Read only');
      if (get('messages', muse.id)?.status === 'running') done(muse.id, reply);
    } catch {
      if (get('messages', muse.id)?.status === 'running') update('messages', muse.id, { status: 'failed', stage: null, error: '没收到回复' });
    }
  })();
}

function museFor(user: ChatMessage, request_id: string) {
  return insert('messages', { conversation_id: user.conversation_id, role: 'muse', status: 'running', stage: '已收到',
    task_id: newId(), request_id, reply_to: user.id }) as ChatMessage;
}

/** 发送：原子占位，同一 request_id 重复提交返回原任务 */
export async function send(body: unknown) {
  const parsed = Send.safeParse(body);
  if (!parsed.success) throw bad('消息格式有误');
  const { text, refs, request_id, mode } = parsed.data;
  const existing = () => {
    const same = [...list('messages', { request_id: request_id + ':u' }, true), ...list('messages', { request_id }, true)];
    return same.length ? { conversation: get('conversations', same[0].conversation_id), messages: same } : undefined;
  };
  const prior = existing();
  if (prior) return prior;
  if (!text.trim() && !refs.length) throw bad('消息是空的');
  const loc=parsed.data.context;
  if(loc){
    for(const ref of refs){
      if(ref.kind!=='node')continue;
      const board=get('canvas_nodes',ref.id)?.canvas_id;
      if(!board||!loc.canvasId||board!==loc.canvasId)throw bad('请回到原画布，核对素材版本',409);
    }
  }
  const snaps = await Promise.all(refs.map(snapshot));
  const existingConv = parsed.data.conversation_id ? get('conversations', parsed.data.conversation_id) : undefined;
  const chosen = existingConv && !existingConv.deleted_at ? modeOf(existingConv.id) : mode ?? 'chat';
  const rules = await rulesFor(chosen);
  return tx(() => {
    const raced = existing();
    if (raced) return raced;
    let c = parsed.data.conversation_id ? get('conversations', parsed.data.conversation_id) : undefined;
    if (parsed.data.conversation_id && (!c || c.deleted_at)) throw bad('对话已删除', 404);
    if (c && busy(c.id)) throw bad('上一条还没回完', 409);
    if (c && modeOf(c.id) !== chosen) throw bad('模式已切换，请重新发送', 409);
    if (!c) c = insert('conversations', { title: title(text, snaps), mode: chosen });
    else if (c.title === '新对话' && !list('messages', { conversation_id: c.id }).length) c = update('conversations', c.id, { title: title(text, snaps) })!;
    if(loc&&snaps.some(r=>{
      if(r.kind!=='node')return false;
      const n=get('canvas_nodes',r.id);
      return !n||n.deleted_at||n.canvas_id!==loc.canvasId||n.updated_at!==r.version;
    }))throw bad('请回到原画布，核对素材版本',409);
    const context=loc?snapshotContext(loc,snaps):undefined;
    const user = insert('messages', { context, conversation_id: c.id, role: 'user', status: 'done', text: text.trim(), refs: snaps, request_id: request_id + ':u' }) as ChatMessage;
    const muse = museFor(user, request_id);
    update('conversations', c.id, {});
    dispatch(muse, user, rules);
    return { conversation: get('conversations', c.id), messages: [user, muse] };
  });
}

function museRow(id: string) {
  const m = get('messages', id) as ChatMessage | undefined;
  if (!m || m.deleted_at || m.role !== 'muse') throw bad('消息不存在', 404);
  return m;
}

/** 核对：只查原任务，不重新派发 */
export async function check(id: string) {
  const m = museRow(id);
  if (m.status !== 'failed') return m;
  const s = await getHost()?.chatStatus?.(m.task_id!).catch(() => null);
  const now = museRow(id);
  if (now.status !== 'failed' || !s) return now;
  if (s.status === 'done') {
    const r = Reply.safeParse(s.reply);
    if (r.success) { try { return done(id, r.data); } catch { return now; } }
  }
  if (s.status === 'running') {
    if (busy(m.conversation_id)) return now;
    update('messages', id, { status: 'running', error: null, stage: s.stage ?? '写回复' });
    void (async () => {
      // 原任务仍在跑：只轮询它的状态，不新建任务。
      for (let i = 0; i < 600; i++) {
        await new Promise(r => setTimeout(r, 1000));
        if (get('messages', id)?.status !== 'running') return;
        const next = await getHost()?.chatStatus?.(m.task_id!).catch(() => null);
        if (!next || next.status === 'failed') break;
        if (next.status === 'running') { if (next.stage) update('messages', id, { stage: next.stage }); continue; }
        const r = Reply.safeParse(next.reply);
        if (r.success) { try { done(id, r.data); return; } catch { break; } }
        break;
      }
      if (get('messages', id)?.status === 'running') update('messages', id, { status: 'failed', stage: null, error: '没收到回复' });
    })();
  }
  return get('messages', id);
}

/** 重新发送：用户在悬停菜单里明确点击才执行，生成新的 request_id */
export async function resend(id: string, body: { request_id?: string }) {
  const request_id = String(body.request_id ?? '');
  if (!/^[\w-]{8,64}$/.test(request_id)) throw bad('消息格式有误');
  const same = list('messages', { request_id }, true);
  if (same.length) return same[0];
  const rules = await rulesFor(modeOf(museRow(id).conversation_id));
  return tx(() => {
    const m = museRow(id);
    if (m.status !== 'failed') throw bad('这条回复不需要重发', 409);
    const user = get('messages', m.reply_to!) as ChatMessage | undefined;
    if (!user || user.deleted_at) throw bad('原消息已删除', 409);
    if (busy(m.conversation_id)) throw bad('上一条还没回完', 409);
    softDelete('messages', m.id);
    if ((rules?.mode ?? 'chat') !== modeOf(m.conversation_id)) throw bad('模式已切换，请重新发送', 409);
    const muse = museFor(user, request_id);
    dispatch(muse, user, rules);
    return muse;
  });
}

const SIZE = { w: 260, h: 160 };
function spot(canvas_id: string, source?: CanvasNode, at?: { x: number; y: number }, size = SIZE) {
  if (at) return { x: at.x, y: at.y };
  const nodes = list('canvas_nodes', { canvas_id });
  let x: number, y: number;
  if (source) { x = source.x + source.w + 96; y = source.y; }
  else { x = nodes.length ? Math.max(...nodes.map(n => n.x + n.w)) + 96 : 0; y = nodes.length ? Math.min(...nodes.map(n => n.y)) : 0; }
  // 自动避开已有卡：同一列向下找空位
  for (const other of [...nodes].sort((a, b) => a.y - b.y)) {
    if (other.y >= y + size.h + 24) break;
    if (other.x < x + size.w + 24 && other.x + other.w > x - 24 && other.y + other.h > y - 24) y = Math.max(y, other.y + other.h + 24);
  }
  return { x, y };
}

/** 上画布：新建文本卡并从引用的原卡连一条参考线，记录 appliedNodeId。采用前画布不变。 */
export function apply(id: string, body: { index?: number; canvas_id?: string; x?: number; y?: number; text?: string }) {
  return tx(() => {
    const m = museRow(id);
    const i = Number(body.index);
    const cand = m.status === 'done' ? m.reply?.candidates[i] : undefined;
    if (!cand) throw bad('候选不存在', 404);
    const prior = m.applied?.[i] && get('canvas_nodes', m.applied[i]);
    if (prior && !prior.deleted_at) return { node: prior, edge: null, already: true };
    const user = m.reply_to ? get('messages', m.reply_to) as ChatMessage | undefined : undefined;
    const refs = (user?.refs ?? []).filter(r => r.kind === 'node');
    const canvas_id = body.canvas_id ?? refs.find(r => r.canvas_id && !get('canvases', r.canvas_id)?.deleted_at)?.canvas_id;
    const canvas = canvas_id && get('canvases', canvas_id);
    if (!canvas || canvas.deleted_at) throw bad('请先打开一张画布', 409);
    if(user?.context?.projectId&&canvas.project_id!==user.context.projectId)throw bad('请回到原画布，核对素材版本',409);
    const source = appliedSource(refs,canvas.id);
    const at = Number.isFinite(body.x) && Number.isFinite(body.y) ? { x: body.x!, y: body.y! } : undefined;
    // 候选可以先在侧栏改一改再上画布；只接受纯文字
    const text = typeof body.text === 'string' && body.text.trim() ? body.text.trim().slice(0, 8000) : cand.text;
    const node = insert('canvas_nodes', { canvas_id: canvas.id, type: 'text', title: cand.label, ...SIZE, ...spot(canvas.id, source, at),
      data: { text, origin: 'muse' } });
    const edge = source ? insert('canvas_edges', { canvas_id: canvas.id, from_id: source.id, to_id: node.id, kind: 'ref', ord: 0 }) : null;
    update('messages', m.id, { applied: { ...m.applied, [i]: node.id } });
    return { node, edge, already: false };
  });
}

/** 撤销上画布：回收新卡（连线随卡回收），候选恢复为可采用 */
export function unapply(id: string, body: { index?: number }) {
  return tx(() => {
    const m = museRow(id);
    const i = String(Number(body.index));
    const nodeId = m.applied?.[i];
    if (!nodeId) return m;
    const n = get('canvas_nodes', nodeId);
    if (n && !n.deleted_at) recycle('canvas_nodes', n.id);
    const { [i]: _, ...rest } = m.applied;
    return update('messages', m.id, { applied: rest });
  });
}

/** 清空：消息软删除，返回 id 供撤销；进行中的回复不清 */
export function clear(conversation_id: string) {
  return tx(() => {
    const c = get('conversations', conversation_id);
    if (!c || c.deleted_at) throw bad('对话已删除', 404);
    if (busy(c.id)) throw bad('上一条还没回完', 409);
    const ids = list('messages', { conversation_id }).map(m => m.id);
    for (const id of ids) softDelete('messages', id);
    return { ids };
  });
}
export function unclear(conversation_id: string, body: { ids?: string[] }) {
  return tx(() => {
    for (const id of body.ids ?? []) {
      const m = get('messages', String(id));
      if (m?.conversation_id === conversation_id && m.deleted_at) restore('messages', m.id);
    }
    return { ok: true };
  });
}

/** 切换对话模式：只接受三种已知模式，下一条消息起生效 */
export function setMode(conversation_id: string, body: { mode?: unknown }) {
  const mode = Mode.safeParse(body.mode);
  if (!mode.success) throw bad('对话模式不明，请重新选择', 409);
  const c = get('conversations', conversation_id);
  if (!c || c.deleted_at) throw bad('对话已删除', 404);
  return update('conversations', c.id, { mode: mode.data });
}

const Confirm = z.strictObject({
  quote: z.object({images:z.number(),videos:z.number(),retakes:z.number(),maxClipSeconds:z.number(),fee:z.string().nullable()}).optional(),
  id: z.string().regex(/^[a-f0-9-]{36}$/),
  options: z.strictObject({
    mode: z.enum(['long-take', 'director']), enhanceConsistency: z.boolean(), autoOptimize: z.boolean(),
    allowGeneratedFrames: z.literal(false), allowAmbientGain: z.literal(false), events: z.literal(''),
  }).optional(),
});
function proposalRow(id: string) {
  const m = museRow(id);
  const p = m.status === 'done' ? m.reply?.proposal : undefined;
  if (!p) throw bad('提议不存在', 404);
  return { m, p };
}
/** 确认卡的「生成」：工作台按冻结的提议组装 spec，走与画布、分镜同一个 render，只派发一次。
 *  同一任务号重复确认返回原任务；已确认过的提议换号也不再派发。 */
export async function confirm(id: string, body: unknown) {
  const parsed = Confirm.safeParse(body);
  if (!parsed.success) throw bad('请核对拍摄方式', 409);
  const { m, p } = proposalRow(id);
  if (p.state === 'cancelled') throw bad('这条提议已取消', 409);
  if (m.reply?.take && m.reply.take !== parsed.data.id) return get('takes', m.reply.take);
  if (p.long !== !!parsed.data.options) throw bad(p.long ? '请选择拍摄方式' : '普通视频不附长视频设置', 409);
  const user = get('messages', m.reply_to!) as ChatMessage | undefined;
  const refs = p.refs.map(i => user?.refs[i]);
  if (!user || refs.some(r => !r?.file)) throw bad('参考已变化，请重新提问', 409);
  const spec: Spec = {
    prompt: p.prompt, video: true, seconds: p.seconds ?? undefined, aspect: p.aspect, frame: 0,
    label: get('conversations', m.conversation_id)?.title || 'Muse', mode: refs.length ? '全能参考' : '文生视频',
    refs: refs.map(r => ({ name: r!.title, use: '参考', file: r!.file, media: 'image' as const })),
  };
  const options: Options | undefined = parsed.data.options;
  // 标签冻结在第一次确认的任务里，之后改对话名不影响重复确认
  const prior = get('takes', parsed.data.id);
  if (prior?.chat_id === m.id) spec.label = prior.spec.label;
  return render({ id: parsed.data.id, chat: m.id, spec, options, quote:parsed.data.quote });
}
/** 确认卡的「取消」：不派发，只记下取消 */
export function cancel(id: string) {
  return tx(() => {
    const { m, p } = proposalRow(id);
    if (m.reply?.take) throw bad('已经确认，不能取消', 409);
    return update('messages', m.id, { reply: { ...m.reply!, proposal: { ...p, state: 'cancelled' } } });
  });
}

function appliedSource(refs:ChatRef[],canvas:string){
  return refs.map(r=>get('canvas_nodes',r.id)).find(n=>n&&!n.deleted_at&&n.canvas_id===canvas&&
    (n.type!=='edit'||mediaFile(n)?.mime.startsWith('video/')));
}

const FILM = { w: 300, h: 220 };
/** 成片上画布：新建视频卡、把任务挂到这张卡上，并从引用的原卡连一条参考线。记录 applied.take，防重复采用 */
export function applyTake(id: string, body: { canvas_id?: string; x?: number; y?: number }) {
  return tx(() => {
    const m = museRow(id);
    const take = m.reply?.take ? get('takes', m.reply.take) : undefined;
    if (!take || take.deleted_at || take.status !== 'done' || take.chat_id !== m.id) throw bad('成片还没好', 409);
    const prior = m.applied?.take && get('canvas_nodes', m.applied.take);
    if (prior && !prior.deleted_at) return { node: prior, edge: null, already: true };
    const user = m.reply_to ? get('messages', m.reply_to) as ChatMessage | undefined : undefined;
    const refs = (user?.refs ?? []).filter(r => r.kind === 'node');
    const canvas_id = body.canvas_id ?? refs.find(r => r.canvas_id && !get('canvases', r.canvas_id)?.deleted_at)?.canvas_id;
    const canvas = canvas_id && get('canvases', canvas_id);
    if (!canvas || canvas.deleted_at) throw bad('请先打开一张画布', 409);
    if(user?.context?.projectId&&canvas.project_id!==user.context.projectId)throw bad('请回到原画布，核对素材版本',409);
    const source = appliedSource(refs,canvas.id);
    const at = Number.isFinite(body.x) && Number.isFinite(body.y) ? { x: body.x!, y: body.y! } : undefined;
    const { spec } = take;
    const node = insert('canvas_nodes', { canvas_id: canvas.id, type: 'video', title: spec.label, ...FILM, ...spot(canvas.id, source, at, FILM),
      data: { mode: spec.refs.length ? 'omni_ref' : 't2v', prompt: spec.prompt, params: { aspect: spec.aspect, duration: spec.seconds }, origin: 'muse' } });
    update('takes', take.id, { node_id: node.id, canvas_id: canvas.id });
    const edge = source ? insert('canvas_edges', { canvas_id: canvas.id, from_id: source.id, to_id: node.id, kind: 'ref', ord: 0 }) : null;
    update('messages', m.id, { applied: { ...m.applied, take: node.id } });
    return { node, edge, already: false };
  });
}
/** 撤销成片上画布：回收这张卡（任务仍记在它名下，从回收站恢复卡即恢复成片），侧栏候选恢复可采用 */
export function unapplyTake(id: string) {
  return tx(() => {
    const m = museRow(id);
    const nodeId = m.applied?.take;
    if (!nodeId) return m;
    const n = get('canvas_nodes', nodeId);
    if (n && !n.deleted_at) recycle('canvas_nodes', n.id);
    const { take: _, ...rest } = m.applied;
    return update('messages', m.id, { applied: rest });
  });
}

