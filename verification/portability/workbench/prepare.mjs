import {build} from 'esbuild';
import {resolve,join} from 'node:path';
import {realpathSync,mkdirSync,writeFileSync as write,copyFileSync as copy,readFileSync as read} from 'node:fs';
import {createHash} from 'node:crypto';
import {stage,sources,checkInventory} from '../../../tools/space-source.mjs';
import assert from 'node:assert/strict';

const dest=resolve(process.argv[2]);
const kit=resolve(dest,'host');
const source=resolve(dest,'stage');
const client=join(kit,'client/src'),server=join(kit,'server/src');
const hash=data=>createHash('sha256').update(data).digest('hex');
process.chdir(import.meta.dirname);
const manifest=sources();
assert.equal(manifest.revision,'1.0.23');
checkInventory(stage(source));
for(const file of manifest.server)assert.equal(hash(read(join(source,file.path))),file.sha256);
write(join(dest,'manifest.json'),JSON.stringify(manifest,null,2));
mkdirSync(client,{recursive:true});
mkdirSync(server,{recursive:true});
for(const f of ['server/src/actions.ts','server/src/target.ts','server/src/core.d.mts','client/src/App.tsx','client/src/workbench.d.mts','schema.sql'])copy(f,join(kit,f));
// Resolve both bridge imports to one module, including under macOS /var aliases.
const dir=realpathSync(join(source,'client/src'));
for(const f of ['panel.jsx','panel.css','port.mjs'])copy(f,join(dir,f));
copy('server.mjs',join(source,'server.mjs'));
copy('../../../prototype/install/hatch/main.mjs',join(dir,'workbench.mjs'));
write(join(dir,'legacy.mjs'),`import {createApp} from './workbench.mjs';
import {makeLab as panel} from './panel.jsx';
export const makeLab=api=>panel(api,createApp(api),false);`);
// Use the reference projection with the cold-cache behavior. No live association service.
const projection=read('../../../prototype/server/sources.ts','utf8').match(/export const short[^]*?(?=type Key =)/)?.[0];
assert(projection?.includes('function canvasSources(canvasId: string)'));
write(join(source,'sources.ts'),"import {shotPrompt,shotSeconds,shotSpec} from './client/src/musepot/shared/studio.ts';\nconst currentReferences=()=>undefined;\n"+
  projection.replace('function canvasSources(canvasId: string)','function canvasSources(canvasId: string,get,list)'));
const options={bundle:true,minify:true,format:'esm',target:'es2022',platform:'browser',metafile:true,
  nodePaths:[resolve('../../../node_modules')],define:{'process.env.NODE_ENV':'"production"'}};
const ui=await build({...options,jsx:'automatic',entryPoints:[join(dir,'legacy.mjs')],outfile:join(client,'workbench.mjs'),
  inject:[resolve('browser-storage.mjs')],external:['react','react-dom'],
  plugins:[{name:'lab-bridge',setup(b){
    b.onResolve({filter:/^(\.\/api|@hatch\/space-sdk\/client)$/},args=>{
      if(args.importer===join(dir,'App.tsx'))return {path:join(dir,'port.mjs')};
    });
  }}]});
const backend=await build({...options,entryPoints:[join(source,'server.mjs')],inject:[resolve('runtime.mjs')],outfile:join(server,'core.mjs')});
const imports=[...Object.values(ui.metafile.outputs),...Object.values(backend.metafile.outputs)].flatMap(x=>x.imports);
assert(imports.every(x=>x.path.startsWith("data:image/svg+xml,")||['react','react-dom','react/jsx-runtime'].includes(x.path)));
const files=['client/src/workbench.mjs','client/src/workbench.css','client/src/App.tsx','server/src/core.mjs','server/src/actions.ts','schema.sql'];
const digests=Object.fromEntries(files.map(f=>[f,hash(read(join(kit,f)))]));
const tag='wb-'+hash(JSON.stringify(digests));
write(join(dest,'binding.json'),JSON.stringify({tag,digests},null,2));
console.log(JSON.stringify({tag,frontend:manifest.files.length,server:manifest.server.length,source:manifest.digest}));
