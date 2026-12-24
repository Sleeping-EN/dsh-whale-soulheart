# Soulheart 4.2.0 发布候选检查报告

> **发布后注记（2026-12-24）**：本报告是发布前候选阶段检查记录，候选包 SHA 为 `f18e8782…`。正式发布前为更新状态文案（README/CHANGELOG/Release Notes/用户指南）与发布一致性断言，重新打包后的最终发布包为 **SHA-256 `6cc73bc3cebc902f0ca75be8e298abee1f623e717512da8f9932c8b264072a90`**（1,813,830 bytes，159 files）；45 文件 runtime digest 仍为 `89ccb215…`，最终包已重新通过 275/275 与敏感扫描 0。最终状态以 GitHub Release v4.2.0、npm 4.2.0、CHANGELOG 及本目录 `SHA256SUMS.txt` / `build-info.json` 为准。

日期：2026-12-24 · 分支：`feature/4.2.0-a-routines` · **状态：本地发布候选已完成，等待 Lumen 最终发布检查；尚未合并 main、未推送、未打 Tag、未发布 GitHub Release 或 npm。** 公开最新版仍为 4.1.0。

## 1. 候选身份与结论

- 基准提交：`bda5bef6a67ca54bcd619eb693fc9128fe05f0d5`
- **候选源代码/受测提交：`9c4f7cc9b51a01bebcaf6fe05bc6e3e1358b2475`**
  （`git rev-parse HEAD^{tree}` = `87d40883fa9789e96f97ddc113aa237e74f1df45`）
- 安装包：`dsh-whale-soulheart-4.2.0.tgz`
- **SHA-256：`f18e8782d8dd1ad5d690482b02ab8fa98b9dbb5232f02043230c9b2c880dc2ae`**
- 大小：1,814,059 bytes；解包 3,011,706 bytes；**159 files**；两次独立 `npm pack` SHA-256 相同。
- 运行时摘要：`89ccb21528c193522235c0775c0766f28d82c7181c5780ae56c51c2468060d6a`（45 个运行时文件；定义见 §4）。
- 前序公开版本：4.1.0；npm tarball `2f3b7eb4d1310625d12c0de128762d4c7448c10fe4b16d54c71229c16c5c8596`（下载自 npm，用于升级/回退）。4.1.1 未单独发布，其修复随 4.2.0 候选交付。

**结论：本地候选检查通过，未发现阻塞这次本地交付的代码/构建/安装问题；公开候选已按“基于公开 main 的干净提交”完成隐私脱敏。** 目前仍不满足“可立即公开”的全部条件：远端 CI 待执行、正式发布授权未给（见 §7）。未执行合并、推送、Tag、Release、npm publish 或 Wiki 推送。

> **公开候选说明**：本文件所在分支 `release/4.2.0-public-candidate` 以公开 main `200e676e710d6b687ead67c44de9fc33656f880a` 为父提交，只加入一次本次发布准备的 clean 提交；它不包含开发分支 `feature/4.2.0-a-routines` 的私有历史。原始开发历史 bundle、完整原始树、原始 evidence/release 副本已单独保存为私有备份，不进入公开仓库。详细脱敏见 [Privacy Redaction Report](Soulheart-4.2.0-Privacy-Redaction-Report.md)。

## 2. 本轮交付范围

- 包版本提升到 **4.2.0**（`package.json`、`package-lock.json` 与 `client.js`），依赖未增加/未更换：运行时 `semver@7.8.6`，开发 `ajv@8.20.0`、`ajv-formats@3.0.1`；`engines.node = >=22`、`engines.dsh = ^0.3.0-rc.4`；MIT；仓库/主页元数据正确。
- 新增/更新 4.2.0 发布文档：中英 Release Notes、中英用户指南、README、CHANGELOG、ROADMAP、A–H 模块状态；A 产品化与复核修复报告补充“最终复核关闭”状态；旧 4.1.1 修复线明确为未单独发布、随 4.2.0 交付。
- 增加隔离发布验证脚本（候选/旧 tarball 的安装、升级、迁移只读预览、回退、再升级）。
- 修复发布准备中发现的一个清理竞态：`a-heartbeat-service.dispose()` 现在同步标记 disposed/停 timer，并返回串行操作 tail；Host 卸载可等待正在进行的启动对账写入完成，避免临时目录清理 `ENOTEMPTY`。未改变触发/宽限/权限规则。
- 打包前清理文档中的本机绝对路径与测试机用户名（占位替换，无历史语义变更）；详见 §5。wiki 4.2 预览和四渠道发布方案另外随附。
- 范围没有重新设计 A、没有扩 A–H 职责、没有新增其它模块功能、没有开始 4.3、没有改 H 的发展方向；未使用真实用户数据做破坏性测试。

