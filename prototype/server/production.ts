import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { directorEvidenceComplete, takeEvidenceComplete } from '../../tools/video-workbench.mjs';
import type { Options } from '../shared/longVideo.ts';
import type { Take } from '../shared/model.ts';
import type { Spec } from '../shared/studio.ts';
import type { runAi } from './ai.ts';
import { FILES_DIR, get, tx, update } from './db.ts';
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
  accept(input:{id:string;spec:Spec;source:Source;plan?:Plan['snapshot'];version?:string}):Grant|null;
  plan?(id:string,directive:Plan['directive']):Promise<Timing>;
  produce(input:{task:Take;grant:Grant;directive?:Plan['directive']},progress:(stage:Stage)=>void):Promise<Output>;
  write?:typeof runAi;
  /** 侧栏 Muse 对话：一条消息对应一个后台任务，只回文字、候选和可选的生成提议；对话任务本身不生成、不消费。见 docs/generation-api.md「侧栏对话」 */
  chat?(input:ChatInput,progress:(stage:ChatStage)=>void):Promise<ChatReply>;
  /** 只查原任务，不重新派发。未知任务返回 null */
  chatStatus?(taskId:string):Promise<{status:'running';stage?:ChatStage}|{status:'done';reply:ChatReply}|{status:'failed'}|null>;
}
export const chatStages=['已收到','看参考','写回复'] as const;
export type ChatStage=typeof chatStages[number];
/** proposal 只是提议：用户在确认卡上选定并确认后，才由工作台走 /api/takes/render 派发一次 */
export type ChatReply={text:string;candidates:{label:string;text:string}[];
  proposal?:{prompt:string;seconds:number|null;aspect:string;refs:number[]}};
/** 委托内容顺序：可信控制信息 → 规则正文 → 创作数据 */
export type ChatInput={
  control:{requestId:string;taskId:string;conversationId:string;mode:import('../shared/model.ts').ChatMode;writeBack:'candidates'};
  /** 聊天模式为 null；长视频模式只含共同规则和唯一选定模式的全文，由服务端从校验过的规则包读取 */
  rules:null|{version:string;mode:'long-take'|'director';files:Record<string,string>};
  data:{text:string;refs:import('../shared/model.ts').ChatRef[];history:{role:'user'|'muse';text:string}[]};
};
let host:ProductionHost|undefined;
export function installHost(service:ProductionHost){host=service;}
export function getHost(){return host;}
function reject(message:string):never {throw Object.assign(new Error(message),{status:409});}

export async function prepareProduction(id:string,spec:Spec,options:Options|undefined,source:Source) {
  const plan=options===undefined?undefined:await planVideo({...source,spec,options});
  const service=host;
  if(!service)reject('生成服务未连接，请检查 Muse 工作台连接');
  if(plan?.snapshot.seconds===null&&!service.plan)reject('当前服务不支持自动时长');
  const approval=service.accept(structuredClone({id,spec,source,plan:plan?.snapshot,version:plan?.version}));
  if(!approval?.authorizationId)reject('请先在 Muse 确认本次生成的用量与权限');
  const grant=structuredClone(approval);
  const {videos,images,maxClipSeconds,retakes}=grant.limits;
  if(![videos,images,retakes].every(n=>Number.isSafeInteger(n)&&n>=0)||retakes>videos||
    (spec.video?(!Number.isFinite(maxClipSeconds)||maxClipSeconds<=0||!videos||
      (plan?maxClipSeconds>10||videos<(plan.segments??2):(spec.seconds??0)>maxClipSeconds)):!images))
    reject('本次用量上限不足，请调整时长或授权');
  if(plan&&spec.seconds!=null&&videos*maxClipSeconds-(videos-1)*0.5<spec.seconds)
    reject('本次用量不足以覆盖剪辑损耗');
  return async (task:Take)=>{
    const progress=(stage:Stage)=>{
      if(stages.includes(stage)&&get('takes',id)?.status==='running')update('takes',id,{stage});
    };
    try {
      let directive;
      if(plan){
        const timing=plan.snapshot.seconds===null?await service.plan!(id,structuredClone(plan.directive)):undefined;
        const frozen=timing?{seconds:timing.seconds,targetFrames:timing.targetFrames,durationReason:timing.durationReason}:{};
        directive=await plan.produce({...frozen,requestId:id,authorizationId:grant.authorizationId,limits:grant.limits});
        if(!directive)throw Error();
        const {targetFrames,fps}=directive.snapshot;
        if(directive.snapshot.seconds>plan.maxSeconds||videos*maxClipSeconds*fps-(videos-1)*fps/2<targetFrames)throw Error();
      }
      const result=await service.produce(structuredClone({task,grant,directive:directive??undefined}),progress);
      const {jpg,clip,review}=result;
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
          if(directive){
            const {snapshot,version}=directive;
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
        update('takes',id,{status:'done',stage:'已完成',delivery,file:file.id,poster:poster.id});
        if(remap)remap();
      });
    }catch{
      if(get('takes',id)?.status==='running')update('takes',id,{status:'failed',stage:'制作或交付检查未通过'});
    }
  };
}
