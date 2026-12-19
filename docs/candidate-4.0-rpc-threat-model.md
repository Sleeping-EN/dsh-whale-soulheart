# Candidate 4.0 — RPC 威胁模型与授权设计决定

> 代码/测试基线：`main` @ `27f3e3e`；DSH `0.3.0-rc.4`
> 日期：2026-12-19
> 这是实现方的威胁模型与设计决定，不是 Lumen 独立审查。

## 1. 资产、调用者与信任边界

**受保护资产**：用户状态文件（`rhythm.json`）、其备份、Soulheart 设置文件、用户对数据源位置的偏好、数据完整性。

**可能的调用者**

1. 用户在自己浏览器中的 Soulheart Dashboard（用户操作）。
2. 同一个已认证 owner 连接上的其他自动化/脚本；它们可能由用户、Agent 或其他工具发起。
3. 未认证的网络请求、错误 origin、其他 OS 用户：应被 DSH Connection 与 OS 权限挡住；本插件没有独立认证实现。
4. 同一 OS 用户下直接改文件的程序：不受插件 RPC 权限模型约束，是文件并发问题。

**实际边界**（来自运行时 `cordis_inspect` 对 `connection` 服务的描述，2026-12-19）：

- `connection.admit(request)` 负责 Host/Origin 检查和 credential verifier；通过后得到 `PeerScope`。
- 当前 `PrincipalMap` 只有 `{ kind: 'owner' }`；没有 per-Agent/Session/角色身份。
- `connection.fetch.register` 的 route handler 只拿到 `Request`；`connection.rpc` 的 handler 可拿到 `PeerScope`，但其中 principal 仍只是 owner。不存在可用于授权的独立 Agent/Session 证据。

Soulheart 没有自行校验 token/Host/Origin，也不另外注册认证 provider。它依赖 DSH 的已认证 owner 连接。

## 2. 对八个问题的回答

### 2.1 哪些操作只能由用户通过 Dashboard 主动触发？

**设计意图**：所有状态写入——
`state.initialize`、`state.import`、`migration.apply`、`backups.restore`，
以及 settings 写入——都属于 Dashboard 用户动作。API 本身不能证明「此刻一定是人点的按钮」：
任何能向已认证 DSH Connection 发出请求的客户端都能调用它们。

### 2.2 哪些操作可能被 Agent 或自动化流程调用？

- Soulheart **不注册任何 Agent 工具、System Prompt 动态内容或定时器**，也没有从会话/任务自动调用写 RPC 的代码。源码测试检查 Host 不含 `ctx.tools`、`ctx.systemPrompt` 或 `schedule` 写方法。
- 因此通过 Soulheart 提供的 Agent 表面，这些写入操作不可调用。
- 若 DSH 中其他能力可以让 Agent 或自动化程序获得同一个已认证 owner 连接并发起 HTTP/RPC 调用，Soulheart 无法与用户本人区分。本轮没有声称能阻止这种调用，也没有验证现网 Agent 是否能取得该连接。

### 2.3 已认证 owner 连接是否足以代表用户对任意文件路径的授权？

**当前设计依赖它，但把它定义为「owner 级连接权限」，不是每一次路径选择的意图证明。**

- `source.select` 接受用户输入的任意绝对路径（必须存在且是文件）；`state.initialize`/`state.import` 接受任意绝对目标（必须在写入时不存在）。
- 能发起 owner 连接请求的调用方，可以把路径指向 OS 允许该进程读写的任意位置。没有工作区白名单、目录 allowlist、沙箱或每 Session 路径限制。
- 这不是路径安全隔离；用户应只把可信的入口放进能访问 owner 连接的浏览器/脚本环境。需要更强约束时使用下一节的 B/C 方案。

### 2.4 是否需要把文件选择和写入操作拆成不同权限？

**操作语义上已经拆分，身份/权限上尚未拆分：**

