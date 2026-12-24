// Developer-only. Run from the repository with <kit>/hatch <empty-output> --product.
import assert from 'node:assert/strict';
import {mkdirSync,readFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
import {verify} from '../../../../tools/space-host.mjs';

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
    const host=await f.installer();
    const narrow=engine===webkit;
    const page=await browser.newPage({locale:narrow?'en-US':'zh-CN',
      viewport:narrow?{width:375,height:812}:{width:1280,height:800},colorScheme:narrow?'light':'dark'});
    const errors=[],calls=[];
    page.setDefaultTimeout(7500);
    page.on('pageerror',err=>errors.push(err.message));
    await page.route('**/*',route=>{
      if(route.request().url()!=='http://127.0.0.1:5188/')return route.abort();
      return route.fulfill({contentType:'text/html; charset=utf-8',body:
        '<!doctype html><meta charset="utf-8"><style>'+css+'</style><main></main><script type="module">'+
        outputFiles[0].text.replaceAll('</script','<\\/script')+'</script>'});
    });
    await page.exposeFunction('rpc',async args=>{
      const request=JSON.parse(args.payload);
      assert.deepEqual(request,{op:'installation',version:host.scope.version});
      const response=await f.act('musepot',args);
      calls.push(JSON.parse(response.result).status);
      return response;
    });
    async function check(name,percent){
      await page.getByText(tag,{exact:true}).waitFor();
      await page.getByText(percent,{exact:true}).waitFor();
      assert.equal(await page.locator('#mp-space').count(),0);
      assert.equal(await page.locator('#identity').evaluate(el=>el.scrollWidth<=el.clientWidth),true);
      assert.match(await page.locator('#identity div').innerText(),/7/);
      await page.locator('#identity').scrollIntoViewIfNeeded();
      await page.screenshot({path:join(out,engine.name()+'-'+name+'.png')});
    }
    await page.goto('http://127.0.0.1:5188/');
    await check('empty','—');
    assert.equal(await host.load(),null);
    const event=step=>({step,item:'阶段结论',result:'通过',at:new Date().toISOString(),
      counts:'1/1',next:'continue',evidence:'offline only'});
    const progress=[event('0')];
    const grant={...host.scope,permission:'installationSync',verified:true};
    const submit=previous=>host.syncReport(grant,{...host.scope,progress},previous,'installing');
    const first=await submit(null);
    assert.equal(first.snapshot.recordCount,1);
    await check('first','10%');
    progress.push(event('1.1'));
    const second=await submit(first.data);
    assert.equal(second.snapshot.recordCount,2);
    assert.equal(second.snapshot.entryReady,false);
    await page.reload();
    await check('reopened','20%');
    assert.equal(f.calls,0);
    assert.deepEqual(errors,[]);
    console.log({engine:engine.name(),environment:'offline-only',tag,calls,external:0});
  }finally{f.db.close();await browser.close();}
}
