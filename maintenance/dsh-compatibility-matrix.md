# DSH 兼容矩阵 — Soulheart 4.11.1

日期：2026-12-28。对象：4.11.1 DSH 双版本兼容正式版；上一正式版为 4.11.0。最终发布 tgz 的身份、实测结果与证据位置见包外发布回执和 [4.11.1 验证记录](../docs/4.11/4.11.1-verification.md)。

**状态：** VERIFIED = 在对应真实 Host 上安装、启动并记录；RETAINED = 保留既有支持并核对声明，但本版未重跑该版本实机；ALLOWED_UNVERIFIED = 版本范围接受但未做版本级实测；UNSUPPORTED = 版本声明拒绝；NEEDS_EVIDENCE = 证据不足。

## 当前声明

- `package.json` 的 `engines.node = ">=22"`，`engines.dsh = "^0.3.0-rc.4 || 0.4.0-rc.1"`。
- DSH 安装/激活只由 `engines.dsh` 单独决定。DSH 的兼容性判断使用 `semver.satisfies(runtimeVersion, range, { includePrerelease: true })`。
- 本版真实 Host：Windows x64 上的 DSH **0.3.0-rc.5** 与 **0.4.0-rc.1**；宿主运行时自带 Node.js **v24.22.3**，系统 Node.js **v24.21.0**。0.4 插件管理器的版本解析依赖 `semver 7.8.6`。
- 0.4 侧只精确新增 `0.4.0-rc.1`；不宣称 `0.4.0-rc.2`、`0.4.0` 正式版、`0.4.1` 或整个 0.4 系列。0.3 侧保留原有范围支持的版本，但范围接纳不等于逐版本实机验收。

## 版本矩阵

| DSH 版本 | Windows 真实 Host | `engines.dsh` | 证据与限制 |
| --- | --- | --- | --- |
| 0.2.x、0.3.0-rc.3 及更早 | 不接受 | 拒绝 | 低于既有 `^0.3.0-rc.4` 下界；不纳入支持。 |
| 0.3.0-rc.4 / Windows | RETAINED；本版未重跑实机 | 接受 | 既有 4.0.1/4.10 等的 0.3 接口与范围保留；本版核对相关接口无新增调用点，但最终 4.11.1 发布包未在该版本实机安装。 |
| 0.3.0-rc.5 / Windows | **VERIFIED** | 接受 | 最终发布包用于 C01/C02/C07/C09 的安装、重启、数据核对与插件往返；旧宿主验收路径、C03–C08 验收包与计时器证据见验证记录。 |
| 0.3.0 正式版、0.3.x 后续版本 | ALLOWED_UNVERIFIED | 接受 | 既有 `^0.3.0-rc.4` 范围在 `includePrerelease: true` 下继续接纳；本版未对这些版本做 Host 安装或运行，不作逐版本声明。 |
| 0.4.0-rc.1 / Windows | **VERIFIED** | 接受 | 最终发布包用 0.4 插件管理器正常安装、启动、重启；旧档、多目录、工具、提示和计时器等按 C01–C08 记录（C03–C08 使用同运行时源码的验收包）。 |
| 0.4.0-rc.2、0.4.0-rc.3、0.4.0 正式版 | UNSUPPORTED | 拒绝 | 不被精确范围 `0.4.0-rc.1` 接纳，也不被旧 `^0.3.0-rc.4` 接纳；由实际 0.4.0-rc.1 运行时的兼容性解析器核对。未运行这些版本本身。 |
| 0.4.1-rc.1、0.4.1、0.5.0-rc.1 | UNSUPPORTED | 拒绝 | 同上，仅在 0.4.0-rc.1 运行时的解析器上核对。 |
| Linux / macOS | NEEDS_EVIDENCE | 范围不区分平台 | 本版没有非 Windows 的真实 Host 或 UI 实装记录；CI Linux 单测不等于 Desktop 兼容。 |

### C09：实际解析器核对

用 DSH 0.4 和 0.3 安装内各自的 `dsh-app-boot.evaluatePluginCompatibility`（两者均带 `includePrerelease: true`）及 0.4 的 `semver 7.8.6` 对同一份插件 manifest 做交叉核对，结果一致：

