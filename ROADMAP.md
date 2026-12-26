# Soulheart Roadmap

## Current status

The current stable release is **4.7.2** (released 2026-12-27; dual-mode definition correction and Document Mode task-ownership/undo-protection rules; runtime functionality inherited from 4.7.1). See [4.7.2 Release Notes](docs/4.7/4.7.2-release-notes.md), [4.7.2 User Guide](docs/4.7/4.7.2-user-guide.md) and the fixed [release workflow](docs/publishing.md).

The previous stable release is **4.7.1** (released 2026-12-26; a lightweight release-process and documentation-status revision, with G functionality inherited from 4.7.0). See [4.7.1 Release Notes](docs/4.7/4.7.1-release-notes.md) and [4.7.1 User Guide](docs/4.7/4.7.1-user-guide.md).

Earlier stable releases include **4.7.0** (G proactive communication phase 1: local reminders, an independent decision interface and synthetic preview), **4.6.0** (unified autonomous decisions, F diary and audience privacy), **4.5.0** (dynamic A internal heartbeat) and **4.4.1** (documentation governance and package-slimming, with functionality inherited from 4.4.0). Their scopes, compatibility notes and user steps remain in their own [Release Notes and User Guides](docs/README.md) and the [CHANGELOG](CHANGELOG.md).

The older **4.4.0** release (Console card phase 1, per-card fault isolation and I persona management) and earlier history remain in the [History archive](https://github.com/Sleeping-EN/dsh-whale-soulheart/blob/main/docs/history/README.md) and archived CHANGELOG.

## What we are working toward

- Keep routine, mood and persona tools close to the user's daily life, with local-first data and explicit confirmation before writes.
- Keep optional modules genuinely optional: saving a setting is not authorization; an unavailable or unreadable state is shown as unknown, not as disabled.
- Preserve the history of what was built and why, while keeping the published documentation short enough for a new user to navigate.

## Current scope limits

- A is implemented with its standalone routine configuration, optional separately authorized fixed internal heartbeat, and the 4.5.0 dynamic heartbeat. B, D and E are partially implemented. F is planned; G and H are research.
- I persona and expression is implemented and independent of A/H. C uses two separate, workspace-bound ledgers. Implementation stage is not enablement, authorization or runtime status.
- The 4.5.0 release follows its supplied development brief and the historical Q166 summary supplied in review. Its minimal one-shot adjustment covers modify, accept once, reject and close, with no free-text pressure payload. The complete original Q166 text is still unconfirmed; no additional unwritten terms are claimed. No feature scope after 4.5.0 is confirmed yet.
- Q271–Q300 are design-reviewed topics, not work scheduled by 4.5.0. A possible 5.0 rename is a separate proposal and is not part of this roadmap commitment.
- Real H memory, F diary runtime and G proactive messaging are not current features. Research prototypes (including H-0/H-1) stay outside the package and are not shipped promises.

## How to read progress

Released details are recorded by version in [CHANGELOG.md](CHANGELOG.md) and Release Notes. This file states direction and current limits, not a delivery pledge or internal schedule. For capability stages by module, use [A–I module status](docs/a-h-module-status.md).
