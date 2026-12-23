# Soulheart Roadmap

## Current status

The current stable release is **4.1.0** (released 2026-12-21). The previous release is **4.0.5** (documentation sync).

## 4.1 — Productization (released)

4.1 is about making Soulheart genuinely usable by ordinary people — installation, initialization, customization, and continued use:

- Document Mode and Plugin Mode work in parallel;
- operations follow preview, user authorization, then apply, with undo;
- data stays local and can be backed up and restored;
- only verified scope is claimed; unverified capabilities are not stated as implemented.

The former 4.2 plan for a broader Memory Core, Memory Bridge and memory-ecosystem expansion was canceled (Sheng En, 2026-12-23). 4.2.0 is the working version for the first A-module L2 batch (routines and basic heartbeat); H is early research only in this cycle and is not a feature-delivery commitment. 4.1.1 is an unreleased history-consistency fix candidate; the current release remains 4.1.0.

### 4.2.0 — A1–A2 routines + A3 isolation (in progress, unreleased)

On the separate `feature/4.2.0-a-routines` branch, A1 provides the pure routine-window calculation and read-only preview; **A2 adds the independent `a-routine.json` config, shared preview/cancel/confirm/save/restart-read/undo loop (natural-language Agent tools and Dashboard tab), and read-only legacy rhythm migration preview.** A2 review P2 fixes cover stale preview invalidation, “点半”, fixed preview reference across midnight, and undo availability under invalid history epochs. **A3 is isolation-only verification**: a delivery gate and synthetic authorization/task/queue ledger prove pre-sink checks (host-issued activation registration, host/config/ledger identity, config revision, task ownership/session, authorization version, quiet window, old callbacks, revocation tombstone) in a fresh temp directory; harness-issued activation anchor + interval compute the next period, stable period ids dedupe same-due retries, and revocation tombstones survive old-ledger restore. `npm run a3:isolated-demo` shows anchor-derived due, duplicate dedupe, revoke, copy rejection and restart overdue. **After auditing installed DSH 0.3.0-rc.4, no reliable pre-visible delivery hook exists: the real integration path is stopped.** No real DSH schedule is called, created or modified; real user scheduling needs Sheng En authorization. `npm run a2:demo` and `npm run a3:isolated-demo`; see docs/4.2/4.2.0-a2-routine-config.md and 4.2.0-a3-isolation.md. Package version remains 4.1.1 while 4.1.1's release decision is pending.

Earlier Multi-Provider Memory Compatibility material is retained in the repository for historical traceability only. It is not a current plan or commitment.
