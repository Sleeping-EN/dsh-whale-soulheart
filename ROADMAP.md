# Soulheart Roadmap

## Current status

The current stable release is **4.4.0** (released 2026-12-25; Console card phase 1, per-card fault isolation, I persona management and P2 status-priority fix). The previous stable release is **4.3.1** (released 2026-12-24; documentation and version-consistency patch, functionality inherited from 4.3.0, no new business functionality). Earlier releases are **4.3.0** (released 2026-12-24; dual-subject basic mood in C, A–H module status and metadata/visual fixes), **4.2.3** (released 2026-12-24; documentation, visual, and maintenance-process update, functionality inherited from 4.2.2), **4.2.2** (released 2026-12-24; acknowledgements update), **4.2.1** (released 2026-12-24) and **4.2.0** (released 2026-12-24), followed by **4.1.0** (released 2026-12-21). 4.0.5 was the previous documentation-sync release.

**4.4.0 — released 2026-12-25 (Console card phase 1 + I persona).** It adds an opt-in card overview (selected cards only; no implicit reads or permissions), I persona sources/preferences/locks/versions with preview-confirm, rollback and verified Host prompt attachment, and the A–I manifest. It keeps A's heartbeat authorization intact and does not connect F/G/H. See [4.4.0 Release Notes](docs/4.4/4.4.0-release-notes.en.md) and [User Guide](docs/4.4/4.4.0-user-guide.en.md).

**4.3.1** is a documentation and version-consistency patch. It adds current bilingual installation/use guides, refreshes the README/Wiki/UI entry points, and makes version entry checks derive from the current release instead of the historical 4.2.0 guide. See the [4.3.1 Release Notes](docs/4.3/4.3.1-release-notes.en.md) and [4.3.1 User Guide](docs/4.3/4.3.1-user-guide.en.md).

**4.3.0** keeps A's existing routine and optional internal-heartbeat behavior and adds C's dual-subject basic mood system: user self-reports and the Agent's own simulated state use separate workspace-bound ledgers, with preview/confirmation, correction/undo, reversible deletion and separately confirmed permanent deletion. It does not connect real H memory, F diary text, G proactive messages or deep mood linkage. See the [4.3.0 Release Notes](docs/4.3/4.3.0-release-notes.en.md) and the [core release acceptance](docs/4.3/4.3.0-release-core-acceptance.md).

## 4.1 — Productization (released)

4.1 is about making Soulheart genuinely usable by ordinary people — installation, initialization, customization, and continued use:

- Document Mode and Plugin Mode work in parallel;
- operations follow preview, user authorization, then apply, with undo;
- data stays local and can be backed up and restored;
- only verified scope is claimed; unverified capabilities are not stated as implemented.

The former 4.2 plan for a broader Memory Core, Memory Bridge and memory-ecosystem expansion was canceled (Sheng En, 2026-12-23). 4.2.0 is the first A-module L2 batch (routines and optional basic heartbeat); H is early research only in this cycle and is not a feature-delivery commitment. 4.1.1 was not separately released; its history-consistency fixes are included in 4.2.0.

### 4.2.0 — A routines and optional internal heartbeat (released)

A1 provides pure routine-window calculations and read-only previews. A2 adds the independent `a-routine.json` config, the shared preview/confirm-save/readback/undo loop for natural-language Agent tools and the Dashboard tab, and a read-only legacy `rhythm.json` migration preview. The formal **A internal heartbeat is off by default**: a separate user confirmation binds a Host session and interval, and it supports visible next-plan/latest-result, pause, resume and cancel. It uses the Host plugin's real timer, reuses the accepted A3 authorization/gate/identity/version model, keeps the approved 0–5000ms ordinary-callback grace and no-backfill restart reconciliation, and validates the bound session immediately before delivery. It produces internal rhythm records only; it does not send messages, wake an Agent, call models or create native DSH schedule tasks. The native `dsh-schedule` route stays closed. Lumen closed the A-PROD-01/02 and A-EVID-03 findings; full productization and release evidence is in `docs/4.2/` and `docs/evidence/`. See the 4.2.0 Release Notes and user guide; the released package version is 4.2.0.

Earlier Multi-Provider Memory Compatibility material is retained in the repository for historical traceability only. It is not a current plan or commitment.
