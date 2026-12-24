// 导入导出：JSON 全量 / Markdown 灵感 / 项目 Markdown
import { isDeepStrictEqual } from 'node:util';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { db, FILES_DIR, get, insert, list, tx, update } from './db.ts';
import { digest, saveFile } from './files.ts';
import { TABLES } from '../install/records.mjs';
import { type FileRow, type Take, type TableName } from '../shared/model.ts';
import { BIBLE_SECTIONS, IDEA_CATEGORIES, OVERVIEW_FIELDS, SCRIPT_KINDS } from '../shared/labels.ts';
import { EN } from '../shared/i18n-en.ts';

export function exportAll(withFiles: boolean) {
  const tables: Record<string, unknown[]> = {};
  for (const t of Object.keys(TABLES) as TableName[]) tables[t] = list(t);
  if (withFiles) {
    const encoded = (tables.files as FileRow[]).reduce((n, f) => n + 4 * Math.ceil(f.size / 3) + Buffer.byteLength(JSON.stringify([f.id, f.name, f.mime])) + 64, 0);
    if (encoded + Buffer.byteLength(JSON.stringify(tables)) + 256 > 200 * 1024 * 1024) {
      throw Object.assign(new Error('JSON 将超过导入上限，请使用 ZIP 备份'), { status: 413 });
    }
  }
  const files = withFiles ? (tables.files as FileRow[]).map(f=>{
    const data=readFileSync(path.join(FILES_DIR,f.path)),sha256=digest(data);
    if(f.size!==data.length||(f.sha256&&f.sha256!==sha256))throw Error('附件校验失败：'+f.name);
    f.sha256=sha256;
    return {id:f.id,name:f.name,mime:f.mime,base64:data.toString('base64')};
  }) : [];
  return { format: 'musepot', version: 1, exported_at: new Date().toISOString(), tables, files };
}

// 只补齐同一任务的结果。已有任务、卡片、采纳关系和用户编辑均以本地为准。
function recoverResult(done:Take) {
  const prior=get('takes',done.id);
  if(!prior||prior.deleted_at||prior.status!=='failed'||prior.file||prior.output_id||
    prior.node_id!==done.node_id||prior.canvas_id!==done.canvas_id||prior.shot_id!==done.shot_id||
    prior.chat_id!==done.chat_id||!isDeepStrictEqual(prior.spec,done.spec)||
    !isDeepStrictEqual(prior.options??null,done.options??null))return;
  for(const id of [done.file,done.poster]){
    const f=id&&get('files',id);
    if(!f||f.deleted_at||!existsSync(path.join(FILES_DIR,f.path)))return;
  }
  if(done.node_id){
    const src=get('canvas_nodes',done.node_id);
    const out=done.output_id&&get('canvas_nodes',done.output_id);
    if(!src||src.deleted_at||src.canvas_id!==done.canvas_id)return;
    if(done.output_id&&(!out||out.deleted_at||out.canvas_id!==src.canvas_id||
      out.data.sourceTaskId!==done.id||out.data.file!==done.file))return;
  }
  if(done.delivery&&get('files',done.file)?.sha256!==done.delivery.sha256)return;
  update('takes',done.id,{status:'done',stage:'已完成',file:done.file,poster:done.poster,output_id:done.output_id,
    expected:done.expected,actual_seconds:done.actual_seconds,delivery:done.delivery,checkpoint:done.checkpoint});
}

