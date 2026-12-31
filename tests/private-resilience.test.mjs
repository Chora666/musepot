import test from 'node:test';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
import {tsImport} from 'tsx/esm/api';
import {setup,get} from './business-fixture.mjs';
const {createTransport,readInstallation}=await tsImport('../prototype/space/bridge.ts',import.meta.url);

const answer=(revision,status=200)=>({result:JSON.stringify({revision,status,data:{revision}})});
test('private status retries transient responses with longer deadlines, never a denial or conflict',async t=>{
  const deadlines=[],delays=[];
  t.mock.method(AbortSignal,'timeout',ms=>{deadlines.push(ms);return new AbortController().signal;});
  t.mock.method(globalThis,'setTimeout',(fn,ms)=>{delays.push(ms);queueMicrotask(fn);});
  for(const status of [200,401,403,404,409,429,503]){
    deadlines.length=delays.length=0;
    let probes=0;
    const request=createTransport(async ({payload})=>{
      const q=JSON.parse(payload);
      assert.equal(q.path,'/api/status');
      assert.equal(q.method,'GET');
      if(++probes===2)throw Object.assign(Error('unavailable'),{status:503});
      return answer(1,probes===3?200:status);
    },()=>assert.fail(),true);
    await Promise.all([request.check(),request.check()]);
    assert.deepEqual(deadlines,status===503?[5000,10000,15000]:[5000]);
    assert.deepEqual(delays,status===503?[1000,3000]:[]);
  }
});
test('private probe reconciles a late local commit without accepting a foreign revision',async()=>{
  for(const order of ['ack-last','probe-last','other-tab','denied','missing-ack']){
    const read=Promise.withResolvers(),write=Promise.withResolvers(),probe=Promise.withResolvers();
    const calls=[];
    let revision=3;
    const request=createTransport(async ({payload})=>{
      const q=JSON.parse(payload);
      calls.push(q);
      if(q.path==='/api/status')return probe.promise;
      if(q.method==='PATCH')return write.promise;
      if(q.path==='/api/t/canvases'&&calls.length===2)return read.promise;
      return answer(revision);
    },()=>assert.fail(),true);
    await request('/api/t/projects');
    const pending=request('/api/t/canvases').then(r=>r.status,e=>e.name);
    await new Promise(setImmediate);
    const patch=request('/api/t/canvas_nodes/a',{method:'PATCH',body:'{}'}).then(r=>r.status,e=>e.name);
    await new Promise(setImmediate);
    read.reject(Error('offline'));
    await new Promise(setImmediate);
    assert.equal(calls.at(-1).path,'/api/status');
    revision=4;
    if(order!=='probe-last'){
      probe.resolve(answer(4,order==='denied'?403:200));
      await new Promise(setImmediate);
    }
    if(order==='missing-ack')write.reject(Error('offline'));
    else write.resolve(answer(4,order==='other-tab'?409:200));
    assert.equal(await patch,order==='missing-ack'?'SaveUnconfirmed':order==='other-tab'?409:200);
    if(order==='probe-last')probe.resolve(answer(3));
    const valid=order==='ack-last'||order==='probe-last';
    assert.equal(await pending,valid?200:'ConnectionInterrupted',order);
    const next=request('/api/t/projects');
    if(valid)assert.equal((await next).status,200);
    else await assert.rejects(next,{name:'ConnectionInterrupted'});
    assert.equal(calls.filter(q=>q.method==='PATCH').length,1);
    assert.equal(calls.filter(q=>q.path==='/api/status').length,1);
  }
});

test('an exhausted private media read remains recoverable even after a successful probe',async()=>{
  for(const failure of [new TypeError('network'),new DOMException('timeout','TimeoutError')]){
    let reads=0;
    const request=createTransport(async ({payload})=>{
      const q=JSON.parse(payload);
      if(q.path==='/api/status')return answer(4);
      reads++;
      throw failure;
    },()=>'',true);
    await assert.rejects(request('/api/files/sample'),{name:'ConnectionInterrupted'});
    assert.equal(reads,2);
  }
});

test('installation reads propagate the same cancellation through the single safe retry',async()=>{
  const caller=new AbortController();
  const signals=[];
  const invoke=async ({payload},signal)=>{
    assert.deepEqual(JSON.parse(payload),{op:'installation',version:'1.0.36'});
    signals.push(signal);
    if(signals.length===1)throw Error('offline');
    return new Promise((_,fail)=>signal.addEventListener('abort',()=>fail(signal.reason),{once:true}));
  };
  const pending=readInstallation(invoke,'1.0.36',caller.signal);
  await new Promise(setImmediate);
  caller.abort();
  await assert.rejects(pending,{name:'AbortError'});
  await assert.rejects(readInstallation(invoke,'1.0.36',caller.signal),{name:'AbortError'});
  assert.equal(signals.length,2);
  assert.notEqual(signals[0],signals[1]);
  assert.ok(signals.every(signal=>signal.aborted&&signal.reason===caller.signal.reason));
});

test('only installation and private status get one fresh read deadline, with no late reply replay',async t=>{
  const timers=[];
  t.mock.method(globalThis,'setTimeout',(fire,ms)=>{timers.push(ms);queueMicrotask(fire);});
  for(const receipt of [undefined,{build:'mp-'+'1'.repeat(64),hash:'2'.repeat(64)}]){
    const late=Promise.withResolvers(),signals=[];
    const read=async({payload},signal)=>{
      assert.deepEqual(JSON.parse(payload),receipt?{op:'ownerPrivate',mode:'status',version:'1.0.36',...receipt}:
        {op:'installation',version:'1.0.36'});
      signals.push(signal);
      return late.promise;
    };
    await assert.rejects(readInstallation(read,'1.0.36',new AbortController().signal,receipt),{name:'TimeoutError'});
    assert.deepEqual(timers.splice(0),receipt?[8000,16000]:[3000,5000]);
    assert.equal(signals.length,2);
    assert.ok(signals.every(s=>s.aborted));
    late.resolve(answer(1));
  }
});

test('installation and receipt recovery distinguish transient errors from denials and valid empty setup',async()=>{
  for(const sdk of [true,false])for(const status of [403,409,429,500,502,503,504]){
    let count=0;
    const read=async()=>{
      if(++count===2)return answer(2);
      if(sdk)throw Object.assign(Error(),{status:String(status)});
      return answer(1,status);
    };
    const pending=readInstallation(read,'1.0.36',new AbortController().signal);
    if(status>=500)assert.deepEqual(await pending,answer(2));
    else if(sdk)await assert.rejects(pending);
    else assert.deepEqual(await pending,answer(1,status));
    assert.equal(count,status>=500?2:1);
  }
  for(const result of ['{"status":503,"data":{"phase":"awaitingSync"}}','{']){
    let calls=0;
    const pending=readInstallation(async()=>{calls++;return {result};},'1.0.36',new AbortController().signal);
    if(result==='{')await assert.rejects(pending,SyntaxError);
    else assert.deepEqual(await pending,{result});
    assert.equal(calls,1);
  }
});

function privateVideo(intercept,count=12,bulk=false,maxGroup){
  const calls=[],url='/api/files/sample';
  const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
  const bytes=Buffer.alloc(count*131072-23);
  const parts=Array.from({length:count},(_,index)=>{
    const part=bytes.subarray(index*131072,(index+1)*131072).fill(index);
    return {id:'sample',index,sha:sha(part),base64:part.toString('base64')};
  });
  const file={id:'sample',group:4,bulk,maxGroup,size:bytes.length,mime:'video/mp4',sha:sha(bytes)};
  const request=createTransport(async ({payload},signal)=>{
    const q=JSON.parse(payload);
    calls.push(q);
    const fault=await intercept(q,signal);
    if(fault)return fault;
    if(q.op==='get')return {result:JSON.stringify({status:200,data:parts.slice(q.index,q.index+q.count)})};
    if(q.path?.startsWith(url))return {result:JSON.stringify({status:200,revision:1,file})};
    return answer(1);
  },()=>assert.fail(),true);
  return {calls,url,bytes,request,file};
}

