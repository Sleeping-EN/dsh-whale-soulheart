# Candidate 4.0 — 并发写入与 RPC 安全边界

> 代码/测试基线：`main` @ `27f3e3e`（运行时源文件自 `7652814` 以来未变）；DSH `0.3.0-rc.4`
> 日期：2026-12-19
> 本文是开发者安全说明，不是 Lumen 独立审查。

## 1. 结论先行

- 同步写入仍使用 **SHA-256 revision 乐观并发**、进程内路径队列、原文件备份、临时文件同步、替换前复检、替换后回读哈希。
- 第二次复检缩小了竞争窗口，但**没有**消除「复检之后、replace 之前」的窗口；没有跨进程文件锁。
- **已实测反例**：两个真正独立的 Node 进程同时起跑、写同一文件时，两次各 30 轮中分别有 16 轮、15 轮两边都返回 `ok:true`（真实丢失更新），其余轮次出现一方 `rename-failed`（Windows `EPERM`）；两次都没有一轮返回 `revision-conflict`。因此不得宣称“所有并发冲突都能检出”。详见 2.2 和 [第二轮整改报告](candidate-4.0-review-remediation-2.md)。
- 所有写操作通过 DSH Connection 的已认证连接进入；确认 flag 是 Soulheart 对请求的格式/用户操作检查，**不是独立身份认证**。
- 已认证连接拥有 `owner` 级别的能力：它可以以用户的明确操作为由选择任意绝对路径。Soulheart 没有独立的 per-Session、per-Agent、角色或文件系统沙箱权限。
- 本代不开放自动心跳管理、Agent 工具或定时器；`schedule.list` 仍是唯一任务读取入口。

## 2. 并发写入边界

### 2.1 当前写入步骤

`src/host/state-file.js` 对一次状态写入执行：

1. 读取当前原始文本并计算 SHA-256 revision；首次检查调用方给出的 `expectedRevision` 是否一致。
2. 若原文件存在，复制一份同目录 `<basename>.bak-<timestamp>-<random>` 原始字节备份。
3. 写同目录临时文件（独占创建），写出后 `sync` 并关闭。
4. **替换前复检**：再次读取原文件；若它与首次读到的 revision / 调用方的期望不一致（包括首次读为不存在但中途出现新文件），返回 `revision-conflict` 且不替换。
5. 用同目录临时文件替换原文件（`rename`）。
6. `data-service.js` 再读取精确目标路径、验证仍可解析，并比对写入返回的 SHA-256；失败返回 `verify-failed`。迁移尝试按条件回滚。

进程内 `withStateFileLock` 按路径（Windows 下小写归一）串行化 Soulheart 自己的写入。该队列不拦截其他 DSH 文件工具、其他进程或用户手改。

### 2.2 仍存在的竞争

`rename` 不能带 compare-and-swap。另一个进程可能在步骤 4 的 re-read 之后、步骤 5 的 rename 之前写入，此时 Soulheart 仍会用自己的临时文件替换它。若它之后才写，步骤 6 的哈希回读可能发现变化并返回 `verify-failed`。因此：

- revision 检查能检测「在采样点可见」的外部修改，不是事务隔离。
- 当冲突在首次或复检采样点被检出时，不会静默覆盖；但任一时间点上仍有一个窄窗口无法仅靠普通文件 API + 单机 Node 消除。本轮独立进程实测证明：两个写入者可能都成功。
- 要完全协调，需要跨进程锁、带 CAS 的存储或经过设计的事务机制；当前没有宣称完成。

### 2.2.1 真正独立进程的实测结果（2026-12-19，本轮）

为了不把同进程注入当作外部并发证据，本轮用独立 Node 进程执行 `writeStateAtomically()`：

| 场景 | 结果 |
| --- | --- |
| 写入者 A 在临时文件打开后暂停；父进程（另一 OS 进程）改目标文件；再放行 A | A 返回 `revision-conflict`、`stage: before-replace`；外部内容保留；备份仍是初始内容 |
| A 暂停时，独立写入者 B 用同一初始 revision 完成写入，再放行 A | B 成功；A 返回 `before-replace` 冲突；最终是 B 的内容；备份均为初始内容 |
| 两个进程经文件 barrier 同时起跑，第一组 30 轮 | **16 轮 `ok+ok`（丢失更新）**；11 轮 `rename-failed+ok`；3 轮 `ok+rename-failed`；0 轮 `revision-conflict` |
| 同方式第二组 30 轮（证据文件 `09-race-30-trial-observation.json`） | **15 轮 `ok+ok`**；9 轮 `rename-failed+ok`；6 轮 `ok+rename-failed`；0 轮 `revision-conflict` |
| 测试套件内 8 轮 barrier 对照 | 4 轮双方 `ok`；4 轮一成一败（最后一次运行） |

