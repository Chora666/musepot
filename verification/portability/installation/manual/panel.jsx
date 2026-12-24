import {useEffect,useState} from 'react';
import {ManualTake} from '../../../../prototype/src/ManualTake';
import {api as call,uploadFile} from '../../../../prototype/src/api';
import {bindSpace,request} from '../../../../prototype/src/transport';
import {bytesToBase64} from '../../../../prototype/install/hatch/port.mjs';
import {createTransport} from '../../../../prototype/space/bridge';
import '../../../../prototype/src/styles.css';
import '../../../../prototype/src/studio.css';
import '../../../../prototype/src/musepot.css';
import '../../../../prototype/space/space.css';

const hex=async b=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',b)),v=>v.toString(16).padStart(2,'0')).join('');
const sample=async(color)=>{
  const c=document.createElement('canvas'),g=c.getContext('2d');
  g.fillStyle=color;g.fillRect(0,0,c.width,c.height);
  return uploadFile(await new Promise(ok=>c.toBlob(ok,'image/png')),color+'.png');
};
export function createApp(remote){
  const events=[];
  let interrupt=false,large=false;
  async function invoke(arg){
    const q=JSON.parse(arg.payload);
    const reply=await remote.preview(arg),r=JSON.parse(reply.result);
    if(q.op==='begin'){
      large=q.size>192*1024;
      events.push(['begin',q.size,r.status,r.data?.received]);
    }
    if(q.op==='put'||q.op==='commit')events.push([q.op,q.index,r.status]);
    if(interrupt&&large&&q.op==='put'&&q.index===0&&r.status===200){
      interrupt=false;events.push(['interrupt-after-ack']);
      throw Error('首片已收到，故意中断一次。请再次保存。');
    }
    if(q.op==='request'&&q.method==='POST')events.push([q.path,r.status]);
    return reply;
  }
  bindSpace(createTransport(invoke,bytesToBase64));
  const state=async op=>JSON.parse((await remote.lab({op})).result);
  const post=(path,body)=>call(path,{body});
  async function seed(){
    const p=await post('/api/projects/quick-create',{title:'隔离样片'});
    const files=[await sample('orange'),await sample('blue')];
    await post('/api/t/shots',{project_id:p.project_id,visual:'橙色列车穿过蓝色山谷',duration:6,sort:1,
      studio:{materials:files.map(f=>({name:f.name,file:f.id}))}});
  }
  return function Panel(){
    const [info,show]=useState({}),[data,load]=useState({}),[mode,set]=useState(''),[note,msg]=useState(''),[proof,record]=useState(null);
    const [busy,lock]=useState(false);
    const [packet,pick]=useState(null),[digest,confirm]=useState(''),[transfer,result]=useState(null);
    useEffect(()=>()=>{if(transfer?.url)URL.revokeObjectURL(transfer.url);},[transfer]);
    async function move(op){
      result(null);
      const hash=s=>hex(new TextEncoder().encode(s));
      async function send(input){
        let timer;
        const {result}=await Promise.race([remote.lab(input),new Promise((_,reject)=>{
          timer=setTimeout(()=>reject(Error('timeout')),60000);
        })]).finally(()=>clearTimeout(timer));
        const reply=JSON.parse(result);
        if(reply.status!==200)throw Object.assign(Error(),{status:reply.status});
        return reply;
      }
      const exporting=op==='pack';
      const source=exporting?await send({op}):JSON.parse(await packet.text());
      const {raw}=source;
      const sha256=exporting?source.sha256:digest;
      if(await hash(raw)!==sha256)throw Error();
      const manifest=JSON.parse(raw);
      const ids=[...new Set(JSON.parse(manifest.body).filter(r=>r.kind==='_parts'&&r.value.stored).map(r=>r.value.stored))];
      const parts=exporting?{}:source.parts;
      const args={raw,digest:sha256};
      if(!exporting)for(const id of ids){
        if(!Object.hasOwn(parts,id)||await hash(parts[id])!==id)throw Error();
      }
      const received=op==='restore'?new Set((await send({...args,op:'prepare'})).received):new Set();
      for(const [i,part] of ids.entries()){
        msg('迁移分片 '+(i+1)+'/'+ids.length);
        if(exporting){
          const {data}=await send({op:'fetchPart',part,seq:manifest.seq});
          if(await hash(data)!==part)throw Error();
          parts[part]=data;
        }else if(op==='restore'&&!received.has(part)){
          await send({...args,op:'stage',part,data:parts[part]});
        }
      }
      msg('复核文件');
      if(!exporting){result(await send({...args,op}));return;}
      const blob=new Blob([JSON.stringify({raw,parts})],{type:'application/json'});
      result({status:200,sha256,stats:source.stats,url:URL.createObjectURL(blob)});
    }
    const read=async()=>{
      const next=await state('inspect');
      show(next);
      if(next.state!=='active'){
        load({});
          if(['sealed','empty','locked','expired'].includes(next.state)){
          const r=await request('/api/t/projects');
          show({...next,business:r.status});
        }
        return;
      }
      const shots=await call('/api/t/shots');
      const versions=await call('/api/t/takes');
      load({shot:shots[0],versions});
    };
    async function run(fn){
      lock(true);msg('执行中');
      try{await fn();await read();msg('已回读');}
      catch(e){msg('操作未确认 '+(e.status||'unknown')+'，只读核对后再决定');}
      finally{lock(false);}
    }
    useEffect(()=>{void run(async()=>{});},[]);
    async function start(){
      if((await state('start')).state!=='active')throw Error();
      await call('/api/t/projects');
      await seed();
    }
    const {shot,versions=[]}=data;
    const source=versions.find(v=>v.spec.video&&!v.spec.previous);
    async function verify(){
      const rows=[];
      for(const take of versions){
        const r=await request('/api/files/'+take.file);
        if(!r.ok)throw Error();
        const b=await r.arrayBuffer();
        rows.push({bytes:b.byteLength,sha:await hex(b),manual:take.stage==='手动导回',sameShot:take.shot_id===shot.id,
          refs:take.spec.refs.map((v,i)=>v.file===shot.studio.materials[i]?.file),
          previous:take.spec.previous?take.spec.previous.take===source?.id&&take.spec.previous.file===source?.file:null,
          chosen:shot.chosen===take.id});
      }
      record(rows);
    }
    const open=kind=>{interrupt=kind==='video'&&info.split;set(kind);};
    return <main style={{background:'white',color:'#151515',padding:24,height:'100dvh',overflow:'auto'}}>
      <h2>MusePot 1.0.23 · 手动导回隔离验证</h2>
      <p>{info.state||'身份未确认'} · {info.state?(info.split?'分片源端':'分片目标端'):'等待读回'} · {note}</p>
      <div style={{display:'flex',gap:12,flexWrap:'wrap',margin:'20px 0'}}>
        {[
          ['只读核对',()=>run(async()=>{})],
          ['启动并写入虚构镜头',info.split&&info.state==='empty'&&info.business===403&&(()=>run(start))],
          ['导回图片',shot&&(()=>open('image'))],
          ['导回视频',shot&&(()=>open('video'))],
          ['前片续写',source&&(()=>open('extend'))],
          ['读回并计算摘要',shot&&(()=>run(verify))],
          ['检查并打包',shot&&info.split&&(()=>run(()=>move('pack')))],
          ['结束并封存',['active','locked','expired'].includes(info.state)&&(()=>run(()=>state('seal')))]
        ].map(([label,fn])=>fn?<button className="btn line" key={label} disabled={busy} onClick={fn}>{label}</button>:null)}
      </div>
      {!info.split&&['empty','locked'].includes(info.state)&&<div style={{display:'flex',gap:10,flexWrap:'wrap'}}>
        <input aria-label="隔离包" type="file" accept=".json" onChange={e=>pick(e.target.files[0])}/>
        <input className="input" style={{width:260}} placeholder="源端 SHA-256" value={digest} onChange={e=>confirm(e.target.value.trim())}/>
        <button className="btn line" disabled={busy||!packet||packet.size>64*1024*1024||!/^[a-f0-9]{64}$/.test(digest)}
          onClick={()=>run(()=>move(info.seq===1?'verify':'restore'))}>{info.seq===1?'复核并启动预览':'恢复到空库'}</button>
      </div>}
      {transfer&&info.state!=='sealed'&&<div style={{overflowWrap:'anywhere'}}>
        {transfer.url&&<a href={transfer.url} className="btn line" download="mp093-chunks23.json">下载隔离包</a>}
        <p>迁移状态 {transfer.status} {transfer.sha256} {JSON.stringify(transfer.stats)}</p>
      </div>}
      <pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',fontSize:14}}>{JSON.stringify(info)}{'\n'}{JSON.stringify(proof)}{'\n'}{JSON.stringify(events)}</pre>
      {mode&&<ManualTake shot={shot} versions={versions} extend={mode==='extend'?source:undefined}
        input={{video:mode!=='image',aspect:'16:9',label:'镜 01',prompt:shot.visual,seconds:6}}
        close={()=>set('')} done={()=>{set('');record(null);void run(async()=>{});}}/>}
    </main>;
  };
}
