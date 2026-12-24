import {test,after} from 'node:test';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
process.env.API_PORT='0';
const data=mkdtempSync(join(tmpdir(),'mp-manual-'));
process.env.DATA_DIR=data;
await import('./fixture.mjs');
const {get,list,update}=await import('../server/db.ts');
const {server}=await import('../server/index.ts');
if(!server.listening)await once(server,'listening');
const root='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch();
after(async()=>{await browser.close();server.close();rmSync(data,{recursive:true,force:true});});
const clip=join(process.env.DATA_DIR,'clip.webm');
const extension=join(process.env.DATA_DIR,'extension.webm');
for(const [path,color] of [[clip,'blue'],[extension,'green']])execFileSync('ffmpeg',['-loglevel','error','-f','lavfi','-i','color='+color+':s=320x180:d=4','-c:v','libvpx',path]);
for(const width of [1280,390])test('MP-093 handoff and independent candidate '+width,async t=>{
  const id=width===1280?'shot0':'shot1',video=width===1280;
  const before=get('shots',id).chosen;
  update('shots',id,{studio:{video,target:'10',materials:list('takes').slice(0,2).map((v,i)=>({file:v.file,name:i+'.jpg'}))}});
  const page=await browser.newPage({viewport:{width,height:820},locale:'zh-CN'});
  t.after(()=>page.close());page.setDefaultTimeout(5000);
  let dispatch=0;
  await page.route('**/api/status',route=>route.fulfill({json:{generation:'disconnected',features:{}}}));
  await page.route('**/api/takes/render',route=>{dispatch++;return route.abort();});
  await page.addInitScript(()=>Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copied=text;}}}));
  await page.goto(root+'/#/projects/train/script?mode=shots&scene=platform');
  const card=page.locator('article[data-row="'+id+'"]');
  const open=()=>card.getByRole('button',{name:'手动交接',exact:true}).click();
  await open();
  const dialog=page.getByRole('dialog');
  await dialog.getByLabel('参考图 1 用途').fill('人物');
  await dialog.getByLabel('参考图 2 用途').fill('场景');
  await dialog.getByRole('button',{name:'复制交接内容',exact:true}).click();
  const copied=await page.evaluate(()=>window.copied);
  await dialog.getByText('已复制交接内容').waitFor();
  assert.match(copied,/参考图 1 · 人物\n参考图 2 · 场景/);
  assert(!copied.includes(get('takes',before).file));
  assert(await dialog.locator('section').evaluate(x=>x.scrollWidth<=x.clientWidth+1));
  if(process.env.MANUAL_PROOF)await page.screenshot({path:join(process.env.MANUAL_PROOF,'manual-'+width+'.png')});
  const input=dialog.getByLabel('选择导回文件');
  await input.setInputFiles(video?'tests/media/0.jpg':clip);
  await dialog.getByRole('alert').waitFor();
  await input.setInputFiles(video?clip:'tests/media/2.jpg');
  await dialog.getByText('保存为候选').click();
  await dialog.waitFor({state:'hidden'});
  await page.reload();await open();
  const take=list('takes',{shot_id:id}).at(-1);
  assert.equal(take.stage,'手动导回');
  assert.equal(take.spec.video,video);
  assert.equal(get('shots',id).chosen,before);
  assert.equal(take.spec.refs[1].use,'场景');
  if(video){
    await dialog.getByLabel('交接类型').selectOption('extend');
    await dialog.getByText('保存前片').waitFor();
    assert.match(await dialog.getByLabel('交接内容',{exact:true}).inputValue(),/新增 10 秒/);
    await input.setInputFiles(extension);
    await dialog.getByText('保存为候选').click();
    await dialog.waitFor({state:'hidden'});
    assert.equal(list('takes',{shot_id:id}).at(-1).spec.previous.take,take.id);
    assert.equal(get('shots',id).chosen,before);
    await card.locator('.v-latest').click();
    await dialog.getByText('仅含新增片段，原片保留。').waitFor();
    assert.equal(await dialog.getByText('接缝预览').count(),0);
    await dialog.getByText('手动续写',{exact:true}).click();
    await dialog.getByText('保存前片').waitFor();
  }
  assert.equal(dispatch,0);
});

