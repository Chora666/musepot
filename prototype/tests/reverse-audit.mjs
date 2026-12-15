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
const stills=(await api('t/takes')).filter(t=>t.file&&!t.spec.video);
const link=(c,a,b)=>api('t/canvas_edges',{canvas_id:c,from_id:a.id,to_id:b.id,kind:'ref',ord:0});
const submit=async p=>{
  await p.locator('.run-generation').click();
  await btn(p.locator('.v-dialog'),'确认生成').click();
  await p.locator('.v-dialog').waitFor({state:'hidden'});
};
const capture=(p,id)=>process.env.CAPTURE_R16?p.screenshot({path:'checks/'+id+'-'+p.viewportSize().width+'.png'}):undefined;
const focused=async(t,c,node,w=1280)=>{const p=await page(t,w,'/canvas/'+c+'?focus='+node.id);await btn(p,'参数').click();return p};
for(const w of [1280,390])test('A01 参考上传期间点击生成 '+w,async t=>{
 const c=await board(),a=await make(c,'测试图','image',0,0,{mode:'t2i',prompt:'雨后光影'}),p=await focused(t,c,a,w);
 let resume;const hold=new Promise(r=>resume=r);
 await p.route('**/api/files?name=*',async r=>{await hold;await r.continue()});
 const pick=p.waitForEvent('filechooser');await btn(p,'上传参考').click();const upload=p.waitForRequest('**/api/files?name=*');
 await (await pick).setFiles('tests/media/0.jpg');await upload;
 try{
 await p.locator('.run-generation').click();await p.waitForTimeout(600);
 assert.equal(await p.locator('.v-dialog').count(),0);
 }finally{resume()}
 await p.locator('.rail-item').waitFor({state:'attached'});await p.waitForTimeout(800);
 await p.locator('.v-dialog .v-ref').waitFor();
 await capture(p,'A01');
 await btn(p,'确认生成').click();await p.locator('.v-dialog').waitFor({state:'hidden'});
 assert.equal((await api('t/takes')).find(r=>r.node_id===a.id).spec.refs.length,1);
});


test('A02 预连空上游后补文件',async t=>{
 const c=await board(),a=await make(c,'先连的空图','image',0,0,{mode:'t2i'}),b=await make(c,'原有素材','image',0,300,{file:stills[1].file}),f=await make(c,'视频','video',450,0,{mode:'t2v',prompt:'镜头聚焦'});
 await link(c,a,f);await api('t/canvas_edges',{canvas_id:c,from_id:b.id,to_id:f.id,kind:'ref',ord:1});
 const p=await focused(t,c,f);
 await p.locator('.rail-item').getByText('@图片1',{exact:true}).click();await btn(p,'插入 @图片1').click();await p.waitForTimeout(900);
 assert.match((await api('t/canvas_nodes/'+f.id)).data.prompt,/@图片1/);
 const q=await focused(t,c,a);const pick=q.waitForEvent('filechooser');await btn(q,'上传图片').click();await (await pick).setFiles('tests/media/0.jpg');await q.locator('.rail-item').waitFor();
 const input=await api('gen/preview/'+f.id);assert.match(input.userPrompt,/@图片2/);
 assert.equal(input.references.find(r=>r.ref.mention==='@图片2').ref.file,stills[1].file);
});

test('A03 固定或跟随',async t=>{
 const c=await board(),a=await make(c,'有原件的卡','image',0,0,{mode:'t2i',prompt:'夜景',file:stills[0].file,mime:'image/jpeg'}),b=await make(c,'下游','image',450,0,{mode:'t2i',prompt:'雪景'});
 const p=await focused(t,c,b);await btn(p,'添加节点参考').click();
 const row=p.locator('.v-import').filter({hasText:'有原件的卡'});assert.match(await row.innerText(),/跟随/);await row.click();await p.locator('.rail-item').waitFor();
 const read=async()=> (await api('gen/preview/'+b.id)).references[0].ref.file;
 assert.equal(await read(),stills[0].file);
 const q=await focused(t,c,a);await submit(q);await q.locator('[data-node="'+a.id+'"] .output-thumb').waitFor({timeout:10000});
 const out=(await api('t/takes')).find(r=>r.node_id===a.id);
 assert.equal(await read(),out.file);
});

