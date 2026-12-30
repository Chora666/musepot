import {fitCanvas} from './navigator.mjs';
import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {execFileSync} from 'node:child_process';
import {chromium,webkit} from 'playwright';
process.env.API_PORT='0';
process.env.DATA_DIR=mkdtempSync(join(tmpdir(),'musepot-install-'));
const {fixture}=await import('./fixture.mjs');
const {server}=await import('../server/index.ts');
const {tx,insert,list,get,FILES_DIR}=await import('../server/db.ts');
const {saveFile}=await import('../server/files.ts');
const {exportAll,importAll}=await import('../server/io.ts');
const {changedInputs}=await import('../shared/canvasInputs.ts');
const {installHost,prepareProduction,markInterrupted,checkInterrupted}=await import('../server/production.ts');
if(!server.listening)await once(server,'listening');
const root='http://127.0.0.1:'+server.address().port;
after(()=>server.close());

test('U2 文件指纹、同尺寸损坏与嵌套回滚',()=>{
  const bytes=Buffer.from('content');
  const a=saveFile(bytes,'a','application/octet-stream'),b=saveFile(bytes,'b','application/octet-stream');
  assert.equal(a.sha256.length,64);
  assert.notEqual(a.id,b.id);
  assert.equal(a.path,b.path);
  const files=readdirSync(FILES_DIR);
  assert.throws(()=>tx(()=>{
    tx(()=>saveFile(Buffer.from('temporary'),'temp','image/png'));
    saveFile(bytes,'other',a.mime);
    throw Error('回滚');
  }),/回滚/);
  assert.deepEqual(readdirSync(FILES_DIR),files);
  const backup=exportAll(true);
  backup.files.find(f=>f.id===a.id).base64=Buffer.from('changed').toString('base64');
  assert.throws(()=>importAll(backup),/校验失败/);
  assert.deepEqual(readFileSync(join(FILES_DIR,a.path)),bytes);
});

test('S4 原任务接续只传阶段和已核实的素材编号，缺模式拒绝授权',async()=>{
  let calls=0,lookups=0;
  const id=crypto.randomUUID();
  const host={...fixture,features:{video:false},accept:args=>{calls++;return fixture.accept(args);},
    produce:async(_,progress)=>{progress('剪辑中',['clip1','clip2','clip1','https://invalid']);throw Error('interrupted');},
    productionStatus:async(task,checkpoint)=>{
      lookups++;assert.equal(task,id);assert.deepEqual(checkpoint.artifacts,['clip1','clip2']);
      assert.equal(checkpoint.stage,'剪辑中');return {status:'failed'};
    }};
  const spec={prompt:'夜景',mode:'文生视频',aspect:'16:9',video:true,label:'车站',frame:0,refs:[],seconds:8};
  try{
    installHost(host);
    await assert.rejects(prepareProduction(id,spec,{shot:'shot4'},fixture.quote('video')),/不支持/);
    assert.equal(calls,0);
    installHost({...host,features:{video:true}});
    const run=await prepareProduction(id,spec,{shot:'shot4'},fixture.quote('video'));
    await run(insert('takes',{id,spec,shot_id:'shot4',status:'running'}));
    markInterrupted();
    await Promise.all([checkInterrupted(id),checkInterrupted(id)]);
    assert.equal(lookups,1);assert.equal(calls,1);assert.equal(get('takes',id).status,'failed');
  }finally{installHost(fixture);}
});

test('F8 根据成片实际使用的连线追踪变化，循环不扩散至无关卡',()=>{
  const takes=['a','b','c'].map(id=>({id,node_id:id,spec:{refs:[]}}));
  const media={available:new Map(takes.map(t=>[t.id,{take:t.id}]))};
  const cards=takes.map(t=>({id:t.id,data:{refs:[]}}));
  takes[0].spec.refs=[{sourceId:'b',file:'old'}];takes[1].spec.refs=[{sourceId:'a',file:'1'}];
  cards[0].data.refs=[{sourceId:'b',file:'new'}];cards[1].data.refs=[{sourceId:'a',file:'1'}];
  assert.deepEqual([...changedInputs(cards,media,takes)],['a','b']);
  cards[0].data.refs[0].file='old';
  assert.equal(changedInputs(cards,media,takes).size,0);
});

