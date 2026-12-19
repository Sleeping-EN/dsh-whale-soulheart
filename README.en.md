[简体中文](README.md) | **English**

# Soulheart

> The user's fish has a soul and a heart that belong to them alone.

**Soulheart (`dsh-whale-soulheart`) is a companionship and growth framework for AI agents running on DeepSeek Harness (DSH).**

> [!IMPORTANT]
> **Status: V3.3 / 3.3.0 is the first runnable native DSH plugin prototype.** It can be installed and opened from the sidebar as a read-only Dashboard.
>
> The prototype does not read `rhythm.json`, does not create or change scheduled tasks, and does not access memory. The A–H modules remain mainly documentation protocol; the full plugin MVP and Phase 0 are not complete. See [the prototype guide](docs/prototype.md) for installation, verification, and limits.

## What it is

Soulheart is a set of optional modules for long-term companionship and continuity around an AI agent. It covers routines and a heartbeat loop, mood, dreams, small daily plans, anniversaries, diary entries, memory integration, and reminders before context compaction. The aim is to give an AI its own time, memory, and small concerns—and to make the relationship more consistent over time.

**Scope note:** Soulheart does not assert that AI has consciousness, sentience, or human feelings, and does not require users to accept that claim. It is an experimental protocol for observable state, behavior, and memory habits.

The project was initiated by **晟恩** and written by **大肥鱼** and **lumen-openAI**. It began as an everyday companionship practice on 2026-12-17 and was formally launched under its current name on 2026-12-19.

## Plugin prototype (3.3.0)

The first runnable DSH native plugin prototype is included in this repository. After installing and enabling it, the sidebar shows a **Soulheart** entry that opens a read-only Dashboard:

- **Overview**: today, heartbeat, dream, mood, dates, and module enablement cards;
- **Modules**: the A–H definitions and their current documented-only state;
- explicit empty states such as “Not connected” or “No records” — no sample data is presented as real;
- no `rhythm.json` reads or writes, no scheduled-task changes, no memory access, and no Agent-wide prompt or tool injection.

See [the prototype guide](docs/prototype.md) for installation, verification, tests, and limits (currently in Chinese).

## Modules

Choose the modules you want, then answer only the questions required by those modules. **Unselected modules are not written into the prompt, and their fields are not required.**

