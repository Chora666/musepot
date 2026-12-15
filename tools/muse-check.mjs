// Standalone handoff tools. No application dependencies or network access.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { skillFiles, verifyBundle } from './video-workbench.mjs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = file => readFileSync(join(root, file), 'utf8').trim();
const docs = ['MUSE.md', 'HANDOFF.md', 'PERFORMANCE.md', 'ACCEPTANCE.md', 'docs/data-model.md', 'docs/generation-api.md', 'docs/simulation.md'];
for (const name of ['README.md','DESIGN-TOKENS.json','DESIGN-TOKENS.css','VISUAL-SPEC.md','MOTION-SPEC.md','COMPONENT-RECIPES.md','assets/musepot-logo-grid.json','assets/musepot-mascot-grid.json','assets/pixel-icons-grid.json','assets/ascii-ramps-and-luts.json'])
  docs.push('visual-spec/' + name);
docs.push('IMPLEMENTATION-PRINCIPLES.md','version.json','CHANGELOG.md','UPGRADE.md','tools/pixel-audit.js');
const editor='skills/musepot-editor/SKILL.md';
docs.push(editor,'skills/manifest.json');
const parts = docs.map(read);
if(!parts[5].includes('### 交互与后台对照')||parts[5].includes('## 本机 Webhook 接口'))throw Error('生成接口交接章节不完整');
const manifest = JSON.parse(parts.at(-1));
const skillParts = await verifyBundle(manifest, Object.fromEntries(skillFiles.map(file => [file, read('skills/' + file)])));
docs.push(...skillFiles.map(file => 'skills/' + file));
parts.push(...skillParts);
const longVideo = [...skillParts[0].matchAll(/^\| (LV\d+) \|/gm)].map(m => m[1]);
if (longVideo.join() !== 'LV1,LV2,LV3,LV4,LV5,LV6,LV7,LV8,LV9,LV10,LV11,LV12,LV13,LV14,LV15,LV16,LV17,LV18,LV19,LV20') throw Error('长视频验收项缺失');
const version = parts[0].match(/交接版本 ([\d.]+)/)[1];
if (!parts.slice(1, 4).every(text => text.split('\n')[0].endsWith(' ' + version))) throw Error('交接文档版本不一致');
if(JSON.parse(read('package.json')).version!==version||JSON.parse(read('prototype/package.json')).version!==version)
  throw Error('原型与交接修订号不一致');
for(const doc of [parts[0],parts[1],parts[3],parts[5],read('docs/architecture.md')]){
  if(/「智能长视频」，缺省关闭|超过 10 秒至 60 秒|开关默认关闭/.test(doc))throw Error('长视频开关或时长规则冲突');
}
const release=JSON.parse(read('version.json'));
if(release.editing?.file!==editor||release.editing.delivery!=='workbench-inline'||
   release.editing.version!=='1.0.1'||!read(editor).includes('name: musepot-editor')||
   createHash('sha256').update(read(editor)).digest('hex')!==release.editing.sha256)
  throw Error('智能剪辑内置规则不匹配');
if(release.product!=='MusePot'||release.revision!==version||release.displayVersion!=='V1.0'||
   release.skillVersion!==manifest.version||release.author!=='chora666'||!read('CHANGELOG.md').includes('## '+version+' ·')||
   !['package.json','prototype/package.json'].every(f=>JSON.parse(read(f)).author===release.author))
  throw Error('安装清单、作者或更新说明与交接版本不一致');
const checklist = parts[3];
const names = label => checklist.split(label + '：')[1].split('\n')[0].split(' ');
const images = ['desktop', 'mobile', 'interactions'].flatMap(dir =>
  names(dir === 'interactions' ? '交互清单' : '双端清单').map(name => dir + '/' + name + '.png'))
  // 英文界面参考截图（可选）：screenshots/en/desktop 与 en/mobile
  .concat(checklist.includes('英文清单：') ? ['en/desktop', 'en/mobile'].flatMap(dir => names('英文清单').map(name => dir + '/' + name + '.png')) : []);
