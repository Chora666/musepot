// Local reference only. No listener, external worker, model or existing data directory.
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Writable } from 'node:stream';
import { DatabaseSync } from 'node:sqlite';
import { ZipReader, Uint8ArrayReader, Uint8ArrayWriter } from '@zip.js/zip.js';
import { plan,collect,compare } from '../scripts/verify.mjs';

const artifacts=process.argv[2]==='--artifacts' && process.argv[3];
if(artifacts)mkdirSync(artifacts);
const dir=mkdtempSync(join(tmpdir(),'musepot-check-'));
process.env.DATA_DIR=dir;
delete process.env.GEN_WEBHOOK_URL;
const from=name=>import('../../prototype/server/'+name+'.ts');
const {db,insert,get,list,FILES_DIR}=await from('db');
const {importAll,exportAll}=await from('io');
const {recycle,recover,patchRow}=await from('recovery');
const {saveReference,digest}=await from('files');
const {connectInput}=await from('inputs');
const {exportProject}=await from('projectPackage');
const {handleCallback}=await from('gen');
const {installHost,markInterrupted,checkInterrupted}=await from('production');
const {checkTimeline}=await from('editing');
const {isEditTemplate}=await import('../../prototype/shared/editing.ts');
const {videoWarning}=await import('../../prototype/shared/longVideo.ts');
const read=id=>readFileSync(join(FILES_DIR,get('files',id).path));
const hash=id=>digest(read(id));
const shots=()=>list('shots',{project_id:a.id}).sort((a,b)=>a.sort-b.sort);
const original=i=>list('takes',{shot_id:shots()[i-1].id})[0].file;
const count=table=>list(table).length;
const rejected=(fn,status)=>{
  try{fn();return false;}catch(e){if(status && e.status!==status)throw e;return true;}
};
const {revision}=JSON.parse(readFileSync(new URL('../../version.json',import.meta.url)));
const target='disposable-sqlite';
const p=plan(target,revision,'reference');
let a,b,dispatchCount=0;
const audit=()=>({target,build:revision,dispatchDisabled:!process.env.GEN_WEBHOOK_URL,
  dispatchCount,evidence:'reference/local-worker-counter'});
const inspect=()=>({...audit(),private:true,isolated:process.env.DATA_DIR===dir,
  empty:count('projects')===0&&count('files')===0,evidence:'reference/fresh-temp-db'});

async function archive(marker){
  const chunks=[];
  const sink=new Writable({write(chunk,_,next){chunks.push(Buffer.from(chunk));next();}});
  sink.writeHead=()=>{};
  await exportProject(sink,a.id);
  if(artifacts)writeFileSync(join(artifacts,'project.zip'),Buffer.concat(chunks));
  const zip=new ZipReader(new Uint8ArrayReader(Buffer.concat(chunks)),{useWebWorkers:false,checkSignature:true});
  const entries=new Map();
  for(const entry of await zip.getEntries()){
    if(entries.has(entry.filename)||entry.filename.includes('..')||/^[\/\\]/.test(entry.filename))throw Error('ZIP 路径异常');
    entries.set(entry.filename,Buffer.from(await entry.getData(new Uint8ArrayWriter())));
  }
  await zip.close();
  const json=path=>JSON.parse(entries.get(path));
  const m=json('manifest.json');
  const docs=['README.md',...m.documents];
  if(entries.get('manifest.sha256').toString().trim()!==digest(entries.get('manifest.json'))||
    Object.keys(m.documentHashes).length!==docs.length||docs.some(k=>m.documentHashes[k]?.size!==entries.get(k)?.length||
      m.documentHashes[k].sha256!==digest(entries.get(k))))throw Error('项目文档校验失败');
  const types=new Map(json('05-canvas/001/nodes.json').map(n=>[n.id,n.type]));
  const edges=json('05-canvas/001/edges.json');
  const media=[...entries.keys()].filter(k=>k.startsWith('07-media/'));
  return {format:m.format,version:m.version,projectMatches:m.projectId===a.id&&json('01-project/project.json').project.id===a.id,
    shots:json('04-storyboard/shots.json').length,nodes:json('05-canvas/001/nodes.json').length,
    edges:edges.length,directions:edges.map(e=>[types.get(e.from_id),types.get(e.to_id)]),
    originalsMatch:media.length===6 && media.every(k=>m.files.some(f=>f.path===k)) &&
      media.map(k=>digest(entries.get(k))).sort().join()===shots().map(s=>hash(original(s.sort))).sort().join(),
    pending:m.pending,files:m.files.length,
    invalidFiles:m.files.filter(f=>entries.get(f.path)?.length!==f.size||digest(entries.get(f.path))!==f.sha256).length,
    missing:m.missing.length,foreignContent:[...entries.values()].some(bytes=>bytes.includes(marker)||bytes.includes(b.id))};
}

