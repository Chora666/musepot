import test from 'node:test';
import assert from 'node:assert/strict';
import {setup,scope,caller,get,post,hash,encode} from './business-fixture.mjs';

test('business gate and revision checks run before any business mutation',async t=>{
  const h=await setup(t);
  const write={...post('/api/projects/quick-create',{},0),entryReady:true,verified:true};
  for(const who of [null,{}, {...caller,verified:false},{...caller,permission:'installationSync'},
    ...Object.keys(scope).map(k=>({...caller,[k]:'wrong'}))])
    assert.equal((await h.act(who,write)).status,403);
  h.store.ready=false;
  for(const q of [write,get('/api/t/projects'),{op:'get'},{op:'begin'},{op:'put'},{op:'commit'}])
    assert.equal((await h.run(q)).status,403);
  h.store.ready=true;
  h.store.build='retired';
  assert.equal((await h.run(write)).status,403);
  h.store.build=scope.build;
  assert.equal((await h.run({...write,expected:undefined})).status,409);
  assert.equal((await h.run(post('/api/t/messages',{memory:'unsafe'},0))).status,403);
  assert.equal((await h.run(get('/api/t/_meta'))).status,501);
  assert.equal((await h.run(get('/api/t/__proto__'))).status,501);
  assert.equal((await h.run(post('/api/unknown',{},0))).status,501);
  assert.equal(h.count(),0);
  h.sql("CREATE TRIGGER fail BEFORE INSERT ON musepot_records WHEN new.kind='canvases' BEGIN SELECT RAISE(ABORT,'private'); END");
  assert.deepEqual(await h.run(write),{status:500,error:'Workspace transaction failed'});
  assert.equal(h.count(),0);
  h.sql('DROP TRIGGER fail');
  const concurrent=await Promise.all([h.run(write),h.run(write)]);
  assert.deepEqual(concurrent.map(r=>r.status),[200,409]);
  assert.equal(concurrent[0].revision,1);
  assert.equal((await h.run(get('/api/t/projects'))).data[0].title,'项目1');
  h.sql("CREATE TRIGGER skip BEFORE UPDATE ON musepot_records WHEN new.kind='projects' BEGIN SELECT RAISE(IGNORE); END");
  const project='/api/t/projects/'+concurrent[0].data.project_id;
  assert.equal((await h.run({...post(project,{story:'ignored'},1),method:'PATCH'})).status,500);
  assert.equal((await h.run(get(project))).revision,1);
  assert.deepEqual((await h.run(get('/api/t/story_versions'))).data,[]);
  for(const identity of [{...scope,user:'other'},{...scope,target:'second'}]){
    const response=await h.other(identity)({...caller,...identity},get('/api/t/projects'));
    assert.deepEqual(response,{status:200,revision:0,data:[]});
  }
});

test('canvas ownership, grouping, atomic movement and recycling preserve references',async t=>{
  const {run}=await setup(t);
  let rev=0;
  async function add(path,body,expected=200){
    const r=await run(post('/api/'+path,body,rev));
    assert.equal(r.status,expected,JSON.stringify(r));
    if(r.status===200)assert.equal(r.revision,++rev);
    return r.data;
  }
  const board=await add('projects/quick-create',{});
  const other=await add('projects/quick-create',{});
  const node={canvas_id:board.id,type:'text',x:10,y:15,data:{text:'line'}};
  const a=await add('t/canvas_nodes',node);
  const b=await add('t/canvas_nodes',{...node,type:'video'});
  const c=await add('t/canvas_nodes',{...node,canvas_id:other.id});
  const edge={canvas_id:board.id,from_id:a.id,to_id:b.id};
  const e=await add('t/canvas_edges',edge);
  for(const item of [edge,{...edge,from_id:c.id},{...edge,from_id:b.id},{...edge,from_id:b.id,to_id:a.id}])
    await add('t/canvas_edges',item,409);
  const path='canvas/'+board.id+'/';
  const group={project_id:board.project_id,node_ids:[a.id,b.id]};
  const shot=await add(path+'group',group);
  assert.equal(shot.visual,'line');
  await add(path+'group',group,409);
  await add(path+'ungroup',{shot:shot.id});
  const move={id:a.id,before:{x:10,y:15},after:{x:99,y:120}};
  await add(path+'nodes',{action:'move',items:[move,{...move,id:c.id}]},409);
  assert.equal((await run(get('/api/t/canvas_nodes/'+a.id))).data.x,10);
  await add(path+'nodes',{action:'move',items:[move]});
  await add(path+'nodes',{action:'delete',items:[a,b]});
  assert.deepEqual((await run(get('/api/t/canvas_edges'))).data,[]);
  await add(path+'nodes',{action:'restore',items:[a,b]});
  assert.equal((await run(get('/api/t/canvas_edges'))).data[0].id,e.id);
});

