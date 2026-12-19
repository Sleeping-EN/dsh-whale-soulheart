# Soulheart Candidate 4.0.0 最终验收报告

> **后续状态**：本文件是第四轮历史记录；第五轮已修复 junction 别名锁问题并新增 Electron 主窗口、原生选择器与 Document Mode CLI 的验证；第6轮已关闭 Lumen 独立审查发现的发布阻断项。以 [Final Release Gate 报告](candidate-4.0.0-final-release-gate.md) 为最新发布判断。

报告日期：2026-12-19（Asia/Shanghai）  
代码/测试提交：`9bb1223fe191ee79c841338ae021051a758e3dea`  
目标版本：**4.0.0**（候选包版本已同步；尚未发布、没有 `v4.0.0` 标签）  
公开版本：**3.4.0**（`npm view dsh-whale-soulheart version dist-tags` 实测仍为 `latest: 3.4.0`）

> **性质声明**：本报告记录的是**开发者自测**，包括自动化测试与隔离的真实 DSH 0.3.0-rc.4 Host/Web UI 测试。它不是独立审查结论；本轮没有独立审查者复跑这些结果。任务书所述第三轮源码/文档独立复核与本轮验收分开记录。

## 总体判断

**本轮不建议直接发布 4.0.0 或打 `v4.0.0` 标签。** 代码候选已可提交独立复核：核心工程门槛在声明的 Windows / DSH 0.3.0-rc.4 范围内通过，但仍有未关闭项：

1. 任务书 P0 要求的“用户取消数据源操作后的状态”为 **NOT TESTED**；本轮没有完成原生日志选择器的取消与 `选择文件 → 导入` UI 点按。
2. 真实 DSH 验收使用已安装 Desktop 分发包的 DSH Host + 官方 Web UI（Edge），没有在 Electron 桌面主窗口中操作。
3. Document Mode 是共享 JSON 文件 + 独立校验 CLI，不是独立 GUI 编辑器；导入/导出是文件级操作，没有专用界面。
4. 运行时“重复事件监听器/定时器”没有仪器化计数；单入口与行为观察为 PASS，源码/测试显示不新增定时器，但该子项只能标 LIMITED。
5. junction 路径别名可绕过同一命名管道锁（实测双方都成功 3/8；更早探索性复跑 4/8），未解决、不可称已防护。
6. 没有新的独立审查者结论。最终发布权仍属于项目策划者；在独立复核与上述补测完成前不应发布。

状态用语：**PASS** 实际执行并通过；**FAIL** 实际执行但失败；**LIMITED** 只在明确边界/限定方式内通过；**NOT TESTED** 未执行。

证据索引：[第四轮最终验收证据](evidence/round-4-final-acceptance/README.md)。所有真实 DSH 测试均在临时 `DSH_HOME`、临时 profile 和临时数据副本上执行，没有修改开发者真实 desktop profile 或真实状态数据；隔离 Host 已停止，本次新建的 Edge 窗口已关闭。

---

## 1. 测试环境信息 — PASS

| 项 | 实际值 |
| --- | --- |
| 日期 | 2026-12-19（UTC 记录见 `environment.txt`） |
| Windows | Microsoft Windows 10.0.26200 x64 |
| Node / npm | v24.21.0 / 11.19.0 |
| PowerShell | 5.1.26100.9711 |
| DSH | 0.3.0-rc.4（只在此版本验证） |
| 插件 | `dsh-whale-soulheart` 4.0.0 候选 tarball |
| 真实 UI 环境 | 已安装 DeepSeek Harness Desktop 分发包的 DSH 0.3.0-rc.4 Host/Web 运行时（`ELECTRON_RUN_AS_NODE=1`，`--host 127.0.0.1 --port 0`），Edge 官方 Web UI；隔离 `DSH_HOME`、profile `final-accept`、空工作目录 |

环境与自动化日志：[environment.txt](evidence/round-4-final-acceptance/environment.txt)、[10 轮摘要](evidence/round-4-final-acceptance/16-windows-10-round-summary.json)。

