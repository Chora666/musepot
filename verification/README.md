# Muse 后台验证套件

**只收到验证包时先离线自检。** 解压后从有 version.json 的目录运行 `python3 verification/scripts/sidechat.py selftest`。输出应为 sample-only，6 镜、17 秒、已采用 1–3、6 个原件。此时没有操作空间。未获建副本及写测授权就停在这里，回报自检、缺失动作和所需权限。轻量包只含旁聊脚本、样本和规范，参考实现、本地测试、维护者命令与完整交付需同版完整仓库。

供没有历史对话的 Muse 使用。先读 [功能表](../docs/feature-map.md) 与 [交付自检](../ACCEPTANCE.md)。11 个场景验证固定输入的后台行为，不能代替 186 项交付检查。MP 编号标识功能，B 编号标识后台场景。按 scenarios/cases.json 读取操作，按 reports/README.md 回传数据。

## 执行位置

1. **旁聊电脑**运行 Node.js 22.5+ 与 Python 3.10+ 标准库脚本，无需 npm 安装。先确认这台电脑能读写本轮私有文件。脚本只读写文件，不联网、不创建空间、不授权消费。
2. **构建器**仅在另获授权的独立验收副本预先声明所需动作。当前宿主能否实现须实测。独立副本、临时入口、删除副本分别按用户授权处理。正式空间不得加入样本、故障注入、直读数据库或任意脚本执行入口。
3. **验收副本**只通过已声明动作操作记录。关闭再打开后用独立动作复读。动作必须复用被测版本的产品逻辑。不能用专写的返回预期值的接口、旁聊脚本代算产品结果、预览截图或原型结果来证明宿主通过。打不开私有副本、无法确认隔离或无法禁用外部动作就停止写入，填写 backend.blocked。
4. 新环境可先转发 host-adapter/ASK-MUSE.md，只核对能力。已确认能力无需重复调查。仅有单文件稿时按标题还原脚本、规则、版本与清单到原路径，另取同版 docs/reference-data.json。缺样本不补造。

## 给构建器的动作要求

下列名称仅描述职责。由 Muse 用当前空间可用机制实现，并回传实际动作名和同源依据。禁止假定固定接口或访问 app.db。先审查动作清单，副本不得连外部生成、上传、计费或消息发送服务。

| 职责 | 必需行为 |
|---|---|
| 预检 | 只读核对隔离目标、实际构建、独立存储、私有性、空库与派发禁用。回传 guard.json。只读预检和审计元数据不计入业务空库 |
| 导入 | 仅在获准副本按本轮编号接收 tables.json 和图片分片。按文件 ID 和 index 去重拼合 Base64，核齐 total，解码后核对表内大小和 SHA-256。还原备份格式后经同一导入动作导入两次。宿主生成新 ID 时保存完整对应表并转换所有引用 |
| 执行和复读 | 逐项调用与 UI 相同的业务动作，独立读取已保存的状态。B08、B09 仅能对本地预置任务注入固定回执。不能安全注入就标受限。业务结果必须来自被测空间，不能在旁聊用参考算法替答 |
| 导出 | 返回脱敏的 B01.json 至 B11.json、原始单片 project.zip 与 audit.json。文件过大可分片传回，校验后拼合。无法导出原 ZIP 时 B07 受限，旁聊重打包不算产品导出 |
| 审计 | 在向外委托的应用边界、每次真正派发之前独立留计数。查询、注入测试记录与派发分开。不能统计时填 null 并解释，禁止把没有任务记录写成零。确认副本的测试入口没有进入正式版 |

## 旁聊执行顺序

在仓库根目录执行。以下为同一轮示例，替换副本代号和构建号。run 目录仅用于演示路径，请在仓库外新建私有目录，每轮独立保留。计划生成一次即可。

```sh
mkdir ../run
node verification/scripts/verify.mjs --plan copy-alias build-id > ../run/plan.json
python3 verification/scripts/sidechat.py prepare ../run/plan.json ../run/input
mkdir ../run/receipts
```

prepare 只在本机生成输入文件，operations.json 含本轮标识和操作。只把元信息交给只读预检动作，取得 receipts/guard.json。此刻仍未导入样本。先看存储隔离和动作清单证据，核对用户授权，再运行下列命令。任何报错立即停止，不能手填布尔值让预检通过。

```sh
node verification/scripts/verify.mjs --preflight ../run/plan.json ../run/receipts/guard.json
```

获准且预检一致后才提交 input 下的样本，按 B01–B11 依次执行。每次动作核对目标、构建、运行编号和禁用派发状态。若出现串库、数据损坏、授权变化或非预期派发，立即停止后续动作并保护现场。逐项保存回执，不上传标准答案。回执格式见 reports/README.md。以下操作只比较本轮附件。

```sh
python3 verification/scripts/sidechat.py collect ../run/plan.json ../run/receipts > ../run/observed.json
node verification/scripts/verify.mjs --check ../run/plan.json ../run/observed.json > ../run/result.json
```

退出码 0 表示 11 项结果一致且应用级派发记录为零。1 表示证据错误、实测不符或违规派发。2 表示受限或应用级派发次数未知。平台级派发次数始终另列未知，不用它证明收费或真实模型调用。核对 result.json 的 differences，按 MP 编号修复。把 plan.json、observed.json 的完整 JSON 对象分别填入工作副本 MUSE-REPORT.json 的 backend.plan 和 backend.report，保留附件供复查。完全无法安全测时两个值保持 null，backend.blocked 写明证据、影响和下一步，整体验收至多部分验证。

同轮中断先查最后回执与实际持久化状态。若目标、构建、输入摘要、运行号相同且副作用已发生，只复读，不重复写入。任一变化、状态未知或前置数据已被后续步骤改变，不能拼接旧结果，改在新获准的空副本重测。原始记录仅存私有位置。结束后复查正式版动作清单，禁止擅自删除空间。

## 本地维护者

仓库根目录 npm ci 后执行 `npm run verify:reference`。此命令在本机临时 SQLite 库运行参考实现，使用已有剧照和 FFmpeg 解码，退出清理临时库。输出 environment 为 reference，宿主检查器拒收。本地还可运行 `node --test tests/backend.test.mjs` 验证错误分支和文件传输。旁聊只做比对时无需运行原型。
