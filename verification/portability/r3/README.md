# MusePot v1.0.23 候选版 · R3 单行存储与媒体专项实验

本包只提供实验代码。收件、校验和运行离线自检不授权创建空间或启动写测。所有动作以当次用户消息的明确授权为限。不得处理已有空间和个人素材，不安装工作台，不分享、交付、发卡或自动更新。禁止真实生成、推理、委托、任务状态查询、回调、连接器、外部 API、密钥及付费。私有空间也可能在对话中显示 Space item。未获展示许可且不能保证不显示时，在创建前停止。

## 1. 离线复核

按私人消息核对文件名、字节数、SHA-256。拒绝绝对路径、上行路径、链接和重复文件。解至全新空目录。Node 22.5+，无依赖下载。以下命令从解压根运行。

```sh
node verification/portability/r3/check.mjs
node --experimental-sqlite verification/portability/r3/check.mjs --selftest
```

自检在本地临时目录使用 SQLite，每条 SQL 新建连接，禁止多语句及手动事务。它用虚构身份与模拟浏览器响应跑五个后台阶段共 104 项、四段媒体、重复提交、撤权和到期竞争。结果仅为 offline-only，不能填进宿主证据。运行环境不支持时记未测，不改原件。回传只附脱敏结果，禁止执行来源不明的接线代码。

## 2. 设计与承诺范围

- `r3/store.mjs` 实现固定样本的记录适配。读取唯一记录，创建私有副本，在副本上执行六个安装原件中的原业务操作。成功时用一次带条件的 UPDATE 提交，核对同一范围、存储序号、未撤销、未过期、应用尝试数为零。回调抛错时直接丢弃草稿。两个副本竞争，只允许一个改动生效，另一个返回 409，不重放。业务 revision 与存储 seq 分开，分块暂存和阶段记录也推进 seq。
- 全部实验状态正文限 UTF-8 512 KiB，含虚构项、分块与检查记录。每次读写整行。仅验证固定 131073 字节附件，不能推出真实项目容量、性能、通用跨表事务、B01–B16 或正式交付能力。无需 BEGIN、专用连接、batch 或 SQL JSON 函数。batch 的声明不单独构成证明。
- `r3/server.mjs` 使用一次性阶段占用。只有正在运行的 seed、resume、verify 持有对应临时能力，数据库里没有持久开启的业务门禁。正式入口始终关闭。每个业务操作独立原子提交，整轮中断可能留下此前成功的测试数据，不能把整轮称为一次事务。
- 媒体固定键 mp-r3-64.bin，仅允许一次随机 64 字节样本。Blob 与数据库无共同事务。必须确认测试键独占和私有同源访问。中断时可能残留已写样本，立即报告，不重写、不遍历、不擅自删除。若宿主不能保证键独占或要求跨存储原子性，禁用媒体分支。
- 测试页重开不等于进程重启。页面验证由所有者浏览器执行，回执不能独立证明客户端行为。保留真实重开和同源读回证据。模型版本、额度归属与可信回调一律未知。

## 3. 需要宿主先确认的最小接口

未获得独立构建和写测授权时只进行本节的静态判断。回传 SDK 声明位置、可用方法、具体缺口和脱敏适配草案。不要在现有空间试 SQL。

1. 需要一个受保护、唯一、独立的实验数据库。用宿主迁移部署 store.mjs 的 ddl 等价表。query(sql,args) 仅在服务端接受包内常量 SQL 和绑定参数数组，返回行对象数组。单条语句需独立自动提交，返回值须与本次写原子关联。核对绑定、INSERT SELECT ON CONFLICT DO NOTHING、UPDATE WHERE、RETURNING、SQLite strftime 秒及毫秒表达式和行大小。不能拿随后无条件查询模拟 RETURNING。启动按数据库时钟限制剩余有效期不超过 24 小时。受保护的固定到期时间取自服务端，不得每次请求顺延。
2. 禁止暴露原始 DB、任意 SQL、任意键、通用动作或外发方法。审计 inspect 只看原始方法形状，不能把拒绝桩当作能力。写测的外层适配只向 actions 传 slug、viewer、invocationId，另外传服务端可信配置、固定 query 和固定 Blob 包装。对所有可触达的 agent、inference、tool、executePrivileged 出口只提供 actions 返回的 restricted 拒绝方法，新增出口默认阻断。禁止原始 ctx 落入业务分支、全局网络、动态脚本、连接器和旁路。客户端只允许包内同源复读。提交路由表与宿主限制依据，不能确认覆盖就不启动。
3. 单次动作的 calibration 是独立内存计数 0 → 1。application 为同一实验受保护记录的持久计数。拒绝路径独立 UPDATE 先计数并撤权，再抛固定错误，草稿回滚不影响它。任何非零、读数未知或入库异常立即停止并报告；不得用静态扫描或审计零请求代填。不得在宿主主动触发禁止出口。平台用量另记未知。
4. 实际 SDK 编译时用 media/sdk-contract.ts 的 CheckSDK 对真实 ctx 做严格核型，禁止伪造类型。部署范围仅为 manifest 中 12 个 server 和 1 个 client 原件。保留相对路径与字节。签收和构建后各读取实际源码根一次，保留两份独立输出。

