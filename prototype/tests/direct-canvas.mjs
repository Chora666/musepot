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
await import('./fixture.mjs');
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
const stills=(await api('t/takes')).filter(x=>!x.spec.video&&x.file&&x.shot_id);
const ref=(name,i)=>({name,file:stills[i].file,poster:stills[i].file,media:'image',use:'图片参考'});
const press=(item,width)=>width<600?item.tap():item.click();
const link=(c,from,to,ord)=>api('t/canvas_edges',{canvas_id:c,from_id:from.id,to_id:to.id,kind:'ref',ord});
async function removeRef(p,remove,width){
  if(width>=600)return remove.click();
  await remove.locator('..').locator('.rail-item').tap();
  await p.locator('.menu').getByText('移除',{exact:true}).tap();
}
async function drag(p,width) {
  const tiles=p.locator('.rail-item');
  const a=await tiles.nth(0).boundingBox(),b=await tiles.nth(1).boundingBox();
  const x=a.x+18,y=a.y+33,end=b.x+26;
  if(width<600){
    const touch=await p.context().newCDPSession(p);
    const finger=(type,x)=>touch.send('Input.dispatchTouchEvent',{type,touchPoints:x?[{x,y}]:[]});
    await finger('touchStart',x);await p.waitForTimeout(280);
    await finger('touchMove',end);
    await p.locator('.rail-cell.after').waitFor();
    await finger('touchEnd');
  }else{
    await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x+18,y);
    await p.mouse.move(end,y,{steps:5});await p.locator('.rail-cell.after').waitFor();
    await p.mouse.up();
  }
}
for(const width of [1280,900])test('J4 折叠侧栏进出画布图标不跳位 '+width,async t=>{
  const c=await board(),p=await page(t,width,'/canvas');
  const toggle=btn(p,'切换侧栏');
  // 导航与侧栏开关；底部皮肤切换另有规格，不在本项。
  const nav='.sidebar > .brand button, .sidebar > button';
  if(await toggle.getAttribute('aria-expanded')==='true')await toggle.click();
  const geometry=()=>p.locator(nav+' svg').evaluateAll(xs=>xs.map(el=>{
    const r=el.getBoundingClientRect();return [r.x+r.width/2,r.y,r.width,r.height];
  }));
  const before=await geometry();
  assert.ok(before.length>=4&&before.every(([cx,,,h])=>Math.abs(cx-32)<1&&h>=18));
  await p.goto(root+'/#/canvas/'+c);
  await p.locator('.canvas-wrap').waitFor();
  assert.deepEqual(await geometry(),before);
  for(const button of await p.locator(nav).all()){
    await button.hover();
    const name=await button.getAttribute('aria-label');
    assert.equal(await button.evaluate(b=>getComputedStyle(b,'::after').content),JSON.stringify(name==='切换侧栏'?'展开侧栏':name));
  }
  await check(p,'J4-in',width);
  await toggle.click();
  await btn(p,'画布列表').click();await btn(p,'新画布').waitFor();
  assert.equal(await toggle.getAttribute('aria-expanded'),'false');
  assert.deepEqual(await geometry(),before);
  await btn(p.locator('.sidebar'),'工作台').focus();
  await p.keyboard.press('Tab');
  assert.equal(await p.locator('.sidebar :focus').evaluate(b=>getComputedStyle(b,'::after').content),'"项目"');
  await check(p,'J4-out',width);
});
for(const width of [1280,390,320]){
  for(const type of ['image','video','text'])test('J1 轻量名称与单框选中缩放 '+type+' '+width,async t=>{
    const c=await board(),a=await make(c,'测试卡片',type,0);
    const p=await page(t,width,'/canvas/'+c+'?focus='+a.id);
    const card=p.locator('.node'),body=card.locator(type==='text'?'.text-body':'.generation-frame');
    const scale=()=>p.locator('.canvas-layer').evaluate(x=>new DOMMatrix(getComputedStyle(x).transform).a);
    const shape=()=>card.evaluate(x=>[x.offsetWidth,x.offsetHeight,x.querySelector('.text-body,.generation-frame').offsetHeight]);
    if(width<600){
      const touch=await p.context().newCDPSession(p);
      const pinch=(type,span)=>touch.send('Input.dispatchTouchEvent',{type,
        touchPoints:span?[-span,span].map((dx,id)=>({id,x:width/2+dx,y:246})):[]});
      await pinch('touchStart',110);await pinch('touchMove',55);await pinch('touchEnd');
    }else for(let i=0;i<4;i++)await btn(p,'缩小').click();
    await p.keyboard.press('Escape');
    await p.locator('.node:not(.sel)').waitFor();
    const before=await shape(),zoom=await scale();
    assert.ok(zoom<.7);
    assert.ok(await body.isVisible());
    assert.equal(await card.locator('.node-title,.node-kind,.result-title').count(),0);
    assert.equal(await card.getAttribute('aria-label'),'测试卡片');
    if(type!=='text')assert.deepEqual(await body.evaluate(x=>[getComputedStyle(x).borderStyle,x.offsetWidth-x.parentElement.clientWidth]),['solid',-16]);
    assert.ok(!await card.locator('.node-caption').isVisible());
    await check(p,'J1-'+type+'-before',width);
    await press(body,width);
    await p.locator('.node.sel').waitFor();
    const panel=p.locator('.node-composer');
    await panel.waitFor();
    assert.equal(await scale(),zoom);
    assert.deepEqual(await shape(),before);
    const r=await card.boundingBox(),s=await panel.boundingBox();
    assert.ok(s.y>=r.y+r.height-1&&s.y+s.height<=p.viewportSize().height);
    assert.equal(await card.locator('.node-caption').innerText(),'测试卡片');
    assert.ok(await card.locator('.node-caption').isVisible());
    await check(p,'J1-'+type,width);
    await press(btn(panel,'关闭'),width);
    assert.equal(await scale(),zoom);
    assert.deepEqual(await shape(),before);
    assert.equal(await card.locator('.node-title,.node-kind,.result-title').count(),0);
  });
  test('K1 节点自动编号、改名、取消和刷新 '+width,async t=>{
    const c=await board(),p=await page(t,width,'/canvas/'+c);
    const add=async type=>{
      await press(btn(p,'添加节点'),width);
      await press(btn(p,type+'节点'),width);
    };
    const label=p.locator('.node.sel .node-caption');
    for(const name of ['视频 1','视频 2','图片 1','文本 1']){
      await add(name.slice(0,2));
      await label.filter({hasText:name}).waitFor();
      assert.equal(await label.innerText(),name);
    }
    const rename=async(value,key)=>{
      await press(btn(p.locator('.node-composer'),'更多'),width);
      await press(btn(p,'改名'),width);
      const input=p.getByLabel('节点名');
      await input.fill(value);await input.press(key);
    };
    await rename('   ','Enter');
    assert.equal(await label.innerText(),'文本 1');
    await rename('开场旁白','Enter');
    await p.getByText('开场旁白',{exact:true}).waitFor();
    await add('视频');
    await label.filter({hasText:'视频 3'}).waitFor();
    await rename('改动','Escape');
    assert.equal(await label.innerText(),'视频 3');
    await rename('雨后的站台','Tab');
    await label.filter({hasText:'雨后的站台'}).waitFor();
    await check(p,'K1',width);
    await p.waitForFunction(async c=>(await (await fetch('/api/t/canvas_nodes?canvas_id='+c)).json()).some(n=>n.title==='雨后的站台'),c);
    await p.reload();await p.waitForLoadState('networkidle');
    assert.deepEqual((await p.locator('.node-caption').allTextContents()).sort(),['视频 1','视频 2','图片 1','开场旁白','雨后的站台'].sort());
  });
  test('K2 加号快速生成与草稿恢复 '+width,async t=>{
    const c=await board(),p=await page(t,width,'/canvas/'+c);
    for(const prompt of ['','黄昏的站台']){
      assert.equal(await p.locator('.quick-gen').count(),0);
      assert.equal(await btn(p,'快速生成').count(),0);
      await press(btn(p,'添加节点'),width);
      await btn(p.locator('.menu'),'快速生成').waitFor();
      await check(p,'K2-menu',width);
      await press(btn(p,'快速生成'),width);
      const field=p.getByLabel('快速提示词');
      assert.equal(await field.inputValue(),prompt);
      await field.fill('黄昏的站台');
      await check(p,'K2',width);
      await press(btn(p,'收起创作栏'),width);
    }
    assert.equal(await p.locator('.node').count(),0);
  });
  test('J2 放大后点选只平移，上传和消息栏仍可用 '+width,async t=>{
    const c=await board(),a=await make(c,'测试视频','video',0);
    const p=await page(t,width,'/canvas/'+c+'?focus='+a.id);
    await p.keyboard.press('Escape');
    for(let i=0;i<6;i++)await p.keyboard.press('+');
    const card=p.locator('.node'),upload=btn(card,'上传视频');
    const before=await card.boundingBox();
    assert.ok(before.width>750);
    await press(card.locator('.card-upload > svg'),width);
    await p.locator('.node-composer').waitFor();
    assert.equal((await card.boundingBox()).width,before.width);
    for(const el of [upload,p.locator('.run-generation')]) {
      assert.ok(await el.evaluate(x=>{
        const r=x.getBoundingClientRect();
        return x.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
      }));
    }
    await check(p,'J2',width);
    assert.equal(await btn(p,'聚焦卡片').count(),0);
    await fitCanvas(p);
    const r=await card.boundingBox();
    assert.ok(r.width<before.width&&r.x>=0&&r.y>=0&&r.x+r.width<=width);
    assert.equal(await p.locator('.node-composer').count(),0);
  });
  test('J3 左下添加居中，双击和右键按落点新建 '+width,async t=>{
    const c=await board(),p=await page(t,width,'/canvas/'+c);
    const stage=p.locator('.canvas-wrap'),plus=btn(p,'添加节点');
    const area=await stage.boundingBox(),button=await plus.boundingBox();
    assert.ok(button&&button.x-area.x<24&&area.y+area.height-button.y-button.height<24);
    assert.equal(await p.locator('.canvas-tools').getByRole('button',{name:/文本节点|图片节点|视频节点/}).count(),0);
    await p.keyboard.press('-');
    await p.mouse.move(area.x+40,area.y+40);await p.mouse.down({button:'right'});
    await p.mouse.move(area.x+110,area.y+80,{steps:5});await p.mouse.up({button:'right'});
    const world=async(x,y)=>p.locator('.canvas-layer').evaluate((el,[x,y])=>{
      const r=el.getBoundingClientRect(),z=new DOMMatrix(getComputedStyle(el).transform).a;
      return [(x-r.x)/z,(y-r.y)/z];
    },[x,y]);
    const assertCenter=async(type,[x,y])=>{
      await p.locator('.node.sel').waitFor();
      const n=(await api('t/canvas_nodes?canvas_id='+c)).find(n=>n.type===type);
      assert.ok(Math.abs(n.x+n.w/2-x)<1&&Math.abs(n.y+n.h/2-y)<1,JSON.stringify({x,y,n}));
    };
    const center=await world(area.x+area.width/2,area.y+area.height/2);
    await press(plus,width);
    await btn(p,'图片节点').waitFor();
    assert.ok(await btn(p,'批量导入').isVisible());
    await check(p,'J3-menu',width);
    await press(btn(p,'图片节点'),width);
    await assertCenter('image',center);
    await p.locator('.node-composer').waitFor();
    await check(p,'J3',width);
    assert.ok(await plus.evaluate(x=>{const r=x.getBoundingClientRect();return x.contains(document.elementFromPoint(r.x+20,r.y+20))}));
    if(width>600){
      for(const [type,label,side] of [['text','文本',40],['video','视频',area.width-40]]){
        await p.keyboard.press('Escape');
        const x=area.x+side,y=area.y+(type==='video'?210:75),at=await world(x,y);
        assert.ok(await p.evaluate(([x,y])=>document.elementFromPoint(x,y).closest('.canvas-wrap')!==null,[x,y]));
        if(type==='text')await p.mouse.dblclick(x,y);else await p.mouse.click(x,y,{button:'right'});
        await btn(p,label+'节点').click();
        await assertCenter(type,at);
      }
    }
  });
  test('G1 参考轨直接拖、移除、撤销与编号 '+width,async t=>{
    const c=await board(),a=await make(c,'站台','image',0,0,{file:stills[0].file}),
      b=await make(c,'车窗','image',0,280,{file:stills[1].file}),
      g=await make(c,'雨夜','generate',430,0,{mode:'omni_ref',prompt:'',refs:[ref('天空',2)]});
    await link(c,a,g,0);await link(c,b,g,1);
    const p=await page(t,width,'/canvas/'+c+'?focus='+g.id);
    await press(p.locator('.node.sel .nh'),width);
    const items=p.locator('.rail-item'),remove=p.locator('.rail-remove').first();
    await items.first().waitFor();
    if(width>600){
      assert.equal(await remove.evaluate(x=>getComputedStyle(x).opacity),'0');
      await items.first().hover();
      assert.equal(await remove.evaluate(x=>getComputedStyle(x).opacity),'1');
    }else{
      const tile=await items.first().boundingBox(),cell=await p.locator('.rail-cell').first().boundingBox();
      assert.equal(await p.locator('.rail-options').count(),0);
      assert.ok(tile.height>=44&&tile.width>=44&&cell.height===tile.height);
      await items.first().tap();
      const menu=p.locator('.menu');
      await btn(menu,'定位来源').waitFor();
      await btn(menu,'插入 @图片1').waitFor();
      await p.keyboard.press('Escape');
      assert.equal(await remove.isVisible(),false);
    }
    await p.locator('.composer-text').fill('从@图片1到@图片2');
    if(width>600)await items.first().hover();
    await check(p,'G1',width);
    await drag(p,width);
    await p.waitForFunction(()=>document.querySelector('.rail-item').title.startsWith('车窗'));
    assert.equal(await p.locator('.composer-text').inputValue(),'从@图片2到@图片1');
    assert.equal(await p.locator('.v-dialog').count(),0);
    if(width>600)await items.first().hover();
    await removeRef(p,remove,width);
    await p.waitForFunction(()=>document.querySelectorAll('.rail-item').length===2);
    assert.equal((await api('t/canvas_nodes/'+b.id)).title,'车窗');
    assert.equal(await p.locator('.composer-text').inputValue(),'从@图片1到');
    await btn(p,'撤销').last().click();
    await p.waitForFunction(()=>document.querySelectorAll('.rail-item').length===3);
    await p.waitForFunction(()=>document.querySelector('.composer-text').value==='从@图片2到@图片1');
    await p.reload();await p.waitForLoadState('networkidle');await press(p.locator('.node.sel .nh'),width);
    assert.match(await items.first().getAttribute('title'),/^车窗/);
    await items.last().scrollIntoViewIfNeeded();
    if(width>600)await items.last().hover();
    await removeRef(p,p.locator('.rail-remove').last(),width);
    assert.equal(await items.count(),2);
    await p.waitForFunction(async id=>!(await (await fetch('/api/t/canvas_nodes/'+id)).json()).data.refs.length,g.id);
  });
  test('G2 文本卡下方输入、改名、中心拖动与刷新 '+width,async t=>{
    const c=await board(),a=await make(c,'旁白','text',0,0,{text:'等车'});
    const p=await page(t,width,'/canvas/'+c+'?focus='+a.id);
    await p.keyboard.press('Escape');
    const body=p.locator('.text-body');
    await press(body,width);
    assert.equal(await p.locator('.node textarea,.node [contenteditable=true]').count(),0);
    const field=p.locator('.text-composer').getByLabel('文本内容');
    assert.equal(await field.inputValue(),'等车');
    assert.equal(await p.locator('.text-composer .run-generation').count(),0);
    assert.equal(await btn(p,'编辑').count(),0);
    await field.fill('雨停了。\n她听见远处的列车声。x');
    await p.keyboard.press('Backspace');
    assert.equal(await body.textContent(),'雨停了。\n她听见远处的列车声。');
    await check(p,'G2',width);
    await press(btn(p.locator('.text-composer'),'更多'),width);
    await p.getByText('改名',{exact:true}).click();
    const title=p.getByLabel('节点名');
    await title.fill('雨夜旁白');await title.press('Enter');
    await p.waitForFunction(async id=>(await (await fetch('/api/t/canvas_nodes/'+id)).json()).title==='雨夜旁白',a.id);
    await p.keyboard.press('Escape');
    await p.locator('.node:not(.sel)').waitFor();
    const box=await body.boundingBox(),x=box.x+box.width/2,y=box.y+box.height/2;
    if(width>600){
      await p.mouse.move(x,y);await p.mouse.down();
      await p.mouse.move(x+45,y+25,{steps:5});await p.mouse.up();
    }else{
      const touch=await p.context().newCDPSession(p);
      const finger=(type,touchPoints)=>touch.send('Input.dispatchTouchEvent',{type,touchPoints});
      await finger('touchStart',[{x,y}]);await finger('touchMove',[{x:x+45,y:y+25}]);await finger('touchEnd',[]);
    }
    await p.waitForFunction(async id=>(await (await fetch('/api/t/canvas_nodes/'+id)).json()).x>0,a.id);
    assert.equal(await field.count(),0);
    await p.reload();await body.waitFor();
    assert.equal(await body.textContent(),'雨停了。\n她听见远处的列车声。');
    await press(body,width);
    assert.equal(await field.inputValue(),await body.textContent());
    if(width>600){
      await body.dblclick();
      assert.equal(await field.evaluate(x=>x===document.activeElement),true);
    }
  });
  test('P22 旧文本编号、重名避让与手动改名 '+width,async t=>{
    const c=await board(),a=await make(c,'笔记 1','text',0);
    await make(c,'文本 1','text',400);
    await make(c,'笔记摘录','text',800);
    const p=await page(t,width,'/canvas/'+c+'?focus='+a.id);
    const card=p.locator('[data-node="'+a.id+'"]');
    assert.equal(await card.getAttribute('aria-label'),'文本 2');
    assert.equal(await p.locator('[aria-label="笔记摘录"].node').count(),1);
    await press(card.locator('.text-body'),width);
    await press(btn(p.locator('.text-composer'),'更多'),width);
    await press(btn(p,'改名'),width);
    const title=p.getByLabel('节点名');
    assert.equal(await title.inputValue(),'文本 2');
    await title.fill('雨夜');await title.press('Enter');
    await p.waitForFunction(async id=>(await (await fetch('/api/t/canvas_nodes/'+id)).json()).title==='雨夜',a.id);
  });
  test('G3 图片、视频与连线浮层不挤压画布 '+width,async t=>{
    const c=await board(),a=await make(c,'站台','image',0,0,{file:stills[0].file}),
      b=await make(c,'列车','video',0,310),g=await make(c,'远景','generate',430);
    await link(c,a,g,0);
    for(const n of [a,b]){
      const p=await page(t,width,'/canvas/'+c+'?focus='+n.id);
      const stage=p.locator('.canvas-wrap'),card=p.locator('.node.sel');
      const before=await stage.boundingBox();
      await press(card.locator('.nh'),width);
      const panel=p.locator('.node-composer');
      if(n===a)await panel.getByText(/下载|保存|存到相册/).waitFor();
      else await btn(card,'上传视频').waitFor();
      const r=await card.boundingBox(),s=await panel.boundingBox();
      assert.ok(s.y>=r.y+r.height-1&&s.y+s.height<=p.viewportSize().height,JSON.stringify({r,s}));
      assert.deepEqual(await stage.boundingBox(),before);
      await check(p,n===a?'G3':'G3-video',width);
      if(n===a){
        await btn(p,'管理连线').click();
        await btn(p,'管理 站台 → 远景').click();
        await p.locator('.edge-panel').waitFor();
        assert.deepEqual(await stage.boundingBox(),before);
        await check(p,'G3-edge',width);
      }
    }
  });
  test('G4 旧输出卡再创作草稿独立排序和移除 '+width,async t=>{
    const c=await board(),refs=[ref('站台',0),ref('车窗',1)],
      a=await make(c,'片段','generate',0,0,{mode:'omni_ref',prompt:'雨后',refs,params:{duration:1}});
    const p=await page(t,width,'/canvas/'+c+'?focus='+a.id);
    await btn(p,'参数').click();await p.locator('.run-generation').click();
    await btn(p.locator('.v-dialog'),'确认生成').click();
    await p.locator('.generation-video').waitFor({timeout:15000});
    const take=(await api('t/takes')).find(t=>t.canvas_id===c);
    await make(c,'旧输出','video',460,0,{file:take.file,sourceTaskId:take.id});
    await p.reload();await p.waitForLoadState('networkidle');
    await fitCanvas(p);
    await press(p.locator('.node:has(.clip-view) .nh'),width);
    await check(p,'G4-tap',width);
    await p.locator('.composer-text').fill('从@图片1到@图片2');
    await drag(p,width);
    assert.equal(await p.locator('.composer-text').inputValue(),'从@图片2到@图片1');
    if(width>600)await p.locator('.rail-item').first().hover();
    await removeRef(p,p.locator('.rail-remove').first(),width);
    assert.equal(await p.locator('.rail-item').count(),1);
    assert.equal(await p.locator('.composer-text').inputValue(),'从@图片1到');
    assert.equal((await api('t/canvas_nodes?canvas_id='+c)).length,2);
    assert.deepEqual((await api('t/canvas_nodes/'+a.id)).data.refs,refs);
    assert.deepEqual((await api('t/takes')).find(t=>t.canvas_id===c).spec.refs.map(r=>r.name),['站台','车窗']);
    await check(p,'G4',width);
  });
  test('G5 混排后断线保留其他参考顺序 '+width,async t=>{
    const c=await board(),a=await make(c,'站台','image',0,0,{file:stills[0].file}),
      b=await make(c,'车窗','image',0,280,{file:stills[1].file}),
      g=await make(c,'雨夜','generate',430,0,{mode:'omni_ref',refs:[{...ref('天空',2),slot:0}]});
    await link(c,a,g,0);await link(c,b,g,1);
    const p=await page(t,width,'/canvas/'+c+'?focus='+g.id);
    await press(p.locator('.node.sel .nh'),width);
    await drag(p,width);
    await p.waitForFunction(()=>document.querySelector('.rail-item').title.startsWith('站台'));
    const names=()=>p.locator('.rail-item').evaluateAll(all=>all.map(x=>x.title.split(' · ')[0]));
    assert.deepEqual(await names(),['站台','天空','车窗']);
    if(width>600)await p.locator('.rail-item').first().hover();
    await removeRef(p,p.locator('.rail-remove').first(),width);
    await p.waitForFunction(()=>document.querySelectorAll('.rail-item').length===2);
    assert.deepEqual(await names(),['天空','车窗']);
    await check(p,'G5',width);
    await btn(p,'撤销').last().click();
    await p.waitForFunction(()=>document.querySelectorAll('.rail-item').length===3);
    assert.deepEqual(await names(),['站台','天空','车窗']);
  });
  test('G6 长参考轨边缘滚动、取消与跨屏排序 '+width,async t=>{
    const refs=Array.from({length:11},(_,i)=>({name:'正文'+i,use:'文字参考',text:'段落'+i}));
    const c=await board(),a=await make(c,'长参考轨','generate',0,0,{mode:'t2i',refs,prompt:'雨夜列车'});
    const p=await page(t,width,'/canvas/'+c+'?focus='+a.id);
    await press(p.locator('.node.sel .nh'),width);
    const list=p.locator('.rail-items'),items=list.locator('.rail-item');
    const box=await list.boundingBox(),x=box.x+16,y=box.y+34,end=box.x+box.width-6;
    const finish=()=>p.waitForFunction(()=>{const l=document.querySelector('.rail-items');return l.scrollLeft+l.clientWidth>=l.scrollWidth-1;});
    const start=async()=>{
      await list.evaluate(l=>l.scrollLeft=0);
      await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(end,y,{steps:4});
    };
    await start();await finish();await p.keyboard.press('Escape');await p.mouse.up();
    assert.equal(await p.locator('.v-dialog').count(),0);
    assert.equal(await items.first().innerText(),'正文0');
    if(width<600){
      await list.evaluate(l=>l.scrollLeft=0);
      const touch=await p.context().newCDPSession(p);
      const finger=(type,x)=>touch.send('Input.dispatchTouchEvent',{type,touchPoints:x?[{x,y}]:[]});
      await finger('touchStart',end-40);await finger('touchMove',x);await finger('touchEnd');
      assert.ok(await list.evaluate(l=>l.scrollLeft>0));
      assert.equal(await items.first().innerText(),'正文0');
      await list.evaluate(l=>l.scrollLeft=0);
      await finger('touchStart',x);await p.waitForTimeout(280);await finger('touchMove',end);
      await finish();await check(p,'G6',width);await finger('touchEnd');
    }else{
      await start();await finish();await check(p,'G6',width);await p.mouse.up();
    }
    await p.waitForFunction(()=>document.querySelector('.rail-cell:last-child span').innerText==='正文0');
    assert.equal(await p.locator('.composer-text').inputValue(),'雨夜列车');
    assert.equal(await p.locator('.v-dialog').count(),0);
  });
}

