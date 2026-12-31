# 数据模型

MP-052。手动上传的视频沿用 canvas_nodes.data.file 存原件 ID，在同文件的 data.refs 条目中用 poster 指向 JPEG 文件。已有无封面卡片可按 fileHash 匹配成功且原件可用的候选，仅取封面，不复制候选、不迁移旧数据。

MP-075、094。私人画布副本保留输入快照和上传文件引用，不继承任务、错误、历史绑定及上游连线。双块传输沿用原 _uploads、_parts 和 mp_transfer_parts，存储格式不变。仅在整组回执通过后计入进度。

MP-094。智能体明确回报无产物的失败时，在同一快照更新原 gen_tasks 的 status=failed、error（model_overloaded、quota_exceeded、generation_timeout 或 generation_failed）和 updated_at，清空 input 与 outputKey，移除同号 _agent。保留节点、历史文件与候选，无新增表。无明确回执的旧任务保留原状态。首次发文件前报告 return_failed 时，仅在 _agent 标记 returnFailed 并清除票据和参考授权，保留原任务与输入。中断分片的回传提示在查询时判断，不改写分片或任务。

MP-094。私人 _agent 保存有序 parts 私有对象元数据与整件大小、摘要。补回记录 recovery 固定原件清单，取代已过期的授权。跨构建的过期空清单只供所有者再次确认同一摘要，不沿用旧时限。成功后清除收件记录，takes.stage 保留「原片补回 · 所有者确认」。不新增表。中断暂存的私有对象可能留存，不扫描或删除用户文件。

私人对话的 messages.refs[].images 可选，记录该引用在当前消息中的图片序号，从 1 起，按文件编号去重。缩略图只用于当次推理，不写入消息或队列。不迁移旧消息，不重发历史图片。对话创建图片卡的自动文字连线用 reference.contextOnly 标记剧本来源。手动连线和旧连线维持原行为。

私人安装沿用 messages.refs、reply、applied。upload 快照含文件 ID、名称、MIME、大小、摘要、摘录与截断标记，二进制留在文件存储。reply.plan 保存 kind、title、content、canvasId、projectId 及可选 aspect、seconds。applied.plan 指向应用后的节点。确认时节点、连线和标记一起提交。媒体任务沿用画布记录。旧回复没有 plan 时只展示历史。三表和备份格式不变。

MP-071、073、096。私人首装三表及账本格式不变。升级用服务端配置 upgrades 保存首次安装起的版本和构建序列，首项与原所有者、空间、原自检时刻共同校验存储键和账本。RPC 仍核对当前版本、构建和原账本摘要。只返回历史版本号。私人模式与平台验收互斥。仅 state=private 且 delivery 为空的所有者行允许在 service_receipt 中保存 release-v1 记录，包含开关、上次尝试与成功时间、核实版本、在途标识摘要及失败标记。只接受空值或已识别的记录，按原值、作用域和账本条件更新。关闭时清除这条提醒记录。关闭期间主动手查会留下关闭状态及最近查询结果。平台验收回执不改，业务 seq、正文、分片和安装账本不参与设置写入。SDK 的 hatch_refresh_status 由 SDK 在查询时维护，首装迁移不创建它。

MP-095、040、052。断点仅保存于当前视频输出弹窗的内存，按文件 ID 区分，含播放秒数与手动暂停意图。经过校验的分片只在当次读取与原有受限缓存内复用。没有新增表、持久字段、浏览器持久缓存或业务写入。

MP-040、052、095。临时播放地址、音视频队列与 media · playing 耗时仅驻留页面。播放进度不能代替整件摘要或持久化成功回执。

MP-095。读取记录的 focus 行仅在页面内存保留结果码和耗时。returned 表示焦点归还，ignored 表示未观察到移出，blocked 表示请求异常，lost 表示未确认归还。均不代表宿主连接状态，不写入项目、账本或回执。

MP-040、052、095。文件元数据中的可选 bulk 标志仅声明当前读取支持按组查询。私人读取可选 maxGroup=8，沿用 group=4 以兼容旧端。封面替代图只取自同一候选的 spec.refs，不写回旧文件。服务端先按同一快照核准每个片号，再用当前 scope 和组内存储摘要查询，按原序展开重复摘要。分片进度、当前并发数和取片组大小仅属于页面状态，不写入记录。旧文件、数据库结构、已安装标签和导出格式不变。

MP-095。私人工作台纯恢复已有画布时仅在本页更新视口与选区，保留服务端已有的项目位置、画布视口和业务修订。主动缩放后按原流程保存。

MP-040、095。单次分组读取使用同一份已授权的工作台快照，逐片核对文件与片号。浏览器按文件号、摘要、类型、字节数关联在途读取和已核片。续读前重新读取所有者可访问的元数据，完成后核对整件摘要。该内存缓存不写入草稿、业务快照或迁移包，不增加表。

MP-005、095 连接状态与最近读取记录只在内存保留。连接检查只读业务修订。私人编辑有未同步内容时，将表、记录号、基线与修改值加密暂存在本标签页的 sessionStorage，覆盖内嵌工作台随外层页面刷新的情形。存储键和 AES-GCM 密钥按用途分别从已核实的安装账本摘要派生，写入时更换随机 IV，只采用最新一次暂存结果。此设计用于区分安装，不能对持有同一账本摘要的人保密。只恢复同一安装的草稿并提示核对，禁止恢复后自动提交。保存完成或主动放弃后移除对应草稿。浏览器限制、关闭标签页或暂存未完成时无法保证恢复，不用共享 localStorage 保存私人草稿。

MP-093、094 续传复用 _uploads.received 和 _parts，不改表。客户端按文件会话核对已确认片号，候选按原任务号核对。视频解码后先保留封面在内存，待原片保存成功再上传封面。

