import {useRef,useState} from "react";
import {api} from "./api";

export function App(){
  const input=useRef<HTMLInputElement>(null);
  const [output,setOutput]=useState("");
  const [busy,setBusy]=useState(false);
  async function run(action:"inspect"|"seed"|"receive"){
    if(busy)return;
    const value=input.current?.value.trim()??"";
    setBusy(true);
    setOutput("");
    try{
      const data=await (action==="inspect"?api.inspect({}):action==="seed"?api.seed({peer:value}):api.receive({packet:value}));
      setOutput(data.result);
    }catch{setOutput("请求中断，请先只读复核");}
    finally{setBusy(false);}
  }
  return <main style={{maxWidth:720,margin:"auto",padding:"32px 18px",fontFamily:"system-ui"}}>
    <small>MusePot · v1.0.23</small>
    <h1>灯塔项目迁移</h1>
    <p>只读核对两端空表。源端填目标编号，目标端填导出回执。仅限固定虚构样本，工作台入口始终关闭。</p>
    <button disabled={busy} onClick={()=>run("inspect")}>读取迁移状态</button>
    <input ref={input} aria-label="迁移输入" autoComplete="off" maxLength={4096} style={{display:"block",width:"95%",margin:"16px 0",padding:8}}/>
    <button disabled={busy} onClick={()=>run("seed")}>写入并导出灯塔样本</button>{" "}
    <button disabled={busy} onClick={()=>run("receive")}>导入灯塔样本</button>
    <textarea aria-label="脱敏回执" readOnly value={output} rows={14} style={{display:"block",marginTop:16,width:"100%"}}/>
  </main>;
}
export default App;
