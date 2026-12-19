# Candidate 4.0 — 并发写入与 RPC 安全边界

> 代码/测试基线：第三轮 `c27ce5c` 起；**第五轮发布准备更新了 canonical 路径锁**（最终 commit 见 [第四轮之后的 release-readiness 报告](candidate-4.0.0-release-readiness.md)）。DSH `0.3.0-rc.4`
> 日期：2026-12-19
> 本文是开发者安全说明，不是 Lumen 独立审查。

## 1. 结论先行

- 同步写入使用 **Windows 命名管道跨进程锁**（第三轮方案 A）、进程内路径队列、SHA-256 revision、原文件备份、临时文件同步、替换前复检、替换后回读哈希。
- 命名管道锁：同一 Windows 主机上，对同一个 **canonical real path**（`fs.realpathSync.native` 归一；不存在的文件从最深已存在父目录解析后拼后缀）的多个协作 Soulheart 写入者在读取前获取；等待超时返回 `lock-timeout` 且不改数据；持有进程退出/崩溃时由 OS 自动释放（真实验证）。Windows-only；外部不取锁的程序、UNC/跨机器、非 Windows、硬链接等仍不受该锁保护。目录 junction 已实测归一；Windows symlink 在当前机器创建 `EPERM`，未实测。
- **历史反例（锁前基线）**：两个真正独立的 Node 进程同时起跑写同一文件时，两次各 30 轮分别有 16 轮、15 轮双方都成功；锁引入后，barrier 测试才变为恰好一成一冲突。锁前数据保留在 2.2，不得用“已加锁”抹去旧缺陷史。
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

`withStateFileLock` 先把 `path.resolve` 的结果经 `canonicalStateFilePath()` 解析为真实路径（存在的文件/目录走 `fs.realpathSync.native`；新文件解析最深已存在父目录再拼缺失后缀），再将 Windows 下小写归一后的 canonical 路径用于进程内队列。获得队列后只解析这一次，把这个 canonical 路径传给命名管道锁（`net.createServer().listen('\\\\.\\pipe\\soulheart-state-<sha256>')`）和读写任务：首次读取、备份、临时文件、复检、rename、回读都使用同一目标。最后的 `finally` 释放锁。设置文件与 `updateStateAtomically` 的 read-modify-write 也走该锁。

该锁只协调 **协作 Soulheart 写入者**；其他 DSH 文件工具、外部编辑器、用户手改或非 Windows 进程不会自动遵守。第三轮曾用 `path.resolve(...).toLowerCase()` 的哈希而不解析别名，因此 junction 可绕过；**第五轮已改为 canonical realpath**。修复前后原始证据：[第五轮证据](evidence/round-5-release-readiness/README.md)。

### 2.2 锁未覆盖的竞争（外部程序、路径别名、非 Windows）

命名管道锁只让**遵守锁的 Soulheart 写入者**串行。一个外部程序仍可在步骤 4 的 re-read 之后、步骤 5 的 rename 之前直接改文件，此时 Soulheart 仍会用自己的临时文件替换它；若它之后才写，步骤 6 的哈希回读可能发现变化并返回 `verify-failed`。`rename` 没有 CAS；锁不能阻止不合作的进程。

- revision 检查能检测「在采样点可见」的外部修改，不是事务隔离。
- 同一 Windows 主机、同一 canonical real path、同一个当前用户下，使用 Soulheart 写入接口的进程现在互相串行；同一真实文件的目录 junction 与真实路径也同锁（第五轮实测）。
- UNC/网络共享可能跨机器；非 Windows 仍只有进程内队列。硬链接是两个不同路径名，`realpath` 不会把它们归一（未实测、未受锁保护）。Windows symlink 仅代码上由 realpath 处理、本轮未实测（创建被 EPERM 拒绝）。
- 攻击者可在 canonical 解析后替换目录项；写入持有锁后使用已解析的真实目标（不再经过别名重定向），但无法阻止同权限对手直接删改目标路径。外部不取锁编辑的 TOCTOU 窗口仍存在。
- 当锁获取在 5 秒内超时，返回 `lock-timeout`，不读改写目标；持锁进程崩溃由 OS 自动释放管道，但可能留下无主临时文件（不自动清理）。

