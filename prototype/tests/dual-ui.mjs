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
const browser=await chromium.launch({args:['--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream']});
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
  test('P27a 框选、编组、改名、定位、解除 '+width,async t=>{
    const project=await api('t/projects',{title:'回声'});
    const c=(await api('t/canvases',{title:'回声',project_id:width===390?null:project.id})).id;
    const a=await make(c,'文本 1','text',0,0,{text:'雨停了，站台亮起灯。'});
    const still=(await api('t/takes')).find(t=>t.status==='done'&&!t.spec.video);
    const b=await make(c,'图片 1','image',430,0,{file:still.file,mime:'image/jpeg'});
    const p=await page(t,width,'/canvas/'+c);
    await fitCanvas(p);
    const area=await p.locator('.canvas-wrap').boundingBox();
    if(width<768){
      await btn(p,'更多工具').tap();
      await p.getByText('框选',{exact:true}).or(btn(p,'框选')).first().tap();
      await btn(p,'退出框选').waitFor();
      const touch=await p.context().newCDPSession(p);
      const finger=(type,x,y)=>touch.send('Input.dispatchTouchEvent',{type,touchPoints:x?[{x,y}]:[]});
      await finger('touchStart',area.x+12,area.y+25);
      await finger('touchMove',area.x+area.width-12,area.y+area.height-70);
      await finger('touchEnd');
    }else{
      await p.mouse.move(area.x+6,area.y+25);await p.mouse.down();
      await p.mouse.move(area.x+area.width-5,area.y+area.height-70,{steps:10});await p.mouse.up();
    }
    await btn(p,'编为分镜').waitFor();
    await check(p,'P27-select',width);
    if(width<768)await btn(p,'编为分镜').tap();else await btn(p,'编为分镜').click();
    if(width===390)await p.getByText('回声',{exact:true}).last().click();
    const menu=btn(p,'镜 01 组操作');
    await menu.waitFor();
    assert.equal(await btn(p,'编为分镜').count(),0);
    const [s]=await api('t/shots?project_id='+project.id);
    assert.deepEqual(new Set(s.canvas_group.node_ids),new Set([a.id,b.id]));
    assert.equal(s.visual,a.data.text);
    await check(p,'P27-group',width);
    if(width>=768){
      // 编组后拖组名或任一成员卡片均整体同步移动，保持相对位置固定；解除编组后再各自独立拖动
      const readPos=async()=>{
        const rows=await api('t/canvas_nodes?canvas_id='+c);
        return [rows.find(n=>n.id===a.id),rows.find(n=>n.id===b.id)];
      };
      const [a0,b0]=await readPos();
      const tagBox=await p.locator('.shot-tag-handle').boundingBox();
      await p.mouse.move(tagBox.x+tagBox.width/2,tagBox.y+tagBox.height/2);
      await p.mouse.down();
      await p.mouse.move(tagBox.x+tagBox.width/2+60,tagBox.y+tagBox.height/2+40,{steps:6});
      await p.mouse.up();
      await p.waitForTimeout(250);
      const [a1,b1]=await readPos();
      assert.ok(Math.abs(a1.x-a0.x)>10&&Math.abs(a1.y-a0.y)>10,'拖分镜组标签整体移动');
      assert.equal(b1.x-a1.x,b0.x-a0.x,'拖组标签后成员水平间距固定');
      assert.equal(b1.y-a1.y,b0.y-a0.y,'拖组标签后成员垂直间距固定');
      const cardBox=await p.locator(`[data-node="${a.id}"]`).boundingBox();
      await p.mouse.move(cardBox.x+cardBox.width/2,cardBox.y+cardBox.height/2);
      await p.mouse.down();
      await p.mouse.move(cardBox.x+cardBox.width/2-40,cardBox.y+cardBox.height/2-20,{steps:6});
      await p.mouse.up();
      await p.waitForTimeout(250);
      const [a2,b2]=await readPos();
      assert.ok(Math.abs(a2.x-a1.x)>10,'拖组内单个节点同样带动整组移动');
      assert.equal(b2.x-a2.x,b0.x-a0.x,'拖组成员后水平相对位置保持固定');
      assert.equal(b2.y-a2.y,b0.y-a0.y,'拖组成员后垂直相对位置保持固定');
    }
    await menu.click();await p.getByText('分镜改名',{exact:true}).click();
    await p.getByLabel('分镜名称').fill('站台灯光');
    await btn(p.locator('dialog'),'保存').click();
    await btn(p,'站台灯光 组操作').click();await p.getByText('查看分镜',{exact:true}).click();
    await btn(p,'站台灯光').waitFor();
    await p.locator('.v-thumb img').waitFor();
    await check(p,'P27-card',width);
    await btn(p,'定位分镜组').click();
    await btn(p,'站台灯光 组操作').click();
    await p.getByText('解除编组',{exact:true}).click();
    await p.locator('.shot-frame').waitFor({state:'detached'});
    assert.equal((await api('t/shots/'+s.id)).canvas_group,null);
    assert.equal((await api('t/canvas_nodes?canvas_id='+c)).length,2);
  });
  test('P27b 草稿与取消、确认视频、回到原组、重试复用 '+width,async t=>{
    const project_id=(await api('t/projects',{title:'末班车'})).id;
    const s=await api('t/shots',{project_id,visual:'雨后的站台',sort:1,duration:2});
    const p=await page(t,width,'/projects/'+project_id+'/script?mode=shots');
    const card=p.locator('.v-shot'),dialog=p.locator('dialog.v-dialog');
    const boards=()=>api('t/canvases?project_id='+project_id);
    await btn(card,'生成视频').click();await btn(dialog,'关闭').click();
    assert.equal((await boards()).length,0);
    assert.equal(await btn(card,'定位分镜组').count(),0);
    for(let i=1;i<=2;i++){
      await btn(card,'生成视频').click();await btn(dialog,'确认生成').click();
      await dialog.waitFor({state:'hidden'});
      await btn(card,'定位分镜组').waitFor();
      await btn(card,'生成视频').waitFor({timeout:15000});
      assert.equal((await boards()).length,1);
      const group=(await api('t/shots/'+s.id)).canvas_group;
      const versions=await api('t/takes?shot_id='+s.id);
      assert.equal(versions.length,i);
      assert.ok(versions.every(t=>t.status==='done'&&t.node_id===group.output));
      assert.equal((await api('t/canvas_nodes?canvas_id='+group.canvas_id)).length,1);
      assert.equal(group.node_ids.length,1);
      await btn(card,'定位分镜组').click();
      await btn(p,'播放视频').waitFor();
      await p.locator('.node-composer').waitFor();
      await check(p,'P27-output',width);
      await btn(p,'返回分镜').click();await card.waitFor();
    }
  });
}
test('P27d 多画布选择，生成图片不入画布，离线不建组，恢复后只建一次',async t=>{
  const project_id=(await api('t/projects',{title:'夜班'})).id;
  const s=await api('t/shots',{project_id,visual:'车站',duration:2,sort:1});
  const first=await api('t/canvases',{title:'草图',project_id});
  const second=await api('t/canvases',{title:'定稿',project_id});
  const p=await page(t,390,'/projects/'+project_id+'/script?mode=shots');
  const dialog=p.locator('dialog.v-dialog');
  await btn(p,'镜 01').click();
  await p.getByLabel('镜 01 类型').selectOption({label:'图片'});
  await btn(p,'生成图片').click();
  assert.equal(await dialog.getByLabel('分镜画布').count(),0);
  await btn(dialog,'确认生成').click();
  await dialog.waitFor({state:'hidden'});
  await btn(p,'生成图片').waitFor({timeout:15000});
  assert.equal((await api('t/shots/'+s.id)).canvas_group,null);
  await p.getByLabel('镜 01 类型').selectOption({label:'视频'});
  await btn(p,'生成视频').click();
  await dialog.getByLabel('分镜画布').selectOption(second.id);
  const {installHost,getHost}=await import('../server/production.ts');
  const host=getHost();
  try{
    installHost(undefined);
    await btn(dialog,'确认生成').click();
    await dialog.getByText(/生成服务未连接/).waitFor();
    await btn(dialog,'关闭').click();
    await btn(p,'手动交接').waitFor();
    assert.equal(await btn(p,'定位分镜组').count(),0);
    assert.equal((await api('t/takes?shot_id='+s.id)).length,1);
    assert.equal((await api('t/canvas_nodes?canvas_id='+first.id)).length,0);
    assert.equal((await api('t/canvas_nodes?canvas_id='+second.id)).length,0);
    assert.equal((await api('t/shots/'+s.id)).canvas_group,null);
  }finally{installHost(host);}
  await btn(p,'生成视频').click();
  await dialog.getByLabel('分镜画布').selectOption(second.id);
  await btn(dialog,'确认生成').click();
  await dialog.waitFor({state:'hidden'});
  await btn(p,'生成视频').waitFor({timeout:15000});
  await btn(p,'定位分镜组').waitFor();
  assert.equal((await api('t/shots/'+s.id)).canvas_group.canvas_id,second.id);
  assert.equal((await api('t/canvas_nodes?canvas_id='+second.id)).length,1);
});

