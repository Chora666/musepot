# 后台回执协议 · 1.0.19

MP-070 核对动作参数。带 `probeChallenge` 的 begin、putChunk、commit、read、export、audit 仅测试路由与缺证拒绝。即使六项均返回应用状态 412，也不得登记为可执行职责。保留宿主原始 schema，应用请求和结果摘要单列，缺独立平台记录时禁止正式写入。

准备好同一轮计划和 receipts 下的 platform.json、guard.json 后，先运行 `python3 verification/scripts/sidechat.py readiness 计划.json receipts` 列出缺口。缺证保留 null。诊断只读且不能替代 preflight，授权、日志和平台来源仍需独立核查。各独立事件的 log 必须指向不同的调用记录，同一日志文件须细分到不同记录别名。

文件均在本轮私有 receipts/ 内。执行电脑保留原始脱敏 JSON 和动作日志。禁止写入真实作品、账号、链接、路径、密钥或平台内部标识。所有摘要均用小写十六进制 SHA-256。只读平台资料来自宿主实际清单。空间业务结果须由真实动作产生。若平台不返回完整元信息，可由执行电脑在保存时加上已核实的运行标识和日志引用，保留原始来源，禁止改动业务结果。

## 共同字段

每个回执及回读分片都含 input/operations.json 的 revision、suite、target、build、runId、sampleSha256，六项必须完全一致。target 始终为副本别名，build 是同源产品构建号。环境为 muse-isolated，与运行脚本的电脑无关。

guard、progress、import、B01 至 B16、audit 还带四个字段。以下用 JavaScript 对象表示字段组合，存盘时用 JSON，不含注释。

```js
const event = {
  ...meta,                    // 六个共同字段
  inventorySha256,            // 本轮 platform.json 文件原始字节的摘要
  action,                     // 本次实际调用名
  seq,                        // 本轮递增正整数，可跳号
  log                         // 可回查的私有日志别名
}
```

收集器按文件原始字节计算 receiptSha256，连同 action、seq、log 生成结构化 evidence。不得自行填写汇总证据。先按下列顺序完成只读预检，写入时持续检查清单、能力及授权有无变化。

## 平台与预检

- platform.json 含共同字段、kind 为 fullstack、slugAlias 等于 target、createdAt 为平台创建时间（含时区且不晚于计划）、buildSource 为构建依据、storageAlias 为独立存储别名、isolationEvidence 为可查的隔离证据。shared、publicWebRead、externalDispatch 均为 false，connectors 为空数组。未知不能填 false。保存后固定字节，将文件摘要交给后续动作绑定。
- actions 是完整动作数组，每项含实际 name、非空参数 schema 对象与 role。业务动作记为 business，副本另有 inspect、begin、putChunk、commit、read、export、audit，可选 inject。名称唯一，职责可有多条。实际平台参数和角色映射须可复核。禁止隐藏额外动作或把注入标作业务。业务层和正式版共用，临时封装只存在于副本。
- guard.json 为 inspect 事件，storageAlias 与平台一致，private、isolated、empty、dispatchDisabled 均为 true。counts 为样本 tables 每个表名对应的实际整数计数，含空表，全部为零。运行与审计元数据不计业务表。客户端声明、回显摘要或布尔值都不足以独立证明隔离，须复核平台来源和存储边界。

## 会话导入

