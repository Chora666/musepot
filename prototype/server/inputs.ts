import { isDeepStrictEqual } from 'node:util';
import { get, insert, list, tx, update, newId, FILES_DIR } from './db.ts';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import type { Ref } from '../shared/studio.ts';
import type { CanvasNode, CanvasEdge } from '../shared/model.ts';
import { isMediaCard, canvasInputs, inputOrder, canvasMedia, remapMentions, connectionKind } from '../shared/canvasInputs.ts';

export function availableFile(id:string) {
  const file=get('files',id);
  return file&&!file.deleted_at&&existsSync(join(FILES_DIR,file.path))?file:undefined;
}

export function fileAvailable(id:string) {
  return !!availableFile(id);
}

export function checkFiles(refs:Ref[]) {
  for(const r of refs){
    if(!r.file)continue;
    const f=get('files',r.file);
    if(!f || f.deleted_at || !existsSync(join(FILES_DIR,f.path)) || !f.mime.startsWith((r.media??'image')+'/'))
      throw Object.assign(new Error('参考文件不可用，请替换或移除'),{status:409});
  }
}

// 白模暂停期间只过滤工作台视图，备份、回收和原始记录仍保留完整布局。
export function activeNodes(filter:Record<string,string|null>) {
  return list('canvas_nodes',filter).filter(n=>n.type!=='whitebox');
}

export function resolveInputs(node:CanvasNode) {
  const filter={canvas_id:node.canvas_id};
  const nodes=activeNodes(filter);
  const edges=list('canvas_edges',filter);
  const media=canvasMedia(nodes,edges,list('takes'),list('shots'),fileAvailable);
  return canvasInputs(node,edges,new Map(nodes.map(n=>[n.id,n])),media);
}

// 连线变化前按旧顺序识别手写标签，变化后按同一来源重新编号。
// 在同一事务中对照来源，包含空卡中继。每张卡只改一次，避免串换编号。
export function trackMentions(ids:string|string[],downstreamOnly=false) {
  const starts=typeof ids==='string'?[ids]:ids;
  const affected=new Set(starts);
  for(const id of affected){
    for(const edge of list('canvas_edges',{from_id:id}))affected.add(edge.to_id);
  }
  if(downstreamOnly)for(const id of starts)affected.delete(id);
  const changes=[...affected].flatMap(id=>{
    const node=get('canvas_nodes',id);
    if(!node||node.deleted_at||!node.data.prompt?.includes('@'))return [];
    return [{id,before:resolveInputs(node).refs,prompt:node.data.prompt}];
  });
  return ()=>{
    for(const {id,before,prompt} of changes){
      const current=get('canvas_nodes',id);
      if(!current||current.deleted_at||current.data.prompt!==prompt)continue;
      const next=remapMentions(prompt,before,resolveInputs(current).refs);
      if(next!==prompt)update('canvas_nodes',id,{data:{...current.data,prompt:next}});
    }
  };
}

export function connectInput(data:Pick<CanvasEdge,'canvas_id'|'from_id'|'to_id'|'kind'|'ord'>) {
  return tx(()=>{
    const target=get('canvas_nodes',data.to_id);
    const filter={canvas_id:data.canvas_id};
    const nodes=activeNodes(filter),edges=list('canvas_edges',filter);
    const media=canvasMedia(nodes,edges,list('takes'),list('shots'),fileAvailable);
    const kind=connectionKind(data.from_id,data.to_id,edges,new Map(nodes.map(n=>[n.id,n])),media);
    if(!kind||kind!==(data.kind??'ref'))conflict();
    const remap=trackMentions(data.to_id);
    const edge=insert('canvas_edges',{...data,reference:undefined});
    applyInput(edge,target);
    remap?.();
    return get('canvas_edges',edge.id);
  });
}

