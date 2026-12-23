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

### 4.2.0 — A1 routines (in progress, unreleased)

On the separate `feature/4.2.0-a-routines` branch, the first A1 slice provides a pure routine-window calculation (`src/core/rhythm-window.js`) and a read-only user preview (`npm run a1:preview`, docs/4.2/4.2.0-a1-rhythm-window.md). It computes cross-day windows, timezone/DST boundaries, temporary overrides and `nextHeartbeatAfter` (strictly future, original UTC anchor, skip sleep windows without catch-up, 32-local-day search limit). **The real heartbeat is off:** this slice saves no A configuration, creates/modifies no DSH task, sends no message, and implements no A2 close-loop or A3 scheduling. Package version remains 4.1.1 while 4.1.1's release decision is pending.

Earlier Multi-Provider Memory Compatibility material is retained in the repository for historical traceability only. It is not a current plan or commitment.
