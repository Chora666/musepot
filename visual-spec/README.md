# MusePot 视觉与动效交接规范包（Visual Spec Pack）

> 面向下一位无历史聊天的 Muse 构建器。配合本目录与工程源码，即使在仅能接收纯文本或无法直接安装外部代码的环境中，也能 1:1 复刻 **MusePot** 的双皮肤像素网格视觉体系、像素砂锅标识与轻量 Canvas 2D ASCII 动效。
>
> 适用原型：仓库内 `prototype/`（样式总源 `prototype/src/musepot.css`，组件源 `prototype/src/MusePot.tsx`）
> 正式品牌名：**`MusePot`**。像素字标大写渲染为 `MUSEPOT`。早期名称 Onset、POTSHOT 已全部改为 MusePot，只在读取旧数据的迁移代码里出现，界面不得出现。
> 皮肤体系：**明亮模式（`paper`，默认）** / **黑暗模式（`darkroom`）**，仅此两套，不提供多余主题

---

## 1. 阅读与复现顺序

1. **[DESIGN-TOKENS.json](DESIGN-TOKENS.json)** 与 **[DESIGN-TOKENS.css](DESIGN-TOKENS.css)** — 先锁定全站 `paper` / `darkroom` 两套精确色值、阴影、圆角、字阶、断点与动效时序，禁止用相近色替代或退回默认深灰蓝。两套主题变量名逐个对应，组件样式只写 `var()`，色值只进变量表（VISUAL-SPEC §2「颜色只写在变量表里」）。
2. **[VISUAL-SPEC.md](VISUAL-SPEC.md)** — 按页面与构件逐项还原壳层（侧栏/底栏）、像素网格原则（唯一 `2px` 圆角、无模糊阴影、禁止的装饰）、画布舞台（单层方点阵、5 类节点卡、两种模式同为 Muse 蓝的连线、创作栏）及全站 6 大非画布页面。
3. **[assets/](assets/)** — 直接按原数据复刻全部视觉资产（零外部 CDN 依赖）：
   - `musepot-logo-grid.json`：60×12 风格化 ASCII 大 Logo 纯文本像素矩阵（均衡 `5:1` 字标，第 2 位 `U` 融同字重半汤火锅 + 第 6 位 `O` 融铸铁砂锅，无前置红点）
   - `musepot-logo-paper.svg` / `musepot-logo-darkroom.svg`：双皮肤 ASCII Logo 矢量原稿
   - `pixel-icons-grid.json`：全站 56 枚 `16×16` 像素矩阵图标纯文本资产（零外部字体依赖）
   - `musepot-mascot-grid.json`：31×36 铸铁砂锅纯文本像素矩阵，用于卡内制作进度（纯文本渠道也能逐像素还原）
   - `musepot-mascot-paper.svg` / `musepot-mascot-darkroom.svg`：双皮肤矢量原稿
   - `paper-grain.svg`：棉纸纤维噪声 SVG 原件与 CSS Data URI
   - `ascii-ramps-and-luts.json`：Canvas 2D ASCII 字符阶梯与 LUT 色带
   - 不另放手绘总览图：色卡与图标总览已删除，因为它们会和源数据走样。色值以 `DESIGN-TOKENS` 为准，图标以 `pixel-icons-grid.json` 为准，需要预览时从源数据现场生成，不得再提交另画的总览图。
4. **[MOTION-SPEC.md](MOTION-SPEC.md)** — 落实 5 项 Canvas 2D ASCII 动效、生成中砂锅、与无限画布手势共存的零卡顿暂停护栏，以及真机补测口径。
5. **[COMPONENT-RECIPES.md](COMPONENT-RECIPES.md)** — 复制/转译关键纯函数（`gridToRects`、LUT 同色合批 `renderAsciiGrid`、真实参考图采样 `sampleImageToLuminance`、像素网格表面、选中态与方点阵 CSS 配方）。
6. **[screenshots/](../screenshots/)** — 桌面与手机基准截图，黑暗模式见 `darkroom.png`，用于逐页核对视觉层级、留白、对比度与显影效果。

### 原型辅助参数与正式产品边界

| 机制 | 本地原型 | 正式 Muse 空间产品 |
|---|---|---|
| 显影状态 | 由已受理任务驱动 | 仅真实 `running` 任务展示显影，禁止用网址参数触发 |
| `?perf=1` URL 参数 | 仅用于开发者/验收真机读取 FPS 与 calc ms | 仅验收调试可见，正式常规入口严禁显示诊断浮窗 |
| 主题切换（明亮模式 / 黑暗模式） | 侧栏底部（画布页为收窄侧栏的单个图标）与手机首页 | **完全保留**，持久化到当前用户本地偏好；画布顶栏不再放切换 |
| 微尘开关、右下角砂锅印章、左下角英文标语 | 已删除 | **不得恢复**。旧设备上残留的 `musepot-ambient` 本地偏好直接忽略，不需迁移 |

---

## 2. 不可违背的核心美学与产品原则

- **视觉叙事优先（Show, Don't Explain）**：凡是能用视觉图标、材质、光影与状态微动直接传达的控件，绝不堆砌冗余文字标签。例如明暗皮肤切换严格采用纯 **太阳 / 月亮图标**（`[ ☀ | ☾ ]`），仅在无障碍属性 `aria-label` 与悬停 `title` 中保留中文语义；如果某个状态感觉必须靠一大段文字才能解释清楚，优先反检视觉叙事是否还不够到位。
- **零“AI 味”界面**：禁止添加虚假终端标签（如 `SYS:OK`、`TELEMETRY`、`NEURAL ENGINE`）、刺眼霓虹发光或无意义的常驻科幻装饰。
- **像素网格统一**：界面跟 Logo 同一套像素语言：唯一 `2px` 圆角、纯色块、`1px` 实线边、浮层才有 `2px 2px 0` 硬投影、4px 间距节奏、同组控件等高。禁止四角角标或取景框、齿孔或侧边竖线条、撕纸锯齿边、光晕暗角、漂浮微尘、纯装饰的圆点和数字。
- **材质优先于扁平白**：默认明亮模式（`paper`）绝非纯白 `#FFFFFF`，而是「双色油墨」：米白纸 `#F3EEE3`、墨黑结构 `#16161A`，Muse 蓝 `#006FF0` 表示选中与连线，朱砂红 `#C53924` 只给主操作键；黑暗模式（`darkroom`）为同一分工的「双色油墨·夜版」：近黑底 `#0F0F12`、暖白墨 `#EDE8DE`，Muse 蓝 `#3B8BFF` 表示选中与连线，朱砂 `#F0553A` 只给主操作键。
- **正式产品无演练入口**：遵循 `MUSE.md` 产品文案规范，**严禁**在正式界面暴露调试按钮；性能 HUD 仅在验收调试参数 `?perf=1` 下可见，常规界面隐藏。
- **零第三方渲染依赖**：全部动效只用原生 CSS + 内联 SVG + Canvas 2D 实现，不引入 Three.js / WebGL / 外部字体 CDN。
- **性能护栏优先**：画布平移、缩放、拖卡或视频播放期间立即暂停非必要 Canvas 重绘，保障手机手势 ≥ 58fps（对应 `PERFORMANCE.md` P3）。
