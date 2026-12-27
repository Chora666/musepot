// SQLite and the actual handler bodies. Only Drizzle, SDK schemas and identity are simulated.
import {DatabaseSync} from 'node:sqlite';
import {stripTypeScriptTypes} from 'node:module';
import {existsSync,readFileSync as read} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';

const base=resolve(process.argv[2]??'.');
const product=process.argv[4]==='--product';
const host=product?base:resolve(base,'host');
const core=await import(pathToFileURL(resolve(host,'server/src/core.mjs')));
const official=existsSync(resolve(host,'server/src/installed.ts'));
const ts=name=>stripTypeScriptTypes(read(resolve(host,'server/src/'+name+'.ts'),'utf8')).replace(/^import .*;$/gm,'').replace(/^export /gm,'');
const integrated=existsSync(resolve(host,'server/src/suite.ts'));
const code=product?ts('adapter')+'\n'+ts('actions'):(official?ts('adapter')+'\n'+ts('installed').replace('const Actions','const installed')+'\n':'')+(integrated?ts('suite')+'\n':'')+ts('actions');
const z=new Proxy(()=>{}, {get:()=>z,apply:()=>z});
function sql(strings,...args){
  const values=[];
  let text=strings[0];
  args.forEach((v,i)=>{
    if(v?.values&&typeof v.text==='string'){text+=v.text;values.push(...v.values);}
    else {text+='?';values.push(v);}
    text+=strings[i+1];
  });
  return {text,values};
}
const target={slug:import.meta.url.endsWith('?second')?'other':'offline',build:JSON.parse(read(resolve(base,'binding.json'))).tag};
const suite=integrated?await import(pathToFileURL(resolve(host,'server/src/cases.mjs'))):{};
const {Actions:actions,install,run}=new Function(...Object.keys(suite),'defineAction','z','sql','target',...Object.keys(core),code+'\nreturn {Actions,run:typeof runInstallation==="function"?runInstallation:null,install:typeof installer==="function"?installer:null};')(...Object.values(suite),a=>a,z,sql,target,...Object.values(core));
export function fixture(file=':memory:',media){
  const db=new DatabaseSync(file);
  if(!db.prepare("SELECT name FROM sqlite_master WHERE name IN ('mp_workbench_lab','mp_installation')").get())db.exec(read(resolve(host,'schema.sql'),'utf8'));
  if(integrated&&!db.prepare("SELECT name FROM sqlite_master WHERE name='mp_bsuite'").get())db.exec(read(resolve(host,'suite.sql'),'utf8'));
  let queries=0,calls=0;
  const forbidden=()=>{calls++;throw Error('external dispatch');};
  const viewer={source:'local',userId:'owner',authenticated:true,isOwner:true,ownerUserId:'owner',spaceSlug:target.slug};
  function context(v){
    return {inference:{complete:forbidden},tool:{generate_media:forbidden},...media,viewer:v,slug:target.slug,invocationId:crypto.randomUUID(),db:()=>({all:async({text,values})=>{
      queries++;
      const s=db.prepare(text);s.setReadBigInts(true);return s.all(...values);
    }})};
  }
  function act(name,args={},v=viewer){
    return actions[name].handler(context(v),args);
  }
  return {db,act,run:(step,lock)=>run(context(viewer),step,lock),get calls(){return calls;},installer:()=>install(context(viewer)),get queries(){return queries;}};
}
