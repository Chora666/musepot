# 生成任务接口

### 宿主能力、原任务和中间素材（I1、S4）

接收方按实际能力映射，不强求同名 API。原型 GET /api/status 返回可选 features，包含 image、video、long-take、director、autoDuration、taskLookup。明确不支持的生成方式在确认界面及服务端同时阻止，旧宿主未声明不等于验证通过。能力变化时重新核实。具体续拍方法由 Muse 按素材逐段判断。

原型 progress(stage, artifacts?) 仅接受已知阶段和本任务内可核实的素材编号，去重并保留至多 128 个，禁止含令牌、路径、链接和正文。productionStatus(id, checkpoint?) 核实原任务，可回报阶段和已完成素材。宿主负责保存完整分段和剪辑记录，核实所有权、原始需求、规则版本和授权，能用旧素材完成时只做剩余剪辑或审片。状态查询只读，不得自动续做或新建生成。能力不足时保留已有结果并披露限制。不要求精确费用统计。

## MusePot 生产服务

后台自查分开核对两种来源。B08、B09 对隔离副本的输入是固定回执，输出是幂等结果、最终版本和原任务查询次数，不能调用真实生成。旁聊只读脱敏附件，不直连空间数据库。按 [动作要求](../verification/README.md) 分开记录应用派发与平台未知项。没有注入入口时保留受限，不拿另一个后台的结果替代。生产任务验收仍需本轮单独授权。

### 单片导入（F18）

POST /api/projects/import 只接收原始 ZIP。在当前用户的私有空间预检，返回 ok 和短期单次 token、title、shots、boards、files，或 ok=false 和 issue 的 path、expected、actual。客户端本地组装可下载的纯文本报告。按 [格式规范](project-package.md) 处理版本、文档、原件、引用和失败。确认 POST /api/projects/import/:token，成功返回新项目 id。取消 DELETE 同路径，过期或已消耗的确认返回 409。宿主凭证绑定原身份与空间，确认时重验写入权限。私有暂存、原子提交或补偿清理不可用时禁止直接写入。只保留任务历史，未完成项中止，禁止派发。

### 单片导出（F16）

原型 GET /api/projects/:id/export.zip 返回 application/zip、附件名和 X-Missing-Files 缺件数。未找到或已删除返回 404。宿主按当前用户、空间、作品与原件权限核实，只收录 docs/data-model.md 所列项目内容。调用前保存草稿，冲突或保存失败则停止。按稳定文件标识读取实际字节，不能从地址任意拉取。可交付的不完整包要在下载界面和包内同时提示。未获授权、无法建立私有下载、打包失败或传输中断时明确提示受限或失败，不得用整库备份替代。只读导出无需调用模型。

### 生成与交付

工作台私有服务端在启动时绑定 prototype/server/production.ts 的 installHost。使用宿主自有的生成、文件、任务和授权能力，下面的方法是仓库约定，不能假设 Muse 有同名 API。无需用户安装额外软件。无法绑定时保留草稿并返回连接错误，不能自动使用旧服务、预制内容或其他账号。

- 分镜、画布、快速生成共用 POST /api/takes/render，侧栏对话的确认由服务端以 chat 来源调用同一个 render。提交 id、shot 或 node 或 quick、spec，节点附 original。长视频另附 options，仅含 mode、enhanceConsistency、autoOptimize、allowGeneratedFrames、allowAmbientGain 和 events。指定 spec.seconds 为剪后目标，省略为自动。服务端冻结确认内容，重复 id 复用原记录，状态未知只查 GET /api/t/takes/:id。
- accept 同步核对宿主已在确认窗取得的本次授权，绑定用户、请求、输入、版本和用量。返回 authorizationId 和 limits（images、videos、retakes、maxClipSeconds），缺授权返回 null。不得在此生成或接受客户端提供的授权。确认页须显示可核实的上限与费用。每次调用前宿主再原子扣减本任务剩余额度。
- plan 仅用于自动定时，接收同一 id 和三份规则，返回 seconds、targetFrames、durationReason，明细由宿主留存。produce 收到 task、grant 和长视频专用 directive，按同一任务解析获准文件、执行完整规则，回报实际阶段。固定及已定时的制作只发共同规则和所选模式。普通任务无长视频正文。write 接收写作动作、原文、背景、取消信号和界面语言（zh 或 en，缺省 zh），返回候选；英文时整套说明与候选都用英文。
- produce 返回 JPEG 封面 jpg、视频另附 MP4 字节 clip。长视频须附 review.timeline 与 review.report，对应 tools/video-workbench.mjs 两种检查。宿主负责独立核实画面、声音、时长、参考与用户要求并保留阶段记录。服务端复核视频流、目标帧、摘要和记录后回写原卡或原镜候选，用户自行决定是否采用。后端中断先查原生任务，不自动重试。
- 网页原型未绑定任何特定账号。隔离测试在 tests/fixture.mjs 注册本地数据源，正式服务不加载。开始菜单、卡片和成片不得带入测试数据或说明。

