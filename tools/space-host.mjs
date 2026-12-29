// Build with repository dependencies. Inspect the prebuilt host offline with Node alone.
import {createHash} from 'node:crypto';
import {resolve,join,relative} from 'node:path';
import {tmpdir} from 'node:os';
import {fileURLToPath} from 'node:url';
import {readFileSync as read,writeFileSync as write,copyFileSync as copy,lstatSync,
  realpathSync,mkdirSync,mkdtempSync,readdirSync,rmSync} from 'node:fs';
import assert from 'node:assert/strict';
import {ownerLedger,confirmedSnapshot} from '../prototype/install/sync.mjs';
import {sources,stage,checkInventory} from './space-source.mjs';

const root=fileURLToPath(new URL('../',import.meta.url));
const base=join(root,'prototype/install/hatch');
const hash=b=>createHash('sha256').update(b).digest('hex');
const json=file=>JSON.parse(read(file));
const description=(dir,path)=>{
  const src=join(dir,path);
  assert(lstatSync(src).isFile(),path);
  const bytes=read(src);
  return {path,bytes:bytes.length,sha256:hash(bytes)};
};
const inputs=()=>({
  source:sources(),
  wiring:['tools/space-host.mjs','prototype/server/sources.ts',...readdirSync(base).sort().map(f=>relative(root,join(base,f)))]
    .map(path=>description(root,path))
});
const paths=['client/src/App.tsx','client/src/workbench.mjs','client/src/workbench.css','client/src/workbench.d.mts',
  'server/src/actions.ts','server/src/adapter.ts','server/src/core.mjs','server/src/core.d.mts','schema.sql'];
const config='server/src/target.ts';
function binding(dir){
  const files=paths.map(path=>description(dir,path));
  const source=hash(JSON.stringify(inputs()));
  return {revision:sources().revision,source,files,tag:'mp-'+hash(JSON.stringify({source,files}))};
}
function targetSource(slug,tag,layout){
  assert(['hatch','acceptance','private'].includes(layout));
  const template=read(join(base,'target.ts'),'utf8');
  if(!slug){
    assert.equal(layout,'hatch');
    return template;
  }
  assert(/^[a-z0-9][a-z0-9-]*$/.test(slug));
  const mode=layout==='private'?',privateOnOpen:true':'';
  return template.replace('slug:""',`slug:"${slug}"`).replace('build:""',`build:"${tag}"${mode}`);
}

// Only configure an untouched, independently copied host. Never write into the kit.
export function configurePrivate(dir,reference,slug){
  assert(slug&&realpathSync(dir)!==realpathSync(reference));
  const {tag}=verify(dir,reference);
  const target=join(realpathSync(dir),config);
  assert(realpathSync(target)===target&&lstatSync(target).nlink===1);
  write(target,targetSource(slug,tag,'private'));
  return verify(dir,reference,slug,'private');
}
export function verify(dir,reference=dir,slug,layout='hatch'){
  const actual=binding(dir);
  assert.deepEqual(actual,json(join(reference,'binding.json')),'Host inputs or artifacts differ');
  const expected=targetSource(slug,actual.tag,layout);
  assert(lstatSync(join(dir,config)).isFile());
  assert.equal(read(join(dir,config),'utf8')===expected,true,'Incorrect target configuration');
  return {...actual,configured:Boolean(slug),target:description(dir,config)};
}
// The acceptance host installs nativeBindings without optional media providers.
export function verifyAcceptanceMedia(id,route){
  if(!['transcribe','dictation','referenceImage','video','longVideo','editing'].includes(id))return;
  const c=route?.contract;
  if(route?.probe!==null||route.status!==501||c?.rejected!==422||c.denied!==403||
     c.foreign!==403||c.stale!==409||!Number.isSafeInteger(c.bytes)||c.bytes<1||
     typeof c.sha256!=='string'||!/^[a-f0-9]{64}$/.test(c.sha256))
    throw Error('服务副本缺少媒体校验或误报直连 '+id);
}

