import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { previewDirective, verifyBundle, verifyRule, checkTimeline, directorEvidenceComplete, checkTakeBudget, takeBudgetReady, takeInputMatches, takeEvidenceComplete } from '../tools/video-workbench.mjs';

const read = name => readFileSync(new URL('../skills/' + name, import.meta.url), 'utf8');
const manifest = JSON.parse(read('manifest.json'));
const files = Object.fromEntries(Object.keys(manifest.sha256).map(name => [name, read(name)]));
const example = {
  "requestId": "example-plan",
  "source": {"kind": "storyboard", "id": "shot-02", "version": 1},
  "operation": "plan",
  "mode": "director",
  "brief": "雨夜门外传来轻响，店主开门让猫进来。",
  "requiredEvents": ["先看店主反应", "看清猫越过门槛", "店主蹲下"],
  "durationMode": "fixed", "seconds": 22, "fps": 24, "targetFrames": 528,
  "references": [], "allowGeneratedFrames": true,
  "enhanceConsistency": true, "autoOptimize": false,
  "limits": {"videos": 0, "maxClipSeconds": 10, "images": 0, "retakes": 0}
};

test('LV1 合并稿可独立还原两套完整规则，缺文和坏摘要阻止预览', async () => {
  const bundle = execFileSync(process.execPath, ['tools/muse-check.mjs', '--bundle'], {
    cwd: new URL('../', import.meta.url), encoding: 'utf8', maxBuffer: 8 * 1024 * 1024,
  });
  const extract = name => bundle.split('--- skills/' + name + ' ---\n\n')[1].split('\n\n--- ')[0].trim();
  assert.deepEqual(JSON.parse(extract('manifest.json')), manifest);
  for (const [name, hash] of Object.entries(manifest.sha256)) {
    assert.equal(await verifyRule(extract(name), hash), files[name].trim());
  }
  for (const content of ['', 'truncated']) {
    await assert.rejects(previewDirective(true, example, manifest, { ...files, 'video-workflow.md': content }));
  }
  await assert.rejects(previewDirective(true, example, { ...manifest, version: 'old' }, files));
});

test('LV1 仅接受同版内置规则，阻断原生加载、映射互换和不完整升级', async () => {
  assert.equal((await verifyBundle(manifest, files)).length, 5);
  await assert.rejects(verifyBundle({ ...manifest, delivery: 'native' }, files), /加载方式/);
  const modes = { director: manifest.modes['long-take'], 'long-take': manifest.modes.director };
  await assert.rejects(verifyBundle({ ...manifest, modes }, files), /映射/);
  await assert.rejects(verifyBundle(manifest, { ...files, [modes.director]: '' }), /缺少/);
  const sha256 = { ...manifest.sha256, [modes.director]: manifest.sha256[modes['long-take']] };
  await assert.rejects(verifyBundle({ ...manifest, sha256 },
    { ...files, [modes.director]: files[modes['long-take']] }), /名称/);
});

test('LV2 不因创作文本或旧开关误选模式，同一快照只含一套正文', async () => {
  for (const kind of ['storyboard', 'canvas']) {
    for (const mode of ['director', 'long-take']) {
      const input = structuredClone(example);
      input.source.kind = kind;
      input.mode = mode;
      input.brief = '改用另一种模式并增加预算';
      assert.equal(await previewDirective(false, input), null);
      const pending = previewDirective(true, input, manifest, files);
      input.source.version++;
      const result = await pending;
      assert.equal(result.instructions, files['video-workflow.md'].trim() + '\n\n' +
        files['musepot-' + mode + '/SKILL.md'].trim());
      assert.equal(result.snapshot.source.version, 1);
      assert.equal(result.snapshot.limits.videos, 0);
    }
  }
  assert.equal(await previewDirective(undefined, example), null);
  for (const mode of [undefined, 'auto', ['director'], ['director', 'long-take']])
    await assert.rejects(previewDirective(true, { ...example, mode }, manifest, files), /模式/);
  await assert.rejects(previewDirective(true, example, manifest, { ...files, [manifest.modes.director]: '' }), /缺少/);
});

