// Maintainer-only. Neither the workbench nor the first-install verifier loads this tool.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {existsSync,mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {gunzipSync} from 'node:zlib';
import {ZipReader,Uint8ArrayReader,Uint8ArrayWriter} from '@zip.js/zip.js';
import {build} from 'esbuild';
import {binding,makePatch,older,revision} from './upgrade.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const repo='Chora666/musepot';
const first='1.0.26'; // Earliest supported private installation with the same storage contract.
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const cli=(command,...args)=>execFileSync(command,args,{cwd:root,encoding:'utf8',maxBuffer:32*1024*1024}).trim();

export function selectReleases(rows,target){
  assert(revision.test(target));
  const history=[];
  for(const row of rows){
    if(row.draft!==false||row.prerelease!==false||!row.published_at||!row.tag_name.startsWith('v'))continue;
    const version=row.tag_name.slice(1);
    if(!revision.test(version)||older(version,first)||!older(version,target))continue;
    const name='MusePot-v'+version+'.zip';
    const matches=row.assets.filter(asset=>asset.name===name);
    assert.equal(matches.length,1,'Expected one official archive: '+name);
    const [asset]=matches;
    assert(asset.state==='uploaded'&&Number.isSafeInteger(asset.size)&&asset.size>0&&
      /^sha256:[a-f0-9]{64}$/.test(asset.digest),'Unverified release metadata: '+name);
    history.push({version,name,size:asset.size,digest:asset.digest});
  }
  history.sort((a,b)=>a.version.localeCompare(b.version,'en',{numeric:true}));
  assert.equal(history[0]?.version,first,'Incomplete release history');
  assert.equal(new Set(history.map(a=>a.version)).size,history.length,'Duplicate release');
  return history;
}

export async function inspectRelease(bytes,asset,commit,target){
  assert(bytes.length===asset.size&&'sha256:'+sha(bytes)===asset.digest,'Archive mismatch: '+asset.name);
  const zip=new ZipReader(new Uint8ArrayReader(bytes),{useWebWorkers:false});
  try{
    const entries=await zip.getEntries();
    assert.equal(Buffer.from(zip.comment).toString(),commit,'Tag mismatch: '+asset.name);
    const read=async path=>{
      const found=entries.filter(e=>e.filename===path);
      assert(found.length===1&&!found[0].directory&&found[0].uncompressedSize<=16*1024*1024,
        'Expected one file: '+asset.name+' '+path);
      return Buffer.from(await found[0].getData(new Uint8ArrayWriter(),{checkSignature:true}));
    };
    const meta=JSON.parse(await read('version.json'));
    assert(meta.product==='MusePot'&&meta.revision===asset.version,'Version mismatch: '+asset.name);
    assert(meta.schema===target.schema&&meta.backupFormat===target.backupFormat,
      'Storage changes require migration: '+asset.name);
    const base=binding(JSON.parse(await read('hatch/binding.json')));
    assert.equal(base.revision,asset.version,'Binding mismatch: '+asset.name);
    assert.equal((await read('hatch/server/src/target.ts')).toString(),'export const target={slug:"",build:""};\n');
    const files=new Map();
    for(const f of base.files){
      const data=await read('hatch/'+f.path);
      assert(data.length===f.bytes&&sha(data)===f.sha256,'File mismatch: '+asset.name+' '+f.path);
      files.set(f.path,data);
    }
    return {base,files};
  }finally{await zip.close();}
}

// Only fixed, verified Hatch paths are materialized. Keep downloads outside the product ZIP.
export async function prepareUpgrade(temp,cache){
  const target=JSON.parse(readFileSync(join(root,'version.json')));
  const kit=join(temp,'hatch');
  const next=JSON.parse(readFileSync(join(kit,'binding.json')));
  assert.equal(next.revision,target.revision);
  const pages=JSON.parse(cli('gh','api','--paginate','--slurp','repos/'+repo+'/releases?per_page=100'));
  const bases=[];
  for(const asset of selectReleases(pages.flat(),target.revision)){
    const tag='v'+asset.version;
    const commit=cli('git','rev-parse','--verify','refs/tags/'+tag+'^{commit}');
    let file=join(cache,asset.name);
    if(!existsSync(file)){
      file=join(temp,asset.name);
      cli('gh','release','download',tag,'--repo',repo,'--pattern',asset.name,'--dir',temp);
    }
    const {base,files}=await inspectRelease(readFileSync(file),asset,commit,target);
    const dir=join(temp,asset.version);
    for(const [path,data] of files){
      mkdirSync(dirname(join(dir,path)),{recursive:true});
      writeFileSync(join(dir,path),data,{flag:'wx'});
    }
    writeFileSync(join(dir,'binding.json'),JSON.stringify(base));
    bases.push(base);
  }
  const patch=makePatch(kit,bases);
  writeFileSync(join(temp,'patch.gz'),patch);
  await build({entryPoints:[join(root,'tools/upgrade.mjs')],bundle:true,format:'esm',platform:'node',
    target:'node22',outfile:join(temp,'Upgrade.mjs')});
}

// Derive the supported installations and both checksums from the replayed artifacts.
export function upgradePrompt(source,patch,tool){
  const {bases,next}=JSON.parse(gunzipSync(patch));
  const tag='v'+next.revision;
  assert(source.startsWith('MusePot '+tag+' · '),'Wrong release for patch');
  const url='https://github.com/'+repo;
  const prefix=url+'/releases/download/'+tag+'/MusePot-'+tag+'-Upgrade';
  const asset=(suffix,bytes)=>prefix+suffix+'\n'+bytes.length+' 字节，SHA-256 '+sha(bytes)+'\n';
  return source+'仅适用于原版私人安装 '+bases.map(b=>'v'+b.revision).join('、')+
    '\n升级指南 '+url+'/blob/'+tag+'/UPGRADE.md\n'+asset('.json.gz',patch)+asset('.mjs',tool)+'\n'+
    readFileSync(join(root,'docs/private-upgrade.txt'),'utf8');
}
