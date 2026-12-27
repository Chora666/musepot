// Server-only adapter. No transport is installed by default. A host must resolve
// an immutable grant and claim the exact prepared job atomically before sending.
import {requireValue as check} from './records.mjs';
import {video2Request} from './video2.mjs';
import {prepareMedia} from './services.mjs';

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

// Optional Model API edits. The host claims the exact request, then validates
// and stores the returned WebP privately. No key or base64 enters the canvas.
export function image2Api({enabled=false,apiKey,transport,jobs}={}){
  if(enabled!==true)return null;
  check(typeof apiKey==='string'&&/^\S+$/.test(apiKey)&&typeof transport==='function'&&
    ['resolve','claim','save'].every(k=>typeof jobs?.[k]==='function'),503,'Image provider unavailable');
  const model='muse-image-2.0';
  const sizes={'16:9':'2048x1152','9:16':'1152x2048','1:1':'1600x1600','4:3':'1536x1152','3:4':'1152x1536'};
  const port=mediaProviders({referenceImage:{
    resolve:key=>jobs.resolve(key),claim:job=>jobs.claim(job),
    async send({requestId,body}){
      let result;
      try{
        const response=await transport('https://api.meta.ai/v1/images/edits',{
          method:'POST',redirect:'error',headers:{Authorization:'Bearer '+apiKey,'Content-Type':'application/json'},
          body:JSON.stringify(body)
        });
        if(response?.ok===true&&!response.redirected)result=await response.json();
      }catch{check(false,502,'Image transport failed');}
      const data=result?.data;
      check(Array.isArray(data)&&data.length===1&&typeof data[0]?.b64_json==='string'&&
        data[0].b64_json.length>0,502,'Invalid image response');
      return jobs.save(requestId,data[0].b64_json);
    }
  }}).referenceImage;
  return {...port,prepare(request,key,grant){
    check(grant?.model===model,403,'Unapproved image model');
    const job=port.prepare(prepareMedia('referenceImage',request,grant),key,grant);
    const {images,prompt,ratio}=job.body;
    check(images.length<=10,422,'Too many reference images');
    const roles=images.flatMap((image,i)=>image.use?['Image '+(i+1)+': '+image.use]:[]);
    return {...job,body:{model,prompt:[prompt,...roles].join('\n'),...(ratio?{size:sizes[ratio]}:{}),
      output_format:'webp',images:images.map(({fileId})=>({file_id:fileId}))}};
  }};
}
