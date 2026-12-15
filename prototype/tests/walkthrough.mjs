// docs/simulation.md 的使用剧本 W1–W5、W8，在参考样本上逐步执行并核对预期。改动剧本须同步两处。
import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {chromium,webkit} from 'playwright';
process.env.API_PORT='0';
process.env.DATA_DIR=mkdtempSync(join(tmpdir(),'musepot-walkthrough-'));
const {seedReference}=await import('./fixture.mjs');
const {server}=await import('../server/index.ts');
if(!server.listening)await once(server,'listening');
const root='http://127.0.0.1:'+server.address().port;
const {canvas,b}=await seedReference(root);
const browser=await chromium.launch();
after(async()=>{await browser.close();server.close();});
const api=async path=>(await fetch(root+'/api/'+path)).json();
const btn=(scope,name)=>scope.getByRole('button',{name,exact:true});
async function page(t,width,path='/'){
  const p=await browser.newPage({viewport:{width,height:width===375?812:width<768?844:900},hasTouch:width<768,isMobile:width<768,locale:'zh-CN'});
  t.after(()=>p.close());p.setDefaultTimeout(8000);
  await p.goto(root+'/#'+path);await p.waitForLoadState('networkidle');
  return p;
}

test('MP-007 继续创作只用当前项目的近期静帧，按横幅实际宽度裁切',async t=>{
  const p=await page(t,375);
  const recent=p.locator('.recent-projects');
  const ids=await api('projects/train/previews');
  const takes=await api('t/takes');
  assert.deepEqual(ids,[5,4,3,2].map(n=>takes.find(r=>r.shot_id==='shot'+n).poster));
  assert.equal(await recent.locator('video').count(),0);
  assert.equal(await recent.locator('img').count(),1);
  assert.equal(await recent.locator('img').first().getAttribute('src'),'/api/files/'+ids[0]);
  for(const [width,count] of [[700,1],[768,2],[1440,3],[1920,4],[320,1]]){
    await p.setViewportSize({width,height:812});
    await p.waitForFunction(n=>document.querySelectorAll('.resume-stills img').length===n,count);
    const hero=await recent.boundingBox(), deck=await p.locator('.home-deck').boundingBox();
    assert.ok(hero.y+hero.height<deck.y && hero.width===deck.width && hero.height<=248);
    assert.ok(await p.locator('.home-masthead + .recent-projects + .home-deck').count());
  }
  for(const [width,height,count] of [[844,390,1],[1024,768,2],[1180,820,3],[375,812,1]]){
    await p.setViewportSize({width,height});
    await p.waitForFunction(n=>document.querySelectorAll('.resume-stills img').length===n,count);
    assert.equal(await recent.locator('button').count(),1);
  }
  await p.route('**/api/files/'+ids[0],r=>r.abort());
  await p.reload();await p.waitForLoadState('networkidle');
  assert.equal(await recent.locator('img').first().getAttribute('src'),'/api/files/'+ids[1]);
});

test('MP-007 同名项目静帧隔离，封面去重，归档与回收不展示',async()=>{
  const {db,insert,update,softDelete}=await import('../server/db.ts');
  db.exec('SAVEPOINT home');
  try{
    const original=await api('projects/train/previews');
    const project=insert('projects',{title:'晚班列车'});
    const board=insert('canvases',{project_id:project.id});
    const node=insert('canvas_nodes',{canvas_id:board.id,type:'image',data:{file:original[1]}});
    const clip=insert('files',{mime:'video/mp4'});
    insert('canvas_nodes',{canvas_id:board.id,type:'video',data:{file:clip.id}});
    insert('takes',{node_id:node.id,file:clip.id,poster:original[0],status:'done'});
    insert('takes',{node_id:node.id,poster:original[3],status:'failed'});
    insert('bible_entries',{owner_type:'project',owner_id:project.id,images:[original[1],original[2]]});
    const read=()=>api('projects/'+project.id+'/previews');
    assert.deepEqual(await read(),original.slice(0,3));
    softDelete('canvas_nodes',node.id);
    assert.deepEqual(await read(),original.slice(1,3));
    update('projects',project.id,{stage:'归档'});
    assert.deepEqual(await read(),[]);
    assert.deepEqual(await api('projects/train/previews'),original);
  }finally{db.exec('ROLLBACK TO home; RELEASE home');}
});

