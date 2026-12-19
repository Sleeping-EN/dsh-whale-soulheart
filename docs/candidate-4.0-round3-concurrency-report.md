# Candidate 4.0 — 第三轮并发测试报告

> 代码/测试基线：`main` @ `c27ce5c93efe5ac1f9c401df004b30e004c4834e`  
> 日期：2026-12-19  
> 结论：**采用方案 A（Windows 命名管道跨进程锁）**。它串行同一主机、同一解析路径的**协作 Soulheart 写入者**；不阻止外部程序直接编辑，不覆盖路径别名与非 Windows。

## 1. 修正的错误断言

第二轮测试把“所有备份必须等于最初 original”固定写死。这项假设在**无锁的并发执行**中不成立：一个进程可以在通过初检之后、复制备份之前，遇到另一个进程已完成 rename，于是备份的是另一个写入者的完整状态。第二轮独立复核在同时起跑的进程测试中看到了这个失败。

本轮最终状态：

- 先验证了无锁情况下“备份可能是别的 writer 的合法状态”。
- 随后采用方案 A 跨进程锁。`withStateFileLock` 在**首次读取之前**取得命名管道锁，因此当前实现允许的顺序只能是：
  1. writer A 持锁：读取 original → 备份 original → 写临时 → 复检 → rename → 释放锁；
  2. writer B 得锁：首次读取已看到 A 的 revision，与 expectedRevision 不符 → 在备份之前 `revision-conflict`。
- 所以在当前带锁的 barrier 测试中，备份**必须**都是 original；本来被删弱的断言又收紧为 `backup === original`，并加注释说明为什么此排序由锁保证。
- 同时验证：恰好一个 writer `ok:true`；另一个是 `revision-conflict`；最终文件 mood 等于 `ok` 的 writer；不存在 `rename-failed`（锁消除了这两个进程间并发 rename 冲突）。

## 2. 执行顺序与断言

### 2.1 外部进程在临时准备期修改

`tests/interprocess-write.test.mjs` → `an external process write during temp preparation is detected before replacement`

1. 初始文件 original。worker A 获取锁并进入写入；在 temp fd 打开后发信号并等待。
2. 父进程作为**不获取锁的外部程序**，直接改目标为 external-writer。
3. 放行 A。A 已写 temp，但替换前复检读到外部 revision ≠ expected；
4. A 返回 `{ ok:false, code:'revision-conflict', stage:'before-replace' }`。

断言：最终文件是 external 内容；备份文件都是 original；无 `.tmp-` 残留。  
这证明锁**不能**阻止外部不合作写入；仍靠 revision 复检检测（且复检之后到 rename 的极窄窗口仍无法完全消除）。

### 2.2 两个独立写入者：一个持锁，一个等待后再冲突

`two independent writers: the second waits for the lock, then gets a revision conflict`

1. A 持锁暂停；B 以相同 expectedRevision 启动。观察 250ms：B 尚未结束（被锁阻塞），文件仍是 original。
2. 放行 A：A 成功，文件为 writer-A。
3. B 得到锁后，首次读取看到 writer-A；在备份之前返回 `revision-conflict`。

断言：A `ok:true`；B `revision-conflict`；最终 writer-A；所有备份 original。

### 2.3 两个独立写入者经文件 barrier 同时启动

`barrier-started independent writers are serialized by the Windows pipe lock`

每轮测试做 8 个 trial：两个新 Node 进程先写 ready 文件，父进程创建 go 后同时调用 `writeStateAtomically`。当前断言：

- 恰好 1 个 writer `ok:true`，1 个 `revision-conflict`；
- 最终谜底状态 = 成功 writer 的 state；
- 所有备份都等于 original（锁在首次读取前获取，等待者冲突发生在备份前）；
- 不允许 `rename-failed`。 

10 轮完整测试中每轮都通过 8 次 barrier → **80/80 次观察均为“一成一冲突”**；没有双方都成功。这里的 80 次来自 10 轮套件执行，不是单独挑选成功轮次。

### 2.4 持锁进程被强杀后锁释放

