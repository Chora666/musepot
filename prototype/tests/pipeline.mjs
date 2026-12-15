import assert from 'node:assert/strict';
import {test,after} from 'node:test';
import {mkdtempSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {setTimeout as delay} from 'node:timers/promises';
import {chromium} from 'playwright';
import * as input from '../shared/canvasInputs.ts';

process.env.DATA_DIR=mkdtempSync(join(tmpdir(),'musepot-pipeline-'));
process.env.API_PORT='0';
delete process.env.GEN_WEBHOOK_URL;
const {legacyShot}=await import('./fixture.mjs');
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
const make=(c,type,data,x=0,y=0)=>api('t/canvas_nodes',{type,canvas_id:c,title:type,x,y,w:300,h:230,data});
const gen=(c,mode='t2v',extra={})=>make(c,'generate',{mode,prompt:'雨后',...extra},430);
const link=(a,b,kind='ref',ord=0,status)=>api('t/canvas_edges',{canvas_id:a.canvas_id,from_id:a.id,to_id:b.id,kind,ord},status);
const preview=(n,status)=>api('gen/preview/'+n.id,null,status);
const refs=async n=>(await preview(n)).references.map(r=>r.ref);
const remove=(table,id)=>api('t/'+table+'/'+id,null,200,'DELETE');
const expand=(n,index)=>api('canvas/'+n.id+'/expand',{index,ref:n.data.refs[index]});
const get=n=>api('t/canvas_nodes/'+n.id);
const [A,B,C]=await api('t/takes');
const pic=(c,t=A,y=0)=>make(c,'image',{file:t.file},0,y);
const ref=(t,use='人物')=>({name:use,use,file:t.file,media:'image'});
const btn=(p,name)=>p.getByRole('button',{name,exact:true});
const card=(p,n)=>p.locator('[data-node="'+n.id+'"]');
async function open(t,n){
  const p=await browser.newPage({viewport:{width:1440,height:920},locale:'zh-CN'});
  t.after(()=>p.close());p.setDefaultTimeout(5200);
  await p.goto(root+'/#/canvas/'+n.canvas_id+'?focus='+n.id);
  await card(p,n).waitFor();await p.waitForLoadState('networkidle');
  return p;
}
async function wait(id){
  for(let i=0;i<120;i++){
    const task=await api('t/takes/'+id);
    if(task.status!=='running')return task;
    await delay(100);
  }
  throw Error('未完成');
}
const confirm=async p=>{
  const submitted=p.waitForRequest('**/api/takes/render');
  await btn(p.locator('.v-dialog'),'确认生成').click();
  return wait((await submitted).postDataJSON().id);
};

test('D48 混排拒绝重复位置与过期快照，不写入局部顺序',async()=>{
  const c=await board(),refs=[ref(A),ref(B,'环境')],node=await gen(c,'omni_ref',{refs});
  const a=await link(await pic(c,C),node),b=await link(await make(c,'text',{text:'夜景'}),node,'ref',1);
  const before=[a.id,b.id],after=[b.id,a.id],path='canvas/'+node.id+'/inputs';
  await api(path,{before,after,refs,slots:[0,0]},409);
  await api(path,{before,after,refs:[...refs].reverse(),slots:[1,3]},409);
  assert.deepEqual((await get(node)).data.refs,refs);
  assert.equal((await api('t/canvas_edges/'+b.id)).ord,1);
});

test('D46 原子改接校验目标、迁移用途、还原手写引用并拒绝过期撤销',async()=>{
  const c=await board(),a=await pic(c),b=await pic(c,B);
  const old=await gen(c,'omni_ref'),next=await gen(c,'omni_ref',{refs:[ref(A)]});
  const edge=await link(a,old);await link(b,old,'ref',1);
  await api('t/canvas_nodes/'+old.id,{data:{...old.data,prompt:'@图片1 和 @图片2'}},200,'PATCH');
  const path='canvas/'+edge.id+'/retarget';
  const move=(to,status=200)=>api(path,{before:old.id,to:to.id,version:edge.updated_at},status);
  await move(a,409);await move(await gen(await board()),409);
  assert.equal((await get(old)).data.prompt,'@图片1 和 @图片2');
  const {undoId}=await move(next);
  assert.equal((await get(old)).data.prompt,' 和 @图片1');
  assert.equal((await get(next)).data.refs.length,0);
  assert.equal((await api('t/canvas_edges/'+edge.id)).reference.use,'人物');
  await move(old,409);
  await api(path,{undoId});
  assert.equal((await get(old)).data.prompt,'@图片1 和 @图片2');
  assert.deepEqual((await get(next)).data.refs,[ref(A)]);
  await api(path,{undoId},409);
  const frame=await gen(c,'first_last');
  const again=await api(path,{before:old.id,to:frame.id,version:(await api('t/canvas_edges/'+edge.id)).updated_at});
  assert.equal((await api('t/canvas_edges/'+edge.id)).kind,'ref');
  await api('t/canvas_nodes/'+old.id,{data:{...old.data,prompt:'新稿'}},200,'PATCH');
  await api(path,{undoId:again.undoId},409);
  assert.equal((await get(old)).data.prompt,'新稿');
});

test('D02 完整标签与调序、移除的绑定',async()=>{
  assert.equal(input.withMentions('参考@视频10',[{mention:'@视频1'}]),'@视频1\n参考@视频10');
  const c=await board(),n=await gen(c,'t2v',{prompt:'保留@图片1的衣服'});
  const a=await link(await pic(c),n),b=await link(await pic(c,B),n,'ref',1);
  await api('canvas/'+n.id+'/inputs',{before:[a.id,b.id],after:[b.id,a.id]});
  assert.equal((await preview(n)).userPrompt,'保留@图片2的衣服');
  await remove('canvas_edges',b.id);
  assert.equal((await preview(n)).userPrompt,'保留@图片1的衣服');
});

test('D04 同文件不同用途和断线',async()=>{
  const c=await board(),n=await gen(c,'t2v',{refs:[ref(A),ref(A,'服装')]});
  await expand(n,0);
  assert.deepEqual((await refs(n)).map(r=>r.use),['人物','服装']);
  const m=await gen(c,'t2v',{refs:[ref(B)]});
  const edge=await link(await pic(c,B),m);
  assert.equal((await refs(m)).length,1);
  await remove('canvas_edges',edge.id);
  assert.equal((await refs(m)).length,0);
});

test('D07 展开保序，旧帧转为普通参考',async()=>{
  const c=await board(),n=await gen(c,'t2v',{refs:[ref(A),ref(B),ref(C)]});
  await expand(n,1);
  assert.deepEqual((await refs(n)).map(r=>r.file),[A.file,B.file,C.file]);
  await expand(await get(n),0);
  assert.deepEqual((await refs(n)).map(r=>r.file),[A.file,B.file,C.file]);
  const m=await gen(c,'first_last',{refs:[{...ref(B,'首帧'),role:'first'}]});
  await expand(m,0);assert.equal((await refs(m))[0].role,'ref');
});

test('D23 空文本不占参考',async()=>{
  const c=await board(),n=await gen(c);
  await link(await make(c,'text',{text:'   '}),n);
  assert.deepEqual(await refs(n),[]);
});

test('D39 纯文字快照可进入核对',async t=>{
  const c=await board(),n=await gen(c,'t2v',{prompt:'',refs:[{name:'卡',use:'文字参考',text:'夜色'}]});
  const p=await open(t,n);
  await btn(p,'参数').click();await p.locator('.run-generation').click();
  await p.locator('.v-dialog .v-ref').getByText('夜色').waitFor();
});

test('D03 面板和右键复制都先保存手改并带参考',async t=>{
  const c=await board(),n=await gen(c);await link(await pic(c),n);
  const p=await open(t,n);await btn(p,'参数').click();
  await p.getByLabel('提示词',{exact:true}).fill('新要求');
  await p.locator('.inspector .between .more-btn').first().click();
  await p.getByText('复制节点',{exact:true}).first().click();
  await p.locator('.node').nth(2).waitFor();
  await card(p,n).locator('.nh').click({button:'right',position:{x:10,y:15}});
  await p.getByText('复制节点',{exact:true}).first().click();
  await p.locator('.node').nth(3).waitFor();
  const copies=(await api('t/canvas_nodes?canvas_id='+c)).slice(-2);
  for(const copy of copies){
    assert.equal(copy.data.prompt,'新要求');
    assert.equal((await refs(copy))[0].file,A.file);
  }
});

test('D42 调序保存前不预览旧顺序',async t=>{
  const c=await board(),n=await gen(c,'t2v',{params:{duration:1}});
  await link(await pic(c),n);await link(await pic(c,B,300),n,'ref',1);
  const p=await open(t,n);await btn(p,'参数').click();
  let release;
  const held=new Promise(resolve=>release=resolve);
  await p.route('**/inputs',async route=>{await held;await route.continue()},{times:1});
  const start=p.waitForRequest('**/inputs');
  await p.locator('.rail-item').first().press('ArrowRight');await start;
  await p.locator('.run-generation').click();await delay(200);
  const count=await p.locator('.v-dialog').count();release();assert.equal(count,0);
  await p.locator('.v-dialog').waitFor();
  assert.equal((await confirm(p)).spec.refs[0].file,B.file);
});

test('D32 再创作移除参考沿用刚编辑的提示词',()=>{
  const edited={video:true,userPrompt:'新要求',prompt:'@图片1\n新要求',mode:'全能参考',refs:[{...ref(A),mention:'@图片1'}]};
  const result=input.reviseSpec(edited,[]);
  assert.equal(result.prompt,'新要求');assert.equal(result.mode,'文生视频');
});

test('D40 切图片后重新解析全能参考模式',()=>{
  const s={video:true,userPrompt:'雨后',prompt:'@图片1\n雨后',mode:'全能参考',refs:[{...ref(A),mention:'@图片1'}]};
  const result=input.reviseSpec(s,s.refs,false);
  assert.equal(result.mode,'参考生图');assert.equal(result.prompt,'雨后');
  assert.equal(result.refs[0].mention,undefined);
});

test('D05 分镜改为独立后明确对比再应用，手改保留',async t=>{
  const c=await board(),shot=await api('t/shots/shot2');
  const send=()=>legacyShot(shot.id,c);
  const [id]=(await send()).node_ids;
  const n=await get({id});
  await api('t/canvas_nodes/'+id,{data:{...n.data,prompt:'手改'}},200,'PATCH');
  await api('t/shots/'+shot.id,{studio:{mode:'独立',video:false,aspect:'9:16'}},200,'PATCH');
  await send();
  const p=await open(t,n);
  await card(p,n).getByText('源稿有更新').waitFor();
  await btn(p,'参数').click();await btn(p,'对比源稿').click();
  await p.getByText('图片 · 9:16 · 独立').waitFor();
  await p.getByLabel('采用源稿生成设置与初始参考').check();
  await btn(p,'应用所选更新').click();
  await p.waitForLoadState('networkidle');await delay(400);
  const updated=await get(n);
  assert.equal(updated.data.mode,'t2i');assert.equal(updated.data.params.aspect,'9:16');
  assert.deepEqual(updated.data.refs,[]);assert.equal(updated.data.prompt,'手改');
});

const plain={video:false,prompt:'雨后',frame:0,aspect:'16:9',refs:[],label:'片段',mode:'文生图'};
test('P25 仅派发时注入画幅，无参考不发送素材、文字或标签',async t=>{
  const c=await board(),a=await pic(c),note=await make(c,'text',{text:'雨夜'});
  const n=await gen(c,'t2v',{prompt:'@图片1 慢推',params:{duration:3,aspect:'9:16'}});
  await link(a,n);await link(note,n,'ref',1);
  const original=await preview(n);
  assert.equal(original.prompt,'@图片1 慢推');
  assert.equal(original.references.length,2);
  await api('t/canvas_nodes/'+n.id,{data:{...n.data,skipReferences:true}},200,'PATCH');
  const muted=await preview(n);
  assert.equal(muted.mode,'t2v');
  assert.deepEqual(muted.references,[]);
  assert.equal(muted.userPrompt.trim(),'慢推');
  assert.equal((await get(n)).data.prompt,n.data.prompt);
  await api('t/canvas_nodes/'+n.id,{data:n.data},200,'PATCH');
  assert.deepEqual(await preview(n),original);
  const {startTask}=await import('../server/gen.ts');
  const sent=[];
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    sent.push(JSON.parse(init.body));
    return new Response('{}');
  });
  process.env.GEN_WEBHOOK_URL='http://127.0.0.1/mock';
  try {
    const task=await startTask(n.id,original);
    assert.equal(task.input.prompt,n.data.prompt);
    assert.equal(sent[0].prompt,'画面比例：9:16\n@图片1 慢推');
    assert.equal(sent[0].userPrompt,n.data.prompt);
  } finally {delete process.env.GEN_WEBHOOK_URL;}
});

