[简体中文](README.md) | **English**

# Soulheart

> Let an AI have its own time, memory, and the things close to its heart.
>
> Let companionship have continuity, growth have a record, and freedom not be bound to one platform.
>
> Soulheart is an open-source project exploring continuity for AI companions through time, memory, and everyday life.
>
> **Code ensures reliability. Protocol ensures openness. Users retain final authority.**

**Soulheart (`dsh-whale-soulheart`) is an open-source continuity and companionship framework for DeepSeek Harness (DSH).** Version 4.0.3 is the current release and ships two ways to use one shared protocol: an **independent Document Mode** (no DSH required) and a **DSH native Plugin Mode**.

**Current release (released 2026-12-20): 4.0.3** — [GitHub Release v4.0.3](https://github.com/Sleeping-EN/dsh-whale-soulheart/releases/tag/v4.0.3) · [npm `dsh-whale-soulheart@4.0.3`](https://www.npmjs.com/package/dsh-whale-soulheart/v/4.0.3) — fixes a Windows state-lock path-canonicalization race that could make an atomic rename fail with EPERM, and adds regression tests. Windows CI stability maintenance only; no 4.1 features. See [CHANGELOG](CHANGELOG.md).

**Feature baseline (4.0.0, released 2026-12-19):** [GitHub Release v4.0.0](https://github.com/Sleeping-EN/dsh-whale-soulheart/releases/tag/v4.0.0) · [npm `dsh-whale-soulheart@4.0.0`](https://www.npmjs.com/package/dsh-whale-soulheart/v/4.0.0) · [Final Release Gate report](docs/candidate-4.0.0-final-release-gate.md)

**Previous maintenance patch (4.0.2, 2026-12-20):** [GitHub Release v4.0.2](https://github.com/Sleeping-EN/dsh-whale-soulheart/releases/tag/v4.0.2) · [npm `dsh-whale-soulheart@4.0.2`](https://www.npmjs.com/package/dsh-whale-soulheart/v/4.0.2) — fixes rollback after failed backup-restore verification, missing-source recovery, quarantine concurrency protection, and read-back verification. Older versions are in the [CHANGELOG](CHANGELOG.md).

## v4.1 in development — productization and zero-barrier use

> **Status: in development; not released. There is no v4.1 package, tag, or compatibility claim yet.** The current stable release remains 4.0.3. The primary 4.1 goal is making Soulheart usable by ordinary people, not adding more protocol or memory-ecosystem scope.

4.1 focuses on turning existing capabilities into a usable product:
- environment checks, installation and first-start guidance, existing-data detection and safe initialization;
- Agent-assisted natural-language customization with user authorization: understand → preview → authorization → apply → verify → undo;
- everyday Dashboard use, module pause/resume, and clear data management;
- plain-language errors, recovery paths, and real state status;
- independent Document Mode alongside Plugin Mode.

**4.2 (direction only, not implemented):** broader Soulheart memory capability, Memory Bridge, integration with existing memory environments, wider cross-Agent/environment collaboration and memory ecosystem work. This is a high-level direction, not a commitment to specific functionality or dates.

> The earlier **Multi-Provider Memory Compatibility** drafts remain under [historical 4.1 design material](docs/v4.1-memory-analysis.md) as input for the 4.2 direction. They are not the current 4.1 public identity or commitment. Current 4.1 work follows `docs/4.1/` and the 4.1 program brief.

## 4.0.x current release — dual-mode foundation (4.0.0 first release, 4.0.3 current maintenance)

**The current release is 4.0.3 (released 2026-12-20); 4.0.0 (released 2026-12-19) is the feature baseline.** Tested compatibility: **Windows + DSH 0.3.0-rc.4** (the exact `engines.dsh` pin). Other DSH versions and other platforms are not claimed as equivalent.

**Implemented across 4.0.x (since the 4.0.0 feature baseline):**

- **Document Mode (no DSH):** shared Schema + JSON files + an independent Node CLI, with `read / init / set / import / export` and standalone validation.
- **DSH native Plugin Mode:** Dashboard Overview, Data source and Modules tabs; choose an existing file, create a minimal template, import JSON, preview/confirm migration, list backups, and restore. Installation, enabling, and opening the Dashboard do not require an existing `rhythm.json`.
- **Data safety:** shared Schema validation, revision conflict checks, backups before writes, atomic temporary-file replacement, and read-back verification. No silent overwrite; unknown fields are retained.
- **Lifecycle:** a real Electron main window validated the native file picker, disable → re-enable, and restart persistence. Cooperative Soulheart writers on the same Windows host and canonical path are serialized by a named-pipe lock.
- Evidence and boundaries: [Final Release Gate report](docs/candidate-4.0.0-final-release-gate.md) · [round-6 evidence](docs/evidence/round-6-final-blockers/README.md) · [Document Mode](docs/document-mode.md).

**Not implemented in 4.0.x / required boundaries:**

- **Phase 0 is still 0/4.** Heartbeat management remains read-only (querying existing matching tasks); it does not create, renew, pause, modify, or delete tasks. A delivery does not prove the AI finished the turn.
- **A–H are not all implemented** (table below). There is no full memory read/write or injection, no proactive communication, and no “all modules live” claim. v4.1 does not automatically promise these either.
- **There is no v4.1 memory implementation.** 4.0.x has no executable Memory Provider Interface, adapter, first-party Memory Core, or memory runtime. `dsh-memory-engine` appears only in F/H protocol dependency metadata and old documentation. The v4.1 direction is above; other providers still need gradual adaptation.
- Concurrency/security limits: the Windows named pipe covers only cooperative Soulheart writers on the same machine and canonical real path; non-Windows has only the in-process queue. Hard links, UNC/cross-machine coordination remain unsupported; Windows symlink creation was not verified. External unlocked editors retain the final check-to-rename TOCTOU window. RPC stays within the DSH owner Connection boundary, not separate per-Agent/Session isolation; `confirm:true` is not authentication. See [write/RPC boundary](docs/candidate-4.0-write-and-rpc-boundary.md).

## A–H module status (4.0.x)

| Module | Actual 4.0.x status |
| --- | --- |
| A Routines & heartbeat | Partial: read-only state and read-only queries of existing heartbeat tasks; no task management/renewal |
| B Dreams & sleep | Protocol fields and read-only display only; no generation or background write |
| C Mood | Protocol field and read-only display; users may edit data explicitly through Document Mode |
| D Small days | Protocol field only; no plan execution or reminders |
| E Dates | Protocol field only; no reminders or scheduling |
| F Diary | Protocol field only; waiting on Phase 0; no memory connection |
| G Proactive style | Documentation protocol only; no scheduling or Agent injection |
| H Memory integration | Waiting on Phase 0; no memory read/write/injection; the v4.1 first-party Memory Core and provider compatibility are unimplemented plans |

See [A–H module status](docs/a-h-module-status.md) for the facts. [The module guide](docs/modules.md) is an early documentation-protocol draft; its `dsh-memory-engine`-specific dependency belongs to the older plan and must be reconciled with the v4.1 direction of multiple providers plus Soulheart's own memory. It is not a 4.0.x runtime capability.

## Quick start

### Document Mode (no DSH)

Requires Node.js ≥22. `read` only validates and prints; `init` creates only when the target does not exist:

```powershell
node scripts/document-mode.mjs read .\rhythm.json
node scripts/document-mode.mjs init .\new-state.json
node scripts/document-mode.mjs set .\rhythm.json mood "今天很好"
```

`import / export`, backups, unknown fields, and lock boundaries are described in [Document Mode](docs/document-mode.md). **Do not commit your real `rhythm.json`; back it up before editing.**

The 4.1 development branch adds a no-command **Document Mode graphical entry**: on Windows, double-click [Start-Document-Mode.cmd](Start-Document-Mode.cmd) to open a local browser UI (default path `%USERPROFILE%\Documents\Soulheart\rhythm.json`; drop an existing file on the `.cmd` to target it). It can read status, create the safe default, preview-then-confirm field edits, list backups and restore them, import an existing JSON only into a missing target, and export the current validated JSON. It remains local-only and DSH-independent. See [Document Mode](docs/document-mode.md) for details and limits.

### Plugin Mode (DSH native)

Requires DSH 0.3.0-rc.4 (only Windows was tested for this release). Install the published `dsh-whale-soulheart@4.0.3` or the matching Release tarball through DSH's plugin management. The CLI form is similar to `dsh plugin --profile <profile> add dsh-whale-soulheart@4.0.3`; consult your DSH version for the exact command. Then open **Soulheart → Data source** in the sidebar and either choose an existing file or explicitly create/import one. A missing `rhythm.json` does not block startup.

The 4.1 development branch has also been piloted with a natural-language Agent install in a clean DSH profile: ask your Agent to inspect, explain the plan, install via DSH's built-in `plugin_manager` with per-action approval, then actually call `soulheart_readiness`; a successful command alone is not accepted as working. Steps, clean-profile results and limits are in the [4.1 Agent installation guide](docs/4.1/4.1-agent-installation.md) (Chinese). **The pilot used a local development directory; no 4.1.0 package exists on npm.**

If Agent changes are auto-rejected, check the current DSH session approval policy: “Never ask” prevents changes from running. Use a session that allows per-action confirmation, or explicitly apply them in the Soulheart UI; previews/authorization still come before any write.

## What Soulheart is

Soulheart is an open-source continuity and companionship framework for DeepSeek Harness (DSH). Its long-term direction is to give continuity a recordable, inspectable foundation through time, everyday life, memory, and companionship. What 4.0.x actually ships is the dual-mode and data-safety foundation—not the complete A–H runtime, and it does not assert that an AI has consciousness or human feelings.

**Project credits**

- **晟恩** — Project Planner
- **大肥鱼（DeepSeek Harness）** — Co-creator & Frontend Developer
- **Lumen（OpenAI）** — AI Technical Reviewer & Architecture Advisor

大肥鱼's playful honorary title: **Keeper of the Rice Bowl, Chief Whale Officer** (饭碗守护者 · 首席鲸鱼官).

Soulheart was conceived and developed by 晟恩 and 大肥鱼（DeepSeek Harness）. See [Credits](docs/credits.md).

## Documentation

| Document | Contents |
| --- | --- |
| [Documentation index](docs/README.md) | Entry point for all guides |
| [Roadmap](ROADMAP.md) | Current 4.1 productization direction; earlier 4.2 multi-provider research is retained as historical input |
| [Current interface analysis](docs/v4.1-memory-analysis.md) | 4.0.0 memory code audit, dsh-memory-engine@1.0.0 surface, and all dependency points |
| [v4.1 Adapter Architecture](docs/v4.1-adapter-architecture.md) | Soulheart Memory Core, Provider Interface, adapters, and multi-provider coexistence (unimplemented) |
| [v4.1 interface & versioning](docs/v4.1-interface-contract.md) | Operation/capability statuses, side effects, errors, version handshake, and dsh-memory-engine mapping (proposed) |
| [v4.1 permissions & security](docs/v4.1-permission-security.md) | Five permissions, risk register, provider automations, and bypass boundaries (analysis) |
| [v4.1 testing & phases](docs/v4.1-testing-plan.md) | Fake-provider contract, own Core, first adapter, and later-phase test strategy |
| [v4.1 Open Questions](docs/v4.1-open-questions.md) | Technical decisions required before implementation (unresolved) |
| [v4.1 author self-review](docs/v4.1-self-review.md) | Self-review verdict, corrections, risks, and unverified boundaries (not independent) |
| [Soulheart Protocol](protocol/README.md) | Shared Schema, module definitions, and extension rules |
| [Document Mode](docs/document-mode.md) | File + CLI use without DSH and its limits |
| [Soulheart 4.0 architecture](docs/candidate-4.0-architecture.md) | Released 4.0.0 dual-mode, compatibility, and migration design |
| [A–H module status](docs/a-h-module-status.md) | What is partial, protocol-only, or waiting on Phase 0 |
| [Final Release Gate report](docs/candidate-4.0.0-final-release-gate.md) | 4.0.0 review, platform verification, Electron revalidation, and limits |
| [Round-6 evidence](docs/evidence/round-6-final-blockers/README.md) | Linux/Windows CI and Electron revalidation records |
| [Changelog](CHANGELOG.md) | 4.0.0–4.0.3 release records and current 4.1 development notes |
| [Contributing](CONTRIBUTING.md) | Issues, pull requests, and documentation rules |
| [Versioning](docs/versioning.md) | Semantic Versioning rules |

The legacy 3.x documentation-protocol guides ([modules](docs/modules.md), [getting-started](docs/getting-started.md), [heartbeat-prompt](docs/heartbeat-prompt.md), [walkthrough](docs/walkthrough.md)) are retained as historical material. They describe an earlier manual documentation workflow, not 4.0.x plugin capabilities or a v4.1 implementation commitment.

## Version

**Current stable version: 4.0.3 (released 2026-12-20 maintenance release; fixes the Windows pre-lock state-lock canonicalization race that could make an atomic rename fail with EPERM, with regression tests).** The feature baseline is 4.0.0, released 2026-12-19; 4.0.2 is the previous backup/restore safety patch. The 4.1 development branch has an unpublished candidate **4.1.0-rc.2** with runnable code and tests, but **no tag, npm publication, or official Release**. See the [4.1 implementation status](docs/4.1/4.1-implementation-status.md) for verified scope and gaps. Soulheart has followed [Semantic Versioning 2.0.0](https://semver.org/spec/v2.0.0.html) since 3.1.0; see [Versioning](docs/versioning.md).

## License

[MIT License](LICENSE). Copyright (c) 2026 晟恩.

## Community and links

- Repository: [Sleeping-EN/dsh-whale-soulheart](https://github.com/Sleeping-EN/dsh-whale-soulheart)
- Feedback: [GitHub Issues](https://github.com/Sleeping-EN/dsh-whale-soulheart/issues/new/choose)
- Discussion: [GitHub Discussions](https://github.com/Sleeping-EN/dsh-whale-soulheart/discussions)
- npm: [dsh-whale-soulheart](https://www.npmjs.com/package/dsh-whale-soulheart)
- Bilibili: [肉如麻](https://space.bilibili.com/3546767008205600)
- Douyin: [爱睡觉](https://www.douyin.com/user/MS4wLjABAAAAoYPCNO_aozg3B33ofbEn99d681DQkXgD7eOmYFP6xaU)
