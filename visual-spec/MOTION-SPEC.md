# MusePot 动效架构与性能契约（MOTION-SPEC）

### 工作台启动段（L1–L3）

见 prototype/src/Startup.tsx、screenshots/desktop/startup.png、screenshots/mobile/startup.png。宿主启动期间不承诺自定义画面。工作台首次读取超过约 180ms 后才出现居中的 93px 像素砂锅、32px 高 MusePot 字标和 14px 状态文字，间距 24px，继承当前主题。使用已有 CSS 蒸汽和锅盖，轻量入场 140ms，数据就绪立即进入，无强制停留、假进度、原片预载或背景视频。页面切换不重复遮屏。减动效仅保留字标和状态。原型 12 秒超时或断开时可手动重试，只重新读取首屏数据，不能重发生成。启动和视频显影分开验收。

> 宿主可用能力在目标空间逐项核实。
> 性能验收依据：`PERFORMANCE.md`（特别是 P1 按压 ≤ 50ms、P3 手机手势中位数 ≥ 58fps 零冻结、P6 媒体限频）。
> 实现参考：`src/MusePotEngine.ts`、`src/MusePot.tsx`、`src/CanvasVideo.tsx`、`src/pages/Canvas.tsx`。

---

## 1. 动效设计总纲

1. **全部动效基于 Muse 已实测成立的前端技术**：纯 CSS `steps()` / `transform` / `opacity`、内联像素 SVG、Canvas 2D（LUT 同色合批 `fillText` / `fillRect`，DPR 上限 `1.25–1.5`）。**不使用 Three.js / WebGL**。
2. **平时 0% CPU 休眠**：画布底层像素点阵（`MusePotDotGrid`）与顶层 FX 覆盖层（`MusePotFxOverlay`）在无指针跟随、涟漪或瞬态事件时，均为 **0 次 `requestAnimationFrame` 回调**。画布没有常驻漂浮微尘或大面积模糊光晕。
3. **手势与视频绝对优先**：只要画布处于平移、双指捏合、拖拽节点、连线拖拽或卡内视频播放状态（`busy = true`），Canvas 2D 动效层与显影计算立即暂停绘制，且恢复时不补跑积压帧。
4. **严格遵守正式产品文案边界**：FPS/ms 探针仅在 URL 附带 `?perf=1` 时显示，正式界面无任何诊断浮窗。

---

## 2. 五大 Canvas 2D ASCII 动效规格

### 2.1 真实参考图 → 两段式 1-bit ASCII 显影器（`MusePotProgress`）
触发条件：生成节点处于真实 `running` 状态（节点内保留 `role="status"` 且包含后台当前阶段）。

| 阶段 | 后台状态 | 视觉构成 | 渲染机制与开销 |
|---|---|---|---|
| **Stage 1 · 起锅** | 规划中、生成中 | 58px 像素砂锅与实际状态 | CSS 驱动，禁止计时进度条 |
| **Stage 2 · 显影** | 剪辑中、审片中、优化中 | 52×22 字符显影与实际状态 | Canvas 2D，阶段由任务回报驱动，不推算百分比 |

- **真实参考源采样（借鉴 `samplePhoto`）**：
  - 优先取当前生成节点的上游首个图片/视频封面参考（其次取节点自身已有封面），通过离屏 `52×22` Canvas 居中裁切采样亮度 `Float32Array`。
  - 明亮模式自动反相（暗部墨浓、亮部留白纸）；黑暗模式正向（亮部暖白、中段 Muse 蓝、暗部隐入黑底）。
  - **纯文生无图降级**：自动切换为 FBM 噪声热气 + 电影轮廓凝结场（`fillDevelopingField`），绝不报空或黑屏。

### 2.2 视频分块加载 → 胶片逐行显影幕布（`MusePotLoadCurtain`）
触发条件：视频节点从空间后端拉取文件（`clip.state === 'loading'`）。

- 将真实下载进度 `loadedBytes / totalBytes`（无 `Content-Length` 时用平滑不定进度）映射为从上到下凝实的 `42×16` ASCII 胶片底片（两侧不画齿孔列），前沿叠加朱砂/深红显影锋面光带，中央浮现等宽标签 `正在加载… XX%`。
- 进度通知限频 `<= 10 次/秒`（间隔 `>= 100ms`），拉取完成或失败后**立即取消 `rAF` 并卸载画布**。

