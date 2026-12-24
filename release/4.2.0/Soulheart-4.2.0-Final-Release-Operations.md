# Soulheart 4.2.0 最终发布操作清单

状态：**负责人已于 2026-12-24 正式授权全流程发布；本文件为执行顺序与核验清单。** 配合 [四渠道发布顺序与异常处理](Soulheart-4.2.0-Release-Order-and-Incident-Plan.md) 使用；最终结果见 GitHub Release、npm 与仓库。

## 0. 固定对象

- 公开候选分支：`release/4.2.0-public-candidate`（本地；**不是** `feature/4.2.0-a-routines`）
- 公开候选父提交：公开 main `200e676e710d6b687ead67c44de9fc33656f880a`
- 公开候选 commit SHA：见随交付的 `Soulheart-4.2.0-Public-Candidate-Handoff-20261224.md`（该提交是本文所在 commit；不要把私有分支合入）
- 源代码已验收：`9c4f7cc9b51a01bebcaf6fe05bc6e3e1358b2475`（开发分支；运行时文件与此公开候选字节一致）
- 安装包：`release/4.2.0/dsh-whale-soulheart-4.2.0.tgz`
- **SHA-256：`6cc73bc3cebc902f0ca75be8e298abee1f623e717512da8f9932c8b264072a90`**（正式状态文档更新后的最终发布包）
- npm 包名/目标版本：`dsh-whale-soulheart@4.2.0`；tag 目标：`v4.2.0`
- 发布前 public：npm latest 4.1.0、GitHub latest Release v4.1.0、无 v4.2.0/4.1.1 tag；Wiki remote HEAD 5ef7e20。
- 私有备份：工作区外 `Soulheart-4.2.0-private-backup-20261224/`（开发历史 bundle、原始树、原始 evidence/release）；不得上传/合并到公开渠道。

## 1. 执行前（Gate 0）——必须逐项确认

- [ ] 负责人明确批准正式发布，并点名批准以上公开候选 SHA、tarball SHA、tag `v4.2.0`。
- [ ] Lumen 最终发布检查通过且无未关闭阻塞（只接受该公开候选 SHA，不接受旧 feature HEAD）。
- [ ] 重新只读核对：`git status` clean；`git rev-parse HEAD` 等于批准 SHA；`git merge-base --is-ancestor 200e676 HEAD` 成功；`git log --oneline 200e676..HEAD` 仅有公开候选提交，无私有开发提交；`git log --format='%ae' -1` 为公开 GitHub noreply/已批准身份。
- [ ] 校验 tarball：`Get-FileHash -Algorithm SHA256 release/4.2.0/dsh-whale-soulheart-4.2.0.tgz` = `6cc73bc3…`；`npm pack --dry-run --json` 清单为 159 files，实际 SHA 一致。
- [ ] 最后一遍脱敏/隐私扫描零未豁免命中（`run` 记录见 Privacy Redaction Report）；`.git` 中不包含私有开发分支提交（仅公开 main 历史 + 本提交）。
- [ ] 明确本轮仍不授权的事项和允许的渠道；没有授权就停在本 Gate。

## 2. 渠道顺序与每步核验

### 2.1 GitHub 仓库 main（首先）

- [ ] 获准后只推送 `release/4.2.0-public-candidate`（建议推为同名远端分支/PR，或按批准方式 fast-forward 合并 main）。**禁止推送 `feature/4.2.0-a-routines`，禁止 force push，禁止改写远端历史。**
- [ ] 确认 main 最终 commit/tree；确认主文档 README、CHANGELOG、4.2 Release Notes、用户指南、A–H 状态、release 报告、脱敏后的 docs/evidence 在 remote 上可访问。
- [ ] 运行/等待 `.github/workflows/release-readiness-ci.yml`：Linux 与 Windows 两任务都必须实际检出完整 SHA、Node 22.16.0、`npm ci`、`npm test`、`npm run check` 全通过；保存真实 CI 日志与 URL。**CI 未绿不得进入下一步。**
- [ ] 验证公开仓库中不含 `Soulheart-4.2.0-private-backup-20261224`、原始开发分支、raw evidence。

