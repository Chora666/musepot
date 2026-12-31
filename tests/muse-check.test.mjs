import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import {sources,checkpoints,stage} from '../tools/space-source.mjs';
import { backendFixture } from './backend-fixture.mjs';
import {createHash} from 'node:crypto';
import {ownerLedger,confirmedSnapshot} from '../prototype/install/sync.mjs';
import {buildHost,measure,verifyBootstrap,verifyTrial,verifyPrivate,verifyCompiled} from '../tools/space-host.mjs';
import {snapshot} from '../prototype/install/progress.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const run = (...args) => spawnSync(process.execPath, ['tools/muse-check.mjs', ...args], { cwd: root, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
const template = readFileSync(join(root, 'MUSE-REPORT.json'), 'utf8');

test('交接文档、编号、153 张图与离线报告逐项一致', () => {
  assert.equal(run('--template').stdout, template);
  assert.equal(JSON.parse(template).frontend.ownerPage,null);
  assert.match(readFileSync(join(root,'docs/space-install.md'),'utf8'),/frontend\.ownerPage.*initialBuild.*reopenedBuild/);
  const bundle = run('--bundle');
  assert.equal(bundle.status, 0, bundle.stderr);
  for(const {path} of sources().server)
    assert.ok(bundle.stdout.includes(readFileSync(join(root,'prototype/install',path),'utf8').trim()));
  for (const name of ['MUSE.md','tools/install-plan.mjs','prototype/templates/content/documentary.json','prototype/shared/agentDirection.ts','prototype/shared/creationTemplates.ts','prototype/server/ai.ts','docs/agent/direction.md','version.json','skills/musepot-editor/SKILL.md','skills/musepot-editor/strategies/trailer.md','IMPLEMENTATION-PRINCIPLES.md','UPGRADE.md','CHANGELOG.md', 'HANDOFF.md', 'PERFORMANCE.md', 'ACCEPTANCE.md', 'docs/data-model.md','visual-spec/VISUAL-SPEC.md','visual-spec/assets/musepot-logo-grid.json','visual-spec/assets/musepot-mascot-grid.json','visual-spec/assets/pixel-icons-grid.json'])
    assert.ok(bundle.stdout.includes(readFileSync(join(root, name), 'utf8').trim()));
  const production = readFileSync(join(root, 'docs/generation-api.md'), 'utf8').split('## 本机 Webhook 接口')[0].trim();
  assert.ok(bundle.stdout.includes(production));
  assert.match(bundle.stdout, /交互与后台对照/);
  assert.doesNotMatch(bundle.stdout, /## 本机 Webhook 接口/);
  const report = JSON.parse(template);
  assert.equal(report.checks.length, 247);
  assert.match(bundle.stdout,/stage-received/);
  assert.match(bundle.stdout,/capture-after-build/);
  assert.match(bundle.stdout,/nativeBindings/);
  assert.ok(bundle.stdout.includes(readFileSync(join(root,'docs/feature-map.md'),'utf8').trim()));
  assert.ok(bundle.stdout.includes(template.trim()));
  const guide=readFileSync(join(root,'docs/simulation.md'),'utf8');
  for(const name of ['quick-create','project-export','project-import','project-import-error','project-home','project-canvases','shot-basic','shot-advanced','startup','upstream','library-empty','library-detail','library-scene','library-prop','library-reference','projects-grid','cover-upload','cover-replaced']){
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
  assert.equal(report.checks.filter(row => row.id.endsWith('.png')).length, 153);
  assert.ok(report.checks.every(row => row.status === '未测'));
  assert.ok(bundle.stdout.includes(report.checks.map(row => row.id).join('\n')));
  assert.ok(bundle.stdout.endsWith('--- 交接稿结束 ' + report.version + ' ---\n'));
});

test('安装提示词在取件前说明执行风险，构建器与安装者遵守同一暂停条件', () => {
  const read = path => readFileSync(join(root,path),'utf8');
  const prompt = read('docs/zero-history.txt');
  const before = prompt.split('如随本次请求附有完整 ZIP')[0];
  for (const rule of ['构建器','执行风险','立即暂停','明确同意且平台允许','不重复构建','不预先确认风险'])
    assert.ok(before.includes(rule),rule);
  assert.match(read('docs/space-install.md'),/^## 执行风险确认$/m);
  for (const path of ['MUSE.md','HANDOFF.md','README.zh-CN.md','README.md'])
    assert.ok(read(path).includes('docs/space-install.md#执行风险确认'),path);
});

test('功能编号对应实现、异常、双端图和验收，空白副本从第 0 步开始', () => {
  const report = JSON.parse(template);
  const byId = new Map(report.features.map(f => [f.id,f]));
  const wiring=readFileSync(join(root,'docs/generation-api.md'),'utf8').split('### 宿主能力')[0];
  const prompt=readFileSync(join(root,'docs/zero-history.txt'),'utf8');
  assert.match(prompt,/node tools\/space-host\.mjs verify hatch/);
  assert.match(prompt,/不得将验收入口装入正式工作台/);
  assert.ok(prompt.includes('固定标签 v'+report.version));
  assert.match(prompt,/直接使用附件，不克隆仓库/);
  for(const {path} of sources().server)assert.ok(prompt.includes(path),path);
  assert.match(prompt,/必须|安装要接通/);
  assert.match(prompt,/真实调用前截停/);
  const builder=prompt.split('请把下面三段原样交给唯一构建器')[1].split('\n\n').slice(0,3).join('\n');
  const contract=readFileSync(join(root,'docs/space-install.md'),'utf8').split('## 接线证据')[1].split('\n## ')[0];
  for(const key of ['校准','固定零','专用连接','撤权','客户端','同构建','阻塞']){
    assert.ok(builder.includes(key),key);
    assert.ok(contract.includes(key),key);
  }
  assert.match(prompt,/--installation MUSE-REPORT.json/);
  for(const key of ['403','answer','chat','taskId','request_id','probe']){
    assert.ok(prompt.includes(key),key);
    assert.ok(wiring.includes(key),key);
  }
  assert.equal(Object.keys(report.services).length,13);
  for(const [id,service] of Object.entries(report.services)){
    assert.ok(wiring.includes('`'+id+'`'),id);
    assert.ok(byId.has(service.feature),id);
    assert.equal(service.status,'待核对');
    assert.equal(service.production,'未测');
    assert.equal(service.dispatchCount,null);
    assert.equal(service.probe,null);
  }
  assert.equal(byId.size,98);
  assert.ok(byId.get('MP-098').checks.includes('T17'));
  assert.ok(byId.get('MP-095').checks.includes('L2'));
  assert.deepEqual(JSON.parse(run('--feature','MP-091').stdout).backendCases,['B10']);
  assert.deepEqual(JSON.parse(run('--feature','MP-092').stdout).backendCases,['B10']);
  assert.ok(byId.get('MP-092').checks.includes('en/mobile/edit-templates.png'));
  assert.ok(byId.get('MP-091').checks.includes('en/mobile/still-cut.png'));
  assert.equal(byId.size,report.features.length);
  assert.deepEqual(new Set(report.features.flatMap(f => f.checks)),new Set(report.checks.map(r => r.id)));
  const link = JSON.parse(run('--feature','MP-019').stdout);
  assert.ok(link.paths.includes('prototype/src/pages/canvasGeometry.ts'));
  assert.ok(link.paths.includes('prototype/server/inputs.ts#connectInput'));
  assert.deepEqual(link.backendCases,['B05']);
  assert.match(link.failure,/同侧/);
  assert.deepEqual(link.checks,['T14','F4','desktop/connections.png','mobile/connections.png']);
  assert.deepEqual(byId.get('MP-090').checks,['F1','T15','desktop/about.png','mobile/about.png','en/desktop/about.png','en/mobile/about.png']);
  assert.deepEqual(byId.get('MP-088').checks,['T17','desktop/agent-history.png','mobile/agent-history.png','en/desktop/agent-history.png','en/mobile/agent-history.png']);
  assert.deepEqual(byId.get('MP-085').checks,['T17','F27','desktop/workspace-agent.png','mobile/workspace-agent.png','en/desktop/workspace-agent.png','en/mobile/workspace-agent.png']);
  assert.deepEqual([...byId.keys()].sort(),Array.from({length:98},(_,i)=>'MP-'+String(i+1).padStart(3,'0')));
  assert.deepEqual(JSON.parse(run('--feature','MP-083').stdout).backendCases,['B12']);
  assert.deepEqual(byId.get('MP-006').checks,['L1','L2','L3','desktop/startup.png','mobile/startup.png','en/desktop/startup.png','en/mobile/startup.png']);
  assert.deepEqual(byId.get('MP-084').checks,['I1','L1','desktop/install.png','mobile/install.png','en/desktop/install.png','en/mobile/install.png']);
  assert.deepEqual(JSON.parse(run('--feature','MP-089').stdout).backendCases,['B01','B07']);
  assert.deepEqual(byId.get('MP-089').checks,byId.get('MP-084').checks);
  for(const id of ['MP-086','MP-087'])assert.ok(byId.get(id).checks.includes('F26'));
  assert.ok(byId.get('MP-082').checks.includes('F18'));
  assert.ok(byId.get('MP-081').checks.includes('F17'));
  assert.ok(byId.get('MP-045').checks.includes('F16'));
  assert.ok(byId.get('MP-068').checks.includes('F11'));
  assert.equal(run('--feature','MP-000').status,1);
  const initial = run('--resume','MUSE-REPORT.json');
  assert.equal(initial.status,2,initial.stderr);
  assert.match(initial.stdout,/待核对步骤 0 /);
  assert.match(initial.stdout,/产品功能.*申报通过 0\/247/);
  assert.match(initial.stdout,/宿主实测.*前端未核验.*后台未核验/);
  assert.match(initial.stdout,/平台独立证明.*未提交成套回执.*平台派发未知/);
  assert.equal(initial.stderr,'');
});

test('验收工具拒绝缺项、虚假通过和指标超限，受限与未测单列', t => {
  const dir = mkdtempSync(join(tmpdir(), 'musepot-report-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const file = join(dir, 'synthetic.json');
  const fixture = { ...JSON.parse(template), target: 'fixture', build: 'fixture', private: true, effective: true };
  const {p,collect}=backendFixture(dir);
  fixture.backend={plan:p,report:collect()};
  const source=sources();
  const proof=join(dir,'frontend-receipt.json');
  const frontend={target:fixture.target,build:fixture.build,entry:source.entry,revision:fixture.version,digest:source.digest,
    received:source.files,built:source.files,serverReceived:source.server,serverBuilt:source.server,
    evidence:Object.fromEntries(['transfer','mount','actions',...checkpoints].map(k=>[k,'fixture/'+k]))};
  writeFileSync(proof,JSON.stringify(frontend));
  fixture.frontend.received=true;
  fixture.frontend.verified=true;
  for(const [id,row] of Object.entries(fixture.services))Object.assign(row,{
    status:'已接通',build:fixture.build,handler:'route/'+id,binding:'sdk.'+id,evidence:'trace/'+id,
    probe:{target:'isolated',build:fixture.build,branch:id,mode:'direct',completion:'inline',
      validInput:true,stopAt:'beforeCall',argsEvidence:'args/'+id,stopEvidence:'stop/'+id},
    beforeDispatch:true,dispatchCount:0,production:'通过',approval:'approval/'+id,liveEvidence:'live/'+id
  });
  fixture.services.answer.probe.readOnly=true;
  Object.assign(fixture.services.chat.probe,{mode:'delegate',completion:'callback',scopeEvidence:'scope/chat',
    callback:{rejected:['caller','taskId','request_id','scope','revision'],rejectedWrites:0,writes:1,evidence:'callback/chat'}});
  fixture.features.forEach((row,i)=>Object.assign(row,{implementation:'fixture/route-'+i,readback:'result/run-'+i}));
  for (const r of fixture.rounds) Object.assign(r, { build: 'fixture', records: '0 → 0', evidence: 'round/' + r.round, next: 'fixture', repoSync: '按原规格' });
  fixture.progress = ['0', '1.1', '1.2', '1.3', '2', '3.1', '3.2', '3.3', '3.4', '4'].map((step, i) => ({ at: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(),
    step, item: '阶段结论', result: '通过', evidence: 'progress/' + step, counts: '0 → 0', next: '继续' }));
  for (const row of fixture.checks) {
    Object.assign(row, { status: '通过', environment: '真机测试占位', observed: row.id, evidence: 'fixture/' + row.id });
    if (row.id.startsWith('LV')) Object.assign(row, { skillVersion: '1.12.0', dispatchCount: 0 });
    if (['LV7', 'LV8', 'LV9', 'LV10', 'LV11', 'LV12', 'LV13', 'LV14', 'LV15', 'LV16', 'LV17', 'LV18', 'LV19', 'LV20'].includes(row.id))
      Object.assign(row, { blockedEvidence: row.id + '/rejected', controlEvidence: row.id + '/accepted' });
    if ('authorized' in row) Object.assign(row, { authorized: true, dispatchCount: 1, mediaVerified: true, nativeTask: true });
    if (row.id === 'T16') Object.assign(row, { singleConfirmation:true,reviewVerified:true,writebackVerified:true,originalVerified:true,joinVerified:true,segments:1,sourceFrames:720,addedSeconds:10,targetFrames:960,actualFrames:960 });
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
    if ('desktopEvidence' in row) Object.assign(row,{desktopEvidence:'desktop/'+row.id,mobileEvidence:'mobile/'+row.id,dispatchCount:0});
    if (row.id === 'T17') Object.assign(row, { agentEvidence:Object.fromEntries(Array.from({length:13},(_,i)=>[i<8?'GA'+(i+1):'T0'+(i-7),'agent/run/'+i])), dispatchCount: 0, queueVerified: true, uploadVerified: true, snapshotVerified: true, applyVerified: true, checkVerified: true });
    if (row.id === 'T18') Object.assign(row, { confirmCount: 2, dispatchCount: 2, rulesVerified: true, cancelVerified: true, repeatVerified: true, filmApplyVerified: true });
    if ('phoneVerified' in row) row.phoneVerified = true;
    if (row.samplesMs) row.samplesMs = Array(20).fill(row.id === 'P1' ? 50 : 100);
    if(row.id==='F10')Object.assign(row,{canvasVerified:true,agentVerified:true,nodeFirstVerified:true,strategiesVerified:true,stillCutVerified:true,mixedMediaVerified:true,inPlaceVerified:true,originalsPreserved:true,generations:0});
    if(row.id==='F14')Object.assign(row,{quickCreateVerified:true,renameVerified:true,scopeVerified:true,libraryVerified:true,dispatchCount:0});
    if(row.id==='F18')Object.assign(row,{formatVerified:true,reportVerified:true,restoreVerified:true,isolationVerified:true,dispatchCount:0});
    if(row.id==='F17')Object.assign(row,{defaultsVerified:true,trackingVerified:true,controlsVerified:true,isolationVerified:true,dispatchCount:0});
    if(row.id==='F16')Object.assign(row,{alignmentVerified:true,packageVerified:true,isolationVerified:true,dispatchCount:0});
    if(row.id==='F15')Object.assign(row,{fieldsVerified:true,layoutVerified:true,dispatchCount:0});
    if(row.id==='F13')Object.assign(row,{previewVerified:true,originalVerified:true,dedupVerified:true,dispatchCount:0});
    if(row.id==='F12')Object.assign(row,{nativeAnalysisVerified:true,modesVerified:true,isolationVerified:true,snapshotVerified:true,dispatchCount:0});
    if(row.id==='F11')Object.assign(row,{backgroundVerified:true,recutVerified:true,replayVerified:true,revisionEvidence:'A → B'});
    if(row.id==='F9')Object.assign(row,{catalogVerified:true,coverVerified:true,sharedFilesIntact:true,controlsVerified:true});
    if(row.id==='F8')Object.assign(row,{dependenciesVerified:true,preserved:true,dispatchCount:0});
    if(row.id==='I1')Object.assign(row,{preparation:{mode:'standard'},preparationEvidence:'no workers',singleWriterVerified:true,capabilityEvidence:'tool reply',installRoute:'main-created',handoffEvidence:'one private chat acknowledged'});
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
  fixture.checks.find(c=>c.id==='I1').progressReadback={
    previous:{build:fixture.build,entryReady:false,...snapshot({progress:fixture.progress.slice(0,3)})},
    identityEvidence:'isolated/installer-and-delivery',unverifiedWrites:0,
    build:fixture.build,entryReady:false,...snapshot({progress:fixture.progress.slice(0,4)})
  };
  function verify(expected, mutate = () => {}) {
    const data = structuredClone(fixture);
    mutate(data, id => data.checks.find(row => row.id === id));
    writeFileSync(file, JSON.stringify(data));
    const result = run(file);
    assert.equal(result.status, expected, result.stdout + result.stderr);
  }
  verify(0);
  for(const key of ['answer','summarize']){
    verify(1,r=>{r.services[key].probe.completion='lookup';});
    verify(1,r=>{Object.assign(r.services[key].probe,{mode:'delegate',scopeEvidence:'delegate/'+key});});
  }
  verify(1,r=>{r.services.answer.probe.validInput=false;});
  verify(1,r=>{r.services.answer.probe.stopAt='validation';});
  verify(0,r=>{r.services.image.probe.stopAt='beforeCharge';});
  verify(1,r=>{r.services.image.probe.stopAt='disabled';});
  verify(1,(_,row)=>{row('I1').progressReadback.previous=null;});
  verify(1,(_,row)=>{row('I1').progressReadback.previous.rows[0].at++;});
  verify(1,(_,row)=>{row('I1').progressReadback.previous.recordCount=4;});
  verify(1,(_,row)=>{row('I1').progressReadback.identityEvidence='';});
  verify(1,(_,row)=>{row('I1').progressReadback.unverifiedWrites=1;});
  verify(1,(_,row)=>{row('I1').progressReadback=null;});
  verify(1,(_,row)=>{row('I1').progressReadback.rows[4].state='done';});
  verify(1,(_,row)=>{row('I1').progressReadback.rows[2].at+=60000;});
  verify(1,(_,row)=>{row('I1').progressReadback.build='other';});
  verify(1,r=>r.progress.unshift({...r.progress[0],step:'4',item:'提前构建',result:'进行中'}));
  const install=structuredClone(fixture);
  for(const service of Object.values(install.services))
    Object.assign(service,{production:'未测',approval:'',liveEvidence:''});
  const realChecks=['T10-image','T10-video','T16','T17','T18','F10','F11','F12'];
  install.checks=JSON.parse(template).checks.map((blank,i)=>realChecks.includes(blank.id)
    ? {...blank,environment:'隔离副本',observed:'调用前截停 '+blank.id,evidence:'dry/'+blank.id,followUp:'未获真实试用授权'} : install.checks[i]);
  writeFileSync(file,JSON.stringify(install));
  assert.equal(run(file).status,2);
  const setup=run('--installation',file);
  assert.equal(setup.status,0,setup.stderr);
  assert.match(setup.stdout,/生产未测/);
  assert.match(setup.stdout,/产品功能.*申报通过 239\/247.*生产检查未测 8/);
  assert.match(setup.stdout,/宿主实测.*前端已核对.*后台一致 16\/16.*应用派发 0/);
  assert.match(setup.stdout,/平台独立证明.*回执复算一致.*来源待人工核实.*平台派发未知/);
  const missing=structuredClone(install);
  missing.backend={plan:null,report:null,blocked:'未取得平台原件'};
  writeFileSync(file,JSON.stringify(missing));
  const noBackend=run('--installation',file);
  assert.equal(noBackend.status,2,noBackend.stderr);
  assert.match(noBackend.stdout,/产品功能.*申报通过 239\/247/);
  assert.match(noBackend.stdout,/宿主实测.*后台未核验.*应用派发未知/);
  assert.match(noBackend.stdout,/平台独立证明.*未提交成套回执/);
  for(const [change,code] of [
    [r=>{r.services.write.production='通过';},1],
    [r=>{r.checks.find(c=>c.id==='F10').evidence='';},2],
    [r=>{r.checks.find(c=>c.id==='T17').observed='';},2],
    [r=>{r.checks.find(c=>c.id==='T16').environment='';},2],
    [r=>{r.checks.find(c=>c.id==='T18').followUp='待验证';},1],
    [r=>{r.checks.find(c=>c.id==='T10-image').dispatchCount=1;},1],
    [r=>{r.checks.find(c=>c.id==='T1').status='未测';r.checks.find(c=>c.id==='T1').followUp='无证据';},2],
    [r=>{r.services.editing.binding='501';},1],
    [r=>{r.services.image.probe=null;r.services.image.evidence='入口 403，派发 0';},1],
    [r=>{r.services.image.binding='入口 403';},1],
    [r=>{r.services.image.probe.target=r.target;},1],
    [r=>{r.services.image.probe.build='old';},1],
    [r=>{r.services.image.probe.stopEvidence='stop/write';},1],
    [r=>{r.services.image.probe.argsEvidence='';},1],
    [r=>{r.services.answer.probe.branch='chat';},1],
    [r=>{r.services.answer.probe.readOnly=false;},1],
    [r=>{r.services.answer.binding='ctx.agent.spawnTask';},1],
    [r=>{r.services.chat.probe.scopeEvidence='';},1],
    [r=>{r.services.chat.probe.callback=null;},1],
    [r=>{r.services.chat.probe.callback.writes=2;},1],
    [r=>{r.services.chat.probe.callback.rejectedWrites=1;},1],
    [r=>{r.services.video.binding='ctx.agent.spawnTask(expectsAction=callback)';
      Object.assign(r.services.video.probe,{mode:'delegate',scopeEvidence:'scope/video',completion:'lookup'});},1],
    [r=>{r.services.video.probe.completion='lookup';},0],
    [r=>{r.services.video.binding='ctx.agent.spawnTask(expectsAction=callback)';},1],
    ...['caller','taskId','request_id','scope','revision'].map(key=>[r=>{
      const callback=r.services.chat.probe.callback;
      callback.rejected=callback.rejected.filter(value=>value!==key);
    },1])
  ]){
    const copy=structuredClone(install);
    change(copy);
    writeFileSync(file,JSON.stringify(copy));
    assert.equal(run('--installation',file).status,code);
  }
  verify(1,r=>{delete r.services;});
  verify(1,r=>{delete r.services.dictation;});
  verify(1,r=>{r.services.fake=r.services.image;});
  for(const delta of [{status:'待核对'},{status:'未实现'},{build:'old'},{handler:''},{binding:'501'},
    {binding:'mock'},{beforeDispatch:false},{dispatchCount:null},{dispatchCount:1},{blocked:'固定 501'},
    {evidence:'trace/video'},{liveEvidence:'trace/image'},{approval:''},{production:'未测',approval:'',liveEvidence:''}])
    verify(1,r=>Object.assign(r.services.image,delta));
  verify(2,r=>Object.assign(r.services.write,{production:'未测',approval:'',liveEvidence:''}));
  function limited(r,status){
    Object.assign(r.services.dictation,{status,binding:'',handler:'',beforeDispatch:false,probe:null,blocked:'无流式接口',
      next:'核实流式支持',production:'未测',approval:'',liveEvidence:''});
    r.features.find(f=>f.id==='MP-026').blocked='流式语音不可用';
    r.progress.find(e=>e.step==='2').result='平台受限';
    r.progress.at(-1).result='平台受限';
  }
  for(const status of ['未实现','缺少权限','平台受限'])verify(2,r=>limited(r,status));
  verify(1,r=>{limited(r,'平台受限');r.services.dictation.evidence='';});
  verify(1,r=>{limited(r,'平台受限');r.progress.at(-1).result='通过';});
  verify(2,r=>{limited(r,'平台受限');r.progress.at(-1).result='通过';
    r.partialApproval={build:r.build,target:r.target,evidence:'private/decision'};});
  verify(1,r=>{limited(r,'平台受限');r.progress.at(-1).result='通过';
    r.partialApproval={build:'old',target:r.target,evidence:'private/decision'};});
  verify(1,r=>{limited(r,'未实现');r.features.find(f=>f.id==='MP-026').blocked='';});
  verify(1,r=>{for(const f of r.features.slice(0,2))f.implementation=f.id+' '+f.name+' original frontend mounted';});
  verify(1,r=>{delete r.frontend;});
  verify(1,r=>{r.frontend.received=false;});
  verify(1,r=>{r.frontend.verified=false;r.frontend.received=false;r.frontend.blocked='仅写入样本';r.progress.at(-1).result='未测';});
  verify(2,r=>{r.frontend.verified=false;r.frontend.blocked='生效版待核对';r.progress.at(-1).result='未测';});
  verify(1,r=>{r.frontend.verified=false;r.frontend.blocked='未取得原件';});
  verify(1,r=>{r.features[1].readback=r.features[0].readback;});
  verify(1,r=>{r.features[1].implementation=r.features[0].implementation;});
  for(const delta of [{build:'stale'},{target:'wrong'},{received:[]},{built:source.files.slice(1)},
    {serverReceived:[]},{serverBuilt:source.server.map(f=>({...f,sha256:'replaced'}))},
    {built:source.files.map(f=>f.path===source.entry?{...f,sha256:'replaced'}:f)},
    {evidence:{...frontend.evidence,business:''}},
    {evidence:{...frontend.evidence,business:frontend.evidence.actions}},
    {evidence:{...frontend.evidence,canvasMenu:frontend.evidence.homeAgent}}]){
    writeFileSync(proof,JSON.stringify({...frontend,...delta}));
    verify(1);
  }
  writeFileSync(proof,JSON.stringify(frontend));
  const receipts=join(dir,'receipts');
  renameSync(receipts,join(dir,'detached'));
  verify(1);
  renameSync(join(dir,'detached'),receipts);
  const formal=join(receipts,'formal.json'),bytes=readFileSync(formal);
  writeFileSync(formal,JSON.stringify({...JSON.parse(bytes),blocked:'未授权核对正式版'}));
  verify(2,r=>{r.backend.report=collect();});
  writeFileSync(formal,bytes);
  verify(1,r=>{r.target='unrelated';});
  verify(1,r=>{delete r.backend;});
  verify(2,r=>{r.backend={blocked:'未提供隔离副本'};});
  verify(1,r=>{r.target=r.backend.plan.target;});
  verify(1,r=>{r.backend.report.dispatchCount=null;});
  verify(1,r=>{r.backend.report.environment='reference';});
  verify(1,r=>{r.backend.report.results[7].observed.results=2;});
  verify(1,r=>{r.backend.report.dispatchCount=1;});
  verify(1,r=>{Object.assign(r.backend.report.results[9],{blocked:'无法单独调用帧校验',observed:null});});
  verify(1,r=>r.features.pop());
  verify(1,r=>r.features.push(r.features[0]));
  verify(1,r=>{r.features[0].step='2';});
  verify(1,r=>{r.features[0].checks.pop();});
  verify(1,r=>{r.features[0].implementation='';});
  verify(1,r=>{r.features[0].readback='';});
  verify(1,r=>{r.features[0].readback='';r.features[0].blocked='平台受限';});
  verify(1,r=>{r.features[0].id='MP-000';});
  verify(1,r=>{r.version='1.0.0';});
  verify(1,r=>r.progress.push({...r.progress.at(-1),item:'T14',result:'失败'}));
  verify(2,r=>{r.features[2].blocked='缺能力，待核实';});
  const partial = structuredClone(fixture);
  partial.progress.length=4;
  partial.checks.find(c=>c.id==='I1').preparation={mode:'fallback'};
  partial.rounds.splice(2,3,...JSON.parse(template).rounds.slice(2));
  writeFileSync(file,JSON.stringify(partial));
  const resume=run('--resume',file);
  assert.equal(resume.status,2,resume.stderr);
  assert.match(resume.stdout,/待核对步骤 2 /);
  assert.equal(run(file).status,1);
  partial.features.find(row=>row.id==='MP-019').readback='';
  writeFileSync(file,JSON.stringify(partial));
  assert.match(run('--resume',file).stdout,/待核对步骤 1\.3 /);
  partial.progress.splice(1,1);
  writeFileSync(file,JSON.stringify(partial));
  assert.equal(run('--resume',file).status,1);
  const reminder={choice:'scheduled',consent:true,receipt:'receipt-1',nextAt:'2026-12-18T10:00:00+01:00',once:true,cancellable:true};
  verify(0,(_,row)=>Object.assign(row('I5'),reminder));
  verify(1,(_,row)=>Object.assign(row('I4'),reminder,{consent:false}));
  verify(1,(_,row)=>Object.assign(row('I5'),reminder,{once:false}));
  verify(0,(_,row)=>{row('I1').preparation={mode:'fallback'};});
  for(const preparation of [null,{mode:'other'},{mode:'standard',tasks:[]},{mode:'parallel',tasks:['done','done','done']}])
    verify(1,(_,row)=>{row('I1').preparation=preparation;});
  verify(1,(_,row)=>{row('I1').singleWriterVerified=false;});
  for(const route of ['direct','main-resumed'])verify(0,(_,row)=>{row('I1').installRoute=route;});
  for(const [id,key,value] of [['I1','installRoute','group'],['I1','installRoute',''],['I1','handoffEvidence',''],['L1','interactiveMs',0],['I2','revision','1.0.0'],['F8','dispatchCount',1],
    ['F14','quickCreateVerified',false],['F14','renameVerified',false],['F14','scopeVerified',false],['F14','libraryVerified',false],['F14','dispatchCount',1],
    ['F18','formatVerified',false],['F18','reportVerified',false],['F18','restoreVerified',false],['F18','isolationVerified',false],['F18','dispatchCount',1],
    ['F17','defaultsVerified',false],['F17','trackingVerified',false],['F17','controlsVerified',false],['F17','isolationVerified',false],['F17','dispatchCount',1],
    ['F16','alignmentVerified',false],['F16','packageVerified',false],['F16','isolationVerified',false],['F16','dispatchCount',1],
    ['F15','fieldsVerified',false],['F15','layoutVerified',false],['F15','dispatchCount',1],
    ['F13','previewVerified',false],['F13','originalVerified',false],['F13','dedupVerified',false],['F13','dispatchCount',1],
    ['F12','nativeAnalysisVerified',false],['F12','modesVerified',false],['F12','isolationVerified',false],['F12','snapshotVerified',false],['F12','dispatchCount',1],
    ['F10','strategiesVerified',false],['F10','stillCutVerified',false],['F10','mixedMediaVerified',false],['F10','nodeFirstVerified',false],['F10','inPlaceVerified',false],['F10','generations',1],['F10','agentVerified',false],['F11','recutVerified',false],['F11','revisionEvidence',''],
    ['F9','catalogVerified',false],['F9','coverVerified',false],['F9','sharedFilesIntact',false],['F9','controlsVerified',false],
    ['P7','nodeCount',49],['P7','originalRequests',1],['P8','phoneVerified',false],['U2','rollbackVerified',false]])
    verify(1,(_,row)=>{row(id)[key]=value;});
  for (const field of ['authorized','nativeTask','singleConfirmation','reviewVerified','mediaVerified','writebackVerified','originalVerified','joinVerified','dispatchCount','segments','sourceFrames','addedSeconds','targetFrames','actualFrames'])
    verify(1, (_, row) => { delete row('T16')[field]; });
  for(const delta of [{actualFrames:959},{dispatchCount:2},{segments:3},{sourceFrames:721,targetFrames:961,actualFrames:961},
    {addedSeconds:3,targetFrames:792,actualFrames:792},{addedSeconds:4.5,targetFrames:828,actualFrames:828},
    {targetFrames:240,actualFrames:240},{targetFrames:1680,actualFrames:1680}])
    verify(1, (_, row) => { Object.assign(row('T16'),delta); });
  for (const field of ['storyboard','canvas','quick','modesVerified','dispatchCount'])
    verify(1, (_, row) => { delete row('F7')[field]; });
  for (const field of ['dispatchCount','queueVerified','uploadVerified','snapshotVerified','applyVerified','checkVerified'])
    verify(1, (_, row) => { delete row('T17')[field]; });
  for(let n=19;n<=27;n++)verify(1,(_,row)=>{delete row('F'+n).mobileEvidence;});
  verify(1,(_,row)=>{row('F24').dispatchCount=1;});
  verify(1,(_,row)=>{row('F27').mobileEvidence=row('F27').desktopEvidence;});
  verify(1, (_,row)=>{delete row('T17').agentEvidence.GA3;});
  for(const key of ['T01','T02','T03','T04','T05'])
    verify(1, (_,row)=>{delete row('T17').agentEvidence[key];});
  verify(1, (_,row)=>{row('T17').agentEvidence.T05=row('T17').agentEvidence.GA5;});
  verify(1, (_,row)=>{row('T17').agentEvidence.GA4=row('T17').agentEvidence.GA5;});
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
  verify(1, r => { r.progress[1].counts = ''; });
  verify(1, r => { r.progress[2].next = ''; });
  verify(1, r => { r.progress[3].item = 'T14'; });
  verify(1, r => { r.progress[1].step = '1.2'; r.progress[2].step = '1.1'; });
  verify(1, r => { r.progress[7].result = '失败'; });
  verify(1, r => { r.progress[8].result = '进行中'; });
  verify(2, r => { r.progress[5].result = '平台受限'; });
  verify(2, r => { r.progress[5].result = '未测'; });
  verify(1, r => { r.progress.push({ ...r.progress[5], at: r.progress.at(-1).at }); });
  verify(0, r => {
    const final = r.progress.at(-1);
    r.progress.push({ ...r.progress[5], at: final.at, evidence: '复查 3.1' }, { ...final, evidence: '复查 4' });
    r.progress[5].result = '失败';
  });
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

test('安装页核验分开记录操作人与平台证据，拒绝旧回执、伪造进度和重复调用',async t=>{
  const kit=mkdtempSync(join(tmpdir(),'mp-owner-evidence-'));
  t.after(()=>rmSync(kit,{recursive:true,force:true}));
  const put=(name,value)=>writeFileSync(join(kit,name+'.json'),JSON.stringify(value));
  const {tag:build}=await buildHost(join(kit,'hatch'));
  const scope={version:'1.0.36',build,target:'offline'};
  const staged=join(kit,'stage'),mounted=join(kit,'host');
  stage(staged);
  writeFileSync(join(staged,'manifest.json'),JSON.stringify(sources(),null,2)+'\n');
  cpSync(join(kit,'hatch'),mounted,{recursive:true});
  writeFileSync(join(mounted,'server/src/target.ts'),'export const target={slug:"offline",build:"'+build+'"};\n');
  for(const phase of ['before','after'])measure(phase,'hatch',staged,mounted,scope.target,kit,kit);
  put('profile',scope);
  put('frontend-receipt',verifyCompiled(scope,kit,'hatch',kit));
  const page={operator:'authorized-assistant',environment:'offline-only',target:scope.target,private:true,
    initialBuild:build,reopenedBuild:build,authorizationEvidence:'fixture permission',evidence:'fixture first',reopenEvidence:'fixture reopen'};
  put('owner-page',page);
  const first=await ownerLedger(scope,123,124),second=await ownerLedger(scope,123,124,125);
  const logs=[];
  const samples={};
  const verify=()=>verifyBootstrap(kit,kit);
  for(const [name,entry] of [['first',first],['second',second],['reopen',second]]){
    const {seq,hash,checkedAt,startedAt,confirmedAt}=entry;
    const readId=createHash('sha256').update(name).digest('hex');
    logs.push({...scope,action:'musepot',op:'installation',status:200,invocationId:name,source:'fixture-'+name});
    samples[name]={...await confirmedSnapshot(scope,entry,entry),bootstrap:{seq,hash,checkedAt,startedAt,confirmedAt,readId},
      services:{manual:['referenceImage','video','longVideo'],direct:[],candidates:[]}};
    put(name,samples[name]);
  }
  const result=await verify();
  const reorder=item=>JSON.parse(JSON.stringify(item,(_,v)=>v && typeof v==='object' && !Array.isArray(v)
    ?Object.fromEntries(Object.entries(v).reverse()):v));
  put('owner-page',reorder(page));
  for(const [name,value] of Object.entries(samples))put(name,reorder(value));
  assert.deepEqual(await verify(),result);
  put('reopen',{...samples.reopen,rows:[...samples.reopen.rows].reverse()});
  await assert.rejects(verify());
  put('reopen',samples.reopen);
  put('owner-page',{...page,evidence:'different source'});
  assert.notEqual((await verify()).evidenceDigest,result.evidenceDigest);
  put('owner-page',page);
  assert.equal(result.operator,page.operator);
  assert.equal(result.readLogs,null);
  assert.equal(result.platformAttestation,null);
  assert.equal(result.deliveryAuthorized,false);
  assert.deepEqual(result.progress,second.report.progress);
  const installed={build,version:scope.version,entryReady:false,ledgerHash:result.hash,seq:0,state:'private',
    projects:0,canvases:0,at:126,readId:'4'.repeat(64),digest:createHash('sha256').update('[]').digest('hex')};
  const saved={...installed,at:127,seq:1,projects:1,canvases:1,readId:'5'.repeat(64),digest:'b'.repeat(64)};
  const reopened={...saved,at:128,readId:'6'.repeat(64)};
  put('private-installed',installed);
  put('private-saved',saved);
  await assert.rejects(verifyPrivate(kit,kit));
  put('private-reopened',reopened);
  const personal=await verifyPrivate(kit,kit);
  assert.equal(personal.deliveryAuthorized,false);
  assert.equal(personal.platformAttestation,null);
  for(const delta of [{entryReady:true},{seq:2},{ledgerHash:first.hash},{state:'ready'},{at:126},
    {readId:saved.readId},{projects:0},{digest:'c'.repeat(64)},{platformAttestation:true}]){
    put('private-reopened',{...reopened,...delta});
    await assert.rejects(verifyPrivate(kit,kit));
  }
  const trial={build,version:scope.version,entryReady:false,ledgerHash:result.hash,seq:1,
    digest:'a'.repeat(64),until:3725,projects:1,canvases:1,state:'active',sealedAt:null};
  put('trial-saved',{...trial,at:126,readId:'1'.repeat(64)});
  put('trial-reopened',{...trial,at:127,readId:'2'.repeat(64)});
  const sealed={...trial,at:128,readId:'3'.repeat(64),state:'sealed',sealedAt:128};
  await assert.rejects(verifyTrial(kit,kit));
  put('trial-sealed',sealed);
  const summary=await verifyTrial(kit,kit);
  assert.equal(summary.deliveryAuthorized,false);
  assert.equal(summary.environment,'offline-only');
  for(const bad of [{ledgerHash:first.hash},{seq:2},{entryReady:true},{projects:0},{canvases:0},{at:124},
    {readId:samples.first.bootstrap.readId},{readId:'1'.repeat(64)},{state:'active'},{sealedAt:null},
    {digest:'b'.repeat(64)},{until:3726},{build:'other'}]){
    put('trial-sealed',{...sealed,...bad});
    await assert.rejects(verifyTrial(kit,kit));
  }
  for(const bad of [{authorizationEvidence:''},{operator:'delegate'},{private:false},{reopenedBuild:'wrong'},
    {environment:'unknown'},{reopenEvidence:page.evidence},{verified:true}]){
    put('owner-page',{...page,...bad});
    await assert.rejects(verify());
  }
  put('owner-page',{...page,operator:'owner'});
  assert.equal((await verify()).operator,'owner');
  for(const bad of [samples.second,{...samples.reopen,entryReady:true},{...samples.reopen,rows:samples.first.rows},
    {...samples.reopen,bootstrap:{...samples.reopen.bootstrap,hash:first.hash}}]){
    put('reopen',bad);
    await assert.rejects(verify());
  }
  put('reopen',samples.reopen);
  put('read-logs',[logs[0],logs[1],logs[1]]);
  await assert.rejects(verify());
  put('read-logs',logs);
  assert.equal((await verify()).readLogs,'matched-source-review-required');
  assert.equal((await verify()).platformAttestation,null);
  const original=verifyCompiled(scope,kit,'hatch',kit);
  put('frontend-receipt',{...original,evidence:{transfer:'fixture'}});
  await assert.rejects(verify());
  put('original-signoff',original);
  assert.equal((await verify()).seq,2);
  put('frontend-receipt',{verified:true});
  await assert.rejects(verify());
});
