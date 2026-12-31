// Run from the target release. No network, dependencies or writes to the live tree.
import assert from 'node:assert/strict';
import {ownerLedger} from '../prototype/install/sync.mjs';
import {readBytes} from '../prototype/install/uploads.mjs';
import {createHash} from 'node:crypto';
import {gzipSync,gunzipSync} from 'node:zlib';
import {join,dirname,basename,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {readFileSync,readdirSync,writeFileSync,mkdirSync,lstatSync,realpathSync} from 'node:fs';

const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const config='server/src/target.ts';
const paths=['client/src/App.tsx','client/src/workbench.mjs','client/src/workbench.css','client/src/workbench.d.mts',
  'server/src/actions.ts','server/src/adapter.ts','server/src/core.mjs','server/src/core.d.mts','schema.sql'];
export const revision=/^(?:0|[1-9]\d{0,7})(?:\.(?:0|[1-9]\d{0,7})){2}$/;
export const older=(a,b)=>a.localeCompare(b,'en',{numeric:true})<0;

function read(root,name){
  const path=join(realpathSync(root),name);
  assert(realpathSync(path)===path && lstatSync(path).isFile(),'Expected a regular file: '+name);
  return readFileSync(path);
}
export function binding(item){
  const {source,files,tag}=item;
  assert(revision.test(item.revision)&&/^[a-f0-9]{64}$/.test(source));
  assert.deepEqual(files.map(f=>f.path),paths);
  assert.equal(tag,'mp-'+digest(JSON.stringify({source,files})));
  return item;
}
function match(bytes,file){
  assert(bytes.length===file.bytes && digest(bytes)===file.sha256,'Unexpected bytes: '+file.path);
  return bytes;
}
export function makePatch(hatch,bases){
  const next=binding(JSON.parse(read(hatch,'binding.json')));
  const content={};
  assert(bases.length>0);
  assert.equal(new Set(bases.map(b=>b.tag)).size,bases.length,'Duplicate build');
  assert.equal(new Set(bases.map(b=>b.revision)).size,bases.length,'Duplicate revision');
  for(const base of bases){
    assert(older(binding(base).revision,next.revision));
    assert.deepEqual(base.files.at(-1),next.files.at(-1),'Schema changes require migration: '+base.revision);
  }
  for(const [i,file] of next.files.entries()){
    const bytes=match(read(hatch,file.path),file);
    if(bases.some(base=>base.files[i].sha256!==file.sha256))content[file.path]=bytes.toString('base64');
  }
  return gzipSync(JSON.stringify({format:1,bases,next,content}),{level:9});
}

function source(slug,tag,extra=''){
  return 'export const target={slug:"'+slug+'",build:"'+tag+'"'+extra+'};\n';
}
function profile(raw,slug,bases){
  assert(/^[a-z0-9][a-z0-9-]*$/.test(slug));
  const base=bases.find(b=>raw.startsWith('export const target={slug:"'+slug+'",build:"'+b.tag+'"'));
  assert(base,'No compatible installation');
  const previous=[];
  if(raw!==source(slug,base.tag)&&raw!==source(slug,base.tag,',privateOnOpen:true')){
    const match=raw.match(/,upgrades:(\[.*\])};\n$/);
    assert(match,'Unsupported target');
    const history=JSON.parse(match[1]);
    assert(Array.isArray(history)&&history.length>0);
    for(const entry of history){
      assert(bases.some(b=>b.tag===entry.build&&b.revision===entry.version));
      if(previous.length)assert(older(previous.at(-1).version,entry.version));
      previous.push({version:entry.version,build:entry.build});
    }
    assert(older(previous.at(-1).version,base.revision));
    assert(raw===source(slug,base.tag,',upgrades:'+JSON.stringify(previous)));
  }
  previous.push({version:base.revision,build:base.tag});
  return {base,previous};
}

