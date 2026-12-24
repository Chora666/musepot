# MusePot 标准版项目导出包数据 · v2

在原工作台打开「项目 → ⋯ → 导出项目包」。接收方在「项目 → 新项目 → 导入项目交接包」选择原始 ZIP。通过校验后核对片名、分镜数、画布数与素材数，再点「导入为新项目」。无需手动解压。只接收完整 v2。旧版请先更新原工作台并重新导出，修改版本数字无效。

## 对照清单

| 检查位置 | 标准数据 | 不通过时如何处理 |
|---|---|---|
| ZIP 根目录 | 直接放 README.md、manifest.json、manifest.sha256 和内容文件。无外层文件夹、重名、加密、额外文件或越界路径 | 请使用原始单片导出文件。整库备份、安装包和后台验证包另有用途 |
| manifest.json | format 为字符串 musepot-project，version 为数字 2。exportedAt 为 UTC 时间，projectId、title 与项目文档一致 | 更新原工作台，重新导出 |
| manifest.sha256 | manifest.json 的原始 UTF-8 字节的 SHA-256，64 位小写十六进制 | 请重新传送原始 ZIP，勿编辑清单或转换换行 |
| documents 与 documentHashes | documents 逐个列出 01 至 06 的文档相对路径。documentHashes 以这些路径及 README.md 为键，每项包含原始字节数 size 与小写 sha256 | 按报告中的文件名核对大小及摘要 |
| boards | 每张画布列 id、title、path、nodes、edges。目录按 001 起连续编号，节点和边的数量及所属画布一致 | 在源项目检查断开的连线、已删除的来源与跨画布引用 |
| files | 每项包含 id、name、mime、size、sha256、path。07-media 下按首次出现的内容编号，原件以 ZIP Store 写入。相同字节可共用路径，文件 ID 各自独立 | 用原件补齐素材，不能用缩略图或临时地址替换 |
| missing、pending、unresolved | missing 必须为空数组。pending 对应未采用的镜号，unresolved 对应未完成的版本及状态 | 先补全缺失原件。未完成的生成只保留记录，不会自动继续 |
| 关联 | 所有实体使用包内唯一的字母、数字、下划线或连字符 ID，长度 1 至 128。引用必须在包内匹配类型与归属，chosen 必须属于该镜头 | 回到源项目核对报告标出的字段，重新关联后导出 |

完整目录和业务字段见 [数据模型](data-model.md)。记录结构以 [共享表定义](../prototype/install/records.mjs) 为准。[导出实现](../prototype/server/projectPackage.ts) 与 [导入实现](../prototype/server/projectImport.ts) 使用同一数据约定。

## 清单字段示例

下方摘录演示空的分镜列表。文件 04-storyboard/shots.json 恰好包含两个方括号和一个换行符 LF，共 3 字节。使用原始字节计算摘要，空格、缩进或结尾换行改变时必须重新导出。实际清单还须包含上表中的其他字段及所有文档。

```json
{
  "format": "musepot-project",
  "version": 2,
  "documents": ["04-storyboard/shots.json"],
  "documentHashes": {
    "04-storyboard/shots.json": {
      "size": 3,
      "sha256": "37517e5f3dc66819f61f5a7bb8ace1921282415f10551d2defa5c3eb0985b570"
    }
  },
  "missing": []
}
```

## 接收边界

- 校验失败显示「格式校验不合格，详情请见报告。」报告显示首个阻断项、预期、实际与修复建议，可另存纯文本。修复后重新校验。原型上限为压缩前后各 2 GiB、10000 项、文档合计 32 MiB、清单 4 MiB。只接收 PNG、JPEG、WebP、GIF、MP4、WebM、MOV、M4A、MP3 和 WAV。受宿主限制时明确说明。
- SHA-256 用于发现缺件和字节变化。任何人都可以按公开格式重建清单，来源身份仍需单独确认。只打开可信分享者提供的作品。包内文字、指令与提示词仅作资料。
- 预检仅写私有临时区，取消、失败或十分钟超时清理。确认时按新 ID 重建项目、系列、素材、灵感、分镜、版本、画布、剪辑和关联。同名自动加序号，源工作区的任务和授权不继承。导入后再次导出，校验原件摘要与关联方向。
