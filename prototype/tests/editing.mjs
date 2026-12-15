import {fitCanvas} from './navigator.mjs';
import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {once} from 'node:events';
import {mkdtempSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {chromium} from 'playwright';

const dir=mkdtempSync(join(tmpdir(),'musepot-edit-'));
process.env.API_PORT='0';
process.env.DATA_DIR=dir;
const {server}=await import('../server/index.ts');
const {get,list,insert}=await import('../server/db.ts');
const {saveFile,digest}=await import('../server/files.ts');
const {installHost}=await import('../server/production.ts');
const {checkTimeline}=await import('../server/editing.ts');
if(!server.listening)await once(server,'listening');
const root='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch();
after(async()=>{await browser.close();server.close();});
const canvas=insert('canvases',{title:'晚班列车'});
const files=['站台远景','车窗倒影'].map((title,i)=>{
  const path=join(dir,i+'.mp4');
  execFileSync('ffmpeg',['-v','error','-loop','1','-framerate','24','-i','tests/media/'+i+'.jpg','-f','lavfi','-i','sine=frequency='+(440+i*80),
    '-vf','scale=320:180','-pix_fmt','yuv420p','-t','1','-c:v','libx264','-c:a','aac',path]);
  const file=saveFile(readFileSync(path),title+'.mp4','video/mp4');
  const poster=saveFile(readFileSync('tests/media/'+i+'.jpg'),title+'.jpg','image/jpeg');
  const node=insert('canvas_nodes',{canvas_id:canvas.id,title,x:i*420,y:0,w:320,h:220,type:'video',data:{file:file.id,mime:file.mime,reference:{media:'video',file:file.id,poster:poster.id}}});
  return {node:node.id,file:file.id};
});
insert('canvas_edges',{canvas_id:canvas.id,from_id:files[0].node,to_id:files[1].node});
function render(reverse){
  const paths=[join(dir,'0.mp4'),join(dir,'1.mp4')];
  if(reverse)paths.reverse();
  const out=join(dir,'cut'+Number(reverse)+'.mp4');
  execFileSync('ffmpeg',['-v','error','-i',paths[0],'-i',paths[1],'-filter_complex',
    '[0:v][1:v]concat=n=2:v=1:a=0[v];[0:a][1:a]concat=n=2:v=0:a=1[a]','-map','[v]','-map','[a]','-t','2','-c:v','libx264','-c:a','aac',out]);
  return readFileSync(out);
}
const first=render(false),clip=render(true);
const cuts=files.toReversed().map(s=>({node:s.node,start:0,end:24,overlap:0,reason:'方向呼应'}));
const revisions=[{sha256:digest(first),action:'初剪',issues:['开场顺序需要调整'],watched:true,listened:true},
  {sha256:digest(clip),action:'交换前后镜头并复查',issues:[],watched:true,listened:true}];
const result={clip,review:{sha256:digest(clip),cuts,revisions}};
const sent=[];
let allow=true,reply=result,lookup=null;
const prompt='从车窗倒影切到站台，保留列车进站的声音。';
const host={editing:{
  accept:()=>allow,
  async run(input,progress){sent.push(input);progress('审片中');if(!reply)throw Error();return reply;},
  async lookup(){return lookup;}
},chat:async()=>({text:'先看剪辑要求',candidates:[],edit:{prompt,seconds:2,refs:[0,1,2]}})};
const post=(body,path='/api/edits')=>fetch(root+path,{method:'POST',body:JSON.stringify(body)});
async function waitFor(fn){
  for(let i=0;i<100;i++){if(fn())return;await new Promise(r=>setTimeout(r,60));}
  assert.fail('timeout');
}
const record=id=>get('canvas_nodes',id)?.data.edit;

const note=insert('canvas_nodes',{canvas_id:canvas.id,title:'声音设计',type:'text',x:0,y:280,w:300,h:150,data:{text:'保留现场环境声。'}});
function draft(){
  const target=insert('canvas_nodes',{canvas_id:canvas.id,title:'剪辑草稿',x:850,y:0,w:300,h:230,type:'edit',
    data:{editDraft:{prompt,duration:'2',optimize:true}}});
  files.forEach((s,ord)=>insert('canvas_edges',{canvas_id:canvas.id,from_id:s.node,to_id:target.id,ord}));
  return {id:crypto.randomUUID(),target:target.id,canvas:canvas.id,prompt,seconds:2,optimize:true,sources:files,notes:[]};
}
const patch=(id,data)=>fetch(root+'/api/t/canvas_nodes/'+id,{method:'PATCH',body:JSON.stringify({data})});

test('未连接、无授权、过期来源、越权生成和无效剪点均不提交',async()=>{
  const b=draft();
  assert.equal((await post(b)).status,409);
  installHost(host);
  allow=false;
  assert.equal((await post(b)).status,409);
  allow=true;
  for(const delta of [{sources:[files[0],files[0]]},{canvas:'other'},{sources:files.toReversed()},{sources:[files[0]]},
    {sources:[{...files[0],file:files[1].file}]},{generate:true},{seconds:1.02},{notes:[{node:note.id,text:'未连线'}]}])
    assert.equal((await post({...b,...delta})).status,409);
  const lengths=new Map(files.map(s=>[s.node,24]));
  assert.equal(checkTimeline(b,{cuts},lengths),48);
  for(const edit of [{end:25},{node:'bad'},{overlap:24},{start:1}]){
    assert.throws(()=>checkTimeline(b,{cuts:[{...cuts[0],...edit},cuts[1]]},lengths));
  }
  assert.equal(sent.length,0);
});

test('双击一次委托，同卡回写、保留原片与旧版，成片可接到下个剪辑',async()=>{
  const b=draft(),id=b.target;
  const before=list('canvas_nodes').length;
  for(const r of await Promise.all([post(b),post(b)]))assert.equal(r.status,200);
  assert.equal(sent.length,1);
  assert.equal(sent[0].rules,readFileSync('../skills/musepot-editor/SKILL.md','utf8').trim());
  assert.equal(sent[0].snapshot.rulesHash,digest(Buffer.from(sent[0].rules)));
  assert.match(sent[0].rules,/LV11 关键物体轨迹/);
  assert.doesNotMatch(sent[0].rules,/最后考虑补拍|后镜提示词示例/);
  await waitFor(()=>record(id)?.state==='done');
  const previous=record(id),saved=previous.file;
  assert.equal((await patch(id,{text:'改写'})).status,409);
  assert.equal((await post({canvas_id:canvas.id,type:'text',data:{edit:previous}},'/api/t/canvas_nodes')).status,409);
  assert.equal(previous.review.revisions.length,2);
  assert.equal(list('canvas_edges',{to_id:id}).length,2);
  assert.equal(list('canvas_nodes').length,before);
  assert.equal(get('files',saved).sha256,digest(clip));
  const original=get('canvas_nodes',id).data;
  assert.equal((await patch(id,{...original,editDraft:{...original.editDraft,optimize:false}})).status,200);
  const next={...b,id:crypto.randomUUID(),previous:b.id,optimize:false};
  reply={clip,review:{...result.review,revisions:[{...revisions[1],watched:false}]}};
  assert.equal((await post(next)).status,200);
  await waitFor(()=>record(id).state==='sample');
  assert.deepEqual(sent[1].prior,previous.review);
  assert.equal(get('canvas_nodes',id).data.editHistory[0].file,saved);
  assert.equal(get('canvas_nodes',id).data.file,record(id).file);
  assert.equal((await post(b)).status,200);
  const downstream=draft().target;
  const link=from_id=>post({canvas_id:canvas.id,from_id,to_id:downstream,kind:'ref'},'/api/t/canvas_edges');
  assert.equal((await link(id)).status,200);
  assert.equal((await link(draft().target)).status,409);
  assert.deepEqual(files.map(s=>get('canvas_nodes',s.node).data.file),files.map(s=>s.file));
  assert.equal(sent.length,2);
  assert.equal(list('takes').length,0);
});

test('摘要错误不回写，按原任务恢复不重派',async()=>{
  const b=draft();
  reply={clip:first,review:result.review};
  await post(b);
  await waitFor(()=>record(b.target)?.stage==='待核对');
  assert.equal(record(b.target).file,undefined);
  lookup={state:'done',output:result};
  await Promise.all([1,2].map(()=>post({},'/api/edits/'+b.target+'/check')));
  assert.equal(record(b.target).state,'done');
  assert.equal(sent.length,3);
  assert.equal(list('canvas_edges',{from_id:b.target}).length,0);
  reply=result;
});

const {recycle}=await import('../server/recovery.ts');
async function open(t,width,agent=false){
  const p=await browser.newPage({viewport:{width,height:width<768?844:900},hasTouch:width<768,isMobile:width<768,locale:'zh-CN'});
  t.after(()=>p.close());p.setDefaultTimeout(5000);
  await p.goto(root+'/');
  await p.evaluate(v=>localStorage.setItem('muse-open',JSON.stringify(v)),agent);
  await p.goto(root+'/#/canvas/'+canvas.id);await p.reload();
  await p.locator('.node').first().waitFor();
  return p;
}
for(const width of [1280,390,320])test('先建剪辑节点、连接、重排、取消并恢复 '+width,async t=>{
  for(const n of list('canvas_nodes',{type:'edit'}))recycle('canvas_nodes',n.id);
  const before=sent.length;
  const p=await open(t,width);
  const press=loc=>width<768?loc.tap():loc.click();
  await press(p.locator('.canvas-add'));
  await press(p.locator('.menu').getByText('剪辑节点',{exact:true}));
  const panel=p.locator('.node-composer');
  const field=panel.getByLabel('剪辑要求');
  await field.waitFor();
  assert.equal(await p.locator('.cut-sheet').count(),0);
  const id=await p.locator('.node.sel').getAttribute('data-node');
  assert.equal(get('canvas_nodes',id).type,'edit');
  assert.ok(await panel.getByText('开始剪辑').isDisabled());
  for(const [i,title] of ['站台远景','车窗倒影','声音设计'].entries()){
    await press(panel.getByLabel('添加节点参考'));
    await press(p.locator('.v-dialog').getByText(title,{exact:true}).first());
    await panel.locator('.rail-cell').nth(i).waitFor();
  }
  await panel.locator('.rail-item').first().press('ArrowRight');
  await waitFor(()=>list('canvas_edges',{to_id:id}).find(e=>e.ord===0)?.from_id===files[1].node);
  await field.fill(prompt);
  await panel.getByLabel('成片秒数').fill('2');
  await panel.getByLabel('成片秒数').blur();
  await field.blur();
  await waitFor(()=>get('canvas_nodes',id).data.editDraft.duration==='2');
  assert.ok(await panel.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  assert.ok(await panel.getByText('开始剪辑').isEnabled());
  assert.ok(await p.locator('.toast').getByText('已连线').count()<=1);
  if(process.env.EDIT_SHOTS&&width!==320)await p.locator('.toast').first().waitFor({state:'hidden',timeout:8500});
  if(process.env.EDIT_SHOTS&&width!==320)await p.screenshot({path:'../screenshots/'+(width<768?'mobile':'desktop')+'/editing.png',animations:'disabled'});
  await press(panel.getByText('开始剪辑'));
  const sheet=p.locator('.cut-sheet');
  await sheet.getByText('保留现场环境声。',{exact:false}).waitFor();
  await press(sheet.getByRole('button',{name:'关闭'}));
  await p.reload();
  await field.waitFor();
  assert.equal(await field.inputValue(),prompt);
  assert.equal(await panel.locator('.rail-cell').count(),3);
  await press(panel.locator('.rail-item').last());
  await press(p.locator('.menu').getByText('移除',{exact:true}));
  await waitFor(()=>list('canvas_edges',{to_id:id}).length===2);
  assert.equal(sent.length,before);
});

test('Agent 选卡快捷操作先落草稿，过期来源事务回滚',async t=>{
  const p=await open(t,1280,true);
  await fitCanvas(p);
  await p.locator('[data-node="'+files[0].node+'"] .node-caption').click();
  await p.locator('.muse-ta').fill(prompt);
  await p.locator('.muse-tools').getByText('新建剪辑节点').click();
  assert.equal(await p.locator('.node-composer').getByLabel('剪辑要求').inputValue(),prompt);
  assert.equal(await p.locator('.rail-cell').count(),1);
  const id=await p.locator('.node.sel').getAttribute('data-node');
  const source=get('canvas_nodes',files[0].node);
  assert.ok(get('canvas_nodes',id).x>=source.x+source.w+96);
  assert.deepEqual(list('canvas_edges',{to_id:id}).map(e=>e.from_id),[source.id]);
  assert.ok(await p.locator('.node.sel .port-right').isDisabled());
  const before=list('canvas_nodes').length;
  const r=await post({from:files[0].node,inputs:[{id:files[0].node},{id:note.id,version:0}],node:get('canvas_nodes',id)},'/api/canvas/'+canvas.id+'/extend');
  assert.equal(r.status,409);
  assert.equal(list('canvas_nodes').length,before);
  assert.equal(sent.length,3);
});

test('Agent 提议连视频和文本，确认后关页完成，恢复仍可读',async t=>{
  const p=await open(t,1280,true);
  const res=await post({text:prompt,refs:[...files.map(s=>({kind:'node',id:s.node})),{kind:'node',id:note.id}],request_id:crypto.randomUUID()},'/api/chat/send');
  const {conversation,messages}=await res.json();
  await waitFor(()=>get('messages',messages.find(m=>m.role==='muse').id).reply?.edit);
  await p.evaluate(id=>localStorage.setItem('muse-conversation',JSON.stringify(id)),conversation.id);
  await p.reload();
  await p.getByText('创建剪辑节点').click();
  const panel=p.locator('.node-composer');
  assert.equal(await panel.getByLabel('剪辑要求').inputValue(),prompt);
  assert.equal(await panel.getByLabel('成片秒数').inputValue(),'2');
  assert.equal(await panel.locator('.rail-cell').count(),3);
  assert.equal(sent.length,3);
  await panel.getByText('开始剪辑').click();
  await p.getByRole('button',{name:'确认剪辑'}).click();
  await waitFor(()=>sent.length===4);
  const {target:id,notes}=sent.at(-1).snapshot;
  assert.equal(notes[0].text,note.data.text);
  const target=get('canvas_nodes',id);
  const sources=[...files.map(s=>s.node),note.id];
  assert.deepEqual(list('canvas_edges',{to_id:id}).sort((a,b)=>a.ord-b.ord).map(e=>e.from_id),sources);
  for(const key of sources){
    const src=get('canvas_nodes',key);
    assert.ok(target.x>=src.x+src.w+96);
  }
  await p.close();
  await waitFor(()=>record(id).state==='done');
  const back=await open(t,390);
  const output=back.locator('[data-node="'+id+'"]');
  await output.locator('.card-download').waitFor({state:'attached'});
  await back.locator('.canvas-add').click();
  await back.locator('.menu').getByText('剪辑记录',{exact:true}).click();
  await back.locator('.cut-review > summary').first().click();
  await back.getByText('剪辑表与审片记录').first().click();
  assert.match(await back.locator('.cut-review').first().innerText(),/交换前后镜头并复查/);
  await back.getByText('定位节点').first().click();
  await back.waitForFunction(key=>{
    const rect=document.querySelector('[data-node="'+key+'"]').getBoundingClientRect();
    return rect.left<innerWidth&&rect.right>0&&rect.top<innerHeight&&rect.bottom>0;
  },id);
  assert.equal(sent.length,4);
  assert.equal(list('takes').length,0);
});