test('P27c 分镜归属冲突、跨画布、恢复保护和历史入口',async()=>{
  const c=await board(),d=await board();
  const a=await make(c,'文本','text',0),b=await make(c,'图片','image',400),other=await make(d,'图片','image',0);
  const group=(node_ids,status)=>api('canvas/'+c+'/group',{node_ids,project_id:'train'},status);
  await group([a.id,other.id],409);await group([a.id,a.id],409);
  const s=await group([a.id,b.id]);await group([a.id,b.id],409);
  await api('t/shots/'+s.id,null,200,'DELETE');
  const next=await group([a.id,b.id]);
  await api('t/shots/'+s.id+'/restore',{});
  assert.equal((await api('t/shots/'+s.id)).canvas_group,null);
  assert.ok((await api('t/shots/'+next.id)).canvas_group);
  await api('canvas/send',{source:'shot',id:s.id},409);
  await api('canvas/send',{source:'shots',project_id:'train'},409);
  const r=await api('canvas/send',{source:'project',id:'train',canvas_id:d});
  assert.ok(r.node_ids.length);
  assert.ok(!(await api('t/canvas_nodes?canvas_id='+d)).some(n=>n.origin_key?.startsWith('shot:')));
});

for(const width of [1280,390,320]){
  test('U1 工作台、速记、项目去向 '+width,async t=>{
    const p=await page(t,width);
    const nav=p.locator(width<768?'.bottom-nav':'.sidebar');
    assert.deepEqual(await nav.locator(width<768?'button':'.item:not(.capture):not(.muse-entry) .label').allTextContents(),['工作台','项目','素材库']);
    await p.keyboard.press('n');
    assert.ok(await p.locator('.home-capture textarea').evaluate(x=>document.activeElement===x));
    await p.locator('.home-capture textarea').fill('保留草稿');
    assert.ok((await p.locator('.recent-projects').boundingBox()).y<600);
    await check(p,'U1',width);
    await p.getByText('数据管理',{exact:true}).click();
    await btn(p,'回收站').click();await p.keyboard.press('Escape');
    await btn(nav,'项目').click();
    await p.locator(width<768?'.mobile-note':'.sidebar .capture').click();
    assert.equal(await p.locator('dialog textarea').inputValue(),'保留草稿');
    await p.keyboard.press('Escape');
    await p.locator('.list-open').first().waitFor();
    assert.ok((await p.locator('h1').boundingBox()).height<48);
    await check(p,'U1-projects',width);
    await p.locator('.list-open').first().press('Enter');
    await btn(p.locator('.project-home'),'分镜').click();
    await p.locator('.v-grid').waitFor();
    assert.match(p.url(),/projects\/[^/?]+\/script\?mode=shots/);
    await p.goto(root+'/#'+shots);await p.locator('.v-shot').first().waitFor();
    await btn(nav,'项目').click();await p.locator('.resume-btn').first().click();
    await p.locator('.v-shot').first().waitFor();
    await btn(nav,'工作台').click();await p.locator('.recent-projects button').first().click();
    await p.locator('.v-shot').first().waitFor();
  });
  test('U2 连接与面板 '+width,async t=>{
    const c=await board(),a=await make(c,'长镜头','generate',20,10,{mode:'t2v',prompt:'雨后站台'.repeat(90)}),b=await make(c,'站台','text',500,10,{text:'站台'});
    await api('t/canvas_edges',{canvas_id:c,from_id:b.id,to_id:a.id,kind:'ref',ord:0});
    const p=await page(t,width,'/canvas/'+c+'?focus='+a.id);
    await btn(p,'参数').click();
    assert.equal(await btn(p,'连接').count(),1);
    const run=p.locator('.run-generation');
    await p.locator('.node-composer').evaluate(el=>Promise.all(el.getAnimations().map(a=>a.finished)));
    const box=await run.boundingBox();
    assert.ok(box.y>0&&box.y+box.height<=p.viewportSize().height);
    await check(p,'U2',width);
    await p.locator('.gen-fields').evaluate(el=>el.scrollTop=el.scrollHeight);
    await p.locator('.rail-item').click();
    await btn(p.locator('.menu'),'定位来源').waitFor();
    await p.keyboard.press('Escape');
    assert.equal((await run.boundingBox()).y,box.y);
    assert.ok(await btn(p,'管理连线').locator('svg').isVisible());
    await btn(p,'管理连线').click();await p.locator('.connections').waitFor();
    await btn(p.locator('.connections'),'关闭').click();
    if(width>=768){
      await btn(p,'选目标').click();await p.getByPlaceholder('搜索目标节点').fill('没有');
      await btn(p.locator('.connections'),'关闭').click();
      assert.equal(await p.locator('.connecting').count(),0);
      assert.ok(await run.isVisible());
    }
    await btn(p,'连接').click();await btn(p,'选目标').click();
    await btn(p.locator('.connections'),'关闭').click();await btn(p,'取消连接').click();
    await btn(p,'添加节点').click(); await btn(p,'快速生成').click();await p.locator('.quick-gen').waitFor();
  });
  test('U3 编辑、窗口切换、返回 '+width,async t=>{
    const c=await board(),a=await make(c,'长镜头','generate',800,480,{mode:'t2v',prompt:'雨后站台'});
    const p=await page(t,width,'/canvas/'+c+'?focus='+a.id);
    await btn(p,'参数').click();await p.locator('.run-generation').waitFor();
    assert.equal(await p.locator('.bottom-nav').isVisible(),false);
    assert.ok((await p.locator('.canvas-wrap').boundingBox()).height>310);
    await check(p,'U3',width);
    await p.locator(width<768?'.mobile-note':'.sidebar .capture').click();
    await p.locator('dialog textarea').waitFor();await p.keyboard.press('Escape');
    await p.setViewportSize({width:width===1280?390:1280,height:800});
    await p.waitForFunction(()=>{const a=document.querySelector('.node.sel').getBoundingClientRect(),b=document.querySelector('.canvas-wrap').getBoundingClientRect();return a.left>=b.left-1&&a.right<=b.right+1&&a.top>=b.top-1&&a.bottom<=b.bottom+1});
    await btn(p.locator('.inspector'),'关闭').click();
    await btn(p,'添加节点').waitFor();
    assert.equal(await p.locator('.node.sel').count(),0);
    await btn(p,'画布列表').click();await btn(p,'新画布').waitFor();
  });
  test('U4 分镜收展、关联、目标时长 '+width,async t=>{
    const p=await page(t,width,shots);
    const card=p.locator('.v-shot').first();
    const label=await card.locator('.v-toggle').innerText();
    assert.equal(await card.locator('select').count(),0);
    assert.equal(await btn(card,label+' 关联').count(),1);
    await check(p,'U4',width);
    if(width<768)assert.ok((await card.boundingBox()).height<285);
    await btn(card,'生成视频').click();await p.locator('.v-dialog').waitFor();
    await p.keyboard.press('Escape');
    await card.locator('.v-summary').click();
    assert.equal(await btn(card,label+' 关联').count(),1);
    await btn(card,label+' 更多').click();assert.equal(await p.getByText('在画布中编辑',{exact:true}).count(),0);
    await p.keyboard.press('Escape');
    const duration=card.locator('.v-duration input'),plan=await duration.inputValue();
    await card.locator('.v-time').click();await p.locator('dialog input[role=spinbutton]').fill('8');await btn(p,'完成').click();
    assert.equal(await duration.inputValue(),plan);
    await check(p,'U4-edit',width);
    await card.locator('.v-toggle').click();
    assert.match(await card.locator('.v-summary').innerText(),/8 秒/);
    await card.locator('.v-thumb').click();await p.locator('.v-screen').waitFor();
  });
  test('U5 项目导航与空状态 '+width,async t=>{
    const p=await page(t,width,shots);
    const tabs=p.getByRole('tab');
    assert.deepEqual(await tabs.allTextContents(),['画布','分镜','写作','资料']);
    const y=(await tabs.first().boundingBox()).y;
    await p.getByRole('tab',{name:'写作'}).click();
    await p.locator('.script-add').waitFor();
    assert.equal((await tabs.first().boundingBox()).y,y);
    assert.deepEqual(await p.locator('.script-add .btn').allTextContents(),['模板','场景标题','动作','角色','对白']);
    assert.equal(await btn(p.locator('.script-add'),'创作模板').count(),1);
    await check(p,'U5',width);
    await btn(p,'更多剧本元素').click();await btn(p,'备注').waitFor();
    assert.equal(await p.locator('.menu button').count(),6);
    await btn(p,'项目菜单').click();await btn(p,'导出 Markdown').waitFor();
    await p.keyboard.press('Escape');
    await p.getByRole('tab',{name:'资料'}).click();
    await p.getByRole('tab',{name:'灵感板'}).click();
    await p.locator('.project-content .capture-box textarea').fill('专属');
    await p.keyboard.press('Tab');await p.keyboard.press('n');
    if(!await p.locator('dialog textarea').isVisible())await p.locator(width<768?'.mobile-note':'.sidebar .capture').click();
    assert.equal(await p.locator('dialog textarea').inputValue(),'');
    await p.keyboard.press('Escape');
    await p.locator('.project-heading .grow').click();await btn(p.locator('.project-home'),'资料').click();await p.locator('.project-meta').waitFor();
    await p.goto(root+'/#/ideas');await p.locator('.page h1').waitFor();
    await p.waitForLoadState('networkidle');
    if(await p.locator('.library-search').count()){
      await p.getByPlaceholder('搜索灵感、标签').fill('查无此项');
      await btn(p,'清除筛选').click();
    }else await btn(p.locator('.page'),'记灵感').waitFor();
    await check(p,'U5-ideas',width);
    await p.goto(root+'/#/library');await btn(p,'新建素材').waitFor();
    await p.getByPlaceholder('搜索素材').fill('查无此项');await btn(p,'清除筛选').click();
    await check(p,'U5-library',width);
  });
  test('U6 当前分镜与历史版本的临时调整 '+width,async t=>{
    const p=await page(t,width,shots);
    const card=p.locator('.v-shot').first(),dialog=p.locator('.v-dialog');
    const before=await api('t/shots/shot0'),original=await api('t/takes/'+before.chosen);
    await btn(card,'生成视频').click();
    assert.doesNotMatch(await dialog.locator('header').innerText(),/基于/);
    await btn(dialog,'返回修改').click();
    await dialog.locator('textarea').fill('仅本次生成');
    await dialog.locator('input[role=spinbutton]').fill('6');
    await btn(dialog,'核对参数').click();await dialog.getByText('仅本次生成',{exact:true}).waitFor();
    await check(p,'U6-current',width);
    await btn(dialog,'返回修改').click();
    assert.equal(await dialog.locator('textarea').inputValue(),'仅本次生成');
    assert.equal(await dialog.locator('input[role=spinbutton]').inputValue(),'6');
    await btn(dialog,'取消').click();
    await card.locator('.v-thumb').click();await dialog.getByRole('link',{name:'下载'}).waitFor();
    await btn(dialog,'再创作').click();await dialog.locator('textarea').waitFor();
    assert.match(await dialog.locator('header').innerText(),/基于 V1/);
    await dialog.locator('textarea').fill('仅历史稿');
    await btn(dialog,'核对参数').click();
    assert.match(await dialog.locator('header').innerText(),/基于 V1/);
    await btn(dialog,'返回修改').click();
    assert.equal(await dialog.locator('textarea').inputValue(),'仅历史稿');
    await check(p,'U6',width);
    assert.deepEqual((await api('t/takes/'+before.chosen)).spec,original.spec);
    assert.deepEqual(await api('t/shots/shot0'),before);
    assert.equal((await api('t/takes')).filter(t=>t.status==='running').length,0);
  });
  test('U7 字号、点击范围、键盘与分类 '+width,async t=>{
    const p=await page(t,width,'/projects');
    const trigger=p.locator('.list-item .icon-btn').first();
    await trigger.press('Enter');
    await p.locator('.menu button').first().waitFor();
    assert.ok(await p.locator('.menu').evaluate(el=>el.contains(document.activeElement)));
    await p.keyboard.press('Escape');
    await p.locator('.menu').waitFor({state:'hidden'});
    assert.ok(await trigger.evaluate(el=>document.activeElement===el));
    await p.goto(root+'/#/library');await p.locator('.asset-tabs').waitFor();
    assert.ok(await p.locator('.asset-tabs').evaluate(el=>el.scrollWidth<=el.clientWidth+1&&[...el.children].every(b=>b.scrollWidth<=b.clientWidth+1)));
    await check(p,'U7-library',width);
    await p.goto(root+'/#'+shots);await p.locator('.v-brief').first().waitFor();
    assert.ok(await p.locator('.v-brief').first().evaluate(el=>parseFloat(getComputedStyle(el).fontSize)>=15));
    if(width<768){
      assert.ok(await p.locator('.bottom-nav button,.project-heading button,.v-shot .v-toggle,.v-shot .v-controls button').evaluateAll(bs=>bs.every(b=>b.offsetHeight>=44)));
      assert.ok((await p.locator('.v-shot').nth(1).boundingBox()).y<480);
    }
    await check(p,'U7',width);
  });
}