**边界**：没有验证其他 DSH 版本，也不声明兼容所有版本；`package.json` 的 `engines.dsh` 已收紧为已实测的 `0.3.0-rc.4`。没有在独立 Electron 桌面主窗口中操作，只验证了同一分发包运行时、真实 Host 协议和官方 Web UI。

## 2. 全新安装结果 — PASS

- 在全新隔离 `DSH_HOME` 用 `dsh plugin --profile final-accept add <4.0.0 candidate.tgz>` 安装，exit 0；pnpm 记录 `+ dsh-whale-soulheart 4.0.0`。
- profile bundles 设为 `@deepseek-ai/dsh-base`、`@deepseek-ai/dsh-web-app`、`dsh-whale-soulheart` 后启动 Host；插件可启用，Plugins 页显示 Soulheart，详情页显示 **v4.0.0**。
- 侧栏显示一个 Soulheart 入口；Dashboard 正常打开，右上角“候选构建 · 4.0.0”，初始状态明确为“尚未配置数据源 / 未配置 / 未读取”。
- 没有伪造的心跳、情绪、日记或记忆数据；没有因状态文件不存在导致安装或启用失败。

证据：[证据索引](evidence/round-4-final-acceptance/README.md)；[未配置截图](evidence/round-4-final-acceptance/screenshots/01-unconfigured-4.0.0.webp)；[详情页 v4.0.0](evidence/round-4-final-acceptance/screenshots/12-reenabled-details-v4.0.0.webp)。

**限定**：安装动作通过 DSH 的 `plugin` 命令完成，不是 Plugins 页“添加插件”按钮；UI 验证了安装后的启用、显示和运行。

## 3. 无 rhythm.json 安装结果 — PASS

- 隔离工作目录启动前 `rhythm.json` 不存在，也没有预置 Soulheart 设置。
- 插件安装成功后 Host 正常启动；Dashboard 显示“尚未配置数据源”“未配置/未读取”，不创建默认状态、不伪造数据。
- 初始化是用户主动点击后才发生；首次初始化创建一个用户指定的新文件并为该来源保存设置。

证据：[人工会话记录第 1–2 步](evidence/round-4-final-acceptance/21-real-dsh-session.md)；[未配置截图](evidence/round-4-final-acceptance/screenshots/01-unconfigured-4.0.0.webp)。

## 4. 数据源配置和初始化结果

| 检查 | 结果 | 观察 |
| --- | --- | --- |
| 选择已有数据文件 | PASS | UI 输入绝对路径并“使用已有文件”后，当前数据源切换、状态“读取成功”，总览读到对应日期/作息/mood。 |
| 初始化新数据文件 | PASS | UI “新建最小模板”成功；样本见 `19-ui-initialized-template.json`，Document Mode CLI 校验 ok。 |
| Schema 验证 | PASS | 有效文件通过；缺字段、格式错误、显式不支持版本由自动化测试分类；真实 UI 对无效 JSON 明确报错。 |
| 无效文件错误提示 | PASS | 选 `invalid-final.json` 后显示“当前数据源 JSON 格式错误”，没有崩溃、没有替换默认值。 |
| 用户取消操作后的状态 | **NOT TESTED** | 本轮没有完成原生日志选择器的取消；没有把其它操作的可取消性当作验收。 |
| 初始化不静默覆盖 | PASS | 对已存在文件再次点“新建最小模板”，显示“目标文件已存在，不会覆盖。请改用‘使用已有文件’”；自动化另有不覆盖测试。 |
| 初始化后重新读取一致 | PASS | 最小模板实际内容经磁盘读取/CLI 校验；真实 UI 初始化后显示读取成功。 |
| 多数据源区分 | PASS | UI 同时显示当前数据源绝对路径、“已保存的数据源”标记和输入框路径；切换后显示新来源。 |

证据：[数据源演示](evidence/round-4-final-acceptance/21-real-dsh-session.md)、[最小模板](evidence/round-4-final-acceptance/19-ui-initialized-template.json)、[初始化成功](evidence/round-4-final-acceptance/screenshots/02-init-success.webp)、[拒绝覆盖](evidence/round-4-final-acceptance/screenshots/03-init-refuses-overwrite.webp)、[无效 JSON](evidence/round-4-final-acceptance/screenshots/08-invalid-json-ui.webp)。

