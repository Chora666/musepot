import {fitCanvas} from './navigator.mjs';
import assert from 'node:assert/strict';
import {test,after} from 'node:test';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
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

async function page(t,width,path='/') {
  const p=await browser.newPage({viewport:{width,height:width<768?844:720},hasTouch:width<768,isMobile:width<768,locale:'zh-CN'});
  t.after(()=>p.close()); p.setDefaultTimeout(3500);
  await p.goto(root+'/#'+path);
  await p.waitForLoadState('networkidle');
  return p;
}
async function check(p,id,width) {
  const overflow=await p.evaluate(()=>Array.from(document.querySelectorAll('main,.page,.canvas-tools,.canvas-strip,.v-shot,.inspector')).filter(el=>el.clientWidth&&el.scrollWidth>el.clientWidth+2).map(el=>[el.className,el.clientWidth,el.scrollWidth]));
  assert.deepEqual(overflow,[]);
  await p.screenshot({path:'checks/'+id+'-'+width+'.png',animations:'disabled'});
}
const shots='/projects/train/script?mode=shots&scene=platform';
for(const width of [1280,390,320]){
  test('F1 框选在节点上层，取消、松手和适应全部 '+width,async t=>{
    const c=await board();
    await make(c,'站台','text',0,0,{text:'雨停了'});
    await make(c,'车票','text',388,0,{text:'上车'});
    const p=await page(t,width,'/canvas/'+c);
    await fitCanvas(p);
    const start=async()=>{
      if(width>=768)return;
      await btn(p,'更多工具').click();
      await p.getByText('框选',{exact:true}).or(btn(p,'框选')).first().click();
      await btn(p,'退出框选').waitFor();
    };
    await start();
    if(width>=768){
      const r=await p.locator('.canvas-wrap').boundingBox();
      await p.mouse.move(r.x+15,r.y+15);await p.mouse.down();await p.mouse.move(r.x+90,r.y+90);
      await p.locator('.marquee').waitFor();
    }
    await p.keyboard.press('Escape');
    if(width>=768)await p.mouse.up();
    assert.equal(await btn(p,'退出框选').count(),0);
    await start();
    const [a,b]=await p.locator('.node').evaluateAll(ns=>ns.map(n=>n.getBoundingClientRect()));
    await p.mouse.move(a.x-10,a.y-15);await p.mouse.down();
    await p.mouse.move(b.x+b.width*.5,b.y+b.height*.6,{steps:10});
    await p.locator('.marquee').waitFor();
    assert.equal(await p.locator('.node.sel').count(),2);
    assert.ok(await p.locator('.marquee').evaluate(m=>+getComputedStyle(m).zIndex>0&&getComputedStyle(m).pointerEvents==='none'));
    await check(p,'F1',width);
    await p.mouse.up();
    await p.getByText('已选 · 2').waitFor();
    assert.equal(await btn(p,'退出框选').count(),0);
    assert.equal(await btn(p,'聚焦卡片').count(),0);
    await fitCanvas(p);
    assert.ok(await p.locator('.node.sel').evaluateAll(ns=>ns.length===2&&ns.every(n=>n.getBoundingClientRect().left>=0&&n.getBoundingClientRect().right<=innerWidth)));
  });
  test('F2 输出可见，平移后不抢焦点 '+width,async t=>{
    const c=await board(),a=await make(c,'测试输出','generate',200,20,{mode:'t2i',prompt:'雨后站台'});
    const p=await page(t,width,'/canvas/'+c+'?focus='+a.id);
    const submit=async()=>{
      await btn(p,'参数').click();await p.locator('.run-generation').click();
      await btn(p.locator('dialog'),'确认生成').click();
      await p.locator('dialog').waitFor({state:'hidden'});
    };
    await submit();
    const image=p.locator('.node.sel .generation-image');
    await image.waitFor({timeout:10000});
    const first=await image.getAttribute('src');
    assert.equal(await p.locator('.node').count(),1);
    await p.waitForLoadState('networkidle');
    if(width>768)assert.ok(await p.locator('.canvas-wrap').evaluate(root=>{
      const r=root.getBoundingClientRect();
      return [...root.querySelectorAll('.node')].every(x=>{const b=x.getBoundingClientRect();return b.left>=r.left&&b.right<=r.right&&b.top>=r.top&&b.bottom<=r.bottom});
    }));
    await check(p,'F2',width);
    await submit();
    const area=await p.locator('.canvas-wrap').boundingBox();
    const layer=p.locator('.canvas-layer');
    const before=await layer.evaluate(el=>new DOMMatrix(el.style.transform).e);
    await p.mouse.move(area.x+10,area.y+32);await p.mouse.down({button:'right'});
    await p.mouse.move(area.x+50,area.y+48,{steps:5});await p.mouse.up({button:'right'});
    const transform=()=>p.locator('.canvas-layer').evaluate(x=>x.style.transform);
    // 最后一次指针位移可能在下一帧才渲染。核对完整的 40px 平移后再记录视口。
    await p.waitForFunction(x=>Math.abs(new DOMMatrix(document.querySelector('.canvas-layer').style.transform).e-x)<0.1,before+40);
    const view=await transform();
    await p.waitForFunction(src=>document.querySelector('.generation-image')?.src&&!document.querySelector('.generation-image').src.endsWith(src),first,{timeout:10000});
    assert.equal(await p.locator('.node').count(),1);
    await p.waitForLoadState('networkidle');
    assert.equal(await transform(),view);
  });
  test('F3 再创作保留版本、默认回填和素材，独立存储 '+width,async t=>{
    const c=await board();
    const [key]=(legacyShot('shot1',c)).node_ids;
    const p=await page(t,width,'/canvas/'+c+'?focus='+key);
    const dialog=p.locator('.v-dialog');
    const chosen=(await api('t/shots/shot1')).chosen;
    for(let i=0;i<2;i++){
      if(i)await p.getByLabel('提示词',{exact:true}).fill('车票上的雨滴');
      if(!i)await btn(p,'参数').click();
      await p.locator('.run-generation').click();
      await btn(dialog,'确认生成').click();
      await dialog.waitFor({state:'hidden'});
      await p.locator('.node.sel .generation-progress').waitFor();
      assert.equal(await p.locator('.node').count(),1+i);
      await p.locator('.node.sel .output-thumb:enabled').waitFor({timeout:12000});
      await p.locator('.node.sel .output-thumb').click();
      assert.equal(await dialog.getByLabel('回填镜头').inputValue(),'shot1');
      assert.ok(await btn(dialog,'设为分镜成片').isEnabled());
      if(!i)await btn(dialog,'再创作').click();
    }
    await check(p,'F3',width);
    const [a,b]=(await api('t/takes')).filter(t=>t.canvas_id===c);
    assert.ok(!b.shot_id&&a.id!==b.id);
    assert.equal(b.spec.frame,a.spec.frame);
    assert.deepEqual(b.spec.refs.map(r=>r.file),a.spec.refs.map(r=>r.file));
    const copy=await api('t/canvas_nodes/'+b.node_id);
    assert.equal(copy.data.remixOf,a.id);assert.ok(!copy.origin_key);
    assert.equal((await api('t/shots/shot1')).chosen,chosen);
    await dialog.getByLabel('回填镜头').selectOption('shot4');
    assert.equal(await dialog.getByLabel('回填镜头').inputValue(),'shot4');
  });
  test('F4 单点随卡编辑、横排参考、光标插入与保存 '+width,async t=>{
    const c=await board();
    const [key]=(legacyShot('shot1',c)).node_ids;
    const p=await page(t,width,'/canvas/'+c+'?focus='+key);
    const node=p.locator('.node.sel');
    if(width<768)await node.locator('.nh').tap();else await node.locator('.nh').click();
    const panel=p.locator('.node-composer');
    const field=panel.getByLabel('提示词',{exact:true});
    await field.waitFor();
    assert.ok(await field.evaluate(x=>x!==document.activeElement));
    await check(p,'F4',width);
    const a=await node.boundingBox(),b=await panel.boundingBox();
    assert.ok(b.y>=a.y+a.height-1&&b.y+b.height<=p.viewportSize().height,JSON.stringify({a,b}));
    assert.equal(await panel.locator('.rail-item').count(),2);
    assert.equal(await panel.getByLabel('参考方式').inputValue(),'全能参考');
    await field.fill('雨后街道');await field.evaluate(input=>input.setSelectionRange(0,0));
    await panel.locator('.rail-item').getByText('@图片1',{exact:true}).click();
    await btn(p,'插入 @图片1').click();
    assert.equal(await field.inputValue(),'@图片1 雨后街道');
    assert.equal(await btn(panel,'管理参考').count(),0);
    const gate=Promise.withResolvers();
    await p.route('**/api/files?name=*',async route=>{await gate.promise;await route.continue();});
    await panel.locator('input[type=file]').setInputFiles('tests/media/4.jpg');
    await field.fill('@图片1 雨后街道，路灯亮起');
    gate.resolve();
    await panel.locator('.rail-item').getByText('@图片2',{exact:true}).waitFor();
    assert.equal(await field.inputValue(),'@图片1 雨后街道，路灯亮起');
    await p.waitForFunction(()=>{const list=document.querySelector('.rail-items');return list.lastElementChild.getBoundingClientRect().right<=list.getBoundingClientRect().right+1});
    await check(p,'F4-upload',width);
    await field.fill('车票上的雨滴'.repeat(65));
    await field.press('End');
    const r=await panel.locator('.run-generation').boundingBox();
    assert.ok(r.y+r.height<=p.viewportSize().height);
    await btn(panel,'关闭').click();
    await p.waitForFunction(()=>!document.querySelector('.node-composer'));await p.waitForFunction(async key=>(await (await fetch('/api/t/canvas_nodes/'+key)).json()).data.prompt==='车票上的雨滴'.repeat(65),key);
    assert.equal((await api('t/canvas_nodes/'+key)).data.prompt,'车票上的雨滴'.repeat(65));
  });
  test('F5 直接在视频结果下继续写，原片不变、提交独立成卡 '+width,async t=>{
    const stills=(await api('t/takes')).filter(x=>!x.spec.video&&x.file&&x.shot_id).slice(0,3);
    const refs=stills.map((t,i)=>({name:'素材 '+(i+1),file:t.file,poster:t.poster||t.file,media:'image',use:'图片参考'}));
    const c=await board(),a=await make(c,'测试视频','generate',200,20,{mode:'t2v',prompt:'雨后站台',refs,params:{duration:1}});
    const p=await page(t,width,'/canvas/'+c+'?focus='+a.id);
    const dialog=p.locator('.v-dialog');
    await btn(p,'参数').click();await p.locator('.run-generation').click();
    await btn(dialog,'确认生成').click();
    await p.locator('.generation-video').waitFor({timeout:10000});
    await btn(p,'查看结果').click();await btn(dialog,'再创作').click();
    await p.locator('.node-composer').waitFor();
    assert.equal(await btn(p,'编辑').count(),0);
    const field=p.locator('.composer-text');
    assert.equal(await field.inputValue(),'雨后站台');
    await field.fill('灯光照亮车窗');
    assert.equal(await p.locator('.node').count(),2);
    await check(p,'F5',width);
    await p.locator('.run-generation').click();
    await dialog.getByText(/灯光照亮车窗/).waitFor();
    assert.equal(await p.locator('.node').count(),2);
    assert.equal((await api('t/canvas_nodes/'+a.id)).data.prompt,'雨后站台');
    assert.equal((await api('t/takes')).find(t=>t.canvas_id===c).spec.userPrompt,'雨后站台');
  });
  test('F6 媒体和文字分别计数，撤去最后一图 '+width,async t=>{
    const c=await board(),[key]=(legacyShot('shot1',c)).node_ids;
    const p=await page(t,width,'/canvas/'+c+'?focus='+key);
    await btn(p,'参数').click();await p.locator('.run-generation').click();
    const dialog=p.locator('.v-dialog');
    await dialog.getByText('参考素材 · 1').waitFor();
    await dialog.getByText('文本上下文 · 1').waitFor();
    await check(p,'F6',width);
    await dialog.locator('.v-ref:has(img) button').click();
    await dialog.getByText('全能参考',{exact:true}).waitFor();
    await dialog.getByText('文本上下文 · 1').waitFor();
    assert.equal(await dialog.getByText(/参考素材/).count(),0);
    await check(p,'F6-text',width);
    await btn(dialog,'关闭').click();
    assert.equal((await api('gen/preview/'+key)).references.length,2);
  });
  test('F7 核对中返回修改，保留本次参考与时长，不改原卡 '+width,async t=>{
    const c=await board(),[key]=(legacyShot('shot1',c)).node_ids;
    const p=await page(t,width,'/canvas/'+c+'?focus='+key);
    const dialog=p.locator('.v-dialog');
    const before=(await api('t/canvas_nodes/'+key)).data;
    await btn(p,'参数').click();await p.locator('.run-generation').click();
    await dialog.locator('.v-ref:has(img) button').click();
    await btn(dialog,'返回修改').click();
    await dialog.getByLabel('本次提示词').fill('仅本次生成');
    await dialog.getByLabel('秒',{exact:true}).fill('1');
    assert.equal(await dialog.getByLabel('画幅').inputValue(),'16:9');
    await btn(dialog,'核对参数').click();await btn(dialog,'返回修改').click();
    assert.equal(await dialog.getByLabel('本次提示词').inputValue(),'仅本次生成');
    assert.equal(await dialog.locator('.v-ref').count(),1);
    await check(p,'F7',width);
    await btn(dialog,'核对参数').click();
    const pending=p.waitForRequest('**/api/takes/render');
    await btn(dialog,'确认生成').click();await dialog.waitFor({state:'hidden'});
    const request=(await pending).postDataJSON();
    await api('takes/render',{...request,id:crypto.randomUUID(),spec:{...request.spec,refs:[{...request.spec.refs[0],text:'替换上下文'}]}},409);
    const take=(await api('t/takes')).find(t=>t.canvas_id===c);
    assert.deepEqual([take.spec.prompt,take.spec.aspect,take.spec.seconds,take.spec.refs.length],['仅本次生成','16:9',1,1]);
    assert.deepEqual((await api('t/canvas_nodes/'+key)).data,before);
    await p.locator('.generation-video').waitFor({timeout:10000});
    await p.locator('.node.sel .output-thumb:enabled').click();
    await dialog.getByText('画布输出 1',{exact:true}).waitFor();
    await btn(dialog,'设为分镜成片').click();await check(p,'F7-compare',width);
    await btn(dialog,'替换镜 02 成片').click();
    await dialog.waitFor({state:'hidden'});
    await p.locator('.node.sel .output-thumb:enabled').click();
    await dialog.getByText(/画布输出 1 · 镜 02 V\d+ · 已采用/).waitFor();
    await dialog.locator('video').evaluate(video=>new Promise(resolve=>{
      video.pause();video.onseeked=resolve;video.currentTime=.5;
    }));
    await check(p,'F7-adopt',width);
  });
}
