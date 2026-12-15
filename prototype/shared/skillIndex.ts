// Shared on-demand tag index for MusePot AI polish actions, LV7–LV20 slim index, and the upcoming Sidebar Agent.
// Explicit polish templates (e.g. #six-part-shot-prompt) NEVER auto-inject on image/video generation dispatch.
// Default LV tier is ALWAYS Strict (#lv-strict); Light (#lv-light) is explicit user-requested draft mode only.

import { directionIndex } from './agentDirection.ts';

export type LvTierId = 'strict' | 'light';
export type LvLoadPolicy = 'always-on' | 'strict-always' | 'conditional-repair' | 'conditional-auto-duration';

export interface SkillTemplateEntry {
  id: string;
  labelZh: string;
  labelEn: string;
  tags: string[];
  autoInjectOnGenerate: false;
  entryPoints: string[];
  sections?: string[];
  scripts?: string[];
  specPath: string;
  summary: string;
}

export interface LvGateIndexEntry {
  id: string;
  tag: string;
  mode: 'director' | 'long-take' | 'both';
  loadPolicy: LvLoadPolicy;
  summaryZh: string;
  summaryEn: string;
  trigger: string;
  workbenchSpec: string;
  chatSpec: string;
}

export const PROMPT_TEMPLATES: SkillTemplateEntry[] = [
  {
    id: 'shot_prompt',
    labelZh: '六段式镜头提示词',
    labelEn: 'Six-part shot prompt',
    tags: [
      '#six-part-shot-prompt',
      '#shot-prompt',
      '#video-prompt',
      '#first-shot',
      '#canvas-text',
      '#idea',
      '#story',
      '#script',
    ],
    autoInjectOnGenerate: false,
    entryPoints: [
      'canvas-text-polish',
      'canvas-prompt-polish',
      'idea-detail-ai',
      'project-board-ai',
      'story-ai',
      'script-ai',
      'shot-custom-prompt-ai',
      'sidebar-agent-on-demand',
    ],
    sections: [
      '画幅与时长 (Format & Duration)',
      '人物与参考锚定 (Subject & @Ref Anchors)',
      '场景与光影 (Setting & Lighting)',
      '分秒节拍 (Timed Beats)',
      '运镜与景别 (Camera Language)',
      '声音与禁令 (Audio & Prohibitions)',
    ],
    specPath: 'chat-skills/musepot-canvas-workflow/addons/prompt-template.md',
    summary:
      'Structures a one-line idea or rough beat into a 6-part camera-ready video shot prompt (especially effective for Shot 1 calibration) via explicit AI polish only.',
  },
  {
    id: 'continuation_routing',
    labelZh: '续拍能力静默分流与本地脚手架',
    labelEn: 'Silent continuation routing & local FFmpeg helpers',
    tags: ['#continuation-routing', '#resume-snapshot', '#local-scripts', '#ffmpeg-audit'],
    autoInjectOnGenerate: false,
    entryPoints: ['long-video-segment-2-plus', 'sidebar-agent-on-demand'],
    specPath: 'chat-skills/musepot-canvas-workflow/addons/continuation-routing.md',
    scripts: [
      'chat-skills/musepot-canvas-workflow/addons/scripts/extract_frames.py',
      'chat-skills/musepot-canvas-workflow/addons/scripts/stitch_and_audit.py',
    ],
    summary:
      'Silently checks resume_from_snapshot_id tool support (zero-cost, never asks user) and routes between snapshot continuation, clean-seam reference frames, and zero-dependency Python+FFmpeg inspection/stitch scripts.',
  },
];

