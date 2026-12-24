import { get, insert, list, newId, tx, update } from './db.ts';
import { aspects, issue, type Spec } from '../shared/studio.ts';
import type { Options } from '../shared/longVideo.ts';
import { isDeepStrictEqual } from 'node:util';
import { trackMentions, checkFiles } from './inputs.ts';
import { previewTask, canvasFor, placer, sendShots } from './gen.ts';
import { GEN_MODES } from '../shared/labels.ts';
import { isMediaCard, invalidInputs, reviseSpec, withMentions } from '../shared/canvasInputs.ts';
import { verifyAnalysis } from './associations.ts';
import { prepareProduction } from './production.ts';
import { manualCandidate } from '../install/business.mjs';

function reject(message:string): never { throw Object.assign(new Error(message),{status:409}); }

export function importCandidate(body:{shot:string;file:string;video:boolean;poster:string;previous?:{take:string}}) {
  return tx(()=>{
    const shot=get('shots',body.shot);
    if(!shot||!list('projects',{id:shot.project_id}).length)reject('镜头已变化，请刷新');
    const row=manualCandidate(body,shot,get('files',body.file),
      body.video?get('files',body.poster):null,body.previous?get('takes',body.previous.take):null);
    for(const ref of row.spec.refs)if(!list('files',{id:ref.file}).length)reject('附件缺失');
    if(row.spec.previous&&!list('files',{id:row.spec.previous.file}).length)reject('附件缺失');
    const prior=list('takes',{shot_id:shot.id,file:row.file})[0];
    if(prior&&(prior.stage!==row.stage||!isDeepStrictEqual(prior.spec,row.spec)))reject('版本已变化');
    return prior??insert('takes',{...row,status:'done'});
  });
}

type Adoption = {shot:string;take:string|null;previous:string|null};
// 与本地撤销栈一样只留最近 30 次。是否新增归属由服务端在采用时记录。
const adoptions: (Adoption & {id:string;attached:boolean;prior?:string|null;wasChosen?:boolean})[]=[];
export function adopt({shot,take,previous,undoId}:Adoption & {undoId?:string}) {
  const s=get('shots',shot);
  if(!s||s.deleted_at||(s.chosen??null)!==previous)reject('镜头已变化，请刷新');
  const undo=undoId===undefined?undefined:adoptions.findLast(a=>a.shot===shot);
  if(undoId!==undefined&&(!undo||undo.id!==undoId||undo.take!==previous||undo.previous!==take))
    reject('采用记录已变化，请刷新');
  const t=take?get('takes',take):undefined;
  if(take&&(!t||t.deleted_at||t.status!=='done'))reject('版本不可用');
  const orphan=t?.shot_id?get('shots',t.shot_id):undefined;
  const attach=!!t&&(!t.shot_id||!!orphan?.deleted_at);
  if(t&&(undo||!attach)&&t.shot_id!==shot)reject('版本归属已变化');
  if(undo?.attached&&(!previous||get('takes',previous)?.shot_id!==shot))reject('版本归属已变化');
  const saved=tx(()=>{
    if(attach&&orphan&&orphan.chosen===t?.id)update('shots',orphan.id,{chosen:null});
    if(undo?.wasChosen&&undo.prior){
      if(get('shots',undo.prior)?.chosen)reject('原镜头已变化');
      update('shots',undo.prior,{chosen:previous});
    }
    if(t&&attach)update('takes',t.id,{shot_id:shot});
    if(undo?.attached&&previous)update('takes',previous,{shot_id:undo.prior??null});
    const remap=trackMentions(list('canvas_nodes',{origin_key:'shot:'+shot}).map(n=>n.id),true);
    const saved=update('shots',shot,{chosen:take});
    remap();
    return saved;
  });
  if(undo){
    adoptions.splice(adoptions.indexOf(undo),1);
    return saved;
  }
  const id=newId();
  adoptions.push({id,shot,take,previous,attached:attach,prior:t?.shot_id,wasChosen:!!orphan&&orphan.chosen===take});
  if(adoptions.length>30)adoptions.shift();
  return {...saved,undoId:id};
}