MP-094 在私人快照内以 _agent 加任务号保存构建、票据摘要、有效期、宿主任务号与暂存回执。较大参考在 _agent.sources 另存顺序、原件号、摘要和独立只读票据摘要，回传时移除。原票据仅送受托智能体，领取后清除票据摘要。claim 标识本次占位，已确认文件不存在时才可能持久化一次续传摘要 retry，绑定原票据及来源摘要，续投时消耗。结果节点和项目写入仍要求所有者。完成时同一事务移除 _agent。未完成任务不能迁移。无新增 SQL 表。 暂存导回在 takes.stage 保留「暂存导回 · 平台未确认」，succeeded 仅表示已保存候选。

图像结果使用原字节的 SHA-256。若中断在文件与候选之间，重开可复用同任务、同摘要、同大小和类型的文件。旧任务缺少 result_node_ids 时完成记录补为空列表，候选仍绑定原节点。

私人画布使用 gen_tasks 的唯一任务号保存节点、输入快照、来源与一次领取状态 running。支持 head 时在快照增加可选 outputKey，无需迁移。回执仅留 blobKey、类型、字节数和可用的摘要。没有回执或原键的有效元数据时保留未知，禁止重派。导回时在同次条件写入中创建同号 done 候选，并把任务改为 succeeded、清除重复输入、键与回执。旧候选保留。

一键私人安装复用 mp_owner_check、mp_installation 和原有条件更新，不新增迁移。项目与手动候选可由空间客户端为单次新建指定 16 位小写十六进制 ID，服务端拒绝已占用含回收的 ID。旧客户端仍由服务端生成 ID。只读复核要求工作台修订恰好加一，且同一行的 ID 和关键业务字段相符。文件沿用上传 ID 和 SHA-256。

Hatch 安装页仅追加服务端构建标签和脱敏服务分类。awaitingSync 是空表的只读提示，不能作为账本阶段写入。syncReport 复读和校验既有 ledger，不新增表或迁移。

