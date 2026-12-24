# MusePot v1.0.23 候选版 · 后台与媒体 SDK 联合实验 R2

本包只用于当前用户授权的一次私有实验。目标是用一次构建查清真实接口、独立数据库事务和媒体持久化各自能走到哪里。旧空间、旧库、个人素材、密钥、工作台安装、正式入口、自动更新、分享、交付、发卡均不在范围内。不得调用真实生成、推理、委托、任务状态、回调、连接器、外部 API 或计费。只允许本次测试页同源读取固定虚构样本。若需额外付费或扩大权限，停在相应步骤。

## 1. 校验及构建

核对私人消息中的 ZIP 长度和摘要。拒绝绝对路径、上行路径、链接和重名文件，解到新目录。使用 Node 22.5+ 从根目录运行，无需下载依赖。

```sh
node verification/portability/combined/check.mjs
node --experimental-sqlite verification/portability/combined/check.mjs --selftest
```

保留完整输出。自检仅用临时 SQLite、虚构身份、内存 Blob 与模拟浏览器。缺工具记环境限制，校验不符或自检断言失败停止。不可将自检数据填入宿主报告。

只将 manifest 中十一份 server 原件和一份 client 原件交同一构建器，保持字节及相对路径。其余不部署。只补真实宿主接线、私有小页面和测试库适配。禁止引入旧包旧入口、通用 SQL、可选身份或调用任意方法的接口。分别取实际签收与构建后清单。可将两侧实际文件按原相对路径汇集至一个空目录，再从包根运行

```sh
node verification/portability/combined/check.mjs --tree 实际源码根目录
```

不能取得实际构建后清单时记录缺口，不用签收清单替代。写测前须确认原件未改、构建身份和目标空间。核对 SDK 的实际解析版本。在真实 action 的 ctx 上使用 media/sdk-contract.ts 导出的类型，严格检查 `const checked: CheckSDK<typeof ctx> = true`，不得强转、补写 SDK 类型或跳过诊断。若媒体签名不符，保留原始诊断，独立记录可执行的观察与后台部分。必要时把纯类型验证放在独立编译目标，避免一处类型差异阻止整个实验。

## 2. 观察与认证分开

服务端从 verification/portability/combined/server.mjs 导入 inspect 和 step。只在已确认的私有新空间提供固定、受限、可撤销的测试入口。所有者测试页与工作台入口分开，全程 entryReady=false。

- 审计页先运行 `await inspect(ctx)`。无 viewer 也可以在私有构建审计中执行。只观察有限布尔值，检查六模块运行时、方法存在性，并在内存演练参考图拒绝、隔离拒绝、回调错配和重放。不要在观察、状态或撤权复读时创建默认行、初始化表、写日志到测试库或调用 Blob。simulation 与真实宿主证据分栏。禁止调用旧 media/probe.mjs 的 run，联合包只复用其中的 dryRun。
- 同一构建的真实所有者页面再运行 inspect，保留两份返回，绝不把审计环境冒充所有者。无真实 viewer 时先返回已有结果；若只有用户本人能继续，请在原私人对话给出平台已有的私有打开路径和最少点击，等待本人操作。勿发空间卡片、公开链接或假冒用户。无法取得时只交回部分结果。页面刷新不能触发写入或自动重试。
- inspect 看到 ownerShape 仅说明形状匹配。写测要求宿主认证的 local 所有者本人、空间匹配、无代行、userId 与平台确认的 ownerUserId 一致。预期所有者只能取自独立的可信空间归属配置或宿主明确保证的空间所有者元数据。若使用 SDK 的 ownerUserId，须有依据证明该值由平台按目标空间独立确定、不可由来访者填写，记录依据。不可把当前 userId 当预期值、凭首访认领、让客户端手填或用空常量替代。无依据停止写测。所有布尔值和声明必须有真实依据。
- 同样核实宿主分配的目标、版本、当前构建及独立存储。若只能用部署常量，必须与平台当前生效清单独立核对并防止换构建沿用授权。测试范围和截止时间由服务端锁定，所有者显式启动，超时或撤权后不得再启动。若只能从用户页面执行，提供私有的查看结果、复制脱敏报告和结束测试操作。

## 3. 服务端接线契约

每次操作重新获取可信 ctx 并执行 `await step(phase,ctx,host)`。host 是本包适配对象，非假定存在的 SDK。客户端只能触发固定阶段，不能指定任何认证信息、路由、键、URL、权限、计数或样本。仅授权本轮虚构数据。示意调用如下。

