# MusePot 功能与实现对照表

MP-098、040、063、085（F9、T17、S3）。空图片和视频节点与画布添加菜单支持「从素材库选取 / 从素材库加入」，直接复用已有文件记录，不重传原件；节点已有文件时只新建节点，不覆盖原卡。侧栏「问 Muse」引用素材库条目时向服务端提供图片和视频文件清单与画布空节点状态，可给出待确认的挂载方案：目标空卡同类型则填入，目标已有文件或无匹配空卡时只新建节点，确认后才落库且不触发生成。共享文件受永久删除引用保护。素材详情在 768px 以上双栏布局与长文件名上传时保持列宽收敛，不发生横向溢出或左裁切。见 prototype/src/pages/CanvasCards.tsx、Canvas.tsx、Library.tsx、Muse.tsx、WorkspaceAgent.tsx、styles.css、prototype/install/business.mjs、install/hatch/adapter.ts、server/chat.ts、server/agentPlans.ts 和 tests/space-business.test.mjs。

MP-040、095、052（F9、L2、F6）。素材详情选中文件后立即列出文件名和已确认进度，离开再回来仍可见，失败保留「重试」与「移除」。本页刚传完的文件用本机原件显示，不再取回。重开时显示加载百分比，支持的 MP4 边取边播。文件信息读取失败时给出「重试」，不得留空。断线满 3 秒才提示。工作台有较新修订时，本机草稿均无丢失风险就自动采用并重读，否则停下保留草稿。见 prototype/src/pages/Library.tsx、src/drafts.tsx、space/bridge.ts、space/workspace.tsx 和 tests/private-resilience.test.mjs。

MP-097、042、094（S3、F6、T10-video、U1）。私人空间把视频原件写入宿主文件库，图片仍按 128 KiB 存入分片表，工作台记录只留索引。委托回传的视频分片原位登记，不再经网页重传，仅上传封面。回收站显示文件用量及文字与索引占比，可永久删除单项、清理残留。永久删除、放弃草稿和移除模板用页面内确认窗，宿主内嵌页会静默拦截浏览器自带的确认框。宿主文件库缺少保存、读取、列举或删除任一能力时，视频沿用分片表。见 prototype/install/hatch/core.mjs、adapter.ts、generation.mjs、prototype/install/uploads.mjs、business.mjs、prototype/src/pages/DataPanel.tsx 和 tests/space-host.test.mjs。

MP-040、052、093、094、095（L2、P6、F6、T10-video）。私人画布上传原件时，同页断线等候连接恢复，按同一文件的已收清单续传。升级冲突、撤权、关闭和取消均停止，提交和生成不重发。卡内选片与批量上传共用本地取帧，持久保存 JPEG 封面。旧卡仅借用摘要相同的已有视频封面，不自动读原片或写库。见 prototype/space/bridge.ts、src/pages/CanvasCards.tsx、src/ManualTake.tsx、shared/canvasInputs.ts。

MP-075、093、094（F4、F6、L2、T10-video、T10-image）。私人画布按节点编号复制独立输入快照，保留原任务。委托结果和卡片上传显示已确认的持久化分片数，两片合并发送时逐片核对。回传票据与文件摘要分别校验。见 prototype/install/business.mjs、install/hatch/generation.mjs、space/bridge.ts、src/Takes.tsx、src/pages/CanvasCards.tsx。

MP-063、048、053（T17、T10-image、T12）私人对话读取本次选中图片的缩略图，缺图或超限不静默改发文字。对话新建图片卡时，自动连接的剧本只作来源，不追加到单帧提示词。手动连线仍传文字。桌面浏览器在画布卡片、结果页和聊天附件上均单击下载，手机与原生 Mac 保留保存面板。见 prototype/src/Muse.tsx、download.ts、prototype/install/business.mjs、hatch/generation.mjs 和 tests/space-host.test.mjs。隔离截图见[桌面](installation/vision-1280.png)和[窄屏](installation/vision-390.png)。

MP-096（U1、U2）只读验收禁用 edit 和构建器。切换时留存副本，切换后独立核对版本数、网页三回执及已有快照。缺失的证据保留未知，不额外构建。

MP-084、096（I1、U1、U2）。首装提示词核对完整 ZIP 及分卷。发布工具从历史正式版核验旧包、构建和存储格式，逐版演练升级、重开与回退。升级提示词和补丁使用同一份通过验证的版本清单。用户可直接发仓库链接和「帮我升级到最新正式版」，先只读确认原空间。见 [升级提示词正文](private-upgrade.txt) 和 [升级指南](../UPGRADE.md)。

MP-071、073、096（I4、U1、U2）新装仍按 MP-084 执行。升级使用独立工具核对旧构建、固定原始账本身份，生成同空间候选与回退副本，不改旧库。「关于」支持手动查版。所有者开启前台每日检查后，设置随私人空间保存，服务端按 24 小时间隔去重。无法联网时显示失败与正式版入口。宿主定时任务需另有授权和可取消的回执。参见[手机](installation/about-390.png)和[桌面](installation/about-1280.png)。

MP-090、084、095（F1、T15、I1、L2）私人工作台使用完整视口，首开、重开、返回和画布均不显示试用顶栏或预留高度。打开「关于」查看本页「读取记录」或进入「安装详情」。手机从工作台页尾进入，电脑从侧栏底部进入。试用保留期限与退出入口。见 prototype/space/entry.tsx、prototype/space/workspace.tsx、prototype/src/ui.tsx 与 tests/space-host.test.mjs。

MP-084、090（I1、F1）中英文仓库首页用《寄给冬天的春天》展示画布创作。封面中的安装用语与下方可复制的消息一致。双主题封面由 [render-covers.mjs](../tools/render-covers.mjs) 生成。原型继续使用[《晚班列车》模拟样本](simulation.md)。不改变工作台内的项目封面。

MP-001、084（I1、I2、L1）从 [INSTALL.md](../INSTALL.md) 锁定一个正式版。安装者先核对完整 ZIP 再交给构建器，构建器不得自行取源码包。普通首装默认请求加入 Muse 侧栏的空间区，按同一空间核实位置，无法确认时给出资源库入口。只在已授权的全新私人安装配置 privateOnOpen。实际所有者首次打开时自动自检、写入并分别读回两笔记录，固定私人模式。重开已核实的私人工作台直接进入，安装详情收纳回执和平台验收。试用、验收、未配置及中断恢复不自动写。见 tools/space-host.mjs、prototype/install/hatch/adapter.ts、prototype/install/view.mjs、prototype/space/entry.tsx。

MP-095、001（L1、L2）画布读取提示对新建和重开统一为「打开画布」，英文为 Open canvas，读取顺序和重试不变。见 prototype/src/pages/Canvas.tsx、prototype/src/Startup.tsx。

MP-095、040、052（L2、F6、P6）。私人画布视频输出在分片中断后保留播放器和已验证的前缀。原修订、文件身份和摘要复核通过后自动补缺片，播放器需要重建时恢复原位置和暂停意图。见 prototype/space/bridge.ts、prototype/src/CanvasVideo.tsx、Takes.tsx、tests/private-resilience.test.mjs。

MP-095、040、052（L2、F6、P6）。私人画布视频输出在浏览器支持时按已验证的连续分片渐进播放，原件操作仍等待整件校验。元数据超时后自动探测同一修订并恢复只读请求。见 prototype/space/bridge.ts、prototype/src/Media.tsx、mp4Preview.ts 和 Takes.tsx。合成测试图见[桌面](installation/stream-1280.png)和[窄屏](installation/stream-390.png)。

MP-095、040、093（L2、F6）。私人工作台取片和传片各自最多等待 60 秒。网络中断后减为单路，批量大小随慢读逐级减半，连续两次在 10 秒内成功后可逐级回到每组四片。只补缺失范围，完整校验后才交付原件。见 prototype/space/bridge.ts 和 tests/private-resilience.test.mjs。

