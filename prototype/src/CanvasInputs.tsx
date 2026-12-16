import { Picture } from './Media';
import { t, tn, tParts, tMention, displayPrompt } from './i18n';
import { useEffect, useRef, useState } from 'react';
import { api, db, fileUrl, invalidate, q, run, trackInput, uploadFile, useQuery } from './api';
import { flushAll } from './drafts';
import { Dialog, src } from './Takes';
import { Icon, showMenu, type MenuItem } from './ui';
import { number, shotPrompt, shotSeconds, type Ref } from '../shared/studio';
import { canvasInputs, inputOrder, remapMentions, type MediaIndex } from '../shared/canvasInputs';
import type { CanvasEdge, CanvasNode, NodeData, Shot, Take } from '../shared/model';

export async function moveInput(edges:CanvasEdge[], from:number, to:number) {
  if(!edges[from] || !edges[to] || from===to) return;
  const before=edges.map(e=>e.id);
  const after=[...before];
  after.splice(to,0,...after.splice(from,1));
  await saveOrder(edges[from].to_id,before,after);
}

async function saveOrder(id:string,before:string[],after:string[],refs?:Ref[],slots?:number[]){
  if(!await flushAll())return;
  await run(api('/api/canvas/'+id+'/inputs',{body:{before,after,refs,slots}}));
  invalidate('/api/t/canvas_edges','/api/t/canvas_nodes');
}

