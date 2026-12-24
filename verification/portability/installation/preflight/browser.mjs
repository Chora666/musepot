// Local-only browser with a simulated SDK. Never attach to a user's live space.
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
import assert from 'node:assert/strict';
import {mkdirSync,writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {fixture} from '../../workbench/mock.mjs';
const folder=resolve(process.argv[3]);
mkdirSync(folder);
const app=await build({stdin:{contents:'import {createRoot} from "react-dom/client";import App from "./App";createRoot(document.querySelector("main")).render(<App/>);',
  resolveDir:resolve(process.argv[2],'host/client/src'),loader:'tsx'},
  jsx:'automatic',bundle:true,write:false,define:{'process.env.NODE_ENV':'"production"'},
  nodePaths:[resolve(import.meta.dirname,'../../../../node_modules')],
  plugins:[{name:'mock',setup(b){
    b.onResolve({filter:/^\.\/api$/},()=>({path:'host',namespace:'mock'}));
    b.onLoad({filter:/.*/,namespace:'mock'},()=>({contents:'export const api=new Proxy({},{get:(_,key)=>args=>window.rpc(key,args)});'}));
  }}]});
for(const engine of [chromium,webkit]){
  const browser=await engine.launch();
  const f=fixture();
  try{
    const page=await browser.newPage({viewport:{width:engine===chromium?1200:390,height:820}});
    const blocked=[];
    await page.route('**/*',r=>{blocked.push(r.request().resourceType());return r.abort();});
    let call;
    await page.exposeFunction('rpc',(action,input)=>call(action,input));
    for(const mode of ['audit','first','reopen','lost']){
      const calls=[];
      await page.goto('about:blank');
      call=async(action,input)=>{
        calls.push(action);
        if(mode==='lost'&&action==='putChunk')throw Error('offline test');
        return f.act(action,input,mode==='audit'?null:undefined);
      };
      await page.setContent('<main></main>');
      await page.addScriptTag({content:app.outputFiles[0].text});
      await page.getByRole('button',{name:'执行只读核对'}).click();
      const raw=await page.getByLabel('脱敏回执').inputValue();
      if(mode==='audit'){
        assert.equal(JSON.parse(raw).state,'owner-required');
        assert.deepEqual(calls,['inspect']);
        assert.equal(f.queries,0);
      }else if(mode==='lost'){
        assert.match(raw,/证据不完整/);
        assert.deepEqual(calls,['inspect','begin','putChunk']);
      }else{
        assert.deepEqual(calls,['inspect','begin','putChunk','commit','read','export','audit','inspect']);
        writeFileSync(join(folder,engine.name()+'-'+mode+'.json'),raw);
      }
    }
    assert.equal(f.calls,0);
    assert.deepEqual(blocked,[]);
    assert.equal(f.db.prepare('select count(*) as n from mp_installation').get().n,0);
    console.log(engine.name(),'offline only: no viewer, owner, reopened, interrupted, zero rows');
  }finally{f.db.close();await browser.close();}
}