// 比对实际预览，允许核对时移除参考，不接受串卡、换序或过期参数。
export function verifyCanvas(node:string,spec:Spec,original:Spec) {
  const input=previewTask(node);
  const mode=GEN_MODES.find(([key])=>key===input.mode);
  const refs=input.references.map(r=>r.ref!);
  const clean=(x:unknown)=>JSON.parse(JSON.stringify(x));
  const stale=()=>reject('输入已变化，请重新核对');
  if(!mode || original.mode!==mode[1] || original.video!==(mode[2]==='video') ||
    original.prompt!==input.prompt || (original.userPrompt??original.prompt)!==input.userPrompt ||
    original.seconds!==input.params.duration || original.aspect!==(input.params.aspect??'16:9') ||
    !isDeepStrictEqual(original.refs,clean(refs)) ||
    !isDeepStrictEqual(original.whitebox,input.whitebox))stale();
  if(original===spec)return;
  // 依据来源和用途检查子序列，暂时移除时编号可变。
  const identity=({mention,...ref}:Spec['refs'][number])=>ref;
  let next=0;
  const kept=original.refs.filter(ref=>{
    if(next===spec.refs.length||!isDeepStrictEqual(identity(ref),identity(spec.refs[next])))return false;
    next++;
    return true;
  });
  const expected=kept.length===original.refs.length?original:reviseSpec(original,kept);
  // 核对页只允许改本次文案、画幅、视频时长。重新组装引用前缀，禁止替换素材或来源。
  if(typeof original.userPrompt==='string'&&typeof spec.userPrompt==='string'){
    const edited={...expected,userPrompt:spec.userPrompt,prompt:withMentions(spec.userPrompt,expected.refs),
      aspect:spec.aspect,seconds:expected.video?spec.seconds:expected.seconds};
    if(isDeepStrictEqual(spec,clean(edited)))return;
  }
  if(!isDeepStrictEqual(spec,clean(expected)))stale();
}

// 编组只记录成员，不改节点、连线或历史版本。
export function groupShot(canvas_id:string,{node_ids,project_id}:{node_ids:string[];project_id:string}) {
  return tx(()=>{
    const board=get('canvases',canvas_id);
    const project=project_id&&get('projects',project_id);
    if(!board||board.deleted_at||!project||project.deleted_at||(board.project_id&&board.project_id!==project_id))
      reject('请重新选择项目');
    if(!Array.isArray(node_ids)||node_ids.length<2||new Set(node_ids).size!==node_ids.length)reject('请选择至少两个节点');
    const shots=list('shots',{project_id});
    const taken=new Set(shots.flatMap(s=>s.canvas_group?.node_ids??[]));
    const nodes=node_ids.map(key=>{
      const n=typeof key==='string'&&get('canvas_nodes',key);
      if(!n||n.deleted_at||n.type==='whitebox'||n.canvas_id!==canvas_id)reject('请重新选择节点');
      if(taken.has(key))reject('节点已在分镜组内');
      return n;
    });
    const text=nodes.find(n=>n.data.text?.trim())?.data.text;
    const video=nodes.find(n=>n.type==='video');
    update('canvases',canvas_id,{project_id});
    return insert('shots',{project_id,sort:Math.max(0,...shots.map(s=>s.sort))+1,
      visual:text||video?.data.prompt||nodes.find(n=>n.data.prompt)?.data.prompt||'',
      duration:video?.data.params?.duration??3,canvas_group:{canvas_id,node_ids}});
  });
}

export function ungroupShot(canvas_id:string,{shot}:{shot:string}) {
  return tx(()=>{
    const row=get('shots',shot);
    if(!row||row.deleted_at||row.canvas_group?.canvas_id!==canvas_id)reject('分镜组已变化');
    const output=row.canvas_group.output&&get('canvas_nodes',row.canvas_group.output);
    if(output&&!output.deleted_at&&output.origin_key==='shot:'+shot)
      update('canvas_nodes',output.id,{origin_key:null,source_snapshot:null});
    return update('shots',shot,{canvas_group:null});
  });
}