export function UploadReference({attach,onBusy}:{onBusy:(busy:boolean)=>void;attach:(ref:Ref)=>void}){
  const [uploading,busy]=useState(false);
  const latestAttach=useRef(attach);
  latestAttach.current=attach;
  const input=useRef<HTMLInputElement>(null);
  return <>
    <button className="btn upload-reference" disabled={uploading} aria-label={t('上传参考')} title={t('上传参考')} onClick={()=>input.current?.click()}>
      {uploading?<span className="spinner" aria-hidden="true"/>:<Icon name="plus" size={18}/>}{t('参考')}
    </button>
    <input type="file" hidden ref={input} accept="image/*,video/*" onChange={async e=>{
      const file=e.target.files?.[0];
      e.target.value='';
      if(!file||!(/^(image|video)\//).test(file.type))return;
      const video=file.type.startsWith('video/');
      busy(true);
      onBusy(true);
      const operation=uploadFile(file,file.name).then(saved=>{
        latestAttach.current({file:saved.id,name:file.name,media:video?'video':'image',poster:video?undefined:saved.id,use:video?'视频参考':'图片参考'});
      });
      trackInput(operation);
      await run(operation);
      busy(false);
      onBusy(false);
    }}/>
  </>;
}

export function ReferencePicker({target,byId,media,refs,connect,attach,snapshot}:{
  snapshot?:boolean;
  attach:(ref:Ref)=>void;
  target:string; byId:Map<string,CanvasNode>; media:MediaIndex; refs:Ref[];
  connect:(from:string,to:string)=>Promise<void>;
}) {
  const [open,show]=useState(false);
  const editing=byId.get(target)?.type==='edit';
  const notes=[...byId.values()].filter(n=>n.type==='text'&&n.data.text?.trim()&&!(editing&&n.data.edit));
  const groups=new Map<string,CanvasNode[]>();
  for(const [key,item] of media.available){
    const source=byId.get(key);
    if(!source||item.missing||key===target||(editing&&item.type!=='video'))continue;
    const group=groups.get(item.file)??[];
    group.push(source);
    groups.set(item.file,group);
  }
  return <>
    <button className="icon-btn add-reference" aria-label={t('添加节点参考')} title={t('添加节点参考')} onClick={()=>show(true)}>＠</button>
    {open&&<Dialog title={t('选择节点')} close={()=>show(false)}>
      <section>
        {!groups.size&&!notes.length&&<div className="muted">{t('暂无可用节点')}</div>}
        {notes.map(note=>{
          const selected=refs.some(r=>r.sourceId===note.id||snapshot&&r.text===note.data.text);
          return <button className="v-import" key={note.id} disabled={selected} aria-pressed={selected}
            onClick={()=>{
              show(false);
              if(snapshot)attach({name:note.title,text:note.data.text,use:'文字参考'});
              else void connect(note.id,target);
            }}>
            <Icon name="text"/><span className="grow ellipsis">{tParts(note.title)}</span><Icon name={selected?'check':'plus'}/>
          </button>;
        })}
        {[...groups].map(([file,sources])=>{
        const item=media.available.get(sources[0].id)!;
        const selected=refs.find(r=>r.file===file);
        return <div key={file} className="v-sources">
          {item.poster?<Picture src={fileUrl(item.poster)} alt=""/>:<Icon name={item.type}/>}
          <div className="grow">{sources.map(source=>
            <button className="v-import" key={source.id} disabled={!!selected} aria-pressed={selected?.sourceId===source.id}
              onClick={()=>{
                 show(false);
                 if(snapshot)attach({file:item.file,name:source.title,media:item.type,poster:item.poster,take:item.take,use:item.type==='image'?'图片参考':'视频参考'});
                 else void connect(source.id,target);
               }}>
              <span className="grow ellipsis">{tParts(source.title)}</span>
              <small>{t(item.type==='video'?'视频':'图片')}</small>
              <Icon name={snapshot||media.fixed.has(source.id)?'pin':'link'} size={16}/>
              <span>{t(snapshot||media.fixed.has(source.id)?'固定':'跟随')}</span>
              <Icon name={selected?.sourceId===source.id?'check':'plus'}/>
            </button>
          )}</div>
        </div>;
      })}</section>
    </Dialog>}
  </>;
}

type InputKey=string|number;

export function useInputOrder(node:CanvasNode,incoming:CanvasEdge[],byId:Map<string,CanvasNode>,
  media:MediaIndex,resolved:Ref[],change:(data:NodeData)=>void,snapshot:boolean){
  const [pending,setPending]=useState(false);
  const refs=node.data.refs??[];
  const order=inputOrder(incoming,refs);
  function replace(next:InputKey[]){
    const updated=next.flatMap((key,slot)=>typeof key==='number'?[{...refs[key],slot}]:[]);
    const data={...node.data,refs:updated};
    const after=canvasInputs({...node,data},incoming,byId,media);
    change({refs:updated,prompt:remapMentions(node.data.prompt??'',resolved,after.refs)});
  }
  async function remove(key:InputKey){
    if(pending)return;
    if(typeof key==='number')return replace(order.filter(x=>x!==key));
    setPending(true);
    try{return await db.remove('canvas_edges',key,'已断开参考');}
    finally{setPending(false);}
  }
  async function move(from:number,to:number){
    if(pending||from===to||from<0||to<0||to>=order.length)return;
    const next=[...order];
    next.splice(to,0,...next.splice(from,1));
    if(snapshot)return replace(next);
    setPending(true);
    try{
      await saveOrder(node.id,incoming.map(e=>e.id),next.filter(x=>typeof x==='string'),refs,refs.map((_,i)=>next.indexOf(i)));
    }finally{setPending(false);}
  }
  async function expand(index:number){
    if(pending||!await flushAll())return;
    setPending(true);
    try{
      const result=await run(api<{source:string}>('/api/canvas/'+node.id+'/expand',{body:{index,ref:refs[index]}}));
      invalidate('/api/t/canvas_nodes','/api/t/canvas_edges');
      return result?.source;
    }finally{setPending(false);}
  }
  return {order,move,remove,pending,expand};
}

type InputActions=ReturnType<typeof useInputOrder>;

export function ReferenceRail({refs,keys,actions,insert,focus,target,snapshot}:{
  refs:Ref[];keys:InputKey[];actions:InputActions;insert:(tag:string)=>void;focus:(ids:string[])=>void;target:string;snapshot:boolean
}){
  const {order,pending,move,remove}=actions;
  const rail=useRef<HTMLDivElement>(null);
  const lastCount=useRef(refs.length);
  const gesture=useRef<{x:number;y:number;scroll:number;start:number;version:string;scrolling?:boolean}>();
  const suppress=useRef(false);
  const [drag,setDrag]=useState<{from:number;to:number;offset:number}>();
  const frame=useRef(0);
  useEffect(()=>()=>cancelAnimationFrame(frame.current),[]);
  const version=JSON.stringify([order,keys,refs]);
  useEffect(()=>{
    const list=rail.current;
    if(list&&refs.length>lastCount.current)list.scrollLeft=list.scrollWidth;
    lastCount.current=refs.length;
  },[refs.length]);
  function options(r:Ref,key:InputKey){
    const items:MenuItem[]=[];
    if(r.sourceId)items.push({label:'定位来源',icon:'focus',fn:()=>focus([r.sourceId!])});
    else if(typeof key==='number'&&!snapshot&&!r.missing)items.push({label:'展开为输入卡',icon:'canvas',fn:async()=>{
      const source=await actions.expand(key);
      if(source)focus([target,source]);
    }});
    if(r.mention){
      const tag=tMention(r.mention);
      items.push({label:t('插入 {name}',{name:tag}),icon:'text',fn:()=>insert(tag)});
    }
    items.push({label:'移除',icon:'close',danger:true,fn:()=>remove(key)});
    return items;
  }
  function show(e:React.MouseEvent,items:MenuItem[]){
    const box=e.currentTarget.closest('.rail-cell')!.getBoundingClientRect();
    const above=box.top-items.length*44-16;
    showMenu({clientX:box.left,clientY:above>=8?above:box.bottom+6},items);
  }
  function cancel(){
    cancelAnimationFrame(frame.current);
    gesture.current=undefined;
    setDrag(undefined);
  }
  function destination(e:React.PointerEvent){
    const list=rail.current!;
    const box=list.getBoundingClientRect();
    if(e.clientY<box.top-18||e.clientY>box.bottom+18)return -1;
    const first=list.children[0].getBoundingClientRect();
    const step=list.children[1].getBoundingClientRect().left-first.left;
    return Math.max(0,Math.min(keys.length-1,Math.floor((e.clientX-first.left)/step)));
  }
  function follow(e:React.PointerEvent,i:number){
    const g=gesture.current,list=rail.current;
    if(!g||!list)return;
    const box=list.getBoundingClientRect();
    const previous=list.scrollLeft;
    const to=destination(e);
    if(to>=0){
      if(e.clientX<box.left+16)list.scrollLeft-=6;
      if(e.clientX>box.right-16)list.scrollLeft+=6;
    }
    const cell=list.children[i].getBoundingClientRect();
    const offset=Math.max(box.left-cell.left,Math.min(box.right-cell.right,e.clientX-g.x+list.scrollLeft-g.scroll));
    setDrag({from:i,to,offset});
    if(previous!==list.scrollLeft)frame.current=requestAnimationFrame(()=>follow(e,i));
  }
  function reorder(i:number,to:number){
    if(to>=0&&to<keys.length)void move(order.indexOf(keys[i]),order.indexOf(keys[to]));
  }
  return <div className="rail-items" ref={rail} onKeyDown={e=>{
    if(e.key==='Escape'&&gesture.current){e.stopPropagation();suppress.current=true;cancel();}
    if(e.key==='Backspace'||e.key==='Delete')e.stopPropagation();
  }}>
    {refs.map((r,i)=>{
      const key=keys[i];
      const items=options(r,key);
      const name=r.sourceId||r.shot?tParts(r.name):r.name;
      const label=r.mention?tMention(r.mention):name;
      const mark=drag?.from===i?' dragging':drag?.to===i?(drag.from>i?' before':' after'):'';
      return <div key={typeof key+key} className={'rail-cell'+mark}>
        <button type="button" className={'rail-item'+(r.mention?' numbered':'')+(r.missing?' missing':'')}
          style={drag?.from===i?{transform:'translateX('+drag.offset+'px)'}:undefined}
          title={name+' · '+tParts(r.use)} aria-label={t('设置 {name}', {name})} aria-haspopup="true"
          onContextMenu={e=>{e.preventDefault();if(!pending)show(e,items);}}
          onPointerDown={e=>{
            if(!e.isPrimary||e.button!==0)return;
            suppress.current=false;
            if(pending||refs.length<2)return;
            e.currentTarget.focus({preventScroll:true});
            e.currentTarget.setPointerCapture(e.pointerId);
            gesture.current={x:e.clientX,y:e.clientY,scroll:rail.current!.scrollLeft,start:e.timeStamp,version};
          }}
          onPointerMove={e=>{
            const g=gesture.current,list=rail.current!;
            if(!g||!e.currentTarget.hasPointerCapture(e.pointerId))return;
            if(!suppress.current&&Math.hypot(e.clientX-g.x,e.clientY-g.y)<5)return;
            suppress.current=true;
            if(g.version!==version)return cancel();
            g.scrolling??=e.pointerType==='touch'&&list.scrollWidth>list.clientWidth&&e.timeStamp-g.start<220;
            if(g.scrolling){list.scrollLeft=g.scroll+g.x-e.clientX;return;}
            cancelAnimationFrame(frame.current);
            follow(e,i);
          }}
          onPointerUp={e=>{
            if(gesture.current?.scrolling===false&&gesture.current.version===version)reorder(i,destination(e));
            cancel();
          }}
          onLostPointerCapture={cancel}
          onKeyDown={e=>{
            if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
              e.preventDefault();reorder(i,i+(e.key==='ArrowLeft'?-1:1));
            }
          }}
          onClick={e=>{
            if(e.detail&&suppress.current)return;
            if(!pending)show(e,items);
          }}>
          {r.poster?<Picture src={fileUrl(r.poster)} draggable={false} alt=""/>:<Icon name={r.media??'text'} size={21}/>}
          <span>{label}</span>
        </button>
        <button className="rail-remove" title={t('移除 {name}', { name })} aria-label={t('移除参考 {name}', { name: label })}
          disabled={pending} onClick={()=>remove(key)}><Icon name="close" size={15}/></button>
      </div>;
    })}
  </div>;
}

export function ShotImport({project,data,refs,takes,apply}:{
  project:string;data:NodeData;refs:Ref[];takes:Take[];apply:(data:NodeData)=>void
}) {
  const [open,show]=useState(false);
  const [selected,select]=useState<Shot>();
  const {data:shots}=useQuery<Shot[]>(open?q('shots',{project_id:project}):null);
  const rows=[...(shots??[])].sort((a,b)=>a.sort-b.sort);
  const prompt=selected?shotPrompt(selected):'';
  const duration=selected?shotSeconds(selected)??undefined:undefined;
  const diffText=prompt!==(data.prompt||'');
  const diffTime=duration!==data.params?.duration;
  function close(){show(false);select(undefined);}
  function commit(){
    if(diffText||diffTime)apply({prompt,params:{...data.params,duration}});
    close();
  }
  const time=(n?:number)=>n==null?t('自动'):tn('{n} 秒',n);
  return <>
    <button className="icon-btn" title={t('从分镜导入提示词')} aria-label={t('从分镜导入提示词')} onClick={()=>show(true)}><Icon name="folder" size={18}/></button>
    {open&&<Dialog title={selected?t('导入')+' · '+tParts(number(rows.findIndex(s=>s.id===selected.id))):t('选择分镜')} close={close}>
      <section>
        {!selected?rows.map((s,i)=>{
          const cover=takes.find(t=>t.id===s.chosen);
          return <button key={s.id} className="v-import" onClick={()=>select(s)}>
            {cover?<Picture src={src(cover)} alt=""/>:<Icon name="text"/>}
            <b>{tParts(number(i))}</b><span className="grow ellipsis">{shotPrompt(s)}</span>
          </button>;
        }):<>
          {diffText&&<div className="v-diff"><small>{t('画布')}</small><div className="v-copy">{displayPrompt(data.prompt||'—',refs)}</div><small>{t('分镜')}</small><div className="v-copy">{prompt||'—'}</div></div>}
          {diffTime&&<p>{t('目标时长')}　{time(data.params?.duration)} → {time(duration)}</p>}
          {!diffTime&&!diffText&&<div className="v-line"><Icon name="check"/>{t('内容一致')}</div>}
        </>}
        {shots&&!shots.length&&<div className="muted">{t('项目还没有分镜')}</div>}
      </section>
      {selected&&<footer><button className="btn" onClick={()=>select(undefined)}>{t('返回')}</button>
        <button className="btn primary" onClick={commit}>{t(diffText||diffTime?'应用更改':'完成')}</button></footer>}
    </Dialog>}
  </>;
}
