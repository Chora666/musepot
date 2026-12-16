import { Movie } from './Media';
import { useEffect, useState } from 'react';
import { t, tParts } from './i18n';
import { api, ApiError, invalidate, useQuery, inputsSaved, fileUrl, run } from './api';
import { Icon, Sheet } from './ui';
import type { CanvasNode, CanvasEdge } from '../shared/model';
import { useDraft, flushAll } from './drafts';
import { NodeComposer } from './NodeComposer';
import { ReferenceRail, ReferencePicker, useInputOrder } from './CanvasInputs';
import { editInputs, type MediaIndex } from '../shared/canvasInputs';
import type { EditRequest, EditRecord } from '../shared/editing';
import './editing.css';

export type EditSeed={inputs:{id:string;version?:number}[];prompt?:string;seconds?:number|null};
export function askEdit(canvas:string,seed:EditSeed){
  window.dispatchEvent(new CustomEvent('musepot:edit',{detail:{canvas,seed}}));
}
const refresh=()=>invalidate('/api/t/canvas_nodes','/api/t/canvas_edges');

export function useEdits(nodes:CanvasNode[],canvas:string,open:(s:EditSeed)=>void){
  const running=nodes.filter(n=>n.data.edit?.state==='running'&&n.data.edit.stage!=='待核对').map(n=>n.id).join(',');
  useEffect(()=>{
    function receive(event:Event){
      const {detail} = event as CustomEvent<{canvas:string;seed:EditSeed}>;
      if(detail.canvas===canvas)open(detail.seed);
    }
    window.addEventListener('musepot:edit',receive);
    return ()=>window.removeEventListener('musepot:edit',receive);
  },[canvas,open]);
  useEffect(()=>{
    if(!running)return;
    let timer:number,stop=false;
    const poll=async()=>{
      await Promise.allSettled(running.split(',').map(id=>api('/api/edits/'+encodeURIComponent(id)+'/check',{body:{}})));
      if(stop)return;
      refresh();
      timer=window.setTimeout(poll,4000);
    };
    void poll();
    return ()=>{stop=true;clearTimeout(timer);};
  },[running]);
}

export function editStatus(record:EditRecord){
  return record.state==='running'?t(record.stage):record.state==='sample'?t('样片待复核'):
    record.state==='failed'?t('剪辑失败'):t('已完成');
}
export function EditCard({node,open,count}:{node:CanvasNode;open:()=>void;count:number}){
  const [v]=useDraft('canvas_nodes',node);
  if(node.type==='text')return <div className="nb cut-card">
    <strong>{editStatus(node.data.edit!)}</strong><div>{node.data.edit!.prompt}</div>
    <button className="btn" onPointerDown={e=>e.stopPropagation()} onClick={open}>{t('查看剪辑')}</button>
  </div>;
  return <div className="cut-empty">
    <Icon name="cut" size={32}/>
    <strong>{t('剪辑')}</strong>
    <span>{v.data.editDraft?.prompt||(!count?t('连接视频或文本'):t('填写剪辑要求'))}</span>
  </div>;
}

export function EditComposer({node,edges,byId,media,close,heading,history,connect,focus}:{
  node:CanvasNode;edges:CanvasEdge[];byId:Map<string,CanvasNode>;media:MediaIndex;
  close:()=>void;history:()=>void;heading:(children:React.ReactNode)=>React.ReactNode;
  connect:(from:string,to:string)=>Promise<void>;focus:(ids:string[])=>void;
}){
  const [v,set]=useDraft('canvas_nodes',node);
  const draft=v.data.editDraft!;
  const {prompt,duration,optimize}=draft;
  const change=(patch:Partial<typeof draft>)=>set({data:{...v.data,editDraft:{...draft,...patch}}});
  const {incoming,refs,sources,notes,invalid}=editInputs(node.id,edges,byId,media);
  const actions=useInputOrder(node,incoming,byId,media,refs,()=>{},false);
  const [confirm,setConfirm]=useState<EditRequest>();
  const edit=node.data.edit;
  const seconds=duration===''?null:Number(duration);
  const warning=invalid?t('请检查空白文本、缺失或重复的视频'):sources.length>12?t('最多选择 12 个视频'):
    seconds!==null&&(!(seconds>0)||!Number.isSafeInteger(seconds*24))?t('请按每秒 24 帧填写整帧时长'):'';
  async function review(){
    if(!await inputsSaved()||!await flushAll())return;
    setConfirm({id:crypto.randomUUID(),target:node.id,canvas:node.canvas_id,previous:edit?.id,
      sources,notes,prompt:prompt.trim(),seconds,optimize});
  }
  if(edit?.state==='running')return <div className="stack cut-working">
    <div className="between"><strong>{editStatus(edit)}</strong><button className="icon-btn" onClick={close} aria-label={t('关闭')}><Icon name="close"/></button></div>
    <p>{edit.prompt}</p>
    <button className="btn" onClick={history}>{t('剪辑记录')}</button>
    {edit.stage==='待核对'&&<CheckEdit id={node.id}/>}
  </div>;
  return <>
    <NodeComposer heading={heading(<>
      <strong className="cut-title"><Icon name="cut" size={18}/>{t('剪辑')}</strong>
      {edit&&<button className="btn ghost" onClick={history}>{t('剪辑记录')}</button>}
    </>)} close={close} fieldLabel="剪辑要求" value={prompt} change={value=>change({prompt:value.slice(0,4000)})}
      placeholder={t('描述节奏、画面顺序或想保留的声音')}
      rail={<div className="composer-rail">
        <ReferencePicker target={node.id} byId={byId} media={media} refs={refs} connect={connect} attach={()=>{}}/>
        {!refs.length?<span className="muted">{t('连接视频或文本')}</span>:
          <ReferenceRail refs={refs} keys={incoming.map(e=>e.id)} actions={actions} insert={()=>{}} focus={focus} target={node.id} snapshot={false}/>}
      </div>}
      controls={<>
        <label className="composer-duration"><input className="plain duration" type="number" step="any" min="0"
          aria-label={t('成片秒数')} placeholder={t('自动')} value={duration} onChange={e=>change({duration:e.target.value})}/>{t('秒')}</label>
        <label className="cut-opt"><input type="checkbox" checked={optimize} onChange={()=>change({optimize:!optimize})}/>{t('自动审片优化')}</label>
      </>}
      label={edit?t('剪出新版'):t('开始剪辑')} submit={review}
      reason={warning||(!sources.length?'no_video':!prompt.trim()?'no_brief':actions.pending?'saving':'')}
      disabled={!!warning||!sources.length||!prompt.trim()||actions.pending}>
      {warning&&<small role="status">{warning}</small>}
    </NodeComposer>
    {confirm&&<ConfirmEdit request={confirm} byId={byId} close={()=>setConfirm(undefined)}/>}
  </>;
}

