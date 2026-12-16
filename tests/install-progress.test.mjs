import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {verifyPreparation} from '../tools/install-plan.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {installationData,snapshot,steps} from '../prototype/install/progress.mjs';

const entry = (step,result='通过',item='阶段结论')=>({
  step,item,result,at:'2026-12-15T10:00:00Z',counts:'0 → 0',next:'private-next',evidence:'private-path'
});
const passed = data=>data.rows.filter(row=>row.state==='done').length;

test('安装进度由十步结论驱动，只返回状态、时间和去重计数',()=>{
  const progress=[];
  assert.equal(passed(snapshot({progress})),0);
  progress.push(entry('0','进行中','I1'),entry('0','通过','I1'));
  const start=snapshot({progress});
  assert.equal(passed(start),0);
  assert.equal(start.rows[0].total,1);
  assert.equal(start.rows[0].passed,1);
  progress.push(entry('0'),entry('0'));
  const data=snapshot({progress,target:'private-target'});
  assert.equal(passed(data),1);
  assert.equal(data.current,1);
  assert.equal(data.recordCount,progress.length);
  assert.doesNotMatch(JSON.stringify(data),/private|I1|阶段结论/);
  assert.throws(()=>snapshot({progress:[entry('2')]}));
  assert.throws(()=>snapshot({progress:[entry('4','进行中','构建')] }),/第 1 条/);
  assert.throws(()=>snapshot({progress:[{...entry('0'),evidence:''}]}));
  assert.throws(()=>snapshot({progress:[entry('0'),{...entry('1.1'),at:'2025-01-01'}]}));
});

test('安装动作只用同一账本，待确认不放行，拒绝后可回到受阻状态',()=>{
  const question={userChoice:'待确认',prompt:'private-prompt'};
  const report={version:'test',authorizationLog:{events:[question]},
    progress:steps.map((s,i)=>entry(s,i%2?'平台受限':'未测'))};
  const data=installationData(report,'verifying');
  assert.equal(data.phase,'awaitingConfirmation');
  assert.equal(data.entryReady,false);
  assert.equal(passed(data),0);
  assert.equal(data.rows.filter(r=>r.state==='limited').length,5);
  assert.doesNotMatch(JSON.stringify(data),/private|userChoice/);
  question.userChoice='拒绝';
  assert.equal(installationData(report,'blocked').phase,'blocked');
  assert.throws(()=>installationData(report,'ready'));
});

test('未测、受限、返工和未通过最终核验均不能报满',()=>{
  for(const result of ['未测','平台受限','失败','进行中']){
    const data=snapshot({progress:[entry('0',result)]});
    assert.equal(passed(data),0);
    assert.equal(data.current,0);
  }
  const progress=steps.map(s=>entry(s));
  assert.equal(passed(snapshot({progress})),9);
  assert.equal(snapshot({progress},true).current,-1);
  progress.push(entry('1.2','失败','V1'));
  assert.equal(passed(snapshot({progress})),8);
  progress.push(entry('1.2'));
  assert.equal(snapshot({progress}).rows[2].state,'failed');
  progress.push(entry('1.2','通过','V1'),entry('1.2'));
  assert.equal(passed(snapshot({progress},true)),9);
  progress.push(entry('4'));
  assert.equal(passed(snapshot({progress},true)),10);
});

function workspace(t){
  const root=mkdtempSync(join(tmpdir(),'mp-prep-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const dir=join(root,'preparation');
  const use=(command,...args)=>JSON.parse(execFileSync(process.execPath,['tools/install-plan.mjs',command,dir,...args]));
  const init=(...flags)=>use('init','target','a'.repeat(40),...flags);
  function deliver({run,source,revision},id,changes={}){
    const data=Buffer.from('module '+id);
    writeFileSync(join(dir,id,'module.md'),data);
    writeFileSync(join(dir,id,'receipt.json'),JSON.stringify({run,source,revision,id,bytes:data.length,
      sha256:createHash('sha256').update(data).digest('hex'),passed:true,test:'local check',...changes}));
    return use('accept',id);
  }
  return {dir,init,use,deliver};
}

test('MP-089 默认正常安装，重复派发被拦截，三份回执独立核验且不增加进度',t=>{
  const plain=workspace(t);
  assert.equal(plain.init().preparation.mode,'standard');
  assert.equal(plain.use('start','A').dispatch,false);
  const {dir,init,use,deliver}=workspace(t), plan=init('--parallel');
  for(const id of 'ABC'){
    assert.equal(use('start',id).dispatch,true);
    assert.equal(use('start',id).dispatch,false);
  }
  for(const id of 'CAB')assert.equal(deliver(plan,id).ready,false);
  const {ready,preparation}=use('finish');
  assert.ok(ready);
  const data=snapshot({progress:[],checks:[{id:'I1',preparation}]});
  assert.equal(passed(data),0);
  assert.deepEqual(data.preparation,{mode:'parallel',tasks:['done','done','done']});
  verifyPreparation(dir,'target',plan.run,plan.source);
  assert.throws(()=>verifyPreparation(dir,'other',plan.run,plan.source));
  writeFileSync(join(dir,'B','module.md'),'changed');
  assert.throws(()=>verifyPreparation(dir,'target',plan.run,plan.source));
  assert.equal(use('status').preparation.mode,'fallback');
  assert.equal(use('start','B').dispatch,false);
});

test('MP-089 漏件、旧回执、失败、摘要冲突及主动回退都只走正常安装，迟到结果无效',t=>{
  for(const change of [null,{revision:'old'},{source:'old'},{run:'old'},{id:'A'},{passed:false},{sha256:'bad'},'manual']){
    const {init,use,deliver}=workspace(t),plan=init('--parallel');
    use('start','B');
    const result=change==='manual'?use('fallback'):change?deliver(plan,'B',change):use('finish');
    assert.deepEqual(result.preparation,{mode:'fallback'});
    assert.equal(deliver(plan,'B').ready,false);
    assert.equal(use('finish').preparation.mode,'fallback');
  }
});
