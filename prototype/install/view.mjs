// Only the embedded product can supply an owner check. Polling is read-only.
/** @param {null|(()=>Promise<void>)} [startCheck]
 * @param {null|((checkedAt:number,previous:string|null)=>Promise<void>)} [record]
 * @param {null|{openOnLoad?:boolean,call:(hash:string,mode:string,personal?:boolean,signal?:AbortSignal)=>Promise<any>,enter:(hash:string,label:string,back:string,personal?:boolean)=>void}} [trial] */
export function mountProgress(root,read,enter,startCheck=null,record=null,trial=null){
const language=document.querySelector('meta[name="musepot-language"]')?.content.trim()||'';
const preferred=/^(zh|en)(-|$)/i.test(language)?language:navigator.languages?.[0]||navigator.language;
const zh=/^zh(-|$)/i.test(preferred);
const t=(cn,en)=>zh?cn:en;
const container=root.host||document.documentElement;
// Skip the installation screen entirely on a fast, previously delivered launch.
const reveal=root.host&&setTimeout(()=>{container.hidden=false;},180);
container.lang=t('zh-CN','en');
const names=t(['核对安装环境','建立项目存储','设置工作台与素材库','搭建分镜与画布','配置写作与项目交接','接入图片与视频生成','核对视频时长与用量','配置续写与智能导演','连接创作助手与剪辑','复核工作台并交付'],
 ['Check installation environment','Set up project storage','Set up the workspace and library','Build storyboards and canvas','Set up writing and handoff','Connect image and video generation','Check video duration and usage','Set up extensions and shot planning','Connect the assistant and editor','Verify and hand over the studio']);
const labels={waiting:t('待开始','Queued'),running:t('进行中','In progress'),done:t('已通过','Passed'),limited:t('受限','Limited'),failed:t('需修复','Needs work'),pending:t('未核实','Unverified')};
const $=s=>root.querySelector(s);
const time=at=>new Date(at).toLocaleTimeString(container.lang,{hour:'2-digit',minute:'2-digit',hour12:false});
$('details').hidden=true;
$('summary').textContent=t('查看进度报告','Progress report');
const notice=t('完整安装可能需要几小时。\n你可以先忙别的，稍后回到这里查看进度。','Setup may take several hours.\nYou can work on other things and check back here later.');
$('#error span').textContent=t('暂时无法同步进度。','Unable to sync progress.');
$('button').textContent=t('重新连接','Reconnect');
$('#task').textContent=t('正在读取安装进度…','Checking installation status…');
if(root.host){
 $('section').hidden=true;
 $('#heading').textContent=t('正在打开工作台…','Opening workspace…');
}

let last,timer,request;
let failures=0;
function identity(data){
 const box=$('#identity');
 box.hidden=!data.build;
 if(box.hidden)return;
 $('#identity span').textContent=t('服务端构建','Server build')+' · v'+data.version;
 $('#identity code').textContent=data.build;
 const count=data.services?.candidates?.length;
 $('#identity div').textContent=Number.isInteger(count)?t(
   '检测到 '+count+' 项候选服务，尚未验证调用。私人工作台支持参考图、视频和续写的手动交接。',
   count+' candidate services detected. Calls are unverified. The private workspace supports manual handoff for reference images, video and extensions.'):'';
}
let submitted=false;
const ownerBox=$('#owner');
function addCopy(value,caption,parent=ownerBox){
 const field=document.createElement('textarea'),copy=document.createElement('button');
 field.readOnly=true;
 field.hidden=true;
 field.value=JSON.stringify(value);
 field.setAttribute('aria-label',caption);
 copy.type='button';
 copy.textContent=caption;
 copy.onclick=async()=>{
   copy.disabled=true;
   let timer;
   try{
     await Promise.race([navigator.clipboard.writeText(field.value),
       new Promise((_,reject)=>{timer=setTimeout(reject,2000);})]);
   }catch{
     field.hidden=false;
     field.focus();
     field.select();
     field.setSelectionRange(0,field.value.length);
     let copied=false;
     try{copied=document.execCommand('copy');}catch{}
     if(!copied){
       copy.disabled=false;
       copy.textContent=t('回执已选中，请按 ⌘C / Ctrl+C 或长按复制','Receipt selected. Press ⌘C / Ctrl+C or touch and hold to copy');
       return;
     }
   }finally{clearTimeout(timer);}
   copy.disabled=false;
   field.hidden=true;
   copy.textContent=t('已复制，请发回 Muse 私聊','Copied. Return to your private Muse chat');
 };
 parent.append(copy,field);
}
const attempted=new Set();
let installing=false;
function enterPrivate(hash){
 trial.enter(hash,t('私人工作台','Private workspace'),t('安装详情','Setup details'),true);
 dispose();
}
function offerPrivate(data){
 const start=document.createElement('button');
 start.type='button';
 start.textContent=t('安装并进入私人工作台','Install and open private workspace');
 const manual=document.createElement('details'),summary=document.createElement('summary');
 summary.textContent=t('逐步验收或试用','Step-by-step verification or trial');
 manual.append(summary,...ownerBox.childNodes);
 ownerBox.replaceChildren(start,manual);
 const install=async()=>{
   if(submitted||installing||document.hidden||ownerBox.hidden||!ownerBox.contains(start)||!request)return;
   submitted=installing=start.disabled=true;
   clearTimeout(timer);
   request.abort();
   const controller=request=new AbortController();
   const signal=controller.signal;
   const deadline=setTimeout(()=>controller.abort(),90000);
   const status=document.createElement('output');
   ownerBox.replaceChildren(status);
   const active=()=>{
     if(signal.aborted||request!==controller||document.hidden||!ownerBox.contains(status))throw Error();
   };
   const step=async(label,operation)=>{
     active();
     status.textContent=label;
     const result=await Promise.race([operation(),cancelled]);
     active();
     return result;
   };
   const cancelled=new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Error()),{once:true}));
   function verify(value){
     if(value?.build!==data.build||value.version!==data.version||value.entryReady!==false||
        value.sample||value.services?.direct?.length!==0)throw Error();
   }
   const readBack=async()=>{
     const value=await step(t('正在核对保存结果…','Checking saved state…'),()=>read(signal));
     verify(value);
     return value;
   };
   try{
     verify(data);
     await step(t('正在自检…','Checking workspace…'),startCheck);
     const check=await readBack(),at=check.checkedAt;
     if(check.phase!=='ownerChecked'||check.canInitialize!==true||!Number.isSafeInteger(at)||at<=0)throw Error();
     const ids=new Set();
     const unique=id=>{
       if(!/^[a-f0-9]{64}$/.test(id)||ids.has(id))throw Error();
       ids.add(id);
     };
     let previous=null,first;
     for(const seq of [1,2]){
       attempted.add(previous);
       await step(t('正在保存记录 ','Saving record ')+seq+' / 2',()=>record(at,previous));
       const result=await readBack(),b=result.bootstrap;
       if(result.phase!=='awaitingConfirmation'||result.privateInstalled||result.recordCount!==seq||
          result.current!==0||result.rows?.length!==10||result.rows.some(r=>r.state==='done')||
          b?.seq!==seq||b.checkedAt!==at||!Number.isSafeInteger(b.startedAt)||b.startedAt<at||
          !/^[a-f0-9]{64}$/.test(b.hash)||b.hash===previous||
          (seq===1?b.confirmedAt!==null:b.startedAt!==first||!Number.isSafeInteger(b.confirmedAt)||b.confirmedAt<first))throw Error();
       unique(b.readId);
       previous=b.hash;
       first=b.startedAt;
     }
     const hash=previous;
     const unused=await step(t('正在核对试用状态…','Checking trial status…'),()=>trial.call(hash,'status',false,signal));
     if(unused?.state!=='unused'||unused.build!==data.build||unused.version!==data.version||
        unused.ledgerHash!==hash||unused.entryReady!==false)throw Error();
     unique(unused.readId);
     attempted.add('private');
     await step(t('正在安装私人工作台…','Installing private workspace…'),()=>trial.call(hash,'install-private',true));
     const saved=await step(t('正在核对私人工作台…','Checking private workspace…'),()=>trial.call(hash,'status',true,signal));
     if(saved?.state!=='private'||saved.build!==data.build||saved.version!==data.version||
        saved.ledgerHash!==hash||saved.entryReady!==false||saved.seq!==0||saved.projects!==0||
        saved.canvases!==0||!/^[a-f0-9]{64}$/.test(saved.digest))throw Error();
     unique(saved.readId);
     enterPrivate(hash);
   }catch{
     if(request===controller){
       status.textContent=t('安装尚未确认，请重开核对已保存的步骤。不要重复提交。','Setup unconfirmed. Reopen to check saved steps. Do not resubmit.');
       $('#notice').hidden=true;
     }
   }finally{
     clearTimeout(deadline);
     installing=false;
   }
 };
 if(data.privateOnOpen===true&&trial.openOnLoad===true){
   $('#heading').textContent=t('正在准备私人工作台','Getting your workspace ready');
   $('#notice').textContent=t('请保持页面打开。完成后会自动进入工作台。','Keep this page open. Your workspace will open automatically.');
   void install();
 }else start.onclick=install;
}
function addRecord(checkedAt,previous){
 if(!record)return;
 const action=document.createElement('button'),status=document.createElement('output');
 action.type='button';
 action.className='record';
 action.textContent=previous?t('已保存第 1 份回执，确认读回','I saved receipt 1. Confirm readback'):
   t('授权写入首笔安装记录','Authorize first installation record');
 action.disabled=attempted.has(previous);
 action.onclick=async()=>{
   if(ownerBox.hidden||!ownerBox.contains(action)||attempted.has(previous))return;
   attempted.add(previous);
   if(previous)attempted.add('second');
   action.disabled=true;
   status.textContent=t('正在保存，等待读回…','Saving and waiting for readback…');
   let timer;
   try{
     await Promise.race([record(checkedAt,previous),new Promise((_,reject)=>{timer=setTimeout(reject,10000);})]);
   }catch{
     status.textContent=t('提交未确认，仅复读。请勿重复提交。','Submission unconfirmed. Readback only. Do not retry.');
   }finally{
     clearTimeout(timer);
     if(request&&ownerBox.contains(action))refresh();
   }
 };
 ownerBox.append(action,status);
}
function addWorkspace(data){
 if(!trial)return;
 const box=document.createElement('div'),hash=data.bootstrap.hash;
 box.className='trial';
 ownerBox.append(box);
 function button(label,act){
   const el=document.createElement('button');
   el.type='button';
   el.textContent=label;
   el.onclick=async()=>{
     if(el.disabled||!ownerBox.contains(el)||ownerBox.hidden)return;
     el.disabled=true;
     try{await act();}
     catch{
       box.replaceChildren(t('未确认，请重开空间只读核对，不要重复提交。','Unconfirmed. Reopen to check. Do not retry.'));
     }
   };
   box.append(el);
   return el;
 }
 if(data.privateInstalled===true){
   box.className='private';
   button(t('进入私人工作台','Open private workspace'),()=>enterPrivate(hash));
   const caption=t('查看私人安装回执','View private receipt');
   const view=button(caption,async()=>{
     // Suspend progress polling while the explicit read computes the workspace digest.
     clearTimeout(timer);
     timer=undefined;
     request.abort();
     const controller=request=new AbortController();
     view.textContent=t('正在读取私人回执…','Reading private receipt…');
     try{
       const state=await trial.call(hash,'status',true,controller.signal);
       controller.signal.throwIfAborted();
       if(!ownerBox.contains(box)||state?.state!=='private'||state.build!==data.build||state.version!==data.version||
          state.ledgerHash!==hash||state.entryReady!==false||!/^[a-f0-9]{64}$/.test(state.readId)||
          !/^[a-f0-9]{64}$/.test(state.digest)||![state.seq,state.projects,state.canvases].every(v=>Number.isSafeInteger(v)&&v>=0))throw Error();
       box.append(document.createElement('br'),t('项目 ','Projects ')+state.projects+t(' · 画布 ',' · Canvases ')+state.canvases);
       addCopy(state,t('复制私人回执','Copy private receipt'),box);
     }catch(error){
       view.disabled=false;
       if(request===controller&&!document.hidden)paused(error);
     }finally{
       view.textContent=caption;
       schedule(controller);
     }
   });
   view.className='record';
   return;
 }
 async function status(){
   const value=await trial.call(hash,'status');
   if(value?.build!==data.build||value.ledgerHash!==hash||value.entryReady!==false||
      !['unused','active','expired','sealed'].includes(value.state))throw Error();
   return value;
 }
 async function update(){
   const state=await status();
   if(!ownerBox.contains(box))return;
   box.replaceChildren();
   if(state.state==='unused'){
     const label=document.createElement('label'),agree=document.createElement('input');
     agree.type='checkbox';
     label.append(agree,t('我已保存重开回执，同意用虚构数据试用一次。试用记录单独保存，不会交付或调用生成服务。',
       'I saved the reopened receipt and agree to one trial with fictional data. Separate storage, no delivery or generation.'));
     box.append(label);
     const start=button(t('开启 60 分钟私有试用','Start 60-minute private trial'),async()=>{
       if(!agree.checked||attempted.has('trial'))return;
       attempted.add('trial');
       agree.disabled=true;
       await trial.call(hash,'start-60m');
       await update();
     });
     start.disabled=true;
     agree.onchange=()=>{start.disabled=!agree.checked||attempted.has('trial');};
     return;
   }
   const end=time(state.until*1000);
   const live=state.state==='active';
   box.append(live?t('私有试用至 ','Trial until ')+end:state.state==='sealed'?t('试用已封存','Trial sealed'):t('试用已到期','Trial expired'),
     t(' · 项目 ',' · Projects ')+state.projects+t(' · 画布 ',' · Canvases ')+state.canvases);
   if(live)button(t('进入试用工作台','Open trial workspace'),async()=>{
     const fresh=await status();
     if(fresh.state!=='active'||!ownerBox.contains(box)||ownerBox.hidden)throw Error();
     trial.enter(hash,t('试用至 '+end+' · 仅限虚构数据','Trial until '+end+' · Test data only'),t('返回安装页','Back to setup'));
     dispose();
   });
   addCopy(state,t('复制试用回执','Copy trial receipt'),box);
   if(state.state!=='sealed')button(t('永久封存试用','Seal trial permanently'),async()=>{
     if(attempted.has('seal'))return;
     attempted.add('seal');
     await trial.call(hash,'seal');
     await update();
   }).className='record';
 }
 const setup=button(t('安装私人工作台','Set up private workspace'),async()=>{
   const state=await status();
   if(!ownerBox.contains(box))return;
   if(state.state==='active'||state.state==='expired'){
     await update();
     box.append(t('请先封存试用，再重开空间安装。','Seal the trial and reopen before installing.'));
     return;
   }
   box.replaceChildren();
   const label=document.createElement('label'),agree=document.createElement('input');
   agree.type='checkbox';
   label.append(agree,t('我选择将此空间固定为私人工作台。项目长期保存在这里，试用数据不会转入。此空间不转为平台交付，生成须单独确认。',
     'Keep this space private. Projects persist here. Trial data stays separate. This space cannot switch to platform delivery. Each generation requires confirmation.'));
   box.append(label);
   const confirm=button(t('确认私人安装','Confirm private installation'),async()=>{
     if(!agree.checked||attempted.has('private'))return;
     attempted.add('private');
     agree.disabled=true;
     let timeout;
     try{
       await Promise.race([trial.call(hash,'install-private',true),
         new Promise((_,reject)=>{timeout=setTimeout(reject,10000);})]);
     }finally{
       clearTimeout(timeout);
       if(request&&ownerBox.contains(box))refresh();
     }
   });
   confirm.disabled=true;
   agree.onchange=()=>{confirm.disabled=!agree.checked||attempted.has('private');};
 });
 setup.disabled=attempted.has('private');
 button(t('查看私有试用','Review private trial'),update).className='secondary';
}
function showLedger(data){
 const b=data.bootstrap;
 if(![1,2].includes(b.seq)||data.recordCount!==b.seq||data.phase!=='awaitingConfirmation'||
    data.entryReady!==false||!Number.isSafeInteger(b.checkedAt)||!/^[a-f0-9]{64}$/.test(b.hash)||
    !/^[a-f0-9]{64}$/.test(b.readId)||data.current!==0||data.rows.some(r=>r.state==='done'))throw Error();
 ownerBox.hidden=false;
 $('main').classList.add('check');
 $('#heading').textContent=b.seq===1?t('已读回首笔记录','First record retrieved'):t('安装记录已核对','Installation records checked');
 $('#task').textContent=t('等待安装者同步验收结果','Waiting for installer review');
 $('#notice').hidden=false;
 $('#notice').textContent=b.seq===1?t('先复制第 1 份回执。确认后仅追加一条读回记录。','Copy receipt 1 first. Confirm to append one readback record.'):
   !attempted.has('second')?t('核对标签和记录时间，复制这次读回的回执。','Check the build and time, then copy this readback.'):
   t('复制回执，关闭并重开空间，再复制一次。','Copy the receipt. Close and reopen this space, then copy again.');
 const installed=data.privateInstalled===true;
 if(installed){
   if(b.seq!==2||data.sample||!Number.isSafeInteger(b.startedAt)||b.startedAt<b.checkedAt||
      !Number.isSafeInteger(b.confirmedAt)||b.confirmedAt<b.startedAt||b.checkedAt<=0)throw Error();
   $('section').hidden=true;
   $('summary').textContent=t('平台验收详情（不影响私人使用）','Platform checks · optional for private use');
   $('#heading').textContent=t('私人工作台已安装','Private workspace installed');
   $('#task').textContent=t('平台验收进度','Platform verification');
   $('#notice').textContent=t('仅所有者可用。项目保存在此空间。画布按宿主能力逐次确认生成。','Owner access only. Projects stay here. Confirm each supported generation on the canvas.');
 }
 if(ownerBox.dataset.private===String(installed)&&ownerBox.dataset.hash===b.hash&&ownerBox.dataset.services===JSON.stringify(data.services))return;
 ownerBox.dataset.services=JSON.stringify(data.services);
 ownerBox.replaceChildren();
 ownerBox.dataset.hash=b.hash;
 ownerBox.dataset.private=String(installed);
 if(installed){addWorkspace(data);return;}
 const facts=document.createElement('div');
 facts.textContent=t('工作台仍关闭 · 记录 ','Workspace closed · Record ')+b.seq+' / 2 · '+time(data.rows[0].at);
 ownerBox.append(facts);
 const reopened=b.seq===2&&!attempted.has('second');
 addCopy(data,reopened?t('复制重开回执','Copy reopened receipt'):t('复制安装回执 ','Copy installation receipt ')+b.seq);
 if(reopened)addWorkspace(data);
 if(b.seq===1)addRecord(b.checkedAt,b.hash);
}
function showOwner(data){
 const checked=data.phase==='ownerChecked';
 const {candidates,manual,direct}=data.services;
 if(![candidates,manual,direct].every(Array.isArray)||direct.length||
    (checked&&(!Number.isSafeInteger(data.checkedAt)||data.checkedAt<=0)))throw Error();
 $('main').classList.add('check');
 $('section').hidden=true;
 ownerBox.hidden=false;
 $('#heading').textContent=checked?t('已读回自检记录','Self-check verified'):t('安装自检','Setup check');
 $('#notice').textContent=checked?t('请关闭并重开这个空间，核对下方记录。\n正式安装待验证，工作台仍关闭。',
   'Reopen this space and compare the record below.\nInstallation is pending. The workspace remains closed.'):
   t('已核对所有者和目标空间。自检只保存一条记录，\n不调用生成服务，也不会开放工作台。',
   'Owner and space verified. This saves one record without running services or opening the studio.');
 $('#notice').hidden=false;
 if(checked){
   const snapshot=JSON.stringify([data.checkedAt,candidates,manual]);
   if(ownerBox.dataset.checked===snapshot)return;
   ownerBox.dataset.checked=snapshot;
   const facts=document.createElement('div');
   facts.textContent=t('所有者与目标已核对 · 自检记录已读回','Owner and target verified · Record retrieved')+
     '\n'+t('记录时间 ','Saved ')+new Date(data.checkedAt*1000).toLocaleString(container.lang)+
     '\n'+t('当前候选 ','Candidates ')+candidates.length+t(' 项 · 已启用直连 0 项',' · Direct services enabled 0');
   ownerBox.replaceChildren(facts);
   addCopy({version:data.version,build:data.build,phase:data.phase,checkedAt:data.checkedAt,
     candidates,manual,direct,entryReady:false},t('复制自检回执','Copy check receipt'));
   if(data.canInitialize)addRecord(data.checkedAt,null);
   return;
 }
 const quick=record&&trial&&startCheck&&!submitted&&data.phase==='awaitingSync'&&data.ownerCheckAvailable===true;
 if(quick){
   $('#heading').textContent=t('安装私人工作台','Set up private workspace');
   $('#notice').textContent=t('请核对下方构建标签。点击后自动自检并保存两笔记录。此空间将固定为私人模式，不能转为平台交付。项目长期保留，安装不触发生成。',
     'Check the build below. Installation runs a check and saves two records. This space stays private and cannot switch to platform delivery. Projects persist. Installation never starts generation.');
 }
 if(ownerBox.childElementCount)return;
 const label=document.createElement('label'),agree=document.createElement('input');
 const start=document.createElement('button'),status=document.createElement('output');
 agree.type='checkbox';
 label.append(agree,t('同意在当前私有空间保存自检记录','Save one check record in this private space'));
 start.type='button';
 start.textContent=t('开始安装自检','Run setup check');
 start.disabled=true;
 agree.onchange=()=>{start.disabled=submitted||!agree.checked;};
 start.onclick=async()=>{
   if(submitted||!agree.checked||ownerBox.hidden||!ownerBox.contains(start))return;
   const quick=ownerBox.querySelector(':scope > button');
   if(quick)quick.disabled=true;
   submitted=start.disabled=agree.disabled=true;
   status.textContent=t('正在保存，等待读回…','Saving and waiting for readback…');
   let timeout;
   try{
     await Promise.race([startCheck(),new Promise((_,reject)=>{timeout=setTimeout(reject,10000);})]);
     status.textContent=t('已提交，等待读回。','Submitted, waiting for readback.');
   }catch{
     status.textContent=t('提交未确认，仅复读。请勿重复启动。','Submission unconfirmed. Readback only. Do not retry.');
   }finally{
     clearTimeout(timeout);
     if(request&&ownerBox.contains(start))refresh();
   }
 };
 ownerBox.append(label,start,status);
 if(quick)offerPrivate(data);
}
function hideOwner(){
 ownerBox.hidden=true;
 $('main').classList.remove('check');
 $('section').hidden=false;
}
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
 $('#notice').textContent=notice;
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
 if(installing){if(document.hidden)request?.abort();return;}
 clearTimeout(timer);
 timer=undefined;
 request?.abort();
 if(document.hidden)return;
 const controller=request=new AbortController();
 const recovering=!!root.host&&!$('#error').hidden;
 const timeout=setTimeout(()=>controller.abort(),recovering?31000:8000);
 try{
   const signal=controller.signal;
   const data=await Promise.race([read(signal,recovering),new Promise((_,fail)=>
     signal.addEventListener('abort',()=>fail(signal.reason),{once:true}))]);
   if(request!==controller||document.hidden)return;
   signal.throwIfAborted();
   if(ownerBox.dataset.checked&&data.phase==='awaitingSync')throw Error();
   if(data.privateInstalled===true&&(!data.bootstrap||!record||!trial))throw Error();
   if(data.privateOnOpen===true&&(data.phase!=='awaitingSync'||data.ownerCheckAvailable!==true||
      data.sample||data.bootstrap||data.privateInstalled||data.entryReady!==false))throw Error();
   if(root.host&&startCheck&&!last&&data.entryReady===false&&
     ((data.phase==='awaitingSync'&&data.ownerCheckAvailable===true)||data.phase==='ownerChecked')){
     showOwner(data);
     identity(data);
     $('#error').hidden=true;
     container.hidden=false;
     return;
   }
   if(last?.bootstrap&&data.bootstrap&&(data.bootstrap.seq<last.bootstrap.seq||
     (data.bootstrap.seq===last.bootstrap.seq&&data.bootstrap.hash!==last.bootstrap.hash)))throw Error();
   hideOwner();
   if(root.host&&data.phase==='awaitingSync'&&data.entryReady===false&&!last){
     identity(data);
     $('#heading').textContent=t('等待首次同步','Waiting for the first update');
     $('#task').textContent=t('安装账本为空','No installation records yet');
     $('#notice').textContent=t('已连接安装服务。安装者同步后，进度会自动更新。','Connected. Progress will appear when the installer syncs.');
     $('#notice').hidden=false;
     $('#error').hidden=true;
     container.hidden=false;
     return;
   }
   if(!$('#error').hidden||JSON.stringify(last)!==JSON.stringify(data))render(data);
   if(root.host&&record&&data.bootstrap){
     showLedger(data);
     if(data.privateInstalled===true&&trial?.openOnLoad===true&&!last&&!submitted&&!attempted.size){
       enterPrivate(data.bootstrap.hash);
       return;
     }
   }else if(ownerBox.childElementCount)ownerBox.replaceChildren();
   identity(data);
   $('details').hidden=false;
   last=data;
   $('#error').hidden=true;
   const complete=data.current===-1;
   const partial=data.partialApproved===true&&data.rows[9].state==='done'&&
     data.rows.every(r=>r.state==='done'||r.state==='limited');
   if(enter&&data.entryReady===true&&!data.sample&&(complete||partial)&&data.phase==='ready'){
     if(enter()===false){
       // A trial transport belongs to this document. Never reuse it for live data.
       $('main').classList.remove('busy');
       $('#heading').textContent=partial?t('受限安装已确认','Limited setup approved'):t('安装已确认','Setup approved');
       $('#task').textContent=t('正式工作台已就绪','Workspace ready');
       $('#notice').textContent=t('请关闭并重开这个空间，进入正式工作台。试用项目仍单独保存。',
         'Close and reopen this space to enter the workspace. Trial projects stay separate.');
       $('#notice').hidden=false;
       container.hidden=false;
     }
     dispose();
   }else if(root.host)container.hidden=false;
 }catch(error){
   if(request===controller&&!document.hidden)paused(error);
 }finally{
   clearTimeout(timeout);
   schedule(controller);
 }
}
function paused(error){
 if(root.host)container.hidden=false;
 if(root.host){
   const status=Number(error?.status);
   const reason=Number.isInteger(status)&&status>=400&&status<=599?String(status):
     request?.signal.aborted||error?.name==='TimeoutError'?t('超时','Timeout'):t('未确认','Unconfirmed');
   failures++;
   $('#error span').textContent=t('第 '+failures+' 次读取失败（'+reason+'），将自动重连。','Read '+failures+' failed ('+reason+'). Reconnecting automatically.');
 }
 hideOwner();
 if(!last||last.privateInstalled)$('section').hidden=true;
 $('main').classList.remove('busy');
 $('#task').textContent=last?t('上次同步的进度','Last synced progress'):t('尚未收到安装进度','No installation updates yet');
 $('#heading').textContent=t('进度同步中断','Progress updates paused');
 if(last?.privateInstalled)$('#heading').textContent=t('正在重连私人工作台','Reconnecting to your workspace');
 $('#notice').hidden=true;
 $('#identity').hidden=true;
 $('#error').hidden=false;
}
function schedule(controller){
 if(request!==controller||document.hidden)return;
 if($('#error').hidden)failures=0;
 timer=setTimeout(refresh,!$('#error').hidden||last?.current===-1?10000:last?.privateInstalled?45000:4000);
}
function wake(){
 // Ignore simultaneous focus/pageshow/online events during a read or receipt.
 if(timer!==undefined&&!document.hidden&&!installing&&!$('#error').hidden)refresh();
}
function dispose(){
 clearTimeout(reveal);
 clearTimeout(timer);
 const pending=request;
 request=null;
 pending?.abort();
 document.removeEventListener('visibilitychange',refresh);
 for(const event of ['online','pageshow','focus'])window.removeEventListener(event,wake);
 $('button').onclick=null;
}
$('button').onclick=refresh;
document.addEventListener('visibilitychange',refresh);
if(root.host)for(const event of ['online','pageshow','focus'])window.addEventListener(event,wake);
refresh();
return dispose;
}
