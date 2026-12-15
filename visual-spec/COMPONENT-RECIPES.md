# MusePot 核心构件复刻配方（COMPONENT-RECIPES）

> 本文件提供可直接转译到 Muse 空间前端（无论 React / 原生 JS / Vue）的**零依赖纯算法与精确 CSS 配方**。

---

## 1. 风格化 ASCII 大 Logo 与像素砂锅 SVG 构建算法（`gridToRects`）

同时适用于 `60×12` 品牌字标（[assets/musepot-logo-grid.json](assets/musepot-logo-grid.json)，均衡 `5:1` 字标，第 2 位 `U` 融同字重红汤火锅、第 6 位 `O` 融铸铁砂锅，无前置红点）与 `31×36` 制作进度砂锅（[assets/musepot-mascot-grid.json](assets/musepot-mascot-grid.json)），将每行连续的 `#` 合并为单个水平 `<rect>`，把像素矩阵压缩为极少量 SVG 节点（无抗锯齿模糊，任何缩放倍数下保持锐利像素边缘）：

```ts
export function gridToRects(rows: string[], ox = 0, oy = 0): Array<[number, number, number]> {
  const rects: Array<[number, number, number]> = [];
  for (let y = 0; y < rows.length; y++) {
    const row = rows[y];
    let x = 0;
    while (x < row.length) {
      if (row[x] === '#') {
        let w = 1;
        while (x + w < row.length && row[x + w] === '#') w++;
        rects.push([ox + x, oy + y, w]);
        x += w;
      } else {
        x++;
      }
    }
  }
  return rects;
}
```

SVG 根标签必须包含：
```html
<svg viewBox="0 0 31 36" width="66" height="77" shape-rendering="crispEdges" aria-hidden="true">
  <g class="ps-steam ps-steam-1">...</g>
  <g class="ps-steam ps-steam-2">...</g>
  <g class="ps-steam ps-steam-3">...</g>
  <g class="ps-lid">...</g>
  <g class="ps-body">...</g>
  <g class="ps-flame ps-flame-1">...</g>
  <g class="ps-flame ps-flame-2">...</g>
  <g class="ps-flame ps-flame-3">...</g>
</svg>
```

---

## 2. 像素网格表面配方（唯一圆角、无模糊阴影）

```css
html[data-musepot] { --r: 2px; --r-sm: 2px; }
html[data-musepot="paper"]    { --ps-hard: rgba(31, 29, 24, 0.26); }
html[data-musepot="darkroom"] { --ps-hard: rgba(237, 232, 222, 0.14); }

/* 卡片与画布卡：纯色、实线边、无阴影 */
html[data-musepot="paper"] .card,
html[data-musepot="paper"] .v-shot { background: #EBE4CD; border: 1px solid #B5B096; border-radius: var(--r); box-shadow: none; }
.canvas-frame[data-musepot="paper"] .node { background: #E5E0C7; border: 1.25px solid #96977D; border-radius: var(--r); box-shadow: none; }

/* 浮层与主提交键：2px 硬边偏移投影，按压下沉 */
.canvas-frame .inspector, .menu, .v-dialog, .sheet, .toast { border-radius: var(--r); box-shadow: 2px 2px 0 var(--ps-hard); }
.btn.primary { box-shadow: 2px 2px 0 var(--ps-hard); }
.btn.primary:active { transform: translate(1px, 1px); box-shadow: 1px 1px 0 var(--ps-hard); }
```

右上角的画布导航器以带矩形的取景框作功能图标，展开后缩略图与四个操作共用一块面板，详见 HANDOFF 的 MP-081。

不得加入：装饰性四角取景框或角标、齿孔或侧边竖线条、撕纸锯齿边、指针光晕、画布暗角、漂浮微尘、画布角落的标语和吉祥物印章。

---

## 3. 选中态与媒体框配方