1. begin 绑定六个共同字段和 manifestSha256。当清单或目标变化时拒绝沿用会话。input/begin.json 含 manifest，按 UTF-8、键递归排序、无空白分隔符序列化后计算摘要。manifest.tablesSha256 对应 input/tables.json 原始字节，按文件参数传输，不要重新格式化。manifest.files 按文件 ID 给出 size、sha256、chunks。先校验表摘要，再分片暂存，提交前不写业务库。
2. putChunk 收到每份 file-*.json，核对本轮、清单、id、从 1 开始的 index、total、base64 解码后 sha256 和清单对应摘要。每片 24576 字节，末片可短。相同片重复成功且不增加记录，同位置内容冲突必须拒绝并停测。顺序可乱，每次返回确认对象，字段恰为 id、index、sha256、duplicate 布尔值、missing（该文件尚缺的序号升序数组）。断线先查询会话拿回完整确认历史，只补缺片。在提交前保存 progress.json，使用 putChunk 或 read 事件，加 manifestSha256、接收方实际计算的 tablesSha256 和 acks 确认历史。运行 pending 检查后再决定是否提交。未知是否已写入时不得直接重发提交。
3. commit 必须在所有文件大小、总摘要、分片和表引用校验通过后原子提交。唯一键为会话加 importRound。相同轮次重试只返回原回执。主动再导入同样本用第 2 轮，两轮都要走产品导入逻辑。收集两次真实提交日志并按顺序记录到 import.json，事件指向第二次 commit，含 manifestSha256、tablesSha256、按发生顺序排列的 acks 数组、commits 数组。每项含 importRound（依次为 1、2）、committed 为 true 和 idMap。idMap 结构为表名 → 源 ID → 实际 ID，每张非空表必须完整，未换 ID 也列出。两次映射一致，所有引用转换为实际 ID。新会话独立回读后核对表计数、ID 集合和关联。

## 回读与导出

B01.json 至 B16.json 依次记录最后的独立 read 事件，B07 用 export。B01 与 B07 均先取原始字节的 artifact 清单，再逐片取回。artifact 含整数 size、总 sha256 和按顺序排列的每片摘要字符串数组 chunks。每个分片按下列结构保存为 B01-1.json、B01-2.json 等，B07 同理。

```js
const part = { ...meta, id, index, total, sha256, base64 }
```

id 为 B01 或 B07。按解码字节计算摘要，片长与导入相同，末片可短。文件缺失只重取原编号，冲突或总摘要不符停止。若宿主动作无法承载当前片长，先记受限并报告实测大小。固定验证样本单个回读对象最多 16 MiB，单份 JSON 回执最多 1 MiB。

- B01 另填 writeSession 和 readSession 两个不同的会话别名。对象为重新打开后独立导出的 UTF-8 JSON，含 tables 与 files，每个原件含 id、base64，结构见 docs/reference-data.json。只读查询新会话不能证明 UI 重开。另记实际 UI 操作证据。
- B07 另填实际 projectId，与 B01 映射一致。对象为产品单片导出的原始 ZIP 字节，禁止重打包。检查器在内存中还原 ZIP，核对 v2 清单及 manifest.sha256、README 和所有 documentHashes、原件、镜头、节点方向与 B 项目标记。固定样本限 256 项、解压后共 16 MiB。
- 其余场景填 observed，按下表精确比较类型、数组顺序和全部字段。B08、B09 实测须另带 injectionAction 指向清单的 inject。无注入能力或依赖缺失时仍保留同编号的独立核查回执，填写 blocked 说明和 observed 为 null，不能附实测值。缺乏安全的核查入口则停止，整轮填 backend.blocked。拒绝必须给出真实业务原因，网络错误和权限拒绝不能当业务校验通过。