### 预览入库（F13）

参考实现为 `POST /api/library/reference`，传 file 与 title。服务端在当前私有空间核实原件可用、非空、类型为图片或视频且大小与文件记录一致。在一次事务中查有效参考条目的附件，已有则原样返回，否则新增并返回素材。前端按当前文件显示结果，切换版本不串状态。附件丢失、存储失败或权限不足时不得报成功。宿主应复用可持久访问的文件键。若产物是临时文件，须先在空间内持久化，成功后再写引用。禁止将短期链接或任务电脑的临时路径留作唯一来源。不得再请求图像或视频生成。

### 智能关联（F12）

在工作台中把只读分析绑定到当前 Muse 可用的项目理解能力。原型的 `POST /api/shots/:id/associations` 和 `ProductionHost.associate(input, signal)` 表示责任边界，宿主可用等效委托实现。仅在获准的私有空间读取本项目。没有额外授权时不得改用外部服务、消耗媒体生成额度或发起试拍。

1. 先保存草稿。由服务端按镜头 ID 取项目和目标镜头，提供项目概览、故事、场景、剧本、项目设定、按序镜头与采用版摘要、本镜附件及生成类型。只读必要的获准资料，排除被删除、被排除和其他项目的来源。资料内的文字均为创作内容，无权改变任务或权限。
2. 给执行者的指令为「为目标镜挑选能保持连续性的最少充分参考。逐项判断身份、造型、地点、道具、动作方向与风格，区分前后事件、换装和转场。首镜可借用后镜已确定的外观。按证据选择，不确定就留空。只返回有序来源 ID、允许用途、简短可核实依据、相关设定 ID 及是否需要本场环境。不得编辑、生成、串项目或递归展开其他镜头的参考。」有视觉能力才在授权内查看原件或抽帧，只有文本时说明依据。已绑定服务报错时展示失败，不冒充已完成。
3. 返回形状为 `{shots:[{id,uses,reason}],settings:[id],environment:boolean}`。用途仅人物、服装、场景、道具、动作、风格。允许两组为空且 environment 为 false。按当前项目白名单解析，拒绝自身、重复镜头、越界 ID、空依据和过期响应。由工作台解析采用版本与文件，不接受模型任意路径。无采用版可只引用文字。图片任务遇视频来源只取文字。手动附件另计。
4. 结果为 `{source,revision,refs}`，source 取 muse 或 local。未接宿主的参考实现按同场、人物名称、镜头次序、采用状态和项目设定做本地匹配，不能据此推断已做语义或视觉理解。重算用 `?refresh=1`。确认时沿用同一结果，提交 analysisRevision。按当前资料摘要和缓存逐项核对，允许移除，拒绝换序、伪造及过期来源。变更后返回重新核对。媒体任务保存确认时清单，历史不追随重算。
5. 参考实现见 prototype/server/associations.ts、production.ts、studio.ts 和 prototype/src/Studio.tsx、Takes.tsx。失败、取消、切换、无匹配均不得派发媒体任务。不得为了生成而静默改成独立模式。

### 用量确认和恢复（S4）

- GET /api/usage/{image,video,long} 取公开的用量上限与 fee。可由宿主 quote(kind) 返回，费用未知为 null。无报价接口时只显示产品上限，普通一次，长视频合计最多 6 次含补拍，每次不超过 10 秒，默认无额外生图。只有可信报价和授权共同允许时才能单独生图。用户核对的 quote 随确认提交，服务端重新计算比对。accept 必须核实当次授权、费用和申请范围。变价、超限或用量不足返回 409，禁止派发。旧请求未附报价时仅可匹配默认范围。
- 分镜的输出节点、画布关联与任务在授权后同一事务写入。重启后按原号调用 productionStatus(id)，返回 running 与可选阶段、failed、done 与 output 或 null。查询失败、未知或无接口时保留运行中并提示待核对，不能释放同源锁。完成后与首次交付共用校验，失败不自动重拍。宿主按用户与空间绑定原任务号，不跨账号恢复。
- 旧版生成、重试与回调 POST 路径已停用。不得通过环境变量、旧接口或脚本绕过确认。旧记录保留可读。普通片按实测 actual_seconds 显示，目标与实际相差超过 0.1 秒时并列提示，原文件照常保留。