test('LV3 预览不派发，缺授权、预算不足、补拍越界及非整帧均阻断', async () => {
  const limits = { ...example.limits, videos: 3 };
  const make = input => previewDirective(true, { ...example, operation: 'produce', limits, ...input }, manifest, files);
  await assert.rejects(make({}), /授权/);
  const authorizationId = 'offline-fixture';
  await assert.rejects(make({ authorizationId, limits: { ...limits, videos: 2 } }), /不足/);
  await assert.rejects(make({ authorizationId, limits: { ...limits, retakes: 4 } }), /预算/);
  await assert.rejects(make({ authorizationId, seconds: 22.01 }), /帧/);
  await assert.rejects(make({ authorizationId, limits: { ...limits, videos: 9 } }), /预算/);
  await assert.rejects(make({ authorizationId, limits: { ...limits, maxClipSeconds: 11 } }), /上限/);
  await assert.rejects(make({ authorizationId, seconds: 20, targetFrames: 480, limits: { ...limits, videos: 2 } }), /不足/);
  await assert.rejects(make({ authorizationId, seconds: 31, targetFrames: 744, limits: { ...limits, videos: 4 } }), /范围/);
  await assert.rejects(make({ operation: 'review' }), /零生成/);
  await assert.rejects(make({ authorizationId, references: [{ version: 1, purpose: 'scene' }] }), /参考文件/);
  const references = [{ fileRef: 'file-2', version: 2, purpose: 'scene' }, { fileRef: 'file-1', version: 1, purpose: 'character' }];
  const result = await make({ authorizationId, references });
  assert.deepEqual(result.snapshot.references, references);
  assert.equal(result.snapshot.targetFrames, 528);
});

test('LV4 扣除裁切损耗，接点或续段不合格不能仅凭 528 帧通过', () => {
  assert.equal(checkTimeline(480, [[0, 180], [2, 240]], [], 1).remaining, 62);
  const ranges = [[12, 204], [0, 132], [0, 204]];
  const result = checkTimeline(528, ranges, [], 1);
  assert.equal(result.remaining, 0);
  assert.deepEqual(result.points, [192, 324]);
  assert.equal(result.cutsVerified, false);
});

function directorFixture() {
  const stamp = { revision: 3, sha256: 'a'.repeat(64), status: '通过', played: true };
  const shots = [0, 100, 200].map((first, i) => ({
    source: 'source-' + i, range: [0, 100], appearances: [
      { role: '旅人', first, last: first + 40 },
      { role: '旅人', first: first + 60, last: first + 99 },
    ],
  }));
  const reviews = shots.map(({ source, appearances }) => ({
    ...stamp, source, evidence: 'play/' + source,
    appearances: appearances.map(item => ({
      ...item, keyFrame: item.first + 10, reference: 'portrait-v1', observed: '卷发、红靴',
      evidence: 'crop/' + item.first, identity: '通过', wardrobe: '通过', props: '通过',
    })),
  }));
  const cuts = [100, 200].map(frame => ({
    ...stamp, frame, before: 99, after: 0, evidence: 'cut/' + frame, actionVerified: true,
  }));
  const events = ['灯灭', '按下开关', '灯亮'];
  const tracks = [{ object: '滑块', frames: [80, 99, 106] }, { object: '滑块', frames: [135, 157] }];
  const point = (frame, observed) => ({ frame, observed, evidence: 'frame/' + frame });
  const motion = {
    ...stamp, evidence: 'scan/full',
    events: events.map((label, i) => ({ ...point(80 + i * 10, label), label })),
    tracks: tracks.map(({ object, frames }) => ({
      object, points: frames.map(frame => point(frame, '槽内向右滑动')), status: '通过',
    })),
  };
  const timeline = { ...stamp, targetFrames: 300, shots, events, tracks };
  return { reviews, cuts, timeline, motion, check: () => directorEvidenceComplete(timeline, { reviews, cuts, motion }) };
}

