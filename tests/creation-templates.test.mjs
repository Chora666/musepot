import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import 'tsx/esm';

const { creationTemplate, templateCatalog, readBuiltin, templateGuidance, templatePath, templatePreview } =
  await import('../prototype/shared/creationTemplates.ts');
const read = name => JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8'));
const catalog = read('../prototype/templates/index.json');
const example = read('./fixtures/creation-template.json');

test('MP-083 / CT1 · 首批编号与分类固定，生成的规范和目录文件一致', () => {
  const { entries } = templateCatalog.parse(catalog);
  const slugs = ['twist', 'suspense', 'emotional', 'absurd-comedy', 'cinematic', 'one-take',
    'transformation', 'music-video', 'product', 'food', 'explainer', 'documentary'];
  slugs.forEach((slug, i) => {
    const e = entries.find(e => e.id === 'CT-' + String(i + 1).padStart(3, '0'));
    const category = i < 4 ? 'narrative' : i < 8 ? 'visual' : i < 10 ? 'commercial' : 'content';
    assert.equal(templatePath(e), category + '/' + slug + '.json');
    assert.equal(e.status, 'ready');
    const data = readBuiltin(e, read('../prototype/templates/' + templatePath(e)));
    if (slug === 'one-take') assert.equal(data.beats.flatMap(b => b.shots).length, 1);
    if (['emotional','cinematic'].includes(slug)) {
      assert.equal(data.origin.kind, 'adapted');
      assert.match(data.origin.sources[0].notice, /Copyright .*Đặng Hữu Sơn/);
      const { notice } = data.origin.sources[0];
      const blob = 'blob ' + Buffer.byteLength(notice) + '\0' + notice;
      assert.equal(createHash('sha1').update(blob).digest('hex'), 'f1f9114938b2b6171f17d09c659e151df0da8efa');
    }
  });
  const result = execFileSync(process.execPath, ['--import', 'tsx', 'tools/check-templates.mjs'],
    { cwd: new URL('../', import.meta.url), encoding: 'utf8' });
  assert.match(result, /indexed/);
});

test('MP-083 / CT2 · 拒绝重号、路径跳转、未就绪条目及索引错配', () => {
  const a = { ...catalog.entries[0], status: 'ready', revision: 1 };
  for (const change of [{ id: a.id }, { slug: a.slug }, { slug: '../file' }, { file: '/file' }]) {
    const entries = [a, { ...catalog.entries[1], ...change }];
    assert.equal(templateCatalog.safeParse({ ...catalog, entries }).success, false);
  }
  const { status, ...metadata } = a;
  const data = { ...example, ...metadata };
  assert.equal(readBuiltin(a, data).id, a.id);
  assert.throws(() => readBuiltin({ ...a, status: 'planned' }, data), /not ready/);
  for (const change of [{ revision: 2 }, { id: 'CT-012' }, { slug: 'other' },
    { category: 'visual' }, { title: example.title }]) {
    assert.throws(() => readBuiltin(a, { ...data, ...change }), /mismatch/);
  }
});

test('MP-083 / CT3 · 缺译、空段、非法元素、越权字段和错误视频参数不通过', () => {
  for (const mutate of [
    t => { t.schemaVersion = 2; }, t => { t.title.en = ' '; }, t => { t.instructions.script = {}; },
    t => { t.rules.sound.zh = ''; }, t => { t.checks = []; }, t => { t.beats = []; },
    t => { t.beats[0].script = []; }, t => { t.beats[0].shots = []; },
    t => { t.beats[0].script[0].kind = 'command'; }, t => { t.example.aspect = '1:1'; },
    t => { t.beats[0].shots[0].project_id = 'foreign'; }, t => { t.autoGenerate = true; },
    t => { t.beats[0].shots[0].duration = 0; }, t => { t.beats[0].shots[0].duration = 30.1; },
    t => { t.beats[0].shots[0].duration = 10.01; },
  ]) {
    const data = structuredClone(example);
    mutate(data);
    assert.equal(creationTemplate.safeParse(data).success, false, String(mutate));
  }
  for (const duration of [10, 10.5, 30]) {
    const data = structuredClone(example);
    data.beats[0].shots[0].duration = duration;
    assert.ok(creationTemplate.safeParse(data).success);
  }
});