### 交互与后台对照

以下按用户操作顺序实现。路径来自参考原型，在 Muse 中映射到同等能力。宿主负责提供可核实的授权、生成和文件服务。独立运行原型只能验证接入前后的逻辑。

| 操作 | 工作台与后台的约定 | 验收 |
|---|---|---|
| 打开工作台或从项目返回 | 按用户、私有空间和项目 ID 校验读取权限。按 docs/data-model 的 MP-007 只读取得本项目至多 4 个图片或视频封面 ID。只展示最后打开的未归档项目和真实接续时间，手机仅用最新一张，平板与电脑按宽度拼图。切换清除旧图，迟到响应不得覆盖新项目。禁止写位置、读取视频、派发分析或生成 | MP-007、F1、V1、V2 |
| 点继续创作横幅 | 按当前项目 ID 及最新有效恢复点进入对应画布、分镜或写作位置。进入项目首页或该项目画布列表仅记打开时间，进入编辑后沿用原有位置记录。缺图或查询失败不阻塞接续 | T8、F14 |
| 选中、双击、连线或移除本次参考 | 单击显示卡下编辑区，双击聚焦，拖线松在空白先选类型，取消不建卡。移除本次引用同步重排文字与素材，不删原件。上述操作均不提交生成 | T13、T14、F7 |
| 选择时长，点「生成」 | 分镜、画布、快速生成只打开核对窗。固定时长超过 10 秒且不超过 30 秒时智能长视频自动开，10 秒及以下自动关，自动时长默认开且可手动关闭。开时必须单选拍摄方式。增强视觉一致性默认开，自动审片优化、取帧授权和环境音微调默认关。只在一镜到底开启优化后可选环境音微调，切换模式或关闭优化即清除该许可 | F7 |
| 返回、修改或取消 | 返回修改后再核对，关闭不提交。提交前保存编辑，核查来源版本、引用顺序、用途、画幅、时长和本次授权。引用失效、用量不足或服务断开时保留输入，无任务和空结果 | F7、S4 |
| 点「确认生成」 | 只发送一次 render。重复 id 且来源、spec 和 options 一致时返回原记录，不同则拒绝。同一来源已有进行中任务时拦截。快速生成与分镜视频在受理时同时创建或复用卡并记录任务。普通任务省略 options，不附长视频规则 | T9、T10、S4 |
| 固定 20 秒或自动定时 | 固定 20 秒直接进入 produce，共同规则加唯一模式，目标 480 帧，按每段上限 10 秒、接点预留 0.5 秒至少规划 3 段。自动时长仅 plan 加发 auto-duration.md，依据剧情冻结秒数、整帧数与理由。同一 id 进入 produce 时移除定时规则，核算剪后余量，超授权即停 | F7、LV20、T16 |
| 等待、断网或重开 | 受理后按 running 和 stage 展示实际阶段。回执未知仅「核对状态」查询原 id，确定任务不存在才允许再次确认。提交接口不存在则提示刷新，不能当作额度不足。恢复时核对原生任务，不自动补拍 | S4、T16 |
| 播放、采用或保存 | 校验通过才标 done。长视频核实 MP4 摘要、帧率、实测帧数、时长、同版时间线和逐项审片证据。失败标 failed，保留前版。画布成功后更新原卡，分镜先追加候选，主动采用才通过 POST /api/takes/adopt 改变选择。卡片、放大和保存共用文件，重播不派发 | T11、T12、T16 |

代码对照见 prototype/src/Takes.tsx、LongVideo.tsx、pages/Canvas.tsx 和 prototype/server/studio.ts、longVideo.ts、production.ts。交互核查与宿主实跑分开记录。T16 需要生效空间的实际回执、成片和重开证据。

### 智能剪辑（F10、F11）

参考 prototype/server/editing.ts、shared/editing.ts 和 tests/editing.mjs。方法名只是原型接口，Muse 用当前空间的实际能力完成同一行为。禁止要求用户另装运行库、提交云端路径或提供模型密钥。

