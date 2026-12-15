import {fitCanvas} from './navigator.mjs';
// Run from prototype/ after build. Only uses seeded, fictional rows and local clips.
import {once} from 'node:events';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright';
process.env.API_PORT='0';
process.env.DATA_DIR=mkdtempSync(join(tmpdir(),'musepot-boards-'));
const {seedReference}=await import('./fixture.mjs');
const {server}=await import('../server/index.ts');
if(!server.listening)await once(server,'listening');
const root='http://127.0.0.1:'+server.address().port;
// W8 拍摄已填充的素材库和封面，在创建共享示例前先留存空库。
const navOnly=process.argv.includes('--navigator');
const linksOnly=process.argv.includes('--links');
const mediaOnly=process.argv.includes('--media');
const emptyBrowser=await chromium.launch();
try {
  if(!navOnly&&!linksOnly&&!mediaOnly)for(const [width,height,dir] of [[375,812,'mobile'],[1440,900,'desktop']]){
    const p=await emptyBrowser.newPage({viewport:{width,height},locale:'zh-CN',isMobile:width<600,hasTouch:width<600});
    await p.goto(root+'/#/library');
    await p.getByText('暂无素材',{exact:true}).waitFor();
    await p.screenshot({path:'../screenshots/'+dir+'/library-empty.png',animations:'disabled'});
  }
}finally{await emptyBrowser.close();}
const {idea,canvas,a,b}=await seedReference(root);
try {
  for(const [engine,width,height,dir] of [[chromium,375,812,'mobile'],[chromium,1440,900,'desktop']]){
    const browser=await engine.launch();
    try {
      const p=await browser.newPage({viewport:{width,height},isMobile:width<600,hasTouch:width<600,locale:'zh-CN'});
      p.setDefaultTimeout(6500);
      const btn=(name,scope=p)=>scope.getByRole('button',{name,exact:true});
      const capture=async (name,folder=dir)=>{
        if(navOnly&&!['canvas','navigator','darkroom','composer','inspector','extend','connections','video','video-preview','source','adopt'].includes(name))return;
        if(mediaOnly&&!['video-preview','library-saved'].includes(name))return;
        await p.waitForTimeout(350);
        await p.screenshot({path:'../screenshots/'+folder+'/'+name+'.png',animations:'disabled'});
        console.log(folder,name);
      };
      const path='/canvas/'+canvas.id;
      const go=async route=>{await p.goto(root+'/#'+route);await p.waitForLoadState('networkidle');};
      const dialog=p.locator('.v-dialog');
      const shots='/projects/train/script?mode=shots&scene=platform';
      for(const [name,route] of Object.entries({home:'/','project-home':'/projects/train','project-canvases':'/projects/train/canvases',ideas:'/ideas','idea-detail':'/ideas?sel='+idea.id,
        ...Object.fromEntries(['board','story','outline','script','bible'].map(k=>[k,'/projects/train/'+k])),
        canvases:'/canvas',shots})){
        if((navOnly||linksOnly||mediaOnly)&&name!=='shots')continue;
        await go(route);
        await capture(name);
      }
      const shot=p.locator('[data-row=shot1]');
      if(!linksOnly){
        await btn('镜 02 版本').click();
        const collect=btn('存入素材库',dialog);
        await dialog.locator('.save-reference').waitFor();
        if(await collect.count())await collect.click();
        await btn('已存入素材库 · 参考',dialog).waitFor();
        await capture('library-saved');await p.keyboard.press('Escape');
      }
      await btn('镜 02 关联').click();
      await dialog.locator('.smart-source').first().waitFor();
      await capture('smart-links');
      if(width>600){
        await btn('指定关联').click();await btn('关联镜 01').click();
        await capture('context','interactions');
      }
      await p.keyboard.press('Escape');
      await btn('生成视频',shot).click();await btn('确认生成').waitFor();
      await capture('confirm');await p.keyboard.press('Escape');
      if(linksOnly)continue;
      await go(path);
      await fitCanvas(p);await capture('canvas');
      if(width<600)await btn('画布导航器').click();
      for(let i=0;i<3;i++)await btn('放大').click();
      await p.mouse.move(10,10);
      await capture('navigator');
      await fitCanvas(p);
      await btn('管理连线').click();await capture('connections');await p.keyboard.press('Escape');
      await p.reload();await fitCanvas(p);await p.waitForTimeout(400);
      if(width<600){
        await p.goto('about:blank');await go(path+'?focus='+a.id);
      }
      const box=await p.locator('[data-node="'+a.id+'"] .port-right').boundingBox();
      const x=box.x+box.width/2,y=box.y+box.height/2;
      await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x+(width<600?-72:42),y+202,{steps:10});await p.mouse.up();
      await p.locator('.drop-menu').waitFor();await capture('extend');await p.keyboard.press('Escape');
      await p.goto('about:blank');await go(path+'?focus='+b.id);await btn('参数').click();await p.locator('.run-generation').waitFor();
      await capture('composer');
      await p.locator('.run-generation').click();await btn('确认生成',dialog).click();
      await p.locator('.generation-video').first().waitFor({timeout:15000});
      await p.locator('.generation-play').first().waitFor({timeout:15000});
      await p.locator('.musepot-just-revealed').waitFor({state:'detached'});
      await capture('video');
      await btn('查看结果',p.locator('[data-node="'+b.id+'"]')).click();
      await dialog.locator('video').waitFor();await capture('video-preview');await p.keyboard.press('Escape');
      if(mediaOnly)continue;
      // 分镜不再直接上画布：确认生成视频时建分镜组，再从分镜卡定位到画布。
      await go(shots);await btn('生成视频',shot).click();await btn('确认生成',dialog).click();
      await btn('生成视频',shot).waitFor({timeout:15000});
      await btn('定位分镜组',shot).click();await p.locator('.canvas-wrap').waitFor();
      await p.locator('.node.sel').first().click();
      await p.locator('.node-composer').waitFor();await capture('inspector');
      if(width>600){
        await p.getByLabel('目标时长（秒）',{exact:true}).fill('7');
        await btn('从分镜导入提示词').click();await dialog.locator('.v-import').filter({hasText:'镜 02'}).click();
        await btn('应用更改').waitFor();await capture('source','interactions');await p.keyboard.press('Escape');
        await p.locator('.run-generation').click();await btn('确认生成',dialog).click();
        await p.locator('.generation-video').first().waitFor({timeout:15000});
        await btn('查看结果',p.locator('.node.sel')).click();await btn('设为分镜成片').click();
        await btn('替换镜 02 成片').waitFor();await capture('adopt','interactions');
      }
      await p.evaluate(()=>localStorage.setItem('musepot-skin','"darkroom"'));
      await go(path);await p.reload();await fitCanvas(p);await capture('darkroom');
    }finally{await browser.close();}
  }
}finally{server.close();}