**未完成项**：原生文件选择器的取消和真实 UI 的“选择文件→导入所选 JSON 文件”点按未执行；导入/取消逻辑有自动化或代码测试，不能替代真实 UI 验收。

## 5. 旧用户迁移和恢复结果 — PASS

- 预置旧 `legacy-final.json`（无 `schema_version`，含 1 个未知顶层字段）。
- UI “预览迁移”显示可迁移：只添加 `schema_version:1`，保留 1 个未知顶层字段；预览后磁盘仍无 `schema_version`，SHA-256 为 `aac8e143…`。
- UI 确认迁移后：`schema_version=1`，mood 与未知字段保留；备份的 SHA-256 等于迁移前原文件。Document Mode CLI 对迁移后文件返回 ok。
- UI 恢复备份后：文件字节回到迁移前哈希 `aac8e143…`，`schema_version` 消失，未知字段保留；备份列表变成 2 条（恢复前再次备份迁移后版本，SHA-256 `db7d90a6…`）。
- 失败/异常路径通过自动化：外部修改使迁移 preview 过期返回 revision-conflict；重放迁移/恢复不重复写入；备份失败、磁盘写入失败、rename 失败均保持目标原样并清理临时文件。

证据：[迁移预览](evidence/round-4-final-acceptance/screenshots/05-migration-preview.webp)、[迁移完成与备份](evidence/round-4-final-acceptance/screenshots/06-migration-complete-backup.webp)、[恢复与两次备份](evidence/round-4-final-acceptance/screenshots/07-restore-done-two-backups.webp)；自动化日志见证据目录 `01`、`15`、`17`。

所有迁移/恢复只用独立临时副本，没有在真实用户数据上做破坏性测试。

## 6. Document Mode 独立使用结果 — LIMITED

**通过范围**：Document Mode 是共享协议、JSON 文件、文档和 `scripts/check-rhythm.mjs` 独立校验 CLI；没有独立编辑器/GUI。

| 检查 | 结果 | 证据 |
| --- | --- | --- |
| 独立打开和读取 | PASS | 在无 `node_modules` 的独立临时目录运行 CLI，`status: ok`、exit 0。 |
| 创建和编辑 | PASS | 在 DSH 外以普通 JSON 文件编辑 mood；保留未知字段，CLI 校验通过。 |
| Schema 校验 | PASS | Document CLI 与 Plugin Host 使用同一 `protocol/rhythm.schema.json`；无效格式有错误结果（自动化）。 |
| 导入与导出 | **LIMITED** | 以文件复制完成导出/再导入并字节一致；没有专用 Document Mode 导入/导出界面或命令。 |
| 自定义规则保存 | PASS | `examples/custom-extension.json` 通过 `check-extension`；用户文件与官方默认分离，插件不执行自定义模块。 |
| 用户自定义内容不被默认覆盖 | PASS | 未知字段在迁移、恢复、Document 编辑后保留；没有观察到默认规则回写。 |
| 错误数据明确识别 | PASS | 自动化覆盖无效 JSON、缺必需字段、不兼容版本；CLI 用例验证共享 Schema。 |
| 不依赖插件运行时 | PASS | 独立目录中仅调用 Node 标准库 + `protocol/` CLI，没有 import DSH 或启动插件运行时。 |

证据：[独立导出校验在会话记录第 13 步](evidence/round-4-final-acceptance/21-real-dsh-session.md)、`18-schema-consistency.log`、`15-final-check.log`。  
**注意**：不应把“Document Mode 可独立使用”写成“存在独立 Document 应用”。用户可通过任何文本编辑器处理 JSON；这是文件协议模式，不是 GUI 应用。

## 7. Plugin Mode 使用结果 — PASS