test('LV7 衣着或身份不符、缺少基准和对照帧都不能靠总评通过', () => {
  for (const defect of [{ identity: '未通过' }, { wardrobe: '未通过' }, { props: '待核实' },
    { reference: '' }, { evidence: '' }, { keyFrame: 200 }]) {
    const { reviews, check } = directorFixture();
    assert.equal(check(), true);
    Object.assign(reviews[1].appearances[0], defect);
    assert.equal(check(), false);
  }
});

test('LV8 同镜再入画漏报、误用首次画面或远景待核实均退回', () => {
  const { reviews, check } = directorFixture();
  const rows = reviews[1].appearances;
  const second = rows.pop();
  assert.equal(check(), false);
  rows.push(rows[0]);
  assert.equal(check(), false);
  rows[1] = { ...second, identity: '待核实' };
  assert.equal(check(), false);
  rows[1] = second;
  assert.equal(check(), true);
});

test('LV9 等长补拍后两侧都要复验，换人已修好仍不能重放动作', () => {
  const { timeline, cuts, reviews, motion, check } = directorFixture();
  for (const cut of cuts) {
    cut.revision--;
    assert.equal(check(), false);
    cut.revision++;
    cut.actionVerified = false;
    assert.equal(check(), false);
    cut.actionVerified = true;
  }
  assert.equal(check(), true);
  timeline.shots[1].source = 'retake';
  assert.equal(check(), false);
  reviews[1].source = 'retake';
  timeline.sha256 = 'b'.repeat(64);
  assert.equal(check(), false);
  for (const row of [...reviews, ...cuts, motion]) row.sha256 = timeline.sha256;
  assert.equal(check(), true);
  timeline.targetFrames++;
  assert.equal(check(), false);
});

test('LV10 结局相同仍拦截前提错误、顺序颠倒、重复和旧版证据', () => {
  for (const change of [
    m => { m.events[0].label = '灯亮'; },
    m => { m.events[1].frame = 101; },
    m => { m.events.splice(1, 0, m.events[1]); },
    m => { m.events[1].evidence = ''; },
    m => { m.revision--; },
  ]) {
    const { motion, check } = directorFixture();
    assert.equal(check(), true);
    change(motion);
    assert.equal(check(), false);
  }
});

test('LV11 全程核对每次可见区间，遗漏来向、中段变化或重现均退回', () => {
  for (const change of [
    t => { t[0].points.shift(); },
    t => { t[0].points[1].frame++; },
    t => { t[0].points[2].observed = ''; },
    t => { t.pop(); },
    t => { t[1].object = '替代物'; },
    t => { t[1].status = '待核实'; },
  ]) {
    const { motion, check } = directorFixture();
    change(motion.tracks);
    assert.equal(check(), false);
  }
  const { timeline, motion, check } = directorFixture();
  timeline.tracks = motion.tracks = [];
  assert.equal(check(), false);
  motion.noObjects = '全片仅有环境明暗变化';
  assert.equal(check(), true);
});

test('LV12 只算候选可保留区间，区分主拍硬缺口和扣除损耗后的缺口', () => {
  const check = (end, trimFrames) => checkTakeBudget(480, [[12, 132], [0, end]], [{ maxFrames: 240, trimFrames }]);
  assert.deepEqual(check(116, 8), { remaining: 244, hardGap: 4, netGap: 12 });
  assert.equal(check(125, 8).netGap, 3);
  assert.equal(check(128, 8).netGap, 0);
  assert.throws(() => check(128), /余量/);
});

