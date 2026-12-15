import {fitCanvas} from './navigator.mjs';
import { once } from 'node:events';
import { mkdtempSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
process.env.API_PORT='0';
process.env.DATA_DIR=mkdtempSync(join(tmpdir(),'musepot-media-'));
const {legacyShot}=await import('./fixture.mjs');
const {server}=await import('../server/index.ts');
if(!server.listening)await once(server,'listening');
const host='http://127.0.0.1:'+server.address().port;
async function api(path,body) {
  const res=await fetch(host+'/api/'+path,body?{method:'POST',body:JSON.stringify(body)}:{});
  const obj=await res.json();
  assert(res.ok,JSON.stringify(obj.error));
  return obj;
}
mkdirSync('checks',{recursive:true});
try {
  const shot=await api('t/shots/shot0');
  const spec={...(await api('t/takes/'+shot.chosen)).spec,video:true,seconds:3};
  const task=await api('takes/render',{id:crypto.randomUUID(),shot:shot.id,spec});
  let take;
  for(let i=0;i<100;i++){
    take=await api('t/takes/'+task.id);
    if(take.status!=='running')break;
    await new Promise(resolve=>setTimeout(resolve,150));
  }
  assert.equal(take.status,'done');
  await api('takes/adopt',{shot:shot.id,take:take.id,previous:shot.chosen});
  const {canvas_id,node_ids:[source]}=legacyShot(shot.id);
  const url=host+'/#/canvas/'+canvas_id;
  const errors=[];
  for(const [engine,width,height] of [[chromium,1574,891],[webkit,390,844]]){
    const browser=await engine.launch();
    const page=await browser.newPage({viewport:{width,height},isMobile:width<600,hasTouch:width<600,locale:'zh-CN'});
    const capture=name=>page.screenshot({path:'checks/'+width+'-'+name+'.png'});
    const button=(name,root=page)=>root.getByRole('button',{name,exact:true});
    const card=id=>page.locator('[data-node="'+id+'"]');
    const mode=page.getByLabel('参考方式',{exact:true});
    const dialog=page.locator('.v-dialog');
    const inspector=page.locator('.inspector');
    const refs=inspector.locator('.rail-item:has-text("@")');
    const nodes=()=>api('t/canvas_nodes');
    page.setDefaultTimeout(6000);
    page.on('pageerror',e=>errors.push(e.message));
    try {
      await page.goto(url+'?focus='+source);
      await card(source).waitFor();
      await page.waitForLoadState('networkidle');
      async function drag(from,dx,dy,name){
        const box=await card(from).locator('.port-right').boundingBox();
        const x=box.x+box.width/2,y=box.y+box.height/2;
        await page.mouse.move(x,y);
        await page.mouse.down();
        await page.mouse.move(x+dx,y+dy,{steps:10});
        await page.mouse.up();
        const menu=page.locator('.drop-menu');
        await button(name,menu).click();
        await page.waitForLoadState('networkidle');
        return (await nodes()).at(-1).id;
      }
      let gen,video;
      if(width>600){
        gen=await drag(source,240,0,'视频');
        await mode.waitFor();
        assert.equal(await mode.inputValue(),'全能参考');
        assert.equal(await refs.innerText(),'@视频1');
        assert.equal(await refs.locator('img').getAttribute('src'),'/api/files/'+take.poster);
        await page.getByLabel('提示词',{exact:true}).fill('让镜头继续向前');
        await capture('linked-generation');
        await button('生成视频',inspector).click();
        await dialog.waitFor();
        assert.equal(await dialog.locator('.v-copy').innerText(),'@视频1\n让镜头继续向前');
        await capture('linked-review');
        await dialog.locator('.v-ref button').click();
        assert.equal(await dialog.locator('.v-copy').innerText(),'让镜头继续向前');
        await dialog.getByText('文生视频',{exact:true}).waitFor();
        await button('关闭',dialog).click();
        const preview=await api('gen/preview/'+gen);
        assert.equal(preview.mode,'omni_ref');
        assert.equal(preview.references[0].ref.file,take.file);
        assert.equal(preview.references[0].type,'video');
        assert.equal(preview.references[0].text,null);
        assert.equal(preview.params.duration,3);
        await refs.hover();
        if(await inspector.locator('.rail-remove').isVisible())await inspector.locator('.rail-remove').click();
        else{
          await inspector.locator('.rail-item').click();
          await page.locator('.menu').getByText('移除',{exact:true}).click();
        }
        await refs.waitFor({state:'detached'});
        assert.equal(await mode.inputValue(),'全能参考');
        assert.equal(await refs.count(),0);
        await button('添加节点参考',inspector).click();
        await dialog.locator('.v-import').filter({hasText:'镜 01'}).click();
        await refs.waitFor();
        assert.equal(await mode.inputValue(),'全能参考');
        assert.equal(await page.getByLabel('提示词',{exact:true}).inputValue(),'让镜头继续向前');
        await button('关闭',inspector).click();
        await fitCanvas(page);
        video=await drag(source,-150,272,'视频');
        await card(video).locator('.clip-view').waitFor();
        await fitCanvas(page);
        await capture('linked-player');
        await button('播放视频',card(video)).click();
        await card(video).locator('video').evaluate(v=>v.play());
        assert.equal(await card(video).locator('video').evaluate(v=>v.duration),3);
        await page.reload();
        await card(video).locator('.clip-view').waitFor();
        assert.equal((await api('t/takes')).length,7);
        const still=(await api('t/takes')).find(t=>t.shot_id==='shot1');
        const img=await api('t/canvas_nodes',{type:'image',canvas_id,title:'车票',x:-320,y:0,w:250,h:200,data:{file:still.file,mime:'image/jpeg'}});
        const branch=await api('t/canvas_nodes',{type:'generate',canvas_id,title:'旧生成卡',x:10,y:-300,w:300,h:220,data:{mode:'t2i',prompt:'保留我的文字'}});
        await api('t/canvas_edges',{canvas_id,from_id:img.id,to_id:branch.id,kind:'ref',ord:0});
        await page.goto(url+'?focus='+branch.id);
        await page.reload();
        await card(branch.id).locator('.nh').click();
        await page.locator('.node-composer').waitFor();
        await mode.waitFor();
        assert.equal(await mode.innerText(),'图片参考');
        await button('视频生成',inspector).click();
        await refs.waitFor();
        assert.equal(await refs.innerText(),'@图片1');
        await button('添加节点参考',inspector).click();
        await dialog.locator('.v-import').filter({hasText:'视频'}).first().click();
        await refs.nth(1).waitFor();
        assert.deepEqual(await refs.allInnerTexts(),['@图片1','@视频1']);
        await inspector.getByLabel('目标时长（秒）').fill('2');
        await button('生成视频',inspector).click();
        await dialog.waitFor();
        assert.equal(await dialog.locator('.v-copy').innerText(),'@图片1 @视频1\n保留我的文字');
        await button('确认生成').click();
        await dialog.waitFor({state:'hidden'});
        const result=(await api('t/takes')).at(-1);
        assert.equal(result.spec.mode,'全能参考');
        assert.deepEqual(result.spec.refs.map(r=>r.file),[still.file,take.file]);
        assert.equal(result.spec.userPrompt,'保留我的文字');
        await card(branch.id).locator('.generation-video').waitFor({timeout:15000});
        const next=await drag(branch.id,240,0,'视频');
        await refs.waitFor();
        const input=await api('t/takes/'+result.id);
        assert.equal((await api('gen/preview/'+next)).references[0].ref.file,input.file);
        assert.equal(await mode.inputValue(),'全能参考');
        await capture('inline-video-link');
        console.log('PASS unlink, reconnect, switch mode, mixed media request');
      }else{
        const list=await nodes();
        gen=list.find(n=>n.type==='video'&&!n.origin_key&&n.data.prompt==='让镜头继续向前').id;
        video=list.find(n=>n.type==='video'&&!n.origin_key&&!n.data.prompt).id;
        await page.goto(url+'?focus='+gen);
        await page.reload();
        await card(gen).locator('.nh').click();
        await page.locator('.node-composer').waitFor();
        await refs.waitFor();
        assert.equal(await refs.innerText(),'@视频1');
        assert.equal(await mode.inputValue(),'全能参考');
        await capture('linked-generation');
        await button('关闭',inspector).click();
        await fitCanvas(page);
        await card(video).locator('.clip-view').waitFor();
      }
      console.log('PASS linked generation, video, reload',width);
    }catch(error){
      await capture('media-debug');
      console.error(errors,(await page.locator('body').innerText()).slice(-400));
      throw error;
    }finally{await browser.close();}
  }
  assert.deepEqual(errors,[]);
}finally {server.close();}
