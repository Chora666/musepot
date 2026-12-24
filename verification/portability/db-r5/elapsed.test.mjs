// Offline real elapsed clock check. No simulated SQLite time function.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {fixture,start,sign} from './offline.mjs';

test('local SQLite wall-clock expiry and fresh read', {timeout:140000}, async t=>{
  const {api}=fixture(t,true);
  const a=await api.startInsert(start);
  assert(a.ok);
  const {runAlias}=a;
  assert.equal(a.expires-a.dbNowMs,120000);
  assert.equal((await api.casUpdate({proof:await sign(runAlias,'cas:A'),marker:'A'})).seq,1);
  assert.equal((await api.casUpdate({proof:await sign(runAlias,'cas:B'),marker:'B'})).update.rows,0);
  const large=await api.writeLarge({proof:await sign(runAlias,'writeLarge')});
  assert.equal(large.ok,true);
  assert.equal((await api.expiredUpdate({proof:await sign(runAlias,'expiredUpdate')})).code,'not-yet-expired');
  assert.equal((await api.closeProbe({reason:'finished',proof:await sign(runAlias,'close:finished')})).ok,false);
  await wait(a.expires-Date.now()+250);
  const expired=await api.expiredUpdate({proof:await sign(runAlias,'expiredUpdate')});
  assert.equal(expired.ok,true);
  assert.equal(expired.update.rows,0);
  const close=await api.closeProbe({reason:'finished',proof:await sign(runAlias,'close:finished')});
  assert(close.ok && close.revoked>=a.expires);
  const late=await api.lateUpdate({proof:await sign(runAlias,'lateUpdate')});
  assert(late.ok && late.update.rows===0);
  const final=await api.readState({});
  assert.notEqual(final.callAlias,close.callAlias);
  assert.equal(final.state.closedCallAlias,close.callAlias);
  assert.equal(final.state.runAlias,a.runAlias);
  assert.equal(final.state.bodySha256,large.expectedSha256);
  assert.equal(final.state.revoked,close.revoked);
});
