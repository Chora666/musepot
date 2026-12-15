import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {compareRelease} from '../tools/check-update.mjs';

test('U1 仅比较可信来源的内部修订号，拒绝误包和不完整版本',()=>{
  const base=JSON.parse(readFileSync(new URL('../version.json',import.meta.url)));
  const compare=patch=>compareRelease(base,{...base,...patch});
  assert.equal(compare({}).result,'same');
  assert.equal(compare({revision:'1.0.1'}).result,'older');
  const [major,minor,patch]=base.revision.split('.').map(Number);
  assert.equal(compare({revision:[major,minor,patch+1].join('.')}).result,'newer');
  assert.equal(compareRelease({...base,revision:'1.0.9'},{...base,revision:'1.0.10'}).result,'newer');
  assert.equal(compare({schema:3}).dataChange,true);
  for(const patch of [{product:'unrelated'},{revision:'1.2'},{revision:'1.0.2-beta'},{schema:null},{author:''}])
    assert.throws(()=>compare(patch));
});