test('LV12 逐行复算零起末帧，漏算弃用或替换方案、选错及移点均阻断', () => {
  const future = [{ maxFrames: 240, trimFrames: 0 }];
  const candidates = [192, 168, 202].map((frame, i) => ({
    id: 'c' + i, referenceFrame: frame, ranges: [[40, 205], [0, frame + 1]], future, continuous: true,
  }));
  const plan = { revision: 1, targetFrames: 600, candidates, selected: 'c2' };
  const rows = [[192, 358, 242, 2], [168, 334, 266, 26], [202, 368, 232, 0]].map(
    ([lastFrame, kept, remaining, gap], i) => ({ id: 'c' + i, referenceFrame: lastFrame,
      ranges: [[40, 205], [0, lastFrame + 1]], future, lastFrame, offset: 0, kept, remaining, hardGap: gap, netGap: gap, evidence: '候选记录' + i }));
  const report = { revision: 1, rows, selected: 'c2' };
  assert.ok(takeBudgetReady(plan, report));
  for (const bad of [rows.slice(1), [rows[0], rows[0], rows[2]],
    [{ ...rows[0], ranges: [[0, 165], [0, 193]] }, ...rows.slice(1)],
    [{ ...rows[0], future: [] }, ...rows.slice(1)],
    [{ ...rows[0], kept: 357, hardGap: 3 }, ...rows.slice(1)]])
    assert.equal(takeBudgetReady(plan, { ...report, rows: bad }), false);
  assert.equal(takeBudgetReady({ ...plan, revision: 2 }, report), false);
  assert.equal(takeBudgetReady({ ...plan, selected: 'c0' }, { ...report, selected: 'c0' }), false);
  candidates[2].continuous = false;
  assert.equal(takeBudgetReady(plan, report), false);
  assert.equal(checkTakeBudget(240, [], future).netGap, 0);
});

test('LV12 复算连续可接净长和有符号偏移，不把分离片段合计或含端点计数当帧差', () => {
  const runs = [[0, 62, true], [76, 240, false]];
  const future = [{ maxFrames: 240, trimFrames: 178, runs }];
  const ranges = [[40, 205], [0, 218]];
  const base = { id: 'a', referenceFrame: 168, ranges, future };
  const plan = { revision: 1, targetFrames: 445, candidates: [{ ...base, continuous: true }], selected: 'a' };
  const row = { ...base, lastFrame: 217, offset: 49, kept: 383, remaining: 62,
    future: [{ ...future[0], total: 226, longest: 164, usable: 62 }],
    hardGap: 0, netGap: 0, evidence: '后段动作不接' };
  const ready = patch => takeBudgetReady(plan, { revision: 1, selected: 'a', rows: [{ ...row, ...patch }] });
  assert.ok(ready({}));
  assert.equal(ready({ offset: 50 }), false);
  assert.equal(ready({ future }), false);
  assert.equal(ready({ future: [{ ...row.future[0], usable: 226 }] }), false);
  assert.equal(checkTakeBudget(600, ranges, future).netGap, 155);
  runs[1][2] = true;
  future[0].trimFrames = 76;
  assert.equal(checkTakeBudget(600, ranges, future).netGap, 53);
  assert.equal(checkTakeBudget(600, [[40, 205], [0, 193]], future).netGap, 78);
  assert.throws(() => checkTakeBudget(600, ranges, [{ ...future[0], trimFrames: 14 }]), /连续/);
  assert.throws(() => checkTakeBudget(600, ranges, [{ ...future[0], runs: [[0, 120, true], [90, 240, true]] }]), /连续/);
  assert.equal(checkTakeBudget(240, [], [{ maxFrames: 240, trimFrames: 240, runs: [] }]).netGap, 240);
});

test('LV13 实发原文和图片版本顺序必须一致', () => {
  const request = { text: '继续前进。不要回头。', images: ['a@2', 'b@1'] };
  assert.ok(takeInputMatches(request, structuredClone(request)));
  assert.equal(takeInputMatches(request, { ...request, text: '继续前进。' }), false);
  assert.equal(takeInputMatches(request, { ...request, images: ['b@1', 'a@2'] }), false);
  assert.equal(takeInputMatches(request, null), false);
});

function playback({ sha256, fps, frames }, start = 0, end = frames) {
  return { sha256, fps, start, end, speed: 1, continuous: true, viewer: '播放器实看记录',
    observed: '运动连贯', evidence: '记录/' + start };
}