for(const width of [1280,390,320]) {
  test('P21 节点右上角删除、取消选择和整组撤销 '+width,async t=>{
    const c=await board(),a=await make(c,'长标题的列车站台素材图','image',0),b=await make(c,'视频 1','video',380);
    await link(c,a,b,0);
    const p=await page(t,width,'/canvas/'+c+'?focus='+a.id);
    const card=p.locator('[data-node="'+a.id+'"]'),trash=btn(p,'删除节点');
    const noTopDelete=async()=>{
      assert.equal(await p.locator('.canvas-tools button[aria-label^="删除"]').count(),0);
    };
    await noTopDelete();
    await trash.waitFor();
    const position=async()=>{
      const frame=await card.boundingBox(),button=await trash.boundingBox();
      assert.equal(Math.round(button.width),44);
      assert.equal(Math.round(button.height),44);
      assert.ok(Math.abs((frame.x+frame.width)-(button.x+button.width))<9);
      assert.ok(button.y+button.height<=frame.y+2);
      assert.ok(button.x>=0&&button.y>=0&&button.x+button.width<=width);
    };
    await position();
    await check(p,'P21-single',width);
    await p.keyboard.press('Escape');
    await trash.waitFor({state:'detached'});
    await press(card.locator('.node-caption'),width);
    await trash.waitFor();
    if(width===1280){
      await btn(p,'缩小').click();
      await position();
      await btn(p.locator('.sidebar'),'黑暗模式').click();
      await check(p,'P21-dark',width);
    }
    await press(trash,width);
    await card.waitFor({state:'detached'});
    assert.equal(await p.locator('.node').count(),1);
    assert.equal(await p.locator('.edge-hit').count(),0);
    await trash.waitFor({state:'detached'});
    await btn(p,'撤销').last().click();
    await card.waitFor();await p.locator('.edge-hit').waitFor({state:'attached'});
    await fitCanvas(p);
    await p.keyboard.press('Control+a');
    const group=btn(p,'删除所选');
    await group.waitFor();
    await noTopDelete();
    assert.equal(await trash.count(),0);
    assert.equal(await group.innerText(),'2');
    await check(p,'P21-group',width);
    await press(group,width);
    await p.locator('.node').first().waitFor({state:'detached'});
    await btn(p,'撤销').last().click();
    await p.locator('.node').nth(1).waitFor();
    await p.locator('.edge-hit').waitFor({state:'attached'});
  });
}

