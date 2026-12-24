// 侧栏 Muse 对话（第 1 期）回归：派发契约、引用快照、上画布与撤销、核对只查原任务、全程零生成派发。
// 界面部分见同文件后半：面板开合、跟随选中、排队与撤回、上画布、M 快捷键、明暗与手机抽屉。
import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {chromium} from 'playwright';
process.env.API_PORT='0';
process.env.DATA_DIR=mkdtempSync(join(tmpdir(),'musepot-chat-'));
const {seedReference,chatTiming}=await import('./fixture.mjs');
const {server}=await import('../server/index.ts');
if(!server.listening)await once(server,'listening');
const root='http://127.0.0.1:'+server.address().port;
const {canvas,a,b}=await seedReference(root);
const browser=await chromium.launch();
after(async()=>{await browser.close();server.close();});
chatTiming.step=250;

const call=async(path,body)=>{
  const r=await fetch(root+path,body===undefined?{}:{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
  const data=await r.json();
  return {status:r.status,data};
};
const rows=async(table,where={})=>(await call('/api/t/'+table+'?'+new URLSearchParams(where))).data;
const rid=()=>'t'+Math.random().toString(36).slice(2,12);
async function settle(id){
  for(let i=0;i<80;i++){
    const m=(await call('/api/t/messages/'+id)).data;
    if(m.status!=='running')return m;
    await new Promise(r=>setTimeout(r,100));
  }
  throw Error('回复超时');
}
const dispatches=async()=>(await rows('takes')).length+(await rows('gen_tasks')).length;
const before=await dispatches();

test('发送：原子占位，重复提交返回原任务；阶段只按回报推进',async()=>{
  const request_id=rid();
  const body={text:'把站台写细一点，给三个方向。',refs:[{kind:'node',id:a.id}],request_id};
  const [x,y]=await Promise.all([call('/api/chat/send',body),call('/api/chat/send',body)]);
  assert.equal(x.status,200);
  const ok=[x,y].filter(r=>r.status===200);
  const ids=new Set(ok.flatMap(r=>r.data.messages.map(m=>m.id)));
  assert.equal(ids.size,2,'同一 request_id 只占一个用户消息和一个回复');
  const again=await call('/api/chat/send',body);
  assert.deepEqual(new Set(again.data.messages.map(m=>m.id)),ids,'重复发送返回原任务');
  const muse=x.data.messages.find(m=>m.role==='muse');
  assert.equal(muse.status,'running');assert.equal(muse.stage,'已收到');
  const busy=await call('/api/chat/send',{text:'再来一条',conversation_id:x.data.conversation.id,request_id:rid()});
  assert.equal(busy.status,409,'同一对话上一条没回完时不派发，排队留在本机');
  const done=await settle(muse.id);
  assert.equal(done.status,'done');assert.equal(done.reply.candidates.length,3);
  assert.equal(x.data.conversation.title,'把站台写细一点，给三个方向','标题自动取第一句');
});

test('引用是快照：之后改原卡，历史引用仍是旧版',async()=>{
  const r=await call('/api/chat/send',{text:'看看这张',refs:[{kind:'node',id:a.id}],request_id:rid()});
  const user=r.data.messages.find(m=>m.role==='user');
  const snap=user.refs[0];
  assert.equal(snap.text,'雨停了。远处的车灯穿过雾气。');
  assert.ok(snap.version>0&&snap.at>0&&snap.canvas_id===canvas.id);
  await settle(r.data.messages.find(m=>m.role==='muse').id);
  await new Promise(r=>setTimeout(r,5));
  await fetch(root+'/api/t/canvas_nodes/'+a.id,{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify({data:{text:'雨还在下。'}})});
  const saved=(await call('/api/t/messages/'+user.id)).data;
  assert.equal(saved.refs[0].text,'雨停了。远处的车灯穿过雾气。','快照不跟着原卡变');
  const node=(await call('/api/t/canvas_nodes/'+a.id)).data;
  assert.ok(node.updated_at>saved.refs[0].version,'界面据此标出「原卡改过」');
  await fetch(root+'/api/t/canvas_nodes/'+a.id,{method:'PATCH',headers:{'content-type':'application/json'},body:JSON.stringify({data:{text:'雨停了。远处的车灯穿过雾气。'}})});
});

test('上画布：采用前画布不变；新建文本卡并连线；不会重复采用；撤销后恢复',async()=>{
  const r=await call('/api/chat/send',{text:'给三个方向',refs:[{kind:'node',id:a.id}],request_id:rid()});
  const muse=await settle(r.data.messages.find(m=>m.role==='muse').id);
  const count=(await rows('canvas_nodes',{canvas_id:canvas.id})).length;
  assert.equal(count,2,'回复回来时画布不变');
  const [p,q]=await Promise.all([call('/api/chat/'+muse.id+'/apply',{index:1}),call('/api/chat/'+muse.id+'/apply',{index:1})]);
  assert.equal(p.data.node.id,q.data.node.id,'同一候选只建一张卡');
  const node=p.data.node;
  assert.equal(node.type,'text');assert.equal(node.title,'一盏灯');assert.equal(node.data.origin,'muse');
  assert.ok(node.x>=a.x+a.w,'放在原卡右侧');
  const nodes=await rows('canvas_nodes',{canvas_id:canvas.id});
  assert.equal(nodes.length,3);
  assert.ok(!nodes.some(n=>n.id!==node.id&&n.x<node.x+node.w&&n.x+n.w>node.x&&n.y<node.y+node.h&&n.y+n.h>node.y),'自动避开已有卡');
  const edges=await rows('canvas_edges',{canvas_id:canvas.id});
  assert.ok(edges.some(e=>e.from_id===a.id&&e.to_id===node.id),'从原卡连一条参考线');
  assert.equal((await call('/api/t/messages/'+muse.id)).data.applied['1'],node.id,'记录 appliedNodeId');
  await call('/api/chat/'+muse.id+'/unapply',{index:1});
  assert.equal((await rows('canvas_nodes',{canvas_id:canvas.id})).length,2,'撤销一步还原');
  assert.equal((await call('/api/t/messages/'+muse.id)).data.applied['1'],undefined);
  const free=await call('/api/chat/'+muse.id+'/apply',{index:0,canvas_id:canvas.id,x:900,y:600});
  assert.deepEqual([free.data.node.x,free.data.node.y],[900,600],'拖到画布的位置');
  await call('/api/chat/'+muse.id+'/unapply',{index:0});
});

test('失败只核对原任务，不自动重试；重新发送需新 request_id',async()=>{
  const r=await call('/api/chat/send',{text:'模拟失败：给三个方向',refs:[],request_id:rid()});
  const muse=await settle(r.data.messages.find(m=>m.role==='muse').id);
  assert.equal(muse.status,'failed');
  const tasks=(await rows('messages',{conversation_id:r.data.conversation.id})).filter(m=>m.role==='muse').length;
  await new Promise(r=>setTimeout(r,chatTiming.step*2));
  const checked=(await call('/api/chat/'+muse.id+'/check',{})).data;
  assert.equal(checked.status,'done','原任务已完成，核对后显示');
  assert.equal(checked.id,muse.id,'还是原来那条');
  assert.equal((await rows('messages',{conversation_id:r.data.conversation.id})).filter(m=>m.role==='muse').length,tasks,'核对不新建任务');
  const bad=await call('/api/chat/'+muse.id+'/resend',{request_id:rid()});
  assert.equal(bad.status,409,'已有结果的回复不能重发');
});

test('对话删除与清空可撤销；备份带上对话',async()=>{
  const r=await call('/api/chat/send',{text:'删除测试',refs:[],request_id:rid()});
  const id=r.data.conversation.id;
  await settle(r.data.messages.find(m=>m.role==='muse').id);
  const cleared=(await call('/api/chat/conversations/'+id+'/clear',{})).data;
  assert.equal(cleared.ids.length,2);
  assert.equal((await rows('messages',{conversation_id:id})).length,0);
  await call('/api/chat/conversations/'+id+'/unclear',{ids:cleared.ids});
  assert.equal((await rows('messages',{conversation_id:id})).length,2);
  await fetch(root+'/api/t/conversations/'+id,{method:'DELETE'});
  assert.equal((await rows('messages',{conversation_id:id})).length,0,'消息随对话回收');
  await call('/api/t/conversations/'+id+'/restore',{});
  assert.equal((await rows('messages',{conversation_id:id})).length,2);
  const dump=(await call('/api/export.json')).data;
  assert.ok(dump.tables.conversations.length>=1&&dump.tables.messages.length>=2);
});

test('第 1 期全程生成派发次数为 0',async()=>{
  assert.equal(await dispatches(),before);
});

// ---------- 界面 ----------
const auditScript=new URL('../../tools/pixel-audit.js',import.meta.url).pathname;
async function open(t,width,skin='paper'){
  const p=await browser.newPage({viewport:{width,height:width<768?844:900},hasTouch:width<768,isMobile:width<768,locale:'zh-CN'});
  t.after(()=>p.close());p.setDefaultTimeout(8000);
  await p.goto(root+'/');
  await p.evaluate(s=>{localStorage.clear();localStorage.setItem('musepot-skin',JSON.stringify(s));},skin);
  await p.goto(root+'/#/canvas/'+canvas.id);await p.reload();
  await p.locator('.node').first().waitFor();
  return p;
}
const box=p=>p.getByRole('textbox',{name:'问 Muse'});

test('电脑：M 开合面板，画布让位；选中的卡进输入盒；排队可撤回；上画布后 ⌘Z 一步还原',async t=>{
  chatTiming.step=1600;
  t.after(()=>{chatTiming.step=250;});
  const p=await open(t,1440);
  await p.keyboard.press('m');
  const panel=p.locator('.muse-panel');
  await panel.waitFor();
  const [main,side]=await Promise.all([p.locator('.main').boundingBox(),panel.boundingBox()]);
  assert.ok(main.x+main.width<=side.x+1&&Math.round(side.width)===400,'面板停在右侧 400px，画布按净视口让位');
  assert.equal(Math.round((await p.locator('.muse-head').boundingBox()).height),52,'顶栏与画布顶栏同高');
  await p.getByRole('group',{name:'雨夜站台'}).click({position:{x:40,y:60}});
  await panel.locator('.muse-chip.selref',{hasText:'雨夜站台'}).waitFor();
  await box(p).fill('给三个方向');await box(p).press('Enter');
  await box(p).fill('再拆成分镜');await box(p).press('Enter');
  const queued=panel.locator('.muse-u.queued');
  await queued.waitFor();
  await queued.getByRole('button',{name:'撤回'}).click();
  assert.equal(await queued.count(),0);
  assert.equal(await box(p).inputValue(),'再拆成分镜','撤回的文字回到输入框');
  await panel.locator('.muse-wait').waitFor();
  await p.reload();
  await panel.locator('.muse-cand').nth(2).waitFor({timeout:10000});
  const conv=(await rows('conversations')).find(c=>c.title==='给三个方向');
  assert.equal((await rows('messages',{conversation_id:conv.id})).filter(m=>m.role==='muse').length,1,'刷新后只读恢复，不重复派发');
  const cards=await p.locator('.node').count();
  await panel.locator('.muse-cand').first().getByRole('button',{name:'上画布'}).click();
  await panel.locator('.muse-cand.done').waitFor();
  await p.waitForFunction(n=>document.querySelectorAll('.node').length===n+1,cards);
  await p.locator('.muse-panel .muse-head').click({position:{x:300,y:26}});
  await p.keyboard.press('Meta+z');
  await p.waitForFunction(n=>document.querySelectorAll('.node').length===n,cards);
  await panel.locator('.muse-cand.done').waitFor({state:'detached'});
  await p.keyboard.press('m');
  await panel.waitFor({state:'detached'});
});

for(const skin of ['paper','darkroom'])test(`像素自查：面板打开 ${skin}`,async t=>{
  const p=await open(t,1280,skin);
  await p.getByRole('group',{name:'雨夜站台'}).click({position:{x:40,y:60}});
  await p.keyboard.press('m');
  await p.locator('.muse-panel .muse-chip.selref').waitFor();
  await p.waitForTimeout(400);
  await p.addScriptTag({path:auditScript});
  const report=await p.evaluate(()=>window.musepotPixelAudit());
  for(const c of report.checks)assert.equal(c.result,'通过',`${c.id} ${c.title}: ${JSON.stringify(c.samples)}`);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0,'无横向溢出');
});

test('手机：右下方键打开 65% 抽屉，上方画布仍可见；触控目标 ≥44px',async t=>{
  const p=await open(t,390);
  await p.getByRole('button',{name:'问 Muse'}).click();
  const sheet=p.locator('.muse-sheet');
  await sheet.waitFor();
  const r=await sheet.boundingBox();
  assert.ok(Math.abs(r.height-844*.65)<4,'默认 65% 高：'+r.height);
  for(const b of await sheet.locator('.muse-head button, .muse-tools button').all()){
    const s=await b.boundingBox();
    assert.ok(s.width>=44&&s.height>=44,'触控目标 ≥44px：'+(await b.getAttribute('aria-label'))+' '+s.width+'×'+s.height);
  }
  assert.ok(await p.evaluate(()=>{const g=document.querySelector('.muse-grab').getBoundingClientRect();
    return document.elementFromPoint(innerWidth/2,g.bottom-40)?.closest('.muse-grab')!=null;}),'抓手点击区高 44px');
  await sheet.getByRole('button',{name:'拉高'}).click();
  await p.waitForFunction(()=>Math.abs(document.querySelector('.muse-sheet').getBoundingClientRect().height-innerHeight*.92)<4);
  assert.equal(await p.evaluate(()=>getComputedStyle(document.querySelector('.muse-ta')).fontSize),'16px','输入框 16px 防缩放');
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0);
});