export function importAll(dump: { format?: string; tables?: Record<string, Record<string, unknown>[]>; files?: { id: string; name: string; mime: string; base64: string }[] }, staged: FileRow[] = []) {
  // onset、script-studio 是早期的格式名，内容完全相同，继续接受
  if (!['musepot', 'onset', 'script-studio'].includes(dump.format ?? '') || !dump.tables) throw Object.assign(new Error('请导入兼容的 MusePot 备份文件'), { status: 400 });
  const counts: Record<string, number> = {};
  tx(() => {
    for (const f of staged) {
      insert('files', { ...f });
      counts.files = (counts.files ?? 0) + 1;
    }
    const manifests=new Map((dump.tables!.files??[]).map(f=>[f.id,f]));
    for (const f of dump.files ?? []) {
      const expected=manifests.get(f.id);
      const data=Buffer.from(f.base64,'base64');
      if(expected?.sha256 && (expected.sha256!==digest(data)||expected.size!==data.length))
        throw Object.assign(Error('附件校验失败：'+f.name),{status:400});
      const existing=get('files',f.id);
      if(existing){
        if(expected?.sha256&&digest(readFileSync(path.join(FILES_DIR,existing.path)))!==expected.sha256)
          throw Object.assign(Error('同编号附件内容不同：'+f.name),{status:409});
        continue;
      }
      const row = saveFile(data, f.name, f.mime);
      db.prepare('UPDATE files SET id = ? WHERE id = ?').run(f.id, row.id);
      counts.files = (counts.files ?? 0) + 1;
    }
    for (const [t, rows] of Object.entries(dump.tables!)) {
      if (!Object.hasOwn(TABLES, t) || t === 'files') continue;
      for (const r of rows) {
        if (!r.id || get(t as TableName, r.id as string)) continue;
        // 导入的运行中任务没有本地执行者，保留原参数供用户主动重试。
        const row=t==='takes'&&r.status==='running'?{...r,status:'failed'}:
          t==='messages'&&r.status==='running'?{...r,status:'failed',stage:null,error:'任务中断，请核对'}:r;
        insert(t as TableName, row as never, 'backup');
        counts[t] = (counts[t] ?? 0) + 1;
      }
    }
    for(const row of dump.tables!.takes??[]){
      if(row.status==='done'&&row.id)recoverResult(row as unknown as Take);
    }
  });
  return counts;
}

/**
 * Markdown 导入灵感：
 * - `## 分类名` 标题设定后续灵感的分类（需是 16 类之一，否则作为标签）
 * - 每个 `- ` / `* ` / `1. ` 列表项，或空行分隔的段落 = 一条灵感
 * - 行内 `#标签` 提取为标签
 */
