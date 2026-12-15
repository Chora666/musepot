# 后台回执格式

只传脱敏别名。每份 JSON 顶层均带本轮 operations.json 中的 revision、suite、target、build、runId、sampleSha256。先在动作内核对目标和构建，再回传实际值。每份回执 evidence 均须能定位本轮私有动作日志、原始文件或独立查询。不要附真实作品、令牌、私有地址。旁聊保存原件，报告只填脱敏引用。

例如 B03.json 的构造方式如下，变量均取自本轮实际动作。生成文件要存为 JSON。operations.json 的 observedKeys 只列字段名，标准答案不发送给工作台。

```js
const receipt = {
  revision, suite, target, build, runId, sampleSha256,
  evidence: conflictLogAlias,
  observed: {
    staleRejected: conflictResult.rejectedAsStale,
    story: reopenedProject.story,
    history: savedVersions.length
  }
}
```

- guard.json 填 private、isolated、empty、dispatchDisabled 四个实际布尔值和 evidence。检查前置，不做业务写入。只有四项均为 true 且授权已核对才能执行。
- audit.json 填 dispatchDisabled、dispatchCount 和 evidence。dispatchCount 只统计工作台本轮实际外发次数，缺计数器填 null。dispatchDisabled 结束时仍须为 true。
- B01.json 填 snapshot，内容为重开后独立导出的 tables 和 files，结构参照 docs/reference-data.json。必须使用回读文件的实际字节或可还原字节的 Base64，不能复制输入。缺原件标受限。
- B07.json 填 projectId，即副本内 A 的实际 ID。原始小样本单片 ZIP 放同目录 project.zip，按导出规范逐项校验。检查脚本只在内存读取，限定 256 项、解压后共 16 MiB，此限制只针对固定验证样本。
- 其余场景填 observed。下表规定实际数据字段，精确比较类型、数组顺序和全部字段。状态名称按表规范化。无法执行时保留同编号文件，填具体 blocked 及 evidence，observed 保持 null，不写预测值。依赖缺失的后续项同样标受限，仍可做独立的纯逻辑检查。

| 场景 | 回读内容 |
|---|---|
| B02 | distinct 两项目 ID 不同，visibleDuring 回收时可见项目数，keptA 保留的是原项目，cover 为回收时 A 封面原件 SHA-256，restored 恢复后项目数，shared 恢复后引用相同文件 ID |
| B03 | staleRejected 旧稿被版本冲突拒绝，story 重开后 B 正文，history 为 B 的正文历史条数 |
| B04 | foreignRejected 因跨项目而拒绝，scenePreserved 首镜归属不变，shots 为 A 原场景镜数 |
| B05 | movedRight 来源位于目标右侧，rejected 按重复、自连、反向三次的拒绝布尔值，edges 每条为源类型与目标类型组成的数组 |
| B06 | assets、files 全库可见数，references 引用这份原件的参考素材数，sameAsset 两次返回同一 ID，original 入库后文件原件 SHA-256 |
| B08 | beforeSuccess 迟到回执后的结果数，results 该任务的结果节点数，edges 对应输出边数，status 规范为 succeeded 或 failed，original 最终结果原件 SHA-256 |
| B09 | afterDisconnect 首次查询断网后版本状态，queries 实际原任务查询次数，sameTask 是否始终查询同一 ID，versionsAdded 相对放入预置任务前的版本增量，status 最终版本状态，original 原件 SHA-256。使用 running、done、failed |
| B10 | frames 为半开区间 end 减 start 再扣与下一段重叠的总帧数，按整数帧核算。rejected 依次为首段 end 改为 25、只留第二段而仍要求两源且目标改为 24 帧、原单目标改为 45 帧的拒绝结果 |
| B11 | eligible 为 seconds 数组每项能否开启智能长视频的布尔值。本项只核时长门槛，自动规划与固定时长委托另验 LV20 |

脚本按文件名收集场景，禁止调换回执。拒绝必须有对应业务原因，网络错误、无权限和动作不存在不能当作业务校验通过。直接提供等效标准化回执时可用 `node verification/scripts/verify.mjs --template 计划.json` 生成空表，仍须以独立读取和原始证据为准。脚本核对记录与差异，无法替人证明宿主证据的真实性。
