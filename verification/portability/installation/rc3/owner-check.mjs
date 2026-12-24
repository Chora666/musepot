// Run from the extracted candidate root, with the product (never the acceptance overlay).
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fixture} from './mock.mjs';

assert.deepEqual(process.argv.slice(2),['hatch','offline','--product']);
const build=JSON.parse(readFileSync('hatch/binding.json')).tag;
const tmp=mkdtempSync(join(tmpdir(),'musepot-owner-'));
const file=join(tmp,'owner.sqlite');
const read={op:'installation',version:'1.0.23'};
const save={op:'ownerCheck',version:read.version,build,confirm:'save-owner-check'};
let f;
const call=async(q,v)=>JSON.parse((await f.act('musepot',{payload:JSON.stringify(q)},v)).result);
const counts=()=>['mp_installation','mp_owner_check'].map(table=>f.db.prepare('select count(*) n from '+table).get().n);
try{
  f=fixture(file);
  assert.equal((await call(save,null)).status,403);
  assert.equal(f.queries,0);
  for(const bad of [{confirm:''},{build:'wrong'},{version:'old'},{report:{}},{entryReady:true}])
    assert.equal((await call({...save,...bad})).status,403);
  for(let i=0;i<2;i++){
    const empty=await call(read);
    assert.equal(empty.status,503);
    assert.equal(empty.data.ownerCheckAvailable,true);
    assert.equal(empty.data.entryReady,false);
  }
  assert.deepEqual(counts(),[0,0]);
  const starts=await Promise.all([call(save),call(save)]);
  assert.deepEqual(starts.map(x=>x.status).sort(),[201,409]);
  const receipt=await call(read);
  assert.equal(receipt.status,200);
  assert.equal(receipt.data.phase,'ownerChecked');
  assert.equal(receipt.data.entryReady,false);
  assert.equal(receipt.data.build,build);
  assert.equal(receipt.data.checkedAt,f.db.prepare('select checked_at from mp_owner_check').get().checked_at);
  assert.equal(receipt.data.services.candidates.length,7);
  assert.deepEqual(receipt.data.services.direct,[]);
  assert.deepEqual(receipt.data.services.manual,['referenceImage','video','longVideo']);
  assert.equal(f.calls,0);
  f.db.close();
  f=fixture(file);
  assert.deepEqual(await call(read),receipt);
  assert.equal((await call(save)).status,409);
  for(const op of ['syncReport','installationSync','deliver','activate','callback'])
    assert.equal((await call({op})).status,403);
  assert.equal((await call({op:'request',method:'GET',path:'/api/projects'})).status,403);
  assert.deepEqual(counts(),[0,1]);
  assert.equal(f.calls,0);
  console.log(JSON.stringify({environment:'offline-only',build,starts:starts.map(x=>x.status),
    reopened:true,entryReady:false,installationRows:0,ownerRows:1,external:0}));
}finally{
  f?.db.close();
  rmSync(tmp,{recursive:true,force:true});
}
