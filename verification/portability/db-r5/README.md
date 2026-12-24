# MusePot v1.0.23 · 数据库专项 R5

仅限同一账号离线复核。原空间和原探针继续暂停。包内没有部署程序、迁移、真实配置、测试身份凭据或历史报告。不要把本目录并入工作台安装包。

## 离线复测

先核对 ZIP 长度、SHA-256 和路径安全。解压到独立空目录，确认 9 个普通文件、无链接、无重名或越界路径。使用带 node:sqlite、stripTypeScriptTypes 和 Web Crypto 的 Node 22.13 以上版本，无需联网。

```sh
shasum -a 256 -c SHA256SUMS
node --experimental-sqlite --test verify.test.mjs
node --experimental-sqlite --test elapsed.test.mjs
```

清单覆盖 8 个文件。第一组 38 项使用可控时间。第二组 1 项按本机 SQLite 时钟真实等待约 120 秒。分开记录命令、输出、跳过数和退出码。超时保留中断记录，禁止修改时钟或缩短窗口。

verify.test.mjs 从实际 App.tsx 读取页面事件处理函数，替换 React 状态收集、时钟和 RPC 传输。offline.mjs 加载实际 actions.ts 的 handler，模拟身份、SDK 注册和 SQL 参数绑定，在独立内存 SQLite 中执行 SQL 并返回 bigint。签名与验签调用 Web Crypto。模拟注册不执行 SDK 参数校验。该组结果仅覆盖本地行为，宿主驱动、并发调度、日志、有效构建、真实浏览器和安装验收分别取证。仓库另存本地浏览器和模拟类型回归，均无法代替真实 SDK 核型。

## 真实 SDK 离线核型

在第二个临时目录使用原有离线依赖和原脚手架，保留真实 ./schema、./api 及 actionFields 的生成方式，用本包三份接线原件覆盖对应临时文件。按实际项目配置对服务端与客户端分别严格核型，记录 SDK 和 TypeScript 版本、命令、诊断和退出码。若只有模板可核对，单独说明。禁止替换 Viewer 声明、跳过原件、关闭严格检查或在原件里添加断言。不要联网安装或运行宿主构建。

- server/src/actions.ts 在访问 ownerUserId 前检查 viewer.source 为 local。缺身份、未认证、委托、非所有者、目标不匹配、调用标识为空都不得访问表。特别复查 R4 的 TS2339。
- client/src/App.tsx 使用 inspect.startContext，startInsert 接收 phrase 和 proof，返回 runAlias。后续自动写操作传 proof，手动关闭传 phrase 和 expectedRun。核对生成客户端的嵌套对象、可空字段和所有调用点。旧 token 契约不能沿用。
- server/src/target.ts 的 slug 和 build 必须留空。真实宿主目标与生效构建、独立存储、已执行及待执行迁移仍需独立证明。禁止从 viewer 或请求补填配置，禁止重放迁移、清表或删除旧数据。

## 核对标准

1. 加载、刷新和重开仅 inspect。启动短语用于确认意图，身份来自宿主。页面仅在确认启动后用 Web Crypto 生成临时 P-256 密钥对，私钥不可导出。启动签名绑定服务端根据目标、构建和所有者计算的上下文及公钥。缺少签名能力时停止，不能回退至传递密钥。
2. 自动写请求的 proof 只含原始公钥和签名的十六进制编码。双方对相同的 UTF-8 JSON 数组 `["r5", binding, operation, publicKey]` 使用 ECDSA 和 SHA-256。启动的 binding 为 startContext，后续为 runAlias。服务端按动作和标记重建 operation。scope 为命名空间摘要、点号及公钥摘要，共 129 个 ASCII 字符。报告排除公钥、签名和启动上下文。
3. 同一签名请求可能再次到达。唯一主键、条件更新、序号、到期和撤权限制重复写入。签名不能证明真实点击、RPC 日志保密或宿主可信。未使用过的有效请求仍可能在适用窗口内被递送。日志、追踪及持久缓存策略保持未知。
4. 隔离表 mp_r3_db_probe_test 仅使用 id、scope、seq、expires、revoked、closed_call、reason、attempts、body。重复启动、响应丢失和失败后只读复核。首错保留在页面，关页不会自动撤权。并发 A/B 需两次有效且不同的调用、一胜一零，另行核对持久胜方和 524288 字节虚构正文摘要。客户端并发不证明宿主执行重叠。
5. 正常完成需同一运行签名，按阶段到期后单行写入撤权时间、原因与关闭调用。拒绝 failed 自动关闭。手动关闭须单独确认且匹配观察到的运行，空表也会写永久关闭记录，本轮不授权。未到期撤权阻断与单纯到期分别取证。关闭回执和独立只读复核须匹配本次运行、关闭调用、撤权时间、原因、序号、正文长度和摘要。缺证据显示关闭未证实。
6. entryReady 保持 false，casVerified、approved、dispatchCount 保持 null。仅记录离线证据，不计入 B01–B16 或完整安装。
