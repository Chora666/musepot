import {defineAction,z,type ActionsModule,type Ctx} from "@hatch/space-sdk";
import {sql} from "drizzle-orm";
import * as schema from "./schema";
import {makeSuite,proofRun,textHash} from "./suite";
// The separate acceptance overlay cannot create product self-check records.
import {nativeBindings,privateRpc,owner,n,response,fail} from "./adapter";
import {mediaProviders,mediaKinds,mediaRequest,inspectBody,bindServices,type MediaKind,type MediaJob,type ServiceInput} from "./core.mjs";
import {contract} from "./cases.mjs";

// Fixed inputs only. No provider, network capability or platform claim in this sink.
async function simulate(ctx:Ctx){
  const asset={asset:"fixed",revision:1};
  const image={prompt:"灯塔",references:[asset]};
  const samples:Record<MediaKind,ServiceInput>={
    transcribe:{source:{...asset,mime:"audio/wav"}},
    dictation:{session:"test",index:0,rate:16000,pcm:[0,-1,1,0],final:true},
    referenceImage:image,video:{...image,seconds:6},
    longVideo:{...image,seconds:12,references:[{...asset,role:"previous"}]},
    editing:{cuts:[{...asset,start:0,end:24}]}
  };
  const observations=[];
  for(const id of mediaKinds){
    const base={requestId:"job-"+id,project:"lighthouse"};
    const input={...base,...samples[id]};
    const grant={...base,approved:true,branch:id,request:mediaRequest(id,input),
      assets:id==="dictation"?[]:[{...asset,mime:id==="transcribe"?"audio/wav":id==="longVideo"?"video/mp4":"image/png",role:id==="longVideo"?"previous":"image",fileId:"fixture",frames:240,fps:24,rotation:0,size:"1280x720"}],
      session:"test",nextIndex:0,closed:false,model:"muse-video-2.0"};
    let claimed=false,stale=false;
    const jobs:MediaJob[]=[];
    const ports=mediaProviders({[id]:{
      resolve:(key:string)=>key!==base.requestId?null:stale?
        {...grant,nextIndex:1,assets:grant.assets.map(a=>({...a,revision:2}))}:grant,
      claim:async(job:MediaJob)=>!claimed&&job.branch===id&&job.requestId===base.requestId&&(claimed=true),
      send:async(job:MediaJob)=>jobs.push(job)
    }});
    const bindings=nativeBindings(ctx,async(branch,send)=>{
      if(branch!==id)throw Error();
      return send();
    },undefined,ports);
    const binding=bindings[id];
    if(!binding)throw Error();
    const routes=bindServices({[id]:binding},{authorize:async branch=>branch===id});
    const invoke=routes[id==="referenceImage"?"image":id];
    async function run(q:ServiceInput){
      try{await invoke(q);return 200;}
      catch(e){return e&&typeof e==="object"&&"status" in e?e.status:500;}
    }
    const invalid=await run({...input,project:""}),denied=await run({...input,project:"other"});
    stale=true;
    const conflict=await run(input);
    stale=false;
    const accepted=await run(input),duplicate=await run(input);
    observations.push({id,source:"memory-only",invalid,denied,conflict,accepted,duplicate,
      received:jobs.length,sha256:await textHash(JSON.stringify(jobs)),nativeBinding:null,production:"未测"});
  }
  return observations;
}
function observation(audit:boolean){
  return defineAction({description:audit?"Read durable session and terminal phase":"Inspect owner scope and fixed synthetic adapters",
    request:z.object({}),response,async handler(ctx){
      const scope=await owner(ctx);
      if(!scope)return fail(403);
      const db=ctx.db<typeof schema>();
      const [row]=await db.all<Record<string,unknown>>(sql`SELECT
        (SELECT COUNT(*) FROM mp_installation) AS installs,
        (SELECT COUNT(*) FROM mp_bsuite) AS total,
        (SELECT report FROM mp_bsuite WHERE scope=${scope.user} AND id='session') AS binding,
        (SELECT body FROM mp_bsuite WHERE scope=${scope.user} AND id='state') AS records,
        (SELECT phase FROM mp_bsuite WHERE scope=${scope.user} AND id='state') AS phase,
        (SELECT report FROM mp_bsuite WHERE scope=${scope.user} AND id='state') AS report`);
      if(!row||n(row.installs)!==0)return fail(409);
      const session={revision:scope.version,build:scope.build,target:scope.target,runId:await proofRun(scope.user),...contract};
      const total=n(row.total);
      if(total&&row.binding!==JSON.stringify(session))return fail(409);
      const state=row.phase??(total?"bound":"owner-empty");
      // Business tables share one conditional-store row. A missing row is empty
      // only with a simultaneous count of zero in the entire suite database.
      const counts=typeof row.records==="string"?inspectBody(row.records):total===0?inspectBody("[]"):null;
      const data={session,state,total,counts,installationRows:n(row.installs),entryReady:false,platformDispatchCount:null,
        call:await textHash(ctx.invocationId),reportSha256:typeof row.report==="string"&&row.report?await textHash(row.report):null,
        media:audit?undefined:await simulate(ctx)};
      return {result:JSON.stringify(data)};
    }});
}
export const Actions={musepot:privateRpc(false),...makeSuite(true),inspect:observation(false),audit:observation(true)} satisfies ActionsModule;
