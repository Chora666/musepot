import {fixture} from './mock.mjs';
import assert from 'node:assert/strict';
const start={op:'start',phrase:'启动工作台联测'};
const open={op:'activate',phrase:''};
const seal={op:'seal',phrase:'结束工作台联测'};
const read={op:'request',method:'GET',path:'/api/t/projects'};
const install={op:'installation',version:'1.0.23'};
const create={op:'request',method:'POST',path:'/api/projects/quick-create',expected:0,body:{}};
for(const end of ['seal','timeout']){
  const f=fixture();
  const act=async(...args)=>JSON.parse((await f.act(...args)).result);
  const call=(q,v)=>act('musepot',{payload:JSON.stringify(q)},v);
  const change=args=>act('transition',args);
  const inspect=()=>act('inspect');
  for(const viewer of [null,{source:'cloudflare'},{source:'local',isOwner:true,authenticated:false},
    {source:'local',authenticated:true,userId:'a',ownerUserId:'a',isOwner:true,spaceSlug:'offline',delegate:true}]){
    assert.equal((await act('inspect',{},viewer)).state,'owner-required');
    assert.equal((await act('transition',start,viewer)).status,403);
    assert.equal((await call(create,viewer)).status,403);
  }
  assert.equal(f.queries,0);
  assert.equal((await inspect()).state,'owner-empty');
  assert.equal((await call(install)).status,503);
  assert.equal((await call(create)).status,403);
  assert.equal((await change(open)).status,409);
  assert.equal((await change({...start,phrase:''})).status,403);
  assert.equal((await change(start)).state,'prepared');
  assert.equal((await change(start)).status,409);
  const first=await call(install);
  assert.equal(first.data.recordCount,1);
  assert.equal(first.data.entryReady,false);
  assert.equal((await call(read)).status,403);
  assert.equal((await change(open)).state,'active');
  assert.equal((await change(open)).status,409);
  const local={source:'local',userId:'owner',ownerUserId:'owner',authenticated:true,isOwner:true,spaceSlug:'offline'};
  const previous=f.queries;
  for(const patch of [{spaceSlug:'wrong'},{onBehalfOf:'other'},{userId:'peer'},{userId:'',ownerUserId:''}]){
    const viewer={...local,...patch};
    assert.equal((await act('transition',seal,viewer)).status,403);
    assert.equal((await call(create,viewer)).status,403);
  }
  assert.equal(f.queries,previous);
  assert.equal((await change({...seal,phrase:''})).status,403);
  assert.equal((await inspect()).state,'active');
  const next=await call(install);
  assert.equal(next.data.recordCount,3);
  assert.equal(next.data.entryReady,false);
  assert.equal(next.data.rows[0].state,'done');
  for(const op of ['deliver','installationSync','generate','callback'])assert.equal((await call({op})).status,403);
  assert.equal((await call({...create,path:'/api/generate'})).status,501);
  const both=await Promise.all([call(create),call(create)]);
  assert.deepEqual(both.map(r=>r.status).sort(),[200,409]);
  assert.equal((await call(read)).data.length,1);
  if(end==='timeout')f.db.exec('UPDATE mp_workbench_lab SET expires=0');
  else assert.equal((await change(seal)).state,'sealed');
  assert.equal((await call({...create,expected:1})).status,403);
  assert.equal((await call(read)).status,403);
  assert.equal((await inspect()).state,end==='timeout'?'expired':'sealed');
  assert.equal((await inspect()).counts.projects,1);
  assert.equal((await change(start)).status,409);
  if(end==='timeout')assert.equal((await change(seal)).state,'sealed');
  assert.equal((await change(seal)).status,409);
  assert.equal((await change(open)).status,409);
  assert.equal((await inspect()).state,'sealed');
  assert.equal((await call(read)).status,403);
  f.db.close();
  console.log('offline-only: owner, ledger, isolation, conflict, '+end+' OK');
}
