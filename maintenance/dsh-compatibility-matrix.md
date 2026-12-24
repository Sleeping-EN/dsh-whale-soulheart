# DSH Compatibility Matrix — Soulheart 4.0.1

日期：2026-12-20。审查对象 `bf1cacb`（公开 4.0.1）。  
**状态图例：** VERIFIED = 实际跑过并记录；ALLOWED_UNVERIFIED = 团队明确接受风险且允许安装但未验证；UNSUPPORTED = 不支持；UPGRADE_REQUIRED = 版本不满足需升级；NEEDS_EVIDENCE = 证据不足以分类。

## 当前可声明的事实

- Soulheart `package.json:18`：`engines.dsh = "0.3.0-rc.4"`，`engines.node = ">=22"`。DSH 官方 dsh-doc `dsh-version.md`：安装和激活检查 `engines.dsh`；存在时由它单独决定；不满足返回 `incompatible-version`，带 `runtimeVersion` 与 `requirements`。
- 当前真实 DSH `Runtime.getVersion` = `0.3.0-rc.4`（本次审查环境）。
- Node semver 实测该范围对 `0.3.0-rc.3` 为 false，对 `0.3.0-rc.4` 为 true。
- 官方对比：npm `@deepseek-ai/dsh` rc.3 vs rc.4 除 package.json 完全一致；GitHub tag compare 300 文件里非 package/锁/CHANGELOG 只有 5 个（终端卡片模型、测试、README），`dsh-plugin-manager`、`dsh-base`、`dsh-web-app`、directory-picker、RPC/lifecycle 相关文件仅版本号变化。Release Notes 只提到 rc.4 Bash `description` 兼容性。
- 这支持“rc.3→rc.4 的插件 API 面未观察到变化”，**不**等于“Soulheart 在 rc.3 已通过测试”。目前没有 rc.3 运行、安装、UI、读写/恢复的实际执行记录。

## 建议的声明矩阵（待团队审定；不是当前发布承诺）

| DSH 版本 | 当前 4.0.1 | 证据 | 建议状态 / 行动 |
| --- | --- | --- | --- |
| 0.3.0-rc.4 / Windows | 允许安装；此前发布验证与本次审查环境实际运行 | 4.0.0/4.0.1 发布记录；本次 `getVersion`、semver；此前隔离安装与 UI | VERIFIED。维护此基线；每次 RC 升级重跑 canary |
| 0.3.0-rc.4 / Linux / macOS | 当前 engines 允许（range 不含平台） | 无此平台 4.0.1 运行记录（CI Linux 单测不等于 Desktop 兼容） | NEEDS_EVIDENCE；不要写成已支持平台，UI/文档需诚实说明仅 Windows 验证 |
| 0.3.0-rc.3 / Windows | 当前被 `engines.dsh` 拒绝（semver false） | 官方 compare 无相关 API 改动；无 rc.3 实机安装/运行 | NEEDS_EVIDENCE → 候选 ALLOWED_UNVERIFIED，仅在完成 rc.3 canary 后改范围；否则 UPGRADE_REQUIRED，不得称“必不兼容” |
| 0.3.0-rc.1 / rc.2 / alpha | 当前被拒绝 | 未逐版本比较；无测试 | UPGRADE_REQUIRED（不在支持范围）；不要推广 |
| 0.3.0 正式版 / 0.3.1 / 更高 | 当前被精确范围拒绝 | 若改 `^0.3.0-rc.4` 等范围会接受未逐一验证的版本；官方文档提醒 prerelease 范围行为 | NEEDS_EVIDENCE；不在当前范围。后续可用 DSH 官方 semver 范围表达下界，但要明确后续未逐条验证 |
| 0.2.x 及更早 | 当前被拒绝 | 未比较 | UNSUPPORTED（本轮不扩张） |
| DSH 没装/启动失败 | 无法到达插件检查 | — | 升级/安装前置，解释错误；不能安装成功当运行成功 |

## 兼容范围表达方式

DSH 官方 `dsh-version.md` 要求在 `engines.dsh` 用 SemVer range；以运行版本作为下界并原样保留 prerelease，例如 `^0.2.2-alpha.2` 接受 `0.2.2-rc.1`/`0.2.2`/`0.2.9`，但不接受 `0.3.0`。对于 0.3.0，`^0.3.0-rc.4` 语义上接受 `0.3.0-rc.4`、`0.3.0` 以及 0.3.x 之后版本（上限 <0.4.0）；这会自动接纳尚未实测的 rc.5/patch，所以**范围放宽必须在 canary 与支持矩阵配套之后**。兼容矩阵能表达“已验证/未验证”，`engines.dsh` 本身不能，安装器和文档需要补充。

## 安装失败提示提议

- 在 plugin detail/安装前状态里显示：当前 DSH version、required range、`incompatible-version` 的含义。
- 用人类语言给出“请将 DSH 升级到 0.3.0-rc.4 或查看兼容矩阵（链接）”，不要只说 generic failure。
- 如果将来允许 `ALLOWED_UNVERIFIED`：安装前单独提示“此版本允许安装但未运行验证，遇到问题请报告”，不能与 VERIFIED 混成一档。
- 错误码仍保留 `incompatible-version` + `runtimeVersion` + `requirements`，供 Agent 取得。

## 验证计划（4.0.2 前必须）

1. **rc.3 隔离 canary**（Windows，全新 DSH_HOME，独立 userData）：安装 Soulheart 4.0.2 候选包 -> 启用 -> 打开 Dashboard -> 未配置/已有 rhythm 读取 -> 写入/迁移/恢复 -> 失败注入 -> 卸载/重装。记录 DSH `getVersion`、Node、命令、结果、耗时、截图、hash。
2. **rc.4 回归**：同脚本全套（当前基线），确保未坏。
3. 如宣称其它 OS，另建真实 Desktop 验收（单测不能顶替）。
4. 每次 DSH RC 发布：对比官方释出说明与高频 API 文件，重跑 canary，更新矩阵；未复跑不得把新版本标 VERIFIED。
5. 4.1 Agent 安装前必须读取此矩阵并提示候选状态；安装失败给明确下一步。

## 2026-12-24 addendum — DSH 0.3.0-rc.5

- 当前运行 DSH：`0.3.0-rc.5`（`Runtime.getVersion`/`dsh --version`）；`package.json engines.dsh` 已从精确 `0.3.0-rc.4` 改为 **`^0.3.0-rc.4`**。
- **rc.4 / Windows**：保持 VERIFIED（前序 A4 live run-20261223185331）。
- **rc.5 / Windows：SMOKE_VERIFIED**（不是完整 UI 验收）：临时 `DSH_HOME` 的 sdk-minimal profile 经 `dsh plugin ... add` 安装成功、dump 含 Soulheart host 行、brief boot exit0/stderr空（2.5秒后 stdin EOF）；rc.5 A4 live（run-20261223191347）的 3 次合成心跳与独立拒绝原因/重载行为通过。见 `docs/evidence/dsh-rc5-compat/` 和 `docs/4.2/4.2.0-a4-live-heartbeat.md`。
- 尚未逐项验证的范围：0.3.0 正式版、0.3.1、0.3.x 后续预发布、0.4.x、非 Windows 平台；semver 范围会接纳未来 0.3.x，但不等于逐版本验收。rc.5 的完整 Dashboard/Web UI/RPC 与真实用户场景未复测。
