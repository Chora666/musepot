import { useState } from 'react';
import { getLang, t } from './i18n';
import { getHash, nav } from './router';
import { api, invalidate } from './api';
import { flushAll, pendingFields } from './drafts';
import { toast } from './ui-store';
import { editLabels } from '../shared/editing';
import type { ChatMessage } from '../shared/model';
import type { LocationInfo, Context, Target, Preview } from '../shared/workspaceAgent';

const tabs=['overview','story','script','outline','board','bible','canvases'];
let lastField:HTMLElement|null=null;
document.addEventListener('focusin',event=>{
  if(event.target instanceof HTMLElement&&event.target.matches('[data-field]'))lastField=event.target;
});

// 只在发送时采样当前编辑器。不要复制整个 DOM、隐藏草稿、未选中的卡或已移除的引用。
export function captureLocation([section,id,tab]:string[],query:URLSearchParams,selected:string[]):LocationInfo {
  const page=section==='projects'&&id?
    tab==='script'&&query.get('mode')==='shots'?'shots':tabs.includes(tab)?tab:'project':
    section==='canvas'&&!id?'canvases':['projects','library','ideas','canvas'].includes(section)?section:'home';
  const c:LocationInfo={page:page as LocationInfo['page'],lang:getLang(),buttons:[]};
  if(section==='projects'&&id)c.projectId=id;
  if(page==='library')c.assetId=query.get('sel')||undefined;
  const field=lastField?.isConnected?lastField:undefined;
  const draft=(key:string,value:unknown)=>{
    if(typeof value==='string')c.draft={field:key,excerpt:value.slice(0,500),truncated:value.length>500};
  };
  if(page==='library'&&c.assetId){
    const patch=pendingFields('assets',c.assetId);
    if(patch)draft(patch.body!==undefined?'body':'title',patch.body??patch.title);
  }
  if(page==='canvas'){
    c.canvasId=id;
    if(selected.length===1){
      const data=pendingFields('canvas_nodes',selected[0])?.data as {text?:string;prompt?:string;editDraft?:{prompt:string}}|undefined;
      if(data)draft('composer',data.editDraft?.prompt??data.text??data.prompt);
    }
  }else if(page==='shots'||page==='outline'||page==='script'){
    const row=page==='shots'?document.querySelector<HTMLElement>('.v-shot.current'):field?.closest<HTMLElement>('[data-row]');
    c.rowId=row?.dataset.row;
    if(page==='shots')c.sceneId=query.get('scene')||undefined;
    if(c.rowId){
      const patch=pendingFields(page==='shots'?'shots':page==='outline'?'outline_nodes':'script_elements',c.rowId);
      const key=field&&row?.contains(field)?field.dataset.field:page==='shots'?'visual':undefined;
      if(key)draft(key,patch?.[key]);
    }
  }else if(page==='story')draft('story',pendingFields('projects',id)?.story);
  else if(page==='overview'&&field?.dataset.field){
    const overview=pendingFields('projects',id)?.overview as Record<string,string>|undefined;
    draft(field.dataset.field,overview?.[field.dataset.field]);
  }
  const dialog=document.querySelector('dialog[open], [role=dialog]');
  if(dialog)c.dialog=(dialog.getAttribute('aria-label')||dialog.querySelector('h2,.h2')?.textContent||'dialog').trim().slice(0,64);
  for(const b of document.querySelectorAll<HTMLButtonElement>('button[data-agent-action]')){
    if(!b.getClientRects().length||c.buttons.length===8)continue;
    c.buttons.push({key:b.dataset.agentAction!,enabled:!b.disabled,reason:b.disabled?b.dataset.reason||'unavailable':''});
  }
  return c;
}

const markers={longVideo:'[data-agent-action=longVideo]',add:'.canvas-add',links:'[data-agent-action=links]',submit:'.run-generation',
  projectMenu:'[data-agent-action=projectMenu]',shotGenerate:'[data-agent-action=shotGenerate]'};

