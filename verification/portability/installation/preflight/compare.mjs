import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const [sample,...runs]=process.argv.slice(2).map(p=>JSON.parse(readFileSync(p)));
assert.equal(sample.environment,'offline');
assert.match(sample.build,/^mp-[a-f0-9]{64}$/);
assert.equal(Object.keys(sample.media).length,6);
assert.equal(runs.length,2);
const seen=new Set();
for(const data of runs){
  for(const row of [data,data.after]){
    assert.equal(row.state,'owner-empty');
    assert.equal(row.entryReady,false);
    assert.equal(row.installationRows,0);
    assert.equal(row.build,sample.build);
  }
  assert.deepEqual(data.media,sample.media);
  for(const key of ['generateMedia','agent','privileged'])assert.equal(typeof data.capabilities[key],'boolean');
  for(const key of ['private','isolated','platformDispatchCount','dispatchDisabled'])assert.equal(data[key],null);
  assert.deepEqual(data.checks.map(x=>x.action),['begin','putChunk','commit','read','export','audit']);
  for(const {action,request,invocation,status,reason,receipt} of data.checks){
    assert.equal(status,412);
    assert.equal(reason,'platform-proof-required');
    assert.equal(request,digest([data.build,action,data.invocation]));
    assert.equal(receipt,digest({action,request,invocation,status,reason}));
  }
  for(const row of [data,...data.checks,data.after]){
    assert.match(row.invocation,/^[a-f0-9]{64}$/);
    assert(!seen.has(row.invocation),'duplicate invocation');
    seen.add(row.invocation);
  }
}
assert.deepEqual(runs[0].capabilities,runs[1].capabilities);
console.log(JSON.stringify({scope:'application-only',distinctCalls:seen.size,refusals:12,
  capabilities:runs[0].capabilities,providers:Object.keys(sample.media).filter(k=>sample.media[k].providerBound),formalApproval:false}));