test('MP-007 首页采用设备当地日期和真实接续时间',async t=>{
  const now=Date.parse('2026-03-10T00:30:00Z');
  for(const [locale,timezoneId,day,labels] of [
    ['zh-CN','Asia/Shanghai','3月10日星期二',['刚刚','5 分钟前','3 小时前','1 天前','3月3日']],
    ['en-US','America/Los_Angeles','Monday, March 9',['just now','5 min ago','3 hr ago','1 day ago','March 2']]
  ]){
    const p=await browser.newPage({locale,timezoneId});
    t.after(()=>p.close());
    await p.clock.setFixedTime(new Date(now));
    const project=await api('t/projects/train');
    for(const [i,minutes] of [0,5,180,1440,10080].entries()){
      await p.route('**/api/t/projects',r=>r.fulfill({json:[{...project,last_opened_at:now-minutes*60000}]}),{times:1});
      if(i)await p.reload();else await p.goto(root+'/#/');
      const text=await p.locator('.resume-copy').innerText();
      assert.equal(await p.locator('.home-masthead-meta .muted').innerText(),day);
      assert.ok(text.includes(labels[i]),text);
    }
  }
});

test('参考样本与 docs/reference-data.json 一致',async()=>{
  const live=await api('export.json?files=1'),saved=JSON.parse(readFileSync('../docs/reference-data.json','utf8'));
  for(const [table,rows] of Object.entries(saved.tables))assert.equal(live.tables[table].length,rows.length,table);
  const text=d=>JSON.stringify([d.tables.projects.map(x=>[x.title,x.overview]),d.tables.shots.map(x=>[x.visual,x.duration,x.sound]),
    d.tables.ideas.map(x=>x.text),d.tables.canvas_nodes.map(x=>[x.title,x.type,x.data])]);
  assert.equal(text(live),text(saved));
  assert.equal(saved.files.length,6);
  for(const d of [live,saved]){
    const {projects,assets,takes}=d.tables;
    const shot=id=>takes.find(t=>t.file===id).shot_id;
    assert.equal(shot(projects[0].cover),'shot0');
    assert.equal(new Set(assets.map(a=>a.kind)).size,6);
    for(const f of d.files){
      const frame=takes.find(t=>t.file===f.id).spec.frame;
      assert.deepEqual(Buffer.from(f.base64,'base64'),readFileSync('tests/media/'+frame+'.jpg'));
    }
  }
  const catalog=d=>d.tables.assets.map(({title,kind,body,tags,files})=>
    [title,kind,body,tags,files.map(id=>d.tables.takes.find(t=>t.file===id).shot_id)]).sort();
  assert.deepEqual(catalog(live),catalog(saved));
});