// 确认视频才落画布。旧版已上画布的同源卡优先复用，手改内容由来源对比处理。
function videoNode(shot:string,spec:Spec,destination?:string) {
  const s=get('shots',shot);
  const p=s&&get('projects',s.project_id);
  if(!s||s.deleted_at||!p||p.deleted_at)reject('分镜已移除');
  if(list('takes',{shot_id:shot,status:'running'}).length)reject('正在生成');
  const group=s.canvas_group;
  const previous=group&&get('canvases',group.canvas_id);
  const old=list('canvas_nodes',{origin_key:'shot:'+shot}).find(n=>n.type==='video'&&get('canvases',n.canvas_id)?.project_id===p.id);
  const board=previous&&!previous.deleted_at?previous:destination?get('canvases',destination):old?get('canvases',old.canvas_id):canvasFor(p.id);
  if(!board||board.deleted_at||board.project_id!==p.id||(destination&&destination!==board.id))reject('请重新选择画布');
  const ids=group?.canvas_id===board.id?group.node_ids:[];
  const live=list('canvas_nodes',{canvas_id:board.id});
  const members=live.filter(n=>ids.includes(n.id));
  const pos=members.length?{x:Math.max(...members.map(n=>n.x+n.w))+120,y:Math.min(...members.map(n=>n.y))}:placer(board);
  while(live.some(n=>pos.x<n.x+n.w+40&&pos.x+340>n.x&&pos.y<n.y+n.h+60&&pos.y+280>n.y))pos.y+=320;
  // 旧卡后来被编入另一镜、上传了原件或改为图片时，保留原卡，另建本镜的输出。
  const origin=live.find(n=>n.origin_key==='shot:'+shot);
  const own=members.find(n=>n.id===group?.output);
  const reused=own??origin;
  const occupied=reused&&list('shots',{project_id:p.id}).some(row=>row.id!==shot&&row.canvas_group?.node_ids.includes(reused.id));
  const usable=reused&&!occupied&&reused.type==='video'&&!reused.data.file&&!reused.data.sourceTaskId;
  let output:string;
  if(usable&&!reused.origin_key)output=reused.id;
  else if(!origin||usable) [output]=sendShots(board,[s],pos.x,pos.y,spec);
  else output=insert('canvas_nodes',{canvas_id:board.id,type:'video',title:spec.label,...pos,w:300,h:220,
    data:{mode:'t2v',prompt:spec.prompt,params:{aspect:spec.aspect,duration:spec.seconds},refs:spec.refs,shotMode:spec.mode}}).id;
  if(group?.output!==output){
    update('shots',shot,{canvas_group:{canvas_id:board.id,node_ids:[...new Set([...ids,output])],output}});
    update('canvases',board.id,{});
  }
  return output;
}

