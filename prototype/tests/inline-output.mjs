import {fitCanvas} from './navigator.mjs';
import assert from 'node:assert/strict';
import {test,after} from 'node:test';
import {mkdtempSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {chromium} from 'playwright';


process.env.DATA_DIR=mkdtempSync(join(tmpdir(),'musepot-interactions-'));
process.env.API_PORT='0';
delete process.env.GEN_WEBHOOK_URL;
await import('./fixture.mjs');
const {server}=await import('../server/index.ts');
if(!server.listening)await once(server,'listening');
const root='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch();
after(async()=>{await browser.close();server.close()});
async function api(path,body,expected=200,method=body?'POST':'GET'){
  const r=await fetch(root+'/api/'+path,{method,body:body?JSON.stringify(body):undefined});
  const data=await r.json();
  assert.equal(r.status,expected,path+' '+JSON.stringify(data.error));
  return data;
}
const board=async()=> (await api('t/canvases',{title:'回归',project_id:'train'})).id;
const make=(c,title,type,x,y=0,data={})=>api('t/canvas_nodes',{canvas_id:c,title,type,x,y,w:300,h:230,data});
const btn=(p,name)=>p.getByRole('button',{name,exact:true});

async function page(t,width,path='/') {
  const p=await browser.newPage({viewport:{width,height:width<768?844:720},hasTouch:width<768,isMobile:width<768,locale:'zh-CN'});
  t.after(()=>p.close()); p.setDefaultTimeout(3500);
  await p.goto(root+'/#'+path);
  await p.waitForLoadState('networkidle');
  return p;
}
async function check(p,id,width) {
  const overflow=await p.evaluate(()=>Array.from(document.querySelectorAll('main,.page,.canvas-tools,.canvas-strip,.v-shot,.inspector')).filter(el=>el.clientWidth&&el.scrollWidth>el.clientWidth+2).map(el=>[el.className,el.clientWidth,el.scrollWidth]));
  assert.deepEqual(overflow,[]);
  await p.screenshot({path:'checks/'+id+'-'+width+'.png',animations:'disabled'});
}
async function downloadCard(p,card,file,width){
  const link=card.getByRole('link',{name:'下载',exact:true});
  assert.equal(await link.count(),1);
  const [download]=await Promise.all([p.waitForEvent('download'),width<768?link.tap():link.click()]);
  const src=await fetch(root+'/api/files/'+file);
  assert.deepEqual(readFileSync(await download.path()),Buffer.from(await src.arrayBuffer()));
  assert.ok(download.suggestedFilename().endsWith(src.headers.get('content-type')==='video/mp4'?'.mp4':'.jpg'));
}
async function checkCover(p,selected,width){
  const card=p.locator('[data-node="'+await selected.getAttribute('data-node')+'"]');
  const panel=p.locator('.node-composer');
  if(await panel.isVisible())await btn(panel,'关闭').click();
  await panel.waitFor({state:'hidden'});
  const box=await card.boundingBox(),x=box.x+box.width*.24,y=box.y+box.height*.34;
  if(width<768)await p.touchscreen.tap(x,y);else await p.mouse.click(x,y);
  await panel.waitFor();
  assert.equal(await card.locator('.clip-player').count(),0);
  await btn(panel,'关闭').click();
  await panel.waitFor({state:'hidden'});
  const play=btn(card,'播放视频');
  if(width<768)await play.tap();else await play.click();
  await card.locator('.clip-player video').waitFor();
  assert.equal(await panel.isVisible(),false);
}
async function checkPlayer(p,card){
  const video=card.locator('video');
  await p.waitForFunction(()=>document.querySelector('.node.sel video')?.currentTime>0);
  assert.ok(await video.evaluate(v=>!v.controls&&v.disablePictureInPicture));
  await btn(card,'暂停').click();
  assert.ok(await video.evaluate(v=>v.paused));
  await card.getByRole('slider',{name:'播放进度'}).fill('0.4');
  assert.ok(Math.abs((await video.evaluate(v=>v.currentTime))-.4)<.05);
  await btn(card,'开启声音').click();
  assert.equal(await video.evaluate(v=>v.muted),false);
  await btn(card,'静音').click();
}
const stills=(await api('t/takes')).filter(t=>t.file&&!t.spec.video);
const link=(c,a,b)=>api('t/canvas_edges',{canvas_id:c,from_id:a.id,to_id:b.id,kind:'ref',ord:0});
const submit=async p=>{
  await p.locator('.run-generation').click();
  await btn(p.locator('.v-dialog'),'确认生成').click();
  await p.locator('.v-dialog').waitFor({state:'hidden'});
};
for(const width of [1280,390,320]){
  async function add(p,name){
    await btn(p,'添加节点').click();
    assert.equal(await btn(p,'添加生成卡').count(),0);
    await btn(p,name+'节点').click();
    await p.locator('.node-composer').waitFor();
  }
  for(const [kind,label] of [['image','图片'],['video','视频']]){
    test('I1 '+label+'卡直接上传、引用与原位生成 '+width,async t=>{
      // 首次准备视频会给项目创建分镜组，完成后再开独立的上传画布。
      const sample=(await api('t/takes')).find(t=>t.file&&t.spec.video===(kind==='video'));
      let file=sample?.file;
      if(!file){
        const task=await api('takes/render',{id:crypto.randomUUID(),shot:stills[0].shot_id,spec:{...stills[0].spec,video:true,seconds:1}});
        for(let i=0;i<100&&!file;i++){
          await new Promise(resolve=>setTimeout(resolve,150));
          file=(await api('t/takes/'+task.id)).file;
        }
        assert.ok(file);
      }
      const c=await board(),p=await page(t,width,'/canvas/'+c);
      await add(p,label);
      const card=p.locator('.node.sel'),panel=p.locator('.node-composer');
      const id=await card.getAttribute('data-node');
      const read=()=>api('t/canvas_nodes/'+id);
      assert.equal((await read()).type,kind);
      assert.equal(await btn(panel,label+'生成').getAttribute('aria-pressed'),'true');
      assert.equal(await panel.locator('.video-duration').count(),Number(kind==='video'));
      const upload=btn(card,'上传'+label);
      await upload.waitFor();
      if(width>768)await p.mouse.move(160,160);
      await check(p,'I1-'+kind,width);
      const bytes=await fetch(root+'/api/files/'+file);
      assert.ok(bytes.ok&&bytes.headers.get('content-type').startsWith(kind+'/'));
      const input=card.locator('input[type=file]');
      assert.equal(await input.getAttribute('accept'),kind+'/*');
      await panel.locator('.composer-text').fill('延续雨夜');
      await input.setInputFiles({name:kind==='video'?'夜.mp4':'雨.jpg',mimeType:kind==='video'?'video/mp4':'image/jpeg',buffer:Buffer.from(await bytes.arrayBuffer())});
      await panel.locator('.rail-item').waitFor();
      await card.locator(kind==='image'?'img':'.clip-view').waitFor();
      const saved=await read();
      assert.ok(saved.data.file);
      assert.equal(saved.data.prompt,'延续雨夜');
      const preview=await api('gen/preview/'+id);
      assert.equal(preview.mode,kind==='video'?'omni_ref':'ref2i');
      assert.equal(preview.references[0].ref.file,saved.data.file);
      if(kind==='video'){
        const poster=saved.data.refs.find(r=>r.file===saved.data.file)?.poster;
        assert.ok(poster&&poster!==saved.data.file);
        const image=card.locator('.clip-view .clip-poster img');
        await image.waitFor();
        assert.equal(await image.getAttribute('src'),'/api/files/'+poster);
        assert.ok(await image.evaluate(el=>el.naturalWidth>0));
        assert.equal(await card.locator('.clip-view video').count(),0);
      }
      await check(p,'I1-upload-'+kind,width);
      if(kind==='video'){
        await checkCover(p,card,width);
        await checkPlayer(p,card);
        await downloadCard(p,card,saved.data.file,width);
        await check(p,'I1-player',width);
        await btn(card,'放大视频').click();
        await card.locator('.clip-view:modal').waitFor();
        await btn(card,'存入素材库').click();
        await btn(card,'已存入素材库 · 参考').waitFor();
        assert.equal(await card.locator('.clip-view header').evaluate(e=>e.scrollWidth<=e.clientWidth+1),true);
        assert.equal((await api('t/assets')).filter(a=>a.files.includes(saved.data.file)).length,1);
        await btn(card,'关闭').click();
        assert.ok(await card.locator('video').evaluate(v=>v.paused&&Math.abs(v.currentTime-.4)<.05));
        await card.locator('.node-caption').click();
        await panel.locator('.duration').fill('1');
      }
      await submit(p);
      await card.locator('.generation-progress').waitFor();
      await card.locator('.generation-progress').waitFor({state:'hidden',timeout:15000});
      await card.locator('.generation-'+kind).waitFor();
      await check(p,'I1-result-'+kind,width);
      assert.equal(await p.locator('.node').count(),1);
      const downstream=await make(c,'下游','video',470);
      await link(c,saved,downstream);
      const out=(await api('t/takes')).find(t=>t.node_id===id);
      assert.notEqual(out.file,saved.data.file);
      await downloadCard(p,card,out.file,width);
      assert.equal((await api('gen/preview/'+downstream.id)).references[0].ref.file,out.file);
    });
  }
  test('I3 切换类型同步上传、参数和草稿，上传中继续输入 '+width,async t=>{
    const c=await board(),p=await page(t,width,'/canvas/'+c);
    await add(p,'图片');
    const card=p.locator('.node.sel'),panel=p.locator('.node-composer');
    const id=await card.getAttribute('data-node');
    await panel.locator('.composer-text').fill('保留');
    await btn(panel,'视频生成').click();
    await btn(card,'上传视频').waitFor();
    assert.equal(await panel.locator('.video-duration').count(),1);
    await btn(panel,'图片生成').click();
    await btn(card,'上传图片').waitFor();
    assert.equal(await panel.locator('.composer-text').inputValue(),'保留');
    let resume;
    const hold=new Promise(r=>resume=r);
    await p.route('**/api/files?name=*',async r=>{await hold;await r.continue()});
    const picker=p.waitForEvent('filechooser');
    await btn(card,'上传图片').click();
    await (await picker).setFiles('tests/media/0.jpg');
    await panel.locator('.composer-text').fill('保留，夜景');
    resume();
    await panel.locator('.rail-item').waitFor();
    assert.equal((await api('t/canvas_nodes/'+id)).data.prompt,'保留，夜景');
    await check(p,'I3',width);
    if(width>768)await panel.locator('.rail-item').hover();
    if(await panel.locator('.rail-remove').isVisible())await panel.locator('.rail-remove').click();
    else{
      await panel.locator('.rail-item').click();
      await p.locator('.menu').getByText('移除',{exact:true}).click();
    }
    await panel.locator('.rail-item').waitFor({state:'detached'});
    assert.equal(await panel.getByLabel('参考方式').innerText(),'无参考');
    await card.locator('img').waitFor();
    await panel.locator('.run-generation').click();
    await p.locator('.v-dialog').waitFor();
    assert.equal((await api('gen/preview/'+id)).references.length,0);
    assert.equal(await p.locator('.node').count(),1);
  });
  test('I2 文本卡共用消息栏，候选采纳前保留手写内容 '+width,async t=>{
    const c=await board(),p=await page(t,width,'/canvas/'+c);
    await add(p,'文本');
    const body=p.locator('.text-body'),panel=p.locator('.node-composer');
    const field=panel.locator('.composer-text');
    const asset=await api('t/assets',{kind:'character',title:'站台角色'+width,body:'灰色大衣',tags:[],files:[stills[0].file]});
    await btn(panel,'AI 助手').click();
    assert.equal(await btn(p,'自由创作').isDisabled(),true);
    await p.getByLabel('补充要求',{exact:true}).fill('车站');
    await btn(p,'自由创作').click();
    await p.getByLabel('候选正文').waitFor();
    await btn(p,'取消').click();
    assert.equal(await field.inputValue(),'');
    await field.fill('雨停了。风还在。');
    assert.equal(await btn(panel,'文本生成').count(),0);
    await btn(panel,'添加参考').click();
    await p.getByLabel('搜索素材').fill(asset.title);
    await p.locator('.writing-options button').click();
    await btn(p,'完成').click();
    await check(p,'I2-text',width);
    const requests=[];
    p.on('request',r=>{if(r.url().endsWith('/api/ai'))requests.push(r.postDataJSON())});
    await field.evaluate(el=>el.setSelectionRange(0,4));
    await btn(panel,'创作模板').click();
    await p.locator('.ct-grid button').first().click();
    assert.equal(await p.getByLabel('创作要求',{exact:true}).inputValue(),'雨停了。');
    assert.equal(await p.locator('.ct-library .writing-chip').innerText(),asset.title);
    await p.keyboard.press('Escape');
    await field.evaluate(el=>el.setSelectionRange(0,4));
    await btn(panel,'AI 助手').click();
    await btn(p,'润色').click();
    assert.equal(requests.length,0);
    await btn(p,'润色正文').click();
    await p.getByLabel('候选正文').waitFor();
    assert.equal(requests.length,1);
    assert.equal(requests[0].text,'雨停了。');
    assert.equal(requests[0].action,'polish');
    assert.deepEqual(requests[0].assets,[{id:asset.id,version:asset.updated_at,image:stills[0].file}]);
    await check(p,'I2-preview',width);
    await p.getByLabel('候选正文').fill('云散了。');
    assert.equal(await body.textContent(),'雨停了。风还在。');
    await btn(p,'替换选中').click();
    await p.locator('.cand').waitFor({state:'hidden'});
    assert.equal(await body.textContent(),'云散了。风还在。');
    await panel.locator('.writing-chip').click();
    await field.evaluate(el=>el.setSelectionRange(0,0));
    await btn(panel,'AI 助手').click();
    await btn(p,'自由创作').click();
    await p.getByLabel('候选正文').fill('列车远去。');
    assert.deepEqual(requests[1].assets,[]);
    await btn(p,'追加到末尾').click();
    await p.locator('.cand').waitFor({state:'hidden'});
    assert.equal(await body.textContent(),'云散了。风还在。\n\n列车远去。');
    await btn(panel,'AI 助手').click();
    await btn(p,'自由创作').click();
    await p.getByLabel('候选正文').fill('第二个节点');
    await btn(p,'新建文本节点').click();
    await p.locator('.cand').waitFor({state:'hidden'});
    await p.reload();
    await p.getByText('第二个节点',{exact:true}).first().waitFor();
    assert.deepEqual((await api('t/canvas_nodes?canvas_id='+c)).map(n=>n.data.text).sort(),['云散了。风还在。\n\n列车远去。','第二个节点']);
  });

  test('H1 连线和卡内素材只作普通参考、定位 '+width,async t=>{
    const c=await board(),a=await make(c,'站台','image',0,0,{file:stills[0].file}),
      b=await make(c,'入夜','generate',430,0,{mode:'t2v',prompt:'灯亮起',refs:[
        {name:'列车',media:'image',use:'图片参考',file:stills[1].file,poster:stills[1].file}
      ]});
    await link(c,a,b);
    const p=await page(t,width,'/canvas/'+c+'?focus='+b.id);
    await btn(p,'参数').click();
    assert.equal(await btn(p,'管理参考').count(),0);
    const menu=p.locator('.menu'),more=p.locator('.rail-item');
    await more.first().click();
    await check(p,'H1-menu',width);
    const box=await menu.boundingBox(),tile=await p.locator('.rail-cell').first().boundingBox();
    assert.ok(box.y+box.height<=tile.y||box.y>=tile.y+tile.height);
    assert.equal(await menu.getByText(/首帧|尾帧/).count(),0);
    await p.keyboard.press('Escape');
    await more.last().click();
    assert.equal(await menu.getByText(/首帧|尾帧/).count(),0);
    await p.keyboard.press('Escape');
    await p.locator('.run-generation').click();
    await p.locator('.v-dialog').waitFor();
    assert.deepEqual((await api('gen/preview/'+b.id)).references.map(r=>r.role),['ref','ref']);
    await btn(p.locator('.v-dialog'),'关闭').click();
    await more.first().getByText('@图片1',{exact:true}).waitFor();
    await more.first().click();await btn(menu,'定位来源').click();
    await p.locator('.node.sel[data-node="'+a.id+'"]').waitFor();
    await check(p,'H1-source',width);
  });
  test('H2 原位生成、播放、预连与重复生成跟随 '+width,async t=>{
    const c=await board(),a=await make(c,'镜头','generate',0,0,{mode:'t2v',params:{duration:1}}),
      b=await make(c,'下游','generate',430,0,{mode:'t2v',prompt:'继续'});
    await link(c,a,b);
    const p=await page(t,width,'/library?format=video');
    await p.locator('.asset-tabs').waitFor();
    await p.waitForLoadState('networkidle');
    await p.goto(root+'/#/canvas/'+c+'?focus='+a.id);
    const card=p.locator('.node.sel');
    await btn(p,'参数').click();
    await btn(card,'上传视频').waitFor();
    assert.equal(await card.locator('[download]').count(),0);
    await check(p,'H2-empty',width);
    await p.locator('.composer-text').fill('站台');
    await submit(p);
    await card.locator('.generation-progress').waitFor();
    assert.equal(await card.locator('[download]').count(),0);
    await check(p,'H2-working',width);
    await card.locator('.generation-video').waitFor({timeout:15000});
    const result=async()=> (await api('t/takes')).filter(t=>t.node_id===a.id).at(-1);
    const first=await result();
    assert.ok(!first.output_id);
    assert.equal(await p.locator('.node').count(),2);
    const read=async()=> (await api('gen/preview/'+b.id)).references[0].ref.file;
    assert.equal(await read(),first.file);
    await check(p,'H2-ready',width);
    await checkCover(p,card,width);
    await checkPlayer(p,card);
    await downloadCard(p,card,first.file,width);
    await check(p,'H2-player',width);
    await btn(card,'播放视频').click();
    await btn(card,'暂停').waitFor();
    await btn(p,'参数').click();await submit(p);
    await card.locator('.generation-progress').waitFor();
    assert.equal(await read(),first.file);
    await card.locator('.generation-video').waitFor({timeout:15000});
    await card.locator('.generation-progress').waitFor({state:'hidden',timeout:15000});
    const next=await result();
    assert.notEqual(first.file,next.file);
    await downloadCard(p,card,next.file,width);
    assert.equal(await read(),next.file);
    await btn(card,'查看结果').click();
    const versions=p.locator('.v-versions button');
    await versions.first().click();
    assert.ok((await p.locator('.v-screen video').getAttribute('src')).includes(first.file));
    assert.ok(await p.locator('.v-screen video').evaluate(v=>!v.controls&&v.disablePictureInPicture));
    assert.equal(await read(),next.file);
    const preview=p.locator('.v-dialog');
    await btn(preview,'存入素材库').click();
    await btn(preview,'已存入素材库 · 参考').waitFor();
    assert.equal((await api('t/assets')).filter(a=>a.files.includes(first.file)).length,1);
    assert.equal((await api('t/assets')).filter(a=>a.files.includes(next.file)).length,0);
    await versions.last().click();
    await btn(preview,'存入素材库').waitFor();
    await check(p,'H2-history',width);
    await p.goto(root+'/#/library?format=video&kind=reference');
    const saved=(await api('t/assets')).find(a=>a.files.includes(first.file));
    await p.locator('.list-open').filter({hasText:saved.title}).first().waitFor();
    const videos=new Set((await api('t/files')).filter(f=>f.mime.startsWith('video/')).map(f=>f.id));
    assert.equal(await p.locator('.list-open').count(),(await api('t/assets')).filter(a=>a.kind==='reference'&&a.files.some(id=>videos.has(id))).length);
  });
  test('H3 新图原位显示并传给已连接的空图片卡 '+width,async t=>{
    const c=await board(),a=await make(c,'雨夜','generate',0,0,{mode:'t2i',prompt:'光影'}),
      b=await make(c,'下游','image',440);
    await link(c,a,b);
    const p=await page(t,width,'/canvas/'+c+'?focus='+a.id);
    await btn(p,'参数').click();await submit(p);
    await p.locator('.node.sel .generation-image').waitFor({timeout:12000});
    const take=(await api('t/takes')).find(t=>t.node_id===a.id);
    await p.locator('[data-node="'+b.id+'"] img[src*="'+take.file+'"]').waitFor();
    assert.equal(await p.locator('.node').count(),2);
    await fitCanvas(p);
    await check(p,'H3',width);
    await btn(p.locator('[data-node="'+a.id+'"]'),'查看结果').click();
    await btn(p.locator('.v-dialog'),'存入素材库').click();
    await btn(p.locator('.v-dialog'),'已存入素材库 · 参考').waitFor();
    const asset=(await api('t/assets')).find(a=>a.files.includes(take.file));
    assert.equal(asset.kind,'reference');
    await p.goto(root+'/#/library?kind=reference&sel='+asset.id);
    await p.locator('.detail-pane img[src*="'+take.file+'"]').waitFor();
    await p.getByPlaceholder('名称',{exact:true}).fill('新名称');
    await p.keyboard.press('Control+s');
    await p.getByText('已保存',{exact:true}).waitFor();
    await p.reload();
    await btn(p,'新名称').first().waitFor();
    await api('t/assets/'+asset.id,undefined,200,'DELETE');
    assert.equal((await fetch(root+'/api/files/'+take.file)).status,200);
  });
  test('H4 顶栏切输出、底栏自动显示参考方式与 @ 节点 '+width,async t=>{
    const c=await board(),a=await make(c,'站台','image',0,0,{file:stills[0].file}),
      b=await make(c,'主镜头','generate',430,0,{mode:'t2i',prompt:'雨后光影'}),
      note=await make(c,'旁白','text',0,380,{text:'雨停了。'});
    const p=await page(t,width,'/canvas/'+c+'?focus='+b.id);
    await btn(p,'参数').click();
    const panel=p.locator('.node-composer'),method=panel.getByLabel('参考方式');
    assert.equal(await panel.getByLabel('节点名').count(),0);
    assert.equal(await btn(panel,'图片生成').getAttribute('aria-pressed'),'true');
    assert.equal(await method.innerText(),'无参考');
    const add=btn(panel,'添加节点参考');
    await add.click();
    const picker=p.locator('.v-dialog');
    await check(p,'H4-picker',width);
    await picker.locator('.v-import').filter({hasText:'站台'}).click();
    await panel.locator('.rail-item').waitFor();
    assert.equal(await method.innerText(),'图片参考');
    await check(p,'H4-image',width);
    await btn(panel,'视频生成').click();
    assert.equal(await method.inputValue(),'全能参考');
    assert.equal(await panel.locator('.composer-controls select').count(),2);
    await method.selectOption('无参考');
    assert.equal(await panel.locator('.rail-item').count(),0);
    await panel.locator('.run-generation').click();
    await picker.waitFor();
    assert.equal(await picker.locator('.v-ref').count(),0);
    assert.deepEqual((await api('gen/preview/'+b.id)).references,[]);
    await btn(picker,'关闭').click();
    await method.selectOption('全能参考');
    await panel.locator('.rail-item').waitFor();
    await add.click();await picker.locator('.v-import').filter({hasText:'旁白'}).click();
    await panel.locator('.rail-item').nth(1).waitFor();
    assert.equal(await panel.locator('.composer-text').inputValue(),'雨后光影');
    assert.deepEqual((await api('gen/preview/'+b.id)).references.map(r=>r.node_id),[a.id,note.id]);
    assert.ok(await panel.locator('.composer-controls').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await check(p,'H4-video',width);
    await btn(panel,'图片生成').click();await panel.locator('.run-generation').click();
    await picker.waitFor();
    assert.equal((await api('gen/preview/'+b.id)).mode,'ref2i');
    assert.equal(await picker.locator('.v-ref').count(),2);
  });
  test('H5 左键框选、右键平移、侧栏临时收起与返回 '+width,async t=>{
    const c=await board(),a=await make(c,'站台','generate',0),b=await make(c,'车窗','image',435,0,{file:stills[1].file});
    const p=await page(t,width,'/canvas/'+c);
    const stage=p.locator('.canvas-wrap'),sidebar=p.locator('.sidebar');
    const card=p.locator('[data-node="'+a.id+'"]');
    const transform=()=>p.locator('.canvas-layer').evaluate(x=>x.style.transform);
    await fitCanvas(p);
    const area=await stage.boundingBox();
    if(width>768){
      assert.ok((await sidebar.boundingBox()).width<=68);
      await btn(p,'添加节点').hover();
      await p.waitForTimeout(420);
      await check(p,'H5-tools',width);
      const r=await card.boundingBox(),s=await p.locator('[data-node="'+b.id+'"]').boundingBox();
      const start=await transform();
      await p.mouse.move(r.x-12,r.y-12);await p.mouse.down();
      await p.mouse.move(s.x+20,s.y+60,{steps:10});
      await p.locator('.marquee').waitFor();
      await check(p,'H5-select',width);
      await p.mouse.up();
      assert.equal(await transform(),start);
      assert.equal(await p.locator('.node.sel').count(),2);
      for(const [x,y,dx,dy] of [[r.x+15,r.y+16,40,-20],[area.x+130,area.y+90,-40,20]]){
        const prev=await transform();
        await p.mouse.move(x,y);await p.mouse.down({button:'right'});
        await p.mouse.move(x+dx,y+dy,{steps:6});await p.mouse.up({button:'right'});
        assert.notEqual(await transform(),prev);
        assert.equal(await p.locator('.menu').count(),0);
        assert.equal(await p.locator('.node.sel').count(),2);
      }
      assert.equal(await transform(),start);
      await p.mouse.click(area.x+80,area.y+100);
      assert.equal(await p.locator('.node.sel').count(),0);
      await btn(p,'切换侧栏').click();assert.ok((await sidebar.boundingBox()).width>100);
    }else{
      const touch=await p.context().newCDPSession(p);
      const start=await transform(),y=area.y+70;
      await touch.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:70,y}]});
      await touch.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:110,y:y+15}]});
      await touch.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
      assert.notEqual(await transform(),start);
      assert.equal(await p.locator('.node.sel').count(),0);
      await check(p,'H5-touch',width);
    }
    await btn(p,'画布列表').click();await btn(p,'新画布').waitFor();
    if(width>768){
      assert.ok((await sidebar.boundingBox()).width>100);
      await p.goto(root+'/#/canvas/'+c);
      await stage.waitFor();assert.ok((await sidebar.boundingBox()).width<=68);
      await btn(p,'画布列表').click();await btn(p,'新画布').waitFor();
      assert.ok((await sidebar.boundingBox()).width>100);
    }
  });
}