// STAGE and the mounted modules have different layouts. Authenticate each
// inventory independently against this kit, never against the other capture.
function compiledInputs(report,layout,kit){
  assert(['hatch','acceptance','private'].includes(layout));
  const {tag,files}=verify(join(kit,'hatch'));
  assert.equal(tag,report.build);
  assert(/^[a-z0-9][a-z0-9-]*$/.test(report.target));
  const stageManifest=sources();
  const manifest=Buffer.from(JSON.stringify(stageManifest,null,2)+'\n');
  const originals=[...stageManifest.files,...stageManifest.server,
    {path:'manifest.json',bytes:manifest.length,sha256:hash(manifest)}];
  const mounted=files.map(f=>({...f}));
  if(layout==='acceptance'){
    const rename={'client/src/App.tsx':'client/src/Installed.tsx','server/src/actions.ts':'server/src/installed.ts'};
    for(const f of mounted)f.path=rename[f.path]??f.path;
    for(const [path,digest] of Object.entries(json(join(kit,'acceptance/overlay.json')))){
      const item=description(join(kit,'acceptance/host'),path);
      assert.equal(item.sha256,digest);
      mounted.push(item);
    }
  }
  const bytes=Buffer.from(targetSource(report.target,tag,layout));
  mounted.push({path:config,bytes:bytes.length,sha256:hash(bytes)});
  return {mounted,originals,tag,stageManifest};
}

// Measure the two directories together on the builder. Do not copy the reference
// inventory into a receipt or allow an after-build pass to backfill missing inputs.
export function measure(phase,layout,stageDir,host,slug,folder,kit=root){
  assert(['before','after'].includes(phase));
  assert(lstatSync(stageDir).isDirectory()&&lstatSync(host).isDirectory());
  assert.notEqual(realpathSync(stageDir),realpathSync(host));
  assert.notEqual(realpathSync(host),realpathSync(join(kit,layout==='acceptance'?'acceptance/host':'hatch')));
  const build=json(join(kit,'hatch/binding.json')).tag;
  const {mounted,originals}=compiledInputs({target:slug,build},layout,kit);
  const files=readdirSync(stageDir,{recursive:true}).filter(path=>!lstatSync(join(stageDir,path)).isDirectory())
    .map(path=>description(stageDir,path.replaceAll('\\','/')));
  const actual=mounted.map(({path})=>description(host,path));
  checkInventory(files,originals);
  checkInventory(actual,mounted);
  if(phase==='after'){
    checkInventory(json(join(folder,'stage-received.json')).files,originals);
    const before=json(join(folder,'capture-before-build.json'));
    assert(before.tag===build&&before.configured===true);
    checkInventory(before.actual,mounted);
  }
  mkdirSync(folder,{recursive:true});
  const stageFile=phase==='before'?'stage-received':'stage-after-build';
  const captureFile='capture-'+phase+'-build';
  const existing=readdirSync(folder);
  for(const name of [stageFile,captureFile])assert(!existing.includes(name+'.json'),'Evidence already exists');
  const save=(file,data)=>write(join(folder,file+'.json'),JSON.stringify(data)+'\n',{flag:'wx',mode:0o600});
  save(stageFile,{files});
  save(captureFile,{tag:build,configured:true,actual});
  return {phase,layout,originals:files.length,mounted:actual.length,verified:false};
}

function operatorEvidence(page){
  const valid=value=>typeof value==='string'&&value.trim().length>=5&&!/^(unknown|pending|false)$/i.test(value.trim());
  assert(['owner','authorized-assistant'].includes(page.operator),'缺少实际操作人类别');
  assert(valid(page.authorizationEvidence),'缺少本轮操作与写入授权依据');
  assert(valid(page.evidence)&&valid(page.reopenEvidence)&&page.evidence.trim()!==page.reopenEvidence.trim(),
    '缺少首开与重开两次页面观察');
}

// Stable across JSON object reformatting. Positions of reads, steps and services are significant.
function evidenceJSON(value){
  return JSON.stringify(value,(_,item)=>item && typeof item==='object' && !Array.isArray(item)
    ?Object.fromEntries(Object.keys(item).sort().map(key=>[key,item[key]])):item);
}