## 3. 版本、依赖、构建与文档一致性

- `scripts/release-4.2.0/check-release-consistency.mjs`：**27/27 通过**。覆盖 package/lock 顶层与 packages[''] 版本、依赖字段、engines、client 版本常量、7 个 4.2 发布文档存在、中英 README 的候选/链接、CHANGELOG 4.2.0 与 4.1.1 随附说明、包白名单 `src/docs/!docs/evidence`。
- `npm run build`：exit 0；`git diff --exit-code` 为空；`npm run build:check` 通过（client 与 source/package version 4.2.0 一致）。
- 真实隔离的 readiness 也返回 `packageVersion:"4.2.0"`（全新安装和升级后的 rc5/rc4 探针）。
- `npm ls --depth=0`：`semver@7.8.6`、`ajv@8.20.0`、`ajv-formats@3.0.1`，无 missing/extraneous。
- 公开渠道现状（只读）：npm `latest=4.1.0`（`npm view`）；npm `4.2.0`、`4.1.1` 均为 404；GitHub latest Release `v4.1.0`；远端 tags 无 `v4.2.0`/`v4.1.1`；远端 `origin/main=200e676…`、`origin/feature/4.2.0-a-routines=d2efe25…`（旧于本地候选，不能当作候选已推送）；Wiki 远端 HEAD=`5ef7e20…`。当前公开内容仍是 4.1.0 世代。
- 构建/验证宿主：外层 Node v24.21.0 / npm 11.19.0；DeepSeek Harness Electron-Node v24.22.3 / Electron 44.11.5；DSH 0.3.0-rc.5（本机安装）与隔离安装的 npm `@deepseek-ai/dsh@0.3.0-rc.4` 同时实测。

## 4. 测试、构建与安装包

- **全量自动检查（最终源代码 `9c4f7cc`）：`npm run check` exit 0；275 tests / 275 pass / 0 fail；docs、build:check、schema 一致。**
  同一源代码的 clean-copy（`git archive HEAD` → 空目录 → `npm ci --ignore-scripts --no-audit --no-fund` → `npm run check`）也 **275/275**，npm ci 退出 0，版本一致性 27/27；不依赖当前 `node_modules` 或本机未提交文件。日志：`logs/final-check.log`、`logs/clean-ci/`。
- **npm 打包**：`npm pack --dry-run --json` 与真实 pack 的清单一致（159 files、1,814,059 bytes、解包 3,011,706 bytes、同 filename）。实际 pack 两次 SHA 相同。清单保存在 `logs/package-manifest.json`、`logs/package-dry-run.json`。
- 包内容：包含 `src/`、`client.js`、`cordis.patch.yml`、`protocol/`、`locale/`、README/CHANGELOG/用户指南/Release Notes/部分历史 docs、scripts 等；**不含** `docs/evidence/`、`tests/`、`vendor/`、`node_modules/`、`release/`、`package-lock.json`、探针/临时文件。扫描 159 文件：本地用户路径、个人用户名、本地工作区标记、私钥/令牌样式、凭据赋值、邮箱均为 **0**；测试/供应商/证据/日志/临时/环境文件均为 0（`logs/package-scan.json`，`blocking:false`）。
- 打包隐私清理：原始包扫描命中测试机用户目录与开发者本机绝对路径（历史文档 1 处、4.2 执行目录 5 处、自述行 2 处）；已改为 `<tester-home>` / `<repo>` / `<user-home>` 或泛称，随后重新扫描通过。此修改只动文档文本，不含逻辑；对应提交 `67da65f`。
- 公开分支全树脱敏：对 605 个受跟踪文件（`docs/`、`maintenance/`、`release/`）做二次扫描与脱敏，共修改 71 个文件；详细替换统计与最终扫描见 [Privacy Redaction Report](Soulheart-4.2.0-Privacy-Redaction-Report.md)。71 个运行时文件与已验收树（`ba8f3de`）字节一致。
- 说明：`docs/evidence/` 被 npm `files` 白名单排除，但不属于包不等于仓库渠道安全——见 §7 的公开仓库证据风险。

## 5. 全新安装、旧版升级、兼容与回退（真实 DSH，隔离 home/profile）

