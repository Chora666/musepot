# MusePot 原件安装与生效核验

适用于 MP-001、002、007、040、053、083、084、089 和 I1、I2、F1、F14、F17、F24、T12、T17。只在已授权的私人目标中操作。目标是按同一提交安装完整前端。只收到文字时做版本与能力预检，缺原件就停在第 0 轮。禁止另写单页、硬编码同数量的模板或把本机模拟服务当成已接通。

## 交给接单旁聊

1. 按 MUSE.md 核实权限、版号、私密性、唯一构建者和进度回报。固定同一标签或完整 ZIP，记录实际渠道、版本、输入摘要、构建者收到的脱敏指令、缺件与限制。升级须先备份并验证能恢复。新测试者用独立空空间，不导入作者内容。
2. 在仓库根执行下列只读清点及暂存命令。Node.js 22.5+，不需要 npm 安装或网络。STAGE 是执行电脑上新建的空目录，不能是宿主源码目录。检查 manifest 的 digest 与同版 MUSE-REPORT.json 的 frontend.digest 一致。

   ```sh
   node tools/space-source.mjs stage STAGE
   node tools/space-source.mjs receipt > frontend-receipt.json
   ```

3. 将 STAGE 的 **实际 client 目录和 manifest.json** 作为文件交给构建器，同时交付本协议、功能表、同版后台参考、docs/generation-api.md 的安装接线表及各轮规范和截图。构建器回读各项实际服务、计划接入路径及限制，区分实现权限和试用授权。不得只传链接、文字概述、单文件稿或截图。若有大小限制可分批传原件，每批按清单对账。不能转交就报告首个失败环节及限制，禁止切换为重绘。原包内的本机数据库、测试入口、样本、模型凭据不进入空间。
4. 安装者无需运行本机原型。构建器须在自己的工作区核对文件。工具不可用时可按相同规则逐文件独立计算，不可复制输入清单冒充实测。记录相对路径、原始字节数、SHA-256 小写十六进制。缺失、改写、增添或重命名时保留差异并停止该步，交回维护者适配。

## 构建器接线

- 使用 STAGE 生成的 client/src/App.tsx 作为默认导出，保留 client/src/version.json 和 client/src/musepot/ 全树，宿主 main.tsx 直接导入并渲染该 App。不要另挂替代页面。通过同层 api.ts 导出 api，提供 api.musepot(input) 绑定已鉴权的私有动作。在宿主既有入口、构建配置和服务端接线，列出所有外围文件和差异。不可访问任意地址或把浏览器传入的路径直接转发给网络、数据库或文件系统。
- 宿主需提供 `@hatch/space-sdk/client` 的同步 `bytesToBase64(Uint8Array): string`。暂存入口直接导入并传给传输层。缺失时报告 SDK 版本和导出差异，交回维护者处理。勿就地改写原件、整文件编码或绕开宿主校验。
- 空间目标采用 Bun 浏览器构建、React / React DOM 19、TypeScript 5.6、zod 4。启用 react-jsx、ES2022、bundler、allowImportingTsExtensions、noEmit、resolveJsonModule，保留 CSS、JSON 和动态 import。避免宿主全局重置覆盖产品样式，挂载容器满高。prototype/space/tsconfig.json 供单独核型。完整本机 React 18/Vite 入口仍为 prototype/src/main.tsx。空间入口不依赖 Vite、localhost、浏览器地址变化或父窗口导航。
- 构建前和构建后各在**构建器实际源码根**清点一次。若 Node 工具在执行电脑上，须让它读取同版仓库并传入构建器导出的实际源码根。不能将 STAGE 当作构建器。以下命令参数指向包含 client 的真实工作目录。分别把输出数组填入 frontend-receipt.json 的 received 与 built。第 0 轮只需填写 target 和 received，将同目录报告的 frontend.received 设为 true，先用 --resume 核收。未构建时不要填写 built 或声明 verified。任一清点失败先回报，不替换原件。

   ```sh
   node tools/space-source.mjs capture SPACE_ROOT
   ```

- 两次清点覆盖源码，无法独立证明运行的是它。另附生效版本、实际 main → App → createMusePot → 交付检查 → createWorkspace → Startup → App 的挂载位置、构建依赖图或模块追踪、宿主动作清单与回读。仅有构建成功或测试面板不可通过。按轮次复核最终生效版本，若发生换版，重新采集相关证据。

## 首装入口（MP-084）

- 构建前的临时页需要同目录的 prototype/install/index.html 与 view.mjs。首次构建即使自动出现空间卡片，默认 App 也必须先检查交付。暂存工具已把静态页面嵌入入口，并带上共用的 view.mjs。不要直接挂载 workspace.tsx，不用预览、URL 参数或本地存储解锁。
- 私有动作接收 `{op:"installation",version}`，version 取 version.json 的 revision。宿主只读查询当前用户、目标、安装任务及**正在访问的构建**，不可只按版本号查询。成功返回 `{status:200,data:{version,phase,entryReady,current,rows,preparation?,partialApproved?}}`，其中 current、rows、preparation 按 prototype/install/progress.mjs 汇总。禁止传原始报告。安装、验证、返工、受阻分别用 installing、verifying、repairing、blocked，entryReady 都为 false。未实现返回 501，无法确认归属或构建就拒绝。
- 只有同一构建的交付核验、权限及入口回读通过，宿主才可原子记录 ready 和 entryReady=true，保留这份只读摘要供重开。放行前核实 services 全表并按 ACCEPTANCE.md 执行 --installation 和完整报告两次检查。安装检查退出码 1 禁止放行，2 不自动放行。完整安装要求安装检查为 0、十步通过且完成独立复核。仅缺未授权的生产实测不阻塞安装，报告保持部分验证。服务缺项要在所属步骤标明受限，不能作为完整安装放行。用户明确同意受限交付时，宿主核对并在报告 partialApproval 记录本构建的用户授权证据后，置 partialApproved=true，末步须通过，其余只许通过或受限，保留实际比例。新构建重新核验，升级期间保留上个已交付版本。
- 未放行的用户入口仅允许查询安装状态，服务端也要拒绝业务动作。构建器在身份隔离的私有预览中检查挂载和回读，写测仅在获准隔离副本中进行。不能隔离时报告受限，不能为验收提前开放用户入口。核实放行后再向用户发送正式入口，回传放行前后同一入口的脱敏证据。

