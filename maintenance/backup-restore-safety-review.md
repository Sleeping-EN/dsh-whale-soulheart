# Backup / Restore Safety Review — Soulheart 4.0.1

日期：2026-12-20。审查者：大肥鱼（DeepSeek Harness）。基线 `bf1cacb`；工作树含**未发布**的 restore 回滚修复及 Lumen 复核后的 missing-source / 读回验证补充。
状态：**CONFIRMED（P0）** — restoreBackup 缺少对称回滚；备份无保留策略。  
范围：`src/host/data-service.js`、`src/host/state-file.js`、`src/host/state-lock.js`、相关测试。本文只讨论数据安全，不是 4.1 设计。

## 1. 写路径事实（已读源码）

- `state-file.js:100-190`（基线行号）：写外部数据时，先读取当前文件，比较 `expectedRevision`；若当前存在则 `copyFile` 为 `${absolute}.bak-${ISO时间}-${random}`；写同目录 temp（`wx`，写 + fsync）；rename 前再次读目标并比较 revision；`rename` 原子替换；成功返回 `{backupPath, revision, bytesWritten}`。失败路径清理 temp，不改原文件；备份保留。
- 锁：`withStateFileLock`（`state-file.js:18-48`）在每个规范路径上有进程内队列 + Windows named-pipe。测试确认没有同时持锁；但 Windows 偶发 `rename` EPERM 是已存在测试/文件系统稳定性风险，另行跟踪。
- 写后验证：data-service 的 `verifyWrittenRevision` 读回文本，必须 `contentRevision(text) === written.revision` 且 `parseStateText` 为 ok。否则 `verify-failed`。
- 备份无清理：`state-file.js` 只 unlink 临时文件，不删 `.bak-*`；`data-service.js:251-274` 的 `listBackups` 只列，不删。每次成功覆盖写/迁移/恢复（包含失败恢复中已发生的写）都多一份备份，无上限。
- `data-service.js` 写前/写后 `snapshotAfterChange()` 是读；不会写别的路径。

## 2. 基线缺陷与真实影响

### 2.1 restoreBackup 缺少与 migrate 对称的回滚（CONFIRMED）

基线 `data-service.js:302-307`：

1. 读备份文本 → 验证 JSON/Schema（无效则拒绝，未写）。
2. `writeStateTextAtomically` 写入；若写失败直接返回。
3. `verifyWrittenRevision`；若失败 → **只返回 failure('verify-failed', {backupPath, revision})**，文件保留在恢复形态。没有任何自动回滚。

`migrate` 在基线 226-246 行在 verify-failed 时尝试用同一次写入的 `backupPath` 恢复原文本（有并发 revision guard）。因此二者不对称；用户用备份救坏文件时若写后读回失败，将处于“原文件已变恢复内容、UI 说失败”的半完成态。文件路径只有一个，没有事务；backup 仍可用于手工恢复，但自动保护缺失。**这是 P0。**

### 2.2 备份保留（CONFIRMED 存在无限增长；策略未定）

没有任意数量/时间/手工标记/清理失败处理。不能用“默认保留 5 份/30 天”糊弄掉：删除一份备份可能删掉用户最后一份有效恢复点。需要先有可见性、分类与确认，再实施清理。当前没有删除任何备份。

## 3. 本次工作树修复（未发布）

### 3.1 设计

- `state-file.js` 新增 `writeStateTextAtomicallyForRollback`：和普通写共用同一 canonical lock、`expectedRevision` 检查、temp+fsync+rename+备份逻辑；**唯一区别**是不对传入文本做 Schema 验证。只在 Host 内部使用，不从 RPC 暴露任意文本写入口。它仅用于回滚刚写入后的 pre-write 字节。
- `state-file.js` 新增 Host 内部 `removeStateFileForRollback(filePath, expectedRevision, options)`：**不读原路径后直接 unlink**。先在锁内将原路径原子 rename 到同目录唯一 quarantine 文件，再读取 quarantine 内容对比 revision；匹配才删隔离文件，不匹配用原子 `link()` create-if-absent 原样放回（不覆盖新文件）；失败保留隔离文件并返回路径。细节和边界见 `quarantine-rollback-race-review.md`。从 RPC/dataService 公共对象均不暴露。
- `data-service.js` 的 `rollbackAfterVerificationFailure({filePath, written, readFile, now, rollbackOps})`：
  1. 若有 `written.backupPath`（源原来存在）：读回写入备份 → 用 `expectedRevision` 原语写回备份文本 → 读回原始 revision 确认。
  2. 若无 `written.backupPath`（源原本 missing）：用上述 quarantine 原语移开并检查实际文件；如果检测到外部新内容，安全放回且不覆盖新路径文件。
  3. 原有文件分支在写回前比较 `contentRevision(current) === written.revision`；missing 分支不再以“原路径读后 unlink”为安全边界。
  4. 返回 `restored`（仅当回滚动作 + 读回确认成功）、`rollbackWritten`、`rollbackVerified`、`originalState`、`reason?`。隔离内容匹配但删隔离文件失败 → `restored:true, cleanupPending:true, quarantinePath`（原路径已经 missing，清理待办）；不匹配、隔离失败、放回失败有各自具体 reason 与恢复材料。
