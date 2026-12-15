// 画布：一键上画布 + 生成任务派发 / 回调 / 重试
import { clipError, durationError, longFor } from '../shared/longVideo.ts';
import { aspects, generationAspect, modelPrompt, shotSpec } from '../shared/studio.ts';
import { isMediaCard, invalidInputs, remapMentions, withMentions } from '../shared/canvasInputs.ts';
import { resolveInputs, checkFiles } from './inputs.ts';
import { ideaFields, outlineFields, projectFields, shotFields, refreshNode, short } from './sources.ts';
import { get, insert, list, update, tx } from './db.ts';
import { saveFile } from './files.ts';
import type { Canvas, CanvasNode, GenInput, GenReference, GenTask, Idea, Shot, OutlineNode, SourceFields, WhiteboxPoint } from '../shared/model.ts';
import { GEN_MODES } from '../shared/labels.ts';

export const PUBLIC_BASE_URL = () => process.env.PUBLIC_BASE_URL ?? `http://localhost:${process.env.API_PORT ?? 8787}`;

// ---------- 一键上画布 ----------
export function canvasFor(projectId: string | null): Canvas {
  if (projectId) {
    const c = list('canvases', { project_id: projectId })[0];
    if (c) return c;
    const p = get('projects', projectId);
    return insert('canvases', { title: `${p?.title ?? '项目'} · 画布`, project_id: projectId });
  }
  const c = list('canvases', { project_id: null }).find((x) => x.title === '灵感画布');
  return c ?? insert('canvases', { title: '灵感画布', project_id: null });
}

export function placer(canvas: Canvas) {
  const nodes = list('canvas_nodes', { canvas_id: canvas.id });
  const right = nodes.reduce((m, n) => Math.max(m, n.x + n.w), -Infinity);
  return { x: Number.isFinite(right) ? right + 160 : 0, y: nodes.length ? Math.min(...nodes.map((n) => n.y)) : 0 };
}

/** origin_key 去重：重复点击不重复建节点 */
function ensureNode(canvas: Canvas, origin: string, spec: Partial<CanvasNode>, source?: SourceFields): { node: CanvasNode; created: boolean } {
  const ex = list('canvas_nodes', { canvas_id: canvas.id, origin_key: origin })[0];
  if (ex) return { node: source ? refreshNode(ex, source) : ex, created: false };
  if (source) {
    const { title, duration, plan, ...body } = source;
    const data = { ...spec.data, ...body };
    if (duration != null && !spec.data?.params?.duration) data.params = { ...data.params, duration };
    spec = { ...spec, title, data, source_snapshot: source };
  }
  return { node: insert('canvas_nodes', { ...spec, canvas_id: canvas.id, origin_key: origin }), created: true };
}

function sendIdea(canvas: Canvas, idea: Idea, x: number, y: number) {
  const ids: string[] = [];
  const t = ensureNode(canvas, `idea:${idea.id}:text`, { type: 'text', x, y, w: 280, h: 180 }, ideaFields(idea, false));
  ids.push(t.node.id);
  const imgs = idea.images.map((f, i) => ensureNode(canvas, `idea:${idea.id}:img:${f}`, { type: 'image', x, y: y + 220 + i * 220, w: 260, h: 190, title: `${short(idea.text, 8)} · 参考${i + 1}`, data: { file: f } }));
  ids.push(...imgs.map((n) => n.node.id));
  const g = ensureNode(canvas, `idea:${idea.id}:gen`, { type: 'image', x: x + 380, y, w: 300, h: 220, data: { mode: 't2i', params: { aspect: '16:9' } } }, ideaFields(idea, true));
  ids.push(g.node.id);
  // 补图只追加新输入，已有连线的顺序、类型和用户主动断开的连线保持原样。
  let ord = list('canvas_edges', { to_id: g.node.id }).reduce((max, e) => Math.max(max, e.ord), -1);
  for (const src of [t, ...imgs]) {
    if (g.created || src.created) insert('canvas_edges', { canvas_id: canvas.id, from_id: src.node.id, to_id: g.node.id, kind: 'ref', ord: ++ord });
  }
  return { ids, height: Math.max(240, 220 * (imgs.length + 1)) };
}

