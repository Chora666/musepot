import { createHash } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { z } from 'zod';
import { get, list } from './db.ts';
import { fileAvailable } from './inputs.ts';
import { getHost } from './production.ts';
import { roles, shotSpec, suggest, type Analysis, type Ref } from '../shared/studio.ts';
import type { Shot, Take } from '../shared/model.ts';

const decision=z.object({
  shots:z.array(z.object({id:z.string(),uses:z.array(z.enum(roles)).nonempty(),reason:z.string().trim().min(1).max(180)})),
  settings:z.array(z.string()),environment:z.boolean()
});
export type AssociationDecision=z.infer<typeof decision>;
export type AssociationInput=ReturnType<typeof snapshot>['input'];

function reject():never {throw Object.assign(new Error('关联来源有变化，请重新分析'),{status:409});}

// Send project records as data only. Do not send unrelated assets, old prompts from other projects or nested references.
function snapshot(id:string){
  const shot=get('shots',id);
  if(!shot||shot.deleted_at)reject();
  const project=get('projects',shot.project_id);
  if(!project||project.deleted_at)reject();
  const scope={project_id:project.id};
  const all=list('shots',scope).sort((a,b)=>a.sort-b.sort);
  const scenes=list('outline_nodes',scope);
  const scene=scenes.find(x=>x.id===shot.outline_id);
  const settings=list('bible_entries',{owner_id:project.id,owner_type:'project'});
  const script=list('script_elements',scope).sort((a,b)=>a.sort-b.sort);
  const takes:Take[]=[];
  const excluded=shot.studio?.excluded??[];
  const shots=all.filter(x=>x.id===id||!excluded.includes(x.id)).map(x=>{
    const v=x.chosen?get('takes',x.chosen):undefined;
    const take=v&&v.shot_id===x.id&&!v.deleted_at&&v.status==='done'&&fileAvailable(v.file)?v:undefined;
    if(take)takes.push(take);
    return {id:x.id,scene:x.outline_id,title:x.title,shotSize:x.shot_size,camera:x.camera_move,visual:x.visual,action:x.action,dialogue:x.dialogue,transition:x.transition,prompt:x.ai_prompt,
      adopted:take&&{id:take.id,file:take.file,video:take.spec.video,prompt:take.spec.prompt}};
  });
  const input={target:id,video:shot.studio?.video!==false,overview:project.overview,story:project.story,
    scene,scenes,script,settings,shots,materials:shot.studio?.materials};
  const revision=createHash('sha256').update(JSON.stringify(input)).digest('hex');
  return {input,revision,shot,all,scene,project,takes};
}
type Snapshot=ReturnType<typeof snapshot>;
const cache=new Map<string,Analysis>();
const pending=new Map<string,Promise<Analysis>>();

function local({input,shot,all,scene}:Snapshot):AssociationDecision {
  const text=[shot.visual,shot.action,shot.ai_prompt,shot.dialogue].join(' ');
  const settings=input.settings.filter(x=>x.title?.trim()&&text.includes(x.title)&&
    !(/换装|换上|脱下|换了/.test(text)&&['character','costume'].includes(x.section)));
  return {shots:suggest({...shot,studio:{...shot.studio,mode:'智能'}},all,scene).map(l=>({...l,reason:l.reason!})),settings:settings.map(x=>x.id),environment:true};
}

async function resolve(data:Snapshot):Promise<Analysis>{
  const {input,revision,shot,all,scene,project,takes}=data;
  const host=getHost();
  const native=!!host?.associate;
  const signal=AbortSignal.timeout(30000);
  const result=decision.parse(host?.associate?await Promise.race([host.associate(input,signal),
    new Promise<never>((_,fail)=>signal.addEventListener('abort',()=>fail(signal.reason),{once:true}))]):local(data));
  if(native&&snapshot(shot.id).revision!==revision)reject();
  const ids=new Set<string>();
  for(const {id,uses} of result.shots){
    if(id===shot.id||ids.has(id)||new Set(uses).size!==uses.length||!input.shots.some(x=>x.id===id))reject();
    ids.add(id);
  }
  const target={...shot,studio:{...shot.studio,mode:'智能' as const,materials:[]}};
  const {refs}=shotSpec(target,all,takes,result.environment?scene:undefined,result.environment?project:undefined,result.shots);
  if(native&&refs.filter(r=>r.shot).length!==ids.size)reject();
  for(const id of new Set(result.settings)){
    const entry=input.settings.find(x=>x.id===id);
    if(!entry)reject();
    const file=entry.images?.find(f=>fileAvailable(f)&&get('files',f)?.mime.startsWith('image/'));
    if(file||entry.body)refs.push({name:entry.title,use:'项目设定',text:entry.body,file,poster:file,media:file?'image':undefined});
  }
  const analysis:Analysis={revision,refs,source:native?'muse':'local'};
  if(cache.size>=100)cache.delete(cache.keys().next().value!);
  cache.set(shot.id,analysis);
  return analysis;
}

export async function analyze(id:string,refresh:boolean){
  const data=snapshot(id);
  const old=cache.get(id);
  const inFlight=pending.get(data.revision);
  if(inFlight)return inFlight;
  if(!refresh&&old?.revision===data.revision&&old.source===(getHost()?.associate?'muse':'local'))return old;
  cache.delete(id);
  const task=resolve(data);
  pending.set(data.revision,task);
  try{return await task;}finally{pending.delete(data.revision);}
}

// Canvas reads must never launch a new background task.
export function currentReferences(shot:Shot){
  const result=cache.get(shot.id);
  if(result&&(!shot.studio?.mode||shot.studio.mode==='智能')&&snapshot(shot.id).revision===result.revision)
    return [...result.refs,...materials(shot)];
}
function materials(shot:Shot):Ref[]{
  return (shot.studio?.materials??[]).map(m=>({name:m.name,file:m.file,poster:m.file,use:'参考图'}));
}

export function verifyAnalysis(id:string,revision:string,refs:Ref[]){
  const {shot,revision:current}=snapshot(id);
  const result=cache.get(id);
  if(current!==revision||result?.revision!==revision||(shot.studio?.mode??'智能')!=='智能')reject();
  const available=[...result.refs,...materials(shot)];
  let i=0;
  for(const {mention,...ref} of refs){
    while(i<available.length&&!isDeepStrictEqual(JSON.parse(JSON.stringify(available[i])),ref))i++;
    if(i++>=available.length)reject();
  }
}
