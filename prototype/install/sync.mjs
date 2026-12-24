// Server only. No caller, scope, approval or storage handle comes from the payload.
import {installationData} from './progress.mjs';

const identity=['user','target','job','build','version'];
const filled=value=>typeof value==='string' && value.trim().length>0;
const error=(status,message)=>({status,error:message});
const matches=(scope,value)=>identity.every(k=>filled(scope?.[k]) && scope[k]===value?.[k]);
const authorized=(scope,caller,op)=>caller?.verified===true && caller.permission===op && matches(scope,caller);
const validLength=rows=>Array.isArray(rows) && rows.length>=1 && rows.length<=500;

// Preserve key order for the wire digest. No work, feature or authorization log is sent.
function project(report,phase,version){
  const progress=report.progress.map((e,i)=>{
    const row={step:e?.step,item:e?.item,result:e?.result,at:e?.at};
    for(const key of Object.keys(row)){
      if(!filled(row[key]))throw Error('report.progress['+i+'].'+key);
    }
    for(const key of ['evidence','counts','next'])if(filled(e[key]))row[key]=e[key];
    return row;
  });
  const {preparation}=installationData({version,progress,checks:report.checks},phase);
  return {progress,checks:preparation?[{id:'I1',preparation}]:[]};
}

export function syncRequest(report,scope,previous,phase='verifying'){
  if(!['target','build','version'].every(k=>filled(scope[k])&&report[k]===scope[k]))
    throw Error('Installation scope mismatch');
  if(!validLength(report.progress))throw Error('report.progress');
  if(previous && (!Number.isSafeInteger(previous.seq)||previous.seq<1||!filled(previous.hash)))
    throw Error('Invalid previous receipt');
  if(report.authorizationLog?.events?.some(e=>e.userChoice==='待确认'))phase='awaitingConfirmation';
  return {op:'installationSync',version:scope.version,phase,seq:previous?previous.seq+1:1,
    ...(previous && {prevHash:previous.hash}),report:project(report,phase,scope.version)};
}

async function digest({seq,phase,report}){
  const bytes=new TextEncoder().encode(JSON.stringify({seq,phase,report}));
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
}

// The owner can record only these observations. No phase conclusion or installer grant.
export async function ownerLedger(scope,checkedAt,startedAt,confirmedAt=null){
  const times=[checkedAt,startedAt,...(confirmedAt===null?[]:[confirmedAt])];
  if(times.some((t,i)=>!Number.isSafeInteger(t)||t<=0||(i&&t<times[i-1])))throw Error('Invalid installation clock');
  const binding=await digest({seq:0,phase:'owner',report:[scope.version,scope.target,scope.build,checkedAt]});
  const progress=[{step:'0',item:'所有者自检读回',result:'通过',at:new Date(startedAt*1000).toISOString(),evidence:binding}];
  const entry={seq:1,phase:'awaitingConfirmation',report:{progress,checks:[]}};
  const first=await digest(entry);
  if(confirmedAt!==null){
    progress.push({step:'0',item:'首笔账本读回确认',result:'通过',at:new Date(confirmedAt*1000).toISOString(),evidence:first});
    entry.seq=2;
  }
  return {...entry,hash:entry.seq===1?first:await digest(entry),origin:'owner',checkedAt,startedAt,confirmedAt};
}

// Verify the exact persisted entry against the write receipt, not just its row count.
export async function confirmedSnapshot(scope,stored,receipt){
  if(!stored||!receipt||stored.seq!==receipt.seq||stored.hash!==receipt.hash||await digest(stored)!==receipt.hash)return null;
  return {...installationData({...stored.report,version:scope.version},stored.phase),build:scope.build};
}

