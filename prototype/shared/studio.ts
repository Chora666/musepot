import { EN } from './i18n-en.ts';
import { SHOT_SIZES } from './labels.ts';
import { clipError, durationError } from './longVideo.ts';
import type { Shot, Take, OutlineNode, Project } from './model.ts';

export const roles = ['人物', '服装', '场景', '道具', '动作', '风格'] as const;
export type Role = typeof roles[number];
export type Link = { id: string; uses: Role[]; fixed?: string; reason?: string };
export type Settings = {
  mode?: '智能' | '指定' | '独立'; links?: Link[]; excluded?: string[];
  autoLongVideo?: boolean; video?: boolean; aspect?: string; target?: string; materials?: {file:string; name:string}[];
};
export type Ref = {
  name:string; use:string; contextOnly?:boolean; reason?:string; text?:string; file?:string; poster?:string; shot?:string; take?:string; missing?:boolean; slot?:number;
  media?:'video'|'image'; mention?:string; sourceId?:string; role?:'ref'|'first'|'last';
};
export type Spec = {
  previous?:{take:string;file:string};
  prompt: string; video: boolean; seconds?: number; aspect: string; refs: Ref[];
  frame: number; label: string; mode: string; userPrompt?:string; whitebox?:import('./model.ts').GenInput['whitebox'];
};
export const aspects = ['16:9','9:16'];
export const generationAspect = (value?:string) => value && aspects.includes(value) ? value : aspects[0];
// 只在派发和规划边界拼接。编辑、确认、再创作均保留原始描述。
// 前缀跟随描述本身的语言：含汉字用中文标签，纯英文描述用英文标签，不改写用户原文。
// 内置引用编号不代表用户描述的语言，模型仍接收原编号。
const chineseDescription = (text: string) => {
  const words = text.replace(/@(?:图片|视频)\d+/g, '').trim();
  return !words || /\p{Script=Han}/u.test(words);
};
export function modelPrompt(prompt:string,aspect?:string) {
  return (chineseDescription(prompt) ? '画面比例：' : 'Aspect ratio: ')+generationAspect(aspect)+'\n'+prompt;
}
export const number = (index: number) => '镜 ' + String(index + 1).padStart(2, '0');
export function shotSeconds(s:Shot) {
  const override=s.studio?.target;
  return override===undefined?s.duration:override===''?null:Number(override);
}
const SHOT_LABELS = { zh: ['景别：', '运镜：', '动作：', '台词：', '声音：'], en: ['Shot size: ', 'Camera: ', 'Action: ', 'Dialogue: ', 'Sound: '] };
export const shotPrompt = (s: Shot) => {
  if (s.ai_prompt?.trim()) return s.ai_prompt.trim();
  const fields = [s.camera_move, s.action, s.dialogue, s.sound];
  const size = s.shot_size;
  const builtin = size && SHOT_SIZES.includes(size);
  const zh = chineseDescription([s.visual, builtin ? '' : size, ...fields].join(' '));
  const labels = SHOT_LABELS[zh ? 'zh' : 'en'];
  fields.unshift(!zh && builtin ? EN[size] : size);
  return [s.visual, ...fields.map((v, i) => v && labels[i] + v)].filter(Boolean).join('\n');
};

export function suggest(s:Shot, all:Shot[], scene?:OutlineNode):Link[] {
  const prefs=s.studio??{};
  if(prefs.mode==='独立')return [];
  if(prefs.mode==='指定')return (prefs.links??[]).filter(l=>l.id!==s.id);
  const text=[s.visual,s.action,s.ai_prompt,s.transition].filter(Boolean).join(' ');
  if(!s.outline_id||!text.trim()||/闪回|转场|多年后|次日|flashback|next day/i.test(text))return [];
  const index=all.findIndex(x=>x.id===s.id);
  const eligible=(x:Shot)=>x.project_id===s.project_id&&x.outline_id===s.outline_id&&x.id!==s.id&&
    !x.deleted_at&&!prefs.excluded?.includes(x.id)&&!!(x.chosen||shotPrompt(x).trim());
  const before=all.slice(0,index).filter(eligible);
  const after=all.slice(index+1).filter(eligible);
  const names=(scene?.characters||'').split(/[、,，;；/\n]/).map(x=>x.trim()).filter(x=>x&&text.includes(x));
  const same=(x:Shot)=>names.length?names.some(n=>shotPrompt(x).includes(n)):
    !!text.match(/[\p{Script=Han}]{2,}|[a-z]{3,}/giu)?.some(word=>shotPrompt(x).includes(word.slice(0,2)));
  const pool=[...before,...after];
  const anchor=pool.find(x=>x.chosen&&same(x))??pool.find(same)??pool.find(x=>x.chosen)??before.at(-1)??after[0];
  if(!anchor)return [];
  const uses:Role[]=[];
  if(same(anchor)){
    uses.push('人物');
    if(!/换装|换上|脱下|换了|changes? clothes/i.test(text))uses.push('服装');
  }
  uses.push('场景');
  const links:Link[]=[{id:anchor.id,uses,reason:uses.includes('人物')?'同场人物与造型':'同场空间与光线'}];
  const prev=before.at(-1);
  if(prev&&prev!==anchor&&same(prev))links.push({id:prev.id,uses:['动作'],reason:'承接上一镜的动作'});
  return links;
}