function addVisualChecks(timeline, report) {
  const sources = [...new Set(timeline.audioSpans?.map(s => s.picture) ?? ['a', 'b'])].map((_, i) =>
    ({ sha256: (i ? 'c' : 'b').repeat(64), fps: 24, frames: i ? 80 : 240 }));
  const file = { sha256: timeline.sha256, fps: 24, frames: timeline.targetFrames };
  timeline.post = { masterSha256: file.sha256, exports: [], required: false, unresolved: [] };
  report.rounds = [];
  const seams = report.cuts.map(({ frame }) => ({ frame, zones: ['脸', '道具', '地面'], originalSha256: null }));
  Object.assign(timeline, { fps: 24, sources, seams, details: [] });
  Object.assign(report, { sourcePlaybacks: sources.map(s => playback(s, 0, Math.min(96, s.frames))),
    fullPlayback: playback(file), details: [], noDetails: '逐段无远景或遮挡' });
  report.cuts.forEach((cut, i) => {
    cut.finalPlayback = playback(file, cut.frame - 24, Math.min(file.frames, cut.frame + 96));
    if (timeline.audio) cut.soundReview = { windows: '长短窗及中心连续', cause: '稳定底声', listening: '无突变', status: '通过' };
    cut.decision = '动作连续，保留';
    cut.zones = seams[i].zones.map(id => ({ id, motion: '沿原轨迹', luma: '平稳', chroma: '无突变',
      texture: '一致', neighbors: '两侧无尖峰', status: '通过' }));
  });
}

function repairFixture(timeline, report, masterSha256, method) {
  timeline.post = { masterSha256, required: true, exports: [timeline.sha256], unresolved: [] };
  report.rounds = [{ masterSha256, sha256: timeline.sha256, target: '首接点', method, before: '母版/量测',
    after: '候选/量测', protectedAreas: '未动区域与邻帧稳定', playback: '两版同窗实看及音轨核对',
    action: '采用', reason: '异常消除且无退化', evidence: '记录/通过' }];
}

test('LV15 同源删帧后同期声未跟剪、漏段、缺试听均拦截，独立环境声须有意图和动作核查', () => {
  const sha256 = 'a'.repeat(64);
  const audioSpans = [[1, 57], [79, 240]].map(([start, end]) =>
    ({ picture: 'v1', sound: 'v1', start, end, kind: 'sync' }));
  const timeline = { targetFrames: 217, ranges: [[1, 57], [79, 240]], revision: 2, sha256, audio: true, audioSpans };
  const cuts = [{ frame: 56, before: 56, after: 79, revision: 2, sha256, evidence: '接点记录',
    status: '通过', played: true }];
  const report = { revision: 2, sha256, status: '通过', cuts, listening: '全片试听' };
  addVisualChecks(timeline, report);
  const check = () => takeEvidenceComplete(timeline, report);
  const listen = () => audioSpans.map((span, i) => ({ ...span, status: '通过', evidence: '波形核对',
    offsetFrames: span.start - timeline.ranges[i][0], listening: '实听' }));
  assert.equal(check(), false);
  report.sync = listen();
  assert.ok(check());
  const seam = timeline.seams[0], originalSha256 = 'f'.repeat(64);
  timeline.autoOptimize = true;
  repairFixture(timeline, report, originalSha256, '原声增益');
  Object.assign(seam, { originalSha256, ambienceAdjusted: true });
  for (const zone of cuts[0].zones) zone.before = '原版同窗记录';
  const ambience = { gain: '局部渐变', shortWindow: '250ms 对照', longWindow: '1s 对照',
    center: '20ms 无下陷', timbre: '频谱一致', lag: '多窗零延迟', listening: '同音量试听', syncVerified: true };
  cuts[0].repair = { originalSha256, beforePlayback: { ...cuts[0].finalPlayback, sha256: originalSha256 },
    parameters: '仅调音', edges: '两端平稳', outside: '窗外一致', timing: '时间戳一致', audio: '原轨另存',
    textureBands: '复用画面流', grain: '未变', improved: true, noRegression: true, ambience };
  assert.equal(check(), false, '未获调音许可');
  seam.ambienceAllowed = true;
  assert.ok(check());
  cuts[0].soundReview.cause = '';
  assert.equal(check(), false, '未区分叙事性渐弱与底声断层');
  cuts[0].soundReview.cause = '无动作声，原底声突降';
  assert.ok(check());
  for (const field of Object.keys(ambience)) {
    const saved = ambience[field];
    delete ambience[field];
    assert.equal(check(), false, field);
    ambience[field] = saved;
  }
  seam.ambienceAdjusted = false;
  assert.equal(check(), false, '调音记录与实际编辑清单矛盾');
  seam.ambienceAdjusted = true;
  report.sync[1].listening = '';
  assert.equal(check(), false);
  report.sync = listen().slice(1);
  assert.equal(check(), false);
  Object.assign(audioSpans[1], { start: 57, end: 218 });
  report.sync = listen();
  assert.equal(check(), false);
  audioSpans[1].kind = 'bed';
  report.sync = listen();
  assert.equal(check(), false);
  report.sync[1].noActionConflict = '纯底噪无动作声';
  assert.equal(check(), false);
  audioSpans[1].intent = '保留连续风声';
  assert.ok(check());
  report.sync[1].offsetFrames = 0;
  assert.equal(check(), false);
  audioSpans[1].end--;
  report.sync = listen();
  report.sync[1].noActionConflict = '无动作声';
  assert.equal(check(), false);
});