const files = readdirSync(join(root, 'screenshots'), { recursive: true }).filter(f => f.endsWith('.png'));
if (images.length !== files.length || files.some(f => !images.includes(f))) throw Error('截图与验收清单不一致');
const ids = [...(parts[1] + '\n' + checklist).matchAll(/^\| ([TFVSPILU]\d+) \|/gm)]
  .flatMap(([, id]) => id === 'T10' ? ['T10-image', 'T10-video'] : [id]).concat(longVideo, images);
if (new Set(ids).size !== ids.length) throw Error('重复编号');
const lifecycle=['F14','F15','F16','F13','F12','F10','F11','F8','F9','I1','I2','I3','I4','I5','L1','L2','L3','U1','U2','P7','P8'];
if(!lifecycle.every(id=>ids.includes(id)))throw Error('安装与维护验收项缺失');
const rounds = [...parts[0].matchAll(/^###? 第 (\d+) 轮 · (.+)$/gm)].map(([, n, name]) =>
  ({ round: Number(n), name, build: '', records: '', evidence: '', next: '', repoSync: '', changes: '', commit: '' }));
if (rounds.map(r => r.round).join() !== '0,1,2,3,4') throw Error('分轮顺序不完整');
// 进度账本的步骤：没有分步的轮次以轮号为步骤，第 3 轮按 MUSE.md 的 #### 3.x 分步。
const subSteps = [...parts[0].matchAll(/^#### (\d+)\.(\d+) /gm)].map(([, n, k]) => n + '.' + k);
const steps = rounds.flatMap(({ round }) => {
  const own = subSteps.filter(s => s.startsWith(round + '.'));
  return own.length ? own : [String(round)];
});
if (steps.join() !== '0,1,2,3.1,3.2,3.3,4') throw Error('分步顺序不完整');
const results = ['通过', '失败', '未测', '平台受限', '进行中'];

const phoneChecks = new Set(['P1', 'P2', 'P3', 'P6', 'V3','P7','P8','L1','L2']);
const evidenceChecks = ['LV7', 'LV8', 'LV9', 'LV10', 'LV11', 'LV12', 'LV13', 'LV14', 'LV15', 'LV16', 'LV17', 'LV18', 'LV19', 'LV20'];
function blank(id) {
  const item = { id, status: '未测', environment: '', observed: '', evidence: '', followUp: '待验证' };
  if (id === 'F7') Object.assign(item, { storyboard: false, canvas: false, quick: false, modesVerified: false, dispatchCount: null });
  if (id === 'V4') Object.assign(item, { layoutVerified: false, fieldsVerified: false, focusVerified: false });
  if (longVideo.includes(id)) Object.assign(item, { skillVersion: '', dispatchCount: null });
  if (evidenceChecks.includes(id)) Object.assign(item, { blockedEvidence: '', controlEvidence: '' });
  if (id === 'T9') Object.assign(item, { durationVerified: false, mismatchVerified: false });
  if (id === 'T10-video') Object.assign(item, { durationMode: '', requestedSeconds: null, sentSeconds: null, actualSeconds: null });
  if (id === 'T12') Object.assign(item, { desktopShareOpened: null, desktopSaved: false, macSaved: false, macFilesPerSave: null, phoneSaved: false });
  if (id === 'T13') Object.assign(item, { editVerified: false, typesVerified: false });
  if (id === 'T14') Object.assign(item, { cancelVerified: false, extendVerified: false, undoVerified: false, fixedPortsVerified: false, upstreamVerified: false, agentDirectionVerified: false });
  if (id === 'T16') Object.assign(item, { authorized:false, nativeTask:false, singleConfirmation:false,
    reviewVerified:false, mediaVerified:false, writebackVerified:false, segments:null, targetFrames:null, actualFrames:null });
  if (id === 'T15') Object.assign(item, { workspaceName: '', productCopyVerified: false });
  if (id === 'S4') Object.assign(item,{limitsVerified:false,rollbackVerified:false,recoveryVerified:false});
  if (id.endsWith('/muse-gen.png')) Object.assign(item,{modeVisible:false,durationVisible:false,confirmationVisible:false});
  if (id === 'T17') Object.assign(item, { dispatchCount: null, queueVerified: false, snapshotVerified: false, applyVerified: false, checkVerified: false });
  if (id === 'T18') Object.assign(item, { confirmCount: null, dispatchCount: null, rulesVerified: false, cancelVerified: false, repeatVerified: false, filmApplyVerified: false });
  if (id.startsWith('T10-')) Object.assign(item, { authorized: false, dispatchCount: null, mediaVerified: false, nativeTask: false });
  if (phoneChecks.has(id)) item.phoneVerified = false;
  if (id === 'P6') Object.assign(item, { fileBytes: null, coldReadyMs: null, coldRequests: null, warmRequests: null });
  if (['P1', 'P2'].includes(id)) item.samplesMs = [];
  if(id==='F10')Object.assign(item,{canvasVerified:false,agentVerified:false,nodeFirstVerified:false,inPlaceVerified:false,originalsPreserved:false,generations:null});
  if(id==='F14')Object.assign(item,{quickCreateVerified:false,renameVerified:false,scopeVerified:false,libraryVerified:false,dispatchCount:null});
  if(id==='F16')Object.assign(item,{alignmentVerified:false,packageVerified:false,isolationVerified:false,dispatchCount:null});
  if(id==='F15')Object.assign(item,{fieldsVerified:false,layoutVerified:false,dispatchCount:null});
  if(id==='F13')Object.assign(item,{previewVerified:false,originalVerified:false,dedupVerified:false,dispatchCount:null});
  if(id==='F12')Object.assign(item,{nativeAnalysisVerified:false,modesVerified:false,isolationVerified:false,snapshotVerified:false,dispatchCount:null});
  if(id==='F11')Object.assign(item,{backgroundVerified:false,recutVerified:false,replayVerified:false,revisionEvidence:''});
  if (id==='F9') Object.assign(item,{catalogVerified:false,coverVerified:false,sharedFilesIntact:false,controlsVerified:false});
  if (id==='F8') Object.assign(item,{dependenciesVerified:false,preserved:false,dispatchCount:null});
  if (id==='I1') item.capabilityEvidence='';
  if (id==='I2') Object.assign(item,{revision:'',schema:null,skillVersion:''});
  if (id==='I3') item.guideReady=false;
  if (id==='I4'||id==='I5') Object.assign(item,{choice:'',consent:false,receipt:'',nextAt:'',cancellable:false,...(id==='I5'?{once:false}:{})});
  if (id==='L1'||id==='L2') Object.assign(item,{hostMs:null,studioMs:null,interactiveMs:null,...(id==='L2'?{warmReady:false}:{})});
  if (id==='L3') Object.assign(item,{retryVerified:false,reducedMotionVerified:false});
  if (id==='U1') Object.assign(item,{compareVerified:false,consentVerified:false});
  if (id==='U2') Object.assign(item,{backupVerified:false,rollbackVerified:false,dataIntact:false});
  if (id==='P7') Object.assign(item,{nodeCount:null,originalRequests:null,moveWrites:null});
  if (id==='P8') Object.assign(item,{nodeCount:null,minFps:null,longestPauseMs:null,mitigation:'',dataIntact:false});
  if (id === 'P3'||id==='P7') Object.assign(item, { panFps: [], pinchFps: [], dragFps: [], shortestRunSec: null, longestPauseMs: null });
  return item;
}

const filled = text => typeof text === 'string' && !['', '-', '待填', '待验证', '未测', '通过', '无'].includes(text.trim());
const number = n => Number.isFinite(n) && n >= 0;
function median(xs) {
  const sorted = xs.toSorted((a, b) => a - b);
  return (sorted[Math.floor((xs.length - 1) / 2)] + sorted[Math.floor(xs.length / 2)]) / 2;
}
function performanceOK(row) {
  if (!phoneChecks.has(row.id)) return true;
  if (row.phoneVerified !== true) return false;
  if (row.id === 'V3') return true;
  if (row.id === 'P6') return Number.isSafeInteger(row.fileBytes) && row.fileBytes > 0 &&
    number(row.coldReadyMs) && row.coldReadyMs > 0 && Number.isSafeInteger(row.coldRequests) &&
    row.coldRequests > 0 && row.warmRequests === 0;
  const samples = (xs, count) => Array.isArray(xs) && xs.length >= count && xs.every(x => number(x) && x > 0);
  if(row.id==='L1'||row.id==='L2')return number(row.hostMs)&&number(row.studioMs)&&row.studioMs>0&&
    number(row.interactiveMs)&&Math.abs(row.interactiveMs-row.hostMs-row.studioMs)<=2&&(row.id!=='L2'||row.warmReady===true);
  if(row.id==='P8')return Number.isSafeInteger(row.nodeCount)&&row.nodeCount>=100&&number(row.minFps)&&
    number(row.longestPauseMs)&&filled(row.mitigation)&&row.dataIntact===true;
  if(row.id==='P7'&&(!Number.isSafeInteger(row.nodeCount)||row.nodeCount<50||row.originalRequests!==0||row.moveWrites!==0))return false;
  if (row.id === 'P3'||row.id==='P7') {
    return number(row.shortestRunSec) && row.shortestRunSec >= 5 &&
      number(row.longestPauseMs) && row.longestPauseMs <= 100 &&
      [row.panFps, row.pinchFps, row.dragFps].every(xs => samples(xs, 3) && median(xs) >= 58);
  }
  const xs = row.samplesMs;
  return samples(xs, 20) && xs.toSorted((a, b) => a - b)[Math.ceil(xs.length * 0.95) - 1] <= (row.id === 'P1' ? 50 : 100);
}

function check(report) {
  const problems = [];
  const pending = [];
  const counts = { 通过: 0, 失败: 0, 未测: 0, 平台受限: 0 };
  if (report.version !== version) problems.push('版本不符');
  if (!Array.isArray(report.rounds) || report.rounds.length !== rounds.length) problems.push('轮次缺失');
  else for (const { round, name } of rounds) {
    const r = report.rounds[round];
    if (r?.round !== round || r.name !== name || ![r.build, r.records, r.evidence, r.next].every(filled))
      problems.push('轮次顺序或记录错误 ' + round);
    if (round === 4 && r?.build !== report.build) problems.push('验收版本与交付版本不一致');
    if (r?.repoSync === '按原规格') {
      if (filled(r.changes) || filled(r.commit)) problems.push('存在变更，需核对入库状态 ' + round);
    } else if (r?.repoSync === '待入库' || r?.repoSync === '已入库') {
      if (!filled(r.changes)) problems.push('缺少变更条目 ' + round);
      if (r.repoSync === '待入库') pending.push(round);
      else if (!filled(r.commit) || !/^[a-f0-9]{7,40}$/i.test(r.commit)) problems.push('缺少仓库提交号 ' + round);
    } else problems.push('缺少仓库同步状态 ' + round);
  }
  const seen = new Set();
  for (const row of report.checks) {
    const { id, status, environment, observed, evidence, followUp } = row;
    if (!ids.includes(id) || seen.has(id)) { problems.push('未知或重复 ' + id); continue; }
    seen.add(id);
    if (!Object.hasOwn(counts, status) || typeof status !== 'string') { problems.push('状态错误 ' + id); continue; }
    counts[status]++;
    if (status !== '未测' && ![environment, observed, evidence].every(filled)) problems.push('缺少实测证据 ' + id);
    if (status === '通过' && filled(environment) && !performanceOK(row)) problems.push('无真机数据、样本不足或未达标 ' + id);
    if(id==='F8'&&row.dispatchCount>0)problems.push('上游更改触发生成');
    if((id==='I4'||id==='I5')&&(row.choice==='scheduled'||filled(row.receipt)||filled(row.nextAt))&&
      (row.choice!=='scheduled'||row.consent!==true||!filled(row.receipt)||!filled(row.nextAt)||
       !/(Z|[+-]\d\d:\d\d)$/.test(row.nextAt)||!Number.isFinite(Date.parse(row.nextAt))||row.cancellable!==true||
       (id==='I5'&&row.once!==true)))problems.push('缺少提醒授权或有效回执 '+id);
    if(status==='通过'){
      if(id==='F10'&&row.generations!==0)problems.push('已有素材剪辑须零生成');
      if(id==='F11'&&!filled(row.revisionEvidence))problems.push('缺少返剪前后版本证据');
      const required={F16:['alignmentVerified','packageVerified','isolationVerified'],F14:['quickCreateVerified','renameVerified','scopeVerified','libraryVerified'],F15:['fieldsVerified','layoutVerified'],
        F13:['previewVerified','originalVerified','dedupVerified'],F12:['nativeAnalysisVerified','modesVerified','isolationVerified','snapshotVerified'],F10:['canvasVerified','agentVerified','nodeFirstVerified','inPlaceVerified','originalsPreserved'],F11:['backgroundVerified','recutVerified','replayVerified'],F9:['catalogVerified','coverVerified','sharedFilesIntact','controlsVerified'],F8:['dependenciesVerified','preserved'],I3:['guideReady'],L3:['retryVerified','reducedMotionVerified'],
        U1:['compareVerified','consentVerified'],U2:['backupVerified','rollbackVerified','dataIntact']};
      if(required[id]?.some(key=>row[key]!==true)||(['F8','F12','F13','F14','F15','F16'].includes(id)&&row.dispatchCount!==0))problems.push('缺少核验 '+id);
      if(id==='I1'&&!filled(row.capabilityEvidence))problems.push('未核实能力');
      if(id==='I2'&&(row.revision!==version||row.schema!==release.schema||row.skillVersion!==manifest.version))problems.push('安装版本不符');
      if((id==='I4'||id==='I5')&&!['disabled','scheduled',...(id==='I4'?['manual']:[])].includes(row.choice))problems.push('未核实维护方式 '+id);
    }
    if (longVideo.includes(id) && (row.dispatchCount > 0 || (status === '通过' &&
        (row.skillVersion !== manifest.version || row.dispatchCount !== 0)))) problems.push('长视频规则版本或零派发证据错误 ' + id);
    if (status === '通过' && evidenceChecks.includes(id) &&
        (![row.blockedEvidence, row.controlEvidence].every(filled) || row.blockedEvidence.trim() === row.controlEvidence.trim()))
      problems.push('缺少分开的长视频缺陷拦截和合格对照证据 ' + id);
    if (status === '通过' && id.startsWith('T10-') && (row.authorized !== true || row.dispatchCount !== 1 ||
        row.mediaVerified !== true || row.nativeTask !== true)) problems.push('缺少独立授权或实际生成核验 ' + id);
    if (id === 'F7' && (row.dispatchCount > 0 || (status === '通过' &&
        (row.dispatchCount !== 0 || ![row.storyboard, row.canvas, row.quick, row.modesVerified].every(v => v === true)))))
      problems.push('未验证三个入口、双模式或零派发 ' + id);
    if(status==='通过'&&id==='S4'&&![row.limitsVerified,row.rollbackVerified,row.recoveryVerified].every(v=>v===true))
      problems.push('未核实用量、拒绝后零写入或中断恢复 '+id);
    if(status==='通过'&&id.endsWith('/muse-gen.png')&&![row.modeVisible,row.durationVisible,row.confirmationVisible].every(v=>v===true))
      problems.push('未核实侧栏拍摄模式、成片秒数或确认卡 '+id);
    if (id === 'T17' && (row.dispatchCount > 0 || (status === '通过' &&
        (row.dispatchCount !== 0 || ![row.queueVerified, row.snapshotVerified, row.applyVerified, row.checkVerified].every(v => v === true)))))
      problems.push('未核实侧栏对话排队、快照、上画布、核对或零派发 ' + id);
    if (id === 'T18' && status === '通过' && (!Number.isSafeInteger(row.confirmCount) || row.confirmCount < 1 || row.dispatchCount !== row.confirmCount ||
        ![row.rulesVerified, row.cancelVerified, row.repeatVerified, row.filmApplyVerified].every(v => v === true)))
      problems.push('未核实侧栏生成的规则、取消零派发、重复确认、成片上画布或派发次数 ' + id);
    if (status === '通过' && id === 'V4' && (row.layoutVerified !== true || row.fieldsVerified !== true || row.focusVerified !== true))
      problems.push('未核实三段布局、创作栏或单卡聚焦 ' + id);
    if (status === '通过' && id === 'T9' && (row.durationVerified !== true || row.mismatchVerified !== true))
      problems.push('未核实视频时长传递或偏差提示 ' + id);
    if (status === '通过' && id === 'T16' && (
      ![row.authorized,row.nativeTask,row.singleConfirmation,row.reviewVerified,row.mediaVerified,row.writebackVerified].every(v=>v===true) ||
      !Number.isSafeInteger(row.segments) || row.segments<2 || !Number.isSafeInteger(row.targetFrames) ||
      row.targetFrames<=240 || row.targetFrames>1440 || row.targetFrames!==row.actualFrames ||
      row.segments*240<row.targetFrames)) problems.push('缺少长视频授权、原生任务、审片、回写或时长证据 T16');
    if (status === '通过' && id === 'T10-video') {
      const { durationMode, requestedSeconds, sentSeconds, actualSeconds } = row;
      const valid = durationMode === '未指定' ? requestedSeconds === null && sentSeconds === null :
        ['参数', '委托'].includes(durationMode) && Number.isFinite(requestedSeconds) && requestedSeconds > 0 &&
          sentSeconds === requestedSeconds && Math.abs(actualSeconds - requestedSeconds) <= 0.1;
      if (!Number.isFinite(actualSeconds) || actualSeconds <= 0 || !valid) problems.push('缺少实测时长或与目标不符 ' + id);
    }
    if (status === '通过' && id === 'T12' && (row.desktopShareOpened !== false ||
        row.desktopSaved !== true || row.macSaved !== true || row.macFilesPerSave !== 1 ||
        row.phoneSaved !== true)) problems.push('未核实网页、Mac 与手机单份保存结果 ' + id);
    if (status === '通过' && id === 'T13' && (row.editVerified !== true || row.typesVerified !== true))
      problems.push('未核实双击编辑及节点类型 ' + id);
    if (status === '通过' && id === 'T14' && (row.cancelVerified !== true || row.extendVerified !== true || row.undoVerified !== true ||
        row.fixedPortsVerified !== true || row.upstreamVerified !== true || row.agentDirectionVerified !== true))
      problems.push('未核实左右端口、反向找来源、Agent 方向、取消、新建并连接及一步撤销 ' + id);
    if (status === '通过' && id === 'T15' && (row.workspaceName !== 'MusePot' ||
        row.productCopyVerified !== true)) problems.push('未核实工作台名称及产品文案 ' + id);
    if (status !== '通过' && !filled(followUp)) problems.push('缺少原因或处理方案 ' + id);
  }
  for (const id of ids) if (!seen.has(id)) problems.push('缺项 ' + id);
  if (!Array.isArray(report.progress)) problems.push('缺少进度账本 progress');
  else {
    let last = 0;
    for (const [i, entry] of report.progress.entries()) {
      const at = Date.parse(entry?.at);
      if (!steps.includes(entry?.step) || !filled(entry.item) || !results.includes(entry.result) ||
          !Number.isFinite(at) || at < last || (['通过', '失败'].includes(entry.result) && !filled(entry.evidence)))
        problems.push('进度账本记录错误 第 ' + (i + 1) + ' 条');
      if (Number.isFinite(at)) last = Math.max(last, at);
    }
    for (const step of steps)
      if (filled(report.rounds?.[Number(step[0])]?.records) && !report.progress.some(entry => entry?.step === step))
        problems.push('进度账本缺少步骤 ' + step);
  }
  if (![report.target, report.build].every(filled) || report.effective !== true || report.private !== true)
    problems.push('目标、生效版本或私密性未核实');
  if (pending.length) console.log('仓库待入库轮次', pending.join(', '));
  const code = problems.length || counts.失败 ? 1 : counts.未测 || counts.平台受限 || pending.length ? 2 : 0;
  console.log(['记录齐全，仍需人工核实证据', '未通过', counts.通过 ? '部分验证' : '尚无通过项'][code], counts);
  if (problems.length) console.error(problems.join('\n'));
  return code;
}

const arg = process.argv[2];
if (arg === '--bundle') {
  console.log(docs.map((file, i) => '--- ' + file + ' ---\n\n' + parts[i]).join('\n\n'));
  console.log('\n--- 逐行核对编号（共 ' + ids.length + ' 项）---\n' + ids.join('\n') + '\n--- 交接稿结束 ' + version + ' ---');
} else if (arg === '--template') {
  console.log(JSON.stringify({ version, target: '', build: '', effective: false, private: false, rounds, progress: [], checks: ids.map(blank) }, null, 2));
} else if (arg && !arg.startsWith('-')) {
  try { process.exitCode = check(JSON.parse(readFileSync(arg, 'utf8'))); }
  catch (error) { console.error('报告无法核验', error.message); process.exitCode = 1; }
} else {
  console.error('用法 node tools/muse-check.mjs --bundle | --template | 报告.json');
  process.exitCode = 1;
}