for(const width of [1440,375]){
  test('W8 素材详情与项目封面 '+width,async t=>{
    const p=await page(t,width,'/library');
    const capture=async name=>{
      await p.evaluate(()=>Promise.all(Array.from(document.images,img=>img.decode())));
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name);
      if(process.env.REFERENCE)await p.screenshot({path:'../screenshots/'+(width===375?'mobile':'desktop')+'/'+name+'.png',animations:'disabled'});
    };
    const assets=await api('t/assets');
    const original=(await api('t/projects/train')).cover;
    const takes=await api('t/takes');
    assert.equal(assets.length,7);
    await p.locator('.list-open img').nth(1).waitFor();
    await capture('library');
    for(const [tab,title,name] of [['角色','小雨','detail'],['场景','郊区站台','scene'],['道具','旧车票','prop'],['参考','雨夜光色','reference']]){
      await p.getByLabel('用途',{exact:true}).selectOption({label:tab});
      await btn(p,title).click();
      const pane=p.locator('.detail-pane.open');
      const files=assets.find(a=>a.title===title).files;
      await pane.locator('img').nth(files.length-1).waitFor();
      for(const [i,id] of files.entries())assert.ok((await pane.locator('img').nth(i).getAttribute('src')).includes(id));
      await capture('library-'+name);
      await btn(pane,width===375?'返回':'关闭').click();
    }
    await p.getByPlaceholder('搜索素材').fill('运动');
    await btn(p,'雨夜光色').waitFor();
    await p.goto(root+'/#/projects');
    const project=btn(p,'晚班列车');
    await project.locator('img').waitFor();
    await capture('projects');
    await btn(p,'封面').click();
    await project.locator('.cover img').waitFor();
    await capture('projects-grid');
    await project.click();
    await btn(p.locator('.project-home'),'分镜').click();
    await p.locator('.v-shot').first().waitFor();
    await p.goto(root+'/#/projects/train/overview');
    const change=btn(p,'更换');
    const showCover=()=>p.locator('.project-sections').evaluate(el=>{
      const nav=document.querySelector('.project-nav');
      el.closest('.main').scrollBy({top:el.getBoundingClientRect().top-nav.offsetHeight-8,behavior:'instant'});
    });
    await change.waitFor();
    await showCover();
    await capture('overview');
    const [cancel]=await Promise.all([p.waitForEvent('filechooser'),change.click()]);
    await cancel.setFiles([]);
    assert.equal((await api('t/projects/train')).cover,original);
    await btn(p,'移除').click();
    await btn(p,'更多资料').click();
    const upload=btn(p,'上传');
    await upload.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
    assert.equal((await api('t/projects/train')).cover,null);
    await capture('cover-upload');
    for(const [button,file] of [[upload,'0.jpg'],[change,'4.jpg']]){
      const [chooser]=await Promise.all([p.waitForEvent('filechooser'),button.click()]);
      const saved=p.waitForResponse(r=>r.url().endsWith('/api/t/projects/train')&&r.request().method()==='PATCH'&&r.ok());
      await chooser.setFiles('tests/media/'+file);
      await saved;
      await p.reload();
      await change.waitFor();
      const current=(await api('t/projects/train')).cover;
      assert.notEqual(current,original);
      const image=p.locator('img[src*="'+current+'"]').first();
      await image.waitFor();
      assert.deepEqual(Buffer.from(await (await fetch(await image.evaluate(i=>i.src))).arrayBuffer()),readFileSync('tests/media/'+file));
    }
    await showCover();
    await capture('cover-replaced');
    await p.goto(root+'/#/projects');
    const replaced=(await api('t/projects/train')).cover;
    await project.locator('.cover img[src*="'+replaced+'"]').waitFor();
    await btn(p,'列表').click();
    await project.locator('img[src*="'+replaced+'"]').waitFor();
    await project.click();
    await btn(p.locator('.project-home'),'分镜').click();
    await p.locator('.v-shot').first().waitFor();
    assert.deepEqual(await api('t/assets'),assets);
    assert.deepEqual(await api('t/takes'),takes);
    const {update}=await import('../server/db.ts');
    update('projects','train',{cover:original});
  });
}

