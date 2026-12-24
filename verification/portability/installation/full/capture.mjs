import {readFileSync as read,lstatSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const [root,slug]=process.argv.slice(2);
const inventory=JSON.parse(read(join(import.meta.dirname,'inventory.json')));
const {tag}=JSON.parse(read(join(import.meta.dirname,'binding.json')));
const sha=b=>createHash('sha256').update(b).digest('hex');
const actual=[];
for(const [path,hash] of Object.entries(inventory)){
  const file=join(root,path);
  assert(lstatSync(file).isFile());
  const data=read(file);
  if(slug&&path==='server/src/target.ts'){
    assert(/^musepot-train-(source|target)$/.test(slug));
    const input=read(join(import.meta.dirname,'host',path),'utf8');
    assert.equal(sha(input),hash);
    assert.equal(data.toString(),input.replace('slug:""',`slug:"${slug}"`).replace('build:""',`build:"${tag}"`));
  }else assert.equal(sha(data),hash,path);
  actual.push({path,bytes:data.length,sha256:sha(data)});
}
console.log(JSON.stringify({tag,configured:!!slug,actual}));