test('a timed-out file lookup checks the original revision before a longer automatic read',async t=>{
  const timers=[];
  t.mock.method(AbortSignal,'timeout',ms=>{
    const timer=new AbortController();
    timers.push({timer,ms});
    return timer.signal;
  });
  for(const status of [200,403,409,201]){
    timers.length=0;
    let first=true;
    const {request,calls,url,bytes}=privateVideo(q=>{
      if(q.path==='/api/status')return status===201?answer(9):answer(1,status);
      if(q.path===url&&first){
        first=false;
        const {timer}=timers.at(-1);
        queueMicrotask(()=>timer.abort(new DOMException('late','TimeoutError')));
        return new Promise(()=>{});
      }
    },1);
    await request('/api/t/projects');
    if(status===200){
      assert.deepEqual(Buffer.from(await (await request(url)).arrayBuffer()),bytes);
      assert.deepEqual(timers.map(t=>t.ms),[30000,30000,5000,60000,60000]);
    }else{
      await assert.rejects(request(url),{name:'ConnectionInterrupted'});
      assert.equal(calls.filter(q=>q.path===url).length,1);
      assert(!calls.some(q=>q.op==='get'));
    }
    assert.equal(calls.filter(q=>q.path==='/api/status').length,1);
  }
});

test('preview gets only consecutive verified bytes and cannot mutate or replay the original',async()=>{
  const gate=Promise.withResolvers(),seen=[];
  const {request,url,bytes}=privateVideo(async q=>{
    if(q.op==='get'&&q.index===0)await gate.promise;
    if(q.op==='get'&&q.index===8)setImmediate(()=>gate.resolve());
  },25,true,8);
  const original=await request(url,{onPreview:(chunk,offset)=>{
    seen.push([offset,chunk[0]]);
    chunk.fill(99);
  }});
  assert.deepEqual(Buffer.from(await original.arrayBuffer()),bytes);
  assert.deepEqual(seen,Array.from({length:25},(_,i)=>[i*131072,i]));
  await request(url,{onPreview:()=>assert.fail()});
  const corrupt=privateVideo(q=>q.op==='get'&&q.index===0?
    {result:JSON.stringify({status:200,data:Array(8).fill({id:'sample',index:0,base64:'AQ==',sha:'bad'})})}:undefined,25,true,8);
  await assert.rejects(corrupt.request(url,{onPreview:()=>assert.fail()}),/Invalid file chunk/);
  const mismatch=privateVideo(()=>{},25,true,8);
  mismatch.file.sha='0'.repeat(64);
  let delivered=0;
  await assert.rejects(mismatch.request(url,{onPreview:chunk=>{delivered+=chunk.length;}}),/Invalid file digest/);
  assert.equal(delivered,bytes.length);
});

test('batched cold video reports verified progress, keeps groups at four on steady links and never writes',async t=>{
  let now=0;
  t.mock.method(performance,'now',()=>now);
  const {request,calls,url,bytes}=privateVideo(q=>{if(q.op==='get')now+=3500;},65,true);
  const updates=[];
  const raw=await (await request(url,{onProgress:(n,total)=>updates.push([n,total])})).arrayBuffer();
  assert.deepEqual(Buffer.from(raw),bytes);
  assert(updates.length>2);
  assert(updates.every(([n,total],i)=>total===bytes.length&&n<total&&n>(updates[i-1]?.[0]??0)));
  const gets=calls.filter(q=>q.op==='get');
  assert.equal(gets.length,17);
  assert.equal(gets.reduce((n,q)=>n+q.count,0),65);
  assert(calls.every(q=>q.method==='GET'||q.op==='get'));
  assert.equal((await request(url)).status,200);
  assert.equal(calls.filter(q=>q.op==='get').length,17);
});

test('eight-part preview requires the explicit private bulk capability and verifies all 65 parts',async()=>{
  for(const [bulk,maxGroup,expected] of [[true,8,9],[true,16,17],[false,8,undefined]]){
    const {request,calls,url,bytes}=privateVideo(()=>{},65,bulk,maxGroup);
    const updates=[];
    assert.deepEqual(Buffer.from(await (await request(url,{onProgress:n=>updates.push(n)})).arrayBuffer()),bytes);
    const reads=calls.filter(q=>q.op==='get');
    if(expected)assert.equal(reads.length,expected);
    assert(reads.every(q=>q.count<=(expected===9?8:4)));
    assert.deepEqual(reads.flatMap(q=>Array.from({length:q.count},(_,i)=>q.index+i)).sort((a,b)=>a-b),
      Array.from({length:65},(_,i)=>i));
    assert.equal(updates.length,reads.length-1);
    assert(calls.every(q=>q.method==='GET'||q.op==='get'));
  }
});

test('a verified private preview above 16 MiB reopens with a fresh owner check and no fragment replay',async()=>{
  let denied=false;
  // 311 fragments is a real 30 second original that the former 32 MiB budget never kept.
  const {request,calls,url,bytes}=privateVideo(q=>denied&&q.path===url?answer(1,403):undefined,311,true,8);
  for(let i=0;i<2;i++)assert.deepEqual(Buffer.from(await (await request(url)).arrayBuffer()),bytes);
  denied=true;
  assert.equal((await request(url)).status,403);
  assert.equal(calls.filter(q=>q.op==='get').length,39);
  assert.equal(calls.filter(q=>q.path===url).length,3);
});

test('oversized private replies split only the failed range and keep later groups small',async()=>{
  for(const failure of [413,503,'thrown']){
    const {request,calls,url,bytes}=privateVideo(q=>{
      if(q.op!=='get'||q.count<=4)return;
      if(failure==='thrown')throw Object.assign(Error(),{status:413});
      return answer(1,failure);
    },49,true,8);
    assert.deepEqual(Buffer.from(await (await request(url)).arrayBuffer()),bytes);
    const reads=calls.filter(q=>q.op==='get');
    assert.equal(reads[0].count,8);
    assert(reads.slice(3).every(q=>q.count<=4));
    assert.deepEqual(reads.filter(q=>q.count<=4).flatMap(q=>Array.from({length:q.count},(_,i)=>q.index+i))
      .sort((a,b)=>a-b),Array.from({length:49},(_,i)=>i));
  }
});

test('wide preview never retries a denial or a corrupt success as smaller batches',async()=>{
  for(const failure of [403,409,200]){
    const {request,calls,url}=privateVideo(q=>q.op==='get'?answer(1,failure):undefined,8,true,8);
    await assert.rejects(request(url));
    assert.deepEqual(calls.filter(q=>q.op==='get').map(q=>q.count),[8]);
  }
});

test('private home covers and the active preview survive navigation but still require permission',async()=>{
  const bytes=Buffer.from('cover'),sha=createHash('sha256').update(bytes).digest('hex');
  let allowed=true,metadata=0;
  const downloads=[];
  const request=createTransport(async ({payload})=>{
    const q=JSON.parse(payload);
    if(q.op==='get'){
      downloads.push(q.id);
      return {result:JSON.stringify({status:200,data:[{id:q.id,index:0,sha,base64:bytes.toString('base64')}]})};
    }
    metadata++;
    const id=q.path.split('/').pop().split('?')[0];
    return {result:JSON.stringify(allowed?{status:200,revision:1,file:{id,mime:'image/webp',group:4,size:bytes.length,sha}}:{status:403})};
  },()=>assert.fail(),true);
  const open=id=>request('/api/files/'+id);
  for(const id of ['a','b','c','d','film','a','b','c','film'])assert.equal((await open(id)).status,200);
  assert.equal(metadata,9);
  assert.deepEqual(downloads,['a','b','c','d','film']);
  await open('sixth');
  await open('d');
  assert.deepEqual(downloads.slice(5),['sixth','d']);
  allowed=false;
  assert.equal((await open('film')).status,403);
  assert.equal(downloads.length,7);
});

test('private SDK transport reconnects on status zero or invalid status but never repeats explicit denials',async()=>{
  for(const status of [0,null,'',NaN,'0','invalid',400,401,'403',409,429]){
    let fault=true;
    const {calls,request,url}=privateVideo(q=>{
      if(fault&&q.op==='get'){
        fault=false;
        throw Object.assign(new TypeError('network'),{status});
      }
    },1);
    const denied=Number(status)>=400;
    if(denied)await assert.rejects(request(url),{status});
    else assert.equal((await request(url)).status,200);
    assert.equal(calls.filter(q=>q.op==='get').length,denied?1:2);
    assert.equal(calls.filter(q=>q.path==='/api/status').length,denied?0:1);
  }
});

