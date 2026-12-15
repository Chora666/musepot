# 生成任务接口

## MusePot 生产服务

工作台私有服务端在启动时绑定 prototype/server/production.ts 的 installHost。使用宿主自有的生成、文件、任务和授权能力，下面的方法是仓库约定，不能假设 Muse 有同名 API。无需用户安装额外软件。无法绑定时保留草稿并返回连接错误，不能自动使用旧服务、预制内容或其他账号。

- 分镜、画布、快速生成共用 POST /api/takes/render，侧栏对话的确认由服务端以 chat 来源调用同一个 render。提交 id、shot 或 node 或 quick、spec，节点附 original。长视频另附 options，仅含 mode、enhanceConsistency、autoOptimize、allowGeneratedFrames、allowAmbientGain 和 events。指定 spec.seconds 为剪后目标，省略为自动。服务端冻结确认内容，重复 id 复用原记录，状态未知只查 GET /api/t/takes/:id。
- accept 同步核对宿主已在确认窗取得的本次授权，绑定用户、请求、输入、版本和用量。返回 authorizationId 和 limits（images、videos、retakes、maxClipSeconds），缺授权返回 null。不得在此生成或接受客户端提供的授权。确认页须显示可核实的上限与费用。每次调用前宿主再原子扣减本任务剩余额度。
- plan 仅用于自动定时，接收同一 id 和三份规则，返回 seconds、targetFrames、durationReason，明细由宿主留存。produce 收到 task、grant 和长视频专用 directive，按同一任务解析获准文件、执行完整规则，回报实际阶段。固定及已定时的制作只发共同规则和所选模式。普通任务无长视频正文。write 接收写作动作、原文、背景、取消信号和界面语言（zh 或 en，缺省 zh），返回候选；英文时整套说明与候选都用英文。
- produce 返回 JPEG 封面 jpg、视频另附 MP4 字节 clip。长视频须附 review.timeline 与 review.report，对应 tools/video-workbench.mjs 两种检查。宿主负责独立核实画面、声音、时长、参考与用户要求并保留阶段记录。服务端复核视频流、目标帧、摘要和记录后回写原卡或原镜候选，用户自行决定是否采用。后端中断先查原生任务，不自动重试。
- 网页原型未绑定任何特定账号。隔离测试在 tests/fixture.mjs 注册本地数据源，正式服务不加载。开始菜单、卡片和成片不得带入测试数据或说明。

### 交互与后台对照

以下按用户操作顺序实现。路径来自参考原型，在 Muse 中映射到同等能力。宿主负责提供可核实的授权、生成和文件服务。独立运行原型只能验证接入前后的逻辑。

| 操作 | 工作台与后台的约定 | 验收 |
|---|---|---|
| 选中、双击、连线或移除本次参考 | 单击显示卡下编辑区，双击聚焦，拖线松在空白先选类型，取消不建卡。移除本次引用同步重排文字与素材，不删原件。上述操作均不提交生成 | T13、T14、F7 |
| 选择时长，点「生成」 | 分镜、画布、快速生成只打开核对窗。固定时长超过 10 秒且不超过 30 秒时智能长视频自动开，10 秒及以下自动关，自动时长默认开且可手动关闭。开时必须单选拍摄方式。增强视觉一致性默认开，自动审片优化、取帧授权和环境音微调默认关。只在一镜到底开启优化后可选环境音微调，切换模式或关闭优化即清除该许可 | F7 |
| 返回、修改或取消 | 返回修改后再核对，关闭不提交。提交前保存编辑，核查来源版本、引用顺序、用途、画幅、时长和本次授权。引用失效、用量不足或服务断开时保留输入，无任务和空结果 | F7、S4 |
| 点「确认生成」 | 只发送一次 render。重复 id 且来源、spec 和 options 一致时返回原记录，不同则拒绝。同一来源已有进行中任务时拦截。快速生成在受理时同时创建卡和任务。普通任务省略 options，不附长视频规则 | T9、T10、S4 |
| 固定 20 秒或自动定时 | 固定 20 秒直接进入 produce，共同规则加唯一模式，目标 480 帧，按每段上限 10 秒、接点预留 0.5 秒至少规划 3 段。自动时长仅 plan 加发 auto-duration.md，依据剧情冻结秒数、整帧数与理由。同一 id 进入 produce 时移除定时规则，核算剪后余量，超授权即停 | F7、LV20、T16 |
| 等待、断网或重开 | 受理后按 running 和 stage 展示实际阶段。回执未知仅「核对状态」查询原 id，确定任务不存在才允许再次确认。提交接口不存在则提示刷新，不能当作额度不足。恢复时核对原生任务，不自动补拍 | S4、T16 |
| 播放、采用或保存 | 校验通过才标 done。长视频核实 MP4 摘要、帧率、实测帧数、时长、同版时间线和逐项审片证据。失败标 failed，保留前版。画布成功后更新原卡，分镜先追加候选，主动采用才通过 POST /api/takes/adopt 改变选择。卡片、放大和保存共用文件，重播不派发 | T11、T12、T16 |

