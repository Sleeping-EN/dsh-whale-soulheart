# Candidate 4.0 — 第三轮收尾与发布门槛报告

> 代码/测试基线：`main` @ `c27ce5c93efe5ac1f9c401df004b30e004c4834e`
> 日期：2026-12-19
> 环境：Windows 10.0.26200 x64 / Node v24.21.0 / npm 11.19.0
> 文档与证据提交：本轮紧随其后的 docs/evidence commit（见 `ROUND-3-RECEIPT.md`）；不改变代码/测试。
> 本报告由实现方编写；仍需独立复核。**未获授权发布 4.0.0。**

> **后续状态（历史记录）**：本文件描述第三轮 3.4.0 包/89 项测试的状态。第四轮最终验收已推进到 4.0.0 候选 / 92 项测试，并在隔离的真实 DSH 0.3.0-rc.4 环境完成实际验收；最新状态与发布建议见 [Candidate 4.0.0 最终验收报告](candidate-4.0.0-final-acceptance.md)。

## 1. 本轮修改摘要

- **P0 修复并发测试错误断言**：旧测试在 barrier 同时起跑场景要求所有备份等于最初 original。第二轮无锁时这不成立（备份可能捕到另一写入者已完成的内容）。本轮先在无锁前提下确认可交错顺序，然后选择方案 A 实现锁，使“首次读取前取得锁”的顺序明确了允许的备份关系；最终把 barrier 断言收紧为 `backup === original`（不是放宽），并明确断言恰好一成一冲突、最终状态属于成功者。
- **P1 选择并实现方案 A**：新增 Windows 命名管道跨进程锁 `src/host/state-lock.js`，按 resolved path 小写哈希取每文件管道名；`EADDRINUSE` 原子互斥；15ms 重试、默认 5s 超时、`finally` 释放；进程崩溃由 OS 自动释放。`withStateFileLock` 先排队再取得锁，覆盖状态/设置写入与 `updateStateAtomically`。
- **P2 验证**：同 commit 干净副本无依赖测试 89/89；npm ci 后 Windows 连续 **10 轮**每次 89/89；build:check、check、55 例 Ajv（在线与离线回退）均通过。
- 未新增 A–H 业务、Agent 工具、任务变更或自动心跳；Phase 0 仍 0/4，心跳只读。

## 2. 修改文件清单

相对 `6787cc1` 的代码/测试/文档提交 `c27ce5c`：

- 新增：`src/host/state-lock.js`、`docs/candidate-4.0-round3-finalization.md`
- 修改：`src/host/state-file.js`、`src/client/index.js`、`client.js`
- 测试：`tests/interprocess-write.test.mjs`、`tests/helpers/atomic-write-worker.mjs`（详细说明见 [并发测试报告](candidate-4.0-round3-concurrency-report.md)）
- 文档：`README.md`、`README.en.md`、`ROADMAP.md`、`docs/README.md`、`docs/candidate-4.0-architecture.md`、`docs/candidate-4.0-release-verification.md`、`docs/candidate-4.0-review-remediation-2.md`、`docs/candidate-4.0-verification.md`、`docs/candidate-4.0-write-and-rpc-boundary.md`
- 本轮证据文档（随后提交）：`docs/candidate-4.0-round3-concurrency-report.md`、`docs/evidence/round-3-finalization/`（环境、完整日志、10 轮摘要、并发输出）

## 3. 并发写入方案与技术理由

### 方案选择：A — Windows 命名管道互斥

- **原子获取**：`net.createServer(...).listen('\\\\.\\pipe\\soulheart-state-<hash>')`。同名管道已监听时 `listen` 返回 `EADDRINUSE`；内核保证同一管道名同一时刻只有一个监听者。
- **锁名**：`path.resolve(filePath).toLowerCase()` 的 SHA-256 前 32 hex；同一 Windows 路径大小写不同得到同名；不跨机器、不解析 junction/符号链接/8.3/UNC 别名。
- **获取顺序**：进程内 per-path queue → 获取管道锁 → 首次读取 → 备份 → 临时文件 → 替换前复检 → rename → 释放锁。锁释放放在 `finally`；失败也不泄漏锁。
- **崩溃恢复**：命名管道是内核对象，持锁进程退出/被强杀时 OS 关闭并释放；无陈旧锁文件回收竞态。新增真实 kill 测试验证。
- **超时**：默认等待 5s（`lockTimeoutMs` 可配），`lock-timeout` 时不读写目标；新增加 250ms 超时测试。
- **覆盖所有写入路径**：`withStateFileLock` 现在同时包含进程内 queue + Windows 命名管道锁；`writeStateAtomically`、`writeStateTextAtomically`、`updateStateAtomically` 与 settings-store 的写入调用都经过它。`revision`、复检、备份、回读原样保留。
- **不选方案 B（只限制文档）**：第二轮已实证有两个协作进程丢更新；本机 Windows 命名管道是内置能力且可真实测试，能解决主要并发路径，故不让产品默认接受该可靠性缺口。
- **不选择的机制**：磁盘 lockfile lease 有“两个进程竞争回收陈旧锁”的竞态；原生文件锁需新依赖；数据库/事务层超出本轮范围。命名管道没有锁文件残留要回收，竞争成本与可验证性最合适。
- **明确边界**：不是 CAS，不阻止外部不取锁的程序直接改文件，不做跨机器/UNC、别名归一或非 Windows 锁。外部编辑仍可能落入复检到 rename 的窗口。Phase 0 不因此改变。

