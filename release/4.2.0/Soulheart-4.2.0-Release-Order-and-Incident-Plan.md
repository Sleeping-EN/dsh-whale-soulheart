# Soulheart 4.2.0 四渠道发布顺序与异常处理方案

> **发布后注记（2026-12-24）**：负责人已正式授权并已按本方案顺序执行。最终发布包为 SHA-256 `6cc73bc3cebc902f0ca75be8e298abee1f623e717512da8f9932c8b264072a90`（159 files）；下文中的 `f18e8782…` 是发布前候选包/预检阶段引用。最终结果见 GitHub Release v4.2.0 与 npm 4.2.0。

状态：**仅方案，未执行任何渠道的发布动作。** 本文件给项目负责人/Lumen 决定，不作为已授权指令。

## 0. 当前渠道状态（2026-12-24 只读核对）

| 渠道 | 当前公开状态 | 本次本地候选 |
| --- | --- | --- |
| GitHub 仓库 main | `200e676e710d6b687ead67c44de9fc33656f880a`（4.1.0 时代）；远端 feature 分支旧指针 `d2efe25…` | 本地 `feature/4.2.0-a-routines` 至 `9c4f7cc…` + 发布材料提交；未推送 |
| GitHub Release / tag | latest `v4.1.0`；无 `v4.2.0` 或 `v4.1.1` tag；`releases/tags/v4.2.0` API 404 | 计划 tag `v4.2.0`，未创建；未上传资产 |
| npm | `latest=4.1.0`；`4.2.0`/`4.1.1` 查询 404 | 本地 `.tgz` SHA `f18e8782…`，未 publish |
| GitHub Wiki | remote HEAD `5ef7e20…`（页面仍 4.0.5 世代） | 本地预览分支提交 `478e565…`，未推送 |
| 插件运行时 | 已安装/已发布包只报告 4.1.0 | 隔离真实 Host 的 4.2.0 包报告 `packageVersion:4.2.0` |

## 1. 推荐发布顺序（每次前一个渠道核验成功才进下一步）

### Gate 0 — 冻结与批准（不产生公开动作）

1. 负责人/Lumen 明确批准正式发布；确认目标版本 `4.2.0`、候选源代码 `9c4f7cc…`、tarball SHA-256 `f18e8782…`、tag `v4.2.0`。
2. 确认公开候选已采用基于公开 main 的 clean、脱敏提交（见 Privacy Redaction Report）；处理 §4 仍未决的远端 CI 与正式授权。
3. 在受信任的批准环境再做一次 `npm run check`、tarball SHA 核对；不要重打包而保留旧哈希。

### Gate 1 — GitHub 仓库（源代码/文档/README/merged main）

1. 在负责人批准的合并方式下把候选合并到 main；**禁止 force push**；若远端 main 有变化，先比较合并并重跑受影响检查，不覆盖新提交。
2. 建议合并得到一个受控的 merge/squash 提交；记录 **main 最终 commit SHA** 与 tree。应使用已经脱敏的 `release/4.2.0-public-candidate` 单提交，**不要合并 `feature/4.2.0-a-routines` 的私有开发历史**；不能先推 raw 再“修补当前文件”。
3. 确认 main 上 README/CHANGELOG/Release Notes/用户指南与 A–H 状态可用，内部链接正确。
4. 在候选/主提交运行 `.github/workflows/release-readiness-ci.yml`（source_ref=完整 SHA / 或 main 推送触发），核对 **Linux 与 Windows** 两个任务都实际检出该 SHA、Node 22.16.0、`npm ci`、`npm test`、`npm run check` 成功并留存日志。**CI 未绿不能进下一步。**

### Gate 2 — npm 包（建议先于 GitHub Release）

发布在 Gate 1 已可能公开源码的同一构建：

1. 使用已批准的发布方式与最小权限凭据（2FA/OIDC），在**不记录 token/`.npmrc`** 的环境中执行 `npm publish`，输入包为 `release/4.2.0/dsh-whale-soulheart-4.2.0.tgz`（目标 tag 计划 `latest`，**未执行**）。
2. 读回：`npm view dsh-whale-soulheart@4.2.0 version license repository engines dist.tarball dist.integrity dist-tags`；`npm dist-tag ls` 应为 `latest: 4.2.0`；从 registry 下载 tarball 与本地 SHA/内容摘要比对。
3. 任何异常按 §2 的 npm 规则处理，**不重发同版本**。

### Gate 3 — GitHub Release + tag

1. 在核实过的 main 提交创建正式 tag `v4.2.0`（建议签名 tag，仅负责人批准后），不得指向旧 main/feature。
2. 创建 GitHub Release（非 draft/prerelease）使用中英文 Release Notes，附上同一 `.tgz` 与 `SHA256SUMS.txt`（这次附件 SHA 与 npm registry 下载值的 SHA-256 一致）。
3. 读回 Release：tag target SHA = main；资产 SHA = `f18e8782…`；notes/版本/链接正确。不要上传无关日志或 raw evidence。

