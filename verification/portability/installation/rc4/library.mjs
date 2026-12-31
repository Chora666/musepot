// Developer-only. Run from the repository with <kit>/hatch <empty-output> --product --one-click <short.mp4>.
// Slow uploads, waiting states and connection recovery in the material library.
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';

const hatch=resolve(process.argv[2]),out=resolve(process.argv[3]),clip=resolve(process.argv[6]);
const {fixture}=await import(pathToFileURL(join(hatch,'../acceptance/mock.mjs')));
const {outputFiles}=await build({stdin:{contents:`import {createRoot} from 'react-dom/client';
  import {createApp} from './workbench.mjs';
  const App=createApp({musepot:args=>window.rpc(args).then(reply=>{if(reply.dropped)throw new TypeError('network');return reply;})});
  createRoot(document.querySelector('main')).render(<App/>);`,loader:'tsx',resolveDir:join(hatch,'client/src')},
  jsx:'automatic',format:'esm',bundle:true,write:false,nodePaths:[resolve('node_modules')]});
const css=readFileSync(join(hatch,'client/src/workbench.css'),'utf8');
const wait=ms=>new Promise(done=>setTimeout(done,ms));
mkdirSync(out);
await Promise.all([chromium,webkit].map(async engine=>{
  const narrow=engine===webkit,label=(zh,en)=>narrow?en:zh;
  const stored=new Map();
  const f=fixture(join(out,engine.name()+'.sqlite'),{blobs:{
    put:async(key,bytes,o)=>{stored.set(key,{meta:{key,sizeBytes:bytes.length,contentType:o.contentType,visibility:'private'},bytes:Buffer.from(bytes)});},
    list:async()=>[...stored.values()].map(p=>p.meta),delete:async key=>stored.delete(key),
    getUrl:async key=>'./blobs/'+key,head:async key=>stored.get(key)?.meta??null}});
  const records=()=>JSON.parse(f.db.prepare('select body from mp_installation').get().body);
  let delay=0,down=false,fetched=0,onRequest=()=>{},install;
  const browser=await engine.launch();
  try{
    const context=await browser.newContext({locale:label('zh-CN','en-US'),viewport:narrow?{width:375,height:812}:{width:1280,height:800}});
    const page=await context.newPage(),errors=[];
    page.setDefaultTimeout(9000);
    page.on('pageerror',error=>errors.push(error.message));
    // The space's frame never shows the browser's own dialogs.
    page.on('dialog',dialog=>{errors.push('Native dialog: '+dialog.message());void dialog.dismiss();});
    await context.route('**/*',async route=>{
      const url=route.request().url();
      if(url.startsWith('blob:'))return route.continue();
      const part=stored.get(url.split('/blobs/')[1]);
      if(part){
        fetched++;
        await wait(delay);
        return route.fulfill({contentType:part.meta.contentType,body:part.bytes});
      }
      if(url!=='https://127.0.0.1:5188/')return route.abort();
      return route.fulfill({contentType:'text/html; charset=utf-8',body:'<!doctype html><meta charset="utf-8"><style>'+css+
        '</style><main></main><script type="module">'+outputFiles[0].text.replaceAll('</script','<\\/script')+'</script>'});
    });
    await context.exposeFunction('rpc',async args=>{
      const outer=JSON.parse(args.payload),q=outer.request??{};
      if(outer.mode==='rpc')install={...outer};
      if(down)return {dropped:true};
      await wait(q.op==='put'?delay:delay/4);
      const reply=await f.act('musepot',args);
      return await onRequest(q,JSON.parse(reply.result))??reply;
    });
    // Another view of the same workspace, or Muse, saves one change.
    const foreign=async(path,body)=>{
      const rpc=request=>f.act('musepot',{payload:JSON.stringify({...install,request})}).then(r=>JSON.parse(r.result));
      const {revision}=await rpc({op:'request',method:'GET',path:'/api/status'});
      assert.equal((await rpc({op:'request',method:'PATCH',path,body,expected:revision})).status,200);
    };
    const shot=name=>page.screenshot({path:join(out,name+'-'+(narrow?375:1280)+'.png')});
    const banner=page.locator('.mp-connection');
    const library=async()=>{
      if(narrow)await page.getByRole('button',{name:/^(Library|Materials|Assets)$/}).first().click();
      else await page.getByRole('button',{name:'素材库'}).first().click();
      await page.locator('.library-search').waitFor();
    };
    const name=page.locator('.detail-pane input.h2'),video=page.locator('.detail-pane video');
    const close=()=>page.locator('.detail-pane .btn.back, .detail-pane .desk-only').filter({visible:true}).first().click();
    await page.goto('https://127.0.0.1:5188/');
    await page.getByRole('button',{name:label('安装并进入私人工作台','Install and open private workspace'),exact:true}).click();
    await page.getByRole('button',{name:label('快速创作','Quick start'),exact:true}).waitFor();
    await library();
    await page.locator('.page-actions .btn.primary').click();
    await page.locator('.menu button').first().click();
    await page.locator('.asset-add-file').waitFor();

    // The chosen file and its progress appear at once and survive leaving the detail.
    delay=1000;
    const upload=page.locator('.asset-upload');
    const start=performance.now();
    await page.locator('.detail-pane input[type=file]').setInputFiles(clip);
    await upload.waitFor();
    assert(performance.now()-start<900,'the upload must be visible before its first reply');
    await page.waitForFunction(()=>document.querySelector('.asset-upload progress')?.value>0);
    await shot('library-upload');
    await close();
    await page.locator('.list-open').first().click();
    assert(await upload.locator('progress').evaluate(el=>el.value>0));

    // Naming the material while the file details are read must not leave an empty area.
    let typed=false;
    onRequest=async q=>{
      if(q.method!=='GET'||!/^\/api\/t\/files\/[a-f0-9]{16}$/.test(q.path)||typed)return;
      typed=true;
      await name.fill('我的素材');
      await wait(1800);
    };
    await video.waitFor({timeout:20000});
    await page.waitForFunction(()=>document.querySelector('.detail-pane video')?.readyState>=1);
    assert(typed);
    assert.equal(fetched,0,'a file sent from this page is shown without fetching it back');
    assert.equal(await upload.count(),0);
    onRequest=()=>{};
    delay=0;
    const asset=()=>records().find(r=>r.kind==='assets').value;
    for(let i=0;i<30&&asset().title!=='我的素材';i++)await wait(100);
    assert.equal(asset().title,'我的素材');
    assert.equal(asset().files.length,1);

    // A cold open says it is loading until the player has something to show.
    await page.reload();
    await page.getByRole('button',{name:label('快速创作','Quick start'),exact:true}).waitFor();
    await library();
    delay=1200;
    await page.locator('.list-open').first().click();
    const loading=page.locator('.detail-pane .asset-wait');
    await loading.filter({hasText:'%'}).waitFor();
    await shot('library-loading');
    await page.waitForFunction(()=>document.querySelector('.detail-pane video')?.readyState>=1);
    await loading.waitFor({state:'detached'});
    assert(fetched>0);
    delay=0;

    // A short drop stays quiet. A long one is announced and clears itself.
    down=true;
    let seen=false;
    const watching=(async()=>{for(let i=0;i<20;i++){seen||=await banner.count()>0;await wait(100);}})();
    const wake=()=>page.evaluate(()=>{window.dispatchEvent(new Event('offline'));window.dispatchEvent(new Event('online'));});
    await wake();
    await wait(700);
    down=false;
    await watching;
    assert.equal(seen,false,'a two second recovery must not raise the banner');
    down=true;
    await wake();
    await banner.waitFor({timeout:6000});
    down=false;
    await banner.waitFor({state:'detached',timeout:20000});

    // Someone else's save is followed quietly and shown.
    const id=asset().id,path='/api/t/assets/'+id;
    await foreign(path,{body:'另一处写入'});
    await wake();
    await page.waitForFunction(()=>document.querySelector('.detail-pane textarea')?.value==='另一处写入');
    assert.equal(await banner.count(),0);

    // Our own save lands while its receipt is lost, as when the page is left.
    let lost=0;
    onRequest=q=>q.method==='PATCH'&&!lost++?{dropped:true}:undefined;
    await name.fill('离开前保存');
    for(let i=0;i<40&&!lost;i++)await wait(100);
    await wait(2500);
    onRequest=()=>{};
    assert.equal(asset().title,'离开前保存');
    assert.equal(lost,1,'a landed save is never sent again');
    assert.equal(await banner.count(),0);
    assert.equal(await page.getByText(label('保存失败','Save failed')).count(),0);
    await name.fill('继续编辑');
    for(let i=0;i<40&&asset().title!=='继续编辑';i++)await wait(100);
    assert.equal(asset().title,'继续编辑');

    // Both sides changed the same field: stop, keep the local text and ask.
    down=true;
    await name.fill('本机文字');
    await foreign(path,{title:'别处文字'});
    await wait(900);
    down=false;
    await wake();
    await banner.filter({hasText:label('版本已变化','Version changed')}).waitFor({timeout:20000});
    assert.equal(await name.inputValue(),'本机文字');
    assert.equal(asset().title,'别处文字');
    await shot('library-conflict');
    // Giving up the local text and checking again is enough. No reopening.
    await page.getByRole('button',{name:label('查看草稿','View drafts')}).click();
    const discard=label('放弃本机草稿','Discard draft');
    await page.getByRole('button',{name:discard}).click();
    await shot('library-discard');
    await page.getByRole('dialog',{name:discard}).getByRole('button',{name:discard}).click();
    await banner.getByRole('button').click();
    await banner.waitFor({state:'detached'});
    await page.waitForFunction(()=>document.querySelector('.detail-pane input.h2')?.value==='别处文字');
    assert.deepEqual(errors,[]);
    console.log(engine.name(),{upload:true,overlap:true,local:true,loading:true,quiet:true,followed:true,receipt:true,conflict:true});
  }catch(error){
    for(const page of browser.contexts().flatMap(c=>c.pages()))await page.screenshot({path:join(out,engine.name()+'-failed.png')});
    throw error;
  }finally{await browser.close();}
}));