// 同一项目的七页共用分镜的边界，保留从画布进入的来路。
for (const width of [1680,1280,390,320]) {
  test('P17a 从画布到项目再原路返回 '+width,async t=>{
    const c=await board(),a=await make(c,'来路','text',60,10,{text:'原稿'});
    await board();
    const p=await page(t,width,'/canvas/'+c+'?focus='+a.id);
    const origin=p.url(),view=()=>p.locator('.canvas-layer').evaluate(el=>el.style.transform);
    const start=await view();
    let sends=0;
    p.on('request',req=>{if(req.url().endsWith('/api/canvas/send'))sends++});
    if(width<768)await btn(p,'更多工具').click();
    await btn(p,'项目分镜').click();
    await p.locator('.v-grid').waitFor();
    const back=btn(p,'返回画布');
    assert.ok(await back.isVisible());
    await check(p,'P17a',width);
    await p.locator('main').evaluate(el=>el.scrollTop=el.scrollHeight);
    assert.ok((await back.boundingBox()).y<90);
    assert.ok(await p.locator('.tabs').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await p.getByRole('tab',{name:'写作'}).click();
    await p.getByRole('tab',{name:'故事'}).click();
    await p.locator('.story-tools').waitFor();
    await p.reload();
    await back.waitFor();
    if(width===1680 || width===320){
      await p.getByRole('tab',{name:'大纲'}).click();
      await p.locator('.scene-summary button').first().click();
      await p.locator('.v-grid').waitFor();
    }else await p.getByRole('tab',{name:'分镜'}).click();
    await back.click();
    await p.locator('.node.sel').waitFor();
    assert.equal(p.url(),origin);
    assert.equal(await view(),start);
    assert.equal(sends,0);
    await p.goto(root+'/#'+shots);
    await p.locator('.v-grid').waitFor();
    assert.equal(await back.count(),0);
    assert.ok(await btn(p,'返回项目列表').isVisible());
  });

  test('P26 项目首页、旧链接与资料折叠 '+width,async t=>{
    const p=await page(t,width,'/projects');
    await btn(p,'晚班列车').click();
    const entries=p.locator('.project-entries .home-shortcut');
    await entries.first().waitFor();
    assert.deepEqual(await entries.locator('.home-shortcut-title').allTextContents(),['画布','分镜','写作','资料']);
    const cards=await entries.evaluateAll(nodes=>nodes.map(el=>{
      const {x,y,width,height}=el.getBoundingClientRect();
      return {x,y,width,height,art:el.querySelector('.home-entry-glyph')?.innerHTML};
    }));
    assert.equal(new Set(cards.map(c=>c.art).filter(Boolean)).size,4);
    assert.ok(cards.every(c=>Math.abs(c.width-cards[0].width)<1 && c.height===cards[0].height && c.x+c.width<=width));
    assert.ok(cards[0].x<cards[1].x && cards[0].y===cards[1].y && cards[0].y<cards[2].y);
    assert.ok(cards[2].x===cards[0].x && cards[3].x===cards[1].x && cards[2].y===cards[3].y);
    await btn(p.locator('.project-home'),'写作').click();
    await p.getByRole('tab',{name:'剧本',selected:true}).waitFor();
    await p.locator('.project-heading .grow').click();
    await btn(p.locator('.project-home'),'分镜').click();
    await p.locator('.v-grid').waitFor();
    assert.deepEqual(await p.getByRole('tab').allTextContents(),['画布','分镜','写作','资料']);
    await p.getByRole('tab',{name:'资料'}).click();
    await p.locator('.project-meta').waitFor();
    assert.equal(await p.locator('[data-field=logline]').count(),1);
    assert.equal(await p.locator('[data-field=references]').count(),0);
    await btn(p,'更多资料').click();
    await p.locator('[data-field=references]').waitFor();
    await btn(p,'收起').click();
    await p.goto(root+'/#/projects/train/outline');
    await p.reload();
    await p.getByRole('tab',{name:'大纲',selected:true}).waitFor();
    assert.ok(await p.getByRole('tab',{name:'写作',selected:true}).isVisible());
    await p.goto(root+'/#/projects/train');
    await btn(p.locator('.project-home'),'资料').click();
    await p.getByRole('tab',{name:'概览',selected:true}).waitFor();
    await btn(p,'返回项目列表').click();
    await p.locator('.resume-btn[title="继续 · 概览"]').first().click();
    await p.locator('.project-meta').waitFor();
  });

  test('P17b 项目七页对齐 '+width,async t=>{
    const p=await page(t,width,shots);
    const measure=()=>p.evaluate(()=>{
      const box=sel=>{
        const el=document.querySelector(sel);
        const {x,width}=el.getBoundingClientRect();
        return [x,width];
      };
      return {head:box('.project-heading'),tabs:box('.tabs'),content:box('.project-content'),
        body:box('.project-content > :last-child'),top:document.querySelector('.tabs').getBoundingClientRect().top};
    });
    const ref=await measure();
    assert.deepEqual(ref.body,ref.content);
    if(width===1680)assert.equal(ref.content[1],1340);
    for(const [tab,label] of Object.entries({overview:'概览',board:'灵感板',story:'故事',outline:'大纲',script:'剧本',bible:'设定',shots:'分镜'})){
      const group=tab==='shots'?'分镜':['overview','board','bible'].includes(tab)?'资料':'写作';
      const main=p.getByRole('tab',{name:group,exact:true});
      if(await main.getAttribute('aria-selected')!=='true')await main.click();
      if(tab!=='shots')await p.getByRole('tab',{name:label,exact:true}).click();
      assert.equal(await main.getAttribute('aria-selected'),'true');
      await p.locator('[data-tab='+tab+'].on').waitFor({state:'attached'});
      await p.evaluate(()=>document.querySelector('main').scrollTop=0);
      assert.deepEqual(await measure(),ref,label);
      const widths={overview:['textarea',760],board:['.capture-box',860],story:['textarea',760],script:['.script-add',760],outline:['input[data-field=title]',520],bible:['input',520]};
      if(tab in widths){
        const [sel,cap]=widths[tab];
        const fields=p.locator('.project-content '+sel);
        if(['overview','story','board','script'].includes(tab)){
          await fields.first().waitFor();
          assert.equal((await fields.first().boundingBox()).width,Math.min(cap,ref.content[1]),tab);
        }
        assert.ok(await fields.evaluateAll((els,max)=>els.every(el=>el.getBoundingClientRect().width<=max),cap),tab);
      }
      await check(p,'P17b-'+tab,width);
    }
  });
}


for(const width of [1920,1680,1440,1280,768,390,320]){
  test('P18 一级页面与分镜对齐 '+width,async t=>{
    if(!(await api('t/ideas')).length)await api('t/ideas',{text:'雨后的站台'});
    const p=await page(t,width,shots);
    const nav=p.locator(width<768?'.bottom-nav':'.sidebar');
    const box=sel=>p.locator(sel).evaluate(el=>{
      const {x,y,width,height}=el.getBoundingClientRect();
      return {x,y,width,height};
    });
    for(const state of width<768?['mobile']:['default','toggle']){
      if(state==='toggle'){
        await btn(nav,'切换侧栏').click();
        await p.goto(root+'/#'+shots);
        await p.locator('.v-grid').waitFor();
      }
      const {x,width:w}=await box('.project-content');
      const {y,height}=await box('.project-heading');
      if(width>=1680)assert.equal(w,1340);
      if(width<768)assert.equal(w,width-32);
      await check(p,'P18-'+state+'-shots',width);
      for(const [key,title] of Object.entries({home:'工作台',projects:'项目',canvas:'画布列表',ideas:'素材库',library:'素材库'})){
        if(key==='canvas'||key==='ideas')await p.goto(root+'/#/'+key);
        else await btn(nav,title).click();
        if(key==='ideas'||key==='library')await p.locator(key==='library'?'.library-filters .library-search':'.row.library-search').waitFor();
        await (key==='home'?p.locator('h1.musepot-home-masthead'):p.getByRole('heading',{name:title,exact:true})).waitFor();
        await p.evaluate(()=>document.querySelector('main').scrollTop=0);
        const head=await box('.page > :first-child');
        if(key==='home'){
          assert.deepEqual([head.x,head.y,head.width],[x,y,w],title);
          assert.ok(head.height>=height,'首页大标题区高度不低于常规页头');
          const deck=await box('.home-deck');
          assert.deepEqual([deck.x,deck.width],[x,w],'首页三栏首屏与页面齐宽');
          const capture=await box('.home-capture');
          assert.ok(capture.x>=x&&capture.x+capture.width<=x+w+1&&capture.width<=Math.min(w,860),'首页速记框在页宽内');
        }else{
          assert.deepEqual(head,{x,y,width:w,height},title);
        }
        if(key==='ideas'||key==='library'){
          const search=await box('.library-search');
          const space=key==='library'?await p.locator('.library-filters').evaluate(el=>el.clientWidth-el.lastElementChild.offsetWidth-parseFloat(getComputedStyle(el).gap)):w;
          assert.equal(search.x,x);
          assert.ok(Math.abs(search.width-Math.min(space,520))<=1,title);
        }
        await check(p,'P18-'+state+'-'+key,width);
      }
    }
  });
}

for(const width of [1680,390,320]){
  test('P20 语音速记、确认和单段重试 '+width,async t=>{
    const p=await page(t,width);
    let count=0;
    const pending=Promise.withResolvers();
    await p.route('**/api/dictation/*/*',async r=>{
      count++;
      if(count===1)await pending.promise;
      if(count===2)return r.fulfill({status:503,json:{error:'本机未配置转写'}});
      return r.fulfill({json:{text:count===3?'':'雨停了。'}});
    });
    const box=p.locator('.home-capture'),field=box.locator('textarea');
    const record=async root=>{
      await btn(root,'语音输入').click();
      await btn(root,'停止录音').waitFor();
      // Chromium's fake microphone emits intermittent tones. Wait for actual input.
      await p.waitForFunction(()=>[...document.querySelectorAll('.voice-meter i')].some(i=>i.offsetHeight>4));
      await btn(root,'停止录音').click();
      await root.locator('audio').waitFor();
    };
    await field.fill('原稿');
    await record(box);
    await box.getByText('转写中…').waitFor();
    assert.ok(await btn(box,'保存').isDisabled());
    await field.fill('原稿加手写');
    await check(p,'P20-pending',width);
    pending.resolve();
    await box.getByText('转写中…').waitFor({state:'detached'});
    assert.equal(await field.inputValue(),'原稿加手写');
    assert.ok(await btn(box,'保存').isDisabled());
    await check(p,'P20-candidate',width);
    await p.reload();
    await btn(box,'插入文字').click();
    assert.equal(await field.inputValue(),'原稿加手写\n雨停了。');
    assert.equal(count,1);
    await box.locator('audio[src]').evaluate(a=>a.play());
    await check(p,'P20-ready',width);
    await p.reload();
    await box.locator('audio').waitFor();
    assert.equal(await field.inputValue(),'原稿加手写\n雨停了。');
    assert.equal(await btn(box,'转文字').count(),0);
    await btn(box,'移除录音').click();
    assert.equal(await field.inputValue(),'原稿加手写\n雨停了。');
    const edited='修订后 '+width;
    await field.fill(edited);
    await btn(box,'保存').click();
    await p.getByText(edited,{exact:true}).first().waitFor();
    const saved=(await api('t/ideas')).find(i=>i.text===edited);
    assert.equal(saved.audio,null);
    await p.goto(root+'/#/projects/train/board');
    const project=p.locator('.project-content .capture-box');
    await project.locator('textarea').fill('专属');
    await record(project);
    await btn(project,'重试第 1 段').waitFor();
    assert.equal(await project.locator('textarea').inputValue(),'专属');
    await check(p,'P20-retry',width);
    await btn(project,'重试第 1 段').click();
    await btn(project,'重试第 1 段').waitFor();
    assert.equal(await project.locator('textarea').inputValue(),'专属');
    await btn(project,'重试第 1 段').click();
    await btn(project,'插入文字').click();
    assert.equal(await project.locator('textarea').inputValue(),'专属\n雨停了。');
    assert.equal(count,4);
    await btn(project,'保存').click();
    await project.locator('audio').waitFor({state:'detached'});
    assert.ok((await api('t/ideas')).some(i=>i.text==='专属\n雨停了。'&&i.audio&&i.scope_project_id==='train'));
    await p.goto(root+'/#/');
    await field.waitFor();
    assert.equal(await field.inputValue(),'');
  });
}
test('P19 麦克风权限被拒、错误文件',async t=>{
  const p=await page(t,390,'/projects');
  await p.evaluate(()=>{navigator.mediaDevices.getUserMedia=async()=>{throw new DOMException('denied','NotAllowedError')}});
  await p.locator('.mobile-note').click();
  const panel=p.locator('dialog .capture-box');
  await panel.locator('textarea').fill('保留输入');
  await btn(panel,'语音输入').click();
  await p.getByText('请允许使用麦克风').waitFor();
  assert.ok(await btn(panel,'保存').isEnabled());
  assert.equal(await panel.locator('textarea').inputValue(),'保留输入');
  await api('files/missing/transcribe',{},404);
  const f=await (await fetch(root+'/api/files?name=test.png',{method:'POST',headers:{'content-type':'image/png'},body:'test'})).json();
  await api('files/'+f.id+'/transcribe',{},415);
});

test('P20 长按松手、乱序返回、单段重试与舍弃', async t=>{
  const p=await page(t,390);
  const box=p.locator('.home-capture'), field=box.locator('textarea');
  const first=Promise.withResolvers(), seen=[];
  await p.route('**/api/dictation/*/*',async r=>{
    const i=Number(r.request().url().split('/').pop());
    seen.push(i);
    if(i===0 && seen.length===1){ await first.promise; return r.fulfill({status:503,json:{error:'中断'}}); }
    return r.fulfill({json:{text:i?'后半句':'前半句'}});
  });
  await field.fill('原稿');
  const rect=await btn(box,'语音输入').boundingBox();
  await p.mouse.move(rect.x+15,rect.y+18);
  await p.mouse.down();
  await btn(box,'停止录音').waitFor();
  await box.getByText('转写中…').waitFor({timeout:8000});
  await check(p,'P20-hold',390);
  await p.waitForTimeout(600);
  await p.mouse.up();
  await box.getByText('后半句').waitFor();
  assert.ok(await btn(box,'保存').isDisabled());
  first.resolve();
  await btn(box,'重试第 1 段').click();
  await box.getByText('前半句').waitFor();
  assert.equal(await box.locator('.voice-candidate > div').first().textContent(),'前半句后半句');
  assert.deepEqual(seen,[0,1,0]);
  await btn(box,'舍弃候选').click();
  assert.equal(await field.inputValue(),'原稿');
  await box.locator('audio[src]').evaluate(a=>a.play());
  await btn(box,'移除录音').click();
  // 移除期间麦克风已挂载，等本地录音清理完成再刷新。
  await box.locator('.voice-mic:enabled').waitFor();
  await p.reload();
  await btn(box,'语音输入').waitFor();
  assert.equal(await box.locator('audio,.voice-candidate').count(),0);
  assert.equal(await field.inputValue(),'原稿');
});

test('P20 未授权前松手不偷录，静音不派单', async t=>{
  const p=await page(t,320);
  const box=p.locator('.home-capture');
  await p.evaluate(()=>{
    const real=navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia=async opts=>{
      await new Promise(resolve=>setTimeout(resolve,450));
      window.testStream=await real(opts);
      window.testStream.getAudioTracks()[0].enabled=false;
      return window.testStream;
    };
  });
  let calls=0;
  p.on('request',r=>{if(r.url().includes('/api/dictation/')&&r.method()==='POST')calls++});
  await btn(box,'语音输入').hover();await p.mouse.down();await p.waitForTimeout(450);await p.mouse.up();
  await p.waitForFunction(()=>window.testStream?.getAudioTracks()[0].readyState==='ended');
  assert.equal(await box.locator('audio').count(),0);
  await btn(box,'语音输入').tap();
  await btn(box,'停止录音').waitFor();
  await p.waitForTimeout(550);
  await btn(box,'停止录音').tap();
  await box.getByText('静音').waitFor();
  assert.equal(calls,0);
  await btn(box,'移除录音').click();
  await btn(box,'语音输入').waitFor();
});

test('P20 刷新只恢复未完成段，确认后移除不删原文',async t=>{
  const p=await page(t,1680);
  const box=p.locator('.home-capture');
  const release=Promise.withResolvers(),seen=[];
  await p.route('**/api/dictation/*/*',async r=>{
    seen.push(r.request().url());
    if(seen.length===1)await release.promise;
    await r.fulfill({json:{text:'清晨'}}).catch(()=>{});
  });
  await btn(box,'语音输入').click();
  await btn(box,'停止录音').waitFor();
  await p.waitForTimeout(600);
  await btn(box,'停止录音').click();
  await box.getByText('转写中…').waitFor();
  await box.locator('audio[src]').waitFor();
  await p.reload();
  release.resolve();
  await btn(box,'插入文字').click();
  assert.equal(seen.length,2);
  assert.equal(seen[0],seen[1]);
  await btn(box,'移除录音').click();
  await btn(box,'语音输入').waitFor();
  assert.equal(await box.locator('textarea').inputValue(),'清晨');
  assert.equal(await p.evaluate(()=>new Promise(resolve=>{
    const open=indexedDB.open('musepot-dictation');
    open.onsuccess=()=>{
      const count=open.result.transaction('audio').objectStore('audio').count();
      count.onsuccess=()=>{open.result.close();resolve(count.result)};
    };
  })),0);
});

test('P20 无分段能力时整段录制也须确认',async t=>{
  const p=await page(t,390);
  await p.evaluate(()=>{window.AudioContext=undefined});
  await p.route('**/api/files/*/transcribe',r=>r.fulfill({json:{text:'整段结果'}}));
  const box=p.locator('.home-capture');
  await btn(box,'语音输入').click();
  await btn(box,'停止录音').waitFor();
  await p.waitForTimeout(500);
  await btn(box,'停止录音').click();
  await btn(box,'插入文字').waitFor();
  assert.equal(await box.locator('textarea').inputValue(),'');
  await btn(box,'插入文字').click();
  assert.equal(await box.locator('textarea').inputValue(),'整段结果');
});

test('P21 早期名称的本机设置、草稿和录音在启动时迁移',async t=>{
  const p=await page(t,390);
  await p.evaluate(()=>new Promise((ok,fail)=>{
    localStorage.setItem('potshot-skin','"darkroom"');
    localStorage.setItem('onset:position:train','{"tab":"story"}');
    localStorage.setItem('onset-v2:remix:take1','"改写稿"');
    const open=indexedDB.open('onset-dictation',1);
    open.onupgradeneeded=()=>open.result.createObjectStore('audio');
    open.onsuccess=()=>{
      const tx=open.result.transaction('audio','readwrite');
      tx.objectStore('audio').put(['段落'],'draft1');
      tx.oncomplete=()=>{open.result.close();ok()};tx.onabort=()=>fail(tx.error);
    };
  }));
  await p.reload();
  await p.waitForFunction(async()=>!(await indexedDB.databases()).some(d=>d.name==='onset-dictation'));
  assert.deepEqual(await p.evaluate(()=>Object.keys(localStorage).filter(k=>/^(onset|potshot)/.test(k))),[]);
  assert.equal(await p.evaluate(()=>localStorage.getItem('musepot-skin')),'"darkroom"');
  assert.equal(await p.evaluate(()=>localStorage.getItem('musepot:position:train')),'{"tab":"story"}');
  assert.equal(await p.evaluate(()=>localStorage.getItem('musepot:studio:remix:take1')),'"改写稿"');
  assert.equal(await p.evaluate(()=>document.documentElement.dataset.musepot),'darkroom');
  assert.deepEqual(await p.evaluate(()=>new Promise(ok=>{
    const open=indexedDB.open('musepot-dictation');
    open.onsuccess=()=>{const r=open.result.transaction('audio').objectStore('audio').get('draft1');r.onsuccess=()=>{open.result.close();ok(r.result)}};
  })),['段落']);
});