证据目录：`docs/evidence/release-4.2.0/run-20261224/summary.json` 及各 `stages/`、`cli/`、`overlays/` 日志。全部使用临时 `DSH_HOME`、合成会话/数据、无真实用户 profile、无模型调用、无消息；`tempHomeRemoved:true`；`testedCommit=9c4f7cc`、`worktreeAtStart=clean`、tarball SHA 同 §1。

| 场景 | 真实宿主 | 结果 |
| --- | --- | --- |
| **全新安装**候选 tarball | DSH 0.3.0-rc.5（当前本机，DSH Node 24.22.3 / Electron 44.11.5） | `dsh plugin ... add <tgz>` exit0；安装版本 4.2.0；dump 含 `dsh-whale-soulheart`；真实 Host 启动 exit0，23 个 Soulheart 工具；readiness `overall:"needs-setup"`, `packageVersion:4.2.0`, detected DSH 0.3.0-rc.5, warnings `[]`；heartbeat service 存在，phase `off`，reason `routine-config-missing`，authorization null，timer unarmed。安装后未创建 `config.json` / `a-routine.json`；仅 heartbeat host-context 被服务初始化写入。 |
| **旧版基线** | DSH 0.3.0-rc.4（隔离 npm 安装） + 公开 4.1.0 tarball | 安装版本 4.1.0；真实 Host 启动 exit0；13 个 Soulheart 工具；readiness `overall:"ready"`, detected 0.3.0-rc.4, warnings `[]`；heartbeat service 不存在（旧版没有正式 heartbeat）。 |
| **4.1.0 → 4.2.0 升级** | 同上 rc.4 profile | 用候选 tarball 覆盖安装，版本变 4.2.0；dump 含插件；Host 启动 exit0，23 工具，readiness `ready`, `packageVersion:4.2.0`, detected rc.4, warnings `[]`；旧 `rhythm.json` 可读，**只读 `soulheart_routine_migration_preview` 返回 `ok:true`**, plan kind `migrate-rhythm-routine`, source `legacy-rhythm`, 时区 Asia/Shanghai, `grantsSchedulingAuthority:false`, `heartbeatEnabled:false`。 |
| **数据保留（升级前后）** | — | 夹具：已配置 `rhythm.json`（含一次 Document Mode `set` 产生的备份，2 个 public 示例字段） + `config.json` + 合成 `setup-plan-history.json`（applied record）。4 个文件的 SHA-256 在旧版 boot、升级 boot、只读迁移预览后全部相同（changed 0, missing 0）。 |
| **A 授权/取消** | 同 rc4 的候选 Host | 真实 synthetic session 写入并 flush 后，dashboard 确认授权返回 ok；view phase `active`, auth status `active`, timer armed true；随后 cancel 返回 `status:"revoked"`，view `off/authorization-revoked`, timer false；`internalEvents.accepted:0`。 |
| **回退 4.2.0 → 4.1.0** | 同 rc4 profile | 重新安装真实 4.1.0 tarball 成功；Host 启动 exit0；heartbeat service 不存在；**7 个数据文件（原 rhythm+backup+config+plan-history+A routine+ledger+host-context）全部保留，SHA 不变（changed 0, missing 0）**。 |
| **重升级回 4.2.0** | 同 rc4 profile | 版本 4.2.0；Host 启动 exit0；heartbeat service 存在；view **`off / authorization-revoked`**, auth status `revoked`, timer false, accepted 0；5 个非 heartbeat-audit 核心数据文件保留不变。**回退没有恢复已撤销授权。** |

- `oldRuntimeDigest`（4.1.0）`8610ea01a5ca00bf47a6182897ffa86e305b04a266ae763479e0c43dd9eb8bec`（34 files）与候选 `89ccb2…`（45 files）在升级前/后分别捕获，确认测试到的是不同构建。`freshDigest` 与 `upgradeDigest` 相同为候选。
- 升级基线说明：4.1.0 的 `engines.dsh` 精确为 0.3.0-rc.4，在 rc.5 上安装会被 DSH 兼容门拒绝（除非显式 exact-version 风险豁免）。本轮因此用隔离 DSH rc.4 做真实升级/回退验证，rc.5 用于全新安装；未实测 rc.5 上 4.1.0→4.2.0，也未验证宿主升级后组合。

## 6. 证据、日志与复现