for(const locale of ['zh-CN','en-US'])for(const [width,height,engine] of [[1440,900,chromium],[375,812,webkit]]){
  test('L1–L3 首屏、暖导航、断网重试 '+locale+' '+width,async t=>{
    const zh=locale==='zh-CN';
    const browser=await engine.launch();t.after(()=>browser.close());
    const p=await browser.newPage({viewport:{width,height},locale,isMobile:width<500,hasTouch:width<500});
    p.setDefaultTimeout(5000);
    if(width<500)await p.addInitScript(()=>localStorage.setItem('musepot-skin','"darkroom"'));
    let release,reads=0;
    const slow=new Promise(r=>release=r);
    await p.route('**/api/t/projects',async route=>{reads++;await slow;await route.continue();});
    await p.goto(root);
    const launch=p.locator('.studio-opening');
    await launch.waitFor();
    assert.equal(await launch.locator('.mood-cooking').count(),1);
    assert.equal(await launch.getByRole('status',{name:zh?'正在打开工作台…':'Opening your studio…'}).innerText(),zh?'烹饪中…':'Cooking…');
    assert.equal(await p.locator('html').getAttribute('data-musepot'),width<500?'darkroom':'paper');
    await p.waitForTimeout(230);
    if(process.env.REFERENCE)await p.screenshot({path:'../screenshots/'+(zh?'':'en/')+(width<500?'mobile':'desktop')+'/startup.png',animations:'disabled'});
    release();await p.locator('.app').waitFor();
    assert.equal(reads,1);
    await p.evaluate(()=>{location.hash='/projects';});
    await p.locator('.app[data-hash="/projects"]').waitFor();assert.equal(await launch.count(),0);
    await p.unroute('**/api/t/projects');
    await p.emulateMedia({reducedMotion:'reduce'});
    await p.route('**/api/t/projects',route=>route.abort(),{times:1});
    await p.reload();
    await launch.getByRole('alert').waitFor();assert.equal(await launch.locator('.musepot-svg').count(),0);
    assert.doesNotMatch(await launch.innerText(),/烹饪|Cooking/);
    await launch.getByRole('button',{name:zh?'重试':'Retry'}).click();
    await p.locator('.app').waitFor();

    const canvas=insert('canvases',{title:'回到画布'});
    const hold=new Promise(r=>release=r);
    await p.route('**/api/t/canvases/'+canvas.id,async route=>{await hold;await route.continue();});
    await p.goto(root+'/#/canvas/'+canvas.id);
    await p.reload();
    try {
      await launch.getByText(zh?'正在打开画布…':'Opening your canvas…',{exact:true}).waitFor();
    } finally {release();}
    await p.locator('.app').waitFor();
  });
}

test('画布读取提示对新建和重开统一为打开画布',()=>{
  const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
  assert.ok(read('src/pages/Canvas.tsx').includes("{t('打开画布')} · {step} / 3"));
  assert.ok(read('shared/i18n-en.ts').includes('"打开画布": "Open canvas"'));
  for(const path of ['src/pages/Canvas.tsx','src/Startup.tsx','shared/i18n-en.ts'])
    assert.doesNotMatch(read(path),/恢复画布|Restor(e|ing) (your )?canvas/,path);
});

test('L3 首屏超时不死等，再试不派发写入',async t=>{
  const browser=await chromium.launch();t.after(()=>browser.close());
  const p=await browser.newPage({locale:'zh-CN'});
  let writes=0,release;
  const stalled=new Promise(r=>release=r);
  p.on('request',req=>{if(req.method()!=='GET')writes++;});
  await p.route('**/api/t/ideas',async route=>{await stalled;await route.abort().catch(()=>{});},{times:1});
  await p.goto(root);
  await p.locator('.studio-opening [role=alert]').waitFor({timeout:16000});
  release();
  await p.getByRole('button',{name:'重试'}).click();await p.locator('.app').waitFor();
  assert.equal(writes,0);
});

for(const [width,height,engine] of [[1440,900,chromium],[375,812,webkit]]){
  test('F8 成片上游提醒、还原和宿主模式限制 '+width,async t=>{
    const browser=await engine.launch();t.after(()=>browser.close());
    const p=await browser.newPage({viewport:{width,height},locale:'zh-CN',hasTouch:width<500,isMobile:width<500});
    p.setDefaultTimeout(5800);
    const {update}=await import('../server/db.ts');
    const canvas_id=insert('canvases',{title:'夜班 · 光线'}).id;
    const source=insert('canvas_nodes',{canvas_id,title:'夜雨',type:'text',x:0,y:0,w:300,h:218,data:{text:'清晨，站台的灯刚刚熄灭。'}});
    const card=insert('canvas_nodes',{canvas_id,title:'站台全景',type:'image',x:width<500?0:450,y:width<500?320:0,w:320,h:230,
      data:{mode:'t2i',prompt:'雨夜的站台'}});
    insert('canvas_edges',{canvas_id,from_id:source.id,to_id:card.id,kind:'ref'});
    const poster=saveFile(readFileSync('tests/media/0.jpg'),'night.jpg','image/jpeg');
    const task=insert('takes',{canvas_id,node_id:card.id,status:'done',file:poster.id,poster:poster.id,
      spec:{prompt:'雨夜的站台',video:false,aspect:'16:9',frame:0,label:card.title,mode:'文生图',refs:[{sourceId:source.id,text:'雨夜',name:source.title,use:'文字参考'}]}});
    let renders=0;
    p.on('request',req=>{if(req.url().endsWith('/api/takes/render'))renders++;});
    await p.goto(root+'/#/canvas/'+canvas_id);
    const label=p.locator('[data-node="'+card.id+'"]').getByText('上游已更新');
    await label.waitFor();
    await fitCanvas(p);
    await p.waitForTimeout(380);
    if(process.env.REFERENCE)await p.screenshot({path:'../screenshots/'+(width<500?'mobile':'desktop')+'/upstream.png',animations:'disabled'});
    update('canvas_nodes',source.id,{data:{text:'雨夜'}});
    await p.reload();
    await p.locator('[data-node="'+card.id+'"] img').first().waitFor();
    assert.equal(await label.count(),0);
    assert.equal(get('takes',task.id).file,poster.id);
    installHost({...fixture,features:{director:false}});
    try{
      await p.goto(root+'/#/projects/train/script?mode=shots&scene=platform');await p.reload();
      const shot=p.locator('[data-row=shot1]');
      await shot.getByRole('button',{name:'镜 02',exact:true}).click();
      await shot.getByRole('button',{name:'镜 02 本次目标时长'}).click();
      const dialog=p.locator('dialog.v-dialog');
      await dialog.getByLabel('本次目标时长').fill('20');
      await dialog.getByRole('button',{name:'完成',exact:true}).click();
      await shot.getByRole('button',{name:'生成视频'}).click();
      await dialog.getByText(/≤ 1 次视频/).waitFor();
      assert.equal(await dialog.getByRole('radio').count(),0);
      assert.equal(renders,0);
    }finally{installHost(fixture);}
  });
}

