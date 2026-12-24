import {useEffect,useRef,useState,lazy,Suspense} from 'react';
import {createTransport,bytesToBase64,openWorkspace} from './workbench.mjs';
import './panel.css';

const title='灯塔末班船 · 联测';
const idea='退潮后，灯塔下出现一张没有日期的船票。';
const hex=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
const requireOk=(ok,label)=>{if(!ok)throw Error(label);};
const progress={op:'installation',version:'1.0.23'};
async function sample(invoke,write){
  const transport=()=>createTransport(invoke,bytesToBase64);
  const api=transport(),peer=transport();
  const projectPath='/api/t/projects';
  const json=async(path,body,method=body?'POST':'GET')=>{
    const r=await api(path,{method,body:JSON.stringify(body)});
    requireOk(r.ok,'business-'+r.status);
    return r.json();
  };
  const existing=await json(projectPath);
  const data=Uint8Array.from({length:131329},(_,i)=>(i*31+17)%251);
  if(write){
    requireOk(!existing.length,'already-used');
    requireOk((await peer(projectPath)).ok,'peer-read');
    const board=await json('/api/projects/quick-create',{title});
    const p=board.project_id;
    const stale=await peer('/api/t/ideas',{method:'POST',body:JSON.stringify({text:'stale'})});
    requireOk(stale.status===409,'stale');
    await json('/api/t/ideas',{text:idea,category:'故事',pinned:true});
    await json(projectPath+'/'+p,{story:idea,__base:{story:''}},'PATCH');
    const scene=await json('/api/t/outline_nodes',{project_id:p,sort:1,title:'灯塔码头'});
    await json('/api/ai/append',{kind:'script',project_id:p,items:[{kind:'action',text:'船灯闪烁。'}]});
    await json('/api/ai/append',{kind:'shots',project_id:p,outline_id:scene.id,items:[{visual:'灯塔远景',duration:3}]});
    await json('/api/t/canvas_nodes',{type:'text',canvas_id:board.id,title:'船票',x:20,y:20,data:{text:idea}});
    const file=await api('/api/files?name=fixture.bin',{method:'POST',body:new Blob([data],{type:'application/octet-stream'})});
    requireOk(file.ok,'attachment-'+file.status);
    const id=(await file.json()).id;
    const asset=await json('/api/t/assets',{kind:'reference',title:'联测附件',files:[id]});
    await json('/api/t/assets/'+asset.id,undefined,'DELETE');
    requireOk(!(await json('/api/t/assets')).length,'trash');
    await json('/api/t/assets/'+asset.id+'/restore',{});
  }
  const projects=await json(projectPath);
  const p=projects.find(x=>x.title===title);
  requireOk(p?.story===idea,'story');
  const list=k=>json('/api/t/'+k+'?project_id='+p.id);
  const [ideas,history,scenes,shots,lines,boards,assets]=await Promise.all([
    json('/api/t/ideas'),list('story_versions'),list('outline_nodes'),list('shots'),list('script_elements'),list('canvases'),json('/api/t/assets')]);
  requireOk(ideas.some(x=>x.text===idea&&x.pinned)&&!ideas.some(x=>x.text==='stale'),'ideas');
  requireOk(history.length===1&&scenes[0]?.title==='灯塔码头'&&shots[0]?.duration===3&&
    shots[0].outline_id===scenes[0]?.id&&lines[0]?.text==='船灯闪烁。','writing');
  const nodes=await json('/api/t/canvas_nodes?canvas_id='+boards[0].id);
  requireOk(nodes.some(n=>n.data.text===idea),'canvas');
  const asset=assets.find(a=>a.title==='联测附件');
  const file=await api('/api/files/'+asset.files[0]);
  const digest=await hex(await file.arrayBuffer());
  requireOk(file.ok&&digest===await hex(data),'digest');
  return {mode:write?'write-read':'fresh-read',project:true,idea:true,history:history.length,
    scenes:scenes.length,shots:shots.length,script:lines.length,canvas:nodes.length,bytes:data.length,sha256:digest,
    ...(write?{stale:409,restored:true}:{})};
}

