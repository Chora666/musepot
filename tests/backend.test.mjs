import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync,spawnSync } from 'node:child_process';
import { mkdtempSync,readFileSync,readdirSync,rmSync,writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { collect,compare,plan,template } from '../verification/scripts/verify.mjs';

const cwd=fileURLToPath(new URL('../',import.meta.url));
const options={cwd,encoding:'utf8'};
const read=path=>JSON.parse(readFileSync(path,'utf8'));
const write=(path,obj)=>writeFileSync(path,JSON.stringify(obj));
const node=(...args)=>execFileSync(process.execPath,['verification/scripts/verify.mjs',...args],options);
const python=(...args)=>execFileSync('python3',['verification/scripts/sidechat.py',...args],options);

test('隔离门禁在写样本前生效，换目标或出现派发时终止',async()=>{
  const p=plan('empty','build');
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

test('B01–B11 运行隔离原型，旁聊分片、独立解压和回执比对，拒绝旧轮次、错数据及越权',t=>{
  const dir=mkdtempSync(join(tmpdir(),'mp-backend-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const receipts=join(dir,'receipts'),out=join(dir,'import'),pf=join(dir,'plan.json');
  const {summary,report}=JSON.parse(execFileSync(process.execPath,
    ['--import','tsx','verification/host-adapter/reference.mjs','--artifacts',receipts],options));
  assert.equal(summary.code,0,JSON.stringify(summary.results));
  assert.equal(summary.results.length,11);
  const p=JSON.parse(node('--plan','fixture-copy','test-build'));
  const self=JSON.parse(python('selftest'));
  assert.equal(self.source,'sample-only');
  assert.equal(self.seconds,17);
  assert.deepEqual(self.chosen,[1,2,3]);
  write(pf,p);
  assert.throws(()=>compare(p,report));
  assert.deepEqual(JSON.parse(node('--template',pf)),template(p));
  python('prepare',pf,out);
  const operations=read(join(out,'operations.json'));
  assert.deepEqual(operations.observedKeys.B03,['staleRejected','story','history']);
  assert.ok(!JSON.stringify(operations).includes('results.json'));
  const {revision,suite,target,build,runId}=p;
  const meta={revision,suite,target,build,runId,sampleSha256:p.input.sha256};
  const guard=join(receipts,'guard.json');
  write(guard,{...report.guard,...meta});
  assert.equal(JSON.parse(node('--preflight',pf,guard)).runId,runId);
  write(join(receipts,'audit.json'),{...meta,dispatchDisabled:true,dispatchCount:0,evidence:'test-counter'});
  const snapshot=read(join(receipts,'snapshot.json'));
  const chunks=readdirSync(out).filter(f=>f.startsWith('file-')).map(name=>read(join(out,name)));
  for(const f of snapshot.files){
    const parts=chunks.filter(c=>c.id===f.id).sort((a,b)=>a.index-b.index);
    assert.equal(parts[0].total,parts.length);
    assert.equal(parts.map(c=>c.base64).join(''),f.base64);
  }
  // Exercise the file transport with synthetic receipts only. Never publish them.
  for(const row of report.results){
    const record={...meta,evidence:'test/'+row.id};
    if(row.id==='B01')record.snapshot=snapshot;
    else if(row.id==='B07')record.projectId=snapshot.tables.projects[0].id;
    else record.observed=row.observed;
    write(join(receipts,row.id+'.json'),record);
  }
  const r=JSON.parse(python('collect',pf,receipts));
  assert.equal(compare(p,r).code,0);
  assert.equal(r.platformDispatchCount,null);
  for(const row of r.results){
    const key=Object.keys(row.observed)[0],value=row.observed[key];
    row.observed[key]='故意错误';
    const bad=compare(p,r);
    assert.equal(bad.code,1);
    assert.deepEqual(bad.results.find(x=>x.id===row.id).differences,[key]);
    row.observed[key]=value;
  }
  for(const change of [{runId:'other'},{build:'old'},{target:'wrong'},{dispatchCount:1},{sampleSha256:'bad'},
    {platformDispatchCount:0},{results:r.results.slice(1)},{results:r.results.toReversed()}])
    assert.throws(()=>compare(p,{...r,...change}));
  const file=join(dir,'report.json');
  for(const [code,data] of [[0,r],[2,{...r,dispatchCount:null}],[1,report]]){
    write(file,data);
    assert.equal(spawnSync(process.execPath,['verification/scripts/verify.mjs','--check',pf,file],options).status,code);
  }
  Object.assign(r.results[7],{blocked:'无回执注入动作',observed:null});
  assert.equal(compare(p,r).code,2);
  r.results[0].runId='old';
  assert.throws(()=>compare(p,r));
  write(guard,{...report.guard,...meta,isolated:false});
  assert.equal(spawnSync(process.execPath,['verification/scripts/verify.mjs','--preflight',pf,guard],options).status,1);
});