test('界面操作后生成派发仍为 0',async()=>{
  assert.equal(await dispatches(),before);
});

test('上传引用只向当前任务提供原件，代码不执行，视频抽帧，其他二进制不当图片',async t=>{
  const {getHost}=await import('../server/production.ts');
  const host=getHost(), original=host.chat;
  t.after(()=>{host.chat=original;});
  const clip=execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=blue:s=64x64:d=1','-f','mp4','-movflags','frag_keyframe+empty_moov','pipe:1']);
  const files=[
    ['节奏100%.ts','video/mp2t',Buffer.from('const 秒数 = 7;\n'+'a'.repeat(17000))],
    ['站台.jpg','image/jpeg',readFileSync('tests/media/0.jpg')],
    ['配乐.mp3','audio/mpeg',Buffer.from([1,0,2])],
    ['素材.bin','application/octet-stream',Buffer.from([0,255,1])],
    ['列车.mp4','video/mp4',clip],
    ['页面.html','text/html',Buffer.from('<script>alert(1)</script>')],
  ];
  const refs=[];
  for(const [name,mime,body] of files){
    const r=await fetch(root+'/api/files?name='+encodeURIComponent(name),{method:'POST',headers:{'content-type':mime},body});
    assert.equal(r.status,200);
    refs.push({kind:'upload',id:(await r.json()).id});
  }
  const send=refs=>call('/api/chat/send',{text:'',refs,request_id:rid()});
  assert.equal((await send([{kind:'upload',id:'missing'}])).status,409);
  assert.equal((await send(Array(13).fill(refs[0]))).status,400);
  assert.match((await fetch(root+'/api/files/'+refs[5].id)).headers.get('content-disposition'),/^attachment/);
  let read;
  host.chat=async(input,progress,query,attachment)=>{
    read=async id=>{const parts=[];for await(const part of attachment(id))parts.push(part);return Buffer.concat(parts);};
    await assert.rejects(read(refs[5].id));
    for(const [i,r] of input.data.refs.entries())assert.deepEqual(await read(r.id),files[i][2]);
    return {text:'收到',candidates:[]};
  };
  const {data}=await send(refs.slice(0,5));
  const [user,reply]=data.messages;
  assert.equal((await settle(reply.id)).status,'done');
  await assert.rejects(read(refs[0].id));
  assert.deepEqual(user.refs.map(r=>r.type),['text','image','audio','file','video']);
  assert.equal(user.refs[0].title,files[0][0]);
  assert.ok(user.refs[0].text.startsWith('const 秒数')&&user.refs[0].attachment.truncated);
  assert.equal(user.refs[1].file,refs[1].id);
  assert.equal(user.refs[4].frames.length,3);
  assert.deepEqual(user.refs.filter(r=>r.file).map(r=>r.id),[refs[1].id]);
});

