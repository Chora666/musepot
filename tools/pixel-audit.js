/* MusePot 像素网格自查脚本（浏览器内运行，无依赖、不联网、不改页面、不读写数据）
 *
 * 用法：在自己构建的 MusePot 页面里打开浏览器控制台，粘贴本文件全部内容回车。
 * 也可以只在调试版临时引入一次，但正式产品不得保留本脚本或调用入口。
 * 返回并打印一份 JSON 报告。把每次运行的页面、皮肤、宽度和 summary 记进进度账本 progress 的 evidence。
 *
 * 可选参数：再次调用 musepotPixelAudit({toolbar, selected, accent}) 指定自己的选择器。
 *   toolbar  画布顶栏容器，默认 '.canvas-tools'；缩放条默认 '.canvas-zoom'
 *   selected 选中的画布卡，默认 '.node.sel'
 *   accent   选中色，默认读 --ps-select（两种皮肤都是 Muse 蓝，明亮 #006FF0、黑暗 #3B8BFF），没有时读 --accent
 * 规则出处：HANDOFF.md「布局与风格」、visual-spec/VISUAL-SPEC.md §1–§2、ACCEPTANCE.md V1、V4。
 */
(() => {
  const VERSION = '3';
  function audit(opts = {}) {
    const toolbarSel = opts.toolbar || '.canvas-tools';
    const zoomSel = opts.zoom || '.canvas-zoom';
    const selectedSel = opts.selected || '.node.sel';
    const visible = el => {
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height) return false;
      const s = getComputedStyle(el);
      return s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) !== 0;
    };
    const name = el => {
      const cls = typeof el.className === 'string' ? el.className.trim().split(/\s+/).slice(0, 2).filter(Boolean).join('.') : '';
      const label = el.getAttribute('aria-label');
      return el.tagName.toLowerCase() + (cls ? '.' + cls : '') + (label ? `[${label}]` : '');
    };
    const layers = v => v.split(/,(?![^(]*\))/).map(x => x.trim()).filter(x => x && x !== 'none');
    const nums = layer => layer.replace(/rgba?\([^)]*\)|hsla?\([^)]*\)|color\([^)]*\)|#[0-9a-f]+|inset|[a-z-]+\(/gi, ' ').trim().split(/\s+/).map(parseFloat).filter(n => !Number.isNaN(n));
    const blurredShadow = v => v !== 'none' && layers(v).some(l => (nums(l)[2] || 0) > 0);
    const blurredFilter = v => /drop-shadow\(/.test(v) && [...v.matchAll(/drop-shadow\(([^()]*(?:\([^)]*\)[^()]*)*)\)/g)].some(m => (nums(m[1])[2] || 0) > 0);
    const all = [...document.querySelectorAll('body *')].filter(visible);
    const checks = [];
    const add = (id, title, found, note) => {
      const list = [...new Set(found)];
      checks.push({ id, title, result: note === '未测' ? '未测' : list.length ? '失败' : '通过', count: list.length, samples: list.slice(0, 8), ...(note && note !== '未测' ? { note } : {}), ...(note === '未测' ? { note: '页面上没有对应元素' } : {}) });
    };

    // R1 唯一圆角：四角只能是 0 或 2px（含伪元素）
    const radius = [];
    for (const el of all) for (const pe of [null, '::before', '::after']) {
      const s = getComputedStyle(el, pe);
      if (pe && (s.content === 'none' || s.content === 'normal')) continue;
      const rs = [s.borderTopLeftRadius, s.borderTopRightRadius, s.borderBottomLeftRadius, s.borderBottomRightRadius];
      if (rs.some(x => x !== '0px' && x !== '2px')) radius.push(name(el) + (pe || '') + ' ' + rs.join('/'));
    }
    add('R1', '圆角只有 0 或 2px', radius);

    // R2 无模糊阴影：box-shadow 与 drop-shadow 的模糊半径必须为 0
    const shadow = [];
    for (const el of all) for (const pe of [null, '::before', '::after']) {
      const s = getComputedStyle(el, pe);
      if (pe && (s.content === 'none' || s.content === 'normal')) continue;
      if (blurredShadow(s.boxShadow)) shadow.push(name(el) + (pe || '') + ' ' + s.boxShadow);
      if (blurredFilter(s.filter)) shadow.push(name(el) + (pe || '') + ' ' + s.filter);
    }
    add('R2', '没有模糊阴影', shadow);

    // R3 无渐变底：48px 以上的面不用线性/径向渐变；下拉箭头、叠在图片或视频上的说明条、画布 1px 方点阵（conic）除外
    const gradient = [];
    for (const el of all) {
      const s = getComputedStyle(el), r = el.getBoundingClientRect();
      if (!/(linear|radial)-gradient/.test(s.backgroundImage) || r.width < 48 || r.height < 48) continue;
      if (el.matches('select') || el.parentElement?.querySelector(':scope > video, :scope > img, :scope > canvas')) continue;
      gradient.push(name(el) + ' ' + s.backgroundImage.slice(0, 80));
    }
    add('R3', '卡片和面板没有渐变底', gradient);

    // R4 已删除的装饰：角标/取景框、齿孔竖条、撕纸边、光晕暗角、微尘开关、角落标语
    const deco = [];
    const words = /COOK|WORKBENCH|INTO\s*FRAMES|INTO\s*MOTION|ADDING\s*TO\s*POT|FRESH\s*TAKE/i;
    for (const el of all) {
      const label = (el.getAttribute('aria-label') || '') + ' ' + (el.getAttribute('title') || '');
      if (/微尘|ambient|dust/i.test(label)) deco.push(name(el) + ' 微尘开关');
      if (el.childElementCount === 0 && words.test(el.textContent || '')) deco.push(name(el) + ' 角落标语');
      for (const pe of [null, '::before', '::after']) {
        const s = getComputedStyle(el, pe);
        if (pe && (s.content === 'none' || s.content === 'normal')) continue;
        const bg = s.backgroundImage;
        const r = pe ? { width: parseFloat(s.width) || 0, height: parseFloat(s.height) || 0 } : el.getBoundingClientRect();
        if ((bg.match(/linear-gradient/g) || []).length >= 4) deco.push(name(el) + (pe || '') + ' 多段渐变角标');
        if (/repeating-linear-gradient/.test(bg) && r.width <= 12 && r.height >= 40) deco.push(name(el) + (pe || '') + ' 齿孔竖条');
        if (/radial-gradient/.test(bg) && r.width >= 200 && r.height >= 200 && !/(^|[ (])(0\.75|1)px\b/.test(bg)) deco.push(name(el) + (pe || '') + ' 光晕或暗角');
        if (/linear-gradient\(135deg[^)]*\)[^,]*,\s*linear-gradient\(225deg/.test(bg)) deco.push(name(el) + (pe || '') + ' 撕纸锯齿边');
      }
    }
    add('R4', '没有已删除的装饰', deco);

    // R5 明暗切换只在侧栏底部和手机首页：画布顶栏里不得出现
    const toolbar = document.querySelector(toolbarSel);
    const themeIn = toolbar ? [...toolbar.querySelectorAll('button,[role=button],[role=group]')].filter(visible)
      .filter(b => /明亮|黑暗|明暗|light|dark|theme/i.test((b.getAttribute('aria-label') || '') + (b.getAttribute('title') || ''))).map(name) : [];
    add('R5', '画布顶栏不放明暗切换', themeIn, toolbar ? '' : '未测');

    // R6 顶栏与缩放条图标按钮等高：桌面 36px，触屏 44px
    const coarse = matchMedia('(pointer: coarse)').matches;
    const want = coarse || innerWidth < 768 ? 44 : 36;
    const buttons = [toolbarSel, zoomSel].flatMap(sel => [...document.querySelectorAll(sel + ' button')]).filter(visible).filter(b => b.querySelector('svg'));
    const heights = buttons.map(b => [name(b), Math.round(b.getBoundingClientRect().height)]);
    add('R6', `顶栏图标按钮都高 ${want}px`, heights.filter(([, h]) => h !== want).map(([n, h]) => n + ' ' + h + 'px'), buttons.length ? '' : '未测');

    // R7 选中卡：选中色实线框，至少 2px（边框加同色外圈），无伪元素装饰
    const sel = document.querySelector(selectedSel);
    const selBad = [];
    if (sel) {
      const s = getComputedStyle(sel);
      const pick = name => getComputedStyle(sel).getPropertyValue(name) || getComputedStyle(document.documentElement).getPropertyValue(name);
      const accent = (opts.accent || pick('--ps-select') || pick('--accent')).trim();
      const probe = document.createElement('i'); probe.style.color = accent; document.body.append(probe);
      const accentRgb = getComputedStyle(probe).color; probe.remove();
      const ring = layers(s.boxShadow).filter(l => !l.includes('inset')).map(nums).find(n => n[0] === 0 && n[1] === 0 && (n[2] || 0) === 0) || [];
      if (s.borderTopColor !== accentRgb) selBad.push(`边框 ${s.borderTopColor}，应为选中色 ${accentRgb}`);
      if (parseFloat(s.borderTopWidth) + (ring[3] || 0) < 2) selBad.push('框线不足 2px');
      for (const pe of ['::before', '::after']) { const c = getComputedStyle(sel, pe).content; if (c !== 'none' && c !== 'normal') selBad.push('选中卡带 ' + pe + ' 装饰'); }
    }
    add('R7', '选中卡为 2px 选中色实线框', selBad, sel ? '' : '未测');

    // R8 颜色只写在变量表：样式规则和行内样式只用 var()；带色值的自定义属性只能挂在主题容器本身
    // （:root、html 或带 data-musepot 的容器，选择器里没有后代），视频画面色同理放在 :root
    const LIT = /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch)\(|\b(?:white|black|red|green|blue|gray|grey|silver|gold|orange|yellow|purple|pink|navy|teal)\b/i;
    const hasLit = v => LIT.test(v.replace(/url\([^)]*\)/g, '').replace(/--[\w-]+/g, '--'));
    const themeRoot = sel => sel.split(/,(?![^(]*\))/).every(x => !/[\s>+~]/.test(x.trim().replace(/\([^)]*\)/g, '()')));
    const colorBad = [];
    const walk = rules => {
      for (const r of rules) {
        if (r instanceof CSSStyleRule) {
          for (let i = 0; i < r.style.length; i++) {
            const p = r.style[i], v = r.style.getPropertyValue(p);
            if (hasLit(v) && !(p.startsWith('--') && themeRoot(r.selectorText))) colorBad.push(r.selectorText.slice(0, 70) + ' ' + p + ': ' + v.trim().slice(0, 40));
          }
        }
        if (r.cssRules) walk(r.cssRules);
      }
    };
    for (const sheet of document.styleSheets) { let rules; try { rules = sheet.cssRules; } catch { continue; } walk(rules); }
    for (const el of document.querySelectorAll('[style]')) if (hasLit(el.getAttribute('style'))) colorBad.push(name(el) + ' style: ' + el.getAttribute('style').slice(0, 50));
    add('R8', '颜色只写在变量表里', colorBad);

    const failed = checks.filter(c => c.result === '失败');
    const report = {
      tool: 'musepot-pixel-audit', version: VERSION, at: new Date().toISOString(),
      viewport: innerWidth + '×' + innerHeight, pointer: coarse ? 'coarse' : 'fine',
      skin: document.documentElement.dataset.musepot || '', elements: all.length,
      summary: failed.length ? '失败 ' + failed.map(c => c.id + '×' + c.count).join(' ') : '通过（' + checks.filter(c => c.result === '未测').map(c => c.id).join(' ') + (checks.some(c => c.result === '未测') ? ' 未测）' : '全部检查）'),
      checks,
    };
    return report;
  }
  window.musepotPixelAudit = audit;
  const report = audit();
  console.log(JSON.stringify(report, null, 2));
  return report;
})();
