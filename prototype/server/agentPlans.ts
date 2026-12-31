import { db, get, insert, list, softDelete, restore, tx, update, newId } from './db.ts';
import { connectInput, fileAvailable } from './inputs.ts';
import { recycle } from './recovery.ts';
import { live, stale, version } from './workspaceAgent.ts';
import { fingerprint, plansFor } from './agentKnowledge.ts';
import type { AgentPlan, Context, Preview, Target } from '../shared/workspaceAgent.ts';
import type { CanvasNode } from '../shared/model.ts';

// 回执权限仅驻留在服务端，备份或导入的消息不能单独授权操作。
db.exec('CREATE TABLE IF NOT EXISTS agent_journal(message TEXT PRIMARY KEY, digest TEXT, receipt TEXT)');
type Receipt={after:string; ids:string[]; previous?:CanvasNode['data']};
const stamp=(task:string|null,c:Context,preview:Preview)=>fingerprint([task,c,preview]);

function card(c:Context,id:string){
  const n=live(get('canvas_nodes',id));
  if(!c.canvasId||n.canvas_id!==c.canvasId||n.type==='whitebox')stale();
  return n;
}
export function checkTarget(c:Context,t:Target){
  if(t.page==='canvas'){
    if(!c.canvasId)stale();
    if(t.nodeId)card(c,t.nodeId);
  }else if(t.nodeId||(!['home','projects','ideas','library'].includes(t.page)&&!c.projectId))stale();
  return t;
}
function sources(project_id:string,template?:import('../shared/editing.ts').EditTemplate){
  const shots=list('shots',{project_id}).sort((a,b)=>a.sort-b.sort);
  const seen=new Set<string>();
  const items=shots.flatMap((s,i)=>{
    const take=s.chosen?get('takes',s.chosen):null;
    if(!take||take.deleted_at||take.status!=='done'||take.shot_id!==s.id||!fileAvailable(take.file))return [];
    const file=live(get('files',take.file));
    if(!file.mime.startsWith('image/')&&(template==='still'||!file.mime.startsWith('video/')))return [];
    const key=file.sha256??file.id;
    if(seen.has(key))return [];
    seen.add(key);
    return [{id:s.id,title:s.title||String(i+1),file:file.id,mime:file.mime,take:take.id,version:take.updated_at,
      timing:template==='still'&&s.duration&&s.duration>0?s.duration:undefined}];
  });
  if(!items.length||items.length>12)stale();
  return {items,skipped:shots.length-items.length};
}
function endpoints(c:Context,p:Extract<AgentPlan,{kind:'connect'|'disconnect'}>){
  if(p.kind==='connect')return p;
  const edge=live(get('canvas_edges',p.edge));
  if(edge.canvas_id!==c.canvasId||edge.kind!=='ref')stale();
  return {from:edge.from_id,to:edge.to_id};
}
export function previewPlan(message:string,task:string|null,c:Context,plan:AgentPlan):Preview{
  if(!c||!plansFor(c).some(k=>k.id===plan.kind)||version(c.projectId,c.canvasId)!==c.version)stale();
  const labels:Record<string,string>=Object.create(null);
  const preview:Preview={plan,labels,state:'pending',token:newId()};
  if(plan.kind==='cards'){
    if(!c.canvasId)stale();
    for(const n of plan.cards)for(const id of n.inputs)labels[id]=card(c,id).title;
  }else if(plan.kind==='attach'){
    if(!c.canvasId)stale();
    const asset=live(get('assets',plan.assetId));
    if(!asset.files.includes(plan.fileId))stale();
    const file=live(get('files',plan.fileId));
    const mediaType=file.mime.startsWith('video/')?'video':file.mime.startsWith('image/')?'image':null;
    if(!mediaType||!fileAvailable(file.id))stale();
    labels[plan.assetId]=asset.title||'素材';
    labels[plan.fileId]=file.name;
    if(plan.nodeId){
      const target=card(c,plan.nodeId);
      const hasTake=list('takes',{node_id:target.id,status:'done'}).some(t=>!!t.file);
      const hasTask=list('gen_tasks',{node_id:target.id}).some(t=>['queued','pending','running'].includes(t.status));
      if(target.type!==mediaType||target.data.file||target.data.sourceTaskId||hasTake||hasTask)stale();
      labels[target.id]=target.title;
    }
  }else if(plan.kind==='connect'||plan.kind==='disconnect'){
    const {from,to}=endpoints(c,plan);
    preview.order=[from,to];
    labels[from]=card(c,from).title;labels[to]=card(c,to).title;
    if(from===to||card(c,to).type==='text'||card(c,to).data.edit)stale();
  }else if(!c.projectId)stale();
  else if(plan.kind==='roughCut'){
    const {items,skipped}=sources(c.projectId,plan.template);
    if(plan.template==='still'){
      const timings=items.filter(s=>s.timing).map(s=>s.title.slice(0,60)+' · '+s.timing+' s');
      if(timings.length)preview.plan={...plan,prompt:plan.prompt+'\n'+(c.lang==='en'?'Storyboard timing guide':'分镜参考时长')+'\n'+timings.join('\n')};
    }
    preview.sourceVersion=fingerprint(items);
    preview.order=items.map(s=>s.take);
    for(const s of items)labels[s.take]=s.title;
    preview.skipped=skipped;
  }
  db.prepare('INSERT INTO agent_journal VALUES (?,?,NULL)').run(message,stamp(task,c,preview));
  return preview;
}

