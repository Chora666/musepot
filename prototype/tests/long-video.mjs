import {test,after} from 'node:test';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import {chromium,webkit} from 'playwright';
process.env.API_PORT='0';
process.env.DATA_DIR=mkdtempSync(join(tmpdir(),'musepot-lv-'));
await import('./fixture.mjs');
const {server}=await import('../server/index.ts');
if(!server.listening)await once(server,'listening');
const root='http://127.0.0.1:'+server.address().port;
const {execFileSync}=await import('node:child_process');
const {readFileSync}=await import('node:fs');
const {createHash}=await import('node:crypto');
after(()=>{server.close()});
async function api(path,body,status=200){
  const res=await fetch(root+'/api/'+path,{method:body?'POST':'GET',body:JSON.stringify(body)});
  const json=await res.json();
  assert.equal(res.status,status,JSON.stringify(json.error));
  return json;
}
const {planVideo}=await import('../server/longVideo.ts');
const {installHost}=await import('../server/production.ts');
async function post(body,status){
  if(status===409)return assert.rejects(planVideo(body),{status:409});
  const {produce,...plan}=await planVideo(body);
  return plan;
}
const spec={seconds:25,prompt:'夜雨',aspect:'16:9',mode:'智能',video:true,refs:[]};
const options={mode:'long-take',enhanceConsistency:true,autoOptimize:false,allowGeneratedFrames:false,allowAmbientGain:false,events:'抬头\n停下'};
test('计划只读、版本与时长冻结，不接受授权、错误来源或超限时长',async()=>{
  const body={shot:'shot1',spec,options};
  const p=await post(body);
  assert.deepEqual(p,await post(body));
  assert.deepEqual(p.snapshot.limits,{images:0,videos:0,retakes:0,maxClipSeconds:10});
  assert.deepEqual(p.snapshot.requiredEvents,['抬头','停下']);
  assert.equal(p.version,'1.12.0');
  assert.equal(p.sha256.length,2);
  assert.equal(p.segments,3);
  assert.equal(p.snapshot.targetFrames,600);
  assert.equal(p.dispatchCount,0);
  for(const delta of [{operation:'produce'},{limits:{videos:1}},{node:'bad'},{spec:{...spec,video:false}},{spec:{...spec,refs:[{file:'missing',use:'服装'}]}}])
    await post({...body,...delta},409);
  for(const delta of [{mode:'bad'},{seconds:9},{seconds:60.1},{seconds:12.5},{allowAmbientGain:true},{autoOptimize:'true'}])
    await post({...body,options:{...options,...delta}},409);
  for(const seconds of [0,9,10,10.1,30.5,31,61,'auto',null])await post({...body,spec:{...spec,seconds}},409);
  for(const aspect of ['2.39:1','4:3','1:1']){
    await post({...body,spec:{...spec,aspect}},409);
    await api('takes/render',{id:crypto.randomUUID(),shot:'shot1',spec:{...spec,aspect,seconds:5}},409);
  }
  for(const seconds of [11,30,31])await api('takes/render',{id:crypto.randomUUID(),shot:'shot1',spec:{...spec,seconds}},409);
  for(const mode of ['director','long-take']){
    const auto=await post({...body,spec:{...spec,seconds:undefined},options:{...options,mode}});
    assert.equal(auto.snapshot.durationMode,'auto');
    assert.equal(auto.maxSeconds,30);
    for(const n of [auto.snapshot.seconds,auto.snapshot.targetFrames,auto.segments,auto.spareFrames,auto.reserveFrames])assert.equal(n,null);
    assert.equal(auto.sha256.length,3);
    assert.equal(auto.dispatchCount,0);
  }
  for(const seconds of [10.5,...Array.from({length:20},(_,i)=>i+11)]){
    const plan=await post({...body,spec:{...spec,seconds},options:{...options,mode:'director'}});
    assert.equal(plan.snapshot.targetFrames,seconds*24);
    assert.ok(plan.spareFrames>=plan.reserveFrames);
    assert.notEqual(plan.sha256[1],p.sha256[1]);
  }
});
const jpg=readFileSync('tests/media/0.jpg');
const path=join(process.env.DATA_DIR,'film.mp4');
execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=blue:s=160x90:r=24:d=20','-pix_fmt','yuv420p',path]);
const clip=readFileSync(path);
const sha256=createHash('sha256').update(clip).digest('hex');
const log=[];
const grant={authorizationId:'bound',limits:{videos:4,images:0,retakes:1,maxClipSeconds:10}};
const service={
  accept:({plan})=>plan?grant:{...grant,limits:{videos:1,images:0,retakes:0,maxClipSeconds:10}},
  async plan(id,d){
    log.push(d);
    return {durationReason:'雨停后停留，再离开',seconds:20,targetFrames:480};
  },
  async produce({directive:d},progress){
    log.push(d);
    progress('剪辑中');
    await new Promise(resolve=>setTimeout(resolve,150));
    progress('审片中');
    const stamp={sha256,revision:1,status:'通过',played:true,evidence:'frames'};
    const shots=[1,2,3].map(i=>({source:'source'+i,range:[0,160],appearances:[]}));
    const timeline={...stamp,fps:24,targetFrames:480,autoOptimize:false,shots,events:[],tracks:[]};
    const report={reviews:shots.map(shot=>({...shot,...stamp})),
      cuts:[160,320].map(frame=>({...stamp,frame,before:159,after:0,actionVerified:true})),
      motion:{...stamp,events:[],tracks:[],noEvents:'空景',noObjects:'空景'}};
    return {jpg,clip,review:{timeline,report}};
  }
};
const submit=(data,status)=>api('takes/render',data,status);
async function wait(id){
  for(let i=0;i<400;i++){
    const row=await api('t/takes/'+id);
    if(row.status!=='running')return row;
    await new Promise(resolve=>setTimeout(resolve,70));
  }
  assert.fail('未回写任务');
}
test('旧版两种分段请求均不再建任务',async()=>{
  const body={id:crypto.randomUUID(),shot:'shot5',spec:{...spec,label:'镜头',frame:1,seconds:20},options:{...options,events:'',mode:'director'}};
  const before=await api('t/takes');
  const graph=()=>Promise.all(['canvases','canvas_nodes','shots'].map(t=>api('t/'+t)));
  const initial=await graph();
  installHost(undefined);
  await submit(body,409);
  await submit({...body,options:undefined,spec:{...body.spec,seconds:5}},409);
  await api('ai',{action:'write',text:'写一段'},409);
  installHost({...service,accept:()=>null});
  await submit({...body,authorizationId:'forged',limits:grant.limits},409);
  installHost({...service,accept:()=>({...grant,limits:{...grant.limits,videos:9}})});
  await submit(body,409);
  assert.deepEqual(await graph(),initial);
  assert.deepEqual(await api('t/takes'),before);
  installHost(service);
  await submit(body,409);
  await submit({...body,options},409);
  assert.equal(log.length,0);
  assert.deepEqual(await graph(),initial);
});
test('用量变化须重新确认，普通视频实测与目标分开，恢复不重新派发',async()=>{
  const body={id:crypto.randomUUID(),shot:'shot5',spec:{...spec,label:'镜头',frame:1,seconds:8}};
  const quote={videos:1,images:0,retakes:0,maxClipSeconds:10,fee:'2 credits'};
  let calls=0;
  installHost({quote:()=>quote,accept:()=>({authorizationId:'ok',limits:quote}),
    produce:async()=>{calls++;return {jpg,clip}}});
  await submit({...body,quote:{...quote,fee:'1 credit'}},409);
  assert.equal(calls,0);
  const accepted=await submit({...body,quote:await api('usage/video')});
  const result=await wait(accepted.id);
  assert.equal(result.spec.seconds,8);
  assert.equal(result.actual_seconds,20);
  assert.equal(result.delivery,null);
  assert.equal(calls,1);
  const {markInterrupted,checkInterrupted}=await import('../server/production.ts');
  const {get,update}=await import('../server/db.ts');
  const long={...body,id:crypto.randomUUID()};
  let resolveOriginal;
  let queries=0;
  installHost({...service,produce:async()=>{calls++;return new Promise(r=>{resolveOriginal=r})},
    productionStatus:async id=>{queries++;assert.equal(id,long.id);return {status:'done',output:{jpg,clip}}}});
  await submit(long);
  for(let i=0;i<100&&!resolveOriginal;i++)await new Promise(r=>setTimeout(r,10));
  assert.ok(resolveOriginal);
  markInterrupted();
  await Promise.all([checkInterrupted(long.id),checkInterrupted(long.id)]);
  const recovered=get('takes',long.id);
  assert.equal(recovered.status,'done');
  assert.equal(recovered.actual_seconds,20);
  assert.equal(queries,1);
  assert.equal(calls,2);
  resolveOriginal({jpg});
  await new Promise(r=>setTimeout(r,30));
  assert.equal(get('takes',long.id).file,recovered.file);
  update('takes',long.id,{status:'running'});
  installHost({...service,productionStatus:async()=>null});
  markInterrupted();
  await checkInterrupted(long.id);
  assert.equal(get('takes',long.id).status,'running');
  await submit({...long,id:crypto.randomUUID()},409);
  update('takes',long.id,{status:'done'});
  installHost((await import('./fixture.mjs')).fixture);
});
test('Video 2 · 10/11/20/30 单次，30+10 续写保留原片，拒绝错来源和重复提交',async t=>{
  const {fixture}=await import('./fixture.mjs');
  t.after(()=>installHost(fixture));
  const jobs=[];
  const base={...spec,frame:0,label:'海边',mode:'独立'};
  const body=(seconds,previous)=>({id:crypto.randomUUID(),shot:'shot5',spec:{...base,seconds,previous}});
  const q={images:0,videos:1,retakes:0,maxClipSeconds:30,fee:null};
  const media=(seconds,sound)=>execFileSync('ffmpeg',['-v','error','-f','lavfi','-i','color=blue:s=160x90:r=24:d='+seconds,
    ...(sound?['-f','lavfi','-i','sine=frequency=440:duration='+seconds]:[]),
    '-c:v','libx264','-pix_fmt','yuv420p','-movflags','frag_keyframe+empty_moov','-f','mp4','-']);
  // Use finalized MP4s, including a real audio track on only one side of the join.
  const movie=(seconds,sound)=>{
    const dest=join(process.env.DATA_DIR,seconds+'.mp4');
    execFileSync('ffmpeg',['-v','error','-i','pipe:0','-c','copy',dest],{input:media(seconds,sound)});
    return readFileSync(dest);
  };
  const full=movie(30,false),next=movie(10,true);
  const provider={features:{continuation:true},quote:()=>q,accept:()=>({authorizationId:'test',limits:q}),
    produce:async({task,directive})=>{assert.equal(directive,undefined);jobs.push(task);return {jpg,clip:task.spec.previous?next:full};}};
  installHost({...provider,features:{video2:true,continuation:true}});
  for(const n of [3,10.5,31])await submit(body(n),409);
  for(const seconds of [10,11,20,30]){
    const request=body(seconds);
    const [a,b]=await Promise.all([submit(request),submit(request)]);
    assert.equal(a.id,b.id);
    assert.equal((await wait(a.id)).status,'done');
  }
  assert.equal(jobs.length,4);
  const original=await wait(jobs.at(-1).id);
  const previous={take:original.id,file:original.file};
  await submit(body(10,previous),409); // 160×90 is invalid for the Video 2 port.
  installHost(provider);
  await submit({...body(10,previous),shot:'shot1'},409);
  await submit(body(10,{...previous,file:'other'}),409);
  await submit(body(3,previous),409);
  const extension=body(10,previous);
  const joined=await wait((await submit(extension)).id);
  assert.equal(joined.status,'done');
  assert.equal(joined.actual_seconds,40);
  assert.notEqual(joined.file,original.file);
  assert.equal((await wait(original.id)).file,original.file);
  assert.equal((await submit(extension)).id,joined.id);
  assert.equal(jobs.length,5);
  const mismatch=await wait((await submit(body(8,previous))).id);
  assert.equal(mismatch.status,'failed');
  assert.equal((await wait(original.id)).file,original.file);
  installHost({...provider,features:{}});
  await submit(body(10,previous),409);
  assert.equal(jobs.length,6);
});
for(const [width,height,engine] of [[1440,900,chromium],[375,812,webkit],[320,568,chromium]]){
  test('单次确认、分镜、画布与快速生成 '+width,async t=>{
    const browser=await engine.launch();t.after(()=>browser.close());
    const p=await browser.newPage({viewport:{width,height},isMobile:width<600,hasTouch:width<600,locale:'zh-CN'});
    p.setDefaultTimeout(6000);
    const btn=(name,scope=p)=>scope.getByRole('button',{name,exact:true});
    const dialog=p.locator('dialog.v-dialog');
    const toggle=p.getByRole('switch',{name:'智能长视频'});
    let renders=0;
    p.on('request',req=>{if(req.url().endsWith('/api/takes/render'))renders++;});
    const before=(await api('t/takes')).length;
    const capture=async name=>{
      assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.querySelector('section').scrollWidth<=el.querySelector('section').clientWidth+1));
      if(process.env.REFERENCE&&width!==320)await p.screenshot({path:'../screenshots/'+(width>600?'desktop/':'mobile/')+name+'.png',animations:'disabled'});
    };
    await p.goto(root+'/#/projects/train/script?mode=shots&scene=platform');
    const card=p.locator('[data-row=shot1]');
    await btn('镜 02',card).click();
    await btn('镜 02 本次目标时长',card).click();
    await dialog.getByLabel('本次目标时长').fill('10');
    assert.equal(await toggle.count(),0);
    await dialog.getByLabel('本次目标时长').fill('25');
    assert.equal(await toggle.count(),0);
    await btn('完成',dialog).click();
    await btn('生成视频',card).click();
    await dialog.getByText(/≤ 1 次视频/).waitFor();
    assert.equal(await dialog.getByRole('radio').count(),0);
    await capture('long-video');
    await btn('移除 镜 01',dialog).click();
    await btn('返回修改').click();
    await dialog.getByLabel('秒',{exact:true}).fill('10');
    assert.equal(await toggle.count(),0);
    await btn('核对参数').click();
    await btn('确认生成').waitFor();await btn('关闭',dialog).click();
    const c=await api('t/canvases',{title:'夜班',project_id:'train'});
    const n=await api('t/canvas_nodes',{canvas_id:c.id,title:'夜雨',type:'video',x:0,y:0,w:300,h:230,data:{mode:'t2v',prompt:'夜雨'}});
    await p.goto(root+'/#/canvas/'+c.id+'?focus='+n.id);
    await p.reload();
    if(width===1440)await btn('黑暗模式',p.locator('.sidebar')).click();
    await btn('参数').click();
    const seconds=p.getByLabel('目标时长（秒）',{exact:true});
    await seconds.waitFor();
    assert.equal(await p.getByRole('radiogroup',{name:'拍摄方式'}).count(),0);
    assert.equal(await toggle.count(),0);
    assert.equal(await toggle.count(),0);
    await p.getByLabel('画幅',{exact:true}).selectOption('9:16');
    assert.equal(await toggle.count(),0);
    await seconds.fill('5');
    await seconds.fill('');
    assert.equal(await toggle.count(),0);
    await p.screenshot({path:'checks/P25-'+width+'.png',animations:'disabled'});
    await seconds.fill('10');
    assert.equal(await toggle.count(),0);
    assert.equal(await p.getByLabel('参考方式').inputValue(),'全能参考');
    assert.equal(await p.getByLabel('画幅',{exact:true}).inputValue(),'9:16');
    await btn('增加一秒').click();
    assert.equal(await seconds.inputValue(),'11');
    assert.equal(await toggle.count(),0);
    await btn('减少一秒').click();
    assert.equal(await toggle.count(),0);
    await seconds.fill('10.5');
    assert.equal(await toggle.count(),0);
    await seconds.fill('31');
    assert.equal(await seconds.inputValue(),'30');
    assert.ok(await btn('增加一秒').isDisabled());
    await seconds.press('ArrowDown');
    assert.equal(await seconds.inputValue(),'29');
    await seconds.press('ArrowUp');
    assert.equal(await seconds.inputValue(),'30');
    await p.screenshot({path:'checks/P24-'+width+'.png',animations:'disabled'});
    await seconds.fill('20');
    assert.ok(await p.locator('.canvas-tools').evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    assert.ok(await p.locator('.composer-controls').evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.getBoundingClientRect().bottom<=el.closest('.inspector').getBoundingClientRect().bottom+1));
    if(width<=540)assert.ok(await p.locator('.composer-controls').evaluate(el=>el.clientHeight<=90));
    await p.locator('.run-generation').click();
    await capture('long-director');
    async function confirm(){
      const pending=p.waitForResponse(r=>r.url().endsWith('/api/takes/render'));
      await btn('确认生成',dialog).click();
      const response=await pending;
      const task=await response.json();
      assert.equal(response.status(),200,task.error);
      await dialog.waitFor({state:'hidden'});
      const result=await wait(task.id);
      assert.equal(result.status,'done');
      assert.equal(result.actual_seconds,result.spec.seconds??3);
    }
    await confirm();
    await p.locator('[data-node="'+n.id+'"] .generation-video').waitFor();
    assert.equal(renders,1);
    await btn('添加节点').click();await btn('快速生成').click();
    await p.locator('.quick-gen select').first().selectOption('t2v');
    await p.getByLabel('快速提示词').fill('清晨');
    await seconds.fill('20');
    assert.equal(await toggle.count(),0);
    await seconds.fill('');
    assert.equal(await toggle.count(),0);
    await btn('生成',p.locator('.quick-gen')).click();
    await capture('long-auto');
    await btn('返回修改').click();
    await dialog.getByLabel('秒',{exact:true}).fill('8');
    await dialog.getByLabel('秒',{exact:true}).fill('18');
    await dialog.getByLabel('类型',{exact:true}).selectOption('图片');
    assert.equal(await dialog.getByRole('switch').count(),0);
    await dialog.getByLabel('类型',{exact:true}).selectOption('视频');
    await dialog.getByLabel('秒',{exact:true}).fill('');
    await btn('核对参数').click();
    await confirm();
    assert.equal(renders,2);
    assert.equal((await api('t/takes')).length,before+2);
    assert.equal((await api('t/canvas_nodes?canvas_id='+c.id)).length,2);
  });
}