## 4. 测试环境与完整命令结果

- OS：Microsoft Windows 10.0.26200，X64
- Node：v24.21.0；npm：11.19.0；PowerShell 5.1.26100.9711
- 代码/测试 commit：`c27ce5c93efe5ac1f9c401df004b30e004c4834e`
- 证据副本：该 commit 的工作树复制，**无 `.git`、无 `node_modules`**，随后按顺序：
  1. 无依赖 `npm test`：**exit 0**，tests 89 / pass 89 / fail 0 / skipped 0 / cancelled 0 / todo 0
  2. 无依赖 `npm run check`：**exit 0**；34 Markdown / 247 links / 16 JSON；`Ajv engine: vendored offline fallback (ajv 8.20.0, ajv-formats 3.0.1)`；55 例 0 差异；测试 89/89
  3. `npm ci --ignore-scripts --no-audit --no-fund`：**exit 0**，added 6 packages in 984 ms（wall 1.19 s）
  4. Windows 连续 10 轮 `npm test`：每轮 **exit 0**、tests 89 / pass 89 / fail 0 / skipped 0 / cancelled 0 / todo 0（详见第 5 节）
  5. `npm run build:check`：**exit 0**（client.js matches source and package version）
  6. `npm run check`（已安装依赖）：**exit 0**；34 Markdown / 247 links / 16 JSON；`Ajv engine: npm devDependencies (ajv 8.20.0, ajv-formats 3.0.1)`；测试 89/89

完整输出与退出码：[证据索引](evidence/round-3-finalization/README.md)、`environment.txt`、`01-no-node-modules-test.log`、`02-no-node-modules-check.log`、`03-clean-npm-ci.log`、`14-build-check.log`、`15-final-check.log`。

## 5. Windows 连续 10 轮测试结果

无 `node_modules` 测试后，在上述干净副本执行 `npm ci`；之后连续 10 次完整 `npm test`，**没有跳过任何轮次或失败轮次**：

| 轮次 | exit | tests | pass | fail | skipped | cancelled | todo | 秒 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | 0 | 89 | 89 | 0 | 0 | 0 | 0 | 2.39 |
| 2 | 0 | 89 | 89 | 0 | 0 | 0 | 0 | 2.38 |
| 3 | 0 | 89 | 89 | 0 | 0 | 0 | 0 | 2.31 |
| 4 | 0 | 89 | 89 | 0 | 0 | 0 | 0 | 2.37 |
| 5 | 0 | 89 | 89 | 0 | 0 | 0 | 0 | 2.34 |
| 6 | 0 | 89 | 89 | 0 | 0 | 0 | 0 | 2.34 |
| 7 | 0 | 89 | 89 | 0 | 0 | 0 | 0 | 2.38 |
| 8 | 0 | 89 | 89 | 0 | 0 | 0 | 0 | 2.35 |
| 9 | 0 | 89 | 89 | 0 | 0 | 0 | 0 | 2.35 |
| 10 | 0 | 89 | 89 | 0 | 0 | 0 | 0 | 2.43 |

每轮完整日志：`docs/evidence/round-3-finalization/04-windows-test-round-01.log` … `-10.log`；摘要 JSON：`16-windows-10-round-summary.json`。
每轮都包含 8 次 barrier 独立进程 trial，10 轮共 **80/80 次一成一 conflict**（测试断言恰一 `ok` 一 `revision-conflict`；无双方成功）。没有偶发失败。

## 6. Ajv 在线与离线验证结果