test('P21 贴顶悬停不能把删除热区移到卡面',async t=>{
  const c=await board(),a=await make(c,'站台','image',0,0,{file:stills[0].file});
  const p=await page(t,1280,'/canvas/'+c);
  const card=p.locator('[data-node="'+a.id+'"]'),area=p.locator('.canvas-wrap');
  const box=await card.boundingBox(),top=(await area.boundingBox()).y;
  await area.dispatchEvent('wheel',{deltaY:box.y-top-5});
  await p.waitForFunction(y=>Math.abs(document.querySelector('.node').getBoundingClientRect().top-y)<2,top+5);
  const x=box.x+box.width-76,y=top+22;
  await p.mouse.move(x,y);
  await card.locator('.node-caption').waitFor();
  assert.equal(await btn(card,'删除节点').count(),0);
  await p.mouse.click(x,y);
  await p.locator('.node-composer').waitFor();
  assert.equal((await api('t/canvas_nodes?canvas_id='+c))[0].id,a.id);
});

test('P21 悬停出现、移开消失、选中 A 后悬停只删除 B',async t=>{
  const c=await board(),a=await make(c,'图片 1','image',0),b=await make(c,'视频 1','video',380);
  await link(c,a,b,0);
  const p=await page(t,1280,'/canvas/'+c);
  await fitCanvas(p);
  const first=p.locator('[data-node="'+a.id+'"]'),second=p.locator('[data-node="'+b.id+'"]');
  const away=()=>p.mouse.move(160,160);
  const trash=btn(second,'删除节点');
  await away();
  assert.equal(await btn(p,'删除节点').count(),0);
  await second.hover();
  await trash.waitFor();
  const box=await trash.boundingBox();
  await p.mouse.move(box.x+22,box.y+22,{steps:20});
  assert.ok(await trash.evaluate(b=>b.matches(':hover')));
  assert.equal(await p.locator('.node.sel').count(),0);
  await check(p,'P21-hover',1280);
  await away();
  await trash.waitFor({state:'detached'});
  await first.locator('.node-caption').click();
  await away();
  await btn(first,'删除节点').waitFor();
  await second.hover();
  await trash.click();
  await second.waitFor({state:'detached'});
  assert.ok(await first.isVisible());
  assert.ok(await btn(first,'删除节点').isVisible());
  assert.equal(await p.locator('.edge-hit').count(),0);
  await btn(p,'撤销').last().click();
  await second.waitFor();
  await p.locator('.edge-hit').waitFor({state:'attached'});
});