- `source.select` 只保存来源偏好，不写状态文件；`migration.preview`/`snapshot` 只读；状态写入是单独方法。
- 但同一已认证 owner 都能调用它们。没有「只能选择、不能初始化」的独立凭证、角色或会话能力。
- 当前 DSH 只给 owner principal，缺乏可靠 Agent/Session 身份，因此不能诚实地把 UI 按钮或 `confirm:true` 包装成独立授权。若未来 DSH 提供可信调用主体，可再评估每操作 capability。

### 2.5 是否需要对数据源目录增加限制？

**本轮不限制；这是一个有意的兼容性选择。** 3.4 自动发现和用户现有文件布局允许 `rhythm.json` 位于任意工作区/绝对路径；强制限定目录会破坏现有用户流程，且需要另行处理 junction/symlink、大小写、UNC 和旧设置迁移。

若未来引入，应采用**用户明确授权的可配置根目录列表**（方案 C），不要把「默认工作区」悄悄变成限制。当前不存在 allowlist。

### 2.6 是否需要为导入、初始化、迁移分别设置授权策略？

三者已有不同的**数据/操作前置条件**（不是独立身份权限）：

| 操作 | 不同的校验/前置条件 |
| --- | --- |
| `source.select` | `confirm===true`；绝对路径存在且为文件；只写设置文件 |
| `state.initialize` | `confirm===true`；绝对路径；目标必须不存在；最小模板先过 Schema；写入后哈希回读 |
| `state.import` | `confirm===true`；文本 ≤1 MiB、先 Schema 校验；目标必须不存在；保留未知字段；写后回读 |
| `migration.apply` | `confirm===true`；只可操作当前来源；需要预览对应的 `expectedRevision`；备份后替换；不适用任意目标路径 |
| `backups.restore` | `confirm===true`；只接受当前来源同目录的 `<basename>.bak-*` 名称；`expectedRevision` 为字符串或表示缺失的 `null`；源文备份、原文字节写回、回读 |

这些策略足以防止「错误路径/错误版本/重复初始化」的数据破坏；它们不能限制同一 owner 调用的**选择哪条合法路径**。

### 2.7 如何防止普通自动化调用者误触发高风险写入？

在不声称独立授权的前提下：

1. 不注册 Agent 工具、全局提示、定时器或任务修改；没有自动执行写入的插件路径。
2. 写入全部是独立 RPC 方法，UI 只在用户点击按钮时发 `confirm:true`；`migration.apply` 还必须先预览拿到当前 revision。
3. `confirm` 必须是布尔 `true`，字符串 `"true"`、数字、`null` 等被拒绝（已有自动化测试覆盖每个写方法）。
4. 初始化/导入不覆盖已有目标；迁移/恢复受 revision 约束；失败不会静默成功。

**仍然存在的误触发风险**：已认证 owner 连接上的自动化可以主动构造上述请求并把 `confirm` 设为 `true`。没有硬件/人机交互证明或**独立于请求的**用户在场证据可用。当前不添加「自造 token」：同样持有 owner 连接的自动化也可以申请该 token，收益仅是防偶然重放，不是授权隔离。

### 2.8 如何处理重复请求和请求重放？

- `state.initialize` 成功后的相同请求：`target-exists`（不覆盖）。
- `state.import` 成功后的相同请求：`target-exists`（不覆盖）。
- `migration.apply` 成功后的再次请求：`nothing-to-migrate`；旧 revision 的请求会 `revision-conflict`。
- `backups.restore` 用了已被替换的旧 revision 再次请求：`revision-conflict`，不改当前文件。
- `source.select` 同一路径重选、`source.clear`/`settings.reset` 重复执行是设置写入的幂等结果，不改状态文件内容。
- **没有**通用 one-time nonce、请求去重缓存或网络响应丢失后的 exact-once 语义；重试由上述状态检查防重复破坏，UI 需用新快照明确更新 revision。
- 已有 `replayed migrate/restore requests...` 自动化测试；`source/clear` 等重复只改变 Soulheart 设置。