async function checkUploadAnchor(p,plus){
  const menu=p.locator('.menu');
  await menu.waitFor();
  const [trigger,popup]=await Promise.all([plus.boundingBox(),menu.boundingBox()]);
  const gap=trigger.y-popup.y-popup.height;
  assert.ok(Math.abs(gap-6)<=1,'菜单底边距加号上沿应为 6px，实际 '+gap);
  assert.ok(popup.y>=8&&popup.x>=8&&popup.x+popup.width<=p.viewportSize().width-7);
}

for(const width of [1440,375])test('＋ 多选上传、引用素材、移除、只发文件及重开下载 '+width,async t=>{
  const p=await open(t,width), assets=await rows('assets');
  if(width<768)await p.locator('.muse-fab').click();else await p.keyboard.press('m');
  const plus=p.locator('.muse-tools [aria-label="添加参考"]');
  await plus.click();
  await checkUploadAnchor(p,plus);
  if(width>=768){
    await p.locator('.muse-panel').evaluate(panel=>Promise.all(panel.getAnimations().map(a=>a.finished)));
    await checkUploadAnchor(p,plus);
  }
  if(process.env.UPLOAD_REFERENCE)await p.screenshot({path:'../docs/agent/upload-'+(width<768?'mobile':'desktop')+'.png',animations:'disabled'});
  const upload=p.getByText('上传文件',{exact:true});
  const [picker]=await Promise.all([p.waitForEvent('filechooser'),upload.click()]);
  assert.equal(picker.isMultiple(),true);
  await picker.setFiles([
    {name:'站台.jpg',mimeType:'image/jpeg',buffer:readFileSync('tests/media/0.jpg')},
    {name:'灯光.ts',mimeType:'application/octet-stream',buffer:Buffer.from('const light = 3')},
  ]);
  await p.getByLabel('去掉 灯光.ts').waitFor();
  await box(p).fill('第一段\n第二段\n第三段\n第四段');
  await plus.click();
  await checkUploadAnchor(p,plus);
  await p.getByText('雨夜光色',{exact:true}).last().click();
  await p.getByLabel('去掉 雨夜光色').click();
  await p.getByLabel('去掉 站台.jpg').click();
  await box(p).fill('');
  await box(p).pressSequentially('@');
  await checkUploadAnchor(p,p.locator('.muse-box'));
  assert.equal(await upload.count(),0);
  await p.keyboard.press('Escape');
  await box(p).fill('');
  await box(p).press('Enter');
  const link=p.locator('.muse-refs a[download="灯光.ts"]');
  await link.waitFor();
  await p.reload();
  await link.waitFor();
  const [download]=await Promise.all([p.waitForEvent('download'),link.click()]);
  assert.equal(readFileSync(await download.path(),'utf8'),'const light = 3');
  assert.equal((await rows('assets')).length,assets.length);
  assert.equal(await dispatches(),before);
});