for(const width of [1280,390,320])test('A04 跨类型接线 '+width,async t=>{
 const c=await board(),a=await make(c,'图','image',0,0,{mode:'t2i',prompt:'夜景'});
 const task=await api('takes/render',{id:crypto.randomUUID(),shot:stills[0].shot_id,spec:{...stills[0].spec,video:true,seconds:1}});
 let file;for(let i=0;i<80&&!file;i++){await new Promise(r=>setTimeout(r,150));file=(await api('t/takes/'+task.id)).file}
 const v=await make(c,'视频原件','video',0,500,{file,mime:'video/mp4'});
 await link(c,v,a);await api('gen/preview/'+a.id,null,400);
 const p=await focused(t,c,a,width);await btn(p,'上传图片').waitFor();
 assert.ok(await p.locator('.composer-controls').evaluate(el=>el.scrollWidth<=el.clientWidth+1&&!el.innerText.includes('无参考')));
 assert.ok((await btn(p,'切换为视频').boundingBox()).width>60);
 await capture(p,'A04');
 assert.equal(await btn(p,'图片生成').getAttribute('aria-pressed'),'true');
 await btn(p,'切换为视频').click();await btn(p,'上传视频').waitFor();
 await p.locator('.run-generation').click();await p.locator('.v-dialog').waitFor();
 assert.equal((await api('gen/preview/'+a.id)).mode,'omni_ref');
});

test('A05 保留手写编号且无首尾帧入口',async t=>{
 const c=await board(),a=await make(c,'图片甲','image',0,0,{file:stills[0].file}),b=await make(c,'视频乙','video',450,0,{mode:'t2v',prompt:'跟随@图片1'});
 await link(c,a,b);const p=await focused(t,c,b);assert.equal((await api('gen/preview/'+b.id)).mode,'omni_ref');
 await p.locator('.rail-item').click();assert.equal(await p.getByText(/首帧|尾帧/).count(),0);
 const n=await api('gen/preview/'+b.id);assert.equal(n.mode,'omni_ref');assert.equal(n.userPrompt,'跟随@图片1');
 assert.equal(n.references[0].ref.file,stills[0].file);
});

test('A06 旧模式可以继续加第三张普通参考',async t=>{
 const c=await board(),b=await make(c,'下游','video',450,0,{mode:'first_last',prompt:'雪景'});
 for(const [i,kind] of ['ref','ref','ref'].entries()){
 const a=await make(c,'素材'+i,'image',0,300*i,{file:stills[i].file});
 if(i<2)await api('t/canvas_edges',{canvas_id:c,from_id:a.id,to_id:b.id,kind,ord:i});
 }
 const p=await focused(t,c,b);await btn(p,'添加节点参考').click();
 const row=p.locator('.v-import').filter({hasText:'素材2'}); assert.equal(await row.count(),1);
 assert.equal(await btn(p,'上传参考').isDisabled(),false);
 const extra=(await api('t/canvas_nodes?canvas_id='+c)).find(n=>n.title==='素材2');
 await api('t/canvas_edges',{canvas_id:c,from_id:extra.id,to_id:b.id,kind:'ref',ord:2});
 assert.deepEqual((await api('gen/preview/'+b.id)).references.map(r=>r.role),['ref','ref','ref']);
});

test('A07 服务端拒绝无效目标和错误用途',async()=>{
 const c=await board(),a=await make(c,'图','image',0,0,{file:stills[0].file});
 for(const [type,data] of [['text',{}],['image',{file:stills[1].file,sourceTaskId:stills[1].id}],['video',{mode:'t2v'}]]){
   const b=await make(c,'目标',type,420,0,data);
   await api('t/canvas_edges',{canvas_id:c,from_id:a.id,to_id:b.id,kind:type==='video'?'first':'ref',ord:0},409);
 }
 assert.equal((await api('t/canvas_edges?canvas_id='+c)).length,0);
});

test('A08 孤立归属',async t=>{
 const c=await board(),a=await make(c,'有结果的卡','image',0,0,{mode:'t2i',prompt:'夜景'});
 const p=await focused(t,c,a);await submit(p);await p.locator('.output-thumb').waitFor({timeout:10000});
 const out=(await api('t/takes')).find(r=>r.node_id===a.id);
 const shot=await api('t/shots',{project_id:'train',visual:'甲',sort:8});await api('takes/adopt',{shot:shot.id,take:out.id,previous:null});await api('t/shots/'+shot.id,null,200,'DELETE');
 await p.reload();await btn(p,'查看结果').first().click();await p.locator('.v-dialog').waitFor();await p.waitForTimeout(500);
 const select=p.getByLabel('回填镜头');
 assert.equal(await select.inputValue(),'');assert.ok(await btn(p,'设为分镜成片').isDisabled());
 const next=await api('t/shots',{project_id:'train',visual:'乙',sort:9});
 const {undoId}=await api('takes/adopt',{shot:next.id,take:out.id,previous:null});
 assert.equal((await api('t/takes/'+out.id)).shot_id,next.id);
 await api('takes/adopt',{shot:next.id,take:null,previous:out.id,undoId});
 assert.equal((await api('t/takes/'+out.id)).shot_id,shot.id);
 await api('t/shots/'+shot.id+'/restore',{});
 assert.equal((await api('t/shots/'+shot.id)).chosen,out.id);
 await api('takes/adopt',{shot:next.id,take:out.id,previous:null},409);
});

