import {fitCanvas} from './navigator.mjs';
import assert from 'node:assert/strict';
import {test,after} from 'node:test';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright';

process.env.DATA_DIR=mkdtempSync(join(tmpdir(),'musepot-safety-'));
process.env.API_PORT='0';
delete process.env.GEN_WEBHOOK_URL;
await import('./fixture.mjs');
const {server}=await import('../server/index.ts');
if(!server.listening) await once(server,'listening');
const root='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch();
after(async()=>{ await browser.close(); server.close(); });
async function api(path,body,method=body?'POST':'GET',expected=200){
  const r=await fetch(root+'/api/'+path,{method,body:body?JSON.stringify(body):undefined});
  const data=await r.json();
  assert.equal(r.status,expected,path+' '+JSON.stringify(data));
  return data;
}
const board=async()=> (await api('t/canvases',{title:'回归',project_id:'train'})).id;
const make=(canvas_id,x=0)=>api('t/canvas_nodes',{canvas_id,type:'generate',data:{mode:'t2i',prompt:'雨后'},title:'卡'+x,x,y:0,w:300,h:240});
const rows=(c,t='canvas_nodes')=>api('t/'+t+'?canvas_id='+c);
const edge=(a,b)=>({canvas_id:a.canvas_id,from_id:a.id,to_id:b.id,kind:'ref',ord:0});
const btn=(p,name)=>p.getByRole('button',{name,exact:true});
const card=(p,n)=>p.locator('[data-node="'+n.id+'"]');
const undo=p=>p.keyboard.press('Control+z');
async function open(t,a){
  const p=await browser.newPage({viewport:{width:1440,height:920},locale:'zh-CN'});
  t.after(()=>p.close());
  p.setDefaultTimeout(4500);
  await p.goto(root+'/#/canvas/'+a.canvas_id+'?focus='+a.id);
  await card(p,a).waitFor();
  await p.waitForLoadState('networkidle');
  await fitCanvas(p);
  return p;
}
async function drag(p,el,dx,dy){
  const b=await el.boundingBox(),x=b.x+b.width/2,y=b.y+b.height/2;
  await p.mouse.move(x,y); await p.mouse.down();
  await p.mouse.move(x+dx,y+dy,{steps:10}); await p.mouse.up();
}
async function eventually(fn){
  for(let i=0;i<80;i++){if(await fn())return; await delay(80);}
  assert.fail('状态未到达预期');
}

test('D01 右键目标独立于空选区、卡、多选和线，撤销恢复原连接',async t=>{
  const c=await board(),a=await make(c),b=await make(c,440);
  const line=await api('t/canvas_edges',edge(a,b));
  const p=await open(t,a);
  for(const select of [
    ()=>card(p,a).locator('.nh').click(),()=>p.keyboard.press('Escape'),
    ()=>p.keyboard.press('Control+a'),async()=>{
      await btn(p,'管理连线').click();
      await p.locator('.connections [aria-label^="管理"]').click();
      await p.locator('.edge.sel').waitFor({state:'attached'});
    }
  ]){
    await select();
    await card(p,b).locator('.nh').click({button:'right'});
    await p.getByText('删除',{exact:true}).last().click();
    await eventually(async()=> (await rows(c)).length===1);
    assert.deepEqual((await rows(c)).map(n=>n.id),[a.id]);
    assert.equal((await rows(c,'canvas_edges')).length,0);
    await card(p,b).waitFor({state:'detached'});
    await undo(p); await card(p,b).waitFor(); await p.locator('.edge-hit').waitFor({state:'attached'});
    assert.deepEqual((await rows(c,'canvas_edges')).map(e=>e.id),[line.id]);
  }
});

test('D20 第二项冲突整批回滚，删除与恢复包含连线',async()=>{
  const c=await board(),a=await make(c),b=await make(c,440);
  await api('t/canvas_edges',edge(a,b));
  const batch=(action,items,status)=>api('canvas/'+c+'/nodes',{action,items},'POST',status);
  const moves=[a,b].map(({id,x,y})=>({id,before:{x,y},after:{x:x+50,y}}));
  await batch('move',[moves[0],{...moves[1],before:{x:1,y:0}}],409);
  assert.deepEqual((await rows(c)).map(n=>n.x).sort((a,b)=>a-b),[0,440]);
  const ids=[a,b].map(({id})=>({id}));
  await batch('delete',[ids[0],{id:'missing'}],409);
  assert.equal((await rows(c)).length,2);
  assert.equal((await rows(c,'canvas_edges')).length,1);
  await batch('delete',ids);
  await batch('restore',[{id:'missing'},ids[1]],409);
  assert.equal((await rows(c)).length,0);
  await batch('restore',ids);
  assert.equal((await rows(c)).length,2);
  assert.equal((await rows(c,'canvas_edges')).length,1);
});

