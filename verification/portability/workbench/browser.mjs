import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
import {fixture} from './mock.mjs';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const product=process.argv[4]==='--product';
const lostBegin=process.argv[4]==='--lost-begin';
const source=resolve(process.argv[2],product?'client/src':'host/client/src');
const dir=resolve(process.argv[3]);
mkdirSync(dir);
const bundle=await build({stdin:{contents:`import {createRoot} from "react-dom/client";
import {App} from "./App";createRoot(document.querySelector("#root")).render(<App/>);`,resolveDir:source,loader:'tsx'},
  jsx:'automatic',bundle:true,write:false,outfile:'lab.js',define:{'process.env.NODE_ENV':'"production"'},
  nodePaths:[resolve(import.meta.dirname,'../../../node_modules')],
  plugins:[{name:'fixture',setup(b){
    b.onResolve({filter:/^\.\/api$/},()=>({path:'host',namespace:'mock'}));
    b.onLoad({filter:/.*/,namespace:'mock'},()=>({contents:'export const api=new Proxy({},{get:(_,key)=>args=>window.rpc(key,args)});'}));
  }}]});
const webkitDesktop=process.argv[4]==='--webkit-desktop';
for(const engine of lostBegin?[chromium]:webkitDesktop?[webkit]:[chromium,webkit]){
  const browser=await engine.launch();
  const desktop=engine===chromium||webkitDesktop;
  const width=desktop?1280:390;
  const name=engine.name(),file=dir+'/'+name+'.sqlite';
  const page=await browser.newPage({locale:'zh-CN',viewport:{width,height:840}});
  let h=fixture(file);
  const calls=[],errors=[],out=[];
  page.setDefaultTimeout(7500);
  page.on('pageerror',err=>{errors.push(err.message);console.log('error',err.message.slice(0,120));});
  await page.route('**/*',route=>{
    if(route.request().url()==='https://test.invalid/')return route.fulfill({contentType:'text/html',body:'<meta charset="utf-8"><div id="root"></div>'});
    if(route.request().url().startsWith('blob:https://test.invalid/'))return route.continue();
    out.push([route.request().resourceType(),new URL(route.request().url()).protocol]);return route.abort();
  });
  await page.exposeFunction('rpc',async(k,q)=>{
    const r=await h.act(k,q);
    const msg=q.payload?JSON.parse(q.payload):q;
    const {status,state}=JSON.parse(r.result);
    calls.push([k,msg.op,msg.method,msg.path,status??state]);
    if(status>=400&&![403,409,503].includes(status))errors.push([msg.path,status]);
    if(lostBegin&&k==='suiteBegin')return new Promise(()=>{});
    return r;
  });
  const button=text=>page.getByRole('button',{name:text,exact:true});
  const download=async(label,file)=>{
    const event=page.waitForEvent('download',{timeout:15000});
    await button(label).click();
    const item=await event;
    assert.equal(item.suggestedFilename(),file);
    await item.saveAs(dir+'/'+name+'-'+file);
  };
  const wait=text=>page.getByText(text,{exact:true}).first().waitFor();
  const shot=async label=>{
    await page.screenshot({path:dir+'/'+name+'-'+label+'.png'});
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),label+' overflow');
  };
  const boot=async()=>{
    await page.goto('https://test.invalid/');
    await page.evaluate(()=>localStorage.setItem('onset:test','untouched'));
    await page.addStyleTag({content:bundle.outputFiles.find(x=>x.path.endsWith('.css')).text});
    await page.addScriptTag({content:bundle.outputFiles.find(x=>x.path.endsWith('.js')).text});
  };
  const idea='虚构联测 · 穿过灯塔的风';
  try{
    await boot();
    if(process.argv[4]==='--proof'){
      await wait('所有者已核实，两张表为空');
      await shot('before');
      await download('下载观察','proof-observe.json');
      await page.getByLabel('后台短语').fill('启动一次后台验证');
      await button('运行 B01–B16').click();
      await wait('已封存，已复读');
      await download('下载观察','proof-run.json');
      await boot();
      await wait('已封存，已复读');
      assert.equal(await button('运行 B01–B16').count(),0);
      await button('准备原件').click();
      await wait('两份原件已就绪');
      await download('下载原件','proof-reopen.json');
      await shot('reopen');
      assert.equal(calls.filter(([op])=>op==='runSuite').length,1);
      assert.equal(h.calls,0);
      assert.deepEqual(errors,[]);assert.deepEqual(out,[]);
      console.log(name,'proof OK',calls.length);
      continue;
    }
    if(product){
      // A wholly local SQLite fixture. No preview RPC or deployment.
      await page.locator('#error').waitFor();
      assert.equal(calls.at(-1)[4],503);
      const {scope,load,sync,deliver}=await h.installer();
      const {steps}=await import('../../../prototype/install/progress.mjs');
      const {syncRequest}=await import('../../../prototype/install/sync.mjs');
      const progress=steps.map(step=>({step,item:'阶段结论',result:'通过',at:new Date().toISOString(),
        evidence:'offline',counts:'1/1',next:'continue'}));
      const actor={...scope,verified:true,permission:'installationSync'};
      assert.equal((await sync(actor,syncRequest({...scope,progress},scope,null))).status,200);
      await page.locator('#error button').click();
      await wait('90%'); // Final stage remains pending without independent review.
      assert(calls.every(c=>c[1]==='installation'));
      const {seq,hash}=await load();
      const admin={...actor,permission:'deliver'};
      const record={...admin,seq,hash,limits:[]};
      assert.equal((await deliver(admin,{...record,installationExit:0},{...record,approved:true})).status,200);
      await button('快速创作').waitFor({timeout:15000});
      await page.getByLabel('记下灵感',{exact:true}).first().fill(idea);
      await button('保存').first().click();await wait(idea);
      await page.goto('about:blank');
      h.db.close();h=fixture(file);
      await boot();await wait(idea);await shot('reopened');
      assert(calls.every(c=>c[0]==='musepot'));
      assert(calls.some(c=>c[2]==='POST'&&c[4]===200));
      assert.deepEqual(errors,[]);assert.deepEqual(out,[]);
      console.log(name,'offline product OK',calls.length);
      continue;
    }
    await wait('owner-empty');
    if(await button('保存启动前观察').count())await download('保存启动前观察','owner-empty.json');
    await page.getByLabel('确认短语').fill('启动工作台联测');
    await button('启动联测').click();await wait('prepared');
    await button('查看安装页').click();
    await page.getByText('0%',{exact:true}).first().waitFor();
    await shot('prepared');
    await button('返回联测').click();
    await button('激活隔离预览').click();await wait('active');
    await button('查看安装页').click();
    await page.locator('#heading').waitFor();
    await page.getByText(readFileSync(resolve(source,'App.tsx'),'utf8').includes('makeLab(api,Installed)')?'0%':'10%',{exact:true}).first().waitFor();
    await shot('progress');
    await button('返回联测').click();
    await button('写入并核对虚构样本').click();
    await page.locator('pre').filter({hasText:'write-read'}).waitFor();
    await shot('receipt');
    let combined=false;
    if(await button('核验服务接线').count()){
      await button('核验服务接线').click();
      const receipt=JSON.parse(await page.locator('pre').filter({hasText:'"argsSha256"'}).innerText());
      assert.equal(receipt.calibration,1);assert.equal(receipt.applicationAttempts,0);
      assert.equal(h.calls,0);
      combined=await button('读取后台状态').count()>0;
      assert.equal(Object.keys(receipt.services.routes).length,13);
      assert.equal(Object.values(receipt.services.routes).filter(r=>r.probe).length,combined?7:6);
      assert.equal(receipt.services.routes.answer.probe.readOnly,true);
      if(combined){
        assert.equal(receipt.services.routes.chat.probe.branch,'chat');
        assert.equal(Object.values(receipt.services.routes).filter(r=>r.contract?.rejected===422&&r.status===501).length,6);
      }else assert.equal(receipt.services.routes.chat.status,501);
      await shot('services');
    }
    if(combined){
      await button('读取后台状态').click();
      await page.getByLabel('后台短语').fill('启动一次后台验证');
      await button('运行 B01–B16').click();
      if(lostBegin){
        await page.getByText(/启动回执超时/).waitFor({timeout:55000});
        await button('读取后台状态').click();
        await page.getByText(/bound/).first().waitFor();
        assert.equal(await button('运行 B01–B16').count(),0);
        await download('保存页面证据','write-read.json');
        await shot('interrupted');
        await page.getByLabel('确认短语').fill('结束工作台联测');
        await button('封存实验').click();await wait('sealed');
        await button('查看安装页').click();
        await wait('安装需要关注');
        await page.locator('summary').click();
        await page.locator('ol li.pending').first().waitFor();
        await shot('interrupted-sealed');
        assert.equal(calls.filter(([k])=>k==='suiteBegin').length,1);
        assert.equal(calls.filter(([k])=>['suiteChunk','runSuite'].includes(k)).length,0);
        assert.deepEqual(errors,[]);assert.deepEqual(out,[]);
        console.log('offline-only: lost begin, no retry or upload, sealed and blocked');
        continue;
      }
      await page.getByText(/16 项返回/).waitFor({timeout:20000});
      await shot('suite');
    }
    await button('打开工作台').click();
    await wait('快速创作');await shot('home');
    if(combined&&desktop){
      const observe=()=>page.waitForTimeout(380);
      await button('关于').click();await page.locator('.about-content').waitFor();await observe();await button('关闭').click();
      await button('问 Muse').click();await button('添加参考').click();
      await button('上传文件').waitFor();await observe();await shot('menu');
      await page.keyboard.press('Escape');await button('收起').click();
      await button('我的项目').first().click();await button('灯塔末班船 · 联测').click();
      await button('画布').waitFor();await observe();await shot('cards');
      await button('分镜').click();await button('灯塔远景').waitFor();
      await button('创作模板').click();await page.getByText('悬疑短片',{exact:true}).click();
      await page.getByText('创作规则',{exact:true}).click();await observe();await shot('rules');
      await button('关闭').click();await button('灯塔远景').waitFor();await observe();
      await page.getByRole('tab',{name:'画布',exact:true}).click();await button('画布1').click();
      await page.getByRole('group',{name:'船票'}).waitFor();
      await page.locator('.canvas-wrap').dblclick({position:{x:140,y:190}});
      await button('文本节点').waitFor();await observe();await shot('nodes');
      await page.keyboard.press('Escape');
      await page.locator('.node .nh').first().click();await page.locator('.node-composer').waitFor();await observe();
      await button('项目分镜').click();await button('返回画布').waitFor();await observe();await button('返回画布').click();
      await page.locator('.canvas-wrap').waitFor();await observe();await button('返回联测').click();
      await download('保存页面证据','write-read.json');
      await button('打开工作台').click();
      if(!await button('快速创作').isVisible())await button('工作台').click();
      await wait('快速创作');
    }else if(combined){
      await button('返回联测').click();await download('保存页面证据','write-read.json');
      await button('打开工作台').click();await wait('快速创作');
    }
    await page.getByLabel('记下灵感',{exact:true}).first().fill(idea);
    await button('保存').first().click();await wait(idea);
    await button('快速创作').click();
    await page.waitForFunction(()=>document.querySelector('.main.full'));
    await shot('canvas');
    assert.equal(await page.evaluate(()=>localStorage.getItem('onset:test')),'untouched');
    await button('返回联测').click();
    await page.locator('pre').filter({hasText:'"projects":2'}).waitFor();
    await page.goto('about:blank');
    h.db.close();h=fixture(file);
    await boot();await wait('active');
    await button('只读复核样本').click();
    await page.locator('pre').filter({hasText:'fresh-read'}).waitFor();
    if(combined)await download('保存页面证据','fresh-read.json');
    await button('打开工作台').click();await wait(idea);
    await button('我的项目').first().click();
    await wait('灯塔末班船 · 联测');await shot('projects');
    if(desktop){
      const offset=calls.length;
      const tab=name=>page.getByRole('tab',{name,exact:true});
      await button('灯塔末班船 · 联测').click();
      await button('分镜').click();
      await button('灯塔远景').waitFor();
      await wait('1 镜 · 3 秒');await shot('shots');
      await tab('写作').click();
      await page.getByRole('textbox',{name:'动作'}).waitFor();
      assert.equal(await page.getByRole('textbox',{name:'动作'}).inputValue(),'船灯闪烁。');
      await tab('故事').click();await button('历史版本').waitFor();
      await tab('大纲').click();await page.getByRole('textbox',{name:'节点名称'}).waitFor();
      assert.equal(await page.getByRole('textbox',{name:'节点名称'}).inputValue(),'灯塔码头');
      await tab('画布').click();await button('画布1').click();
      await page.getByRole('group',{name:'船票'}).waitFor();await shot('existing-canvas');
      await button('素材库').click();await button('联测附件').waitFor();
      const writes=calls.slice(offset).filter(c=>c[2]&&c[2]!=='GET');
      assert(writes.length>0&&writes.every(c=>c[2]==='POST'&&c[3].endsWith('/position')&&c[4]===200),JSON.stringify(writes));
      console.log('Navigation position updates',writes.length);
    }
    await button('返回联测').click();
    await page.getByLabel('确认短语').fill('结束工作台联测');
    await button('封存实验').click();await wait('sealed');
    if(combined){
      await button('查看安装页').click();
      await page.getByText('0%',{exact:true}).first().waitFor();
      await page.locator('summary').click();
      await page.locator('ol li.pending').nth(9).waitFor();
      assert.equal(await page.locator('ol li').count(),10);
      await shot('ten-steps');
      const last=page.locator('ol li.pending').nth(9);
      await last.scrollIntoViewIfNeeded();
      const bounds=await last.boundingBox(),back=await button('返回联测').boundingBox();
      assert(bounds.y+ bounds.height<=840 && bounds.y>=back.y+back.height,'last step clipped');
      await shot('ten-steps-end');
      await button('返回联测').click();await wait('sealed');
      assert.equal(await button('保存页面证据').count(),0,'stale page export after seal');
      assert.equal(await page.getByText('请保存本次复读证据，再封存实验。').count(),0);
      assert.equal(await button('保存封存回执').count(),1);
    }
    await shot('sealed');
    await page.locator('pre').filter({hasText:'"state":"sealed"'}).waitFor();
    const sealed=await page.locator('pre').last().textContent();
    await page.goto('about:blank');
    h.db.close();h=fixture(file);
    await boot();await wait('sealed');
    const before=JSON.parse(sealed),after=JSON.parse(await page.locator('pre').last().textContent());
    assert.equal(after.business,403);
    if(after.build.startsWith('mp-')){
      assert.equal(after.officialBusiness,403);
      const downloaded=page.waitForEvent('download');
      await button('保存封存回执').click();
      const path=dir+'/'+name+'-readback.json';
      await (await downloaded).saveAs(path);
      assert.deepEqual(JSON.parse(readFileSync(path)),after);
      if(combined){
        await page.addStyleTag({content:'body{color:white;background:#f4efe5}'});
        const colors=await page.locator('.wb-lab').evaluate(el=>[getComputedStyle(el).color,getComputedStyle(el).backgroundColor]);
        assert.deepEqual(colors,['rgb(32, 28, 26)','rgb(244, 239, 229)']);
        const files=[];
        page.on('download',item=>files.push(item.suggestedFilename()));
        await button('准备后台原件').click();
        await button('下载后台原件').waitFor();
        assert.deepEqual(files,[]);
        await shot('prepared-download');
        const reads=calls.length;
        const file='combined-backend.json';
        await download('下载后台原件',file);
        const first=readFileSync(dir+'/'+name+'-'+file);
        await download('下载后台原件',file);
        assert.deepEqual(files,[file,file]);
        assert.deepEqual(readFileSync(dir+'/'+name+'-'+file),first);
        assert.equal(calls.length,reads);
      }
      assert(calls.some(([key,op,method,path,status])=>key==='preview'&&method==='POST'&&status===200));
      assert(calls.filter(([key,op])=>key==='musepot'&&op!=='installation').every(c=>c[4]===403));
    }
    assert.equal(after.entryReady,false);
    assert.equal(after.platformDispatchCount,null);
    assert.equal(after.counts.ideas,2);
    assert.equal(after.counts.projects,2);
    delete before.remaining;delete after.remaining;
    assert.deepEqual(after,before);
    writeFileSync(dir+'/'+name+'-final.json',JSON.stringify(after));
    assert.deepEqual(errors,[]);assert.deepEqual(out,[]);
    console.log(name,'OK',calls.length);
  }catch(e){
    console.log('failure',name,(await page.locator('body').innerText()).slice(0,580),calls.slice(-6));
    await page.screenshot({path:dir+'/'+name+'-failure.png'});throw e;
  }finally{
    writeFileSync(dir+'/'+name+'.json',JSON.stringify({calls,errors,out}));
    await browser.close();h.db.close();
  }
}
