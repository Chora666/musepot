import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,readdirSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {tmpdir} from 'node:os';

test('allowlisted reproducible offline kit with disabled target',t=>{
  const dir=mkdtempSync(join(tmpdir(),'musepot-r5-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const env={...process.env}; delete env.NODE_TEST_CONTEXT;
  const cmd=(name,...args)=>execFileSync(name,args,{cwd:dir,env,encoding:'utf8'});
  for(const name of ['a','b'])cmd('python3',join(import.meta.dirname,'build.py'),name);
  const files=readdirSync(join(dir,'a'));
  assert.equal(files.length,2);
  const load=(folder,name)=>readFileSync(join(dir,folder,name));
  for(const file of files)assert.deepEqual(load('a',file),load('b',file));
  const zip=files.find(name=>name.endsWith('.zip'));
  const prompt=load('a',files.find(name=>name.endsWith('.txt'))).toString();
  const bytes=load('a',zip);
  for(const s of [zip,bytes.length.toString(),createHash('sha256').update(bytes).digest('hex')])assert(prompt.includes(s));
  cmd('python3','-m','zipfile','-e',join('a',zip),'kit');
  const actual=readdirSync(join(dir,'kit'),{recursive:true,withFileTypes:true}).filter(f=>!f.isDirectory())
    .map(f=>join(f.parentPath,f.name).slice(join(dir,'kit').length+1));
  assert.deepEqual(actual.sort(),['LICENSE','README.md','SHA256SUMS','client/src/App.tsx','elapsed.test.mjs','offline.mjs',
    'server/src/actions.ts','server/src/target.ts','verify.test.mjs']);
  assert.match(load('kit','server/src/target.ts').toString(),/slug: "", build: ""/);
  const sums=load('kit','SHA256SUMS').toString().trim().split('\n');
  assert.equal(sums.length,actual.length-1);
  for(const line of sums){
    const [sum,name]=line.split('  ');
    assert.equal(createHash('sha256').update(load('kit',name)).digest('hex'),sum);
    assert.doesNotMatch(load('kit',name).toString(),/\/Users\/|[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}|musepot-v1-0-23-r3-db-probe/);
  }
  const tap=cmd(process.execPath,'--experimental-sqlite','--test','kit/verify.test.mjs');
  assert.match(tap,/# pass 38\b/);
  assert.match(tap,/# skipped 0\b/);
});