function applyInput(edge:CanvasEdge,target?:CanvasNode) {
  // 同文件的手动线只接管一个同角色的隐式用途，撤销断线时用途随边恢复。
  if(target?.data.refs?.length){
    const linked=resolveInputs(target).refs.find(r=>r.sourceId===edge.from_id);
    const ref=target.data.refs.find(r=>linked?.file&&r.file===linked.file&&(r.role??'ref')===edge.kind);
    if(ref){
      update('canvas_edges',edge.id,{reference:ref});
      update('canvas_nodes',target.id,{data:{...target.data,refs:target.data.refs.filter(r=>r!==ref)}});
    }
  }
}

// 只快照改接会改变的字段，撤销保留期间的移动、标题及其他参数。
function inputState(id:string) {
  const node=get('canvas_nodes',id);
  if(!node||node.deleted_at||node.type==='whitebox')conflict();
  const {prompt,refs,mode}=node.data;
  const edges=incoming(id).map(({id,from_id,kind,ord,reference})=>({id,from_id,kind,ord,reference}));
  return {id,prompt,refs,mode,edges};
}
type InputState=ReturnType<typeof inputState>;
const moves:{id:string;edge:CanvasEdge;before:InputState[];after:InputState[]}[]=[];

// 断线时收拢混排位置。撤销只还原未被继续编辑的输入，保留标题和其他设置。
const disconnected=new Map<string,{before:InputState;after:InputState}>();
export function trackDisconnect(edge:CanvasEdge,undo=false){
  const id=edge.to_id;
  const node=get('canvas_nodes',id);
  if(!node||node.deleted_at||!isMediaCard(node))return;
  const before=inputState(id);
  const saved=disconnected.get(edge.id);
  if(undo&&saved&&isDeepStrictEqual(before,saved.after)){
    return ()=>{
      update('canvas_nodes',id,{data:{...node.data,refs:saved.before.refs,prompt:saved.before.prompt}});
      disconnected.delete(edge.id);
    };
  }
  const remap=trackMentions(id);
  if(undo)return remap;
  disconnected.delete(edge.id);
  const order=inputOrder(before.edges,before.refs??[]).filter(key=>key!==edge.id);
  const refs=before.refs?.map((r,i)=>r.slot===undefined?r:{...r,slot:order.indexOf(i)});
  return ()=>{
    if(!isDeepStrictEqual(refs,before.refs))update('canvas_nodes',id,{data:{...node.data,refs}});
    remap?.();
    const after=inputState(id);
    // 回收来源卡时，关联边会在卡片之后级联回收。
    after.edges=after.edges.filter(e=>e.id!==edge.id);
    if(before.prompt!==after.prompt||!isDeepStrictEqual(before.refs,after.refs)){
      disconnected.set(edge.id,{before,after});
      if(disconnected.size>30)disconnected.delete(disconnected.keys().next().value!);
    }
  };
}

export function retarget(id:string, change:{before:string;to:string;version:number;undoId?:string}) {
  return tx(()=>{
    const edge=get('canvas_edges',id);
    if(!edge||edge.deleted_at)conflict();
    const nodes=activeNodes({canvas_id:edge.canvas_id});
    const byId=new Map(nodes.map(n=>[n.id,n]));
    if(!byId.has(edge.from_id))conflict();
    if(change.undoId!==undefined){
      const move=moves.find(m=>m.id===change.undoId&&m.edge.id===id);
      if(!move||move.after.some(s=>!isDeepStrictEqual(s,inputState(s.id))))conflict();
      const {to_id,kind,ord,reference}=move.edge;
      update('canvas_edges',id,{to_id,kind,ord,reference:reference??null});
      for(const {id,prompt,refs} of move.before){
        const node=get('canvas_nodes',id)!;
        if(prompt!==node.data.prompt||!isDeepStrictEqual(refs,node.data.refs))
          update('canvas_nodes',id,{data:{...node.data,prompt,refs}});
      }
      moves.splice(moves.indexOf(move),1);
      return {ok:true};
    }
    const target=byId.get(change.to);
    if(!target||change.before!==edge.to_id||change.version!==edge.updated_at)conflict();
    const edges=list('canvas_edges',{canvas_id:edge.canvas_id}).filter(e=>byId.has(e.from_id)&&byId.has(e.to_id));
    const media=canvasMedia(nodes,edges,list('takes'),list('shots'),fileAvailable);
    const kind=connectionKind(edge.from_id,target.id,edges,byId,media);
    if(!kind)conflict();
    const ids=[edge.to_id,target.id],before=ids.map(inputState);
    const remap=trackMentions(ids);
    const ord=Math.max(-1,...before[1].edges.map(e=>e.ord))+1;
    const moved=update('canvas_edges',id,{to_id:target.id,kind,ord,reference:null})!;
    applyInput(moved,target);
    remap();
    const undoId=newId();
    moves.push({id:undoId,edge,before,after:ids.map(inputState)});
    if(moves.length>30)moves.shift();
    return {undoId};
  });
}

