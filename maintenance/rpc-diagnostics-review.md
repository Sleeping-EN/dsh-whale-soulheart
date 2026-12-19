# RPC Diagnostics Review — Soulheart 4.0.1

日期：2026-12-20。基线 commit `bf1cacb`。状态：**CONFIRMED**（问题成立），尚未修代码；本文件给出方案，P1。

## 当前完整链路（已读源码）

| 阶段 | 现状 / 位置 | 问题 |
| --- | --- | --- |
| 请求接收 | `src/host/rpc.js:48-66`，`fetch` 读取 JSON，`parseEnvelope` 检查 `rpcId`/payload | 无独立 requestId；`rpcId` 来自 DSH 调用，只用于响应关联 |
| 参数验证 | `parseEnvelope` 只验外形；各 data-service 方法校验 payload（confirm、path、expectedRevision） | 业务错误 code 尚可定位，但无关联 ID |
| 服务端执行 | `rpc.js:68-86`，handlers 直接调用 dataService；业务失败返回 `{ok:false,code,...}` | 未捕获异常进入下一行 catch |
| 异常捕获 | `rpc.js:87-89`：`catch { result = failure('soulheart/internal', 'The state service could not complete this request.'); }` | **没有日志、没有堆栈/阶段信息、没有 requestId**；仅返回通用消息 |
| 错误响应 | `failure()` (`rpc.js:14-16`) 返回 `{ok:false,error:{code,message,details:{}}}`；第 90 行附回原 rpcId | 没有可用于寻求帮助的诊断号；details 为空 |
| UI 显示 | 客户端按 code 转成人类提示；业务错误有明确中文 | 无法知道是哪次请求、哪个方法、对应服务端日志 |
| 日志/生命周期 | 源文件检索未发现 Soulheart 自己的日志实现、日志路径或清理策略 | 无排障证据保存 |

**已确认 vs 不影响。** 该 catch 只处理意外抛异常；正常的预期错误（例如确认缺失、revision conflict、verify-failed）是 `ok:false` 的业务结果，不在这个 catch。现有没有泄露堆栈的迹象（是好事），但这是“静默”，不是可诊断设计。`rpcId` 可能是宿主生成的关联 id；未读 DSH connection 生成逻辑前，不能把它当成已经做的服务端诊断 id。

## 建议设计（P1，未实现）

### 1. requestId

- 每个请求生成独立的服务端 `requestId`，例如 12 位不可猜测 hex + 8 位时间前缀；**不是身份认证**，不替代 DSH 权限。不能用它查询/重放请求。
- 生命周期：接收 → 服务端日志 → 出错响应（`error.details.requestId`）→ UI；成功请求也可写一条不含 payload 的摘要。
- `rpcId` 可以继续作为协议响应关联； diagnostics requestId 独立存在，避免把宿主内部实现当作稳定接口。

### 2. 结构化日志

- **位置（建议）：** `DSH_HOME/soulheart/logs/rpc-YYYYMMDD.jsonl`；写日志失败不能影响 RPC 主流程。本提议尚未按宿主日志目录规范核验，实现前须确认 DSH_HOME 来源与清理权限。
- **允许字段：** 时间、requestId、method（仅已知白名单）、阶段（receive/dispatch/finalize）、稳定 code、耗时（ms）、结果类别、rpcId 可选。
- **禁止字段：** payload、用户 JSON 文本、state 字段值、文件绝对路径/目录、异常 message/stack 写入 UI 或一般日志（堆栈若需排障只能写受控字段并做路径脱敏）；记忆/私人内容永不进日志。
- **大小/保留：** 仅追加 JSONL，单文件上限 2 MiB + 日切，保留 7 天（这是待确认的建议，不是已定实施）；启动/日切时清理，清理失败不影响主流程。不得包含个人信息。
- **日志自身错误：** 仅吞掉日志失败并继续原业务；不可因日志写坏阻塞写入。上线前测满盘/只读目录。

### 3. 错误响应与 UI

- 统一：`{ok:false,error:{code,message,details:{requestId,retryable?}}}`；保留已有 `soulheart/*` 稳定业务码；未知异常 `soulheart/internal` 保持通用说明，但带 requestId。
- UI：失败卡片显示“错误码 + 中文摘要 + 诊断编号 requestId + 复制安全诊断信息”。不显示完整 stack、不显示路径、不含 payload；复制内容只含时间/requestId/code/方法；用户主动发来帮助。
- 不自动把错误上报网络；不上传数据。不要把 requestId 当认证机制或授权凭证。

### 4. 日志策略文档与验收

- 写 `docs/rpc-diagnostics.md`（待实现后）：路径、字段、轮转、清理、关闭方法、访问权限；让用户知道写什么，并可以删除。
- 测试：注入一个包含秘密字符串和绝对路径的异常 →（a）响应不含这些值/堆栈；（b）UI 只显示编号；（c）日志里能按 requestId 找到同一个 error 类别，且不含秘密；（d）日志目录不可写时 RPC 仍正常；（e）轮转保留数量正确；（f）未授权请求不能通过 requestId 获得数据。
- 不要用“request ID”作为认证；遵循现有 RPC 路由和 DSH 权限边界。

## 风险与顺序

- 日志泄露是新增隐私面；先做隐私测试再上线。若不能保证脱敏，宁可不记异常细节，只记 code + requestId。
- P1 不得阻塞 P0 restore 回滚；建议入 4.0.2/4.0.3，视审查容量决定是否和 P0 同版。
- 版本号：需要新的 patch；本报告不发布，不改变现有 4.0.1 日志行为。
