# MP-083 首批资料筛选

2026-12-15 · [模板目录与核查](README.md) · [机器索引](index.json)

只读取公开文字与许可证。未执行第三方脚本、安装技能或导入媒体。帖文用来查找项目，帖内工具的可用性和成片效果未经实测。

| 入口 | 筛选结果 | 对应方向 |
|---|---|---|
| [人像提示词清单](https://x.com/half_of_snow/status/2132542889918087396) | 抽查 [表情](https://github.com/zhouwei713/facial-expression-prompting/blob/HEAD/LICENSE)、[短片](https://github.com/jnMetaCode/ai-shortfilm-prompts/blob/HEAD/LICENSE) 根许可为 MIT，短片仓库另有[原始提示词保留权利的例外](direction.md#fd0-来源核查)。[写实人像](https://github.com/liangdabiao/realistic-portrait-video) 未读到根 LICENSE。未收录提示词或案例。 | CT-001、003、005 可继续研究眼神、动作与参考图冲突。 |
| [素材工具](https://x.com/fzc8848848/status/2132108331913199872) | [Cobalt](https://github.com/imputnet/cobalt/blob/HEAD/LICENSE) 根许可为 AGPL-3.0，属于下载工具。 | 不进入模板。素材授权另核。 |
| [动画短片](https://github.com/sonlovinbot-team/Muse-animated-short-film/tree/72561de52eb8e9ee240f5f79d0485e8d584912a8) | 核对固定提交的 [MIT 许可](https://github.com/sonlovinbot-team/Muse-animated-short-film/blob/72561de52eb8e9ee240f5f79d0485e8d584912a8/LICENSE) 与下列两份文件。与下一行第二个项目重复，仅计一次。 | CT-003、005 使用改编规则。 |
| [六个影视项目](https://x.com/lwssfxhj/status/2130154584735896047) | 另四个项目 [镜头](https://github.com/masonmosen/muse-video-prompt-skill/blob/HEAD/LICENSE)、[剧组](https://github.com/LuoJiangYong/muse-video-skill/blob/HEAD/LICENSE)、[火柴人](https://github.com/CryptoYuyyy02/stickman-video-director/blob/HEAD/LICENSE)、[手绘](https://github.com/threerocks/sweety-handdraw-video/blob/HEAD/LICENSE) 根许可为 MIT，仅作线索。[提示词集](https://github.com/apimodels/muse-video-prompts/blob/HEAD/LICENSE) 为 CC BY 4.0，未导入第三方案例。 | 可继续研究 CT-004、009、011。 |
| [动效工具清单](https://x.com/jonnyhlkw/status/2125801726603407484) | 以渲染、动画、音频分析工具为主，未逐库审计。 | CT-007、008、011 只写形变、节拍及对照的创作要求，不依赖外部引擎。 |

## 实际采用

- CT-003 将 [02-story-and-script.md](https://github.com/sonlovinbot-team/Muse-animated-short-film/blob/72561de52eb8e9ee240f5f79d0485e8d584912a8/references/02-story-and-script.md) 的角色动机、段落情绪与声音动机改编为创作规则。
- CT-005 将 [04-mega-prompts.md](https://github.com/sonlovinbot-team/Muse-animated-short-film/blob/72561de52eb8e9ee240f5f79d0485e8d584912a8/references/04-mega-prompts.md) 的动作可行性、镜头和声画组织改编为分镜要求。
- 两份 JSON 的 origin.sources 各自保留 Đặng Hữu Sơn 的完整版权及许可、固定提交号、路径与修改范围。12 份故事、剧本与分镜示例均独立编写。未采用样片、角色、首尾帧、固定十秒切段、硬编码画幅或宿主命令。
