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
  const node=insert('canvas_nodes',{canvas_id:canvas.id,title,x:i*420,y:0,w:320,h:220,type:'video',data:{file:file.id,mime:file.mime}});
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
},chat:async()=>({text:'先看剪辑要求',candidates:[],edit:{prompt,seconds:2,refs:[0,1]}})};
const request=()=>({id:crypto.randomUUID(),canvas:canvas.id,prompt,seconds:2,optimize:true,sources:files});
const post=(body,path='/api/edits')=>fetch(root+path,{method:'POST',body:JSON.stringify(body)});
async function waitFor(fn){
  for(let i=0;i<100;i++){if(fn())return;await new Promise(r=>setTimeout(r,60));}
  assert.fail('timeout');
}
const record=id=>get('canvas_nodes',id)?.data.edit;

test('断开、无授权、过期来源、越权生成和无效剪点均不提交',async()=>{
  assert.equal((await post(request())).status,409);
  installHost(host);
  allow=false;
  assert.equal((await post(request())).status,409);
  allow=true;
  for(const patch of [{sources:[files[0],files[0]]},{canvas:'other'},{sources:[{...files[0],file:files[1].file}]},{generate:true},{seconds:1.02}])
    assert.equal((await post({...request(),...patch})).status,409);
  const lengths=new Map(files.map(s=>[s.node,24]));
  assert.equal(checkTimeline(request(),{cuts},lengths),48);
  for(const edit of [{end:25},{node:'bad'},{overlap:24},{start:1}]){
    assert.throws(()=>checkTimeline(request(),{cuts:[{...cuts[0],...edit},cuts[1]]},lengths));
  }
  assert.equal(sent.length,0);
});

test('双击一次委托，回读实片、复验与新版单独连线',async()=>{
  const b=request();
  for(const r of await Promise.all([post(b),post(b)]))assert.equal(r.status,200);
  assert.equal(sent.length,1);
  assert.equal(sent[0].rules,readFileSync('../skills/musepot-editor/SKILL.md','utf8').trim());
  assert.equal(sent[0].snapshot.rulesVersion,'1.0.0');
  assert.equal(sent[0].snapshot.rulesHash,digest(Buffer.from(sent[0].rules)));
  assert.match(sent[0].rules,/LV11 关键物体轨迹/);
  assert.doesNotMatch(sent[0].rules,/最后考虑补拍|后镜提示词示例/);
  await waitFor(()=>record(b.id)?.state==='done');
  const previous=record(b.id);
  const tamper=await fetch(root+'/api/t/canvas_nodes/'+b.id,{method:'PATCH',body:JSON.stringify({data:{text:'改写'}})});
  assert.equal(tamper.status,409);
  assert.equal((await post({canvas_id:canvas.id,type:'text',data:{edit:previous}},'/api/t/canvas_nodes')).status,409);
  assert.equal(previous.review.revisions.length,2);
  assert.equal(list('canvas_edges',{to_id:b.id}).length,2);
  assert.equal(list('canvas_edges',{from_id:b.id})[0].to_id,previous.output);
  const saved=get('canvas_nodes',previous.output).data.file;
  assert.equal(get('files',saved).sha256,digest(clip));
  const next={...request(),previous:b.id,optimize:false};
  reply={clip,review:{...result.review,revisions:[{...revisions[1],watched:false}]}};
  await post(next);
  await waitFor(()=>record(next.id)?.state==='sample');
  assert.deepEqual(sent[1].prior,previous.review);
  assert.equal(get('canvas_nodes',previous.output).data.file,saved);
  assert.notEqual(record(next.id).output,previous.output);
  assert.deepEqual(files.map(s=>get('canvas_nodes',s.node).data.file),files.map(s=>s.file));
  assert.equal(list('takes').length,0);
});

