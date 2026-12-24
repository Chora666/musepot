// Repository-only. All requests are intercepted in Playwright. No live SDK or network.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {chromium,webkit} from 'playwright';
import {ddl} from './store.mjs';
import {actions} from './server.mjs';

const client=readFileSync(new URL('../combined/client.mjs',import.meta.url),'utf8');
for(const engine of [chromium,webkit])test(engine.name()+' four records and browser rejection',async t=>{
  const browser=await engine.launch();
  t.after(()=>browser.close());
  for(const corrupt of [false,true]){
    const db=new DatabaseSync(':memory:');
    t.after(()=>db.close());
    db.exec(ddl);
    const query=(sql,args)=>db.prepare(sql).all(...args);
    let bytes,puts=0,reads=0;
    const blob={head:()=>bytes?.length??null,put:(_,data)=>{puts++;bytes=data.slice();},getUrl:()=>'/sample'};
    const c={target:'private',owner:'demo',run:'demo',build:'test',buildAlias:'B01',storage:'temp',
      sdkVersion:'0.0.0',manifestSha256:'0'.repeat(64),salt:crypto.randomUUID(),expiresAt:Date.now()+60000,
      approved:true,backend:false,media:true,entryReady:false,isolated:true,ownerVerified:true,buildVerified:true,
      casVerified:true,dispatchCovered:true,exclusiveKey:true,privateSameOrigin:true};
    const open=()=>actions({invocationId:crypto.randomUUID(),slug:c.target,
      viewer:{source:'local',userId:c.owner,ownerUserId:c.owner,isOwner:true,spaceSlug:c.target,authenticated:true}},c,query,blob);
    await (await open()).start();
    for(const put of [true,false]){
      const page=await browser.newPage({serviceWorkers:'block'});
      await page.route('**/*',route=>{
        switch(route.request().url()){
          case 'https://test.invalid/':return route.fulfill({contentType:'text/html',body:'<!doctype html>'});
          case 'https://test.invalid/client.mjs':return route.fulfill({contentType:'text/javascript',body:client});
          case 'https://test.invalid/sample':{
            const data=Buffer.from(bytes);
            if(corrupt&&!put)data[0]^=1;
            reads++;
            return route.fulfill({contentType:'application/octet-stream',body:data});
          }
          default:return route.abort();
        }
      });
      await page.goto('https://test.invalid/');
      const {challenge,receipt}=await (await open()).media(put?'serverPut':'serverReopen');
      const result=await page.evaluate(async r=>{
        const {verifySample}=await import('/client.mjs');
        try{return await verifySample(r);}catch{return null;}
      },receipt);
      const ack=(await open()).browser(put?'browserVerifyPut':'browserVerifyReopen',challenge,result);
      if(corrupt&&!put){
        assert.equal(result,null);
        await assert.rejects(ack,/browser-failed/);
      }else await ack;
      await page.close();
    }
    const report=await (await open()).report();
    assert.deepEqual([puts,reads],[1,2]);
    assert.deepEqual(report.rounds,['ok',corrupt?'failed':'ok']);
    assert.equal(report.steps.length,corrupt?3:4);
    assert(report.revoked&&report.independentRead);
    assert.equal(report.complete,!corrupt);
    assert.equal(report.dispatchCount,0);
  }
});
