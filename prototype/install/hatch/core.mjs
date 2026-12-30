import {canvasMedia} from './client/src/musepot/shared/canvasInputs.ts';
export {stageAgentFile,readReference} from './generation.mjs';
import {generationRoutes,nodeInputs} from './generation.mjs';
import {canvasSources} from './sources.ts';
import {businessAction} from './business.mjs';
import {conditionalStore,TABLES} from './records.mjs';
import {installationAction} from './sync.mjs';

const caller=(scope,permission)=>({...scope,permission,verified:true});
// Installation and trial never receive the private workspace's per-request generation port.
const serviceStatus=port=>({candidates:port.candidates?.()??[],
  manual:['referenceImage','video','longVideo'],direct:['image','referenceImage','video'].filter(k=>typeof port.media?.[k]==='function')});
export {ownerLedger,installationAction,syncRequest,confirmedSnapshot,deliveryData,deliveredSnapshot} from './sync.mjs';
export {bindServices,probeServices,mediaRequest,prepareMedia,acceptCallback} from './services.mjs';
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
  if(port.media){
    const reply=await generationRoutes(scope,store,port)(q);
    if(reply)return JSON.stringify(reply);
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
  // Keep the compact CAS body small. Only committed file records expose the fragments.
  const large=q.op==='begin'&&q.size>inline&&typeof q.path==='string'&&q.path.startsWith('/api/files')&&
    /^(image\/(jpeg|png|webp)|video\/(mp4|webm))$/.test(q.mime);
  const split=port.savePart&&port.expandPart&&(q.op==='put'||q.op==='commit'||(large&&await port.canSplit?.()));
  const storage=split?{transaction:(s,run)=>store.transaction(s,tx=>run({...tx,
    async get(kind,id){
      const item=await tx.get(kind,id);
      if(kind==='_parts'&&item?.stored&&q.op==='commit')await port.expandPart(item);
      return item;
    },
    async put(kind,id,item){
      if(kind==='_parts'&&(await tx.get('_uploads',item.id))?.size>inline){
        const {base64,...part}=item;
        item={...part,stored:await port.savePart(base64)};
      }
      return tx.put(kind,id,item);
    }
  }))}:store;
  const act=businessAction(scope,storage,{maxBytes:split?32*1024*1024:inline,chat:port.chat,canvasMedia,nodeInputs});
  const business=caller(scope,'business');
  const maxGroup=port.expandBatch&&port.maxGroup===8?8:4;
  if(q.op==='get'&&q.count!==undefined&&port.expandPart){
    if(!Number.isInteger(q.count)||q.count<1||q.count>maxGroup||!Number.isSafeInteger(q.index))return JSON.stringify({status:400});
    // Each batch uses one scoped read snapshot. Keep the normal business and
    // file checks on every index, without sharing a transaction across actions.
    try{
      return await store.transaction(scope,async tx=>{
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
  if(split&&large&&port.maxGroup===8&&reply.status===200)reply.data.pair=true;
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
