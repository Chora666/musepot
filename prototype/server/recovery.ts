import { trackDisconnect, trackMentions } from './inputs.ts';
import type { TableName } from '../shared/model.ts';
import { db, get, insert, list, restore, softDelete, tx, update } from './db.ts';

export function checkScene(table: TableName, data: Record<string, unknown>, id?: string) {
  if (table==='messages' && 'memory' in data)
    throw Object.assign(new Error('会话摘要只读'),{status:409});
  if (table === 'shots' && ('canvas_group' in data || (id && 'project_id' in data && get('shots',id)?.project_id!==data.project_id)))
    throw Object.assign(new Error('请从画布管理分镜组'), {status:409});
  if (table !== 'shots' && table !== 'script_elements') return;
  if (!('outline_id' in data || 'project_id' in data)) return;
  const row = id ? get(table, id) : undefined;
  const sceneId = 'outline_id' in data ? data.outline_id : row?.outline_id;
  if (sceneId == null) return;
  const scene = typeof sceneId === 'string' && get('outline_nodes', sceneId);
  if (!scene || scene.deleted_at || scene.project_id !== (data.project_id ?? row?.project_id)) {
    throw Object.assign(new Error('请选择本项目中有效的场景'), { status: 400 });
  }
}

// 按字段比较编辑前的内容，打开项目产生的时间戳变更不应打断另一台设备的写作。
export function patchRow(table: TableName, id: string, patch: Record<string, unknown>) {
  return tx(() => {
    const current = get(table, id);
    if (!current || current.deleted_at) throw Object.assign(new Error('内容已删除，请先从回收站恢复'), { status: 404 });
    checkScene(table, patch, id);
    if(table==='canvas_edges'&&('to_id' in patch||'from_id' in patch))
      throw Object.assign(new Error('请使用改接连线'),{status:409});
    const base = patch.__base as Record<string, unknown> | undefined;
    delete patch.__base;
    for (const [k, old] of Object.entries(base ?? {})) {
      const now = current[k as keyof typeof current];
      if (JSON.stringify(now) !== JSON.stringify(old) && JSON.stringify(now) !== JSON.stringify(patch[k])) {
        throw Object.assign(new Error('其他设备已修改此内容'), { status: 409 });
      }
    }
    if (table === 'projects' && 'story' in current && typeof patch.story === 'string' && current.story !== patch.story) {
      insert('story_versions', { project_id: id, story: current.story });
      db.prepare('DELETE FROM story_versions WHERE project_id = ? AND rowid NOT IN (SELECT rowid FROM story_versions WHERE project_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 30)').run(id, id);
    }
    const node=table==='canvas_nodes'?get('canvas_nodes',id):undefined;
    if(table==='canvas_edges'&&'kind' in patch&&patch.kind!=='ref')
      throw Object.assign(new Error('请使用普通参考'),{status:409});
    const edge=table==='canvas_edges'&&patch.kind?get('canvas_edges',id):undefined;
    const remap=edge?trackMentions(edge.to_id):node&&('type' in patch||
      ('data' in patch&&(patch.data as typeof node.data)?.file!==node.data.file))?trackMentions(id,true):undefined;
    const saved=update(table, id, patch);
    remap?.();
    return saved;
  });
}

const labels = {
  projects: '项目', ideas: '灵感', series: '系列', outline_nodes: '大纲', script_elements: '剧本',
  shots: '分镜', bible_entries: '设定', assets: '素材', canvases: '画布', canvas_nodes: '画布节点', conversations: '对话',
};
type Ref = { table: TableName; id: string };
db.exec('CREATE TABLE IF NOT EXISTS trash_groups (kind TEXT, id TEXT, children TEXT, PRIMARY KEY(kind,id))');