export function importMarkdownIdeas(md: string) {
  let category = '其他';
  const known = new Set([...IDEA_CATEGORIES, ...list('idea_categories').map((c) => c.name)]);
  let extraTag: string | null = null;
  const created: string[] = [];
  const blocks: { text: string; category: string; tag: string | null }[] = [];
  let para: string[] = [];
  const flush = () => { if (para.length) blocks.push({ text: para.join('\n'), category, tag: extraTag }); para = []; };
  for (const raw of md.split(/\r?\n/)) {
    const line = raw.trimEnd();
    const h = line.match(/^#{1,6}\s+(.+)/);
    if (h) { flush(); const name = h[1].trim(); if (known.has(name)) { category = name; extraTag = null; } else { extraTag = name; } continue; }
    const li = line.match(/^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?(.*)$/);
    if (li) { flush(); para = [li[1]]; flush(); continue; }
    if (!line.trim()) { flush(); continue; }
    para.push(line.trim());
  }
  flush();
  tx(() => {
    for (const b of blocks) {
      const tags = [...b.text.matchAll(/(?:^|\s)#([^\s#]+)/g)].map((m) => m[1]);
      const text = b.text.replace(/(?:^|\s)#([^\s#]+)/g, '').trim();
      if (!text) continue;
      created.push(insert('ideas', { text, category: b.category, tags: [...new Set([...(b.tag ? [b.tag] : []), ...tags])] }).id);
    }
  });
  return { ideas: created.length };
}

export function projectMarkdown(id: string, lang: 'zh' | 'en' = 'zh') {
  // 导出稿跟随界面语言：标题、字段名和内置取值翻译，用户写的内容原样保留
  const L = (zh: string, vars: Record<string, string | number> = {}) => (lang === 'en' ? EN[zh] ?? zh : zh).replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]) : m));
  const p = get('projects', id);
  if (!p) throw Object.assign(new Error('项目不存在'), { status: 404 });
  const out: string[] = [`# ${p.title}`, '', L('类型：{type} · 阶段：{stage}', { type: L(p.type), stage: L(p.stage) }), ''];
  const ov = p.overview ?? {};
  const ovLines = OVERVIEW_FIELDS.filter(([k]) => (ov as Record<string, string>)[k]).map(([k, l]) => `- **${L(l)}**${L('：')}${(ov as Record<string, string>)[k]}`);
  if (ovLines.length) out.push('## ' + L('概览'), '', ...ovLines, '');
  if (p.story?.trim()) out.push('## ' + L('故事'), '', p.story.trim(), '');
  const outline = list('outline_nodes', { project_id: id }).sort((a, b) => a.sort - b.sort);
  if (outline.length) {
    out.push('## ' + L('大纲'), '');
    outline.forEach((o, i) => out.push(`${i + 1}. **${o.title || L('未命名')}**${o.location ? ` · ${o.location}` : ''}${o.duration ? ` · ${o.duration}s` : ''}`, ...[o.characters && `   - ${L('人物')}${L('：')}${o.characters}`, o.event && `   - ${L('事件')}${L('：')}${o.event}`, o.emotion && `   - ${L('情绪')}${L('：')}${o.emotion}`, o.function && `   - ${L('作用')}${L('：')}${o.function}`].filter(Boolean) as string[]));
    out.push('');
  }
  const els = list('script_elements', { project_id: id }).sort((a, b) => a.sort - b.sort);
  if (els.length) {
    out.push('## ' + L('剧本'), '');
    for (const e of els) {
      const label = L(SCRIPT_KINDS.find((k) => k[0] === e.kind)?.[1] ?? e.kind);
      if (e.kind === 'scene') out.push(`### ${e.text}`, '');
      else if (e.kind === 'character') out.push(`**${e.text}**`);
      else if (e.kind === 'dialogue') out.push(`> ${e.text}`, '');
      else out.push(`*[${label}]* ${e.text}`, '');
    }
  }
  const shots = list('shots', { project_id: id }).sort((a, b) => a.sort - b.sort);
  if (shots.length) {
    const total = shots.reduce((s, x) => s + (x.duration ?? 0), 0);
    out.push('## ' + L('分镜（共 {n} 镜，{total}s）', { n: shots.length, total }), '', '| # | ' + ['场景', '时长', '画面', '景别', '运镜', '台词', '声音', '音乐', 'AI 提示词'].map(x => L(x)).join(' | ') + ' |', '|---|---|---|---|---|---|---|---|---|---|');
    const c = (s: string) => (s ?? '').replace(/\|/g, '\\|').replace(/\n/g, '<br>');
    shots.forEach((s, i) => out.push(`| ${i + 1} | ${c(outline.find(o => o.id === s.outline_id)?.title ?? '')} | ${s.duration ?? ''} | ${c(s.visual)} | ${c(L(s.shot_size ?? ''))} | ${c(s.camera_move)} | ${c(s.dialogue)} | ${c(s.sound)} | ${c(s.music)} | ${c(s.ai_prompt)} |`));
    out.push('');
  }
  const bible = [...(p.series_id ? list('bible_entries', { owner_type: 'series', owner_id: p.series_id }) : []), ...list('bible_entries', { owner_type: 'project', owner_id: id })];
  if (bible.length) {
    out.push('## ' + L('设定'), '');
    for (const [k, l] of BIBLE_SECTIONS) {
      const es = bible.filter((b) => b.section === k);
      if (es.length) out.push(`### ${L(l)}`, '', ...es.map((b) => `- **${b.title}**${b.owner_type === 'series' ? L('（系列）') : ''}${L('：')}${b.body.replace(/\n/g, ' ')}`), '');
    }
  }
  return out.join('\n');
}