### 2.3 画布事件驱动 ASCII 粒子、波纹与脉冲层（`MusePotFxOverlay`）
挂载于 `.canvas-wrap` 顶层（`pointer-events: none; z-index: 6`），**事件触发时唤醒 `rAF`，所有粒子/波纹消散后自动清空并停表**：

| 工作室事件 | 触发 API | 视觉效果 | 时长 |
|---|---|---|---|
| **新建节点落位** | `ripple(cx, cy, 72)` | 16 颗交替 `·` / `:` 字符组成的同心点阵涟漪向外缓扩淡出 | `520ms` |
| **连线成功 / 吸附** | `spark(tx, ty, 20)` + `wirePulse(x1,y1,x2,y2)` | 目标端口炸出 20 颗带轻重力的 ASCII 字符火花（`· + * ✦ ∘`）+ 一束 `✦ » › ·` 沿贝塞尔连线流向目标 | `600–850ms` |
| **上传落卡成功** | `spark(cx, cy, 10)` | 图片/视频上传入卡后在卡片中心轻撒 10 颗字符火花，给明确入锅回响 | `550–780ms` |
| **删除节点 / 断开连线** | `scatter(cx, cy, 10)` | 在被删节点中心或连线中点散出 10 颗碎灰字符（`× + · . ∘`），像撕掉一张底片 | `280–380ms` |
| **提交生成任务** | `wirePulse`（全部入边）+ `ripple(cx, cy, 82)` | 上游参考卡片的素材流脉冲涌入媒体卡 + 卡片周围扩散热浪点阵圈 | `850ms` |

### 2.4 成片出锅 1-bit 点阵揭幕（`.musepot-just-revealed`）
触发条件：节点从 `running` 平滑进入完成态且无失败。

- 在 `.generation-frame::after` 上覆盖 4×4px 1-bit 点阵幕布，以 `musepotCurtainReveal 660ms steps(8) forwards` 从上向下退幕揭开真实画面。

### 2.5 生成中的砂锅
- 画布顶栏 Logo 内的砂锅在任一节点 `running` 时进入 `.is-cooking`：蒸汽 `0.75s steps(2)` 提速、炭火闪烁。
- 卡内制作进度 Stage 1 的 58px 砂锅使用 `cooking` 态：蒸汽 `0.9s steps(3)`，锅盖 `0.42s steps(2)` 轻震，火苗 `0.36s` 旺烧。
- 画布角落不放砂锅印章，也不随指针倾斜或点击弹跳；不设微尘开关。

### 2.6 像素噪点交互点阵底纹（`MusePotDotGrid`）
挂载于无限画布 `.canvas-wrap` 最底层（`variant="canvas"`）与非画布全局壳层最底层（`variant="home"`，全站始终最多 1 张底纹 Canvas），零依赖、离屏静态缓存 + 脏矩形局部重绘：

| 场景 | 静态噪点底点 | 交互对比色（3 级锐利像素阶梯） | 桌面与手机分工 |
|---|---|---|---|
| **无限画布（`canvas`）** | 跟随 `(vp.x, vp.y, vp.zoom)`，间距 `clamp(16, 24×zoom, 48)`；4 档世界格点哈希噪点（平移不闪烁） | 黑暗：暖白点底 + Muse 蓝 `#3B8BFF` 点亮、核心暖白 `#EDE8DE`（朱砂淡环）；明亮：墨点底 + Muse 蓝 `#006FF0` 点亮、核心墨黑 `#16161A`（朱砂淡环） | 桌面鼠标半径 `148px` 跟随，静止 `240ms` 淡出停绘；手机单指触碰激起 `160px` 像素涟漪环（`580ms`）散尽停绘 |
| **首页（`home`, `interactive=true`）** | 更淡的 `28px` 固定间距 4 档噪点底点，不干扰文字阅读，侧栏与卡片压在其上 | 高对比品牌撞色——黑暗：Muse 电蓝 `#006FF0 → #3B96FF → #D6EAFF`；明亮：Muse 钴蓝 `#006FF0` + 核心朱砂红 `#C53924` | 桌面鼠标半径 `164px` 轻随（移入侧栏、打开弹窗或聚焦输入框打字时自动静音停绘）；手机触碰 `172px` 涟漪环，不阻挡纵向滚动 |
| **其他非画布页（`home`, `interactive=false`）** | 复用壳层同一张更淡的 `28px` 静态噪点底点（项目、分镜、剧本、灵感、素材、画布列表） | 无动态点亮（纯静态材质连贯） | 零指针监听、零 `rAF`，确保阅读与长文写作绝对安静 |