test('P7/P8 混合画布 50 与 100 节点不自动取原片，平移不逐像素写节点',async t=>{
  const browser=await chromium.launch();t.after(()=>browser.close());
  const jpg=saveFile(readFileSync('tests/media/0.jpg'),'cover.jpg','image/jpeg');
  const clip=saveFile(execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=blue:s=160x90:r=24:d=1',
    '-pix_fmt','yuv420p','-movflags','frag_keyframe+empty_moov','-f','mp4','-']),'clip.mp4','video/mp4');
  for(const count of [50,100]){
    const canvas_id=insert('canvases',{title:'夜班'}).id;
    const cards=[];
    for(let i=0;i<count;i++){
      const type=['text','image','video','text'][i%4];
      const data=type==='text'?{text:'站台上的倒影'.repeat(30)}:
        {file:type==='image'?jpg.id:clip.id,mime:type==='image'?jpg.mime:clip.mime,reference:{poster:jpg.id}};
      const node=insert('canvas_nodes',{canvas_id,type,title:'夜班 '+i,x:i%10*390,y:Math.floor(i/10)*340,w:300,h:230,data});
      if(i%4===1)insert('canvas_edges',{canvas_id,from_id:cards.at(-1).id,to_id:node.id,kind:'ref'});
      cards.push(node);
    }
    const p=await browser.newPage({viewport:{width:1440,height:900},locale:'zh-CN'});
    let originals=0,writes=0;
    p.on('request',req=>{
      if(req.url().endsWith('/files/'+clip.id))originals++;
      if(req.method()!=='GET'&&/canvas_nodes|\/nodes$/.test(req.url()))writes++;
    });
    await p.goto(root+'/#/canvas/'+canvas_id);
    await p.locator('.node[data-node]').first().waitFor();
    await fitCanvas(p);
    await p.waitForTimeout(250);
    assert.equal(await p.locator('.node[data-node]').count(),count);
    const coords=()=>p.locator('.node[data-node]').first().boundingBox();
    const before=await coords();
    const point=await p.locator('.canvas-wrap').evaluate(e=>{
      const r=e.getBoundingClientRect();
      for(let y=r.top+80;y<r.bottom-60;y+=16)for(let x=r.left+60;x<r.right-180;x+=20){
        const hit=document.elementFromPoint(x,y);
        if(hit===e||hit?.matches('.canvas-layer, .canvas-layer > svg'))return {x,y};
      }
    });
    assert.ok(point);await p.mouse.move(point.x,point.y);await p.mouse.down({button:'right'});
    await p.mouse.move(point.x+100,point.y+40,{steps:20});await p.mouse.up({button:'right'});
    await p.waitForTimeout(180);
    assert.ok(Math.abs((await coords()).x-before.x)>50);
    assert.equal(originals,0);assert.equal(writes,0);assert.equal(list('canvas_nodes',{canvas_id}).length,count);
    await p.close();
  }
});

test('空间里隐藏语音和模式切换，私人安装支持附件和方案预览',()=>{
  const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
  const muse=read('src/Muse.tsx');
  assert.match(muse,/\{!inSpace\(\)&&<span className="muse-voice">/);
  assert.match(muse,/\{!inSpace\(\)&&<ModeChip/);
  assert.match(muse,/if \(!at && \(!inSpace\(\) \|\| inPrivateSpace\(\)\)\) \{[\s\S]*?items\.unshift\(\{ label: t\('上传文件'\)/);
  assert.match(muse,/每条消息调用一次推理，生成需另行确认。/);
  assert.match(read('src/pages/QuickCapture.tsx'),/!inSpace\(\) && \(!hasAudio[\s\S]*?<VoiceButton/);
});
