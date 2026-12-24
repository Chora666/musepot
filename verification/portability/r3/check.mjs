// Offline only. Run from the extracted root. Never run returned host code.
import assert from 'node:assert/strict';
import {readFileSync,lstatSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
const sha=b=>createHash('sha256').update(b).digest('hex');
const raw=readFileSync('manifest.json');
const digest=sha(raw);
const m=JSON.parse(raw);
const [mode,arg,...extra]=process.argv.slice(2);
assert((mode==='--merge'&&arg&&extra.length===3)||!extra.length && (!mode || (mode==='--selftest'&&!arg) ||
  (['--tree','--report'].includes(mode)&&arg)),'Expected --merge AUDIT OWNER EVIDENCE NEW_FILE, --tree ROOT, --selftest or --report FILE');
assert.equal(m.kind,'combined-zero-v3');
assert.equal(m.version,'1.0.23');
const dir='verification/portability/';
const server=['business','records','uploads','services','progress','sync'].map(n=>'prototype/install/'+n+'.mjs')
  .concat(['probe.mjs','media/probe.mjs','media/sdk-contract.ts','combined/guards.mjs','r3/store.mjs','r3/server.mjs'].map(n=>dir+n));
const client=dir+'combined/client.mjs';
const local=['README.md','LICENSE','evidence-template.json',dir+'r3/check.mjs',dir+'r3/selftest.mjs'];
assert.deepEqual(m.files.map(f=>f.path).sort(),[...server,client,...local].sort());
for(const f of m.files){
  assert.equal(f.role,server.includes(f.path)?'server':f.path===client?'client':'offline');
  if(mode==='--tree'&&f.role==='offline')continue;
  const path=resolve(mode==='--tree'?arg:'.',f.path);
  assert(lstatSync(path).isFile(),f.path);
  const bytes=readFileSync(path);
  assert.equal(bytes.length,f.bytes,f.path);
  assert.equal(sha(bytes),f.sha256,f.path);
}
if(!mode||mode==='--tree'){
  console.log(JSON.stringify({manifestSha256:digest,scope:mode?'actual-tree':'package',
    files:m.files.filter(f=>f.role!=='offline')},null,2));
}else{
  const {selftest}=await import('./selftest.mjs');
  const {plan,rounds}=await import('./server.mjs');
  const sample=JSON.parse(JSON.stringify(await selftest()));
  if(mode==='--selftest'){
    console.log(JSON.stringify(sample,null,2));
  }else{
    const read=file=>file==='-'?null:JSON.parse(readFileSync(file));
    const same=assert.deepEqual;
    const shape=(obj,ref)=>same(Object.keys(obj).sort(),Object.keys(ref).sort());
    const hex=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
    const missing=[];
    let section='input';
    try{
      const data=mode==='--merge'?{audit:read(arg),owner:read(extra[0]),evidence:read(extra[1])}:read(arg);
      shape(data,{audit:0,owner:0,evidence:0});
      const {audit,owner,evidence:e}=data;
      section='identity';
      const id=(audit??owner).identity;
      shape(id,sample.audit.identity);
      assert(id.version===m.version&&id.kit===m.kind&&id.manifestSha256===digest&&hex(id.scopeDigest));
      assert(typeof id.buildAlias==='string'&&/^B[0-9]{2,4}$/.test(id.buildAlias));
      assert(typeof id.sdkVersion==='string'&&/^\d+\.\d+\.\d+$/.test(id.sdkVersion));
      assert(typeof id.backend==='boolean'&&typeof id.media==='boolean');
      if(!id.backend)missing.push('backend');
      if(!id.media)missing.push('media');
      if(!audit)missing.push('audit');
      else{
        section='audit';
        shape(audit,sample.audit);
        same(audit.identity,id);
        assert(audit.entryReady===false||audit.entryReady===null);
        for(const key of ['viewerPresent','ownerShape'])assert(typeof audit[key]==='boolean');
        assert(!audit.ownerShape||audit.viewerPresent);
        for(const k of ['methods','runtime']){
          shape(audit[k],sample.audit[k]);
          for(const [name,v] of Object.entries(audit[k])){
            assert(typeof v==='boolean');
            if(!v)missing.push(name);
          }
        }
        if(audit.entryReady!==false)missing.push('entry');
        same(audit.simulation,sample.audit.simulation);
      }
      if(!owner)missing.push('owner');
      else{
        section='owner';
        shape(owner,sample.report);
        same(owner.identity,id);
        assert(owner.ownerShape===true&&owner.entryReady===false);
        for(const k of ['generatedModel','quotaAttribution','trustedHostCallback'])same(owner[k],null);
        for(const k of ['expired','revoked','independentRead','casObserved'])
          assert(owner[k]===null||typeof owner[k]==='boolean');
        assert([null,'finished','expired','interrupted','dispatch','browser-mismatch','browser-failed',
          'media-failed','backend-failed'].includes(owner.reason));
        assert(['closed','never-created','expired','temporary-only'].includes(owner.gateState));
        assert(owner.dispatchCount===null||owner.dispatchCount===0);
        assert(owner.calibration===1);
        assert((owner.revoked===true)===(owner.gateState==='closed')&&
          (owner.revoked===true)===(owner.reason!==null));
        if(owner.independentRead===true)assert(owner.revoked===true);
        const order=plan(id.backend,id.media).flat();
        assert(Array.isArray(owner.steps)&&owner.steps.length<=order.length);
        let fingerprint,blob;
        for(const [i,p] of owner.steps.entries()){
          section=order[i];
          assert(p.phase===section);
          const expected=sample.report.steps.find(q=>q.phase===section);
          shape(p,expected);
          const v=p.observed;
          if(expected.observed.checks){
            shape(v,expected.observed);
            assert(Number.isSafeInteger(v.elapsedMs)&&v.elapsedMs>=0);
            const ref={...expected.observed,elapsedMs:v.elapsedMs};
            if(ref.fingerprint){
              fingerprint??=v.fingerprint;
              assert(hex(fingerprint));
              ref.fingerprint=fingerprint;
            }
            same(v,ref);
          }else{
            blob??=v.sha256;
            assert(hex(blob));
            same(v,{...expected.observed,sha256:blob});
          }
        }
        section='terminal';
        assert(owner.pending===null||owner.pending===order[owner.steps.length]);
        assert(owner.complete===(owner.steps.length===order.length&&!owner.pending));
        same(owner.rounds,rounds(id,owner.steps,owner.pending,owner.reason));
        assert((owner.reason==='finished')===owner.complete);
        if(!owner.complete||owner.independentRead!==true||owner.casObserved!==true||owner.dispatchCount!==0)
          missing.push('incomplete');
      }
      section='evidence';
      shape(e,read('evidence-template.json'));
      for(const k of ['received','built']){
        if(e[k]===null)missing.push(k);
        else same(e[k],{manifestSha256:digest,scope:'actual-tree',files:m.files.filter(f=>f.role!=='offline')});
      }
      assert(['unknown','visible','absent'].includes(e.spaceItem));
      if(e.spaceItem!=='absent')missing.push('display-review');
      const reasons=['identity','sdk','storage','dispatch','cas','size','expiry','revocation','media','reopen',
        'interrupted','display','scope','inventory','backend','browser','authorization'];
      assert(Array.isArray(e.blocked)&&e.blocked.every(k=>reasons.includes(k)));
      for(const [k,v] of Object.entries(e)){
        if(['received','built','spaceItem','blocked'].includes(k))continue;
        if(v===null)missing.push(k);
        else assert(typeof v==='string'&&/^E[0-9]{2,4}$/.test(v));
      }
      section='output';
      if(mode==='--merge')writeFileSync(extra[2],JSON.stringify(data,null,2)+'\n',{flag:'wx',mode:0o600});
      if(missing.length||e.blocked.length){
        console.log('PARTIAL',missing,e.blocked);
        process.exitCode=2;
      }else console.log('Consistent observations only. Check independent evidence.');
    }catch{
      console.error('INVALID',section);
      process.exitCode=1;
    }
  }
}