export function makeLab(api,Installed,isolated=true,suite=null){
  const invoke=input=>isolated?api.preview(input):api.musepot(input);
  const Workspace=lazy(()=>openWorkspace(invoke));
  const read=async q=>JSON.parse((await api.musepot({payload:JSON.stringify(q)})).result);
  return function Lab(){
    const [info,setInfo]=useState({state:'checking'}),[phrase,setPhrase]=useState('');
    const [busy,setBusy]=useState(false),[error,setError]=useState(''),[proof,setProof]=useState(null);
    const [page,setPage]=useState('lab');
    const log=useRef({});
    useEffect(()=>{if(suite&&page==='workspace')return suite.watch(log.current);},[page]);
    const pending=useRef(false);
    const inspect=async()=>{
      const next=JSON.parse((await api.inspect({})).result);
      if(next.entryReady!==false)throw Error('gate');
      if(['owner-empty','prepared','active','sealed','expired'].includes(next.state)){
        const res=await read(progress);
        const request={op:'request',method:'GET',path:'/api/t/projects'};
        const product=await read(request);
        const guard=isolated?JSON.parse((await invoke({payload:JSON.stringify(request)})).result):product;
        if(isolated){
          next.officialBusiness=product.status;
          if(product.status!==403)throw Error('gate');
        }
        if(res.status!==(next.state==='owner-empty'?503:200)||res.data?.entryReady===true||
          guard.status!==(next.state==='active'?200:403))throw Error('gate');
        next.installation=res.status;
        next.business=guard.status;
        if(suite&&res.data){
          const {entryReady,current,recordCount,rows,version,phase}=res.data;
          next.readback={entryReady,current,recordCount,rows,version,phase};
        }
        if(res.data)next.rows=res.data.rows.map(r=>r.state);
        if(suite&&next.state==='sealed'){
          const audit=JSON.parse((await api.audit({})).result);
          requireOk(['build','state','seq','entryReady','applicationAttempts','calibration','platformDispatchCount']
            .every(k=>Object.hasOwn(audit,k)&&audit[k]===next[k]),'gate');
          next.audit=audit;
        }
      }
      setInfo(next);
    };
    async function run(task){
      if(pending.current)return;
      pending.current=true;
      setBusy(true);setError('');
      try{await task();}
      catch(e){
        const reason=String(e?.message);
        setError(/^(gate|transition|stale|ideas|story|writing|canvas|trash|digest|already-used|attachment-\d+|business-\d+)$/.test(reason)?reason:'action-error');
      }
      finally{pending.current=false;setBusy(false);}
    }
    useEffect(()=>{void run(inspect);},[]);
    async function change(op){
      const res=JSON.parse((await api.transition({op,phrase:op==='activate'?'':phrase})).result);
      setPhrase('');
      await inspect();
      requireOk(res.state===({start:'prepared',activate:'active',seal:'sealed'})[op],'transition');
    }
    const active=info.state==='active',initial=info.state==='owner-empty';
    const confirm=initial?'启动工作台联测':'结束工作台联测';
    if(page!=='lab')return <>
      <button className={page==='progress'?'lab-back lab-progress-back':'lab-back'} onClick={()=>{setPage('lab');void run(inspect);}}>返回联测</button>
      {page==='progress'?<Installed/>:<Suspense fallback={<p>正在打开工作台</p>}><Workspace/></Suspense>}
    </>;
    return <main className="wb-lab">
      <small>MUSEPOT / 1.0.23</small>
      <h1>{isolated?'完整安装 · 隔离验收':'工作台联合试装'}</h1>
      <p>仅使用虚构内容。正式入口关闭，生成与委托禁用。临时权限自启动起 45 分钟有效。</p>
      <strong>{info.state}</strong>
      {error&&<p role="alert">{error}</p>}
      {busy&&<p role="status">正在读取，请等待本次操作完成</p>}
      <fieldset disabled={busy}>
        {info.installation===200&&<button onClick={()=>setPage('progress')}>查看安装页</button>}
        {info.state==='prepared'&&<button onClick={()=>run(()=>change('activate'))}>激活隔离预览</button>}
        {active&&<>
          <button onClick={()=>setPage('workspace')}>打开工作台</button>
          <button onClick={()=>run(async()=>{setProof(null);setProof(await sample(invoke,info.seq===0));await inspect();})}>
            {info.seq===0?'写入并核对虚构样本':'只读复核样本'}</button>
          {isolated&&info.seq>0&&info.calibration===0&&<button onClick={()=>run(async()=>{
            const result=JSON.parse((await api.verifyServices({})).result);
            await inspect();
            requireOk(result.state==='verified','service');
          })}>核验服务接线</button>}
        </>}
        <button onClick={()=>run(inspect)}>复读状态</button>
        {isolated&&((info.state==='sealed'&&info.services)||(suite&&initial&&info.session))&&<button onClick={()=>{
          const a=document.createElement('a');
          a.href=URL.createObjectURL(new Blob([JSON.stringify(info)],{type:'application/json'}));
          a.download=initial?'owner-empty.json':'service-readback.json';
          a.click();
          setTimeout(()=>URL.revokeObjectURL(a.href),30000);
        }}>{initial?'保存启动前观察':'保存封存回执'}</button>}
        {(initial||active||info.state==='prepared'||info.state==='expired')&&<div>
          <label>输入「{confirm}」<input aria-label="确认短语" value={phrase} onChange={e=>setPhrase(e.target.value)}/></label>
          <button disabled={phrase!==confirm} onClick={()=>run(()=>change(initial?'start':'seal'))}>{initial?'启动联测':'封存实验'}</button>
        </div>}
        {suite&&info.services&&<suite.Controls api={api} info={info} run={run} proof={proof} log={log.current} inspect={inspect}/>}
      </fieldset>
      {!busy&&proof&&info.state==='active'&&<pre>{JSON.stringify(proof)}</pre>}
      {!busy&&<pre>{JSON.stringify(info)}</pre>}
    </main>;
  };
}
