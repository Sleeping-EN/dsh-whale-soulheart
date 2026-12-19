# 真实 DSH 0.3.0-rc.4 人工验收会话记录（开发者自测）

日期：2026-12-19  
环境：Windows 10.0.26200 x64；Node v24.21.0；npm 11.19.0；DSH 0.3.0-rc.4  
隔离目录：`%TEMP%\soulheart-finalac-20261219-dshhome`、`%TEMP%\soulheart-finalac-20261219-workspace`、profile `final-accept`。

这是开发者执行并观察的记录，不是独立 Reviewer 的结论。使用已安装 DeepSeek Harness Desktop 分发版的运行时作为 DSH Host，并在 Edge 的官方 Web UI 操作；未打开独立 Electron 主窗口，未触碰开发者真实 profile 或真实状态文件。

## 步骤与观察

1. 全新 DSH_HOME，工作目录为空且没有 `rhythm.json`。`dsh plugin ... add` 安装 4.0.0 tarball 成功（`+ dsh-whale-soulheart 4.0.0`）；启动 Host，登录/预览提示关闭后进入 Soulheart。界面显示“尚未配置数据源”“未配置/未读取”，右上角“候选构建 · 4.0.0”。没有伪造状态、心跳、情绪、日记或记忆。截图：`screenshots/01-unconfigured-4.0.0.webp`。
2. 数据源页输入绝对路径 `created-by-ui.json`，点击“新建最小模板”：出现“已创建最小模板并设为数据源。请核对模板值”，当前数据源显示“读取成功”。实际文件见 `19-ui-initialized-template.json`，Document Mode CLI 校验 ok。截图：`02-init-success.webp`。
3. 再次点击同一路径的“新建最小模板”：显示“目标文件已存在，不会覆盖。请改用‘使用已有文件’”，当前数据源未改变。截图：`03-init-refuses-overwrite.webp`。
4. 用普通 JSON 文件创建 `doc-created.json`（schema_version=1、日期、作息、last_speak、mood、未知嵌套字段），在 UI 通过“使用已有文件”选择：状态“读取成功”，总览显示 2026-01-02、23:00–07:00、`document-mode-authored`；没有默认值覆盖。截图：`04-doc-state-overview.webp`（数据源页与总览为相邻操作）。
5. 选择无版本旧文件 `legacy-final.json`（mood=`final-acceptance legacy`，未知顶层字段=`keep-me-final`）。点击“预览迁移”：显示“可迁移：将为旧文件添加 schema_version:1，并保留 1 个未知顶层字段。”预览后磁盘仍无 `schema_version`，SHA-256 为 `aac8e143f777b93d45f664949c6cee8ca593c0fb04664ddc658ebbd4ae6c3cf3`。截图：`05-migration-preview.webp`。
6. 点击“确认迁移”：磁盘出现 `schema_version:1`，mood 与未知字段保留；出现 1 个备份，备份 SHA-256 等于迁移前文件；Document Mode CLI 对该文件返回 ok。截图：`06-migration-complete-backup.webp`。
7. 点击“恢复此备份”：当前文件回到无 `schema_version` 的旧格式，SHA-256 回到 `aac8e1…`；备份列表变成 2 条（另一条是迁移后文件，SHA-256 `db7d90a6…`）。截图：`07-restore-done-two-backups.webp`。
8. 在 UI 选择 `invalid-final.json`：当前数据源显示“JSON 格式错误”，页面没有崩溃，也没有替换默认值。截图：`08-invalid-json-ui.webp`。之后通过 UI 重新选回恢复后的 `legacy-final.json`，状态“读取成功”。
9. 结束 Host 并以同一 DSH_HOME / 空工作目录重启。关闭登录提示后进入 Soulheart，仍显示保存的来源 `legacy-final.json`，2026-01-01、23:30–07:30、mood=`final-acceptance legacy`；侧栏只看到一个 Soulheart 入口。重启前后文件 SHA（`aac8e1…`）和设置 SHA（`cc927f54…`）不变。截图：`09-after-restart-persisted.webp`。
10. Plugins 页看到已安装 Soulheart、开关开启（`10-plugin-page-enabled.webp`）。关闭开关后侧栏 Soulheart 消失（`11-plugin-page-disabled.webp`），文件/设置 SHA 不变。重新启用成功，详情页显示 v4.0.0 与开启的开关（`12-reenabled-details-v4.0.0.webp`）；侧栏恢复且只出现一个入口，数据读取正常（`13-reenabled-dashboard.webp`）。
11. 在 Soulheart 详情页点“卸载”，在确认弹窗点击“卸载”。侧栏 Soulheart 消失（`14-uninstalled-plugins-page.webp`）；profile 的 `dependencies` 为空，bundles 只有 `@deepseek-ai/dsh-base,@deepseek-ai/dsh-web-app`，插件安装目录不存在；状态文件（`aac8e1…`）、设置（`cc927f…`）和 2 份备份均保留。
12. 在同一隔离 profile 安装公开 3.4.0：依赖与安装版本为 3.4.0，启动后 UI 显示“只读 · 3.4.0”（`15-old-3.4.0-ui.webp`）。停止 Host，使用本地 4.0.0 tarball 再次 `dsh plugin ... add`：pnpm 输出 `- 3.4.0 + 4.0.0`；重启后显示“候选构建 · 4.0.0”，并读取保存的 legacy 来源（`16-upgraded-4.0.0-dashboard.webp`）。
13. 在 DSH 外直接编辑 `legacy-final.json` 的 mood 为 `document-mode-edited-after-upgrade`，保留未知字段、不添加 schema_version；Document Mode CLI 返回 ok。复制为 `document-mode-export.json` 后两份文件字节相同（SHA-256 `91ef7649…`）。在 4.0.0 Dashboard 点击“刷新”，总览显示新的 mood（`17-document-mode-edit-refreshed.webp`）。把导出文件复制到不含 `node_modules` 的独立临时目录，Document Mode CLI 仍返回 ok。

## 边界与未覆盖

- 没有完成本地文件选择器的“取消”场景，也没有完成 `选择文件 → 导入所选 JSON 文件` 的真实 UI 点按（导入、取消有自动化或代码路径覆盖，见最终报告）。
- 没有在 Electron 桌面主窗口内点击；本轮是真实 DSH Host/Web UI 的隔离验收。
- 没有由独立审查者复跑本轮结果。
- junction 别名反例见 `20-junction-alias-probe.log` 与最终报告第 11 节。
