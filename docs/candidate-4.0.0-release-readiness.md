# Soulheart 4.0.0 — Final Release Readiness & Independent Review Handoff

> **后续更新（第6轮）**：Lumen 独立审查指出的 npm 署名元数据与 Linux 跨平台测试问题已在本轮修复，并新增真实 Linux/Windows CI 与 Electron 复验。本文件的 NOT READY 是第五轮当时的历史结论；最新发布建议见 [Final Release Gate 报告](candidate-4.0.0-final-release-gate.md)。

日期：2026-12-19（Asia/Shanghai）  
公开版本：**3.4.0**；npm `latest` 仍为 3.4.0。  
目标候选：**4.0.0**，未发布、无 `v4.0.0` 标签。  
上一验收基线：`d12cf2b0bfbff0044306ffa4937499458f088f88`（第四轮最终验收）。  
本轮代码/测试及文档提交见交付回执与 `SOURCE_COMMIT.txt`。

> 性质：本文是**开发者自测与独立复核材料**，不是独立审查通过报告。项目策划者/独立审查者仍需复核本材料和复跑关键场景。

## 最终结论

# NOT READY

**现在不允许正式发布 4.0.0。** 代码/测试工程范围的 P0 项已完成并有新证据；未完成的发布门槛是**独立复核**（尚未由独立审查者复跑）与**发布决定由晟恩明确批准**（尚未给出）。前者不由开发者自证替代，后者不由自动化代替。

P0 风险修复结论：Windows **目录 junction 路径别名绕过**已复现并在本轮修复；修复前 8 轮中 1 次 `ok+ok`（双方都成功），修复后 8/8 轮恰好一成一冲突。Electron 桌面主窗口、原生文件选择器取消、有效/无效导入、权限错误、重启恢复已由开发者在隔离真实 DSH 0.3.0-rc.4 环境实际执行。Document Mode 现有无 DSH 的 `read / init / set / import / export` CLI，不再只是只读 Markdown/校验器。

## 1. 范围、环境与证据层级

- OS：Microsoft Windows 10.0.26200 x64。
- Node v24.21.0；npm 11.19.0；PowerShell 5.1.26100.9711。
- DSH：0.3.0-rc.4（只实测此版本；`engines.dsh` 精确锁定该版本）。
- **真实 Electron 桌面主窗口**：已安装 DeepSeek Harness 0.3.0-rc.4 的 Electron 主窗口，隔离 `DSH_HOME=%TEMP%\soulheart-desktop-final\dshhome`、隔离 userData、临时 `APPDATA/LOCALAPPDATA`；未使用用户真实 desktop profile，未输入账号凭据。欢迎页走“添加 API Key → 稍后配置”。
- **真实 DSH Web Host**（第四轮）：隔离 DSH_HOME、空工作目录、官方 Web UI；与独立 Electron 桌面结果是两类不同的真实环境证据。
- 自动化：干净副本（无 `.git`、无 `node_modules`）运行测试；本轮 98 项。
- 独立审查：**未完成本轮独立复核**。任务书中第三轮的独立源码/文档复核与第五轮开发自测分开；本报告没有独立 Reviewer 结论。
- 真实用户环境：**未验证**；没有在真实用户数据/桌面 profile 上做破坏性测试。

日志与截图见 [第五轮证据](evidence/round-5-release-readiness/README.md)、[Electron 桌面会话](evidence/round-5-release-readiness/21-electron-desktop-session.md)、[第四轮证据](evidence/round-4-final-acceptance/README.md)。

## 2. P0 逐项风险处理

