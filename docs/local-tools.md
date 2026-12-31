# Soulheart 本地状态工具｜Local file tools

历史命令沿用 document-mode 名称，便于旧用户继续管理文件。配置 DSH 可使用可选的[文档版](document-mode.md)；插件版是核心维护路径，文档版不承诺永久维护。

`status` 与 `readiness.modes.document` 等兼容字段只表示这些本地文件工具可用，不代表 DSH 已配置文档版或文档版成熟；文档版的能力与验收见[双模式说明](dual-modes.md)。

## 图形界面（无需 DSH）

普通用户不需要敲终端命令或编辑 JSON。Windows 上直接双击仓库/包内的 **`Start-Document-Mode.cmd`**：它会在本机启动 Document Mode UI 并打开默认浏览器。默认数据文件是 `%USERPROFILE%\Documents\Soulheart\rhythm.json`；把已有 JSON 文件拖到 `.cmd` 上可在该文件上打开界面。也可以显式运行：

```powershell
npm run document:ui -- .\rhythm.json --open
```

界面只监听 `127.0.0.1`，每次启动生成随机访问地址；不要把地址发给别人，关闭运行窗口即停止服务。前端不依赖任何外部资源。

当前图形界面可做：

- 查看数据路径、文件状态、Node/平台就绪判断；
- 选择另一个数据文件路径（只切换查看对象，不写入）；
- 文件缺失时，先显示将写入的路径与安全默认字段，点击明确按钮后才创建；
- 修改常用字段（日期、作息、今日计划、待办、心情、梦、睡眠质量、下次想问的事），先 **预览改动**，再 **确认应用**；写后回读校验，旧内容自动备份；
- 列出自动备份并二次确认恢复；恢复前当前内容也会备份。invalid / unreadable 的现有文件不会被编辑或覆盖；
- 目标路径尚不存在时，从本机选择一个已有 Soulheart JSON 导入（按共享 schema 校验、1 MiB 限制、不覆盖已有文件）；
- 导出当前已验证 JSON（浏览器下载，只读）；
- 未知字段原样保留（界面不显示成可编辑字段）。

仍是 CLI 的能力：`status` 的完整 `--json` 输出、`check-rhythm` / extension 校验、`backups --json` / `restore --dry-run`，以及需要覆盖/复杂参数的导入导出。图形界面是入口，不取代 CLI。

### 4.3 系列：C 双主体心情页面

主页面新增 **“打开 C 心情页面（用户账本）”**。插件版与 Document Mode 使用同一个 `$DSH_HOME/soulheart/c-mood/<workspace-key>/` 数据根：用户自述账本 `c-user-mood.json` 仍按工作区共享；Agent 自身模拟状态账本自 4.20 起按鱼归属，由插件 C 面板按鱼管理。Document Mode 以 owner 模式运行 C 服务，**不读取、不写入旧的工作区级 `c-agent-state.json`**，Agent 心情路径返回 `owner-required` 并在页面隐藏 Agent 控件。旧 `rhythm.json.mood` 保持原样并标“主体未确认”，不迁移。用户账本仍可预览/确认新增、更正、撤销、软删除、独立确认的彻底删除与备份恢复；确认 token 只在预览之后的页面里使用；不可读或损坏的状态不会被覆盖。

工作区默认取当前数据文件所在目录（切换数据文件即切换工作区），也可在启动时显式指定：

```powershell
node scripts/document-mode-ui.mjs .\rhythm.json --workspace-root .\my-workspace
node scripts/document-mode.mjs mood .\rhythm.json --json
node scripts/document-mode.mjs mood-action .\rhythm.json user-add '{"occurred_date":"2026-12-24","occurred_time":null,"time_zone":"Asia/Shanghai","text":"有点紧张"}'
node scripts/document-mode.mjs mood-action .\rhythm.json user-add '{"occurred_date":"2026-12-24","occurred_time":null,"time_zone":"Asia/Shanghai","text":"有点紧张"}' --confirm
```

`mood` 只读查看；`mood-action` 不加确认只预览，加 `--confirm` 才应用；`user-purge` 必须另外使用 `--confirm-permanent-delete`（不能用 `--confirm`）。彻底删除只从权威账本移除记录与修订，既有备份/导出副本仍可能保留旧值，详见 [4.4.1 用户指南](4.4/4.4.1-user-guide.md)。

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

- 本地工具提供 **JSON 文件 + CLI + 本地 Web 图形入口**。图形入口覆盖初始化、常用字段编辑与备份恢复；`import / export` 等仍用 CLI。不要公开本机 `rhythm.json` 或带随机访问地址的 UI 链接。
- 不修改 A–J 模块业务、不执行自定义模块、不接触 DSH 宿主任务或 Session/记忆。
- `set` 是显式的用户操作，不是自动心跳或 Agent 自行修改。`read` 输出含用户数据，请勿把私人文件贴进 Issue。
- 已知别名/外部编辑边界见[并发安全边界（仓库历史）](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/docs/candidate-4.0-write-and-rpc-boundary.md)与[Release Readiness 报告（仓库历史）](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/docs/candidate-4.0.0-release-readiness.md)，需联网。
