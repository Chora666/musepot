# MusePot v1.0.23 候选版 · 后台可行性专项实验

目标是验证六个服务端原件能否借助 Muse 的身份和存储适配，跨会话保存一组虚构项目、画布和附件。只做一次独立实验。此包不包含工作台安装入口，不能作为正式版本、B01–B16 回执或生产服务验收。

## 先核验原件

仅在用户明确允许本轮实验时执行。先在工作区核对用户提供的 ZIP 字节数、SHA-256、条目路径，无绝对路径、上行路径、链接和重名文件后解到新目录。以下命令从解压根目录运行，无需 npm 依赖。

```sh
node verification/portability/check.mjs
node --experimental-sqlite verification/portability/selftest.mjs
```

第一条校验包内清单，输出 manifestSha256 与七个服务端文件的签收基准。第二条使用 Node 22.5+、本机临时 SQLite 和模拟身份，仅能得到 offline-only。脚本自行清理本次临时库。自检断言不符就停止，缺少 Node SQLite 时单列环境限制，不能把本机结果填进宿主阶段。可用等价的 SHA-256 工具核对清单。

## 只在一个全新私人测试环境中接线

不得读取或复用已有空间、正式库、凭据、用户文件或真实业务服务。仅做后台，无用户入口、公开动作、通用 SQL 接口、交付、分享、自动更新、通知或卡片。禁止调用推理、生成、委托、回调、安装同步及交付。不能确认隐私、认证、独立存储或外部派发禁用时，停止相关操作并回传阻塞。不要通过换空间、多轮重建或替身数据规避限制。

1. 只有 manifest 中 host 为 true 的七份文件进服务端，保留目录、相对导入和字节。六份在 prototype/install 下，第七份是 verification/portability/probe.mjs。另加最薄的宿主接线文件。不要部署 selftest.mjs、check.mjs 或其模拟身份。构建前后分别从实际源文件树取清单。将源码树部署根记作 ROOT，在解压目录运行 `node verification/portability/check.mjs --tree ROOT`，或逐件核对长度和 SHA-256。无法检查构建后源码时说明缺口，另附打包入口与实际运行证据。
2. 宿主服务端导入 `{runtime,run}` 自 probe.mjs。先运行 `await runtime()`，保留各项布尔值。实际执行六模块导入、randomUUID、UTF-8 编解码、SHA-256、查询串和二进制解码。若不全为 true，先报告失败项，不继续写库。不得用 Node、浏览器或本地沙盒值代填。仅导入服务和同步模块，不调用实际服务或同步。
3. 验证本次测试目标和存储独立，测试代码不持有任何正式凭据。用宿主可信 viewer 核实所有者、私有目标、当前构建和版本。无身份、错目标、旧构建、非所有者或仅有同步权限均拒绝。记录各项实际可观察情况，区分真实 viewer 和 probe 内合成的调用者负例。若只能用构建常量，记录它与当前生效构建独立核对的途径。无可靠核对则停止写测。
4. 只在获准的独立空测试库初始化。先确认宿主提供原子事务接口，再用 seed 实测回滚。服务端为每一阶段构造下列上下文，不能接受客户端传入身份、权限、数据库、控制标志或任意操作。只允许已验证的测试所有者通过私有受控通道执行固定阶段。计数来自实际测试接线的派发边界或宿主计量，未知用 null，禁用派发不可只靠文字声明。

```js
// phase 由受保护的测试流程指定。以下字段均来自宿主可信侧。
const result = await run(phase, {
  scope, caller, store, privateTest, independentStorage, dispatchDisabled, dispatchCount
})
```

- scope 含非空字符串 user、target、build、version，version 为 1.0.23。caller 从已认证的独立测试身份构造，四项同 scope，verified 为 true，permission 为 business。三个环境标志均需要独立依据。dispatchCount 是无参函数，返回本轮累计外部派发数或相应 Promise。
- 正式 entryReady 始终为 false。probe 内部 tx.entryReady 仅映射隔离测试库中受保护的临时业务授权。只有 seed、resume、verify 三阶段且身份、范围与临时授权全部相符时为 true。禁止硬编码放行、修改正式门禁或发布可自行切换权限的动作。closed 和 seal 阶段拒绝所有业务动作，内部测试审计仅检查独立库计数。
- 授权必须可撤销。异常、中断、超时也要撤销并记录结果。不能确定已撤销时优先报告，不进行后续写入。

