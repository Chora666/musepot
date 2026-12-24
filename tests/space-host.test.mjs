import test from 'node:test';
import assert from 'node:assert/strict';
import {cpSync,mkdtempSync,readFileSync,rmSync,writeFileSync,appendFileSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';
import {stripTypeScriptTypes} from 'node:module';
import {createHash} from 'node:crypto';
import {stage,sources} from '../tools/space-source.mjs';
import {buildHost,verify,verifyCompiled,measure} from '../tools/space-host.mjs';
import {steps} from '../prototype/install/progress.mjs';

// Real adapter queries and compiled core, with local SDK and SQL binding substitutes only.
function sql(parts,...args){
  const values=[];
  let text=parts[0];
  args.forEach((v,i)=>{
    if(v?.values&&typeof v.text==='string'){text+=v.text;values.push(...v.values);}
    else{text+='?';values.push(v);}
    text+=parts[i+1];
  });
  return {text,values};
}
test('official host refuses unverified activation, binds the ledger, and supports gated persistence',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'mp-release-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const {tag}=await buildHost(dir);
  const target={slug:'offline',build:tag};
  const server=join(dir,'server/src');
  const config=join(server,'target.ts');
  writeFileSync(config,'export const target='+JSON.stringify(target).replace(/"(slug|build)":/g,'$1:')+';\n');
  assert.equal(verify(dir,dir,target.slug).tag,tag);
  assert.throws(()=>verify(dir,dir,'other'));
  for(const name of ['client/src/workbench.mjs','client/src/App.tsx','server/src/actions.ts'])
    assert.doesNotMatch(readFileSync(join(dir,name),'utf8'),/mp_workbench_lab|makeLab|owner-empty|write-read|启动工作台联测/);
  const core=await import(join(server,'core.mjs'));
  const ts=['adapter.ts','actions.ts'].map(f=>stripTypeScriptTypes(readFileSync(join(server,f),'utf8'))
    .replace(/^import .*;$/gm,'').replace(/^export /gm,'')).join('\n');
  const z=new Proxy(()=>{}, {get:()=>z,apply:()=>z});
  const {Actions,installer}=new Function('defineAction','z','sql','target',...Object.keys(core),ts+'\nreturn {Actions,installer};')
    (a=>a,z,sql,target,...Object.values(core));
  assert.deepEqual(Object.keys(Actions),['musepot']);
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  const ddl=readFileSync(join(dir,'schema.sql'),'utf8').trim();
  assert(ddl.endsWith(core.transferPartsDDL+';'));
  // Reproduce a legacy two-table host until the explicit split-media test.
  db.exec(ddl.slice(0,-core.transferPartsDDL.length-1));
  let queries=0;
  const viewer={source:'local',authenticated:true,isOwner:true,userId:'a',ownerUserId:'a',spaceSlug:'offline'};
  const ctx={viewer,slug:target.slug,invocationId:'call',db:()=>({all:async({text,values})=>{
    queries++;
    const s=db.prepare(text);s.setReadBigInts(true);return s.all(...values);
  }})};
  const call=async(q,v=viewer)=>JSON.parse((await Actions.musepot.handler({...ctx,viewer:v},{payload:JSON.stringify(q)})).result);
  const read={op:'installation',version:'1.0.23'};
  const create={op:'request',method:'POST',path:'/api/projects/quick-create',expected:0,body:{title:'虚构'}};
  for(const v of [null,{...viewer,authenticated:false},{...viewer,source:'cloudflare'},{...viewer,delegate:true},
    {...viewer,spaceSlug:'other'},{...viewer,onBehalfOf:'other'},{...viewer,userId:'peer'}])
    assert.equal((await call(read,v)).status,403);
  assert.equal(queries,0);
  const empty=await call(read);
  assert.equal(empty.status,503);
  assert.deepEqual(empty.data,{version:read.version,build:tag,phase:'awaitingSync',entryReady:false,ownerCheckAvailable:true,
    services:{candidates:[],direct:[],manual:['referenceImage','video','longVideo']}});
  assert.equal((await call({...read,version:'old'})).data,undefined);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM mp_installation').get().n,0);
  assert.equal((await call(create)).status,403);
  for(const op of ['installationSync','deliver','activate','callback','transition'])
    assert.equal((await call({op,entryReady:true,approved:true})).status,403);
  const outbound=[];
  ctx.inference={complete:async(prompt,opts)=>{outbound.push({prompt,opts});return {text:'offline'};}};
  const {scope,load,sync,syncReport,deliver,services}=await installer(ctx);
  const candidates=(await call(read)).data.services.candidates;
  assert.deepEqual(candidates.sort(),['answer','associate','chat','summarize','write','writeImages']);
  assert.equal(outbound.length,0);
  const allow=services((id,send)=>send(),async()=>true);
  const denied=services((id,send)=>send(),async()=>false);
  const question={control:{mode:'chat'},data:{text:'素材库在哪里？',context:{page:'首页'}}};
  await assert.rejects(allow.conversation(question),{status:403});
  const check={op:'ownerCheck',version:read.version,build:tag,confirm:'save-owner-check'};
  const before=queries;
  for(const v of [null,{...viewer,isOwner:false},{...viewer,authenticated:false},{...viewer,delegate:true},
    {...viewer,spaceSlug:'other'},{...viewer,userId:'peer'},{...viewer,onBehalfOf:'other'}])
    assert.equal((await call(check,v)).status,403);
  assert.equal(queries,before);
  for(const bad of [{confirm:null},{build:'wrong'},{version:'old'},{entryReady:true},{report:{}},{approved:true}])
    assert.equal((await call({...check,...bad})).status,403);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM mp_owner_check').get().n,0);
  assert.deepEqual((await Promise.all([call(check),call(check)])).map(r=>r.status).sort(),[201,409]);
  const receipt=await call(read);
  assert.equal(receipt.status,200);
  assert.equal(receipt.data.phase,'ownerChecked');
  assert.equal(receipt.data.entryReady,false);
  assert.ok(Number.isSafeInteger(receipt.data.checkedAt));
  assert.equal(receipt.data.scope,undefined);
  assert.equal((await call(read,{...viewer,userId:'b',ownerUserId:'b'})).status,403);
  assert.equal((await call(check)).status,409);
  assert.deepEqual(await call(read),receipt);
  assert.equal((await call(create)).status,403);
  assert.equal(await load(),null);
  assert.equal(outbound.length,0);
  // Keep the existing installer test independent of the owner-ledger experiment.
  db.exec('SAVEPOINT owner_test');
  const init={op:'ownerInstall',version:read.version,build:tag,checkedAt:receipt.data.checkedAt,
    previous:null,confirm:'initialize-ledger'};
  assert.equal((await call(init,{...viewer,delegate:true})).status,403);
  assert.equal((await call({...init,entryReady:true})).status,403);
  assert.equal((await call({...init,checkedAt:0})).status,409);
  assert.deepEqual((await Promise.all([call(init),call(init)])).map(r=>r.status).sort(),[201,409]);
  const firstOwner=(await call(read)).data;
  assert.equal(firstOwner.recordCount,1);
  const confirm={...init,confirm:'confirm-readback',previous:firstOwner.bootstrap.hash};
  assert.equal((await call({...confirm,previous:'wrong'})).status,409);
  assert.equal((await call(confirm)).status,201);
  assert.equal((await call(confirm)).status,409);
  const secondOwner=(await call(read)).data;
  assert.equal(secondOwner.bootstrap.seq,2);
  assert.equal(secondOwner.entryReady,false);
  assert.equal(secondOwner.rows.filter(r=>r.state==='done').length,0);
  assert.equal((await call(create)).status,403);
  assert.equal((await deliver({...scope,verified:true,permission:'deliver'}, {}, {})).status,409);
  db.exec('ROLLBACK TO owner_test; RELEASE owner_test');
  const actor={...scope,verified:true,permission:'installationSync'};
  const progress=steps.map(step=>({step,item:'阶段结论',result:'通过',at:new Date().toISOString(),evidence:'offline',counts:'1/1',next:'continue'}));
  const first=core.syncRequest({...scope,progress:progress.slice(0,1)},scope,null);
  assert.equal((await sync({...actor,verified:false},first)).status,403);
  const report={...scope,progress:progress.slice(0,1)};
  assert.equal((await syncReport({...actor,build:'old'},report,null)).status,403);
  assert.equal((await call({op:'syncReport',actor,report})).status,403);
  assert.equal(await load(),null);
  const saved=await syncReport(actor,report,null);
  assert.equal(saved.status,200);
  assert.equal((await call(check)).status,409);
  assert.equal((await call(read)).data.recordCount,1);
  assert.equal(saved.snapshot.recordCount,1);
  assert.equal(saved.snapshot.build,tag);
  assert.equal(saved.snapshot.entryReady,false);
  assert.equal((await syncReport(actor,report,null)).data.duplicate,true);
  assert.equal((await call(read)).data.build,tag);
  assert.equal((await sync(actor,first)).data.duplicate,true);
  const prefix=await load();
  assert.equal(await core.confirmedSnapshot(scope,{...prefix,phase:'blocked'},saved.data),null);
  assert.equal(await core.confirmedSnapshot(scope,null,saved.data),null);
  const next=core.syncRequest({...scope,progress},scope,prefix);
  assert.equal((await sync(actor,{...next,prevHash:'wrong'})).status,409);
  assert.equal((await syncReport(actor,{...scope,progress},null)).status,409);
  assert.equal((await syncReport(actor,{...scope,progress},prefix)).snapshot.recordCount,10);
  const {seq,hash}=await load();
  const admin={...actor,permission:'deliver'};
  const record={...admin,seq,hash,limits:[]};
  const review={...record,installationExit:0};
  const approval={...record,approved:true};
  assert.equal((await deliver(admin,review,{approved:true})).status,403);
  assert.equal((await deliver(admin,review,{...approval,hash:prefix.hash})).status,403);
  assert.equal((await call(read)).data.entryReady,false);
  assert.equal((await call(create)).status,403);
  assert.equal((await deliver(admin,review,approval)).status,200);
  assert.equal((await call(read)).data.build,tag);
  // The protected delivery record and the ledger must still match on each read.
  db.exec('SAVEPOINT corrupt_ready');
  for(const delta of [{build:'stale'},{seq:seq+1},{hash:prefix.hash},{partialApproved:true}]){
    const value=JSON.parse(db.prepare('SELECT delivery FROM mp_installation').get().delivery);
    db.prepare('UPDATE mp_installation SET delivery=?').run(JSON.stringify({...value,...delta}));
    assert.equal((await call(read)).status,409);
    assert.equal((await call(create)).status,409);
    db.exec('ROLLBACK TO corrupt_ready');
  }
  db.prepare('UPDATE mp_installation SET ledger=?').run(JSON.stringify(prefix));
  assert.equal((await call(read)).status,409);
  db.exec('ROLLBACK TO corrupt_ready; RELEASE corrupt_ready');
  const status=await call({op:'request',method:'GET',path:'/api/status'});
  assert.deepEqual(status.data.services.candidates.sort(),candidates);
  assert.equal(status.data.features.continuation,false);
  assert.equal((await call(read)).data.entryReady,true);
  await assert.rejects(denied.conversation(question),{status:403});
  await assert.rejects(allow.conversation({...question,data:{text:'列出项目'}}),{status:422});
  await assert.rejects(allow.image({prompt:'海边'}),{status:501});
  const request={requestId:'shot1',project:'test',seconds:30,prompt:'Lighthouse'};
  await assert.rejects(allow.video(request),{status:501});
  assert.equal(core.video2Api(),null);
  assert.throws(()=>core.video2Api({enabled:true}),{status:503});
  const model='muse-video-2.0',sent=[],jobs=new Map();
  const api=core.video2Api({enabled:true,apiKey:'mock-only',jobs:{
    resolve:(branch,requestId)=>({branch,requestId,model,approved:true,project:'test',assets:[]}),
    async reserve(branch,key,body){
      if(branch!=='video'||body.duration!==30||jobs.has(key))return false;
      jobs.set(key,null);return true;
    },
    async save(key,job){jobs.set(key,job);return true;},
    async load(key){return jobs.get(key);}
  },async transport(url,options){
    sent.push([options.method,url]);
    assert.equal(options.headers.Authorization,'Bearer mock-only');
    assert.equal(options.redirect,'error');
    if(options.method==='POST'){
      assert.equal(JSON.parse(options.body).model,model);
      if(sent.length>3)throw Error('lost reply');
      return Response.json({id:'job1',status:'queued',model});
    }
    if(url.endsWith('/content'))return new Response('mock',{headers:{'Content-Type':'video/mp4'}});
    return Response.json({model,id:'job1',status:'completed'});
  }});
  const route=services((id,send)=>send(),async()=>true,{video:api.binding('video')});
  assert.equal((await route.video(request)).status,'queued');
  await assert.rejects(api.content('shot1'),{status:409});
  await assert.rejects(route.video(request),{status:409});
  await assert.rejects(api.poll('foreign'),{status:409});
  assert.equal((await api.poll('shot1')).status,'completed');
  assert.equal(await new Response(await api.content('shot1')).text(),'mock');
  const endpoint='https://api.meta.ai/v1/videos';
  assert.deepEqual(sent,[['POST',endpoint],['GET',endpoint+'/job1'],['GET',endpoint+'/job1/content']]);
  const lost={...request,requestId:'shot2'};
  await assert.rejects(route.video(lost),{status:502});
  await assert.rejects(route.video(lost),{status:409});
  assert.equal(sent.length,4);
  assert.equal(outbound.length,0);
  assert.equal((await allow.conversation(question)).text,'offline');
  assert.equal(outbound.length,1);
  assert.equal(JSON.parse(outbound[0].prompt).agent.path,'answer');
  assert(outbound[0].opts.schema);
  const chat={...question,data:{text:'列出没有素材的镜头',context:{shots:[{visual:'灯塔',linked:false},{visual:'船票',linked:true}]}}};
  ctx.inference.complete=async(prompt,opts)=>{
    outbound.push({prompt,opts});
    return outbound.length===2?{read:'unlinkedShots'}:{text:'灯塔',suggestions:[]};
  };
  assert.equal((await allow.conversation(chat)).text,'灯塔');
  assert.equal(outbound.length,3);
  assert.deepEqual(JSON.parse(outbound[2].prompt).shots,[{visual:'灯塔',linked:false}]);
  ctx.inference.complete=async()=>({read:'write'});
  await assert.rejects(allow.conversation(chat));
  const asset={asset:'sample',revision:2};
  const media={
    transcribe:{source:{...asset,mime:'audio/wav'}},
    dictation:{session:'a',index:0,rate:16000,pcm:[0,-1],final:false},
    referenceImage:{prompt:'蓝色',ratio:'9:16',references:[{...asset,use:'人物'},{asset:'scene',revision:3,use:'场景'}]},
    video:{prompt:'航行',seconds:30,references:[]},
    longVideo:{prompt:'航行',seconds:12,references:[{...asset,role:'previous'}],ratio:'9:16'},
    editing:{cuts:[{...asset,start:0,end:24}]}
  };
  for(const [branch,data] of Object.entries(media)){
    const method=branch==='referenceImage'?'image':branch;
    const input={...data,requestId:'req',project:'p',extra:'do not send'};
    const seen=[];
    const grant={approved:true,branch,requestId:'req',project:'p',session:'a',nextIndex:0,closed:false,
      assets:['video','dictation'].includes(branch)?[]:[{...asset,mime:data.source?.mime??'image/png',frames:24}]};
    if(branch==='referenceImage')grant.assets.push({asset:'scene',revision:3,mime:'image/jpeg'});
    if(branch==='longVideo')Object.assign(grant.assets[0],{role:'previous',mime:'video/mp4',frames:720,fps:24,rotation:0,size:'720x1280'});
    const provider={resolve:()=>grant,prepare:r=>({request:r}),invoke:async args=>{seen.push(args);return 'sent';}};
    const withProvider=services((id,send)=>{assert.equal(id,branch);return send();},async()=>true,{[branch]:provider});
    await assert.rejects(allow[method](input),{status:501});
    await assert.rejects(withProvider[method]({...input,project:''}),{status:422});
    await assert.rejects(withProvider[method]({...input,project:'foreign'}),{status:403});
    await assert.rejects(withProvider[method]({...input,requestId:'foreign'}),{status:403});
    if(branch==='dictation')await assert.rejects(withProvider[method]({...input,index:1}),{status:409});
    if(branch==='editing')await assert.rejects(withProvider[method]({...input,cuts:[{...asset,start:0,end:25}]}),{status:422});
    if(grant.assets.length){
      grant.assets[0].revision++;
      await assert.rejects(withProvider[method](input),{status:409});
      grant.assets[0].revision--;
    }
    assert.equal(seen.length,0);
    assert.equal(await withProvider[method](input),'sent');
    assert.deepEqual(seen,[{request:{requestId:'req',project:'p',...data}}]);
    let claimed=false;
    const jobs=[];
    Object.assign(grant,{request:core.mediaRequest(branch,input),model:'muse-video-2.0'});
    grant.assets.forEach((a,i)=>Object.assign(a,{fileId:i?'scene':'fixture',role:a.role??'image'}));
    const ports=core.mediaProviders({[branch]:{
      resolve:key=>key==='req'?grant:null,
      claim:async()=>!claimed&&(claimed=true),
      send:async job=>jobs.push(job)
    }});
    const callJob=services((id,send)=>send(),async()=>true,ports)[method];
    await assert.rejects(callJob({...input,project:'wrong'}),{status:403});
    if(branch==='referenceImage'){
      await assert.rejects(callJob({...input,references:[...data.references].reverse()}),{status:403});
      await assert.rejects(callJob({...input,ratio:'16:9'}),{status:403});
    }
    if(data.prompt)await assert.rejects(callJob({...input,prompt:'changed'}),{status:403});
    assert.equal(claimed,false);
    await callJob(input);
    await assert.rejects(callJob(input),{status:409});
    assert.equal(jobs.length,1);
    const {body}=jobs[0];
    assert.doesNotMatch(JSON.stringify(body),/do not send/);
    if(branch==='dictation')assert.deepEqual([...body.bytes],[0,0,255,255]);
    if(branch==='transcribe')assert.equal(body.source.fileId,'fixture');
    if(branch==='referenceImage'){
      assert.equal(body.ratio,'9:16');
      assert.deepEqual(body.images.map(r=>[r.fileId,r.use,r.revision]),[['fixture','人物',asset.revision],['scene','场景',3]]);
    }
    if(branch==='editing')assert.deepEqual([body.unit,body.cuts[0].end],['frame',24]);
    if(data.seconds){
      assert.deepEqual(body.shots.map(s=>[s.model,s.duration]),[['muse-video-2.0',data.seconds]]);
      assert.throws(()=>core.mediaRequest(branch,{...input,segments:[6,6]}));
    }
    if(branch==='longVideo'){
      assert.equal(body.shots[0].previous_video.file_id,'fixture');
      assert.equal(body.shots[0].ratio,'9:16');
      assert.throws(()=>core.mediaRequest(branch,{...input,references:[asset]}));
    }
  }
  assert.equal((await sync(actor,first)).status,409);
  assert.deepEqual((await Promise.all([call(create),call(create)])).map(r=>r.status).sort(),[200,409]);
  assert.equal((await call({op:'request',method:'GET',path:'/api/t/projects'})).data.length,1);
  const hashBytes=bytes=>createHash('sha256').update(bytes).digest('hex');
  const bytes=Buffer.alloc(680000,5);
  const start={op:'begin',path:'/api/files?name=manual.mp4',size:bytes.length,mime:'video/mp4',sha:hashBytes(bytes)};
  assert.equal((await call(start)).status,413);
  db.exec(core.transferPartsDDL);
  assert.equal((await call({...start,size:33*1024*1024})).status,413);
  const upload=(await call(start)).data.id;
  const finish={...start,op:'commit',method:'POST',expected:1,id:upload};
  for(let i=0;i*131072<bytes.length;i++){
    const data=bytes.subarray(i*131072,(i+1)*131072);
    const put={op:'put',id:upload,index:i,base64:data.toString('base64'),sha:hashBytes(data)};
    assert.equal((await call(put)).status,200);
    if(!i){
      assert.equal((await call(finish)).status,409);
      assert.deepEqual((await call(start)).data,{id:upload,received:[0]});
      assert.equal((await call(put)).status,200);
    }
  }
  assert.equal((await call(finish)).status,200);
  assert.equal((await call(finish)).status,409);
  const parts=[];
  for(let i=0;i*131072<bytes.length;i++)parts.push(Buffer.from((await call({op:'get',id:upload,index:i})).data.base64,'base64'));
  assert.deepEqual(Buffer.concat(parts),bytes);
  assert(db.prepare('SELECT length(body) n FROM mp_installation').get().n<8192);
  db.exec("UPDATE mp_installation SET state='locked'");
  assert.equal((await call({op:'get',id:upload,index:0})).status,403);
  assert.equal((await call(read)).data.entryReady,false);
  assert.equal((await call(create)).status,403);
  appendFileSync(join(server,'adapter.ts'),' ');
  assert.throws(()=>verify(dir,dir,target.slug));
});

