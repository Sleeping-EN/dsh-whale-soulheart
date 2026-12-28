# DSH 兼容矩阵 — Soulheart 4.13.0（本地候选）

日期：2026-12-28。对象：**4.13.0 本地候选**（尚未正式发布，待独立专项复审）；**公开稳定版仍是 4.12.0**。DSH 兼容范围继承 4.11.1 / 4.12.0，**本候选未改变范围**。RC2 的真实 Host/UI QA 已在 Windows x64 的 DSH **0.4.0-rc.1**（主流程）与 **0.3.0-rc.5**（短链）上完成，V02/V03/V11 为部分通过并披露限制。4.13.0 R1 最终本地候选包的身份、最终 TGZ 哈希与最终 check/pack/publish dry-run 记录以外部 R1 回执和 [4.13.0 验证记录](../docs/4.13/4.13.0-verification.md) 为准；**RC2 不是最终包**。B/D/E 仍为部分实现。

**状态：** VERIFIED = 在对应真实 Host 上安装、启动并记录；RETAINED = 保留既有支持并核对声明，但该版本本轮未重跑实机；ALLOWED_UNVERIFIED = 版本范围接受但未做版本级实测；UNSUPPORTED = 版本声明拒绝；NEEDS_EVIDENCE = 证据不足。

## 当前声明

- `package.json`（4.13.0 本地候选）的 `engines.node = ">=22"`，`engines.dsh = "^0.3.0-rc.4 || 0.4.0-rc.1"`，与 4.12.0 相同。
- DSH 安装/激活只由 `engines.dsh` 单独决定。DSH 的兼容性判断使用 `semver.satisfies(runtimeVersion, range, { includePrerelease: true })`。
- RC2 真实 Host/UI 验收环境：Windows x64；DSH 0.4.0-rc.1 用于主流程（B/D/E 手动能力、G 提醒、Guide、退出与旧用户往返等 V01–V11 范围），DSH 0.3.0-rc.5 用于短链（B/D/E 各一次真实 UI 操作与 Guide 退出预览/确认）。隔离 DSH home 与合成 profile/工作区；4.12.0 正式包只读用于旧用户往返的 4.12 阶段。V02/V03/V11 的覆盖限制、缺陷关闭与证据见验证记录。
- 0.4 侧仍只精确声明 `0.4.0-rc.1`；不宣称 `0.4.0-rc.2`、`0.4.0` 正式版、`0.4.1` 或整个 0.4 系列。0.3 侧范围接纳不等于逐版本实机验收。
- 4.13.0 RC2 QA 的过程与断言证据：`evidence/RC2-qa-summary.md`、`evidence/phase2-run-0413.json`、`evidence/vmatrix-0413.json`；最终本地候选包与最终 TGZ 身份不在 RC2 记录中给出。
- **4.13.0 R1 定向修复**：B 睡眠补记/进行中纠正重叠拒绝与 E 满月显式起算一致性校验已纳入；DSH 版本范围与 `engines` **未变**。最终 R1 包身份、最终 check/pack/publish dry-run 与 V02/V06/V08 受影响路径包上复验见外部 R1 回执；本矩阵的 VERIFIED 行继续继承 RC2 证据，不新增 R1 通过结论。

## 4.13.0 本地候选的真实 Host 状态（RC2）

