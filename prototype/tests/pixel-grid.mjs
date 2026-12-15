// 像素网格风格回归：全站唯一 2px 圆角、无模糊阴影、选中为 2px 选中色实线框、画布无装饰层、明暗切换只在侧栏与手机首页。
import {test,after} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
import {chromium} from 'playwright';
process.env.API_PORT='0';
process.env.DATA_DIR=mkdtempSync(join(tmpdir(),'musepot-pixel-'));
const {seedReference}=await import('./fixture.mjs');
const {server}=await import('../server/index.ts');
if(!server.listening)await once(server,'listening');
const root='http://127.0.0.1:'+server.address().port;
const {canvas,b}=await seedReference(root);
const browser=await chromium.launch();
after(async()=>{await browser.close();server.close();});
const btn=(scope,name)=>scope.getByRole('button',{name,exact:true});

async function page(t,width,skin){
  const p=await browser.newPage({viewport:{width,height:width<768?844:900},hasTouch:width<768,isMobile:width<768,locale:'zh-CN'});
  t.after(()=>p.close());p.setDefaultTimeout(8000);
  await p.goto(root+'/');
  await p.evaluate(s=>localStorage.setItem('musepot-skin',JSON.stringify(s)),skin);
  return p;
}
async function go(p,path){await p.goto(root+'/#'+path);await p.reload();await p.waitForLoadState('networkidle');await p.waitForTimeout(300);}

// 与交给 Muse 的自查脚本共用一份规则：tools/pixel-audit.js。
const auditScript=new URL('../../tools/pixel-audit.js',import.meta.url).pathname;
async function audit(p,where,expect={}){
  await p.addScriptTag({path:auditScript});
  const report=await p.evaluate(()=>window.musepotPixelAudit());
  for(const c of report.checks){
    const want=expect[c.id]||'通过';
    assert.equal(c.result,want,`${where} ${c.id} ${c.title}: ${JSON.stringify(c.samples)}`);
  }
  return report;
}

for(const width of [1440,390])for(const skin of ['paper','darkroom']){
  test(`像素网格 ${width} ${skin}`,async t=>{
    const p=await page(t,width,skin);
    await go(p,'/');await audit(p,'home',{R5:'未测',R6:'未测',R7:'未测'});
    assert.equal(await p.locator('.musepot-logo-svg:not(.musepot-mark-svg)').first().getAttribute('viewBox'),'0 0 60 12','Logo 使用均衡 60×12 矩阵');
    if(width>=900){
      const measureDeck=()=>p.evaluate(()=>[...document.querySelectorAll('.home-deck > *')].map(el=>{const r=el.getBoundingClientRect();return {top:Math.round(r.top),height:Math.round(r.height)};}));
      const beforeDeck=await measureDeck();
      await btn(p,'类型与标签').click();
      await p.getByPlaceholder('标签，用空格分隔').waitFor();
      const afterDeck=await measureDeck();
      assert.deepEqual(afterDeck,beforeDeck,'首页展开类型与标签前后，三张顶栏卡片高度与位置保持固定');
      await btn(p,'类型与标签').click();
    }
    const switches=p.getByRole('group',{name:'明暗模式切换'}).or(btn(p,skin==='paper'?'黑暗模式':'明亮模式'));
    assert.ok(await switches.count()>=1,'首页或侧栏可切换明暗');
    await go(p,'/projects/train/script?mode=shots&scene=platform');await p.locator('.v-shot').first().waitFor();await audit(p,'shots',{R5:'未测',R6:'未测',R7:'未测'});
    await go(p,'/canvas/'+canvas.id+'?focus='+b.id);
    await p.locator('.node').nth(1).waitFor();
    assert.equal(await p.locator('.musepot-ambient-btn,.musepot-mascot-dock,.musepot-colophon-left,.ps-vf').count(),0,'画布无装饰层');
    const report=await audit(p,'canvas');
    assert.ok(report.checks.find(c=>c.id==='R6').count===0&&report.elements>50);
    await btn(p,'参数').click();await p.locator('.node-composer').waitFor();await audit(p,'composer');
    assert.equal(await p.locator('.canvas-tools button:visible svg').count()>=3,true);
  });
}

