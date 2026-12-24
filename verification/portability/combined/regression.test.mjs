// Repository-only tests. Never ship synthetic host reports or fixtures to the builder.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync,rmSync,readdirSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';

test('R2 rejects weak wiring evidence and merges only matching observations',t=>{
  const dir=mkdtempSync(join(tmpdir(),'combined-r2-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  function run(status,cmd,...args){
    const p=spawnSync(cmd,args,{cwd:dir,encoding:'utf8'});
    assert.equal(p.status,status,args.join(' ')+' '+p.stderr);
    return p.stdout;
  }
  run(0,'python3',fileURLToPath(new URL('./build.py',import.meta.url)),dir);
  run(0,'python3','-m','zipfile','-e',readdirSync(dir).find(n=>n.endsWith('.zip')),'.');
  const check=(rc,...args)=>run(rc,process.execPath,'--experimental-sqlite','verification/portability/combined/check.mjs',...args);
  const read=file=>JSON.parse(readFileSync(join(dir,file)));
  const save=(file,data)=>writeFileSync(join(dir,file),JSON.stringify(data));
  const {audit,owner,backend,media}=JSON.parse(check(0,'--selftest'));
  const scopeDigest='a'.repeat(64);
  const base={...read('report-template.json'),environment:'muse-private-test',sdkVersion:'0.0.0',
    sdkTypecheck:true,buildAlias:'B01',entryReady:false,scopeDigest,manifestSha256:JSON.parse(check(0)).manifestSha256};
  const evidence={inventory:'E01',identity:'E02',build:'E03',dbReopens:'E04',blobIsolation:'E05',blobReopen:'E06',
    transactions:{ref:'E07',mode:'dedicated',boundRead:true,rollback:true,independentRead:true},
    dispatch:{ref:'E08',calibration:1,rejected:true,coverage:'all-app-exits',before:0,after:0},
    revocation:{ref:'E09',scopeDigest,control:'revoked',gate:'closed',readOnly:true,revokedAtCall:3,readAtCall:4}};
  const complete={...base,audit,owner,backend,media,evidence,accessRevoked:true,durableRecheck:true,dispatchCount:0};
  function verify(rc,changes){
    save('test.json',{...complete,...changes});
    return check(rc,'--report','test.json');
  }
  verify(0,{});
  for(const [key,value] of [
    ['dispatch','fixed zero'],['dispatch',{...evidence.dispatch,calibration:0}],
    ['transactions','nested exception'],['transactions',{...evidence.transactions,mode:'busy'}],
    ['revocation','different invocation'],['revocation',{...evidence.revocation,gate:'never-created'}],
    ['revocation',{...evidence.revocation,readAtCall:3}],['revocation',{...evidence.revocation,scopeDigest:'b'.repeat(64)}]
  ])verify(1,{evidence:{...evidence,[key]:value}});
  for(const change of [{entryReady:true},{dispatchCount:1},{owner:null},{generatedModel:'claimed'},
    {accessRevoked:false},{blocked:['put.failed']},{blocked:['private details']},
    {media:[{...media[0],url:'private'}]},{media:[media[0],{...media[1],sha256:'0'.repeat(64)}]}])verify(1,change);
  assert.match(verify(2,{backend:[{phase:'closed',ok:false}],media:[],blocked:['closed.failed']}),/failed/);
  assert.match(verify(2,{media:[],blocked:['put.failed']}),/failed/);
  const first={...base,audit},second={...complete,audit:null};
  save('audit.json',first);
  save('owner.json',second);
  check(2,'--report','audit.json');
  check(2,'--report','owner.json');
  const merge=(rc,out)=>check(rc,'--merge','audit.json','owner.json',out);
  merge(0,'joined.json');
  assert.deepEqual(read('joined.json'),complete);
  merge(1,'joined.json');
  assert.deepEqual(read('audit.json'),first);
  assert.deepEqual(read('owner.json'),second);
  for(const change of [{buildAlias:'B02'},{scopeDigest:'b'.repeat(64)},{manifestSha256:'c'.repeat(64)},
    {evidence:{...first.evidence,build:'E99'}}]){
    save('audit.json',{...first,...change});
    merge(1,'conflict.json');
  }
  save('audit.json',{...first,blocked:['audit']});
  save('owner.json',{...second,blocked:['interrupted']});
  merge(2,'partial.json');
  assert.deepEqual(read('partial.json').blocked,['audit','interrupted']);
});
