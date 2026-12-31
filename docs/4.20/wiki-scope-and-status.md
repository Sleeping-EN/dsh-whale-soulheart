# Soulheart 4.20.0 — Scope and Status (Wiki snapshot)

**Version 4.20.0 is released (2026-12-31). The previous official release is 4.19.0 (2026-12-31). The remote Wiki is synced from this snapshot; the release receipt has details.**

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

- **W1 pending legacy data**: an owner-only “pending legacy data” section in the control centre lists unowned legacy records from the old C Agent ledger, H memories, F diary, B sleep/dream and growth/continuity data, with available / nothing-pending / inaccessible / load-failed / unsupported states. Single and same-target batch preview, confirm, defer, undo, batches, retry and interruption readback are supported. Claims write ownership only: no authorization, audience change, automatic injection or scheduled task; body, original time, old ids, source and history are preserved; already-owned, deleted, revoked, mixed or unconfirmed items are skipped or read-only with reasons. Old-plugin import stays separate.
- **W2 H offline resolution and isolated restore**: portable-archive ownership without a confirmed target environment and owner map goes only to `h419_ownership_preserved` (`preserved-unverified`) and is invisible to fish; no schema/version bump. `h-memory-portable.mjs preflight` is read-only and reproducible; `rebuild --target --map` accepts only explicit stable-id one-to-one mappings (active target fish, matching workspace, owner confirmation); conflicts, unknowns and archived targets stay preserved. `soulheart-restore-snapshot.mjs` restores a pre-upgrade snapshot only into a new/empty isolated directory with digest checks and a receipt. After R1, recording an external provider state (unknown/unavailable/active/restored) only stores the owner declaration and **never selects or changes the primary provider**; explicit selection is `primarySelectPreview → confirm → primarySelectApply` (native H needs a usable copy; external only when declared active/restored; no authorization grant, no capability change, no data migration), with post-write readback and preview cancellation. `providerStatus` exposes `primarySelection` (`undecided/explicit/legacy-auto/unknown`, `needsConfirmation`, `primaryUnavailable`), `possibleDuplicateInjection`, and separate declaration / actual capability (unknown for external) / authorization; legacy-auto or unknown-source primaries show the current state and a confirmation entry without automatic change; failure takeover runs only for an explicitly selected external primary with valid preauthorization and a usable copy, restoration never switches back automatically, and no-primary or unrelated-provider status changes never trigger takeover; fresh-install native-H recommendation is advice only.
- **W3 memory perspective and habit exceptions**: H 4.16 automatic context renders from perspective (fish “you praised me”, owner “I praised Xiaoxiaoxi”), unknown/ambiguous/legacy subjects keep the original words and are marked subject-to-be-confirmed. Structured claims can be proposed; body-only correction clears old claims after confirmation; history reads require both current memory and snapshot visibility (fixes an audience-narrowing leak). A separate `day-habit-state.json` stores long-term habits and single-day exceptions with explicit dates, user time zone, midnight crossing, dedupe, restart, time-zone re-confirmation and clarification for hypothetical/phrasing; habits never touch the A routine or authorization. Core-memory and “37.9℃ rice” regression layers are added.
- **W4 per-conversation mood exception and single-slot conflicts**: the same fish's conversations keep sharing the Agent mood ledger by default; one fish in one conversation can disable shared read/write (fails closed for reads, writes, previews, restores, backups and background C reads; no separate ledger, no copy/delete; owner management and user ledger unaffected). A heartbeat no longer lets another fish revoke/overwrite the live activation; conflicts return `occupiedBy`; fish-side heartbeat tools validate the current fish and binding; F/G/G-contact/life hide the occupant's policy/budget/usage on mismatch; user-level limits stay shared. Document Mode C service runs in owner mode, returns `owner-required` for Agent paths and no longer reads/writes the legacy workspace-level Agent ledger.
- **W5 five-question wizard and ordinary mode**: start/guide-page wizard with skip/add-later, custom names, one-fish-many-conversations and at-most-one-fish-per-conversation with explicit confirmation, existing persona/memory plugin retention, and itemized permissions/budget/quiet/off entries without expanding permissions. Writes call only verified preview/confirm services; skip/reject/cancel/expiry/target change write nothing; batch undo archives created individuals instead of deleting; fish proposals can be modified/re-previewed/rejected/deferred/confirmed, never confirmed or applied by fish. The UI explains profile installation scope versus individual binding, shows names/workspaces/short ids, and separates authorization/pause/off/hide. Ordinary mode uses natural names; technical codes stay in professional mode; bilingual copy and 390px wrapping are added.
- **W6 evidence** (pre-release isolated): 4.20 nine-group performance, isolated save-failure recovery and web-sandbox scripts are added and run on the candidate package; results are recorded in the 4.20.0 verification record and the out-of-package R420 receipts. Real models, real QQ, real approval dialogs, real update networking, a real Desktop profile, non-Windows platforms and long-running use remain unverified.

## What remains open

- After R1, habits/exceptions and the per-conversation mood-sharing exception have operation UIs: habits on the “small days” page (view, add habit/single-day exception, cancel, today/next-day windows, subject/time zone/date/scope, preview-confirm, expiry recovery) and the C mood “conversation sharing” panel (current fish/conversation name, state, disable/restore, switch fish/conversation readback; no copying/deleting and never called a separate ledger).
- Full multi-plan parallel scheduling, cross-fish sharing, three-state memory, semantic vector retrieval, memory-partition refactoring, H/J per-individual sharing and the complete knowledge base are not delivered; D day plans remain user-shared.
- Q618 author manual walkthrough and independent ordinary-user trial are not replaced by automation; trial package and steps are prepared for before 5.0. Q661's Milo case remains `pending-revisit`.
- The recall semantics of confirmed memory bodies after source revocation stay as in 4.19.
- Direct 4.18 rollback of owner-tagged data remains hard-blocked but is not a safe recovery path; use the pre-upgrade snapshot and isolated restore.

## Verification summary

- Full check after R1 targeted fixes: **1315/1315** (0 failed/skipped/cancelled); R1-01 provider-selection tests and R1-02 UI tests are included. R1 rerun evidence on the same final package (new-feature Host, upgrade/restore, Web UI and nine-group performance) is recorded in the final release receipt and the R1 receipt. See [4.20.0 verification record](4.20.0-verification.md).
- Isolated real Host QA on Windows x64 DSH 0.4.0-rc.1/rc.2, performance nine-group run, save-failure recovery, web-sandbox readback and snapshot restore drill: recorded in the verification record, the R1 receipt and the final release receipt; final package SHA-256 is recorded there, not in this snapshot.
- The 4.20.0 compatibility-matrix entry is pre-release isolated evidence (Windows x64 isolated Web/CLI subset), not per-version verification of all platforms.

## What this release does not claim

- DSH approval still asks every time; central rules never replace module grants, audience, purpose or Host conditions. H/J per-individual sharing stays closed; Q628/Q629/Q632/Q633 remain deferred, Q636 read-only and Q637 closed.
- Real models, real QQ, the real approval dialog, real update networking with post-restart readback, a real Desktop profile, non-Windows platforms and long-running behaviour remain unverified.
- Performance is measured with the QA deterministic adapter in an isolated environment, not real-model end-to-end or real TTFT.
- A/C/F/I are implemented; B/D/E/G/H/J are partial. Implementation stage is not enablement, authorization or runtime state.
- No new Q ids are added; PA419-01 through PA419-21 keep their original ids.
