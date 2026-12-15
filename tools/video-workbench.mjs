// Workbench rules. The host supplies trusted controls and resolves media separately.
const paths = {
  'long-take': 'musepot-long-take/SKILL.md',
  director: 'musepot-director/SKILL.md',
};

export async function verifyRule(text, expected) {
  if (!text?.trim()) throw Error('缺少规则正文');
  const body = text.replaceAll('\r\n', '\n').trim();
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(body));
  const hash = Array.from(new Uint8Array(bytes), x => x.toString(16).padStart(2, '0')).join('');
  if (hash !== expected) throw Error('规则摘要不符');
  return body;
}

export const skillFiles = ['README.md', 'video-workflow.md', 'auto-duration.md', ...Object.values(paths)];

function checkManifest({ version, delivery, modes, sha256 }) {
  if (version !== '1.12.0' || delivery !== 'workbench-inline') throw Error('内置规则版本或加载方式不符');
  if (Object.keys(modes ?? {}).length !== 2 || Object.entries(paths).some(([mode, path]) => modes[mode] !== path))
    throw Error('模式映射不符');
  if (Object.keys(sha256 ?? {}).length !== skillFiles.length || skillFiles.some(name => !Object.hasOwn(sha256, name)))
    throw Error('规则清单不完整');
}

// Check the entire candidate before switching the workbench to a new version.
export async function verifyBundle(manifest, files) {
  checkManifest(manifest);
  return Promise.all(skillFiles.map(async name => {
    const body = await verifyRule(files[name], manifest.sha256[name]);
    if (name.endsWith('/SKILL.md') && !body.startsWith('---\nname: ' + name.split('/')[0] + '\ndescription: '))
      throw Error('模式名称不符');
    return body;
  }));
}

// Build the directive. Only the trusted host may submit it.
export async function previewDirective(enabled, snapshot, manifest, files) {
  if (enabled === false || enabled === undefined) return null;
  snapshot = structuredClone(snapshot);
  const { mode, operation, seconds, fps, targetFrames, limits } = snapshot;
  if (enabled !== true || typeof mode !== 'string' || !Object.hasOwn(paths, mode)) throw Error('请选择有效的长视频模式');
  manifest = structuredClone(manifest);
  checkManifest(manifest);
  if (!['plan', 'review', 'produce'].includes(operation)) throw Error('操作无效');
  const { durationMode = 'fixed' } = snapshot;
  if (!['fixed', 'auto'].includes(durationMode) || !Number.isFinite(fps) || fps <= 0)
    throw Error('请核对时长模式与帧率');
  const needsTiming = durationMode === 'auto' && operation === 'plan';
  if (needsTiming) {
    if (seconds !== null || targetFrames !== null) throw Error('自动规划不能预填时长或帧数');
  } else {
    if (!(Number.isFinite(seconds) && seconds > 10 && seconds <= 30 &&
      Number.isSafeInteger(targetFrames) && Math.abs(seconds * fps - targetFrames) < 1e-6))
      throw Error('请核对剪后目标帧数与时长范围');
    if (durationMode === 'auto' && (typeof snapshot.durationReason !== 'string' || !snapshot.durationReason.trim()))
      throw Error('请先核对自动时长方案与依据');
  }
  const { videos, images, retakes, maxClipSeconds } = limits;
  if (![videos, images, retakes].every(n => Number.isSafeInteger(n) && n >= 0) || retakes > videos || videos > 6)
    throw Error('调用预算无效');
  if (operation === 'produce') {
    if (!snapshot.authorizationId || !snapshot.requestId) throw Error('缺少授权或请求标识');
    if (!Number.isFinite(maxClipSeconds) || maxClipSeconds <= 0 || maxClipSeconds > 10 || videos * maxClipSeconds - (videos - 1) * 0.5 < seconds)
      throw Error('授权素材上限不足');
  } else if (videos || images) throw Error('规划和复盘必须零生成');
  if (operation === 'produce' && (!Array.isArray(snapshot.references) ||
    snapshot.references.some(ref => !ref?.fileRef || ref.version == null || !ref.purpose)))
    throw Error('缺少参考文件、版本或用途');
  const names = ['video-workflow.md', paths[mode]];
  if (needsTiming) names.push('auto-duration.md');
  const rules = await Promise.all(names.map(name => verifyRule(files[name], manifest.sha256[name])));
  return {
    snapshot,
    version: manifest.version,
    sha256: names.map(name => manifest.sha256[name]),
    instructions: rules.join('\n\n'),
  };
}