## 3. 方案比较与本轮决定

| 维度 | 方案 A：保留 DSH owner 边界 + 操作级校验 | 方案 B：Soulheart 内部操作授权 | 方案 C：限制数据源路径范围 |
| --- | --- | --- | --- |
| 安全收益 | 依赖 DSH 的已认证 owner；没有虚假的独立权限声明；写操作不暴露为 Agent 工具 | 若获得可信调用主体，能做最小权限；需要真实身份才不是伪安全 | 限制能触达的状态文件路径；防越界；对同 root 内仍无隔离 |
| 兼容性 | 保持现在任意绝对路径、3.4 自动发现与用户布局 | 需要新的授权流程/UI，可能阻碍普通用户与自动化；取决于 DSH API | 会破坏任意路径和旧工作区 layouts；需迁移/opt-in |
| 实现成本 | 低：已有确认/校验/测试；只需如实文档 | 高：需要可靠 principal、凭证/scope 生命周期、UI 授权、审计与测试 | 中高：路径规范化、junction/symlink/UNC/盘符、目录授权 UI、旧配置迁移 |
| 当前可行性 | **可行且已实现** | 当前 DSH `connection.fetch` 没有可靠 Agent/Session 身份，无法独立实现，拒绝伪安全 | 可以设计，但会改变用户约定，未经产品决定不做 |
| 剩余风险 | owner 连接上的任何代码拥有 owner 能力；没有独立角色/路径沙箱 | 若身份来源不可信，会更糟；未验证前不能宣称 | 同目录/同一 root 内仍无 per-Session 权限；不是认证 |

**本轮设计决定：方案 A。** 保留 DSH 已认证 owner 边界、UI 入口、无 Agent 工具、操作级确认与数据校验；明确「不提供独立 Agent/Session/路径级权限隔离」。不实施 B；不实施 C。若产品需要更强的用户能力证明或专用目录，应作为独立设计议题，先确认可用 principal/path 规范与兼容性，再实现。

## 4. 路径相关的剩余风险

- 能使用已认证 owner 连接的调用方可以让 plugin 读取（选择后 snapshot）或写入该 OS 用户可访问的任意合法路径；没有额外沙箱。
- 路径只做 `path.resolve` 与绝对路径检查；不使用 `realpath` 锁定目标 inode，不防同一 OS 用户替换 symlink/junction。这是同用户本地对手，超出本插件权限边界。
- 未对网络/浏览器侧 CSRF 做独立实现；依赖 DSH Connection 的 Host/Origin/credential 校验。未做独立认证渗透测试。
- `confirm:true` 不是身份认证、非重放 token 或同意记录；没有独立审计签名/用户在场证明。

## 5. 测试与状态

- **已实现并由自动化测试验证**：无 Agent tools 静态检查；所有写方法拒绝非布尔 `true`；初始化/导入不覆盖；重复 `migrate`/`restore`；备份名路径防护；异常 envelope、非对象 payload、原型名方法、handler 异常不泄露；`snapshot` 忽略 payload 中伪造 path。
- **已在真实 DSH 环境验证**：隔离 fresh profile 中 Soulheart 插件禁用/重启用、数据源初始化和重启（前轮记录，当前改动不涉及 UI 代码）。未做实际认证绕过或真实 Agent 获取 owner 连接的测试。
- **仅代码检查/未验证**：DSH Connection 的认证实现本身（只依据在线 `cordis_inspect` 约定与官方文档）；实际 OS ACL、junction/symlink race、CSRF 渗透。
- **尚未实现**：方案 B 操作权限；方案 C 路径 allowlist；一次性 nonce/防重放缓存；独立审计。

结论：**可声明「已认证 owner 连接下的受控、用户确认写入」，不可声明「独立权限隔离、每 Session 授权或路径沙箱」。**
