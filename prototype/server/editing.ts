import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFileSync } from 'node:fs';
import { writeFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { canvasMedia, editInputs } from '../shared/canvasInputs.ts';
import { editTemplates, type EditTemplate, editStages, type EditRecord, type EditReview, type EditStage } from '../shared/editing.ts';
import { FILES_DIR, get, list, insert, tx, update, newId } from './db.ts';
import { fileAvailable, activeNodes } from './inputs.ts';
import { fileDigest } from './archive.ts';
import { digest, saveFile } from './files.ts';
import { getHost } from './production.ts';

type Output = {clip:Buffer; review:EditReview};
export interface EditingHost {
  // 只接受已绑定用户、空间、文件与零生成范围的确认。原任务查询不得重新派发。
  accept(snapshot:EditRecord):boolean;
  run(input:{snapshot:EditRecord;rules:string;prior?:EditReview},progress:(stage:EditStage)=>void):Promise<Output>;
  lookup(snapshot:EditRecord):Promise<{state:'running'|'failed'}|{state:'done';output:Output}|null>;
}

const key=z.string().min(1).max(128);
const request=z.strictObject({
  id:z.uuid(),canvas:key,target:key,notes:z.array(z.strictObject({node:key,text:z.string().min(1)})),
  template:z.enum(editTemplates).optional(),prompt:z.string().trim().max(4000),optimize:z.boolean(),
  seconds:z.number().positive().refine(n=>Number.isSafeInteger(n*24)).nullable(),
  sources:z.array(z.strictObject({node:key,file:key})).min(1).max(12),previous:key.optional()
});
const hash=z.string().regex(/^[a-f0-9]{64}$/);
const note=z.string().trim().min(1).max(2000);
const report=z.strictObject({sha256:hash,
  cuts:z.array(z.strictObject({node:key,start:z.int().nonnegative(),end:z.int().positive(),
    overlap:z.int().nonnegative(),reason:note})).min(1).max(500),
  revisions:z.array(z.strictObject({sha256:hash,issues:z.array(note).max(100),action:note,
    watched:z.boolean(),listened:z.boolean()})).min(1).max(32)
});
const conflict=(message:string)=>Object.assign(Error(message),{status:409});
const active=new Set<string>();
export function directive(template?:EditTemplate){
  const {editing}=JSON.parse(readFileSync(new URL('../../version.json',import.meta.url),'utf8'));
  const file='skills/musepot-editor/SKILL.md';
  const rules=readFileSync(new URL('../../'+file,import.meta.url),'utf8').trim();
  if(editing?.file!==file||editing.delivery!=='workbench-inline'||editing.version!=='1.2.0'||
    digest(Buffer.from(rules))!==editing.sha256)throw conflict('剪辑规则版本不一致');
  if(template===undefined)return {rules,rulesVersion:editing.version,rulesHash:editing.sha256};
  if(!editTemplates.includes(template))throw conflict('剪辑规则版本不一致');
  const path='skills/musepot-editor/strategies/'+template+'.md';
  const strategy=editing.strategies?.[template];
  if(strategy?.file!==path)throw conflict('剪辑规则版本不一致');
  let extra:string;
  try{extra=readFileSync(new URL('../../'+path,import.meta.url),'utf8').trim();}
  catch{throw conflict('剪辑规则版本不一致');}
  if(!extra||digest(Buffer.from(extra))!==strategy.sha256)throw conflict('剪辑规则版本不一致');
  const combined=rules+'\n\n'+extra;
  return {rules:combined,rulesVersion:editing.version,rulesHash:digest(Buffer.from(combined))};
}

function pending(id:string){
  const n=get('canvas_nodes',id);
  const task=n?.data.edit;
  if(n&&!n.deleted_at&&task?.state==='running'&&(task.target??task.id)===id&&n.canvas_id===task.canvas)return n;
}
function change(id:string,patch:Partial<EditRecord>){
  const n=pending(id);
  if(n)update('canvas_nodes',id,{data:{...n.data,edit:{...n.data.edit!,...patch}}},'editing');
}
function title(canvas_id:string,base:string){
  const used=new Set(activeNodes({canvas_id}).map(n=>n.title));
  let i=1;
  while(used.has(base+' '+i))i++;
  return base+' '+i;
}
function place(canvas_id:string,x:number,y:number){
  const nodes=activeNodes({canvas_id});
  while(nodes.some(n=>n.x<x+360&&n.x+n.w>x-40&&n.y<y+260&&n.y+n.h>y-40))y+=280;
  return {canvas_id,x,y,w:320,h:220};
}

export function startEdit(raw:unknown){
  const parsed=request.safeParse(raw);
  if(!parsed.success)throw conflict('请核对剪辑要求、秒数和素材');
  const b=parsed.data, id=b.target;
  const card=get('canvas_nodes',id);
  if(!card||card.deleted_at||card.type!=='edit'||card.canvas_id!==b.canvas)throw conflict('剪辑节点不可用');
  const {edit:previous,editDraft:draft,editHistory=[]}=card.data;
  const old=[previous,...editHistory].find(e=>e?.id===b.id);
  if(old){
    if(old.template!==b.template||old.prompt!==b.prompt||old.seconds!==b.seconds||old.optimize!==b.optimize||old.previous!==b.previous||
      JSON.stringify(old.notes)!==JSON.stringify(b.notes)||old.sources.length!==b.sources.length||
      old.sources.some((s,i)=>s.file!==b.sources[i].file||s.node!==b.sources[i].node))throw conflict('剪辑请求已变化');
    return {id};
  }
  if(previous?.state==='running'||previous?.id!==b.previous||draft?.prompt.trim()!==b.prompt||
    draft.template!==b.template||draft.optimize!==b.optimize||(draft.duration===''?null:Number(draft.duration))!==b.seconds)
    throw conflict('剪辑请求已变化');
  const host=getHost()?.editing;
  if(!host)throw conflict('当前工作台尚未连接剪辑服务');
  const canvas=get('canvases',b.canvas);
  if(!canvas||canvas.deleted_at)throw conflict('画布已不可用');
  const canvas_id=b.canvas, nodes=activeNodes({canvas_id});
  if(nodes.some(n=>n.data.edit?.id===b.id||n.data.editHistory?.some(e=>e.id===b.id)))throw conflict('剪辑请求已变化');
  const edges=list('canvas_edges',{canvas_id});
  const media=canvasMedia(nodes,edges,list('takes'),list('shots'),fileAvailable);
  const linked=editInputs(id,edges,new Map(nodes.map(n=>[n.id,n])),media,file=>get('files',file)?.sha256??undefined);
  if(!b.prompt&&!linked.notes.length&&!b.template)throw conflict('填写剪辑要求或连接文本');
  if(linked.invalid||JSON.stringify(linked.sources)!==JSON.stringify(b.sources)||JSON.stringify(linked.notes)!==JSON.stringify(b.notes))
    throw conflict('素材已变化或不可读，请重新选择');
  const sources=b.sources.map(({node,file})=>{
    const n=nodes.find(x=>x.id===node),m=media.available.get(node),f=get('files',file);
    if(!n||!m||m.file!==file||!f?.mime.startsWith(m.type+'/')||!f.sha256||!fileAvailable(file))
      throw conflict('素材已变化或不可读，请重新选择');
    if(b.template==='still'&&m.type!=='image')throw conflict('静态粗剪只用图片，请切换到普通剪辑');
    return {node,file,media:m.type,sha256:f.sha256,title:n.title};
  });
  if(b.template==='still'&&b.seconds!==null&&b.seconds*24<sources.length)throw conflict('每张图片至少需要一帧');
  const {rules,rulesVersion,rulesHash}=directive(b.template);
  const snapshot:EditRecord={...b,sources,rulesVersion,rulesHash,stage:'读取素材',state:'running'};
  if(host.accept(structuredClone(snapshot))!==true)throw conflict('剪辑授权未确认');
  update('canvas_nodes',id,{data:{...card.data,edit:snapshot,
    editHistory:previous?[previous,...editHistory]:editHistory}},'editing');
  active.add(id);
  const progress=(stage:EditStage)=>{if(editStages.includes(stage))change(id,{stage});};
  void (async()=>{
    try{
      const sameFiles=previous?.sources.length===sources.length&&previous.template===b.template&&previous.sources.every((s,i)=>s.node===sources[i].node&&s.sha256===sources[i].sha256);
      const output=await host.run({snapshot:structuredClone(snapshot),rules,prior:sameFiles?previous?.review:undefined},progress);
      await finish(snapshot,output);
    }catch{change(id,{stage:'待核对'});}
    finally{active.delete(id);}
  })();
  return {id};
}

export async function checkEdit(id:string){
  const task=pending(id)?.data.edit,host=getHost()?.editing;
  if(task&&!active.has(id)&&host){
    active.add(id);
    try{
      const result=await host.lookup(structuredClone(task));
      if(result?.state==='done')await finish(task,result.output);
      else if(result?.state==='failed')change(id,{state:'failed'});
      else if(!result)change(id,{stage:'待核对'});
      else if(task.stage==='待核对')change(id,{stage:'处理中…'});
    }catch{change(id,{stage:'待核对'});}
    finally{active.delete(id);}
  }
  return {state:get('canvas_nodes',id)?.data.edit?.state};
}

const run=promisify(execFile);
async function probe(path:string){
  const {stdout,stderr}=await run('ffprobe',['-v','error','-show_entries','stream=codec_type,duration,avg_frame_rate,nb_frames,start_time','-of','json',path]);
  if(stderr)throw Error();
  const streams=JSON.parse(stdout).streams;
  return {video:streams.find((s:{codec_type:string})=>s.codec_type==='video'),audio:streams.find((s:{codec_type:string})=>s.codec_type==='audio')};
}
export function checkTimeline(edit:EditRecord,review:EditReview,lengths:Map<string,number>){
  let frames=0,previous=0;
  const seen=new Set<string>();
  const stills=new Set(edit.sources.filter(s=>s.media==='image').map(s=>s.node));
  if(edit.template==='still'&&review.cuts.length!==edit.sources.length)throw Error();
  for(const [i,cut] of review.cuts.entries()){
    if(edit.template==='still'&&(!stills.has(cut.node)||cut.node!==edit.sources[i].node||cut.overlap))throw Error();
    const length=cut.end-cut.start;
    if((stills.has(cut.node)?cut.start!==0:cut.end>(lengths.get(cut.node)??0))||length<=previous+cut.overlap)throw Error();
    frames+=length-cut.overlap;
    previous=cut.overlap;
    seen.add(cut.node);
  }
  if(previous||edit.sources.some(s=>!seen.has(s.node))||(edit.seconds!==null&&frames!==edit.seconds*24))throw Error();
  return frames;
}

async function finish(edit:EditRecord,{clip,review:raw}:Output){
  const target=edit.target??edit.id;
  if(pending(target)?.data.edit?.id!==edit.id)return;
  const review=report.parse(raw), last=review.revisions.at(-1)!;
  if(!Buffer.isBuffer(clip)||clip.toString('ascii',4,8)!=='ftyp'||digest(clip)!==review.sha256||last.sha256!==review.sha256||
    (!edit.optimize&&review.revisions.length>1))throw Error();
  const lengths=new Map<string,number>();
  let sound=false;
  for(const s of edit.sources){
    const f=get('files',s.file);
    if(!f||f.deleted_at||f.sha256!==s.sha256||!fileAvailable(s.file))throw Error();
    const sourcePath=join(FILES_DIR,f.path);
    if(await fileDigest(sourcePath)!==s.sha256)throw Error();
    if(s.media==='image'){
      await run('ffmpeg',['-v','error','-xerror','-i',sourcePath,'-map','0:v:0','-frames:v','1','-f','null','-']);
      continue;
    }
    const {video,audio}=await probe(sourcePath);
    if(!(Number(video.duration)>0))throw Error();
    lengths.set(s.node,Math.round(Number(video.duration)*24));
    sound ||= !!audio;
  }
  const frames=checkTimeline(edit,review,lengths);
  const path=join(FILES_DIR,newId()+'.check.mp4');
  try{
    await writeFile(path,clip);
    const {video,audio}=await probe(path);
    if(video.avg_frame_rate!=='24/1'||Number(video.nb_frames)!==frames||!(Math.abs(video.duration*24-frames)<0.5)||
      sound!==!!audio||(audio&&!(Math.abs(audio.duration*24-frames)<=1&&Math.abs(audio.start_time-video.start_time)<=1/24)))throw Error();
    const decoded=await run('ffmpeg',['-v','error','-xerror','-i',path,'-progress','pipe:1','-fps_mode','passthrough','-f','null','-']);
    if(Number(decoded.stdout.match(/^frame=(\d+)$/gm)?.at(-1)?.slice(6))!==frames)throw Error();
  }finally{await unlink(path).catch(()=>{});}
  tx(()=>{
    const n=pending(target);
    if(!n||n.data.edit?.id!==edit.id)return;
    const pass=last.watched&&last.listened===sound&&!last.issues.length;
    const file=saveFile(clip,'剪辑.mp4','video/mp4');
    if(n.type==='edit'){
      update('canvas_nodes',target,{data:{...n.data,file:file.id,mime:file.mime,requestedDuration:edit.seconds??undefined,
        edit:{...edit,state:pass?'done':'sample',review,file:file.id}}},'editing');
      return;
    }
    // 旧版已派发的任务仍按原布局恢复。
    const output=insert('canvas_nodes',{...place(n.canvas_id,n.x+n.w+120,n.y),type:'video',title:title(n.canvas_id,pass?'剪辑成片':'剪辑样片'),
      data:{file:file.id,mime:file.mime,prompt:edit.prompt,requestedDuration:frames/24}});
    insert('canvas_edges',{canvas_id:n.canvas_id,from_id:n.id,to_id:output.id,kind:'ref',ord:0});
    change(edit.id,{state:pass?'done':'sample',review,output:output.id});
  });
}