const actions={
  B01(_,sample){
    importAll(structuredClone(sample));
    importAll(sample);
    a=list('projects')[0];
    if(artifacts)writeFileSync(join(artifacts,'snapshot.json'),JSON.stringify(exportAll(true)));
    const reader=new DatabaseSync(join(dir,'musepot.db'),{readOnly:true});
    try{
      const rows=reader.prepare('SELECT s.sort,s.duration,s.chosen,t.id,f.path FROM shots s JOIN takes t ON t.shot_id=s.id JOIN files f ON f.id=t.file ORDER BY s.sort').all();
      return {projects:count('projects'),scenes:count('outline_nodes'),assets:count('assets'),files:count('files'),
        versions:count('takes'),seconds:rows.map(r=>r.duration),chosen:rows.filter(r=>r.chosen===r.id).map(r=>r.sort),
        hashes:rows.map(r=>digest(readFileSync(join(FILES_DIR,r.path))))};
    }finally{reader.close();}
  },
  B02(input){
    b=insert('projects',{title:a.title,cover:a.cover,story:input.marker});
    recycle('projects',b.id);
    const kept=list('projects')[0];
    const state={distinct:a.id!==b.id,visibleDuring:count('projects'),keptA:kept.id===a.id,cover:hash(kept.cover)};
    recover('projects',b.id);
    return {...state,restored:count('projects'),shared:get('projects',b.id).cover===kept.cover};
  },
  B03(input){
    const save=story=>patchRow('projects',b.id,{story,__base:{story:b.story}});
    save(input.newStory);
    const staleRejected=rejected(()=>save(input.staleStory),409);
    return {staleRejected,story:get('projects',b.id).story,history:list('story_versions',{project_id:b.id}).length};
  },
  B04(){
    const scene=insert('outline_nodes',{project_id:b.id,title:'异项目'});
    const first=shots()[0];
    const foreignRejected=rejected(()=>patchRow('shots',first.id,{outline_id:scene.id}),400);
    return {foreignRejected,scenePreserved:get('shots',first.id).outline_id===first.outline_id,
      shots:list('shots',{outline_id:first.outline_id}).length};
  },
  B05(input){
    const {canvas_id,from_id:x,to_id:y}=list('canvas_edges')[0];
    patchRow('canvas_nodes',x,{x:input.textX});
    const node=id=>get('canvas_nodes',id);
    const invalid=[[x,y],[x,x],[y,x]].map(([from_id,to_id])=>rejected(()=>connectInput({canvas_id,from_id,to_id,kind:'ref',ord:1}),409));
    return {movedRight:node(x).x>node(y).x,rejected:invalid,edges:list('canvas_edges').map(e=>[node(e.from_id).type,node(e.to_id).type])};
  },
  B06(input){
    const file=original(input.saveShot);
    const first=saveReference(file,'车票');
    const second=saveReference(file,'重复入库');
    return {assets:count('assets'),files:count('files'),references:list('assets',{kind:'reference'}).filter(r=>r.files.includes(file)).length,
      sameAsset:first.id===second.id,original:hash(get('assets',first.id).files[0])};
  },
  B07:input=>archive(input.marker),
  async B08(input){
    const {id:canvas_id}=list('canvases')[0];
    const node=insert('canvas_nodes',{canvas_id,type:'image',title:'回调',data:{},x:0,y:500,w:300,h:200});
    const task=insert('gen_tasks',{canvas_id,node_id:node.id,status:'running',attempts:input.attempt,mode:'t2i',input:{prompt:'车票',params:{}}});
    const payload={outputs:[{base64:read(original(input.receiptShot)).toString('base64'),mime:'image/jpeg'}]};
    const outputs=()=>list('canvas_nodes').filter(n=>n.data.sourceTaskId===task.id);
    await handleCallback(task.id,payload,input.attempt-1);
    const beforeSuccess=outputs().length;
    for(const reply of [payload,payload,{status:'failed'}])await handleCallback(task.id,reply,input.attempt);
    return {beforeSuccess,results:outputs().length,edges:list('canvas_edges',{from_id:node.id}).length,
      status:get('gen_tasks',task.id).status,original:hash(outputs()[0].data.file)};
  },
  async B09(input){
    const before=count('takes');
    const take=insert('takes',{status:'running',spec:{video:false,label:'恢复'}});
    const queries=[];
    installHost({produce(){dispatchCount++;throw Error('禁止派发');},async productionStatus(id){
      queries.push(id);
      if(queries.length===1)throw Error('offline');
      return {status:'done',output:{jpg:read(original(input.receiptShot))}};
    }});
    markInterrupted();
    await checkInterrupted(take.id);
    const afterDisconnect=get('takes',take.id).status;
    // Simulate reopening the isolated worker, retaining the original task ID.
    markInterrupted();
    await checkInterrupted(take.id);
    await checkInterrupted(take.id);
    const saved=get('takes',take.id);
    return {afterDisconnect,queries:queries.length,sameTask:queries.every(id=>id===take.id),
      versionsAdded:count('takes')-before,status:saved.status,original:hash(saved.file)};
  },
  B10({edit:{cuts,frames,targetFrames,fps,stillCuts,templates}}){
    const lengths=new Map(Object.entries(frames));
    const verify=(items,target=targetFrames)=>checkTimeline({seconds:target/fps,sources:[...lengths.keys()].map(node=>({node}))},{cuts:items},lengths);
    const still=items=>checkTimeline({template:'still',seconds:2,sources:stillCuts.map(({node})=>({node,media:'image'}))},{cuts:items},new Map());
    return {templateAccepted:templates.map(isEditTemplate),stillFrames:still(stillCuts),stillRejected:[rejected(()=>still(stillCuts.toReversed())),rejected(()=>still([{...stillCuts[0],overlap:1},{...stillCuts[1],end:31}]))],
      frames:verify(cuts),rejected:[rejected(()=>verify([{...cuts[0],end:25},cuts[1]])),
      rejected(()=>verify([cuts[1]],24)),rejected(()=>verify(cuts,targetFrames+1))]};
  },
  B11({seconds}){return {eligible:seconds.map(s=>!videoWarning(s??10,undefined,{video2:true}))};},
  async B12({creationId}){
    const {templateCatalog,readBuiltin,templatePath,templatePreview}=await import('../../prototype/shared/creationTemplates.ts');
    const {appendCandidates}=await from('ai');
    const load=file=>JSON.parse(readFileSync(new URL('../../prototype/templates/'+file,import.meta.url)));
    const ready=templateCatalog.parse(load('index.json')).entries.filter(x=>x.status==='ready');
    const before=['script_elements','shots','canvas_nodes'].map(count);
    const preset=ready.map(x=>readBuiltin(x,load(templatePath(x)))).find(t=>t.id===creationId);
    const {script,shots:cut}=templatePreview(preset,'zh').beats[0];
    const delta=()=>['script_elements','shots','canvas_nodes'].map((table,i)=>count(table)-before[i]);
    const previewOnly=delta().every(n=>n===0);
    appendCandidates({project_id:b.id,kind:'script',items:[script[0]]});
    appendCandidates({project_id:b.id,kind:'shots',items:[cut[0]]});
    const line=list('script_elements',{project_id:b.id})[0], shot=list('shots',{project_id:b.id})[0];
    return {ready:ready.length,revision:preset.revision,previewOnly,added:delta(),
      matched:line.text===script[0].text&&shot.visual===cut[0].visual,seconds:shot.duration};
  },
  async B13({saveShot}){
    const {writingAssets}=await from('ai');
    const image=original(saveShot);
    const asset=list('assets',{kind:'reference'}).find(r=>r.files.includes(image));
    const ref={id:asset.id,version:asset.updated_at,image};
    const {images}=await writingAssets([ref],true);
    const rejected=[];
    for(const [item,canRead] of [[{...ref,version:ref.version-1},true],[ref,false],[{...ref,image:original(1)},true]]){
      try{await writingAssets([item],canRead);rejected.push(false);}
      catch(e){if(e.status!==409)throw e;rejected.push(true);}
    }
    return {imageMatches:digest(Buffer.from(images[0].source.data,'base64'))===hash(image),rejected};
  },
  async B14({direction,creationId}){
    const {resolveDirection}=await import('../../prototype/shared/direction.ts');
    const prior=get('projects',a.id).direction;
    patchRow('projects',b.id,{direction});
    const value=get('projects',b.id).direction;
    const script=resolveDirection(value,'','zh','script'),shot=resolveDirection(value,'','zh','shots');
    return {isolated:JSON.stringify(prior)===JSON.stringify(get('projects',a.id).direction),
      stored:[value.genre,value.style],stages:[!!(script.story&&script.staging&&!script.camera&&!script.visual),
        !!(shot.visual&&shot.camera&&shot.sound&&!shot.story&&!shot.staging)],automatic:resolveDirection({},'','zh','shots',creationId).style};
  },
  async B15({prompts,directionTag,direction}){
    const {directionIndex,directionSuggestion}=await import('../../prototype/shared/agentDirection.ts');
    const {Location}=await import('../../prototype/shared/workspaceAgent.ts');
    const context={page:'shots',lang:'zh',buttons:[],projectId:b.id};
    const values=prompts.map(text=>directionSuggestion(text,get('projects',b.id).direction));
    const chosen=Location.parse({...context,useDirection:values[0]}).useDirection;
    const current=get('projects',b.id).direction;
    return {catalog:['genre','style'].map(k=>directionIndex(k).length),tag:directionIndex(directionTag).map(x=>x.id),
      suggestions:values.map(Boolean),once:[chosen.genre,chosen.style],nextEmpty:!Location.parse(context).useDirection,
      invalidRejected:!Location.safeParse({...context,useDirection:{style:'unknown'}}).success,
      unchanged:current.genre===direction.genre&&current.style===direction.style};
  },
  B16({ideaText}){
    const before=count('ideas');
    const {id}=insert('ideas',{text:ideaText,category:'故事'});
    const pinned=[true,false].map(value=>{
      patchRow('ideas',id,{pinned:value});
      return get('ideas',id).pinned;
    });
    return {added:count('ideas')-before,pinned,textMatches:get('ideas',id).text===ideaText};
  }
};
try{
  const report=await collect(p,{inspect,audit,observe:async(id,input,sample)=>({
    evidence:'reference.mjs/'+id,observed:await actions[id](input,sample)
  })},'reference');
  const summary=compare(p,report,'reference');
  console.log(JSON.stringify({summary,report},null,2));
  process.exitCode=summary.code;
}finally{db.close();rmSync(dir,{recursive:true,force:true});}
