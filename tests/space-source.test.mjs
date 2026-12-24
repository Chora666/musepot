import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {tsImport} from 'tsx/esm/api';
import {stage,checkInventory,sources} from '../tools/space-source.mjs';

const {createTransport}=await tsImport('../prototype/space/bridge.ts',import.meta.url);
const sha=data=>createHash('sha256').update(data).digest('hex');
const encode=bytes=>Buffer.from(bytes).toString('base64');
const connect=(fn,encoder=encode)=>createTransport(async ({payload})=>({result:JSON.stringify(await fn(JSON.parse(payload)))}),encoder);

test('space staging preserves the source tree and rejects mixed or incomplete builds',t=>{
  const dir=mkdtempSync(join(tmpdir(),'mp-stage-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const files=stage(dir);
  checkInventory(files);
  const entry=readFileSync(join(dir,'client/src/App.tsx'),'utf8');
  assert.match(entry,/import \{ bytesToBase64 \} from '@hatch\/space-sdk\/client'/);
  assert.match(entry,/createMusePot\(input => api\.musepot\(input\), bytesToBase64,/);
  for(const f of files.filter(f=>/\.[mt]sx?$/.test(f.path)))
    assert.doesNotMatch(readFileSync(join(dir,f.path),'utf8'),/String\s*\.\s*fromCharCode\s*\(\s*\.\.\./,f.path);
  assert.equal(files.find(f=>f.path==='client/src/version.json').sha256,sha(readFileSync('version.json')));
  assert.throws(()=>stage(dir));
  assert.equal(sources().digest,JSON.parse(readFileSync('MUSE-REPORT.json')).frontend.digest);
  for(const name of ['src/Startup.tsx','src/pages/Canvas.tsx','src/Muse.tsx','src/App.tsx','shared/genres.ts','shared/direction.ts','templates/narrative/suspense.json']){
    const item=files.find(f=>f.path==='client/src/musepot/'+name);
    assert.equal(item.sha256,sha(readFileSync('prototype/'+name)));
  }
  assert.equal(files.filter(f=>f.path.includes('/templates/')).length,13);
  assert.throws(()=>checkInventory([...files.slice(1),files[1]]));
  assert.throws(()=>checkInventory(files.map(f=>({...f,bytes:0}))));
});

test('staged server modules import independently and capture rejects edited sources',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'mp-server-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const cli=(...args)=>execFileSync(process.execPath,['tools/space-source.mjs',...args],{stdio:'pipe'});
  cli('stage',dir);
  const manifest=JSON.parse(readFileSync(join(dir,'manifest.json')));
  assert.deepEqual(manifest.server.map(f=>f.path),['progress.mjs','sync.mjs','services.mjs','records.mjs','uploads.mjs','business.mjs']);
  assert.deepEqual(JSON.parse(cli('capture-server',dir)),manifest.server);
  for(const {path} of manifest.server){
    assert.ok(!manifest.files.some(f=>f.path.endsWith('/'+path)));
    await import(pathToFileURL(join(dir,path)).href);
  }
  for(const {path} of manifest.server){
    const file=join(dir,path),bytes=readFileSync(file);
    writeFileSync(file,'');
    assert.throws(()=>cli('capture-server',dir),error=>error.message.includes(path));
    writeFileSync(file,bytes);
  }
});

test('same-session writes serialize and stale or missing revisions cannot advance the client',async()=>{
  let rev=4;
  const seen=[];
  const request=connect(m=>{
    if(m.method==='GET')return {status:200,revision:rev,data:[]};
    seen.push(m.expected);
    if(m.expected!==rev)return {status:409,error:'stale'};
    return {status:201,revision:++rev,data:m.body};
  });
  const write=()=>request('/api/t/projects',{method:'POST',body:'{"title":"Project"}'});
  assert.equal((await write()).status,409);
  await request('/api/t/projects');
  for(const response of await Promise.all([write(),write()]))assert.equal((await response.json()).title,'Project');
  rev++;
  assert.equal((await write()).status,409);
  assert.equal((await write()).status,409);
  assert.deepEqual(seen,[4,5,6,6]);
  await assert.rejects(connect(()=>({status:200}))('/api/t/projects'),/revision/);
  await assert.rejects(request('https://invalid.example/'),/path/);
  await assert.rejects(request('/api/status',{signal:AbortSignal.abort()}),{name:'AbortError'});
});

test('resume by verified index, preserve bytes on out-of-order reads, reject corrupt transfers',async()=>{
  const size=128*1024;
  const bytes=Buffer.alloc(size*5+17,42);
  const chunks=[bytes.subarray(0,size)];
  const file={id:'file',size:bytes.length,mime:'video/mp4',sha:sha(bytes)};
  let broken='',active=0,peak=0;
  const request=connect(async m=>{
    if(m.op==='begin')return {status:200,data:{id:'file',received:[0]}};
    if(m.op==='put'){
      assert.equal(m.index,chunks.length);
      const part=Buffer.from(m.base64,'base64');
      assert.equal(m.sha,sha(part));chunks.push(part);
      return {status:201,data:m};
    }
    if(m.op==='commit'){
      assert.equal(m.sha,sha(Buffer.concat(chunks)));
      return {status:201,data:{id:m.id},revision:1};
    }
    if(m.op==='get'){
      peak=Math.max(peak,++active);
      await new Promise(resolve=>setTimeout(resolve,6-m.index));
      active--;
      return {status:200,data:{id:m.id,index:m.index,base64:chunks[m.index].toString('base64'),
        sha:broken==='part'?'bad':sha(chunks[m.index])}};
    }
    return {status:200,revision:chunks.length>1?1:0,file:m.path==='/api/status'?undefined:
      {...file,sha:broken==='whole'?'bad':file.sha}};
  });
  await request('/api/status');
  const response=await request('/api/files?name=test.mp4',{method:'POST',body:new Blob([bytes])});
  assert.equal(response.status,201);
  const read=()=>request('/api/files/file');
  assert.deepEqual(Buffer.from(await (await read()).arrayBuffer()),bytes);
  assert.equal(peak,4);
  await assert.rejects(request('/api/files/other'),/Wrong file/);
  broken='whole';await assert.rejects(read(),/digest/);
  broken='part';await assert.rejects(read(),/chunk/);
});

test('space uploads use the injected encoder for each chunk and preserve Markdown as UTF-8',async()=>{
  const text='# 灵感 🌧️\n'.repeat(10000);
  const raw=Buffer.from(text);
  const parts=[],sizes=[];
  const request=connect(m=>{
    if(m.op==='request')return {status:200,revision:0};
    if(m.op==='begin'){
      assert.equal(m.mime,'text/markdown');
      assert.equal(m.sha,sha(raw));
      return {status:200,data:{id:'md',received:[]}};
    }
    if(m.op==='put'){
      parts.push(Buffer.from(m.base64,'base64'));
      return {status:200,data:m};
    }
    assert.equal(m.op,'commit');
    assert.equal(m.path,'/api/import/markdown');
    assert.equal(m.expected,0);
    return {status:200,revision:1,data:{ideas:1}};
  },bytes=>{sizes.push(bytes.length);return encode(bytes);});
  await request('/api/status');
  await request('/api/import/markdown',{method:'POST',headers:{'content-type':'text/markdown'},body:text});
  assert.deepEqual(sizes,[131072,raw.length-131072]);
  assert.deepEqual(Buffer.concat(parts),raw);
});
