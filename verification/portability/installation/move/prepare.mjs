import {buildHost} from '../../../../tools/space-host.mjs';
import {join,resolve} from 'node:path';
import {copyFileSync as copy,mkdirSync,renameSync,writeFileSync,rmSync} from 'node:fs';
const dir=resolve(process.argv[2]),host=join(dir,'host');
mkdirSync(dir,{recursive:true});
const {tag}=await buildHost(host);
// The diagnostic only mounts App.tsx. Do not retain a stale product manifest.
for(const f of ['binding.json','client/src/workbench.mjs','client/src/workbench.d.mts','client/src/workbench.css'])
  rmSync(join(host,f));
renameSync(join(host,'server/src/actions.ts'),join(host,'server/src/installed.ts'));
for(const [a,b] of [['actions.ts','host/server/src/actions.ts'],['App.tsx','host/client/src/App.tsx'],
  ['../../workbench/mock.mjs','mock.mjs'],['check.mjs','check.mjs']])copy(join(import.meta.dirname,a),join(dir,b));
writeFileSync(join(dir,'binding.json'),JSON.stringify({tag}));
console.log(tag);
