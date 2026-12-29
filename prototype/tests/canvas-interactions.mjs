import {fitCanvas,useNavigator} from './navigator.mjs';
import assert from 'node:assert/strict';
import {test,after} from 'node:test';
import {mkdtempSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright';


process.env.DATA_DIR=mkdtempSync(join(tmpdir(),'musepot-interactions-'));
process.env.API_PORT='0';
delete process.env.GEN_WEBHOOK_URL;
const {legacyShot}=await import('./fixture.mjs');
const {server}=await import('../server/index.ts');
if(!server.listening)await once(server,'listening');
const root='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch();
after(async()=>{await browser.close();server.close()});
async function api(path,body,expected=200,method=body?'POST':'GET'){
  const r=await fetch(root+'/api/'+path,{method,body:body?JSON.stringify(body):undefined});
  const data=await r.json();
  assert.equal(r.status,expected,path+' '+JSON.stringify(data.error));
  return data;
}
const board=async()=> (await api('t/canvases',{title:'回归',project_id:'train'})).id;
const make=(c,title,type,x,y=0,data={})=>api('t/canvas_nodes',{canvas_id:c,title,type,x,y,w:300,h:230,data});
const btn=(p,name)=>p.getByRole('button',{name,exact:true});
const card=(p,n)=>p.locator('[data-node="'+n.id+'"]');
const url=(c,n)=>root+'/#/canvas/'+c+(n?'?focus='+n.id:'');
const file=(await api('t/takes'))[0].file;
async function open(t,c,n,width){
  const p=await browser.newPage({viewport:{width,height:width<600?844:900},hasTouch:width<600,locale:'zh-CN'});
  t.after(()=>p.close());p.setDefaultTimeout(3500);
  await p.goto(url(c,n));await p.waitForLoadState('networkidle');
  return p;
}
async function checkPorts(p,a,b){
  const [start,end,dx,dy]=await p.locator('.edge-hit').evaluate(path=>{
    const len=path.getTotalLength(),at=s=>path.getPointAtLength(s).matrixTransform(path.getScreenCTM()).x;
    return [at(0),at(len),at(1)-at(0),at(len)-at(len-1)];
  });
  const from=await card(p,a).boundingBox(),to=await card(p,b).boundingBox();
  assert.ok(dx>0&&dy>0,'两端均朝右');
  assert.ok(Math.abs(start-from.x-from.width)<2,'右出');
  assert.ok(end<=to.x&&to.x-end<=25,'左入');
}
async function capture(p,id,width){
  await p.screenshot({animations:'disabled',path:'checks/'+id+'-'+width+'.png'});
}
async function visible(p){
  const r=await p.locator('.canvas-wrap').boundingBox();
  for(const node of await p.locator('[data-node]').all()){
    const b=await node.boundingBox();
    assert.ok(b.x>=r.x-1&&b.y>=r.y-1&&b.x+b.width<=r.x+r.width+1&&b.y+b.height<=r.y+r.height+1,JSON.stringify({r,b}));
  }
}
for(const width of [1366,390]){
  test('P23 左进右出、改接与确认 '+width,async t=>{
    const c=await board(),a=await make(c,'站台','image',620,0,{file}),b=await make(c,'列车','video',0,0,{mode:'t2v',prompt:'向前'}),d=await make(c,'远景','video',0,370);
    const p=await open(t,c,null,width);
    await fitCanvas(p);
    const source=card(p,a),target=card(p,b);
    assert.equal(await source.locator('.port').count(),2);
    const click=el=>width<600?el.tap():el.click();
    await click(source);
    const more=btn(p.locator('.node-heading'),'更多');
    assert.ok(await more.locator('svg').evaluate(el=>parseFloat(getComputedStyle(el).strokeWidth)>=4));
    await click(more);
    await btn(p,'改名').waitFor();
    await p.keyboard.press('Escape');
    await fitCanvas(p);
    if(!await source.locator('.port-right').isVisible())await click(source);
    await click(source.locator('.port-right'));
    await target.locator('.port-left').waitFor();
    await p.locator('.canvas-wrap.connecting').waitFor();
    await click(target.locator('.port-right'));
    assert.equal((await api('t/canvas_edges?canvas_id='+c)).length,0);
    await click(target.locator('.port-left'));
    await p.locator('.edge-hit').waitFor({state:'attached'});
    const edges=()=>api('t/canvas_edges?canvas_id='+c);
    const [edge]=await edges();
    assert.deepEqual([edge.from_id,edge.to_id],[a.id,b.id]);
    assert.equal((await api('gen/preview/'+b.id)).references[0].ref.file,file);
    const panel=p.locator('.node-composer');
    await panel.locator('.rail-item').first().waitFor();
    await capture(p,'P23-linked',width);
    assert.equal(await panel.getByRole('switch',{name:'智能长视频'}).count(),0);
    await click(btn(panel,'生成视频'));
    const dialog=p.locator('.v-dialog');
    await btn(dialog,'确认生成').waitFor();
    assert.doesNotMatch(await dialog.innerText(),/本地样片|额度/);
    assert.match(await dialog.innerText(),/16:9/);
    await capture(p,'P23-confirm',width);
    await click(btn(dialog,'关闭'));
    await p.keyboard.press('Escape');
    await fitCanvas(p);
    const direction=()=>p.locator('.edge-hit').evaluate(path=>path.getPointAtLength(0).x>path.getPointAtLength(path.getTotalLength()).x);
    assert.ok(await direction());
    const tip=await p.locator('.edge-tip').boundingBox(),to=await card(p,d).boundingBox();
    await p.mouse.move(tip.x+tip.width/2,tip.y+tip.height/2);await p.mouse.down();
    await p.mouse.move(to.x+to.width/2,to.y+to.height/2,{steps:10});await p.mouse.up();
    await p.getByText('已改接连线',{exact:true}).waitFor();
    assert.equal((await edges())[0].to_id,d.id);
    await btn(p,'撤销').last().click();
    await p.waitForFunction(()=>{
      const path=document.querySelector('.edge-hit');
      return path&&path.getPointAtLength(0).y===path.getPointAtLength(path.getTotalLength()).y;
    });
    assert.equal((await edges())[0].to_id,b.id);
  });
  test('P23 向左拖接已有卡，交换位置后来源不变 '+width,async t=>{
    const c=await board(),a=await make(c,'雨夜','image',620,0,{file}),b=await make(c,'街景','video',0,0,{mode:'t2v'});
    const p=await open(t,c,a,width);
    await fitCanvas(p);
    const source=card(p,a),target=card(p,b);
    if(!await target.locator('.port-left').isVisible())await target.click();
    const start=await target.locator('.port-left').boundingBox(),end=await source.boundingBox();
    await p.mouse.move(start.x+start.width/2,start.y+start.height/2);
    await p.mouse.down();
    await p.mouse.move(end.x+end.width/2,end.y+end.height/2,{steps:10});
    await p.locator('.link-hover').waitFor();
    await capture(p,'P23-drag',width);
    await p.mouse.up();
    const path=p.locator('.edge-hit');
    await path.waitFor({state:'attached'});
    const goesLeft=()=>path.evaluate(p=>p.getPointAtLength(0).x>p.getPointAtLength(p.getTotalLength()).x);
    assert.ok(await goesLeft());
    await checkPorts(p,a,b);
    await useNavigator(p,'缩小');
    await checkPorts(p,a,b);
    await api('t/canvas_nodes/'+a.id,{x:-620},200,'PATCH');
    await p.reload();
    await path.waitFor({state:'attached'});
    await fitCanvas(p);
    assert.equal(await goesLeft(),false);
    await checkPorts(p,a,b);
    assert.deepEqual((await api('t/canvas_edges?canvas_id='+c)).map(e=>[e.from_id,e.to_id]),[[a.id,b.id]]);
    assert.equal((await api('gen/preview/'+b.id)).references[0].ref.file,file);
  });
  test('P23 从左侧输入拖到空白，新建文本来源并撤销 '+width,async t=>{
    const c=await board(),a=await make(c,'成片','edit',0,0,{editDraft:{prompt:'',duration:'',optimize:true}});
    const p=await open(t,c,a,width);
    assert.ok(await card(p,a).locator('.port-right').isDisabled());
    const start=await card(p,a).locator('.port-left').boundingBox();
    assert.ok(start);
    const x=start.x+start.width/2,y=start.y+start.height/2;
    const dest=width<600?{x:x+52,y:y+180}:{x:x-245,y};
    const touch=width<600?await p.context().newCDPSession(p):null;
    if(touch){
      await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x,y}]});
      await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[dest]});
    }else{
      await p.mouse.move(x,y);await p.mouse.down();
      await p.mouse.move(dest.x,dest.y,{steps:10});
    }
    const origin=await p.locator('.edge[stroke-dasharray]').evaluate(line=>line.getPointAtLength(line.getTotalLength()).matrixTransform(line.getScreenCTM()).x);
    assert.ok(Math.abs(origin-x+24)<3);
    if(touch)await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    else await p.mouse.up();
    const menu=p.locator('.drop-menu');
    await menu.getByText('新建上游').waitFor();
    assert.ok(await btn(menu,'图片').isEnabled());
    await btn(menu,'文本').click();
    await p.locator('.edge-hit').waitFor({state:'attached'});
    const [e]=await api('t/canvas_edges?canvas_id='+c);
    assert.equal(e.to_id,a.id);
    const n=await api('t/canvas_nodes/'+e.from_id);
    assert.equal(n.type,'text');
    assert.equal(await card(p,n).locator('.port-left').count(),0);
    if(width>600)assert.ok(n.x+n.w<a.x);
    await checkPorts(p,n,a);
    await btn(p,'撤销').last().click();
    await p.locator('.edge-hit').waitFor({state:'detached'});
    assert.deepEqual((await api('t/canvas_nodes?canvas_id='+c)).map(n=>n.id),[a.id]);
  });
  test('P23 上下叠放、点选来源及空图片和视频占位 '+width,async t=>{
    const c=await board(),note=await make(c,'要求','text',0,0,{text:'让画面停一下'});
    const cut=await make(c,'剪辑','edit',0,380,{editDraft:{prompt:'',duration:'',optimize:true}});
    const p=await open(t,c,cut,width);
    await fitCanvas(p);
    const click=el=>width<600?el.tap():el.click();
    const input=card(p,cut).locator('.port-left');
    await click(input);
    await click(btn(p,'选来源'));
    await p.getByPlaceholder('搜索来源节点').fill('要求');
    await click(btn(p,'从 要求 连接'));
    await p.locator('.edge-hit').waitFor({state:'attached'});
    await p.keyboard.press('Escape');
    await fitCanvas(p);
    await checkPorts(p,note,cut);
    const rows=()=>api('t/canvas_edges?canvas_id='+c);
    assert.deepEqual((await rows()).map(e=>[e.from_id,e.to_id]),[[note.id,cut.id]]);
    const node={title:'待上传',x:500,y:0,w:300,h:230,type:'video',data:{mode:'t2v',prompt:''}};
    const path='canvas/'+c+'/extend';
    await api(path,{to:cut.id,node:{...node,type:'edit',data:{editDraft:{prompt:'',duration:'',optimize:true}}}},409);
    await api(path,{from:cut.id,node},409);
    await api(path,{from:note.id,to:cut.id,node},409);
    assert.equal((await api('t/canvas_nodes?canvas_id='+c)).length,2);
    const pending=await api(path,{to:cut.id,node});
    const image=await api(path,{to:cut.id,node:{...node,type:'image',data:{mode:'t2i',prompt:''}}});
    assert.deepEqual((await rows()).sort((a,b)=>a.ord-b.ord).map(e=>e.from_id),[note.id,pending.id,image.id]);
    await p.goto('about:blank');
    await p.goto(url(c,cut));
    await click(card(p,cut));
    await p.locator('.node-composer .rail-cell').nth(1).waitFor();
    assert.ok(await btn(p,'开始剪辑').isDisabled());
  });
  test('D46 多条线汇入时菜单避开箭头，只改接所选分支 '+width,async t=>{
    const c=await board(),a=await make(c,'起点 A','text',0),b=await make(c,'起点 B','text',0,400);
    const old=await make(c,'远景','generate',640,200),next=await make(c,'近景','generate',640,650);
    const link=(from,ord)=>api('t/canvas_edges',{canvas_id:c,from_id:from.id,to_id:old.id,kind:'ref',ord});
    const e=await link(a,0),f=await link(b,1);
    const p=await open(t,c,null,width);
    await fitCanvas(p);
    const [x,y]=await p.locator('.edge-hit').first().evaluate(path=>{
      const q=path.getPointAtLength(path.getTotalLength()*.42).matrixTransform(path.getScreenCTM());
      return [q.x,q.y];
    });
    await p.mouse.click(x,y);
    await p.locator('.edge-actions').waitFor();
    await capture(p,'D46-branch',width);
    const tip=await p.locator('.edge-tip.selected').boundingBox();
    const to=await card(p,next).boundingBox();
    await p.mouse.move(tip.x+tip.width/2,tip.y+tip.height/2);await p.mouse.down();
    await p.mouse.move(to.x+to.width/2,to.y+to.height/2,{steps:10});await p.mouse.up();
    await p.locator('.toast').filter({hasText:'已改接连线'}).waitFor();
    assert.equal((await api('t/canvas_edges/'+e.id)).to_id,next.id);
    assert.equal((await api('t/canvas_edges/'+f.id)).to_id,old.id);
  });
  test('D48 拖拽混排、取消、键盘与手写引用 '+width,async t=>{
    const c=await board(),[A,B,C]=await api('t/takes');
    const a=await make(c,'站台','image',0,0,{file:A.file}),b=await make(c,'列车','image',0,380,{file:B.file}),
      g=await make(c,'到站','generate',480,0,{mode:'omni_ref',prompt:'雨夜',refs:[{name:'光影',use:'光影',file:C.file,media:'image'}]});
    for(const [ord,n] of [a,b].entries())await api('t/canvas_edges',{canvas_id:c,from_id:n.id,to_id:g.id,kind:'ref',ord});
    await api('t/canvas_nodes/'+g.id,{data:{...g.data,prompt:'@图片1 经 @图片2 到 @图片3'}},200,'PATCH');
    const p=await open(t,c,g,width);
    await btn(p,'参数').click();
    const grips=p.locator('.rail-item');
    await grips.last().scrollIntoViewIfNeeded();
    assert.equal(await grips.count(),3);
    const get=async()=> (await api('t/canvas_nodes/'+g.id)).data;
    let writes=0;
    p.on('request',req=>{if(req.url().endsWith('/inputs'))writes++});
    const from=await grips.last().boundingBox(),to=await grips.first().boundingBox();
    const x=from.x+from.width/2,y=from.y+35,end=to.x+to.width/2;
    await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(end,y,{steps:10});
    await p.keyboard.press('Escape');await p.mouse.up();
    assert.equal(writes,0);
    const touch=await p.context().newCDPSession(p);
    const finger=(type,x)=>touch.send('Input.dispatchTouchEvent',{type,touchPoints:x?[{x,y}]:[]});
    if(width<600){
      await finger('touchStart',x);await p.waitForTimeout(280);await finger('touchMove',end);
    }else{
      await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(end,y,{steps:10});
    }
    await p.locator('.rail-cell.before').waitFor();
    await capture(p,'D48',width);
    if(width<600)await finger('touchEnd');else await p.mouse.up();
    const rows=p.locator('.rail-cell');
    await rows.first().locator('[title^="光影"]').first().waitFor();
    assert.equal(writes,1);
    assert.deepEqual((await p.locator('.edge-group text').allTextContents()).sort(),['参考 2','参考 3']);
    assert.equal((await get()).prompt,'@图片2 经 @图片3 到 @图片1');
    await grips.nth(1).press('ArrowRight');
    await rows.nth(1).locator('.rail-item[title^="列车"]').waitFor();
    assert.equal((await get()).prompt,'@图片3 经 @图片2 到 @图片1');
    await p.reload();await p.waitForLoadState('networkidle');
    if(!await p.locator('.node-composer').count())await btn(p,'参数').click();
    await rows.first().locator('[title^="光影"]').first().waitFor();
    await rows.nth(1).locator('.rail-item[title^="列车"]').waitFor();
  });
  test('D47 高亮直接上下游、淡化旁支并筛选连线 '+width,async t=>{
    const c=await board(),a=await make(c,'站台','image',0,0,{file}),b=await make(c,'主镜头','generate',460),
      d=await make(c,'近景','generate',920),f=await make(c,'远景','generate',460,380);
    for(const [from,to] of [[a,b],[b,d],[a,f]])await api('t/canvas_edges',{canvas_id:c,from_id:from.id,to_id:to.id,kind:'ref',ord:0});
    const p=await open(t,c,null,width);
    await fitCanvas(p);
    if(width>600)await card(p,b).hover();else await card(p,b).tap();
    assert.equal(await p.locator('.edge-group.related').count(),2);
    assert.equal(await p.locator('.edge-group.muted-edge').count(),1);
    assert.equal(await p.locator('.node.neighbor').count(),2);
    if(width>600)assert.equal(await p.locator('.inspector,.node.sel').count(),0);
    await capture(p,'D47',width);
    if(width>600){
      await p.mouse.move(260,120);
      assert.equal(await p.locator('.muted-edge').count(),0);
      await card(p,b).click();
    }
    await btn(p,'管理连线').click();
    assert.equal(await p.locator('.connections [aria-label^="管理 "]').count(),2);
    await btn(p,'全部连线').click();
    assert.equal(await p.locator('.connections [aria-label^="管理 "]').count(),3);
    await btn(p,'管理 站台 → 远景').click();
    await p.locator('.inspector').getByText('站台 → 远景').waitFor();
    assert.equal((await api('t/canvas_edges?canvas_id='+c)).length,3);
  });
  test('D46 拖箭头改接、取消、撤销 '+width,async t=>{
    const c=await board(),a=await make(c,'站台','image',0,0,{file}),b=await make(c,'远景','generate',540),d=await make(c,'近景','generate',540,360);
    const edge=await api('t/canvas_edges',{canvas_id:c,from_id:a.id,to_id:b.id,kind:'ref',ord:0});
    const p=await open(t,c,null,width);
    await fitCanvas(p);
    const tip=p.locator('.edge-tip');
    await tip.waitFor({state:'attached'});
    const target=await card(p,d).boundingBox(),x=target.x+target.width/2,y=target.y+target.height/2;
    const dest=async()=> (await api('t/canvas_edges?canvas_id='+c)).map(e=>[e.id,e.to_id]);
    const start=async()=>{
      const box=await tip.boundingBox();
      await p.mouse.move(box.x+box.width/2,box.y+box.height/2);
      await p.mouse.down();await p.mouse.move(x,y,{steps:10});
      await p.locator('.link-hover').waitFor();
    };
    await start();await p.keyboard.press('Escape');await p.mouse.up();
    assert.deepEqual(await dest(),[[edge.id,b.id]]);
    await start();await p.mouse.move(target.x-42,y);await p.mouse.up();
    assert.equal(await p.locator('.drop-menu').count(),0);
    assert.deepEqual(await dest(),[[edge.id,b.id]]);
    if(width<600){
      const touch=await p.context().newCDPSession(p);
      const box=await tip.boundingBox();
      await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:box.x+box.width/2,y:box.y+box.height/2}]});
      await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x,y}]});
      await p.locator('.link-hover').waitFor();
      await capture(p,'D46',width);
      await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    }else{
      await start();await capture(p,'D46',width);await p.mouse.up();
    }
    await p.getByText('已改接连线',{exact:false}).first().waitFor();
    assert.deepEqual(await dest(),[[edge.id,d.id]]);
    await btn(p,'撤销').last().click();await p.getByText('已撤销',{exact:true}).waitFor();
    assert.deepEqual(await dest(),[[edge.id,b.id]]);
  });
  test('D43 线旁断开、撤销、轻点与拖动 '+width,async t=>{
    const c=await board(),a=await make(c,'雨夜','image',0,0,{file}),b=await make(c,'车站','generate',540);
    const edge=await api('t/canvas_edges',{canvas_id:c,from_id:a.id,to_id:b.id,kind:'ref',ord:0});
    const p=await open(t,c,null,width);
    await fitCanvas(p);
    const hit=p.locator('.edge-hit');
    const point=()=>hit.evaluate(el=>{
      const pt=el.getPointAtLength(el.getTotalLength()/2).matrixTransform(el.getScreenCTM());
      return [pt.x,pt.y];
    });
    const restore=async()=>{
      await hit.waitFor({state:'detached'});
      assert.equal(await p.locator('[data-node]').count(),2);
      await btn(p,'撤销').last().click();await hit.waitFor({state:'attached'});
      assert.deepEqual((await api('t/canvas_edges?canvas_id='+c)).map(e=>e.id),[edge.id]);
    };
    const [x,y]=await point();
    await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x+18,y+28,{steps:5});await p.mouse.up();
    assert.equal(await p.locator('.inspector,.edge-actions').count(),0);
    assert.ok((await point())[1]>y+20);
    const [u,v]=await point();
    if(width>600){
      await p.mouse.move(u,v);
      await p.locator('.edge-shortcut button').waitFor();
      await capture(p,'D43-hover',width);
      await p.mouse.move(u,v+30,{steps:10});
      await p.mouse.down();await p.mouse.up();
      await restore();
      await p.mouse.click(u,v,{button:'right'});
    }else await p.touchscreen.tap(u,v);
    const bar=p.locator('.edge-actions');
    await bar.waitFor();
    assert.equal(await p.locator('.inspector').count(),0);
    assert.equal(await p.locator('.edge-end').count(),2);
    await capture(p,'D43',width);
    await p.keyboard.press('Escape');
    await bar.waitFor({state:'hidden'});
    assert.equal(await hit.count(),1);
    if(width<600)await p.touchscreen.tap(u,v);else await p.mouse.click(u,v);
    if(width<600)await btn(bar,'断开连线').tap();
    else await btn(bar,'断开连线').click();
    await restore();
    await p.mouse.click(u,v);
    await btn(bar,'管理连线').click();
    await btn(p.locator('.inspector'),'断开连线').waitFor();
    await p.keyboard.press('Delete');await restore();
  });
  test('D44 多参考保留排序和逐条断开 '+width,async t=>{
    const c=await board(),a=await make(c,'车站外景','image',0,0,{file}),b=await make(c,'光影','text',0,340,{text:'雨夜'}),g=await make(c,'生成卡','generate',520);
    for(const [ord,n] of [a,b].entries())await api('t/canvas_edges',{canvas_id:c,from_id:n.id,to_id:g.id,kind:'ref',ord});
    const p=await open(t,c,g,width);
    await btn(p,'参数').click();
    const rows=p.locator('.rail-cell');
    await rows.nth(1).waitFor();
    assert.equal(await rows.locator('.rail-remove').count(),2);
    await rows.first().locator('.rail-item').press('ArrowRight');
    await rows.first().getByText(/光影/).waitFor();
    const imageRow=rows.last();
    await imageRow.hover();
    assert.equal(await imageRow.evaluate(r=>r.scrollWidth<=r.clientWidth),true);
    await capture(p,'D44',width);
    if(await imageRow.locator('.rail-remove').isVisible())await imageRow.locator('.rail-remove').click();
    else{
      await imageRow.locator('.rail-item').click();
      await p.locator('.menu').getByText('移除',{exact:true}).click();
    }
    await rows.nth(1).waitFor({state:'detached'});
    assert.deepEqual((await api('t/canvas_edges?canvas_id='+c)).map(e=>e.from_id),[b.id]);
    await btn(p,'撤销').last().click();await rows.nth(1).waitFor();
    await rows.first().getByText(/光影/).waitFor();
  });
  test('D45 列表直接断开指定线，撤销后仍可管理 '+width,async t=>{
    const c=await board(),a=await make(c,'站台','image',0,0,{file}),b=await make(c,'场景','generate',480),d=await make(c,'人物','generate',480,340);
    for(const n of [b,d])await api('t/canvas_edges',{canvas_id:c,from_id:a.id,to_id:n.id,kind:'ref',ord:0});
    const p=await open(t,c,null,width);
    await btn(p,'管理连线').click();
    await btn(p,'断开 站台 → 人物').waitFor();
    await capture(p,'D45',width);
    await btn(p,'断开 站台 → 人物').click();
    await p.locator('.connections').waitFor({state:'hidden'});
    assert.deepEqual((await api('t/canvas_edges?canvas_id='+c)).map(e=>e.to_id),[b.id]);
    await btn(p,'撤销').last().click();await p.locator('.edge-hit').nth(1).waitFor({state:'attached'});
    await btn(p,'管理连线').click();await btn(p,'管理 站台 → 人物').click();
    await p.locator('.inspector').getByText('站台 → 人物').waitFor();
  });
  test('D31 误填后撤销，原片保留且能改填另一镜 '+width,async t=>{
    const c=await board(),a=await make(c,'来源','generate',0);
    const base=(await api('t/takes'))[0];
    const take=await api('t/takes',{canvas_id:c,node_id:a.id,file,poster:file,status:'done',spec:base.spec});
    const out=await make(c,'画布成片','image',420,0,{file,sourceTaskId:take.id});
    const p=await open(t,c,out,width);
    const before=(await api('t/shots/shot1')).chosen;
    await btn(p.locator('.canvas-context'),'查看结果').click();
    await p.getByLabel('回填镜头').selectOption('shot1');
    await btn(p,'设为分镜成片').click();await btn(p,'替换镜 02 成片').click();
    await btn(p,'撤销').last().click();await p.getByText('已撤销',{exact:true}).waitFor();
    assert.equal((await api('t/shots/shot1')).chosen,before);
    assert.equal((await api('t/takes/'+take.id)).shot_id,null);
    assert.equal((await api('t/canvas_nodes/'+out.id)).data.file,file);
    await btn(p.locator('.canvas-context'),'查看结果').click();await p.getByLabel('回填镜头').selectOption('shot4');
    await capture(p,'D31',width);
    await btn(p,'设为分镜成片').click();
    await p.locator('.v-dialog').waitFor({state:'hidden'});
    assert.equal((await api('t/shots/shot4')).chosen,take.id);
    assert.equal((await api('t/takes/'+take.id)).shot_id,'shot4');
    await btn(p,'撤销').last().click();
    await p.waitForFunction(async id=>(await (await fetch('/api/t/takes/'+id)).json()).shot_id===null,take.id);
    assert.equal((await api('t/shots/shot4')).chosen,null);
  });
  test('D29 工具、空白菜单和拉线菜单不再提供白模 '+width,async t=>{
    const c=await board(),a=await make(c,'测试卡','generate',0);
    const p=await open(t,c,a,width);
    await btn(p,'添加节点').click();
    await btn(p,'图片节点').first().waitFor();
    assert.equal(await p.getByRole('button',{name:/白模/}).count(),0);
    await capture(p,'D29',width);
    await p.keyboard.press('Escape');
    await p.locator('.canvas-wrap').click({button:'right',position:{x:12,y:12}});
    await p.getByText('视频节点',{exact:true}).waitFor();
    assert.equal(await btn(p,'生成节点').count(),0);
    assert.equal(await p.getByText('白模节点',{exact:true}).count(),0);
    await p.keyboard.press('Escape');
    const box=await card(p,a).locator('.port-right').boundingBox();
    const x=box.x+box.width/2,y=box.y+box.height/2;
    await p.mouse.move(x,y);await p.mouse.down();
    await p.mouse.move(x-60,y+190,{steps:10});await p.mouse.up();
    await p.locator('.drop-menu').waitFor();
    assert.doesNotMatch(await p.locator('.drop-menu').innerText(),/白模/);
  });
  test('D16 同文件可选择起点，换版只更新跟随线 '+width,async t=>{
    const c=await board(),a=await make(c,'源卡','generate',0);
    const [one,two]=await api('t/takes');
    const result=async(v,n)=>{
      const out=await make(c,'成片 V'+n,'image',400,n*300,{file:v.file});
      await api('t/takes',{canvas_id:c,node_id:a.id,status:'done',output_id:out.id,spec:v.spec,file:v.file,poster:v.poster});
      return out;
    };
    const first=await result(one,1);
    const follow=await make(c,'跟随目标','generate',800),fixed=await make(c,'固定目标','generate',800,300);
    for(const [target,label,source] of [[follow,'跟随',a],[fixed,'固定',first]]){
      const p=await open(t,c,target,width);
      await btn(p,'参数').click();await p.locator('.add-reference').click();
      const dlg=p.locator('.v-dialog');
      await dlg.getByText('跟随',{exact:true}).waitFor();
      assert.equal(await dlg.locator('img').count(),1);
      if(target===follow)await capture(p,'D16',width);
      await dlg.getByText(label,{exact:true}).click();
      await p.locator('.rail-item').waitFor();
      const links=await api('t/canvas_edges?to_id='+target.id);
      assert.deepEqual(links.map(e=>e.from_id),[source.id]);
    }
    const files=async n=>(await api('gen/preview/'+n.id)).references.map(r=>r.ref.file);
    assert.deepEqual(await files(follow),[one.file]);
    await result(two,2);
    assert.notEqual(one.file,two.file);
    assert.deepEqual(await files(follow),[two.file]);
    assert.deepEqual(await files(fixed),[one.file]);
  });
  test('D12 批量导入避开原卡和同批素材 '+width,async t=>{
    const c=await board(),a=await make(c,'原卡','generate',0);
    const p=await open(t,c,a,width);
    if(width>600)await btn(p,'参数').click();
    else await useNavigator(p,'缩小');
    const buffer=readFileSync('tests/media/0.jpg');
    await p.locator('input[type=file][multiple]').setInputFiles(['甲','乙','丙','丁'].map(name=>({name:name+'.jpg',mimeType:'image/jpeg',buffer})));
    await p.locator('[data-node]').nth(4).waitFor();
    const rows=await api('t/canvas_nodes?canvas_id='+c);
    assert.equal(rows.length,5);
    for(const [i,b] of rows.entries())for(const d of rows.slice(0,i)){
      assert.ok(b.x+b.w+20<=d.x||d.x+d.w+20<=b.x||b.y+b.h+20<=d.y||d.y+d.h+20<=b.y,'卡片重叠 '+b.title+' '+d.title);
    }
    await p.waitForFunction(()=>document.querySelectorAll('.node.sel').length===4);
    await capture(p,'D12',width);
  });
  test('D13 列表、高亮、点选、拖放共用目标筛选 '+width,async t=>{
    const c=await board(),a=await make(c,'起点','image',0,0,{file});
    const valid=[await make(c,'有图','image',400,0,{file}),await make(c,'视频','video',800)];
    const invalid=[await make(c,'文本','text',0,320),await make(c,'旁白','text',0,640)];
    const b=await make(c,'空图片','image',400,320),g=await make(c,'创作','generate',800,320);
    const p=await open(t,c,a,width);
    await fitCanvas(p);
    if(width<600){
      await btn(p,'连接').click();await btn(p,'选目标').click();
    }else await btn(p,'选目标').click();
    await btn(p,'连接到 空图片').waitFor();
    for(const n of invalid){
      assert.equal(await btn(p,'连接到 '+n.title).count(),0);
      assert.doesNotMatch(await card(p,n).getAttribute('class'),/link-target/);
    }
    for(const n of [g,b,...valid])assert.match(await card(p,n).getAttribute('class'),/link-target/);
    await capture(p,'D13',width);
    await btn(p,'连接到 空图片').click();
    await p.locator('.connecting').waitFor({state:'detached'});
    assert.equal((await api('t/canvas_edges?canvas_id='+c)).length,1);
    if(width>600){
      await card(p,a).locator('.port-right').click();
      await card(p,invalid[0]).click();
      assert.equal(await p.locator('.connecting').count(),1);
      await btn(p,'取消连接').click();
      const start=await card(p,a).locator('.port-right').boundingBox();
      await p.mouse.move(start.x+14,start.y+14);await p.mouse.down();
      await card(p,invalid[1]).hover();
      assert.equal(await p.locator('.link-hover').count(),0);
      await p.mouse.up();
      assert.equal((await api('t/canvas_edges?canvas_id='+c)).length,1);
    }
  });
  test('D19 远卡完整入画且能重新聚焦 '+width,async t=>{
    const c=await board(),a=await make(c,'近景','generate',-1000,-1000);
    const b=await make(c,'远景','generate',20000,9000);
    const p=await open(t,c,a,width);
    await fitCanvas(p);await visible(p);
    await capture(p,'D19',width);
    await useNavigator(p,'缩小');await visible(p);
    await btn(p,'聚焦 远景').click();
    assert.ok((await card(p,b).boundingBox()).width>210);
    assert.equal(await p.locator('.node.sel').getAttribute('data-node'),b.id);
  });
  test('D33 镜号直达原镜，上沿仍能选中 '+width,async t=>{
    const c=await board();
    legacyShot('shot1',c);
    const n=(await api('t/canvas_nodes?canvas_id='+c)).find(n=>n.origin_key==='shot:shot1');
    const p=await open(t,c,n,width);
    await card(p,n).locator('.nh').click();
    await p.locator('.node-composer').waitFor();
    await capture(p,'D33',width);
    const link=card(p,n).locator('.nh button');
    assert.equal(await link.count(),1);
    if(width<600)await link.tap();else await link.click();
    await p.waitForURL(/mode=shots.*at=shot1/);
    const saved=await api('t/canvas_nodes/'+n.id);
    assert.deepEqual([saved.x,saved.y],[n.x,n.y]);
  });
  test('D34 刷新恢复参数，定位优先，已删除选择清理 '+width,async t=>{
    const c=await board(),a=await make(c,'甲','generate',0),b=await make(c,'乙','generate',640);
    const p=await open(t,c,a,width);
    await btn(p,'参数').click();await p.locator('.inspector').waitFor();
    await p.reload();await p.waitForLoadState('networkidle');
    assert.equal(await p.locator('.inspector').count(),1);
    assert.equal(await p.locator('.node.sel').getAttribute('data-node'),a.id);
    assert.equal(await p.getByLabel('节点名').count(),0);
    await capture(p,'D34',width);
    await p.goto('about:blank');await p.goto(url(c,b));await p.waitForLoadState('networkidle');
    assert.equal(await p.locator('.inspector').count(),0);
    assert.equal(await p.locator('.node.sel').count(),1);
    assert.equal(await p.locator('.node.sel').getAttribute('data-node'),b.id);
    await btn(p,'参数').click();await p.locator('.inspector').waitFor();
    await api('t/canvas_nodes/'+b.id,null,200,'DELETE');
    await p.reload();await p.waitForLoadState('networkidle');
    assert.equal(await p.locator('.inspector,.node.sel').count(),0);
    assert.equal(await btn(p,'删除所选').count(),0);
  });
}

