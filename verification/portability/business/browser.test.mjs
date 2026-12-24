import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
import {fixture} from './mock.mjs';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const bundle=await build({
  stdin:{contents:`import {createRoot} from "react-dom/client";
    import {App} from "./client/src/App";
    createRoot(document.querySelector("#root")).render(<App/>);`,resolveDir:import.meta.dirname,loader:'tsx'},
  jsx:'automatic',bundle:true,write:false,define:{'process.env.NODE_ENV':'"production"'},
  plugins:[{name:'fixture',setup(b){
    b.onResolve({filter:/^(@hatch\/space-sdk\/(fields|client)|\.\/api)$/},args=>({path:args.path,namespace:'mock'}));
    b.onLoad({filter:/.*/,namespace:'mock'},()=>({contents:`
      export const actionFields=()=>({start:{phrase:{}}});
      export const SafeAreaTopScrim=()=>null;
      export const api=new Proxy({},{get:(_,key)=>args=>window.rpc(key,args)});`}));
  }}]
});
for(const engine of [chromium,webkit]){
  const dir=process.argv[3]+'/'+engine.name();
  mkdirSync(dir,{recursive:true});
  const browser=await engine.launch();
  const {db,act}=fixture(dir);
  try{
    const page=await browser.newPage({viewport:{width:engine===chromium?1250:390,height:820}});
    page.setDefaultTimeout(9000);
    const calls=[];
    await page.exposeFunction('rpc',(name,args)=>{calls.push(name);return act(name,args);});
    await page.setContent('<meta charset="utf-8"><div id="root"></div>');
    await page.addScriptTag({content:bundle.outputFiles[0].text});
    await page.getByText('owner-empty').waitFor();
    assert.deepEqual(calls,['inspect']);
    assert(await page.locator('button').isDisabled());
    await page.screenshot({path:dir+'/before.png'});
    await page.locator('input').fill('启动一次后台验证');
    await page.locator('button').click();
    await page.getByText('finished',{exact:true}).waitFor();
    assert.deepEqual(calls,['inspect','start','run','inspect']);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.screenshot({path:dir+'/after.png'});
    const pending=page.waitForEvent('download');
    await page.getByText('下载隔离回执').click();
    const download=await pending;
    const {report,artifacts}=JSON.parse(readFileSync(await download.path()));
    writeFileSync(dir+'/report.json',JSON.stringify(report));
    for(const id of ['B01','B07'])writeFileSync(dir+'/'+id,Buffer.from(artifacts[id],'base64'));
    console.log(engine.name(),calls.length,Object.keys(report.results).length);
  }finally{db.close();await browser.close();}
}
