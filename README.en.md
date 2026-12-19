[简体中文](README.md) | **English**

# Soulheart

> The user's fish has a soul and a heart that belong to them alone.

**Soulheart (`dsh-whale-soulheart`) is a companionship and growth framework for AI agents running on DeepSeek Harness (DSH).**

> [!IMPORTANT]
> **Latest public release: 3.4.0, the Phase 1.5 runnable native DSH plugin prototype.** The Host reads the real `rhythm.json`, the Dashboard shows real state and classified read errors, and queries tasks that match Soulheart protocol signatures.
>
> The 3.4.0 release does not write `rhythm.json`, does not create, renew or change scheduled tasks, and does not access memory or inject Agent-wide prompts or tools. The A–H modules remain mainly documentation protocol; the full plugin MVP and Phase 0 are not complete. See [the Phase 1.5 report](docs/phase-1.5.md) for verification and limits.

## Candidate 4.0.0 — final-acceptance candidate (not released)

The `main` branch is the acceptance baseline for the **4.0.0** release candidate. **There is no 4.0.0 release or tag.** It includes:

- `protocol/` as a host-independent shared protocol directory (state schema, A–H module definitions, user extension format). The plugin consumes it, while Document Mode works without DSH via the [Document Mode CLI](docs/document-mode.md) (read, modify, import, export, validate), or just `node scripts/check-rhythm.mjs <file>` for validation.
- A new **Data source** Dashboard tab: choose an existing file, import JSON, create a minimal template, preview/apply migration, list backups, and restore a backup. The plugin can install and open without a pre-existing `rhythm.json`.
- The state snapshot remains read-only. Initialisation, import, migration and restore write only after explicit confirmation; writes validate the schema and revision, make a backup, write atomically, then read back to verify. On Windows, cooperative Soulheart writers using the same host and resolved path are serialized by a named-pipe lock. External programs that edit files directly, path aliases and non-Windows platforms are not covered; see the [write/RPC boundary](docs/candidate-4.0-write-and-rpc-boundary.md).
- Heartbeat access is still read-only, Phase 0 has not passed, custom modules are not executed, and A–H remains a documented map.

The latest release-gate decision is in the [Final Release Gate report](docs/candidate-4.0.0-final-release-gate.md) with [round-6 evidence](docs/evidence/round-6-final-blockers/README.md): the npm attribution and Linux cross-platform test blockers found by Lumen's independent review are fixed and supported by Windows/Linux CI and real Electron revalidation. The decision is **READY for 晟恩's final release approval**; 4.0.0 is not released and no tag/Release/npm publication may happen before that approval. The earlier [final acceptance report](docs/candidate-4.0.0-final-acceptance.md) and [round-5 readiness](docs/candidate-4.0.0-release-readiness.md) are historical. Architecture and formats: [Candidate 4.0 architecture](docs/candidate-4.0-architecture.md), [Soulheart Protocol](protocol/README.md); other material: [baseline](docs/candidate-4.0-baseline.md), [schema consistency](docs/candidate-4.0-schema-consistency.md), [write/RPC boundary](docs/candidate-4.0-write-and-rpc-boundary.md), [Phase 0 status](docs/candidate-4.0-phase0-status.md).

## What it is

Soulheart is a set of optional modules for long-term companionship and continuity around an AI agent. It covers routines and a heartbeat loop, mood, dreams, small daily plans, anniversaries, diary entries, memory integration, and reminders before context compaction. The aim is to give an AI its own time, memory, and small concerns—and to make the relationship more consistent over time.

**Scope note:** Soulheart does not assert that AI has consciousness, sentience, or human feelings, and does not require users to accept that claim. It is an experimental protocol for observable state, behavior, and memory habits.

**Project credits**

- **晟恩** — Project Planner
- **大肥鱼（DeepSeek Harness）** — Co-creator & Frontend Developer
- **Lumen（OpenAI）** — AI Technical Reviewer & Architecture Advisor (not listed as a code committer)

大肥鱼's playful honorary title: **Keeper of the Rice Bowl, Chief Whale Officer** (饭碗守护者 · 首席鲸鱼官).  
Soulheart was conceived and developed by 晟恩 and 大肥鱼（DeepSeek Harness）. We hope every person's fish can have its own time, memories, and things held close to the heart. It began as an everyday companionship practice on 2026-12-17 and was formally launched under its current name on 2026-12-19.

## Released plugin prototype (3.4.0)

The Phase 1.5 DSH native plugin prototype is included in this repository. After installing and enabling it, the sidebar shows a **Soulheart** entry that opens a read-only Dashboard:

- **Real read-only state**: the Host reads and validates `rhythm.json`; success, unconfigured, missing, JSON syntax, field, version and unreadable problems are shown separately. A failed read never displays defaults.
- **Heartbeat observation**: queries existing host tasks and shows only tasks that match their own id in the prompt, a `rhythm.json` reference, and a Soulheart marker. It shows enablement, next time and last delivery. It does not create, renew or modify tasks; “delivered” does not mean the AI finished the turn.
- **Overview / Modules**: Overview shows real state, errors, heartbeat and match context; Modules remains the A–H definitions marked “Documented · not connected”.
- the 3.4.0 release has no `rhythm.json` writes, no memory access, and no Agent-wide prompt or tool injection; current `main` candidate changes are described above.

See [the prototype guide](docs/prototype.md) and [the Phase 1.5 report](docs/phase-1.5.md) for installation, tests, verification, and limits (currently in Chinese).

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
   Please read docs/getting-started.md and docs/modules.md in this repository, and help me configure Soulheart 3.4.0 (documentation edition).
   First let me choose which modules to enable, then ask only the minimum parameters required by the selected modules. Do not include unselected modules in the prompt, and do not read or request their fields.
   Do not modify my installed plugins, other scheduled tasks, or my existing rhythm.json. Before creating or editing the dedicated Soulheart task, show me your plan for confirmation.
   ```

4. Create a **dedicated** Soulheart scheduled task with the assistant, record its task id, and configure the heartbeat using [the prompt template](docs/heartbeat-prompt.md). The id must belong to this dedicated task; do not reuse the id of another chat or heartbeat task.
5. Run one trial round. Confirm that the state file can be read and written, and that the next run time has been renewed.

The detailed guides and prompt templates are currently written in Chinese. This English page is an overview; it does not replace those guides.

> The steps above configure the documentation protocol without the plugin. The read-only prototype does not replace them. See [the prototype guide](docs/prototype.md) to try the plugin.

## Documentation

| Document | Contents |
| --- | --- |
| [Documentation index](docs/README.md) | Entry point for all guides |
| [Candidate 4.0 architecture](docs/candidate-4.0-architecture.md) | Unreleased dual-mode, compatibility, migration, and security boundaries |
| [Soulheart Protocol](protocol/README.md) | Shared Schema, module definitions and extension rules |
| [Prototype guide](docs/prototype.md) | Installation, run screenshots, and limits of the 3.4.0 prototype |
| [Phase 1.5 report](docs/phase-1.5.md) | Real state reads, heartbeat observation, lifecycle and acceptance results |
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

Latest public release: **3.4.0**. Version 3.1.0 is the first public baseline; Candidate 4.0 on `main` is unreleased.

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
