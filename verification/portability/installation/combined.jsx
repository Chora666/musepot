import {useState} from 'react';
import {makeLab as panel} from '../workbench/panel.jsx';
import fixture from '../../../docs/reference-data.json';

// A random, page-local marker distinguishes an in-page reread from a fresh load.
const page=crypto.randomUUID();
// Observe only the isolated workspace's layout. Never export user text or links.
function watch(log){
  const one=s=>document.querySelector(s);
  const rect=e=>e.getBoundingClientRect();
  const label=b=>b.getAttribute('aria-label')||b.textContent.trim();
  const named=s=>[...document.querySelectorAll('button')].find(e=>label(e)===s);
  const collect=()=>{
    if(one('.home-page .musepot-home-logo')){
      const width=rect(one('.main')).width;
      if(!one('.muse-panel'))log.homeWidth=width;
      if(one('.about-content h2')?.textContent.includes('1.0.23'))log.about=true;
      const plus=one('.muse-panel [aria-label="添加参考"]'),menu=one('.menu');
      if(plus&&menu&&named('上传文件')){
        log.withAgent=width;
        log.gap=rect(plus).top-rect(menu).bottom;
      }
    }
    const cards=[...document.querySelectorAll('.project-entries button')];
    if(cards.length===4)log.cards=cards.map(b=>{
      const {x,y,width,height}=rect(b);
      return {x,y,width,height,illustrated:!!b.querySelector('svg'),index:['画布','分镜','写作','资料'].indexOf(label(b))};
    });
    const rules=one('a[download="suspense.json"]')&&one('.ct-section[open] ul');
    if(rules)log.rules=[...rules.querySelectorAll('li')].slice(0,6).map(li=>li.textContent);
    if(log.rules&&!one('.ct-library')&&named('灯塔远景'))log.afterTemplate=true;
    if(one('.canvas-wrap')){
      if(one('.sidebar [aria-expanded=false][aria-label="切换侧栏"]'))log.collapsed=true;
      const buttons=[...document.querySelectorAll('.menu button')];
      if(named('文本节点')&&buttons.length)log.nodes=buttons.filter(b=>label(b).endsWith('节点')).map(b=>['文本节点','图片节点','视频节点','剪辑节点'].indexOf(label(b)));
      const card=one('.node.sel'),editor=one('.node-composer');
      if(card&&editor&&one('[aria-label="文本内容"]'))log.editorGap=rect(editor).top-rect(card).bottom;
      if(log.storyboard)log.returned=true;
    }else if(named('返回画布')&&named('灯塔远景'))log.storyboard=true;
  };
  const id=setInterval(collect,160);
  return ()=>clearInterval(id);
}