for(const [width,height,engine] of [[1440,900,chromium],[320,568,webkit]]){
  test('版本页续写、重开与接缝预览 '+width,async t=>{
    const chosen=async()=>(await api('t/shots/shot1')).chosen;
    const before=await chosen();
    const original=await wait((await submit({id:crypto.randomUUID(),shot:'shot1',
      spec:{...spec,label:'镜 02',frame:1,mode:'独立',seconds:5}})).id);
    assert.equal(original.status,'done');
    const browser=await engine.launch();t.after(()=>browser.close());
    const p=await browser.newPage({viewport:{width,height},isMobile:width<600,hasTouch:width<600,locale:'zh-CN'});
    p.setDefaultTimeout(7500);
    const dialog=p.locator('dialog.v-dialog');
    const btn=name=>dialog.getByRole('button',{name,exact:true});
    const open=async()=>{
      await p.locator('[data-row=shot1] .v-thumb').click();
      await dialog.locator('.v-screen').waitFor();
      const versions=dialog.locator('.v-versions button');
      if(await versions.count())await versions.last().click();
      assert.ok(await dialog.evaluate(el=>[el,el.querySelector('footer')].every(x=>x.scrollWidth<=x.clientWidth+1)));
    };
    await p.goto(root+'/#/projects/train/script?mode=shots&scene=platform');
    await open();
    await btn('续写').click();
    await dialog.getByLabel('续写提示词').fill('镜头后移，月亮升起');
    await dialog.getByLabel('秒',{exact:true}).fill('4');
    await btn('核对参数').click();
    await dialog.getByText(/≤ 1 次视频/).waitFor();
    if(process.env.VIDEO_EVIDENCE)await p.screenshot({path:join(process.env.VIDEO_EVIDENCE,'extend-'+width+'.png')});
    const pending=p.waitForResponse(r=>r.url().endsWith('/api/takes/render'));
    await btn('确认生成').click();
    const response=await pending,task=await response.json();
    assert.equal(response.status(),200,task.error);
    const result=await wait(task.id);
    assert.equal(result.status,'done',result.error);
    assert.equal(result.spec.previous.take,original.id);
    assert.equal(result.actual_seconds,9);
    assert.equal((await wait(original.id)).file,original.file);
    assert.equal(await chosen(),before);
    await p.reload();
    await open();
    await btn('接缝预览').click();
    await p.waitForFunction(()=>document.querySelector('dialog .v-screen video')?.currentTime>=2.95);
    assert.equal(await chosen(),before);
  });
}

