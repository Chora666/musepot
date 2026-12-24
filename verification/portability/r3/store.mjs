// Private diagnostic only. One disposable SQL row, no connection affinity or batch.
import {requireValue as check} from '../../../prototype/install/records.mjs';

export const ddl=`CREATE TABLE mp_r3(
 id INTEGER PRIMARY KEY CHECK(id=1), scope TEXT NOT NULL, seq INTEGER NOT NULL,
 expires INTEGER NOT NULL, revoked INTEGER, closed_call TEXT, reason TEXT,
 attempts INTEGER NOT NULL, body TEXT NOT NULL)`;
const now="(CAST(strftime('%s','now') AS INTEGER)*1000+CAST(substr(strftime('%f','now'),4,3) AS INTEGER))";
const valid=`id=1 AND scope=? AND revoked IS NULL AND expires>${now} AND attempts=0`;
const active=valid+' AND seq>=2';
const copy=x=>JSON.parse(JSON.stringify(x));
export const maxBytes=512*1024;

// query(sql, boundValues) returns rows. Every mutation is exactly one statement.
export function cell(query,digest,call){
  check(/^[0-9a-f]{64}$/.test(digest)&&typeof call==='string'&&call.length>0,403,'scope');
  const get=async (sql,args)=>{const rows=await query(sql,args);
    check(Array.isArray(rows)&&rows.length<=1,500,'driver');
    return rows[0]??null;
  };
  async function load(){
    const row=await get(`SELECT seq,body FROM mp_r3 WHERE ${active}`,[digest]);
    check(Number.isSafeInteger(row?.seq),403,'inactive');
    return {seq:row.seq,data:JSON.parse(row.body)};
  }
  async function commit({seq,data},terminal=false){
    const body=JSON.stringify(data);
    check(new TextEncoder().encode(body).length<=maxBytes,413,'snapshot-limit');
    const close=terminal?`,revoked=${now},closed_call=?,reason='finished'`:'';
    const changed=await get(`UPDATE mp_r3 SET seq=seq+1,body=?${close} WHERE ${active} AND seq=? RETURNING seq`,
      [body,...(terminal?[call]:[]),digest,seq]);
    check(changed?.seq===seq+1,409,'conflict');
  }
  return {
    async start(expires){
      check(Number.isSafeInteger(expires),403,'expires');
      const body=JSON.stringify({records:[],steps:[],pending:null});
      const row=await get(`INSERT INTO mp_r3(id,scope,seq,expires,attempts,body)
        SELECT 1,?,0,?,0,? WHERE ?>${now} AND ?<=${now}+86400000
        ON CONFLICT(id) DO NOTHING RETURNING seq`,[digest,expires,body,expires,expires]);
      check(row?.seq===0,409,'start-denied');
      // Test a stale update on the empty record. No business or Blob step at seq 0/1.
      const advance=seq=>get(`UPDATE mp_r3 SET seq=seq+1 WHERE ${valid} AND seq=? RETURNING seq`,[digest,seq]);
      check((await advance(0))?.seq===1 && await advance(0)===null,409,'cas-denied');
      const read=await get(`SELECT seq,body FROM mp_r3 WHERE ${valid}`,[digest]);
      check(read?.seq===1 && read.body===body && (await advance(1))?.seq===2,409,'cas-denied');
    },
    load,commit,
    async read(){
      return get(`SELECT seq,expires,revoked,closed_call,reason,attempts,body,
        (expires<=${now}) AS expired FROM mp_r3 WHERE id=1 AND scope=?`,[digest]);
    },
    async close(reason,seq=null){
      const row=await get(`UPDATE mp_r3 SET revoked=${now},closed_call=?,reason=?,seq=seq+1
        WHERE id=1 AND scope=? AND revoked IS NULL AND (? IS NULL OR (seq=? AND expires>${now}))
        RETURNING seq`,[call,reason,digest,seq,seq]);
      return !!row;
    },
    async attempts(){
      return (await get('SELECT attempts FROM mp_r3 WHERE id=1 AND scope=?',[digest]))?.attempts??null;
    },
    async deny(){
      // Commit outside the draft. A failed operation cannot roll back the count.
      const row=await get(`UPDATE mp_r3 SET attempts=attempts+1,seq=seq+1,
        revoked=${now},closed_call=?,reason='dispatch' WHERE id=1 AND scope=? AND revoked IS NULL
        AND expires>${now} RETURNING attempts`,[call,digest]);
      check(row?.attempts>0,403,'inactive');
    }
  };
}

// A transaction is a private draft and one conditional publication, never a replay.
// No persistent business gate: it exists only inside this claimed probe invocation.
export function snapshotStore(db,scope,phase,token){
  return {async transaction(request,fn){
    check(['user','target','build','version'].every(k=>request?.[k]===scope[k]),403,'scope');
    const draft=await db.load();
    const {pending,records}=draft.data;
    check(pending?.phase===phase && pending.token===token && ['closed','seed','resume','verify','seal'].includes(phase),403,'claim');
    const entryReady=['seed','resume','verify'].includes(phase);
    let dirty=false;
    const find=(kind,id)=>records.findIndex(r=>r.kind===kind&&r.id===id);
    const value=(kind,id)=>records[find(kind,id)]?.value??null;
    const result=await fn({
      entryReady,
      async get(kind,id){return copy(value(kind,id));},
      async list(kind,where={}){
        return records.filter(r=>r.kind===kind&&Object.entries(where).every(([k,v])=>
          (r.value[k]??null)===v)).map(r=>copy(r.value));
      },
      async put(kind,id,item){
        check(entryReady,403,'closed');
        const i=find(kind,id);
        records[i<0?records.length:i]={kind,id,value:copy(item)};
        dirty=true;
      },
      async remove(kind,id){
        check(entryReady,403,'closed');
        const i=find(kind,id);
        if(i>=0){records.splice(i,1);dirty=true;}
      }
    });
    if(dirty)await db.commit(draft);
    else check((await db.load()).seq===draft.seq,409,'conflict');
    return result;
  }};
}
