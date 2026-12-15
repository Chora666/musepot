import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { checkTakeBudget, previewDirective, skillFiles, verifyBundle } from '../../tools/video-workbench.mjs';
import { issue, aspects, modelPrompt, type Spec } from '../shared/studio.ts';
import { clipSeconds, maxSeconds } from '../shared/longVideo.ts';
import { get } from './db.ts';
import { checkFiles } from './inputs.ts';
import { verifyCanvas } from './studio.ts';

const settings=z.strictObject({
  mode:z.enum(['long-take','director']),
  enhanceConsistency:z.boolean(), autoOptimize:z.boolean(),
  allowGeneratedFrames:z.boolean(), allowAmbientGain:z.boolean(), events:z.string(),
});
const request=z.strictObject({
  shot:z.string().optional(), node:z.string().optional(), canvas:z.string().optional(), chat:z.string().optional(),
  spec:z.custom<Spec>(isSpec), original:z.custom<Spec>(isSpec).optional(), options:settings,
});
function isSpec(s:unknown) {
  const v=s as Spec;
  return v?.video===true && (v.seconds===undefined||typeof v.seconds==='number') && !v.whitebox && typeof v.prompt==='string' && aspects.includes(v.aspect)
    && typeof v.mode==='string' && (v.userPrompt===undefined||typeof v.userPrompt==='string')
    && Array.isArray(v.refs) && v.refs.every(r=>r && typeof r.use==='string' &&
      [r.file,r.text,r.take,r.mention].every(field=>field==null||typeof field==='string') &&
      (!r.media||r.media==='video'||r.media==='image'));
}
function reject(message:string):never {throw Object.assign(new Error(message),{status:409});}
const read=(path:string)=>readFileSync(new URL('../../skills/'+path,import.meta.url),'utf8');

// Keep the verified rule bundle bound to this request until delivery.
export async function planVideo(body:unknown) {
  const parsed=request.safeParse(body);
  if(!parsed.success) reject('请核对视频模式、参考与时长');
  const {shot,node,canvas,chat,spec,original,options:o}=parsed.data;
  if([shot,node,canvas,chat].filter(Boolean).length!==1)reject('请选择一个视频来源');
  const row=shot?get('shots',shot):node?get('canvas_nodes',node):chat?get('messages',chat):get('canvases',canvas!);
  if(!row||row.deleted_at)reject('来源已移除');
  if(node) {
    if(!original)reject('请重新核对画布输入');
    verifyCanvas(node,spec,original);
  }
  if(canvas&&spec.refs.length)reject('请核对快速创作参数');
  const error=issue(spec,true);
  if(error)reject(error);
  if(o.allowAmbientGain&&(!o.autoOptimize||o.mode!=='long-take'))reject('请核对环境音权限');
  checkFiles(spec.refs);
  const references=spec.refs.flatMap((r,i)=>{
    if(!r.file)return [];
    const file=get('files',r.file)!;
    if(r.take) {
      const t=get('takes',r.take);
      if(!t||t.deleted_at||t.status!=='done'||t.file!==file.id)reject('参考版本已变化');
    }
    return [{order:i+1,fileRef:file.id,version:r.take||file.updated_at,purpose:r.use||'参考',role:r.role||'ref'}];
  });
  const fps=24, seconds=spec.seconds??null, maxClipSeconds=clipSeconds;
  const targetFrames=seconds===null?null:seconds*fps;
  const snapshot={
    source:{kind:shot?'storyboard':chat?'chat':'canvas',id:row.id,version:row.updated_at},
    operation:'plan',mode:o.mode,durationMode:seconds===null?'auto':'fixed',seconds,fps,targetFrames,aspect:spec.aspect,
    inputMode:spec.mode,brief:modelPrompt(spec.prompt,spec.aspect),requiredEvents:o.events.split('\n').map(s=>s.trim()).filter(Boolean),
    references,context:spec.refs.flatMap((r,i)=>r.text?[{order:i+1,text:r.text,purpose:r.use}]:[]),
    enhanceConsistency:o.enhanceConsistency,autoOptimize:o.autoOptimize,
    allowGeneratedFrames:o.allowGeneratedFrames,allowAmbientGain:o.allowAmbientGain,
    limits:{images:0,videos:0,retakes:0,maxClipSeconds},
  };
  // Capacity estimate only. A host must replan around the actual actions and seams.
  const slots=[{maxFrames:fps*maxClipSeconds,trimFrames:0}];
  while(targetFrames!==null && checkTakeBudget(targetFrames,[],slots).netGap>0)
    slots.push({maxFrames:fps*maxClipSeconds,trimFrames:fps/2});
  try {
    const manifest=JSON.parse(read('manifest.json'));
    const files=Object.fromEntries(skillFiles.map(name=>[name,read(name)]));
    await verifyBundle(manifest,files);
    const d=await previewDirective(true,snapshot,manifest,files);
    if(!d)throw Error();
    const fingerprint=createHash('sha256').update(JSON.stringify({d,maxSeconds})).digest('hex');
    return {maxSeconds,snapshot,version:d.version,sha256:d.sha256,fingerprint,dispatchCount:0,
      directive:d, produce:(confirmed:Record<string,unknown>)=>previewDirective(true,
        {...snapshot,...confirmed,operation:'produce'},manifest,files),
      segments:targetFrames===null?null:slots.length,reserveFrames:targetFrames===null?null:(slots.length-1)*fps/2,
      spareFrames:targetFrames===null?null:slots.length*maxClipSeconds*fps-targetFrames};
  } catch {reject('长视频规则缺失或校验失败，请恢复同版规则包后重试');}
}
