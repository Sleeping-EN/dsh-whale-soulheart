# Candidate 4.0 — Protocol / Schema 验证一致性报告

> 代码/测试基线：`main` @ `27f3e3e`（第二轮整改：Ajv 精确依赖、离线回退、55 例完整 JSON 证据）；自 `7652814` 起验证器语义未变
> 日期：2026-12-19
> 范围：`protocol/rhythm.schema.json` 与 `protocol/validate-rhythm.mjs`

第二轮补充：无 `node_modules` 时脚本使用同版本 vendor Ajv 回退并打印 engine；有 npm 依赖时用 devDependencies。完整 55 例结果见 `docs/evidence/round-2-remediation/07-schema-crosscheck-55.json`；过程与证据见 [第二轮整改报告](candidate-4.0-review-remediation-2.md)。

## 结论

`npm run protocol:crosscheck` 用 **55 个输入**同时运行仓库内自定义验证器与 Ajv `8.20.0` + `ajv-formats 3.0.1`，最终 **0 个接受/拒绝对差异，0 个期望结果失败**。Ajv 仅在开发时使用，是 `devDependencies`；Document Mode 的验证器仍是 Node 标准库实现，不依赖 Ajv、不依赖 DSH。

必须保留的边界：这个结论说明「当前 schema 使用的 JSON Schema 关键字在列出的输入上一致」，不是无限输入空间的形式化证明，也不是 Lumen 的独立审查。

## 检查方法

```powershell
npm run protocol:crosscheck
```

- 标准侧：Ajv 2020-12 (`ajv/dist/2020.js`)，`{ allErrors: true, strict: true }`，用 `ajv-formats` 注册 `date` / `date-time` 等格式。
- 自定义侧：`validateStateObject()`；它只实现当前文件用到的关键字。
- 每一例分别记录 custom 接受/拒绝、Ajv 接受/拒绝、以及协议期望值；任一不一致即非零退出。
- 自动回归：`tests/schema-consistency.test.mjs`，并纳入 `npm test` 与 `npm run check`。

### 自定义验证器实际支持的关键字

`$schema`、`$id`、`title`、`description`、`type`、`required`、`properties`、`additionalProperties`、`items`、`enum`、`const`、`pattern`、`format`。

测试会从 `rhythm.schema.json` 递归收集所用关键字，若未来 schema 引入未支持关键字，测试会失败。

## 修复前实际发现的差异

以下是修复前在同一天用同一份 schema 的实测结果，而不是事后推测：

| 输入例子 | 修复前 custom | 修复前 Ajv-formats | 处理 |
| --- | --- | --- | --- |
| `date: "0099-12-31"` 或 `"0000-02-29"` | 拒绝 | 接受 | custom 原用 `Date.UTC`，0–99 年被 JS 当作 1900–1999；改为公历天数计算，不依赖该 JS 映射 |
| `last_speak: "2016-12-31T23:59:60Z"`（含 `±00:00`） | 拒绝 | 接受 | 允许闰秒，但只在 `23:59`、UTC 零偏移时；非 UTC 或非日界闰秒仍拒绝 |
| 日期与时间之间是空格：`"2026-01-01 08:00:00Z"` | 拒绝 | 接受 | custom 与 ajv-formats 一样允许 `T`/`t`/空格分隔；其他日期时间格式仍严格校验 |

这三项不是靠放宽到任意文本解决的：非法日期、缺偏移、非闰秒位置、非法偏移等 55 个用例中的其他拒绝结果仍保持一致。

## 覆盖类别

- 合法：完整示例、最小/无 `schema_version` 的旧文件、可选字段、记录值、`dates` 数组。
- 缺少必需字段、错误类型、顶层不是对象、`schema_version` 类型错误。
- 未知顶层字段与 `dates` 元素内未知字段：两验证器均接受；写入器保留完整原对象，读取投影 (`normalizeState`) 只展示 schema 定义的字段。
- 本地 `HH:mm` 时间、`date` 格式、严格带偏移 `date-time`、闰日、闰秒、大小写和分隔符。
- 枚举、pattern、版本：`schema_version: 2` 被两边拒绝；custom 额外归为 `incompatible-version`，Ajv 只给出拒绝。

## 已知限制

- 自定义验证器是当前 schema 的一个小型子集，不是通用 JSON Schema 引擎；若未来增加 `$ref`、`allOf`/`oneOf`/`if`/`then` 或新的 format，必须同步扩展并让关键字覆盖测试保持通过。
- Ajv 的严格模式仅验证当前 schema 可编译且无未注册格式；它不是对未来的自动兼容保证。
- 自定义验证器不把 `$schema` 等其他关键字用于元验证。
- 此报告处于开发者本地/自动化验证层；外部独立审查仍由维护者安排。