for(const [engine,width,locale] of [[chromium,1440,'zh-CN'],[chromium,375,'zh-CN'],[webkit,320,'zh-CN'],[webkit,390,'en-US'],[chromium,320,'en-US']]){
  test('F9 项目控件排版 '+engine.name()+' '+width+' '+locale,async t=>{
    const host=engine===chromium?browser:await engine.launch();
    if(host!==browser)t.after(()=>host.close());
    const p=await host.newPage({viewport:{width,height:900},isMobile:width<768,hasTouch:width<768,locale});
    t.after(()=>p.close());p.setDefaultTimeout(5000);
    await p.goto(root+'/#/library');
    await p.locator('.asset-tabs button').last().waitFor();
    assert.ok(await p.locator('.asset-tabs').evaluate(el=>el.scrollWidth<=el.clientWidth &&
      [...el.children].every(b=>b.offsetHeight>=44 && b.scrollWidth<=b.clientWidth)));
    await p.locator('.list-open').first().click();
    const addFile=p.locator('.detail-pane.open .btn.line.asset-add-file');
    await addFile.waitFor();
    for(const skin of ['paper','darkroom']){
      await p.evaluate(s=>document.documentElement.dataset.musepot=s,skin);
      assert.ok(await addFile.evaluate(el=>{
        const s=getComputedStyle(el),mut=el.closest('.between')?.querySelector('.mut');
        return parseFloat(s.borderTopWidth)>=1 && parseFloat(s.fontWeight)>=500 && (!mut || s.color!==getComputedStyle(mut).color);
      }),'asset-add-file '+skin);
    }
    for(const [route,scope] of [['/projects','.project-filters'],['/projects/train/overview','.project-meta']]){
      await p.goto(root+'/#'+route);
      const selects=p.locator(scope+' select');
      await selects.nth(1).waitFor();
      const actions=p.locator(scope==='.project-meta'?'.project-cover button':'.page-actions .primary');
      await actions.last().waitFor();
      await actions.last().evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
      for(const action of await actions.all()){
        assert.ok(await action.evaluate(el=>{
          const r=el.getBoundingClientRect();
          return r.left>=0 && r.right<=innerWidth && [r.left+4,r.right-4].every(x=>el.contains(document.elementFromPoint(x,r.top+r.height/2)));
        }),await action.innerText());
      }
      for(const skin of ['paper','darkroom']){
        await p.evaluate(s=>document.documentElement.dataset.musepot=s,skin);
        for(const select of await selects.all()){
          await select.focus();
          const issues=await select.evaluate(el=>{
            const ctx=document.createElement('canvas').getContext('2d');
            const bad=[];
            for(const opt of el.options){
              el.selectedIndex=opt.index;
              const s=getComputedStyle(el);
              ctx.font=s.fontWeight+' '+s.fontSize+' '+s.fontFamily;
              const room=el.clientWidth-parseFloat(s.paddingLeft)-parseFloat(s.paddingRight);
              if(ctx.measureText(opt.text).width>room+1||parseFloat(s.paddingLeft)<8||parseFloat(s.paddingRight)<22||
                s.backgroundImage==='none'||el.getBoundingClientRect().right>innerWidth||
                (CSS.supports('appearance','base-select')&&s.appearance!=='base-select'))bad.push([opt.text,room,s.backgroundImage,s.appearance]);
            }
            return bad;
          });
          assert.deepEqual(issues,[],scope+' '+skin);
        }
        const controls=p.locator(scope+' select,'+(scope==='.project-meta'?'.project-sections':scope)+' button');
        const heights=await controls.evaluateAll(els=>els.map(el=>el.offsetHeight));
        assert.deepEqual([...new Set(heights)],[width<768?44:36]);
      }
    }
  });
}

test('F14 首张画布写入失败时回滚项目',async()=>{
  const {db}=await import('../server/db.ts');
  const before=await api('t/projects');
  db.exec("CREATE TEMP TRIGGER fail_first_board BEFORE INSERT ON canvases BEGIN SELECT RAISE(ABORT,'board unavailable'); END");
  try{
    const response=await fetch(root+'/api/projects/quick-create',{method:'POST',body:JSON.stringify({})});
    assert.ok(!response.ok);
    assert.deepEqual(await api('t/projects'),before);
  }finally{db.exec('DROP TRIGGER fail_first_board');}
});

test('F14 素材库按内容与用途筛选，灵感入口保留',async t=>{
  const p=await page(t,375,'/library');
  const tabs=p.locator('.asset-tabs');
  await btn(tabs,'图片').click();
  await btn(p,'旧车票').waitFor();
  await p.getByLabel('用途',{exact:true}).selectOption('reference');
  await btn(p,'雨夜光色').waitFor();
  assert.equal(await p.locator('.list-open').count(),1);
  await btn(tabs,'声音').click();
  await btn(p,'列车进站').waitFor();
  await btn(tabs,'灵感').click();
  await p.getByPlaceholder('搜索灵感、标签').waitFor();
  await btn(tabs,'全部').click();
  await p.getByText('一张没有日期的车票，能让人回到错过末班车的那一晚。',{exact:true}).click();
  await p.locator('.detail-pane.open').waitFor();
  assert.equal((await api('t/assets')).length,7);
});