test('compiled evidence binds the target, both captures and both original inventories',async t=>{
  const kit=mkdtempSync(join(tmpdir(),'mp-kit-'));
  t.after(()=>rmSync(kit,{recursive:true,force:true}));
  const {tag,files}=await buildHost(join(kit,'hatch'));
  const manifest=sources();
  const item=(path,content)=>({path,bytes:Buffer.byteLength(content),sha256:createHash('sha256').update(content).digest('hex')});
  const originals=[...manifest.files,...manifest.server,item('manifest.json',JSON.stringify(manifest,null,2)+'\n')];
  const actual=[...files,item('server/src/target.ts',`export const target={slug:"offline",build:"${tag}"};\n`)];
  const put=(name,data)=>writeFileSync(join(kit,name+'.json'),JSON.stringify(data));
  const staged=join(kit,'stage'),mounted=join(kit,'mounted');
  stage(staged);
  const manifestPath=join(staged,'manifest.json');
  writeFileSync(manifestPath,JSON.stringify(manifest,null,2)+'\n');
  cpSync(join(kit,'hatch'),mounted,{recursive:true});
  writeFileSync(join(mounted,'server/src/target.ts'),`export const target={slug:"offline",build:"${tag}"};\n`);
  const collect=phase=>measure(phase,'hatch',staged,mounted,'offline',kit,kit);
  assert.throws(()=>collect('after'));
  assert.equal(collect('before').originals,originals.length);
  assert.throws(()=>collect('before'));
  appendFileSync(manifestPath,' ');
  assert.throws(()=>collect('after'));
  writeFileSync(manifestPath,JSON.stringify(manifest,null,2)+'\n');
  assert.equal(collect('after').mounted,actual.length);
  const check=(target='offline')=>verifyCompiled({target,build:tag},kit,'hatch',kit);
  const receipt=check();
  assert.deepEqual(receipt.received,manifest.files);
  assert.deepEqual(receipt.serverReceived,manifest.server);
  assert.deepEqual(receipt.evidence,{});
  assert.deepEqual(receipt.built,[]);
  assert.equal(receipt.build,tag);
  const live=ownerPage=>verifyCompiled({target:'offline',build:tag,effective:true,frontend:{ownerPage}},kit,'hatch',kit);
  const observed={initialBuild:tag,reopenedBuild:tag,evidence:'offline first',reopenEvidence:'offline reopen',
    operator:'owner',authorizationEvidence:'offline consent',environment:'host',private:true,target:'offline'};
  assert.equal(live(observed).build,tag);
  assert.throws(()=>live(null),/同构建标签/);
  assert.throws(()=>live({...observed,reopenedBuild:'old'}),/同构建标签/);
  assert.throws(()=>live({...observed,initialBuild:'old'}),/同构建标签/);
  assert.throws(()=>live({...observed,evidence:' '}),/页面证据/);
  assert.throws(()=>check('other'));
  put('capture-after-build',{tag,configured:true,actual:actual.slice(1)});
  assert.throws(()=>check());
  put('capture-after-build',{tag,configured:true,actual});
  put('stage-received',{files:originals.slice(1)});
  assert.throws(()=>check());
});