export function sendShots(canvas: Canvas, shots: Shot[], x: number, y: number, confirmed?:import('../shared/studio.ts').Spec) {
  const all = list('shots', { project_id: shots[0]?.project_id ?? '' }).sort((a, b) => a.sort - b.sort);
  return shots.map((s, i) => {
    const n = all.findIndex((a) => a.id === s.id) + 1;
    const input = confirmed ?? shotSpec(s, all, list('takes'), get('outline_nodes', s.outline_id ?? ''), get('projects', s.project_id));
    return ensureNode(canvas, `shot:${s.id}`, { type: input.video?'video':'image', x: x + (i % 4) * 340, y: y + Math.floor(i / 4) * 280, w: 300, h: 220,
      data: { mode: input.video ? 't2v' : 't2i', params: { aspect: input.aspect, duration: input.seconds }, refs: input.refs, shotMode: input.mode } },
      {...shotFields(s,n),prompt:input.prompt,duration:input.seconds??null,plan:{mode:input.mode,aspect:input.aspect,video:input.video,refs:input.refs}}).node.id;
  });
}

function sendOutline(canvas: Canvas, o: OutlineNode, x: number, y: number) {
  const t = ensureNode(canvas, `outline:${o.id}:text`, { type: 'text', x, y, w: 280, h: 180 }, outlineFields(o, false));
  const g = ensureNode(canvas, `outline:${o.id}:gen`, { type: 'video', x: x + 380, y, w: 300, h: 220, data: { mode: 't2v', params: { aspect: '16:9' } } }, outlineFields(o, true));
  if (g.created || t.created) insert('canvas_edges', { canvas_id: canvas.id, from_id: t.node.id, to_id: g.node.id, kind: 'ref', ord: 0 });
  return [t.node.id, g.node.id];
}

export function sendToCanvas(body: { canvas_id?: string; source: 'idea' | 'ideas' | 'outline' | 'shot' | 'shots' | 'project'; id?: string; ids?: string[]; project_id?: string | null; outline_id?: string }) {
  return tx(() => {
    if(body.source==='shot'||body.source==='shots')throw Object.assign(new Error('请在分镜中确认生成视频'),{status:409});
    let projectId = body.project_id ?? null;
    if (body.source === 'outline' && body.id) projectId = get('outline_nodes', body.id)?.project_id ?? projectId;
    if (body.source === 'project') projectId = body.id ?? projectId;
    if (projectId) {
      const project = get('projects', projectId);
      if (!project || project.deleted_at) throw Object.assign(new Error('目标项目不存在，请重新选择'), { status: 404 });
    }
    const canvas = body.canvas_id ? get('canvases', body.canvas_id) : canvasFor(projectId);
    if (!canvas || canvas.deleted_at || canvas.project_id !== projectId) throw Object.assign(new Error('请重新选择画布'),{status:409});
    const { x, y } = placer(canvas);
    let ids: string[] = [];
    if (body.source === 'idea' || body.source === 'ideas') {
      let cy = y;
      for (const id of body.ids ?? [body.id!]) {
        const idea = get('ideas', id);
        if (!idea || idea.deleted_at) continue;
        const r = sendIdea(canvas, idea, x, cy);
        ids.push(...r.ids); cy += r.height + 60;
      }
    } else if (body.source === 'outline') {
      const o = get('outline_nodes', body.id!);
      if (o && !o.deleted_at) ids = sendOutline(canvas, o, x, y);
    } else if (body.source === 'project') {
      const p = get('projects', projectId!)!;
      ids.push(ensureNode(canvas, `project:${p.id}:overview`, { type: 'text', x, y, w: 300, h: 200 }, projectFields(p)).node.id);
      if(!list('shots',{project_id:p.id}).length){
        const outs = list('outline_nodes', { project_id: p.id }).sort((a, b) => a.sort - b.sort);
        outs.forEach((o, i) => ids.push(...sendOutline(canvas, o, x + 400, y + i * 240)));
      }
    }
    if (!ids.length) throw Object.assign(new Error('源稿已移除或没有可用内容'), { status: 404 });
    update('canvases', canvas.id, {});
    return { canvas_id: canvas.id, node_ids: ids };
  });
}

// ---------- 生成任务 ----------
const outType = (mode: string) => GEN_MODES.find((m) => m[0] === mode)?.[2] ?? 'image';