// 画布顶栏与快速生成（VISUAL-SPEC 3.4、画布顶栏分组；ACCEPTANCE V4）
for(const width of [1440,1024,390])for(const skin of ['paper','darkroom']){
  test(`顶栏分组与快速生成浮层 ${width} ${skin}`,async t=>{
    const p=await page(t,width,skin);
    await go(p,'/canvas/'+canvas.id+'?focus='+b.id);
    await p.locator('.node').nth(1).waitFor();
    await btn(p,'参数').click();await p.locator('.node-composer').waitFor();
    const panel=await p.evaluate(()=>{document.activeElement?.blur();const s=getComputedStyle(document.querySelector('.inspector'));return [s.backgroundColor,s.borderTopColor];});
    await p.locator('.canvas-wrap').click({position:{x:24,y:24}});await p.locator('.inspector').waitFor({state:'detached'});
    if(width>=1024){
      const bar=await p.evaluate(()=>{
        const bg=s=>getComputedStyle(document.querySelector(s)).backgroundColor;
        return {tools:bg('.canvas-tools'),strip:bg('.canvas-strip'),context:getComputedStyle(document.querySelector('.canvas-context')).display};
      });
      assert.equal(bar.strip,bar.tools,'工具与缩放同排同底色');
      assert.equal(bar.context,'none','未选中时卡片操作组不占位');
    }
    await btn(p,'添加节点').click();await btn(p.locator('.menu'),'快速生成').click();
    const q=p.locator('.quick-gen');await q.waitFor();
    await p.waitForTimeout(250);
    const m=await p.evaluate(()=>{
      document.activeElement?.blur();
      const r=s=>document.querySelector(s).getBoundingClientRect();
      const s=getComputedStyle(document.querySelector('.quick-gen'));
      return {q:r('.quick-gen').toJSON(),add:r('.canvas-add').toJSON(),frame:r('.canvas-frame').toJSON(),
        text:r('.quick-gen textarea').toJSON(),type:r('.quick-gen select').toJSON(),
        bg:s.backgroundColor,border:s.borderTopColor,shadow:s.boxShadow,arrows:document.querySelectorAll('.quick-gen .generation-choice svg').length};
    });
    assert.equal(m.bg,panel[0],'快速生成与卡下编辑区同底色');
    assert.equal(m.border,panel[1],'快速生成与卡下编辑区同边框');
    assert.ok(m.text.bottom<=m.type.top,'提示词在参数行之上');
    assert.equal(m.arrows,2,'类型与画幅同为带箭头的平铺下拉');
    if(width>=768){
      assert.ok(m.q.width<=641,'浮层最宽 640px');
      assert.ok(Math.abs((m.q.left+m.q.right)/2-(m.frame.left+m.frame.right)/2)<=1,'浮层居中');
      assert.ok(m.q.left>=m.add.right+8,'不压左下＋');
      assert.match(m.shadow,/2px 2px 0px/,'浮层硬投影');
    }else{
      assert.ok(Math.abs(m.q.width-m.frame.width)<=1,'窄屏贴底铺满');
      assert.equal(m.shadow,'none');
    }
    await audit(p,'quick-gen',{R7:'未测'});
  });
}

