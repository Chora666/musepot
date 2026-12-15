# 迁移说明：把现有灵感 / 项目导进来

## 本机备份与恢复

工作台升级遵循 [升级与维护](../UPGRADE.md)。新包对附件做 SHA-256 校验；同 ID 内容不符时停止合并，保留原库。旧版无摘要时保留兼容读取，不能把缺失的旧摘要当作已核实。升级不靠导入手段清空或覆盖原库。

在「工作台 → 数据」选择 ZIP 备份或含附件 JSON。JSON 请求上限为 200 MiB，Base64 编码会增加体积，附件较多时建议用 ZIP。ZIP 保留 `musepot.json` 和按序号存放的原始附件。早期版本导出的 `onset.json` 备份和 `"format": "onset"` 的 JSON 仍可导入。请直接导入原包，避免重新压缩。

在另一空库选择「导入 JSON / ZIP」，核对最后一段正文、项目和附件。恢复 ZIP 需要临时存放压缩包和解出的文件。两种格式均按 ID 合并，已存在或已软删除的 ID 会跳过。原库误删请先用回收站。应用内备份包含已保存的业务记录、故事历史和文件库中的附件，不包含浏览器草稿或回收站记录。如需连同回收站完整迁移，停服后复制整个 `data/`。

Muse 空间的源码包和数据库无法直接导出，所以迁移要靠你从 Muse 拿到的**导出文本**。支持两种格式：

## 1. Markdown（最省事，适合灵感）

在 Muse 里让它「把我的灵感按类型导出成 Markdown 列表」，然后在本应用的 **工作台 → 数据 → 从 Markdown 导入灵感** 中选择文件。规则如下：

```markdown
## 声音
- 雨落在铁皮屋顶上，像有人在数钱 #雨 #夜
- 老式电梯到站的叮声，延迟了半秒

## 角色
- 阿杰：总在别人说完话后才笑

没有放在列表里的段落也算一条灵感（用空行分隔）。
```

- `## 标题` 如果是内置 16 类或已建的自定义类型之一，就作为后面灵感的类型；否则作为这些灵感的标签。（想让它成为类型，先在「管理类型」里新建同名类型再导入。）
- 每个列表项（`-`、`*`、`1.`、`- [ ]`）或每个段落算一条灵感。
- 行内的 `#标签` 会被提取为标签，并从正文里去掉。

也可以用命令导入：`curl -X POST --data-binary @ideas.md -H 'content-type: text/markdown' http://localhost:5196/api/import/markdown`

## 2. JSON（完整：项目、大纲、分镜、画布）

格式与 `GET /api/export.json` 的输出一致。可以让 Muse 按下面的结构生成，再在 **工作台 → 数据 → 导入 JSON / ZIP** 中导入。

```json
{
  "format": "musepot",
  "version": 1,
  "tables": {
    "ideas":    [{ "id": "muse-idea-1", "text": "…", "category": "画面", "status": "待发展", "tags": ["夜"], "images": [], "pinned": false }],
    "series":   [{ "id": "muse-series-1", "title": "…" }],
    "projects": [{ "id": "muse-proj-1", "series_id": "muse-series-1", "title": "…", "type": "AI短剧", "stage": "大纲", "overview": { "logline": "…" }, "story": "…" }],
    "project_ideas": [{ "id": "pi-1", "project_id": "muse-proj-1", "idea_id": "muse-idea-1" }],
    "outline_nodes": [{ "id": "o-1", "project_id": "muse-proj-1", "sort": 1, "title": "…", "event": "…", "duration": 8 }],
    "shots":    [{ "id": "s-1", "project_id": "muse-proj-1", "sort": 1, "duration": 3, "visual": "…", "dialogue": "…", "sound": "…", "ai_prompt": "…" }],
    "script_elements": [{ "id": "e-1", "project_id": "muse-proj-1", "sort": 1, "kind": "scene", "text": "内景 …" }],
    "bible_entries": [{ "id": "b-1", "owner_type": "series", "owner_id": "muse-series-1", "section": "character", "title": "阿杰", "body": "…" }]
  },
  "files": [{ "id": "f-1", "name": "ref.png", "mime": "image/png", "base64": "…" }]
}
```

- 字段完整列表见 `docs/data-model.md`；没写的字段取默认值。
- **id 自定**（建议加 `muse-` 前缀）。导入时，已经存在的 id 会跳过，所以重复导入是安全的，可以分批导入。
- `created_at` / `updated_at` 可以填原始时间戳（毫秒），用来保留原来的排序。
- 图片要么放进 `files[]`（base64），再在 `ideas.images` 或 `projects.cover` 里引用它的 id；要么先不迁图片。

## 反向：从本地版回到 Muse（A 方式）

新建空间请从 [MUSE.md](../MUSE.md) 开始，无需交付个人数据。迁移已有作品是单独操作，先确认目标空间支持相应格式及备份恢复，再由用户决定导入范围。此处的本地数据模型与生成接口仅供参考。
