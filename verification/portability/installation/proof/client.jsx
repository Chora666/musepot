import {useEffect,useRef,useState} from 'react';
import fixture from '../../../../docs/reference-data.json';
import './style.css';

const phrase='启动一次后台验证';
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function requireMatch(ok){if(!ok)throw Error('数据不符');}
function save(name,data){
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));
  a.download='proof-'+name+'.json';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),30000);
}
export function makeLab(api){
  return function Proof(){
    const [info,show]=useState(null),[value,set]=useState(''),[note,status]=useState('正在核对身份');
    const [receipt,record]=useState(null),[files,ready]=useState(null);
    const started=useRef(false);
    async function rpc(fn,args={}){
      const data=JSON.parse((await fn(args)).result);
      if(data.status>=400)throw Error(String(data.status));
      return data;
    }
    async function read(){
      const inspect=await rpc(api.inspect);
      const state=await rpc(api.suiteRead,{kind:'state',index:0});
      const audit=await rpc(api.audit);
      requireMatch(inspect.call!==audit.call&&inspect.state===audit.state&&same(inspect.session,audit.session));
      if(inspect.state==='finished'){
        requireMatch(state.phase==='finished'&&same(JSON.parse(state.report).session,inspect.session));
      }
      return {inspect,state,audit};
    }
    useEffect(()=>{
      let active=true;
      read().then(data=>{
        if(!active)return;
        show(data.inspect);
        record(data);
        status(data.inspect.state==='owner-empty'?'所有者已核实，两张表为空':data.inspect.state==='finished'?'已封存，已复读':'已有记录，禁止重新启动');
      }).catch(e=>{if(active)status(e.message==='403'?'缺少所有者身份，未读库':'只读检查失败');});
      return ()=>{active=false;};
    },[]);
    async function execute(){
      if(started.current||value!==phrase||info?.state!=='owner-empty')return;
      started.current=true;
      set('');
      const log={before:receipt,acks:[]};
      try{
        status('绑定本次运行');
        log.begin=await rpc(api.suiteBegin,{phrase});
        const {session}=log.begin;
        requireMatch(same(JSON.parse(session),info.session));
        for(const {id,base64} of fixture.files){
          for(let offset=0;offset<base64.length;offset+=32768){
            const index=offset/32768+1;
            status('样本分片 '+(log.acks.length+1)+' / 21');
            const ack=await rpc(api.suiteChunk,{session,id,index,data:base64.slice(offset,offset+32768)});
            requireMatch(ack.id===id&&ack.index===index&&!ack.duplicate&&ack.missing.length===Math.ceil(base64.length/32768)-index);
            log.acks.push(ack);
          }
        }
        status('正在执行后台场景');
        log.commit=await rpc(api.runSuite,{session,phrase});
        const latest=await read();
        requireMatch(log.commit.phase==='finished'&&latest.state.report===log.commit.report);
        record({...latest,log});
        show(latest.inspect);
        status('已封存，已复读');
      }catch{
        record({log,failed:true});
        status('运行中断，请保留观察记录。重开仅复读');
      }
    }
    async function prepare(){
      try{
        const artifacts={},partCalls=[],report=JSON.parse(receipt.state.report);
        for(const id of ['B01','B07']){
          artifacts[id]='';
          for(let index=0;index<report.parts[id];index++){
            status('复读 '+id+' · '+(index+1)+' / '+report.parts[id]);
            const part=id==='B01'?await rpc(api.suiteRead,{kind:id,index}):await rpc(api.suiteExport,{index});
            artifacts[id]+=part.data;
            partCalls.push(part.call);
          }
        }
        const check=await rpc(api.audit);
        requireMatch(check.reportSha256&&check.reportSha256===receipt.audit.reportSha256);
        ready({...receipt,artifacts,partCalls,check});
        status('两份原件已就绪');
      }catch{status('原件复读失败');}
    }
    const empty=info?.state==='owner-empty'&&!started.current;
    return <main className="proof"><small>MUSEPOT　/　1.0.23</small>
      <h1>隔离验收</h1><p role="status">{note}</p>
      <p>正式入口关闭 · 仅固定样本 · 不调用生成服务</p>
      {info&&<><p>安装表 {info.installationRows} 行　实验表 {info.total} 行</p>
        <p>六项服务 · 内存接收 {info.media.filter(r=>r.received===1&&r.accepted===200).length} / 6　生产未测</p>
        <p>运行编号 {info.session.runId}</p></>}
      {empty&&<><label>输入「{phrase}」<input aria-label="后台短语" value={value} onChange={e=>set(e.target.value)}/></label>
        <button disabled={value!==phrase} onClick={execute}>运行 B01–B16</button></>}
      {receipt&&<button onClick={()=>save(receipt.log?'run':'observe',receipt)}>下载观察</button>}
      {info?.state==='finished'&&!files&&<button onClick={prepare}>准备原件</button>}
      {files&&<button onClick={()=>save('reopen',files)}>下载原件</button>}
      <p>平台派发计数与隔离证明待核实</p></main>;
  };
}