for(const width of [1280,390]){
  test('T4 重开视口变化后能看见完整工作流，选中节点与主动视角保留 '+width,async t=>{
    const c=await board(),a=await make(c,'剧本','text',-800),b=await make(c,'参考','image',-300),v=await make(c,'成片','video',200);
    await api('t/canvas_edges',{canvas_id:c,from_id:a.id,to_id:b.id,kind:'ref',ord:0});
    await api('t/canvas_edges',{canvas_id:c,from_id:b.id,to_id:v.id,kind:'ref',ord:0});
    const p=await browser.newPage({viewport:{width,height:844},hasTouch:width<600,locale:'zh-CN'});
    t.after(()=>p.close());p.setDefaultTimeout(3500);
    await p.goto(root);
    await p.evaluate(({c,v,width})=>sessionStorage.setItem('canvas-view:'+c,JSON.stringify({
      canvas:c,selected:[v],editing:true,viewport:{x:10,y:100,zoom:.81},
      ...(width>600?{width:860,height:700}:{})
    })),{c,v:v.id,width});
    const writes=[];
    p.on('request',req=>{
      if(req.method()!=='GET'&&/\/(position|canvases\/[^/]+)$/.test(new URL(req.url()).pathname))writes.push(req.method());
    });
    await p.goto(url(c));await p.waitForLoadState('networkidle');
    const panel=p.locator('.node-composer');
    await panel.waitFor();
    assert.equal(await p.locator('.node.sel').getAttribute('data-node'),v.id);
    assert.equal(await p.locator('.node').count(),3);
    await visible(p);
    const box=await card(p,v).boundingBox();
    assert.ok(box.y+box.height<=(await panel.boundingBox()).y);
    await capture(p,'T4-reopen',width);
    const layer=p.locator('.canvas-layer'),transform=()=>layer.evaluate(el=>el.style.transform);
    const before=await transform();
    await p.locator('.canvas-frame').evaluate(el=>el.style.width='75%');
    await p.waitForFunction(old=>document.querySelector('.canvas-layer').style.transform!==old,before);
    await visible(p);
    await p.locator('.canvas-frame').evaluate(el=>el.style.width='');
    await p.waitForFunction(old=>document.querySelector('.canvas-layer').style.transform===old,before);
    await delay(1400);
    assert.deepEqual(writes,[],'恢复和侧栏变化不保存自动适配的视口');
    await useNavigator(p,'放大');
    const active=await transform();
    assert.notEqual(active,before);
    await delay(1400);
    assert.deepEqual(writes,['POST','PATCH'],'主动缩放恢复保存项目位置和视口');
    await p.reload();await panel.waitFor();await p.waitForLoadState('networkidle');
    assert.equal(await transform(),active,'同尺寸恢复本人主动缩放后的视口');
  });
}
for(const width of [1440,768,375,320]){
  test('F17 画布导航器 · 视野同步、缩放、定位与折叠 '+width,async t=>{
    const c=await board(),a=await make(c,'上游','image',-920,-120,{file}),b=await make(c,'下游','video',720,100);
    await api('t/canvas_edges',{canvas_id:c,from_id:a.id,to_id:b.id,kind:'ref',ord:0});
    const p=await open(t,c,null,width),phone=width<768;
    const unexpected=[];
    p.on('request',req=>{
      const path=new URL(req.url()).pathname;
      if(/^\/api\/(files|gen|takes|edit)(\/|$)/.test(path) ||
        (path.startsWith('/api/t/canvas_nodes')&&req.method()!=='GET'))unexpected.push(path);
    });
    const toggle=btn(p,'画布导航器'),map=p.locator('.nav-map'),view=p.locator('.nav-view');
    const opened=()=>toggle.getAttribute('aria-expanded');
    const tap=el=>phone?el.tap():el.click();
    assert.equal(await opened(),String(!phone));
    if(phone)await tap(toggle);
    assert.equal((await p.locator('.nav-panel').boundingBox()).width,phone?184:220);
    if(phone)assert.ok(await p.locator('.nav-controls button').evaluateAll(bs=>
      bs.length===4&&bs.every(el=>el.offsetWidth>=44&&el.offsetHeight>=44)));
    assert.equal(await map.locator('line').count(),1);
    assert.equal(await map.locator('img,video,image').count(),0);
    const stage=await p.locator('.canvas-wrap').boundingBox();
    const icon=await toggle.boundingBox();
    assert.ok(icon.x+icon.width>=stage.x+stage.width-14 && icon.y+icon.height<=stage.y);
    assert.ok(stage.y<60,'导航器不单独占一行');
    const transform=()=>p.locator('.canvas-layer').evaluate(el=>{
      const m=new DOMMatrix(getComputedStyle(el).transform);return {z:m.a,x:m.e,y:m.f};
    });
    await tap(btn(p,'适应全部'));
    const before=await transform();
    const initial=Number(await view.getAttribute('width'));
    await tap(btn(p,'放大'));
    assert.equal(await opened(),'true');
    assert.ok(Number(await view.getAttribute('width'))<initial);
    await tap(btn(p,'缩小'));
    assert.ok(Math.abs((await transform()).z-before.z)<.001);
    await tap(btn(p,'恢复 100%'));
    assert.equal((await transform()).z,1);
    const target=await map.locator('.nav-node').first().boundingBox();
    const cx=target.x+target.width/2,cy=target.y+target.height/2;
    if(phone)await p.touchscreen.tap(cx,cy);else await p.mouse.click(cx,cy);
    const centered=await transform();
    assert.ok(Math.abs(centered.x+a.x+a.w/2-stage.width/2)<10);
    assert.equal(await opened(),String(!phone));
    if(phone)await tap(toggle);
    const v=await view.boundingBox();
    const sx=v.x+v.width/2,sy=v.y+v.height/2;
    const touch=phone?await p.context().newCDPSession(p):null;
    const finger=(type,x)=>touch.send('Input.dispatchTouchEvent',{type,touchPoints:x?[{x,y:sy}]:[]});
    if(phone){
      await finger('touchStart',sx);await finger('touchCancel');
      assert.equal(await opened(),'true');
      assert.deepEqual(await transform(),centered);
      await finger('touchStart',sx);await finger('touchMove',sx+22);
    }else{
      await p.mouse.move(sx,sy);await p.mouse.down();
      await p.mouse.move(sx+22,sy,{steps:6});
    }
    assert.ok((await transform()).x<centered.x-20);
    if(phone)await finger('touchEnd');else await p.mouse.up();
    assert.equal(await opened(),String(!phone));
    assert.equal(await p.locator('.node').count(),2);
    assert.equal(await p.locator('.node.sel').count(),0);
    const moved=await transform();
    assert.deepEqual(unexpected,[]);
    await tap(toggle);
    await p.reload();await toggle.waitFor();
    assert.equal(await opened(),'false');
    assert.deepEqual(await transform(),moved);
    await tap(toggle);
    await p.setViewportSize({width:phone?390:1200,height:700});
    await p.waitForFunction(()=>Math.abs(+document.querySelector('.nav-view').getAttribute('height')-
      document.querySelector('.canvas-wrap').clientHeight/new DOMMatrix(getComputedStyle(document.querySelector('.canvas-layer')).transform).a)<1);
    if(phone){
      await p.touchscreen.tap(stage.x+30,stage.y+200);
      assert.equal(await opened(),'false');
    }
  });
}
