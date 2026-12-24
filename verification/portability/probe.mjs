// Private diagnostic only. Never expose this as a public or general-purpose action.
import {snapshot} from '../../prototype/install/progress.mjs';
import {installationAction} from '../../prototype/install/sync.mjs';
import {probeServices} from '../../prototype/install/services.mjs';
import {TABLES} from '../../prototype/install/records.mjs';
import {readBytes} from '../../prototype/install/uploads.mjs';
import {businessAction} from '../../prototype/install/business.mjs';

async function sha(bytes){
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
}

export async function runtime(){
  const checks={
    imports:()=>[snapshot,installationAction,probeServices,readBytes,businessAction].every(f=>typeof f==='function')&&!!TABLES.projects,
    randomUUID:()=>{
      const a=crypto.randomUUID(),b=crypto.randomUUID();
      return a!==b&&[a,b].every(v=>/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(v));
    },
    TextEncoder:()=>new TextEncoder().encode('中').join()==='228,184,173',
    sha256:async()=>await sha(new Uint8Array([97,98,99]))==='ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    URLSearchParams:()=>new URLSearchParams('q=%E4%B8%AD+%2B').get('q')==='中 +',
    atob:()=>atob('AP8=')==='\x00\xff',
    TextDecoder:()=>{
      const decoder=new TextDecoder('utf-8',{fatal:true});
      if(decoder.decode(new Uint8Array([228,184,173]))!=='中')return false;
      try{decoder.decode(new Uint8Array([255]));return false;}catch{return true;}
    }
  };
  const results={};
  for(const [name,check] of Object.entries(checks)){
    try{results[name]=await check();}catch{results[name]=false;}
  }
  return results;
}

const begin={op:'begin',path:'/api/files?name=%E6%B5%8B%E8%AF%95%2B.bin',mime:'application/octet-stream',
  size:131073,sha:'cd8ecd98b225e906256c538b8d26dd1cb1912cf9db46a5d083035eefdb38df20'};
const parts=[
  {index:0,base64:'AAEC'.repeat(43690)+'AAE=',sha:'ffc7f284675d99bb8f85bd9bcfd242797b23acf2d9551f4ca215da03b1cd255a'},
  {index:1,base64:'/w==',sha:'a8100ae6aa1940d0b663bb31cd466142ebbdbd5187131b92d93818987832eb89'}
];
const create={op:'request',method:'POST',path:'/api/projects/quick-create',expected:0,body:{}};
const list=table=>({op:'request',method:'GET',path:'/api/t/'+table});