// Verify only the installation page and its bounded, locked prefix. This cannot grant delivery.
export async function verifyBootstrap(folder,kit=root){
  const file=name=>json(join(folder,name+'.json'));
  const {target,build}=file('profile');
  const page=file('owner-page');
  assert.deepEqual(Object.keys(page).sort(),['authorizationEvidence','environment','evidence','initialBuild','operator','private','reopenEvidence','reopenedBuild','target'],'页面观察字段不符');
  const version=sources().revision;
  assert(page.private===true&&page.target===target&&page.initialBuild===build&&page.reopenedBuild===build,
    '私有空间或两次页面标签不符');
  operatorEvidence(page);
  assert(['host','offline-only'].includes(page.environment),'缺少观察环境');
  const measured=verifyCompiled({target,build},folder,'hatch',kit);
  const signed=file('frontend-receipt');
  // A later review may annotate the working copy. Verify the untouched signoff too.
  if(Object.keys(signed.evidence??{}).length){
    assert.deepEqual(file('original-signoff'),measured,'缺少原始签收');
    signed.evidence={};
  }
  assert.deepEqual(signed,measured,'签收原件与实测清单不符');
  const [first,second,reopen]=['first','second','reopen'].map(file);
  const {checkedAt,startedAt}=first.bootstrap;
  assert(Number.isSafeInteger(second.bootstrap.confirmedAt),'缺少确认时间');
  const scope={version,target,build};
  const a=await ownerLedger(scope,checkedAt,startedAt);
  const b=await ownerLedger(scope,checkedAt,startedAt,second.bootstrap.confirmedAt);
  const reads=new Set();
  const candidates=['chat','write','writeImages','associate','answer','summarize','image'];
  for(const [sample,entry] of [[first,a],[second,b],[reopen,b]]){
    const {seq,hash,confirmedAt}=entry;
    const {readId}=sample.bootstrap;
    assert(typeof readId==='string'&&/^[a-f0-9]{64}$/.test(readId)&&!reads.has(readId),'缺少独立读取');
    reads.add(readId);
    const list=sample.services.candidates;
    assert(Array.isArray(list)&&new Set(list).size===list.length&&list.every(id=>candidates.includes(id)),'服务候选异常');
    const expected=await confirmedSnapshot(scope,entry,{seq,hash});
    delete expected.preparation;
    assert.deepEqual(sample,{...expected,bootstrap:{seq,hash,checkedAt,startedAt,confirmedAt,readId},
      services:{candidates:list,manual:['referenceImage','video','longVideo'],direct:[]}},'账本前缀、摘要、服务或十行读回不符');
  }
  assert.deepEqual(first.services,second.services,'追加时接线发生变化');
  assert.deepEqual(second.services,reopen.services,'重开后接线发生变化');
  // Local comparison only. Never infer platform provenance from the page itself.
  let readLogs=null;
  if(readdirSync(folder).includes('read-logs.json')){
    const logs=file('read-logs');
    assert(Array.isArray(logs)&&logs.length===3,'需要三份独立日志');
    const refs=new Set();
    logs.forEach((log,i)=>{
      assert(log.target===target&&log.build===build&&log.action==='musepot'&&log.op==='installation'&&
        log.status===200&&typeof log.invocationId==='string'&&log.invocationId.trim()&&
        hash(log.invocationId)===[first,second,reopen][i].bootstrap.readId,'平台调用与应用读回不符');
      assert(typeof log.source==='string'&&log.source.trim()&&!refs.has(log.source.trim()),'缺少独立日志位置');
      refs.add(log.source.trim());
    });
    readLogs='matched-source-review-required';
  }
  const result={readLogs,scope:'installation-page',environment:page.environment,operator:page.operator,
    build,checkedAt,seq:2,hash:b.hash,progress:b.report.progress,entryReady:false,deliveryAuthorized:false,
    evidenceDigest:hash(evidenceJSON([page,first,second,reopen])),
    platformAttestation:null,platformDispatchCount:null};
  return result;
}

// A fresh private install has its own persistence test. Never grant delivery from these files.
export async function verifyPrivate(folder,kit=root){
  const base=await verifyBootstrap(folder,kit);
  const load=name=>json(join(folder,name+'.json'));
  const samples=['private-installed','private-saved','private-reopened'].map(load);
  const ids=new Set(['first','second','reopen'].map(name=>load(name).bootstrap.readId));
  const {seq,digest}=samples[1],version=sources().revision;
  assert(Number.isSafeInteger(seq)&&seq>0&&typeof digest==='string'&&/^[a-f0-9]{64}$/.test(digest)&&
    digest!==hash('[]'),'私人工作台保存摘要异常');
  let previous=load('second').bootstrap.confirmedAt;
  for(const [index,sample] of samples.entries()){
    const {at,readId}=sample,count=index===0?0:1;
    assert(Number.isSafeInteger(at)&&at>=previous,'私人工作台时序异常');
    assert(typeof readId==='string'&&/^[a-f0-9]{64}$/.test(readId)&&!ids.has(readId),'读取标识无效或重复');
    assert.deepEqual(sample,{version,build:base.build,ledgerHash:base.hash,entryReady:false,state:'private',
      at,readId,seq:count?seq:0,projects:count,canvases:count,digest:count?digest:hash('[]')},
      '私人安装、保存或重开回执不一致');
    previous=at;
    ids.add(readId);
  }
  return {scope:'private-install',environment:base.environment,operator:base.operator,build:base.build,
    ledgerHash:base.hash,seq,projects:1,canvases:1,entryReady:false,deliveryAuthorized:false,
    evidenceDigest:hash(evidenceJSON([base.evidenceDigest,...samples])),platformAttestation:null};
}

