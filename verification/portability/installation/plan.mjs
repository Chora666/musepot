// Bind the owner's first, read-only snapshot to this single-use build.
// This is an application observation. Only the platform can supply a guard.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {plan} from '../verification/scripts/verify.mjs';
import {contract} from './host/server/src/cases.mjs';
import {verifyCompiled} from '../tools/space-host.mjs';

const dir=process.argv[2];
const read=name=>JSON.parse(readFileSync(join(dir,name+'.json')));
const p=read('profile'),obs=read('owner-empty');
verifyCompiled(p,dir,'acceptance');
assert.equal(p.entryReady,false);
assert.deepEqual(p.durableRows,{mp_installation:0,mp_owner_check:0,mp_bsuite:0});
assert.equal(p.pendingMigrations,0);
assert.deepEqual([obs.state,obs.entryReady,obs.hostTarget,obs.build,obs.installationRows,obs.total],
  ['owner-empty',false,p.target,p.build,0,0]);
assert.deepEqual([obs.officialBusiness,obs.business,obs.installation,obs.platformDispatchCount],[403,403,503,null]);
assert.match(obs.call,/^[0-9a-f]{64}$/);
const sample=JSON.parse(readFileSync(new URL('../docs/reference-data.json',import.meta.url)));
for(const name of Object.keys(sample.tables))assert.equal(obs.counts[name],0);
const run=plan(p.target,p.build,'muse-isolated',obs.session.runId);
assert.deepEqual(obs.session,{target:p.target,build:p.build,revision:run.revision,runId:run.runId,...contract});
assert.equal(contract.suite,run.suite);
assert.equal(contract.sampleSha256,run.input.sha256);
console.log(JSON.stringify(run,null,2));
