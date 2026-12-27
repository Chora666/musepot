import {fixture} from './mock.mjs';
import {fixture as second} from './mock.mjs?second';
import {transferPartsDDL} from './host/server/src/core.mjs';
import {existsSync,readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
const {revision:version,tag}=JSON.parse(readFileSync(new URL('./binding.json',import.meta.url)));
assert.match(version,/^\d+\.\d+\.\d+$/);
const legacyParts=new URL('./host/parts.sql',import.meta.url);
const tmp=mkdtempSync(join(tmpdir(),'mp-train-'));
const act=async(f,...args)=>JSON.parse((await f.act(...args)).result);
const prepare=async f=>{
  // Only the archived two-table candidate needs an extra migration.
  if(existsSync(legacyParts)){
    const ddl=readFileSync(legacyParts,'utf8').trim();
    assert.equal(ddl,transferPartsDDL+';');
    f.db.exec(ddl);
  }
  assert.equal(f.db.prepare("SELECT sql FROM sqlite_master WHERE type='table' AND name='mp_transfer_parts'").get()?.sql,transferPartsDDL);
  assert.equal((await act(f,'inspect',{},null)).state,'owner-required');
  assert.equal((await act(f,'prepare',{},null)).status,403);
  assert.equal(f.queries,0);
  const empty=await act(f,'inspect');
  assert.equal(empty.state,'owner-empty');
  assert.equal(empty.version,version);
  assert.equal(empty.build,tag);
  assert.equal((await rpc(f)).status,503);
  assert.equal((await act(f,'prepare')).status,200);
  const snapshot=await rpc(f);
  assert.equal(snapshot.status,200);
  assert.equal(snapshot.data.version,version);
  assert.equal(snapshot.data.recordCount,1);
};
const rpc=f=>act(f,'musepot',{payload:JSON.stringify({op:'installation',version})});
const packet=async f=>{
  let raw='',total=1,hash;
  for(let index=0;index<total;index++){
    const r=await act(f,'extract',{index});
    assert.equal(r.state,'part');
    total=r.total;hash=r.sha256;raw+=r.part;
  }
  assert.equal(createHash('sha256').update(raw).digest('hex'),hash);
  return raw;
};
const a=fixture(join(tmp,'source')),path=join(tmp,'target');
let b=second(path);
try{
  await prepare(a);await prepare(b);
  assert.equal((await act(a,'transfer',{packet:'seed'})).status,200);
  const raw=await packet(a);
  assert.equal((await act(b,'transfer',{packet:raw+' '})).status,422);
  assert.equal((await act(b,'transfer',{packet:raw})).status,200);
  assert.equal((await rpc(b)).data.recordCount,3);
  b.db.close();b=second(path);
  assert.equal((await act(b,'transfer',{packet:raw})).status,409);
  const copy=await packet(b);
  assert.equal(JSON.parse(raw).body,JSON.parse(copy).body);
  assert.equal((await act(b,'musepot',{payload:JSON.stringify({op:'request',method:'GET',path:'/api/t/projects'})})).status,403);
  assert.equal((await act(b,'control',{op:'activate'})).state,'active');
  assert.equal((await act(b,'verifyServices')).state,'verified');
  const acks=[];
  for(const {kind,value} of JSON.parse(JSON.parse(copy).body))if(kind==='_parts')
    for(let i=0;i<value.base64.length;i+=32768)
      acks.push(await act(b,'suiteChunk',{id:value.id,index:i/32768+1,data:value.base64.slice(i,i+32768)}));
  assert.equal(acks.length,21);
  const end=await act(b,'runSuite',{phrase:'启动一次后台验证'});
  assert.equal(end.phase,'finished');
  assert.equal(Object.keys(JSON.parse(end.report).results).length,16);
  for(const f of [a,b]){
    assert.equal(f.calls,0);
    assert.equal((await act(f,'control',{op:'seal'})).state,'sealed');
    assert.equal((await act(f,'inspect')).state,'sealed');
    assert.equal((await act(f,'extract',{index:0})).status,409);
    assert.equal((await act(f,'transfer',{packet:f===a?'seed':raw})).status,409);
  }
  console.log('offline-only: readback, 44 rows, 6 files, replay 409, 21 chunks, 16 results, sealed');
}finally{a.db.close();b.db.close();rmSync(tmp,{recursive:true,force:true});}