- 无 `node_modules`：check 日志打印 `Ajv engine: vendored offline fallback (ajv 8.20.0, ajv-formats 3.0.1)`；55 例 0 差异；测试 89/89。
- `npm ci` 后：check 日志打印 `Ajv engine: npm devDependencies (ajv 8.20.0, ajv-formats 3.0.1)`；55 例 0 差异；测试 89/89。
- `package.json` 精确 `devDependencies`：ajv 8.20.0 / ajv-formats 3.0.1；lockfile 一致；vendor bundle 许可证/生成说明保留。没有跳过 Ajv 验证。
- 完整 JSON（含实际输入与两验证器结果）见证据索引所指的 schema 记录与 `docs/evidence/round-2-remediation/07-schema-crosscheck-55.json`；输出引擎字段由当前脚本生成。

## 7. 已解决的问题

- 修正并发测试的错误备份断言：旧断言在无锁下不成立；现按照“锁在首次读取前获取”的合法顺序要求 `backup === original`，并断言作者最终内容/一成一冲突/成功者返回。
- 同一 Windows 主机、同一 resolved path、遵守 Soulheart 写入 API 的多个进程并发写入从“可能都成功（丢失更新）”变为串行：一个成功，后续以相同旧 revision 的等待者得到 `revision-conflict`。barrier 10 轮共 80 次验证通过。
- 持锁进程被强杀后 OS 自动释放命名管道，下一写入者成功；无磁盘锁残留。
- 锁等待超时返回可理解错误且不写文件；新增 `error.lock-timeout` 本地化文案。
- 保留外部直接修改的复检冲突测试、rename 失败注入、备份/恢复等原有安全测试，无删除、无跳过。

## 8. 尚未解决的问题

- 外部程序直接改文件（不获取命名管道锁）仍可能在抽样点后写入，导致丢更新或回读失败；锁无法防止。
- 路径别名（junction、符号链接、8.3 短名、UNC/网络映射）可得到不同锁名或跨机器；没有 `realpath` 归一/跨机协调。
- 非 Windows 平台仍只有进程内队列。
- 持锁进程挂起但不退出：其他写入等待 5s 后 `lock-timeout`；不会抢占。
- 强杀可能留下无主 `.tmp-` 文件，不自动清理。
- 未做断电/磁盘故障测试；未做恶意本地进程占用管道名称的 DoS 防护。
- Phase 0 四项仍未通过（归属、Session 隔离、停用/卸载任务生命周期、重试幂等）；心跳只读。
- 独立审查未完成；不能把本轮自测或本报告当独立复核。RPC 无独立 Agent/Session 权限隔离，`confirm:true` 不是身份认证。

## 9. 已知风险与使用限制

- 仅支持 Windows DSH Desktop、同一主机、代表同一状态文件的**同一绝对路径**的协作 Soulheart 写入者；不支持跨机器/UNC/路径别名/非 Windows 的跨进程一致性。
- 与外部编辑器直接同时写同一文件没有安全保证；不能在调用期间假设文件不会被其他程序改。
- 命名管道名称按路径哈希；重命名/移动文件会改变锁名。请勿在同一路径之外通过别名并发写。
- 锁是协作式互斥，不构成 OS 级强制访问控制或身份认证。
- 锁超时/失败时不改目标；但外部已造成的更改不会被回滚。
- 本轮不授权发布 4.0.0；包版本仍 3.4.0，无 v4 标签。

## 10. Git commit SHA 与交付包校验值

- 第三轮代码/测试 commit：`c27ce5c93efe5ac1f9c401df004b30e004c4834e`
- 前一 round-2 基线：`6787cc1c507cae8a84555d0fb1729e2169645094`
- 本轮文档/证据提交：紧随 c27ce5c 的 docs-only commit（见随包 `ROUND-3-RECEIPT.md`；测试 commit 与文档 commit 分开记录）
- 最终审查 ZIP、工作树状态与 ZIP SHA-256：见 `ROUND-3-RECEIPT.md`（ZIP 的 SHA-256 必须记录在其内部无法自含的 sidecar/回执中）。

## 11. 是否建议进入独立复核

**建议进入独立复核。** 本轮最低条件（测试断言修正、完整测试稳定通过、并发策略有真实机制与限制说明、Ajv 在线/离线证据、Phase 0 仍关闭、无功能扩张）已由当前证据满足。
**这不等于建议发布 4.0.0。** 独立技术复核与真实 DSH 端到端验收仍未完成；最终发布决定不属于本轮。
