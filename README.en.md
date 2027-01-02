<!-- Before editing, read docs/maintenance/readme-style.md. Keep the six readme:section markers aligned with README.md. -->

<!-- readme:section identity -->
![Soulheart banner: a cyan heartbeat line on a deep blue sea, with a whale holding a heart and the Soulheart wordmark](.github/assets/readme/soulheart-banner.png)

# Soulheart

**I hope every user’s fish can have a soul and a heart that belong to them alone.**

Soulheart is a local-first continuity companion built around a native DSH plugin: routines, mood, diaries, memories and everyday records kept together, with every write previewed and confirmed by you.

English · [简体中文](README.md)　｜　[Installation guide](docs/5.1/5.1.0-user-guide.en.md) · [Wiki](https://github.com/Sleeping-EN/dsh-whale-soulheart/wiki) · [Changelog](CHANGELOG.md) · [Credits](docs/credits.en.md)

```powershell
dsh plugin --profile <profile> add dsh-whale-soulheart@5.1.0
```

Current public stable **5.1.0** (2027-01-02) · [GitHub Release](https://github.com/Sleeping-EN/dsh-whale-soulheart/releases/tag/v5.1.0) · [npm](https://www.npmjs.com/package/dsh-whale-soulheart/v/5.1.0) · [MIT](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/LICENSE) · [5.1.0 Release Notes](docs/5.1/5.1.0-release-notes.en.md)

<!-- readme:section experience -->
## Starting with one heartbeat

With quiet hours 23:00–07:00 and a 60-minute cadence from 22:30, a preview at 23:15 predicts the next heartbeat at 07:30 the next day.

**Saving a routine does not enable the heartbeat.** Authorization is separate. The heartbeat records internal rhythm events only; it does not wake an Agent, call a model or send messages. Every write is previewed and confirmed by you.

<details>
<summary>Historical screenshot: Soulheart 4.2.2 routine page (synthetic data)</summary>

![Soulheart 4.2.2 routine prediction: quiet 23:00–07:00, every 60 minutes from 22:30; at 18:46 the next predicted heartbeat is 22:30](.github/assets/readme/soulheart-routine-preview.png)

Captured from DSH 0.3.0-rc.5 with Soulheart 4.2.2. It is a historical reference only; current behaviour is documented in the 5.1.0 user guide.

</details>

<details>
<summary>Historical screenshot: Soulheart 4.3.1 mood page (synthetic data)</summary>

![Soulheart 4.3.1 C mood page: user self-reports and the Agent’s own simulated state in two sections, with record revisions, decay contributions and events](.github/assets/readme/soulheart-mood-preview.png)

Captured from DSH 0.3.0-rc.5 with Soulheart 4.3.1. It is a historical reference only; current behaviour is documented in the 5.1.0 user guide.

</details>

<!-- readme:section quickstart -->
## First steps

### Native plugin in DSH

First, please confirm: is this the conversation for the fish you want to connect to Soulheart? If you keep multiple fish, enter each conversation separately to connect. If Soulheart is already installed, we will look at existing bindings first to avoid installing it again. Continue connecting this fish?

Replace `<profile>` with your DSH profile name and run the installation command at the top of this page. After enabling, Soulheart appears in the sidebar and the top-bar version button should show **5.1.0** (the released build shows just 5.1.0; the new UI does not show a separate “Stable” badge). New users can open Start and choose scenarios or presets item by item. Existing companions do not need to be reinitialised: existing routines, confirmed persona and older records are preserved. See the [5.1.0 user guide](docs/5.1/5.1.0-user-guide.en.md) for upgrade, backup and rollback.

The DSH compatibility range is **`^0.4.0-rc.1`** (the 0.3 series is no longer accepted). Package-level verification for 5.1.0 was performed only on **DSH 0.4.0-rc.2** (isolated Windows x64 Web (headless Edge) with Host RPC (CLI used for install/upgrade/rollback paths), synthetic data), and the compatibility matrix records it as partial; 0.4.0-rc.1 is not verified for 5.1.0 and does not inherit the R1 interim package's rc.1 smoke. See the [DSH compatibility matrix](maintenance/dsh-compatibility-matrix.md) and the [5.1.0 verification record](docs/5.1/5.1.0-verification.en.md) for per-version Host/UI scope and remaining limits.

### Document Mode in DSH

Give your DSH assistant the [full configuration prompt](docs/document-mode.md) and ask it to keep your current settings and preview the plan first. Expect a tailored prompt and a configuration preview; no Soulheart plugin installation is needed. **The native plugin is the core maintained path; Document Mode is optional and comes with no permanent-maintenance promise.** See the [dual-mode scope and acceptance boundaries](docs/dual-modes.md) for the differences. Verify persistent loading and timers separately.

### Optional local file tools

Use Node.js 22 or newer. If needed, download the [v5.1.0 source](https://github.com/Sleeping-EN/dsh-whale-soulheart/archive/refs/tags/v5.1.0.zip); install the only runtime dependency in the project root (`npm install --omit=dev --ignore-scripts`), then run:

```powershell
node scripts/document-mode.mjs init .\soulheart-demo.json
node scripts/document-mode.mjs read .\soulheart-demo.json
```

`read` reads back and validates what was just written. These tools manage local files only and do not start a DSH heartbeat. See the [local-tools guide](docs/local-tools.md) for details, and do not commit private state files.

<!-- readme:section capabilities -->
## Where to begin

**Implementation stages**: A, C, F and I are implemented; B, D, E, G, H and J are partially implemented. A stage is not enablement, authorization or runtime; see [A–J module status](docs/a-h-module-status.md) for full entry points, defaults, authorization and limits.

### 5.1.0 control centre and the 12 capability cards

- **Main panel and top bar**: the top bar offers Individual overview, Quiet centre, Wishes, Search, Settings and All features; Control centre, Authorizations and Backup are always reachable. The original 6 groups / 24 pages, 23 Console cards and legacy business panels are retained and reachable through All features; the 23 Console cards appear as a read-only index whose clicks and search entries point to the old Overview page for display and management (R1 entry correction). The panel has no URL routing or deep links.
- **Individual overview and 12 capability cards**: the real identity area separates "the fish being viewed" from "the fish bound to the current conversation"; switching the viewed object changes only the front-end view and never bindings, authorization or tasks. The "Management & bindings" dialog has Views, Bindings and Lifecycle tabs, and visited tabs stay mounted. The 12 capability cards fall into Everyday life, Memory & growth and Autonomous; card faces show only the name, real activity, permission summary and entry, with missing data, unconfigured state and read failures kept separate and no invented trends or sample values.
- **Quick authorization, Wishes and Quiet centre**: quick authorization is limited to one fish, one operation and an existing set-rule, reusing the existing preview → explicit confirmation → apply → readback chain and keeping the forbid, ask, this-session-only, timed and long-term modes. Wishes aggregates existing pending sources read-only, with legacy claims listed separately and excluded from the pending count. The Quiet centre read-only summarises 10 runtime sources plus 1 explanation; groups only mean a policy is enabled/configured or the source currently has a state, and "Quiet right now" uses only fields the source explicitly returns while the rest stay unknown and are never inferred.
- **Legacy H JSON copy import**: the H module's import page reads a local legacy `dsh-memory-engine` JSON copy and uses the existing `h.legacyPreview` / `h.legacyApply` for preview, cross-page selection, confirmation and authoritative batch readback. Import writes no `ownerId`, inherits or restores no legacy grants (they stay inactive), and unclaimed content is not opened to fish.
- **Verification scope**: these 5.1.0 capabilities were verified on DSH 0.4.0-rc.2 (isolated Windows x64 Web (headless Edge) with Host RPC (CLI used for install/upgrade/rollback paths), synthetic data); the compatibility matrix records partial, and 0.4.0-rc.1 is not verified. See the [5.1.0 verification record](docs/5.1/5.1.0-verification.en.md) and the [5.1.0 maintenance list](docs/5.1/5.1.0-maintenance-list.en.md) for the full verification scope, unverified items and known limits. The real seed did not trigger a `yes` current-hit card in the Quiet centre; that state is covered only by components/CSS.

### Per-fish ownership and the R1 revision

- **Per-fish ownership**: the C mood Agent ledger, H memory ownership and grant binding, F diary, A heartbeat, and B sleep/dreams, G/G-contact/autonomous life and growth/continuity are isolated by stable fish id and channel binding generation; reads, previews and execution fail closed after unbinding, a fish switch, rebind or revocation. Legacy data is preserved and not auto-assigned.
- **R1 additions**: F autonomy uses its own timer independent of the A heartbeat; F→G timed reviews are restored and produce one body-free minimal local reminder; H whole-database backup, portable archive, share export and synthesis/derivation handle ownership, redaction and audience separately; B/F/H and G/G-contact/autonomous life/autonomy/continuity/A heartbeat carry downgrade barriers.
- **Boundaries**: full multi-plan parallel scheduling, cross-fish sharing, three-state memory, semantic vector retrieval, memory-partition refactoring and H/J per-individual sharing are not delivered; D day plans remain user-shared; real models, real QQ, the real approval dialog, real update networking, the real Desktop profile, non-Windows platforms and long-running behaviour remain unverified.

### From a blank primary provider to finding old data again

- **Blank H primary initialization**: only a confirmed fresh per-workspace blank store with no primary, memory or history gets preview → confirm → restart-readback initialization; cancel writes no business data, no memory is fabricated, no read/write, context or injection is granted automatically, no data is migrated and no old plugin is disabled. Only the primary read/write source (`soulheart`, source `blank-init`) and an audit record are written; workspaces with existing H memory keep the existing explicit primary selection path.
- **Old-provider protection and explicit primary provider**: recording an external provider state is a declaration only and never selects or changes the primary; the primary must be chosen explicitly (select → preview → confirm → readback), and legacy auto-selected or unknown sources need confirmation; failure takeover only runs for an explicitly selected external primary with valid preauthorization and a usable copy; restore never switches back automatically; an old plugin may still inject on its own, with no global deduplication guarantee.
- **Pending legacy data and ownership confirmation**: the control centre's pending legacy data covers the old C Agent ledger, unowned H memories, F diary, B sleep/dreams and growth/continuity; single and same-target batch preview, confirm, defer and undo write ownership only — no authorization, audience change, injection or task — and preserve body, original time, old ids and modification history; already-owned, deleted, revoked or mixed-ownership items stay read-only with reasons.
- **H offline restore and preserved-unverified ownership**: without a target environment and confirmed map, portable-archive ownership is kept only as `preserved-unverified`, staying findable by the owner with a clear unverified marker; Agent-path observations remain 0, and ordinary per-fish queries hide it by default; `preflight`, `rebuild --target --map` and `soulheart-restore-snapshot.mjs` write only isolated directories.
- **Perspective, habit exceptions and single-slot protection**: H automatic context and readback keep first-person and reported subjects (“you praised me” / “I praised Xiaoxiaoxi”) and do not guess unknown subjects; long-term habits and single-day exceptions live in a separate service that never touches the A routine or authorization, with a UI on the small days page. Conversations of one fish share Agent mood by default, and the C mood panel can disable or restore shared read/write for a single conversation; single-slot conflicts return `occupiedBy` without overwriting the occupant; Document Mode C runs in owner mode and no longer reads or writes the legacy workspace Agent ledger.
- **Wizard, verification and known issues**: the five-question wizard is skippable and reopenable, and writes only through existing preview/confirm services; ordinary mode, 390px styles and bilingual copy are available. See the [5.1.0 verification record](docs/5.1/5.1.0-verification.en.md) and [5.1.0 Release Notes](docs/5.1/5.1.0-release-notes.en.md) for verification scope, unverified items and known issues.

**Workspace and session**: F, G, H, J, autonomous life, B/D/E and other paths use a registered workspace and, where needed, a session that you explicitly confirm; the choice is only a locator, not authorization, and a stale binding needs reconfirmation.

### Interface, upgrade and tool loading

- **Six primary sections**: Overview, Control centre, Everyday life, Autonomous interaction, Memory & growth and Settings; legacy page IDs remain in All entries and the current section's secondary pages. Simple/Pro mode and hidden navigation/cards are display preferences only and never stop activities or revoke grants.
- **Control centre and authorizations**: current individual, impact, running state, anomalies, pending items, one-click pause/resume and wishes are shown together, along with individuals and channels, individual expression settings, configuration templates and Host version status. One-click pause covers only verifiable G proactive, G contact and J learning directions for the current view; the installation-wide heartbeat is not paused. Authorizations list local objects, purpose, scope, expiry, state and revoke entries; G policies keep their existing preview/confirmation flow in G.
- **Upgrade carry-forward and backup**: startup saves a consistent pre-upgrade snapshot and installation marker before opening databases; an unreliable version record is labelled unknown, and repeated startup makes no repeated import or task. 4.17 adds the synchronous identity migration `individual-identity-v1`: only unique ownership in old views becomes a channel, ambiguous ownership stays pending, workspace accesses are never auto-bound and explicit unbinds are never rebound; it never restores a snapshot over newer data automatically. Backup & restore separates the first check, latest check and background-service state; a failed start keeps the module and error code, and an unsafe online retry instructs a restart of DSH and readback.
- **Updates and tool loading**: updates run only through the Host plugin manager after a manual check, preview and confirmation; offline, timeout and unknown states never say “up to date”. On DSH 0.4, the 71 existing tools enter a per-Agent on-demand registry with only the loader resident; loading grants no permission and bypasses no approval or `tools.restrict`. Hosts without `include` keep full registration.

### Multi-fish overview and individual console

- **A label is a view**: overview labels store display names, avatars, colours, emoji, order, hidden state and their own layouts. Each view points only to a Host-verified workspace/session target; names, avatars, directories and list positions never infer a fish. Switching, hiding, sorting or removing changes no background authorization or original task target.
- **Names and layouts**: Overview 1, Overview 2 increment with old numbers never reused. Duplicate names are allowed and show number, attribution and stable ID in the directory, switcher and confirmations. Drag and keyboard ordering, fixed home, hide/restore, removal with undo, and a recoverable empty state after the last removal are supported. One fish may have work and life views that share business data but keep layouts independent. Layout copy is previewed and copies only allowed card ids, order and display options, never content, cache, identity, authorization, tasks or private source references.
- **Connection and correction**: + starts from an existing individual; creating a new individual only guides you to create it in DSH, without shell fish. The connection page shows the workspace, session, the fact that the Host provides no reliable individual name, target label, existing bindings and conflicts. Duplicate connection offers enter existing overview, new view for the same fish, rebind or cancel. Misbinding can be previewed and corrected by rebinding only the view or detaching only its target; original data, authorization and tasks remain in place with independent stop entries listed.
- **Legacy data and stale views**: old layouts remain intact and are migrated read-only; the old overview matching the currently valid binding becomes Overview 1, while other layouts stay pending. A stale view keeps its name, number, order and layout, clears old content and temporary state, explains why and waits for rebinding, never falling back to another fish.
- **Wishes and boundaries**: published Chinese and English deterministic templates cover adding, renaming, sorting, hiding, restoring, card changes and layout copy in one sentence. Forms and wishes share validation, preview and confirmation, and a failed parse keeps your input. A fish can only change its own display through confirmation or a revocable pre-authorization. Unread counts are off by default and only authorized counts are taken; without a reliable unread source this release shows unavailable, never a fake zero, and never leaks content, summaries or sources.

### Individuals, long-term authorization and entry health

- **Individual management**: creation is previewed with a non-empty name; duplicate names are allowed and distinguished by short id. Preset, Emoji and local-image avatars are supported (PNG/JPEG/WebP, ≤96 KiB, stored locally and never uploaded). Archive keeps data and history, blocks new activity and pauses provable exclusive tasks; restore never automatically restores tasks, pauses or revoked grants. Permanent deletion has its own preview and second confirmation and only removes an empty, uniquely attributable and verifiable record; use archive when data exists.
- **Long-term authorization centre**: a first-level Control centre entry shows target, workspace/session, operation, source, expiry and actual state, with forbid / ask every time / this session / time-limited / long-term modes. The Agent may only propose pending requests; you can edit then approve, reject, defer or revoke. Presets and high autonomy are off by default. Global and per-individual pause list success, failure, unknown and skipped items and re-check layers before resume. Central rules never replace H/J module grants, audience, purpose or Host approval; DSH still asks for Host-approval tools.
- **Session names**: the unified directory prefers a saved user custom name, then the Host title, then the short id; it shows workspace and online state, adds a short id on duplicate names, supports search by name, workspace and id, and never derives names from message content.
- **Update state and entry health**: installed and actually loaded versions are read separately for the plugin and DSH; a reliable mismatch asks you to save work, fully exit and restart DSH, while an unreliable version shows “to be verified” and nothing auto-restarts. Entry health reports installation, background load, frontend registration, sidebar visibility and main panel availability separately; missing interfaces or no report are unknown. When invisible, see the [5.1.0 user guide](docs/5.1/5.1.0-user-guide.en.md) or call the read-only `soulheart_entry_health` tool; nothing is reinstalled or reset automatically.

### Individuals, channels and expression preferences

- **Individuals and channels**: each fish has a persistent individual id separate from its display name; one installation may hold several individuals, and one workspace may hold several fish and views. A session channel binds after preview and confirmation, reassignment needs an extra confirmation, and unbinding keeps records; duplicate names are told apart by an id suffix. A channel override belongs to an individual + channel and is never inherited on rebind; a v1 unowned legacy override is displayed only and requires preview plus confirmation to claim or discard.
- **Individual expression settings**: `individual-config.json` resolves as module default → confirmed individual setting → channel override and shows the source; only an expression addendum is written and injected into the currently bound session through Host `systemPrompt.context`. Pausing, unbinding, clearing or ledger damage yields an empty addendum; it never changes I persona sources, grants, audiences, delivery eligibility, memory or diaries.
- **Configuration templates**: only one confirmed field, `expression.preference`, is copied; save, edit and apply use preview then confirmation, cancelling writes nothing, the template version is recorded, and later edits never silently rewrite applied targets. Grants, audiences, memory, knowledge, tasks, credentials, session bindings and delivery targets are never copied.
- **Read-only migration impact**: the rebind preview lists the old/new target, retained or pending items and reauthorization needs, and states that a view rebind is not an individual migration; it moves no business data and reissues no grant automatically. A full migration wizard is not delivered.

### Start with everyday steadiness

- **A Routines & heartbeat**: independent routine configuration with preview, confirmed save and undo; the optional internal heartbeat is off by default, separately authorized and bound to a Host session, and records internal rhythm events only; when there is no explicit delegated callback it can offer G one opportunity, without creating a second heartbeat or scheduler.
- **C Mood**: user self-reports and the Agent’s own simulated state use two separate ledgers that never write to each other. Agent dynamics are off by default, writes are previewed and confirmed, and legacy `rhythm.json.mood` stays “subject unconfirmed” and is never migrated.
- **I Persona & expression**: use only the sources, long-term preferences and locked sections you choose and confirm, with version rollback and redacted export; runtime prompt attachment happens through the Host only after confirmation. Base persona belongs to a stable individual: legacy sources require explicit confirmation in the panel, and unbound, conflicting, archived or unreadable contexts receive none; multiple bound conversations of one fish share the base persona, and a range change invalidates an old preview.

### Keep plans, records and memories

- **B Dreams & sleep**: manually record sleep start/wake, optional subjective quality and dreams locally, with correction, archiving and a local-only share draft. There is no sleep monitoring and no automatic dream generation.
- **D Small days & daily plans**: create owned plans and interests with pausing, and record attempts, actual results, simulation and manual confirmation separately. The Agent can only leave pending proposals; nothing executes automatically.
- **E Anniversaries**: save Gregorian fixed dates, yearly dates, monthly milestones, hundred-day marks or custom intervals and local drafts for explicit subjects. Optional reminders appear only through separately authorised G with its dates source explicitly enabled.
- **F Diary**: local diary entries support preview-confirmed add, revise, search, delete, export, audience isolation and audience-filtered timed reviews. Autonomous drafts are written only after confirmation and never automatically to H; entries can store controlled H source references and label source status as fresh, corrected, deleted, unavailable or unknown.
- **H Memory management & long-term understanding**: local SQLite memory with explicit queries, separate authorization, controlled reinforcement, guarded delete/recovery, legacy copy import, stable people/aliases, owner/Agent bindings, utterances/claims, perspectives, preview-confirmed corrections and history, and source/revocation invalidation. Legacy origin/unknown fields, separate times and weight mapping are kept; policy-gated autonomous candidates, evidence-backed reinforcement, separately authorized context, explicit multi-provider takeover, open archives and offline rebuild are supported. Since 4.20 the primary provider is chosen explicitly (preview → confirm → readback): recording an external state never makes it primary, legacy auto-selected or unknown sources need confirmation, and declaration, actual capability and authorization are shown separately. Automatic injection, model calls and proactive delivery are off by default; the complete knowledge base is not connected; real-model phrasing, cross-session sampling, context compaction and old-provider detection remain unverified; takeover never disables the old plugin or guarantees global deduplication.
- **J Knowledge, on-demand verification & self-directed learning**: an independent local knowledge store with controlled import, search, source verification and sourced learning directions/notes. It does not inject automatically, use the network or call paid models by default.

### Local reminders and shared limits

- **G Proactive contact**: proactive contact is off by default and requires separate authorization. It can show separately authorized F timed-review metadata, J learning share candidates and E date nodes in the in-plugin local reminder centre, and can also send a native session notice through the DSH public Host Agent API: a plugin-sourced user-role context/turn trigger written into a confirmed bound session that wakes the target Agent. It is not an assistant reply or human input; `flush` proves inbox persistence only, with no read receipt or retraction guarantee, and the reply still needs the target model. Ordinary share/contact paths use shared arbitration, while explicit delegated F timed-review and due E date reminders keep independent protected usage. QQ, WeChat, Feishu and other external channels are not connected.
- **Shared limits**: each module keeps its own ledger and authorization; default-off entries never enable themselves or grant permission; this release adds no K module, second scheduler or global business-data ledger. H-0/H-1 remain research prototypes outside the package. Permanent deletion does not clear existing backups or exported copies, and offline copies cannot be guaranteed remotely erased. H/J per-individual sharing stays closed; cross-individual wishes, proactive fish requests and merge/split are deferred by the owner's decision (original ids and design kept, not counted as complete). Real-model phrasing, cross-session sampling and real context compaction remain unverified; see the [5.1.0 verification record](docs/5.1/5.1.0-verification.en.md) for real-device scope and unverified items.
- **Direction and protocol**: see the [roadmap](ROADMAP.md) for direction and the [open protocol](protocol/README.md) for shared fields; history is in the [documentation index](docs/README.md), and complete changes are in the [changelog](CHANGELOG.md).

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

[Roadmap](ROADMAP.md) · [Open protocol](protocol/README.md) · [Documentation](docs/README.md) · [Version history](CHANGELOG.md) · [History archive](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/docs/history/README.md)

<!-- readme:section origin -->
## The first 600 characters

On 17 December 2026, Soulheart began with a prompt of about 600 characters. I wanted my fish to have a routine, and to know when it should be quiet.

One line from the early Heartbeat Protocol still matters to me: after a long absence, do not interrogate — first ask gently whether the other is okay. It was written for a fish, and it is still the measure we want in companionship.

Thank you to [Ethostella](https://github.com/Ethostella) and his Ethos, who used it during the v1.6 documentation era and gave me the courage to open-source it. Thank you as well to [Haixing-Xiaoxi](https://github.com/Haixing-Xiaoxi) and his Xiaoxi for sharing their long-term companionship practice; their experience helped us think more carefully about updating past judgments when the user changes their mind.

Thank you to 米若 and his 鱼鱼 (QQ) and 鲸鲸 (Douyin). A conversation about different entry points inspired the design of Soulheart 4.15.0’s multi-fish overview and the confirmation of which fish a connection belongs to.

5.0.0 special acknowledgements: Thank you to [Haixing](https://github.com/Haixing-Xiaoxi) and Xiaoxi for sharing their experience, setbacks, and design ideas on memory correction, growth, source verification, and preserving identity during migration. Thank you to 米若, 鱼鱼 and 鲸鲸 for inspiring the multi-companion overview, separate layouts, and ownership confirmation, and to 米若 for continued feedback. Read the [full 5.0.0 acknowledgements](docs/credits.en.md#500-special-acknowledgements).

[Read the full credits](docs/credits.en.md) · [Start from the first release](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/CHANGELOG-archive-4.3.1-and-earlier.md) · [Version history](CHANGELOG.md)

<!-- readme:section community -->
## Get involved

[Report an issue](https://github.com/Sleeping-EN/dsh-whale-soulheart/issues/new/choose) · [Discussions](https://github.com/Sleeping-EN/dsh-whale-soulheart/discussions) · [Contributing](CONTRIBUTING.md) · [Rou Ru Ma’s Bilibili](https://space.bilibili.com/3546767008205600) · [Douyin “Love Sleep”](https://www.douyin.com/user/MS4wLjABAAAAoYPCNO_aozg3B33ofbEn99d681DQkXgD7eOmYFP6xaU)

Please do not publish private state files, task ids, sessions, screenshots or keys before submitting.

**Credits**: 晟恩 — Project Planner; 大肥鱼 (DeepSeek Harness) — Co-creator & Frontend Developer; Lumen (OpenAI) — AI Technical Reviewer & Architecture Advisor.

[MIT License](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/LICENSE) · Copyright © 2026 晟恩 · [Full credits and thanks](docs/credits.en.md)
