// Server-only adapter. No transport is installed by default. A host must resolve
// an immutable grant and claim the exact prepared job atomically before sending.
import {requireValue as check} from './records.mjs';
import {video2Request} from './video2.mjs';

export const mediaKinds=['transcribe','dictation','referenceImage','video','longVideo','editing'];

function plan(branch,q,grant){
  if(branch==='dictation'){
    const bytes=new Uint8Array(q.pcm.length*2);
    const view=new DataView(bytes.buffer);
    q.pcm.forEach((v,i)=>view.setInt16(2*i,v,true));
    return {encoding:'pcm_s16le',channels:1,rate:q.rate,session:q.session,index:q.index,final:q.final,bytes};
  }
  if(branch==='video'||branch==='longVideo'){
    const references=q.references.map(r=>({...r,role:r.role??'image'}));
    return {shots:[video2Request(branch,{...q,references},grant)]};
  }
  const sources=grant.assets.map(a=>{
    check(typeof a.fileId==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(a.fileId),422,'Missing approved file');
    return {fileId:a.fileId,mime:a.mime,revision:a.revision};
  });
  if(branch==='transcribe')return {source:sources[0]};
  if(branch==='referenceImage')return {prompt:q.prompt,...(q.ratio?{ratio:q.ratio}:{}),
    images:sources.map((source,i)=>q.references[i].use?{...source,use:q.references[i].use}:source)};
  if(branch==='editing')return {unit:'frame',cuts:q.cuts.map(({start,end},i)=>({source:sources[i],start,end}))};
  check(false,422,'Unknown media request');
}

export function mediaProviders(ports={}){
  const providers={};
  for(const branch of mediaKinds){
    const port=ports[branch];
    if(!port||!['resolve','claim','send'].every(k=>typeof port[k]==='function'))continue;
    providers[branch]={
      resolve:key=>port.resolve(key),
      prepare(request,key,grant){
        check(grant?.approved===true&&grant.branch===branch&&grant.project===request.project&&
          grant.requestId===key&&request.requestId===key&&JSON.stringify(grant.request)===JSON.stringify(request),
          403,'Request not approved');
        return {branch,requestId:key,project:request.project,body:plan(branch,request,grant)};
      },
      async invoke(job){
        check(job?.branch===branch&&await port.claim(job)===true,409,'Stale or duplicate job');
        return port.send(job);
      }
    };
  }
  return providers;
}
