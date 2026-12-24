import type { IncomingMessage } from 'node:http';
import { randomUUID } from 'node:crypto';
import { createWriteStream, linkSync, mkdtempSync, openAsBlob, rmSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { Transform, Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { BlobReader, ZipReader, type FileEntry } from '@zip.js/zip.js';
import { z } from 'zod';
import { EXT } from '../shared/labels.ts';
import { TABLES } from '../install/records.mjs';
import { type TableName } from '../shared/model.ts';
import { FILES_DIR, insert, list, newId, trackNewFile, tx } from './db.ts';
import { digest } from './files.ts';
import { fileDigest } from './archive.ts';

const id = z.string().regex(/^[A-Za-z0-9_-]{1,128}$/);
const checksum = z.object({ size:z.int().nonnegative(), sha256:z.string().regex(/^[a-f0-9]{64}$/) });
const manifest = z.object({
  format:z.literal('musepot-project'), version:z.literal(2), projectId:id, title:z.string().min(1),
  exportedAt:z.iso.datetime(), documents:z.array(z.string()), documentHashes:z.record(z.string(),checksum),
  boards:z.array(z.object({id,title:z.string(),path:z.string(),nodes:z.int(),edges:z.int()})),
  files:z.array(checksum.extend({id,name:z.string(),mime:z.string(),path:z.string()})),
  missing:z.array(z.unknown()), pending:z.array(z.string()), unresolved:z.array(z.object({id,status:z.string()})),
});
type Index = z.infer<typeof manifest>;
type Row = Record<string,any>;
const issue = (path:string, expected:string, actual:unknown) => {
  const value = actual == null ? '—' : String(actual).replace(/[\x00-\x1f\u202a-\u202e\u2066-\u2069]/g,' ').slice(0,160);
  return Object.assign(new Error(path), { issue:{path:path.slice(0,240),expected,actual:value} });
};
const check = (path:string, expected:unknown, actual:unknown) => {
  if (actual !== expected) throw issue(path,String(expected),actual);
};
const serial = (i:number) => String(i+1).padStart(3,'0');
const maxBytes = 2 ** 31;
const maxText = 32 * 1024 ** 2;
const remove = (dir:string) => rmSync(dir,{recursive:true,force:true});

async function unpack(dir:string, archive:string) {
  const zip = new ZipReader(new BlobReader(await openAsBlob(archive)),{checkSignature:true,useWebWorkers:false});
  const entries = new Map<string,FileEntry>();
  let total=0, textBytes=0;
  function take(path:string) {
    const entry=entries.get(path);
    if (!entry) throw issue(path,'ZIP entry','missing');
    entries.delete(path);
    return entry;
  }
  async function read(path:string, limit=maxText) {
    const entry=take(path);
    textBytes+=entry.uncompressedSize;
    if (textBytes>maxText || entry.uncompressedSize>limit) throw issue(path,'≤ '+Math.min(maxText,limit)+' bytes',textBytes);
    const chunks:Buffer[]=[];
    let size=0;
    try {
      await entry.getData(new WritableStream<Uint8Array>({write(chunk){
        size+=chunk.length;
        if(size>entry.uncompressedSize) throw Error();
        chunks.push(Buffer.from(chunk));
      }}));
    } catch { throw issue(path,'CRC / size','invalid'); }
    check(path+'.size',entry.uncompressedSize,size);
    return Buffer.concat(chunks);
  }
  function parse(path:string, bytes:Buffer) {
    try { return JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes)); }
    catch { throw issue(path,'UTF-8 JSON','invalid'); }
  }
  try {
    for await(const e of zip.getEntriesGenerator()){
      if(e.directory || e.encrypted || entries.has(e.filename) || !/^[\w.-]+(?:\/[\w.-]+)*$/.test(e.filename) || e.filename.includes('..'))
        throw issue('ZIP','unique relative files',e.filename);
      total+=e.uncompressedSize;
      if(entries.size>=10000 || total>maxBytes) throw issue('ZIP','≤ 10000 entries / 2 GiB',entries.size+1+' / '+total);
      entries.set(e.filename,e);
    }
    const raw=await read('manifest.json',4*1024**2);
    const index=parse('manifest.json',raw);
    check('manifest.json.format','musepot-project',index?.format);
    check('manifest.json.version',2,index?.version);
    check('manifest.sha256',digest(raw),(await read('manifest.sha256',128)).toString().trim());
    const result=manifest.safeParse(index);
    if(!result.success){
      const error=result.error.issues[0];
      throw issue('manifest.json.'+error.path.join('.'),error.message,error.code);
    }
    const m=result.data;
    if(m.missing.length) throw issue('manifest.json.missing','[]',JSON.stringify(m.missing));
    const paths=['01-project/brief.md','01-project/project.json','02-background/bible.json','02-background/ideas.json',
      '02-background/assets.json','03-writing/script.json','04-storyboard/shots.json','06-production/takes.json','06-production/tasks.json'];
    m.boards.forEach((b,i)=>{
      check('boards.'+i+'.path','05-canvas/'+serial(i)+'/',b.path);
      for(const name of ['canvas.json','nodes.json','edges.json','notes.md']) paths.push(b.path+name);
    });
    check('manifest.json.documents',paths.length,m.documents.length);
    for(const path of paths) if(!m.documents.includes(path)) throw issue('manifest.json.documents',path,'missing');
    paths.push('README.md');
    check('manifest.json.documentHashes',paths.length,Object.keys(m.documentHashes).length);
    const docs:Row={};
    for(const path of paths){
      const bytes=await read(path), hash=m.documentHashes[path];
      check(path+'.size',hash?.size,bytes.length);
      check(path+'.sha256',hash?.sha256,digest(bytes));
      if(path.endsWith('.json')) docs[path]=parse(path,bytes);
    }
    const media=new Map<string,{path:string;local:string;size:number}>();
    for(const f of m.files){
      if(!Object.hasOwn(EXT,f.mime)||f.mime==='image/svg+xml'||!f.size)throw issue(f.path,'image / video / audio',f.mime+' · '+f.size);
      let stored=media.get(f.sha256);
      if(!stored){
        check(f.path,'07-media/'+f.mime.split('/')[0]+'/'+serial(media.size)+EXT[f.mime],f.path);
        const entry=take(f.path);
        check(f.path+'.compressionMethod',0,entry.compressionMethod);
        check(f.path+'.size',f.size,entry.uncompressedSize);
        const local=newId()+EXT[f.mime], dest=join(dir,local);
        try { await entry.getData(Writable.toWeb(createWriteStream(dest,{flags:'wx'})) as WritableStream); }
        catch { throw issue(f.path,'CRC / size','invalid'); }
        check(f.path+'.size',f.size,statSync(dest).size);
        check(f.path+'.sha256',f.sha256,await fileDigest(dest));
        stored={path:f.path,local,size:f.size};
        media.set(f.sha256,stored);
      }
      check(f.path,stored.path,f.path);
      check(f.path+'.size',stored.size,f.size);
      f.path=stored.local;
    }
    if(entries.size) throw issue('ZIP','manifest entries only',entries.keys().next().value);
    return prepare(m,docs);
  } finally { await zip.close(); }
}

