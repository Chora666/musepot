// Compare the four builder inventories against the local candidate.
// Measurement attests to file equality only. It never issues a platform guard.
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {checkInventory} from '../../../../tools/space-source.mjs';

const [kit,folder,slug]=process.argv.slice(2);
assert.match(slug,/^musepot-load23-(source|target)$/);
const read=name=>JSON.parse(readFileSync(join(folder,name+'.json')));
const run=(file,root)=>JSON.parse(execFileSync(process.execPath,[join(kit,file+'.mjs'),join(kit,root)]));
const stage=run('measure','STAGE'),mounted=run('capture','host');
const config=mounted.actual.find(f=>f.path==='server/src/target.ts');
const bytes=Buffer.from(readFileSync(join(kit,'host',config.path),'utf8')
  .replace('slug:""','slug:"'+slug+'"').replace('build:""','build:"'+mounted.tag+'"'));
config.bytes=bytes.length;
config.sha256=createHash('sha256').update(bytes).digest('hex');
for(const name of ['stage-received','stage-after-build'])checkInventory(read(name).files,stage.files);
for(const name of ['capture-before-build','capture-after-build']){
  const actual=read(name);
  assert.equal(actual.tag,mounted.tag);
  assert.equal(actual.configured,true);
  checkInventory(actual.actual,mounted.actual);
}
console.log(JSON.stringify({scope:'files-only',tag:mounted.tag,stage:stage.files.length,mounted:mounted.actual.length}));