test('MP-083 / CT4 · 改编作品保留来源，分阶段指令不带署名、示例或另一阶段的指令', () => {
  const source = { url: 'https://example.org/sample', file: 'sample.md', revision: 'v1',
    license: 'MIT', notice: 'TEST NOTICE', changes: 'TEST ONLY' };
  const adapted = sources => creationTemplate.safeParse({ ...example, origin: { kind: 'adapted', author: 'Test', sources } });
  assert.ok(!adapted([]).success);
  for (const change of [{ notice: '' }, { url: 'file:///local' }, { revision: '' }, { license: 'unknown' }]) {
    assert.ok(!adapted([{ ...source, ...change }]).success);
  }
  const t = adapted([source]).data;
  for (const lang of ['zh', 'en']) {
    for (const stage of ['script', 'shots']) {
      const guidance = templateGuidance(t, lang, stage);
      assert.equal(guidance.instruction, t.instructions[stage][lang]);
      assert.deepEqual(guidance.goals, t.beats.map(b => b.goal[lang]));
      for (const excluded of [source.notice, source.url, t.example.premise[lang], t.beats[0].shots[0].ai_prompt[lang],
        t.instructions[stage === 'script' ? 'shots' : 'script'][lang]]) {
        assert.ok(!JSON.stringify(guidance).includes(excluded));
      }
    }
  }
});

test('MP-083 / CT5 · 双语样例可经原有采纳接口写入隔离项目，未创建画布和生成任务', async () => {
  const old = process.env.DATA_DIR;
  const dir = mkdtempSync(join(tmpdir(), 'musepot-template-'));
  process.env.DATA_DIR = dir;
  try {
    const { db, insert, list } = await import('../prototype/server/db.ts');
    try {
      const { appendCandidates } = await import('../prototype/server/ai.ts');
      const templates = [creationTemplate.parse(example), ...catalog.entries.filter(e => e.status === 'ready')
        .map(e => readBuiltin(e, read('../prototype/templates/' + templatePath(e))))];
      for (const template of templates) for (const lang of ['zh', 'en']) {
        const { id: project_id } = insert('projects', { title: lang });
        const preview = templatePreview(template, lang);
        if (lang === 'en') assert.doesNotMatch(JSON.stringify(preview), /\p{Script=Han}/u);
        for (const [kind, table] of [['script', 'script_elements'], ['shots', 'shots']]) {
          const guidance = JSON.stringify(templateGuidance(template, lang, kind));
          assert.ok(!guidance.includes(preview.premise));
          assert.doesNotMatch(guidance, /Copyright|github\.com/);
          if (lang === 'en') assert.doesNotMatch(guidance, /\p{Script=Han}/u);
          const items = preview.beats.flatMap(b => b[kind]);
          assert.equal(list(table, { project_id }).length, 0);
          assert.deepEqual(appendCandidates({ project_id, kind, items }), { count: items.length });
          const saved = list(table, { project_id }).sort((a, b) => a.sort - b.sort);
          assert.equal(saved.length, items.length);
          items.forEach((item, i) => {
            for (const [key, value] of Object.entries(item)) assert.equal(saved[i][key], value);
          });
        }
      }
      for (const table of ['canvases', 'canvas_nodes', 'takes']) assert.equal(list(table).length, 0);
    } finally { db.close(); }
  } finally {
    if (old === undefined) delete process.env.DATA_DIR;
    else process.env.DATA_DIR = old;
    rmSync(dir, { recursive: true, force: true });
  }
});