- **性能硬边界**：DPR 上限 `1.5`；每帧只通过离屏 Canvas 复原上一帧脏矩形并计算局部几十个格点，桌面实测单帧 `< 0.2ms`（预算 `<< 16ms`）；手势拖拽/捏合/视频播放暂停响应；`prefers-reduced-motion` 下仅画静态噪点点阵，0 `rAF`。

---

## 3. CSS 静态交互微动（零 JS 成本）

| 构件 | 动画 | 参数 |
|---|---|---|
| 行内加载 `.spinner` | 等宽 ASCII 盲文步进（`⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏`） | `0.72s steps(1, end) infinite`，宽度锁死 `1ch`，`prefers-reduced-motion` 静帧 `⠿` |
| 页面加载 `MusePotLoader` | 单行密度扫光条（`[▓▒░░░░░░░]` 往复扫过） | `0.96s steps(1, end) infinite`，替代原纯文本 `加载中…`，加载完即卸载 |
| 选中画布节点 | 边框直接切为选中色 `2px` 实线框（明亮 Muse 蓝 `#006FF0`、黑暗 Muse 蓝 `#3B8BFF`），无角标 | 无动画 |
| 全局提示 `.toast` | 复古终端印章头 `[✓]` / `[!]` + 步进弹出 | `translateY(8px) -> 0`，`160ms steps(3, end)`，印章 `180ms steps(2)` |
| 语音电平 `.voice-meter` | 硬边阶梯像素块 VU 刻度条 | `width: 3px; border-radius: 0`，2px 实块 + 1px 镂空横纹，等宽计时 |
| 选中/悬停连线 | `stroke-dasharray: 6 6` 沿线流动 | `1.4s linear infinite` |
| 端口悬停 | 顺时针微旋放大 | `transform: scale(1.08) rotate(90deg)`, `180ms cubic-bezier(0.2,0.8,0.2,1)` |
| 明亮模式创作栏出现 | 步进显影 | `190ms steps(3)`，透明度 0.7 → 1，位置固定 |
| 黑暗模式创作栏出现 | 轻量显影浮现 | `180ms cubic-bezier(0.2,0.85,0.2,1)` |
| 无障碍降级 | `@media (prefers-reduced-motion: reduce)` | 全部 CSS 动画 `none !important`，Canvas 动效跳过 `rAF` 仅绘制单帧静态 |

---

## 4. 真机验收与补测口径（对接 `PERFORMANCE.md` 与能力交接文档 §7）

交付前需在目标 **Mac 与 iPhone 真机** 附带 `?perf=1` 补测以下数据并如实填表（本地浏览器模拟结果不可替代真机）：

| 测项 | 场景 | 验收目标 | 记录字段 |
|---|---|---|---|
| **M1 静态/空闲** | 画布与首页静止 | `0 rAF/s`（点阵与 FX 均停绘），无持续耗电 | 设备、系统、空闲 CPU |
| **M2 手势共存（P3）** | 连续平移 / 捏合 / 拖卡各 3 轮 × 5 秒 | 中位数 ≥ 58 fps，最长停顿 ≤ 100ms，手势期间点阵跟随与 FX 层暂停 | `panFps` / `pinchFps` / `dragFps` / `longestPauseMs` |
| **M3 事件爆发与点阵跟随** | 鼠标连续划过画布/首页、手机单指触碰涟漪、连续新建/连线 10 次 | 单帧 calc ≤ 2 ms（点阵局部重绘目标 < 1ms），55–60 fps，静止/散尽 1 秒内自动归零休眠 | `fps` / `calcMs` / 停绘确认 |
| **M4 显影共存** | 单卡进入 Stage-2 真参考图显影 + 平移画布 | 静止 ≥ 30 fps（建议 55+），平移时显影暂停且手势无卡顿 | `fps` / `calcMs` / 显影是否取到真实参考图 |
| **M5 拉片幕布（P6）** | 冷缓存点击加载历史视频至就绪 | 进度通知 ≤ 10 次/秒，就绪后立即销毁 Canvas，无双音轨或重读 | `fileBytes` / `coldReadyMs` / `warmRequests === 0` |
