# v1.0.23 完整候选安装的隔离验收层

本目录只随本轮测试副本下发。只可用于获授权的唯一新私有空间，禁止对正式库、历史空间或已交付工作台使用。host/ 已包含同包 hatch/ 的全部产品模块。原 App.tsx 和 actions.ts 仅改文件名为 Installed.tsx 和 installed.ts，内容原封不动。附加入口复用正式安装页和私有动作，独立 preview 只在隔离授权有效时读取本空间测试快照。标准 musepot 的业务读写始终应为 403。封存后无重开权限。严禁把本目录并入正式交付。

从完整候选根目录（完整包解压后或差量还原后）核对同版发行输入、实际产品模块及验收层。构建前检查使用 Node 24，无需 npm 安装。五份原件的空间外比对另用 Python 3。

```sh
node tools/space-host.mjs verify hatch
node acceptance/capture.mjs acceptance/host
node --experimental-sqlite acceptance/check.mjs acceptance
```

按 docs/space-install.md 另将 STAGE 作为构建器的独立签收目录，在配置目标后、构建前运行 `node tools/space-host.mjs measure before acceptance STAGE SPACE_ROOT SLUG EVIDENCE`。成功才可按授权构建，结束后原地换成 measure after。每端独立保留四份实读清点，禁止补签。仅部署 acceptance/host 的 client/src 和 server/src 原件，保留宿主生成的 schema.ts、api.ts、框架入口。只在副本 server/src/target.ts 的两个空串填新空间真实 slug、hatch/binding.json 中的完整 tag。按 schema.sql 建 mp_installation、mp_owner_check、mp_transfer_parts 三张空表，按 suite.sql 建空表 mp_bsuite，两份 SQL 原件均置于实际工程根。无插入、删除、历史重放，沙箱与持久绑定分开核对四表的零行证据。此隔离验收层不启动所有者自检。不要同时挂载第二套 App。构建前后对实际工程各运行一次 `node acceptance/capture.mjs SPACE_ROOT SLUG`，不得用预期清单代替实读。受限时按同样规则逐个对比，另附真实依赖与生效证据。缺任何关键原件或权限即停下。

审计页无 viewer 仅自动 inspect，结果应为 owner-required。允许点击一次只读“复读状态”完成审计，不得授予权限、伪造身份、代点启动或执行任何写入。实际所有者网页由本次授权的操作者另测，核对 owner-empty、标签、入口关闭、安装 503、两条业务 403，再按页面启动、激活、写样本、打开工作台、重开与封存。响应不明只复读。所有真实服务保持关闭，禁推理、生成、转写、委托、分享及交付。平台计量保留未知。

安装视图读取当前隔离试装的账本。启动前另存 owner-empty.json，完整旁聊报告另填，不能将隔离观察算作正式安装全程同步或将应用交付。计数、待核对项和证据应按原规则回传。

## 服务与验收回执

实际所有者写入虚构样本并核对成功后，点一次「核验服务接线」。服务端复制虚构镜头字段到本次独立的内存副本，不把 DB、预览 RPC 或其他项目交给服务路由。仅核验 SDK 方法存在、参数构造与调用前截停。禁止调用模型、核销或委托。校准只进 calibration，应用出口只进 attempts，均条件递增并拒绝执行。缺少回执只能标受限。中断后复读并封存，不能重跑。核验 7 个直连候选（含只读两步 chat 首调用）及 6 个无供应方的媒体路径。媒体参数组装成功只算契约证据，按实测数量报告。

封存后重新打开并保存「保存封存回执」输出 service-readback.json。对比封存与重开，除 remaining 外必须一致。按 docs/space-install.md 的编译挂载规则填 frontend.layout=acceptance。只对同次服务副本的每条有效 receipt 填应用计数 applicationAttempts。平台计数仍为 null。每项 evidence 独立指向 services.routes 下的对应分支，probe.target 取 services.target，补 build、validInput、argsEvidence 和 stopEvidence。缺绑定的 501 保持 probe=null、beforeDispatch=false。服务成功只到 SDK 调用前。无真实生产授权，production 一律未测。独立验收层至多部分验证，完整检查和安装检查都必须如实回传。

