import { t, tParts } from './i18n';
import { useEffect, useRef, useState } from 'react';
import { flushAll } from './drafts';
import { api, invalidate, q, useQuery } from './api';
import { Icon, Sheet } from './ui';
import { nav } from './router';
import { toast } from './ui-store';
import type { Idea, Project, ProjectIdea, Canvas, OutlineNode } from '../shared/model';

type Kind = 'project' | 'idea' | 'canvas' | 'board';
let open: ((k: Kind, title: string, resolve: (id: string | null) => void, filterIds?: string[]) => void) | null = null;
export const pickProject = (title = '选择项目') => new Promise<string | null>((r) => open?.('project', title, r));
export const pickIdea = (title = '选择灵感', filterIds: string[] = []) => new Promise<string | null>((r) => open?.('idea', title, r, filterIds));

export function PickerHost() {
  const [st, setSt] = useState<{ kind: Kind; title: string; resolve: (id: string | null) => void; filterIds: string[] } | null>(null);
  const [s, setS] = useState('');
  const inp = useRef<HTMLInputElement>(null);
  open = (kind, title, resolve, filterIds = []) => { setS(''); setSt({ kind, title, resolve, filterIds }); };
  const { data: projects } = useQuery<Project[]>(st && st.kind !== 'idea' && st.kind!=='board' ? q('projects') : null);
  const { data: boards } = useQuery<Canvas[]>(st?.kind==='board'?q('canvases',{project_id:st.filterIds[0]}):null);
  const { data: ideas } = useQuery<Idea[]>(st?.kind === 'idea' ? q('ideas') : null);
  useEffect(() => { if (st) setTimeout(() => inp.current?.focus(), 50); }, [st]);
  if (!st) return null;
  const done = (id: string | null) => { st.resolve(id); setSt(null); };
  const needle = s.trim().toLowerCase();
  const items = st.kind==='board'?(boards??[]).filter(b=>b.title.toLowerCase().includes(needle))
    .map(b=>({id:b.id,title:b.title,sub:b.id===localStorage.getItem('board:'+b.project_id)?t('上次使用'):''})):st.kind !== 'idea'
    ? (projects ?? []).filter((p) => (st.kind === 'canvas' ? st.filterIds.includes(p.id) : p.stage !== '归档') && p.title.toLowerCase().includes(needle)).sort((a, b) => (b.last_opened_at ?? b.updated_at) - (a.last_opened_at ?? a.updated_at)).map((p) => ({ id: p.id, title: p.title, sub: `${t(p.type)} · ${t(p.stage)}` }))
    : (ideas ?? []).filter((i) => !st.filterIds.includes(i.id) && i.status !== '已归档' && i.text.toLowerCase().includes(needle)).sort((a, b) => b.updated_at - a.updated_at).map((i) => ({ id: i.id, title: i.title || i.text.slice(0, 60), sub: t(i.category) }));
  return (
    <Sheet open onClose={() => done(null)}>
      <div className="between" style={{ marginBottom: 10 }}><span className="h2">{t(st.title)}</span><button className="icon-btn" onClick={() => done(null)} aria-label={t('关闭')}><Icon name="close" /></button></div>
      <input ref={inp} className="input" placeholder={t('搜索')} value={s} onChange={(e) => setS(e.target.value)} />
      <div className="list" style={{ marginTop: 8, maxHeight: '50vh', overflowY: 'auto' }}>
        {st.kind === 'canvas' && <button className="list-item" onClick={() => done('')}>{t('公共灵感画布')}</button>}
        {items.slice(0, 80).map((it) => (
          <button key={it.id} className="list-item" style={{ textAlign: 'left', width: '100%' }} onClick={() => done(it.id)}>
            <div className="grow"><div className="ellipsis">{tParts(it.title)}</div><div className="muted">{it.sub}</div></div>
          </button>
        ))}
        {!items.length && <div className="empty">{t(st.kind === 'idea' ? '没有匹配的灵感' : '没有匹配的项目')}</div>}
      </div>
    </Sheet>
  );
}

/** 一键上画布：建好节点后跳到画布并框选 */
export async function toCanvas(body: { source: string; id?: string; ids?: string[]; project_id?: string | null; outline_id?: string }) {
  try {
    if (!await flushAll()) return;
    if (body.source === 'idea' && body.id && !body.project_id) {
      const refs = await api<ProjectIdea[]>(q('project_ideas', { idea_id: body.id }));
      const ids = [...new Set(refs.map(r => r.project_id))];
      if (ids.length > 1) {
        const chosen = await new Promise<string | null>(resolve => open?.('canvas', '选择项目', resolve, ids));
        if (chosen === null) return;
        body.project_id = chosen || null;
      } else body.project_id = ids[0] ?? null;
    }
    const back=location.hash.slice(1)||'/';
    const project=body.source==='project'?body.id:body.source==='outline'&&body.id?
      (await api<OutlineNode>('/api/t/outline_nodes/'+body.id)).project_id:body.project_id;
    let canvas_id:string|undefined;
    if(project) {
      const boards=await api<Canvas[]>(q('canvases',{project_id:project}));
      if(boards.length>1) {
        const chosen=await new Promise<string|null>(resolve=>open?.('board','选择画布',resolve,[project]));
        if(!chosen)return;
        canvas_id=chosen;
      } else canvas_id=boards[0]?.id;
    }
    const r = await api<{ canvas_id: string; node_ids: string[] }>('/api/canvas/send', { body:{...body,canvas_id} });
    if(project)localStorage.setItem('board:'+project,r.canvas_id);
    invalidate('/api/canvas/', '/api/t/canvases', '/api/t/canvas_nodes', '/api/t/canvas_edges');
    nav(`/canvas/${r.canvas_id}?focus=${r.node_ids.join(',')}&back=${encodeURIComponent(back)}`);
  } catch (e) { toast((e as Error).message, 'err'); }
}