Hatch 同版快照 musepot-workspace-1 保存 version、source、destination、seq 和原始 body。普通 body 为 UTF-8，最多 512 KiB，单附件最多 192 KiB。保留业务表、回收站、修订、编号计数和已发布的附件分片，逐片与整件校验。未结束的上传或运行任务须先处理。v1.0.36 新装的 mp_transfer_parts 按 scope、digest 存放不可变 base64，索引中的 stored 引用仅可由服务端生成。旧格式在分片模式的传输正文上限为 2 MiB。musepot-workspace-2 的 body 上限 512 KiB，stored 值为外置分片 base64 文本的 SHA-256，sha 为分片字节的摘要，文件按索引复算 sha256。图片和视频单件上限 64 MiB。含 `_media.blobs` 的工作台暂不支持跨空间迁移，导入返回 409，原空间不变。目标存储序号从 0 变为 1，业务 revision 原样保留。安装账本、服务回执、入口状态与授权均留在各自空间。见[迁移流程](space-install.md#同版私人工作台迁移)。

新装 Hatch 的 mp_installation 另有 attempts、calibration（整数，初始 0）和 service_receipt（可空文本）。验收层以当前快照序号和未到期的活动状态为条件，只允许一次校准和一次回执落库。封存后只读。只保留虚构参数的摘要与计数，不落原参数、密钥或原始错误。旧安装不重放建表。

空间适配按 [私有动作约定](space-install.md) 保留原数据模型。工作台 revision 是动作层的并发令牌，独立于行版本、备份格式和交接版本。业务写入按 expected 原子比对，过期或失败不得改变业务数据。临时块按私有用户和目标隔离，校验通过才发布。

MP-070 的 services 和 partialApproval 仅属于私有安装报告。服务接线和真实调用授权分列，受限交付确认只适用于当前目标与构建，不授予任何生产用量。报告不随作品、备份或版本升级迁移。

数据库专项 R5 只占用隔离实验表的一行。scope 绑定目标、所有者与临时公钥摘要。私钥在页面内存中生成且不可导出，RPC 仅传公钥和限定操作的签名，报告排除二者。单行撤权不证明跨表事务。

MP-084 的[交付状态](space-install.md#首装入口mp-084)由宿主按用户、目标和构建隔离保存，不写入项目、草稿或用户备份，不改变工作台 revision。

使用独立进度同步时，按 user、target、job、build、version 隔离存放 seq、hash、phase 和裁剪后的 report。首次 seq 为 1，与事件条数无关。交付复核与用户授权分别绑定当前 seq、hash 和受限清单。仅可信安装者可追加，私有证据引用不下发。交付状态另存，放行后停止同步。委托按原 request_id 持久化 [回调映射](generation-api.md#服务端绑定)，任务状态和结果在同一事务提交。

MP-089 的 preparation/ 只存放在执行电脑本次私有报告旁，主代理独写 plan.json。MUSE-REPORT.json 的 I1 记录策略，progress 保留十步实际证据，回退后沿用同一账本。子任务回执与传输临时文件不写入项目表、用户备份、正式工作台或发布包。见 [安装契约](../HANDOFF.md#安装加速与回退--mp-089)。

结构 2 增加可空的 files.sha256 与 takes.checkpoint。旧行无摘要保持可读，备份时按原件计算。新文件按字节、类型和摘要核实后可引用已有物理文件，保留独立 ID 与名称。软删除不清理共享原件，后续物理回收前必须核对在用记录、历史和回收站。事务回滚只清理本次新建的文件。ZIP 流式计算摘要，JSON 与 ZIP 合并均检查同 ID 冲突。格式 1 继续兼容旧备份。导入结果不覆盖当前编辑，匹配历史失败任务时保留同源、同选项的实测秒数及交付记录。

checkpoint 记录最后已核实的 stage、at 和 artifacts（任务内不透明素材编号）。中断待核对不抹除，未知结果不重发。备份导入没有原执行者，不凭编号自动接管。连线依赖按已显示结果的 spec.refs 中 sourceId、文字、文件和版本重算，不写回连线，循环只访问一次。

takes.actual_seconds 为 MP4 视频流实测秒数。spec.seconds 只记目标。旧行空值不从目标回填。长视频制作前保存 expected（seconds、targetFrames、fps、version、requiredEvents），沿用 options 里的模式与优化开关。恢复时核对冻结值与交付文件，资料缺失不得放行。仅在宿主私有存储保留授权和原生任务映射，禁止把凭据放进任务或导出包。

业务列和默认值由 [records.mjs](../prototype/install/records.mjs) 提供，前后端行类型见 [model.ts](../prototype/shared/model.ts)。本机原型启动时按列建表，新增字段自动 `ALTER TABLE` 补列。

[空间业务模块](space-install.md#可移植后台)保持相同行字段，使用独立的宿主存储。SQLite 适配把工作台键、表名和记录 ID 作为联合主键，每行单独保存为 JSON。工作台键绑定可信用户和目标，事务内另核当前构建及版本。升级同一工作台沿用数据，禁止在新构建中绕过迁移。空间数据与本机 SQLite 文件不可直接互换。

`_meta` 的 revision 和 counter 分别保存业务修订和快速建档序号。`_trash` 只记录本次回收的关联项，恢复时先还原端点再还原边。文件上传用 `_uploads` 保存描述与已验证索引，`_parts` 按文件 ID 和块序号保存字节与摘要。提交成功后文件行指向同 ID 的不可变分块，Markdown 导入成功即清理临时块。仅清理过期未提交的上传，不能按会话消失删除已发布分块。24 小时没有新分片的上传会话视为过期，在下次开始上传或清理时移除。

MP-097。启用分片表的私人空间用 `_media` 代替逐片的 `_parts`，每个文件一条。图片等为 `{id,parts}`，parts 依次是 mp_transfer_parts 中 base64 文本的 SHA-256。视频为 `{id,piece,blobs}`，piece 是分片字节数，blobs 依次是文件库的键 key 与分片字节摘要 sha。手动上传的视频每片 1 MiB，键以 `mp-file-` 开头。委托回传的视频沿用原键和 4 MiB 分片。已有的 `_parts` 不改写，照常读取。永久删除先移除记录，再按剩余记录计算仍被引用的字节，只删无人引用的部分。进行中的上传和委托所属的字节受保护。中途失败时记录已移除，残留可再次清理。`_uploads`、`_parts`、`_media` 不得通过通用表路由读取。

每张表都有：`id TEXT PK`、`created_at`、`updated_at`（毫秒时间戳）、`deleted_at`（软删除；撤销时清空）。`json` 列存 JSON 字符串，`bool` 列存 0/1。

Hatch 小型存储使用 prototype/install/hatch/schema.sql。mp_owner_check 保留单例 id=1、作用域 scope 和数据库生成的 checked_at（Unix 秒），另存一次性试用的 trial_until、trial_sealed（Unix 秒）、trial_seq 与 trial_body。原有两表不能直接套用新结构。仅新装产品可在正式账本为空时由已授权操作者使用所有者会话确认写入一次。ownerInstall 在单独确认时核对该记录及时间，在 locked 的 mp_installation.ledger 写 origin=owner、checkedAt、startedAt、confirmedAt 和两笔固定事件，使用数据库秒钟与上一笔摘要。后续可信安装者追加保留 progress 前缀，替换起始元数据。readId 是本次读取调用号的 SHA-256，不持久化。服务候选每次读回时重新检测。mp_installation 的 scope 隔离用户、版本、目标和构建；ledger.seq 为安装序号，seq 为业务快照序号，body 内 revision 为业务修订。交付摘要与状态同一语句更新。升级不可直接复用旧范围，先备份和验证恢复。

试用只允许在全新私有副本的锁定账本第 2 笔后开启，要求正式业务为空、服务未派发。数据库时钟限制 3600 秒。每次业务读写在 SQL 内核对所属范围、自检时间、锁定账本原文、未到期且未封存，写入同时比对 trial_seq。永久封存只写 trial_sealed，试用数据不并入正式行。

v1.0.36 只在全新空库执行三表结构。privateOnOpen 为新空间服务端构建配置，非持久化授权字段。仅在匹配的真实所有者、空安装表、空自检表和空分片表下返回。重开以持久化 private 状态及第二笔账本为准，不依赖浏览器缓存。旧两表不原地升级。超过 192 KiB 的获准媒体按 128 KiB 切分，正文保留分片引用，提交前逐片复核。mp_installation.state 的 private 状态要求 delivery 为空，ledger 保留原所有者两笔，外层 seq 和 body 保存私人修订与正文。trial_body 及 trial_seq 独立。私人安装与试用启动、平台同步竞争同一 locked 前置条件。不得将 private 改为 ready，不能把私人内容当成空库或正式迁移来源。

v1.0.36 新装在 mp_installation.delivery 保存受保护的交付决定，仅含 build、seq、hash、partialApproved。这里的 seq 与 hash 属于安装账本，业务修订仍使用外层 seq。服务端从账本复算摘要、十步结果和受限状态。字段缺失、旧格式、摘要或构建不符时拒绝读取正式数据及使用服务。旧空间不做就地迁移，不覆盖既有决定。

## 项目归属图

先认稳定 ID，再看名称。下图表示归属。物理目录由宿主管理。末尾的七个 ZIP 目录只用于交接。

```text
工作空间
├─ 系列 series（可选） → 公共设定 bible_entries
├─ 项目 projects（每部作品一个 project_id，可选 series_id）
│  ├─ 资料  overview、项目设定、项目专属灵感、灵感引用与备注
│  ├─ 写作  story、story_versions、outline_nodes、script_elements
│  ├─ 分镜  shots（按 sort，场景关联用 outline_id）
│  ├─ 画布  canvases（零到多张）
│  │  ├─ 节点 canvas_nodes（含文字、生成参数、剪辑草稿和版本）
│  │  └─ 连线 canvas_edges（同一 canvas_id，from_id → to_id）
│  └─ 接续  resume（位置、视口和选中项）
├─ 共享资料  全局灵感 ideas、素材条目 assets、原件 files
├─ 旧独立画布  project_id 为空，用户明确归属前不并入任何项目
└─ 侧栏会话  conversations、messages（跨项目，整段聊天禁止随片导出）
```

- **归属**　先用 project_id 找分镜和画布，再用 canvas_id 找节点和连线。项目名、画布名、镜号、素材名都可以重复或变化，不参与定位。项目设定用 owner_type 和 owner_id 分清系列与单片。
- **引用**　分镜和生成卡可以指向同一份 takes 版本。沿 shot_id、node_id 和 output_id 追踪归属，shot.chosen 指向采用版。画布分镜组以 canvas_group 对照原镜头。画布边只表达输入关系，断线不删除上游卡。剪辑草稿、来源、顺序、历史和成片见节点 data。任务状态只记一次。
- **共享**　系列设定通过 series_id 继承。灵感引用用 project_ideas，项目私有灵感用 scope_project_id。封面、声音、生成结果、预览与素材条目引用 files.id。同一个文件不会使两个项目互相可见。导出只沿本片的明确引用取原件，禁止按文件反向扩展到其他条目。
- **改动边界**　改名只改标题。归档保留关联。回收项目只处理本片从属内容，不级联删除系列、其他项目和共享原件。恢复按原 ID，缺失来源先标记，不能按同名项目猜测。新建空间或升级后，按 W9、W11 在隔离副本验证。

## MusePot 对接

当前原型字段见 prototype/shared/model.ts、studio.ts。takes 保存普通与长视频候选、输入快照、options、stage 和交付摘要 delivery，旧行新增列留空。侧栏对话确认的任务另记 chat_id（来源回复），node_id 先为空，成片上画布时才挂到新卡；撤销上画布不清 node_id，从回收站恢复卡即恢复成片。shot.chosen 表示已采用版本。画布按稳定来源关联素材，引用保留文件、媒体类型、用途、顺序及版本。每次确认只新增一条任务，内部规划与制作共用同一 id。画布 data.autoLongVideo 和分镜 studio.autoLongVideo 只记自动时长下的开关偏好，缺省视为开；固定时长由秒数决定，改秒数或切图片即删除该偏好。旧字段 data.longVideo 不再读取。画布 data.skipReferences 表示「无参考」，只影响本次生成输入，保留连线和原稿。shots.canvas_group 记录分镜组 {canvas_id,node_ids,output?}，shots.title 为组名，takes.from_shot 标记由分镜发起的任务。旧首尾帧连线 kind=first/last 和引用 role 保留在库中，读取时按普通参考处理。快速生成开关仅本次使用。确认时再选模式。自动规划的 durationMode=auto，目标秒数与帧数初始为空，生产前冻结规划依据 durationReason、实际目标与用量，保留自动来源。工作台私有保存冻结快照、授权与审片证据，浏览器不得提供授权或审片结论。delivery 保存 seconds、frames、sha256、version、revision。成片校验通过才切换下游，失败保留前版。恢复前核对原生任务与调用记录，状态不明不得重发。

### 首页继续创作（MP-007）

沿用项目最近打开时间与接续记录，不新增表。只读 `GET /api/projects/:id/previews`，宿主可等效实现。只查本项目有效画布节点的图片、有效分镜与节点已完成版本的图片或视频静帧、本项目设定图片。排除回收、归档、其他项目和全局未引用素材。按文件 ID 去重，按入库时间倒序，同刻按入库顺序倒序，至多返回四个图片 ID。移动节点不改变排序。封面可补位，加载失败移除对应帧。横幅只展示最后打开的未归档项目。进入项目首页或项目画布列表时通过 position 仅更新 last_opened_at，不覆盖 resume 和 updated_at；工作台展示横幅不写入。手机只显示最新一张，其他设备按宽度拼图。

### 项目层级与镜头参数（F14、F15）

沿用结构 2。原型 POST /api/projects/quick-create 只需 lang，兼容旧版非空 title。未指定标题时使用工作空间内递增序号，中文项目1、项目2，英文 Project 1、Project 2。跳过重名（含归档、回收站）。本地计数器 quick_project_counter 与建档同事务，项目改名不回收编号。计数器是本地分配状态，跨空间恢复后从可用名称开始。首张画布独立命名为画布1（英文 Canvas 1）。在同一事务新增 projects 及一条 canvases，project_id 指向新项目，成功返回画布记录。宿主可采用等效的原子写入或可恢复流程。已有独立画布保留空归属。项目首页和画布列表不覆盖 resume。仅查看项目时不执行发送动作。

素材库聚合 ideas 和 assets，灵感沿用自身标识与项目可见范围。附件按 files.mime 判别媒体类型，用途仍取 assets.kind。筛选不复制记录。高级选项的展开状态只影响界面，不向 shots 写空值，不清空 sound_asset_ids 或自定义提示词。

### 预览入库（F13）

素材库属于当前工作空间。每次保存复用对应版本的 files.id，写 assets.kind=reference 与 files=[原件 ID]。同一原件已在任一有效参考条目的附件内时复用该条目。备份包含条目和原件，恢复后按新的文件映射继续引用。源卡和素材各自软删除，回收原件前检查所有引用。宿主需落实空间隔离和持久化，物理目录由宿主管理。

### 分镜参考（F12）

`shots.studio.mode` 缺省智能。指定模式读取 `links[{id,uses,fixed?}]`，固定版本须属于同项目的来源镜头。旧智能手选仍保留在 links，旧 excluded 仅在智能分析中过滤。独立模式不读取以上两组。三种模式均保留本镜 materials。自动结果按目标和输入资料摘要短期缓存，不写入手动列表。已确认的 `takes.spec.refs` 保存本次来源、用途、可选的 reason、版本、文字和媒体引用。切换模式、重算或移除本次参考都不改历史。无需迁移。

## 实体

视频续写只为新候选写入 spec.previous，含来源 take 与 file 两个原 ID，spec.seconds 是新增秒数，actual_seconds 是组合版时长。迁移分别重映射任务与文件，原片不覆盖，采用和撤销继续复用版本机制。旧 options 和 delivery 保留可读。下列旧分段记录只用于回看与旧任务恢复。


工作台在私有服务端按版本保存已校验的清单、共同规则、自动定时规则与两套模式正文，升级整体切换，已确认任务保留旧版。长视频任务需要在宿主保存请求唯一标识、来源与版本、规则版本及实际附带的各份摘要、冻结输入与授权上限、实际占用、阶段记录、剪辑修订、审片证据和成片引用。按请求去重，重开只读，回调重复不新增版本。详见 [skills/README.md](../skills/README.md)。一镜到底按检查项保存私有记录。LV12 按调用与修订分别保存独立候选清单、入选标识、逐行算式及取舍、源版本、参考帧、实际拟留区间及后续主拍逐次上限与预计损耗。LV13 保存提示原文、字节数、摘要、实际图文版本顺序、用途与回执可见范围。LV14 保存剪辑修订、成片哈希、段内与段间源区间、每处原片及成片实播、全片观看与试听结论。LV15 分轨保存同版音画源区间、采样与时间基、首尾偏移、事件与试听证据、底声跨接意图及判定。按音画切点并集拆分，改剪后重建。离线参考工具的 checkTakeBudget 按交付帧率计算已核实前缀和剩余主拍的硬缺口与净缺口，takeBudgetReady 将工作台候选 candidates（id、referenceFrame、ranges、future、continuous）与同一 revision 和 selected 下的 rows 依序核对 ID、参考帧、逐段区间与各次上限和损耗，复算 lastFrame、kept、remaining、hardGap、netGap。offset 为同源同时间基的 lastFrame 减 referenceFrame，任一为空则为 null。future 未拍项用预计损耗，收片复算时附 runs，按顺序列出互不相邻的最大连续区间 [入,出,可接布尔值]，无可用片段传空数组。逐项核对 total、longest、usable（合计、最长、最长可接），trimFrames 须等于 maxFrames 减 usable。锁定区间后转入 ranges，不重复记入 future。保留收片实测、计划前后差异及下一请求关联。盲审另存首份观察、成片哈希、封存与分批开放顺序。首拍 ranges 为空，末帧及无帧参考用 null。每次参考、区间或余量变化都更新修订。takeInputMatches 比对完整文本及有序图片版本标识，takeEvidenceComplete 对照工作台独立提供的硬切区间和复核记录。有声时同时比对 audioSpans 和 sync，示例仅覆盖单轨等速硬切。每行含画面与声音版本 picture、sound、换算成交付帧的音源区间 [start,end)、类别 kind（sync 同期或 bed 底声）。逐行附 offsetFrames（同源为音源起点减画面源起点，异源为 null）、status、listening、evidence。独立底声另核实清单 intent 与记录 noActionConflict。静音免试听须 audio 与 soundRequired 均为 false 并写 silenceReason。工具不验证实际播放或工具送达。

一镜到底 LV14、LV16–LV19 在同一修订下另存以下记录。工作台独立建立清单，执行者按顺序逐项给证据。离线示例仅核对记录完整性，无法判断画面或实际修复效果。

- 工作台给出成片 fps、原片清单 sources（逐个含 sha256、fps、frames）。逐片 sourcePlaybacks、每处 finalPlayback 和全片 fullPlayback 均含文件 sha256、fps、实际观看帧区间 [start,end)、speed=1、continuous=true、viewer（观看者及方式）、observed、evidence。剪点前一秒后四秒，原片开头四秒，向外取整并截至文件边界。
- details 每项有 id、required，逐项给同名记录及 crop、sequence、observed、visibility、status。清晰且通过才可采信。非必需未知只能记待核实、usedForDecision=false 和 reason。无项目给空数组和 noDetails。
- 工作台给每处 seams 的 frame、zones 区域标识序列、originalSha256（无分区修复为 null，修复时为本次母版摘要）。每条 cuts 另给 decision，逐区 zones 记录 id、motion、luma、chroma、texture、neighbors、status。分区修复须 autoOptimize=true，逐区补 before，另给 repair 含 originalSha256、beforePlayback、parameters、edges、outside、timing、audio、improved、noRegression。每次修复由工作台按冻结权限和实际编辑记录独立给出该接点的 ambienceAllowed 和 ambienceAdjusted。repair 必填 textureBands（静态区分尺度前后及邻帧峰值）、grain（编码后颗粒及清晰度），无适用区写依据。未调音须 ambienceAdjusted=false、audioUnchanged=true 并在 audio 留原轨一致证据或无声依据。调音须有声且两标志均为 true，repair.ambience 含 gain、shortWindow、longWindow、center、timbre、lag、listening 和 syncVerified=true，分别给增益参数、长短窗实测对照、中心包络、音色、采样时滞、实听及同步结论。保留修前后文件引用与每轮取舍，修复后重新验证成片摘要和全部接点。

- LV19 把各段人物首中末、重现时的服饰及必要动作的每个阶段分别列为 required=true 的 details。每个有声接点即使未改音也给 soundReview，含 windows（多窗与中心对照）、cause（对照源声与剧情）、listening 和 status。未知不能通过。
- 工作台独立给 timeline.post，含 masterSha256（初剪）、exports（按实际顺序的修复候选 SHA-256，含退回版）、required（初剪有已证实需处理的缺陷）、unresolved（当版未解决或必查待核实项 ID）。无须返工时 exports 与 report.rounds 均为空，交付摘要等于母版。每处局部修复的 originalSha256 指向同一母版。改点须另存新旧源帧映射。
- report.rounds 逐轮含 masterSha256、sha256、target（问题 ID、帧与分区）、method（方案与参数）、before、after（同窗量测）、protectedAreas、playback、action、reason、evidence（独立记录位置）。通过要求无未决项，需修时仅限开启自动优化且有一至三轮，方案和导出物各异，前轮均退回，末轮采用且摘要匹配最终文件。失败或待核实另留逐项停手依据和样片记录。takeEvidenceComplete 只核对通过所需结构，宿主仍须独立核查方法差异、真实播放和缺陷处置。

导演模式按修订号和成片 SHA-256 保存时间线、镜头源版本与区间、每个角色各次露出的起止及关键帧、固定依据、实际特征与身份、服饰、道具判断、每处接点的动作及实播证据。返工保留历史记录，旧版通过状态不继承。离线参考工具 tools/video-workbench.mjs 的 directorEvidenceComplete 对照独立的出镜清单和复核记录。events 为冻结的事件阶段标识序列，tracks 按物体各次露出列出 object 和工作台核实的首帧、各变化节点及末帧 frames。motion 按当前修订和哈希提供总评及证据，events 逐项附 label，tracks 逐段附 object、判定和 points。两类时间点均记录 frame、observed、evidence。确无事件或物体时用空数组并在 noEvents 或 noObjects 说明排查依据。帧号从成片第零帧起算，露出首尾帧均含。工具只核对记录完整性与顺序，无法判断画面。以下为本地参考应用现有实体。

| 表 | 关键字段 | 说明 |
|---|---|---|
| `idea_categories` 自定义灵感类型 | name（唯一，不能与内置类型重名，≤12 字）, color（gray/sage/amber/blue/violet）, sort | 内置 16 类不入表。改名、删除走 `/api/categories/:id/rename`、`/remove`，会在同一事务里改写 `ideas.category` |
| `ideas` 灵感 | text, title, category（内置 16 类或 `idea_categories.name`；按名称存储，内置类型存中文原值，英文界面只在显示时翻译）, status（未整理/待发展/已关联/已使用/已归档）, pinned, tags[], images[]→files, audio→files, scope_project_id | `scope_project_id` 不为空时表示项目专属灵感，首页与素材库默认不显示 |
| `series` 系列 | title, logline | |
| `story_versions` 故事历史 | project_id, story | 每次正文变化前在同一事务中保存，保留最近 30 版 |
| `projects` 项目/作品 | series_id?（可空＝独立作品）, title, type, stage, cover→files, overview{logline,core,intent,theme,genre,mood,visual,sound,duration,references}, story（长文本）, source_idea_id, last_opened_at, resume? | resume 记录页签、模式、场景、行、字段、选区和滚动位置，或画布视图与选中节点。位置单独更新，不写故事历史 |
| `outline_nodes` 大纲节点 | project_id, sort, title, location, characters, event, emotion, function, duration（秒）, idea_ids[], collapsed | 「场景」就是大纲节点 |
| `script_elements` 剧本元素（自由模式） | project_id, sort, kind（scene/action/character/dialogue/narration/vo/sfx/music/transition/note）, text, outline_id?→outline_nodes | 场景标题可关联本项目的大纲节点 |
| `shots` 分镜（分镜模式） | project_id, sort, duration, visual, shot_size, camera_move, action, dialogue, sound, music, transition, ai_prompt, note, sound_asset_ids[]→assets, outline_id?→outline_nodes, review_token? | 同一场景可关联多镜。场景内容变动时生成新的复核标记，确认当前标记或改绑后清空 |
| `bible_entries` 设定 | owner_type（series/project）, owner_id, section（11 类）, title, body, images[] | 项目会继承所属系列的条目（只读显示） |
| `assets` 素材 | kind（character/world/scene/sound/prop/reference）, title, body, tags[], files[]→files | 跨项目复用。顺序决定首图和详情次序。更换或移除 projects.cover 只修改项目引用，保留素材及分镜共用的原件。参见 W8 / F9 |
| `canvases` 画布 | title, project_id?, viewport{x,y,zoom} | 一个项目可以有多块画布；打开列表不创建画布。「上画布」发送内容时按该项目选择目标画布 |
| `canvas_nodes` 节点 | canvas_id, type（text/image/video/generate/whitebox）, x,y,w,h, title, data{...}, origin_key, source_snapshot? | `origin_key` 在同一画布内唯一（如 `shot:<id>`、`idea:<id>:gen`）。`source_snapshot` 保存上次同步或核对的源稿字段（title、text、prompt、duration），缺少基准的差异必须手动确认 |
| `canvas_edges` 连线 | canvas_id, from_id, to_id, kind（ref 参考/first 首帧/last 尾帧）, ord | from_id 固定右输出，to_id 固定左输入。反向拖线也按此顺序存，坐标不参与判向。`ord` 决定输入顺序，保留旧线和 Agent 来源记录 |
| `gen_tasks` 生成任务 | canvas_id, node_id, mode, status（queued/running/succeeded/failed）, input（见生成接口）, error, attempts, provider, result_node_ids[] | 视频 input.params.duration 为用户确认的目标秒数，未指定省略。结果节点 data.requestedDuration 复制该快照，实际时长由对应文件元数据提供。Muse 可用等价字段。历史缺失值不推断 |
| `files` 文件 | name, mime, size, path（相对 `data/files`） | |
| `conversations` 侧栏对话 | title（默认取第一句，≤ 24 字）, mode（chat / long-take / director；旧行为空按 chat） | 删除时连同其 messages 进回收站，可整组恢复。mode 只经 /api/chat/conversations/:id/mode 修改，派发时未知值拒绝 |
| `messages.refs[].kind=upload` 对话附件 | id 指向 files 原件，version 为文件更新时间，title 保留原名，attachment 含 size、可选 sha256 与 truncated | file 只放图片 ID，frames 只放视频预览，text 最多取 UTF-8 前 16 KiB。草稿和队列只存标识、名称及 MIME，不复制二进制，不创建 assets。旧消息无需迁移 |
| `messages` 对话消息 | memory（可空，MP-088 摘要及覆盖点），context（可空，发送位置、版本与编辑节选），conversation_id, role（user/muse）, text, refs[]（发送时快照：kind, id, version, at, title, type, canvas_id?, text?, file?, frames?, mime?, attachment?）, status（pending/running/done/failed）, stage, task_id, request_id（用户行带 `:u` 后缀）, reply_to, reply{candidates[{label,text}], proposal?{prompt, seconds|null, aspect, refs[用户消息 refs 序号], segments, long, state?: cancelled}, take?: 任务 ID}, applied{候选序号或 take: 节点 ID}, error | 一条用户消息对应一条 muse 回复行。refs 是快照，原卡后改不回写历史。applied 即 appliedNodeId，撤销时删除对应键。proposal 由服务端冻结，确认后 reply.take 只写一次。导入时 running 行改为 failed |

## 智能剪辑节点（F10、F11）

新建 canvas_nodes.type 为 edit，按「剪辑 1」独立编号。data.editDraft 保存可选 template（单值 still、narrative、trailer、rhythmic、montage、condensed，省略为普通剪辑。历史 still 保持原义。新任务 rulesHash 绑定公共规则与所选策略的实际组合，旧记录保留原摘要）、prompt、duration（空字符串表示自动）和 optimize。来源为指向此卡的显式 ref 边，ord 决定顺序。复制只带草稿与来源线，不复制任务或输出。点空白、刷新、取消确认仍保留草稿和输入。

确认后 data.edit 保存当前任务，id 为委托 UUID，target 为原剪辑节点 id，previous 指向上版任务。保存 canvas、prompt、seconds 或 null、optimize、rulesVersion、rulesHash、template、sources（node/file/sha256/title/media，media 为 image 或 video，旧记录默认 video）、notes（node/text）、state、stage、file 和 review。连线和文本后续变动不改任务快照。只有可信执行路径能写任务、结果和历史，普通操作只能改草稿、标题或布局。重剪时旧记录按新到旧压入 data.editHistory，data.file 和 mime 继续指向最后可播放的结果，直至新版通过文件校验。每版独立保留文件与审片记录。无文件时禁止将剪辑卡当作视频来源，严禁沿输入反向继承原片。重开只查原号，删除后不自动复活。

兼容旧版 type=text 且 data.edit.id 等于节点 id 的只读记录，沿 output 定位原独立视频。旧版在途任务按原布局恢复，不要求迁移已有画布。

review.sha256 指向当前 MP4。cuts 按成片顺序记录 node、start、end、overlap、reason，统一为 24 fps 时间线上的源帧号，左闭右开。静图 start=0，end 为展示帧数。静态粗剪须按来源顺序各出现一次，overlap 全为零。每段长度须大于入叠和出叠总和，最后 overlap 为零。revisions 按顺序逐版记录 sha256、issues、action、watched、listened。最后一项须对应交付文件。reason 简记证据、取舍和备选，action 简记核算、处理和实看实听范围，issues 列时码、问题、影响。无法实看或实听分别记 false，静音片 listened=false。宿主保留每版完整剪辑表、源时间基、各接点视觉和声音证据，节点只存必要摘要。状态为 running、failed、sample、done。旧备份无新字段仍可打开。

## 关联表

| 表 | 关系 |
|---|---|
| `idea_links(a_id, b_id)` | 灵感 ↔ 灵感 互链（无方向）。合并灵感时，新灵感会和每条原灵感互链 |
| `project_ideas(project_id, idea_id, note)` | 灵感 ↔ 项目，多对多。一条灵感可以被多个项目引用；转项目时自动写入一行，note 为「来源灵感」 |
| `outline_nodes.idea_ids[]` | 大纲节点 → 灵感（轻量数组） |
| `shots.sound_asset_ids[]` | 镜头 → 声音素材 |
| `bible_entries.owner_*` | 设定 → 系列或项目（多态） |

## 级联与撤销

删除使用软删除。服务端在内部表 `trash_groups(kind,id,children)` 记录本次一起删除的记录。通过 `GET /api/trash` 查看回收站，通过 `POST /api/t/:table/:id/restore` 恢复整组。私人空间可用 `POST /api/trash/purge`（table、id）永久删除整组，仅限已在回收站的对象，有未结束的委托时返回 409。升级前已删除的记录没有分组，无法推断当时一并删除的关联。

编辑器保存时通过 PATCH 的 `__base` 提交待修改字段的原值。服务器在同一事务里比较原值并更新，发现不同版本返回 409。打开时间等无关字段的更新不会导致正文冲突。

### 单片交接 ZIP · musepot-project v2（F16）

单片包与整库备份独立。ZIP 根目录直接放 UTF-8 的 README.md 和 manifest.json。前者给出最近工作位置、尚未采用版本的镜号、未完成生成记录、缺件和阅读顺序。后者固定 format 为 musepot-project、version 为 2，根目录另存 manifest.sha256。documentHashes 覆盖 README.md 和 documents 的每一项，详见 [标准版导出包](project-package.md)。清单另含 exportedAt、projectId、title、documents、boards、files、missing、pending、unresolved。所有路径相对根目录，用斜杠分隔，序号从 001 起。项目名、外部文件名与节点标题不能决定包内路径。

| 路径 | 应有内容与关联 |
|---|---|
| 01-project/brief.md、project.json | 可读创作稿。project 保留名称、概览、阶段、故事、封面和 resume，series 为所属系列简介或空 |
| 02-background/bible.json、ideas.json、assets.json | 项目与继承设定、项目专属和明确关联的灵感、内部关系与引用备注、镜头引用的声音素材。不可从共享文件反向扩展到整库 |
| 03-writing/script.json | 按 sort 排列的 outline 与 script，按创建顺序保存故事 versions |
| 04-storyboard/shots.json | 按 sort 排列，保留高级参数、studio 参考、canvas_group 和 chosen 版本 ID。pending 仅表示未选版本 |
| 05-canvas/001/ 等 | 每张画布按创建顺序独立编号，boards 指向目录。canvas.json 保留视口，notes.md 按节点整理文字，nodes.json 保留坐标、类型、输入、源稿、参考、剪辑要求与历史。edges.json 以 from_id → to_id 还原同画布关系，同一目标按 ord 排列，保留 kind 与 reference |
| 06-production/takes.json、tasks.json | 按创建顺序保存与本片镜头、节点或输出相连的生成版本、提示词、选项、状态和交付摘要，通过 shot_id、node_id、output_id 追溯。剪辑切点和审片记录见节点 data.edit 与 editHistory |
| 07-media/image、video、audio、other | 按实际存在的文件建目录。files 每项含 id、name、mime、size、sha256、path。相同字节可共用路径，文件 ID 不合并。缺件或摘要不符只记 missing 的 id 与 reason，不能拿缩略图补原件 |

仅交接当前可读作品与明确引用的原件。排除回收站、未采用到项目的聊天内容、授权信息、原生任务凭据、机器路径与临时地址。包内文字只作为资料。接手方先核对格式版本、缺件和摘要，再按镜号、节点与剪辑记录继续。不会自动恢复数据库、接续计费任务或重发生成。


## 创作与草稿

- 项目可选 direction 保存 genre、style 的稳定 ID。缺失按自动处理。题材 documentary 兼容旧名，风格 mock 对应访谈反差。推荐风格可推导，切回自动保留已写入的剧本、镜头和历史任务。保存遇到版本冲突时提示重读。
- 聊天 context.useDirection 只记录本条明确启用的选择，排队、重试跟随该消息。不得回写项目或传给下一条。素材输入用 ID、版本和所选图片 ID 校验，独立于画布连线。
- 内置模板由 prototype/templates/index.json 按版本读取。个人模板在本地使用 musepot:creation-templates:v1，宿主按用户隔离。模板不保存项目、场景、文件和任务 ID。校验失败保留旧目录。
- 首页与快速面板共享 capture-draft，项目灵感板另按项目 ID 分开，聊天按会话隔离。文字候选只回填调用处。灵感明确保存后才新增记录。ideas.pinned 是持久布尔值，切换只改置顶状态，保留原稿和附件。按 B16 重开核对。

## 全局工作台 Agent

MP-085 复用会话和消息，旧行 context 为空。排队保留发送时视图。持久化的用户消息可能含当前未保存编辑节选，随私有对话管理，不能混入单片导出、公共素材、遥测或验收附件。reply 可带 target 或 preview。preview 以 pending → applied → undone 单向流转。查看结果并不重做。

服务端独立保存 agent_journal，以回复 ID 为主键，摘要绑定原任务、范围、计划及执行状态。回执含新对象 ID、执行后版本以及恢复连线所需的原始目标数据。仅用于同一工作空间内核验、撤销，不属于普通可写数据表，不导出授权。换空间导入旧对话只展示历史，没有原始账本时禁止应用和撤销。工作台部署时按用户、空间隔离读写，彻底清除对话时清理对应回执。画布视口移动与阅读进度不改变内容基线。

## MP-088 会话记忆

沿用 conversations 和 messages。messages.memory 是可空 JSON，写在本次整理覆盖到的最后一条消息上。该行 ID 是稳定覆盖点，按消息顺序找最新有效记录。字段为 summary、revision、tokens（累计整理估算余量）。旧记录缺列按空处理。原文与摘要随会话备份、清空、回收、恢复，已删除记录不用于模型或检索。工作台备份与单项目交接分开，不在项目包夹带私人对话。宿主按用户、会话和项目过滤，独立画布按画布 ID 分开，回复继承用户消息的发送范围。不得接受客户端指定记忆的所属范围。不同用户不共享摘要。

异步回复使用原消息的 request_id、task_id、reply_to 和 conversation_id 定位。宿主持久保存外部任务号和本地任务号的对应关系，采用前校验冻结的原对象及版本。界面当前选中项不作为写回地址。

## 小库快照存储 · MP-002、004、070

`conditionalStore` 以 `[{kind,id,value}]` 保存同一工作区记录。宿主把权限与存储序号绑定到同一行，业务 `_meta/revision` 保存在正文内。旧行冲突、回调抛错或正文超限时丢弃草稿。与多行 SQLite 的记录语义相同，切换需单独迁移核验。

## 手动候选（MP-093）

沿用 takes，stage 为「手动导回」，status 为 done 表示已入库。spec.refs 记录本次素材顺序和用途，spec.previous 记录同镜前片版本和文件。时长与画幅来自交接意图，不能据此推断成片元数据。shot.chosen 只在用户另行采用后改变。文件上传与候选写入分步执行，后一步失败可能留下未引用文件。