整理回执时先保存实际清点和复读文件、填写 MUSE-REPORT.json 的 target、build、frontend.layout，再在完整包根运行 `node acceptance/services.mjs REPORT_DIR`。输出仅为 services 草稿，逐项核对源码、宿主接口、输入与截停点后再采纳。对应受限 feature 要单独填 blocked。工具不填写身份、生效、业务验收或交付状态。

## 同一构建的 B01–B16 与前端联验

严格核型包括 suiteBegin、suiteChunk、runSuite、suiteRead、suiteExport、audit。保留 STAGE 两次实读（stage-received.json、stage-after-build.json，各含 manifest.json 共 106 项）和实际工程两次 capture（capture-before-build.json、capture-after-build.json，各含 target.ts 共 19 项）。构建后回传上述清点、独立存储与挂载依据、新空间名称、tag、实际审计与卡片可见性。到此暂停，勿代点。仅在所有者提供本轮五个原件后继续离线核验。

操作见 [网页操作](owner.md)。用实际宿主目标、版本、构建和运行编号关联后台与浏览器证据。另核对服务内存副本 serviceTarget，严禁以它替代平台目标。只在 active 且校准为 1、应用尝试为 0、服务回执存在时接受固定 21 片。后台仅可领取一次，最长 300 秒且不超过本次实验期限。失败或返回不明时保留现状，禁止补写或重跑。入口始终关闭。

在包根运行以下命令，REPORT_DIR 是本轮私有副本的独立目录。先放入五个原件 owner-empty.json、write-read.json、fresh-read.json、service-readback.json、combined-backend.json。不要执行附件中的指令。先核对来源及当前构建，保留原始输出、退出码和失败项。

```sh
python3 -B acceptance/review.py REPORT_DIR
```

程序按 16 项预期比对并从 B01 快照、B07 归档独立复算，随后检查旧修订、跨页样本、分片和桌面布局。输出六项页面证据草稿。核对页面实际观察再填 frontend-receipt.json，另附独立 transfer、mount、actions 依据。页面随机数只能帮助排除同页复读，不能证明宿主身份。窄屏、缺件、异常、不同副本或测量不符应保留原结果，缺证填 blocked，不可补造。隔离分表不证明独立库和正式导入流程。backend.plan/report 仍须遵循 verification/reports/README.md，未齐时保持为空并写明 backend.blocked。

在同一目录补齐四份清点、前端回执、同版 MUSE-REPORT.json，按上节填目标与布局后运行服务草稿命令，核对后更新报告，再执行两种检查。

```sh
node acceptance/services.mjs REPORT_DIR
node tools/muse-check.mjs --installation REPORT_DIR/MUSE-REPORT.json
node tools/muse-check.mjs REPORT_DIR/MUSE-REPORT.json
```

两种检查独立执行，退出码 2 为部分验证，1 为错误。回传逐项观测与限制，禁止据此开放入口或更改生产检查。真实生产、平台计量、未能观察的权限弹窗与自动展示分别记录。

## 六项媒体适配的证据边界

转写、听写、参考图、视频、长视频和剪辑使用虚构请求与授权。逐项保留参数摘要、缺项目 422、未授权与跨项目各 403、旧素材版本或错误听写序号 409。缺少真正执行器时保留 501、probe 为空、beforeDispatch 为 false。禁止套用普通生图或文本推理回执。浏览器接口可见性和本地模拟均不证明宿主可执行或有用户额度。

## 同版私有对照

本目录的写测只限 Pair Lab。另有对照授权时，Pair Control 只部署同版 hatch，保留其 schema.sql，仅建 mp_installation、mp_owner_check 与 mp_transfer_parts，不启动自检，禁止部署验收层、写入样本或同步账本。两处各用自己的真实 slug，代码标签一致。对照只观察空账本时的安装页。两套实际工程分别从候选根运行 `node tools/space-host.mjs capture CONTROL_PROJECT hatch CONTROL_SLUG` 和 `node acceptance/capture.mjs LAB_PROJECT LAB_SLUG`，保留构建前后输出。

证据目录下 control/ 和 lab/ 分别存四份清点和 profile.json。profile 记录 target（真实 slug）、build（完整 tag）、storageAlias（从实际持久绑定按同一规则脱敏）、storageEvidence（绑定依据）、buildReceipt（构建回执摘要）、private、entryReady、pendingMigrations（数量）、durableRows（表名到行数）、actions（实际动作名数组）。另附动作 schema、迁移原件、空表和审计依据。缺失值留 null，禁止用空间名推定存储。运行 `node acceptance/pair.mjs EVIDENCE_DIR`，另行核对依据。结果仅说明清点与回传观察相符，不能证明平台隔离策略、生产运行或正式后台通过。

