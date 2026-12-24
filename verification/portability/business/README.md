# MusePot v1.0.23 · 私有 B01–B16 专项包

只在获准的全新隔离 fullstack 空间运行一次。严禁复用旧空间、改动正式入口、部署到产品、分享、联网生成、真实委托或扣费。压缩包不包含授权。授权只来自用户的当次请求。

## 本地复核

在 ZIP 根目录核对 SHA256SUMS。Node 22.13+、Python 3.10+ 可离线复核，无需安装依赖。输出目录须为新的私有目录。宿主只接收 host 目录，不能接收预期结果、本地回执或验证工具。

```sh
sha256sum -c SHA256SUMS
node --experimental-sqlite verification/portability/business/handler.test.mjs host/server/src ../run
python3 -B verification/portability/business/compare.py ../run
```

维护者从仓库根执行 `python3 verification/portability/business/build.py ../MusePot-v1.0.23-B01-B16.zip`。打包器仅选取清单文件，重编浏览器兼容的服务端 core.mjs，再用真实处理函数与本地 SQLite 运行一次。源码位于本目录，esbuild 从同一工作树提取纯函数，source-hashes.json 列出依赖。开发时先运行 `node verification/portability/business/bundle.mjs /tmp/kit`，再运行 `node verification/portability/business/browser.test.mjs /tmp/kit /tmp/new-web-run`。测试中的 SDK、身份和 Drizzle 模板均为本地替身。

## 接线

1. 新建独立私有、不进侧栏的空白 fullstack，名称 MusePot B01-B16 Lab。仅以 schema.sql 为依据声明 schema.ts 与一次建表迁移。不得 DROP、清库、引入其他表、复用历史迁移或初始数据。核实独立存储、未分享、无自动更新、没有 connector 或外发能力。入口 entryReady 始终为 false。
2. 原样接入 host/server/src 与 host/client/src，保留宿主生成的 schema、API、路由入口和 SDK。只在接线副本填写 target.ts 的实际 slug，build 填 b16- 后接 core.mjs 完整 SHA-256。该标签仅识别约定源码，另取真实构建回执。不将身份、SQL、URL 或任务参数设为客户端输入。不可向 core 传递 ctx。SDK 项目核型必须保留全部严格选项。不得将生成后的 core.mjs 当成需要重写的参考稿。
3. 只读审计在无 viewer 时应显示 owner-required 并在读库前拒绝。空表另由构建审计核实。回传构建、隔离、源摘要、迁移、核型、外部请求和入口状态，停止等待。构建器不得代点或触发写动作。
4. 网页 owner-empty 才可按当次授权输入「启动一次后台验证」并按一次运行。start 将固定虚构记录和六张原图一次写入空表。run 仅在本次所有者授权下领取一次，最长 300 秒。业务小快照单行 CAS 与实验门禁在同一 SQL 复核，附件是同表独立只读行。finished 和 failed 均封存，超时后无写入。刷新、关闭或中断只读复核，不重跑、不清表。下载按钮只读分片。
5. 维护者用仓库中的 `python3 -B verification/portability/business/unpack.py 下载文件 新私有目录 core.mjs的SHA256` 解包并独立比较。只处理本套件生成的固定样本，不公开报告。未观察到的派发量、平台计量、重启和设备覆盖记未知。

## 证据范围

本包与产品共用 businessAction、conditionalStore、附件读取和 acceptCallback。B01 用固定样本首写和第二次幂等合并，B02–B06 走真实业务路由。B07 取同版项目快照和文档生成逻辑，以无压缩 ZIP 导出，在空间外独立解压比对。B08 使用虚构回调事务，B09 使用同版中断核对逻辑和模拟的断网、恢复及交付。B10–B16 用同版时间线、时长、创作模板、素材筛选、方向建议、位置校验与真实记录增改。B12 通过业务路由保存预览选段。测试适配仅处理固定输入，无通用生产服务。运行时对无查询参数、固定 Base64 和随机标识做最小适配，见 runtime.mjs。

本实验不含正式工作台。内置固定样本、一次批量写入和汇总回执不覆盖完整 verification/reports/README.md 要求的 21 片输入确认、两轮 ID 映射、平台逐动作日志及同构建正式副本证明。不能把 16 项匹配填成安装报告后台通过。完整验收仍需在私有同构建副本按 verification/README.md 单独采集并复核。
