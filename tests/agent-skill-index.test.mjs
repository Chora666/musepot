import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { LV_SLIM_INDEX, LV_TIERS, PROMPT_TEMPLATES, querySkillIndex } from '../prototype/shared/skillIndex.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const indexJson = JSON.parse(readFileSync(join(root, 'docs/agent-skill-index.json'), 'utf8'));

test('Agent 标签索引 JSON 与 prototype/shared/skillIndex.ts 保持一致且引用文件均存在', () => {
  assert.deepEqual(indexJson.templates, PROMPT_TEMPLATES);
  assert.deepEqual(indexJson.lvTiers.gates, LV_SLIM_INDEX);
  assert.deepEqual(indexJson.lvTiers.tiers, LV_TIERS.tiers);
  assert.equal(indexJson.lvTiers.indexPath, LV_TIERS.indexPath);
  assert.ok(existsSync(join(root, LV_TIERS.indexPath)), 'missing lv-index.md');

  for (const tpl of PROMPT_TEMPLATES) {
    assert.equal(tpl.autoInjectOnGenerate, false, `${tpl.id} must never auto-inject on generate`);
    assert.ok(existsSync(join(root, tpl.specPath)), `missing specPath: ${tpl.specPath}`);
    for (const script of tpl.scripts ?? []) {
      assert.ok(existsSync(join(root, script)), `missing script: ${script}`);
    }
  }
  for (const gate of LV_SLIM_INDEX) {
    assert.ok(existsSync(join(root, gate.workbenchSpec)), `missing workbenchSpec: ${gate.workbenchSpec}`);
    assert.ok(existsSync(join(root, gate.chatSpec)), `missing chatSpec: ${gate.chatSpec}`);
  }
});

test('六段式镜头提示词模板标签完整、六段齐全且覆盖全站润色入口，绝不默认注入生成', () => {
  const shotPrompt = PROMPT_TEMPLATES.find((t) => t.id === 'shot_prompt');
  assert.ok(shotPrompt);
  assert.equal(shotPrompt.autoInjectOnGenerate, false);
  assert.equal(shotPrompt.sections?.length, 6);
  for (const tag of ['#six-part-shot-prompt', '#shot-prompt', '#canvas-text', '#idea', '#story', '#script']) {
    assert.ok(shotPrompt.tags.includes(tag), `missing tag ${tag}`);
  }
  for (const entry of [
    'canvas-text-polish',
    'canvas-prompt-polish',
    'idea-detail-ai',
    'project-board-ai',
    'story-ai',
    'script-ai',
    'shot-custom-prompt-ai',
    'sidebar-agent-on-demand',
  ]) {
    assert.ok(shotPrompt.entryPoints.includes(entry), `missing entryPoint ${entry}`);
  }
});

test('LV7–LV20 瘦身索引默认严格档（核心质检全开），轻量草稿档仅显式启用且过滤准确', () => {
  assert.equal(LV_TIERS.defaultTier, 'strict');
  assert.equal(indexJson.lvTiers.defaultTier, 'strict');
  const strictTier = LV_TIERS.tiers.find((t) => t.id === 'strict');
  const lightTier = LV_TIERS.tiers.find((t) => t.id === 'light');
  assert.equal(strictTier?.isDefault, true);
  assert.equal(lightTier?.isDefault, false);
  assert.equal(lightTier?.explicitUserRequestOnly, true);
  assert.equal(lightTier?.outputLabel, 'DRAFT (Light tier)');
  assert.deepEqual(strictTier?.alwaysOn.director, ['LV7', 'LV8', 'LV9', 'LV10', 'LV11']);
  assert.deepEqual(strictTier?.alwaysOn['long-take'], ['LV12', 'LV13', 'LV14', 'LV15', 'LV16', 'LV17']);
  assert.deepEqual(strictTier?.conditionalStages['long-take'], ['LV18', 'LV19']);
  assert.deepEqual(strictTier?.conditionalStages.autoDuration, ['LV20']);

  const expectedIds = Array.from({ length: 14 }, (_, i) => `LV${i + 7}`);
  assert.deepEqual(LV_SLIM_INDEX.map((g) => g.id), expectedIds);
  assert.deepEqual(LV_SLIM_INDEX.map((g) => g.tag), expectedIds.map((id) => '#' + id.toLowerCase()));

  const lightDirector = querySkillIndex({ tier: 'light', mode: 'director' });
  assert.deepEqual(lightDirector.gates.map((g) => g.id), ['LV7', 'LV9', 'LV10', 'LV20']);

  const strictDirector = querySkillIndex({ tier: 'strict', mode: 'director' });
  assert.deepEqual(strictDirector.gates.map((g) => g.id), ['LV7', 'LV8', 'LV9', 'LV10', 'LV11', 'LV20']);

  const lightLongTake = querySkillIndex({ tier: 'light', mode: 'long-take' });
  assert.deepEqual(lightLongTake.gates.map((g) => g.id), ['LV12', 'LV13', 'LV14', 'LV15', 'LV20']);

  const strictLongTake = querySkillIndex({ tier: 'strict', mode: 'long-take' });
  assert.deepEqual(
    strictLongTake.gates.map((g) => g.id),
    ['LV12', 'LV13', 'LV14', 'LV15', 'LV16', 'LV17', 'LV18', 'LV19', 'LV20'],
  );

  const byTag = querySkillIndex({ tag: 'six-part-shot-prompt' });
  assert.deepEqual(byTag.templates.map((t) => t.id), ['shot_prompt']);

  const lv18 = querySkillIndex({ tag: '#lv18' });
  assert.deepEqual(lv18.gates.map((g) => g.id), ['LV18']);
});
