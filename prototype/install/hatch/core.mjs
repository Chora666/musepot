import {canvasMedia} from './client/src/musepot/shared/canvasInputs.ts';
export {stageAgentFile,readReference} from './generation.mjs';
import {generationRoutes,nodeInputs} from './generation.mjs';
import {canvasSources} from './sources.ts';
import {businessAction} from './business.mjs';
import {expireUploads} from './uploads.mjs';
import {conditionalStore,TABLES,requireValue as check} from './records.mjs';
import {installationAction} from './sync.mjs';

const caller=(scope,permission)=>({...scope,permission,verified:true});
// Installation and trial never receive the private workspace's per-request generation port.
const serviceStatus=port=>({candidates:port.candidates?.()??[],
  manual:['referenceImage','video','longVideo'],direct:['image','referenceImage','video'].filter(k=>typeof port.media?.[k]==='function')});
export {ownerLedger,installationAction,syncRequest,confirmedSnapshot,deliveryData,deliveredSnapshot} from './sync.mjs';
export {bindServices,probeServices,mediaRequest,prepareMedia,acceptCallback} from './services.mjs';
const uploadPiece=1024*1024;
// A held image keeps an ordered digest list. Readers see the same chunks as before.
async function heldPart(tx,key){
  const [id,index]=key.split(':');
  const stored=(await tx.get('_media',id))?.parts?.[index];
  return stored?{id,index:Number(index),stored}:null;
}
// List stored bytes before reading the records: anything saved later is not a candidate.
// A key or digest written anywhere in the records is in use.
async function storage(port){
  const blobs=await port.blobs?.()??[],fragments=await port.fragments();
  const {seq,body}=await port.load();
  const rows=JSON.parse(body),known=new Set(body.match(/mp-(?:file|part|gen)-[a-f0-9-]+|[a-f0-9]{64}/g));
  const uploads=rows.filter(r=>r.kind==='_uploads').map(r=>'mp-file-'+r.id+'-');
  const returning=rows.some(r=>r.kind==='_agent'&&r.value.expires>Date.now());
  const stale=blobs.filter(({key})=>!known.has(key)&&!uploads.some(p=>key.startsWith(p))&&
    !(returning&&key.startsWith('mp-part-')));
  return {seq,blobs,fragments,stale,unused:fragments.filter(f=>!known.has(f.digest)),
    records:new TextEncoder().encode(body).length};
}
const total=(...lists)=>lists.flat().reduce((sum,item)=>sum+item.bytes,0);
// Nothing here is needed again, so an interrupted run simply continues next time.
async function sweep(store,scope,port){
  await store.transaction(scope,expireUploads);
  const {seq,stale,unused}=await storage(port);
  for(const {key} of stale)await port.dropBlob(key);
  for(let i=0;i<unused.length;i+=8)await port.dropFragments(seq,unused.slice(i,i+8).map(f=>f.digest));
}

