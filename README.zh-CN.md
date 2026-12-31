<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/covers/musepot-cover-zh-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="docs/covers/musepot-cover-zh-light.png" />
  <img width="100%" alt="MusePot · 两张朱红纸燕参考图与五段剧本。把仓库链接和「帮我安装这个项目」发给 Muse。" src="docs/covers/musepot-cover-zh-light.png" />
</picture>

<p align="center">
  <a href="README.md">English</a> · <strong>简体中文</strong>
  &nbsp; / &nbsp; <a href="CHANGELOG.md">v1.0.36</a> · <a href="LICENSE">MIT</a>
</p>

# MusePot

MusePot 是 Muse 私人空间里的影视创作工作台。在无限画布上把剧本、分镜和参考图连起来，生成镜头、比较版本，再剪成短片。

**[看完整图解](docs/gallery/README.zh-CN.md)** · [安装说明](#交给-muse-搭建) · [正式版本](https://github.com/Chora666/musepot/releases)

**首次安装**　把下面两行一起发到 Muse 私聊。

```text
https://github.com/Chora666/musepot
帮我安装这个项目
```

Muse 会自动下载并核对[最新正式版](https://github.com/Chora666/musepot/releases/latest)。遇到平台风险提示时，请先阅读再决定是否继续。空间准备好后，从侧栏或「资源库 → 空间」打开 **MusePot**，首次打开自动完成私人安装。无需 API Key，不触发生成。

**给 Muse 的说明**　按[安装说明](INSTALL.md)执行。回复和确认按钮用简短日常用语，只说需要决定的事、风险和下一步。选包和核对细节留在安装记录里，用户要求或决策需要时再提供。每次平台警告都要暂停。

<details>
<summary>已有工作台？在原空间升级，保留项目</summary>

在原 Muse 私聊发送下面两行即可，不用填写版本号。Muse 会先核对[原空间升级条件](UPGRADE.md)，等你确认后再备份和升级。原项目留在原空间，勿重装。只读验收不启动构建器、不走 edit。缺少的证据标为未核实。

```text
https://github.com/Chora666/musepot
帮我升级到最新正式版
```

也可以在「关于」点「检查更新」。「前台每日检查」默认关闭。开启后设置保存在私人空间，只在工作台可见时检查。连接失败可点「查看 GitHub 正式版」。

在侧栏底部或手机工作台页尾打开「关于」，查看版本、安装详情和读取记录。

</details>

## 寄给冬天的春天

一只朱红纸燕衔着金种子飞过雪城。它要把春天送到钟楼旁那棵光秃秃的树上。

| 01 · 雪城窗台 | 02 · 枝头的第一朵花 |
|:---:|:---:|
| [![雪城窗台](docs/showcase/spring/snow.webp)](docs/showcase/spring/snow.webp) | [![枝头的第一朵花](docs/showcase/spring/bloom.webp)](docs/showcase/spring/bloom.webp) |

这两张参考图是在 MusePot v1.0.35 网页版生成的。先用文字生成雪城，再把第一张图连到第二张，让纸燕换个位置，保留朱红纸翼和远处的钟楼。

把两张图和五段剧本连到同一张视频卡，画幅选 16:9，时长设为 30 秒。第一张图定下雪城的清晨，第二张图给出花开的瞬间，剧本写清纸燕怎样从窗台飞到枝头。

确认生成后，MusePot 会把生成的视频放回原卡，方便预览、比较版本和下载。

[![画布复演，第一张图连到第二张，剧本和两张图连到同一视频卡](docs/showcase/spring/zh-canvas.png)](docs/gallery/README.zh-CN.md)

[**看完整图解 →**](docs/gallery/README.zh-CN.md)

### 用 Muse 聊天完成一镜

分镜里打开「更多 → 手动交接」。选择图片、视频或续写，逐张写清参考用途，按编号保存素材。在空间中点保存后，请在弹窗底部确认下载。续写时也要保存前片。

点「复制交接内容」。如果页面提示已选中，按 ⌘C 或 Ctrl+C，手机长按选区选择复制。到 Muse 聊天中自行粘贴并附上文件。续写时一同附上前片，只要新增的片段。

回到同一镜，选文件预览，再点「保存为候选」。满意后另点「采用」。原版本保留，续写不会自动拼接。复制和导回都不会自动发消息或触发生成。制作前先看[空间文件限制](docs/space-install.md#手动导回的文件限制)。

<details>
<summary>更多创作工具</summary>

### 从灵感到分镜

把「一颗种子能把春天送到多远？」记在灵感板上，点「转场景」。在剧本里用创作模板拆镜，只追加想保留的部分。选好纸燕的造型后，把折痕、燕尾和颜色写进系列设定，参考图存进素材库。

分镜里的「智能关联」会推荐可沿用的参考。你也可以在画布框选两个以上未编组的节点，点「编为分镜」加入分镜表。

### Agent 辅助建图

私人工作台已整合侧栏对话。试着说「把这段话建成文本卡」，或选中一张卡后说「把这张卡改成夜景」。先看方案，再点确认。没有打开画布时，方案会说明是否新建项目或画布。

用 **＋ → 上传文件** 添加附件，连同卡片和素材合计最多 12 项。私人空间支持 JPEG、PNG、WebP、MP4、WebM 单件最大 64 MiB（需分片表），其他文件最大 192 KiB。在 **工作台 → 数据管理 → 回收站** 可查看已用空间，永久删除不再需要的内容。永久删除无法恢复。发送时把所选图片的缩略图交给 Muse，最多 4 张。文本附件读取开头 2000 字。对话新建图片卡时，自动连接的剧本只作来源，不追加到单帧提示词。手动连线仍传文字。桌面浏览器单击下载原件。语音仍未接入。

选中卡片或附上 JPEG、PNG、WebP，要求「生成参考图」或「做成 8 秒视频」。先建卡并预览，核对输入后再确认生成。根据宿主能力，工作台会直接提交或委托 Muse，可能消耗额度。结果不明时只核对原任务。委托卡片会按回执提示模型繁忙、额度不足或生成超时。遇到「回传失败」，点「核对生成结果」查看原任务，先向 Muse 核对原件，避免重复生成。

**其他部署方式** 的完整 Agent 操作取决于宿主接入情况。

点击侧栏标题打开对话列表。可以搜索全部标题和当前对话的消息，点结果回到原文。切换对话会保留各自的草稿。空间支持摘要时，Muse 可在同一对话、同一项目里接续之前的创作决定。

### 剪辑与续写

把图片或视频连到剪辑节点。选择「静态粗剪」可先用静帧核对节奏。宿主支持时，也可以在视频版本中选择「续写」，核对新增秒数后再确认。原片会保留。

</details>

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
