# Electron 主窗口 round-6 复验记录（开发者自测）

日期：2026-12-19。DSH 0.3.0-rc.4；Electron 主窗口；隔离 DSH_HOME/userData。不是独立审查。

## 启动

- 用 round-6 当前打包的 tarball 更新隔离 `desktop` profile；`dsh plugin --profile desktop add` exit 0；安装的 `author` 为统一三方署名，version 4.0.0。
- 用上轮同一隔离 launcher 启动 Electron（原用户窗口 window id `788856` 未被操作）。欢迎页通过“添加 API Key → 稍后配置”进入（不输入凭据）。

## 步骤

1. 打开 Soulheart → 保存来源先显示先前 `imported-valid.json`。进入数据源页，把绝对路径改为临时 `work\rhythm.json`（先前创建的有效数据副本），点击“使用已有文件”：显示“已保存此数据源 / 当前数据源 读取成功”，路径为 `…\work\rhythm.json`。截图：`electron/01-rhythm-source-configured.webp`。
2. 下滚到“选择文件”，点击后出现真实 Electron 原生 `打开` 对话框（新 window id `36965026`，可见“文件名(N)”Edit、“取消”Button）。用 UIA Invoke “取消”。对话框消失；主窗口仍显示 `rhythm.json` 数据源，无选择/状态变化。截图：`electron/02-after-native-picker-cancel.webp`。
3. 通过 UIA `Button "插件"` 进入插件页，找到已安装 Soulheart 的 Toggle `启用 Soulheart` 并 Toggle.Toggle。侧栏 Soulheart Button 数从 1 变 0；无报错。截图：`electron/03-disabled-sidebar-gone.webp`。
4. 同一 Toggle 再 Toggle：侧栏 Soulheart Button 数从 0 变 1；进入 Soulheart，总览仍显示 `rhythm.json · 已保存的数据源`、读取成功、2026-01-03、22:30–06:45、mood `desktop-import-valid`。截图：`electron/04-reenabled-one-sidebar-entry.webp`、`05-after-reenable-rhythm-overview.webp`。
5. 通过“应用 → 退出”正常退出隔离 Electron（窗口消失）。用同一隔离 launcher 重新启动，经过欢迎页“稍后配置”后，侧栏仍只有一个 Soulheart；点击后源码/状态恢复。截图：`electron/06-after-electron-restart-rhythm.webp`。
6. 数据安全：整个 Electron 操作前后 `work\rhythm.json` SHA-256 都为 `d3d57cb723316c04ace39d2bbf0668768bfacbd75085476c8e01bfbb9a355381`；设置文件 `dshhome\soulheart\config.json` 指向该临时来源。真实 profile/真实用户数据未触碰。

## 结论与边界

P1 的 Electron 重新验收通过：文件选择器能打开/取消，已有 rhythm.json 正确配置；禁用/重新启用没有重复入口；重启后状态恢复；没有创建/修改任务（心跳查询仍“未找到任务”，无写入路径）。未在本轮再次逐项重做坏 JSON/权限错误（上轮与自动化已有证据），本轮重点是最终包与配置/生命周期复验。界面标题仍显示“开发中”，这是附带的本地化文案，不是发布声明。
