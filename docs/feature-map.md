# MusePot 功能与实现对照表

先按功能编号查这一张表，再按 [MUSE.md 的十步顺序](../MUSE.md#十步复现与验收对照) 搭建。MP 编号标识功能，步骤表示何时实现，T、F、LV 等编号表示用什么方法验收。一个功能可以有多项检查，同一检查也能验证多个功能。调整步骤、改名、换实现时保留原编号，新增功能分配新号，删除后在变更记录中保留旧号，不复用。编号只用于交接和报告。

- **实现**列相对 prototype/，skills/、tools/、docs/ 和根目录文件除外。文件后的 # 指向代码中的函数或路由。前端列给出操作入口，服务列给出数据处理或宿主接入的参考位置。宿主可以选用等效服务，交付时须指出实际实现与读回位置。只有规则或能力探测的行不表示平台已接通。
- **图**列写 screenshots/ 内文件名，省略扩展名。普通名称覆盖 desktop、mobile 和已有英文同名图。interactions/ 为单张过程图。无独立画面的功能标为「无」，用实测记录验证。看图步骤见 [操作剧本](simulation.md)。
- **验收**列对应 [操作用例](../HANDOFF.md)、[自检表](../ACCEPTANCE.md) 和 [长视频规则](../skills/README.md)。按编号记录当前版本的操作、结果和证据。复用检查时分别说明关联功能，不能用一张截图证明数据已保存或任务已执行。数据归属查 [数据模型](data-model.md)，委托与返回查 [生产服务](generation-api.md)。

安装必须接通可用服务，验收止于真实调用之前。第 0 轮把 [服务接线表](generation-api.md#安装接线与零派发验收) 交给构建器，先明确 13 项的处理分支、隔离副本和截停位置。第 2 轮核对 MP-026、035、037，第 3 轮核对 MP-048、049、057、063、068、085、088，第 4 轮按 MP-070 对照同一生效构建的 services、功能回读和生产检查。正式入口 403 只证明门禁。MP-063 普通问答与 MP-085 多步委托分开取证，委托隔离与回调身份未核实的分支保持关闭。

MP-084 在真实事件追加前后两次回读正式入口，核对同步和交付的调用方身份。MP-070 只接受同构建有效输入抵达实际调用边界的证据，参数错误、资源不存在、服务关闭等拒绝单列。MP-063 普通问答与 MP-088 摘要须分别直连推理并同步返回。MP-088 在隔离副本预置已完成的虚构历史以触发摘要。

## 创作与交接核查

MP-084 的同步和回读使用 [sync.mjs](../prototype/install/sync.mjs) 与 [progress.mjs](../prototype/install/progress.mjs)。MP-070 的 13 项服务、MP-063/085 分流、MP-088 摘要及委托回调共用 [services.mjs](../prototype/install/services.mjs)。三份原件随暂存目录交接，只在服务端导入。随请求附完整 ZIP 时直接核对该包，不另取仓库。用 [离线用例](../tests/space-runtime.test.mjs) 复核协议，再按 I1、T17 和各服务所属检查核对实际宿主绑定。

原「Muse 交接待核清单」已并入本版功能行。下表从原型检查定位到宿主复验。界面截图、隔离后台回执和目标空间结果分别记录。空白报告不预填通过。

| 本地证据 | 功能编号 | 目标空间复验 |
| --- | --- | --- |
| [UX01–UX05](../prototype/tests/writing-entry.mjs) | MP-035、027、063、025、007 | 依次执行 F19–F23，核对助手、置顶、侧栏、速记、首页，另验 B16 |
| [CT1–CT10 与画布文本 I2](../prototype/templates/README.md) | MP-083、017、033、035、036、039 | F24、F25，B12、B13。画布 I2 为原型用例名，与安装检查 I2 分开 |
| [FD0–FD9、FD13–FD14](../prototype/templates/direction.md#本地核查) | MP-086、087、014、079 | F26、B14，复核来源、双语、项目隔离、阶段和旧编号 |
| [FD10–FD12](../prototype/tests/workspace-agent.mjs) | MP-085、086、087 | T17、F27、B15，验证 41 项查询和逐条启用 |
| [FD15–FD16](../prototype/templates/direction.md#本地核查) | MP-032、036、083 | F24、F26、V5，查英文场景选择、载入剧本及选择边框 |
| [安装入口](../HANDOFF.md#安装进度页--mp-084)、[会话记忆](../ACCEPTANCE.md#agent-会话与记忆验收) | MP-084、088 | I1、L1 和 T17 内的 T01–T05 |

## 后台复验索引

轻量验证包仅附本表和自检表供查编号。下文涉及原型、截图、工具、Skill 和其他设计稿的路径均指同版完整仓库。单独复验时从 [验证入口](../verification/README.md) 开始。
B01 核对导入会话、两轮 ID 对照与独立回读，B07 复算原始 ZIP。其余场景绑定同轮动作回执。交付检查须从私有附件重新计算，只有汇总表时不能认定通过。

按 [B01–B16](../verification/scenarios/cases.json) 的 features 字段反查关联功能。执行 `node tools/muse-check.mjs --feature MP-050` 可见对应 B08、B09。场景共用本表现有编号，不改变产品范围。镜头、节点和文件计数从宿主回读，不能从界面推断。具体执行边界见 [验证套件](../verification/README.md)。

## 空间、数据与首屏

| 编号 | 步骤 | 功能与入口 | 前端或规范 | 服务或规则 | 数据归属与应见结果 | 异常与回读 | 图 | 验收 |
|---|---|---|---|---|---|---|---|---|
| MP-001 | 0 | 私人旁聊接管安装与目标核实 | MUSE.md IMPLEMENTATION-PRINCIPLES.md docs/space-install.md prototype/space/entry.tsx | server/production.ts#features tools/space-source.mjs | 主聊自动新建或续用唯一私人旁聊，旁聊直接接单，核对账号、唯一空间、存储、读写和委托能力 | 核实接单回执，不重复建聊或建空间，边界不明停止写入，缺能力单列 | 无 | I1 S1 |
| MP-084 | 0 | 安装进度与旁聊回退 | prototype/install/index.html prototype/space/entry.tsx | prototype/install/progress.mjs prototype/install/sync.mjs prototype/install/view.mjs tools/muse-check.mjs | 首装各入口铺满视口，按交流语言展示同一账本的十步进度，待确认时暂停动画并提示返回 Muse 对话，宿主核验交付后才加载工作台 | 返工、断线、摘要与账本不符或状态缺失不放行，无法同步时在同一私人旁聊回报 | install | I1 L1 |
| MP-089 | 0 | 安装加速与正常安装回退 | prototype/install/index.html | tools/install-plan.mjs verification/scripts/sidechat.py | 私人旁聊核实能力后分工准备，主代理验收回执，唯一构建者按原十步写入 | 缺能力直接正常安装，异常停用加速并按原账本续做，回读与验收不减项 | install | I1 L1 |
| MP-002 | 0 | 核定安装或升级版本 | UPGRADE.md | version.json | 固定来源、修订、数据与规则版本，核对构建器收件、原件摘要、实际入口及生效证据 | 不得混版、照摘要重写或用重复回执代替验收 | 无 | I2 |
| MP-003 | 0 | 加载工作台内置规则 | skills/README.md | version.json skills/musepot-editor/SKILL.md skills/manifest.json tools/video-workbench.mjs | 当前工作台核对模式、正文与摘要，剪辑规则另核 | 缺件或摘要不符停用对应模式，不全局安装 | 无 | LV1 I1 |
| MP-004 | 1.1 | 项目归属与共享文件 | shared/model.ts | server/db.ts server/files.ts | 按项目、画布、节点和文件 ID 读写 | 同名不混用，回收项目后共享原件仍可读 | 无 | S1 S3 F14 |
| MP-005 | 1.1 | 自动保存与断点恢复 | src/drafts.tsx src/resume.ts | server/recovery.ts server/db.ts | 草稿和最后位置按对象保存，重开可接续 | 断网、拒写或冲突保留未确认稿 | 无 | T1 S2 P4 |
| MP-006 | 1.2 | 冷启动、热启动与重试 | src/Startup.tsx | src/api.ts | 普通慢启动显示「烹饪中…」或「Cooking…」，画布恢复保留具体说明，分开记录宿主和工作台耗时，缓存命中后可操作 | 超时可重试，尊重减少动效 | startup | L1 L2 L3 |
| MP-007 | 1.2 | 主页、导航与返回 | src/App.tsx src/pages/Home.tsx | src/router.ts src/resume.ts src/transport.ts prototype/space/entry.tsx server/index.ts#previews | 按内容宽度重排，标题下先显示继续创作横幅，只用最后打开的项目，手机单图，平板与电脑按宽度拼图，恢复上次位置 | 缺图保留接续，不跨项目，不预载视频，旋转、后退不白屏 | home home-agent | F1 T8 V1 V2 P1 P2 F23 |
| MP-090 | 1.2 | 关于 MusePot | src/App.tsx src/pages/Home.tsx | src/ui.tsx#Sheet LICENSE version.json | 左栏底部「关于」，收起为信息图标，手机工作台页尾进入。版本号与 Git 标签、交接包文件名一致，查看作者、MIT 和 GitHub | 仅主动打开外链，关闭保留原页与草稿，无需联网查看署名 | about | F1 T15 |
| MP-008 | 1.2 | 双主题和通用控件 | src/musepot.css src/MusePot.tsx | src/MusePotEngine.ts | 主题、焦点、下拉菜单、触控热区一致 | 不支持定制菜单时保留原生选择 | darkroom home library-detail | V4 F9 |
| MP-009 | 1.2 | 界面语言与正式文案 | src/i18n.ts | shared/i18n-en.ts | 参考编号、用途和生成方式随界面语言显示，提交保留原编号，自动提示标签按描述语言生成 | 检查英文溢出、确认与重编、结果详情及旧内部标记 | home shots canvas composer confirm video-preview | V5 T15 |
| MP-074 | 1.2 | 全局快捷键与搜索 | src/App.tsx | src/drafts.tsx src/ui-store.ts | 快捷键进入搜索、速记、侧栏或执行保存与撤销 | 输入中和模态框内不误触 | home ideas | F1 T8 S2 |

## 项目与画布

| 编号 | 步骤 | 功能与入口 | 前端或规范 | 服务或规则 | 数据归属与应见结果 | 异常与回读 | 图 | 验收 |
|---|---|---|---|---|---|---|---|---|
| MP-010 | 1.3 | 快速创作 | src/pages/Home.tsx | server/index.ts#/api/projects/quick-create server/db.ts#tx | 自动编号并一次保存项目与首张画布，直接进入 | 连点不重复，失败不留半个项目 | quick-create | F14 |
| MP-011 | 1.3 | 新建项目与系列 | src/pages/Projects.tsx | server/index.ts | 独立作品可不选系列，有系列时可切回独立 | 空系列不显示多余选择框 | projects | F2 |
| MP-012 | 1.3 | 项目筛选、列表与封面视图 | src/pages/Projects.tsx | src/api.ts | 类型、状态与列表视图可切换，封面占位同宽 | 无图、坏图时标题仍对齐 | projects projects-grid | F16 F2 |
| MP-013 | 1.3 | 项目重命名与归档 | src/pages/Projects.tsx src/pages/Project.tsx | server/index.ts | 两处菜单更新同一项目，引用 ID 不变 | 刷新核对同名项目和旧链接 | project-export project-home | F14 S3 |
| MP-014 | 1.3 | 项目内画布、分镜、写作、资料 | src/pages/Project.tsx | src/router.ts src/resume.ts | 首页四张等大像素卡，上排画布、分镜，下排写作、资料，页签同序，继续创作直达上次位置 | 切项目不串画布和选中状态 | project-home project-canvases | F14 T8 F26 |
| MP-015 | 1.3 | 画布列表与新建 | src/pages/Canvas.tsx | server/index.ts | 画布按 project_id 归属，历史画布可重开 | 不按同名项目推断归属 | canvases project-canvases | F14 T4 |
| MP-016 | 1.3 | 平移、缩放与适应全部 | src/pages/Canvas.tsx | src/pages/canvasGeometry.ts | 保存视口，单指移动、双指缩放 | 松指、取消、旋转不跳位，移动中零写入 | canvas | T4 V3 P3 P5 |
| MP-081 | 1.3 | 画布导航器 | src/pages/CanvasNavigator.tsx | src/pages/Canvas.tsx#zoomAt | 右上角单入口，桌面默认展开记偏好，手机默认折叠。点图或拖框定位，百分比复位 | 负坐标、侧栏和旋转后视野一致，定位不改卡片或重载媒体 | canvas navigator darkroom | F17 T4 V3 P3 |
| MP-017 | 1.3 | 新建、选择、双击编辑节点 | src/pages/CanvasCards.tsx | src/pages/Canvas.tsx | 类型、名称分开，双击已有卡编辑，空白收起 | 取消不建卡，播放器操作不抢焦点 | inspector composer | T13 F4 F25 |
| MP-018 | 1.3 | 框选、拖动、缩放卡片与撤销 | src/pages/Canvas.tsx | src/pages/canvasGeometry.ts | 节点尺寸和世界坐标重开一致，分镜组整体移动 | 负坐标、缩放、撤销后线头仍贴边 | canvas | T3 T4 F4 P5 |
| MP-075 | 1.3 | 节点复制、删除与还原 | src/pages/Canvas.tsx | server/index.ts#/api/canvas/:id/duplicate server/recovery.ts | 复制得到独立节点，删除同步关联边 | 撤销恢复原连接，不删共享文件 | canvas | F4 S3 |
| MP-076 | 1.3 | 批量导入图片与视频 | src/pages/Canvas.tsx | server/files.ts | 按一次选取和落点排列媒体节点 | 上传完成先后不改变落点，导入视频可播放 | video | F4 T12 |
| MP-019 | 1.3 | 左入右出与端口吸附 | src/pages/Canvas.tsx | src/pages/canvasGeometry.ts server/inputs.ts#connectInput | 右出口到左入口，保存有向边，与屏幕位置无关 | 自连、同侧、非法来源拒绝，移动不反向 | connections | T14 F4 |
| MP-020 | 1.3 | 拖空创建上游或下游 | src/pages/Canvas.tsx | server/index.ts#/api/canvas/:id/extend server/inputs.ts#connectInput | 由起始端口决定方向，选类型后建卡连线 | 点空白取消，撤销一次还原 | upstream extend | T14 F4 |
| MP-021 | 1.3 | 管理连线与调整参考顺序 | src/CanvasInputs.tsx src/pages/Canvas.tsx | shared/canvasInputs.ts server/inputs.ts#retarget server/inputs.ts#reorderInputs | 直接点缩略图，定位、改接、排序或断开 | 刚连即断再连，刷新核对顺序和输入 | connections composer | T4 T14 |
| MP-022 | 1.3 | 分镜上画布与反向编组 | src/Studio.tsx src/pages/Canvas.tsx | server/gen.ts#sendShots server/studio.ts#groupShot | 同源重复发送复用节点，反向编组保留来源 | 重新打开核对节点数和组位置 | shots inspector | T3 T4 |
| MP-023 | 2 | 原稿差异与选择性同步 | src/SourceReview.tsx | server/sources.ts#syncNode | 以来源快照比较差异，按字段采用 | 源稿已删、冲突或确认过期时保留手改 | interactions/source | T5 F5 |
| MP-024 | 2 | 上游修改提示 | src/pages/Canvas.tsx | shared/canvasInputs.ts#changedInputs | 直接和间接下游显示影响，保留原结果 | 循环终止，撤回提示消失，不自动派发 | inspector | F8 |

## 写作、分镜、素材与导出

| 编号 | 步骤 | 功能与入口 | 前端或规范 | 服务或规则 | 数据归属与应见结果 | 异常与回读 | 图 | 验收 |
|---|---|---|---|---|---|---|---|---|
| MP-025 | 2 | 首页速记与附件 | src/pages/QuickCapture.tsx | server/files.ts server/index.ts | 助手文字仅回填草稿，保存后文字、类型、标签和附件进入灵感 | 空态可用，展开不挤动首页 | home quick-note | F1 F22 |
| MP-026 | 2 | 语音输入 | src/pages/QuickCapture.tsx src/pages/VoiceButton.tsx src/dictation.ts | server/dictation.ts | 将确认的转写交给当前输入框 | 权限或转写不可用时保留手输 | home | F1 |
| MP-027 | 2 | 灵感检索与分类 | src/pages/Ideas.tsx src/categories.tsx | server/index.ts#/api/categories | 素材库管理灵感、标签和自定义类型，置顶图钉常亮 | 旧入口仍可达，重名不覆盖 | ideas idea-detail | F1 F14 F20 |
| MP-028 | 2 | 灵感关联、合并与转项目 | src/pages/Ideas.tsx | server/index.ts#/api/ideas/merge server/index.ts#/api/ideas/:id/to-project | 维护灵感互链和项目引用，允许独立项目 | 合并后复查原有引用 | idea-detail board | F1 F2 S3 |
| MP-077 | 2 | 灵感上画布 | src/pages/Ideas.tsx src/pages/Home.tsx | server/gen.ts#sendToCanvas server/sources.ts#ideaFields | 按灵感标识定位来源并带入内容 | 改稿再发送时保护画布手改 | ideas canvas | F1 T5 |
| MP-029 | 2 | 项目概览与灵感板 | src/pages/Project.tsx | server/index.ts | 项目简介、背景资料和引用笔记按项目存储 | 同一灵感跨项目不覆盖各自备注 | overview board | F2 F14 |
| MP-030 | 2 | 上传、更换与移除封面 | src/pages/Project.tsx | server/files.ts | 项目引用封面，列表与网格同步 | 取消不替换，移除不误删共享文件 | cover-upload cover-replaced projects-grid | F2 F16 |
| MP-031 | 2 | 故事正文与历史 | src/pages/Project.tsx src/drafts.tsx | server/db.ts server/index.ts | 保存正文和最近 30 版，返回续写 | 离开前未保存的内容可恢复 | story | T1 S2 S3 |
| MP-032 | 2 | 大纲、场景与分镜筛选 | src/pages/Project.tsx | server/studio.ts | 依次定位场景、镜头，汇总时长 | 删除场景保留原镜头 | outline shots | T2 S3 F24 |
| MP-033 | 2 | 自由剧本编辑 | src/pages/Project.tsx | server/index.ts | 保存剧本元素类型、顺序及正文 | 切页、重开核对内容和顺序 | script | T1 T8 S2 F24 |
| MP-034 | 2 | 项目设定与系列继承 | src/pages/Project.tsx | server/index.ts | 按归属读取，系列只读，项目可编辑 | 修改项目不回写系列 | bible | F3 |
| MP-083 | 2 | 双语创作模板与个人模板 | src/TemplateLibrary.tsx src/TemplateButton.tsx | shared/creationTemplates.ts prototype/templates/index.json server/ai.ts#appendCandidates | 12 套模板分阶段调用，剧本、分镜、Agent 共用，逐行采纳 | 取消零写入，文件重号拒绝，缺项目不追加，失效引用重选 | template script | F24 F25 |
| MP-086 | 2 | 影视题材 | src/DirectionPicker.tsx src/pages/Project.tsx | shared/genres.ts shared/agentDirection.ts | 按项目读回 28 种题材，伪纪录片兼容旧编号 | 无匹配不强加，冲突重读，跨项目隔离 | direction shots | F26 F27 |
| MP-087 | 2 | 导演风格 | src/DirectionPicker.tsx src/pages/Canvas.tsx | shared/direction.ts#resolveDirection shared/agentDirection.ts | 13 种风格与题材独立，写作和镜头阶段分开 | 手选优先，自动不覆盖设定，关键词未经确认不应用到对话 | direction template | F26 F27 |
| MP-035 | 2 | 写作辅助、润色与采纳 | src/ai.tsx src/AiRows.tsx src/WritingRail.tsx | server/ai.ts#runAi server/ai.ts#appendCandidates | 输入区常显，默认全部 16 项，发送获准选区、引用和设定，按勾选项确认写入 | 取消、迟到或冲突不覆盖原稿 | story script writing | T7 F3 F19 F25 |
| MP-079 | 2 | 六段式镜头提示词润色 | src/NodeComposer.tsx src/pages/Project.tsx | server/ai.ts#shot_prompt shared/skillIndex.ts | 从文本卡、生成卡、写作或分镜调起，得到分段候选 | 采纳前不改原文，不派发媒体生成 | composer shot-advanced | F3 T7 F26 |
| MP-036 | 2 | 镜头基础参数与高级选项 | src/Studio.tsx src/pages/Project.tsx | server/studio.ts | 先场景、台词，展开填写其他字段与声音引用 | 收起、切镜和重开不清空旧字段 | shot-basic shot-advanced | F15 T2 F24 F26 |
| MP-037 | 2 | 分镜智能关联 | src/Studio.tsx | server/associations.ts#analyze server/associations.ts#verifyAnalysis | 在项目内分析，列出参考、版本、用途、依据 | 无结果、分析失败、来源变化均可辨认 | smart-links | F12 |
| MP-038 | 2 | 指定关联 | src/Studio.tsx | server/associations.ts#currentReferences server/studio.ts#render | 手选分镜并分配用途，跟随或固定版本 | 切换模式和确认页临时移除不改原关联 | interactions/context confirm | F12 T9 |
| MP-078 | 2 | 独立创作 | src/Studio.tsx | server/associations.ts | 只保留本镜与主动附件，不自动带入背景 | 切回指定关联时原选择还在 | interactions/context | F12 |
| MP-039 | 2 | 素材列表与筛选 | src/pages/Library.tsx | server/index.ts | 按媒体形式、用途和检索词组合查询 | 空库不混入样本，项目范围可复核 | library-empty library | F9 F14 F25 |
| MP-040 | 2 | 素材详情与附件管理 | src/pages/Library.tsx src/Media.tsx | server/files.ts prototype/space/bridge.ts | 空间上传按块用宿主 SDK 编码，添加、查看或移除附件，保留顺序与标签 | 失败可重试，共享文件仍可读 | library-detail library-scene library-prop library-reference | F9 |
| MP-041 | 2 | 画布和分镜预览入库 | src/SaveReference.tsx src/Takes.tsx | server/files.ts#saveReference | 将选定版本原件存为参考，复用文件 | 并发点按不重复，不可读时不报成功 | library-saved video-preview | F13 |
| MP-042 | 2 | 回收站与恢复 | src/pages/DataPanel.tsx | server/recovery.ts#recycle server/recovery.ts#recover | 保留删除状态及关联，按对象恢复 | 恢复不串项目，检查孤儿引用 | 无 | S3 |
| MP-043 | 2 | 整库备份与导入 | src/pages/DataPanel.tsx | server/archive.ts server/io.ts | 在隔离库核对 JSON、ZIP、附件及合并 | 坏包或冲突不覆盖原数据 | 无 | S3 U2 |
| MP-044 | 2 | Markdown 导入与导出 | src/pages/DataPanel.tsx src/pages/Project.tsx | server/io.ts#importMarkdownIdeas server/io.ts#projectMarkdown prototype/space/bridge.ts | 按 UTF-8 原文导入灵感，导出含最新修改的原稿 | 核对中文与空字段，原内容保留 | story | S3 |
| MP-045 | 2 | 单片工作流交接 ZIP | src/pages/Projects.tsx src/pages/Project.tsx | server/projectPackage.ts#exportProject | 项目菜单导出快照、图关系、历史、原件及校验清单 | 缺件明示，另目录解压，不含其他项目 | project-export | F16 |
| MP-082 | 2 | 导入项目交接包 | src/pages/Projects.tsx src/pages/ProjectImport.tsx | server/projectImport.ts docs/project-package.md | 新项目中选择 ZIP，核对 v2 全包，确认后另建项目 | 旧包、损坏、越界引用拒绝，展示并下载校验报告，取消无写入 | project-import project-import-error | F18 |

## 生成、播放器与长视频

| 编号 | 步骤 | 功能与入口 | 前端或规范 | 服务或规则 | 数据归属与应见结果 | 异常与回读 | 图 | 验收 |
|---|---|---|---|---|---|---|---|---|
| MP-046 | 3.1 | 图片和视频输入卡 | src/NodeComposer.tsx src/CanvasInputs.tsx | server/inputs.ts#resolveInputs | 组合指令、文字与媒体，保留来源顺序 | 不可读引用不得伪装成已传图 | composer | F6 T9 |
| MP-047 | 3.1 | 分镜与快速生成确认 | src/Takes.tsx src/Studio.tsx src/DurationInput.tsx | server/studio.ts#render server/production.ts#prepareProduction | 确认前冻结来源、参数和授权上限 | 取消、超限、报价变化零派发 | confirm | T9 S4 S5 |
| MP-048 | 3.1 | 生成图片 | src/NodeComposer.tsx src/Studio.tsx | server/production.ts#prepareProduction | 单次授权后按原任务回写图片原件 | 无原生回执不声称成功 | confirm | T10-image F6 |
| MP-049 | 3.1 | 普通视频生成与时长 | src/Studio.tsx src/DurationInput.tsx | server/production.ts#prepareProduction | 分列指定、实际提交和实测秒数 | 时长不符明确提示，不能暗改档位 | video confirm | T10-video T9 S4 |
| MP-050 | 3.1 | 任务查询、失败与恢复 | src/Studio.tsx | server/gen.ts#handleCallback server/production.ts#checkInterrupted | 冻结唯一请求，重开只查原任务，重复回执只写一次 | 断网不重派，失败保留旧成品 | inspector | T6 S4 S5 |
| MP-051 | 3.1 | 版本选择与采用成品 | src/Takes.tsx | server/studio.ts#adopt | 选定版本回到对应镜头和画布 | 旧版可读，不移动邻近镜头 | interactions/adopt inspector | T6 T11 |
| MP-052 | 3.1 | 视频封面、播放与放大 | src/CanvasVideo.tsx | server/index.ts server/files.ts | 点封面编辑，中央播放，放大复用同一读取 | 退出不中断，核对时间、声音与热缓存 | video video-preview | T11 T12 V2 P6 |
| MP-053 | 3.1 | 保存与下载 | src/DownloadButton.tsx src/CanvasVideo.tsx | src/download.ts prototype/space/bridge.ts | 网页、Mac、手机各保留一个视频保存入口 | 验证实际文件落点，打开系统菜单不算已保存 | video-preview | T12 |
| MP-054 | 3.2 | 智能长视频开关 | src/LongVideo.tsx src/NodeComposer.tsx | shared/longVideo.ts | 输入卡与分镜按时长统一，自动或超过 10 秒可开 | 10 秒及以下禁用，切图后不残留 | long-video | F7 LV20 |
| MP-055 | 3.2 | 确认时单选制作模式 | src/Takes.tsx src/LongVideo.tsx | shared/longVideo.ts skills/video-workflow.md | 只装配选中模式和共同规则 | 双选、缺选或提示词越权须拦截 | long-director long-video | F7 LV2 |
| MP-056 | 3.2 | 自动规划成片时长 | src/LongVideo.tsx | skills/auto-duration.md server/longVideo.ts#planVideo | 仅自动时追加规划，先给依据再冻结 | 固定秒数不附自动规则，规划越界不制作 | long-auto | LV20 |
| MP-057 | 3.3 | 分段规划与后台委托 | src/LongVideo.tsx | server/production.ts#prepareProduction server/longVideo.ts#planVideo skills/video-workflow.md | 一次确认，按场面、参考和裁切余量规划 | 版本变化、缺图、规则截断阻断 | long-video | LV3 LV4 T16 |
| MP-080 | 3.3 | 长视频质检档位与续拍判断 | shared/skillIndex.ts | docs/agent-skill-index.json skills/video-workflow.md | 默认严格，仅显式要求才用轻量草稿，按段核实续拍能力与参考 | 不凭参数存在强行续拍，草稿不能代替完整验收 | 无 | I1 LV1 LV3 |
| MP-058 | 3.3 | 一镜到底续段 | skills/musepot-long-take/SKILL.md | tools/video-workbench.mjs | 读尾段运动与身份，调整下段文字和参考，逐帧核算 | 无法判读远景时保留未知，禁止强推断 | long-video | LV12 LV13 LV16 |
| MP-059 | 3.3 | 接缝修复与正常速度审片 | skills/musepot-long-take/SKILL.md | tools/video-workbench.mjs | 分区核对位移、光色、纹理、环境音及同步，保存前后版 | 盲审封存，退化回退，返工后复验 | 无 | LV14 LV15 LV17 LV18 LV19 |
| MP-060 | 3.3 | 智能导演与人物连续性 | skills/musepot-director/SKILL.md | tools/video-workbench.mjs | 按剧情换机位，核对人物、远景重现及接点 | 返工后两侧重看，不沿用旧证据 | long-director | LV5 LV7 LV8 LV9 |
| MP-061 | 3.3 | 导演动作因果与物体轨迹 | skills/musepot-director/SKILL.md | tools/video-workbench.mjs | 分阶段验证动作、道具遮挡、结果 | 缺帧、先果后因、重现错物拦截 | 无 | LV10 LV11 |
| MP-062 | 3.3 | 长片成品交付 | src/LongVideo.tsx | server/production.ts server/studio.ts#render | 单文件校验摘要、实际帧数和原任务归属 | 不符不采用，重开复读原文件 | 无 | LV6 T16 |

## 侧栏、剪辑与交付

| 编号 | 步骤 | 功能与入口 | 前端或规范 | 服务或规则 | 数据归属与应见结果 | 异常与回读 | 图 | 验收 |
|---|---|---|---|---|---|---|---|---|
| MP-063 | 3.4 | 侧栏对话、队列与引用 | src/Muse.tsx | server/chat.ts#send server/chat.ts#check | 星光助手替代三个预设，菜单紧贴＋上方，可多选上传任意文件或引用已有素材，按对话保留草稿和消息快照，首发建会话时同步迁移草稿和队列，排队可撤回 | 附件可移除、下载，不自动入素材库，重开不重发，普通问答不触发生成 | muse home-agent | T17 F21 |
| MP-085 | 3.4 | 全局工作台 Agent 与按需索引 | src/WorkspaceAgent.tsx src/Muse.tsx | docs/agent-skill-index.json server/agentKnowledge.ts#routeAgent server/workspaceAgent.ts#queryFor server/agentPlans.ts#decide shared/workspaceAgent.ts | 每次发送冻结页面，按需补查，目标定位，六种计划可确认、读回和整组撤销 | 越界、过期、缺模块或未确认不能写；触发 GA1–GA8，宿主另验 | workspace-agent | T17 F27 |
| MP-088 | 3.4 | Agent 会话列表、记忆与原文检索 | src/Muse.tsx | server/chatMemory.ts server/chat.ts server/workspaceAgent.ts | 会话内按项目隔离，摘要版本与覆盖点随消息保存，关键词按需查原文 | T17 内另跑 Agent T01–T05，摘要失败保留旧版，跨会话不串写 | agent-history | T17 |
| MP-064 | 3.4 | 侧栏采用到画布 | src/Muse.tsx | server/chat.ts#apply server/chat.ts#unapply | 采用一次添加对应节点和有向边 | 重复采用不复制，一步撤销 | muse | T17 T14 |
| MP-065 | 3.4 | 侧栏生成与成片采用 | src/MuseGen.tsx | server/chat.ts#confirm server/chat.ts#cancel server/chat.ts#applyTake | 确认模式、时长和参考后委托，结果回到原对话 | 取消不派发，重复确认查原任务 | muse-gen | T18 LV2 LV20 |
| MP-066 | 3.4 | 新建剪辑节点并连接素材 | src/Editing.tsx src/pages/Canvas.tsx | server/inputs.ts server/editing.ts#startEdit | 接图片、视频和文字，排序，正文可代替卡下要求 | 断开可撤销，原片不可读时不执行 | editing | F10 T14 |
| MP-067 | 3.4 | 侧栏提出剪辑草稿 | src/Muse.tsx src/Editing.tsx | server/chat.ts server/editing.ts | 图文、视频与模板落到同一张剪辑卡 | 确认前只建草稿，不派发生成 | editing muse | F10 |
| MP-068 | 3.4 | 智能剪辑、审看与返剪 | src/Editing.tsx | skills/musepot-editor/SKILL.md server/editing.ts#checkEdit server/editing.ts#checkTimeline | 根据获准画面执行，输出同卡新版本，记录来源和剪辑过程 | 关页可追溯，失败保留旧版，不调用生成 | editing | F10 F11 |
| MP-091 | 3.4 | 静态粗剪模板 | src/Editing.tsx src/Muse.tsx | shared/editing.ts server/editing.ts#checkTimeline skills/musepot-editor/SKILL.md | 纯图片按序静帧硬切，可按文字安排节奏，核对净帧后原卡回写 | 混合视频时提示切换普通剪辑，不自动生成 | still-cut | F10 F11 T17 |
| MP-092 | 3.4 | 剪辑与预演 | src/TemplateLibrary.tsx src/Muse.tsx src/Editing.tsx | shared/editing.ts server/editing.ts#directive skills/musepot-editor/SKILL.md | Agent 模板库与剪辑卡共用六种策略，按交付目标选主策略，区分纪实和剧情，确认仅附一份策略，实播不足只交样片 | 未知策略或摘要不符停止，普通剪辑不附策略，不生成 | edit-templates still-cut | F10 F11 F24 T17 |
| MP-069 | 4 | 画布性能与压力复测 | src/pages/Canvas.tsx | PERFORMANCE.md | 记录真机 50 和 100 节点下帧率、读取与写入 | 超标记录降级及数据完整性，不以桌面代测 | canvas | P7 P8 |
| MP-070 | 4 | 私有入口与上手指引 | UPGRADE.md | ACCEPTANCE.md prototype/install/services.mjs | 重开生效入口，分别交付服务接线、零派发证据、生产验证范围和限制 | 生产未测仍需附调用前检查证据，不用构建器预览代替实际入口 | home | I3 S5 |
| MP-071 | 4 | 手动检查更新与可选提醒 | UPGRADE.md | tools/check-update.mjs | 仅比较可信版本，自动检查需明确同意和可撤回回执 | 未授权关闭，损坏版本不覆盖 | 无 | I4 U1 |
| MP-072 | 4 | 可选一次回访 | UPGRADE.md | ACCEPTANCE.md | 获准后核对一次回执和取消方式 | 未同意不调度，不重复追问 | 无 | I5 |
| MP-073 | 4 | 原地升级与恢复 | UPGRADE.md | server/archive.ts server/recovery.ts | 隔离恢复后核对旧数据、附件、未结任务与引用 | 失败回退，界面回退不能代替数据恢复 | 无 | U2 S3 |
