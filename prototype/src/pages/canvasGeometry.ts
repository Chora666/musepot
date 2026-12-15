import type { WireCurve } from '../MusePotEngine';
import type { CanvasNode } from '../../shared/model';

export type Box = { x: number; y: number; w: number; h: number };

export function cardMinimum(type: CanvasNode['type']) {
  if (type === 'generate') return { minW: 280, minH: 200 };
  if (type === 'video') return { minW: 264, minH: 230 };
  return { minW: 224, minH: type === 'text' ? 112 : 180 };
}
// 方向只由起点和目标决定。节点移动后，连线自动选择相邻的一侧。
export function wire(a:Box,b:Box,zoom:number) {
  const dir=a.x+a.w/2<=b.x+b.w/2?1:-1;
  const y1=a.y+a.h/2, y2=b.y+b.h/2;
  const gap=dir===1?b.x-a.x-a.w:a.x-b.x-b.w;
  const stacked=gap*zoom<56 && Math.abs(y2-y1)>(a.h+b.h)/2;
  const side=stacked?1:dir;
  const endSide=stacked?1:-dir;
  const x1=side===1?a.x+a.w:a.x;
  // 留出加号的点击范围，箭头可独立拖动改接。
  const inset=stacked?24/zoom:Math.min(24/zoom,Math.max(0,gap/3));
  const x2=(endSide===1?b.x+b.w:b.x)+endSide*inset;
  const bend=stacked?Math.max(x1,x2)+72/zoom:(x1+x2)/2;
  const cx1=bend,cx2=bend;
  return {x1,y1,x2,y2,cx1,cx2,side,endSide,mx:(x1+6*bend+x2)/8,my:(y1+y2)/2};
}

export function wirePath({x1,y1,x2,y2,cx1,cx2}:WireCurve) {
  return `M${x1},${y1} C${cx1},${y1} ${cx2},${y2} ${x2},${y2}`;
}

export function previewPath(a:Box,tip:{x:number;y:number;side:number},target:Box|undefined,zoom:number) {
  if(target)return wirePath(wire(a,target,zoom));
  const x1=tip.side===1?a.x+a.w:a.x;
  const dx=tip.side*Math.max(40,Math.abs(tip.x-x1)/2);
  return wirePath({x1,y1:a.y+a.h/2,x2:tip.x,y2:tip.y,cx1:x1+dx,cx2:tip.x-dx});
}