`rename-failed` 的实测 detail 为 Windows `EPERM`，是并发替换的噪声错误；不是干净的冲突分类。该反例把“窄窗口”变成可复现的失败类别：**没有跨进程锁时，两个独立 Soulheart 写入者可能都成功。** 所以用户文档必须避免“不会丢更新”的绝对承诺；多个 DSH Host/多个工具不应并发写同一状态文件。自动化只验证了明确的冲突路径，没有把这一反例改写成必过断言。

### 2.3 跨进程锁的设计与成本评估（未实现）

| 方案 | 可获得的性质 | 成本与未验证项 |
| --- | --- | --- |
| 同目录 advisory lock 文件（`open(..., 'wx')`，pid + 时间 + lease） | Soulheart 客户端之间可串行；能处理陈旧锁后重试 | 需要崩溃恢复、lease 续期、陈旧锁判定；第三方程序不会遵守；需测试死锁/断电/时钟回拨 |
| 操作系统文件锁（依赖库/原生模块） | 内核级互斥；关闭句柄自动释放（视平台） | 新依赖或原生模块成本；Windows/POSIX 语义差异；仍需第三方合作者遵守 lock；未验证 |
| 把写入集中到单进程协调器 / 数据库 | 可定义事务与 CAS；可审计 | 需要新架构与迁移；不适合为了本轮候选临时引入 |

当前选择保留乐观并发 + 明确冲突。**没有实现跨进程锁**；不把文件名、锁文件或“本机只有我一个进程”的假设当作验证过的保证。

### 2.4 失败时的数据处理

- 备份失败：不写、不改原文件。
- 临时写入失败：清理临时文件，原文件不变。
- 替换前冲突：原文件（或外部刚写入的新文件）不被替换。
- rename 失败：原文件保持原样，临时文件清理；有测试注入 `EIO`。
- 写入后哈希回读失败：返回错误。迁移仅在当前文件仍是本次写入的 revision 时恢复原件；若已被别人更新，不二次覆盖。初始化/导入在该罕见情形报告 `fileCreated`；恢复备份保留先前创建的备份路径供人工处理。
- 备份恢复按备份的原始字节写回，保留原始换行和 BOM。

### 2.5 自动化证据

- `tests/state-file.test.mjs`：首次写无备份；更新前备份；非法状态不写；rename 失败保留原文件；进程内并发更新 12 次不丢更新；**外部在临时写入期间修改，替换前复检发现冲突**；**初始化期间文件突然出现不被覆盖**。
- `tests/data-service.test.mjs`：迁移后被外改的 revision 冲突；写入后回读哈希测试；缺失文件用 `expectedRevision: null` 恢复；备份原始文本恢复。
- `tests/schema-consistency.test.mjs` 等协议测试确保写入合法性判断与 Document Mode 一致。

## 3. RPC 授权边界

### 3.1 DSH Connection 提供什么

运行中的 DSH `0.3.0-rc.4` 通过 `cordis_inspect` 报告的 `connection` 服务约定：

- `connection.fetch` 是供受信任、已认证请求使用的 exact fetch routes；`admit(request)` 应用 Host/Origin 检查和已注册 credential verifier，并返回 `PeerAdmission`。
- 当前 `PrincipalMap` 只有 `{ kind: 'owner' }`。没有插件可据以区分「用户本人 vs 某个 Agent vs 某一 Session」的额外角色映射。
- `connection.fetch.register` 的 handler 接口接收 `request`（该 route 的 handler 还可以收到 peer 参数；本插件没有用它做权限判断）。

Soulheart 依赖 DSH 提供的认证连接；它不自行校验 token、Host、Origin 或用户身份。

### 3.2 Soulheart 自己检查什么

`src/host/rpc.js` 检查：

