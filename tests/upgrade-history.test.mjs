import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {Uint8ArrayReader,Uint8ArrayWriter,ZipWriter} from '@zip.js/zip.js';
import {inspectRelease,selectReleases,upgradePrompt} from '../tools/upgrade-history.mjs';
import {gzipSync} from 'node:zlib';

const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const release=version=>({tag_name:'v'+version,draft:false,prerelease:false,published_at:'2026-01-01',
  assets:[{name:'MusePot-v'+version+'.zip',size:10,digest:'sha256:'+'1'.repeat(64),state:'uploaded'}]});

test('MP-096 selects only earlier stable public releases, in numeric order',()=>{
  const rows=['1.0.100','1.0.26','1.0.9','1.0.99','1.0.101','1.0.102','1.0.97-rc1','1.0.097'].map(release);
  rows.push({...release('1.0.28'),draft:true},{...release('1.0.29'),prerelease:true},
    {...release('1.0.30'),published_at:null});
  assert.deepEqual(selectReleases(rows,'1.0.101').map(a=>a.version),['1.0.26','1.0.99','1.0.100']);
  assert.throws(()=>selectReleases([rows[1],rows[1]],'1.0.101'),/Duplicate/);
  assert.throws(()=>selectReleases([],'1.0.101'),/Incomplete/);
});

test('MP-096 missing or ambiguous official assets cannot reduce the advertised coverage',()=>{
  const row=release('1.0.29'),[a]=row.assets;
  for(const assets of [[],[a,a],[{...a,digest:null}],[{...a,size:0}],[{...a,state:'new'}],
    [{...a,name:'MusePot-v1.0.29-01-of-05.zip'}]]){
    assert.throws(()=>selectReleases([release('1.0.26'),{...row,assets}],'1.0.30'),/MusePot-v1.0.29.zip/);
  }
  assert.throws(()=>upgradePrompt('MusePot v1.0.30 · test',gzipSync('{"next":{"revision":"1.0.29"}}'),Buffer.alloc(1)),
    /Wrong release/);
});

test('MP-096 verify digest, tag, version and storage metadata before accepting any old code',async()=>{
  const target={product:'MusePot',revision:'1.0.26',schema:2,backupFormat:1};
  const zip=new ZipWriter(new Uint8ArrayWriter(),{useWebWorkers:false});
  await zip.add('version.json',new Uint8ArrayReader(Buffer.from(JSON.stringify(target))));
  const commit='a'.repeat(40);
  const bytes=await zip.close(Buffer.from(commit));
  const asset={name:'old.zip',version:target.revision,size:bytes.length,digest:'sha256:'+sha(bytes)};
  await assert.rejects(inspectRelease(bytes,{...asset,digest:'wrong'},commit,target),/Archive mismatch/);
  await assert.rejects(inspectRelease(bytes,asset,'other',target),/Tag mismatch/);
  await assert.rejects(inspectRelease(bytes,{...asset,version:'1.0.27'},commit,target),/Version mismatch/);
  for(const change of [{schema:3},{backupFormat:2}]){
    await assert.rejects(inspectRelease(bytes,asset,commit,{...target,...change}),/require migration/);
  }
  await assert.rejects(inspectRelease(bytes,asset,commit,target),/hatch\/binding.json/);
});
