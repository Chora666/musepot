import {test} from 'node:test';
import assert from 'node:assert/strict';
import {snapshot,steps} from '../prototype/install/progress.mjs';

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
  assert.doesNotMatch(JSON.stringify(data),/private|I1|阶段结论/);
  assert.throws(()=>snapshot({progress:[entry('2')]}));
  assert.throws(()=>snapshot({progress:[{...entry('0'),evidence:''}]}));
  assert.throws(()=>snapshot({progress:[entry('0'),{...entry('1.1'),at:'2025-01-01'}]}));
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
