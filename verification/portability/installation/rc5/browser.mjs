import {writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {join} from 'node:path';

import {steps} from '../../../../prototype/install/progress.mjs';
export async function exercise({page,f,out,narrow,errors,onReady}){
  const before=f.db.prepare('select * from mp_installation').get();
  const button=name=>page.getByRole('button',{name,exact:true});
  const snap=async label=>{
    await page.screenshot({path:join(out,label+(narrow?'-375':'-1280')+'.png')});
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  };
  let trial=page.locator('#owner .trial');
  async function review(){
    await button(narrow?'Copy reopened receipt':'复制重开回执').waitFor();
    await button(narrow?'Review private trial':'查看私有试用').click();
  }
  async function receipt(){
    await trial.locator('textarea').waitFor({state:'attached'});
    return JSON.parse(await trial.locator('textarea').inputValue());
  }
  async function checkCopy(value){
    const copy=button(narrow?'Copy trial receipt':'复制试用回执');
    if(narrow)await page.evaluate(()=>{
      Object.defineProperty(navigator,'clipboard',{configurable:true,value:undefined});
      document.execCommand=()=>false;
    });
    await copy.click();
    if(narrow){
      await trial.getByText(/Receipt selected/).waitFor();
      assert(await trial.locator('textarea').evaluate(el=>el.selectionStart===0&&el.selectionEnd===el.value.length));
      assert.deepEqual(await receipt(),value);
    }else{
      await trial.getByText(/已复制/).waitFor();
      assert.deepEqual(JSON.parse(await page.evaluate(()=>navigator.clipboard.readText())),value);
    }
  }
  async function open(){
    await button(narrow?'Open trial workspace':'进入试用工作台').click();
    await page.locator('#mp-space .app').waitFor();
  }
  const exit=async()=>{
    const origin=await page.evaluate(()=>performance.timeOrigin);
    await button(narrow?'Back to setup':'返回安装页').click();
    await review();
    assert.equal(await page.evaluate(()=>performance.timeOrigin),origin,'Returning to setup must stay in the same document');
    assert.equal(await page.locator('#mp-space').count(),0);
    return receipt();
  };
  try{
    await review();
    const start=button(narrow?'Start 60-minute private trial':'开启 60 分钟私有试用');
    await start.waitFor();
    assert(await start.isDisabled());
    await trial.locator('input').check();
    await snap('authorize');
    await start.click();
    assert.equal((await receipt()).state,'active');
    await open();
    const quick=button(narrow?'Quick start':'快速创作');
    await quick.waitFor();
    await snap('trial');
    await quick.click();
    await page.locator('.canvas-wrap').waitFor();
    await snap('board');
    const saved=await exit();
    assert.deepEqual([saved.state,saved.projects,saved.canvases],['active',1,1]);
    await snap('trial-saved');
    await checkCopy(saved);
    const context=page.context(),url=page.url();
    await page.close();
    page=await context.newPage();
    page.setDefaultTimeout(7500);
    page.on('pageerror',err=>errors.push(err.message));
    trial=page.locator('#owner .trial');
    await page.goto(url);
    await review();
    const reopened=await receipt();
    await checkCopy(reopened);
    assert.equal(saved.digest,reopened.digest);
    assert.notEqual(saved.readId,reopened.readId);
    await open();
    await button(narrow?'Quick start':'快速创作').waitFor();
    await snap('restored');
    await exit();
    await open();
    await button(narrow?'Quick start':'快速创作').waitFor();
    assert.equal((await exit()).digest,reopened.digest);
    await button(narrow?'Seal trial permanently':'永久封存试用').click();
    await trial.getByText(/试用已封存|Trial sealed/).waitFor();
    const sealed=await receipt();
    await checkCopy(sealed);
    assert.equal(sealed.state,'sealed');
    assert.equal(reopened.digest,sealed.digest);
    writeFileSync(join(out,(narrow?'webkit':'chromium')+'-trial.json'),JSON.stringify({
      'trial-saved':saved,'trial-reopened':reopened,'trial-sealed':sealed
    }));
    assert.equal(await button(narrow?'Open trial workspace':'进入试用工作台').count(),0);
    await snap('sealed');
    assert.deepEqual(f.db.prepare('select * from mp_installation').get(),before);
    // Simulated independent authorities, only in the local browser fixture.
    const host=await f.installer(),{scope}=host,prefix=await host.load();
    const progress=[...prefix.report.progress,...steps.map(step=>({step,item:'阶段结论',result:'通过',
      at:new Date().toISOString(),counts:'1/1',next:'offline',evidence:'fixture'}))];
    const writer={...scope,verified:true,permission:'installationSync'};
    const sync=await host.syncReport(writer,{...scope,progress},prefix);
    assert.equal(sync.status,200);
    assert.equal(sync.snapshot.entryReady,false);
    const {seq,hash}=await host.load();
    const admin={...writer,permission:'deliver'},proof={...admin,seq,hash,limits:[]};
    assert.equal((await host.deliver(admin,{...proof,installationExit:0},{...proof,approved:true})).status,200);
    onReady();
    await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
    await page.getByText(/请关闭并重开这个空间，进入正式工作台|Close and reopen this space to enter/).waitFor();
    assert.equal(await page.locator('#mp-space').count(),0);
    await snap('activation-reopen');
    await page.close();
    page=await context.newPage();
    page.setDefaultTimeout(7500);
    page.on('pageerror',err=>errors.push(err.message));
    await page.goto(url);
    await button(narrow?'Quick start':'快速创作').waitFor();
    assert.equal(await page.locator('.mp-trial').count(),0);
    assert.equal(f.db.prepare('select body from mp_installation').get().body,'[]');
    await snap('activated');
  }catch(e){
    await snap('error');
    console.error((await page.locator('body').innerText()).slice(0,600));
    throw e;
  }
}