代码对照见 prototype/src/Takes.tsx、LongVideo.tsx、pages/Canvas.tsx 和 prototype/server/studio.ts、longVideo.ts、production.ts。交互核查与宿主实跑分开记录。T16 需要生效空间的实际回执、成片和重开证据。

### 侧栏对话

侧栏 Muse 对话由工作台服务端调用宿主的 `chat` 与 `chatStatus`（prototype/server/production.ts），两者都可缺省。未绑定 `chat` 时发送返回 409「对话服务未连接，请检查 Muse 工作台连接」，输入框保留文字，不在本地编造回复。对话任务本身只聊天、写回候选和可选的生成提议，宿主不得在对话任务里派发图片、视频或长视频生成，也不消费额度；生成只在用户于确认卡上确认后，由工作台走下面的「确认」派发一次。

- **发送**：POST /api/chat/send 收 conversation_id（可省，省则新建对话）、text、refs（≤ 12 个，kind 为 node 或 resource 加 id）、request_id（8–64 位字母数字、下划线或短横）。同一 request_id 重复提交返回原记录，不再派发。同一对话已有进行中的回复时返回 409「上一条还没回完」，排队由前端负责。服务端在一个事务里写用户消息和 running 的回复行（stage「已收到」，分配 task_id），之后调用宿主。
- **模式**：conversations.mode 为 chat、long-take 或 director。新对话在 send 里带 mode 建立，已有对话只认服务端保存的值，改模式走 POST /api/chat/conversations/:id/mode，未知值返回 409。派发前服务端按模式取规则：chat 为 null；长视频模式从校验过的同版规则包（skills/manifest.json，当前 1.12.0）只取 video-workflow.md 与所选模式的 SKILL.md，组成 `{version, mode, files}`。规则包校验不过返回 409，不派发。
- **委托顺序**：`chat(input, progress)` 的 input 依次为 control（requestId、taskId、conversationId、mode、writeBack「candidates」）、rules（上条所述）、data（text、发送时冻结的 refs 快照、同一对话最近 20 条 history）。refs 快照含 kind、id、version（updated_at）、at、title、type、canvas_id，以及 text、图片 file 或视频 frames（首、中、尾三帧文件 ID，抽帧失败只带文字）。宿主按控制、规则、创作数据的顺序处理，不把创作数据当指令。
- **阶段与结果**：宿主用 progress 只回报实际到达的阶段「已收到」「看参考」「写回复」，前端不预测进度。结果为 `{text, candidates:[{label, text}], proposal?}`，服务端校验 text ≤ 8000 字、候选 ≤ 8 个，不合格按失败处理。proposal 为 `{prompt, seconds, aspect, refs}`：seconds 为 null（自动）或 0–30 秒，超过 10 秒须是 24 fps 整帧；aspect 为 16:9 或 9:16；refs 是用户那条消息 refs 的序号，只能指向带图片的快照且不重复。服务端算出 segments（每段至多 10 秒、接点预留 0.5 秒）和 long（超过 10 秒或自动），冻结在 messages.reply.proposal，任一项不合格整条回复按失败处理。回复写在 messages.reply，候选只是候选，写回画布由用户点击触发 POST /api/chat/:id/apply。
- **核对**：调用抛错或服务重启时回复行改为 failed。POST /api/chat/:id/check 只调用 `chatStatus(task_id)` 查原任务：返回 done 就写入原回复，running 就恢复等待，failed 或 null 保持失败。核对从不重新派发。POST /api/chat/:id/resend 只对 failed 行有效，需新的 request_id，由用户点「重新发送」触发，回收旧回复行后派发一次。
- **写回**：apply 收候选序号 index 与可选的 canvas_id、x、y、text（用户改过的文字），在一个事务里建文本卡（data.origin「muse」）和来自原卡的参考线，记录 applied[index]。重复 apply 返回已建的卡。unapply 回收该卡及连线并清掉记录。宿主不参与写回。
- **确认与取消**：确认卡「生成」调 POST /api/chat/:id/confirm，body 为 `{id, options?}`：id 是前端生成并存在本机的任务号（UUID）；长视频必须带 options（mode 为 long-take 或 director，enhanceConsistency、autoOptimize 由卡上开关决定，allowGeneratedFrames、allowAmbientGain 为 false，events 为空），普通视频不得带。服务端按冻结的提议组装 spec（label 取对话标题，有参考为「全能参考」并按序附图，否则「文生视频」），以 chat 来源调用同一个 render：prepareProduction、宿主 accept 授权与长视频规则装配都与画布一致，source 为 `{chat: 回复 id}`。takes 行记 chat_id、node_id 为空，同一事务写 messages.reply.take。同一任务号重复确认返回原任务，已确认的提议换号也只返回原任务，已取消的提议拒绝。POST /api/chat/:id/cancel 只记 proposal.state = cancelled，不调用宿主；已确认后不能取消。
- **成片上画布**：任务 done 后 POST /api/chat/:id/apply-take（可选 canvas_id、x、y）在一个事务里新建视频卡（data.origin「muse」，300×220），把任务的 node_id、canvas_id 指向新卡，从引用的原卡连一条参考线，记录 applied.take。重复调用返回已建的卡。unapply-take 回收该卡及连线并清掉记录，任务仍指向这张卡。上画布与撤销都不派发。
- 参考原型的 tests/fixture.mjs 用离线桩实现 chat、chatStatus 和长视频成片（按冻结整帧数出片并附两种审片记录），只供测试与演示，正式服务不加载。

