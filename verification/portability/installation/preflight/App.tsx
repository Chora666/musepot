import {useState} from "react";
import {api} from "./api";

export function App(){
  const [output,setOutput]=useState("");
  const [busy,setBusy]=useState(false);
  async function inspect(){
    setBusy(true);
    setOutput("");
    try{
      const data=JSON.parse((await api.inspect({})).result);
      if(data.state!=="owner-empty"){setOutput(JSON.stringify(data));return;}
      const probeChallenge=data.invocation;
      const checks=[];
      for(const action of ["begin","putChunk","commit","read","export","audit"] as const){
        const decision=JSON.parse((await api[action]({probeChallenge})).result);
        checks.push(decision);
        if(decision.action!==action||decision.status!==412)break;
      }
      const after=JSON.parse((await api.inspect({})).result);
      setOutput(JSON.stringify({...data,checks,after:{state:after.state,build:after.build,
        invocation:after.invocation,installationRows:after.installationRows,entryReady:after.entryReady}}));
    }catch{setOutput("读取中断，本轮证据不完整");}
    finally{setBusy(false);}
  }
  return <main style={{maxWidth:760,margin:"auto",padding:"32px 18px",fontFamily:"system-ui"}}>
    <small>MusePot · v1.0.23</small>
    <h1>宿主接口与验收权限</h1>
    <p>核对六个独立动作。预期各返回 412，缺少平台证明。仅发送核对编号，不导入数据、不调用生成服务。</p>
    <button type="button" disabled={busy} onClick={inspect} style={{padding:"10px 18px",borderRadius:8,background:"#2453b7",color:"white"}}>{busy?"核对中":"执行只读核对"}</button>
    {output&&<textarea aria-label="脱敏回执" readOnly value={output} rows={13} style={{display:"block",marginTop:16,width:"100%"}}/>}
  </main>;
}
export default App;