- 主报告：本文件；[npm 预检报告](Soulheart-4.2.0-npm-Preflight.md)；[Wiki 更新清单](Soulheart-4.2.0-Wiki-Update-Checklist.md)；[四渠道发布顺序与异常处理](Soulheart-4.2.0-Release-Order-and-Incident-Plan.md)；[4.2.0 Release Notes](../../docs/4.2/4.2.0-release-notes.md) · [English](../../docs/4.2/4.2.0-release-notes.en.md) · [用户指南](../../docs/4.2/4.2.0-user-guide.md) · [English](../../docs/4.2/4.2.0-user-guide.en.md)。
- 测试/构建日志：`release/4.2.0/logs/`（final-check、final-build、clean-ci、consistency、package manifest、package scan、release-validation summary）。
- 源证据：`docs/evidence/release-4.2.0/run-20261224/` 与 `docs/evidence/a-product-live/`（A 功能主证据）、`docs/evidence/a-product-live/reload-20261223201753`（早期）与 `run-20261224054216` 等。注意：本轮 release evidence 的 `testedCommit=9c4f7cc`；A 产品化/复核修复的受测提交分别见其报告（`b2f9f8e`、`81efeee`），不要混用。
- 复现命令（在仓库中，若有相应旧的 DSH rc4 副本把路径传入 `--rc4-cli`）：

```powershell
npm run check
node scripts/release-4.2.0/check-release-consistency.mjs
node scripts/release-4.2.0/run-release-validation.mjs --candidate <.../dsh-whale-soulheart-4.2.0.tgz> `
  --prior <.../dsh-whale-soulheart-4.1.0.tgz> --rc4-cli <.../dsh@0.3.0-rc.4/lib/bin.js> `
  --out docs/evidence/release-4.2.0/run-20261224
```

## 7. 发布阻塞项 / 待决事项与已知限制

**在正式公开之前仍需处理/决定：**

1. **远端 CI 未执行**（未获准推送/手动触发）。当前只有 Windows 本机自动化与真实 DSH 验证；`.github/workflows/release-readiness-ci.yml` 的 Linux/Windows 任务需要后续获准后在候选完整 SHA 上运行。未通过前不应发布。
2. **已在本公开候选中解决 — GitHub 仓库证据隐私**：原开发树中 `docs/**`、`maintenance/`、`release/`、`logs` 等 71 个文本文件含本机用户名/临时路径（脱敏前）；已由干净的 `release/4.2.0-public-candidate` 提交替换为 `<REPOSITORY>`、`<WORKSPACE>`、`<USER_HOME>`、`<workspace-dir>` 等占位符，71 个文件被修改；原始证据/开发历史另存为私有备份。脱敏后全树扫描无未豁免的私人路径/用户名/密钥/手机/凭据（仅保留运行时 UI 的用户目录示例占位符与两项公共 OSS/GitHub noreply 邮箱）。原开发分支/历史未进入公开候选，也未推送。
3. **正式发布授权未给**：合并 main、远端推送、Tag、GitHub Release、npm publish、Wiki 推送均未执行；发布渠道由项目负责人决定。

**已知限制（作为发布说明，不是阻塞本地候选）：**

- 未逐一手动点击真实浏览器 Dashboard；真实 Host 验证覆盖插件/工具/RPC 的安装升级回退与 A 计时逻辑，Dashboard 客户端有构建/单测/静态检查，但没有完整人工 UI 录像。
- 系统休眠/唤醒、硬杀/断电、其他 DSH 0.3.x、Linux/macOS、真实用户会话与消息发送未验证；A 内部心跳不发消息、不唤 Agent、不调模型、不创建 schedule。
- 4.1.0 仅精确接受 rc.4；rc.5 上直接装 4.1.0 被兼容门拒绝（这是已知宿主限制，不是本候选可单方面修复）。本轮 rc.4 升级/回退、rc.5 全新安装均通过。
- 4.1.1 未单独发布，不应创建/引用 4.1.1 的正式 tag 或包；它已包含在 4.2.0。
- Lumen 之前环境中的 6 项 baseline quarantine/rename 失败本机未复现；此为环境差异，未查清根因，保留记录，不归因本次 A；本机 clean-copy 275/275 与独立定向 56/56 是另两种证据。
- 4.3 仅为后续规划，未启动；无新增 C/F/G/H-2 或记忆运行时能力。

## 8. 最终建议

**提交 Lumen 做最终发布检查。** 本地候选符合 4.2.0 已批准范围，包/测试/安装升级回退证据完整，公开候选的隐私脱敏和 clean-history 方案已完成；正式公开动作仍需完成远端 CI，并由项目负责人按四渠道发布方案另行批准。本次不自行发布。