function conflict(): never {
  throw Object.assign(new Error('参考已变化，请重新选择'), {status:409});
}

function incoming(id:string) {
  return list('canvas_edges',{to_id:id}).filter(e=>get('canvas_nodes',e.from_id)?.type!=='whitebox').sort((a,b)=>a.ord-b.ord);
}

export function reorderInputs(id:string, {before,after,refs,slots}:{before:string[];after:string[];refs?:Ref[];slots?:number[]}) {
  return tx(()=>{
    const ids=incoming(id).map(edge=>edge.id);
    if(!isDeepStrictEqual(ids,before) || !Array.isArray(after) ||
       !isDeepStrictEqual([...ids].sort(),[...after].sort())) conflict();
    const remap=trackMentions(id);
    if(slots!==undefined){
      const node=get('canvas_nodes',id);
      if(!node||node.deleted_at||!Array.isArray(refs)||!isDeepStrictEqual(refs,node.data.refs??[])||
         !Array.isArray(slots)||slots.length!==refs.length||new Set(slots).size!==slots.length||
         slots.some(n=>!Number.isInteger(n)||n<0||n>=ids.length+refs.length))conflict();
      if(refs.length){
        const ordered=refs.map((ref,i)=>({...ref,slot:slots[i]})).sort((a,b)=>a.slot-b.slot);
        update('canvas_nodes',id,{data:{...node.data,refs:ordered}});
      }
    }
    after.forEach((key,ord)=>update('canvas_edges',key,{ord}));
    remap?.();
    return {ok:true};
  });
}

// 在同一个事务里把隐式参考换成显式连线。断开后不补回。
export function expandInput(id:string,{index,ref}:{index:number;ref:Ref}) {
  return tx(()=>{
    const target=get('canvas_nodes',id);
    const item=target?.data.refs?.[index];
    if(!target || target.deleted_at || !item || item.missing || !isDeepStrictEqual(ref,item)) conflict();
    const canvas_id=target.canvas_id;
    const file=item.file?get('files',item.file):undefined;
    if(item.file && (!file || file.deleted_at)) conflict();
    const edges=incoming(id);
    const nodes=list('canvas_nodes',{canvas_id}).sort((a,b)=>a.y-b.y);
    const combined=resolveInputs(target).refs;
    const positions=combined.flatMap((r,i)=>r.sourceId?[]:[i]);
    const order=positions[index]??combined.length;
    const before=combined.slice(0,order).filter(r=>r.sourceId).length;
    const x=target.x-360;
    let y=target.y;
    for(const n of nodes){
      if(n.x<x+306 && n.x+n.w>x-26 && n.y<y+254 && n.y+n.h>y-24) y=n.y+n.h+28;
    }
    const type=file?(file.mime.startsWith('video/')?'video':'image'):'text';
    const source=insert('canvas_nodes',{canvas_id,type,x,y,w:280,h:230,title:item.name+' · '+item.use,
      data:{file:item.file,mime:file?.mime,text:item.text,reference:item}});
    edges.forEach((e,i)=>update('canvas_edges',e.id,{ord:i<before?i:i+1}));
    insert('canvas_edges',{canvas_id,from_id:source.id,to_id:id,kind:'ref',ord:before});
    const refs=target.data.refs!.flatMap((r,i)=>i===index?[]:[{...r,slot:positions[i]}]);
    update('canvas_nodes',id,{data:{...target.data,refs}});
    return {source:source.id};
  });
}
