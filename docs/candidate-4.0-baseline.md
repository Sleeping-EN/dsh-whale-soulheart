# Candidate 4.0 — 审查、测试与验证的版本基线

> 记录日期：2026-12-19  
> 本文件不重写历史，只说明各提交分别证明了什么。

## 第四轮最终验收基线（当前）

| 项 | 值 |
| --- | --- |
| 目标候选 | Soulheart Candidate 4.0.0（尚未发布，无 v4.0.0 标签；npm latest 仍 3.4.0） |
| 第四轮代码/测试 commit | **`9bb1223fe191ee79c841338ae021051a758e3dea`** |
| 验证副本 | 从 `9bb1223` 复制，无 `.git`/无 `node_modules`；先测离线 Ajv，再 `npm ci` 后连续 10 轮 `npm test` |
| 当前测试结果 | 92 项通过、0 失败、0 跳过、0 取消；10/10 轮 exit 0；55 例 Schema 0 差异；真实 DSH 0.3.0-rc.4 隔离验收见报告 |
| 第四轮报告 | [Candidate 4.0.0 最终验收报告](candidate-4.0.0-final-acceptance.md)、[第四轮证据](evidence/round-4-final-acceptance/README.md) |
| 第四轮文档/证据提交 | 紧随 `9bb1223` 的 docs-only commit（最终 ZIP/tarball 哈希见交付回执） |

第四轮没有改变核心写入设计；新增 4 进程竞争、备份失败、磁盘写入失败测试，版本元数据升为 4.0.0，`engines.dsh` 收紧为 `0.3.0-rc.4`，修复 `check-docs` 对 npm files 排除规则的支持，并完成隔离真实 DSH 环境验收。Phase 0 仍 0/4；**暂不建议直接发布 4.0.0**。

## 第三轮收尾基线（历史）

| 项 | 值 |
| --- | --- |
| 第三轮起始 HEAD | `6787cc1c507cae8a84555d0fb1729e2169645094`（干净） |
| 第三轮代码/测试 commit | **`c27ce5c93efe5ac1f9c401df004b30e004c4834e`** |
| 验证副本 | 从 `c27ce5c` 复制，无 `.git`/无 `node_modules`；先测离线 Ajv，再 `npm ci` 后连续 10 轮 `npm test` |
| 当前测试结果 | 89 项通过、0 失败、0 跳过、0 取消；10/10 轮 exit 0；55 例 Schema 0 差异 |
| 第三轮报告 | [收尾报告](candidate-4.0-round3-finalization.md)、[并发测试报告](candidate-4.0-round3-concurrency-report.md)、[证据索引](evidence/round-3-finalization/README.md) |
| 本轮文档/证据提交 | 紧随 `c27ce5c` 的 docs-only commit（最终 ZIP 目标与 SHA 见 `ROUND-3-RECEIPT.md` 与最终回复） |

第三轮只增加并发锁与验证文档；`src/` 运行时由 `c27ce5c` 固定。Phase 0 仍 0/4；未发布。

## 第二轮整改基线（历史）

| 项 | 值 |
| --- | --- |
| 第二轮起始 HEAD | `839cf737d37ce201e48e5a17c1739542b85a946d`（干净） |
| 第二轮代码/测试 commit | **`27f3e3e9afcb438a8fc9323cfcff9366b5350fc1`** |
| 第二轮测试环境 | 从 `27f3e3e` 复制出的干净副本（无 `.git`/无 `node_modules`），再分别测试 fallback 与 `npm ci` 后路径 |
| 自动化测试结果 | 86 项通过、0 失败、0 跳过（两段均同）；Schema 55 例 0 差异 |
| 本轮新证据 | [clean-environment evidence](evidence/round-2-remediation/README.md)、[第二轮整改报告](candidate-4.0-review-remediation-2.md)、[RPC 威胁模型](candidate-4.0-rpc-threat-model.md) |
| 后续文档/证据提交 | 包含本段及日志的提交；最终 ZIP 目标和 SHA 见随包 `ROUND-2-RECEIPT.md` 与最终回复 |