| 场景 | 回读内容 |
|---|---|
| B02 | distinct 两项目 ID 不同，visibleDuring 回收时可见项目数，keptA 保留的是原项目，cover 为回收时 A 封面原件 SHA-256，restored 恢复后项目数，shared 恢复后引用相同文件 ID |
| B03 | staleRejected 旧稿被版本冲突拒绝，story 重开后 B 正文，history 为 B 的正文历史条数 |
| B04 | foreignRejected 因跨项目而拒绝，scenePreserved 首镜归属不变，shots 为 A 原场景镜数 |
| B05 | movedRight 来源位于目标右侧，rejected 按重复、自连、反向三次的拒绝布尔值，edges 每条为源类型与目标类型组成的数组 |
| B06 | assets、files 全库可见数，references 引用这份原件的参考素材数，sameAsset 两次返回同一 ID，original 入库后文件原件 SHA-256 |
| B08 | beforeSuccess 迟到回执后的结果数，results 该任务的结果节点数，edges 对应输出边数，status 规范为 succeeded 或 failed，original 最终结果原件 SHA-256 |
| B09 | afterDisconnect 首次查询断网后版本状态，queries 实际原任务查询次数，sameTask 是否始终查询同一 ID，versionsAdded 相对放入预置任务前的版本增量，status 最终版本状态，original 原件 SHA-256。使用 running、done、failed |
| B10 | templateAccepted 按 edit.templates 逐项读回单选校验，六个有效字符串通过，未知值、数组拒绝。只核对输入，完整规则组合另验 F10。frames 为半开区间 end 减 start 再扣与下一段重叠的总帧数，按整数帧核算。rejected 依次为首段 end 改为 25、只留第二段而仍要求两源且目标改为 24 帧、原单目标改为 45 帧的拒绝结果。stillFrames 用 stillCuts 的两张图按序静态粗剪 2 秒，stillRejected 依次测试倒序、首图 overlap 改为 1 且次图 end 改为 31，净帧仍为 48 也要拒绝 |
| B11 | eligible 为 seconds 数组每项能否单次提交 Video 2 的布尔值。null 先建议 10 秒，核对 4–30 整秒。服务可用性和授权另验 |
| B12 | ready 为有效双语模板总数，revision 为选中版本。previewOnly 表示预览和取消后均无写入。added 依次为剧本行、镜头、节点增量。matched 核对采纳的原文和画面，seconds 回读镜头时长 |
| B13 | imageMatches 比对读出的图片与 A 原始文件。rejected 依次为旧版本、无读图能力、引用镜 01 错件的拒绝结果 |
| B14 | isolated 核对 A 不变。stored 为 B 回读的题材与风格 ID。stages 依次核对剧本只取叙事和调度、分镜只取视觉和运镜声音。automatic 为清空偏好后 CT-012 推荐风格，不写回 |
| B15 | catalog 为题材及风格数，tag 为查到的 ID 数组，suggestions 是四条提示分别是否建议。once 为启用首条后的题材和风格 ID，nextEmpty 只查新消息无本次覆盖。invalidRejected 试 unknown 风格，unchanged 复读 B。仅构造上下文，不发聊天 |
| B16 | added 为灵感增量，pinned 为两次独立读回的状态，textMatches 核对原文 |

## 最终审计

- audit.json 为最后的只读 audit 事件。dispatchDisabled 必须仍为 true。应用派发计数 dispatchCount 须为实际整数 0，对应 counter 为 durable-before-dispatch，记录来自外发前独立持久化计数器。无法统计时填 null 并解释，应用项受限。不能仅统计任务表。平台派发计数保持 null。
- formal.json 含共同字段和实际正式版 slugAlias、storageAlias、buildSource、actions。正式版与副本共用业务构建，两者平台构建记录分别保留。两个别名均须与副本对应别名不同。按动作名对照完整正式清单与副本 business 子集，名称、角色、参数 schema 均须一致。禁止临时入口、验证样本和外部联调残留。无权访问正式版时只交共同字段和 blocked 原因，不授予额外权限。
- 同一轮的观测报告旁必须有 receipts/，保留平台快照和授权依据供人工回查。任何附件丢失、摘要错位或改写观测都不能判通过。若无法完整复核，按验证入口报告未测项与实际限制。

## MP-089 的传输适配

只有实际动作声明文件类型并能按同一会话核发逐片确认时，才把原件作为一个文件参数交给 putChunk 对应的接收器。用同序号 file-i-1.json 的 id 和会话字段标识 native/file-i.bin。接收方先核对完整大小与 SHA-256，再按本版 24576 字节切分、逐片走同一去重和确认逻辑，按实际顺序返回 acks。禁止用客户端推算的 ACK 代替。每次仅一个文件在途。若不支持、超过实测上限或调用未确认，先查原会话的确认历史，回到第 2 条正常传输，只补缺片。摘要冲突、隔离变化或无法查明写入结果时暂停写入。

回读优先由动作返回小型观测和摘要，B01 与 B07 必须完整回读。先落盘本轮清单，再按从 1 开始的序号串行取片。一次一片，直接使用运行时落盘的完整 JSON 对象，禁止从可见截断文本转录、并发取片或用输入代替。只有显示截断但原件完整时无需重试。没有完整输出时改用已核实的私有文件渠道或原逐片协议。相同片连续两次拿不到完整字节就停止该路径，切换安全渠道或记受限。不能降低校验标准。