test('P25 竖幅本地样片实际尺寸与原始描述',async()=>{
  const {execFileSync}=await import('node:child_process');
  for(const video of [false,true]){
    const spec={...plain,mode:'独立',video,aspect:'9:16',seconds:video?1:undefined};
    const take=await wait((await api('takes/render',{id:crypto.randomUUID(),shot:'shot4',spec})).id);
    assert.equal(take.status,'done');
    assert.equal(take.spec.prompt,spec.prompt);
    const bytes=Buffer.from(await (await fetch(root+'/api/files/'+take.file)).arrayBuffer());
    const size=execFileSync('ffprobe',['-v','error','-select_streams','v:0','-show_entries','stream=width,height','-of','csv=p=0','pipe:0'],{input:bytes});
    assert.equal(size.toString().trim(),'468,832');
  }
});

const submit=(node,spec=plain,status=200,id=crypto.randomUUID())=>api('takes/render',{id,node:node.id,spec},status);
const clip=async()=>wait((await api('takes/render',{id:crypto.randomUUID(),shot:'shot4',spec:{...plain,video:true,mode:'文生视频',seconds:0.5}})).id);
let video;
test('D06 旧帧与视频均为普通参考',async()=>{
  video=await clip();assert.equal(video.status,'done');
  const c=await board(),n=await gen(c,'first_last',{refs:[{...ref(B,'首帧'),role:'first'}]});
  await link(await make(c,'video',{file:video.file}),n);
  assert.deepEqual((await refs(n)).map(r=>r.role),['ref','ref']);
});

