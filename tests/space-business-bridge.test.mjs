import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {tsImport} from 'tsx/esm/api';
import {setup as fixture,scope,caller,get,post,hash} from './business-fixture.mjs';

const {createTransport}=await tsImport('../prototype/space/bridge.ts',import.meta.url);
const setup=t=>fixture(t,createTransport);

test('portable validation accepts the current client categories, genres and styles',async t=>{
  const {IDEA_CATEGORIES}=await tsImport('../prototype/shared/labels.ts',import.meta.url);
  const {genres}=await tsImport('../prototype/shared/genres.ts',import.meta.url);
  const {styles}=await tsImport('../prototype/shared/direction.ts',import.meta.url);
  const {categories}=await import('../prototype/install/uploads.mjs');
  assert.deepEqual(categories,IDEA_CATEGORIES);
  const {run}=await setup(t);
  let rev=0;
  for(const direction of [...genres.map(g=>({genre:g.id})),...styles.map(s=>({style:s.id}))]){
    const r=await run(post('/api/t/projects',{direction},rev++));
    assert.deepEqual(r.data?.direction,direction);
  }
  assert.equal((await run(post('/api/t/projects',{direction:{style:'unknown'}},rev))).status,400);
});

test('staged core through the actual bridge persists projects, story history, ideas and scenes across a database reopen',async t=>{
  const h=await setup(t);
  let request=h.transport();
  const api=async(path,body,method=body?'POST':'GET')=>{
    const response=await request('/api/'+path,{method,body:JSON.stringify(body)});
    const data=await response.json();
    assert.equal(response.status,200,JSON.stringify(data));
    return data;
  };
  assert.deepEqual(await api('t/ideas'),[]);
  const board=await api('projects/quick-create',{lang:'en'});
  const p=board.project_id;
  const project='t/projects/'+p;
  assert.equal((await api(project)).title,'Project 1');
  const old=h.transport();
  await old('/api/t/projects');
  await api(project,{story:'first',__base:{story:''}},'PATCH');
  assert.equal((await old('/api/'+project,{method:'PATCH',body:'{"story":"stale"}'})).status,409);
  assert.equal((await request('/api/'+project,{method:'PATCH',body:'{"story":"stale","__base":{"story":""}}'})).status,409);
  const idea=await api('t/ideas',{text:'fiction',scope_project_id:p});
  assert.equal((await api('t/project_ideas?project_id='+p))[0].idea_id,idea.id);
  const scene=await api('t/outline_nodes',{project_id:p});
  const shot=await api('t/shots',{project_id:p,outline_id:scene.id});
  await api('t/outline_nodes/'+scene.id,{title:'scene'},'PATCH');
  const second=await api('projects/quick-create',{});
  assert.equal((await request('/api/t/shots',{method:'POST',body:JSON.stringify({project_id:second.project_id,outline_id:scene.id})})).status,409);
  await api('projects/'+p+'/position',{tab:'story',time:123});
  h.reopen();
  request=h.transport();
  assert.equal((await api(project)).resume.tab,'story');
  assert.equal((await api(project)).story,'first');
  assert.deepEqual((await api('t/story_versions?project_id='+p)).map(r=>r.story),['']);
  assert.ok((await api('t/shots/'+shot.id)).review_token);
  for(let i=0;i<32;i++)await api(project,{story:String(i)},'PATCH');
  assert.equal((await api('t/story_versions?project_id='+p)).length,30);
  await api(project,undefined,'DELETE');
  assert.equal((await api('t/projects')).length,1);
  assert.deepEqual(await api('t/ideas'),[]);
  assert.equal((await api('trash'))[0].id,p);
  await api(project+'/restore',{},'POST');
  assert.equal((await api('t/ideas'))[0].id,idea.id);
  assert.equal((await api('t/shots/'+shot.id)).outline_id,scene.id);
});

