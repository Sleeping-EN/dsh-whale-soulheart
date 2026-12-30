import test from 'node:test';
import assert from 'node:assert/strict';
import {
  evaluateMaintenanceWindow, maintenanceStatusForVersion, groupVerifiedStableSeries,
} from '../src/core/dsh-version-policy.js';
import { buildHostCompatibility } from '../src/core/host-compatibility.js';

const windowRecords = [
  { version: '0.5.0', verification: 'verified', verifiedAt: '2025-01-01T00:00:00.000Z' },
  { version: '0.6.0', verification: 'verified', verifiedAt: '2025-03-01T00:00:00.000Z' },
  { version: '0.7.0', verification: 'verified', verifiedAt: '2025-12-05T00:00:00.000Z' },
];

test('Q620 R1: a record verified after the evaluation clock is excluded and cannot roll the window', () => {
  const dec4 = Date.parse('2025-12-04T00:00:00.000Z');
  const before = groupVerifiedStableSeries(windowRecords, { asOfMs: dec4 });
  assert.deepEqual(before.map((item) => item.series), ['0.5', '0.6']);
  const windowBefore = evaluateMaintenanceWindow(windowRecords, { now: dec4 });
  assert.deepEqual(windowBefore.maintained.map((item) => item.series), ['0.5', '0.6']);
  assert.equal(windowBefore.transitions.length, 0);
  assert.equal(windowBefore.exited.length, 0);
  assert.equal(windowBefore.verifiedStableSeriesCount, 2);
  assert.equal(maintenanceStatusForVersion(windowBefore, '0.5.0').status, 'maintained');

  // A millisecond before the third record: still only two series.
  const beforeByOneMs = evaluateMaintenanceWindow(windowRecords, { now: Date.parse('2025-12-04T23:59:59.999Z') });
  assert.deepEqual(beforeByOneMs.maintained.map((item) => item.series), ['0.5', '0.6']);

  // At the exact verification instant the third series becomes evidence and
  // pushes the oldest out with a 7-day transition.
  const dec5 = Date.parse('2025-12-05T00:00:00.000Z');
  const at = evaluateMaintenanceWindow(windowRecords, { now: dec5 });
  assert.deepEqual(at.maintained.map((item) => item.series), ['0.6', '0.7']);
  assert.equal(at.transitions.length, 1);
  assert.equal(at.transitions[0].series, '0.5');
  assert.equal(at.transitions[0].transitionUntil, '2025-12-12T00:00:00.000Z');
  assert.equal(maintenanceStatusForVersion(at, '0.5.0').status, 'transition');
  const after = evaluateMaintenanceWindow(windowRecords, { now: Date.parse('2025-12-12T00:00:00.000Z') });
  assert.equal(maintenanceStatusForVersion(after, '0.5.0').status, 'out-of-window');
});

const runtimeBase = { dshVersion: '0.4.0-rc.1', dshVersionSource: 'installation-manifest', platform: 'win32', arch: 'x64' };
const matrixBase = {
  schemaVersion: 1, asOfDate: '2026-12-30', policy: { maxStableSeries: 2, transitionDays: 7 },
  records: [{
    version: '0.4.0-rc.1', verification: 'verified', verifiedAt: '2026-12-30', soulheartVersions: ['4.17.0'],
    verifiedOn: { platform: 'win32', arch: 'x64', host: 'dsh', kind: 'web-not-desktop', profile: 'isolated qa' },
    evidence: ['docs/4.17/4.17.0-verification.md'], limitations: [],
  }],
};

test('Q620 R1: a Web verification never verifies an Electron Desktop runtime on the same OS and arch', () => {
  const web = buildHostCompatibility({ runtime: runtimeBase, packageVersion: '4.17.0', enginesDsh: '^0.4.0-rc.1', matrix: matrixBase });
  assert.equal(web.verification, 'verified');
  const desktop = buildHostCompatibility({
    runtime: { ...runtimeBase, electron: '38.0.0' },
    packageVersion: '4.17.0', enginesDsh: '^0.4.0-rc.1', matrix: matrixBase,
  });
  assert.equal(desktop.verification, 'pending');
  assert.equal(desktop.verificationReason, 'environment-not-covered');
  assert.equal(desktop.testedOn, null);
});

test('Q620 R1: a record without a Desktop/Web environment label cannot prove this runtime', () => {
  const noKind = {
    ...matrixBase,
    records: [{ ...matrixBase.records[0], verifiedOn: { platform: 'win32', arch: 'x64', host: 'dsh', profile: 'isolated qa' } }],
  };
  const web = buildHostCompatibility({ runtime: runtimeBase, packageVersion: '4.17.0', enginesDsh: '^0.4.0-rc.1', matrix: noKind });
  assert.equal(web.verification, 'pending', 'OS + arch without Web/Desktop label is not proof');
  assert.equal(web.verificationReason, 'environment-not-covered');
});

test('Q620 R1: a Desktop record verifies an Electron runtime only, not Web', () => {
  const desktopMatrix = {
    ...matrixBase,
    records: [{ ...matrixBase.records[0], verifiedOn: { platform: 'win32', arch: 'x64', host: 'dsh', kind: 'desktop-electron', profile: 'isolated desktop' } }],
  };
  const desktop = buildHostCompatibility({ runtime: { ...runtimeBase, electron: '38.0.0' }, packageVersion: '4.17.0', enginesDsh: '^0.4.0-rc.1', matrix: desktopMatrix });
  assert.equal(desktop.verification, 'verified');
  const web = buildHostCompatibility({ runtime: runtimeBase, packageVersion: '4.17.0', enginesDsh: '^0.4.0-rc.1', matrix: desktopMatrix });
  assert.equal(web.verification, 'pending');
});
