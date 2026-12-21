# Soulheart 文档导航

**最新正式发布：4.0.3（2026-12-20，Windows state-lock / CI 稳定性维护；功能基线 4.0.0）** — [GitHub Release](https://github.com/Sleeping-EN/dsh-whale-soulheart/releases/tag/v4.0.3) · [npm](https://www.npmjs.com/package/dsh-whale-soulheart/v/4.0.3) · [README](../README.md) · [CHANGELOG](../CHANGELOG.md)。4.0.2 是上一安全维护补丁。**v4.1 正在开发（产品化与零门槛体验，未发布）**；v4.2 才是更广泛记忆生态的概括方向。见 [Roadmap](../ROADMAP.md)。

## 新读者阅读顺序

建议按以下顺序阅读：

1. 阅读 [项目 README](../README.md)，了解 4.0.3 当前版本的双模式与明确未实现的功能边界。
2. 想不安装 DSH 就使用：读 [Document Mode](document-mode.md)；想用 DSH 插件：从 [4.0 架构与边界](candidate-4.0-architecture.md) 和 [Final Release Gate 报告](candidate-4.0.0-final-release-gate.md) 开始。
3. 查看 [A–H 模块状态](a-h-module-status.md)，不要把协议字段当作已实现模块。
4. 当前 4.1 开发方向见 [Roadmap](../ROADMAP.md) 与 README；`docs/4.1/` 的早期产品化任务、用户旅程与验收输入可继续使用；当前实现/验证范围见 [4.1 实现状态快照](4.1/4.1-implementation-status.md)。下列 `v4.1-*.md` 是早期的多 Provider 记忆生态设计稿，保留为 **4.2 方向输入**（不是当前 4.1 范围、均未实现）：[现状分析](v4.1-memory-analysis.md)、[Adapter 架构](v4.1-adapter-architecture.md)、[接口与版本兼容](v4.1-interface-contract.md)、[权限安全](v4.1-permission-security.md)、[测试与实施阶段](v4.1-testing-plan.md)、[作者自审](v4.1-self-review.md)、[未决问题](v4.1-open-questions.md)。

旧版 3.x 文档协议指南（[modules](modules.md)、[getting-started](getting-started.md)、[heartbeat-prompt](heartbeat-prompt.md)、[walkthrough](walkthrough.md)）仅作为历史资料保留；描述的不是 4.0.x 插件运行时功能，也不是 v4.1 承诺。

## 全部文档

| 文档 | 适用读者 | 内容 |
| --- | --- | --- |
| [Roadmap](../ROADMAP.md) | 所有人 | 4.1 产品化当前方向；旧 4.2 多 Provider 研究稿保留并标为历史输入（未实现） |
| [历史 4.2 方向：当前记忆接口与依赖分析](v4.1-memory-analysis.md) | 审查者、实现者 | 4.0.0 记忆代码审计、dsh-memory-engine@1.0.0 接口与全部依赖点（4.2输入） |
| [历史 4.2 方向：多 Provider Adapter 架构](v4.1-adapter-architecture.md) | 设计者、实现者 | Soulheart Memory Core、Provider Interface、Adapter 与多 Provider 共存（旧v4.1草稿，4.2输入） |
| [接口与版本兼容](v4.1-interface-contract.md) | 设计者、实现者 | 操作/能力状态、副作用、错误、版本握手与 dsh-memory-engine 映射（提议） |
| [权限与数据安全](v4.1-permission-security.md) | 设计者、审查者 | 五类权限、风险表、外部插件自动化与绕过边界（分析） |
| [测试与实施阶段](v4.1-testing-plan.md) | 实现者、审查者 | 假 Provider、自有 Core、dsh-memory-engine 适配与后续阶段测试建议 |
| [作者自审](v4.1-self-review.md) | 审查者、维护者 | 自审结论、关键事实纠正、风险表、已修文档问题与未验证边界（非独立审查） |
| [v4.1 Open Questions](v4.1-open-questions.md) | 设计者、审查者 | 实现前必须决定的范围、信任、权限、身份、兼容性与失败语义问题（未决） |
| [4.1 Agent 安装与启用流程](4.1/4.1-agent-installation.md) | 用户、审查者 | P0-1：检查→解释→授权→官方 plugin_manager 安装→实际 readiness 验证；干净环境试点结果与限制 |
| [4.1 审查后续问题清单](4.1/4.1-follow-up-issues.md) | 审查者、实现者 | F-01 历史损坏检测（已解决）、F-02 隐私残余决定已记录（R1=A、R2=A、R3 接受边界）、F-03 DSH 版本兼容判断（已解决） |
| [4.1 变更历史隐私与留存策略](4.1/4.1-history-privacy-policy.md) | 用户、审查者 | 本地历史存什么、30天/100条上限、清除/隔离控制与剩余隐私缺口 |
| [4.1 发布前就绪自审（NOT READY）](4.1/4.1-release-readiness-assessment-2026-12-20.md) | 审查者、策划者 | 作者自审：A–F 当前状态、发布 blockers、必须完成的发布前置；不是发布批准 |
| [4.1.0 范围决定（确认）](4.1/4.1-scope-decision.md) | 策划者、审查者 | 晟恩确认：4.1.0 目标、4.1.x 路线、4.2.0 memory 范围；Memory Core/Bridge 非 4.1.0 前置 |
| [4.1.0 候选验收与安全矩阵](4.1/4.1-rc1-acceptance-matrix.md) | 审查者、策划者 | P0-1…P0-5 逐项状态、证据、未验证项；作者证据，不是独立验收 |
| [4.1.0 独立普通用户测试套件](4.1/4.1-independent-user-test-kit.md) | 测试执行者、策划者 | 无提示任务卡与观察模板；**NOT RUN / BLOCKED**（没有独立测试者，不得用开发者模拟代替） |
| [F-02 隐私残余风险决定简报](4.1/4.1-f02-residual-risk-decision.md) | 晟恩、审查者 | 已决定：R1=A、R2=A、R3 接受边界；这些是接受残余风险，不是发布批准 |
| [独立普通用户测试第一轮结果](4.1/4.1-independent-user-test-round1-2026-12-21.md) | 审查者、策划者 | 第一轮真实普通用户结果：PARTIAL 未通过；安装 URL、审批策略、Document Mode 可发现性、导入新路径等问题 |
| [4.0.3 Windows CI 稳定性维护](https://github.com/Sleeping-EN/dsh-whale-soulheart/releases/tag/v4.0.3) | 所有人 | 已发布的 Windows state-lock realpath / rename EPERM 修复与回归测试；无 4.1 新功能 |
| [4.0.0 正式 Release](https://github.com/Sleeping-EN/dsh-whale-soulheart/releases/tag/v4.0.0) | 所有人 | 正式发布说明、下载与已披露边界 |
| [4.0.1 文案修复补丁](https://github.com/Sleeping-EN/dsh-whale-soulheart/releases/tag/v4.0.1) | 所有人 | 插件详情页/locale/Client 头部/包内 README 文案修复；无运行逻辑变更 |
| [4.0.2 安全维护版本](https://github.com/Sleeping-EN/dsh-whale-soulheart/releases/tag/v4.0.2) | 所有人 | 已发布的备份恢复回滚、quarantine 并发保护与回读验证；无 4.1 新功能 |
| [插件原型说明](prototype.md) | 想安装原型的人 | 3.4.0 原型的安装、运行截图、测试命令与边界 |
| [Phase 1.5 报告](phase-1.5.md) | 维护者、实现者 | 真实状态读取、心跳查询、生命周期、验收结果与待决定事项 |
| [Candidate 4.0.0 最终验收报告](candidate-4.0.0-final-acceptance.md) | 维护者、审查者、策划者 | 16 节逐项状态、真实 DSH 环境、92 项自动化、包检查、未测项与暂缓发布建议 |
| [Release Readiness 报告](candidate-4.0.0-release-readiness.md) | 维护者、审查者、策划者 | 第五轮 junction 修复前后、Electron 主窗口、Document Mode CLI、A–H、署名、最终 NOT READY |
| [Final Release Gate 报告](candidate-4.0.0-final-release-gate.md) | 维护者、审查者、策划者 | 第6轮 P0 修复、Linux/Windows CI、Electron 复验、最终 READY（提交晟恩批准） |
| [第6轮阻断项修复证据](evidence/round-6-final-blockers/README.md) | 维护者、审查者 | 修复前后 GitHub Actions 日志、Electron 复验截图、CI 运行信息 |
| [第五轮发布准备证据](evidence/round-5-release-readiness/README.md) | 维护者、审查者 | 修复前后 junction 探针、Electron 桌面截图/会话、最终日志与总结 |
| [第四轮最终验收证据](evidence/round-4-final-acceptance/README.md) | 维护者、审查者 | 最终日志、10 轮摘要、17 张真实 UI 截图、junction 反例与人工会话记录 |
| [Document Mode 独立使用](document-mode.md) | 用户、维护者 | 无 DSH 的 read/init/set/import/export CLI、Schema 校验、用户规则与边界 |
| [Credits / 作者与致谢](credits.md) | 所有人 | 统一正式署名、Lumen 的审查角色边界与大肥鱼非正式头衔 |
| [A–H 模块状态](a-h-module-status.md) | 用户、维护者 | 准确区分部分实现、仅协议定义、等待 Phase 0；不把 UI 卡片当完整业务 |
| [Soulheart 4.0 架构设计](candidate-4.0-architecture.md) | 维护者、实现者 | 4.0.x（4.0.0 首发，4.0.3 当前维护）的双模式、协议边界、数据源、兼容迁移与 Phase 0 门槛 |
| [Soulheart 4.0 验证记录](candidate-4.0-verification.md) | 维护者、实现者 | 4.0 历史验证：测试、真实 UI 临时夹具验证、逐项状态与风险 |
| [Candidate 4.0 独立审查请求](candidate-4.0-review-brief.md) | 独立审查者、维护者 | 待 Lumen 审查的范围、证据、问题与边界（尚未审查） |
| [Candidate 4.0 版本基线](candidate-4.0-baseline.md) | 审查者、维护者 | 分支/HEAD、各提交分别对应哪些测试与实测、历史关系 |
| [第二轮独立审查整改报告](candidate-4.0-review-remediation-2.md) | 审查者、维护者 | 可复现性修复、Ajv 回退、并发反例、P0–P5 状态与限制 |
| [RPC 威胁模型与授权决定](candidate-4.0-rpc-threat-model.md) | 审查者、维护者 | A/B/C 方案比较、八问回答、DSH owner 边界与路径风险 |
| [第二轮整改证据日志](evidence/round-2-remediation/README.md) | 审查者、维护者 | 复现失败、无依赖通过、npm ci 全通过的命令输出/退出码与 Schema JSON |
| [第三轮收尾与发布门槛报告](candidate-4.0-round3-finalization.md) | 审查者、维护者 | 并发测试修正、Windows 命名管道锁方案 A、10 轮验证与仍存风险 |
| [第三轮并发测试报告](candidate-4.0-round3-concurrency-report.md) | 实现者、审查者 | 执行顺序、各进程返回、备份断言、崩溃/超时与残余风险 |
| [第三轮验证证据](evidence/round-3-finalization/README.md) | 审查者、维护者 | 环境、无依赖/在线 Ajv 日志、npm ci、10 轮完整输出、退出码 |
| [Protocol / Schema 一致性报告](candidate-4.0-schema-consistency.md) | 实现者、审查者 | Ajv 交叉验证方法、修复差异、支持范围与限制 |
| [并发写入与 RPC 安全边界](candidate-4.0-write-and-rpc-boundary.md) | 实现者、审查者 | revision、替换前复检、残留窗口、全部 RPC 路径能力与认证边界 |
| [Phase 0 状态报告](candidate-4.0-phase0-status.md) | 维护者、产品负责人 | 四项门槛的设计/实现/测试/验收证据；当前均未通过 |
| [4.0.0 发布前流程验证](candidate-4.0-release-verification.md) | 维护者、审查者 | 新用户、旧用户、双模式、生命周期的开发者实测与自动化矩阵 |
| [4.0.1 作者署名规划](4.0.1-author-credits-plan.md) | 作者、维护者 | 正式署名、Rice Bowl / Chief Whale Officer 趣味头衔与待确认稿（未实施） |
| [Soulheart Protocol](../protocol/README.md) | 使用者、实现者 | 独立于插件的共享 Schema、A–H 模块定义与自定义扩展规范 |
| [开始使用](getting-started.md) | 新使用者 | 环境准备、配置流程、试运行、回滚与常见问题 |
| [模块清单](modules.md) | 新使用者、定制者 | A–H 模块的职责、字段、依赖，以及仅询问必要参数的方法 |
| [rhythm.json 字段](rhythm-json.md) | 使用者、实现者 | 状态文件字段、跨午夜规则、日期与隐私 |
| [心跳提示词模板](heartbeat-prompt.md) | 自行配置者 | 可复制模板、占位符、裁剪方式与格式说明 |
| [一天闭环演练](walkthrough.md) | 想快速理解的人 | 隔离、手动触发的示例与状态快照 |
| [上下文保护](context-protection.md) | 长期使用者 | DSH 默认压缩机制、50% / 70% / 90% 提醒、示例脚本与边界 |
| [版本规则](versioning.md) | 使用者、贡献者 | SemVer、自 3.1.0 起的版本策略与历史版本处理 |
| [插件化实施评估报告](plugin-assessment.md) | 维护者、实现者 | 当前仓库审查、DSH 插件机制、Dashboard 可行性、风险、阶段计划与验收标准 |
| [Phase 0 决策记录](plugin-phase0-decisions.md) | 维护者、实现者 | 心跳续期、作用域隔离与停用语义的方向、探针计划与放行条件（进行中） |
| [路线图](../ROADMAP.md) | 使用者、贡献者 | 下一阶段：DSH 插件 MVP 的范围、验收标准与后续方向 |
| [更新日志](../CHANGELOG.md) | 所有读者 | 已发布版本的变更与 Candidate 4.0 的未发布进展 |
| [参与贡献](../CONTRIBUTING.md) | 反馈者、文档贡献者 | Issue、Pull Request、隐私要求与文案原则 |
| [发布清单](publishing.md) | 维护者 | 发布新版本、推送标签与创建 GitHub Release 的步骤 |

## 示例

- [examples/rhythm.json](../examples/rhythm.json)：完全去个人化的状态文件示例。
- [examples/context-watch.cjs](../examples/context-watch.cjs)：读取会话投影缓存并计算上下文压力的示例脚本。

示例仅用于说明格式或算法。请勿将真实的心情、梦境、纪念日或任务 id 写入公开仓库。