| DSH 版本 | 4.13.0 RC2 在 Windows 真实 Host | `engines.dsh` | 证据与限制 |
| --- | --- | --- | --- |
| 0.2.x、0.3.0-rc.3 及更早 | 不接受 | 拒绝 | 低于 `^0.3.0-rc.4` 下界；范围未变。 |
| 0.3.0-rc.4 / Windows | RETAINED；RC2 未重跑 | 接受 | 保留既有 0.3 接口与范围；4.13.0 RC2 未在该版本实机安装或运行。 |
| 0.3.0-rc.5 / Windows | **VERIFIED（RC2 短链）** | 接受 | RC2 tarball 在隔离 home 完成 B/D/E 各一次真实 UI 操作、Guide 退出预览/确认（prompt injection verified-off）并保留 B/D/E 状态文件；见 `evidence/short-0413-short030.json`。 |
| 0.3.0 正式版、0.3.x 后续版本 | ALLOWED_UNVERIFIED | 接受 | 既有范围继续接纳；4.13.0 RC2 未逐版本实测，不作逐版本声明。 |
| 0.4.0-rc.1 / Windows | **VERIFIED（RC2 主流程）** | 接受 | RC2 tarball 在隔离 home 完成主流程 QA：V01/V04–V10 通过，V02/V03/V11 部分通过并披露限制；含 4.12.0 只读旧用户往返与真实 UI。见 `evidence/bde-0413-main040.json`、`evidence/ui-scope-0413-main040.json`、`evidence/v0413-verdicts.json` 与验证记录。 |
| 0.4.0-rc.2、0.4.0-rc.3、0.4.0 正式版 | UNSUPPORTED（范围） | 拒绝 | 不被精确 `0.4.0-rc.1` 范围接纳；这些版本本身未运行。 |
| 0.4.1-rc.1、0.4.1、0.5.0-rc.1 | UNSUPPORTED（范围） | 拒绝 | 同上；范围未变。 |
| Linux / macOS | NEEDS_EVIDENCE | 范围不区分平台 | RC2 没有非 Windows 的真实 Host/UI 记录；CI 单测不等于 Desktop 兼容。 |

### 沿用 4.11.1 的实际解析器核对（历史）

4.11.1 已用 DSH 0.4 和 0.3 安装内各自的 `dsh-app-boot.evaluatePluginCompatibility`（两者均带 `includePrerelease: true`）及 0.4 的 `semver 7.8.6` 对同一份插件 manifest 做交叉核对，结果一致；4.12.0 与 4.13.0 RC2 未改变兼容范围，本轮不重复解析器矩阵：

- 新范围保留旧 `^0.3.0-rc.4` 接纳的全部测试版本（含 rc.4、rc.5）；`0.3.0-rc.3` 在两个范围下都被拒绝。
- 新范围接受 `0.3.0-rc.4`、`0.3.0-rc.5`、`0.4.0-rc.1`；拒绝 `0.4.0-rc.2`、`0.4.0-rc.3`、`0.4.0`、`0.4.1-rc.1`、`0.4.1`。
- 原版 4.11.0 的 `^0.3.0-rc.4` 在 0.4.0-rc.1 运行时被判定不满足；这解释了 DSH 0.4 跳过/拒绝原版 4.11.0 的 `incompatible-version`，也说明不能靠放宽声明代替真实运行验证。
- 证据保留在 4.11.1 验证与发布记录中；4.12.0 公开稳定版在真实 Host 的接受与实测记录见下方历史；4.13.0 RC2 的真实 Host/UI 结果见其验证记录。彼此不互相替代。

## 4.12.0 公开稳定版实测记录（历史，不冒充 4.13.0 验收）

以下为 4.12.0 发布时记录；4.13.0 RC2 的真实 Host/UI 验收见上方，不把以下历史记录当作 4.13.0 的验收。