test('exhausted transient file replies and SDK errors retain a read-only recovery path',async()=>{
  for(const chunk of [false,true])for(const thrown of [false,true]){
    let remaining=2;
    const {calls,request,url}=privateVideo(q=>{
      if(q.path==='/api/status'||(q.op==='get')!==chunk||!remaining)return;
      remaining--;
      if(thrown)throw Object.assign(Error('no response'),{status:503});
      return answer(1,503);
    },1);
    await assert.rejects(request(url),{name:'ConnectionInterrupted'});
    assert.equal(remaining,0);
    assert.equal(calls.filter(q=>q.path==='/api/status').length,1);
    assert.equal((await request(url)).status,200);
    assert(calls.every(q=>q.op==='get'||q.method==='GET'));
  }
});

test('private cold groups leave capacity for business reads, accelerate and back off on a slow reply',async t=>{
  let now=0;
  t.mock.method(performance,'now',()=>now);
  const gate=Promise.withResolvers();
  let active=0,peak=0,slow;
  const {request,calls,url}=privateVideo(async q=>{
    if(q.op!=='get')return;
    peak=Math.max(peak,++active);
    await gate.promise;
    if(q.count===4&&!slow){now+=3100;slow=q;}
    active--;
  },28);
  const pending=request(url);
  await new Promise(setImmediate);
  assert.deepEqual(calls.filter(q=>q.op==='get').map(q=>q.count),[2,2]);
  assert.equal((await request('/api/t/projects')).status,200);
  gate.resolve();
  assert.equal((await pending).status,200);
  assert(slow);
  assert(calls.slice(calls.indexOf(slow)+1).some(q=>q.count===2));
  assert(peak<=3);
});

test('slow bulk groups halve in stages and regain four parts on a steady high-latency link',async t=>{
  let now=0;
  t.mock.method(performance,'now',()=>now);
  const {request,calls,url,bytes}=privateVideo(q=>{
    if(q.op==='get')now+=q.index<36?11000:6500;
  },65,true,8);
  assert.deepEqual(Buffer.from(await (await request(url)).arrayBuffer()),bytes);
  const gets=calls.filter(q=>q.op==='get');
  assert.equal(gets[0].count,8);
  assert(gets.some(q=>q.count===4));
  assert(gets.some(q=>q.count===2));
  assert(gets.some(q=>q.count===1&&q.index<50));
  assert.equal(gets.at(-2).count,4);
  assert(gets.length<=22,`65 parts used ${gets.length} calls`);
});

test('very slow private media narrows to a single lane without blocking the project list',async t=>{
  let now=0;
  t.mock.method(performance,'now',()=>now);
  const gate=Promise.withResolvers();
  let active=0,peak=0,total=0;
  const {request,calls,url}=privateVideo(async q=>{
    if(q.op!=='get')return;
    if(++total<=2){now+=11000;return;}
    peak=Math.max(peak,++active);
    await gate.promise;
    now+=6200;
    active--;
  },14);
  const pending=request(url);
  while(!active)await new Promise(setImmediate);
  assert.equal((await request('/api/t/projects')).status,200);
  gate.resolve();
  assert.equal((await pending).status,200);
  assert.equal(peak,1);
  const gets=calls.filter(q=>q.op==='get');
  assert(gets.some(q=>q.count===1));
  assert(gets.at(-2).count>=2);
});

test('private chunk timeout checks status and serializes smaller reads without replaying received bytes',async t=>{
  let now=0,active=0,peak=0,probed=false;
  t.mock.method(performance,'now',()=>now);
  const timers=[];
  t.mock.method(AbortSignal,'timeout',ms=>{
    const timer=new AbortController();
    timers.push({timer,ms});
    return timer.signal;
  });
  const {request,calls,url,bytes}=privateVideo(async q=>{
    if(q.path==='/api/status')probed=true;
    if(q.op!=='get')return;
    if(q.index===0&&!probed){
      const {timer}=timers.at(-1);
      queueMicrotask(()=>timer.abort(new DOMException('timeout','TimeoutError')));
      return new Promise(()=>{});
    }
    if(!probed)return;
    peak=Math.max(peak,++active);
    await new Promise(setImmediate);
    now+=6500;
    active--;
  },65,true,8);
  assert.deepEqual(Buffer.from(await (await request(url)).arrayBuffer()),bytes);
  assert.equal(peak,1);
  const reads=calls.filter(q=>q.op==='get');
  assert.equal(timers.find(t=>t.timer.signal.aborted).ms,60000);
  assert.equal(reads.shift().count,8);
  assert(reads.filter(r=>r.index>=24).every(r=>r.count<=4));
  assert.equal(reads.reduce((n,r)=>n+r.count,0),65);
  assert.equal(calls.filter(q=>q.path==='/api/status').length,1);
});

test('active preview keeps the verified prefix after repeated lost groups, reauthorizes and never rewrites',async()=>{
  let failed=0;
  const prefix=Promise.withResolvers();
  const {request,url,calls,bytes}=privateVideo(async q=>{
    if(q.op==='get'&&q.index<=8&&q.index+q.count>8&&failed<4){
      await prefix.promise;
      failed++;
      throw new DOMException('timeout','TimeoutError');
    }
  },33,true,8);
  const offsets=[],progress=[];
  const file=await request(url,{previewSignal:new AbortController().signal,onPreview:(_,offset)=>{
    offsets.push(offset);
    if(offset===7*131072)prefix.resolve();
  },
    onProgress:n=>progress.push(n)});
  assert.equal(failed,4);
  assert.deepEqual(Buffer.from(await file.arrayBuffer()),bytes);
  assert.deepEqual(offsets,Array.from({length:33},(_,i)=>i*131072));
  assert(progress.every((n,i)=>!i||n>=progress[i-1]));
  assert.equal(calls.filter(q=>q.op==='get'&&q.index===0).length,1);
  assert(calls.filter(q=>q.path===url).length>=2);
  assert(calls.every(q=>q.method==='GET'||q.op==='get'));
});

test('preview recovery stops at changed file, changed revision, denial or closing the preview',async()=>{
  for(const reason of ['digest','revision','denied','closed']){
    let reads=0;
    const prefix=Promise.withResolvers(),c=new AbortController();
    const {request,url,file,calls}=privateVideo(async q=>{
      if(q.path===url&&++reads>1)return {result:JSON.stringify({status:reason==='denied'?403:200,
        revision:reason==='revision'?2:1,file:{...file,sha:reason==='digest'?'different':file.sha}})};
      if(q.op==='get'&&q.index===8){
        await prefix.promise;
        if(reason==='closed')c.abort();
        throw new TypeError('network');
      }
    },25,true,8);
    await assert.rejects(request(url,{previewSignal:c.signal,onPreview:()=>prefix.resolve()}));
    assert.equal(reads,reason==='closed'?1:2);
    assert(calls.filter(q=>q.op==='get'&&q.index===8).length<=2);
  }
});

test('only private part transfers get longer waits and a lost upload ack still requires begin',async t=>{
  let ms,late=true;
  t.mock.method(AbortSignal,'timeout',n=>{ms=n;return new AbortController().signal;});
  const waits=[];
  const {request,url}=privateVideo(q=>{waits.push([q.op,ms]);},1);
  assert.equal((await request(url)).status,200);
  assert.deepEqual(waits,[['request',30000],['get',60000]]);
  const {file,messages,run}=await fixture(t,async(q,send)=>{
    waits.push([q.op,ms]);
    // The isolated business fixture has no private /api/status route.
    const reply=q.path==='/api/status'?await run(get('/api/t/projects')):await send();
    if(q.op==='put'&&late){late=false;throw new DOMException('timeout','TimeoutError');}
    return reply;
  },true);
  assert.equal((await file(new Uint8Array(131073))).ok,true);
  assert.deepEqual(messages.map(q=>q.op),['request','begin','put','request','begin','put','commit']);
  assert.deepEqual(messages.filter(q=>q.op==='put').map(q=>q.index),[0,1]);
  assert.deepEqual(waits.filter(([op])=>op==='begin'||op==='put').map(([,n])=>n),[30000,60000,30000,60000]);
});