- 真实 DSH 0.3.0-rc.4 Host 中从 tarball 安装并启用；Plugins 页、侧栏入口、详情页 v4.0.0、Dashboard 均实际打开并读取。
- 读取与 Document Mode 同一 Schema 的数据：日期、作息、`last_speak`、mood 正确显示；未知字段不导致失败、不被默认值重写。
- 写入仅来自用户明确确认的初始化/导入/迁移/恢复；只读浏览没有观察到隐式写入（自动化有 `state reads do not change the source file`）。
- 插件新增的数据源/迁移/备份能力没有破坏 Document Mode：迁移后的文件仍被独立 CLI 接受；Document 编辑后 Plugin 刷新可读新值。
- 仍未注册 Agent 工具，不创建/续期/暂停/删除心跳任务；Phase 0 仍为 0/4，心跳保持只读。

证据：[数据总览](evidence/round-4-final-acceptance/screenshots/04-doc-state-overview.webp)、[升级后总览](evidence/round-4-final-acceptance/screenshots/16-upgraded-4.0.0-dashboard.webp)、[Document 编辑后刷新](evidence/round-4-final-acceptance/screenshots/17-document-mode-edit-refreshed.webp)。

## 8. 双模式数据交换结果 — PASS（文件级；无专用导入/导出界面）

实际往返：

1. Document Mode 用普通 JSON 创建 `doc-created.json`。
2. Plugin Mode 通过 UI 选择并显示 2026-01-02、23:00–07:00、`document-mode-authored`。
3. Plugin Mode 在旧文件上执行迁移，仅添加 `schema_version:1`，未知字段保留。
4. Document Mode CLI 校验迁移后文件 ok。
5. Document Mode 在 DSH 外编辑 mood 为 `document-mode-edited-after-upgrade`；Plugin Mode 点刷新看到新值。
6. 将文件导出/复制为 `document-mode-export.json` 到独立临时目录，Document CLI 校验 ok；源与导出字节相同（SHA-256 `91ef7649…`）。

比较结果：没有发现字段丢失、类型变化、未知字段丢失或默认值覆盖；唯一由迁移引入的字段是预期的 `schema_version:1`。**LIMITED 点**：导入/导出是文件级操作，非专用 UI 功能；并发路径别名的风险另见第 11 节。

## 9. 插件启用、禁用、重启和卸载结果 — LIMITED（主要流程 PASS；监听器计数未测）

| 检查 | 结果 | 观察 |
| --- | --- | --- |
| DSH 完全退出并重启 | PASS | 结束隔离 Host 进程并以同一 `DSH_HOME`、工作目录重启；新端口启动，侧栏恢复，保存的来源与数据仍显示。 |
| 插件重新加载 | PASS | 禁用→重新启用后侧栏恢复，数据仍可读；升级后重启同样恢复。 |
| 禁用 | PASS | Plugins 页关闭开关后侧栏 Soulheart 消失；状态文件与设置 SHA-256 不变。 |
| 重新启用 | PASS | 详情页开启开关后侧栏恢复，只有一个 Soulheart 入口；状态来源仍为 `legacy-final.json`。 |
| 升级 | PASS | 同一隔离 profile 从公开 3.4.0 升到 4.0.0：pnpm `- 3.4.0 + 4.0.0`；UI 先显示“只读 · 3.4.0”，升级后显示“候选构建 · 4.0.0”，保存的来源仍可读。 |
| 卸载 | PASS | 详情页“卸载”确认后，侧栏消失，profile 依赖为空、bundles 仅 base/web-app、插件安装目录不存在；状态文件、设置、2 份备份都保留。 |
| 不产生重复侧栏入口 | PASS（观察） | 初始、重启后、重新启用后、升级后都只观察到一个 Soulheart 入口；没有做 DOM 自动计数。 |
| 重复事件监听器/定时器 | **LIMITED** | 未做运行中 listener/timer 仪器化；源码/自动化表明 Host 只读取 schedule 任务、没有新增任务变更 API 或定时器。 |
| 意外数据修改/删除 | PASS | 重启、禁用、重新启用、卸载前后状态/设置哈希不变；卸载后备份仍在。 |
| 重新启用不会重复初始化 | PASS | 重新启用后仍使用保存来源，没有新建状态文件或改变数据。 |
| Phase 0 限制 | PASS | 没有创建、续期、暂停、删除心跳任务；心跳仍只读。 |