test('D20 多选拖动与删除，同一次撤销恢复整组',async t=>{
  const c=await board(),a=await make(c),b=await make(c,440);
  const p=await open(t,a);
  await p.keyboard.press('Control+a');
  await drag(p,card(p,a).locator('.nh'),65,26);
  await eventually(async()=> (await rows(c)).every(n=>n.y>0));
  const xs=(await rows(c)).map(n=>n.x).sort((a,b)=>a-b);
  assert.equal(xs[1]-xs[0],440);
  await p.keyboard.press('Delete');
  await card(p,b).waitFor({state:'detached'});
  assert.equal((await rows(c)).length,0);
  await undo(p); await card(p,b).waitFor();
  assert.deepEqual((await rows(c)).map(n=>n.x).sort((a,b)=>a-b),xs);
});

test('D09 拒绝自连、跨图、同向重复及批量改坏，重连后撤销不叠线',async()=>{
  const c=await board(),a=await make(c),b=await make(c,440),z=await make(await board());
  const path='t/canvas_edges';
  const e=await api(path,edge(a,b));
  for(const pair of [edge(a,a),edge(a,z),edge(a,b)]) await api(path,pair,'POST',409);
  await api(path+'/batch',{ids:[e.id],patch:{to_id:a.id}},'POST',409);
  await api(path+'/'+e.id,null,'DELETE');
  const fresh=await api(path,edge(a,b));
  await api(path+'/'+e.id+'/restore',{},'POST',409);
  assert.deepEqual((await rows(c,'canvas_edges')).map(e=>e.id),[fresh.id]);
});

test('D35 画布删除后拒绝迟到的建卡',async()=>{
  const c=await board();
  await api('t/canvases/'+c,null,'DELETE');
  await api('t/canvas_nodes',{canvas_id:c,type:'text'},'POST',409);
  assert.equal((await rows(c)).length,0);
});

test('D22 草稿保存失败保留撤销，重试只移除新卡和线',async t=>{
  const c=await board(),a=await make(c);
  const p=await open(t,a);
  await drag(p,card(p,a).locator('.port-right'),150,0);
  await btn(p.locator('.drop-menu'),'图片').click();
  await p.locator('.edge-hit').waitFor({state:'attached'});
  const field=p.getByLabel('提示词',{exact:true});
  const reject=r=>r.request().method()==='PATCH'?r.fulfill({status:503,json:{error:'模拟保存中断'}}):r.continue();
  await p.route('**/api/t/canvas_nodes/*',reject);
  await field.fill('草稿'); await field.blur(); await undo(p);
  await p.getByText(/撤销失败/).first().waitFor();
  assert.equal((await rows(c)).length,2);
  assert.equal(await p.getByText('已撤销',{exact:true}).count(),0);
  await p.unroute('**/api/t/canvas_nodes/*',reject);
  await undo(p);
  await p.locator('.edge-hit').waitFor({state:'detached'});
  assert.deepEqual((await rows(c)).map(n=>n.id),[a.id]);
});

test('D10 快速生成被拒可取消，重试只建一张生成卡',async t=>{
  const c=await board(),a=await make(c),p=await open(t,a),dialog=p.locator('.v-dialog');
  await p.keyboard.press('Escape'); await btn(p,'添加节点').click(); await btn(p,'快速生成').click();
  const prompt=p.getByLabel('快速提示词');
  await prompt.fill('雨后站台');
  const submit=async()=>{await btn(p.locator('.quick-gen'),'生成').click();await btn(dialog,'确认生成').click();};
  await p.route('**/api/takes/render',r=>r.fulfill({status:409,json:{error:'模拟拒单'}}),{times:1});
  await submit(); await p.getByText('模拟拒单').waitFor(); await btn(dialog,'关闭').click();
  assert.equal((await rows(c)).length,1);
  assert.equal((await rows(c,'takes')).length,0);
  assert.equal(await prompt.inputValue(),'雨后站台');
  await submit(); await dialog.waitFor({state:'detached'});
  const [task]=await rows(c,'takes');
  assert.equal((await rows(c)).find(n=>n.id===task.node_id).data.prompt,'雨后站台');
  await eventually(async()=> (await api('t/takes/'+task.id)).status==='done');
  assert.deepEqual((await rows(c)).map(n=>n.type),['generate','image']);
});