test('category migration and merging keep scoped ideas local and reject malformed batches atomically',async t=>{
  const {run,reopen}=await setup(t);
  let rev=0;
  async function send(path,body,status=200){
    const r=await run(post('/api/'+path,body,rev));
    assert.equal(r.status,status,JSON.stringify(r));
    if(status===200)assert.equal(r.revision,++rev);
    return r.data;
  }
  const {project_id}=await send('projects/quick-create',{});
  const category=await send('categories',{name:'Drafts'});
  const entry={scope_project_id:project_id,category:category.name};
  const a=await send('t/ideas',{...entry,text:'a'});
  const b=await send('t/ideas',{...entry,text:'b'});
  const free=await send('t/ideas',{text:'c'});
  await send('t/ideas/batch',{ids:[a.id,null],patch:{text:'wrong'}},400);
  await send('ideas/merge',{ids:[free.id,b.id]},409);
  await send('categories/'+category.id+'/rename',{name:'Notes'});
  const merged=await send('ideas/merge',{ids:[a.id,b.id]});
  assert.equal(merged.category,'Notes');
  assert.equal(merged.text,'a\n\nb');
  await send('categories/'+category.id+'/remove',{to:'台词'});
  reopen();
  const ideas=(await run(get('/api/t/ideas?scope_project_id='+project_id))).data;
  assert.equal(ideas.length,3);
  assert.ok(ideas.every(i=>i.category==='台词'));
  assert.equal((await run(get('/api/t/project_ideas?idea_id='+merged.id))).data.length,1);
  assert.equal((await run(get('/api/t/ideas'))).data.length,4);
  const project='/api/t/projects/'+project_id;
  assert.equal((await run({...post(project,{},rev),method:'DELETE'})).status,200);
  rev++;
  await send('t/projects/'+project_id+'/restore',{});
  assert.equal((await run(get('/api/t/idea_links?a_id='+merged.id))).data.length,2);
});

test('resume verifies chunks, rejects corrupt or stale commits, and never publishes partial files',async t=>{
  const {run,sql}=await setup(t);
  const bytes=Buffer.from('example');
  const begin={op:'begin',path:'/api/files?name=test',sha:hash(bytes),size:bytes.length,mime:'image/png'};
  const {id}= (await run(begin)).data;
  const put={op:'put',id,index:0,sha:hash(bytes),base64:encode(bytes)};
  const commit={...begin,op:'commit',method:'POST',id,expected:0};
  assert.equal((await run(commit)).status,409);
  assert.equal((await run({...put,sha:'broken'})).status,422);
  assert.equal((await run(put)).revision,0);
  assert.equal((await run(put)).revision,0);
  assert.deepEqual((await run(begin)).data,{id,received:[0]});
  assert.equal((await run({...commit,expected:1})).status,409);
  assert.equal((await run({...commit,path:'/api/import/markdown'})).status,409);
  assert.deepEqual((await run(get('/api/t/files'))).data,[]);
  assert.equal((await run(commit)).revision,1);
  assert.equal((await run(commit)).status,409);
  const mismatch={...begin,sha:hash('another')};
  const next=(await run(mismatch)).data;
  await run({...put,id:next.id});
  assert.equal((await run({...commit,expected:1,id:next.id,sha:mismatch.sha})).status,422);
  assert.equal((await run(get('/api/t/files'))).data.length,1);
  sql("DELETE FROM musepot_records WHERE kind='_parts'");
  assert.equal((await run(post('/api/library/reference',{file:id},1))).status,409);
  assert.deepEqual((await run(get('/api/t/assets'))).data,[]);
});

