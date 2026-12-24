// Run from the repository against private, unedited owner panel JSON.
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {snapshot} from '../../../prototype/install/progress.mjs';

const read=file=>JSON.parse(readFileSync(file,'utf8'));
const sha=value=>createHash('sha256').update(value).digest('hex');
const [binding,final,again]=process.argv.slice(2).map(read);
assert.equal(final.build,binding.tag);
assert.equal(final.state,'sealed');
assert.equal(final.entryReady,false);
assert.equal(final.platformDispatchCount,null);
assert.equal(final.installation,200);
assert.equal(final.business,403);
if(binding.tag.startsWith('mp-'))assert.equal(final.officialBusiness,403);
assert.equal(final.ledgerSeq,2);
assert.equal(final.progress.length,3);
assert.equal(final.ledgerHash,sha(JSON.stringify({seq:2,phase:'verifying',report:{progress:final.progress,checks:[]}})));
const {rows}=snapshot({progress:final.progress});
assert.deepEqual(final.rows,rows.map(r=>r.state));
assert.equal(rows.filter(r=>r.state==='done').length,final.audit?0:1);
for(const [field,count] of Object.entries({projects:2,ideas:2,canvases:2,canvas_nodes:1,story_versions:1,
  outline_nodes:1,script_elements:1,shots:1,assets:1,files:1,parts:2,gen_tasks:0}))
  assert.equal(final.counts[field],count,field);
if(again){
  delete again.remaining;
  delete final.remaining;
  assert.deepEqual(again,final);
}
console.log(JSON.stringify({sealed:true,secondReadCompared:!!again,ledgerMatches:true,countsMatch:true,
  sampleSha256:sha(Uint8Array.from({length:131329},(_,i)=>(i*31+17)%251))}));