MP-095、040（L2、F6）。私人工作台失联、恢复中或已知修订且间隔至少 45 秒再次查看时，在真实点击查看结果、播放、读取记录或检查连接时尝试请求宿主窗口焦点并立即归还。见 prototype/space/bridge.ts 和 tests/host-focus.test.mjs。仅以原修订的状态读回判断恢复，焦点记录单列。宿主可能忽略请求。

安装页长断线示例为合成数据，见[桌面](installation/link-1440.png)与[窄屏](installation/link-320.png)。

MP-084、095、040（I1、L2、F6）长断线时，安装页恢复轮给同一次只读请求留出冷启动时间。联网、页面重新显示和定时检查共用在途读取。私人画布在确认同一修订恢复后，允许中断中的媒体再补读一次。持续错误保留手动入口，拒绝或安装标签变化不得恢复。恢复不刷新整页，不重复安装、保存或生成。

MP-040、052、095（F6、T11、P6）冷开优先恢复可辨识的视频封面和可播放预览。原件仍需完整校验，失败不重发任务，不用空黑帧表示已加载。

原片第一帧不一定可用。生成封面时检查抽帧结果，旧封面即使能解码也要识别全黑占位。遇到这种占位时应显示可辨认的替代预览或明确状态，不能修改历史项目。已保存的候选沿用已授权的文件分片，禁止猜测原 Blob 键。仅在服务端明确支持时，私人工作台可按八片合读。超出响应容量或临时读取失败时，只对受影响的范围拆组，保持逐片和整件校验。

MP-016、006、095（T4、V3、L2）窗口改变后重开画布时避免已有节点挤出视野。自动适配只影响当前显示，用户主动平移与缩放仍正常保存。

本地合成样本见回执恢复[桌面](installation/resumed-receipt-1440.png)和[窄屏](installation/resumed-receipt-320.png)、视频等待[桌面卡片](installation/cold-video-1574.png)和[手机预览](installation/cold-video-390.png)、旧封面使用参考图[桌面](installation/legacy-video-1574.png)和[手机](installation/legacy-video-390.png)、画布适配[桌面](installation/fit-nodes-1280.png)和[窄屏](installation/fit-nodes-390.png)。这些图只说明原型状态，未包含用户作品。

MP-095、040（L2、F6）单组取片耗时达到 10 秒后，后续分片收窄至单路，普通读取优先。状态检查遇到暂时不可用或断网时限次退避，403、409、终局错误及无效回执不重试。

MP-095、040（L2、F6）从首页转入画布时，重新授权并核对文件元数据，复用同页已验过的封面与预览，限制最多 5 件、合计 64 MiB。强制重新加载仍重新取原件。

MP-095、006（L2、F6）从私人工作台继续上次画布时，重现已有视口和选区不触发位置或视口写入。实际交互仍保存位置，重连发现其他页面的修订时，先核对本机草稿，有丢失风险才停下。

MP-095、040（L2、F6）读取原件元数据与分片时，宿主抛出的临时 HTTP 错误与动作返回的同码响应采用相同的中断恢复流程。明确拒绝、修订变化、取消、文件不符时停止。

MP-095、040、094（L2、F6、T10-image、T10-video）弱网预览。按文件合并在途读取，中断时释放同批请求，只有相同文件和摘要才可续读已逐片核对的内容。分组读取共用本次授权的工作台快照。连接恢复后仅限次补读仍在显示的中断项，失败后可手动重读媒体。预览失败跟随失败的地址，后续已核验的原片可直接显示。重读不提交、生成或替换候选。

MP-095、093（L2、F6）私人工作台为普通读取与取片共用三路并发，发出前检查取消与当前连接状态。hatch/client.tsx 使用宿主 SDK 的自定义 fetch 传递原取消信号，覆盖读取、短状态检查与可核对的未提交分片。保留宿主默认端点、鉴权与 fetch 自带属性（含宿主声明的 preconnect），最终写入不随重连重发。

MP-095、093、094（L2、F6、T10-image、T10-video）私人工作台连接恢复。space/bridge.ts 在原授权通道内合并掉线检查，读回业务修订后仅继续安全的读取和未提交分片。切回前台、联网不触发重新安装、刷新整页或重放不确定写入。连接未恢复时保留原画布与草稿，显示恢复状态及手动核对入口。未同步草稿可在同一安装的原标签页刷新后恢复，等待本人核对。较新修订仅在草稿无丢失风险时采用。拒绝、标签不符、损坏回执和取消均不得放宽校验。

MP-094、049（T10-video、T10-image、F6）v1.0.36。委托中的卡片复用原有两段动画，排队、执行时显示像素小锅，回传、等待宿主确认、核验和保存阶段显示点阵显影，文字按真实状态显示。委托明确失败且无产物时区分模型繁忙、额度不足、生成超时和其他失败。文件无法交回或已收分片中断并过期时显示回传失败，保留原任务。原件超过 64 MiB 时写明实际大小和上限。未知结果保留核对入口，不自动重试。大于 4 MiB 的委托原件按序走 returnpart，末片 returnmedia。私人画布先显示排队、运行、文件回传、核验或中断，再显示长提示词。原票过期且无回执时允许所有者指定同任务原件清单，限时补回并标记来源。仅限本地所有者的 Muse 私聊按已锁定的清单交回同一文件。逐片及整件校验后自动写回一个候选，不重新生成。对应 prototype/install/hatch/generation.mjs、adapter.ts 与 src/Takes.tsx、src/MusePot.tsx、src/pages/CanvasCards.tsx。MP-095（L2）私人模式复用已核验的大文件，总缓存仍不超过 64 MiB，每次先重新核权。MP-096（U1）升级只放行已过期且无回执、无分片的配对委托，保留原始快照。

MP-094（F6、T10-image、T10-video）install/hatch/adapter.ts 的 returnmedia 在条件更新明确返回零行时，允许复读同一私人空间一次。仅当序号前进且原任务与一次性授权记录均未改变，才将已核验回执合入新快照并再次条件领取。不得覆盖并行保存的数据，未知提交不重试。占位响应丢失须读回本次唯一标记与原任务。文件保存异常只允许核实空键后按同一摘要补存。详见生成任务接口。

MP-093、094（F6、T10-image、T10-video）分片上传与候选恢复。space/bridge.ts 在分片传输短时中断后限次核对同一文件会话，仅补缺片，最终提交不重放。src/Takes.tsx 在画布打开、联网或回到前台时核对原任务，合并同任务的并发核对。保存不明时只读核对，未确认的暂存结果仍需本人确认。不得重新派发生成、覆盖采用项或把已完成候选重开计为新回调。

MP-095（L1、L2、F6）私人工作台加载诊断。space/bridge.ts 和 src/transport.ts 仅在当前页面内存记录最近 32 条读取阶段、结果码和耗时。space/entry.tsx 可展开查看。不得记录工作区标识、地址、内容或异常原文，不上传。src/Startup.tsx 首屏优先读项目，src/pages/Canvas.tsx 先读画布与关联项目，再读节点连线、候选，成功后开放编辑与预览。读取失败停在原页，只重读失败项。切回前台不追加在途请求。确认恢复后，启动失败可自动补读一次，已挂载媒体只恢复连接中断项。用户主动返回或已确认删除、归属不符时才离开。

MP-006、094（L2、F6）私人工作台重开。space/bridge.ts 对业务只读请求的瞬时故障最多补读一次，单独计时。分组读取只拆分失败组，每片最多再读一次。取消、拒绝或损坏时停止，不重放生成或结果未知的保存。

