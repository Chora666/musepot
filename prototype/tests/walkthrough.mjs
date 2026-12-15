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
      await p.locator('.asset-tabs button').filter({hasText:tab}).click();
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
                s.backgroundImage==='none'||el.getBoundingClientRect().right>innerWidth)bad.push([opt.text,room,s.backgroundImage]);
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

for(const width of [1440,390]){
  test('W1 接续写作 '+width,async t=>{
    const p=await page(t,width);
    await btn(p.locator('.recent-projects'),'晚班列车').or(p.locator('.recent-projects button').filter({hasText:'晚班列车'})).first().click();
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
