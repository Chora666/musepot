// Repository-only. Render the unmodified React component with a local RPC bridge.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
import {fixture,start,manual} from './offline.mjs';

const bundle=await build({
  stdin:{contents:`import {createRoot} from "react-dom/client";
    import {App} from "./client/src/App";
    createRoot(document.querySelector("main")).render(<App/>);`,resolveDir:import.meta.dirname,loader:'tsx'},
  jsx:'automatic',bundle:true,write:false,define:{'process.env.NODE_ENV':'"production"'},
  plugins:[{name:'fixture',setup(b){
    b.onResolve({filter:/^(@tanstack\/react-query|@hatch\/space-sdk\/(fields|client)|\.\/api)$/},
      args=>({path:args.path,namespace:'mock'}));
    b.onLoad({filter:/.*/,namespace:'mock'},()=>({resolveDir:import.meta.dirname,contents:`
      import {useState,useEffect} from "react";
      export const actionFields=()=>({startInsert:{phrase:{}}});
      export const SafeAreaTopScrim=()=>null;
      export const api=new Proxy({},{get:(_,key)=>args=>window.rpc(key,args)});
      let refresh;
      export const useQueryClient=()=>({invalidateQueries:()=>refresh()});
      export function useQuery({queryFn}){
        const [data,set]=useState(null);
        refresh=()=>queryFn().then(set);
        useEffect(()=>{refresh()},[]);
        return {data};
      }`}));
  }}]
});
for(const engine of [chromium,webkit])test(engine.name()+' actual App buttons',async t=>{
  const browser=await engine.launch();
  t.after(()=>browser.close());
  for(const [scenario,width] of [['normal',1280],['wrong-digest',390],['repeat',390],['manual',1280],['stale-manual',390]]){
    const {api,wait}=fixture(t),calls=[];
    const page=await browser.newPage({viewport:{width,height:840}});
    page.setDefaultTimeout(5000);
    await page.route('**/*',route=>route.request().url()==='https://test.invalid/'
      ? route.fulfill({contentType:'text/html',body:'<meta charset="utf-8"><style>pre{white-space:pre-wrap;overflow-wrap:anywhere;max-height:300px;overflow:auto}body{font-family:sans-serif}</style><main></main>'}) : route.abort());
    await page.exposeFunction('rpc',async(name,args)=>{
      calls.push(name);
      const result=await api[name](args);
      if(name==='readState' && result.state.tableState==='closed'){
        if(scenario==='wrong-digest') result.state.bodySha256='0'.repeat(64);
        if(scenario==='manual') throw Error('lost');
      }
      return result;
    });
    await page.clock.install();
    await page.goto('https://test.invalid/');
    await page.addScriptTag({content:bundle.outputFiles[0].text});
    const input=page.locator('#phrase');
    await input.waitFor();
    assert.deepEqual(calls,['inspect']);
    if(['repeat','stale-manual'].includes(scenario))assert((await api.startInsert(start)).ok);
    const isManual=scenario.endsWith('manual');
    await input.fill(isManual?manual.phrase:start.phrase);
    await page.getByRole('button',{name:isManual?'永久关闭测试权限':'本人启动一次'}).click();
    if(['normal','wrong-digest'].includes(scenario)){
      await page.locator('[aria-label="到期倒计时"]').waitFor();
      wait(125000);
      await page.clock.fastForward(125000);
    }
    const report=JSON.parse(await page.locator('pre').innerText());
    assert.equal(report.result,scenario==='normal'?'database-contract-observations-complete':'close-unproven');
    if(scenario==='stale-manual'){
      assert.equal(report.close.code,'stale-inspection');
      assert.equal((await api.readState({})).state.revoked,null);
    }
    if(scenario==='repeat')assert(!calls.includes('closeProbe'));
    assert.match(await page.getByRole('status').innerText(),scenario==='normal'?/运行完成/:/关闭未证实/);
    if(process.env.PROBE_SHOTS)await page.screenshot({path:process.env.PROBE_SHOTS+'/'+engine.name()+'-'+scenario+'.png',fullPage:true});
    if(scenario==='repeat'){
      await input.fill(manual.phrase);
      await page.getByRole('button',{name:'永久关闭测试权限'}).click();
      await page.getByText('已复读确认手动关闭。').waitFor();
      const last=JSON.parse(await page.locator('pre').innerText());
      assert.equal(last.result,'closed');
      assert.equal(last.previousReport.firstBlocker,'insert:already-used');
      assert.deepEqual(calls.filter(n=>n==='closeProbe'),['closeProbe']);
    }
    console.log(engine.name(),width,scenario,report.result);
    await page.close();
  }
});
