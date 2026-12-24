// Create a separate measured draft. Never write the original signoff or an install verdict.
import {readFileSync as read, writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {verifyCompiled} from '../tools/space-host.mjs';
import {installationData,steps} from '../prototype/install/progress.mjs';
import {checkpoints} from '../tools/space-source.mjs';

const dir=resolve(process.argv[2]);
const get=name=>JSON.parse(read(join(dir,name+'.json')));
const profile=get('profile');
const receipt=verifyCompiled(profile,dir,'acceptance');
assert.deepEqual(get('frontend-receipt'),receipt,'Not the measured signoff');
const state=get('service-readback');
assert.equal(state.build,profile.build);
assert.equal(state.audit.hostDigest,createHash('sha256').update(JSON.stringify([profile.target,profile.build])).digest('hex'),
  'Sealed receipt belongs to a different host');
assert.equal(state.entryReady,false);
assert.equal(state.state,'sealed');
assert.equal(state.hostTarget,profile.target);
assert.equal(state.ledgerSeq,3);
assert.equal(state.progress.length,13);
assert.deepEqual(state.progress.slice(3).map(e=>[e.step,e.item,e.result]),
  steps.map(step=>[step,'阶段结论','未测']));
assert.deepEqual(state.rows,Array(10).fill('pending'));
const run=get('write-read').log.session.runId;
const observed=JSON.parse(execFileSync(process.execPath,[join(import.meta.dirname,'plan.mjs'),dir]));
assert.equal(observed.runId,run);
assert(state.progress.slice(3).every(e=>e.evidence.endsWith('运行 '+run)&&e.next.trim()),'wrong review run');
const wire={seq:state.ledgerSeq,phase:'blocked',report:{progress:state.progress,checks:[]}};
assert.equal(state.ledgerHash,createHash('sha256').update(JSON.stringify(wire)).digest('hex'),'sealed progress hash');
const before=get('write-read').readback;
assert.deepEqual(before,get('fresh-read').readback);
for(const [actual,count,phase] of [[before,3,'verifying'],[state.readback,13,'blocked']]){
  const summary=installationData({version:receipt.revision,progress:state.progress.slice(0,count)},phase);
  assert.deepEqual(actual,JSON.parse(JSON.stringify(summary)),'ledger readback mismatch');
}
const result=execFileSync('python3',['-B',join(import.meta.dirname,'review.py'),dir],{encoding:'utf8'});
const observations=JSON.parse(result.slice(result.lastIndexOf('\n{')));
assert.deepEqual(Object.keys(observations).sort(),[...checkpoints].sort());
const after=get('capture-after-build');
const sums=read(join(import.meta.dirname,'../SHA256SUMS'),'utf8').trimEnd().split('\n');
const n=get('stage-received').files.length;
const actions=profile.actions;
assert.deepEqual(actions.map(v=>v.toLowerCase()).sort(),[
  'audit','inspect','musepot','preview','runsuite','suitebegin','suitechunk','suiteexport','suiteread','transition','verifyservices'
]);
assert(profile.buildReceipt?.trim()&&profile.entryReady===false&&profile.pendingMigrations===0);
assert.deepEqual(profile.durableRows,{mp_installation:0,mp_owner_check:0,mp_bsuite:0});
receipt.evidence={
  transfer:'本轮候选清单 '+sums.length+' 项，含清单 '+(sums.length+1)+' 文件。两次 STAGE 各 '+n+' 项。',
  mount:'实验端两次实读各 '+after.actual.length+' 项，含独立目标配置。构建依据见 profile.json。',
  actions:'隔离动作 '+actions.join(' ')+'。正式业务封存后返回 403，详见 service-readback.json。',
  ...observations
};
writeFileSync(join(dir,'frontend-reviewed.json'),JSON.stringify(receipt,null,2)+'\n',{flag:'wx',mode:0o600});
console.log(JSON.stringify({scope:'lab-only',checkpoints:checkpoints.length,platformAttestation:null}));