function apply(c:Context,p:Preview){
  const plan=p.plan;
  const ids:string[]=[];
  let previous:Receipt['previous'];
  let canvasId=c.canvasId;
  let nodeId:string|undefined;
  const project_id=c.projectId!;
  if(plan.kind==='rename'){
    update('projects',project_id,{title:plan.title});
    ids.push(project_id);
  }else if(plan.kind==='shots'){
    const sort=list('shots',{project_id}).reduce((n,r)=>Math.max(n,r.sort),0);
    plan.visuals.forEach((visual,i)=>ids.push(insert('shots',{project_id,visual,duration:3,outline_id:c.sceneId,sort:sort+i+1}).id));
  }else if(plan.kind==='attach'){
    const asset=live(get('assets',plan.assetId));
    if(!asset.files.includes(plan.fileId))stale();
    const file=live(get('files',plan.fileId));
    const mediaType=file.mime.startsWith('video/')?'video':file.mime.startsWith('image/')?'image':null;
    if(!mediaType||!fileAvailable(file.id))stale();
    const mediaData:CanvasNode['data']={file:file.id,mime:file.mime,refs:[{name:file.name,file:file.id,media:mediaType,
      use:mediaType==='video'?'视频参考':'图片参考',...(mediaType==='image'?{poster:file.id}:{})}]};
    if(plan.nodeId){
      const target=card(c,plan.nodeId);
      const hasTake=list('takes',{node_id:target.id,status:'done'}).some(t=>!!t.file);
      const hasTask=list('gen_tasks',{node_id:target.id}).some(t=>['queued','pending','running'].includes(t.status));
      if(target.type!==mediaType||target.data.file||target.data.sourceTaskId||hasTake||hasTask)stale();
      previous=target.data;
      update('canvas_nodes',target.id,{data:{...target.data,...mediaData,refs:[...(target.data.refs??[]),...mediaData.refs!]}});
      nodeId=target.id;
      ids.push(target.id);
    }else{
      const canvas_id=canvasId!;
      const start=list('canvas_nodes',{canvas_id}).reduce((x,n)=>Math.max(x,n.x+n.w+96),0);
      const created=insert('canvas_nodes',{canvas_id,title:plan.title,type:mediaType,data:mediaData,x:start,y:0,w:320,h:220});
      nodeId=created.id;
      ids.push(created.id);
    }
  }else if(plan.kind==='connect'||plan.kind==='disconnect'){
    const {from,to}=endpoints(c,plan);
    previous=card(c,to).data;
    if(plan.kind==='connect'){
      const ord=list('canvas_edges',{to_id:to}).reduce((n,e)=>Math.max(n,e.ord+1),0);
      ids.push(connectInput({canvas_id:canvasId!,from_id:from,to_id:to,ord,kind:'ref'})!.id);
    }else{
      recycle('canvas_edges',plan.edge);
      ids.push(plan.edge);
    }
    nodeId=to;
  }else{
    if(plan.kind==='roughCut'){
      canvasId=insert('canvases',{project_id,title:plan.title}).id;
      ids.push(canvasId);
    }
    const canvas_id=canvasId!;
    const start=list('canvas_nodes',{canvas_id}).reduce((x,n)=>Math.max(x,n.x+n.w+96),0);
    const add=(type:CanvasNode['type'],title:string,data:CanvasNode['data'],i:number,inputs:string[],x=start)=>{
      const n=insert('canvas_nodes',{canvas_id,title,type,data,x,y:i*300,w:320,h:220});
      inputs.forEach((from_id,ord)=>connectInput({canvas_id,from_id,to_id:n.id,kind:'ref',ord}));
      nodeId=n.id;
      if(plan.kind==='cards')ids.push(n.id);
      return n.id;
    };
    if(plan.kind==='cards')plan.cards.forEach(({type,title,text,inputs},i)=>add(type,title,
      type==='text'?{text}:type==='edit'?{editDraft:{prompt:text,duration:'',optimize:true}}:
        {prompt:text,mode:type==='image'?'t2i':'t2v'},i,inputs));
    else{
      const {items}=sources(project_id,plan.template);
      if(fingerprint(items)!==p.sourceVersion)stale();
      const inputs=items.map(({title,file,mime},i)=>add(mime.startsWith('image/')?'image':'video',title,{file,mime,mode:mime.startsWith('image/')?'t2i':'t2v'},i,[]));
      add('edit',plan.title,{editDraft:{template:plan.template,prompt:plan.prompt,duration:String(plan.seconds??''),optimize:true}},0,inputs,460);
    }
  }
  p.state='applied';
  p.result={canvasId,nodeId,count:ids.length};
  return {ids,previous,after:version(c.projectId,canvasId)};
}

