import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const run = arg => spawnSync(process.execPath, ['tools/muse-check.mjs', arg], { cwd: root, encoding: 'utf8' });
const template = readFileSync(join(root, 'MUSE-REPORT.json'), 'utf8');

test('交接文档、编号、103 张图与离线报告逐项一致', () => {
  assert.equal(run('--template').stdout, template);
  const bundle = run('--bundle');
  assert.equal(bundle.status, 0, bundle.stderr);
  for (const name of ['MUSE.md','version.json','skills/musepot-editor/SKILL.md','IMPLEMENTATION-PRINCIPLES.md','UPGRADE.md','CHANGELOG.md', 'HANDOFF.md', 'PERFORMANCE.md', 'ACCEPTANCE.md', 'docs/data-model.md','visual-spec/VISUAL-SPEC.md','visual-spec/assets/musepot-logo-grid.json','visual-spec/assets/musepot-mascot-grid.json','visual-spec/assets/pixel-icons-grid.json'])
    assert.ok(bundle.stdout.includes(readFileSync(join(root, name), 'utf8').trim()));
  const production = readFileSync(join(root, 'docs/generation-api.md'), 'utf8').split('## 本机 Webhook 接口')[0].trim();
  assert.ok(bundle.stdout.includes(production));
  assert.match(bundle.stdout, /交互与后台对照/);
  assert.doesNotMatch(bundle.stdout, /## 本机 Webhook 接口/);
  const report = JSON.parse(template);
  assert.equal(report.checks.length, 186);
  const guide=readFileSync(join(root,'docs/simulation.md'),'utf8');
  for(const name of ['quick-create','project-export','project-home','project-canvases','shot-basic','shot-advanced','startup','upstream','library-empty','library-detail','library-scene','library-prop','library-reference','projects-grid','cover-upload','cover-replaced']){
    assert.ok(guide.includes('| '+name+' |'),name);
    for(const dir of ['mobile','desktop'])assert.ok(report.checks.some(r=>r.id===dir+'/'+name+'.png'));
  }
  for(const lang of ['en','zh']){
    const readme=readFileSync(join(root,lang==='zh'?'README.zh-CN.md':'README.md'),'utf8');
    for(const theme of ['dark','light']){
      const path='docs/covers/musepot-cover-'+lang+'-'+theme+'.png';
      assert.ok(readme.includes(path));
      const png=readFileSync(join(root,path));
      assert.ok(png.length<1000000);
      assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[2560,1280]);
    }
  }
  assert.ok(report.checks.some(row => row.id === 'T15'));
  assert.ok(report.checks.some(row => row.id === 'T17'));
  assert.ok(report.checks.some(row => row.id === 'T18'));
  assert.equal(report.checks.filter(row => row.id.endsWith('.png')).length, 103);
  assert.ok(report.checks.every(row => row.status === '未测'));
  assert.ok(bundle.stdout.includes(report.checks.map(row => row.id).join('\n')));
  assert.ok(bundle.stdout.endsWith('--- 交接稿结束 ' + report.version + ' ---\n'));
});

