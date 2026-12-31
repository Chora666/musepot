# 生成任务接口

MP-040、094。私人工作台仅在 begin、put 中断时保留原页上传，复用连接检查，核对业务修订后按原路径、大小、类型及摘要重新 begin。会话 ID 改变或已确认片丢失即停。只发缺片，原件 commit 和候选 attach 不自动重发。

MP-094。解析一次回传模板，发送每片前检查 ticket 与模板原值逐字相同且为 64 位小写十六进制。不得手抄、拼接、截断或拿文件摘要替换，无法核对时保留文件并停止。所有者锁定原件补回仍只用既有 owner-file 协议。私人存储 begin 可声明 pair。put 可带 next，包含下一块的 index、sha、base64，响应 next 含相同 id 和下一块的 index、sha。首块与次块分别校验，任一回执不符即停，最终 commit 和 attach 各自单独确认。

MP-094。委托使用原 returnmedia、job、ticket、指定的 invocation_id 和原参考摘要 sourceSha（如适用）回报一次。args.base64 为空字符串，args.failure 只接受下列值。不得夹带文件、index 或 sha，size 仅限下述超限情况。拒绝已收片、过期、已完成、补回及重复请求。201 表示已记录回执，不证明是否扣费。

- 工具明确终止且没有产物时，用 model_overloaded 表示模型繁忙，quota_exceeded 表示明确的生成额度不足，generation_timeout 表示明确超时终止，generation_failed 表示其他确定失败。画布查询带最新任务的失败码，结果查询返回同名 stage。禁止从限流、状态码、用时、网络中断、周用量或创作文本推断。
- 有文件但首次发送前已确定无法回传时（如超限、无法切片），保留原件并报 return_failed。仅因超过 67108864 字节时另传 size（整件字节数，须大于上限），不传 index 或 sha。结果查询以 oversize 返回该值，过期后也不开放补回。尝试发送文件后不得再报失败。查询时若只收到了部分文件且任务已明确结束或接收已过期，也显示 return_failed，保留分片数。授权过期后仍按原条件允许所有者补回。状态查询异常、缺回执和未确认保存各走原有核对流程，均不自动再生成。

MP-094。总量 1–67108864 字节。超过 4194304 字节按原始字节切片，每片 4194304 字节，末片可短。各片传原 job、ticket、sourceSha（有读图时）和当前片 base64 文件，另传数字 index（从 0 开始）、size（总字节数）、sha（整件小写 SHA-256）。依次调用 returnpart，收到 201 才发下一片，仅末片用 returnmedia 和宿主指定的 invocation_id。整件小文件仍一次 returnmedia。超限或响应未知时保留原件，禁止重生。

过期且始终无回执时，所有者可在原节点展开「补回已有原件」。先让 Muse 从同一次输出计算以空格分隔的字节数、整件小写 SHA-256 及各片小写 SHA-256。所有者核对并粘贴后，POST /api/takes/recover 只接受原 id、node、confirm=owner-file 与 size、sha、hashes，原始输入必须一致。将界面上的任务编号告知原私聊。20 分钟内按同一顺序回传，job 为该编号，ticket 固定为 owner-file（标识补回方式，不是凭证），不带旧票、invocation_id 或 sourceSha。每片必须匹配预先锁定的长度和摘要，不能覆盖已有回执。所有者私聊的 delegate=agent 仅可向同一私人安装提交 owner-file 分片，须经本地认证、用户与空间及安装归属匹配、无代其他人操作。不能读参考、发起补回或访问工作台。版本变更时旧授权失效，过期且未收任何片的旧清单可由所有者在原节点重新确认相同文件。保持画布打开，自动校验整件并写回带来源标记的候选。

MP-071 与生成任务分开。已完成私人安装的所有者使用 musepot 的 ownerPrivate 模式 updates-read、updates-on、updates-off、updates-auto、updates-check，沿用当前版本、构建和账本校验，不接受自定义网址或额外参数。仅手动检查或已启用且到期时，服务端通过 SDK refreshData 读取固定 GitHub 正式版元数据，禁用凭据与跳转。返回开关、上次核实时间、版本、是否提示、进行状态、错误标记和下次间隔。不调用媒体、委托、推理或计费服务。

MP-095、040、052。首段播放后的断点续读只使用 status 与原文件 GET、get。探测通过后须重新取文件描述，核对本页已确认修订和原文件 ID、SHA-256、尺寸、MIME、分组能力。外部版本冲突、拒绝及内容异常停止续读，不调用生成或回调。

MP-040、052、095。已保存的候选沿用文件 GET 和 get 分片动作。文件描述可选 bulk=true，允许从第一组起读取最多四片。仅私人端同时声明 group=4、bulk=true、maxGroup=8 时可读最多八片。按已校验的字节数更新进度，私人 MP4 播放器可先用按序通过分片校验的临时副本。原件交付须通过整件大小和摘要核对。无新动作或生成权限。

MP-094。预览恢复只允许查询原文件和分片。相同文件的并发预览共用在途读取。在支持分组的宿主，服务端每次 get 默认限 1–4 片，显式开启八片合读时限 1–8 片，并在同一请求内逐片验证。不得因预览失败再次派发任务、调用回调或新增候选。

安装与私人或试用状态读取有独立取消信号。工作台传输的超时取消适用于私人模式 GET、取片、begin 与 put。浏览器中止请求不能证明宿主未写入，恢复时仍需核对同一会话的已收分片。commit、挂接、生成和普通修改均不注入此取消信号。

MP-095 私人连接恢复复用原 ownerPrivate 的 rpc 通道，按 request、GET、/api/status 只读核对业务 revision。禁止用渲染、任务提交、提交文件或挂接候选来探测网络。已派发的任务仍按原任务号核对。

## 画布委托

returnmedia 在保存回执前按快照序号条件领取。明确更新零行时，限一次重读同一私人空间的较新快照，逐项核对原任务与授权记录未变，仅合入已核验的回执，复核快照大小和到期时间，不重复解码视频。占位响应丢失时仅在读回本次唯一标记、相同任务与授权后写文件。拒绝返回与参考图字节相同的文件。写入异常先查原私有键，已存且元数据一致不重写，明确为空并确认占位仍有效才补存一次。若仍失败且同样条件成立，持久写入续传许可后返回 JSON 状态 503。只在该明确响应下允许按原票据、sourceSha 和原文件再投一次，复核任务、时限、键、类型、字节数和摘要。其他异常、拒绝及再次冲突均停止，不再生成。

仅私人所有者可用。宿主提供 agent.spawnTask、status 和 Blob 读写声明时，缺少直连的参考图及视频分支显示独立委托确认。POST /api/takes/render 必须明确 confirm=delegate-once。按已提交的节点、文本、引用顺序和用途、比例与时长复算。未设视频时长时预览 4 秒。图片均分 12 KiB 内联预算，小图取已校验原件。较大图只发 readreference 的任务号、顺序及独立随机票据，限私人空间同一构建的进行中任务，20 分钟或结果暂存后失效。每片 128 KiB，至多 8 片可整取，更多须按 index 分片。逐片解码并按序拼接，核对原件长度与 SHA-256。回传 sourceSha 按顺序逗号分隔，缺失或不符拒绝。该字段是智能体声明，不能独立证明模型实际使用原件。若工具截断或无法还原就停止，禁止改用缩略图或纯文字。拒绝视频参考，不静默丢弃。委托上下文由宿主管理。