function buildInput(node: CanvasNode): GenInput {
  const {mode,activeRefs:refs,refs:linked,muted}=resolveInputs(node);
  if((node.type==='whitebox')!==mode.startsWith('whitebox')||!GEN_MODES.some(([key])=>key===mode))
    throw Object.assign(new Error('生成模式与节点类型不符'),{status:409});
  const error=invalidInputs(mode,refs);
  if(error)throw Object.assign(new Error(error),{status:400});
  checkFiles(refs);
  const references=refs.map((ref,i):GenReference=>({
    ref,order:i+1,role:ref.role??'ref',node_id:ref.sourceId??'',name:ref.name,
    type:ref.media??'text',url:ref.file?PUBLIC_BASE_URL()+'/api/files/'+ref.file:null,text:ref.text??null
  }));
  const params={...node.data.params,aspect:generationAspect(node.data.params?.aspect)};
  if(outType(mode)!=='video')delete params.duration;
  const whitebox=node.type==='whitebox'?{layout:node.data.layout??'',points:node.data.points??[]}:undefined;
  const raw=whitebox?.layout??node.data.prompt??'';
  const userPrompt=muted?remapMentions(raw,linked,[]):raw;
  return {mode,params,userPrompt,prompt:withMentions(userPrompt,refs),references,whitebox};
}

function validate(input: GenInput, longVideo=false): string | null {
  const duration = input.params.duration;
  if (input.params.aspect!==undefined&&!aspects.includes(input.params.aspect)) return '画幅不可用';
  if (input.mode==='first_last'||input.references.some(r=>r.role!=='ref')) return '请使用普通参考';
  if (outType(input.mode)==='video') {
    const error=(longVideo?durationError:clipError)(duration);
    if(error)return error;
  }
  const imgs = input.references.filter((r) => r.url && (r.type === 'image' || r.type === 'video'));
  if (['t2v', 't2i'].includes(input.mode) && !input.prompt.trim() && !input.references.some((r) => r.text)) return '提示词为空';
  if (input.mode==='omni_ref'&&!imgs.length&&!input.references.some(r=>r.text?.trim())) return '请添加参考';
  if (input.mode==='ref2i'&&!imgs.length) return '请添加图片';
  if (input.mode.startsWith('whitebox') && !input.whitebox) return '白模模式需要白模节点（自身或连入）';
  if (input.mode === 'whitebox_points' && !input.whitebox?.points.length) return '白模还没有点位：在检查器里点击平面添加人物/机位';
  return null;
}

function readyNode(nodeId: string) {
  const node = get('canvas_nodes', nodeId);
  if (node?.type==='whitebox') throw Object.assign(new Error('白模已暂停'),{status:409});
  if (!node || node.deleted_at || !isMediaCard(node)) throw new Error('媒体节点不存在');
  if (list('gen_tasks', { node_id: nodeId, status: 'running' }).length) throw Object.assign(new Error('该节点正在生成，请勿重复提交'), { status: 409 });
  return node;
}

export function previewTask(nodeId: string) {
  const node = readyNode(nodeId);
  const input = buildInput(node);
  const error = validate(input,longFor(input.params.duration,node.data.autoLongVideo));
  if (error) throw Object.assign(new Error(error), { status: 400 });
  return input;
}

export async function startTask(nodeId: string, preview?: GenInput) {
  const node = readyNode(nodeId);
  const input = buildInput(node);
  if (preview && JSON.stringify(preview) !== JSON.stringify(input)) throw Object.assign(new Error('生成内容已变化，请重新确认'), { status: 409 });
  const task = insert('gen_tasks', { canvas_id: node.canvas_id, node_id: node.id, mode: input.mode, status: 'running', input, attempts: 1, provider: providerFor(input.mode) });
  update('canvas_nodes', node.id, { data: { ...node.data, taskId: task.id, status: 'running', error: undefined } });
  const err = validate(input);
  if (err) return fail(task, err);
  void dispatch(task);
  return get('gen_tasks', task.id)!;
}

export async function retryTask(taskId: string) {
  const task = get('gen_tasks', taskId);
  if (!task) throw new Error('任务不存在');
  const node = readyNode(task.node_id);
  if (task.status !== 'failed' || node.data.taskId !== task.id) throw new Error('只能重试最近的失败任务');
  const error = validate(task.input);
  if (error) throw Object.assign(new Error(error), { status: 400 });
  const t = update('gen_tasks', taskId, { status: 'running', error: null, attempts: task.attempts + 1 })!;
  setNodeStatus(t, 'running');
  void dispatch(t);
  return t;
}