// Resolve references exclusively within this package, never against the live database.
function prepare(m:Index,docs:Row) {
  const tables=new Map<TableName,Row[]>(), ids=new Map<string,{table:TableName;fresh:string;row:Row}>();
  const locations=new Map<Row,string>();
  function add(table:TableName,path:string,rows:unknown=docs[path]){
    if(!Array.isArray(rows)) throw issue(path+' · '+table,'array',typeof rows);
    const all=tables.get(table)??[];
    for(const [i,row] of rows.entries()){
      const at=path+' · '+table+'['+i+']';
      if(!id.safeParse(row?.id).success||ids.has(row.id)) throw issue(at+'.id','unique ID',row?.id);
      for(const [key,value] of Object.entries(row)){
        if(['created_at','updated_at'].includes(key)&&Number.isSafeInteger(value)||key==='id'||key==='deleted_at'&&value===null)continue;
        const cols:Record<string,string>=TABLES[table], kind=cols[key];
        if(!Object.hasOwn(cols,key))throw issue(at,'schema',key);
        if(value==null)continue;
        if(kind==='json'){
          const array=['images','idea_ids','tags','sound_asset_ids','result_node_ids','files'].includes(key);
          if(typeof value!=='object'||Array.isArray(value)!==array)throw issue(at+'.'+key,array?'array':'object',typeof value);
        } else if(typeof value!==(kind==='text'?'string':kind==='bool'?'boolean':'number'))throw issue(at+'.'+key,kind,typeof value);
      }
      ids.set(row.id,{table,fresh:newId(),row});
      locations.set(row,at);
      all.push(row);
    }
    tables.set(table,all);
  }
  const main='01-project/project.json', ideas='02-background/ideas.json', script='03-writing/script.json';
  const {project,series}=docs[main]??{};
  check(main+'.project.id',m.projectId,project?.id);
  check(main+'.project.title',m.title,project.title);
  const seriesId=series?.id??null;
  check(main+'.project.series_id',seriesId,project.series_id??null);
  add('files','manifest.json',m.files);
  if(series)add('series',main,[series]);
  add('projects',main,[project]);
  add('bible_entries','02-background/bible.json');
  add('assets','02-background/assets.json');
  add('ideas',ideas,docs[ideas]?.ideas);
  add('project_ideas',ideas,docs[ideas]?.links);
  add('idea_links',ideas,docs[ideas]?.relations);
  add('outline_nodes',script,docs[script]?.outline);
  add('script_elements',script,docs[script]?.script);
  add('story_versions',script,docs[script]?.versions);
  add('shots','04-storyboard/shots.json');
  const pending=tables.get('shots')!.flatMap((shot,i)=>shot.chosen?[]:[serial(i)]);
  check('manifest.json.pending',JSON.stringify(pending),JSON.stringify(m.pending));
  const pairs=new Set<string>();
  for(const b of m.boards){
    const board=docs[b.path+'canvas.json'];
    check(b.path+'canvas.json.id',b.id,board?.id);
    check(b.path+'canvas.json.title',b.title,board.title);
    add('canvases',b.path+'canvas.json',[board]);
    for(const key of ['nodes','edges'] as const){
      const path=b.path+key+'.json', rows=docs[path];
      add(key==='edges'?'canvas_edges':'canvas_nodes',path,rows);
      check(path+'.length',b[key],rows.length);
      for(const r of rows){
        check(path+'.canvas_id',b.id,r.canvas_id);
        if(key==='nodes'){
          if(!r.data||!['text','image','video','edit','generate','whitebox'].includes(r.type))throw issue(path,'node type / data',r.type);
        }else{
          for(const k of ['from_id','to_id'])check(path+'.'+k,b.id,ids.get(r[k])?.row.canvas_id);
          const pair=r.from_id+'>'+r.to_id;
          if(r.from_id===r.to_id||pairs.has(pair)||!['ref','first','last'].includes(r.kind))throw issue(path,'unique edge',pair);
          pairs.add(pair);
        }
      }
    }
  }
  add('takes','06-production/takes.json');
  add('gen_tasks','06-production/tasks.json');
  const unfinished=tables.get('takes')!.filter(t=>t.status!=='done').map(t=>({id:t.id,status:t.status}));
  check('manifest.json.unresolved',JSON.stringify(unfinished),JSON.stringify(m.unresolved));
  for(const r of tables.get('shots')!)if(r.chosen)check('04-storyboard/shots.json.chosen',r.id,ids.get(r.chosen)?.row.shot_id);
  for(const r of tables.get('gen_tasks')!)r.canvas_id=ids.get(r.node_id)?.row.canvas_id;
  function sameBoard(at:string,canvas:string,nodes:string[]){
    for(const node of nodes)check(at,canvas,ids.get(node)?.row.canvas_id);
  }
  for(const r of tables.get('shots')!)if(r.canvas_group){
    const group=r.canvas_group;
    if(!group.canvas_id||!Array.isArray(group.node_ids))throw issue('shots.canvas_group','canvas_id / node_ids',null);
    sameBoard('shots.canvas_group',group.canvas_id,group.node_ids.concat(group.output||[]));
  }
  for(const r of tables.get('takes')!)if(r.canvas_id)
    sameBoard('takes.canvas_id',r.canvas_id,[r.node_id,r.output_id].filter(Boolean));
  const refs:Record<string,TableName>={
    cover:'files',images:'files',files:'files',audio:'files',file:'files',poster:'files',series_id:'series',
    project_id:'projects',scope_project_id:'projects',source_idea_id:'ideas',idea_ids:'ideas',idea_id:'ideas',a_id:'ideas',b_id:'ideas',
    outline_id:'outline_nodes',sound_asset_ids:'assets',canvas_id:'canvases',canvas:'canvases',chosen:'takes',fixed:'takes',take:'takes',
    shot_id:'shots',shot:'shots',suggestedShot:'shots',excluded:'shots',remixOf:'takes',node_id:'canvas_nodes',node_ids:'canvas_nodes',
    output_id:'canvas_nodes',from_id:'canvas_nodes',to_id:'canvas_nodes',node:'canvas_nodes',result_node_ids:'canvas_nodes',
    output:'canvas_nodes',sourceId:'canvas_nodes',selected:'canvas_nodes',taskId:'gen_tasks',sourceTaskId:'gen_tasks',
  };
  const editIds=new Map<string,string>(), used=new Set<string>();
  let at='';
  function ref(table:TableName,value:string,key:string){
    const found=ids.get(value);
    if(found?.table!==table)throw issue(at+'.'+key,table+' ID',value);
    if(table==='files')used.add(value);
    return found.fresh;
  }
  function rewrite(obj:Row,parent='',depth=0){
    if(depth>32)throw issue(at,'depth ≤ 32',depth);
    for(const [key,v] of Object.entries(obj)){
      if(['__proto__','constructor','prototype','url','callback_url','token','authorization','apiKey','checkpoint','review_token','chat_id','back'].includes(key)){
        delete obj[key];continue;
      }
      if(v==null||v==='')continue;
      if(key==='origin_key'){
        const bits=String(v).split(':');
        const sources:Record<string,TableName>={shot:'shots',idea:'ideas',outline:'outline_nodes',project:'projects'};
        const type=sources[bits[0]];
        if(!Object.hasOwn(sources,bits[0]))throw issue(at+'.origin_key','source',bits[0]);
        bits[1]=ref(type,bits[1],key);
        if(bits[2]==='img')bits[3]=ref('files',bits[3],key);
        obj[key]=bits.join(':');continue;
      }
      if(parent==='resume'&&['row','scene'].includes(key)){
        obj[key]=ids.get(v)?.fresh;continue;
      }
      if((parent==='edit'||parent==='editHistory')&&(key==='id'||key==='previous')){
        if(!editIds.has(v))editIds.set(v,randomUUID());
        obj[key]=editIds.get(v);continue;
      }
      if((key==='status'||key==='state')&&['running','queued'].includes(v)){obj[key]='failed';continue;}
      const type=key==='id'&&parent==='links'?'shots':key==='owner_id'?(obj.owner_type==='series'?'series':'projects'):
        key==='target'&&(parent==='edit'||parent==='editHistory')?'canvas_nodes':Object.hasOwn(refs,key)?refs[key]:null;
      if(type){
        const many=['images','files','idea_ids','sound_asset_ids','excluded','node_ids','result_node_ids','selected'].includes(key);
        if(many!==Array.isArray(v))throw issue(at+'.'+key,many?'ID[]':'ID',typeof v);
        obj[key]=many?v.map((x:string)=>ref(type,x,key)):ref(type,v,key);
      }
      else if(Array.isArray(v)){for(const child of v)if(child&&typeof child==='object')rewrite(child,key,depth+1);}
      else if(typeof v==='object')rewrite(v,key,depth+1);
    }
  }
  for(const [table,rows] of tables)for(const row of rows){
    at=locations.get(row)!;
    if('project_id' in TABLES[table])check(at+'.project_id',m.projectId,row.project_id);
    if(table==='bible_entries'){
      if(row.owner_type!=='project'&&!(row.owner_type==='series'&&series))throw issue(at+'.owner_type','project / series',row.owner_type);
      check(at+'.owner_id',row.owner_type==='series'?seriesId:m.projectId,row.owner_id);
    }
    if(table==='ideas'){
      if(row.scope_project_id)check(at+'.scope_project_id',m.projectId,row.scope_project_id);
      row.scope_project_id=m.projectId;
    }
    if(table==='projects'&&row.resume)row.resume.time=Date.now();
    if(table==='takes'&&(!row.spec||!Array.isArray(row.spec.refs)||typeof row.spec.prompt!=='string'))throw issue(at+'.spec','prompt / refs',null);
    if(table==='takes'&&row.status==='done'&&!row.file)throw issue(at+'.file','file ID',row.file);
    if(table==='takes'&&!row.shot_id&&!row.node_id&&!row.output_id)throw issue(at,'shot_id / node_id / output_id',null);
    if(table==='idea_links'&&(!row.a_id||!row.b_id)||table==='project_ideas'&&!row.idea_id)throw issue(at,'idea ID',null);
    if(table==='gen_tasks'&&!row.canvas_id)throw issue(at,'node_id',row.node_id);
    row.id=ids.get(row.id)!.fresh;
    rewrite(row);
  }
  check('manifest.json.files',used.size,m.files.length);
  return {tables,project,shots:tables.get('shots')!.length,boards:m.boards.length,files:m.files.length};
}

