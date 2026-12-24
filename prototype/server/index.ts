import { resolveDirection, validDirection } from '../shared/direction.ts';
import { startEdit, checkEdit } from './editing.ts';
import { canvasSources, syncNode } from './sources.ts';
import { activeNodes, availableFile, connectInput, expandInput, retarget, reorderInputs, resolveInputs } from './inputs.ts';
import { exportZip, importZip } from './archive.ts';
import { inspectProject, finishProject } from './projectImport.ts';
import { exportProject } from './projectPackage.ts';
import { checkScene, patchRow, recycle, recover, trash } from './recovery.ts';
import http from 'node:http';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createReadStream, existsSync, statSync } from 'node:fs';
import path from 'node:path';
import { db, get, insert, isTable, list, softDelete, update, tx } from './db.ts';
import { FILES_DIR } from './db.ts';
import { endDictation, transcribeSegment } from './dictation.ts';
import { saveFile, saveReference } from './files.ts';
import { handleCallback, previewTask, retryTask, sendToCanvas, startTask } from './gen.ts';
import { AI_ACTIONS, appendCandidates, writingAssets, runAi } from './ai.ts';
import { decide } from './agentPlans.ts';
import { agentIndex } from './agentKnowledge.ts';
import { apply, applyTake, cancel, check, clear, confirm, resend, send, setMode, unapply, unapplyTake, unclear } from './chat.ts';
import { querySkillIndex } from '../shared/skillIndex.ts';
import { IDEA_CATEGORIES } from '../shared/labels.ts';
import { exportAll, importAll, importMarkdownIdeas, projectMarkdown } from './io.ts';

import { analyze } from './associations.ts';
import { getHost, usage, features, markInterrupted, checkInterrupted } from './production.ts';
import { render, adopt, groupShot, ungroupShot, importCandidate } from './studio.ts';
markInterrupted();
const PORT = Number(process.env.API_PORT ?? 5194);
const DIST = path.resolve('dist');

type Ctx = { req: http.IncomingMessage; res: http.ServerResponse; url: URL; params: string[] };
type Handler = (c: Ctx) => unknown | Promise<unknown>;
const routes: [string, RegExp, Handler][] = [];
const route = (method: string, pattern: string, h: Handler) => routes.push([method, new RegExp('^' + pattern.replace(/:\w+/g, '([^/]+)') + '$'), h]);

async function readBody(req: http.IncomingMessage, limit = 200 * 1024 * 1024) {
  const chunks: Buffer[] = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > limit) throw Object.assign(new Error('请求体过大'), { status: 413 }); chunks.push(c as Buffer); }
  return Buffer.concat(chunks);
}
const json = async (req: http.IncomingMessage) => { const b = await readBody(req); return b.length ? JSON.parse(b.toString('utf8')) : {}; };
const bad = (msg: string, status = 400) => Object.assign(new Error(msg), { status });
const table = (name: string) => { if (!isTable(name)) throw bad('未知的表', 404); return name; };

// Keep the sequence independent of editable titles, including after a rename.
db.exec('CREATE TABLE IF NOT EXISTS quick_project_counter (id INTEGER PRIMARY KEY, value INTEGER NOT NULL)');
route('POST', '/api/projects/quick-create', async ({ req }) => {
  const { lang, title } = await json(req);
  return tx(() => {
    const english = lang === 'en';
    let name = typeof title === 'string' ? title.trim() : '';
    if (!name) {
      const row = db.prepare('SELECT value FROM quick_project_counter WHERE id=1').get();
      let n = Number(row?.value ?? 0);
      const used = db.prepare('SELECT 1 FROM projects WHERE title=? LIMIT 1');
      do { name = (english ? 'Project ' : '项目') + ++n; } while (used.get(name));
      db.prepare('INSERT OR REPLACE INTO quick_project_counter VALUES (1, ?)').run(n);
    }
    const project = insert('projects', { title: name, last_opened_at: Date.now() });
    return insert('canvases', { title: english ? 'Canvas 1' : '画布1', project_id: project.id });
  });
});

