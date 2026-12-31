import { resolveDirection } from '../shared/direction.ts';
import { directionIndex, operationalQuery } from '../shared/agentDirection.ts';
import { z } from 'zod';
import { fileAvailable } from './inputs.ts';
import { historyText, searchHistory } from './chatMemory.ts';
import { db, get, list } from './db.ts';
import { agentIndex, fingerprint, knowledge, planSchema, plansFor, routeAgent } from './agentKnowledge.ts';
import type { ChatMessage, ChatMode, ChatRef } from '../shared/model.ts';
import type { Context, LocationInfo } from '../shared/workspaceAgent.ts';

export function stale():never {
  throw Object.assign(Error('内容已变化，请重新询问 Muse'),{status:409});
}
export function live<T extends {deleted_at:number|null}>(row:T|undefined):T {
  if(!row||row.deleted_at!=null)stale();
  return row;
}

// 只读版本列。打开项目或移动视口不应使计划失效。
export function version(projectId?:string,canvasId?:string){
  const project=projectId?live(get('projects',projectId)):undefined;
  const canvas=canvasId?live(get('canvases',canvasId)):undefined;
  if(canvas&&(canvas.project_id??undefined)!==projectId)stale();
  const revisions=(table:string,key:string,value:string)=>db.prepare(
    'SELECT id,updated_at FROM '+table+' WHERE '+key+'=? AND deleted_at IS NULL ORDER BY id').all(value);
  return fingerprint([projectId,project?.title,project?.updated_at,project?.direction,canvasId,canvas?.title,
    projectId&&['shots','script_elements','outline_nodes'].map(t=>revisions(t,'project_id',projectId)),
    canvasId&&['canvas_nodes','canvas_edges','takes','gen_tasks'].map(t=>revisions(t,'canvas_id',canvasId))]);
}

export function snapshotContext(loc:LocationInfo,refs:ChatRef[]):Context {
  const {canvasId,rowId,page,sceneId,assetId}=loc;
  if((page==='canvas')!==!!canvasId)stale();
  const canvas=canvasId?live(get('canvases',canvasId)):undefined;
  const projectId=canvas?.project_id??loc.projectId;
  if(loc.projectId&&loc.projectId!==projectId)stale();
  const project=projectId?live(get('projects',projectId)):undefined;
  const selected=refs.filter(r=>r.kind==='node'&&canvasId&&r.canvas_id===canvasId).map(r=>r.id);
  if(sceneId&&live(get('outline_nodes',sceneId)).project_id!==projectId)stale();
  let row:string|undefined;
  if(rowId){
    if(page==='shots'){
      const shot=live(get('shots',rowId));
      if(shot.project_id!==projectId)stale();
      row=shot.visual;
    }else if(page==='outline'||page==='script'){
      const entry=live(page==='script'?get('script_elements',rowId):get('outline_nodes',rowId));
      if(entry.project_id!==projectId)stale();
      row='text' in entry?entry.text:entry.title;
    }else stale();
  }
  if(assetId)row=live(get('assets',assetId)).title;
  const edges=canvasId&&selected.length?list('canvas_edges',{canvas_id:canvasId})
    .filter(e=>selected.includes(e.from_id)||selected.includes(e.to_id)).slice(0,12)
    .map(e=>({from:e.from_id,to:e.to_id,order:e.ord})):undefined;
  const tasks=(canvasId?list('takes',{canvas_id:canvasId,status:'running'}):
    page==='shots'&&rowId?list('takes',{shot_id:rowId,status:'running'}):[])
    .slice(-5).map(t=>({id:t.id,stage:t.stage??t.status}));
  return {...loc,edges,tasks,projectId,...(project?.direction&&{direction:project.direction}),canvas:canvas?.title,project:project?.title,selected,row:row?.slice(0,240),
    at:Date.now(),version:version(projectId,canvasId)};
}

