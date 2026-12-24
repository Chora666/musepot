# MusePot v1.0.23 RC8 · 私人安装与平台验收分项核对

本包用于检验同一账号能否从完整附件核对安装状态和接线。它包含未提交的工作区改动。ZIP 注释中的提交只标识开发基线。以本次完整 ZIP 的外部摘要及包内逐件清单锁定版本。禁止将基线当成 RC8 发布提交。

本轮先把真实所有者页面、锁定的安装账本和独立平台记录分开验。只按用户当次明确授权行动。默认只做离线检查与只读调查。仅用户另行明确授权后才可新建一个私有空间，最多构建一次。仅构建授权不含写入。自检与两笔账本操作均须有明确授权，执行人是本人或其本轮明确指定的受托助手。构建器和安装者不得代点。禁止交付、分享、自动更新、外部调用及任何服务试用。

跳过 docs/zero-history.txt 的发行取件及写测流程。只有用户另行批准构建后才把本页和实际授权原样交给唯一构建器。MUSE.md、HANDOFF.md、docs/space-install.md、ACCEPTANCE.md 用作接线和证据规范。不得将 acceptance/host 安装到工作台，或按验收层说明另建空间。

## 建空间前

从接收分卷起，安装者和构建器遇到执行风险提示都按 [执行风险确认](docs/space-install.md#执行风险确认) 暂停。保留原空间和剩余的一次构建机会（如尚未使用）。只有用户明确同意且平台允许才可续装。核对原件和目标，跳过已完成步骤。首次授权、摘要一致和离线通过都不能代替确认。

1. 从收到请求时开始记时，逐次记录授权、回复、重复、无法观察的弹窗和首错。缺卷、长度或摘要不符、非安全路径、重复文件、清单不全时停止，不运行包内程序。
2. 只在校验通过的解压根运行以下命令，使用 Node 24，STAGE 必须是全新目录。无需联网安装依赖。逐条记录命令、实际版本、完整退出码和脱敏输出。任一非零即停。

```sh
node tools/space-host.mjs verify hatch
node tools/space-source.mjs stage STAGE
node acceptance/capture.mjs acceptance/host
node --experimental-sqlite acceptance/check.mjs acceptance
node --experimental-sqlite acceptance/owner-check.mjs hatch offline --product
node --experimental-sqlite acceptance/trial-check.mjs hatch offline --product
node --experimental-sqlite acceptance/move.mjs hatch offline --product
node --experimental-sqlite acceptance/activation-check.mjs hatch offline --product
node --experimental-sqlite acceptance/private-check.mjs hatch offline --product
```

3. 后七项仅核验隔离工具和本地模拟。owner-check 应显示 201 和 409 各一次、自检 1 行、正式 1 行、账本序号 1 和 2、重开成功、入口关闭、外部调用 0。trial-check 应显示 1 项目、1 画布、重开与封存通过、正式行不变、模拟到期和外部调用 0。installerControl=3 仅为离线可信安装者对照。虚构身份、内存请求、临时 SQLite、迁移样本和模拟媒体结果不能写成宿主验收。记录 B01–B16、六项前端证据和 13 项服务的实际覆盖范围，未实测的标未测。参考图、视频与续写分别说明手动交接、成片导回、直连接口状态。禁止请求密钥、扣额度或发起生成。

private-check 应在本地虚构身份下重开 1 个项目和 1 张画布。还需复核 4,549,075 字节模拟附件，35 片，中途重开、补传、重复提交拒绝和下载一致。installed=true 仅指模拟私人安装，entryReady=false、deliveryAuthorized=false、platformAttestation=null、external=0。仅限全新空间。无需先开试用。私人和平台交付为互斥选择。

## 正式安装接续核查

activation-check 只使用临时 SQLite、虚构身份及模拟授权，预期第 3 笔读回丢失可识别、独立核对后追加新事件到第 4 笔、重开可读 1 个虚构项目、外部调用 0、平台证明为 null。试用检查在断言正式行不变后才做模拟安装者接续。不得将模拟交付或截图用于真实空间。

按 [宿主激活接口](docs/space-install.md#宿主激活接口) 核对宿主能否从非公开的服务端任务取得真实 ctx、安装锁、独立调用者、报告、独立读回、验收及交付批准。列出每项来源、权限和当前限制。若未提供接口，说明需要平台补充的最小能力，不得用公开动作绕过。缺少这些能力只阻止正式同步及交付，不阻止获准的私人安装。本轮默认在此停止。下文仅为另获授权后的操作说明，不包含正式同步、交付或调用生成服务的授权。

## 构建前检查

检查现有 SDK 与脚手架能否提供真实所有者页面、私有独立存储和项目严格核型。必须有实际绑定依据，不从空间名称推断。真正的 viewer 留待所有者页面验证，审计页无 viewer 属于待测。另列安装者入口、独立授权、同步读回、平台证明和服务接口的依据或缺口。这些正式验收项缺失时仍可进行明确获准的自检和起始两笔记录。禁止公开 installer、注入权限、同步任意报告或开放正式工作台。

## 一次构建

- 先核实可新建私有独立空库、无历史迁移、无公开访问或自动更新。只允许一个新空间。构建前查验新库实际绑定、沙箱隔离和迁移计划。只允许 hatch/schema.sql 的三条 CREATE TABLE，分别建立 mp_installation、mp_owner_check、mp_transfer_parts 空表。无法确认隔离、有旧表或额外迁移时停止。不得删表、清库、建测试表或导入样本。
- 严格按 docs/space-install.md 的 Hatch 安装。保留独立 STAGE、宿主入口及生成的 API 和 schema。只在实际工程副本 server/src/target.ts 的两个空串填可信目标 slug 和 hatch/binding.json 中的完整 tag。不要重写前后台、手改清单、绕开身份或降低核型。只挂载产品套件。核对宿主 SDK 和项目严格核型。
- 在解压根执行下列命令，替换 STAGE、SPACE_ROOT、SLUG 和 EVIDENCE 为实际位置或值。证据目录在工程外。前两条通过才可构建一次，成功后立即执行最后一条。保留四份实际清点，STAGE 应含 99 份前端、6 份服务端及 manifest.json。构建失败不重试。

```sh
node tools/space-host.mjs verify SPACE_ROOT hatch SLUG
node tools/space-host.mjs measure before hatch STAGE SPACE_ROOT SLUG EVIDENCE
# 唯一一次宿主构建
node tools/space-host.mjs measure after hatch STAGE SPACE_ROOT SLUG EVIDENCE
```

- 只读核对本次新空间的构建回执、已执行及待执行迁移、持久库与沙箱三表行数、私有状态和安装页。记录页面自动只读调用、身份可见性、桌面与手机预览、真实提示、外部请求和控制台错误。无 viewer 应拒绝且不泄露标签。不要代替用户打开所有者页、点击或直接调用写动作。
- 两次测量通过后在独立证据目录保留 profile.json（target、build）。按 docs/space-install.md 运行 `node tools/space-host.mjs signoff EVIDENCE hatch`。保留实际生成的 frontend-receipt.json 原件，不能只留命令输出。签收不证明页面生效。
- 尝试只读取得本次目标的平台 platform.json、写前 guard.json 及独立调用日志。记录来源、关联构建、动作和覆盖范围。构建器 actions.json 单独保存。缺原件标明缺失、不可访问或未知，不自行生成、不从空表倒推、不补建。双端迁移及正式 preflight 不在本次授权内。

## 按授权操作所有者页面

1. 构建和只读检查通过后，回复空间名称、私有打开路径、实际完整标签、测试前三表计数、私有状态和入口状态，等操作者登录。分别记录平台自动显示 Space item 和主动发卡。没有明确写入授权时停在这里。
2. 本人或其明确指定的受托助手从 Library / Spaces 进入同一空间，核对标签、刷新一次。看到「安装自检」且没有正式百分比时勾选并点一次「开始安装自检」。核对时间和标签，关闭再打开同一空间。仅授权自检时至此停止。
3. 单独获准两笔写入且自检重开一致时，点「授权写入首笔安装记录」，等读回第 1 笔，复制安装回执为 first.json。再点「已保存第 1 份回执，确认读回」，复制第 2 笔为 second.json。关闭重开，核对同一标签，复制重开回执为 reopen.json。后两份账本摘要一致，三份 readId 各不相同。进度 0%，入口始终关闭。回传三份原文、操作者与授权位置、首开及重开观察。剪贴板写入失败会自动尝试选区复制，仍受限则手动复制已选全文。
4. 错目标、错标签、无权、响应不明或重开不符均立即停止。仅复读，不补写或自动重试。构建器、安装者不得代调、伪造回执或从脚本调用动作。界面没有可用按钮时不得自行另建或重构。

## 安装页验收与回传

按 docs/space-install.md「安装页证据核对」在独立私有证据目录保留原始签收、四份实测清点、profile.json、三份页面回执和 owner-page.json。真实用户委托助手在自己的已登录浏览器里操作可以核对，operator 填 authorized-assistant，保留明确授权和观察位置。不得代称本人。平台委托身份仍拒绝。只用平台既有只读资料确认持久和沙箱计数，无法取证填未知。没有平台日志不创建 read-logs.json。不得从应用字段合成独立证明。

在候选包根将 EVIDENCE 换为实际目录，先运行安装页专项检查。

```sh
node tools/muse-check.mjs --bootstrap EVIDENCE
```

退出 1 保留首错、原件和缺口后停止。退出 0 仅说明本次签收与安装页记录一致。核对独立真实构建及页面观察后再标明本次安装页生效，不能标工作台验证通过。在 EVIDENCE 中保存同版 MUSE-REPORT.json 工作副本，原模板不改。按安装指南把专项标准输出 JSON 填入 bootstrap，保留 progress 两条事实。填入本轮 target、build、private、frontend.layout=hatch、received、ownerPage 和实际受限原因。保留 verified=false，未测功能、后台、服务和独立证明不得填通过。使用以下命令定位后续工作。

```sh
node tools/muse-check.mjs --resume EVIDENCE/MUSE-REPORT.json
```

退出 2 表示未完待续。不得为了跑完阶段而填造十步结论。只有真正完成后续安装才按指南运行 --installation 和完整检查。本轮不授权继续同步、交付、生成、构建或写入正式业务。

## 单独授权的长期私人安装

只有用户明确选择固定为私人模式后，才按 [私人安装](docs/space-install.md#私人安装) 操作。先保存并验证 --bootstrap 所需材料。试用可跳过，已开启则须先封存并重开。核对当前标签和两笔记录，点「安装私人工作台」，勾选并确认一次。保存空库 private-installed.json。获准虚构数据验证后进入私人工作台，用一次快速创作测试项目及画布持久化。返回安装页，查看并复制 private-saved.json。关闭并重开同一空间，保存 private-reopened.json，进入首页核对原项目仍可见。发生异常仅复读，不补写或改库。

在同一证据目录运行 `node tools/muse-check.mjs --private EVIDENCE`。退出 0 仅核对应用三份回执，仍须实证操作者、重开与保存。单列私人使用结果，不替代正式验收，不将私人结果填入正式报告。不得启动安装者同步或交付，不得将本空间作为正式迁移目标。只转达脱敏回执，不上传项目。

## 另行获准的私人媒体测试

仅在新空间的私人安装验证完成后，由获准操作者使用虚构、无声素材。不得向聊天或服务发送交接内容。手动新增分镜应为 4 秒。选 30 秒，导回大于 192 KiB 且不超过 32 MiB 的 MP4 或 WebM，预览成功才保存。核对分片回执、封面和候选，关闭重开后通过版本页下载，逐字节比对原件。另测图片和续段，采用须单独操作。记录实测片数和重开证据，无法观察则写未知。分片中断可由操作者用同一文件续传。提交无回应只复读，禁止自动重写。不得在旧库增表或改建。

## 可选的短期试用（仅私人安装之前）

仅在安装页三份回执核对通过、用户另行确认后，按 [私有试用](docs/space-install.md#私有试用) 操作。只能在这个新空间试用一次。构建器和安装者不得代点。仅用「快速创作」生成空白项目和画布，不输入真实素材，不使用任何服务。保存、关闭重开、永久封存各留一份回执。对同一证据目录执行 `node tools/muse-check.mjs --trial EVIDENCE`，保留原始输出和退出码。不得追加安装事件或把试用报告填进 bootstrap。缺授权只交安装阶段结果。

在原私聊分开回传应用验收结果、宿主观察和平台独立证据。附三份应用回执、签收、清单、专项输出、续验输出及退出码、脱敏报告和缺口。记录首次阻塞、两类执行风险提示、每次确认、总耗时、实际写入次数与复制方式。不得传账号、地址、调用原始标识、访问凭据、用户内容或日志正文。未开始或中断只交已有证据。