test('private group failure cancels siblings, resumes verified ranges and merges forced preview reads',async()=>{
  const ready=Promise.withResolvers();
  let fault=true,cancelled=0;
  const {request,calls,url,bytes}=privateVideo(async (q,signal)=>{
    if(!fault||q.op!=='get')return;
    if(q.index===6){
      // Starting a fourth group proves one worker has verified its whole first batch.
      ready.resolve();
      signal.addEventListener('abort',()=>cancelled++,{once:true});
      return new Promise(()=>{});
    }
    if(q.index===2){
      await ready.promise;
      if(q.count===2)return answer(1,503);
      throw Object.assign(Error('lost'),{status:0});
    }
  },7);
  await assert.rejects(request(url),{name:'ConnectionInterrupted'});
  assert.equal(cancelled,1);
  assert.equal(calls.filter(q=>q.path==='/api/status').length,1);
  fault=false;
  const before=calls.length;
  for(const reply of await Promise.all([request(url+'?v=1'),request(url)]))
    assert.deepEqual(Buffer.from(await reply.arrayBuffer()),bytes);
  const retried=calls.slice(before);
  assert.equal(retried.filter(q=>q.path?.startsWith(url)).length,2);
  const missing=retried.filter(q=>q.op==='get').flatMap(q=>Array.from({length:q.count},(_,i)=>q.index+i));
  assert([2,3,6].every(index=>missing.includes(index)));
  assert.equal(new Set(missing).size,missing.length);
  assert(missing.length<=5);
  const again=calls.length;
  await request(url+'?v=2');
  assert.equal(calls.slice(again).filter(q=>q.op==='get').reduce((n,q)=>n+q.count,0),7);
});

test('private denials, cancellation, conflict and corrupt batches never leave resumable bytes',async()=>{
  for(const status of [400,401,403,409,'corrupt','abort']){
    const ready=Promise.withResolvers();
    let fault=true;
    const {request,calls,url}=privateVideo(async q=>{
      if(!fault||q.op!=='get')return;
      if(q.index===6)ready.resolve();
      if(q.index!==2)return;
      await ready.promise;
      if(status==='abort')throw new DOMException('cancelled','AbortError');
      if(status==='corrupt')return {result:JSON.stringify({status:200,data:[{},{}]})};
      return answer(1,status);
    },7);
    await assert.rejects(request(url));
    fault=false;
    const before=calls.length;
    assert.equal((await request(url+'?v=1')).status,200);
    assert.equal(calls.slice(before).filter(q=>q.op==='get').reduce((n,q)=>n+q.count,0),7,status);
    assert.equal(calls.some(q=>q.path==='/api/status'),false);
  }
});

test('private concurrent timeouts share one owner read, ignore late replies and let a waiter cancel',async t=>{
  const alarms=[],slow=Promise.withResolvers(),probe=Promise.withResolvers(),calls=[],signals=[];
  t.mock.method(AbortSignal,'timeout',ms=>{
    const timer=new AbortController();
    alarms.push({ms,timer});
    return timer.signal;
  });
  let stalled=false;
  const request=createTransport(async ({payload},signal)=>{
    const message=JSON.parse(payload);
    calls.push(message);
    signals.push(signal);
    if(message.path==='/api/status')return probe.promise;
    return stalled?slow.promise:answer(7);
  },()=>assert.fail(),true);
  await request('/api/t/projects');
  stalled=true;
  const controller=new AbortController();
  const paths=['projects','canvas_edges','takes','canvas_nodes','files'];
  const waiting=paths.map((name,i)=>request('/api/t/'+name,i?{}:{signal:controller.signal}));
  const cancelled=assert.rejects(waiting.shift(),{name:'AbortError'});
  await new Promise(setImmediate);
  assert.equal(alarms.length,4,'only three reads leave the queue');
  for(const {timer,ms} of alarms.slice(1)){
    assert.equal(ms,30000);
    timer.abort(new DOMException('timeout','TimeoutError'));
  }
  await new Promise(setImmediate);
  assert.equal(alarms.at(-1).ms,5000);
  controller.abort();
  await cancelled;
  assert.equal(calls.length,5,'a single probe bypasses the saturated read queue');
  assert.deepEqual(signals.map(signal=>signal.aborted),[false,true,true,true,false]);
  stalled=false;
  probe.resolve(answer(7));
  assert.deepEqual((await Promise.all(waiting)).map(r=>r.status),[200,200,200,200]);
  slow.resolve(answer(120));
  assert.equal((await request('/api/t/projects')).status,200);
  assert.equal(calls.length,10);
  assert.deepEqual(calls.filter(q=>q.path==='/api/status'),[{op:'request',method:'GET',path:'/api/status'}]);
  assert(calls.every(q=>q.method==='GET'));
});

test('private recovery never adopts another revision, accepts malformed status, or replays a write',async()=>{
  for(const bad of [answer(4),answer(3,403),answer(3,409),answer(undefined),{result:'broken'}]){
    const calls=[];
    const request=createTransport(async ({payload})=>{
      const q=JSON.parse(payload);
      calls.push(q);
      if(q.path==='/api/status')return bad;
      if(calls.length===1)return answer(3);
      throw Error('disconnected');
    },()=>assert.fail(),true);
    await request('/api/t/projects');
    await assert.rejects(request('/api/t/canvases'),{name:'ConnectionInterrupted'});
    await assert.rejects(request('/api/takes/render',{method:'POST',body:'{}'}),{name:'ConnectionInterrupted'});
    assert.deepEqual(calls.map(q=>q.path),['/api/t/projects','/api/t/canvases','/api/status']);
  }
});

test('private wake checks only a visible, idle workspace, detaches on exit and never submits a generation',async t=>{
  const win=new EventTarget(),doc=new EventTarget();
  let tick,cleared=false,now=0;
  t.mock.method(Date,'now',()=>now);
  t.mock.method(globalThis,'setInterval',fn=>{tick=fn;return 42;});
  t.mock.method(globalThis,'clearInterval',x=>{cleared=x===42;});
  for(const [key,value] of Object.entries({window:win,document:doc,navigator:{onLine:true}})){
    const original=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,value});
    t.after(()=>original?Object.defineProperty(globalThis,key,original):delete globalThis[key]);
  }
  const calls=[],states=[];
  const request=createTransport(async ({payload})=>{
    const q=JSON.parse(payload);
    calls.push(q.path);
    if(q.method==='POST')throw Error('missing receipt');
    return answer(1);
  },()=>assert.fail(),true);
  const stop=request.watch(state=>states.push(state));
  await request('/api/t/projects');
  now=44000;tick();
  doc.hidden=true;now=95000;tick();
  assert.equal(calls.length,1);
  doc.hidden=false;
  doc.dispatchEvent(new Event('visibilitychange'));
  win.dispatchEvent(new Event('focus'));
  await new Promise(setImmediate);
  assert.equal(calls.length,2);
  await assert.rejects(request('/api/takes/render',{method:'POST',body:'{}'}),{name:'SaveUnconfirmed'});
  win.dispatchEvent(new Event('offline'));
  assert.equal(states.at(-1),'offline');
  win.dispatchEvent(new Event('online'));
  await new Promise(setImmediate);
  assert.equal(states.at(-1),'ready');
  const beforeLostEvent=calls.length;
  win.dispatchEvent(new Event('offline'));
  now+=15000;
  tick();
  assert.equal(calls.length,beforeLostEvent+1,'timer recovers even if the online event was lost');
  win.dispatchEvent(new Event('pageshow'));
  win.dispatchEvent(new Event('focus'));
  await new Promise(setImmediate);
  assert.equal(states.at(-1),'ready');
  assert.equal(calls.length,beforeLostEvent+1,'coalesce pageshow and focus with the pending status read');
  stop();
  assert(cleared);
  now+=90000;win.dispatchEvent(new Event('focus'));
  assert.deepEqual(calls,['/api/t/projects','/api/status','/api/takes/render','/api/status','/api/status']);
});

test('read snapshots are bounded and omit identifiers, query values and unrecognized routes',async()=>{
  const {recordRead,readSnapshot}=await tsImport('../prototype/src/transport.ts',import.meta.url);
  for(let i=0;i<34;i++)recordRead('/api/t/canvases/private-id?key=secret',503,performance.now());
  recordRead('/api/t/private-name/secret',403,performance.now());
  const snapshot=readSnapshot();
  assert.equal(snapshot.length,32);
  assert.match(snapshot[0],/^other · 403 · \d+ ms$/);
  assert.match(snapshot[1],/^canvas · 503 · \d+ ms$/);
  assert.doesNotMatch(snapshot.join(' '),/private|secret/);
  snapshot.length=0;
  assert.equal(readSnapshot().length,32);
});

