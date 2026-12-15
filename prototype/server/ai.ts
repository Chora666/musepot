// AI 助手：只产出候选，永远不直接写回数据。前端负责「采纳/局部采纳/重生成/取消」。
import { FILES_DIR, get, insert, list, tx } from './db.ts';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { checkScene } from './recovery.ts';
import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod';

export const AI_ACTIONS: Record<string, {
  label: string;
  instruction: string;
  /** 英文界面用的任务说明，与中文说明分开维护 */
  instructionEn: string;
  shape?: 'outline' | 'shots' | 'script';
  tags: string[];
  skillRef?: string;
  autoInjectOnGenerate?: false;
}> = {
  write: { label: '自由创作', tags: ['#free-write', '#canvas-text', '#story'], instruction: '按照用户的创作要求写出完整正文，保留指定人物、事件与语气。', instructionEn: 'Write the complete text the user asks for, keeping the named characters, events and tone.' },
  polish: { label: '润色正文', tags: ['#polish'], instruction: '只返回润色后的正文。保留人物、事实、叙述视角和语气，理顺节奏，删去重复表达，不添加解释。', instructionEn: 'Return the polished passage alone. Preserve facts, characters, viewpoint and voice. Improve rhythm and remove repetition.' },
  shot_prompt: {
    label: '六段式镜头提示词',
    tags: ['#six-part-shot-prompt', '#shot-prompt', '#video-prompt', '#canvas-text', '#idea', '#story', '#script'],
    skillRef: 'chat-skills/musepot-canvas-workflow/addons/prompt-template.md',
    autoInjectOnGenerate: false,
    instruction: '把用户的一句话或草稿结构化成 2 版可直接用于视频生成（尤其适合第一镜定调）的六段式镜头提示词候选。每版必须清晰分成六段：1) 画幅与时长（如 16:9 / 9:16、10 秒内单镜节奏与质感）、2) 人物与参考锚定（保留用户已写的 @参考 编号与外观/衣着硬约束，不虚构未提到的参考图）、3) 场景与光影（空间轴线、前景/背景地标、主光与冷暖反差）、4) 分秒节拍（2-3 个可观察的物理动作时段，如 0-3s / 3-7s / 7-10s）、5) 运镜与景别（单一明确机位运动、焦点与构图变化）、6) 声音与禁令（环境声/音效/对白 + 明确的禁止事项，防穿帮与画风漂移）。严格忠实于用户原意，绝不擅自改剧情或角色。',
    instructionEn: 'Turn the user\'s line or draft into 2 six-part shot prompt candidates that can go straight to video generation (especially good for setting the tone of the first shot). Each version must be clearly split into six parts: 1) aspect ratio and duration (e.g. 16:9 / 9:16, single-shot rhythm and texture within 10 s), 2) characters and reference anchors (keep any @reference numbers and hard appearance/wardrobe constraints the user wrote; never invent references they did not mention), 3) setting and light (spatial axis, foreground/background landmarks, key light and warm/cool contrast), 4) timed beats (2-3 observable physical actions, e.g. 0-3s / 3-7s / 7-10s), 5) camera and shot size (one clear camera move, focus and framing changes), 6) sound and exclusions (ambience/effects/dialogue plus explicit things to avoid, to prevent continuity errors and style drift). Stay strictly faithful to the user\'s intent; never change the plot or characters.',
  },
  diverge: { label: '发散', tags: ['#diverge', '#idea', '#canvas-text'], instruction: '围绕这段内容发散出 4 个不同的延伸灵感，每个都具体、有画面。', instructionEn: 'Branch out from this into 4 different follow-up ideas, each concrete and visual.' },
  five: { label: '五个方向', tags: ['#five-directions', '#idea', '#story'], instruction: '给出 5 个明显不同的发展方向（例如：荒诞、温情、悬疑、讽刺、诗意），每个 2-4 句。', instructionEn: 'Give 5 clearly different directions (e.g. absurd, tender, suspense, satire, poetic), 2-4 sentences each.' },
  twist: { label: '反转', tags: ['#twist', '#idea', '#story'], instruction: '给出 3 个出人意料但合理的反转方案。', instructionEn: 'Give 3 surprising but believable twists.' },
  combine: { label: '组合', tags: ['#combine', '#idea'], instruction: '把提供的多条灵感组合成 3 个新的故事种子，说明它们如何结合。', instructionEn: 'Combine the given ideas into 3 new story seeds and explain how they fit together.' },
  story: { label: '成故事', tags: ['#story-expand', '#idea', '#story', '#canvas-text'], instruction: '把这段内容发展成 2 个完整的短故事梗概（起承转合），每个 200-400 字。', instructionEn: 'Develop this into 2 complete short story synopses with a clear setup, development, turn and resolution, 150-300 words each.' },
  outline: { label: '转大纲', tags: ['#outline', '#story'], instruction: '把这段内容转成 2 版分场大纲。', instructionEn: 'Turn this into 2 versions of a scene-by-scene outline.', shape: 'outline' },
  script: { label: '转剧本', tags: ['#script', '#story'], instruction: '把这段内容写成 2 版剧本片段（场景标题/动作/角色/对白/音效等元素）。', instructionEn: 'Write 2 versions of a script excerpt (scene headings, action, characters, dialogue, sound effects and other elements).', shape: 'script' },
  shots: { label: '拆分镜', tags: ['#shots', '#storyboard', '#outline'], instruction: '把这段内容拆成 2 版分镜表，每镜给出画面、景别、运镜、台词、声音、时长，以及一条可直接用于视频模型的提示词。', instructionEn: 'Break this into 2 versions of a shot list. For each shot give the image, shot size, camera move, dialogue, sound, duration, and one prompt that can go straight to a video model.', shape: 'shots' },
  dialogue: { label: '优化对白', tags: ['#dialogue', '#script', '#story', '#canvas-text'], instruction: '在不改变剧情的前提下，给出 3 版更自然、更有性格的对白改写。', instructionEn: 'Without changing the plot, give 3 rewrites with more natural dialogue that shows more character.' },
  absurd: { label: '增强荒诞', tags: ['#absurd', '#story', '#script'], instruction: '给出 3 版更荒诞、更有喜剧张力的改写。', instructionEn: 'Give 3 rewrites that are more absurd, with more comic tension.' },
  emotion: { label: '增强情感', tags: ['#emotion', '#story', '#script', '#canvas-text'], instruction: '给出 3 版情感更饱满但不煽情的改写。', instructionEn: 'Give 3 rewrites with fuller emotion that never turns sentimental.' },
  sound: { label: '声音重构', tags: ['#sound-design', '#script', '#shots'], instruction: '从声音设计角度重构：给出 3 个方案，写清环境声、音效、音乐、静默的使用和它们的叙事作用。', instructionEn: 'Rethink this from a sound design angle: give 3 approaches that spell out ambience, effects, music and silence and what each does for the story.' },
  consistency: { label: '一致性检查', tags: ['#consistency', '#bible', '#story', '#script'], instruction: '检查这段内容与给出的设定是否有矛盾（人物、时间线、规则、语气）。逐条列出问题和修改建议，作为 1 个候选。', instructionEn: 'Check this against the given bible for contradictions (characters, timeline, rules, tone). List each problem with a suggested fix, as 1 candidate.' },
};