| 风险 | 处理结果 | 证据/边界 |
| --- | --- | --- |
| 普通绝对路径与规范化路径锁身份 | **PASS** | `path.resolve` + `fs.realpathSync.native`；大小写归一，同 cwd 相对/绝对路径旧测试继续通过。 |
| junction 同一实际文件获得不同锁 | **PASS（已修）** | 修复前 `same_file=true, same_lock_name=false`，8 轮有 1 轮 `ok+ok`；修复后 `same_lock_name=true`，8/8 轮一成一冲突。 |
| symlink/目录别名 | **代码路径 PASS，环境 NOT TESTED** | symlink 与 junction 使用同一 `realpathSync.native` 规则；当前 Windows 创建 symlink 被 `EPERM` 拒绝，不能写“已实测”。 |
| 两个不同路径同时写同一 rhythm.json | **PASS（对 canonical 同目标）** | 解析一次后同一 canonical 路径用于队列、命名管道、读取、备份、临时文件、复检与 rename；测试真实路径 vs junction 的 8 次 barrier 全一成一冲突。 |
| revision 检查与最终替换的 TOCTOU | **LIMITED（仍存在）** | 保留“最后一次读取→rename”窗口；外部程序不取锁可在此之间改文件并被覆盖。不是 CAS。已如实披露，没有声称消除。 |
| temp/backup/lock 路径冲突 | **PASS** | temp/backup 位于 canonical 目标同目录，唯一随机后缀；命名管道内核锁不落盘；失败/清理测试通过。 |
| 进程异常退出后的锁释放 | **PASS** | OS 关闭命名管道自动释放；强杀测试和 Electron 重启后的写入均通过。 |
| 超时/锁竞争/写入失败保持原文 | **PASS** | `lock-timeout` 不改数据；备份失败、ENOSPC、rename EIO 都保留原文件并清临时文件。 |

**已知未覆盖别名**：硬链接同 inode 但得到不同锁名（实测）；8.3 短名未可靠验证；UNC/跨机器、非 Windows 不在支持范围。目录 junction 已实测；Windows symlink 未实测。不要把本修复描述为跨平台/分布式/强制文件锁。

核心改动说明见 [并发写入与 RPC 安全边界](candidate-4.0-write-and-rpc-boundary.md)。修复前后原始输出：[before](evidence/round-5-release-readiness/01-before-junction-probe.log)、[after](evidence/round-5-release-readiness/02-after-junction-probe.log)。

## 3. 变更文件与本轮新增

- `src/host/state-lock.js`：`canonicalStateFilePath()`（存在目标 realpath；新目标解析最深存在父目录）；lock pipe hash 用 canonical path。
- `src/host/state-file.js`：队列、管道、读写任务统一同一次 canonical 解析；内部不再重新解析别名；临时/备份/最终 rename 使用同一真实目标。
- `scripts/document-mode.mjs`（新增）：无 DSH 的 `read / init / set / import / export`，共享 Schema、保留 unknown、原子写入、备份和回读、不会默认覆盖导入/导出。
- `package.json` / `package-lock.json`：version 仍 4.0.0；新增 `document` script。
- `tests/interprocess-write.test.mjs`：junction canonical、真实路径 vs junction 8 轮 barrier；原有 4 进程、超时、强杀等保留。
- `tests/document-mode.test.mjs`（新增）：CLI 读取/修改/未知字段/dry-run/备份/no-overwrite/无效输入。
- `README.md` / `README.en.md` / `docs/README.md` / `docs/document-mode.md` / `docs/credits.md` / `docs/a-h-module-status.md` / CHANGELOG / 并发边界：Document Mode CLI、统一署名、A–H 状态、真实 UI、依赖边界。
- `docs/candidate-4.0.0-release-readiness.md` 与本目录证据（含 19 张 Electron 主窗口截图，日志、before/after probe）。

## 4. 最终测试矩阵

| 场景 | 结果 | 证据类别 |
| --- | --- | --- |
| 全新安装，无 rhythm.json | **PASS** | 真实 DSH Host/Web UI（第四轮）+ 真实 Electron 主窗口（第五轮）；自动化 |
| 已有数据用户升级 | **PASS** | 隔离 DSH profile 从 3.4.0 升 4.0.0（第四轮）；自动化 |
| 数据迁移与回滚 | **PASS** | 真实 UI 预览/迁移/恢复 + 自动化（失败注入、冲突、未知字段保留） |
| Document Mode 独立使用 | **PASS** | 新增 CLI 自动化 + 无 DSH 的直接运行；无 GUI 编辑器 |
| Plugin Mode 实际安装 | **PASS** | 隔离 DSH Electron 真实安装并打开（第五轮）；tarball 干净安装；自动化 |
| 双模式数据交换 | **PASS（文件级）** | Document Mode 创建/编辑 → Plugin Mode 读取/迁移/刷新 → 独立 CLI；无字段丢失（第四轮 + 自动化） |
| 插件启用、禁用、卸载 | **PASS** | 第四轮真实 UI；profile 依赖/侧栏消失、用户数据保留；自动化 |
| DSH 重启恢复 | **PASS** | 第五轮完整退出并重新启动 Electron 主窗口，保存来源/数据恢复；用户原窗口未动 |
| Windows 路径别名并发 | **PASS（junction）；symlink NOT TESTED；hardlink 未覆盖** | before/after 探针 + 自动化；原 4 进程测试继续通过 |
| 原生文件选择器取消 | **PASS** | 第五轮真实 Electron 原生“打开”对话框点取消；页面仍“未选择任何文件/未配置” |
| Electron 主窗口 | **PASS** | 真实 Electron 窗口（非 Web Host）、侧栏、Dashboard、原生对话框、退出和重启 |
| 数据损坏与权限异常 | **PASS** | 真实 Electron UI：坏 JSON、缺必需字段、版本不兼容、ACL 拒读、System32 目标拒写，明确反馈且未覆盖/未伪造 |
| npm 打包与安装检查 | **PASS** | 最终打包/安装/无个人路径扫描（见交付回执与最终日志） |
| 自动化测试 | **PASS** | 98 项、10 轮、Ajv 在线/离线、build:check、Schema 55 例 |

