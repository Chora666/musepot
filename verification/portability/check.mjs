// Run from the extracted kit root, not on the host server.
import {readFileSync,lstatSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';

const json=path=>JSON.parse(readFileSync(path,'utf8'));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const manifest=json('manifest.json');
const digest=sha(readFileSync('manifest.json'));
const [mode,path]=process.argv.slice(2);
assert.equal(manifest.version,'1.0.23');
assert.equal(manifest.kind,'backend-feasibility');
const files=manifest.files.filter(f=>f.host);
assert.equal(files.length,7);
for(const item of mode==='--tree'?files:manifest.files){
  const location=join(mode==='--tree'?path:'.',item.path);
  assert(lstatSync(location).isFile(),item.path);
  const bytes=readFileSync(location);
  assert.equal(bytes.length,item.bytes,item.path);
  assert.equal(sha(bytes),item.sha256,item.path);
}

if(mode==='--report'){
  const report=json(path);
  assert.equal(report.environment,'muse-private-test');
  assert.equal(report.manifestSha256,digest);
  assert.equal(report.version,manifest.version);
  assert.equal(report.entryReady,false);
  assert.equal(report.dispatchCount,0);
  assert.equal(report.testAccessRevoked,true);
  for(const key of ['buildAlias','storeAlias','identityEvidence','isolationEvidence','transactionEvidence','reopenEvidence','dispatchEvidence'])
    assert(typeof report[key]==='string'&&report[key].trim().length>0,key);
  const reference=JSON.parse(execFileSync(process.execPath,['--experimental-sqlite','verification/portability/selftest.mjs'],{encoding:'utf8'}));
  assert.equal(report.phases.length,reference.phases.length);
  for(const [i,expected] of reference.phases.entries()){
    const actual=report.phases[i];
    for(const key of ['phase','ok','runtime','checks','dispatchCount','sha256'])
      assert.deepEqual(actual[key],expected[key],expected.phase+' '+key);
  }
  const stamp=report.phases[1].fingerprint;
  assert(/^[a-f0-9]{64}$/.test(stamp)&&report.phases.slice(2,4).every(p=>p.fingerprint===stamp),'cross-session fingerprint');
  console.log('Consistent observations only. Review identity, isolation, build, storage and session evidence separately.');
}else{
  assert(!mode||mode==='--tree','Usage: node verification/portability/check.mjs [--tree ROOT | --report FILE]');
  console.log(JSON.stringify({version:manifest.version,manifestSha256:digest,scope:mode?'server-tree':'kit',files},null,2));
}