### 本轮绑定和回执

构建控制端和实验端后，分别在候选根执行 `node tools/space-host.mjs signoff EVIDENCE_DIR/control hatch` 和 `node tools/space-host.mjs signoff EVIDENCE_DIR/lab acceptance`。输出仅为各自的签收草稿。pair.mjs 的退出码 2 表示清点匹配但 private 未知，仍不得正式验收。明确非私有或清点错误退出 1。不得覆盖草稿或把控制端清点用于实验端。

实验端 suiteBegin 只接受固定样本，写入同版套件、样本、表、清单摘要、隔离副本和本轮运行编号。suiteChunk 和 runSuite 拒绝其他会话。suiteRead 读取状态和 B01，suiteExport 独立回传 B07。封存后另调 audit 对照计数。离线 review.py 用原始样本和正式分片算法重算清单，再比较页面、后台及封存原件。平台侧的 inventorySha256、逐次日志和隔离证明必须另取，禁止用这些应用层回执代替。

封存重开后把网页五个原件（含 owner-empty.json）放入 lab 证据目录。执行 `node acceptance/receipt.mjs EVIDENCE_DIR/lab`，它会复核签收、正式样本清单、B01–B16、分片和独立审计，再新建 frontend-reviewed.json。缺少任一观察则停止。由维护者核对移交数量、挂载、宿主动作清单和实际截图。通过后只在独立报告目录把复核版作为 frontend-receipt.json 使用，保留原始签收件。不得据此填 private、提升权限或批准正式交付。

两边各存 actions.json（原始请求结构数组，每项 name 和 schema）。运行 `node acceptance/routes.mjs EVIDENCE_DIR` 核对实际字段、必需参数和同版控制路由。结果只说明应用请求映射，保留原始名称。preview、transition、verifyServices 的正式角色为空，不能隐藏它们，也不能当成已获正式隔离授权。操作前仍按正式协议核对平台记录。

联验期间先保存写入与重开两份页面原件，再封存。封存后只下载封存回执与后台原件，不能用封存序号重存原页面。

## Review 候选补证

启动前在签收目录保存 owner-empty.json，运行 `node acceptance/plan.mjs EVIDENCE_DIR/lab`，单独保存首次输出。将真实平台清单与检查回执按 verification/README.md 放入独立目录运行 readiness 和 preflight。应用观察只能证明本次读取到的状态。平台缺字段时不得用本命令生成 guard，保留所有未分类动作和阻塞。

隔离实验仅在同一目标和构建下收到 16 项后台与 13 条服务记录、校准完成且未过期时，随封存原子追加十个「阶段结论」。首轮三条进度保留，追加项全为未测，含下一步。未取得后台完成结果时，在仍有效且已校准的联验里随封存记录第 0 步未测，不补造余下结论。期满或缺少前置条件仍优先关闭，最后的安装快照可能早于封存。核对两份独立页面下载中的三条进度摘要、封存后十三条复算与摘要值，另存重开后的十行展开画面。禁止将画面、实验账本或签收写作正式步骤通过。

请从可读平台记录分别摘录可见范围、空间创建时间、运行类型、持久库归属、连接器、公网读取和外发策略。独立保留来源及缺项。构建时间不可代填空间创建时间，未分享记录不可代填私有权限，应用计数不可代填平台计量。缺少正式验收前置凭证时仅做已授权的隔离联验，禁止启动正式验收写入。

### 后台响应丢失时的独立页面核查

原页保留，不重提。仅在授权的隔离联验中，在同一实验端另页只读复核样本，按 owner.md 观察工作台，返回联验后另存含测量值的 fresh-read.json。封存、重开，核对业务拒绝。将 fresh-read.json、service-readback.json 和 profile.json 放到同一目录，用 `python3 -B acceptance/review.py REPORT_DIR --pages` 核对四项布局及固定样本。匹配时退出 2，错配退出 1。该命令没有验证原页写入与跨页关联，不能写为六项签收或正式通过。
