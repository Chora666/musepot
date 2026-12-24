# v1.0.23 媒体和平台只读专项

维护端从仓库根执行以下命令，使用空的临时目录。安装包不携带实测回执。

```sh
node verification/portability/installation/preflight/prepare.mjs DIR
node --experimental-sqlite DIR/check.mjs DIR
```

仅在授权的新私有空间部署 DIR/host。保留宿主框架与生成 API，只替换该目录中的同名文件，用 schema.sql 建一张空表，target.ts 只填当前 slug 与 binding.json 的同源产品标签。该标签不覆盖专项页面，请另存实际源码清单。严格核型后仅构建一次，保留管理动作 schema、部署前后清单、空表、分享和可见性证据。保留 musepot 与 inspect，另注册 begin、putChunk、commit、read、export、audit 六个只读核对动作。只接收 probeChallenge，不接受样本或授权。禁止改旧空间、外调、密钥、委托、录音、生成、分享或交付。

同账号所有者点击只读预检，重开独立复读。虚构媒体请求核验成功时，记录摘要和三类拒绝，分别为无授权 403、错项目 403、旧修订或乱序 409。宿主仅检查接口存在性，不调用。缺执行器不算到达调用边界。两次调用摘要应不同，媒体记录应相同，表须为空。应用没有平台权限证明，不签发正式 guard。按 verification/reports/README.md 复核正式权限与平台字段，缺证不开放正式写测。

维护端保存 check.mjs 的标准输出以及两次网页 JSON 原文，运行 `node verification/portability/installation/preflight/compare.mjs offline.json first.json reopen.json`。核对标签、空表、不同调用与分支摘要。不要从离线结果填写实测字段。每轮前后各一次 inspect，中间六次独立拒绝，应有 16 个不同的调用摘要和 12 条绑定各自请求的 412。应用摘要只供一致性比对，不能充当平台日志、提供方、额度或生产调用证据。

本机另运行 `node --experimental-sqlite verification/portability/installation/preflight/browser.mjs DIR OUT`，OUT 为新目录。用 `node verification/portability/installation/preflight/compare.test.mjs offline.json OUT/chromium-first.json OUT/chromium-reopen.json` 复核，换成 webkit 再做一次。该测试只在本地加载实际页面和处理函数，模拟 SDK、身份与存储。核对无身份不查库、两轮拒绝记录、分片请求中断后不继续、零外发和零数据行，不能替代真实网页证据。
