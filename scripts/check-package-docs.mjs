#!/usr/bin/env node
/**
 * Validate the shipped documentation: local links, heading anchors and images
 * must resolve inside the npm file list. README homepage art is GitHub-only and
 * explicitly exempt (it must still exist in the repository).
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const ALLOWED_DOCS = new Set([
  'docs/README.md', 'docs/DETAIL.md', 'docs/DETAIL.zh.md', 'docs/DETAIL.png',
  'docs/a-h-module-status.md', 'docs/document-mode.md', 'docs/local-tools.md', 'docs/dual-modes.md', 'docs/credits.md', 'docs/credits.en.md',
  'docs/versioning.md', 'docs/publishing.md', 'docs/maintenance/readme-style.md',
  'docs/4.4/4.4.1-user-guide.md', 'docs/4.4/4.4.1-user-guide.en.md',
  'docs/4.4/4.4.1-release-notes.md', 'docs/4.4/4.4.1-release-notes.en.md',
  'docs/4.4/4.4.1-verification.md', 'docs/4.4/4.4.1-verification.en.md',
  'docs/4.4/4.4.0-user-guide.md', 'docs/4.4/4.4.0-user-guide.en.md',
  'docs/4.4/4.4.0-release-notes.md', 'docs/4.4/4.4.0-release-notes.en.md',
  'docs/4.4/4.4.0-verification.md', 'docs/4.4/4.4.0-verification.en.md',
  'docs/4.5/4.5.0-user-guide.md', 'docs/4.5/4.5.0-user-guide.en.md',
  'docs/4.5/4.5.0-release-notes.md', 'docs/4.5/4.5.0-release-notes.en.md',
  'docs/4.5/4.5.0-verification.md', 'docs/4.5/4.5.0-verification.en.md',
  'docs/4.5/wiki-scope-and-status.md',
  'docs/4.6/4.6.0-user-guide.md', 'docs/4.6/4.6.0-user-guide.en.md',
  'docs/4.6/4.6.0-release-notes.md', 'docs/4.6/4.6.0-release-notes.en.md',
  'docs/4.6/4.6.0-verification.md', 'docs/4.6/4.6.0-verification.en.md',
  'docs/4.6/wiki-scope-and-status.md',
  'docs/4.7/4.7.0-user-guide.md', 'docs/4.7/4.7.0-user-guide.en.md',
  'docs/4.7/4.7.0-release-notes.md', 'docs/4.7/4.7.0-release-notes.en.md',
  'docs/4.7/4.7.0-verification.md', 'docs/4.7/4.7.0-verification.en.md',
  'docs/4.7/4.7.1-user-guide.md', 'docs/4.7/4.7.1-user-guide.en.md',
  'docs/4.7/4.7.1-release-notes.md', 'docs/4.7/4.7.1-release-notes.en.md',
  'docs/4.7/4.7.1-verification.md', 'docs/4.7/4.7.1-verification.en.md',
  'docs/4.7/4.7.2-user-guide.md', 'docs/4.7/4.7.2-user-guide.en.md',
  'docs/4.7/4.7.2-release-notes.md', 'docs/4.7/4.7.2-release-notes.en.md',
  'docs/4.7/4.7.2-verification.md', 'docs/4.7/4.7.2-verification.en.md',
  'docs/4.7/wiki-scope-and-status.md',
  'docs/4.8/4.8.0-user-guide.md',
  'docs/4.8/4.8.0-user-guide.en.md',
  'docs/4.8/4.8.0-release-notes.md',
  'docs/4.8/4.8.0-release-notes.en.md',
  'docs/4.8/4.8.0-verification.md',
  'docs/4.8/4.8.0-verification.en.md',
  'docs/4.8/wiki-scope-and-status.md',
  'docs/4.9/4.9.0-user-guide.md',
  'docs/4.9/4.9.0-user-guide.en.md',
  'docs/4.9/4.9.0-release-notes.md',
  'docs/4.9/4.9.0-release-notes.en.md',
  'docs/4.9/4.9.0-verification.md',
  'docs/4.9/4.9.0-verification.en.md',
  'docs/4.9/4.9.1-user-guide.md',
  'docs/4.9/4.9.1-user-guide.en.md',
  'docs/4.9/4.9.1-release-notes.md',
  'docs/4.9/4.9.1-release-notes.en.md',
  'docs/4.9/4.9.1-verification.md',
  'docs/4.9/4.9.1-verification.en.md',
  'docs/4.10/4.10.0-user-guide.md',
  'docs/4.10/4.10.0-user-guide.en.md',
  'docs/4.10/4.10.0-release-notes.md',
  'docs/4.10/4.10.0-release-notes.en.md',
  'docs/4.10/4.10.0-verification.md',
  'docs/4.10/4.10.0-verification.en.md',
  'docs/4.10/wiki-scope-and-status.md',
  'docs/4.11/4.11.0-user-guide.md',
  'docs/4.11/4.11.0-user-guide.en.md',
  'docs/4.11/4.11.0-release-notes.md',
  'docs/4.11/4.11.0-release-notes.en.md',
  'docs/4.11/4.11.0-verification.md',
  'docs/4.11/4.11.0-verification.en.md',
  'docs/4.11/4.11.1-user-guide.md',
  'docs/4.11/4.11.1-user-guide.en.md',
  'docs/4.11/4.11.1-release-notes.md',
  'docs/4.11/4.11.1-release-notes.en.md',
  'docs/4.11/4.11.1-verification.md',
  'docs/4.11/4.11.1-verification.en.md',
  'docs/4.11/wiki-scope-and-status.md',
  'docs/4.12/4.12.0-user-guide.md',
  'docs/4.12/4.12.0-user-guide.en.md',
  'docs/4.12/4.12.0-release-notes.md',
  'docs/4.12/4.12.0-release-notes.en.md',
  'docs/4.12/4.12.0-verification.md',
  'docs/4.12/4.12.0-verification.en.md',
  'docs/4.12/wiki-scope-and-status.md',
  'docs/4.13/4.13.0-release-notes.md',
  'docs/4.13/4.13.0-release-notes.en.md',
  'docs/4.13/4.13.0-user-guide.md',
  'docs/4.13/4.13.0-user-guide.en.md',
  'docs/4.13/4.13.0-verification.md',
  'docs/4.13/4.13.0-verification.en.md',
  'docs/4.13/wiki-scope-and-status.md',
  'docs/4.14/4.14.0-release-notes.md',
  'docs/4.14/4.14.0-release-notes.en.md',
  'docs/4.14/4.14.0-user-guide.md',
  'docs/4.14/4.14.0-user-guide.en.md',
  'docs/4.14/4.14.0-verification.md',
  'docs/4.14/4.14.0-verification.en.md',
  'docs/4.14/wiki-scope-and-status.md',
  'docs/4.15/4.15.0-release-notes.md',
  'docs/4.15/4.15.0-release-notes.en.md',
  'docs/4.15/4.15.0-user-guide.md',
  'docs/4.15/4.15.0-user-guide.en.md',
  'docs/4.15/4.15.0-verification.md',
  'docs/4.15/4.15.0-verification.en.md',
  'docs/4.15/wiki-scope-and-status.md',
  'docs/4.16/4.16.0-release-notes.md',
  'docs/4.16/4.16.0-release-notes.en.md',
  'docs/4.16/4.16.0-user-guide.md',
  'docs/4.16/4.16.0-user-guide.en.md',
  'docs/4.16/4.16.0-verification.md',
  'docs/4.16/4.16.0-verification.en.md',
  'docs/4.16/4.16.0-exit-guide.md',
  'docs/4.16/4.16.0-exit-guide.en.md',
  'docs/4.16/wiki-scope-and-status.md',
  'docs/4.16/4.16.1-release-notes.md',
  'docs/4.16/4.16.1-release-notes.en.md',
  'docs/4.16/4.16.1-user-guide.md',
  'docs/4.16/4.16.1-user-guide.en.md',
  'docs/4.16/4.16.1-verification.md',
  'docs/4.16/4.16.1-verification.en.md',
  'docs/4.16/wiki-4.16.1-scope-and-status.md',
  'docs/4.16/4.16.1-release-notes.md',
  'docs/4.16/4.16.1-release-notes.en.md',
  'docs/4.16/4.16.1-user-guide.md',
  'docs/4.16/4.16.1-user-guide.en.md',
  'docs/4.16/4.16.1-verification.md',
  'docs/4.16/4.16.1-verification.en.md',
  'docs/4.16/wiki-4.16.1-scope-and-status.md',
  'docs/4.9/wiki-scope-and-status.md',
  'docs/j-knowledge.md',
  'docs/4.4/wiki-scope-and-status.md', 'docs/4.2/4.2.0-a-product-user-guide.md',
  'maintenance/dsh-compatibility-matrix.json',
  'docs/4.17/4.17.0-release-notes.md', 'docs/4.17/4.17.0-release-notes.en.md',
  'docs/4.17/4.17.0-user-guide.md', 'docs/4.17/4.17.0-user-guide.en.md',
  'docs/4.17/4.17.0-verification.md', 'docs/4.17/4.17.0-verification.en.md',
  'docs/4.17/4.17.0-sharing-design.md', 'docs/4.17/4.17.0-sharing-design.en.md',
  'docs/4.17/wiki-scope-and-status.md',
  'docs/4.18/4.18.0-release-notes.md', 'docs/4.18/4.18.0-release-notes.en.md',
  'docs/4.18/4.18.0-user-guide.md', 'docs/4.18/4.18.0-user-guide.en.md',
  'docs/4.18/4.18.0-verification.md', 'docs/4.18/4.18.0-verification.en.md',
  'docs/4.18/4.18.0-troubleshooting.md', 'docs/4.18/4.18.0-troubleshooting.en.md',
  'docs/4.18/wiki-scope-and-status.md',
  'docs/4.19/4.19.0-release-notes.md', 'docs/4.19/4.19.0-release-notes.en.md',
  'docs/4.19/4.19.0-user-guide.md', 'docs/4.19/4.19.0-user-guide.en.md',
  'docs/4.19/4.19.0-verification.md', 'docs/4.19/4.19.0-verification.en.md',
  'docs/4.19/4.19.0-troubleshooting.md', 'docs/4.19/4.19.0-troubleshooting.en.md',
  'docs/4.19/wiki-scope-and-status.md',
  'docs/4.20/4.20.0-release-notes.md', 'docs/4.20/4.20.0-release-notes.en.md',
  'docs/4.20/4.20.0-user-guide.md', 'docs/4.20/4.20.0-user-guide.en.md',
  'docs/4.20/4.20.0-verification.md', 'docs/4.20/4.20.0-verification.en.md',
  'docs/4.20/wiki-scope-and-status.md',
  'docs/5.0/5.0.0-release-notes.md', 'docs/5.0/5.0.0-release-notes.en.md',
  'docs/5.0/5.0.0-user-guide.md', 'docs/5.0/5.0.0-user-guide.en.md',
  'docs/5.0/5.0.0-verification.md', 'docs/5.0/5.0.0-verification.en.md',
  'docs/5.0/5.0.0-errata.md',
  'docs/5.0/5.0.1-release-notes.md', 'docs/5.0/5.0.1-release-notes.en.md',
  'docs/5.0/5.0.1-user-guide.md', 'docs/5.0/5.0.1-user-guide.en.md',
  'docs/5.0/5.0.1-verification.md', 'docs/5.0/5.0.1-verification.en.md',
  'docs/5.0/wiki-scope-and-status.md',
  'docs/5.1/5.1.0-release-notes.md', 'docs/5.1/5.1.0-release-notes.en.md',
  'docs/5.1/5.1.0-user-guide.md', 'docs/5.1/5.1.0-user-guide.en.md',
  'docs/5.1/5.1.0-verification.md', 'docs/5.1/5.1.0-verification.en.md',
  'docs/5.1/5.1.0-maintenance-list.md', 'docs/5.1/5.1.0-maintenance-list.en.md',
  'docs/5.1/wiki-scope-and-status.md',
]);
export const REQUIRED_PACKAGE_FILES = [
  'README.md', 'README.en.md', 'CHANGELOG.md', 'ROADMAP.md', 'CONTRIBUTING.md', 'LICENSE', 'AGENTS.md',
  'docs/README.md', 'docs/DETAIL.md', 'docs/DETAIL.zh.md', 'docs/DETAIL.png',
  'docs/a-h-module-status.md', 'docs/document-mode.md', 'docs/local-tools.md', 'docs/dual-modes.md', 'docs/credits.md', 'docs/credits.en.md',
  'docs/versioning.md', 'docs/publishing.md', 'docs/maintenance/readme-style.md',
  'docs/4.4/4.4.1-user-guide.md', 'docs/4.4/4.4.1-user-guide.en.md',
  'docs/4.4/4.4.1-release-notes.md', 'docs/4.4/4.4.1-release-notes.en.md',
  'docs/4.4/4.4.1-verification.md', 'docs/4.4/4.4.1-verification.en.md',
  'docs/4.4/4.4.0-user-guide.md', 'docs/4.4/4.4.0-user-guide.en.md',
  'docs/4.4/4.4.0-release-notes.md', 'docs/4.4/4.4.0-release-notes.en.md',
  'docs/4.4/4.4.0-verification.md', 'docs/4.4/4.4.0-verification.en.md',
  'docs/4.5/4.5.0-user-guide.md', 'docs/4.5/4.5.0-user-guide.en.md',
  'docs/4.5/4.5.0-release-notes.md', 'docs/4.5/4.5.0-release-notes.en.md',
  'docs/4.5/4.5.0-verification.md', 'docs/4.5/4.5.0-verification.en.md',
  'docs/4.5/wiki-scope-and-status.md',
  'docs/4.6/4.6.0-user-guide.md', 'docs/4.6/4.6.0-user-guide.en.md',
  'docs/4.6/4.6.0-release-notes.md', 'docs/4.6/4.6.0-release-notes.en.md',
  'docs/4.6/4.6.0-verification.md', 'docs/4.6/4.6.0-verification.en.md',
  'docs/4.6/wiki-scope-and-status.md',
  'docs/4.7/4.7.0-user-guide.md', 'docs/4.7/4.7.0-user-guide.en.md',
  'docs/4.7/4.7.0-release-notes.md', 'docs/4.7/4.7.0-release-notes.en.md',
  'docs/4.7/4.7.0-verification.md', 'docs/4.7/4.7.0-verification.en.md',
  'docs/4.7/4.7.1-user-guide.md', 'docs/4.7/4.7.1-user-guide.en.md',
  'docs/4.7/4.7.1-release-notes.md', 'docs/4.7/4.7.1-release-notes.en.md',
  'docs/4.7/4.7.1-verification.md', 'docs/4.7/4.7.1-verification.en.md',
  'docs/4.7/4.7.2-user-guide.md', 'docs/4.7/4.7.2-user-guide.en.md',
  'docs/4.7/4.7.2-release-notes.md', 'docs/4.7/4.7.2-release-notes.en.md',
  'docs/4.7/4.7.2-verification.md', 'docs/4.7/4.7.2-verification.en.md',
  'docs/4.7/wiki-scope-and-status.md',
  'docs/4.8/4.8.0-user-guide.md',
  'docs/4.8/4.8.0-user-guide.en.md',
  'docs/4.8/4.8.0-release-notes.md',
  'docs/4.8/4.8.0-release-notes.en.md',
  'docs/4.8/4.8.0-verification.md',
  'docs/4.8/4.8.0-verification.en.md',
  'docs/4.8/wiki-scope-and-status.md',
  'docs/4.9/4.9.0-user-guide.md',
  'docs/4.9/4.9.0-user-guide.en.md',
  'docs/4.9/4.9.0-release-notes.md',
  'docs/4.9/4.9.0-release-notes.en.md',
  'docs/4.9/4.9.0-verification.md',
  'docs/4.9/4.9.0-verification.en.md',
  'docs/4.9/4.9.1-user-guide.md',
  'docs/4.9/4.9.1-user-guide.en.md',
  'docs/4.9/4.9.1-release-notes.md',
  'docs/4.9/4.9.1-release-notes.en.md',
  'docs/4.9/4.9.1-verification.md',
  'docs/4.9/4.9.1-verification.en.md',
  'docs/4.10/4.10.0-user-guide.md',
  'docs/4.10/4.10.0-user-guide.en.md',
  'docs/4.10/4.10.0-release-notes.md',
  'docs/4.10/4.10.0-release-notes.en.md',
  'docs/4.10/4.10.0-verification.md',
  'docs/4.10/4.10.0-verification.en.md',
  'docs/4.10/wiki-scope-and-status.md',
  'docs/4.11/4.11.0-user-guide.md',
  'docs/4.11/4.11.0-user-guide.en.md',
  'docs/4.11/4.11.0-release-notes.md',
  'docs/4.11/4.11.0-release-notes.en.md',
  'docs/4.11/4.11.0-verification.md',
  'docs/4.11/4.11.0-verification.en.md',
  'docs/4.11/4.11.1-user-guide.md',
  'docs/4.11/4.11.1-user-guide.en.md',
  'docs/4.11/4.11.1-release-notes.md',
  'docs/4.11/4.11.1-release-notes.en.md',
  'docs/4.11/4.11.1-verification.md',
  'docs/4.11/4.11.1-verification.en.md',
  'docs/4.11/wiki-scope-and-status.md',
  'docs/4.12/4.12.0-user-guide.md',
  'docs/4.12/4.12.0-user-guide.en.md',
  'docs/4.12/4.12.0-release-notes.md',
  'docs/4.12/4.12.0-release-notes.en.md',
  'docs/4.12/4.12.0-verification.md',
  'docs/4.12/4.12.0-verification.en.md',
  'docs/4.12/wiki-scope-and-status.md',
  'docs/4.13/4.13.0-release-notes.md',
  'docs/4.13/4.13.0-release-notes.en.md',
  'docs/4.13/4.13.0-user-guide.md',
  'docs/4.13/4.13.0-user-guide.en.md',
  'docs/4.13/4.13.0-verification.md',
  'docs/4.13/4.13.0-verification.en.md',
  'docs/4.13/wiki-scope-and-status.md',
  'docs/4.14/4.14.0-release-notes.md',
  'docs/4.14/4.14.0-release-notes.en.md',
  'docs/4.14/4.14.0-user-guide.md',
  'docs/4.14/4.14.0-user-guide.en.md',
  'docs/4.14/4.14.0-verification.md',
  'docs/4.14/4.14.0-verification.en.md',
  'docs/4.14/wiki-scope-and-status.md',
  'docs/4.15/4.15.0-release-notes.md',
  'docs/4.15/4.15.0-release-notes.en.md',
  'docs/4.15/4.15.0-user-guide.md',
  'docs/4.15/4.15.0-user-guide.en.md',
  'docs/4.15/4.15.0-verification.md',
  'docs/4.15/4.15.0-verification.en.md',
  'docs/4.15/wiki-scope-and-status.md',
  'docs/4.16/4.16.0-release-notes.md',
  'docs/4.16/4.16.0-release-notes.en.md',
  'docs/4.16/4.16.0-user-guide.md',
  'docs/4.16/4.16.0-user-guide.en.md',
  'docs/4.16/4.16.0-verification.md',
  'docs/4.16/4.16.0-verification.en.md',
  'docs/4.16/4.16.0-exit-guide.md',
  'docs/4.16/4.16.0-exit-guide.en.md',
  'docs/4.16/wiki-scope-and-status.md',
  'docs/4.9/wiki-scope-and-status.md',
  'docs/j-knowledge.md',
  'docs/4.4/wiki-scope-and-status.md', 'docs/4.2/4.2.0-a-product-user-guide.md',
  'maintenance/dsh-compatibility-matrix.json',
  'docs/4.17/4.17.0-release-notes.md', 'docs/4.17/4.17.0-release-notes.en.md',
  'docs/4.17/4.17.0-user-guide.md', 'docs/4.17/4.17.0-user-guide.en.md',
  'docs/4.17/4.17.0-verification.md', 'docs/4.17/4.17.0-verification.en.md',
  'docs/4.17/4.17.0-sharing-design.md', 'docs/4.17/4.17.0-sharing-design.en.md',
  'docs/4.17/wiki-scope-and-status.md',
  'docs/4.18/4.18.0-release-notes.md', 'docs/4.18/4.18.0-release-notes.en.md',
  'docs/4.18/4.18.0-user-guide.md', 'docs/4.18/4.18.0-user-guide.en.md',
  'docs/4.18/4.18.0-verification.md', 'docs/4.18/4.18.0-verification.en.md',
  'docs/4.18/4.18.0-troubleshooting.md', 'docs/4.18/4.18.0-troubleshooting.en.md',
  'docs/4.18/wiki-scope-and-status.md',
  'docs/4.19/4.19.0-release-notes.md', 'docs/4.19/4.19.0-release-notes.en.md',
  'docs/4.19/4.19.0-user-guide.md', 'docs/4.19/4.19.0-user-guide.en.md',
  'docs/4.19/4.19.0-verification.md', 'docs/4.19/4.19.0-verification.en.md',
  'docs/4.19/4.19.0-troubleshooting.md', 'docs/4.19/4.19.0-troubleshooting.en.md',
  'docs/4.19/wiki-scope-and-status.md',
  'docs/4.20/4.20.0-release-notes.md', 'docs/4.20/4.20.0-release-notes.en.md',
  'docs/4.20/4.20.0-user-guide.md', 'docs/4.20/4.20.0-user-guide.en.md',
  'docs/4.20/4.20.0-verification.md', 'docs/4.20/4.20.0-verification.en.md',
  'docs/4.20/wiki-scope-and-status.md',
  'docs/5.0/5.0.0-release-notes.md', 'docs/5.0/5.0.0-release-notes.en.md',
  'docs/5.0/5.0.0-user-guide.md', 'docs/5.0/5.0.0-user-guide.en.md',
  'docs/5.0/5.0.0-verification.md', 'docs/5.0/5.0.0-verification.en.md',
  'docs/5.0/5.0.0-errata.md',
  'docs/5.0/5.0.1-release-notes.md', 'docs/5.0/5.0.1-release-notes.en.md',
  'docs/5.0/5.0.1-user-guide.md', 'docs/5.0/5.0.1-user-guide.en.md',
  'docs/5.0/5.0.1-verification.md', 'docs/5.0/5.0.1-verification.en.md',
  'docs/5.0/wiki-scope-and-status.md',
  'docs/5.1/5.1.0-release-notes.md', 'docs/5.1/5.1.0-release-notes.en.md',
  'docs/5.1/5.1.0-user-guide.md', 'docs/5.1/5.1.0-user-guide.en.md',
  'docs/5.1/5.1.0-verification.md', 'docs/5.1/5.1.0-verification.en.md',
  'docs/5.1/5.1.0-maintenance-list.md', 'docs/5.1/5.1.0-maintenance-list.en.md',
  'docs/5.1/wiki-scope-and-status.md',
  'protocol/README.md', 'protocol/modules.json', 'protocol/rhythm.schema.json',
  'locale/zh.json', 'locale/en.json', 'client.js', 'src/host/index.js', 'icon.png',
];
const README_ART = new Set([
  '.github/assets/readme/soulheart-banner.png',
  '.github/assets/readme/soulheart-routine-preview.png',
  '.github/assets/readme/soulheart-mood-preview.png',
]);

export function getPackFiles({ root = ROOT } = {}) {
  const npmCli = process.env.npm_execpath;
  const args = [npmCli, 'pack', '--dry-run', '--json', '--ignore-scripts'];
  let result;
  if (npmCli) result = spawnSync(process.execPath, args, { cwd: root, encoding: 'utf8', timeout: 30000 });
  else if (process.platform === 'win32') result = spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', 'npm pack --dry-run --json --ignore-scripts'], { cwd: root, encoding: 'utf8', timeout: 30000 });
  else result = spawnSync('npm', args.slice(1), { cwd: root, encoding: 'utf8', timeout: 30000 });
  if (result.status !== 0) throw new Error(`npm pack --dry-run failed: ${(result.stderr || result.error?.message || '').slice(0, 500)}`);
  const start = result.stdout.indexOf('[');
  const pack = JSON.parse(result.stdout.slice(start));
  return (pack[0]?.files ?? []).map((file) => String(file.path).replaceAll('\\', '/'));
}

function stripCode(text) {
  let inFence = false;
  const out = [];
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) { inFence = !inFence; out.push(''); } else out.push(inFence ? '' : line);
  }
  return out.join('\n').replace(/`[^`\n]*`/g, '');
}

function slug(text) {
  return text
    .trim()
    .toLowerCase()
    .replace(/<[^>]*>/g, '')
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*_~]/g, '')
    .replace(/[^\p{L}\p{N}\p{M}\s_-]/gu, '')
    .replace(/\s/g, '-');
}

export function anchorsFor(text) {
  const anchors = new Set();
  const seen = new Map();
  let inFence = false;
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(line)) { inFence = !inFence; continue; }
    if (inFence) continue;
    for (const m of line.matchAll(/\s(?:id|name)=["']([^"']+)["']/g)) anchors.add(m[1].toLowerCase());
    const h = /^\s{0,3}#{1,6}\s+(.*?)\s*#*\s*$/.exec(line);
    if (!h) continue;
    const base = slug(h[1]);
    const n = seen.get(base) ?? 0;
    anchors.add(n === 0 ? base : `${base}-${n}`);
    seen.set(base, n + 1);
  }
  return anchors;
}

export function checkPackageDocs({
  root = ROOT,
  files = getPackFiles({ root }),
  readFile = (rel) => fs.readFileSync(path.join(root, rel), 'utf8'),
} = {}) {
  const issues = [];
  const fileSet = new Set(files);
  const stats = { markdown: 0, links: 0, anchors: 0, images: 0, repoOnlyImages: 0 };
  for (const need of REQUIRED_PACKAGE_FILES) if (!fileSet.has(need)) issues.push(`missing required package resource: ${need}`);
  for (const f of files) if (f.startsWith('docs/') && !ALLOWED_DOCS.has(f)) issues.push(`historical/unexpected docs file is shipped: ${f}`);
  if (fileSet.has('docs/evidence')) issues.push('docs/evidence directory unexpectedly shipped');
  if (!files.includes('docs/DETAIL.png')) issues.push('docs/DETAIL.png is required for the DSH detail banner');

  const anchorCache = new Map();
  const getAnchors = (rel) => {
    if (!anchorCache.has(rel)) anchorCache.set(rel, anchorsFor(readFile(rel)));
    return anchorCache.get(rel);
  };
  for (const rel of files.filter((f) => f.endsWith('.md'))) {
    stats.markdown += 1;
    const raw = readFile(rel);
    const text = stripCode(raw);
    for (const m of text.matchAll(/\[[^\]\n]*\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
      stats.links += 1;
      const isImage = m.index > 0 && text[m.index - 1] === '!';
      if (isImage) stats.images += 1;
      let target = m[1].replace(/^<|>$/g, '');
      if (/^(https?:|mailto:)/i.test(target)) continue;
      if (target.startsWith('#')) {
        if (!getAnchors(rel).has(decodeURIComponent(target.slice(1)).toLowerCase())) issues.push(`${rel}: missing local anchor ${target}`);
        else stats.anchors += 1;
        continue;
      }
      const [pathPart, anchor] = target.split('#');
      const decoded = decodeURIComponent(pathPart).split('?')[0];
      const resolved = path.posix.normalize(path.posix.join(path.posix.dirname(rel), decoded));
      if (resolved.startsWith('../') || resolved === '..' || path.posix.isAbsolute(resolved)) {
        issues.push(`${rel}: link escapes package root: ${target}`);
        continue;
      }
      if (resolved.startsWith('.github/assets/readme/') && /^README(?:\.en)?\.md$/.test(rel)) {
        if (!README_ART.has(resolved)) issues.push(`${rel}: unexpected GitHub README asset ${target}`);
        else if (!fs.existsSync(path.join(root, resolved))) issues.push(`${rel}: missing repository README art ${target}`);
        else stats.repoOnlyImages += 1;
        continue;
      }
      const existsAsFile = fileSet.has(resolved);
      const existsAsDirectory = !existsAsFile && files.some((f) => f.startsWith(`${resolved.replace(/\/$/, '')}/`));
      if (!existsAsFile && !existsAsDirectory) {
        issues.push(`${rel}: package-local link target missing: ${target}`);
        continue;
      }
      if (anchor && resolved.endsWith('.md') && existsAsFile) {
        if (!getAnchors(resolved).has(decodeURIComponent(anchor).toLowerCase())) issues.push(`${rel}: missing anchor in ${resolved}: #${anchor}`);
        else stats.anchors += 1;
      }
    }
  }
  return { ok: issues.length === 0, issues, stats };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = checkPackageDocs();
    if (!result.ok) {
      process.stderr.write(`package docs check failed, ${result.issues.length} issue(s):\n`);
      for (const issue of result.issues) process.stderr.write(`- ${issue}\n`);
      process.exitCode = 1;
    } else {
      process.stdout.write(`package docs check passed: ${result.stats.markdown} markdown, ${result.stats.links} links, ${result.stats.anchors} anchors, ${result.stats.images} images (${result.stats.repoOnlyImages} repository-only README images).\n`);
    }
  } catch (error) {
    process.stderr.write(`package docs check failed: ${error.message}\n`);
    process.exitCode = 1;
  }
}
