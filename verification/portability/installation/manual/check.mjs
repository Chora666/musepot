import {fixture} from './mock.mjs';
import {fixture as split} from './mock.mjs?second';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
for(const make of [fixture,split]){
  const f=make(),lab=async op=>JSON.parse((await f.act('lab',{op})).result);
  f.db.exec(readFileSync(new URL('./host/parts.sql',import.meta.url),'utf8'));
  const rpc=async q=>JSON.parse((await f.act('preview',{payload:JSON.stringify(q)})).result);
  const projects={op:'request',method:'GET',path:'/api/t/projects'};
  assert.equal(JSON.parse((await f.act('lab',{op:'start'},null)).result).status,403);
  assert.equal((await lab('inspect')).state,'empty');
  assert.equal((await rpc(projects)).status,403);
  if(make!==split){
    assert.equal((await lab('start')).status,409);
    assert.equal((await lab('pack')).status,403);
    assert.equal((await rpc(projects)).status,403);
    f.db.close();console.log('offline-only empty target closed');continue;
  }
  assert.equal((await lab('start')).state,'active');
  assert.equal((await lab('start')).status,409);
  const bytes=Buffer.alloc(270000,7);
  const hash=b=>createHash('sha256').update(b).digest('hex');
  const begin={op:'begin',path:'/api/files?name=test.mp4',mime:'video/mp4',size:bytes.length,sha:hash(bytes)};
  const r=await rpc(begin);
  assert.equal(r.status,make===split?200:413);
  if(make===split){
    const id=r.data.id;
    for(let i=0;i<3;i++){
      const b=bytes.subarray(i*131072,(i+1)*131072);
      assert.equal((await rpc({op:'put',id,index:i,base64:b.toString('base64'),sha:hash(b)})).status,200);
      if(!i)assert.deepEqual((await rpc(begin)).data.received,[0]);
    }
    assert.equal((await rpc({...begin,op:'commit',method:'POST',expected:0,id})).status,200);
    assert.equal((await lab('inspect')).stored,3);
  }
  assert.equal((await lab('seal')).state,'sealed');
  assert.equal((await rpc(projects)).status,403);
  assert.equal((await lab('start')).status,409);
  assert.equal(f.calls,0);f.db.close();
  console.log('offline-only',make===split?'split':'base',r.status,'seal 403');
}
