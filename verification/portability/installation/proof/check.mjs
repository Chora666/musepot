import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {fixture} from './mock.mjs';
import assert from 'node:assert/strict';
const modulePath=resolve(process.argv[2],'host/server/src/cases.mjs');
const {seed,contract}=await import(pathToFileURL(modulePath));
const hashes=JSON.parse(readFileSync(resolve(process.argv[2],'source-hashes.json')));
assert.equal(hashes.bundle,createHash('sha256').update(readFileSync(modulePath)).digest('hex'));
assert.deepEqual(hashes.contract,contract);
const phrase='启动一次后台验证';
for(const expire of [true,false]){
  const f=fixture();
  const act=async(...args)=>JSON.parse((await f.act(...args)).result);
  for(const name of ['inspect','audit','suiteBegin']){
    assert.equal((await act(name,{phrase},null)).status,403);
    assert.equal(f.queries,0);
  }
  const before=await act('inspect');
  assert.equal(before.state,'owner-empty');
  assert.equal(before.media.length,6);
  assert.ok(Object.values(before.counts).every(v=>v===0));
  for(const r of before.media){
    assert.deepEqual([r.invalid,r.denied,r.conflict,r.accepted,r.duplicate,r.received],[422,403,409,200,409,1],r.id);
  }
  const {session}=await act('suiteBegin',{phrase});
  assert.deepEqual(JSON.parse(session),before.session);
  assert.equal((await act('suiteBegin',{phrase})).status,409);
  if(expire)f.db.exec("UPDATE mp_bsuite SET expires=0");
  let count=0;
  for(const [id,body] of seed().files){
    for(let i=0;i<body.length;i+=32768){
      const args={id,index:1+i/32768,data:body.slice(i,i+32768),session};
      const ack=await act('suiteChunk',args);
      if(expire){assert.equal(ack.status,409);continue;}
      assert.equal(ack.duplicate,false);
      assert.equal(ack.sha256,createHash('sha256').update(Buffer.from(args.data,'base64')).digest('hex'));
      count++;
    }
  }
  if(expire){assert.equal((await act('runSuite',{session,phrase})).status,409);f.db.close();continue;}
  assert.equal(count,21);
  const runs=await Promise.all([1,2].map(()=>act('runSuite',{session,phrase})));
  assert.equal(runs.filter(r=>r.status===409).length,1);
  const finished=runs.find(r=>r.phase==='finished');
  assert.ok(finished);
  const state=await act('suiteRead',{kind:'state',index:0});
  assert.equal(state.report,finished.report);
  const report=JSON.parse(state.report);
  assert.equal(Object.keys(report.results).length,16);
  for(const id of ['B01','B07']){
    assert.ok(report.parts[id]>0);
    for(let index=0;index<report.parts[id];index++){
      const part=id==='B01'?await act('suiteRead',{kind:id,index}):await act('suiteExport',{index});
      assert.ok(part.data.length);
    }
  }
  const audit=await act('audit');
  assert.equal(audit.reportSha256,createHash('sha256').update(state.report).digest('hex'));
  assert.equal(audit.installationRows,0);
  assert.ok(audit.counts.projects>0);
  assert.equal(audit.platformDispatchCount,null);
  assert.equal(f.calls,0);
  f.db.close();
  console.log(JSON.stringify({scope:'offline-only',phase:state.phase,count,media:before.media}));
}
