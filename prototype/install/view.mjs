// Both the private progress page and the embedded entry use this read-only view.
export function mountProgress(root,read,enter){
const language=document.querySelector('meta[name="musepot-language"]')?.content.trim()||'';
const preferred=/^(zh|en)(-|$)/i.test(language)?language:navigator.languages?.[0]||navigator.language;
const zh=/^zh(-|$)/i.test(preferred);
const t=(cn,en)=>zh?cn:en;
const container=root.host||document.documentElement;
// Skip the installation screen entirely on a fast, previously delivered launch.
const reveal=root.host&&setTimeout(()=>{container.hidden=false;},180);
container.lang=t('zh-CN','en');
const names=t(['核对安装环境','建立项目存储','设置工作台与素材库','搭建分镜与画布','配置写作与项目交接','接入图片与视频生成','设置智能长视频','配置一镜到底与智能导演','连接创作助手与剪辑','复核工作台并交付'],
 ['Check installation environment','Set up project storage','Set up the workspace and library','Build storyboards and canvas','Set up writing and handoff','Connect image and video generation','Set up long videos','Set up single takes and smart direction','Connect the assistant and editor','Verify and hand over the studio']);
const labels={waiting:t('待开始','Queued'),running:t('进行中','In progress'),done:t('已通过','Passed'),limited:t('受限','Limited'),failed:t('需修复','Needs work'),pending:t('未核实','Unverified')};
const $=s=>root.querySelector(s);
const time=at=>new Date(at).toLocaleTimeString(container.lang,{hour:'2-digit',minute:'2-digit',hour12:false});
$('summary').textContent=t('查看进度报告','Progress report');
$('#notice').textContent=t('完整安装可能需要几小时。\n你可以先忙别的，稍后回到这里查看进度。','Setup may take several hours.\nYou can work on other things and check back here later.');
$('#error span').textContent=t('暂时无法同步进度。','Unable to sync progress.');
$('button').textContent=t('重新连接','Reconnect');
$('#task').textContent=t('正在读取安装进度…','Checking installation status…');

let last,timer,request;
function render(data){
 const {rows,current,sample,recordCount}=data;
 if(!Array.isArray(rows)||rows.length!==10||!rows.every(r=>
    typeof r.state==='string'&&Object.hasOwn(labels,r.state)&&
    (r.at===null?r.state==='waiting':Number.isSafeInteger(r.at)&&r.at>=0)&&
    Number.isSafeInteger(r.total)&&Number.isSafeInteger(r.passed)&&r.passed>=0&&r.passed<=r.total&&
    (r.state!=='done'||r.passed===r.total))||
    !Number.isSafeInteger(recordCount)||recordCount<rows.filter(r=>r.at!==null).length||!Number.isInteger(current)||
    current< -1||current>=10||(current===-1)!==rows.every(r=>r.state==='done'))throw Error();
 const updated=Math.max(...rows.map(r=>r.at||0));
 const passed=rows.filter(r=>r.state==='done').length;
 const active=rows[current];
 const finished=passed===10;
 const waiting=active?.state==='waiting';
 const repairing=data.phase==='repairing', verifying=data.phase==='verifying';
 const confirming=data.phase==='awaitingConfirmation';
 const blocked=confirming||data.phase==='blocked'||(!repairing&&['limited','pending','failed'].includes(active?.state));
 const busy=!blocked&&!finished&&(repairing||verifying||waiting||active?.state==='running');
 $('main').classList.toggle('busy',busy);
 $('#notice').hidden=!busy;
 $('#heading').textContent=confirming?t('等待你的确认','Waiting for your confirmation'):
   blocked?t('安装需要关注','Installation needs attention'):
   repairing?t('正在修复工作台…','Repairing your studio…'):
   verifying||finished?t('正在核验交付…','Checking handover…'):busy?t('工作台烹饪中…','Cooking up your studio…'):t('安装需要关注','Installation needs attention');
 $('#task').textContent=confirming?t('请返回 Muse 对话确认下一步','Return to your Muse chat to confirm the next step'):
   blocked?t('请在私人旁聊查看下一步','Check your private chat for next steps'):
   finished?t('等待正式入口确认','Waiting for entry confirmation'):names[current];
 $('#percent').textContent=passed*10+'%';
 $('#bar').setAttribute('aria-valuenow',passed*10);
 $('#bar').replaceChildren(...rows.map(r=>{const el=document.createElement('i');el.className=r.state;return el}));
 $('#count').textContent=(sample?t('本地示例 · ','Sample · '):'')+t('已通过 '+passed+' / 10 步',passed+' of 10 steps passed');
 $('#time').textContent=updated?t('更新于 ','Updated ')+time(updated):t('等待首条记录','Awaiting first update');
 const prep=$('#prep'),mode=data.preparation?.mode;
 prep.hidden=!mode;
 prep.textContent=mode==='parallel'?t('并行准备','Parallel preparation'):
   mode==='fallback'?t('已切回正常安装','Switched to standard setup'):t('正常安装','Standard setup');
 if(mode==='parallel'){
   const titles=t(['界面与交互','数据与服务','验收材料'],['Interface and interactions','Data and services','Verification materials']);
   data.preparation.tasks.forEach((state,i)=>{
     const line=document.createElement('div'),status=document.createElement('b');
     line.className=state;line.textContent=titles[i];
     status.textContent=state==='done'?t('已就绪','Ready'):labels[state];
     line.append(status);prep.append(line);
   });
 }
 $('ol').replaceChildren(...rows.map(({state,at,passed,total},i)=>{
   const li=document.createElement('li'),text=document.createElement('span'),status=document.createElement('b');
   li.dataset.no=String(i+1).padStart(2,'0');li.className=state;
   text.textContent=names[i];status.textContent=labels[state];
   if(at){
     const note=document.createElement('small');
     note.textContent=time(at)+(total?' · '+t('检查通过 ','Checks passed ')+passed+'/'+total:'');
     text.append(note);
   }
   li.append(text,status);return li;
 }));
}
async function refresh(){
 clearTimeout(timer);
 request?.abort();
 if(document.hidden)return;
 const controller=request=new AbortController();
 const timeout=setTimeout(()=>controller.abort(),8000);
 try{
   const signal=controller.signal;
   const data=await Promise.race([read(signal),new Promise((_,fail)=>
     signal.addEventListener('abort',()=>fail(signal.reason),{once:true}))]);
   if(request!==controller||document.hidden)return;
   signal.throwIfAborted();
   if(!$('#error').hidden||JSON.stringify(last)!==JSON.stringify(data))render(data);
   last=data;
   $('#error').hidden=true;
   const complete=data.current===-1;
   const partial=data.partialApproved===true&&data.rows[9].state==='done'&&
     data.rows.every(r=>r.state==='done'||r.state==='limited');
   if(enter&&data.entryReady===true&&!data.sample&&(complete||partial)&&data.phase==='ready'){
     enter();
     dispose();
   }else if(root.host)container.hidden=false;
 }catch{
   if(request!==controller||document.hidden)return;
   if(root.host)container.hidden=false;
   $('main').classList.remove('busy');
   $('#heading').textContent=t('进度同步中断','Progress updates paused');
   $('#notice').hidden=true;
   $('#error').hidden=false;
 }finally{
   clearTimeout(timeout);
   if(request===controller&&!document.hidden)timer=setTimeout(refresh,$('#error').hidden&&last?.current!==-1?4000:10000);
 }
}
function dispose(){
 clearTimeout(reveal);
 clearTimeout(timer);
 const pending=request;
 request=null;
 pending?.abort();
 document.removeEventListener('visibilitychange',refresh);
 $('button').onclick=null;
}
$('button').onclick=refresh;
document.addEventListener('visibilitychange',refresh);
refresh();
return dispose;
}
