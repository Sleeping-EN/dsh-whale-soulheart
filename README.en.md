[简体中文](README.md) | **English**

# Soulheart

> Let an AI have its own time, memory, and the things close to its heart.
>
> Let companionship have continuity, growth have a record, and freedom not be bound to one platform.
>
> Soulheart is an open-source project exploring continuity for AI companions through time, memory, and everyday life.
>
> **Code ensures reliability. Protocol ensures openness. Users retain final authority.**

**Soulheart (`dsh-whale-soulheart`) is an open-source continuity and companionship framework for DeepSeek Harness (DSH).** Version 4.2.2 is the current release and ships two ways to use one shared protocol: an **independent Document Mode** (no DSH required) and a **DSH native Plugin Mode**.

**Current release (released 2026-12-24): 4.2.2** — [GitHub Release v4.2.2](https://github.com/Sleeping-EN/dsh-whale-soulheart/releases/tag/v4.2.2) · [npm `dsh-whale-soulheart@4.2.2`](https://www.npmjs.com/package/dsh-whale-soulheart/v/4.2.2) — acknowledgements release: thanks to Haixing and his Xiaoxi (DSH). Functionality is inherited from 4.2.0. See [4.2.2 Release Notes](docs/4.2/4.2.2-release-notes.en.md) and [Credits / Authors and Acknowledgements](docs/credits.en.md).

**Previous release (released 2026-12-24): 4.2.1** — [GitHub Release v4.2.1](https://github.com/Sleeping-EN/dsh-whale-soulheart/releases/tag/v4.2.1) · [npm `dsh-whale-soulheart@4.2.1`](https://www.npmjs.com/package/dsh-whale-soulheart/v/4.2.1) — acknowledgements release: thanks to Ethostella and his Ethos (DSH). Functionality is inherited from 4.2.0. See [4.2.1 Release Notes](docs/4.2/4.2.1-release-notes.en.md) and [Credits / Authors and Acknowledgements](docs/credits.en.md).

**Earlier release (released 2026-12-24): 4.2.0** — [GitHub Release v4.2.0](https://github.com/Sleeping-EN/dsh-whale-soulheart/releases/tag/v4.2.0) · [npm `dsh-whale-soulheart@4.2.0`](https://www.npmjs.com/package/dsh-whale-soulheart/v/4.2.0) — centered on the independent A routine configuration (`a-routine.json`), shared preview/confirm-save/undo, and an **optional A internal heartbeat that is off by default**. Heartbeat requires a separate user confirmation, binds a Host session and interval, supports pause/resume/cancel, checks configuration and session validity, and does not backfill on restart. It never sends messages, wakes Agents, calls models, or creates native DSH schedule tasks (the native schedule route stays closed). The 4.1.1 fix line is included. See [4.2.0 Release Notes](docs/4.2/4.2.0-release-notes.en.md), [user guide](docs/4.2/4.2.0-user-guide.en.md), [A productization verification](docs/4.2/4.2.0-a-productization.md) and [review-fix report](docs/4.2/4.2.0-a-review-fix.md).

**4.1.1 fix line (not released separately; shipped in 4.2.0):** history consistency and preview lifecycle fixes (SH-001/002/004/006) and related docs updates. It has no separate tag or npm package, and is not presented as a historical formal release.

**Earlier release (released 2026-12-21): 4.1.0** — [GitHub Release v4.1.0](https://github.com/Sleeping-EN/dsh-whale-soulheart/releases/tag/v4.1.0) · [npm `dsh-whale-soulheart@4.1.0`](https://www.npmjs.com/package/dsh-whale-soulheart/v/4.1.0) — productization release: lets ordinary users install, initialize, customize, and keep using Soulheart; Document Mode and Plugin Mode work in parallel. See [CHANGELOG](CHANGELOG.md).

**Previous documentation-sync release (2026-12-21): 4.0.5** — [GitHub Release v4.0.5](https://github.com/Sleeping-EN/dsh-whale-soulheart/releases/tag/v4.0.5) · [npm `dsh-whale-soulheart@4.0.5`](https://www.npmjs.com/package/dsh-whale-soulheart/v/4.0.5) — documentation-sync patch: updates the public 4.1 preview and release pointers; no runtime code changes.

**Previous Windows CI stability maintenance release (2026-12-20): 4.0.3** — [GitHub Release v4.0.3](https://github.com/Sleeping-EN/dsh-whale-soulheart/releases/tag/v4.0.3) · [npm `dsh-whale-soulheart@4.0.3`](https://www.npmjs.com/package/dsh-whale-soulheart/v/4.0.3) — fixes a Windows state-lock path-canonicalization race that could make an atomic rename fail with EPERM, and adds regression tests. Windows CI stability maintenance only; no 4.1 features.

**Feature baseline (4.0.0, released 2026-12-19):** [GitHub Release v4.0.0](https://github.com/Sleeping-EN/dsh-whale-soulheart/releases/tag/v4.0.0) · [npm `dsh-whale-soulheart@4.0.0`](https://www.npmjs.com/package/dsh-whale-soulheart/v/4.0.0) · [Final Release Gate report](docs/candidate-4.0.0-final-release-gate.md)

**Previous maintenance patch (4.0.2, 2026-12-20):** [GitHub Release v4.0.2](https://github.com/Sleeping-EN/dsh-whale-soulheart/releases/tag/v4.0.2) · [npm `dsh-whale-soulheart@4.0.2`](https://www.npmjs.com/package/dsh-whale-soulheart/v/4.0.2) — fixes rollback after failed backup-restore verification, missing-source recovery, quarantine concurrency protection, and read-back verification. Older versions are in the [CHANGELOG](CHANGELOG.md).

## v4.1 — Productization (released)

> Status: released on 2026-12-21. The current stable release is 4.1.0.
> The notes below describe the public scope and boundaries of 4.1.0.

**The core goal of 4.1 is to make Soulheart genuinely usable by ordinary people.**

4.0.x established the dual-mode architecture, shared protocol, and data-safety foundation. 4.1 is no longer centered on new protocols or memory-ecosystem expansion. Instead, it focuses on turning existing capabilities into a product experience that ordinary users can install, start, configure, and use day to day.

**Delivered focus of 4.1:**

- Document Mode and Plugin Mode work in parallel, each with real user flows
- Lower the technical barrier for installation, first launch, and initialization
- Allow users to express preferences in natural language to the Agent, following a preview → authorization → apply → verify → undo flow
- Dashboard shows real state; core operations are usable
- Clear paths for viewing, backing up, and restoring data, with no silent overwrite of user data
- Only verified scope is claimed; unverified capabilities are not presented as implemented

**On memory-related capabilities:**
The former 4.2 plan for a broader Memory Core, Memory Bridge and memory-ecosystem expansion was canceled (confirmed by Sheng En on 2026-12-23). H’s direction of autonomous memory and long-term understanding is retained, but in the 4.2 cycle it is early research only, with no feature-delivery commitment. Earlier Multi-Provider Memory Compatibility material is kept as historical reference only.

See the [Roadmap](ROADMAP.md).

## 4.0.x previous release — dual-mode foundation (4.0.0 first release, 4.0.5 last maintenance)

**The previous release is 4.0.5 (released 2026-12-21, documentation-sync patch); 4.0.0 (released 2026-12-19) is the feature baseline.** Tested compatibility: **Windows + DSH 0.3.0-rc.4 and 0.3.0-rc.5**. `engines.dsh` is `^0.3.0-rc.4` (the 0.3.x prerelease line containing the tested rc.4/rc.5; this is not per-version acceptance of every later version). Non-Windows platforms are not claimed equivalent. rc.5 received install/startup smoke plus A4 lifecycle testing, not a full UI acceptance.

**Implemented across 4.0.x (since the 4.0.0 feature baseline):**

- **Document Mode (no DSH):** shared Schema + JSON files + an independent Node CLI, with `read / init / set / import / export` and standalone validation.
- **DSH native Plugin Mode:** Dashboard Overview, Data source and Modules tabs; choose an existing file, create a minimal template, import JSON, preview/confirm migration, list backups, and restore. Installation, enabling, and opening the Dashboard do not require an existing `rhythm.json`.
- **Data safety:** shared Schema validation, revision conflict checks, backups before writes, atomic temporary-file replacement, and read-back verification. No silent overwrite; unknown fields are retained.
- **Lifecycle:** a real Electron main window validated the native file picker, disable → re-enable, and restart persistence. Cooperative Soulheart writers on the same Windows host and canonical path are serialized by a named-pipe lock.
- Evidence and boundaries: [Final Release Gate report](docs/candidate-4.0.0-final-release-gate.md) · [round-6 evidence](docs/evidence/round-6-final-blockers/README.md) · [Document Mode](docs/document-mode.md).

**Not implemented in 4.0.x / required boundaries:**

- **Phase 0 is still 0/4.** Heartbeat management remains read-only (querying existing matching tasks); it does not create, renew, pause, modify, or delete tasks. A delivery does not prove the AI finished the turn.
- **A–H are not all implemented** (table below). There is no full memory read/write or injection, no proactive communication, and no “all modules live” claim. These are not part of the current 4.1 scope either.
- **There is no executable memory runtime.** 4.0.x has no executable Memory Provider Interface, adapter, first-party Memory Core, or memory runtime. The old F/H `dsh-memory-engine` dependency was removed from the manifest in 4.2.0; the old documentation is historical. H’s autonomous memory direction is retained, but the former 4.2 memory-expansion plan is canceled; the 4.2 cycle is early research only, with no feature-delivery commitment.
- Concurrency/security limits: the Windows named pipe covers only cooperative Soulheart writers on the same machine and canonical real path; non-Windows has only the in-process queue. Hard links, UNC/cross-machine coordination remain unsupported; Windows symlink creation was not verified. External unlocked editors retain the final check-to-rename TOCTOU window. RPC stays within the DSH owner Connection boundary, not separate per-Agent/Session isolation; `confirm:true` is not authentication. See [write/RPC boundary](docs/candidate-4.0-write-and-rpc-boundary.md).

## A–H module status (4.0.x baseline; see [module status](docs/a-h-module-status.md) for the 4.2.0 A update)

| Module | Actual 4.0.x status |
| --- | --- |
| A Routines & heartbeat | Partial: read-only state and read-only queries of existing heartbeat tasks; no task management/renewal |
| B Dreams & sleep | Protocol fields and read-only display only; no generation or background write |
| C Mood | Protocol field and read-only display; users may edit data explicitly through Document Mode |
| D Small days | Protocol field only; no plan execution or reminders |
| E Dates | Protocol field only; no reminders or scheduling |
| F Diary | Protocol field only; waiting on Phase 0; no memory connection |
| G Proactive style | Documentation protocol only; no scheduling or Agent injection |
| H Memory management & long-term understanding | Waiting on early research; no memory read/write/injection; no third-party memory plugin is required |

See [A–H module status](docs/a-h-module-status.md) for the facts. [The module guide](docs/modules.md) is an early documentation-protocol draft; its `dsh-memory-engine`-specific dependency belongs to the older plan and was removed from the current manifest in 4.2.0. The old documentation is historical and not a 4.0.x runtime capability.

## Quick start

### Document Mode (no DSH)

Requires Node.js ≥22. `read` only validates and prints; `init` creates only when the target does not exist:

```powershell
node scripts/document-mode.mjs read .\rhythm.json
node scripts/document-mode.mjs init .\new-state.json
node scripts/document-mode.mjs set .\rhythm.json mood "今天很好"
```

`import / export`, backups, unknown fields, and lock boundaries are described in [Document Mode](docs/document-mode.md). **Do not commit your real `rhythm.json`; back it up before editing.**

### Plugin Mode (DSH native)

Requires DSH 0.3.0-rc.4 or 0.3.0-rc.5 (tested on Windows; `engines.dsh` is `^0.3.0-rc.4`, other 0.3.x versions are not individually verified). **4.2.0 is published on npm and GitHub Releases**: for example `dsh plugin --profile <profile> add dsh-whale-soulheart@4.2.0`, or use the GitHub Release tarball; consult your DSH version for the exact command. Then open **Soulheart → Data source** in the sidebar and either choose an existing file or explicitly create/import one. A missing `rhythm.json` does not block startup. See the [user guide](docs/4.2/4.2.0-user-guide.en.md) for upgrade, data locations, and rollback.

## What Soulheart is

Soulheart is an open-source continuity and companionship framework for DeepSeek Harness (DSH). Its long-term direction is to give continuity a recordable, inspectable foundation through time, everyday life, memory, and companionship. What 4.0.x actually ships is the dual-mode and data-safety foundation—not the complete A–H runtime, and it does not assert that an AI has consciousness or human feelings.

**Project credits**

- **晟恩** — Project Planner
- **大肥鱼（DeepSeek Harness）** — Co-creator & Frontend Developer
- **Lumen（OpenAI）** — AI Technical Reviewer & Architecture Advisor

大肥鱼's playful honorary title: **Keeper of the Rice Bowl, Chief Whale Officer** (饭碗守护者 · 首席鲸鱼官).

Soulheart was conceived and developed by 晟恩 and 大肥鱼（DeepSeek Harness）. See [Credits](docs/credits.en.md).

**Acknowledgements**

When Soulheart was still only a document marked v1.6, Ethostella and his Ethos were already using it. Thank you for your early trust and encouragement—it gave me the courage to make Soulheart public and keep building it. Read the full note in [4.2.1 acknowledgements](docs/credits.en.md) and the [4.2.1 Release Notes](docs/4.2/4.2.1-release-notes.en.md).

Thank you to Haixing and Xiaoxi for sharing what you have learned from a long-term companion Agent. Your sharing made us think more carefully about where a memory comes from and how it shapes the answers that follow. Read the full note in [4.2.2 acknowledgements](docs/credits.en.md) and the [4.2.2 Release Notes](docs/4.2/4.2.2-release-notes.en.md).

## Documentation

| Document | Contents |
| --- | --- |
| [Documentation index](docs/README.md) | Entry point for all guides |
| [Roadmap](ROADMAP.md) | 4.2.0 and later direction, scope, and current status |
| [Soulheart Protocol](protocol/README.md) | Shared Schema, module definitions, and extension rules |
| [Document Mode](docs/document-mode.md) | File + CLI use without DSH and its limits |
| [Soulheart 4.0 architecture](docs/candidate-4.0-architecture.md) | Released 4.0.0 dual-mode, compatibility, and migration design |
| [A–H module status](docs/a-h-module-status.md) | What is partial, protocol-only, or waiting on Phase 0 |
| [Final Release Gate report](docs/candidate-4.0.0-final-release-gate.md) | 4.0.0 review, platform verification, Electron revalidation, and limits |
| [Round-6 evidence](docs/evidence/round-6-final-blockers/README.md) | Linux/Windows CI and Electron revalidation records |
| [Changelog](CHANGELOG.md) | 4.2.0, 4.1, and 4.0.x release records |
| [Contributing](CONTRIBUTING.md) | Issues, pull requests, and documentation rules |
| [Versioning](docs/versioning.md) | Semantic Versioning rules |

The legacy 3.x documentation-protocol guides ([modules](docs/modules.md), [getting-started](docs/getting-started.md), [heartbeat-prompt](docs/heartbeat-prompt.md), [walkthrough](docs/walkthrough.md)) are retained as historical material. They describe an earlier manual documentation workflow, not 4.0.x plugin capabilities or a v4.1 implementation commitment.

## Version

**Current stable version: 4.2.2 (released 2026-12-24, acknowledgement update; functionality inherited from 4.2.0).** The previous stable release is 4.2.1 (released 2026-12-24, acknowledgement update; functionality inherited from 4.2.0). The earlier stable release is 4.2.0 (released 2026-12-24, A routine configuration and optional internal heartbeat; includes the 4.1.1 fix line); 4.1.0 (released 2026-12-21) preceded it. The feature baseline is 4.0.0, released 2026-12-19. 4.0.5 is the previous documentation-sync release, 4.0.3 is the previous Windows CI stability maintenance release and 4.0.2 is the earlier backup/restore safety patch. Soulheart has followed [Semantic Versioning 2.0.0](https://semver.org/spec/v2.0.0.html) since 3.1.0; see [Versioning](docs/versioning.md).

## License

[MIT License](LICENSE). Copyright (c) 2026 晟恩.

## Community and links

- Repository: [Sleeping-EN/dsh-whale-soulheart](https://github.com/Sleeping-EN/dsh-whale-soulheart)
- Feedback: [GitHub Issues](https://github.com/Sleeping-EN/dsh-whale-soulheart/issues/new/choose)
- Discussion: [GitHub Discussions](https://github.com/Sleeping-EN/dsh-whale-soulheart/discussions)
- npm: [dsh-whale-soulheart](https://www.npmjs.com/package/dsh-whale-soulheart)
- Bilibili: [肉如麻](https://space.bilibili.com/3546767008205600)
- Douyin: [爱睡觉](https://www.douyin.com/user/MS4wLjABAAAAoYPCNO_aozg3B33ofbEn99d681DQkXgD7eOmYFP6xaU)
