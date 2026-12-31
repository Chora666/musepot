import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { chromium } from 'playwright';

const dir = mkdtempSync(join(tmpdir(), 'musepot-templates-'));
process.env.DATA_DIR = dir;
process.env.API_PORT = '0';
const {fixture}=await import('./fixture.mjs');
const { server } = await import('../server/index.ts');
if (!server.listening) await once(server, 'listening');
const root = 'http://127.0.0.1:' + server.address().port;
const browser = await chromium.launch();
after(async () => {
  await browser.close();
  server.close();
  rmSync(dir, { recursive: true, force: true });
});

const btn = (p,name) => p.getByRole('button',{name,exact:true});
const rows = async path => (await fetch(root + '/api/t/' + path)).json();
const shots = () => rows('shots?project_id=train');
async function checkButton(button) {
  await button.waitFor();
  assert.ok(await button.evaluate(el => {
    const style = getComputedStyle(el);
    const icon = el.querySelector('svg')?.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    return parseFloat(style.borderLeftWidth) >= 1 && parseFloat(style.paddingLeft) >= 8 &&
      icon?.width > 0 && icon.left > box.left && icon.right < box.right &&
      el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1;
  }), 'FD16 · visible border, inset icon and content inside button');
}
for (const [width,locale] of [[1280,'zh-CN'],[390,'en-US'],[1440,'en-US'],[320,'zh-CN']]) {
  test('MP-083 / CT6 · script, shots and Agent ' + locale, async t => {
    const p = await browser.newPage({locale, viewport:{width,height:844},isMobile:width<768,hasTouch:width<768});
    t.after(() => p.close());
    p.setDefaultTimeout(5000);
    const en = locale === 'en-US';
    const sent = [];
    p.on('request', req => {
      if (req.url() === root + '/api/ai') sent.push(req.postDataJSON());
    });
    const target = en ? 'Creative templates' : '创作模板';
    const brief = p.getByLabel(en ? 'Creative brief' : '创作要求',{exact:true});
    const story = en ? 'A lost bell rings again.' : '丢失的风铃又响了。';
    const asset=await (await fetch(root+'/api/t/assets',{method:'POST',body:JSON.stringify({
      title:'Wind '+width,kind:'character',body:'Brass',tags:[],files:[]
    })})).json();
    const before = await shots();
    await p.goto(root + '/#/projects/train/script');
    await btn(p.locator('.script-add'),target).click();
    const cards = p.locator('.ct-grid button');
    await cards.first().waitFor();
    assert.equal(await cards.count(),12);
    const picker = p.locator('.ct-library .film-picker > button');
    await checkButton(picker);
    if(width>=768) {
      const bounds = await picker.boundingBox();
      await picker.hover();
      assert.deepEqual(await picker.boundingBox(),bounds);
    }
    if(en) assert.doesNotMatch(await p.locator('.ct-library').innerText(),/\p{Script=Han}/u);
    assert.ok(await p.locator('.sheet').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    if(process.env.CT_CAPTURE) await p.screenshot({path:'../dist/ct-'+width+'.png',animations:'disabled'});
    await cards.nth(5).click();
    await checkButton(picker);
    await checkButton(btn(p,en?'Load script':'载入剧本'));
    assert.ok(await p.locator('.sheet').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    await p.locator('.ct-section summary').first().click();
    assert.match(await p.locator('.ct-section li').first().innerText(),en?/connected space/:/同一空间/);
    await brief.fill(story);
    await btn(p,en?'To script':'转剧本').click();
    await p.locator('.cand').waitFor();
    await checkButton(p.locator('.sheet').last().locator('.film-picker > button'));
    assert.equal(sent[0].text,story);
    assert.equal(JSON.parse(sent[0].context).id,'CT-006');
    assert.doesNotMatch(sent[0].context,/bakery|面包|Copyright/);
    await p.locator('.cand .ai-rows .primary').click();
    await p.locator('.ct-library').waitFor({state:'hidden'});
    assert.ok((await rows('script_elements?project_id=train')).some(r=>r.text===story));
    await p.goto(root + '/#/projects/train/script?mode=shots&scene=platform');
    await btn(p.locator('.v-tools'),target).click();
    await cards.nth(5).click();
    await btn(p,en?'Load script':'载入剧本').click();
    await p.waitForFunction(s=>document.querySelector('.ct-library textarea')?.value.includes(s), story);
    await btn(p.locator('.ct-library'),en?'Break into shots':'拆分镜').click();
    await p.locator('.cand').waitFor();
    assert.equal(JSON.parse(sent[1].context).stage,'shots');
    assert.equal((await shots()).length,before.length);
    await p.locator('.cand .ai-rows .primary').click();
    await p.locator('.ct-library').waitFor({state:'hidden'});
    const added = (await shots()).filter(x=>!before.some(y=>y.id===x.id));
    assert.equal(added.length,1);
    assert.equal(added[0].outline_id,'platform');
    assert.ok(added[0].visual.includes(story));
    await p.locator(width<768?'.muse-fab':'.muse-entry').click();
    await p.locator('.muse-ta').fill(story);
    await btn(p.locator('.muse-tools'),en?'Add reference':'添加参考').click();
    await p.locator('.menu').getByText(asset.title,{exact:true}).click();
    await btn(p.locator('.muse-tools'),target).click();
    const agentText=p.locator('.muse-ta');
    for(const template of ['trailer','narrative']){
      await p.locator('[data-edit="'+template+'"]').click();
      assert.equal(await agentText.inputValue(),[en?'Create an edit draft from the chosen takes':'用已采用的素材创建剪辑草稿',
        template==='trailer'?(en?'Trailer edit':'预告片剪辑'):(en?'Narrative edit':'叙事剪辑'),story].join('\n'));
      if(template==='narrative')await agentText.fill(story);
      await btn(p.locator('.muse-tools'),target).click();
    }
    await cards.nth(2).click();
    assert.equal(await brief.inputValue(),story);
    await p.locator('.ct-library .writing-chip').waitFor();
    await btn(p.locator('.ct-library'),en?'Break into shots':'拆分镜').click();
    await p.locator('.cand').waitFor();
    assert.equal(JSON.parse(sent[2].context).id,'CT-003');
    assert.deepEqual(sent[2].assets,[{id:asset.id,version:asset.updated_at}]);
    assert.doesNotMatch(sent[2].context,/Copyright|github.com|雨伞|umbrella/);
    await p.keyboard.press('Escape');
    await p.locator('.cand').waitFor({state:'hidden'});
    await p.keyboard.press('Escape');
    assert.equal((await shots()).length,before.length+1);
    assert.equal(await p.locator('.muse-ta').inputValue(),story);
  });
}

test('MP-083 / CT8 · offline example, partial adoption and unavailable host', async t=>{
  const p=await browser.newPage({locale:'zh-CN',viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  t.after(()=>p.close());
  p.setDefaultTimeout(5000);
  const before=await shots();
  const boards=await rows('canvases?project_id=train');
  const takes=await rows('takes');
  let requests=0;
  await p.route('**/api/ai',route=>{
    ++requests;
    return route.fulfill({ status:409, json:{error:'写作服务未连接，请检查 Muse 工作台连接'} });
  });
  await p.goto(root+'/#/projects/train/script?mode=shots&scene=platform');
  await btn(p.locator('.v-tools'),'创作模板').click();
  await p.locator('.ct-grid button').nth(4).click();
  const text=p.getByLabel('创作要求');
  await text.fill('日出前的最后一场电影');
  await btn(p.locator('.ct-library'),'拆分镜').click();
  await p.getByText('写作服务未连接，请检查 Muse 工作台连接').waitFor();
  await p.keyboard.press('Escape');
  assert.equal(await text.inputValue(),'日出前的最后一场电影');
  await p.locator('.ct-section > summary').last().click();
  const panel=p.locator('.ct-section .ai-rows').last();
  await panel.getByRole('checkbox').first().uncheck();
  await panel.getByRole('checkbox').last().uncheck();
  await panel.locator('summary').nth(1).click();
  await panel.locator('textarea').nth(0).waitFor({state:'attached'});
  await panel.locator('details[open] textarea').first().fill('手指轻轻按下开关。');
  await panel.locator('.primary').click();
  await p.locator('.ct-library').waitFor({state:'hidden'});
  const added=(await shots()).filter(x=>!before.some(y=>y.id===x.id));
  assert.equal(added.length,1);
  assert.equal(added[0].visual,'手指轻轻按下开关。');
  assert.equal(added[0].duration,2);
  assert.equal(added[0].outline_id,'platform');
  assert.equal(requests,1);
  assert.equal((await rows('canvases?project_id=train')).length,boards.length);
  assert.equal((await rows('takes')).length,takes.length);
});

test('MP-083 / CT7 · local file import, duplicate, preview, export and removal', async t=>{
  const p=await browser.newPage({locale:'zh-CN'});
  t.after(()=>p.close());
  p.setDefaultTimeout(5000);
  await p.goto(root+'/#/projects/train/script');
  const open=()=>btn(p.locator('.script-add'),'创作模板').click();
  await open();
  const file='../tests/fixtures/creation-template.json';
  const example=JSON.parse(readFileSync(file,'utf8'));
  const input=p.locator('.ct-file input');
  await input.setInputFiles('templates/index.json');
  await p.getByRole('alert').waitFor();
  await input.setInputFiles(file);
  await p.locator('.ct-section > summary').last().click();
  const before=await shots();
  assert.equal(await p.locator('.ct-section .ai-rows').count(),2);
  const downloaded=p.waitForEvent('download');
  await p.getByText('导出模板',{exact:true}).click();
  assert.deepEqual(JSON.parse(readFileSync(await (await downloaded).path(),'utf8')),example);
  await p.reload();
  await open();
  await input.setInputFiles(file);
  await p.getByText('模板编号已存在').waitFor();
  await p.locator('.ct-grid button').last().click();
  await btn(p,'移除模板').click();
  await btn(p.getByRole('dialog',{name:'移除模板'}),'移除模板').click();
  await input.waitFor({state:'attached'});
  assert.equal(await p.locator('.ct-grid button').count(),12);
  assert.equal((await shots()).length,before.length);
});

test('MP-035 / CT9 · explicit references reach writing only, invalid references stop dispatch',async t=>{
  const [file]=await rows('files');
  const asset=await (await fetch(root+'/api/t/assets',{method:'POST',body:JSON.stringify({
    title:'角色造型',kind:'character',body:'银色袖扣',tags:[],files:[file.id]
  })})).json();
  const ref={id:asset.id,version:asset.updated_at,image:file.id};
  const calls=[],write=fixture.write;
  fixture.write=async(...args)=>{calls.push(args);return write(...args)};
  t.after(()=>{fixture.write=write;fixture.writeImages=true;});
  const p=await browser.newPage({locale:'zh-CN'});
  t.after(()=>p.close());
  p.setDefaultTimeout(5000);
  await p.goto(root+'/#/projects/train/script');
  await btn(p.locator('.script-add'),'创作模板').click();
  await p.locator('.ct-grid button').first().click();
  await p.getByLabel('创作要求',{exact:true}).fill('暮色里传来钟声。');
  await btn(p.locator('.ct-library'),'添加参考').click();
  await p.locator('.writing-options button').filter({hasText:asset.title}).click();
  await btn(p,'完成').click();
  await btn(p.locator('.ct-library'),'拆分镜').click();
  await p.locator('.cand').waitFor();
  const [action,text,context,,,images]=calls[0];
  assert.equal(action,'shots');
  assert.equal(text,'暮色里传来钟声。');
  const [guide,background]=context.split('\n\n').map(x=>JSON.parse(x));
  assert.equal(guide.id,'CT-001');
  assert.deepEqual(background.referenceData,[{title:asset.title,text:asset.body,image:1}]);
  assert.equal(images[0].source.media_type,file.mime);
  assert.deepEqual(Buffer.from(images[0].source.data,'base64'),Buffer.from(await (await fetch(root+'/api/files/'+file.id)).arrayBuffer()));
  const {shotPrompt,modelPrompt}=await import('../shared/studio.ts');
  for(const shot of (await write(...calls[0])).candidates[0].shots){
    const prompt=modelPrompt(shotPrompt(shot),'9:16');
    assert.match(prompt,/9:16\n.*暮色里传来钟声/);
    for(const rule of [...guide.goals,guide.instruction,asset.body]) assert.ok(!prompt.includes(rule));
  }
  await p.locator('.sheet:has(.cand) .writing-chip').click();
  await Promise.all([p.waitForResponse(r=>r.url()===root+'/api/ai'),btn(p,'重新生成').click()]);
  assert.equal(calls[1][2],JSON.stringify(guide));
  assert.deepEqual(calls[1][5],[]);
  const request=assets=>fetch(root+'/api/ai',{method:'POST',body:JSON.stringify({action:'write',text,assets})});
  for(const invalid of [{...ref,version:0},{...ref,image:'unrelated'},{...ref,id:'gone'}])
    assert.equal((await request([invalid])).status,409);
  fixture.writeImages=false;
  assert.equal((await request([ref])).status,409);
  assert.equal(calls.length,2);
  assert.equal((await request([{id:ref.id,version:ref.version}])).status,200);
  assert.deepEqual(calls[2][5],[]);
  assert.equal(JSON.parse(calls[2][2]).referenceData[0].text,asset.body);
});

test('MP-035 / CT10 · all writing actions share one assistant and return editable candidates',async t=>{
  const actions=await (await fetch(root+'/api/ai/actions')).json();
  assert.equal(actions.length,16);
  const p=await browser.newPage({locale:'zh-CN',viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  t.after(()=>p.close());
  p.setDefaultTimeout(5000);
  await p.goto(root+'/#/projects/train/script');
  await btn(p.locator('.script-add'),'AI 助手').click();
  assert.equal(await p.locator('.writing-groups [aria-pressed=true]').innerText(),'全部');
  await p.locator('.writing-groups + div button').first().waitFor();
  assert.deepEqual((await p.locator('.writing-groups + div button').allTextContents()).sort(),actions.map(a=>a.label).sort());
  const labels=[];
  for(const group of ['创作','润色','灵感','制作']){
    await btn(p.locator('.writing-groups'),group).click();
    labels.push(...await p.locator('.writing-groups + div button').allTextContents());
  }
  assert.deepEqual(labels.sort(),actions.map(a=>a.label).sort());
  const before=await shots();
  await btn(p,'拆分镜').click();
  await p.locator('.cand .ai-rows .primary').waitFor();
  await p.keyboard.press('Escape');
  assert.equal((await shots()).length,before.length);
  for(const a of actions){
    const res=await fetch(root+'/api/ai',{method:'POST',body:JSON.stringify({action:a.key,text:'The train arrives.',lang:'en'})});
    const candidate=(await res.json()).candidates[0];
    assert.ok(candidate.text);
    assert.doesNotMatch(JSON.stringify(candidate),/\p{Script=Han}/u);
    if(a.key==='shot_prompt')assert.equal(candidate.text.split('\n').length,6);
    if(a.shape)assert.ok(candidate[a.shape]?.length);
  }
});

for(const [width,en] of [[1280,false],[375,true]]){
  test('FD3/5 · direction from script to adopted shots '+width,async t=>{
    const p=await browser.newPage({locale:en?'en-US':'zh-CN',viewport:{width,height:844},isMobile:en,hasTouch:en});
    p.setDefaultTimeout(5000);
    const patch=direction=>fetch(root+'/api/t/projects/train',{method:'PATCH',body:JSON.stringify({direction})});
    const calls=[],write=fixture.write;
    fixture.write=async(...args)=>{calls.push(args);return write(...args)};
    t.after(async()=>{fixture.write=write;await patch(null);await p.close();});
    assert.equal((await patch({style:'not-a-style'})).status,400);
    const title=en?'Creative templates':'创作模板';
    const initial=await rows('script_elements?project_id=train');
    const before=await shots(), nodes=await rows('canvas_nodes');
    const prompt=en?'The bell rings.':'站台铃响。';
    const chip=p.locator('.ct-library .film-picker > button');
    await p.goto(root+'/#/projects/train/script');
    await btn(p.locator('.script-add'),title).click();
    await chip.click();
    const selects=p.locator('.film-fields select');
    await selects.first().selectOption('mystery');
    await selects.last().selectOption('still');
    await p.keyboard.press('Escape');
    assert.equal((await rows('projects/train')).direction,null);
    await chip.click();
    await selects.first().selectOption('mystery');
    await selects.last().selectOption('still');
    const panel=p.locator('.sheet').last();
    assert.ok(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    if(en)assert.doesNotMatch(await panel.innerText(),/\p{Script=Han}/u);
    if(process.env.FD_CAPTURE)await p.screenshot({path:'../dist/film-'+width+'.png',animations:'disabled'});
    await btn(panel,en?'Apply to project':'应用到项目').click();
    await chip.waitFor();
    assert.deepEqual((await rows('projects/train')).direction,{genre:'mystery',style:'still'});
    await p.locator('.ct-grid button').first().click();
    await p.locator('.ct-library textarea').first().fill(prompt);
    await btn(p.locator('.ct-library'),en?'To script':'转剧本').click();
    const apply=p.locator('.cand .ai-rows .primary');
    await apply.waitFor();
    assert.equal(calls[0][1],prompt);
    const guide=()=>JSON.parse(calls.at(-1)[2].split('\n\n').at(-1)).filmDirection;
    assert.ok(guide().story&&guide().staging&&!guide().camera);
    assert.deepEqual(await rows('script_elements?project_id=train'),initial);
    await apply.click();
    await p.locator('.ct-library').waitFor({state:'hidden'});
    const script=await rows('script_elements?project_id=train');
    assert.ok(script.some(r=>r.text===prompt));
    assert.ok(script.some(r=>/座号|seat number/.test(r.text)));
    await p.goto(root+'/#/projects/train/script?mode=shots&scene=platform');
    await p.reload();
    await btn(p.locator('.v-tools'),title).click();
    assert.match(await chip.innerText(),/克制定机|Locked observation/);
    await p.locator('.ct-grid button').first().click();
    await btn(p.locator('.ct-library'),en?'Load script':'载入剧本').click();
    await p.waitForFunction(text=>document.querySelector('.ct-library textarea')?.value.includes(text),prompt);
    await btn(p.locator('.ct-library'),en?'Break into shots':'拆分镜').click();
    await apply.waitFor();
    assert.equal(guide().style,'still');
    assert.ok(!guide().story&&guide().camera&&guide().sound);
    assert.deepEqual(await shots(),before);
    await apply.click();
    await p.locator('.ct-library').waitFor({state:'hidden'});
    const added=(await shots()).filter(row=>!before.some(b=>b.id===row.id));
    assert.equal(added.length,2);
    for(const shot of added){
      assert.equal(shot.outline_id,'platform');
      assert.equal(shot.camera_move,guide().camera);
      assert.equal(shot.sound,guide().sound);
      assert.doesNotMatch(shot.ai_prompt,/filmDirection|mystery|CT-001|staging/);
    }
    assert.deepEqual(await rows('canvas_nodes'),nodes);
  });
}

test('FD6 · project canvas, Agent templates and prompt adoption',async t=>{
  const {seedReference}=await import('./fixture.mjs');
  const {canvas,b}=await seedReference(root);
  const p=await browser.newPage({locale:'zh-CN',viewport:{width:1440,height:900}});
  p.setDefaultTimeout(5000);
  const patch=direction=>fetch(root+'/api/t/projects/train',{method:'PATCH',body:JSON.stringify({direction})});
  await patch({genre:'mystery',style:'two'});
  t.after(async()=>{await patch(null);await p.close();});
  const read=()=>rows('canvas_nodes/'+b.id);
  const before=await read();
  await p.goto(root+'/#/canvas/'+canvas.id);
  await p.locator('[data-node="'+b.id+'"]').click({position:{x:50,y:45}});
  await btn(p.locator('.node-composer'),'AI 润色提示词').click();
  const candidate=p.locator('.cand textarea').first();
  assert.match(await candidate.inputValue(),/同框双人/);
  assert.deepEqual((await read()).data,before.data);
  await p.locator('.film-picker > button').click();
  await p.locator('.film-fields select').last().selectOption('shadow');
  await btn(p,'应用到项目').click();
  await p.locator('.cand').waitFor({state:'hidden'});
  await btn(p,'重新生成').click();
  const result=await candidate.inputValue();
  assert.match(result,/侧逆光/);
  assert.doesNotMatch(result,/同框双人|filmDirection|staging|mystery/);
  await p.locator('.cand .primary').click();
  await p.locator('.cand').waitFor({state:'hidden'});
  await p.locator('.muse-entry').click();
  await btn(p.locator('.muse-tools'),'创作模板').click();
  assert.match(await p.locator('.ct-library .film-picker > button').innerText(),/明暗遮挡/);
  await p.keyboard.press('Escape');
  for(let i=0;i<50&&(await read()).data.prompt!==result;i++)await new Promise(r=>setTimeout(r,80));
  assert.equal((await read()).data.prompt,result);
});

test('FD7 · only adopted content reaches a confirmed canvas video',async t=>{
  const {shotSpec}=await import('../shared/studio.ts');
  const {insert,get,list}=await import('../server/db.ts');
  const project=insert('projects',{title:'试映',direction:{genre:'mystery',style:'shadow'}});
  async function send(path,body){
    const res=await fetch(root+'/api/'+path,{method:'POST',body:JSON.stringify(body)});
    const data=await res.json();
    assert.ok(res.ok,JSON.stringify(data.error));
    return data;
  }
  const input={projectId:project.id,action:'shots',text:'小雨展开车票。',lang:'zh'};
  const draft=(await send('ai',input)).candidates[0].shots;
  const prompt=draft[0].ai_prompt;
  assert.match(prompt,/侧逆光/);
  await send('ai/append',{kind:'shots',project_id:project.id,items:draft});
  const [shot]=list('shots',{project_id:project.id});
  assert.equal(list('canvases',{project_id:project.id}).length,0);
  const produce=fixture.produce;
  let received;
  fixture.produce=(input,progress)=>{received=input.task.spec;return produce(input,progress)};
  t.after(()=>{fixture.produce=produce;});
  const task=await send('takes/render',{id:crypto.randomUUID(),shot:shot.id,spec:shotSpec(shot,[shot],[])});
  const output=get('shots',shot.id).canvas_group.output;
  assert.equal(task.node_id,output);
  assert.equal(get('canvas_nodes',output).data.prompt,prompt);
  for(let n=0;n<100&&get('takes',task.id).status==='running';n++)await new Promise(r=>setTimeout(r,150));
  assert.equal(get('takes',task.id).status,'done');
  assert.equal(received.prompt,prompt);
  assert.doesNotMatch(JSON.stringify(received),/filmDirection|mystery|shadow|staging|CT-00/);
});

test('FD8 · conflicts, project reset and unbound session isolation',async t=>{
  const patch=(direction,base)=>fetch(root+'/api/t/projects/train',{method:'PATCH',
    body:JSON.stringify({direction,__base:{direction:base}})});
  const prefs={genre:'mystery',style:'shadow'};
  assert.equal((await patch(prefs,null)).status,200);
  t.after(()=>patch(null));
  assert.equal((await patch({style:'two'},null)).status,409);
  assert.deepEqual((await rows('projects/train')).direction,prefs);
  assert.equal((await patch({},prefs)).status,200);
  const calls=[],write=fixture.write;
  fixture.write=async(...args)=>{calls.push(args);return write(...args)};
  t.after(()=>{fixture.write=write;});
  const send=async body=>{
    const r=await fetch(root+'/api/ai',{method:'POST',body:JSON.stringify({
      action:'shot_prompt',text:'Rain.',lang:'en',...body})});
    assert.equal(r.status,200);
    return calls.at(-1)[2];
  };
  assert.equal(await send({projectId:'train'}),'');
  const auto=JSON.parse(await send({projectId:'train',text:'A mystery at the theatre.'})).filmDirection;
  assert.equal(auto.style,'suspense');
  assert.ok(auto.visual&&!auto.story);
  const local=JSON.parse(await send({direction:prefs})).filmDirection;
  assert.equal(local.style,'shadow');
  assert.equal(await send({}),'');
  assert.equal(await send({projectId:'train',direction:prefs}),'');
  assert.deepEqual((await rows('projects/train')).direction,{});
});
