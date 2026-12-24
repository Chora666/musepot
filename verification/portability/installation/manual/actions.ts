import {defineAction,z,type ActionsModule} from "@hatch/space-sdk";
import {sql} from "drizzle-orm";
import * as schema from "./schema";
import {target} from "./target";
import {privateRpc,owner,response,n,text,now,fail,installer,packWorkspace,storedData} from "./adapter";

type LabRow=Record<string,unknown>;
const split=target.slug==="musepot-chunks23-source";
async function hash(value:string){
  const bytes=new TextEncoder().encode(value);
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),v=>v.toString(16).padStart(2,"0")).join("");
}
const receipt=(data:object)=>({result:JSON.stringify(data)});
// Only the owner of the two test slugs can transfer this synthetic shot.
// This exercises the serving code without enabling production delivery or export.
function fixtureOnly(body:string){
  const rows=JSON.parse(body) as {kind:string,value:LabRow}[];
  const by=(kind:string)=>rows.filter(r=>r.kind===kind).map(r=>r.value);
  const projects=by("projects"),shots=by("shots"),takes=by("takes");
  return projects.length===1&&projects[0]?.title==="隔离样片"&&shots.length===1&&shots[0]?.visual==="橙色列车穿过蓝色山谷"&&
    takes.length>0&&takes.every(t=>t.stage==="手动导回"&&t.shot_id===shots[0]?.id)&&
    by("files").some(f=>f.sha256==="306544251b7b3b4f1a03569b7461f5bba2070c571a4a17e3d05c60c06ce6d67a");
}
export const Actions={
  preview:privateRpc(true),
  lab:defineAction({description:"Isolated manual return test only",request:z.object({op:z.enum(["inspect","start","seal","pack","fetchPart","prepare","stage","restore","verify"]),raw:z.string().max(500000).optional(),digest:z.string().length(64).optional(),part:z.string().length(64).optional(),data:z.string().max(174764).optional(),seq:z.number().int().optional()}),response,
    async handler(ctx,{op,raw,digest,part,data,seq}){
      const scope=await owner(ctx);
      if(!scope||!(split||target.slug==="musepot-chunks23-target"))return fail(403);
      const db=ctx.db<typeof schema>(),key=scope.user;
      const fragments=async()=>n((await db.all<LabRow>(sql`SELECT COUNT(*) AS num FROM mp_transfer_parts`))[0]?.num);
      if(op!=="inspect"&&op!=="start"&&op!=="seal"){
        const v=ctx.viewer;
        if(!v||v.source!=="local"||split!==(op==="pack"||op==="fetchPart"))return fail(403);
        const peer=await hash(JSON.stringify([split?"musepot-chunks23-target":"musepot-chunks23-source",scope.build,v.userId,scope.version]));
        try{
          if(split){
            const [r]=await db.all<LabRow>(sql`SELECT body,seq FROM mp_installation WHERE id=1 AND scope=${key}
              AND state='active' AND expires>${now()} AND delivery IS NULL`);
            if(!r||!fixtureOnly(text(r.body)))return fail(409);
            if(op==="fetchPart"){
              if(!part||seq!==n(r.seq)||!JSON.parse(text(r.body)).some((x:LabRow)=>x.kind==="_parts"&&(x.value as LabRow).stored===part))return fail(409);
              return receipt({status:200,data:await storedData(ctx,key,part)});
            }
            const packet=await packWorkspace(scope,peer,n(r.seq),text(r.body),true,d=>storedData(ctx,key,d));
            if(packet.raw.length>300000)return fail(413);
            return receipt(packet);
          }
          if(!raw||raw.length>300000||!digest||await hash(raw)!==digest)return fail(422);
          const item=JSON.parse(raw);
          if(item.format!=="musepot-workspace-2"||item.source!==peer||item.destination!==key||!fixtureOnly(item.body))return fail(409);
          const host=await installer(ctx);
          if(!host)return fail(403);
          const grant={...scope,peer,verified:true,approved:true,permission:"restore" as const,splitMedia:true,sha256:digest};
          if(op==="prepare"){
            await db.all(sql`INSERT INTO mp_installation(id,scope,state,expires,ledger,seq,body)
              SELECT 1,${key},'locked',${now()}+2700,'null',0,'[]' WHERE NOT EXISTS(SELECT 1 FROM mp_installation)
              ON CONFLICT(id) DO NOTHING`);
          }
          const [current]=await db.all<LabRow>(sql`SELECT seq FROM mp_installation WHERE id=1 AND scope=${key}
            AND state='locked' AND delivery IS NULL AND expires>${now()}`);
          if(!current||n(current.seq)!==(op==="verify"?1:0))return fail(409);
          if(op==="prepare"){
            const rows=await db.all<LabRow>(sql`SELECT digest FROM mp_transfer_parts WHERE scope=${key}`);
            return receipt({status:200,received:rows.map(r=>text(r.digest))});
          }
          if(op==="stage")return part&&data?receipt(await host.stagePart(grant,raw,part,data)):fail(422);
          if(op==="restore")return receipt(await host.restoreWorkspace(grant,raw));
          const result=await host.verifyWorkspace(grant,raw);
          if(result.status!==200)return fail(result.status);
          const updated=await db.all(sql`UPDATE mp_installation SET state='active' WHERE id=1 AND scope=${key}
            AND state='locked' AND seq=1 AND body=${item.body} AND expires>${now()} AND delivery IS NULL RETURNING id`);
          return updated.length===1?receipt(result):fail(409);
        }catch(e){return fail((e as {status?:number}).status===413?413:422);}
      }
      if(op==="start"){
        if(!split||await fragments())return fail(409);
        const inserted=await db.all(sql`INSERT INTO mp_installation(id,scope,state,expires,ledger,seq,body)
          SELECT 1,${key},'active',${now()}+2700,'null',0,'[]' WHERE NOT EXISTS(SELECT 1 FROM mp_installation)
          ON CONFLICT(id) DO NOTHING RETURNING id`);
        if(inserted.length!==1)return fail(409);
      }
      if(op==="seal")await db.all(sql`UPDATE mp_installation SET state='sealed',expires=0
        WHERE id=1 AND scope=${key} AND state IN ('active','locked') AND delivery IS NULL`);
      const rows=await db.all<LabRow>(sql`SELECT scope,state,seq,body,delivery,expires>${now()} AS valid FROM mp_installation`);
      const row=rows[0],parts=await fragments();
      if(rows.length>1||(!row&&parts)||(row&&(row.scope!==key||row.delivery!==null)))return fail(409);
      const state=!row?"empty":row.state==="sealed"?"sealed":n(row.valid)===1?text(row.state):"expired";
      const items=row?JSON.parse(text(row.body)) as {kind:string,value:LabRow}[]:[];
      return {result:JSON.stringify({state,entryReady:false,split,parts,seq:row?n(row.seq):0,
        takes:items.filter(i=>i.kind==="takes").length,stored:items.filter(i=>i.kind==="_parts"&&i.value.stored).length,
        build:target.build,platformDispatchCount:null})};
    }})
} satisfies ActionsModule;
