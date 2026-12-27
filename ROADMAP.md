# Soulheart Roadmap

## Current status

The current stable release is **4.11.1** (released 2026-12-28; DSH dual-version compatibility only, with no new business feature). It retains existing DSH 0.3.0-rc.4 / rc.5 support and adds machine-verified compatibility only for 0.4.0-rc.1; real Host evidence uses DSH 0.3.0-rc.5 and 0.4.0-rc.1 on Windows. It adapts workspace v3, default-environment main directories, multi-directory identity bindings, Session membership by workspace id and `std:timer`, and adds explicit upgrade, backup, rollback and fail-closed guidance. Real context compaction and real cross-model effects remain unverified. See the [4.11.1 Release Notes](docs/4.11/4.11.1-release-notes.md), [4.11.1 User Guide](docs/4.11/4.11.1-user-guide.md), [4.11.1 Verification Record](docs/4.11/4.11.1-verification.md) and [DSH compatibility matrix](maintenance/dsh-compatibility-matrix.en.md).

The **4.12.0** release is a local, unpublished candidate for single-PA Guide integration: first use, protecting an existing companion, cross-module wishes and itemised undo, feedback suggestions and complete exit. It reuses existing services and adds no K module, second scheduler or global business ledger. Real Host checks in this candidate use DSH 0.3.0-rc.5 and 0.4.0-rc.1 on Windows; real context compaction and real cross-model effects remain unverified.

The previous stable release is **4.11.0** (released 2026-12-28; individual continuity, growth evidence and model migration, phase 1, partially implemented; inherited by 4.11.1). It adds a versioned, separately authorized individual archive; evidence-linked growth candidates; open snapshots, quarantine import and a standalone offline reader; guarded apply with conflict/tombstone/lock/consent rechecks and itemised rollback; last-confirmed-snapshot recovery and explicitly synthetic local comparison. It adds no K module, never writes F/J/C/A/G, never restores heartbeat/proactive/tool/model permissions and does not switch models automatically. See [4.11.0 Release Notes](docs/4.11/4.11.0-release-notes.md), [4.11.0 User Guide](docs/4.11/4.11.0-user-guide.md) and [4.11.0 Verification Record](docs/4.11/4.11.0-verification.md).

The prior stable release is **4.10.0** (released 2026-12-27; autonomous life and cross-module coordination, phase 1, partially implemented). It adds an A-opportunity-driven life coordinator with separately confirmed permissions, J learning/share candidates, F drafts, G local reminders, C Agent-state influence and simulated dreams; see [4.10.0 Release Notes](docs/4.10/4.10.0-release-notes.md) and the [4.10.0 User Guide](docs/4.10/4.10.0-user-guide.md).

An earlier stable release is **4.9.1** (released 2026-12-27; a documentation-consistency patch: it fixes the 4.9.0 Wiki snapshot and makes the current snapshot part of release-status checking; no runtime change). See [4.9.1 Release Notes](docs/4.9/4.9.1-release-notes.md), [4.9.1 User Guide](docs/4.9/4.9.1-user-guide.md) and the fixed [release workflow](docs/publishing.md).

The prior stable release is **4.9.0** (released 2026-12-27; J knowledge, on-demand verification and self-directed learning, phase 1; partially implemented). J has an independent local knowledge store, controlled import, explicit search/get/verify, scoped authorization, learning directions and sourced notes. V09, V11 and V12 remain partial; a complete knowledge ecosystem and production models are not connected. See [4.9.0 Release Notes](docs/4.9/4.9.0-release-notes.md), [4.9.0 User Guide](docs/4.9/4.9.0-user-guide.md) and the fixed [release workflow](docs/publishing.md).

An earlier stable release is **4.8.0** (released 2026-12-27; H memory management and long-term understanding, phase 1). H adds a native local SQLite memory store, manual management and explicit queries, separate authorization, controlled reinforcement, guarded deletion/recovery and a user-selected `dsh-memory-engine` JSON copy import with batch undo. H is partially implemented; automatic injection, model calls, proactive delivery, live sync and a complete knowledge base are not connected. See [4.8.0 Release Notes](docs/4.8/4.8.0-release-notes.md), [4.8.0 User Guide](docs/4.8/4.8.0-user-guide.md) and the fixed [release workflow](docs/publishing.md).

An earlier stable release is **4.7.2** (released 2026-12-27; dual-mode definition correction and Document Mode task-ownership/undo-protection rules). See [4.7.2 Release Notes](docs/4.7/4.7.2-release-notes.md) and [4.7.2 User Guide](docs/4.7/4.7.2-user-guide.md).

Earlier stable releases include **4.7.1** (release-process/documentation-status revision), **4.7.0** (G proactive communication phase 1), **4.6.0** (autonomous decisions, F diary and audience privacy), **4.5.0** (dynamic A internal heartbeat) and **4.4.1** (documentation governance and package slimming). Their scopes and user steps remain in their own [Release Notes and User Guides](docs/README.md) and the [CHANGELOG](CHANGELOG.md). Earlier history remains in the [History archive](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/docs/history/README.md).

## What we are working toward

- Keep routine, mood and persona tools close to the user's daily life, with local-first data and explicit confirmation before writes.
- Keep optional modules genuinely optional: saving a setting is not authorization; an unavailable or unreadable state is shown as unknown, not as disabled.
- Preserve the history of what was built and why, while keeping the published documentation short enough for a new user to navigate.

## Current scope limits

- A, C, F and I are implemented; B, D, E, G, H and J are partially implemented. H phase 1 is local and manual/explicit only; a complete knowledge base, reference retrieval and model-driven long-term memory are not shipped. J phase 1 is local and controlled; V09/V11/V12 remain partial and a complete knowledge ecosystem/production model is not shipped. Implementation stage is not enablement, authorization or runtime status.
- H does not automatically inject prompts, call a model, deliver externally or send proactive messages. Its legacy copy import reads only a user-selected JSON file; old plugin state is untouched.
- V09 organize/compaction is not implemented; V11 remains minimal-interface scope. External ARCH-01–10 decision text was not available and is not used to expand this release.
- The 4.11.1 release addresses the separately approved DSH 0.4.0-rc.1 adaptation scope. It preserves 0.3.0-rc.4 / rc.5 support and claims only the verified 0.4.0-rc.1; other 0.4 versions remain outside the declaration. Real Host evidence is Windows-only in this release; rc.4 was not re-run, and other platforms are untested. It adds no business feature and does not change the module stages. Real context compaction and real cross-model effects remain unverified.
- The 4.11.0 release implements individual continuity for Q331–Q334 as one local Host service and one optional console entry; the 4.11.1 release inherits it unchanged. Real cross-model effects, production providers, cloud sync, remote erasure and long-term branches are not verified or implemented. The 4.12.0 single-PA integration is the local unpublished candidate described above; Q424 remains P00 research direction with engineering unscheduled, and 4.13/5.0 are not started early.
- Research prototypes (including H-0/H-1) stay outside the package and are not shipped promises. Q271–Q300 remain design-reviewed topics, not commitments for this release.

## How to read progress

Released details are recorded by version in [CHANGELOG.md](CHANGELOG.md) and Release Notes. This file states direction and current limits, not a delivery pledge or internal schedule. For capability stages by module, use [A–J module status](docs/a-h-module-status.md).
