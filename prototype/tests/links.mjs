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

// 首镜也能借用后面的已采用版本。指定列表不应改变自动结果。
const first={id:'first',project_id:'orchard',outline_id:'garden',visual:'阿乔转身',studio:{links:[{id:'else',uses:['动作']}]}};
const later={...first,id:'later',visual:'阿乔走过梨树',chosen:'take'};
const other={...later,id:'else',project_id:'other'};
const take={id:'take',shot_id:'later',file:'still',status:'done',spec:{prompt:'阿乔戴草帽，走过梨树'}};
const refs=shotSpec(first,[first,later,other],[take],{characters:'阿乔'}).refs;
assert.deepEqual(refs.filter(r=>r.shot).map(r=>r.shot),['later']);
assert.equal(refs[0].file,'still');
assert(!refs[0].use.includes('动作'));
assert.equal(shotSpec({...first,studio:{}},[first],[]).refs.length,0);
assert(!shotSpec({...first,studio:{video:false}},[first,later],[{...take,spec:{...take.spec,video:true}}]).refs.some(r=>r.media==='video'));

const {mkdtempSync}=await import('node:fs');
const {join}=await import('node:path');
const {tmpdir}=await import('node:os');
process.env.API_PORT='0';
process.env.DATA_DIR=mkdtempSync(join(tmpdir(),'musepot-links-'));
await import('./fixture.mjs');
const {getHost,installHost}=await import('../server/production.ts');
const {analyze,verifyAnalysis}=await import('../server/associations.ts');
const {insert,list,update}=await import('../server/db.ts');
const host=getHost(),count=list('takes').length;
const p=insert('projects',{title:'隔离项目'});
insert('shots',{id:'forbidden',project_id:p.id,visual:'不可见'});
let calls=0;
installHost({...host,associate:async input=>{
  calls++;
  assert.equal(input.target,'shot0');
  assert(input.story&&input.script.length&&input.overview.visual&&input.scene.location);
  assert(!input.shots.some(s=>s.id==='forbidden'));
  assert(input.shots.find(s=>s.id==='shot2').adopted.file);
  return {shots:[{id:'shot2',uses:['人物'],reason:'同一角色的正脸'}],settings:[input.settings[0].id],environment:false};
}});
const result=await analyze('shot0',false);
assert.equal(result.source,'muse');
assert.deepEqual(result.refs.map(r=>r.use),['人物','项目设定']);
assert.equal((await analyze('shot0',false)).revision,result.revision);
assert.equal(calls,1);
await analyze('shot0',true);
assert.equal(calls,2);
const receipt=JSON.parse(JSON.stringify(result.refs));
verifyAnalysis('shot0',result.revision,receipt.slice(1));
assert.throws(()=>verifyAnalysis('shot0',result.revision,receipt.toReversed()));
assert.throws(()=>verifyAnalysis('shot0',result.revision,[{...receipt[0],file:'foreign'}]));
update('projects','train',{story:'新版本'});
assert.throws(()=>verifyAnalysis('shot0',result.revision,receipt));
assert.notEqual((await analyze('shot0',false)).revision,result.revision);
for(const id of ['forbidden','shot0']){
  installHost({...host,associate:async()=>({shots:[{id,uses:['人物'],reason:'越界'}],settings:[],environment:false})});
  await assert.rejects(analyze('shot0',true));
}
installHost({...host,associate:async()=>{
  update('shots','shot2',{visual:'参考镜头已改写'});
  return {shots:[],settings:[],environment:false};
}});
await assert.rejects(analyze('shot0',true));
installHost({...host,associate:async()=>({shots:[],settings:[],environment:false})});
assert.deepEqual((await analyze('shot0',true)).refs,[]);
assert.equal(list('takes').length,count);
console.log('PASS isolated host contract, cache invalidation, late and forged sources, empty results, zero dispatch');

// Saving a result links an existing file, including when two views submit together.
const {saveReference}=await import('../server/files.ts');
const original=list('takes')[0].file;
const fileCount=list('files').length;
const saved=saveReference(original,'我的镜头');
assert.equal(saved.kind,'reference');
assert.deepEqual(saved.files,[original]);
update('assets',saved.id,{title:'重新命名'});
assert.equal(saveReference(original,'新名称').title,'重新命名');
assert.equal(list('assets').length,1);
assert.equal(list('files').length,fileCount);
assert.throws(()=>saveReference('missing','不存在'));
