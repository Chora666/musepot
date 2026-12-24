# MusePot v1.0.23 候选版 · 媒体 SDK 零生成实验

只在用户发出本轮专项授权后执行。只建一个私有、无侧栏、无分享、无自动更新的临时空间。全程 entryReady=false，禁止业务入口、正式安装、交付、发卡和真实服务派发。与后台专项包相互独立。不读取或修改任何旧空间，不查询用户素材、历史任务或个人用量。生成、委托、任务状态查询、回调传输、外部 API、计费和密钥操作全部禁用。平台若要求真实服务、额外付费或扩大权限，停在该步骤。

## 1. 离线核验

在工作区核对用户提供的 ZIP 大小和 SHA-256。拒绝绝对路径、上行路径、链接和重名条目。解压至空目录，使用 Node 22.5+，无须安装依赖。从解压根运行

```sh
node verification/portability/media/check.mjs
node --test verification/portability/media/selftest.mjs
```

保留完整输出。清单中只有 host=true 的三个原件交给同一构建器，保持相对路径。services.mjs 是候选版服务模块，probe.mjs 仅用于私有测试服务端，sdk-contract.ts 只做类型检查。check 与 selftest 不进入空间。签收和构建后各核对三个源码文件路径、字节数、SHA-256。若可取回实际源码树，在工作区运行 `node verification/portability/media/check.mjs --tree 实际源码根目录`。无法独立读取就说明限制，勿把包内清单当成构建后证明。

## 2. 类型与运行时分开记录

在宿主接线文件中导入 `import type {CheckSDK} from './verification/portability/media/sdk-contract'`，按接线文件位置调整路径。在具有实际 SDK 上下文类型的 action 里加入

```ts
const checked: CheckSDK<typeof ctx> = true
void checked
```

严格模式编译。报告实际解析的 SDK 版本、类型来源、诊断及与 0.21.1 的差异。不要自行补声明、使用 any、强转、忽略诊断或用测试类型代替 SDK。这里只检查最低结构兼容性。另核实 key 含义、媒体模型/参考输入/额度是否有字段、任务状态持久性和身份来源。类型不符保留差异并停止该构建的写测。未能运行类型检查时记 null。

## 3. 只接一个临时所有者测试入口

只在新空间私有服务端从原件导入 `run`。用当前所有者页面的真实 SDK ctx 调用 `await run(phase, ctx, host)`。不允许对外暴露任意方法、参数、文件键、调用者身份或可调的开关。服务端以独立可信配置绑定本轮空间、所有者、构建和测试存储，校验构建不变与授权有效。若宿主不提供可信来源，报告阻塞。不要用请求参数、当前 viewer 自行回填预期所有者或伪造缺失字段。

host 是本包约定的服务端适配对象，字段如下。

- slug、owner 是可信的预期空间与所有者。ctx.slug、ctx.viewer 的 authenticated、isOwner、spaceSlug、userId、ownerUserId 必须匹配。仅接受本人，delegate 和 onBehalfOf 不得表示代行。若真实结构不同，返回脱敏类型差异。
- privateTest、enabled、entryReady、isolatedStore 来自真实隔离配置、临时权限和门禁。正式入口始终关闭。仅小范围测试授权可开。
- dispatchCount() 返回本实验累计的真实媒体与委托等外部派发尝试数。可由禁用外部调用的统一边界计数器提供，记录覆盖范围与证据。读取方法的存在性和测试 Blob 读写不计为生成。平台计量不可见时单列未知。禁止使用固定零、内存演练计数或假定整个账号零消耗。无可靠计数或非零即停。
- read(key) 从此空间独立 ctx.blobs 读回 Uint8Array，只有确认键不存在才能返回 null。create(key, bytes) 仅向此空间的空测试键新建一次 application/octet-stream，禁止覆盖。按真实 SDK 文档适配，不能假设方法名或使用内存替身。如无原子新建，必须可证测试动作串行且唯一写入。仅允许固定键 musepot-media-probe-v1.bin 和 64 字节样本，禁止列举或删除其他内容。
- 路由与回调演练只使用包内虚构数据。probe 不调用 generate_media、spawnTask、status，也不注册真实回调。不得把任何真实 SDK 方法接入 fixture。无需推理或生成权限。

## 4. 分三次调用，最后撤权

1. inspect。检查真实方法的存在性及 blobs 对象是否存在。另运行内存演练，文生图组参后截停，带参考图不得降级，视频三分支隔离不足拒绝，缺可信回写拒绝，未验证调用方、错任务、错项目、旧修订均零写入。仅虚构的有效回调重放时内存总写一次。fixture 中的授权与门禁均为模拟，与空间入口无关。
2. put。只有身份、隔离、入口关闭、计数和原件均核实后才写。通过真实 Blob 适配器写入一次随机样本并立即复读，保存长度与摘要。若媒体接口缺失，可单独记录独立的 Blob 实验，缺失项目不得记通过。
3. reopen。关闭测试页面及上一次调用，在同构建重新打开所有者页面，独立获取 ctx 和新存储句柄。只读同一键。比对两次 64 字节的 SHA-256，记录如何重开和间隔。不能在一次调用中连续模拟重开。若无法证实跨进程或重启，不得声称已验证。
4. 无论完成、失败或中断，立即撤销临时测试授权，核查关闭状态和最终计数。不能关闭时明确报告。不得清库、重建、补跑覆盖失败。保留私有样本待用户决定。

## 5. 回传材料

从 report-template.json 另存 media-host-results.json。实际宿主环境填 muse-private-test，离线填 offline-only。manifestSha256 取自 check 输出。填写匿名构建和存储代号、实际 SDK 版本、严格编译结果、权限与证据说明。phases 按顺序逐条放原始 run 返回对象。未知保留 null，失败写明阶段和首个阻塞。保留未测列表。generatedModel、quotaAttribution、trustedHostCallback 均维持 null。仅三阶段完成且无阻塞时运行

```sh
node verification/portability/media/check.mjs --report media-host-results.json
```

它只检查完整报告与离线预期是否一致，不能验证来源。缺项或返回 false 如实保留并交回，勿改数值。另交两份实际清单、类型检查与运行输出、脱敏接线源码或差异说明、存储重开与撤权证据。仅回私人对话。去掉真实账号、ID、私有 URL、密钥、个人资料和二进制内容。区分声明、真实宿主、模拟、未知。不得据此宣称二代模型、用户额度、真实生成、可信回调或整个安装通过。
