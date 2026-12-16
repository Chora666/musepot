import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {installationData,steps} from '../prototype/install/progress.mjs';
import {syncRequest,installationAction,deliveryData} from '../prototype/install/sync.mjs';
import {probeServices,bindServices,acceptCallback,serviceFeatures} from '../prototype/install/services.mjs';

const scope={user:'u',target:'private',job:'job',version:'1',build:'b'};
const writer={...scope,verified:true,permission:'installationSync'};
const reader={...scope,verified:true,permission:'installation'};
const read={op:'installation',version:'1'};
const event={step:'0',item:'虚构核对项',result:'未测',at:'2026-01-01T00:00:00.000Z'};
const conclusion=step=>({...event,step,item:'阶段结论',result:'通过',evidence:'private-note',counts:'0',next:'continue'});
const sha=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
function fixture(){
  let saved,writes=0;
  const action=installationAction(scope,{
    load:()=>saved,
    compareAndSwap(key,expected,next){
      assert.deepEqual(key,scope);
      if(expected!==(saved?.seq??0))return false;
      saved=structuredClone(next);
      writes++;
      return true;
    }
  });
  return {action,ledger:()=>saved,writes:()=>writes};
}

test('sync enforces caller and wire shape, separates 400, 422 and 503',async()=>{
  const {action,writes}=fixture();
  const first=syncRequest({...scope,progress:[event]},scope,null,'blocked');
  assert.deepEqual(first,{op:'installationSync',version:'1',phase:'blocked',seq:1,report:{progress:[event],checks:[]}});
  assert.equal((await action(reader,read)).status,503);
  for(const caller of [undefined,{},reader,{...writer,verified:false},...Object.keys(scope).map(k=>({...writer,[k]:'wrong'}))])
    assert.equal((await action(caller,first)).status,403);
  assert.equal((await action(writer,read)).status,403);
  for(const change of [{op:'deliver'},{entryReady:true},{phase:'ready'},{seq:0}])
    assert.equal((await action(writer,{...first,...change})).status,400);
  for(const progress of [undefined,{},[],Array(501).fill(event)])
    assert.deepEqual(await action(writer,{...first,report:{progress}}),{status:400,error:'report.progress'});
  for(const row of [{...event,step:'4'},{...event,item:''},{...event,result:'通过'}])
    assert.equal((await action(writer,{...first,report:{progress:[row]}})).status,422);
  assert.equal(writes(),0);
  const {data}=await action(writer,first);
  assert.equal(data.hash,sha({seq:1,phase:'blocked',report:{progress:[event],checks:[]}}));
  assert.equal((await action(writer,first)).data.duplicate,true);
  assert.equal((await action(writer,{...first,phase:'repairing'})).status,409);
  assert.equal(writes(),1);
});

test('round trip two appends, reject stale hash, edits and concurrent writes, keep the page locked',async()=>{
  const {action,writes}=fixture();
  const report={...scope,progress:[conclusion('0')],authorizationLog:{events:[{userChoice:'待确认'}]},
    checks:[{id:'I1',preparation:{mode:'standard',private:'excluded'}},{id:'L1',private:'excluded'}]};
  const request=prev=>JSON.parse(JSON.stringify(syncRequest(report,scope,prev)));
  const first=await action(writer,request());
  assert.deepEqual(request().report.checks,[{id:'I1',preparation:{mode:'standard'}}]);
  assert.equal(first.data.seq,1);
  assert.deepEqual((await action(reader,read)).data,installationData(report,'verifying'));
  report.authorizationLog.events[0].userChoice='同意';
  report.progress.push(conclusion('1.1'));
  const next=request(first.data);
  assert.equal((await action(writer,{...next,prevHash:'wrong'})).status,409);
  const responses=await Promise.all([action(writer,next),action(writer,next)]);
  assert.deepEqual(responses.map(r=>r.status).sort(),[200,409]);
  const data=(await action(reader,read)).data;
  assert.deepEqual(data,installationData(report,'verifying'));
  assert.equal(data.entryReady,false);
  assert.doesNotMatch(JSON.stringify(data),/private/);
  report.progress[0].evidence='changed';
  assert.equal((await action(writer,request(responses.find(r=>r.data).data))).status,409);
  assert.equal(writes(),2);
});

test('delivery requires independent scope, approval, ledger and review even when limited',async()=>{
  for(const partial of [false,true]){
    const {action,ledger}=fixture();
    const progress=steps.map(conclusion);
    if(partial)progress[2].result='平台受限';
    const {data}=await action(writer,syncRequest({...scope,progress},scope));
    const caller={...scope,permission:'deliver',verified:true};
    const record={...caller,...data,limits:partial?['voice']:[]};
    const approval={...record,approved:true};
    const review={...record,installationExit:partial?2:0};
    const decide=(delta,identity=caller)=>deliveryData(scope,identity,{ledger:ledger(),review,approval,...delta});
    assert.equal((await decide({},writer)).status,403);
    for(const change of [{approved:false},{hash:'old'},{build:'old'},{seq:2},{limits:['other']},{permission:'installationSync'}])
      assert.equal((await decide({approval:{...approval,...change}})).status,403);
    assert.equal((await decide({approval:{partialApproved:true,evidence:'self'}})).status,403);
    assert.equal((await decide({review:{...review,installationExit:1}})).status,409);
    assert.equal((await decide({ledger:{...ledger(),phase:'blocked'}})).status,409);
    const changed=structuredClone(ledger());
    changed.report.progress[2].evidence='edited';
    assert.equal((await decide({ledger:changed})).status,409);
    assert.equal((await decide({})).data.partialApproved,partial);
    assert.equal((await action(reader,read)).data.entryReady,false);
  }
});