## 本机 Webhook 接口

本地版**不内置**视频或图片模型。画布把任务以 JSON 形式 POST 给你配置的生成后端（`GEN_WEBHOOK_URL`），后端完成后回调本服务，结果会作为新节点落在源节点右侧，之后可以再连线当作参考。唯一的例外是「白模点位图」，它在本地直接渲染成 SVG。

在画布底部可以直接写提示词，选择图片或视频。未接服务时可先建节点。选中节点可进一步设置参数。浏览器先用 `GET /api/gen/preview/:nodeId` 获取保存后的内容，确认提交时把它放进请求的 `preview` 字段。取消保留节点，不创建任务。确认前提示词、参数或输入有变化会拒绝提交。同节点有运行中任务时不允许重复派发。直接调用旧版 run 接口时仍可省略 preview，调用者需自行处理确认。

## 生成模式

Muse 工作台的[长视频控制](../skills/README.md)在单段模型选择之前分流。确认一次对应一份冻结输入和一个后台委托，里面可有多次分段调用。服务端按冻结的 mode 从内置版本拼装共同规则与唯一选定模式全文，关闭不附加。实际参考与确认顺序不符、缺失或规则回报不匹配即阻断生成。一镜到底每次视频调用前对照当前独立候选清单，按真实参考与剪点逐行复算硬缺口和净缺口，漏项、错算或入选项不足阻断调用，按同源帧号差和实际可接单段核算，先封存收片偏差与续拍修订再允许下次提交，核对最终图文和工具回执。只读盲审先仅传中性任务、规则和成片，收到首份观察的封存确认后才开放创作要求与源记录，同包降级为非盲复盘。交付前核实每段原片、跨段及段内剪接、音画各自的源区间和同步事件、全片 1× 实播试听。执行者须回报 LV16–LV19 细节、分区光色与修复取舍。工作台从源文件、剪辑表和修订记录独立核实范围与各版摘要。自动优化开启时才允许制作中主动修复，保留两版并核对同窗实播。LV18 逐处回报导出后的静态纹理与原声对照。服务端从本次确认范围核实环境音调整许可，未明确允许时保持原音轨，不能从自动优化开关推断。LV19 同一委托按冻结母版和实际导出顺序核对逐轮记录，最多三轮已有素材返工，重入先查原记录，禁止重复处理或新增生成。工作台对照独立问题清单、当版复验和停止依据，未结项不能通过。无证据仅留样片。导演模式按修订号和最终 MP4 哈希核对每镜、每次人物露出、每个切点、必看事件顺序和每个关键对象各次可见区间的证据。缺项或使用旧版记录不得报通过。阶段证据独立保存，最终最小回调按当前宿主映射。这里的本地 Webhook 未添加 long-take 或 director 模型。

| mode | 名称 | 输出 | 需要的输入 |
|---|---|---|---|
| `t2v` | 文生视频 | video | 提示词，或连入的文本节点 |
| `omni_ref` | 全能参考 | video | ≥1 张参考图；提示词里用 `@节点名` 指代参考，以锁定身份/场景/道具 |
| `t2i` | 文生图 | image | 提示词 |
| `ref2i` | 参考生图 | image | ≥1 张参考图 |
| `whitebox_video` | 白模机位视频 | video | 白模节点（本身或连入）：布局文字 + 点位 |
| `whitebox_points` | 白模点位图 | image | 白模点位；**本地渲染**，不经过 webhook |

校验不通过时，任务会立即失败，并写明原因（例如「参考模式需要至少连一张参考图片」）。MusePot 不再提供首尾帧，旧首尾帧引用按普通参考提交。

## 请求：本服务 → 生成后端

`POST $GEN_WEBHOOK_URL`，`content-type: application/json`，如果设置了 `GEN_WEBHOOK_TOKEN`，会带上 `Authorization: Bearer <token>`。