async function fixture(t,intercept,personal=false){
  const {run}=await setup(t,createTransport);
  const messages=[];
  const request=createTransport(async ({payload})=>{
    const q=JSON.parse(payload);
    messages.push(q);
    return {result:JSON.stringify(await intercept(q,()=>run(q)))};
  },bytes=>Buffer.from(bytes).toString('base64'),personal);
  await request('/api/t/projects');
  const post=async(path,body)=>request(path,{method:'POST',body:JSON.stringify(body)});
  const file=bytes=>request('/api/files?name=test.png',{method:'POST',body:bytes,headers:{'content-type':'image/png'}});
  return {run,messages,request,post,file};
}

test('lost project, file and manual take replies recover only committed records, without repeating POST',async t=>{
  const {post,file,run,messages}=await fixture(t,async(q,send)=>{
    const r=await send();
    if(q.method==='POST'&&q.path!=='/api/t/shots'&&r.status===200)throw Error('response lost');
    return r;
  });
  const project=await (await post('/api/t/projects',{title:'唯一项目'})).json();
  const shot=await (await post('/api/t/shots',{project_id:project.id})).json();
  const asset=await (await file(new Uint8Array([2,4,6]))).json();
  const take=await (await post('/api/takes/manual',{shot:shot.id,project:project.id,revision:shot.updated_at,
    file:asset.id,video:false,aspect:'16:9',prompt:'静帧',label:'镜 01',refs:[]})).json();
  assert.equal(take.file,asset.id);
  assert.equal(take.shot_id,shot.id);
  for(const name of ['projects','files','takes'])assert.equal((await run(get('/api/t/'+name))).data.length,1);
  assert.equal(messages.filter(q=>q.method==='POST').length,4);
});

test('unconfirmed write without matching record stays unconfirmed, no blind replay',async t=>{
  for(const fault of ['absent','id','revision','payload']){
    const {post,messages}=await fixture(t,async(q,send)=>{
      if(q.method==='POST'&&fault==='absent')throw Error('offline');
      const r=await send();
      if(q.method==='POST')throw Error('lost');
      if(q.path?.startsWith('/api/t/projects/')&&r.status===200){
        if(fault==='id')r.data.id='aaaaaaaaaaaaaaaa';
        if(fault==='payload')r.data.title='OTHER';
        if(fault==='revision')r.revision++;
      }
      return r;
    });
    await assert.rejects(post('/api/t/projects',{title:'expected'}),{name:'SaveUnconfirmed'});
    assert.equal(messages.filter(q=>q.method==='POST').length,1);
  }
});

test('create ids are scoped to new projects or manual candidates and cannot replace a record',async t=>{
  const {run}=await setup(t,createTransport);
  const q={op:'request',method:'POST',path:'/api/t/projects',body:{title:'原件'},expected:0,createId:'aabbccddeeff1234'};
  for(const change of [{createId:'bad'},{method:'GET'},{path:'/api/t/shots'}]){
    assert.equal((await run({...q,...change})).status,400);
  }
  assert.equal((await run(q)).data.id,q.createId);
  assert.equal((await run({...q,expected:1,body:{title:'冲突'}})).status,409);
  const read=await run(get(q.path+'/'+q.createId));
  assert.equal(read.data.title,'原件');
  assert.equal(read.revision,1);
});

test('refresh stale file metadata only when our own acknowledged write overtook it',async()=>{
  for(const race of ['save','conflict','foreign']){
    const read=Promise.withResolvers(),start=Promise.withResolvers();
    const file={id:'preview',size:0,sha:createHash('sha256').digest('hex'),mime:'image/jpeg'};
    let queries=0,writes=0;
    const request=createTransport(async ({payload})=>{
      const q=JSON.parse(payload);
      if(q.path==='/api/files/preview'){
        const first=++queries===1;
        if(first){start.resolve();await read.promise;}
        return {result:JSON.stringify({status:race==='conflict'?409:200,revision:first&&race!=='foreign'?0:1,file})};
      }
      if(q.method==='PATCH')writes++;
      return answer(writes);
    },()=>assert.fail(),true);
    await request('/api/t/canvases');
    const reading=request('/api/files/preview');
    await start.promise;
    if(race!=='foreign')await request('/api/t/canvases/a',{method:'PATCH',body:'{}'});
    read.resolve();
    assert.equal((await reading).status,race==='save'?200:409);
    assert.equal(queries,race==='save'?2:1);
    assert.equal(writes,race==='foreign'?0:1);
  }
});

test('only an old task snapshot overtaken by our own save gets a fresh read',async()=>{
  for(const kind of ['result','pending'])for(const race of ['save','conflict','foreign']){
    const path='/api/gen/'+kind+'/job';
    const start=Promise.withResolvers(),read=Promise.withResolvers();
    let queries=0,writes=0;
    const request=createTransport(async ({payload})=>{
      const q=JSON.parse(payload);
      if(q.path===path&&++queries===1){
        start.resolve();
        await read.promise;
        return {result:JSON.stringify({status:race==='conflict'?409:200,revision:race==='foreign'?1:0,data:'old'})};
      }
      if(q.method==='PATCH')writes++;
      return {result:JSON.stringify({status:200,revision:writes,data:'current'})};
    },()=>assert.fail());
    await request('/api/t/canvases');
    const check=request(path);
    await start.promise;
    if(race!=='foreign')await request('/api/t/canvases/a',{method:'PATCH',body:'{}'});
    read.resolve();
    const reply=await check;
    if(race==='save')assert.equal(await reply.json(),'current');
    else assert.equal(reply.status,409);
    assert.equal(queries,race==='save'?2:1);
    assert.equal(writes,race==='foreign'?0:1);
  }
});

test('private paired puts verify both digests, recover lost responses and downshift on 413',async t=>{
  for(const fault of ['none','lost','too-large','bad-ack']){
    const {request,messages}=await fixture(t,async(q,send)=>{
      if(q.op==='put'&&q.next&&fault==='too-large')return {status:413};
      const response=await send();
      if(q.op==='begin')response.data.pair=true;
      if(q.op==='put'&&q.next){
        if(fault==='bad-ack')response.data.next.sha='0'.repeat(64);
        if(fault==='lost')return {status:503};
      }
      return response;
    },true);
    const progress=[];
    const send=request('/api/files?name=test.png',{method:'POST',body:new Uint8Array(262145).fill(10),
      headers:{'content-type':'image/png'},onProgress:(done,total)=>progress.push([done,total])});
    if(fault==='bad-ack')await assert.rejects(send,/Invalid chunk receipt/);
    else assert.equal((await send).status,200);
    const puts=messages.filter(q=>q.op==='put');
    assert.equal(puts[0].next.index,1);
    assert.deepEqual(puts.map(p=>p.index),fault==='too-large'?[0,0,1,2]:fault==='bad-ack'?[0]:[0,2]);
    assert.deepEqual(progress.map(p=>p[0]),fault==='too-large'?[0,1,2,3]:fault==='bad-ack'?[0]:[0,2,3]);
    assert.equal(messages.filter(q=>q.op==='commit').length,fault==='bad-ack'?0:1);
  }
});

test('lost begin and late put replies resume the same upload without resending received chunks',async t=>{
  let deadline,late,dropped=false;
  t.mock.method(AbortSignal,'timeout',()=>{
    deadline=new AbortController();
    return deadline.signal;
  });
  const {request,messages,run}=await fixture(t,async(q,send)=>{
    const result=await send();
    if(q.op==='begin'&&!dropped){dropped=true;throw Error('offline');}
    if(q.op==='put'&&q.index===1&&!late){
      deadline.abort(new DOMException('timeout','TimeoutError'));
      return new Promise(resolve=>{late=()=>resolve(result);});
    }
    return result;
  });
  const bytes=new Uint8Array(2*128*1024+1).fill(17),progress=[];
  const response=await request('/api/files?name=test.png',{method:'POST',body:bytes,headers:{'content-type':'image/png'},
    onProgress:(done,total)=>{assert.equal(total,3);progress.push(done);}});
  const asset=await response.json();
  late();
  await new Promise(setImmediate);
  const begins=messages.filter(q=>q.op==='begin');
  assert.deepEqual(begins,[begins[0],begins[0],begins[0]]);
  assert.deepEqual(messages.filter(q=>q.op==='put').map(q=>[q.id,q.index]),[[asset.id,0],[asset.id,1],[asset.id,2]]);
  assert.deepEqual(progress,[...progress].sort((a,b)=>a-b));
  assert.deepEqual([...new Set(progress)],[0,1,2,3]);
  assert.deepEqual(messages.filter(q=>q.op==='commit').map(q=>q.id),[asset.id]);
  assert.equal((await run(get('/api/t/files'))).data.length,1);
  assert.deepEqual(new Uint8Array(await (await request('/api/files/'+asset.id)).arrayBuffer()),bytes);
});

