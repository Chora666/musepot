// Node 22+, no dependencies, no network. Only compare returned observations.
import { readFileSync } from 'node:fs';
import { createHash, randomUUID } from 'node:crypto';
import { isDeepStrictEqual as equal } from 'node:util';
import { execFileSync } from 'node:child_process';
import { dirname, join, basename } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const load = name => JSON.parse(readFileSync(new URL('../'+name+'.json',import.meta.url)));
const input = load('fixtures/input');
const cases = load('scenarios/cases');
const expected = load('expected/results');
const { revision } = load('../version');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const sources = ['../../version.json','../fixtures/input.json','../scenarios/cases.json',
  '../expected/results.json','verify.mjs','sidechat.py','transport.py','../reports/README.md'];
const suite = sha(Buffer.concat(sources.map(name=>Buffer.from(sha(readFileSync(new URL(name,import.meta.url))),'hex'))));
const proof = e => text(e?.action) && Number.isSafeInteger(e.seq) && text(e.log) && /^[a-f0-9]{64}$/.test(e.receiptSha256);
function originals(p,folder,mode){
  // Fixed local collector only. No shell, commands or paths from the supplied report.
  const script=fileURLToPath(new URL('sidechat.py',import.meta.url));
  return JSON.parse(execFileSync('python3',['-B',script,mode,'-',folder],
    {input:JSON.stringify(p),encoding:'utf8',stdio:['pipe','pipe','pipe']}));
}
const text = s => typeof s === 'string' && !['','-','未测','通过','待填','待验证','无','平台受限'].includes(s.trim());
const requireThat = (ok,msg) => {if (!ok) throw Error(msg);};
requireThat(equal(cases.map(c=>c.id),Object.keys(expected)),'场景与标准结果未对齐');

export function plan(target,build,environment='muse-isolated',runId=randomUUID(),createdAt=new Date().toISOString()){
  requireThat(text(target) && text(build) && /^[a-f0-9-]{36}$/.test(runId) && Number.isFinite(Date.parse(createdAt)),'缺少隔离目标、构建、时间或运行编号');
  requireThat(['reference','muse-isolated'].includes(environment),'未知环境');
  return {revision,suite,environment,target,build,runId,createdAt,input,cases};
}
function validate(p,env){
  requireThat(p.environment===env && equal(p,plan(p.target,p.build,env,p.runId,p.createdAt)),'计划环境、版本、输入或场景不一致');
}
function guard(p,g,valid=text){
  requireThat(g?.target===p.target && g.build===p.build && g.private===true && g.isolated===true &&
    g.empty===true && g.dispatchDisabled===true && valid(g.evidence),'隔离、空库、构建或禁止派发未核实，停止写入');
}
export function template(p){
  const {revision,suite,environment,target,build,runId}=p;
  return {revision,suite,environment,target,build,runId,
    guard:{target:'',build:'',private:false,isolated:false,empty:false,dispatchDisabled:false,evidence:''},
    sampleSha256:input.sha256,dispatchScope:'application',dispatchCount:null,dispatchEvidence:'',platformDispatchCount:null,
    results:cases.map(({id})=>({id,runId,evidence:'',blocked:'',observed:null}))};
}

// The runner owns only the disposable test scope selected by the operator.
export async function collect(p,adapter,env='reference'){
  requireThat(env==='reference','宿主须使用原始回执核验');
  validate(p,env);
  const r=template(p);
  r.guard=await adapter.inspect();
  guard(p,r.guard);
  const bytes=readFileSync(new URL('../../'+input.sample,import.meta.url));
  requireThat(sha(bytes)===input.sha256,'样本摘要不符');
  for(const row of r.results){
    const audit=await adapter.audit();
    requireThat(audit.target===p.target && audit.build===p.build && audit.dispatchCount===0 &&
      audit.dispatchDisabled===true,'隔离目标发生变化或存在派发风险，停止执行');
    const record=await adapter.observe(row.id,structuredClone(input),row.id==='B01'?JSON.parse(bytes):undefined);
    row.evidence=record.evidence;
    if (text(record.blocked)) row.blocked=record.blocked;
    else row.observed=record.observed;
  }
  const audit=await adapter.audit();
  requireThat(audit.target===p.target && audit.build===p.build && audit.dispatchDisabled===true,'结束时目标或权限变化');
  r.dispatchCount=audit.dispatchCount;
  r.dispatchEvidence=audit.evidence;
  return r;
}

