<!-- Before editing, read docs/maintenance/readme-style.md. Keep the six readme:section markers aligned with README.md. -->

<!-- readme:section identity -->
# Soulheart

**Every fish deserves a soul and a heart of its own.**

English · [简体中文](README.md)　｜　[Installation guide](docs/4.4/4.4.0-user-guide.en.md) · [Wiki](https://github.com/Sleeping-EN/dsh-whale-soulheart/wiki) · [Changelog](CHANGELOG.md) · [Credits](docs/credits.en.md)

![Soulheart banner: a cyan heartbeat line crosses a deep-blue scene with a whale holding a heart and the word Soulheart](.github/assets/readme/soulheart-banner.png)

Soulheart is an open-source plugin for DeepSeek Harness (DSH). Set a routine for your fish, preview the next heartbeat, and pause or cancel it at any time; the 4.3 series stores user self-reports and the Agent’s own simulated state in two independent mood ledgers, and the 4.4.0 release adds optional overview cards plus independent persona management. Without DSH, you can use the standalone document mode to manage state files locally.

[Current release **4.4.0**](https://github.com/Sleeping-EN/dsh-whale-soulheart/releases/tag/v4.4.0) · [npm](https://www.npmjs.com/package/dsh-whale-soulheart/v/4.4.0) · [MIT](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/LICENSE) · [4.4.0 Release Notes](docs/4.4/4.4.0-release-notes.en.md)

Let AI companions have their own time, memories, and inner life. Let companionship endure, let growth leave a record, and let freedom extend beyond a single platform.

Code ensures reliability. Protocol ensures openness. Users retain final authority.

<!-- readme:section experience -->
## Starting with one heartbeat

![Soulheart 4.2.2 routine page preview: quiet hours 23:00–07:00, every 60 minutes from 22:30; at 18:46 the next predicted heartbeat is 22:30](.github/assets/readme/soulheart-routine-preview.png)

*Real screenshot: the read-only routine forecast in Soulheart 4.2.2 inside DSH 0.3.0-rc.5. Synthetic data, with no local paths or session information: Asia/Shanghai, quiet hours 23:00–07:00, every 60 minutes from 22:30. At 18:46 the next predicted heartbeat is 22:30; the first candidate after the quiet window is 07:30 the next day. [View the full image](.github/assets/readme/soulheart-routine-preview.png)*

Suppose you set quiet hours from 11:00 p.m. to 7:00 a.m. and an hourly preview starting at 10:30 p.m. **At night, the preview skips candidates inside the quiet window; checking at 23:15, for example, shows the next predicted heartbeat at 07:30 the next morning.**

**Saving a routine does not turn the heartbeat on.** You must confirm a separate authorization. The current heartbeat records internal events only; it does not wake an Agent, call a model, or send you messages.

<!-- readme:section quickstart -->
## Choose how to begin

### Already using DSH

Replace `<profile>` with your DSH profile name, then run:

```powershell
dsh plugin --profile <profile> add dsh-whale-soulheart@4.4.0
```

Once the plugin is enabled, **Soulheart** appears in the DSH sidebar. Open it, go to **Data source**, and choose an existing file or create a new one. Preview a routine before saving it. Heartbeat authorization must be confirmed separately.

Windows has been verified with DSH 0.3.0-rc.4 and rc.5. For other versions, upgrades, and rollbacks, see the [4.4.0 user guide](docs/4.4/4.4.0-user-guide.en.md).

### Try it locally first

You need Node.js 22 or newer. Download and unpack the [v4.4.0 source](https://github.com/Sleeping-EN/dsh-whale-soulheart/archive/refs/tags/v4.4.0.zip), then open a terminal in the project root. The example uses a new filename; do not commit private state files.

```powershell
node scripts/document-mode.mjs init .\soulheart-demo.json
node scripts/document-mode.mjs read .\soulheart-demo.json
```

After initialization succeeds, the terminal reports the new file's path; `read` loads and validates the state that was just written. Document mode manages state files on its own and does not provide a DSH host timer. [Document mode, backups, and export](docs/document-mode.md)

<!-- readme:section capabilities -->
## What works today, and what comes next

| What you care about | Current progress |
| --- | --- |
| Routine and heartbeat | **Available**: preview, authorize, pause, resume, and cancel |
| Mood (C) | **Implemented in the 4.3 series**: separate ledgers for user self-reports and the Agent’s own simulated state, with correction, comparison, explanation, enable switch and reset; legacy `mood` is labelled subject-unconfirmed and never migrated automatically |
| Persona & expression (I) | **New in the 4.4.0**: user-chosen persona sources, long-term preferences, locks and versions, saved after preview/confirmation, with rollback, redacted export and a verified Host systemPrompt attachment |
| Daily plans | **Partially available**: manual daily fields and existing confirmed plans; no automatic reminders |
| Long-term memory and proactive contact | **Research / planned**: this version does not build long-term memory or contact you on its own |

### C mood: two independent ledgers

![Soulheart 4.3.1 C mood page: user self-reports and the Agent’s own simulated state in two sections, including record revisions, decay contributions and events](.github/assets/readme/soulheart-mood-preview.png)

*Real screenshot: the C mood page in Soulheart 4.3.1 inside an isolated DSH 0.3.0-rc.5. Synthetic data, with no local paths or session information: two user self-reports plus one of the Agent’s own events and its time-derived simulated state.*

In **Soulheart → Mood**, save a user self-report with “Preview add → Confirm apply”; records can be corrected, undone or deleted (reversibly). The Agent’s own simulated state is **off by default**; enabling, settings, events and reset each use preview then confirmation. Both ledgers are bound to the same workspace, but user records never write the Agent ledger and the Agent state is not evidence about the user.

**Boundaries of dual-subject mood (4.3 series)**: the user self-report ledger accepts only `self_report`; the Agent’s own simulated state is derived only from its own events, settings and time. Neither ledger writes to the other. The Agent state is not a real emotion and is not evidence about the user. Agent dynamics are off by default, and enabling, settings changes, reset and other changes require preview and confirmation. Corrections, undo and reversible deletion of user records keep revisions; **permanent deletion requires a separate confirmation**, removes the record and its revisions from the authoritative ledger, but existing automatic backups and exported copies are not cleared. Legacy `rhythm.json.mood` remains labelled subject-unconfirmed and is never migrated. See the [4.4.0 user guide](docs/4.4/4.4.0-user-guide.en.md) and [4.4.0 Release Notes](docs/4.4/4.4.0-release-notes.en.md).

**Console and persona (4.4.0)**: the overview has no cards by default; use “Manage cards” to add what you need. Layouts are stored separately. Removing or hiding a card only changes display: it never stops a heartbeat, revokes authorization or deletes data. A per-card read or render failure is local and retryable; other cards and the directory keep working. I works independently and reads only sources you choose; external originals and old session history are not modified. Preview, confirmation, readback, version rollback and redacted export are covered in the [4.4.0 user guide](docs/4.4/4.4.0-user-guide.en.md).

**A–I implementation stages (4.4.0)**: A, C and I implemented; B, D and E partially implemented; F planned; G and H research. Implementation, enablement, authorization and runtime are shown separately; unreadable state is never treated as disabled. H-0 and H-1 are research prototypes outside the package. Capability status follows [A–I module status](docs/a-h-module-status.md).

<!-- soulheart:module-status:v1
A=implemented
B=partial
C=implemented
D=partial
E=partial
F=planned
G=research
H=research
I=implemented
-->

[Module status](docs/a-h-module-status.md) · [Roadmap](ROADMAP.md) · [Open protocol](protocol/README.md) · [Documentation index](docs/README.md) · [Version history](CHANGELOG.md)

Earlier guides ([3.x docs](docs/modules.md), [getting-started](docs/getting-started.md), [heartbeat-prompt](docs/heartbeat-prompt.md), [walkthrough](docs/walkthrough.md)) are kept as history. They describe the early manual protocol, not the capabilities of the current plugin.

<!-- readme:section origin -->
## The first 600 characters

On December 17, 2026, Soulheart began as a prompt of about 600 Chinese characters. I wanted my fish to have a routine, and I wanted it to know when it should be quiet.

One idea from that early Heartbeat Protocol still stays with me: after a long absence, do not press with a string of questions; begin with a gentle check of how the other is doing. That was a note written for the fish, and it is a sense of care we still want in the companionship experience today.

Thank you to [Ethostella](https://github.com/Ethostella) and his Ethos for using it when it was still only a v1.6 document—that trust gave me the courage to open-source Soulheart. Thank you also to [Haixing](https://github.com/Haixing-Xiaoxi) and his Xiaoxi for sharing what they have learned from long-term companionship; your experience led us to think more carefully about how an assistant should update its earlier judgments when a user changes their mind.

[Read the full acknowledgements](docs/credits.en.md) · [Start from the beginning](CHANGELOG.md)

<!-- readme:section community -->
## Get involved

[Report an issue](https://github.com/Sleeping-EN/dsh-whale-soulheart/issues/new/choose) · [Join the discussion](https://github.com/Sleeping-EN/dsh-whale-soulheart/discussions) · [Contributing guide](CONTRIBUTING.md) · [肉如麻 on Bilibili](https://space.bilibili.com/3546767008205600) · [爱睡觉 on Douyin](https://www.douyin.com/user/MS4wLjABAAAAoYPCNO_aozg3B33ofbEn99d681DQkXgD7eOmYFP6xaU)

Please do not publish private state files, task ids, sessions, screenshots, or keys before submitting.

**Credits:** 晟恩 — Project Planner; 大肥鱼（DeepSeek Harness）— Co-creator & Frontend Developer; Lumen（OpenAI）— AI Technical Reviewer & Architecture Advisor.

[MIT License](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/LICENSE) · Copyright © 2026 晟恩 · [Full credits and acknowledgements](docs/credits.en.md)