test('missing chunks are retransmitted only after rechecking, with two recoveries per file',async t=>{
  for(const failures of [1,3]){
    let missed=0;
    const {file,messages}=await fixture(t,async(q,send)=>{
      if(q.op==='put'&&q.index===missed&&missed<failures){missed++;return {status:503};}
      return send();
    });
    const upload=file(new Uint8Array(2*128*1024+1));
    if(failures===1)assert.equal((await upload).status,200);
    else await assert.rejects(upload,{name:'UploadInterrupted'});
    const ops=messages.slice(1).map(q=>q.op==='put'?q.index:q.op);
    assert.deepEqual(ops,failures===1?['begin',0,'begin',0,1,2,'commit']:['begin',0,'begin',0,1,'begin',1,2]);
    const puts=messages.filter(q=>q.op==='put');
    assert.deepEqual(puts[0],puts[1]);
  }
});

test('uploads stop on changed sessions, missing confirmations, bad receipts, denial or cancellation',async t=>{
  for(const fault of ['id','missing','duplicate','receipt',403,409,429,'cancel']){
    const caller=new AbortController();
    const reconcile=['id','missing','duplicate'].includes(fault);
    let begins=0;
    const {request,messages}=await fixture(t,async(q,send)=>{
      if(q.op==='begin'&&++begins===2){
        const result=await send();
        if(fault==='id')result.data.id=result.data.id.split('').map(c=>c==='0'?'1':'0').join('');
        if(fault==='missing')result.data.received=[];
        if(fault==='duplicate')result.data.received=[0,0];
        return result;
      }
      if(q.op==='put'&&q.index===1){
        if(reconcile)throw Error('offline');
        if(fault==='cancel'){caller.abort();throw Error('offline');}
        if(fault==='receipt'){const result=await send();result.data.sha='bad';return result;}
        return {status:fault};
      }
      return send();
    });
    const upload=request('/api/files?name=test.png',{method:'POST',body:new Uint8Array(128*1024+1),
      headers:{'content-type':'image/png'},signal:caller.signal});
    if(typeof fault==='number')assert.equal((await upload).status,fault);
    else await assert.rejects(upload);
    assert.equal(begins,reconcile?2:1,fault);
    assert.deepEqual(messages.filter(q=>q.op==='put').map(q=>q.index),[0,1],fault);
    assert.equal(messages.some(q=>q.op==='commit'),false,fault);
  }
});

test('35 chunks recover a transient 503 only on the failed part, reject corrupt and forbidden results',async t=>{
  const bytes=new Uint8Array(4549075).fill(37);
  let fault=503,hits=0,metadata=0;
  const {request,file}=await fixture(t,async(q,send)=>{
    if(q.method==='GET'&&q.path.startsWith('/api/files/')&&++metadata===1)return {status:502};
    if(q.op==='get'&&q.index===3){
      hits++;
      if(fault===403||fault===500||fault===503&&hits===1)return {status:fault};
      if(fault==='cancel')throw new DOMException('cancelled','AbortError');
      if(fault==='corrupt'){const result=await send();result.data.index++;return result;}
    }
    return send();
  });
  const asset=await (await file(bytes)).json();
  const read=()=>request('/api/files/'+asset.id);
  assert.deepEqual(new Uint8Array(await (await read()).arrayBuffer()),bytes);
  assert.equal(hits,2);
  assert.equal(metadata,2);
  fault=500;
  hits=0;
  await assert.rejects(read());
  assert.equal(hits,2);
  for(fault of [403,'corrupt','cancel']){
    hits=0;
    await assert.rejects(read());
    assert.equal(hits,1);
  }
});

test('a stalled canvas read gets a fresh deadline and ignores its late response',async t=>{
  let deadline;
  const deadlines=[];
  t.mock.method(AbortSignal,'timeout',ms=>{
    assert.equal(ms,30000);
    deadline=new AbortController();
    return deadline.signal;
  });
  let calls=0,late;
  const request=createTransport(async()=>{
    deadlines.push(deadline);
    if(++calls===1)return new Promise(resolve=>{late=resolve;});
    return {result:'{"status":200,"revision":3,"data":{"title":"saved"}}'};
  });
  const read=request('/api/t/canvases/123');
  await new Promise(setImmediate);
  deadlines[0].abort(new DOMException('timeout','TimeoutError'));
  assert.deepEqual(await (await read).json(),{title:'saved'});
  assert.equal(deadlines.length,2);
  assert.notEqual(deadlines[0],deadlines[1]);
  assert.equal(deadlines[1].signal.aborted,false);
  late({result:'{"status":200,"revision":2}'});
  assert.equal((await request('/api/t/projects')).status,200);
  assert.equal(calls,3);
});

test('canvas reads stop after one retry and respect abort, access, revision and write boundaries',async()=>{
  for(const [status,total] of [[503,2],[403,1],[409,1],[429,1]]){
    let calls=0;
    const request=createTransport(async()=>{
      calls++;
      return {result:JSON.stringify({status})};
    });
    assert.equal((await request('/api/t/canvas_nodes')).status,status);
    assert.equal(calls,total);
  }
  const caller=new AbortController();
  let writes=0,reads=0;
  const request=createTransport(async({payload})=>{
    if(JSON.parse(payload).method==='POST')writes++;
    else if(++reads===1)return {result:'{"status":200,"revision":3}'};
    else {caller.abort();throw Error('offline');}
    return {result:'{"status":503}'};
  });
  await request('/api/t/projects');
  await assert.rejects(request('/api/takes/render',{method:'POST',body:'{}'}),{name:'SaveUnconfirmed'});
  await assert.rejects(request('/api/t/canvases',{signal:caller.signal}));
  assert.deepEqual([writes,reads],[1,2]);
});

test('a failed media group shrinks once without replaying successful parts',async t=>{
  const bytes=new Uint8Array(557032).fill(27);
  const batches=[];
  let fault='split';
  const {request,file,run}=await fixture(t,async(q,send)=>{
    if(q.op!=='get'){
      const r=await send();
      if(r.file)r.file.group=4;
      return r;
    }
    batches.push([q.index,q.count]);
    if(q.count===4)return {status:fault==='deny'?403:503};
    if(q.count===2&&fault==='fail')return {status:503};
    const data=[];
    for(let i=0;i<q.count;i++)data.push((await run({...q,index:q.index+i})).data);
    if(q.count===2&&fault==='corrupt')data[0].sha='bad';
    return {status:200,data};
  });
  const asset=await (await file(bytes)).json();
  const read=()=>request('/api/files/'+asset.id+'?v=1');
  assert.deepEqual(new Uint8Array(await (await read()).arrayBuffer()),bytes);
  assert.deepEqual(batches.sort(),[[0,2],[0,4],[2,2],[4,1]]);
  for(fault of ['deny','fail','corrupt']){
    batches.length=0;
    await assert.rejects(read(),fault==='corrupt'?/Invalid file chunk/:/Missing file chunk/);
    assert.deepEqual(batches.filter(([i])=>i<4),fault==='deny'?[[0,4]]:[[0,4],[0,2]]);
  }
});

test('private grouped reads verify order, share validated bytes and reauthorize on every open',async t=>{
  const bytes=new Uint8Array(557032).fill(19);
  let reads=0,mode='wrong';
  const {request,file,run}=await fixture(t,async(q,send)=>{
    if(q.op==='get'){
      reads++;
      const data=[];
      for(let i=0;i<q.count;i++)data.push((await run({...q,index:q.index+i})).data);
      if(mode==='wrong')data[0].index++;
      return {status:200,data};
    }
    const result=await send();
    if(result.file){
      if(mode==='deny')return {status:403};
      result.file.group=4;
    }
    return result;
  });
  const asset=await (await file(bytes)).json();
  const url='/api/files/'+asset.id;
  await assert.rejects(request(url),/Wrong file chunk/);
  mode='ok';
  const before=reads;
  for(const response of await Promise.all([request(url),request(url+'?download=1')]))
    assert.deepEqual(new Uint8Array(await response.arrayBuffer()),bytes);
  assert.equal(reads-before,2);
  assert.equal((await request(url)).status,200);
  assert.equal(reads-before,2);
  await request(url+'?v=1');
  assert.equal(reads-before,4);
  mode='deny';
  assert.equal((await request(url)).status,403);
});

