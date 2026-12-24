import {build} from 'esbuild';
import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {resolve,join} from 'node:path';
import {readFileSync as read} from 'node:fs';
import {createHash} from 'node:crypto';
const kit=resolve(process.argv[2]),files=resolve(kit,'..');
const {fixture}=await import(join(kit,'mock.mjs'));
const {fixture:other}=await import(join(kit,'mock.mjs')+'?second');
const bundle=await build({stdin:{contents:`import {createRoot} from 'react-dom/client';import {createApp} from './workbench.mjs';import {createElement} from 'react';const App=createApp({lab:q=>lab(q),preview:q=>preview(q)});createRoot(document.getElementById('root')).render(createElement(App));`,resolveDir:join(kit,'host/client/src')},
  nodePaths:[resolve('node_modules')],bundle:true,write:false,define:{'process.env.NODE_ENV':'"production"'}});
const browser=await chromium.launch({channel:'chrome'});
try{
let packet,digest;
for(const create of [other,fixture]){
  const f=create(),split=create===other;
  f.db.exec(read(join(kit,'host/parts.sql'),'utf8'));
  const page=await browser.newPage({locale:'zh-CN'});
  page.setDefaultTimeout(30000);
  page.on('pageerror',e=>console.log(e.message,e.stack?.slice(0,320)));
  let losePart=true,loseSave=false,loseStage=true;
  const staged=[];
  await page.addInitScript(()=>{
    const real=AbortSignal.timeout.bind(AbortSignal);
    AbortSignal.timeout=ms=>real(ms===30000||ms===60000?2200:ms);
  });
  for(const name of ['lab','preview'])await page.exposeFunction(name,async args=>{
    const v=await f.act(name,args),q=JSON.parse(args.payload||'{}');
    console.log(name,args.op||q.op,q.path||'',JSON.parse(v.result).status);
    if(q.op==='put'&&q.index===1&&losePart){losePart=false;return new Promise(()=>{});}
    if(loseSave&&q.path==='/api/takes/manual'){loseSave=false;return new Promise(()=>{});}
    if(args.op==='stage'){
      staged.push(args.part);
      if(loseStage){loseStage=false;throw Error('simulated lost staging response');}
    }
    return v;
  });
  await page.route('**/*',r=>r.request().url()==='http://localhost/'?r.fulfill({headers:{'Permissions-Policy':'clipboard-write=()'},contentType:'text/html',body:'<meta charset=utf-8><div id="root"></div><style>'+read(join(kit,'host/client/src/workbench.css'),'utf8')+'</style><script src="/app.js"></script>'}):r.request().url()==='http://localhost/app.js'?r.fulfill({contentType:'application/javascript',body:bundle.outputFiles[0].text}):r.abort());
  await page.goto('http://localhost/');
  const btn=s=>page.getByRole('button',{name:s,exact:true});
  if(split)await btn('启动并写入虚构镜头').click();
  const upload=async(mode,file,interrupt=false)=>{
    await btn(mode).click();
    const dialog=page.getByRole('dialog');
    if(mode==='导回图片'){
      await page.evaluate(()=>{
        document.addEventListener('copy',event=>{
          event.preventDefault();
          window.copiedSelection=window.getSelection().toString();
        },{once:true});
      });
      await btn('复制交接内容').click();
      await dialog.getByText('已复制交接内容').waitFor();
      assert.equal(await page.evaluate(()=>window.copiedSelection),await dialog.getByLabel('交接内容',{exact:true}).inputValue());
    }
    if(mode==='导回视频'&&!split){
      await dialog.locator('input[type=file]').evaluate(input=>{
        const files=new DataTransfer();
        files.items.add(new File([new Uint8Array(32*1024*1024+1)],'oversize.mp4',{type:'video/mp4'}));
        input.files=files.files;
        input.dispatchEvent(new Event('change',{bubbles:true}));
      });
      assert.match(await dialog.getByRole('alert').innerText(),/32 MiB.*压缩/);
      assert(await btn('保存为候选').isDisabled());
    }
    if(mode==='前片续写'){
      await dialog.getByLabel('本次提示词').fill('延续蓝色山谷');
      for(const width of [1280,390]){
        await page.setViewportSize({width,height:600});
        await page.evaluate(skin=>document.documentElement.dataset.musepot=skin,width===1280?'paper':'darkroom');
        await btn('保存前片').click();
        const download=dialog.getByRole('button',{name:'下载',exact:true});
        await download.waitFor();
        if(process.env.MANUAL_PROOF)await page.screenshot({path:join(process.env.MANUAL_PROOF,'download-'+width+'.png')});
        assert(await download.evaluate(el=>{
          const r=el.getBoundingClientRect();
          return r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth&&
            [r.top+1,r.bottom-1].every(y=>el===document.elementFromPoint(r.x+r.width/2,y));
        }),'download must be visible without focus or scrolling');
        const pending=page.waitForEvent('download');
        await download.click();
        const result=await pending;
        assert.equal(result.suggestedFilename(),'previous.mp4');
        assert.deepEqual(read(await result.path()),read(join(files,'fixture.mp4')));
      }
    }
    await dialog.locator('input[type=file]').setInputFiles(join(files,file));
    await btn('保存为候选').click();
    if(interrupt){
      await dialog.getByRole('alert').waitFor();
      console.log(await dialog.getByRole('alert').innerText());
      if(split){
        const first=losePart;
        await btn('保存为候选').click();
        if(first){
          await dialog.getByText('已确认分片 1/7').waitFor();
          if(process.env.MANUAL_PROOF)await page.screenshot({path:join(process.env.MANUAL_PROOF,'progress.png')});
          await dialog.getByText(/分片等待超时/).waitFor();
          await btn('保存为候选').click();
        }
      }
      else {
        assert.match(await dialog.getByRole('alert').innerText(),/192 KiB.*压缩|压缩.*192 KiB/);
        assert(await dialog.getByRole('alert').evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight));
        assert.equal(await dialog.locator('video').count(),1);
        await btn('取消').click();
      }
    }
    await dialog.waitFor({state:'hidden'});
    await btn('只读核对').isEnabled();
  };
  if(split){
    await upload('导回图片','fixture.jpg');
    await upload('导回视频','fixture.mp4',true);
    await upload('前片续写','next.mp4');
    await upload('导回视频','long.mp4',true);
    await btn('检查并打包').click();
    const pending=page.waitForEvent('download');
    await page.getByText('下载隔离包').click();
    packet=read(await (await pending).path());
    digest=createHash('sha256').update(JSON.parse(packet).raw).digest('hex');
    await page.getByText('迁移状态 200 '+digest).waitFor();
  }else{
    const attempt=async extra=>JSON.parse((await f.act('lab',{op:'restore',raw:JSON.parse(packet).raw,digest,...extra})).result);
    assert.equal((await attempt({digest:'0'.repeat(64)})).status,422);
    assert.equal(f.db.prepare('select count(*) as n from mp_installation').get().n,0);
    for(const label of ['恢复到空库','复核并启动预览']){
      await page.getByLabel('隔离包').setInputFiles({name:'sample.json',mimeType:'application/json',buffer:packet});
      await page.getByPlaceholder('源端 SHA-256').fill(digest);
      await btn(label).click();
      if(label==='恢复到空库'){
        await page.getByText(/操作未确认/).waitFor();
        assert.equal(f.db.prepare('select seq from mp_installation').get().seq,0);
        await btn(label).click();
      }
      await page.getByText('迁移状态 200 '+digest).waitFor();
      assert.equal(staged.length,42);
      assert.equal(new Set(staged).size,42);
      if(label==='恢复到空库'){
        assert.equal((await attempt({})).status,409);
        await page.reload();
      }
    }
  }
  console.log(await page.locator('pre').innerText());
  await page.reload();
  await btn('读回并计算摘要').click();
  await page.waitForFunction(()=>document.querySelector('pre').innerText.includes('sameShot'));
  const [info,proof]= (await page.locator('pre').innerText()).split('\n').map(s=>JSON.parse(s));
  console.log(info,proof);
  assert.equal(info.takes,4);
  assert.equal(proof.length,info.takes);
  assert.equal(info.stored,42);
  for(const [i,v] of proof.entries()){
    const data=read(join(files,['fixture.jpg','fixture.mp4','next.mp4','long.mp4'][i]));
    assert.equal(v.sha,createHash('sha256').update(data).digest('hex'));
    assert(v.manual&&v.sameShot&&!v.chosen&&v.refs.length===2&&v.refs.every(Boolean));
    if(i===2)assert(v.previous);
  }
  if(!split){
    loseSave=true;
    await btn('导回图片').click();
    const dialog=page.getByRole('dialog');
    await dialog.locator('input[type=file]').setInputFiles(join(files,'fixture.jpg'));
    await btn('保存为候选').click();
    await dialog.getByText(/提交结果未知/).waitFor();
    assert(await btn('保存为候选').isDisabled());
    await page.reload();
    await page.getByText(/"takes":5/).waitFor();
  }
  await btn('结束并封存').click();
  await page.getByText(/"state":"sealed".*"business":403/).waitFor();
  assert.equal(f.calls,0);await page.close();f.db.close();
}
}finally{await browser.close();}
