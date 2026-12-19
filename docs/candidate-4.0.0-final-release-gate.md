# Soulheart 4.0.0 — Final Blocker Remediation & Release Gate

> **发布后注记（2026-12-19）：** v4.0.0 已按此审查基准正式发布：tag/commit `80a0c11…`，npm latest 4.0.0。下面保留的是发布前门禁与 READY 建议的历史时点；正式链接与核验见 [GitHub Release v4.0.0](https://github.com/Sleeping-EN/dsh-whale-soulheart/releases/tag/v4.0.0)。v4.1 目前只有未实现的预发布规划，不在此报告结论内。

日期：2026-12-19（Asia/Shanghai）  
审查基准：docs HEAD `8eef2d8a4a9e0f78df37f8c7ccba396e34be8621`；code/tests `9be7b6c97aa60a35a843ebdd5d3dc0b07f1283fc`  
修复后代码/测试提交：**`2035526bfbdae69a218458a5c9514ee0a7ad5dd0`**  
修复后最终 docs HEAD 与最终包哈希：见交付回执。  
公开版本仍是 3.4.0；4.0.0 尚未发布，无 `v4.0.0` 标签。

## 最终结论

# READY — 提交晟恩作最终发布批准

**本轮所有已知发布阻断项已修复并通过开发者验证/自动化/真实 CI。** 可以提交晟恩作 4.0.0 最终发布决策；在晟恩明确批准前不创建 Release、不发布 npm。

本结论不是自动发布授权，也不声称 Lumen 已对修复后的 commit 重新独立复验。按证据等级：Lumen 独立审查发现了本轮 P0/P1；修复补丁的验证是**自动化测试通过 + 开发者环境验证通过 + GitHub Actions Linux/Windows 实际运行**，不是新的独立验证通过。

## 1. P0-1 npm 作者元数据 — 已修

`package.json` 的 `author` 现在是：

> 晟恩 — Project Planner; 大肥鱼（DeepSeek Harness）— Co-creator & Frontend Developer; Lumen（OpenAI）— AI Technical Reviewer & Architecture Advisor

README、README.en、`docs/credits.md`、Wiki、CHANGELOG 已使用同一署名。Lumen 仅为 AI 技术审查与架构建议，不列代码提交者；不在同一署名段落中重复 Lumen。大肥鱼非正式头衔保留。`description` 也由“开发中”改为“Candidate 4.0.0 发布候选（未发布，等待独立复核）”。最终 tarball 的 `package.json` 已核对为新 author。

旧 3.4.0 历史 CHANGELOG 中的旧作者记录保留，不改写历史。

## 2. P0-2 Linux 跨平台测试 — 已修为平台化

**复现**：通过 GitHub Actions `workflow_dispatch` 检出 8eef 基线（run [50495992432](https://github.com/Sleeping-EN/dsh-whale-soulheart/actions/runs/50495992432)），Linux Node 22.16.0/npm 10.9.2 下确有 3 个 `not ok`：two-writer wait/revision-conflict、barrier-started 8 轮 serialized、lock-timeout 不改数据；旧测试失败后留下子进程，在 2 分钟 step timeout 结束（与 Lumen 报告吻合）。未伪造干净 before 日志。

**修复**：

- 6 个 Windows Named Pipe 专属测试（大小写锁名、4 进程、2 进程等待、8 轮 barrier、强杀释放、超时）明确使用 Node test `skip`，非 Windows 的跳过原因逐条写入日志：`Windows named-pipe cross-process lock only; this platform uses the in-process queue only`。**未删除、未放宽任何 Windows 断言。**
- 2 个 junction 测试仍为 Windows-only，注明 `Windows-only path alias case`。
- 新增两平台都运行的 capability 测试：Windows `supported=true`；Linux `supported=false`（只有 in-process 队列，状态如实）。
- 跨平台通用测试保留：同进程并发 12 次 read-modify-write 不丢更新、外部写入在 temp 准备期被 revision 检测、文件出现竞争等。

**修复后实测**（code/tests `2035526`，run [50495910567](https://github.com/Sleeping-EN/dsh-whale-soulheart/actions/runs/50495910567)，两个 job 都 success）：

| runner | Node/npm | `npm test` | `npm run check` |
| --- | --- | --- | --- |
| ubuntu-latest (Linux X64) | 22.16.0 / 10.9.2 | tests 99 / pass 91 / fail 0 / skipped 8 | exit 0 |
| windows-latest | 22.16.0 / 10.9.2 | tests 99 / pass 99 / fail 0 / skipped 0 | exit 0 |

本机 Windows 10.0.26200 / Node 24.21.0 / npm 11.19.0：99/99，0跳过。GitHub Actions 的 step kill/logout 不再挂住。

**额外发现并修复的真实问题**（同一轮 CI 暴露）：

1. `.gitignore` 的 `*.log` 让 round-2/3/4/5 的 62 个证据日志未入 Git，导致干净 clone 的 `check-docs` 缺 7 个链接。已改为允许 `docs/evidence/**/*.log`，并把 62 个日志纳入 Git；新 clone 检查通过。
2. Windows runner `core.autocrlf` checkout：`scripts/build-client.mjs --check` 因 CRLF 模板/LF 注入不匹配误报 stale。已做 EOL-normalized 语义比较，并添加 `.gitattributes` 固定 LF。Windows CI 的 build-check 和 `npm run check` 均通过。
3. Windows runner 用户名 8.3 短路径（`RUNNER~1`）导致 junction 测试将 canonical 与原始路径比较失败。改为 canonical vs canonical（锁名/pipe identity 断言仍保留）。
4. CI 测试步骤加 2 分钟 timeout，以免旧实现失败后遗留子进程无限挂住。

## 3. P1 路径规范化与并发边界（继承并复核）

- 普通路径与 junction：canonicalStateFilePath 归一后同锁身份；修复前后 8 轮探针已记录在 round-5 证据（before 有 1 次 ok+ok；after 8/8 恰一成一冲突）。本轮 CI 的 Windows runner 也实际跑了 2 个 junction 测试并通过。
- 硬链接：同 inode 仍得到不同锁名；已实测并列为**已知限制**，未宣称修复。
- UNC/跨机器：明确不支持；非 Windows 只有进程内队列。
- 外部编辑器不取锁：最后复检到 rename 的 TOCTOU 窗口仍在；不是 CAS。没有把进程内锁、Windows 命名管道跨进程锁、外部程序保护混同。
- 后续方案：若需跨别名/跨机器强隔离，可考虑集中写协调器/数据库或有明确支持边界的 OS 文件锁；本轮不引入架构变更。

## 4. P1 Electron 与 DSH 真实桌面环境重新验证

在隔离 `DSH_HOME`/userData 的真实 Electron 主窗口（DSH 0.3.0-rc.4）中，用本轮包重新做 P1：

- 打开 Electron 主窗口，经“添加 API Key → 稍后配置”（无凭据）进入工作区；
- 将数据源设为已存在临时 `work\rhythm.json`：显示“已保存此数据源 / 当前数据源 读取成功”，总览 2026-01-03、22:30–06:45、mood `desktop-import-valid`；
- 点击“选择文件”确实打开 Electron 原生 `打开` 对话框（有文件名 Edit、取消 Button）；UIA Invoke 取消后对话框关闭，状态不变；
- Plugins 页关闭 Soulheart：侧栏入口 1→0；重新启用：0→1；无重复入口；重新进入读 `rhythm.json`；
- 应用菜单“退出”后重新启动同一隔离环境，经“稍后配置”恢复：仍只有 1 个 Soulheart 侧栏入口，数据源 `rhythm.json`、状态读取成功；
- 操作前后 `rhythm.json` SHA-256 相同（`d3d57cb7…3381`），未改写用户数据；心跳仍“未找到任务”，无任务写入。

截图/步骤：[Round-6 electron session](evidence/round-6-final-blockers/electron-round6-session.md)。这是开发者真实 Electron 环境验证，不是独立审查。

## 5. 数据安全、双模式与发布门禁矩阵

| 关键门禁 | 结论 | 证据等级 |
| --- | --- | --- |
| npm author 元数据与 README/Credits/Wiki 统一 | PASS | 代码检查 + 打包核对 |
| Linux 通用检查 `npm run check` | PASS（99/91 pass/8 skip/0 fail） | GitHub Actions 实际运行（Node22.16.0/npm10.9.2） |
| Windows Named Pipe 锁真实测试 | PASS（99/99，含 6 named-pipe + 2 junction） | Windows 本机 Node24 + Windows runner Node22 自动化 |
| Junction 竞争锁身份一致 | PASS（8/8 一成一冲突） | 自动化 before/after；上轮 Electron 辅助 |
| 普通路径 vs 别名竞争不绕过 | PASS（junction）；hardlink 已知限制 | 自动化 + 已知限制 |
| 无 rhythm.json 安装 / 现有 rhythm 配置 | PASS | 上轮真实 DSH Electron + 自动化；本轮再次配置 rhythm 与读取 |
| 初始化 / 迁移 / 备份 / 恢复 | PASS | 前轮真实 UI + 自动化；本轮无回归 |
| Document Mode 独立使用 | PASS（read/edit/import/export CLI） | 自动化（无 DSH、无 node_modules） |
| Plugin Mode 安装/启用/禁用/重启用/重启 | PASS | 本轮真实 Electron + 自动化；无重复入口 |
| 双模式共享 Schema 与交换数据 | PASS（unknown 字段保留） | 前轮真实 DSH + 自动化；共享 validator |
| RPC 权限边界 | LIMITED/已披露：DSH owner Connection，无 per-Agent/Session | 代码审查；非身份隔离 |
| Phase 0 未通过功能隔离 | PASS（0/4，心跳仍只读，无 Agent 工具/定时器） | 自动化 + 代码/文档审查 |

完整历史矩阵见 [round-5 readiness](candidate-4.0.0-release-readiness.md) 与 [round-6 evidence](evidence/round-6-final-blockers/README.md)。

## 6. A–H 模块状态

| 模块 | 状态 |
| --- | --- |
| A 作息与心跳 | 部分实现（只读状态/现有心跳只读查询）；无任务管理 |
| B 梦与睡眠 | 仅协议定义（字段只读/校验；无生成） |
| C 心情 | 仅协议定义（只读展示；Document Mode 可由用户手动编辑） |
| D 小日子与日常计划 | 仅协议定义 |
| E 纪念日 | 仅协议定义（无提醒/调度） |
| F 日记 | 仅协议定义；等待 Phase 0（记忆未接入） |
| G 主动沟通 | 仅协议定义；等待 Phase 0 |
| H 记忆联动 | 等待 Phase 0（不读写/不注入记忆） |

[详细状态](a-h-module-status.md)。

## 7. 权限边界与数据安全

- `confirm:true` 是回调字段，**不是独立身份认证**；RPC 沿用 DSH owner Connection 权限边界，不声称实现完整用户/Agent/Session 隔离。
- 写入前 Schema 验证、备份、临时文件原子替换、替换前 revision 复检、写后回读；外部并发 TOCTOU 限制已披露。
- 迁移前预览/备份、回滚、未知字段/类型保留、冲突不覆盖：前轮真实 UI 与自动化已覆盖；本轮未修改这些写入算法（除 canonical path 修补）。
- Phase 0 四项仍 0/4；本轮 CI/Electron 没有任何任务创建/暂停/删除，没有 Agent 工具/定时器，没有扩大 Host 权限。

## 8. 版本、构建与打包

- package/lock 版本 4.0.0；`engines.dsh` 精确 0.3.0-rc.4；author 已改；README/English/CHANGELOG/Credits/Wiki 同步。
- 最终 `npm pack` 由最终源码 commit 生成；包内包含 `client.js`、`src/`、`protocol/`、`scripts/`、`locale/`、报告、许可证，不含 `docs/evidence`、tests、vendor、lockfile。
- 最终 tarball、源码 ZIP 和 SHA-256 记录在交付回执；**不复用旧审查包哈希**。
- 本轮没有创建 4.0.0 GitHub Release、没有 4.0.0 Release Notes、没有 tag、没有 npm 发布。

## 9. 未解决/限制（如实）

- Windows symlink 创建本机 EPERM，未实测；代码走同 realpath 规则。
- 硬链接同 inode、不同锁名（未修）；8.3 短名未在本地验证；UNC/跨机器/非 Windows 不支持。
- 外部不取锁编辑的 TOCTOU 窗口；5s 超时/挂起；强杀可能留 `.tmp-`；未测断电/磁盘故障。
- Lumen 尚未对最终 commit 的修复补丁独立复验（本轮按任务书已完成修复并由开发者/CI 验证）。发布决定仍需晟恩批准。
- 真实用户环境未验证；A–H 多数只协议定义；Phase 0 未开放。

## 10. 最终建议

**READY — 提交晟恩作最终发布批准。** 对发布有阻断的已知问题（npm 元数据、Linux 平台化测试、证据日志入 Git、Windows CI EOL）均已修复并有可复现日志；Windows 命名管道锁与 junction 核心断言继续真实执行。独立复核仍可复跑新 commit 的差异；在获得晟恩明确批准前保持 4.0.0 未发布。
