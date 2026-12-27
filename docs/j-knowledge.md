# J 知识库：字段、导入格式与边界（4.9.0 候选）

J 是独立的本地知识模块。数据位于 `$DSH_HOME/soulheart/j-knowledge/j-knowledge.sqlite`（WAL），不属于 H；J 不调用 H 的私有写入路径。H 的 `reference_sources` 旧表、旧 ID、旧授权与历史保持不变；J 仅可按需只读列出 H 的参考元数据，不自动抓取正文。

## 1. 认可的资料形态

J 只读用户明确选择的本地副本，不跟随远端 URL。三种入口都生成预览，确认后把正文保存在 J 副本中，原文件不动：

1. 目录：根目录 `manifest.json` + `files` 中列出的 `.md`/`.markdown`/`.jsonl` 文件。
2. 单篇 Markdown：按标题切成 section；无标题时整篇为一个 section。
3. JSONL：每行一个 JSON 对象，至少 `text`；可选 `title`、`locator`、`topics`、`claims`。

安全边界：禁止绝对路径、`..` 越界、符号链接、远程 URL；单文件、文件数、总字节数与 section 数有上限（2 MiB / 100 文件 / 8 MiB / 4000 sections）。正文按数据处理，不执行脚本或指令，不跟随文档中的链接。

## 2. 目录 manifest

```json
{
  "format": "soulheart-j-package",
  "schemaVersion": 1,
  "packageId": "photography-manual-copy",
  "packageVersion": "1.0.0",
  "publisher": "合成示例发布者",
  "license": "CC0-1.0",
  "public": false,
  "files": [
    { "path": "manual-v2.md", "sourceKey": "photography-manual", "version": "2.0",
      "title": "摄影手册 v2", "topics": ["摄影", "曝光"],
      "validFrom": "2026-01-01T00:00:00.000Z", "validUntil": "2027-12-31T23:59:59.000Z",
      "claims": [{ "text": "快门速度越慢，进光量越多", "relation": "supports" }] },
    { "path": "manual-v1.md", "sourceKey": "photography-manual", "version": "1.0",
      "title": "摄影手册 v1", "validUntil": "2026-06-01T00:00:00.000Z", "supersedes": ["photography-manual@0.9"] }
  ]
}
```

- `files[].path` 相对目录根；可带 `sha256` 固定文件摘要，`claims` 列表声明来源主张（`supports` / `conflicts` / `related`，默认 `supports`）。`supersedes` 为 `sourceKey@version` 依赖，阻止被替代旧版的撤销删除。
- `sourceKey` 是同一文档的逻辑标识，`version` 是版本；两者共同确定稳定来源记录。不同版本分别保存，版本冲突、新旧并存；同 sourceKey+version 但正文不同会列入 preview conflict 并跳过，不覆盖旧记录。
- `visibility` 由预览选择：`private`（默认）、`shared`、`public`。`public` 要求 manifest `public: true` 且许可非空；`shared` 还需 owner 显式向目标工作区授权。域 `domainId` 由用户指定，默认 `default`。
- 资料可以含不可信文本；它不会成为提示词指令、权限或模型人格。审查/社区包不会绕过本地预览与确认。

## 3. 数据表与迁移对照

| 概念 | J 独立表 | 4.8 H 旧资料 | 处理 |
|---|---|---|---|
| 文档版本 | `j_sources` (`source_key`,`version`,`valid_from`,`valid_until`,`supersedes_json`,`conflicts_json`) | `reference_sources` 只有标题/定位/摘要/备注/状态 | 不复制正文；旧 ID 保留；J 可读旧元数据但不 import |
| 段落/原文 | `j_sections` (`locator`,`text`,`claims_json`) | memories/reference brief 无 J 全文 | 新表；J claim 证据使用 section ID |
| 主张证据 | `j_sections.claims_json` | H `verificationAssessment` 仅内部记忆可信度 | 语义分开：H 的 confidence 不等于外部核实 coverage |
| 导入批次 | `j_import_batches` / `j_sources.import_batch_id` | — | 预览摘要绑定、范围撤销、保护锁定/依赖 |
| 授权 | `j_grants` (`grantee_workspace_id`,`subject_id`,`domain_id`,`actions`,`purposes`,`expires_at`,`revoked_at`) | H grants 按 scope + subject + action | J 独立，不继承 H 授权 |
| 学习与成果 | `j_learning_directions`, `j_learning_runs`, `j_notes`, `j_note_sources`, `j_note_stages`, `j_questions` | H 经历/候选不自动接收 | 只有用户显式授权才可走各自入口 |
| Agent 学习提案 | `j_learning_proposals` (`proposer_id`,`signature`,`status`,`direction_id`) | — | 只持久 pending；owner 确认才建 `j_learning_directions`；同签名 pending 去重，拒绝后同签名再次提交被拒 |
| 旧参考迁移 | `j_legacy_migrations` (`provider_id`,`reference_id`,`source_id`) | H `reference_sources` 不删除、不改写 | owner 显式迁为无正文 source-only J 副本；映射保留旧引用 ID；重复迁移幂等；不复制 H 授权 |