export type Analysis = {refs:Ref[]; source:'local'|'muse'; revision:string};
export function shotSpec(s: Shot, all: Shot[], takes: Take[], scene?: OutlineNode, project?: Project, choices?:Link[]): Spec {
  const prefs = s.studio ?? {};
  const video = prefs.video !== false;
  const mode = prefs.mode ?? '智能';
  const idx = all.findIndex(x => x.id === s.id);
  const refs:Ref[]=[];
  for(const link of choices??suggest(s,all,scene)){
    const i=all.findIndex(x=>x.id===link.id&&x.project_id===s.project_id&&!x.deleted_at);
    const origin=all[i];
    const takeId=link.fixed||origin?.chosen;
    const take=takeId?takes.find(t=>t.id===takeId&&t.shot_id===link.id&&t.status==='done'&&!t.deleted_at):undefined;
    const missing=!origin||!!takeId&&(!take||!!take.fileMissing);
    if(mode==='智能'&&missing)continue;
    const media=!video&&mode==='智能'&&take?.spec.video?undefined:take;
    const prompt=take?.spec.prompt||origin?.visual||'';
    const action=take?prompt.match(/^(?:动作：|Action: )(.+)$/m)?.[1]:origin?.action;
    const text=link.uses.length===1&&link.uses[0]==='动作'&&action?action:prompt.split('\n')[0];
    refs.push({name:origin?number(i):'来源已移除',use:link.uses.join(' · '),reason:link.reason,
      text,shot:link.id,take:take?.id,file:media?.file,poster:media?.poster,media:media?(media.spec.video?'video':'image'):undefined,missing});
  }
  const sceneNote = [scene?.location, scene?.emotion, project?.overview?.visual||project?.overview?.mood].filter(Boolean).join('，');
  if (mode === '智能' && sceneNote) refs.push({name: scene?.title || '项目', use:'环境 · 风格', text:sceneNote});
  for (const m of prefs.materials ?? []) refs.push({name:m.name, file:m.file, poster:m.file, use:'参考图'});
  const seconds = shotSeconds(s) ?? undefined;
  return { prompt:shotPrompt(s), video, seconds: video ? seconds : undefined, aspect:generationAspect(prefs.aspect), refs,
    frame: [0,1,2,4,3,5][idx % 6] ?? 0, label:number(idx), mode };
}

export function issue(spec: Spec, longVideo=false) {
  const box=spec.whitebox;
  if(box&&(typeof box.layout!=='string'||!Array.isArray(box.points)||box.points.some(p=>
    !p||typeof p.id!=='string'||typeof p.label!=='string'||!['person','camera','prop'].includes(p.kind)||
    ![p.x,p.y,p.angle].every(Number.isFinite))))return '请核对点位';
  if (!spec.video && spec.refs.some(r=>r.media==='video')) return '请移除视频或改为生成视频';
  if (!spec.whitebox?.points.length&&!spec.prompt.trim() && !spec.refs.some(r => r.file||r.text?.trim())) return '请填写画面或添加参考';
  if (spec.refs.some(r => r.missing)) return '请替换或移除失效的来源';
  if (!aspects.includes(spec.aspect)) return '画幅不可用';
  if (spec.mode==='首尾帧'||spec.refs.some(r=>r.role&&r.role!=='ref')) return '请使用普通参考';
  return spec.video ? (longVideo?durationError:clipError)(spec.seconds) : '';
}