// 写作位置独立于正文保存，避免滚动时回传整篇故事或触发版本记录。
// 首页只取当前项目的静帧，按原素材入库时间排序，移动节点不改变顺序。
route('GET', '/api/projects/:id/previews', ({ params: [id] }) => {
  const project = get('projects', id);
  if (!project || project.deleted_at || project.stage === '归档') return [];
  const rows = db.prepare(`
    WITH nodes AS (
      SELECT n.id, json_extract(n.data, '$.file') AS file
      FROM canvases c JOIN canvas_nodes n ON n.canvas_id=c.id
      WHERE c.project_id=? AND c.deleted_at IS NULL AND n.deleted_at IS NULL AND n.type!='whitebox'
    ), images AS (
      SELECT file AS id FROM nodes
      UNION SELECT COALESCE(NULLIF(poster,''),file) FROM takes
        WHERE deleted_at IS NULL AND status='done' AND
          (node_id IN (SELECT id FROM nodes) OR shot_id IN (SELECT id FROM shots WHERE project_id=? AND deleted_at IS NULL))
      UNION SELECT j.value FROM bible_entries b, json_each(b.images) j
        WHERE b.owner_type='project' AND b.owner_id=? AND b.deleted_at IS NULL
    )
    SELECT f.id FROM images JOIN files f ON f.id=images.id
    WHERE f.deleted_at IS NULL AND f.mime LIKE 'image/%'
    ORDER BY f.created_at DESC, f.rowid DESC LIMIT 4
  `).all(id,id,id);
  return rows.map(row => row.id);
});

route('POST', '/api/projects/:id/position', async ({ req, params }) => {
  const point = await json(req);
  const p = get('projects', params[0]);
  if (!p || p.deleted_at) throw bad('项目不存在', 404);
  if (!Number.isFinite(point.time) || typeof point.tab !== 'string') throw bad('写作位置无效');
  const opened = Math.max(p.last_opened_at ?? 0, Math.min(point.time, Date.now()));
  if (point.tab === 'home' || point.tab === 'canvases') {
    update('projects', p.id, { last_opened_at: opened, __noTouch: true });
  } else if (!p.resume || p.resume.time <= point.time) {
    update('projects', p.id, { resume: point, last_opened_at: opened, __noTouch: true });
  }
  return { ok: true };
});

// ---------- 通用 CRUD ----------
route('GET', '/api/t/:table', ({ url, params }) => {
  const where: Record<string, string | null> = {};
  for (const [k, v] of url.searchParams) where[k] = v === 'null' ? null : v;
  if(params[0]==='canvas_nodes'||params[0]==='takes'){
    const rows=params[0]==='canvas_nodes'&&where.group_project
      ?list('canvases',{project_id:where.group_project}).flatMap(b=>activeNodes({canvas_id:b.id}))
      :params[0]==='canvas_nodes'?activeNodes(where):list('takes',where);
    if(params[0]==='takes')for(const row of rows)void checkInterrupted(row.id);
    const files=new Map<string,{fileMissing?:boolean;fileHash?:string}>();
    return rows.map(row=>{
      const id='data' in row?row.data.file:row.file;
      if(!id)return row;
      if(!files.has(id)){
        const file=availableFile(id);
        files.set(id,file?{fileHash:file.sha256??undefined}:{fileMissing:true});
      }
      return {...row,...files.get(id)};
    });
  }
  return list(table(params[0]), where);
});
route('GET', '/api/t/:table/:id', ({ params }) => {
  if(params[0]==='takes')void checkInterrupted(params[1]);
  return get(table(params[0]),params[1]) ?? Promise.reject(bad('不存在',404));
});
route('POST', '/api/t/:table', async ({ req, params }) => {
  const t = table(params[0]);
  const data = await json(req);
  checkScene(t, data);
  if (t === 'canvas_edges') return connectInput(data);
  if (t !== 'ideas' || !data.scope_project_id) return insert(t, data);
  return tx(() => {
    const p = get('projects', data.scope_project_id);
    if (!p || p.deleted_at) throw bad('项目已删除，请先恢复项目', 409);
    const idea = insert('ideas', data);
    insert('project_ideas', { project_id: p.id, idea_id: idea.id, note: '项目专属' });
    return idea;
  });
});
route('PATCH', '/api/t/:table/:id', async ({ req, params }) => patchRow(table(params[0]), params[1], await json(req)));
route('DELETE', '/api/t/:table/:id', ({ params }) => recycle(table(params[0]), params[1]));
route('GET', '/api/trash', () => trash());
route('POST', '/api/t/:table/:id/restore', ({ params }) => recover(table(params[0]), params[1]));
/** 批量排序：[{id, sort}] */
route('POST', '/api/t/:table/reorder', async ({ req, params }) => {
  const t = table(params[0]);
  const items = (await json(req)) as { id: string; sort: number }[];
  tx(() => items.forEach((i) => update(t, i.id, { sort: i.sort })));
  return { ok: true };
});
/** 批量更新：{ids, patch} */
route('POST', '/api/t/:table/batch', async ({ req, params }) => {
  const t = table(params[0]);
  const { ids, patch } = (await json(req)) as { ids: string[]; patch: Record<string, unknown> };
  tx(() => ids.forEach((id) => {
    if(t==='canvas_edges')return patchRow(t,id,{...patch});
    checkScene(t, patch, id);
    update(t, id, patch);
  }));
  return { ok: true };
});