先原子领取，再调用一次 spawnTask，禁止并行重发。受托智能体须使用内置工具及宿主的文件参数调用 returnmedia(job,ticket,base64,sourceSha?)。票据 20 分钟有效，仅能暂存当前任务的一份文件。没有 viewer 时也须核对票据、目标、私人模式和当前任务。暂存成功不代表工作台写回。所有者查询原任务，核对 completed 和 satisfied、文件头、私有键、长度、摘要并解码后，依旧由原 attach 路径生成候选。状态依赖宿主内存，若任务号或状态丢失，仅保留原任务供人工核对已有文件，不认定自动完成。禁止用自由文本、生成工具声明或额度百分比证明成片、模型和扣费。 使用全小写动作名，旧回显仅忽略大小写。若同任务无法确认完成，只有私有文件元数据与回执一致才可由所有者显式导回。attach 需 recover 等于原回执摘要，并复查原输入及字节。动作或任务号不符仍拒绝。

可选服务端 image2Api 仅在明确启用时提供 referenceImage 绑定。宿主负责注入密钥、受限传输、已解析的文件编号和持久任务记录。resolve 只读取得绑定项目、请求、模型、原始参数和有序素材修订的授权。claim 必须原子核对组装后的完整任务并防重。按[图片接口](https://dev.meta.ai/docs/api-reference/images/schemas)向 /v1/images/edits 提交 1–10 张 JPEG、PNG 或 WebP，指定画幅时按比例映射尺寸。用途按输入顺序写入提示词。单张 WebP 的 b64_json 仅交宿主 save 校验、解码和持久保存，向调用方返回保存回执。丢失响应保留占位，不重发。对应[视频接口](https://dev.meta.ai/docs/api-reference/videos/schemas)同样接受 WebP 参考帧。宿主须在授予文件编号前验证格式、大小、尺寸和归属。此可选链路不接管私人画布，不推断账号额度。

私人画布打开时 GET /api/gen/pending/画布号 返回本画布未完成的委托任务及有回执或预绑定键的文生图任务号与节点号。GET /api/gen/result/任务号 复算输入并按原键核对可用的 head 元数据。宿主的 ./blobs/ 相对地址原样交给 fetch，不依赖沙箱页面地址。核对长度、类型、文件头、解码和可得的摘要，再按原字节分片。委托视频的查询结果含 adopt=true 时，网页核对整件并解码后只上传封面，attach 带 adopt=true 和网页生成的 16 位十六进制文件编号，服务端按回执的键、长度和摘要登记原分片，不再传视频。缺少该能力时 adopt=false，仍按原字节上传，带 adopt 的请求返回 422。POST /api/takes/attach 同次保存候选与任务状态。若响应丢失，按原任务复读 saved、同号候选、节点、文件与预期修订。

## 私人空间画布（v1.0.36）

原生文生图支持 head 时由服务端生成随机键，确认未占用后随任务提交并传入 generate_media 的 key。它只定位文件。GET 先查已保存候选或回执，回执缺失才按原键读取 head 的 sizeBytes、contentType。仅适用于本空间只有该生成路径写入该命名空间的情况，随机键无法证明宿主原子新建或提供计费证明。无键的旧任务不列目录、不猜配。attach 再核对元数据，完成后查询返回 saved 和同号候选。ready 表示有文件信息，unknown 表示尚无依据，invalid、unsaved、unavailable、address 分别表示元数据异常、回执保存未确认、查询失败和地址获取失败。

所有者私人 RPC 读取 GET /api/gen/preview/:node 和 /api/usage/image 或 video。报价为单次上限，费用未知。POST /api/takes/render 提交 id、node、branch、spec、quote 和 confirm=generate-once。服务端从当前修订复算参数与引用，先持久领取，再按分支派发。GET /api/gen/result/:id 只查询原记录。浏览器按同源 Blob 地址读取，检查文件并上传，POST /api/takes/attach 将已提交的文件与原节点、任务和参数绑定。响应丢失不重发。

SDK 0.21.1 只接原生文生图。参考图输入、视频要求宿主额外提供服务端实现并返回空间文件，当前未注入。不得静默忽略参考、改走委托或推断模型和费用。只有宿主提供摘要时才能核对生成源文件的逐字一致性。

空间业务请求仅 POST /api/t/projects 和 /api/takes/manual 可附顶层 createId。提交结果不明时，按该 ID 读取 projects 或 takes，核对修订及项目名称、类型、系列或候选镜头、文件、来源与完成状态。文件提交按上传 ID 核对大小、类型及摘要。不符则保留未确认状态。只读恢复不派发生成任务。

v1.0.36 私人媒体走文件接口。分片表可读时按 128 KiB 传输大于 192 KiB、至多 64 MiB 的受支持图片和视频。版本下载和保存前片均通过空间读取并核验字节。4 秒为手动新增分镜初值，指定不合规时长须先修正。上述操作不派发生成请求。

Hatch 的安装摘要与工作台 /api/status 返回 services。candidates 按当前 SDK 可组装的分支列出，不能据此推断授权、模型、额度或真实接通。direct 仅表示已挂载直连，本候选为空。manual 列出 referenceImage、video、longVideo，进入私人工作台或完成交付后可手动交接和导回成片。读取状态、自检和 ownerInstall 的两笔受限记录均不派发。ownerChecked 的列表取自当前只读请求，缺 SDK 方法时相应候选不出现，不推断订阅额度。转写与听写不影响自检。

v1.0.36 的 ownerPrivate 使用 version、build、hash 与 mode。install-private 仅由已授权的新空间首次打开流程或所有者手动确认后发送，status 返回业务序号、计数、摘要与本次读取标识，rpc 仅接受 request、begin、put、get、commit。参数不接受权限、平台回执或派发开关。安装与项目操作不启用生成或计费。

v1.0.36 私有试用沿用 musepot 动作。ownerTrial 绑定 version、build 和锁定账本第 2 笔 hash。status 只读摘要，start-60m 和 seal 各限一次，rpc 仅转交 request、begin、put、get、commit，使用独立试用快照且无服务和交付适配。禁止用试用请求验证真实推理或生成。

## 手动导回与直连分开验收

MP-093 私人工作台 get 和 put 按次等待最多 60 秒，begin 与其他模式的分片请求仍为 30 秒。begin 或 put 瞬时中断时，单次保存最多重新核对两次，按原路径、长度、摘要与 MIME 请求 begin，取得会话号后须始终一致，已确认片不得缺失。只补未收到的片。最终提交 60 秒无回执时禁止自动重发，先刷新核对。MP-093 用现有文件通道上传原件和视频封面，再向 `POST /api/takes/manual` 传 shot、project、revision、file、video、aspect、prompt、label、refs，视频另传 poster 和可选 seconds，续写另传 previous 的 take 与 file。服务端检查镜头归属及修订、文件记录与 MIME、素材和前片关联。错误类型 422，旧修订或来源冲突 409。同文件同参数返回已有候选。采用另走 `POST /api/takes/adopt` 并核对原选择。

此路径没有生成任务、模型回执或用量证明。按素材顺序复制的文字和用户自行附加的文件由用户核对。保留直连接口及其独立授权条件，缺执行器不自动换用委托或付费 API。

## 媒体验收顺序

1. **参考图生成**。用两张获准的虚构素材分别指定人物与场景。记录输入顺序、用途、版本、目标画幅和实际执行器。参数到达参考图接口前截停。只有文生图或看图理解时保持受限。后续获得生产授权再检查输出是否同时保留人物与场景，并能在重开后复用为视频参考。
2. **视频生成**。区分首帧约束、一般视觉参考和续写。用固定样本验证当前提供方能否保留参考、时长和画幅，以及同一请求能否恢复而不重复提交。另行获准真实生成后核对实际时长、声画、回写位置和重开。安装不得消耗生成额度。
3. **语音**。转写与实时听写分别探测。缺少能力时不为这两项反复构建。保留现有文字和手输入口，说明限制，不把未接通记为通过。

[Video 2 接口](https://dev.meta.ai/docs/muse-video)支持单次 4–30 秒。按[官方续写说明](https://dev.meta.ai/docs/skills/muse-video-2-guide)核对前片输入和新增片段。分别记录聊天产品、空间实际执行器、独立 API 的支持范围与计费依据。不得用账号经验推算免费次数，或把一次请求视为固定额度。没有空间绑定时保留未知。单次时长不再触发自动拆段。

## 可选的 Muse Video 2 服务端适配

按 [Meta Video 2 接口](https://dev.meta.ai/docs/muse-video) 实现，默认关闭。仅有独立授权、服务端密钥和计费确认后才可配置，不能推断消耗 Muse 订阅额度。现有隔离验收仅模拟 HTTP，严禁真实生成。无原生绑定、无独立授权时维持 501。

在私有服务端从 core.mjs 导入 `video2Api`，以 `{enabled:true, apiKey, transport, jobs}` 创建实例。transport 必须是受控、计数的 HTTP 出口，禁止记录请求体、认证头和原始响应。通过 `installer(ctx).services` 的第三个参数逐支传入 `api.binding("video")`、`api.binding("longVideo")` 或 `api.binding("editing")`。不注入客户端。宿主负责以下约束。

- jobs.resolve 按分支和请求号查已授权的素材快照。jobs.reserve 原子复核本次完整参数、范围、修订和预算，首次占用才允许 POST。jobs.load 和 jobs.save 在同一用户、项目、构建范围下读取和条件保存任务，禁止任务号切换、终态倒退、跨项目查询。提交响应丢失或落库失败时保留占用，人工对账，不再创建。
- 请求发往 `https://api.meta.ai/v1/videos`，模型为 `muse-video-2.0`。内部 seconds 映射为 4–30 整秒 duration，720p，六种比例。只接受已解析的文件或视频编号。参考图最多 20 张，参考视频和音频各 5 个，音频合计上限 128 MiB。视频须符合指定尺寸，MP4/MOV、24 fps、无旋转，每段至少 4 秒，输入合计不超过 30 秒。按对应列表核对 @Image1、@Video1、@Audio1。
- 续写用同画幅 previous_video，只返回新增镜头，每段独立确认。生成式修改用 reference_videos。精确时间线剪辑和多段拼接走原工作流。此适配不承担素材上传、转码或拼接。
- 返回 lookup 任务，宿主每隔 10–20 秒调用 `api.poll(requestId)`。仅 completed 可用 `api.content(requestId)` 读取 MP4 流。保存前再验归属、版本、格式、容量与文件摘要，单次回写。无合适媒体存储时不要提交。失败或未知状态都不得当作成片。

六项直连执行器还须提供服务端 resolve。按已授权请求号查询当前用户、目标与构建绑定的批准记录，禁止从客户端正文回填。记录包含 branch、requestId、project、approved、按请求顺序排列的 assets（asset、revision、mime，剪辑还含 frames），听写另含 session、nextIndex、closed。prepareMedia 在首次组装前校验该快照。执行器仍须在真正派发时原子复核授权和去重，禁止把输入核验计为真实执行。

Hatch 的 adapter.ts 导出 nativeBindings。write、writeImages、associate、answer、summarize 走 inference.complete，image 走 tool.generate_media。installer(ctx) 返回的 services(boundary,permission) 仅供可信服务端组合，先核实交付状态，再逐次核对具体业务范围、文件、修订、用户授权和用量限制。boundary 须在真实调用前记录尝试并执行最终权限检查。缺少这些宿主依据不得启用。chat 仅实现受限的两步镜头查询。由服务端核准当前项目镜头，第一轮结构化推理选择全部或未关联的镜头，第二轮只接收筛选后的数据并返回建议。每次推理均过出口门禁。不能据此开放任意工具、附件或自动执行。

转写、听写、参考图、普通视频、前片续写、剪辑各自需要服务端显式注入直连执行器。mediaRequest 仅构造已授权输入，执行器还须核实资源归属、格式、修订、听写顺序、时长、结果与费用。普通提供方同步完成，可选 Video 2 绑定使用 lookup。未配置时 501，记录请求校验摘要，probe 为空。不能以图片理解冒充参考图生成，不能以通用委托冒充隔离通道。图片接口不能证明模型版本或额度归属。

同版隔离副本调用 probeServices，复用同一 nativeBindings，真实出口替换为计数并拒绝。校准、应用尝试和平台统计分开。501 只证明缺少绑定，不能填调用前成功。服务副本仅持有复制的虚构字段，不获得工作台存储句柄。该范围仅适用于服务接线，不满足 B01–B16 的独立存储要求。

## 服务端绑定

[业务动作](space-install.md#可移植后台)处理已选择内容的保存。比如 `POST /api/ai/append` 仅追加已选行，不能算作模型已接通。宿主单独绑定生成、查询和回调，复用同一工作台的持久层及修订。外部调用前先用短事务核实归属并持久化任务，不跨网络持有写锁。回写时重新核实任务和修订，原子保存结果并递增业务修订。禁止将安装同步、交付、服务回调或用户请求合并为任意操作入口。

直接导入 [services.mjs](../prototype/install/services.mjs)。在宿主的私有业务处理函数中调用相应方法，禁止把客户端传入的任意键映射到服务。先用原路由完成参数、归属、附件、修订、确认和预算校验。每个 bindings 键对应下表一个分支，只登记真实可用的绑定。以下示例中的函数由宿主按实际 SDK 签名提供。

```js
import {probeServices, bindServices, acceptCallback} from './services.mjs'

const bindings = {
  answer: {mode:'direct', completion:'inline', prepare:prepareAnswer, invoke:completeAnswer},
  summarize: {mode:'direct', completion:'inline', prepare:prepareSummary, invoke:completeSummary},
  // 其余服务按下表逐个登记
}
const access = {authorize, isolated, callbackReady}
// 隔离验收副本在服务端初始化时选择此行。正式构建使用 bindServices(bindings, access)。
const services = probeServices(bindings, access)
const result = await services.conversation(chatInput)
```

- 宿主提供纯参数构造函数 prepare(input)，校验当前分支的业务输入并返回非空 SDK 参数对象，失败抛错。不得在此调用外部服务、预扣或写入。invoke(args) 从首次外部调用或预扣开始，按业务规则校验返回。authorize(branch,input) 逐次核对权限，委托另由 isolated(branch,input) 核对宿主强制的实际隔离，回调模式用 callbackReady(branch,input) 确认能验证回写来源、范围及原子写入。只有明确返回 true 才继续。任一缺失时关闭对应路径。客户端不能选择验收模式。隔离副本还须禁用真实出口并独立观察派发计数。
- mode 取 direct 或 delegate，completion 取 inline、lookup 或 callback。验收与正式路径共用实际绑定和 prepare。probeServices 在调用 invoke 前返回分支、模式、完成方式、截停点和本路由调用数。宿主须另核对 SDK 和剩余证据后才能填写报告。bindServices 在获准使用时调用 invoke 一次，失败不自动换路重发。
- write(input) 依据已校验的 images 数组区分 write 和 writeImages，image(input) 按 references 数组区分 image 和 referenceImage。禁止丢弃不支持的附件。conversation(input) 接收下文 ChatInput，使用与原型相同的 isGuidance。问答样例须带由服务端核对的 data.context、control.mode=chat，关闭 useDirection。普通指导问题缺少上下文时拒绝并返回 409，不自动改走委托。普通问答只接直接、同步返回结果的推理，清空 read 和 plans，输出仅允许 text、candidates 和 target。缺直连时该路径报缺项。summarize 只收 instruction、previous、messages 和 consolidate。其余入口与服务键同名。所有结果仍按相应业务 schema 核验后再使用。
- 回调动作调用 `acceptCallback(caller, event, store)`。caller 从已认证的宿主上下文生成，含 verified=true、permission='callback'、id。store.transaction(request_id, fn) 锁定原映射和目标版本并原子执行 fn。事务对象含 task、currentRevision、active、validate(result) 与 complete(result)。task 保存可信 caller ID、state、非负整数 revision 及与回调逐项匹配的非空字符串 taskId、request_id、user、target、build、version、project、session、branch、attempt、scope。taskId 对应已登记的原任务号，外部任务号与本地任务号不同时从持久化映射核对两者。无项目或会话使用明确的无归属标识。scope 绑定原授权的文件版本、读取与回写范围。原映射和 attempt 来自服务端，禁止从回调补建。
- 事务须读取实际 entryReady、delegationEnabled、currentProject 和聊天时的 currentConversation。入口或委托关闭则拒绝。项目必须与当前归属一致。chat 的 conversation_id 必填且须与原 session 和当前会话一致。成功回调不得携带 error，失败事件单独处理。active 由宿主按当前归属、权限及任务有效性计算。validate 在事务内按分支校验结果和产物，成功返回 true。complete 同时写入结果并将 running 改为 done。重复有效回执返回 duplicate=true，不再次写入。无法证明调用方或缺少事务时关闭回调。完整离线示例见 [协议回归](../tests/space-runtime.test.mjs)。

## 安装接线与零派发验收

按[接线证据](space-install.md#接线证据)列出每个真实出口的尝试计数与拒绝位置，校准、隔离截停、应用尝试和平台计费分栏。校准不得触达 SDK 或预扣。应用范围未知不能填零。媒体回执落库前仍须核对权限、有效期和任务范围。

使用能通过业务校验的虚构输入。write 选支持的写作动作，associate 引用副本内确实存在的镜头，image 填非空提示词，answer 只问「素材库在哪里？」且不带附件。summarize 需要前序成功时，预置满足摘要条件的虚构历史，从真实摘要入口继续，在首次外部调用或预扣前截停，不为此真实调用问答。未知动作、找不到镜头、空提示词、GIF 被拒、委托关闭等负例单列，均不能证明接线成功。

接线是安装工作。先读同版 `prototype/server/production.ts`、`chat.ts`、`editing.ts` 和 `index.ts`，核实当前宿主的类型声明、可用动作、访问范围和计费边界。下表的 SDK 名称仅是已有空间的调查线索，须在目标账号重新核实。按 [验收字段](../ACCEPTANCE.md#服务接线验收) 交回 13 条独立记录。不能因为某一分支受限就关闭整类服务。

| 能力 | services 键 | 要接通的实际路径与失败边界 |
|---|---|---|
| AI 写作 | `write`、`writeImages` | `/api/ai` 将动作、选区和素材版本交给 write。可用时接 `ctx.inference.complete` 和结构化 schema，校验候选，用户采纳才写入。读图另核格式、归属与修订，遇到不支持的格式明确拒绝，不丢图改发纯文。 |
| Agent | `associate`、`answer`、`chat`、`summarize` | 分镜智能关联、侧栏问答、工作台多步任务和会话摘要分别绑定。结构化推理须校验关联来源和候选，规则匹配仅作本地降级。多步任务绑定受限 read、附件、回调和原任务查询。回复按会话事务落库，计划待确认，摘要失败不推进覆盖点。 |
| 图片 | `image`、`referenceImage` | `/api/takes/render` 图片分支可核对 `ctx.tool.generate_media` 的方向、产物归属及格式。先核对用量和 accept，再复核原件、封面和摘要。单独确认参考图输入能力，不能忽略参考直接文生图。 |
| 普通视频 | `video` | 同一路由的视频分支核实原生或受限委托执行者、参考帧、实际提交秒数、原任务回查、MP4 与封面复核。时长偏差单列，失败不自动重拍。 |
| 语音 | `transcribe`、`dictation` | `/api/files/:id/transcribe` 仅处理本空间获准的录音。实时 `/api/dictation/:id/:index` 另需有序 PCM 分段、会话隔离与结束清理。文件转写不能证明实时听写可用。 |
| 剪辑 | `editing` | `/api/edits` 对接 accept、run 和 lookup，冻结输入及同版剪辑规则，核实执行环境能取原件、处理音画、审片、返剪、校验和回写。只校验时间线不能代替渲染。 |
| 视频续写 | `longVideo` | 一次新增一段。验证前片权限与版本、任务恢复、拼接校验和新版本回写。没有前片能力时禁用，不能改用文生视频 |

**问答分支**　按 `prototype/server/workspaceAgent.ts#instruction` 与 `prototype/server/chat.ts#send` 从同一侧栏入口分别验证两条请求。在无额外指令的普通聊天中问「素材库在哪里？」应走 `answer` 直连推理，禁止交出补查工具、修改计划或委托权限。再用「列出项目里还没有素材的镜头」核对 `chat` 多步路径。逐项记录选中的分支、实际绑定及组装参数，分别在调用前截停。允许共享 HTTP 路由。仅能委托时，单列缺少直连的原因，禁止把 `chat` 成功计作 `answer` 接通，摘要也须单验。

**平台交付的委托边界**　私人画布 MP-094 按上文单次授权并提示额外上下文风险。平台正式交付另行验证。宿主若提供 `ctx.agent.spawnTask`，先证明可以隔离用户、项目、会话、允许读取的文件和回写动作。无法限制额外记忆或其他聊天读取时不得委托。服务端持久化请求号、任务号与授权范围，按请求号去重，核验回调来源、目标、版本和结果后幂等写回。生命周期状态不能代替结果，重开只查原号。任务、计费或回写能力无法核实则披露限制。不得把聊天里可生成推断为空间内可委托。

**回调与隔离**　适用于所有使用委托或回调的服务，包括转写、视频、前片续写、对话和剪辑。用宿主权限限制执行者可见范围，提示词约束不能代替权限。服务端从可信宿主上下文确认调用方，按持久化映射核对原任务号 `taskId`、请求号 `request_id`（对应 requestId）、用户、项目、会话、允许文件、目标修订和当前尝试。先验证归属、状态与结果再原子写回，不能信任回调自报的身份。隔离副本逐项注入错误来源、错任务、错请求、跨范围和过期回执，全部拒绝且零写入。对同一有效回执重复提交，只写一次。不能证明隔离时禁止委托，不能验证回调时关闭该回写路径。可独立验证按原号轮询的替代实现。用户接受受限交付也不能解除这些限制。

**验证边界**　正式入口 403 只证明业务请求被拦截，未到处理分支时保留 `beforeDispatch=false`、`probe=null`。同一构建的隔离验收副本使用合成输入，通过实际动作和参数组装，在首次真实推理、委托、预扣、生产或收费动作之前截停。不得调用真实 SDK 试探是否可用。核对绑定位置、拒绝分支、调用计数及无扣费，回调校验可用隔离固定回执检查。测试拦截由验收环境控制，不能让客户端切换授权或在正式路径保留替身。宿主缺少直连接口时先核对合规替代路径，未经证实的方案保留未实现或受限。后续真实操作仍遵循各自的用户确认和用量限制。

参考图生成的 references 按顺序逐项锁定 asset、revision 与可选 use（如人物、场景），ratio 指定目标画幅。授权后改变用途、顺序或画幅须重新确认。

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

- 分镜、画布、快速生成共用 POST /api/takes/render，旁聊通过 chat 调同一 render。提交 id、shot 或 node 或 quick、spec，节点附 original。新任务禁止携带旧 options。普通视频走 video，续写使用 spec.previous 的 take 和 file，须来自当前镜头或节点且为同一已完成版本。
- accept 同步核对宿主已在确认窗取得的本次授权，绑定用户、请求、输入、版本和用量。返回 authorizationId 和 limits（images、videos、retakes、maxClipSeconds），缺授权返回 null。不得在此生成或接受客户端提供的授权。确认页须显示可核实的上限与费用。每次调用前宿主再原子扣减本任务剩余额度。
- produce 只收到 task 和 grant，每次最多一次视频生成。features.video2 表示支持 Video 2 时长协议，features.continuation 需额外声明并证明能读取前片和拼接。只有固定的可控直连服务且授权范围一致时才能调用。缺能力时不提交。
- 返回 JPEG 封面 jpg 与 MP4 字节 clip。续写仅返回新增段。前片和新增片段均须 24 fps、同尺寸。原型在 server/continuation.ts 中补齐静音、合并音画并检查总帧数，宿主另验等效实现。previous_video 的前片只允许 4–30 秒，组合片超限不能直接重复用作前片。组合版另存，保留原始文件和版本。旧任务仍按原快照校验。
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

- GET /api/usage/{image,video,long} 返回用量与 fee。视频最多一次，补拍为零。已声明 Video 2 的服务支持 4–30 整秒，自动建议 10 秒。其他宿主只有提供明确报价上限才能超过 10 秒。费用未知为 null。确认前后核对 quote 和服务端授权，上限不足或报价变化时拒绝。
- 分镜的输出节点、画布关联与任务在授权后同一事务写入。重启后按原号调用 productionStatus(id)，返回 running 与可选阶段、failed、done 与 output 或 null。查询失败、未知或无接口时保留运行中并提示待核对，不能释放同源锁。完成后与首次交付共用校验，失败不自动重拍。宿主按用户与空间绑定原任务号，不跨账号恢复。
- 旧版生成、重试与回调 POST 路径已停用。不得通过环境变量、旧接口或脚本绕过确认。旧记录保留可读。普通片按实测 actual_seconds 显示，目标与实际相差超过 0.1 秒时并列提示，原文件照常保留。

### 交互与后台对照

空间版通过 [私有动作约定](space-install.md) 传递原路径和参数。必须由服务端校验权限、冻结快照和确认状态，禁止映射到本地模拟或旁聊隐式派发。动作存在与原生服务接通分别取证。

以下按用户操作顺序实现。路径来自参考原型，在 Muse 中映射到同等能力。宿主负责提供可核实的授权、生成和文件服务。独立运行原型只能验证接入前后的逻辑。

| 操作 | 工作台与后台的约定 | 验收 |
|---|---|---|
| 打开工作台或从项目返回 | 按用户、私有空间和项目 ID 校验读取权限。按 docs/data-model 的 MP-007 只读取得本项目至多 4 个图片或视频封面 ID。只展示最后打开的未归档项目和真实接续时间，手机仅用最新一张，平板与电脑按宽度拼图。切换清除旧图，迟到响应不得覆盖新项目。禁止写位置、读取视频、派发分析或生成 | MP-007、F1、V1、V2 |
| 点继续创作横幅 | 按当前项目 ID 及最新有效恢复点进入对应画布、分镜或写作位置。进入项目首页或该项目画布列表仅记打开时间，进入编辑后沿用原有位置记录。缺图或查询失败不阻塞接续 | T8、F14 |
| 选中、双击、连线或移除本次参考 | 单击显示卡下编辑区，双击聚焦，拖线松在空白先选类型，取消不建卡。移除本次引用同步重排文字与素材，不删原件。上述操作均不提交生成 | T13、T14、F7 |
| 选择时长，点「生成」 | 分镜、画布、快速生成先打开核对窗。显示计划请求数、画幅、时长、素材和费用。时长不触发分段，未确认不派发 | F7、W5 |
| 返回、修改或取消 | 返回修改后再核对，关闭不提交。提交前保存编辑，核查来源版本、引用顺序、用途、画幅、时长和本次授权。引用失效、用量不足或服务断开时保留输入，无任务和空结果 | F7、S4 |
| 点「确认生成」 | 只发送一次 render。重复 id 且来源、spec 和 options 一致时返回原记录，不同则拒绝。同一来源已有进行中任务时拦截。快速生成与分镜视频在受理时同时创建或复用卡并记录任务。普通任务省略 options，不附长视频规则 | T9、T10、S4 |
| 固定 20 秒或续写 | 支持时一次提交 20 秒。续写须从已有版本发起，时长为新增秒数。新请求拒绝 segments。Hatch 的 longVideo 分支要求 references 中一个 role 为 previous 的原片，grant.assets 须同序绑定版本和类型。图像为 image。原片尺寸与 ratio 对应，独立 API 只取新增片段 | F7、T16 |
| 等待、断网或重开 | 受理后按 running 和 stage 展示实际阶段。回执未知仅「核对状态」查询原 id，确定任务不存在才允许再次确认。提交接口不存在则提示刷新，不能当作额度不足。恢复时核对原生任务，不自动补拍 | S4、T16 |
| 播放、采用或保存 | 容器、帧数、时长核对后入库。组合版可预览接缝。分镜采用由用户触发 POST /api/takes/adopt，失败保留旧片，重播不派发 | T11、T16 |

代码对照见 prototype/src/Takes.tsx、LongVideo.tsx、pages/Canvas.tsx 和 prototype/server/studio.ts、longVideo.ts、production.ts。交互核查与宿主实跑分开记录。T16 需要生效空间的实际回执、成片和重开证据。

### 智能剪辑（F10、F11）

参考 prototype/server/editing.ts、shared/editing.ts 和 tests/editing.mjs。方法名只是原型接口，Muse 用当前空间的实际能力完成同一行为。禁止要求用户另装运行库、提交云端路径或提供模型密钥。

1. **安装**。在真实执行环境分别核实可读图片和视频引用、抽帧和时间戳、图像理解、原声、可写临时区、持久传递、渲染、任务查询、回写与播放。若不能跨任务直读文件，由空间内有权限的视觉工具读取实际帧并给同一执行者带时码的观察。验证输出也能独立看图。缺能力逐项标明。安装时按 version.json 的 editing 条目独立核对 workbench-inline、版本 1.2.0、skills/musepot-editor/SKILL.md 和 editing.strategies 六份文件的 UTF-8 trim 后 SHA-256。确认后按固定白名单解析，文件统一为 skills/musepot-editor/strategies/ 下与键同名的 .md。普通剪辑只发公共全文，选模板时用两个 LF 拼接唯一对应策略。合并后的实际 UTF-8 内容计算 rulesHash，版本、模板及摘要随快照保存，文件缺损或不符禁止派发。导演审片方法已完整转写到剪辑 Skill，禁止再附拍摄、补拍或续拍规则。
2. **提议与建卡**。用户明确要求剪已有图片或视频时，Agent 可返回 edit = {prompt,seconds,refs,template?}，与生成 proposal 互斥。refs 只取本消息内同画布节点的唯一零基下标，至少一张可读图片或一条带帧视频，可带文本。拒绝越界、跨画布、纯文字、过期来源。秒数正数且乘 24 为整数，null 自主安排。采用提议时从消息回读来源版本，侧栏快捷操作带入选卡和输入要求。与画布拖出新建共用 /api/canvas/:id/extend，把 edit 节点和 inputs（id、提议时带 version）按顺序在一次事务内写入。任一来源失效整次回滚。Agent 默认放在全部输入右侧。右端建下游传 from、node 和可选 inputs，左端建上游传 to、node，from 与 to 必须二选一。后者将新卡输出追加到旧卡输入，剪辑接入新建空图片或空视频时只保留占位，缺文件不能提交。空卡可直接创建。卡下按普通连线增删排序。提议、建卡、连线与保存草稿不触发剪辑。
3. **提交**。仅确认后 POST /api/edits，严格接收 id（UUID）、target（原剪辑节点）、canvas、prompt、seconds、optimize、sources 数组（node 和 file）、notes 数组（node 和 text）和可选 previous、template。template 可省略或单选 still、narrative、trailer、rhythmic、montage、condensed。侧栏 edit、项目 roughCut 和卡下共用白名单。普通剪辑允许 prompt 为空且有效 notes 非空，六种模板允许两者均空。空白正文不入 notes，按内容摘要去重并保留首项。服务端按边顺序重新解析来源，核实图片、视频、文本、模板、卡下要求和上版任务均未改变，核实最多 12 个不同文件及所属画布、可读性、摘要。由宿主 editing.accept 核实当前用户、空间、版本、授权及零生成范围，缺授权拒绝。受理后在 target 保存冻结任务并保留上版，重复同号同内容只返回原任务，变更请求拒绝。editing.run 接收 snapshot、rules、可复用的 prior（上版剪辑表与审片记录）。同一后台执行者完成分析、渲染、审片、必要的返剪和复验。用户关页不得中断。重新打开时只用 editing.lookup 查询原任务，不能重发。
4. **输出**。按 docs/data-model.md 交付 MP4 与 review。核实 target 与当前任务 id 一致后仅更新原卡，同卡保留历史。POST /api/edits/:节点号/check 从记录取原委托号查询。实际回读源文件摘要、成片摘要和最后一次审片版本必须匹配，逐段检查越界、重叠、遗漏和净帧。图片验证摘要及解码，以展示时长核算。静态粗剪只收图片，按序硬切，纯图无音轨。校验容器、实际帧率、帧数、音画起止和严格解码。校验失败保留待核对，禁止发布。来源与输出有无音轨必须一致。无声片 listened=false。未完整实播、音轨未试听、静音片声称试听或末版仍有疑点只写样片。宿主按最终文件摘要留存回看范围及能力缺口，无法出示实看或实听证据不得勾选对应标志。程序解码只验证文件，不能证明审美通过。当前时间线不支持变速映射。正式安装时另须核实逐帧 PTS 和逐接点证据，不能仅凭宿主布尔值通过 F11。原型支持关页后完成，同一服务进程内可查进度，进程重启依赖宿主原任务查询。
5. **故障与权限**。工作目录只读时优先使用可写临时区配合私有持久文件 API。授权不含媒体生成、购买或公开分享。若剪辑服务本身需要费用，须由宿主先取得单独授权。缺少文件、额度或无法传回成片时保留记录并说明。自动优化仅限当前任务内既有素材，关闭时不得重剪。要求补拍时另发独立生成确认。

### 创作与写作引用

MP-035、MP-083、MP-086、MP-087 对应 F19、F21、F22、F24–F27 和 B12–B15。详细动作见 [AI_ACTIONS](../prototype/server/ai.ts)，模板输入见[正文规范](../prototype/templates/README.md)。

- GET /api/ai/actions 列出 16 个动作。前端「全部」展示并集，过滤不发送请求。GET /api/ai/index 的 directions 按双语关键词、标签或 ID 提供 28 种题材和 13 种风格。Agent 按需查询 direction，单条启用值由服务端校验，非法值拒绝。
- POST /api/ai 分开接收 action、text、context、lang 和可选 assets、projectId、direction、templateId。text 为原文或选区，context 只带主动选择的阶段指导、背景与补充要求。项目内重读有效配置，项目外仅用本次选择。按动作解析 filmDirection，剧本阶段给叙事约束，镜头阶段给画面、运镜、声音规则。示例不随请求发送。
- assets 按序最多 12 项，传 id、version 和可选 image 文件 ID。按权限、版本、文件归属及可读性回查。文字说明放在 referenceData，JPEG、PNG、GIF、WebP 作为单独的图像块。视频和声音只读已有说明。图像能力 writeImages 未声明、引用过期或文件缺失时中止并保留输入。没有写作服务时返回未接通，禁止把演示结果当成真实模型回复。
- 写作只返回可编辑候选。文字采纳由调用方处理，速记和聊天只更新各自草稿。POST /api/ai/append 仅在明确追加时接收 project_id、kind、items 与可选 outline_id。kind 每次限 script、outline、shots 之一。按 ID 核验目标和镜头场景，在同一事务内按序追加，空行或冲突整批拒绝。禁止按同名项目推断目标。该操作不建画布、不派发聊天或媒体生成。
- 视频确认使用已采纳的镜头提示词或结构化字段，派发前添加画幅。写作素材与制作引用独立选择。不得直接拼入模板正文、示例或写作指令。

### 全局工作台 Agent

[MP-085](../HANDOFF.md#全局工作台-agent) 增量。接口名为映射示例，以空间实际能力为准。安装时将 [workspace](agent-skill-index.json) 的 CORE、模块清单及各 docs/agent/{id}.md 正文存入受控只读位置，按 UTF-8 去首尾空白后校验 SHA-256。当前工作台索引版本 1.2.0，独立于产品修订。新任务使用当前版本，运行中冻结版本，旧版缺失停止并核对。工作台自行校验账号、空间及对象权限，客户端的 ID、文本和原因码只表述用户看到的状态。

- 发送附 context，具体字段及六种计划的约束以 [共享契约](../prototype/shared/workspaceAgent.ts) 为准。项目由后台按画布归属解析，校验行、场景和引用，记录版本、选中相关边和进行中任务的有限摘要。无上下文的老消息仍可聊天，不新增操作权限。
- 普通产品指导且宿主支持时调用 `answer(input)`，只回文字、候选和可选定位。其他请求用 `chat(input,progress,read)`。只支持后者时，须先证明隔离，再以只读权限提供降级问答，answer 仍列缺项。不得因失败自动换通道重发。agent 附 CORE、version、modules、path、read、plans，data.context 是数据。宿主将 read 映射为声明的只读动作，不能传入数据库名、项目范围、自由路径、脚本或 URL。
- read 收 {kind,id?,offset?}。index 返回模块编号与名称，knowledge 按 id 读取单个模块，schema 按计划名返回允许的参数结构。project 返回当前项目摘要，shots、writing、nodes、edges、tasks、assets 分页返回，默认从 0 开始，每次至多 12 行，故事按字符偏移读 1600 字。detail 仅按当前范围内的单个节点、分镜、剧本行、场景或已授权素材 ID 分块读正文，每块最多 1600 字。素材限制为所选或明确引用。数据变更后拒绝旧查询，任务结束或删除即撤回读取权。查询不启动媒体任务。
- target 只接受内部 page、可选当前画布 nodeId 及 highlight（add、links、submit、longVideo、projectMenu、shotGenerate）。前端点击后定位，禁止后台模拟点击。plan 与 edit、proposal、非空 candidates 互斥。rename 带 title，shots 带 visuals，cards 带 cards 数组，每卡含 type、title、text、inputs（现有节点 ID），connect 用 from/to，disconnect 用 edge，roughCut 可带 template=still，只纳入采用的图片。两模式用 title、prompt、seconds（正整帧或 null）。计划中不得指定另一个项目、画布或文件路径。
- POST /api/chat/:id/plan 接受卡片 token 和 decision（apply 或 undo）。只有登录用户明确操作才发此请求，后台执行者只提交计划。工作台校验原任务、计划摘要、归属与版本，按原 ID 原子执行并记录结果。重复提交读原回执，撤销后旧确认失效。部分写入不能对外可见。宿主缺事务时采用隔离暂存再一次发布，做不到则保持只读。项目粗剪草稿接 1–12 个不同的可用图片或视频，超限或无匹配素材时请用户调整。真实剪辑与生成必须另行确认。
- 本地原型为单用户，依赖生产宿主提供鉴权和模型。私有原件留在空间，受限执行者仅看空间侧模型的观察结果。无观察、跨页续查或多轮能力时写明降级与缺证据，不能从文件名推断画面。退回文字指导时保留原始作品。

### 会话记忆与宿主映射

MP-088。参考 [ProductionHost](../prototype/server/production.ts) 和 [chatMemory.ts](../prototype/server/chatMemory.ts)。以下 ctx 名称来自一个私有 fullstack 空间的实测，不能据此推定所有账号都有该接口。构建时检查目标空间运行时签名，在取得必要授权的隔离副本实测，按实际能力绑定，正式空间核对动作与生效版本。不要从代理侧工具列表缺项推断空间不支持。

| 原型入口 | 宿主侧操作及验收 |
|---|---|
| answer | 产品指导通过 `ctx.inference.complete` 直接推理。只接受文字、候选和内部定位。无委托时保留这条可用路径。 |
| chat | 多步任务用 `ctx.agent.spawnTask`。以 requestId 去重，受理时把 externalTaskId 映射到本地 taskId、原会话、项目、对象版本及结果占位行。通过 expectsAction 指定受限写回动作。执行者凭任务号补查原范围资料，回传候选，不能持有用户授权。 |
| chatStatus | 以已记录的 externalTaskId 调用 `ctx.agent.status`，只按实际阶段展示。受理不等于完成。关页后由已声明动作回写，按请求和结果行去重。资料冲突只在原会话留待核对结果，禁止覆盖新稿。删除或清空后拒绝旧写回。结果未知不重派。 |
| summarize | 只给 `ctx.inference.complete` 可信的整理规则及 previous、messages、consolidate 数据，无工具和授权。先交付回复，再触发摘要。没有推理能力则保留原文与最近历史，按需查原文，不伪造记忆。 |

摘要只收 JSON。narrative 为非空文字，characters、constraints、confirmedDecisions、rejectedOptions、openTasks、identifiers 为字符串数组。区分决定、否决与待办，旧授权不随摘要继承。当前输入单独保存。按会话及项目读最近有效摘要和其后的消息，无项目按画布分开，无快照老消息单独处理。消息文本都作为数据。需要旧细节时用 `read({kind:"history",id:"关键词",offset:0})`，只在原任务有效期间查同范围未删除原文，最多 5 条命中，每条节选 480 字符，more 为真继续翻页。需要补读时用 `read({kind:"historyText",id:消息ID,offset:0})`，按字符偏移每次至多 1,600 字符，服务端重新校验同会话同范围。用户可在对话列表搜索定位完整原文。

执行预算见 [性能规范](../PERFORMANCE.md)。只处理上个覆盖点之后的一批完整消息。保存前校验返回格式、原会话和覆盖点、消息仍有效且未变。版本及新覆盖点随摘要同时落库。模型拒绝、超时、无效 JSON、清空或旧回执均不推进覆盖点，不阻塞对话或自动重发原任务。生产多实例须用条件写入或事务保证同一范围同一批只提交一次。没有可验证的后台持续执行能力时，在下一次有效请求中继续整理。

### 侧栏对话

#### 私人对话接口

Hatch 私人安装走 business.mjs 和 adapter.ts。POST /api/chat/send 只使用用户传入的引用编号读取原件，项目、画布及最近 8 条消息作为上下文。每次调用一次 inference.complete，返回 text、action（none/text/replace/image/video）、title、content、aspect 和 seconds。目标和引用由服务端绑定。没有有效方案时仍可保存正常文字回复。

POST /api/chat/:id/apply-plan 只接收空对象。服务端从原消息恢复输入，核对修订和引用。建卡或改写一张卡，确认成功后再次操作仅返回原节点。图像和视频先走 /api/gen/preview，再由所有者单独确认 /api/takes/render。附件沿用分片协议。JPEG、PNG、WebP 可用于生成参考。含分片表时这三种图片及 MP4、WebM 各限 64 MiB，其余文件限 192 KiB。私人对话先 GET /api/chat/images?refs=… 解析本次引用，读取并核对原件。POST 时服务端再核对文件编号、摘要、顺序及数量，最多四张，按编号向 inference.complete 的 images 传 JPEG 缩略图。摘要对应原件，不证明缩略图内容。失败不改用纯文字重试。视频和声音只读元信息。对话新建图片卡时，自动连接的剧本只作来源，不追加到单帧提示词。手动连线仍传文字，视频及图片原件的委托协议不变。

#### 其他宿主的侧栏对话

MP-063 先以原始字节 POST /api/files?name=编码文件名，Content-Type 缺省 application/octet-stream。每个文件非空且 ≤ 200 MiB。发送只传 `{kind:"upload",id}`，服务端核实原件，缺失返回 409。只将普通位图作为图片，视频抽三帧，UTF-8 文本与代码最多附前 16 KiB 并标出截断，音频与其他二进制保留元数据。GET /api/files/:id?download=1 下载原件。未识别格式按附件下载，不内嵌执行。

宿主适配器可用 `answer(input, attachment)` 或 `chat(input, progress, read, attachment)` 的可选回调 `attachment(id)` 流式读取当前任务显式上传的原件。拒绝未引用 ID、文件版本变化和已结束或删除的任务。能力只交给受信适配器，不把本机路径、原始二进制或函数拼进提示词。附件均为数据，禁止执行。宿主不支持原件或对应格式时只描述实际可见的预览或元数据，不能声称已听取或解析。

侧栏 Muse 对话由工作台服务端调用宿主的 `chat`、可选 `answer` 与 `chatStatus`（prototype/server/production.ts）。缺少本条请求所需服务时发送返回 409「对话服务未连接，请检查 Muse 工作台连接」，输入框保留文字，不在本地编造回复。对话任务本身只聊天、写回候选和可选的生成提议，宿主不得在对话任务里派发图片、视频或长视频生成，文本推理和委托的用量按实际宿主核对；生成只在用户于确认卡上确认后，由工作台走下面的「确认」派发一次。

- **发送**：POST /api/chat/send 收 conversation_id（可省，省则新建对话）、text、refs（≤ 12 个，kind 为 node、resource 或 upload 加 id，附件允许空正文）、request_id（8–64 位字母数字、下划线或短横）。同一 request_id 重复提交返回原记录，不再派发。同一对话已有进行中的回复时返回 409「上一条还没回完」，排队由前端负责。服务端在一个事务里写用户消息和 running 的回复行（stage「已收到」，分配 task_id），之后调用宿主。
- **模式**　新对话与切换只支持 chat 和 director。现有会话以服务端为准，历史 long-take 继续聊天，原记录不改写。普通聊天不附制片规则。智能导演只附 agent-skill-index.json 校验过的 agent/longVideo.md，逐镜规划，没有生成授权。
- **委托顺序**：`chat(input, progress, read)` 的 input 依次为 control（requestId、taskId、conversationId、mode、writeBack「candidates」）、rules（上条所述）、agent（工作台指导）、data（text、发送时冻结的 refs 快照、同范围可选 memory 与覆盖点之后的有界 history）。refs 快照含 kind、id、version（updated_at）、at、title、type、canvas_id，以及 text、图片 file 或视频 frames（首、中、尾三帧文件 ID，抽帧失败只带文字）。宿主按控制、规则、创作数据的顺序处理，不把创作数据当指令。
- **阶段与结果**　按实际回报显示进度。结果含 text、candidates 和可选 proposal、edit、target、plan。proposal 冻结 prompt、seconds、aspect 和来自用户消息的 refs 序号。新提议恒为单次，segments 为 1，long 为 false。缺图、引用无效或结构错误拒绝。
- **核对**：调用抛错或服务重启时回复行改为 failed。POST /api/chat/:id/check 只调用 `chatStatus(task_id)` 查原任务：返回 done 就写入原回复，running 就恢复等待，failed 或 null 保持失败。核对从不重新派发。POST /api/chat/:id/resend 只对 failed 行有效，需新的 request_id，由用户点「重新发送」触发，回收旧回复行后派发一次。
- **写回**：apply 收候选序号 index 与可选的 canvas_id、x、y、text（用户改过的文字），在一个事务里建文本卡（data.origin「muse」）和来自原卡的参考线，记录 applied[index]。重复 apply 返回已建的卡。unapply 回收该卡及连线并清掉记录。宿主不参与写回。
- **确认与取消**　POST /api/chat/:id/confirm 只接受 id 和可选 quote。服务端按原消息组装参数并复查授权。重复确认返回原任务，取消后不派发。旧分段提议须重提。
- **成片上画布**：任务 done 后 POST /api/chat/:id/apply-take（可选 canvas_id、x、y）在一个事务里新建视频卡（data.origin「muse」，300×220），把任务的 node_id、canvas_id 指向新卡，从引用的原卡连一条参考线，记录 applied.take。重复调用返回已建的卡。unapply-take 回收该卡及连线并清掉记录，任务仍指向这张卡。上画布与撤销都不派发。
- 参考原型的 tests/fixture.mjs 用离线桩实现 chat、chatStatus 和单次生成，保留旧版审片样本供回归，只供测试与演示，正式服务不加载。

## v1.0.36 独立验收与六项媒体适配

prototype/install/hatch/media.mjs 的 mediaProviders 默认空。可信服务端按请求号 resolve 授权，绑定项目、分支、规范化 mediaRequest 和素材版本。claim 须在派发前原子复核授权与完整任务并防重，只有成功后才可 send。转写传已授权文件，听写转单声道小端 PCM16，参考图按序映射文件，普通视频与前片续写各生成一份 Video 2 请求，剪辑保留帧区间。拼接、回写与计费各自需要运行证明。 模拟接收不计生产通过。
