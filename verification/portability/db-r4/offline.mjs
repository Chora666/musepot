import {DatabaseSync} from 'node:sqlite';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';

export const source = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const js = path => stripTypeScriptTypes(source(path)).replace(/^import .*;$/gm, '').replace(/^export /gm, '');
export const target = {slug:'fixture-space',build:'fixture-build'};
const z = new Proxy(()=>{}, {get:()=>z, apply:()=>z});
function sql(parts,...values) {
  const args=[];
  let text=parts[0];
  values.forEach((value,i)=>{
    if (value && typeof value==='object' && Array.isArray(value.args)) {
      text+=value.text; args.push(...value.args);
    } else { text+='?';args.push(value); }
    text+=parts[i+1];
  });
  return {text,args};
}
const handlers = new Function('defineAction','z','sql','target',
  js('server/src/actions.ts')+'\nreturn Actions;')(a=>a,z,sql,target);
export const start = {phrase:'启动一次数据库验证'};
export const manual = {reason:'owner-closed',phrase:'关闭测试权限'};
export function fixture(t, realClock=false) {
  const db=new DatabaseSync(':memory:');
  t.after(()=>db.close());
  db.exec('CREATE TABLE mp_r3_db_probe_test(id INTEGER PRIMARY KEY,scope TEXT NOT NULL, seq INTEGER NOT NULL,expires INTEGER NOT NULL,revoked INTEGER, closed_call TEXT,reason TEXT,attempts INTEGER NOT NULL,body TEXT NOT NULL)');
  const viewer={source:'local',authenticated:true,userId:'fixture',ownerUserId:'fixture',isOwner:true,spaceSlug:target.slug};
  let now=1000000, reads=0;
  // SQLite executes all bound statements; replace only the database clock.
  if (!realClock) db.function('strftime',(format,_clock)=>format==='%s'?String(Math.floor(now/1000)):'00.'+String(now%1000).padStart(3,'0'));
  const all=async ({text,args})=>{
    reads++;
    const statement=db.prepare(text);
    statement.setReadBigInts(true);
    return statement.all(...args);
  };
  const ctx=()=>({slug:target.slug,viewer,invocationId:crypto.randomUUID(),db:()=>({all})});
  const api=Object.fromEntries(Object.entries(handlers).map(([name,h])=>[name,async args=>h.handler(ctx(),args)]));
  return {api,viewer,db,count:()=>reads,wait:ms=>{now+=ms;}};
}

