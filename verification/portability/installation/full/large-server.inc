// Both ends are closed test fixtures. Only this compact body is eligible.
const expectedBody="FIXTURE_SHA";
async function largeBody(ctx:Ctx,scope:Scope,body:string){
  if(await digestString(body)!==expectedBody)throw Error();
  return packWorkspace(scope,await pair(ctx,scope),1,body,true,d=>storedData(ctx,scope.user,d));
}
const largeTransfer=defineAction({description:"Owner-only fixed transfer, no production grants",
  request:z.object({op:z.enum(["resume","stage","restore","verify","manifest","part"]),
    raw:z.string().max(60000).optional(),part:z.string().length(64).optional(),data:z.string().max(174764).optional()}),response,
  async handler(ctx,{op,raw,part,data}){
    const host=await installer(ctx);
    if(!host)return fail(403);
    const {scope}=host,key=scope.user,peer=await pair(ctx,scope),db=ctx.db<typeof schema>();
    const [row]=await db.all<Row>(sql`SELECT body,seq FROM mp_installation WHERE scope=${key} AND id=1 AND state='locked' AND delivery IS NULL`);
    if(!row)return fail(409);
    const seq=n(row.seq),body=text(row.body);
    if(op==="manifest"||op==="part"){
      if(seq!==1||(await host.load())?.seq!==2||await digestString(body)!==expectedBody)return fail(409);
      if(op==="manifest")return summary("manifest",await largeBody(ctx,scope,body));
      if(!part||!JSON.parse(body).some((r:Row)=>r.kind==="_parts"&&(r.value as Row).stored===part))return fail(422);
      return summary("part",{data:await storedData(ctx,key,part)});
    }
    if(!raw)return fail(422);
    const item=JSON.parse(raw);
    if(item.format!=="musepot-workspace-2"||item.seq!==1||await digestString(item.body)!==expectedBody)return fail(422);
    const grant={...scope,peer,approved:true,verified:true,permission:"restore" as const,splitMedia:true,sha256:await digestString(raw)};
    if(item.source!==peer||item.destination!==key||item.version!==scope.version)return fail(409);
    if(op==="resume"){
      if(seq!==0)return fail(409);
      const rows=await db.all<Row>(sql`SELECT digest FROM mp_transfer_parts WHERE scope=${key}`);
      return summary("resume",{received:rows.map(r=>text(r.digest))});
    }
    if(op==="stage")return part&&data?summary("stage",await host.stagePart(grant,raw,part,data)):fail(422);
    if(op==="restore")return summary("restore",await host.restoreWorkspace(grant,raw));
    const verified=await host.verifyWorkspace(grant,raw);
    if(verified.status!==200)return fail(verified.status);
    if((await host.load())?.seq===1&&await progressEvent(host,true)!==200)return fail(409);
    return summary("verified",verified);
  }});
