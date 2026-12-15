import { clipError, durationError } from './longVideo.ts';
import type { Shot, Take, OutlineNode, Project } from './model.ts';

export const roles = ['人物', '服装', '场景', '道具', '动作', '风格'] as const;
export type Role = typeof roles[number];
export type Link = { id: string; uses: Role[]; fixed?: string };
export type Settings = {
  mode?: '智能' | '指定' | '独立'; links?: Link[]; excluded?: string[];
  autoLongVideo?: boolean; video?: boolean; aspect?: string; target?: string; materials?: {file:string; name:string}[];
};
export type Ref = {
  name:string; use:string; text?:string; file?:string; poster?:string; shot?:string; take?:string; missing?:boolean; slot?:number;
  media?:'video'|'image'; mention?:string; sourceId?:string; role?:'ref'|'first'|'last';
};
export type Spec = {
  prompt: string; video: boolean; seconds?: number; aspect: string; refs: Ref[];
  frame: number; label: string; mode: string; userPrompt?:string; whitebox?:import('./model.ts').GenInput['whitebox'];
};
export const aspects = ['16:9','9:16'];
export const generationAspect = (value?:string) => value && aspects.includes(value) ? value : aspects[0];
// 只在派发和规划边界拼接。编辑、确认、再创作均保留原始描述。
// 前缀跟随描述本身的语言：含汉字用中文标签，纯英文描述用英文标签，不改写用户原文。
const han = (text: string) => /\p{Script=Han}/u.test(text);
export function modelPrompt(prompt:string,aspect?:string) {
  return (han(prompt) || !prompt.trim() ? '画面比例：' : 'Aspect ratio: ')+generationAspect(aspect)+'\n'+prompt;
}
export const number = (index: number) => '镜 ' + String(index + 1).padStart(2, '0');
export function shotSeconds(s:Shot) {
  const override=s.studio?.target;
  return override===undefined?s.duration:override===''?null:Number(override);
}
const SHOT_LABELS = { zh: ['景别：', '运镜：', '动作：', '台词：', '声音：'], en: ['Shot size: ', 'Camera: ', 'Action: ', 'Dialogue: ', 'Sound: '] };
export const shotPrompt = (s: Shot) => {
  if (s.ai_prompt?.trim()) return s.ai_prompt.trim();
  const fields = [s.shot_size, s.camera_move, s.action, s.dialogue, s.sound];
  const text = [s.visual, ...fields].filter(Boolean).join('');
  const labels = SHOT_LABELS[han(text) || !text ? 'zh' : 'en'];
  return [s.visual, ...fields.map((v, i) => v && labels[i] + v)].filter(Boolean).join('\n');
};

export function suggest(s: Shot, all: Shot[]) {
  const prefs = s.studio ?? {};
  if (prefs.mode === '独立') return [];
  const selected = (prefs.links??[]).filter(link=>link.id!==s.id);
  if (prefs.mode === '指定' || !s.outline_id || /闪回|转场|多年后|次日/.test(shotPrompt(s))) return selected;
  const prior = all.slice(0, all.findIndex(x => x.id === s.id)).filter(x => x.outline_id === s.outline_id);
  const first = prior.find(x => x.chosen) ?? prior[0];
  const last = prior.at(-1);
  function add(src: Shot | undefined, uses: Role[]) {
    if (!src || prefs.excluded?.includes(src.id) || selected.some(x => x.id === src.id)) return;
    selected.push({ id: src.id, uses });
  }
  const same = !/男子|男人|陌生人|列车驶/.test(shotPrompt(s));
  const costume = !/换装|换上|脱下|换了/.test(shotPrompt(s));
  add(first, same ? (costume ? ['人物','服装','场景'] : ['人物','场景']) : ['场景','风格']);
  if (same && last && !/男子|男人|陌生人|列车驶/.test(shotPrompt(last))) add(last, ['动作']);
  return selected;
}

export function shotSpec(s: Shot, all: Shot[], takes: Take[], scene?: OutlineNode, project?: Project): Spec {
  const prefs = s.studio ?? {};
  const video = prefs.video !== false;
  const mode = prefs.mode ?? '智能';
  const idx = all.findIndex(x => x.id === s.id);
  const refs: Ref[] = suggest(s, all).map(link => {
    const i = all.findIndex(x => x.id === link.id);
    const origin = all[i];
    const takeId = link.fixed || origin?.chosen;
    const take = takes.find(t => t.id === takeId && t.shot_id===link.id && t.status === 'done');
    const text = take?.spec.prompt || origin?.visual || '';
    const context=mode==='智能' && !link.fixed && origin?.outline_id===s.outline_id;
    const facts: Record<Role,string> = {
      人物: text.match(/小雨|男子|男人|女孩|少年/)?.[0] || (context&&scene?.characters) || '人物外观',
      服装: text.match(/(?:黄色|深色|黑色|白色|红色)?(?:雨衣|大衣|外套|衬衣)/)?.[0] || '服装造型',
      场景: text.match(/[^。\n，]*站台[^。\n，]*/)?.[0] || (context&&scene?.location) || '环境',
      道具: text.match(/车票|电话|手机|雨伞/)?.[0] || '道具造型',
      动作: take ? text.match(/^动作：(.+)$/m)?.[1]||text.split('\n')[0] : origin?.action || text.split('\n')[0],
      风格: (context&&(project?.overview.visual || project?.overview.mood)) || '光色'
    };
    return { name: origin ? number(i) : '来源已移除', use: link.uses.join(' · '),
      text: link.uses.map(k => facts[k]).filter(Boolean).join('，'), shot: link.id, take: take?.id,
      file: take?.file, poster: take?.poster, media:take?(take.spec.video?'video':'image'):undefined, missing: !origin || (!!takeId && !take) };
  });
  const sceneNote = [scene?.location, scene?.emotion, project?.overview.visual].filter(Boolean).join('，');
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