export async function dispatch(scope,port,payload,ledger,delivery){
  const q=JSON.parse(payload);
  if(q?.op==='installation'){
    const meta={version:scope.version,build:scope.build};
    if(delivery?.entryReady===true&&delivery.phase==='ready'&&delivery.version===scope.version&&q.version===scope.version)
      return JSON.stringify({status:200,data:{...delivery,...meta}});
    const read=installationAction(scope,{load:async()=>ledger});
    const reply=await read(caller(scope,'installation'),q);
    if(reply.status===503&&!ledger&&!delivery)
      reply.data={...meta,entryReady:false,phase:'awaitingSync',services:serviceStatus(port)};
    if(reply.status===200)reply.data={...reply.data,...meta,services:serviceStatus(port)};
    return JSON.stringify(reply);
  }
  if(!['request','begin','put','get','commit'].includes(q?.op))
    return JSON.stringify({status:403,error:'Action disabled'});
  const store=conditionalStore(async()=>{
    const row=await port.load();
    return row?{...scope,...row,entryReady:true}:null;
  },(_,seq,body)=>port.commit(seq,body));
  const files=port.expandPart?{transaction:(s,run)=>store.transaction(s,tx=>run({...tx,async get(kind,id){
    const item=await tx.get(kind,id)??(kind==='_parts'?await heldPart(tx,id):null);
    // Reads by index are expanded in groups after every check has passed.
    if(kind==='_parts'&&item?.stored&&q.op!=='get')await port.expandPart(item);
    return item;
  }}))}:store;
  if(port.media){
    const reply=await generationRoutes(scope,files,port)(q);
    if(reply)return JSON.stringify(reply);
  }
  if(q.op==='request'&&port.fragments&&(q.path==='/api/storage'&&q.method==='GET'||q.path==='/api/storage/clean'&&q.method==='POST')){
    try{
      if(q.method==='POST')await sweep(store,scope,port);
      const {blobs,fragments,stale,unused,records}=await storage(port);
      const revision=await store.transaction(scope,async tx=>{
        const current=await tx.get('_meta','revision')??0;
        if(q.method==='POST'){
          check(q.expected===current,409,'Workspace changed');
          await tx.put('_meta','revision',current+1);
          return current+1;
        }
        return current;
      });
      return JSON.stringify({status:200,revision,data:{records,limit:512*1024,
        files:total(blobs,fragments),unused:total(stale,unused)}});
    }catch(e){return JSON.stringify({status:e?.publicMessage?e.status:500,error:e?.publicMessage??'Unavailable'});}
  }
  if(q.op==='request'&&q.method==='GET'){
    const board=/^\/api\/canvas\/([a-f0-9]{16})\/sources$/.exec(q.path);
    if(board||q.path==='/api/status'||q.path==='/api/ai/actions'){
      try{
        const reply=await store.transaction(scope,async tx=>{
          const revision=await tx.get('_meta','revision')??0;
          let data=q.path==='/api/ai/actions'?[]:{generation:'disconnected',services:serviceStatus(port),
            features:{image:!!port.media?.image,video:!!port.media?.video,continuation:false},ai:'disabled',editing:false};
          if(board){
            const rows={};
            for(const table of ['canvases','canvas_nodes','projects','ideas','outline_nodes','shots','takes'])
              rows[table]=await tx.list(table,{deleted_at:null});
            const get=(t,id)=>rows[t].find(x=>x.id===id);
            if(!get('canvases',board[1]))return {status:404,error:'Canvas unavailable'};
            data=canvasSources(board[1],get,(t,filter={})=>rows[t].filter(r=>Object.entries(filter).every(([k,v])=>r[k]===v)));
          }
          return {status:200,revision,data};
        });
        return JSON.stringify(reply);
      }catch(e){return JSON.stringify({status:e?.status===403?403:500,error:'Unavailable'});}
    }
  }
  const inline=192*1024;
  // Records keep one entry per file. Videos go to the space's file store and
  // everything the service must read again goes to the fragment table.
  const upload=q.op==='begin'&&typeof q.path==='string'&&q.path.startsWith('/api/files');
  const split=port.savePart&&port.expandPart&&(q.op==='put'||q.op==='commit'||(upload&&await port.canSplit?.()));
  const vault=split?{
    plan:mime=>({shas:[],refs:[],...(port.saveBlob&&/^video\/(mp4|webm)$/.test(mime)&&{piece:uploadPiece})}),
    save:(session,index,bytes,base64)=>session.held.piece
      ?port.saveBlob('mp-file-'+session.id+'-'+index+'-'+crypto.randomUUID().slice(0,8),bytes,session.mime)
      :port.savePart(base64)
  }:undefined;
  const large=split&&(!upload||/^(image\/(jpeg|png|webp)|video\/(mp4|webm))$/.test(q.mime));
  const act=businessAction(scope,files,{maxBytes:large?64*1024*1024:inline,vault,chat:port.chat,canvasMedia,nodeInputs});
  const business=caller(scope,'business');
  const maxGroup=port.expandBatch&&port.maxGroup===8?8:4;
  if(q.op==='get'&&q.count!==undefined&&port.expandPart){
    if(!Number.isInteger(q.count)||q.count<1||q.count>maxGroup||!Number.isSafeInteger(q.index))return JSON.stringify({status:400});
    // Each batch uses one scoped read snapshot. Keep the normal business and
    // file checks on every index, without sharing a transaction across actions.
    try{
      return await files.transaction(scope,async tx=>{
        const read=businessAction(scope,{transaction:(_,run)=>run(tx)});
        const data=[];
        for(let i=0;i<q.count;i++){
          const part=await read(business,{op:'get',id:q.id,index:q.index+i});
          if(part.status!==200)return JSON.stringify(part);
          data.push(part.data);
        }
        const stored=data.filter(part=>part.stored);
        if(stored.length>1&&port.expandBatch)await port.expandBatch(stored);
        else for(const part of stored)await port.expandPart(part);
        return JSON.stringify({status:200,data});
      });
    }catch(error){
      return JSON.stringify(error?.publicMessage?{status:error.status,error:error.publicMessage}:{status:500,error:'Workspace transaction failed'});
    }
  }
  const reply=await act(business,q);
  if(reply.status===200&&upload&&split){
    if(port.maxGroup===8&&!reply.data.piece)reply.data.pair=true;
    if(reply.data.dropped)await sweep(store,scope,port).catch(()=>{});
    delete reply.data.dropped;
  }
  // The records are already gone. A failed sweep leaves only unused bytes behind.
  if(reply.status===200&&q.path==='/api/trash/purge'&&port.fragments)await sweep(store,scope,port).catch(()=>{});
  if(reply.file?.blobs){
    const {piece,blobs,...file}=reply.file;
    try{
      reply.file={...file,piece,parts:await Promise.all(blobs.map(async({key,sha},i)=>
        ({url:await port.media.url(key),bytes:Math.min(piece,file.size-i*piece),sha})))};
    }catch{return JSON.stringify({status:503,error:'Unavailable'});}
  }
  if(reply.file&&port.expandPart){
    reply.file.group=4;
    if(port.expandBatch)reply.file.bulk=true;
    if(maxGroup>4)reply.file.maxGroup=maxGroup;
  }
  return JSON.stringify(reply);
}
export function inspectBody(body){
  const records=JSON.parse(body);
  const counts=Object.fromEntries(Object.keys(TABLES).map(k=>[k,0]));
  for(const {kind,value} of records)if(Object.hasOwn(counts,kind)&&!value.deleted_at)counts[kind]++;
  counts.revision=records.find(r=>r.kind==='_meta'&&r.id==='revision')?.value??0;
  counts.parts=records.filter(r=>r.kind==='_parts').length;
  return counts;
}
export {importTables,conditionalStore} from './records.mjs';
export {video2Request,video2Job,video2Api} from './video2.mjs';
export {inspectTransfer,transferPartsDDL} from './migration.mjs';

export {mediaProviders,mediaKinds,image2Api} from './media.mjs';