test('D14 拒绝写入首尾帧角色',async()=>{
  const c=await board(),n=await gen(c,'first_last'),a=await pic(c);
  await link(a,n,'first',0,409);
  const edge=await link(a,n);
  await api('t/canvas_edges/'+edge.id,{kind:'last'},409,'PATCH');
  assert.equal((await preview(n)).mode,'omni_ref');
});

test('D17 灵感断开最后一张图后回到文字模式',async()=>{
  const idea=await api('t/ideas',{text:'夜色',images:[A.file]});
  const c=(await api('t/canvases',{title:'灵感'})).id;
  await api('canvas/send',{source:'idea',id:idea.id,canvas_id:c});
  const nodes=await api('t/canvas_nodes?canvas_id='+c),n=nodes.find(x=>x.origin_key?.endsWith(':gen'));
  assert.equal((await preview(n)).mode,'ref2i');
  const [edge]=await api('t/canvas_edges?from_id='+nodes.find(x=>x.type==='image').id);
  await remove('canvas_edges',edge.id);assert.equal((await preview(n)).mode,'t2i');
});

test('D18 错误项目目标返回冲突，无新增卡',async()=>{
  const c=await api('t/canvases',{title:'独立'});
  await api('canvas/send',{source:'shot',id:'shot1',canvas_id:c.id},409);
  assert.deepEqual(await api('t/canvas_nodes?canvas_id='+c.id),[]);
});

