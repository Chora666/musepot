// Local only. Feed the compiled acceptance kit and a sealed browser fixture to
// both report checks without putting a synthetic report into the handoff.
import {readFileSync as read, writeFileSync, mkdtempSync, rmSync, cpSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync,spawnSync} from 'node:child_process';
import assert from 'node:assert/strict';

const root=resolve(process.argv[2]);
const evidence=JSON.parse(read(process.argv[3]));
const temp=mkdtempSync(join(tmpdir(),'mp-receipt-'));
const run=(file,...args)=>execFileSync(process.execPath,[file,...args],{cwd:root,encoding:'utf8'});
const save=(name,value)=>writeFileSync(join(temp,name+'.json'),JSON.stringify(value));
try{
  const path=join(temp,'MUSE-REPORT.json');
  const template=JSON.parse(read(join(root,'MUSE-REPORT.json')));
  const target='offline',build=evidence.build;
  const report={...template,target,build,effective:true,private:true};
  Object.assign(report.frontend,{layout:'acceptance',received:true,blocked:'offline only'});
  report.backend.blocked='offline only';
  for(const check of report.checks)check.followUp='offline only';
  for(const f of report.features)f.blocked='offline only';
  for(const r of report.rounds)Object.assign(r,{build,records:'offline only',evidence:'offline only',next:'offline',repoSync:'按原规格'});
  report.progress=['0','1.1','1.2','1.3','2','3.1','3.2','3.3','3.4','4'].map((step,i)=>({
    step,item:'阶段结论',at:new Date(Date.UTC(2026,0,1,1,i)).toISOString(),result:'未测',counts:'0',next:'offline',evidence:'offline only'}));
  const stage=join(temp,'stage');
  run('tools/space-source.mjs','stage',stage);
  const received=JSON.parse(run('tools/space-source.mjs','capture',stage));
  const serverReceived=JSON.parse(run('tools/space-source.mjs','capture-server',stage));
  save('profile',{target,build});
  for(const name of ['stage-received','stage-after-build'])
    save(name,JSON.parse(run('acceptance/stage.mjs',stage)));
  writeFileSync(join(stage,'manifest.json'),'{}');
  assert.equal(spawnSync(process.execPath,['acceptance/stage.mjs',stage],{cwd:root}).status,1);
  const host=join(temp,'host');
  cpSync(join(root,'acceptance/host'),host,{recursive:true});
  writeFileSync(join(host,'server/src/target.ts'),`export const target={slug:"${target}",build:"${build}"};\n`);
  for(const name of ['capture-before-build','capture-after-build'])
    save(name,JSON.parse(run('acceptance/capture.mjs',host,target)));
  run('tools/space-host.mjs','signoff',temp,'acceptance');
  const measured=JSON.parse(read(join(temp,'frontend-receipt.json')));
  assert.deepEqual(measured.received,received);
  assert.deepEqual(measured.serverReceived,serverReceived);
  assert.deepEqual(measured.evidence,{});
  assert.equal(spawnSync(process.execPath,['tools/space-host.mjs','signoff',temp,'acceptance'],{cwd:root}).status,1);
  const control=join(temp,'control');
  cpSync(join(root,'hatch'),control,{recursive:true});
  writeFileSync(join(control,'server/src/target.ts'),`export const target={slug:"control",build:"${build}"};\n`);
  for(const name of ['stage-received','stage-after-build']){
    for(const dir of [control,host])cpSync(join(temp,name+'.json'),join(dir,name+'.json'));
  }
  for(const name of ['capture-before-build','capture-after-build']){
    cpSync(join(temp,name+'.json'),join(host,name+'.json'));
    save('control/'+name,JSON.parse(run('tools/space-host.mjs','capture',control,'hatch','control')));
  }
  const fixture={build,private:true,entryReady:false,pendingMigrations:0,storageEvidence:'offline',buildReceipt:'offline'};
  const a={...fixture,target:'control',storageAlias:'a',durableRows:{mp_installation:0,mp_owner_check:0},actions:['musepot']};
  const b={...fixture,target,storageAlias:'b',durableRows:{mp_installation:0,mp_owner_check:0,mp_bsuite:0},
    actions:['audit','suiteBegin','suiteExport','musepot','preview','suiteChunk','runSuite','suiteRead','transition','inspect','verifyServices']};
  cpSync(host,join(temp,'lab'),{recursive:true});
  save('control/profile',a);
  save('lab/profile',b);
  assert.equal(JSON.parse(run('acceptance/pair.mjs',temp)).matchedInventories,8);
  save('control/profile',{...a,private:null});
  assert.equal(spawnSync(process.execPath,['acceptance/pair.mjs',temp],{cwd:root}).status,2);
  for(const change of [{private:false},{target},{storageAlias:'b'},{actions:b.actions},{durableRows:{mp_installation:1,mp_owner_check:0}},{durableRows:{mp_installation:0,mp_owner_check:1}},{durableRows:{mp_installation:0}},{entryReady:true}]){
    save('control/profile',{...a,...change});
    assert.equal(spawnSync(process.execPath,['acceptance/pair.mjs',temp],{cwd:root}).status,1);
  }
  console.log('offline-only: pair inventories checked, wrong scope, storage, actions, rows and open gate rejected');
  save('MUSE-REPORT',report);
  save('service-readback',evidence);
  report.services=JSON.parse(run('acceptance/services.mjs',temp));
  save('MUSE-REPORT',report);
  const verify=(expected,...args)=>{
    const {status,stderr}=spawnSync(process.execPath,['tools/muse-check.mjs',...args,path],{cwd:root,encoding:'utf8'});
    assert.equal(status,expected,stderr);
    if(expected===1)assert.match(stderr,/服务副本/);
  };
  const {video,image}=evidence.services.routes;
  for(const override of [{contract:{...video.contract,denied:undefined}},
                         {...image,probe:{...image.probe,branch:'video'}}]){
    const changed=structuredClone(evidence);
    Object.assign(changed.services.routes.video,override);
    save('service-readback',changed);
    verify(1,'--installation');
    verify(1);
    assert.equal(spawnSync(process.execPath,['acceptance/services.mjs',temp],{cwd:root}).status,1);
  }
  save('service-readback',evidence);
  verify(2,'--installation');
  verify(2);
  const premature=structuredClone(report);
  premature.progress[0].result='通过';
  save('MUSE-REPORT',premature);
  const rejected=spawnSync(process.execPath,['tools/muse-check.mjs','--installation',path],{cwd:root,encoding:'utf8'});
  assert.equal(rejected.status,1);
  assert.match(rejected.stderr,/隔离观察不能替代前端生效验证/);
  save('MUSE-REPORT',report);
  if(process.argv[4]){
    for(const k of ['owner-empty','write-read','fresh-read','combined-backend'])
      cpSync(join(resolve(process.argv[4]),k+'.json'),join(temp,k+'.json'));
    save('profile',b);
    run('acceptance/receipt.mjs',temp);
    const reviewed=JSON.parse(read(join(temp,'frontend-reviewed.json')));
    assert.deepEqual(Object.keys(reviewed.evidence).length,9);
    for(const [name,mutate] of [
      ['owner-empty',r=>r.total++],
      ['write-read',r=>r.readback.rows[0].passed++],
      ['fresh-read',r=>r.readback.recordCount++],
      ['service-readback',r=>r.readback.phase='ready'],
      ['service-readback',r=>r.progress[4].next='changed'],
      ['service-readback',r=>r.ledgerSeq++],
      ['combined-backend',r=>r.serviceTarget=r.target]
    ]){
      const original=JSON.parse(read(join(temp,name+'.json')));
      const changed=structuredClone(original);
      mutate(changed);
      save(name,changed);
      const rejected=spawnSync(process.execPath,['acceptance/receipt.mjs',temp],{cwd:root,encoding:'utf8'});
      assert.equal(rejected.status,1);
      assert.doesNotMatch(rejected.stderr,/EEXIST/);
      save(name,original);
    }
    console.log('offline-only: seven inconsistent ledger, readback and target variants rejected');
    const mixed=JSON.parse(read(join(temp,'write-read.json')));
    mixed.log.session.runId='00000000-0000-4000-8000-000000000000';
    save('write-read',mixed);
    const bad=spawnSync('python3',['-B','acceptance/review.py',temp],{cwd:root,encoding:'utf8'});
    assert.equal(bad.status,1);
    assert.match(bad.stderr,/mixed upload session/);
    const observations=execFileSync('python3',['-B','acceptance/review.py',resolve(process.argv[4])],{cwd:root,encoding:'utf8'});
    const draft=JSON.parse(observations.slice(observations.lastIndexOf('\n{')));
    const receipt=JSON.parse(read(join(temp,'frontend-receipt.json')));
    Object.assign(receipt.evidence,draft,{transfer:'fixture transfer',mount:'fixture mount',actions:'fixture actions'});
    Object.assign(report.frontend,{verified:true,blocked:''});
    save('MUSE-REPORT',report);
    save('frontend-receipt',receipt);
    verify(2,'--installation');
    verify(2);
    for(const key of Object.keys(receipt.evidence)){
      save('frontend-receipt',{...receipt,evidence:{...receipt.evidence,[key]:''}});
      const {status,stderr}=spawnSync(process.execPath,['tools/muse-check.mjs','--installation',path],{cwd:root,encoding:'utf8'});
      assert.equal(status,1);
      assert(stderr.includes('缺少独立的生效证据 '+key),stderr);
    }
    save('frontend-receipt',receipt);
    console.log('offline-only: six page observations and three simulated host records, each required');
  }
  for(const change of [{state:'active'},{calibration:0},{applicationAttempts:1},{build:'other'},{business:200}]){
    save('service-readback',{...evidence,...change});
    verify(1,'--installation');
  }
  console.log('offline-only: both checks partial, stale, unsealed, open and inconsistent evidence rejected');
}finally{rmSync(temp,{recursive:true,force:true});}
