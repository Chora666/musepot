import {mkdirSync,writeFileSync as write} from 'node:fs';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import {fixture} from './mock.mjs';
const dir=resolve(process.argv[3]);
mkdirSync(dir);
const mock=fixture(dir),{db,act}=mock;
const viewer={source:'local',userId:'owner',authenticated:true,isOwner:true,ownerUserId:'owner',spaceSlug:'offline'};
const start={phrase:'启动一次后台验证'};
for(const v of [null,{...viewer,authenticated:false},{...viewer,delegate:true},{...viewer,source:'cloudflare'},{...viewer,spaceSlug:'other'}]){
  assert.equal((await act('inspect',{},v)).code,'owner-required');
  assert.equal((await act('start',start,v)).code,'denied');
  assert.equal((await act('run',{},v)).code,'denied');
}
assert.equal(mock.queries,0);
assert.equal((await act('inspect')).code,'owner-empty');
assert.equal((await act('start',{phrase:'no'})).code,'denied');
assert.equal((await act('run')).code,'not-claimed');
assert.equal((await act('start',start)).code,'seeded');
assert.equal((await act('start',start)).code,'not-empty');
assert.equal((await act('part',{kind:'B01',index:0})).code,'not-found');
const [finished,other]=await Promise.all([act('run'),act('run')]);
assert.equal(other.code,'not-claimed');
assert.deepEqual(finished,await act('inspect'));
const r=JSON.parse(finished.report);
console.log({scope:'offline handlers',count:Object.keys(r.results??{}).length,blocked:r.blocked});
assert.equal(finished.code,'finished');
assert.equal((await act('run')).code,'not-claimed');
write(dir+'/report.json',finished.report);
for(const [kind,count] of Object.entries(r.parts)){
  let data='';
  for(let index=0;index<count;index++)data+=(await act('part',{kind,index})).report;
  write(dir+'/'+kind,Buffer.from(data,'base64'));
}
db.close();
const timeoutDir=dir+'/timeout';
mkdirSync(timeoutDir);
const timeout=fixture(timeoutDir);
assert.equal((await timeout.act('start',start)).code,'seeded');
timeout.db.exec("UPDATE mp_bsuite SET expires=0 WHERE id='state'");
assert.equal((await timeout.act('run')).code,'not-claimed');
assert.equal((await timeout.act('inspect')).code,'expired');
assert.equal((await timeout.act('start',start)).code,'not-empty');
assert.equal(timeout.db.prepare("SELECT count(*) n FROM mp_bsuite WHERE phase='artifact'").get().n,0);
timeout.db.close();
