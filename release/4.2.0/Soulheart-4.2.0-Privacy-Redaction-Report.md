# Soulheart 4.2.0 公开候选隐私脱敏报告

> **发布后注记（2026-12-24）**：本报告中的 `f18e8782…` 是脱敏完成、状态文案更新前的候选包。正式发布包在 README/CHANGELOG/Release Notes/用户指南状态文案和发布一致性断言更新后重新打包为 **SHA-256 `6cc73bc3…`**（1,813,830 bytes，159 files）；45 文件 runtime digest 仍 `89ccb215…`，扫描仍只有 4 个 UI 示例占位与 2 个公共归属邮箱。最终数字见 `build-info.json` 与 `SHA256SUMS.txt`。

日期：2026-12-24 · 状态：**公开候选本地提交已准备；未推送** · 公开候选分支：`release/4.2.0-public-candidate`（父提交为公开 main `200e676e710d6b687ead67c44de9fc33656f880a`）

## 1. 结论

- 以公开 main 为基线，叠加一次干净的发布提交；**没有把 `feature/4.2.0-a-routines` 的私有开发历史并入公开候选**，也没有重写/强推任何远端历史。
- 原始开发历史与测试证据已保存在仓库外的**私有备份**：完整 `dev-history.bundle`、`raw-tree-ba8f3de.tar`、原始 `docs/evidence`（361 files）、原始 `release/4.2.0`（39 files）与交接材料/日志；备份自带 `SHA256SUMS.txt`。
- 对原开发树 `ba8f3de` 的 605 个受跟踪文件做全树扫描：主要隐私为本地 Windows 用户目录、个人账号名、本地工作区路径。对 `docs/`、`maintenance/`、`release/`（含 `docs/evidence`、`release/.../logs`）中 **71 个文本文件**做占位替换；**71 个运行时文件与已验收树字节一致**。
- 脱敏后全树扫描：**没有未豁免的私人用户名、用户目录、手机号、私钥/令牌/凭据**。仅剩允许项：UI 的 4 处 Windows 用户目录示例占位，以及 2 个公共 OSS/GitHub 归属邮箱。
- 脱敏后重新 `npm pack`：仍为 **SHA-256 `f18e8782d8dd1ad5d690482b02ab8fa98b9dbb5232f02043230c9b2c880dc2ae`**、1,814,059 bytes、159 files、解包 3,011,706 bytes；**与已验收包完全一致**（脱敏只涉及包外文档/证据/日志；打包内文档此前已清理）。
- 121 个 JSON 文件在脱敏后全部可 `JSON.parse`；未改写二进制资产。所有临时 DSH home 仍由运行器清理；未使用真实用户数据。
- 原始证据 `raw` 副本不含公开分支；公开候选只包含脱敏后的副本。详细脱敏统计与前后扫描在 `logs/redaction-stats.json`、`logs/privacy-scan-before.json`、`logs/privacy-scan-after.json`。

## 2. 扫描范围与处理策略

- 扫描对象：`git ls-files` 的 605 个文件（docs、maintenance、release、logs、evidence、代码、配置、协议、vendor 等）；文本类逐行扫描，二进制文件另做原始字节关键词搜索。
- 扫描项：Windows/Unix 用户目录路径及 JSON/URL 转义形式、本地账号名、本地工作区目录标记、邮箱、中国手机号、OpenAI/GitHub/AWS/Google 令牌样式、私钥 PEM、凭据赋值。
- 替换只应用于 **非运行时代码的文本**；不更改源码、`client.js`、`package.json`、锁文件、`cordis.patch.yml`、协议/locale、scripts 等运行时或打包逻辑文件。
- 替换规则：本地 workspace/soulheart 绝对路径 → `<REPOSITORY>`；workspace 根 → `<WORKSPACE>`；其他本机用户目录 → `<USER_HOME>`；孤立工作区标记 → `<workspace-dir>`；个人账号剩余的文本 → `<local-user>`；测试者 ID → `<tester-id>`。
- 未替换：UI 自带的 Windows 用户目录示例占位符（`src/client/index.js` 与生成的 `client.js`，共 4 处，它是用户可见的路径格式示例，不是实际路径）；公共提交身份邮箱（GitHub noreply，在维护记录里）与 vendor Ajv 许可证中的开源作者邮箱（为满足许可证署名应保留）。

