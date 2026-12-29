import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtempSync,readFileSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium,webkit} from 'playwright';
import {installationData,steps} from '../install/progress.mjs';

async function preview(t,file,language=''){
  const server=spawn(process.execPath,['install/preview.mjs',file,language],{stdio:['ignore','pipe','inherit']});
  t.after(()=>server.kill());
  const [addr]=await once(server.stdout,'data');
  return addr.toString().trim();
}

test('MP-084 工作台构建前独立显示，账本驱动、断线回读、返工、窄屏及减动效',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'musepot-install-page-'));
  const file=join(dir,'report.json');
  const report=JSON.parse(readFileSync('../MUSE-REPORT.json','utf8'));
  const save=()=>writeFileSync(file,JSON.stringify(report));
  function append(step,result,item='阶段结论'){
    report.progress.push({step,result,item,at:new Date().toISOString(),evidence:'private-evidence',counts:'0',next:'private-next'});
    save();
  }
  save();
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const root=await preview(t,file);
  const browser=await chromium.launch();
  t.after(()=>browser.close());
  const p=await browser.newPage({locale:'zh-CN',viewport:{width:1440,height:900}});
  p.setDefaultTimeout(7500);
  const urls=new Set();
  p.on('request',r=>urls.add(r.url()));
  await p.goto(root);
  const wait=value=>p.getByText(value,{exact:true}).waitFor();
  await wait('0%');
  assert.ok(await p.locator('#notice').isVisible());
  assert.equal(await p.locator('details').evaluate(d=>d.open),false);
  await p.locator('summary').click();
  assert.equal(await p.locator('li').count(),10);
  const install=report.checks.find(c=>c.id==='I1');
  install.preparation={mode:'parallel',tasks:['done','running','waiting'],run:'private-run',source:'private-source'};
  save();
  await p.reload();
  if(!await p.locator('details').evaluate(d=>d.open))await p.locator('summary').click();
  await p.locator('#prep').filter({hasText:'并行准备'}).waitFor();
  assert.equal(await p.locator('#prep .running').count(),1);
  assert.equal(await p.locator('#percent').textContent(),'0%');
  install.preparation.tasks.fill('done');
  append('0','通过');
  append('1.1','通过');
  append('1.2','通过');
  append('1.3','通过');
  append('2','进行中','F12');
  await wait('40%');
  assert.equal(await p.locator('li.running').count(),1);
  assert.equal(await p.locator('#prep .done').count(),3);
  assert.equal(await p.locator('details').evaluate(d=>d.open),true);
  assert.doesNotMatch(await (await fetch(root+'progress.json')).text(),/private-|F12/);
  assert.equal((await fetch(root+'report.json')).status,404);
  const mobile=await webkit.launch();
  t.after(()=>mobile.close());
  for(const lang of ['zh','en']){
    const url=await preview(t,file,lang);
    const zh=lang==='zh';
    for(const width of [1440,375,320]){
      const desktop=width===1440;
      const page=await (desktop?browser:mobile).newPage({locale:zh?'en-US':'zh-CN',isMobile:!desktop,
        viewport:{width,height:desktop?900:812},reducedMotion:'reduce',colorScheme:width===320?'dark':'light'});
      await page.goto(url);
      await page.getByText('40%',{exact:true}).waitFor({timeout:4000});
      assert.equal(await page.locator('html').getAttribute('lang'),zh?'zh-CN':'en');
      assert.equal(await page.locator('h1').innerText(),zh?'工作台烹饪中…':'Cooking up your studio…');
      assert.match(await page.locator('#notice').innerText(),zh?/几小时.*\s+.*稍后/:/several hours.*\s+.*check back/);
      await page.getByText(zh?'查看进度报告':'Progress report',{exact:true}).click();
      assert.equal(await page.locator('li').count(),10);
      assert.equal(await page.locator('#prep b').first().textContent(),zh?'已就绪':'Ready');
      assert.equal(await page.locator('li.running b').innerText(),zh?'进行中':'In progress');
      if(!zh)assert.doesNotMatch(await page.locator('body').innerText(),/\p{Script=Han}/u);
      assert.equal(await page.evaluate(()=>document.getAnimations().length),0);
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      {
        await page.route('**/progress.json',route=>route.fulfill({status:503}));
        await page.reload();
        const reconnect=page.getByRole('button',{name:zh?'重新连接':'Reconnect'});
        await reconnect.waitFor({timeout:4000});
        assert.equal(await page.locator('h1').innerText(),zh?'进度同步中断':'Progress updates paused');
        assert.ok(await page.locator('#notice').isHidden());
        assert.equal(await page.locator('#task').textContent(),zh?'尚未收到安装进度':'No installation updates yet');
        assert.ok(await page.locator('details').isHidden());
        assert.doesNotMatch(await page.locator('#percent').textContent(),/%/);
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        if(process.env.MP_INSTALL_SHOTS)
          await page.screenshot({path:process.env.MP_INSTALL_SHOTS+'/'+lang+'-'+width+'-disconnected.png',fullPage:true});
        await page.unroute('**/progress.json');
        await reconnect.click();
        await page.getByText('40%',{exact:true}).waitFor({timeout:4000});
        assert.ok(await page.locator('details').isVisible());
        assert.equal(await page.locator('li').count(),10);
        assert.ok(await page.locator('#notice').isVisible());
        assert.equal(await page.locator('html').getAttribute('lang'),zh?'zh-CN':'en');
      }
      const data=installationData({progress:steps.map((step,i)=>({step,item:'阶段结论',
        result:i%2?'平台受限':'未测',at:'2026-01-01T10:00:00Z',counts:'0',evidence:'x',next:'x'}))},'awaitingConfirmation');
      await page.route('**/progress.json',route=>route.fulfill({json:data}));
      await page.emulateMedia({colorScheme:'dark'});
      await page.reload();
      await page.getByText(zh?'等待你的确认':'Waiting for your confirmation',{exact:true}).waitFor({timeout:4000});
      assert.equal(await page.locator('#percent').textContent(),'0%');
      assert.ok(await page.locator('#notice').isHidden());
      if(await page.locator('details').evaluate(d=>d.open)===desktop)await page.locator('summary').click();
      if(process.env.REFERENCE&&width!==320)
        await page.screenshot({path:`../screenshots/${zh?'':'en/'}${desktop?'desktop':'mobile'}/install.png`,fullPage:true});
      await page.close();
    }
  }
  assert.equal(await p.locator('#percent').textContent(),'40%');
  for(const [mode,label] of [['fallback','已切回正常安装'],['standard','正常安装']]){
    install.preparation={mode};
    save();
    await p.reload();
    if(!await p.locator('details').evaluate(d=>d.open))await p.locator('summary').click();
    await wait(label);
    assert.equal(await p.locator('#prep b').count(),0);
    assert.equal(await p.locator('#percent').textContent(),'40%');
  }
  writeFileSync(file,'{');
  await wait('重新连接');
  assert.ok(await p.locator('#notice').isHidden());
  assert.equal(await p.locator('#percent').textContent(),'40%');
  assert.equal(await p.locator('#task').textContent(),'上次同步的进度');
  assert.equal(await p.locator('details li').count(),10);
  append('1.2','失败');
  await p.getByRole('button',{name:'重新连接'}).click();
  await wait('30%');
  await wait('需修复');
  assert.ok(await p.locator('#notice').isHidden());
  append('1.2','通过');
  await p.reload();
  await wait('40%');
  assert.ok(await p.locator('#notice').isVisible());
  assert.deepEqual([...urls],[root,root+'view.mjs',root+'progress.json']);
});

