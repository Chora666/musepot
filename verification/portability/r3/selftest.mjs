// Offline fixtures only. A fresh SQLite connection per statement, no transaction API.
import {DatabaseSync} from 'node:sqlite';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {actions,inspect} from './server.mjs';
import {cell,ddl,maxBytes,snapshotStore} from './store.mjs';
import {verifySample} from '../combined/client.mjs';

export async function selftest(){
  const home=mkdtempSync(join(tmpdir(),'mp-r3-'));
  const saved={fetch:globalThis.fetch,document:globalThis.document,location:globalThis.location};
  let connections=0,unexpected=0;
  const trap=()=>{unexpected++;throw Error('forbidden');};
  function fixture(options={}){
    const file=join(home,crypto.randomUUID()+'.db');
    const config={target:'private',owner:'fixture',run:'offline',build:'local',buildAlias:'B01',storage:'db+blob',
      sdkVersion:'0.0.0',manifestSha256:'0'.repeat(64),salt:crypto.randomUUID(),expiresAt:Date.now()+60000,
      approved:true,backend:true,media:true,entryReady:false,isolated:true,ownerVerified:true,buildVerified:true,
      casVerified:true,dispatchCovered:true,exclusiveKey:true,privateSameOrigin:true,...options};
    const ctx={viewer:{userId:'fixture',ownerUserId:'fixture',spaceSlug:'private',source:'local',
      authenticated:true,isOwner:true},slug:'private',tool:{generate_media:trap},agent:{spawnTask:trap,status:trap},
      blobs:{head:trap,put:trap,getUrl:trap},db:trap};
    function query(sql,args=[]){
      assert(!/;|\b(BEGIN|COMMIT|ROLLBACK|SAVEPOINT)\b/i.test(sql));
      const db=new DatabaseSync(file);
      connections++;
      try{return db.prepare(sql).all(...args);}finally{db.close();}
    }
    query(ddl);
    const blob={puts:0,head:()=>blob.bytes?.length??null,
      put(k,bytes){assert.equal(k,'mp-r3-64.bin');blob.puts++;blob.bytes=bytes.slice();},
      getUrl:()=>'/private/sample'};
    const open=(opt={})=>actions({...ctx,invocationId:crypto.randomUUID()}, {...config,...opt},query,blob);
    const row=()=>query('SELECT * FROM mp_r3')[0];
    const db=()=>cell(query,row().scope,'offline-internal');
    return {config,ctx,query,blob,open,row,db};
  }
  try{
    const f=fixture();
    const audit=await inspect({...f.ctx,viewer:null},f.config);
    assert.equal(audit.ownerShape,false);
    assert.equal(f.row(),undefined);
    assert.equal((await inspect({...f.ctx,agent:{}},f.config)).methods.spawnTask,false);
    for(const change of [null,...[{delegate:true},{onBehalfOf:'someone'},{source:'remote'},
      {spaceSlug:'other'},{userId:'other'},{authenticated:false},{isOwner:false}].map(v=>({...f.ctx.viewer,...v}))])
      await assert.rejects(actions({...f.ctx,invocationId:'x',viewer:change},f.config,f.query,f.blob),/owner/);
    for(const bad of [{approved:false},{isolated:false},{ownerVerified:false},{dispatchCovered:false},
      {privateSameOrigin:false},{exclusiveKey:false},{buildVerified:false},{casVerified:false},{entryReady:true}])
      await assert.rejects((await f.open(bad)).start(),/unverified/);
    assert.equal(f.row(),undefined);
    await (await f.open()).start();
    await assert.rejects((await f.open()).start(),/start-denied/);
    await assert.rejects((await f.open({build:'other'})).backend('closed'),/meter/);
    await assert.rejects((await f.open()).backend('seed'),/prerequisite/);

    globalThis.document={baseURI:'https://demo.invalid/'};
    globalThis.location={origin:'https://demo.invalid'};
    globalThis.fetch=async (url,options)=>{
      assert.equal(url.href,'https://demo.invalid/private/sample');
      assert.equal(options.redirect,'error');
      assert.equal(options.cache,'no-store');
      return new Response(f.blob.bytes);
    };
    async function backend(name){await (await f.open()).backend(name);}
    async function verify(server,client){
      const {challenge,receipt}=await (await f.open()).media(server);
      const current=await (await f.open()).report();
      assert.equal(current.pending,client);
      assert(!current.steps.some(s=>s.phase===client));
      const observed=await verifySample(receipt);
      await assert.rejects((await f.open()).browser(client,'other',observed),/stale/);
      await (await f.open()).browser(client,challenge,observed);
      const before=f.row();
      await assert.rejects((await f.open()).browser(client,challenge,null),/stale/);
      assert.deepEqual(f.row(),before);
    }
    await backend('closed');
    await backend('seed');
    await verify('serverPut','browserVerifyPut');
    await backend('resume');
    await verify('serverReopen','browserVerifyReopen');
    await backend('verify');
    const last=await f.open();
    await last.backend('seal');
    assert.equal((await last.report()).independentRead,false);
    const report=await (await f.open()).report();
    assert(report.complete&&report.revoked&&report.independentRead);
    assert.equal(report.reason,'finished');
    assert.equal(report.dispatchCount,0);
    assert.equal(f.blob.puts,1);
    assert.equal(report.steps.length,9);
    assert.equal(report.steps.reduce((n,p)=>n+(p.observed.checks?.length??0),0),104);
    assert(!JSON.stringify(report).includes('/private/sample'));
    assert.equal(await last.stop(),false);

    // Independent stale drafts, revocation during a write, and a bounded record.
    const g=fixture({media:false});
    await (await g.open()).start();
    const a=await g.db().load(),b=await g.db().load();
    await g.db().commit(a);
    await assert.rejects(g.db().commit(b),e=>e.status===409);
    const huge=await g.db().load();
    huge.data.extra='中'.repeat(maxBytes/2);
    await assert.rejects(g.db().commit(huge),e=>e.status===413);
    const claim=await g.db().load();
    claim.data.pending={phase:'seed',token:'test'};
    await g.db().commit(claim);
    const scope={user:'fixture',target:'private',build:'local',version:'1.0.23'};
    const store=snapshotStore(g.db(),scope,'seed','test');
    await assert.rejects(store.transaction(scope,async tx=>{
      await tx.put('projects','1',{title:'scratch'});
      await (await g.open()).stop();
    }),e=>e.status===409);
    assert.deepEqual(JSON.parse(g.row().body).records,[]);
    const h=fixture();
    await (await h.open()).start();
    const stale=await h.db().load();
    const facade=(await h.open()).restricted;
    await assert.rejects(facade.agent.spawnTask(),/dispatch/);
    await assert.rejects(h.db().commit(stale),e=>e.status===409);
    assert.equal(h.row().attempts,1);
    assert(h.row().revoked!==null);
    // Interleave revocation immediately before the final compare-and-swap.
    for(const mode of ['stop','expire']){
      const m=fixture({backend:false});
      await (await m.open()).start();
      const {challenge,receipt}=await (await m.open()).media('serverPut');
      const payload={phase:'put',bytes:64,sha256:receipt.sha256,channel:'owner-page-same-origin'};
      let interrupted=false;
      const action=await actions({...m.ctx,invocationId:'late'},m.config,async (sql,args)=>{
        if(sql.startsWith('UPDATE mp_r3 SET seq=seq+1,body=')){
          if(mode==='stop')await (await m.open()).stop();
          else m.query('UPDATE mp_r3 SET expires=0');
          interrupted=true;
        }
        return m.query(sql,args);
      },m.blob);
      await assert.rejects(action.browser('browserVerifyPut',challenge,payload),e=>e.status===409);
      assert(interrupted);
      assert.equal(JSON.parse(m.row().body).steps.length,1);
    }
    // A Blob put cannot be rolled back with the database. Never certify or repeat it.
    const interruptedPut=fixture({backend:false});
    await (await interruptedPut.open()).start();
    const put=interruptedPut.blob.put;
    interruptedPut.blob.put=async (...args)=>{
      put(...args);
      await (await interruptedPut.open()).stop();
    };
    await assert.rejects((await interruptedPut.open()).media('serverPut'),/media-failed/);
    await assert.rejects((await interruptedPut.open()).media('serverPut'),/inactive/);
    const afterStop=await (await interruptedPut.open()).report();
    assert.equal(afterStop.reason,'interrupted');
    assert.equal(afterStop.steps.length,0);
    assert.equal(interruptedPut.blob.puts,1);
    assert.equal(interruptedPut.blob.bytes.length,64);
    const parallel=fixture({backend:false});
    await (await parallel.open()).start();
    const startPut=async()=> (await parallel.open()).media('serverPut');
    const race=await Promise.allSettled([startPut(),startPut()]);
    assert.equal(race.filter(r=>r.status==='fulfilled').length,1);
    assert.equal(parallel.blob.puts,1);
    const {challenge,receipt}=race.find(r=>r.status==='fulfilled').value;
    const confirm=async()=> (await parallel.open()).browser('browserVerifyPut',challenge,
      {phase:'put',bytes:64,sha256:receipt.sha256,channel:'owner-page-same-origin'});
    const replies=await Promise.allSettled([confirm(),confirm()]);
    assert.equal(replies.filter(r=>r.status==='fulfilled').length,1);
    assert.equal(JSON.parse(parallel.row().body).steps.length,2);
    await (await parallel.open()).stop();
    const uncommitted=fixture({media:false});
    const test=await uncommitted.open();
    await test.start();
    const draft=await uncommitted.db().load();
    draft.data.pending={phase:'seed',token:'seed-token'};
    await uncommitted.db().commit(draft);
    await assert.rejects(snapshotStore(uncommitted.db(),scope,'seed','seed-token').transaction(scope,async tx=>{
      await tx.put('projects','1',{title:'scratch'});
      await test.restricted.inference.complete();
    }),/dispatch/);
    assert.equal(uncommitted.row().attempts,1);
    assert.deepEqual(JSON.parse(uncommitted.row().body).records,[]);
    for(const mode of ['revoked','expired','failure','wrong']){
      const m=fixture({backend:false});
      await (await m.open()).start();
      const {challenge}=await (await m.open()).media('serverPut');
      if(mode==='revoked')await (await m.open()).stop();
      if(mode==='expired')m.query('UPDATE mp_r3 SET expires=0');
      const before=m.row();
      const submit=r=>(m.open().then(a=>a.browser('browserVerifyPut',challenge,r)));
      if(mode==='failure'||mode==='wrong'){
        await assert.rejects(submit(mode==='failure'?null:{sha256:'bad'}),/browser-/);
        assert.equal(m.row().reason,mode==='failure'?'browser-failed':'browser-mismatch');
      }else{
        await assert.rejects(submit(null),/inactive/);
        await assert.rejects(submit({}),/inactive/);
        assert.deepEqual(m.row(),before);
      }
      await assert.rejects((await m.open()).media('serverReopen'),/inactive/);
      assert.equal(m.blob.puts,1);
    }
    assert.equal(unexpected,0);
    return {environment:'offline-only',connections,audit,report};
  }finally{
    Object.assign(globalThis,saved);
    rmSync(home,{recursive:true,force:true});
  }
}
