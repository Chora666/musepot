// Server-only transfer between two independently authorized spaces.
// Neither an installation ledger nor an access decision travels with the records.
import {TABLES,requireValue as check} from './records.mjs';
import {readBytes} from './uploads.mjs';

// Only for new destinations that have verified an independent attachment table.
export const transferPartsDDL=`CREATE TABLE mp_transfer_parts (
  scope TEXT NOT NULL, digest TEXT NOT NULL, base64 TEXT NOT NULL,
  PRIMARY KEY(scope,digest)
)`;

export async function inspectTransfer(body,splitMedia=false,readStored){
  check(typeof body==='string'&&new TextEncoder().encode(body).length<=(splitMedia===true&&!readStored?2048:512)*1024,413,'Snapshot too large');
  const records=JSON.parse(body);
  check(Array.isArray(records),422,'Invalid workspace');
  const rows=new Map(),files=[];
  let parts=0;
  for(const {kind,id,value} of records){
    check(typeof id==='string'&&id&&typeof kind==='string'&&!rows.has(kind+':'+id),422,'Invalid or duplicate record');
    if(Object.hasOwn(TABLES,kind)){
      check(value?.id===id&&/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,95}$/.test(id),422,'Invalid record');
      if(kind==='files')files.push(value);
      if(['gen_tasks','messages','takes'].includes(kind))
        check(!['running','pending','queued','in_progress','generating','processing'].includes(value.status),409,'Unfinished work');
    }else if(kind==='_parts'){
      check(id===value.id+':'+value.index,422,'Invalid file fragment');
      if(Object.hasOwn(value,'stored'))
        check(splitMedia===true&&readStored&&!Object.hasOwn(value,'base64')&&/^[a-f0-9]{64}$/.test(value.stored),422,'Invalid external fragment');
      parts++;
    }else if(kind==='_media'){
      check(!value.blobs,409,'Files held by the source space');
      check(splitMedia===true&&readStored&&id===value.id&&Array.isArray(value.parts)&&
        value.parts.every(d=>/^[a-f0-9]{64}$/.test(d)),422,'Invalid external fragment');
      parts+=value.parts.length;
    }else if(kind==='_meta'){
      check(['revision','counter'].includes(id)&&Number.isSafeInteger(value)&&value>=0,422,'Invalid revision');
    }else if(kind==='_trash'){
      check(Object.hasOwn(TABLES,value.table)&&id===value.table+':'+value.id,422,'Invalid trash entry');
    }else check(false,409,'Unfinished upload or nonportable metadata');
    rows.set(kind+':'+id,value);
  }
  const tx={async get(kind,id){
    const [file,index]=id.split(':'),stored=rows.get('_media:'+file)?.parts[index];
    const part=rows.get(kind+':'+id)??(stored&&{id:file,index:Number(index),stored});
    return part?.stored?{...part,base64:await readStored(part.stored)}:part;
  }};
  let bytes=0;
  for(const f of files){
    check(Number.isSafeInteger(f.size)&&f.size>0&&(f.size<=192*1024||(readStored&&splitMedia===true&&f.size<=64*1024*1024&&
      /^(image\/(jpeg|png|webp)|video\/(mp4|webm))$/.test(f.mime))),413,'File outside workspace limits');
    await readBytes(tx,f.id,f.size,f.sha256);
    bytes+=f.size;
    parts-=Math.ceil(f.size/(128*1024));
  }
  check(parts===0,422,'Orphan file fragment');
  return {records:records.length,files:files.length,bytes};
}