// The host supplies a separate inventory of retained shots and visible intervals.
// Checks evidence coverage only. No image recognition or playback happens here.
export function directorEvidenceComplete({ targetFrames, revision, sha256, shots, events, tracks }, { reviews, cuts, motion }) {
  const filled = value => typeof value === 'string' && value.trim() !== '';
  const current = row => row?.revision === revision && row.sha256 === sha256 &&
    filled(row.evidence) && row.status === '通过';
  if (!revision || !/^[a-f0-9]{64}$/.test(sha256) || !shots?.length || reviews?.length !== shots.length ||
      !Array.isArray(cuts) || !cuts.every(cut => current(cut) && cut.actionVerified === true)) return false;
  const ranges = shots.map(shot => shot.range);
  const timeline = checkTimeline(targetFrames, ranges, cuts, revision);
  if (!timeline.cutsVerified || timeline.remaining !== 0) return false;
  // 对照冻结的事件顺序和工作台独立核实的轨迹清单。此处不做图像识别。
  const ordered = points => Array.isArray(points) && points.every((point, i) =>
    Number.isInteger(point?.frame) && point.frame >= 0 && point.frame < targetFrames &&
    (!i || points[i - 1].frame <= point.frame) && filled(point.observed) && filled(point.evidence));
  if (!current(motion) || !Array.isArray(events) || !ordered(motion.events) ||
      events.length !== motion.events.length || (!events.length && !filled(motion.noEvents)) ||
      !events.every((label, i) => filled(label) && motion.events[i].label === label)) return false;
  if (!Array.isArray(tracks) || !Array.isArray(motion.tracks) || tracks.length !== motion.tracks.length ||
      (!tracks.length && !filled(motion.noObjects))) return false;
  if (!tracks.every(({ object, frames }, i) => {
    const row = motion.tracks[i];
    return filled(object) && row?.object === object && row.status === '通过' &&
      Array.isArray(frames) && frames.length > 0 && ordered(row.points) && frames.length === row.points.length &&
      frames.every((frame, j) => frame === row.points[j].frame);
  })) return false;
  return shots.every(({ source, appearances }, i) => {
    const review = reviews[i];
    if (!current(review) || review.source !== source || !filled(source) || review.played !== true ||
        !Array.isArray(appearances) || review.appearances?.length !== appearances.length) return false;
    const start = timeline.points[i - 1] ?? 0;
    const end = timeline.points[i] ?? targetFrames;
    return appearances.every(({ role, first, last }, j) => {
      const row = review.appearances[j];
      return filled(role) && row?.role === role && row.first === first && row.last === last &&
        [first, row.keyFrame, last].every(Number.isInteger) &&
        start <= first && first <= row.keyFrame && row.keyFrame <= last && last < end &&
        filled(row.reference) && filled(row.observed) && filled(row.evidence) &&
        row.identity === '通过' && row.wardrobe === '通过' && row.props === '通过';
    });
  });
}

// Hard cuts on one frame timebase. This check cannot judge images or authorize production.
// Hard cuts at delivery fps. Count only the verified prefix and future main takes.
function measureRuns({ maxFrames, trimFrames, runs }) {
  let total = 0, longest = 0, usable = 0, previous = -1;
  for (const [start, end, eligible] of runs) {
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start < 0 ||
        start <= previous || end <= start || end > maxFrames || typeof eligible !== 'boolean')
      throw Error('需核实连续区间及可接性');
    previous = end;
    total += end - start;
    longest = Math.max(longest, end - start);
    if (eligible) usable = Math.max(usable, end - start);
  }
  if (maxFrames - usable !== trimFrames) throw Error('连续可接帧数与损耗不符');
  return { total, longest, usable };
}