| DSH 版本 | Windows 真实 Host（4.12.0） | `engines.dsh` | 证据与限制 |
| --- | --- | --- | --- |
| 0.2.x、0.3.0-rc.3 及更早 | 不接受 | 拒绝 | 低于既有 `^0.3.0-rc.4` 下界；不纳入支持。 |
| 0.3.0-rc.4 / Windows | RETAINED；4.12.0 未重跑实机 | 接受 | 既有 0.3 接口与范围保留；最终 4.12.0 发布包未在该版本实机安装，兼容范围与 4.11.1 相同。 |
| 0.3.0-rc.5 / Windows | **VERIFIED（4.12.0）** | 接受 | 最终 4.12.0 发布包用于 Guide 短链、方案、分项回退与退出复验；DSH 双版本基础安装/提示/计时证据继承 4.11.1 C01–C09。 |
| 0.3.0 正式版、0.3.x 后续版本 | ALLOWED_UNVERIFIED | 接受 | 既有 `^0.3.0-rc.4` 范围在 `includePrerelease: true` 下继续接纳；4.12.0 未对这些版本做 Host 安装或运行，不作逐版本声明。 |
| 0.4.0-rc.1 / Windows | **VERIFIED（4.12.0）** | 接受 | 最终 4.12.0 发布包用于旧鱼接入/反馈/退出、R1 修复、V09 重装与新会话、V10 往返和多目录工作区；工具、提示与计时基础证据继承 4.11.1 C01–C08。 |
| 0.4.0-rc.2、0.4.0-rc.3、0.4.0 正式版 | UNSUPPORTED | 拒绝 | 不被精确范围 `0.4.0-rc.1` 接纳，也不被旧 `^0.3.0-rc.4` 接纳；由实际 0.4.0-rc.1 运行时的兼容性解析器核对。未运行这些版本本身。 |
| 0.4.1-rc.1、0.4.1、0.5.0-rc.1 | UNSUPPORTED | 拒绝 | 同上，仅在 0.4.0-rc.1 运行时的解析器上核对。 |
| Linux / macOS | NEEDS_EVIDENCE | 范围不区分平台 | 4.12.0 没有非 Windows 的真实 Host 或 UI 实装记录；CI Linux 单测不等于 Desktop 兼容。 |

## DSH 0.4 变化与 Soulheart 实际适配（4.11.1/4.12.0 与 4.13.0 RC2）

4.13.0 RC2 未改变这些接口调用点或业务协议，并在真实 0.4.0-rc.1 上完成主流程 QA（V02/V03/V11 的覆盖限制见验证记录）。

| 变化 | 实际调用点 | 处理与限制 |
| --- | --- | --- |
| `workspace` 存储 v2→v3，`Workspace` 不再有 `path` | `c-mood-workspace.js` 的工作区清单、默认工作区、按会话解析和受信作用域 | 优先使用 `workspaceRegistry.environments.mainDirectory(defaultEnvironmentId)`；0.3 继续用 `workspace.path`。宿主自带迁移保留，不重复改写 `workspace.json`。 |
| 工作区可含多个目录、重排主目录、同主目录可有多个工作区 | 逻辑工作区 id 与所有业务账本的 `workspaceId` | 首次 0.4 加载以旧主目录 hash 生成逻辑 id，并将 DSH 工作区 id 与逻辑 id/旧根持久化到 `workspace-bindings.json`；之后按 DSH 工作区 id 保持身份。共享主目录、损坏绑定或根目录不可解析时 fail-closed，不使用或新建替代档案。 |
| Session 归属按 DSH 工作区 id，不再按 Session 当前目录 | `forSession`、`scopes`、`defaultDiaryScope` | 0.4 只按 `resolveBySession` / 记录的工作区 `sessionIds` 解析；不再用当前目录猜测归属。未记录归属的 Session 不借用其它工作区档案。0.3 保留旧行为。 |
| 计时器服务键改为 `std:timer` | `host-timer.js` 的 `pickHostTimer` | 先取 `std:timer`，旧宿主回退 `timer`；二者都必须提供 `.timeout`。真实 0.4 宿主已通过 A 授权与到期路径核对（4.11.1 证据，4.13.0 RC2 主流程沿用）。 |
| Cordis 事件选项改变 | 扫描 `ctx.on/once` | Soulheart 无该调用点；无需适配，也不声称覆盖上游全部事件行为。 |
| 工具注册、系统提示挂接与 Session 生命周期 | 既有 `ctx.inject(['tools'])`、`systemPrompt.section`、Host 快照与连续性作用域 | 未改业务协议；4.11.1/4.12.0 在真实 0.4 Host 上用工具执行与提示组装探针核对；4.13.0 RC2 在真实 0.4.0-rc.1 主流程中再次使用这些接口（覆盖限制见验证记录）。 |
| 宿主真实上下文压缩 | 无 Soulheart 自建压缩器 | 真实压缩需要真实付费模型，未执行；只记录提示组装与以无历史新会话/重启重新组装对压缩后状态的近似，不宣称真实模型压缩效果。 |

