# MusePot 后台验证 · 从这里开始

MP-040、095。`node verification/portability/installation/rc4/library.mjs <hatch> <空输出目录> --product --one-click <短片.mp4>` 模拟慢网上传、保存与读取重叠、冷开加载、短暂及较长断线、他处写入、丢失保存回执和同字段冲突。准备方式与 browser.mjs 相同，短片选大于 1 MiB 的 H.264 MP4。截图与测试库仅私存。

MP-097。下述 rc4/browser.mjs 流程加 MP_FILE_STORE=1 时，替身文件库支持列举和删除，视频走新存法。配合 MP_AGENT_FAILURE=return_failed 和 MP_CARD_VIDEO 时，核对手动上传、断线续传、重开、下载及永久删除后分片清零。配合 MP_AGENT_TEST=1、MP_AGENT_RACE=1 和 MP_AGENT_VIDEO，核对原位登记、重开播放、回收站用量、取消与确认永久删除、参考图保留，并输出索引字节数和双宽度截图。不设时文件库缺少这两项，继续验证分片表路径。替身不证明真实宿主的配额、删除或保存期限。

MP-040、052、095。下述 MP_AGENT_BUSY 测试可另设 MP_CARD_VIDEO 指向超过 256 KiB 的本地合成 MP4。首对分片落库后模拟断线，超过 26 片时改在第 26 片后连续三次探测失败。再发 online 事件，校验原件摘要、分片序号、提交次数、重开封面及下载字节。仅 Chromium 验证画布。

MP-094 本地隔离复测。在下述浏览器核验中设置 MP_CANVAS_TEST=1、MP_AGENT_TEST=1 和 MP_AGENT_BUSY=1，不指定媒体样本。关闭 MP_AGENT_BUSY，分别以 MP_AGENT_FAILURE=quota_exceeded、generation_timeout、return_failed、oversize 验证余额提示、生成超时、回传失败、超限提示及重开，使用独立输出目录。再关闭 MP_AGENT_FAILURE，改用 MP_AGENT_VIDEO 指定大于 4 MiB 的本地视频，设置 MP_RESUME_TEST=1 和 MP_AGENT_RACE=1。检查卡片两段动画、服务繁忙回执、错误可见性及重开，不能据此认定真实智能体已回报失败。