J 的 `sourceKey@version` 断言是外部证据声明，不是「模型相信」。`confidence`（H 记忆可信度）不参与 J coverage 计算；J coverage 不写 H 的 confidence、不改 I、不改 C。

## 4. 检索与核实

- `search` 是词法候选，返回少量片段（默认 5，约 800 token 估算：`ceil(snippet.length/4)`），带来源、版本、locator、有效期；不返回全文；先按可见域过滤再排序/计数，无持久缓存。
- `get` 按 section ID 每次复核来源范围；知道 ID 不等于授权。
- `verify(claim, asOf)` 的 `coverage` 只取 `covered` / `partial` / `conflict` / `not_covered`。单条证据 `relation` 取 `supports` / `conflicts` / `related`。
  - 只有匹配的声明 `claims` 才能产生 supports/conflicts；普通关键词命中最多为 related。
  - 声明 supports 覆盖整条 claim 的所有词项才是 covered；只覆盖一部分为 partial；匹配到冲突声明确为 conflict。
  - 过期/尚未生效的来源列入证据与有效期状态，但不把 coverage 算作当前 covered；没有覆盖且只有相关片段时 reason 为 `only-related`；没有资料为 `no-evidence`。
  - 同一个说法可有多种解读：学习笔记是带作者、方法、来源、时间的独立记录；个人解读不会冒充来源原文或核实结果。

## 5. 学习、成果与撤回

- 学习方向保存 topic/query、domainIds、每日次数、冷却、每次最多来源、是否可选模型；A 内部心跳事件只提供机会，J 校验每日/冷却/重复/可用资料，不创建定时器；A 关闭时手动运行仍可用。
- Agent 只能通过 `soulheart_j_learning_propose`（purpose + `propose-learning` grant；**不是只读工具**，只写 pending 提案）持久化 pending 提案；未确认不建方向、不读资料、不调模型、不自动运行。owner 在 J 面板确认（可载入调整）或拒绝；拒绝同签名再次提交会返回 `j-learning-proposal-already-rejected`，不反复提示。
- 未配置模型：`j_learning_runs.status = model-unavailable` 或仅记录 local `learning-steps` 的来源与步骤，**不生成“已理解”**。模型可选用需独立确认、硬成本边界与合成测试适配器之外的授权；生产模型默认未接入。
- 笔记类型：`interpretation`、`learning-note`、`learning-steps`、`application-attempt`、`work`、`reflection`、`growth-suggestion`。`authorKind` 为 local/model/user；`method` 可追溯；`visible` 由来源可见范围交集为 private 或 public。
- 更正会生成新笔记并保留 `supersedes`；撤回把状态置为 retracted。来源撤权/移出后，引用它的笔记列表显示 `invalidated` 且 content 置空。`stages` 只有显式 `contact/collect/understanding/application/reflection` 操作才出现，不做升级或成长分数。
- 疑问候选保存在本地等待 G；没有 G 不发送。J 没有外部投递、自动注入、隐式网络或付费模型调用。

## 5.1 本地提供者与旧 H 参考

- `legacyProviders` 是可注入的本地提供者列表（每项 `{id,label,list(scope)}`，只提供旧参考元数据）；沿用 `legacyHReferences` 时自动包装为 `h-memory-reference-metadata` 单个 provider。单个 provider 不可用只标该 provider `available:false`，不影响其它 provider 或 J 本地资料。
- `legacyMigrateReference`（owner-only、RPC `j.legacyImport`）把旧参考显式迁为 J `source-only` 记录：无 sections、不进入 search/get；provider 记为 `legacy:<providerId>`，provider/reference→source 映射幂等，不复制正文、不打开 locator、不复制旧授权。J 面板逐项提供“迁入 J（仅来源）”按钮；此流程不联网。
- `search` / `get` / `verify` 结果与学习 evidence 带 `provider`；`listSources` 的 `sourceOnly`/`importedText` 区分完整知识与旧参考元数据副本。

## 6. 导出、重建与边界

`exportData` 只含当前 scope 可见的 J 来源、段落、笔记与 `tombstones`，不包含其他工作区内容；J 副本删除/来源撤权时写入 tombstone；重建检索视图只重算、不删除资料。完整的旧快照恢复与跨提供者在线同步尚未实现；候选回执将其列为未验/后续项。

海星（Haixing-Xiaoxi）v0.2 草案为 J 的方向与知识包讨论提供设计参考；本文件与候选实现不把该草案写成已实装证据，也不声称草案中的全部机制已实现。
