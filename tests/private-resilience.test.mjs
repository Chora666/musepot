import test from 'node:test';
import assert from 'node:assert/strict';
import {tsImport} from 'tsx/esm/api';
import {setup,get} from './business-fixture.mjs';
const {createTransport}=await tsImport('../prototype/space/bridge.ts',import.meta.url);

async function fixture(t,intercept){
  const {run}=await setup(t,createTransport);
  const messages=[];
  const request=createTransport(async ({payload})=>{
    const q=JSON.parse(payload);
    messages.push(q);
    return {result:JSON.stringify(await intercept(q,()=>run(q)))};
  },bytes=>Buffer.from(bytes).toString('base64'));
  await request('/api/t/projects');
  const post=async(path,body)=>request(path,{method:'POST',body:JSON.stringify(body)});
  const file=bytes=>request('/api/files?name=test.png',{method:'POST',body:bytes,headers:{'content-type':'image/png'}});
  return {run,messages,request,post,file};
}

test('lost project, file and manual take replies recover only committed records, without repeating POST',async t=>{
  const {post,file,run,messages}=await fixture(t,async(q,send)=>{
    const r=await send();
    if(q.method==='POST'&&q.path!=='/api/t/shots'&&r.status===200)throw Error('response lost');
    return r;
  });
  const project=await (await post('/api/t/projects',{title:'唯一项目'})).json();
  const shot=await (await post('/api/t/shots',{project_id:project.id})).json();
  const asset=await (await file(new Uint8Array([2,4,6]))).json();
  const take=await (await post('/api/takes/manual',{shot:shot.id,project:project.id,revision:shot.updated_at,
    file:asset.id,video:false,aspect:'16:9',prompt:'静帧',label:'镜 01',refs:[]})).json();
  assert.equal(take.file,asset.id);
  assert.equal(take.shot_id,shot.id);
  for(const name of ['projects','files','takes'])assert.equal((await run(get('/api/t/'+name))).data.length,1);
  assert.equal(messages.filter(q=>q.method==='POST').length,4);
});

test('unconfirmed write without matching record stays unconfirmed, no blind replay',async t=>{
  for(const fault of ['absent','id','revision','payload']){
    const {post,messages}=await fixture(t,async(q,send)=>{
      if(q.method==='POST'&&fault==='absent')throw Error('offline');
      const r=await send();
      if(q.method==='POST')throw Error('lost');
      if(q.path?.startsWith('/api/t/projects/')&&r.status===200){
        if(fault==='id')r.data.id='aaaaaaaaaaaaaaaa';
        if(fault==='payload')r.data.title='OTHER';
        if(fault==='revision')r.revision++;
      }
      return r;
    });
    await assert.rejects(post('/api/t/projects',{title:'expected'}),{name:'SaveUnconfirmed'});
    assert.equal(messages.filter(q=>q.method==='POST').length,1);
  }
});

test('create ids are scoped to new projects or manual candidates and cannot replace a record',async t=>{
  const {run}=await setup(t,createTransport);
  const q={op:'request',method:'POST',path:'/api/t/projects',body:{title:'原件'},expected:0,createId:'aabbccddeeff1234'};
  for(const change of [{createId:'bad'},{method:'GET'},{path:'/api/t/shots'}]){
    assert.equal((await run({...q,...change})).status,400);
  }
  assert.equal((await run(q)).data.id,q.createId);
  assert.equal((await run({...q,expected:1,body:{title:'冲突'}})).status,409);
  const read=await run(get(q.path+'/'+q.createId));
  assert.equal(read.data.title,'原件');
  assert.equal(read.revision,1);
});

test('35 chunks recover a transient 503 only on the failed part, reject corrupt and forbidden results',async t=>{
  const bytes=new Uint8Array(4549075).fill(37);
  let fault=503,hits=0,metadata=0;
  const {request,file}=await fixture(t,async(q,send)=>{
    if(q.method==='GET'&&q.path.startsWith('/api/files/')&&++metadata===1)return {status:502};
    if(q.op==='get'&&q.index===3){
      hits++;
      if(fault===403||fault===500||fault===503&&hits===1)return {status:fault};
      if(fault==='cancel')throw new DOMException('cancelled','AbortError');
      if(fault==='corrupt'){const result=await send();result.data.index++;return result;}
    }
    return send();
  });
  const asset=await (await file(bytes)).json();
  const read=()=>request('/api/files/'+asset.id);
  assert.deepEqual(new Uint8Array(await (await read()).arrayBuffer()),bytes);
  assert.equal(hits,2);
  assert.equal(metadata,2);
  fault=500;
  hits=0;
  await assert.rejects(read());
  assert.equal(hits,2);
  for(fault of [403,'corrupt','cancel']){
    hits=0;
    await assert.rejects(read());
    assert.equal(hits,1);
  }
});