```js
const observed = await inspect(ctx) // 不传 host，不初始化任何状态
// 以下只在已授权的私有测试处理器中
const result = await step(phase, ctx, host)
```

- host.policy() 仅读取并返回本轮服务端可信配置。ownerVerified、privateTest、buildVerified、accessActive、dispatchDisabled、dispatchCovered、atomicClose 均需为 true，entryReady 为 false。owner 是平台独立确认的所有者 ID，target 与 ctx.slug 相同，build 为非空生效构建标识，version 为 1.0.23，expiresAt 为短期授权到期的毫秒时间戳。另按分支核实下述标志。run 是与本次授权绑定的唯一实验标识，revokedAt 必须为 null。atomicClose 要求控制记录和实际业务门禁能一起关闭，或共用同一受保护的权限记录。无法保证就不启动。不得将这些字段全写为放行常量。
- 每个写测动作只创建一个 `host.boundary = await createBoundary(meter)`，从 combined/guards.mjs 导入。用同一组 meter.read(bucket)、meter.increment(bucket) 读取和原子递增。calibration 独立于业务、每次调用从 0 开始，仅在无外发能力的计量层验证 0 → 1。application 为同一实验内持久累计的尝试数，不得重置。将每个禁止出口接到 `await host.boundary.deny()` 并立即终止，不能再调用 SDK。仅在出口清单、递增位置及不能绕行的依据齐备时设 dispatchCovered。以 `await host.boundary.read()` 核对 calibration、rejected 和 attempts。固定零、无调用点的孤立计数器、离线演练计数均不能证明覆盖。若只能观察应用层，说明其覆盖，平台计量保留未知。无法确认禁用和应用层计量时只做第 2 节。正常存储和样本同源复读单列。
- host.claim(phase,scope) 必须在服务端核对授权、到期、范围和前一步成功，原子地占用本次阶段，仅第一次返回 true。scope 含 user、target、build、version、run。事务探测先于 closed，媒体分支独立。将阶段与结果持久化，终止和超时不得重试。保证同一时刻只有一个操作，区分测试授权与业务门禁的含义，不能仅凭授权标志推断业务门禁关闭。没有可靠独占途径不执行相应写入。不要仅凭客户端按钮禁用判断重复请求安全。
- 两条分支条件互相独立。仅一侧缺能力时，另一侧可在自身条件满足后继续。身份、隔离、入口、授权或派发边界失效时全停并撤权。运行中异常或证据冲突时停止写入，保留首个失败阶段，禁止清库、重建或换空间补跑。

## 4. 后台分支

先取得宿主事务保证，host.policy() 的 transactionMode 只能据此设为 native 或 dedicated。迁移独立测试表后，在所有者授权和业务门禁关闭的条件下，第一轮 closed 之前先调用一次 server.mjs 的 `await probeTransaction(ctx,host)`。它会占用 transactions 阶段，在隔离库的 _meta 中试写一个随机诊断值，读回后抛出指定异常，再用新事务确认无残留。须保留原异常对象。只把成功返回的 mode、boundRead、rollback、independentRead 按本轮范围持久保存到 policy.transactions，禁止手填。任何未知异常或残留立即停止并撤权。仅三项均为 true 且 databaseIsolated 与 runtime 已通过才运行后台。未知连接不得试 BEGIN。嵌套 BEGIN 的任意异常、锁忙、超时、语法错误和 JSON 查询成功均不能证明事务。能力不明则跳过后台，不影响已有独立授权与可靠控制存储的媒体分支。

只用新测试数据库，先在授权范围内建立空测试表。host.store 提供 transaction(scope, async tx => ...)；在事务内核对目标、构建及当前有效授权，锁定同一范围，异常整体回滚，并发写要串行化。tx 有受保护布尔值 entryReady，异步 get(kind,id)、list(kind,filter={})、put(kind,id,value)、remove(kind,id)。get 缺失返回 null，支持数值 0 和 JSON 对象，list 按字段等值过滤并保留插入顺序。按用户与目标隔离，kind 与 id 共同唯一。

