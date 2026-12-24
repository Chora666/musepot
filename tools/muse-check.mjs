// Standalone handoff tools. No application dependencies or network access.
import {serviceFeatures,validServiceRoute} from '../prototype/install/services.mjs';
import {verifyAcceptanceMedia,verifyCompiled,verifyBootstrap,verifyTrial,verifyPrivate} from './space-host.mjs';
import { sources, verifyFrontend } from './space-source.mjs';
import {verifyPreparation} from './install-plan.mjs';
import {snapshot} from '../prototype/install/progress.mjs';
import {isDeepStrictEqual} from 'node:util';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { skillFiles, verifyBundle } from './video-workbench.mjs';
import { compare as compareBackend } from '../verification/scripts/verify.mjs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const read = file => readFileSync(join(root, file), 'utf8').trim();
const docs = ['MUSE.md', 'HANDOFF.md', 'PERFORMANCE.md', 'ACCEPTANCE.md', 'docs/data-model.md', 'docs/generation-api.md', 'docs/simulation.md','docs/project-package.md'];
for (const name of ['README.md','DESIGN-TOKENS.json','DESIGN-TOKENS.css','VISUAL-SPEC.md','MOTION-SPEC.md','COMPONENT-RECIPES.md','assets/musepot-logo-grid.json','assets/musepot-mascot-grid.json','assets/pixel-icons-grid.json','assets/ascii-ramps-and-luts.json'])
  docs.push('visual-spec/' + name);
docs.push('docs/private-install.md','docs/space-install.md','IMPLEMENTATION-PRINCIPLES.md','version.json','CHANGELOG.md','UPGRADE.md','tools/pixel-audit.js');
const editor='skills/musepot-editor/SKILL.md';
docs.push('verification/README.md','verification/fixtures/input.json','verification/scenarios/cases.json',
  'verification/expected/results.json','verification/scripts/verify.mjs','verification/scripts/sidechat.py','verification/scripts/transport.py','verification/host-adapter/ASK-MUSE.md','verification/reports/README.md',
  'docs/feature-map.md','docs/agent-skill-index.json',editor,'skills/manifest.json');
const templates='prototype/templates/';
const catalog=JSON.parse(read(templates+'index.json'));
docs.splice(-1,0,...['README.md','direction.md','sources.md','index.json','index.schema.json','template.schema.json'].map(f=>templates+f),
  ...catalog.entries.filter(e=>e.status==='ready').map(e=>templates+e.category+'/'+e.slug+'.json'),
  'prototype/shared/creationTemplates.ts','prototype/server/ai.ts',
  'prototype/shared/genres.ts','prototype/shared/direction.ts','prototype/shared/agentDirection.ts',
  'prototype/install/index.html','prototype/install/view.mjs','prototype/install/progress.mjs',
  'prototype/install/sync.mjs','prototype/install/services.mjs','prototype/install/records.mjs',
  'prototype/install/uploads.mjs','prototype/install/business.mjs','tools/install-plan.mjs',
  'tools/space-host.mjs',...readdirSync(join(root,'prototype/install/hatch')).sort().map(f=>'prototype/install/hatch/'+f));
const agent = JSON.parse(read('docs/agent-skill-index.json')).workspace;
const agentCases = [...Array.from({length:8},(_,i)=>'GA'+(i+1)), 'T01','T02','T03','T04','T05'];
for(const {id,digest} of agent.modules){
  if(!/^[a-zA-Z]+$/.test(id))throw Error('无效的知识模块编号');
  const file='docs/agent/'+id+'.md';
  if(createHash('sha256').update(read(file)).digest('hex')!==digest)throw Error('Agent 知识版本不符 '+id);
  docs.splice(-1,0,file);
}
const parts = docs.map(read);
if(!parts[5].includes('### 交互与后台对照')||parts[5].includes('## 本机 Webhook 接口'))throw Error('生成接口交接章节不完整');
const manifest = JSON.parse(parts.at(-1));
const skillParts = await verifyBundle(manifest, Object.fromEntries(skillFiles.map(file => [file, read('skills/' + file)])));
docs.push(...skillFiles.map(file => 'skills/' + file));
parts.push(...skillParts);
const longVideo = [...skillParts[0].matchAll(/^\| (LV\d+) \|/gm)].map(m => m[1]);
if (longVideo.join() !== 'LV1,LV2,LV3,LV4,LV5,LV6,LV7,LV8,LV9,LV10,LV11,LV12,LV13,LV14,LV15,LV16,LV17,LV18,LV19,LV20') throw Error('长视频验收项缺失');
const version = parts[0].match(/^MusePot v(\d+\.\d+\.\d+)。/m)[1];
if (!parts.slice(1, 4).every(text => text.split('\n')[0].endsWith(' ' + version))) throw Error('交接文档版本不一致');
if(JSON.parse(read('package.json')).version!==version||JSON.parse(read('prototype/package.json')).version!==version)
  throw Error('原型与交接修订号不一致');
