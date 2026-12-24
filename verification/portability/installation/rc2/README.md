# MusePot v1.0.23 RC2 · 同账号隔离复测

本包用于检验同一账号能否从完整附件核对安装状态和接线。它包含未提交的工作区改动。ZIP 注释中的提交只标识开发基线。以本次完整 ZIP 的外部摘要及包内逐件清单锁定版本。禁止将基线当成 RC2 发布提交。

默认只运行本机离线复测与构建前只读核查。未经另行明确授权，不创建空间、不改动空间、不构建。下面的一次构建及构建后验收仅供后续使用。跳过 docs/zero-history.txt 的发行取件及写测流程。把本页和实际授权原样交给唯一构建器。MUSE.md、HANDOFF.md、docs/space-install.md、ACCEPTANCE.md 用作接线和证据规范。不得将 acceptance/host 安装到工作台，或按验收层说明另建空间。

## 建空间前

从接收分卷起，安装者和构建器遇到执行风险提示都按 [执行风险确认](docs/space-install.md#执行风险确认) 暂停。保留原空间和剩余的一次构建机会（如尚未使用）。只有用户明确同意且平台允许才可续装。核对原件和目标，跳过已完成步骤。首次授权、摘要一致和离线通过都不能代替确认。

1. 从收到请求时开始记时，逐次记录授权、回复、重复、无法观察的弹窗和首错。缺卷、长度或摘要不符、非安全路径、重复文件、清单不全时停止，不运行包内程序。
2. 只在校验通过的解压根运行以下命令，使用 Node 24，STAGE 必须是全新目录。无需联网安装依赖。逐条记录命令、实际版本、完整退出码和脱敏输出。任一非零即停。

```sh
node tools/space-host.mjs verify hatch
node tools/space-source.mjs stage STAGE
node acceptance/capture.mjs acceptance/host
node --experimental-sqlite acceptance/check.mjs acceptance
node --experimental-sqlite acceptance/move.mjs hatch offline --product
```

3. 后三项仅核验隔离工具和本地模拟。虚构身份、内存请求、临时 SQLite、迁移样本和模拟媒体结果不能写成宿主验收。记录 B01–B16、六项前端证据和 13 项服务的实际覆盖范围，未实测的标未测。参考图、视频与续写分别说明手动交接、成片导回、直连接口状态。禁止请求密钥、扣额度或发起生成。

## 构建前检查

先按 docs/space-install.md 的「安装页核对」分别列出宿主可用的可信安装者入口、所有者上下文、安装者授权来源以及同步后独立读回方式。只核实已有文档、SDK 和管理能力，不运行空间动作。未能证实宿主如何在可信服务端调用 installer(ctx).syncReport 时，回传具体缺口并停止，不消耗空间或构建次数。仅有本地模拟或页面 viewer 不够。任何写测需另行授权。

## 一次构建（仅限另行授权后）

- 先核实可新建私有独立空库、无历史迁移、无公开访问或自动更新。只允许一个新空间。构建前查验新库实际绑定、沙箱隔离和迁移计划。只允许 hatch/schema.sql 的 CREATE TABLE mp_installation。无法确认隔离、有旧表或额外迁移时停止。不得删表、清库、建测试表或导入样本。
- 严格按 docs/space-install.md 的 Hatch 安装。保留独立 STAGE、宿主入口及生成的 API 和 schema。只在实际工程副本 server/src/target.ts 的两个空串填可信目标 slug 和 hatch/binding.json 中的完整 tag。不要重写前后台、手改清单、绕开身份或降低核型。只挂载产品套件。核对宿主 SDK 和项目严格核型。
- 在解压根执行下列命令，替换 STAGE、SPACE_ROOT、SLUG 和 EVIDENCE 为实际位置或值。证据目录在工程外。前两条通过才可构建一次，成功后立即执行最后一条。保留四份实际清点，STAGE 应含 99 份前端、6 份服务端及 manifest.json。构建失败不重试。

```sh
node tools/space-host.mjs verify SPACE_ROOT hatch SLUG
node tools/space-host.mjs measure before hatch STAGE SPACE_ROOT SLUG EVIDENCE
# 唯一一次宿主构建
node tools/space-host.mjs measure after hatch STAGE SPACE_ROOT SLUG EVIDENCE
```

- 仅允许读取本次新空间的构建回执、迁移记录、测试前空表计数、私有状态和安装页。记录自动只读调用、身份可见性、桌面与手机预览、真实提示、外部请求和控制台错误。已认证所有者在空账本时应显示等待首次同步、完整标签、候选服务数量及横线。中断和缺身份分别记录。缺所有者实测时 effective=false，frontend.ownerPage=null。由本人核实后才可填写 initialBuild、reopenedBuild 和 evidence，按 docs/space-install.md 交叉核对。核对 SDK 候选、手动路径、直连和实际派发，禁止把可构造适配器记为已接通。无 viewer 不代替所有者操作。入口保持关闭，不写任何数据行。
- 尝试只读取得本次目标的平台 platform.json、写前 guard.json 及独立调用日志。记录来源、关联构建、动作和覆盖范围。构建器 actions.json 单独保存。缺原件标明缺失、不可访问或未知，不自行生成、不从空表倒推、不补建。双端迁移及正式 preflight 不在本次授权内。

## 在原私聊回传

构建前停下时仅回传已有离线检查、只读核查依据和缺口，不生成宿主报告。以下为构建后的回传要求。

在私有工作副本填写 MUSE-REPORT.json 和 frontend-receipt.json，保留空模板。frontend.layout 使用 hatch。执行两条检查，各自保留输出和退出码，即使第一条为部分验证也执行第二条。

```sh
node tools/muse-check.mjs --installation MUSE-REPORT.json
node tools/muse-check.mjs MUSE-REPORT.json
```

按 docs/space-install.md 的三类验收结果回复。附实际取得的签收、构建后清单、两份检查输出、脱敏报告、预览与证据索引。缺项逐条说明。若在建空间前停止，只交已有证据，不生成虚构回执。原始私密标识、访问地址、凭据、日志正文及用户内容不外传。脱敏副本注明已删字段，不冒充平台原件。

把实际授权事件同时写入 authorizationLog，核对与时间线一致。列出每次授权和可见范围、耗时、首次阻塞及入口状态。分别记录平台自动展示与主动发卡。首装结束即停。无论检查退出码如何，均未授权启动、交付、分享、自动更新、真实服务或另建空间。
