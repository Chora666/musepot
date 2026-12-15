import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { isDeepStrictEqual, promisify } from 'node:util';
import { directorEvidenceComplete, takeEvidenceComplete } from '../../tools/video-workbench.mjs';
import { unavailable, type Features, defaultQuote, type UsageKind, type Quote, type Options } from '../shared/longVideo.ts';
import type { Take } from '../shared/model.ts';
import type { Spec } from '../shared/studio.ts';
import type { runAi } from './ai.ts';
import { FILES_DIR, get, list, tx, update } from './db.ts';
import { saveFile } from './files.ts';
import { trackMentions } from './inputs.ts';
import { planVideo } from './longVideo.ts';

type Plan=Awaited<ReturnType<typeof planVideo>>;
type Source={shot?:string;node?:string;canvas?:string;chat?:string;original?:Spec};
type Grant={authorizationId:string;limits:Plan['snapshot']['limits']};
type Timing={seconds:number;targetFrames:number;durationReason:string};
type Output={jpg:Buffer;clip?:Buffer;review?:{
  timeline:Parameters<typeof takeEvidenceComplete>[0];report:Parameters<typeof takeEvidenceComplete>[1];
}};
const stages=['规划中','生成中','剪辑中','审片中','优化中'] as const;
type Stage=typeof stages[number];

// Bound by the workspace server. accept only reads an existing, request-bound grant.
export interface ProductionHost {
  editing?:import('./editing.ts').EditingHost;
  features?:Features;
  quote?(kind:UsageKind):Quote;
  productionStatus?(id:string,checkpoint?:Take['checkpoint']):Promise<{status:'running';stage?:Stage;artifacts?:string[]}|{status:'failed'}|{status:'done';output:Output}|null>;
  accept(input:{id:string;quote:Quote;spec:Spec;source:Source;plan?:Plan['snapshot'];version?:string}):Grant|null;
  plan?(id:string,directive:Plan['directive']):Promise<Timing>;
  produce(input:{task:Take;grant:Grant;directive?:Plan['directive']},progress:(stage:Stage,artifacts?:string[])=>void):Promise<Output>;
  write?:typeof runAi;
  writeImages?:boolean;
  /** Read-only project analysis. No media generation or writes. */
  associate?(input:import('./associations.ts').AssociationInput,signal:AbortSignal):Promise<import('./associations.ts').AssociationDecision>;
  /** 侧栏 Muse 对话：问答与委托按可用能力分流，只回文字、候选和可选的生成提议；对话本身不派发媒体生成。见 docs/generation-api.md「侧栏对话」 */
  summarize?:import('./chatMemory.ts').Summarize;
  answer?(input:ChatInput,attachment?:ReadAttachment):Promise<ChatReply>;
  chat?(input:ChatInput,progress:(stage:ChatStage)=>void,read?:import('./workspaceAgent.ts').ReadAgent,attachment?:ReadAttachment):Promise<ChatReply>;
  /** 只查原任务，不重新派发。未知任务返回 null */
  chatStatus?(taskId:string):Promise<{status:'running';stage?:ChatStage}|{status:'done';reply:ChatReply}|{status:'failed'}|null>;
}
export const chatStages=['已收到','看参考','写回复'] as const;
export type ChatStage=typeof chatStages[number];
/** proposal 只是提议：用户在确认卡上选定并确认后，才由工作台走 /api/takes/render 派发一次 */
export type ChatReply={plan?:import('../shared/workspaceAgent.ts').AgentPlan;target?:import('../shared/workspaceAgent.ts').Target;edit?:import('../shared/editing.ts').EditProposal;text:string;candidates:{label:string;text:string}[];
  proposal?:{prompt:string;seconds:number|null;aspect:string;refs:number[]}};
/** 委托内容顺序：可信控制信息 → 规则正文 → 创作数据 */
export type ReadAttachment=(id:string)=>AsyncIterable<Uint8Array>;
export type ChatInput={
  agent?: ReturnType<typeof import('./workspaceAgent.ts').instruction>;
  control:{requestId:string;taskId:string;conversationId:string;mode:import('../shared/model.ts').ChatMode;writeBack:'candidates'};
  /** 聊天模式为 null；长视频模式只含共同规则和唯一选定模式的全文，由服务端从校验过的规则包读取 */
  rules:null|{version:string;mode:'long-take'|'director';files:Record<string,string>};
  data:{memory?:import('./chatMemory.ts').Summary;context?:import('../shared/workspaceAgent.ts').Context;text:string;refs:import('../shared/model.ts').ChatRef[];history:{role:'user'|'muse';text:string}[]};
};
let host:ProductionHost|undefined;
export function installHost(service:ProductionHost){host=service;}
export function getHost(){return host;}
function reject(message:string):never {throw Object.assign(new Error(message),{status:409});}

