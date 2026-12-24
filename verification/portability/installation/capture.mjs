import {readFileSync as read,lstatSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {verify} from '../tools/space-host.mjs';
const dir=import.meta.dirname;
const host=resolve(process.argv[2]);
const slug=process.argv[3];
const {tag,files}=verify(join(dir,'../hatch'));
const overlay=JSON.parse(read(join(dir,'overlay.json')));
const actual=[];
const renamed={'client/src/App.tsx':'client/src/Installed.tsx','server/src/actions.ts':'server/src/installed.ts'};
function check(path,expected){
  const file=join(host,path);
  assert(lstatSync(file).isFile());
  const data=read(file);
  const sha256=createHash('sha256').update(data).digest('hex');
  assert.equal(sha256,expected,path);
  actual.push({path,bytes:data.length,sha256});
}
for(const {path,sha256} of files)check(renamed[path]??path,sha256);
for(const [path,sha] of Object.entries(overlay))check(path,sha);
const target='server/src/target.ts';
let template=read(join(dir,'../hatch',target),'utf8');
if(slug){
  assert(/^[a-z0-9][a-z0-9-]*$/.test(slug));
  template=template.replace('slug:""',`slug:"${slug}"`).replace('build:""',`build:"${tag}"`);
}
check(target,createHash('sha256').update(template).digest('hex'));
console.log(JSON.stringify({tag,configured:Boolean(slug),actual}));
