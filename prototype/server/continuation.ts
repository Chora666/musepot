import { execFile } from 'node:child_process';
import { readFile, rename, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { Spec } from '../shared/studio.ts';
import type { Take } from '../shared/model.ts';
import { FILES_DIR, get } from './db.ts';
import { availableFile } from './inputs.ts';

const run=promisify(execFile);
function invalid():never {throw Object.assign(new Error('请核对续写来源、画幅与帧率'),{status:409});}

async function probe(path:string){
  const {stdout}=await run('ffprobe',['-v','error','-show_entries',
    'stream=codec_type,width,height,avg_frame_rate,nb_frames,duration:stream_side_data=rotation','-of','json',path]);
  const streams=JSON.parse(stdout).streams;
  const video=streams.find((s:{codec_type:string})=>s.codec_type==='video');
  const frames=Number(video?.nb_frames);
  if(!video||video.avg_frame_rate!=='24/1'||video.side_data_list?.some((s:{rotation?:number})=>s.rotation)||
    !Number.isSafeInteger(frames)||frames<96||frames>720||!(Math.abs(Number(video.duration)*24-frames)<1))invalid();
  return {path,frames,width:video.width,height:video.height,audio:streams.some((s:{codec_type:string})=>s.codec_type==='audio')};
}

export async function inspectPrevious(spec:Spec,source:{shot?:string;node?:string},nativeSize=false){
  const p=spec.previous;
  if(!p||typeof p.take!=='string'||typeof p.file!=='string'||!spec.video||!spec.prompt.trim())invalid();
  const prior=get('takes',p.take);
  const file=availableFile(p.file);
  if(!prior||prior.deleted_at||prior.status!=='done'||!prior.spec.video||prior.file!==p.file||
    !file||file.mime!=='video/mp4'||prior.spec.aspect!==spec.aspect||
    !(source.shot?prior.shot_id===source.shot:source.node&&prior.node_id===source.node))invalid();
  const info=await probe(join(FILES_DIR,file.path)).catch(invalid);
  const [w,h]=spec.aspect==='16:9'?[1280,720]:[720,1280];
  if(info.width*h!==info.height*w||nativeSize&&(info.width!==w||info.height!==h))invalid();
  return info;
}

// The provider returns only the new clip. Keep the original file immutable.
export async function joinContinuation(task:Take,path:string){
  const a=await inspectPrevious(task.spec,{shot:task.from_shot?task.shot_id??undefined:undefined,node:task.node_id});
  const b=await probe(path);
  if(a.width!==b.width||a.height!==b.height||b.frames!==task.spec.seconds!*24)invalid();
  const output=path+'.joined.mp4';
  const sound=a.audio||b.audio;
  const filters=[a,b].flatMap((clip,i)=>{
    const video='['+i+':v:0]setsar=1,setpts=PTS-STARTPTS[v'+i+']';
    if(!sound)return [video];
    const input=clip.audio?'['+i+':a:0]aresample=48000,aformat=channel_layouts=stereo,apad':'anullsrc=r=48000:cl=stereo';
    return [video,input+',atrim=duration='+clip.frames/24+',asetpts=PTS-STARTPTS[a'+i+']'];
  });
  filters.push(sound?'[v0][a0][v1][a1]concat=n=2:v=1:a=1[v][a]':'[v0][v1]concat=n=2:v=1:a=0[v]');
  try{
    await run('ffmpeg',['-v','error','-xerror','-y','-i',a.path,'-i',b.path,'-filter_complex',filters.join(';'),
      '-map','[v]',...(sound?['-map','[a]','-c:a','aac']:[]),'-c:v','libx264','-preset','veryfast','-pix_fmt','yuv420p','-movflags','+faststart',output]);
    await rename(output,path);
    return await readFile(path);
  }finally{await rm(output,{force:true});}
}
