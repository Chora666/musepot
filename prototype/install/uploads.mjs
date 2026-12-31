import {newId,requireValue as check} from './records.mjs';

const chunkSize=128*1024;
const uploadLifetime=24*60*60*1000;
const shaPattern=/^[0-9a-f]{64}$/;
export const categories=['故事概念','脑洞','画面','台词','角色','场景','道具','反转','笑点','声音','音乐','视觉','情绪','梦境','观察','其他'];
async function hash(bytes){
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
}

function decode(base64,limit=chunkSize){
  check(typeof base64==='string' && base64.length<=4*Math.ceil(limit/3),422,'Invalid chunk');
  try{return Uint8Array.from(atob(base64),c=>c.charCodeAt(0));}
  catch{check(false,422,'Invalid base64');}
}

async function markdown(db,bytes){
  let text;
  try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes);}
  catch{check(false,422,'Invalid UTF-8');}
  const known=new Set([...categories,...(await db.list('idea_categories')).map(c=>c.name)]);
  let category='其他',extra='',lines=[],ideas=0;
  async function flush(){
    const raw=lines.join('\n');
    lines=[];
    const tags=new Set(extra?[extra]:[]);
    const content=raw.replace(/(?:^|\s)#([^\s#]+)/g,(_,tag)=>{tags.add(tag);return '';}).trim();
    if(content){
      await db.insert('ideas',{text:content,category,tags:[...tags]});
      ideas++;
    }
  }
  for(const line of text.split(/\r?\n/)){
    const header=line.match(/^#{1,6}\s+(.+)/);
    const item=line.match(/^\s*(?:[-*+]|\d+[.)])\s+(?:\[[ xX]\]\s+)?(.*)$/);
    if(header||item||!line.trim())await flush();
    if(header){
      extra=header[1].trim();
      if(known.has(extra)){category=extra;extra='';}
    }else if(item){lines.push(item[1]);await flush();}
    else if(line.trim())lines.push(line.trim());
  }
  await flush();
  return {ideas};
}

export async function readBytes(tx,id,size,sha){
  const bytes=new Uint8Array(size);
  for(let i=0;i*chunkSize<size;i++){
    const part=await tx.get('_parts',id+':'+i);
    check(part,409,'Missing chunks');
    const data=decode(part.base64);
    check(part.id===id&&part.index===i&&data.length===Math.min(chunkSize,size-i*chunkSize)&&
      (part.sha===undefined||await hash(data)===part.sha),422,'Corrupt chunk');
    bytes.set(data,i*chunkSize);
  }
  check(await hash(bytes)===sha,422,'File digest mismatch');
  return bytes;
}

// Drop only idle, uncommitted uploads. Older sessions start their day here.
export async function expireUploads(tx){
  let dropped=false;
  for(const session of await tx.list('_uploads')){
    if(!session.at)await tx.put('_uploads',session.id,{...session,at:Date.now()});
    else if(Date.now()-session.at>uploadLifetime){
      for(const index of session.received)await tx.remove('_parts',session.id+':'+index);
      await tx.remove('_uploads',session.id);
      dropped=true;
    }
  }
  return dropped;
}

// vault keeps bytes outside the records. A session then lists each saved piece,
// and the committed file has a single _media record instead of one per chunk.
export async function upload(db,q,maxBytes,vault){
  const {op,id,index,sha,base64,path,size,mime}=q;
  const {tx}=db;
  if(op==='begin'){
    check(typeof path==='string' && (/^\/api\/files(?:\?[^#]*)?$/.test(path)||path==='/api/import/markdown'),501,'Unsupported upload route');
    check(Number.isSafeInteger(size)&&size>=0&&size<=maxBytes,413,'Upload size limit');
    check(size>0||path==='/api/import/markdown',400,'Empty file');
    check(typeof sha==='string'&&shaPattern.test(sha)&&typeof mime==='string'&&mime.length>0&&mime.length<=255,400,'Invalid metadata');
    const dropped=await expireUploads(tx);
    const held=path.startsWith('/api/files')?vault?.plan(mime):undefined;
    let session=(await tx.list('_uploads',{path,size,mime,sha})).find(s=>!!s.held===!!held);
    if(!session){
      session={id:newId(),path,size,sha,mime,received:[],at:Date.now(),...(held&&{held})};
      await tx.put('_uploads',session.id,session);
    }
    return {id:session.id,received:session.received,...(session.held?.piece&&{piece:session.held.piece}),...(dropped&&{dropped})};
  }
  check(typeof id==='string'&&/^[a-f0-9]{16}$/.test(id),400,'Invalid file id');
  const key=id+':'+index;
  if(op==='get'){
    const file=await db.live('files',id);
    check(Number.isSafeInteger(index)&&index>=0&&index*chunkSize<file.size,404,'Chunk unavailable');
    const part=await tx.get('_parts',key);
    check(part,404,'Chunk unavailable');
    return part;
  }
  const session=await tx.get('_uploads',id);
  check(session,404,'Upload unavailable');
  check(session.size<=maxBytes,413,'Upload size limit');
  const {held}=session,step=held?.piece??chunkSize;
  const count=Math.ceil(session.size/step);
  if(op==='put'){
    check(Number.isSafeInteger(index)&&index>=0&&index<count,400,'Invalid chunk index');
    const bytes=decode(base64,step);
    check(bytes.length===Math.min(step,session.size-index*step)&&await hash(bytes)===sha,422,'Invalid chunk');
    const old=held?held.shas[index]&&{sha:held.shas[index]}:await tx.get('_parts',key);
    if(old)check(old.sha===sha,409,'Chunk conflict');
    else{
      if(held){
        check(vault,409,'Upload unavailable');
        held.shas[index]=sha;
        held.refs[index]=await vault.save(session,index,bytes,base64);
      }else await tx.put('_parts',key,{id,index,sha,base64});
      session.received.push(index);
      session.at=Date.now();
      await tx.put('_uploads',id,session);
    }
    const ack={id,index,sha};
    if(q.next!==undefined){
      check(q.next?.index===index+1,400,'Invalid chunk pair');
      ack.next=await upload(db,{op,id,index:index+1,sha:q.next.sha,base64:q.next.base64},maxBytes,vault);
    }
    return ack;
  }
  check(op==='commit'&&q.method==='POST'&&path===session.path&&size===session.size&&sha===session.sha&&mime===session.mime,409,'Upload mismatch');
  check(session.received.length===count,409,'Missing chunks');
  if(held)await tx.put('_media',id,{id,...(held.piece?
    {piece:held.piece,blobs:held.refs.map((key,i)=>({key,sha:held.shas[i]}))}:{parts:held.refs})});
  // The space service can write its file store but not read it back. Every piece
  // was checked on arrival, and each reader checks the whole file again.
  const bytes=held?.piece?null:await readBytes(tx,id,size,sha);
  await tx.remove('_uploads',id);
  if(path==='/api/import/markdown'){
    const result=await markdown(db,bytes);
    for(let i=0;i<count;i++)await tx.remove('_parts',id+':'+i);
    return result;
  }
  const name=new URLSearchParams(path.split('?')[1]).get('name')||'file';
  return db.insert('files',{name,mime,size,sha256:sha},id);
}