MP-094（F6、T10-image、T10-video）私人画布智能体委托。服务端从当前节点与已启用的上游素材组装任务，预览时说明将提供的数据和未知费用，用户逐笔确认。参考图按原件校验，较大图经限时只读动作 readreference 取回，不能用缩略图代替。预览显示加载状态，空间分组读取并复用已校验媒体。按任务号查回并验证文件，当前节点未变才自动保存候选，不自动采用。原生文生图与手动交接保留。若已找到同任务私有文件但宿主无法确认完成，可在「核对状态」后选「核对并导回暂存文件」。该候选标记为「暂存导回 · 平台未确认」，不计为自动回写通过。

MP-048、049（T10-image、T10-video）可选服务端适配。install/hatch/media.mjs 按授权顺序组装 Image 2 参考图编辑，video2.mjs 接收 WebP 参考帧。仅核对模拟传输与防重，默认关闭。私人画布仍以实际宿主绑定为准。

MP-048、051（F6）核对按钮绑定点击时的任务号。即使预览返回前自动恢复已完成，src/pages/CanvasCards.tsx 和 Canvas.tsx 仍只允许核对该任务，不转到新生成确认。

MP-048、051（T10-image、F6）原图恢复。src/pages/Canvas.tsx 打开私人画布后由 src/Takes.tsx 串行核对本画布有依据的未完成图片。保留宿主原始相对地址，验证原字节和解码后写入同号候选。space/bridge.ts 丢失写入响应时只复读，成功才显示完成。不得重新派发。

MP-048、051（T10-image、F6）补充。私人画布任务已领取且无最终回执时显示「结果待核对」。install/hatch/generation.mjs 只接受原任务回执或派发前绑定的独占随机键对应的文件元数据，旧任务无键不得猜配。src/Takes.tsx 分开提示回执、地址、读取、解码和保存状态。核对时不得再生成或推断扣费。

v1.0.36 沿用 MP-047、048、049、093。画布按当前节点、有效连线和已提交文件在空间服务端复算生成预览。确认时区分原生文生图、带图参考与视频能力，未接通直连的参考图与视频可按 MP-094 逐笔授权委托，保留手动交接。生成任务按唯一编号领取，未知结果只查原记录，不重复派发。对应 T10-image、T10-video 与 F6。