export async function render({id,analysisRevision,shot,node,spec,quick,chat,original,retryOf,options,destination,quote}: {
  analysisRevision?:string;
  quote?:import('../shared/longVideo.ts').Quote;
  destination?:string; options?:Options;
  /** 侧栏对话的回复消息 id：只由 server/chat.ts 传入，成片先不挂画布卡 */
  chat?:string;
  id:string; shot?:string; node?:string; spec:Spec; original?:Spec; retryOf?:string;
  quick?:{canvas_id:string; title:string; x:number; y:number; w:number; h:number}
}) {
  if (!/^[a-f0-9-]{36}$/.test(id)) reject('无效任务');
  function replay(){
    const existing=get('takes',id);
    if(!existing)return;
    const sameSource=chat?existing.chat_id===chat&&!node&&!shot&&!quick:
      quick?existing.spec.mode==='独立'&&existing.canvas_id===quick.canvas_id&&!node&&!shot:
      node?existing.node_id===node&&!shot&&!existing.from_shot:!!shot&&existing.shot_id===shot&&(!existing.node_id||existing.from_shot)&&(!destination||destination===existing.canvas_id);
    if(!sameSource||!isDeepStrictEqual(existing.options??undefined,options)||!isDeepStrictEqual(existing.spec,spec))reject('任务号与原请求不符');
    return existing;
  }
  const prior=replay();
  if(prior)return prior;
  if(spec.whitebox||GEN_MODES.some(([code,label])=>label===spec.mode&&code.startsWith('whitebox')))reject('白模已暂停');
  if(options!==undefined)reject('旧版分段提议已停用，请重新提问');
  if(spec.previous&&(!node&&!shot||retryOf&&!node||quick||chat||spec.refs.length||spec.mode!=='独立'))reject('请核对续写来源');
  if(node&&shot)reject('请选择一个来源');
  if(node){
    const source=get('canvas_nodes',node);
    if(!source||source.deleted_at||!isMediaCard(source))reject('媒体节点不可用');
    if(retryOf){
      const failed=get('takes',retryOf);
      if(!failed||failed.options||options||failed.node_id!==node||failed.status!=='failed'||!isDeepStrictEqual(failed.spec,spec))reject('重试输入已变化');
    }else if(!spec.previous)verifyCanvas(node,spec,original??spec);
  }
  if(quick&&(spec.refs.length||spec.mode!=='独立'))reject('请核对快速创作参数');
  const mode=GEN_MODES.find(([,label])=>label===spec.mode);
  if(mode){
    if((mode[2]==='video')!==spec.video)reject('生成类型与模式不符');
    const invalid=invalidInputs(mode[0],spec.refs);
    if(invalid)reject(invalid);
  }else if(!['智能','独立','指定'].includes(spec.mode))reject('生成模式不可用');
  checkFiles(spec.refs);
  if (!Number.isInteger(spec.frame) || spec.frame<0 || spec.frame>5 || !aspects.includes(spec.aspect)) reject('参数不可用');
  const error=issue(spec);
  if (error) reject(error);
  if([quick,shot,node,chat].filter(Boolean).length!==1)reject('请选择一个来源');
  if(shot&&analysisRevision)verifyAnalysis(shot,analysisRevision,spec.refs);
  const revision=shot?get('shots',shot)?.updated_at:undefined;
  const start=await prepareProduction(id,spec,{shot,node,canvas:quick?.canvas_id,chat,original},quote);
  // Rule verification can yield while another request with the same id is accepted.
  const concurrent=replay();
  if(concurrent)return concurrent;
  if(node&&!retryOf&&!spec.previous)verifyCanvas(node,spec,original??spec);
  checkFiles(spec.refs);
  if(shot&&analysisRevision)verifyAnalysis(shot,analysisRevision,spec.refs);
  const task=tx(()=>{
    if(shot&&get('shots',shot)?.updated_at!==revision)reject('分镜已变化，请重新确认');
    const output=shot&&spec.video?videoNode(shot,spec,destination):undefined;
    if (quick) {
      const {canvas_id,title,x,y,w,h}=quick;
      if (node || shot || !get('canvases',canvas_id) || get('canvases',canvas_id)?.deleted_at || ![x,y,w,h].every(Number.isFinite) || w<=0 || h<=0) reject('无效媒体节点');
      node=insert('canvas_nodes',{canvas_id,title,x,y,w,h,type:spec.video?'video':'image',data:{
        mode:spec.video?'t2v':'t2i',prompt:spec.prompt,params:{aspect:spec.aspect,duration:spec.seconds}
      }}).id;
    }
    if(output)node=output;
    if(chat){
      // 一条提议只能确认一次：重复确认走上面的 replay 返回原任务，换号再确认拒绝
      const m=get('messages',chat);
      if(!m||m.deleted_at||m.role!=='muse'||m.status!=='done'||!m.reply?.proposal||m.reply.proposal.state==='cancelled')reject('提议已变化，请刷新');
      if(m.reply.take&&m.reply.take!==id)reject('这条提议已经确认过');
      if(list('takes',{chat_id:chat,status:'running'}).length)reject('正在生成');
      update('messages',chat,{reply:{...m.reply,take:id}});
      return insert('takes',{id,chat_id:chat,shot_id:null,from_shot:false,spec,options,status:'running',stage:'生成中'});
    }
    const source = node ? get('canvas_nodes',node) : undefined;
    const target = shot ? get('shots',shot) : undefined;
    if (node ? !source || source.deleted_at : !target || target.deleted_at) reject('来源已移除');
    if(output&&(!target||target.deleted_at||target.canvas_group?.output!==output))reject('分镜组已变化');
    const owner=shot??(source?list('shots').find(s=>s.canvas_group?.canvas_id===source.canvas_id&&s.canvas_group.node_ids.includes(source.id))?.id:undefined);
    if ((node&&list('takes',{node_id:node,status:'running'}).length)||(owner&&list('takes',{shot_id:owner,status:'running'}).length))reject('正在生成');
    return insert('takes',{id,node_id:node,canvas_id:source?.canvas_id,shot_id:owner??null,from_shot:!!shot,spec,options,status:'running',stage:'生成中'});
  });
  void start(task);
  return task;
}