function providerFor(mode: string) {
  if (mode === 'whitebox_points') return 'local-svg';
  return process.env.GEN_WEBHOOK_URL ? 'webhook' : 'none';
}

function setNodeStatus(task: GenTask, status: string, error?: string) {
  const n = get('canvas_nodes', task.node_id);
  if (n) update('canvas_nodes', n.id, { data: { ...n.data, taskId: task.id, status, error } });
}

function fail(task: GenTask, error: string) {
  const current = get('gen_tasks', task.id)!;
  if (current.status !== 'running' || task.attempts !== current.attempts) return current;
  const t = update('gen_tasks', task.id, { status: 'failed', error })!;
  setNodeStatus(t, 'failed', error);
  return t;
}

async function dispatch(task: GenTask) {
  try {
    if (task.mode === 'whitebox_points') {
      const svg = renderPoints(task.input.whitebox!.points, task.input.whitebox!.layout);
      const f = saveFile(Buffer.from(svg), '点位图.svg', 'image/svg+xml');
      return finish(task.id, [{ type: 'image', file: f.id }]);
    }
    const url = process.env.GEN_WEBHOOK_URL;
    if (!url) {
      return fail(task, '未配置生成服务：请设置环境变量 GEN_WEBHOOK_URL 指向你的生成后端（接口见 docs/generation-api.md）。本地版不内置视频/图片模型。');
    }
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(process.env.GEN_WEBHOOK_TOKEN ? { authorization: `Bearer ${process.env.GEN_WEBHOOK_TOKEN}` } : {}) },
      body: JSON.stringify({ task_id: task.id, attempt: task.attempts, output_type: outType(task.mode), ...task.input, prompt:modelPrompt(task.input.prompt,task.input.params.aspect), callback_url: `${PUBLIC_BASE_URL()}/api/gen/callback/${task.id}?attempt=${task.attempts}` }),
      signal: AbortSignal.timeout(30_000),
    });
    const text = await res.text();
    if (!res.ok) return fail(task, `生成服务返回 ${res.status}：${text.slice(0, 300)}`);
    const body = text ? JSON.parse(text) : {};
    if (body.status === 'failed') return fail(task, body.error ?? '生成服务报告失败');
    if (Array.isArray(body.outputs) && body.outputs.length) return await finishFromPayload(task, body.outputs);
    // 否则等待异步回调
  } catch (e) {
    fail(task, `调用生成服务出错：${(e as Error).message}`);
  }
}

export interface OutputPayload { type?: 'image' | 'video'; url?: string; base64?: string; mime?: string; name?: string }

export async function handleCallback(taskId: string, body: { status?: string; error?: string; outputs?: OutputPayload[] }, attempt = 1) {
  const task = get('gen_tasks', taskId);
  if (!task) throw new Error('任务不存在');
  if (task.status !== 'running' || task.attempts !== attempt) return task; // 迟到或重复回调：忽略
  if (body.status === 'failed' || !body.outputs?.length) return fail(task, body.error ?? '生成服务回调未带结果');
  return finishFromPayload(task, body.outputs);
}

async function finishFromPayload(task: GenTask, outputs: OutputPayload[]) {
  const taskId = task.id;
  try {
    const saved: { type: 'image' | 'video'; file: string }[] = [];
    for (const o of outputs) {
      let buf: Buffer; let mime = o.mime ?? '';
      if (o.base64) buf = Buffer.from(o.base64, 'base64');
      else if (o.url) {
        const r = await fetch(o.url, { signal: AbortSignal.timeout(120_000) });
        if (!r.ok) throw new Error(`下载结果失败 ${r.status}`);
        buf = Buffer.from(await r.arrayBuffer());
        mime ||= r.headers.get('content-type') ?? '';
      } else continue;
      const type = o.type ?? (mime.startsWith('video') ? 'video' : 'image');
      const current = get('gen_tasks', taskId)!;
      if (current.status !== 'running' || current.attempts !== task.attempts) return current;
      saved.push({ type, file: saveFile(buf, o.name ?? `${type}-${taskId}`, mime || (type === 'video' ? 'video/mp4' : 'image/png')).id });
    }
    if (!saved.length) return fail(task, '结果为空');
    return finish(taskId, saved);
  } catch (e) {
    return fail(task, (e as Error).message);
  }
}

