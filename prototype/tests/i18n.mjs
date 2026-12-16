// 英文界面回归：t()/tn() 文案都有英文；英文浏览器里各主要页面没有残留的中文界面文字（样本作品内容除外）；英文变长后不横向溢出、按钮文字不被截断。
import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,readdirSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {chromium} from 'playwright';
process.env.API_PORT='0';
process.env.DATA_DIR=mkdtempSync(join(tmpdir(),'musepot-i18n-'));
const {EN}=await import('../shared/i18n-en.ts');
const {seedReference}=await import('./fixture.mjs');
const {server}=await import('../server/index.ts');
if(!server.listening)await once(server,'listening');
const root='http://127.0.0.1:'+server.address().port;
const {canvas,b,idea}=await seedReference(root);
const browser=await chromium.launch();
after(async()=>{await browser.close();server.close();});

// 样本里用户自己写的内容允许保留中文
const dump=await (await fetch(root+'/api/export.json')).json();
const seed=[];
(function walk(v){if(typeof v==='string')seed.push(v);else if(v&&typeof v==='object')Object.values(v).forEach(walk);})(dump.tables);
const corpus=seed.join('\n');
const {IDEA_CATEGORIES,IDEA_STATUSES,PROJECT_TYPES,PROJECT_STAGES,SHOT_SIZES}=await import('../shared/labels.ts');
const builtin=[...IDEA_CATEGORIES,...IDEA_STATUSES,...PROJECT_TYPES,...PROJECT_STAGES,...SHOT_SIZES];

test('每条 t()/tn() 文案都有英文', ()=>{
  const src=new URL('../src/',import.meta.url).pathname;
  const files=readdirSync(src,{recursive:true}).filter(f=>/\.tsx?$/.test(f)&&!f.endsWith('i18n.ts'));
  const missing=new Set();
  for(const f of files){
    const text=readFileSync(join(src,f),'utf8');
    for(const m of text.matchAll(/\btn?\(\s*'((?:[^'\\\n]|\\.)*)'/g)){
      const key=m[1].replace(/\\n/g,'\n').replace(/\\'/g,"'").replace(/\\\\/g,'\\');
      if(/[一-鿿]/.test(key)&&EN[key]===undefined)missing.add(f+': '+key);
    }
  }
  assert.deepEqual([...missing],[]);
});

test('英文描述按正文选择景别及画幅标签，内置编号和中文作品不改写',async()=>{
  const {modelPrompt,shotPrompt}=await import('../shared/studio.ts');
  const shot={visual:'At the station.',shot_size:'特写',camera_move:'Pan'};
  assert.equal(shotPrompt(shot),'At the station.\nShot size: Close-up\nCamera: Pan');
  assert.equal(shot.shot_size,'特写');
  assert.equal(shotPrompt({...shot,visual:'车站。'}),'车站。\n景别：特写\n运镜：Pan');
  assert.equal(modelPrompt('@图片1 @视频1 A train arrives.','9:16'),'Aspect ratio: 9:16\n@图片1 @视频1 A train arrives.');
  assert.equal(modelPrompt('@视频1 列车进站。'),'画面比例：16:9\n@视频1 列车进站。');
});

test('MP-090 关于在左栏、收起态及手机首页均可访问，关闭不丢草稿',async()=>{
  const {version}=JSON.parse(readFileSync('package.json'));
  for(const [width,locale,name] of [[1440,'zh-CN','关于'],[768,'en-US','About'],[375,'zh-CN','关于'],[320,'en-US','About']]){
    const p=await browser.newPage({viewport:{width,height:812},locale,isMobile:width<768,hasTouch:width<768});
    try{
      p.setDefaultTimeout(5000);
      await p.goto(root+'/#/');
      const draft=p.locator('.home-deck textarea').first();
      await draft.fill('Draft 090');
      const entry=p.getByRole('button',{name,exact:true});
      await entry.click();
      const dialog=p.getByRole('dialog',{name,exact:true});
      await dialog.waitFor();
      assert.deepEqual((await dialog.innerText()).split('\n').filter(Boolean),['MusePot v'+version,'Created by chora666','Open Source · MIT License','GitHub ↗']);
      const link=dialog.getByRole('link');
      assert.equal(await link.getAttribute('href'),'https://github.com/Chora666/musepot');
      assert.equal(await link.getAttribute('target'),'_blank');
      assert.equal(await link.getAttribute('rel'),'noopener noreferrer');
      if(width>=768)await p.keyboard.press('Escape');
      else await dialog.getByRole('button').click();
      await dialog.waitFor({state:'hidden'});
      assert.equal(await draft.inputValue(),'Draft 090');
      if(width===1440){
        await p.locator('.sidebar .brand button').click();
        await entry.click();
        await dialog.waitFor();
        await p.mouse.click(15,15);
        await dialog.waitFor({state:'hidden'});
      }
    }finally{await p.close();}
  }
});

