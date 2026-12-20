# Soulheart Document Mode — 无需 DSH 的独立使用方式

Document Mode 是共享协议、JSON 数据与独立 CLI 的产品形态，不是只能阅读的 Markdown 或插件附属页面。它使用 `protocol/` 的共享 Schema 和 `src/host/state-file.js` 的 Node 标准库写入原语，**不连接 DSH、不需要安装插件**。

## 命令

```powershell
node scripts/document-mode.mjs status .\rhythm.json
node scripts/document-mode.mjs status .\rhythm.json --json
node scripts/document-mode.mjs read .\rhythm.json
node scripts/document-mode.mjs init .\new-state.json
node scripts/document-mode.mjs set .\rhythm.json mood "今天很好"
node scripts/document-mode.mjs set .\rhythm.json pending '["一件小事"]' --json-value
node scripts/document-mode.mjs import .\from-backup.json .\imported.json
node scripts/document-mode.mjs export .\rhythm.json .\exported.json
node scripts/document-mode.mjs backups .\rhythm.json
node scripts/document-mode.mjs restore .\rhythm.json .\rhythm.json.bak-...
node scripts/check-rhythm.mjs .\rhythm.json
node scripts/check-extension.mjs .\my-extension.json
```

- `status [file] [--json]`：只读就绪度检查，报告 Node/平台/DSH/数据状态、可用模式与下一步；不创建或修改文件。文件缺失时提示可用 `init` 预览后创建；`--json` 输出与 Plugin Mode 共享的 readiness 结构。
- `read`：校验并打印完整 JSON（含未知字段），不修改文件。
- `init`：目标不存在时创建最小模板（日期/作息为模板，不是真实用户陈述）；已存在则拒绝覆盖。
- `set <file> <field> <value>`：修改一个顶层字段；同名未知字段也会保留。默认把 value 当作字符串，`--json-value` 解析 JSON 值；`--dry-run` 只校验不写。
- `import`：先按共享 Schema 校验来源，再写入**不存在**的新目标；不覆盖。
- `export`：校验后原样导出；目标已存在时拒绝，只有显式 `--overwrite` 才能覆盖，覆盖前自动备份。
- `backups <file> [--json]`：列出该文件匹配的自动备份；不读取/修改无关文件。
- `restore <file> <backupName> [--dry-run]`：校验备份名（仅同目录的 `<file>.bak-…`）和备份内容，按当前文件 revision 做并发保护，再原子写回并回读验证。恢复前当前内容也会被备份；文件已被别的写入改动时拒绝覆盖。`--dry-run` 只显示 revision 关系。
- 状态写入使用与 Plugin Mode 相同的 canonical path / Windows 命名管道锁 / revision / 备份 / 原子替换 / 回读验证；保留 BOM 和未知字段。并发下旧 revision 会被拒绝，不静默覆盖。
- 用户规则仍放在独立扩展文件中：`check-extension.mjs` 可校验、打印模板或 `--init` 创建；插件不执行自定义模块，官方默认文件不被改写。

## 边界

- Document Mode 是 **JSON 文件 + CLI**，没有独立 GUI 编辑器。用户可以用任意文本编辑器修改 JSON，再用 `read`/`check-rhythm` 校验。
- 不修改 A–H 业务、不执行自定义模块、不接触 DSH 宿主任务或 Session/记忆。Phase 0 仍保持关闭。
- `set` 是显式的用户操作，不是自动心跳或 Agent 自行修改。`read` 输出含用户数据，请勿把私人文件贴进 Issue。
- 已知别名/外部编辑边界见 [并发安全边界](candidate-4.0-write-and-rpc-boundary.md) 与 [Release Readiness 报告](candidate-4.0.0-release-readiness.md)。