```sh
node verification/portability/r3/check.mjs --tree 实际源码根
```

## 4. 授权后的固定接线

另获授权才可在一个全新隔离目标使用。以下是包内契约，不是 SDK 原生方法。缺项不伪造、不放宽。只允许本人通过宿主认证的 local 所有者页面启动。不得模拟 viewer、用访问者填写预期身份或代点。刷新只观察。构建审计无 viewer 时只调用 inspect，禁止创建控制行。

- c 由服务端锁定。owner 为目标独立确认的所有者，target 为 slug。run、build、storage 为本次实验、实际生效构建和 DB 与 Blob 隔离范围的标识。高熵 salt 至少 32 字符，buildAlias 用 B 加 2–4 位数字。sdkVersion 为实际三段版本，manifestSha256 取自校验，expiresAt 为固定毫秒时间。backend、media 是预先确定的分支布尔值，至少开启一个。审计与所有者从可信端独立取值计算相同范围摘要，标识和盐不导出。范围变更须停止，不可沿用旧实验。
- entryReady 必为 false。ownerVerified、isolated、buildVerified、dispatchCovered、casVerified 只在第 3 节对应身份、隔离、真实构建、出口覆盖、单语句契约确有依据时设 true。casVerified 表示静态契约已核对，启动时仍须通过实际空记录校准。media 还需 exclusiveKey 与 privateSameOrigin。approved 只来自用户本次授权，与写测动作的明确启动分开。禁止整组写死为放行常量。
- `await inspect(ctx,c)` 返回 audit.json。真实方法存在性与 simulation 分开。每次动作从当前上下文重新创建 `const api = await actions(identityCtx,c,query,blobs)`。blobs 仅接收上述固定键，head 返回实际长度，只有确认不存在才返回 null。put 接收键、字节和类型选项，getUrl 只返回私有同源地址。禁止保留或导出地址、挑战值、用户标识或原始错误。
- 仅在所有者点击后 `await api.start()` 一次。插入空行，校准一次条件更新、同版本重放拒绝及独立读回。seq 未达到 2 时不能运行任何业务或媒体阶段。若驱动结果不明，禁止重试或另建空间。所有者可随时 `await api.stop()`。崩溃后不续跑未完成阶段，恢复时先只读检查再结束授权。到期由 SQL 在每次提交时拒绝，到期本身不自动写撤权时间。不得把超时当作已复读撤权。
- 所有者明确触发下表各轮。每个阶段为固定私有动作，顺序由 plan 决定。仅跳过启动前已明确禁用的分支，部分结果不能填整包通过。第一、二轮后分别关闭并重新打开同一页面，保存日期及脱敏重开证据。禁止以页面刷新自动启动、补发或重试。

| 轮次 | 后台 api.backend 的固定阶段 | 媒体 |
| --- | --- | --- |
| 1 | closed、seed | serverPut → browserVerifyPut |
| 2 | resume | serverReopen → browserVerifyReopen |
| 3 | verify、seal | 无。仅媒体时第 2 轮结束 |

服务端用 `api.media('serverPut')` 或 `api.media('serverReopen')` 返回临时 challenge 和 receipt。浏览器只向 combined/client.mjs 的 verifySample 传 receipt，验证同源、64 字节及摘要。将其返回值与 challenge 送回对应固定动作，由服务端调用 `api.browser('browserVerifyPut',challenge,verified)` 或 browserVerifyReopen。浏览器失败传 null，禁止传任意异常文本。成功和失败均只允许一次。服务端存放或查询成功时只完成相应服务端记录。错误阶段不推进，迟到或重复不得覆盖首个结论。

最后一步与撤权同一条 SQL 完成。中断时停止后续步骤，仍可通过 stop 关闭。写入失败或状态不明时保留首错，停下并核对，不得重新授权。外层适配捕获未知异常只展示固定原因码。调用 `await api.report()` 取得 owner.json，须在另一次无写入调用中复读首次撤权、门禁状态、计数与范围。独立复读只证明该存储行，不证明平台持久重启。

## 5. 报告复核

evidence-template.json 另存 evidence.json。received 和 built 放两次真实 --tree 完整输出。其余证据引用私有脱敏附件位置，编号为 E 加 2–4 位数字，未知留 null。分别附核型、身份与范围、存储隔离、计量覆盖、条件更新、重开、媒体、撤权的实际依据。spaceItem 填 visible、absent 或 unknown，未观察勿填 absent。单独说明展示授权、主动发送、分享与交付。blocked 可用 identity、sdk、storage、dispatch、cas、size、expiry、revocation、media、reopen、interrupted、display、scope、inventory、backend、browser、authorization。另附脱敏说明。不可导出原始日志、异常、私有链接和数据库正文。

```sh
node --experimental-sqlite verification/portability/r3/check.mjs --merge audit.json owner.json evidence.json combined-host-results.json
node --experimental-sqlite verification/portability/r3/check.mjs --report combined-host-results.json
```

缺一侧时用单个减号替代该文件名，至少一侧存在。合并仅写新文件，不能覆盖输入。0 只表示完整数据一致，仍需独立审核实际宿主证据。2 表示部分结果或展示待核。1 表示冲突、格式或文件错误。所有情况保留原始输出和退出码，不用离线结果填报。