证据：[重启后](evidence/round-4-final-acceptance/screenshots/09-after-restart-persisted.webp)、[启用](evidence/round-4-final-acceptance/screenshots/10-plugin-page-enabled.webp)、[禁用](evidence/round-4-final-acceptance/screenshots/11-plugin-page-disabled.webp)、[重新启用](evidence/round-4-final-acceptance/screenshots/12-reenabled-details-v4.0.0.webp)、[卸载后](evidence/round-4-final-acceptance/screenshots/14-uninstalled-plugins-page.webp)、[旧 3.4.0](evidence/round-4-final-acceptance/screenshots/15-old-3.4.0-ui.webp)、[升级后](evidence/round-4-final-acceptance/screenshots/16-upgraded-4.0.0-dashboard.webp)。

## 10. Windows 并发锁测试结果 — PASS（声明支持范围内）

| 检查 | 结果 | 说明 |
| --- | --- | --- |
| 两个独立进程同时写入 | PASS | 自动化：第二写入者等待持锁者，随后收到 `revision-conflict`；最终为胜者状态。 |
| 多个独立进程竞争 | PASS | 自动化：4 个 barrier 同时起跑，恰好 1 个成功、3 个 `revision-conflict`，最终内容/备份一致。 |
| 持锁进程正常退出 | PASS | 双进程/四进程 worker 均正常退出；锁释放后下一写入可继续。 |
| 持锁进程异常退出 | PASS | kill 持锁 worker 后，Windows 管道由 OS 释放，下一写入成功。 |
| 锁等待超时 | PASS | 等锁 250ms 的写入者返回 `lock-timeout` 且不改目标；之后持锁者写入成功。 |
| 写入过程中异常 | PASS | 注入备份失败、ENOSPC 写入失败、rename EIO：目标保持原差异步清理临时文件；没有把异常当成成功。 |
| 写入后再次读取 | PASS | 自动化读取最终状态与胜者/回读校验；真实 UI 多次重启/刷新可读。 |
| 锁释放后下一进程可写 | PASS | 失败/超时/强杀之后，后续写入可正常取得锁并成功。 |
| 多轮无永久残留锁 | PASS | 干净基线 10 轮 `npm test`，每轮包含 8 次双进程 + 1 次四进程，共 80 + 10 次竞争轮组；无卡死、无失败。命名管道无磁盘锁文件。 |

证据：[并发测试日志](evidence/round-4-final-acceptance/17-interprocess-write-test.log)、[10 轮摘要](evidence/round-4-final-acceptance/16-windows-10-round-summary.json)；测试源文件 `tests/interprocess-write.test.mjs`、`tests/state-file.test.mjs`。

**范围限定**：Windows 本机、同一解析路径、遵循 Soulheart 写入 API 的协作进程。不是跨平台锁、分布式锁、不是 CAS，也不是对任意外部编辑器的强制锁。

## 11. 外部修改和路径别名风险 — LIMITED

**外部直接修改**：

- 自动化验证：在临时准备期外部修改会在替换前被 revision 复检识别（`stage: before-replace`），外部内容保留，备份为 original；迁移预览后外部修改也会使确认返回 `revision-conflict`、不覆盖。
- 真实 UI：Document Mode 在 DSH 外修改 mood 后，4.0.0 Dashboard 点击“刷新”读到新值（这是读取外部修改，不是防护测试）。
- **未防护窗口**：在最后一次读取/复检之后、rename 之前，外部不取锁的程序仍可修改；rename 会覆盖该改动，写后哈希只证明自己写入的内容。这个窗口没有被机制消除。
- 外部程序不使用命名管道锁时不参与互斥；revision 检查只覆盖其可见采样点，不是 CAS。

**路径别名**：