export function features():Features {
  if(!host)return {};
  return {...host.features,autoDuration:!!host.plan&&host.features?.autoDuration!==false,taskLookup:!!host.productionStatus};
}

// Only opaque, task-local artifact IDs. The actual materials stay with the host.
function rememberStage(id:string,stage:Stage,artifacts?:string[]) {
  const task=get('takes',id);
  if(!stages.includes(stage)||task?.status!=='running')return;
  const prior=task.checkpoint?.artifacts??[];
  const ids=[...new Set([...prior,...(Array.isArray(artifacts)?artifacts:[]).filter(s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(s))])].slice(0,128);
  if(task.stage===stage&&task.checkpoint?.stage===stage&&ids.length===prior.length)return;
  update('takes',id,{stage,checkpoint:{stage,artifacts:ids,at:Date.now()}});
}

export function usage(kind:UsageKind):Quote {
  const cap=defaultQuote(kind);
  if(!host?.quote)return cap;
  const {images,videos,retakes,maxClipSeconds,fee}=host.quote(kind);
  if(![images,videos,retakes].every(n=>Number.isSafeInteger(n)&&n>=0)||videos>cap.videos||
    retakes>videos||retakes>cap.retakes||(kind!=='long'&&images>cap.images)||
    !Number.isFinite(maxClipSeconds)||maxClipSeconds<=0||maxClipSeconds>cap.maxClipSeconds||
    (fee!==null&&(typeof fee!=='string'||!fee.trim())))reject('无法核对用量，请刷新');
  return {images,videos,retakes,maxClipSeconds,fee};
}

export async function prepareProduction(id:string,spec:Spec,options:Options|undefined,source:Source,shown?:Quote) {
  const plan=options===undefined?undefined:await planVideo({...source,spec,options});
  const service=host;
  if(!service)reject('生成服务未连接，请检查 Muse 工作台连接');
  if(plan?.snapshot.seconds===null&&!service.plan)reject('当前服务不支持自动时长');
  if(unavailable(features(),spec.video,!!plan,spec.seconds==null,options?.mode))reject('当前工作台不支持此生成方式');
  const kind=plan?'long':spec.video?'video':'image';
  const quote=usage(kind);
  if(!isDeepStrictEqual(shown??defaultQuote(kind),quote))reject('用量或费用已变化，请重新确认');
  const approval=service.accept(structuredClone({id,quote,spec,source,plan:plan?.snapshot,version:plan?.version}));
  if(!approval?.authorizationId)reject('请先在 Muse 确认本次生成的用量与权限');
  const grant=structuredClone(approval);
  const {videos,images,maxClipSeconds,retakes}=grant.limits;
  if(videos>quote.videos||images>quote.images||retakes>quote.retakes||maxClipSeconds>quote.maxClipSeconds)
    reject('授权超出确认范围，请重新确认');
  if(![videos,images,retakes].every(n=>Number.isSafeInteger(n)&&n>=0)||retakes>videos||
    (spec.video?(!Number.isFinite(maxClipSeconds)||maxClipSeconds<=0||!videos||
      (plan?maxClipSeconds>10||videos<(plan.segments??2):(spec.seconds??0)>maxClipSeconds)):!images))
    reject('本次用量上限不足，请调整时长或授权');
  if(plan&&spec.seconds!=null&&videos*maxClipSeconds-(videos-1)*0.5<spec.seconds)
    reject('本次用量不足以覆盖剪辑损耗');
  return async (task:Take)=>{
    const progress=(stage:Stage,artifacts?:string[])=>rememberStage(id,stage,artifacts);
    try {
      let directive;
      if(plan){
        const timing=plan.snapshot.seconds===null?await service.plan!(id,structuredClone(plan.directive)):undefined;
        const frozen=timing?{seconds:timing.seconds,targetFrames:timing.targetFrames,durationReason:timing.durationReason}:{};
        directive=await plan.produce({...frozen,requestId:id,authorizationId:grant.authorizationId,limits:grant.limits});
        if(!directive)throw Error();
        const {targetFrames,fps}=directive.snapshot;
        if(directive.snapshot.seconds>plan.maxSeconds||videos*maxClipSeconds*fps-(videos-1)*fps/2<targetFrames)throw Error();
        const {seconds,requiredEvents}=directive.snapshot;
        update('takes',id,{expected:{seconds,targetFrames,fps,version:directive.version,requiredEvents}});
      }
      const result=await service.produce(structuredClone({task,grant,directive:directive??undefined}),progress)
        .catch(error=>{
          if(!service.productionStatus)throw error;
          interrupt(id);
          return null;
        });
      if(result)await deliver(get('takes',id)!,result);
    }catch{fail(id);}
  };
}

