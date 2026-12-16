# 创作模板文件规范 v1

本格式用于写作模板。Agent 另列的「剪辑与预演」使用[工作台内置剪辑规则](../../skills/musepot-editor/SKILL.md)和 version.json 的 editing.strategies。它们共享一个入口，分别单选，剪辑策略不参与 CT 编号、个人 JSON 导入或剧本生成。

[影视题材与导演风格](direction.md)是独立的项目选项，能与下列 12 套模板组合，不改变个人模板文件格式。

[功能索引 MP-083](../../docs/feature-map.md#创作与交接核查) · [机器索引](index.json) · [目录 Schema](index.schema.json) · [单文件 Schema](template.schema.json) · [双语测试样例](../../tests/fixtures/creation-template.json)

12 套双语模板均已通过离线校验与分阶段采纳回读。[资料筛选与改编范围](sources.md)。测试样例仅用于校验。

## 首批目录

| 编号 | 类型 | 剧情与文件 | 剧本行 | 镜数 | 秒 | 来源 |
|---|---|---|---:|---:|---:|---|
| CT-001 | 反转短剧 · Twist drama | [一个男人在婚礼前剪碎自己的西装。](narrative/twist.json) | 3 | 2 | 10 | 原创 |
| CT-002 | 悬疑短片 · Suspense short | [夜班管理员发现回声换了方向。](narrative/suspense.json) | 3 | 2 | 10 | 原创 |
| CT-003 | 情感短片 · Emotional short | [闹别扭的父女在早餐摊分一把伞。](narrative/emotional.json) | 3 | 2 | 10 | MIT 改编规则 |
| CT-004 | 荒诞喜剧 · Absurd comedy | [失物招领处开始办理影子认领。](narrative/absurd-comedy.json) | 4 | 2 | 9 | 原创 |
| CT-005 | 电影感短片 · Cinematic short | [老放映员为最后一位观众开场。](visual/cinematic.json) | 3 | 3 | 11 | MIT 改编规则 |
| CT-006 | 一镜到底 · One-take | [一盘面包从后厨送到清晨的第一桌。](visual/one-take.json) | 3 | 1 | 15 | 原创 |
| CT-007 | 创意变形 · Creative transformation | [一片银杏叶在手心变成折扇。](visual/transformation.json) | 2 | 2 | 9 | 原创 |
| CT-008 | 音乐 MV · Music video | [一双红鞋把洗衣房变成舞台。](visual/music-video.json) | 4 | 2 | 8 | 原创 |
| CT-009 | 产品广告 · Product ad | [一只手提着菜，另一只手也能打开水杯。](commercial/product.json) | 2 | 2 | 8 | 原创 |
| CT-010 | 美食广告 · Food ad | [一只锅贴从铁锅到露出薄脆的底。](commercial/food.json) | 2 | 2 | 7 | 原创 |
| CT-011 | 知识科普 · Explainer | [同样十二块方砖，围一圈的长度一样吗？](content/explainer.json) | 2 | 2 | 13 | 原创 |
| CT-012 | 伪纪录片 · Mockumentary | [修伞人说自己从不漏看一个针眼。](content/documentary.json) | 4 | 2 | 15 | 原创 |

目录用 UTF-8 JSON 保存。顶层为 `schemaVersion: 1` 和 `entries`。编号用于引用，分类和英文短名决定路径，名称可翻译。禁止重用编号或重复短名。目录不接受任意文件路径。

- `planned` 仅登记 `id / category / slug / title / status`。不提供空白文件，不可被选择或加载。
- `ready` 增加正整数 `revision`。仅当对应文件存在、校验通过且编号、分类、短名、双语名称和修订号一致时，才可读取。改正文递增修订号。改变文件结构才升级 `schemaVersion`。
- 内置编号为 `CT-001` 至 `CT-999`。从「导出模板」取得 JSON 后，改编个人副本时改用 `user-` 加小写英文、数字或连字符，如 `user-night-film`，保留来源与许可。导入校验后存入本浏览器 localStorage，重号和内置编号拒绝写入。移除前需确认，不影响已追加的作品。清除站点数据会清除个人模板，换端前需导出。

## 一份文件如何对应剧本与分镜

以[测试样例](../../tests/fixtures/creation-template.json)为准。每个可翻译字段用 `{"zh":"中文","en":"English"}`，两种语言共用相同的段落顺序、镜头数量和秒数。内容字段每种语言须含非空白字符，最长 4000 个字符。下表从上到下对应一次读取。

| 字段 | 内容与用途 |
|---|---|
| `schemaVersion / id / category / slug / revision / title` | 文件携带自身标识，不含目录状态。分类限 narrative、visual、commercial、content。 |
| `summary / origin` | 简介和来源记录，仅供浏览与归档。 |
| `rules` | 写作 writing、构图 framing、运镜 camera、声音 sound、剪辑 editing、连续性 continuity。 |
| `instructions` | script 和 shots 分别规定编剧与拆镜要求。 |
| `checks` | 至少一条可逐项核对的创作要求。 |
| `example` | 双语 premise 和示例画幅 aspect（16:9 或 9:16）。不修改项目参数。 |
| `beats[]` | 依次记录段落目标 goal、示例剧本 script[] 和对应镜头 shots[]，三者都必填。一个段落可容纳多行、多镜。 |
| `script[]` | kind 使用现有[剧本元素](../shared/labels.ts)的十种标识之一，text 为双语正文。 |
| `shots[]` | 必填 visual、shot_size、camera_move、duration、ai_prompt。可省略 dialogue、sound、music。单镜时长大于 0 且不超过 30 秒，超过 10 秒按每秒 24 帧对齐。总片长由各镜累加。 |

### 读取与写入边界

| 对照功能 | 入口与读取范围 | 写入边界 |
|---|---|---|
| MP-033 剧本、MP-036 分镜 | 「模板」或网格按钮打开同一目录。「载入剧本」保存草稿后取当前项目整份剧本，允许编辑。展开示例仅本地读取。 | 可单独勾选剧本行或镜头并编辑追加。示例时长和画幅用于预览，追加镜头保留秒数，不改变项目画幅。 |
| MP-035 写作辅助、MP-063 侧栏 Agent | 侧栏网格按钮复制草稿和可用于写作的素材库引用，保留原聊天草稿，不带聊天记录和画布节点。项目外先选择写入项目。点击转剧本或拆分镜才发送原文和对应阶段的指导，重新生成保留指导。 | 共用 `/api/ai` 写作服务，不走聊天派发。演示服务按段数划分输入，仅模拟流程。未接服务时保留输入，可退回使用示例。 |
| MP-035 采纳、MP-047 确认生成 | 通过 `/api/ai/append` 按顺序追加勾选项。分镜页和该页的侧栏沿用当前场景筛选，其他入口不推断场景。 | 一次追加一种内容，已有作品保留。取消候选不写入。无跨表联合撤销，不建画布、不派发制作。 |

模板不携带项目、场景、媒体或任务 ID，不执行代码，不读取来源网址。示例剧本、示例画面、来源信息都不随指令发送。外来文本仍须人工审阅。此规范没有更改侧栏回复格式、六段式润色、生成规则或宿主能力。

### 统一写作助手与素材

- [画布文本](../src/NodeComposer.tsx)仅有一个正文框，原有卡片的旧 prompt 在「补充要求」中可见。选区优先，无选区取全文。选区可替换或在其后插入，全文可追加或替换，也可另建独立文本节点。没有选择采纳动作时保持原文。
- [AI 助手](../src/ai.tsx)使用同一份[双语动作定义](../server/ai.ts)。创作、润色、灵感、制作共 16 项。普通入口默认「全部」。记灵感和问 Muse 的星光按钮复用这一助手，采纳文字只回填当前草稿。定向快捷键直接执行对应动作。显式选择模板时只执行所选阶段，重试保留指导。未绑定项目时先预览，指定项目才能追加结构化候选。
- [素材栏](../src/WritingRail.tsx)支持搜索、多选及移除。写作会话最多 12 项。每项取标题、说明和首张支持的 JPEG、PNG、GIF 或 WebP。视频、音频仅取已有文字说明，无可用内容时禁选。引用不创建连线，不随作品自动进入下一次制作。
- [侧栏聊天](../server/chat.ts)与模板写作分开。没有工作台上下文时，聊天委托仅含 `control`、`rules` 和 `data`，省略空的 `agent` 和 `data.context`。用 `node tests/run-all.mjs chat` 复查聊天、规则选择和视频确认。
- `POST /api/ai` 的 `text` 是用户正文，`context` 包含主动选择的阶段规则、设定和补充要求。`assets` 仅传素材 ID、版本和所选图片 ID。服务端校验归属和版本，将说明以 `referenceData` 放入背景，图片以独立图像块交给写作服务的第六个参数。外接服务需声明 `writeImages` 才能收图。版本变化、文件不可用或不支持读图时拒绝发送，保留原稿供修改。
- [六段式润色](../shared/skillIndex.ts)由用户主动调用。视频制作优先采用所选镜头的 `ai_prompt`，留空时使用[结构化分镜字段](../shared/studio.ts)，派发时加画幅。模板 JSON、示例、素材说明和写作指令不直接拼进视频提示词。演示使用固定规则构造不同形态的候选，不调用真实模型。
- 分镜候选采纳后只追加到项目分镜。按[分镜制作规则](../server/studio.ts)确认生成视频时才创建或复用画布输出节点。

## 资料登记

- 原创文件填写 `origin.kind = original` 和 `author`。
- 改编文件填写 `origin.kind = adapted`、`author`、非空 `sources[]`。每项登记 HTTPS 来源 `url`、固定提交号或版本 `revision`、源文件路径 `file`、`license = MIT`、原版权声明与完整许可文本 `notice`、改编范围 `changes`。
- 逐个检查源文件、样例和附件的归属。许可证不明、仅仓库首页写了 MIT 或示例另有声明时，先保留线索，暂不写入正文。工具只核对字段，不判断实际授权。待选资料放在正式目录之外。

## 离线核查

在仓库根目录执行。只验证格式时不启动服务、不请求模型、不写项目。

```sh
node --import tsx tools/check-templates.mjs
node --import tsx tools/check-templates.mjs tests/fixtures/creation-template.json
node --test tests/creation-templates.test.mjs
```

第二条可替换为一个或多个候选文件路径。第一条会拒绝漏登记的 JSON、缺失的可用文件、索引错配和过期 Schema。修改[共享校验定义](../shared/creationTemplates.ts)后用 `node --import tsx tools/check-templates.mjs --write-schemas` 同步两个 Schema。跨文件匹配、重复编号和整帧限制以运行时校验为准。

| 核查 | 本地结果 |
|---|---|
| CT1 首批编号、分类、路径及 Schema | 通过，12 项就绪，0 项规划 |
| CT2 重号、路径跳转、未就绪、修订错配 | 通过，拒绝无效输入 |
| CT3 缺译、空段、非法字段、比例与秒数 | 通过，含 10 秒、10.5 秒和 30 秒边界 |
| CT4 改编来源与指令隔离 | 通过，双语、两个阶段分别核对 |
| CT5 现有接口采纳并读回 | 通过，12 套逐一核对双语剧本及分镜，另测格式样例。未新增画布、节点或拍摄任务 |
| CT6 剧本、分镜和 Agent | 中文 1280、320 和英文 1440、390 通过。输入、载入、定场采纳与取消均已核对。 |
| CT7 个人模板 | 通过，无效文件和重号拒绝，刷新后仍在，导出内容一致，移除不写项目。 |
| CT8 写作服务断开 | 通过，返回仍保留原文。电影感示例仅选第 2 镜，编辑后追加，场景和时长正确，无新增画布或任务。 |
| CT9 写作参考 | 通过，核对图片字节、素材说明、移除重试、失效版本和不支持图片的服务，模板目标不进入演示视频提示词。 |
| CT10 统一助手 | 通过，16 个动作分组与后端一致，英文候选、六段式输出、结构化行与取消均已核对。 |
| I2 画布文本 | 中文 1280、390、320，核查选段、素材、模板、采纳、另建节点与刷新读回。 |

CT6–CT10 和 I2 在 prototype 目录用 `npm run build && node tests/run-all.mjs creation-templates inline-output` 复查。使用隔离临时数据、Chromium 桌面及模拟触屏，未在 Muse、真实模型或实体手机上验证。

每批正文完成后，先复核双语、来源和分镜示例，再同步对应目录项、运行核查并更新本表。界面、Agent 与真实服务的结果独立记录。