test('server composition probes all 13 prepared branches with no invoke, including summary and separate guidance',async()=>{
  let calls=0;
  const prepared=[];
  const bindings=Object.fromEntries(Object.keys(serviceFeatures).map(name=>[name,{
    mode:name==='chat'?'delegate':'direct',completion:name==='chat'?'callback':'inline',
    prepare(input){prepared.push(name);return input;},
    invoke(){calls++;throw Error('unexpected dispatch');}
  }]));
  const access={authorize:()=>true,isolated:()=>true,callbackReady:()=>true};
  const routes=probeServices(bindings,access);
  const message=text=>({control:{mode:'chat'},data:{text,context:{page:'home'}},agent:{read:['shots'],plans:['create']}});
  const question=message('素材库在哪里？');
  const multi=message('列出项目里还没有素材的镜头');
  const samples={
    write:['write',{action:'polish',text:'虚构'}],writeImages:['write',{action:'write',images:['photo']}],
    associate:['associate',{shot:'s1'}],transcribe:['transcribe',{file:'a'}],dictation:['dictation',{index:0}],
    image:['image',{prompt:'rain'}],referenceImage:['image',{prompt:'rain',references:['photo']}],
    video:['video',{shot:'s1'}],longVideo:['longVideo',{mode:'director'}],answer:['conversation',question],
    chat:['conversation',multi],summarize:['summarize',{instruction:'整理',messages:[{role:'user',text:'虚构'}],consolidate:false}],
    editing:['editing',{timeline:['s1']}]
  };
  for(const [name,[method,input]] of Object.entries(samples)){
    const probe=await routes[method](input);
    assert.equal(probe.branch,name);
    assert.equal(probe.stopAt,'beforeCall');
    if(name==='answer')assert.equal(probe.readOnly,true);
  }
  assert.deepEqual(prepared,Object.keys(serviceFeatures));
  assert.throws(()=>routes.image({prompt:''}),{status:400});
  assert.throws(()=>routes.conversation({...question,data:{text:question.data.text}}),{status:409});
  await assert.rejects(probeServices(bindings,{}).video({}),{status:403});
  await assert.rejects(probeServices(bindings,{authorize:()=>true}).conversation(multi),{status:403});
  await assert.rejects(probeServices(bindings,{...access,callbackReady:()=>false}).conversation(multi),{status:403});
  await assert.rejects(probeServices({...bindings,answer:bindings.chat},access).conversation(question),{status:501});
  await assert.rejects(probeServices({image:bindings.image},access).image({prompt:'x',references:['r']}),{status:501});
  await assert.rejects(probeServices({...bindings,write:{...bindings.write,prepare:()=>null}},access).write({}),{status:400});
  assert.equal(calls,0);
  // In-memory adapter only. No production service or credentials.
  const fake=bindServices({answer:{...bindings.answer,invoke:({agent})=>{
    assert.deepEqual([agent.read,agent.plans],[[],[]]);
    return {text:'test',plan:{}};
  }}},access);
  await assert.rejects(fake.conversation(question),{status:422});
});

test('authenticated original task callback refuses mismatches and records a valid result once',async()=>{
  const caller={id:'worker',verified:true,permission:'callback'};
  const event={taskId:'task',request_id:'request',user:'u',target:'t',build:'b',project:'p',session:'s',
    version:'1',conversation_id:'s',branch:'chat',attempt:'1',scope:'restricted',revision:7};
  const task={...event,caller:'worker',state:'running'};
  let writes=0;
  const tx={task,entryReady:true,delegationEnabled:true,currentProject:'p',currentConversation:'s',active:true,currentRevision:7,validate:result=>result==='valid',
    complete(){task.state='done';writes++;}};
  const store={transaction:(id,fn)=>fn(tx)};
  const send=(change,identity=caller)=>acceptCallback(identity,{...event,result:'valid',...change},store);
  for(const identity of [{}, {...caller,id:'wrong'}, {...caller,permission:'installationSync'}])
    await assert.rejects(send({},identity),{status:403});
  for(const key of Object.keys(event))
    await assert.rejects(send({[key]:'wrong'}),{status:key==='revision'?409:403});
  await assert.rejects(send({conversation_id:undefined}),{status:403});
  for(const key of ['entryReady','delegationEnabled','currentProject','currentConversation']){
    const old=tx[key];tx[key]=false;
    await assert.rejects(send({}),{status:403});
    tx[key]=old;
  }
  await assert.rejects(send({error:'failed'}),{status:422});
  await assert.rejects(send({result:null}),{status:422});
  tx.currentRevision++;
  await assert.rejects(send({}),{status:409});
  tx.currentRevision--;
  assert.equal(writes,0);
  assert.deepEqual(await send({}),{duplicate:false});
  assert.deepEqual(await send({}),{duplicate:true});
  assert.equal(writes,1);
});
