// Standalone capture. Run against the received and post-build files, never a generated list.
import {createHash} from 'node:crypto';
import {lstatSync,readFileSync,readdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';

const dir=resolve(process.argv[2]);
assert(lstatSync(dir).isDirectory());
const manifest=JSON.parse(readFileSync(join(import.meta.dirname,'STAGE/manifest.json')));
const hash=data=>createHash('sha256').update(data).digest('hex');
const metadata=Buffer.from(JSON.stringify(manifest,null,2)+'\n');
const expected=[...manifest.files,...manifest.server,{path:'manifest.json',bytes:metadata.length,sha256:hash(metadata)}];
function walk(root){
  return readdirSync(root,{withFileTypes:true}).flatMap(entry=>{
    if(entry.isDirectory())return walk(join(root,entry.name)).map(p=>entry.name+'/'+p);
    assert(entry.isFile());
    return [entry.name];
  });
}
const files=walk(dir).map(path=>{
  const data=readFileSync(join(dir,path));
  return {path,bytes:data.length,sha256:hash(data)};
});
assert.equal(files.length,expected.length);
for(const row of expected)assert.deepEqual(files.find(f=>f.path===row.path),row);
console.log(JSON.stringify({files}));
