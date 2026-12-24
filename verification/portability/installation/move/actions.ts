import {defineAction,z,type ActionsModule} from "@hatch/space-sdk";
import {sql} from "drizzle-orm";
import * as schema from "./schema";
import {owner,n,text,response,fail,installer,packWorkspace} from "./adapter";
import {inspectTransfer,video2Request,video2Job} from "./core.mjs";

const lamp="0000000000000011",sheet="0000000000000022";
const lampSha="b370de14e94142d4a108a79df6d0e265a0ba3fa2e10f57c4b3a892b74c9f84aa";
const sample=JSON.stringify([
  {kind:"projects",id:lamp,value:{id:lamp,title:"灯塔",deleted_at:null}},
  {kind:"files",id:sheet,value:{id:sheet,name:"lamp.txt",mime:"text/plain",size:10,sha256:lampSha}},
  {kind:"_parts",id:sheet+":0",value:{id:sheet,index:0,sha:lampSha,base64:"bGlnaHRob3VzZQ=="}},
  {kind:"_meta",id:"revision",value:2}
]);
async function fingerprint(s:string){
  const hash=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s));
  return Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,"0")).join("");
}
function receipt(data:object){return {result:JSON.stringify({...data,entryReady:false})};}
const validPeer=(s:string,key:string)=>/^[a-f0-9]{64}$/.test(s)&&s!==key;

// No production RPC, activation, real file input or provider is mounted.
export const Actions={
  inspect:defineAction({description:"Read only the isolated fixture",request:z.object({}),response,
    async handler(ctx){
      const scope=await owner(ctx);
      if(!scope)return fail(403);
      const db=ctx.db<typeof schema>();
      const rows=await db.all<Record<string,unknown>>(sql`SELECT scope,state,seq,body,delivery,attempts FROM mp_installation`);
      const [row]=rows;
      if(rows.length>1||row&&(row.scope!==scope.user||row.delivery!==null||n(row.attempts)!==0||
        !["fixture","locked"].includes(text(row.state))||n(row.seq)!==1||row.body!==sample))return fail(409);
      const input={requestId:"film",project:lamp,prompt:"Lighthouse",seconds:30};
      const model="muse-video-2.0";
      const request=video2Request("video",input,{approved:true,branch:"video",model,assets:[],requestId:"film",project:lamp});
      const job=video2Job({model,id:"mock",status:"queued"});
      return receipt({status:200,build:scope.build,key:scope.user,invocation:await fingerprint(ctx.invocationId),
        mode:row?.state??"empty",seq:row?n(row.seq):0,body:row?await fingerprint(text(row.body)):null,
        stats:row?await inspectTransfer(text(row.body)):null,mock:{request,job},platformDispatchCount:null});
    }}),
  seed:defineAction({description:"Insert and export only the fixed lighthouse sample",request:z.object({peer:z.string().length(64)}),response,
    async handler(ctx,{peer}){
      const scope=await owner(ctx);
      if(!scope||!validPeer(peer,scope.user))return fail(403);
      const db=ctx.db<typeof schema>();
      await db.all(sql`INSERT INTO mp_installation(id,scope,state,expires,ledger,seq,body)
        VALUES(1,${scope.user},'fixture',0,'[]',1,${sample}) ON CONFLICT(id) DO NOTHING RETURNING id`);
      const [row]=await db.all<Record<string,unknown>>(sql`SELECT seq,body FROM mp_installation
        WHERE id=1 AND scope=${scope.user} AND state='fixture' AND delivery IS NULL AND seq=1 AND attempts=0`);
      if(!row||row.body!==sample)return fail(409);
      const packet=await packWorkspace(scope,peer,n(row.seq),text(row.body));
      return receipt(packet);
    }}),
  receive:defineAction({description:"Restore only the exact fixed sample into an empty locked destination",
    request:z.object({packet:z.string().max(4096)}),response,async handler(ctx,{packet}){
      const host=await installer(ctx);
      if(!host)return fail(403);
      const {scope}=host;
      try{
        const {raw,sha256}=JSON.parse(packet);
        const item=JSON.parse(raw);
        if(typeof raw!=="string"||await fingerprint(raw)!==sha256||!validPeer(item.source,scope.user)||
          item.format!=="musepot-workspace-1"||item.version!==scope.version||item.destination!==scope.user||
          item.seq!==1||item.body!==sample)return fail(422);
        const db=ctx.db<typeof schema>();
        await db.all(sql`INSERT INTO mp_installation(id,scope,state,expires,ledger,seq,body)
          VALUES(1,${scope.user},'locked',0,'[]',0,'[]') ON CONFLICT(id) DO NOTHING RETURNING id`);
        return receipt(await host.restoreWorkspace({...scope,verified:true,approved:true,permission:"restore",
          peer:item.source,sha256},raw));
      }catch{return fail(422);}
    }})
} satisfies ActionsModule;
