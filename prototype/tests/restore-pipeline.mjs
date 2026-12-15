// 在临时 V2 副本根目录执行，每个进程使用单独的临时数据库。
import {mkdtempSync,readFileSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
const [phase,dir]=process.argv.slice(2);
if(!phase){
 const folder=mkdtempSync(join(tmpdir(),'musepot-roundtrip-'));
 for(const step of ['create','json','zip','complete']){
   execFileSync(process.execPath,['--import','tsx',process.argv[1],step,folder],{stdio:'inherit'});
 }
 process.exit(0);
}
assert.doesNotMatch(readFileSync('server/index.ts','utf8'), /fixture|demo\/render/);
process.env.DATA_DIR=mkdtempSync(join(tmpdir(),'musepot-restore-'));
process.env.API_PORT='0';
delete process.env.GEN_WEBHOOK_URL;
await import('./fixture.mjs');
const {server}=await import('../server/index.ts');
if(!server.listening)await once(server,'listening');
const root='http://127.0.0.1:'+server.address().port+'/api/';
const req=(route,body)=>fetch(root+route,body?{method:'POST',body:Buffer.isBuffer(body)?body:JSON.stringify(body)}:{});
const json=async(route,body)=>{const r=await req(route,body);assert(r.ok,route+' '+r.status);return r.json()};
const spec={prompt:'夜景',mode:'文生图',aspect:'16:9',video:false,label:'单卡',frame:0,refs:[]};
const start=node=>req('takes/render',{id:crypto.randomUUID(),node,spec});
const path=f=>join(dir,f);
try{
 if(phase==='create'){
   const canvas_id=(await json('t/canvases',{title:'隔离备份'})).id;
   const node=(await json('t/canvas_nodes',{canvas_id,type:'generate',title:'单卡',data:{mode:'t2i',prompt:'夜景'},x:0,y:0,w:300,h:240})).id;
   const task=await (await start(node)).json();
   const save=async(name,url)=>writeFileSync(path(name),Buffer.from(await (await req(url)).arrayBuffer()));
   await save('json','export.json?files=1');
   await save('zip','export.zip');
   const state=()=>json('t/takes/'+task.id);
   assert.equal((await state()).status,'running');
   for(let i=0;i<80&&(await state()).status==='running';i++)await delay(100);
   const done=await state();
   assert.equal(done.status,'done');
   await save('complete','export.json?files=1');
   writeFileSync(path('meta'),JSON.stringify({id:done.id,node,canvas_id,file:done.file}));
 }else{
   const {id,node,canvas_id,file}=JSON.parse(readFileSync(path('meta')));
   const load=name=>json('import.'+(name==='zip'?'zip':'json'),readFileSync(path(name)));
   await load(phase);
   const state=()=>json('t/takes/'+id);
   if(phase==='complete'){
     const item=await state(),files=await req('files/'+file);
     assert.equal(item.status,'done');assert.ok(!item.output_id&&item.node_id===node);assert.equal(files.status,200);
   }else{
     assert.equal((await state()).status,'failed');
     const edited={mode:'t2i',prompt:'保留编辑'};
     const patch=await fetch(root+'t/canvas_nodes/'+node,{method:'PATCH',body:JSON.stringify({data:edited})});
     assert.equal(patch.status,200);
     await load('complete');
     const result=await state();
     assert.equal(result.status,'done');
     assert.equal(result.file,file);assert.ok(!result.output_id&&result.node_id===node);
     assert.equal((await req('files/'+file)).status,200);
     assert.equal((await json('t/canvas_nodes/'+node)).data.prompt,edited.prompt);
     assert.equal((await json('t/canvas_nodes?canvas_id='+canvas_id)).filter(n=>n.type==='image').length,0);
     assert.equal((await json('t/takes?node_id='+node)).length,1);
   }
 }
}finally{server.close()}
