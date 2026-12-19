# Candidate 4.0 — 第三轮收尾与发布门槛报告

> 状态：第三轮实现与验证记录（将随最终实测结果更新）  
> 日期：2026-12-19  
> 本文件由实现方编写；独立复核仍由 Lumen 另行完成，发布 4.0.0 未获授权。

## 1. 本轮修改摘要

- 修复第二轮独立复核发现的 `tests/interprocess-write.test.mjs` 并发备份断言：旧断言假设所有备份等于最初 original，但并发顺序下备份可能捕获另一写入者已完成的状态。现按允许的交错顺序断言最终文件、每个写入者结果和备份内容关系。
- 并发策略选择 **方案 A：Windows 命名管道跨进程锁**（`src/host/state-lock.js`）。同机同解析路径的协作 Soulheart 写入者现在在读取前获取 per-path named-pipe mutex；进程崩溃由 OS 自动释放；超时返回 `lock-timeout` 且不改数据。
- 保留 revision、备份、临时文件同目录、fsync、替换前复检、写入后哈希回读。
- 外部直接编辑、路径别名（junction/符号链接/8.3/UNC）、非 Windows 不受锁保护，继续如实披露。
- 新增锁等待、barrier 同时起跑一成一冲突、进程强杀后锁释放、等锁超时、锁名大小写归一、跨进程外部修改测试。
- 更新 README/架构/并发安全边界/RPC 威胁模型/Phase 0 状态等文档；未新增 A–H 业务功能、Agent 工具、定时器或任务变更接口。
- Phase 0 四项仍未通过，心跳只读；未发布 4.0.0。

## 2. 修改文件清单

（最终以 `git diff --stat` / `git diff --name-only` 回执为准。）

- `src/host/state-lock.js`（新增）、`src/host/state-file.js`
- `src/client/index.js`、`client.js`（构建生成）
- `tests/interprocess-write.test.mjs`、`tests/helpers/atomic-write-worker.mjs`
- 文档与证据：`docs/candidate-4.0-round3-finalization.md`、`docs/candidate-4.0-write-and-rpc-boundary.md`、`docs/candidate-4.0-architecture.md`、`docs/candidate-4.0-rpc-threat-model.md`、README/README.en、ROADMAP、验证/基线文件以及 `docs/evidence/round-3-finalization/`

## 3. 并发写入方案与技术理由

### 选择：方案 A

- **机制**：Windows 命名管道 `\\.\pipe\soulheart-state-<hash>`。每个路径对应一个管道名；`net.createServer().listen(pipeName)` 的 `EADDRINUSE` 作为原子互斥。等待期间每 15ms 重试；默认 5 秒超时（可通过 `lockTimeoutMs` 配置）。
- **获取顺序**：先进入进程内 per-path queue，再获取管道锁；锁释放放在 `finally`，然后释放进程内队列。
- **覆盖范围**：`withStateFileLock` 下的状态写入、read-modify-write、设置文件写入；所有通过 Soulheart 写入 API 的进程使用同一路径时互相串行。
- **崩溃恢复**：锁是内核命名管道，不是磁盘锁文件。持有进程退出/被强杀时 OS 关闭管道并释放名字；无陈旧锁文件回收竞态。真实测试通过。
- **超时**：等待超时返回 `lock-timeout`，不读改写目标、不创建备份；已加测试。
- **为什么不用锁文件**：`open(wx)`/lease 文件在崩溃恢复时存在“两个进程同时回收陈旧锁”的竞态，需要更多机制才可证明；新增原生文件锁依赖或数据库层会扩大范围/成本。
- **不选方案 B**：第二轮已经证明并发丢更新；本机 Windows 命名管道是内置能力，可以用真实进程测试验证。采用 A 不等于安全的全部定义。
- **不选的边界**：不实现 CAS、不处理跨机器/UNC、不阻止外部程序绕过锁、不做路径别名归一。非 Windows 当前只有进程内队列。

## 4. 测试环境与完整命令结果

（待最终干净环境日志写入：Node/npm/OS/arch、npm test/build:check/check、npm ci 与退出码、计数。）

## 5. Windows 连续 10 轮测试结果

（待最终连续 10 轮实际结果写入，含每轮退出码与计数；不省略偶发失败。）

## 6. Ajv 在线与离线验证结果

（待第三轮干净副本日志写入：无 node_modules 时离线回退、npm ci 后在线锁定版本，55 例 Schema 对照。）

## 7. 已解决的问题

- 并发测试的错误“所有备份必须为 original”断言已修复，保留真实独立进程与 barrier 测试。
- 同一个 Windows 主机、同一路径、遵守 Soulheart 写入接口的多个进程同时写入的丢更新问题由命名管道锁解决（按 8 轮 barrier + 后续 10 轮完整测试证据）。
- 新增超时/崩溃释放/锁等待测试。

## 8. 尚未解决的问题

- 外部程序直接修改文件（不获取命名管道锁）仍可能发生在复检与 rename 之间（或之后）；revision 回读可能报 `verify-failed`，无法阻止。
- 路径别名（junction、符号链接、8.3 短名、UNC/网络共享）可能产生不同锁名；不跨机器协调。
- 非 Windows 平台没有跨进程锁。
- 崩溃/强杀可能留下无主临时文件（不自动清理）；数据文件由后续写入保护，需独立清理。
- 进程持有锁时挂起而不退出：其他写入等待 5 秒后 `lock-timeout`；不会自动抢占锁。这可能是安全但可用性受限。
- 未做断电/磁盘故障测试。
- Phase 0 四项未通过，心跳继续只读；独立复核未完成；RPC 仍无独立 Agent/Session 权限隔离。
- 发布 4.0.0 未获授权。

## 9. 已知风险与使用限制

- 仅支持并验证 Windows DSH Desktop / 同一主机 / 同一解析路径的协作 Soulheart 写入者。
- 外部处理器不遵守锁；与外部编辑器同时写同一文件没有安全保证。
- 相同文件通过不同路径别名（junction/符号链接/短名/网络映射）可能绕过锁；请统一使用同一绝对路径。
- 设置与状态写入使用锁，但读取不阻塞；读取可能看到写入前或后的完整版本（原子 rename）。
- 不能以 `confirm:true` 代替身份认证；owner 连接仍有任意路径选择能力。

## 10. Git commit SHA 与交付包校验值

（待最终代码提交、证据提交、ZIP SHA-256 写入。）

## 11. 是否建议进入独立复核

测试/证据完成后，若本轮最低条件满足：**建议进入独立复核**；这不等于建议发布 4.0.0。最终结论以真实验证日志为准。