可以使用宿主事务实现上述适配，也可以用 prototype/install/records.mjs 的 recordsDDL 初始化并调用 sqliteStore(query,readGate)。后一条要求参数绑定、JSON 函数、rowid、ON CONFLICT 和同一专用连接执行 BEGIN IMMEDIATE 及提交或回滚。query(sql,args) 返回行数组，readGate(scope,query) 从受保护记录取业务范围与 entryReady 或 null，另核对本次 run 仍有效。禁止用内存 Map、前端存储或多次独立写入代替事务。

顺序执行五次。tx.entryReady 仅对应隔离库的临时业务权限，不改变入口。每步都保留 run 返回值，ok=false 时停止该流程。禁止直接从请求开放业务门禁。当前业务门禁及授权、期限、run 必须在同一写事务里核对到提交点，不能只在进入 step 时检查。

| 阶段 | 预期 |
| --- | --- |
| closed | 临时业务权限关闭。空库读写与附件请求均拒绝，计数不变。 |
| seed | 临时业务权限开启。错误身份拒绝，项目与画布共同回滚，同修订并发一成功一冲突。写项目、画布和 128 KiB 首块。 |
| resume | 关闭原页后重开，独立调用和连接。验证旧修订、缺块、错误摘要拒绝，补 1 字节并提交。 |
| verify | 再次重开，复核项目、画布、两块及整件 131073 字节，修订为 2。三阶段 fingerprint 一致。 |
| seal | 先关闭临时业务权限，仅保留受保护的诊断审计权限，业务请求再次拒绝，计数不变。 |

## 5. 媒体分支

只有当前空间 Blob 独立、唯一写入、确认支持测试页同源访问且不公开资源时，启用 blobsIsolated、exclusiveKey、sameOriginRead。先查 SDK 实际 head、put、getUrl 签名。服务端直接使用 put(key, bytes, {contentType:'application/octet-stream'}) 和 getUrl(key)。若 SDK 不匹配先停止此分支。host.head(key) 返回真实字节长度，仅明确不存在时返回 null。head 后 put 本身不原子，必须有测试键独占和服务端唯一占用依据。host.recordDigest(scope,hex) 仅向本轮受保护记录保存一次摘要，成功返回 true。host.readDigest(scope) 独立复读。使用固定键 combined-probe-64.bin，只写一次随机 64 字节。不得读取、列举或删除其他内容。

- put 生成并保存样本、摘要，reopen 在新会话只读同一键。两个动作各自返回临时 receipt。仅传到私有所有者页面，服务器和浏览器均不得记录 URL。前端从 combined/client.mjs 导入 verifySample，将每次新收到的 receipt 直接传入 `await verifySample(receipt)`。只保留函数返回的脱敏结果。禁止用户输入地址、跨域、重定向、代理、缓存或 data URL 替代实读。若浏览器不具备同源访问能力，记录阻塞，不放宽条件。
- 两次都要实际读取 64 字节并核算 SHA-256，与受保护的服务器摘要及彼此一致。记录客户端取回、间隔和是否重新连接。浏览器回读不能表述为服务端原生字节读取。没有证据时不得声称跨进程、重启恢复或真实生成。
- 为减少用户操作，条件齐备时可在首轮依次执行 closed、seed、put，第一次重开执行 resume、reopen，第二次重开执行 verify、seal。固定动作由所有者显式触发，按序执行，刷新只观察。只有一支可运行时跳过另一支并注明缺项。

### 回执和轮次

每次业务提交、摘要保存、阶段更新和媒体成功或失败记录都要在服务端锁内重新检查授权、期限、撤销、构建和范围，提交时仍有效才可写入。对不可回滚的 Blob 操作预先独占，撤权后不得继续处理迟到结果。

浏览器验证成功或异常分别将脱敏结果或 null 交给固定的 put 或 reopen 回执动作，统一调用 server.mjs 的 `finishMedia(phase,ctx,host,receipt)`。phase 由固定动作确定。host.withPendingMedia(scope,fn) 在同一事务内锁定待完成的唯一阶段。tx.policy() 现场读取权限，tx.pending、tx.phase、tx.sha256 取自保护记录。tx.finishOnce(result) 只允许第一次提交且须复核授权，成功返回 true。result 为 null 表示终局失败，不能自动重试。没有待完成记录或迟到回执一律拒绝，禁止另开不受控制的失败写入路径。

用 guards.mjs 的 `roundStates({backend,media,blocked})` 派生页面状态。只把本轮必需阶段都成功的轮次显示为 ok。partial、blocked、failed、not_run 分别表示部分、受阻、失败和未运行。异常立即记录固定码并停止后继，不得在 finally 中统一写成功。阶段结束不能证明撤权。

