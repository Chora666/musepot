import type { CanvasNode, CanvasEdge, Shot, Take } from './model.ts';
import type { Ref, Spec } from './studio.ts';
import { GEN_MODES } from './labels.ts';

// 剪辑逐条保留显式连线，缺失或重复的素材也必须能在输入栏移除。
export function editInputs(id:string,edges:CanvasEdge[],byId:Map<string,CanvasNode>,media:MediaIndex,hash?:(file:string)=>string|undefined){
  const seen=new Set<string>();
  const incoming=edges.filter(e=>e.to_id===id&&byId.has(e.from_id)).sort((a,b)=>a.ord-b.ord);
  const sources:{node:string;file:string}[]=[],notes:{node:string;text:string}[]=[];
  const refs:Ref[]=incoming.map(e=>{
    const n=byId.get(e.from_id)!;
    const base={name:n.title,sourceId:n.id};
    if(n.type==='text'&&!n.data.edit){
      const text=n.data.text??'';
      if(text.trim())notes.push({node:n.id,text});
      return {...base,text,use:'文字参考'};
    }
    const m=media.available.get(n.id);
    const missing=!m||m.missing;
    if(m&&!missing){
      const key=hash?.(m.file)??m.fileHash??m.file;
      if(!seen.has(key))sources.push({node:n.id,file:m.file});
      seen.add(key);
    }
    const type=m?.type??(n.type==='image'?'image':'video');
    return {...base,file:m?.file,poster:m?.poster,media:type,use:type==='image'?'图片参考':'视频参考',missing};
  });
  return {incoming,refs,sources,notes,invalid:refs.some(r=>r.missing)};
}

export type Media = {
  type:'image'|'video'; file:string; fileHash?:string; poster?:string; take?:string;
  seconds?:number; aspect?:string; frame?:number; missing?:boolean;
};

// 旧画布的 generate 仍可读取，新建卡只用图片或视频。
export function isMediaCard(n:CanvasNode) {
  return ['image','video','generate'].includes(n.type);
}

// 优先传本卡最新成功结果，再取上传原件、分镜采用版或同类型连线。
export function canvasMedia(nodes:CanvasNode[],edges:CanvasEdge[],takes:Take[],shots:Shot[],fileAvailable?:(id:string)=>boolean) {
  const available=new Map<string,Media>();
  const files=new Map<string,Media>();
  const posters=new Map<string,string>();
  const chosen=new Set(shots.map(s=>s.chosen));
  const live=new Set(nodes.map(n=>n.id));
  const results=new Map<string,Media>();
  for(const t of takes) {
    if(t.status!=='done'||!t.file)continue;
    const value:Media={type:t.spec.video?'video':'image',file:t.file,fileHash:t.fileHash,poster:t.poster,take:t.id,missing:t.fileMissing,
      seconds:t.spec.seconds,aspect:t.spec.aspect,frame:t.spec.frame};
    files.set(t.file,value);
    if(t.spec.video&&t.fileHash&&t.poster&&!t.fileMissing)posters.set(t.fileHash,t.poster);
    if(chosen.has(t.id))results.set('shot:'+t.shot_id,value);
    if(t.node_id&&(!t.output_id||live.has(t.output_id)))results.set(t.node_id,value);
  }
  for(const n of nodes) {
    const file=n.data.file;
    const type=n.data.mime?.startsWith('video/')||(!n.data.mime&&n.type==='video')?'video':'image';
    const poster=type==='image'?file:n.data.refs?.find(r=>r.file===file&&r.media==='video'&&!r.missing)?.poster
      ??(n.data.reference?.file===file?n.data.reference?.poster:undefined)??(n.fileHash&&posters.get(n.fileHash));
    const original:Media|undefined=file?(files.get(file)??{type,file,fileHash:n.fileHash,missing:n.fileMissing,poster}):undefined;
    const output=results.get(n.id)??original??results.get(n.origin_key||'');
    if(output&&n.type!=='text')available.set(n.id,output);
  }
  // 先按输入顺序沿同类连线寻源，跳过未就绪项和环路。
  const empty=new Map(nodes.filter(n=>!available.has(n.id)&&!n.origin_key&&(n.type==='image'||n.type==='video')).map(n=>[n.id,n.type]));
  const parents=new Map<string,string[]>();
  for(const e of [...edges].sort((a,b)=>a.ord-b.ord).reverse()){
    if(!empty.has(e.to_id))continue;
    const ids=parents.get(e.to_id)??[];
    ids.push(e.from_id);
    parents.set(e.to_id,ids);
  }
  for(const [id,type] of empty){
    const stack=[...(parents.get(id)??[])],seen=new Set([id]);
    while(stack.length){
      const key=stack.pop()!;
      if(seen.has(key))continue;
      seen.add(key);
      const media=available.get(key);
      if(media?.type===type&&!media.missing&&(!fileAvailable||fileAvailable(media.file))){available.set(id,media);break;}
      if(empty.get(key)===type)stack.push(...parents.get(key)??[]);
    }
  }
  const fixed=new Set(nodes.filter(n=>n.data.sourceTaskId).map(n=>n.id));
  for(const t of takes)if(t.output_id)fixed.add(t.output_id);
  return {available,files,fixed};
}
export type MediaIndex=ReturnType<typeof canvasMedia>;

