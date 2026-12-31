# Soulheart 4.18.0 — Scope and Status (Wiki snapshot)

**Version 4.18.0 is released (2026-12-31); the previous official release is 4.17.0. The remote Wiki has not been synced under the current authorization.**

<!-- soulheart:module-status:v1
A=implemented
B=partial
C=implemented
D=partial
E=partial
F=implemented
G=partial
H=partial
I=implemented
J=partial
-->

## What this release adds

- Individual management: previewed creation, duplicate names, avatars (preset, Emoji, local image), archive/restore, and empty-record permanent deletion with explicit blockers and isolation proof.
- Long-term authorization centre: per-individual and per-channel rules with forbid / ask / session / timed / long-term modes, pending Agent proposals, itemised presets, fixed-phrase wishes, pause/resume, high-autonomy preference, history and failure explanations.
- Unified session naming: saved user custom name > Host title > short id, verified workspace/online state, search and dedupe by stable id.
- Update version state (installed vs actually loaded) and entry health (install, background load, frontend registration, sidebar visibility, main panel) with read-only guidance.
- F diary count visibility and audience text tighten hidden-record protection; Desktop/host version detection prefers the running launcher version.
- Base persona belongs to a stable individual: legacy sources and preferences stay unassigned until an explicit previewed confirmation, unbound/conflicting/archived contexts receive none, and multiple bound conversations of the same fish share the base persona while channel expression overrides stay limited to their conversation.

## Targeted corrections

- R1: high-autonomy preferences stay separate from actual rules; layered pause and retry re-check the live target and authorization; archive commit and task-stop results are reported separately.
- R2: old resumes cannot bypass newer pauses; old pause retries cannot reach a rebound individual; legacy persona is not silently shared; ownership, history, export and rollback follow the stable individual id.
- R3: historical rollback repairs ownership inside legacy snapshots and keeps the exact original backup; switching fish clears drafts and guards stale responses; the panel states the shared conversation range and invalidates an old preview when that range changes.

## What this release does not claim

- DSH approval still asks every time; a plugin cannot reduce Host approvals. Central grants never replace module grants/audience/purpose or Host conditions.
- H/J per-individual sharing stays closed; Q628/Q629/Q632/Q633 remain deferred; Q636 is read-only; Q637 stays closed. Q424/Q600 decisions are unchanged.
- Real models, real QQ, real approval dialogs, real update networking and post-restart readback, real Desktop, non-Windows platforms and long-running behaviour remain unverified. Q618 human review stays before 5.0.
- P2 items (Q661 update restart prompt, Q662 entry health) are reported separately and do not by themselves block release delivery.

## Evidence

See the package `docs/4.18/4.18.0-verification.md` and the out-of-package release receipt. The remote Wiki page has not been changed under the current authorization.