export function checkTakeBudget(targetFrames, ranges, future) {
  if (!Number.isSafeInteger(targetFrames) || targetFrames < 1) throw Error('无效目标帧数');
  const remaining = ranges.length ? checkTimeline(targetFrames, ranges, [], 1).remaining : targetFrames;
  let capacity = 0, loss = 0;
  for (const slot of future) {
    const { maxFrames, trimFrames, runs } = slot;
    if (!Number.isSafeInteger(maxFrames) || maxFrames <= 0 ||
        !Number.isSafeInteger(trimFrames) || trimFrames < 0 || trimFrames > maxFrames || (trimFrames === maxFrames && !runs))
      throw Error('需核实主拍上限及裁切余量');
    if (runs !== undefined) measureRuns(slot);
    capacity += maxFrames;
    loss += trimFrames;
  }
  return { remaining, hardGap: Math.max(0, remaining - capacity),
    netGap: Math.max(0, remaining - capacity + loss) };
}

// The host supplies the frozen candidate list independently of the executor's rows.
export function takeBudgetReady({ revision, targetFrames, candidates, selected }, report) {
  const rows = report?.rows;
  if (!revision || report?.revision !== revision || report.selected !== selected ||
      !candidates?.length || rows?.length !== candidates.length ||
      new Set(candidates.map(c => c.id)).size !== candidates.length ||
      !candidates.some(c => c.id === selected)) return false;
  return candidates.every(({ id, referenceFrame, ranges, future, continuous }, i) => {
    const row = rows[i];
    const lastFrame = ranges.length ? ranges.at(-1)[1] - 1 : null;
    const { remaining, hardGap, netGap } = checkTakeBudget(targetFrames, ranges, future);
    return id?.trim() && row?.id === id && row.evidence?.trim() &&
      (referenceFrame === null || (Number.isSafeInteger(referenceFrame) && referenceFrame >= 0)) &&
      row.ranges?.length === ranges.length && ranges.every(([a, b], j) =>
        row.ranges[j]?.[0] === a && row.ranges[j]?.[1] === b) &&
      row.future?.length === future.length && future.every((slot, j) => {
        const actual = row.future[j];
        if (actual?.maxFrames !== slot.maxFrames || actual.trimFrames !== slot.trimFrames) return false;
        if (slot.runs === undefined) return actual.runs === undefined;
        const { total, longest, usable } = measureRuns(slot);
        return JSON.stringify(actual.runs) === JSON.stringify(slot.runs) &&
          actual.total === total && actual.longest === longest && actual.usable === usable;
      }) &&
      row.offset === (lastFrame === null || referenceFrame === null ? null : lastFrame - referenceFrame) &&
      row.referenceFrame === referenceFrame && row.lastFrame === lastFrame &&
      row.kept === targetFrames - remaining && row.remaining === remaining &&
      row.hardGap === hardGap && row.netGap === netGap &&
      (id !== selected || (continuous === true && remaining > 0 && netGap === 0));
  });
}

// Compare the unmodified payload, including trailing whitespace and ordered image versions.
export function takeInputMatches(expected, sent) {
  return !!expected.text?.trim() && sent?.text === expected.text &&
    Array.isArray(expected.images) && Array.isArray(sent.images) &&
    expected.images.length === sent.images.length && expected.images.every((id, i) =>
      typeof id === 'string' && id.trim() && id === sent.images[i]);
}

