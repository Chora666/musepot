// Optional server-side request mapper. No SDK inference, upload, network or key access.
import {requireValue as check} from './records.mjs';
const sizes={'16:9':'1280x720','9:16':'720x1280','4:3':'960x720','3:4':'720x960','1:1':'720x720','21:9':'1680x720'};
const id=x=>typeof x==='string'&&/^[a-zA-Z0-9_-]{1,128}$/.test(x);
const model='muse-video-2.0';

export function video2Request(branch,input,grant){
  const valid=ok=>check(ok,422,'Invalid Video 2 request');
  valid(['video','longVideo','editing'].includes(branch)&&id(input?.requestId)&&id(input.project));
  check(grant?.approved===true&&grant.model===model&&grant.branch===branch&&
    grant.project===input.project&&grant.requestId===input.requestId,403,'Unapproved video job');
  const {prompt,seconds:duration,ratio='16:9',references=[]}=input;
  valid(typeof prompt==='string'&&prompt.trim()&&Number.isInteger(duration)&&duration>=4&&duration<=30);
  valid(Object.hasOwn(sizes,ratio)&&typeof ratio==='string'&&Array.isArray(references));
  // An exact timeline is not a generative edit. Longer sequences submit one approved shot at a time.
  valid(input.cuts===undefined&&input.segments===undefined);
  check(Array.isArray(grant.assets)&&grant.assets.length===references.length,403,'Unapproved references');
  const body={model,prompt,duration,ratio,resolution:'720p'};
  const refs={Image:[],Video:[],Audio:[]};
  let frames=0,audioBytes=0;
  for(const [i,ref] of references.entries()){
    const item=grant.assets[i];
    check(id(ref?.asset)&&item?.asset===ref.asset&&item.role===ref.role,403,'Wrong reference');
    check(Number.isSafeInteger(ref.revision)&&ref.revision>=0&&ref.revision===item.revision,409,'Stale reference');
    const key=item.videoId!==undefined?'video_id':'file_id';
    const value=key==='video_id'?item.videoId:item.fileId;
    valid(id(value)&&!(item.fileId!==undefined&&item.videoId!==undefined));
    const source={[key]:value};
    if(item.role==='image'){
      valid(key==='file_id'&&['image/jpeg','image/png','image/webp'].includes(item.mime));
      refs.Image.push(source);
    }else if(item.role==='audio'){
      valid(key==='file_id'&&['audio/wav','audio/mpeg'].includes(item.mime)&&Number.isSafeInteger(item.bytes)&&item.bytes>0);
      audioBytes+=item.bytes;
      refs.Audio.push(source);
    }else{
      valid(['video','previous'].includes(item.role)&&['video/mp4','video/quicktime'].includes(item.mime));
      valid(item.fps===24&&item.rotation===0&&Number.isSafeInteger(item.frames)&&item.frames>=96&&Object.values(sizes).includes(item.size));
      frames+=item.frames;
      if(item.role==='previous'){
        valid(!body.previous_video&&item.size===sizes[ratio]);
        body.previous_video=source;
      }else refs.Video.push(source);
    }
  }
  valid(refs.Image.length<=20&&refs.Video.length<=5&&refs.Audio.length<=5&&frames<=720&&audioBytes<=128*1024*1024);
  valid(branch!=='editing'||refs.Video.length>0);
  valid((branch==='longVideo')===!!body.previous_video);
  for(const [,kind,index] of prompt.matchAll(/@(image|video|audio)(\d+)/gi))
    valid(Object.hasOwn(refs,kind)&&/^[1-9]\d*$/.test(index)&&Number(index)<=refs[kind].length);
  for(const [kind,items] of Object.entries(refs))if(items.length)body['reference_'+kind.toLowerCase()+'s']=items;
  if(grant.safetyIdentifier!==undefined){
    valid(id(grant.safetyIdentifier)&&grant.safetyIdentifier.length<=64);
    body.safety_identifier=grant.safetyIdentifier;
  }
  return body;
}

// Polling is separate from creation. A failure never produces another paid POST.
export function video2Job(job,expectedId){
  check(id(job?.id)&&job.model===model&&(!expectedId||job.id===expectedId),409,'Unexpected video job');
  check(['queued','in_progress','completed','failed'].includes(job.status),422,'Unknown video status');
  const path='/v1/videos/'+job.id;
  const result={id:job.id,status:job.status};
  if(job.status==='failed')return {...result,retryable:job.error?.retryable===true};
  if(job.status==='completed')return {...result,content:path+'/content'};
  return {...result,poll:path};
}

// Host supplies a metered HTTP transport and a durable, scope-bound job store.
// reserve must atomically match the approved request AND claim it before POST.
// An ambiguous network result leaves the claim in place for reconciliation.
export function video2Api({enabled=false,apiKey,transport,jobs}={}){
  if(enabled!==true)return null;
  check(typeof apiKey==='string'&&/^\S+$/.test(apiKey)&&typeof transport==='function'&&
    ['resolve','reserve','load','save'].every(k=>typeof jobs?.[k]==='function'),503,'Video provider unavailable');
  async function send(path,body){
    const headers={Authorization:'Bearer '+apiKey};
    if(body)headers['Content-Type']='application/json';
    let response;
    try{
      response=await transport('https://api.meta.ai/v1/videos'+path,{
        method:body?'POST':'GET',headers,redirect:'error',...(body?{body:JSON.stringify(body)}:{})
      });
    }catch{check(false,502,'Video transport failed');}
    check(response?.ok===true&&!response.redirected,502,'Video API rejected request');
    if(path.endsWith('/content')){
      check(response.headers.get('content-type')?.split(';')[0]==='video/mp4'&&response.body,502,'Invalid video content');
      return response.body;
    }
    try{return await response.json();}catch{check(false,502,'Invalid video response');}
  }
  async function save(key,response,expected){
    const job=video2Job(response,expected);
    check(await jobs.save(key,job)===true,409,'Job state conflict');
    return job;
  }
  return {
    binding(branch){
      check(['video','longVideo','editing'].includes(branch),422,'Invalid video branch');
      return {model,resolve:requestId=>jobs.resolve(branch,requestId),
        prepare:(body,requestId)=>({body,requestId}),
        async invoke({body,requestId}){
          check(id(requestId)&&await jobs.reserve(branch,requestId,body)===true,409,'Unapproved or duplicate job');
          return save(requestId,await send('',body));
        }};
    },
    async poll(requestId){
      const job=id(requestId)&&await jobs.load(requestId);
      check(id(job?.id)&&['queued','in_progress'].includes(job.status),409,'No pending job');
      return save(requestId,await send('/'+job.id),job.id);
    },
    async content(requestId){
      const job=id(requestId)&&await jobs.load(requestId);
      check(id(job?.id)&&job.status==='completed',409,'Video unavailable');
      return send('/'+job.id+'/content');
    }
  };
}
