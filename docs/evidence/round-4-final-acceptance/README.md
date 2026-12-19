# Round 4 — Candidate 4.0.0 final acceptance evidence

日期：2026-12-19（Asia/Shanghai）  
代码/测试基线：`9bb1223fe191ee79c841338ae021051a758e3dea`  
验证性质：**开发者自测**（自动化测试 + 隔离的真实 DSH 0.3.0-rc.4 Host/Web UI）。不是独立审查结论。

完整结论和发布建议见 [Candidate 4.0.0 最终验收报告](../../candidate-4.0.0-final-acceptance.md)。本目录的截图与日志在仓库中保留，但 `npm pack` 明确排除整个 `docs/evidence` 目录。

## 自动化与离线/在线检查

| 文件 | 内容 |
| --- | --- |
| `environment.txt` | 时间、Node/npm/OS/PowerShell、代码 commit |
| `01-no-node-modules-test.log` | 干净副本无 `node_modules`：92 tests / 92 pass |
| `02-no-node-modules-check.log` | 零依赖检查：文档、build、Schema、测试；Ajv 来自 vendored offline fallback |
| `03-clean-npm-ci.log` | `npm ci --ignore-scripts --no-audit --no-fund`：6 packages，exit 0 |
| `04-windows-test-round-01.log` … `04-windows-test-round-10.log` | 安装依赖后连续 10 轮 `npm test`，每轮 92/92 |
| `14-build-check.log` | `npm run build:check` exit 0 |
| `15-final-check.log` | 安装依赖后的 `npm run check`；Ajv 来自 npm devDependencies |
| `16-windows-10-round-summary.json` | 10 轮退出码、计数、每轮耗时 |
| `17-interprocess-write-test.log` | 独立运行 7 个 Windows 命名管道锁测试 |
| `18-schema-consistency.log` | Ajv vs 自定义验证器：55 cases，0 differences，0 expectation failures |
| `19-ui-initialized-template.json` | 真实 DSH UI 初始化的最小模板样本；Document Mode CLI 对它返回 ok |
| `22-final-head-check.log` | 最终文档/证据加入后的 `npm run check`：39 Markdown / 303 links / 20 JSON，92/92，exit 0 |

干净副本来自 `9bb1223`，不带 `.git` 和 `node_modules`。10 轮 `npm test` 每轮 exit 0、fail 0、skipped 0、cancelled 0；总耗时约 2.50–2.71 秒/轮。每轮包含 8 次双进程 barrier 试验和 1 次四进程竞争试验，因此轮内共 80 次双进程 + 10 次四进程竞争。

## 真实 DSH 0.3.0-rc.4 环境

隔离环境在 `%TEMP%`：全新 `DSH_HOME`、空工作目录、没有 `rhythm.json`、没有预设 Soulheart 设置；profile 为 `final-accept`。使用已安装的 DeepSeek Harness Desktop 分发包内运行时（`ELECTRON_RUN_AS_NODE=1`）启动真实的 DSH 0.3.0-rc.4 Web Host（`--host 127.0.0.1 --port 0`），在 Edge 中操作官方 Web UI。**没有**在 Electron 桌面主窗口中验收，也没有使用开发者真实 desktop profile / 真实状态文件；结束时已停止隔离 Host 并关闭本次新建的 Edge 窗口。

- 安装：`dsh plugin --profile final-accept add <4.0.0 candidate tgz>`；随后将 profile `bundles` 设为 `@deepseek-ai/dsh-base`、`@deepseek-ai/dsh-web-app`、`dsh-whale-soulheart`。
- 升级：同一 profile 先安装公开 `dsh-whale-soulheart@3.4.0`，启动并看到“只读 · 3.4.0”；再 `dsh plugin ... add <4.0.0 candidate tgz>`，重启后看到 4.0.0。
- 卸载：在 Soulheart 详情页点“卸载”，确认弹窗后执行；profile 的依赖与 bundle 条目移除，插件目录消失。

人工操作与截图映射见 `21-real-dsh-session.md`。截图位于 `screenshots/`。

## 路径别名反例

`20-junction-alias-probe.log` 是开发者用目录 junction 做的独立探针；`20-junction-alias-probe.json` 是摘要。junction 和真实路径指向同一文件（`same_file=true`），但锁名不同（`same_lock_name=false`）。归档的 8 轮中有 **3 轮双方都返回成功**、5 轮 rename 失败，没有 revision-conflict；更早一次探索性 8 轮为 4 轮双方成功。因此 junction 别名可以绕过同一个命名管道锁，不能描述为已解决。详见最终验收报告第 11 节。

## 测试类别边界

- **自动化测试**：本目录日志中的 Node 测试和探测脚本。
- **真实 DSH 环境测试**：隔离 DSH_HOME + 已安装的 DSH 0.3.0-rc.4 Host + Edge UI；开发者自测。
- **独立审查**：任务书称第三轮已由独立审查者完成源码和文档复核；本轮没有新的独立审查者结论。上述真实环境与自动化结果都不能写成独立审查。
