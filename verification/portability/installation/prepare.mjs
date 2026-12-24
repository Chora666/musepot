import {execFileSync} from 'node:child_process';
import {build} from 'esbuild';
import {appendFileSync,cpSync,copyFileSync,renameSync,mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {buildHost,verify} from '../../../tools/space-host.mjs';

const proof=process.argv[3]==='--proof';
const root=resolve(process.argv[2]),dir=import.meta.dirname;
const hatch=join(root,'hatch'),out=join(root,'acceptance'),host=join(out,'host');
mkdirSync(root,{recursive:true});
execFileSync(process.execPath,[join(dir,'../../../node_modules/typescript/bin/tsc'),'--noEmit','--strict',
  '--module','esnext','--moduleResolution','bundler','--target','es2022',join(dir,'api-contract.mts')],{stdio:'inherit'});
if(proof)execFileSync(process.execPath,[join(dir,'../../../node_modules/typescript/bin/tsc'),'--noEmit','--strict',
  '--module','esnext','--moduleResolution','bundler','--target','es2022',join(dir,'proof/acceptance.d.mts')],{stdio:'inherit'});
await buildHost(hatch);
const {tag}=verify(hatch);
cpSync(hatch,host,{recursive:true,errorOnExist:true,force:false});
const c=join(host,'client/src'),s=join(host,'server/src');
renameSync(join(c,'App.tsx'),join(c,'Installed.tsx'));
renameSync(join(s,'actions.ts'),join(s,'installed.ts'));
for(const [f,dest] of [['actions.ts',s],['App.tsx',c],['acceptance.d.mts',c],['README.md',out],['owner.md',out],['pair.mjs',out],['check.mjs',out],['services.mjs',out],['receipt.mjs',out],['stage.mjs',out],['routes.mjs',out]])
  copyFileSync(join(dir,proof&&['actions.ts','acceptance.d.mts','README.md','owner.md','check.mjs'].includes(f)?'proof':'',f),join(dest,f));
copyFileSync(join(dir,'../workbench/mock.mjs'),join(out,'mock.mjs'));
copyFileSync(join(hatch,'binding.json'),join(out,'binding.json'));
await build({entryPoints:[join(dir,proof?'proof/client.jsx':'combined.jsx')],format:'esm',target:'es2022',platform:'browser',jsx:'automatic',
  outfile:join(c,'acceptance.mjs'),bundle:true,minify:true,external:['react','./workbench.mjs']});
const business=join(dir,'../business');
execFileSync(process.execPath,[join(business,'bundle.mjs'),out],{cwd:business});
renameSync(join(out,'core.mjs'),join(s,'cases.mjs'));
copyFileSync(join(business,'server/src/core.d.mts'),join(s,'cases.d.mts'));
// Fix the contract to the exact same sample and Python canonical manifest as sidechat.py.
const binding=JSON.parse(execFileSync('python3',['-B','-c',`
import json
from transport import ROOT,sha,suite_hash,upload
raw=(ROOT/'docs/reference-data.json').read_bytes()
tables,_,manifest,digest=upload(json.loads(raw))
print(json.dumps(dict(suite=suite_hash(),sampleSha256=sha(raw),manifestSha256=digest,tablesSha256=sha(tables))))
`],{cwd:join(dir,'../../scripts'),encoding:'utf8'}));
appendFileSync(join(s,'cases.mjs'),'\nexport const contract='+JSON.stringify(binding)+';\n');
const hashes=join(out,'source-hashes.json');
const compiled=JSON.parse(readFileSync(hashes));
writeFileSync(hashes,JSON.stringify({...compiled,contract:binding,
  bundle:createHash('sha256').update(readFileSync(join(s,'cases.mjs'))).digest('hex')},null,2));
appendFileSync(join(s,'cases.d.mts'),'\nexport const contract:{suite:string;sampleSha256:string;manifestSha256:string;tablesSha256:string};\n');
copyFileSync(join(business,'schema.sql'),join(host,'suite.sql'));
copyFileSync(join(dir,'suite.ts'),join(s,'suite.ts'));
copyFileSync(join(dir,proof?'proof':'','review.py'),join(out,'review.py'));
copyFileSync(join(business,'compare.py'),join(out,'compare.py'));
const files=['suite.sql','server/src/cases.mjs','server/src/cases.d.mts','server/src/suite.ts','client/src/App.tsx','server/src/actions.ts','client/src/acceptance.d.mts','client/src/acceptance.mjs','client/src/acceptance.css'];
const rows=files.map(path=>[path,createHash('sha256').update(readFileSync(join(host,path))).digest('hex')]);
writeFileSync(join(out,'overlay.json'),JSON.stringify(Object.fromEntries(rows),null,2));
copyFileSync(join(dir,proof?'proof':'','plan.mjs'),join(out,'plan.mjs'));
copyFileSync(join(dir,'capture.mjs'),join(out,'capture.mjs'));
console.log(tag);
