import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {chromium,webkit} from 'playwright';

process.env.API_PORT='0';
const dir=process.env.DATA_DIR=mkdtempSync(join(tmpdir(),'musepot-writing-'));
const {seedReference}=await import('./fixture.mjs');
const {server}=await import('../server/index.ts');
if(!server.listening)await once(server,'listening');
const root='http://127.0.0.1:'+server.address().port;
const {idea}=await seedReference(root);
const {get,list}=await import('../server/db.ts');
const desktop=await chromium.launch(), phone=await webkit.launch();
after(async()=>{await desktop.close();await phone.close();server.close();rmSync(dir,{recursive:true,force:true});});

for(const [width,en] of [[1280,false],[375,true],[1440,true],[320,false]]){
  const mobile=width<768, locale=en?'en-US':'zh-CN';
  const page=async(t,path='')=>{
    const p=await (mobile?phone:desktop).newPage({viewport:{width,height:900},isMobile:mobile,hasTouch:mobile,locale});
    t.after(()=>p.close());
    p.setDefaultTimeout(4500);
    await p.goto(root+'/#/'+path);
    return p;
  };
  const capture=async(p,name)=>{
    if(process.env.WRITING_CAPTURE)await p.screenshot({path:'../dist/'+name+'-'+width+'.png',animations:'disabled'});
  };
  const assist=scope=>scope.getByRole('button',{name:en?'AI assistant':'AI 助手',exact:true});
  test('UX01 empty prompt stays visible '+width,async t=>{
    const p=await page(t);
    await p.locator('.resume-banner').waitFor();
    if(mobile)await p.setViewportSize({width,height:520});
    await assist(p.locator('.home-capture')).click();
    const field=p.locator('.sheet textarea').last();
    const actions=p.locator('.writing-groups + div button');
    await actions.nth(15).waitFor();
    await capture(p,'empty');
    const visible=async()=>assert.ok(await field.evaluate(el=>{
      const box=el.getBoundingClientRect(), sheet=el.closest('.sheet').getBoundingClientRect();
      return box.height>=72 && box.top>=sheet.top && box.bottom<=sheet.bottom && box.bottom<=innerHeight;
    }),'writing field must show at least two full lines');
    await visible();
    assert.ok(await actions.first().isDisabled());
    await field.fill('Working draft');
    await visible();
    assert.ok(await actions.first().isEnabled());
    if(mobile){
      await field.evaluate(el=>{
        el.focus();
        Object.defineProperty(visualViewport,'height',{configurable:true,value:320});
        visualViewport.dispatchEvent(new Event('resize'));
      });
      await p.locator('html.keyboard').waitFor();
      await visible();
      assert.ok(await field.evaluate(el=>el.getBoundingClientRect().bottom<=visualViewport.height+1));
      await field.evaluate(el=>{
        delete visualViewport.height;
        visualViewport.dispatchEvent(new Event('resize'));
      });
      await p.locator('html.keyboard').waitFor({state:'hidden'});
    }
    await p.locator('.writing-groups button').nth(2).click();
    assert.equal(await field.inputValue(),'Working draft');
    assert.ok(await field.evaluate(el=>el.closest('.sheet').scrollWidth<=el.closest('.sheet').clientWidth+1));
  });
  test('UX02 pin and unpin '+width,async t=>{
    const p=await page(t,'ideas?sel='+idea.id);
    const pin=p.locator('.detail-pane .idea-pin');
    await pin.click();
    await p.mouse.move(0,0);
    await p.locator('.detail-pane .idea-pin[aria-pressed=true]').waitFor();
    assert.equal(get('ideas',idea.id).pinned,true);
    assert.notEqual(await pin.evaluate(el=>getComputedStyle(el).backgroundColor),'rgba(0, 0, 0, 0)');
    await capture(p,'pinned');
    if(!mobile){
      await p.locator('.page-actions .seg button').last().click();
      await p.locator('.card .pin-mark').waitFor();
      await p.locator('.page-actions .seg button').first().click();
    }
    await p.reload();
    await p.locator('.detail-pane .idea-pin[aria-pressed=true]').waitFor();
    assert.equal(await p.locator('.list-item .pin-mark').count(),1);
    await pin.click();
    await p.locator('.detail-pane .idea-pin[aria-pressed=false]').waitFor();
    assert.equal(get('ideas',idea.id).pinned,false);
  });
  for(const entry of ['agent','home','quick'])test((entry==='agent'?'UX03':'UX04')+' / UX01 '+entry+' '+width,async t=>{
    const p=await page(t,entry==='quick'?'projects':'');
    if(entry==='agent')await p.locator(mobile?'.muse-fab':'.muse-entry').click();
    if(entry==='home')await p.locator('.resume-banner').waitFor();
    if(entry==='quick'){
      if(mobile)await p.locator('.mobile-note').click();
      else {await p.locator('.page').waitFor();await p.keyboard.press('n');}
    }
    const scope=p.locator(entry==='agent'?'.muse-box':entry==='quick'?'.sheet .capture-box':'.home-capture');
    const field=scope.locator('textarea');
    const original=en?'The train    left.':'末班车开走了。。';
    await field.fill(original);
    if(entry!=='agent')await p.waitForFunction(text=>JSON.parse(localStorage.getItem('capture-draft')||'null')?.text===text,original);
    const before=[list('ideas').length,list('messages').length];
    if(entry==='quick')await capture(p,'capture');
    await assist(scope).click();
    const groups=p.locator('.writing-groups');
    assert.equal(await groups.locator('[aria-pressed=true]').innerText(),en?'All':'全部');
    const actions=p.locator('.writing-groups + div button');
    await actions.nth(15).waitFor();
    assert.equal(await actions.count(),16);
    assert.ok(await p.locator('.sheet .writing-prompt textarea').isVisible());
    if(entry==='agent')await capture(p,'writing');
    await p.keyboard.press('Escape');
    await groups.waitFor({state:'hidden'});
    assert.equal(await field.inputValue(),original);
    await assist(scope).click();
    await actions.filter({hasText:en?'Polish text':'润色正文'}).click();
    await p.locator('.cand .primary').first().click();
    await groups.waitFor({state:'hidden'});
    assert.equal(await field.inputValue(),en?'The train left.':'末班车开走了。');
    assert.deepEqual([list('ideas').length,list('messages').length],before);
    assert.ok(await scope.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  });
  test('UX05 home with Agent '+width,async t=>{
    const p=await page(t);
    await p.locator('.home-capture textarea').fill(en?'Last train':'末班车');
    const check=async()=>p.waitForFunction(()=>{
      const el=document.querySelector('.home-deck');
      const r=el.getBoundingClientRect();
      return el.scrollWidth<=el.clientWidth+1 && [...el.querySelectorAll(':scope > *, .capture-tools button')].every(b=>b.getBoundingClientRect().right<=r.right+1);
    });
    await check();
    await p.locator(mobile?'.muse-fab':'.muse-entry').click();
    await p.locator('.muse-box').waitFor();
    await check();
    await capture(p,'desk');
    if(!mobile)for(const w of [768,900,1024,1130,1560]){await p.setViewportSize({width:w,height:900});await check();}
  });
}