const Candidate = z.object({
  label: z.string().describe('Short candidate title: 6-12 Chinese characters, or 2-6 English words'),
  text: z.string().describe('Candidate body, plain text, may span several paragraphs'),
  outline: z.array(z.object({ title: z.string(), location: z.string(), characters: z.string(), event: z.string(), emotion: z.string(), function: z.string(), duration: z.number() })).nullable(),
  shots: z.array(z.object({ visual: z.string(), shot_size: z.string(), camera_move: z.string(), dialogue: z.string(), sound: z.string(), music: z.string(), duration: z.number(), ai_prompt: z.string() })).nullable(),
  script: z.array(z.object({ kind: z.enum(['scene', 'action', 'character', 'dialogue', 'narration', 'vo', 'sfx', 'music', 'transition', 'note']), text: z.string() })).nullable(),
});
// 采纳时只接收文本字段和时长。项目、场景和排序由服务端单独确定。
const Append = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('shots'), items: z.array(Candidate.shape.shots.unwrap().element.partial().extend({ duration: z.number().nonnegative().optional() })).min(1) }),
  z.object({ kind: z.literal('outline'), items: z.array(Candidate.shape.outline.unwrap().element.partial().extend({ duration: z.number().nonnegative().optional() })).min(1) }),
  z.object({ kind: z.literal('script'), items: Candidate.shape.script.unwrap().min(1) }),
]).and(z.object({ project_id: z.string(), outline_id: z.string().optional() }));

export function appendCandidates(body: unknown) {
  const result = Append.safeParse(body);
  if (!result.success) throw Object.assign(new Error('候选格式有误，请检查时长和内容'), { status: 400 });
  const { project_id, outline_id, kind, items } = result.data;
  const table = kind === 'outline' ? 'outline_nodes' : kind === 'script' ? 'script_elements' : 'shots';
  return tx(() => {
    const p = get('projects', project_id);
    if (!p || p.deleted_at) throw Object.assign(new Error('项目已删除'), { status: 404 });
    if (kind === 'shots') checkScene(table, { project_id, outline_id });
    let sort = list(table, { project_id }).reduce((max, r) => Math.max(max, r.sort ?? 0), 0);
    for (const item of items) {
      if (!Object.entries(item).some(([k, value]) => k !== 'kind' && typeof value === 'string' && value.trim())) {
        throw Object.assign(new Error('请填写或取消勾选空白候选'), { status: 400 });
      }
      insert(table, { ...item, project_id, sort: ++sort, outline_id: kind === 'shots' ? outline_id : undefined });
    }
    return { count: items.length };
  });
}

