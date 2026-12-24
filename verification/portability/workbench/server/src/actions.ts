import {defineAction,z,type Ctx,type ActionsModule} from "@hatch/space-sdk";
import {sql} from "drizzle-orm";
import * as schema from "./schema";
import {target} from "./target";
import {dispatch,advance,inspectBody} from "./core.mjs";

type Row=Record<string,unknown>;
const now=()=>sql`CAST(strftime('%s','now') AS INTEGER)`;
const n=(x:unknown)=>{
  const v=typeof x==="bigint"?Number(x):x;
  if(typeof v!=="number"||!Number.isSafeInteger(v))throw Error();
  return v;
};
function text(x:unknown){if(typeof x!=="string")throw Error();return x;}
async function owner(ctx:Ctx){
  const v=ctx.viewer;
  if(!target.slug||!/^wb-[a-f0-9]{64}$/.test(target.build)||!ctx.invocationId||!v||
    v.source!=="local"||v.authenticated!==true||v.delegate||v.onBehalfOf||!v.isOwner||
    !v.userId?.trim()||v.ownerUserId!==v.userId||v.spaceSlug!==target.slug||ctx.slug!==target.slug)return null;
  const bytes=new TextEncoder().encode(JSON.stringify([ctx.slug,target.build,v.userId,"1.0.23"]));
  const hash=await crypto.subtle.digest("SHA-256",bytes);
  const user=Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,"0")).join("");
  return {user,version:"1.0.23",target:target.slug,build:target.build,job:"workbench"};
}
const response=z.object({result:z.string()});
const fail=(status:number)=>({result:JSON.stringify({status,error:"Unavailable"})});
const active=(key:string)=>sql`id=1 AND scope=${key} AND state='active' AND expires>${now()}`;
const summary=(state:string,detail:object={})=>({result:JSON.stringify({state,build:target.build,entryReady:false,platformDispatchCount:null,...detail})});
export const Actions={
  inspect:defineAction({description:"Read owner lab status and counts without changing state",request:z.object({}),response,
    async handler(ctx){
      try{
        const scope=await owner(ctx);
        if(!scope)return summary("owner-required");
        const db=ctx.db<typeof schema>();
        const rows=await db.all<Row>(sql`SELECT scope,state,seq,body,ledger,expires-${now()} AS remaining FROM mp_workbench_lab LIMIT 2`);
        if(!rows.length)return summary("owner-empty");
        const row=rows[0];
        if(!row||rows.length!==1||row.scope!==scope.user)return summary("foreign");
        const remaining=n(row.remaining);
        const ledger=JSON.parse(text(row.ledger));
        return summary(row.state!=="sealed"&&remaining<=0?"expired":text(row.state),{
          seq:n(row.seq),remaining,counts:inspectBody(text(row.body)),ledgerSeq:ledger.seq,ledgerHash:ledger.hash,
          progress:ledger.report.progress});
      }catch{return summary("inspect-error");}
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
          const rows=await db.all<Row>(sql`INSERT INTO mp_workbench_lab(id,scope,state,expires,ledger,seq,body)
            VALUES(1,${key},'prepared',${now()}+2700,${ledger},0,'[]') ON CONFLICT(id) DO NOTHING RETURNING id`);
          return rows.length===1?summary("prepared"):fail(409);
        }
        if(args.op==="activate"&&args.phrase===""){
          const [old]=await db.all<Row>(sql`SELECT ledger FROM mp_workbench_lab WHERE id=1 AND scope=${key}
            AND state='prepared' AND expires>${now()}`);
          if(!old)return fail(409);
          const ledger=JSON.stringify(await advance(scope,JSON.parse(text(old.ledger))));
          const rows=await db.all<Row>(sql`UPDATE mp_workbench_lab SET state='active',ledger=${ledger}
            WHERE id=1 AND scope=${key} AND state='prepared' AND ledger=${text(old.ledger)} AND expires>${now()} RETURNING id`);
          return rows.length===1?summary("active"):fail(409);
        }
        if(args.op==="seal"&&args.phrase==="结束工作台联测"){
          const rows=await db.all<Row>(sql`UPDATE mp_workbench_lab SET state='sealed',seq=seq+1
            WHERE id=1 AND scope=${key} AND state IN ('prepared','active') RETURNING id`);
          return rows.length===1?summary("sealed"):fail(409);
        }
        return fail(403);
      }catch{return fail(500);}
    }}),
  musepot:defineAction({description:"Private installation read or time-limited isolated business RPC",
    request:z.object({payload:z.string().max(500000)}),response,
    async handler(ctx,args){
      try{
        const scope=await owner(ctx);
        if(!scope)return fail(403);
        const key=scope.user,db=ctx.db<typeof schema>();
        const [row]=await db.all<Row>(sql`SELECT ledger FROM mp_workbench_lab WHERE id=1 AND scope=${key}`);
        const result=await dispatch(scope,{
          load:async()=>{
            const [r]=await db.all<Row>(sql`SELECT seq,body FROM mp_workbench_lab WHERE ${active(key)}`);
            return r?{seq:n(r.seq),body:text(r.body)}:null;
          },
          commit:async(seq,body)=>{
            const [r]=await db.all<Row>(sql`UPDATE mp_workbench_lab SET seq=seq+1,body=${body}
              WHERE ${active(key)} AND seq=${seq} RETURNING seq`);
            return r?n(r.seq):null;
          }
        },args.payload,row?JSON.parse(text(row.ledger)):null);
        return {result};
      }catch{return fail(500);}
    }}),
} satisfies ActionsModule;