## 升级顺序与边界

- **4.13.0 本地候选：** 从公开稳定版 4.12.0 升级；先备份 DSH profile 与 `$DSH_HOME/soulheart/`（含 4.13 新建的三个状态文件），再在隔离 profile 安装。RC2 已在 Windows x64 完成 0.4.0-rc.1 主流程与 0.3.0-rc.5 短链的真实 Host/UI 验收；在同一个隔离 0.4 home 完成 4.12.0→RC2→4.12.0→RC2 的插件往返（V10）。兼容范围未变；V02/V03/V11 限制、R1 最终包身份与受影响路径复验以验证记录和外部 R1 回执为准。
- **回退到 4.12.0：** 4.12.0 不认识也不会主动清理 `sleep-dream-state.json`、`day-plan-state.json`、`date-occasion-state.json`，**不要期待 4.12.0 读取 4.13 独有状态**，也不要为了回退删除它们；否则再次升级会丢失这些记录。V10 中 4.12 阶段只读旧的 rhythm/persona/A 作息与真实 4.12 集成方案，新 B/D/E 文件保留在磁盘、重新升级到 4.13 后才再次读取。版本切换的具体插件管理行为以 DSH 和隔离验收为准。
- **DSH 0.3→0.4（历史顺序，4.12.0 记录）：** 推荐先在 0.3 安装目标版本 → 退出宿主 → 升级到 0.4.0-rc.1 → 启动；已先升级宿主时，0.4 会跳过仍声明 `^0.3.0-rc.4` 的 4.11.0 并记录 `incompatible-version`，宿主自身将 workspace v2 迁到 v3，再在 0.4 安装目标版本并重启。不得用风险豁免代替兼容修复。
- 0.4 迁移后的 `$DSH_HOME` 不交回 0.3 直接写入；宿主降级演练只用升级前隔离副本。4.13.0 RC2 未执行 DSH 宿主降级（0.4→0.3）或跨版本宿主迁移演练；已在 0.4.0-rc.1 主流程和 0.3.0-rc.5 短链上分别验证插件与数据行为。
- 4.13.0 RC2 完成了退出后 Host 重启与数据保留（V11）；卸载/重装不在本轮补充验证范围。历史 4.12.0 记录见 [4.12.0 验证记录](../docs/4.12/4.12.0-verification.md)。

## 未测与不做的事

- 兼容不改变业务权限：I/H/F/J/C/A/G 的既有授权、数据边界与用户确认保持不变；`workspace-bindings.json` 只做身份关联。升级不恢复被撤销的执行授权，不自动重绑不可信目录。
- 4.13.0 RC2 的真实 Host/UI 验收范围为 Windows x64 的 DSH 0.3.0-rc.5（短链）与 0.4.0-rc.1（主流程）；V02/V03/V11 为部分通过并披露限制；B/D/E 仍为部分实现；不宣称其他 0.4 版本、rc.4 本轮重跑或非 Windows 平台。
- 真实上下文压缩与真实跨模型效果仍未验证；V06/Q424 边界不变。Q424 保持 P00 长期研究，4.13.0 仅为本轮 B/D/E 本地候选，不启动 4.14 或 5.0。
- 自然语言快捷语句仍是确定性关键词匹配，不因 4.13.0 新增三条短句变为通用自然语言理解；真实模型工具调用不在本轮验证范围。
- R1 最终本地候选包的 check/pack/publish dry-run、包身份、SHA-256、条目与隐私记录以外部 R1 回执为准；本矩阵不给出最终哈希，也不把 RC2 当作最终包。