### Gate 4 — GitHub Wiki（最后）

1. 仅当 main（含 4.2 docs）与 Release 已可访问，才用 `release/4.2.0/wiki-preview` 的已验收内容更新 Wiki。
2. 推送建议为正常新提交（基于 5ef7e20），不强推；确认 Home、Sidebar、4.2 安装/升级页、A 心跳页、状态边界页可访问。
3. 核对 Wiki→README→Release→npm 的版本号、安装命令、链接；Wiki 是最后公开的“使用入口”，不应早于主文档。

> 建议理由：先让源码和主文档可访问；npm 是版本号不可复用的最敏感步骤，放在 GitHub Release 之前可以让 Release 明确链接已存在的 npm 版本；Wiki 最后发布以免指向尚未存在的 main 文档。负责人可调整顺序，但需在每步读回后决定。

## 2. 异常处理矩阵

| 发生位置/时机 | 处理 | 禁止 |
| --- | --- | --- |
| 合并/推送被拒、冲突、CI 失败 | 停在 Gate 1；不 tag、不 npm publish、不 Wiki；在分支/new commit 修复后重跑全检查与 CI。 | force push、改写 main 历史、绕过 required checks。 |
| npm 发布前认证/2FA/网络失败 | 未产生版本才可重试；安全地重新登录/使用批准凭据，日志过滤 token；同 tarball SHA。 | 在日志/Issue 输出 npm token、`.npmrc` 内容或一次性 OTP。 |
| npm 请求超时/结果未知 | **先只读查询 `npm view ...@4.2.0` 和 dist-tags**：若已存在，核对内容/哈希后停止重试；必要时负责人批准 4.2.1 补丁。若不存在再重试。 | 盲目重复 publish；命中同版本后尝试“修一身”重发。 |
| npm 已发布但内容错误 | 版本视为已发布；不擅自 unpublish/覆盖；通知负责人、停止后续渠道、评估 4.2.1 补丁。 | 回滚 dist-tag 隐藏问题、重发 4.2.0。 |
| npm 发布成功，GitHub Release/资产失败 | 不重发 npm；用同一 main/tag/tarball/哈希修复 Release 创建或附件重试；在成功前不宣布全渠道发布。 | 再发布一个不同 tarball 的 4.2.0；改 tag 指向。 |
| tag 已存在但目标错误/已存在 v4.2.0 | 不移动/删除远端 tag（除非负责人明确批准并记录）；可发布带修订单的新版本 4.2.1。 | 把 v4.2.0 force-retag 到其他 commit。 |
| GitHub Release/附件上传后哈希不对 | 立即停止发布公告、保留证据；用同一 tarball 重传/纠正附件（如可），否则由负责人批准补丁版本。 | 改本地 tarball 以匹配错误附件。 |
| Wiki 推送失败/链接 404/错误页 | Wiki 可逆：回滚到本地上一个 wiki 提交 `5ef7e20` 或修复提交；不触及 npm/tag/Release。 | 提前推送 Wiki 造成 main 链接 404；覆盖未审的历史页。 |
| 发布后发现 CI 基线环境差异 | 记录为环境问题，不归因产品；在支持环境复跑，必要时冻结后续渠道并由负责人决定。 | 忽略失败、删除失败日志。 |

## 3. 每个渠道的最小核验清单

- **GitHub 仓库**：main commit SHA/tree、README 4.2.0 候选/正式状态匹配、CI Linux+Windows 全绿、无 private path（公开范围已处理）。
- **npm**：`version=4.2.0`、`latest=4.2.0`、tarball registry 下载 hash 一致、license/repository/engines 正确、`npm publish` 日志无凭据。
- **GitHub Release**：tag target = main commit；资产 SHA-256 = 本地 tarball；Release notes 与 `docs/4.2/4.2.0-release-notes*` 一致；不是 draft/prerelease。
- **GitHub Wiki**：remote wiki HEAD 包含预览提交内容；Home 当前版本/链接/新三页可读；不出现旧 4.0.5 现状或“心跳只读”的过时结论。
- **跨渠道**：README / Release / Wiki / npm / 插件 runtime 的版本同为 4.2.0（候选时 4.2.0 尚未公开，public 仍 4.1.0 是事实而不是矛盾）；4.1.1 不单独发布；安装升级回退文档一致。

## 4. 正式公开前需负责人决定的两个未决事项

1. **远端 CI**：必须获准推送后运行，当前未执行（本地 Windows 全通过不等于 Linux CI 通过）。
2. **公开仓库证据隐私 — 已在公开候选处理**：原开发树私有历史与 raw 证据保存为私有备份；公开候选基于 main、使用脱敏副本，脱敏后全树扫描无未豁免命中的个人路径/用户名/密钥。详见 [Privacy Redaction Report](Soulheart-4.2.0-Privacy-Redaction-Report.md)。公开时只能推送该 clean 候选，不能推送 feature 分支。

**本轮不做**：合并 main、git push、tag/push、GitHub Release、npm publish、Wiki push。任何一项均需新的明确授权。
