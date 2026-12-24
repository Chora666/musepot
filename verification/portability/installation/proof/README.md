# Proof 独立实验
对照空间用 hatch。实验空间只用 acceptance/host。两者各自执行签收、构建后清点和编译核对。实验端只挂载八个动作，安装表始终空。五分钟会话内仅可提交一次固定样本，重开仅复读。owner.md 给出操作。禁止将模拟接收或应用动作摘要写入平台日志。两份原件交 compare.py 逐项核对。


从完整候选根目录（完整包解压后或差量还原后）核对同版发行输入、实际产品模块及验收层。构建前检查使用 Node 24，无需 npm 安装。三份网页原件的空间外比对另用 Python 3。

```sh
node tools/space-host.mjs verify hatch
node acceptance/capture.mjs acceptance/host
node --experimental-sqlite acceptance/check.mjs acceptance
```
证据目录下 control/ 和 lab/ 分别存四份清点和 profile.json。profile 记录 target（真实 slug）、build（完整 tag）、storageAlias（从实际持久绑定按同一规则脱敏）、storageEvidence（绑定依据）、buildReceipt（构建回执摘要）、private、entryReady、pendingMigrations（数量）、durableRows（表名到行数）、actions（实际动作名数组）。另附动作 schema、迁移原件、空表和审计依据。缺失值留 null，禁止用空间名推定存储。运行 `node acceptance/pair.mjs EVIDENCE_DIR --proof`，另行核对依据。结果仅说明清点与回传观察相符，不能证明平台隔离策略、生产运行或正式后台通过。
构建控制端和实验端后，分别在候选根执行 `node tools/space-host.mjs signoff EVIDENCE_DIR/control hatch` 和 `node tools/space-host.mjs signoff EVIDENCE_DIR/lab acceptance`。输出仅为各自的签收草稿。pair.mjs 的退出码 2 表示清点匹配但 private 未知，仍不得正式验收。明确非私有或清点错误退出 1。不得覆盖草稿或把控制端清点用于实验端。
另保存平台原样 actions.json 并运行 node acceptance/routes.mjs EVIDENCE_DIR --proof。观察应用调用摘要只用于去重，平台管理日志和禁外发证明须由独立来源提供。缺失则保留未知，禁止将实验记为正式验收。核对网页导出的三个 proof-*.json 时在同一私存目录放入实验端 profile.json，再执行 python3 -B acceptance/review.py 目录。对照空间与实验空间均禁止分享、交付、真实服务或委托。

写入前把所有者下载的 proof-observe.json 与 Lab 的 profile.json 放进同一私存目录。执行 node acceptance/plan.mjs 目录，将输出单独保存为 plan.json。计划绑定本次空间、构建、样本和运行编号。按 verification/reports/README.md 独立取证并执行 readiness 与 preflight。应用哈希不证明平台授权，缺口不得以应用记录补填。正式流程受阻时只在明确取得隔离实验授权后执行固定样本。
