import type { WireCurve } from '../MusePotEngine';
import type { CanvasNode } from '../../shared/model';

export type Box = { x: number; y: number; w: number; h: number };

export function cardMinimum(type: CanvasNode['type']) {
  if (type === 'generate') return { minW: 280, minH: 200 };
  if (type === 'video') return { minW: 264, minH: 230 };
  return { minW: 224, minH: type === 'text' ? 112 : 180 };
}
// 箭头与输入端口留出独立的改接热区。反排时走两卡间隙，同排则从上方绕开卡下编辑区。
export function wire(a:Box,b:Box,zoom:number) {
  const x1=a.x+a.w, y1=a.y+a.h/2, y2=b.y+b.h/2;
  const gap=b.x-x1;
  const x2=b.x-(gap>0?Math.min(24/zoom,gap/3):24/zoom);
  const mx=(x1+x2)/2, my=(y1+y2)/2;
  if(gap>0)return {x1,y1,x2,y2,mx,my,segments:[{x1,y1,x2,y2,cx1:mx,cx2:mx}]};
  const lane=a.y+a.h<=b.y?(a.y+a.h+b.y)/2:b.y+b.h<=a.y?(b.y+b.h+a.y)/2:
    Math.min(a.y,b.y)-44/zoom;
  const right=x1+40/zoom,left=x2-32/zoom;
  // 两排间距过小时，标签和断开按钮跟随外侧弯道，避开下排标题。
  const tight=Math.max(b.y-a.y-a.h,a.y-b.y-b.h)*zoom<80;
  const anchor=tight&&a.y+a.h<=b.y?{mx:x1+30/zoom,my:(y1+lane)/2}:
    tight&&b.y+b.h<=a.y?{mx:x2-24/zoom,my:(y2+lane)/2}:{mx,my:lane};
  return {x1,y1,x2,y2,...anchor,segments:[
    {x1,y1,x2:x1,y2:lane,cx1:right,cx2:right},
    {x1,y1:lane,x2,y2:lane,cx1:mx,cx2:mx},
    {x1:x2,y1:lane,x2,y2,cx1:left,cx2:left}
  ]};
}

export function wirePath({segments}: {segments:WireCurve[]}) {
  return `M${segments[0].x1},${segments[0].y1}`+segments.map(({x2,y1,y2,cx1,cx2})=>
    ` C${cx1},${y1} ${cx2},${y2} ${x2},${y2}`).join('');
}

export function previewPath(a:Box,tip:{x:number;y:number;side:number},target:Box|undefined,zoom:number) {
  if(target)return wirePath(tip.side===1?wire(a,target,zoom):wire(target,a,zoom));
  const x1=tip.side===1?a.x+a.w:tip.x, y1=tip.side===1?a.y+a.h/2:tip.y;
  const x2=tip.side===1?tip.x:a.x-24/zoom, y2=tip.side===1?tip.y:a.y+a.h/2;
  const dx=Math.max(40/zoom,Math.abs(x2-x1)/2);
  return wirePath({segments:[{x1,y1,x2,y2,cx1:x1+dx,cx2:x2-dx}]});
}
