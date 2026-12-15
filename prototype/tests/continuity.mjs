import { once } from 'node:events';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
process.env.API_PORT='0';
process.env.DATA_DIR=mkdtempSync(join(tmpdir(),'musepot-continuity-'));
await import('./fixture.mjs');
const {server}=await import('../server/index.ts');
if(!server.listening)await once(server,'listening');
const host='http://127.0.0.1:'+server.address().port;
const rows=async name=>(await fetch(host+'/api/t/'+name)).json();
const post=async(path,body)=>fetch(host+'/api/'+path,{method:'POST',body:JSON.stringify(body)});
try {
  for(const [engine,width,height,key] of [[chromium,1366,880,'shot3'],[webkit,390,844,'shot2']]) {
    const browser=await engine.launch();
    const page=await browser.newPage({viewport:{width,height},isMobile:width<600,hasTouch:width<600,locale:'zh-CN'});
    const capture=name=>page.screenshot({path:'checks/'+width+'-'+name+'.png'});
    const button=(name,root=page)=>root.getByRole('button',{name,exact:true});
    const dialog=page.locator('dialog.v-dialog');
    const card=page.locator('[data-row='+key+']');
    const shot=key==='shot3'?'镜 04':'镜 03';
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(5000);
    try {
      await page.goto(host+'/#/projects/train/script?mode=shots&scene=platform');
      await button(shot,card).click();
      assert.equal(await button('定位分镜组',card).count(),0);
      await button('生成视频',card).click();
      await button('确认生成',dialog).click();
      await dialog.waitFor({state:'hidden'});
      await button('生成视频',card).waitFor({timeout:15000});
      await button('定位分镜组',card).click();
      await page.locator('.node-composer').waitFor();
      await button('从分镜导入提示词').click();
      await dialog.locator('.v-import').filter({hasText:shot}).click();
      await dialog.getByText('内容一致').waitFor();
      await button('完成',dialog).click();
      const duration=page.getByLabel('目标时长（秒）',{exact:true});
      await duration.fill('7');
      await button('从分镜导入提示词').click();
      await dialog.locator('.v-import').filter({hasText:shot}).click();
      await button('应用更改').waitFor();
      await capture('difference');
      await page.keyboard.press('Escape');
      assert.equal(await duration.inputValue(),'7');
      for(const name of ['镜 01',key==='shot3'?'镜 03':'镜 02']){
        await button('设置 '+name).click();
        await capture('inputs-'+name.slice(-2));
        await button('展开为输入卡').click();
        await page.locator('.node.sel').first().waitFor();
        await page.getByText('已选 · 2').waitFor();
        const node=page.locator('.node.sel').filter({has:button('返回分镜 '+shot)});
        await node.locator('.nh').click();
        await page.locator('.node-composer').waitFor();
      }
      const node=(await rows('canvas_nodes')).find(n=>n.origin_key==='shot:'+key);
      const inputs=async()=>(await rows('canvas_edges')).filter(e=>e.to_id===node.id).sort((a,b)=>a.ord-b.ord).map(e=>e.id);
      const before=await inputs();
      assert.equal(before.length,2);
      await page.locator('.rail-item[title^="镜 01"]').press('ArrowRight');
      await page.waitForFunction(()=>!document.querySelector('.rail-item').title.startsWith('镜 01'));
      assert.deepEqual(await inputs(),[...before].reverse());
      assert.equal((await post('canvas/'+node.id+'/inputs',{before,after:before})).status,409);
      assert.deepEqual(await inputs(),[...before].reverse());
      await page.locator('.run-generation').click();
      await dialog.waitFor();
      assert.equal(await dialog.locator('.v-ref').count(),4);
      await dialog.locator('.v-ref').filter({hasText:'黑色齐耳短发'}).waitFor();
      await button('关闭',dialog).click();
      await button('关闭',page.locator('.inspector')).click();
      await button('添加节点').click();await button('快速生成').click();
      await page.getByLabel('生成类型').selectOption('t2v');
      await page.getByLabel('快速提示词').fill('保留这份草稿'+width);
      await duration.fill('0');
      await button('生成',page.locator('.quick-gen')).click();
      assert.equal(await dialog.count(),0);
      await duration.fill('4');
      const count=(await rows('canvas_nodes')).length;
      await button('生成',page.locator('.quick-gen')).click();
      await button('关闭',dialog).click();
      assert.equal((await rows('canvas_nodes')).length,count);
      await page.keyboard.press('Control+s');
      await page.getByText('已存本机',{exact:true}).waitFor();
      await page.reload();
      if(!await page.locator('.quick-gen').count()){await button('添加节点').click();await button('快速生成').click();}
      assert.equal(await page.getByLabel('快速提示词').inputValue(),'保留这份草稿'+width);
      assert.equal(await duration.inputValue(),'4');
      await button('返回分镜').click();
      await card.locator('textarea').first().waitFor();
      await button('工作台').first().click();
      const recent=page.locator('.recent-projects button').first();
      await recent.getByText(new RegExp(shot)).waitFor();
      await recent.click();
      await card.locator('textarea').first().waitFor();
      await capture('resumed');
      if(width===390) {
        await page.getByRole('tab',{name:'画布',exact:true}).click();
        await button('新画布').click();
        await page.getByPlaceholder('未命名画布').fill('调色测试');
        assert.equal(await page.locator('.sheet select').count(),0);
        await page.keyboard.press('Shift+Tab');
        assert(await page.locator('dialog.sheet-root').evaluate(el=>el.contains(document.activeElement)));
        await button('创建').click();
        await button('添加节点').click();await button('快速生成').click();
        await page.getByLabel('快速提示词').waitFor();
        assert.equal(await page.getByLabel('快速提示词').inputValue(),'');
        await page.goto(host+'/#/projects/train/script?mode=shots&scene=platform');
        await button('定位分镜组',card).click();
        await page.locator('.node.sel').waitFor();
        const newBoard=(await rows('canvases')).find(b=>b.title==='调色测试');
        assert.equal((await rows('canvas_nodes')).filter(n=>n.canvas_id===newBoard.id).length,0);
        assert.equal((await rows('canvas_nodes')).find(n=>n.id===node.id).data.params.duration,7);
        console.log('PASS multiple canvases, modal focus');
      }
      assert.deepEqual(errors,[]);
      console.log('PASS inputs, draft, resume',width);
    } catch(e) {
      await capture('debug');
      console.error(errors,(await page.locator('body').innerText()).slice(-400));
      throw e;
    } finally {await browser.close();}
  }
} finally {server.close();}
