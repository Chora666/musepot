import {useRef,useState} from "react";
import {api} from "./api";
import {App as Installed} from "./Installed";

type Receipt={result:string};
const decode=async(p:Promise<Receipt>)=>JSON.parse((await p).result);
const rpc=(q:object)=>decode(api.musepot({payload:JSON.stringify(q)}));
async function status(){
  const info=await decode(api.inspect({}));
  if(!info.key)return info;
  const install=await rpc({op:"installation",version:"1.0.23"});
  const business=await rpc({op:"request",method:"GET",path:"/api/t/projects"});
  const backend=await decode(api.suiteRead({kind:"state",index:0}));
  return {...info,installation:install.status,snapshot:install.data,officialBusiness:business.status,backend:backend.phase};
}
async function extract(){
  let raw="",sha="",total=1;
  for(let index=0;index<total;index++){
    const r=await decode(api.extract({index}));
    if(r.state!=="part"||r.index!==index||r.total>10||r.total<1||index&&(sha!==r.sha256||total!==r.total))throw Error("part");
    sha=r.sha256;total=r.total;raw+=r.part;
  }
  const bytes=new TextEncoder().encode(raw);
  const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("");
  if(sha!==digest)throw Error("digest");
  return {raw,sha256:sha};
}
async function runChecks(note:(s:string)=>void){
  const before=await status();
  if(before.source!==false||before.state!=="locked"||before.ledgerSeq!==2||before.backend!=="empty"||
    before.officialBusiness!==403||before.entryReady!==false)throw Error("locked");
  const {raw}=await extract();
  const records=JSON.parse(JSON.parse(raw).body);
  if((await decode(api.control({op:"activate"}))).state!=="active")throw Error("activate");
  if((await decode(api.verifyServices({}))).state!=="verified")throw Error("services");
  const acks=[];
  for(const {kind,value} of records)if(kind==="_parts"){
    for(let i=0;i<value.base64.length;i+=32768){
      note("分片 "+(acks.length+1)+" / 21");
      const ack=await decode(api.suiteChunk({id:value.id,index:i/32768+1,data:value.base64.slice(i,i+32768)}));
      if(ack.id!==value.id||ack.index!==i/32768+1||ack.duplicate!==false)throw Error("ack");
      acks.push(ack);
    }
  }
  if(acks.length!==21)throw Error("count");
  note("运行后台场景");
  const result=await decode(api.runSuite({phrase:"启动一次后台验证"}));
  return {phase:result.phase,status:result.status,acks,after:await status()};
}
async function artifacts(){
  const state=await decode(api.suiteRead({kind:"state",index:0}));
  if(state.phase!=="finished")throw Error("unfinished");
  const report=JSON.parse(state.report),parts:Record<string,string[]>={};
  for(const kind of ["B01","B07"] as const){
    const chunks:string[]=[];
    for(let index=0;index<report.parts[kind];index++){
      const part=await decode(api.suiteRead({kind,index}));
      if(!part.data)throw Error("missing");
      chunks.push(part.data);
    }
    parts[kind]=chunks;
  }
  return {seq:state.seq,report,parts};
}
export function App(){
  const input=useRef<HTMLInputElement>(null);
  const [busy,setBusy]=useState(false),[show,setShow]=useState(false);
  const [output,setOutput]=useState(""),[note,setNote]=useState("尚未读取");
  const [scope,setScope]=useState<boolean|null>(null);
  async function run(label:string,fn:()=>Promise<any>){
    if(busy)return;
    setBusy(true);setOutput("");setNote(label);
    try{
      const data=await fn();
      if(typeof data.source==="boolean")setScope(data.source);
      setOutput(JSON.stringify(data));
      setNote(label+" · "+(data.status??data.state??data.phase??data.sha256??"已读回"));
    }catch(e){setNote("中断，请只读复核");setOutput(JSON.stringify({interrupted:true,step:e instanceof Error&&/^(part|digest|locked|activate|services|ack|count|missing|unfinished)$/.test(e.message)?e.message:label}));}
    finally{setBusy(false);}
  }
  const button=(label:string,fn:()=>Promise<any>)=><button type="button" disabled={busy} onClick={()=>run(label,fn)}>{label}</button>;
  if(show)return <><button style={{position:"fixed",right:20,top:50,zIndex:999999}} onClick={()=>setShow(false)}>返回迁移核验</button><Installed/></>;
  return <main style={{maxWidth:820,margin:"auto",padding:"28px 16px",fontFamily:"system-ui"}}>
    <small>MusePot · v1.0.23 · 私有隔离验收</small>
    <h1>晚班列车 · {scope===null?"迁移核验":scope?"源空间":"目标空间"}</h1>
    <p>仅固定参考项目和六份附件。入口保持关闭，不运行生成服务。操作中断后先复读。</p>
    <section style={{display:"flex",gap:10,flexWrap:"wrap"}}>
      {button("读取验收状态",status)}
      {scope!==null&&<>
        {button("初始化安装账本",()=>decode(api.prepare({})))}
        {scope?button("写入参考项目",()=>decode(api.transfer({packet:"seed"}))):<>
          <input ref={input} aria-label="迁移输入" autoComplete="off" maxLength={800000} placeholder="粘贴源端导出包"/>
          {button("导入参考项目",()=>decode(api.transfer({packet:input.current?.value.trim()??""})))}
          {button("运行隔离验收",()=>runChecks(setNote))}
          {button("读取后台原件",artifacts)}
        </>}
        {button("导出项目原件",extract)}
        <button disabled={busy} onClick={()=>setShow(true)}>查看正式安装页</button>
        {button("封存迁移实验",()=>decode(api.control({op:"seal"})))}
      </>}
    </section>
    <p role="status">{note}</p>
    <textarea aria-label="脱敏回执" readOnly value={output} rows={13} style={{width:"100%",fontSize:12}}/>
    {output&&<button onClick={()=>{
      const a=document.createElement("a");
      a.href=URL.createObjectURL(new Blob([output],{type:"application/json"}));
      a.download="train-"+(scope?"source":"target")+"-"+Date.now()+".json";a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),10000);
    }}>下载本次回执</button>}
  </main>;
}
export default App;
