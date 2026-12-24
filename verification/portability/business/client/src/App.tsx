import {useEffect,useRef,useState} from "react";
import {SafeAreaTopScrim} from "@hatch/space-sdk/client";
import {actionFields} from "@hatch/space-sdk/fields" with {type:"macro"};
import type {Actions} from "../../server/src/actions";
import {api} from "./api";

const fields=actionFields<typeof Actions>();
const phrase="启动一次后台验证";
export function App(){
  const [status,setStatus]=useState("checking");
  const [value,setValue]=useState("");
  const [report,setReport]=useState("");
  const [exporting,setExporting]=useState(false);
  const started=useRef(false);
  async function inspect(){
    const state=await api.inspect({});
    setReport(state.report);
    setStatus(state.code);
    return state;
  }
  useEffect(()=>{void inspect().catch(()=>setStatus("inspect-error"));},[]);
  async function start(){
    if(started.current||value!==phrase||status!=="owner-empty")return;
    started.current=true;
    setStatus("running");
    try{
      const first=await api.start({phrase:value});
      if(first.code!=="seeded"){setStatus(first.code);return;}
      const done=await api.run({});
      const fresh=await inspect();
      if(done.code!==fresh.code||done.report!==fresh.report)setStatus("readback-mismatch");
    }catch{await inspect().catch(()=>setStatus("close-unproven"));}
  }
  async function save(){
    setExporting(true);
    try{
      const parsed=JSON.parse(report);
      const artifacts:Record<string,string>={};
      for(const kind of ["B01","B07"] as const){
        const count=parsed.parts[kind];
        if(!Number.isInteger(count)||count<1||count>32)throw Error();
        let data="";
        for(let index=0;index<count;index++){
          const chunk=await api.part({kind,index});
          if(chunk.code!=="part")throw Error();
          data+=chunk.report;
        }
        artifacts[kind]=data;
      }
      const a=document.createElement("a");
      a.href=URL.createObjectURL(new Blob([JSON.stringify({report:parsed,artifacts})],{type:"application/json"}));
      a.download="MusePot-B01-B16-private.json";
      a.click();
      setTimeout(()=>URL.revokeObjectURL(a.href),30000);
    }catch{setStatus("download-error");}finally{setExporting(false);}
  }
  return <main style={{maxWidth:720,margin:"auto",padding:"60px 20px",lineHeight:1.6,overflowWrap:"anywhere"}}>
    <SafeAreaTopScrim backgroundColor="var(--bg)"/>
    <h1>MusePot v1.0.23 · B01–B16</h1>
    <p>仅隔离测试表 · 虚构样本 · 正式入口关闭</p>
    <strong>{status}</strong>
    {status==="owner-empty"&&<section>
      <p>输入「{phrase}」，仅执行一次。请保持页面打开。</p>
      <input {...fields.start.phrase} aria-label="确认短语" value={value} onChange={e=>setValue(e.target.value)}/>
      <button disabled={value!==phrase||started.current} onClick={start}>运行 B01–B16</button>
    </section>}
    {status==="finished"&&<button disabled={exporting} onClick={save}>下载隔离回执</button>}
    {report&&<pre style={{whiteSpace:"pre-wrap"}}>{report}</pre>}
  </main>;
}
