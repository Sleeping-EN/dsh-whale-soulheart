# Soulheart Protocol — 1.0

`protocol/` 是独立于 DSH 插件的共享协议目录。它是 Document Mode 的规范来源，也被 Plugin Mode 直接引用；插件不是协议的唯一实现。

> 协议 manifest 的 `status` 为 `candidate`，协议版本为 1.0.0；这是协议 1.0 的状态，不等同于插件发布阶段。当前稳定版是 4.4.0，4.4.1 是文档治理候选（尚未发布）。实现、启用、授权与运行状态分开读取，见 [A–I 模块状态](../docs/a-h-module-status.md)。

## 文件

- [manifest.json](manifest.json)：协议版本、状态 Schema 版本与扩展入口。
- [rhythm.schema.json](rhythm.schema.json)：`rhythm.json` 的正式字段定义，schema 版本 `1`。
- [modules.json](modules.json)：A–I 的名称、字段、依赖、声明范围与 `capabilityStage`；实现阶段与启用、授权、运行状态分开。
- [modules.schema.json](modules.schema.json)：模块注册规范与声明范围；阶段字段按当前 manifest 校验，声明不等于已授权或正在运行。
- [extensions.schema.json](extensions.schema.json)：用户自定义规则与未来模块的格式草案。

## Document Mode

文档模式使用本目录和仓库中的 Markdown 文档即可，不需要安装 DSH 插件。状态文件由使用者持有，可以放在任意工作区。

无 DSH 的验证示例：

```powershell
node scripts/check-rhythm.mjs .\rhythm.json
```

验证器只使用 Node 标准库与 `protocol/rhythm.schema.json`，不会连接 DSH、不会写入状态文件，也不会把缺失字段补成默认值。它会区分合法 JSON、格式错误、字段校验失败和不兼容版本；校验结果不会显示文件正文。

真实 `rhythm.json` 保持私人：不要提交、上传或贴进 Issue。示例文件见 [examples/rhythm.json](../examples/rhythm.json)。

## 版本与兼容

- **插件包版本**（`package.json`）只表示分发版本。
- **协议版本**（`protocolVersion`）是文档和 Schema 的兼容性版本；当前为 `1.0.0`，manifest 状态仍为 `candidate`。
- **状态格式版本**（`schema_version`）是 `rhythm.json` 的可选顶层字段，当前只支持整数 `1`。没有该字段的既有文件按版本 `1` 读取。
- 未知字段不会被判为错误，也不会被文档模式删除；未来的写入工具必须保留它们。只有显式 `schema_version` 不是 `1` 时，才报告“版本不兼容”。
- 协议不自动迁移用户文件。当前迁移预览、备份、恢复与确认边界见 [4.4.1 用户指南](../docs/4.4/4.4.1-user-guide.md)；实际执行前必须有明确确认。

## 用户规则与自定义

官方协议文件保持只读定义；用户的自定义规则应放在独立的用户文件中，不直接改写本目录的 Schema。`extensions.schema.json` 预留了 `modules`、`fields` 与 `rules` 的导入／导出形状。该格式是草案，当前插件不会执行自定义模块。

Document Mode 可以独立校验和导出扩展模板：

```powershell
node scripts/check-extension.mjs examples/custom-extension.json
node scripts/check-extension.mjs --template
node scripts/check-extension.mjs --init .\my-soulheart-extension.json
```

`--init` 只在目标不存在时创建模板，不会覆盖已有文件。自定义模块 ID 必须是 `custom.` 或 `user.` 前缀；它的规则属于用户文件，不改变官方默认协议。

## 验证范围

协议校验覆盖 Schema 约束、字段存在与格式、版本识别、未知字段保留与文档模式独立命令行；宿主生命周期、授权与任务运行证据见仓库历史记录 [4.4.0 验证记录](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/docs/4.4/4.4.0-verification.md)。

## 开发期交叉验证

`npm run protocol:crosscheck` 用 Ajv 2020-12 + ajv-formats 对照当前 schema 与自定义验证器；Ajv 仅在 `devDependencies`，Document Mode 运行时不依赖它。当前 55 个输入 0 差异，修复前发现的三类格式差异与支持范围见[Schema 一致性报告（仓库历史）](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/docs/candidate-4.0-schema-consistency.md)（需联网）。
