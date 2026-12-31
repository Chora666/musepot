import test from 'node:test';
import assert from 'node:assert/strict';
import {cpSync,mkdtempSync,readFileSync,rmSync,writeFileSync,appendFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';
import {stripTypeScriptTypes} from 'node:module';
import {createHash} from 'node:crypto';
import {stage,sources} from '../tools/space-source.mjs';
import {buildHost,configurePrivate,verify,verifyCompiled,measure} from '../tools/space-host.mjs';
import {steps} from '../prototype/install/progress.mjs';
import {transformSync} from 'esbuild';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

test('host client typechecks against fetch with the Bun preconnect property',t=>{
  const dir=mkdtempSync(join(tmpdir(),'mp-sdk-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  cpSync('prototype/install/hatch/client.tsx',join(dir,'App.tsx'));
  cpSync('prototype/install/hatch/workbench.d.mts',join(dir,'workbench.d.mts'));
  writeFileSync(join(dir,'host.d.ts'),`
    declare namespace fetch { function preconnect(url: string | URL): void }
    declare module "react" { export type ComponentType = () => unknown }
    declare module "*server/src/actions" { export const Actions:{musepot:unknown} }
    declare module "*api" { export const api:Client }
    interface Client { musepot(input:{payload:string}):Promise<{result:string}> }
    declare module "@hatch/space-sdk/client" {
      export function createActionClient<T>(options:{fetch:typeof globalThis.fetch}):Client
    }`);
  execFileSync(process.execPath,[fileURLToPath(new URL('../node_modules/typescript/bin/tsc',import.meta.url)),
    '--noEmit','--strict','--noUncheckedIndexedAccess','--verbatimModuleSyntax','--noUnusedParameters',
    '--module','esnext','--moduleResolution','bundler','--target','es2022','App.tsx','host.d.ts'],{cwd:dir,stdio:'inherit'});
});

test('private client cancels only the stalled SDK request and preserves the SDK envelope',async()=>{
  const {code}=transformSync(readFileSync('prototype/install/hatch/client.tsx','utf8'),{loader:'tsx',format:'cjs'});
  const sent=[],pending=[];
  const modules={
    './api':{api:{musepot:(...args)=>args}},
    './workbench.mjs':{createApp:api=>api},
    './workbench.css':{},
    '@hatch/space-sdk/client':{createActionClient:({fetch})=>({async musepot(input){
      assert.equal(fetch.preconnect,host.fetch.preconnect);
      const actionCallId=crypto.randomUUID();
      const url='/actions/musepot';
      const init={method:'POST',headers:{'x-request-id':actionCallId},body:JSON.stringify({input,actionCallId})};
      sent.push(structuredClone({url,...init}));
      return (await fetch(url,init)).json();
    }})}
  };
  const host={fetch:(url,init)=>new Promise((resolve,reject)=>{
    pending.push({url,...init,resolve});
    init.signal.addEventListener('abort',()=>reject(init.signal.reason),{once:true});
  })};
  Object.defineProperty(host.fetch,'preconnect',{value:()=>assert.fail('unexpected preconnect')});
  const mod={};
  new Function('module','require','fetch','window','globalThis',code)(mod,id=>modules[id],host.fetch,host,host);
  const app=mod.exports.default;
  const first=new AbortController(),second=new AbortController();
  const a=app.musepot({payload:'a'},first.signal);
  const b=app.musepot({payload:'b'},second.signal);
  assert.deepEqual(await app.musepot({payload:'plain'}),[{payload:'plain'}]);
  assert.equal(pending.length,2);
  assert.deepEqual(pending.map(({signal,resolve,...request})=>request),sent);
  assert.deepEqual(pending.map(r=>JSON.parse(r.body).input.payload),['a','b']);
  const cancelled=assert.rejects(a,{name:'AbortError'});
  first.abort();
  assert(pending[0].signal.aborted&&!pending[1].signal.aborted);
  pending[1].resolve(Response.json({result:'ok'}));
  await cancelled;
  assert.deepEqual(await b,{result:'ok'});
  assert.equal(pending.length,2);
});

// Real adapter queries and compiled core, with local SDK and SQL binding substitutes only.
function sql(parts,...args){
  const values=[];
  let text=parts[0];
  args.forEach((v,i)=>{
    if(v?.values&&typeof v.text==='string'){text+=v.text;values.push(...v.values);}
    else{text+='?';values.push(v);}
    text+=parts[i+1];
  });
  return {text,values};
}
test('MP-084 private first open and read-only reentry on a configured Hatch build',async t=>{
  const {chromium,webkit}=await import('playwright');
  const {build}=await import('esbuild');
  const dir=mkdtempSync(join(tmpdir(),'mp-first-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const kit=join(dir,'hatch'),host=join(dir,'mounted'),client=join(host,'client/src');
  const {tag,revision}=await buildHost(kit);
  cpSync(kit,host,{recursive:true});
  configurePrivate(host,kit,'offline');
  const server=join(host,'server/src');
  const core=await import(join(server,'core.mjs'));
  const ts=['target.ts','adapter.ts','actions.ts'].map(f=>stripTypeScriptTypes(readFileSync(join(server,f),'utf8'))
    .replace(/^import .*;$/gm,'').replace(/^export /gm,'')).join('\n');
  const z=new Proxy(()=>{}, {get:()=>z,apply:()=>z});
  const lookups=[];
  const [major,minor,patch]=revision.split('.');
  const newer=offset=>'v'+[major,minor,Number(patch)+offset].join('.');
  let available=newer(1),offline=false,invalid=false,hold;
  const refresh=async(ctx,key,opts)=>{
    assert.equal(key,'musepot-release');
    assert.equal(opts.timeoutMs,10000);
    await opts.save(await opts.fetch(AbortSignal.timeout(opts.timeoutMs)));
  };
  const lookup=async(url,options)=>{
    lookups.push([url,options]);
    if(hold)await hold;
    if(offline)throw Error('offline');
    return Response.json({
      tag_name:available,html_url:'https://github.com/Chora666/musepot/releases/tag/'+available,
      assets:[{name:'MusePot-'+available+'.zip',state:'uploaded',size:10,digest:'sha256:'+'1'.repeat(64)}],
      draft:false,prerelease:invalid
    });
  };
  const actions=new Function('defineAction','z','sql','refreshData','fetch',...Object.keys(core),ts+'\nreturn Actions;')
    (a=>a,z,sql,refresh,lookup,...Object.values(core));
  const {outputFiles}=await build({
    stdin:{contents:`import {createRoot} from 'react-dom/client';
      import {createApp} from './workbench.mjs';
      const App=createApp({musepot:args=>window.rpc(args)});
      createRoot(document.querySelector('main')).render(<App/>);`,loader:'tsx',resolveDir:client},
    bundle:true,jsx:'automatic',format:'esm',write:false,nodePaths:[join(process.cwd(),'node_modules')]
  });
  const html='<!doctype html><meta charset="utf-8"><style>'+readFileSync(join(client,'workbench.css'),'utf8')+
    '</style><main></main><script type="module">'+outputFiles[0].text.replaceAll('</script','<\\/script')+'</script>';
  for(const [engine,width] of [[chromium,1280],[webkit,390]]){
    const db=new DatabaseSync(':memory:');
    t.after(()=>db.close());
    db.exec(readFileSync(join(host,'schema.sql'),'utf8'));
    const browser=await engine.launch();
    t.after(()=>browser.close());
    const p=await browser.newPage({locale:'zh-CN',viewport:{width,height:844}});
    p.setDefaultTimeout(9000);
    lookups.length=0;
    available=newer(1);
    const writes=[],errors=[],external=[],sent=[];
    const still=readFileSync('prototype/tests/media/1.jpg');
    const movie=join(dir,'fixture-'+width+'.mp4');
    execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=blue:s=160x90:r=24:d=8','-pix_fmt','yuv420p',movie]);
    const files=new Map();
    const blobs={
      head:async key=>files.get(key)?.meta??null,
      getUrl:async key=>'./blobs/'+key,
      put:async(key,data,{contentType})=>files.set(key,{data:Buffer.from(data),
        meta:{key,sizeBytes:data.length,contentType,visibility:'private'}}),
      // The narrow page keeps the older host, which cannot list or remove files.
      ...(engine===chromium&&{list:async()=>[...files.values()].map(f=>f.meta),delete:async key=>files.delete(key)})
    };
    let complete=false,ownerCtx;
    const tool={generate_media:async(prompt,{key})=>{
      sent.push(prompt);
      await blobs.put(key,still,{contentType:'image/jpeg'});
      return {blobKey:key,contentType:'image/jpeg',bytes:still.length};
    }};
    const agent={
      spawnTask:async message=>{sent.push(message);return {ok:true,taskId:'fixture'};},
      status:async taskId=>({taskId,status:complete?'completed':'running',returnContractStatus:'satisfied',completedAction:'returnmedia'})
    };
    await p.addInitScript(()=>{
      Object.defineProperty(navigator,'locks',{get(){throw Error('locks unavailable');}});
      Object.defineProperty(window,'localStorage',{get(){throw Error('storage unavailable');}});
    });
    p.on('pageerror',err=>errors.push(err.message));
    // WebKit's catch-all interception also blocks local video object URLs.
    await p.route(/^https?:\/\//,route=>{
      if(route.request().url()==='https://localhost/')return route.fulfill({contentType:'text/html',body:html});
      const blob=files.get(route.request().url().split('/blobs/')[1]);
      if(blob)return route.fulfill({contentType:blob.meta.contentType,body:blob.data});
      external.push(route.request().url());
      return route.abort();
    });
    const prompts=[],plans=[],previews=[];
    const inference={complete:async(prompt,options)=>{
      previews.push(options.images);
      prompts.push(JSON.parse(prompt));
      return plans.shift()??{text:'灯塔在海面亮起。'};
    }};
    let readCanvas;
    let viewer,loseReply=true;
    let auth;
    const rpc=async args=>{
      const q=JSON.parse(args.payload);
      if(q.mode==='install-private')auth=q;
      if(q.request?.path?.startsWith('/api/t/canvases/'))await readCanvas;
      const ctx={viewer,inference,tool,agent,blobs,slug:'offline',invocationId:crypto.randomUUID(),db:()=>({all:async({text,values})=>{
        if(!text.trimStart().startsWith('SELECT'))writes.push(q.mode??q.op);
        return db.prepare(text).all(...values);
      }})};
      ownerCtx=ctx;
      const response=await actions.musepot.handler(ctx,args);
      if(q.op==='ownerCheck'&&loseReply){loseReply=false;throw Error('Lost check response');}
      return response;
    };
    await p.exposeFunction('rpc',rpc);
    const button=name=>p.getByRole('button',{name,exact:true});
    const details=button('安装详情');
    const fullHeight=async()=>{
      await button('快速创作').waitFor();
      assert.equal(await p.locator('.mp-trial').count(),0);
      assert.equal(await p.locator('#mp-space .app').evaluate(el=>{
        const rect=el.getBoundingClientRect();
        return rect.top===0&&Math.abs(rect.height-innerHeight)<1&&document.documentElement.scrollWidth<=innerWidth;
      }),true);
      assert.equal(await details.count(),0);
      assert.equal(await button('读取记录').count(),0);
    };
    await p.goto('https://localhost/');
    await p.getByText('重新连接',{exact:true}).waitFor();
    assert.deepEqual(writes,[]);
    viewer={source:'local',authenticated:true,isOwner:true,userId:'test',ownerUserId:'test',spaceSlug:'offline'};
    db.exec('SAVEPOINT missing');
    await p.reload();
    await p.getByText(/安装尚未确认/).waitFor();
    await p.reload();
    await p.getByText('已读回自检记录',{exact:true}).waitFor();
    assert.deepEqual(writes,['ownerCheck']);
    db.exec('ROLLBACK TO missing; RELEASE missing');
    writes.length=0;
    await p.reload();
    await fullHeight();
    assert.deepEqual(writes,['ownerCheck','ownerInstall','ownerInstall','install-private']);
    const row=()=>db.prepare('SELECT * FROM mp_installation').get();
    const before=row();
    assert.equal(before.state,'private');
    assert.equal(before.delivery,null);
    assert.equal(before.seq,0);
    assert.equal(JSON.parse(before.ledger).seq,2);
    await p.reload();
    await fullHeight();
    assert.equal(await p.locator('#owner').count(),0);
    if(process.env.MP_PRIVATE_SHOTS)await p.screenshot({path:join(process.env.MP_PRIVATE_SHOTS,'workspace-'+width+'.png')});
    const about=button('关于');
    await about.click();
    await details.waitFor();
    if(process.env.MP_PRIVATE_SHOTS)await p.screenshot({animations:'disabled',path:join(process.env.MP_PRIVATE_SHOTS,'about-'+width+'.png')});
    const log=button('读取记录');
    await log.click();
    await p.locator('.about-content pre').waitFor();
    assert.equal(await p.locator('.about-content').evaluate(el=>el.scrollWidth<=el.clientWidth),true);
    await log.click();
    assert.equal(await p.locator('.about-content pre').count(),0);
    await button('关闭').click();
    await fullHeight();
    await about.click();
    await details.click();
    await p.getByText('私人工作台已安装',{exact:true}).waitFor();
    assert.equal(await p.locator('#identity code').innerText(),tag);
    assert.ok(await p.locator('#percent').isHidden());
    assert.ok(await p.locator('details > ol').isHidden());
    if(process.env.MP_PRIVATE_SHOTS)await p.screenshot({path:join(process.env.MP_PRIVATE_SHOTS,'details-'+width+'.png')});
    await p.getByRole('button',{name:'进入私人工作台',exact:true}).click();
    await fullHeight();
    assert.deepEqual(row(),before);
    assert.equal(writes.length,4);
    assert.deepEqual(errors,[]);
    assert.deepEqual(external,[]);

    // The host can discard storage on every navigation and refuse Web Locks.
    assert.equal(lookups.length,0);
    await about.click();
    const daily=p.getByRole('checkbox',{name:'前台每日检查'});
    await daily.click();
    await p.getByText('发现新版本 '+newer(1),{exact:true}).waitFor();
    assert.equal(lookups.length,1);
    const [url,opts]=lookups[0];
    assert.equal(url,'https://api.github.com/repos/Chora666/musepot/releases/latest');
    assert.equal(opts.credentials,'omit');
    assert.equal(opts.referrerPolicy,'no-referrer');
    assert.equal(opts.redirect,'error');
    assert.deepEqual(Object.keys(opts.headers).sort(),['Accept','User-Agent']);
    assert.ok(opts.signal instanceof AbortSignal);
    assert.equal(opts.body,undefined);
    if(process.env.MP_PRIVATE_SHOTS)await p.screenshot({animations:'disabled',path:join(process.env.MP_PRIVATE_SHOTS,'updates-'+width+'.png')});
    await p.reload();
    await fullHeight();
    await about.click();
    await p.getByText('发现新版本 '+newer(1),{exact:true}).waitFor();
    assert.equal(await daily.isChecked(),true);
    assert.equal(lookups.length,1);
    const due=()=>{
      const pref=JSON.parse(row().service_receipt);
      pref.attempt-=86401;
      pref.checked=pref.attempt;
      db.prepare('UPDATE mp_installation SET service_receipt=?').run(JSON.stringify(pref));
    };
    due();
    available=newer(2);
    await p.reload();
    await fullHeight();
    await about.click();
    await p.getByText('发现新版本 '+newer(2),{exact:true}).waitFor();
    assert.equal(lookups.length,2);
    await daily.click();
    await p.locator('.mp-updates input:enabled:not(:checked)').waitFor();
    assert.equal(row().service_receipt,null);
    await p.reload();
    await fullHeight();
    await about.click();
    assert.equal(await daily.isChecked(),false);
    assert.equal(lookups.length,2);
    offline=true;
    await button('检查更新').click();
    await p.getByText(/未能核实最新版本/).waitFor();
    assert.equal(await p.getByRole('link',{name:'查看 GitHub 正式版'}).getAttribute('href'),'https://github.com/Chora666/musepot/releases/latest');
    offline=false;
    available='v'+revision;
    await button('检查更新').click();
    await p.getByText('已是最新正式版',{exact:true}).waitFor();
    invalid=true;
    await button('检查更新').click();
    await p.getByText(/未能核实最新版本/).waitFor();
    assert.equal(JSON.parse(row().service_receipt).latest,revision);
    invalid=false;
    const run=async(mode,extra={})=>JSON.parse((await rpc({payload:JSON.stringify({...auth,mode,...extra})})).result);
    assert.equal((await run('updates-check',{url:'wrong'})).status,403);
    assert.equal((await run('updates-on',{hash:'wrong'})).status,403);
    const initial=lookups.length;
    assert.equal((await run('updates-auto')).data.daily,false);
    assert.equal((await run('updates-on')).data.daily,true);
    due();
    let release;
    hold=new Promise(r=>release=r);
    const checking=run('updates-auto');
    await new Promise(r=>setImmediate(r));
    assert.equal((await run('updates-auto')).data.running,true);
    assert.equal(lookups.length,initial+1);
    assert.equal((await run('updates-off')).data.daily,false);
    release();
    assert.equal((await checking).data.daily,false);
    hold=undefined;
    assert.deepEqual(row(),before);
    db.prepare("UPDATE mp_installation SET service_receipt='{}'").run();
    assert.notEqual((await run('updates-on')).status,200);
    assert.equal(row().service_receipt,'{}');
    assert.equal(writes.filter(w=>!w.startsWith('updates-')).length,4);
    assert.ok(writes.some(w=>w==='updates-on'));

    db.prepare('UPDATE mp_installation SET service_receipt=NULL').run();
    await p.reload();
    await fullHeight();
    const shot=async name=>{
      if(process.env.MP_PRIVATE_SHOTS)await p.screenshot({animations:'disabled',path:join(process.env.MP_PRIVATE_SHOTS,name+'-'+width+'.png')});
    };
    let releaseCanvas;
    readCanvas=new Promise(resolve=>{releaseCanvas=resolve;});
    try{
      await button('快速创作').click();
      await p.getByText('打开画布 · 1 / 3',{exact:true}).waitFor();
      await shot('opening');
    }finally{releaseCanvas();}
    await p.locator('.canvas-frame').waitFor();
    await button('问 Muse').click();
    const pane=p.locator('.muse-panel,.muse-sheet');
    const question='写一句灯塔的场景描述';
    await pane.getByRole('textbox',{name:'问 Muse'}).fill(question);
    assert.equal(await pane.locator('.muse-voice,.muse-mode').count(),0);
    assert.equal(prompts.length,0);
    await pane.getByRole('button',{name:'发送'}).click();
    await pane.getByText('灯塔在海面亮起。').waitFor();
    assert.equal(prompts.length,1);
    assert.equal(prompts[0].canvas.title,'画布1');
    assert.equal(prompts[0].question,question);
    await shot('chat');
    await p.reload();
    await button('问 Muse').click();
    await pane.getByRole('button',{name:'对话列表'}).click();
    await pane.locator('.mh-row').filter({hasText:question}).click();
    await pane.getByText('灯塔在海面亮起。').waitFor();
    assert.equal(prompts.length,1);
    const propose=async(action,title,content,label)=>{
      if(!await pane.isVisible())await button('问 Muse').click();
      plans.push({text:'请核对方案。',action,title,content,aspect:'16:9',seconds:8});
      await pane.getByRole('textbox',{name:'问 Muse'}).fill(label+' · '+title);
      await pane.getByRole('button',{name:'发送'}).click();
      if(action==='video'){
        await pane.getByText('已随消息发送 1 张缩略图').scrollIntoViewIfNeeded();
        await shot('vision');
      }
      const apply=pane.getByRole('button',{name:label});
      await apply.waitFor();
      if(action==='text')await shot('plan');
      await apply.click();
      if(width===390)await pane.waitFor({state:'hidden'});
    };
    const note=join(dir,'lighthouse.txt');
    writeFileSync(note,'一座孤岛上的灯塔');
    await pane.getByRole('button',{name:'添加参考'}).click();
    const [chooser]=await Promise.all([p.waitForEvent('filechooser'),p.getByText('上传文件',{exact:true}).click()]);
    await chooser.setFiles(note);
    await pane.getByText('lighthouse.txt').waitFor();
    if(width===1280){
      const [download]=await Promise.all([p.waitForEvent('download'),pane.getByRole('link',{name:'下载 lighthouse.txt'}).click()]);
      assert.deepEqual(readFileSync(await download.path()),readFileSync(note));
      assert.equal(await p.locator('.space-save').count(),0);
    }
    await propose('text','黄昏','灯塔在远方闪烁。','创建文本卡');
    assert.equal(prompts.at(-1).selected[0].text,'一座孤岛上的灯塔');
    await p.locator('.canvas-frame').getByText('灯塔在远方闪烁。',{exact:true}).first().waitFor();
    await propose('replace','黄昏','白浪漫过长堤。','确认修改');
    await p.locator('.canvas-frame').getByText('白浪漫过长堤。',{exact:true}).first().waitFor();
    await propose('image','海岸','远景，白浪拍岸。','建图片卡并预览');
    await p.getByText('确认生成 · 海岸',{exact:true}).waitFor();
    await p.getByText('标为「剧本来源」的文字不发给本帧生成。').waitFor();
    assert.equal(sent.length,0);
    await button('确认生成').click();
    await button('取消').waitFor({state:'hidden'});
    assert.equal(sent.length,1);
    assert.match(sent[0],/远景，白浪拍岸/);
    assert.doesNotMatch(sent[0],/白浪漫过长堤/);
    const takes=()=>JSON.parse(db.prepare('SELECT body FROM mp_installation').get().body).filter(r=>r.kind==='takes');
    for(let i=0;i<50&&!takes().length;i++)await p.waitForTimeout(100);
    assert.equal(takes().length,1,(await p.locator('body').innerText()).slice(-400));
    await propose('video','潮汐','镜头慢慢推近灯塔。','建视频卡并预览');
    assert.equal(previews.filter(Boolean).length,1);
    assert.deepEqual(prompts.at(-1).selected[0].images,[1]);
    assert.equal(prompts.at(-1).selected[0].text,undefined);
    assert.equal(previews.at(-1)[0].mimeType,'image/jpeg');
    assert(previews.at(-1)[0].dataBase64.startsWith('/9j/'));
    assert(!db.prepare('SELECT body FROM mp_installation').get().body.includes('dataBase64'));
    await p.getByText('确认生成 · 潮汐',{exact:true}).waitFor();
    assert.equal(sent.length,1);
    await button('确认委托 Muse').click();
    await button('取消').waitFor({state:'hidden'});
    assert.equal(sent.length,2);
    const lines=sent[1].split('\n');
    const ref=JSON.parse(lines.at(-1)).references[0];
    const callback={...ownerCtx,viewer:undefined};
    const original=JSON.parse((await actions.readreference.handler(callback,ref.read.args)).result);
    assert.deepEqual(Buffer.from(original.parts.join(''),'base64'),still);
    const returned=await actions.returnmedia.handler(callback,{...JSON.parse(lines.at(-3)).args,
      base64:readFileSync(movie).toString('base64'),sourceSha:original.sha256});
    assert.equal(JSON.parse(returned.result).status,201);
    complete=true;
    await p.evaluate(()=>window.dispatchEvent(new Event('focus')));
    for(let i=0;i<80&&takes().length!==2;i++)await p.waitForTimeout(100);
    assert.equal(takes().length,2);
    if(width===1280){
      await pane.getByRole('button',{name:'收起'}).click();
      // A host can intercept links before the workspace document listener.
      await p.evaluate(()=>document.body.addEventListener('click',event=>{
        if(event.target.closest('a[download][href^="/api/files/"]')){
          event.preventDefault();
          event.stopPropagation();
        }
      }));
      const card=p.getByRole('group',{name:'潮汐',exact:true});
      const [download]=await Promise.all([p.waitForEvent('download'),card.getByRole('link',{name:'下载',exact:true}).click()]);
      assert.deepEqual(readFileSync(await download.path()),readFileSync(movie));
      assert.equal(await p.locator('.space-save').count(),0);
    }
    await p.reload();
    await button('问 Muse').click();
    await pane.getByRole('button',{name:'对话列表'}).click();
    await pane.locator('.mh-row').filter({hasText:question}).click();
    await pane.getByRole('button',{name:'定位卡片'}).last().click();
    await p.locator('.canvas-frame').waitFor();
    assert.deepEqual(takes().map(r=>r.value.status),['done','done']);
    assert.equal(sent.length,2);
    assert.equal(prompts.length,5);
    assert.deepEqual(errors,[]);
    assert.deepEqual(external,[]);
  }
});

test('official host refuses unverified activation, binds the ledger, and supports gated persistence',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'mp-release-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const {tag}=await buildHost(dir);
  const target={slug:'offline',build:tag};
  const server=join(dir,'server/src');
  const config=join(server,'target.ts');
  writeFileSync(config,'export const target='+JSON.stringify(target).replace(/"(slug|build)":/g,'$1:')+';\n');
  assert.equal(verify(dir,dir,target.slug).tag,tag);
  assert.throws(()=>verify(dir,dir,'other'));
  for(const name of ['client/src/workbench.mjs','client/src/App.tsx','server/src/actions.ts'])
    assert.doesNotMatch(readFileSync(join(dir,name),'utf8'),/mp_workbench_lab|makeLab|owner-empty|write-read|启动工作台联测/);
  const core=await import(join(server,'core.mjs'));
  const ts=['adapter.ts','actions.ts'].map(f=>stripTypeScriptTypes(readFileSync(join(server,f),'utf8'))
    .replace(/^import .*;$/gm,'').replace(/^export /gm,'')).join('\n');
  const z=new Proxy(()=>{}, {get:()=>z,apply:()=>z});
  const {Actions,installer}=new Function('defineAction','z','sql','target',...Object.keys(core),ts+'\nreturn {Actions,installer};')
    (a=>a,z,sql,target,...Object.values(core));
  assert.deepEqual(Object.keys(Actions),['musepot','returnmedia','returnpart','readreference']);
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  const ddl=readFileSync(join(dir,'schema.sql'),'utf8').trim();
  assert(ddl.endsWith(core.transferPartsDDL+';'));
  // Reproduce a legacy two-table host until the explicit split-media test.
  db.exec(ddl.slice(0,-core.transferPartsDDL.length-1));
  let queries=0,snapshots=0,partReads=0;
  const viewer={source:'local',authenticated:true,isOwner:true,userId:'a',ownerUserId:'a',spaceSlug:'offline'};
  const ctx={viewer,slug:target.slug,invocationId:'call',db:()=>({all:async({text,values})=>{
    queries++;
    if(text.includes('SELECT seq,body FROM mp_installation'))snapshots++;
    if(text.includes('FROM mp_transfer_parts'))partReads++;
    const s=db.prepare(text);s.setReadBigInts(true);return s.all(...values);
  }})};
  const call=async(q,v=viewer)=>JSON.parse((await Actions.musepot.handler({...ctx,viewer:v},{payload:JSON.stringify(q)})).result);
  const read={op:'installation',version:'1.0.36'};
  const create={op:'request',method:'POST',path:'/api/projects/quick-create',expected:0,body:{title:'虚构'}};
  for(const v of [null,{...viewer,authenticated:false},{...viewer,source:'cloudflare'},{...viewer,delegate:true},
    {...viewer,spaceSlug:'other'},{...viewer,onBehalfOf:'other'},{...viewer,userId:'peer'}])
    assert.equal((await call(read,v)).status,403);
  assert.equal(queries,0);
  const empty=await call(read);
  assert.equal(empty.status,503);
  assert.deepEqual(empty.data,{version:read.version,build:tag,phase:'awaitingSync',entryReady:false,ownerCheckAvailable:true,
    services:{candidates:[],direct:[],manual:['referenceImage','video','longVideo']}});
  // Only an explicitly configured private build with three empty tables can opt in.
  target.privateOnOpen=true;
  assert.equal((await call(read)).data,undefined);
  db.exec(core.transferPartsDDL);
  assert.equal((await call(read)).data.privateOnOpen,true);
  assert.equal((await call(read,null)).status,403);
  db.exec("INSERT INTO mp_transfer_parts VALUES('old','digest','file')");
  assert.equal((await call(read)).status,409);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM mp_owner_check').get().n,0);
  db.exec('DROP TABLE mp_transfer_parts');
  partReads=0;
  delete target.privateOnOpen;
  assert.equal((await call({...read,version:'old'})).data,undefined);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM mp_installation').get().n,0);
  assert.equal((await call(create)).status,403);
  for(const op of ['installationSync','deliver','activate','callback','transition'])
    assert.equal((await call({op,entryReady:true,approved:true})).status,403);
  const outbound=[];
  ctx.inference={complete:async(prompt,opts)=>{outbound.push({prompt,opts});return {text:'offline'};}};
  const {scope,load,sync,syncReport,deliver,services}=await installer(ctx);
  const candidates=(await call(read)).data.services.candidates;
  assert.deepEqual(candidates.sort(),['answer','associate','chat','summarize','write','writeImages']);
  assert.equal(outbound.length,0);
  const allow=services((id,send)=>send(),async()=>true);
  const denied=services((id,send)=>send(),async()=>false);
  const question={control:{mode:'chat'},data:{text:'素材库在哪里？',context:{page:'首页'}}};
  await assert.rejects(allow.conversation(question),{status:403});
  const check={op:'ownerCheck',version:read.version,build:tag,confirm:'save-owner-check'};
  const before=queries;
  for(const v of [null,{...viewer,isOwner:false},{...viewer,authenticated:false},{...viewer,delegate:true},
    {...viewer,spaceSlug:'other'},{...viewer,userId:'peer'},{...viewer,onBehalfOf:'other'}])
    assert.equal((await call(check,v)).status,403);
  assert.equal(queries,before);
  for(const bad of [{confirm:null},{build:'wrong'},{version:'old'},{entryReady:true},{report:{}},{approved:true}])
    assert.equal((await call({...check,...bad})).status,403);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM mp_owner_check').get().n,0);
  assert.deepEqual((await Promise.all([call(check),call(check)])).map(r=>r.status).sort(),[201,409]);
  const receipt=await call(read);
  assert.equal(receipt.status,200);
  assert.equal(receipt.data.phase,'ownerChecked');
  assert.equal(receipt.data.entryReady,false);
  assert.ok(Number.isSafeInteger(receipt.data.checkedAt));
  assert.equal(receipt.data.scope,undefined);
  assert.equal((await call(read,{...viewer,userId:'b',ownerUserId:'b'})).status,403);
  assert.equal((await call(check)).status,409);
  assert.deepEqual(await call(read),receipt);
  assert.equal((await call(create)).status,403);
  assert.equal(await load(),null);
  assert.equal(outbound.length,0);
  // Keep the existing installer test independent of the owner-ledger experiment.
  db.exec('SAVEPOINT owner_test');
  const init={op:'ownerInstall',version:read.version,build:tag,checkedAt:receipt.data.checkedAt,
    previous:null,confirm:'initialize-ledger'};
  assert.equal((await call(init,{...viewer,delegate:true})).status,403);
  assert.equal((await call({...init,entryReady:true})).status,403);
  assert.equal((await call({...init,checkedAt:0})).status,409);
  assert.deepEqual((await Promise.all([call(init),call(init)])).map(r=>r.status).sort(),[201,409]);
  const firstOwner=(await call(read)).data;
  assert.equal(firstOwner.recordCount,1);
  const confirm={...init,confirm:'confirm-readback',previous:firstOwner.bootstrap.hash};
  assert.equal((await call({...confirm,previous:'wrong'})).status,409);
  assert.equal((await call(confirm)).status,201);
  assert.equal((await call(confirm)).status,409);
  const secondOwner=(await call(read)).data;
  assert.equal(secondOwner.bootstrap.seq,2);
  assert.equal(secondOwner.entryReady,false);
  assert.equal(secondOwner.rows.filter(r=>r.state==='done').length,0);
  assert.equal((await call(create)).status,403);
  assert.equal((await deliver({...scope,verified:true,permission:'deliver'}, {}, {})).status,409);
  await t.test('owner-only render claims, attachment, downstream video preview and lost responses',async t=>{
    const personal={op:'ownerPrivate',version:read.version,build:tag,hash:secondOwner.bootstrap.hash};
    assert.equal((await call({...personal,mode:'install-private'})).status,201);
    const rpc=(request,v)=>call({...personal,mode:'rpc',request},v);
    const req=(path,body,expected)=>({op:'request',method:body?'POST':'GET',path,body,expected});
    await t.test('private batch reads advertise eight, keep legacy groups and check every fragment',async()=>{
      db.exec('SAVEPOINT private_parts');
      try{
        db.exec(core.transferPartsDDL);
        const digest=data=>createHash('sha256').update(data).digest('hex');
        const parts=Array.from({length:8},(_,i)=>Buffer.alloc(131072,i+1));
        const file={path:'/api/files?name=sample.mp4',size:8*131072,mime:'video/mp4',sha:digest(Buffer.concat(parts))};
        const {id,pair}= (await rpc({op:'begin',...file})).data;
        assert.equal(pair,true);
        const packet=index=>({index,sha:digest(parts[index]),base64:parts[index].toString('base64')});
        for(const next of [packet(2),{...packet(1),sha:digest(parts[2])}]){
          assert((await rpc({op:'put',id,...packet(0),next})).status>=400);
          assert.deepEqual((await rpc({op:'begin',...file})).data.received,[]);
        }
        for(let index=0;index<8;index+=2){
          const put={op:'put',id,...packet(index),next:packet(index+1)};
          assert(JSON.stringify({...personal,mode:'rpc',request:put}).length<500000);
          const reply=await rpc(put);
          assert.deepEqual(reply.data,{id,index,sha:put.sha,next:{id,index:index+1,sha:put.next.sha}});
        }
        assert.equal((await rpc({op:'commit',method:'POST',id,...file,expected:0})).status,200);
        const meta=await rpc(req('/api/files/'+id));
        assert.deepEqual([meta.file.group,meta.file.bulk,meta.file.maxGroup],[4,true,8]);
        const group={op:'get',id,index:0,count:8};
        const snap=snapshots,reads=partReads;
        const got=await rpc(group);
        assert.equal(got.status,200);
        assert.equal(snapshots-snap,1);
        assert.equal(partReads-reads,1);
        assert.deepEqual(got.data.map(p=>Buffer.from(p.base64,'base64')),parts);
        assert.equal((await rpc({...group,index:1})).status,404);
        assert.equal((await rpc({...group,count:9})).status,400);
        assert.equal((await rpc(group,{...viewer,isOwner:false})).status,403);
        db.prepare('DELETE FROM mp_transfer_parts WHERE base64=?').run(parts.at(-1).toString('base64'));
        assert.equal((await rpc({...group,count:4})).status,200);
        assert.equal((await rpc(group)).status,500);
      }finally{db.exec('ROLLBACK TO private_parts; RELEASE private_parts');}
    });
    await t.test('files stay outside the records, and permanent deletion frees only unused bytes',async()=>{
      db.exec('SAVEPOINT held_files');
      const saved=new Map();
      ctx.blobs={
        put:async(key,bytes,{contentType})=>saved.set(key,{bytes:Buffer.from(bytes),meta:{key,sizeBytes:bytes.length,contentType,visibility:'private'}}),
        head:async key=>saved.get(key)?.meta??null,getUrl:async key=>'./blobs/'+key,
        list:async prefix=>[...saved.values()].map(v=>v.meta).filter(m=>m.key.startsWith(prefix)),
        delete:async key=>{saved.delete(key);}
      };
      try{
        db.exec(core.transferPartsDDL);
        const digest=data=>createHash('sha256').update(data).digest('hex');
        const body=()=>JSON.parse(db.prepare('SELECT body FROM mp_installation').get().body);
        const of=kind=>body().filter(r=>r.kind===kind);
        const fragments=()=>db.prepare('SELECT count(*) n FROM mp_transfer_parts').get().n;
        const rev=()=>of('_meta').find(r=>r.id==='revision')?.value??0;
        const write=(path,data,method='POST')=>rpc({op:'request',method,path,body:data,expected:rev()});
        const add=async(table,data)=>{const r=await write('/api/t/'+table,data);assert.equal(r.status,200,JSON.stringify(r));return r.data.id;};
        const upload=async(bytes,mime,name)=>{
          const file={path:'/api/files?name='+name,size:bytes.length,mime,sha:digest(bytes)};
          const {id,piece=131072}=(await rpc({op:'begin',...file})).data;
          for(let i=0;i*piece<bytes.length;i++){
            const part=bytes.subarray(i*piece,(i+1)*piece),put={op:'put',id,index:i,sha:digest(part),base64:part.toString('base64')};
            assert(JSON.stringify({...personal,mode:'rpc',request:put}).length<1500000);
            const reply=await rpc(put);
            assert.equal(reply.status,200,JSON.stringify(reply));
            if(!i){
              assert.equal((await rpc(put)).status,200);
              assert.deepEqual((await rpc({op:'begin',...file})).data.received,[0]);
              assert.equal((await rpc({...put,base64:Buffer.alloc(part.length,9).toString('base64')})).status,422);
            }
          }
          assert.equal((await rpc({op:'commit',method:'POST',id,...file,expected:rev()})).status,200);
          return id;
        };
        // A 20 MB film: 20 pieces, no database fragments and a small index.
        const film=Buffer.concat(Array.from({length:20},(_,i)=>Buffer.alloc(i<19?1048576:777,i+1)));
        const before=JSON.stringify(body()).length;
        const video=await upload(film,'video/mp4','film.mp4');
        assert(JSON.stringify(body()).length-before<4000);
        assert.equal(fragments(),0);
        assert.equal(saved.size,20);
        const opened=(await rpc(req('/api/files/'+video))).file;
        assert.equal(opened.blobs,undefined);
        assert.deepEqual(Buffer.concat(opened.parts.map(p=>saved.get(p.url.slice(8)).bytes)),film);
        assert.equal((await rpc({op:'get',id:video,index:0,count:1})).status,404);
        assert.equal((await rpc(req('/api/files/'+video),{...viewer,isOwner:false})).status,403);
        // Pictures and small files share one record each.
        const still=readFileSync('prototype/tests/media/1.jpg'),big=Buffer.concat([still,Buffer.alloc(300000,7)]);
        const image=await upload(big,'image/jpeg','still.jpg'),small=await upload(still,'image/jpeg','cover.jpg');
        assert.equal(of('_parts').length,0);
        assert.equal(of('_media').length,3);
        const read=async(id,size)=>Buffer.concat((await rpc({op:'get',id,index:0,count:Math.ceil(size/131072)})).data
          .map(p=>{const b=Buffer.from(p.base64,'base64');assert.equal(p.sha,digest(b));return b;}));
        assert.deepEqual(await read(image,big.length),big);
        assert.deepEqual(await read(small,still.length),still);
        for(const id of [video,image])assert.equal((await write('/api/library/reference',{file:id})).status,200);
        const usage=(await rpc(req('/api/storage'))).data;
        assert.equal(usage.unused,0);
        assert(usage.files>film.length+big.length&&usage.records<usage.limit/20);
        // The library still names the first two. Only the cover belongs to this project.
        const project=await add('projects',{title:'雨夜'}),canvas=await add('canvases',{project_id:project});
        const node=await add('canvas_nodes',{canvas_id:canvas,type:'video',x:0,y:0,data:{file:video}});
        const other=await add('canvas_nodes',{canvas_id:canvas,type:'image',x:0,y:0,data:{file:small}});
        await add('canvas_edges',{canvas_id:canvas,from_id:other,to_id:node});
        const extra=await upload(film.subarray(0,2000000),'video/mp4','extra.mp4');
        const patch=body();
        patch.push({kind:'takes',id:'take',value:{id:'take',node_id:node,file:extra,poster:small,status:'done',spec:{refs:[]},deleted_at:null}});
        patch.push({kind:'gen_tasks',id:'job',value:{id:'job',node_id:node,canvas_id:canvas,status:'running',created_at:Date.now(),updated_at:1,deleted_at:null}});
        db.prepare('UPDATE mp_installation SET body=?').run(JSON.stringify(patch));
        const purge=(table,id)=>write('/api/trash/purge',{table,id});
        assert.equal((await purge('canvas_nodes',other)).status,404);
        assert.equal((await write('/api/t/canvas_nodes/'+other,undefined,'DELETE')).status,200);
        assert.equal((await write('/api/t/projects/'+project,undefined,'DELETE')).status,200);
        assert.equal((await purge('projects',project)).status,409);
        const stopped=body();
        stopped.find(r=>r.id==='job').value.status='failed';
        db.prepare('UPDATE mp_installation SET body=?').run(JSON.stringify(stopped));
        assert.equal(saved.size,22);
        // An interrupted sweep never restores the records and is finished later.
        const drop=ctx.blobs.delete;
        ctx.blobs.delete=async()=>{throw Error('offline');};
        const erased=await purge('projects',project);
        assert.deepEqual([erased.status,erased.data],[200,{ok:true,files:2}]);
        ctx.blobs.delete=drop;
        assert.equal(saved.size,22);
        assert((await rpc(req('/api/storage'))).data.unused>1900000);
        const cleaned=await write('/api/storage/clean',{});
        assert.deepEqual([cleaned.status,cleaned.data.unused],[200,0]);
        assert.equal(saved.size,20);
        assert.deepEqual(of('files').map(r=>r.id).sort(),[video,image].sort());
        for(const kind of ['projects','canvases','canvas_nodes','canvas_edges','takes','gen_tasks','_trash'])assert.equal(of(kind).length,0,kind);
        assert.deepEqual(await read(image,big.length),big);
        // Idle uploads expire after a day. A current one is never swept.
        const begin=async name=>(await rpc({op:'begin',path:'/api/files?name='+name,size:film.length,mime:'video/mp4',sha:digest(Buffer.from(name))})).data.id;
        const idle=await begin('idle'),active=await begin('active');
        for(const id of [idle,active])
          assert.equal((await rpc({op:'put',id,index:0,sha:digest(film.subarray(0,1048576)),base64:film.subarray(0,1048576).toString('base64')})).status,200);
        const aged=body();
        aged.find(r=>r.id===idle).value.at-=25*60*60*1000;
        db.prepare('UPDATE mp_installation SET body=?').run(JSON.stringify(aged));
        await begin('next');
        assert(![...saved.keys()].some(k=>k.includes(idle)));
        assert([...saved.keys()].some(k=>k.includes(active)));
        // Cleanup between a fragment insert and its save must fail that save.
        const chunk=Buffer.alloc(131072,77),race={path:'/api/files?name=race.png',size:chunk.length,mime:'image/png',sha:digest(chunk)};
        const session=(await rpc({op:'begin',...race})).data.id,put={op:'put',id:session,index:0,sha:race.sha,base64:chunk.toString('base64')};
        const open=ctx.db;
        ctx.db=()=>({all:async query=>{
          if(query.text.includes('SET seq=seq+1'))db.prepare('DELETE FROM mp_transfer_parts WHERE digest=?').run(digest(put.base64));
          return open().all(query);
        }});
        assert.equal((await rpc(put)).status,409);
        ctx.db=open;
        assert.equal((await rpc(put)).status,200);
        // A full workspace refuses new text but can still delete and shrink.
        const note=await add('ideas',{text:'a'}),full=body();
        full.find(r=>r.id===note).value.text='a'.repeat(480*1024-JSON.stringify(full).length);
        db.prepare('UPDATE mp_installation SET body=?').run(JSON.stringify(full));
        assert.equal((await write('/api/t/ideas',{text:'b'.repeat(500)})).status,413);
        assert.equal((await write('/api/t/ideas/'+note,undefined,'DELETE')).status,200);
        assert.equal((await purge('ideas',note)).status,200);
        assert.equal((await write('/api/t/ideas',{text:'b'.repeat(500)})).status,200);
      }finally{delete ctx.blobs;db.exec('ROLLBACK TO held_files; RELEASE held_files');}
    });
    const board='a'.repeat(16),image='b'.repeat(16),video='c'.repeat(16),script='d'.repeat(16);
    const seed=[
      ['canvases',board,{}],
      ['canvas_nodes',script,{canvas_id:board,type:'text',title:'故事',data:{text:'A rain shower'}}],
      ['canvas_nodes',image,{canvas_id:board,type:'image',title:'图片',data:{prompt:'蓝色',params:{aspect:'16:9'}}}],
      ['canvas_nodes',video,{canvas_id:board,type:'video',x:10,y:15,w:260,h:180,title:'视频',data:{prompt:'雨停',params:{aspect:'16:9',duration:30}}}],
      ['canvas_nodes','1'.repeat(16),{canvas_id:board,type:'image',title:'参考',data:{prompt:'雨停'}}],
      ['canvas_edges','2'.repeat(16),{canvas_id:board,kind:'ref',from_id:image,to_id:'1'.repeat(16)}],
      ['canvas_edges','e'.repeat(16),{canvas_id:board,kind:'ref',from_id:script,to_id:image}],
      ['canvas_edges','f'.repeat(16),{canvas_id:board,kind:'ref',from_id:image,to_id:video}]
    ].map(([kind,id,r])=>({kind,id,value:{id,...r,deleted_at:null}}));
    db.prepare('UPDATE mp_installation SET body=?').run(JSON.stringify(seed));
    const get=path=>rpc(req(path));
    const pre=id=>get('/api/gen/preview/'+id);
    assert.equal((await pre(video)).status,422);
    const beforeImage=await pre(image);
    assert.equal(beforeImage.data.references[0].ref.text,'A rain shower');
    assert.equal((await get('/api/usage/image')).data.native,false);
    let sends=0;
    ctx.tool={generate_media:async(prompt,options)=>{
      sends++;
      assert.match(prompt,/A rain shower/);
      assert.equal(options.orientation,'landscape');
      return {blobKey:'sample',contentType:'image/png',bytes:3};
    }};
    ctx.blobs={getUrl:async key=>'./blobs/'+key};
    const id=crypto.randomUUID(),render='/api/takes/render';
    const request={id,node:image,branch:'image',confirm:'generate-once',quote:(await get('/api/usage/image')).data,
      spec:{prompt:'蓝色',userPrompt:'蓝色',video:false,aspect:'16:9',mode:'文生图',frame:0,label:'图片',
        refs:beforeImage.data.references.map(r=>r.ref)}};
    for(const change of [{confirm:''},{branch:'video'},{spec:{...request.spec,refs:[]}},{quote:{}}])
      assert.ok((await rpc(req(render,{...request,...change},0))).status>=400);
    assert.equal((await rpc(req(render,request,0),{...viewer,delegate:true})).status,403);
    assert.equal(sends,0);
    const pair=await Promise.all([rpc(req(render,request,0)),rpc(req(render,request,0))]);
    assert.deepEqual(pair.map(x=>x.status).sort(),[200,409]);
    assert.equal(pair.find(x=>x.status===200).data.stage,'ready');
    assert.equal((await pre(image)).data.pending,id);
    const pending=()=>get('/api/gen/pending/'+board);
    assert.deepEqual((await pending()).data,[{id,node:image}]);
    const metadata={key:'sample',contentType:'image/png',sizeBytes:3,visibility:'private'};
    for(const bad of [{visibility:'public'},{sizeBytes:4},{key:'wrong'},{contentType:'image/jpeg'}]){
      ctx.blobs.head=async()=>({...metadata,...bad});
      assert.equal((await get('/api/gen/result/'+id)).data.stage,'invalid');
    }
    ctx.blobs.head=async()=>metadata;
    assert.equal((await get('/api/gen/result/'+id)).data.url,'./blobs/sample');
    delete ctx.blobs.head;
    const url=ctx.blobs.getUrl;
    ctx.blobs.getUrl=()=>{throw Error('private address');};
    assert.equal((await get('/api/gen/result/'+id)).data.stage,'address');
    ctx.blobs.getUrl=url;
    assert.equal((await rpc(req(render,{...request,id:crypto.randomUUID()},1))).status,409);
    const bytes=Buffer.from('abc'),sha=createHash('sha256').update(bytes).digest('hex');
    const fileReq={path:'/api/files?name=test.png',mime:'image/png',size:3,sha};
    const fid=(await rpc({op:'begin',...fileReq})).data.id;
    await rpc({op:'put',id:fid,index:0,sha,base64:bytes.toString('base64')});
    assert.equal((await rpc({op:'commit',method:'POST',id:fid,...fileReq,expected:1})).status,200);
    const finish='/api/takes/attach',attach={node:image,id,file:fid};
    assert.equal((await rpc(req(finish,{...attach,sha:'a'.repeat(64)},2))).status,422);
    assert.equal((await rpc(req(finish,{...attach,node:video},2))).status,409);
    assert.equal((await rpc(req(finish,attach,2))).data.status,'done');
    assert.equal((await get('/api/gen/result/'+id)).data.take.id,id);
    assert.deepEqual((await pending()).data,[]);
    assert.equal((await rpc(req(finish,attach,3))).status,409);
    const next=(await pre(video)).data;
    assert.equal(next.params.duration,30);
    assert.equal(next.references[0].ref.file,fid);
    const refNode='1'.repeat(16);
    const ref=(await pre(refNode)).data;
    assert.equal(ref.mode,'ref2i');
    assert.equal(ref.references[0].ref.file,fid);
    assert.equal((await get('/api/usage/image')).data.reference,false);
    for(const branch of ['image','referenceImage'])
      assert.equal((await rpc(req(render,{...request,node:refNode,id:crypto.randomUUID(),branch},3))).status,403);
    assert.equal((await get('/api/usage/video')).data.native,false);
    assert.equal((await rpc(req(render,{...request,node:video,id:crypto.randomUUID(),branch:'video'},3))).status,403);
    assert.equal(sends,1);
    for(const movie of [false,true])await t.test('agent '+(movie?'video':'reference')+' single claim and scoped return',async()=>{
      db.exec('SAVEPOINT agent_job');
      let sent,stored,completed=false,tries=0;
      const taskId=crypto.randomUUID();
      ctx.agent={
        spawnTask:async(message,options)=>{
          tries++;
          assert.equal(options.allowParallel,false);
          assert.equal(options.expectsAction,'returnmedia');
          const lines=message.split('\n');
          assert.equal(JSON.parse(lines.at(-3)).action_name,'returnmedia');
          const brief=JSON.parse(lines.at(-1));
          assert.equal(brief.references[0].base64,'YWJj');
          assert.equal(brief.prompt.includes('雨停'),true);
          assert.match(message,/逐字比对 args.ticket/);
          sent=JSON.parse(lines.at(-3)).args;
          assert.match(sent.ticket,/^[a-f0-9]{64}$/);
          return {ok:true,taskId};
        },
        status:async k=>({taskId:k,status:completed?'completed':'running',returnContractStatus:'satisfied',completedAction:'returnmedia'})
      };
      ctx.blobs.head=async key=>stored?.key===key?stored:null;
      ctx.blobs.put=async(key,data,options)=>{
        assert.equal(options.public,false);
        stored={key,sizeBytes:data.length,contentType:options.contentType,visibility:'private'};
      };
      const target=movie?video:refNode,source=movie?next:ref;
      const job={id:crypto.randomUUID(),node:target,branch:movie?'video':'referenceImage',confirm:'delegate-once',
        quote:(await get('/api/usage/'+(movie?'video':'image'))).data,
        spec:{...request.spec,video:movie,prompt:source.prompt,userPrompt:source.userPrompt,aspect:source.params.aspect,
          seconds:source.params.duration,label:movie?'视频':'参考',mode:movie?'全能参考':'参考生图',refs:source.references.map(x=>x.ref)}};
      assert.equal((await rpc(req(render,{...job,confirm:'generate-once'},3))).status,403);
      const accepted=await rpc(req(render,job,3));
      assert.equal(accepted.data?.stage,'waiting',JSON.stringify(accepted));
      assert(!JSON.stringify(accepted).includes(sent.ticket));
      assert.equal((await rpc(req(render,job,4))).status,409);
      const result=async()=> (await get('/api/gen/result/'+job.id)).data;
      assert.equal((await result()).stage,'waiting');
      const output=Buffer.from(movie?'0000ftypisom':'89504e470d0a1a0a',movie?'utf8':'hex');
      const data={...sent,base64:output.toString('base64')};
      const deliver=async args=>JSON.parse((await Actions.returnmedia.handler({...ctx,viewer:undefined},args)).result).status;
      assert.equal(await deliver({...data,ticket:'0'.repeat(64)}),403);
      assert.equal(await deliver({...data,job:id}),403);
      assert.equal(await deliver({...data,base64:'YWJj'}),403);
      const rows=()=>JSON.parse(db.prepare('SELECT body FROM mp_installation').get().body);
      const replace=state=>db.prepare('UPDATE mp_installation SET seq=seq+1,body=?').run(JSON.stringify(state));
      const slot=state=>state.find(r=>r.kind==='_agent'&&r.id===job.id).value;
      if(movie){
        { // A busy return is terminal, ticket-bound and has no media.
          db.exec('SAVEPOINT busy_return');
          try{
            const status=ctx.agent.status;
            ctx.agent.status=async()=>{throw Error('poll timeout');};
            assert.equal((await result()).stage,'unavailable');
            ctx.agent.status=async()=>({taskId,status:'failed'});
            assert.equal((await result()).stage,'blocked');
            ctx.agent.status=status;
            const busy={...sent,base64:'',failure:'model_overloaded'};
            assert.equal(await deliver({...busy,ticket:'owner-file'}),403);
            assert.equal(await deliver({...busy,ticket:'0'.repeat(64)}),403);
            assert.equal(await deliver({...busy,failure:'arbitrary'}),403);
            assert.equal(await deliver({...busy,index:0}),403);
            assert.equal(await deliver({...busy,base64:data.base64}),403);
            assert.equal(JSON.parse((await Actions.returnpart.handler({...ctx,viewer:undefined},busy)).result).status,403);
            for(const failure of ['quota_exceeded','generation_timeout','generation_failed','return_failed']){
              db.exec('SAVEPOINT other_failure');
              const report={...busy,failure};
              assert.equal(await deliver(report),201,failure);
              assert.equal(await deliver(report),403);
              assert.equal(await deliver(data),403);
              assert.equal((await result()).stage,failure);
              const item=(await pending()).data.find(x=>x.id===job.id);
              if(failure==='return_failed'){
                assert.equal(item.agent,true);
                assert.equal(item.failure,undefined);
                assert.equal((await result()).canRecover,false);
                const expired=rows();
                slot(expired).expires=Date.now()-1;
                replace(expired);
                assert.equal((await result()).stage,failure);
                assert.equal((await result()).canRecover,true);
              }else{
                assert.equal(item.failure,failure);
                assert.equal((await pre(target)).data.pending,undefined);
              }
              assert.equal(tries,1);
              assert.equal(stored,undefined);
              db.exec('ROLLBACK TO other_failure; RELEASE other_failure');
            }
            const over={...busy,failure:'return_failed',size:67108865};
            for(const bad of [{size:67108864},{size:1.5},{failure:'generation_failed'},{sha:'a'.repeat(64)}])
              assert.equal(await deliver({...over,...bad}),403);
            db.exec('SAVEPOINT oversize');
            assert.equal(await deliver(over),201);
            const oversized=rows();
            assert.equal((await result()).oversize,67108865);
            slot(oversized).expires=Date.now()-1;
            replace(oversized);
            assert.equal((await result()).stage,'return_failed');
            assert.equal((await result()).oversize,67108865);
            assert.equal((await result()).canRecover,false);
            db.exec('ROLLBACK TO oversize; RELEASE oversize');
            assert.equal(await deliver(busy),201);
            assert.equal(await deliver(busy),403);
            assert.equal(await deliver(data),403);
            assert.equal(stored,undefined);
            assert.equal((await result()).stage,'model_overloaded');
            assert.equal((await pending()).data.find(x=>x.id===job.id).failure,'model_overloaded');
            assert.equal((await pre(target)).data.pending,undefined);
            assert.equal(rows().find(r=>r.kind==='gen_tasks'&&r.id===job.id).value.status,'failed');
            assert(!rows().some(r=>r.id===job.id&&['_agent','takes'].includes(r.kind)));
            assert.equal(tries,1);
            const original=rows().find(r=>r.id===target&&r.kind==='canvas_nodes');
            Object.assign(original.value.data,{status:'failed',error:'old',taskId:job.id,sourceTaskId:job.id});
            replace(rows().map(r=>r.id===target&&r.kind==='canvas_nodes'?original:r));
            const clone=req('/api/canvas/'+target+'/duplicate',{},4);
            const copy=await rpc(clone);
            assert.equal(copy.status,200,JSON.stringify(copy));
            assert.equal(copy.data.title,'视频 副本');
            assert.equal(copy.data.x,40);
            assert.equal(copy.data.data.prompt,'雨停');
            assert.equal(copy.data.data.refs.length,1);
            assert(copy.data.data.refs[0].file);
            for(const k of ['taskId','sourceTaskId','status','error'])assert(!(k in copy.data.data));
            assert(!copy.data.data.refs[0].sourceId);
            assert(!rows().some(r=>r.kind==='canvas_edges'&&r.value.to_id===copy.data.id));
            assert.deepEqual(rows().find(r=>r.id===target&&r.kind==='canvas_nodes'),original);
            assert.equal((await rpc(clone)).status,409);
            assert.equal(tries,1);
          }finally{db.exec('ROLLBACK TO busy_return; RELEASE busy_return');}
        }
        const blobs=ctx.blobs,parts=new Map();
        ctx.blobs={...blobs,list:async()=>[...parts.values()],delete:async k=>parts.delete(k),head:async k=>parts.get(k)??null,put:async(key,bytes,options)=>{
          parts.set(key,{key,sizeBytes:bytes.length,visibility:'private',contentType:options.contentType});
        }};
        const hash=data=>createHash('sha256').update(data).digest('hex');
        const film=Buffer.alloc(40683874,42);
        output.copy(film);
        const size=film.length,sha=hash(film);
        const slices=Array.from({length:Math.ceil(size/4194304)},(_,i)=>film.subarray(i*4194304,(i+1)*4194304));
        const last=slices.length-1;
        const hashes=slices.map(hash);
        const agentViewer={...viewer,delegate:'agent'};
        const send=async(args,v)=>JSON.parse((await Actions.returnpart.handler({...ctx,viewer:v},args)).result).status;
        const permit=req('/api/takes/recover',{id:job.id,node:target,confirm:'owner-file',sha,size,hashes},4);
        assert.equal((await rpc(permit)).status,403);
        for(const owner of [false,true]){
          db.exec('SAVEPOINT fragments');
          if(owner){
            const copy=rows();
            slot(copy).expires=Date.now()-1;
            replace(copy);
            assert.equal((await result()).canRecover,true);
            assert.equal((await rpc(permit)).status,200);
            assert.equal(await deliver(data),403);
            permit.expected=5;
            const pinned=rows();
            slot(pinned).build='mp-'+'b'.repeat(64);
            replace(pinned);
            assert.equal((await result()).canRecover,undefined);
            slot(pinned).expires=Date.now()-1;
            replace(pinned);
            assert.equal((await rpc({...permit,body:{...permit.body,sha:'a'.repeat(64)}})).status,403);
            db.exec('SAVEPOINT manifest_limit');
            const unpinned=rows();
            delete slot(unpinned).recovery;
            slot(unpinned).build=tag;
            replace(unpinned);
            const manifest=bytes=>({...permit,body:{...permit.body,size:bytes,hashes:Array(Math.ceil(bytes/4194304)).fill(sha)}});
            assert.equal((await rpc(manifest(67108865))).status,422);
            assert.equal((await rpc(manifest(67108864))).status,200);
            db.exec('ROLLBACK TO manifest_limit; RELEASE manifest_limit');
            assert.equal((await rpc(permit,agentViewer)).status,403);
            assert.equal((await rpc(permit)).status,200);
          }
          const args=index=>({...sent,ticket:owner?'owner-file':sent.ticket,index,size,sha,base64:slices[index].toString('base64')});
          if(owner){
            for(const v of [{delegate:'other'},{userId:'other',ownerUserId:'other'},{authenticated:false},
              {spaceSlug:'other'},{onBehalfOf:'contact'},{isOwner:false},{source:'remote'}])
              assert.equal(await send(args(0),{...agentViewer,...v}),403);
          }else assert.equal(await send(args(0),agentViewer),403);
          assert.equal(await send({...args(0),ticket:sent.ticket+'a'.repeat(21)}),403);
          assert.equal(await send(args(1)),403);
          assert.equal(await deliver(args(0)),403);
          if(owner){
            assert.equal(await send(args(0)),403);
            assert.equal(await send({...args(0),sha:'b'.repeat(64)},agentViewer),403);
            assert.equal(await send({...args(0),base64:Buffer.alloc(4194304,1).toString('base64')},agentViewer),403);
          }
          for(let index=0;index<last;index++){
            const item=args(index);
            assert(JSON.stringify(item).length<12*1024*1024);
            assert.equal(await send(item,owner?agentViewer:undefined),201);
            assert.equal(await send(item),403);
            if(!owner&&index===0){
              for(const failure of ['model_overloaded','quota_exceeded','generation_timeout','return_failed'])
                assert.equal(await deliver({...sent,base64:'',failure}),403);
              const status=ctx.agent.status;
              ctx.agent.status=async()=>({taskId,status:'failed'});
              assert.equal((await result()).stage,'return_failed');
              ctx.agent.status=async()=>({taskId,status:'completed',returnContractStatus:'satisfied'});
              assert.equal((await result()).stage,'waiting');
              ctx.agent.status=status;
              db.exec('SAVEPOINT interrupted');
              const expired=rows();
              slot(expired).expires=Date.now()-1;
              replace(expired);
              const interrupted=await result();
              assert.equal(interrupted.stage,'return_failed');
              assert.equal(interrupted.received,1);
              assert.equal(interrupted.canRecover,true);
              db.exec('ROLLBACK TO interrupted; RELEASE interrupted');
            }
            assert.equal((await result()).received,index+1);
          }
          assert.equal(await send(args(last)),403);
          assert.equal(await deliver({...args(last),sha:'b'.repeat(64)}),403);
          assert.equal(JSON.parse((await Actions.returnmedia.handler({...ctx,viewer:owner?agentViewer:undefined},args(last))).result).status,201);
          assert.equal(await deliver(args(last)),403);
          completed=true;
          const ready=await result();
          assert.equal(ready.stage,'ready');
          assert.equal(ready.sha,sha);
          assert.equal(ready.bytes,size);
          assert.deepEqual(ready.parts.map(p=>p.sha),hashes);
          assert.equal(parts.size,slices.length);
          assert.equal(ready.adopt,true);
          db.exec('SAVEPOINT adopt');
          const size0=JSON.stringify(rows()).length,poster='7'.repeat(16),kept='8'.repeat(16);
          const seeded=rows();
          seeded.push({kind:'files',id:poster,value:{id:poster,mime:'image/jpeg',size:9,sha256:'0'.repeat(64),deleted_at:null}});
          replace(seeded);
          const attach=body=>rpc(req('/api/takes/attach',{id:job.id,node:target,file:kept,poster,seconds:4,sha,adopt:true,...body},rows().find(r=>r.kind==='_meta'&&r.id==='revision').value));
          assert.equal((await attach({sha:'0'.repeat(64)})).status,422);
          assert.equal((await attach({file:poster})).status,422);
          assert.equal((await attach({file:'../x'})).status,422);
          const put=ctx.blobs.put;
          ctx.blobs.put=()=>assert.fail('The returned pieces stay where they are');
          assert.equal((await attach()).status,200);
          ctx.blobs.put=put;
          const media=rows().find(r=>r.kind==='_media'&&r.id===kept).value;
          assert.equal(media.piece,4194304);
          assert.deepEqual(media.blobs.map(b=>b.sha),hashes);
          assert.deepEqual([...parts.keys()].sort(),media.blobs.map(b=>b.key).sort());
          assert(!rows().some(r=>r.kind==='_agent'||r.kind==='_parts'&&r.id.startsWith(kept)));
          assert(JSON.stringify(rows()).length-size0<3000);
          const opened=(await rpc(req('/api/files/'+kept))).file;
          assert.deepEqual([opened.size,opened.sha,opened.piece,opened.mime],[size,sha,4194304,'video/mp4']);
          assert.deepEqual(opened.parts.map(p=>[p.bytes,p.sha]),slices.map((b,i)=>[b.length,hashes[i]]));
          db.exec('ROLLBACK TO adopt; SAVEPOINT adopt');
          // Without a way to list and remove files the page saves its own copy.
          const {list}=ctx.blobs;
          delete ctx.blobs.list;
          assert.equal((await result()).adopt,false);
          assert.equal((await attach()).status,422);
          ctx.blobs.list=list;
          db.exec('ROLLBACK TO adopt; RELEASE adopt');
          parts.clear();
          assert.equal((await result()).stage,'missingBlob');
          completed=false;
          db.exec('ROLLBACK TO fragments; RELEASE fragments');
        }
        ctx.blobs=blobs;
      }
      if(!movie){
        const copy=rows();
        const original=readFileSync('prototype/tests/media/1.jpg');
        const sha=createHash('sha256').update(original).digest('hex');
        Object.assign(copy.find(r=>r.kind==='files'&&r.id===fid).value,{sha256:sha,mime:'image/jpeg',size:original.length});
        const same={...data,base64:original.toString('base64')};
        await assert.rejects(core.stageAgentFile(JSON.stringify(copy),tag,same),{status:422});
        slot(copy).sources=[{order:1,file:fid,sha}];
        await assert.rejects(core.stageAgentFile(JSON.stringify(copy),tag,{...same,sourceSha:sha}),{status:422});
      }
      for(const race of ['autosave','task','ticket','twice','lost','other-claim']){
        db.exec('SAVEPOINT concurrent_return');
        let claims=0,puts=0;
        const concurrent={...ctx,viewer:undefined,blobs:{head:async()=>null,put:async()=>{puts++;}},db:()=>({all:async query=>{
          if(!query.text.includes('UPDATE mp_installation'))return ctx.db().all(query);
          claims++;
          if(race==='other-claim'){
            // Identical bytes from a competing invocation cannot authorize this write.
            const other=await core.stageAgentFile(JSON.stringify(rows()),tag,data);
            replace(JSON.parse(other.body));
            throw Error('reply lost');
          }
          if(race==='lost'){
            await ctx.db().all(query);
            throw Error('reply lost');
          }
          if(claims===1||race==='twice'){
            const current=rows();
            if(race==='task')current.find(r=>r.kind==='gen_tasks'&&r.id===job.id).value.outputKey='changed';
            else if(race==='ticket')slot(current).taskId='changed';
            else current.find(r=>r.kind==='canvases').value.title='concurrent edit';
            replace(current);
          }
          return ctx.db().all(query);
        }})};
        const reply=await Actions.returnmedia.handler(concurrent,data);
        const accepted=race==='autosave'||race==='lost';
        assert.equal(JSON.parse(reply.result).status,accepted?201:409,race);
        assert.equal(claims,race==='autosave'||race==='twice'?2:1,race);
        assert.equal(puts,accepted?1:0,race);
        if(accepted)assert.equal(await deliver(data),403);
        if(race==='autosave')assert.equal(rows().find(r=>r.kind==='canvases').value.title,'concurrent edit');
        db.exec('ROLLBACK TO concurrent_return; RELEASE concurrent_return');
      }
      const put=ctx.blobs.put;
      for(const failure of ['before','after','twice']){
        db.exec('SAVEPOINT failed_blob');
        let puts=0;
        ctx.blobs.put=async(...args)=>{
          puts++;
          if(failure==='after'||(failure==='before'&&puts===2))await put(...args);
          throw Error('blob failed');
        };
        assert.equal(await deliver(data),failure==='twice'?503:201);
        assert.equal(puts,failure==='after'?1:2);
        ctx.blobs.put=put;
        if(failure==='twice'){
          assert.equal(await deliver({...data,ticket:'0'.repeat(64)}),403);
          assert.equal(await deliver({...data,sourceSha:'changed'}),403);
          const changed=Buffer.concat([output,Buffer.from('x')]).toString('base64');
          assert.equal(await deliver({...data,base64:changed}),403);
          const pending=rows();
          const expired=structuredClone(pending);
          slot(expired).expires=Date.now()-1;
          replace(expired);
          assert.equal(await deliver(data),403);
          assert.equal(stored,undefined);
          replace(pending);
          assert.deepEqual((await Promise.all([deliver(data),deliver(data)])).sort(),[201,409]);
        }
        assert.equal(await deliver(data),403);
        assert.equal(stored.sizeBytes,output.length);
        db.exec('ROLLBACK TO failed_blob; RELEASE failed_blob');
        stored=undefined;
      }
      assert.equal(await deliver(data),201);
      assert.equal(await deliver(data),403);
      assert.equal((await result()).stage,'waiting');
      completed=true;
      const done=await result();
      assert.equal(done.stage,'ready');
      assert.equal(done.sha,createHash('sha256').update(output).digest('hex'));
      db.exec('SAVEPOINT missing_id');
      const current=rows();
      delete slot(current).taskId;
      replace(current);
      const recovered=await result();
      assert.equal(recovered.stage,'lostTask');
      assert.equal(recovered.sha,done.sha);
      const attachJob={id:job.id,node:target,file:fid};
      assert.equal((await rpc(req(finish,attachJob,4))).status,403);
      assert.equal((await rpc(req(finish,{...attachJob,recover:'other'},4))).status,403);
      if(!movie){
        const fileReq={path:'/api/files?name=result.png',mime:'image/png',size:output.length,sha:done.sha};
        const file=(await rpc({op:'begin',...fileReq})).data.id;
        await rpc({op:'put',id:file,index:0,sha:done.sha,base64:data.base64});
        assert.equal((await rpc({op:'commit',method:'POST',id:file,...fileReq,expected:4})).status,200);
        const back=await rpc(req(finish,{...attachJob,file,recover:done.sha,sha:done.sha},5));
        assert.equal(back.data?.stage,'暂存导回 · 平台未确认');
        assert.equal((await result()).stage,'saved');
      }
      db.exec('ROLLBACK TO missing_id; RELEASE missing_id');
      const readStatus=ctx.agent.status;
      ctx.agent.status=async()=>({taskId,status:'completed',returnContractStatus:'satisfied',completedAction:'returnMedia'});
      assert.equal((await result()).stage,'ready');
      ctx.agent.status=async()=>({taskId,status:'not_found'});
      assert.equal((await result()).stage,'lostTask');
      ctx.agent.status=async()=>({taskId,status:'completed'});
      assert.equal((await result()).stage,'unconfirmed');
      ctx.agent.status=async()=>({taskId,status:'completed',returnContractStatus:'satisfied',completedAction:'musepot'});
      assert.equal((await result()).stage,'wrongAction');
      ctx.agent.status=readStatus;
      ctx.blobs.head=async()=>null;
      assert.equal((await result()).stage,'missingBlob');
      ctx.blobs.head=async()=>stored;
      stored.visibility='public';
      assert.equal((await result()).stage,'invalid');
      stored.visibility='private';
      ctx.agent.status=async()=>({taskId:'other',status:'completed'});
      assert.equal((await result()).stage,'invalid');
      assert.equal(tries,1);
      delete ctx.agent;delete ctx.blobs.head;delete ctx.blobs.put;
      db.exec('ROLLBACK TO agent_job; RELEASE agent_job');
    });
    db.exec('SAVEPOINT legacy_task');
    ctx.tool.generate_media=async()=>{sends++;throw Error('lost');};
    const lost={...request,id:crypto.randomUUID()};
    assert.equal((await rpc(req(render,lost,3))).data.stage,'unknown');
    let heads=0;
    ctx.blobs.head=async()=>{heads++;return {sizeBytes:3,contentType:'image/png'};};
    assert.equal((await get('/api/gen/result/'+lost.id)).data.stage,'unknown');
    assert.equal(heads,0);
    assert.equal((await rpc(req(render,lost,4))).status,409);
    assert.equal(sends,2);
    db.exec('ROLLBACK TO legacy_task; RELEASE legacy_task');
    assert.equal((await rpc(req(render,lost,3))).status,409);
    assert.equal(sends,2);
    let reserved,meta=null;
    ctx.blobs.head=async key=>{
      if(reserved)assert.equal(key,reserved);
      return meta;
    };
    ctx.tool.generate_media=async(_,options)=>{
      sends++;
      reserved=options.key;
      assert.match(reserved,/^mp-gen-[0-9a-f-]{36}$/);
      throw Error('reply lost');
    };
    assert.equal((await rpc(req(render,lost,3))).data.stage,'unknown');
    const poll=()=>get('/api/gen/result/'+lost.id);
    const snapshot=()=>db.prepare('SELECT seq,body FROM mp_installation').get();
    const claimed=snapshot();
    assert.equal((await poll()).data.stage,'unknown');
    const head=ctx.blobs.head;
    ctx.blobs.head=async()=>{throw Error('private storage detail');};
    assert.deepEqual((await poll()).data,{id:lost.id,node:image,stage:'unavailable'});
    ctx.blobs.head=head;
    meta={key:'foreign',sizeBytes:3,contentType:'image/png'};
    assert.equal((await poll()).data.stage,'invalid');
    meta={key:reserved,sizeBytes:3,contentType:'image/png'};
    assert.equal((await poll()).data.url,'./blobs/'+reserved);
    assert.deepEqual(snapshot(),claimed);
    assert.equal((await rpc(req(render,{...lost,id:crypto.randomUUID()},4))).status,409);
    const recovered={...attach,id:lost.id};
    meta.sizeBytes=4;
    assert.equal((await rpc(req(finish,recovered,4))).status,422);
    meta.sizeBytes=3;
    assert.equal((await rpc(req(finish,recovered,4))).data.id,lost.id);
    assert.equal((await poll()).data.stage,'saved');
    assert.equal(sends,3);
    // The host can complete even if the second snapshot write is rejected.
    const conflict={...request,id:crypto.randomUUID()};
    reserved=undefined;
    meta=null;
    ctx.tool.generate_media=async(_,{key})=>{
      sends++;
      reserved=key;
      meta={key,sizeBytes:3,contentType:'image/png'};
      return {blobKey:key,bytes:3,contentType:meta.contentType};
    };
    db.exec(`CREATE TEMP TRIGGER reject_receipt BEFORE UPDATE OF body ON mp_installation
      WHEN instr(NEW.body,'"receipt":{')>0 BEGIN SELECT RAISE(IGNORE); END`);
    assert.equal((await rpc(req(render,conflict,5))).data.stage,'unsaved');
    db.exec('DROP TRIGGER reject_receipt');
    const stored=snapshot();
    assert.equal((await get('/api/gen/result/'+conflict.id)).data.url,'./blobs/'+reserved);
    assert.equal((await rpc(req(render,conflict,6))).status,409);
    assert.deepEqual(snapshot(),stored);
    assert.equal(sends,4);
    delete ctx.tool;
    delete ctx.blobs;
  });
  db.exec('ROLLBACK TO owner_test; RELEASE owner_test');
  const actor={...scope,verified:true,permission:'installationSync'};
  const progress=steps.map(step=>({step,item:'阶段结论',result:'通过',at:new Date().toISOString(),evidence:'offline',counts:'1/1',next:'continue'}));
  const first=core.syncRequest({...scope,progress:progress.slice(0,1)},scope,null);
  assert.equal((await sync({...actor,verified:false},first)).status,403);
  const report={...scope,progress:progress.slice(0,1)};
  assert.equal((await syncReport({...actor,build:'old'},report,null)).status,403);
  assert.equal((await call({op:'syncReport',actor,report})).status,403);
  assert.equal(await load(),null);
  const saved=await syncReport(actor,report,null);
  assert.equal(saved.status,200);
  assert.equal((await call(check)).status,409);
  assert.equal((await call(read)).data.recordCount,1);
  assert.equal(saved.snapshot.recordCount,1);
  assert.equal(saved.snapshot.build,tag);
  assert.equal(saved.snapshot.entryReady,false);
  assert.equal((await syncReport(actor,report,null)).data.duplicate,true);
  assert.equal((await call(read)).data.build,tag);
  assert.equal((await sync(actor,first)).data.duplicate,true);
  const prefix=await load();
  assert.equal(await core.confirmedSnapshot(scope,{...prefix,phase:'blocked'},saved.data),null);
  assert.equal(await core.confirmedSnapshot(scope,null,saved.data),null);
  const next=core.syncRequest({...scope,progress},scope,prefix);
  assert.equal((await sync(actor,{...next,prevHash:'wrong'})).status,409);
  assert.equal((await syncReport(actor,{...scope,progress},null)).status,409);
  assert.equal((await syncReport(actor,{...scope,progress},prefix)).snapshot.recordCount,10);
  const {seq,hash}=await load();
  const admin={...actor,permission:'deliver'};
  const record={...admin,seq,hash,limits:[]};
  const review={...record,installationExit:0};
  const approval={...record,approved:true};
  assert.equal((await deliver(admin,review,{approved:true})).status,403);
  assert.equal((await deliver(admin,review,{...approval,hash:prefix.hash})).status,403);
  assert.equal((await call(read)).data.entryReady,false);
  assert.equal((await call(create)).status,403);
  assert.equal((await deliver(admin,review,approval)).status,200);
  assert.equal((await call(read)).data.build,tag);
  // The protected delivery record and the ledger must still match on each read.
  db.exec('SAVEPOINT corrupt_ready');
  for(const delta of [{build:'stale'},{seq:seq+1},{hash:prefix.hash},{partialApproved:true}]){
    const value=JSON.parse(db.prepare('SELECT delivery FROM mp_installation').get().delivery);
    db.prepare('UPDATE mp_installation SET delivery=?').run(JSON.stringify({...value,...delta}));
    assert.equal((await call(read)).status,409);
    assert.equal((await call(create)).status,409);
    db.exec('ROLLBACK TO corrupt_ready');
  }
  db.prepare('UPDATE mp_installation SET ledger=?').run(JSON.stringify(prefix));
  assert.equal((await call(read)).status,409);
  db.exec('ROLLBACK TO corrupt_ready; RELEASE corrupt_ready');
  const status=await call({op:'request',method:'GET',path:'/api/status'});
  assert.deepEqual(status.data.services.candidates.sort(),candidates);
  assert.equal(status.data.features.continuation,false);
  assert.equal((await call(read)).data.entryReady,true);
  await assert.rejects(denied.conversation(question),{status:403});
  await assert.rejects(allow.conversation({...question,data:{text:'列出项目'}}),{status:422});
  await assert.rejects(allow.image({prompt:'海边'}),{status:501});
  const request={requestId:'shot1',project:'test',seconds:30,prompt:'Lighthouse'};
  await assert.rejects(allow.video(request),{status:501});
  assert.equal(core.video2Api(),null);
  assert.throws(()=>core.video2Api({enabled:true}),{status:503});
  assert.equal(core.image2Api(),null);
  assert.throws(()=>core.image2Api({enabled:true}),{status:503});
  const refs=[{asset:'frame',revision:2,use:'人物'},{asset:'place',revision:1,use:'场景'}];
  const edit={requestId:'edit',project:'test',references:refs,prompt:'Lighthouse',ratio:'16:9'};
  const assets=refs.map(({asset,revision},i)=>({asset,revision,mime:i?'image/png':'image/webp',fileId:'file-'+i}));
  const editGrant={approved:true,model:'muse-image-2.0',branch:'referenceImage',requestId:'edit',project:'test',
    request:core.mediaRequest('referenceImage',edit),assets};
  const claimed=new Set(),edits=[],editSaved=[];
  const image2=core.image2Api({enabled:true,apiKey:'mock-only',jobs:{
    resolve:()=>editGrant,
    async claim(job){
      if(claimed.has(job.requestId))return false;
      claimed.add(job.requestId);return true;
    },
    async save(key,data){editSaved.push([key,data]);return {stored:true};}
  },async transport(url,options){
    edits.push([url,options.method,options.redirect,JSON.parse(options.body)]);
    if(edits.length>1)throw Error('response lost');
    return Response.json({data:[{b64_json:'YWJj'}]});
  }});
  const editRoute=services((id,send)=>send(),async()=>true,{referenceImage:image2});
  await assert.rejects(editRoute.image({...edit,references:[...refs].reverse()}),{status:403});
  await assert.rejects(editRoute.image({...edit,project:'wrong'}),{status:403});
  assets[0].revision++;
  await assert.rejects(editRoute.image(edit),{status:409});
  assets[0].revision--;
  const many={...edit,references:Array(11).fill(refs[0])};
  assert.throws(()=>image2.prepare(many,'edit',{...editGrant,request:core.mediaRequest('referenceImage',many),assets:Array(11).fill(assets[0])}),{status:422});
  assert.equal(claimed.size,0);
  assert.deepEqual(await editRoute.image(edit),{stored:true});
  await assert.rejects(editRoute.image(edit),{status:409});
  assert.deepEqual(edits,[['https://api.meta.ai/v1/images/edits','POST','error',{model:'muse-image-2.0',
    prompt:'Lighthouse\nImage 1: 人物\nImage 2: 场景',size:'2048x1152',output_format:'webp',
    images:[{file_id:'file-0'},{file_id:'file-1'}]}]]);
  editGrant.requestId=editGrant.request.requestId='lost';
  const ambiguous={...edit,requestId:'lost'};
  await assert.rejects(editRoute.image(ambiguous),{status:502});
  await assert.rejects(editRoute.image(ambiguous),{status:409});
  assert.equal(edits.length,2);
  assert.deepEqual(editSaved,[['edit','YWJj']]);
  const model='muse-video-2.0',sent=[],jobs=new Map();
  request.references=[{asset:'frame',revision:2,role:'image'}];
  const api=core.video2Api({enabled:true,apiKey:'mock-only',jobs:{
    resolve:(branch,requestId)=>({branch,requestId,model,approved:true,project:'test',assets:[{...assets[0],role:'image'}]}),
    async reserve(branch,key,body){
      if(branch!=='video'||body.duration!==30||jobs.has(key))return false;
      jobs.set(key,null);return true;
    },
    async save(key,job){jobs.set(key,job);return true;},
    async load(key){return jobs.get(key);}
  },async transport(url,options){
    sent.push([options.method,url]);
    assert.equal(options.headers.Authorization,'Bearer mock-only');
    assert.equal(options.redirect,'error');
    if(options.method==='POST'){
      assert.equal(JSON.parse(options.body).model,model);
      assert.deepEqual(JSON.parse(options.body).reference_images,[{file_id:'file-0'}]);
      if(sent.length>3)throw Error('lost reply');
      return Response.json({id:'job1',status:'queued',model});
    }
    if(url.endsWith('/content'))return new Response('mock',{headers:{'Content-Type':'video/mp4'}});
    return Response.json({model,id:'job1',status:'completed'});
  }});
  const route=services((id,send)=>send(),async()=>true,{video:api.binding('video')});
  assert.equal((await route.video(request)).status,'queued');
  await assert.rejects(api.content('shot1'),{status:409});
  await assert.rejects(route.video(request),{status:409});
  await assert.rejects(api.poll('foreign'),{status:409});
  assert.equal((await api.poll('shot1')).status,'completed');
  assert.equal(await new Response(await api.content('shot1')).text(),'mock');
  const endpoint='https://api.meta.ai/v1/videos';
  assert.deepEqual(sent,[['POST',endpoint],['GET',endpoint+'/job1'],['GET',endpoint+'/job1/content']]);
  const lost={...request,requestId:'shot2'};
  await assert.rejects(route.video(lost),{status:502});
  await assert.rejects(route.video(lost),{status:409});
  assert.equal(sent.length,4);
  assert.equal(outbound.length,0);
  assert.equal((await allow.conversation(question)).text,'offline');
  assert.equal(outbound.length,1);
  assert.equal(JSON.parse(outbound[0].prompt).agent.path,'answer');
  assert(outbound[0].opts.schema);
  const chat={...question,data:{text:'列出没有素材的镜头',context:{shots:[{visual:'灯塔',linked:false},{visual:'船票',linked:true}]}}};
  ctx.inference.complete=async(prompt,opts)=>{
    outbound.push({prompt,opts});
    return outbound.length===2?{read:'unlinkedShots'}:{text:'灯塔',suggestions:[]};
  };
  assert.equal((await allow.conversation(chat)).text,'灯塔');
  assert.equal(outbound.length,3);
  assert.deepEqual(JSON.parse(outbound[2].prompt).shots,[{visual:'灯塔',linked:false}]);
  ctx.inference.complete=async()=>({read:'write'});
  await assert.rejects(allow.conversation(chat));
  const asset={asset:'sample',revision:2};
  const media={
    transcribe:{source:{...asset,mime:'audio/wav'}},
    dictation:{session:'a',index:0,rate:16000,pcm:[0,-1],final:false},
    referenceImage:{prompt:'蓝色',ratio:'9:16',references:[{...asset,use:'人物'},{asset:'scene',revision:3,use:'场景'}]},
    video:{prompt:'航行',seconds:30,references:[]},
    longVideo:{prompt:'航行',seconds:12,references:[{...asset,role:'previous'}],ratio:'9:16'},
    editing:{cuts:[{...asset,start:0,end:24}]}
  };
  for(const [branch,data] of Object.entries(media)){
    const method=branch==='referenceImage'?'image':branch;
    const input={...data,requestId:'req',project:'p',extra:'do not send'};
    const seen=[];
    const grant={approved:true,branch,requestId:'req',project:'p',session:'a',nextIndex:0,closed:false,
      assets:['video','dictation'].includes(branch)?[]:[{...asset,mime:data.source?.mime??'image/png',frames:24}]};
    if(branch==='referenceImage')grant.assets.push({asset:'scene',revision:3,mime:'image/jpeg'});
    if(branch==='longVideo')Object.assign(grant.assets[0],{role:'previous',mime:'video/mp4',frames:720,fps:24,rotation:0,size:'720x1280'});
    const provider={resolve:()=>grant,prepare:r=>({request:r}),invoke:async args=>{seen.push(args);return 'sent';}};
    const withProvider=services((id,send)=>{assert.equal(id,branch);return send();},async()=>true,{[branch]:provider});
    await assert.rejects(allow[method](input),{status:501});
    await assert.rejects(withProvider[method]({...input,project:''}),{status:422});
    await assert.rejects(withProvider[method]({...input,project:'foreign'}),{status:403});
    await assert.rejects(withProvider[method]({...input,requestId:'foreign'}),{status:403});
    if(branch==='dictation')await assert.rejects(withProvider[method]({...input,index:1}),{status:409});
    if(branch==='editing')await assert.rejects(withProvider[method]({...input,cuts:[{...asset,start:0,end:25}]}),{status:422});
    if(grant.assets.length){
      grant.assets[0].revision++;
      await assert.rejects(withProvider[method](input),{status:409});
      grant.assets[0].revision--;
    }
    assert.equal(seen.length,0);
    assert.equal(await withProvider[method](input),'sent');
    assert.deepEqual(seen,[{request:{requestId:'req',project:'p',...data}}]);
    let claimed=false;
    const jobs=[];
    Object.assign(grant,{request:core.mediaRequest(branch,input),model:'muse-video-2.0'});
    grant.assets.forEach((a,i)=>Object.assign(a,{fileId:i?'scene':'fixture',role:a.role??'image'}));
    const ports=core.mediaProviders({[branch]:{
      resolve:key=>key==='req'?grant:null,
      claim:async()=>!claimed&&(claimed=true),
      send:async job=>jobs.push(job)
    }});
    const callJob=services((id,send)=>send(),async()=>true,ports)[method];
    await assert.rejects(callJob({...input,project:'wrong'}),{status:403});
    if(branch==='referenceImage'){
      await assert.rejects(callJob({...input,references:[...data.references].reverse()}),{status:403});
      await assert.rejects(callJob({...input,ratio:'16:9'}),{status:403});
    }
    if(data.prompt)await assert.rejects(callJob({...input,prompt:'changed'}),{status:403});
    assert.equal(claimed,false);
    await callJob(input);
    await assert.rejects(callJob(input),{status:409});
    assert.equal(jobs.length,1);
    const {body}=jobs[0];
    assert.doesNotMatch(JSON.stringify(body),/do not send/);
    if(branch==='dictation')assert.deepEqual([...body.bytes],[0,0,255,255]);
    if(branch==='transcribe')assert.equal(body.source.fileId,'fixture');
    if(branch==='referenceImage'){
      assert.equal(body.ratio,'9:16');
      assert.deepEqual(body.images.map(r=>[r.fileId,r.use,r.revision]),[['fixture','人物',asset.revision],['scene','场景',3]]);
    }
    if(branch==='editing')assert.deepEqual([body.unit,body.cuts[0].end],['frame',24]);
    if(data.seconds){
      assert.deepEqual(body.shots.map(s=>[s.model,s.duration]),[['muse-video-2.0',data.seconds]]);
      assert.throws(()=>core.mediaRequest(branch,{...input,segments:[6,6]}));
    }
    if(branch==='longVideo'){
      assert.equal(body.shots[0].previous_video.file_id,'fixture');
      assert.equal(body.shots[0].ratio,'9:16');
      assert.throws(()=>core.mediaRequest(branch,{...input,references:[asset]}));
    }
  }
  assert.equal((await sync(actor,first)).status,409);
  assert.deepEqual((await Promise.all([call(create),call(create)])).map(r=>r.status).sort(),[200,409]);
  assert.equal((await call({op:'request',method:'GET',path:'/api/t/projects'})).data.length,1);
  const hashBytes=bytes=>createHash('sha256').update(bytes).digest('hex');
  const bytes=Buffer.alloc(680000,5);
  bytes[131072]=18;
  bytes[3*131072]=11;
  const start={op:'begin',path:'/api/files?name=manual.mp4',size:bytes.length,mime:'video/mp4',sha:hashBytes(bytes)};
  assert.equal((await call(start)).status,413);
  db.exec(core.transferPartsDDL);
  assert.equal((await call({...start,size:64*1024*1024+1})).status,413);
  const upload=(await call(start)).data.id;
  const finish={...start,op:'commit',method:'POST',expected:1,id:upload};
  for(let i=0;i*131072<bytes.length;i++){
    const data=bytes.subarray(i*131072,(i+1)*131072);
    const put={op:'put',id:upload,index:i,base64:data.toString('base64'),sha:hashBytes(data)};
    assert.equal((await call(put)).status,200);
    if(!i){
      assert.equal((await call(finish)).status,409);
      assert.deepEqual((await call(start)).data,{id:upload,received:[0]});
      assert.equal((await call(put)).status,200);
    }
  }
  assert.equal((await call(finish)).status,200);
  assert.equal((await call(finish)).status,409);
  const parts=[];
  for(let i=0;i*131072<bytes.length;i++)parts.push(Buffer.from((await call({op:'get',id:upload,index:i})).data.base64,'base64'));
  assert.deepEqual(Buffer.concat(parts),bytes);
  assert(db.prepare('SELECT length(body) n FROM mp_installation').get().n<8192);
  const group={op:'get',id:upload,index:0,count:4};
  for(let count=1;count<=4;count++){
    const before=snapshots,prior=partReads;
    const batch=await call({...group,count});
    assert.equal(batch.status,200);
    assert.equal(snapshots-before,1);
    assert.equal(partReads-prior,1,'expand each group with one scoped lookup, including duplicate digests');
    assert.deepEqual(batch.data.map(part=>Buffer.from(part.base64,'base64')),parts.slice(0,count));
  }
  assert.equal((await call({...group,index:parts.length-1,count:2})).status,404);
  assert.equal((await call({...group,count:5})).status,400);
  assert.equal((await call(group,{...viewer,isOwner:false})).status,403);
  db.exec('SAVEPOINT corrupt_fragment');
  db.exec("UPDATE mp_transfer_parts SET base64='AAAA'");
  assert.equal((await call(group)).status,500);
  db.exec('ROLLBACK TO corrupt_fragment; RELEASE corrupt_fragment');
  db.exec("UPDATE mp_installation SET state='locked'");
  assert.equal((await call(group)).status,403);
  assert.equal((await call({op:'get',id:upload,index:0})).status,403);
  assert.equal((await call(read)).data.entryReady,false);
  assert.equal((await call(create)).status,403);
  appendFileSync(join(server,'adapter.ts'),' ');
  assert.throws(()=>verify(dir,dir,target.slug));
});

test('compiled evidence binds the target, both captures and both original inventories',async t=>{
  const kit=mkdtempSync(join(tmpdir(),'mp-kit-'));
  t.after(()=>rmSync(kit,{recursive:true,force:true}));
  const {tag,files}=await buildHost(join(kit,'hatch'));
  const manifest=sources();
  const item=(path,content)=>({path,bytes:Buffer.byteLength(content),sha256:createHash('sha256').update(content).digest('hex')});
  const originals=[...manifest.files,...manifest.server,item('manifest.json',JSON.stringify(manifest,null,2)+'\n')];
  const actual=[...files,item('server/src/target.ts',`export const target={slug:"offline",build:"${tag}"};\n`)];
  const put=(name,data)=>writeFileSync(join(kit,name+'.json'),JSON.stringify(data));
  const staged=join(kit,'stage'),mounted=join(kit,'mounted');
  stage(staged);
  const manifestPath=join(staged,'manifest.json');
  writeFileSync(manifestPath,JSON.stringify(manifest,null,2)+'\n');
  cpSync(join(kit,'hatch'),mounted,{recursive:true});
  writeFileSync(join(mounted,'server/src/target.ts'),`export const target={slug:"offline",build:"${tag}"};\n`);
  const collect=phase=>measure(phase,'hatch',staged,mounted,'offline',kit,kit);
  assert.throws(()=>collect('after'));
  assert.equal(collect('before').originals,originals.length);
  assert.throws(()=>collect('before'));
  appendFileSync(manifestPath,' ');
  assert.throws(()=>collect('after'));
  writeFileSync(manifestPath,JSON.stringify(manifest,null,2)+'\n');
  assert.equal(collect('after').mounted,actual.length);
  const check=(target='offline')=>verifyCompiled({target,build:tag},kit,'hatch',kit);
  const receipt=check();
  assert.deepEqual(receipt.received,manifest.files);
  assert.deepEqual(receipt.serverReceived,manifest.server);
  assert.deepEqual(receipt.evidence,{});
  assert.deepEqual(receipt.built,[]);
  assert.equal(receipt.build,tag);
  const live=ownerPage=>verifyCompiled({target:'offline',build:tag,effective:true,frontend:{ownerPage}},kit,'hatch',kit);
  const observed={initialBuild:tag,reopenedBuild:tag,evidence:'offline first',reopenEvidence:'offline reopen',
    operator:'owner',authorizationEvidence:'offline consent',environment:'host',private:true,target:'offline'};
  assert.equal(live(observed).build,tag);
  assert.throws(()=>live(null),/同构建标签/);
  assert.throws(()=>live({...observed,reopenedBuild:'old'}),/同构建标签/);
  assert.throws(()=>live({...observed,initialBuild:'old'}),/同构建标签/);
  assert.throws(()=>live({...observed,evidence:' '}),/页面证据/);
  assert.throws(()=>check('other'));
  const privateDir=join(kit,'private');
  const fill=()=>configurePrivate(mounted,join(kit,'hatch'),'offline');
  assert.throws(fill);
  cpSync(join(kit,'hatch/server/src/target.ts'),join(mounted,'server/src/target.ts'));
  assert.equal(fill().tag,tag);
  assert.throws(fill);
  assert.throws(()=>verify(mounted,join(kit,'hatch'),'offline'));
  assert.throws(()=>measure('before','hatch',staged,mounted,'offline',privateDir,kit));
  for(const phase of ['before','after'])measure(phase,'private',staged,mounted,'offline',privateDir,kit);
  assert.deepEqual(verifyCompiled({target:'offline',build:tag},privateDir,'private',kit),receipt);
  assert.throws(()=>verifyCompiled({target:'offline',build:tag},privateDir,'hatch',kit));
  put('capture-after-build',{tag,configured:true,actual:actual.slice(1)});
  assert.throws(()=>check());
  put('capture-after-build',{tag,configured:true,actual});
  put('stage-received',{files:originals.slice(1)});
  assert.throws(()=>check());
});

test('two durable import rounds, idempotent retry and atomic rejection of collisions',async()=>{
  const {conditionalStore,importTables}=await import('../prototype/install/records.mjs');
  const scope={user:'a',target:'copy',version:'1',build:'b'};
  let state={...scope,entryReady:true,body:'[]',seq:0};
  const store=conditionalStore(async()=>state,async(_,seq,body)=>{
    state={...state,body,seq:seq+1};
    return state.seq;
  });
  const a={kind:'projects',id:'train',value:{id:'train',title:'Train'}};
  const run=(i,rows=[a])=>importTables(store,scope,rows,'copy',i);
  const first=await run(1);
  assert.deepEqual(await run(1),first);
  assert.equal(state.seq,1);
  assert.deepEqual((await run(2)).idMap,first.idMap);
  const before=state;
  await assert.rejects(run(3,[{kind:'ideas',id:'new',value:{id:'new'}},{...a,value:{id:'train',title:'Changed'}}]),{status:409});
  assert.equal(state,before);
  assert.equal(state.seq,2);
});

test('Video 2 uses scoped file IDs, exact timing and separate polling; never silently trims references',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'mp-video2-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  await buildHost(dir);
  const {video2Request,video2Job}=await import(join(dir,'server/src/core.mjs'));
  const model='muse-video-2.0';
  const assets=[
    {asset:'a',revision:2,role:'image',fileId:'file-a',mime:'image/png'},
    {asset:'b',revision:2,role:'video',videoId:'video_b',mime:'video/mp4',frames:96,size:'1280x720',fps:24,rotation:0},
    {asset:'c',revision:2,role:'audio',fileId:'file-c',mime:'audio/wav',bytes:1000}
  ];
  const grant={approved:true,model,branch:'video',requestId:'req',project:'p',assets};
  const input={requestId:'req',project:'p',prompt:'@Image1 @Video1 @Audio1',seconds:30,
    references:assets.map(({asset,revision,role})=>({asset,revision,role})),apiKey:'discard',reference_videos:[{video_url:'untrusted'}]};
  const map=(q={},g={})=>video2Request('video',{...input,...q},{...grant,...g});
  assert.deepEqual(map(),{model,prompt:input.prompt,duration:30,resolution:'720p',ratio:'16:9',
    reference_images:[{file_id:'file-a'}],reference_videos:[{video_id:'video_b'}],reference_audios:[{file_id:'file-c'}]});
  for(const q of [{seconds:3},{seconds:31},{seconds:4.5},{ratio:'2:1'},{prompt:'@video1'},{prompt:'@Image2'},{cuts:[]}])
    assert.throws(()=>map(q),{status:422});
  for(const g of [{approved:false},{project:'x'},{requestId:'x'},{branch:'longVideo'},{assets:[]}])
    assert.throws(()=>map({},g),{status:403});
  for(const patch of [{fps:25},{rotation:90},{frames:721},{frames:95},{size:'1920x1080'}])
    assert.throws(()=>map({},{assets:[assets[0],{...assets[1],...patch},assets[2]]}),{status:422});
  assert.throws(()=>map({},{assets:[{...assets[0],revision:3},...assets.slice(1)]}),{status:409});
  const previous={...assets[1],role:'previous'};
  const continuation=(ratio='16:9')=>video2Request('longVideo',{...input,prompt:'Continue',seconds:4,references:[previous],ratio},
    {...grant,assets:[previous],branch:'longVideo'});
  assert.deepEqual(continuation().previous_video,{video_id:'video_b'});
  assert.throws(()=>continuation('9:16'),{status:422});
  const job={model,id:'video_A',status:'queued'};
  assert.equal(video2Job(job).poll,'/v1/videos/video_A');
  assert.equal(video2Job({...job,status:'in_progress'},job.id).poll,'/v1/videos/video_A');
  assert.throws(()=>video2Job(job,'video_B'),{status:409});
  assert.equal(video2Job({...job,status:'completed'},job.id).content,'/v1/videos/video_A/content');
  assert.deepEqual(video2Job({...job,status:'failed',error:{retryable:false}}),{id:job.id,status:'failed',retryable:false});
});

test('workspace transfer between separate SQLite files preserves bytes, keeps destination locked and rejects replay',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'mp-move-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const {tag}=await buildHost(dir);
  const server=join(dir,'server/src');
  const core=await import(join(server,'core.mjs'));
  const ts=['adapter.ts','actions.ts'].map(f=>stripTypeScriptTypes(readFileSync(join(server,f),'utf8'))
    .replace(/^import .*;$/gm,'').replace(/^export /gm,'')).join('\n');
  const z=new Proxy(()=>{}, {get:()=>z,apply:()=>z});
  const connect=new Function('defineAction','z','sql','target',...Object.keys(core),ts+'\nreturn {Actions,installer};');
  async function space(slug,fresh){
    const db=new DatabaseSync(join(dir,slug+'.sqlite'));
    if(fresh)db.exec(readFileSync(join(dir,'schema.sql'),'utf8'));
    const {Actions,installer}=connect(a=>a,z,sql,{slug,build:tag},...Object.values(core));
    const ctx={viewer:{source:'local',authenticated:true,isOwner:true,userId:'a',ownerUserId:'a',spaceSlug:slug},
      slug,invocationId:'call',db:()=>({all:async({text,values})=>db.prepare(text).all(...values)})};
    const service=await installer(ctx),{scope}=service;
    const call=async q=>JSON.parse((await Actions.musepot.handler(ctx,{payload:JSON.stringify(q)})).result);
    if(fresh){
      const progress=steps.map(step=>({step,item:'阶段结论',result:'通过',at:new Date().toISOString(),evidence:'offline',counts:'1/1',next:'continue'}));
      const actor={...scope,verified:true,permission:'installationSync'};
      assert.equal((await service.sync(actor,core.syncRequest({...scope,progress},scope,null))).status,200);
    }
    const unlock=async(migration,expected=200,approved=migration?.grant.sha256)=>{
      const {seq,hash}=await service.load();
      const admin={...scope,verified:true,permission:'deliver'};
      const record={...admin,seq,hash,limits:[],migrationSha256:migration?.grant.sha256};
      assert.equal((await service.deliver(admin,{...record,installationExit:0},{...record,approved:true,migrationSha256:approved},migration)).status,expected);
    };
    return {db,call,unlock,...service};
  }
  const a=await space('source',true),b=await space('destination',true);
  const out={...a.scope,permission:'export',verified:true,approved:true,peer:b.scope.user};
  assert.equal((await a.exportWorkspace(out)).status,409);
  await a.unlock();
  const project={op:'request',method:'POST',path:'/api/projects/quick-create',expected:0,body:{title:'灯塔'}};
  assert.equal((await a.call(project)).status,200);
  const bytes=Buffer.alloc(131329,10);
  const digest=b=>createHash('sha256').update(b).digest('hex');
  const file={path:'/api/files?name=test.bin',size:bytes.length,mime:'application/octet-stream',sha:digest(bytes)};
  const start=await a.call({op:'begin',...file});
  const id=start.data.id;
  await assert.rejects(a.exportWorkspace(out),{status:409});
  for(let i=0;i<2;i++){
    const chunk=bytes.subarray(i*131072,(i+1)*131072);
    assert.equal((await a.call({op:'put',id,index:i,base64:chunk.toString('base64'),sha:digest(chunk)})).status,200);
  }
  assert.equal((await a.call({op:'commit',id,expected:1})).status,409);
  assert.equal((await a.call({op:'commit',method:'POST',...file,id,expected:1})).status,200);
  assert.equal((await a.exportWorkspace({...out,verified:false})).status,403);
  const copy=await a.exportWorkspace(out);
  assert.equal(copy.stats.bytes,bytes.length);
  assert(!copy.raw.includes('entryReady'));
  const restore={...b.scope,permission:'restore',verified:true,approved:true,peer:a.scope.user,sha256:copy.sha256};
  assert.equal((await b.restoreWorkspace(restore,copy.raw+' ')).status,403);
  assert.equal((await b.restoreWorkspace({...restore,peer:'f'.repeat(64)},copy.raw)).status,409);
  const corrupted=JSON.parse(copy.raw);
  corrupted.body=corrupted.body.replace(digest(bytes),'0'.repeat(64));
  const raw=JSON.stringify(corrupted);
  await assert.rejects(b.restoreWorkspace({...restore,sha256:digest(raw)},raw),{status:422});
  const get={op:'request',method:'GET',path:'/api/t/projects'};
  assert.equal((await b.call(get)).status,403);
  const results=await Promise.all([b.restoreWorkspace(restore,copy.raw),b.restoreWorkspace(restore,copy.raw)]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  assert.equal((await b.call(get)).status,403);
  assert.equal((await b.call({op:'restoreWorkspace',raw:copy.raw})).status,403);
  b.db.close();
  const reopened=await space('destination',false);
  assert.equal((await reopened.restoreWorkspace(restore,copy.raw)).status,409);
  await reopened.unlock(undefined,409);
  await reopened.unlock({grant:restore,raw:copy.raw});
  assert.deepEqual(await reopened.call(get),await a.call(get));
  const parts=await Promise.all([0,1].map(async index=>Buffer.from((await reopened.call({op:'get',id,index})).data.base64,'base64')));
  assert.deepEqual(Buffer.concat(parts),bytes);
  assert.equal((await reopened.call(project)).status,409);
  assert.equal((await a.exportWorkspace(out)).sha256,copy.sha256);
  // The full reference project exceeds 512 KiB once its six JPEGs are encoded.
  const sample=JSON.parse(readFileSync(new URL('../docs/reference-data.json',import.meta.url)));
  const records=Object.entries(sample.tables).flatMap(([kind,rows])=>rows.map(value=>({kind,id:value.id,value})));
  for(const {id,base64} of sample.files){
    records.push({kind:'_parts',id:id+':0',value:{id,index:0,sha:digest(Buffer.from(base64,'base64')),base64}});
  }
  const body=JSON.stringify(records);
  assert(Buffer.byteLength(body)>512*1024);
  const c=await space('large',true);
  const full=JSON.stringify({...JSON.parse(copy.raw),destination:c.scope.user,body});
  const approval={...restore,...c.scope,sha256:digest(full)};
  await assert.rejects(c.restoreWorkspace(approval,full),{status:413});
  assert.equal(c.db.prepare("SELECT seq FROM mp_installation").get().seq,0);
  const split={...approval,splitMedia:true};
  c.db.exec(`CREATE TRIGGER stop_stage BEFORE INSERT ON mp_transfer_parts
    WHEN (SELECT count(*) FROM mp_transfer_parts)=2 BEGIN SELECT RAISE(ABORT,'interrupted'); END`);
  await assert.rejects(c.restoreWorkspace(split,full),/interrupted/);
  assert.equal(c.db.prepare("SELECT seq FROM mp_installation").get().seq,0);
  assert.equal((await c.verifyWorkspace(split,full)).status,409);
  c.db.exec('DROP TRIGGER stop_stage');
  const moved=await c.restoreWorkspace(split,full);
  assert.equal(moved.status,200);
  assert.deepEqual(moved.stats,{files:6,bytes:435710,records:44});
  assert.equal((await c.restoreWorkspace(split,full)).status,409);
  assert.equal(c.db.prepare('SELECT count(*) n FROM mp_transfer_parts').get().n,6);
  assert.equal((await c.call(get)).status,403);
  c.db.close();
  const d=await space('large',false);
  assert.equal((await d.verifyWorkspace({...split,approved:false},full)).status,403);
  assert.deepEqual(await d.verifyWorkspace(split,full),moved);
  await d.unlock({grant:split,raw:full});
  const again=await d.exportWorkspace({...out,...d.scope,peer:a.scope.user,splitMedia:true});
  assert.equal(JSON.parse(again.raw).body,body);
  for(const {id,base64} of sample.files)
    assert.equal((await d.call({op:'get',id,index:0})).data.base64,base64);
  assert.equal((await d.call(get)).data[0].title,sample.tables.projects[0].title);
  d.db.exec("UPDATE mp_transfer_parts SET base64='AAAA'");
  assert.equal((await d.call({op:'get',id:sample.files[0].id,index:0})).status,500);
  await assert.rejects(d.exportWorkspace({...out,...d.scope,peer:a.scope.user,splitMedia:true}));
  d.db.close();
  // Real installer methods, two independent files, interrupted staging and fresh verification.
  const e=await space('detached',true);
  const media=Buffer.alloc(270000,27);
  const info={path:'/api/files?name=test.mp4',size:media.length,mime:'video/mp4',sha:digest(media)};
  const video=(await a.call({op:'begin',...info})).data.id;
  for(let index=0;index<3;index++){
    const buf=media.subarray(index*131072,(index+1)*131072);
    assert.equal((await a.call({op:'put',id:video,index,sha:digest(buf),base64:buf.toString('base64')})).status,200);
  }
  assert.equal((await a.call({op:'commit',method:'POST',...info,id:video,expected:2})).status,200);
  const send={...out,splitMedia:true,peer:e.scope.user};
  const packet=await a.exportWorkspace(send);
  const manifest=JSON.parse(packet.raw);
  assert.equal(manifest.format,'musepot-workspace-2');
  const ids=[...new Set(JSON.parse(manifest.body).filter(r=>r.kind==='_media').flatMap(r=>r.value.parts))];
  assert.equal(ids.length,4);
  const receive={...restore,...e.scope,splitMedia:true,sha256:packet.sha256};
  assert.equal((await e.restoreWorkspace({...receive,splitMedia:false},packet.raw)).status,409);
  assert.equal((await a.exportPart(send,manifest.seq+1,ids[0])).status,409);
  for(const id of ids){
    const part=await a.exportPart(send,manifest.seq,id);
    assert.equal(part.status,200);
    assert.equal((await e.stagePart(receive,packet.raw,id,'bad')).status,422);
    assert.equal((await e.stagePart({...receive,verified:false},packet.raw,id,part.data)).status,403);
    for(let i=0;i<2;i++)assert.equal((await e.stagePart(receive,packet.raw,id,part.data)).status,200);
    if(id===ids[0]){
      await assert.rejects(e.restoreWorkspace(receive,packet.raw));
      assert.equal(e.db.prepare('select seq from mp_installation').get().seq,0);
    }
  }
  assert.equal((await e.restoreWorkspace(receive,packet.raw)).status,200);
  assert.equal((await e.restoreWorkspace(receive,packet.raw)).status,409);
  e.db.close();
  const back=await space('detached',false);
  assert.equal((await back.verifyWorkspace(receive,packet.raw)).status,200);
  const migration={grant:receive,raw:packet.raw};
  await back.unlock(undefined,409);
  await back.unlock(migration,403,'0'.repeat(64));
  await back.unlock({...migration,raw:packet.raw+' '},403);
  const old=back.db.prepare('select * from mp_transfer_parts limit 1').get();
  back.db.prepare("UPDATE mp_transfer_parts SET base64='AAAA' WHERE digest=?").run(old.digest);
  await assert.rejects(back.verifyWorkspace(receive,packet.raw));
  await assert.rejects(back.unlock(migration),/Invalid stored fragment/);
  assert.equal((await back.call(get)).status,403);
  back.db.prepare('UPDATE mp_transfer_parts SET base64=? WHERE digest=?').run(old.base64,old.digest);
  await back.unlock(migration);
  assert.equal((await back.call(get)).status,200);
  assert.equal((await back.verifyWorkspace(receive,packet.raw)).status,409);
  back.db.close();
  a.db.close();reopened.db.close();
});
