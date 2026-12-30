import {DatabaseSync} from 'node:sqlite';
import {createHash} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
import {stage,sources} from '../tools/space-source.mjs';

export const scope={user:'owner',target:'isolated',build:'test',version:sources().revision};
export const caller={...scope,verified:true,permission:'business'};
export const encode=bytes=>Buffer.from(bytes).toString('base64');
export const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
export const get=path=>({op:'request',method:'GET',path});
export const post=(path,body,expected)=>({op:'request',method:'POST',path,body,expected});

export async function setup(t,createTransport){
  const dir=mkdtempSync(join(tmpdir(),'business-'));
  stage(dir);
  const load=name=>import(pathToFileURL(join(dir,name)).href);
  const {businessAction}=await load('business.mjs');
  const {recordsDDL,sqliteStore}=await load('records.mjs');
  const path=join(dir,'private.sqlite');
  let db=new DatabaseSync(path);
  t.after(()=>{db.close();rmSync(dir,{recursive:true,force:true});});
  db.exec(recordsDDL);
  const store=sqliteStore((sql,params)=>db.prepare(sql).all(...params),
    identity=>({...identity,entryReady:store.ready,build:store.build}));
  store.ready=true;
  store.build=scope.build;
  const act=businessAction(scope,store);
  const run=q=>act(caller,q);
  const transport=()=>createTransport(async ({payload})=>({result:JSON.stringify(await run(JSON.parse(payload)))}),encode);
  return {act,run,store,transport,other:identity=>businessAction(identity,store),
    chatting:chat=>{const act=businessAction(scope,store,{chat});return q=>act(caller,q);},
    reopen(){db.close();db=new DatabaseSync(path);},
    sql:sql=>db.exec(sql),count:()=>db.prepare('SELECT count(*) n FROM musepot_records').get().n};
}