function finish(taskId: string, outputs: { type: 'image' | 'video'; file: string }[]) {
  return tx(() => {
    const task = get('gen_tasks', taskId)!;
    const src = get('canvas_nodes', task.node_id);
    const ids: string[] = [];
    if (task.status !== 'running') return task;
    if (src && !src.deleted_at) {
      const label = src.title && src.title !== '生成' ? src.title : get('canvases', src.canvas_id)?.title || 'MusePot';
      const occupied = list('canvas_nodes', { canvas_id: src.canvas_id });
      const tasks = new Set(list('gen_tasks', { node_id: src.id }).map(t => t.id));
      const prev = occupied.filter(n => n.data.sourceTaskId && tasks.has(n.data.sourceTaskId));
      const x = src.x + src.w + 100;
      let y = src.y;
      const column = occupied.filter(n => n.x < x + 300 && n.x + n.w > x - 20).sort((a, b) => a.y - b.y);
      for (const n of column) {
        if (n.y >= y + 230 * outputs.length) break;
        y = Math.max(y, n.y + n.h + 30);
      }
      outputs.forEach((o, i) => {
        const k = prev.length + i;
        const n = insert('canvas_nodes', {
          canvas_id: src.canvas_id, type: o.type, x, y: y + i * 230, w: 280, h: 200,
          title: `${label} · ${o.type === 'video' ? '视频' : '图片'} ${k + 1}`, data: {
            file: o.file, sourceTaskId: task.id, prompt: task.input.prompt,
            requestedDuration: o.type === 'video' ? task.input.params.duration : undefined,
          },
        });
        insert('canvas_edges', { canvas_id: src.canvas_id, from_id: src.id, to_id: n.id, kind: 'ref', ord: 0 });
        ids.push(n.id);
      });
    }
    const t = update('gen_tasks', taskId, { status: 'succeeded', error: null, result_node_ids: ids })!;
    setNodeStatus(t, 'succeeded');
    return t;
  });
}

// 白模点位图：本地 SVG 渲染（俯视）。坐标 0..1 归一化。
export function renderPoints(points: WhiteboxPoint[], layout: string) {
  const W = 1200, H = 800, pad = 40;
  const X = (v: number) => pad + v * (W - pad * 2), Y = (v: number) => pad + v * (H - pad * 2 - 80);
  const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);
  const grid = Array.from({ length: 11 }, (_, i) => `<line x1="${X(i / 10)}" y1="${Y(0)}" x2="${X(i / 10)}" y2="${Y(1)}"/><line x1="${X(0)}" y1="${Y(i / 10)}" x2="${X(1)}" y2="${Y(i / 10)}"/>`).join('');
  const items = points.map((p) => {
    const cx = X(p.x), cy = Y(p.y), a = (p.angle * Math.PI) / 180;
    const label = `<text x="${cx + 16}" y="${cy - 14}" fill="#ECEDEB" font-size="18">${esc(p.label)}</text>`;
    if (p.kind === 'camera') {
      const f = 0.45, r = 140;
      const wedge = `<path d="M${cx},${cy} L${cx + Math.cos(a - f) * r},${cy + Math.sin(a - f) * r} A${r},${r} 0 0 1 ${cx + Math.cos(a + f) * r},${cy + Math.sin(a + f) * r} Z" fill="#B8D89B" fill-opacity="0.12" stroke="#B8D89B" stroke-opacity="0.5"/>`;
      return `${wedge}<rect x="${cx - 11}" y="${cy - 8}" width="22" height="16" rx="3" fill="#B8D89B" transform="rotate(${p.angle} ${cx} ${cy})"/>${label}`;
    }
    if (p.kind === 'prop') return `<rect x="${cx - 9}" y="${cy - 9}" width="18" height="18" fill="none" stroke="#D9B77E" stroke-width="2"/>${label}`;
    return `<circle cx="${cx}" cy="${cy}" r="12" fill="#8FA9C4"/><line x1="${cx}" y1="${cy}" x2="${cx + Math.cos(a) * 26}" y2="${cy + Math.sin(a) * 26}" stroke="#8FA9C4" stroke-width="3"/>${label}`;
  }).join('');
  const lines = layout.split('\n').slice(0, 3).map((l, i) => `<text x="${pad}" y="${H - 60 + i * 22}" fill="#A0A5AD" font-size="16">${esc(l.slice(0, 90))}</text>`).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" font-family="-apple-system, PingFang SC, sans-serif"><rect width="${W}" height="${H}" fill="#101113"/><g stroke="#2A2D32">${grid}</g>${items}${lines}</svg>`;
}
