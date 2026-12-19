# Candidate 4.0 — 第二轮独立审查整改报告

> **第三轮更新**：本报告记录的第二轮结论（当时“没有跨进程锁、没有 CAS”与 barrier 双方成功的反例）是第二轮结束时的历史事实。第三轮已实现并测试 Windows 命名管道锁；当前状态、验证与仍有限制请看 [第三轮收尾报告](candidate-4.0-round3-finalization.md)。不要用第二轮旧数字描述第三轮实现。

> 审查对象：独立审查包 `Soulheart-Candidate-4.0-review-kit-839cf73.zip` / commit `839cf73`  
> 整改日期：2026-12-19  
> 整改代码/测试基线：见 [版本基线](candidate-4.0-baseline.md) 的第二轮章节与最终回执；本报告由实现方编写，不是独立审查结论。  
> 结论：**保持 Candidate 4.0，不发布 4.0.0；Phase 0 仍未通过、自动心跳继续关闭。**

## 1. 审查意见复现与根因

在独立审查官环境中：

- `npm run build:check` 通过；文档检查通过（30 Markdown / 230 链接 / 14 JSON）。
- `npm test` 识别到 **76 项：75 通过、1 失败**；唯一失败是 Ajv 依赖无法加载，且 `npm ci` 因网络超时未完成。

我们在一份**没有 `node_modules` 的干净副本**中重现了同一结果：

```text
FAIL tests\schema-consistency.test.mjs
ERR_MODULE_NOT_FOUND: Cannot find package 'ajv' imported from ...\scripts\check-schema-consistency.mjs
tests 76 / pass 75 / fail 1
```

根因不是 `package.json` 把 Ajv 放错位置：Ajv 一直位于 `devDependencies`，`package-lock.json` 也解析到 8.20.0 / 3.0.1。问题是**交付包仍要求审查环境从 registry 安装 devDependencies 才能运行交叉验证**；独立环境 registry 超时后，4 个 Schema 测试整文件导入失败，Node 的计数变成 1 个文件级失败（79 − 4 + 1 = 76 项）。开发者环境的安装成功不代表审查环境可复现。`npm ci` 超时是环境阻塞，不能写成测试通过；但测试不能只依赖“网络这时能用”。

## 2. P0 — 依赖与测试可复现性修复

### 已实现并由自动化测试验证

- `package.json` 的 `devDependencies` 精确钉住：`"ajv": "8.20.0"`、`"ajv-formats": "3.0.1"`；lockfile 根声明、resolved version 与 integrity 一致；Ajv 不在 runtime `dependencies`。
- `vendor/ajv-standalone.mjs` 是由锁定版本构建的单文件**离线 Ajv + ajv-formats**；`vendor/ajv-standalone.LICENSES.txt` 收录 6 个 MIT 包的许可证原文，`vendor/README.md` 记录生成来源。它只被 `scripts/check-schema-consistency.mjs` 在 npm `devDependencies` 缺失时使用，绝不跳过 Ajv；有 npm 依赖时仍先导入 devDependencies。
- 交叉验证输出明确打印使用的是 `npm devDependencies` 还是 `vendored offline fallback`，不再让“依赖缺失导致测试文件崩溃”变成隐晦失败。
- 回归测试覆盖：`package.json`/lockfile 精确版本断言；在无 `node_modules` 的临时目录仅复制 protocol/examples/vendor/script，仍运行 Ajv 得到 0 差异。

### 实测状态

- **无 `node_modules` 的干净副本**：`npm test` → **86 项，86 通过，0 失败，0 跳过**；Ajv 走 vendored fallback，**没有跳过**。
- **干净副本 `npm ci`** → 退出码 0（本机测约 1.2 秒，安装 6 个包）；随后 `npm test`、`npm run build:check`、`npm run check` 通过（日志见 `docs/evidence/round-2-remediation/`）。
- **环境说明**：独立审查官当时 `npm ci` 网络超时属于该环境阻塞；我们的修复让测试在安装失败时仍可运行交叉验证，同时保留“正常有网时 npm ci 使用声明包”的路径。

### 状态标签

- 已实现并由自动化测试验证：精确版本声明、lockfile 一致性、缺包回退运行 Ajv。
- 已在当前开发机干净副本实测：无 `node_modules` 的完整测试；`npm ci` + 完整检查。
- 独立审查环境：未由我们代跑；其当时的网络超时无法由仓库修复，但不再是测试可复现性的前提。

## 3. P1 — Schema 一致性重新验证

- `npm run protocol:crosscheck`：**55 例，0 个接受/拒绝对差异，0 个期望失败**；全部用例的输入、custom 接受/拒绝、Ajv 接受/拒绝、错误路径记录由 `--json` 导出。
- 覆盖：合法数据、旧无版本/显式版本、必需字段缺失、错误类型、未知顶层与嵌套扩展字段、日期格式、HH:mm、带偏移日期时间、闰日/闰秒/边界日、版本不兼容、枚举/pattern。
- “不支持的 Schema 关键字”由关键字覆盖测试发现：测试会收集 schema 使用的全部关键字；新增未支持关键字即失败；另有显式反例证明单靠 custom 的未知关键字会被忽略，因此必须由覆盖守卫拦住。
- 修复历史（上一轮已发现并回归）：0000–0099 年、UTC 闰秒、空格分隔日期时间。本轮继续由 55 例覆盖。
- 详细报告：[Schema 一致性报告](candidate-4.0-schema-consistency.md)。完整 JSON 实测记录见 `docs/evidence/round-2-remediation/schema-crosscheck-55.json`。