**未独立复核**：Independent review **未完成**；真实用户环境 **NOT TESTED**；未使用用户真实数据做破坏性测试。

## 5. A–H 模块状态（不得把字段/文档当完整业务）

| 模块 | 状态 |
| --- | --- |
| A. 作息与心跳 | **部分实现**：只读 state 字段 + 宿主已有任务只读查询；无任务创建/续期/暂停/删除，Phase 0 仍 0/4 |
| B. 梦与睡眠 | **仅协议定义**（`dream`/`sleep_quality` 可读字段与 Schema；无生成/写入流程） |
| C. 心情 | **仅协议定义**（`mood` 只读展示；用户可用 Document CLI 修改；无自动变化） |
| D. 小日子与日常计划 | **仅协议定义** |
| E. 纪念日 | **仅协议定义**（列表可校验/只读展示；无提醒调度） |
| F. 日记 | **仅协议定义；等待 Phase 0** |
| G. 主动沟通 | **仅协议定义；等待 Phase 0** |
| H. 记忆联动 | **等待 Phase 0**（不读/不写/不注入记忆） |

详细表：[A–H 模块状态](a-h-module-status.md)。

## 6. 数据安全/迁移与 Phase 0

- 初始化不覆盖；迁移三步（预览→确认→备份）、未知字段保留、恢复原字节；失败注入/冲突不半成品；所有测试用副本。
- 写入后回读哈希；revision 检查与 canonical 锁；新 CLI 同样自动备份、拒绝旧 revision。
- 仍记录外部直接编辑的 TOCTOU 窗口、junction 之外别名、非 Windows 等边界；没有用“已修复 junction”模糊这些限制。
- **Phase 0 仍 0/4**：身份/归属、Session 隔离、宿主任务生命周期、重试幂等均未通过；心跳仍只读；没有 Agent 工具/定时器；没有自动创建、续期、暂停或删除任务。RPC 仍为 DSH owner Connection 边界，不是 per-Agent/Session 授权。

## 7. Document Mode 与 Plugin Mode 验收

Document Mode 当前 CLI（详见 [指南](document-mode.md)）：

- `read`：校验并输出完整 JSON（unknown fields 保留）；
- `set`：顶层字段修改、`--json-value`、`--dry-run`，真实写前备份、原子写、回读；
- `init`：仅目标不存在时创建；`import`：先验证来源，只创建新目标；`export`：默认拒绝覆盖，`--overwrite` 才覆盖并备份；
- 自定义规则仍由独立 `check-extension.mjs` 验证模板/文件；插件不执行自定义模块，不覆盖官方默认。
- 该 CLI 不需要 DSH；但它是**文件 + CLI**，没有独立 GUI 编辑器。

Plugin Mode 在真实 Electron 主窗口通过：安装、启用、Dashboard、数据源配置、原生选择器、错误反馈、退出/重启恢复；第四轮完成禁用/重启用/卸载/升级。两种模式使用同一 `protocol/` Schema 与规则；双模式交换无意外字段丢失（unknown/mood/pending/custom 保留）。

## 8. 统一署名

- 晟恩 — Project Planner
- 大肥鱼（DeepSeek Harness） — Co-creator & Frontend Developer
- Lumen（OpenAI） — AI Technical Reviewer & Architecture Advisor
- 大肥鱼非正式头衔：Keeper of the Rice Bowl, Chief Whale Officer（饭碗守护者 · 首席鲸鱼官）

