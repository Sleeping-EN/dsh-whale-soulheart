# Round 5 — 4.0.0 Release Readiness evidence

日期：2026-12-19（Asia/Shanghai）  
验证性质：**开发者自测**（自动化 + 真实 Electron 桌面主窗口 + 隔离真实 DSH 0.3.0-rc.4 Host）。

完整报告：[Candidate 4.0.0 Release Readiness & Independent Review](../../candidate-4.0.0-release-readiness.md)。  
本目录是复核材料；不是独立审查结论。独立审查者仍需复跑关键场景与核对本材料。

## 路径别名修复前后

| 文件 | 内容 |
| --- | --- |
| `01-before-junction-probe.log` | 修复前 HEAD（`d12cf2b`）实测：同文件但 `same_lock_name=false`；8 轮中 1 次 `ok+ok`、2 次 `ok+revision-conflict`、5 次 `rename-failed+ok`。 |
| `02-after-junction-probe.log` | 修复后：`same_lock_name=true`；8/8 轮恰好一个成功、一个 `revision-conflict`；无双方成功。 |

复现与修复后的自动化测试见 `tests/interprocess-write.test.mjs`（junction canonical、真实路径 vs junction 8 轮 barrier）和 `tests/state-file.test.mjs`（备份失败、ENOSPC、rename EIO）。

当前 Windows 环境创建 symlink 返回 `EPERM`；symlink 由 canonical realpath 代码路径处理，但未实测。硬链接实测同 inode、不同锁名，是未修复限制；UNC/跨机器、非 Windows 不在支持范围。

## 真实 Electron 桌面主窗口验证

[21-electron-desktop-session.md](21-electron-desktop-session.md) 记录完整操作；截图在 `screenshots/`（19 张，含最终 tarball 重新安装后的冒烟恢复）。  
`desktop-runtime.txt` 记录隔离 Electron/Host 进程：`DSH_HOME=%TEMP%\soulheart-desktop-final\dshhome`，`--user-data-dir=%TEMP%\soulheart-desktop-final\userdata`，profile desktop bundles 包括 base/web-app/desktop-host/soulheart。用户真实 desktop profile 没有被用于本次修改性测试。

桌面窗口不是只打开登录页：欢迎页通过“添加 API Key → 稍后配置”（未输入任何凭据）进入真实主工作区，点击 Soulheart 打开 Dashboard；原生文件选择器“打开”对话框、取消、选择有效/无效文件、导入、错误反馈、退出和重启恢复都已实际操作。

## 自动化/构建证据

最终提交后的干净副本结果：

| 文件 | 内容 |
| --- | --- |
| `10-environment.txt` | 最终代码 commit、日期、Node/npm/Windows/DSH 版本 |
| `11-no-node-modules-test.log` | 无依赖测试：98/98 |
| `12-no-node-modules-check.log` | 离线 Ajv fallback、build、Schema、测试；exit 0 |
| `13-clean-npm-ci.log` | `npm ci --ignore-scripts`：6 packages，exit 0 |
| `14-windows-test-round-01.log` … `14-windows-test-round-10.log` | 10 轮每轮 98/98，0 失败/跳过 |
| `24-windows-10-round-summary.json` | 10 轮计数与耗时（3.55–3.66 秒） |
| `25-build-check.log` / `26-final-check.log` | build:check、在线 Ajv、最终 check |
| `27-document-mode-cli-smoke.log` | 无 node_modules 的独立 cwd：Document CLI init/set/export/read 全成功 |

最终 check：45 Markdown / 333 links / 21 JSON，98/98 tests，55 Schema 0 差异。证据目录被 `npm pack` 排除，不会进入可安装包。