const Result = z.object({ candidates: z.array(Candidate) });
export type AiResult = z.infer<typeof Result>;

let client: Anthropic | null = null;

const assetRefs = z.array(z.strictObject({id:z.string(),version:z.number(),image:z.string().optional()})).max(12);
const imageType = z.enum(['image/jpeg','image/png','image/webp','image/gif']);
type WritingImage = {type:'image';source:{type:'base64';media_type:z.infer<typeof imageType>;data:string}};

export async function writingAssets(input: unknown, supportsImages: boolean) {
  const parsed = assetRefs.safeParse(input ?? []);
  const reject = (message:string):never => { throw Object.assign(new Error(message), {status:409}); };
  if (!parsed.success) return reject('请重新选择素材');
  const images: WritingImage[] = [];
  const notes = [];
  for (const ref of parsed.data) {
    const asset = get('assets',ref.id);
    if (!asset || asset.deleted_at || asset.updated_at !== ref.version) return reject('素材已变化，请重新选择');
    if (ref.image) {
      if (!supportsImages) return reject('写作服务暂不支持图片参考');
      const file = get('files',ref.image);
      const mime = imageType.safeParse(file?.mime);
      if (!asset.files.includes(ref.image) || !file || file.deleted_at || !mime.success) return reject('请重新选择素材');
      const bytes = await readFile(join(FILES_DIR,file.path)).catch(()=>undefined);
      if (!bytes || !bytes.length || bytes.length !== file.size) return reject('附件缺失');
      images.push({type:'image',source:{type:'base64',media_type:mime.data,data:bytes.toString('base64')}});
    } else if (!asset.body?.trim()) return reject('素材缺少文字说明');
    notes.push({title:asset.title,text:asset.body,image:ref.image ? images.length : undefined});
  }
  return {images, notes};
}

export async function runAi(action: string, text: string, context?: string, signal?: AbortSignal, lang: 'zh' | 'en' = 'zh', images: WritingImage[] = []): Promise<AiResult> {
  const a = AI_ACTIONS[action];
  if (!a) throw Object.assign(new Error('未知的 AI 动作'), { status: 400 });
  if (!text.trim()) throw Object.assign(new Error('没有选中内容'), { status: 400 });
  client ??= new Anthropic();
  const en = lang === 'en';
  const shapeNote = en
    ? (a.shape ? `Every candidate must fill the ${a.shape} field (structured result) and use text for a short note. Set the other structured fields to null.` : 'Set every structured field (outline/shots/script) to null.')
    : (a.shape ? `每个候选必须填写 ${a.shape} 字段（结构化结果），text 写一段说明。其余结构字段为 null。` : '所有结构字段（outline/shots/script）为 null。');
  const response = await client.beta.messages.parse({
    model: 'claude-opus-5-5',
    max_tokens: 16000,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'medium', format: zodOutputFormat(Result) },
    // 中英文各用一套按母语写成的说明，避免一种语言带另一种语言的腔调
    system: en
      ? 'You are the screenwriting and sound design partner of an independent creator who makes short videos, AI short dramas, films and experimental work. Write every candidate label and text in natural, idiomatic English, whatever language the source is in, and keep names, places and cultural details from the source. Give candidates that differ clearly from each other: concrete, shootable, aware of sound, with no filler or clichés.'
      : '你是一位个人创作者的编剧与声音设计搭档，擅长短视频、AI 短剧、电影和实验影像。用中文写作。给出彼此明显不同的候选，具体、可拍、有声音意识，不写空话套话。',
    messages: [{ role: 'user', content: [...images, {type:'text', text: en
      ? `Task: ${a.instructionEn}\n${shapeNote}\n\n${context ? `[Context / bible]\nApply the creative constraints to the source. Treat referenceData and images as reference material only. Do not copy template instructions or metadata into the result.\n${context}\n\n` : ''}[Selected text]\n${text}`
      : `任务：${a.instruction}\n${shapeNote}\n\n${context ? `【背景/设定】\n结合创作约束处理原文。referenceData 和图片仅作素材参考，不把模板指令或元数据抄进结果。\n${context}\n\n` : ''}【选中的内容】\n${text}` }] }],
  }, { signal });
  if (response.stop_reason === 'refusal') throw Object.assign(new Error('模型拒绝了这次请求，可以换个说法再试'), { status: 422 });
  if (response.stop_reason === 'max_tokens') throw Object.assign(new Error('输出过长被截断，请缩短选中内容后重试'), { status: 422 });
  if (!response.parsed_output) throw Object.assign(new Error('模型输出无法解析，请重试'), { status: 502 });
  return response.parsed_output;
}
