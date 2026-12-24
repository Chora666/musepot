// Repository-only real elapsed clock check. No simulated SQLite time function.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {setTimeout as wait} from 'node:timers/promises';
import {fixture,start} from './offline.mjs';

test('local SQLite wall-clock expiry and fresh read', {timeout:140000}, async t=>{
  const {api}=fixture(t,true);
  const a=await api.startInsert(start);
  assert(a.ok);
  const {token}=a;
  assert.equal(a.expires-a.dbNowMs,120000);
  assert.equal((await api.casUpdate({token,marker:'A'})).seq,1);
  assert.equal((await api.casUpdate({token,marker:'B'})).update.rows,0);
  const large=await api.writeLarge({token});
  assert.equal(large.ok,true);
  assert.equal((await api.expiredUpdate({token})).code,'not-yet-expired');
  assert.equal((await api.closeProbe({reason:'finished',token})).ok,false);
  await wait(a.expires-Date.now()+250);
  const expired=await api.expiredUpdate({token});
  assert.equal(expired.ok,true);
  assert.equal(expired.update.rows,0);
  const close=await api.closeProbe({reason:'finished',token});
  assert(close.ok && close.revoked>=a.expires);
  const late=await api.lateUpdate({token});
  assert(late.ok && late.update.rows===0);
  const final=await api.readState({});
  assert.notEqual(final.callAlias,close.callAlias);
  assert.equal(final.state.closedCallAlias,close.callAlias);
  assert.equal(final.state.runAlias,a.runAlias);
  assert.equal(final.state.bodySha256,large.expectedSha256);
  assert.equal(final.state.revoked,close.revoked);
});
