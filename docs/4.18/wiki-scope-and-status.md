# Soulheart 4.18.0 — Scope and Status (Wiki snapshot, local candidate)

**Version 4.18.0 is a local candidate and has not been published; the remote Wiki has not been synced. The public stable release remains 4.17.0.**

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

## What this candidate adds

- Individual management: previewed creation, duplicate names, avatars (preset, Emoji, local image), archive/restore, and empty-record permanent deletion with explicit blockers and isolation proof.
- Long-term authorization centre: per-individual and per-channel rules with forbid / ask / session / timed / long-term modes, pending Agent proposals, itemised presets, fixed-phrase wishes, pause/resume, high-autonomy preference, history and failure explanations.
- Unified session naming: saved user custom name > Host title > short id, verified workspace/online state, search and dedupe by stable id.
- Update version state (installed vs actually loaded) and entry health (install, background load, frontend registration, sidebar visibility, main panel) with read-only guidance.
- F diary count visibility and audience text tighten hidden-record protection; Desktop/host version detection prefers the running launcher version.

## What this candidate does not claim

- DSH approval still asks every time; a plugin cannot reduce Host approvals. Central grants never replace module grants/audience/purpose or Host conditions.
- H/J per-individual sharing stays closed; Q628/Q629/Q632/Q633 remain deferred; Q636 is read-only; Q637 stays closed. Q424/Q600 decisions are unchanged.
- Real models, real QQ, real approval dialogs, real update networking and post-restart readback, real Desktop, non-Windows platforms and long-running behaviour remain unverified. Q618 human review stays before 5.0.
- P2 items (Q661 update restart prompt, Q662 entry health) are reported separately and do not by themselves block candidate delivery.

## Evidence

See the package `docs/4.18/4.18.0-verification.md` and the out-of-package candidate receipt. The remote Wiki page was not changed by this candidate.
