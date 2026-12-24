// Run only against the bundled candidate in a temporary local directory.
// All identity, approvals, API results and delivery state below are fixtures.
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {steps} from '../prototype/install/progress.mjs';
import {transferPartsDDL,video2Api} from '../hatch/server/src/core.mjs';
import {fixture} from './mock.mjs';
import {fixture as second} from './mock.mjs?second';

const tmp=mkdtempSync(join(tmpdir(),'musepot-rehearsal-'));
const sha=data=>createHash('sha256').update(data).digest('hex');
const sample=JSON.parse(readFileSync(new URL('../docs/reference-data.json',import.meta.url)));
const rows=Object.entries(sample.tables).flatMap(([kind,items])=>items.map(value=>({kind,id:value.id,value})));
for(const {id,base64} of sample.files){
  const digest=sha(Buffer.from(base64,'base64'));
  rows.push({kind:'_parts',id:id+':0',value:{id,index:0,sha:digest,base64}});
}
const body=JSON.stringify(rows);
const open=new Set();
async function space(create,name,fresh){
  const f=create(join(tmp,name));
  open.add(f);
  const api=await f.installer(),{scope}=api;
  if(fresh){
    assert.equal(f.db.prepare("SELECT sql FROM sqlite_master WHERE name='mp_transfer_parts'").get()?.sql,transferPartsDDL);
    const progress=steps.map(step=>({step,item:'阶段结论',result:'通过',at:new Date().toISOString(),
      evidence:'offline simulation only',counts:'1/1',next:'continue'}));
    const read=async()=>JSON.parse((await f.act('musepot',{payload:JSON.stringify({op:'installation',version:scope.version})})).result);
    const empty=await read();
    assert.equal(empty.status,503);
    assert.equal(empty.data.phase,'awaitingSync');
    assert.equal(empty.data.build,scope.build);
    assert.equal(empty.data.services.candidates.length,7);
    assert.deepEqual(empty.data.services.direct,[]);
    const sync=await api.syncReport({...scope,verified:true,permission:'installationSync'},{...scope,progress},null);
    assert.equal(sync.status,200);
    assert.equal(sync.snapshot.entryReady,false);
    const after=await read();
    assert.equal(after.status,200);
    assert.equal(after.data.build,scope.build);
    assert.deepEqual(after.data.rows,sync.snapshot.rows);
    assert.equal(f.calls,0);
  }
  async function simulateApproval(grant,raw){
    const {seq,hash}=await api.load();
    const admin={...scope,verified:true,permission:'deliver'};
    const proof={...admin,seq,hash,limits:[],migrationSha256:grant.sha256};
    const result=await api.deliver(admin,{...proof,installationExit:0},{...proof,approved:true},{grant,raw});
    assert.equal(result.status,200);
  }
  const grant=(permission,peer,sha256)=>({...scope,permission,peer,sha256,approved:true,verified:true,splitMedia:true});
  const call=async q=>JSON.parse((await f.act('musepot',{payload:JSON.stringify(q)})).result);
  return {...api,simulateApproval,grant,call,close(){f.db.close();open.delete(f);}};
}
try{
  const a=await space(fixture,'source',true),b=await space(second,'destination',true);
  assert.notEqual(a.scope.user,b.scope.user);
  const seed=JSON.stringify({format:'musepot-workspace-1',version:a.scope.version,source:'1'.repeat(64),destination:a.scope.user,seq:1,body});
  assert.equal((await a.restoreWorkspace(a.grant('restore','1'.repeat(64),sha(seed)),seed)).status,200);
  await a.simulateApproval(a.grant('restore','1'.repeat(64),sha(seed)),seed);
  const packet=await a.exportWorkspace(a.grant('export',b.scope.user));
  assert.equal(packet.status,200);
  assert.equal(packet.sha256,sha(packet.raw));
  assert.equal(JSON.parse(packet.raw).body,body);
  const grant=b.grant('restore',a.scope.user,packet.sha256);
  const ledger=await b.load();
  assert.equal((await b.restoreWorkspace(grant,packet.raw)).status,200);
  b.close();
  const c=await space(second,'destination',false);
  assert.deepEqual(await c.load(),ledger);
  const verify=await c.verifyWorkspace(grant,packet.raw);
  assert.equal(verify.status,200);
  assert.equal(verify.entryReady,false);
  assert.equal((await c.restoreWorkspace(grant,packet.raw)).status,409);
  const project={op:'request',method:'GET',path:'/api/t/projects'};
  assert.equal((await c.call(project)).status,403);
  await c.simulateApproval(grant,packet.raw);
  assert.deepEqual((await c.call(project)).data,sample.tables.projects);
  for(const {id,base64} of sample.files)assert.equal((await c.call({op:'get',id,index:0})).data.base64,base64);
  const model='muse-video-2.0',trace=[];
  let reserved=false,job;
  const mock=video2Api({enabled:true,apiKey:'simulation',jobs:{
    resolve:(branch,requestId)=>({branch,requestId,model,project:'lamp',assets:[],approved:true}),
    async reserve(branch,key,data){
      if(reserved||branch!=='video'||key!=='scene'||data.model!==model||data.duration!==30)return false;
      reserved=true;return true;
    },
    async save(key,result){job=result;return key==='scene';},
    async load(key){return key==='scene'?job:null;}
  },async transport(url,options){
    trace.push(options.method);
    if(url.endsWith('/content'))return new Response('fixture',{headers:{'Content-Type':'video/mp4'}});
    return Response.json({model,id:'mock',status:options.method==='POST'?'queued':'completed'});
  }});
  const service=c.services((branch,invoke)=>invoke(),async()=>true,{video:mock.binding('video')});
  const input={requestId:'scene',project:'lamp',prompt:'Lighthouse',seconds:30};
  assert.equal((await service.video(input)).status,'queued');
  await assert.rejects(service.video(input),{status:409});
  assert.equal((await mock.poll('scene')).status,'completed');
  assert.equal(await new Response(await mock.content('scene')).text(),'fixture');
  assert.deepEqual(trace,['POST','GET','GET']);
  assert([...open].every(f=>!f.calls));
  console.log({environment:'offline-only',...verify.stats,replay:409,model,simulated:trace,externalCalls:0});
}finally{
  for(const f of open)f.db.close();
  rmSync(tmp,{force:true,recursive:true});
}