```css
.canvas-frame[data-musepot] .node.sel { border-color: var(--ps-select); box-shadow: 0 0 0 1px var(--ps-select); }
.canvas-frame[data-musepot] .generation-frame,
.canvas-frame[data-musepot] .clip-view:not(:modal) .clip-frame { margin: 8px; border-radius: var(--r); }
.canvas-frame[data-musepot="paper"] .generation-frame:not(.empty),
.canvas-frame[data-musepot="paper"] .clip-view:not(:modal) .clip-frame { background: var(--ps-film); border-color: var(--ps-film); }

@media (min-width: 768px) and (pointer: fine) {
  .canvas-frame .canvas-tools :is(.icon-btn, .canvas-action),
  .canvas-frame .canvas-context .link-guide .btn,
  .canvas-frame .canvas-zoom :is(.icon-btn, .nav-controls button) { height: 36px; min-height: 36px; }
  .canvas-frame .canvas-tools .icon-btn, .canvas-frame .canvas-zoom .icon-btn { width: 36px; }
}
```

---

## 4. 画布缩放方点阵配方（防缩放平铺失真）

```css
/* 仅放单层 1×1px 方点，允许 JS 内联 backgroundSize: (24 * zoom)px 缩放；不叠加任何伪元素层 */
.canvas-frame[data-musepot="paper"] .canvas-wrap {
  background-color: var(--bg);
  background-image: conic-gradient(from 270deg at 1px 1px, rgba(22, 22, 26, 0.3) 90deg, transparent 0);
}
.canvas-frame[data-musepot="darkroom"] .canvas-wrap {
  background-color: var(--bg);
  background-image: conic-gradient(from 270deg at 1px 1px, rgba(237, 232, 222, 0.14) 90deg, transparent 0);
}
```

---

## 5. Canvas 2D 同色合批 ASCII 渲染器（源自实测引擎）

要点：
1. 将像素比限制在 `dpr = Math.min(window.devicePixelRatio || 1, 1.25)`；
2. 预先按皮肤 5 停靠色插值出 24 级 `lut[]`（见 [assets/ascii-ramps-and-luts.json](assets/ascii-ramps-and-luts.json)）；
3. 每行按相邻同色桶（`runBucket`）拼成长字符串后一次性调用 `ctx.fillText(runText, runStart * cellW, y)`，避免逐字符改 `fillStyle` 造成性能退化。

```ts
for (let r = 0; r < rows; r++) {
  const y = r * lineH;
  let runBucket = -1, runStart = 0, runText = '';
  for (let c = 0; c <= cols; c++) {
    let bucket = -2, ch = ' ';
    if (c < cols) {
      const idx = r * cols + c;
      const b = clamp01(bright[idx]);
      const ci = Math.min(ramp.length - 1, Math.floor(b * ramp.length));
      ch = ramp[ci];
      bucket = ci === 0 ? -1 : accentMask?.[idx] ? lut.length : Math.min(lut.length - 1, Math.floor(b * lut.length));
    }
    if (bucket !== runBucket) {
      if (runBucket >= 0 && runText) {
        ctx.fillStyle = runBucket === lut.length ? scanAccent : lut[runBucket];
        ctx.fillText(runText, runStart * cellW, y);
      }
      runBucket = bucket; runStart = c; runText = ch;
    } else {
      runText += ch;
    }
  }
}
```

---

## 6. 真实参考图采样为 1-Bit 显影亮度图

```ts
const off = document.createElement('canvas');
off.width = cols;
off.height = rows;
const octx = off.getContext('2d', { willReadFrequently: true })!;
const targetAspect = (cols * 0.6) / rows; // 字符物理宽高比 0.6
const srcAspect = img.naturalWidth / img.naturalHeight;
let sw = img.naturalWidth, sh = img.naturalHeight, sx = 0, sy = 0;
if (srcAspect > targetAspect) { sw = sh * targetAspect; sx = (img.naturalWidth - sw) / 2; }
else { sh = sw / targetAspect; sy = (img.naturalHeight - sh) / 2; }
octx.drawImage(img, sx, sy, sw, sh, 0, 0, cols, rows);
const rgba = octx.getImageData(0, 0, cols, rows).data;
// 明亮模式用 1 - luma（暗处着墨）；黑暗模式用 luma（亮处发金光）
```

## 7. 九个原子复用组件契约（Muse 1:1 复现总纲）

为避免同一类控件在不同页面散落多种样式与硬编码色值（导致局部返祖或双皮肤串色），Muse 构建工作台时应只实现以下 **9 个原子组件** 并全站复用，所有颜色严格读取 `DESIGN-TOKENS.css` 语义变量：