function undo(c:Context,p:Preview,r:Receipt){
  if(version(c.projectId,p.result?.canvasId)!==r.after)stale();
  const kind=p.plan.kind;
  if(kind==='rename')update('projects',c.projectId!,{title:c.project});
  else if(kind==='attach'){
    if(p.plan.nodeId)update('canvas_nodes',p.result!.nodeId!,{data:r.previous});
    else recycle('canvas_nodes',r.ids[0]);
  }else if(kind==='connect'||kind==='disconnect'){
    if(kind==='connect')softDelete('canvas_edges',r.ids[0]);
    else restore('canvas_edges',r.ids[0]);
    update('canvas_nodes',p.result!.nodeId!,{data:r.previous});
  }else for(const id of r.ids){
    if(kind==='shots'&&list('takes',{shot_id:id}).length)stale();
    recycle(kind==='shots'?'shots':kind==='cards'?'canvas_nodes':'canvases',id);
  }
  p.state='undone';
}
export function decide(id:string,token:unknown,revert:boolean){
  return tx(()=>{
    const m=live(get('messages',id));
    live(get('conversations',m.conversation_id));
    const user=live(get('messages',m.reply_to??''));
    const c=user.context,p=m.reply?.preview;
    const entry=db.prepare('SELECT digest,receipt FROM agent_journal WHERE message=?').get(id);
    if(!entry||!c||!p||user.conversation_id!==m.conversation_id||p.token!==token||m.status!=='done'||stamp(m.task_id,c,p)!==entry.digest)stale();
    if(revert&&p.state==='pending')stale();
    if(!revert&&p.state==='undone')stale();
    if(p.state===(revert?'undone':'applied'))return p;
    let receipt:string|null=null;
    if(revert)undo(c,p,JSON.parse(String(entry.receipt)));
    else{
      if(version(c.projectId,c.canvasId)!==c.version)stale();
      receipt=JSON.stringify(apply(c,p));
    }
    update('messages',id,{reply:m.reply});
    db.prepare('UPDATE agent_journal SET digest=?,receipt=? WHERE message=?').run(stamp(m.task_id,c,p),receipt,id);
    return p;
  });
}