test('D24 图片目标含视频时保持目标并阻断，改选视频后可用',async()=>{
  video??=await clip();
  const c=await board(),n=await gen(c,'t2i',{refs:[{file:video.file,media:'video',name:'片段',use:'人物'}]});
  await preview(n,400);
  assert.equal((await get(n)).data.mode,'t2i');
  await api('t/canvas_nodes/'+n.id,{data:{...n.data,mode:'t2v'}},200,'PATCH');
  assert.equal((await preview(n)).mode,'omni_ref');
});

test('D25 时长预览与受理共用上限',async()=>{
  const c=await board();
  for(const duration of [0,31,30,0.5]){
    const n=await gen(c,'t2v',{params:{duration}});
    await preview(n,duration>0&&duration<=30?200:400);
  }
  await api('takes/render',{id:crypto.randomUUID(),shot:'shot1',spec:{...plain,video:true,mode:'文生视频',seconds:31}},409);
});

test('D08 确认时复查来源、文件和引用，允许核对移除',async t=>{
  const c=await board(),n=await gen(c,'t2i');
  const e=await link(await pic(c),n);
  const p=await open(t,n);await btn(p,'参数').click();await p.locator('.run-generation').click();
  await p.locator('.v-dialog').waitFor();await remove('canvas_edges',e.id);
  await btn(p,'确认生成').click();await p.getByText('输入已变化，请重新核对').waitFor();
  assert.equal((await api('t/takes?node_id='+n.id)).length,0);
  const lost=await gen(await board(),'t2v',{refs:[{file:'missing',media:'image',use:'参考',name:'丢失'}]});
  await preview(lost,409);
  await api('takes/render',{id:crypto.randomUUID(),shot:'shot1',spec:{...plain,mode:'参考生图',refs:lost.data.refs}},409);
  await link(await pic(c,B),n);
  const q=await open(t,n);await btn(q,'参数').click();await q.locator('.run-generation').click();
  await q.locator('.v-ref button').first().click();
  const done=await confirm(q);assert.equal(done.status,'done');assert.deepEqual(done.spec.refs,[]);
});

