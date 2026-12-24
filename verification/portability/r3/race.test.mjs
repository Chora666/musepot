// Repository-only: two separate processes start from the same persisted version.
import {test} from 'node:test';
import {fork} from 'node:child_process';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {cell,ddl} from './store.mjs';

function open(file,name){
  return cell((sql,args)=>{
    const db=new DatabaseSync(file);
    try{
      db.exec('PRAGMA busy_timeout=5000');
      return db.prepare(sql).all(...args);
    }finally{db.close();}
  },'a'.repeat(64),name);
}

if(process.argv[2]==='writer'){
  const [, , ,file,name]=process.argv;
  const db=open(file,name);
  const draft=await db.load();
  draft.data.records=[{kind:'projects',id:name},{kind:'canvases',id:name}];
  const go=once(process,'message');
  process.send(draft.seq);
  await go;
  try{await db.commit(draft);process.send(200);}
  catch(e){process.send(e.status??500);}
  process.disconnect();
}else test('two OS processes compete on the same row without a shared queue',{timeout:20000},async t=>{
  const dir=mkdtempSync(join(tmpdir(),'mp-cas-'));
  const file=join(dir,'race.db');
  const db=new DatabaseSync(file);
  db.exec(ddl);
  db.close();
  const control=open(file,'parent');
  await control.start(Date.now()+60000);
  const workers=['one','two'].map(name=>fork(new URL(import.meta.url),['writer',file,name],
    {execArgv:['--experimental-sqlite'],env:{...process.env,NODE_TEST_CONTEXT:undefined}}));
  t.after(()=>{
    for(const w of workers)if(w.exitCode===null)w.kill();
    rmSync(dir,{recursive:true,force:true});
  });
  const exits=workers.map(w=>once(w,'exit'));
  const receive=async w=>(await once(w,'message'))[0];
  assert.deepEqual(await Promise.all(workers.map(receive)),[2,2]);
  const responses=workers.map(receive);
  for(const w of workers)w.send('go');
  const result=await Promise.all(responses);
  assert.deepEqual([...result].sort(),[200,409]);
  assert.deepEqual(await Promise.all(exits),[[0,null],[0,null]]);
  const final=await control.load();
  const winner=result[0]===200?'one':'two';
  assert.equal(final.seq,3);
  assert.deepEqual(final.data.records,[{kind:'projects',id:winner},{kind:'canvases',id:winner}]);
});
