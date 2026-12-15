// 颜色变量回归（VISUAL-SPEC §2「颜色只写在变量表里」，ACCEPTANCE V1）：
// 1) 色值只出现在三处：musepot.css 明亮、黑暗两张变量表，styles.css :root 的视频画面色；组件规则与 TSX 只用 var()。
// 2) 两张主题变量表的变量名一一对应。
// 3) 颜色属性里引用的变量都有定义，不靠写死的兜底色。
// 4) 画布引擎色板（MusePotEngine.ts，唯一允许的例外）的关键色与 CSS 变量一致。
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {join} from 'node:path';
import {MUSEPOT_LUTS,DOT_GRID_PALETTES} from '../src/MusePotEngine.ts';

const src=new URL('../src/',import.meta.url).pathname;
const read=f=>readFileSync(join(src,f),'utf8');
const files=dir=>readdirSync(join(src,dir),{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(join(dir,e.name)):[join(dir,e.name)]);
const cssFiles=files('').filter(f=>f.endsWith('.css'));
const stripCss=s=>s.replace(/\/\*[\s\S]*?\*\//g,m=>m.replace(/[^\n]/g,' '));
const LITERAL=/#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(|\b(?:white|black|red|green|blue|gray|grey|silver|gold|orange|yellow|purple|pink|navy|teal)\b/;
const PAPER='html[data-musepot="paper"],html:not([data-musepot]),.canvas-frame[data-musepot="paper"]';
const DARK='html[data-musepot="darkroom"],.canvas-frame[data-musepot="darkroom"]';
const norm=sel=>sel.replace(/\s+/g,'');
function rules(file){
  const css=stripCss(read(file)).replace(/@[^{]+\{/g,'');
  return [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(m=>({file,sel:norm(m[1]),line:css.slice(0,m.index+m[0].indexOf(m[1].trim())).split('\n').length,
    decls:m[2].split(';').map(d=>d.match(/^\s*([-\w]+)\s*:([\s\S]*)$/)).filter(Boolean).map(([,p,v])=>({prop:p,value:v.trim()}))}));
}
const all=cssFiles.flatMap(rules);
const tokenTable=sel=>{
  const block=all.filter(r=>r.file==='musepot.css'&&r.sel===sel);
  assert.equal(block.length,1,'找到唯一一张变量表 '+sel);
  return Object.fromEntries(block[0].decls.filter(d=>d.prop.startsWith('--')).map(d=>[d.prop,d.value]));
};
const paper=tokenTable(PAPER),dark=tokenTable(DARK);
const root=Object.fromEntries(all.filter(r=>r.file==='styles.css'&&r.sel===':root').flatMap(r=>r.decls).filter(d=>d.prop.startsWith('--')).map(d=>[d.prop,d.value]));
const isTokenBlock=r=>(r.file==='musepot.css'&&(r.sel===PAPER||r.sel===DARK))||(r.file==='styles.css'&&r.sel===':root');

test('色值只写在变量表里，组件规则与 TSX 只用 var()',()=>{
  const bad=[];
  for(const r of all){
    if(isTokenBlock(r))continue;
    for(const d of r.decls){
      const value=d.value.replace(/url\([^)]*\)/g,'').replace(/--[\w-]+/g,'--');
      if(LITERAL.test(value))bad.push(`${r.file}:${r.line} ${r.sel.slice(0,70)} ${d.prop}: ${d.value.slice(0,60)}`);
    }
  }
  for(const f of files('').filter(f=>/\.tsx?$/.test(f)&&!f.endsWith('MusePotEngine.ts'))){
    const code=read(f).replace(/\/\*[\s\S]*?\*\//g,'').replace(/(^|[^:])\/\/.*$/gm,'$1');
    for(const m of code.matchAll(/['"`][^'"`\n]*?(#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b(?![-\w])|rgba?\(\s*\d)[^'"`\n]*['"`]/g))bad.push(`${f}: ${m[0].slice(0,60)}`);
  }
  assert.deepEqual(bad,[],'写死的颜色要先进变量表：\n'+bad.join('\n'));
});

test('明亮、黑暗两张变量表变量名一一对应',()=>{
  const p=Object.keys(paper).sort(),d=Object.keys(dark).sort();
  assert.deepEqual(p.filter(k=>!d.includes(k)),[],'只有明亮模式有');
  assert.deepEqual(d.filter(k=>!p.includes(k)),[],'只有黑暗模式有');
  for(const k of Object.keys(root))assert.ok(k.startsWith('--media-')||!LITERAL.test(root[k]),':root 只放视频画面色 '+k);
});

test('颜色属性引用的变量都有定义，不用写死的兜底色',()=>{
  const COLOR=/^(color|background|background-color|background-image|border|border-(top|right|bottom|left)(-color)?|border-color|outline|outline-color|fill|stroke|box-shadow|text-shadow|accent-color|caret-color|--m-[\w-]+)$/;
  const local=new Set(all.flatMap(r=>r.decls).filter(d=>d.prop.startsWith('--m-')).map(d=>d.prop));
  const known=k=>(k in paper&&k in dark)||k in root||local.has(k);
  const bad=[];
  for(const r of all)for(const d of r.decls){
    if(!COLOR.test(d.prop))continue;
    for(const m of d.value.matchAll(/var\((--[\w-]+)/g))if(!known(m[1]))bad.push(`${r.file}:${r.line} ${d.prop} ${m[1]}`);
  }
  assert.deepEqual(bad,[],'未定义的颜色变量：\n'+bad.join('\n'));
});

// 引擎色板：解析变量表（跟随 var() 别名），按 RGB 比较关键色
function resolve(table,v,seen=0){const m=v.match(/^var\((--[\w-]+)\)$/);return m&&seen<8?resolve(table,table[m[1]],seen+1):v;}
function rgb(v){
  v=v.trim();let m=v.match(/^#([0-9a-f]{3,8})$/i);
  if(m){let h=m[1];if(h.length<6)h=[...h].map(c=>c+c).join('');return [0,2,4].map(i=>parseInt(h.slice(i,i+2),16)).join(',');}
  m=v.match(/^rgba?\(([^)]*)\)$/);if(m)return m[1].split(',').slice(0,3).map(x=>+x).join(',');
  throw new Error('无法解析颜色 '+v);
}
const tok=(table,name)=>rgb(resolve(table,table[name]));
test('画布引擎色板关键色与变量表一致',()=>{
  const want={
    paper:{bg:'--bg',stop0:'--bg',stopN:'--ps-ink',scan:'--accent',wire:'--accent',ripple:'--ps-select',core2:'--ps-select',core3:'--ps-ink',home3:'--accent'},
    darkroom:{bg:'--ps-rail',stop0:'--ps-rail',stopN:'--ps-ink',scan:'--accent',wire:'--accent',ripple:'--ps-select',core2:'--ps-select',core3:'--ps-ink',home3:'--accent'},
  };
  for(const [skin,table] of [['paper',paper],['darkroom',dark]]){
    const l=MUSEPOT_LUTS[skin],g=DOT_GRID_PALETTES.canvas[skin],w=want[skin];
    const got={bg:l.bg,stop0:l.stops[0],stopN:l.stops.at(-1),scan:l.scanAccent,wire:l.wireGlyphColor,ripple:l.rippleColor,core2:g.tier2Core,core3:g.tier3Core,home3:DOT_GRID_PALETTES.home[skin].tier3Core};
    for(const [k,name] of Object.entries(w))assert.equal(rgb(got[k]),tok(table,name),`${skin} 引擎 ${k} 应等于 ${name}`);
  }
});