// One hard-cut audio track, normalized to delivery frames. Split at every audio or video edit.
function syncComplete(ranges, spans, rows) {
  if (!spans?.length || spans.length !== rows?.length) return false;
  let index = 0, cursor = ranges[0][0];
  for (const [i, span] of spans.entries()) {
    const { picture, sound, start, end, kind } = span;
    const row = rows[i];
    if (!picture?.trim() || !sound?.trim() || !Number.isSafeInteger(start) || start < 0 ||
        !Number.isSafeInteger(end) || end <= start || !ranges[index] ||
        cursor + end - start > ranges[index][1] || row?.status !== '通过' ||
        row.picture !== picture || row.sound !== sound || row.kind !== kind ||
        row.start !== start || row.end !== end || row.offsetFrames !== (picture === sound ? start - cursor : null) ||
        !row.listening?.trim() || !row.evidence?.trim()) return false;
    if (kind === 'sync') {
      if (picture !== sound || start !== cursor) return false;
    } else if (kind !== 'bed' || !span.intent?.trim() || !row.noActionConflict?.trim()) return false;
    cursor += end - start;
    if (cursor === ranges[index][1]) cursor = ranges[++index]?.[0];
  }
  return index === ranges.length;
}

function hasText(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

// Fixed-rate hard cuts. The host supplies the inventory independently of the reviewer.
function watched(row, file, start, end) {
  return Number.isFinite(file.fps) && file.fps > 0 && Number.isSafeInteger(file.frames) && file.frames > 0 &&
    /^[a-f0-9]{64}$/.test(file.sha256) && row?.sha256 === file.sha256 && row.fps === file.fps &&
    row.speed === 1 && row.continuous === true && Number.isSafeInteger(row.start) && Number.isSafeInteger(row.end) &&
    row.start >= 0 && row.start <= start && row.end >= Math.min(end, file.frames) && row.end <= file.frames &&
    [row.viewer, row.observed, row.evidence].every(hasText);
}

function detailChecks(details, report) {
  if (!Array.isArray(details) || !Array.isArray(report.details) || details.length !== report.details.length) return false;
  if (!details.length) return hasText(report.noDetails);
  return details.every(({ id, required }, i) => {
    const row = report.details[i];
    return hasText(id) && row?.id === id && [row.crop, row.sequence, row.observed].every(hasText) &&
      (row.visibility === '清晰' && row.status === '通过' ||
        required === false && row.visibility === '未知' && row.status === '待核实' &&
        row.usedForDecision === false && hasText(row.reason));
  });
}

function seamChecks(cut, seam, file, autoOptimize) {
  const start = Math.max(0, cut.frame - Math.ceil(file.fps)), end = cut.frame + Math.ceil(4 * file.fps);
  if (!watched(cut.finalPlayback, file, start, end) || seam?.frame !== cut.frame ||
      !Array.isArray(seam.zones) || !seam.zones.length || !Array.isArray(cut.zones) ||
      cut.zones.length !== seam.zones.length || !hasText(cut.decision)) return false;
  const sound = cut.soundReview;
  if (file.audio && (sound?.status !== '通过' || ![sound.windows, sound.cause, sound.listening].every(hasText))) return false;
  const original = seam.originalSha256;
  if (original === null) {
    if (cut.repair != null || seam.ambienceAdjusted === true) return false;
  } else {
    const r = cut.repair;
    if (autoOptimize !== true || !original || original === file.sha256 || r?.originalSha256 !== original ||
        !watched(r.beforePlayback, { ...file, sha256: original }, start, end) ||
        r.improved !== true || r.noRegression !== true ||
        ![r.parameters, r.edges, r.outside, r.timing, r.audio, r.textureBands, r.grain].every(hasText)) return false;
    if (seam.ambienceAdjusted === true) {
      const a = r.ambience;
      if (file.audio !== true || seam.ambienceAllowed !== true || !a || a.syncVerified !== true ||
          ![a.gain, a.shortWindow, a.longWindow, a.center, a.timbre, a.lag, a.listening].every(hasText)) return false;
    } else if (seam.ambienceAdjusted !== false || r.ambience != null || r.audioUnchanged !== true) return false;
  }
  return seam.zones.every((id, i) => {
    const z = cut.zones[i];
    return hasText(id) && z?.id === id && z.status === '通过' &&
      [z.motion, z.luma, z.chroma, z.texture, z.neighbors].every(hasText) && (!original || hasText(z.before));
  });
}

// Compare the review with the host's immutable export history, including rejected candidates.
function postChecks({ post, autoOptimize, sha256, seams }, rounds) {
  if (!Array.isArray(post?.exports) || !Array.isArray(rounds) || rounds.length !== post.exports.length ||
      !Array.isArray(post.unresolved) || post.unresolved.length || !Array.isArray(seams)) return false;
  const master = post.masterSha256;
  if (!rounds.length) return post.required === false && master === sha256 && seams.every(s => s?.originalSha256 === null);
  if (autoOptimize !== true || post.required !== true || rounds.length > 3 || !/^[a-f0-9]{64}$/.test(master) ||
      post.exports.at(-1) !== sha256 || seams.some(s => s?.originalSha256 !== null && s?.originalSha256 !== master)) return false;
  const versions = new Set([master]), methods = new Set(), evidence = new Set();
  return rounds.every((r, i) => {
    if (!r || r.masterSha256 !== master || r.sha256 !== post.exports[i] || !/^[a-f0-9]{64}$/.test(r.sha256) ||
        versions.has(r.sha256) || r.action !== (i === rounds.length - 1 ? '采用' : '退回') ||
        ![r.target, r.method, r.before, r.after, r.protectedAreas, r.playback, r.reason, r.evidence].every(hasText) ||
        methods.has(r.method.trim()) || evidence.has(r.evidence.trim())) return false;
    versions.add(r.sha256);
    methods.add(r.method.trim());
    evidence.add(r.evidence.trim());
    return true;
  });
}

export function takeEvidenceComplete(timeline, report) {
  const { targetFrames, fps, sources, details, seams, ranges, revision, sha256, audio, audioSpans, soundRequired } = timeline;
  const file = { frames: targetFrames, fps, sha256, audio };
  if (!revision || report?.sha256 !== sha256 || report?.revision !== revision || report.status !== '通过' ||
      !watched(report.fullPlayback, file, 0, targetFrames) || !detailChecks(details, report) ||
      !postChecks(timeline, report.rounds) ||
      !Array.isArray(sources) || !sources.length || !Array.isArray(report.sourcePlaybacks) ||
      sources.length !== report.sourcePlaybacks.length ||
      !sources.every((s, i) => watched(report.sourcePlaybacks[i], s, 0, Math.ceil(4 * s.fps))) ||
      (audio === true ? !report.listening?.trim() || !syncComplete(ranges, audioSpans, report.sync)
        : audio !== false || soundRequired !== false || !report.silenceReason?.trim())) return false;
  const cuts = report.cuts;
  return Array.isArray(cuts) && Array.isArray(seams) && seams.length === cuts.length &&
    checkTimeline(targetFrames, ranges, cuts, revision).cutsVerified &&
    cuts.every((c, i) => c.sha256 === sha256 && seamChecks(c, seams[i], file, timeline.autoOptimize));
}

export function checkTimeline(targetFrames, ranges, cuts, revision) {
  if (!Number.isSafeInteger(targetFrames) || targetFrames < 1 || !ranges.length ||
    !ranges.every(([a, b]) => Number.isSafeInteger(a) && Number.isSafeInteger(b) && a >= 0 && b > a))
    throw Error('无效帧区间');
  let total = 0;
  const points = ranges.map(([a, b]) => (total += b - a)).slice(0, -1);
  const missing = points.filter((frame, i) => {
    const row = cuts[i];
    return !revision || row?.revision !== revision || row.frame !== frame ||
      row.before !== ranges[i][1] - 1 || row.after !== ranges[i + 1][0] ||
      !row.evidence?.trim() || row.played !== true || row.status !== '通过';
  });
  return { total, remaining: targetFrames - total, points, missing,
    cutsVerified: total === targetFrames && !missing.length && cuts.length === points.length };
}
