<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/covers/musepot-cover-zh-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="docs/covers/musepot-cover-zh-light.png" />
  <img width="100%" alt="MusePot · 在无限画布上把剧本拍成短片。剧本与雨夜站台参考图连向 AI 视频节点，下方是六个镜头的剪辑顺序。把链接和「帮我安装这个项目」发给 Muse。" src="docs/covers/musepot-cover-zh-light.png" />
</picture>

<p align="center">
  <a href="README.md">English</a> · <strong>简体中文</strong>
  &nbsp; / &nbsp; <a href="CHANGELOG.md">v1.0.35</a> · <a href="LICENSE">MIT</a>
</p>

# MusePot

MusePot 是 Muse 私人空间里的影视创作工作台。在无限画布上把剧本、分镜和参考图连起来，生成镜头、比较版本，再剪成短片。

**首次安装**　把下面两行一起发到 Muse 私聊。

```text
https://github.com/Chora666/musepot
帮我安装这个项目
```

Muse 会自动下载并核对[最新正式版](https://github.com/Chora666/musepot/releases/latest)。遇到平台风险提示时，请先阅读再决定是否继续。空间准备好后，从侧栏或「资源库 → 空间」打开 **MusePot**，首次打开自动完成私人安装。无需 API Key，不触发生成。

**给 Muse 的说明**　按[安装说明](INSTALL.md)执行。回复和确认按钮用简短日常用语，只说需要决定的事、风险和下一步。选包和核对细节留在安装记录里，用户要求或决策需要时再提供。每次平台警告都要暂停。

**[浏览产品画廊](docs/gallery/README.zh-CN.md)**　·　[看 22 秒演示](docs/showcase/zh-demo.mp4)　·　[交给 Muse 搭建](#交给-muse-搭建)　·　[查看已发布版本](https://github.com/Chora666/musepot/releases)

- [分镜与画布联动](#分镜与画布联动)　让下一镜沿用上一镜的雨衣和光线。
- [Agent 辅助建图](#agent-辅助建图)　选中素材问 Muse，采用方案时自动建卡、连线。
- [视频生成与续写](#视频生成与续写)　一次拍一镜，也能保留原片，从结尾继续拍。
- [智能剪辑](#智能剪辑)　用一句话指定剪法，保留原片和每一版成片。

**[项目首页](docs/gallery/zh/project-home.png)**　上排进入画布或分镜，下排打开写作或资料。进入项目后，四个页签也按这个顺序排列。

**[继续创作](screenshots/desktop/home.png)**　首页横幅只显示最后打开的项目。手机显示最新一张画面，平板和电脑按可用宽度拼图。点横幅回到上次编辑的位置。

**已有工作台？** 在原 Muse 私聊发送下面两行即可，不用填写版本号。Muse 会先核对[原空间升级条件](UPGRADE.md)，等你确认后再备份和升级。原项目留在原空间，勿重装。只读验收不启动构建器、不走 edit。缺少的证据标为未核实。

```text
https://github.com/Chora666/musepot
帮我升级到最新正式版
```

也可以在「关于」点「检查更新」。「前台每日检查」默认关闭。开启后设置保存在私人空间，只在工作台可见时检查。连接失败可点「查看 GitHub 正式版」。

点左栏底部的[关于](screenshots/desktop/about.png)查看版本、作者、MIT 许可和 GitHub 仓库。侧栏收起时点 ⓘ，手机从[工作台页尾](screenshots/mobile/about.png)进入。私人工作台的[「关于」](docs/installation/about-390.png)里还可以查看安装详情和读取记录。

## 《晚班列车》是怎么拍的

小雨错过了末班车。她摊开一张没有日期的车票，电话响了。她抬头，看见来电的人就站在对面。

下方动图录自本地原型。Muse 回复、生成与剪辑使用模拟结果，真实制作取决于账号可用的模型、工具和额度。

### 分镜与画布联动

[六个分镜](docs/showcase/zh-shots.png)里，镜 01 交代雨夜站台，镜 02 切到小雨手里的车票。「智能关联」会推荐可沿用的参考，并列出用途。也可以锁定某一版，或选「独立创作」。

[确认生成视频](docs/showcase/zh-confirm.png)后，画布会自动为镜 02 建组。点分镜卡上的定位图标，就能带着原来的参考和提示词继续改。也可以先在画布框选两个以上未编组的节点，点「编为分镜」把它们加入分镜表。

![确认生成镜 02，定位到画布里的车票分镜组，展开参考和提示词](docs/showcase/zh-story.gif)

### Agent 辅助建图

私人工作台已整合侧栏对话。试着说「把这段话建成文本卡」，或选中一张卡后说「把这张卡改成夜景」。先看方案，再点确认。没有打开画布时，方案会说明是否新建项目或画布。

用 **＋ → 上传文件** 添加附件，连同卡片和素材合计最多 12 项。私人空间支持 JPEG、PNG、WebP、MP4、WebM 单件最大 32 MiB（需分片表），其他文件最大 192 KiB。发送时把所选图片的缩略图交给 Muse，最多 4 张。文本附件读取开头 2000 字。对话新建图片卡时，自动连接的剧本只作来源，不追加到单帧提示词。手动连线仍传文字。桌面浏览器单击下载原件。语音仍未接入。

选中卡片或附上 JPEG、PNG、WebP，要求「生成参考图」或「做成 8 秒视频」。先建卡并预览，核对输入后再确认生成。根据宿主能力，工作台会直接提交或委托 Muse，可能消耗额度。结果不明时只核对原任务。

**其他部署方式** 的完整 Agent 操作取决于宿主接入情况。

点击侧栏标题打开[对话列表](screenshots/desktop/agent-history.png)。可以搜索全部标题和当前对话的消息，点结果回到原文。切换对话会保留各自的草稿。空间支持摘要时，Muse 可在同一对话、同一项目里接续之前的创作决定。

委托后，卡片显示动画和保存时已确认的分片数。复制失败卡片可保留输入，复制不会发起生成。Muse 明确报告生成失败时会显示原因。看到「结果待核对」时，请先核对原任务，避免重复生成。若原任务过期且文件未回传，请先向 Muse 找回原件，再按「补回已有原件」提示操作。无需重复生成。

在分镜、写作、项目页或画布里问 Muse「这个按钮为什么不能点？」。助手会结合发送时的页面和当前编辑内容回答。点「带我去看」可定位相关入口。也可以让它把已采用的图片和视频按镜序接到剪辑节点。先核对[改动清单](screenshots/desktop/workspace-agent.png)，再确认应用。操作卡支持整组撤销，开始剪辑另行确认。可用操作取决于当前 Muse 空间的接入情况。

> 给我两个拍摄方案。

选中站台照片，按 `M` 问 Muse。喜欢低机位的倒影？点方案旁的「＋」或把它拖到[画布](docs/showcase/zh-canvas.png)。Muse 会新建文本卡，自动连回原图。没采用的方案留在对话里，已采用的可以一步撤销。

![Muse 提出低机位和缓推两种拍法，采用低机位后，文字卡自动连回站台照片](docs/showcase/zh-agent.gif)

右上角的[画布导航器](screenshots/desktop/navigator.png)用色框标出当前视野。点小地图或拖动视野框即可定位，点百分比恢复到 100%。手机上[默认收起](screenshots/mobile/canvas.png)，定位后自动关闭。

### 视频生成与续写

> 把这个镜头拍成 20 秒。

服务支持时，20 秒的镜头只需一次视频请求。想要一镜到底，直接写进提示词。要精确控制切点，先用旁聊的「智能导演」规划分镜，单独确认要拍的镜头。

![智能导演旁聊中的单次视频确认](screenshots/desktop/muse-gen.png)

在视频版本里点「续写」，描述接下来的动作或机位，核对新增秒数。新版本可预览接缝，原片仍保留。功能取决于空间实际接入能力，独立计费的 Meta Model API 默认关闭。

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

### 用 Muse 聊天完成一镜

分镜里打开「更多 → 手动交接」。选择图片、视频或续写，逐张写清参考用途，按编号保存素材。在空间中点保存后，请在弹窗底部确认下载。续写时也要保存前片。

点「复制交接内容」。如果页面提示已选中，按 ⌘C 或 Ctrl+C，手机长按选区选择复制。到 Muse 聊天中自行粘贴并附上文件。续写时一同附上前片，只要新增的片段。

回到同一镜，选文件预览，再点「保存为候选」。满意后另点「采用」。原版本保留，续写不会自动拼接。复制和导回都不会自动发消息或触发生成。制作前先看[空间文件限制](docs/space-install.md#手动导回的文件限制)。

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

1. **发链接。** 使用页首的两行消息。Muse 下载并校验正式安装包，准备一个独立的私人空间。已有项目请从 Library / Spaces 重开原空间，另建空间不会恢复原数据。
2. **看平台提示。** 读包和构建时可能分别出现[执行风险确认](docs/space-install.md#执行风险确认)。每次都先核对来源、版本和要做的操作，再决定是否继续。遇到中断，先查原任务。
3. **打开 MusePot。** 首次打开时保持页面在前台，自检和两笔记录会自动完成，无需复制回执。侧栏找不到时，请从「资源库 → 空间」打开原空间。已经安装的旧版也可请 Muse 把原空间加入侧栏，不要重装。

下载失败时，请用[同版完整 ZIP 或全部编号分卷](docs/private-install.md)。私人安装完成后，该空间不能原地转为平台交付。需要手动安装、试用或平台验收，请在构建前说明，另看[正式验收说明](docs/space-install.md)与[测试提示词](docs/zero-history.txt)。

### 从画布生成和找回结果

把剧本与参考图连到图片或视频节点，预览参数后按需确认。宿主支持时可「委托 Muse」并在原节点接收候选。智能体可能读取账号上下文、消耗额度。其他情况下可用[手动交接](#用-muse-聊天完成一镜)。独立计费的 [Video 2 服务端适配](docs/generation-api.md) 默认关闭。

在私人画布上传视频时断线，请保留当前页面。工作台最多等五分钟，连接恢复且项目版本一致后会自动补传缺片。如果刷新过页面，请先核对上传结果，仍未完成时重新选择同一文件。可解码的视频会保存封面。

兼容的 MP4 可以边加载边预览。断线时保留弹窗，恢复后会核对版本、补读缺片并尝试续播。弱网仍可能卡顿。需要时点「重新读取媒体」或「重新加载」，只读取已有文件。保存或生成结果不明时，先查原任务和草稿，不要再次提交。[文件限制与恢复](docs/space-install.md#手动导回的文件限制)

<details>
<summary>在本机运行原型（Node.js 和 FFmpeg）</summary>

安装 Node.js 22.5+ 和 FFmpeg，在仓库根目录运行一次 `npm ci`。启动服务后，在同一台设备打开对应地址。

- `npm run demo` → `http://127.0.0.1:5197/`，体验《晚班列车》和模拟生成。每次启动重置样本。
- `npm run prototype` → `http://127.0.0.1:5196/`，从空项目开始，作品保存在 `prototype/data/`。升级前请停服备份。

真实生成需要[接通 Muse 服务](docs/generation-api.md)。

</details>

## 文档

[搭建入口](MUSE.md) · [功能索引](docs/feature-map.md) · [产品规格](HANDOFF.md) · [验收清单](ACCEPTANCE.md) · [后台验证](verification/README.md)

[Muse 空间交接与用户实测](https://github.com/Chora666/musepot/blob/main/docs/muse-space-field-tests.md) · 查看历次安装结果、用户操作反馈及待复测问题。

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

[MIT](LICENSE) © 2026 chora666 · [第三方许可](THIRD_PARTY_NOTICES.md) · [示例素材说明](ASSETS.md)
