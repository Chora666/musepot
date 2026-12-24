# MP-093 分镜手动交接专项

仅供新建且已获授权的隔离测试使用。此处复用产品的 ManualTake、文件传输、可移植业务及适配器。测试入口以固定画面和两个色块替代完整工作台导航。两端均新建 mp_installation 和 mp_transfer_parts。测试包只对当前分片组的 active 预览启用分片存储，绝不写交付状态。所有者主动开始后 45 分钟到期，封存不可重置。两组均不注册生产入口、生成器或外发任务。

从仓库根执行，WORK 指向仓库外新建私有目录。浏览器测试要求已安装的 Chrome 和 FFmpeg。不要用真实作品。

```sh
H=verification/portability/installation/manual
ffmpeg -v error -f lavfi -i testsrc2=s=640x360:r=24:d=6 -c:v libx264 -pix_fmt yuv420p -crf 16 -movflags faststart "$WORK/fixture.mp4"
ffmpeg -v error -f lavfi -i testsrc2=s=640x360:r=24:d=30 -c:v libx264 -pix_fmt yuv420p -crf 16 -movflags faststart "$WORK/long.mp4"
shasum -a 256 "$WORK/fixture.mp4"
ffmpeg -v error -f lavfi -i testsrc2=s=320x180:r=15:d=4 -c:v libx264 -pix_fmt yuv420p -crf 28 -movflags faststart "$WORK/next.mp4"
ffmpeg -v error -f lavfi -i smptebars=s=320x180 -frames:v 1 "$WORK/fixture.jpg"
node "$H/build.mjs" "$WORK/kit"
node "$WORK/kit/capture.mjs" "$WORK/kit/host"
node --experimental-sqlite "$WORK/kit/check.mjs" "$WORK/kit"
node --experimental-sqlite "$H/browser.mjs" "$WORK/kit"
python3 "$H/pack.py" "$WORK/kit" "$WORK/lab.zip"
```

构建前后分别在解压目录用 node capture.mjs 实际工程根 实际slug 核对接线，两个 SQL 均保留作为原件。仅创建所需空表。复测包使用 musepot-chunks23-source 和 musepot-chunks23-target。fixture.mp4 的 SHA-256 必须匹配 actions.ts 的虚构样本约束。不同 FFmpeg 构建可能产生不同字节，须在打包前用本机虚构原件核对并同步测试摘要，重新跑完离线流程。

1. 双端均须 empty 和业务 403。源端启动，导回 fixture.jpg、fixture.mp4、基于前片的 next.mp4 和 long.mp4。大视频首片确认后各中断一次，再次保存只补缺片。重开计算摘要并检查打包，下载隔离包，单独记录清单摘要。
2. 目标端选择该包并填入源端清单摘要，恢复到空库。若传输中断，先只读复核，仍为 locked 且 seq=0 时可重选原包补片。seq=1 后刷新，再选同一文件、填入同一摘要，独立复核并启动预览。
3. 重开后逐文件比对四份候选的摘要、归属、前片关系和未自动采用。两端封存并复读 403。专项面板限制清单 30 万字符、文件包 64 MiB。平台实测只按实际文件大小记录。

隔离包只用在本轮合成镜头。源端使用 packWorkspace 处理实际读出的快照，目标端按本实验的账号、目标、版本、样本及用户核对的摘要调用 restoreWorkspace 和 verifyWorkspace。实验权限在测试代码中提供，不验证正式交付、生产 exportWorkspace 或平台授权。禁止把本实验动作注册到正式工作台。

专项面板与正式空间同时引入 space/space.css。复测时在 1280×600 与 390×600 下直接点击前片下载，核对按钮上下边缘可点、下载文件逐字节一致。区分客户端 32 MiB 限制和服务端 192 KiB 超限提示。

保留所有首错。本地模拟、网页实验与正式安装证据分存。应用测试不证明宿主平台计量、32 MiB 上限或跨空间大文件迁移。
