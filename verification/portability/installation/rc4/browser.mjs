// Developer-only. Run from the repository with <kit>/hatch <empty-output> --product.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {build} from 'esbuild';
import {chromium,webkit} from 'playwright';
import {verify} from '../../../../tools/space-host.mjs';

const single=process.argv[5]==='--one-click';
const trial=process.argv[5]==='--trial',personal=single||process.argv[5]==='--private';
let installations=0;
const hatch=resolve(process.argv[2]),out=resolve(process.argv[3]);
assert.equal(process.argv[4],'--product');
const {tag,revision}=verify(hatch);
const {fixture}=await import(pathToFileURL(join(hatch,'../acceptance/mock.mjs')));
const {outputFiles}=await build({
  stdin:{contents:`import {createRoot} from 'react-dom/client';
    import {createApp} from './workbench.mjs';
    const App=createApp({musepot:(args,signal)=>{
      const {op,request}=JSON.parse(args.payload);
      if(op==='ownerPrivate'&&request){
        const cancellable=request.method==='GET'||['get','put','begin'].includes(request.op);
        if(cancellable!==(signal instanceof AbortSignal))throw Error('Incorrect SDK signal');
      }
      return window.rpc(args).then(reply=>{
        if(reply.dropped)throw Object.assign(Error('no response'),{status:0});
        return reply;
      });
    }});
    createRoot(document.querySelector('main')).render(<App/>);`,loader:'tsx',resolveDir:join(hatch,'client/src')},
  jsx:'automatic',format:'esm',bundle:true,write:false,nodePaths:[resolve('node_modules')]
});
const css=readFileSync(join(hatch,'client/src/workbench.css'),'utf8');
mkdirSync(out);
for(const engine of [chromium,webkit]){
  const browser=await engine.launch();
  const native=single&&!!process.env.MP_CANVAS_TEST;
  const legacy=native&&process.env.MP_STORED_WEBP;
  const original=native&&readFileSync(legacy||'prototype/tests/media/1.jpg');
  const mime=legacy?'image/webp':'image/jpeg';
  let generated=0,blobReads=0,attachments=0,interrupted=false;
  let agentReads=0, slowRead=false,groupReads=0;
  const reopenTest=process.env.MP_REOPEN_TEST==='1';
  if(reopenTest)assert(native);
  const positionWrites=[];
  let canvasReads=0,previewFile,failedGroup;
  const dropPreview=process.env.MP_PREVIEW_DROP==='1';
  const streaming=process.env.MP_STREAM_TEST==='1';
  const tail=Promise.withResolvers();
  const stall=streaming&&process.env.MP_STREAM_STALL==='1';
  let cut=false,starts=0;
  let metadata=0,held=0;
  let disconnected=dropPreview,lostParts=0;
  const recoveredParts=[];
  let blocked='',blockedCalls=0;
  const reads=[];
  let storedKey,agentMessage,agentBlob,checks=0;
  const ownerReturn=!!process.env.MP_OWNER_RETURN;
  const stagedParts=new Map();
  const referenceImage=!!process.env.MP_AGENT_IMAGE;
  const sample=process.env.MP_AGENT_IMAGE||process.env.MP_AGENT_VIDEO;
  const sampleResult=sample&&readFileSync(sample);
  const cardVideo=process.env.MP_CARD_VIDEO;
  const manualBytes=cardVideo&&readFileSync(cardVideo);
  // Default blobs cannot be listed or removed, so the page saves fragments as before.
  const fileStore=process.env.MP_FILE_STORE==='1',step=fileStore?1048576:131072;
  const dropAt=manualBytes?.length>26*step?26:2;
  const manual={id:'',indices:[],commit:0,reads:0,probes:0};
  const agentTest=!!process.env.MP_AGENT_TEST;
  const adopted=fileStore&&!!sample&&!referenceImage;
  const recoverStaged=!!process.env.MP_AGENT_RECOVER;
  const resume=process.env.MP_RESUME_TEST==='1';
  if(resume)assert(native&&agentTest&&sampleResult&&!recoverStaged);
  const connection=process.env.MP_CONNECTION_TEST==='1';
  if(connection)assert(resume);
  let privateWrites=0,probes=0;
  let loseDraft=false,draftCalls=0;
  const transfer={begin:0,parts:[],commit:0,render:0,attach:0};
  let ready=false,polls=0,stagedStatus;
  const sha=b=>createHash('sha256').update(b).digest('hex');
  const chunks=sampleResult&&Array.from({length:Math.ceil(sampleResult.length/4194304)},(_,i)=>sampleResult.subarray(i*4194304,(i+1)*4194304));
  async function deliver(params){
    for(const [index,bytes] of chunks.entries()){
      const action=index===chunks.length-1?'returnmedia':'returnpart';
      const data={...params,base64:bytes.toString('base64')};
      if(chunks.length>1||ownerReturn)Object.assign(data,{index,size:sampleResult.length,sha:sha(sampleResult)});
      assert(JSON.stringify(data).length<12582912);
      const response=await f.act(action,data,ownerReturn?{source:'local',userId:'owner',authenticated:true,
        isOwner:true,ownerUserId:'owner',spaceSlug:'offline',delegate:'agent'}:null);
      stagedStatus=JSON.parse(response.result).status;
      assert.equal(stagedStatus,201);
    }
    console.log({stagedBytes:sampleResult.length,segments:chunks.length,ownerReturn});
  }
  const agent={async spawnTask(message){
    agentMessage=message;
    const ref=JSON.parse(message.split('\n').at(-1)).references[0];
    const read=async args=>JSON.parse((await f.act('readreference',args,null)).result);
    const args=ref.read.args;
    assert.equal((await read({...args,ticket:'0'.repeat(64)})).status,403);
    assert.equal((await read({...args,order:99})).status,403);
    assert.equal((await read({...args,job:crypto.randomUUID()})).status,403);
    const receipt=await read(args);
    assert.equal(receipt.status,200);
    assert.deepEqual(Buffer.concat(receipt.parts.map(p=>Buffer.from(p,'base64'))),original);
    assert.equal((await read({...args,index:0})).parts[0],receipt.parts[0]);
    agentReads++;
    return {ok:true,taskId:'offline-test'};
  },async status(taskId){
    if(!sampleResult||ownerReturn)return {taskId,status:'running'};
    if(!agentBlob){
      if(stagedStatus!==undefined)throw Error('Do not redeliver the file');
      const params=JSON.parse(agentMessage.split('\n').at(-3)).args;
      const ref=JSON.parse(agentMessage.split('\n').at(-1)).references[0];
      const data={...params,base64:sampleResult.toString('base64')};
      assert.equal(JSON.parse((await f.act('returnmedia',{...data,sourceSha:'bad'},null)).result).status,403);
      await deliver({...params,sourceSha:ref.sha256});
      assert.equal(JSON.parse((await f.act('readreference',ref.read.args,null)).result).status,403);

    }
    if(resume){
      polls++;
      if(!ready)return {taskId,status:'running'};
    }
    if(!checks++&&!process.env.MP_AGENT_RACE){
      if(process.env.MP_AGENT_TRANSIENT)throw Error('Temporary status failure');
      return {taskId,status:'running'};
    }
    if(recoverStaged)return {taskId,status:'not_found'};
    return {taskId,status:'completed',returnContractStatus:'satisfied',completedAction:'returnmedia'};
  }};
  const f=fixture(join(out,engine.name()+'.sqlite'),native?{
    ...(agentTest?{agent}:{}),
    blobs:{...(agentTest?{put:async(key,bytes,options)=>{agentBlob={key,sizeBytes:bytes.length,contentType:options.contentType,visibility:'private'};
      stagedParts.set(key,{meta:agentBlob,bytes:Buffer.from(bytes)});}}:{}),
      ...(fileStore?{list:async()=>[...stagedParts.values()].map(p=>p.meta),delete:async key=>stagedParts.delete(key)}:{}),getUrl:async key=>'./blobs/'+key,
      head:async key=>stagedParts.has(key)?stagedParts.get(key).meta:key===storedKey?{key,sizeBytes:original.length,contentType:mime,visibility:'private'}:null},
    tool:{generate_media:async (prompt,{key})=>{
      generated++;
      assert.match(prompt,/雨后/);
      assert.match(key,/^mp-gen-/);
      storedKey=key;
      throw Error('Simulate lost SDK response after storing image');
    }}
  }:undefined);
  try{
    installations=0;
    let writes=0,activated=false,lostInstall=false,lostShots=false;
    let created=0,createLost=false,fault='';
    let takePosts=0,partInterrupted=false;
    const narrow=engine===webkit;
    const browserContext=await browser.newContext({locale:narrow?'en-US':'zh-CN',
      viewport:narrow?{width:375,height:812}:{width:1280,height:800},colorScheme:narrow?'light':'dark'});
    let page=await browserContext.newPage();
    if(native)await page.addInitScript(()=>{
      const request=window.fetch;
      window.fetch=(url,options)=>{
        if(String(url).includes('/blobs/')&&(typeof url!=='string'||!url.startsWith('./blobs/')||options?.mode==='same-origin'))
          throw Error('Expected the literal host-relative address');
        return request(url,options);
      };
    });
    const errors=[],calls=[];
    page.setDefaultTimeout(7500);
    page.on('pageerror',err=>errors.push(err.message));
    page.on('dialog',dialog=>{errors.push('Native dialog: '+dialog.message());void dialog.dismiss();});
    await browserContext.route('**/*',route=>{
      // WebKit also routes the local object URLs used by the video player.
      if(route.request().url().startsWith('blob:https://127.0.0.1:5188/'))return route.continue();
      for(const [key,part] of stagedParts)
        if(route.request().url()==='https://127.0.0.1:5188/blobs/'+key)
          return route.fulfill({contentType:part.meta.contentType,body:part.bytes});
      if(native&&storedKey&&route.request().url()==='https://127.0.0.1:5188/blobs/'+storedKey)
        return ++blobReads<=2?route.abort():route.fulfill({contentType:'application/octet-stream',body:original});
      if(route.request().url()!=='https://127.0.0.1:5188/')return route.abort();
      return route.fulfill({contentType:'text/html; charset=utf-8',body:
        '<!doctype html><meta charset="utf-8"><style>'+css+'</style><main></main><script type="module">'+
        outputFiles[0].text.replaceAll('</script','<\\/script')+'</script>'});
    });
    await browserContext.exposeFunction('rpc',async args=>{
      const request=JSON.parse(args.payload);
      if(blocked&&request.request?.method==='GET'){
        const path=request.request.path;
        reads.push(path);
        if(path.startsWith(blocked)){
          blockedCalls++;
          if(blockedCalls===1&&blocked==='/api/t/canvases/'){
            await page.evaluate(()=>window.dispatchEvent(new Event('online')));
          }
          return {result:JSON.stringify({status:503,error:'secret-url-should-never-render'})};
        }
      }
      if(request.op==='ownerCheck'){
        writes++;
        assert.deepEqual(request,{op:'ownerCheck',version:revision,build:tag,confirm:'save-owner-check'});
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
      else assert.deepEqual(request,{op:'installation',version:revision});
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
      if(fault==='offline'&&request.request?.method==='POST'&&request.request.path==='/api/t/projects'){
        created++;
        throw Error('Offline before project reached storage');
      }
      if(legacy&&!interrupted&&request.request?.path==='/api/takes/attach'){
        interrupted=true;
        throw Error('Disconnected after file commit but before attachment');
      }
      if(slowRead&&request.request?.method==='GET'&&request.request.path.startsWith('/api/t/canvases/')&&++canvasReads===1)
        return {result:JSON.stringify({status:503})};
      if(cut&&request.request?.path==='/api/status')return {dropped:true};
      if(streaming&&previewFile&&request.request?.path==='/api/files/'+previewFile&&++metadata===1)
        return {dropped:true};
      if(slowRead&&request.request?.op==='get'&&request.request.count){
        groupReads++;
        const q=request.request;
        if(stall&&q.id===previewFile&&q.index===0)starts++;
        if(streaming&&q.id===previewFile&&q.index>=8){
          held++;
          await tail.promise;
          if(cut)return {dropped:true};
        }
        if(disconnected&&q.id===previewFile&&q.index===0){
          lostParts++;
          await new Promise(resolve=>setTimeout(resolve,300));
          return {dropped:true};
        }
        if(!streaming&&!dropPreview&&!failedGroup&&q.id===previewFile&&q.count>1&&sampleResult.length>3*131072){
          failedGroup=q;
          return {result:JSON.stringify({status:503})};
        }
        if(q.id===failedGroup?.id&&q.index>=failedGroup.index&&q.index<failedGroup.index+failedGroup.count)
          recoveredParts.push([q.index-failedGroup.index,q.count]);
        await new Promise(resolve=>setTimeout(resolve,dropPreview?350:1500));
      }
      const q=request.request;
      if(connection&&request.op==='ownerPrivate'&&request.mode==='rpc'){
        if(q.method!=='GET'&&q.op!=='get')privateWrites++;
        if(loseDraft&&q.method==='PATCH'&&q.path.startsWith('/api/t/canvas_nodes/')){
          draftCalls++;
          throw Error('Draft response unavailable');
        }
        // Break the first status probe only between the lost put and its resume.
        if(transfer.begin===1&&transfer.parts.length===2&&q.path==='/api/status'&&q.method==='GET'){
          if(++probes===1)throw Error('Host link still offline');
        }
      }
      if(resume&&q?.path==='/api/takes/render'&&q.body?.confirm==='delegate-once')transfer.render++;
      const response=await f.act('musepot',args);
      if(cardVideo&&q&&(!manual.commit||q.op==='get')){
        if(dropAt>2&&manual.indices.length===dropAt&&q.path==='/api/status'&&++manual.probes<=3)
          throw Error('Manual upload still offline');
        if(q.op==='begin'&&q.mime==='video/mp4'){
          const {id,received}=JSON.parse(response.result).data;
          if(manual.id){assert.equal(id,manual.id);assert.deepEqual(received,manual.indices);}
          manual.id=id;
        }
        if(manual.id&&q.id===manual.id){
          if(q.op==='commit')manual.commit++;
          if(q.op==='get')manual.reads++;
          if(q.op==='put'){
            manual.indices.push(q.index);
            if(q.next)manual.indices.push(q.next.index);
            if(manual.indices.length===dropAt){
              if(dropAt===2)await page.evaluate(()=>window.dispatchEvent(new Event('offline')));
              throw Error('Manual upload disconnected after stored pair');
            }
          }
        }
      }
      if(stall&&previewFile&&q?.path&&[('/api/files/'+previewFile),'/api/status'].includes(q.path)){
        const {status,revision,file}=JSON.parse(response.result);
        console.log({metadata,status,revision,bytes:file?.size,privateWrites});
      }
      if(reopenTest&&q?.op==='request'&&(
        q.method==='POST'&&q.path.endsWith('/position')||
        q.method==='PATCH'&&q.path.startsWith('/api/t/canvases/')))
        positionWrites.push([q.method,JSON.parse(response.result).status]);
      if(resume&&agentMessage&&q){
        if(q.path==='/api/takes/attach')transfer.attach++;
        if(q.op==='begin'&&q.size===sampleResult.length){
          transfer.begin++;
          const {id,received}=JSON.parse(response.result).data;
          if(transfer.begin===1)transfer.id=id;
          else {assert.equal(id,transfer.id);assert.deepEqual(received,[0,1]);}
        }
        if(transfer.id&&q.id===transfer.id){
          if(q.op==='commit')transfer.commit++;
          if(q.op==='put'){
            transfer.parts.push(q.index);
            if(q.next)transfer.parts.push(q.next.index);
            if(transfer.parts.length===2){
              assert(q.next);
              // Storage succeeded but the browser never saw the first acknowledgement.
              assert.equal(JSON.parse(response.result).status,200);
              throw Error('Lost first chunk receipt');
            }
          }
        }
      }
      if(legacy&&blobReads===1&&request.request?.path?.startsWith('/api/gen/preview/')){
        // Simulate recovery finishing between the check click and the preview read.
        const reply=JSON.parse(response.result);
        assert(reply.data.pending);
        delete reply.data.pending;
        return {result:JSON.stringify(reply)};
      }
      if(native&&request.request?.path==='/api/takes/render'&&request.request.body?.branch==='image')throw Error('Simulate lost native reply');
      if(native&&request.request?.path==='/api/takes/attach'){
        attachments++;
        throw Error('Simulate lost attachment reply');
      }
      calls.push(JSON.parse(response.result).status);
      if(personal&&process.env.MP_MEDIA_TEST&&request.mode==='rpc'){
        const q=request.request;
        if(q.path==='/api/takes/manual'&&q.method==='POST'){
          takePosts++;
          throw Error('Simulate lost candidate receipt');
        }
        if(q.op==='get'&&q.index===3&&!partInterrupted){
          partInterrupted=true;
          return {result:JSON.stringify({status:503})};
        }
      }
      if(single){
        if(fault==='lost'&&request.op==='ownerCheck')throw Error('Missing check receipt');
        if(fault==='activation'&&request.op==='ownerPrivate'&&request.mode==='install-private')
          throw Error('Lost activation receipt');
        if(fault==='mismatch'&&request.op==='installation'){
          const reply=JSON.parse(response.result);
          if(reply.data?.bootstrap?.seq===1){
            reply.data.bootstrap.checkedAt++;
            return {result:JSON.stringify(reply)};
          }
        }
        if(request.request?.path==='/api/t/projects'&&request.request.method==='POST'){
          created++;
          if(!createLost){createLost=true;throw Error('Lost project receipt');}
        }
        return response;
      }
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
    await page.goto('https://127.0.0.1:5188/');
    const quick=page.getByRole('button',{name:narrow?'Install and open private workspace':'安装并进入私人工作台',exact:true});
    await quick.waitFor();
    await check('empty');
    assert.equal(writes,0);
    await page.reload();
    await quick.waitFor();
    if(single){
      assert.equal(writes,0);
      await page.screenshot({path:join(out,'one-click-'+(narrow?'375':'1280')+'.png')});
      for(const [scenario,count] of [['lost',1],['mismatch',2],['activation',3]]){
        f.db.exec('SAVEPOINT fault');
        fault=scenario;
        await quick.click();
        await page.getByText(/安装尚未确认|Setup unconfirmed/).waitFor();
        assert.equal(writes,count);
        assert.equal(installations,scenario==='activation'?1:0);
        assert.equal(f.db.prepare('select count(*) n from mp_owner_check').get().n,1);
        await page.reload();
        if(scenario!=='activation')await page.getByText(tag,{exact:true}).waitFor();
        assert.equal(await quick.count(),0);
        assert.equal(writes,count);
        if(scenario==='activation'){
          await page.locator('#mp-space').waitFor();
          assert.equal(await page.locator('.mp-trial').count(),0);
          assert.equal(installations,1);
        }
        f.db.exec('ROLLBACK TO fault; RELEASE fault');
        fault='';
        writes=0;
        installations=0;
        await page.reload();
        await quick.waitFor();
      }
      await quick.evaluate(el=>{el.click();el.click();});
      await page.getByRole('button',{name:narrow?'Quick start':'快速创作',exact:true}).waitFor();
      assert.equal(writes,3);
      assert.equal(installations,1);
      const row=()=>f.db.prepare('select * from mp_installation').get();
      assert.equal(row().state,'private');
      assert.equal(row().delivery,null);
      assert.equal(JSON.parse(row().ledger).seq,2);
      assert.equal(f.db.prepare('select trial_until from mp_owner_check').get().trial_until,0);
      if(!narrow){
        const button=name=>page.getByRole('button',{name,exact:true});
        fault='offline';
        await button('我的项目').click();
        await button('新项目').click();
        await page.getByPlaceholder('未命名项目').fill('首次断线');
        await button('创建').evaluate(el=>{el.click();el.click();});
        await page.getByText('项目保存结果未确认，请重开工作台核对项目列表。').waitFor();
        assert(await button('创建').isDisabled());
        assert.equal(created,1);
        created=0;
        fault='';
        await page.reload();
        await page.locator('#mp-space').waitFor();
        await button('我的项目').click();
        assert.equal(await page.getByText('首次断线').count(),0);
        await button('新项目').click();
        await page.getByPlaceholder('未命名项目').fill('离线复核');
        await button('创建').evaluate(el=>{el.click();el.click();});
        await page.getByRole('heading',{name:'离线复核'}).waitFor();
        assert.equal(created,1);
        if(native){
          await button('画布列表').click();
          await button('新画布').click();
          await page.getByPlaceholder('未命名画布').fill('离线模拟');
          await button('创建').click();
          if(reopenTest){
            await button('添加节点').click();
            await button('图片节点').click();
            await page.getByRole('textbox',{name:'提示词',exact:true}).waitFor();
            await page.waitForTimeout(1700);
            assert(positionWrites.some(([method,status])=>method==='POST'&&status===200));
            await page.reload();
            await page.locator('#mp-space').waitFor();
            await page.setViewportSize({width:1060,height:720});
            positionWrites.length=0;
            await page.locator('.resume-banner').click();
            await button('添加节点').waitFor();
            await page.locator('.nh').first().waitFor();
            await page.setViewportSize({width:1280,height:800});
            await page.waitForTimeout(1800);
            assert.deepEqual(positionWrites,[],'restoring an existing canvas must not save its initial position or viewport');
            await button('放大').click();
            await page.waitForTimeout(1700);
            assert.deepEqual(positionWrites,[['POST',200],['PATCH',200]],'user zoom must still persist both views');
            assert.equal(generated,0);
            assert.equal(f.calls,0);
            assert.deepEqual(errors,[]);
            console.log({engine:engine.name(),environment:'offline-only',pureReopenWrites:0,zoomWrites:positionWrites});
            continue;
          }
          if(process.env.MP_RESTORE_TEST){
            await button('添加节点').waitFor();
            await page.waitForTimeout(1700);
            blocked='/api/t/projects';
            await page.reload();
            await page.locator('#mp-space').waitFor();
            await button('重试').waitFor({timeout:5000});
            assert.equal(blockedCalls,2);
            blocked='';
            await button('重试').click();
            await page.locator('.resume-banner').waitFor();
            blocked='/api/t/canvases/';
            blockedCalls=0;
            reads.length=0;
            await page.locator('.resume-banner').click();
            const retry=button('重新读取');
            await retry.waitFor({timeout:5000});
            assert.equal(blockedCalls,2,'reconnect must not extend an in-flight canvas read');
            await page.evaluate(()=>window.dispatchEvent(new Event('online')));
            await page.waitForTimeout(150);
            assert.equal(blockedCalls,2,'failed first read must wait for manual retry');
            assert(!reads.some(p=>p.startsWith('/api/t/canvas_nodes')));
            assert.equal(await button('添加节点').count(),0);
            await button('关于').click();
            await button('读取记录').click();
            await page.getByText(/canvas · 503/).first().waitFor();
            assert(!(await page.locator('body').innerText()).includes('secret-url'));
            await button('读取记录').click();
            await page.getByRole('dialog',{name:'关于'}).getByRole('button',{name:'关闭'}).click();
            for(const width of [1280,375]){
              await page.setViewportSize({width,height:width===375?812:800});
              await page.screenshot({path:join(out,'restore-'+width+'.png')});
              assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
            }
            await page.setViewportSize({width:1280,height:800});
            blocked='/api/t/canvas_edges';
            blockedCalls=0;
            await retry.click();
            await page.getByText('连线读取失败',{exact:true}).waitFor();
            assert.equal(blockedCalls,2);
            assert.equal(reads.filter(p=>p.startsWith('/api/t/canvas_nodes')).length,1);
            blocked='';
            await retry.click();
            await button('添加节点').waitFor();
            assert.equal(generated,0);
            console.log('restore: startup, canvas, edges, redaction and retry OK');
          }
          if(connection){
            await button('添加节点').waitFor();
            const before=privateWrites;
            const notice=page.locator('.mp-connection[role=status]');
            await page.evaluate(()=>{
              Object.defineProperty(navigator,'onLine',{value:false,configurable:true});
              window.dispatchEvent(new Event('offline'));
            });
            await notice.filter({hasText:/连接已中断|正在恢复连接/}).waitFor();
            for(const width of [1280,375]){
              await page.setViewportSize({width,height:width===375?812:800});
              await page.screenshot({path:join(out,'connection-'+width+'.png')});
              assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
            }
            await page.setViewportSize({width:1280,height:800});
            await page.evaluate(()=>{
              delete navigator.onLine;
              window.dispatchEvent(new Event('online'));
            });
            await notice.waitFor({state:'hidden'});
            await button('添加节点').waitFor();
            assert.equal(privateWrites,before);
            assert.equal(generated,0);
          }
          await button('添加节点').click();
          await button('图片节点').click();
          loseDraft=connection;
          await page.getByRole('textbox',{name:'提示词',exact:true}).fill('雨后');
          if(connection){
            const issues=page.getByRole('button',{name:/保存失败.*查看草稿/});
            await issues.waitFor({timeout:5000});
            await page.evaluate(()=>window.dispatchEvent(new Event('online')));
            await page.waitForTimeout(5200);
            assert.equal(draftCalls,1);
            await issues.click();
            await page.getByText(/保存回执未确认.*已在本页暂存/).waitFor();
            await page.reload();
            await page.locator('#mp-space').waitFor();
            await issues.click();
            await page.getByText(/已恢复未同步草稿/).waitFor();
            assert.match(await page.locator('textarea[readonly]').first().inputValue(),/雨后/);
            for(const width of [375,1280]){
              await page.setViewportSize({width,height:820});
              await page.screenshot({path:join(out,'draft-'+width+'.png'),animations:'disabled'});
            }
            assert.equal(draftCalls,1);
            loseDraft=false;
            await button('重试保存').click();
            await issues.waitFor({state:'hidden'});
            assert.equal(await page.evaluate(()=>Object.keys(window.sessionStorage).filter(k=>k.startsWith('musepot:pending:')).length),0);
            await page.locator('.resume-banner').click();
            await button('添加节点').waitFor();
            console.log('draft offline: preserved across reload, no replay until explicit retry');
          }
          await page.locator('.run-generation').click();
          await page.getByText(/宿主未说明/).waitFor();
          assert.equal(generated,0);
          await page.screenshot({path:join(out,'generation-1280.png')});
          await page.setViewportSize({width:375,height:812});
          await page.getByText(/宿主未说明/).waitFor();
          await page.screenshot({path:join(out,'generation-375.png')});
          await page.setViewportSize({width:1280,height:800});
          if(legacy){
            const data=JSON.parse(row().body);
            const card=data.find(r=>r.kind==='canvas_nodes'&&r.value.type==='image').value;
            const id=crypto.randomUUID();
            storedKey='existing';
            data.push({kind:'gen_tasks',id,value:{id,node_id:card.id,canvas_id:card.canvas_id,provider:'image',
              input:{video:false,userPrompt:'雨后',prompt:'雨后',refs:[],aspect:card.data.params?.aspect??'16:9',mode:'文生图',frame:0,label:card.title},
              attempts:1,status:'running',created_at:Date.now(),updated_at:Date.now(),deleted_at:null,
              receipt:{blobKey:storedKey,bytes:original.length,contentType:mime}}});
            f.db.prepare('UPDATE mp_installation SET body=?').run(JSON.stringify(data));
          }else{
            await button('确认生成').click();
            await page.getByText(/暂未确认结果/).waitFor();
            await button('关闭').and(page.locator('.v-dialog footer button')).click();
          }
          async function reopenBoard(){
            await page.reload();
            await page.locator('#mp-space').waitFor();
            await button('我的项目').click();
            await page.getByText('离线复核',{exact:true}).first().click();
            await button('画布列表').click();
            await page.getByText('离线模拟',{exact:true}).first().click();
          }
          await reopenBoard();
          await page.locator('.nh').first().click();
          await page.getByText(/最近任务：需核对原任务/).waitFor();
          for(let i=0;i<100&&!blobReads;i++)await page.waitForTimeout(25);
          assert.equal(blobReads,1);
          await button('需核对原任务').click();
          await page.locator('.v-dialog footer button.btn.primary').waitFor();
          assert.equal(await button('确认生成').count(),0);
          await button('核对状态').click();
          await page.getByText(/已取得文件信息，暂时无法读取原文件/).waitFor();
          await page.screenshot({path:join(out,'image-receipt-1280.png')});
          await page.setViewportSize({width:375,height:812});
          await page.screenshot({path:join(out,'image-receipt-375.png')});
          await page.setViewportSize({width:1280,height:800});
          assert.equal(generated,legacy?0:1);
          await reopenBoard();
          if(legacy){
            for(let i=0;i<200&&!interrupted;i++)await page.waitForTimeout(25);
            assert(interrupted);
            const partial=JSON.parse(row().body);
            assert.equal(partial.filter(r=>r.kind==='files').length,1);
            assert.equal(partial.filter(r=>r.kind==='takes').length,0);
            await reopenBoard();
          }
          await page.locator('.generation-image').first().waitFor();
          await page.locator('.nh').first().click();
          await page.getByText(/最近任务：成功/).waitFor();
          await page.waitForFunction(()=>document.querySelector('.generation-image')?.naturalWidth>0);
          if(!legacy){
            await page.screenshot({path:join(out,'image-recovered-1280.png')});
            await page.setViewportSize({width:375,height:812});
            await page.screenshot({path:join(out,'image-recovered-375.png')});
            await page.setViewportSize({width:1280,height:800});
          }
          await reopenBoard();
          await page.locator('.generation-image').first().waitFor();
          assert.equal(generated,legacy?0:1);
          assert.equal(attachments,1);
          assert.equal(blobReads,legacy?4:3);
          const records=JSON.parse(row().body);
          const takes=records.filter(r=>r.kind==='takes');
          assert.equal(takes.length,1);
          assert.equal(records.filter(r=>r.kind==='files').length,1);
          assert.equal(takes[0].value.status,'done');
          assert.equal(records.find(r=>r.kind==='gen_tasks'&&r.id===takes[0].id).value.status,'succeeded');
          const hash=createHash('sha256').update(original).digest('hex');
          if(legacy)assert.equal(f.db.prepare('select count(*) n from mp_transfer_parts').get().n,Math.ceil(original.length/131072));
          assert.equal(records.find(r=>r.kind==='files'&&r.id===takes[0].value.file).value.sha256,hash);
          console.log({generated,attachments,blobReads,bytes:original.length,hash});
          await button('添加节点').click();
          await button(referenceImage?'图片节点':'视频节点').click();
          await button('管理连线').click();
          await button('从 图片 1 连接').click();
          if(await button('选目标').isVisible())await button('选目标').click();
          await button(referenceImage?'连接到 图片 2':'连接到 视频 1').click();
          await page.getByRole('textbox',{name:'提示词',exact:true}).fill('雨后');
          await page.locator('.run-generation').click();
          if(agentTest){
            await button('确认委托 Muse').waitFor();
            for(const width of [1280,375]){
              await page.setViewportSize({width,height:width===375?812:800});
              await page.screenshot({path:join(out,'agent-'+width+'.png')});
            }
            await page.setViewportSize({width:1280,height:800});
            await button('确认委托 Muse').click();
            await page.waitForFunction(()=>!Array.from(document.querySelectorAll('button')).some(el=>['确认委托 Muse','处理中…','核对状态'].includes(el.textContent.trim())),null,{timeout:10000}).catch(async e=>{console.log((await page.locator('body').innerText()).slice(-540));throw e;});
            const brief=JSON.parse(agentMessage.split('\n').at(-1));
            assert.equal(brief.operation,referenceImage?'referenceImage':'video');
            const ref=brief.references[0];
            assert.equal(ref.mime,mime);
            assert.equal(ref.sha256,hash);
            assert.equal(ref.read.action_name,'readreference');
            assert(!ref.base64);
            assert.equal(agentReads,1);
            assert.equal(ref.bytes,original.length);
            await page.getByText(/最近任务：/).first().waitFor();
            const failure=process.env.MP_AGENT_FAILURE||(process.env.MP_AGENT_BUSY?'model_overloaded':null);
            if(failure){
              const [label,detail,shot]={
                model_overloaded:['模型繁忙','Muse 模型繁忙，本次未生成文件。建议稍后再试。','agent-busy'],
                quota_exceeded:['额度不足','Muse 提示生成额度不足。请查看账号用量和重置时间。','agent-quota'],
                generation_timeout:['生成超时','Muse 已因超时停止生成，本次未生成文件。','agent-timeout'],
                return_failed:['回传失败','工作台未收到完整文件。请先向 Muse 核对原件，勿重复生成。','agent-return-failed'],
                oversize:['回传失败','原件 64.1 MiB，超过 64 MiB 上限，未回传。请让 Muse 保留原件，勿重复生成。','agent-oversize']
              }[failure];
              const card=page.getByRole('group',{name:'视频 1',exact:true});
              const motion=card.locator('.musepot-progress');
              await button('智能体执行中').waitFor();
              assert.equal(await motion.count(),1,'委托执行期间卡内应显示动画');
              await motion.locator('.musepot-stage1 svg').waitFor();
              await page.locator('.toasts .toast').first().waitFor({state:'hidden'});
              assert.equal(await page.locator('.musepot-progress').count(),1);
              const capture=async name=>{
                for(const width of [1280,375]){
                  await page.setViewportSize({width,height:width===375?812:800});
                  if(name===shot)assert(await alert.evaluate(el=>{
                    const r=el.getBoundingClientRect();
                    const panel=el.closest('.node-composer').getBoundingClientRect();
                    return r.top>=Math.max(panel.top,0)&&r.bottom<=Math.min(panel.bottom,innerHeight)&&!el.closest('.gen-fields');
                  }),'错误需在提示词滚动区外完整可见');
                  await page.screenshot({path:join(out,name+'-'+width+'.png')});
                }
                await page.setViewportSize({width:1280,height:800});
              };
              await capture('agent-running');
              const args=JSON.parse(agentMessage.split('\n').at(-3)).args;
              const response=await f.act('returnmedia',{...args,base64:'',sourceSha:ref.sha256,
                ...(failure==='oversize'?{failure:'return_failed',size:67108865}:{failure})},null);
              assert.equal(JSON.parse(response.result).status,201);
              await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
              await card.getByText(label,{exact:true}).waitFor({timeout:10000});
              assert.equal(await motion.count(),0);
              const alert=page.getByText(detail,{exact:true});
              await alert.waitFor({timeout:10000});
              await capture(shot);
              if(failure==='return_failed'||failure==='oversize'){
                await page.locator('.run-generation').filter({hasText:'核对生成结果'}).click();
                await page.locator('.return-state').getByText(detail).waitFor();
                await button('核对状态').click();
                await page.locator('.v-dialog footer button:enabled').filter({hasText:'关闭'}).click();
                assert.equal(agentReads,1);
                assert.equal(JSON.parse(row().body).filter(r=>r.kind==='_agent').length,1);
              }
              await reopenBoard();
              await card.getByText(label,{exact:true}).waitFor({timeout:10000});
              assert.equal(agentReads,1);
              assert.equal(JSON.parse(row().body).filter(r=>r.kind==='takes').length,1);
              assert.equal(stagedParts.size,0);
              await card.click();
              await page.locator('.node-composer').getByRole('button',{name:'更多',exact:true}).click();
              await page.getByText('复制节点',{exact:true}).click();
              const copy=page.getByRole('group',{name:'视频 1 副本',exact:true});
              await copy.waitFor();
              assert.equal(await copy.locator('.musepot-progress,.generation-retry').count(),0);
              assert.equal(agentReads,1);
              await reopenBoard();
              await copy.waitFor();
              assert.equal(agentReads,1);
              console.log({failure,agentReads,reopened:true,duplicate:true});
              if(cardVideo){
                const bytes=manualBytes;
                assert(bytes.length>262144);
                await copy.locator('.card-upload input').setInputFiles(cardVideo);
                await page.getByText('连接已中断，请保留当前页面。').waitFor({timeout:30000});
                assert.equal(manual.indices.length,dropAt);
                await page.evaluate(()=>window.dispatchEvent(new Event('online')));
                const poster=copy.locator('.clip-poster img');
                await poster.waitFor({timeout:90000});
                await reopenBoard();
                await poster.waitFor();
                assert(await poster.evaluate(el=>el.naturalWidth>0));
                const rows=JSON.parse(row().body);
                const clip=rows.find(r=>r.kind==='canvas_nodes'&&r.value.data.file===manual.id).value.data;
                const frame=clip.refs.find(r=>r.file===manual.id).poster;
                assert.equal(rows.find(r=>r.kind==='files'&&r.id===frame).value.mime,'image/jpeg');
                assert.equal(rows.find(r=>r.kind==='files'&&r.id===manual.id).value.sha256,sha(bytes));
                assert.deepEqual(manual.indices,Array.from({length:Math.ceil(bytes.length/step)},(_,i)=>i));
                assert.equal(manual.commit,1);
                assert.equal(manual.reads,0);
                assert.equal(agentReads,1);
                await capture('manual-cover');
                console.log({manualCover:true,reopened:true,dropAt,probes:manual.probes,parts:manual.indices.length,commit:manual.commit,reads:manual.reads});
                const download=page.waitForEvent('download',{timeout:60000});
                await copy.locator('a.card-download').click();
                assert(readFileSync(await (await download).path()).equals(bytes));
                console.log({download:bytes.length});
                if(fileStore){
                  // Held uploads leave only after their one card is permanently removed.
                  const held=()=>[...stagedParts.keys()].filter(key=>key.startsWith('mp-file-'+manual.id)).length;
                  assert.equal(held(),Math.ceil(bytes.length/step));
                  const title=await copy.getAttribute('aria-label');
                  await copy.click();
                  await page.keyboard.press('Delete');
                  await copy.waitFor({state:'detached'});
                  await page.reload();
                  await page.locator('#mp-space').waitFor();
                  await page.getByText('数据管理',{exact:true}).click();
                  await button('回收站').click();
                  const item=page.locator('.list-item').filter({hasText:title});
                  await item.waitFor();
                  assert.equal(held(),Math.ceil(bytes.length/step));
                  await item.getByRole('button',{name:'永久删除'}).click();
                  await page.getByRole('dialog',{name:'永久删除'}).getByRole('button',{name:'永久删除'}).click();
                  await item.waitFor({state:'detached'});
                  assert.equal(held(),0);
                  console.log({manualFreed:bytes.length});
                  await reopenBoard();
                }
                if(dropAt===2){
                  const batch=page.locator('input[multiple][accept="image/*,video/*"]');
                  await batch.setInputFiles([{name:'batch.mp4',mimeType:'video/mp4',buffer:bytes},
                    {name:'still.jpg',mimeType:'image/jpeg',buffer:original}]);
                  const item=page.getByRole('group',{name:'batch',exact:true});
                  await item.locator('.clip-poster img').waitFor();
                  await page.getByRole('group',{name:'still',exact:true}).waitFor();
                  await reopenBoard();
                  await item.locator('.clip-poster img').waitFor();
                  assert.equal(agentReads,1);
                  console.log({batchCover:true});
                }
              }
            }
            if(ownerReturn){
              const data=JSON.parse(row().body);
              const slot=data.find(r=>r.kind==='_agent');
              slot.value.expires=Date.now()-1;
              f.db.prepare('UPDATE mp_installation SET seq=seq+1,body=?').run(JSON.stringify(data));
              await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
              await page.locator('.run-generation').filter({hasText:'结果待核对'}).click();
              for(const width of [1280,375]){
                await page.setViewportSize({width,height:width===375?812:800});
                await page.locator('.return-state').getByText(/生成结果和原因未确认/).waitFor();
                assert(await page.locator('.return-state').evaluate(el=>el.getBoundingClientRect().bottom<innerHeight));
                await page.screenshot({path:join(out,'return-'+width+'.png')});
              }
              await page.setViewportSize({width:1280,height:800});
              await page.getByText('补回已有原件',{exact:true}).click();
              await page.getByLabel('原件清单').fill([sampleResult.length,sha(sampleResult),...chunks.map(sha)].join(' '));
              await button('确认接收原件').click();
              await page.getByText('任务编号 '+slot.id).waitFor();
              const stage=page.getByRole('group',{name:'视频 1',exact:true}).locator('.musepot-progress');
              await stage.getByText('原片回传中').waitFor();
              assert.equal(await stage.locator('.musepot-stage2 canvas').count(),1,'回传时应切换到点阵显影');
              await deliver({job:slot.id,ticket:'owner-file'});
              await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
            }
            if(sampleResult){
              if(resume){
                // Exercise each wake before the normal eight-second poll, with no check click.
                const nextPoll=async previous=>{
                  // First read stages and hashes the entire fixture. Only wakeups have the 2s limit.
                  const limit=previous===0?400:80;
                  for(let i=0;i<limit&&polls===previous;i++){
                    if(stagedStatus!==undefined)assert.equal(stagedStatus,201,'single delivery failed');
                    await page.waitForTimeout(25);
                  }
                  assert(polls>previous,'pending task did not wake');
                };
                await nextPoll(0);
                let before=polls;
                await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
                await nextPoll(before);
                if(chunks.length>1){
                  const stage=page.locator('.musepot-progress.stage-2');
                  await stage.locator('canvas').waitFor({timeout:4000});
                  await page.locator('.toasts .toast').first().waitFor({state:'hidden'});
                  for(const width of [1280,375]){
                    await page.setViewportSize({width,height:width===375?812:800});
                    await page.waitForFunction(()=>document.querySelector('.musepot-dev-canvas')?.width>0);
                    await page.screenshot({path:join(out,'agent-returning-'+width+'.png')});
                  }
                  await page.setViewportSize({width:1280,height:800});
                }
                before=polls;
                ready=true;
                await page.evaluate(()=>{
                  window.dispatchEvent(new Event('online'));
                  window.dispatchEvent(new Event('focus'));
                });
                await nextPoll(before);
              }
              if(recoverStaged){
                assert.equal(JSON.parse(row().body).filter(r=>r.kind==='takes').length,1);
                await button('需核对原任务').click();
                await button('核对状态').click();
                await button('核对并导回暂存文件').waitFor();
                assert.equal(JSON.parse(row().body).filter(r=>r.kind==='takes').length,1);
                await button('核对并导回暂存文件').click();
              }
              if(resume&&chunks.length>1&&!adopted){
                const progress=page.locator('.musepot-progress-meta');
                const count=Math.ceil(sampleResult.length/131072);
                await progress.filter({hasText:new RegExp('正在保存候选[1-9]\\d* / '+count)}).waitFor({timeout:25000});
                for(const width of [1280,375]){
                  await page.setViewportSize({width,height:width===375?812:800});
                  assert(await progress.evaluate(el=>el.scrollWidth<=el.clientWidth));
                  await page.screenshot({path:join(out,'agent-saving-'+width+'.png')});
                }
                await page.setViewportSize({width:1280,height:800});
              }
              for(let i=0;i<150&&JSON.parse(row().body).filter(r=>r.kind==='takes').length===1;i++)
                await new Promise(resolve=>setTimeout(resolve,500));
              const finished=JSON.parse(row().body);
              assert.equal(finished.filter(r=>r.kind==='takes').length,2);
              const returned=finished.find(r=>r.kind==='gen_tasks'&&r.value.agent).value;
              assert.equal(returned.status,'succeeded');
              assert.equal(returned.attempts,1);
              assert.equal(agentReads,1);
              console.log({originalVerified:original.length,agentReads,attempts:returned.attempts,checks,recoverStaged});
              const take=finished.find(r=>r.kind==='takes'&&r.value.node_id===returned.node_id).value;
              assert.equal(take.stage,ownerReturn?'原片补回 · 所有者确认':recoverStaged?'暂存导回 · 平台未确认':'空间生成导回');
              assert.equal(finished.find(r=>r.kind==='files'&&r.id===take.file).value.sha256,createHash('sha256').update(sampleResult).digest('hex'));
              assert(!finished.some(r=>r.kind==='_agent'));
              if(resume){
                assert.equal(transfer.render,1);
                // Only the cover is uploaded when the returned pieces stay in place.
                assert.equal(transfer.begin,adopted?0:2);
                assert.deepEqual(transfer.parts,Array.from({length:adopted?0:Math.ceil(sampleResult.length/131072)},(_,i)=>i));
                assert.equal(transfer.commit,adopted?0:1);
                assert.equal(transfer.attach,1);
                assert.equal(finished.filter(r=>r.kind==='files').length,referenceImage?2:3);
                if(connection)assert.equal(probes,2,'one failed and one successful status read before resume');
                console.log({resume,polls,parts:transfer.parts.length,commit:transfer.commit,attach:transfer.attach,...(connection?{probes}:{})});
              }
              if(adopted){
                const {blobs}=finished.find(r=>r.kind==='_media'&&r.id===take.file).value;
                assert.deepEqual(blobs.map(b=>b.sha),chunks.map(sha));
                assert.equal(finished.filter(r=>r.kind==='_parts').length,0);
                assert(row().body.length<40000);
                const fragments=()=>f.db.prepare('select count(*) n from mp_transfer_parts').get().n;
                const card=page.getByRole('group',{name:'视频 1',exact:true});
                await reopenBoard();
                await page.locator('.output-thumb').last().click({force:true});
                await page.waitForFunction(()=>document.querySelector('.v-screen video')?.videoWidth>0,null,{timeout:60000});
                await page.waitForTimeout(500);
                await page.screenshot({path:join(out,'stored-video-1280.png')});
                await page.keyboard.press('Escape');
                const kept=fragments();
                await card.click();
                await page.keyboard.press('Delete');
                await card.waitFor({state:'detached'});
                await page.reload();
                await page.locator('#mp-space').waitFor();
                await page.getByText('数据管理',{exact:true}).click();
                await button('回收站').click();
                const usage=page.locator('.trash-usage');
                await usage.getByText(/^文件 [\d.]+ MB · 文字与索引已用 \d+%$/).waitFor();
                for(const width of [1280,375]){
                  await page.setViewportSize({width,height:width===375?812:800});
                  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
                  await page.screenshot({animations:'disabled',path:join(out,'trash-'+width+'.png')});
                }
                await page.setViewportSize({width:1280,height:800});
                // The space's frame never shows the browser's own confirm box.
                const purge=page.locator('.list-item').getByRole('button',{name:'永久删除'}),sure=page.getByRole('dialog',{name:'永久删除'});
                await purge.click();
                await page.screenshot({animations:'disabled',path:join(out,'purge-1280.png')});
                await sure.getByRole('button',{name:'取消'}).click();
                await sure.waitFor({state:'detached'});
                assert.equal(stagedParts.size,chunks.length);
                await purge.click();
                await sure.getByRole('button',{name:'永久删除'}).click();
                await page.getByText('回收站为空').waitFor();
                assert.equal(stagedParts.size,0);
                assert(fragments()<kept);
                const left=JSON.parse(row().body);
                assert(!left.some(r=>r.id===take.file||r.id===take.poster||r.id===take.id));
                assert(left.some(r=>r.kind==='files'&&r.value.sha256===hash),'仍在使用的参考图不能删除');
                const index=finished.filter(r=>[take.file,take.poster,take.id].includes(r.id)).reduce((sum,r)=>sum+JSON.stringify(r).length+1,0);
                console.log({adopted:chunks.length,index,records:row().body.length,freed:true});
              }
              if(process.env.MP_AGENT_PREVIEW){
                previewFile=take.file;
                slowRead=true;
                await reopenBoard();
                const open=()=>page.locator('.output-thumb').last().click({force:true});
                await open();
                const viewer=page.locator('.v-screen');
                await viewer.getByText('正在加载…').waitFor({timeout:4000});
                for(const width of [1280,375]){
                  await page.setViewportSize({width,height:width===375?812:800});
                  await page.screenshot({path:join(out,'agent-loading-'+width+'.png')});
                }
                await page.setViewportSize({width:1280,height:800});
                if(dropPreview){
                  const reload=viewer.getByRole('button',{name:'重新加载',exact:true});
                  await reload.waitFor({timeout:15000});
                  await button('重新读取媒体').waitFor();
                  assert(lostParts>=2&&lostParts<=4);
                  for(const width of [1280,375]){
                    await page.setViewportSize({width,height:width===375?812:800});
                    await page.screenshot({path:join(out,'media-retry-'+width+'.png')});
                  }
                  await page.setViewportSize({width:1280,height:800});
                  const before=JSON.stringify(transfer);
                  if(process.env.MP_AUTO_LINK){
                    const count=privateWrites;
                    await page.evaluate(()=>window.dispatchEvent(new Event('offline')));
                    await page.getByText('连接已中断，请保留当前页面。').waitFor();
                    disconnected=false;
                    await page.evaluate(()=>window.dispatchEvent(new Event('online')));
                    await reload.waitFor({state:'hidden',timeout:4500});
                    assert.equal(privateWrites,count);
                  }else{
                    disconnected=false;
                    await reload.click();
                  }
                  await viewer.getByText('正在加载…').waitFor();
                  assert.equal(JSON.stringify(transfer),before);
                }
                const decoded=async()=>{
                  await page.waitForFunction(image=>image
                    ?document.querySelector('.v-screen img')?.naturalWidth>0
                    :document.querySelector('.v-screen video')?.videoWidth>0,referenceImage,
                    {timeout:7500+1500*Math.ceil(sampleResult.length/(16*131072))});
                };
                await decoded();
                if(streaming){
                  const video=viewer.locator('video');
                  await page.waitForFunction(()=>document.querySelector('.v-screen video')?.currentTime>.25,null,{timeout:5000});
                  assert(held>0&&metadata===2);
                  assert.equal(await button('存入素材库').count(),0);
                  const first=await video.evaluate(v=>[v.currentTime,v.duration,v.videoWidth,v.videoHeight,v.buffered.end(0)]);
                  assert(first[0]>0&&first[4]<first[1]);
                  console.log({metadata,held,first});
                  for(const width of [1280,390]){
                    await page.setViewportSize({width,height:width===390?844:800});
                    await page.screenshot({path:join(out,'stream-'+width+'.png')});
                  }
                  await page.setViewportSize({width:1280,height:800});
                  const rebuild=process.env.MP_STREAM_REBUILD==='1';
                  let stoppedAt;
                  if(rebuild){
                    await viewer.getByRole('button',{name:'暂停'}).click();
                    stoppedAt=await video.evaluate(v=>v.currentTime);
                    await video.dispatchEvent('error');
                    await video.waitFor({state:'detached'});
                  }
                  const writesBefore=privateWrites;
                  cut=stall;
                  tail.resolve();
                  if(stall){
                    await page.getByText('连接已中断，请保留当前页面。').waitFor({timeout:12000});
                    const at=await video.evaluate(v=>v.currentTime);
                    assert(at>=first[0]);
                    assert.equal(await button('存入素材库').count(),0);
                    cut=false;
                    await page.evaluate(()=>window.dispatchEvent(new Event('online')));
                    await page.waitForFunction(t=>document.querySelector('.v-screen video')?.currentTime>t+.2,at,{timeout:16000}).catch(async error=>{
                      console.log({at,metadata,starts,groupReads,held,errors,reads:await page.evaluate(()=>{
                        const v=document.querySelector('.v-screen video');
                        return [document.querySelector('.mp-connection')?.innerText,document.querySelector('.v-screen')?.innerText,v?.currentTime,v?.readyState,v?.paused,v?.buffered.length&&v.buffered.end(0)];
                      })});
                      throw error;
                    });
                    assert(metadata>=3);
                    assert.equal(starts,1);
                    console.log({at,starts,metadata,resumed:await video.evaluate(v=>v.currentTime)});
                  }
                  await button('存入素材库').waitFor({timeout:30000});
                  if(stall)assert.equal(privateWrites,writesBefore);
                  if(rebuild){
                    await page.waitForFunction(t=>{
                      const v=document.querySelector('.v-screen video');
                      return v&&v.paused&&v.readyState>=2&&Math.abs(v.currentTime-t)<.1;
                    },stoppedAt);
                    console.log({stoppedAt,restored:await video.evaluate(v=>v.currentTime)});
                    await viewer.getByRole('button',{name:'播放视频'}).click();
                  }
                  await page.waitForFunction(()=>{const v=document.querySelector('.v-screen video');return v?.played.length&&v.played.end(0)>v.duration-.15;},null,{timeout:45000});
                  console.log('played',await video.evaluate(v=>[v.played.start(0),v.played.end(0),v.error?.code]));
                }
                if(!referenceImage)await button('存入素材库').waitFor({timeout:30000});
                const loaded=groupReads;
                assert(loaded>0);
                assert(canvasReads>=2);
                if(!streaming&&!dropPreview&&sampleResult.length>3*128*1024){
                  assert(failedGroup,'must inject a transient failure into a real preview group');
                  const size=failedGroup.count;
                  assert(size>=2&&size<=8);
                  const step=Math.ceil(size/2);
                  assert.deepEqual(recoveredParts,[[0,step],[step,size-step]]);
                }
                await button('关闭').and(page.locator('.v-dialog button')).first().click();
                if(streaming){
                  await button('关于').click();
                  await button('读取记录').click();
                  const log=await page.locator('pre').innerText();
                  // A prolonged outage can evict the start record from the 32-entry log.
                  if(stall)assert.match(log,/media · verified · \d+ ms/);
                  if(!stall||log.trim().split('\n').length<32)assert.match(log,/media · playing · \d+ ms/);
                  await button('读取记录').click();
                  await page.getByRole('dialog',{name:'关于'}).getByRole('button',{name:'关闭'}).click();
                }
                await open();
                await decoded();
                assert.equal(groupReads,loaded);
                assert.equal(agentReads,1);
                assert.equal(JSON.parse(row().body).filter(r=>r.kind==='takes').length,2);
                assert.equal(transfer.render,resume?1:0);
                console.log({canvasReads,groupReads,recoveredParts,lostParts,reopenExtra:groupReads-loaded});
              }
            }
          }else{
            await page.getByText(/此空间没有视频直连接口/).waitFor();
            assert(await button('确认生成').isDisabled());
          }
          assert.equal(generated,legacy?0:1);
        }
      }
      await page.reload();
      await page.locator('#mp-space').waitFor();
      assert.equal(await page.locator('.mp-trial').count(),0);
      assert.equal(writes,3);
      assert.equal(installations,1);
      assert.equal(f.calls,0);
      assert.deepEqual(errors,[]);
      console.log({engine:engine.name(),environment:'offline-only',writes,installations,created,external:f.calls});
      continue;
    }
    const button=page.locator('#owner button').first();
    await page.locator('#owner summary').click();
    assert(await page.locator('#owner details button').isDisabled());
    assert.equal(writes,0);
    assert.equal(f.db.prepare('select count(*) n from mp_owner_check').get().n,0);
    await page.locator('#owner input').check();
    await page.locator('#owner details button').click();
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
    await page.goto('https://127.0.0.1:5188/');
    const reopen=await capture(2,'reopened');
    assert.equal(await page.locator('#owner .record').count(),0);
    assert.notEqual(second.bootstrap.readId,reopen.bootstrap.readId);
    assert.equal(first.bootstrap.checkedAt,firstRead.checkedAt);
    assert.equal(second.bootstrap.hash,reopen.bootstrap.hash);
    if(!narrow){
      // Exercise an embedded page with the asynchronous API disabled by the browser.
      await page.route('http://127.0.0.1:5189/',route=>route.fulfill({contentType:'text/html',
        body:`<iframe width="720" height="740" src="https://127.0.0.1:5188/" allow="clipboard-write 'none'"></iframe>`}));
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
      await page.goto('https://127.0.0.1:5188/');
      const {exercise}=await import('../rc7/browser.mjs');
      await exercise({page,f,out,narrow,errors});
      assert.equal(installations,1);
      if(process.env.MP_MEDIA_TEST){
        assert(lostInstall&&lostShots&&partInterrupted);
        assert.equal(takePosts,1);
      }
    }
    if(trial){
      await page.goto('https://127.0.0.1:5188/');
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