test('MP-093 keeps direct controls and can cancel a handoff without writing a take',async t=>{
  const page=await browser.newPage({viewport:{width:1280,height:820},locale:'zh-CN'});
  t.after(()=>page.close());page.setDefaultTimeout(5000);
  update('shots','shot0',{studio:{video:true,target:'10'}});
  const count=list('takes').length;
  await page.route('**/api/status',route=>route.fulfill({json:{generation:'connected',features:{continuation:true}}}));
  await page.addInitScript(()=>{
    Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{throw Error('denied');}}});
    document.addEventListener('copy',e=>{
      e.preventDefault();
      window.selectionCopied=window.getSelection().toString();
    });
  });
  await page.goto(root+'/#/projects/train/script?mode=shots&scene=platform');
  const card=page.locator('article[data-row="shot0"]');
  await card.getByRole('button',{name:'生成视频',exact:true}).waitFor();
  await card.getByRole('button',{name:/更多$/}).click();
  await page.getByText('手动交接',{exact:true}).click();
  const dialog=page.getByRole('dialog');
  await dialog.getByRole('button',{name:'复制交接内容',exact:true}).click();
  await dialog.getByText('已复制交接内容').waitFor();
  assert.equal(await page.evaluate(()=>window.selectionCopied),await dialog.getByLabel('交接内容',{exact:true}).inputValue());
  await dialog.getByLabel('本次提示词').fill('镜头沿轨道推进');
  await dialog.getByText('已复制交接内容').waitFor({state:'hidden'});
  await page.evaluate(()=>{
    Object.defineProperty(navigator,'clipboard',{value:undefined});
    Object.defineProperty(document,'execCommand',{value:()=>false});
  });
  await dialog.getByRole('button',{name:'复制交接内容',exact:true}).click();
  await dialog.getByText(/已选中交接内容/).waitFor();
  assert.equal(await dialog.getByText('已复制交接内容').count(),0);
  assert(await dialog.getByLabel('交接内容',{exact:true}).evaluate(el=>el.selectionEnd===el.value.length&&el.selectionStart===0));
  await dialog.getByText('取消',{exact:true}).click();
  await dialog.waitFor({state:'hidden'});
  assert.equal(list('takes').length,count);
});

test('short editing beats suggest four seconds while explicit targets remain editable',async t=>{
  const page=await browser.newPage({locale:'zh-CN'});
  t.after(()=>page.close());page.setDefaultTimeout(5000);
  await page.route('**/api/status',route=>route.fulfill({json:{generation:'disconnected',features:{}}}));
  for(const explicit of [false,true]){
    update('shots','shot0',{duration:3,studio:explicit?{video:true,target:'3'}:{video:true}});
    await page.goto(root+'/#/projects/train/script?mode=shots&scene=platform');
    await page.locator('article[data-row="shot0"]').getByRole('button',{name:'手动交接',exact:true}).click();
    const dialog=page.getByRole('dialog');
    assert.equal(await dialog.locator('.video-duration input').inputValue(),explicit?'3':'4');
    if(explicit)await dialog.getByText('请填写 4–30 的整数秒').waitFor();
    await dialog.getByText('取消',{exact:true}).click();
    assert.equal(get('shots','shot0').duration,3);
    await page.goto('about:blank');
  }
});

test('shot list failure blocks creation until an explicit read succeeds',async t=>{
  const page=await browser.newPage({locale:'zh-CN'});
  t.after(()=>page.close());page.setDefaultTimeout(5000);
  let online=false,writes=0;
  await page.route('**/api/t/shots**',route=>{
    const req=route.request(),url=new URL(req.url());
    if(req.method()==='POST'&&url.pathname==='/api/t/shots')writes++;
    if(!online&&req.method()==='GET'&&url.searchParams.get('project_id')==='train')
      return route.fulfill({status:503,json:{error:'offline'}});
    return route.continue();
  });
  await page.goto(root+'/#/projects/train/script?mode=shots&scene=platform');
  const retry=page.getByRole('button',{name:'分镜读取失败，重试'});
  await retry.waitFor();
  const add=page.getByRole('button',{name:'加一镜',exact:true});
  assert(await add.isDisabled());
  assert.equal(writes,0);
  online=true;
  await retry.click();
  await retry.waitFor({state:'hidden'});
  await add.click();
  await page.locator('.v-shot.current .v-duration input').waitFor();
  assert.equal(writes,1);
});
