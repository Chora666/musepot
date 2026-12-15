// docs/simulation.md 的使用剧本 W1–W5，在参考样本上逐步执行并核对预期。改动剧本须同步两处。
import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {chromium} from 'playwright';
process.env.API_PORT='0';
process.env.DATA_DIR=mkdtempSync(join(tmpdir(),'musepot-walkthrough-'));
const {seedReference}=await import('./fixture.mjs');
const {server}=await import('../server/index.ts');
if(!server.listening)await once(server,'listening');
const root='http://127.0.0.1:'+server.address().port;
const {canvas,b}=await seedReference(root);
const browser=await chromium.launch();
after(async()=>{await browser.close();server.close();});
const api=async path=>(await fetch(root+'/api/'+path)).json();
const btn=(scope,name)=>scope.getByRole('button',{name,exact:true});
async function page(t,width,path='/'){
  const p=await browser.newPage({viewport:{width,height:width<768?844:900},hasTouch:width<768,isMobile:width<768,locale:'zh-CN'});
  t.after(()=>p.close());p.setDefaultTimeout(8000);
  await p.goto(root+'/#'+path);await p.waitForLoadState('networkidle');
  return p;
}

test('参考样本与 docs/reference-data.json 一致',async()=>{
  const live=await api('export.json'),saved=JSON.parse(readFileSync('../docs/reference-data.json','utf8'));
  for(const [table,rows] of Object.entries(saved.tables))assert.equal(live.tables[table].length,rows.length,table);
  const text=d=>JSON.stringify([d.tables.projects.map(x=>[x.title,x.overview]),d.tables.shots.map(x=>[x.visual,x.duration,x.sound]),
    d.tables.ideas.map(x=>x.text),d.tables.canvas_nodes.map(x=>[x.title,x.type,x.data])]);
  assert.equal(text(live),text(saved));
  assert.equal(saved.files.length,6);
});

for(const width of [1440,390]){
  test('W1 接续写作 '+width,async t=>{
    const p=await page(t,width);
    await btn(p.locator('.recent-projects'),'晚班列车').or(p.locator('.recent-projects button').filter({hasText:'晚班列车'})).first().click();
    await p.waitForURL(/projects\/train\//);
    await p.goto(root+'/#/projects/train/script?mode=shots&scene=platform');
    await p.locator('.v-shot').first().waitFor();
    assert.equal(await p.locator('.v-shot').count(),6);
    await p.getByText('6 镜 · 17 秒',{exact:true}).waitFor();
    await p.getByRole('tab',{name:'写作',exact:true}).click();
    await p.getByRole('tab',{name:'故事',exact:true}).click();
    await p.waitForURL(/projects\/train\/story/);
    await p.getByText('雨停了。',{exact:false}).first().waitFor();
    await p.goto(root+'/#/');
    await p.locator('.recent-projects button').filter({hasText:'晚班列车'}).first().click();
    await p.waitForURL(/projects\/train\/story/);
  });

  test('W2 速记灵感进项目 '+width,async t=>{
    const text='末班车的广播晚了一秒才响 '+width;
    const ideas=(await api('t/ideas')).length;
    const p=await page(t,width);
    await p.getByLabel('记下灵感').fill(text);
    await btn(p.locator('.home-capture'),'保存').click();
    await btn(p,'撤销').waitFor();
    assert.equal((await api('t/ideas')).length,ideas+1);
    await p.goto(root+'/#/ideas');
    await p.getByText((ideas+1)+' 条',{exact:true}).waitFor();
    await p.getByText(text,{exact:true}).first().click();
    await btn(p,'加入').click();
    await p.locator('dialog').getByText('晚班列车').click();
    await p.getByText('已关联',{exact:true}).first().waitFor();
    await p.goto(root+'/#/projects/train/board');
    await p.getByText(text,{exact:true}).waitFor();
  });

  test('W3 画布里生成视频 '+width,async t=>{
    const versions=(await api('t/takes?node_id='+b.id)).length;
    const layout=async()=>JSON.stringify([(await api('t/canvas_nodes?canvas_id='+canvas.id)).map(n=>[n.id,n.x,n.y]),
      (await api('t/canvas_edges?canvas_id='+canvas.id)).map(e=>[e.from_id,e.to_id])]);
    const before=await layout();
    const p=await page(t,width,'/canvas/'+canvas.id+'?focus='+b.id);
    await btn(p,'参数').click();
    await p.locator('.run-generation').click();
    const dialog=p.locator('.v-dialog');
    await btn(dialog,'确认生成').click();
    await p.locator('[data-node="'+b.id+'"] .generation-video').waitFor({timeout:20000});
    assert.equal((await api('t/takes?node_id='+b.id)).length,versions+1);
    assert.equal(await layout(),before);
    await btn(p.locator('[data-node="'+b.id+'"]'),'查看结果').click();
    await dialog.locator('video').waitFor();
  });

  test('W4 分镜生成并定位分镜组 '+width,async t=>{
    const versions=(await api('t/takes?shot_id=shot1')).length;
    const p=await page(t,width,'/projects/train/script?mode=shots&scene=platform');
    const card=p.locator('[data-row=shot1]'),dialog=p.locator('dialog.v-dialog');
    await btn(card,'生成视频').click();
    await btn(dialog,'确认生成').click();
    await dialog.waitFor({state:'hidden'});
    await btn(card,'定位分镜组').waitFor();
    await btn(card,'生成视频').waitFor({timeout:20000});
    assert.equal((await api('t/takes?shot_id=shot1')).length,versions+1);
    await btn(card,'定位分镜组').click();
    await btn(p.locator('.node.sel'),'播放视频').first().waitFor();
    await btn(p,'返回分镜').click();
    await card.waitFor();
  });

  test('W5 智能长视频确认 '+width,async t=>{
    const takes=(await api('t/takes')).length;
    const p=await page(t,width,'/projects/train/script?mode=shots&scene=platform');
    const card=p.locator('[data-row=shot2]'),dialog=p.locator('dialog.v-dialog');
    const toggle=p.getByRole('switch',{name:'智能长视频'});
    await btn(card,'镜 03').click();
    await btn(card,'镜 03 本次目标时长').click();
    await dialog.getByLabel('本次目标时长').fill('25');
    assert.equal(await toggle.getAttribute('aria-checked'),'true');
    await btn(dialog,'完成').click();
    await btn(card,'生成视频').click();
    assert.ok(await btn(dialog,'确认生成').isDisabled());
    assert.equal(await dialog.locator('input[type=radio]:checked').count(),0);
    await dialog.getByRole('radio',{name:'一镜到底'}).check();
    assert.ok(await btn(dialog,'确认生成').isEnabled());
    await btn(dialog,'关闭').click();
    await dialog.waitFor({state:'hidden'});
    assert.equal((await api('t/takes')).length,takes);
  });
}
