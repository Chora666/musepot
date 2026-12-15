import { z } from 'zod';
import { SCRIPT_KINDS } from './labels.ts';
import { clipSeconds, maxSeconds } from './longVideo.ts';
import { aspects } from './studio.ts';

const nonempty = z.string().regex(/\S/).max(4000);
const localized = z.strictObject({ zh: nonempty, en: nonempty });
const slug = z.string().regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/).max(80);
const revision = z.int().positive();
const metadata = {
  id: z.string().regex(/^CT-(?!000$)[0-9]{3}$/),
  category: z.enum(['narrative', 'visual', 'commercial', 'content']),
  slug,
  title: localized,
};

const catalogEntry = z.discriminatedUnion('status', [
  z.strictObject({ ...metadata, status: z.literal('planned') }),
  z.strictObject({ ...metadata, status: z.literal('ready'), revision }),
]);
export const templateCatalog = z.strictObject({
  schemaVersion: z.literal(1),
  entries: z.array(catalogEntry),
}).superRefine(({entries}, ctx) => {
  for (const key of ['id', 'slug'] as const) {
    const seen = new Set<string>();
    entries.forEach((entry, i) => {
      if (seen.has(entry[key])) ctx.addIssue({ code: 'custom', path: ['entries', i, key], message: 'Duplicate ' + entry[key] });
      seen.add(entry[key]);
    });
  }
});

// References are attribution only. Never fetch them or include them in a model request.
const source = z.strictObject({
  url: z.string().max(2048).regex(/^https:\/\/[^\s/]+\/\S+$/).url(),
  revision: nonempty,
  file: nonempty,
  license: z.literal('MIT'),
  notice: nonempty,
  changes: nonempty,
});

const scriptLine = z.strictObject({
  kind: z.enum(SCRIPT_KINDS.map(([k]) => k)),
  text: localized,
});
const shot = z.strictObject({
  visual: localized,
  shot_size: localized,
  camera_move: localized,
  dialogue: localized.optional(),
  sound: localized.optional(),
  music: localized.optional(),
  duration: z.number().positive().max(maxSeconds).refine(
    n => n <= clipSeconds || Number.isSafeInteger(n * 24), 'Long shots must use whole frames at 24 fps'),
  ai_prompt: localized,
});

export const creationTemplate = z.strictObject({
  schemaVersion: z.literal(1),
  ...metadata,
  id: z.union([metadata.id, z.string().regex(/^user-[a-z0-9]+(?:-[a-z0-9]+)*$/).max(85)]),
  revision,
  origin: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('original'), author: nonempty }),
    z.strictObject({ kind: z.literal('adapted'), author: nonempty, sources: z.array(source).min(1) }),
  ]),
  summary: localized,
  rules: z.strictObject({
    writing: localized, framing: localized, camera: localized, sound: localized,
    editing: localized, continuity: localized,
  }),
  instructions: z.strictObject({ script: localized, shots: localized }),
  checks: z.array(localized).min(1),
  example: z.strictObject({ premise: localized, aspect: z.enum(aspects) }),
  beats: z.array(z.strictObject({
    goal: localized,
    script: z.array(scriptLine).min(1),
    shots: z.array(shot).min(1),
  })).min(1),
});

export type CreationTemplate = z.infer<typeof creationTemplate>;
export type TemplateCatalog = z.infer<typeof templateCatalog>;
type Entry = TemplateCatalog['entries'][number];

export function templatePath(entry: Entry) {
  return entry.category + '/' + entry.slug + '.json';
}

// Only a matching, ready entry can be resolved as a built-in template.
export function readBuiltin(entry: Entry, data: unknown): CreationTemplate {
  if (entry.status !== 'ready') throw new Error(entry.id + ' is not ready');
  const template = creationTemplate.parse(data);
  for (const key of ['id', 'category', 'slug', 'revision'] as const) {
    if (template[key] !== entry[key]) throw new Error(entry.id + ' mismatch: ' + key);
  }
  if (template.title.zh !== entry.title.zh || template.title.en !== entry.title.en) {
    throw new Error(entry.id + ' mismatch: title');
  }
  return template;
}

// Examples and stage-specific guidance travel separately. Example rows carry no project identifiers.
export function templatePreview(t: CreationTemplate, lang: 'zh' | 'en') {
  return {
    premise: t.example.premise[lang], aspect: t.example.aspect,
    beats: t.beats.map(b => ({
      goal: b.goal[lang],
      script: b.script.map(line => ({ kind: line.kind, text: line.text[lang] })),
      shots: b.shots.map(s => ({
        visual: s.visual[lang], shot_size: s.shot_size[lang], camera_move: s.camera_move[lang],
        dialogue: s.dialogue?.[lang] ?? '', sound: s.sound?.[lang] ?? '', music: s.music?.[lang] ?? '',
        duration: s.duration, ai_prompt: s.ai_prompt[lang],
      })),
    })),
  };
}

export function templateGuidance(t: CreationTemplate, lang: 'zh' | 'en', stage: 'script' | 'shots') {
  return {
    id: t.id, revision: t.revision, stage,
    instruction: t.instructions[stage][lang],
    goals: t.beats.map(b => b.goal[lang]),
    rules: Object.fromEntries(Object.entries(t.rules).map(([key, value]) => [key, value[lang]])),
    checks: t.checks.map(check => check[lang]),
  };
}
