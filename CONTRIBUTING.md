# 参与 Soulheart

欢迎参与 Soulheart 的改进。本项目围绕 AI 的陪伴与成长，同时重视使用者的隐私与安全。

修改 README、首页图片或发布说明前，请先读 [README / GitHub 主页维护规范](docs/maintenance/readme-style.md)。它说明双语结构、必需入口、版本与图片规则；DSH 项目会话的 [AGENTS.md](AGENTS.md) 也会提示先读这份规范。

## 提交前

- 请先阅读当前公开稳定版的 [4.13.0 用户指南](docs/4.13/4.13.0-user-guide.md) 与 [文档导航](docs/README.md)，确认问题不属于已知行为；旧版本资料按导航的历史归档保留，历史 3.x 手册只在[历史档案](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/docs/history/README.md)保留。
- 请检索现有的 [Issues](https://github.com/Sleeping-EN/dsh-whale-soulheart/issues) 与 [Discussions](https://github.com/Sleeping-EN/dsh-whale-soulheart/discussions)，避免重复。
- 当前公开版本与功能范围以 [README](README.md) 和 [A–J 模块状态](docs/a-h-module-status.md) 为准。提交 Issue 时，请注明涉及版本、DSH 版本、平台，以及问题属于文档、示例还是插件。
- **请勿在公开页面发布私人信息。** 任务 id、QQ 号、会话记录、记忆全文、真实日记、真实 `rhythm.json`、密钥及含个人信息的截图，均不应公开。需要举例时，可使用 `<助手名>`、`<主人>`、`<你的定时任务 id>`，或自行构造虚构数据。

## 可贡献的内容

- 修正文档中不清楚、自相矛盾或不准确的步骤。
- 报告未遵守「只询问已选模块、不追问未选字段」原则的情况。
- 提供更有用的示例、常见问题说明或安装排查条目。
- 提出新模块建议时，请说明其解决的问题、适用阶段，以及是否要求使用者填写新字段。
- 改进文案，使其更自然、克制，更像日常交流。

## 设计与文案原则

1. **按需选择。** 先让使用者选择模块，再询问已选模块所需的最少参数；未选中的模块不写入提示词，也不要求填写字段。
2. **尊重使用者选择。** 不默认开启记忆、日记或外部投递；修改其他定时任务、插件或插件配置前，应先说明并取得同意。
3. **上下文压缩只是一次整理。** 提醒措辞应克制、可调整，避免营造告别、丧失或倒计时式的压力。
4. **状态文件保留在本地。** 真实 `rhythm.json` 不提交、不发布到 Issue。
5. **不夸大能力边界。** 文档应分清哪些属于 DSH 的能力、哪些只是协议约定、哪些尚未验证。

## 提交 Issue

仓库提供两个模板：

- [问题反馈](https://github.com/Sleeping-EN/dsh-whale-soulheart/issues/new?template=bug_report.yml)：步骤有误、示例无法运行或文档存在错误。
- [功能建议](https://github.com/Sleeping-EN/dsh-whale-soulheart/issues/new?template=feature_request.yml)：新模块、文案改进、文档或工具建议。

涉及隐私、漏洞或其他不适合公开的信息时，请勿写入 Issue；只描述影响范围和复现所需的非敏感部分。

## 修改文档或示例

1. Fork 本仓库并新建分支，例如 `docs/fix-sleep-window`。
2. 完成改动。仅修改文字时无需自行递增版本号；维护者会在发布前更新 [CHANGELOG.md](CHANGELOG.md) 与版本号。
3. 如新增了模块、字段、提示词段落或示例，请同步更新对应文档，并确认未选中模块仍不会默认写入。
4. 在本地运行检查（仅需 Node.js）：

   ```sh
   npm run check
   ```

   `npm run check` 包含 README 结构及中英文一致性检查；改动首页时，请先看 [维护规范](docs/maintenance/readme-style.md)。

5. 发起 Pull Request，说明改动内容、原因及影响的模块，并确认其中不包含真实个人数据。

## 许可

向本项目提交贡献，即表示同意贡献内容按本项目的 [MIT License](LICENSE) 发布，并确认有权提交该内容。第三方内容应保留原许可说明，并确认许可兼容。
