// Standalone. No install or network access required on either side.
import { readFileSync, readdirSync, lstatSync, writeFileSync, mkdirSync, copyFileSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const root=fileURLToPath(new URL('../',import.meta.url));
const revision=JSON.parse(readFileSync(join(root,'version.json'))).revision;
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const entry='client/src/App.tsx';
const versionPath='client/src/version.json';
const prefix='client/src/musepot/';
// Only static, versioned markup goes into the shadow root. No report HTML.
const page=readFileSync(join(root,'prototype/install/index.html'),'utf8');
const markup=page.match(/<style>[^]*?<\/main>/)?.[0];
if(!markup)throw Error('Missing installation view');
const wrapper=`import { createMusePot } from './musepot/space/entry';
import { api } from './api';
import { bytesToBase64 } from '@hatch/space-sdk/client';
export default createMusePot(input => api.musepot(input), bytesToBase64, ${JSON.stringify(markup)});
`;
const item=(path,bytes)=>({path,bytes:bytes.length,sha256:sha(bytes)});
const serverFiles=['progress.mjs','sync.mjs','services.mjs','records.mjs','uploads.mjs','business.mjs'];
const install=join(root,'prototype/install');
function serverInventory(dir){
  return serverFiles.map(path=>{
    const file=join(dir,path);
    if(!lstatSync(file).isFile())throw Error('Missing server module '+path);
    return item(path,readFileSync(file));
  });
}
function paths(){
  const files=['install/view.mjs'];
  for(const folder of ['src','shared','space','templates']){
    for(const file of readdirSync(join(root,'prototype',folder),{recursive:true})){
      const path=folder+'/'+file.replaceAll('\\','/');
      if(folder==='templates' ? !/^templates\/(?:index|[a-z-]+\/[a-z-]+)\.json$/.test(path) :
         !/\.(tsx?|css)$/.test(path)||path==='src/main.tsx')continue;
      files.push(path);
    }
  }
  return files.sort();
}
export function sources(){
  const files=paths().map(path=>item(prefix+path,readFileSync(join(root,'prototype',path))));
  files.push(item(versionPath,readFileSync(join(root,'version.json'))),item(entry,Buffer.from(wrapper)));
  return {revision,entry,files,digest:sha(JSON.stringify({revision,files})),server:serverInventory(install)};
}
function inventory(dir){
  const tree=join(dir,prefix);
  const files=readdirSync(tree,{recursive:true}).map(f=>prefix+f.replaceAll('\\','/')).sort();
  return [...files,versionPath,entry].flatMap(path=>{
    const location=join(dir,path);
    const stat=lstatSync(location);
    if(stat.isDirectory())return [];
    if(!stat.isFile())throw Error('Not a regular file: '+path);
    return [item(path,readFileSync(location))];
  });
}
export function stage(dir){
  mkdirSync(dir,{recursive:true});
  if(readdirSync(dir).length)throw Error('Use an empty staging directory');
  for(const path of paths()){
    const dest=join(dir,prefix,path);
    mkdirSync(dirname(dest),{recursive:true});
    copyFileSync(join(root,'prototype',path),dest);
  }
  copyFileSync(join(root,'version.json'),join(dir,versionPath));
  for(const name of serverFiles)copyFileSync(join(install,name),join(dir,name));
  writeFileSync(join(dir,entry),wrapper);
  return inventory(dir);
}
export function checkInventory(files,expected=sources().files){
  if(!Array.isArray(files)||files.length!==expected.length)throw Error('原件文件数不符');
  const seen=new Map(files.map(f=>[f.path,f]));
  for(const f of expected){
    const row=seen.get(f.path);
    if(row?.bytes!==f.bytes||row.sha256!==f.sha256)throw Error('原件缺失或已改写 '+f.path);
  }
}
export const checkpoints=['homeAgent','projectCards','canvasMenu','templateCT002','reopen','business'];
export function verifyFrontend(report,folder,receivedOnly=false,compiled=false){
  const receipt=JSON.parse(readFileSync(join(folder,'frontend-receipt.json'),'utf8'));
  if(receipt.revision!==revision||receipt.target!==report.target||(!receivedOnly&&receipt.build!==report.build)||
     receipt.entry!==entry||receipt.digest!==sources().digest)throw Error('前端回执版本、目标、构建或入口不符');
  checkInventory(receipt.received);
  checkInventory(receipt.serverReceived,serverInventory(install));
  if(receivedOnly)return;
  if(compiled){
    if(receipt.built?.length!==0||receipt.serverBuilt?.length!==0)throw Error('编译挂载不得混填原件');
  }else{
    checkInventory(receipt.built);
    checkInventory(receipt.serverBuilt,serverInventory(install));
  }
  const seen=new Set();
  for(const key of ['transfer','mount','actions',...checkpoints]){
    const evidence=receipt.evidence?.[key];
    if(typeof evidence!=='string'||evidence.trim().length<5||seen.has(evidence.trim()))
      throw Error('缺少独立的生效证据 '+key);
    seen.add(evidence.trim());
  }
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [cmd,dir]=process.argv.slice(2);
  const manifest=sources();
  if(cmd==='manifest')console.log(JSON.stringify(manifest,null,2));
  else if(cmd==='stage'&&dir){
    checkInventory(stage(dir));
    writeFileSync(join(dir,'manifest.json'),JSON.stringify(manifest,null,2)+'\n');
    console.log(revision,manifest.files.length,manifest.digest);
  }else if(cmd==='capture'&&dir){
    const files=inventory(dir);
    checkInventory(files);
    console.log(JSON.stringify(files,null,2));
  }else if(cmd==='capture-server'&&dir){
    const files=serverInventory(dir);
    checkInventory(files,manifest.server);
    console.log(JSON.stringify(files,null,2));
  }else if(cmd==='receipt'){
    console.log(JSON.stringify({revision,entry:manifest.entry,digest:manifest.digest,target:'',build:'',
      received:[],built:[],serverReceived:[],serverBuilt:[],evidence:Object.fromEntries(['transfer','mount','actions',...checkpoints].map(k=>[k,'']))},null,2));
  }else throw Error('space-source.mjs manifest | stage EMPTY_DIR | capture SPACE_ROOT | capture-server MODULE_DIR | receipt');
}
