import {canvasSources} from './sources.ts';
import {businessAction} from './business.mjs';
import {conditionalStore,TABLES} from './records.mjs';
import {installationAction,syncRequest} from './sync.mjs';

const caller=(scope,permission)=>({...scope,permission,verified:true});
export async function advance(scope,previous){
  const progress=[...(previous?.report.progress??[])];
  const at=new Date().toISOString();
  if(!previous){
    progress.push({step:'0',item:'隔离环境与所有者',result:'通过',at,evidence:'owner-empty'});
  }else{
    progress.push({step:'0',item:'阶段结论',result:'通过',at,evidence:'owner and dedicated row',counts:'1/1',next:'1.1'});
    progress.push({step:'1.1',item:'工作台持久化联测',result:'进行中',at});
  }
  let next;
  const sync=installationAction(scope,{load:async()=>previous,compareAndSwap:async(_,seq,data)=>{
    if(seq!==(previous?.seq??0))return false;
    next=data;
    return true;
  }});
  const response=await sync(caller(scope,'installationSync'),syncRequest({...scope,progress},scope,previous));
  if(!next||response.status!==200)throw Error('ledger');
  // Caller atomically publishes this draft, with the old phase as precondition.
  return next;
}
export async function dispatch(scope,port,payload,ledger){
  const q=JSON.parse(payload);
  if(q?.op==='installation'){
    const read=installationAction(scope,{load:async()=>ledger});
    return JSON.stringify(await read(caller(scope,'installation'),q));
  }
  if(!['request','begin','put','get','commit'].includes(q?.op))
    return JSON.stringify({status:403,error:'Action disabled'});
  const store=conditionalStore(async()=>{
    const row=await port.load();
    return row?{...scope,...row,entryReady:true}:null;
  },(_,seq,body)=>port.commit(seq,body));
  if(q.op==='request'&&q.method==='GET'){
    const board=/^\/api\/canvas\/([a-f0-9]{16})\/sources$/.exec(q.path);
    if(board||q.path==='/api/status'||q.path==='/api/ai/actions'){
      try{
        const reply=await store.transaction(scope,async tx=>{
          const revision=await tx.get('_meta','revision')??0;
          let data=q.path==='/api/ai/actions'?[]:{generation:'disconnected',features:{},ai:'disabled',editing:false};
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
  const act=businessAction(scope,store,{maxBytes:192*1024});
  return JSON.stringify(await act(caller(scope,'business'),q));
}
export function inspectBody(body){
  const records=JSON.parse(body);
  const counts=Object.fromEntries(Object.keys(TABLES).map(k=>[k,0]));
  for(const {kind,value} of records)if(Object.hasOwn(counts,kind)&&!value.deleted_at)counts[kind]++;
  counts.revision=records.find(r=>r.kind==='_meta'&&r.id==='revision')?.value??0;
  counts.parts=records.filter(r=>r.kind==='_parts').length;
  return counts;
}
