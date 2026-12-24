import {defineAction,z,type ActionsModule,type Ctx} from "@hatch/space-sdk";
import {sql} from "drizzle-orm";
import * as schema from "./schema";
import {target} from "./target";
import {seed,execute} from "./core.mjs";

type Row=Record<string,unknown>;
const now=()=>sql`CAST(strftime('%s','now') AS INTEGER)`;
const n=(x:unknown)=>{
  const v=typeof x==="bigint"?Number(x):x;
  if(typeof v!=="number"||!Number.isSafeInteger(v))throw Error();
  return v;
};
function text(x:unknown){if(typeof x!=="string")throw Error();return x;}
async function identity(ctx:Ctx){
  const v=ctx.viewer;
  if(!target.slug||!target.build||!ctx.invocationId||!v||v.source!=="local"||v.authenticated!==true||
    v.delegate||v.onBehalfOf||!v.isOwner||!v.userId?.trim()||v.ownerUserId!==v.userId||
    v.spaceSlug!==target.slug||ctx.slug!==target.slug)return null;
  const bytes=new TextEncoder().encode(JSON.stringify([ctx.slug,target.build,v.userId]));
  const hash=await crypto.subtle.digest("SHA-256",bytes);
  return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,"0")).join("");
}
const response=z.object({code:z.string(),report:z.string()});
const result=(code:string,report="")=>({code,report});
const active=(key:string)=>sql`id='state' AND scope=${key} AND phase='running' AND expires>${now()}`;
const alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
function base64(data:Uint8Array){
  let s="";
  for(let i=0;i<data.length;i+=3){
    const value=((data[i]??0)<<16)|((data[i+1]??0)<<8)|(data[i+2]??0);
    s+=alphabet.charAt(value>>>18)+alphabet.charAt((value>>>12)&63)+
      (i+1<data.length?alphabet.charAt((value>>>6)&63):"=")+(i+2<data.length?alphabet.charAt(value&63):"=");
  }
  return s;
}
export const Actions={
  inspect:defineAction({description:"Owner-only read of disposable suite status",request:z.object({}),response,
    async handler(ctx){
      const key=await identity(ctx);
      if(!key)return result("owner-required");
      const db=ctx.db<typeof schema>();
      const rows=await db.all<Row>(sql`SELECT id,scope,phase,report,expires<=${now()} AS expired FROM mp_bsuite ORDER BY id LIMIT 64`);
      if(rows.length===0)return result("owner-empty");
      const state=rows.find(r=>r.id==="state");
      if(!state||rows.some(r=>r.scope!==key))return result("foreign");
      if(n(state.expired)&&["seeded","running"].includes(text(state.phase)))return result("expired");
      return result(text(state.phase),text(state.report));
    }}),
  start:defineAction({description:"Insert the fixed fictional fixture once in the new empty suite table",
    request:z.object({phrase:z.string()}),response,async handler(ctx,args){
      const key=await identity(ctx);
      if(!key||args.phrase!=="启动一次后台验证")return result("denied");
      const db=ctx.db<typeof schema>();
      const initial=seed();
      const names=["state",...initial.files.map(f=>f[0])];
      const values=[initial.body,...initial.files.map(f=>f[1])];
      if(names.length!==7)return result("fixture-error");
      const statements=names.map((id,i)=>sql`SELECT ${id},${key},0,${now()}+300,'seeded',${values[i]??""},''`);
      const rows=await db.all<Row>(sql`INSERT INTO mp_bsuite(id,scope,seq,expires,phase,body,report)
        SELECT * FROM (${sql.join(statements,sql` UNION ALL `)}) WHERE NOT EXISTS (SELECT 1 FROM mp_bsuite) RETURNING id`);
      return result(rows.length===7?"seeded":"not-empty");
    }}),
  run:defineAction({description:"Claim exactly once and exercise B01-B16 on isolated fictional records",
    request:z.object({}),response,async handler(ctx){
      const key=await identity(ctx);
      if(!key)return result("denied");
      const db=ctx.db<typeof schema>();
      const claimed=await db.all<Row>(sql`UPDATE mp_bsuite SET phase='running',seq=seq+1
        WHERE id='state' AND scope=${key} AND seq=0 AND phase='seeded' AND expires>${now()} RETURNING seq`);
      if(claimed.length!==1)return result("not-claimed");
      let report="",phase="failed";
      try{
        const scope={user:key,target:target.slug,build:target.build,version:"1.0.23"};
        const rows=await db.all<Row>(sql`SELECT id,body FROM mp_bsuite WHERE scope=${key} AND id<>'state' AND phase='seeded'`);
        const parts:Record<string,number>={};
        const data=await execute(scope,async()=>{
          const [row]=await db.all<Row>(sql`SELECT seq,body FROM mp_bsuite WHERE ${active(key)}`);
          if(!row)throw Error();
          return {...scope,entryReady:true,seq:n(row.seq),body:text(row.body)};
        },async(_,seq,body)=>{
          const [r]=await db.all<Row>(sql`UPDATE mp_bsuite SET seq=seq+1,body=${body}
            WHERE ${active(key)} AND seq=${seq} RETURNING seq`);
          return r?n(r.seq):null;
        },rows.map(r=>[text(r.id),text(r.body)]),async(id,data)=>{
          if(id!=="B01"&&id!=="B07")throw Error();
          const encoded=base64(data);
          parts[id]=Math.ceil(encoded.length/120000);
          for(let index=0;index*120000<encoded.length;index++){
            const chunk=encoded.slice(index*120000,(index+1)*120000);
            const written=await db.all<Row>(sql`INSERT INTO mp_bsuite(id,scope,seq,expires,phase,body,report)
              SELECT ${id+"-"+index},scope,${index},expires,'artifact',${chunk},'' FROM mp_bsuite WHERE ${active(key)} RETURNING id`);
            if(written.length!==1)throw Error();
          }
        });
        report=JSON.stringify({...data,parts,build:target.build,entryReady:false,platformDispatchCount:null});
        if(!data.blocked&&Object.keys(data.results).length===16)phase="finished";
      }catch{report=JSON.stringify({blocked:"adapter-error",entryReady:false});}
      const closed=await db.all<Row>(sql`UPDATE mp_bsuite SET phase=${phase},seq=seq+1,report=${report}
        WHERE ${active(key)} RETURNING seq`);
      return closed.length===1?result(phase,report):result("close-unproven");
    }}),
  part:defineAction({description:"Owner-only readback of synthetic snapshot or ZIP chunks after sealing",
    request:z.object({kind:z.enum(["B01","B07"]),index:z.number().int().min(0).max(31)}),response,
    async handler(ctx,args){
      const key=await identity(ctx);
      if(!key)return result("denied");
      const db=ctx.db<typeof schema>();
      const [row]=await db.all<Row>(sql`SELECT body FROM mp_bsuite WHERE id=${args.kind+"-"+args.index}
        AND phase='artifact' AND scope=${key} AND EXISTS(SELECT 1 FROM mp_bsuite WHERE id='state' AND scope=${key} AND phase='finished')`);
      return row?result("part",text(row.body)):result("not-found");
    }}),
} satisfies ActionsModule;