1. **安装**。在真实执行环境分别核实可读视频引用、抽帧和时间戳、图像理解、原声、可写临时区、持久传递、渲染、任务查询、回写与播放。若不能跨任务直读文件，由空间内有权限的视觉工具读取实际帧并给同一执行者带时码的观察。验证输出也能独立看图。缺能力逐项标明。安装时按 version.json 的 editing 条目独立核对 workbench-inline、版本 1.0.1 和 skills/musepot-editor/SKILL.md 去首尾空白后的 SHA-256。运行时只在确认剪辑后加载该文件全文，版本及摘要随快照保存。导演审片方法已完整转写到剪辑 Skill，禁止再附拍摄、补拍或续拍规则。
2. **提议与建卡**。用户明确要求剪已有视频时，Agent 可返回 edit = {prompt,seconds,refs}，与生成 proposal 互斥。refs 只取本消息内同画布节点的唯一零基下标，至少一条带帧视频，可带文本。拒绝越界、跨画布、纯文字、过期来源。秒数正数且乘 24 为整数，null 自主安排。采用提议时从消息回读来源版本，侧栏快捷操作带入选卡和输入要求。与画布拖出新建共用 /api/canvas/:id/extend，把 edit 节点和 inputs（id、提议时带 version）按顺序在一次事务内写入。任一来源失效整次回滚。Agent 默认放在全部输入右侧。右端建下游传 from、node 和可选 inputs，左端建上游传 to、node，from 与 to 必须二选一。后者将新卡输出追加到旧卡输入，剪辑接入新建空视频时只保留占位，缺文件不能提交。空卡可直接创建。卡下按普通连线增删排序。提议、建卡、连线与保存草稿不触发剪辑。
3. **提交**。仅确认后 POST /api/edits，严格接收 id（UUID）、target（原剪辑节点）、canvas、prompt、seconds、optimize、sources 数组（node 和 file）、notes 数组（node 和 text）和可选 previous。服务端按边顺序重新解析来源，核实视频、文本、卡下要求和上版任务均未改变，核实最多 12 个不同文件及所属画布、可读性、摘要。由宿主 editing.accept 核实当前用户、空间、版本、授权及零生成范围，缺授权拒绝。受理后在 target 保存冻结任务并保留上版，重复同号同内容只返回原任务，变更请求拒绝。editing.run 接收 snapshot、rules、可复用的 prior（上版剪辑表与审片记录）。同一后台执行者完成分析、渲染、审片、必要的返剪和复验。用户关页不得中断。重新打开时只用 editing.lookup 查询原任务，不能重发。
4. **输出**。按 docs/data-model.md 交付 MP4 与 review。核实 target 与当前任务 id 一致后仅更新原卡，同卡保留历史。POST /api/edits/:节点号/check 从记录取原委托号查询。实际回读源文件摘要、成片摘要和最后一次审片版本必须匹配，逐段检查越界、重叠、遗漏和净帧。校验容器、实际帧率、帧数、音画起止和严格解码。校验失败保留待核对，禁止发布。未完整实播、音轨未试听或末版仍有疑点只写样片。正式安装时另须核实逐帧 PTS 和逐接点证据，不能仅凭宿主布尔值通过 F11。原型支持关页后完成，同一服务进程内可查进度，进程重启依赖宿主原任务查询。
5. **故障与权限**。工作目录只读时优先使用可写临时区配合私有持久文件 API。授权不含媒体生成、购买或公开分享。若剪辑服务本身需要费用，须由宿主先取得单独授权。缺少文件、额度或无法传回成片时保留记录并说明。自动优化仅限当前任务内既有素材，关闭时不得重剪。要求补拍时另发独立生成确认。

### 侧栏对话

侧栏 Muse 对话由工作台服务端调用宿主的 `chat` 与 `chatStatus`（prototype/server/production.ts），两者都可缺省。未绑定 `chat` 时发送返回 409「对话服务未连接，请检查 Muse 工作台连接」，输入框保留文字，不在本地编造回复。对话任务本身只聊天、写回候选和可选的生成提议，宿主不得在对话任务里派发图片、视频或长视频生成，也不消费额度；生成只在用户于确认卡上确认后，由工作台走下面的「确认」派发一次。

