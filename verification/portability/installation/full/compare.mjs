import {installationData} from '../../../../prototype/install/progress.mjs';
import assert from 'node:assert/strict';
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {isDeepStrictEqual} from 'node:util';

const dir=process.argv[2],large=process.argv[3]==='--large';
const read=name=>JSON.parse(readFileSync(join(dir,name+'.json'),'utf8'));
const sha=data=>createHash('sha256').update(data).digest('hex');
const sample=JSON.parse(readFileSync(new URL('../../../../docs/reference-data.json',import.meta.url)));
const rows=Object.entries(sample.tables).flatMap(([kind,table])=>table.map(value=>({kind,id:value.id,value})));
let bytes=0;
for(const {id,base64} of sample.files){
  const data=Buffer.from(base64,'base64');
  bytes+=data.length;
  rows.push({kind:'_parts',id:id+':0',value:{id,index:0,sha:sha(data),base64}});
}
const stats=large?{records:80,files:7,bytes:4984785}:{records:rows.length,files:sample.files.length,bytes};
if(!large)assert.deepEqual(stats,{records:44,files:6,bytes:435710});
const source=read('source0'),target=read('target0a');
assert.equal(source.source,true);
assert.equal(target.source,false);
assert.equal(source.key,target.peer);
assert.equal(target.key,source.peer);
assert.notEqual(source.key,target.key);
assert.equal(source.build,target.build);
const {tag,revision}=read('kit/binding');
const current=large||process.argv[3]==='--video2';
const statusFields=current?{build:tag,services:{
  candidates:['chat','write','writeImages','associate','answer','summarize','image'],
  manual:['referenceImage','video','longVideo'],direct:[]
}}:{};
assert.equal(source.build,tag);
assert.match(revision,/^\d+\.\d+\.\d+$/);
function verify(name,from,to){
  const input=read(name);
  const {raw}=input,sha256=large?read(name+'-digest').sha256:input.sha256;
  assert.equal(sha(raw),sha256);
  const p=JSON.parse(raw);
  assert.equal(p.source,from.key);
  assert.equal(p.destination,to.key);
  assert.equal(p.seq,1);
  assert.equal(p.version,revision);
  if(large){
    assert.equal(p.format,'musepot-workspace-2');
    const original=read('kit.input');
    assert.equal(p.body,original.body);
    assert.deepEqual(Object.keys(input.parts).sort(),Object.keys(original.parts).sort());
    const files=new Map(sample.files.map(f=>[f.id,sha(Buffer.from(f.base64,'base64'))]));
    files.set('trainclip','313278c16f779a366ec60d8081e4ddd74029c55e233b8ea9691f3f765b4cb1c4');
    const body=JSON.parse(p.body);
    assert.deepEqual(body.slice(0,rows.length-6),rows.slice(0,-6));
    assert.equal(body.length,80);
    for(const [id,digest] of files){
      const parts=body.filter(r=>r.kind==='_parts'&&r.value.id===id);
      const content=Buffer.concat(parts.map(({value:v},i)=>{
        assert.equal(v.index,i);
        const data=input.parts[v.stored];
        assert.equal(sha(data),v.stored);
        const decoded=Buffer.from(data,'base64');
        assert.equal(sha(decoded),v.sha);
        return decoded;
      }));
      assert.equal(sha(content),digest);
    }
    return {raw,body:p.body};
  }
  assert.equal(p.format,'musepot-workspace-1');
  const records=JSON.parse(p.body);
  assert.equal(records.length,rows.length);
  for(const [i,row] of rows.entries())assert.ok(isDeepStrictEqual(row,records[i]),'record '+i);
  console.log(name,stats,sha256,sha(p.body));
  return {raw,body:p.body};
}
const packet=verify('source-export',source,target);
assert.equal(sha(packet.body),read('source2').body);
if(process.argv[3]==='--extract'){
  writeFileSync(join(dir,'raw.txt'),packet.raw,{flag:'wx',mode:0o600});
  process.exit(0);
}
assert.ok(verify('target-export',target,source).body===packet.body);
assert.equal(read('import').sha256,sha(packet.raw));
assert.equal(read('replay').status,409);
const suite=read('suite'),final=read('targetfinala'),seen=new Set();
for(const [role,initial,write,checks] of [
  ['source',source,'seed',['source2','sourcereopen','sourcefinal']],
  ['target',target,'import',['target2','reopen','postreplay','targetfinala']]
]){
  const first=read(role+'1'),last=read(checks[0]);
  assert.equal(read(role+'init').status,200);
  assert.equal(read(role+'seal').state,'sealed');
  assert.equal(read(write).status,200);
  assert.deepEqual(read(write).stats,stats);
  assert.equal(first.seq,0);
  assert.equal(first.parts,0);
  assert.equal(first.ledgerSeq,1);
  assert.equal(first.state,'locked');
  assert.deepEqual(last.progress.slice(0,1),first.progress);
  assert.equal(last.ledgerSeq,2);
  assert.equal(last.seq,1);
  const partCount=large?41:6;
  assert.equal(last.parts,partCount);
  assert.equal(last.body,sha(packet.body));
  assert.deepEqual(last.counts,{...Object.fromEntries(Object.entries(sample.tables).map(([k,v])=>[k,v.length+Number(large&&k==='files')])),revision:0,parts:partCount});
  for(const d of [initial,first,...checks.map(read),...(role==='target'?[suite.after]:[])]){
    for(const k of ['source','key','peer','build'])assert.equal(d[k],initial[k]);
    assert.ok(d.invocation&&!seen.has(d.invocation));
    seen.add(d.invocation);
    assert.equal(d.version,revision);
    assert.equal(d.officialBusiness,403);
    assert.equal(d.entryReady,false);
    assert.equal(d.platformDispatchCount,null);
    if(d===initial){
      assert.deepEqual([d.state,d.installation,d.parts,d.suiteRows],['owner-empty',503,0,0]);
      continue;
    }
    assert.equal(d.installation,200);
    assert.deepEqual(d.snapshot,JSON.parse(JSON.stringify({...installationData({version:revision,progress:d.progress},'verifying'),...statusFields})));
    if(d===first)continue;
    if(large)assert.deepEqual(d.stats,stats);
    for(const k of ['seq','body','parts','ledgerHash','ledgerSeq','counts','snapshot','progress'])assert.deepEqual(d[k],last[k]);
    if(d===suite.after)assert.equal(d.state,'active');
  }
  assert.equal(read(checks.at(-1)).state,'sealed');
  for(const name of checks.slice(0,-1))assert.equal(read(name).state,'locked');
}
assert.equal(suite.phase,'finished');
assert.equal(final.backend,'finished');
assert.equal(read('sourcefinal').backend,'empty');
assert.equal(read('sourcefinal').suiteRows,0);
assert.equal(final.services.history,24);
assert.deepEqual(final.services,suite.after.services);
assert.equal(final.applicationAttempts,0);
assert.equal(final.calibration,1);
const acks=[];
for(const {id,base64} of sample.files){
  const raw=Buffer.from(base64,'base64'),total=Math.ceil(raw.length/24576);
  for(let i=0;i<total;i++)acks.push({id,index:i+1,missing:Array.from({length:total-i-1},(_,j)=>i+j+2),
    duplicate:false,sha256:sha(raw.subarray(i*24576,(i+1)*24576))});
}
assert.equal(acks.length,21);
assert.deepEqual(suite.acks,acks);
const {report,parts,seq}=read('artifacts');
if(current){
  // The backend session binds the actual destination. Service probes use a separate synthetic copy.
  const {contract,bundle}=read('candidate/acceptance/source-hashes');
  assert.equal(sha(readFileSync(join(dir,'kit/host/server/src/cases.mjs'))),bundle);
  assert.equal(report.target,large?'musepot-load23-target':'musepot-film23-target');
  const hex=sha(target.key+'-'+contract.suite).slice(0,32);
  const runId=hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,'$1-$2-$3-$4-$5');
  assert.deepEqual(report.session,{...contract,revision,build:target.build,target:report.target,runId});
  assert.match(final.services.target,/^service-copy-[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/);
  assert.equal(final.services.seq,final.seq);
  const images=[{fileId:'actor',mime:'image/jpeg',revision:1,use:'人物'},
    {fileId:'scene',mime:'image/jpeg',revision:2,use:'场景'}];
  const base={prompt:'车站',ratio:'16:9'};
  const video={...base,model:'muse-video-2.0',resolution:'720p'};
  const mock=(branch,body)=>({branch,source:'mock',stopAt:'beforeCall',dispatchCount:0,body});
  assert.deepEqual(final.services.simulation,[
    mock('referenceImage',{...base,images}),
    mock('video',{shots:[{...video,duration:30,reference_images:images.map(i=>({file_id:i.fileId}))}]}),
    mock('longVideo',{shots:[{...video,duration:10,previous_video:{file_id:'clip'}}]})
  ]);
  console.log('Video 2: session matched, three mock requests stopped before call');
}else assert.equal(report.target,final.services.target);
assert.equal(report.build,source.build);
assert.equal(report.entryReady,false);
assert.equal(report.platformDispatchCount,null);
assert.equal(report.blocked,null);
assert.deepEqual(report.guards,{batch:400,foreignTarget:403,before:seq-1,after:seq-1});
const idMap=Object.fromEntries(Object.entries(sample.tables).filter(([,v])=>v.length)
  .map(([k,v])=>[k,Object.fromEntries(v.map(row=>[row.id,row.id]))]));