test('attachment and Markdown round trips use the original transport and independent persistent chunks',async t=>{
  const h=await setup(t);
  const request=h.transport();
  await request('/api/t/ideas');
  const bytes=Buffer.alloc(131077,0xa5);
  const file=await (await request('/api/files?name=demo.png',{method:'POST',body:bytes,headers:{'content-type':'image/png'}})).json();
  assert.equal(file.sha256,hash(bytes));
  for(let i=0;i<2;i++){
    const r=await request('/api/library/reference',{method:'POST',body:JSON.stringify({file:file.id})});
    assert.equal(r.status,200);
  }
  assert.equal((await (await request('/api/t/assets')).json()).length,1);
  const save=async story=>(await request('/api/t/projects',{method:'POST',
    body:JSON.stringify({title:'Same',cover:file.id,story})})).json();
  const a=await save('a'),b=await save('b');
  assert.notEqual(a.id,b.id);
  const path='/api/t/projects/'+b.id;
  assert.equal((await request(path,{method:'DELETE'})).status,200);
  assert.deepEqual((await (await request('/api/t/projects')).json()).map(p=>p.id),[a.id]);
  assert.deepEqual(Buffer.from(await (await request('/api/files/'+a.cover)).arrayBuffer()),bytes);
  assert.equal((await request(path+'/restore',{method:'POST',body:'{}'})).status,200);
  const md=await request('/api/import/markdown',{method:'POST',body:'# 故事概念\n- 测试 #短片\n- Sample'});
  assert.deepEqual(await md.json(),{ideas:2});
  h.reopen();
  const next=h.transport();
  assert.deepEqual((await (await next('/api/t/projects')).json()).map(p=>[p.story,p.cover]),[['a',file.id],['b',file.id]]);
  const result=await next('/api/files/'+file.id);
  assert.deepEqual(Buffer.from(await result.arrayBuffer()),bytes);
  const [idea]=await (await next('/api/t/ideas')).json();
  assert.deepEqual(idea.tags,['短片']);
  assert.equal(idea.category,'故事概念');
  const other={...scope,user:'other'};
  assert.equal((await h.other(other)({...caller,...other},{op:'get',id:file.id,index:0})).status,404);
});

test('template preview stays local and selected lines append atomically without inference',async t=>{
  const {templatePreview,readBuiltin}=await tsImport('../prototype/shared/creationTemplates.ts',import.meta.url);
  const read=name=>JSON.parse(readFileSync(new URL('../prototype/templates/'+name,import.meta.url),'utf8'));
  const entry=read('index.json').entries.find(row=>row.id==='CT-012');
  const template=readBuiltin(entry,read('content/documentary.json'));
  for(const lang of ['zh','en']){
    const h=await setup(t);
    const board=(await h.run(post('/api/projects/quick-create',{lang},0))).data;
    const project_id=board.project_id;
    const before=h.count();
    const [beat]=templatePreview(template,lang).beats;
    assert.equal(h.count(),before);
    const line=beat.script[0],shot=beat.shots[0];
    const append=(kind,items,n)=>h.run(post('/api/ai/append',{kind,project_id,items},n));
    assert.equal((await append('script',[line,{kind:'action',text:' '}],1)).status,400);
    assert.equal(h.count(),before);
    assert.equal((await append('script',[line],1)).data.count,1);
    assert.equal((await append('shots',[{...shot,project_id:'wrong',sort:90,chosen:'wrong'}],2)).data.count,1);
    h.reopen();
    const [saved]=(await h.run(get('/api/t/shots'))).data;
    assert.equal(saved.project_id,project_id);
    assert.equal(saved.sort,1);
    assert.equal(saved.chosen,null);
    assert.equal(saved.visual,shot.visual);
    assert.equal(saved.duration,shot.duration);
    assert.equal((await h.run(get('/api/t/script_elements'))).data[0].text,line.text);
    assert.deepEqual((await h.run(get('/api/t/canvas_nodes'))).data,[]);
  }
});

test('private transport recovers a single lost read but never repeats a write or an abort',async()=>{
  const seen=[];
  const request=createTransport(async({payload})=>{
    const {method,path}=JSON.parse(payload);
    seen.push(method);
    if(path==='/api/conflict')return {result:'{"status":409}'};
    if(seen.length!==2)throw Error('offline');
    return {result:'{"status":200,"revision":0,"data":[]}'};
  },()=>{throw Error()});
  assert.equal((await request('/api/t/shots')).status,200);
  assert.equal((await request('/api/conflict')).status,409);
  await assert.rejects(request('/api/t/shots',{method:'POST',body:'{}'}),{name:'SaveUnconfirmed'});
  await assert.rejects(request('/api/t/shots',{signal:AbortSignal.abort()}),{name:'AbortError'});
  assert.deepEqual(seen,['GET','GET','GET','POST']);
});

test('read recovery stops on a second failure, denied reads and malformed receipts',async()=>{
  for(const [error,count] of [[Error('offline'),2],[Object.assign(Error('forbidden'),{status:403}),1],[null,1]]){
    let attempts=0;
    const request=createTransport(async()=>{
      attempts++;
      if(error)throw error;
      return {result:'not JSON'};
    },()=>{throw Error()});
    await assert.rejects(request('/api/t/shots'));
    assert.equal(attempts,count);
  }
});

test('an unsupported route is reported as unsupported, not as an unknown save',async t=>{
  const h=await setup(t);
  const request=h.transport();
  await request('/api/t/ideas');
  const refused=await request('/api/chat/x/clear',{method:'POST',body:'{}'});
  assert.equal(refused.status,501);
  assert.equal((await refused.json()).error,'私人工作台暂不支持这项操作');
  assert.equal(h.count(),0);
});
