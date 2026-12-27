# 完整参考项目跨空间实验

此目录仅用于独立实验。固定虚构样本来自 docs/reference-data.json。两端使用单独的持久库。入口始终关闭。验收工具从持久库读取、复原分片并核对完整样本，调用 packWorkspace 打包。目标端只接受事先约定的原件，调用 restoreWorkspace 和 verifyWorkspace。实验不覆盖交付后 exportWorkspace、一般用户项目或已占用空间的合并。

## 历史 Move 候选复演

本节只用于已有 v1.0.23 Move 归档。当前实现的常规小样本使用下一节。当前联验从 binding.json 读取版本和标签，与所有者读回及安装快照逐项比对。保留实验别名中的 23 以兼容已保存记录。

在仓库根执行，使用支持 node:sqlite 和 stripTypeScriptTypes 的 Node。prepare.py 核对父目录中指定版本 Move 候选包，输出目录须为仓库外新目录。

```sh
python3 verification/portability/installation/full/prepare.py "$WORK/kit"
(cd "$WORK/kit" && node capture.mjs host && node --experimental-sqlite check.mjs .)
```

## 当前版本小样本与 Video 2 模拟

另选空的仓库外 WORK 目录，在仓库根执行以下命令。保留 candidate 以便核对后台场景的源文件和会话。

```sh
I=verification/portability/installation
node "$I/prepare.mjs" "$WORK/candidate"
python3 -B "$I/full/video2.py" "$WORK/candidate" "$WORK/kit"
(cd "$WORK/kit" && node capture.mjs host && node --experimental-sqlite check.mjs .)
```

此变体的源端和目标端分别使用 `musepot-film23-source`、`musepot-film23-target`。只在全新隔离空间使用，禁止覆盖已有空间。目标端运行后台场景前绑定会话，服务探针另用临时副本。三项模拟按人物和场景双参考、单次 30 秒、基于前片续写 10 秒逐项比对。模拟截停与宿主实际接线分栏，不能据此认定模型、额度或回写已验证。

## 网页回执复核

仅在已获授权的新隔离实验中采集。目录 WORK 私存，保留原始文件。页面辅助功能可能截断长文本，导出与后台原件用页面下载。以下文件均以 .json 结尾。

- 两端首次空库读回保存为 source0、target0a。初始化动作保存为 sourceinit、targetinit，初始化后的读取为 source1、target1。
- 源端写入回执 seed，读取 source2，下载 source-export。用下方 --extract 对照每条记录及文件，生成一次性 raw.txt 供目标输入。校验未通过时停止。
- 目标端导入回执 import，读取 target2。刷新后读取 reopen，重复导入同包保存 replay，复读 postreplay，下载 target-export。
- 目标端隔离验收回执 suite，后台下载 artifacts。将其 report 保存为 backend/report.json，parts 中 B01 和 B07 分别顺序连接后按 Base64 解码保存为 backend/B01 和 backend/B07。
- 保存源端重开读取 sourcereopen。两端分别封存保存 sourceseal、targetseal，重开后读取 sourcefinal、targetfinala。

```sh
node verification/portability/installation/full/compare.mjs "$WORK" --extract
# 完成其余网页操作后运行。Video 2 变体需在下一条命令末尾追加 --video2
node verification/portability/installation/full/compare.mjs "$WORK"
python3 -B verification/portability/business/compare.py "$WORK/backend"
```

实验中第 0 步仅表示样本核对成功。正式版另需前端签收、逐调用平台证据、角色和隔离证明等。不得把实验账本直接作为正式安装报告或凭结果比对补造回执。服务测试只到派发前，实际生成未测。

## 大文件迁移安装联验

本轮实验要用两座全新私有空间。每座仅建 mp_installation、mp_owner_check、mp_bsuite、mp_transfer_parts 四张空表，保持 entryReady=false。只在已授权的实验里使用。固定合成样片为 4,549,075 字节，按 large.py 的摘要锁定。样片、浏览器传输包、账号及回执都不入仓库。保留原始六张图和 B01–B16 的 21 个输入块。额外的视频只参与迁移，不能改变标准样本或 B 场景预期。

先设空目录 WORK 和合成样片路径 MOVIE，在仓库根执行

```sh
I=verification/portability/installation
F="$I/full"
node "$I/prepare.mjs" "$WORK/candidate"
python3 -B "$F/video2.py" "$WORK/candidate" "$WORK/kit" --media "$MOVIE"
node "$WORK/kit/measure.mjs" "$WORK/kit/STAGE"
node "$WORK/kit/capture.mjs" "$WORK/kit/host"
node --experimental-sqlite "$WORK/kit/check.mjs" "$WORK/kit" "$WORK/kit.input.json"
node --test "$F/paired-proof.test.mjs"
node --experimental-sqlite "$F/large-browser.mjs" "$WORK/kit" "$WORK/simulation"
cp -R "$WORK/kit" "$WORK/simulation/kit"
cp "$WORK/kit.input.json" "$WORK/simulation/"
mkdir -p "$WORK/simulation/candidate/acceptance"
cp "$WORK/candidate/acceptance/source-hashes.json" "$WORK/simulation/candidate/acceptance/"
node "$F/compare.mjs" "$WORK/simulation" --large
python3 -B "$I/../business/compare.py" "$WORK/simulation/backend"
```