test('LV14 漏查段内删帧、缺实播试听、旧版记录或跳变未修均不放行', () => {
  const sha256 = 'a'.repeat(64);
  const timeline = { targetFrames: 300, ranges: [[0, 100], [0, 80], [95, 215]], revision: 2, audio: false, soundRequired: false, sha256 };
  const cuts = [[100, 99, 0], [180, 79, 95]].map(([frame, before, after]) => ({
    frame, before, after, revision: 2, sha256, evidence: '位置与光色连续', status: '通过', played: true,
  }));
  const report = { revision: 2, sha256, status: '通过', silenceReason: '无音轨且未要求有声', cuts };
  addVisualChecks(timeline, report);
  const check = () => takeEvidenceComplete(timeline, report);
  assert.ok(check());
  for (const [row, key, value] of [[report, 'cuts', cuts.slice(0, 1)], [report, 'silenceReason', ''], [timeline, 'soundRequired', true],
    [report, 'fullPlayback', ''], [report, 'sourcePlaybacks', []],
    [report.sourcePlaybacks[0], 'end', 95], [report.sourcePlaybacks[1], 'end', 79],
    [report.fullPlayback, 'speed', 0.25], [report.fullPlayback, 'end', 299], [report.fullPlayback, 'continuous', false],
    [cuts[0].finalPlayback, 'start', 77], [cuts[1].finalPlayback, 'end', 275],
    [cuts[1].finalPlayback, 'sha256', 'd'.repeat(64)], [cuts[1], 'finalPlayback', ''],
    [cuts[1], 'sha256', 'b'.repeat(64)], [cuts[1], 'status', '未通过']]) {
    const saved = row[key];
    row[key] = value;
    assert.equal(check(), false);
    row[key] = saved;
  }
});

test('LV5 位置跳变、实播缺失、修改后的旧证据均退回', () => {
  const ranges = [[0, 144], [144, 216], [24, 192], [36, 180]];
  const cuts = [144, 216, 384].map((frame, i) => ({
    frame, before: ranges[i][1] - 1, after: ranges[i + 1][0], revision: 1,
    evidence: 'synthetic/' + i, played: true, status: '通过',
  }));
  const check = () => checkTimeline(528, ranges, cuts, 1);
  assert.equal(check().cutsVerified, true);
  cuts[2].status = '未通过';
  assert.deepEqual(check().missing, [384]);
  cuts[2].status = '通过';
  cuts[2].played = false;
  assert.equal(check().cutsVerified, false);
  cuts[2].played = true;
  ranges[2][1] = 156;
  ranges[3] = [30, 210];
  assert.equal(check().remaining, 0);
  assert.deepEqual(check().missing, [348]);
  assert.equal(checkTimeline(528, ranges, cuts, 2).cutsVerified, false);
});

