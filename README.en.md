<!-- Before editing, read docs/maintenance/readme-style.md. Keep the six readme:section markers aligned with README.md. -->

<!-- readme:section identity -->
# Soulheart

**Give every fish a soul and a heart of its own.**

English · [简体中文](README.md)　｜　[Installation guide](docs/4.13/4.13.0-user-guide.en.md) · [Wiki](https://github.com/Sleeping-EN/dsh-whale-soulheart/wiki) · [Changelog](CHANGELOG.md) · [Credits](docs/credits.en.md)

![Soulheart banner: a cyan heartbeat line on a deep blue sea, with a whale holding a heart and the Soulheart wordmark](.github/assets/readme/soulheart-banner.png)

An open-source continuity and companionship solution centered on the native DeepSeek Harness (DSH) plugin: routines and heartbeats, two separate mood ledgers, persona expression you confirm yourself, and the local sleep & dreams, small-days plans and anniversaries added in the 4.13 release. An optional Document Mode can configure DSH through a long prompt.

[Current stable **4.13.0** (released 2026-12-28; manual B/D/E foundations; R1 targeted fixes included)](https://github.com/Sleeping-EN/dsh-whale-soulheart/releases/tag/v4.13.0) · [npm](https://www.npmjs.com/package/dsh-whale-soulheart/v/4.13.0) · [MIT](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/LICENSE) · [4.13.0 Release Notes](docs/4.13/4.13.0-release-notes.en.md)　｜　**The previous stable release is 4.12.0** · [Releases latest](https://github.com/Sleeping-EN/dsh-whale-soulheart/releases/latest)

<!-- readme:section experience -->
## Starting with one heartbeat

![Soulheart 4.2.2 routine prediction: quiet 23:00–07:00, every 60 minutes from 22:30; at 18:46 the next predicted heartbeat is 22:30](.github/assets/readme/soulheart-routine-preview.png)

With quiet 23:00–07:00 and a 60-minute cadence from 22:30, a 23:15 preview predicts the next heartbeat at 07:30 the next day.

**Saving a routine does not enable the heartbeat.** Authorization is separate. The heartbeat records internal rhythm events only; it does not wake an Agent, call a model or send messages.

<!-- readme:section quickstart -->
## Choose how to begin

### Native plugin in DSH

Replace `<profile>` with your DSH profile name:

```powershell
dsh plugin --profile <profile> add dsh-whale-soulheart@4.13.0
```

After enabling, open **Soulheart**; the header should show **Stable · 4.13.0** (Chinese: **正式版 · 4.13.0**). The Start page and permanent **Guide** tab share one entry: begin with scenarios or presets and add capabilities as needed; existing users can adopt item by item without reinitialising. B/D/E remain partially implemented while gaining local manual capabilities in the 4.13.0 release. DSH compatibility remains **0.3.0-rc.4 / 0.3.0-rc.5** and **0.4.0-rc.1**; real Host/UI QA for the 4.13.0 RC2 baseline was completed on Windows x64 with DSH 0.4.0-rc.1 (main flow) and 0.3.0-rc.5 (short chain), with V02/V03/V11 partially passed and their limits disclosed (see the verification record). Historical 4.12.0 evidence used Windows for rc.5 and 0.4.0-rc.1; rc.4 support is retained but was not re-run, and other 0.4 versions are outside the claim. See the [user guide](docs/4.13/4.13.0-user-guide.en.md) for upgrade, backup and rollback order.

**From this page to the key operations**: the 4.13.0 release adds direct **Sleep & dreams**, **Small days** and **Anniversaries** tabs and extends the Guide with the three deterministic phrases “no dream tonight”, “move her plan to tomorrow” and “remember today is her monthly milestone” plus structured forms. B/D/E make local manual records only, always previewed and confirmed, and execute or send nothing automatically. The Guide still covers first use, protecting an existing companion, cross-module wishes and itemised undo, feedback and complete exit. See the [4.13.0 user guide](docs/4.13/4.13.0-user-guide.en.md) and the [4.13.0 verification record](docs/4.13/4.13.0-verification.en.md) (V01 and V04–V10 passed; V02/V03/V11 partially passed with disclosed limits; independent R1 review closed both findings; the affected V02/V06/V08 paths passed focused on-host revalidation of the pre-formalization R1 final package, and final formal release package identity and final packaging checks are in the out-of-package final release receipt). **Exit is not uninstall or deletion; the DSH Host performs actual uninstall. Permanent deletion does not clear existing backups or exported copies, and offline copies cannot be guaranteed remotely erased.**

### Document Mode in DSH

Give your DSH assistant the [full configuration prompt](docs/document-mode.md) in the language you prefer. The supplied text is in Chinese. Paste it and ask “Use these instructions, respond in English, keep my current settings and preview the changes first.” Expect a tailored prompt and a plan. No Soulheart installation or separate Node.js command is needed. Verify persistent loading and timers separately. **The native plugin is the core maintained path; Document Mode is an optional form with no permanent-maintenance promise.**

See the [dual-mode positioning, capabilities and acceptance criteria](docs/dual-modes.md) for the plugin-first strategy and the optional Document Mode.

### Optional local file tools

Use Node.js 22 or newer. Download the [v4.13.0 source](https://github.com/Sleeping-EN/dsh-whale-soulheart/archive/refs/tags/v4.13.0.zip); install the only runtime dependency in the project root (`npm install --omit=dev --ignore-scripts`), then run:

```powershell
node scripts/document-mode.mjs init .\soulheart-demo.json
node scripts/document-mode.mjs read .\soulheart-demo.json
```

`read` reads back and validates what was just written. These [local tools](docs/local-tools.md) manage files only and do not start a DSH heartbeat. Do not commit private state files.

<!-- readme:section capabilities -->
## What works today, and what comes next

**The 4.13.0 release adds foundational manual B/D/E experiences (all three partially implemented)**: **B Sleep & dreams** offers manual sleep start/wake, optional subjective sleep quality and wake feeling, independently saved dreams that can be corrected or archived, a copy of an existing simulated life dream, “no dream tonight” and a local-only share draft. **D Small days & daily plans** offers subject-owned plans, stable cross-day/cross-week IDs, pause/resume/reschedule/cancel, interest tags with pausing, separated attempts/actual results/simulation/manual confirmation and pending Agent proposals. **E Anniversaries** offers explicit subjects and provenance, fixed-solar/yearly/monthly/hundred-day/custom-interval rules, local drafts, hiding/silence/pausing and in-plugin reminders only when G is separately authorised and its dates source is explicitly enabled. All three require preview and confirmation, execute or send nothing automatically, write no H/I/C data and add no scheduler; legacy `rhythm.json` `dream`/`sleep_quality`/`today_plan`/`pending`/`next_question`/`dates` fields stay read-only. `engines.dsh` remains `^0.3.0-rc.4 || 0.4.0-rc.1`; real Host/UI QA for the 4.13.0 RC2 baseline was completed on Windows x64 with DSH 0.4.0-rc.1 and 0.3.0-rc.5 (V02/V03/V11 partially passed with disclosed limits). **The 4.13.0 R1 targeted fixes are included**: overlapping sleep backfills and in-progress corrections are rejected, and an explicit monthly-wish start must make today fall one anchored calendar month after that start in the event/host time zone; an inconsistent start only asks for clarification and writes nothing (a valid explicit start still proceeds). Independent R1 review closed both findings; the affected V02/V06/V08 paths passed focused on-host revalidation of the pre-formalization R1 final package, and final formal release package identity and final packaging checks are in the out-of-package final release receipt. The previous stable release is 4.12.0. See the [4.13.0 Release Notes](docs/4.13/4.13.0-release-notes.en.md), the [4.13.0 user guide](docs/4.13/4.13.0-user-guide.en.md) and the [4.13.0 verification record](docs/4.13/4.13.0-verification.en.md).

**The released 4.12.0 adds single-PA integration**: one reopenable Guide covers first use, protecting an existing companion, cross-module wishes and itemised undo, feedback suggestions and complete exit. It reuses existing A/C/F/G/H/I/J services and adds no global business ledger, K module or scheduler, and makes no wider DSH compatibility claim. The core writes remain A routine and I expression preferences; preview, readback and itemised undo protect later independent records. G feedback suggestions follow its original authorization, quiet hours and frequency rules. DSH 0.4 workspace v3 and timer behaviour are inherited from 4.11.1; real context compaction and real cross-model effects remain unverified. See [4.12.0 Release Notes](docs/4.12/4.12.0-release-notes.en.md), the [4.12.0 verification record](docs/4.12/4.12.0-verification.en.md) and the current [4.13.0 user guide](docs/4.13/4.13.0-user-guide.en.md).

**The released 4.11.0 adds individual continuity, phase 1 (partially implemented; inherited by this release)**: the user explicitly selects and confirms a five-purpose-authorized individual archive; original drafts, confirmed versions, source versions and unknown model/prompt/sampling metadata are kept; growth candidates carry supporting/contrary evidence and pending review; open snapshots, quarantined import, readable export and a standalone offline reader are provided; apply rechecks conflicts, locks, deletion tombstones and consent, three retention modes now change the default apply scope with per-item override or exclusion, and itemised rollback preserves independent records added after migration. Three local natural-language quick previews and an optional relationship timeline enable/entry UI are included. Local synthetic comparison and last-confirmed-snapshot recovery when the old model is unavailable are included; models are not switched automatically and heartbeat/proactive/tool/model permissions are never restored. No collection by default, no new K module, and real cross-model effects remain unverified. See the [4.11.0 Release Notes](docs/4.11/4.11.0-release-notes.en.md), the current [4.13.0 user guide](docs/4.13/4.13.0-user-guide.en.md) and [4.11.0 Verification Record](docs/4.11/4.11.0-verification.en.md).

**The 4.10.0 release adds autonomous life and cross-module coordination, phase 1**: one A internal heartbeat opportunity can drive at most one authorized activity. Preview a wish with permissions, scope and budget, then enable it with a separate confirmation; pause, turn off and undo are explicit. It supports confirmed-direction J learning with sourced share candidates, confirm-to-write F drafts, G local reminders, C Agent-state read-only influence and low-frequency simulated sleep dreams; no automatic injection, network or paid model calls by default. See the [4.10.0 Release Notes](docs/4.10/4.10.0-release-notes.en.md) and [4.10.0 Verification Record](docs/4.10/4.10.0-verification.en.md).

**Current progress**: A, C, F and I are implemented; B, D, E, G, H and J are partially implemented. B/D/E gain local manual capabilities in the 4.13.0 release but remain partially implemented; RC2 real Host/UI acceptance was completed in its limited scope (V02/V03/V11 partially passed with disclosed limits), and the current stable release is 4.13.0 and the previous stable release is 4.12.0. J provides an independent local knowledge base, controlled import, explicit search/verification, learning directions and sourced notes; no automatic injection, network or paid model calls by default. Implementation stage is not enablement, authorization or runtime.

**4.9.0 adds J knowledge, on-demand verification and self-directed learning phase 1**: independent J store, controlled Markdown/JSONL/manifest import, source versions/validity, private/public/shared domains, explicit search/get/verify, learning directions and evidence notes; no automatic injection, network or paid model calls by default. See the [4.10.0 Release Notes](docs/4.10/4.10.0-release-notes.en.md) and [4.10.0 Verification Record](docs/4.10/4.10.0-verification.en.md).**4.8.0 adds H memory phase 1**: native local SQLite offline memory management, explicit queries, separate authorization, controlled reinforcement, guarded deletion/recovery and `dsh-memory-engine` JSON copy import and batch undo; automatic injection, model calls and proactive delivery are off by default, and a complete knowledge base is not included. See the [4.8.0 Release Notes](docs/4.8/4.8.0-release-notes.en.md), [4.8.0 User Guide](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/docs/4.8/4.8.0-user-guide.en.md) and [4.8.0 Verification Record](docs/4.8/4.8.0-verification.en.md).**4.7.2 is the dual-mode definition and Document Mode task-ownership/undo-protection revision**: the native plugin is the core maintained path; Document Mode is optional with no permanent-maintenance promise, with no runtime change. **4.7.1 is a lightweight release-process and documentation-status revision**: the fixed order is “functional acceptance → formalized wording → final packaging → focused difference review → publication”, with no runtime change. **The 4.7.0 release adds G proactive communication phase 1**: off by default; reads only confirmed F timed-review metadata and shows “a diary review is due” in this plugin reminder centre, without copying a body, creating a second appointment, calling a model or delivering externally. Supports separate authorization, form/limited natural-language preview, quiet modes, daily/weekly caps, minimum interval, durable dedupe reservation, pause/stop (re-enabling after a stop requires a fresh preview and confirmation), durable terminal drops for quiet/limit hits, source invalidation and a synthetic-candidate decision interface; visible only after opening/refreshing, with no background or desktop notification. See the [4.7.2 User Guide](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/docs/4.7/4.7.2-user-guide.en.md). **The 4.6.0 release adds the local F diary and autonomous behaviour**: the local F diary supports preview-confirm add, revise, append-understanding, search/delete/export, Host-issued workspace/session plus audience isolation, separately authorized timed reminders, backup restore that cannot resurrect deleted or revoked content, and F diary Agent tools limited to the current session scope with Host approval; autonomous behaviour is off by default and needs separate confirmation of sources, audience, model calls, budget and actions, merges candidates into one wake per cycle, makes no model call while resting and can be stopped, with timeout/invalid/unknown intent/budget exhaustion kept distinct from quiet; a failed pause/stop write blocks first and shows a retryable pending state; diary revocation is confined to the current Host scope and covers the full derived closure, and restore validates source chains across local and backup state. **The dynamic A internal heartbeat has been available since 4.5.0**: preview and save a plan, then authorize it separately. It computes the next due from a base, routine offset, confirmed I integer, authorized C Agent energy and bounded random, and can defer out of a quiet window to wake time. It also includes a one-time adjustment implemented from the development brief and the historical Q166 summary quoted in review: the Agent can propose; the user can modify and re-preview, accept once, reject, or close an accepted but unused adjustment; it expires after use or at its deadline and never changes the saved plan. The heartbeat only opens the C Agent-state ledger, never the user-mood ledger. The complete original Q166 text is still unconfirmed, so no unwritten terms are claimed. The fixed heartbeat remains the default path; upgrading never switches automatically. While a dynamic authorization is live, old 4.4.1 fails closed; cancel on 4.5 before downgrading. With external network unavailable but the local Host healthy, manual configuration/preview/save/undo still work; an unreachable local Host (request failure or 5-second timeout) is reported as not confirmed successful with a Refresh readback retry; a damaged user C ledger is shown as unreadable, never as zero records.

### C mood: two separate ledgers

![Soulheart 4.3.1 C mood page: user self-reports and the Agent’s own simulated state in two sections, with record revisions, decay contributions and events](.github/assets/readme/soulheart-mood-preview.png)

User self-reports go only to `self_report`; the Agent’s own state derives only from its own events, settings and time. The two separate ledgers do not write to each other; the Agent state is not a real emotion or evidence about the user. Agent dynamics are off by default and every write is previewed and confirmed. Legacy `rhythm.json.mood` remains “subject unconfirmed” and is never migrated.

**Boundaries**: I reads only sources you choose and leaves external originals and old session history unchanged; a single card failure is local and retryable. Unreadable state is not treated as disabled; H 4.8.0 adds native offline management, explicit authorization and legacy copy import; automatic injection, model calls and external delivery are off by default, and a complete knowledge base is not connected. H-0/H-1 remain research prototypes outside the package. J 4.9.0 provides an independent local knowledge store and handles only user-selected sources; no network, automatic injection or paid model calls by default; J and H stay separate, and a complete knowledge ecosystem/production model is not connected. Individual continuity inherited by the 4.13.0 release references F/J/C/life only when the user selects them; apply writes only supported I/H entries, never migrates A/G grants, and old snapshots never resurrect deleted or revoked content. The 4.13.0 release raises no capability stage (B/D/E remain partial), does not start 4.14/5.0 or implement Q424, and real context compaction and real cross-model effects remain unverified. RC2 real Host/UI acceptance for 4.13.0 was completed (V02/V03/V11 partially passed with disclosed limits); independent R1 review closed both findings, and final release package and public-artifact verification are in the out-of-package final release receipt. See [A–J module status](docs/a-h-module-status.md).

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

[Read the full credits](docs/credits.en.md) · [Start from the first release](CHANGELOG.md)

<!-- readme:section community -->
## Get involved

[Report an issue](https://github.com/Sleeping-EN/dsh-whale-soulheart/issues/new/choose) · [Discussions](https://github.com/Sleeping-EN/dsh-whale-soulheart/discussions) · [Contributing](CONTRIBUTING.md) · [Rou Ru Ma’s Bilibili](https://space.bilibili.com/3546767008205600) · [Douyin “Love Sleep”](https://www.douyin.com/user/MS4wLjABAAAAoYPCNO_aozg3B33ofbEn99d681DQkXgD7eOmYFP6xaU)

Please do not publish private state files, task ids, sessions, screenshots or keys before submitting.

**Credits**: 晟恩 — Project Planner; 大肥鱼 (DeepSeek Harness) — Co-creator & Frontend Developer; Lumen (OpenAI) — AI Technical Reviewer & Architecture Advisor.

[MIT License](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/LICENSE) · Copyright © 2026 晟恩 · [Full credits and thanks](docs/credits.en.md)