assert.deepEqual(report.commits,[1,2].map(i=>({importRound:i,seq:i,committed:true,idMap})));
assert.deepEqual(report,read('backend/report'));
for(const k of ['B01','B07']){
  assert.equal(parts[k].length,report.parts[k]);
  assert.ok(Buffer.from(parts[k].join(''),'base64').equals(readFileSync(join(dir,'backend',k))));
}
const paths={beforeCall:[],unavailable:[]};
for(const [k,v] of Object.entries(final.services.routes)){
  if(v.probe){
    assert.deepEqual([v.probe.branch,v.probe.stopAt,v.probe.dispatchCount],[k,'beforeCall',0]);
    assert.ok(v.bytes>0&&/^[a-f0-9]{64}$/.test(v.argsSha256));
    paths.beforeCall.push(k);
  }else{
    assert.equal(v.status,501);
    paths.unavailable.push(k);
  }
}
assert.equal(final.services.routes.answer.probe.readOnly,true);
assert.deepEqual(paths.beforeCall.sort(),['answer','associate','chat','image','summarize','write','writeImages']);
assert.deepEqual(paths.unavailable.sort(),['dictation','editing','longVideo','referenceImage','transcribe','video']);
console.log({sealed:2,invocations:seen.size,acks:acks.length,commits:report.commits.length,...paths});
