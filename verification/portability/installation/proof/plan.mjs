// Feed the real owner observation into the offline verifier before the first write.
// Neither the app nor this helper can assert platform policy or issue a guard.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {plan} from '../verification/scripts/verify.mjs';
import {contract} from './host/server/src/cases.mjs';
const read=name=>JSON.parse(readFileSync(join(process.argv[2],name+'.json')));
const {inspect,audit,state}=read('proof-observe'),profile=read('profile');
const {session}=inspect;
assert.equal(profile.entryReady,false);
assert.equal(profile.target,session.target);
assert.equal(profile.build,session.build);
assert.equal(state.phase,'empty');
assert.equal(new Set([inspect.call,audit.call,state.call]).size,3);
for(const item of [inspect,audit]){
  assert.deepEqual(item.session,session);
  assert.deepEqual([item.state,item.total,item.installationRows,item.entryReady],['owner-empty',0,0,false]);
}
const sample=JSON.parse(readFileSync(new URL('../docs/reference-data.json',import.meta.url)));
for(const name of Object.keys(sample.tables)){
  assert.equal(inspect.counts[name],0);
  assert.equal(audit.counts[name],0);
}
const p=plan(profile.target,profile.build,'muse-isolated',session.runId);
assert.deepEqual(session,{target:p.target,build:p.build,revision:p.revision,runId:p.runId,...contract});
assert.equal(contract.suite,p.suite);
assert.equal(contract.sampleSha256,p.input.sha256);
console.log(JSON.stringify(p,null,2));