test('英文窄屏：无效文件不阻断其他附件，上传时不发送，切换会话保留各自的草稿',async t=>{
  const p=await browser.newPage({viewport:{width:320,height:640},hasTouch:true,isMobile:true,locale:'en-US'});
  t.after(()=>p.close());p.setDefaultTimeout(8000);
  await p.goto(root+'/');
  await p.locator('.muse-fab').click();
  await p.locator('.muse-ta').fill('Review scene 42');
  await p.locator('.muse-send').click();
  await p.locator('.muse-title-t',{hasText:'Review scene 42'}).waitFor();
  let release;
  const wait=new Promise(resolve=>{release=resolve;});
  await p.route('**/api/files?name=*',async route=>{await wait;await route.continue();});
  await p.getByLabel('Add reference',{exact:true}).click();
  await checkUploadAnchor(p,p.getByLabel('Add reference',{exact:true}));
  const [picker]=await Promise.all([p.waitForEvent('filechooser'),p.getByText('Upload files',{exact:true}).click()]);
  await picker.setFiles([{name:'empty.txt',mimeType:'text/plain',buffer:Buffer.alloc(0)},
    {name:'music.wav',mimeType:'audio/wav',buffer:Buffer.from([0,2])}]);
  await p.getByLabel('Uploading').waitFor();
  await p.locator('.muse-ta').fill('Keep this');
  assert.ok(await p.locator('.muse-send').isDisabled());
  await p.getByLabel('New conversation',{exact:true}).click();
  release();
  await p.locator('.muse-tools [aria-label="Add reference"]:enabled').waitFor();
  assert.equal(await p.locator('.muse-chips').count(),0);
  await p.locator('.muse-title').click();
  await p.getByText('Review scene 42',{exact:true}).first().click();
  await p.getByLabel('Remove music.wav').waitFor();
  assert.equal(await p.locator('.muse-ta').inputValue(),'Keep this');
  assert.equal(await p.locator('.muse-chips .upload').count(),1);
});