第二轮以 `27f3e3e` 为代码/测试结论的 commit。后续新增的日志、回执和文档不改变运行时文件；
若再改代码，必须重新跑对应测试并记录新 commit。第二轮没有发布，也没有开放 Phase 0。

## 本轮起点（P0 检查）

| 项 | 值 |
| --- | --- |
| 分支 | `main` |
| 起始 HEAD | `68c9622dea4bb48b2cd3d567ab8380a171014efd` |
| 起始工作树 | 干净（`git status --porcelain` 空） |
| v4 标签 | 无 |
| `package.json` 版本 | `3.4.0` |
| npm `latest`（本日前核对） | `3.4.0` |
| 上一轮已记录的测试 | 61 项；23 Markdown / 189 链接 / 13 JSON（docs-only 提交 `68c9622` 之后） |

## 提交关系（不是互相矛盾的时间点）

| 提交 | 作用 | 应怎样引用 |
| --- | --- | --- |
| `4c72fc6` | 3.4.0 最后公开版本 | 已发布基线；不是当前候选 |
| `a811e54` → `1b633c4` → `31790cf` | Candidate 4.0 初版协议/数据源/迁移 UI；扩展 CLI；模块清单验证与 fresh profile 验证 | 候选基础；旧的真实 UI 临时夹具验证发生在这一阶段，**不证明**后续修复后的全部代码 |
| `d6c8674` | 上轮内部只读审查（覆盖到 `31790cf`）后的修复：严格时间、缺失恢复、写后哈希、settings 等 | 审查修复提交；**不是**本轮 Ajv/并发/RPC 改动 |
| `9e5dbf9`、`68c9622` | 审查请求包、Phase 0 边界、尾随空格清理 | 文档提交，不改变运行时代码 |
| **`7652814`** | 本轮 P1–P3 代码基线：Ajv 交叉验证、替换前复检、RPC 输入收紧、相关测试 | **本轮安全/协议验证对应的代码提交** |

### 本轮验证对应

- **自动化测试**：对 `7652814` 以及其后的测试/文档补充运行；最终数量与命令见验证记录。纯测试/文档补充不改变运行时文件。没有改写 `7652814` 的历史。
- **开发者真实 UI 实测**：在本轮使用 `7652814` 干净复制出的插件，在独立 `DSH_HOME` / fresh-clean Web profile 中执行；因此报告的 UI 结论对应 `7652814` 的运行时。测试夹具与隔离 Host 已清理/停止，desktop profile 未改。
- **上轮 fresh profile 验证**：对应 `31790cf` 运行时，不能标成 `7652814`；本轮重新跑了当前基线的无文件启动、初始化、重启、禁用/重启用与旧数据迁移。
- **Lumen 独立审查**：尚未进行。内部只读审查对应的范围仍是 `4c72fc6..31790cf`，修复在 `d6c8674`；不能把本轮自测写成独立审查。

## 文档对应关系

- [Candidate 4.0 验证记录](candidate-4.0-verification.md)：历史汇总与持续更新入口。
- [Schema 一致性报告](candidate-4.0-schema-consistency.md)：对应 `7652814`。
- [并发写入与 RPC 安全边界](candidate-4.0-write-and-rpc-boundary.md)：对应 `7652814`。
- [Phase 0 状态报告](candidate-4.0-phase0-status.md)：对应 `7652814`。
- [4.0.0 发布前流程验证](candidate-4.0-release-verification.md)：对应当前 `7652814` 代码基线的开发者实测 + 自动化。
- [独立审查请求包](candidate-4.0-review-brief.md)：已更新到当前代码基线，等待 Lumen。

## 未解决的历史差异

- 旧验证记录曾写“候选提交 `a811e54` 起”，这是起点说明；具体结论以对应测试/提交 SHA 为准。本文件不把起点改写成终点。
- 旧 fresh 验证只到 `31790cf`，因此本轮没有复用其作为当前代码基线证据，而是重新实测。
- 本轮后续若有纯文档提交，哈希会在最终对话/提交历史给出；运行时验证 SHA 仍是 `7652814`。
