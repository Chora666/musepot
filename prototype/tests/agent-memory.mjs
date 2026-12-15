// MP-088. Local contract tests. No calls to Muse or generation services.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { chromium, webkit } from 'playwright';
process.env.API_PORT='0';
process.env.DATA_DIR=mkdtempSync(join(tmpdir(),'mp-memory-'));
const {server}=await import('../server/index.ts');
const {get,list,insert,update,db}=await import('../server/db.ts');
const {installHost}=await import('../server/production.ts');
const {fixture,seedReference}=await import('./fixture.mjs');
if(!server.listening)await once(server,'listening');
const root='http://127.0.0.1:'+server.address().port;
after(()=>server.close());
await seedReference(root);
const project={page:'project',projectId:'train',buttons:[],lang:'zh'};
const other={...project,projectId:insert('projects',{title:'隔离'}).id};
const post=async(path,body,status=200)=>{
  const response=await fetch(root+'/api/chat/'+path,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
  const result=await response.json();
  assert.equal(response.status,status,JSON.stringify(result.error));return result;
};
const send=(text,conversation_id,context=project,status)=>post('send',{text,conversation_id,context,request_id:crypto.randomUUID()},status);
const memory={narrative:'守夜人',characters:['阿青'],constraints:['无对白'],confirmedDecisions:['黑白'],rejectedOptions:['雨天'],openTasks:['片名'],identifiers:['Q4']};
const reply={text:'收到',candidates:[]};
const checkpoints=conversation_id=>list('messages',{conversation_id}).filter(m=>m.memory);

test('T01 仅推理时普通指导可用，委托缺失不插入空对话',async()=>{
  let seen;
  installHost({...fixture,chat:undefined,answer:async i=>{seen=i;return reply;}});
  await send('如何切换对话');
  assert.equal(seen.agent.modules[0].id,'conversations');
  const result=await send('如何导出项目');
  assert.equal(get('messages',result.messages[1].id).text,'收到');
  const count=list('conversations').length;
  await send('帮我创建分镜',undefined,project,409);
  assert.equal(list('conversations').length,count);
});

test('T02–04 摘要进位、历史查询权限、会话和项目隔离、错误及清空竞态',async()=>{
  let input,lookup,resolve;
  const batches=[];
  let summary=()=>memory;
  const respond=async(i,_,read)=>{input=i;lookup=read;
    if(i.data.text.includes('回忆'))return {...reply,text:JSON.stringify(read({kind:'history',id:'木船'}))};
    return reply;};
  installHost({...fixture,chat:respond,answer:respond,summarize:async b=>{batches.push(b);return summary();}});
  const id=(await send('早期木船'+ '夜'.repeat(6500))).conversation.id;
  await send('秋'.repeat(3700),id);
  assert.equal(batches.length,1);
  assert.equal(checkpoints(id)[0].memory.revision,1);
  assert.ok(batches[0].messages[0].text.includes('木船'));
  await send('继续',id);
  assert.deepEqual(input.data.memory,memory);
  assert.deepEqual(input.data.history,[]);
  await send('回忆原稿',id,other);
  assert.equal(input.data.memory,undefined);
  assert.deepEqual(input.data.history,[]);
  assert.equal(JSON.parse(list('messages',{conversation_id:id}).at(-1).text).items.length,0);
  const foreign=await send('回忆原稿');
  assert.equal(JSON.parse(get('messages',foreign.messages[1].id).text).items.length,0);
  const found=await send('回忆原稿',id);
  assert.match(JSON.parse(get('messages',found.messages[1].id).text).items[0].excerpt,/早期木船/);
  assert.throws(()=>lookup({kind:'history',id:'木船'}));
  summary=()=>({narrative:'invalid'});
  await send('冬'.repeat(6900),id);
  await send('灯'.repeat(3600),id);
  assert.equal(checkpoints(id).length,1);
  const first=checkpoints(id)[0];
  update('messages',first.id,{memory:{...first.memory,tokens:399999}});
  summary=()=>JSON.stringify({...memory,openTasks:[]});
  await send('确定片名',id);
  assert.equal(batches.at(-1).consolidate,true);
  assert.deepEqual(batches.at(-1).previous,memory);
  assert.ok(!JSON.stringify(batches.at(-1).messages).includes('夜'.repeat(6500)));
  assert.equal(checkpoints(id).at(-1).memory.revision,2);
  assert.deepEqual(checkpoints(id).at(-1).memory.summary.openTasks,[]);
  summary=()=>new Promise(r=>resolve=r);
  await send('梅'.repeat(6000),id);
  await send('花'.repeat(5000),id);
  await send('尚在摘要',id);
  assert.equal(batches.length,4);
  const cleared=await post('conversations/'+id+'/clear',{});
  resolve(memory);
  await new Promise(r=>setImmediate(r));
  await send('回忆原稿',id);
  assert.equal(input.data.memory,undefined);
  assert.deepEqual(input.data.history,[]);
  await post('conversations/'+id+'/unclear',cleared);
  assert.equal(checkpoints(id).length,2);
});

test('T03/T04 分页读原文、跨项目和跨会话按 ID 均拒绝，删除中止旧任务读取',async()=>{
  let read,finish;
  installHost({...fixture,chat:async (input,_,lookup)=>{
    read=lookup;
    if(input.data.text==='延迟返回')return new Promise(resolve=>finish=resolve);
    return reply;
  }});
  const first=await send('档案号 A-'+ '甲'.repeat(2400));
  const id=first.conversation.id;
  const foreign=await send('档案号 B',id,other);
  const external=await send('档案号 C');
  for(let i=0;i<5;i++)await send('档案号 '+i,id);
  const task=await send('延迟返回',id);
  assert.equal(read({kind:'history',id:'档案号'}).more,true);
  const last=read({kind:'history',id:'档案号',offset:5});
  assert.equal(last.items.length,1);
  assert.equal(last.items[0].id,first.messages[0].id);
  const detail=message=>read({kind:'historyText',id:message.id,offset:1600});
  assert.deepEqual(detail(first.messages[0]),{excerpt:first.messages[0].text.slice(1600),more:false});
  assert.throws(()=>detail(foreign.messages[0]));
  assert.throws(()=>detail(external.messages[0]));
  assert.throws(()=>read({kind:'history',id:' '}));
  assert.equal((await fetch(root+'/api/t/conversations/'+id,{method:'DELETE'})).status,200);
  assert.throws(()=>detail(first.messages[0]));
  finish(reply);
  await new Promise(r=>setImmediate(r));
  assert.ok(get('messages',task.messages[1].id).deleted_at);
  assert.equal(get('messages',task.messages[1].id).text,'');
});

test('T04 大批量合成原文分段、一次跨越估算里程，模型输入有界',async()=>{
  let consolidations=0,batches=0;
  installHost({...fixture,chat:async input=>{
    assert.ok(input.data.history.reduce((n,m)=>n+m.text.length,0)<=12000);
    return reply;
  },summarize:async b=>{
    batches++;
    if(b.consolidate)consolidations++;
    assert.ok(b.messages.reduce((n,m)=>n+m.text.length,0)<=16000);
    return memory;
  }});
  let id;
  for(let i=0;i<70;i++)id=(await send('风'.repeat(6000),id)).conversation.id;
  assert.equal(consolidations,1);
  assert.equal(batches,35);
  assert.equal(checkpoints(id).at(-1).memory.revision,35);
  assert.equal(list('messages',{conversation_id:id}).length,140);
});

for(const en of [false,true])for(const mobile of [false,true])test('T03/T05 '+(en?'en':'zh')+' '+(mobile?'mobile':'desktop')+' 切换、草稿、原文定位及延迟回写',async t=>{
  const names=en?['Last Train · Final scene','Ticket close-up','Platform ambience','Rain on the window','The conductor’s backstory','Costume palette']:['晚班列车 · 结尾推敲','旧车票的特写','站台环境声','玻璃上的雨痕','列车员的人物小传','雨衣与灯光的配色'];
  const oldest=insert('conversations',{title:(en?'Archive · Initial outline':'存档 · 初版大纲')+(mobile?' II':' I')});
  const offset=Date.now();
  function add(title,days){
    const c=insert('conversations',{title});
    db.prepare('UPDATE conversations SET updated_at=? WHERE id=?').run(offset-days*86400000,c.id);
  }
  db.prepare('UPDATE conversations SET updated_at=?').run(offset-40*86400000);
  for(let i=14;i>0;i--)add((en?'Shot ':'镜头 ')+i,6+i);
  names.slice(1).forEach((title,i)=>add(title,i+1));
  let release;
  installHost({...fixture,answer:undefined,chat:async input=>input.data.text===names[0]?new Promise(r=>release=r):reply});
  const browser=await (mobile?webkit:chromium).launch();
  t.after(()=>browser.close());
  const p=await browser.newPage({locale:en?'en-US':'zh-CN',isMobile:mobile,hasTouch:mobile,viewport:mobile?{width:375,height:812}:{width:1440,height:900}});
  p.setDefaultTimeout(7500);
  await p.goto(root+'/#/projects/train/script?mode=shots&at=shot1');
  await p.waitForLoadState('networkidle');
  if(mobile)await p.locator('.muse-fab').tap();else await p.keyboard.press('m');
  const box=p.locator('.muse-ta'),title=p.locator('.muse-title'),search=p.locator('.mh-search input');
  await box.fill(names[0]);await box.press('Enter');
  await p.locator('.muse-wait').waitFor();
  if(!mobile&&!en){
    const paths=[];
    p.on('request',req=>paths.push(new URL(req.url()).pathname));
    await p.waitForResponse(r=>new URL(r.url()).pathname.startsWith('/api/t/messages/'));
    assert.equal(paths.includes('/api/t/messages'),false);
  }
  await box.fill('Draft A');
  await title.click();
  const rows=p.locator('.mh-row');
  assert.ok(await rows.count()>12);
  assert.equal(await p.locator('.muse-history').evaluate(el=>el.scrollWidth>el.clientWidth+1),false);
  await p.evaluate(async()=>{await document.fonts.ready;await Promise.allSettled([...document.images].map(i=>i.decode()));});
  if(process.env.MEMORY_REFERENCE)await p.screenshot({path:'../screenshots/'+(en?'en/':'')+(mobile?'mobile':'desktop')+'/agent-history.png',animations:'disabled'});
  await search.fill(oldest.title);
  await rows.first().click();
  assert.equal(await box.inputValue(),'');
  await box.fill('Keyword ABC');await box.press('Enter');
  await p.locator('.muse-tx').getByText('收到').waitFor();
  release({text:'Result A',candidates:[]});
  await title.click();await search.fill('Keyword');
  await p.locator('.mh-hit').first().click();
  await p.locator('.muse-b').getByText('Keyword ABC').waitFor();
  assert.equal(await p.getByText('Result A').count(),0);
  await title.click();await rows.filter({hasText:names[0]}).first().click();
  await p.locator('.muse-tx').getByText('Result A').waitFor();
  assert.equal(await box.inputValue(),'Draft A');
  await p.reload();
  await p.locator('.muse-tx').getByText('Result A').waitFor();
  assert.equal(await box.inputValue(),'Draft A');
});