test('D36 同号同参幂等，串卡或换参数拒绝',async()=>{
  const c=await board(),a=await gen(c,'t2i'),b=await gen(c,'t2i');
  const {id}=await submit(a);
  assert.equal((await submit(a,plain,200,id)).id,id);
  await submit(b,plain,409,id);await submit(a,{...plain,prompt:'别的'},409,id);
  assert.equal((await wait(id)).status,'done');
});

test('D31 撤销保留旧归属，拒绝过期撤销和重复解绑',async()=>{
  const shot='shot5',a=(await api('t/takes?shot_id='+shot))[0];
  const b=await api('t/takes',{canvas_id:await board(),status:'done',file:A.file,spec:plain});
  const apply=(take,previous,undoId,status)=>api('takes/adopt',{shot,take,previous,undoId},status);
  const old=await apply(a.id,null);
  const fresh=await apply(b.id,a.id);
  await apply(null,a.id,old.undoId,409);
  await apply(null,b.id,fresh.undoId,409);
  assert.equal((await api('t/takes/'+b.id)).shot_id,shot);
  await apply(a.id,b.id,fresh.undoId);
  assert.equal((await api('t/takes/'+b.id)).shot_id,null);
  await apply(null,a.id,old.undoId);
  assert.equal((await api('t/takes/'+a.id)).shot_id,shot);
  assert.equal((await api('t/shots/'+shot)).chosen,null);
  await apply(b.id,null);
  await apply(a.id,b.id,fresh.undoId,409);
  assert.equal((await api('t/takes/'+b.id)).shot_id,shot);
});

test('D37 媒体卡仍核对输入，文本卡拒绝媒体派发',async()=>{
  const c=await board(),n=await pic(c);
  await submit(n,plain,400);
  const text=await make(c,'text',{text:'夜色'});
  await submit(text,plain,409);
  await api('t/canvas_nodes/'+n.id,{data:{...n.data,prompt:'雨停'}},200,'PATCH');
  await submit(n,plain,409);
  assert.equal((await preview(n)).mode,'t2i');
  assert.equal((await api('t/takes?node_id='+n.id)).length,0);
});

