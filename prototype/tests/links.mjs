import assert from 'node:assert/strict';
import { shotSpec, issue } from '../shared/studio.ts';

const s={id:'a',visual:'小雨穿黄色雨衣',action:'后来修改的动作',outline_id:'scene',chosen:'old'};
const current={id:'b',visual:'小雨停下',outline_id:'scene'};
const takes=['old','new'].map((id,i)=>({
  id,shot_id:'a',status:'done',file:id,spec:{prompt:i?'小雨穿红色外套':'小雨穿黄色雨衣\n动作：走向站台'}
}));
const reference=(studio={},origin=s,visual=current.visual)=>{
  const row={...current,studio,visual};
  return shotSpec(row,[origin,row],takes,{location:'站台'});
};
const fixed={mode:'指定',links:[{id:'a',uses:['动作'],fixed:'old'}]};
const switched={...s,chosen:'new'};
assert.equal(reference().refs[0].take,'old');
assert.equal(reference({},switched).refs[0].take,'new');
assert.equal(reference(fixed,switched).refs[0].text,'走向站台');
assert.equal(reference(fixed,switched).refs[0].file,'old');
assert.equal(reference({...fixed,mode:'独立'}).refs.length,0);
assert(!reference({},{...s,chosen:null}).refs[0].file);
assert(!reference({},s,'脱下雨衣').refs[0].use.includes('服装'));
assert(!reference({},s,'次日，小雨醒来').refs.some(r=>r.shot));
assert(!reference({},{...s,outline_id:'other'}).refs.some(r=>r.shot));
assert(issue(reference({...fixed,links:[{...fixed.links[0],fixed:'missing'}]})));
console.log('PASS version pinning, independent shots, continuity exclusions');