### 两种存储路径任选已证实的一种

**专用连接 SQLite**。从 records.mjs 导入 recordsDDL、sqliteStore。新测试库只执行一次 `await query(recordsDDL, [])`，每条专用连接创建一个 `sqliteStore(query, readGate)`。query(sql,args) 绑定占位参数，返回行对象数组，错误抛出。readGate(scope,query) 在同一事务读受保护测试授权，返回带四项身份与 entryReady 的实际记录或 null。不得照抄入参伪造记录。核对复合主键、json_extract、rowid、ON CONFLICT 更新和 BEGIN IMMEDIATE 至 COMMIT 或 ROLLBACK 全程同连接。

**宿主管理事务**。使用独立持久存储实现 `store.transaction(scope, async tx => ...)`。在事务内锁定当前范围、核对构建及门禁，完成时提交并返回回调值，抛错整体回滚。同目标并发串行化，不能仅靠进程内队列。tx 提供可信布尔值 entryReady，以及异步 get(kind,id)、list(kind,filter={})、put(kind,id,value)、remove(kind,id)。按用户和目标分库或分区，kind 和 id 共同唯一。get 缺失返回 null，支持数值 0 和 JSON 对象，list 按字段等值过滤并保留插入顺序，put 插入或按键更新，remove 删除对应键。不能把内存 Map、浏览器缓存或顺序多次写入当作数据库事务。

## 按顺序逐次调用

每个阶段单独获取可信身份并调用一次 run。每次保存完整原始返回值。ok=false、未观察到的派发数、构建变化或指纹变化均停止后续业务写入。失败也要撤销测试权限。严禁清库重跑来覆盖失败。

| 阶段 | 预期证据 |
| --- | --- |
| closed | 独立空库、测试授权关闭。读写及附件均为 403，计数不变。 |
| seed | 临时授权开启。身份负例拒绝。在实际写入项目和画布后注入一次异常，预期 500 且两行及修订均回滚。相同 expected 竞争写入只成功一次，另一项 409。只写入文件首块后停止。 |
| resume | 关闭上一会话，重开独立调用和持久库连接。读回项目与归属，旧修订 409，首块保留。缺块提交 409、错误摘要 422，均无可见文件。补齐后提交，修订升到 2。 |
| verify | 再次重开，验证同一项目、画布和文件，取回 131072 + 1 字节并校验两块和完整 SHA-256。 |
| seal | 先撤销测试业务授权。确认读写重新返回 403，计数不变。停止测试，关闭临时动作，不删除测试空间或证据。 |

checks 中计数数组依次是修订、项目、画布、上传会话、分块、可见文件数。seed、resume、verify 的 fingerprint 必须相同。附件为固定二进制样本，完整 SHA-256 为 cd8ecd98b225e906256c538b8d26dd1cb1912cf9db46a5d083035eefdb38df20。记录真实重开方式和间隔。单次调用内重建对象、内存模拟及同进程断开重连分别标注。脚本在服务端直接调用 businessAction，未覆盖客户端传输、跨进程竞争、平台配额上限或正式工作台重开。

## 回传到原私人对话

- 用 report-template.json 另存 host-results.json。environment 在实际宿主写测时填 muse-private-test，离线填 offline-only。manifestSha256 取自校验命令，buildAlias 与 storeAlias 用本次唯一代号。各 Evidence 字段用简短说明定位证据。phases 按顺序放原始 run 返回对象，不要粘贴离线自检。entryReady 记录对外入口，testAccessRevoked 记录临时授权撤销结果。未实测的字段保持 null，blocked 和 untested 分别列出阻塞与未测项。不得用零替代未知计数。
- 附两份原件清单、宿主探针原始输出、适配变更说明与可提供的脱敏适配源码、数据库路径与事务依据、两次重开证据、派发计量和关闭状态。目标、构建、存储各用稳定匿名代号。不含账号、真实 ID、密钥、私有链接或个人数据。
- 收齐五阶段才运行 `node verification/portability/check.mjs --report host-results.json`。此命令只检查格式、结果与本地基准一致性，不能证明宿主执行。部分结果直接返回，无需凑齐。分别给出宿主实测、本地自检、未测与失败。本轮不签收正式版，不执行 B01–B16。