export function referenceMode(mode:string,refs:Ref[]) {
  if(mode.startsWith('whitebox'))return mode;
  if(mode==='first_last'||mode==='t2v'||mode==='omni_ref')return refs.length?'omni_ref':'t2v';
  if(mode==='t2i'||mode==='ref2i')return refs.some(r=>r.media==='image')?'ref2i':'t2i';
  return mode;
}

export function taggedRefs(mode:string,refs:Ref[]) {
  const count={image:0,video:0};
  return refs.map(r=>{
    const mention=mode==='omni_ref'&&r.media&&r.file?
      '@'+(r.media==='video'?'视频':'图片')+(++count[r.media]):undefined;
    return {...r,mention};
  });
}

export function withMentions(prompt:string,refs:Ref[]) {
  const named=new Set(prompt.match(/@(?:图片|视频)\d+/g));
  const tags=refs.map(r=>r.mention).filter(tag=>tag&&!named.has(tag));
  return tags.length?[tags.join(' '),prompt].filter(Boolean).join('\n'):prompt;
}

// 只重排本次输入中的编号，手写内容保留在原稿。
export function remapMentions(prompt:string, before:Ref[], after:Ref[]) {
  return prompt.replace(/@(?:图片|视频)\d+/g, tag=>{
    const old=before.find(r=>r.mention===tag);
    if(!old)return tag;
    return after.find(r=>old.sourceId ? r.sourceId===old.sourceId :
      r.file===old.file && r.use===old.use && (r.role??'ref')===(old.role??'ref'))?.mention ?? '';
  });
}

// 再创作只编辑原文。确认时再根据最终输入生成标签，避免编辑旧的自动前缀。
export function reviseSpec(spec:Spec,refs:Ref[],video=spec.video):Spec {
  const code=spec.whitebox&&video===spec.video ? (video?'whitebox_video':'whitebox_points') :
    referenceMode(video?'t2v':'t2i',refs);
  const tagged=taggedRefs(code,refs.map(ordinaryRef));
  const raw=remapMentions(spec.userPrompt??spec.prompt,spec.refs,tagged);
  const useCanvasMode=spec.userPrompt!==undefined||video!==spec.video||spec.mode==='首尾帧';
  return {...spec,video,refs:tagged,seconds:video?spec.seconds:undefined,
    whitebox:video===spec.video?spec.whitebox:undefined,
    mode:useCanvasMode?GEN_MODES.find(([k])=>k===code)![1]:spec.mode,
    userPrompt:useCanvasMode?raw:undefined,prompt:withMentions(raw,tagged)};
}

export function inputOrder(edges:{id:string}[],refs:Ref[]){
  const order:(string|number)[]=edges.map(e=>e.id);
  refs.forEach((r,index)=>order.splice(r.slot??order.length,0,index));
  return order;
}

// 旧帧标记只在读取时转换，保留原素材、顺序及历史版本。
function ordinaryRef(r:Ref):Ref {
  return r.role==='first'||r.role==='last'||r.use==='首帧'||r.use==='尾帧'
    ? {...r,role:'ref',use:'图片参考'} : r;
}

