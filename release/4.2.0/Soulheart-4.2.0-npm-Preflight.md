# Soulheart 4.2.0 npm 发布预检报告

> **发布后注记（2026-12-24）**：本报告是发布前候选包（SHA `f18e8782…`）的 npm 预检记录。正式发布包在状态文案与一致性断言更新后重新打包为 **SHA-256 `6cc73bc3…`**（1,813,830 bytes，159 files，runtime digest 仍 `89ccb215…`），仍通过打包清单、敏感扫描与发布一致性检查；npm 4.2.0 已发布。最终数字见 `build-info.json` 与 `SHA256SUMS.txt`。

日期：2026-12-24 · 状态：**预检通过，未执行 npm publish** · 候选源代码 `9c4f7cc9b51a01bebcaf6fe05bc6e3e1358b2475`

## 1. 包元数据与公开状态（只读检查）

| 项 | 值 |
| --- | --- |
| 包名 | `dsh-whale-soulheart` |
| 本地候选版本 | **4.2.0**（package.json、package-lock 根/root package、client VERSION 一致） |
| npm 公开 `latest` | **4.1.0**（`npm dist-tag ls`；`npm view dsh-whale-soulheart version` = 4.1.0） |
| npm 4.2.0 / 4.1.1 | 均为 404（尚未发布） |
| license | MIT |
| repository | `git+https://github.com/Sleeping-EN/dsh-whale-soulheart.git` |
| homepage | `https://github.com/Sleeping-EN/dsh-whale-soulheart#readme` |
| engines | `node: >=22`，`dsh: ^0.3.0-rc.4`（本机实测 DSH 0.3.0-rc.4/rc.5，DSH Node 24.22.3） |
| 运行时依赖 | `semver@7.8.6`（无新增依赖） |
| devDependencies | `ajv@8.20.0`、`ajv-formats@3.0.1` |
| 公开 4.1.0 的 engines | node `>=22`，dsh 精确 `0.3.0-rc.4`（详见其 npm 元数据） |
| npm 凭据 | 未读取、未展示、未验证登录身份；预检只用了公开 `npm view` 与本地 pack |

`npm ls --depth=0` 无 missing/extraneous。`package-lock.json` 与 package.json 的版本/依赖一致；`scripts/release-4.2.0/check-release-consistency.mjs` 27/27 通过。

## 2. 打包输入、dry-run 与实物包

- 打包来源：干净候选树 `9c4f7cc`（`worktreeAtStart:clean`；参考 `docs/evidence/release-4.2.0/run-20261224/summary.json`）。
- **`npm pack --dry-run --json`** 与真实 `npm pack` 的 filename/size/unpackedSize/entryCount 及文件清单一致：`dsh-whale-soulheart-4.2.0.tgz`、**1,814,059 bytes**、3,011,706 bytes 解包、**159 files**。dry-run 不产生 tarball。
- 实际打包：两次独立 `npm pack` 的 SHA-256 相同（可复现）；最终包位于 `release/4.2.0/dsh-whale-soulheart-4.2.0.tgz`：
  **SHA-256 `f18e8782d8dd1ad5d690482b02ab8fa98b9dbb5232f02043230c9b2c880dc2ae`**
- 包内容来自 `package.json.files` 白名单：包含 package.json、client.js、cordis.patch.yml、icon、license、README/CHANGELOG、docs（不含 evidence）、scripts、src、locale、protocol 等；**不包含** `docs/evidence/`、`tests/`、`vendor/`、`node_modules/`、`release/`、`package-lock.json`、本地探针、`.log`/临时文件/环境文件。
- 清单/哈希见：`logs/package-manifest.json`、`logs/package-dry-run.json`、`logs/package-scan.json`、`SHA256SUMS.txt`。
- 可复现构建指纹（仅运行时）：`runtimeDigest.sha256=89ccb21528c193522235c0775c0766f28d82c7181c5780ae56c51c2468060d6a`，45 文件，定义见 `build-info.json`。

## 3. 敏感信息、私人数据与无关材料扫描

对 tarball 解包后的 159 个文件做扫描（`logs/package-scan.json`，`blocking:false`）：

| 检查 | 结果 |
| --- | --- |
| 本机用户目录（Users/Home）与个人用户名 | 0 |
| 本地工作区标记（`<workspace-dir>`） | 0 |
| 私钥 / OpenAI 风格 key / GitHub token / AWS / Google key / 凭据赋值 | 0 |
| 邮箱（文本文件） | 0 |
| tests / vendor / evidence / logs / temp / env / lockfile 泄漏 | 0 |

