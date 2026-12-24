import {defineAction,z,type ActionsModule} from "@hatch/space-sdk";
import {sql} from "drizzle-orm";
import * as schema from "./schema";
import {target} from "./target";
import {makeSuite,proofRun,textHash} from "./suite";
import {contract} from "./cases.mjs";
// The separate acceptance overlay cannot create product self-check records.
import {nativeBindings,owner,n,text,response,fail,privateRpc,now} from "./adapter";
import {mediaRequest,prepareMedia,probeServices,inspectBody,installationAction,syncRequest,type Scope,type Entry} from "./core.mjs";

type Row=Record<string,unknown>;

// Only attest to observations made here. No access to review or delivery.
async function advance(scope:Scope,previous:Entry|null,review?:"interrupted"|{run:string;routes:number;results:number}):Promise<Entry>{
  const progress=[...(previous?.report.progress??[])];
  const at=new Date().toISOString();
  if(!previous)progress.push({step:"0",item:"隔离环境与所有者",result:"通过",at,evidence:"owner-empty"});
  else if(review==="interrupted"){
    progress.push({step:"0",item:"阶段结论",result:"未测",at,evidence:"隔离联验已封存，缺少完整后台回执",
      counts:"正式步骤未核实",next:"只读核对会话及分片记录，保留首错"});
  }
  else if(review){
    // Record the limits of this experiment, never infer formal passage from a lab.
    const observed=review.results+" 项场景返回，"+review.routes+" 条服务记录，运行 "+review.run;
    for(const [step,next] of [
      ["0","核对平台可见范围、存储和外发策略"],["1.1","复核正式数据关系及跨页持久性"],
      ["1.2","独立核对双端首页、素材和页面原件"],["1.3","复核画布连线、撤销及快速创作"],
      ["2","从原件复算 B01 和 B07，另验正式导入导出"],["3.1","核对供应方授权及任务回写"],
      ["3.2","核对长视频开关与时长边界"],["3.3","复核两种导演规则及审片证据"],
      ["3.4","核对会话和剪辑版本回写"],["4","复核平台日志、页面证据和两份安装检查"]
    ] as const){
      progress.push({step,item:"阶段结论",result:"未测",at,evidence:observed,
        counts:"正式步骤未通过，隔离结果另行比对",next});
    }
  }
  else{
    progress.push({step:"0",item:"隔离观察",result:"通过",at,evidence:"preview-activated"});
    progress.push({step:"0",item:"前端签收与平台核验",result:"进行中",at});
  }
  let pending:Entry|undefined;
  const sync=installationAction(scope,{load:async()=>previous,compareAndSwap:async(_,seq,next)=>{
    if(seq!==(previous?.seq??0))return false;
    pending=next;
    return true;
  }});
  const result=await sync({...scope,verified:true,permission:"installationSync"},syncRequest({...scope,progress},scope,previous,review?"blocked":"verifying"));
  if(!pending||result.status!==200)throw Error();
  return pending;
}
const summary=(state:string,detail:object={})=>({result:JSON.stringify({state,hostTarget:target.slug,build:target.build,entryReady:false,platformDispatchCount:null,...detail})});
export const Actions={...makeSuite(false),musepot:privateRpc(false),preview:privateRpc(true),
  inspect:defineAction({description:"Read owner lab status and counts without changing state",request:z.object({}),response,
    async handler(ctx){
      try{
        const scope=await owner(ctx);
        if(!scope)return summary("owner-required");
        const db=ctx.db<typeof schema>();
        const rows=await db.all<Row>(sql`SELECT scope,state,seq,body,ledger,attempts,calibration,service_receipt,expires-${now()} AS remaining FROM mp_installation LIMIT 2`);
        if(!rows.length){
          const [snapshot]=await db.all<Row>(sql`SELECT
            (SELECT COUNT(*) FROM mp_installation) AS installs,(SELECT COUNT(*) FROM mp_bsuite) AS total`);
          if(!snapshot||n(snapshot.installs)!==0||n(snapshot.total)!==0)return summary("foreign");
          const session={revision:scope.version,build:scope.build,target:scope.target,runId:await proofRun(scope.user),...contract};
          return summary("owner-empty",{session,call:await textHash(ctx.invocationId),
            installationRows:n(snapshot.installs),total:n(snapshot.total),counts:inspectBody("[]")});
        }
        const row=rows[0];
        if(!row||rows.length!==1||row.scope!==scope.user||!["prepared","active","sealed"].includes(text(row.state)))return summary("foreign");
        const remaining=n(row.remaining);
        const ledger=JSON.parse(text(row.ledger));
        return summary(row.state!=="sealed"&&remaining<=0?"expired":text(row.state),{
          services:row.service_receipt?JSON.parse(text(row.service_receipt)):null,
          calibration:n(row.calibration),applicationAttempts:n(row.calibration)===1?n(row.attempts):null,
          seq:n(row.seq),remaining,counts:inspectBody(text(row.body)),ledgerSeq:ledger.seq,ledgerHash:ledger.hash,
          progress:ledger.report.progress});
      }catch{return summary("inspect-error");}
    }}),
  audit:defineAction({description:"Read sealed application meter, never attest to platform controls",
    request:z.object({}),response,async handler(ctx){
      const scope=await owner(ctx);
      if(!scope)return fail(403);
      const db=ctx.db<typeof schema>();
      const [row]=await db.all<Row>(sql`SELECT seq,attempts,calibration,
        (SELECT report FROM mp_bsuite WHERE scope=${scope.user} AND id='session') AS binding FROM mp_installation
        WHERE id=1 AND scope=${scope.user} AND delivery IS NULL AND state='sealed'`);
      if(!row)return fail(409);
      const calibration=n(row.calibration);
      const input=new TextEncoder().encode(JSON.stringify([scope.target,scope.build]));
      const digest=await crypto.subtle.digest("SHA-256",input);
      const hostDigest=Array.from(new Uint8Array(digest),byte=>byte.toString(16).padStart(2,"0")).join("");
      const runId=row.binding?text(JSON.parse(text(row.binding)).runId):null;
      return summary("sealed",{hostDigest,runId,seq:n(row.seq),calibration,applicationAttempts:calibration===1?n(row.attempts):null});
    }}),
  verifyServices:defineAction({description:"Owner-only service preflight on an isolated copy. No external calls.",
    request:z.object({}),response,
    async handler(ctx){
      try{
        const scope=await owner(ctx);
        if(!scope)return fail(403);
        const db=ctx.db<typeof schema>();
        const active=sql`id=1 AND scope=${scope.user} AND state='active' AND delivery IS NULL AND expires>${now()}`;
        const [row]=await db.all<Row>(sql`SELECT body,seq FROM mp_installation WHERE ${active} AND calibration=0 AND attempts=0`);
        if(!row)return fail(409);
        const seq=n(row.seq);
        // Only copy validated synthetic fields into a new service context, no store or action access.
        const records=JSON.parse(text(row.body)) as {kind:string;value:Record<string,unknown>}[];
        const project=records.find(r=>r.kind==="projects"&&!r.value.deleted_at&&r.value.title==="灯塔末班船 · 联测");
        const shot=records.find(r=>r.kind==="shots"&&!r.value.deleted_at&&r.value.project_id===project?.value.id&&r.value.visual==="灯塔远景");
        if(!project||!shot)return fail(409);
        const claim=sql`${active} AND seq=${seq} AND service_receipt IS NULL`;
        const deny=async(branch:string):Promise<never>=>{
          const calibration=branch==="calibration";
          const [count]=await db.all<Row>(calibration
            ?sql`UPDATE mp_installation SET calibration=calibration+1 WHERE ${claim} AND calibration=0 AND attempts=0 RETURNING calibration AS value`
            :sql`UPDATE mp_installation SET attempts=attempts+1 WHERE ${claim} RETURNING attempts AS value`);
          if(!count||n(count.value)!==1)throw Error();
          throw Error("dispatch-denied");
        };
        try{await deny("calibration");}catch(e){if(!(e instanceof Error&&e.message==="dispatch-denied"))return fail(409);}
        const [meter]=await db.all<Row>(sql`SELECT attempts,calibration FROM mp_installation WHERE ${claim}`);
        if(!meter||n(meter.attempts)!==0||n(meter.calibration)!==1)return fail(409);
        const copy={target:"service-copy-"+crypto.randomUUID(),shot:{id:text(shot.value.id),visual:text(shot.value.visual)}};
        const inputs=new Map<string,string>();
        const bindings=nativeBindings(ctx,deny,(branch,args)=>inputs.set(branch,JSON.stringify(args)));
        const service=probeServices(bindings,{authorize:async branch=>Object.hasOwn(bindings,branch)});
        const image={dataBase64:"iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",mimeType:"image/png"};
        const ask=(question:string)=>service.conversation({control:{mode:"chat"},agent:{},data:{text:question,context:{page:"首页"}}});
        const messages=Array.from({length:24},(_,i)=>({role:i%2?"assistant":"user",text:"虚构灯塔分镜 "+(i+1)}));
        // Fixed synthetic provider requests. Never send a sample to a fallback provider.
        const media={requestId:copy.target,project:"lighthouse"};
        const asset={asset:"sample",revision:1};
        const requests:Record<string,Record<string,unknown>>={
          transcribe:{...media,source:{...asset,mime:"audio/wav"}},
          dictation:{...media,session:"test",index:0,rate:16000,pcm:[0,-1,1,0],final:false},
          referenceImage:{...media,prompt:"海边灯塔",references:[asset]},
          video:{...media,prompt:"灯塔远景",seconds:6,references:[asset]},
          longVideo:{...media,prompt:"灯塔远景",seconds:12,references:[{...asset,role:"previous"}]},
          editing:{...media,cuts:[{...asset,start:0,end:24}]}
        };
        const jobs={
          write:()=>service.write({instruction:"续写一段灯塔故事",action:"continue"}),
          writeImages:()=>service.write({instruction:"根据图片写一句场景说明",images:[image]}),
          associate:()=>service.associate({shotId:copy.shot.id,visual:copy.shot.visual}),
          image:()=>service.image({prompt:"海边的白色灯塔"}),
          answer:()=>ask("素材库在哪里？"),
          summarize:()=>service.summarize({instruction:"归纳已确认的分镜",messages,previous:null,consolidate:false}),
          chat:()=>service.conversation({control:{mode:"chat"},data:{text:"列出项目里还没有素材的镜头",
            context:{shots:[{visual:copy.shot.visual,linked:false}]}}}),
          referenceImage:()=>service.image(requests.referenceImage!),
          transcribe:()=>service.transcribe(requests.transcribe!),dictation:()=>service.dictation(requests.dictation!),
          video:()=>service.video(requests.video!),longVideo:()=>service.longVideo(requests.longVideo!),editing:()=>service.editing(requests.editing!)
        };
        const routes:Record<string,unknown>={};
        for(const [id,run] of Object.entries(jobs)){
          try{
            const probe=await run();
            const data=inputs.get(id);
            if(!data||probe.branch!==id||probe.stopAt!=="beforeCall"||probe.dispatchCount!==0||
              (id==="answer"&&probe.readOnly!==true))throw Error();
            const bytes=new TextEncoder().encode(data);
            const digest=await crypto.subtle.digest("SHA-256",bytes);
            routes[id]={probe,bytes:bytes.length,argsSha256:Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("")};
          }catch(e){
            if((e as {status?:number})?.status!==501||Object.hasOwn(bindings,id))throw e;
            const request=requests[id];
            if(!request){routes[id]={probe:null,status:501};continue;}
            const item={...asset,mime:id==="transcribe"?"audio/wav":(id==="editing"||id==="longVideo")?"video/mp4":"image/png",role:id==="longVideo"?"previous":"image",frames:240};
            const grant={...media,branch:id,approved:true,assets:id==="dictation"?[]:[item],session:"test",nextIndex:0,closed:false};
            const args=prepareMedia(id,request,grant);
            const check=(patch:Record<string,unknown>)=>{
              try{prepareMedia(id,request,{...grant,...patch});return 0;}
              catch(err){return (err as {status?:number}).status??500;}
            };
            const denied=check({approved:false}),foreign=check({project:"other"});
            const stale=check(id==="dictation"?{nextIndex:1}:{assets:[{...item,revision:2}]});
            if(denied!==403||foreign!==403||stale!==409)throw Error();
            let rejected=false;
            try{mediaRequest(id,{...request,project:""});}catch(err){rejected=(err as {status?:number}).status===422;}
            if(!rejected)throw Error();
            const bytes=new TextEncoder().encode(JSON.stringify(args));
            const digest=await crypto.subtle.digest("SHA-256",bytes);
            routes[id]={probe:null,status:501,contract:{rejected:422,denied,foreign,stale,bytes:bytes.length,
              sha256:Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("")}};
          }
        }
        const receipt=JSON.stringify({target:copy.target,seq,routes,history:messages.length});
        const rows=await db.all<Row>(sql`UPDATE mp_installation SET service_receipt=${receipt}
          WHERE ${claim} AND attempts=0 AND calibration=1 RETURNING id`);
        return rows.length===1?summary("verified"):fail(409);
      }catch{return fail(500);}
    }}),
  transition:defineAction({description:"Owner starts, activates or permanently seals only the isolated lab",
    request:z.object({op:z.enum(["start","activate","seal"]),phrase:z.string().max(40)}),response,
    async handler(ctx,args){
      try{
        const scope=await owner(ctx);
        if(!scope)return fail(403);
        const db=ctx.db<typeof schema>();
        const key=scope.user;
        if(args.op==="start"&&args.phrase==="启动工作台联测"){
          const ledger=JSON.stringify(await advance(scope,null));
          const rows=await db.all<Row>(sql`INSERT INTO mp_installation(id,scope,state,expires,ledger,seq,body)
            SELECT 1,${key},'prepared',${now()}+2700,${ledger},0,'[]'
            WHERE NOT EXISTS(SELECT 1 FROM mp_installation) AND NOT EXISTS(SELECT 1 FROM mp_bsuite)
            ON CONFLICT(id) DO NOTHING RETURNING id`);
          return rows.length===1?summary("prepared"):fail(409);
        }
        if(args.op==="activate"&&args.phrase===""){
          const [old]=await db.all<Row>(sql`SELECT ledger FROM mp_installation WHERE id=1 AND scope=${key}
            AND state='prepared' AND expires>${now()}`);
          if(!old)return fail(409);
          const ledger=JSON.stringify(await advance(scope,JSON.parse(text(old.ledger))));
          const rows=await db.all<Row>(sql`UPDATE mp_installation SET state='active',ledger=${ledger}
            WHERE id=1 AND scope=${key} AND state='prepared' AND ledger=${text(old.ledger)} AND expires>${now()} RETURNING id`);
          return rows.length===1?summary("active"):fail(409);
        }
        if(args.op==="seal"&&args.phrase==="结束工作台联测"){
          // A failed review must not prevent closure. Only update the matching
          // live ledger in the same statement that revokes preview access.
          let current="",next="";
          try{
            const [old]=await db.all<Row>(sql`SELECT ledger,service_receipt,
              (SELECT report FROM mp_bsuite WHERE scope=${key} AND id='state' AND phase='finished') AS finished
              FROM mp_installation WHERE scope=${key} AND id=1 AND state='active'
              AND service_receipt IS NOT NULL AND calibration=1 AND attempts=0 AND expires>${now()}`);
            if(old&&!old.finished){
              current=text(old.ledger);
              next=JSON.stringify(await advance(scope,JSON.parse(current),"interrupted"));
            }else if(old?.finished){
              const data=JSON.parse(text(old.finished));
              const results=Object.keys(data.results).length;
              const routes=Object.keys(JSON.parse(text(old.service_receipt)).routes).length;
              if(!data.blocked&&results===16&&routes===13&&data.target===scope.target&&data.build===scope.build){
                current=text(old.ledger);
                next=JSON.stringify(await advance(scope,JSON.parse(current),{run:text(data.session.runId),results,routes}));
              }
            }
          }catch{next="";}
          const rows=await db.all<Row>(sql`UPDATE mp_installation SET state='sealed',seq=seq+1,
            ledger=CASE WHEN ledger=${current} AND ${next}<>'' AND expires>${now()} AND attempts=0 THEN ${next} ELSE ledger END
            WHERE id=1 AND scope=${key} AND state IN ('prepared','active') RETURNING id`);
          return rows.length===1?summary("sealed"):fail(409);
        }
        return fail(403);
      }catch{return fail(500);}
    }}),
} satisfies ActionsModule;