## 4. P2 — RPC 授权威胁模型与决定

新的专门文档：[RPC 威胁模型与授权设计决定](candidate-4.0-rpc-threat-model.md)。

**设计决定：方案 A（保留 DSH owner 边界 + 操作级校验与确认）。** 当前 DSH 只暴露 owner principal，没有可靠 Agent/Session 身份；不能把自造 flag/token 包装成独立权限隔离。

- 不实施方案 B（内部身份授权）：缺少可信调用主体，实现只会是伪安全。
- 不实施方案 C（路径 allowlist）：会破坏任意绝对路径和旧用户布局；未来可在独立设计中评估 opt-in 目录。
- 所有写操作仍只在 Dashboard 数据源页由用户动作触发；无 Agent 工具、无全局 Prompt、无定时器。
- `source.select` 只写设置；状态写入是独立方法，分别有目标不存在、Schema、revision、备份名等前置条件。
- 已认证 owner 连接上的自动化仍可直接构造 `confirm:true` 请求；这不是独立身份认证。文档与用户说明明确披露，不能宣称 Agent/Session 权限隔离。
- 重放：重复 initialize/import → `target-exists`；重复 migrate → `nothing-to-migrate`；重放旧 revision 的 restore → `revision-conflict`；已新增自动化回归测试。没有通用 nonce 或防重放缓存。

## 5. P3 — 跨进程并发测试与限制

### 新增测试（真实独立 Node 进程）

`tests/interprocess-write.test.mjs` + `tests/helpers/atomic-write-worker.mjs`：

1. **外部进程修改**：写入进程 A 在临时文件打开时暂停；父进程修改目标；A 复检发现冲突并返回 `revision-conflict`（`stage: before-replace`）。外部内容保留，备份是初始原版，临时文件清理。
2. **两个独立写入者**：A 暂停，独立进程 B 用同一初始 revision 写完；A 被放行后检测到 B 的 revision 并冲突，不覆盖 B。备份均为原始版本。
3. **barrier 同时起跑**：两个独立进程同时写同一文件。第二轮当时没有跨进程锁，测试允许并观察双方都成功的情况（这是已知窗口，不是通过标准）。

### 实测反例（必须披露）

额外两次各 30 轮同时起跑实测（同 worker，独立进程）：

- 第一组：**16 轮 `ok + ok`**、11 轮 `rename-failed + ok`、3 轮 `ok + rename-failed`。
- 第二组（保存为 `09-race-30-trial-observation.json`）：**15 轮 `ok + ok`**、9 轮 `rename-failed + ok`、6 轮 `ok + rename-failed`。
- `rename-failed` 的 `detail` 为 Windows `EPERM`；两组共 **0 轮 `revision-conflict`**。双方都报告成功是真实丢失更新；这不是概率保证，也不是可通过忽略的噪声。

所以不能写“所有外部并发修改都会冲突”。**第二轮结束时尚且没有实现跨进程锁或 CAS**：当时的保护只在首次/复检采样点可发现竞争时有效；同文件并发写入仍可丢更新或得到 `EPERM`。第三轮已通过 Windows 命名管道锁处理协作写入者；外部直接改文件、路径别名与非 Windows 仍不在锁内。

## 6. P4 — Phase 0 继续保持关闭

四项仍全部未通过，更新见 [Phase 0 状态报告](candidate-4.0-phase0-status.md)。未新增任何 schedule mutation；`schedule.list` 是唯一任务读取。没有自动创建/续期/暂停/删除、Agent 工具或定时器。允许的下一步仍是隔离实验与设计，不是正式功能。

## 7. P5 — 新的审查交付包（生成后回执）

新的 `Soulheart-Candidate-4.0-round2-review-kit-<commit>.zip` 将包含：

- 完整源码、Protocol/schema/validator、Host/Client/RPC、全部测试、开发文档；
- 精确 `package.json` 与 `package-lock.json`；
- `vendor/` 及许可证、`SOURCE_COMMIT.txt`；
- 本整改报告、本轮 Schema 一致性报告、RPC 威胁模型、并发测试报告、Phase 0 状态报告、完整测试与命令日志。

最终 Git 分支、HEAD SHA、测试执行 commit、ZIP SHA-256 与工作树状态见随包 `ROUND-2-RECEIPT.md` 和最终回复。**测试对应代码提交与文档打包提交分开记录，不把不同 commit 的结果合并。**

## 8. 状态汇总

| 项目 | 状态 |
| --- | --- |
| Ajv / ajv-formats 精确 devDependencies + lockfile | 已实现并由自动化测试验证 |
| 无 node_modules 的可复现测试 | 已实现并由自动化测试验证；本机干净副本实测 |
| 干净 `npm ci` + 全部测试/构建/文档检查 | 当前开发机干净副本实测通过 |
| Schema 55 例交叉验证 + 关键字覆盖 | 已实现并由自动化测试验证 |
| RPC 威胁模型 / 方案 A 决定 | 设计决定已写入文档；无独立权限隔离 |
| 外部进程/双写入者测试 | 已实现并由自动化测试验证；同时起跑反例已披露 |
| 跨进程锁 / CAS | 第二轮当时尚未实现；第三轮已实现 Windows 命名管道锁（非 CAS，范围有限） |
| Phase 0 四项 | 尚未通过；心跳只读 |
| 独立审查 | 待第二轮独立审查；本轮报告不是独立审查 |
| 4.0.0 发布 | **不建议**；包版本仍 3.4.0，无 v4 标签 |