test('conditional publication scopes reads, rejects stale writers and discards failed drafts',async()=>{
  const {conditionalStore}=await import('../prototype/install/records.mjs');
  const {businessAction}=await import('../prototype/install/business.mjs');
  const row={...scope,entryReady:true,seq:0,body:'[]'};
  const store=conditionalStore(async()=>({...row}),async(_,seq,body)=>{
    if(!row.entryReady||seq!==row.seq)return null;
    row.body=body;
    return ++row.seq;
  });
  const act=businessAction(scope,store);
  const create=()=>act(caller,post('/api/projects/quick-create',{},0));
  const both=await Promise.all([create(),create()]);
  assert.deepEqual(both.map(r=>r.status).sort(),[200,409]);
  assert.equal((await act(caller,get('/api/t/projects'))).data.length,1);
  const saved={...row};
  await assert.rejects(store.transaction(scope,async tx=>{await tx.remove('_meta','revision');throw Error('abort');}),/abort/);
  await assert.rejects(store.transaction(scope,tx=>tx.put('files','big','中'.repeat(180000))),{status:413});
  assert.deepEqual(row,saved);
  await assert.rejects(store.transaction({...scope,user:'peer'},()=>{}),{status:403});
  row.entryReady=false;
  assert.equal((await create()).status,403);
});

test('manual returns stay on the original shot and require explicit adoption',async t=>{
  const h=await setup(t);
  await h.store.transaction(scope,async tx=>{
    const seed=(table,id,fields={})=>tx.put(table,id,{id,deleted_at:null,...fields});
    await seed('projects','p');
    await seed('shots','s',{project_id:'p',updated_at:7,studio:{materials:[{file:'img',name:'ref'}]}});
    await seed('files','img',{mime:'image/jpeg',size:1500});
    await seed('files','clip',{mime:'video/webm',size:10000});
    await seed('files','next',{mime:'video/mp4',size:5000});
  });
  const body={shot:'s',project:'p',revision:7,video:true,prompt:'fixture',aspect:'16:9',label:'S1',
    seconds:10,refs:[{file:'img',use:'style'}],file:'clip',poster:'img'};
  const save=(changes,rev=0)=>h.run(post('/api/takes/manual',{...body,...changes},rev));
  for(const changes of [{project:'other'},{revision:6},{refs:[{file:'other',use:'style'}]}])
    assert.equal((await save(changes)).status,409);
  assert.equal((await save({file:'img'})).status,422);
  const first=await save({});
  assert.equal(first.status,200);
  assert.equal(first.data.stage,'手动导回');
  h.reopen();
  const shot=async()=>(await h.run(get('/api/t/shots/s'))).data;
  assert.equal((await shot()).chosen??null,null);
  const previous={take:first.data.id,file:'clip'};
  assert.equal((await save({file:'next',previous:{...previous,file:'img'}},1)).status,409);
  const next=await save({file:'next',previous},1);
  assert.equal(next.status,200);
  assert.deepEqual(next.data.spec.previous,previous);
  assert.equal((await h.run(post('/api/takes/adopt',{shot:'s',take:next.data.id,previous:null},2))).status,200);
  h.reopen();
  assert.equal((await shot()).chosen,next.data.id);
  assert.equal((await h.run(get('/api/t/takes'))).data.length,2);
});

