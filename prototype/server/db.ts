import { validDirection } from '../shared/direction.ts';
import { DatabaseSync } from 'node:sqlite';
import { existsSync, mkdirSync, renameSync, rmSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { isEditTemplate } from '../shared/editing.ts';
import { TABLES, type TableName, type RowMap, type ColType } from '../shared/model.ts';

export const DATA_DIR = path.resolve(process.env.DATA_DIR ?? 'data');
export const FILES_DIR = path.join(DATA_DIR, 'files');
mkdirSync(FILES_DIR, { recursive: true });

// 早期版本的库文件名是 onset.db，首次启动时连同 WAL 一并改名。
const DB_FILE = path.join(DATA_DIR, 'musepot.db');
const OLD_DB = path.join(DATA_DIR, 'onset.db');
if (!existsSync(DB_FILE) && existsSync(OLD_DB)) {
  for (const suffix of ['', '-wal', '-shm']) if (existsSync(OLD_DB + suffix)) renameSync(OLD_DB + suffix, DB_FILE + suffix);
}
export const db = new DatabaseSync(DB_FILE);
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = OFF;');

const SQL_TYPE: Record<ColType, string> = { text: 'TEXT', int: 'INTEGER', real: 'REAL', json: 'TEXT', bool: 'INTEGER' };
for (const [name, cols] of Object.entries(TABLES)) {
  const defs = Object.entries(cols).map(([c, t]) => `"${c}" ${SQL_TYPE[t as ColType]}`);
  db.exec(`CREATE TABLE IF NOT EXISTS ${name} (id TEXT PRIMARY KEY, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL, deleted_at INTEGER, ${defs.join(', ')})`);
  // 补列：新版本加字段时旧库自动升级
  const have = new Set((db.prepare(`PRAGMA table_info(${name})`).all() as { name: string }[]).map((r) => r.name));
  for (const [c, t] of Object.entries(cols)) if (!have.has(c)) db.exec(`ALTER TABLE ${name} ADD COLUMN "${c}" ${SQL_TYPE[t as ColType]}`);
  for (const c of Object.keys(cols)) if (c.endsWith('_id')) db.exec(`CREATE INDEX IF NOT EXISTS ix_${name}_${c} ON ${name}("${c}")`);
}
db.exec('CREATE INDEX IF NOT EXISTS ix_files_sha256 ON files(sha256)');
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS ux_node_origin ON canvas_nodes(canvas_id, origin_key) WHERE origin_key IS NOT NULL AND deleted_at IS NULL');

const DEFAULTS: Partial<Record<TableName, Record<string, unknown>>> = {
  ideas: { text: '', category: '其他', status: '未整理', pinned: false, tags: [], images: [] },
  projects: { title: '未命名项目', type: '其他', stage: '概念', overview: {}, story: '' },
  outline_nodes: { title: '', location: '', characters: '', event: '', emotion: '', function: '', idea_ids: [], collapsed: false },
  script_elements: { kind: 'action', text: '' },
  shots: { visual: '', shot_size: '', camera_move: '', action: '', dialogue: '', sound: '', music: '', transition: '', ai_prompt: '', note: '', sound_asset_ids: [] },
  bible_entries: { title: '', body: '', images: [] },
  assets: { title: '', body: '', tags: [], files: [] },
  canvases: { title: '未命名画布' },
  canvas_nodes: { title: '', data: {}, w: 260, h: 180 },
  canvas_edges: { kind: 'ref', ord: 0 },
  gen_tasks: { status: 'queued', attempts: 0, result_node_ids: [] },
  conversations: { title: '新对话', mode: null },
  messages: { text: '', refs: [], status: 'pending', applied: {} },
};

export const isTable = (t: string): t is TableName => Object.hasOwn(TABLES, t);

function decode<T extends TableName>(table: T, row: Record<string, unknown> | undefined): RowMap[T] | undefined {
  if (!row) return undefined;
  const cols = TABLES[table] as Record<string, ColType>;
  const out: Record<string, unknown> = { ...row };
  for (const [c, t] of Object.entries(cols)) {
    if (t === 'json') out[c] = row[c] == null ? null : JSON.parse(row[c] as string);
    else if (t === 'bool') out[c] = !!row[c];
  }
  return out as unknown as RowMap[T];
}

function encode(table: TableName, patch: Record<string, unknown>) {
  const cols = TABLES[table] as Record<string, ColType>;
  const out: Record<string, string | number | null> = {};
  for (const [k, v] of Object.entries(patch)) {
    const t = cols[k];
    if (!t) continue; // 忽略未知字段
    if (v === undefined) continue;
    if (table==='projects' && k==='direction' && v!=null && !validDirection(v))
      throw Object.assign(Error('无效的题材或导演风格'),{status:400});
    if (t === 'json') out[k] = v == null ? null : JSON.stringify(v);
    else if (t === 'bool') out[k] = v ? 1 : 0;
    else out[k] = v as string | number | null;
  }
  return out;
}

export const newId = () => randomUUID().replace(/-/g, '').slice(0, 16);

export function list<T extends TableName>(table: T, where: Record<string, string | number | null> = {}, withDeleted = false): RowMap[T][] {
  const conds: string[] = withDeleted ? [] : ['deleted_at IS NULL'];
  const vals: (string | number)[] = [];
  for (const [k, v] of Object.entries(where)) {
    if (k !== 'id' && !(k in TABLES[table])) continue;
    if (v === null) conds.push(`"${k}" IS NULL`);
    else { conds.push(`"${k}" = ?`); vals.push(v); }
  }
  const sql = `SELECT * FROM ${table}${conds.length ? ' WHERE ' + conds.join(' AND ') : ''} ORDER BY created_at`;
  return (db.prepare(sql).all(...vals) as Record<string, unknown>[]).map((r) => decode(table, r)!);
}

export function get<T extends TableName>(table: T, id: string): RowMap[T] | undefined {
  return decode(table, db.prepare(`SELECT * FROM ${table} WHERE id = ?`).get(id) as Record<string, unknown> | undefined);
}

function checkCanvas(table: TableName, data: Record<string, unknown>, id?: string, source?: 'backup' | 'editing') {
  if (table !== 'canvas_nodes' && table !== 'canvas_edges') return;
  const conflict = (message: string) => Object.assign(new Error(message), { status: 409 });
  const current = id ? get(table, id) : undefined;
  const canvasId = 'canvas_id' in data ? data.canvas_id : current?.canvas_id;
  const canvas = typeof canvasId === 'string' && get('canvases', canvasId);
  if (!canvas || canvas.deleted_at || (current && current.canvas_id !== canvas.id)) throw conflict('画布已不可用');
  if (table === 'canvas_nodes') {
    const node=current&&'data' in current?current:undefined;
    const next=data.data as RowMap['canvas_nodes']['data']|undefined;
    if(!source){
      if(node?.type==='edit'||data.type==='edit'){
        if(node&&data.type!==undefined&&data.type!==node.type)throw conflict('剪辑节点不能转换类型');
        if(!node&&!next)throw conflict('剪辑节点不可用');
        if('data' in data){
          const {editDraft,...rest}=next??{};
          const {editDraft:prior,...locked}=node?.data??{};
          if(!editDraft||typeof editDraft.prompt!=='string'||typeof editDraft.duration!=='string'||
            typeof editDraft.optimize!=='boolean'||editDraft.template!==undefined&&!isEditTemplate(editDraft.template)||JSON.stringify(rest)!==JSON.stringify(locked)||
            node?.data.edit?.state==='running')throw conflict('剪辑记录只读');
        }
      }else if(next?.edit!==undefined||next?.editHistory!==undefined||
        (node?.data.edit&&('data' in data||'type' in data)))throw conflict('剪辑记录只读');
    }
    const mode = (data.data as {mode?:string})?.mode;
    if (source !== 'backup' && (data.type === 'whitebox' || mode?.startsWith('whitebox')))
      throw conflict('白模已暂停');
    return;
  }
  const edge = { ...current, ...data } as Record<string, unknown>;
  const from = typeof edge.from_id === 'string' && get('canvas_nodes', edge.from_id);
  const to = typeof edge.to_id === 'string' && get('canvas_nodes', edge.to_id);
  if (!from || !to || from.deleted_at || to.deleted_at || from.id === to.id ||
      from.canvas_id !== canvas.id || to.canvas_id !== canvas.id) throw conflict('连线端点不可用');
  if (source !== 'backup' && !id && (from.type === 'whitebox' || to.type === 'whitebox')) throw conflict('白模已暂停');
  if (list('canvas_edges', { from_id: from.id, to_id: to.id }).some(e => e.id !== id)) throw conflict('已连接');
}

export function insert<T extends TableName>(table: T, data: Partial<RowMap[T]> & Record<string, unknown>, source?: 'backup' | 'editing'): RowMap[T] {
  const now = Date.now();
  const id = (data.id as string) || newId();
  checkCanvas(table, data, undefined, source);
  const enc = encode(table, { ...DEFAULTS[table], ...data });
  const keys = Object.keys(enc);
  db.prepare(`INSERT INTO ${table} (id, created_at, updated_at${keys.map((k) => `, "${k}"`).join('')}) VALUES (?, ?, ?${keys.map(() => ', ?').join('')})`)
    .run(id, (data.created_at as number) ?? now, (data.updated_at as number) ?? now, ...keys.map((k) => enc[k]));
  return get(table, id)!;
}

export function update<T extends TableName>(table: T, id: string, patch: Record<string, unknown>, source?: 'editing'): RowMap[T] | undefined {
  checkCanvas(table, patch, id, source);
  const enc = encode(table, patch);
  if (table === 'outline_nodes') {
    const scene = get('outline_nodes', id);
    const fields = ['title', 'location', 'characters', 'event', 'emotion', 'function', 'duration'] as const;
    if (scene && fields.some(k => k in enc && enc[k] !== scene[k])) {
      // 每次改动使用不同标记，避免旧页面的确认清掉新提醒。
      db.prepare('UPDATE shots SET review_token = ?, updated_at = ? WHERE project_id = ? AND outline_id = ?')
        .run(newId(), Date.now(), scene.project_id, id);
    }
  }
  if (table === 'shots' && 'outline_id' in enc && get('shots', id)?.outline_id !== enc.outline_id) {
    enc.review_token = null;
  }
  const keys = Object.keys(enc);
  const sets = keys.map((k) => `"${k}" = ?`);
  const args: (string | number | null)[] = keys.map((k) => enc[k]);
  // Agent 用版本判断能否撤销。建图后同一毫秒内的手改也必须让版本向前走。
  if (!patch.__noTouch) {
    sets.push(table==='canvas_nodes'||table==='shots'?'updated_at = MAX(updated_at + 1, ?)':'updated_at = ?');
    args.push(Date.now());
  }
  if (sets.length) db.prepare(`UPDATE ${table} SET ${sets.join(', ')} WHERE id = ?`).run(...args, id);
  return get(table, id);
}

export function softDelete(table: TableName, id: string) {
  db.prepare(`UPDATE ${table} SET deleted_at = ? WHERE id = ?`).run(Date.now(), id);
}
export function restore(table: TableName, id: string) {
  checkCanvas(table, {}, id);
  db.prepare(`UPDATE ${table} SET deleted_at = NULL WHERE id = ?`).run(id);
  return get(table, id);
}

// saveFile only registers new, exclusively created paths. Nested savepoints inherit them.
let pendingFiles:string[]|undefined;
export function trackNewFile(file:string){ pendingFiles?.push(file); }

export function tx<R>(fn: () => R): R {
  // 一次画布操作可包含多个已有的回收、恢复事务。SQLite 总是匹配最近的同名保存点。
  db.exec('SAVEPOINT musepot_tx');
  const parent=pendingFiles;
  const files:string[]=[];
  pendingFiles=files;
  try {
    const result = fn();
    db.exec('RELEASE musepot_tx');
    if(parent)for(const path of files)parent.push(path);
    return result;
  } catch (e) {
    db.exec('ROLLBACK TO musepot_tx; RELEASE musepot_tx');
    for(const file of files)rmSync(file,{force:true});
    throw e;
  } finally {pendingFiles=parent;}
}