test('摘要错误不回写，按原任务恢复不重派',async()=>{
  const b=request();
  reply={clip:first,review:result.review};
  await post(b);
  await waitFor(()=>record(b.id)?.stage==='待核对');
  assert.equal(record(b.id).output,undefined);
  lookup={state:'done',output:result};
  await Promise.all([1,2].map(()=>post({},'/api/edits/'+b.id+'/check')));
  assert.equal(record(b.id).state,'done');
  assert.equal(sent.length,3);
  assert.equal(list('canvas_edges',{from_id:b.id}).length,1);
  reply=result;
});

async function open(t,width,agent=false){
  const p=await browser.newPage({viewport:{width,height:width<768?844:900},hasTouch:width<768,isMobile:width<768,locale:'zh-CN'});
  t.after(()=>p.close());p.setDefaultTimeout(5000);
  await p.goto(root+'/');
  await p.evaluate(v=>localStorage.setItem('muse-open',JSON.stringify(v)),agent);
  await p.goto(root+'/#/canvas/'+canvas.id);await p.reload();
  await p.locator('.node').first().waitFor();
  return p;
}
for(const width of [1280,390,320])test('画布选材与取消 '+width,async t=>{
  const before=sent.length;
  const p=await open(t,width);
  await p.locator('.canvas-add').click();
  await p.getByText('智能剪辑',{exact:true}).filter({visible:true}).last().click();
  const sheet=p.locator('.cut-sheet');
  await sheet.getByText('站台远景',{exact:true}).click();
  await sheet.getByText('加入相连视频').click();
  assert.equal(await sheet.locator('.cut-list input:checked').count(),2);
  await sheet.locator('textarea').fill(prompt);
  await sheet.locator('input[type=number]').fill('2');
  await sheet.locator('input[type=number]').blur();
  assert.ok(await sheet.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
  assert.ok(await sheet.getByText('确认剪辑').isEnabled());
  if(process.env.EDIT_SHOTS&&width!==320)await p.screenshot({path:'../screenshots/'+(width<768?'mobile':'desktop')+'/editing.png',animations:'disabled'});
  await sheet.getByRole('button',{name:'关闭'}).click();
  assert.equal(sent.length,before);
});

test('Agent 提议不派发，用户确认后关页完成，恢复仍可读',async t=>{
  const p=await open(t,1280,true);
  const res=await post({text:prompt,refs:files.map(s=>({kind:'node',id:s.node})),request_id:crypto.randomUUID()},'/api/chat/send');
  const {conversation,messages}=await res.json();
  await waitFor(()=>get('messages',messages.find(m=>m.role==='muse').id).reply?.edit);
  await p.evaluate(id=>localStorage.setItem('muse-conversation',JSON.stringify(id)),conversation.id);
  await p.reload();
  await p.getByText('查看剪辑提议').click();
  assert.equal(await p.locator('.cut-sheet textarea').inputValue(),prompt);
  assert.equal(sent.length,3);
  await p.getByText('确认剪辑').click();
  await waitFor(()=>sent.length===4);
  const id=sent.at(-1).snapshot.id;
  await p.close();
  await waitFor(()=>record(id).state==='done');
  const back=await open(t,390);
  const card=back.locator('[data-node="'+id+'"] .cut-card');
  await card.waitFor();
  await back.locator('.canvas-add').click();
  await back.locator('.menu').getByText('智能剪辑',{exact:true}).click();
  await back.locator('.cut-history summary').click();
  await back.locator('.cut-history button').first().click();
  await back.getByText('剪辑表与审片记录').click();
  assert.match(await back.locator('.cut-review').innerText(),/交换前后镜头并复查/);
  await back.getByText('定位视频').click();
  const output=back.locator('[data-node="'+record(id).output+'"]');
  await output.waitFor();
  await back.waitForFunction(key=>{
    const rect=document.querySelector('[data-node="'+key+'"]').getBoundingClientRect();
    return rect.left<innerWidth&&rect.right>0&&rect.top<innerHeight&&rect.bottom>0;
  },record(id).output);
  assert.equal(sent.length,4);
  assert.equal(list('takes').length,0);
});