test('two durable import rounds, idempotent retry and atomic rejection of collisions',async()=>{
  const {conditionalStore,importTables}=await import('../prototype/install/records.mjs');
  const scope={user:'a',target:'copy',version:'1',build:'b'};
  let state={...scope,entryReady:true,body:'[]',seq:0};
  const store=conditionalStore(async()=>state,async(_,seq,body)=>{
    state={...state,body,seq:seq+1};
    return state.seq;
  });
  const a={kind:'projects',id:'train',value:{id:'train',title:'Train'}};
  const run=(i,rows=[a])=>importTables(store,scope,rows,'copy',i);
  const first=await run(1);
  assert.deepEqual(await run(1),first);
  assert.equal(state.seq,1);
  assert.deepEqual((await run(2)).idMap,first.idMap);
  const before=state;
  await assert.rejects(run(3,[{kind:'ideas',id:'new',value:{id:'new'}},{...a,value:{id:'train',title:'Changed'}}]),{status:409});
  assert.equal(state,before);
  assert.equal(state.seq,2);
});

test('Video 2 uses scoped file IDs, exact timing and separate polling; never silently trims references',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'mp-video2-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  await buildHost(dir);
  const {video2Request,video2Job}=await import(join(dir,'server/src/core.mjs'));
  const model='muse-video-2.0';
  const assets=[
    {asset:'a',revision:2,role:'image',fileId:'file-a',mime:'image/png'},
    {asset:'b',revision:2,role:'video',videoId:'video_b',mime:'video/mp4',frames:96,size:'1280x720',fps:24,rotation:0},
    {asset:'c',revision:2,role:'audio',fileId:'file-c',mime:'audio/wav',bytes:1000}
  ];
  const grant={approved:true,model,branch:'video',requestId:'req',project:'p',assets};
  const input={requestId:'req',project:'p',prompt:'@Image1 @Video1 @Audio1',seconds:30,
    references:assets.map(({asset,revision,role})=>({asset,revision,role})),apiKey:'discard',reference_videos:[{video_url:'untrusted'}]};
  const map=(q={},g={})=>video2Request('video',{...input,...q},{...grant,...g});
  assert.deepEqual(map(),{model,prompt:input.prompt,duration:30,resolution:'720p',ratio:'16:9',
    reference_images:[{file_id:'file-a'}],reference_videos:[{video_id:'video_b'}],reference_audios:[{file_id:'file-c'}]});
  for(const q of [{seconds:3},{seconds:31},{seconds:4.5},{ratio:'2:1'},{prompt:'@video1'},{prompt:'@Image2'},{cuts:[]}])
    assert.throws(()=>map(q),{status:422});
  for(const g of [{approved:false},{project:'x'},{requestId:'x'},{branch:'longVideo'},{assets:[]}])
    assert.throws(()=>map({},g),{status:403});
  for(const patch of [{fps:25},{rotation:90},{frames:721},{frames:95},{size:'1920x1080'}])
    assert.throws(()=>map({},{assets:[assets[0],{...assets[1],...patch},assets[2]]}),{status:422});
  assert.throws(()=>map({},{assets:[{...assets[0],revision:3},...assets.slice(1)]}),{status:409});
  const previous={...assets[1],role:'previous'};
  const continuation=(ratio='16:9')=>video2Request('longVideo',{...input,prompt:'Continue',seconds:4,references:[previous],ratio},
    {...grant,assets:[previous],branch:'longVideo'});
  assert.deepEqual(continuation().previous_video,{video_id:'video_b'});
  assert.throws(()=>continuation('9:16'),{status:422});
  const job={model,id:'video_A',status:'queued'};
  assert.equal(video2Job(job).poll,'/v1/videos/video_A');
  assert.equal(video2Job({...job,status:'in_progress'},job.id).poll,'/v1/videos/video_A');
  assert.throws(()=>video2Job(job,'video_B'),{status:409});
  assert.equal(video2Job({...job,status:'completed'},job.id).content,'/v1/videos/video_A/content');
  assert.deepEqual(video2Job({...job,status:'failed',error:{retryable:false}}),{id:job.id,status:'failed',retryable:false});
});

