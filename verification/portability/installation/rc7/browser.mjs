import {writeFileSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';

export async function exercise({page,f,out,narrow,errors}){
  const button=(cn,en)=>page.getByRole('button',{name:narrow?en:cn,exact:true});
  const snap=async label=>{
    await page.screenshot({path:join(out,label+(narrow?'-375':'-1280')+'.png')});
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  };
  const receipt=async()=>{
    await button('查看私人安装回执','View private receipt').click();
    const text=page.locator('#owner .private textarea');
    await text.waitFor({state:'attached'});
    const value=JSON.parse(await text.inputValue());
    assert.equal(value.entryReady,false);
    assert.equal(value.state,'private');
    return value;
  };
  const enter=async()=>{
    await button('进入私人工作台','Open private workspace').click();
    await button('快速创作','Quick start').waitFor();
  };
  const back=async()=>{
    const origin=await page.evaluate(()=>performance.timeOrigin);
    if(narrow&&await page.locator('.canvas-wrap').isVisible()){
      await button('返回项目','Back to project').click();
      await button('工作台','Home').click();
    }
    await button('关于','About').click();
    await button('安装详情','Setup details').click();
    const state=await receipt();
    assert.equal(await page.evaluate(()=>performance.timeOrigin),origin);
    return state;
  };
  const row=()=>f.db.prepare('select * from mp_installation').get();
  const before=row();
  await button('安装私人工作台','Set up private workspace').click();
  const confirm=button('确认私人安装','Confirm private installation');
  await confirm.waitFor();
  assert(await confirm.isDisabled());
  await page.locator('#owner .trial input').check();
  await snap('private-confirm');
  assert.deepEqual(row(),before);
  await confirm.click();
  const initial=await receipt();
  assert.deepEqual([initial.seq,initial.projects,initial.canvases],[0,0,0]);
  assert.equal(row().state,'private');
  assert.equal(await button('查看私有试用','Review private trial').count(),0);
  await enter();
  await button('快速创作','Quick start').click();
  await page.locator('.canvas-wrap').waitFor();
  const clip=process.env.MP_MEDIA_TEST;
  const media=clip&&await import('../rc8/media.mjs');
  if(media)await media.importMedia(page,narrow,snap,clip);
  const saved=await back();
  assert.deepEqual([saved.projects,saved.canvases],[1,1]);
  await snap('private-saved');
  const context=page.context(),url=page.url();
  await page.close();
  page=await context.newPage();
  page.setDefaultTimeout(7500);
  page.on('pageerror',err=>errors.push(err.message));
  await page.goto(url);
  await button('快速创作','Quick start').waitFor();
  const reopened=await back();
  assert.equal(saved.digest,reopened.digest);
  assert.notEqual(saved.readId,reopened.readId);
  await enter();
  await snap('private-reopened');
  if(media)await media.verifyDownload(page,narrow,snap,clip);
  else assert.equal((await back()).digest,reopened.digest);
  assert.equal(row().ledger,before.ledger);
  assert.equal(row().delivery,null);
  writeFileSync(join(out,(narrow?'webkit':'chromium')+'-private.json'),JSON.stringify({
    'private-installed':initial,'private-saved':saved,'private-reopened':reopened
  }));
}
