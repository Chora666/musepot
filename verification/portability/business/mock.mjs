// Offline only. Run the shipped action handlers through a parameterized SQLite adapter.
import {DatabaseSync} from 'node:sqlite';
import {stripTypeScriptTypes} from 'node:module';
import {readFileSync as read,existsSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';


const host=new URL(existsSync(new URL('schema.sql',import.meta.url))?'./':'../../../host/',import.meta.url);
const {seed,execute}=await import(pathToFileURL(resolve(process.argv[2],'core.mjs')));
const code=stripTypeScriptTypes(read(new URL('server/src/actions.ts',host),'utf8')).replace(/^import .*;$/gm,'').replace(/^export /gm,'');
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
sql.join=(statements,sep)=>({text:statements.map(x=>x.text).join(sep.text),values:statements.flatMap(x=>x.values)});
const target={slug:'offline',build:'test'};
const actions=new Function('defineAction','z','sql','target','seed','execute',code+'\nreturn Actions;')(a=>a,z,sql,target,seed,execute);
export function fixture(dir){
const db=new DatabaseSync(dir+'/test.db');
db.exec(read(new URL('schema.sql',host),'utf8'));
let queries=0;
const viewer={source:'local',userId:'owner',authenticated:true,isOwner:true,ownerUserId:'owner',spaceSlug:target.slug};
function act(name,args={},v=viewer){
  const ctx={viewer:v,slug:target.slug,invocationId:crypto.randomUUID(),db:()=>({all:async({text,values})=>{
    queries++;
    const s=db.prepare(text);s.setReadBigInts(true);return s.all(...values);
  }})};
  return actions[name].handler(ctx,args);
}
return {db,act,get queries(){return queries;}};
}
