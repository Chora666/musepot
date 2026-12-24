// Run on a private evidence directory. Never include captured data in a kit.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';

const read=name=>JSON.parse(readFileSync(join(process.argv[2],name+'.json'),'utf8'));
const sha=data=>createHash('sha256').update(data).digest('hex');
const build=read('move/binding').tag;
const [src,dst,packet,imported,replay]=['source0','target0','packet','imported','replay'].map(read);
const item=JSON.parse(packet.raw);
assert.match(build,/^mp-[0-9a-f]{64}$/);
assert.equal(sha(packet.raw),packet.sha256);
assert.equal(item.format,'musepot-workspace-1');
assert.equal(item.version,'1.0.23');
assert.equal(item.seq,1);
assert.equal(item.source,src.key);
assert.equal(item.destination,dst.key);
assert.notEqual(src.key,dst.key);
const stats={records:4,files:1,bytes:10};
for(const response of [packet,imported]){
  assert.equal(response.status,200);
  assert.equal(response.entryReady,false);
  assert.equal(response.sha256,packet.sha256);
  assert.deepEqual(response.stats,stats);
}
assert.equal(replay.status,409);
assert.equal(replay.entryReady,false);
const rows=JSON.parse(item.body);
assert.equal(rows.length,4);
const project=rows.find(r=>r.kind==='projects'),file=rows.find(r=>r.kind==='files'),chunk=rows.find(r=>r.kind==='_parts');
assert.equal(project.value.title,'灯塔');
assert.equal(chunk.id,file.id+':0');
const bytes=Buffer.from(chunk.value.base64,'base64');
assert.equal(bytes.toString(),'lighthouse');
assert.equal(bytes.length,file.value.size);
assert.equal(sha(bytes),file.value.sha256);
assert.equal(sha(bytes),chunk.value.sha);
const calls=new Set();
for(const [name,key,mode] of [['source0',src.key,'empty'],['target0',dst.key,'empty'],
    ['source1',src.key,'fixture'],...['target1','target2','target3'].map(n=>[n,dst.key,'locked'])]){
  const r=read(name),empty=mode==='empty';
  assert.match(r.invocation,/^[a-f0-9]{64}$/);
  assert(!calls.has(r.invocation));
  calls.add(r.invocation);
  assert.equal(r.status,200);
  assert.equal(r.build,build);
  assert.equal(r.key,key);
  assert.equal(r.mode,mode);
  assert.equal(r.seq,empty?0:1);
  assert.equal(r.entryReady,false);
  assert.equal(r.body,empty?null:sha(item.body));
  assert.deepEqual(r.stats,empty?null:stats);
  assert.equal(r.mock.request.model,'muse-video-2.0');
  assert.equal(r.mock.request.duration,30);
  assert.equal(r.mock.job.poll,'/v1/videos/mock');
  assert.equal(r.platformDispatchCount,null);
}
console.log({scope:'owner-page-fixture-only',reads:calls.size,stats,replay:409,entryReady:false,platformDispatchCount:null});