已同步：`README.md`、`README.en.md`、`docs/credits.md`、`docs/README.md`、Wiki（Credits/Home/_Sidebar；wiki head `c296ae660733d15ffe9574ea607bd89d669af626`）、CHANGELOG 候选条目。**4.0.0 未发布，故没有伪造 4.0.0 Release Notes**；GitHub Release 不创建。Lumen 不列为代码提交者；旧 `lumen-openAI` 只保留在历史版本记录。Dashboard/Release Notes 的后续 Credits 可留 4.0.1。

## 9. 构建、npm pack 与可追溯

- 代码/测试基线（本轮实际通过验证的 commit）及最终文档 HEAD 见交付回执；`docs/verification` 日志文件名有 commit/时间。
- Package/lockfile 版本 4.0.0；`engines.dsh=0.3.0-rc.4`；`package-lock` 同步。
- 最终 `npm pack` 产出 `dsh-whale-soulheart-4.0.0.tgz`；**不包含** `docs/evidence`、`tests/`、`vendor/`、`package-lock.json`，扫描无开发者本机用户名 / `C:\Users\` 本机路径；包含 client/src/protocol/locale/cordis/许可证/报告。
- 最终 tarball 又装入隔离 Electron desktop profile（installed 4.0.0；state-lock 源码哈希一致），重启后 Soulheart 保存来源/状态恢复（`19-electron-final-tarball-recovery.webp`）。
- 构建检查通过；`client.js` 与源码/包版本一致；离线 Ajv fallback 与 `npm ci` 后 Ajv 都通过 55 例交叉检查。
- 最终代码/测试 commit `9be7b6c97aa60a35a843ebdd5d3dc0b07f1283fc` 的干净副本：无依赖 98/98；`npm ci` 后连续 10 轮每轮 98/98、0 失败/跳过/取消；最终 `npm run check` 45 Markdown / 333 links / 21 JSON、exit 0。
- 第三方许可证：MIT 项目；vendored Ajv 及依赖许可证全文在 `vendor/ajv-standalone.LICENSES.txt`；dev 依赖锁定 Ajv 8.20.0 / ajv-formats 3.0.1（MIT）。
- 最终 ZIP、可安装 tarball、SHA-256 与 sidecar 记录在交付回执；不创建 tag 或 Release。

## 10. 已知限制与剩余风险

**NOT TESTED**：Windows symlink 创建（本机 EPERM；同 realpath 逻辑未实测）、8.3 短名、UNC/跨机器、非 Windows、真实用户环境、独立审查复跑。

**未解决限制**：硬链接同 inode 可得到不同锁名（实测，未修复）；外部直接编辑在最终复检→rename 窗口可被覆盖；不取锁的程序不受锁；持锁挂起时 5s `lock-timeout`；强杀可能留下无主 `.tmp-`；未测断电/disk failure（仅注入写入/备份/rename 失败）；外部 symlink 重定向/同权限对手的路径操作不在阻止范围。

**功能边界**：Document Mode 无 GUI 编辑器；A–H 大多只协议定义；Phase 0 未开放；心跳只读；自定义模块不执行。

## 11. 复核清单（给独立审查者）

1. 用本轮最终源码 commit 的干净副本（无 `.git`/`node_modules`）跑 `npm ci`、`npm test`、`npm run check`。
2. 按 [第五轮证据](evidence/round-5-release-readiness/README.md) 复跑 junction before/after、`tests/document-mode.test.mjs`、`tests/interprocess-write.test.mjs`。
3. 在 Windows DSH 0.3.0-rc.4 用隔离 DSH_HOME/临时 userData 安装最终 tarball，按 [Electron 会话记录](evidence/round-5-release-readiness/21-electron-desktop-session.md) 复核原生选择器取消和四种错误输入、重启恢复。
4. 检查 `npm pack` 内容、SHA-256、许可证、无本机路径、没有 evidence/tests 泄漏。
5. 核查统一署名（README/English/Credits/Wiki/CHANGELOG；4.0.0 无 Release Notes/标签）。
6. 独立记录自己的 PASS/FAIL/NOT TESTED，不引用开发者结论代替证据。

## 12. 最终发布建议

**NOT READY — 暂不正式发布 4.0.0，不创建 `v4.0.0`、不发布 npm。**  
本轮已完成工程侧的剩余风险修复和桌面验收准备；仍必须由独立审查者复核本材料、复跑关键场景，并由晟恩明确批准发布后才能进入正式发布。若独立复核确认通过、且策划者接受本报告列出的限制，才可重新评估 `READY FOR RELEASE` / `CONDITIONALLY READY` 的资格。最终发布决定属于晟恩。