test('private upload waits for the same workspace and reconciles a persisted pair after a long outage',{timeout:10000},async t=>{
  const win=new EventTarget();
  for(const [key,value] of Object.entries({window:win,document:new EventTarget(),navigator:{onLine:true}})){
    const original=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,value});
    t.after(()=>original?Object.defineProperty(globalThis,key,original):delete globalThis[key]);
  }
  for(const outcome of ['resume','changed','denied','abort','unmount','timeout']){
    const caller=new AbortController(),paused=Promise.withResolvers();
    let dropped=false,expire;
    const {request,messages}=await fixture(t,async(q,send)=>{
      if(q.path==='/api/status'&&outcome==='denied')return {status:403};
      if(q.path==='/api/status')return {status:200,revision:outcome==='changed'?99:0};
      const response=await send();
      if(q.op==='begin')response.data.pair=true;
      if(q.op==='put'&&!dropped){
        dropped=true;
        win.dispatchEvent(new Event('offline'));
        throw Error('reply lost');
      }
      return response;
    },true);
    const stop=request.watch(state=>{if(state==='offline')paused.resolve();});
    const original=globalThis.setTimeout;
    const timer=t.mock.method(globalThis,'setTimeout',(fn,ms,...args)=>{
      if(ms===300000){expire=fn;return;}
      return original(fn,ms,...args);
    });
    try{
      const upload=request('/api/files?name=test.png',{method:'POST',body:new Uint8Array(262145).fill(10),
        signal:caller.signal,headers:{'content-type':'image/png'}}).then(r=>r.status,e=>e.name);
      await paused.promise;
      await new Promise(setImmediate);
      assert.equal(messages.filter(q=>q.op==='put').length,1);
      if(outcome==='abort')caller.abort();
      else if(outcome==='unmount')stop();
      else if(outcome==='timeout')expire();
      else win.dispatchEvent(new Event('online'));
      const ok=outcome==='resume';
      assert.equal(await upload,ok?200:outcome==='abort'?'AbortError':'ConnectionInterrupted',outcome);
      assert.deepEqual(messages.filter(q=>q.op==='put').map(q=>q.index),ok?[0,2]:[0]);
      const begins=messages.filter(q=>q.op==='begin');
      assert.deepEqual(begins,ok?[begins[0],begins[0]]:[begins[0]]);
      assert.equal(messages.filter(q=>q.op==='commit').length,ok?1:0);
    }finally{stop();timer.mock.restore();}
  }
});

test('stored videos upload in larger pieces and resume only the missing addresses',async t=>{
  const digest=b=>createHash('sha256').update(b).digest('hex');
  const step=1048576,film=Buffer.concat([1,2,3,4,5].map((n,i)=>Buffer.alloc(i<4?step:99,n)));
  const pieces=Array.from({length:5},(_,i)=>film.subarray(i*step,(i+1)*step));
  const puts=[];
  let revision=0,address=i=>'./blobs/mp-file-'+i;
  const invoke=async ({payload})=>{
    const q=JSON.parse(payload),reply=data=>({result:JSON.stringify({status:200,revision,data})});
    if(q.op==='begin')return reply({id:'film',received:puts.map(p=>p.index),piece:step});
    if(q.op==='put'){
      assert.equal(q.next,undefined);
      assert.equal(q.sha,digest(Buffer.from(q.base64,'base64')));
      puts.push(q);
      if(puts.length===2)throw Error('reply lost');
      return reply({id:q.id,index:q.index,sha:q.sha});
    }
    if(q.op==='commit'){revision++;return reply({id:'film'});}
    if(q.path.startsWith('/api/files/film'))return {result:JSON.stringify({status:200,revision,file:{id:'film',group:4,bulk:true,maxGroup:8,
      size:film.length,sha:digest(film),mime:'video/mp4',piece:step,parts:pieces.map((b,i)=>({url:address(i),bytes:b.length,sha:digest(b)}))}})};
    assert.equal(q.path,'/api/status');
    return reply({});
  };
  const connect=()=>createTransport(invoke,bytes=>Buffer.from(bytes).toString('base64'),true);
  const sender=connect();
  await sender('/api/t/projects',{}).catch(()=>{});
  await sender('/api/status');
  const sent=await sender('/api/files?name=film.mp4',{method:'POST',body:film,headers:{'content-type':'video/mp4'}});
  assert.equal(sent.status,200);
  assert.deepEqual(puts.map(p=>p.index),[0,1,2,3,4]);
  let calls=[],answer;
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    assert.deepEqual([options.redirect,options.cache,options.mode],['error','no-store',undefined]);
    const i=Number(url.split('-').at(-1));
    calls.push(i);
    return await answer?.(i)??new Response(pieces[i]);
  });
  // The page that sent the file already holds the checked original.
  assert.deepEqual(Buffer.from(await (await sender('/api/files/film')).arrayBuffer()),film);
  assert.deepEqual(calls,[]);
  const request=connect();
  await request('/api/status');
  const open=()=>request('/api/files/film');
  // One piece stays unavailable. The next open asks for that piece alone.
  answer=async i=>{if(i===3){await new Promise(done=>setTimeout(done,50));throw new TypeError('network');}};
  await assert.rejects(open(),{name:'ConnectionInterrupted'});
  await new Promise(setImmediate);
  assert.equal(calls.filter(i=>i===3).length,2);
  const missing=[0,1,2,3,4].filter(i=>i===3||!calls.includes(i));
  calls=[];
  answer=undefined;
  assert.deepEqual(Buffer.from(await (await open()).arrayBuffer()),film);
  assert.deepEqual(calls.sort(),missing);
  calls=[];
  await open();
  assert.deepEqual(calls,[]);
  for(const [reply,times] of [[()=>new Response('',{status:403}),1],[i=>new Response(i?pieces[i]:Buffer.alloc(step,9)),1]]){
    calls=[];
    answer=reply;
    await assert.rejects(request('/api/files/film?v=1'),error=>error.name!=='ConnectionInterrupted');
    assert.equal(calls.filter(i=>i===0).length,times);
  }
  // A player starts from the first piece, so nothing else shares the link until it lands.
  let release,fed=[];
  calls=[];
  answer=i=>i?undefined:new Promise(done=>release=()=>done(new Response(pieces[0])));
  const playing=connect()('/api/files/film',{previewSignal:new AbortController().signal,onPreview:(_,offset)=>fed.push(offset/step)});
  for(let i=0;i<50&&!release;i++)await new Promise(setImmediate);
  await new Promise(done=>setTimeout(done,20));
  assert.deepEqual(calls,[0]);
  release();
  assert.deepEqual(Buffer.from(await (await playing).arrayBuffer()),film);
  assert.deepEqual(calls.sort(),[0,1,2,3,4]);
  assert.deepEqual(fed,[0,1,2,3,4]);
  // Never leave the page's own address, whatever the records say.
  for(const bad of ['https://example.com/blobs/a','./blobs/a?x=1','./other/a','//example.com/blobs/a']){
    calls=[];
    address=()=>bad;
    globalThis.location??=new URL('https://local.test/');
    await assert.rejects(request('/api/files/film?v=2'));
    assert.deepEqual(calls,[]);
  }
});

test('manual video poster stays bound to its file and older copies may reuse an exact digest only',async()=>{
  const {canvasMedia}=await tsImport('../prototype/shared/canvasInputs.ts',import.meta.url);
  const card={id:'copy',type:'video',fileHash:'a'.repeat(64),data:{file:'video',refs:[
    {file:'other',media:'video',poster:'wrong'},{file:'video',media:'video',poster:'frame'}]}};
  const source={id:'done',status:'done',spec:{video:true},file:'other',fileHash:card.fileHash,poster:'saved'};
  const read=()=>canvasMedia([card],[],[source],[]).available.get(card.id);
  assert.equal(read().poster,'frame');
  card.data.refs.pop();
  assert.equal(read().poster,'saved');
  assert.equal(read().file,'video');
  assert.equal(read().take,undefined);
  source.fileMissing=true;
  assert.equal(read().poster,undefined);
  source.fileMissing=false;
  source.fileHash='b'.repeat(64);
  assert.equal(read().poster,undefined);
});