for(const width of [1440,375,320]){
  const capture=async (p,name)=>{
    if(process.env.REFERENCE && width!==320)await p.screenshot({path:'../screenshots/'+(width===375?'mobile':'desktop')+'/'+name+'.png',animations:'disabled'});
  };
  test('F14 快速创作与项目归属 '+width,async t=>{
    const p=await page(t,width);
    const count=()=>Promise.all(['projects','canvases','canvas_nodes','takes'].map(async k=>(await api('t/'+k)).length));
    const before=await count(),sheet=p.locator('dialog'),title=sheet.getByLabel('项目名');
    const name=width===1440?'雾中灯塔':width===375?'夜航':'北岸';
    const number=Number((await import('../server/db.ts')).db.prepare('SELECT value FROM quick_project_counter').get()?.value??0)+1;
    if(width===1440)await btn(p,'快速创作').click();
    else await btn(p,'快速创作').evaluate(el=>{el.click();el.click();});
    await p.locator('.canvas-wrap').waitFor();
    const id=p.url().split('/canvas/')[1].split('?')[0];
    const c=await api('t/canvases/'+id);
    assert.ok(c.project_id);
    const initial='项目'+number;
    assert.equal((await api('t/projects/'+c.project_id)).title,initial);
    assert.equal(c.title,'画布1');
    assert.equal(await sheet.count(),0);
    await p.getByLabel('画布名',{exact:true}).waitFor();
    await capture(p,'quick-create');
    await p.reload();
    await btn(p,'返回项目').click();
    const hub=p.locator('.project-home');
    await btn(p,'项目菜单').click();
    await btn(sheet,'重命名').click();
    assert.equal(await title.inputValue(),initial);
    await title.fill('  ');
    assert.ok(await btn(sheet,'保存').isDisabled());
    await btn(sheet,'取消').click();
    assert.equal((await api('t/projects/'+c.project_id)).title,initial);
    await btn(p,'返回项目列表').click();
    if(width===375)await btn(p,'封面').click();
    await btn(p,'管理 '+initial).click();
    await btn(p,'重命名').click();
    await title.fill('  '+name+'  ');
    await btn(sheet,'保存').click();
    await btn(p,name).waitFor();
    await p.reload();
    await btn(p,name).click();
    assert.equal((await api('t/projects/'+c.project_id)).title,name);
    assert.equal((await api('t/canvases/'+id)).title,c.title);
    await btn(hub,'画布').click();
    await p.locator('.canvas-wrap').waitFor();
    assert.ok(p.url().includes('/canvas/'+id));
    await btn(p,'返回项目').click();
    await hub.waitFor();
    await btn(hub,'画布列表').click();
    await p.locator('.project-boards .list-open').waitFor();
    assert.equal(await p.locator('.project-boards .list-open').count(),1);
    await btn(p,'返回项目列表').click();
    await btn(p,name).click();
    await btn(hub,'分镜').click();
    await p.getByRole('tab',{name:'画布',exact:true}).click();
    await btn(p,'新画布').click();
    assert.equal(await sheet.locator('select').count(),0);
    await sheet.locator('input').fill('构图');
    await btn(sheet,'创建').click();
    await p.locator('.canvas-wrap').waitFor();
    assert.equal((await api('t/canvases?project_id='+c.project_id)).length,2);
    await p.getByLabel('画布名',{exact:true}).waitFor();
    await btn(p,'返回项目').click();
    await p.goto(root+'/#/');
    const hero=p.locator('.resume-banner');
    await hero.getByText(name,{exact:true}).waitFor();
    assert.deepEqual(await api('projects/'+c.project_id+'/previews'),[]);
    assert.equal(await hero.locator('img').count(),0);
    assert.equal(await p.locator('.recent-projects button').count(),1);
    await hero.click();
    await p.locator('.canvas-wrap').waitFor();
    assert.equal((await api('t/canvases/'+p.url().split('/canvas/')[1].split('?')[0])).project_id,c.project_id);
    assert.deepEqual(await count(),[before[0]+1,before[1]+2,before[2],before[3]]);
  });
  test('F15 镜头基础与高级 '+width,async t=>{
    const p=await page(t,width,'/projects/train/script?mode=shots&scene=platform');
    const card=p.locator('[data-row=shot1]');
    await card.locator('.v-info').click();
    const advanced=card.locator('.shot-advanced');
    await card.getByLabel('台词').waitFor();
    assert.equal(await advanced.getAttribute('open'),null);
    await card.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
    if(width<768){
      const fab=await p.locator('.muse-fab').boundingBox(),bar=await p.locator('.bottom-nav').boundingBox();
      assert.ok(fab.y>=bar.y && fab.y+fab.height<=bar.y+bar.height);
    }
    await capture(p,'shot-basic');
    const move=card.getByLabel('运镜');
    assert.ok(!await move.isVisible());
    await advanced.locator('summary').click();
    const camera=await card.locator('.shot-camera').evaluate(el=>[...el.querySelectorAll('input,select')].map(e=>e.getBoundingClientRect()));
    assert.equal(camera[0].height,camera[1].height);
    assert.ok(camera[0].right<camera[1].left && camera[1].right<=width);
    assert.ok(await card.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await advanced.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));
    await capture(p,'shot-advanced');
    const old=await move.inputValue(),changed=old==='缓慢推近'?'轻轻后移':'缓慢推近';
    const saved=v=>p.waitForFunction(async v=>(await (await fetch('/api/t/shots/shot1')).json()).camera_move===v,v);
    await move.fill(changed);
    await advanced.locator('summary').click();
    await saved(changed);
    await p.reload();
    await card.locator('.v-info').waitFor();
    if(!await advanced.count())await card.locator('.v-info').click();
    assert.equal(await move.inputValue(),changed);
    await advanced.locator('summary').click();
    await move.fill(old);
    await saved(old);
  });
}