// Derive both images from the same verified snapshot. The caller must freeze
// writes, back up storage and authorize the host build separately.
export function upgrade(mode,patch,sha,slug,live,stage){
  assert(['prepare','verify','applied','restored'].includes(mode));
  assert.equal(digest(patch),sha,'Wrong release digest');
  const {format,bases,next,content}=JSON.parse(gunzipSync(patch,{maxOutputLength:16*1024*1024}));
  assert.equal(format,1);
  binding(next);
  bases.forEach(binding);
  const original=mode==='prepare'?live:join(stage,'previous');
  const before=read(original,config).toString();
  const {base,previous}=profile(before,slug,bases);
  assert(older(base.revision,next.revision));
  assert.deepEqual(base.files.at(-1),next.files.at(-1));
  const after=source(slug,next.tag,',upgrades:'+JSON.stringify(previous));
  const images=paths.map((path,i)=>{
    const old=match(read(original,path),base.files[i]);
    const file=next.files[i];
    const updated=file.sha256===base.files[i].sha256?old:match(Buffer.from(content[path],'base64'),file);
    return {path,old,updated};
  });
  images.push({path:config,old:Buffer.from(before),updated:Buffer.from(after)});
  const output=join(realpathSync(dirname(resolve(stage))),basename(resolve(stage)));
  const root=realpathSync(live);
  assert(!output.startsWith(root+'/')&&!root.startsWith(output+'/')&&root!==output);
  if(mode==='prepare'){
    mkdirSync(output,{mode:0o700});
    for(const [folder,field] of [['previous','old'],['candidate','updated']]){
      for(const row of images){
        const path=join(output,folder,row.path);
        mkdirSync(dirname(path),{recursive:true,mode:0o700});
        writeFileSync(path,row[field],{flag:'wx',mode:0o600});
      }
    }
  }
  assert.equal(realpathSync(stage),output);
  for(const {path,old,updated} of images){
    assert(read(stage,'previous/'+path).equals(old),'Backup mismatch: '+path);
    if(mode!=='restored')assert(read(stage,'candidate/'+path).equals(updated),'Candidate mismatch: '+path);
    assert(read(live,path).equals(mode==='applied'?updated:old),'Live inputs changed: '+path);
  }
  return {mode,from:base.revision,to:next.revision,previousBuild:base.tag,build:next.tag,
    changed:images.filter(r=>!r.old.equals(r.updated)).map(r=>r.path),filesOnly:true};
}
// Check a frozen copy, never the active database. Keep identifiers, contents
// and private receipts off stdout. Live owner and host identity are checked separately.
// The file store is copied beside the snapshot. Match by content, since its
// internal layout belongs to the host.
function savedFiles(folder){
  const found=new Set();
  const walk=path=>{
    for(const entry of readdirSync(path,{withFileTypes:true})){
      const child=join(path,entry.name);
      if(entry.isDirectory())walk(child);
      else if(entry.isFile())found.add(digest(readFileSync(child)));
    }
  };
  walk(folder);
  return found;
}
export async function inspectBackup(db,origin,slug,receipt,folder){
  const row=db.prepare("SELECT * FROM mp_installation WHERE id=1").get();
  const owner=db.prepare("SELECT scope,checked_at FROM mp_owner_check WHERE id=1").get();
  assert(row?.state==='private' && row.delivery===null && owner?.scope===row.scope,'Missing private installation');
  const ledger=JSON.parse(row.ledger);
  const expected=await ownerLedger({...origin,target:slug},owner.checked_at,ledger.startedAt,ledger.confirmedAt);
  assert(expected.seq===2 && row.ledger===JSON.stringify(expected),'Unexpected ledger');
  assert(receipt.state==='private' && receipt.entryReady===false && receipt.ledgerHash===ledger.hash &&
    receipt.digest===digest(row.body) && receipt.seq===row.seq,'Receipt mismatch');
  const records=JSON.parse(row.body);
  const parts=new Map(),media=new Map(),files=[];
  const lookup=db.prepare('SELECT base64 FROM mp_transfer_parts WHERE scope=? AND digest=?');
  // A sealed, expired inbox has no remaining writer. Keep both records unchanged.
  const expired=new Set();
  for(const {kind,id,value} of records){
    if(kind!=='_agent')continue;
    const jobs=records.filter(r=>r.kind==='gen_tasks'&&r.id===id);
    const job=jobs[0]?.value;
    assert(jobs.length===1&&job?.agent===true&&job.id===id&&job.status==='running'&&!job.deleted_at&&
      value.taskId&&Number.isSafeInteger(value.expires)&&value.expires<Date.now()&&
      !value.receipt&&!value.parts&&!value.recovery&&!value.claim&&!expired.has(id),'Unresolved transfer');
    expired.add(id);
  }
  for(const {kind,id,value} of records){
    assert(kind!=='_uploads','Unresolved transfer');
    if(kind==='gen_tasks'&&expired.has(id))continue;
    if(['gen_tasks','messages','takes'].includes(kind))
      assert(!['running','pending','queued','in_progress','generating','processing'].includes(value.status),'Unfinished work');
    if(kind==='files')files.push(value);
    if(kind==='_parts'){
      assert(!parts.has(id));
      parts.set(id,value);
    }
    if(kind==='_media')media.set(id,value);
  }
  const stored=[...media.values()].some(m=>m.blobs)?savedFiles(folder):null;
  const tx={get(kind,key){
    assert(kind==='_parts');
    const [id,index]=key.split(':'),held=media.get(id)?.parts[index];
    const part=parts.get(key)??(held&&{id,index:Number(index),stored:held});
    parts.delete(key);
    if(!part?.stored)return part;
    const base64=lookup.get(row.scope,part.stored)?.base64;
    assert(typeof base64==='string' && digest(base64)===part.stored,'Missing or changed fragment');
    return {...part,base64};
  }};
  for(const file of files){
    assert(Number.isSafeInteger(file.size)&&file.size>0&&file.size<=64*1024*1024);
    const {blobs,piece}=media.get(file.id)??{};
    if(blobs){
      assert(blobs.length===Math.ceil(file.size/piece)&&blobs.every(b=>stored.has(b.sha)),'Missing stored file');
      continue;
    }
    await readBytes(tx,file.id,file.size,file.sha256);
  }
  assert(!parts.size,'Unmatched fragments');
  return {files:files.length,snapshotMatched:true};
}