const staged=new Map<string,{dir:string;data:ReturnType<typeof prepare>;timer:NodeJS.Timeout}>();
export async function inspectProject(req:IncomingMessage){
  const dir=mkdtempSync(join(FILES_DIR,'.project-')), archive=join(dir,'project.zip');
  let bytes=0;
  try {
    if(Number(req.headers['content-length'])>maxBytes)throw issue('ZIP','≤ 2 GiB',req.headers['content-length']);
    await pipeline(req,new Transform({transform(chunk,_,next){
      bytes+=chunk.length;
      next(bytes>maxBytes?issue('ZIP','≤ 2 GiB',bytes):null,chunk);
    }}),createWriteStream(archive));
    const data=await unpack(dir,archive);
    rmSync(archive);
    const token=randomUUID();
    const timer=setTimeout(()=>finishProject(token,false),600000).unref();
    staged.set(token,{dir,data,timer});
    return {ok:true,token,title:data.project.title,shots:data.shots,boards:data.boards,files:data.files};
  }catch(e){
    remove(dir);
    if(['ENOSPC','EACCES','EIO'].includes((e as NodeJS.ErrnoException).code??''))throw e;
    return {ok:false,issue:(e as any).issue??issue('ZIP','MusePot ZIP v2','unreadable').issue};
  }
}
export function finishProject(token:string,confirm:boolean){
  const job=staged.get(token);
  if(!job){
    if(!confirm)return;
    throw Object.assign(Error('请重新选择交接包'),{status:409});
  }
  staged.delete(token);
  clearTimeout(job.timer);
  const {tables,project}=job.data;
  try {
    if(confirm)return tx(()=>{
      const names=new Set(list('projects',{},true).map(p=>p.title));
      const title=project.title;
      for(let n=2;names.has(project.title);n++)project.title=title+' ('+n+')';
      project.last_opened_at=Date.now();
      const moved=new Set<string>();
      for(const [table,rows] of tables)for(const row of rows){
        if(table==='files'&&!moved.has(row.path)){
          const dst=join(FILES_DIR,row.path);
          linkSync(join(job.dir,row.path),dst);
          trackNewFile(dst);
          moved.add(row.path);
        }
        insert(table,row,'backup');
      }
      return {id:project.id};
    });
  } finally { remove(job.dir); }
}
