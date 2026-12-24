import {build} from 'esbuild';
import {buildHost} from '../../../../tools/space-host.mjs';
import {readFileSync as read,writeFileSync as write,copyFileSync as copy,rmSync,mkdirSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve,join} from 'node:path';
const here=import.meta.dirname,kit=resolve(process.argv[2]),dir=join(kit,'host');
mkdirSync(kit,{recursive:true});
if(readdirSync(kit).length)throw Error('Use an empty directory');
const original=await buildHost(dir);
const client=join(dir,'client/src'),server=join(dir,'server/src');
rmSync(join(dir,'binding.json'));
copy(join(here,'actions.ts'),join(server,'actions.ts'));
function change(path,from,to){
  const before=read(path,'utf8');
  if(before.split(from).length!==2)throw Error(path);
  write(path,before.replace(from,to));
}
change(join(server,'adapter.ts'),'if(!privateBody&&approved?.entryReady!==true)return false;',
  'if(!preview||row?.state!=="active"||row.delivery!==null)return false;');
change(join(client,'workbench.d.mts'),'musepot:Invoke','preview:Invoke;lab:(input:{op:"start"|"seal"|"inspect"|"pack"|"fetchPart"|"prepare"|"stage"|"restore"|"verify";raw?:string;digest?:string;part?:string;data?:string;seq?:number})=>Promise<{result:string}>');
await build({entryPoints:[join(here,'panel.jsx')],bundle:true,format:'esm',target:'es2022',platform:'browser',jsx:'automatic',
  external:['react','react-dom'],inject:[resolve('prototype/install/hatch/browser-storage.mjs')],minify:true,
  define:{'process.env.NODE_ENV':'"production"'},outfile:join(client,'workbench.mjs')});
const core=await import(join(server,'core.mjs'));
change(join(dir,'schema.sql'),core.transferPartsDDL+';\n','');
write(join(dir,'parts.sql'),core.transferPartsDDL+';\n');
const digest=b=>createHash('sha256').update(b).digest('hex');
const paths=readdirSync(dir,{recursive:true}).filter(p=>/\.(sql|tsx?|mjs|mts|css)$/.test(p)).sort();
const inventory=Object.fromEntries(paths.map(p=>[p,digest(read(join(dir,p)))]));
write(join(kit,'inventory.json'),JSON.stringify(inventory,null,2));
write(join(kit,'binding.json'),JSON.stringify({tag:'mp-'+digest(JSON.stringify(inventory)),base:original.tag}));
copy(join(here,'../full/capture.mjs'),join(kit,'capture.mjs'));
change(join(kit,'capture.mjs'),'musepot-train-(source|target)','musepot-chunks23-(target|source)');
copy(join(here,'../../workbench/mock.mjs'),join(kit,'mock.mjs'));
change(join(kit,'mock.mjs'),'const product=process.argv[4]===\'--product\';','const product=true;');
change(join(kit,'mock.mjs'),'const host=product?base:resolve(base,\'host\');',"const host=resolve(base,'host');");
change(join(kit,'mock.mjs'),"'other':'offline'","'musepot-chunks23-source':'musepot-chunks23-target'");
copy(join(here,'check.mjs'),join(kit,'check.mjs'));
console.log(original.tag,paths);