function fail(id:string){
  if(get('takes',id)?.status==='running')update('takes',id,{status:'failed',stage:'制作或交付检查未通过'});
}

// 仅在读取中断任务时核对原生任务。未知时保留占位，避免新请求重复消耗。
const interrupted=new Map<string,number>();
function interrupt(id:string){
  interrupted.set(id,0);
  update('takes',id,{stage:'等待核对原任务'});
}
export function markInterrupted(){
  for(const task of list('takes',{status:'running'}))interrupt(task.id);
}

export async function checkInterrupted(id:string){
  const next=interrupted.get(id);
  if(next===undefined||Date.now()<next||!host?.productionStatus)return;
  const task=get('takes',id);
  if(!task||task.deleted_at||task.status!=='running'){interrupted.delete(id);return;}
  interrupted.set(id,Infinity);
  try{
    const result=await host.productionStatus(id,task.checkpoint??undefined);
    if(!result||result.status==='running'){
      const stage=result?.stage&&stages.includes(result.stage)?result.stage:'等待核对原任务';
      if(stage!=='等待核对原任务')rememberStage(id,stage,result?.artifacts);
      else if(task.stage!==stage)update('takes',id,{stage});
      return;
    }
    interrupted.delete(id);
    if(result.status==='failed')fail(id);
    else await deliver(task,result.output).catch(()=>fail(id));
  }catch{
    // 查询失败不代表原任务失败，等待下次读取。
  }finally{
    if(interrupted.has(id))interrupted.set(id,Date.now()+3000);
  }
}

async function deliver(task:Take,{jpg,clip,review}:Output){
  const {id,spec,options,expected}=task;
  if(task.status!=='running'||task.deleted_at)return;
  if(options&&!expected)throw Error();
  let actual_seconds:number|undefined;
  if(!jpg?.length||jpg.readUInt16BE()!==0xffd8||!!clip!==spec.video)throw Error();
  const still=join(FILES_DIR,id+'.check.jpg');
  try {
    await writeFile(still,jpg);
    await promisify(execFile)('ffmpeg',['-v','error','-xerror','-i',still,'-frames:v','1','-f','null','-']);
  }finally{await unlink(still).catch(()=>{});}
  let delivery:Take['delivery'];
  if(clip){
    if(clip.toString('ascii',4,8)!=='ftyp')throw Error();
    const path=join(FILES_DIR,id+'.check.mp4');
    try {
      await writeFile(path,clip);
      const {stdout,stderr}=await promisify(execFile)('ffprobe',['-v','error','-select_streams','v:0','-count_frames',
        '-show_entries','stream=nb_read_frames,avg_frame_rate,duration','-of','json',path]);
      const stream=JSON.parse(stdout).streams[0];
      if(stderr.trim()||!(Number(stream.nb_read_frames)>0))throw Error();
      actual_seconds=Number(stream.duration);
      if(!Number.isFinite(actual_seconds)||actual_seconds<=0)throw Error();
      if(options&&expected){
        const snapshot={...expected,mode:options.mode,autoOptimize:options.autoOptimize};
        const {version}=expected;
        const sha256=createHash('sha256').update(clip).digest('hex');
        const {timeline,report}=review!;
        const check=snapshot.mode==='director'?directorEvidenceComplete:takeEvidenceComplete;
        if((snapshot.mode==='director'&&JSON.stringify(timeline.events)!==JSON.stringify(snapshot.requiredEvents))||timeline.sha256!==sha256||timeline.fps!==snapshot.fps||timeline.targetFrames!==snapshot.targetFrames||
          timeline.autoOptimize!==snapshot.autoOptimize||Number(stream.nb_read_frames)!==snapshot.targetFrames||
          stream.avg_frame_rate!==snapshot.fps+'/1'||!(Math.abs(Number(stream.duration)-snapshot.seconds)<1/snapshot.fps)||
          !check(timeline,report))throw Error();
        delivery={seconds:snapshot.seconds,frames:snapshot.targetFrames,sha256,version,revision:timeline.revision};
      }
    }finally{await unlink(path).catch(()=>{});}
  }
  tx(()=>{
    const row=get('takes',id);
    if(!row||row.status!=='running'||row.deleted_at)return;
    const poster=saveFile(jpg,spec.label+'.jpg','image/jpeg');
    const file=clip?saveFile(clip,spec.label+'.mp4','video/mp4'):poster;
    const remap=task.node_id&&trackMentions(task.node_id,true);
    update('takes',id,{status:'done',stage:'已完成',actual_seconds,delivery,file:file.id,poster:poster.id});
    if(remap)remap();
  });
}