打包前发现并处理了：历史用户测试记录中的测试机用户目录、4.2 文档中的开发者本机路径/用户名、自述行中的用户名。替换为 `<tester-home>` / `<repo>` / `<user-home>` 等占位或泛称，重打包后重扫为 0（只改文档文本，不改代码/权限/语义）。

**说明**：`docs/evidence` 被 npm 包白名单排除；公开候选已另行对 repo 内 evidence 等 71 个文本文件做全树脱敏（见 [Privacy Redaction Report](Soulheart-4.2.0-Privacy-Redaction-Report.md)）。npm 包本身在脱敏前后均扫描为 0；打包文件内容未受这些外部文本改动影响。

## 4. 用真实 tarball 做的隔离安装/升级验证

在临时 `DSH_HOME`、临时 sdk-minimal profile、合成数据/会话中（不使用真实 profile/数据/模型/消息）：

- **全新安装（DSH 0.3.0-rc.5）**：`dsh plugin --profile ... add <candidate.tgz>` 成功；安装版本 4.2.0；dump 含插件；Host 真实启动；23 个 Soulheart 工具；readiness `packageVersion:4.2.0`、`detected:0.3.0-rc.5`、warnings []；心跳服务默认 `off`、`routine-config-missing`、无授权、无 timer；未创建 `a-routine.json`/`config.json`。
- **旧版升级（DSH 0.3.0-rc.4）**：从 npm 下载的真实 4.1.0 tarball（SHA-256 `2f3b7eb4…`）安装 → 旧版 readiness `ready`/detected rc.4/无 warnings/无 heartbeat 服务 → 安装候选 tarball 覆盖，版本 4.2.0、23 工具、readiness ready；旧 `rhythm.json` + 备份 + settings + 合成 plan history 四个文件哈希保持不变；只读迁移预览 `ok:true` / `kind:migrate-rhythm-routine` / `grantsSchedulingAuthority:false` / `heartbeatEnabled:false`；预览后四文件仍不变。
- A 真实授权/取消（candidate 包）：active/timer armed → cancel → off/authorization-revoked/timer false。
- **回退到 4.1.0**：同 rc.4 profile 重新安装真实 4.1.0，旧 Host 启动、heartbeat 服务不存在、7 个数据文件全部不变；**重升级回 4.2.0** 后仍 `authorization-revoked`、timer false、accepted 0，核心数据保持。
- 详情：`docs/evidence/release-4.2.0/run-20261224/summary.json` 与主检查报告 §5；隔离 home 全部清理（tempHomeRemoved true）。

## 5. 版本/发布标签与兼容性

- 计划正式标签（**未创建**）：`v4.2.0`；npm 计划 dist-tag（**未改**）：`latest`，发布后应为 4.2.0，当前仍 4.1.0。
- 4.1.1 未单独发布；不得为它创建 tag/package。4.2.0 changelog 中明确列出随附修复。
- 兼容：Windows、Node ≥22（DSH 内置 24.22.3）、DSH 0.3.0-rc.4 与 rc.5 实测；其它 0.3.x/Linux/macOS 未逐一验证。rc.5 直接安装 4.1.0 被精确 engines 兼容门拒绝（不是 4.2.0 的问题）。
- 不把候选 4.2.0 当已发布；未运行 `npm publish`，也未改 dist-tag。

## 6. 发布失败处理（方案，未执行）

- 发布前：冻结候选（tarball SHA/commit 固定）；获批后在相同环境重跑 `npm ci`/`npm run check`，核对 `npm view`；不要重打包后不更新哈希。
- npm publish 前失败（401/403/2FA/网络/权限）：没有版本可回滚；修正凭据/权限后**仅对同一 tarball**重试，捕获日志时过滤 token 与 `.npmrc`，禁止打印凭据。
- 请求超时或结果不确定：**先 `npm view dsh-whale-soulheart@4.2.0 version dist.tarball dist.integrity` 与 registry 状态确认是否已成功**；若已存在但内容有误，不重复发布同一版本、不擅自 unpublish，改由负责人批准 4.2.1 补丁；若未存在，再在授权下重试。
- 发布后核对：`npm view dsh-whale-soulheart@4.2.0 version license repository engines dist.tarball`、从 registry 下载 tarball 比对本报告 SHA-256、确认 `latest=4.2.0`；不要重打同版本。
- 其它渠道联动：见 [四渠道发布顺序与异常处理](Soulheart-4.2.0-Release-Order-and-Incident-Plan.md)。

## 7. 预检结论

**npm 预检通过（本地）**：包名/版本/许可证/仓库关联/依赖/engines/打包清单/敏感扫描/隔离安装升级回退均符合候选要求。**尚未满足发布条件的事项**：正式发布授权、Lumen 最终检查、远端 CI 结果；在获得授权前不执行 `npm publish`。公开仓库证据隐私已在 clean 公开候选中处理。