for(const width of [1280,390])test('A09 缺文件的备份 '+width,async t=>{
 const c=await board(),id='abcde12345'+width,file='missing123456';
 await api('import.json',{format:'musepot',tables:{canvas_nodes:[{id,canvas_id:c,title:'无附件',type:'video',x:0,y:0,w:300,h:230,data:{mode:'t2v',file,mime:'video/mp4'}}]}});
 const b=await make(c,'下游','video',450,0,{mode:'t2v',prompt:'雪景'});await link(c,{id},b);
 const p=await focused(t,c,{id},width);const card=p.locator('[data-node="'+id+'"]');
 await card.getByText('附件缺失').waitFor();
 await capture(p,'A09');
 assert.equal(await btn(card,'播放视频').count(),0);
 assert.equal(await card.locator('.card-download').count(),0);
 await api('gen/preview/'+b.id,null,409);
});

for(const [start,end,type] of [['t2i','视频','video'],['t2v','图片','image']])test('A10 快速生成核对时切换到'+end,async t=>{
 const c=await board(),p=await page(t,1280,'/canvas/'+c);await btn(p,'添加节点').click();await btn(p,'快速生成').click();
 await p.locator('.quick-gen select').first().selectOption(start);await p.getByLabel('快速提示词').fill('云');await btn(p.locator('.quick-gen'),'生成').click();const dlg=p.locator('.v-dialog');
 await btn(dlg,'返回修改').click();await dlg.getByLabel('类型',{exact:true}).selectOption(end);
 if(type==='video')await dlg.getByLabel('秒',{exact:true}).fill('2');
 await btn(dlg,'核对参数').click();await btn(dlg,'确认生成').click();await dlg.waitFor({state:'hidden'});
 const node=(await api('t/canvas_nodes?canvas_id='+c))[0];assert.equal(node.type,type);assert.equal(node.title,end+' 1');
});

test('A11 版本打开后互斥播放',async t=>{
 const c=await board(),a=await make(c,'第一段','video',0,0,{mode:'t2v',prompt:'雨后',params:{duration:6}}),b=await make(c,'第二段','video',450,0,{mode:'t2v',prompt:'夜景',params:{duration:4}});
 for(const item of [a,b]){const p=await focused(t,c,item);await submit(p);await p.locator('[data-node="'+item.id+'"] .output-thumb').waitFor({timeout:15000});await p.close()}
 const q=await page(t,1280,'/canvas/'+c);await q.keyboard.press('f');const el=n=>q.locator('[data-node="'+n.id+'"]');
 await btn(el(a),'播放视频').click();await q.waitForFunction(()=>document.querySelector('.node video')?.currentTime>0.1);
 await btn(el(b),'查看结果').click();await q.waitForFunction(()=>document.querySelector('.v-screen video')?.currentTime>0.1);
 assert.equal(await q.locator('video').evaluateAll(v=>v.filter(x=>!x.paused).length),1);
 assert.equal(await el(a).locator('video').evaluate(v=>v.paused),true);
});

test('B01 输入顺序和卡面跟随',async t=>{
 const c=await board(),a=await make(c,'A','image',0,0,{file:stills[0].file}),b=await make(c,'B','image',0,300,{file:stills[1].file}),f=await make(c,'跟随','image',450,0,{mode:'t2i',prompt:'雪景'}),down=await make(c,'下游','image',900,0,{mode:'t2i',prompt:'夜景'});
 await link(c,a,f);await api('t/canvas_edges',{canvas_id:c,from_id:b.id,to_id:f.id,kind:'ref',ord:1});await link(c,f,down);
 const p=await focused(t,c,f);const rail=p.locator('.rail-item');await rail.first().focus();await rail.first().press('ArrowRight');await p.waitForTimeout(600);
 assert.deepEqual((await api('gen/preview/'+f.id)).references.map(r=>r.name),['B','A']);
 assert.equal((await api('gen/preview/'+down.id)).references[0].ref.file,stills[1].file);
 assert.equal(await p.locator('.node.sel .generation-image').getAttribute('src'),'/api/files/'+stills[1].file);
});

