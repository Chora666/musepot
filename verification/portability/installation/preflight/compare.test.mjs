import {spawnSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';

const [sample,first,second]=process.argv.slice(2);
const dir=mkdtempSync(join(tmpdir(),'mp-readonly-'));
const check=path=>spawnSync(process.execPath,[join(import.meta.dirname,'compare.mjs'),sample,first,path],{encoding:'utf8'});
try{
  const valid=check(second);
  assert.equal(valid.status,0,valid.stderr);
  assert.equal(check(first).status,1);
  for(const mutate of [r=>r.checks.pop(),r=>r.checks.reverse(),r=>r.checks[0].status=200,
    r=>r.checks[1].request=r.checks[0].request,r=>r.checks[3].receipt=r.checks[4].receipt,
    r=>r.media.video.providerBound=true,r=>r.capabilities={},r=>r.after.installationRows=1,
    r=>r.after.entryReady=true,r=>r.after.build='old',r=>r.platformDispatchCount=0]){
    const data=JSON.parse(readFileSync(second));
    mutate(data);
    const file=join(dir,'changed.json');
    writeFileSync(file,JSON.stringify(data));
    assert.equal(check(file).status,1,String(mutate));
  }
  console.log('Valid pair accepted, replay and eleven changed copies rejected');
}finally{rmSync(dir,{recursive:true,force:true});}
