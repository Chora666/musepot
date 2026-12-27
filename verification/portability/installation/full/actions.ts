import {defineAction,z,type ActionsModule,type Ctx} from "@hatch/space-sdk";
import {sql} from "drizzle-orm";
import * as schema from "./schema";
import {target} from "./target";
import {makeSuite} from "./suite";
// The separate acceptance overlay cannot create product self-check records.
import {installer,packWorkspace,nativeBindings,privateRpc,owner,n,text,response,fail,now} from "./adapter";
import {mediaRequest,prepareMedia,probeServices,inspectBody,syncRequest,type Scope} from "./core.mjs";
import {seed,chunkHash} from "./cases.mjs";

type Row=Record<string,unknown>;
const summary=(state:string,detail:object={})=>({result:JSON.stringify({state,build:target.build,entryReady:false,platformDispatchCount:null,...detail})});
const source=target.slug.endsWith("-source");
async function digestString(x:string){
  const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(x));
  return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,"0")).join("");
}
async function pair(ctx:Ctx,scope:Scope){
  const v=ctx.viewer;
  if(!v||v.source!=="local"||!/^musepot-train-(source|target)$/.test(scope.target))throw Error();
  const peer="musepot-train-"+(source?"target":"source");
  return digestString(JSON.stringify([peer,scope.build,v.userId,scope.version]));
}
async function original(){
  const initial=seed();
  const records=JSON.parse(initial.body);
  for(const [id,base64] of initial.files)
    records.push({kind:"_parts",id:id+":0",value:{id,index:0,sha:await chunkHash(base64),base64}});
  return JSON.stringify(records);
}
// Only export the fixed fixture, from actual durable rows. No production delivery.
async function readFixed(ctx:Ctx,scope:Scope,body:string){
  const records=JSON.parse(body);
  const db=ctx.db<typeof schema>();
  for(const {kind,value} of records)if(kind==="_parts"){
    const [p]=await db.all<Row>(sql`SELECT base64 FROM mp_transfer_parts WHERE scope=${scope.user} AND digest=${value.stored}`);
    const data=text(p?.base64);
    if(await digestString(data)!==value.stored)throw Error();
    delete value.stored;
    value.base64=data;
  }
  const full=JSON.stringify(records);
  if(full!==await original())throw Error();
  return full;
}
type Host=NonNullable<Awaited<ReturnType<typeof installer>>>;
async function progressEvent(host:Host,finish:boolean){
  const {scope}=host,prev=await host.load();
  if(finish?prev?.seq!==1:prev!==null)return 409;
  const progress=[...(prev?.report.progress??[])],at=new Date().toISOString();
  if(!finish)progress.push({step:"0",item:"所有者与空库",result:"通过",at,evidence:"owner-empty"});
  else{
    progress.push({step:"0",item:"隔离观察",result:"通过",at,evidence:"reference-verified"});
    progress.push({step:"0",item:"前端签收与平台核验",result:"进行中",at});
  }
  return (await host.sync({...scope,verified:true,permission:"installationSync"},syncRequest({...scope,progress},scope,prev))).status;
}
export const Actions={musepot:privateRpc(false),...makeSuite(false),
  inspect:defineAction({description:"Owner-only read of isolated reference state",request:z.object({}),response,
    async handler(ctx){
      const scope=await owner(ctx);
      if(!scope)return summary("owner-required");
      const db=ctx.db<typeof schema>(),peer=await pair(ctx,scope);
      const rows=await db.all<Row>(sql`SELECT * FROM mp_installation`);
      const [parts]=await db.all<Row>(sql`SELECT COUNT(*) AS num FROM mp_transfer_parts`);
      const [cases]=await db.all<Row>(sql`SELECT COUNT(*) AS num FROM mp_bsuite`);
      const meta={source,version:scope.version,key:scope.user,peer,invocation:await digestString(ctx.invocationId),parts:n(parts?.num),suiteRows:n(cases?.num)};
      if(!rows.length)return summary(meta.parts||meta.suiteRows?"dirty":"owner-empty",meta);
      const [row]=rows;
      if(rows.length!==1||!row||row.scope!==scope.user||row.delivery!==null)return fail(409);
      const ledger=JSON.parse(text(row.ledger)),state=text(row.state);
      const body=n(row.seq)>0?await readFixed(ctx,scope,text(row.body)):null;
      return summary(state,{...meta,seq:n(row.seq),ledgerSeq:ledger.seq,ledgerHash:ledger.hash,progress:ledger.report.progress,
        body:body?await digestString(body):null,counts:inspectBody(text(row.body)),calibration:n(row.calibration),
        applicationAttempts:n(row.calibration)===1?n(row.attempts):null,services:row.service_receipt?JSON.parse(text(row.service_receipt)):null});
    }}),
  prepare:defineAction({description:"Initialize the empty locked installation ledger",request:z.object({}),response,
    async handler(ctx){
      const host=await installer(ctx);
      if(!host)return fail(403);
      await pair(ctx,host.scope);
      const [row]=await ctx.db<typeof schema>().all<Row>(sql`SELECT
        (SELECT COUNT(*) FROM mp_installation)+(SELECT COUNT(*) FROM mp_transfer_parts)+(SELECT COUNT(*) FROM mp_bsuite) AS num`);
      if(n(row?.num)!==0)return fail(409);
      return summary("prepare",{status:await progressEvent(host,false)});
    }}),
  transfer:defineAction({description:"Restore only the authenticated fixture, keep entry locked",
    request:z.object({packet:z.string().max(800000)}),response,async handler(ctx,{packet}){
      const host=await installer(ctx);
      if(!host)return fail(403);
      const {scope}=host,peer=await pair(ctx,scope);
      const expected=await packWorkspace({...scope,user:peer},scope.user,1,await original(),true);
      if(source?packet!=="seed":packet!==expected.raw)return fail(422);
      const raw=source?expected.raw:packet;
      const grant={...scope,peer,approved:true,verified:true,permission:"restore" as const,splitMedia:true,sha256:expected.sha256};
      const saved=await host.restoreWorkspace(grant,raw);
      if(saved.status!==200)return fail(saved.status);
      if((await host.verifyWorkspace(grant,raw)).status!==200||await progressEvent(host,true)!==200)return fail(500);
      return summary("restored",saved);
    }}),
  extract:defineAction({description:"Read one segment of the verified reference only",
    request:z.object({index:z.number().int().min(0).max(10)}),response,async handler(ctx,{index}){
      const scope=await owner(ctx);
      if(!scope)return fail(403);
      const [row]=await ctx.db<typeof schema>().all<Row>(sql`SELECT body FROM mp_installation
        WHERE id=1 AND scope=${scope.user} AND state='locked' AND delivery IS NULL AND seq=1`);
      if(!row)return fail(409);
      const full=await readFixed(ctx,scope,text(row.body));
      const data=await packWorkspace(scope,await pair(ctx,scope),1,full,true);
      return summary("part",{index,part:data.raw.slice(index*100000,(index+1)*100000),
        total:Math.ceil(data.raw.length/100000),sha256:data.sha256,stats:data.stats});
    }}),
  control:defineAction({description:"Activate isolated backend checks or seal the sample permanently",
    request:z.object({op:z.enum(["activate","seal"])}),response,async handler(ctx,{op}){
      const host=await installer(ctx);
      if(!host)return fail(403);
      const {scope}=host,peer=await pair(ctx,scope),db=ctx.db<typeof schema>();
      if(op==="seal"){
        const rows=await db.all<Row>(sql`UPDATE mp_installation SET state='sealed',expires=0
          WHERE id=1 AND scope=${scope.user} AND state IN ('locked','active') AND delivery IS NULL RETURNING id`);
        return rows.length===1?summary("sealed"):fail(409);
      }
      if(source||(await host.load())?.seq!==2)return fail(409);
      const expected=await packWorkspace({...scope,user:peer},scope.user,1,await original(),true);
      const grant={...scope,peer,approved:true,verified:true,permission:"restore" as const,splitMedia:true,sha256:expected.sha256};
      if((await host.verifyWorkspace(grant,expected.raw)).status!==200)return fail(409);
      const rows=await db.all<Row>(sql`UPDATE mp_installation SET state='active',expires=${now()}+2700
        WHERE id=1 AND scope=${scope.user} AND state='locked' AND delivery IS NULL AND seq=1 RETURNING id`);
      return rows.length===1?summary("active"):fail(409);
    }}),
  // VERIFY_SERVICES
} satisfies ActionsModule;