for(const uploaded of [false,true])test('B02 复制方案保留原始输入 '+uploaded,async t=>{
 const c=await board(),original=uploaded?{file:stills[1].file,mime:'image/jpeg'}:{};
 const a=await make(c,'测试卡','image',0,0,{...original,mode:'t2i',prompt:'夜景',params:{aspect:'16:9'}});
 const ref=await make(c,'参考','image',420,0,{file:stills[0].file});
 await link(c,ref,a);
 const p=await focused(t,c,a);await submit(p);
 await p.locator('[data-node="'+a.id+'"] .output-thumb').waitFor({timeout:10000});
 const out=(await api('t/takes')).find(r=>r.node_id===a.id);
 const copy=await api('canvas/'+a.id+'/duplicate',{});
 assert.equal(copy.data.prompt,'夜景');assert.equal(copy.data.file,original.file);
 assert.notEqual(copy.data.file,out.file);assert.equal(copy.data.refs[0].file,stills[0].file);
 assert.equal(copy.data.params.aspect,'16:9');
 assert.equal((await api('t/takes?node_id='+copy.id)).length,0);
 assert.equal((await api('t/canvas_edges?to_id='+copy.id)).length,0);
});

for(const width of [1280,390])test('B03 四图整组居中及避让 '+width,async t=>{
 const c=await board(),p=await page(t,width,'/canvas/'+c);
 const area=await p.locator('.canvas-wrap').boundingBox();
 const x=area.x+area.width*(width>600?0.65:0.5),y=area.y+area.height/2;
 const [cx,cy]=await p.locator('.canvas-layer').evaluate((el,[x,y])=>{
   const r=el.getBoundingClientRect(),z=new DOMMatrix(getComputedStyle(el).transform).a;
   return [(x-r.x)/z,(y-r.y)/z];
 },[x,y]);
 if(width>600)await p.mouse.click(x,y,{button:'right'});else await p.locator('.canvas-add').tap();
 const pick=p.waitForEvent('filechooser');await btn(p,'批量导入').click();
 await (await pick).setFiles([0,1,2,3].map(i=>'tests/media/'+i+'.jpg'));
 await p.locator('.node').nth(3).waitFor();
 const nodes=await api('t/canvas_nodes?canvas_id='+c);
 const center=(key,size)=>(Math.min(...nodes.map(n=>n[key]))+Math.max(...nodes.map(n=>n[key]+n[size])))/2;
 assert.ok(Math.abs(center('x','w')-cx)<1&&Math.abs(center('y','h')-cy)<1);
 await p.waitForTimeout(500);
 await capture(p,'B03');
 await p.locator('.canvas-add').click();
 const more=p.waitForEvent('filechooser');await btn(p,'批量导入').click();
 await (await more).setFiles(['tests/media/0.jpg','tests/media/1.jpg']);
 await p.locator('.node').nth(5).waitFor();
 const all=await api('t/canvas_nodes?canvas_id='+c);
 for(const a of all)for(const b of all)if(a.id!==b.id)
   assert.ok(a.x+a.w<=b.x||b.x+b.w<=a.x||a.y+a.h<=b.y||b.y+b.h<=a.y);
});

test('A01 慢上传失败保留新输入并中止核对',async t=>{
 const c=await board(),a=await make(c,'测试图','image',0,0,{mode:'t2i',prompt:'雨后'}),p=await focused(t,c,a);
 const gate=Promise.withResolvers();
 await p.route('**/api/files?name=*',async r=>{await gate.promise;await r.fulfill({status:409,json:{error:'上传失败'}})});
 const pick=p.waitForEvent('filechooser');await btn(p,'上传参考').click();
 const request=p.waitForRequest('**/api/files?name=*');
 await (await pick).setFiles('tests/media/0.jpg');await request;
 await p.locator('.composer-text').fill('保留输入');await p.locator('.run-generation').click();
 gate.resolve();await p.waitForTimeout(900);
 assert.equal(await p.locator('.v-dialog').count(),0);
 assert.equal(await p.locator('.composer-text').inputValue(),'保留输入');
 assert.equal((await api('t/takes?node_id='+a.id)).length,0);
});
test('A07 批量更新也不能绕开目标校验',async()=>{
 const c=await board(),a=await make(c,'甲','image',0),b=await make(c,'乙','video',400),n=await make(c,'丙','text',800);
 const edge=await link(c,a,b);
 await api('t/canvas_edges/batch',{ids:[edge.id],patch:{to_id:n.id}},409);
 assert.equal((await api('t/canvas_edges/'+edge.id)).to_id,b.id);
});
test('B01 A09 跟随跳过首个缺附件的上游',async()=>{
 const c=await board(),a=await make(c,'无附件','image',0,0,{file:'missing123456'}),b=await make(c,'有效','image',0,300,{file:stills[1].file});
 const f=await make(c,'中继','image',420),d=await make(c,'下游','video',880,0,{mode:'t2v',prompt:'街道'});
 await link(c,a,f);await api('t/canvas_edges',{canvas_id:c,from_id:b.id,to_id:f.id,kind:'ref',ord:1});await link(c,f,d);
 assert.equal((await api('gen/preview/'+d.id)).references[0].ref.file,stills[1].file);
});
