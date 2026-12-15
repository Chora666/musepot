import { useEffect, useRef, useState } from 'react';
import { t, tParts } from './i18n';
import { api, ApiError, invalidate, useQuery } from './api';
import { Icon, Sheet } from './ui';
import type { CanvasNode, CanvasEdge } from '../shared/model';
import type { MediaIndex } from '../shared/canvasInputs';
import type { EditRequest, EditRecord } from '../shared/editing';
import './editing.css';

export type EditSeed={ids?:string[];prompt?:string;seconds?:number|null;previous?:string};
export function askEdit(canvas:string,seed:EditSeed){
  window.dispatchEvent(new CustomEvent('musepot:edit',{detail:{canvas,seed}}));
}
const refresh=()=>invalidate('/api/t/canvas_nodes','/api/t/canvas_edges');

export function useEdits(nodes:CanvasNode[],canvas:string,open:(s:EditSeed)=>void){
  const running=nodes.filter(n=>n.data.edit?.id===n.id&&n.data.edit.state==='running'&&n.data.edit.stage!=='待核对').map(n=>n.id).join(',');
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

function status(record:EditRecord){
  return record.state==='running'?t(record.stage):record.state==='sample'?t('样片待复核'):
    record.state==='failed'?t('剪辑失败'):t('已完成');
}
export function EditCard({record,open}:{record:EditRecord;open:()=>void}){
  return <div className="nb cut-card">
    <strong>{status(record)}</strong>
    <div>{record.prompt}</div>
    <button className="btn" onPointerDown={e=>e.stopPropagation()} onClick={open}>{t('查看剪辑')}</button>
  </div>;
}

export function EditSheet({canvas,seed,nodes,edges,media,close,created,inspect}:{
  canvas:string;seed:EditSeed;nodes:CanvasNode[];edges:CanvasEdge[];media:MediaIndex;
  close:()=>void;created:(id:string)=>void;inspect:(id:string)=>void;
}){
  const {data:service}=useQuery<{editing?:boolean}>('/api/status');
  const history=nodes.filter(n=>n.data.edit?.id===n.id).sort((a,b)=>b.created_at-a.created_at);
  const previous=history.find(n=>n.id===seed.previous)?.data.edit;
  const output=nodes.find(n=>n.id===previous?.output);
  const videos=nodes.filter(n=>media.available.get(n.id)?.type==='video');
  const [picked,setPicked]=useState(()=>previous?.sources.map(({node,file})=>({node,file}))??
    videos.filter(n=>seed.ids?.includes(n.id)).map(n=>({node:n.id,file:media.available.get(n.id)!.file})));
  const [prompt,setPrompt]=useState(seed.prompt??previous?.prompt??nodes.filter(n=>seed.ids?.includes(n.id)&&n.type==='text').map(n=>n.data.text).join('\n'));
  const [duration,setDuration]=useState(String(seed.seconds??previous?.seconds??''));
  const [optimize,setOptimize]=useState(previous?.optimize??true);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  const [unknown,setUnknown]=useState(false);
  const id=useRef('');
  const valid=picked.every(s=>media.available.get(s.node)?.file===s.file&&!media.available.get(s.node)?.missing);
  const seconds=duration===''?null:Number(duration);
  const badTime=seconds!==null&&(!(seconds>0)||!Number.isSafeInteger(seconds*24));
  const pending=previous?.state==='running';
  const review=previous?.review;
  const problems=review?.revisions.at(-1)?.issues;
  const ids=new Set(picked.map(s=>s.node));
  const neighbors=new Set(edges.flatMap(e=>ids.has(e.from_id)?[e.to_id]:ids.has(e.to_id)?[e.from_id]:[]));
  const extra=videos.filter(n=>neighbors.has(n.id)&&!ids.has(n.id)&&!media.available.get(n.id)?.missing);
  function linked(){
    setPicked([...picked,...extra.map(n=>({node:n.id,file:media.available.get(n.id)!.file}))]);
  }
  async function submit(){
    if(busy)return;
    setBusy(true);setError('');
    try{
      id.current ||= crypto.randomUUID();
      const request:EditRequest={id:id.current,canvas,prompt,seconds,optimize,sources:picked,previous:seed.previous};
      if(unknown)await api('/api/t/canvas_nodes/'+id.current);
      else await api('/api/edits',{body:request});
      refresh();created(id.current);
    }catch(err){
      if(!unknown&&err instanceof ApiError&&err.status===409)setError(t(err.message));
      else {setUnknown(true);setError(t('尚未收到回执，请核对原任务'));}
    }finally{setBusy(false);}
  }
  return <Sheet open onClose={()=>{if(!busy)close();}}>
    <div className="cut-sheet">
      <header><h2>{t('智能剪辑')}</h2><button className="icon-btn" aria-label={t('关闭')} onClick={close} disabled={busy}><Icon name="close"/></button></header>
      {!previous&&history.length>0&&<details className="cut-history">
        <summary>{t('剪辑记录')} · {history.length}</summary>
        <div className="cut-list">{history.map(n=><button key={n.id} onClick={()=>inspect(n.id)}>
          <strong>{tParts(n.title)} · {status(n.data.edit!)}</strong><span>{n.data.edit!.prompt}</span>
        </button>)}</div>
      </details>}
      {previous&&<section className="cut-review">
        <header><strong>{status(previous)}</strong>
          {output&&<button className="btn" onClick={()=>created(output.id)}>{t('定位视频')}</button>}
          {pending&&previous.stage==='待核对'&&<button className="btn" disabled={busy} onClick={async()=>{
            setBusy(true);
            try{await api('/api/edits/'+previous.id+'/check',{body:{}});refresh();}
            catch{setError(t('尚未收到回执，请核对原任务'));}
            finally{setBusy(false);}
          }}>{t('核对原任务')}</button>}
        </header>
        {problems?.map((p,i)=><div key={i}>{p}</div>)}
        {review&&<details><summary>{t('剪辑表与审片记录')}</summary>
          {review.cuts.map((c,i)=><p key={i}>{i+1} · {previous.sources.find(s=>s.node===c.node)?.title} · {c.start}–{c.end} {t('帧')} · {t('叠化')} {c.overlap}<br/>{c.reason}</p>)}
          {review.revisions.map((r,i)=><p key={i}>V{i+1} · {r.action}<br/>{r.issues.join(' · ')} {!r.watched&&t('未完整实播')} {!r.listened&&t('未确认试听')}</p>)}
        </details>}
      </section>}
      <fieldset disabled={busy||unknown||pending}>
        <header><strong>{t('视频素材')} · {picked.length}</strong>
          {extra.length>0&&<button className="btn ghost" onClick={linked}>{t('加入相连视频')}</button>}
        </header>
        <div className="cut-list">
          {!videos.length&&<p>{t('请先在画布导入或生成视频')}</p>}
          {videos.map(n=>{
            const m=media.available.get(n.id)!;
            const on=picked.some(s=>s.node===n.id);
            return <label key={n.id}><input type="checkbox" checked={on} disabled={m.missing&&!on}
              onChange={()=>setPicked(on?picked.filter(s=>s.node!==n.id):[...picked,{node:n.id,file:m.file}])}/>
              <Icon name="video" size={17}/><span>{tParts(n.title)}</span>{m.missing&&t('附件缺失')}</label>;
          })}
        </div>
        {!valid&&<button className="btn" onClick={()=>setPicked([])}>{t('素材已变化，重新选择')}</button>}
        <label className="cut-brief">{t('剪辑要求')}
          <textarea className="textarea" rows={3} value={prompt} maxLength={4000} placeholder={t('描述节奏、画面顺序或想保留的声音')} onChange={e=>setPrompt(e.target.value)}/>
        </label>
        <div className="cut-options">
          <label>{t('成片秒数')}<input className="input" type="number" step="any" min="0" placeholder={t('自动')} value={duration} onChange={e=>setDuration(e.target.value)}/></label>
          <label><input type="checkbox" checked={optimize} onChange={()=>setOptimize(!optimize)}/>{t('自动审片优化')}</label>
        </div>
      </fieldset>
      <footer>
        <span className="muted">{t('仅剪所选视频，原片保留')}</span>
        {!pending&&<button className="btn primary" disabled={busy||(!unknown&&(!service?.editing||badTime||!valid||!picked.length||picked.length>12||!prompt.trim()))} onClick={submit}>
          {unknown?t('核对原任务'):previous?t('剪出新版'):t('确认剪辑')}</button>}
      </footer>
      <div role="status">{error||(badTime?t('请按每秒 24 帧填写整帧时长'):picked.length>12?t('最多选择 12 个视频'):service&&!service.editing?t('当前工作台尚未连接剪辑服务'):'')}</div>
    </div>
  </Sheet>;
}