test('D29 新建、拉线、新旧生成入口不再接收白模',async()=>{
  const c=await board(),a=await gen(c,'t2i');
  const node={type:'whitebox',canvas_id:c,title:'实验',x:0,y:0,w:300,h:230,data:{mode:'whitebox_points'}};
  await api('t/canvas_nodes',node,409);
  await api('canvas/'+c+'/extend',{from:a.id,node},409);
  await api('t/canvas_nodes/'+a.id,{type:'whitebox'},409,'PATCH');
  for(const [mode,video] of [['白模点位图',false],['白模机位视频',true]]){
    await api('takes/render',{id:crypto.randomUUID(),shot:'shot1',spec:{...plain,mode,video,seconds:2,whitebox:{layout:'雨后',points:[]}}},409);
  }
  assert.equal((await api('t/canvas_nodes?canvas_id='+c)).length,1);
});

test('D29 历史白模保留原始记录和结果，隐去布局及其输入线',async t=>{
  const c=await board(),n=await gen(c,'t2i'),out=await pic(c);
  const old={id:crypto.randomUUID(),type:'whitebox',canvas_id:c,title:'旧卡',x:0,y:0,
    data:{mode:'whitebox_points',layout:'旧布局',points:[]}};
  const edge={id:crypto.randomUUID(),canvas_id:c,from_id:old.id,to_id:n.id,kind:'ref',ord:0};
  await api('import.json',{format:'onset',tables:{canvas_nodes:[old],canvas_edges:[edge]}});
  assert.equal((await api('t/canvas_edges/'+edge.id)).from_id,old.id);
  const p=await open(t,n);
  assert.equal(await card(p,old).count(),0);
  await card(p,out).waitFor();
  assert.equal((await get(old)).data.layout,'旧布局');
  assert.equal((await get(out)).data.file,A.file);
  await preview(old,409);
  await api('canvas/'+old.id+'/duplicate',{},409);
  await submit(old,plain,409);
  assert.deepEqual(await refs(n),[]);
});

test('D11 失败卡按原参数重试，运行中菜单和主按钮停止派发',async t=>{
  const c=await board(),n=await gen(c,'t2i',{prompt:'已改动'});
  const failed=await api('t/takes',{canvas_id:c,node_id:n.id,status:'failed',spec:plain});
  const p=await open(t,n);
  await card(p,n).getByText(/失败/).waitFor();
  await btn(p,'参数').click();await p.locator('.inspector').getByText(/按原参数重试/).click();
  const req=p.waitForRequest('**/api/takes/render');
  await btn(p.locator('.v-dialog'),'确认生成').click();
  const sent=(await req).postDataJSON();
  assert.equal(sent.retryOf,failed.id);assert.equal(sent.spec.prompt,'雨后');
  await card(p,n).locator('.generation-progress').waitFor();
  await card(p,n).locator('.nh').click({button:'right',position:{x:10,y:15}});
  await p.getByText('复制节点',{exact:true}).first().waitFor();
  assert.equal(await p.getByText('生成',{exact:true}).filter({visible:true}).evaluateAll(xs=>xs.filter(x=>x.closest('button:not(:disabled)')).length),0);
  assert.equal((await wait(sent.id)).status,'done');
  assert.equal((await get(n)).data.prompt,'已改动');
});

test('D15 删除最新输出后，看结果和缩略图同时回到前版',async t=>{
  const c=await board(),n=await gen(c,'t2i');
  const first=await wait((await submit(n)).id),second=await wait((await submit(n)).id);
  const legacy=await make(c,'image',{file:second.file,sourceTaskId:second.id});
  await api('t/takes/'+second.id,{output_id:legacy.id},200,'PATCH');
  await remove('canvas_nodes',legacy.id);
  const p=await open(t,n);
  assert.ok((await card(p,n).locator('.generation-image').getAttribute('src')).includes(first.file));
  await btn(card(p,n),'查看结果').click();
  await p.locator('.v-dialog img[src*="'+first.file+'"]').first().waitFor();
});

