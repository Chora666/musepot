// Developer-only. Run from the repository with <kit>/hatch <empty-output> --product.
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
import {verify} from '../../../../tools/space-host.mjs';

const trial=process.argv[5]==='--trial',personal=process.argv[5]==='--private';
let installations=0;
const hatch=resolve(process.argv[2]),out=resolve(process.argv[3]);
assert.equal(process.argv[4],'--product');
const {tag}=verify(hatch);
const {fixture}=await import(pathToFileURL(join(hatch,'../acceptance/mock.mjs')));
const {outputFiles}=await build({
  stdin:{contents:`import {createRoot} from 'react-dom/client';
    import {createApp} from './workbench.mjs';
    const App=createApp({musepot:args=>window.rpc(args)});
    createRoot(document.querySelector('main')).render(<App/>);`,loader:'tsx',resolveDir:join(hatch,'client/src')},
  jsx:'automatic',format:'esm',bundle:true,write:false,nodePaths:[resolve('node_modules')]
});
const css=readFileSync(join(hatch,'client/src/workbench.css'),'utf8');
mkdirSync(out);
for(const engine of [chromium,webkit]){
  const browser=await engine.launch();
  const f=fixture(join(out,engine.name()+'.sqlite'));
  try{
    let writes=0,activated=false,lostInstall=false,lostShots=false;
    const narrow=engine===webkit;
    const browserContext=await browser.newContext({locale:narrow?'en-US':'zh-CN',
      viewport:narrow?{width:375,height:812}:{width:1280,height:800},colorScheme:narrow?'light':'dark'});
    let page=await browserContext.newPage();
    const errors=[],calls=[];
    page.setDefaultTimeout(7500);
    page.on('pageerror',err=>errors.push(err.message));
    await browserContext.route('**/*',route=>{
      // WebKit also routes the local object URLs used by the video player.
      if(route.request().url().startsWith('blob:http://127.0.0.1:5188/'))return route.continue();
      if(route.request().url()!=='http://127.0.0.1:5188/')return route.abort();
      return route.fulfill({contentType:'text/html; charset=utf-8',body:
        '<!doctype html><meta charset="utf-8"><style>'+css+'</style><main></main><script type="module">'+
        outputFiles[0].text.replaceAll('</script','<\\/script')+'</script>'});
    });
    await browserContext.exposeFunction('rpc',async args=>{
      const request=JSON.parse(args.payload);
      if(request.op==='ownerCheck'){
        writes++;
        assert.deepEqual(request,{op:'ownerCheck',version:'1.0.23',build:tag,confirm:'save-owner-check'});
      }else if(request.op==='ownerInstall'){
        writes++;
        assert.equal(request.build,tag);
      }else if(personal&&request.op==='ownerPrivate'){
        assert.equal(request.build,tag);
        if(request.mode==='install-private')installations++;
      }else if((trial||personal)&&request.op==='ownerTrial'){
        if(personal)assert.equal(request.mode,'status');
        assert.equal(request.build,tag);
      }else if(activated&&request.op==='request')assert.equal(request.method,'GET');
      else assert.deepEqual(request,{op:'installation',version:'1.0.23'});
      if(personal&&process.env.MP_MEDIA_TEST&&installations){
        if(!lostInstall&&request.op==='installation'){
          lostInstall=true;
          throw Error('Simulate lost installation read');
        }
        if(!lostShots&&request.request?.method==='GET'&&request.request.path.startsWith('/api/t/shots')){
          lostShots=true;
          throw Error('Simulate lost shots read');
        }
      }
      const response=await f.act('musepot',args);
      calls.push(JSON.parse(response.result).status);
      if(narrow&&request.op==='ownerPrivate'&&request.mode==='install-private')throw Error('Lost installation reply');
      if(narrow&&['ownerCheck','ownerInstall'].includes(request.op))throw Error('Simulate lost reply');
      return response;
    });
    async function check(name,percent){
      await page.getByText(tag,{exact:true}).waitFor();
      if(percent)await page.getByText(percent,{exact:true}).waitFor();
      assert.equal(await page.locator('#mp-space').count(),0);
      assert.equal(await page.locator('#identity').evaluate(el=>el.scrollWidth<=el.clientWidth),true);
      assert.match(await page.locator('#identity div').innerText(),/7/);
      const main=page.locator('h1').locator('..');
      assert(await main.evaluate(el=>el.scrollWidth<=el.clientWidth));
      await main.evaluate(el=>el.parentElement?.scrollTo(0,0));
      await page.screenshot({path:join(out,engine.name()+'-'+name+'.png')});
    }
    await page.goto('http://127.0.0.1:5188/');
    const button=page.locator('#owner button').first();
    await button.waitFor();
    await check('empty');
    assert(await button.isDisabled());
    await page.reload();
    await button.waitFor();
    assert.equal(writes,0);
    assert.equal(f.db.prepare('select count(*) n from mp_owner_check').get().n,0);
    await page.locator('#owner input').check();
    await button.click();
    const receipt=page.locator('#owner textarea');
    await receipt.waitFor({state:'attached'});
    const firstRead=JSON.parse(await receipt.inputValue());
    assert.equal(firstRead.build,tag);
    assert.equal(firstRead.entryReady,false);
    assert.equal(firstRead.phase,'ownerChecked');
    assert.equal(firstRead.candidates.length,7);
    assert.deepEqual(firstRead.direct,[]);
    assert.deepEqual(firstRead.manual,['referenceImage','video','longVideo']);
    await page.reload();
    await receipt.waitFor({state:'attached'});
    assert.deepEqual(JSON.parse(await receipt.inputValue()),firstRead);
    assert.equal(await page.locator('#owner input').count(),0);
    await check('checked');
    if(!narrow){
      await page.context().grantPermissions(['clipboard-write','clipboard-read']);
      await button.click();
      assert.deepEqual(JSON.parse(await page.evaluate(()=>navigator.clipboard.readText())),firstRead);
      await page.evaluate(()=>navigator.clipboard.writeText('marker'));
      await page.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,
        value:{writeText:async()=>{throw Error('refused');}}}));
      await button.click();
      await page.getByText('已复制，请发回 Muse 私聊').waitFor();
      await page.evaluate(()=>{delete navigator.clipboard;});
      assert.deepEqual(JSON.parse(await page.evaluate(()=>navigator.clipboard.readText())),firstRead);
    }
    await page.evaluate(()=>{
      Object.defineProperty(navigator,'clipboard',{configurable:true,value:undefined});
      document.execCommand=()=>false;
    });
    await button.click();
    await receipt.waitFor();
    assert.equal(await receipt.evaluate(el=>el.selectionEnd-el.selectionStart===el.value.length),true);
    assert.deepEqual(JSON.parse(await receipt.inputValue()),firstRead);
    assert.equal(writes,1);
    assert.equal(f.db.prepare('select count(*) n from mp_owner_check').get().n,1);
    assert.equal(f.db.prepare('select count(*) n from mp_installation').get().n,0);
    const record=page.locator('#owner .record');
    const capture=async(seq,name)=>{
      const receipt=page.locator('#owner textarea');
      await receipt.waitFor({state:'attached'});
      await page.waitForFunction(n=>{
        const el=document.querySelector('main > div')?.shadowRoot?.querySelector('#owner textarea');
        return el&&JSON.parse(el.value).bootstrap?.seq===n;
      },seq);
      await check(name,'0%');
      const value=JSON.parse(await receipt.inputValue());
      assert.equal(value.entryReady,false);
      assert.equal(value.recordCount,seq);
      assert.equal(value.build,tag);
      assert.equal(value.rows.length,10);
      return value;
    };
    await record.click();
    const first=await capture(1,'first');
    await button.click();
    await receipt.waitFor();
    assert.deepEqual(JSON.parse(await receipt.inputValue()),first);
    await record.click();
    const second=await capture(2,'second');
    await page.close();
    page=await browserContext.newPage();
    page.setDefaultTimeout(7500);
    page.on('pageerror',err=>errors.push(err.message));
    await page.goto('http://127.0.0.1:5188/');
    const reopen=await capture(2,'reopened');
    assert.equal(await page.locator('#owner .record').count(),0);
    assert.notEqual(second.bootstrap.readId,reopen.bootstrap.readId);
    assert.equal(first.bootstrap.checkedAt,firstRead.checkedAt);
    assert.equal(second.bootstrap.hash,reopen.bootstrap.hash);
    if(!narrow){
      // Exercise an embedded page with the asynchronous API disabled by the browser.
      await page.route('http://127.0.0.1:5189/',route=>route.fulfill({contentType:'text/html',
        body:`<iframe width="720" height="740" src="http://127.0.0.1:5188/" allow="clipboard-write 'none'"></iframe>`}));
      await page.goto('http://127.0.0.1:5189/');
      const embedded=page.frameLocator('iframe');
      const field=embedded.locator('#owner textarea');
      const expected=await field.inputValue();
      assert.equal(JSON.parse(expected).bootstrap.hash,reopen.bootstrap.hash);
      assert.equal(await field.evaluate(()=>document.featurePolicy.allowsFeature('clipboard-write')),false);
      await page.evaluate(()=>navigator.clipboard.writeText('marker'));
      const copy=embedded.locator('#owner button').first();
      await copy.click();
      await embedded.getByText(/已复制|回执已选中/).waitFor();
      const automated=(await copy.innerText()).includes('已复制');
      if(automated)assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),expected);
      else assert(await field.evaluate(el=>el.selectionEnd-el.selectionStart===el.value.length));
      console.log('embedded asynchronous clipboard disabled',automated?'copied and verified':'selected');
    }
    if(personal){
      installations=0;
      await page.goto('http://127.0.0.1:5188/');
      const {exercise}=await import('../rc7/browser.mjs');
      await exercise({page,f,out,narrow,errors});
      assert.equal(installations,1);
      if(process.env.MP_MEDIA_TEST)assert(lostInstall&&lostShots);
    }
    if(trial){
      await page.goto('http://127.0.0.1:5188/');
      const {exercise}=await import('../rc5/browser.mjs');
      await exercise({page,f,out,narrow,errors,onReady:()=>{activated=true;}});
    }
    assert.equal(writes,3);
    assert.equal(f.db.prepare('select count(*) n from mp_installation').get().n,1);
    assert.equal(f.calls,0);
    writeFileSync(join(out,engine.name()+'.json'),JSON.stringify({first,second,reopen}));
    assert.deepEqual(errors,[]);
    console.log({engine:engine.name(),environment:'offline-only',tag,calls,external:0});
  }finally{f.db.close();await browser.close();}
}
