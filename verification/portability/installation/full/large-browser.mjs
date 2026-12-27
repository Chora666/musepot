import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {chromium} from 'playwright';
import {mkdirSync,writeFileSync,readFileSync as read} from 'node:fs';
import {resolve,join} from 'node:path';

const kit=resolve(process.argv[2]),dir=join(kit,'host/client/src');
const out=resolve(process.argv[3]);
mkdirSync(out);
mkdirSync(join(out,'backend'));
const save=(name,data)=>writeFileSync(join(out,name+'.json'),JSON.stringify(data),{flag:'wx',mode:0o600});
const bundle=await build({stdin:{contents:`import {createRoot} from 'react-dom/client';import App from './App.tsx';import {createElement} from 'react';createRoot(document.getElementById('root')).render(createElement(App));`,resolveDir:dir},
  jsx:'automatic',nodePaths:[resolve('node_modules')],bundle:true,write:false,loader:{'.css':'empty'},
  define:{'process.env.NODE_ENV':'"production"'},plugins:[{name:'rpc',setup(b){
    b.onResolve({filter:/^(\.\/api|@hatch\/space-sdk\/client)$/},()=>({path:'sdk',namespace:'mock'}));
    b.onLoad({filter:/.*/,namespace:'mock'},()=>({contents:'export const api=new Proxy({},{get:(_,key)=>args=>window.rpc(key,args)});export const createActionClient=()=>api;'}));
  }}]});
const browser=await chromium.launch({channel:'chrome'});
let packet,digest;
try{
  for(const source of [true,false]){
    const {fixture}=await import(join(kit,'mock.mjs')+(source?'':'?second'));
    const f=fixture();
    assert.equal(f.db.prepare('SELECT count(*) AS n FROM mp_transfer_parts').get().n,0);
    const page=await browser.newPage({locale:'zh-CN'});
    page.on('pageerror',e=>console.error(e.message));
    let stages=0;
    await page.exposeFunction('rpc',async(name,args)=>{
      const result=await f.act(name,args);
      if(args.op==='stage'&&++stages===10&&!source)throw Error('lost ack');
      return result;
    });
    await page.route('**/*',r=>r.request().url()==='http://localhost/'?r.fulfill({contentType:'text/html',body:'<meta charset=utf-8><div id="root"></div><style>'+read(join(dir,'workbench.css'),'utf8')+'</style><script src="/app.js"></script>'}):r.request().url()==='http://localhost/app.js'?r.fulfill({contentType:'application/javascript',body:bundle.outputFiles[0].text}):r.abort());
    await page.goto('http://localhost/');
    const button=name=>page.getByRole('button',{name,exact:true});
    const run=async name=>{
      await button(name).click();
      await button(name).and(page.locator(':enabled')).waitFor({timeout:90000});
      return JSON.parse(await page.getByLabel('脱敏回执').inputValue());
    };
    const inspect=()=>run('读取验收状态');
    const side=source?'source':'target';
    save(source?'source0':'target0a',await inspect());
    save(side+'init',await run('初始化安装账本'));
    save(side+'1',await inspect());
    const upload=async()=>{
      await page.getByLabel('迁移文件').setInputFiles(source?kit+'.input.json':packet);
      if(!source)await page.getByPlaceholder('源端清单 SHA-256').fill(digest);
      return run('导入或复核');
    };
    if(!source){
      assert.equal((await upload()).interrupted,true);
      await page.reload();
      assert.equal((await inspect()).parts,10);
    }
    const result=await upload();
    assert.equal(result.skipped,source?0:10);
    save(source?'seed':'import',result);
    save(side+'2',await inspect());
    assert.equal(stages,41);
    await page.reload();
    const status=await inspect();
    save(source?'sourcereopen':'reopen',status);
    assert.deepEqual([status.stats.bytes,status.seq,status.snapshot.recordCount,status.officialBusiness],[4984785,1,3,403]);
    await button('查看正式安装页').click();
    await button('返回迁移核验').waitFor();
    await button('返回迁移核验').click();
    const dl=page.waitForEvent('download');
    const summary=await run('下载迁移包');
    save(side+'-export-digest',summary);
    const buffer=read(await (await dl).path());
    writeFileSync(join(out,side+'-export.json'),buffer);
    if(source){
      digest=summary.sha256;
      packet={name:'pair.json',mimeType:'application/json',buffer};
    }else{
      assert.equal(result.sha256,digest);
      await page.getByLabel('迁移文件').setInputFiles(packet);
      await page.getByPlaceholder('源端清单 SHA-256').fill(digest);
      save('replay',await run('验证重放拒绝'));
      save('postreplay',await inspect());
      save('suite',await run('运行隔离验收'));
      const artifacts=await run('读取后台原件');
      assert.equal(Object.keys(artifacts.report.results).length,16);
      save('artifacts',artifacts);
      save('backend/report',artifacts.report);
      for(const id of ['B01','B07'])
        writeFileSync(join(out,'backend',id),Buffer.from(artifacts.parts[id].join(''),'base64'));
    }
    save(side+'seal',await run('封存迁移实验'));
    await page.reload();
    save(source?'sourcefinal':'targetfinala',await inspect());
    assert.equal(f.calls,0);
    console.log({source,stages,bytes:status.stats.bytes,skipped:result.skipped,external:f.calls});
    await page.close();
    f.db.close();
  }
}finally{await browser.close();}
