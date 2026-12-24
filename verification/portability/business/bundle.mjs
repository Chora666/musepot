// Bundle pure functions from the same checkout as the six installed modules.
// Stop on a changed source boundary rather than silently bundling a Node adapter.
import {readFileSync as read,writeFileSync as write,mkdirSync} from 'node:fs';
import {build} from 'esbuild';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
const out=resolve(process.argv[2]);
process.chdir(fileURLToPath(new URL('.',import.meta.url)));
const root='../../../prototype/';
const source=name=>read(root+'server/'+name+'.ts','utf8');
const slice=(file,start,end)=>{
  const s=source(file),a=s.indexOf(start),b=end?s.indexOf(end,a):s.length;
  if(a<0||b<=a)throw Error('Missing source boundary '+file);
  return s.slice(a,b);
};
const pure=`
import {BIBLE_SECTIONS,OVERVIEW_FIELDS,SCRIPT_KINDS,EXT} from '../../../prototype/shared/labels.ts';
import {EN} from '../../../prototype/shared/i18n-en.ts';
import {z} from 'zod';
${slice('editing','export function checkTimeline','async function finish')}
export function snapshotOf(get,list,id){
  ${slice('io','export function projectMarkdown').replace('export function','function')}
  ${slice('projectPackage','const serial','export async function exportProject')}
  return snapshot(id);
}
export function archivePlan(graph,media){
  const {project,boards,docs,shots,takes,sources}=graph, id=project.id;
  const files=[],missing=[];
  for(const {id,file} of sources){
    const {name,mime,size,sha256}=file;
    const kind=/^(image|video|audio)/.exec(mime)?.[1]??'other';
    const path='07-media/'+kind+'/'+String(files.length+1).padStart(3,'0')+(EXT[mime]??'.bin');
    if(!media.has(id))throw Error('missing');
    files.push({id,name,mime,size,sha256,path});
  }
  const serial=i=>String(i+1).padStart(3,'0');
  ${slice('projectPackage','const pending =','const documentHashes')}
  return {manifest,readme};
}
export function recovery(get,list,update,host,deliver){
  const stages=[];
  const rememberStage=()=>{throw Error('unsupported stage');};
  ${slice('production','function fail(id:string)','async function deliver').replaceAll('export ','')}
  return {markInterrupted,checkInterrupted};
}
export function writing(get,readFile){
  const join=(_,path)=>path, FILES_DIR='';
  ${slice('ai','const assetRefs','export async function runAi').replace('export async','async')}
  return writingAssets;
}`;
mkdirSync(out,{recursive:true});
const result=await build({entryPoints:['runner.mjs'],inject:['./runtime.mjs'],bundle:true,format:'esm',platform:'browser',target:'es2022',
  write:false,minify:true,metafile:true,plugins:[{name:'pure',setup(b){
    b.onResolve({filter:/^product-pure$/},()=>({path:'pure.ts',namespace:'product'}));
    b.onLoad({filter:/.*/,namespace:'product'},()=>({contents:pure,resolveDir:process.cwd(),loader:'ts'}));
  }}]});
const hash=data=>createHash('sha256').update(data).digest('hex');
const sources=Object.keys(result.metafile.inputs).sort().map(path=>[path,path==='product:pure.ts'?hash(pure):hash(read(path))]);
const code=result.outputFiles[0].contents;
write(out+'/core.mjs',code);
write(out+'/source-hashes.json',JSON.stringify({bundle:hash(code),sources},null,2));