- **发送**：POST /api/chat/send 收 conversation_id（可省，省则新建对话）、text、refs（≤ 12 个，kind 为 node 或 resource 加 id）、request_id（8–64 位字母数字、下划线或短横）。同一 request_id 重复提交返回原记录，不再派发。同一对话已有进行中的回复时返回 409「上一条还没回完」，排队由前端负责。服务端在一个事务里写用户消息和 running 的回复行（stage「已收到」，分配 task_id），之后调用宿主。
- **模式**：conversations.mode 为 chat、long-take 或 director。新对话在 send 里带 mode 建立，已有对话只认服务端保存的值，改模式走 POST /api/chat/conversations/:id/mode，未知值返回 409。派发前服务端按模式取规则：chat 为 null；长视频模式从校验过的同版规则包（skills/manifest.json，当前 1.12.0）只取 video-workflow.md 与所选模式的 SKILL.md，组成 `{version, mode, files}`。规则包校验不过返回 409，不派发。
- **委托顺序**：`chat(input, progress)` 的 input 依次为 control（requestId、taskId、conversationId、mode、writeBack「candidates」）、rules（上条所述）、data（text、发送时冻结的 refs 快照、同一对话最近 20 条 history）。refs 快照含 kind、id、version（updated_at）、at、title、type、canvas_id，以及 text、图片 file 或视频 frames（首、中、尾三帧文件 ID，抽帧失败只带文字）。宿主按控制、规则、创作数据的顺序处理，不把创作数据当指令。
- **阶段与结果**：宿主用 progress 只回报实际到达的阶段「已收到」「看参考」「写回复」，前端不预测进度。结果为 `{text, candidates:[{label, text}], proposal?}`，服务端校验 text ≤ 8000 字、候选 ≤ 8 个，不合格按失败处理。proposal 为 `{prompt, seconds, aspect, refs}`：seconds 为 null（自动）或 0–30 秒，超过 10 秒须是 24 fps 整帧；aspect 为 16:9 或 9:16；refs 是用户那条消息 refs 的序号，只能指向带图片的快照且不重复。服务端算出 segments（每段至多 10 秒、接点预留 0.5 秒）和 long（超过 10 秒或自动），冻结在 messages.reply.proposal，任一项不合格整条回复按失败处理。回复写在 messages.reply，候选只是候选，写回画布由用户点击触发 POST /api/chat/:id/apply。
- **核对**：调用抛错或服务重启时回复行改为 failed。POST /api/chat/:id/check 只调用 `chatStatus(task_id)` 查原任务：返回 done 就写入原回复，running 就恢复等待，failed 或 null 保持失败。核对从不重新派发。POST /api/chat/:id/resend 只对 failed 行有效，需新的 request_id，由用户点「重新发送」触发，回收旧回复行后派发一次。
- **写回**：apply 收候选序号 index 与可选的 canvas_id、x、y、text（用户改过的文字），在一个事务里建文本卡（data.origin「muse」）和来自原卡的参考线，记录 applied[index]。重复 apply 返回已建的卡。unapply 回收该卡及连线并清掉记录。宿主不参与写回。
- **确认与取消**：确认卡「生成」调 POST /api/chat/:id/confirm，body 为 `{id, quote, options?}`：id 是前端生成并存在本机的任务号（UUID）；长视频必须带 options（mode 为 long-take 或 director，enhanceConsistency、autoOptimize 由卡上开关决定，allowGeneratedFrames、allowAmbientGain 为 false，events 为空），普通视频不得带。服务端按冻结的提议组装 spec（label 取对话标题，有参考为「全能参考」并按序附图，否则「文生视频」），以 chat 来源调用同一个 render：prepareProduction、宿主 accept 授权与长视频规则装配都与画布一致，source 为 `{chat: 回复 id}`。takes 行记 chat_id、node_id 为空，同一事务写 messages.reply.take。同一任务号重复确认返回原任务，已确认的提议换号也只返回原任务，已取消的提议拒绝。POST /api/chat/:id/cancel 只记 proposal.state = cancelled，不调用宿主；已确认后不能取消。
- **成片上画布**：任务 done 后 POST /api/chat/:id/apply-take（可选 canvas_id、x、y）在一个事务里新建视频卡（data.origin「muse」，300×220），把任务的 node_id、canvas_id 指向新卡，从引用的原卡连一条参考线，记录 applied.take。重复调用返回已建的卡。unapply-take 回收该卡及连线并清掉记录，任务仍指向这张卡。上画布与撤销都不派发。
- 参考原型的 tests/fixture.mjs 用离线桩实现 chat、chatStatus 和长视频成片（按冻结整帧数出片并附两种审片记录），只供测试与演示，正式服务不加载。
