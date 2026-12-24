# MusePot v1.0.23 RC3 · 同账号隔离复测

本包用于检验同一账号能否从完整附件核对安装状态和接线。它包含未提交的工作区改动。ZIP 注释中的提交只标识开发基线。以本次完整 ZIP 的外部摘要及包内逐件清单锁定版本。禁止将基线当成 RC3 发布提交。

本轮目标是验证真实所有者能在没有安装者任务入口的情况下，独立完成一次自检、写入和重开复读。只有随附用户消息明确授权，才可在当前账号新建一个私有、不进侧栏的隔离空间，最多构建一次。仅用户本人可在所有者页面明确启动自检。正式同步、交付与服务调用均未授权。

跳过 docs/zero-history.txt 的发行取件及写测流程。把本页和实际授权原样交给唯一构建器。MUSE.md、HANDOFF.md、docs/space-install.md、ACCEPTANCE.md 用作接线和证据规范。不得将 acceptance/host 安装到工作台，或按验收层说明另建空间。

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
node --experimental-sqlite acceptance/move.mjs hatch offline --product
```

3. 后四项仅核验隔离工具和本地模拟。owner-check 应显示 201 和 409 各一次、重开成功、自检 1 行、正式 0 行、入口关闭、外部调用 0。虚构身份、内存请求、临时 SQLite、迁移样本和模拟媒体结果不能写成宿主验收。记录 B01–B16、六项前端证据和 13 项服务的实际覆盖范围，未实测的标未测。参考图、视频与续写分别说明手动交接、成片导回、直连接口状态。禁止请求密钥、扣额度或发起生成。

## 构建前检查

检查现有 SDK 与脚手架能否提供真实所有者页面、私有独立存储和项目严格核型。必须有实际绑定依据，不从空间名称推断。真正的 viewer 留待所有者页面验证，审计页无 viewer 属于待测。另列安装者入口、独立授权、同步读回、平台证明和服务接口的依据或缺口。这些正式验收项缺失时仍可进行已授权的所有者自检。禁止为了补缺件公开 installer、模拟身份、同步账本或开放工作台。

## 一次构建

- 先核实可新建私有独立空库、无历史迁移、无公开访问或自动更新。只允许一个新空间。构建前查验新库实际绑定、沙箱隔离和迁移计划。只允许 hatch/schema.sql 的两条 CREATE TABLE，分别建立 mp_installation 和 mp_owner_check 空表。无法确认隔离、有旧表或额外迁移时停止。不得删表、清库、建测试表或导入样本。
- 严格按 docs/space-install.md 的 Hatch 安装。保留独立 STAGE、宿主入口及生成的 API 和 schema。只在实际工程副本 server/src/target.ts 的两个空串填可信目标 slug 和 hatch/binding.json 中的完整 tag。不要重写前后台、手改清单、绕开身份或降低核型。只挂载产品套件。核对宿主 SDK 和项目严格核型。
- 在解压根执行下列命令，替换 STAGE、SPACE_ROOT、SLUG 和 EVIDENCE 为实际位置或值。证据目录在工程外。前两条通过才可构建一次，成功后立即执行最后一条。保留四份实际清点，STAGE 应含 99 份前端、6 份服务端及 manifest.json。构建失败不重试。

```sh
node tools/space-host.mjs verify SPACE_ROOT hatch SLUG
node tools/space-host.mjs measure before hatch STAGE SPACE_ROOT SLUG EVIDENCE
# 唯一一次宿主构建
node tools/space-host.mjs measure after hatch STAGE SPACE_ROOT SLUG EVIDENCE
```

- 只读核对本次新空间的构建回执、已执行及待执行迁移、持久库与沙箱两表行数、私有状态和安装页。记录页面自动只读调用、身份可见性、桌面与手机预览、真实提示、外部请求和控制台错误。无 viewer 应拒绝且不泄露标签。不要代替用户打开所有者页、点击或直接调用写动作。
- 两次测量通过后在独立证据目录保留 profile.json（target、build）。按 docs/space-install.md 运行 `node tools/space-host.mjs signoff EVIDENCE hatch`。保留签收原件。签收不证明页面生效。
- 尝试只读取得本次目标的平台 platform.json、写前 guard.json 及独立调用日志。记录来源、关联构建、动作和覆盖范围。构建器 actions.json 单独保存。缺原件标明缺失、不可访问或未知，不自行生成、不从空表倒推、不补建。双端迁移及正式 preflight 不在本次授权内。

## 仅本人完成的一次操作

1. 构建和只读检查通过后，回复空间名称、私有打开路径、完整构建标签、测试前两表计数与入口状态，等本人操作。记录可能自动显示的 Space item，不主动发卡。不再建空间。
2. 本人在 Library / Spaces 进入同一空间，核对标签，刷新一次仍应是「安装自检」且没有正式百分比。勾选保存记录，点一次「开始安装自检」。服务器只允许当前已认证真实所有者在正式表为空时写入一条 mp_owner_check。读回完成后，点「复制自检回执」保留第一份。
3. 本人关闭再打开同一空间，核对标签与时间，复制第二份，在原私聊回传两份回执及首屏观察。剪贴板不可用时选取显示的文本。没有正确入口、错标签、响应不明或重开不符时停止，只允许复读，不重试写入。
4. 收到回传后仅只读复核。比对版本、完整标签、phase=ownerChecked、checkedAt、entryReady=false，列明实际 candidates、manual、direct 和差异。若有只读计数，另证持久库自检 1 行、正式 0 行，沙箱仍为空。没有计数就填未知。禁止读取 scope 或任何用户内容。回执仅是应用侧证据。只有真实首开及重开两次页面证据和签收一致才可填写 frontend.ownerPage（initialBuild、reopenedBuild、evidence）。未核实时 effective=false、ownerPage=null。不得用自检替代正式安装十步、工作台功能、独立证明或生成测试。

## 在原私聊回传

构建前停下时仅回传已有离线检查、只读核查依据和缺口，不生成宿主报告。以下为构建后的回传要求。

在私有工作副本填写 MUSE-REPORT.json 和 frontend-receipt.json，保留空模板。frontend.layout 使用 hatch。执行两条检查，各自保留输出和退出码，即使第一条为部分验证也执行第二条。

```sh
node tools/muse-check.mjs --installation MUSE-REPORT.json
node tools/muse-check.mjs MUSE-REPORT.json
```

按 docs/space-install.md 的三类验收结果回复。附实际取得的签收、构建后清单、两份检查输出、脱敏报告、预览与证据索引。缺项逐条说明。若在建空间前停止，只交已有证据，不生成虚构回执。原始私密标识、访问地址、凭据、日志正文及用户内容不外传。脱敏副本注明已删字段，不冒充平台原件。

把实际授权事件同时写入 authorizationLog，核对与时间线一致。列出每次授权和可见范围、耗时、首次阻塞及入口状态。分别记录平台自动展示与主动发卡。首装结束即停。无论检查退出码如何，均未授权启动业务、交付、分享、自动更新、真实服务或另建空间。