// A trial has its own receipts. It never advances an installation or a service check.
export async function verifyTrial(folder,kit=root){
  const base=await verifyBootstrap(folder,kit);
  const load=name=>json(join(folder,name+'.json'));
  const samples=['trial-saved','trial-reopened','trial-sealed'].map(load);
  const ids=new Set(['first','second','reopen'].map(name=>load(name).bootstrap.readId));
  const {until,seq,digest}=samples[0];
  const version=sources().revision;
  let previous=load('second').bootstrap.confirmedAt;
  assert(Number.isSafeInteger(until)&&until>=previous+3600&&Number.isSafeInteger(seq)&&seq>0&&
    typeof digest==='string'&&/^[a-f0-9]{64}$/.test(digest),'试用快照或时限异常');
  for(const [index,sample] of samples.entries()){
    const {at,sealedAt,readId}=sample;
    const sealed=index===2;
    assert(Number.isSafeInteger(at)&&at>=previous&&at>=until-3600,'试用时间不符');
    assert(sealed?Number.isSafeInteger(sealedAt)&&previous<=sealedAt&&sealedAt<=at:
      sealedAt===null&&at<until,'未在有效期内读回或封存缺失');
    assert(typeof readId==='string'&&/^[a-f0-9]{64}$/.test(readId)&&!ids.has(readId),'重复或无效的试用读取');
    assert.deepEqual(sample,{version,build:base.build,ledgerHash:base.hash,entryReady:false,
      state:sealed?'sealed':'active',until,at,sealedAt,seq,projects:1,canvases:1,digest,readId},
      '试用状态、项目、画布或摘要不一致');
    ids.add(readId);
    previous=at;
  }
  return {scope:'private-trial',environment:base.environment,operator:base.operator,build:base.build,
    ledgerHash:base.hash,seq,projects:1,canvases:1,sealed:true,entryReady:false,deliveryAuthorized:false,
    evidenceDigest:hash(evidenceJSON([base.evidenceDigest,...samples])),platformAttestation:null};
}