test('D27 接单后丢失回执，关闭并刷新后按原号核对',async t=>{
  const c=await board(),a=await make(c),p=await open(t,a),dialog=p.locator('.v-dialog');
  await p.keyboard.press('Escape'); await btn(p,'添加节点').click(); await btn(p,'快速生成').click();
  await p.getByLabel('快速提示词').fill('回执测试');
  const review=()=>btn(p.locator('.quick-gen'),'生成').click();
  await review();
  let payload;
  await p.route('**/api/takes/render',async route=>{
    payload=route.request().postDataJSON();
    await route.fetch(); await route.abort();
  },{times:1});
  await btn(dialog,'确认生成').click(); await p.getByText('提交状态未知').waitFor();
  await dialog.locator('footer').getByText('关闭').click();
  await p.reload(); await p.waitForLoadState('networkidle');
  if(!await p.locator('.quick-gen').count()) {
    await p.keyboard.press('Escape'); await btn(p,'添加节点').click(); await btn(p,'快速生成').click();
  }
  await review(); await btn(dialog,'核对状态').click();
  await dialog.waitFor({state:'detached'});
  assert.equal((await api('takes/render',payload)).id,payload.id);
  assert.deepEqual((await rows(c,'takes')).map(t=>t.id),[payload.id]);
  assert.deepEqual((await rows(c)).map(n=>n.type),['generate','image']);
  await eventually(async()=> (await api('t/takes/'+payload.id)).status==='done');
});

test('D09 单独断开连线后清空选区，撤销恢复原线',async t=>{
  const c=await board(),a=await make(c),b=await make(c,440);
  const e=await api('t/canvas_edges',edge(a,b));
  const p=await open(t,a);
  await btn(p,'管理连线').click();
  await p.locator('.connections [aria-label^="管理"]').click();
  await btn(p,'断开连线').click();
  await p.locator('.edge-hit').waitFor({state:'detached'});
  await btn(p,'添加节点').click(); await btn(p,'快速生成').click(); await p.locator('.quick-gen').waitFor();
  await p.keyboard.press('Escape');
  await undo(p); await p.locator('.edge-hit').waitFor({state:'attached'});
  assert.deepEqual((await rows(c,'canvas_edges')).map(r=>r.id),[e.id]);
});

test('D09 分次恢复两个端点及整张画布',async()=>{
  const c=await board(),a=await make(c),b=await make(c,440);
  const e=await api('t/canvas_edges',edge(a,b));
  const path=n=>'t/canvas_nodes/'+n.id;
  for(const n of [a,b])await api(path(n),null,'DELETE');
  await api(path(a)+'/restore',{});
  assert.equal((await rows(c,'canvas_edges')).length,0);
  await api(path(b)+'/restore',{});
  assert.deepEqual((await rows(c,'canvas_edges')).map(r=>r.id),[e.id]);
  await api('t/canvases/'+c,null,'DELETE');
  await api('t/canvases/'+c+'/restore',{});
  assert.deepEqual((await rows(c,'canvas_edges')).map(r=>r.id),[e.id]);
});

test('D20 拖动冲突后画面回到服务器坐标，未覆盖第二张卡',async t=>{
  const c=await board(),a=await make(c),b=await make(c,440);
  const p=await open(t,a);
  await p.keyboard.press('Control+a');
  const position=async()=> (await card(p,a).boundingBox()).x;
  const x=await position();
  await api('t/canvas_nodes/'+b.id,{x:450},'PATCH');
  await drag(p,card(p,a).locator('.nh'),65,26);
  await p.getByText('其他设备已修改此内容').first().waitFor();
  await eventually(async()=>await position()===x);
  assert.equal((await api('t/canvas_nodes/'+b.id)).x,450);
  assert.equal((await api('t/canvas_nodes/'+a.id)).x,0);
});

test('D26 完成时源卡已删除，恢复后只找回一次原结果',async()=>{
  const c=await board(),a=await make(c),path='t/canvas_nodes/'+a.id;
  const task=await api('takes/render',{id:crypto.randomUUID(),node:a.id,spec:{video:false,prompt:'雨后',frame:0,aspect:'16:9',refs:[],label:'片段',mode:'文生图'}});
  await api(path,null,'DELETE');
  await eventually(async()=> (await api('t/takes/'+task.id)).status==='done');
  await api(path+'/restore',{}); await api(path+'/restore',{});
  const done=await api('t/takes/'+task.id);
  assert.ok(!done.output_id&&done.file&&done.node_id===a.id);
  assert.deepEqual((await rows(c)).map(n=>n.id),[a.id]);
  assert.equal((await rows(c,'canvas_edges')).length,0);
  assert.equal((await rows(c,'takes')).length,1);
});
