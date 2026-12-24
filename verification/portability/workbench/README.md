# MusePot 1.0.23 工作台联合试装

仅供全新、独立、私有的所有者测试空间。包内 manifest.json 列出同版产品输入原件，binding.json 记录实际联测包的六个输入摘要和标签。标签用于比对，不是平台签名。不要把此 ZIP 作为安装发行包。

## 离线复核与宿主接线

1. 在隔离临时目录验证 SHA256SUMS。Node 24 运行 `node --experimental-sqlite check.mjs .`。这里模拟身份、SDK、Drizzle，运行实际 handler 与 SQLite，覆盖门禁、账本、冲突、到期和封存。结果仅限本地。
2. 只交 host/ 给唯一构建者。保留宿主生成的 schema、客户端 ./api 和入口，按 host/schema.sql 对应 Drizzle 定义与单条建表迁移。只建一张空表，禁止重用已有库。host/client/src 与 host/server/src 对应文件逐字导入。只填副本 target.ts 的 slug 和 build，分别为新空间实际标识与 binding.json 的完整 tag。不要改核心、手写替代、降级核型或联网安装。
3. 核对构建前后摘要、SDK 严格项目核型、独立存储、实际迁移、空表及审计。无 viewer 的审计页只应自动调用 inspect，结果为 owner-required。核对正式入口始终关闭。不得通过审计页授权。发现隔离或身份不明立即暂停。
4. workbench.mjs 已内联工作台、安装页与桥接，React 与 React DOM 使用宿主版本。core.mjs 已内联可移植后台。实验适配只提供断开状态、空 AI 列表与无联想缓存的画布来源。录音和旧端迁移禁用。工作台只使用虚构内容，禁止真实服务。账本按本次实验事件计算。正式交付、同步写入和真实回调均无对外入口。

## 授权后的所有者操作

只在 owner-empty、installation 503、business 403 和标签匹配时启动。先核对 prepared 的安装页，再激活临时预览，复核安装进度变化。先写固定样本一次，再打开工作台用虚构内容验证保存和快速创作。在新页面复读样本、附件及实际界面。禁止用 test 页面之外的真实作品。失败或响应不明先只读复核，不重复写入。结束时封存并独立重开核查 sealed、business 403。到期仅阻止业务读写，仍须封存。临时授权 45 分钟，快照上限 512 KiB，单附件 192 KiB。平台派发计量未知。不能用联测结果替代正式安装、生产服务或全量验收。

## 仓库内复现

在本目录运行 `node prepare.mjs <全新临时目录>`，再运行 `node --experimental-sqlite check.mjs <该目录>` 和 `node browser.mjs <该目录> <全新证据目录>`。全仓回归通过后运行 `python3 package.py` 生成独立实验包及提示词，默认不覆盖已存在的文件。发布版仍走仓库发行流程。

在仓库中可用 `node verify-readback.mjs <binding.json> <封存面板JSON> [重开面板JSON]` 核对按上述步骤完成的一轮。输入仅私存。复核会按包内账本协议计算摘要和进度，对比固定样本加一条灵感、一次快速创作的计数，并输出应与样本回执相同的附件摘要。