`the named-pipe lock is released by the OS when a holding writer process is killed`

A 持锁并暂停后 `child.kill()`；OS 关闭 A 的命名管道。新写入者正常取得锁并以 original 为 expected 写入成功（mood=`after-crash`）。这验证崩溃自动释放，不需要回收陈旧磁盘锁。

### 2.5 等锁超时

`a writer that cannot acquire the lock times out without touching the data`

A 持锁不放；B 以 `lockTimeoutMs=250` 调用（测试 worker 经环境变量传入）。B 返回 `{ ok:false, code:'lock-timeout' }`，目标文件仍是 original；随后放行 A，A 写入成功。默认等待为 5 秒。

### 2.6 锁名归一化

`the named-pipe lock name normalizes the same path case-insensitively`

同一路径大小写不同得到同一个 32 位 SHA-256 前缀的 `\\.\pipe\soulheart-state-...` 名字。

### 2.7 其他结果类别

- `ok`：barrier winner、A 放行、强杀后新 writer、超时测试的 holder。
- `revision-conflict`：barrier loser、等待的 B、外部修改后的 A。
- `lock-timeout`：2.5 的 B。
- `lock-failed`：锁获取出现非 EADDRINUSE 错误时返回；未在真实测试中注入。
- `rename-failed`：不再由两个协作进程并发造成；旧的注入 `EIO` 测试仍保留在 `tests/state-file.test.mjs`，验证失败时原文件不变且临时文件清理。

## 3. 方案 A 的实现要点

- `src/host/state-lock.js`：为 `path.resolve(filePath).toLowerCase()` 的 SHA-256 前 32 hex 生成 `\\.\pipe\soulheart-state-<hash>`；`net.createServer(...).listen(pipeName)` 的 `EADDRINUSE` 表示被占用；每 15ms 重试，默认 5s 超时。
- `withStateFileLock` 在进程内 queue 之后获取该锁，`finally` 中 `server.close()` 释放；若锁获取失败返回 `{ok:false, code:'lock-timeout'|'lock-failed'}`，不执行读写任务。
- 锁在首次读取前取得；备份/临时写/复检/rename/回读都在锁内；设置文件写入与 `updateStateAtomically` 也走同一 `withStateFileLock`。
- 只获取 OS 本地命名管道，不写磁盘锁文件；强杀由 OS 关闭句柄，无陈旧锁回收竞态。
- revision 检查、替换前复检、写入后哈希回读和原文件备份全部保留。

## 4. 仍存在的风险

1. **外部程序不遵守锁**：直接写文件仍可发生；可能在首次/复检读到新值 → 冲突，也可能落入复检到 rename 窗口 → 被覆盖（或之后回读 `verify-failed`）。这不是完整事务或 CAS。
2. **路径别名**：锁名只对 resolved path 小写归一；junction、符号链接、8.3 短名、网络映射等别名可能得到不同锁。要求使用同一绝对路径。
3. **仅 Windows、仅同机**：非 Windows 仍只有进程内 queue；UNC/多机不共享命名管道锁。
4. **持锁挂起**：持锁进程不退出则其他写入等 5s 后 `lock-timeout`；不自动抢占（安全但可能可用性下降）。
5. **强杀残骸**：可能留下无主 `.tmp-` 文件，不自动清理；数据文件不受影响。
6. **未做断电/磁盘断电测试**；未做恶意命名管道占用导致的 DoS 防护。

## 5. 证据

- 代码：`src/host/state-lock.js`、`src/host/state-file.js`
- 测试：`tests/interprocess-write.test.mjs`、`tests/helpers/atomic-write-worker.mjs`
- 完整日志：[evidence/round-3-finalization/README.md](evidence/round-3-finalization/README.md)
- 10 轮摘要：`docs/evidence/round-3-finalization/16-windows-10-round-summary.json`
- 并发测试日志：`docs/evidence/round-3-finalization/17-interprocess-write-test.log`

**测试通过不等于“并发安全已全部解决”。** 锁解决的只是合作 Soulheart 写入者的本地并发；外部直接编辑、别名、非 Windows 与断电故障仍是已知限制。