- 新范围保留旧 `^0.3.0-rc.4` 接纳的全部测试版本（含 rc.4、rc.5）；`0.3.0-rc.3` 在两个范围下都被拒绝。
- 新范围接受 `0.3.0-rc.4`、`0.3.0-rc.5`、`0.4.0-rc.1`；拒绝 `0.4.0-rc.2`、`0.4.0-rc.3`、`0.4.0`、`0.4.1-rc.1`、`0.4.1`。
- 原版 4.11.0 的 `^0.3.0-rc.4` 在 0.4.0-rc.1 运行时被判定不满足；这解释了 DSH 0.4 跳过/拒绝原版 4.11.0 的 `incompatible-version`，也说明不能靠放宽声明代替真实运行验证。
- 证据：QA `evidence/C09-range-matrix.json`（实际 semver 7.8.6、两个 Host 的 evaluator 与 14 个运行时版本逐行结果）。最终发布包在两台真实 Host 的接受情况另见 C01/C09 实装记录。

## DSH 0.4 变化与 Soulheart 实际适配

| 变化 | 实际调用点 | 处理与限制 |
| --- | --- | --- |
| `workspace` 存储 v2→v3，`Workspace` 不再有 `path` | `c-mood-workspace.js` 的工作区清单、默认工作区、按会话解析和受信作用域 | 优先使用 `workspaceRegistry.environments.mainDirectory(defaultEnvironmentId)`；0.3 继续用 `workspace.path`。宿主自带迁移保留，不重复改写 `workspace.json`。 |
| 工作区可含多个目录、重排主目录、同主目录可有多个工作区 | 逻辑工作区 id 与所有业务账本的 `workspaceId` | 首次 0.4 加载以旧主目录 hash 生成逻辑 id，并将 DSH 工作区 id 与逻辑 id/旧根持久化到 `workspace-bindings.json`；之后按 DSH 工作区 id 保持身份。共享主目录、损坏绑定或根目录不可解析时 fail-closed，不使用或新建替代档案。 |
| Session 归属按 DSH 工作区 id，不再按 Session 当前目录 | `forSession`、`scopes`、`defaultDiaryScope` | 0.4 只按 `resolveBySession` / 记录的工作区 `sessionIds` 解析；不再用当前目录猜测归属。未记录归属的 Session 不借用其它工作区档案。0.3 保留旧行为。 |
| 计时器服务键改为 `std:timer` | `host-timer.js` 的 `pickHostTimer` | 先取 `std:timer`，旧宿主回退 `timer`；二者都必须提供 `.timeout`。真实 0.4 宿主已通过 A 授权与到期路径核对。 |
| Cordis 事件选项改变 | 扫描 `ctx.on/once` | Soulheart 无该调用点；无需适配，也不声称覆盖上游全部事件行为。 |
| 工具注册、系统提示挂接与 Session 生命周期 | 既有 `ctx.inject(['tools'])`、`systemPrompt.section`、Host 快照与连续性作用域 | 未改业务协议；在最终 0.4 真实 Host 上用工具执行与提示组装探针核对，范围见验证记录。 |
| 宿主真实上下文压缩 | 无 Soulheart 自建压缩器 | 真实压缩需要真实付费模型，本版未执行；只记录提示组装与以无历史新会话/重启重新组装对压缩后状态的近似，不宣称真实模型压缩效果。 |

## 升级顺序与边界

- **推荐：** DSH 0.3 上先安装 4.11.1 → 退出宿主 → 升级到 0.4.0-rc.1 → 启动。
- **已先升级宿主：** 0.4 跳过仍声明 `^0.3.0-rc.4` 的 4.11.0 并记录 `incompatible-version`，宿主自身将 workspace v2 迁到 v3；在 0.4 安装 4.11.1 后重启。首次加载建立身份绑定并读取旧档。不得用风险豁免代替兼容修复。
- 0.4 迁移后的 `$DSH_HOME` 不交回 0.3 直接写入；宿主降级演练只用升级前隔离副本。旧宿主上的 4.11.1→4.11.0→4.11.1 插件往返单独验证，不冒充宿主降级。
- 新宿主卸载、重启、重装与无重复提示挂接单独核对；旧档数据 ID/状态与最终包身份以验证记录和回执为准。

## 沿用范围、未测与不做的事

- 兼容不改变业务权限：I/H/F/J/C/A/G 的既有授权、数据边界与用户确认保持不变；`workspace-bindings.json` 只做身份关联。升级不恢复被撤销的执行授权，不自动重绑不可信目录。
- 0.3.0-rc.4 实机未重跑；其他 0.3.x、所有非 Windows 平台、DSH 0.4.0-rc.2 及之后的 0.4 版本未实测且不在声明内。
- 真实上下文压缩与真实跨模型效果仍未验证；V06/Q424 边界不变。Q424 保持 P00 长期研究，不启动 4.12，不实现长期分支。
- 自然语言快捷语句仍是确定性关键词匹配，不因 0.4 兼容变为通用自然语言理解。