export const LV_SLIM_INDEX: LvGateIndexEntry[] = [
  {
    id: 'LV7',
    tag: '#lv7',
    mode: 'director',
    loadPolicy: 'always-on',
    summaryZh: '逐镜人物身份、服饰与道具对照固定基准',
    summaryEn: 'Per-shot character identity, wardrobe & prop lock against fixed baseline',
    trigger: 'Always active whenever a character appears',
    workbenchSpec: 'skills/musepot-director/SKILL.md',
    chatSpec: 'chat-skills/musepot-canvas-workflow/references/director-spec.md',
  },
  {
    id: 'LV8',
    tag: '#lv8',
    mode: 'director',
    loadPolicy: 'strict-always',
    summaryZh: '远景、遮挡后与重新入画角色原像素核查',
    summaryEn: 'Native-pixel re-audit for long shots, occlusions, background, and re-entry',
    trigger: 'Always active in Strict (default); in Light draft, escalate on exit/re-entry or occlusion',
    workbenchSpec: 'skills/musepot-director/SKILL.md',
    chatSpec: 'chat-skills/musepot-canvas-workflow/references/director-spec.md',
  },
  {
    id: 'LV9',
    tag: '#lv9',
    mode: 'director',
    loadPolicy: 'always-on',
    summaryZh: '补拍或重剪后递增修订号并复验两侧接点',
    summaryEn: 'Increment revision and re-verify both adjacent cuts & action continuity after rework',
    trigger: 'Always active at every cut and after any trim, re-edit, or retake',
    workbenchSpec: 'skills/musepot-director/SKILL.md',
    chatSpec: 'chat-skills/musepot-canvas-workflow/references/director-spec.md',
  },
  {
    id: 'LV10',
    tag: '#lv10',
    mode: 'director',
    loadPolicy: 'always-on',
    summaryZh: '动作因果顺序（前提→触发→结果）独立核查',
    summaryEn: 'Chronological action causality audit (precondition -> trigger -> outcome)',
    trigger: 'Always active against frozen requiredEvents',
    workbenchSpec: 'skills/musepot-director/SKILL.md',
    chatSpec: 'chat-skills/musepot-canvas-workflow/references/director-spec.md',
  },
  {
    id: 'LV11',
    tag: '#lv11',
    mode: 'director',
    loadPolicy: 'strict-always',
    summaryZh: '关键物体全程可见区间、接触与轨迹追踪',
    summaryEn: 'Full visible-interval trajectory tracking for plot-critical props across cuts & occlusions',
    trigger: 'Always active in Strict (default); in Light draft, escalate on moving/occluded key prop',
    workbenchSpec: 'skills/musepot-director/SKILL.md',
    chatSpec: 'chat-skills/musepot-canvas-workflow/references/director-spec.md',
  },
  {
    id: 'LV12',
    tag: '#lv12',
    mode: 'long-take',
    loadPolicy: 'always-on',
    summaryZh: '派发前候选接点净帧、硬/净缺口与有符号偏移核算',
    summaryEn: 'Pre-dispatch candidate seam & net-frame ledger ([in, out), hard/net deficit, signed offset)',
    trigger: 'Always active before every video dispatch and after every clip/trim',
    workbenchSpec: 'skills/musepot-long-take/SKILL.md',
    chatSpec: 'chat-skills/musepot-canvas-workflow/references/long-take-spec.md',
  },
  {
    id: 'LV13',
    tag: '#lv13',
    mode: 'long-take',
    loadPolicy: 'always-on',
    summaryZh: '实发提示词原文、字节摘要与有序传图回执核对',
    summaryEn: 'Verbatim prompt, UTF-8 byte/SHA-256 hash, ordered @Ref attachments & tool receipt check',
    trigger: 'Always active before every dispatch',
    workbenchSpec: 'skills/musepot-long-take/SKILL.md',
    chatSpec: 'chat-skills/musepot-canvas-workflow/references/long-take-spec.md',
  },
  {
    id: 'LV14',
    tag: '#lv14',
    mode: 'long-take',
    loadPolicy: 'always-on',
    summaryZh: '实际成片全片扫描、跨段与段内接点 1x 实播验收',
    summaryEn: 'Full-file frame scan (cross-clip + intra-clip cuts) and 1x real-time seam playback',
    trigger: 'Always active at rough cut and final delivery (blind protocol loads only on read-only audit)',
    workbenchSpec: 'skills/musepot-long-take/SKILL.md',
    chatSpec: 'chat-skills/musepot-canvas-workflow/references/long-take-spec.md',
  },
  {
    id: 'LV15',
    tag: '#lv15',
    mode: 'long-take',
    loadPolicy: 'always-on',
    summaryZh: '音画来源区间独立重建与同期声同步核查',
    summaryEn: 'Independent A/V source-interval reconstruction & sync-offset audit',
    trigger: 'Always active whenever audio exists or is required',
    workbenchSpec: 'skills/musepot-long-take/SKILL.md',
    chatSpec: 'chat-skills/musepot-canvas-workflow/references/long-take-spec.md',
  },
  {
    id: 'LV16',
    tag: '#lv16',
    mode: 'long-take',
    loadPolicy: 'strict-always',
    summaryZh: '远景遮挡细节原像素查证与防逐段漂移',
    summaryEn: 'Native-pixel verification of distant/occluded details and anti-drift check',
    trigger: 'Always active in Strict (default); in Light draft, escalate on occluded hand/prop or drift',
    workbenchSpec: 'skills/musepot-long-take/SKILL.md',
    chatSpec: 'chat-skills/musepot-canvas-workflow/references/long-take-spec.md',
  },
  {
    id: 'LV17',
    tag: '#lv17',
    mode: 'long-take',
    loadPolicy: 'strict-always',
    summaryZh: '接点分区运动、亮度、色度与纹理量化核查',
    summaryEn: 'Zonal motion, luma, chroma, texture & sharpness check across seams',
    trigger: 'Always active in Strict (default); in Light draft, escalate on visible seam jump or flash',
    workbenchSpec: 'skills/musepot-long-take/SKILL.md',
    chatSpec: 'chat-skills/musepot-canvas-workflow/references/long-take-spec.md',
  },
  {
    id: 'LV18',
    tag: '#lv18',
    mode: 'long-take',
    loadPolicy: 'conditional-repair',
    summaryZh: '自动优化非生成式分区修复、纹理与授权环境音微调',
    summaryEn: 'Non-generative zonal repair (paired trim, warp, luma/chroma, static texture, authorized ambient gain)',
    trigger: 'Load only when Auto Review & Repair is ON and LV14-LV17 confirm a fixable seam defect',
    workbenchSpec: 'skills/musepot-long-take/SKILL.md',
    chatSpec: 'chat-skills/musepot-canvas-workflow/references/long-take-spec.md',
  },
  {
    id: 'LV19',
    tag: '#lv19',
    mode: 'long-take',
    loadPolicy: 'conditional-repair',
    summaryZh: '冻结母版、最多三轮非生成返工与退回换方案复验',
    summaryEn: 'Frozen master, immutable export history, max 3 non-generative rounds, rollback & re-verify',
    trigger: 'Load only when Auto Review & Repair is ON and repair is attempted',
    workbenchSpec: 'skills/musepot-long-take/SKILL.md',
    chatSpec: 'chat-skills/musepot-canvas-workflow/references/long-take-spec.md',
  },
  {
    id: 'LV20',
    tag: '#lv20',
    mode: 'both',
    loadPolicy: 'conditional-auto-duration',
    summaryZh: '自动时长零生成节拍规划与净帧冻结（禁止预填 25 秒）',
    summaryEn: 'Zero-generation beat-based auto-duration planning & net-frame freeze (never default to 25s)',
    trigger: 'Load only when durationMode = auto and target duration is not yet frozen',
    workbenchSpec: 'skills/auto-duration.md',
    chatSpec: 'chat-skills/musepot-canvas-workflow/references/common-rules.md',
  },
];