// ---------- 文件 ----------
route('POST', '/api/library/reference', async ({req})=>{
  const {file,title}=await json(req);
  return saveReference(file,title);
});
route('POST', '/api/files', async ({ req, url }) => {
  const buf = await readBody(req);
  if (!buf.length) throw bad('空文件');
  return saveFile(buf, url.searchParams.get('name') ?? 'file', req.headers['content-type'] ?? 'application/octet-stream');
});
route('POST', '/api/dictation/:id/:index', async ({ params: [id, index], req }) => {
  if (!/^[a-f0-9-]{36}$/.test(id) || !/^\d{1,5}$/.test(index)) throw bad('无效的录音段');
  if (req.headers['content-type'] !== 'audio/pcm') throw bad('需要 PCM 音频', 415);
  const pcm = await readBody(req, 160000);
  if (!pcm.length || pcm.length % 2) throw bad('音频段无效');
  if (!existsSync('.speech/model/tokens.txt')) throw bad('本机未配置转写', 503);
  try { return await transcribeSegment(id, Number(index), pcm); }
  catch { throw bad('本机转写不可用', 503); }
});
route('DELETE', '/api/dictation/:id', ({ params }) => endDictation(params[0]));
route('POST', '/api/files/:id/transcribe', async ({ params }) => {
  const f = get('files', params[0]);
  if (!f || f.deleted_at || path.basename(f.path) !== f.path || !existsSync(path.join(FILES_DIR, f.path))) throw bad('录音不存在', 404);
  if (!f.mime.startsWith('audio/')) throw bad('需要音频文件', 415);
  if (!existsSync('.speech/model/tokens.txt')) throw bad('本机未配置转写', 503);
  try {
    const { stdout } = await promisify(execFile)('python3.12',
      ['-I', '-B', 'server/transcribe.py', path.join(FILES_DIR, f.path)], { timeout: 60000 });
    return { text: stdout.trim() };
  } catch { throw bad('本机转写不可用', 503); }
});
route('GET', '/api/files/:id', ({ params, req, res, url }) => {
  const f = get('files', params[0]);
  if (!f||f.deleted_at||!existsSync(path.join(FILES_DIR,f.path))) throw bad('文件不存在', 404);
  const p = path.join(FILES_DIR, f.path);
  const size = statSync(p).size;
  const headers: Record<string, string | number> = { 'content-type': f.mime, 'accept-ranges': 'bytes', 'cache-control': 'private, max-age=31536000, immutable' };
  headers['x-content-type-options'] = 'nosniff';
  if (!/^(image\/(png|jpeg|gif|webp|avif)|(?:video|audio)\/[\w.+-]+)$/i.test(f.mime.split(';')[0].trim())) {
    headers['content-type'] = 'application/octet-stream';
    headers['content-security-policy'] = "default-src 'none'; sandbox";
  }
  if (url.searchParams.has('download') || headers['content-type'] === 'application/octet-stream') headers['content-disposition'] = `attachment; filename*=UTF-8''${encodeURIComponent(f.name)}`;
  const range = req.headers.range?.match(/^bytes=(\d*)-(\d*)$/i);
  if (range && (range[1] || range[2])) {
    const start = range[1] ? Number(range[1]) : Math.max(0, size - Number(range[2]));
    const end = range[1] && range[2] ? Math.min(Number(range[2]), size - 1) : size - 1;
    if (start > end) {
      res.writeHead(416, { 'content-range': `bytes */${size}` }).end();
      return STREAMED;
    }
    res.writeHead(206, { ...headers, 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': end - start + 1 });
    createReadStream(p, { start, end }).pipe(res);
  } else {
    res.writeHead(200, { ...headers, 'content-length': size });
    createReadStream(p).pipe(res);
  }
  return STREAMED;
});

// ---------- 灵感 ----------
route('POST', '/api/ideas/merge', async ({ req }) => {
  const { ids } = (await json(req)) as { ids: string[] };
  const ideas = ids.map((id) => get('ideas', id)).filter((x) => x && !x.deleted_at) as NonNullable<ReturnType<typeof get<'ideas'>>>[];
  if (ideas.length < 2) throw bad('至少选择两条灵感');
  return tx(() => {
    const merged = insert('ideas', {
      text: ideas.map((i) => i.text).join('\n\n'), category: ideas[0].category, status: '待发展',
      tags: [...new Set(ideas.flatMap((i) => i.tags))], images: [...new Set(ideas.flatMap((i) => i.images))],
    });
    for (const i of ideas) {
      insert('idea_links', { a_id: merged.id, b_id: i.id });
      update('ideas', i.id, { status: '已归档' });
      for (const pi of list('project_ideas', { idea_id: i.id })) if (!list('project_ideas', { idea_id: merged.id, project_id: pi.project_id }).length) insert('project_ideas', { project_id: pi.project_id, idea_id: merged.id });
    }
    return merged;
  });
});
route('POST', '/api/ideas/:id/to-project', async ({ req, params }) => {
  const idea = get('ideas', params[0]);
  if (!idea) throw bad('灵感不存在', 404);
  const body = (await json(req)) as { title?: string; type?: string; series_id?: string | null };
  return tx(() => {
    const p = insert('projects', {
      title: body.title || idea.title || idea.text.split('\n')[0].slice(0, 24), type: body.type ?? '其他', series_id: body.series_id ?? null,
      source_idea_id: idea.id, overview: { logline: idea.text.split('\n')[0], core: idea.text }, last_opened_at: Date.now(),
    });
    insert('project_ideas', { project_id: p.id, idea_id: idea.id, note: '来源灵感' });
    update('ideas', idea.id, { status: '已关联' });
    return p;
  });
});

// ---------- 自定义灵感类型 ----------
function checkName(raw: unknown, selfId?: string) {
  const name = String(raw ?? '').trim();
  if (!name) throw bad('类型名不能为空');
  if (name.length > 12) throw bad('类型名最多 12 个字');
  if (IDEA_CATEGORIES.includes(name)) throw bad(`「${name}」是内置类型`);
  if (list('idea_categories').some((c) => c.name === name && c.id !== selfId)) throw bad(`已经有「${name}」了`);
  return name;
}
/** 把某类型下的所有灵感（含已删除的，保证撤销后一致）改为另一类型，返回受影响 id */
function moveIdeas(from: string, to: string) {
  const ids = list('ideas', { category: from }, true).map((i) => i.id);
  db.prepare('UPDATE ideas SET category = ?, updated_at = ? WHERE category = ?').run(to, Date.now(), from);
  return ids;
}
route('POST', '/api/categories', async ({ req }) => {
  const body = await json(req);
  const name = checkName(body.name);
  const sort = list('idea_categories').reduce((m, c) => Math.max(m, c.sort ?? 0), 0) + 1;
  return insert('idea_categories', { name, color: body.color ?? 'gray', sort });
});
route('POST', '/api/categories/:id/rename', async ({ req, params }) => {
  const c = get('idea_categories', params[0]);
  if (!c || c.deleted_at) throw bad('类型不存在', 404);
  const name = checkName((await json(req)).name, c.id);
  return tx(() => ({ category: update('idea_categories', c.id, { name }), from: c.name, idea_ids: moveIdeas(c.name, name) }));
});
/** 删除类型：其下灵感改为 to（默认「其他」）；软删除，可撤销 */
route('POST', '/api/categories/:id/remove', async ({ req, params }) => {
  const c = get('idea_categories', params[0]);
  if (!c || c.deleted_at) throw bad('类型不存在', 404);
  const to = String((await json(req)).to ?? '其他');
  if (to === c.name) throw bad('不能移到自己');
  return tx(() => { const ids = moveIdeas(c.name, to); softDelete('idea_categories', c.id); return { name: c.name, to, idea_ids: ids }; });
});

route('POST', '/api/canvas/:id/group', async ({req,params}) => groupShot(params[0],await json(req)));
route('POST', '/api/canvas/:id/ungroup', async ({req,params}) => ungroupShot(params[0],await json(req)));
route('POST', '/api/shots/:id/associations', ({params,url}) => analyze(params[0],url.searchParams.get('refresh')==='1'));
route('POST', '/api/takes/render', async ({ req }) => render(await json(req)));
route('POST', '/api/takes/manual', async ({ req }) => importCandidate(await json(req)));
route('POST', '/api/takes/adopt', async ({ req }) => adopt(await json(req)));
// ---------- 画布 / 生成 ----------
route('GET', '/api/canvas/:id/sources', ({ params }) => canvasSources(params[0]));
route('POST', '/api/canvas/:id/sync', async ({ params, req }) => syncNode(params[0], await json(req)));
route('POST', '/api/canvas/:id/nodes', async ({ params, req }) => {
  const { action, items } = await json(req);
  if (!['move', 'delete', 'restore'].includes(action) || !Array.isArray(items) || !items.length)
    throw bad('无效操作');
  return tx(() => {
    const canvas = get('canvases', params[0]);
    if (!canvas || canvas.deleted_at) throw bad('画布已不可用', 409);
    // 最先删除的节点持有两点之间的连线，最后恢复它。
    if (action === 'restore') items.reverse();
    return items.map(item => {
      const row = typeof item?.id === 'string' && get('canvas_nodes', item.id);
      if (!row || row.canvas_id !== canvas.id || (action !== 'restore' && row.deleted_at))
        throw bad('节点已不可用', 409);
      if (action === 'delete') return recycle('canvas_nodes', row.id);
      if (action === 'restore') return recover('canvas_nodes', row.id);
      const { before, after } = item;
      if (![before?.x, before?.y, after?.x, after?.y].every(Number.isFinite)) throw bad('无效位置');
      return patchRow('canvas_nodes', row.id, {
        x: after.x, y: after.y, __base: { x: before.x, y: before.y }
      });
    });
  });
});
route('POST', '/api/canvas/:id/extend', async ({ params, req }) => {
  const { from, to, node, inputs } = await json(req);
  const canvas_id = params[0];
  return tx(() => {
    if(Boolean(from)===Boolean(to)||to&&inputs!==undefined)throw bad('连线端点不可用',409);
    const source = get('canvas_nodes', from||to);
    const canvas = get('canvases', canvas_id);
    if (!canvas || canvas.deleted_at || !source || source.deleted_at || source.canvas_id !== canvas_id)
      throw bad('来源节点已不可用', 409);
    const { type, title, x, y, w, h, data } = node;
    const created = insert('canvas_nodes', { canvas_id, type, title, x, y, w, h, data });
    if(to){
      if(!['text','image','video'].includes(type))throw bad('连线端点不可用',409);
      const ord=1+Math.max(-1,...list('canvas_edges',{to_id:to}).map(e=>e.ord));
      // 只允许这次新建的空图片或视频作为剪辑占位。editInputs 在它有文件前阻止提交。
      const edge={canvas_id,from_id:created.id,to_id:to,kind:'ref' as const,ord};
      if(source.type==='edit'&&(type==='video'||type==='image')&&!data.file){
        insert('canvas_edges',edge);
      }else connectInput(edge);
    }else if(type==='edit'){
      const items=inputs??[{id:from}];
      if(!Array.isArray(items)||items[0]?.id!==from)throw bad('来源节点已不可用',409);
      for(const [ord,item] of items.entries()){
        const n=get('canvas_nodes',item.id);
        if(!n||item.version!==undefined&&n.updated_at!==item.version)throw bad('请回到原画布，核对素材版本',409);
        connectInput({canvas_id,from_id:n.id,to_id:created.id,kind:'ref',ord});
      }
    }else connectInput({ canvas_id, from_id: from, to_id: created.id, kind: 'ref', ord: 0 });
    return created;
  });
});
route('POST', '/api/canvas/send', async ({ req }) => sendToCanvas(await json(req)));
route('POST', '/api/canvas/:id/duplicate', ({ params }) => tx(()=>{
  const n=get('canvas_nodes',params[0]);
  if(!n || n.deleted_at)throw bad('节点已删除',409);
  const { taskId, status, error, sourceTaskId, edit, ...data }=n.data;
  if(n.type==='edit'){
    const copy=insert('canvas_nodes',{canvas_id:n.canvas_id,type:n.type,x:n.x+30,y:n.y+30,
      w:n.w,h:n.h,title:n.title+' 副本',data:{editDraft:data.editDraft}});
    for(const e of list('canvas_edges',{to_id:n.id}))
      insert('canvas_edges',{canvas_id:n.canvas_id,from_id:e.from_id,to_id:copy.id,kind:'ref',ord:e.ord});
    return copy;
  }
  if(n.type!=='text'){
    const {mode,refs}=resolveInputs(n);
    data.mode=mode;
    // 副本保留上传原件和输入快照，不绑定上游、历史版本或运行态。
    data.refs=refs.map(({slot,sourceId,mention,...r})=>r);
  }
  return insert('canvas_nodes',{canvas_id:n.canvas_id,type:n.type,x:n.x+30,y:n.y+30,
    w:n.w,h:n.h,title:n.title+' 副本',data});
}));
route('POST', '/api/canvas/:id/expand', async ({ req, params }) => expandInput(params[0],await json(req)));
route('POST', '/api/canvas/:id/retarget', async ({ req, params }) => retarget(params[0],await json(req)));
route('POST', '/api/canvas/:id/inputs', async ({ req, params }) => reorderInputs(params[0],await json(req)));
route('GET', '/api/gen/preview/:nodeId', ({ params }) => previewTask(params[0]));
route('POST', '/api/gen/run/:nodeId', async ({ params, req }) => startTask(params[0], (await json(req)).preview));
route('POST', '/api/gen/retry/:taskId', ({ params }) => retryTask(params[0]));
route('POST', '/api/gen/callback/:taskId', async ({ req, params, url }) => {
  const secret = process.env.GEN_CALLBACK_SECRET;
  if (secret && req.headers['x-callback-secret'] !== secret) throw bad('回调密钥不对', 401);
  return handleCallback(params[0], await json(req), Number(url.searchParams.get('attempt') ?? 1));
});

// ---------- 侧栏 Muse 对话（第 1 期不派发任何生成） ----------
route('POST', '/api/chat/:id/plan', async ({ req,params }) => {
  const {token,decision}=await json(req);
  if(decision!=='apply'&&decision!=='undo')throw bad('消息格式有误');
  return decide(params[0],token,decision==='undo');
});
route('POST', '/api/chat/send', async ({ req }) => send(await json(req)));
route('POST', '/api/chat/:id/check', ({ params }) => check(params[0]));
route('POST', '/api/chat/:id/resend', async ({ req, params }) => resend(params[0], await json(req)));
route('POST', '/api/chat/:id/apply', async ({ req, params }) => apply(params[0], await json(req)));
route('POST', '/api/chat/:id/unapply', async ({ req, params }) => unapply(params[0], await json(req)));
route('POST', '/api/chat/:id/confirm', async ({ req, params }) => confirm(params[0], await json(req)));
route('POST', '/api/chat/:id/cancel', ({ params }) => cancel(params[0]));
route('POST', '/api/chat/:id/apply-take', async ({ req, params }) => applyTake(params[0], await json(req)));
route('POST', '/api/chat/:id/unapply-take', ({ params }) => unapplyTake(params[0]));
route('POST', '/api/chat/conversations/:id/mode', async ({ req, params }) => setMode(params[0], await json(req)));
route('POST', '/api/chat/conversations/:id/clear', ({ params }) => clear(params[0]));
route('POST', '/api/chat/conversations/:id/unclear', async ({ req, params }) => unclear(params[0], await json(req)));

// ---------- AI ----------
route('GET', '/api/ai/actions', () => Object.entries(AI_ACTIONS).map(([k, v]) => ({
  key: k,
  label: v.label,
  shape: v.shape ?? null,
  tags: v.tags,
  skillRef: v.skillRef ?? null,
  autoInjectOnGenerate: v.autoInjectOnGenerate ?? false,
})));
route('GET', '/api/ai/index', ({ url }) => ({
  workspace:agentIndex,
  ...querySkillIndex({
    tag: url.searchParams.get('tag') ?? undefined,
    tier: url.searchParams.get('tier') ?? undefined,
    mode: url.searchParams.get('mode') ?? undefined,
  }),
  actions: Object.entries(AI_ACTIONS).map(([key, v]) => ({
    key,
    label: v.label,
    shape: v.shape ?? null,
    tags: v.tags,
    skillRef: v.skillRef ?? null,
    autoInjectOnGenerate: v.autoInjectOnGenerate ?? false,
  })),
}));
route('POST', '/api/ai/append', async ({ req }) => appendCandidates(await json(req)));
route('POST', '/api/ai', async ({ req, res }) => {
  const { action, text, context, lang, assets, projectId, direction, templateId } = await json(req);
  if(direction!=null&&!validDirection(direction))throw bad('无效的题材或导演风格',400);
  const project=projectId?get('projects',projectId):undefined;
  if(projectId&&(!project||project.deleted_at))throw bad('项目不存在',404);
  const filmDirection=resolveDirection(project?project.direction:direction,text,lang,action,templateId);
  const controller = new AbortController();
  res.once('close', () => { if (!res.writableEnded) controller.abort(); });
  const write=getHost()?.write;
  if(!write)throw bad('写作服务未连接，请检查 Muse 工作台连接',409);
  try {
    const { images, notes } = await writingAssets(assets, write === runAi || !!getHost()?.writeImages);
    const refs = notes.length ? JSON.stringify({referenceData:notes}) : '';
    const background = [context,refs,filmDirection&&JSON.stringify({filmDirection})].filter(Boolean).join('\n\n');
    return await write(action, text, background, controller.signal, lang === 'en' ? 'en' : 'zh', images);
  } catch (e) {
    if (controller.signal.aborted) return STREAMED;
    const err = e as Error & { status?: number };
    if (/credentials|api[_ ]?key|auth/i.test(err.message) && !err.status) throw bad('未配置 Claude 凭据：在启动终端里运行 `ant auth login` 或设置 ANTHROPIC_API_KEY 后重启服务', 503);
    throw Object.assign(err, { status: err.status && err.status < 600 ? err.status : 502 });
  }
});

// ---------- 导入导出 / 状态 ----------
route('GET', '/api/export.zip', async ({ res }) => { await exportZip(res); return STREAMED; });
route('POST', '/api/import.zip', ({ req }) => importZip(req));
route('GET', '/api/export.json', ({ url, res }) => {
  res.setHeader('content-disposition', `attachment; filename="musepot-${new Date().toISOString().slice(0, 10)}.json"`);
  return exportAll(url.searchParams.get('files') === '1');
});
route('POST', '/api/import.json', async ({ req }) => importAll(await json(req)));
route('POST', '/api/import/markdown', async ({ req }) => importMarkdownIdeas((await readBody(req)).toString('utf8')));
route('POST', '/api/projects/import', ({req}) => inspectProject(req));
route('POST', '/api/projects/import/:token', ({params}) => finishProject(params[0],true));
route('DELETE', '/api/projects/import/:token', ({params}) => finishProject(params[0],false));
route('GET', '/api/projects/:id/export.zip', async ({ params, res }) => {
  await exportProject(res, params[0]);
  return STREAMED;
});
route('GET', '/api/projects/:id/export.md', ({ params, url, res }) => {
  const md = projectMarkdown(params[0], url.searchParams.get('lang') === 'en' ? 'en' : 'zh');
  res.writeHead(200, { 'content-type': 'text/markdown; charset=utf-8' });
  res.end(md);
  return STREAMED;
});
route('GET','/api/usage/:kind',({params:[kind]})=>{
  if(kind!=='video'&&kind!=='image'&&kind!=='long')throw bad('生成类型不可用');
  return usage(kind);
});
route('POST', '/api/edits', async ({req}) => startEdit(await json(req)));
route('POST', '/api/edits/:id/check', ({params}) => checkEdit(params[0]));
route('GET', '/api/status', () => ({
  editing: !!getHost()?.editing,
  generation: getHost() ? 'muse' : 'disconnected',
  features: features(),
  ai: !!(process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.ANTHROPIC_PROFILE) ? 'env' : 'auto',
}));

const STREAMED = Symbol('streamed');

const MIME: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };

export const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://x');
  try {
    if (url.pathname.startsWith('/api/')) {
      res.setHeader('cache-control', 'no-store');
      if (req.method === 'POST' && url.pathname.startsWith('/api/gen/')) {
        throw bad('请从生成确认页提交', 403);
      }
      if((req.method==='POST'||req.method==='DELETE') && (url.pathname.startsWith('/api/projects/import')||['/api/takes/render','/api/ai','/api/library/reference'].includes(url.pathname)||url.pathname.startsWith('/api/chat/')||url.pathname.endsWith('/associations')) &&
          req.headers.origin && new URL(req.headers.origin).host!==req.headers.host) {
        throw bad('请求来源不符',403);
      }
      for (const [m, re, h] of routes) {
        const match = req.method === m && url.pathname.match(re);
        if (!match) continue;
        const out = await h({ req, res, url, params: match.slice(1).map(decodeURIComponent) });
        if (out === STREAMED) return;
        res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
        return res.end(JSON.stringify(out ?? null));
      }
      throw bad('Not found', 404);
    }
    // 生产模式：托管前端构建产物
    let p = path.join(DIST, path.normalize(url.pathname).replace(/^(\.\.[/\\])+/, ''));
    if (!p.startsWith(DIST) || !existsSync(p) || statSync(p).isDirectory()) p = path.join(DIST, 'index.html');
    if (!existsSync(p)) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); return res.end('前端未构建：开发请用 npm run dev，生产先 npm run build'); }
    res.writeHead(200, { 'content-type': MIME[path.extname(p)] ?? 'application/octet-stream' });
    createReadStream(p).pipe(res);
  } catch (e) {
    const err = e as Error & { status?: number };
    if (!err.status || err.status >= 500) console.error(err);
    if (res.destroyed) return;
    if (!res.headersSent) res.writeHead(err.status ?? 500, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ error: err.message }));
  }
}).listen(PORT, '127.0.0.1', () => { if (PORT) console.log(`MusePot http://localhost:${PORT}`); });