test('private chat answers in text once, reads the open project and saves nothing on failure',async t=>{
  const h=await setup(t);
  const board=(await h.run(post('/api/projects/quick-create',{},0))).data;
  const node=(await h.run(post('/api/t/canvas_nodes',{canvas_id:board.id,type:'text',x:0,y:0,title:'雨夜站台',data:{text:'末班灯亮起'}},1))).data;
  const body={text:'你可以干什么',refs:[{kind:'node',id:node.id}],context:{canvasId:board.id},request_id:'r1'};
  const calls=[];
  const run=h.chatting(async(prompt,system)=>{calls.push({prompt,system});return {text:'我可以陪你理剧情。'};});
  assert.equal((await run(post('/api/chat/send',body,1))).status,409);
  assert.equal((await run(post('/api/chat/send',{...body,refs:[{kind:'upload',id:'a'}]},2))).status,422);
  assert.equal(calls.length,0);
  const sent=await run(post('/api/chat/send',body,2));
  assert.equal(sent.status,200);
  assert.equal(sent.revision,3);
  const [user,muse]=sent.data.messages;
  assert.deepEqual([user.role,user.status,user.text,user.refs[0].title],['user','done','你可以干什么','雨夜站台']);
  assert.deepEqual([muse.role,muse.status,muse.text,muse.reply_to],['muse','done','我可以陪你理剧情。',user.id]);
  assert.deepEqual(muse.reply,{candidates:[]});
  const prompt=JSON.parse(calls[0].prompt);
  assert.equal(prompt.canvas.cards[0].text,'末班灯亮起');
  assert.equal(prompt.project.title,'项目1');
  assert.match(calls[0].system,/用户还需确认生成/);
  assert.equal((await run(get('/api/t/messages?conversation_id='+sent.data.conversation.id))).data.length,2);
  assert.equal((await run(post('/api/chat/send',body,3))).status,409);
  assert.equal(calls.length,1);
  const next=await run(post('/api/chat/send',{conversation_id:sent.data.conversation.id,text:'继续',context:{projectId:board.project_id},refs:[],request_id:'r2'},3));
  assert.equal(next.status,200);
  assert.equal(JSON.parse(calls[1].prompt).project.title,prompt.project.title);
  assert.match(calls[1].prompt,/我可以陪你理剧情/);
  const before=h.count();
  const broken=h.chatting(async()=>{throw Error('quota');});
  assert.deepEqual(await broken(post('/api/chat/send',{...body,request_id:'r3'},4)),{status:422,error:'没收到回复，这条消息未保存，请重新发送'});
  const changed=h.chatting(async()=>{await h.run(post('/api/t/ideas',{text:'旁路修改'},4));return {text:'迟到'};});
  assert.equal((await changed(post('/api/chat/send',{...body,request_id:'r4'},4))).status,409);
  assert.equal(h.count(),before+1);
  assert.equal((await h.run(post('/api/chat/send',{...body,request_id:'r5'},5))).status,501);
});