// Provide the context from trusted host code, never from a client payload.
// Each phase runs in a separate invocation against the same disposable database.
export async function run(phase,ctx){
  const started=Date.now();
  const report={phase,ok:false,checks:[]};
  function check(name,ok,observed){
    report.checks.push({name,ok,observed});
    if(!ok)throw Error();
  }
  try{
    check('phase',['closed','seed','resume','verify','seal'].includes(phase));
    const {scope,caller,store,dispatchCount}=ctx;
    check('test environment',ctx.privateTest===true&&ctx.independentStorage===true&&ctx.dispatchDisabled===true);
    check('scope',scope.version==='1.0.23'&&caller.verified===true&&caller.permission==='business'&&
      ['user','target','build','version'].every(k=>typeof scope[k]==='string'&&scope[k].trim()!==''&&scope[k]===caller[k]));
    check('initial dispatch count',await dispatchCount()===0);
    report.runtime=await runtime();
    check('server runtime',Object.values(report.runtime).every(Boolean));
    const closed=phase==='closed'||phase==='seal';
    const act=businessAction(scope,store);
    async function call(name,q,status=200,who=caller){
      const r=await act(who,q);
      check(name,r.status===status,r.status);
      return r;
    }
    // Count raw rows, including drafts. Do not expose identifiers or file content.
    async function counts(label,revision,boards,uploads,chunks,files){
      const observed=await store.transaction(scope,async tx=>{
        check(label+' gate',tx.entryReady===!closed,tx.entryReady);
        const values=[(await tx.get('_meta','revision'))??0];
        for(const table of ['projects','canvases','_uploads','_parts','files'])values.push((await tx.list(table)).length);
        return values;
      });
      check(label,observed.every((v,i)=>v===[revision,boards,boards,uploads,chunks,files][i]),observed);
    }
    async function readProject(revision){
      const project=await call('read projects',list('projects'));
      const board=await call('read canvases',list('canvases'));
      const p=project.data[0],c=board.data[0];
      check('linked project',project.revision===revision&&board.revision===revision&&
        project.data.length===1&&board.data.length===1&&!!p.id&&!!c.id&&c.project_id===p.id&&p.title==='项目1');
      return [p.id,c.id];
    }
    async function proof(ids){
      report.fingerprint=await sha(new TextEncoder().encode(JSON.stringify(ids)));
    }
    if(closed){
      const expected=phase==='closed'?[0,0,0,0,0]:[2,1,0,2,1];
      await counts('before denial',...expected);
      for(const q of [list('projects'),{...create,entryReady:true},begin,{op:'put'},{op:'commit'},{op:'get'}])
        await call('closed '+(q.method||q.op),q,403);
      await counts('after denial',...expected);
    }else if(phase==='seed'){
      await counts('fresh',0,0,0,0,0);
      for(const [name,who] of Object.entries({missing:null,unverified:{...caller,verified:false},
        sync:{...caller,permission:'installationSync'},wrongUser:{...caller,user:caller.user+'-other'},
        wrongTarget:{...caller,target:caller.target+'-other'},staleBuild:{...caller,build:caller.build+'-old'}})){
        await call(name+' read',list('projects'),403,who);
        await call(name+' write',create,403,who);
      }
      await counts('after caller tests',0,0,0,0,0);
      let injected=false;
      const faulty={transaction:(s,fn)=>store.transaction(s,tx=>fn({
        entryReady:tx.entryReady,
        get:(...args)=>tx.get(...args),
        list:(...args)=>tx.list(...args),
        remove:(...args)=>tx.remove(...args),
        async put(kind,id,value){
          await tx.put(kind,id,value);
          if(kind==='canvases'){injected=true;throw Error('test rollback');}
        }
      }))};
      const failed=await businessAction(scope,faulty)(caller,create);
      check('fault after canvas write',injected&&failed.status===500,failed.status);
      await counts('rolled back',0,0,0,0,0);
      const race=await Promise.all([act(caller,create),act(caller,create)]);
      const statuses=race.map(r=>r.status).sort();
      check('same revision race',statuses.join()==='200,409'&&race.find(r=>r.status===200).revision===1,statuses);
      const ids=await readProject(1);
      const {id,received}=(await call('begin',begin)).data;
      check('fresh upload',received.length===0);
      await call('first chunk',{op:'put',id,...parts[0]});
      await counts('interrupted',1,1,1,1,0);
      await proof([...ids,id]);
    }else if(phase==='resume'){
      await counts('reopened',1,1,1,1,0);
      const ids=await readProject(1);
      await call('stale revision',create,409);
      await counts('after stale',1,1,1,1,0);
      const {id,received}=(await call('resume',begin)).data;
      check('first chunk retained',received.length===1&&received[0]===0);
      await proof([...ids,id]);
      const commit={...begin,op:'commit',method:'POST',expected:1,id};
      await call('missing chunk',commit,409);
      await call('wrong digest',{op:'put',id,...parts[1],sha:'0'.repeat(64)},422);
      await counts('no partial file',1,1,1,1,0);
      await call('second chunk',{op:'put',id,...parts[1]});
      const result=await call('commit',commit);
      check('single publication',result.revision===2&&result.data.id===id&&result.data.sha256===begin.sha);
      await counts('committed',2,1,0,2,1);
    }else{
      await counts('reopened after commit',2,1,0,2,1);
      const ids=await readProject(2);
      const files=await call('read files',list('files'));
      const file=files.data[0];
      check('file metadata',files.revision===2&&files.data.length===1&&file.name==='测试+.bin'&&file.size===begin.size&&file.sha256===begin.sha);
      await proof([...ids,file.id]);
      const all=new Uint8Array(begin.size);
      for(const part of parts){
        const {data}=await call('read chunk '+part.index,{op:'get',id:file.id,index:part.index});
        const bytes=Uint8Array.from(atob(data.base64),c=>c.charCodeAt(0));
        check('chunk digest '+part.index,data.index===part.index&&data.sha===part.sha&&await sha(bytes)===part.sha);
        all.set(bytes,part.index*131072);
      }
      report.sha256=await sha(all);
      check('whole file',report.sha256===begin.sha);
    }
    report.ok=true;
  }catch{
    report.blocked=report.checks.at(-1)?.ok===false?report.checks.at(-1).name:'host exception';
  }
  try{report.dispatchCount=await ctx.dispatchCount();}catch{report.dispatchCount=null;}
  if(report.dispatchCount!==0){report.ok=false;report.blocked='dispatch count';}
  report.elapsedMs=Date.now()-started;
  return report;
}
