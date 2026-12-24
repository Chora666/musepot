// Input folders are private. Only the operator can establish the origin of the
// platform exports. Neither the overlay nor this comparator issues any grants.
import {spawnSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {lstatSync,readFileSync} from 'node:fs';
import {isDeepStrictEqual} from 'node:util';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';
import {plan} from '../../../scripts/verify.mjs';

const script=fileURLToPath(new URL('../../../scripts/sidechat.py',import.meta.url));
const read=(dir,name)=>JSON.parse(readFileSync(join(dir,name+'.json'),'utf8'));
export function ownerPlan(obs){
  const s=obs.session;
  assert.deepEqual([obs.state,obs.entryReady,obs.parts,obs.suiteRows,obs.backend,obs.installation,obs.officialBusiness,
    obs.platformDispatchCount],['owner-empty',false,0,0,'empty',503,403,null]);
  assert.match(obs.invocation,/^[a-f0-9]{64}$/);
  assert.equal(obs.build,s.build);
  assert.equal(typeof obs.source,'boolean');
  assert.match(obs.key,/^[a-f0-9]{64}$/);
  const hex=createHash('sha256').update(obs.key+'-'+s.suite).digest('hex');
  assert.equal(s.runId,[hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20,32)].join('-'));
  const p=plan(s.target,s.build,'muse-isolated',s.runId);
  assert.deepEqual([s.suite,s.revision,s.sampleSha256],[p.suite,p.revision,p.input.sha256]);
  return p;
}
function actionSchemas(rows){
  assert.ok(Array.isArray(rows)&&rows.length);
  const schemas=new Map();
  for(const {name,schema} of rows){
    assert.ok(typeof name==='string'&&name.trim()&&!schemas.has(name));
    assert.ok(schema&&typeof schema==='object'&&!Array.isArray(schema)&&Object.keys(schema).length);
    schemas.set(name,schema);
  }
  return schemas;
}
export function comparePair(root){
  const blockers=[],missingOriginals=[],builderActions={};
  const sides=['source','target'].map(side=>{
    const dir=join(root,side),obs=read(dir,'owner-empty'),p=read(dir,'plan');
    assert.equal(obs.source,side==='source');
    assert.ok(Number.isFinite(Date.parse(p.createdAt)));
    assert.deepEqual({...ownerPlan(obs),createdAt:p.createdAt},p);
    const stat=name=>lstatSync(join(dir,name+'.json'),{throwIfNoEntry:false});
    for(const name of ['platform','guard']){
      if(!stat(name))missingOriginals.push(side+'.'+name+'.json');
    }
    const file=stat('actions');
    if(file)assert.ok(file.isFile()&&file.size<=1024*1024);
    const observed=file?actionSchemas(read(dir,'actions')):null;
    builderActions[side]=observed?.size??null;
    const check=mode=>spawnSync('python3',['-B',script,mode,join(dir,'plan.json'),dir],{encoding:'utf8'});
    const diagnostic=check('readiness'),strict=check('preflight');
    if(diagnostic.status===2)blockers.push(...JSON.parse(diagnostic.stdout).blockers.map(k=>side+'.'+k));
    else if(diagnostic.status!==0)blockers.push(side+'.invalid-receipts');
    if(strict.status!==0){
      if(strict.stderr.includes('guard 回执版本'))blockers.push(side+'.guard.binding');
      if(!blockers.includes(side+'.preflight'))blockers.push(side+'.preflight');
      return {p,obs};
    }
    const guard=read(dir,'guard');
    if(observed&&!isDeepStrictEqual(observed,actionSchemas(read(dir,'platform').actions)))
      blockers.push(side+'.actions.mismatch');
    for(const table of ['mp_installation','mp_owner_check','mp_bsuite','mp_transfer_parts'])
      if(guard.counts[table]!==0)blockers.push(side+'.counts.'+table);
    return {p,obs,guard};
  });
  const [a,b]=sides;
  if(a.p.build!==b.p.build)blockers.push('different-build');
  for(const key of ['target','runId'])if(a.p[key]===b.p[key])blockers.push('reused-'+key);
  for(const key of ['invocation','key','peer']){
    for(const side of sides)assert.match(side.obs[key],/^[a-f0-9]{64}$/);
    if(a.obs[key]===b.obs[key])blockers.push('reused-'+key);
  }
  if(a.obs.peer!==b.obs.key||b.obs.peer!==a.obs.key)blockers.push('endpoint-binding');
  if(a.guard&&b.guard){
    for(const key of ['storageAlias','log','inventorySha256'])
      if(a.guard[key].trim()===b.guard[key].trim())blockers.push('reused-'+key);
  }
  return {scope:'paired-preflight-only',missingOriginals,builderActions,blockers};
}
// Review the fixed large-file rehearsal without creating a formal report.
export function reviewPair(root,environment){
  assert.ok(['simulation','muse-isolated'].includes(environment));
  const platform={...comparePair(root),dispatchCount:null,originVerified:false};
  const product={scope:'B01-B16',status:'unverified'};
  const host={declaredEnvironment:environment,status:'unverified'};
  const result={scope:'isolated-observations-only',product,host,platform,deliveryAuthorized:false,code:1};
  for(const name of ['source0','target0a','backend/report','artifacts']){
    if(!lstatSync(join(root,name+'.json'),{throwIfNoEntry:false})?.isFile())
      return {...result,issue:'missing-'+name};
  }
  for(const [side,file] of [['source','source0'],['target','target0a']]){
    if(!isDeepStrictEqual(read(root,side+'/owner-empty'),read(root,file)))
      return {...result,issue:side+'-baseline-mismatch'};
  }
  const target=read(root,'target0a');
  const report=read(root,'backend/report');
  if(!isDeepStrictEqual(report,read(root,'artifacts').report)||!isDeepStrictEqual(report.session,target.session)||
     report.build!==target.build||report.target!==target.session.target)return {...result,issue:'report-mismatch'};
  const local=path=>fileURLToPath(new URL(path,import.meta.url));
  const cases=spawnSync('python3',['-B',local('../../business/compare.py'),join(root,'backend')],{encoding:'utf8'});
  if(cases.status===0){
    const {matched}=JSON.parse(cases.stdout);
    Object.assign(product,{status:'matched',matched});
  }
  const migration=spawnSync(process.execPath,[local('compare.mjs'),root,'--large'],{stdio:'ignore'});
  if(migration.status===0){
    const last=read(root,'targetfinala');
    Object.assign(host,{status:environment==='simulation'?'simulation-only':'receipts-consistent',
      files:last.stats.files,bytes:last.stats.bytes,parts:last.parts,applicationAttempts:last.applicationAttempts,
      sealed:last.state==='sealed',entryReady:last.entryReady});
  }
  if(cases.status===0&&migration.status===0)result.code=platform.blockers.length?2:0;
  return result;
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const [mode,folder,environment]=process.argv.slice(2);
  assert(['plan','check','review'].includes(mode));
  const result=mode==='plan'?ownerPlan(read(folder,'owner-empty')):
    mode==='review'?reviewPair(folder,environment):comparePair(folder);
  console.log(JSON.stringify(result,null,2));
  if(mode==='review')process.exitCode=result.code;
  else if(result.blockers?.length)process.exitCode=2;
}