test('private chat proposals are bound to user references, reviewed once and survive reopening',async t=>{
  const h=await setup(t);
  let revision=0,reply,selected;
  const call=h.chatting(async prompt=>{selected=JSON.parse(prompt).selected;return {text:'待确认',...reply};});
  const send=async(action,refs=[],context={},extra={})=>{
    reply={action,title:'海边',content:'白塔',aspect:'9:16',seconds:12,...extra};
    const files=await call(get('/api/chat/images?refs='+encodeURIComponent(JSON.stringify(refs))));
    assert.equal(files.status,200,files.error);
    assert.equal(files.revision,revision);
    const images=files.data.map(f=>({...f,dataBase64:'/9j/2Q=='}));
    const input={text:'画面',request_id:'req'+revision,refs,context};
    if(images.length){
      assert.equal((await call(post('/api/chat/send',input,revision))).status,409);
      assert.equal((await call(post('/api/chat/send',{...input,images:[{...images[0],sha256:'other'}]},revision))).status,409);
      assert.equal((await call(post('/api/chat/send',{...input,images:[{...images[0],dataBase64:'bad'}]},revision))).status,422);
    }
    const r=await call(post('/api/chat/send',{...input,images},revision));
    assert(!JSON.stringify(r).includes('dataBase64'));
    assert.equal(r.status,200,r.error);
    revision=r.revision;
    return r.data.messages[1];
  };
  const apply=async(m,status=200,body={})=>{
    const r=await call(post('/api/chat/'+m.id+'/apply-plan',body,revision));
    assert.equal(r.status,status,r.error);
    if(status===200)revision=r.revision;
    return r.data;
  };
  const list=async table=>(await h.run(get('/api/t/'+table))).data;
  const first=await send('text');
  assert.equal((await list('projects')).length,0);
  await apply(first,400,{content:'覆盖'});
  const {node}=await apply(first);
  h.reopen();
  assert.equal((await apply(first)).node.id,node.id);
  assert.equal((await list('canvas_nodes')).length,1);
  const context={canvasId:node.canvas_id},refs=[{kind:'node',id:node.id}];
  const edit=await send('replace',refs,context,{content:'红塔',id:'other'});
  const old=await send('replace',refs,context);
  assert.equal((await list('canvas_nodes'))[0].data.text,'白塔');
  assert.equal((await apply(edit)).node.data.text,'红塔');
  await apply(old,409);
  assert.equal((await send('replace',[],context)).reply.plan,undefined);
  assert.equal((await send('delete',refs,context)).reply.plan,undefined);
  assert.equal((await send('video',refs,context,{seconds:60})).reply.plan,undefined);
  async function file(name,mime,bytes){
    const meta={path:'/api/files?name='+name,mime,size:bytes.length,sha:hash(bytes)};
    const {id}=(await call({op:'begin',...meta})).data;
    assert.equal((await call({op:'put',id,index:0,sha:meta.sha,base64:encode(bytes)})).status,200);
    const r=await call({op:'commit',method:'POST',...meta,id,expected:revision});
    assert.equal(r.status,200);
    revision=r.revision;
    return {kind:'upload',id};
  }
  const doc=await file('notes.md','text/markdown',Buffer.from('蓝天'.repeat(1200)));
  const pic=await file('sky.webp','image/webp',Buffer.from('synthetic image'));
  const proposal=await send('image',[...refs,doc,pic],context,{refs:['other']});
  assert.equal(selected[1].text.length,2000);
  assert.equal(selected[2].text,undefined);
  assert.deepEqual(selected[2].images,[1]);
  const image=(await apply(proposal)).node;
  assert.equal(image.data.refs.length,1);
  assert.equal(image.data.refs[0].file,pic.id);
  assert.equal((await list('canvas_edges'))[0].from_id,node.id);
  assert.equal((await list('canvas_edges'))[0].reference.contextOnly,true);
  const five=[pic];
  for(let i=1;i<5;i++)five.push(await file(i+'.png','image/png',Buffer.from('test '+i)));
  const resolve=items=>call(get('/api/chat/images?refs='+encodeURIComponent(JSON.stringify(items))));
  assert.equal((await resolve(five)).status,422);
  assert.deepEqual((await resolve([pic,...five.slice(0,4)])).data.map(f=>f.id),five.slice(0,4).map(r=>r.id));
  const video=(await apply(await send('video',[pic],context))).node;
  assert.deepEqual(video.data.params,{aspect:'9:16',duration:12});
  h.reopen();
  assert.equal((await list('canvas_nodes')).length,3);
  assert.equal((await list('gen_tasks')).length,0);
});

