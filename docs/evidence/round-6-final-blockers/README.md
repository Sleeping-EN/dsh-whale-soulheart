# Round 6 — Final blocker remediation & release-gate evidence

日期：2026-12-19（Asia/Shanghai）  
审查基准：docs `8eef2d8a4a9e0f78df37f8c7ccba396e34be8621`；code/tests `9be7b6c97aa60a35a843ebdd5d3dc0b07f1283fc`。  
修复后代码/测试提交：`2035526bfbdae69a218458a5c9514ee0a7ad5dd0`。  
修复后文档 HEAD：见交付回执 / `SOURCE_COMMIT.txt`。

完整报告：[Final Blocker Remediation & Release Gate](../../candidate-4.0.0-final-release-gate.md)。

## GitHub Actions（真实 Linux + Windows）

Workflow：`.github/workflows/release-readiness-ci.yml`，两平台均 Node **22.16.0** / npm **10.9.2**。

| run | 内容 | 结果 |
| --- | --- | --- |
| [50495992432](https://github.com/Sleeping-EN/dsh-whale-soulheart/actions/runs/50495992432) | dispatch `source_ref=8eef2d8…` 修复前基线 | 预期 failure；Linux `npm test` 3 个跨进程锁断言失败并因遗留子进程在 2 分钟 step timeout 截止；Windows 旧 commit 的 build-check 也因 EOL 失败。日志：`before-8eef-*.log`。 |
| [50495910567](https://github.com/Sleeping-EN/dsh-whale-soulheart/actions/runs/50495910567) | push `2035526` 修复后 | **Linux success / Windows success**。Linux tests 99 / pass 91 / fail 0 / skipped 8；Windows tests 99 / pass 99 / fail 0 / skipped 0。日志：`after-2035526-*.log`。 |

修复前 Linux 的 3 个 `not ok`：two independent writers waits/conflict、barrier-started serialized、timeout without touching data——与 Lumen 独立审查描述一致。`before-8eef-linux-test.log` 保留完整失败与超时前输出；没有伪造一个干净的“修复前全量完成”日志。

修复后 Linux 的 8 个 SKIP 均为明确 Windows 专属原因：

- 6 个 named-pipe 跨进程锁测试：`Windows named-pipe cross-process lock only; this platform uses the in-process queue only`
- 2 个 junction canonical/竞争测试：`Windows-only path alias case`

Linux 仍运行了跨平台 in-process 并发（12 次 read-modify-write 不丢更新）、外部写入临时期间被 revision 复检等测试。能力申报测试也在两平台运行：`acquireStateWriteLock(...).supported` 在 Windows=true、Linux=false。

环境：Linux runner Ubuntu Azure 7.0.0-1024 / Windows runner MINGW64_NT-10.0-26100；Node 22.16.0 / npm 10.9.2（`after-*environment.log`）。

## Electron / DSH 0.3.0-rc.4 真实主窗口复验

`electron-round6-session.md`。本轮将 `2035526` 代码状态打包，通过 `dsh plugin --profile desktop add` 装入隔离 profile（`%TEMP%\soulheart-desktop-final\dshhome`、隔离 userData，非真实 profile），启动真实 Electron 主窗口：

- 已有临时 `work\rhythm.json` → 数据源“读取成功 / 已保存此数据源”，总览 2026-01-03 / 22:30–06:45 / mood；
- 原生“打开”对话框可见、可取消；取消后来源/状态不变；
- Plugins 页关闭 Soulheart → 侧栏入口 1→0；重新启用 → 0→1；重新进入显示同一 `rhythm.json`；
- 应用菜单正常退出、重启同一隔离环境再经“稍后配置” → 数据源与数据恢复，侧栏仍一个入口；
- 操作前后 `rhythm.json` SHA-256 相同，未改写。

`electron/` 下有 6 张本轮截图。

## 打包与版本证据

- `.gitattributes` 固定 EOL=LF；`scripts/build-client.mjs --check` 将 CRLF checkout 归一后做语义比较，避免 Windows 干净 clone 假 stale；实际内容/版本仍被严格比对。
- `.gitignore` 专门允许 `docs/evidence/**/*.log`；round-2/3/4/5 的 62 个旧证据日志已补齐入 Git，防止 GitHub clone 的 check-docs 缺链接。
- 最终 tarball / ZIP / SHA-256 和最终 HEAD 在交付回执中；不从旧包复用哈希。最终 ZIP 解压后重新跑测试/check。

## 证据类型边界

本目录为**开发者在自动化/CI 和本地真实 Windows Electron 环境中的验证**。Lumen 的独立审查发现由任务书提供；本轮修复的补丁未声称已被 Lumen 独立复验。真实用户环境未验证；symlink 创建本机 EPERM，硬链接/UNC/跨机器、外部编辑器 TOCTOU 为已知限制。