- HTTP route `/api/soulheart` 只注册 `POST`；
- 请求体必须是 JSON；
- envelope 的 `type`、`method`、字符串 `rpcId`、对象 `payload`、字符串 `payload.method`；
- payload 本身必须是 JSON object，未知方法使用 exact own-property 查找（原型名如 `toString` 被拒绝）；
- handler 异常只返回通用 `soulheart/internal`，不包含内部错误文本；
- 已卸载/重载时返回 `soulheart/reloading`。

它不是独立身份认证：`confirm: true` 只是本插件要求调用者明确表达确认的字段。任何能够投递到该已认证 Connection 的调用方都可以填写它。

### 3.3 RPC 面表

| 方法 | 类型 | 参数与路径能力 | 副作用 | 确认/校验 |
| --- | --- | --- | --- | --- |
| `snapshot` | 读 | 无参数；payload 里的任意字段被忽略；读取当前解析出的数据源与只读任务摘要 | 无文件写入 | 无 |
| `source.select` | 设置写 | 任意**绝对文件路径**，必须是已存在文件 | 写 Soulheart 设置文件（不写用户状态） | `confirm===true`；绝对路径存在且是文件 |
| `source.clear` | 设置写 | 无路径 | 清保存来源（仅 Soulheart 设置） | `confirm===true` |
| `settings.reset` | 设置写 | 无路径 | 重置 Soulheart 设置文件 | `confirm===true` |
| `state.initialize` | 状态写 | 任意**绝对目标路径**；可选模板字段 | 仅目标不存在时创建；成功后选择为来源 | `confirm===true`；先 Schema 校验；写后回读 |
| `state.import` | 状态写 | 任意**绝对目标路径** + JSON 文本（≤1 MiB） | 仅目标不存在时创建；成功后选择为来源 | `confirm===true`；先校验；写后回读 |
| `migration.preview` | 读 | 无路径参数；只读当前来源 | 无 | 无 |
| `migration.apply` | 状态写 | 当前来源 + `expectedRevision`；不接受任意目标路径 | 加 `schema_version`、备份、替换 | `confirm===true`；revision 必须匹配；写后回读 |
| `backups.list` | 读 | 无路径参数；只列当前来源同目录的 `<basename>.bak-*` | 无 | 无 |
| `backups.restore` | 状态写 | 只接受当前来源同目录的备份名；拒绝路径分隔/任意路径；`expectedRevision` 为字符串或 `null`（明确文件不存在） | 先备份当前，再按原文字节写回 | `confirm===true`；备份名校验；revision 校验；写后回读 |

### 3.4 路径能力与诚实边界

- **读**：`snapshot` 没有 path 参数，不能直接让 Host 读取任意路径；但已认证 owner 可以先调用 `source.select` 选择任意存在的文件，再读取快照——这是明确的用户数据源选择能力。
- **写**：`state.initialize` / `state.import` 的目标路径由用户填写；`migration.apply`、`backups.restore`、设置写入则不接受任意目标。能够使用该 Connection 的 owner 拥有这些能力。
- 本插件不检查调用方的 OS 用户/进程，也不限制文件必须在某个工作区内。文件系统权限由操作系统决定，DSH 提供 owner 级连接边界；**没有独立权限隔离或 per-session ACL**。
- 路径规范不能防止用户在具备权限的路径上显式选择文件；`backups.restore` 的 basename 检查防的是“通过备份名逃出当前目录”。

### 3.5 异常请求覆盖

`tests/rpc.test.mjs` 已验证：非 POST 返回 405；坏 JSON、错误类型 envelope、非对象 payload 返回 `soulheart/bad-request`；未知与原型名方法返回 `soulheart/unknown-method` 且不调用 service；`snapshot` 忽略 payload 里伪造的 path；handler 异常不回显内部文本；卸载后返回 reloading 而不调用 service。
`tests/data-service.test.mjs` 已验证所有变更方法都拒绝非 `true` 的确认值；重复 `initialize` 返回 `target-exists`；任意备份路径（`../`、子目录等）被拒绝。

## 4. 未能从本插件单独证明的事项

- 对 DSH Connection 的认证实现本身只依据运行中服务约定与 `cordis_inspect` 的描述；未做认证绕过渗透测试。
- 未实现跨进程锁/CAS；未做断电、杀进程、文件系统故障的实测。
- 未做权限不足路径的真实 OS ACL 测试（仅注入 `EACCES` 的自动测试），也未测试共享工作区里并发外部编辑器的完整时序。
- 这些限制意味着：**可以声明受控写入与冲突检测，不应声明完整事务、强制授权隔离或跨进程互斥。**