function ConfirmEdit({request,byId,close}:{request:EditRequest;byId:Map<string,CanvasNode>;close:()=>void}){
  const {data:service}=useQuery<{editing?:boolean}>('/api/status');
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [unknown,setUnknown]=useState(false);
  async function submit(){
    if(busy)return;
    setBusy(true);setError('');
    try{
      if(unknown){
        const n=await api<CanvasNode>('/api/t/canvas_nodes/'+request.target);
        if(n.data.edit?.id!==request.id)throw Error();
      }else await api('/api/edits',{body:request});
      refresh();close();
    }catch(err){
      if(!unknown&&err instanceof ApiError&&err.status===409){refresh();setError(t(err.message));}
      else {setUnknown(true);setError(t('尚未收到回执，请核对原任务'));}
    }finally{setBusy(false);}
  }
  return <Sheet open onClose={()=>{if(!busy)close();}}>
    <div className="cut-sheet">
      <header><h2>{t('确认剪辑')}</h2><button className="icon-btn" aria-label={t('关闭')} onClick={close} disabled={busy}><Icon name="close"/></button></header>
      <strong>{t('视频素材')} · {request.sources.length}　{request.seconds===null?t('自动'):request.seconds+' '+t('秒')}</strong>
      <div className="cut-list">
        {request.sources.map(({node},i)=><p key={node}>{i+1} · {tParts(byId.get(node)?.title??t('附件缺失'))}</p>)}
        {request.notes.map(({node,text})=><p key={node}><Icon name="text" size={16}/> {text}</p>)}
      </div>
      <div className="cut-prompt">{request.prompt}</div>
      <span>{t('自动审片优化')} · {request.optimize?t('开启'):t('关闭')}</span>
      <footer>
        <span className="muted">{t('仅剪所选视频，原片保留')}</span>
        <button className="btn primary" disabled={busy||(!unknown&&(!service?.editing||!!error))} onClick={submit}>
          {unknown?t('核对原任务'):t('确认剪辑')}</button>
      </footer>
      <div role="status">{error||(service&&!service.editing?t('当前工作台尚未连接剪辑服务'):'')}</div>
    </div>
  </Sheet>;
}

function CheckEdit({id}:{id:string}){
  const [busy,setBusy]=useState(false);
  return <button className="btn" disabled={busy} onClick={async()=>{
    setBusy(true);
    await run(api('/api/edits/'+id+'/check',{body:{}}));refresh();setBusy(false);
  }}>{t('核对原任务')}</button>;
}

export function EditHistory({nodes,selected,locate,close}:{
  nodes:CanvasNode[];selected:string;locate:(id:string)=>void;close:()=>void;
}){
  const entries=nodes.filter(n=>n.data.edit&&(!selected||n.id===selected)).sort((a,b)=>b.updated_at-a.updated_at);
  return <Sheet open onClose={close}>
    <div className="cut-sheet">
      <header><h2>{t('剪辑记录')}</h2><button className="icon-btn" aria-label={t('关闭')} onClick={close}><Icon name="close"/></button></header>
      {entries.map(n=>{
        const versions=[n.data.edit!,...n.data.editHistory??[]];
        return versions.map((item,i)=><details className="cut-review" key={item.id} open={!!selected&&i===0}>
          <summary>{tParts(n.title)} · V{versions.length-i} · {editStatus(item)}</summary>
          <p>{item.prompt}</p>
          {item.notes?.map(note=><p key={note.node}>{note.text}</p>)}
          <header>
            <button className="btn" onClick={()=>locate(item.output??n.id)}>{t(item.output?'定位视频':'定位节点')}</button>
            {item.file&&<a className="btn" href={fileUrl(item.file)+'?download=1'} download>{t('下载')}</a>}
            {item.state==='running'&&item.stage==='待核对'&&<CheckEdit id={n.id}/>}
          </header>
          {item.file&&<Movie controls playsInline preload="none" src={fileUrl(item.file)}/>}
          {item.review&&<details><summary>{t('剪辑表与审片记录')}</summary>
            {item.review.cuts.map((c,i)=><p key={i}>{i+1} · {item.sources.find(s=>s.node===c.node)?.title} · {c.start}–{c.end} {t('帧')} · {t('叠化')} {c.overlap}<br/>{c.reason}</p>)}
            {item.review.revisions.map((r,i)=><p key={i}>V{i+1} · {r.action}<br/>{r.issues.join(' · ')} {!r.watched&&t('未完整实播')} {!r.listened&&t('未确认试听')}</p>)}
          </details>}
        </details>);
      })}
    </div>
  </Sheet>;
}
