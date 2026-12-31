# MusePot 原件安装与生效核验

MP-071。首装和升级均核对 SDK 的 refreshData 导出。按平台规则声明只读公开版本信息，目标仅为 https://api.github.com/repos/Chora666/musepot/releases/latest ，禁止凭据、连接器及其他来源。若平台需额外授权，先告知用户；不允许时保留手动查看发行页的入口，不能为查版阻塞首装或擅自扩大权限。版本检查默认关闭，安装不访问外部源。所有者手动查询或开启提醒后 SDK 可自行维护 hatch_refresh_status，独立于三张产品表，勿在迁移中另建或删表。

已有私人安装请转[同空间升级](../UPGRADE.md)，禁止复用首装命令。服务端 upgrades 配置只能由已核对的独立升级工具从原配置生成。核对原数据与附件，不重跑建表、不转工作台模式。

从仓库链接首次安装私人工作台，先按 [INSTALL.md](../INSTALL.md) 定位正式发行包，再读下方 [Hatch 安装](#hatch-安装)。后文的正式同步、交付与隔离测试只适用于单独授权的相应任务。

私人工作台 MP4 渐进预览使用已打进客户端的 MP4Box.js 2.6.0。无需宿主安装依赖、改动作或迁移数据。测量现有结果的播放和完整校验时间，宿主受限时保留完整读取路径。

私人工作台的焦点请求仅在内嵌页失联、恢复中或已知修订且间隔至少 45 秒再次查看时尝试。用已有结果验证，先保留同一页面并查看读取记录，分开记录焦点变化与真正的连接恢复。旧安装只更换已核对的客户端文件，保留原安装标识。

安装页提示正在重连时保留该页，等待同一构建的真实状态返回。记录失败次数和状态码。入口重新出现后核对原账本，只有明确点击查看才重新计算私人回执。长断线测试单列宿主恢复、画布自动补读、人工重开与离线模拟。

私人空间原地修订须保留原 target.ts、安装标识、三表和已有数据。另记修订包指纹和实际挂载差异，核对已安装状态、业务序号及任务尝试数。只读重开旧画布，在不同宽度下观察视口、连线与预览。打开「安装详情」时等待私人回执补读结束再手动重连，不重复安装或生成。

分片读取与所有者连接分开验收。连接恢复后若仍有缺图，在画布点「重新读取媒体」，在版本预览可点「重新加载」。核对图片能解码、视频可播放、同页第二次打开结果一致，记录原任务尝试数。只出现海报或标注的「参考图」时保留原片未验状态。

私人版的 SDK 客户端按请求附加取消信号。安装前确认 @hatch/space-sdk/client 的 createActionClient 支持自定义 fetch，保持模板默认端点和鉴权。传入的 fetch 须保留宿主函数自带的属性（包括部分宿主要求的 preconnect），只在实际请求时附加 signal。遇到「连接已中断」先保留原页，等待只读检查或点「检查连接」。只有确认无未保存草稿、未决提交和上传后才考虑重开。不得重装或重新生成。

私人工作台首次打开先读取项目列表。恢复画布时依次读取详情和所属项目、节点与连线、候选版本。遇到临时错误可在原页选择「重新读取」。在「关于 → 读取记录」核对本页最近 32 条读取的阶段、耗时和结果。关闭再打开面板可查看新记录，刷新页面会清空记录。见[桌面](installation/restore-1280.png)和[手机](installation/restore-375.png)示例。

首次自用从[私人安装简版](private-install.md)开始。构建与签收按本页的 [Hatch 安装](#hatch-安装)执行。普通自用按[自动首装](#自动首装)完成。以下安装页逐步核对供手动模式使用，保留三份原始回执或试用时选择「逐步验收或试用」。第 4 步起的可信安装者同步只适用于平台交付路径。

## 安装页核对

1. **确定本次目标。** 先核实私有隔离、真实目标、空库与迁移计划。新版 Hatch 允许所有者在新空间独立做安装自检。只要已获本次构建授权且这些条件满足，就可以验证这条路径。另列可信安装者、独立权限、服务端任务入口、私有报告和平台证明的可用性。缺少这些条件时，完整报告同步和交付保持阻塞，不影响单独获准的自检和起始记录。不得借自检签发安装者身份。
2. **只读首屏。** 构建器核对三张产品表均为空。已认证的目标所有者读取安装与自检状态，installation 返回 503、phase=awaitingSync、entryReady=false、ownerCheckAvailable=true、版本、完整标签及 services。新版产品显示「安装私人工作台」，旧版显示「安装自检」，隐藏空报告和百分比。无该能力的旧端保留「等待首次同步」与横线。无身份、错目标、旧版、标签异常或通信失败显示中断，不展示新标签。刷新和轮询始终只读。已有进度后失联保留上一次摘要，禁止回退到空账本或放行。

   **逐步验收。** 仅在本次授权的产品页展开「逐步验收或试用」。本人或本轮明确指定的受托助手在已登录的所有者页面核对构建标签，勾选保存一条记录，点一次「开始安装自检」。服务端重新核对所有者、目标与构建。musepot 只接受 op=ownerCheck、version、build、confirm=save-owner-check，不收报告、服务参数或权限。仅正式表为空且自检表尚无记录时原子写入一次。201 表示提交，重复或冲突为 409。错误、断线或响应丢失只复读，不补发。隔离验收层和预览均禁用该动作。

   **另一次读取。** installation 从持久记录核对作用域并返回 200、phase=ownerChecked、checkedAt（秒）、当前服务分级和 entryReady=false。关闭页面后重开同一空间，比对完整 build 和 checkedAt，复制回执到原私聊。自动复制失败时自动尝试选区复制，仍不可用时保留选中全文，按 ⌘C、Ctrl+C 或长按复制。候选来自当前读取时的 SDK，变化时单列，不能冒充已派发。记录不含私有目标、用户标识或令牌。回执仅是应用侧观察，不填十步账本、验收通过率或平台回执。正式账本出现后优先展示正式状态。

   本地模拟截图 · [自检桌面](installation/check-1280.png) · [自检窄屏](installation/check-375.png) · [复读桌面](installation/receipt-1280.png) · [复读窄屏](installation/receipt-375.png)。旧端等待示例 · [桌面](installation/first-sync-1440.png) · [窄屏](installation/first-sync-320.png)。

3. **单独授权的首装记录。** 自检通过且重开一致后，只有明确授权正式账本两笔写入才继续。本人或受托助手点「授权写入首笔安装记录」，保存第 1 份回执，再点「已保存第 1 份回执，确认读回」。保存第 2 份，关闭并重新打开同一空间，保存第 3 份。每步一次，任一步不明只复读。仅在已认证的 local 所有者会话操作，SDK delegate 和 onBehalfOf 仍拒绝。单纯提供 ZIP 或授权构建均不授权写入。

   服务端 ownerInstall 只收 op、version、build、checkedAt、previous 和 confirm。首次为 null 与 initialize-ledger，第二次为首笔摘要与 confirm-readback。数据库时钟和已绑定的自检决定两条第 0 轮事实，目标、版本和构建参与摘要。首笔只能插入空表，追加要求原账本完全一致、锁定、无交付、无业务写入。每次 201 后另发只读 installation，409 或响应不明不重试。账本序号分别为 1 和 2，业务序号仍为 0。十步都没有阶段结论，进度 0%，entryReady=false。自检表和正式表预期各一行，最终行数须另取独立依据。

   本地示例 · [首笔桌面](installation/ledger-1280.png) · [首笔窄屏](installation/ledger-375.png) · [重开桌面](installation/reopened-1280.png) · [重开窄屏](installation/reopened-375.png)。

4. **可信安装者同步完整报告。** 宿主在安装锁内校验当前生效目标与安装者独立权限，并从受信来源取得调用方、私有报告和已确认的上一张回执。调用 `const host = await installer(ctx)`，为空即停。执行 `await host.syncReport(caller, report, previous, phase)`。空账本 previous 为 null。已有两笔时，先从 host.load() 独立读出 scope 对应的实际前缀，与验收工具复算结果比对，保留原 progress 顺序、字段和时间后追加，previous 使用已核实的 seq 和 hash。报告的 target、version、build 必须匹配。使用下文的真实状态与完整前缀，不要从页面接收报告。成功会重新读库存记录并复算摘要，返回 data 中的回执和 snapshot 中的进度。首次授权不含交付。结果未知先读回，不自动换序号或覆盖。
5. **对照实际页面。** 在第一笔和真实追加后分别用所有者页面读回，核对十行、记录数和标签。刷新同一页面再核对。运行期间标签变化须停止并复核。标签来自当前响应，只是一项应用证据，仍要对照本次私有状态、构建回执、实际文件清点和运行页面。平台独立证明单列缺口。服务清单只表明可构造哪些适配器，不据此填通过。

## 安装页证据核对

在完整发行包根目录运行 `node tools/muse-check.mjs --bootstrap EVIDENCE`。以原始签收目录为基础，保留 profile.json、四份实测清点和未加注的 frontend-receipt.json。按首次、追加、关闭重开顺序另存 first.json、second.json、reopen.json，均为应用实际复制的完整 JSON。owner-page.json 恰好含以下字段。

| 字段 | 记录方式 |
|---|---|
| environment、target、private | 真实网页填 host，模拟填 offline-only。私有目标与 profile 对应，private 须为 true |
| operator、authorizationEvidence | 本人填 owner，明确受托填 authorized-assistant。保留本轮授权位置及写入范围 |
| initialBuild、reopenedBuild | 分别抄录首开和重开时实际所见的标签 |
| evidence、reopenEvidence | 不同的首屏及重开观察证据位置，至少五个字符 |

工具对照签收、目标和构建，重算两笔摘要、前缀和十行进度。三个 readId 必须不同，后二者的记录和服务清单一致。每次调用不同不证明关页，须核对页面观察。退出 0 仅表示安装页材料一致，退出 1 先查原始材料。把成功输出的 JSON 原样放在工作副本报告 bootstrap，progress 使用其两条事实作为前缀，frontend.ownerPage 使用上述观察对象。真实构建及私有状态另经人工核对后才能填 effective。六项工作台生效证据不足仍填 frontend.verified=false。在补录后续页面证据前，原样私存签收文件为 original-signoff.json。仅在 frontend-receipt.json 工作副本补录 evidence。v1.0.36 计算 evidenceDigest 时逐层按对象键排序，保留数组顺序和全部字段值。仅键序变化不影响复核。原件仍逐字保留，旧候选报告请用同版工具复算，不跨版本补写。

有可核对的独立平台调用日志时，在本机私有目录另存 read-logs.json。按三次复制对应的读取顺序列出三个对象，字段为 target、build、action、op、status、invocationId、source。每项应为同目标同构建的 musepot、installation、200，source 指向不同的原始日志条目。工具对照调用号摘要，匹配后仍需人工核实来源。不得上传原始调用号、用页面反填或把应用读回当平台证明。没有日志就不创建该文件，readLogs 和平台证明保留 null。第 4 轮缺读回日志或独立后台核验不能交付。补齐后重新运行。后台的 platform.json、guard.json、formal.json 和独立日志仍按 verification/reports/README.md 校验，构建器 actions.json 分开。不得从这条路径取得完整安装者、交付或业务权限。

## 私人安装

v1.0.36 在同一新空间提供两条互斥路径。想长期保存个人项目时选私人安装。需要平台验收和交付时保持原锁定状态，按下一节继续。两者都要求先核实私有空间、独立存储、实际所有者、目标与构建标签。私人安装不要求平台安装任务，也不把本地授权当成独立证明。

**首次私人安装**。自动模式由已授权的新空间所有者首次打开触发。手动模式由所有者核对标签、明确接受不可转平台交付后点「安装并进入私人工作台」。页面依次提交 ownerCheck、两笔 ownerInstall，每步以新调用复读，核对构建、时间、序号、摘要和读回标识。ownerTrial 状态须为 unused，随后仅提交一次 ownerPrivate 的 install-private，复读 private、同一账本摘要、零业务序号和项目画布空库后进入。此路径不产生逐步验收所需的三份人工回执。中途离开、超时或返回不符即停止推进，重开原空间只核对已保存的状态。已安装可直接进入。未完成的记录按实报告，禁止重放未知写入。

**逐步安装与专项验收**。需要原始回执或已有试用时按下列步骤核对。

1. 先完成自检、两笔确认和重开，保留三份原始回执，按下文用 `--bootstrap` 比对。仅授权自检或试用时停在对应步骤。试用可跳过。若已启动，包括已到期的试用，先单独获准永久封存并重开，样本留在原试用快照。
2. 确认本人选择长期私人模式后，在所有者页面点「安装私人工作台」。阅读并勾选用途说明，点一次「确认私人安装」。此选择将该空间固定为私人模式，不提供切换为平台交付的按钮。服务端在同一条件更新里检查所有者作用域、两笔账本、空业务库及试用状态，成功只将 locked 改为 private。响应不明时只刷新复读，不重复提交。
3. 页面显示「私人工作台已安装」后点「查看私人安装回执」，复制到 private-installed.json。新库项目、画布、业务序号均为 0。点「进入私人工作台」。项目存入空间，重开后可再次进入，无 60 分钟限制。重开直接进入工作台，平台验收明细单独折叠在「安装详情」，安装不调用生成。私人工作台仅在所有者预览后逐次确认，按当前空间能力提交。文生图不能替代带图参考或视频接口。原构建和数据库须保留，不能通过重建同名空间或改标签恢复。
4. 新装专项验收只用虚构样本。点一次「快速创作」，等画布保存后点「关于 → 安装详情」（手机先返回工作台首页），查看回执并保存 private-saved.json。关闭后重开相同空间，从工作台点「关于 → 安装详情」再次查看回执并保存 private-reopened.json。核对项目和画布各 1，业务 seq 和正文摘要相同，读取标识不同。进入首页确认同一项目可见。现有项目勿重做空库测试。
5. 将三份文件放在原安装页证据目录，运行 `node tools/muse-check.mjs --private EVIDENCE`。退出 0 仅说明应用回执一致。另记实际开关页面、操作者与确认依据。缺证、错序、错摘要或多余字段均停止排查。正式报告、B01–B16、服务验收、平台原件与独立调用日志另行核对，禁止用私人结果填充。私人工作台不接收正式迁移或交付。

本地虚构示例 · [桌面确认](installation/private-confirm-1280.png) · [窄屏确认](installation/private-confirm-375.png) · [桌面保存](installation/private-saved-1280.png) · [窄屏保存](installation/private-saved-375.png) · [桌面重开](installation/private-reopened-1280.png) · [窄屏重开](installation/private-reopened-375.png)

## 宿主激活接口

平台交付路径仅面向尚未选择私人模式的全新安装。先查宿主能否在受保护的服务端任务里导入 `server/src/adapter.ts` 的 `runInstallation(ctx, step, lock)`。私人版公开 musepot、仅按本任务限时读取所选原图的 readreference、分片接收 returnpart 和仅暂存委托结果的 returnmedia，不能从浏览器、安装提示词或普通 viewer 构造安装者授权。SDK 是否具备以下能力须查真实声明和运行证据。缺任何一项就停在相应步骤，回传缺项与可核对来源。

1. ctx 提供经验证的所有者、目标、版本和当前构建对应关系。lock(scope, run) 必须锁定 user、target、job、version、build 对应安装任务，并将受保护的读接口交给 run。在锁内调用 caller(step) 取得独立验证的权限。readback() 从另一可信读取路径返回同作用域及 verified、seq、hash、entryReady。不能回显本次入参，不能仅凭调用编号变化认定独立。保留平台原始日志供复核。
2. 单独获准后执行 installationSync。先核对完整的两笔初始记录和写前读回。没开始试用可继续，开始过必须永久封存。report(previous) 读取受保护的同版报告，保留原进度前缀并追加真实事件。服务端按原账本条件写入并核对写后读回，入口仍关闭。同步路径不会继续交付。
3. 单独获准交付且正式验收完成后才可执行 deliver。review(at) 和 approval(at) 分别读取同序号、同摘要的独立验收与用户交付批准，受限范围须一致。批准不来自页面。交付只对当前锁定账本和空业务库做条件更新。带迁移的安装仍走专门授权的迁移校验。独立复读确认后关闭并重开空间，核实实际入口。曾进入试用的页面只显示重开提示，项目和画布不转入正式库。
4. 缺宿主锁返回 host-lock-missing。写前不符返回 readback-mismatch。写后独立复读不明返回 readback-unconfirmed，此时写入可能已生效，只能复读，不能自动重发。失去响应、授权或平台证明不完整时同样停止。原始授权、安装验收和实际页面生效证据分别存放。
5. 开发机用临时 SQLite 两条连接模拟读写与授权。[桌面重开提示](installation/activation-reopen-1280.png)和[窄屏重开提示](installation/activation-reopen-375.png)均为虚构通过样本。实际运行须按三类验收结果逐项核实，不把样本计入真实进度。

## 私有试用

仅限尚未选择私人模式的全新私有测试空间。首装三份回执经 --bootstrap 核对后，向用户说明仅用虚构数据、开启后限时 60 分钟、永久封存不可再开，另行取得试用授权。仅本人或本轮明确指定的受托助手在已登录的所有者页操作。构建确认、自检或账本确认都不包含试用许可。正式入口、安装进度和服务权限保持原状。

1. 关闭并重开同一空间，核对标签、时间和「复制重开回执」。点「查看私有试用」只读状态。未开启时勾选确认，点一次「开启 60 分钟私有试用」。期限从数据库写入时开始计，不随重开延长。
2. 点「进入试用工作台」，确认页顶有试用期限及返回按钮。只点一次「快速创作」，等空白画布出现。不要编辑、导入、生成或上传。点「返回安装页」后再点「查看私有试用」，应为 1 项目、1 画布。用「复制试用回执」保存 trial-saved.json。
3. 关闭空间，重新打开并核对同一标签。查看试用，保存 trial-reopened.json。确认仍在有效期内，项目数、画布数、seq、digest、until 与保存时一致，readId 不同。可重新进入查看项目，勿再次快速创作。分别在画布、首页点「返回安装页」，应在同一文档内重新读回账本。若无切换，记录页面和等待时间，再刷新只读核对，不重复创建项目。
4. 回到安装页查看试用。确认两份回执已保存后点一次「永久封存试用」，等封存状态读回，保存 trial-sealed.json。入口应消失。封存或到期禁止业务读写，保留试用数据及核对状态。到期后仍可封存。异常、无响应或时间不足时停止，只复读，勿重试写入或自动补记成功。
5. 在保留 --bootstrap 全部原件的同一证据目录放入三份试用回执。运行 `node tools/muse-check.mjs --trial EVIDENCE`，0 代表材料一致，1 保留首错。另记实际开关页面、操作者与授权依据。不同的读取号不能单独证明关页。封存不会删除样本或转入正式表。结果单独保存，不计入正式业务、B01–B16、六项前端验收、平台独立证明或交付。

本地模拟示例 · [试用桌面](installation/trial-1280.png) · [试用窄屏](installation/trial-375.png) · [保存桌面](installation/trial-saved-1280.png) · [保存窄屏](installation/trial-saved-375.png)。

## 执行风险确认

从取件前到安装结束，安装者和构建器都遵守本节。平台可能提示「执行风险检查未通过」（execution-risk check）。处理外部文件可能运行代码。摘要一致只能核对文件，离线测试通过也不能排除风险。安装请求不含对后续风险提示的预先同意。

1. **先暂停。** 立即停下受限操作，通知同一任务的执行方。只查看平台允许读取的现有信息。不要为查因重跑命令、换来源、换构建器或新建空间。若平台明确禁止继续，报告阻塞，不要求用户代为解除禁令。
2. **一次说清。** 在原私聊给出脱敏提示、触发步骤、拟执行操作和可能影响。区分最后读取的文件与平台明确指出的风险项。没有具体命中或规则就写「未知」。保留已核实的版本和摘要、空间是否已建、文件是否已导入、构建是否已调用及剩余次数。没有回执就写未知。仅在平台允许用户决定时询问本人。

   普通私人安装按[首装对话](../INSTALL.md#首装对话)把说明放在问题正文。选项仅表明决定。平台指定措辞或披露内容时按平台要求执行。以下仅示意首次取件前的执行风险，实际步骤、次数、风险和影响按本次情况说明。

   > 平台提醒，处理安装包可能运行不可信代码，具体原因未知。已暂停，还没创建空间、导入文件或构建。是否接受这次风险，继续安装 MusePot 正式版到一个私人空间？最多构建一次。

3. **按决定处理。** 未答复保持待确认，拒绝或取消就停止并保留进度。只有用户明确同意且平台允许，才核对同一包、目标、已完成步骤及剩余权限，从未完成处继续。已建空间原地续用。构建结果不明时只读查回执，不再提交。确认不增加构建次数，也不授权写测、生成、分享或交付。包、目标或权限变化，发现具体危险行为或平台再次要求确认时，重新暂停。
4. **分别记账。** 按 docs/zero-history.txt 将实际询问记入工作副本的 authorizationLog。答复更新原事件，新的询问另记，重复读取同一条通知不增加用户询问次数。尚无报告或不允许写入时先在原私聊暂记，注明观察盲区。不得因记录风险确认而启动构建或写宿主账本。

## 视频能力核对

在虚构项目中分别核对两张参考图、一次 30 秒请求、一次带前片的续写和旧项目回读。仅在批准的隔离环境进行，安装验证止于派发前。逐项记录当前服务时长、画幅、前片输入、组合能力和费用信息，缺项保持受限。保留 longVideo 路由名，语义改为用户确认的一次续写。详见[生产接口](generation-api.md)。安装期间禁止自动拆段、生成或补拍。

## 同版私人工作台迁移

仅在明确授权迁移时走此流程。首次安装保持空库。仅支持同版 Hatch 小型工作台，项目 ZIP、浏览器草稿、未上传的本地素材和外部任务不在此范围。先确认源端与目标端的所有者、各自构建、独立存储和备份。冻结源端写入，直到目标复核完成。缺少任一依据就暂停，保留原空间。

1. 两端分别从服务端取得 `installer(ctx)`。目标先同步自己的安装账本，保持 locked，确认 seq 为 0、body 为空数组且无交付和服务回执。对端范围用对方的 scope.user 标识。使用私密通道传递，禁止公开范围值。
2. 宿主独立核实两端授权。授权记录含本端 user、target、build、对端 peer、verified 和 approved，出端 permission 为 export，入端为 restore。源端已交付才可调用 `exportWorkspace(grant)`。传递原始 raw 字符串，禁止重新排版。将源端返回的 sha256 通过可信记录单独绑定到目标授权。不能从收到的文件直接授予权限。
3. 调用目标 `restoreWorkspace(grant, raw)`。仅首次条件更新可成功。读回未确认时先复核，禁止清库、重置序号或覆盖重试。重开后用新的所有者调用执行只读 `verifyWorkspace(grant, raw)`，独立核对 body 摘要、记录数、项目关系、修订、附件字节与 SHA-256，复核源端未变化。重放必须返回 409。
4. 保持入口关闭。迁移安装的独立验收记录 review 和单独用户授权 approval 都要绑定同一 `migrationSha256`（原始 raw 的 SHA-256）。可信宿主调用 `deliver(verifiedCaller, review, approval, {grant, raw})`，传入目标端 restore 授权和原清单。服务端再次验证目标记录和每件文件，并按相同账本、业务序号及正文条件更新。未迁移的空库沿用三参数。清单不符、分片丢失、读回异常或只有空库审批时保持锁定。禁止从客户端接收授权。
5. 目标独立完成前后台验收、平台证明和用户批准后才可交付。未通过时保留源端，不迁移批准或计费状态。实验包的 seed、receive 只用于固定虚构样本，禁止注册到工作台。

适用于 MP-001、002、007、040、053、083、084、089 和 I1、I2、F1、F14、F17、F24、T12、T17。只在已授权的私人目标中操作。目标是按同一提交安装完整前端和六个服务端模块。只收到文字时做版本与能力预检，缺原件就停在第 0 轮。禁止另写单页、硬编码同数量的模板或把本机模拟服务当成已接通。

### 大于单行容量的迁移

v1.0.36 新装的 schema.sql 已含 mp_transfer_parts，与服务端 transferPartsDDL 一致。不得额外再执行建表语句。跨空间迁移独立授权，两端均核对表结构后才可在迁移授权中设 `splitMedia:true`。禁止在已有库重放迁移。旧格式每个附件限 192 KiB，原始 body 上限为 2 MiB，拆出附件后索引和业务数据总和仍须满足 512 KiB。超限或宿主未核实存储能力就停下，禁止压缩画质、删减素材或忽略错误。

分片按空间范围与编码内容摘要保存，不覆盖。中断后若工作台仍为锁定空库，只能用相同授权和相同内容续传。索引提交前分片对工作台不可见，未引用的暂存分片可能占用空间，不能声称已回滚或自动清理。重开复核及再次导出必须用分片模式，还原完整正文后比对原始摘要。迁移和手动上传的容量分别核对。

双端核实分片表、授权均含 splitMedia 时，含大媒体的源端由 exportWorkspace 返回 musepot-workspace-2 清单。清单中的 body 仅含业务数据、内嵌小文件和外置分片引用，总计不超过 512 KiB。单个外置图片或视频最多 64 MiB。按以下流程操作，全程保留源端。

1. 通过可信通道核对 raw 清单摘要并将它绑定到目标授权。枚举 body 中 _parts 的 stored 值去重，逐个调用源端 exportPart(源授权, 清单序号, stored)。源序号变化或缺片即停止。
2. 核对返回的 base64 文本摘要等于 stored，逐片调用目标 stagePart(目标授权, raw, stored, data)。重复片可安全重送，不得直接写业务索引。缺授权、分片表或完整性证据就停止。
3. 全部暂存后执行 restoreWorkspace，再独立执行 verifyWorkspace。两次均按引用读取分片、校验原始字节与整件摘要。只有空库条件写入成功才出现业务记录，入口仍关闭。旧版接收端不支持新清单时保留原空间，禁止跳过附件。

## 手动导回的文件限制

v1.0.36 手动加一镜默认 4 秒。旧项目短镜头未指定目标时，交接可从 4 秒起填，不回写剪辑时长。保存后从版本页点下载，再在保存栏选择下载，核对扩展名、文件长度和 SHA-256。参见本地虚构演示 [桌面](installation/private-video-1280.png) 和 [窄屏](installation/private-video-375.png)。

安装状态在连接异常时至多补读一次。私人工作台的业务 GET 和取片在断连、内部超时或瞬时服务故障后给失败项一次独立计时的补读机会。分组失败时拆小后顺序补读，保留其余已校验分片。取消、权限拒绝和数据损坏不重试。工作台有较新修订时，本机草稿无丢失风险才自动采用。分镜列表读取失败时点「分镜读取失败，重试」，列表恢复后才加镜。提交无回执时先刷新核对已有记录。不得自动补发写入。

可导回 JPEG、PNG、WebP、MP4 或 WebM，先在本机预览。无分片表的旧库和隔离预览每件最多 192 KiB。新装私人模式或正式交付后，独立分片表可用时，图片和视频单件最高 64 MiB。超过 64 MiB 时选择文件即提示。未启用分片的空间返回文件超限时保留预览，提示保留原件、把副本压缩到 192 KiB 以内或另选文件。其他 413 不据此判断分片是否开启。不要为导回自动建表或改动旧库。

大文件上传逐片校验摘要，图片每片 128 KiB。宿主文件库支持保存、读取、列举和删除时，视频每片 1 MiB 存入文件库，否则沿用分片表。业务索引仍限 512 KiB，普通写入到 480 KiB 即停，余量留给删除。回收站显示已用量，可永久删除不再需要的内容。宿主未提供可靠的剩余容量，页面不作估计。私人模式同页离线时最多等五分钟，核对工作台修订和已收片后补缺片，每个文件最多两轮复核。刷新或关闭页面后需先核对结果，未完成时重选同一文件。私人工作台每组取片或每片上传可等待 60 秒。传片中断时先核对会话，自动恢复用尽后保留同一文件再次保存。提交 60 秒无回执或结果不明，先刷新检查文件和候选，禁止自动重发。在确认能迁移前不要把空间作为唯一备份。

## 交给接单旁聊

1. 按 MUSE.md 核实权限、版号、私密性、唯一构建者和进度回报。固定同一标签或完整 ZIP，记录实际渠道、版本、输入摘要、构建者收到的脱敏指令、缺件与限制。升级须先备份并验证能恢复。新测试者用独立空空间，不导入作者内容。
2. 在仓库根执行下列只读清点及暂存命令。Node.js 22.5+，不需要 npm 安装或网络。STAGE 是执行电脑上新建的空目录，不能是宿主源码目录。检查 manifest 的 digest 与同版 MUSE-REPORT.json 的 frontend.digest 一致。

   ```sh
   node tools/space-source.mjs stage STAGE
   node tools/space-source.mjs receipt > frontend-receipt.json
   ```

3. 将 STAGE 的 **实际 client 目录、manifest.server 列出的六个服务端原件和 manifest.json** 作为文件交给构建器，同时交付本协议、功能表、同版后台参考、docs/generation-api.md 的安装接线表及各轮规范和截图。构建器回读各项实际服务、计划接入路径及限制，区分实现权限和试用授权。不得只传链接、文字概述、单文件稿或截图。若有大小限制可分批传原件，每批按清单对账。不能转交就报告首个失败环节及限制，禁止切换为重绘。原包内的本机数据库、测试入口、样本、模型凭据不进入空间。
4. 安装者无需运行本机原型。构建器须在自己的工作区核对文件。工具不可用时可按相同规则逐文件独立计算，不可复制输入清单冒充实测。记录相对路径、原始字节数、SHA-256 小写十六进制。缺失、改写、增添或重命名时保留差异并停止该步，交回维护者适配。

## 自动首装

仅在用户明确要求新装私人工作台、已说明私人模式不可原地转为平台交付、目标与独立空库已核实时使用。仅构建、逐步验收、试用、平台交付、迁移或旧空间维护均走原手动配置，不启用这个选项。若用户只要求把现有空间加到侧栏，按真实 ID 在宿主允许时移动并读回，跳过下载、构建和所有安装动作。

1. 只创建一个私人空间。新装默认请求放入侧栏的空间区，按实际工具声明用 `place_in_sidebar: true` 或宿主默认加入方式，用户要求隐藏时遵从。构建后用 `ui.sidebar` 或等效只读列表匹配实际空间 ID 或 slug。仅看到旁聊或空间卡片不算成功。未证实则给出「资源库 → 空间 → MusePot」，不重复创建，不改导航栏。
2. 先完成下方 Hatch 原包核验、独立 STAGE、工程副本导入和迁移预审。只替换下方**手动填配置及核验命令**。从解压根运行以下命令，用真实路径和 slug 替换占位符。原件 `hatch/` 不得改动。配置工具只接受未填写的独立副本，在该副本的 `server/src/target.ts` 写入目标、原 tag 及 `privateOnOpen:true`。不接受浏览器参数决定首装模式。
3. 配置后先做项目严格核型。前测通过才允许一次构建。构建后测量并在 EVIDENCE 中保存 `profile.json`（target、build），再签收。所有步骤均须核对结果，异常停止。以下命令中的 `private` 仅用于新装自动配置，不能替代平台验收。

```sh
node tools/space-host.mjs configure-private SPACE_ROOT hatch SLUG
node tools/space-host.mjs verify SPACE_ROOT hatch SLUG private
# 工程严格核型通过后
node tools/space-host.mjs measure before private STAGE SPACE_ROOT SLUG EVIDENCE
# 由宿主构建一次
node tools/space-host.mjs measure after private STAGE SPACE_ROOT SLUG EVIDENCE
# 在证据目录写入实际 profile.json 后
node tools/space-host.mjs signoff EVIDENCE private
```

构建器只做无所有者身份的只读审计，不打开所有者页。无 viewer 不写入。首开必须是当前空间已认证的本地所有者，未委托、构建匹配、三表为空。页面按[私人安装](#私人安装)顺序逐次核对。中断时只复读，不重放已提交步骤。已有完整私人记录时核对第二笔和身份，直接进入工作台。私人工作台无常驻顶栏。在「关于 → 安装详情」中查看回执与平台验收。「关于」位于电脑侧栏底部或手机工作台页尾。构建、侧栏位置、自动安装成功与重开分别报告。

## Hatch 安装

适用 v1.0.36 新装、私有本地所有者页面与 SDK 0.21.1。其他宿主沿用下节原件直装。新库只执行一次 schema.sql，仅建 mp_installation、mp_owner_check、mp_transfer_parts 三张空表，不覆盖已有安装。旧库先走升级和备份流程。保留宿主生成的入口、api.ts、Drizzle schema.ts 和项目严格选项。首次核验和实际构建后各做一次下列比对。

1. 发行 ZIP 的 `hatch/` 由 `node tools/space-host.mjs build EMPTY_DIR` 使用仓库锁定依赖生成。Git 源码没有成品时在具备同版依赖的受信环境运行该命令。不能编译就取同版完整 ZIP。签收原件与执行产物分别清点。先执行 `node tools/space-host.mjs verify hatch`，核对 binding.json 中输入摘要、各文件字节数、SHA-256、完整 mp- 标签与空配置。成品核对不需要联网或 npm 安装。
2. 将 STAGE 交构建器作为原件核对目录，保留在实际构建工作区的独立目录，并执行 capture 和 capture-server。将 hatch/client/src 和 hatch/server/src 按路径导入实际工程，拷贝 schema.sql 到工程根，迁移内容须相同。自动首装按上节命令配置、测量与签收。仅手动模式在副本 server/src/target.ts 的两个空串填可信管理记录的真实 slug 与清单 tag，再运行 `node tools/space-host.mjs verify SPACE_ROOT hatch SLUG`。另存两次实际输出、迁移记录、真实构建依赖和授权范围。此标签不证明宿主当前构建身份。未经实测不得将输入清单复制成签收或生效回执。
3. 实际挂载为宿主入口 → App.tsx → workbench.mjs 中的 createApp → 原件 createMusePot → 私有 api.musepot → adapter.ts → core.mjs。客户端同步分块编码使用内联的 port.mjs，React 和 React DOM 由宿主提供。离线封装只隔离旧端迁移与草稿缓存，录音不在此适配范围。核查宿主页面的项目保存、画布来源、附件与续作。下节未编译的 App 与此编译产物二选一，不同时挂载。
4. 私人版 Actions 只注册 `musepot`、`readreference`、`returnpart` 和 `returnmedia`。adapter.ts 的主动作 `musepot` 只接受已认证的 local 所有者，要求无委托、账号归属相符、目标相符和非空调用标识。后三项限私人空间，分别凭本次任务的限时票据读取所选原图和一次性暂存委托结果。智能体调用时可以没有 viewer，若有则须通过上述所有者校验。私人安装由真实所有者按选定模式启动，不调用交付接口。只有申请平台交付的全新安装才由可信服务端按[宿主激活接口](#宿主激活接口)接入 runInstallation，分别使用 installationSync 和 deliver。宿主须有独立的服务端导入点。只编译 Actions 的环境可能裁掉未引用的导出，文件存在或严格核型通过均不足以证明接线。空账本按[安装页核对](#安装页核对)走所有者自检或保留等待状态。无可靠安装通道时在私聊标记缺口，不得自行签发调用者或在客户端传同步参数。
5. 带迁移的安装在可信端取得 `await installer(ctx)`，锁定安装、权限与独立验收记录，按迁移流程核实同步与独立读回。调用 deliver 时须附第 4 参数，见上文。两条路径都复用 deliveryData，按旧账本条件更新交付决定和 ready 状态。未获授权、审核未完成、已撤权或范围不符不得交付。实际可用的桥接能力由宿主证明。现成模块不注册交付、任意 SQL 或服务调用的公共动作。
6. 单行条件存储只用于小型私人工作台。mp_installation 一行按所有者、目标、版本和构建绑定，ledger 保存安装进度，seq 比较业务快照，body 上限 512 KiB，内嵌附件每件最多 192 KiB。只有 ready 且有交付摘要才能使用正式业务。范围、状态和旧序号在提交时一起检查。禁止覆盖冲突或用事后查询代替 RETURNING。大作品需要独立验证的存储适配。联想无缓存时沿用原选择，服务状态默认断开，空 AI 列表不计服务已接通。
7. 仅限已单独授权的全新隔离验收安装可附带 acceptance/。按其说明部署同一产品模块和附加验收入口；验收读写走独立 preview，正式 musepot 的业务始终拒绝，验收期限 45 分钟。新空间只能存虚构数据。封存后用新页面复读。无此目录或未授权时不要重建测试控件或开放试用。验收进度与完整安装报告分账，不能拿预览进度冒充正式报告。无法证明实际同构建隔离、生产绑定、外发计量或回调来源时保留未测并阻止相应放行。

### 编译挂载的四份清点

从同版完整包根目录执行下列命令。STAGE 为独立签收目录，SPACE_ROOT 为已填目标配置的实际工程，SLUG 为该目标，EVIDENCE 为工程外该次构建专用的证据目录。自动首装将两条命令的 hatch 参数改为 private。验收层两条命令都将 hatch 参数改为 acceptance。只在获准构建时执行，前测失败即停。

```sh
node tools/space-host.mjs measure before hatch STAGE SPACE_ROOT SLUG EVIDENCE
# 由宿主按已授权范围构建，保留上述两个目录
node tools/space-host.mjs measure after hatch STAGE SPACE_ROOT SLUG EVIDENCE
```

两次命令分别落盘一份 STAGE 和一份挂载清点，已有文件不覆盖。成功只表示源码清点一致。后续按[签收和验收角色](#编译版签收和验收角色)核对 profile 和 signoff。平台缺证时运行 `python3 verification/scripts/sidechat.py readiness 计划.json 回执目录`，退出 2 输出缺项。正式 preflight 必须独立通过，不允许把诊断清单当作回执。

在报告同目录保存两次实读 STAGE 的 stage-received.json、stage-after-build.json，各含 files 数组。每项为 path、bytes、sha256，本版 101 份前端加 6 份服务端及 manifest.json 共 107 项。如需独立核查挂载，可在构建前后对实际工程运行 `node tools/space-host.mjs capture SPACE_ROOT hatch SLUG`，输出另存比对，不覆盖 measure 原件。设置报告 frontend.layout 为 hatch，target 填实际 slug，build 填完整 tag。frontend-receipt.json 的 received 与 serverReceived 填签收清点，built 和 serverBuilt 留空数组。仍须提供独立的挂载、动作与六个页面检查点证据才可标 verified。

仅隔离候选使用 frontend.layout 为 acceptance 和 acceptance/capture.mjs，保留验收层与正式模块分别核对的清单。将封存后新页面实际读到的完整 JSON 存为 service-readback.json。服务 probe.target 取本次独立内存副本 services.target。检查器比较分支、参数摘要格式、截停点和应用计数，另由人工对照原始输入。未取得回执如实保留失败。进入正式安装须移除验收层、重做当前构建验收。

effective 只表示所填目标当前运行该构建。须有私密状态、构建回执、实读清点和真实所有者页面重开显示同一标签等交叉证据。欠缺时保留 false。它不表示平台签名、已授权交付或已开放入口。

Hatch 报告的 frontend.ownerPage 默认为 null。实测后将首次打开与重开所见的完整标签分别填入 initialBuild、reopenedBuild，将两次观察的脱敏证据位置分别填入 evidence 和 reopenEvidence，操作方式及授权等按上方「安装页证据核对」记录。声明 effective=true 时，检查器核对两个值与签收的构建标签一致。不要从清单回填页面观察值，原件来源仍由验收人核实。

## 构建器接线（未编译原件直装）

- 使用 STAGE 生成的 client/src/App.tsx 作为默认导出，保留 client/src/version.json 和 client/src/musepot/ 全树，宿主 main.tsx 直接导入并渲染该 App。不要另挂替代页面。通过同层 api.ts 导出 api，提供 api.musepot(input) 绑定已鉴权的私有动作。在宿主既有入口、构建配置和服务端接线，列出所有外围文件和差异。不可访问任意地址或把浏览器传入的路径直接转发给网络、数据库或文件系统。
- 宿主需提供 `@hatch/space-sdk/client` 的同步 `bytesToBase64(Uint8Array): string`。暂存入口直接导入并传给传输层。缺失时报告 SDK 版本和导出差异，交回维护者处理。勿就地改写原件、整文件编码或绕开宿主校验。
- 空间目标采用 Bun 浏览器构建、React / React DOM 19、TypeScript 5.6、zod 4。启用 react-jsx、ES2022、bundler、allowImportingTsExtensions、noEmit、resolveJsonModule，保留 CSS、JSON 和动态 import。避免宿主全局重置覆盖产品样式，挂载容器满高。prototype/space/tsconfig.json 供单独核型。完整本机 React 18/Vite 入口仍为 prototype/src/main.tsx。空间入口不依赖 Vite、localhost、浏览器地址变化或父窗口导航。
- 构建前和构建后各在**构建器实际源码根**清点一次。若 Node 工具在执行电脑上，须让它读取同版仓库并传入构建器导出的实际源码根。不能将 STAGE 当作构建器。以下命令参数指向包含 client 的真实工作目录。分别把输出数组填入 frontend-receipt.json 的 received 与 built。第 0 轮填写 target、received 和下文的 serverReceived，将同目录报告的 frontend.received 设为 true，先用 --resume 核收。未构建时不要填写 built、serverBuilt 或声明 verified。任一清点失败先回报，不替换原件。

   ```sh
   node tools/space-source.mjs capture SPACE_ROOT
   ```

- 两次清点覆盖源码，无法独立证明运行的是它。另附生效版本、实际 main → App → createMusePot → 交付检查 → createWorkspace → Startup → App 的挂载位置、构建依赖图或模块追踪、宿主动作清单与回读。仅有构建成功或测试面板不可通过。按轮次复核最终生效版本，若发生换版，重新采集相关证据。

## 接线证据

只提供简单批量写入时，不能直接代替业务模块的交互式事务。R3 专项把小型样本放进单行，提交时同时比较存储版本、授权、范围和期限。Hatch 安装已复用这种条件更新，需实测同一条语句的范围、序号、RETURNING 与失败后回读。仅验证单行替换，不能推断跨表事务。媒体样本与数据库之间仍无跨存储原子性保证。

第 0 轮由构建器先交回下表的实际接线位置、授权来源、隔离范围及未具备条件。只在已授权的同构建独立存储副本中执行写测。审计页无 viewer 时只观察，禁止模拟所有者、用首访者认领或用部署常量自证构建。缺少共用授权、隔离、计量或撤权保障时停在只读。缺少分支能力只阻止依赖它的步骤。

| 核对项 | 可采信的证据 | 必须拒绝的替代 |
| --- | --- | --- |
| 应用派发 | 列明所有出口、阻断与递增位置。校准只对无外发能力的同一拦截逻辑做一次本地拒绝，独立计数从 0 到 1。业务尝试数前后实读为 0。 | 固定零、无更新点、静态搜索、审计页网络统计或内存演练代填。无法计量留未知。 |
| 事务 | 指明宿主原生事务或专用连接保证，验证参数绑定、事务内读、注入失败后整批回滚、独立回读和同修订并发一成一冲突。 | 任意嵌套 BEGIN 异常、锁忙、超时、语法错误或只有批处理方法。连接归属未证实时不尝试手动事务。 |
| 逐阶段结论 | 只按实际必需阶段汇总。附件写入、客户端读回与重开摘要分别核验。失败保留首因，阻止后继和自动重试。 | 轮次结束代替成功，服务端返回地址代替浏览器验字节。 |
| 权限终止 | 写入、媒体成功和失败回执提交时均复核权限、期限和范围。结束、中断或到期禁止再写。撤权与临时业务门禁一同关闭，另一次只读调用复读同一构建、同一存储的两处终态。未创建须有独立依据。 | 仅看撤权标志或调用号变化。状态不明不得恢复授权或宣称关闭。 |
| 合并 | 分存审计、所有者原件。核对版本、清单摘要、实际构建和本次隔离范围后另存合并件，保留失败和未测。只导出脱敏原因码。 | 跨构建复用、覆盖冲突、清空阻塞、回传原始异常或私有地址。 |

专项包另行授权、另交报告。安装不部署探针、不为校准调用生产 SDK、不把临时业务权限写入正式入口。核对结果附在对应服务证据和回执 evidence.business 中。

## 服务端接入

将 STAGE 根目录的 `progress.mjs`、`sync.mjs`、`services.mjs`、`records.mjs`、`uploads.mjs`、`business.mjs` 原样放在同一服务端目录，保留相对导入。模块使用标准 ES 模块，摘要计算要求 TextEncoder 和 Web Crypto 的 crypto.subtle.digest。无需 npm 依赖，不放进 client。构建前后分别运行 `node tools/space-source.mjs capture-server MODULE_DIR`，指向构建器实际存放这六个文件的目录。把两次输出分别填入 frontend-receipt.json 的 serverReceived 和 serverBuilt。另在 evidence.actions 记录同构建的实际导入路径、宿主绑定和限制。前端清单仍独立核对。

能直接读取私有报告时，在鉴权后用 `installationData(report, phase)`。报告与入口分开存放时，使用下面的同步协议。两种读法均用于交付前状态。交付时统一核对下述账本和授权。服务绑定见[生产接口](generation-api.md#服务端绑定)。离线测试和完整输入样例见 [space-runtime.test.mjs](../tests/space-runtime.test.mjs)，测试存储及假服务不可部署。

```js
import {syncRequest, installationAction} from './sync.mjs'

// 可信安装端生成请求，交给已鉴权的私有通道。首次 previous 传 null，之后传上次成功响应的 data。
const request = syncRequest(report, scope, previous, 'verifying')

// 服务端将私有动作的 JSON 解包后调用。三个宿主参数均从服务端取得。
const act = installationAction(scope, store)
const reply = await act(caller, request)
```

- scope 从当前安装任务解析，含 user、target、job、build、version 五个非空字符串。caller 必须由宿主核验，含同五项、verified=true，以及本次获准的 permission，取 installation 或 installationSync。只读请求沿用下节格式。同步权限只给可信安装者，单独鉴权，禁止从请求体复制身份、权限、scope 或存储键。
- syncRequest 生成 `{op:"installationSync",version,phase,seq,prevHash?,report:{progress,checks}}`，使用私有动作的 payload JSON 包装。progress 传 1–500 条真实事件，保留 step、item、result、at（带时区的 ISO 时间）和非空的 evidence、counts、next。只用脱敏引用。checks 只取 I1 的 preparation。不得截断旧事件，超限时保留完整私有账本并回退旁聊。同步请求、私有存储和错误细节均不得交给前端。
- 首次 seq=1，无 prevHash。后续传前次 seq+1 与前次 hash。服务端对规范化的 `JSON.stringify({seq,phase,report})` 的 UTF-8 字节计算 SHA-256 小写十六进制。返回 `{status:200,data:{seq,hash,recordCount}}`。重复同序号同内容返回 duplicate=true 和原 seq、hash，不重写。存储应保留规范 JSON 字段顺序。测试向量见离线用例。新模块支持下节五种未交付阶段，不假定旧构建支持全部阶段。
- store.load(scope) 返回私有记录，无记录返回 null。store.compareAndSwap(scope, expected, next) 在同一事务检查该任务和构建仍有效、尚未交付、当前 seq 等于 expected（初始 0），成功写入 next 并返回 true。超时或 409 时先在可信端读回序号和账本前缀，禁止盲目覆盖。400 先核对字段路径及条数，422 核对事件内容和顺序，403 复核身份与范围，首次同步前只读返回 503。

### 交付判定

只有宿主能写入交付状态。在宿主事务内锁定当前安装和构建，读取账本、独立验收与用户授权记录，调用 `await deliveryData(scope, caller, {ledger, review, approval})`。此函数不写库。不得直接把动作请求体传给它。缺少任何可信来源都保持关闭。

- caller 的独立权限为 deliver。ledger 是最后一次 verifying 同步的记录。直读报告时也在可信端按相同协议生成并锁定当前记录。review 和 approval 均须由宿主验证，含 scope 的五个字段、verified=true、完全一致的 seq、hash 和有序 limits（完整交付为空数组，受限交付逐条列出受限范围）。
- review.installationExit 是安装核验退出码。宿主确认下节独立复核、身份和业务门禁通过后才可标为已验证。approval 从用户的实际授权记录取 permission='deliver' 和 approved=true。安装、修复、同步权限以及请求自报的 partialApproved 或 evidence 均不能代替交付授权。受限项变化或换构建后重新核对。
- 仅在返回 200、记录仍有效且未撤销时，宿主才可在同一事务写入返回的交付摘要。其他结果零写入。放行后的只读入口读该摘要，停止同步。隔离验证未授权、错构建、旧摘要、清单变化和未完成步骤均无法放行，禁止在正式空间试交付。

## 首装入口（MP-084）

首次读取成功前隐藏报告。读取失败时停止显示读取中，有上次成功快照则明确标注并保留报告；重连后按真实回执恢复。参照本地断线样例 [中文桌面](installation/zh-1440-disconnected.png)、[中文窄屏](installation/zh-375-disconnected.png)、[英文桌面](installation/en-1440-disconnected.png)、[英文窄屏](installation/en-375-disconnected.png)。

- 构建前的临时页需要同目录的 prototype/install/index.html 与 view.mjs。首次构建即使自动出现空间卡片，默认 App 也必须先检查交付。暂存工具已把静态页面嵌入入口，并带上共用的 view.mjs。不要直接挂载 workspace.tsx，不用预览、URL 参数或本地存储解锁。
- 私有动作接收 `{op:"installation",version}`，version 取 version.json 的 revision。宿主只读查询当前用户、目标、安装任务及**正在访问的构建**，不可只按版本号查询。成功返回 `{status:200,data:{version,build,phase,entryReady,recordCount,current,rows,preparation?,partialApproved?,services?}}`。禁止传原始报告。安装、验证、返工、受阻分别用 installing、verifying、repairing、blocked，等待用户答复用 awaitingConfirmation，以上 entryReady 都为 false。未实现返回 501，无法确认归属或构建就拒绝。
- 每次记账和授权状态变化后按上节同步，正式入口和临时页读取同一份摘要。答复后原位更新询问记录，拒绝且已暂停时返回 blocked。禁止固定行、推算时间、构建百分比或样例。第 0 轮先在隔离副本跑通同步和回读，返回脱敏请求与响应，无法同步时在原旁聊报告。
- 同步与交付须分别验证宿主提供的调用方身份、当前目标、安装任务、构建和操作权限。缺少 viewer、内部调用、请求自报身份均不能单独证明可信。身份或授权不明须拒绝且零写入。同步不能设置 ready、entryReady 或部分交付授权。隔离副本验证缺身份、错目标、旧构建、仅同步权限请求交付均被拒绝，禁止在正式空间试交付。无法证明时保持关闭，受限交付也不能豁免。
- 首次构建和每次返工后，在追加真实进度事件前后各从正式只读动作取回一次摘要，按 [I1](../ACCEPTANCE.md#安装入口独立验收) 填 I1.progressReadback 并核对。禁止用复算结果或沙盒回读代替。核验通过后才可用 `snapshot(report, true)` 汇总末步并按下述规则放行。
- 只有同一构建的交付核验、权限及入口回读通过，宿主才可原子记录 ready 和 entryReady=true，保留这份只读摘要供重开。放行前核实 services 全表并按 ACCEPTANCE.md 执行 --installation 和完整报告两次检查。安装检查退出码 1 禁止放行，2 不自动放行。完整安装要求安装检查为 0、十步通过且完成独立复核。仅缺未授权的生产实测不阻塞安装，报告保持部分验证。服务缺项要在所属步骤标明受限，不能作为完整安装放行。用户明确同意受限交付时，宿主核对并在报告 partialApproval 记录本构建的用户授权证据后，置 partialApproved=true，末步须通过，其余只许通过或受限，保留实际比例。新构建重新核验，升级期间保留上个已交付版本。
- 未放行的用户入口仅允许查询安装状态，服务端也要拒绝业务动作。构建器在身份隔离的私有预览中检查挂载和回读，写测仅在获准隔离副本中进行。不能隔离时报告受限，不能为验收提前开放用户入口。核实放行后再向用户发送正式入口，回传放行前后同一入口的脱敏证据。

## 私有动作约定

这是前端与服务端之间的协议。空间服务、表和模型须由构建器对照 prototype/server 的对应路由、docs/data-model.md 及 docs/generation-api.md 实现并实测。严禁把任意写操作转换为整库覆盖。未接通的动作返回明确失败与原因，不能伪造空列表、成功或消耗。安装必须绑定可用的真实服务，验证仅执行到真实调用前。按 [服务接线验收](../ACCEPTANCE.md#服务接线验收) 逐项交证据。固定返回 501 只能记未接通。正式入口 403 与隔离副本的调用前截停分开记录。按 [调用前证据](../ACCEPTANCE.md#调用前证据) 回读 13 项 probe，分开核对 answer 和 chat。构建器须演示委托权限隔离、错误调用方和错配原任务回调被拒绝、有效回调幂等。缺少技术保障的分支保持关闭。

- 一个输入字段 payload 和输出字段 result，均为 JSON 字符串。返回对象含 status（HTTP 整数）、成功 data 或失败 error。普通 request 含 method、path（含查询参数）、可选 body（解析后的 JSON）。限定同一私有工作台的 /api/ 路由白名单。按原接口返回原形状、排序、ID、引用和失败状态。未实现返回 501。所有业务成功返回非负安全整数 revision。首次读取项目及灵感取得同一工作台的修订。写请求串行，含 expected。服务端在同一事务内比对修订、写受影响的记录、修订加一并回读。过期 409 不落库，保留草稿，重新打开核对。后台并发更新也需纳入修订管理。不能用前端串行代替服务端事务。
- 原件、导入包和录音等二进制请求依次 begin、put、commit。POST /api/import/markdown 同样按此协议传 UTF-8 原文，commit 复核后按 text/markdown 解码并导入，禁止当 JSON 解析。begin 含 path、size、mime、整件 sha，返回 data={id,received}，received 为同一用户、路径、类型、大小和摘要下已经验过的块索引数组。按 128 KiB 切块，每块单独调用 bytesToBase64，索引从 0 开始。put 含 id、index、sha、base64，校验长度及 SHA-256，重复同块幂等，返回 data={id,index,sha}。临时块不改变业务修订。commit 含 id、sha、size、mime、method、path、expected，核对归属、完整性和整件摘要后执行原业务路由，原子发布并回读。缺块 409，损坏 422，失败不得发布半件或只有名字的记录。中断后重选同一文件续传。过期临时块由宿主按已授权策略清理。
- 读取文件与导出走 request。成功时返回 revision 和 file={id,size,sha,mime,name}，导出可带 missing 数量。文件路径与返回 id 必须一致，导出用新生成文件的私有 ID。get 含 id、index，返回 data={id,index,sha,base64}。私人模式最多三路读取，逐块及整件校验后交给浏览器。失效、越权或不匹配应拒绝。Mac 有系统分享能力时每次仅分享一个 File，选择拷贝后在访达粘贴。取消不作已保存提示。无能力时单列受限，不能凭点击判定文件落地。
- 题材、风格、模板、写作、Agent、视频和剪辑按功能表逐项接服务。原件核验不证明后台等效。后台验证仍按 verification/README.md 执行。没有权限的测试保留未测并说明影响。

## 可移植后台

### 小型私有库的单行条件更新

可用 `conditionalStore(load, commit)` 代替下文的 `sqliteStore`。宿主必须支持带绑定参数的原子条件更新并返回本次写入的新序号。只支持分散查询或无法确认本次写入时停用。严禁先 UPDATE 再 SELECT 猜测胜方。

- `load(scope)` 读取可信目标当前行，返回 user、target、build、version、entryReady、seq、body。初始 body 是 JSON 数组字符串 `"[]"`。未交付或未授权的正式库拒绝业务调用。
- `commit(scope, seq, body)` 在同一条 SQL 的 WHERE 中核对上述身份、权限、实际门禁、有效期及旧 seq。仅条件命中时同时替换 body、递增 seq 并 RETURNING seq。只返回安全整数，零行返回 null。无自动重放。读取异常或失去响应时先独立复核。
- 上限为整行正文 512 KiB，含 Base64。超过返回 413，不能无损映射大附件时暂停对应功能，另接独立附件存储。默认 200 MiB 文件配置不适用于单行模式。业务 revision 与存储 seq 分开维护。
- B01–B16 实验可在独立空间使用固定样本和一次性测试表。测试权限只存在于当前实验，不改变正式 entryReady。不得凭本地 SQLite 或实验分数把正式业务标记通过。

**第 0 轮就接入业务模块。** 正式入口保持关闭时，仍须在门禁后完成实现。在同构建、独立存储的私有验收副本中测试。安装账本不保存业务记录。只交账本、服务探针或能打开的首页，都不能证明工作台能保存内容。

### 宿主需要提供什么

1. 用宿主可信上下文解析当前用户、私人目标、当前生效构建和版本，生成 `scope={user,target,build,version}`。每次动作从已验证会话取得独立的 `caller`，须有相同四项、`verified=true` 和 `permission='business'`。身份、存储、入口状态、权限都不得取自 payload，缺少身份时拒绝。禁止用请求的目标选择其他用户的库。
2. 按下例接入支持绑定参数、JSON 函数和事务的 SQLite。先在获准的新空库执行一次 `recordsDDL`。升级前备份并核对旧库映射、真实文件和回滚，不得另建空表冒充原工作台。模块使用标准 ES 模块、Web Crypto 的 randomUUID 和 subtle.digest、TextEncoder、TextDecoder、URLSearchParams 与 atob。无法提供时记录差异。
3. 安装读写继续使用 installationAction。宿主单独处理已绑定的服务、导入导出和任务回调，按操作和精确路径分流。以下示例处理业务模块负责的请求。错误必须原样返回，不能改走另一个通道重试。

```js
import {recordsDDL, sqliteStore} from './records.mjs'
import {businessAction} from './business.mjs'

// 在新空间初始化时执行一次。query 绑定同一条专用连接。
await query(recordsDDL, [])
const store = sqliteStore(query, readGate)

// 每次业务请求用服务端核实的当前范围和调用者。
async function business(scope, caller, {payload}) {
  let request
  try { request = JSON.parse(payload) }
  catch { return {result: JSON.stringify({status: 400, error: 'Invalid payload'})} }
  const reply = await businessAction(scope, store)(caller, request)
  return {result: JSON.stringify(reply)}
}
```

- `query(sql, args)` 在专用连接上执行参数化语句，查询返回行对象数组，失败抛错。每条连接只建一个 store。事务按连接排队，使用 BEGIN IMMEDIATE。不要让连接池在事务途中换连接。可参考 [SQLite 测试适配](../tests/business-fixture.mjs) 的参数绑定。测试中的模拟身份和门禁不得部署。
- `readGate(scope, query)` 必须在同一事务中从受保护的交付记录读取实际 user、target、build、version、entryReady。查询不到返回 null，旧构建、已撤销或未交付一律拒绝，不能从调用参数拼出一份已放行记录。验收副本只读自身独立的授权状态，测试权限不传回正式库。正式入口关闭时全部业务操作含分块均须返回 403，数据和修订不变。
- 宿主只支持托管事务时，可传入自己的 `store.transaction(scope, async tx => ...)`。事务必须锁定当前目标，验证当前构建和门禁，返回回调结果，出错整体回滚。tx 提供可信布尔值 entryReady，及异步 get(kind,id)、list(kind,filter)、put(kind,id,value)、remove(kind,id)。get 缺失返回 null，list 按等值条件过滤并保留插入顺序，put 按键写单行。兼容 SQLite 的事务可直接用 sqliteRecords(query, scope) 提供这四项。存储键、修订、垃圾回收见[数据模型](data-model.md)。不支持原子写入时停止写测并填 backend.blocked。
- request 和 commit 的写入必须携带前端读到的 expected。业务写入每笔事务只推进一次 revision，包含批量更改、回收、恢复和附件发布。冲突返回 409，禁止覆盖。其他宿主写入必须共享同一修订和锁。默认单件上限 200 MiB，按实测用 `businessAction(scope, store, {maxBytes})` 配置。分块暂存和读取不推进业务修订。

### 哪些路径已经随包提供

| 路径（省略 /api） | 可直接复用的范围 |
| --- | --- |
| t/:table、trash | 按表查询、单行读写、批量与排序、软删除和关联恢复。任务、版本、文件和消息等受管表禁止普通写入。 |
| projects/quick-create、projects/:id/position、projects/:id/previews | 快速编号、首张画布、位置保存、预览。正文修改在同一事务保存最近 30 版历史。 |
| ideas/merge、ideas/:id/to-project、categories | 灵感合并、转项目、分类新建、改名及迁移。项目专属灵感保持归属。 |
| ai/append | 追加用户已选的大纲、剧本或分镜候选，含模板示例。无模型调用。 |
| chat/send | 已私人安装的所有者发送后调用一次推理。仅保存问答、附件引用和可选方案，缺少能力返回 501。 |
| chat/:id/apply-plan | 确认消息中的原方案。仅允许空对象，服务端复核引用与修订，建卡或修改单卡，返回节点。媒体生成另经画布确认。 |
| canvas/:id/nodes、group、ungroup | 节点批量移动、删除、还原和基础分镜编组。普通参考连线用 t/canvas_edges。 |
| files、files/:id、library/reference、import/markdown | 通过 begin、put、commit、get 传输原件和 UTF-8 文本，校验分块、整件与版本。已有媒体按原件 ID 存为参考。 |

其他路径仍须按同版 prototype/server 补齐。特别注意项目 ZIP、备份与迁移、复杂画布输入和来源同步、带生成结果的分镜组、生产服务与任务状态、对话和剪辑。未知业务路由返回 501，按实际能力报告，不能将部分覆盖计为全量通过。保持关闭的服务分支见[接线表](generation-api.md)。

### 如何复核

在完整仓库或解压的完整 ZIP 根目录运行 `node --experimental-sqlite --test tests/space-business.test.mjs`。只用 Node 内置模块，在临时目录暂存原件，写入独立测试库。另在有开发依赖的仓库运行 `node --test tests/space-business-bridge.test.mjs`，通过原前端 transport 测重开、分块与模板。两者都只算本地协议验证。

实际安装时先确认隔离，再从客户端经私有动作在验收副本建项目和画布、编辑故事、关联分镜、传附件。关闭会话后独立读回。验证旧修订 409、第二行失败整笔回滚、跨项目场景拒绝、损坏块不能发布、同一用户不同空间互不可读。在回执 evidence.actions 记录同构建导入位置，在 evidence.business 单列持久层绑定、各次请求与读回证据，缺项填对应功能的 blocked。另按[验证步骤](../verification/README.md)执行 B01–B16。正式库保持无测试数据。

## 同构建验收与回传

开发仓库的 verification/portability/workbench 提供完整工作台联测工具。先记录宿主核型、接线、隔离与空表，再启动临时预览。实验权限只在专用服务端生效，受时间和原子条件更新约束。安装页读取的 entryReady 仍为 false。重开后核对持久数据并结束实验。不得将此入口复制到正式产品。

将 frontend-receipt.json 放到 MUSE-REPORT.json 同目录。填写 target 和 build 与报告一致，evidence 每项填写独立可查的脱敏证据位置和实际观察。使用同构建隔离副本验证写入，正式空库只读，注明两者关系。没有隔离写测授权就标未测。不得上传隐私数据、令牌、签名链接或原始个人作品。

| 字段 | 必须能核对 |
|---|---|
| transfer | 旁聊到构建器的脱敏指令、传输渠道、收件和构建后两次清点来源 |
| mount | 生效入口、模块追踪、版本与构建时间 |
| actions | 实际动作、持久化方式、同构建回读和受限项 |
| business | businessAction 到隔离存储的绑定、写入前后修订、重开读回、失败整批回滚和跨空间拒绝 |
| homeAgent | 首页像素标识、关于、桌面展开 Agent 内容让位、加号菜单与按钮上沿 6px |
| projectCards | 项目四张等大插图卡，左画布右分镜，下排写作与资料 |
| canvasMenu | 画布侧栏收起，双击空白打开创建菜单，无独立生成卡，文本下方编辑，分镜可返回 |
| templateCT002 | 从原 JSON 读取悬疑短片的六条规则，取消不修改项目、不生成 |
| reopen | 虚构项目保存后重开回读、旧修订拒绝、原记录不变 |

原件与独立证据全部具备才填 frontend.verified=true，blocked 留空。无法取证则保留 false，填 blocked 和最早缺失步骤。每个 MP 要写具体实现及读回，禁止复制相同句子。继续完成全部检查和双端逐图比对。用 node tools/muse-check.mjs --resume MUSE-REPORT.json 续做，最终运行 node tools/muse-check.mjs MUSE-REPORT.json。退出码 1 未通过，2 部分验证，0 仅表示记录齐全，仍需人工核实图片、行为和宿主证据。返回私人入口、版本、两份 JSON、脱敏证据、检查输出和未完成项。不要自行发布。

### 同一安装中的后台与前端联验

同版大文件安装联验仅供开发仓库运行，步骤见 verification/portability/installation/full/README.md。正式发行包不含隔离工具，私人安装无需执行。联验使用绑定版本和当前 schema，禁止重建已有分片表。两个空白测试空间各有安装表、后台验收表和独立分片表，分别留存原件清点与平台回执。对照两端的目标、存储、调用日志及清单，任何一项缺失都不能登记为正式通过。实验端不能充当只含正式业务动作的 formal 对照端。

仅在候选根带有 acceptance/host/suite.sql 且另获隔离授权时使用。核对 acceptance/README.md。保留产品 schema.sql，独立添加 suite.sql，分别建空表 mp_installation、mp_owner_check、mp_transfer_parts 与 mp_bsuite。联验不启动自检。四张表位于本次全新隔离库，后台样本不进入工作台快照。记录签收、构建后清单、真实宿主版本和表范围。无独立环境或不能保留门禁即停止。正式安装不含这些操作。

在所有者浏览器写入固定小样本，核验服务，再运行一次 B01–B16。测试表每次写入均要求同一所有者、目标、版本、有效期和未封存状态。分片、快照和导出物只留在私人记录中。按验收说明导出，独立重开后读回，再核对完整六项前端证据，缺实测项不得判通过。前端的像素尺寸取自该页面布局，不能借用本地快照或只凭 DOM 中存在元素。后台场景结果按实际值在空间外比对。此处的同库分表、固定夹具导入、错目标拒绝与模拟 B08/B09 不能替代 verification/reports/README.md 要求的独立存储证明、真实导入日志或平台凭据。保留 backend.blocked，直到完整协议另有成对证据。封存后禁止再次启动。

## 编译版签收和验收角色

每个目标的独立证据目录保留 profile.json（target、build）、stage-received.json、stage-after-build.json、capture-before-build.json、capture-after-build.json。两份 STAGE 来自实际目录，含原件、服务端模块和 manifest.json。两份挂载清点须从真实工程实读。按配置运行自动首装的 `node tools/space-host.mjs signoff DIR private`、手动版的 `node tools/space-host.mjs signoff DIR hatch` 或隔离验收层的 `node tools/space-host.mjs signoff DIR acceptance`。仅全部匹配时新建 frontend-receipt.json，已有原件不覆盖。两次 STAGE、两次挂载分别对照随包清单，禁止用期望清单补回执。签收后只填 received。独立取得移交、挂载、动作及六个页面检查点才填 verified。隔离观察留在第 0 步，禁止复用到正式空间。

验收层用 musepot 提供同版正式业务路由，suiteBegin 绑定固定样本与本轮编号，suiteChunk 上传，runSuite 提交两轮并执行场景，suiteRead 读状态和 B01，suiteExport 仅导出 B07，inspect 查状态，audit 读封存计数。preview、verifyServices 仅限隔离操作。核对请求结构与实际回执，不能按名字自动放行。角色覆盖不能替代平台隔离和逐次调用证明，缺项只做独立实验，禁止交付。

## v1.0.36 独立验收与六项媒体适配

Proof 双空间实验仅对照原件、八项动作和本空间固定样本运行。预览与交付动作不挂载。独立复读须匹配本次会话和原件。平台私有性、存储隔离、派发日志与可信签发另查，缺失不得标正式通过。 模拟接收不计生产通过。

## 三类验收结果

使用同一份私有工作副本执行 `node tools/muse-check.mjs --installation MUSE-REPORT.json` 和 `node tools/muse-check.mjs MUSE-REPORT.json`，分别保留原始输出和退出码。检查器从已有记录复算摘要，不接收手填总分。每栏注明版本、构建、范围和证据位置。

| 类别 | 记录方法 | 不能推断的结论 |
|---|---|---|
| 产品功能 | 按报告逐项统计申报通过、失败、未测和平台受限。生产检查未测数包含在未测总数内。单独列举已复核的功能与限制 | 场景数、分片数或模拟请求数不能累加到正式通过数 |
| 宿主实测 | 分开记录前端签收与生效、实际所有者页面操作、后台场景复算、重开与异常恢复、应用派发。注明证据来自本地模拟、隔离空间还是正式环境 | 本地回归不能证明宿主可用。构建通过、页面可见或请求组装成功不能证明生产服务已执行 |
| 平台独立证明 | 核对原件、正式对照、来源和日志覆盖。分别记录缺件、冲突、不可访问和未知。原件字段一致后继续人工核对来源 | 应用计数不替代平台计量。缺少导出渠道不能推断从未留存 |

报告有冲突时不采信申报通过数。保留其他已核对的独立观察及失败记录，指出受影响的范围。没有正式报告时只列已有观察，不把空白模板当成正式试装记录。仅因平台证据缺失，不重复跑相同构建的迁移或生成测试。新证据须能对应原批次；换构建后不得沿用旧通过结论。

原退出码不变。0 表示相应模式的记录齐全，1 表示失败或输入不合规，2 表示部分验证或待核实。任一栏的结果均不能独立授权正式写入或交付。按既有门禁另行核实平台来源、用户授权和目标状态，缺证时保持入口关闭。

## 平台原件与构建器清单

以下只处理双端新建的隔离验收副本。正式迁移的已交付源端有数据，不能套用双空库规则。已有实验只补查同一批次，保持封存。

| 证据 | 能核对的内容 | 还需确认 |
|---|---|---|
| 构建器的 profile、四份文件清点、actions.json | 工程内容与声明的动作参数 | 平台实际启用的构建和动作职责。仅暂存的 STAGE 不证明前端已挂载 |
| 平台 platform.json | 生效版本、动作及角色、存储归属、分享与外发策略 | 管理端来源及策略覆盖范围。空间名的摘要不能证明独立存储 |
| 平台 guard.json | 写入前 inspect 事件、清单摘要、存储别名、隔离与空表计数 | 对应调用的独立日志。当前数据库状态不能倒推首次写入前的值 |
| 应用回执、双向原件、复读结果 | 数据一致性、阶段和应用侧尝试数 | 全程外发计量与各次读写日志。审计页零请求仅覆盖当次页面 |

向平台核查时可直接询问以下问题，无需发送样本或账号信息。

> 能否为原有两个私有验收副本只读导出以下脱敏记录？一是各自生效构建、动作参数和职责、真实存储绑定、隔离及外发策略。二是首次写入前的检查日志，能关联上述清单及当时的空表计数。三是该批次各次操作的独立可查日志和外发计量。请注明来源、覆盖时间、可回查的事件别名及未留存项。若只能提供原生格式，请保留原始导出与字段说明，无需按应用模板重写。请勿启动、修改或重建空间。

对照[回执协议](../verification/reports/README.md)的共同字段与事件要求核实原件与字段对应关系。无来源或无历史记录的字段保留未知。预检只覆盖写入前条件，后续验收、正式工作台和交付批准仍分开核对。