// One workspace revision shared by this page and anyone else who writes to it.
function shared(rows={},intercept=()=>{}){
  const space={revision:5,rows,calls:[]};
  space.invoke=async ({payload})=>{
    const q=JSON.parse(payload),id=q.path?.split('/')[4];
    space.calls.push([q.method,q.path]);
    const hook=await intercept(q,space);
    if(hook)return hook;
    if(q.method!=='GET'){
      if(q.expected!==space.revision)return {result:JSON.stringify({status:409,error:'Workspace changed'})};
      const {__base:base={},...patch}=q.body;
      if(Object.keys(base).some(k=>rows[id][k]!==base[k]))return {result:JSON.stringify({status:409,error:'Field changed'})};
      Object.assign(rows[id],patch);
      space.revision++;
    }
    const reply={result:JSON.stringify({status:200,revision:space.revision,data:id?rows[id]:{}})};
    if(q.lost)throw new TypeError('network');
    return reply;
  };
  return space;
}
function stage(t){
  for(const [key,value] of Object.entries({window:new EventTarget(),document:new EventTarget(),navigator:{onLine:true}})){
    const original=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,value});
    t.after(()=>original?Object.defineProperty(globalThis,key,original):delete globalThis[key]);
  }
}
const patch=(request,body,id='a')=>request('/api/t/assets/'+id,{method:'PATCH',body:JSON.stringify(body)});

test('a private page follows a newer workspace only after its drafts are settled',async t=>{
  stage(t);
  for(const safe of [true,false]){
    const space=shared({a:{title:'old'}}),states=[];
    const request=createTransport(space.invoke,()=>'',true);
    const stop=request.watch((state,moved)=>states.push([state,!!moved]),async read=>{
      assert.deepEqual(await read('/api/t/assets/a'),{title:'theirs'});
      return safe;
    });
    await request('/api/t/projects');
    Object.assign(space.rows.a,{title:'theirs'});
    space.revision+=3;
    const reply=await request('/api/t/assets/a');
    assert.equal(reply.status,safe?200:409);
    assert.deepEqual(states,[['ready',false],safe?['ready',true]:['changed',false]]);
    if(safe)assert.equal((await patch(request,{title:'mine'})).status,200);
    else await assert.rejects(patch(request,{title:'mine'}),{name:'ConnectionInterrupted'});
    assert.equal(space.rows.a.title,safe?'mine':'theirs');
    stop();
  }
});

test('a refused draft is sent once more after following, never over a changed field or without its base',async t=>{
  stage(t);
  for(const [body,status,title] of [
    [{title:'mine',__base:{title:'old'}},200,'mine'],
    [{title:'mine',__base:{title:'older'}},409,'old'],
    [{title:'mine'},409,'old']]){
    const space=shared({a:{title:'old'}});
    const request=createTransport(space.invoke,()=>'',true);
    const stop=request.watch(()=>{},async()=>true);
    await request('/api/t/projects');
    space.revision++;
    assert.equal((await patch(request,body)).status,status);
    assert.equal(space.rows.a.title,title);
    assert.equal(space.calls.filter(([method])=>method==='PATCH').length,body.__base?2:1);
    stop();
  }
});

test('an own save whose receipt was lost is recognised right away and never sent again',async t=>{
  stage(t);
  let lose=true;
  const space=shared({a:{title:'old'}},(q,space)=>{
    if(q.method==='PATCH'&&lose){
      lose=false;
      Object.assign(space.rows.a,q.body);
      space.revision++;
      throw new TypeError('network');
    }
  });
  const states=[],settled=Promise.withResolvers();
  const request=createTransport(space.invoke,()=>'',true);
  const stop=request.watch((state,moved)=>{states.push(state);if(moved)settled.resolve();},
    async read=>(await read('/api/t/assets/a')).title==='mine');
  await request('/api/t/projects');
  await assert.rejects(patch(request,{title:'mine'}),{name:'SaveUnconfirmed'});
  await settled.promise;
  assert.deepEqual(states,['ready','ready']);
  assert.equal((await request('/api/t/assets/a')).status,200);
  assert.equal(space.calls.filter(([method])=>method==='PATCH').length,1);
  stop();
});

test('a private read overlapping an own save is read again instead of failing',async t=>{
  stage(t);
  for(const order of ['read-first','save-first']){
    const gate=Promise.withResolvers(),held=Promise.withResolvers();
    let reads=0;
    const space=shared({a:{title:'old'}},async(q,space)=>{
      if(q.path==='/api/t/files'&&!reads++){
        const revision=order==='read-first'?space.revision:space.revision+1;
        held.resolve();
        if(order==='read-first')await gate.promise;
        return {result:JSON.stringify({status:200,revision,data:[]})};
      }
      if(q.method==='PATCH'&&order==='save-first')await new Promise(done=>setTimeout(done,20));
    });
    const request=createTransport(space.invoke,()=>'',true);
    const stop=request.watch(()=>{},async()=>assert.fail('nothing foreign happened'));
    await request('/api/t/projects');
    const saving=order==='save-first'?patch(request,{title:'mine'}):undefined;
    if(saving)await new Promise(setImmediate);
    const reading=request('/api/t/files');
    await held.promise;
    if(!saving)await patch(request,{title:'mine'});
    gate.resolve();
    assert.equal((await reading).status,200);
    await saving;
    assert.equal(space.calls.filter(([method])=>method==='PATCH').length,1);
    stop();
  }
});

test('local drafts settle only when saved, or when their original values are untouched',async t=>{
  stage(t);
  const prefix='musepot:pending:assets:';
  const cases={
    landed:[{base:{title:'old'},patch:{title:'new'},unconfirmed:true},{title:'new'},true,undefined],
    typed:[{base:{title:'old'},patch:{title:'newer'},sent:{title:'new'},unconfirmed:true},{title:'new'},true,{title:'newer'}],
    untouched:[{base:{title:'old'},patch:{title:'new'}},{title:'old',body:'theirs'},true,{title:'new'}],
    never:[{base:{title:'old'},patch:{title:'new'},unconfirmed:true},{title:'old'},false,{title:'new'}],
    partial:[{base:{title:'old',body:''},patch:{title:'new',body:'b'},unconfirmed:true},{title:'new',body:'theirs'},false,{title:'new',body:'b'}],
    conflict:[{base:{title:'old'},patch:{title:'new'}},{title:'theirs'},false,{title:'new'}],
    deleted:[{base:{title:'old'},patch:{title:'new'}},undefined,false,{title:'new'}],
  };
  window.setTimeout=()=>0;
  window.matchMedia=()=>({matches:false,addEventListener(){}});
  window.location={hash:''};
  document.documentElement={dataset:{},style:{}};
  const stored={};
  Object.defineProperties(stored,{getItem:{value:key=>stored[key]??null},setItem:{value:(key,value)=>{stored[key]=value;}},
    removeItem:{value:key=>{delete stored[key];}}});
  for(const [key,value] of Object.entries({localStorage:stored,location:window.location})){
    const original=Object.getOwnPropertyDescriptor(globalThis,key);
    Object.defineProperty(globalThis,key,{configurable:true,value});
    t.after(()=>original?Object.defineProperty(globalThis,key,original):delete globalThis[key]);
  }
  t.mock.method(globalThis,'setTimeout',()=>0);
  for(const [id,[draft,row,safe,left]] of Object.entries(cases)){
    for(const key of Object.keys(stored))delete stored[key];
    stored[prefix+id]=JSON.stringify({table:'assets',id,...draft});
    // Every import starts a page of its own from the stored draft.
    const {settleDrafts,pendingFields}=await tsImport('../prototype/src/drafts.tsx',{parentURL:import.meta.url,
      tsconfig:new URL('../prototype/tsconfig.json',import.meta.url).pathname});
    assert.ok(pendingFields('assets',id),id);
    assert.equal(await settleDrafts(async path=>{assert.equal(path,'/api/t/assets/'+id);return row;}),safe,id);
    assert.deepEqual(pendingFields('assets',id),left,id);
  }
});