### 2.2.1 历史实测：锁引入前的真实独立进程结果（第二轮）

为了不把同进程注入当作外部并发证据，第二轮在没有命名管道锁的 commit `27f3e3e` 用独立 Node 进程执行 `writeStateAtomically()`：

| 场景 | 结果 |
| --- | --- |
| 写入者 A 在临时文件打开后暂停；父进程（另一 OS 进程）改目标文件；再放行 A | A 返回 `revision-conflict`、`stage: before-replace`；外部内容保留；备份仍是初始内容 |
| A 暂停时，独立写入者 B 用同一初始 revision 完成写入，再放行 A | 当时没有锁，B 先完成；A 返回 `before-replace` 冲突；最终是 B 的内容 |
| 两个进程经文件 barrier 同时起跑，第一组 30 轮 | **16 轮 `ok+ok`（丢失更新）**；11 轮 `rename-failed+ok`；3 轮 `ok+rename-failed`；0 轮 `revision-conflict` |
| 同方式第二组 30 轮（证据文件 `09-race-30-trial-observation.json`） | **15 轮 `ok+ok`**；9 轮 `rename-failed+ok`；6 轮 `ok+rename-failed`；0 轮 `revision-conflict` |
| 测试套件内 8 轮 barrier 对照 | 4 轮双方 `ok`；4 轮一成一败（最后一次运行） |

这些是第三轮锁实现前的故障证据：**当时两个独立 Soulheart 写入者可能都成功。** 第三轮加入锁后，barrier 测试改为“一成一 revision-conflict”；不再以这些旧数字描述当前实现，但保留它作为问题历史。

### 2.3 跨进程锁的实现决策（第三轮方案 A）

比较过的机制：

| 方案 | 可获得的性质 | 成本与未验证项 |
| --- | --- | --- |
| 同目录 advisory lock 文件（`open(..., 'wx')`，pid + 时间 + lease） | Soulheart 客户端之间可串行 | 有死锁/残留锁回收竞态；需 lease、pid 检查；未采用 |
| 操作系统文件锁（依赖库/原生模块） | 内核级互斥；关闭句柄自动释放（视平台） | 新依赖或原生模块成本；未采用 |
| **Windows 命名管道监听（已采用）** | 同名 `listen` 原子获取；进程关闭/崩溃由 OS 自动释放；无需锁文件回收 | 仅本地 Windows；外部不取锁者不遵守；路径别名/非 Windows 是边界；已验证崩溃、超时、barrier |
| 把写入集中到单进程协调器 / 数据库 | 可定义事务与 CAS；可审计 | 需要新架构与迁移；未采用 |

**第三轮采用方案 A（仅 Windows 命名管道锁），不是 CAS。** 它解决“同机、遵守 Soulheart 写入 API 的多个进程同时写”的主要丢更新问题；第五轮补齐真实路径/目录 junction 归一，但没有消除外部直接编辑、UNC/跨机器、硬链接或非 Windows 的竞争。默认等待 5s（可通过 `lockTimeoutMs` 配置）；超时返回 `lock-timeout`，目标不改。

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
- `tests/interprocess-write.test.mjs`：真实 OS 进程的锁等待、超时拒绝、barrier 恰一成一冲突、进程强杀后 OS 释放锁；外部直接修改仍在复检被发现；第五轮新增 junction canonical 路径一致性、真实路径 vs junction 8 轮 barrier 全部一成一冲突。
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
- 跨进程锁为 Windows 命名管道、仅对协作 Soulheart 写入者；**目录 junction 已在第五轮实测归一并串行**。未实现 CAS、跨机器/UNC、硬链接或 Windows symlink 实测；未做断电/磁盘故障实测，已做进程强杀释放测试。
- 未做权限不足路径的真实 OS ACL 测试（仅注入 `EACCES` 的自动测试），也未测试共享工作区里并发外部编辑器的完整时序。
- 这些限制意味着：**可以声明 Windows 同机同路径协作写入者有命名管道互斥；不应声明完整事务、强制授权隔离、跨机器互斥或阻止外部程序直接编辑。**
