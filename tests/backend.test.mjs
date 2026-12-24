import test from 'node:test';
import { backendFixture } from './backend-fixture.mjs';
import assert from 'node:assert/strict';
import { execFileSync,spawnSync } from 'node:child_process';
import { mkdtempSync,readFileSync,renameSync,rmSync,writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { collect,compare,plan,template } from '../verification/scripts/verify.mjs';

const cwd=fileURLToPath(new URL('../',import.meta.url));
const options={cwd,encoding:'utf8'};
const read=path=>JSON.parse(readFileSync(path,'utf8'));
const write=(path,obj)=>writeFileSync(path,JSON.stringify(obj));
const node=(...args)=>execFileSync(process.execPath,['verification/scripts/verify.mjs',...args],options);
const python=(...args)=>execFileSync('python3',['-B','verification/scripts/sidechat.py',...args],options);

test('隔离门禁在写样本前生效，换目标或出现派发时终止',async()=>{
  const p=plan('empty','build','reference');
  const g={target:p.target,build:p.build,private:true,isolated:true,empty:true,dispatchDisabled:true,evidence:'probe'};
  let writes=0;
  const adapter={inspect:()=>g,audit:()=>({...g,dispatchCount:0}),observe:()=>{writes++;return {};}};
  for(const key of ['private','isolated','empty','dispatchDisabled','build','target','evidence']){
    await assert.rejects(collect(p,{...adapter,inspect:()=>({...g,[key]:false})}));
  }
  await assert.rejects(collect(p,{...adapter,audit:()=>({...g,dispatchCount:1})}));
  assert.equal(writes,0);
  await assert.rejects(collect(p,{...adapter,audit:()=>({...g,dispatchCount:0,target:writes?'changed':p.target})}));
  assert.equal(writes,1);
});

test('B01–B16 运行隔离原型，旁聊分片、独立解压和回执比对，拒绝旧轮次、错数据及越权',t=>{
  const dir=mkdtempSync(join(tmpdir(),'mp-backend-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const {summary,report,receipts,out,pf,p,collect:replay,chunks,snapshot}=backendFixture(dir);
  assert.equal(summary.code,0,JSON.stringify(summary.results));
  assert.equal(summary.results.length,16);
  assert.equal(JSON.parse(python('rehearse')).chunks,21);
  const self=JSON.parse(python('selftest'));
  assert.equal(self.source,'sample-only');
  assert.equal(self.seconds,17);
  assert.deepEqual(self.chosen,[1,2,3]);
  assert.equal(self.suite,p.suite);
  assert.throws(()=>compare(p,report));
  assert.deepEqual(JSON.parse(node('--template',pf)),template(p));
  assert.equal(JSON.parse(node('--plan','copy','version')).suite,p.suite);
  const operations=read(join(out,'operations.json'));
  assert.deepEqual(operations.observedKeys.B03,['staleRejected','story','history']);
  assert.ok(!JSON.stringify(operations).includes('results.json'));
  const guard=join(receipts,'guard.json');
  assert.equal(JSON.parse(node('--preflight',pf,guard)).runId,p.runId);
  for(const f of snapshot.files){
    const parts=chunks.filter(c=>c.id===f.id).sort((a,b)=>a.index-b.index);
    assert.equal(parts[0].total,parts.length);
    assert.equal(parts.map(c=>c.base64).join(''),f.base64);
  }
  const native=join(dir,'native-input');
  python('native',pf,native);
  snapshot.files.forEach((_,i)=>{
    const part=read(join(native,'file-'+(i+1)+'-1.json'));
    const bytes=readFileSync(join(native,'native','file-'+(i+1)+'.bin'));
    assert.equal(bytes.toString('base64'),snapshot.files.find(file=>file.id===part.id).base64);
  });
  for(const key of ['B01','B07']){
    const original=join(receipts,key+'-2.json'),output=join(dir,'part.json');
    renameSync(original,output);
    const receive=(...args)=>JSON.parse(python('receive',pf,receipts,key,...args));
    assert.deepEqual(receive().missing,[2]);
    const bad=join(dir,'bad.json');
    for(const change of [{runId:'wrong'},{base64:'AAAA'},{id:'B08'}]){
      write(bad,{...read(output),...change});
      assert.throws(()=>receive(bad));
    }
    assert.equal(receive(output).complete,true);
    assert.equal(receive(output).complete,true);
    assert.deepEqual(readFileSync(original),readFileSync(output));
  }
  const r=replay();
  const check=data=>compare(p,data,'muse-isolated',receipts);
  assert.equal(check(r).code,0);
  assert.throws(()=>compare(p,r));
  assert.equal(r.platformDispatchCount,null);
  function change(name,mutate,verify=()=>assert.throws(replay)){
    const path=join(receipts,name+'.json'),original=readFileSync(path),record=JSON.parse(original);
    mutate(record);
    write(path,record);
    try {verify();} finally {writeFileSync(path,original);}
  }
  const readiness=()=>spawnSync('python3',['-B','verification/scripts/sidechat.py','readiness',pf,receipts],options);
  assert.deepEqual(JSON.parse(readiness().stdout).blockers,[]);
  const missing=spawnSync('python3',['-B','verification/scripts/sidechat.py','readiness',pf,join(dir,'no-receipts')],options);
  assert.equal(missing.status,2);
  const blockers=JSON.parse(missing.stdout).blockers;
  for(const key of ['platform.json','guard.json','actions.schema','storageAlias','guard.private','preflight'])
    assert.ok(blockers.includes(key));
  assert.equal(spawnSync(process.execPath,['verification/scripts/verify.mjs','--preflight',pf,join(dir,'no-receipts','guard.json')],options).status,1);
  change('platform',g=>{g.connectors=null;g.externalDispatch=0;g.publicWebRead=null;g.actions=g.actions.filter(a=>a.role!=='begin');},()=>{
    const result=readiness();
    assert.equal(result.status,2);
    assert.deepEqual(JSON.parse(result.stdout).blockers,['role.begin','connectors','publicWebRead','externalDispatch','preflight']);
    assert.throws(replay);
  });
  change('platform',g=>{
    g.actions.find(a=>a.role==='commit').schema={type:'object',properties:{probeChallenge:{type:'string'}}};
  },()=>{
    const result=readiness();
    assert.equal(result.status,2);
    assert.match(JSON.parse(result.stdout).blockers[0],/^probe-only\./);
    assert.throws(replay);
  });
  change('guard',g=>g.private=null,()=>assert.deepEqual(JSON.parse(readiness().stdout).blockers,['guard.private','preflight']));
  change('B03',b=>b.log='local-4');
  change('import',i=>i.log='local-4');
  change('guard',g=>g.counts.projects=1);
  change('platform',g=>g.publicWebRead=true);
  change('guard',g=>g.inventorySha256='stale');
  const pending=()=>spawnSync('python3',['-B','verification/scripts/sidechat.py','pending',pf,receipts],options);
  assert.equal(pending().status,0);
  change('progress',i=>i.acks.pop(),()=>{
    const result=pending();
    assert.equal(result.status,2);
    assert.deepEqual(Object.values(JSON.parse(result.stdout).missing),[[4]]);
  });
  change('progress',i=>i.acks[1].sha256='wrong',()=>assert.equal(pending().status,1));
  change('import',i=>i.tablesSha256='wrong');
  change('import',i=>i.acks.pop());
  change('import',i=>i.acks[0].duplicate=true);
  change('import',i=>i.acks.splice(1,0,{...i.acks[0],duplicate:true}),()=>assert.equal(check(replay()).code,0));
  change('import',i=>i.commits[1].idMap.projects.train='wrong');
  change('B01',b=>b.readSession=b.writeSession);
  change('B01-1',b=>b.runId='old');
  change('B07-2',b=>b.base64='AAAA');
  change('B07',b=>b.artifact.sha256='bad');
  change('B08',b=>b.injectionAction='fixture-read');
  change('B09',b=>b.seq=1);
  for(const name of ['B12','B13','B14','B15','B16']){
    change(name,b=>{delete b.observed[Object.keys(b.observed)[0]];},()=>assert.equal(check(replay()).code,1));
  }
  change('formal',b=>b.actions.push(read(join(receipts,'platform.json')).actions[7]));
  change('formal',b=>b.actions[0].schema.type='array');
  change('audit',a=>a.dispatchCount=1);
  const partial=()=>assert.equal(check(replay()).code,2);
  change('audit',a=>a.dispatchCount=null,partial);
  change('formal',f=>f.blocked='正式版未获授权',partial);
  change('B08',r=>Object.assign(r,{blocked:'无法注入',observed:null}),partial);
  change('B03',b=>b.observed.story='private-text',()=>{
    const result=check(replay());
    assert.equal(result.code,1);
    assert.deepEqual(result.results[2].differences,['story']);
    assert.ok(!JSON.stringify(result).includes('private-text'));
  });
  const file=join(dir,'report.json');
  const cli=()=>spawnSync(process.execPath,['verification/scripts/verify.mjs','--check',pf,file],options).status;
  write(file,r);
  assert.equal(cli(),0);
  change('audit',a=>a.dispatchCount=null,()=>{
    write(file,replay());
    assert.equal(cli(),2);
  });
  write(file,r);
  renameSync(join(receipts,'B07-1.json'),join(dir,'missing.json'));
  assert.equal(cli(),1);
  renameSync(join(dir,'missing.json'),join(receipts,'B07-1.json'));
  for(const change of [{runId:'other'},{build:'old'},{target:'wrong'},{dispatchCount:1},{sampleSha256:'bad'},
    {platformDispatchCount:0},{results:r.results.slice(1)},{results:r.results.toReversed()}])
    assert.throws(()=>check({...r,...change}));
  write(guard,{...read(guard),isolated:false});
  assert.equal(spawnSync(process.execPath,['verification/scripts/verify.mjs','--preflight',pf,guard],options).status,1);
});