MP-001、002、084 的 I1/I2、L1 新装入口见[私人安装简版](private-install.md)。发行工具从同一完整 ZIP 生成网页分卷和带整包摘要的[安装提示词](private-install.txt)。[首装对话](../INSTALL.md#首装对话)默认简报决定、实际状态和下一步，逐次保留风险提示，技术核对结果按需提供。本地修订沿用 MP-084。普通首装由所有者首次打开触发，也可在手动模式选择「安装并进入私人工作台」，自检、两笔账本及固定私人模式各写一次，每步独立读取。试用、平台交付和逐步验收保留原入口。自动读回不得充作关闭重开证明。

MP-011、040、051、093 的新建项目、手动导回和文件提交在响应不明时按唯一标识和预期修订只读复核。禁止重放未知写入。分片读取限次恢复，拒绝身份、摘要或片序不符。见 ACCEPTANCE.md 私人安装与弱网复测。

v1.0.36 沿用 MP-084、032、047、070、093。全新私人库使用 install/hatch/schema.sql 三表。用 35 片视频核对断点续传、提交、重开与版本下载，旧两表库维持原限额。space/bridge.ts 和 space/entry.tsx 不自动重放写入。未确认的写入仍须人工核对。Studio.tsx 新镜头 4 秒，ManualTake.tsx 保留旧镜头剪辑时长。

MP-001、002、084 的 I1/I2 在 install/hatch/adapter.ts、space/entry.tsx 和 install/view.mjs 核对所有者、完整构建标签、空账本与断线、服务端同步及复读。MP-048、049、057、093 在 install/hatch/core.mjs 区分 SDK 候选与手动交接，核对导回和续写。参见[安装页核对](space-install.md#安装页核对)。

MP-001、002、084 的 I1/I2 覆盖[执行风险确认](space-install.md#执行风险确认)。安装者与构建器都要保留暂停点，核实用户选择、包和目标后再决定能否续装。

v1.0.36 收尾优先核实 MP-048 参考图生成和 MP-049 普通视频生成。MP-026 两条语音服务可延期，缺失时保留手输和已有内容，分别记录限制。详见[媒体验收顺序](generation-api.md#媒体验收顺序)。

[Muse Video 2 升级方案](video2-upgrade.md)记录本轮调整。单次生成优先，续写逐段确认，智能导演按需分镜，取消「一镜到底」独立模式。MP-054–062 按新流程调整，宿主生产能力另验。

MP-026、048、049、057、068 的六项媒体分支在 install/services.mjs 的 prepareMedia 核对服务端授权范围、素材类型与版本、听写顺序和剪辑帧界。MP-070 先运行正式回执的 readiness 诊断，再独立执行 preflight。带 probeChallenge 的只读核对动作只证明路由和拒绝行为，不计入正式动作职责。

MP-049、057、068 的 Video 2 请求仅由已选择相应模型的可信服务端组装，见 install/hatch/video2.mjs。MP-070 迁移先核对两端身份、目标、版本和原件摘要，再在空白且未交付的目标库执行条件写入，见 install/hatch/migration.mjs。经宿主单独核实的分片表可接收超过单行上限的同版迁移，双端支持分片时，64 MiB 以内的大媒体用清单和独立分片迁移，分片逐件校验后才提交索引。迁移安装的验收与交付授权须匹配同一清单摘要，交付前服务端重新读回并核对附件。

先按功能编号查这一张表，再按 [MUSE.md 的十步顺序](../MUSE.md#十步复现与验收对照) 搭建。MP 编号标识功能，步骤表示何时实现，T、F、LV 等编号表示用什么方法验收。一个功能可以有多项检查，同一检查也能验证多个功能。调整步骤、改名、换实现时保留原编号，新增功能分配新号，删除后在变更记录中保留旧号，不复用。编号只用于交接和报告。

- **实现**列相对 prototype/，skills/、tools/、docs/ 和根目录文件除外。文件后的 # 指向代码中的函数或路由。前端列给出操作入口，服务列给出数据处理或宿主接入的参考位置。宿主可以选用等效服务，交付时须指出实际实现与读回位置。只有规则或能力探测的行不表示平台已接通。
- **图**列写 screenshots/ 内文件名，省略扩展名。普通名称覆盖 desktop、mobile 和已有英文同名图。interactions/ 为单张过程图。无独立画面的功能标为「无」，用实测记录验证。看图步骤见 [操作剧本](simulation.md)。
- **验收**列对应 [操作用例](../HANDOFF.md)、[自检表](../ACCEPTANCE.md) 和 [长视频规则](../skills/README.md)。按编号记录当前版本的操作、结果和证据。复用检查时分别说明关联功能，不能用一张截图证明数据已保存或任务已执行。数据归属查 [数据模型](data-model.md)，委托与返回查 [生产服务](generation-api.md)。

MP-070 的 Hatch 服务适配见 install/hatch/adapter.ts 的 nativeBindings。MP-035（含带图）、037、048（纯文生图）、063、088 分支须取得有效参数和首次调用前截停回执。MP-026、048 参考图、049、057、068、085 缺绑定时关闭。原件清点、实际编译模块清点、页面复读分开验。

安装必须接通可用服务，验收止于真实调用之前。第 0 轮把 [服务接线表](generation-api.md#安装接线与零派发验收) 交给构建器，先明确 13 项的处理分支、隔离副本和截停位置。第 2 轮核对 MP-026、035、037，第 3 轮核对 MP-048、049、057、063、068、085、088，第 4 轮按 MP-070 对照同一生效构建的 services、功能回读和生产检查。正式入口 403 只证明门禁。MP-063 普通问答与 MP-085 多步委托分开取证，委托隔离与回调身份未核实的分支保持关闭。

MP-084 的 v1.0.36 私人安装沿用 I1、L1。可在新空间一次选择长期自用，或逐步完成两笔记录并重开后再选择私人模式。试用必须未开始或已封存。服务端复算账本并以条件更新将空业务库从 locked 转为 private，按所有者、目标、版本、构建及第二笔摘要保护读写。只在私人通道使用持久业务数据，不导入试用数据。私人模式不原地转为平台交付，entryReady 仍为 false。核对安装、保存及重开三份私人回执，不计入正式进度。平台验收保留独立路径，见[私人安装](space-install.md#私人安装)。

MP-084 的 Hatch 逐步验收允许本人或明示受托者使用真实所有者会话确认一次自检，服务端在独立 mp_owner_check 表记录时间与作用域，另一次只读请求核对持久记录并列出当前候选、手动交接和直连状态。自检不产生正式进度。另行确认可在锁定账本用 ownerInstall 记录两项第 0 轮事实。按首笔、追加、重开三份回执复算，递归排序对象键，保留数组顺序。另获授权可在锁定的第二笔后进入一次 60 分钟私有试用，沿用工作台与业务处理器，使用独立试用字段。核对项目和画布重开、封存及过期拒写。画布和首页在同一文档返回安装页，重新读取账本。安装者接续前必须核对两笔原始记录，已开始的试用须封存。服务端在宿主锁内分别核对同步授权、独立验收和交付批准，重新打开正式页面读回，不能用试用记录代替。试用不授权正式入口、服务或交付。正式验收仍需在真实事件追加前后两次回读正式入口，核对同步和交付的调用方身份。MP-070 只接受同构建有效输入抵达实际调用边界的证据，参数错误、资源不存在、服务关闭等拒绝单列。MP-063 普通问答与 MP-088 摘要须分别直连推理并同步返回。MP-088 在隔离副本预置已完成的虚构历史以触发摘要。

MP-070 的完整候选验收同时核对同一安装中的 B01–B16、六个前端检查点与服务封存记录。后台固定样本使用独立试验表，前端测量只取隔离页面。三者不代替正式交付授权。

MP-070 双端预检见 [平台原件核对说明](space-install.md#平台原件与构建器清单)。逐端列出缺失的原件，保留字段诊断。构建器动作清单可用来核对平台清单是否漏报或改动参数，不能证明权限、存储归属或调用日志。

MP-070 分列产品功能、宿主实测、平台独立证明。见 tools/muse-check.mjs 和 [安装验收说明](space-install.md#三类验收结果)。报告检查项、隔离样本结果与平台证据分别计数，互不补分。交付仍须原有核验与单独批准。

MP-001、002、004、040、070、084 的正式首装在第 0 轮核对 `tools/space-host.mjs` 与 `prototype/install/hatch/`。前端原件接入所有者专用动作，安装账本和业务快照分别校验。I1/I2 查未同步、越权与账本前缀，F1/F14/F17 查持久化和旧修订拒绝，L1 查独立交付授权。验收副本的启动、预览与封存不会打开产品入口。

## 创作与交接核查

[产品画廊](gallery/README.zh-CN.md)展示 MP-014、MP-048、MP-094 的操作路径。展示素材的来源见 [ASSETS.md](../ASSETS.md)。分镜、画布与委托仍须按 F4、F6、T10-video 在本次构建核验。

MP-084 的同步和回读使用 [sync.mjs](../prototype/install/sync.mjs) 与 [progress.mjs](../prototype/install/progress.mjs)。MP-070 的 13 项服务、MP-063/085 分流、MP-088 摘要及委托回调共用 [services.mjs](../prototype/install/services.mjs)。全部服务端原件随暂存目录交接，只在服务端导入。随请求附完整 ZIP 时直接核对该包，不另取仓库。用 [离线用例](../tests/space-runtime.test.mjs) 复核协议，再按 I1、T17 和各服务所属检查核对实际宿主绑定。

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

MP-063、085、047–049（T17、F27）私人工作台对话。所有者每次发送调用一次推理。服务端读取当前项目、画布、引用、附件与最近 8 条消息。回复可包含一份待确认方案。用户确认后才建文本、图片或视频卡，或修改明确引用的一张卡的正文或提示词。媒体建卡后打开画布预览，另行确认才生成。图片附件可作为参考，文本附件提供摘录。推理失败或项目版本冲突不保存消息，超时重开核对，不自动重发。见 prototype/install/business.mjs、prototype/install/hatch/adapter.ts、prototype/src/Muse.tsx、prototype/src/pages/Canvas.tsx。

MP-085 的多步聊天在服务端通过两次结构化推理生成受限查询计划与答复，单列于 MP-063 的普通问答之外。MP-026、048、049、057、068 的六个媒体分支按[服务接线](generation-api.md)逐一校验输入和宿主执行器。参数验证、真实调用前截停和生产验证分别留证。第 0 轮同时核对两套独立工程、B01 两轮导入和原始动作记录。

MP-001、002、004、040、070、084 的前后台联测沿用 I1、I2 与既有 B01–B16。用同一候选版的安装视图、工作台、桥接和业务模块核对进度回读、真实界面保存、重开与关闭。实验授权与正式交付分离。开发仓库入口为 `verification/portability/workbench/`。封存后按[网页操作](../verification/portability/installation/owner.md)只读准备原件，再手动下载。以浏览器实际落盘及独立比对为准。

v1.0.36 沿用 B01–B16 与原 MP 编号。小型私有工作区可由 `records.mjs` 的 `conditionalStore` 在宿主单行条件更新上执行同一业务路由。未授权、版本冲突、超出 512 KiB 快照或写入异常均不发布草稿。隔离验证见 `verification/portability/business/`，与安装报告的宿主通过证据分开。

MP-002、004、040、070 的 R3 专项试验仅验证小型隔离样本的带版本条件更新、单记录撤权及四次媒体取证。未纳入安装清单，不能替代 I1、B01–B16 或正式后台事务证明。

MP-002、070 的数据库专项 R5 单独核对启动归属、两次条件更新竞争、到期和关闭回执。仅用独立测试表。页面事件与服务端动作必须共同复测，辅助函数输出不能单独作为接通依据。另验本地所有者类型收窄和逐动作签名。

MP-002、070 的第 0 轮和 I1 按[接线证据](space-install.md#接线证据)核对出口计数、事务、逐阶段结果、撤权及同构建回执。专项实验不折算 B01–B16 或生产通过项。

MP-004、005、010、031、042、075 复用 [业务动作](../prototype/install/business.mjs)和[表结构与存储](../prototype/install/records.mjs)。MP-040、044 的附件和 Markdown 分块由 [上传模块](../prototype/install/uploads.mjs)处理。按[可移植后台](space-install.md#可移植后台)核对支持范围，先在独立存储用现有前端验证写入、重开、冲突与回滚。宿主扩展和 B01–B16 另验。

轻量验证包仅附本表和自检表供查编号。下文涉及原型、截图、工具、Skill 和其他设计稿的路径均指同版完整仓库。单独复验时从 [验证入口](../verification/README.md) 开始。
B01 核对导入会话、两轮 ID 对照与独立回读，B07 复算原始 ZIP。其余场景绑定同轮动作回执。交付检查须从私有附件重新计算，只有汇总表时不能认定通过。

按 [B01–B16](../verification/scenarios/cases.json) 的 features 字段反查关联功能。执行 `node tools/muse-check.mjs --feature MP-050` 可见对应 B08、B09。场景共用本表现有编号，不改变产品范围。镜头、节点和文件计数从宿主回读，不能从界面推断。具体执行边界见 [验证套件](../verification/README.md)。

## 空间、数据与首屏

| 编号 | 步骤 | 功能与入口 | 前端或规范 | 服务或规则 | 数据归属与应见结果 | 异常与回读 | 图 | 验收 |
|---|---|---|---|---|---|---|---|---|
| MP-001 | 0 | 私人旁聊接管安装与目标核实 | MUSE.md IMPLEMENTATION-PRINCIPLES.md docs/space-install.md prototype/space/entry.tsx | server/production.ts#features tools/space-source.mjs | 主聊自动新建或续用唯一私人旁聊，旁聊直接接单，核对账号、唯一空间、存储、读写和委托能力 | 核实接单回执，不重复建聊或建空间，边界不明停止写入，缺能力单列 | 无 | I1 S1 |
| MP-084 | 0 | 安装进度与旁聊回退 | prototype/install/index.html prototype/space/entry.tsx | prototype/install/progress.mjs prototype/install/sync.mjs prototype/install/view.mjs tools/muse-check.mjs | 普通私人首装请求加入侧栏，授权的空库由所有者首开自动安装。手动模式可选择一键安装。逐步验收允许本人或明确受托操作已登录所有者页自检，单独授权后按固定事件初始化账本、确认读回并重开核对，首装各入口铺满视口，按交流语言展示同一账本的十步进度，待确认时暂停动画并提示返回 Muse 对话，可单独开启隔离试用，正式工作台仅在宿主核验交付后加载 | 返工、断线、摘要与账本不符或状态缺失不放行，无法同步时在同一私人旁聊回报 | install | I1 L1 |
| MP-089 | 0 | 安装加速与正常安装回退 | prototype/install/index.html | tools/install-plan.mjs verification/scripts/sidechat.py | 私人旁聊核实能力后分工准备，主代理验收回执，唯一构建者按原十步写入 | 缺能力直接正常安装，异常停用加速并按原账本续做，回读与验收不减项 | install | I1 L1 |
| MP-002 | 0 | 核定安装或升级版本 | UPGRADE.md | version.json | 固定来源、修订、数据与规则版本，核对构建器收件、原件摘要、实际入口及生效证据 | 不得混版、照摘要重写或用重复回执代替验收 | 无 | I2 |
| MP-003 | 0 | 加载工作台内置规则 | skills/README.md | version.json skills/musepot-editor/SKILL.md skills/manifest.json tools/video-workbench.mjs | 当前工作台核对模式、正文与摘要，剪辑规则另核 | 缺件或摘要不符停用对应模式，不全局安装 | 无 | LV1 I1 |
| MP-004 | 1.1 | 项目归属与共享文件 | shared/model.ts | server/db.ts server/files.ts prototype/install/records.mjs | 按项目、画布、节点和文件 ID 读写 | 同名不混用，回收项目后共享原件仍可读 | 无 | S1 S3 F14 |
| MP-005 | 1.1 | 自动保存与断点恢复 | src/drafts.tsx src/resume.ts | server/recovery.ts server/db.ts prototype/install/business.mjs | 草稿和最后位置按对象保存，重开可接续 | 断网、拒写或冲突保留未确认稿 | 无 | T1 S2 P4 |
| MP-006 | 1.2 | 冷启动、热启动与重试 | src/Startup.tsx | src/api.ts | 普通慢启动显示「烹饪中…」或「Cooking…」，画布恢复保留具体说明，分开记录宿主和工作台耗时，缓存命中后可操作 | 超时可重试，尊重减少动效 | startup | L1 L2 L3 |
| MP-095 | 1.2 | 私人画布分阶段恢复与只读诊断 | src/pages/Canvas.tsx src/transport.ts prototype/space/entry.tsx | prototype/space/bridge.ts | 首屏优先项目，详情、图结构与候选分阶段读，展开读取记录 | 失败保留原页，重读失败项，禁存原文 | 无 | L1 L2 F6 |
| MP-007 | 1.2 | 主页、导航与返回 | src/App.tsx src/pages/Home.tsx | src/router.ts src/resume.ts src/transport.ts prototype/space/entry.tsx server/index.ts#previews | 按内容宽度重排，标题下先显示继续创作横幅，只用最后打开的项目，手机单图，平板与电脑按宽度拼图，恢复上次位置 | 缺图保留接续，不跨项目，不预载视频，旋转、后退不白屏 | home home-agent | F1 T8 V1 V2 P1 P2 F23 |
| MP-090 | 1.2 | 关于 MusePot | src/App.tsx src/pages/Home.tsx | src/ui.tsx#Sheet LICENSE version.json | 左栏底部「关于」，收起为信息图标，手机工作台页尾进入。版本号与 Git 标签、交接包文件名一致，查看作者、MIT 和 GitHub。私人模式另有读取记录和安装详情 | 仅主动打开外链，关闭保留原页与草稿，无需联网查看署名 | about | F1 T15 |
| MP-008 | 1.2 | 双主题和通用控件 | src/musepot.css src/MusePot.tsx | src/MusePotEngine.ts | 主题、焦点、下拉菜单、触控热区一致 | 不支持定制菜单时保留原生选择 | darkroom home library-detail | V4 F9 |
| MP-009 | 1.2 | 界面语言与正式文案 | src/i18n.ts | shared/i18n-en.ts | 参考编号、用途和生成方式随界面语言显示，提交保留原编号，自动提示标签按描述语言生成 | 检查英文溢出、确认与重编、结果详情及旧内部标记 | home shots canvas composer confirm video-preview | V5 T15 |
| MP-074 | 1.2 | 全局快捷键与搜索 | src/App.tsx | src/drafts.tsx src/ui-store.ts | 快捷键进入搜索、速记、侧栏或执行保存与撤销 | 输入中和模态框内不误触 | home ideas | F1 T8 S2 |

## 项目与画布

| 编号 | 步骤 | 功能与入口 | 前端或规范 | 服务或规则 | 数据归属与应见结果 | 异常与回读 | 图 | 验收 |
|---|---|---|---|---|---|---|---|---|
| MP-010 | 1.3 | 快速创作 | src/pages/Home.tsx | server/index.ts#/api/projects/quick-create server/db.ts#tx prototype/install/business.mjs | 自动编号并一次保存项目与首张画布，直接进入 | 连点不重复，失败不留半个项目 | quick-create | F14 |
| MP-011 | 1.3 | 新建项目与系列 | src/pages/Projects.tsx prototype/space/bridge.ts | server/index.ts prototype/install/business.mjs | 创建防连点，响应不明只读核对。独立作品可不选系列，有系列时可切回独立 | 空系列不显示多余选择框 | projects | F2 |
| MP-012 | 1.3 | 项目筛选、列表与封面视图 | src/pages/Projects.tsx | src/api.ts | 类型、状态与列表视图可切换，封面占位同宽 | 无图、坏图时标题仍对齐 | projects projects-grid | F16 F2 |
| MP-013 | 1.3 | 项目重命名与归档 | src/pages/Projects.tsx src/pages/Project.tsx | server/index.ts | 两处菜单更新同一项目，引用 ID 不变 | 刷新核对同名项目和旧链接 | project-export project-home | F14 S3 |
| MP-014 | 1.3 | 项目内画布、分镜、写作、资料 | src/pages/Project.tsx | src/router.ts src/resume.ts | 首页四张等大像素卡，上排画布、分镜，下排写作、资料，页签同序，继续创作直达上次位置 | 切项目不串画布和选中状态 | project-home project-canvases | F14 T8 F26 |
| MP-015 | 1.3 | 画布列表与新建 | src/pages/Canvas.tsx | server/index.ts | 画布按 project_id 归属，历史画布可重开 | 不按同名项目推断归属 | canvases project-canvases | F14 T4 |
| MP-016 | 1.3 | 平移、缩放与适应全部 | src/pages/Canvas.tsx | src/pages/canvasGeometry.ts | 保存视口，单指移动、双指缩放 | 松指、取消、旋转不跳位，移动中零写入 | canvas | T4 V3 P3 P5 |
| MP-081 | 1.3 | 画布导航器 | src/pages/CanvasNavigator.tsx | src/pages/Canvas.tsx#zoomAt | 右上角单入口，桌面默认展开记偏好，手机默认折叠。点图或拖框定位，百分比复位 | 负坐标、侧栏和旋转后视野一致，定位不改卡片或重载媒体 | canvas navigator darkroom | F17 T4 V3 P3 |
| MP-017 | 1.3 | 新建、选择、双击编辑节点 | src/pages/CanvasCards.tsx | src/pages/Canvas.tsx | 类型、名称分开，双击已有卡编辑，空白收起 | 取消不建卡，播放器操作不抢焦点 | inspector composer | T13 F4 F25 |
| MP-018 | 1.3 | 框选、拖动、缩放卡片与撤销 | src/pages/Canvas.tsx | src/pages/canvasGeometry.ts | 节点尺寸和世界坐标重开一致，分镜组整体移动 | 负坐标、缩放、撤销后线头仍贴边 | canvas | T3 T4 F4 P5 |
| MP-075 | 1.3 | 节点复制、删除与还原 | src/pages/Canvas.tsx | server/index.ts#/api/canvas/:id/duplicate server/recovery.ts prototype/install/business.mjs | 复制得到独立节点，删除同步关联边 | 撤销恢复原连接，不删共享文件 | canvas | F4 S3 |
| MP-076 | 1.3 | 批量导入图片与视频 | src/pages/Canvas.tsx | server/files.ts | 按一次选取和落点排列媒体节点 | 上传完成先后不改变落点，导入视频可播放 | video | F4 T12 |
| MP-019 | 1.3 | 左入右出与端口吸附 | src/pages/Canvas.tsx | src/pages/canvasGeometry.ts server/inputs.ts#connectInput prototype/install/business.mjs | 右出口到左入口，保存有向边，与屏幕位置无关 | 自连、同侧、非法来源拒绝，移动不反向 | connections | T14 F4 |
| MP-020 | 1.3 | 拖空创建上游或下游 | src/pages/Canvas.tsx | server/index.ts#/api/canvas/:id/extend server/inputs.ts#connectInput | 由起始端口决定方向，选类型后建卡连线 | 点空白取消，撤销一次还原 | upstream extend | T14 F4 |
| MP-021 | 1.3 | 管理连线与调整参考顺序 | src/CanvasInputs.tsx src/pages/Canvas.tsx | shared/canvasInputs.ts server/inputs.ts#retarget server/inputs.ts#reorderInputs | 直接点缩略图，定位、改接、排序或断开 | 刚连即断再连，刷新核对顺序和输入 | connections composer | T4 T14 |
| MP-022 | 1.3 | 分镜上画布与反向编组 | src/Studio.tsx src/pages/Canvas.tsx | server/gen.ts#sendShots server/studio.ts#groupShot prototype/install/business.mjs | 同源重复发送复用节点，反向编组保留来源 | 重新打开核对节点数和组位置 | shots inspector | T3 T4 |
| MP-023 | 2 | 原稿差异与选择性同步 | src/SourceReview.tsx | server/sources.ts#syncNode | 以来源快照比较差异，按字段采用 | 源稿已删、冲突或确认过期时保留手改 | interactions/source | T5 F5 |
| MP-024 | 2 | 上游修改提示 | src/pages/Canvas.tsx | shared/canvasInputs.ts#changedInputs | 直接和间接下游显示影响，保留原结果 | 循环终止，撤回提示消失，不自动派发 | inspector | F8 |

## 写作、分镜、素材与导出

| 编号 | 步骤 | 功能与入口 | 前端或规范 | 服务或规则 | 数据归属与应见结果 | 异常与回读 | 图 | 验收 |
|---|---|---|---|---|---|---|---|---|
| MP-025 | 2 | 首页速记与附件 | src/pages/QuickCapture.tsx | server/files.ts server/index.ts | 助手文字仅回填草稿，保存后文字、类型、标签和附件进入灵感 | 空态可用，展开不挤动首页 | home quick-note | F1 F22 |
| MP-026 | 2 | 语音输入 | src/pages/QuickCapture.tsx src/pages/VoiceButton.tsx src/dictation.ts | server/dictation.ts | 将确认的转写交给当前输入框 | 权限或转写不可用时保留手输 | home | F1 |
| MP-027 | 2 | 灵感检索与分类 | src/pages/Ideas.tsx src/categories.tsx | server/index.ts#/api/categories prototype/install/business.mjs | 素材库管理灵感、标签和自定义类型，置顶图钉常亮 | 旧入口仍可达，重名不覆盖 | ideas idea-detail | F1 F14 F20 |
| MP-028 | 2 | 灵感关联、合并与转项目 | src/pages/Ideas.tsx | server/index.ts#/api/ideas/merge server/index.ts#/api/ideas/:id/to-project | 维护灵感互链和项目引用，允许独立项目 | 合并后复查原有引用 | idea-detail board | F1 F2 S3 |
| MP-077 | 2 | 灵感上画布 | src/pages/Ideas.tsx src/pages/Home.tsx | server/gen.ts#sendToCanvas server/sources.ts#ideaFields | 按灵感标识定位来源并带入内容 | 改稿再发送时保护画布手改 | ideas canvas | F1 T5 |
| MP-029 | 2 | 项目概览与灵感板 | src/pages/Project.tsx | server/index.ts | 项目简介、背景资料和引用笔记按项目存储 | 同一灵感跨项目不覆盖各自备注 | overview board | F2 F14 |
| MP-030 | 2 | 上传、更换与移除封面 | src/pages/Project.tsx | server/files.ts | 项目引用封面，列表与网格同步 | 取消不替换，移除不误删共享文件 | cover-upload cover-replaced projects-grid | F2 F16 |
| MP-031 | 2 | 故事正文与历史 | src/pages/Project.tsx src/drafts.tsx | server/db.ts server/index.ts prototype/install/business.mjs | 保存正文和最近 30 版，返回续写 | 离开前未保存的内容可恢复 | story | T1 S2 S3 |
| MP-032 | 2 | 大纲、场景与分镜筛选 | src/pages/Project.tsx | server/studio.ts prototype/install/business.mjs | 依次定位场景、镜头，汇总时长 | 删除场景保留原镜头 | outline shots | T2 S3 F24 |
| MP-033 | 2 | 自由剧本编辑 | src/pages/Project.tsx | server/index.ts | 保存剧本元素类型、顺序及正文 | 切页、重开核对内容和顺序 | script | T1 T8 S2 F24 |
| MP-034 | 2 | 项目设定与系列继承 | src/pages/Project.tsx | server/index.ts | 按归属读取，系列只读，项目可编辑 | 修改项目不回写系列 | bible | F3 |
| MP-083 | 2 | 双语创作模板与个人模板 | src/TemplateLibrary.tsx src/TemplateButton.tsx | shared/creationTemplates.ts prototype/templates/index.json server/ai.ts#appendCandidates prototype/install/business.mjs | 12 套模板分阶段调用，剧本、分镜、Agent 共用，逐行采纳 | 取消零写入，文件重号拒绝，缺项目不追加，失效引用重选 | template script | F24 F25 |
| MP-086 | 2 | 影视题材 | src/DirectionPicker.tsx src/pages/Project.tsx | shared/genres.ts shared/agentDirection.ts prototype/install/business.mjs | 按项目读回 28 种题材，伪纪录片兼容旧编号 | 无匹配不强加，冲突重读，跨项目隔离 | direction shots | F26 F27 |
| MP-087 | 2 | 导演风格 | src/DirectionPicker.tsx src/pages/Canvas.tsx | shared/direction.ts#resolveDirection shared/agentDirection.ts prototype/install/business.mjs | 13 种风格与题材独立，写作和镜头阶段分开 | 手选优先，自动不覆盖设定，关键词未经确认不应用到对话 | direction template | F26 F27 |
| MP-035 | 2 | 写作辅助、润色与采纳 | src/ai.tsx src/AiRows.tsx src/WritingRail.tsx | server/ai.ts#runAi server/ai.ts#appendCandidates prototype/install/business.mjs | 输入区常显，默认全部 16 项，发送获准选区、引用和设定，按勾选项确认写入 | 取消、迟到或冲突不覆盖原稿 | story script writing | T7 F3 F19 F25 |
| MP-079 | 2 | 六段式镜头提示词润色 | src/NodeComposer.tsx src/pages/Project.tsx | server/ai.ts#shot_prompt shared/skillIndex.ts | 从文本卡、生成卡、写作或分镜调起，得到分段候选 | 采纳前不改原文，不派发媒体生成 | composer shot-advanced | F3 T7 F26 |
| MP-036 | 2 | 镜头基础参数与高级选项 | src/Studio.tsx src/pages/Project.tsx | server/studio.ts prototype/install/business.mjs | 先场景、台词，展开填写其他字段与声音引用 | 收起、切镜和重开不清空旧字段 | shot-basic shot-advanced | F15 T2 F24 F26 |
| MP-037 | 2 | 分镜智能关联 | src/Studio.tsx | server/associations.ts#analyze server/associations.ts#verifyAnalysis | 在项目内分析，列出参考、版本、用途、依据 | 无结果、分析失败、来源变化均可辨认 | smart-links | F12 |
| MP-038 | 2 | 指定关联 | src/Studio.tsx | server/associations.ts#currentReferences server/studio.ts#render | 手选分镜并分配用途，跟随或固定版本 | 切换模式和确认页临时移除不改原关联 | interactions/context confirm | F12 T9 |
| MP-078 | 2 | 独立创作 | src/Studio.tsx | server/associations.ts | 只保留本镜与主动附件，不自动带入背景 | 切回指定关联时原选择还在 | interactions/context | F12 |
| MP-039 | 2 | 素材列表与筛选 | src/pages/Library.tsx | server/index.ts | 按媒体形式、用途和检索词组合查询 | 空库不混入样本，项目范围可复核 | library-empty library | F9 F14 F25 |
| MP-040 | 2 | 素材详情与附件管理 | src/pages/Library.tsx src/Media.tsx | server/files.ts prototype/space/bridge.ts prototype/install/uploads.mjs | 空间下载遇瞬时故障限次补读，上传按块用宿主 SDK 编码，逐个显示上传进度与加载状态，添加、查看或移除附件，保留顺序与标签 | 失败可重试，共享文件仍可读 | library-detail library-scene library-prop library-reference | F9 L2 |
| MP-041 | 2 | 画布和分镜预览入库 | src/SaveReference.tsx src/Takes.tsx | server/files.ts#saveReference prototype/install/business.mjs | 将选定版本原件存为参考，复用文件 | 并发点按不重复，不可读时不报成功 | library-saved video-preview | F13 |
| MP-042 | 2 | 回收站与恢复 | src/pages/DataPanel.tsx | server/recovery.ts#recycle server/recovery.ts#recover prototype/install/business.mjs | 保留删除状态及关联，按对象恢复 | 恢复不串项目，检查孤儿引用 | 无 | S3 |
| MP-043 | 2 | 整库备份与导入 | src/pages/DataPanel.tsx | server/archive.ts server/io.ts | 在隔离库核对 JSON、ZIP、附件及合并 | 坏包或冲突不覆盖原数据 | 无 | S3 U2 |
| MP-044 | 2 | Markdown 导入与导出 | src/pages/DataPanel.tsx src/pages/Project.tsx | server/io.ts#importMarkdownIdeas server/io.ts#projectMarkdown prototype/space/bridge.ts prototype/install/uploads.mjs | 按 UTF-8 原文导入灵感，导出含最新修改的原稿 | 核对中文与空字段，原内容保留 | story | S3 |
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
| MP-054 | 3.2 | 按服务时长确认 | src/Takes.tsx src/MuseGen.tsx | server/production.ts server/studio.ts | 自动或指定时长均按单次请求确认 | 超出服务上限提示，不拆段 | long-video | F7 LV20 |
| MP-055 | 3.2 | 按镜头确认 | src/Takes.tsx src/MuseGen.tsx | server/production.ts server/studio.ts | 每次只确认当前镜头，导演按需规划 | 禁止旧模式批量派发 | long-director long-video | F7 LV2 |
| MP-056 | 3.2 | 自动时长建议 | src/Takes.tsx src/MuseGen.tsx | server/production.ts server/studio.ts | 确认前显示建议时长 | 不隐式增加生成次数 | long-auto | F7 LV20 |
| MP-057 | 3.3 | 视频续写 | src/Takes.tsx src/MuseGen.tsx | server/production.ts server/continuation.ts server/studio.ts | 选择前片与新增秒数，单次确认 | 服务未绑定时不提交 | long-video | LV3 LV4 T16 |
| MP-080 | 3.3 | 续写能力与前片核验 | src/Takes.tsx | server/continuation.ts prototype/install/hatch/video2.mjs | 核对授权、来源、尺寸、帧率和时长，旧质检记录仅供追溯 | 缺能力不提交，模拟不替代生产验收 | 无 | I1 LV1 LV3 |
| MP-058 | 3.3 | 从前片续写 | src/Takes.tsx src/MuseGen.tsx | server/production.ts server/continuation.ts server/studio.ts | 绑定前片版本与画幅，前片和新片各拼入一次 | 不覆盖原片 | long-video | T16 LV12 LV13 LV16 |
| MP-059 | 3.3 | 接缝预览与版本回退 | src/Takes.tsx src/MuseGen.tsx | server/production.ts server/continuation.ts server/studio.ts | 预览组合版，手动采用或退回原片 | 不自动补拍 | 无 | T16 LV14 LV15 LV17 LV18 LV19 |
| MP-060 | 3.3 | 智能导演逐镜规划 | src/MuseGen.tsx | server/chat.ts docs/agent/longVideo.md | 逐镜列出动作、机位、时长、参考和切点，只确认选中一镜 | 规则缺失时停下，不批量派发 | muse-gen | T18 LV5 LV7 LV8 LV9 |
| MP-061 | 3.3 | 导演动作与接点复核 | src/Takes.tsx | server/studio.ts prototype/tests/long-video.mjs | 重拍中间镜头后人工复核动作和接点，保留前后镜版本 | 不承诺自动校正或无缝衔接 | 无 | T16 LV10 LV11 |
| MP-062 | 3.3 | 续写组合版回看 | src/Takes.tsx | server/production.ts server/continuation.ts | 核对实测总帧数、前片与原任务归属 | 不符不采用，重开复读原文件 | 无 | LV6 T16 |

## 侧栏、剪辑与交付

| 编号 | 步骤 | 功能与入口 | 前端或规范 | 服务或规则 | 数据归属与应见结果 | 异常与回读 | 图 | 验收 |
|---|---|---|---|---|---|---|---|---|
| MP-063 | 3.4 | 侧栏对话、队列与引用 | src/Muse.tsx | server/chat.ts#send server/chat.ts#check | 星光助手替代三个预设，侧栏原地淡入，菜单始终位于＋上方 6px，可多选上传任意文件或引用已有素材，按对话保留草稿和消息快照，首发建会话时同步迁移草稿和队列，排队可撤回 | 附件可移除、下载，不自动入素材库，重开不重发，普通问答不触发生成 | muse home-agent | T17 F21 |
| MP-085 | 3.4 | 全局工作台 Agent 与按需索引 | src/WorkspaceAgent.tsx src/Muse.tsx | docs/agent-skill-index.json server/agentKnowledge.ts#routeAgent server/workspaceAgent.ts#queryFor server/agentPlans.ts#decide shared/workspaceAgent.ts | 每次发送冻结页面，按需补查，目标定位，六种计划可确认、读回和整组撤销 | 越界、过期、缺模块或未确认不能写；触发 GA1–GA8，宿主另验 | workspace-agent | T17 F27 |
| MP-088 | 3.4 | Agent 会话列表、记忆与原文检索 | src/Muse.tsx | server/chatMemory.ts server/chat.ts server/workspaceAgent.ts | 会话内按项目隔离，摘要版本与覆盖点随消息保存，关键词按需查原文 | T17 内另跑 Agent T01–T05，摘要失败保留旧版，跨会话不串写 | agent-history | T17 |
| MP-064 | 3.4 | 侧栏采用到画布 | src/Muse.tsx | server/chat.ts#apply server/chat.ts#unapply | 采用一次添加对应节点和有向边 | 重复采用不复制，一步撤销 | muse | T17 T14 |
| MP-065 | 3.4 | 侧栏生成与成片采用 | src/MuseGen.tsx | server/chat.ts#confirm server/chat.ts#cancel server/chat.ts#applyTake | 确认模式、时长和参考后委托，结果回到原对话 | 取消不派发，重复确认查原任务 | muse-gen | T18 LV2 LV20 |
| MP-066 | 3.4 | 新建剪辑节点并连接素材 | src/Editing.tsx src/pages/Canvas.tsx | server/inputs.ts server/editing.ts#startEdit | 接图片、视频和文字，排序，正文可代替卡下要求 | 断开可撤销，原片不可读时不执行 | editing | F10 T14 |
| MP-067 | 3.4 | 侧栏提出剪辑草稿 | src/Muse.tsx src/Editing.tsx | server/chat.ts server/editing.ts | 图文、视频与模板落到同一张剪辑卡 | 确认前只建草稿，不派发生成 | editing muse | F10 |
| MP-068 | 3.4 | 智能剪辑、审看与返剪 | src/Editing.tsx | skills/musepot-editor/SKILL.md server/editing.ts#checkEdit server/editing.ts#checkTimeline | 根据获准画面执行，输出同卡新版本，记录来源和剪辑过程 | 关页可追溯，失败保留旧版，不调用生成 | editing | F10 F11 |
| MP-091 | 3.4 | 静态粗剪模板 | src/Editing.tsx src/Muse.tsx | shared/editing.ts server/editing.ts#checkTimeline skills/musepot-editor/SKILL.md | 纯图片按序静帧硬切，可按文字安排节奏，核对净帧后原卡回写 | 混合视频时提示切换普通剪辑，不自动生成 | still-cut | F10 F11 T17 |
| MP-092 | 3.4 | 剪辑与预演 | src/TemplateLibrary.tsx src/Muse.tsx src/Editing.tsx | shared/editing.ts server/editing.ts#directive skills/musepot-editor/SKILL.md | Agent 模板库与剪辑卡共用六种策略，按交付目标选主策略，区分纪实和剧情，确认仅附一份策略，实播不足只交样片 | 未知策略或摘要不符停止，普通剪辑不附策略，不生成 | edit-templates still-cut | F10 F11 F24 T17 |
| MP-094 | 3.3 | 画布智能体委托 | src/Takes.tsx | prototype/install/hatch/generation.mjs | 逐笔确认，自动取回并核对同号候选 | 未确认的任务只查不重发，不能将任务已结束当作文件已导回 | 无 | F6 T10-image T10-video |
| MP-093 | 3.3 | 手动交接与导回 | src/Studio.tsx src/ManualTake.tsx src/download.ts prototype/space/space.css | server/studio.ts prototype/install/business.mjs | 按镜复制提示词、逐件保存参考或前片，下载确认可见，预览后导入独立候选，采用另行确认 | 复制受限保留选区，按已确认片数显示进度，分片超时可续传，提交无回执先复核，超限提示压缩或换文件，缺件或来源变化停止，不自动发送、拼接或覆盖 | 无 | F6 F14 |
| MP-069 | 4 | 画布性能与压力复测 | src/pages/Canvas.tsx | PERFORMANCE.md | 记录真机 50 和 100 节点下帧率、读取与写入 | 超标记录降级及数据完整性，不以桌面代测 | canvas | P7 P8 |
| MP-070 | 4 | 私有入口与上手指引 | UPGRADE.md | ACCEPTANCE.md prototype/install/services.mjs | 重开生效入口，分别交付服务接线、零派发证据、生产验证范围和限制 | 生产未测仍需附调用前检查证据，不用构建器预览代替实际入口 | home | I3 S5 |
| MP-071 | 4 | 手动检查更新与可选提醒 | prototype/space/Updates.tsx | prototype/install/hatch/adapter.ts tools/check-update.mjs | 私人空间保存开关，跨页面去重，默认关闭 | 无法核实不报最新，不阻塞首装或擅自更新 | 无 | I4 U1 |
| MP-072 | 4 | 可选一次回访 | UPGRADE.md | ACCEPTANCE.md | 获准后核对一次回执和取消方式 | 未同意不调度，不重复追问 | 无 | I5 |
| MP-097 | 1.2 | 私人空间文件存储与用量 | src/pages/DataPanel.tsx | prototype/install/hatch/core.mjs prototype/install/uploads.mjs prototype/install/business.mjs | 视频入宿主文件库，图片入分片表，记录只留索引，回收站可看用量、永久删除、清理残留 | 仍被引用的文件不删，未结束的委托先等待，中断后可再次清理 | 无 | S3 F6 U1 |
| MP-098 | 3.4 | 画布与对话挂载素材库媒体 | src/pages/CanvasCards.tsx src/pages/Canvas.tsx src/Muse.tsx src/WorkspaceAgent.tsx | prototype/install/business.mjs prototype/install/hatch/adapter.ts server/chat.ts server/agentPlans.ts | 空媒体卡与画布添加菜单支持直接选取素材库图片/视频并复用原文件；问 Muse 读取素材文件清单后生成待确认挂载方案，已有文件时只新建节点 | 不覆盖已有文件，不触发生成，文件缺失或类型不符拒绝，共享文件受永久删除引用保护 | 无 | F9 T17 S3 |
| MP-096 | 4 | 私人工作台增量补丁 | UPGRADE.md | tools/upgrade-history.mjs tools/release.mjs tools/upgrade.mjs prototype/install/hatch/adapter.ts | 自动核验历史正式版并逐版回归，保留首装身份，预备补丁与回退 | 旧包、构建、回归或存储格式不符时停止，禁止改用首装 | 无 | U1 U2 |
| MP-073 | 4 | 原地升级与恢复 | UPGRADE.md | server/archive.ts server/recovery.ts | 隔离恢复后核对旧数据、附件、未结任务与引用 | 失败回退，界面回退不能代替数据恢复 | 无 | U2 S3 |

MP-001、MP-002（I1、I2）编译版先分别核对两次 STAGE 与两次挂载清点，再按当前目标生成签收草稿。隔离样本只能追加第 0 步观察，不推进安装阶段。正式动作的参数、隔离、外发和调用证明各自核实。

MP-001（I1）隔离验收层须在构建前用实际客户端声明核对会话参数。分片与提交绑定同一 session，B07 单独导出，禁止沿用旧客户端声明。

MP-001（I1）隔离实验仅在激活期间保存页面证据。封存后不再显示旧提示或允许用封存序号重存旧页面证据。

MP-001、MP-070（I1、S1）协议专项只注册同版业务与七项隔离职责，使用实际空间标识绑定会话。固定样本与平台证明分开核验。MP-026、MP-048、MP-049、MP-057、MP-068 的六项媒体适配仅在服务端明确注入、授权和一次性领取成功后可用。模拟接收回执不计生产或宿主原生绑定。

MP-005、084、095（I1、L2、S2）安装读取超时取消底层请求。私人工作台恢复时核对本页提交、保留未同步草稿、恢复失败的媒体读取。MP-094（F6、T10）仅恢复同一任务的回执与原件，禁止自动重发委托。大文件迁移联验使用当前版本与实际表结构。

MP-084（I1）首次同步前隐藏空报告。同步失败时停止显示读取中，保留重连按钮。有成功快照时标明上次同步，保留可展开的十行报告。重新同步后恢复当前步骤。对应 prototype/install/view.mjs 和 prototype/tests/installation.mjs。