export function canvasInputs(node:CanvasNode,edges:CanvasEdge[],byId:Map<string,CanvasNode>,media:MediaIndex) {
  const incoming=edges.filter(e=>e.to_id===node.id&&byId.has(e.from_id)).sort((a,b)=>a.ord-b.ord);
  const refs:Ref[]=[];
  // 稳定对应可见项与原始输入。空文本和重复素材可能被跳过。
  const keys:(string|number)[]=[];
  for(const edge of incoming) {
    const source=byId.get(edge.from_id)!;
    const value=media.available.get(source.id);
    const origin=edge.reference??source.data.reference;
    const role='ref';
    const text=source.type==='text'?source.data.text:origin?.text;
    const pending=!!value?.missing||(!value&&source.type!=='text');
    const use=
      (origin?.use!=='首帧'&&origin?.use!=='尾帧'&&origin?.use)||
      (pending?'等待素材':value?.type==='video'?'视频参考':value?'图片参考':'文字参考');
    if(source.type==='text'&&!text?.trim())continue;
    if(value&&refs.some(r=>r.file===value.file&&r.role===role&&r.use===use))continue;
    keys.push(edge.id);
    refs.push({...origin,name:origin?.name||source.title,use,role,text,sourceId:source.id,
      file:value?.file,poster:pending?undefined:value?.poster,media:value?.type,take:value?.take||origin?.take,missing:pending});
  }
  for(const [index,stored] of (node.data.refs??[]).entries()) {
    const r=ordinaryRef(stored);
    if(!r.file&&!r.missing&&!r.text?.trim())continue;
    if(r.file&&refs.some(x=>x.file===r.file&&x.use===r.use&&(x.role??'ref')===(r.role??'ref')))continue;
    const type=r.file?(media.files.get(r.file)?.type||r.media||'image'):undefined;
    keys.splice(r.slot??refs.length,0,index);
    refs.splice(r.slot??refs.length,0,{...r,sourceId:undefined,media:type});
  }
  const base=node.data.mode||(node.type==='video'?'t2v':'t2i');
  const automatic=base==='ref2i'&&node.origin_key?.startsWith('idea:');
  const mode=referenceMode(automatic?'t2i':base,refs);
  const tagged=taggedRefs(mode,refs);
  // 连线与素材保留，暂停引用只影响本次生成输入。
  const muted=!!node.data.skipReferences && (mode==='t2v'||mode==='omni_ref');
  return {mode:muted?'t2v':mode,incoming,keys,refs:tagged,activeRefs:muted?[]:tagged,muted};
}

// Follow only the references actually used by the displayed take. Never mutate the graph.
export function changedInputs(cards:CanvasNode[],media:MediaIndex,takes:Take[]){
  const results=new Map(takes.map(t=>[t.id,t]));
  const changed=new Set<string>(),children=new Map<string,string[]>();
  for(const node of cards){
    const id=media.available.get(node.id)?.take;
    const take=id&&results.get(id);
    if(!take||take.node_id!==node.id||take.from_shot||node.data.skipReferences)continue;
    for(const ref of take.spec.refs){
      if(!ref.sourceId)continue;
      const current=node.data.refs?.find(r=>r.sourceId===ref.sourceId);
      if(!current||current.missing||current.file!==ref.file||current.take!==ref.take||current.text!==ref.text)
        changed.add(node.id);
      const next=children.get(ref.sourceId)??[];
      next.push(node.id);
      children.set(ref.sourceId,next);
    }
  }
  // Set iteration visits new entries once and terminates even with cyclic links.
  for(const source of changed)for(const child of children.get(source)??[])changed.add(child);
  return changed;
}

export function connectionKind(from:string,to:string,edges:CanvasEdge[],byId:Map<string,CanvasNode>,media:MediaIndex):CanvasEdge['kind']|undefined {
  const target=byId.get(to);
  if(!target||!byId.has(from)||from===to||target.type==='text'||target.type==='whitebox')return;
  const source=byId.get(from)!;
  const item=media.available.get(from);
  if(source.type==='edit'&&(!item||item.missing))return;
  if(target.type==='edit'){
    if(source.type==='text'){
      if(source.data.edit)return;
    }else if(!item||item.missing)return;
  }
  const inputs=edges.filter(e=>e.to_id===to);
  if(inputs.some(e=>e.from_id===from))return;
  if(media.fixed.has(to))return;
  return 'ref';
}

export function invalidInputs(mode:string,refs:Ref[]) {
  if(mode==='first_last'||refs.some(r=>r.role&&r.role!=='ref'))return '请使用普通参考';
  if(['t2i','ref2i'].includes(mode)&&refs.some(r=>r.media==='video'))return '请移除视频或改用全能参考';
  if(['t2i','t2v'].includes(mode)&&refs.some(r=>r.file))return '请核对生成模式';
  if(refs.some(r=>r.missing))return '参考素材尚未就绪';
  if(mode==='ref2i'&&!refs.some(r=>r.media==='image'))return '请添加图片';
  return '';
}
