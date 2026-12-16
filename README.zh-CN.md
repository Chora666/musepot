<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/covers/musepot-cover-zh-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="docs/covers/musepot-cover-zh-light.png" />
  <img width="100%" alt="MusePot · 雨夜站台和旧车票连向镜头 04，小雨抬头。" src="docs/covers/musepot-cover-zh-light.png" />
</picture>

<p align="center">
  <a href="README.md">English</a> · <strong>简体中文</strong>
  &nbsp; / &nbsp; <a href="CHANGELOG.md">v1.0.22</a> · <a href="LICENSE">MIT</a>
</p>

# MusePot

在 Muse 私人空间里，和 AI 一起写剧本、排分镜、拍镜头、剪成片。无需自备 API 密钥或逐个配置模型。

**[浏览产品画廊](docs/gallery/README.zh-CN.md)**　·　[看 22 秒演示](docs/showcase/zh-demo.mp4)　·　[交给 Muse 搭建](#交给-muse-搭建)　·　[下载完整交接包](https://github.com/Chora666/musepot/releases/download/v1.0.22/MusePot-v1.0.22.zip)

- [分镜与画布联动](#分镜与画布联动)　让下一镜沿用上一镜的雨衣和光线。
- [Agent 辅助建图](#agent-辅助建图)　选中素材问 Muse，采用方案时自动建卡、连线。
- [多段视频生成](#多段视频生成)　一次确认，分段拍摄，合成一条视频。
- [智能剪辑](#智能剪辑)　用一句话指定剪法，保留原片和每一版成片。

**[项目首页](docs/gallery/zh/project-home.png)**　上排进入画布或分镜，下排打开写作或资料。进入项目后，四个页签也按这个顺序排列。

**[继续创作](screenshots/desktop/home.png)**　首页横幅只显示最后打开的项目。手机显示最新一张画面，平板和电脑按可用宽度拼图。点横幅回到上次编辑的位置。

点左栏底部的[关于](screenshots/desktop/about.png)查看版本、作者、MIT 许可和 GitHub 仓库。侧栏收起时点 ⓘ，手机从[工作台页尾](screenshots/mobile/about.png)进入。

## 《晚班列车》是怎么拍的

小雨错过了末班车。她摊开一张没有日期的车票，电话响了。她抬头，看见来电的人就站在对面。

下方动图录自本地原型。Muse 回复、生成与剪辑使用模拟结果，真实制作取决于账号可用的模型、工具和额度。

### 分镜与画布联动

[六个分镜](docs/showcase/zh-shots.png)里，镜 01 交代雨夜站台，镜 02 切到小雨手里的车票。「智能关联」会推荐可沿用的参考，并列出用途。也可以锁定某一版，或选「独立创作」。

[确认生成视频](docs/showcase/zh-confirm.png)后，画布会自动为镜 02 建组。点分镜卡上的定位图标，就能带着原来的参考和提示词继续改。也可以先在画布框选两个以上未编组的节点，点「编为分镜」把它们加入分镜表。

![确认生成镜 02，定位到画布里的车票分镜组，展开参考和提示词](docs/showcase/zh-story.gif)

### Agent 辅助建图

点输入框里的 **＋ → 上传文件**，可以多选图片、视频、音乐、代码等任意格式的文件。单个文件最大 200 MiB，和画布、素材库引用合计最多 12 项。附件不自动入库，可从对话下载原件。Muse 能读取哪些内容取决于宿主支持。

点击侧栏标题打开[对话列表](screenshots/desktop/agent-history.png)。可以搜索全部标题和当前对话的消息，点结果回到原文。切换对话会保留各自的草稿。空间支持摘要时，Muse 可在同一对话、同一项目里接续之前的创作决定。

在分镜、写作、项目页或画布里问 Muse「这个按钮为什么不能点？」。助手会结合发送时的页面和当前编辑内容回答。点「带我去看」可定位相关入口。也可以让它把已采用的图片和视频按镜序接到剪辑节点。先核对[改动清单](screenshots/desktop/workspace-agent.png)，再确认应用。操作卡支持整组撤销，开始剪辑另行确认。可用操作取决于当前 Muse 空间的接入情况。

> 给我两个拍摄方案。

选中站台照片，按 `M` 问 Muse。喜欢低机位的倒影？点方案旁的「＋」或把它拖到[画布](docs/showcase/zh-canvas.png)。Muse 会新建文本卡，自动连回原图。没采用的方案留在对话里，已采用的可以一步撤销。

![Muse 提出低机位和缓推两种拍法，采用低机位后，文字卡自动连回站台照片](docs/showcase/zh-agent.gif)

右上角的[画布导航器](screenshots/desktop/navigator.png)用色框标出当前视野。点小地图或拖动视野框即可定位，点百分比恢复到 100%。手机上[默认收起](screenshots/mobile/canvas.png)，定位后自动关闭。

### 多段视频生成

> 把这个镜头拍成 20 秒。

这次 Muse 把 20 秒拆成了 3 段。确认前先看时间轴和预计用量，再选拍法。**一镜到底**让小雨抬头的动作跨段延续，**智能导演**可以从车票切到她的表情，再切到对面站台。制作完成后交付一条视频。

![查看 20 秒三段时间轴，选择智能导演，确认生成并在对话中收到一条成片](docs/showcase/zh-video.gif)

时长留空时默认开启「智能长视频」，可手动关闭。指定 10 秒及以内走普通生成，超过 10 秒自动开启，最长 30 秒。

### 智能剪辑

> 从车票切到小雨抬头。

把图片和视频连到「剪辑节点」，接上文本就能直接用作剪辑要求。在画布侧栏「创作模板 → 剪辑与预演」或节点标题栏单选剪辑方式。可选叙事剪辑、预告片剪辑、节奏混剪、氛围蒙太奇或精简剪辑。想先看全片节奏，选择「静态粗剪」，只接分镜图即可按序硬切。时长可指定或交给 Muse。确认后，Muse 根据画面选段、排顺序、定切点。开启「自动审片优化」可让它复查并返剪。新版回到原卡，原片和旧版都保留。

![两个视频节点连到剪辑卡，输入剪辑要求并确认，回放从车票切到小雨抬头的成片](docs/showcase/zh-edit.gif)

## 从一条灵感到下一场戏

- **[AI 助手](screenshots/desktop/writing.png)**　在记灵感或问 Muse 时点星光，直接从 16 个动作里选「润色正文」。采纳后仍是草稿，保存或发送由你决定。
- **[创作模板](screenshots/desktop/template.png)**　在剧本、分镜或 Agent 里任选 12 套模板之一。载入剧本，勾选想留下的镜头再追加。确认生成视频时，镜头才进入画布。
- **[题材与导演风格](screenshots/mobile/direction.png)**　把「悬疑刑侦」和「克制定机」设为项目风格，在分镜和画布顶部随时调整。想试一次手持摄影，也可以只为当前消息启用。
- **灵感板**　把「一张没有日期的车票」记成灵感，从项目灵感板点「转场景」，或让 Muse 把它写成六段式镜头提示词。
- **大纲与剧本**　在大纲里把「站台」关联到剧本场景。点「看剧本」读到那句「你还会回来吗？」，再按场景查看分镜。
- **角色与系列设定**　把小雨的短发、黄雨衣写入系列公共设定。续集自动继承，单集另写的设定不会改动其他作品。
- **素材库**　把角色照、站台、旧车票和汽笛声按用途收好。分镜或画布里的满意版本也能一键入库，留给下一镜。

![素材库中小雨的角色资料、黄雨衣参考照和同一场戏的道具、场景与声音](docs/showcase/zh-library.png)

## 在手机上接着做

打开同一工作台，调整分镜、修改提示词、预览成片。点「入库」留作下次参考，点「下载」保存到设备。

<p align="center">
  <a href="docs/showcase/zh-m-shots.png"><img width="31%" src="docs/showcase/zh-m-shots.png" alt="在手机上修改分镜" /></a>
  <a href="docs/showcase/zh-m-composer.png"><img width="31%" src="docs/showcase/zh-m-composer.png" alt="在视频卡下输入描述" /></a>
  <a href="docs/showcase/zh-preview.png"><img width="31%" src="docs/showcase/zh-preview.png" alt="预览并保存视频" /></a>
</p>

<details>
<summary>保存视频与交接整部作品</summary>

- **Mac 客户端**　点「保存视频 → 打开系统菜单 → 拷贝」，在访达中按 `⌘V`。如果客户端没有提供拷贝，可在同账号的网页版下载。
- **手机**　放大预览后点保存。设备支持时，在系统菜单里选「存储视频」，或在「文件」中查看下载结果。
- **交接作品**　在项目菜单点「导出项目包」。解压后先读包内 README，核对缺件与分享权限。保留清单和素材的相对位置。恢复整库请使用工作台备份。
- **导入作品**　在「项目 → 新项目 → 导入项目交接包」选择[新版完整 ZIP](docs/project-package.md)，核对摘要后另建项目。失败可下载报告。旧包请先更新原工作台，重新导出。

</details>

## 交给 Muse 搭建

**v1.0.22 支持仓库链接或完整 ZIP 安装。** 随请求附上完整 ZIP 时直接使用附件。构建器需要接收[完整前端和三个服务端模块](docs/space-install.md)，并回传两份 JSON 供核对。参与首次安装测试时，请直接复制[零历史测试提示词](docs/zero-history.txt)，其中已包含仓库链接和授权记录要求。

完整安装可能需要几小时。Muse 会先检查进度页的显示和同步。页面优先使用本次交流的中文或英文，无法判断时跟随设备首选语言。支持提前显示私有页面的 Muse 可提供[安装进度](screenshots/desktop/install.png)，展开查看[逐步报告](screenshots/mobile/install.png)。其他情况在原私人旁聊查看。支持并行时，Muse 会同时准备界面、数据和验收材料。条件不足或加速中断时会按正常流程继续，保留已核实的进度。百分比只计算已通过的步骤。蓝色表示通过，橙色表示受限，红色表示失败。看到「等待你的确认」时，请回到 Muse 的安装旁聊答复。首次安装时，提前打开空间或刷新会显示当前进度。同步中断时点「重新连接」。交付确认后自动进入工作台。

把下面这段话发给 Muse 主聊。Muse 会自动新建私人旁聊负责安装和验收。同一任务续用原旁聊，已在私人旁聊时直接开始。若 Muse 无法读取仓库，请用[附件安装](#用附件安装)。

```text
https://github.com/chora666/musepot

请自动新建一个私人旁聊安装 MusePot。已有本次任务的旁聊就续用，已在私人旁聊则直接执行。
固定标签 v1.0.22，从 MUSE.md 开始，按功能索引在我的私人空间
搭建仅我可见的 MusePot。样本只在隔离副本使用。
请直接使用同版随附的进度同步和服务接线模块。安装时请接通所有可用的写作、Agent、图片、视频、转写、剪辑及长视频服务。
按 ACCEPTANCE.md 在隔离副本逐项验收到真实调用前，不派发、不扣额度。
分开核对只读问答和多步任务，验证委托隔离与回调归属。请报告证据、缺项及未测范围。
生成、消耗额度、公开分享或自动更新前，请分别征得我的同意。
```

### 用附件安装

1. Muse 读不了仓库链接时，下载[完整交接 ZIP（v1.0.22，约 90 MB）](https://github.com/Chora666/musepot/releases/download/v1.0.22/MusePot-v1.0.22.zip)。如果 Muse 已经选定其他版本，请从[版本列表](https://github.com/Chora666/musepot/releases)下载对应版本的 ZIP，避免混用。
2. 把 ZIP 原样上传到刚才发过安装指令的对话里。若 Muse 无法解压或文件过大，可用[单文件交接稿（v1.0.22，Markdown）](https://github.com/Chora666/musepot/releases/download/v1.0.22/MusePot-v1.0.22.md)做预检。安装仍需同版原件。
3. 把这句话发给 Muse。

> 请用我提供的交接材料安装 MusePot。先读 MUSE.md，核对版本，再按原要求搭建。已有进度就从上次核验通过的步骤接着做。缺少文件或章节时，请列出具体名称。

文件名带 `-Backend.zip` 的包仅用于后台验证，不能单独安装工作台。

<details>
<summary>在本机运行原型（Node.js 和 FFmpeg）</summary>

安装 Node.js 22.5+ 和 FFmpeg，在仓库根目录运行一次 `npm ci`。启动服务后，在同一台设备打开对应地址。

- `npm run demo` → `http://127.0.0.1:5197/`，体验《晚班列车》和模拟生成。每次启动重置样本。
- `npm run prototype` → `http://127.0.0.1:5196/`，从空项目开始，作品保存在 `prototype/data/`。升级前请停服备份。

真实生成需要[接通 Muse 服务](docs/generation-api.md)。

</details>

## 文档

[搭建入口](MUSE.md) · [功能索引](docs/feature-map.md) · [产品规格](HANDOFF.md) · [验收清单](ACCEPTANCE.md) · [后台验证](verification/README.md)

<details>
<summary>开发、维护与测试</summary>

[原型运行说明](prototype/README.md) · [示例与操作剧本](docs/simulation.md) · [数据模型](docs/data-model.md) · [性能要求](PERFORMANCE.md) · [视觉规范](visual-spec/README.md) · [内置规则](skills/README.md) · [剪辑](skills/musepot-editor/SKILL.md) · [升级保护](UPGRADE.md)

在根目录安装浏览器并运行检查。完整测试还需 Python 3.10+。

```sh
npx playwright install chromium webkit
npm run typecheck
npm run verify:reference
npm test
```

本地检查使用隔离数据。Muse 空间的实际结果需在获授权的环境单独验收。

</details>

[MIT](LICENSE) © 2026 chora666