- `migrate` 与 `restoreBackup` 共用此逻辑；`restoreBackup` verify-failed 返回 `{ok:false, code:'verify-failed', restored, rollbackWritten, rollbackVerified, originalState, reason?, quarantinePath?, cleanupPending?, externalFileRestored?, rollbackDetail?, backupPath, revision}`。`backupPath`（若存在）是恢复写前状态的备份，应保留。
- 没有改变成功路径；没有改变备份命名；新增删除仅限“原本 missing 的安全回滚”。

### 3.2 测试（实际执行）

累计新增 16 个测试（data-service 15 + RPC 1），全过；全量 `npm run check` **115/115 pass**，77 Markdown/422 links/22 JSON（新增专项文档）。
1. 合法 pre-restore 文件写后验证失败 → 逐字节回到 beforeRestore、`restored/rollbackWritten/rollbackVerified` 全 true、`originalState:'file'`、`backupPath` 文本等于恢复前、revision 未变。
2. 原文件 invalid-json → 写后验证失败仍逐字节恢复 invalid 文本（证明不依赖 Schema 验证器）；上述三个字段 true。
3. 验证失败时外部写入了更新状态 → `restored:false`, `reason:'concurrent-change'`，文件保持新写入。
4. missing source 恢复写后验证失败 → 隔离文件内容匹配 → 删除隔离文件并读回确认原路径 ENOENT；`restored:true, rollbackWritten:true, rollbackVerified:true, originalState:'missing'`，原恢复源备份仍存在。
5. missing source + 并发新写 → 不删除，`restored:false, rollbackWritten:false, rollbackVerified:false, reason:'concurrent-change'`，新内容保持原样。
6. missing source + 删隔离文件 EIO → `restored:true, cleanupPending:true, quarantinePath`（原路径 missing；隔离副本保留，报告路径；不是“成功清理”）。
7. 删除成功但读回不确认 → `restored:false, rollbackWritten:true, rollbackVerified:false, reason:'rollback-verify-failed'`。
8. dataService 公共对象不暴露 raw rollback/delete 原语（表名断言）。
9. RPC 对 raw 写/删方法名全部 `unknown-method` 且 service 不被调用；handler 注册表未扩。
10. 原有文件：回滚写回成功但读回不确认 → `restored:false, rollbackWritten:true, rollbackVerified:false, originalState:'file', reason:'rollback-verify-failed'`；磁盘真正回到 beforeRestore。
11. **检查后/unlink 前外部新建文件** → quarantine 删除只动隔离文件；原路径新文件存活，`restored:false, rollbackWritten:true, rollbackVerified:false`。
12. **rename 前外部替换** → 隔离读到 mismatch，无覆盖 link 放回；`reason:'concurrent-change', externalFileRestored:true`，原路径为新内容，无 isolation 遗留。
13. 隔离 rename 失败（EACCES）→ 原路径未动，`reason:'quarantine-failed', rollbackDetail:'EACCES'`。
14. mismatch 放回失败（link EACCES）→ 隔离文件保留、`reason:'quarantine-restore-failed'`、`quarantinePath` 内容仍是新数据，原路径缺失。
15. 放回时原路径又被新文件占用（EEXIST）→ 原路径新文件与 quarantine 中的外部内容两个版本都保留；`reason:'quarantine-restore-conflict'`，不覆盖。
16. **Lumen 第三轮：真实原子替换** → 写独立 temp 后 `fsp.rename(temp,target)` 替换（ino 改变），再走 quarantine；新内容完整保留、无 quarantine 遗留、返回 `concurrent-change` + `externalFileRestored:true`。Windows 实测；POSIX 未运行。

