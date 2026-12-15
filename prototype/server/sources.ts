import { currentReferences } from './associations.ts';
import { shotPrompt, shotSeconds, shotSpec } from '../shared/studio.ts';
import { isDeepStrictEqual } from 'node:util';
import type { CanvasNode, Idea, OutlineNode, Project, Shot, SourceFields } from '../shared/model.ts';
import { get, list, tx, update } from './db.ts';

export const short = (s: string, n = 14) => s.replace(/\s+/g, ' ').trim().slice(0, n) || '未命名';

export function ideaFields(i: Idea, gen: boolean): SourceFields {
  return gen ? { title: '生成 · ' + short(i.text, 10), prompt: i.text } : { title: i.title || short(i.text), text: i.text };
}
export function outlineFields(o: OutlineNode, gen: boolean): SourceFields {
  const text = [o.title, o.location && '地点：' + o.location, o.characters && '人物：' + o.characters, o.event, o.emotion && '情绪：' + o.emotion].filter(Boolean).join('\n');
  return gen ? { title: '生成 · ' + short(o.title || o.event, 10), prompt: text, duration: o.duration } : { title: o.title || '大纲节点', text };
}
export function projectFields(p: Project): SourceFields {
  const ov = p.overview ?? {};
  return { title: p.title + ' · 概览', text: [ov.logline, ov.core, ov.visual && '视觉：' + ov.visual, ov.sound && '声音：' + ov.sound].filter(Boolean).join('\n') || p.title };
}
export function shotFields(s: Shot, number: number): SourceFields {
  const prompt = shotPrompt(s);
  const duration=shotSeconds(s);
  return { title: '镜 ' + String(number).padStart(2,'0') + (s.visual ? ' · ' + short(s.visual, 10) : ''), prompt, duration };
}

export function canvasSources(canvasId: string) {
  const project = get('canvases', canvasId)?.project_id;
  const sources: Record<string, SourceFields | null> = {};
  const shots = project ? list('shots', { project_id: project }).sort((a, b) => a.sort - b.sort) : [];
  const takes=project?list('takes'):[];
  const byId = new Map(shots.map((s, i) => [s.id, i]));
  for (const n of list('canvas_nodes', { canvas_id: canvasId })) {
    if (!n.origin_key || n.origin_key.includes(':img:')) continue;
    const [kind, id, part] = n.origin_key.split(':');
    if (kind === 'shot') {
      const index=byId.get(id);
      if(index===undefined){sources[n.id]=null;continue;}
      const shot=shots[index];
      const {mode,aspect,video,refs}=shotSpec(shot,shots,takes,get('outline_nodes',shot.outline_id??''),get('projects',shot.project_id));
      // A cold cache must not silently replace the last confirmed Muse selection with local guesses.
      const prior=n.source_snapshot?.plan;
      const preserved=mode==='智能'&&prior?.mode===mode?prior.refs:refs;
      sources[n.id]={...shotFields(shot,index+1),plan:{mode,aspect,video,refs:currentReferences(shot)??preserved}};
    }
    if (kind === 'idea') {
      const idea = get('ideas', id);
      sources[n.id] = idea && !idea.deleted_at ? ideaFields(idea, part === 'gen') : null;
    }
    if (kind === 'outline') {
      const o = get('outline_nodes', id);
      sources[n.id] = o && !o.deleted_at && o.project_id === project ? outlineFields(o, part === 'gen') : null;
    }
    if (kind === 'project') {
      const p = get('projects', id);
      sources[n.id] = p && !p.deleted_at && id === project ? projectFields(p) : null;
    }
  }
  return sources;
}

type Key = keyof SourceFields;
export function refreshNode(n: CanvasNode, source: SourceFields, selected?: Key[]) {
  const data = { ...n.data };
  const snapshot = { ...n.source_snapshot };
  let title = n.title;
  for (const key of Object.keys(source) as Key[]) {
    if(key==='plan'){
      // 已进入画布的方案只在明确选择时替换，手动线不随分镜重置。
      if(selected && source.plan){
        if(selected.includes(key)){
          const {video,aspect,mode,refs}=source.plan;
          data.mode=video?'t2v':'t2i';
          data.params={...data.params,aspect};
          delete data.skipReferences;
          data.shotMode=mode;
          data.refs=refs;
        }
        snapshot.plan=source.plan;
      }
      continue;
    }
    const current = key === 'title' ? title : key === 'duration' ? data.params?.duration ?? null : data[key];
    // 重发只跟随未手改的字段。对比面板提交时，未选字段保留画布值并记为已核对。
    const adopt = selected ? selected.includes(key) : key in snapshot && current === snapshot[key];
    if (adopt) {
      if (key === 'title') title = source.title;
      else if (key === 'duration') {
        if(current!==source.duration)delete data.autoLongVideo;
        data.params = { ...data.params, duration: source.duration ?? undefined };
      }
      else data[key] = source[key];
    }
    if (selected || adopt || current === source[key]) Object.assign(snapshot, { [key]: source[key] });
  }
  if (isDeepStrictEqual(snapshot, n.source_snapshot) && title === n.title && isDeepStrictEqual(data, n.data)) return n;
  return update('canvas_nodes', n.id, { title, data, source_snapshot: snapshot })!;
}

export function syncNode(id: string, input: { source: SourceFields; title: string; data: CanvasNode['data']; snapshot: Partial<SourceFields> | null; selected: Key[] }) {
  return tx(() => {
    const n = get('canvas_nodes', id);
    if (!n || n.deleted_at) throw Object.assign(new Error('节点已删除'), { status: 404 });
    const source = canvasSources(n.canvas_id)[id];
    if (!source || !isDeepStrictEqual(JSON.parse(JSON.stringify(source)), input.source) || n.title !== input.title ||
        !isDeepStrictEqual(n.data, input.data) || !isDeepStrictEqual(n.source_snapshot, input.snapshot)) {
      throw Object.assign(new Error('源稿或节点已变化，请重新对比'), { status: 409 });
    }
    if (!Array.isArray(input.selected)) throw Object.assign(new Error('请选择要更新的字段'), { status: 400 });
    return refreshNode(n, source, input.selected);
  });
}