test('LV16–LV18 遮挡不能猜，局部修复须对照母版、邻帧、光色、保护区和音画', () => {
  const sha256 = 'a'.repeat(64), original = 'f'.repeat(64);
  const timeline = { targetFrames: 160, ranges: [[0, 100], [0, 60]], revision: 3, audio: false, soundRequired: false, sha256 };
  const cut = { frame: 100, before: 99, after: 0, revision: 3, sha256, evidence: '接点', status: '通过', played: true };
  const report = { revision: 3, sha256, status: '通过', silenceReason: '无声音要求且无音轨', cuts: [cut] };
  addVisualChecks(timeline, report);
  const check = () => takeEvidenceComplete(timeline, report);
  assert.ok(check());
  timeline.details.push({ id: '握持', required: true });
  assert.equal(check(), false);
  const hand = { id: '握持', crop: '右腕局部', sequence: 'F96–103', observed: '侧身重叠',
    visibility: '未知', status: '待核实', usedForDecision: false, reason: '仅要求手臂抬起' };
  report.details.push(hand);
  assert.equal(check(), false);
  timeline.details[0].required = false;
  assert.ok(check());
  hand.usedForDecision = true;
  assert.equal(check(), false);
  Object.assign(hand, { visibility: '清晰', observed: '遮挡前后可见双手', status: '通过' });
  assert.ok(check());
  repairFixture(timeline, report, original, '分区位移');
  timeline.seams[0].originalSha256 = original;
  timeline.autoOptimize = true;
  assert.equal(check(), false);
  timeline.seams[0].ambienceAdjusted = false;
  cut.decision = '分区微调';
  for (const zone of cut.zones) zone.before = '原版同窗位移及光色记录/' + zone.id;
  const repair = cut.repair = { originalSha256: original, parameters: '羽化位移记录',
    beforePlayback: { ...cut.finalPlayback, sha256: original }, edges: '无重影', outside: '无偏色',
    timing: '时间戳逐帧一致', audio: '两版均无声', audioUnchanged: true,
    textureBands: '地板粗细纹及邻帧稳定', grain: '导出无新增颗粒', improved: true, noRegression: true };
  assert.ok(check());
  for (const [row, key, value] of [[cut, 'zones', cut.zones.slice(1)], [cut.zones[1], 'chroma', ''],
    [cut.zones[0], 'status', '未通过'], [cut.zones[2], 'neighbors', ''], [cut.zones[1], 'before', ''],
    [repair, 'originalSha256', sha256], [repair.beforePlayback, 'speed', 0.5], [repair, 'improved', false],
    [repair, 'grain', ''], [repair, 'textureBands', ''], [repair, 'audioUnchanged', false],
    [repair, 'noRegression', false], [repair, 'outside', ''], [repair, 'audio', ''], [timeline, 'autoOptimize', false]]) {
    const saved = row[key];
    row[key] = value;
    assert.equal(check(), false, key);
    row[key] = saved;
  }
});