| 别名 | 结果 | 说明 |
| --- | --- | --- |
| 大小写差异 | PASS | `stateLockPipeName` 对相同路径大小写归一，自动化断言同一锁名。 |
| 相对路径与绝对路径（同 cwd） | PASS | 自动化断言同 cwd 的 `rhythm.json` 与绝对路径得到同一锁名。 |
| 目录 junction | **LIMITED（可绕过，未解决）** | 探针确认 `same_file=true`、`same_lock_name=false`；归档 8 轮中 3 轮双方都返回成功、5 轮 rename-failed，未出现 revision-conflict。更早探索性 8 轮为 4 轮双方成功。 |
| 符号链接 | **NOT TESTED** | 本轮只测试 junction；不声称已防护。 |
| UNC / 跨机器 / 非 Windows | **NOT TESTED / 不支持声明** | 不在当前锁的声明支持范围。 |

证据：[junction 原始输出](evidence/round-4-final-acceptance/20-junction-alias-probe.log)、[摘要 JSON](evidence/round-4-final-acceptance/20-junction-alias-probe.json)。不要把 junction 风险写成已解决；使用别名/网络映射并发写同一状态不在安全声明内。

## 12. Schema、Ajv 和构建结果 — PASS

- 在 commit `9bb1223` 的无 `node_modules` 干净副本：`npm test` exit 0，92/92；`npm run check` exit 0，Ajv 引擎为 `vendored offline fallback (ajv 8.20.0, ajv-formats 3.0.1)`。
- `npm ci --ignore-scripts --no-audit --no-fund` exit 0（6 packages，墙钟约 1.16s）。
- 连续 10 轮 `npm test`：全部 exit 0，每轮 tests 92 / pass 92 / fail 0 / skipped 0 / cancelled 0；每轮 2.50–2.71 秒。
- 安装依赖后的 `npm run check`：exit 0，Ajv 引擎为 `npm devDependencies (ajv 8.20.0, ajv-formats 3.0.1)`，92/92；`npm run build:check` exit 0，`client.js` 与源码、包版本 4.0.0 一致。
- Schema 交叉检查：55 cases，0 validator differences，0 expectation failures。
- 依赖/许可证：根项目 MIT；vendored Ajv 及依赖许可证全文在 `vendor/ajv-standalone.LICENSES.txt`，开发依赖锁定 Ajv 8.20.0 / ajv-formats 3.0.1（MIT）。

证据：[离线 check](evidence/round-4-final-acceptance/02-no-node-modules-check.log)、[在线 check](evidence/round-4-final-acceptance/15-final-check.log)、[Schema 交叉检查](evidence/round-4-final-acceptance/18-schema-consistency.log)、[10 轮摘要](evidence/round-4-final-acceptance/16-windows-10-round-summary.json)。

**文档检查说明**：代码基线验证时 36 Markdown / 257 links / 17 JSON 通过；新增本轮报告、证据和导航后再次运行 `npm run check`：**39 Markdown / 303 links / 20 JSON，exit 0，92/92 tests，55 例 Schema 0 差异**，见 `22-final-head-check.log`。新增证据目录被 `npm pack` 排除；`check-docs` 已修复对 npm `files` 否定规则的处理。

## 13. npm pack 和安装包检查 — PASS