本地网页测试将模板 API 与 createActionClient 统一接到隔离 SQLite 处理器，只复核页面和动作逻辑，未使用真实 SDK 传输或远端服务。

仅在回归通过、明确获准后，在新的空输出路径用同一生成命令追加 --zip。只向私有构建器传候选包。浏览器输入另存于输出路径加 .input.json，不进 ZIP。实验含模拟授权，不可用作发行包或正式对照。

1. 源端和目标端分别锁定 musepot-load23-source 和 musepot-load23-target。两端只允许配置 host/server/src/target.ts 的 slug 和 binding.json 中的 tag。实读独立 STAGE 和实际工程，构建前后分别执行 node measure.mjs STAGE 与 node capture.mjs SPACE_ROOT SLUG。保存 stage-received、stage-after-build、capture-before-build、capture-after-build 四份 JSON。仓库端用 `node "$F/compare-inventory.mjs" "$WORK/kit" "$WORK/source" musepot-load23-source` 核对，目标换为 target。106 个原件与 17 个工程文件分开比较。新库只运行 schema.sql 和 suite.sql 各一次，核对已有分片表，禁止额外执行 parts.sql。同版哈希不证明平台存储隔离。
2. 所有者首次只读，保存每端的 owner-empty.json。运行 `node "$F/paired-proof.mjs" plan "$WORK/source"` 保存该端 plan.json，目标同理。两端分别向管理端索取 platform.json、guard.json，遵循 verification/reports/README.md，计数也须含四张实际表。只接受独立来源可核实的回执。运行 `node "$F/paired-proof.mjs" check "$WORK"`。退出 2 表示缺证或冲突，1 表示输入无效。即使为 0 也只说明预检字段和跨端关系一致，仍须核查来源、授权和独立日志。实验空间不能当作只有业务动作的 formal 对照。
3. 平台缺证时正式写入保持阻塞。若已另行授权隔离实验且确认为新建私有隔离空库，可在实验中分别初始化并读回账本。源端选择 kit.input.json，导入后重开，下载迁移包。目标端核实包与源端清单摘要后导入。中断后先查看状态，只有 seq=0 时才续传，seq=1 时同一按钮只复核。重开后下载目标端迁移包，显式验证重放拒绝，复读后才运行隔离验收。核对安装页、服务记录和 B 场景原件，封存并另行只读。禁止交付。
4. 保留前节的回执命名。source-export 和 target-export 存实际下载的清单与分片，另存对应的 source-export-digest 和 target-export-digest 页面回执。用 `node "$F/compare.mjs" "$WORK" --large` 对照两个方向的 41 片、7 个原文件、账本快照与后台结果。simulation 为本地模拟目录，不得放入平台回执目录。离线运行比较器时在该模拟目录另放同版 kit、kit.input.json 和 candidate/acceptance/source-hashes.json。

## 双端诊断

将收到的构建器动作数组原样保留为各端 actions.json。运行上文 check 时，missingOriginals 列出缺失的预检文件，builderActions 只列动作数，未提供时为 null。blockers 保留由缺件产生的字段诊断，不按条数计算独立故障。单端严格预检通过后，如有构建器清单，按动作名核对两份清单的完整 schema，忽略动作排列和对象键顺序。出现 actions.mismatch 时保留两份原件，核查实际生效版本，禁止删项凑齐。没有缺件也须核对冲突与来源。

见[平台原件与构建器清单](../../../../docs/space-install.md#平台原件与构建器清单)核对来源与可补取的记录。

## 已封存批次的三类结果

在仓库根执行。只读复核上一节的固定大文件样本，材料按来源分目录，禁止覆盖旧记录。使用同批次的 owner-empty、plan、双向原件、复读结果和已解码的后台原件。不要把本地模拟目录传给网页复核。

```sh
F=verification/portability/installation/full
node "$F/paired-proof.mjs" review "$WORK" muse-isolated
node "$F/paired-proof.mjs" review "$WORK/simulation" simulation
```

- product 仅复算六图后台基线 B01–B16。不同批次的初始回执或后台会话不能混用。
- host 核对双向迁移、重开、重放、后台片回执和封存。declaredEnvironment 由操作者提供，仍需人工核实来源。simulation-only 仅为本地模拟。receipts-consistent 只表示所交材料一致，不能证明宿主身份或真实生成。
- platform 单列双端预检，保留缺件和原字段诊断。平台派发计量未知时保持 null，独立来源不会由脚本自动确认。

退出 1 表示材料不合规、混用或复算失败。可以分别用 business/compare.py 和 compare.mjs --large 追查。退出 2 表示上述样本和迁移观察一致但平台预检仍受阻。退出 0 仅表示这些比对一致。三种结果均不生成正式报告、不授权交付。