async function rpc(method,args,timeout=45000){
  let timer;
  const late=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('timeout')),timeout);});
  // Stop this sequence on missing acknowledgement. Never replay a write.
  const reply=await Promise.race([method(args),late]).finally(()=>clearTimeout(timer));
  const result=JSON.parse(reply.result);
  if(result.status)throw Error('action-error');
  return result;
}
const read=api=>rpc(api.suiteRead,{kind:'state',index:0});
function Controls({api,info,run,proof,log,inspect}){
  const [phrase,set]=useState('');
  const [progress,note]=useState('');
  const [stored,update]=useState(null);
  const [prepared,setPrepared]=useState(null);
  async function check(){
    const state=await read(api);
    update(state);
    return state;
  }
  async function execute(){
    set('');
    note('正在等待后台启动回执');
    const {session}=await rpc(api.suiteBegin,{phrase}).catch(e=>{
      if(e.message==='timeout')throw Error('begin-timeout');
      throw e;
    });
    log.session=JSON.parse(session);
    if(log.session.build!==info.build||log.session.target!==info.hostTarget)throw Error();
    const acks=[];
    for(const {id,base64} of fixture.files){
      for(let offset=0;offset<base64.length;offset+=32768){
        note('正在核对样本分片 '+(acks.length+1)+'/21');
        const data=base64.slice(offset,offset+32768),index=offset/32768+1;
        const ack=await rpc(api.suiteChunk,{session,id,index,data});
        if(ack.id!==id||ack.index!==index||ack.duplicate||ack.missing.length!==Math.ceil(base64.length/32768)-index)throw Error();
        acks.push(ack);
      }
    }
    log.acks=acks;
    note('正在执行后台场景');
    const result=await rpc(api.runSuite,{session,phrase},300000);
    const state=await check();
    if(result.phase!=='finished'||state.phase!==result.phase||state.report!==result.report)throw Error();
    await inspect();
  }
  function save(name,data){
    const link=document.createElement('a');
    link.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}));
    link.download=name+'.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),30000);
  }
  const scope={page,build:info.build,target:info.hostTarget,serviceTarget:info.services.target};
  async function prepare(){
    const fresh=await check();
    if(fresh.phase!=='finished')throw Error();
    const report=JSON.parse(fresh.report),artifacts={};
    for(const kind of ['B01','B07']){
      artifacts[kind]='';
      const count=report.parts[kind];
      if(!Number.isInteger(count)||count<1||count>32)throw Error();
      for(let index=0;index<count;index++){
        note('正在读取 '+kind+' 第 '+(index+1)+'/'+count+' 片');
        const {data}=kind==='B07'?await rpc(api.suiteExport,{index}):await rpc(api.suiteRead,{kind,index});
        if(typeof data!=='string'||!data)throw Error();
        artifacts[kind]+=data;
      }
    }
    setPrepared({...scope,report,artifacts,seq:fresh.seq});
    note('原件已就绪，请点击下载。');
  }
  function download(){
    save('combined-backend',prepared);
    note('已请求下载，请在浏览器下载记录中确认 combined-backend.json。');
  }
  const pending=[
    [log.acks?.length===21,'后台分片'],[log.about,'关于'],[log.gap!=null,'添加参考菜单'],
    [log.cards,'项目四卡'],[log.afterTemplate,'展开创作规则后关闭模板'],
    [log.collapsed&&log.nodes,'画布空白处双击'],[log.editorGap!=null,'船票编辑器'],[log.returned,'分镜返回画布']
  ].filter(([ok])=>!ok).map(([,label])=>label);
  return <section>
    <h2>后台与页面证据</h2>
    <p>{progress} {stored?.phase} {stored?.report&&Object.keys(JSON.parse(stored.report).results??{}).length+' 项返回，待独立比对'}</p>
    <button onClick={()=>run(check)}>读取后台状态</button>
    {info.state==='active'&&stored?.phase==='empty'&&!progress&&<>
      <label>输入「启动一次后台验证」<input aria-label="后台短语" value={phrase} onChange={e=>set(e.target.value)}/></label>
      <button disabled={phrase!=='启动一次后台验证'} onClick={()=>run(async()=>{
        try{await execute();note('后台执行结束');}catch(e){
          note((e.message==='begin-timeout'?'启动回执超时':e.message==='timeout'?'后台回执超时':'执行中断')+'，执行结果未知，请只读核对后封存');
          throw Error();
        }
      })}>运行 B01–B16</button>
    </>}
    {info.state==='active'&&proof&&<>
      {proof.mode==='write-read'&&<p>{pending.length?'待观察 · '+pending.join('、'):'已采集，请先保存页面证据再刷新。结果待独立复核。'}</p>}
      {proof.mode==='fresh-read'&&<p>请保存本次复读证据，再封存实验。</p>}
      <button onClick={()=>save(proof.mode,{...scope,proof,log,seq:info.seq,readback:info.readback})}>保存页面证据</button>
    </>}
    {info.state==='sealed'&&(prepared
      ?<button onClick={download}>下载后台原件</button>
      :<button onClick={()=>run(prepare)}>准备后台原件</button>)}
    <pre>{JSON.stringify({...log,acks:log.acks?.length})}</pre>
  </section>;
}
export const makeLab=(api,installed)=>panel(api,installed,true,{Controls,watch});