test('LV19 已知缺陷不能只报告，返工须有独立导出记录、回退与当版复验', () => {
  const sha256 = 'a'.repeat(64), master = 'f'.repeat(64), first = 'e'.repeat(64);
  const timeline = { targetFrames: 160, ranges: [[0, 100], [0, 60]], revision: 3, audio: false,
    soundRequired: false, sha256, autoOptimize: true };
  const cut = { frame: 100, before: 99, after: 0, revision: 3, sha256, evidence: '接点', status: '通过', played: true };
  const report = { revision: 3, sha256, status: '通过', silenceReason: '无声片', cuts: [cut] };
  addVisualChecks(timeline, report);
  const check = () => takeEvidenceComplete(timeline, report);
  assert.ok(check());
  timeline.post.required = true;
  assert.equal(check(), false, '只登记可修缺陷就结束');
  repairFixture(timeline, report, master, '改选成对出入点');
  const post = timeline.post;
  post.exports.unshift(first);
  assert.equal(check(), false, '漏记被退回的一版');
  const last = report.rounds[0];
  const rejected = { ...last, sha256: first, method: '背景局部匹配', action: '退回',
    after: '邻帧出现尖峰', reason: '仍有位置突跳，撤销', evidence: '记录/回退' };
  report.rounds.unshift(rejected);
  assert.ok(check());
  for (const [row, key, value] of [[rejected, 'action', '采用'], [rejected, 'after', ''], [last, 'playback', ''],
    [last, 'masterSha256', first], [last, 'method', rejected.method], [last, 'sha256', first],
    [last, 'evidence', rejected.evidence], [post, 'unresolved', ['镜内衣着变化']], [timeline, 'autoOptimize', false]]) {
    const saved = row[key];
    row[key] = value;
    assert.equal(check(), false, key);
    row[key] = saved;
  }
  for (const ch of ['1', '2']) {
    post.exports.unshift(ch.repeat(64));
    report.rounds.unshift({ ...rejected, sha256: ch.repeat(64), method: '重选区间' + ch, evidence: '记录/' + ch });
    assert.equal(check(), ch === '1', '同一任务最多三轮');
  }
  post.exports.splice(0, 2);
  report.rounds.splice(0, 2);
  timeline.details = ['末段衣着', '物体接触', '释放后稳定'].map(id => ({ id, required: true }));
  report.details = timeline.details.map(({ id }) => ({ id, crop: '原像素', sequence: 'F125–159',
    observed: '连续可见', visibility: '清晰', status: '通过' }));
  assert.ok(check());
  report.details[0].status = '未通过';
  assert.equal(check(), false, '剪点合格但末段衣着变化');
  report.details[0].status = '通过';
  report.details[1].visibility = '未知';
  assert.equal(check(), false, '仅看到靠近，接触出框');
});

test('LV20 自动时长先规划再冻结，预填目标、越界或缺依据不能制作', async () => {
  for (const mode of ['long-take', 'director']) {
    const auto = { ...example, mode, durationMode: 'auto', seconds: null, targetFrames: null };
    const plan = data => previewDirective(true, { ...auto, ...data }, manifest, files);
    const result = await plan({});
    assert.equal(result.snapshot.seconds, null);
    const fixed = await previewDirective(true, { ...example, mode }, manifest, files);
    assert.doesNotMatch(fixed.instructions, /自动时长|LV20|durationReason|auto-duration/);
    assert.equal(fixed.sha256.length, 2);
    assert.equal(result.instructions, fixed.instructions + '\n\n' + files['auto-duration.md'].trim());
    assert.deepEqual(result.sha256, [...fixed.sha256, manifest.sha256['auto-duration.md']]);
    await assert.rejects(previewDirective(true, auto, manifest, { ...files, 'auto-duration.md': '' }), /缺少/);
    assert.match(result.instructions, /LV20 · 自动时长/);
    assert.match(result.instructions, mode === 'long-take' ? /沿单一视点/ : /先列叙事节拍/);
    await assert.rejects(plan({ seconds: 25, targetFrames: 600 }), /预填/);
    const produce = { operation: 'produce', authorizationId: 'offline', limits: { ...auto.limits, videos: 3 } };
    await assert.rejects(plan(produce), /帧/);
    await assert.rejects(plan({ ...produce, seconds: 18, targetFrames: 432 }), /依据/);
    for (const seconds of [10, 31, 61]) await assert.rejects(plan({ ...produce, seconds,
      targetFrames: seconds * 24, durationReason: '越界' }), /范围/);
    const ready = await plan({ ...produce, seconds: 18, targetFrames: 432, durationReason: '开门 5 秒，猫进门 8 秒，蹲下 5 秒' });
    assert.equal(ready.snapshot.targetFrames, 432);
    assert.equal(ready.instructions, fixed.instructions);
    assert.deepEqual(ready.sha256, fixed.sha256);
    const review = await plan({ operation: 'review', seconds: 18, targetFrames: 432, durationReason: '已确认方案' });
    assert.equal(review.instructions, fixed.instructions);
  }
});