const auditScript=new URL('../../tools/pixel-audit.js',import.meta.url).pathname;
// REFERENCE=1 时顺带拍英文参考截图（ACCEPTANCE「英文清单」）
const shots=process.env.REFERENCE?async(p,width,name)=>{
  if(process.env.REFERENCE==='shots'&&name!=='shots')return;
  await p.evaluate(()=>document.activeElement?.blur?.());await p.waitForTimeout(400);
  await p.screenshot({path:new URL(`../../screenshots/en/${width<768?'mobile':'desktop'}/${name}.png`,import.meta.url).pathname});
}:null;

const pages=[
  ['home','/'],['ideas','/ideas'],['idea','/ideas?sel='+idea.id],['projects','/projects'],
  ['project-home','/projects/train'],['project-canvases','/projects/train/canvases'],['overview','/projects/train/overview'],['board','/projects/train/board'],['story','/projects/train/story'],
  ['outline','/projects/train/outline'],['script','/projects/train/script'],
  ['shots','/projects/train/script?mode=shots&scene=platform'],['bible','/projects/train/bible'],
  ['library','/library'],['canvases','/canvas'],['canvas','/canvas/'+canvas.id+'?focus='+b.id],
];

async function scan(p){
  return p.evaluate(([corpus,builtin])=>{
    const visible=el=>{const r=el.getBoundingClientRect();if(!r.width||!r.height)return false;const s=getComputedStyle(el);return s.visibility!=='hidden'&&s.display!=='none';};
    const leftovers=new Set();
    // 样本里的作品内容可以是中文；但整段等于内置取值（类型、阶段、景别等）的仍算没翻译
    const check=(text,where)=>{for(const run of text.match(/[一-鿿]+/g)??[])if(!corpus.includes(run)||builtin.includes(run))leftovers.add(where+': '+text.trim().slice(0,60));};
    const walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT);
    for(let n=walker.nextNode();n;n=walker.nextNode()){
      const el=n.parentElement;
      if(!el||el.closest('textarea,input,[contenteditable="true"],script,style')||!visible(el))continue;
      check(n.nodeValue,el.tagName.toLowerCase());
    }
    for(const el of document.querySelectorAll('[aria-label],[placeholder],[title],[alt],[data-tip],[aria-valuetext]')){
      if(!visible(el))continue;
      for(const a of ['aria-label','placeholder','title','alt','data-tip','aria-valuetext']){const v=el.getAttribute(a);if(v)check(v,a);}
    }
    const clipped=[];
    for(const el of document.querySelectorAll('button,[role=tab],.btn')){
      if(!visible(el)||!el.textContent.trim())continue;
      const s=getComputedStyle(el);
      const ellipsis=s.textOverflow==='ellipsis'||el.querySelector('.ellipsis');
      if(!ellipsis&&el.scrollWidth>el.clientWidth+1)clipped.push(el.textContent.trim().slice(0,40)+' '+el.scrollWidth+'>'+el.clientWidth);
    }
    return {leftovers:[...leftovers],clipped,overflow:document.documentElement.scrollWidth-innerWidth};
  },[corpus,builtin]);
}