## 3. 替换统计（脱敏前 → 脱敏后）

脱敏前扫描（原树 `ba8f3de`，605 个受跟踪文件）的关键计数：

| 模式 | 命中 |
| --- | ---: |
| Windows 用户目录（含转义、占位、CI runner） | 274 |
| Unix 用户目录 | 55 |
| 本地账号名 | 266 |
| 本地工作区目录标记 | 221 |
| 邮箱 | 2（均为允许项） |
| 手机 / 密钥 / 私钥 / 凭据赋值 | 0 |

实际替换（`logs/redaction-stats.json`）共修改 **71 个文件**：`docs/evidence` 63、`maintenance` 3、`release/4.2.0` 5。替换次数：

| 规则 | 次数 |
| --- | ---: |
| 仓库绝对路径 → `<REPOSITORY>` | 201 |
| workspace 根路径 → `<WORKSPACE>` | 13 |
| 用户目录 → `<USER_HOME>`（Windows + Unix） | 62 |
| 孤立工作区目录标记 → `<workspace-dir>` | 7 |
| 剩余本地账号名 → `<local-user>` | 0（已随路径替换清空） |
| 测试者 ID 替换 | 0（候选树已无命中） |

**脱敏后**全树扫描（摘要见 `logs/privacy-scan-after.json`）仅剩：Windows 用户目录示例占位 4（全部来自运行时 UI）、公共邮箱 2（GitHub noreply 提交归属 + Ajv 许可证作者）；个人账号名/本地工作区/Unix 用户目录/手机/令牌/私钥/凭据赋值均为 **0**。另做全文件原始字节（含图片等二进制）搜索，实际账号名/本地路径关键词命中 **0**。

## 4. 运行时一致性与包验证

- 脱敏前后对比 71 个运行时文件（`src/**`、`client.js`、`package.json`、`package-lock.json`、`cordis.patch.yml`、`protocol/**`、`locale/**`、`scripts/**`）**71/71 字节相同**（对比 `ba8f3de` 的 Git blob）；也等价于已验收的 `9c4f7cc` 运行时。
- 脱敏后在公开候选工作树 `npm pack` 得到同一个 SHA-256 `f18e8782…`、同大小/文件数；因此已验收的 275/275、clean-copy 和真实 DSH 安装/升级/回退证据仍对应同一 npm 包。包内没有 `docs/evidence`、`maintenance`、`release`，这些目录的脱敏不会改变包哈希。
- 121 个 JSON 文件全部解析成功；脱敏未破坏 JSON 转义；Markdown 代码块/文本仅是占位替换。重新运行检查见后续最终操作日志。

## 5. 历史隔离与私有原件

- 公开候选的父提交是公开 main `200e676…`，只有一次发布准备 clean 提交；没有 feature 分支的私有 commit 作为祖先，不携带原始 `docs/evidence` 历史。未执行任何远端 push/force-push。
- 私有备份位于仓库外独立目录 `Soulheart-4.2.0-private-backup-20261224/`（交付回执指向的相对位置，不在公开分支内）：`dev-history.bundle`（已用 `git bundle verify` 校验为 complete history）、`raw-tree-ba8f3de.tar`（原始完整树）、`raw-evidence/`（361 files）、`raw-release/`（39 files）、`handoffs/`。`SHA256SUMS.txt` 记录 bundle/原始树等哈希。
- 原始证据原件保留本地；不把它、也不把私有开发分支提交给公开仓库。公开候选的内容以此树和本报告为准。

## 6. 残余事项

- 本报告的扫描是模式扫描 + 人工复核公开类误报（占位/许可邮箱）；不宣称能识别任意形态的未知个人数据。未发现密钥/手机/真实会话；未做真实用户数据测试。
- 远端 Linux/Windows CI 与正式发布授权仍未完成/未给；需按负责人批准的最终发布操作清单执行。
- `feature/4.2.0-a-routines` 私有分支仍保留在本地；不得把它合并/推送到公开 main。公开候选只来自本 clean 分支。
