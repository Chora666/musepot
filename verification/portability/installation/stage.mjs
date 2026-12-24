// Measure the separate, uncompiled handoff directory. Never synthesize a receipt from the manifest.
import {createHash} from 'node:crypto';
import {lstatSync,readFileSync,readdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import assert from 'node:assert/strict';
import {sources,checkInventory} from '../tools/space-source.mjs';

const root=resolve(process.argv[2]);
assert(lstatSync(root).isDirectory());
function scan(folder=''){
  return readdirSync(join(root,folder),{withFileTypes:true}).flatMap(item=>{
    const path=join(folder,item.name);
    if(item.isDirectory())return scan(path);
    assert(item.isFile(),path);
    const raw=readFileSync(join(root,path));
    return [{path,bytes:raw.length,sha256:createHash('sha256').update(raw).digest('hex')}];
  });
}
const files=scan(),manifest=sources();
const metadata=Buffer.from(JSON.stringify(manifest,null,2)+'\n');
checkInventory(files,[...manifest.files,...manifest.server,
  {path:'manifest.json',bytes:metadata.length,sha256:createHash('sha256').update(metadata).digest('hex')}]);
console.log(JSON.stringify({files}));