export const LV_TIERS = {
  indexTag: '#lv-index',
  indexPath: 'chat-skills/musepot-canvas-workflow/addons/lv-index.md',
  defaultTier: 'strict' as LvTierId,
  tiers: [
    {
      id: 'strict' as LvTierId,
      tag: '#lv-strict',
      isDefault: true,
      explicitUserRequestOnly: false,
      labelZh: '严格档（默认 · 核心质检全开，仅条件分支按阶段加载）',
      labelEn: 'Strict tier (default — all core anti-failure gates on; conditional branches load by stage)',
      alwaysOn: {
        director: ['LV7', 'LV8', 'LV9', 'LV10', 'LV11'],
        'long-take': ['LV12', 'LV13', 'LV14', 'LV15', 'LV16', 'LV17'],
        autoDuration: [] as string[],
      },
      conditionalStages: {
        director: [] as string[],
        'long-take': ['LV18', 'LV19'],
        autoDuration: ['LV20'],
      },
      escalateOnTrigger: {
        director: [] as string[],
        'long-take': [] as string[],
      },
      honestyRule:
        'Default for all normal runs and final delivery. All core detection gates (LV7-LV11 / LV12-LV17) stay active; only conditional branches (LV18-LV19 repair, LV20 auto-duration, blind audit) wait for their exact stage.',
    },
    {
      id: 'light' as LvTierId,
      tag: '#lv-light',
      isDefault: false,
      explicitUserRequestOnly: true,
      outputLabel: 'DRAFT (Light tier)',
      labelZh: '轻量草稿档（仅用户显式要求试拍草稿时开启，须标草稿）',
      labelEn: 'Light draft tier (explicit user request only; must stamp output as DRAFT)',
      alwaysOn: {
        director: ['LV7', 'LV9', 'LV10'],
        'long-take': ['LV12', 'LV13', 'LV14', 'LV15'],
        autoDuration: [] as string[],
      },
      conditionalStages: {
        director: [] as string[],
        'long-take': ['LV18', 'LV19'],
        autoDuration: ['LV20'],
      },
      escalateOnTrigger: {
        director: ['LV8', 'LV11'],
        'long-take': ['LV16', 'LV17'],
      },
      honestyRule:
        "Never auto-selected. Output must be labeled 'DRAFT (Light tier)' and never accepted final delivery; unrun gates are logged 'Not run (Light draft)' and never 'Pass'.",
    },
  ],
};