| # | 原子组件 | 全站复用场景 | 核心视觉契约与语义变量 |
|---|---|---|---|
| 1 | **`Icon`** | 全站 56 枚界面图标（导航、顶栏、卡内、太阳/月亮/键盘） | 唯一源 `assets/pixel-icons-grid.json`（`16×16 crispEdges`），继承 `currentColor`，零散落手写 `<svg>` |
| 2 | **`BrandMark`** | 首页大标（56/36px）、侧栏顶标（24px）、画布顶栏（22px / 窄屏 9×12 迷你标，生成中砂锅冒烟）、制作进度砂锅（58px） | 源 `musepot-logo-grid.json` 与 `musepot-mascot-grid.json`；顶栏与侧栏施加 `translateY(-2px)` 光学居中；展开侧栏时顶栏自动隐藏避免重复 |
| 3 | **`KeycapButton`** | 主 CTA（生成/保存）、卡内上传键、次按钮（`.btn.line`）、左下 `+`、媒体浮钮 | 圆角 `var(--r)`（`2px`），等宽微字距 `13px`，主键与浮钮带 `2px 2px 0 var(--ps-hard)` 硬投影、按压 `translate(1px,1px)`；浮钮用 `--ps-overlay-bg / --ps-overlay-fg / --ps-overlay-border` |
| 4 | **`SegmentedControl`** | 明暗切换 `[☀\|☾]`（仅侧栏底部与手机首页）、连线列表筛选、弹窗模式、剧本切换、长视频双模式 | 容器 `background: var(--edit); border: 1px solid var(--line); border-radius: var(--r); padding: 2–3px`；选中态统一用 `--ps-pill-bg / --ps-pill-fg / --ps-pill-border` |
| 5 | **`HardwareSwitch`** | 智能长视频开关（`.lv-toggle`）、长视频确认窗与侧栏确认卡的布尔选项（`OptionSwitch`，同名同默认值）及后续布尔开关，不用复选框 | `38×20px` 硬边滑轨（`2px` 圆角、`var(--edit)` 底）+ `14×14px` 方形滑块（`2px` 圆角），开启切 `--ps-pill-bg` + `translateX(18px) steps(2)`，禁止用 `50%` 圆球 |
| 6 | **`Tooltip`** | 收起侧栏气泡（`data-tip`）、画布顶栏气泡（`aria-label`） | 统一 `--ps-tip-bg / --ps-tip-fg / --ps-tip-border`、`2px` 圆角、`2px 2px 0` 硬投影、`13px`；已挂 CSS 气泡的按钮**严禁再写原生 `title`** 防双气泡重叠 |
| 7 | **`Surface`** | 通用卡片、节点卡、浮动创作栏、右键菜单、Toast、Dialog、Sheet、快捷键浮窗 | 统一 `var(--r)`（`2px`），卡片与节点卡纯色无阴影；浮层背景 `--ps-surface`、边框 `--ps-surface-border`、遮罩 `--ps-scrim`、投影 `2px 2px 0 var(--ps-hard)`；Toast 带等宽印章头 `[✓]`/`[!]` 与 `160ms steps(3)` 弹出；严禁写死深色十六进制值 |
| 8 | **`Field`** | 输入框、文本域、下拉选择框、参考虚线槽 | 统一 `2px` 圆角、`--edit` 凹槽底、`--line` 边框；桌面 `14.5–15px`，触屏（`pointer: coarse`）锁定 `16px` 防 iOS 自动放大 |
| 9 | **`AsciiLoader`** | 全站行内 `.spinner`、页面空载 `<MusePotLoader />` | 0 JS 纯 CSS `steps()`：`.spinner` 用 `1ch` 盲文步进（`⠋…⠏`），`MusePotLoader` 用单行 `[▓▒░░░░░░░]` 扫光条 |

---

完整可运行源码对照：
- `src/MusePotEngine.ts`（噪声、LUT、合批渲染、显影场、拉片幕布、瞬态粒子/波纹/连线脉冲控制器）
- `src/MusePot.tsx`（主题 Context、砂锅 SVG、显影组件、加载幕布、事件驱动 FX 覆盖层）
- `src/musepot.css`（全站双皮肤样式）