// 像素噪点点阵底纹交互回归：首页彩色跟随、内容页极淡菱形十字微光、画布世界坐标跟随与手机涟漪、reduced-motion 降级
test('像素噪点点阵：首页跟随停绘、内容页淡墨菱形微光、画布跟随与手机涟漪、减少动态降级', async t => {
  // 1. 桌面首页：鼠标移动激活 hover，静止后自动停绘
  const desktop = await page(t, 1440, 'darkroom');
  await go(desktop, '/');
  const homeGrid = desktop.locator('canvas.musepot-dot-grid[data-variant="home"]');
  await homeGrid.waitFor();
  assert.equal(await homeGrid.getAttribute('data-interactive'), '1', '首页开启交互点阵');
  assert.equal(await homeGrid.getAttribute('data-spacing'), '28', '首页使用 28px 点距');
  assert.equal(await homeGrid.getAttribute('data-active'), '0', '首页初始静止停绘');
  assert.equal(await homeGrid.evaluate(el => getComputedStyle(el).pointerEvents), 'none', '点阵不拦截事件');
  await desktop.mouse.move(460, 140);
  await desktop.mouse.move(520, 160, { steps: 4 });
  await desktop.waitForTimeout(80);
  assert.equal(await homeGrid.getAttribute('data-mode'), 'hover', '桌面首页鼠标划过进入 hover');
  assert.equal(await homeGrid.getAttribute('data-active'), '1', '桌面首页 hover 期间激活');
  await desktop.waitForTimeout(950);
  assert.equal(await homeGrid.getAttribute('data-active'), '0', '桌面首页鼠标静止后自动停绘');

  // 内容页（项目列表 / 项目内分镜、写作、资料 / 灵感库 / 素材库）：32px 淡墨菱形十字微光，与首页/画布区分，静止后自动停绘
  for (const route of ['/projects', '/projects/train/script?mode=shots&scene=platform', '/projects/train/script', '/projects/train/overview', '/ideas', '/library']) {
    await go(desktop, route);
    const pageGrid = desktop.locator('canvas.musepot-dot-grid[data-variant="page"]');
    await pageGrid.waitFor();
    assert.equal(await pageGrid.getAttribute('data-interactive'), '1', `${route} 开启淡墨交互点阵`);
    assert.equal(await pageGrid.getAttribute('data-spacing'), '32', `${route} 使用 32px 宽松点距`);
    assert.equal(await pageGrid.getAttribute('data-active'), '0', `${route} 初始静止停绘`);
    await desktop.mouse.move(520, 260);
    await desktop.mouse.move(640, 320, { steps: 4 });
    await desktop.waitForTimeout(80);
    assert.equal(await pageGrid.getAttribute('data-mode'), 'hover', `${route} 鼠标划过进入淡墨 hover`);
    assert.equal(await pageGrid.getAttribute('data-active'), '1', `${route} hover 期间激活`);
    await desktop.waitForTimeout(950);
    assert.equal(await pageGrid.getAttribute('data-active'), '0', `${route} 静止后自动停绘`);
  }

  // 内容页输入聚焦时暂停背景跟随，避免写作/编辑时干扰
  await go(desktop, '/ideas');
  const ideasGrid = desktop.locator('canvas.musepot-dot-grid[data-variant="page"]');
  await ideasGrid.waitFor();
  await desktop.locator('input').first().focus();
  await desktop.mouse.move(720, 320);
  await desktop.mouse.move(800, 360, { steps: 4 });
  await desktop.waitForTimeout(80);
  assert.equal(await ideasGrid.getAttribute('data-active'), '0', '内容页输入聚焦时不激活背景跟随');

  await go(desktop, '/canvas/' + canvas.id + '?focus=' + b.id);
  await desktop.locator('.node').nth(1).waitFor();
  assert.equal(await desktop.locator('canvas.musepot-dot-grid').count(), 1, '画布页仅保留单张画布点阵');
  const canvasGrid = desktop.locator('canvas.musepot-dot-grid[data-variant="canvas"]');
  await canvasGrid.waitFor();
  await desktop.mouse.move(620, 520);
  await desktop.mouse.move(680, 540, { steps: 4 });
  await desktop.waitForTimeout(80);
  assert.equal(await canvasGrid.getAttribute('data-mode'), 'hover', '桌面画布鼠标划过进入 hover');
  assert.equal(await canvasGrid.getAttribute('data-active'), '1', '桌面画布 hover 期间激活');
  await desktop.waitForTimeout(950);
  assert.equal(await canvasGrid.getAttribute('data-active'), '0', '桌面画布静止后自动停绘');

  // 2. 手机画布：单指触碰触发点阵涟漪，扩散结束后自动停绘
  const mobile = await page(t, 390, 'darkroom');
  await go(mobile, '/canvas/' + canvas.id);
  await mobile.locator('.node').first().waitFor();
  const mobileGrid = mobile.locator('canvas.musepot-dot-grid[data-variant="canvas"]');
  await mobileGrid.waitFor();
  await mobile.evaluate(() => {
    const wrap = document.querySelector('.canvas-wrap');
    wrap.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 180, clientY: 600, pointerId: 1, pointerType: 'touch', isPrimary: true }));
    wrap.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: 180, clientY: 600, pointerId: 1, pointerType: 'touch', isPrimary: true }));
  });
  await mobile.waitForTimeout(120);
  assert.equal(await mobileGrid.getAttribute('data-mode'), 'ripple', '手机触碰激发点阵涟漪');
  assert.equal(await mobileGrid.getAttribute('data-active'), '1', '涟漪扩散期间激活');
  await mobile.waitForTimeout(700);
  assert.equal(await mobileGrid.getAttribute('data-active'), '0', '涟漪散尽后自动停绘');

  // 2b. 手机内容页（项目页）：单指触碰触发淡墨菱形涟漪，扩散结束后自动停绘
  await go(mobile, '/projects');
  const mobilePageGrid = mobile.locator('canvas.musepot-dot-grid[data-variant="page"]');
  await mobilePageGrid.waitFor();
  await mobile.evaluate(() => {
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: 220, clientY: 420, pointerId: 2, pointerType: 'touch', isPrimary: true }));
    document.body.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, clientX: 220, clientY: 420, pointerId: 2, pointerType: 'touch', isPrimary: true }));
  });
  await mobile.waitForTimeout(120);
  assert.equal(await mobilePageGrid.getAttribute('data-mode'), 'ripple', '手机内容页触碰激发菱形涟漪');
  assert.equal(await mobilePageGrid.getAttribute('data-active'), '1', '内容页涟漪扩散期间激活');
  await mobile.waitForTimeout(760);
  assert.equal(await mobilePageGrid.getAttribute('data-active'), '0', '内容页涟漪散尽后自动停绘');

  // 3. prefers-reduced-motion: reduce 退化为静态噪点点阵，不激活 rAF
  const reducedPage = await page(t, 1280, 'paper');
  await reducedPage.emulateMedia({ reducedMotion: 'reduce' });
  await go(reducedPage, '/canvas/' + canvas.id);
  const reducedGrid = reducedPage.locator('canvas.musepot-dot-grid[data-variant="canvas"]');
  await reducedGrid.waitFor();
  await reducedPage.mouse.move(500, 400);
  await reducedPage.mouse.move(560, 440, { steps: 3 });
  await reducedPage.waitForTimeout(80);
  assert.equal(await reducedGrid.getAttribute('data-mode'), 'reduced', '减少动态偏好锁定静态模式');
  assert.equal(await reducedGrid.getAttribute('data-active'), '0', '减少动态偏好不激活 rAF');
});