- `package.json`、`package-lock.json` 根版本均为 `4.0.0`；`engines.dsh` 精确为 `0.3.0-rc.4`，`engines.node >=22`（本轮只实测 Node 24.21.0）。
- `npm pack` 实测会包含运行时文件：`client.js`、`src/`、`protocol/`、`locale/`、`cordis.patch.yml`、`scripts/`、`icon.svg` 等；包版本与 UI 显示均为 4.0.0。
- 通过 `files: ["docs", "!docs/evidence", ...]` 排除 `docs/evidence`：避免测试日志/本机临时路径进入 npm 包。排除前 `npm pack` 有 30 个证据文件；修复后不再包含。扫描候选包未发现 `gse20` 或 `C:\Users\` 字样。
- 包内不含 `tests/`、`vendor/`、`package-lock.json`（npm 默认不打 lockfile）；`tests/` 与证据日志为仓库验证材料。运行时没有第三方依赖；Document Mode 校验只用 Node 标准库，在线/离线 Ajv 是开发期交叉验证。
- 安装验证：该 4.0.0 候选 tarball 在隔离 DSH profile 中 `dsh plugin add` 成功，并完成 Dashboard 生命周期测试；最后生成的可安装候选包及精确文件清单/哈希见交付回执。
- 包未包含任何真实用户数据或本地环境文件；UI 验收只使用临时夹具。

证据：[证据索引](evidence/round-4-final-acceptance/README.md)、`01`、`02`、`15` 日志；最终 tarball 文件清单/SHA 在交付回执中。

## 14. 已知问题与未验证事项

**NOT TESTED**

- 原生日志选择器取消后的数据源状态；真实 UI “选择文件→导入所选 JSON 文件”的完整点按。
- 符号链接别名；UNC / 跨机器共享 / 非 Windows 锁（不在支持范围）。
- 在独立 Electron 桌面主窗口中的插件 UI 操作（本轮是 DSH Host/官方 Web UI）。
- 新的独立审查者复跑（本轮无独立结论）。

**LIMITED / 已知风险**

- Document Mode 无独立编辑器/导入导出 GUI；它通过 JSON 文件、文档、独立 CLI 使用。
- junction 等路径别名能绕过同路径命名管道锁，存在丢失更新可能；已在第 11 节披露。
- 外部直接编辑的 revision 检查存在最后的“复检→rename”窗口；不是 CAS。持锁进程挂起时他人 5 秒后 `lock-timeout`；强杀可能留下无主 `.tmp-` 文件；未做断电/磁盘故障测试。
- 运行时重复 listener/timer 没有仪器化计数；单入口/无意外写入有观察与静态测试支持。
- DSH 只验证 0.3.0-rc.4；其他版本不宣称兼容。
- 用户自定义模块当前只做格式校验，不执行；A–H 仍主要是协议/文档，Phase 0 仍 0/4，心跳管理未开放。

**本轮已补测并通过的异常**

- 备份复制失败（`backup-failed`，发生在临时文件创建前，原文件不变）。
- 临时文件写入 ENOSPC（`write-failed`，清临时文件、原文件不变）。
- rename EIO、外部写入/预览后外部修改、超时、强杀、4 进程竞争。

## 15. 最终 Git commit SHA 和交付包 SHA-256

- 最终代码/测试提交：`9bb1223fe191ee79c841338ae021051a758e3dea`（含 4.0.0 版本、exact DSH pin、check-docs 修复、92 测试）。
- 文档/证据最终 HEAD 与本次交付 ZIP/tarball 的 SHA-256：记录在随交付提供的 `Soulheart-Candidate-4.0.0-Final-Acceptance-Receipt.md`、对应 `.sha256` 文件以及候选包/审查包旁；避免在会改变包字节的报告内部自引用最终哈希。
- 第三轮基线：`07f2c2076b9c65763520679f96f1db8f02830ead`。
- 当前无 v4 标签，npm latest 仍为 3.4.0；4.0.0 是未发布候选。

## 16. 是否建议发布 4.0.0

**不建议现在直接发布或打 `v4.0.0` 标签。**

本轮工程自测表明核心门槛在声明范围内通过：新用户无 `rhythm.json` 可安装、Document Mode 文件/CLI 可独立使用、Plugin Mode 在真实 DSH 0.3.0-rc.4 Host 中可安装/启用/运行/升级/卸载、双模式交换无意外字段丢失、初始化/迁移/备份/恢复通过、Windows 协作锁范围通过、自动化测试完整通过、Phase 0 保持关闭、材料可追溯。

但发布前仍应：

1. 由独立审查者复核本轮交付包并复跑关键 Windows/DSH 验收；开发者自测不能替代独立审查。
2. 补测原生日志选择器“取消/导入”场景和 Electron 桌面主窗口（至少由独立审查者确认）。
3. 接受并在发布说明中保留 Document Mode 的文件级边界、junction 别名绕过、外部编辑窗口和运行时 listener 未仪器化等已披露限制。

若项目策划者要求在上述缺口关闭后再发布，可进入**暂缓发布 / 独立复核**；若批准带着已披露限制发布，则必须明确 4.0.0 的适用范围和风险接受。**发布决定不由本次开发者自测自动作出。**