for(const width of [1440,390]){
  test('W1 接续写作 '+width,async t=>{
    const before=await api('t/projects/train');
    const p=await page(t,width,'/projects/train');
    await p.locator('.project-home').waitFor();
    const opened=await api('t/projects/train');
    assert.deepEqual(opened.resume,before.resume);
    assert.equal(opened.updated_at,before.updated_at);
    assert.ok(opened.last_opened_at>=before.last_opened_at);
    await p.goto(root+'/#/');
    await p.locator('.resume-banner').filter({hasText:'晚班列车'}).click();
    await p.waitForURL(/projects\/train\//);
    await p.goto(root+'/#/projects/train/script?mode=shots&scene=platform');
    await p.locator('.v-shot').first().waitFor();
    assert.equal(await p.locator('.v-shot').count(),6);
    await p.getByText('6 镜 · 17 秒',{exact:true}).waitFor();
    await p.getByRole('tab',{name:'写作',exact:true}).click();
    await p.getByRole('tab',{name:'故事',exact:true}).click();
    await p.waitForURL(/projects\/train\/story/);
    await p.getByText('雨停了。',{exact:false}).first().waitFor();
    await p.goto(root+'/#/');
    await p.locator('.recent-projects button').filter({hasText:'晚班列车'}).first().click();
    await p.waitForURL(/projects\/train\/story/);
  });

  test('W2 速记灵感进项目 '+width,async t=>{
    const text='末班车的广播晚了一秒才响 '+width;
    const ideas=(await api('t/ideas')).length;
    const p=await page(t,width);
    await p.getByLabel('记下灵感').fill(text);
    await btn(p.locator('.home-capture'),'保存').click();
    await btn(p,'撤销').waitFor();
    assert.equal((await api('t/ideas')).length,ideas+1);
    await p.goto(root+'/#/ideas');
    await p.getByText((ideas+1)+' 条',{exact:true}).waitFor();
    await p.getByText(text,{exact:true}).first().click();
    await btn(p,'加入').click();
    await p.locator('dialog').getByText('晚班列车').click();
    await p.getByText('已关联',{exact:true}).first().waitFor();
    await p.goto(root+'/#/projects/train/board');
    await p.getByText(text,{exact:true}).waitFor();
  });

  test('W3 画布里生成视频 '+width,async t=>{
    const versions=(await api('t/takes?node_id='+b.id)).length;
    const layout=async()=>JSON.stringify([(await api('t/canvas_nodes?canvas_id='+canvas.id)).map(n=>[n.id,n.x,n.y]),
      (await api('t/canvas_edges?canvas_id='+canvas.id)).map(e=>[e.from_id,e.to_id])]);
    const before=await layout();
    const p=await page(t,width,'/canvas/'+canvas.id+'?focus='+b.id);
    await btn(p,'参数').click();
    await p.locator('.run-generation').click();
    const dialog=p.locator('.v-dialog');
    await btn(dialog,'确认生成').click();
    await p.locator('[data-node="'+b.id+'"] .generation-video').waitFor({timeout:20000});
    assert.equal((await api('t/takes?node_id='+b.id)).length,versions+1);
    assert.equal(await layout(),before);
    await btn(p.locator('[data-node="'+b.id+'"]'),'查看结果').click();
    await dialog.locator('video').waitFor();
  });

  test('W4 分镜生成并定位分镜组 '+width,async t=>{
    const versions=(await api('t/takes?shot_id=shot1')).length;
    const p=await page(t,width,'/projects/train/script?mode=shots&scene=platform');
    const card=p.locator('[data-row=shot1]'),dialog=p.locator('dialog.v-dialog');
    await btn(card,'生成视频').click();
    await btn(dialog,'确认生成').click();
    await dialog.waitFor({state:'hidden'});
    await btn(card,'定位分镜组').waitFor();
    await btn(card,'生成视频').waitFor({timeout:20000});
    assert.equal((await api('t/takes?shot_id=shot1')).length,versions+1);
    await btn(card,'定位分镜组').click();
    await btn(p.locator('.node.sel'),'播放视频').first().waitFor();
    await btn(p,'返回分镜').click();
    await card.waitFor();
  });

  test('W5 智能长视频确认 '+width,async t=>{
    const takes=(await api('t/takes')).length;
    const p=await page(t,width,'/projects/train/script?mode=shots&scene=platform');
    const card=p.locator('[data-row=shot2]'),dialog=p.locator('dialog.v-dialog');
    const toggle=p.getByRole('switch',{name:'智能长视频'});
    await btn(card,'镜 03').click();
    await btn(card,'镜 03 本次目标时长').click();
    await dialog.getByLabel('本次目标时长').fill('25');
    assert.equal(await toggle.getAttribute('aria-checked'),'true');
    await btn(dialog,'完成').click();
    await btn(card,'生成视频').click();
    assert.ok(await btn(dialog,'确认生成').isDisabled());
    assert.equal(await dialog.locator('input[type=radio]:checked').count(),0);
    await dialog.getByRole('radio',{name:'一镜到底'}).check();
    assert.ok(await btn(dialog,'确认生成').isEnabled());
    await btn(dialog,'关闭').click();
    await dialog.waitFor({state:'hidden'});
    assert.equal((await api('t/takes')).length,takes);
  });
}

test('F14 并发自动编号跳过占用，改名后不复用编号',async()=>{
  const {db,insert,get,update}=await import('../server/db.ts');
  const next=Number(db.prepare('SELECT value FROM quick_project_counter').get()?.value??0)+1;
  insert('projects',{title:'项目'+next,stage:'归档'});
  const create=async()=>await (await fetch(root+'/api/projects/quick-create',{method:'POST',body:'{}'})).json();
  const boards=await Promise.all([create(),create()]);
  assert.deepEqual(new Set(boards.map(c=>get('projects',c.project_id).title)),new Set(['项目'+(next+1),'项目'+(next+2)]));
  for (const c of boards)update('projects',c.project_id,{title:'手动命名'+c.id});
  assert.equal(get('projects',(await create()).project_id).title,'项目'+(next+3));
});