test('D30 下载名、MIME 和文件头一致，跟随卡也使用实际类型',async t=>{
  const c=await board(),n=await gen(c,'t2i');
  const done=await wait((await submit(n)).id);
  assert.ok(!done.output_id);
  const out=n,follow=await make(c,'image',{},1250);
  await link(out,follow);
  const p=await open(t,out);
  await p.addInitScript(()=>{window.showSaveFilePicker=async({suggestedName})=>({createWritable:async()=>({
    write:async blob=>{window.saved=[suggestedName,blob.type,Array.from(new Uint8Array(await blob.slice(0,3).arrayBuffer()))]},
    close:async()=>{}
  })})});
  for(const node of [out,follow]){
    await p.goto('about:blank');
    await p.goto(root+'/#/canvas/'+c+'?focus='+node.id);await p.waitForLoadState('networkidle');
    if(node===out){
      await btn(card(p,node),'查看结果').click();
      await p.locator('.v-dialog button').filter({hasText:/下载/}).click();
    }else{
      await card(p,node).locator('.nh').dblclick({delay:65});
      await p.locator('.inspector').getByText(/下载/).click();
    }
    await p.waitForFunction(()=>window.saved);
    const [name,mime,bytes]=await p.evaluate(()=>window.saved);
    assert.match(name,/\.jpg$/);assert.equal(mime,'image/jpeg');assert.deepEqual(bytes,[255,216,255]);
  }
});

test('D41 JSON 与 ZIP 异库恢复中断任务，补齐完成版且保留手改',async()=>{
  const {execFileSync}=await import('node:child_process');
  execFileSync(process.execPath,['--import','tsx','tests/restore-pipeline.mjs'],{stdio:'pipe'});
});

test('组合复验 · 删卡、撤销、面板移除后，手写编号仍指向同一张图',async t=>{
  const c=await board(),a=await pic(c),n=await gen(c,'t2v',{prompt:'保留@图片2的衣服'});
  await link(a,n);await link(await pic(c,B,280),n,'ref',1);
  await remove('canvas_nodes',a.id);
  assert.equal((await preview(n)).userPrompt,'保留@图片1的衣服');
  await api('t/canvas_nodes/'+a.id+'/restore',{});
  assert.equal((await preview(n)).userPrompt,'保留@图片2的衣服');
  const m=await gen(await board(),'t2v',{params:{duration:1},prompt:'保留@图片2的衣服',refs:[ref(A),ref(B,'服装')]});
  const p=await open(t,m);await btn(p,'参数').click();
  await p.locator('.rail-item').first().hover();await p.locator('.rail-remove').first().click();
  assert.equal(await p.getByLabel('提示词',{exact:true}).inputValue(),'保留@图片1的衣服');
  await p.locator('.run-generation').click();
  const result=await confirm(p);
  assert.equal(result.spec.refs[0].file,B.file);
  assert.equal(result.spec.prompt,'保留@图片1的衣服');
});

test('组合复验 · 视频回填后编辑、移除、重开、改图片并生成',async t=>{
  const c=await board(),n=await gen(c,'t2v',{params:{duration:0.5}});
  await link(await pic(c),n);await link(await pic(c,B,280),n,'ref',1);
  const p=await open(t,n);await btn(p,'参数').click();await p.locator('.run-generation').click();
  const sent=await confirm(p);assert.equal(sent.status,'done');
  await api('takes/adopt',{shot:'shot1',take:sent.id,previous:(await api('t/shots/shot1')).chosen});
  const dialog=p.locator('.v-dialog');
  async function remix(){
    await p.goto('about:blank');await p.goto(root+'/#/projects/train/script?mode=shots&at=shot1');
    await btn(p,'镜 02 版本').click();await btn(dialog,'再创作').click();
    await p.getByLabel('再创作提示词').waitFor();
  }
  await remix();
  const editor=p.getByLabel('再创作提示词');
  await editor.fill('转晴，保留@图片2');
  await dialog.locator('.v-ref button').first().click();
  assert.equal(await editor.inputValue(),'转晴，保留@图片1');
  await remix();assert.equal(await editor.inputValue(),'转晴，保留@图片1');
  await dialog.getByLabel('类型',{exact:true}).selectOption('图片');
  await btn(dialog,'核对参数').click();
  const done=await confirm(p);
  assert.equal(done.status,'done');assert.equal(done.spec.video,false);
  assert.equal(done.spec.mode,'参考生图');assert.equal(done.spec.refs[0].file,B.file);
  assert.equal(done.spec.seconds,undefined);assert.equal(done.spec.userPrompt,'转晴，保留');
});