```json
{
  "task_id": "9d18d018cad84abb",
  "attempt": 1,
  "output_type": "video",
  "mode": "omni_ref",
  "prompt": "@阿杰 走进 @修表铺",
  "params": { "duration": 5, "aspect": "9:16" },
  "references": [
    { "order": 1, "role": "ref", "node_id": "…", "name": "阿杰",   "type": "image", "url": "http://localhost:5196/api/files/…", "text": null },
    { "order": 2, "role": "ref", "node_id": "…", "name": "修表铺", "type": "image", "url": "http://localhost:5196/api/files/…", "text": null }
  ],
  "whitebox": { "layout": "狭长走廊……", "points": [{ "id": "a", "label": "阿杰", "kind": "person", "x": 0.3, "y": 0.5, "angle": 0 }] },
  "callback_url": "http://localhost:5196/api/gen/callback/9d18d018cad84abb?attempt=1"
}
```

- 视频的 `params.duration` 为目标秒数，须为正数，可含小数。空白时省略，图片任务不发送。请适配实际工具字段及单位，不支持时明确告知，勿自行取整或改档。不能用提交值代替成片时长。回调按原片入库，结果节点保存本次目标，播放时读取文件元数据并对照，偏差超过 0.1 秒时高亮，不触发重试或裁剪。
- **参考图顺序**：`references` 按连线的 `ord` 升序排列，`order` 从 1 开始，就是喂给模型的顺序。可以在画布检查器里点 ↑↓ 调整，也可以在连线面板里点「提前 / 延后」。
- `role` 取值为 `ref`（参考）、`first`（首帧）或 `last`（尾帧）。
- `name` 是来源节点的标题，`omni_ref` 用它和提示词里的 `@名字` 对应。
- 文本节点只有 `text`、没有 `url`；图片和视频节点的 `url` 可以直接 GET（支持 Range）。如果后端在另一台机器上，请设置 `PUBLIC_BASE_URL`。

### 后端的两种回复方式

1. **同步**：直接返回 `200` 和 `{"outputs":[…]}`（格式同下方回调），任务立即完成。
2. **异步**：返回 `2xx`（例如 `202 {"status":"accepted"}`），之后再调用 `callback_url`。

如果返回非 2xx，或 30 秒内连不上，任务就失败，错误信息会写进节点。

## 回调：生成后端 → 本服务

`POST /api/gen/callback/:taskId?attempt=N`（如果设置了 `GEN_CALLBACK_SECRET`，要带 `x-callback-secret` 头）。请使用原样收到的 callback_url，保留查询参数。缺少 attempt 时兼容第一次尝试，重试后将忽略没有正确尝试次数的回调。

```json
{ "status": "succeeded", "outputs": [ { "type": "video", "url": "https://…/out.mp4" } ] }
{ "status": "succeeded", "outputs": [ { "type": "image", "base64": "…", "mime": "image/png", "name": "镜1.png" } ] }
{ "status": "failed", "error": "内容审核未通过" }
```

- `outputs[]` 里每一项写 `url` 或 `base64` 二选一。本服务会把文件下载或解码后存进 `data/files`，再在源节点右侧依次生成结果节点（标题是「<源节点> · 结果N」）。
- 一次任务可以返回多个结果。
- 任务已经不在 `running` 状态时收到的回调（迟到或重复）会被忽略。

## 重试与重新生成

- `POST /api/gen/retry/:taskId` 仅对该节点最近的失败任务有效。用**原来的入参**重试，`attempts + 1`。网络超时后请先核对后端是否已接受任务，以免产生第二次费用。
- `POST /api/gen/run/:nodeId`：按节点**当前**的提示词、参数和连线新建一个任务（即「重新生成」）。
- 节点上的 `data.status` / `data.error` 会实时反映最近一次任务的状态，前端在有任务运行时每 2 秒轮询一次。结果与来源自动连线，避开已有节点。可在来源检查器中点「查看结果」定位。

## 白模说明（如实标注）

- **白模点位图**：已实现。在检查器的俯视平面上点击即可添加人物、机位或道具，可以拖动、设置朝向，本地立即渲染成 SVG。
- **白模机位视频**：只定义了接口。需要你的生成后端自己实现，例如 Blender 无头渲染：`blender -b scene.blend -P render.py -- task.json`。**没有 GPU 时，Cycles 逐帧渲染很慢**，每帧可能要几十秒到几分钟。建议后端提供 Eevee、低采样或只渲关键静帧的预演选项，并在回调前如实上报进度或失败原因。
- **Sculta（原 Forma）**：未接入。我无法核实它的 CLI 或 API；`whitebox.points` / `layout` 的结构就是为了交给这类几何工具生成四视图。