const Read = z.strictObject({
  kind:z.enum(['history','historyText','index','knowledge','direction','schema','detail','project','shots','writing','nodes','edges','tasks','assets']),
  id:z.string().max(128).optional(), offset:z.number().int().min(0).default(0)
});
export type ReadAgent=(request:z.input<typeof Read>)=>unknown;
export function queryFor(task:ChatMessage,c:Context,refs:ChatRef[]):ReadAgent {
  const loaded=new Map<string,ReturnType<typeof knowledge>>();
  return request=>{
    const current=live(get('messages',task.id));
    if(current.task_id!==task.task_id||current.status!=='running')stale();
    const {kind,id,offset}=Read.parse(request);
    if(kind==='history'||kind==='historyText'){
      live(get('conversations',current.conversation_id));
      if(!id?.trim()||version(c.projectId,c.canvasId)!==c.version)stale();
      if(kind==='historyText')return historyText(current.conversation_id,c,id,offset)??stale();
      return searchHistory(current.conversation_id,c,id.trim(),offset);
    }
    if(kind==='index')return agentIndex.map(({id,label})=>({id,label}));
    if(kind==='direction'){
      const entries=directionIndex(id);
      return {total:entries.length,items:entries.slice(offset,offset+12)};
    }
    if(kind==='schema'&&id)return planSchema(c,id);
    if(kind==='knowledge'&&id){
      if(!loaded.has(id))loaded.set(id,knowledge(id));
      return loaded.get(id);
    }
    const {projectId,canvasId}=c;
    if(version(projectId,canvasId)!==c.version)stale();
    const page=<T extends {id:string}>(rows:T[])=>{
      const filtered=id?rows.filter(r=>r.id===id):rows;
      return {total:filtered.length,items:filtered.slice(offset,offset+12)};
    };
    const ids=new Set(refs.filter(r=>r.kind==='resource').map(r=>r.id));
    if(c.assetId)ids.add(c.assetId);
    if(kind==='detail'&&id){
      const chunk=(body:string)=>({id,length:body.length,excerpt:body.slice(offset,offset+1600)});
      if(ids.has(id))return chunk(live(get('assets',id)).body??'');
      if(canvasId){
        const n=get('canvas_nodes',id);
        if(n&&!n.deleted_at&&n.canvas_id===canvasId&&n.type!=='whitebox')
          return chunk(n.data.text??n.data.prompt??n.data.editDraft?.prompt??'');
      }
      if(projectId){
        const shot=get('shots',id);
        if(shot&&!shot.deleted_at&&shot.project_id===projectId)return chunk(shot.visual);
        const line=get('script_elements',id);
        if(line&&!line.deleted_at&&line.project_id===projectId)return chunk(line.text);
        const scene=get('outline_nodes',id);
        if(scene&&!scene.deleted_at&&scene.project_id===projectId)return chunk(scene.event);
      }
      stale();
    }
    if(kind==='assets'){
      return page([...ids].map(key=>{
        const a=live(get('assets',key));
        const files=a.files.flatMap(fid=>{
          const f=get('files',fid);
          if(!f||f.deleted_at||!fileAvailable(f.id))return [];
          const media=f.mime.startsWith('video/')?'video':f.mime.startsWith('image/')?'image':f.mime.startsWith('audio/')?'audio':'file';
          return [{id:f.id,name:f.name,mime:f.mime,media}];
        });
        return {id:key,title:a.title,kind:a.kind,body:a.body?.slice(0,320),...(files.length?{files}:{})};
      }));
    }
    if(projectId){
      const p=live(get('projects',projectId));
      if(kind==='project')return {title:p.title,stage:p.stage,logline:p.overview?.logline?.slice(0,240),
        shots:list('shots',{project_id:projectId}).length,canvases:list('canvases',{project_id:projectId}).length};
      if(kind==='shots')return page(list('shots',{project_id:projectId}).sort((a,b)=>a.sort-b.sort).map(s=>{
        const take=s.chosen?get('takes',s.chosen):null;
        return {id:s.id,visual:s.visual.slice(0,320),scene:s.outline_id,sort:s.sort,
          chosenVideo:!!(take&&!take.deleted_at&&take.shot_id===s.id&&take.status==='done'&&take.spec?.video&&fileAvailable(take.file))};
      }));
      if(kind==='writing'){
        if(c.page==='story')return {length:p.story.length,excerpt:p.story.slice(offset,offset+1600)};
        if(c.page==='outline')return page(list('outline_nodes',{project_id:projectId}).map(s=>({id:s.id,title:s.title,event:s.event.slice(0,320)})));
        return page(list('script_elements',{project_id:projectId}).sort((a,b)=>a.sort-b.sort)
          .map(s=>({id:s.id,scene:s.outline_id,text:s.text.slice(0,320)})));
      }
    }
    if(canvasId){
      const scope={canvas_id:canvasId};
      if(kind==='nodes')return page(list('canvas_nodes',scope).filter(n=>n.type!=='whitebox').map(n=>{
        const hasTake=list('takes',{node_id:n.id,status:'done'}).some(t=>!!t.file);
        const empty=['image','video'].includes(n.type)?!n.data.file&&!n.data.sourceTaskId&&!hasTake:undefined;
        return {id:n.id,type:n.type,title:n.title,...(empty!==undefined?{empty}:{}),
          text:(n.data.text??n.data.prompt??n.data.editDraft?.prompt)?.slice(0,320)};
      }));
      if(kind==='edges')return page(list('canvas_edges',scope).map(({id,from_id,to_id,ord})=>({id,from_id,to_id,ord})));
    }
    if(kind==='tasks'&&(canvasId||projectId)){
      const rows=canvasId?list('takes',{canvas_id:canvasId}):list('shots',{project_id:projectId!}).flatMap(s=>list('takes',{shot_id:s.id}));
      const tasks=rows.map(({id,status,stage,node_id,shot_id})=>({id,status,stage,node_id,shot_id}));
      const edits=canvasId?list('canvas_nodes',{canvas_id:canvasId}).flatMap(n=>n.data.edit?[{id:n.data.edit.id,status:n.data.edit.state,stage:n.data.edit.stage,node_id:n.id,shot_id:null}]:[]):[];
      return page([...tasks.reverse(),...edits]);
    }
    stale();
  };
}

export function instruction(c:Context,text:string,mode:ChatMode,fast:boolean){
  const {quick,...rules}=routeAgent(c,text,mode);
  const inline=quick&&fast;
  const read=['history','historyText','index','knowledge','direction','schema','assets','detail'];
  if(c.projectId)read.push('project','shots','writing','tasks');
  if(c.canvasId)read.push('nodes','edges','tasks');
  const utility=quick||operationalQuery(text);
  const shot=mode!=='chat'||/分镜|镜头|建图|拍摄|画面|剪辑|视频|海报|提示词|运镜|shot|prompt|storyboard|video|create cards|film/i.test(text);
  const creative=shot||/创作|写|剧本|故事|构思|润色|对白|大纲|续编|write|script|story|outline|dialogue|polish/i.test(text);
  // 关键词只用于侧栏建议。跳过时不能从正文、历史或选中行再次推断并启用。
  const filmDirection=!utility&&(creative||c.useDirection)&&resolveDirection(c.useDirection??c.direction,'',c.lang,shot?'shots':'script');
  return {...rules,...(filmDirection&&{filmDirection}),path:inline?'answer':'delegate',read:inline?[]:[...new Set(read)],plans:inline?[]:plansFor(c)};
}
