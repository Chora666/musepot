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
assert((mode==='--merge'&&arg&&extra.length===2)||!extra.length && (!mode || (mode==='--selftest'&&!arg) ||
  (['--tree','--report'].includes(mode)&&arg)),'Expected --merge AUDIT OWNER NEW_FILE, --tree ROOT, --selftest or --report FILE');
assert.equal(m.kind,'combined-zero-v2');
assert.equal(m.version,'1.0.23');
const dir='verification/portability/';
const server=['business','records','uploads','services','progress','sync'].map(n=>'prototype/install/'+n+'.mjs')
  .concat(['probe.mjs','media/probe.mjs','media/sdk-contract.ts','combined/server.mjs','combined/guards.mjs'].map(n=>dir+n));
const client=dir+'combined/client.mjs';
const local=['README.md','LICENSE','report-template.json',dir+'combined/check.mjs',dir+'combined/selftest.mjs'];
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
  const {reasons,closedAfterRevoke,roundStates,transactionReady}=await import('./guards.mjs');
  const {offline}=await import('./selftest.mjs');
  // Host results have crossed a JSON boundary, which drops undefined observations.
  const ref=JSON.parse(JSON.stringify(await offline()));
  if(mode==='--selftest'){
    console.log(JSON.stringify(ref,null,2));
  }else{
    const template=JSON.parse(readFileSync('report-template.json'));
    const hex=x=>typeof x==='string' && /^[a-f0-9]{64}$/.test(x);
    const shape=(obj,base)=>assert.deepEqual(Object.keys(obj).sort(),Object.keys(base).sort());
    const refId=x=>typeof x==='string' && /^E[0-9]{2,4}$/.test(x);
    let section='json';
    function validate(r){
      section='header';
      shape(r,template);
      shape(r.evidence,template.evidence);
      assert.equal(r.environment,'muse-private-test');
      assert.equal(r.version,m.version);
      assert.equal(r.manifestSha256,digest);
      assert.deepEqual(r.untested,template.untested);
      for(const k of ['generatedModel','quotaAttribution','trustedHostCallback'])assert.equal(r[k],null);
      assert(r.entryReady===null||r.entryReady===false);
      assert(r.dispatchCount===null||r.dispatchCount===0);
      assert(Array.isArray(r.blocked)&&r.blocked.every(code=>reasons.includes(code)));
      const pending=[];
      for(const k of ['sdkTypecheck','accessRevoked','durableRecheck']){
        assert(r[k]===null||typeof r[k]==='boolean');
        if(r[k]!==true)pending.push(k);
      }
      assert(r.scopeDigest===null||hex(r.scopeDigest));
      assert(r.buildAlias===null||typeof r.buildAlias==='string'&&/^B[0-9]{2,4}$/.test(r.buildAlias));
      assert(r.sdkVersion===null||typeof r.sdkVersion==='string'&&/^\d+\.\d+\.\d+$/.test(r.sdkVersion));
      for(const k of ['entryReady','dispatchCount','scopeDigest','buildAlias','sdkVersion'])
        if(r[k]===null)pending.push(k);
      section='evidence';
      const e=r.evidence;
      for(const [k,v] of Object.entries(e)){
        if(v===null)pending.push(k);
        else if(!['transactions','dispatch','revocation'].includes(k))assert(refId(v));
      }
      section='dispatch';
      if(e.dispatch!==null){
        const d=e.dispatch;
        assert(refId(d.ref));
        assert.deepEqual(d,{ref:d.ref,calibration:1,rejected:true,coverage:'all-app-exits',before:0,after:0});
        assert.equal(r.dispatchCount,0);
      }else assert.equal(r.dispatchCount,null);
      section='transactions';
      if(e.transactions!==null){
        const t=e.transactions;
        assert(refId(t.ref)&&transactionReady(t));
        shape(t,{ref:0,mode:0,boundRead:0,rollback:0,independentRead:0});
      }
      section='revocation';
      if(e.revocation!==null){
        const v=e.revocation;
        shape(v,{ref:0,scopeDigest:0,control:0,gate:0,readOnly:0,revokedAtCall:0,readAtCall:0});
        assert(refId(v.ref)&&hex(v.scopeDigest)&&closedAfterRevoke(r));
        assert(r.accessRevoked===true&&r.durableRecheck===true);
      }else assert(r.durableRecheck!==true);
      for(const k of ['audit','owner']){
        section=k;
        const current=r[k];
        if(current===null){pending.push(k);continue;}
        shape(current,ref[k]);
        for(const field of ['methods','runtime']){
          shape(current[field],ref[k][field]);
          for(const [name,value] of Object.entries(current[field])){
            assert.equal(typeof value,'boolean');
            if(!value)pending.push(k+'.'+name);
          }
        }
        for(const flag of ['viewerPresent','ownerShape'])assert.equal(typeof current[flag],'boolean');
        assert(!current.ownerShape||current.viewerPresent);
        if(k==='owner'&&!current.ownerShape)pending.push('owner identity');
        if(current.simulation===null)pending.push(k+' simulation');
        else assert.deepEqual(current.simulation,ref[k].simulation);
      }
      section='prerequisites';
      assert(Array.isArray(r.backend)&&r.backend.length<=5);
      assert(Array.isArray(r.media)&&r.media.length<=2);
      if(r.backend.length||r.media.length){
        assert(r.owner?.ownerShape===true && r.entryReady===false && r.dispatchCount===0);
        assert(e.inventory&&e.identity&&e.build&&r.scopeDigest&&r.buildAlias);
      }
      if(r.backend.length)assert(e.transactions);
      if(r.media.length)assert(e.blobIsolation);
      let stamp;
      for(const [i,p] of r.backend.entries()){
        const expected=ref.backend[i];
        section=expected.phase;
        assert.equal(p.phase,expected.phase);
        if(p.ok===false){
          assert.deepEqual(p,{phase:p.phase,ok:false});
          assert(i===r.backend.length-1 && r.blocked.includes(p.phase+'.failed'));
          pending.push('backend '+p.phase);
          break;
        }
        shape(p,expected);
        assert(Number.isSafeInteger(p.elapsedMs)&&p.elapsedMs>=0);
        for(const k of ['dispatchCount','ok','runtime','checks','sha256'])assert.deepEqual(p[k],expected[k]);
        if(i>=1&&i<=3){
          stamp??=p.fingerprint;
          assert(hex(stamp)&&stamp===p.fingerprint);
        }
      }
      for(const [i,p] of r.media.entries()){
        section=ref.media[i].phase;
        assert(hex(p.sha256)&&p.sha256===r.media[0].sha256);
        assert.deepEqual(p,{...ref.media[i],sha256:p.sha256});
      }
      section='phase-conflict';
      for(const p of [...r.backend,...r.media])if(p.ok!==false)
        assert(!r.blocked.some(code=>code.startsWith(p.phase+'.')));
      if(r.media.length!==2)pending.push('media');
      if(r.backend.length!==5)pending.push('backend');
      return pending;
    }

    try{
      const r=JSON.parse(readFileSync(arg));
      if(mode==='--merge'){
        const owner=JSON.parse(readFileSync(extra[0]));
        validate(r);validate(owner);
        section='merge';
        assert(r.audit && !r.owner && !r.backend.length && !r.media.length && owner.owner && !owner.audit);
        for(const k of ['version','environment','manifestSha256','scopeDigest','buildAlias','sdkVersion','entryReady']){
          assert(r[k]!==null && r[k]===owner[k]);
        }
        // Only a pre-authorization audit may be joined to the owner's record.
        for(const k of ['accessRevoked','durableRecheck','dispatchCount'])assert.equal(r[k],null);
        for(const [k,v] of Object.entries(r.evidence)){
          if(v===null)continue;
          assert(['inventory','build'].includes(k));
          assert(owner.evidence[k]===null||owner.evidence[k]===v);
          owner.evidence[k]=v;
        }
        assert(owner.sdkTypecheck===null||owner.sdkTypecheck===r.sdkTypecheck);
        owner.sdkTypecheck=r.sdkTypecheck;
        Object.assign(r,owner,{audit:r.audit,blocked:[...new Set([...r.blocked,...owner.blocked])]});
      }
      const pending=validate(r);
      section='output';
      if(mode==='--merge')writeFileSync(extra[1],JSON.stringify(r,null,2)+'\n',{flag:'wx',mode:0o600});
      console.log('Rounds',roundStates(r));
      if(pending.length||r.blocked.length){
        console.log('PARTIAL',pending,r.blocked);
        process.exitCode=2;
      }else console.log('Consistent observations only. Independently review host evidence.');
    }catch{
      console.error('INVALID',section);
      process.exitCode=1;
    }
  }
}
