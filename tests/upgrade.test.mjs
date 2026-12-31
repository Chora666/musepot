import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {stripTypeScriptTypes} from 'node:module';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import {execFileSync} from 'node:child_process';
import {build} from 'esbuild';
import {join,dirname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {tmpdir} from 'node:os';
import {mkdirSync,mkdtempSync,readFileSync,writeFileSync,rmSync,cpSync,existsSync} from 'node:fs';
import {buildHost} from '../tools/space-host.mjs';
import {prepareUpgrade,upgradePrompt} from '../tools/upgrade-history.mjs';
import {makePatch,upgrade,compareReceipts,checkCopy,inspectBackup} from '../tools/upgrade.mjs';

const sha=data=>createHash('sha256').update(data).digest('hex');
const slug='upgrade-test';
const read=(dir,path)=>readFileSync(join(dir,path));
const config='server/src/target.ts';
const write=(dir,path,data)=>{
  mkdirSync(dirname(join(dir,path)),{recursive:true});
  writeFileSync(join(dir,path),data);
};
function sql(parts,...args){
  const values=[];
  let text=parts[0];
  args.forEach((v,i)=>{
    if(v?.values&&typeof v.text==='string'){text+=v.text;values.push(...v.values);}
    else{text+='?';values.push(v);}
    text+=parts[i+1];
  });
  return {text,values};
}
async function host(dir,db){
  const core=await import(pathToFileURL(join(dir,'server/src/core.mjs')).href+'?load='+crypto.randomUUID());
  const ts=['target.ts','adapter.ts','actions.ts'].map(f=>stripTypeScriptTypes(read(dir,'server/src/'+f).toString())
    .replace(/^import .*;$/gm,'').replace(/^export /gm,'')).join('\n');
  const z=new Proxy(()=>{}, {get:()=>z,apply:()=>z});
  const actions=new Function('defineAction','z','sql',...Object.keys(core),ts+'\nreturn Actions;')
    (a=>a,z,sql,...Object.values(core));
  return async(q,userId='test')=>{
    const viewer={source:'local',authenticated:true,isOwner:true,userId,ownerUserId:userId,spaceSlug:slug};
    const ctx={viewer,slug,invocationId:crypto.randomUUID(),blobs:{getUrl:()=>assert.fail('No receipt')},db:()=>({
      all:async({text,values})=>db.prepare(text).all(...values)
    })};
    return JSON.parse((await actions.musepot.handler(ctx,{payload:JSON.stringify(q)})).result);
  };
}
async function install(call,base){
  const version=base.revision,build=base.tag;
  const read={op:'installation',version};
  const check={op:'ownerCheck',version,build,confirm:'save-owner-check'};
  assert.equal((await call(check)).status,201);
  const init={op:'ownerInstall',version,build,checkedAt:(await call(read)).data.checkedAt,
    previous:null,confirm:'initialize-ledger'};
  assert.equal((await call(init)).status,201);
  assert.equal((await call({...init,previous:(await call(read)).data.bootstrap.hash,confirm:'confirm-readback'})).status,201);
  const hash=(await call(read)).data.bootstrap.hash;
  const identity={op:'ownerPrivate',version,build,hash};
  assert.equal((await call({...identity,mode:'install-private'})).status,201);
  return identity;
}
// Exercise the real prior adapter with the original owner's existing SQLite rows.
async function replayChain({inputs,bases,patch,live,stage,db,copy,grant,id,pieces,next}){
  const bridge=bases.at(-1),first=stage+'-first',second=stage+'-second';
  const prior=makePatch(join(inputs,bridge.revision),bases.slice(0,-1));
  upgrade('prepare',prior,sha(prior),slug,live,first);
  const middle=join(first,'candidate'),end=stage+'-mounted';
  const mid=await host(middle,db);
  const auth={...grant,version:bridge.revision,build:bridge.tag,mode:'status'};
  const before=(await mid(auth)).data;
  assert.equal((await checkCopy('prepare',patch,sha(patch),slug,middle,copy,before)).files,1);
  upgrade('prepare',patch,sha(patch),slug,middle,second);
  cpSync(join(second,'candidate'),end,{recursive:true});
  const plan=upgrade('applied',patch,sha(patch),slug,end,second);
  const final=await host(end,db);
  const status=await final({op:'installation',version:next.revision});
  assert.deepEqual(status.data.upgrades,[grant.version,bridge.revision]);
  const current={...auth,version:next.revision,build:next.tag};
  const after=(await final(current)).data;
  const reopened=await host(end,db);
  const receipt=(await reopened(current)).data;
  assert(compareReceipts(plan,before,after,receipt).privateSnapshotMatched);
  assert.equal((await checkCopy('applied',patch,sha(patch),slug,end,copy,receipt)).files,1);
  const file=await reopened({...current,mode:'rpc',request:{op:'get',id,index:0,count:2}});
  assert.deepEqual(file.data.map(r=>Buffer.from(r.base64,'base64')),pieces);
  cpSync(join(second,'previous'),end,{recursive:true});
  upgrade('restored',patch,sha(patch),slug,end,second);
  const restored=await host(end,db);
  assert.equal((await restored(auth)).data.digest,before.digest);
}
const fixture=process.env.MP_RELEASE_REPLAY||process.env.MP_UPGRADE_ZIPS;
test('MP-096 compatible files only, no blank upgrade, same ledger, project, media and rollback',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'mp-patch-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const inputs=process.env.MP_RELEASE_REPLAY||join(dir,'inputs');
  const kit=join(inputs,'hatch');
  const tool=join(inputs,'Upgrade.mjs');
  if(!process.env.MP_RELEASE_REPLAY){
    await buildHost(kit);
    if(fixture)await prepareUpgrade(inputs,fixture);
    else await build({entryPoints:['tools/upgrade.mjs'],bundle:true,format:'esm',platform:'node',target:'node22',outfile:tool});
  }
  const next=JSON.parse(read(kit,'binding.json'));
  const patch=fixture?read(inputs,'patch.gz'):null;
  const bases=fixture?JSON.parse(gunzipSync(patch)).bases:[{...next,revision:'0.0.1'}];
  if(fixture){
    assert.deepEqual(patch,makePatch(kit,bases));
    assert(patch.length<1000000);
  }
  const bad=structuredClone(bases[0]);
  bad.files.at(-1).bytes++;
  bad.tag='mp-'+sha(JSON.stringify({source:bad.source,files:bad.files}));
  assert.throws(()=>makePatch(kit,[bad]),/Schema/);
  assert.throws(()=>makePatch(kit,[next]));
  assert.throws(()=>makePatch(kit,[bases[0],bases[0]]),/Duplicate build/);
  t.diagnostic(fixture?'verified release ZIPs, upgrade bytes '+patch.length:'synthetic, offline only');
  for(const base of bases){
    const live=join(dir,base.revision),stage=live+'-stage';
    // The portable suite synthesizes a previous build. Release replay additionally
    // exercises the original compiled adapters and workbenches, pinned by SHA.
    const original=structuredClone(base);
    const archive=join(inputs,base.revision);
    if(fixture) assert.deepEqual(JSON.parse(read(archive,'binding.json')),base);
    for(const f of original.files){
      let bytes=fixture?read(archive,f.path):read(kit,f.path);
      if(fixture)assert.equal(sha(bytes),f.sha256);
      else {
        if(f.path==='server/src/adapter.ts')bytes=Buffer.from(bytes.toString().replaceAll(next.revision,base.revision));
        f.bytes=bytes.length;f.sha256=sha(bytes);
      }
      write(live,f.path,bytes);
    }
    if(!fixture)original.tag='mp-'+sha(JSON.stringify({source:original.source,files:original.files}));
    const bytes=fixture?patch:makePatch(kit,[original]);
    const prompt=upgradePrompt('MusePot v'+next.revision+' · test\n',bytes,readFileSync(tool));
    assert(prompt.includes('所有只读查询和验收禁止进入 edit')&&prompt.includes('compare-rollback'));
    assert(prompt.includes('仅适用于原版私人安装 '+bases.map(b=>'v'+b.revision).join('、')+'\n'));
    for(const [suffix,content] of [['.json.gz',bytes],['.mjs',readFileSync(tool)]])
      assert(prompt.includes('/v'+next.revision+'/MusePot-v'+next.revision+'-Upgrade'+suffix+'\n'+
        content.length+' 字节，SHA-256 '+sha(content)+'\n'));
    const apply=(mode,hash=sha(bytes),id=slug)=>upgrade(mode,bytes,hash,id,live,stage);
    const auto=base.revision==='1.0.26'?'':',privateOnOpen:true';
    write(live,config,'export const target={slug:"'+slug+'",build:"'+original.tag+'"'+auto+'};\n');
    assert.throws(()=>apply('prepare','wrong'));
    assert.throws(()=>apply('prepare',undefined,'other'));
    const app='client/src/App.tsx',clean=read(live,app);
    write(live,app,'edited');
    assert.throws(()=>apply('prepare'),/Unexpected bytes/);
    assert(!existsSync(stage));
    write(live,app,clean);
    const previous=join(stage,'previous'),candidate=join(stage,'candidate');
    const result=apply('prepare');
    assert(result.changed.includes(config));
    assert(!result.changed.includes('schema.sql'));
    assert.throws(()=>apply('prepare'));
    apply('verify');
    const db=new DatabaseSync(':memory:');
    t.after(()=>db.close());
    db.exec(read(live,'schema.sql').toString());
    const upgraded=await host(candidate,db);
    const status={op:'installation',version:next.revision};
    assert.equal((await upgraded(status)).status,409);
    assert.equal((await upgraded({op:'ownerCheck',version:next.revision,build:next.tag,confirm:'save-owner-check'})).status,409);
    assert.equal(db.prepare('SELECT total_changes() n').get().n,0);
    const old=await host(live,db);
    const grant=await install(old,original);
    const rpc=(request)=>old({...grant,mode:'rpc',request});
    const pieces=[Buffer.alloc(131072,2),Buffer.alloc(131072,3)];
    const file={path:'/api/files?name=test.mp4',size:262144,mime:'video/mp4',sha:sha(Buffer.concat(pieces))};
    const id=(await rpc({op:'begin',...file})).data.id;
    for(const [index,part] of pieces.entries())
      assert.equal((await rpc({op:'put',id,index,sha:sha(part),base64:part.toString('base64')})).status,200);
    assert.equal((await rpc({op:'commit',method:'POST',id,...file,expected:0})).status,200);
    const create={op:'request',method:'POST',path:'/api/projects/quick-create',expected:1,body:{title:'旧项目'}};
    assert.equal((await rpc(create)).status,200);
    const before=(await old({...grant,mode:'status'})).data;
    const run=(mode,...args)=>JSON.parse(execFileSync(process.execPath,[tool,mode,join(dir,'patch.gz'),
      sha(bytes),slug,live,stage+'-cli',...args],{cwd:dir,encoding:'utf8'}));
    assert.equal(before.projects,1);
    const origin={version:original.revision,build:original.tag};
    const copy=join(dir,base.revision+'.db');
    db.prepare('VACUUM INTO ?').run(copy);
    write(dir,'patch.gz',bytes);
    write(dir,'before.json',JSON.stringify(before));
    assert.equal(run('prepare',copy,join(dir,'before.json')).files,1);
    assert.deepEqual(run('verify').changed,result.changed);
    assert.deepEqual(await checkCopy('prepare',bytes,sha(bytes),slug,live,copy,before),{files:1,snapshotMatched:true});
    await assert.rejects(checkCopy('prepare',bytes,sha(bytes),slug,live,copy,{...before,seq:999}));
    db.exec("SAVEPOINT missing; DELETE FROM mp_transfer_parts");
    await assert.rejects(inspectBackup(db,origin,slug,before),/fragment/);
    db.exec("ROLLBACK TO missing; RELEASE missing");
    for(const pending of [{kind:'gen_tasks',id:'pending',value:{status:'running'}},{kind:'_uploads'}]){
      db.exec('SAVEPOINT pending');
      const body=JSON.stringify([...JSON.parse(db.prepare('SELECT body FROM mp_installation').get().body),pending]);
      db.prepare('UPDATE mp_installation SET body=?').run(body);
      await assert.rejects(inspectBackup(db,origin,slug,{...before,digest:sha(body)}),/Unfinished|Unresolved/);
      db.exec('ROLLBACK TO pending; RELEASE pending');
    }
    for(const override of [{},{parts:[{}]},{receipt:{}},{expires:Date.now()+100000}]){
      db.exec('SAVEPOINT expired');
      const body=JSON.stringify([...JSON.parse(db.prepare('SELECT body FROM mp_installation').get().body),
        {id:'old',kind:'gen_tasks',value:{id:'old',agent:true,status:'running'}},
        {id:'old',kind:'_agent',value:{taskId:'old',expires:Date.now()-5000,...override}}]);
      db.prepare('UPDATE mp_installation SET body=?').run(body);
      const check=inspectBackup(db,origin,slug,{...before,digest:sha(body)});
      if(Object.keys(override).length)await assert.rejects(check,/Unresolved/);
      else assert.equal((await check).snapshotMatched,true);
      db.exec('ROLLBACK TO expired; RELEASE expired');
    }
    const n=db.prepare('SELECT total_changes() n').get().n;
    if(fixture&&base!==bases.at(-1)){
      await replayChain({inputs,bases,patch,live,stage,db,copy,grant,id,pieces,next});
      t.diagnostic(base.revision+' → '+bases.at(-1).revision+' → '+next.revision+' chain OK');
    }
    const updated={...grant,version:next.revision,build:next.tag};
    assert.equal((await upgraded(status,'foreign')).status,403);
    assert.equal((await upgraded({...grant,mode:'status'})).status,403);
    assert.equal((await upgraded({...updated,mode:'install-private'})).status,409);
    const reopened=(await upgraded(status)).data;
    assert.deepEqual(reopened.upgrades,[base.revision]);
    assert.equal(reopened.privateInstalled,true);
    const after=(await upgraded({...updated,mode:'status'})).data;
    for(const key of ['ledgerHash','projects','canvases','digest','seq'])assert.equal(after[key],before[key]);
    const download=await upgraded({...updated,mode:'rpc',request:{op:'get',id,index:0,count:2}});
    assert.deepEqual(download.data.map(r=>Buffer.from(r.base64,'base64')),pieces);
    assert.equal(db.prepare('SELECT total_changes() n').get().n,n);
    // Files saved by the new build are part of its backup, wherever they live.
    db.exec('SAVEPOINT held');
    const film=[Buffer.alloc(1048576,4),Buffer.alloc(9,5)],fragment=pieces[0].toString('base64');
    const row=(kind,id,value)=>({kind,id,value:{id,...value}});
    const held=JSON.stringify([...JSON.parse(db.prepare('SELECT body FROM mp_installation').get().body),
      row('files','film',{size:1048585,mime:'video/mp4',sha256:sha(Buffer.concat(film))}),
      row('_media','film',{piece:1048576,blobs:film.map((b,i)=>({key:'mp-file-'+i,sha:sha(b)}))}),
      row('files','still',{size:131072,mime:'image/png',sha256:sha(pieces[0])}),
      row('_media','still',{parts:[sha(fragment)]})]);
    db.prepare('UPDATE mp_installation SET body=?').run(held);
    const receipt={...after,digest:sha(held)},folder=join(dir,base.revision+'.db.files');
    await assert.rejects(inspectBackup(db,origin,slug,receipt,folder),{code:'ENOENT'});
    write(folder,'a/one',film[0]);
    await assert.rejects(inspectBackup(db,origin,slug,receipt,folder),/Missing stored file/);
    write(folder,'b/two',film[1]);
    assert.equal((await inspectBackup(db,origin,slug,receipt,folder)).files,3);
    db.prepare('UPDATE mp_transfer_parts SET base64=? WHERE digest=?').run('AAAA',sha(fragment));
    await assert.rejects(inspectBackup(db,origin,slug,receipt,folder),/fragment/);
    db.exec('ROLLBACK TO held; RELEASE held');
    // An expired inbox remains sealed across the build boundary. Only its original owner
    // can pin an existing file for the unchanged video node.
    db.exec('SAVEPOINT recovery');
    const task=crypto.randomUUID(),board='c'.repeat(16),node='d'.repeat(16);
    const input={prompt:'雨后',userPrompt:'雨后',video:true,refs:[],aspect:'16:9',seconds:30,mode:'文生视频',label:'视频',frame:0};
    const stored=JSON.parse(db.prepare('SELECT body FROM mp_installation').get().body);
    const migrated=[...stored,
      {kind:'canvases',id:board,value:{id:board,deleted_at:null}},
      {kind:'canvas_nodes',id:node,value:{id:node,canvas_id:board,type:'video',title:'视频',deleted_at:null,data:{prompt:'雨后',params:{aspect:'16:9',duration:30}}}},
      {kind:'gen_tasks',id:task,value:{id:task,canvas_id:board,node_id:node,deleted_at:null,agent:true,status:'running',input,provider:'video',outputKey:'old-key'}},
      {kind:'_agent',id:task,value:{taskId:'sealed',expires:Date.now()-1,build:original.tag}}];
    db.prepare('UPDATE mp_installation SET body=?').run(JSON.stringify(migrated));
    const query=request=>upgraded({...updated,mode:'rpc',request:{op:'request',...request}});
    const blocked=await query({method:'GET',path:'/api/gen/result/'+task});
    assert.equal(blocked.data?.canRecover,true,JSON.stringify(blocked));
    const permit={method:'POST',path:'/api/takes/recover',expected:blocked.revision,
      body:{node,id:task,confirm:'owner-file',size:1200,sha:'a'.repeat(64),hashes:['a'.repeat(64)]}};
    assert.equal((await query(permit)).status,200);
    assert.equal((await query(permit)).status,409);
    assert.equal((await query({method:'GET',path:'/api/gen/result/'+task})).data.phase,'returning');
    db.exec('ROLLBACK TO recovery; RELEASE recovery');
    cpSync(candidate,live,{recursive:true});
    const plan=apply('applied');
    assert.throws(()=>apply('verify'));
    const again=await host(live,db);
    assert.equal((await again(status)).data.privateInstalled,true);
    const second=(await again({...updated,mode:'status'})).data;
    assert.equal(compareReceipts(plan,before,after,second).privateSnapshotMatched,true);
    const fresh=join(dir,base.revision+'-after.db');
    db.prepare('VACUUM INTO ?').run(fresh);
    write(dir,'first.json',JSON.stringify(after));
    write(dir,'second.json',JSON.stringify(second));
    assert.equal(run('receipts',fresh,...['before','first','second'].map(name=>join(dir,name+'.json'))).snapshotMatched,true);
    // No LIVE, STAGE, snapshot, space identifier or builder is available to this command.
    const compare=(mode,...names)=>JSON.parse(execFileSync(process.execPath,[tool,mode,join(dir,'patch.gz'),
      sha(bytes),...names.map(name=>join(dir,name+'.json'))],{cwd:dir,encoding:'utf8',stdio:'pipe'}));
    const report=compare('compare','before','first','second');
    assert.equal(report.privateSnapshotMatched,true);
    assert.equal(report.snapshotMatched,null);
    assert.equal(report.scope,'receipts-only');
    assert.throws(()=>compare('compare','before','first','first'));
    assert.throws(()=>compare('compare-rollback','before','first','second'));
    assert.throws(()=>compare('compare','before','first'));
    write(dir,'changed.json',JSON.stringify({...second,seq:second.seq+1}));
    assert.throws(()=>compare('compare','before','first','changed'));
    assert.equal((await checkCopy('applied',bytes,sha(bytes),slug,live,copy,second)).files,1);
    for(const change of [{projects:0},{seq:0},{digest:'1'.repeat(64)},{ledgerHash:'2'.repeat(64)},
      {entryReady:true},{readId:after.readId},{build:original.tag},{version:original.revision}])
      assert.throws(()=>compareReceipts(plan,before,after,{...second,...change}));
    // Verify that a save made after cutover remains readable across rollback.
    const saved=await again({...updated,mode:'rpc',request:{...create,expected:2,body:{title:'升级后'}}});
    assert.equal(saved.status,200);
    const pref=await again({...updated,mode:'updates-on'});
    assert.equal(pref.data.daily,true);
    const prior=(await again({...updated,mode:'status'})).data;
    cpSync(previous,live,{recursive:true});
    apply('restored');
    assert.equal(run('restored').mode,'restored');
    const restored=await host(live,db);
    const back=(await restored({...grant,mode:'status'})).data;
    assert.equal(back.projects,2);
    const cold=await host(live,db);
    write(dir,'rollback-before.json',JSON.stringify(prior));
    write(dir,'rollback-first.json',JSON.stringify((await restored({...grant,mode:'status'})).data));
    write(dir,'rollback-reopen.json',JSON.stringify((await cold({...grant,mode:'status'})).data));
    assert.equal(compare('compare-rollback','rollback-before','rollback-first','rollback-reopen').version,base.revision);
    const restoredFile=await restored({...grant,mode:'rpc',request:{op:'get',id,index:0,count:2}});
    assert.deepEqual(restoredFile.data.map(r=>Buffer.from(r.base64,'base64')),pieces);
    assert.equal((await again({...updated,mode:'updates-read'})).data.daily,true);
    write(candidate,app,'edited');
    assert.throws(()=>apply('verify'),/Candidate mismatch/);
    db.exec("UPDATE mp_installation SET state='locked'");
    assert.equal((await again(status)).status,409);
    db.exec("UPDATE mp_installation SET state='private',ledger=json_set(ledger,'$.hash','bad')");
    assert.equal((await again(status)).status,409);
    t.diagnostic(base.revision+' → '+next.revision+' → '+base.revision+' OK');
  }
});
