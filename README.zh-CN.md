<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/covers/musepot-cover-zh-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="docs/covers/musepot-cover-zh-light.png" />
  <img alt="把仓库链接发给 Muse，搭好你的私人影视工作台。无需自备 API 密钥，无需逐个配置模型。" src="docs/covers/musepot-cover-zh-light.png" />
</picture>

<p align="center">
  <a href="README.md">English</a> · <strong>简体中文</strong>
</p>

# MusePot

**把仓库链接发给 Muse，搭好你的私人影视工作台。**

从写下第一句灵感，到在无限画布上连接角色、场景和分镜，再到制作长视频，全程使用 Muse 已有的能力。**无需自备外部 API 密钥或令牌，也无需逐个配置语言、图片和视频模型。**

在 Muse 主聊粘贴它能读取的仓库链接，附上这句话即可开始。链接不可读时，附上同版 ZIP。

> 请自动新建一个私人旁聊安装 MusePot。同一任务续用原旁聊，已在私人旁聊则直接执行。请从这份仓库的 MUSE.md 开始，先按功能对照表核对编号，再按轮次在我的私人空间搭建仅我可见的 MusePot。样本只在隔离副本使用，完成前逐项自检并告诉我结果。生成和消费另行确认。

具体功能与额度取决于你的 Muse 账号。安装不授权生成、公开分享或自动更新。[详细交接指令](#交给-muse)适用于需要逐项指定验收范围的情况。对外版本 **V1.0**，内部修订号见 [版本清单](version.json)。

**看看《晚班列车》**　[角色与剧照](screenshots/desktop/library-detail.png) · [手机项目封面](screenshots/mobile/projects-grid.png) · [故事分镜](screenshots/desktop/shots.png) · [智能长视频](screenshots/mobile/long-video.png)

**用已有视频剪成一部作品**　画布点「＋ → 剪辑节点」，把视频和文本连上去，或用卡下 ＠ 选取。拖动调整顺序，写下剪辑要求，选择成片秒数或留空。点「开始剪辑」核对后确认。侧栏也能按你的提议创建已连线的草稿。成片在原卡播放、下载，还能连到下一次剪辑。重剪保留原片与旧版。查看[桌面布局](screenshots/desktop/editing.png)、[手机布局](screenshots/mobile/editing.png)和[内置剪辑 Skill](skills/musepot-editor/SKILL.md)。实际剪辑需要当前 Muse 空间支持素材读取、剪辑和回写。

## 可选的本地网页原型

在仓库根目录用 Node 22.5+、FFmpeg 执行 `npm ci` 和 `npm run prototype`。打开 [MusePot](http://127.0.0.1:5196/)。当前主原型是 [prototype/](prototype/README.md)，首次启动写入独立的 `prototype/data`，保留上次作品。

1. 在[画布视频卡底栏](screenshots/mobile/composer.png)、快速生成的视频参数或[分镜](screenshots/desktop/shots.png)的本次目标时长里，填超过 10 秒至 30 秒的时长，开关自动打开；或留空自动，开关默认开，可手动关闭。10 秒及以下为普通视频。
2. 打开智能长视频，点生成，在[确认窗](screenshots/mobile/long-video.png)单选一镜到底或[智能导演](screenshots/mobile/long-director.png)，按需开启自动审片优化。核对素材与用量，点「确认生成」。[自动时长](screenshots/mobile/long-auto.png)由 Muse 按剧情设计。
3. 后台分段生成、剪辑、审片并把成片送回原卡或原分镜。生成服务由 Muse 安装时绑定。未连接时保留输入并提示连接问题。独立运行网页不会自动获得 Muse 账号权限。
4. 左栏点「问 Muse」或按 `M` 打开[侧栏对话](screenshots/desktop/muse.png)（手机点右下方键）。选中的画布卡自动作为参考，回复后点候选左缘 `＋` 或把候选拖到画布才会上画布，`⌘Z` 撤销。聊天本身不会发起生成或消耗额度。要成片时把顶栏模式芯片切到「一镜到底」或「智能导演」再提问，Muse 回一张[确认卡](screenshots/desktop/muse-gen.png)：选好拍摄方式点「生成」才派发一次，点「取消」什么都不发；做好的成片同样点 `＋` 才上画布。

右上角的[画布导航器](screenshots/desktop/navigator.png)用色框标出当前视野。点小地图或拖动视野框即可定位，点百分比恢复到 100%。手机上[默认收起](screenshots/mobile/canvas.png)，定位后自动关闭。

## 交给 Muse

本版随 MusePot 内置[长视频规则包](skills/README.md) 1.12.0。让 Muse 在工作台服务端保存两套规则，按开关附加共同规则与选定模式，仅在自动规划时追加定时规则，无需另外安装原生 Skill。安装后核实支持情况，按「智能长视频 → 生成 → 一镜到底 / 智能导演」选择。固定时长超过 10 秒自动开启，自动时长默认开启。用量与素材权限在同一次确认中核对。一镜到底每次视频调用前逐个核算真正能连续接上的时长，收片后按实际动作重排剩余计划，核实图文，逐处检查段间和段内剪接、实播及音画同步。远景看不清的细节会标明。开启自动优化后，Muse 会用现有素材尝试修复轻微接缝，保留修前后版本，检查分区光色、位移和背景纹理，按授权平滑原环境音，再按正常速度对比。发现仍有可修的跳变时，须从原素材换方案返工，整片最多三轮，不追加生成。另查衣着是否漂移、关键动作是否真的完成。无法实播时只留样片。盲审先封存成片观察，再开放原片和剧本。复盘也会主动列出候选核算和分轨检查结果。智能导演须在交付前主动检查每镜人物、每次重现、返工后接点、动作因果和关键物体的完整运动轨迹。未通过或无法核实的版本只保留为样片并列出问题。安装时必须绑定[工作台服务端接口](docs/generation-api.md)，在生效版单独验证 T16。

如需完整交接指令，可用下面这段替代开头的短句。

> 请自动新建一个私人旁聊安装 MusePot。同一任务续用原旁聊，已在私人旁聊则直接执行。请仅依据本次提供的 MusePot 仓库和我的授权工作，不依赖旧对话。先读 MUSE.md 和 IMPLEMENTATION-PRINCIPLES.md，核实版本清单并回报第 0 轮核对结果，按 HANDOFF 的「原型复现顺序」提交截图与操作对照，先复现交互再接原生能力，按 V4 验证。按轮次在我的 Muse 新建仅我可见的「MusePot」。随工作台加载两套长视频规则并完成 LV1–LV20 零生成核查。产品用语与自检记录分开，界面不得出现演练开关或工程标签。从正式空库开始，保留其他空间。允许在不污染正式库的构建器临时副本使用虚构样本测试。安装授权不含生成、消费和公开分享权限。产品必须接通生产服务，另获本轮用量授权后才能实跑 T16。每次修复、优化、增加或删减功能，按 MUSE.md 逐项回传可复现的变更及仓库同步状态。按 MUSE.md「进度账本」在私有位置维护 MUSE-REPORT.json 工作副本，每完成一步追加记录，中断后从账本续做。能运行原型时用 npm run demo 启动参考原型，按 docs/simulation.md 对照。每轮先自检再推进，最后逐项执行 ACCEPTANCE.md，附证据和未测项。未经我允许不开启更新检查或回访，不自动升级。缺文件先说明，无法隔离就停止创建。

[实现原则](IMPLEMENTATION-PRINCIPLES.md) · [版本清单](version.json) · [更新记录](CHANGELOG.md) · [升级保护](UPGRADE.md)

首次打开时，慢网显示[桌面](screenshots/desktop/startup.png)或[手机](screenshots/mobile/startup.png)启动画面，读取失败可重试。改动已用的连线参考时，画布提示「上游已更新」，已有结果保留。Muse 结合每段画面决定续拍方式。每日只读检查与一次回访可分别选择或关闭。更新须另行确认。手动使用 `node tools/check-update.mjs 已安装版本.json 候选版本.json` 比较两个本地文件，不访问网络。

[功能与实现对照表](docs/feature-map.md) · [十步复现与验收对照](MUSE.md#十步复现与验收对照) · [执行入口](MUSE.md) · [产品规格](HANDOFF.md) · [性能要求](PERFORMANCE.md) · [交付前自检](ACCEPTANCE.md) · [模拟使用参考](docs/simulation.md) · [空白报告](MUSE-REPORT.json)

链接需固定到同一版本，不能读取时改传 ZIP。不能解包时先传根目录 MUSE、IMPLEMENTATION-PRINCIPLES、HANDOFF、PERFORMANCE、ACCEPTANCE、UPGRADE、CHANGELOG 及 version.json、docs/data-model.md、[生成接口的生产服务章节](docs/generation-api.md)、visual-spec 的规范和像素矩阵及完整的长视频规则包，或用同版单文件交接稿。截图按轮次补齐。不同渠道使用同一份自检表。无需提交个人备份、密钥或部署本地服务。生成能力以当前账号实测为准。

轻量包 `MusePot-Muse-V1.0-Backend.zip` 解压后先读 `verification/README.md`，可先做不接触工作台的样本自检。

[后台验证套件](verification/README.md) 包含 11 个可复测场景。旁聊电脑用 Node.js 与 Python 标准库比对隔离副本回传的快照、项目 ZIP 与动作记录。需要先核实副本授权、隔离及导入导出能力。平台计数未知时单列，不能拿参考原型报告代替实际结果。

维护者按[仓库同步规则](AGENTS.md)逐项核对。初次安装按原规格复现即可，不要求获得仓库写权限。

维护者可在仓库根目录用 Node 22 直接运行以下命令，交接工具不需要安装应用依赖。

```sh
node tools/muse-check.mjs --bundle > ../MusePot-Muse-V1.0.md
node tools/muse-check.mjs --template > ../my-report.json
node tools/muse-check.mjs --feature MP-019
node tools/muse-check.mjs --resume ../my-report.json
# 用本轮实测结果填写副本后核查
node tools/muse-check.mjs ../my-report.json
```

单文件包含功能与实现对照表、空白报告、步骤、规格、检查表、数据关系、生成交互与后台接口对照、像素自查脚本及一镜到底、智能导演、智能剪辑三套内置规则、长视频共同规则和自动定时规则，图片与源码仍在 ZIP。交付结论须核对原始证据。模板中的未测项不会自动通过。

界面语言跟随系统或浏览器的首选语言：中文环境显示中文，其他显示英文，界面里没有切换按钮；写作助手的候选和导出的 Markdown 也随之使用同一种语言。

第一次打开时，试着新建作品、写一场戏，在画布框选两个节点「编为分镜」。项目里应出现一个对应的分镜，点组名选中成员。拖动后关闭重开，核对位置和稿件。完整示例测试需要另行授权独立测试空间。

**[一键入库](screenshots/mobile/library-saved.png)**　打开画布或分镜里的图片、视频预览，选好版本点「入库」。在同一私有工作空间的「素材库 → 参考」中改名、写说明、加标签。要保存到设备时点「下载」。

**[分镜关联](screenshots/mobile/smart-links.png)**　打开「智能关联」即可查看自动选用的镜头、依据和相关设定。项目调整后可重新分析。需要自己挑镜头、限定用途或固定版本时切到「指定关联」。只用本镜和自带附件时选择「独立创作」。生成前可移除本次参考。未接入 Muse 的网页原型标明「本地分析」。

手机单指平移、双指缩放。点卡片后在下方编辑。点空白收起面板，点左下角＋新建文本、图片、视频、剪辑节点或快速生成。从右侧加号拖出连接下游，从左侧圆口反向找来源。拖到整张卡片就能连接，移动和缩放后仍然左进右出。左口松空白新建上游，右口松空白打开[新建并连接](screenshots/mobile/extend.png)。管理连线可断开或改接。媒体卡原位显示最新版本，主动回填才更换分镜采用版。

**Mac 客户端保存视频**　视频就绪后点「保存视频 → 打开系统菜单 → 拷贝」。打开访达，进入想保存的文件夹，按 **⌘V** 粘贴视频。看到 MP4 文件才算保存完成。系统菜单若提供「另存为」或「存储到下载项」，也可直接选择。没有「拷贝」或粘贴异常时可使用网页版。

**网页保存视频**　希望每次都能选择文件夹时，在 Chrome 的「设置 → 下载内容」开启[下载前询问每个文件的保存位置](https://support.google.com/chrome/answer/95759?hl=zh-Hans)。这个偏好影响该浏览器的所有下载，由用户自行选择。在 Chrome 登录同一个 Muse 账号，从「资源库 → 空间」打开自己的工作台，进入画布，等视频就绪后点「保存视频」，在浏览器下载列表中查看文件。若首次点击只开始准备，等缓存完成后再点同一入口。也可以点播放器右下角「⋮ → 下载」。若 Mac 客户端没有保存回执且下载目录没有文件，直接用以上网页步骤，无需旁聊、公开分享或再次生成。

**手机视频**　点[视频封面](screenshots/mobile/video.png)打开卡下输入框，点中央按钮播放。播放中可点标题编辑。点[放大](screenshots/mobile/video-preview.png)后，顶部可关闭或保存。卡片内的进度表示正在从空间取回视频。进度完成后再点同一按钮调出系统菜单。当前画布复用已加载的文件，刷新、退出或缓存被清理后可能重新读取。支持文件分享时，在系统菜单里选「存储视频」后到「照片」查看。若用下载，请在「文件」里确认。客户端拦截下载时，可请 Muse 将已有文件作为私有附件发回当前旁聊，无需重新生成。

**生成与恢复**　实际生成须接通[工作台服务](docs/generation-api.md)。确认前核对用量和费用，补拍计入总数。中断后只查原任务，实测与目标相差超过 0.1 秒时并列显示。直接点参考图可定位来源、插入编号引用或移除。支持拖动排序和撤销移除。参考图 [手机创作栏](screenshots/mobile/composer.png) · [手机确认页](screenshots/mobile/confirm.png) · [桌面确认页](screenshots/desktop/confirm.png)。

已在一个账号中验证 0.5 ZIP 可由旁聊解包并转述给空间构建器。在该私有验收空间迭代后，实测文生图直接返回图片，文生视频经后台任务回写 MP4，两个任务各提交一次。Mac 端放大图片正常，约 8 MB 的视频经分块读取后完整播到 10 秒，旧版首次加载约一分钟。换成自适应取片后，同一 Mac 重开工作台两次，从点保存到观察到视频已备好分别约 32 秒、22 秒，手机真机耗时待测。在同一页面切换预览时已实测读取和播放进度延续。在 Chrome 正式网页中，卡片、放大层和播放器菜单各下载一份，三份文件的 SHA-256 一致。同一 Mac 客户端从卡片与放大预览分别通过系统菜单拷贝、粘贴到两个空目录，每次各得一份 MP4，两份均完整解码，校验值与网页下载相同。直接选址未获支持。手机相册保存尚未在真机验证。同一旁聊已从 0.7.0 ZIP 独立解包，核对清单和样例数值。0.7.1 依据演练补入升级回归与证据规则。尚未用全新账号从本包或仓库链接独立复现。

**[继续创作](screenshots/desktop/home.png)**　首页横幅只显示最后打开的项目。手机显示最新一张画面，平板和电脑按可用宽度拼图。点横幅回到上次编辑的位置。

**[快速创作](screenshots/mobile/quick-create.png)**　点一下就进入空画布，系统按「项目1、项目2……」自动建档。项目列表或项目内点「⋯ → 重命名」。画布顶栏只改画布名。需要先起名时用「新项目」。下次从「继续创作」回到上次位置。

**[分镜](screenshots/mobile/shot-basic.png)**　直接写画面和时长。点「镜头参数」关联场景、写台词。需要运镜、声音或提示词时再展开[高级选项](screenshots/mobile/shot-advanced.png)。

**交接一部影片**　在[项目的省略号菜单](screenshots/desktop/project-export.png)点「导出项目包」。解压后先读 README.md，再把 manifest.json 和同目录文件交给下一位 Agent。包内含背景、故事历史、分镜、画布、剪辑记录和引用原件。请先核对缺件和分享权限。项目包用于离线接手，不能作为整库备份导入。
- **导入作品**　在「项目 → 新项目 → 导入项目交接包」选择[新版完整 ZIP](docs/project-package.md)，核对摘要后另建项目。失败可下载报告。旧包请先更新原工作台，重新导出。

**项目与素材**　在项目页用类型、阶段筛选，点网格按钮看封面。点作品进入[项目首页](screenshots/desktop/project-home.png)，选择分镜或画布。在「资料 → 概览」改名和管理封面。第一次设置封面时展开「更多资料」上传图片。以后可以直接更换或移除，不会删除原剧照。在「素材库 → 灵感」整理速记。图片、视频等可按用途筛选，支持按名称、描述和标签搜索，手机点「返回」退出详情。

## 本机运行与测试

以下命令都在仓库根目录运行。需要 Node.js 22.5 或更高版本（使用内置的 `node:sqlite`）和 FFmpeg。

```bash
npm ci
npm run prototype                     # 构建并启动 http://127.0.0.1:5196/
npm run demo                          # 参考原型：载入样本，模拟生成，http://127.0.0.1:5197/
npx playwright install chromium webkit
npm run verify:reference              # 仅验证本地后台，需 FFmpeg
npm run typecheck
npm test                              # 需 Python 3.10+，交接工具测试和 prototype/tests 的全部回归，最后汇总
```

`npm run prototype` 把数据存在 `prototype/data/`，其中 `musepot.db` 是 SQLite 数据库，`files/` 存放附件。升级前停止服务，复制整个目录留底。早期版本的 `onset.db` 和浏览器里的旧草稿会在首次启动时自动改用新名称。

测试使用回环地址和临时数据库，生成走本机测试服务和合成素材，不调用真实模型。

### 环境变量（全部可选）

| 变量 | 作用 |
|---|---|
| `API_PORT` | 服务端口，`npm run prototype` 使用 5196 |
| `DATA_DIR` | 数据目录，`npm run prototype` 使用 `prototype/data/` |

## 目录

```
README.md / README.zh-CN.md  中英文主页说明（默认英文 / 简体中文）
MUSE.md 等                   交接入口、规格、性能要求、自检表（根目录 Markdown）
prototype/                   MusePot 交互原型（复现基准，含回归测试）
visual-spec/                 双皮肤视觉与动效规范
screenshots/                 桌面与手机基准截图
skills/                      工作台内置长视频规则包（仅工作台服务端加载）
chat-skills/                 可选英文主聊天 Skill（musepot-canvas-workflow，核心层 references/ 是内置规则 skills/ 1.12.0 的完整英文译本，含共同执行规则与 LV7–LV20，逐节对照原文、不删减，仅载入条件按聊天场景调整；中文原文为准；插件层 addons/ 含 LV7–LV20 瘦身索引与轻/严两档、六段式镜头提示词模板、续拍静默分流与零依赖 Python+FFmpeg 抽帧/拼片审片脚本）
verification/                后台验证、固定输入、标准答案和旁聊脚本
tools/                       交接工具（muse-check、video-workbench、pixel-audit 像素自查），tests/ 为其测试
docs/                        数据模型、生成接口、迁移说明、模拟使用参考与样本、Agent 按需标签索引（docs/agent-skill-index.json）、中英文明暗封面（docs/covers/）
```

## 文档

- [docs/data-model.md](docs/data-model.md) —— 数据模型与关联表
- [docs/generation-api.md](docs/generation-api.md) —— 生成任务接口（入参、参考图顺序、用量核对、原任务查询与交付校验）
- [docs/migration.md](docs/migration.md) —— 把现有灵感、项目导入进来
- [docs/simulation.md](docs/simulation.md) —— 模拟使用参考：参考原型、样本、截图拍法和使用剧本

## 快捷键（电脑）

`N` 记灵感 · `M` 问 Muse · `/` 或 `⌘K` 搜索灵感 · `⌘S` 立即保存 · `⌘Z` 撤销最近一次删除或保存（焦点不在输入框时）· `⌘↩` 保存快速捕捉
画布：`F` 适应全部或选中 · `+` / `-` 缩放 · `Delete` 删除所选 · `⌘A` 全选 · `Shift` + 拖动框选 · 双击卡片编辑 · 双击空白选类型新建 · 右键打开菜单

## 许可证

[MIT](LICENSE) © 2026 chora666