// The host keys storage by all five scope fields and checks active build in the CAS.
export function installationAction(scope,store){
  return async (caller,request)=>{
    const op=request?.op;
    if(op!=='installation' && op!=='installationSync')return error(400,'op');
    if(!authorized(scope,caller,op))return error(403,'Installation scope denied');
    if(request.version!==scope.version)return error(409,'version');
    const previous=await store.load(scope);
    if(op==='installation'){
      if(!previous)return error(503,'Installation not synchronized');
      return {status:200,data:installationData({...previous.report,version:scope.version},previous.phase)};
    }
    const {seq,phase,report,prevHash}=request;
    if(Object.keys(request).some(k=>!['op','version','phase','seq','prevHash','report'].includes(k)))
      return error(400,'Unknown field');
    if(!validLength(report?.progress))return error(400,'report.progress');
    if(report.checks!==undefined&&!Array.isArray(report.checks))return error(400,'report.checks');
    if(!Number.isSafeInteger(seq)||seq<1)return error(400,'seq');
    if(!['installing','verifying','repairing','blocked','awaitingConfirmation'].includes(phase))return error(400,'phase');
    let normalized;
    try{normalized=project(report,phase,scope.version);}catch(e){return error(422,e.message);}
    const hash=await digest({seq,phase,report:normalized});
    if(previous?.seq===seq && previous.hash===hash)return {status:200,data:{seq,hash,duplicate:true}};
    if(seq!==(previous?.seq??0)+1 || prevHash!==previous?.hash)return error(409,'seq or prevHash');
    if(previous?.report.progress.some((e,i)=>JSON.stringify(e)!==JSON.stringify(normalized.progress[i])))
      return error(409,'Changed ledger prefix');
    const next={seq,hash,phase,report:normalized};
    if(await store.compareAndSwap(scope,seq-1,next)!==true)return error(409,'Concurrent update');
    return {status:200,data:{seq,hash,recordCount:normalized.progress.length}};
  };
}

// Pure decision inside a host transaction. No public delivery action or write.
// review and approval must be independently read from trusted records under lock.
export async function deliveryData(scope,caller,{ledger,review,approval}){
  if(!authorized(scope,caller,'deliver'))return error(403,'Delivery denied');
  if(ledger?.phase!=='verifying'||!validLength(ledger.report?.progress)||
     !Number.isSafeInteger(ledger.seq)||ledger.seq<1||await digest(ledger)!==ledger.hash)
    return error(409,'Invalid delivery ledger');
  for(const record of [review,approval]){
    if(!matches(scope,record)||record.verified!==true||record.seq!==ledger.seq||record.hash!==ledger.hash)
      return error(403,'Unverified delivery record');
  }
  const limits=review.limits;
  if(approval.permission!=='deliver'||approval.approved!==true||!Array.isArray(limits)||
     !limits.every(filled)||JSON.stringify(limits)!==JSON.stringify(approval.limits))
    return error(403,'Missing matching user approval');
  const data=installationData({...ledger.report,version:scope.version},ledger.phase,true);
  const partial=data.rows.some(row=>row.state==='limited');
  if(data.rows[9].state!=='done'||data.rows.some(row=>!['done','limited'].includes(row.state))||
     partial!==(limits.length>0)||review.installationExit!==(partial?2:0))
    return error(409,'Incomplete review');
  return {status:200,data:{...data,phase:'ready',entryReady:true,partialApproved:partial}};
}

// Rebuild the public view from the durable ledger on every cold start. The
// protected decision is never substituted by an owner or a page receipt.
export async function deliveredSnapshot(scope,ledger,decision){
  if(!decision||!ledger||ledger.phase!=='verifying'||decision.build!==scope.build||
     decision.seq!==ledger.seq||decision.hash!==ledger.hash||await digest(ledger)!==ledger.hash||
     typeof decision.partialApproved!=='boolean')return null;
  const data=installationData({...ledger.report,version:scope.version},ledger.phase,true);
  if(data.rows[9].state!=='done'||data.rows.some(row=>!['done','limited'].includes(row.state))||
     decision.partialApproved!==data.rows.some(row=>row.state==='limited'))return null;
  return {...data,phase:'ready',entryReady:true,partialApproved:decision.partialApproved};
}