## 私有动作约定

这是前端与服务端之间的协议。空间服务、表和模型须由构建器对照 prototype/server 的对应路由、docs/data-model.md 及 docs/generation-api.md 实现并实测。严禁把任意写操作转换为整库覆盖。未接通的动作返回明确失败与原因，不能伪造空列表、成功或消耗。安装必须绑定可用的真实服务，验证仅执行到真实调用前。按 [服务接线验收](../ACCEPTANCE.md#服务接线验收) 逐项交证据。固定返回 501 只能记未接通，不能以零派发为由跳过接线。

- 一个输入字段 payload 和输出字段 result，均为 JSON 字符串。返回对象含 status（HTTP 整数）、成功 data 或失败 error。普通 request 含 method、path（含查询参数）、可选 body（解析后的 JSON）。限定同一私有工作台的 /api/ 路由白名单。按原接口返回原形状、排序、ID、引用和失败状态。未实现返回 501。所有业务成功返回非负安全整数 revision。首次读取项目及灵感取得同一工作台的修订。写请求串行，含 expected。服务端在同一事务内比对修订、写受影响的记录、修订加一并回读。过期 409 不落库，保留草稿，重新打开核对。后台并发更新也需纳入修订管理。不能用前端串行代替服务端事务。
- 原件、导入包和录音等二进制请求依次 begin、put、commit。POST /api/import/markdown 同样按此协议传 UTF-8 原文，commit 复核后按 text/markdown 解码并导入，禁止当 JSON 解析。begin 含 path、size、mime、整件 sha，返回 data={id,received}，received 为同一用户、路径、类型、大小和摘要下已经验过的块索引数组。按 128 KiB 切块，每块单独调用 bytesToBase64，索引从 0 开始。put 含 id、index、sha、base64，校验长度及 SHA-256，重复同块幂等，返回 data={id,index,sha}。临时块不改变业务修订。commit 含 id、sha、size、mime、method、path、expected，核对归属、完整性和整件摘要后执行原业务路由，原子发布并回读。缺块 409，损坏 422，失败不得发布半件或只有名字的记录。中断后重选同一文件续传。过期临时块由宿主按已授权策略清理。
- 读取文件与导出走 request。成功时返回 revision 和 file={id,size,sha,mime,name}，导出可带 missing 数量。文件路径与返回 id 必须一致，导出用新生成文件的私有 ID。get 含 id、index，返回 data={id,index,sha,base64}。最多四路读取，逐块及整件校验后交给浏览器。失效、越权或不匹配应拒绝。Mac 有系统分享能力时每次仅分享一个 File，选择拷贝后在访达粘贴。取消不作已保存提示。无能力时单列受限，不能凭点击判定文件落地。
- 题材、风格、模板、写作、Agent、视频和剪辑按功能表逐项接服务。原件核验不证明后台等效。后台验证仍按 verification/README.md 执行。没有权限的测试保留未测并说明影响。

## 同构建验收与回传

将 frontend-receipt.json 放到 MUSE-REPORT.json 同目录。填写 target 和 build 与报告一致，evidence 每项填写独立可查的脱敏证据位置和实际观察。使用同构建隔离副本验证写入，正式空库只读，注明两者关系。没有隔离写测授权就标未测。不得上传隐私数据、令牌、签名链接或原始个人作品。

| 字段 | 必须能核对 |
|---|---|
| transfer | 旁聊到构建器的脱敏指令、传输渠道、收件和构建后两次清点来源 |
| mount | 生效入口、模块追踪、版本与构建时间 |
| actions | 实际动作、持久化方式、同构建回读和受限项 |
| homeAgent | 首页像素标识、关于、桌面展开 Agent 内容让位、加号菜单与按钮上沿 6px |
| projectCards | 项目四张等大插图卡，左画布右分镜，下排写作与资料 |
| canvasMenu | 画布侧栏收起，双击空白打开创建菜单，无独立生成卡，文本下方编辑，分镜可返回 |
| templateCT002 | 从原 JSON 读取悬疑短片的六条规则，取消不修改项目、不生成 |
| reopen | 虚构项目保存后重开回读、旧修订拒绝、原记录不变 |

原件与独立证据全部具备才填 frontend.verified=true，blocked 留空。无法取证则保留 false，填 blocked 和最早缺失步骤。每个 MP 要写具体实现及读回，禁止复制相同句子。继续完成全部检查和双端逐图比对。用 node tools/muse-check.mjs --resume MUSE-REPORT.json 续做，最终运行 node tools/muse-check.mjs MUSE-REPORT.json。退出码 1 未通过，2 部分验证，0 仅表示记录齐全，仍需人工核实图片、行为和宿主证据。返回私人入口、版本、两份 JSON、脱敏证据、检查输出和未完成项。不要自行发布。
