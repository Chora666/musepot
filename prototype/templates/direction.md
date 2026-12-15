# 影视题材与导演风格 · 创作索引

[返回总索引](../../docs/feature-map.md#创作与交接核查) · [桌面中文](previews/direction-desktop.png) · [手机宽度英文](previews/direction-mobile.png)

## FD0 来源核查

2026-12-15 逐个核对公开版本的根许可与例外。下表链接固定到提交。[发现清单](https://github.com/UnderleveledBuilder/awesome-short-drama-skills) 的 CC0 只用于清单本身。既有动画短片等资料另见[模板来源](sources.md)。

| 查阅范围 | 许可与取舍 |
| --- | --- |
| [zhanghao123vip/ai-manju-skills](https://github.com/zhanghao123vip/ai-manju-skills/blob/77fb32a53a00ca7f455cba6a74ec1b05e1a63fb4/LICENSE) | MIT · zhanghao123vip，题材分类调研 |
| [Shanyin-ai/shanyin-director-master](https://github.com/Shanyin-ai/shanyin-director-master/blob/30f0daecaf0754e08cf88ece83fabf3a2372a016/LICENSE) | MIT · Shanyin，情绪、类型与镜头的区分 |
| [62656456/ai-film-skills](https://github.com/62656456/ai-film-skills/blob/5fda5740853969c3dcb690b5b386dd1acc4c5f02/LICENSE) | Apache-2.0，另有 [第三方声明](https://github.com/62656456/ai-film-skills/blob/5fda5740853969c3dcb690b5b386dd1acc4c5f02/THIRD_PARTY_NOTICES.md) 和子目录授权。只查阅设计分类，排除字体、脚本和技能文件。 |
| [wuwangzhang1216/DirectorSKILL](https://github.com/wuwangzhang1216/DirectorSKILL/blob/c65ae0d14457053efb1e354c7e7f7e120d97fad1/LICENSE) | MIT · wangzhang-wu，导演方法分类调研，产品不按人名模仿 |
| [jnMetaCode/ai-shortfilm-prompts](https://github.com/jnMetaCode/ai-shortfilm-prompts/blob/cd7f330ee6da537aa40efbfbd7c3986e41363143/LICENSE) | jnMetaCode 自作部分 MIT，[NOTICE](https://github.com/jnMetaCode/ai-shortfilm-prompts/blob/cd7f330ee6da537aa40efbfbd7c3986e41363143/NOTICE) 单列 Mx-Shell 内容保留权利。排除提示词、案例和素材。 |

两库中英文规则与演示片段独立编写。未安装、运行、复制或分发上述仓库的 Skill、示例或资源。未来引入具体文件需重新核对文件来源、许可、版权声明与归属。

## 本地核查

| 编号 | 关联 | 实现和证据 |
| --- | --- | --- |
| FD0 | MP-086/087 | 已核对以上五个提交和许可，保留排除项。 |
| FD1 | MP-086 | [28 种题材](../shared/genres.ts)，双语名称、叙事约束、样例、无匹配留空。film-direction.mjs 逐条通过。 |
| FD2 | MP-087 | [13 种导演风格](../shared/direction.ts)。28 × 13 × 中英文组合、自动与手选优先级、写作与镜头字段隔离均通过。 |
| FD3 | MP-033/035/083 | [选择器](../src/DirectionPicker.tsx)与剧本候选。creation-templates.mjs 已核对桌面中文和手机宽度英文的取消、保存、非法值拒绝、采纳前不改正文。 |
| FD4 | MP-085 | workspace-agent.mjs 已核对项目与画布同一配置、帮助、计数、查进度不下发创作规则、项目隔离、改风格后旧计划拒绝应用。 |
| FD5 | MP-036 | 同一测试重新载入项目，在场景内载入剧本、生成并采纳两镜。已读回运镜、声音和场景归属，未自动建卡。 |
| FD6 | MP-079/085 | creation-templates.mjs 已核对画布六段提示词切换风格、重生成、显式采纳后读回、画布侧栏 Agent 继承项目。 |
| FD7 | MP-022/036/047 | creation-templates.mjs 实际调用本地确认生成。采纳前后均无画布，确认后创建对应输出节点，模拟视频完成。节点及派发内容与已采纳提示词一致。 |
| FD8 | MP-035/086/087 | creation-templates.mjs 复测并发保存冲突、清回自动、未绑定项目时临时选择和跨请求隔离，通过。 |
| FD9 | MP-086/087 | film-direction.mjs 逐行比较下表 41 个 ID、名称、推荐风格、画面、运镜与声音，已通过。 |
| FD10 | MP-085/086/087 | [能力索引](../shared/agentDirection.ts)逐条检查 41 个条目的双语名称、别名、标签、建议及反例。 |
| FD11 | MP-085 | [发送逻辑](../server/workspaceAgent.ts)核查按需查阅、跳过、确认、拒绝未知 ID、保留原文与项目设置。 |
| FD12 | MP-085 | 侧栏忽略、撤回启用、发送、下一条重置。[桌面](previews/agent-suggest-desktop.png) · [手机宽度](previews/agent-suggest-mobile.png) |
| FD13 | MP-014/036/086/087 | 读回项目设置，在分镜修改，切换到画布，核对仅题材、仅风格、清空后返回。分镜 [桌面](previews/shots-direction-desktop.png) · [手机宽度](previews/shots-direction-mobile.png)，画布 [桌面](previews/canvas-direction-desktop.png) · [手机宽度](previews/canvas-direction-mobile.png) |
| FD14 | MP-083/085/086/087 | 「纪录片」「伪纪录片」、Documentary、Mockumentary 同指 documentary。CT-012 第 2 版默认手持纪实，原 mock 保留为「访谈反差」。旧项目按原 ID 读取，已采纳文字和镜头不变。[桌面](previews/FD14-desktop.png) · [手机宽度](previews/FD14-mobile.png) |
| FD15 | MP-032/036 | 场景筛选按工具栏可用宽度布局。620 像素及以下镜数与时长另起一行，筛选与箭头不换行。WebKit 下打开 Agent，切换长名称的空场景，再切回全部场景。核查 320、375、390、510 像素宽度。[英文](previews/scene-picker-en.png) · [中文](previews/scene-picker-zh.png) |
| FD16 | MP-035/083/086/087 | CT6 覆盖模板目录、详情和 AI 助手。题材与风格入口始终有边框、内边距和箭头，桌面悬停不移位，触屏直接打开。选定项目且输入为空时显示带文件夹图标的「载入剧本」，载入后不覆盖后续编辑。[桌面悬停](previews/FD16-hover.png) · [桌面详情](previews/FD16-desktop.png) · [手机宽度](previews/FD16-mobile.png) |

## Agent 侧栏

[本地能力模块](../server/agentKnowledge.ts) `direction` 指向同一份题材和风格库。`GET /api/ai/index` 的 `directions` 列出名称、关键词、匹配表达式、标签和题材推荐的风格 ID。可用 `?tag=%23style-still` 筛选。Agent 在任务内用 `read({kind:"direction",id:"style:still"})` 查询，省略 id 时按 offset 每页读 12 条。

- 输入「写一段爱情，手持摄影」或 “Write a romance with a handheld camera”，输入框上方提示「爱情 · 手持纪实」。中英文关键词在本地匹配。查询进度、询问用法、明确否定或与项目一致时不提示。
- 直接发送或关闭建议沿用项目设置。点「本次启用」后，可再次点击撤回。发送时把本条选择存入 `context.useDirection`，消息下保留名称。未提及的维度沿用项目手选，未选风格时取题材推荐。只把当前阶段的规则交给 Agent，下一条恢复项目设置。
- 分镜和所属画布的标题区只显示项目设置。只选题材时一并显示其推荐风格，只选风格时仅显示风格。点击名称可调整，两项均清回「自动」后隐藏。无项目画布、单条消息的临时选择不新增项目标记。调整不改写既有内容。

## 从哪里进入

- 剧本底部「模板」和分镜工具栏的网格图标打开[创作模板](../src/TemplateLibrary.tsx)。先选题材、风格，或选模板后调整。模板示例是固定样例，不随项目改写。填写创作要求或载入剧本，选「转剧本」或「拆分镜」才发起写作。
- [Agent](../src/Muse.tsx) 的网格入口跟随当前项目或画布所属项目。普通对话发送时，[服务端](../server/workspaceAgent.ts)记录项目设置快照。创作任务按阶段附加 agent.filmDirection。帮助查询不附加创作规则。修改设置后旧的待执行计划必须重新预览。
- [画布文本](../src/NodeComposer.tsx)选段或全文打开 AI 助手，图片和视频在[提示词润色](../src/pages/CanvasCards.tsx)里调整。分镜高级选项的六段式润色也走[同一助手](../src/ai.tsx)。应用新配置后旧候选失效，点「重新生成」才再次请求。
- 项目保存前可以取消。无所属项目时，AI 助手的「本次使用」只在本次窗口内生效。打开模板要先选择写入项目。

## 数据与边界

[projects.direction](../shared/model.ts) 为可空 JSON，仅保存手选的 genre、style 两个稳定 ID。缺省或清空即自动。旧库启动时补列，不改概览里的类型和视觉风格。[写入校验](../server/db.ts)拒绝未知字段与 ID。更改以打开时的值为基准，冲突保留较新的项目设置。已有作品不回写。

模板和 AI 助手的[规则选择](../shared/direction.ts)按维度独立处理。手选优先，自动先匹配本次文本的明确关键词，再看已有模板。CT-002、004、012 分别提供悬疑、荒诞喜剧、伪纪录片，CT-006 提供长镜调度。其余按下表推荐，仍无依据就留空。自动匹配为本地关键词规则，不代表模型识别。Agent 侧栏须确认才采用关键词建议。项目长期统一请使用「应用到项目」。

[写作接口](../server/index.ts)读取项目已保存值。用户原文、模板指导、主动选择的素材与 filmDirection 分开传递。写作阶段取叙事和调度，分镜及提示词阶段取画面、运镜和声音。镜头提议经采纳进分镜，确认视频生成再由[分镜制作](../server/studio.ts)建卡。不会把规则库、示例或 ID 直接拼入视频提示词。手动修改过的提示词遵循原有自定义提示词优先规则。

[本地演示](../tests/fixture.mjs)使用固定剧情片段和镜头示意，视频由现有模拟服务产出。真实 Muse 写作、Agent 分析、成片风格及真机表现待验。仅在原型内核查，没有新增或改动正式交接步骤。

## 题材索引

| ID | 题材 | 自动推荐 | 镜头侧重 |
| --- | --- | --- | --- |
| cultivation | 玄幻修仙 | 空间史诗 | 代价先于奇观入画 |
| magic | 西幻魔法 | 空间史诗 | 用同一构图对照施法前后 |
| mecha | 星际机甲 | 主观跟随 | 在舱内反光里交代外部尺度 |
| loop | 系统无限流 | 对称冷幽默 | 重复机位，只突出变化的条件 |
| wasteland | 末日废土 | 手持纪实 | 用物资余量标记时间 |
| revenge | 重生复仇 | 明暗遮挡 | 让旧记忆与当下证据同框 |
| time | 穿越重生 | 诗意蒙太奇 | 让同一物件对齐两个时空 |
| palace | 宫廷博弈 | 明暗遮挡 | 用前后站位表现礼仪等级 |
| estate | 宅门家族 | 群像调度 | 让座次变化显出家中权力 |
| court | 朝堂权谋 | 对称冷幽默 | 分层呈现发言者与旁听者的反应 |
| wuxia | 武侠江湖 | 长镜调度 | 先交代双方位置，动作保持方向 |
| farm | 种田经商 | 群像调度 | 以劳动细节串起投入和收成 |
| comeback | 都市逆袭 | 节奏快切 | 再次出现开场被忽略的细节 |
| sweet | 总裁甜宠 | 双人关系 | 用视线高度改变强弱关系 |
| family | 家庭伦理 | 群像调度 | 重复家中日常动作，突出细微偏差 |
| business | 职场商战 | 节奏快切 | 同框交代期限和决策者的反应 |
| period | 年代故事 | 克制定机 | 把年代线索放进行动所需的道具中 |
| industry | 娱乐圈 | 访谈反差 | 用反射面并置台前与幕后 |
| youth | 校园青春 | 主观跟随 | 从群体队形中显出个人选择 |
| folk | 民俗怪谈 | 悬念留白 | 从日常仪式里只突出一处异常 |
| mystery | 悬疑刑侦 | 悬念留白 | 让物证可辨认，暂不强调其意义 |
| noir | 黑色犯罪 | 明暗遮挡 | 让遮挡在选择后才移开 |
| thriller | 心理惊悚 | 悬念留白 | 保留视线死角，限制主观信息 |
| comedy | 荒诞喜剧 | 对称冷幽默 | 让笑点在画面边缘发生 |
| romance | 爱情 | 双人关系 | 用两人之间的空隙表现关系 |
| scifi | 科幻 | 空间史诗 | 用日常物件显出技术造成的差异 |
| realism | 社会现实 | 手持纪实 | 保留环境中限制行动的细节 |
| documentary | 伪纪录片 | 手持纪实 | 以跟拍视角保留虚构场景的空间关系 |

## 导演风格索引

| ID | 风格 | 运镜 | 声音 |
| --- | --- | --- | --- |
| handheld | 手持纪实 | 肩高轻晃，略迟于人物转身 | 保留衣料摩擦与现场底噪 |
| still | 克制定机 | 固定中远景，纵深内调度 | 让画外环境声延续到空场 |
| suspense | 悬念留白 | 前景遮住一角，缓慢移焦至线索 | 声源先于画面出现，揭晓时停顿 |
| longtake | 长镜调度 | 连续横移跟随，借走位改变景别 | 随人物距离连续改变声场 |
| symmetry | 对称冷幽默 | 正面居中，保留两侧对称空间 | 重复节拍突然少一拍 |
| montage | 诗意蒙太奇 | 以形状相似的局部衔接视线 | 让前一段声音提前搭到下一处 |
| cut | 节奏快切 | 短促推近，动作落点对齐节拍 | 用短促实音标记每个动作落点 |
| pursuit | 主观跟随 | 贴近肩后随视线转向 | 呼吸居前，远声随转身偏移 |
| epic | 空间史诗 | 低位广角缓升，人物留在下沿 | 近处单响过渡到宽阔远场 |
| two | 双人关系 | 同框双人，沿两人中线轻推 | 在对话间保留换气声 |
| shadow | 明暗遮挡 | 侧逆光下小幅横移，让暗部逐渐打开 | 从暗部传来一次清晰的近响 |
| ensemble | 群像调度 | 分层构图，焦点在前后排间交接 | 用方向不同的人声引导注意力 |
| mock | 访谈反差 | 采访构图，迟疑后轻摇向背景 | 保留尴尬静默与现场插话 |

## 复测

FD0 为人工许可核查。FD1–FD16 随三个专题测试文件执行，复跑共 37 例通过（含既有回归）。另行核对 CT-012 在桌面 Chromium 与手机宽度 WebKit 的模板标题、配置与示例，复测 320–1440 像素宽度下标记可点击且标题区无横向溢出。类型检查通过。

复测时在成片上撤销，跨主题操作前适应画布。侧栏对话的排队与撤回另按 chat.mjs 复测。宿主复验按 F19–F27 和 B12–B16 分别记录界面证据与后台回执。

在 prototype/ 下构建后运行 `node tests/run-all.mjs film-direction creation-templates workspace-agent`。设置 `FD_CAPTURE=1` 可在已有的仓库 dist/ 生成隔离样例的桌面中文和手机宽度英文截图。
