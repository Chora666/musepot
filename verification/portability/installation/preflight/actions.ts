import {defineAction,z,type ActionsModule} from "@hatch/space-sdk";
import {sql} from "drizzle-orm";
// The separate acceptance overlay cannot create product self-check records.
import * as schema from "./schema";
import {nativeBindings,privateRpc,owner,n,response} from "./adapter";
import {prepareMedia,type ServiceInput} from "./core.mjs";

async function digest(data:unknown){
  const bytes=new TextEncoder().encode(JSON.stringify(data));
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("");
}
function rejection(id:string,input:ServiceInput,grant:ServiceInput){
  try{prepareMedia(id,input,grant);return 0;}
  catch(e){return (e as {status?:number}).status??500;}
}

// This deployment has no import capability. Bind each refusal to a fresh owner
// request and the host invocation, without persisting or accepting any payload.
function checkOnly(action:string){
  return defineAction({description:"Owner-only admission check, no execution: "+action,
    request:z.object({probeChallenge:z.string().length(64)}),response,
    async handler(ctx,{probeChallenge}){
      const scope=await owner(ctx);
      if(!scope)return {result:JSON.stringify({status:403})};
      if(!/^[a-f0-9]{64}$/.test(probeChallenge))return {result:JSON.stringify({status:422})};
      const invocation=await digest([scope.target,scope.build,ctx.invocationId]);
      const request=await digest([scope.build,action,probeChallenge]);
      const decision={action,request,invocation,status:412,reason:"platform-proof-required"};
      return {result:JSON.stringify({...decision,receipt:await digest(decision)})};
    }});
}

export const Actions={
  begin:checkOnly("begin"),putChunk:checkOnly("putChunk"),commit:checkOnly("commit"),
  read:checkOnly("read"),export:checkOnly("export"),audit:checkOnly("audit"),
  musepot:privateRpc(false),
  inspect:defineAction({description:"Owner-only read-only media and installation preflight",
    request:z.object({}),response,async handler(ctx){
      const scope=await owner(ctx);
      if(!scope)return {result:JSON.stringify({state:"owner-required",entryReady:false})};
      const db=ctx.db<typeof schema>();
      const [row]=await db.all<Record<string,unknown>>(sql`SELECT COUNT(*) AS count FROM mp_installation`);
      if(!row||n(row.count)!==0)return {result:JSON.stringify({state:"not-empty",entryReady:false})};
      // Collect capabilities, never invoke a provider or construct a dummy one.
      const native=nativeBindings(ctx,async()=>{throw Error("blocked");});
      const asset={asset:"sample",revision:2};
      const examples:Record<string,ServiceInput>={
        transcribe:{source:{...asset,mime:"audio/wav"}},
        dictation:{session:"voice",index:0,rate:16000,pcm:[0,-1,1,0],final:false},
        referenceImage:{prompt:"灯塔",references:[asset]},
        video:{prompt:"灯塔",references:[asset],seconds:6},
        longVideo:{prompt:"灯塔",seconds:12,references:[{...asset,role:"previous"}]},
        editing:{cuts:[{...asset,start:0,end:24}]}
      };
      const media:Record<string,unknown>={};
      for(const [branch,data] of Object.entries(examples)){
        const request={requestId:branch,project:"lighthouse",...data};
        const item={...asset,mime:branch==="transcribe"?"audio/wav":(branch==="editing"||branch==="longVideo")?"video/mp4":"image/png",role:branch==="longVideo"?"previous":"image",frames:240};
        const grant={approved:true,branch,requestId:branch,project:"lighthouse",assets:branch==="dictation"?[]:[item],
          session:"voice",nextIndex:0,closed:false};
        const prepared=prepareMedia(branch,request,grant);
        const invalid=branch==="dictation"?{nextIndex:1}:{assets:[{...item,revision:3}]};
        media[branch]={digest:await digest(prepared),denied:rejection(branch,request,{...grant,approved:false}),
          foreign:rejection(branch,{...request,project:"other"},grant),stale:rejection(branch,request,{...grant,...invalid}),
          providerBound:Object.hasOwn(native,branch),beforeDispatch:false};
      }
      return {result:JSON.stringify({state:"owner-empty",entryReady:false,build:scope.build,
        invocation:await digest([scope.target,scope.build,ctx.invocationId]),installationRows:n(row.count),
        media,capabilities:{generateMedia:typeof ctx.tool?.generate_media==="function",
          agent:typeof ctx.agent?.spawnTask==="function",privileged:typeof ctx.executePrivileged==="function"},
        private:null,isolated:null,dispatchDisabled:null,platformDispatchCount:null})};
    }})
} satisfies ActionsModule;