for(const doc of [parts[0],parts[1],parts[3],parts[5],read('docs/architecture.md')]){
  if(/「智能长视频」，缺省关闭|超过 10 秒至 60 秒|开关默认关闭/.test(doc))throw Error('长视频开关或时长规则冲突');
}
const release=JSON.parse(read('version.json'));
if(release.editing?.file!==editor||release.editing.delivery!=='workbench-inline'||
   release.editing.version!=='1.2.0'||!read(editor).includes('name: musepot-editor')||
   createHash('sha256').update(read(editor)).digest('hex')!==release.editing.sha256)
  throw Error('智能剪辑内置规则不匹配');
const editKeys=['still','narrative','trailer','rhythmic','montage','condensed'];
if(Object.keys(release.editing.strategies??{}).length!==editKeys.length)throw Error('剪辑策略数量不符');
for(const key of editKeys){
  const file='skills/musepot-editor/strategies/'+key+'.md';
  const entry=release.editing.strategies[key];
  if(entry?.file!==file||!read(file)||createHash('sha256').update(read(file)).digest('hex')!==entry.sha256)
    throw Error('剪辑策略不匹配 '+key);
  docs.push(file);
  parts.push(read(file));
}
if(release.product!=='MusePot'||release.revision!==version||!parts[1].includes('**MusePot v'+version+'**')||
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
const writingChecks=Array.from({length:9},(_,i)=>'F'+(19+i));
const lifecycle=[...writingChecks,'F18','F17','F14','F15','F16','F13','F12','F10','F11','F8','F9','I1','I2','I3','I4','I5','L1','L2','L3','U1','U2','P7','P8'];
if(!lifecycle.every(id=>ids.includes(id)))throw Error('安装与维护验收项缺失');
const rounds = [...parts[0].matchAll(/^###? 第 (\d+) 轮 · (.+)$/gm)].map(([, n, name]) =>
  ({ round: Number(n), name, build: '', records: '', evidence: '', next: '', repoSync: '', changes: '', commit: '' }));
if (rounds.map(r => r.round).join() !== '0,1,2,3,4') throw Error('分轮顺序不完整');
// 进度账本与 MUSE.md 的分步标题、复现对照表共用同一顺序。
const subSteps = [...parts[0].matchAll(/^#### (\d+)\.(\d+) /gm)].map(([, n, k]) => n + '.' + k);
const steps = rounds.flatMap(({ round }) => {
  const own = subSteps.filter(s => s.startsWith(round + '.'));
  return own.length ? own : [String(round)];
});
const matrix = [...parts[0].matchAll(/^\| (\d+(?:\.\d+)?) \|/gm)].map(m => m[1]);
if (steps.join() !== '0,1.1,1.2,1.3,2,3.1,3.2,3.3,3.4,4' || matrix.join() !== steps.join())
  throw Error('分步标题或复现对照表顺序不完整');

// 对照表是唯一功能清单。相同验收场景可以覆盖多个独立功能。
const features = new Map();
const covered = new Set();
const mapText = parts[docs.indexOf('docs/feature-map.md')];
for (const line of mapText.split('\n').filter(line => line.startsWith('| MP-'))) {
  const cells = line.split('|').slice(1,-1).map(s => s.trim());
  const [id,step,name,ui,service,expected,failure,pictures,tests] = cells;
  if (cells.length !== 9 || cells.some(s => !s) || !/^MP-\d{3}$/.test(id) || features.has(id) || !steps.includes(step))
    throw Error('功能行缺列、编号重复或步骤错误 ' + id);
  const paths = (ui+' '+service).split(' ').map(file => /^(src|shared|server)\//.test(file) ? 'prototype/'+file : file);
  for (const path of paths) {
    const [file,anchor] = path.split('#');
    if (!statSync(join(root,file),{throwIfNoEntry:false})?.isFile() || anchor && !read(file).includes(anchor))
      throw Error(id+' 缺少实现 '+path);
  }
  const checks = tests.split(' ');
  if (pictures !== '无') for (const picture of pictures.split(' ')) {
    const matches = images.filter(file => file === picture+'.png' || file.endsWith('/'+picture+'.png'));
    if (!matches.length) throw Error(id+' 未知参考图 '+picture);
    checks.push(...matches);
  }
  for (const key of checks) {
    if (!ids.includes(key)) throw Error(id+' 未知验收编号 '+key);
    covered.add(key);
  }
  features.set(id,{id,step,name,paths,expected,failure,checks});
}
const missing = ids.filter(id => !covered.has(id));
if (missing.length || steps.some(step => ![...features.values()].some(f => f.step === step)))
  throw Error('功能对照表未覆盖所有步骤或验收项 '+missing.join(' '));
const featureRows = [...features.values()].map(({id,step,name,checks}) =>
  ({id,step,name,checks,implementation:'',readback:'',blocked:''}));
// Keep capabilities with different host requirements separate, even on the same route.
const services = Object.fromEntries(Object.entries(serviceFeatures).map(([id,feature])=>[id,{
  feature,status:'待核对',build:'',handler:'',binding:'',evidence:'',beforeDispatch:false,probe:null,
  dispatchCount:null,blocked:'',next:'',production:'未测',approval:'',liveEvidence:''
}]));
const productionChecks = {
  'T10-image':['image'], 'T10-video':['video'], T16:['longVideo'], T17:['answer','chat','summarize'], T18:['video','chat'],
  F10:['editing'], F11:['editing'], F12:['associate']
};
const backendCases=JSON.parse(read('verification/scenarios/cases.json'));
for(const c of backendCases) for(const id of c.features) {
  if(!features.has(id)) throw Error(c.id+' 未知后台功能 '+id);
  (features.get(id).backendCases ??= []).push(c.id);
}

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
    reviewVerified:false, mediaVerified:false, writebackVerified:false, originalVerified:false, joinVerified:false,
    dispatchCount:null, segments:null, sourceFrames:null, addedSeconds:null, targetFrames:null, actualFrames:null });
  if (id === 'T15') Object.assign(item, { workspaceName: '', productCopyVerified: false });
  if (id === 'S4') Object.assign(item,{limitsVerified:false,rollbackVerified:false,recoveryVerified:false});
  if (id.endsWith('/muse-gen.png')) Object.assign(item,{modeVisible:false,durationVisible:false,confirmationVisible:false});
  if (writingChecks.includes(id)) Object.assign(item,{desktopEvidence:'',mobileEvidence:'',dispatchCount:null});
  if (id === 'T17') Object.assign(item, { agentEvidence:Object.fromEntries(agentCases.map(k=>[k,''])), dispatchCount: null, queueVerified: false, uploadVerified: false, snapshotVerified: false, applyVerified: false, checkVerified: false });
  if (id === 'T18') Object.assign(item, { confirmCount: null, dispatchCount: null, rulesVerified: false, cancelVerified: false, repeatVerified: false, filmApplyVerified: false });
  if (id.startsWith('T10-')) Object.assign(item, { authorized: false, dispatchCount: null, mediaVerified: false, nativeTask: false });
  if (phoneChecks.has(id)) item.phoneVerified = false;
  if (id === 'P6') Object.assign(item, { fileBytes: null, coldReadyMs: null, coldRequests: null, warmRequests: null });
  if (['P1', 'P2'].includes(id)) item.samplesMs = [];
  if(id==='F10')Object.assign(item,{canvasVerified:false,agentVerified:false,nodeFirstVerified:false,strategiesVerified:false,stillCutVerified:false,mixedMediaVerified:false,inPlaceVerified:false,originalsPreserved:false,generations:null});
  if(id==='F14')Object.assign(item,{quickCreateVerified:false,renameVerified:false,scopeVerified:false,libraryVerified:false,dispatchCount:null});
  if(id==='F18')Object.assign(item,{formatVerified:false,reportVerified:false,restoreVerified:false,isolationVerified:false,dispatchCount:null});
  if(id==='F17')Object.assign(item,{defaultsVerified:false,trackingVerified:false,controlsVerified:false,isolationVerified:false,dispatchCount:null});
  if(id==='F16')Object.assign(item,{alignmentVerified:false,packageVerified:false,isolationVerified:false,dispatchCount:null});
  if(id==='F15')Object.assign(item,{fieldsVerified:false,layoutVerified:false,dispatchCount:null});
  if(id==='F13')Object.assign(item,{previewVerified:false,originalVerified:false,dedupVerified:false,dispatchCount:null});
  if(id==='F12')Object.assign(item,{nativeAnalysisVerified:false,modesVerified:false,isolationVerified:false,snapshotVerified:false,dispatchCount:null});
  if(id==='F11')Object.assign(item,{backgroundVerified:false,recutVerified:false,replayVerified:false,revisionEvidence:''});
  if (id==='F9') Object.assign(item,{catalogVerified:false,coverVerified:false,sharedFilesIntact:false,controlsVerified:false});
  if (id==='F8') Object.assign(item,{dependenciesVerified:false,preserved:false,dispatchCount:null});
  if (id==='I1') Object.assign(item,{capabilityEvidence:'',installRoute:'',handoffEvidence:'',progressReadback:null,preparation:null,preparationEvidence:'',singleWriterVerified:false});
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

const filled = text => typeof text === 'string' && !['', '-', '待填', '待验证', '未测', '通过', '无', '平台受限', '失败', '进行中'].includes(text.trim());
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

function checkProbe(report,id,row,problems) {
  const p=row.probe;
  if(row.beforeDispatch!==true){
    if(row.beforeDispatch!==false || p!=null) problems.push('未截停却记录了调用前证据 '+id);
    return [];
  }
  if(!filled(p?.target)||p.target.trim()===report.target?.trim()||p.build!==report.build||
     p.branch!==id||!validServiceRoute(id,p)||
     p.validInput!==true||!['beforeCall','beforeCharge'].includes(p.stopAt)||
     !filled(p.argsEvidence)||!filled(p.stopEvidence))
    problems.push('缺少同构建隔离副本的分支、参数或截停证据 '+id);
  if(!p)return [];
  const binding=row.handler+' '+row.binding;
  if(id==='answer' && p.readOnly!==true)
    problems.push('普通问答缺少独立只读推理证据 answer');
  if((/\bspawnTask\b/i.test(binding)&&p.mode!=='delegate')||
     (p.mode==='delegate'&&!filled(p.scopeEvidence)))
    problems.push('委托方式或隔离证据不符 '+id);
  const cb=p.callback;
  if(p.completion==='callback'){
    if(!filled(cb?.evidence)||cb.rejectedWrites!==0||cb.writes!==1||!Array.isArray(cb.rejected)||
       !['caller','taskId','request_id','scope','revision'].every(key=>cb.rejected.includes(key)))
      problems.push('回调缺少拒绝错配或幂等写回证据 '+id);
  }else if(cb!=null||/\bexpectsAction\b/i.test(binding)) problems.push('回调与完成方式不符 '+id);
  return [p.argsEvidence,p.stopEvidence,p.scopeEvidence,cb?.evidence];
}

function checkServiceCopy(report,folder){
  const readback=JSON.parse(readFileSync(join(folder,'service-readback.json'),'utf8'));
  const {services,applicationAttempts,calibration}=readback;
  if(readback.build!==report.build||readback.state!=='sealed'||readback.entryReady!==false||
     readback.business!==403||readback.officialBusiness!==403||readback.installation!==200||
     readback.platformDispatchCount!==null||applicationAttempts!==0||calibration!==1||
     !/^service-copy-[a-f0-9-]{36}$/.test(services?.target)||!Number.isSafeInteger(services.seq)||
     services.seq<1||!(services.seq<readback.seq)||services.history!==24||
     Object.keys(services.routes).length!==Object.keys(serviceFeatures).length)
    throw Error('服务副本缺少当前构建的封存、计数或范围证据');
  for(const id of Object.keys(serviceFeatures)){
    const r=services.routes[id],row=report.services?.[id];
    if(!row||!r||row.dispatchCount!==applicationAttempts)throw Error('服务副本计数不符 '+id);
    verifyAcceptanceMedia(id,r);
    if(r.probe===null&&r.status===501&&row.beforeDispatch===false&&row.probe===null)continue;
    if(!r.probe||r.probe.branch!==id||r.probe.stopAt!=='beforeCall'||r.probe.dispatchCount!==0||row.status!=='已接通'||
       !(r.bytes>0)||!/^[a-f0-9]{64}$/.test(r.argsSha256)||row.probe?.target!==services.target||
       row.probe?.mode!==r.probe.mode||row.probe?.completion!==r.probe.completion||
       row.probe?.stopAt!==r.probe.stopAt||(id==='answer'&&r.probe.readOnly!==true))
      throw Error('服务副本参数或截停回执不符 '+id);
  }
}

function checkServices(report, {resume, installation, receipts, conclusions, open, pending, problems}) {
  const rows=report.services;
  if (!rows || typeof rows!=='object' || Array.isArray(rows)) {
    problems.push('缺少服务接线表 services');
    return;
  }
  for(const id of Object.keys(rows)) if(!Object.hasOwn(services,id)) problems.push('未知服务 '+id);
  const proofs=new Set();
  const approval=report.partialApproval;
  const limited=approval?.build===report.build && approval?.target===report.target && filled(approval?.evidence);
  for(const [id,feature] of Object.entries(serviceFeatures)){
    const row=rows[id];
    if(row?.feature!==feature){problems.push('服务缺失或功能不符 '+id);continue;}
    const step=features.get(feature).step;
    if(resume && row.status==='待核对'){
      open.add(step);
      if(conclusions.get(step)==='通过'||row.production!=='未测'||row.beforeDispatch!==false||row.probe!=null||
         (row.dispatchCount!==null&&row.dispatchCount!==0))
        problems.push('服务尚未核对 '+id);
      continue;
    }
    if(!filled(row.build)||row.build!==report.build||row.dispatchCount!==0||!filled(row.evidence))
      problems.push('服务缺少同构建零派发证据 '+id);
    if(installation && row.production!=='未测')problems.push('安装期间不得试用服务 '+id);
    if(row.status==='已接通'){
      if(row.beforeDispatch!==true || row.blocked!=='' || ![row.handler,row.binding].every(filled) ||
        /\b(403|501|stub|mock|unimplemented|unavailable|placeholder)\b|未接通|占位|模拟/i.test(row.handler+' '+row.binding))
        problems.push('服务未证明真实绑定或调用前截停 '+id);
    }else{
      if(!['未实现','缺少权限','平台受限'].includes(row.status)||![row.blocked,row.next,receipts.get(feature)?.blocked].every(filled)
        ||row.production!=='未测'||conclusions.get(step)==='通过'||
        (conclusions.get('4')==='通过'&&(!limited||conclusions.get(step)!=='平台受限')))
        problems.push('服务受限记录与功能或阶段结论不符 '+id);
      pending.push(id+' '+row.status);
      open.add(step);
    }
    if(row.production==='未测'){
      if(row.approval!==''||row.liveEvidence!=='')problems.push('未测服务混入生产回执 '+id);
      if(!installation && row.status==='已接通')pending.push(id+' 生产未测');
    }else if(row.production!=='通过'||![row.approval,row.liveEvidence].every(filled)){
      problems.push('服务生产失败或缺少单独授权与实测证据 '+id);
    }
    const probeRefs=checkProbe(report,id,row,problems);
    for(const ref of [row.evidence,row.liveEvidence,...probeRefs].filter(filled)){
      if(proofs.has(ref.trim()))problems.push('重复服务证据 '+id);
      proofs.add(ref.trim());
    }
  }
}

async function check(report, reportDir, resume, installation) {
  const problems = [];
  const pending = [];
  const counts = { 通过: 0, 失败: 0, 未测: 0, 平台受限: 0 };
  if (report.version !== version) { console.error('版本不符，请读取同版报告'); return 1; }
  const open = new Set();
  const conclusions = new Map();
  if (Array.isArray(report.progress)) for (const e of report.progress)
    if (e?.item === '阶段结论') conclusions.set(e.step,e.result);
  if (conclusions.has('4')) resume = false;
  const ui=report.frontend;
  if(report.bootstrap!=null||report.progress?.[0]?.item==='所有者自检读回'){
    const verified=await verifyBootstrap(reportDir);
    const page=JSON.parse(readFileSync(join(reportDir,'owner-page.json'),'utf8'));
    if(verified.environment!=='host'||!isDeepStrictEqual(verified,report.bootstrap)||ui?.layout!=='hatch'||
       report.target!==page.target||report.build!==verified.build||report.private!==true||
       !isDeepStrictEqual(ui.ownerPage,page)||!isDeepStrictEqual(report.progress?.slice(0,2),verified.progress))
      problems.push('安装页回执与本轮实际操作、目标或账本前缀不符');
    else {
      console.log('安装页 · 两笔记录和重开读回一致，操作方式 '+verified.operator+'，独立证明另核');
      if(!verified.readLogs)(conclusions.has('4')?problems:pending).push('安装页独立调用日志缺失');
    }
  }
  if(ui?.digest!==sources().digest)problems.push('前端清单版本不符');
  if(ui?.layout!=null){
    verifyCompiled(report,reportDir,ui.layout);
    if(ui.received!==true)problems.push('缺少编译前签收');
    if(ui.layout==='acceptance'){
      pending.push('隔离验收层不得正式交付');
      if(conclusions.get('0')==='通过'&&ui.verified!==true)problems.push('隔离观察不能替代前端生效验证');
      if(!resume)checkServiceCopy(report,reportDir);
      if(conclusions.get('4')==='通过')problems.push('隔离验收不得通过交付');
    }
  }
  if(ui?.verified===true){
    if(ui.received!==true||filled(ui.blocked))problems.push('未签收或受阻不能标已核对');
    verifyFrontend(report,reportDir,false,ui.layout!=null);
  } else {
    pending.push('前端原件及生效证据未完成');
    if(ui?.received===true)verifyFrontend(report,reportDir,true);
    else {
      open.add('0');
      if(conclusions.get('0')==='通过')problems.push('未核收前端原件不得通过第 0 轮');
    }
    if(!resume&&!filled(ui?.blocked))problems.push('缺少前端回执或受限原因');
    if(conclusions.get('4')==='通过')problems.push('未验证前端不得通过交付');
  }
  const backend=report.backend;
  let audit;
  if (backend?.plan && backend?.report) {
    if (filled(backend.blocked) || backend.plan?.build!==report.build) problems.push('后台验证记录冲突或构建不符');
    if (backend.plan?.target===report.target) problems.push('验收副本与正式目标相同');
    const folder=join(reportDir,'receipts');
    audit=compareBackend(backend.plan,backend.report,'muse-isolated',folder);
    if (audit.release.blocked) pending.push('正式版动作清单未核对');
    else if (audit.release.target!==report.target) problems.push('正式版动作清单与交付目标不同');
    if (audit.applicationDispatchCount===null) pending.push('工作台派发次数未知');
    for (const row of audit.results) {
      if (row.status==='失败') problems.push('后台验证失败 '+row.id+' '+row.differences.join(', '));
      if (row.status==='受限') pending.push(row.id);
    }
  } else if (backend?.report || (backend?.plan && !resume)) problems.push('后台计划与实测须成对提交');
  else if (filled(backend?.blocked)) pending.push('后台未验证');
  else if (!resume) problems.push('缺少后台验证计划、实测或受限原因');
  if(report.bootstrap&&conclusions.has('4')&&(!audit||audit.release.blocked))
    problems.push('缺少同构建后台独立核验或正式版动作清单，禁止交付');
  const receipts = new Map();
  const implementations=new Set(), readbacks=new Set();
  for (const row of report.features ?? []) {
    const f = features.get(row?.id);
    if (!f || receipts.has(row.id) || row.step !== f.step || row.name !== f.name ||
        JSON.stringify(row.checks) !== JSON.stringify(f.checks)) {
      problems.push('功能编号、步骤或对照不符 '+row?.id);
      continue;
    }
    receipts.set(row.id,row);
    if(!filled(row.blocked)){
      for(const [key,seen] of [['implementation',implementations],['readback',readbacks]]){
        if(!filled(row[key]))continue;
        // A feature label and copied expectations do not make a new observation.
        let value=row[key];
        for(const label of [f.id,f.name,f.expected,f.failure,...f.paths])
          value=value.replaceAll(label,'').replaceAll(label.replace(/^prototype\//,''),'');
        value=value.trim().replace(/\s+/g,' ');
        if(!filled(value))problems.push('仅复述功能清单 '+row.id+' '+key);
        if(seen.has(value))problems.push('重复功能证据 '+row.id+' '+key);
        seen.add(value);
      }
    }
    if (filled(row.blocked)) {
      pending.push(row.id);
      if (row.id === 'MP-001' || row.id === 'MP-002') open.add(f.step);
    } else if (!filled(row.implementation) || !filled(row.readback)) {
      open.add(f.step);
      if (!resume) problems.push('缺少宿主实现或读回证据 '+row.id);
    }
  }
  for (const id of features.keys()) if (!receipts.has(id)) problems.push('缺少功能 '+id);
  checkServices(report,{resume,installation,receipts,conclusions,open,pending,problems});
  if (!Array.isArray(report.rounds) || report.rounds.length !== rounds.length) problems.push('轮次缺失');
  else for (const { round, name } of rounds) {
    const r = report.rounds[round];
    if (resume && r?.round === round && r.name === name &&
        !conclusions.has(steps.filter(s => Number(s[0]) === round).at(-1))) continue;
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
    if(installation && (row.dispatchCount>0 || row.generations>0 || row.authorized===true ||
      (Object.hasOwn(productionChecks,id)&&status==='通过')))
      problems.push('安装报告包含生产调用或授权 '+id);
    if(installation && status==='未测' && Object.hasOwn(productionChecks,id) &&
      ![environment,observed,evidence].every(filled))
      pending.push(id+' 缺少调用前检查证据');
    if (resume && (status === '失败' || ['I1','I2','S1'].includes(id) && status !== '通过')) {
      for (const feature of features.values()) if (feature.checks.includes(id)) open.add(feature.step);
    }
    if (resume && status === '未测' && followUp === '待验证') continue;
    if (status !== '未测' && ![environment, observed, evidence].every(filled)) problems.push('缺少实测证据 ' + id);
    if (status === '通过' && filled(environment) && !performanceOK(row)) problems.push('无真机数据、样本不足或未达标 ' + id);
    if(id==='F8'&&row.dispatchCount>0)problems.push('上游更改触发生成');
    if((id==='I4'||id==='I5')&&(row.choice==='scheduled'||filled(row.receipt)||filled(row.nextAt))&&
      (row.choice!=='scheduled'||row.consent!==true||!filled(row.receipt)||!filled(row.nextAt)||
       !/(Z|[+-]\d\d:\d\d)$/.test(row.nextAt)||!Number.isFinite(Date.parse(row.nextAt))||row.cancellable!==true||
       (id==='I5'&&row.once!==true)))problems.push('缺少提醒授权或有效回执 '+id);
    if(status==='通过'){
      for(const service of productionChecks[id]??[])
        if(report.services?.[service]?.production!=='通过')problems.push('缺少生产接通证据 '+id+' '+service);
      if(id==='F10'&&row.generations!==0)problems.push('已有素材剪辑须零生成');
      if(id==='F11'&&!filled(row.revisionEvidence))problems.push('缺少返剪前后版本证据');
      const required={F18:['formatVerified','reportVerified','restoreVerified','isolationVerified'],F17:['defaultsVerified','trackingVerified','controlsVerified','isolationVerified'],F16:['alignmentVerified','packageVerified','isolationVerified'],F14:['quickCreateVerified','renameVerified','scopeVerified','libraryVerified'],F15:['fieldsVerified','layoutVerified'],
        F13:['previewVerified','originalVerified','dedupVerified'],F12:['nativeAnalysisVerified','modesVerified','isolationVerified','snapshotVerified'],F10:['canvasVerified','agentVerified','nodeFirstVerified','strategiesVerified','stillCutVerified','mixedMediaVerified','inPlaceVerified','originalsPreserved'],F11:['backgroundVerified','recutVerified','replayVerified'],F9:['catalogVerified','coverVerified','sharedFilesIntact','controlsVerified'],F8:['dependenciesVerified','preserved'],I3:['guideReady'],L3:['retryVerified','reducedMotionVerified'],
        U1:['compareVerified','consentVerified'],U2:['backupVerified','rollbackVerified','dataIntact']};
      if(required[id]?.some(key=>row[key]!==true)||(['F8','F12','F13','F14','F15','F16','F17','F18'].includes(id)&&row.dispatchCount!==0))problems.push('缺少核验 '+id);
      if(id==='I1'){
        const prep=row.preparation;
        if(!['standard','parallel','fallback'].includes(prep?.mode)||!filled(row.preparationEvidence)||
           row.singleWriterVerified!==true)problems.push('缺少安装策略、依据或唯一构建者证据');
        if(prep?.mode==='parallel'){
          if(JSON.stringify(prep.tasks)!=='["done","done","done"]')problems.push('并行准备未结束');
          verifyPreparation(join(reportDir,'preparation'),report.target,prep.run,prep.source);
        }else if(prep?.tasks)problems.push('正常安装不得沿用并行任务');
        if(!filled(row.capabilityEvidence))problems.push('未核实能力');
        if(!['main-created','main-resumed','direct'].includes(row.installRoute)||!filled(row.handoffEvidence))
          problems.push('未核实私人旁聊安装路径或接单回执');
      }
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
    if(status==='通过'&&writingChecks.includes(id)&&
       (!filled(row.desktopEvidence)||!filled(row.mobileEvidence)||row.desktopEvidence.trim()===row.mobileEvidence.trim()||row.dispatchCount!==0))
      problems.push('缺少双端独立证据或存在媒体派发 '+id);
    if(status==='通过'&&id==='S4'&&![row.limitsVerified,row.rollbackVerified,row.recoveryVerified].every(v=>v===true))
      problems.push('未核实用量、拒绝后零写入或中断恢复 '+id);
    if(status==='通过'&&id.endsWith('/muse-gen.png')&&![row.modeVisible,row.durationVisible,row.confirmationVisible].every(v=>v===true))
      problems.push('未核实侧栏拍摄模式、成片秒数或确认卡 '+id);
    if(id==='T17'&&status==='通过'){
      const refs=agentCases.map(k=>row.agentEvidence?.[k]);
      if(refs.some(s=>typeof s!=='string'||!s.trim())||new Set(refs.map(s=>String(s).trim())).size!==refs.length)
        problems.push('缺少全局 Agent GA1–GA8 与会话 T01–T05 独立回执 '+id);
    }
    if (id === 'T17' && (row.dispatchCount > 0 || (status === '通过' &&
        (row.dispatchCount !== 0 || ![row.queueVerified, row.uploadVerified, row.snapshotVerified, row.applyVerified, row.checkVerified].every(v => v === true)))))
      problems.push('未核实侧栏对话排队、快照、上画布、核对或零派发 ' + id);
    if (id === 'T18' && status === '通过' && (!Number.isSafeInteger(row.confirmCount) || row.confirmCount < 1 || row.dispatchCount !== row.confirmCount ||
        ![row.rulesVerified, row.cancelVerified, row.repeatVerified, row.filmApplyVerified].every(v => v === true)))
      problems.push('未核实侧栏生成的规则、取消零派发、重复确认、成片上画布或派发次数 ' + id);
    if (status === '通过' && id === 'V4' && (row.layoutVerified !== true || row.fieldsVerified !== true || row.focusVerified !== true))
      problems.push('未核实三段布局、创作栏或单卡聚焦 ' + id);
    if (status === '通过' && id === 'T9' && (row.durationVerified !== true || row.mismatchVerified !== true))
      problems.push('未核实视频时长传递或偏差提示 ' + id);
    if (status === '通过' && id === 'T16' && (
      ![row.authorized,row.nativeTask,row.singleConfirmation,row.reviewVerified,row.mediaVerified,row.writebackVerified,
        row.originalVerified,row.joinVerified].every(v=>v===true) ||
      row.dispatchCount!==1 || row.segments!==1 ||
      !Number.isSafeInteger(row.sourceFrames) || row.sourceFrames<96 || row.sourceFrames>720 ||
      !Number.isSafeInteger(row.addedSeconds) || row.addedSeconds<4 || row.addedSeconds>30 ||
      row.targetFrames!==row.sourceFrames+24*row.addedSeconds || row.targetFrames!==row.actualFrames))
      problems.push('缺少续写授权、单次派发、原片、接缝、回写或帧数证据 T16');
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
    // Replay the same ordered ledger as the page, including events before the first conclusion.
    const live=snapshot(report,true);
    const installationCheck=report.checks.find(c=>c.id==='I1');
    const readback=installationCheck?.progressReadback;
    if(readback || installationCheck?.status==='通过' || conclusions.get('4')==='通过'){
      if(!filled(readback?.identityEvidence)||readback.unverifiedWrites!==0)
        problems.push('缺少同步和交付动作的身份验证及拒绝写入证据 I1');
      if(!(readback?.previous?.recordCount < readback?.recordCount))
        problems.push('缺少追加真实事件前后的两次进度回读 I1');
      for(const sample of [readback?.previous,readback]){
        const n=sample?.recordCount;
        if(!Number.isSafeInteger(n)||n<1||n>live.recordCount||sample.build!==report.build||sample.entryReady!==false){
          problems.push('缺少同构建放行前的进度回读 I1');
          continue;
        }
        const expected=snapshot({progress:report.progress.slice(0,n)});
        if(sample.current!==expected.current||!isDeepStrictEqual(sample.rows,expected.rows))
          problems.push('空间进度与同次账本不一致 I1');
      }
    }
    const lastStep=report.progress.at(-1)?.step;
    const expected = resume ? steps.slice(0,conclusions.size) : steps;
    if ([...conclusions.keys()].join() !== expected.join()) problems.push('阶段结论缺失或首次记录顺序错误');
    if (!resume && (lastStep !== '4' || report.progress.at(-1)?.item !== '阶段结论')) problems.push('返工后须重验第 4 轮');
    for (const [step, result] of conclusions) {
      if (result==='通过' && live.rows[steps.indexOf(step)].state!=='done') problems.push('阶段通过与实际检查不一致 '+step);
      if (result === '失败' || result === '进行中') problems.push('阶段未完成 ' + step);
      if (result === '未测' || result === '平台受限') pending.push('步骤 ' + step);
    }
  }
  if ((!resume || conclusions.size) && (!filled(report.target) || report.private !== true))
    problems.push('私有目标未核实');
  if (!resume && (!filled(report.build) || report.effective !== true))
    problems.push('目标、生效版本或私密性未核实');
  if (resume) {
    const next = steps.find(step => open.has(step) || !conclusions.has(step) ||
      ['失败','进行中'].includes(conclusions.get(step)));
    console.log('待核对步骤',next,'仅定位，不代表验收通过');
    for (const f of features.values()) if (f.step === next)
      console.log(f.id,f.name,receipts.get(f.id)?.blocked || f.checks.join(' '));
  }
  if (pending.length) console.log('待入库轮次、受限功能或未核实步骤', pending.join(', '));
  const untested=report.checks.some(r=>r.status==='未测'&&(!installation||!Object.hasOwn(productionChecks,r.id)));
  const code = problems.length || counts.失败 ? 1 : resume || untested || counts.平台受限 || pending.length ? 2 : 0;
  // Describe evidence already checked above. These lines never grant approval.
  const liveMissing=report.checks.filter(r=>Object.hasOwn(productionChecks,r.id)&&r.status==='未测').length;
  const matched=audit?.results.filter(r=>r.status==='一致').length;
  const front=ui?.verified===true&&ui?.received===true?'已核对':ui?.received===true?'仅签收':'未核验';
  const back=audit?'一致 '+matched+'/'+audit.results.length:'未核验';
  const proof=!audit?'未提交成套回执':audit.release.blocked?'缺正式版对照':'回执复算一致，来源待人工核实';
  if(code===1)console.log('报告未通过，以下分项仅供排查。');
  console.log('产品功能 · 申报通过 '+counts.通过+'/'+ids.length+'，生产检查未测 '+liveMissing);
  console.log('宿主实测 · 前端'+front+'，后台'+back+'，应用派发'+(audit?.applicationDispatchCount===0?' 0':'未知'));
  console.log('平台独立证明 · '+proof+'，平台派发未知。以上结果不授权交付。');
  const complete=installation?'安装记录齐全，生产未测，仍需人工核实证据':'记录齐全，仍需人工核实证据';
  console.log([complete, '未通过', counts.通过 ? '部分验证' : '尚无通过项'][code], counts);
  if (problems.length) console.error(problems.join('\n'));
  return code;
}

const arg = process.argv[2];
const template = { version, bootstrap:null, target: '', build: '', effective: false, private: false,
  frontend:{digest:sources().digest,received:false,verified:false,ownerPage:null,blocked:''},
  backend:{plan:null,report:null,blocked:''}, services, partialApproval:null, rounds, progress: [], features:featureRows, checks: ids.map(blank) };
if (arg === '--bundle') {
  console.log(docs.map((file, i) => '--- ' + file + ' ---\n\n' + parts[i]).join('\n\n'));
  console.log('\n--- MUSE-REPORT.json ---\n\n'+JSON.stringify(template,null,2));
  console.log('\n--- 逐行核对编号（共 ' + ids.length + ' 项）---\n' + ids.join('\n') + '\n--- 交接稿结束 ' + version + ' ---');
} else if (arg === '--template') {
  console.log(JSON.stringify(template, null, 2));
} else if (arg === '--private') {
  try {
    console.log(JSON.stringify(await verifyPrivate(process.argv[3]),null,2));
    console.error('私人安装回执一致。实际页面操作与平台证明另核，未授权交付。');
  } catch(error) {
    console.error('私人安装核对未通过',error.code==='ENOENT'?'缺少所需证据文件':error.message.split('\n')[0]);
    process.exitCode=1;
  }
} else if (arg === '--trial') {
  try {
    console.log(JSON.stringify(await verifyTrial(process.argv[3]),null,2));
    console.error('私有试用回执一致。实际关页与操作须另核，未授权交付。');
  } catch(error) {
    console.error('试用核对未通过',error.code==='ENOENT'?'缺少所需证据文件':error.message.split('\n')[0]);
    process.exitCode=1;
  }
} else if (arg === '--bootstrap') {
  try {
    const result=await verifyBootstrap(process.argv[3]);
    console.log(JSON.stringify(result,null,2));
    console.error('安装页记录一致，仅限 '+result.environment+'。平台来源、业务验收与交付仍须独立核实。');
  } catch(error) {
    console.error('安装页未通过',error.code==='ENOENT'?'缺少所需证据文件':error.message.split('\n')[0]);
    process.exitCode=1;
  }
} else if (arg === '--feature') {
  const f = features.get(process.argv[3]);
  if (f) console.log(JSON.stringify(f,null,2));
  else { console.error('未知功能编号'); process.exitCode = 1; }
} else if (arg === '--resume' || arg === '--installation' || (arg && !arg.startsWith('-'))) {
  const path=arg.startsWith('--')?process.argv[3]:arg;
  try { process.exitCode = await check(JSON.parse(readFileSync(path,'utf8')),dirname(path),arg==='--resume',arg==='--installation'); }
  catch (error) { console.error('报告无法核验', error.message); process.exitCode = 1; }
} else {
  console.error('用法 node tools/muse-check.mjs --bundle | --template | --bootstrap 证据目录 | --private 证据目录 | --trial 证据目录 | --feature MP-019 | --resume 报告.json | --installation 报告.json | 报告.json');
  process.exitCode = 1;
}
