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

### 4.2.0 — A1–A2 routines (in progress, unreleased)

On the separate `feature/4.2.0-a-routines` branch, A1 provides the pure routine-window calculation and read-only preview; **A2 adds the independent `a-routine.json` config, shared preview/cancel/confirm/save/restart-read/undo loop (natural-language Agent tools and Dashboard tab), and read-only legacy rhythm migration preview.** Both entry points use the same service and validation. Saving a routine does not grant continuous scheduling authority; the heartbeat is off and no DSH task is created. `npm run a2:demo` shows the isolated round trip; see docs/4.2/4.2.0-a2-routine-config.md. **A3 real scheduling/activation/anchor/revocation remains unimplemented.** Package version remains 4.1.1 while 4.1.1's release decision is pending.

Earlier Multi-Provider Memory Compatibility material is retained in the repository for historical traceability only. It is not a current plan or commitment.