// REFERENCE=1 时拍参考截图 desktop/muse.png 与 mobile/muse.png（ACCEPTANCE 双端清单）：
// 选中卡芯片、回复与候选、一张已上画布、等待中和排队中的消息同屏。
if(process.env.REFERENCE)test('参考截图 muse',async t=>{
  chatTiming.step=4000;
  t.after(()=>{chatTiming.step=250;});
  const shot=async(p,dir)=>{await p.evaluate(()=>document.activeElement?.blur?.());await p.waitForTimeout(400);
    await p.screenshot({path:new URL(`../../screenshots/${dir}/muse.png`,import.meta.url).pathname,animations:'disabled'});};
  const p=await open(t,1440);
  await p.keyboard.press('m');
  const panel=p.locator('.muse-panel');
  await p.getByRole('group',{name:'雨夜站台'}).click({position:{x:40,y:60}});
  await box(p).fill('把这张写细一点，给三个方向。');await box(p).press('Enter');
  chatTiming.step=300;
  await panel.locator('.muse-cand').nth(2).waitFor({timeout:15000});
  await panel.locator('.muse-cand').first().getByRole('button',{name:'上画布'}).click();
  await panel.locator('.muse-cand.done').waitFor();
  chatTiming.step=6000;
  await box(p).fill('第二版的声音怎么分层？');await box(p).press('Enter');
  await box(p).fill('再给一个只有一盏灯的版本');await box(p).press('Enter');
  await panel.locator('.muse-u.queued').waitFor();
  await panel.locator('.muse-wait').waitFor();
  await shot(p,'desktop');
  const conv=(await rows('conversations')).find(c=>c.title.startsWith('把这张写细一点'));
  const m=await browser.newPage({viewport:{width:375,height:812},hasTouch:true,isMobile:true,locale:'zh-CN'});
  t.after(()=>m.close());
  await m.goto(root+'/');
  await m.evaluate(id=>{localStorage.clear();localStorage.setItem('muse-conversation',JSON.stringify(id));localStorage.setItem('muse-open','true');},conv.id);
  await m.goto(root+'/#/canvas/'+canvas.id);await m.reload();
  await m.locator('.muse-sheet .muse-cand').first().waitFor();
  await shot(m,'mobile');
});

test('首发建会话的同时输入第二条，草稿和队列归属同一会话',async t=>{
  chatTiming.step=1600;
  t.after(()=>{chatTiming.step=250;});
  const p=await open(t,1440);
  await p.keyboard.press('m');
  await box(p).fill('新对话首条');
  await p.evaluate(()=>{
    // 在会话编号写入后的第一个微任务模拟输入，稳定覆盖下一帧前的窄窗口。
    const write=Storage.prototype.setItem;
    Storage.prototype.setItem=function(k,v){
      write.call(this,k,v);
      if(k!=='muse-conversation'||!JSON.parse(v))return;
      Storage.prototype.setItem=write;
      queueMicrotask(()=>{
        const field=document.querySelector('.muse-ta');
        Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(field,'接着写');
        field.dispatchEvent(new Event('input',{bubbles:true}));
      });
    };
  });
  await box(p).press('Enter');
  await p.locator('.muse-wait').waitFor();
  assert.equal(await box(p).inputValue(),'接着写');
  await box(p).press('Enter');
  await p.locator('.muse-u.queued').getByRole('button',{name:'撤回'}).click();
  assert.equal(await box(p).inputValue(),'接着写');
});