test('三镜只续写中间镜头，采用和撤销不改变前后镜头的文件与版本',async()=>{
  const shots=(await api('t/shots')).filter(s=>s.project_id==='train'&&!s.deleted_at).sort((a,b)=>a.sort-b.sort).slice(0,3);
  assert.equal(shots.length,3);
  const generate=async(shot,previous)=>{
    const task=await submit({id:crypto.randomUUID(),shot,spec:{...spec,label:'镜头',mode:'独立',frame:1,seconds:4,previous}});
    const result=await wait(task.id);
    assert.equal(result.status,'done',result.error);
    return result;
  };
  const chosen=async id=>(await api('t/shots/'+id)).chosen;
  const versions=async id=>(await api('t/takes')).filter(t=>t.shot_id===id).map(t=>[t.id,t.file,t.status]);
  for(const {id} of shots){
    const original=await generate(id);
    await api('takes/adopt',{shot:id,take:original.id,previous:await chosen(id)??null});
  }
  const [first,{id:shot},last]=shots;
  const neighbors=()=>Promise.all([first,last].map(async({id})=>[await chosen(id),await versions(id)]));
  const before=await neighbors();
  const prior=await wait(await chosen(shot));
  const count=(await versions(shot)).length;
  const candidate=await generate(shot,{take:prior.id,file:prior.file});
  assert.equal((await versions(shot)).length,count+1);
  assert.equal(await chosen(shot),prior.id);
  const {undoId}=await api('takes/adopt',{shot,take:candidate.id,previous:prior.id});
  assert.equal(await chosen(shot),candidate.id);
  assert.deepEqual(await neighbors(),before);
  await api('takes/adopt',{shot,take:prior.id,previous:candidate.id,undoId});
  assert.equal(await chosen(shot),prior.id);
  assert.equal((await wait(prior.id)).file,prior.file);
  assert.deepEqual(await neighbors(),before);
});
