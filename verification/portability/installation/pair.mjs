// Cross-check inventories and builder observations. This cannot attest platform policy.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {verifyCompiled} from '../tools/space-host.mjs';

const root=resolve(process.argv[2]);
const profiles=['control','lab'].map(name=>{
  const dir=join(root,name);
  const p=JSON.parse(readFileSync(join(dir,'profile.json')));
  const control=name==='control';
  verifyCompiled(p,dir,control?'hatch':'acceptance');
  for(const key of ['target','storageAlias','storageEvidence','buildReceipt'])
    assert(typeof p[key]==='string' && p[key].trim() && !/^(?:null|unknown|n\/a)$/i.test(p[key].trim()),key);
  assert(p.private===true||p.private===null,'Expected a private observation or explicit unknown');
  assert.equal(p.entryReady,false);
  assert.equal(p.pendingMigrations,0);
  assert.deepEqual(p.durableRows,control?{mp_installation:0,mp_owner_check:0}:{mp_installation:0,mp_owner_check:0,mp_bsuite:0});
  assert.deepEqual(p.actions.map(action=>action.toLowerCase()).sort(),control?['musepot']:process.argv[3]==='--proof'?
    ['audit','inspect','musepot','runsuite','suitebegin','suitechunk','suiteexport','suiteread']:
    ['audit','inspect','musepot','preview','runsuite','suitebegin','suitechunk','suiteexport','suiteread','transition','verifyservices']);
  return p;
});
const [a,b]=profiles;
assert.equal(a.build,b.build);
for(const key of ['target','storageAlias'])assert.notEqual(a[key].trim(),b[key].trim(),key);
const unknown=profiles.filter(p=>p.private!==true).length;
if(unknown)process.exitCode=2;
console.log(JSON.stringify({build:a.build,matchedInventories:8,unknownPrivacy:unknown,source:'builder-observations',platformAttestation:null}));