test('MP-084 无交流语言时仅取设备首选，受限和未核实不提示等待',async t=>{
  const browser=await chromium.launch();
  t.after(()=>browser.close());
  const p=await browser.newPage({locale:'en-US'});
  await p.addInitScript(()=>Object.defineProperty(navigator,'languages',{value:['en-US','zh-CN']}));
  let state='limited';
  await p.route('**/progress.json',route=>route.fulfill({json:{current:0,recordCount:1,
    rows:Array.from({length:10},(_,i)=>({state:i?'waiting':state,at:i?null:Date.now(),total:0,passed:0}))}}));
  const url=await preview(t,'--sample');
  for(state of ['limited','pending']){
    await p.goto(url);
    await p.getByText('Installation needs attention').waitFor({timeout:4000});
    assert.ok(await p.locator('#notice').isHidden());
  }
});

test('MP-084 宿主切换入口后才替换安装页，满格本身不跳转',async t=>{
  const browser=await chromium.launch();
  t.after(()=>browser.close());
  const p=await browser.newPage({locale:'zh-CN'});
  p.setDefaultTimeout(7500);
  // Intercept the whole origin to test the host contract without a working studio or network.
  const root='http://127.0.0.1:5188/studio/';
  let entryReady=false;
  await p.route('**/*',route=>{
    const url=route.request().url();
    if(url===root+'view.mjs')return route.fulfill({path:'install/view.mjs',contentType:'text/javascript'});
    if(url===root+'install.html')return route.fulfill({path:'install/index.html',contentType:'text/html; charset=utf-8'});
    if(url===root+'progress.json')return route.fulfill({json:{current:-1,recordCount:20,phase:'ready',entryReady,
      rows:Array.from({length:10},()=>({state:'done',at:Date.now(),total:1,passed:1}))}});
    if(url===root)return route.fulfill({contentType:'text/html',body:'<main>Studio</main>'});
    return route.abort();
  });
  await p.clock.install();
  await p.goto(root+'install.html');
  await p.getByText('100%',{exact:true}).waitFor();
  assert.ok(await p.locator('#notice').isHidden());
  assert.equal(p.url(),root+'install.html');
  entryReady=true;
  await p.clock.fastForward(11000);
  await p.getByText('Studio',{exact:true}).waitFor();
  assert.equal(p.url(),root);
  assert.equal(await p.locator('#bar').count(),0);
  await p.reload();
  assert.equal(p.url(),root);
});

