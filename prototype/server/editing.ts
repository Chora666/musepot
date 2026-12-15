import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { readFileSync } from 'node:fs';
import { writeFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { canvasMedia } from '../shared/canvasInputs.ts';
import { editStages, type EditRecord, type EditReview, type EditStage } from '../shared/editing.ts';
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
  id:z.uuid(),canvas:key,prompt:z.string().trim().min(1).max(4000),optimize:z.boolean(),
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
function directive(){
  const {editing}=JSON.parse(readFileSync(new URL('../../version.json',import.meta.url),'utf8'));
  const file='skills/musepot-editor/SKILL.md';
  const rules=readFileSync(new URL('../../'+file,import.meta.url),'utf8').trim();
  if(editing?.file!==file||editing.delivery!=='workbench-inline'||editing.version!=='1.0.0'||
    digest(Buffer.from(rules))!==editing.sha256)throw conflict('剪辑规则版本不一致');
  return {rules,rulesVersion:editing.version,rulesHash:editing.sha256};
}

function pending(id:string){
  const n=get('canvas_nodes',id);
  if(n&&!n.deleted_at&&n.data.edit?.id===id&&n.data.edit.state==='running'&&n.canvas_id===n.data.edit.canvas)return n;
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
  const b=parsed.data, id=b.id;
  const old=get('canvas_nodes',id);
  if(old){
    const e=old.data.edit;
    if(old.deleted_at||e?.id!==id||e.canvas!==b.canvas||e.prompt!==b.prompt||e.seconds!==b.seconds||
      e.optimize!==b.optimize||e.previous!==b.previous||e.sources.length!==b.sources.length||
      e.sources.some((s,i)=>s.file!==b.sources[i].file||s.node!==b.sources[i].node))throw conflict('剪辑请求已变化');
    return {id};
  }
  const host=getHost()?.editing;
  if(!host)throw conflict('当前工作台尚未连接剪辑服务');
  const canvas=get('canvases',b.canvas);
  if(!canvas||canvas.deleted_at)throw conflict('画布已不可用');
  const canvas_id=b.canvas, nodes=activeNodes({canvas_id});
  const media=canvasMedia(nodes,list('canvas_edges',{canvas_id}),list('takes'),list('shots'),fileAvailable);
  const sources=b.sources.map(({node,file})=>{
    const n=nodes.find(x=>x.id===node),m=media.available.get(node),f=get('files',file);
    if(!n||m?.type!=='video'||m.file!==file||!f?.mime.startsWith('video/')||!f.sha256||!fileAvailable(file))
      throw conflict('素材已变化或不可读，请重新选择');
    return {node,file,sha256:f.sha256,title:n.title};
  });
  if(new Set(sources.map(s=>s.sha256)).size!==sources.length)throw conflict('同一视频只需选择一次');
  const previous=nodes.find(n=>n.id===b.previous)?.data.edit;
  if(b.previous&&(!previous||previous.id!==b.previous||previous.state==='running'))throw conflict('请核对上版剪辑');
  const {rules,rulesVersion,rulesHash}=directive();
  const snapshot:EditRecord={...b,sources,rulesVersion,rulesHash,stage:'读取素材',state:'running'};
  if(host.accept(structuredClone(snapshot))!==true)throw conflict('剪辑授权未确认');
  tx(()=>{
    const inputs=nodes.filter(n=>sources.some(s=>s.node===n.id));
    const box=place(canvas_id,Math.max(...inputs.map(n=>n.x+n.w))+120,Math.min(...inputs.map(n=>n.y)));
    insert('canvas_nodes',{...box,id,title:title(canvas_id,'智能剪辑'),type:'text',data:{text:b.prompt,edit:snapshot}},'editing');
    sources.forEach((s,ord)=>insert('canvas_edges',{canvas_id,from_id:s.node,to_id:id,kind:'ref',ord}));
  });
  active.add(id);
  const progress=(stage:EditStage)=>{if(editStages.includes(stage))change(id,{stage});};
  void (async()=>{
    try{
      const sameFiles=previous?.sources.length===sources.length&&previous.sources.every(s=>sources.some(x=>x.node===s.node&&x.sha256===s.sha256));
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
  for(const cut of review.cuts){
    const length=cut.end-cut.start;
    if(cut.end>(lengths.get(cut.node)??0)||length<=previous+cut.overlap)throw Error();
    frames+=length-cut.overlap;
    previous=cut.overlap;
    seen.add(cut.node);
  }
  if(previous||edit.sources.some(s=>!seen.has(s.node))||(edit.seconds!==null&&frames!==edit.seconds*24))throw Error();
  return frames;
}

async function finish(edit:EditRecord,{clip,review:raw}:Output){
  if(!pending(edit.id))return;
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
      (sound&&!audio)||(audio&&!(Math.abs(audio.duration*24-frames)<=1&&Math.abs(audio.start_time-video.start_time)<=1/24)))throw Error();
    const decoded=await run('ffmpeg',['-v','error','-xerror','-i',path,'-progress','pipe:1','-fps_mode','passthrough','-f','null','-']);
    if(Number(decoded.stdout.match(/^frame=(\d+)$/gm)?.at(-1)?.slice(6))!==frames)throw Error();
  }finally{await unlink(path).catch(()=>{});}
  tx(()=>{
    const n=pending(edit.id);
    if(!n)return;
    const pass=last.watched&&(!sound||last.listened)&&!last.issues.length;
    const file=saveFile(clip,'剪辑.mp4','video/mp4');
    const output=insert('canvas_nodes',{...place(n.canvas_id,n.x+n.w+120,n.y),type:'video',title:title(n.canvas_id,pass?'剪辑成片':'剪辑样片'),
      data:{file:file.id,mime:file.mime,prompt:edit.prompt,requestedDuration:frames/24}});
    insert('canvas_edges',{canvas_id:n.canvas_id,from_id:n.id,to_id:output.id,kind:'ref',ord:0});
    change(edit.id,{state:pass?'done':'sample',review,output:output.id});
  });
}
