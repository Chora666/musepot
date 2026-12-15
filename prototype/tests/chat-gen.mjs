// 侧栏 Muse 对话（第 2 期）回归：模式芯片只拼一种模式的规则、生成提议冻结在回复里、确认卡不预选拍摄方式、
// 取消零派发、确认只派发一次且重复确认返回原任务、进度只按回报、成片先当候选、上画布一卡一线可撤销。
// 第 1 期「全程零派发」仍由 tests/chat.mjs 单独保证；这里每一次派发都来自一次确认。
import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {chromium} from 'playwright';
process.env.API_PORT='0';
process.env.DATA_DIR=mkdtempSync(join(tmpdir(),'musepot-chatgen-'));
const {seedReference,chatTiming,filmTiming,fixture}=await import('./fixture.mjs');
const {server}=await import('../server/index.ts');
const {installHost}=await import('../server/production.ts');
if(!server.listening)await once(server,'listening');
const root='http://127.0.0.1:'+server.address().port;
const {canvas,a}=await seedReference(root);
const browser=await chromium.launch();
after(async()=>{await browser.close();server.close();});
chatTiming.step=200;filmTiming.step=250;

const call=async(path,body)=>{
  const r=await fetch(root+path,body===undefined?{}:{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
  const data=await r.json();
  return {status:r.status,data};
};
const rows=async(table,where={})=>(await call('/api/t/'+table+'?'+new URLSearchParams(where))).data;
const rid=()=>'t'+Math.random().toString(36).slice(2,12);
const uuid=()=>crypto.randomUUID();
async function until(path,ok,label){
  for(let i=0;i<150;i++){
    const row=(await call(path)).data;
    if(ok(row))return row;
    await new Promise(r=>setTimeout(r,100));
  }
  throw Error(label+'超时');
}
const settle=id=>until('/api/t/messages/'+id,m=>m.status!=='running','回复');
const finished=id=>until('/api/t/takes/'+id,t=>t.status!=='running','成片');
const takes=async()=>(await rows('takes')).length;
const options={mode:'long-take',enhanceConsistency:true,autoOptimize:false,allowGeneratedFrames:false,allowAmbientGain:false,events:''};

// 一张带图片的画布卡，用作生成参考
const img=await (await fetch(root+'/api/files?name=frame.jpg',{method:'POST',headers:{'content-type':'image/jpeg'},body:readFileSync('tests/media/0.jpg')})).json();
const photo=(await call('/api/t/canvas_nodes',{canvas_id:canvas.id,title:'雨衣背影',x:0,y:420,w:300,h:230,type:'image',data:{file:img.id}})).data;

// 记录宿主收到的委托
const seen=[];
installHost({...fixture,chat:(input,progress)=>{seen.push(structuredClone(input));return fixture.chat(input,progress);}});

async function propose(text,{mode='long-take',refs=[{kind:'node',id:photo.id},{kind:'node',id:a.id}]}={}){
  const r=await call('/api/chat/send',{text,refs,request_id:rid(),mode});
  assert.equal(r.status,200,JSON.stringify(r.data));
  const muse=await settle(r.data.messages.find(m=>m.role==='muse').id);
  return {conversation:r.data.conversation,muse};
}

test('模式：新对话按所选模式建立；只附共同规则与唯一选定模式；未知模式拦下不派发',async()=>{
  seen.length=0;
  const {conversation,muse}=await propose('把这段拍成 20 秒长视频');
  assert.equal(conversation.mode,'long-take');
  const rules=seen[0].rules;
  assert.equal(seen[0].control.mode,'long-take');
  assert.equal(rules.mode,'long-take');assert.equal(rules.version,'1.12.0');
  assert.deepEqual(Object.keys(rules.files).sort(),['musepot-long-take/SKILL.md','video-workflow.md']);
  assert.ok(!JSON.stringify(rules).includes('musepot-director'),'不带另一种模式');
  assert.deepEqual(Object.keys(seen[0]),['control','rules','data'],'控制、规则、创作数据依次排列');
  assert.equal(muse.status,'done');
  // 切到聊天后不附规则
  assert.equal((await call('/api/chat/conversations/'+conversation.id+'/mode',{mode:'chat'})).status,200);
  const n=seen.length;
  const c=await call('/api/chat/send',{conversation_id:conversation.id,text:'再说说光',refs:[],request_id:rid(),mode:'director'});
  await settle(c.data.messages.find(m=>m.role==='muse').id);
  assert.equal(seen[n].rules,null,'已有对话不听客户端传来的模式');
  assert.equal(seen[n].control.mode,'chat');
  for(const mode of ['both','',null,'long-take,director'])
    assert.equal((await call('/api/chat/conversations/'+conversation.id+'/mode',{mode})).status,409);
  const before=seen.length;
  const bad=await call('/api/chat/send',{text:'x',refs:[],request_id:rid(),mode:'both'});
  assert.equal(bad.status,400);
  assert.equal(seen.length,before,'未知模式零派发');
});

test('提议冻结在回复里，段数由服务端算；取消零派发；确认卡必须选拍摄方式',async()=>{
  const {muse}=await propose('拍成 20 秒的成片');
  const p=muse.reply.proposal;
  assert.equal(p.seconds,20);assert.equal(p.segments,3);assert.equal(p.long,true);
  assert.deepEqual(p.refs,[0],'只收带图片的引用');
  const before=await takes();
  assert.equal((await call('/api/chat/'+muse.id+'/confirm',{id:uuid()})).status,409,'长视频不选拍摄方式不派发');
  assert.equal((await call('/api/chat/'+muse.id+'/confirm',{id:uuid(),options:{...options,mode:'both'}})).status,409);
  assert.equal((await call('/api/chat/'+muse.id+'/confirm',{id:uuid(),options:{...options,allowAmbientGain:true}})).status,409);
  const cancelled=await call('/api/chat/'+muse.id+'/cancel',{});
  assert.equal(cancelled.data.reply.proposal.state,'cancelled');
  assert.equal((await call('/api/chat/'+muse.id+'/confirm',{id:uuid(),options})).status,409,'取消后不能再确认');
  assert.equal(await takes(),before,'取消零派发');
});

test('确认只派发一次：并发与重复确认返回原任务；进度只按回报；成片先当候选',async()=>{
  const {muse}=await propose('拍成 20 秒的成片');
  const before=await takes();
  const id=uuid();
  const [x,y]=await Promise.all([call('/api/chat/'+muse.id+'/confirm',{id,options}),call('/api/chat/'+muse.id+'/confirm',{id,options})]);
  assert.equal(x.status,200,JSON.stringify(x.data));assert.equal(x.data.id,id);assert.equal(y.data.id,id);
  const again=await call('/api/chat/'+muse.id+'/confirm',{id:uuid(),options:{...options,mode:'director'}});
  assert.equal(again.data.id,id,'换号再确认仍返回原任务');
  assert.equal(await takes(),before+1,'只派发一次');
  assert.equal((await call('/api/chat/'+muse.id+'/cancel',{})).status,409,'确认后不能取消');
  const stages=new Set();
  const take=await until('/api/t/takes/'+id,t=>{if(t.stage)stages.add(t.stage);return t.status!=='running';},'成片');
  assert.equal(take.status,'done',take.stage);
  assert.equal(take.chat_id,muse.id);assert.equal(take.node_id??null,null,'成片先不挂画布卡');
  assert.equal(take.delivery.frames,480);
  for(const s of stages)assert.ok(['规划中','生成中','剪辑中','审片中','已完成'].includes(s),s);
  assert.equal(take.spec.mode,'全能参考');assert.equal(take.spec.refs.length,1);
  const m=(await call('/api/t/messages/'+muse.id)).data;
  assert.equal(m.reply.take,id);
});

test('成片上画布：一卡一线、不重复采用，撤销回收卡；普通视频不附长视频设置',async()=>{
  const {muse}=await propose('拍成 20 秒的成片');
  const id=uuid();
  await call('/api/chat/'+muse.id+'/confirm',{id,options:{...options,mode:'director'}});
  assert.equal((await call('/api/chat/'+muse.id+'/apply-take',{})).status,409,'没做完不能上画布');
  assert.equal((await finished(id)).status,'done');
  const nodes=(await rows('canvas_nodes',{canvas_id:canvas.id})).length;
  const edges=(await rows('canvas_edges',{canvas_id:canvas.id})).length;
  const r=await call('/api/chat/'+muse.id+'/apply-take',{});
  assert.equal(r.status,200,JSON.stringify(r.data));
  assert.equal(r.data.node.type,'video');assert.equal(r.data.edge.from_id,photo.id);
  assert.equal((await call('/api/t/takes/'+id)).data.node_id,r.data.node.id,'成片挂到新卡上');
  const twice=await call('/api/chat/'+muse.id+'/apply-take',{});
  assert.equal(twice.data.already,true);assert.equal(twice.data.node.id,r.data.node.id);
  assert.equal((await rows('canvas_nodes',{canvas_id:canvas.id})).length,nodes+1);
  assert.equal((await rows('canvas_edges',{canvas_id:canvas.id})).length,edges+1);
  await call('/api/chat/'+muse.id+'/unapply-take',{});
  assert.equal((await rows('canvas_nodes',{canvas_id:canvas.id})).length,nodes);
  assert.equal((await rows('canvas_edges',{canvas_id:canvas.id})).length,edges);
  // 普通视频（不超过 10 秒）
  const short=await propose('拍成 8 秒的视频',{mode:'chat'});
  assert.equal(short.muse.reply.proposal.long,false);
  assert.equal((await call('/api/chat/'+short.muse.id+'/confirm',{id:uuid(),options})).status,409);
  const sid=uuid();
  assert.equal((await call('/api/chat/'+short.muse.id+'/confirm',{id:sid})).status,200);
  const s=await finished(sid);
  assert.equal(s.status,'done');assert.equal(s.options??null,null,'普通任务不附长视频设置');
});

test('提议引用无效或格式不对时按失败处理，不派发',async()=>{
  const before=await takes();
  installHost({...fixture,chat:async()=>({text:'好',candidates:[],proposal:{prompt:'x',seconds:12.3,aspect:'16:9',refs:[]}})});
  const r=await call('/api/chat/send',{text:'生成',refs:[],request_id:rid()});
  assert.equal((await settle(r.data.messages.find(m=>m.role==='muse').id)).status,'failed','12.3 秒不是整帧');
  installHost({...fixture,chat:async()=>({text:'好',candidates:[],proposal:{prompt:'x',seconds:20,aspect:'16:9',refs:[1]}})});
  const q=await call('/api/chat/send',{text:'生成',refs:[{kind:'node',id:a.id},{kind:'node',id:a.id+'x'}].slice(0,1),request_id:rid()});
  assert.equal((await settle(q.data.messages.find(m=>m.role==='muse').id)).status,'failed','引用序号越界');
  installHost(fixture);
  assert.equal(await takes(),before);
});

// ---------- 界面 ----------
const auditScript=new URL('../../tools/pixel-audit.js',import.meta.url).pathname;
const shots=process.env.SHOTS;
async function open(t,width,skin='paper'){
  const p=await browser.newPage({viewport:{width,height:width<768?844:900},hasTouch:width<768,isMobile:width<768,locale:'zh-CN'});
  t.after(()=>p.close());p.setDefaultTimeout(8000);
  await p.goto(root+'/');
  await p.evaluate(s=>{localStorage.clear();localStorage.setItem('musepot-skin',JSON.stringify(s));localStorage.setItem('muse-open','true');},skin);
  await p.goto(root+'/#/canvas/'+canvas.id);await p.reload();
  await p.locator('.node').first().waitFor();
  return p;
}
const box=p=>p.getByRole('textbox',{name:'问 Muse'});
async function chooseMode(p,label){
  await p.locator('.muse-mode').click();
  await p.locator('.menu').getByRole('button',{name:label}).click();
  await p.locator('.muse-mode',{hasText:label}).waitFor();
}

for(const skin of ['paper','darkroom'])test('电脑 '+skin+'：模式芯片 → 确认卡不预选 → 生成一次 → 进度 → 成片上画布，⌘Z 还原',async t=>{
  filmTiming.step=900;t.after(()=>{filmTiming.step=250;});
  const p=await open(t,1440,skin);
  const panel=p.locator('.muse-panel');await panel.waitFor();
  await chooseMode(p,'一镜到底');
  // 上一主题上画布后视口已定位到成片，先让参考卡回到视野内。
  await p.keyboard.press('f');
  await p.getByRole('group',{name:'雨衣背影'}).click({position:{x:40,y:40}});
  await panel.locator('.muse-chip.selref',{hasText:'雨衣背影'}).waitFor();
  await box(p).fill('把这段拍成 20 秒长视频');await box(p).press('Enter');
  const card=panel.locator('.muse-gen');await card.waitFor({timeout:10000});
  assert.equal(await card.getByRole('radio',{checked:true}).count(),0,'拍摄方式不预选');
  assert.ok(await card.getByRole('button',{name:'生成'}).isDisabled(),'选了拍摄方式「生成」才亮');
  // 与分镜、画布确认窗同名同控件同默认值（固定用语，同一中文只用一种英文）
  assert.equal(await card.getByRole('switch',{name:'增强视觉一致性'}).getAttribute('aria-checked'),'true');
  assert.equal(await card.getByRole('switch',{name:'自动审片优化'}).getAttribute('aria-checked'),'false');
  assert.equal(await card.locator('input[type=checkbox]').count(),0);
  assert.match(await card.locator('.muse-gen-meta').innerText(),/20 秒 · 3 段[\s\S]*≤ 6 次视频/);
  assert.equal(await card.locator('.muse-tl i').count(),3,'时间轴按段数分段');
  if(shots)await p.screenshot({path:shots+'/confirm-'+skin+'.png'});
  await p.addScriptTag({path:auditScript});
  for(const c of (await p.evaluate(()=>window.musepotPixelAudit())).checks)
    assert.ok(['通过','未测'].includes(c.result),c.id+' '+c.title+' '+JSON.stringify(c.samples));
  const before=await takes();
  await card.getByRole('radio',{name:'智能导演'}).click();
  await card.getByRole('button',{name:'生成'}).dblclick();
  await panel.locator('.muse-gen-line',{hasText:'智能导演 · 20 秒 · 3 段'}).waitFor();
  await panel.locator('.muse-film.running .generation-progress').waitFor();
  assert.equal(await takes(),before+1,'双击只派发一次');
  if(shots){await p.waitForTimeout(1100);await p.screenshot({path:shots+'/progress-'+skin+'.png'});}
  const film=panel.locator('.muse-cand.muse-film');await film.waitFor({timeout:15000});
  await film.locator('.muse-pass',{hasText:'审片通过'}).waitFor();
  assert.equal(await film.locator('.muse-dur').innerText(),'20.0s');
  if(shots){await p.waitForTimeout(800);await p.screenshot({path:shots+'/film-'+skin+'.png'});}
  const cards=await p.locator('.node').count();
  await film.getByRole('button',{name:'上画布'}).click();
  await panel.locator('.muse-cand.muse-film.done').waitFor();
  await p.waitForFunction(n=>document.querySelectorAll('.node').length===n+1,cards);
  assert.equal(await takes(),before+1,'上画布不派发');
  // 标题会切换到对话列表，撤销前留在当前成片。
  await film.locator('.muse-pass').click();
  await p.keyboard.press('Meta+z');
  await p.waitForFunction(n=>document.querySelectorAll('.node').length===n,cards);
  await panel.locator('.muse-cand.muse-film:not(.done)').waitFor();
});

test('取消零派发，收成一行；刷新后仍是取消',async t=>{
  const p=await open(t,1280);
  const panel=p.locator('.muse-panel');await panel.waitFor();
  await box(p).fill('拍成 8 秒的视频');await box(p).press('Enter');
  const card=panel.locator('.muse-gen');await card.waitFor({timeout:10000});
  assert.equal(await card.getByRole('radiogroup').count(),0,'普通视频不出拍摄方式');
  assert.equal(await card.getByRole('button',{name:'生成'}).isDisabled(),false);
  const before=await takes();
  await card.getByRole('button',{name:'取消'}).click();
  await panel.locator('.muse-gen-line.off',{hasText:'已取消'}).waitFor();
  await p.reload();
  await panel.locator('.muse-gen-line.off').waitFor();
  assert.equal(await panel.locator('.muse-gen').count(),0);
  assert.equal(await takes(),before,'取消零派发');
});

test('手机 390：确认卡与成片卡不横向溢出，触控区至少 44',async t=>{
  const p=await open(t,390);
  await p.locator('.muse-sheet').waitFor();
  await chooseMode(p,'智能导演');
  await box(p).fill('拍成 12 秒的成片');await box(p).press('Enter');
  const card=p.locator('.muse-gen');await card.waitFor({timeout:10000});
  for(const el of await card.locator('button').all()){
    const b=await el.boundingBox();
    assert.ok(b.height>=44,'触控区高度 '+b.height);
  }
  const over=await p.evaluate(()=>document.querySelector('.muse-sheet').scrollWidth>document.querySelector('.muse-sheet').clientWidth||document.querySelector('.muse-log').scrollWidth>document.querySelector('.muse-log').clientWidth);
  assert.equal(over,false,'无横向溢出');
  if(shots)await p.screenshot({path:shots+'/mobile-confirm.png'});
});

test('侧栏普通视频不把目标秒数当实测秒数',async t=>{
  const p=await open(t,390);
  installHost({...fixture,produce:({task},progress)=>fixture.produce({task:{...task,spec:{...task.spec,seconds:10}}},progress)});
  t.after(()=>installHost(fixture));
  await box(p).fill('拍成 8 秒的视频');await box(p).press('Enter');
  const card=p.locator('.muse-gen');
  await card.getByText(/费用未知/).waitFor();
  await card.getByRole('button',{name:'生成'}).click();
  await p.locator('.muse-dur').filter({hasText:'目标 8 秒 · 实际 10 秒'}).waitFor({timeout:15000});
  await p.reload();
  await p.locator('.muse-dur',{hasText:'目标 8 秒 · 实际 10 秒'}).waitFor();
});

// REFERENCE=1 时拍参考截图 desktop/muse-gen.png 与 mobile/muse-gen.png（ACCEPTANCE 双端清单）：
// 上面一条已确认的长视频（摘要一行 + 审片通过的成片卡），下面一条新提议的确认卡（拍摄方式未选）。
if(process.env.REFERENCE)test('参考截图 muse-gen',async t=>{
  const shot=async(p,dir)=>{await p.evaluate(()=>document.activeElement?.blur?.());await p.waitForTimeout(500);
    await p.screenshot({path:new URL(`../../screenshots/${dir}/muse-gen.png`,import.meta.url).pathname,animations:'disabled'});};
  const p=await open(t,1440);
  const panel=p.locator('.muse-panel');await panel.waitFor();
  await chooseMode(p,'一镜到底');
  await p.getByRole('group',{name:'雨衣背影'}).click({position:{x:40,y:40}});
  await box(p).fill('把这段拍成 20 秒长视频');await box(p).press('Enter');
  const card=panel.locator('.muse-gen');await card.waitFor({timeout:10000});
  await card.getByRole('radio',{name:'一镜到底'}).click();
  await card.getByRole('button',{name:'生成'}).click();
  await panel.locator('.muse-pass').waitFor({timeout:20000});
  await box(p).fill('再拍一版 12 秒的成片');await box(p).press('Enter');
  await panel.locator('.muse-gen').waitFor({timeout:10000});
  await p.locator('.canvas-wrap').click({position:{x:700,y:160}});
  await p.locator('.inspector').waitFor({state:'detached'}).catch(()=>{});
  await shot(p,'desktop');
  const id=await p.evaluate(()=>localStorage.getItem('muse-conversation'));
  assert.ok(id);
  const m=await browser.newPage({viewport:{width:375,height:812},hasTouch:true,isMobile:true,locale:'zh-CN'});
  t.after(()=>m.close());
  await m.goto(root+'/');
  await m.evaluate(id=>{localStorage.clear();localStorage.setItem('muse-conversation',id);localStorage.setItem('muse-open','true');},id);
  await m.goto(root+'/#/canvas/'+canvas.id);await m.reload();
  await m.locator('.muse-sheet .muse-gen').waitFor();
  await m.locator('.muse-grab').click();
  await m.waitForTimeout(300);
  for(const view of [p,m]){
    assert.match(await view.locator('.muse-mode').innerText(),/一镜到底/);
    assert.equal(await view.locator('.muse-dur').innerText(),'20.0s');
    assert.equal(await view.locator('.muse-gen .muse-tl i').count(),2);
    assert.ok(await view.locator('.muse-gen').getByRole('button',{name:'生成'}).isDisabled());
    await view.locator('.muse-log').evaluate(el=>el.scrollTop=el.scrollHeight);
    assert.ok(await view.locator('.muse-gen').evaluate(el=>{
      const r=el.getBoundingClientRect(),box=el.closest('.muse-log').getBoundingClientRect();
      return r.top>=box.top&&r.bottom<=box.bottom+1;
    }));
  }
  await shot(m,'mobile');
});
