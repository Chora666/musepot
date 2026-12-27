// Minimal host verification fixture. Only the tagged release tool makes distribution archives.
import {createHash} from 'node:crypto';
import {mkdtempSync,readFileSync as read,readdirSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {ZipWriter,Uint8ArrayReader,Uint8ArrayWriter} from '@zip.js/zip.js';
import {buildHost} from '../tools/space-host.mjs';
import {sources} from '../tools/space-source.mjs';

const tmp=mkdtempSync(join(tmpdir(),'mp-candidate-'));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
try{
  const {revision,files,server}=sources();
  const {tag}=await buildHost(join(tmp,'hatch'));
  const name='../MusePot-v'+revision+(process.argv[2]==='--stability'?'-D2-Stability4.zip':process.argv[2]==='--originals'?'-AgentOriginals.zip':process.argv[2]==='--agent-update'?'-AgentUpdate.zip':process.argv[2]==='--agent'?'-AgentTest.zip':process.argv[2]==='--update'?'-PrivateUpdate.zip':'-PrivateTest.zip');
  const writer=new ZipWriter(new Uint8ArrayWriter());
  const sums=[];
  async function add(path,bytes){
    await writer.add(path,new Uint8ArrayReader(bytes));
    sums.push(sha(bytes)+'  '+path);
  }
  for(const path of ['version.json','LICENSE','tools/space-host.mjs','tools/space-source.mjs',
    'prototype/server/sources.ts','prototype/install/index.html',
    ...files.filter(f=>f.path.startsWith('client/src/musepot/')).map(f=>f.path.replace('client/src/musepot/','prototype/')),
    ...server.map(f=>'prototype/install/'+f.path),
    ...readdirSync('prototype/install/hatch').sort().map(f=>'prototype/install/hatch/'+f)])await add(path,read(path));
  for(const item of readdirSync(join(tmp,'hatch'),{recursive:true,withFileTypes:true})){
    if(!item.isFile())continue;
    const path=join(item.parentPath,item.name);
    await add(path.slice(tmp.length+1),read(path));
  }
  await add('LICENSE-zod',read('node_modules/zod/LICENSE'));
  await add('SHA256SUMS',Buffer.from(sums.join('\n')+'\n'));
  const bytes=await writer.close();
  writeFileSync(name,bytes,{flag:'wx'});
  console.log({name,tag,files:sums.length,bytes:bytes.length,sha256:sha(bytes)});
}finally{rmSync(tmp,{recursive:true,force:true});}