### 3.3 未覆盖/剩余边界

- missing-source 已覆盖；若原本存在 pre-write 文件、回滚成功写回但读回不确认，仍属于无法证明已恢复（`restored:false`，原备份材料仍在），不会谎报。
- **外部并发边界：** 已关闭“读写原路径后 unlink”的路径替换窗口；不能防已打开可写句柄在检查后改写隔离文件，`link()` 不支持的文件系统会保留隔离文件并报告；外部程序在最终读到 ENOENT 后仍可再写新文件，`restored:true` 只是验证时点。不存在原子 compare-and-delete。
- 原有文件回滚写回路径仍有“读检查→rename 替换”与非合作外部写入者的传统 TOCTOU；本轮只修 missing-source unlink 竞态，未宣称彻底消除。
- 回滚读回确认基于字节 revision（不要求旧文本合法 Schema）；实际 UI 对 `rollbackWritten/rollbackVerified/quarantinePath/cleanupPending` 的呈现未来要测。
- 跨进程锁、进程崩溃时间窗未用新的故障注入覆盖；核心仍是单文件原子 rename，崩溃点应通过 WAL/恢复说明处理，不在本次补丁扩大范围。
- 未在真实 Desktop UI 注入 verify 失败；只用 service 层故障注入。UI 是否友好显示 `restored:false` 需后续测试。
- 原始 tests 关于 interprocess EPERM 的偶发性仍未根治（见 roadmap）。

## 4. 备份保留策略：建议（先讨论，不急设 N）

### 4.1 不可破坏的原则

- 删除任何备份之前先告知用户并保留可撤销路径；默认不自动删。
- 永不删：最后一次成功写入前的有效恢复点（最新有效备份）、用户手动 pin 的备份、正在作为 restore 源/正在恢复的备份、最后一份可解析 Schema 有效的备份。
- 清理失败不能影响主写入或恢复；只记录。
- 备份文件名已有时间戳+随机；manifest/清单要保存 source path、hash、时间、大小、触发原因、是否自动/手动、是否可解析；列表分页。

### 4.2 推荐渐进方案

**阶段 0（可先做）：只读可见性。** UI 增加备份清单总量/总大小、最近时间、是否唯一有效恢复点；用户能导出/手动删除（需确认）；不自动删。`listBackups` 当前只给 name/size/mtime；先增加 `valid?`/`isLatestValid?`/`isOnlyValid?` 等标记（验证成本可控）。

**阶段 1（有用户数据后再定参数）：** 提议默认保留策略（非最终）：保留最近 20 个自动备份 + 最近 90 天内每周 1 个长期点 + 所有手动/pin + 最新有效点；删除候选先列预览，用户确认或明确 opt-in 自动清理。N 与天数是**示例，当前不采纳**，要等真实写入频率、用户磁盘情况、恢复演练和团队确认。可以先用配置关闭自动清理。

**阶段 2：** 清理日志/失败回执/可撤销回收（到回收站或归档目录）；清理必须在锁内；若锁失败不删。手动创建备份入口与自动备份分开；恢复源从不被自动清理。

### 4.3 验收（保留策略）

- 最新有效备份永远保留；0 个有效备份时禁止清理；仅剩 1 个备份时 skip 并给原因。
- 正在 restored 的源不可删；清理失败不改变源文本；
- 删除后 listBackups/恢复仍可用；manifest hash 与磁盘一致；
- 自动清理新默认关闭；如启用，可随时关。
- 不在本轮未经用户确认删用户文件。

## 5. 剩余风险与版本

| 项 | 状态 | 必须去哪 |
| --- | --- | --- |
| restore 回滚对称性 / missing-source / unlink 竞态 | 工作树已修并加 16 tests（含读回验证/RPC 边界/quarantine 竞态/原子替换）；待 Lumen 第三轮最终复看与 4.0.2 | 发布前代码复核 |
| 保留/清理策略 | 未实现 | 设计确认后 4.0.2/4.0.3 |
| CRASH 中途/进程终止 | 现有原子写 + backup 可人工恢复；未新增验证 | 4.0.x 风险记录 |
| interprocess EPERM 偶发 | 未根治 | 单独 4.0.x reliability 任务 |

**版本建议：** 4.0.2（仅 P0 所需）；不得以“格式化”或“文案”为由淡化为非紧急。4.0.2 候选已准备但未发布；4.0.1 线上版本行为未变，待独立复核与晟恩批准。
