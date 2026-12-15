import { statSync, closeSync, openSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { FILES_DIR, get, tx, insert, newId, list, trackNewFile } from './db.ts';

import { EXT } from '../shared/labels.ts';

export const digest=(buf:Buffer)=>createHash('sha256').update(buf).digest('hex');

// A library entry references the exact viewed version. Never fetch, upload or copy its bytes.
export function saveReference(id:string,title:string){
  return tx(()=>{
    const file=typeof id==='string'?get('files',id):undefined;
    if(!file||file.deleted_at||!file.size||!(/^(image|video)\//.test(file.mime))||
      statSync(path.join(FILES_DIR,file.path),{throwIfNoEntry:false})?.size!==file.size)
      throw Object.assign(new Error('附件缺失'),{status:409});
    const existing=list('assets',{kind:'reference'}).find(a=>a.files.includes(id));
    return existing??insert('assets',{kind:'reference',title:(typeof title==='string'&&title.trim())||file.name,files:[id]});
  });
}

export function saveFile(buf: Buffer, name: string, mime: string) {
  const sha256=digest(buf);
  // Keep independent record IDs and filenames, share only identical immutable bytes.
  const prior=list('files',{sha256,mime}).find(f=>{
    try{return f.size===buf.length && readFileSync(path.join(FILES_DIR,f.path)).equals(buf);}
    catch{return false;}
  });
  const id = newId();
  const file = id + (EXT[mime] ?? path.extname(name) ?? '');
  const row={ id, name: name || file, mime: mime || 'application/octet-stream', size: buf.length, sha256, path: prior?.path??file };
  if(prior)return insert('files',row);
  const target=path.join(FILES_DIR,file);
  const fd=openSync(target,'wx');
  try {
    try {writeFileSync(fd,buf);} finally {closeSync(fd);}
    const saved=insert('files',row);
    trackNewFile(target);
    return saved;
  } catch(error) {
    rmSync(target,{force:true});
    throw error;
  }
}