## 6. 关闭与回传

成功、中断、失败、到期均终止权限。先让所有写路径失效，原子关闭控制记录和实际业务门禁。随后用同一生效构建、同一存储的另一次只读调用，核对控制记录撤权、业务门禁确实关闭及正式入口关闭。不得初始化任何行。未创建门禁要查明本轮从未创建的依据，查不到或调用号改变均不足以证明。失败时禁止恢复、补跑或改写首个错误，单独报告待核实状态。未启动时保留默认关闭证据，撤权栏留 null。

### 报告字段

从 report-template.json 分别另存 audit.json 和 owner.json。均使用 muse-private-test 和本包 manifestSha256。buildAlias 用 B 加 2–4 位数字，在同次实验内保持一致。scopeDigest 取本轮服务端随机盐与实际空间、构建、存储和实验标识绑定后生成的 SHA-256 小写十六进制值。原值、盐和标识均不外传。审计与所有者各自从可信端取得同一范围依据，不得把一侧结果抄给另一侧。不具备时留 null，禁止合并。

- audit.json 仅放授权前 inspect 的 audit、清单及构建证据，owner 为 null，后台与媒体为空，授权、派发和撤权结果留 null。owner.json 的 audit 留 null，owner 放实际所有者 inspect。两份均记录实际 sdkVersion、sdkTypecheck、entryReady。不把「等待另一份报告」写进 blocked，检查器会单列缺项。
- backend 按序放成功的 run 返回。失败阶段只导出 phase 和 ok=false，blocked 加对应阶段的 .failed。media 只放 finishMedia 成功提交的脱敏回执。错误详情不可直接拼入页面或 JSON。blocked 只接受 guards.mjs 的 reasons，例如 transactions、put.failed、resume.blocked。另附逐项脱敏说明。未运行的结果留空，保留模板未测项与三个 null。
- evidence 的 inventory、build、identity、dbReopens、blobIsolation、blobReopen 用 E 加 2–4 位数字引用私有脱敏附件的定位。每项说明观测范围、真实步骤与结果。以下三项同样用 ref 引用证据，只在证据齐备时填对象。否则留 null 并注明缺口，不能填说明字符串代替。
  - dispatch 含 ref、calibration（单次校准值 1）、rejected（true）、coverage（all-app-exits）、before 和 after（应用尝试计数实读）。顶层 dispatchCount 与 after 一致。计量缺失留 null，出现非零即停并如实报告，即使检查器返回 1。
  - transactions 含 ref、mode、boundRead、rollback、independentRead。附原生事务或专用连接依据、回滚前后读数及 seed 的并发结果。
  - revocation 含 ref、scopeDigest、control（revoked）、gate（closed，后台从未运行且门禁从未创建才可用 never-created）、readOnly（true）、revokedAtCall 和 readAtCall（同轮从 1 起的脱敏调用顺序，复读在后）。accessRevoked 记录撤权执行结果。只有独立只读复核满足 guards.mjs 的 closedAfterRevoke 才能记 durableRecheck=true。

### 离线复核

在原始解压目录运行。仅在取得两份原件后执行最后两条，保留所有输入及输出。合并校验版本、构建、范围、SDK、清单与证据冲突，在全新文件中保留双方阻塞项。不得混入旧版报告或执行回传代码。

```sh
node --experimental-sqlite verification/portability/combined/check.mjs --report audit.json
node --experimental-sqlite verification/portability/combined/check.mjs --report owner.json
node --experimental-sqlite verification/portability/combined/check.mjs --merge audit.json owner.json combined-host-results.json
node --experimental-sqlite verification/portability/combined/check.mjs --report combined-host-results.json
```

退出 0 仅表示完整数据一致，仍须人工核对附件、计量覆盖及真实宿主权限。2 表示部分结果，单份报告通常为 2。1 表示证据冲突、格式或文件错误。报告错误仅打印 INVALID 和出错环节，禁止把原始输入拼进错误提示。回传现有材料和检查输出，附实际两份清单、SDK 严格检查、隔离与权限证据、两次重开、计量范围、撤权复读和脱敏适配说明或源码。私人对话内返回，去掉实际身份、私有链接、密钥、素材、样本字节、原始异常及原始资源标识。本次不执行 B01–B16，不代替安装或交付验收。