export function compare(p,r,env='muse-isolated',folder){
  validate(p,env);
  for (const k of ['revision','suite','environment','target','build','runId'])
    requireThat(r[k]===p[k],'报告与计划不符 '+k);
  const host=env==='muse-isolated';
  const valid=host?proof:text;
  if(host){
    requireThat(folder,'缺少本轮 receipts 目录');
    const original=originals(p,folder,'collect');
    requireThat(equal(original,r),'报告与原始附件复算不一致');
    if(r.release.blocked) requireThat(text(r.release.blocked),'缺少正式版核验受限原因');
  }
  guard(p,r.guard,valid);
  requireThat(r.sampleSha256===input.sha256,'样本摘要不符');
  requireThat(r.dispatchScope==='application' && [null,0].includes(r.dispatchCount) && valid(r.dispatchEvidence) &&
    r.platformDispatchCount===null,'应用派发异常或平台计数来源不明');
  requireThat(Array.isArray(r.results) && equal(r.results.map(row=>row.id),cases.map(c=>c.id)),'场景缺失、重复、顺序或编号错误');
  const results=r.results.map(({id,runId,evidence,blocked,observed},i)=>{
    const features=cases[i].features;
    requireThat(runId===p.runId,id+' 回执不是本轮');
    requireThat(valid(evidence),id+' 缺少证据位置');
    if (text(blocked)){
      requireThat(observed===null,id+' 受限不能同时填实测');
      return {id,features,status:'受限',blocked};
    }
    requireThat(observed && typeof observed==='object' && !Array.isArray(observed),id+' 缺少实测');
    const keys=new Set([...Object.keys(expected[id]),...Object.keys(observed)]);
    const differences=[...keys].filter(k=>!equal(observed[k],expected[id][k]));
    const describe=v=>v===undefined?{type:'missing'}:{
      type:v===null?'null':Array.isArray(v)?'array':typeof v,sha256:sha(JSON.stringify(v))};
    const details=differences.map(key=>({key,expected:describe(expected[id][key]),observed:describe(observed[key])}));
    return {id,features,status:differences.length?'失败':'一致',differences,details,evidence};
  });
  const code=results.some(r=>r.status==='失败')?1:r.release?.blocked||r.dispatchCount===null||results.some(r=>r.status==='受限')?2:0;
  return {environment:env,revision,target:p.target,build:p.build,runId:p.runId,
    release:r.release,applicationDispatchCount:r.dispatchCount,platformDispatchCount:null,code,results};
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    const [arg,a,b]=process.argv.slice(2);
    const read=file=>JSON.parse(readFileSync(file,'utf8'));
    let result;
    if(arg==='--plan') result=plan(a,b);
    else if(arg==='--template'){const p=read(a);validate(p,'muse-isolated');result=template(p);}
    else if(arg==='--preflight'){
      const p=read(a);
      validate(p,'muse-isolated');
      requireThat(basename(b)==='guard.json','请选择 receipts/guard.json');
      const g=originals(p,dirname(b),'preflight');
      guard(p,g,proof);
      result={runId:p.runId,guard:'记录齐全，仍需独立核对用户授权和隔离证据'};
    }
    else if(arg==='--check'){result=compare(read(a),read(b),'muse-isolated',join(dirname(b),'receipts'));process.exitCode=result.code;}
    else throw Error('用法 --plan 隔离目标 构建号 | --template 计划.json | --preflight 计划.json 预检.json | --check 计划.json 实测.json');
    console.log(JSON.stringify(result,null,2));
  }catch(e){console.error(e.message);process.exitCode=1;}
}