test('workspace transfer between separate SQLite files preserves bytes, keeps destination locked and rejects replay',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'mp-move-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const {tag}=await buildHost(dir);
  const server=join(dir,'server/src');
  const core=await import(join(server,'core.mjs'));
  const ts=['adapter.ts','actions.ts'].map(f=>stripTypeScriptTypes(readFileSync(join(server,f),'utf8'))
    .replace(/^import .*;$/gm,'').replace(/^export /gm,'')).join('\n');
  const z=new Proxy(()=>{}, {get:()=>z,apply:()=>z});
  const connect=new Function('defineAction','z','sql','target',...Object.keys(core),ts+'\nreturn {Actions,installer};');
  async function space(slug,fresh){
    const db=new DatabaseSync(join(dir,slug+'.sqlite'));
    if(fresh)db.exec(readFileSync(join(dir,'schema.sql'),'utf8'));
    const {Actions,installer}=connect(a=>a,z,sql,{slug,build:tag},...Object.values(core));
    const ctx={viewer:{source:'local',authenticated:true,isOwner:true,userId:'a',ownerUserId:'a',spaceSlug:slug},
      slug,invocationId:'call',db:()=>({all:async({text,values})=>db.prepare(text).all(...values)})};
    const service=await installer(ctx),{scope}=service;
    const call=async q=>JSON.parse((await Actions.musepot.handler(ctx,{payload:JSON.stringify(q)})).result);
    if(fresh){
      const progress=steps.map(step=>({step,item:'阶段结论',result:'通过',at:new Date().toISOString(),evidence:'offline',counts:'1/1',next:'continue'}));
      const actor={...scope,verified:true,permission:'installationSync'};
      assert.equal((await service.sync(actor,core.syncRequest({...scope,progress},scope,null))).status,200);
    }
    const unlock=async(migration,expected=200,approved=migration?.grant.sha256)=>{
      const {seq,hash}=await service.load();
      const admin={...scope,verified:true,permission:'deliver'};
      const record={...admin,seq,hash,limits:[],migrationSha256:migration?.grant.sha256};
      assert.equal((await service.deliver(admin,{...record,installationExit:0},{...record,approved:true,migrationSha256:approved},migration)).status,expected);
    };
    return {db,call,unlock,...service};
  }
  const a=await space('source',true),b=await space('destination',true);
  const out={...a.scope,permission:'export',verified:true,approved:true,peer:b.scope.user};
  assert.equal((await a.exportWorkspace(out)).status,409);
  await a.unlock();
  const project={op:'request',method:'POST',path:'/api/projects/quick-create',expected:0,body:{title:'灯塔'}};
  assert.equal((await a.call(project)).status,200);
  const bytes=Buffer.alloc(131329,10);
  const digest=b=>createHash('sha256').update(b).digest('hex');
  const file={path:'/api/files?name=test.bin',size:bytes.length,mime:'application/octet-stream',sha:digest(bytes)};
  const start=await a.call({op:'begin',...file});
  const id=start.data.id;
  await assert.rejects(a.exportWorkspace(out),{status:409});
  for(let i=0;i<2;i++){
    const chunk=bytes.subarray(i*131072,(i+1)*131072);
    assert.equal((await a.call({op:'put',id,index:i,base64:chunk.toString('base64'),sha:digest(chunk)})).status,200);
  }
  assert.equal((await a.call({op:'commit',id,expected:1})).status,409);
  assert.equal((await a.call({op:'commit',method:'POST',...file,id,expected:1})).status,200);
  assert.equal((await a.exportWorkspace({...out,verified:false})).status,403);
  const copy=await a.exportWorkspace(out);
  assert.equal(copy.stats.bytes,bytes.length);
  assert(!copy.raw.includes('entryReady'));
  const restore={...b.scope,permission:'restore',verified:true,approved:true,peer:a.scope.user,sha256:copy.sha256};
  assert.equal((await b.restoreWorkspace(restore,copy.raw+' ')).status,403);
  assert.equal((await b.restoreWorkspace({...restore,peer:'f'.repeat(64)},copy.raw)).status,409);
  const corrupted=JSON.parse(copy.raw);
  corrupted.body=corrupted.body.replace(digest(bytes),'0'.repeat(64));
  const raw=JSON.stringify(corrupted);
  await assert.rejects(b.restoreWorkspace({...restore,sha256:digest(raw)},raw),{status:422});
  const get={op:'request',method:'GET',path:'/api/t/projects'};
  assert.equal((await b.call(get)).status,403);
  const results=await Promise.all([b.restoreWorkspace(restore,copy.raw),b.restoreWorkspace(restore,copy.raw)]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  assert.equal((await b.call(get)).status,403);
  assert.equal((await b.call({op:'restoreWorkspace',raw:copy.raw})).status,403);
  b.db.close();
  const reopened=await space('destination',false);
  assert.equal((await reopened.restoreWorkspace(restore,copy.raw)).status,409);
  await reopened.unlock(undefined,409);
  await reopened.unlock({grant:restore,raw:copy.raw});
  assert.deepEqual(await reopened.call(get),await a.call(get));
  const parts=await Promise.all([0,1].map(async index=>Buffer.from((await reopened.call({op:'get',id,index})).data.base64,'base64')));
  assert.deepEqual(Buffer.concat(parts),bytes);
  assert.equal((await reopened.call(project)).status,409);
  assert.equal((await a.exportWorkspace(out)).sha256,copy.sha256);
  // The full reference project exceeds 512 KiB once its six JPEGs are encoded.
  const sample=JSON.parse(readFileSync(new URL('../docs/reference-data.json',import.meta.url)));
  const records=Object.entries(sample.tables).flatMap(([kind,rows])=>rows.map(value=>({kind,id:value.id,value})));
  for(const {id,base64} of sample.files){
    records.push({kind:'_parts',id:id+':0',value:{id,index:0,sha:digest(Buffer.from(base64,'base64')),base64}});
  }
  const body=JSON.stringify(records);
  assert(Buffer.byteLength(body)>512*1024);
  const c=await space('large',true);
  const full=JSON.stringify({...JSON.parse(copy.raw),destination:c.scope.user,body});
  const approval={...restore,...c.scope,sha256:digest(full)};
  await assert.rejects(c.restoreWorkspace(approval,full),{status:413});
  assert.equal(c.db.prepare("SELECT seq FROM mp_installation").get().seq,0);
  const split={...approval,splitMedia:true};
  c.db.exec(`CREATE TRIGGER stop_stage BEFORE INSERT ON mp_transfer_parts
    WHEN (SELECT count(*) FROM mp_transfer_parts)=2 BEGIN SELECT RAISE(ABORT,'interrupted'); END`);
  await assert.rejects(c.restoreWorkspace(split,full),/interrupted/);
  assert.equal(c.db.prepare("SELECT seq FROM mp_installation").get().seq,0);
  assert.equal((await c.verifyWorkspace(split,full)).status,409);
  c.db.exec('DROP TRIGGER stop_stage');
  const moved=await c.restoreWorkspace(split,full);
  assert.equal(moved.status,200);
  assert.deepEqual(moved.stats,{files:6,bytes:435710,records:44});
  assert.equal((await c.restoreWorkspace(split,full)).status,409);
  assert.equal(c.db.prepare('SELECT count(*) n FROM mp_transfer_parts').get().n,6);
  assert.equal((await c.call(get)).status,403);
  c.db.close();
  const d=await space('large',false);
  assert.equal((await d.verifyWorkspace({...split,approved:false},full)).status,403);
  assert.deepEqual(await d.verifyWorkspace(split,full),moved);
  await d.unlock({grant:split,raw:full});
  const again=await d.exportWorkspace({...out,...d.scope,peer:a.scope.user,splitMedia:true});
  assert.equal(JSON.parse(again.raw).body,body);
  for(const {id,base64} of sample.files)
    assert.equal((await d.call({op:'get',id,index:0})).data.base64,base64);
  assert.equal((await d.call(get)).data[0].title,sample.tables.projects[0].title);
  d.db.exec("UPDATE mp_transfer_parts SET base64='AAAA'");
  assert.equal((await d.call({op:'get',id:sample.files[0].id,index:0})).status,500);
  await assert.rejects(d.exportWorkspace({...out,...d.scope,peer:a.scope.user,splitMedia:true}));
  d.db.close();
  // Real installer methods, two independent files, interrupted staging and fresh verification.
  const e=await space('detached',true);
  const media=Buffer.alloc(270000,27);
  const info={path:'/api/files?name=test.mp4',size:media.length,mime:'video/mp4',sha:digest(media)};
  const video=(await a.call({op:'begin',...info})).data.id;
  for(let index=0;index<3;index++){
    const buf=media.subarray(index*131072,(index+1)*131072);
    assert.equal((await a.call({op:'put',id:video,index,sha:digest(buf),base64:buf.toString('base64')})).status,200);
  }
  assert.equal((await a.call({op:'commit',method:'POST',...info,id:video,expected:2})).status,200);
  const send={...out,splitMedia:true,peer:e.scope.user};
  const packet=await a.exportWorkspace(send);
  const manifest=JSON.parse(packet.raw);
  assert.equal(manifest.format,'musepot-workspace-2');
  const ids=[...new Set(JSON.parse(manifest.body).filter(r=>r.kind==='_parts'&&r.value.stored).map(r=>r.value.stored))];
  assert.equal(ids.length,2);
  const receive={...restore,...e.scope,splitMedia:true,sha256:packet.sha256};
  assert.equal((await e.restoreWorkspace({...receive,splitMedia:false},packet.raw)).status,409);
  assert.equal((await a.exportPart(send,manifest.seq+1,ids[0])).status,409);
  for(const id of ids){
    const part=await a.exportPart(send,manifest.seq,id);
    assert.equal(part.status,200);
    assert.equal((await e.stagePart(receive,packet.raw,id,'bad')).status,422);
    assert.equal((await e.stagePart({...receive,verified:false},packet.raw,id,part.data)).status,403);
    for(let i=0;i<2;i++)assert.equal((await e.stagePart(receive,packet.raw,id,part.data)).status,200);
    if(id===ids[0]){
      await assert.rejects(e.restoreWorkspace(receive,packet.raw));
      assert.equal(e.db.prepare('select seq from mp_installation').get().seq,0);
    }
  }
  assert.equal((await e.restoreWorkspace(receive,packet.raw)).status,200);
  assert.equal((await e.restoreWorkspace(receive,packet.raw)).status,409);
  e.db.close();
  const back=await space('detached',false);
  assert.equal((await back.verifyWorkspace(receive,packet.raw)).status,200);
  const migration={grant:receive,raw:packet.raw};
  await back.unlock(undefined,409);
  await back.unlock(migration,403,'0'.repeat(64));
  await back.unlock({...migration,raw:packet.raw+' '},403);
  const old=back.db.prepare('select * from mp_transfer_parts limit 1').get();
  back.db.prepare("UPDATE mp_transfer_parts SET base64='AAAA' WHERE digest=?").run(old.digest);
  await assert.rejects(back.verifyWorkspace(receive,packet.raw));
  await assert.rejects(back.unlock(migration),/Invalid stored fragment/);
  assert.equal((await back.call(get)).status,403);
  back.db.prepare('UPDATE mp_transfer_parts SET base64=? WHERE digest=?').run(old.base64,old.digest);
  await back.unlock(migration);
  assert.equal((await back.call(get)).status,200);
  assert.equal((await back.verifyWorkspace(receive,packet.raw)).status,409);
  back.db.close();
  a.db.close();reopened.db.close();
});
