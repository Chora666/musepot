import assert from 'node:assert/strict';
import {fixture} from './mock.mjs';
const f=fixture();
const inspect=async viewer=>JSON.parse((await f.act('inspect',{},viewer)).result);
assert.equal((await inspect(null)).state,'owner-required');
assert.equal(f.queries,0);
const first=await inspect(),second=await inspect();
assert.equal(first.state,'owner-empty');
assert.notEqual(first.invocation,second.invocation);
assert.deepEqual(first.media,second.media);
assert.equal(Object.keys(first.media).length,6);
for(const row of Object.values(first.media)){
  assert.match(row.digest,/^[0-9a-f]{64}$/);
  assert.deepEqual([row.denied,row.foreign,row.stale,row.providerBound,row.beforeDispatch],[403,403,409,false,false]);
}
const checks=[];
for(const action of ["begin","putChunk","commit","read","export","audit"]){
  const payload={probeChallenge:first.invocation};
  const call=async(args,viewer)=>JSON.parse((await f.act(action,args,viewer)).result);
  assert.equal((await call(payload,null)).status,403);
  assert.equal((await call({probeChallenge:"z".repeat(64)})).status,422);
  const item=await call(payload);
  assert.equal(item.action,action);
  assert.equal(item.status,412);
  checks.push(item);
}
assert.equal(f.queries,2);
assert.equal(f.calls,0);
assert.equal(f.db.prepare('select count(*) as n from mp_installation').get().n,0);
f.db.exec("INSERT INTO mp_installation(id,scope,state,expires,ledger,seq,body) VALUES(1,'x','locked',0,'[]',0,'[]')");
assert.equal((await inspect()).state,'not-empty');
console.log(JSON.stringify({...first,environment:'offline',checks,after:second}));
