async function hashText(s:string){
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(s))),v=>v.toString(16).padStart(2,"0")).join("");
}
function keys(raw:string):string[]{
  return JSON.parse(JSON.parse(raw).body).filter((r:any)=>r.kind==="_parts").map((r:any)=>r.value.stored);
}
async function download(note:(s:string)=>void){
  const r=await decode(api.largeTransfer({op:"manifest"}));
  if(!r.raw||await hashText(r.raw)!==r.sha256)throw Error("digest");
  const parts:Record<string,string>={};
  for(const part of new Set(keys(r.raw))){
    note("导出分片 "+(Object.keys(parts).length+1));
    const {data}=await decode(api.largeTransfer({op:"part",part}));
    if(!data||await hashText(data)!==part)throw Error("digest");
    parts[part]=data;
  }
  const link=document.createElement("a");
  link.href=URL.createObjectURL(new Blob([JSON.stringify({raw:r.raw,parts})],{type:"application/json"}));
  link.download="mp-install-v2.json";link.click();
  setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  return {state:"exported",sha256:r.sha256,stats:r.stats,count:Object.keys(parts).length};
}
async function upload(file:File|undefined,source:boolean,digest:string,note:(s:string)=>void){
  if(!file||file.size>8000000)throw Error("missing");
  const s=await status();
  if(s.source!==source||s.state!=="locked"||s.officialBusiness!==403||s.installation!==200)throw Error("locked");
  const input=JSON.parse(await file.text());
  const raw=source?JSON.stringify({format:"musepot-workspace-2",version:s.version,source:s.peer,destination:s.key,seq:1,body:input.body}):input.raw;
  if(!source&&(!digest||await hashText(raw)!==digest))throw Error("digest");
  const ids=new Set(keys(raw));
  if(ids.size!==41||Object.keys(input.parts).length!==ids.size)throw Error("count");
  for(const id of ids)if(!input.parts[id]||await hashText(input.parts[id])!==id)throw Error("digest");
  let skipped=0;
  if(s.seq===0){
    const {received}=await decode(api.largeTransfer({op:"resume",raw}));
    if(!Array.isArray(received))throw Error("ack");
    let i=0;
    for(const part of ids){
      note("暂存 "+(++i)+" / "+ids.size);
      if(received.includes(part)){skipped++;continue;}
      if((await decode(api.largeTransfer({op:"stage",raw,part,data:input.parts[part]}))).status!==200)throw Error("ack");
    }
    note("核对文件与写入索引");
    if((await decode(api.largeTransfer({op:"restore",raw}))).status!==200)throw Error("ack");
  }
  const verified=await decode(api.largeTransfer({op:"verify",raw}));
  if(verified.status!==200||verified.sha256!==await hashText(raw))throw Error("digest");
  return {...verified,skipped,after:await status()};
}
async function replay(file:File|undefined,digest:string){
  const before=await status();
  if(!file||file.size>8000000||before.source!==false||before.state!=="locked"||
    before.seq!==1||before.ledgerSeq!==2||before.officialBusiness!==403)throw Error("locked");
  const {raw}=JSON.parse(await file.text());
  if(!digest||await hashText(raw)!==digest||await hashText(JSON.parse(raw).body)!==before.body)throw Error("digest");
  const result=await decode(api.largeTransfer({op:"restore",raw}));
  if(result.status!==409)throw Error("ack");
  return result;
}
