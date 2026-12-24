import assert from 'node:assert/strict';
import {readFileSync,lstatSync} from 'node:fs';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';

const root=fileURLToPath(new URL('../../../',import.meta.url));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const raw=readFileSync(resolve(root,'manifest.json'));
const manifest=JSON.parse(raw);
const digest=sha(raw);
const base='verification/portability/media/';
const originals=['prototype/install/services.mjs',base+'probe.mjs',base+'sdk-contract.ts'];
const files=[...originals,base+'check.mjs',base+'selftest.mjs','README.md','report-template.json','LICENSE'];
const [flag,arg,...extra]=process.argv.slice(2);
assert(!extra.length && (!flag || (['--tree','--report'].includes(flag)&&arg)), 'Use --tree ROOT or --report FILE');
assert.equal(manifest.kind,'media-sdk-zero-generation');
assert.equal(manifest.version,'1.0.23');
assert.deepEqual(manifest.files.map(f=>f.path),files);
for(const f of manifest.files){
  const host=originals.includes(f.path);
  assert.equal(f.host,host);
  if(flag==='--tree'&&!host)continue;
  const path=resolve(flag==='--tree'?arg:root,f.path);
  assert(lstatSync(path).isFile(),f.path);
  const bytes=readFileSync(path);
  assert.equal(bytes.length,f.bytes,f.path);
  assert.equal(sha(bytes),f.sha256,f.path);
  if(host)console.log(f.path,f.bytes,f.sha256);
}
console.log('manifestSha256',digest);
if(flag==='--report'){
  const {dryRun}=await import('./probe.mjs');
  const r=JSON.parse(readFileSync(arg));
  const template=JSON.parse(readFileSync(resolve(root,'report-template.json')));
  assert.deepEqual(Object.keys(r).sort(),Object.keys(template).sort());
  assert.equal(r.environment,'muse-private-test');
  assert.equal(r.manifestSha256,digest);
  assert.equal(r.version,manifest.version);
  for(const field of ['sdkVersion','buildAlias','storeAlias','sdkEvidence','ownerEvidence',
    'isolationEvidence','dispatchEvidence','reopenEvidence','revocationEvidence']){
    assert(typeof r[field]==='string' && r[field].trim().length>0,field);
  }
  for(const key of ['entryReady','dispatchCount','testAccessRevoked','sdkTypecheck','quotaAttribution',
      'generatedModel','trustedHostCallback'])
    assert.equal(r[key],({entryReady:false,dispatchCount:0,testAccessRevoked:true,sdkTypecheck:true,
      quotaAttribution:null,generatedModel:null,trustedHostCallback:null})[key],key);
  assert.deepEqual(r.blocked,[]);
  assert.deepEqual(r.untested,template.untested);
  const hash=r.phases[1]?.result?.sha256;
  assert.match(hash,/^[a-f0-9]{64}$/);
  const inspect={generateMedia:true,spawnTask:true,status:true,blobs:true,fixture:await dryRun()};
  assert.deepEqual(r.phases,['inspect','put','reopen'].map(phase=>({
    phase,result:phase==='inspect'?inspect:{bytes:64,sha256:hash},dispatchCount:0
  })));
  console.log('Report consistent only. Review original host evidence separately.');
}
