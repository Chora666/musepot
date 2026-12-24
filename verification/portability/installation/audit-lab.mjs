// node verification/portability/installation/audit-lab.mjs KIT PAIR_DIR/lab REPORT_DIR
// Keep the six generated desktop observation strings verbatim. Check transfer
// and mount counts, action names and manual observations separately in review.
// Maintainer only. Run against a trusted extracted kit, its Lab profile and a
// separate report folder. A match checks provenance, never platform privacy.
import {readFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {isDeepStrictEqual} from 'node:util';

const [kit,lab,dir]=process.argv.slice(2).map(p=>resolve(p));
const read=(folder,name)=>JSON.parse(readFileSync(join(folder,name+'.json')));
const p=read(lab,'profile'),report=read(dir,'MUSE-REPORT'),receipt=read(dir,'frontend-receipt');
const errors=[];
function check(condition,label){if(!condition)errors.push(label)}
for(const key of ['target','build']){
  check(p[key] && report[key]===p[key] && receipt[key]===p[key],key);
}
check(Object.hasOwn(p,'private') && report.private===p.private,'private');
for(const name of ['stage-received','stage-after-build','capture-before-build','capture-after-build'])
  check(isDeepStrictEqual(read(lab,name),read(dir,name)),name);
const run=(bin,file)=>execFileSync(bin,[join(kit,'acceptance',file),dir],{cwd:kit,encoding:'utf8'});
check(isDeepStrictEqual(report.services,JSON.parse(run(process.execPath,'services.mjs'))),'services');
const review=run('python3','review.py');
const e=receipt.evidence;
for(const [k,v] of Object.entries(JSON.parse(review.slice(review.lastIndexOf('\n{')))))
  check(e[k]===v,k);
const lines=readFileSync(join(kit,'SHA256SUMS'),'utf8').trimEnd().split('\n').length;
const includesCount=(text,n)=>new RegExp('(?<![0-9])'+n+'(?![0-9])').test(text);
check(includesCount(e.transfer,lines) && includesCount(e.transfer,lines+1),'transfer');
check(includesCount(e.mount,read(lab,'capture-after-build').actual.length),'mount');
check(p.actions.every(name=>e.actions.split(/[^a-zA-Z0-9_]+/).includes(name)),'actions');
console.log(JSON.stringify({scope:'lab-source-comparison',private:p.private,errors}));
if(errors.length)process.exitCode=1;
