# Electron 桌面主窗口人工验收记录

日期：2026-12-19（Asia/Shanghai）  
环境：Windows 10.0.26200 x64；DSH 0.3.0-rc.4；Electron 主窗口；隔离 `DSH_HOME` / userData。  
性质：**开发者自测**，不是独立审查。

## 隔离和启动

- 用 `dsh plugin --profile desktop add <candidate.tgz>` 在全新 `%TEMP%\soulheart-desktop-final\dshhome` 创建 desktop profile；bundles 设为 base、web-app、desktop-host、dsh-whale-soulheart。没有复制真实 desktop profile、插件设置或凭据。
- 用临时本地 launcher 设置 `DSH_HOME`、临时 `APPDATA`/`LOCALAPPDATA` 并传 `--user-data-dir=%TEMP%\soulheart-desktop-final\userdata` 启动 DeepSeek Harness.exe；进程命令行已核对（`desktop-runtime.txt`）。启动新实例，用户正在使用的原实例 window id `788856` 全程未操作。
- CUA 对 launcher.exe 请求授权超时（APP_ACCESS_TIMED_OUT），因此 launcher 用 shell 启动；之后的窗口操作全部通过已授权 DSH 应用的 CUA 进行。新窗口宽度 1624×1042，真实 Electron 主窗口而非 Web Host/Edge。

## 操作与观察

1. 全新 userData 启动显示欢迎页“登录 / 添加 API Key”（`screenshots/01-electron-welcome.png`）。点击“添加 API Key”，再点“稍后配置”，**没有输入任何凭据**；欢迎窗口关闭，出现真实主工作区，侧栏有 Soulheart。主窗口截图：`02-electron-main-unconfigured.webp`。
2. 点击 Soulheart 显示“候选构建 · 4.0.0”，未配置数据源/未配置/未读取；没有伪造心跳、情绪、日记、记忆。截图：`03-electron-soulheart-unconfigured.webp`。
3. 数据源页显示“未配置 / 未选择任何文件”。截图：`04-electron-data-source.webp`。
4. 点击“选择文件”：出现实际原生“打开”对话框（DSH 窗口 title=打开，窗口 id 72485168 / 后续 4328272 等），可读到文件名 Edit、打开(O)、取消等控件；截图：`05-electron-native-open-dialog.png`。点“取消”后对话框消失，主窗口回到与取消前相同的未配置/未选择状态（截图与 04 同 hash），没有产生设置/数据。
5. 在 UI 填入目标 `work\imported-valid.json`，再次打开原生选择器并选 `work\import-valid.json`（179 字节）。主窗口显示文件名/字节数；点击“导入所选 JSON 文件”显示“已导入并设为数据源 / 读取成功”。`imported-valid.json` 实际含 unknown `desktop_custom` 与 mood，未丢字段。截图：`06-electron-import-selected-valid.webp`、`07-electron-import-success.webp`。
6. 选坏 JSON `import-bad-json.json`（32 字节）并点导入：顶部明确显示“这不是合法 JSON。”，原有效来源未变，`imported-bad.json` 未创建。截图：`08-electron-bad-json-selected.webp`、`09-electron-bad-json-error.webp`。
7. 路径输入不存在的 `does-not-exist.json` 并点“使用已有文件”：显示“找不到这个文件。”，原有效来源未变。`10-electron-file-not-found.webp`。
8. 选择 `import-bad-version.json`（`schema_version:99`）：当前数据源显示“版本不兼容”。`11-electron-incompatible-version.webp`。
9. 选择 `import-unreadable.json`（用 icacls 给当前用户 DENY R；Get-Content 实测 UnauthorizedAccessException）：UI 显示“当前数据源 读取失败”，未回退默认值。`12-electron-unreadable-permission.webp`。
10. 选择缺必需字段 `import-missing-required.json`：UI 显示“当前数据源 字段校验失败”；切总览显示问题字段 `wake_at, last_speak`，所有状态卡片“未读取”。`13-electron-missing-required.webp`、`14-electron-overview-field-error.webp`。
11. 把目标改为 `C:\Windows\System32\soulheart-desktop-import-denied.json`（该路径不存在，本用户写会 Access Denied），原生选择 `import-valid.json`，点导入：顶部显示“无法写入临时文件。”；目标没有创建，原来源仍为字段校验失败的旧来源。`15-electron-write-permission-error.webp`。
12. 将来源改回 `work\imported-valid.json` 并点“使用已有文件”：显示“已保存此数据源 / 读取成功”。`16-electron-restored-valid.webp`。
13. 通过窗口关闭按钮，DSH 显示“正在运行的任务不会中断，可在系统托盘中重新打开窗口”（`18-electron-tray-close-confirmation.webp`）；Escape 关闭该确认后，使用应用菜单“应用 → 退出”正常退出隔离 Electron（窗口消失，隔离进程清理后归零，用户窗口仍在）。
14. 通过同一 launcher 重新启动同一 `DSH_HOME`/userData：欢迎页再次出现（该隔离 userData 没保存 API Key，DSH 自身要求再次“稍后配置”）。走“添加 API Key → 稍后配置”后进入主工作区；点 Soulheart 显示 2026-01-03、22:30–06:45、mood `desktop-import-valid`，数据源 `imported-valid.json`，恢复成功。`17-electron-restart-recovered.webp`。
15. 最终代码/tarball 重新更新：正常退出隔离 Electron；用最终 tarball `dsh-whale-soulheart-4.0.0.tgz`（最终 SHA-256 见交付回执）再次安装进同一隔离 desktop profile，确认 installed version 4.0.0 且 `src/host/state-lock.js` 哈希与最终源码一致；重启后经“稍后配置”再次进入，Soulheart 仍显示 `imported-valid.json`、2026-01-03、22:30–06:45、mood `desktop-import-valid`。`19-electron-final-tarball-recovery.webp`。这确认最终 tarball 的真实 Electron 冒烟恢复；之前 18 张是同一 profile 的上一轮构建验收。

## 结论及边界

- 原生文件选择器取消：PASS（真实 Electron 对话框）；有效导入：PASS；坏 JSON、缺字段、不兼容、无读权限、目标无写权限：均为明确错误且不覆盖/不伪造状态。
- Electron 桌面主窗口：PASS（实际运行、Dashboard、原生对话框、退出/重启恢复）。
- 选过但未执行或未验证：没有测试未授权登录/浏览器登录由用户完成；没有把真实凭据输入隔离环境。DSH 欢迎页本身不是 Soulheart 行为。
- 此会话是开发者自测，独立审查未重跑。