test('验收工具拒绝缺项、虚假通过和指标超限，受限与未测单列', t => {
  const dir = mkdtempSync(join(tmpdir(), 'musepot-report-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'synthetic.json');
  const fixture = { ...JSON.parse(template), target: 'fixture', build: 'fixture', private: true, effective: true };
  for (const r of fixture.rounds) Object.assign(r, { build: 'fixture', records: '0 → 0', evidence: 'round/' + r.round, next: 'fixture', repoSync: '按原规格' });
  fixture.progress = ['0', '1', '2', '3.1', '3.2', '3.3', '4'].map((step, i) => ({ at: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(),
    step, item: 'step/' + step, result: '通过', evidence: 'progress/' + step, counts: '0 → 0', next: '继续' }));
  for (const row of fixture.checks) {
    Object.assign(row, { status: '通过', environment: '真机测试占位', observed: row.id, evidence: 'fixture/' + row.id });
    if (row.id.startsWith('LV')) Object.assign(row, { skillVersion: '1.12.0', dispatchCount: 0 });
    if (['LV7', 'LV8', 'LV9', 'LV10', 'LV11', 'LV12', 'LV13', 'LV14', 'LV15', 'LV16', 'LV17', 'LV18', 'LV19', 'LV20'].includes(row.id))
      Object.assign(row, { blockedEvidence: row.id + '/rejected', controlEvidence: row.id + '/accepted' });
    if ('authorized' in row) Object.assign(row, { authorized: true, dispatchCount: 1, mediaVerified: true, nativeTask: true });
    if (row.id === 'T16') Object.assign(row, { singleConfirmation:true,reviewVerified:true,writebackVerified:true,segments:3,targetFrames:480,actualFrames:480 });
    if (row.id === 'F7') Object.assign(row, { storyboard:true, canvas:true, quick:true, modesVerified:true, dispatchCount:0 });
    if (row.id === 'V4') Object.assign(row, { layoutVerified: true, fieldsVerified: true, focusVerified: true });
    if (row.id === 'T9') Object.assign(row, { durationVerified: true, mismatchVerified: true });
    if (row.id === 'T10-video') Object.assign(row, { durationMode: '委托', requestedSeconds: 8, sentSeconds: 8, actualSeconds: 8 });
    if (row.id === 'T12') Object.assign(row, { desktopShareOpened: false, desktopSaved: true, macSaved: true, macFilesPerSave: 1, phoneSaved: true });
    if (row.id === 'T13') Object.assign(row, { editVerified: true, typesVerified: true });
    if (row.id === 'T14') Object.assign(row, { cancelVerified: true, extendVerified: true, undoVerified: true, fixedPortsVerified: true, upstreamVerified: true, agentDirectionVerified: true });
    if (row.id === 'T15') Object.assign(row, { workspaceName: 'MusePot', productCopyVerified: true });
    if (row.id === 'S4') Object.assign(row,{limitsVerified:true,rollbackVerified:true,recoveryVerified:true});
    if (row.id.endsWith('/muse-gen.png')) Object.assign(row,{modeVisible:true,durationVisible:true,confirmationVisible:true});
    if (row.id === 'T17') Object.assign(row, { dispatchCount: 0, queueVerified: true, snapshotVerified: true, applyVerified: true, checkVerified: true });
    if (row.id === 'T18') Object.assign(row, { confirmCount: 2, dispatchCount: 2, rulesVerified: true, cancelVerified: true, repeatVerified: true, filmApplyVerified: true });
    if ('phoneVerified' in row) row.phoneVerified = true;
    if (row.samplesMs) row.samplesMs = Array(20).fill(row.id === 'P1' ? 50 : 100);
    if(row.id==='F10')Object.assign(row,{canvasVerified:true,agentVerified:true,nodeFirstVerified:true,inPlaceVerified:true,originalsPreserved:true,generations:0});
    if(row.id==='F14')Object.assign(row,{quickCreateVerified:true,renameVerified:true,scopeVerified:true,libraryVerified:true,dispatchCount:0});
    if(row.id==='F16')Object.assign(row,{alignmentVerified:true,packageVerified:true,isolationVerified:true,dispatchCount:0});
    if(row.id==='F15')Object.assign(row,{fieldsVerified:true,layoutVerified:true,dispatchCount:0});
    if(row.id==='F13')Object.assign(row,{previewVerified:true,originalVerified:true,dedupVerified:true,dispatchCount:0});
    if(row.id==='F12')Object.assign(row,{nativeAnalysisVerified:true,modesVerified:true,isolationVerified:true,snapshotVerified:true,dispatchCount:0});
    if(row.id==='F11')Object.assign(row,{backgroundVerified:true,recutVerified:true,replayVerified:true,revisionEvidence:'A → B'});
    if(row.id==='F9')Object.assign(row,{catalogVerified:true,coverVerified:true,sharedFilesIntact:true,controlsVerified:true});
    if(row.id==='F8')Object.assign(row,{dependenciesVerified:true,preserved:true,dispatchCount:0});
    if(row.id==='I1')row.capabilityEvidence='tool reply';
    if(row.id==='I2')Object.assign(row,{revision:fixture.version,schema:2,skillVersion:'1.12.0'});
    if(row.id==='I3')row.guideReady=true;
    if(row.id==='I4'||row.id==='I5')row.choice='disabled';
    if(row.id==='L1'||row.id==='L2')Object.assign(row,{hostMs:300,studioMs:50,interactiveMs:350,warmReady:true});
    if(row.id==='L3')Object.assign(row,{retryVerified:true,reducedMotionVerified:true});
    if(row.id==='U1')Object.assign(row,{compareVerified:true,consentVerified:true});
    if(row.id==='U2')Object.assign(row,{backupVerified:true,rollbackVerified:true,dataIntact:true});
    if(row.id==='P7')Object.assign(row,{nodeCount:50,originalRequests:0,moveWrites:0});
    if(row.id==='P8')Object.assign(row,{nodeCount:100,minFps:48,longestPauseMs:67,mitigation:'reduce fx',dataIntact:true});
    if (row.id === 'P3'||row.id==='P7') Object.assign(row, { panFps: [58, 60, 59], pinchFps: [59, 58, 57], dragFps: [60, 59, 59], shortestRunSec: 5, longestPauseMs: 100 });
    if (row.id === 'P6') Object.assign(row, { fileBytes: 8135209, coldReadyMs: 18000, coldRequests: 64, warmRequests: 0 });
  }
  function verify(expected, mutate = () => {}) {
    const data = structuredClone(fixture);
    mutate(data, id => data.checks.find(row => row.id === id));
    writeFileSync(file, JSON.stringify(data));
    const result = run(file);
    assert.equal(result.status, expected, result.stdout + result.stderr);
  }
  verify(0);
  const reminder={choice:'scheduled',consent:true,receipt:'receipt-1',nextAt:'2026-12-18T10:00:00+01:00',once:true,cancellable:true};
  verify(0,(_,row)=>Object.assign(row('I5'),reminder));
  verify(1,(_,row)=>Object.assign(row('I4'),reminder,{consent:false}));
  verify(1,(_,row)=>Object.assign(row('I5'),reminder,{once:false}));
  for(const [id,key,value] of [['L1','interactiveMs',0],['I2','revision','1.0.0'],['F8','dispatchCount',1],
    ['F14','quickCreateVerified',false],['F14','renameVerified',false],['F14','scopeVerified',false],['F14','libraryVerified',false],['F14','dispatchCount',1],
    ['F16','alignmentVerified',false],['F16','packageVerified',false],['F16','isolationVerified',false],['F16','dispatchCount',1],
    ['F15','fieldsVerified',false],['F15','layoutVerified',false],['F15','dispatchCount',1],
    ['F13','previewVerified',false],['F13','originalVerified',false],['F13','dedupVerified',false],['F13','dispatchCount',1],
    ['F12','nativeAnalysisVerified',false],['F12','modesVerified',false],['F12','isolationVerified',false],['F12','snapshotVerified',false],['F12','dispatchCount',1],
    ['F10','nodeFirstVerified',false],['F10','inPlaceVerified',false],['F10','generations',1],['F10','agentVerified',false],['F11','recutVerified',false],['F11','revisionEvidence',''],
    ['F9','catalogVerified',false],['F9','coverVerified',false],['F9','sharedFilesIntact',false],['F9','controlsVerified',false],
    ['P7','nodeCount',49],['P7','originalRequests',1],['P8','phoneVerified',false],['U2','rollbackVerified',false]])
    verify(1,(_,row)=>{row(id)[key]=value;});
  for (const field of ['authorized','nativeTask','singleConfirmation','reviewVerified','mediaVerified','writebackVerified','segments','targetFrames','actualFrames'])
    verify(1, (_, row) => { delete row('T16')[field]; });
  verify(1, (_, row) => { row('T16').actualFrames=479; });
  for (const field of ['storyboard','canvas','quick','modesVerified','dispatchCount'])
    verify(1, (_, row) => { delete row('F7')[field]; });
  for (const field of ['dispatchCount','queueVerified','snapshotVerified','applyVerified','checkVerified'])
    verify(1, (_, row) => { delete row('T17')[field]; });
  verify(1, (_, row) => { row('T17').dispatchCount = 1; });
  for (const field of ['limitsVerified','rollbackVerified','recoveryVerified'])
    verify(1, (_, row) => { delete row('S4')[field]; });
  for (const field of ['modeVisible','durationVisible','confirmationVisible'])
    verify(1, (_, row) => { delete row('mobile/muse-gen.png')[field]; });
  for (const field of ['confirmCount','dispatchCount','rulesVerified','cancelVerified','repeatVerified','filmApplyVerified'])
    verify(1, (_, row) => { delete row('T18')[field]; });
  verify(1, (_, row) => { row('T18').dispatchCount = 3; });
  for (const id of ['LV7', 'LV8', 'LV9', 'LV10', 'LV11', 'LV12', 'LV13', 'LV14', 'LV15', 'LV16', 'LV17', 'LV18', 'LV19', 'LV20']) {
    verify(1, (_, row) => { delete row(id).blockedEvidence; });
    verify(1, (_, row) => { row(id).controlEvidence = ' '; });
    verify(1, (_, row) => { row(id).controlEvidence = row(id).blockedEvidence; });
  }
  verify(1, (_, row) => { row('LV1').skillVersion = 'old'; });
  verify(1, (_, row) => { row('LV3').dispatchCount = 1; });
  verify(1, r => { delete r.progress; });
  verify(1, r => { r.progress = r.progress.filter(e => e.step !== '3.2'); });
  verify(1, r => { r.progress[2].at = '2025-01-01T00:00:00Z'; });
  verify(1, r => { r.progress[1].step = '3.4'; });
  verify(1, r => { r.progress[0].evidence = ''; });
  verify(1, r => r.progress.push({ at: '2027-01-01T00:00:00Z', step: '4', item: 'T1', result: '大致通过', evidence: 'x' }));
  verify(1, r => { r.rounds.splice(1, 1); });
  verify(1, r => r.rounds.reverse());
  verify(1, r => { r.rounds[4].build = 'older'; });
  verify(1, r => { delete r.rounds[1].repoSync; });
  verify(1, r => { r.rounds[1].changes = '功能有删减'; });
  verify(1, r => { r.rounds[1].commit = 'abc1234'; });
  verify(1, r => { r.rounds[1].repoSync = '待入库'; });
  verify(2, r => Object.assign(r.rounds[1], { repoSync: '待入库', changes: '连线交互 T14' }));
  verify(1, r => Object.assign(r.rounds[1], { repoSync: '已入库', changes: '连线交互 T14' }));
  verify(0, r => Object.assign(r.rounds[1], { repoSync: '已入库', changes: '连线交互 T14', commit: 'abc1234' }));
  verify(1, r => r.checks.pop());
  verify(1, r => r.checks.push(r.checks[0]));
  verify(1, r => { r.private = false; });
  verify(1, r => { r.effective = false; });
  verify(1, (_, row) => { row('mobile/home.png').evidence = ''; });
  verify(1, (_, row) => { row('T10-video').authorized = false; });
  verify(1, (_, row) => { row('T9').durationVerified = false; });
  verify(1, (_, row) => { row('T9').mismatchVerified = false; });
  verify(1, (_, row) => { row('T10-video').sentSeconds = null; });
  verify(1, (_, row) => { row('T10-video').sentSeconds = 10; });
  verify(1, (_, row) => { row('T10-video').actualSeconds = 10; });
  verify(1, (_, row) => { row('T10-video').actualSeconds = null; });
  verify(0, (_, row) => Object.assign(row('T10-video'), { durationMode: '未指定', requestedSeconds: null, sentSeconds: null }));
  verify(0, (_, row) => Object.assign(row('T10-video'), { durationMode: '参数', actualSeconds: 8.04 }));
  verify(1, (_, row) => { row('T12').desktopShareOpened = true; });
  verify(1, (_, row) => { row('T12').desktopSaved = false; });
  verify(1, (_, row) => { row('T12').macSaved = false; });
  verify(1, (_, row) => { row('T12').macFilesPerSave = 2; });
  for (const field of ['layoutVerified', 'fieldsVerified', 'focusVerified'])
    verify(1, (_, row) => { row('V4')[field] = false; });
  verify(1, (_, row) => { row('T13').editVerified = false; });
  verify(1, (_, row) => { row('T13').typesVerified = false; });
  verify(1, (_, row) => { row('T14').cancelVerified = false; });
  verify(1, (_, row) => { row('T14').extendVerified = false; });
  verify(1, (_, row) => { row('T14').undoVerified = false; });
  for (const field of ['fixedPortsVerified','upstreamVerified','agentDirectionVerified'])
    verify(1, (_, row) => { delete row('T14')[field]; });
  verify(1, (_, row) => { row('T15').workspaceName = 'MusePot · 预览版'; });
  verify(1, (_, row) => { row('T15').productCopyVerified = false; });
  verify(1, (_, row) => { row('T12').phoneSaved = false; });
  verify(1, (_, row) => { row('P1').samplesMs.fill(51, 0, 2); });
  verify(1, (_, row) => { row('P2').samplesMs.pop(); });
  verify(1, (_, row) => { row('P3').panFps = [40, 60, 41]; });
  verify(0, (_, row) => { row('P3').panFps = [56, 57, 59, 60]; row('V3').environment = '真机（非模拟）'; });
  verify(1, (_, row) => { row('P3').shortestRunSec = 4; });
  verify(1, (_, row) => { row('P6').phoneVerified = false; });
  verify(1, (_, row) => { row('P6').coldReadyMs = null; });
  verify(1, (_, row) => { row('P6').coldRequests = 0; });
  verify(1, (_, row) => { row('P6').warmRequests = 1; });
  verify(1, (_, row) => { row('V3').phoneVerified = false; });
  verify(1, (_, row) => { row('T10-image').nativeTask = false; });
  for (const status of ['失败', '未测', '平台受限'])
    verify(status === '失败' ? 1 : 2, (_, row) => Object.assign(row('T10-image'), { status, followUp: '测试分支' }));
});
