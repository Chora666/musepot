import {defineAction,z,type ActionsModule} from "@hatch/space-sdk";
import {sql} from "drizzle-orm";
import * as schema from "./schema";
import {target} from "./target";
import {owner,n,text,response,fail,now} from "./adapter";
import {conditionalStore,importTables} from "./core.mjs";
import {seed,execute,chunkHash,contract,tableHash} from "./cases.mjs";

type Row=Record<string,unknown>;

const previewGate=(key:string)=>sql`EXISTS(SELECT 1 FROM mp_installation WHERE id=1 AND scope=${key}
  AND state='active' AND delivery IS NULL AND expires>${now()} AND calibration=1 AND attempts=0 AND service_receipt IS NOT NULL)`;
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

// Only one session exists per owner, configured build and isolated acceptance database.
const sessionFor=(key:string,session:string)=>sql`EXISTS(SELECT 1 FROM mp_bsuite WHERE
  id='session' AND scope=${key} AND phase='bound' AND report=${session} AND expires>${now()})`;

// No arbitrary file, query or operation input. Only the six fixed fixture files.
// The standalone protocol build has no preview, delivery or service actions.
// Its one-use grant is the session row itself. The installation table stays empty.
// Single-use database. A stable correlation ID lets the owner plan before any write.
// It grants no authority. The server verifies the owner on every operation.
export async function textHash(input:string){
  const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(input));
  return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,"0")).join("");
}
export async function proofRun(user:string){
  const hex=await textHash(user+"-"+contract.suite);
  return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20,32)].join("-");
}
export function makeSuite(standalone:boolean){
const gate=(key:string)=>standalone?sql`NOT EXISTS(SELECT 1 FROM mp_installation)
  AND EXISTS(SELECT 1 FROM mp_bsuite WHERE id='session' AND scope=${key} AND phase='bound' AND expires>${now()})`:previewGate(key);
const running=(key:string)=>sql`id='state' AND scope=${key} AND phase='running' AND expires>${now()} AND ${gate(key)}`;
const reply=async(invocation:string,data:object)=>({result:JSON.stringify(standalone?
  {...data,call:await textHash(invocation)}:data)});
const source=standalone?sql`mp_bsuite WHERE id='session'`:sql`mp_installation WHERE id=1`;
return {
  suiteBegin:defineAction({description:"Bind the fixed sample, build, run and canonical manifest before upload",
    request:z.object({phrase:z.string().max(40)}),response,async handler(ctx,{phrase}){
      const scope=await owner(ctx);
      if(!scope||phrase!=="启动一次后台验证")return fail(403);
      const key=scope.user,db=ctx.db<typeof schema>();
      const tablesSha256=await tableHash();
      if(tablesSha256!==contract.tablesSha256)return fail(422);
      const session={revision:scope.version,build:scope.build,target:scope.target,
        runId:await proofRun(key),...contract,tablesSha256};
      const bound=JSON.stringify(session);
      const written=standalone?await db.all<Row>(sql`INSERT INTO mp_bsuite(id,scope,seq,expires,phase,body,report)
        SELECT 'session',${key},0,${now()}+300,'bound','',${bound}
        WHERE NOT EXISTS(SELECT 1 FROM mp_installation) AND NOT EXISTS(SELECT 1 FROM mp_bsuite)
        ON CONFLICT(id) DO NOTHING RETURNING id`):await db.all<Row>(sql`INSERT INTO mp_bsuite(id,scope,seq,expires,phase,body,report)
        SELECT 'session',scope,0,expires,'bound','',${bound} FROM mp_installation WHERE id=1 AND ${gate(key)}
        AND NOT EXISTS(SELECT 1 FROM mp_bsuite) ON CONFLICT(id) DO NOTHING RETURNING id`);
      return written.length===1?reply(ctx.invocationId,{session:bound}):fail(409);
    }}),
  suiteChunk:defineAction({description:"Stage one verified fixture fragment in the active acceptance copy",
    request:z.object({session:z.string().max(1024),id:z.string().length(16),index:z.number().int().min(1).max(4),data:z.string().min(1).max(32768)}),response,
    async handler(ctx,{session,id,index,data}){
      const scope=await owner(ctx);
      if(!scope)return fail(403);
      const file=seed().files.find(f=>f[0]===id);
      if(!file||file[1].slice((index-1)*32768,index*32768)!==data)return fail(422);
      const key=scope.user,db=ctx.db<typeof schema>(),part=id+":"+index;
      const sha256=await chunkHash(data);
      const rows=await db.all<Row>(sql`INSERT INTO mp_bsuite(id,scope,seq,expires,phase,body,report)
        SELECT ${part},${key},${index},expires,'chunk',${data},${sha256} FROM ${source}
        AND ${gate(key)} AND ${sessionFor(key,session)} AND NOT EXISTS(SELECT 1 FROM mp_bsuite WHERE id='state')
        ON CONFLICT(id) DO NOTHING RETURNING id`);
      const parts=await db.all<Row>(sql`SELECT id,report FROM mp_bsuite WHERE scope=${key} AND phase='chunk'
        AND ${gate(key)} AND ${sessionFor(key,session)} AND NOT EXISTS(SELECT 1 FROM mp_bsuite WHERE id='state')`);
      if(!parts.some(r=>r.id===part&&r.report===sha256))return fail(409);
      const missing=Array.from({length:Math.ceil(file[1].length/32768)},(_,i)=>i+1).filter(i=>!parts.some(r=>r.id===id+":"+i));
      return reply(ctx.invocationId,{id,index,sha256,duplicate:!rows.length,missing});
    }}),
  runSuite:defineAction({description:"Claim B01-B16 once. Only synthetic records and local callbacks",
    request:z.object({session:z.string().max(1024),phrase:z.string().max(40)}),response,async handler(ctx,args){
      const scope=await owner(ctx);
      if(!scope||args.phrase!=="启动一次后台验证")return fail(403);
      const key=scope.user,db=ctx.db<typeof schema>();
      const chunks=await db.all<Row>(sql`SELECT id,body FROM mp_bsuite WHERE scope=${key} AND phase='chunk' AND ${gate(key)} AND ${sessionFor(key,args.session)} ORDER BY seq`);
      if(chunks.length!==21)return fail(409);
      const copy=scope.target;
      const session=JSON.parse(args.session);
      if(session.target!==copy||session.build!==scope.build||session.revision!==scope.version||
        Object.entries(contract).some(([k,v])=>session[k]!==v))return fail(409);
      const initial=seed();
      const files=initial.files.map(([id])=>[id,chunks.filter(r=>text(r.id).startsWith(id+":")).map(r=>text(r.body)).join("")] as [string,string]);
      if(JSON.stringify(files)!==JSON.stringify(initial.files))return fail(422);
      const claimed=await db.all<Row>(sql`INSERT INTO mp_bsuite(id,scope,seq,expires,phase,body,report)
        SELECT 'state',${key},0,MIN(expires,${now()}+300),'running','[]','' FROM ${source}
        AND ${gate(key)} AND ${sessionFor(key,args.session)} ON CONFLICT(id) DO NOTHING RETURNING id`);
      if(claimed.length!==1)return fail(409);
      let phase="failed",report="";
      try{
        const parts:Record<string,number>={};
        const load=async()=>{
          const [row]=await db.all<Row>(sql`SELECT seq,body FROM mp_bsuite WHERE ${running(key)}`);
          if(!row)throw Error();
          return {...scope,entryReady:true,seq:n(row.seq),body:text(row.body)};
        };
        const commit=async(_:unknown,seq:number,body:string)=>{
          const [row]=await db.all<Row>(sql`UPDATE mp_bsuite SET seq=seq+1,body=${body}
            WHERE ${running(key)} AND seq=${seq} RETURNING seq`);
          return row?n(row.seq):null;
        };
        const store=conditionalStore(load,commit);
        const commits=[];
        const rows=JSON.parse(initial.body);
        for(const round of [1,2]){
          const receipt=await importTables(store,scope,rows,copy,round);
          const confirmed=await load();
          const log=JSON.parse(confirmed.body).find((r:Row)=>r.kind==="_imports"&&r.id===copy+":"+round);
          if(confirmed.seq!==round||JSON.stringify(log?.value)!==JSON.stringify(receipt))throw Error();
          commits.push({...receipt,seq:confirmed.seq});
        }
        const data=await execute(scope,load,commit,files,async(id,data)=>{
          if(id!=="B01"&&id!=="B07")throw Error();
          const encoded=base64(data);
          parts[id]=Math.ceil(encoded.length/120000);
          for(let index=0;index*120000<encoded.length;index++){
            const chunk=encoded.slice(index*120000,(index+1)*120000);
            const written=await db.all<Row>(sql`INSERT INTO mp_bsuite(id,scope,seq,expires,phase,body,report)
              SELECT ${id+"-"+index},scope,${index},expires,'artifact',${chunk},'' FROM mp_bsuite WHERE ${running(key)} RETURNING id`);
            if(written.length!==1)throw Error();
          }
        });
        report=JSON.stringify({...data,parts,commits,session,target:copy,build:target.build,entryReady:false,platformDispatchCount:null});
        if(!data.blocked&&Object.keys(data.results).length===16)phase="finished";
      }catch{report=JSON.stringify({blocked:"adapter-error",entryReady:false});}
      const closed=await db.all<Row>(sql`UPDATE mp_bsuite SET phase=${phase},seq=seq+1,report=${report}
        WHERE ${running(key)} RETURNING seq`);
      return closed.length===1?reply(ctx.invocationId,{phase,report}):fail(409);
    }}),
  suiteRead:defineAction({description:"Owner read-only verification of fixed B01-B16 results",
    request:z.object({kind:z.enum(["state","B01"]),index:z.number().int().min(0).max(31)}),response,
    async handler(ctx,{kind,index}){
      const scope=await owner(ctx);
      if(!scope)return fail(403);
      const db=ctx.db<typeof schema>();
      const [row]=await db.all<Row>(sql`SELECT phase,report,seq FROM mp_bsuite
        WHERE id IN ('state','session') AND scope=${scope.user} ORDER BY CASE id WHEN 'state' THEN 0 ELSE 1 END LIMIT 1`);
      if(kind==="state"&&row?.phase==="bound")return reply(ctx.invocationId,{phase:"bound"});
      if(kind==="state")return row?reply(ctx.invocationId,{phase:text(row.phase),report:text(row.report),seq:n(row.seq)}):reply(ctx.invocationId,{phase:"empty"});
      if(kind!=="B01")return fail(422);
      if(row?.phase!=="finished")return fail(409);
      const [part]=await db.all<Row>(sql`SELECT body FROM mp_bsuite WHERE id=${kind+"-"+index} AND scope=${scope.user} AND phase='artifact'`);
      return part?reply(ctx.invocationId,{data:text(part.body)}):fail(404);
    }}),
  suiteExport:defineAction({description:"Read one B07 archive fragment from the completed owner suite",
    request:z.object({index:z.number().int().min(0).max(31)}),response,
    async handler(ctx,{index}){
      const scope=await owner(ctx);
      if(!scope)return fail(403);
      const db=ctx.db<typeof schema>();
      const [row]=await db.all<Row>(sql`SELECT body FROM mp_bsuite
        WHERE id=${"B07-"+index} AND scope=${scope.user} AND phase='artifact'
        AND EXISTS(SELECT 1 FROM mp_bsuite WHERE id='state' AND phase='finished' AND scope=${scope.user})`);
      return row?reply(ctx.invocationId,{data:text(row.body)}):fail(404);
    }})
} satisfies ActionsModule;
}