export function recycle(table: TableName, id: string) {
  return tx(() => {
    const root = get(table, id);
    if (!root || root.deleted_at) throw Object.assign(new Error('内容已删除'), { status: 404 });
    const cascade: Ref[] = [];
    function remove(item: Ref) {
      const { table: t, id: key } = item;
      // 整张画布回收时保留原稿。单卡回收时必须在来源消失前识别旧编号。
      const targets=t==='canvas_nodes'&&table==='canvas_nodes'?list('canvas_edges',{from_id:key}):
        t==='canvas_edges'&&table==='canvas_edges'?[get('canvas_edges',key)!]:[];
      const remaps=targets.map(e=>trackDisconnect(e));
      softDelete(t,key);
      for(const remap of remaps)remap?.();
      const children = (child: TableName, where: Record<string, string>) => {
        for (const r of list(child, where)) {
          const ref = { table: child, id: r.id };
          cascade.push(ref);
          remove(ref);
        }
      };
      if (t === 'projects') {
        for (const child of ['project_ideas', 'outline_nodes', 'script_elements', 'shots', 'story_versions', 'canvases'] as const) children(child, { project_id: key });
        children('bible_entries', { owner_type: 'project', owner_id: key });
        children('ideas', { scope_project_id: key });
      }
      if (t === 'series') children('bible_entries', { owner_type: 'series', owner_id: key });
      if (t === 'ideas') {
        children('project_ideas', { idea_id: key });
        children('idea_links', { a_id: key });
        children('idea_links', { b_id: key });
      }
      if (t === 'canvases') {
        children('canvas_edges', { canvas_id: key });
        children('canvas_nodes', { canvas_id: key });
      }
      if (t === 'conversations') children('messages', { conversation_id: key });
      if (t === 'canvas_nodes') {
        children('canvas_edges', { from_id: key });
        children('canvas_edges', { to_id: key });
        children('gen_tasks', { node_id: key });
      }
    }
    remove({ table, id });
    if (Object.hasOwn(labels, table)) db.prepare('INSERT INTO trash_groups VALUES (?,?,?)').run(table, id, JSON.stringify(cascade));
    return { ok: true, cascade };
  });
}

export function trash() {
  const hidden = new Set<string>();
  for (const row of db.prepare('SELECT children FROM trash_groups').all()) {
    for (const ref of JSON.parse(String(row.children)) as Ref[]) hidden.add(ref.table + ':' + ref.id);
  }
  return (Object.keys(labels) as (keyof typeof labels)[]).flatMap(table =>
    db.prepare(`SELECT * FROM ${table} WHERE deleted_at IS NOT NULL`).all()
      .filter(r => !hidden.has(table + ':' + r.id))
      .map(r => ({ table, id: r.id, label: labels[table], title: String(r.title || r.text || r.visual || r.body || r.dialogue || '未命名').slice(0, 60), deleted_at: Number(r.deleted_at) }))
  ).sort((a, b) => b.deleted_at - a.deleted_at);
}

export function recover(table: TableName, id: string) {
  return tx(() => {
    const group = db.prepare('SELECT children FROM trash_groups WHERE kind = ? AND id = ?').get(table, id);
    const children: Ref[] = group ? JSON.parse(String(group.children)) : [];
    const root = get(table, id);
    if (!root?.deleted_at) return root;
    if (('project_id' in root && root.project_id && get('projects', root.project_id)?.deleted_at)
      || ('canvas_id' in root && root.canvas_id && get('canvases', root.canvas_id)?.deleted_at)) {
      throw Object.assign(new Error('请先恢复所属项目或画布'), { status: 409 });
    }
    const refs = [{ table, id }, ...children];
    // 回收画布时先删线，恢复时先还原全部端点。
    for (const ref of refs.filter(r => r.table !== 'canvas_edges')) {
      if (ref.table === 'canvas_nodes') {
        const node = get('canvas_nodes', ref.id)!;
        if (node.origin_key && list('canvas_nodes', { canvas_id: node.canvas_id, origin_key: node.origin_key }).length) {
          update('canvas_nodes', ref.id, { origin_key: null });
        }
      }
      if(ref.table==='shots'){
        const s=get('shots',ref.id)!;
        const ids=s.canvas_group?.node_ids;
        if(ids&&list('shots',{project_id:s.project_id}).some(row=>row.canvas_group?.node_ids.some(key=>ids.includes(key))))
          update('shots',ref.id,{canvas_group:null});
      }
      restore(ref.table, ref.id);
    }
    for (const ref of refs.filter(r => r.table === 'canvas_edges')) {
      const edge = get('canvas_edges', ref.id);
      if (!edge?.deleted_at) continue;
      if (table !== 'canvas_edges') {
        const a = get('canvas_nodes', edge.from_id), b = get('canvas_nodes', edge.to_id);
        if (!a || !b || a.id === b.id || a.canvas_id !== edge.canvas_id || b.canvas_id !== edge.canvas_id) continue;
        // 两端分开回收时，连线随最后一个恢复的端点找回。
        const missing = a.deleted_at ? a : b.deleted_at ? b : undefined;
        if (missing) {
          db.prepare("UPDATE trash_groups SET children=json_insert(children,'$[#]',json(?)) WHERE kind='canvas_nodes' AND id=?")
            .run(JSON.stringify(ref), missing.id);
          continue;
        }
        if (list('canvas_edges', { from_id: a.id, to_id: b.id }).length) continue;
      }
      const remap=(table==='canvas_edges'||table==='canvas_nodes'&&edge.to_id!==id)
        ?trackDisconnect(edge,true):undefined;
      restore('canvas_edges',ref.id);
      remap?.();
    }
    db.prepare('DELETE FROM trash_groups WHERE kind = ? AND id = ?').run(table, id);
    return get(table, id);
  });
}