export function verifyCompiled(report,folder,layout,kit=root){
  const {mounted,originals,tag,stageManifest}=compiledInputs(report,layout,kit);
  // Check reported observations for consistency. Original sources still need review.
  if(layout!=='acceptance'&&report.effective===true){
    const page=report.frontend?.ownerPage;
    assert(page?.initialBuild===tag&&page.reopenedBuild===tag,'缺少所有者首开与重开同构建标签');
    assert(typeof page.evidence==='string'&&page.evidence.trim(),'缺少所有者页面证据位置');
    operatorEvidence(page);
    assert(page.environment==='host'&&page.private===true&&page.target===report.target,'需要当前私有空间的宿主观察');
  }
  const received=json(join(folder,'stage-received.json')).files;
  checkInventory(received,originals);
  checkInventory(json(join(folder,'stage-after-build.json')).files,originals);
  for(const name of ['capture-before-build','capture-after-build']){
    const capture=json(join(folder,name+'.json'));
    assert.equal(capture.tag,tag);
    assert.equal(capture.configured,true);
    checkInventory(capture.actual,mounted);
  }
  // Only retain measured source metadata. Mount and visual evidence stay empty.
  const actual=new Map(received.map(row=>[row.path,row]));
  const select=entries=>entries.map(({path})=>{
    const {bytes,sha256}=actual.get(path);
    return {path,bytes,sha256};
  });
  return {revision:stageManifest.revision,target:report.target,build:tag,entry:stageManifest.entry,
    digest:stageManifest.digest,received:select(stageManifest.files),serverReceived:select(stageManifest.server),
    built:[],serverBuilt:[],evidence:{}};
}
export async function buildHost(dest){
  const {build}=await import('esbuild');
  mkdirSync(dest,{recursive:true});
  assert.equal(readdirSync(dest).length,0,'Host destination must be empty');
  const kit=realpathSync(dest);
  const folder=realpathSync(mkdtempSync(join(tmpdir(),'mp-host-')));
  try{
    checkInventory(stage(folder));
    checkInventory(sources().server.map(f=>description(folder,f.path)),sources().server);
    const dir=join(folder,'client/src');
    const client=join(kit,'client/src'),server=join(kit,'server/src');
    mkdirSync(client,{recursive:true});
    mkdirSync(server,{recursive:true});
    for(const f of ['adapter.ts','actions.ts','core.d.mts','target.ts'])copy(join(base,f),join(server,f));
    copy(join(base,'client.tsx'),join(client,'App.tsx'));
    copy(join(base,'workbench.d.mts'),join(client,'workbench.d.mts'));
    copy(join(base,'schema.sql'),join(kit,'schema.sql'));
    for(const f of ['port.mjs','main.mjs'])copy(join(base,f),join(dir,f));
    for(const f of ['core.mjs','video2.mjs','media.mjs','migration.mjs','generation.mjs'])copy(join(base,f),join(folder,f));
    // Keep the product's source projection. A cold cache preserves prior selections.
    const projection=read(join(root,'prototype/server/sources.ts'),'utf8').match(/export const short[^]*?(?=type Key =)/)?.[0];
    assert(projection?.includes('function canvasSources(canvasId: string)'));
    write(join(folder,'sources.ts'),"import {shotPrompt,shotSeconds,shotSpec} from './client/src/musepot/shared/studio.ts';\nconst currentReferences=()=>undefined;\n"+
      projection.replace('function canvasSources(canvasId: string)','function canvasSources(canvasId: string,get,list)'));
    const options={bundle:true,minify:true,format:'esm',target:'es2022',platform:'browser',metafile:true,
      nodePaths:[join(root,'node_modules')],define:{'process.env.NODE_ENV':'"production"'}};
    const ui=await build({...options,jsx:'automatic',entryPoints:[join(dir,'main.mjs')],outfile:join(client,'workbench.mjs'),
      inject:[join(base,'browser-storage.mjs')],external:['react','react-dom'],
      plugins:[{name:'space-bridge',setup(b){
        b.onResolve({filter:/^(\.\/api|@hatch\/space-sdk\/client)$/},args=>{
          if(args.importer===join(dir,'App.tsx'))return {path:join(dir,'port.mjs')};
        });
      }}]});
    const backend=await build({...options,entryPoints:[join(folder,'core.mjs')],inject:[join(base,'runtime.mjs')],outfile:join(server,'core.mjs')});
    const imports=[...Object.values(ui.metafile.outputs),...Object.values(backend.metafile.outputs)].flatMap(x=>x.imports);
    assert(imports.every(x=>x.path.startsWith('data:image/svg+xml,')||['react','react-dom','react/jsx-runtime'].includes(x.path)));
    const result=binding(kit);
    write(join(kit,'binding.json'),JSON.stringify(result,null,2)+'\n');
    return verify(kit);
  }finally{rmSync(folder,{recursive:true,force:true});}
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  const [cmd,dir,reference,slug,layout]=process.argv.slice(2);
  if(cmd==='signoff'&&dir&&reference){
    const receipt=verifyCompiled(json(join(dir,'profile.json')),dir,reference);
    write(join(dir,'frontend-receipt.json'),JSON.stringify(receipt,null,2)+'\n',{flag:'wx',mode:0o600});
    console.log(JSON.stringify({received:receipt.received.length,serverReceived:receipt.serverReceived.length,verified:false}));
  }
  else if(cmd==='measure'&&process.argv.length===9)console.log(JSON.stringify(measure(...process.argv.slice(3))));
  else if(cmd==='build'&&dir)console.log((await buildHost(dir)).tag);
  else if(cmd==='configure-private'&&dir&&reference&&slug&&process.argv.length===6)
    console.log(JSON.stringify(configurePrivate(dir,reference,slug)));
  else if(cmd==='capture'&&dir&&reference&&slug){
    const {tag,files,target,configured}=verify(dir,reference,slug,layout);
    console.log(JSON.stringify({tag,configured,actual:[...files,target]}));
  }
  else if(cmd==='verify'&&dir)console.log(JSON.stringify(verify(dir,reference,slug,layout),null,2));
  else throw Error('space-host.mjs build EMPTY_DIR | verify ROOT [REFERENCE [SLUG [private]]] | configure-private SPACE_ROOT hatch SLUG');
}
