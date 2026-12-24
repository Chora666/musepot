import {businessAction} from '../../../prototype/install/business.mjs';
import {conditionalStore,TABLES,newId} from '../../../prototype/install/records.mjs';
import {acceptCallback} from '../../../prototype/install/services.mjs';
import {isEditTemplate} from '../../../prototype/shared/editing.ts';
import {videoWarning} from '../../../prototype/shared/longVideo.ts';
import {templateCatalog,readBuiltin,templatePreview} from '../../../prototype/shared/creationTemplates.ts';
import catalog from '../../../prototype/templates/index.json';
import documentary from '../../../prototype/templates/content/documentary.json';
import {resolveDirection} from '../../../prototype/shared/direction.ts';
import {directionIndex,directionSuggestion} from '../../../prototype/shared/agentDirection.ts';
import {Location} from '../../../prototype/shared/workspaceAgent.ts';
import {checkTimeline,snapshotOf,archivePlan,writing,recovery} from 'product-pure';
import input from '../../fixtures/input.json';
import sample from '../../../docs/reference-data.json';
import {archive,sha} from './zip.mjs';

const must=x=>{if(!x)throw Error('assertion');};
const bytes=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
export const tableHash=()=>sha(new TextEncoder().encode(JSON.stringify({
  tables:sample.tables,format:sample.format,version:sample.version
})));
export const chunkHash=data=>sha(bytes(data));
const copy=x=>JSON.parse(JSON.stringify(x));
export function seed(){
  const rows=[];
  for(const [kind,items] of Object.entries(sample.tables)){
    must(Object.hasOwn(TABLES,kind));
    for(const value of items){
      must(value.id&&!rows.some(r=>r.kind===kind&&r.id===value.id));
      rows.push({kind,id:value.id,value});
    }
  }
  return {body:JSON.stringify(rows),files:sample.files.map(f=>[f.id,f.base64])};
}
export async function execute(scope,load,commit,files,artifact){
  const media=new Map(files.map(([id,text])=>[id,bytes(text)]));
  const underlying=conditionalStore(load,commit);
  // Immutable media live outside the bounded workspace row. Recheck the
  // original bytes when the product's reference route asks for a chunk.
  const store={transaction:(s,run)=>underlying.transaction(s,tx=>run({...tx,async get(kind,id){
    if(kind!=='_parts')return tx.get(kind,id);
    const [key,index]=id.split(':');
    const file=files.find(([k])=>k===key);
    if(!file||index!=='0')return null;
    return {id:key,index:0,base64:file[1],sha:await sha(media.get(key))};
  }}))};
  const action=businessAction(scope,store);
  const caller={...scope,verified:true,permission:'business'};
  let revision=0;
  async function request(method,path,body,status=200){
    const res=await action(caller,{op:'request',method,path,body,expected:revision});
    if(res.status!==status)throw Error('unexpected-status-'+res.status);
    if(status!==200)return true;
    revision=res.revision;
    return res.data;
  }
  const route=(t,id)=>'/api/t/'+t+(id?'/'+id:'');
  const insert=(t,data)=>request('POST',route(t),data);
  const patch=(t,id,data,status)=>request('PATCH',route(t,id),data,status);
  const all=async()=>store.transaction(scope,async tx=>Object.fromEntries(
    await Promise.all(Object.keys(TABLES).map(async t=>[t,await tx.list(t,{deleted_at:null})]))));
  const list=(t,filter)=>store.transaction(scope,tx=>tx.list(t,{deleted_at:null,...filter}));
  const get=(t,id)=>store.transaction(scope,tx=>tx.get(t,id));
  const count=async t=>(await list(t)).length;
  const results={};
  let current='B01';
  try{
    // Second import is insert-if-absent. Reject collisions with modified data.
    await store.transaction(scope,async tx=>{
      for(const row of JSON.parse(seed().body)){
        const old=await tx.get(row.kind,row.id);
        if(!old)await tx.put(row.kind,row.id,row.value);
        else must(JSON.stringify(old)===JSON.stringify(row.value));
      }
    });
    const data=await all();
    must(files.length===data.files.length&&media.size===files.length);
    for(const f of data.files)must(media.get(f.id)?.length===f.size&&await sha(media.get(f.id))===f.sha256);
    const a=data.projects[0],shots=data.shots.sort((x,y)=>x.sort-y.sort);
    const take=s=>data.takes.find(t=>t.shot_id===s.id);
    const original=n=>take(shots[n-1]).file;
    const hash=id=>sha(media.get(id));
    const dump={format:'musepot',version:1,tables:data,files:files.map(([id,base64])=>({id,base64}))};
    await artifact('B01',new TextEncoder().encode(JSON.stringify(dump)));
    results.B01={projects:data.projects.length,scenes:data.outline_nodes.length,assets:data.assets.length,
      files:data.files.length,versions:data.takes.length,seconds:shots.map(s=>s.duration),
      chosen:shots.filter(s=>s.chosen===take(s).id).map(s=>s.sort),hashes:await Promise.all(shots.map(s=>hash(take(s).file)))};
    current='B02';
    const b=await insert('projects',{title:a.title,cover:a.cover,story:input.marker});
    await request('DELETE',route('projects',b.id));
    const kept=await list('projects');
    const restored=await request('POST',route('projects',b.id)+'/restore',{});
    results.B02={distinct:b.id!==a.id,visibleDuring:kept.length,keptA:kept[0].id===a.id,
      cover:await hash(kept[0].cover),restored:await count('projects'),shared:restored.cover===kept[0].cover};
    current='B03';
    const save=(story,status)=>patch('projects',b.id,{story,__base:{story:b.story}},status);
    await save(input.newStory);
    results.B03={staleRejected:await save(input.staleStory,409),story:(await get('projects',b.id)).story,
      history:(await list('story_versions',{project_id:b.id})).length};
    current='B04';
    const foreign=await insert('outline_nodes',{project_id:b.id,title:'异项目'});
    const first=shots[0];
    results.B04={foreignRejected:await patch('shots',first.id,{outline_id:foreign.id},409),
      scenePreserved:(await get('shots',first.id)).outline_id===first.outline_id,
      shots:(await list('shots',{outline_id:first.outline_id})).length};
    current='B05';
    const {canvas_id,from_id:x,to_id:y}=data.canvas_edges[0];
    const moved=await patch('canvas_nodes',x,{x:input.textX});
    const invalid=[];
    for(const [from_id,to_id] of [[x,y],[x,x],[y,x]])
      invalid.push(await request('POST',route('canvas_edges'),{canvas_id,from_id,to_id,kind:'ref'},409));
    const type=id=>data.canvas_nodes.find(n=>n.id===id).type;
    results.B05={movedRight:moved.x>(await get('canvas_nodes',y)).x,rejected:invalid,
      edges:(await list('canvas_edges')).map(e=>[type(e.from_id),type(e.to_id)])};
    current='B06';
    const file=original(input.saveShot);
    const ref=title=>request('POST','/api/library/reference',{file,title});
    const asset=await ref('车票'),again=await ref('重复入库');
    results.B06={assets:await count('assets'),files:await count('files'),
      references:(await list('assets',{kind:'reference'})).filter(r=>r.files.includes(file)).length,
      sameAsset:asset.id===again.id,original:await hash(asset.files[0])};
    current='B07';
    const tables=await all();
    const lookup=(t,id)=>tables[t].find(x=>x.id===id);
    const graph=snapshotOf(lookup,(t,filter={})=>tables[t].filter(row=>
      Object.entries(filter).every(([k,v])=>row[k]===v)),a.id);
    const plan=archivePlan(graph,media);
    const zip=await archive(graph,plan,media);
    await artifact('B07',zip);
    results.B07={projectId:a.id,bytes:zip.length,sha256:await sha(zip)};
    current='B08';
    const node=await insert('canvas_nodes',{canvas_id,type:'image',title:'回调',data:{},x:0,y:500});
    const task={...scope,request_id:newId(),taskId:newId(),caller:'fixture',scope:'fixture',
      session:canvas_id,project:a.id,branch:'image',attempt:String(input.attempt),state:'running',revision};
    const receipt=original(input.receiptShot);
    await store.transaction(scope,tx=>tx.put('gen_tasks',task.taskId,task));
    const callbacks={transaction:(_,fn)=>store.transaction(scope,async tx=>{
      const stored=await tx.get('gen_tasks',task.taskId);
      return fn({task:stored,entryReady:tx.entryReady,delegationEnabled:true,currentProject:a.id,
        currentRevision:revision,active:true,validate:id=>media.has(id),async complete(id){
          const out=newId(),edge=newId();
          await tx.put('canvas_nodes',out,{...node,id:out,data:{file:id,sourceTaskId:stored.taskId}});
          await tx.put('canvas_edges',edge,{id:edge,canvas_id,from_id:node.id,to_id:out,kind:'ref',deleted_at:null});
          await tx.put('gen_tasks',stored.taskId,{...stored,state:'done',status:'succeeded'});
        }});
    })};
    const reply=event=>acceptCallback({verified:true,id:'fixture',permission:'callback'},{...task,...event},callbacks);
    const outputs=async()=>(await list('canvas_nodes')).filter(n=>n.data.sourceTaskId===task.taskId);
    try{await reply({attempt:String(input.attempt-1),result:receipt});throw Error('accepted');}catch(e){must(e.status===403);}
    const beforeSuccess=(await outputs()).length;
    await reply({result:receipt});await reply({result:receipt});await reply({error:'failed'});
    const out=await outputs();
    results.B08={beforeSuccess,results:out.length,edges:(await list('canvas_edges',{from_id:node.id})).length,
      status:(await get('gen_tasks',task.taskId)).status,original:await hash(out[0].data.file)};
    current='B09';
    const before=await count('takes'),id=newId(),queries=[];
    await store.transaction(scope,tx=>tx.put('takes',id,{id,status:'running',deleted_at:null}));
    async function resume(){
      await store.transaction(scope,async tx=>{
        const row=await tx.get('takes',id);
        const worker=recovery((t,key)=>t==='takes'&&key===id?row:null,
          (t,filter)=>t==='takes'&&filter.status===row.status?[row]:[],
          (t,key,patch)=>{must(t==='takes'&&key===id);Object.assign(row,patch);},
          {async productionStatus(key){
            queries.push(key);
            if(queries.length===1)throw Error('offline');
            return {status:'done',output:{file:receipt}};
          }},async(task,result)=>{
            must(task.id===id&&media.has(result.file));
            Object.assign(task,{status:'done',file:result.file});
          });
        worker.markInterrupted();
        await worker.checkInterrupted(id);
        await tx.put('takes',id,row);
      });
    }
    await resume();
    const afterDisconnect=(await get('takes',id)).status;
    await resume();await resume();
    const saved=await get('takes',id);
    results.B09={afterDisconnect,queries:queries.length,sameTask:queries.every(q=>q===id),
      versionsAdded:await count('takes')-before,status:saved.status,original:await hash(saved.file)};
    current='B10';
    const rejected=fn=>{try{fn();return false;}catch{return true;}};
    const timeline={
  B10({edit:{cuts,frames,targetFrames,fps,stillCuts,templates}}){
    const lengths=new Map(Object.entries(frames));
    const verify=(items,target=targetFrames)=>checkTimeline({seconds:target/fps,sources:[...lengths.keys()].map(node=>({node}))},{cuts:items},lengths);
    const still=items=>checkTimeline({template:'still',seconds:2,sources:stillCuts.map(({node})=>({node,media:'image'}))},{cuts:items},new Map());
    return {templateAccepted:templates.map(isEditTemplate),stillFrames:still(stillCuts),stillRejected:[rejected(()=>still(stillCuts.toReversed())),rejected(()=>still([{...stillCuts[0],overlap:1},{...stillCuts[1],end:31}]))],
      frames:verify(cuts),rejected:[rejected(()=>verify([{...cuts[0],end:25},cuts[1]])),
      rejected(()=>verify([cuts[1]],24)),rejected(()=>verify(cuts,targetFrames+1))]};
  },
  B11({seconds}){return {eligible:seconds.map(s=>!videoWarning(s??10,undefined,{video2:true}))};},
    };
    results.B10=timeline.B10(input);
    current='B11';
    results.B11=timeline.B11(input);
    current='B12';
    const ready=templateCatalog.parse(catalog).entries.filter(x=>x.status==='ready');
    const measure=()=>Promise.all(['script_elements','shots','canvas_nodes'].map(count));
    const prior=await measure();
    const preset=readBuiltin(ready.find(x=>x.id===input.creationId),documentary);
    const {script,shots:cut}=templatePreview(preset,'zh').beats[0];
    const delta=async()=>(await measure()).map((n,i)=>n-prior[i]);
    const previewOnly=(await delta()).every(n=>n===0);
    const line=await insert('script_elements',{...script[0],project_id:b.id,sort:1});
    const shot=await insert('shots',{...cut[0],project_id:b.id,sort:1});
    results.B12={ready:ready.length,revision:preset.revision,previewOnly,added:await delta(),
      matched:line.text===script[0].text&&shot.visual===cut[0].visual,seconds:shot.duration};
    current='B13';
    const writingAssets=writing(lookup,async path=>{
      const key=tables.files.find(f=>f.path===path).id;
      return {length:media.get(key).length,toString:()=>files.find(([id])=>id===key)[1]};
    });
    const selection={id:asset.id,version:asset.updated_at,image:file};
    const {images}=await writingAssets([selection],true);
    const denied=[];
    for(const [item,allowed] of [[{...selection,version:selection.version-1},true],[selection,false],[{...selection,image:original(1)},true]]){
      try{await writingAssets([item],allowed);denied.push(false);}catch(e){must(e.status===409);denied.push(true);}
    }
    results.B13={imageMatches:await sha(bytes(images[0].source.data))===await hash(file),rejected:denied};
    current='B14';
    await patch('projects',b.id,{direction:input.direction});
    const value=(await get('projects',b.id)).direction;
    const sc=resolveDirection(value,'','zh','script'),sh=resolveDirection(value,'','zh','shots');
    results.B14={isolated:JSON.stringify(a.direction)===JSON.stringify((await get('projects',a.id)).direction),
      stored:[value.genre,value.style],stages:[!!(sc.story&&sc.staging&&!sc.camera&&!sc.visual),
        !!(sh.visual&&sh.camera&&sh.sound&&!sh.story&&!sh.staging)],automatic:resolveDirection({},'','zh','shots',input.creationId).style};
    current='B15';
    const context={page:'shots',lang:'zh',buttons:[],projectId:b.id};
    const values=input.prompts.map(text=>directionSuggestion(text,value));
    const chosen=Location.parse({...context,useDirection:values[0]}).useDirection;
    const after=(await get('projects',b.id)).direction;
    results.B15={catalog:['genre','style'].map(k=>directionIndex(k).length),tag:directionIndex(input.directionTag).map(x=>x.id),
      suggestions:values.map(Boolean),once:[chosen.genre,chosen.style],nextEmpty:!Location.parse(context).useDirection,
      invalidRejected:!Location.safeParse({...context,useDirection:{style:'unknown'}}).success,
      unchanged:after.genre===input.direction.genre&&after.style===input.direction.style};
    current='B16';
    const ideas=await count('ideas');
    const idea=await insert('ideas',{text:input.ideaText,category:'故事'});
    const pinned=[];
    for(const pinnedValue of [true,false]){
      await patch('ideas',idea.id,{pinned:pinnedValue});
      pinned.push((await get('ideas',idea.id)).pinned);
    }
    results.B16={added:(await count('ideas'))-ideas,pinned,textMatches:(await get('ideas',idea.id)).text===input.ideaText};
    const beforeBatch=await load(scope);
    await request('POST',route('ideas','batch'),{ids:[idea.id,null],patch:{text:'discard'}},400);
    const afterBatch=await load(scope);
    must(beforeBatch.seq===afterBatch.seq&&beforeBatch.body===afterBatch.body);
    const foreignRead=await action({...caller,target:scope.target+'-other'},{op:'request',method:'GET',path:route('projects')});
    must(foreignRead.status===403);
    return {results,blocked:null,guards:{batch:400,foreignTarget:foreignRead.status,before:beforeBatch.seq,after:afterBatch.seq}};
  }catch(e){return {results,blocked:current,reason:[400,403,409,413,422,500].includes(e.status)?e.status:'case-error'};}
}
