import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';

for(const engine of [chromium,webkit])test('private focus handback and read-only recovery in nested frames / '+engine.name(),async t=>{
  const {outputFiles}=await build({stdin:{resolveDir:process.cwd(),contents:`
    import {createTransport} from './prototype/space/bridge.ts';
    import {readSnapshot} from './prototype/src/transport.ts';
    const calls=[],states=[];
    let now=Date.now();
    Date.now=()=>now;
    let release,code=200;
    const transport=createTransport(async ({payload})=>{
      if(JSON.parse(payload).path==='/api/t/projects')return {result:JSON.stringify({revision:2,status:200})};
      calls.push(JSON.parse(payload));
      await new Promise(resolve=>release=resolve);
      return {result:JSON.stringify({revision:2,status:code})};
    },()=>{},true);
    const stop=transport.watch(s=>states.push(s));
    window.idle=async()=>{await transport('/api/t/projects');now+=46000;};
    Object.assign(window,{calls,states,stop,readSnapshot,finish:n=>{code=n;release()},drop:()=>dispatchEvent(new Event('offline'))});
  `},bundle:true,write:false});
  const browser=await engine.launch();
  t.after(()=>browser.close());
  const page=await browser.newPage();
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  const frame=path=>'<iframe width="540" height="340" sandbox="allow-scripts" src="/'+path+'"></iframe>';
  const content={
    '/': '<script>window.count=0;addEventListener("focus",()=>count++)</script>'+frame('middle'),
    '/middle':frame('inner'),
    '/inner':'<input value="draft"><button>Other</button><button data-host-wake id="preview"><span>View</span></button><script>'+outputFiles[0].text+'</script>'
  };
  await page.route('**/*',r=>r.fulfill({contentType:'text/html',body:content[new URL(r.request().url()).pathname]??''}));
  await page.goto('http://workspace.test/');
  const inner=page.frames().find(f=>f.url().endsWith('/inner'));
  const view=inner.locator('#preview');
  await view.click();
  await inner.evaluate(()=>drop());
  await inner.locator('input').fill('keep draft');
  await inner.locator('button:not(#preview)').click();
  await inner.evaluate(()=>document.getElementById('preview').click());
  assert.deepEqual(await inner.evaluate(()=>[calls.length,readSnapshot().length]),[0,0]);
  const before=await page.evaluate(()=>window.count);
  await view.locator('span').click();
  assert.equal(await inner.evaluate(()=>calls.length),1);
  assert.equal(await inner.evaluate(()=>document.hasFocus()),true);
  assert.equal(await inner.locator('input').inputValue(),'keep draft');
  const focus=await inner.evaluate(()=>readSnapshot()[0]);
  assert.match(focus,/^focus · (returned|ignored) · /);
  if(engine===chromium){
    assert.match(focus,/returned/);
    assert.ok(await page.evaluate(()=>window.count)>before);
    assert.equal(await inner.evaluate(()=>document.activeElement.id),'preview');
  }
  await view.press('Enter');
  assert.equal(await inner.evaluate(()=>readSnapshot().length),1);
  await inner.evaluate(()=>finish(200));
  await inner.waitForFunction(()=>states.at(-1)==='ready');
  await inner.evaluate(()=>idle());
  await view.click();
  assert.equal(await inner.evaluate(()=>calls.length),2);
  await inner.evaluate(()=>finish(200));
  await inner.waitForFunction(()=>states.at(-1)==='ready');
  // A real open preview may hand focus back after a failed probe, without
  // a second click. No synthetic click, form input or write should happen.
  await inner.evaluate(()=>{
    const dialog=document.createElement('dialog');
    dialog.innerHTML='<button id="close">Close</button><div data-await-video="true"></div>';
    document.body.append(dialog);
    dialog.showModal();
    drop();
    dispatchEvent(new Event('online'));
  });
  await inner.waitForFunction(()=>calls.length===3);
  await inner.evaluate(()=>finish(503));
  await inner.waitForFunction(()=>calls.length===4);
  assert.match(await inner.evaluate(()=>readSnapshot()[0]),/^focus · (returned|ignored) · /);
  assert.equal(await inner.evaluate(()=>document.activeElement.id),'close');
  await inner.evaluate(()=>finish(200));
  await inner.waitForFunction(()=>states.at(-1)==='ready');
  await inner.evaluate(()=>{document.querySelector('dialog').close();drop();});
  await view.press('Enter');
  await inner.evaluate(()=>finish(403));
  await inner.waitForFunction(()=>states.at(-1)==='denied');
  await view.click();
  await inner.evaluate(()=>stop());
  const calls=await inner.evaluate(()=>window.calls);
  assert.equal(calls.length,5);
  assert.ok(calls.every(q=>q.method==='GET'&&q.path==='/api/status'));
  assert.equal(await inner.evaluate(()=>readSnapshot().filter(s=>s.startsWith('focus · ')).length),4);
  assert.deepEqual(errors,[]);
});