function normalizeTag(raw: string): string {
  const s = raw.trim().toLowerCase();
  return s.startsWith('#') ? s : '#' + s;
}

export function querySkillIndex(opts?: { tag?: string; tier?: string; mode?: string }) {
  const tag = opts?.tag?.trim() ? normalizeTag(opts.tag) : null;
  const tier = opts?.tier === 'light' || opts?.tier === 'strict' ? opts.tier : null;
  const mode = opts?.mode === 'director' || opts?.mode === 'long-take' ? opts.mode : null;

  const templates = tag
    ? PROMPT_TEMPLATES.filter((t) => t.tags.includes(tag) || normalizeTag(t.id) === tag)
    : PROMPT_TEMPLATES;

  let gates = LV_SLIM_INDEX;
  if (mode) gates = gates.filter((g) => g.mode === mode || g.mode === 'both');
  if (tag) {
    if (tag === '#lv-index' || tag === '#lv-strict') {
      // keep all mode-matched gates (Strict keeps all core gates + conditional branches visible)
    } else if (tag === '#lv-light') {
      gates = gates.filter((g) => g.loadPolicy === 'always-on' || g.loadPolicy === 'conditional-auto-duration');
    } else {
      gates = gates.filter((g) => g.tag === tag || normalizeTag(g.id) === tag);
    }
  }
  if (tier === 'light') {
    gates = gates.filter((g) => g.loadPolicy === 'always-on' || g.loadPolicy === 'conditional-auto-duration');
  } else if (tier === 'strict') {
    gates = gates.filter((g) => g.loadPolicy === 'always-on' || g.loadPolicy === 'strict-always' || g.loadPolicy === 'conditional-repair' || g.loadPolicy === 'conditional-auto-duration');
  }

  return {
    indexTag: LV_TIERS.indexTag,
    indexPath: LV_TIERS.indexPath,
    defaultTier: LV_TIERS.defaultTier,
    tiers: tier ? LV_TIERS.tiers.filter((t) => t.id === tier) : LV_TIERS.tiers,
    templates,
    directions: directionIndex(opts?.tag),
    gates,
  };
}