// 明亮模式「双色油墨」颜色分工（VISUAL-SPEC §2；ACCEPTANCE V1）：墨黑当前项、Muse 蓝选中与连线、朱砂主操作，无鼠尾草绿残留；黑暗模式「双色油墨·夜版」同一分工：暖白当前项、Muse 蓝选中与连线、朱砂主操作
const sageLeft=()=>[...document.querySelectorAll('body *')].flatMap(el=>{
  const cs=getComputedStyle(el);if(cs.visibility==='hidden'||cs.display==='none')return [];
  return ['backgroundColor','borderTopColor','color'].map(k=>[k,cs[k]]).filter(([,v])=>{
    const m=v.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)(?:,\s*([\d.]+))?/);if(!m||m[4]==='0')return false;
    const [r,g,b]=[m[1],m[2],m[3]].map(Number),mx=Math.max(r,g,b),mn=Math.min(r,g,b),c=(mx-mn)/255;
    if(c<0.115||mx!==g&&!(mx===r&&g>b&&(g-b)/(mx-mn)>0.93))return false;
    const h=mx===g?60*((b-r)/(mx-mn)+2):60*((g-b)/(mx-mn));return h>=56&&h<=140;
  }).map(([k,v])=>(el.className?.baseVal??el.className)+' '+k+' '+v);
});
// 文字色与其最近的不透明底色的 WCAG 对比度（半透明底按与页面底色混合计算）
const textContrast=el=>{
  // getComputedStyle 对 color-mix 返回 color(srgb r g b / a)，分量是 0–1
  const rgba=v=>{const m=v.match(/[\d.]+/g).map(Number),k=v.startsWith('color(srgb')?255:1;return [m[0]*k,m[1]*k,m[2]*k,m[3]??1];};
  const lum=([r,g,b])=>{const f=x=>{x/=255;return x<=0.03928?x/12.92:((x+0.055)/1.055)**2.4;};return 0.2126*f(r)+0.7152*f(g)+0.0722*f(b);};
  const layers=[];for(let e=el;e;e=e.parentElement){const c=rgba(getComputedStyle(e).backgroundColor);if(c[3]>0)layers.push(c);if(c[3]>=1)break;}
  let bg=rgba(getComputedStyle(document.body).backgroundColor);
  for(const c of layers.reverse())bg=[0,1,2].map(i=>c[i]*c[3]+bg[i]*(1-c[3]));
  const fg=rgba(getComputedStyle(el).color),a=lum(fg),b=lum(bg);
  return (Math.max(a,b)+0.05)/(Math.min(a,b)+0.05);
};
test('两种皮肤的双色油墨颜色分工',async t=>{
  const p=await page(t,1440,'paper');
  await go(p,'/');
  assert.equal(await p.evaluate(()=>getComputedStyle(document.body).backgroundColor),'rgb(243, 238, 227)','米白纸底');
  assert.equal(await p.locator('.sidebar .item.on').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(22, 22, 26)','导航当前项为墨黑块');
  assert.deepEqual(await p.evaluate(sageLeft),[],'首页无鼠尾草绿');
  await go(p,'/projects/train/script?mode=shots&scene=platform');await p.locator('.v-shot').first().waitFor();
  assert.deepEqual(await p.evaluate(sageLeft),[],'分镜无鼠尾草绿');
  await go(p,'/canvas/'+canvas.id+'?focus='+b.id);await p.locator('.node').nth(1).waitFor();
  assert.equal(await p.locator('.node .port').first().evaluate(e=>getComputedStyle(e).borderTopColor),'rgb(0, 111, 240)','端口为 Muse 蓝');
  await btn(p,'参数').click();await p.locator('.node-composer').waitFor();
  assert.equal(await p.locator('.node.sel').first().evaluate(e=>getComputedStyle(e).borderTopColor),'rgb(0, 111, 240)','选中节点为 Muse 蓝');
  assert.equal(await p.locator('.run-generation').first().evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(197, 57, 36)','主操作为朱砂');
  assert.ok(await p.locator('.run-generation').first().evaluate(textContrast)>=4.5,'明亮模式主操作文字对比度至少 4.5:1');
  assert.deepEqual(await p.evaluate(sageLeft),[],'画布与创作栏无鼠尾草绿');
  const dark=await page(t,1440,'darkroom');
  await go(dark,'/');
  assert.equal(await dark.evaluate(()=>getComputedStyle(document.body).backgroundColor),'rgb(15, 15, 18)','黑暗模式近黑底');
  assert.equal(await dark.locator('.sidebar .item.on').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(237, 232, 222)','黑暗模式导航当前项为暖白块');
  await go(dark,'/canvas/'+canvas.id+'?focus='+b.id);await dark.locator('.node').nth(1).waitFor();
  assert.equal(await dark.locator('.node .port').first().evaluate(e=>getComputedStyle(e).borderTopColor),'rgb(59, 139, 255)','黑暗模式端口为 Muse 蓝');
  await btn(dark,'参数').click();await dark.locator('.node-composer').waitFor();
  assert.equal(await dark.locator('.node.sel').first().evaluate(e=>getComputedStyle(e).borderTopColor),'rgb(59, 139, 255)','黑暗模式选中为 Muse 蓝');
  assert.equal(await dark.locator('.run-generation').first().evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(240, 85, 58)','黑暗模式主操作为朱砂');
  assert.ok(await dark.locator('.run-generation').first().evaluate(textContrast)>=4.5,'黑暗模式主操作文字对比度至少 4.5:1');
  // 手机底栏当前项是朱砂字，落在 --bg2 上（ACCEPTANCE V1）
  for(const skin of ['paper','darkroom']){
    const m=await page(t,390,skin);await go(m,'/');
    assert.ok(await m.locator('.bottom-nav button.on').evaluate(textContrast)>=4.5,skin+' 手机底栏当前项文字对比度至少 4.5:1');
  }
});