收到独立后台包时直接从[第 1 步](#1-新-muse-的离线检查)开始。以下开发回归需要完整开发仓库及本地依赖。安装 ZIP 和后台包不含 verification/portability，无需补装或部署测试工具。

### 开发仓库的本地回归

MP-071。用 node --test tests/space-host.test.mjs 验证受限浏览器、跨重开及多页并发。SDK 刷新与 GitHub 响应均为替身。宿主外发、SDK 状态和真实跨日触发需另验。

MP-095 首段后中断测试。在原片预览环境中启用 MP_STREAM_TEST=1，分别加 MP_STREAM_STALL=1 和 MP_STREAM_REBUILD=1 两次运行。前者在首段后断开分片与状态读取，后者在暂停时模拟临时播放器失败。使用前置索引 MP4，保持原片、截图和日志私存。

MP-095 在下述隔离浏览器流程中单独设置 MP_CANVAS_TEST=1 和 MP_REOPEN_TEST=1。Chromium 改变窗口尺寸并重开上次画布，检查纯恢复零写入和主动缩放后的两次保存。

在仓库根执行 `node verification/portability/installation/rc4/recovery.mjs`。Chromium 与 WebKit 用隔离页面验证草稿刷新、跨安装隔离、媒体共享恢复及拒绝不重试。全程使用模拟传输。完整迁移联验另见开发仓库 verification/portability/installation/full/README.md。

MP-095 全量回归通过后，用 `node verification/private-candidate.mjs --stability` 生成原位更新候选。保留宿主原有的 target.ts、原表和原数据。

MP-095 在下述隔离浏览器流程中同时设置 MP_CANVAS_TEST=1、MP_RESTORE_TEST=1、MP_AGENT_TEST=1、MP_AGENT_RACE=1、MP_AGENT_PREVIEW=1、MP_RESUME_TEST=1、MP_CONNECTION_TEST=1，分别以 MP_STORED_WEBP、MP_AGENT_VIDEO 指定本地测试图和视频。模拟断线、丢失草稿回执和分片回执、首个状态探测失败，核对生成入口未重放、分片无重复及重开预览。截图与日志输出到仓库外。

MP-094 画布委托在全量回归通过后用 `node verification/private-candidate.mjs --agent` 生成 AgentTest.zip。仅用于经授权的新私有测试空间。宿主签收应核对四个动作 `musepot`、`returnpart`、`returnmedia`、`readreference`，不得在构建器内派发任务。 同空间保留数据更新候选本轮用 --originals 生成 AgentOriginals.zip，保留原 target.ts。加入 MP_AGENT_RECOVER=1 及 MP_AGENT_RACE=1 模拟失去任务状态的显式恢复。MP_AGENT_TRANSIENT=1 单独模拟状态查询故障，MP_AGENT_PREVIEW=1 复查加载提示和再次打开的分片请求数。

本地模拟使用 `verification/portability/installation/rc4/browser.mjs` 的 `--product --one-click` 流程。准备同级的 hatch 和 acceptance/mock.mjs，后者取自 verification/portability/workbench。设置 MP_CANVAS_TEST=1 和 MP_AGENT_TEST=1，分别以 MP_AGENT_IMAGE 指定测试图片、以 MP_AGENT_VIDEO 指定合成短片，两次使用独立输出目录。加 MP_AGENT_RACE=1 模拟首次轮询期间文件刚写入且平台已报告完成。Chromium 断言目标节点、任务、文件摘要与候选数量。WebKit 仅覆盖私人安装。设置 MP_OWNER_RETURN=1 及 MP_AGENT_VIDEO，可在原任务过期后核验清单补回、分片和候选来源。两条路径均检查整件摘要。

加 `MP_AGENT_PREVIEW=1` 复测弱网重开。用 `MP_STORED_WEBP` 指定本地模拟的上游原图，输出图片和短片都选大于 384 KiB 的可解码样本。首次读取画布详情和结果文件的首个四片组分别模拟一次 503。检查恢复范围为 `[[0,2],[2,2]]`、预览能读出画面尺寸、再开额外取片为零，且候选数与委托次数不变。素材、截图与测试库仅私存。

同空间修订使用 node verification/private-candidate.mjs --update 生成 PrivateUpdate.zip。用独立目录验证候选，再仅替换获准的工程文件。保留原数据标签和目标，以独立构建摘要标记新代码。禁用迁移和重新安装。MP_CANVAS_TEST=1 可搭配 MP_STORED_WEBP 指定仓库外的本地测试图片，注入已存回执而不发起生成。输出目录也必须在仓库外。

开发端在测试全部通过后可运行 `node verification/private-candidate.mjs`。输出到仓库上级的 PrivateTest.zip 仅用于新建私有空间的候选核对。它只含 Hatch、签收所需原件、校验工具、许可与 SHA256SUMS，无正式提交号或验收入口，禁止作为正式发行包。原件核对与安装流程见 docs/space-install.md。需先持有明确的目标和构建授权。

只收到验证包时，先完成第 1 步并返回结果。无需历史聊天，无需安装依赖。该包不授予建空间、声明动作、写测、导出、删除或消费权限。获准搭建完整产品时，由 Muse 主动把本流程排入交付前检查，从同版仓库读取全部材料，无需用户再发验证包。

## 1. 新 Muse 的离线检查

在执行电脑（主聊或旁聊均可）解压到独立临时目录。以下命令从有 version.json 的目录运行。需要 Python 3.10+ 和 Node.js 22.5+。脚本只读写本地文件。Node 复核会调用本包的 Python 收集器，不联网、不连接或创建空间。

```sh
python3 -B verification/scripts/sidechat.py selftest
python3 -B verification/scripts/sidechat.py rehearse
```

- 第一条应为 sample-only，6 镜、17 秒、已采用 1–3、6 个原件。对照 [输入摘要](fixtures/input.json)。
- 第二条应为 offline-only，6 个文件、21 片。离线检查缺片拒绝、重复片确认、冲突拒绝、乱序补传、重组和分片回读。可以另在临时目录用第 3 步的命令生成离线计划及输入，目标和构建写 offline-only，绝不用于空间。
- 再读[能力核对稿](host-adapter/ASK-MUSE.md)、[场景](scenarios/cases.json)和[回执协议](reports/README.md)。按实际环境返回一份脱敏 MD，列出修订号、工具版本、命令、退出码、摘要、能否取动作清单及回执、传输限制与未测项。未知限制保持未知。离线成功时 B01–B16 的空间状态仍为未测。
- 轻量包附[功能编号](../docs/feature-map.md)和[交付检查](../ACCEPTANCE.md)供查表。其中指向原型、完整安装稿、Skill、截图和维护工具的路径仅适用于完整仓库。不能用验证包安装产品。单文件稿接收者应从同版仓库取得原始脚本与样本，复制粘贴可能改变字节摘要。

**只获准检查附件就到这里停止。** 以下各步只适用于已获相应授权的空间实测。向用户列清缺少哪些权限，已经获得的授权无需重问。不得擅自生成、付费、联网调用外部服务、修改正式库或删除空间。

## 2. 准备独立副本

维护者可从开发仓库的 verification/portability/business 构建 B01–B16 专项测试包。它使用相同业务模块、隔离测试表和自带虚构样本，保存分片回读原件。专项结果与下述完整验收协议分开。缺少同构建副本、上传分片确认或逐项平台调用凭据时，不得生成通过回执。

由构建器在获准的私有 fullstack 空间预先声明动作。确认独立存储、与正式版共用的业务实现和构建来源。禁用所有连接器、公开网络读取和外部派发。用宿主的动作清单和调用能力（如 list_actions、invoke_action）核实实际名称与参数。名称不写死，按[协议](reports/README.md)映射职责。静态预览、直接读 app.db、在工作台内执行任意脚本、把标准答案写成动作都不符合验收要求。

先核对平台侧元数据及完整清单，生成带时区的创建记录和脱敏代号。独立副本和正式目标不得同名或共用存储。核不清隔离、入口、授权或禁用状态就停在只读阶段，填 backend.blocked。不要在正式产品增加调试按钮。

## 3. 固定计划并做写入前检查

使用本次私有报告所在目录，在仓库外保存本轮文件。下例首行仅在目录不存在时执行。若已存有 MP-089 的 preparation/，保留该目录。不得覆盖旧计划或回执。用真实副本别名和本次共同的产品构建号替换示例参数。计划只生成一次，改了脚本、回执协议、样本、版本或目标必须重开一轮。suite 绑定版本清单、输入、场景、标准结果、三份验证脚本和回执协议的原始字节。另从可信来源核对包的 SHA-256。

```sh
mkdir -m 700 ../run
node verification/scripts/verify.mjs --plan copy-alias build-id > ../run/plan.json
python3 -B verification/scripts/sidechat.py prepare ../run/plan.json ../run/input
mkdir ../run/receipts
```

prepare 生成 24 份文件。若已核实支持下述文件参数，可用 native 替换 prepare 一次生成两套传输材料，不重复创建本轮。只向预检提供本轮标识和清单摘要。按协议保存平台清单 platform.json 与只读预检 guard.json。对照宿主的实际目标、独立存储、空库计数、动作、可见范围与授权再执行以下命令。不能手填成功状态。

```sh
python3 -B verification/scripts/sidechat.py readiness ../run/plan.json ../run/receipts
node verification/scripts/verify.mjs --preflight ../run/plan.json ../run/receipts/guard.json
```

readiness 对照实际动作、参数、角色和平台字段列出缺项。退出 2 表示仍有阻塞，退出 1 表示输入或校验错误。退出 0 也只表示诊断未发现缺项。必须单独通过 --preflight 并核实授权与隔离来源后才能开始写入。

### 传输与回退

先查本次动作清单。仅当接收方声明 base64 文件参数并支持[完整 ACK 协议](reports/README.md#mp-089-的传输适配)，才优先用文件引用。native 额外生成 input/native/file-1.bin 至 file-6.bin，原 file-*.json 完整保留。tables.json 和每个原件均按宿主实际参数名传入，例如 `{"fileBase64":{"$file":"../run/input/native/file-1.bin"}}`，路径由执行电脑解析。此示例仅展示参数，仍须带齐会话和文件标识。禁止把本机路径当成空间文件或交给模型抄写字节。按文件顺序等待实际确认。能力不明按第 4 步正常执行。中途不支持则查询原会话，用 pending 只补缺片，不重新 begin 或重复提交。

普通检查在服务端执行后只返回必要字段与摘要，保留所有原始脱敏回执。B01、B07 先保存对应事件与 artifact 清单，再逐片取回完整 JSON。若工具显示截断，直接将**完整落盘**的分片对象交给脚本。若有外层包装，用程序无损提取协议对象。以下示例先查缺片，再接收一个文件。对 B01 同理。

```sh
python3 -B verification/scripts/sidechat.py receive ../run/plan.json ../run/receipts B07
python3 -B verification/scripts/sidechat.py receive ../run/plan.json ../run/receipts B07 "$PART_JSON"
```

receive 返回 missing 数组，按序只取尚缺的编号，complete=true 代表齐片且总摘要通过，仍须 collect。异常退出先查原因，冲突停测。若没有完整落盘渠道，恢复原逐片存档与 collect 校验。没有原始完整字节则标受限。两条路径都不得并发改确认历史、降低验证强度或把文件正文粘进对话。

## 4. 只在获准且预检一致时执行

1. 用 input/begin.json 和原字节 tables.json 建立会话，可用文件引用时按上节执行，否则逐片传入 file-*.json。先试一个文件或一片并核 ACK，断点只补缺片，冲突立即停止。取得 progress.json 后，执行 `python3 -B verification/scripts/sidechat.py pending ../run/plan.json ../run/receipts`。退出码 2 时按 missing 列表补片并重查，1 时停止，0 时核对完整性。由接收方再次核验实际字节后经产品实际导入逻辑提交两轮，分别保留 ID 映射。禁止把新一次提交当网络重试。
2. 按 operations.json 顺序执行 B01–B16。每次动作前复核目标、构建、权限与禁用状态。B01 结束原写入会话，在新会话独立读取持久化记录及原件。B07 取回产品实际导出的 ZIP。对两份文件都先取清单，再按序号取片，失败仅重取缺片。不得用输入替代回读或在执行电脑重打 ZIP。B08、B09 仅对隔离预置任务注入固定回执。B12–B16 在原副本继续核对模板、引用、题材、Agent 和置顶，使用产品内置目录和固定输入，禁止派发模型。无能力的项和依赖项记录受限。
3. 每次外发尝试在应用派发边界先持久化计数，再拒绝外发。出现非零派发、串库、破坏数据、权限变化或禁用失效立即停止并保留现场。完成后独立只读审计，另用平台清单核对正式版业务动作及 schema，排除所有临时动作。没有正式版访问权可记录受限。不能仅凭助手自述断言宿主真实。
4. 将[协议](reports/README.md)列出的原始脱敏回执保留在 receipts/。关闭再打开界面的证据与新会话数据查询分别记录。只做了独立查询时，界面重开仍为未测。

## 5. 独立核验与复验

```sh
python3 -B verification/scripts/sidechat.py collect ../run/plan.json ../run/receipts > ../run/observed.json
node verification/scripts/verify.mjs --check ../run/plan.json ../run/observed.json > ../run/result.json
```

上一条失败就停止。比对器从 observed.json 同级的 receipts/ 重新计算，禁止用 --template 或历史汇总代填。0 表示附件与标准一致、应用派发计数为零且正式动作检查一致。1 表示证据错误、实测不符或违规派发。2 表示场景受限、正式清单无法核对或应用计数未知。平台级计数始终为 null。检查 differences 和 details 的字段、类型与摘要，禁止回传敏感原文。摘要能识别文件变化，无法认证平台身份，须人工对照原始动作日志。

完整仓库交付时将 plan.json 和 observed.json 分别嵌入工作副本 MUSE-REPORT.json 的 backend.plan 和 backend.report，报告与 receipts/ 同级。运行 `node tools/muse-check.mjs ../run/MUSE-REPORT.json`。缺少整套证据时两个字段保持 null，填 backend.blocked 写明原因、影响和下一步。B 项独立于 247 项交付检查。全局 Agent 的 GA1–GA8 与 MP-088 会话 T01–T05 由同版完整仓库 T17 另验，B05 的连线回执不能替代。按 MP 编号修复并复验，不能在同一报告拼接旧轮次。副本删除须单独授权。不要提交实际回执或私有材料。

维护者可在同版完整仓库运行 `npm run verify:reference` 和 `node --test tests/backend.test.mjs`。本地 SQLite、原型与合成回执只验证参考逻辑和传输，environment 为 reference 的报告不能用于空间交付。

### v1.0.36 候选联验

第 0 轮仅在获授权且随包提供 suite.sql 的隔离副本中，按[同一安装中的后台与前端联验](../docs/space-install.md#同一安装中的后台与前端联验)核对 B01–B16、六个前端检查点、服务与封存复读。场景比对和正式验收分开记录。正式空间不导入测试表或验收入口。

在上述画布预览模拟中加 `MP_RESTORE_TEST=1`，对项目首屏、画布详情和连线分别模拟持续 503。检查错误留在当前页、原位重读、读取记录脱敏及恢复后预览。公开示例仅保留不含素材和项目数据的故障页。
