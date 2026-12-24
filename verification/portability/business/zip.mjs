// Small, fixed test archive, STORE only. External verifier reopens the raw ZIP.
const utf8=s=>new TextEncoder().encode(s);
export async function sha(bytes){
  const digest=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,'0')).join('');
}
function crc32(data){
  let n=-1;
  for(const byte of data){
    n^=byte;
    for(let i=0;i<8;i++)n=(n>>>1)^((n&1)?0xedb88320:0);
  }
  return ~n>>>0;
}
function concat(parts){
  const all=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));
  let offset=0;
  for(const p of parts){all.set(p,offset);offset+=p.length;}
  return all;
}
function zip(entries){
  const word=n=>[n&255,(n>>>8)&255],dword=n=>[...word(n),...word(n>>>16)];
  const records=[],index=[];
  let offset=0;
  for(const [path,data] of entries){
    const name=utf8(path),len=dword(data.length);
    const fields=[20,0,0,8,0,0,0,0,33,0,...dword(crc32(data)),...len,...len,...word(name.length),0,0];
    const head=new Uint8Array([80,75,3,4,...fields,...name]);
    records.push(head,data);
    index.push(new Uint8Array([80,75,1,2,20,0,...fields,...Array(10).fill(0),...dword(offset),...name]));
    offset+=head.length+data.length;
  }
  const dir=concat(index),count=word(index.length);
  return concat([...records,dir,new Uint8Array([80,75,5,6,0,0,0,0,...count,...count,...dword(dir.length),...dword(offset),0,0])]);
}
export async function archive(graph,plan,media){
  const {manifest,readme}=plan;
  const entries=new Map();
  manifest.documentHashes={};
  for(const [path,text] of [['README.md',readme],...graph.docs]){
    const data=utf8(text);
    manifest.documentHashes[path]={size:data.length,sha256:await sha(data)};
    entries.set(path,data);
  }
  const json=utf8(JSON.stringify(manifest,null,2));
  entries.set('manifest.json',json);
  entries.set('manifest.sha256',utf8(await sha(json)));
  for(const f of manifest.files){
    const bytes=media.get(f.id);
    if(bytes.length!==f.size||await sha(bytes)!==f.sha256)throw Error('file');
    entries.set(f.path,bytes);
  }
  return zip(entries);
}