for(const engine of [chromium,webkit]){
test('MP-084 暂存的真实空间入口在交付前只取进度，返工、重开与错误不放行 '+engine.name(),async t=>{
  const {stage}=await import('../../tools/space-source.mjs');
  const {build:bundle}=await import('esbuild');
  const dir=mkdtempSync(join(tmpdir(),'mp-install-entry-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  stage(dir);
  const version=JSON.parse(readFileSync(join(dir,'client/src/version.json'))).revision;
  writeFileSync(join(dir,'client/src/api.ts'),`export const api={musepot:({payload})=>window.host(JSON.parse(payload))};`);
  const sdk=join(dir,'sdk-test.ts');
  writeFileSync(sdk,"export function bytesToBase64(){throw Error('Unexpected upload during installation')}");
  const {outputFiles}=await bundle({
    alias:{'@hatch/space-sdk/client':sdk},
    stdin:{contents:`import App from './App';import {createRoot} from 'react-dom/client';
      createRoot(document.querySelector('#root')).render(<App/>);`,loader:'tsx',resolveDir:join(dir,'client/src')},
    bundle:true,format:'esm',jsx:'automatic',write:false,outdir:dir,nodePaths:[join(process.cwd(),'../node_modules')]
  });
  const browser=await engine.launch();
  t.after(()=>browser.close());
  const p=await browser.newPage({locale:'zh-CN',colorScheme:'dark',viewport:engine===webkit?{width:320,height:568}:{width:1440,height:900}});
  p.setDefaultTimeout(4500);
  const calls=[];
  const rows=Array.from({length:10},(_,i)=>({state:i<4?'done':'waiting',at:i<4?Date.now():null,total:0,passed:0}));
  const build='mp-'+'abcd'.repeat(16);
  const status={version,build,current:4,recordCount:4,rows,phase:'installing',entryReady:false};
  let awaiting=true;
  let offline=false,delay=false,cold;
  const late=Promise.withResolvers();
  let receipt;
  await p.exposeFunction('host',async message=>{
    calls.push(message);
    if(message.op==='ownerPrivate'&&message.mode==='status')return receipt();
    if(message.op==='ownerPrivate'&&message.mode==='updates-read'){
      return {result:JSON.stringify({status:200,data:{daily:false,checked:0,latest:'',delay:0,running:false,failed:false,notify:false}})};
    }
    if(cold)await cold.promise;
    if(delay)return late.promise;
    if(offline)return {result:'{"status":501}'};
    if(awaiting)return {result:JSON.stringify({status:503,data:{version,build,entryReady:false,
      phase:'awaitingSync',services:{candidates:['image']}}})};
    return {result:JSON.stringify(message.op==='installation'?{status:200,data:status}:{status:200,data:[],revision:1})};
  });
  await p.route('**/*',route=>route.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><meta charset="utf-8"><style>'+outputFiles.find(f=>f.path.endsWith('.css')).text+'</style><div id="root"></div><script type="module">'+
    outputFiles.find(f=>f.path.endsWith('.js')).text.replaceAll('</script','<\\/script')+'</script>'}));
  await p.clock.install();
  await p.addInitScript(()=>{ if(!sessionStorage.started){ localStorage['onset:test']='draft';sessionStorage.started='1'; } });
  await p.goto('http://127.0.0.1:5188/#/canvas/test');
  await p.getByText('等待首次同步',{exact:true}).waitFor();
  assert.equal(await p.locator('#identity code').innerText(),build);
  assert.equal(await p.locator('#percent').innerText(),'—');
  assert.ok(await p.locator('#error').isHidden());
  assert.ok(await p.locator('main').evaluate(el=>el.scrollWidth<=el.clientWidth));
  if(process.env.MP_CAPTURE_INSTALL)await p.screenshot({path:'../docs/installation/first-sync-'+p.viewportSize().width+'.png'});
  await p.reload();
  await p.getByText('等待首次同步',{exact:true}).waitFor();
  awaiting=false;
  await p.clock.fastForward(5000);
  await p.getByText('40%',{exact:true}).waitFor();
  assert.equal(await p.locator('#identity code').innerText(),build);
  assert.match(await p.locator('#notice').innerText(),/几小时/);
  const locked=async()=>{
    assert.equal(await p.locator('#mp-space').count(),0);
    assert.equal(await p.evaluate(()=>localStorage['onset:test']),'draft');
    assert.ok(calls.length>0&&calls.every(m=>m.op==='installation'&&m.version===version),JSON.stringify(calls));
  };
  await locked();
  assert.ok(await p.locator('.lid').evaluate(el=>el.getAnimations().length>0));
  assert.ok(await p.locator('main').evaluate(el=>el.getBoundingClientRect().right<=innerWidth));
  assert.ok(await p.locator('#root > div').evaluate(el=>{
    const box=el.getBoundingClientRect();
    return box.top===0&&box.bottom===innerHeight&&box.left===0&&box.right===innerWidth&&
      getComputedStyle(el).backgroundColor==='rgb(15, 15, 18)';
  }));
  delete status.recordCount;
  await p.clock.fastForward(5000);
  await p.getByText('重新连接',{exact:true}).waitFor();
  await locked();
  Object.assign(status,{recordCount:4,phase:'awaitingConfirmation',entryReady:true});
  await p.locator('button').click();
  await p.getByText('等待你的确认',{exact:true}).waitFor();
  assert.match(await p.locator('#task').innerText(),/返回 Muse/);
  assert.ok(await p.locator('#notice').isHidden());
  assert.equal(await p.locator('.lid').evaluate(el=>el.getAnimations().length),0);
  await p.locator('summary').click();
  await p.locator('li').last().scrollIntoViewIfNeeded();
  assert.ok(await p.locator('li').last().evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight+1));
  await p.locator('summary').click();
  await locked();
  Object.assign(status,{phase:'installing',entryReady:false});
  await p.clock.fastForward(5000);
  await p.locator('main.busy').waitFor();
  delay=true;
  await p.clock.fastForward(5000);
  await p.clock.fastForward(8500);
  await p.getByText('重新连接',{exact:true}).waitFor();
  delay=false;
  late.resolve({result:JSON.stringify({status:200,data:{version,phase:'ready',entryReady:true,current:-1,
    rows:rows.map(r=>({...r,state:'done'}))}})});
  await p.getByText('重新连接',{exact:true}).click();
  await p.locator('main.busy').waitFor();
  await locked();
  offline=true;
  await p.clock.fastForward(5000);
  await p.getByText('重新连接',{exact:true}).waitFor();
  assert.equal(await p.locator('#percent').textContent(),'40%');
  assert.equal(await p.locator('.lid').evaluate(el=>el.getAnimations().length),0);
  await locked();
  offline=false;
  rows[2].state='failed';
  Object.assign(status,{current:2,phase:'repairing',entryReady:true});
  await p.getByText('重新连接',{exact:true}).click();
  await p.getByText('30%',{exact:true}).waitFor();
  await p.reload();
  await p.getByText('正在修复工作台…',{exact:true}).waitFor();
  await locked();
  rows.forEach((r,i)=>Object.assign(r,{state:i%2?'limited':'pending',at:Date.now()}));
  Object.assign(status,{current:9,recordCount:15,phase:'blocked',entryReady:false});
  await p.clock.fastForward(5000);
  await p.getByText('0%',{exact:true}).waitFor();
  assert.equal(await p.locator('i.limited').count(),5);
  assert.equal(await p.locator('i.pending').count(),5);
  const color=selector=>p.locator(selector).first().evaluate(el=>getComputedStyle(el).backgroundColor);
  assert.notEqual(await color('i.limited'),await color('i.pending'));
  await locked();
  rows.forEach(r=>r.state='done');
  Object.assign(status,{current:-1,phase:'verifying',entryReady:false});
  await p.clock.fastForward(11000);
  await p.getByText('100%',{exact:true}).waitFor();
  await locked();
  Object.assign(status,{phase:'ready',entryReady:true,build:'mp-'+'0'.repeat(64)});
  await p.clock.fastForward(11000);
  await p.getByText('重新连接',{exact:true}).waitFor();
  await locked();
  Object.assign(status,{build,version:'old'});
  await p.clock.fastForward(11000);
  await p.getByText('重新连接',{exact:true}).waitFor();
  await locked();
  Object.assign(status,{version,sample:true});
  await p.reload();
  await p.getByText('100%',{exact:true}).waitFor();
  await locked();
  Object.assign(status,{sample:false,phase:'blocked',entryReady:true});
  await p.clock.fastForward(11000);
  await p.getByText('请在私人旁聊查看下一步',{exact:true}).waitFor();
  await locked();
  rows[2].state='limited';
  Object.assign(status,{phase:'ready',current:2});
  await p.clock.fastForward(11000);
  await p.getByText('90%',{exact:true}).waitFor();
  await locked();
  rows[2].state='done';
  status.current=-1;
  await p.clock.fastForward(11000);
  await p.locator('#mp-space .app').waitFor();
  assert.equal(await p.evaluate(()=>localStorage['musepot:test']),'draft');
  assert.ok(calls.some(m=>m.path==='/api/t/projects'));
  const count=calls.filter(m=>m.op==='installation').length;
  await p.clock.fastForward(21000);
  assert.equal(calls.filter(m=>m.op==='installation').length,count);
  await p.reload();
  await p.locator('#mp-space .app').waitFor();
  assert.equal(calls.filter(m=>m.op==='installation').length,count+1);
  rows[2].state='limited';
  Object.assign(status,{current:2,partialApproved:true});
  await p.reload();
  await p.locator('#mp-space .app').waitFor();

  // An old connection can stall both a background poll and a private receipt.
  rows.forEach(r=>Object.assign(r,{state:'waiting',at:null}));
  const hash='1'.repeat(64),readId='2'.repeat(64);
  Object.assign(status,{phase:'awaitingConfirmation',current:0,entryReady:false,recordCount:2,
    bootstrap:{seq:2,checkedAt:1,startedAt:2,confirmedAt:3,hash,readId},privateInstalled:true,services:{candidates:[],manual:[],direct:[]}});
  const checkpoint=calls.length;
  status.bootstrap.confirmedAt=0;
  await p.reload();
  await p.getByText('重新连接',{exact:true}).waitFor();
  assert.ok(calls.slice(checkpoint).every(q=>q.op==='installation'));
  status.bootstrap.confirmedAt=3;
  await p.goto('http://127.0.0.1:5188/');
  await p.getByRole('button',{name:'关于',exact:true}).click();
  const details=p.getByRole('button',{name:'安装详情'});
  await details.waitFor();
  assert.ok(await p.locator('#owner').isHidden());
  await p.locator('.mp-updates input:enabled:not(:checked)').waitFor();
  const startup=calls.slice(checkpoint);
  assert.equal(startup.filter(q=>q.mode==='updates-read').length,1);
  assert.ok(startup.every(q=>q.op==='installation'||q.op==='ownerPrivate'&&q.hash===hash&&q.build===build&&
    (q.mode==='updates-read'||q.mode==='rpc'&&q.request.method==='GET')));
  await details.click();
  const view=p.getByText('查看私人安装回执',{exact:true}),open=p.getByText('进入私人工作台',{exact:true});
  await view.waitFor();
  assert.ok(await p.locator('#percent').isHidden());
  assert.ok(await p.locator('#bar').isHidden());
  assert.ok(await p.locator('details > ol').isHidden());
  const start=calls.length;
  const stalled=Promise.withResolvers();
  let requests=0;
  receipt=()=>++requests===1?stalled.promise:{result:'{"status":409}'};
  await view.click();
  await p.clock.fastForward(8500);
  await p.getByText('重新连接',{exact:true}).waitFor();
  assert.equal(requests,2);
  assert.equal(calls.length,start+2);
  assert.ok(await open.isHidden());
  await p.getByText('重新连接',{exact:true}).click();
  await view.waitFor();
  assert.ok(await open.isEnabled());
  const saved={version,build,ledgerHash:hash,readId,digest:'3'.repeat(64),state:'private',
    entryReady:false,seq:7,projects:1,canvases:1};
  receipt=()=>({result:JSON.stringify(++requests===3?{status:503}:{status:200,data:saved})});
  await view.click();
  await p.getByText('复制私人回执',{exact:true}).waitFor();
  stalled.resolve({result:JSON.stringify({status:200,data:{...saved,seq:1}})});
  await p.clock.fastForward(5000);
  assert.equal(requests,4);
  assert.deepEqual(JSON.parse(await p.locator('#owner .private textarea').inputValue()),saved);
  assert.ok(await open.isEnabled());
  assert.ok(calls.slice(start).every(m=>m.op==='installation'||m.op==='ownerPrivate'&&m.mode==='status'&&m.hash===hash));
  if(process.env.MP_RECEIPT_SHOTS)await p.screenshot({path:join(process.env.MP_RECEIPT_SHOTS,'receipt-'+p.viewportSize().width+'.png')});

  // The host can stay unavailable long after the tab comes back online.
  const beforeOutage=calls.length;
  offline=true;
  await p.clock.fastForward(60000);
  await p.getByText('重新连接',{exact:true}).waitFor();
  await p.clock.fastForward(1200000);
  await p.getByText('重新连接',{exact:true}).waitFor();
  if(process.env.MP_LINK_SHOTS)await p.screenshot({path:join(process.env.MP_LINK_SHOTS,'link-'+p.viewportSize().width+'.png')});
  offline=false;
  cold=Promise.withResolvers();
  const beforeCold=calls.length;
  await p.clock.fastForward(11000);
  await p.evaluate(()=>{for(const event of ['online','pageshow','focus'])window.dispatchEvent(new Event(event));});
  await p.clock.fastForward(15000);
  assert.equal(calls.length,beforeCold+1,'do not cut off a cold host or start overlapping reads');
  cold.resolve();
  await open.waitFor();
  assert.ok(calls.slice(beforeOutage).every(m=>m.op==='installation'));
  assert.equal(requests,4);
  assert.equal(await p.locator('#identity code').innerText(),build);
  assert.equal(await p.locator('#error').isHidden(),true);
});
}