test('MP-098 private chat sees library video files, attaches into empty node, creates new node when occupied, and keeps shared files on purge',async t=>{
  const h=await setup(t);
  let revision=0,reply,seenPrompt;
  const call=h.chatting(async prompt=>{seenPrompt=JSON.parse(prompt);return {text:'已整理方案',...reply};});
  async function upload(name,mime,bytes){
    const meta={path:'/api/files?name='+encodeURIComponent(name),mime,size:bytes.length,sha:hash(bytes)};
    const {id}=(await call({op:'begin',...meta})).data;
    assert.equal((await call({op:'put',id,index:0,sha:meta.sha,base64:encode(bytes)})).status,200);
    const r=await call({op:'commit',method:'POST',...meta,id,expected:revision});
    assert.equal(r.status,200,r.error);
    revision=r.revision;
    return id;
  }
  async function postRev(path,body){
    const r=await call(post(path,body,revision));
    assert.equal(r.status,200,r.error);
    revision=r.revision;
    return r.data;
  }
  const board=await postRev('/api/projects/quick-create',{});
  const emptyVideo=await postRev('/api/t/canvas_nodes',{canvas_id:board.id,type:'video',x:0,y:0,title:'视频 1',data:{}});
  const videoId=await upload('sample-clip.mp4','video/mp4',Buffer.from('synthetic mp4 bytes'));
  const asset=await postRev('/api/t/assets',{kind:'scene',title:'',body:'',files:[videoId]});
  reply={action:'attach',title:'',content:'',aspect:'16:9',seconds:4};
  const firstMsg=await postRev('/api/chat/send',{
    text:'把这个素材加入到视频节点里',request_id:'mp98-1',
    refs:[{kind:'resource',id:asset.id}],context:{canvasId:board.id},images:[]
  });
  assert.deepEqual(seenPrompt.selected[0].files,[{id:videoId,name:'sample-clip.mp4',mime:'video/mp4',media:'video'}]);
  assert.equal(seenPrompt.canvas.cards[0].empty,true);
  const plan1=firstMsg.messages[1].reply.plan;
  assert.equal(plan1.kind,'attach');
  assert.equal(plan1.nodeId,emptyVideo.id);
  assert.equal(plan1.assetId,asset.id);
  assert.equal(plan1.fileIndex,0);
  const applied1=await postRev('/api/chat/'+firstMsg.messages[1].id+'/apply-plan',{});
  assert.equal(applied1.node.id,emptyVideo.id);
  assert.equal(applied1.node.data.file,videoId);
  assert.equal(applied1.node.data.mime,'video/mp4');
  // Re-applying is idempotent.
  const again=await call(post('/api/chat/'+firstMsg.messages[1].id+'/apply-plan',{},revision));
  assert.equal(again.status,200);
  assert.equal(again.data.already,true);
  revision=again.revision;
  // Once 视频 1 has a file, attach must create a new node rather than overwriting it.
  const secondMsg=await postRev('/api/chat/send',{
    text:'再放进视频 1',request_id:'mp98-2',
    refs:[{kind:'resource',id:asset.id},{kind:'node',id:emptyVideo.id}],context:{canvasId:board.id},images:[]
  });
  assert.equal(seenPrompt.canvas.cards[0].empty,false);
  const plan2=secondMsg.messages[1].reply.plan;
  assert.equal(plan2.kind,'attach');
  assert.equal(plan2.nodeId,null);
  const applied2=await postRev('/api/chat/'+secondMsg.messages[1].id+'/apply-plan',{});
  assert.notEqual(applied2.node.id,emptyVideo.id);
  assert.equal(applied2.node.type,'video');
  assert.equal(applied2.node.data.file,videoId);
  // Permanent delete of one consumer keeps the shared file alive until all consumers are purged.
  const del2=await call({op:'request',method:'DELETE',path:'/api/t/canvas_nodes/'+applied2.node.id,expected:revision});
  assert.equal(del2.status,200,del2.error);
  revision=del2.revision;
  const purged1=await postRev('/api/trash/purge',{table:'canvas_nodes',id:applied2.node.id});
  assert.equal(purged1.files,0);
  assert.equal((await call(get('/api/t/files/'+videoId))).status,200);
  const del1=await call({op:'request',method:'DELETE',path:'/api/t/canvas_nodes/'+emptyVideo.id,expected:revision});
  revision=del1.revision;
  await postRev('/api/trash/purge',{table:'canvas_nodes',id:emptyVideo.id});
  assert.equal((await call(get('/api/t/files/'+videoId))).status,200);
  const delAsset=await call({op:'request',method:'DELETE',path:'/api/t/assets/'+asset.id,expected:revision});
  revision=delAsset.revision;
  const purgedLast=await postRev('/api/trash/purge',{table:'assets',id:asset.id});
  assert.equal(purgedLast.files,1);
  assert.equal((await call(get('/api/t/files/'+videoId))).status,404);
});