function showTarget(c:Context,target:Target,locate:(canvas:string|undefined,id:string)=>void){
  const {page,nodeId,highlight}=target;
  const base='/projects/'+encodeURIComponent(c.projectId??'');
  if(page==='canvas'&&nodeId)locate(c.canvasId,nodeId);
  else nav(page==='home'?'/':page==='projects'||page==='library'||page==='ideas'?'/'+page:
    page==='canvas'?'/canvas/'+encodeURIComponent(c.canvasId??''):page==='project'?base:
    page==='shots'?base+'/script?mode=shots'+(c.rowId&&c.page==='shots'?'&at='+encodeURIComponent(c.rowId):''):base+'/'+page);
  if(!highlight||!Object.hasOwn(markers,highlight))return;
  let tries=0;
  function find(){
    const el=document.querySelector<HTMLElement>(markers[highlight!]);
    if(el?.getClientRects().length){
      el.scrollIntoView({block:'nearest'});
      el.classList.add('agent-highlight');
      setTimeout(()=>el.classList.remove('agent-highlight'),2600);
    }else if(++tries<20)setTimeout(find,100);
    else toast(t('当前页面没有此入口'));
  }
  setTimeout(find,60);
}

function changes({plan:p,labels,skipped,order}:Preview){
  const names=(order??Object.keys(labels)).map(id=>labels[id]);
  if(p.kind==='shots')return p.visuals;
  if(p.kind==='rename')return [t('重命名')+' → '+p.title];
  if(p.kind==='cards')return p.cards.map(n=>[
    ...n.inputs.map(id=>labels[id]),t(({text:'文本',image:'图片',video:'视频',edit:'剪辑'})[n.type])+' · '+n.title
  ].join(' → ')+'\n'+n.text);
  if(p.kind==='attach')return [p.nodeId
    ?t('将「{name}」加入已有节点',{name:labels[p.fileId]})+' · '+labels[p.nodeId]
    :t('新建节点')+' · '+p.title+' · '+labels[p.fileId]];
  if(p.kind==='roughCut')return [t('新建画布')+' · '+p.title,...names,
    ...(skipped?[t('跳过 {n} 镜（无匹配素材）',{n:skipped})]:[]),
    t(p.template?editLabels[p.template]:'剪辑草稿')+' · '+(p.seconds===null?t('自动'):p.seconds+' s')+'\n'+p.prompt];
  return [(p.kind==='connect'?t('连接'):t('断开连线'))+' · '+names.join(' → ')];
}

export function AgentActions({message,context:c,locate,close}:{
  message:ChatMessage;context:Context;locate:(canvas:string|undefined,id:string)=>void;close:()=>void;
}){
  const [busy,setBusy]=useState(false);
  const {target,preview:p}=message.reply??{};
  async function decide(){
    if(!p||busy)return;
    setBusy(true);
    try{
      if(!await flushAll())return;
      await api('/api/chat/'+message.id+'/plan',{body:{decision:p.state==='applied'?'undo':'apply',token:p.token}});
      invalidate('/api/t/messages','/api/t/projects','/api/t/shots','/api/t/canvas','/api/trash');
      if(p.state==='applied'&&p.plan.kind==='roughCut'&&getHash().split('?')[0]==='/canvas/'+p.result?.canvasId)nav('/projects/'+c.projectId);
    }catch(e){toast(t((e as Error).message),'err');}
    finally{setBusy(false);}
  }
  if(!p&&!target)return null;
  return <div className="agent-plan">
    <strong>{[c.project,c.canvas].filter(Boolean).join(' · ')||t('工作台')}</strong>
    {target&&<button className="btn" onClick={()=>{close();showTarget(c,target,locate);}}>{t('带我去看')}</button>}
    {p&&<>
      <ol>{changes(p).map((text,i)=><li key={i}>{text}</li>)}</ol>
      {p.state==='undone'?<small>{t('已撤销')}</small>:
        <div className="row wrap">
          {p.state==='applied'&&<><small>{t('已应用')}</small>
            <button className="btn" onClick={()=>{
              close();
              if(p.result?.nodeId)locate(p.result.canvasId,p.result.nodeId);
              else showTarget(c,{page:p.plan.kind==='shots'?'shots':'project'},locate);
            }}>{t('查看')}</button></>}
          <button disabled={busy} className={'btn '+(p.state==='pending'?'primary':'ghost')} onClick={decide}>
            {p.state==='pending'?t('确认应用'):t('撤销本次操作')}</button>
        </div>}
    </>}
  </div>;
}