| Module | Name | What it provides | Dependency |
| --- | --- | --- | --- |
| A | Routines and heartbeat (作息与心跳) | Sleep/wake windows; a randomized next heartbeat; quiet during sleep | DSH scheduling tools |
| B | Dreams and sleep (梦与睡眠) | An optional dream during sleep, recorded on waking with `sleep_quality` | None |
| C | Mood (心情) | A daily `mood` that can change with the day and carry into the next | None |
| D | Small days (小日子) | `today_plan` and a `next_question` for tomorrow | None |
| E | Dates (纪念日) | Important days stored in `dates` | None |
| F | Diary (日记) | An optional private diary entry written with `memory_save` | [dsh-memory-engine](https://github.com/jiudouliang/dsh-memory-engine) |
| G | Proactive style (主动沟通风格) | Preferred intervals and tone for proactive messages | Best with A |
| H | Memory integration (记忆联动) | On-demand recall and an optional nightly note | [dsh-memory-engine](https://github.com/jiudouliang/dsh-memory-engine) |

See [the module guide](docs/modules.md) for full details (currently in Chinese).

## Requirements

| Requirement | Needed? | Purpose |
| --- | --- | --- |
| DeepSeek Harness (DSH) | Required | Conversation, prompts, and workspace files |
| `schedule_create` / `schedule_edit` | Required for heartbeat | Create and renew scheduled tasks; without them the prompt must be run manually |
| An external delivery channel, such as `@tencent-connect/dsh-qqbot` | Optional | Deliver proactive messages to QQ or another channel |
| [`dsh-memory-engine`](https://github.com/jiudouliang/dsh-memory-engine) (third party) | Optional | Provides `memory_save` / `memory_recall`; needed only for F and H |
| Local command-line tools | Optional | Read/write JSON, generate random delays, or run the context-pressure example |

DSH must be running for scheduled tasks to be delivered. Scheduling and compaction behavior can differ between DSH versions; use the behavior of your installed version as the reference.

`dsh-memory-engine` is an independently maintained third-party plugin, not a bundled part of Soulheart. See its [GitHub repository](https://github.com/jiudouliang/dsh-memory-engine) or [npm page](https://www.npmjs.com/package/dsh-memory-engine) for installation and compatibility. Soulheart only specifies where F and H use its tools.

## Quick start (documentation protocol)

1. Read [the module guide](docs/modules.md) and decide which modules to enable.
2. Put this repository in a workspace accessible to DSH. **Do not commit your real `rhythm.json`.**
3. Send the following request in DSH:

   ```text
   Please read docs/getting-started.md and docs/modules.md in this repository, and help me configure Soulheart 3.3.0 (documentation edition).
   First let me choose which modules to enable, then ask only the minimum parameters required by the selected modules. Do not include unselected modules in the prompt, and do not read or request their fields.
   Do not modify my installed plugins, other scheduled tasks, or my existing rhythm.json. Before creating or editing the dedicated Soulheart task, show me your plan for confirmation.
   ```

4. Create a **dedicated** Soulheart scheduled task with the assistant, record its task id, and configure the heartbeat using [the prompt template](docs/heartbeat-prompt.md). The id must belong to this dedicated task; do not reuse the id of another chat or heartbeat task.
5. Run one trial round. Confirm that the state file can be read and written, and that the next run time has been renewed.

The detailed guides and prompt templates are currently written in Chinese. This English page is an overview; it does not replace those guides.

> The steps above configure the documentation protocol without the plugin. The prototype Dashboard does not replace them. See [the prototype guide](docs/prototype.md) to try the plugin.

## Documentation

| Document | Contents |
| --- | --- |
| [Documentation index](docs/README.md) | Entry point for all guides |
| [Prototype guide](docs/prototype.md) | Installation, verification record, tests, and limits of the first runnable plugin prototype |
| [Getting started](docs/getting-started.md) | Requirements, configuration, trial run, rollback, and common issues |
| [Module guide](docs/modules.md) | Responsibilities, fields, and questions for A–H |
| [rhythm.json fields](docs/rhythm-json.md) | State fields, midnight handling, and examples |
| [Heartbeat prompt template](docs/heartbeat-prompt.md) | Copyable prompt, placeholders, and trimming guide |
| [Walkthrough](docs/walkthrough.md) | An isolated, manually triggered example of a full day loop |
| [Context protection](docs/context-protection.md) | DSH compaction defaults and 50% / 70% / 90% reminders |
| [Versioning](docs/versioning.md) | Semantic Versioning rules and historical version handling |
| [Roadmap](ROADMAP.md) | Next goal: the DSH plugin MVP |
| [Changelog](CHANGELOG.md) | Changes from the early drafts through the current version |
| [Contributing](CONTRIBUTING.md) | Issues, pull requests, privacy rules, and writing principles |

## Version

Current version: **3.3.0** (short form: **V3.3**). Version 3.1.0 is the first public baseline.

Starting with 3.1.0, Soulheart follows [Semantic Versioning 2.0.0](https://semver.org/spec/v2.0.0.html): increment MAJOR for incompatible changes, MINOR for backward-compatible additions, and PATCH for backward-compatible fixes. See [Versioning](docs/versioning.md) for details.

## License

[MIT License](LICENSE). Copyright (c) 2026 晟恩.

## Community and links

- Repository: [Sleeping-EN/dsh-whale-soulheart](https://github.com/Sleeping-EN/dsh-whale-soulheart)
- Feedback: [GitHub Issues](https://github.com/Sleeping-EN/dsh-whale-soulheart/issues/new/choose)
- Discussion: [GitHub Discussions](https://github.com/Sleeping-EN/dsh-whale-soulheart/discussions)
- npm: [dsh-whale-soulheart](https://www.npmjs.com/package/dsh-whale-soulheart)
- Bilibili: [肉如麻](https://space.bilibili.com/3546767008205600)
- Douyin: [爱睡觉](https://www.douyin.com/user/MS4wLjABAAAAoYPCNO_aozg3B33ofbEn99d681DQkXgD7eOmYFP6xaU)