export async function checkCopy(mode,patch,sha,slug,live,snapshot,receipt){
  assert.equal(digest(patch),sha,'Wrong release digest');
  const {DatabaseSync}=await import('node:sqlite');
  const {bases,next}=JSON.parse(gunzipSync(patch,{maxOutputLength:16*1024*1024}));
  const known=mode==='applied'?[...bases,next]:bases;
  const {base,previous}=profile(read(live,config).toString(),slug,known.map(binding));
  assert(base.revision===receipt.version && base.tag===receipt.build,'Wrong snapshot version');
  const db=new DatabaseSync(snapshot,{readOnly:true});
  try{
    db.exec('PRAGMA query_only=ON; BEGIN');
    return await inspectBackup(db,previous[0],slug,receipt,snapshot+'.files');
  }finally{db.close();}
}

// A matching receipt checks the business snapshot, not the attachment bytes or
// platform identity. Those require independent host evidence.
export function compareReceipts(plan,before,first,reopened){
  assert.equal(plan.mode,'applied');
  const ids=new Set();
  for(const [i,row] of [before,first,reopened].entries()){
    assert.equal(row.state,'private');
    assert.equal(row.entryReady,false);
    assert.equal(row.version,i?plan.to:plan.from);
    assert.equal(row.build,i?plan.build:plan.previousBuild);
    for(const field of ['digest','ledgerHash','readId']) assert.match(row[field],/^[0-9a-f]{64}$/);
    for(const field of ['projects','canvases','seq','at']) assert(Number.isSafeInteger(row[field])&&row[field]>=0);
    for(const field of ['projects','canvases','seq','ledgerHash','digest'])
      assert(row[field]===before[field],'Private snapshot changed: '+field);
    ids.add(row.readId);
  }
  assert(ids.size===3 && before.at<=first.at && first.at<=reopened.at,'Expected three distinct ordered reads');
  return {version:plan.to,privateSnapshotMatched:true,attachmentsVerified:null,platformAttestation:null};
}
// Parent chat can verify receipts without a space edit, live tree or database.
function offlineComparison(mode,file,sha,...paths){
  assert.equal(paths.length,3,'Expected BEFORE FIRST REOPENED');
  const patch=readFileSync(file);
  assert.equal(digest(patch),sha,'Wrong release digest');
  const {format,bases,next}=JSON.parse(gunzipSync(patch,{maxOutputLength:16*1024*1024}));
  assert.equal(format,1);
  const rows=paths.map(path=>JSON.parse(readFileSync(path)));
  const rollback=mode==='compare-rollback';
  const original=rows[rollback?1:0];
  const base=bases.find(b=>b.tag===original.build&&b.revision===original.version);
  assert(base&&older(binding(base).revision,binding(next).revision),'Unknown upgrade path');
  const [from,to]=rollback?[next,base]:[base,next];
  const result=compareReceipts({mode:'applied',from:from.revision,to:to.revision,
    previousBuild:from.tag,build:to.tag},...rows);
  return {mode,scope:'receipts-only',...result,snapshotMatched:null};
}

async function main(){
  const [mode,file,sha,slug,live,stage]=process.argv.slice(2);
  if(mode==='compare'||mode==='compare-rollback')return offlineComparison(...process.argv.slice(2));
  const receipts=process.argv.slice(8);
  assert(process.argv.length===8+({prepare:2,receipts:4}[mode]??0),
    'prepare|verify|applied|restored|receipts PATCH SHA256 SLUG LIVE STAGE [SNAPSHOT BEFORE [FIRST REOPENED]]');
  const patch=readFileSync(file);
  const proof=receipts.slice(1).map(f=>JSON.parse(readFileSync(f)));
  const phase=mode==='receipts'?'applied':mode;
  const copy=receipts.length?await checkCopy(phase,patch,sha,slug,live,receipts[0],proof.at(-1)):null;
  const plan=upgrade(phase,patch,sha,slug,live,stage);
  if(mode==='receipts')compareReceipts(plan,...proof);
  return {...plan,...copy,platformAttestation:null};
}
if(process.argv[1]&&process.argv[1]!=='-'&&realpathSync(process.argv[1])===fileURLToPath(import.meta.url)){
  console.log(JSON.stringify(await main()));
}
