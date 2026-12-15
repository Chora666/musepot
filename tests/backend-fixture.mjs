// Test-only transport. Uses the local prototype's snapshot and actual ZIP, never a Muse space.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { plan } from '../verification/scripts/verify.mjs';

const options={stdio:['ignore','pipe','pipe'],cwd:fileURLToPath(new URL('../',import.meta.url)),encoding:'utf8'};
const read=path=>JSON.parse(readFileSync(path));
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
export function backendFixture(dir){
  const receipts=join(dir,'receipts'),out=join(dir,'input'),pf=join(dir,'plan.json');
  const {summary,report}=JSON.parse(execFileSync(process.execPath,
    ['--import','tsx','verification/host-adapter/reference.mjs','--artifacts',receipts],options));
  const p=plan('fixture-copy','fixture');
  writeFileSync(pf,JSON.stringify(p));
  const python=(mode,path)=>execFileSync('python3',['-B','verification/scripts/sidechat.py',mode,pf,path],options);
  python('prepare',out);
  const {revision,suite,target,build,runId}=p;
  const meta={revision,suite,target,build,runId,sampleSha256:p.input.sha256};
  const save=(name,data)=>writeFileSync(join(receipts,name+'.json'),JSON.stringify({...meta,...data}));
  const roles=['business','inspect','begin','putChunk','commit','read','export','inject','audit'];
  const actions=roles.map(role=>({name:'fixture-'+role,role,schema:{type:'object'}}));
  save('platform',{kind:'fullstack',slugAlias:target,createdAt:p.createdAt,storageAlias:'copy-store',shared:false,
    connectors:[],publicWebRead:false,externalDispatch:false,isolationEvidence:'isolated-db',buildSource:'version',actions});
  const inventorySha256=sha(readFileSync(join(receipts,'platform.json')));
  const event=(seq,role)=>({seq,action:'fixture-'+role,log:'local-'+seq,inventorySha256});
  const snapshot=read(join(receipts,'snapshot.json'));
  const tables=read(join(out,'tables.json')).tables;
  const counts=Object.fromEntries(Object.keys(tables).map(k=>[k,0]));
  save('guard',{...report.guard,...meta,...event(1,'inspect'),storageAlias:'copy-store',counts});
  const chunks=readdirSync(out).filter(f=>f.startsWith('file-')).map(name=>read(join(out,name)));
  const acks=chunks.map(({id,index,sha256},i)=>({id,index,sha256,duplicate:false,
    missing:chunks.slice(i+1).filter(c=>c.id===id).map(c=>c.index)}));
  const idMap=Object.fromEntries(Object.entries(tables).map(([k,rows])=>[k,Object.fromEntries(rows.map(r=>[r.id,r.id]))]));
  const transfer={manifestSha256:chunks[0].manifestSha256,tablesSha256:sha(readFileSync(join(out,'tables.json'))),acks};
  save('progress',{...event(2,'read'),...transfer});
  save('import',{...event(3,'commit'),...transfer,
    commits:[1,2].map(importRound=>({importRound,committed:true,idMap}))});
  function artifact(id,file){
    const data=readFileSync(join(receipts,file)),chunks=[];
    const total=Math.ceil(data.length/24576);
    for(let i=0;i<total;i++){
      const bytes=data.subarray(i*24576,(i+1)*24576);
      chunks.push(sha(bytes));
      save(id+'-'+(i+1),{id,index:i+1,total,sha256:sha(bytes),base64:bytes.toString('base64')});
    }
    return {size:data.length,sha256:sha(data),chunks};
  }
  for(const [i,row] of report.results.entries()){
    const record=event(i+4,row.id==='B07'?'export':'read');
    if(row.id==='B01')Object.assign(record,{artifact:artifact('B01','snapshot.json'),readSession:'b',writeSession:'a'});
    else if(row.id==='B07')Object.assign(record,{artifact:artifact('B07','project.zip'),projectId:snapshot.tables.projects[0].id});
    else record.observed=row.observed;
    if(['B08','B09'].includes(row.id))record.injectionAction='fixture-inject';
    save(row.id,record);
  }
  save('audit',{...event(report.results.length+4,'audit'),dispatchDisabled:true,dispatchCount:0,counter:'durable-before-dispatch'});
  save('formal',{slugAlias:'fixture',storageAlias:'production-store',actions:actions.slice(0,1),buildSource:'version'});
  const collect=()=>JSON.parse(python('collect',receipts));
  return {summary,report,receipts,out,pf,p,collect,chunks,snapshot};
}
