// Repository-only synthetic reports. Never ship these as host results.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync,rmSync,readdirSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';

test('R3 archive, independent trees and report provenance',t=>{
  const dir=mkdtempSync(join(tmpdir(),'mp-kit-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  function run(status,cmd,...args){
    const p=spawnSync(cmd,args,{cwd:dir,encoding:'utf8'});
    assert.equal(p.status,status,args.join(' ')+' '+p.stderr);
    return p.stdout;
  }
  const build=fileURLToPath(new URL('./build.py',import.meta.url));
  for(const name of ['a','b'])run(0,'python3',build,name);
  const files=readdirSync(join(dir,'a'));
  for(const f of files)sameBytes('a/'+f,'b/'+f);
  function sameBytes(a,b){assert(readFileSync(join(dir,a)).equals(readFileSync(join(dir,b))));}
  const zip=files.find(n=>n.endsWith('.zip'));
  const prompt=readFileSync(join(dir,'a',files.find(n=>n.endsWith('.txt'))),'utf8');
  const bytes=readFileSync(join(dir,'a',zip));
  for(const value of [zip,String(bytes.length),createHash('sha256').update(bytes).digest('hex')])
    assert(prompt.includes(value));
  run(0,'python3','-m','zipfile','-e','a/'+zip,'.');
  const check=(rc,...args)=>run(rc,process.execPath,'--experimental-sqlite','verification/portability/r3/check.mjs',...args);
  const read=file=>JSON.parse(readFileSync(join(dir,file)));
  const save=(file,v)=>writeFileSync(join(dir,file),JSON.stringify(v));
  const pkg=JSON.parse(check(0));
  const tree=JSON.parse(check(0,'--tree',fileURLToPath(new URL('../../../',import.meta.url))));
  assert.deepEqual(tree.files,pkg.files);
  assert.equal(tree.files.filter(f=>f.role==='server').length,12);
  assert.equal(tree.files.filter(f=>f.role==='client').length,1);
  const {audit,report:owner}=JSON.parse(check(0,'--selftest'));
  for(const r of [audit,owner])r.identity.manifestSha256=pkg.manifestSha256;
  const evidence=read('evidence-template.json');
  for(const [i,k] of Object.keys(evidence).entries())evidence[k]='E'+(10+i);
  Object.assign(evidence,{received:tree,built:tree,spaceItem:'absent',blocked:[]});
  save('audit.json',audit);save('owner.json',owner);save('evidence.json',evidence);
  const merge=(rc,name,a='audit.json',o='owner.json')=>check(rc,'--merge',a,o,'evidence.json',name);
  merge(0,'combined.json');
  check(0,'--report','combined.json');
  merge(1,'combined.json');
  assert.deepEqual(read('combined.json'),{audit,owner,evidence});
  merge(2,'partial.json','audit.json','-');
  merge(2,'partial2.json','-');
  function verify(rc,change){
    const r=read('combined.json');
    change(r);
    save('test.json',r);
    check(rc,'--report','test.json');
  }
  for(const change of [
    r=>r.evidence.spaceItem='visible',r=>r.evidence.blocked=['display'],
    r=>r.owner.independentRead=false,r=>r.owner.dispatchCount=null,
    r=>r.evidence.isolation=null,r=>r.owner.casObserved=false
  ])verify(2,change);
  for(const change of [
    r=>r.audit.identity.scopeDigest='1'.repeat(64),r=>r.owner.identity.buildAlias='B99',
    r=>r.owner.entryReady=true,r=>r.owner.revoked=false,r=>r.owner.dispatchCount=1,
    r=>r.owner.generatedModel='claimed',r=>r.owner.steps[2].observed.url='private',
    r=>r.owner.steps[3].observed.sha256='b'.repeat(64),r=>r.owner.steps.splice(2,1),
    r=>r.owner.steps[0].observed.checks[0].ok=false,r=>r.owner.rounds=['ok'],
    r=>r.evidence.blocked=['private exception'],r=>r.evidence.built.files.pop()
  ])verify(1,change);
  save('owner.json',{...owner,identity:{...owner.identity,sdkVersion:'9.9.9'}});
  merge(1,'bad.json');
  assert.deepEqual(read('audit.json'),audit);
  writeFileSync(join(dir,'verification/portability/r3/server.mjs'),'changed');
  check(1);check(1,'--tree','.');
});
