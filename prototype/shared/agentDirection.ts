import { genres } from './genres.ts';
import { styles, type Direction } from './direction.ts';

const aliases:Record<string,string[]>={
  handheld:['手持摄影','手持镜头','纪录感','handheld camera'],
  still:['固定镜头','静止机位','定机位','locked off','static camera'],
  suspense:['悬念感','延迟揭示','slow reveal'],
  longtake:['一镜不切','长镜头调度','one continuous shot','single take'],
  symmetry:['冷幽默','对称构图','deadpan comedy'],
  montage:['诗意剪辑','抒情蒙太奇','lyrical montage'],
  cut:['快节奏剪辑','快速剪辑','fast cuts'],
  pursuit:['主观镜头','肩后跟拍','POV shot'],
  epic:['史诗感','宏大场面','epic framing'],
  two:['双人同框','双人镜头','two-shot'],
  shadow:['明暗对比','强烈光影','low key lighting'],
  ensemble:['群像戏','群戏调度','ensemble staging'],
  documentary:['纪录片','伪纪录','Documentary','mock documentary'],
  mock:['反差访谈','deadpan interview'],
};

// Keep the public index small. Rules and demo beats stay in their source libraries.
function entries(kind:'genre'|'style',rows:typeof genres|typeof styles) {
  return rows.map(row=>({
    id:kind+':'+row.id,kind,key:row.id,name:row.name,tag:'#'+kind+'-'+row.id,
    keywords:[...row.name,...(aliases[row.id]??[])],pattern:row.match.source,
    recommended:'style' in row?row.style:undefined,
  }));
}
const catalog=[...entries('genre',genres),...entries('style',styles)];
const matchers=catalog.map(entry=>({...entry,re:new RegExp(entry.pattern,'i')}));

export function directionIndex(tag?:string){
  const key=tag?.trim().toLowerCase().replace(/^#/,'');
  if(!key||key==='direction')return catalog;
  const exact=catalog.filter(r=>[r.kind,r.id,r.tag.slice(1),...r.keywords].some(x=>x.toLowerCase()===key));
  return exact.length?exact:catalog.filter((_,i)=>matchers[i].re.test(key));
}

export function operationalQuery(text:string){
  return /状态|进度|多少|重命名|改名|导出|删除|撤销|\b(status|progress|how many|rename|export|delete|undo)\b/i.test(text);
}

export function directionMention(text:string):Direction|undefined {
  if(!text.trim()||operationalQuery(text)||
    /怎么用|如何用|是什么|什么是|有什么区别|在哪|解释一下|介绍一下|支持哪些|怎么设置|如何设置|怎么开启|\b(what is|how (to|do i) use|where is|explain|difference between)\b/i.test(text))return;
  const clauses=text.toLowerCase().split(/[，。！？,;；!\n]|改用|换成|改成|\binstead use\b/iu)
    .filter(x=>!/(不要|不用|不想|避免|拒绝|别用|别来|去掉|取消|禁用|不需要|不考虑|\b(no|not|without|avoid|never|don't|don’t)\b)/i.test(x));
  const result:Direction={};
  for(const clause of clauses){
    for(const kind of ['genre','style'] as const){
      const hit=matchers.find(r=>r.kind===kind&&(clause.includes(r.tag)||r.keywords.some(k=>clause.includes(k.toLowerCase()))||r.re.test(clause)));
      if(hit)result[kind]=hit.key;
    }
  }
  return result.genre||result.style?result:undefined;
}

export function directionSuggestion(text:string,current?:Direction|null){
  const mention=directionMention(text);
  if(!mention)return;
  const genre=mention.genre??current?.genre;
  const recommended=(id?:string)=>genres.find(g=>g.id===id)?.style;
  const style=mention.style??current?.style??recommended(genre);
  if(genre===current?.genre&&style===(current?.style??recommended(current?.genre)))return;
  return {genre,style};
}

export function directionName(value:Direction,lang:string){
  const i=lang==='en'?1:0;
  return catalog.filter(r=>r.key===value[r.kind]).map(r=>r.name[i]).join(' · ');
}