for(const width of [1440,375,320]){
  test(`英文界面 ${width}`,async t=>{
    const p=await browser.newPage({viewport:{width,height:width<768?812:900},hasTouch:width<768,isMobile:width<768,locale:'en-US'});
    t.after(()=>p.close());p.setDefaultTimeout(8000);
    const problems=[];
    for(const [name,path] of pages){
      await p.goto(root+'/#'+path);await p.reload();await p.waitForLoadState('networkidle');await p.waitForTimeout(250);
      assert.equal(await p.evaluate(()=>document.documentElement.lang),'en');
      const r=await scan(p);
      if(r.leftovers.length)problems.push(name+' 中文残留 '+JSON.stringify(r.leftovers));
      if(r.clipped.length)problems.push(name+' 按钮截断 '+JSON.stringify(r.clipped));
      if(r.overflow>1)problems.push(name+' 横向溢出 '+r.overflow+'px');
      if(name==='shots'){
        await p.locator('[data-row=shot1] .v-link').click();
        await p.locator('.smart-source').first().waitFor();
        const links=await scan(p);
        if(links.leftovers.length||links.clipped.length||links.overflow>1)problems.push('Smart links '+JSON.stringify(links));
        await p.getByRole('button',{name:'Manual links',exact:true}).click();
        const manual=await scan(p);
        if(manual.leftovers.length)problems.push('Manual links '+JSON.stringify(manual.leftovers));
        await p.getByRole('button',{name:'Smart links',exact:true}).click();
        await p.locator('.smart-source').first().waitFor();
        await p.keyboard.press('Escape');
      }
      if(shots&&width!==320&&['home','shots','canvas'].includes(name))await shots(p,width,name);
    }
    // 英文下像素网格规则照样成立：与交给 Muse 的自查脚本同一份
    await p.addScriptTag({path:auditScript});
    const canvasReport=await p.evaluate(()=>window.musepotPixelAudit());
    for(const c of canvasReport.checks)if(c.result==='失败')problems.push('canvas 像素自查 '+c.id+' '+JSON.stringify(c.samples));
    await p.getByRole('button',{name:'Settings',exact:true}).first().click();
    await p.locator('.node-composer').waitFor();
    await p.addScriptTag({path:auditScript});
    const composerReport=await p.evaluate(()=>window.musepotPixelAudit());
    for(const c of composerReport.checks)if(c.result==='失败')problems.push('composer 像素自查 '+c.id+' '+JSON.stringify(c.samples));
    if(shots&&width!==320)await shots(p,width,'composer');
    const r=await scan(p);
    if(r.leftovers.length)problems.push('composer 中文残留 '+JSON.stringify(r.leftovers));
    if(r.clipped.length)problems.push('composer 按钮截断 '+JSON.stringify(r.clipped));
    assert.deepEqual(problems,[]);
  });
}

// 英文展示和实际提交分别核对，避免把显示用的 @Image1 发给模型。
test('英文参考条、确认、返回修改及成片参数保留同一套引用',async t=>{
  const {insert,list}=await import('../server/db.ts');
  const board=insert('canvases',{title:'Night train',project_id:'train'});
  const refs=['Platform','Ticket'].map((name,i)=>{
    const file=list('takes',{shot_id:'shot'+i})[0].file;
    return {name,file,poster:file,media:'image',use:'图片参考'};
  });
  const node=insert('canvas_nodes',{canvas_id:board.id,type:'video',x:0,y:0,w:320,h:240,title:'视频 1',
    data:{mode:'t2v',params:{duration:3},prompt:'Push in.',refs}});
  const p=await browser.newPage({locale:'en-US',viewport:{width:1280,height:800}});
  t.after(()=>p.close());p.setDefaultTimeout(8000);
  const btn=name=>p.getByRole('button',{name,exact:true});
  await p.goto(root+'/#/canvas/'+board.id+'?focus='+node.id);
  await btn('Settings').first().click();
  const field=p.locator('.node-composer textarea').first();
  await field.focus();
  await field.evaluate(el=>el.setSelectionRange(0,0));
  await p.locator('.rail-item').first().click();
  await p.getByText('Insert @Image1',{exact:true}).click();
  await p.waitForFunction(()=>document.querySelector('.node-composer textarea').value.includes('@Image1'));
  await btn('Import prompt from shot').click();
  await p.locator('.v-import').first().click();
  assert.match(await p.locator('.v-diff .v-copy').first().innerText(),/@Image1/);
  await p.keyboard.press('Escape');
  const dialog=p.locator('.v-dialog');
  await p.locator('.run-generation').click();
  await btn('Confirm generation').waitFor();
  assert.match(await dialog.innerText(),/Omni reference/);
  assert.match(await dialog.innerText(),/Image reference/);
  assert.deepEqual((await scan(p)).leftovers,[]);
  await btn('Back to edit').click();
  const edit=dialog.locator('textarea').first();
  assert.match(await edit.inputValue(),/@Image1/);
  await edit.fill('Follow @Image2. Keep @Image1.');
  await btn('Review settings').click();
  const sending=p.waitForRequest(r=>r.url().endsWith('/api/takes/render'));
  await btn('Confirm generation').click();
  const {spec}=(await sending).postDataJSON();
  assert.equal(spec.prompt,'Follow @图片2. Keep @图片1.');
  assert.deepEqual(spec.refs.map(x=>x.file),refs.map(x=>x.file));
  await btn('View result').first().click({timeout:18000});
  await dialog.locator('summary').filter({hasText:'Generation settings'}).click();
  assert.match(await dialog.innerText(),/Follow @Image2. Keep @Image1./);
  assert.deepEqual((await scan(p)).leftovers,[]);
});