### 2.2 npm（版本不可复用，建议第二步）

- [ ] 发布前只读确认 `npm view dsh-whale-soulheart@4.2.0` 仍 404、latest 4.1.0。
- [ ] 在批准的凭据环境执行 `npm publish release/4.2.0/dsh-whale-soulheart-4.2.0.tgz --tag latest`（**仅为清单文本，未执行**）；日志不得出现 token/`.npmrc`/OTP。
- [ ] 读回：`npm view dsh-whale-soulheart@4.2.0 version license repository engines dist.tarball dist.integrity`；`npm dist-tag ls` latest=4.2.0；从 registry 下载的 tarball SHA-256 与 `6cc73bc3…` 一致。
- [ ] 失败按四渠道方案的 npm 规则：先查询是否已发布；已存在就不重发同版本；未发布才修复后重试；错误则申请负责人批准 4.2.1，不擅自 unpublish。

### 2.3 GitHub Release + Tag（第三步）

- [ ] 在已核验的 main commit 创建 Tag `v4.2.0`（负责人批准后；不得指向 feature 分支）。
- [ ] 创建正式 GitHub Release（非 draft/prerelease），正文使用中英 Release Notes（`docs/4.2/4.2.0-release-notes*.md`），附上 `dsh-whale-soulheart-4.2.0.tgz` 与 `SHA256SUMS.txt`。
- [ ] 读回：tag target SHA = main；Release 版本/标题/链接正确；下载资产 SHA-256 = `6cc73bc3…`；不附加 raw evidence 或私有备份。
- [ ] 如 npm 步骤失败而 Release 未创建：不阻止停止；如已创建错误 Release/资产，按四渠道方案修复，不重打同名包。

### 2.4 GitHub Wiki（最后）

- [ ] 只有 main 上 4.2 文档与 Release 已可访问后，才发布 `wiki-preview/`（内容即 4.2 Wiki 预览，8 页；记录来自 `478e565…` 的已审内容）。
- [ ] 走正常 Wiki 提交（基于 `5ef7e20…`），不强推；确认 Home、Sidebar、4.2 安装升级页、A 心跳页、状态边界页可访问。
- [ ] 核对 Wiki → main README/Release Notes/用户指南的链接全部可用；标题/版本与 Release 一致；不出现“4.2 已发布”之前的状态提前声张或旧“心跳只读”结论。
- [ ] Wiki 为可逆渠道；若失败回滚 Wiki 到 5ef7e20 或按负责人批准修复，不影响 npm/tag。

## 3. 发布后集中读回（四渠道一致性）

- [ ] GitHub 仓库 main HEAD/tree = 批准公开候选树。
- [ ] GitHub Release tag target = main；Release asset SHA = 本包 SHA。
- [ ] npm 4.2.0 可查、latest=4.2.0，registry tarball SHA 与本包一致；`license=MIT`、repository/engines 正确。
- [ ] Wiki 页面已更新，版本/安装指令/文档链接与 main 一致。
- [ ] 插件运行时/readiness 报告 4.2.0（在隔离真实 DSH 安装确认，或复用本轮证据）。
- [ ] README、CHANGELOG、Release Notes、用户指南、Wiki 都写明 4.2.0 正式状态，4.1.1 未单独发布；4.3 仍为规划。
- [ ] 保存四渠道 URL、版本、commit、SHA-256、CI 链接与成功/失败状态，回传负责人。

## 4. 禁止事项 / 异常原则

- 不推送/合并 `feature/4.2.0-a-routines` 到公开渠道；不 force push；不重写远端历史；不重建已发布 tag。
- 不把私有备份、raw 原始树、开发历史 bundle 上传到任何公开渠道。
- npm 同版本不可重发；无法回滚时等负责人决定 4.2.1 补丁；不擅自 unpublish 或替换 tag。
- 任一渠道失败时先停后续渠道，记录清楚“已成功/未成功/未知”，以只读 `npm view`/GitHub 读回为准，不靠重复操作猜测。
- 执行前所有 `[ ]` 为待执行；负责人已授权，按四渠道顺序执行并逐步读回。
