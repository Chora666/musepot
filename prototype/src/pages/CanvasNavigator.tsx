import { useEffect, useRef, useState, type PointerEvent, type RefObject } from 'react';
import { Icon, useLocal } from '../ui';
import { t } from '../i18n';
import type { CanvasEdge, CanvasNode, Viewport } from '../../shared/model';
import './navigator.css';

type Props = {
  stage: RefObject<HTMLDivElement | null>;
  nodes: CanvasNode[];
  byId: Map<string,CanvasNode>;
  edges: CanvasEdge[];
  selected: Set<string>;
  vp: Viewport;
  move: (v:Viewport)=>void;
  dragging: (value:boolean)=>void;
  zoom: (factor:number)=>void;
  fit: ()=>void;
};

const phoneQuery = '(max-width:767px), (pointer:coarse) and (max-height:520px)';

export function CanvasNavigator({stage,nodes,byId,edges,selected,vp,move,dragging,zoom,fit}:Props) {
  const root=useRef<HTMLDivElement>(null);
  const [desktopOpen,setDesktopOpen]=useLocal('musepot:navigator',true);
  const [phone,setPhone]=useState(()=>matchMedia(phoneQuery).matches);
  const [temporary,setTemporary]=useState(false);
  const open=phone?temporary:desktopOpen;
  const toggle=phone?setTemporary:setDesktopOpen;
  const [size,measure]=useState({width:0,height:0});
  const pointer=useRef<{id:number;start:Viewport;x:number;y:number;scale:number;left:number;top:number;inside:boolean;moved:boolean}>();

  function cancel(){
    if(!pointer.current)return;
    pointer.current=undefined;
    dragging(false);
  }
  useEffect(()=>{
    const mq=matchMedia(phoneQuery);
    function change(){cancel();setPhone(mq.matches);setTemporary(false);}
    mq.addEventListener('change',change);
    return ()=>mq.removeEventListener('change',change);
  },[]);
  useEffect(()=>{
    if(!open||!stage.current)return;
    const observer=new ResizeObserver(([entry])=>{
      cancel();
      const {width,height}=entry.contentRect;
      measure({width,height});
    });
    observer.observe(stage.current);
    function outside(e:globalThis.PointerEvent){
      if(phone&&!root.current?.contains(e.target as Node)){cancel();setTemporary(false);}
    }
    document.addEventListener('pointerdown',outside,true);
    return ()=>{observer.disconnect();document.removeEventListener('pointerdown',outside,true);};
  },[open,phone,stage]);

  const visible=open?nodes:[];
  const w=size.width/vp.zoom,h=size.height/vp.zoom;
  const x=-vp.x/vp.zoom,y=-vp.y/vp.zoom;
  // Freeze the world-to-map transform during a drag, even beyond the node bounds.
  const start=pointer.current?.start??vp;
  const left=Math.min(-start.x/start.zoom,...visible.map(n=>n.x));
  const top=Math.min(-start.y/start.zoom,...visible.map(n=>n.y));
  const right=Math.max((size.width-start.x)/start.zoom,...visible.map(n=>n.x+n.w));
  const bottom=Math.max((size.height-start.y)/start.zoom,...visible.map(n=>n.y+n.h));
  const span=Math.max(right-left,2*(bottom-top),1)*1.13;
  const ox=(left+right-span)/2,oy=(top+bottom-span/2)/2;

  function begin(e:PointerEvent<SVGSVGElement>){
    if(pointer.current||e.button!==0||!e.isPrimary)return;
    const bounds=e.currentTarget.getBoundingClientRect();
    const scale=span/bounds.width;
    const u=ox+(e.clientX-bounds.left)*scale,v=oy+(e.clientY-bounds.top)*scale;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointer.current={id:e.pointerId,start:vp,x:e.clientX,y:e.clientY,scale,left:u,top:v,
      moved:false,inside:u>=x&&u<=x+w&&v>=y&&v<=y+h};
    dragging(true);
  }
  function locate(e:PointerEvent<SVGSVGElement>,done=false){
    const p=pointer.current;
    if(!p||e.pointerId!==p.id)return;
    const dx=e.clientX-p.x,dy=e.clientY-p.y;
    const drag=p.moved ||= Math.hypot(dx,dy)>3;
    if(!drag&&!done)return;
    const z=p.start.zoom,hold=drag&&p.inside;
    move({zoom:z,
      x:(hold?p.start.x:size.width/2-p.left*z)-dx*p.scale*z,
      y:(hold?p.start.y:size.height/2-p.top*z)-dy*p.scale*z});
    if(done){cancel();setTemporary(false);}
  }
  return <div ref={root} className="canvas-zoom navigator" onKeyDown={e=>{
    if(e.key==='Escape'&&phone&&open){e.stopPropagation();cancel();setTemporary(false);root.current?.querySelector('button')?.focus();}
  }}>
    <button className="icon-btn nav-toggle" aria-label={t('画布导航器')} aria-expanded={open}
      onClick={()=>{cancel();toggle(!open);}}>
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
        <path d="M2 7V2h5m6 0h5v5m0 6v5h-5m-6 0H2v-5M6 7h8v6H6z"/>
      </svg>
    </button>
    {open&&<div className="nav-panel">
      <svg className="nav-map" role="img" aria-label={t('画布缩略图')} viewBox={[ox,oy,span,span/2].join(' ')}
        onPointerDown={begin} onPointerMove={e=>locate(e)} onPointerUp={e=>locate(e,true)}
        onPointerCancel={cancel} onLostPointerCapture={cancel}>
        {edges.map(edge=>{
          const a=byId.get(edge.from_id)!,b=byId.get(edge.to_id)!;
          return <line key={edge.id} x1={a.x+a.w/2} y1={a.y+a.h/2} x2={b.x+b.w/2} y2={b.y+b.h/2}/>;
        })}
        {nodes.map(n=><rect key={n.id} x={n.x} y={n.y} width={n.w} height={n.h}
          className={selected.has(n.id)?'nav-selected':'nav-node'}/>)}
        <rect className="nav-view" x={x} y={y} width={w} height={h}/>
      </svg>
      <div className="nav-controls">
        <button aria-label={t('缩小')} onClick={()=>zoom(1/1.2)}><Icon name="zout" size={18}/></button>
        <button aria-label={t('恢复 100%')} onClick={()=>zoom(1/vp.zoom)}>{vp.zoom<.01?'<1':Math.round(vp.zoom*100)}%</button>
        <button aria-label={t('放大')} onClick={()=>zoom(1.2)}><Icon name="zin" size={18}/></button>
        <button aria-label={t('适应全部')} onClick={fit}><Icon name="fit" size={18}/></button>
      </div>
    </div>}
  </div>;
}
