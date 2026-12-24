# A 作息与内部心跳用户指南

> **4.2.0 已正式发布（2026-12-24）。** 当前公开最新为 4.2.0。本页补充 A 模块配置、授权机制、静默时间与故障处理；主仓库细节见 [A 内部心跳指南](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/docs/4.2/4.2.0-a-product-user-guide.md) 和 [4.2.0 用户指南](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/docs/4.2/4.2.0-user-guide.md)。

## 两层要分开：保存作息 ≠ 授权心跳

- **A 作息配置**（`a-routine.json`）是独立于旧 `rhythm.json` 的配置，包含时区、常规 `sleepAt`/`wakeAt`、临时覆盖与预览周期/锚点偏好。自然语言或 Dashboard 都可预览；**确认保存**只写配置，不授予调度权限，不启用心跳。
- **A 内部心跳**是另一项持续授权：必须由用户单独确认，绑定当前 Host 的一个会话与周期（1–1440 分钟）。保存、导入、撤销或恢复 A 配置都不会自动授权。当前公开最新为 4.2.0。

## 启用路径（Dashboard）

1. 先在 **Soulheart → 作息** 保存有效作息。预览显示时区、跨日窗口、当前计划相态、周期/锚点、预计下一次心跳；这是**预计**，不是运行中的正式计划。
2. 到“A 心跳（正式入口）”卡选择 **宿主列出的会话**和周期，点“查看授权说明”。
3. 读完后点“确认授权启用”。成功状态为“运行中”，会显示正式授权（activationId、会话、周期、版本、配置修订）与**下一次正式计划**；再等合法周期得到结果。
4. 取消：先撤销 Host 授权再清 timer；重复取消等幂等。暂停：保留授权但不产生后续事件。恢复：只在同授权、当前配置修订和绑定会话仍有效时成功；下一合法时点按原锚点重算，不补过去没跑的周期。

## 授权与权限机制

- **两个入口共用同一服务/权限判断**：Dashboard 的 `heartbeat.*` RPC 必须携带真实确认 (`confirm:true`)；Agent 工具 `soulheart_heartbeat_status/authorize/pause/resume/cancel` 里，除只读 status 外都必须先经过 **Host 审批**（`allowed-once`）。模型不能自己声明确认或选择绑定会话；会话取当前可信执行上下文的会话 id。
- **一份隔离配置最多一条活动策略**；有当前 activation 时同参数重复授权是幂等的，不同参数不会悄悄替换。
- **版本绑定**：activation 记录授权版本、计划归属（账本中是 `soulheart-a-heartbeat-plan-N` 记账标识，**不是 DSH schedule 任务**）、配置修订、host/config/ledger 身份、绑定会话和 anchor。配置变化或绑定会话失效会阻止后续接收；要恢复须按显示的原因处理（配置改动后需重新确认授权）。
- **撤销优先**：撤销写 Host context 的 tombstone 并先于 timer 清理；只恢复旧 `a-heartbeat-ledger.json` 不能复活已取消的授权。真正首装重复取消是 alreadyOff；Host 仍有授权但账本缺失时界面显示“需要处理”，必须先确认取消，取消会持久撤销该绑定的授权。
- **无外部副作用**：正式 A 心跳只产生本地内部节律事件；不发消息、不唤醒 Agent、不调用模型、不创建或修改 DSH 原生 `dsh-schedule` 任务。G 主动沟通不在此功能中。

## 静默时间与正常/恢复规则

- 作息窗为 `[sleepAt, wakeAt)`；支持跨日。时区使用 IANA 时区；DST 的 gap/ambiguous 按主仓库 A1 规则处理（gap 顺延、ambiguous 取较早实例；无效零长窗口停止该次触发，不推成全天）。显式临时覆盖按本地日期窗口替换。
- **静默窗**：普通到期回调被 `quiet-window` 拦下，不产生内部事件；仍按 anchor 计算并 arm 下一合法时点。不会因为静默而积压补发。
- **普通回调宽限**：用户已批准的规则是到期后 0–5000ms 可接收一次；>5000ms 是 `overdue`，不补发；早到不接收。
- **重启对账**：先 `reconcileAfterRestart` 再 arm。任何正的迟到都按 missed 记（不因普通 5 秒宽限通过）；恰好到期仍要过全部检查（配置、授权版本、会话等）。退出再启动不会重启已错过的周期，也不补发积压。
- 下一次计划（正式）只在运行中显示；预览的周期/锚点只是只读预测，与授权 anchor 分开。

## 故障与处理

| 状态/原因 | 含义与建议 |
| --- | --- |
| `routine-config-missing` / `-invalid` / `-unavailable` | 还没有有效 A 作息或不可读。先检查配置/重新预览保存；不会运行。 |
| `session-missing` / `session-check-failed` / `session-unavailable` / `session-validator-unavailable` | 绑定会话不存在、查询失败或宿主不能验证。心跳暂停/停止，接收前已阻止，不会留下 accepted；确认会话状态后再恢复，否则重新选会话并授权。 |
| `configuration-changed` | 当前配置修订与授权时不同。旧授权暂停/不能恢复，需要重新确认授权（保存/撤销作息的预览提示会说明）。 |
| `authorization-revoked` | 你已取消或旧授权已撤销；重新启用要重新确认，旧账本不可复活。 |
| `activation-not-registered` / `activation-registration-mismatch` / `activation-state-mismatch` | 账本与 Host 登记的授权不一致；保持停止，保留文件，不要手改账本。 |
| `ledger-invalid` | 心跳账本损坏/版本不支持，保持停止、不伪造状态。保留备份、检查或从可靠备份恢复。 |
| `host-authorization-without-ledger` | Host 仍有绑定授权但账本缺失/无当前 activation。界面显示“需要处理”、只能取消；不要直接重授权。取消会先撤销 Host 授权，再清 timer。 |
| `timer-unavailable` / `timer-schedule-failed` / `timer-arm-failed` | 宿主 timer 不可用或启动失败；授权会暂停或保持停止并在界面显示错误，不假报“运行中”。 |
| `timer-cleanup-failed` | timer disposer 清理失败；界面同时显示授权是否已撤销/暂停及清理错误，不能当清理成功。可再次取消。 |

页面还会显示最近结果：`internal-event-accepted`（内部事件已接受）、`blocked`（例如 session-missing、quiet-window、stale-callback）或 `missed`（overdue）。**内部事件 accepted 不是“用户收到消息”**。更多验证范围与未验证边界见 [功能状态与边界](https://github.com/Sleeping-EN/dsh-whale-soulheart/wiki/Scope-and-Status)。

## 常用自然语言

- “以后 23 点睡，早上 7 点起” → 先预览，再按宿主审批确认保存。
- “把 A 心跳启用，每小时一次” → 工具需 Host 审批；确认后才会启用。
- “暂停 A 心跳” / “恢复 A 心跳” / “取消 A 心跳授权” → 同样要宿主审批。
- “停一下”对 A 内部心跳工具只暂停 A 心跳，不删除作息、不停止其他服务；对象不清楚时请说清楚“暂停 A 心跳”。保存作息从不自动授权。

## 未验证与边界

真实隔离证据覆盖 Windows、DSH 0.3.0-rc.4/rc.5、临时 DSH_HOME、合成会话、真实 Host timer、进程重启、加载器重载、授权失效/账本缺失等；**未**逐一手工点击真实浏览器 Dashboard，未测系统休眠、硬杀/断电、其他 DSH 版本或平台、真实用户数据/消息。C/F/G/H-2 等其它模块与记忆运行时不属本版本。
