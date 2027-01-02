import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  classifyDshVersion, evaluateEnginesRange, groupVerifiedStableSeries, evaluateMaintenanceWindow, maintenanceStatusForVersion,
} from '../src/core/dsh-version-policy.js';
import { buildHostCompatibility } from '../src/core/host-compatibility.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const matrix = JSON.parse(fs.readFileSync(path.join(root, 'maintenance', 'dsh-compatibility-matrix.json'), 'utf8'));
const DAY = 24 * 60 * 60 * 1000;

const stableRecords = [
  { version: '0.5.0', verification: 'verified', verifiedAt: '2025-01-01T00:00:00.000Z' },
  { version: '0.5.1', verification: 'verified', verifiedAt: '2025-01-10T00:00:00.000Z' },
  { version: '0.6.0', verification: 'verified', verifiedAt: '2025-03-01T00:00:00.000Z' },
  { version: '0.7.0', verification: 'verified', verifiedAt: '2025-04-01T00:00:00.000Z' },
  { version: '0.7.1', verification: 'verified', verifiedAt: '2025-05-01T00:00:00.000Z' },
  { version: '0.8.0-rc.1', verification: 'verified', verifiedAt: '2024-12-01T00:00:00.000Z' },
];

test('Q620 policy: versions classify stable/prerelease and engines acceptance is separate', () => {
  assert.equal(classifyDshVersion('0.4.0-rc.1').prerelease, true);
  assert.equal(classifyDshVersion('0.4.0-rc.1').majorMinor, '0.4');
  assert.equal(classifyDshVersion('0.4.0').stable, true);
  assert.equal(classifyDshVersion('not-a-version').ok, false);
  assert.equal(classifyDshVersion('').ok, false);
  assert.equal(evaluateEnginesRange('^0.4.0-rc.1', '0.3.0-rc.5').accepted, false);
  assert.equal(evaluateEnginesRange('^0.4.0-rc.1', '0.4.0-rc.1').accepted, true);
  assert.equal(evaluateEnginesRange('^0.4.0-rc.1', '0.4.0-rc.2').accepted, true);
  assert.equal(evaluateEnginesRange('', '0.4.0').accepted, null);
});

test('Q620 policy: dense patches do not take a new slot and pre-releases are separate', () => {
  const series = groupVerifiedStableSeries(stableRecords);
  assert.deepEqual(series.map((entry) => entry.series), ['0.5', '0.6', '0.7']);
  assert.deepEqual(series.find((entry) => entry.series === '0.7').versions, ['0.7.0', '0.7.1']);
  const windowResult = evaluateMaintenanceWindow(stableRecords, { now: Date.parse('2025-05-15T00:00:00.000Z') });
  assert.deepEqual(windowResult.maintained.map((entry) => entry.series), ['0.6', '0.7']);
  assert.equal(windowResult.verifiedStableSeriesCount, 3);
  assert.equal(maintenanceStatusForVersion(windowResult, '0.8.0-rc.1').status, 'prerelease-reference');
  assert.equal(maintenanceStatusForVersion(windowResult, '0.7.1').status, 'maintained');
});

test('Q620 policy: an exited series has a 7-day transition with an exact boundary', () => {
  const exitAt = Date.parse('2025-04-01T00:00:00.000Z');
  const before = evaluateMaintenanceWindow(stableRecords, { now: exitAt + (7 * DAY) - 1 });
  assert.equal(maintenanceStatusForVersion(before, '0.5.1').status, 'transition');
  assert.equal(before.transitions[0].series, '0.5');
  assert.equal(before.transitions[0].transitionUntil, '2025-04-08T00:00:00.000Z');
  const exact = evaluateMaintenanceWindow(stableRecords, { now: exitAt + 7 * DAY });
  assert.equal(maintenanceStatusForVersion(exact, '0.5.1').status, 'out-of-window');
  assert.equal(exact.transitions.length, 0);
  assert.equal(exact.exited.some((entry) => entry.series === '0.5'), true);
});

test('Q620 policy: no calendar eviction without a newly verified stable series', () => {
  const later = evaluateMaintenanceWindow(stableRecords, { now: Date.parse('2027-01-01T00:00:00.000Z') });
  assert.deepEqual(later.maintained.map((entry) => entry.series), ['0.6', '0.7']);
  assert.equal(maintenanceStatusForVersion(later, '0.6.0').status, 'maintained');
  assert.equal(maintenanceStatusForVersion(later, '0.7.1').status, 'maintained');
  const fewer = evaluateMaintenanceWindow(stableRecords.slice(0, 1), { now: Date.parse('2027-01-01T00:00:00.000Z') });
  assert.deepEqual(fewer.maintained.map((entry) => entry.series), ['0.5'], 'fewer than two qualified series leaves the window short, never backfilled');
  const none = evaluateMaintenanceWindow([], { now: Date.parse('2027-01-01T00:00:00.000Z') });
  assert.equal(none.verifiedStableSeriesCount, 0);
  assert.equal(none.note, 'no-verified-stable-series');
});

test('Q639 compatibility: unknown host version never claims verified or latest', () => {
  const compat = buildHostCompatibility({
    runtime: { dshVersion: null, dshVersionSource: null, platform: 'win32', arch: 'x64' },
    packageVersion: '4.17.0', enginesDsh: '^0.4.0-rc.1', matrix, now: Date.parse('2026-12-30T00:00:00.000Z'),
  });
  assert.equal(compat.detected.known, false);
  assert.equal(compat.verification, 'unknown');
  assert.equal(compat.maintenance, 'unknown');
  assert.equal(compat.nextStep.code, 'detect-host-version');
  assert.equal(JSON.stringify(compat).includes('最新'), false);
});

test('Q639 compatibility: declared out-of-range is incompatible; R1 records give partial coverage', () => {
  const old = buildHostCompatibility({
    runtime: { dshVersion: '0.3.0-rc.5', dshVersionSource: 'installation-manifest', platform: 'win32', arch: 'x64' },
    packageVersion: '4.17.0', enginesDsh: '^0.4.0-rc.1', matrix,
  });
  assert.equal(old.verification, 'incompatible');
  assert.equal(old.engines.accepted, false);
  assert.equal(old.nextStep.code, 'host-exemption-or-older-version');
  const rc1 = buildHostCompatibility({
    runtime: { dshVersion: '0.4.0-rc.1', dshVersionSource: 'installation-manifest', platform: 'win32', arch: 'x64' },
    packageVersion: '4.17.0', enginesDsh: '^0.4.0-rc.1', matrix,
  });
  assert.equal(rc1.verification, 'partial', 'R1 records cover only the isolated Web/CLI subset');
  assert.equal(rc1.maintenance, 'prerelease-reference');
  assert.ok(rc1.testedOn.soulheartVersions.includes('4.17.0'));
  assert.ok(rc1.testedOn.limitations.length > 0);
  assert.equal(rc1.nextStep.code, 'read-verification-limitations');
  assert.equal(rc1.verifiedStableSeriesCount, 0);
  const rc2 = buildHostCompatibility({
    runtime: { dshVersion: '0.4.0-rc.2', dshVersionSource: 'installation-manifest', platform: 'win32', arch: 'x64' },
    packageVersion: '4.17.0', enginesDsh: '^0.4.0-rc.1', matrix,
  });
  assert.equal(rc2.verification, 'partial');
  assert.equal(rc2.testedOn.kind, 'web-not-desktop');
  // A 4.16.1 verification record still never verifies 4.17.0.
  const only4161 = {
    schemaVersion: 1, asOfDate: '2026-12-30', policy: { maxStableSeries: 2, transitionDays: 7 },
    records: [{
      version: '0.4.0-rc.1', verification: 'verified', soulheartVersions: ['4.16.1'], verifiedAt: '2026-12-30',
      verifiedOn: { platform: 'win32', arch: 'x64', host: 'dsh', kind: 'web-not-desktop' },
    }],
  };
  const pending = buildHostCompatibility({
    runtime: { dshVersion: '0.4.0-rc.1', dshVersionSource: 'installation-manifest', platform: 'win32', arch: 'x64' },
    packageVersion: '4.17.0', enginesDsh: '^0.4.0-rc.1', matrix: only4161,
  });
  assert.equal(pending.verification, 'pending', 'a 4.16.1 record is not a 4.17.0 verification');
  assert.equal(pending.testedOn, null);
  assert.equal(pending.nextStep.code, 'isolated-verification-required');
});

test('Q639 compatibility: exact version + platform + release matching yields verified/partial, missing matrix is unknown', () => {
  const synthetic = {
    schemaVersion: 1, asOfDate: '2026-12-30', policy: { maxStableSeries: 2, transitionDays: 7 },
    records: [
      { version: '0.4.0-rc.1', verification: 'verified', verifiedAt: '2026-12-30', soulheartVersions: ['4.17.0'],
        verifiedOn: { platform: 'win32', arch: 'x64', host: 'dsh', kind: 'web-not-desktop', profile: 'isolated' },
        evidence: ['docs/4.17/4.17.0-verification.md'], limitations: ['Desktop not verified'] },
    ],
  };
  const verified = buildHostCompatibility({
    runtime: { dshVersion: '0.4.0-rc.1', platform: 'win32', arch: 'x64' },
    packageVersion: '4.17.0', enginesDsh: '^0.4.0-rc.1', matrix: synthetic,
  });
  assert.equal(verified.verification, 'verified');
  assert.equal(verified.testedOn.date, '2026-12-30');
  assert.deepEqual(verified.testedOn.limitations, ['Desktop not verified']);
  const linux = buildHostCompatibility({
    runtime: { dshVersion: '0.4.0-rc.1', platform: 'linux', arch: 'x64' },
    packageVersion: '4.17.0', enginesDsh: '^0.4.0-rc.1', matrix: synthetic,
  });
  assert.equal(linux.verification, 'pending');
  assert.equal(linux.verificationReason, 'environment-not-covered');
  const partial = buildHostCompatibility({
    runtime: { dshVersion: '0.4.0-rc.1', platform: 'win32', arch: 'x64' },
    packageVersion: '4.17.0', enginesDsh: '^0.4.0-rc.1',
    matrix: { ...synthetic, records: [{ ...synthetic.records[0], verification: 'partial' }] },
  });
  assert.equal(partial.verification, 'partial');
  const missing = buildHostCompatibility({
    runtime: { dshVersion: '0.4.0-rc.1', platform: 'win32', arch: 'x64' },
    packageVersion: '4.17.0', enginesDsh: '^0.4.0-rc.1', matrix: null, matrixError: 'metadata-not-found',
  });
  assert.equal(missing.verification, 'unknown');
  assert.equal(missing.nextStep.code, 'restore-compatibility-metadata');
});

test('Q638/Q639 committed matrix: rc.1 keeps the 4.16.1 record and adds a 4.17.0 partial record; rc.2 is partial for 4.17.0', () => {
  // The compatibility pointer (the matrix `candidate` field) follows the package version (5.1.0 released); the 4.20.0 released records stay in matrix.records.
  assert.equal(matrix.candidate.soulheartVersion, '5.1.0');
  assert.equal(matrix.candidate.enginesDsh, '^0.4.0-rc.1');
  const rc1Records = matrix.records.filter((record) => record.version === '0.4.0-rc.1');
  const rc1 = rc1Records.find((record) => record.soulheartVersions.includes('4.16.1'));
  const rc1New = rc1Records.find((record) => record.soulheartVersions.includes('4.17.0'));
  const rc2 = matrix.records.find((record) => record.version === '0.4.0-rc.2');
  assert.equal(rc1.verification, 'verified');
  assert.deepEqual(rc1.soulheartVersions, ['4.16.1']);
  assert.equal(rc1.verifiedOn.platform, 'win32');
  assert.equal(rc1New.verification, 'partial');
  assert.equal(rc1New.verifiedOn.platform, 'win32');
  assert.equal(rc1New.verifiedOn.kind, 'web-not-desktop');
  assert.ok(rc1New.limitations.length > 0);
  assert.equal(rc2.verification, 'partial');
  assert.deepEqual(rc2.soulheartVersions, ['4.17.0']);
  assert.equal(rc2.verifiedOn.kind, 'web-not-desktop');
  assert.equal(matrix.distTagsAtQuery.latest, '0.4.0-rc.2');
  assert.equal(classifyDshVersion(matrix.distTagsAtQuery.latest).prerelease, true);
});

test('4.19 released matrix: rc.1 and rc.2 carry partial 4.19.0 records; engines acceptance is not verification', () => {
  // The compatibility pointer (the matrix `candidate` field) follows the package version (5.1.0 released); the 4.20.0 released records stay in matrix.records.
  assert.equal(matrix.candidate.soulheartVersion, '5.1.0');
  assert.equal(matrix.candidate.status, 'released');
  for (const version of ['0.4.0-rc.1', '0.4.0-rc.2']) {
    const records = matrix.records.filter((record) => record.version === version
      && Array.isArray(record.soulheartVersions) && record.soulheartVersions.includes('4.19.0'));
    assert.equal(records.length, 1, `one committed 4.19.0 record for ${version}`);
    const record = records[0];
    assert.equal(record.verification, 'partial');
    assert.equal(record.channel, 'prerelease');
    assert.equal(record.verifiedOn.platform, 'win32');
    assert.equal(record.verifiedOn.arch, 'x64');
    assert.equal(record.verifiedOn.kind, 'web-not-desktop');
    assert.deepEqual(record.evidence, ['docs/4.19/4.19.0-verification.md']);
    assert.ok(record.limitations.length > 0);
  }
  for (const dshVersion of ['0.4.0-rc.1', '0.4.0-rc.2']) {
    const compat = buildHostCompatibility({
      runtime: { dshVersion, dshVersionSource: 'installation-manifest', platform: 'win32', arch: 'x64' },
      packageVersion: '4.19.0', enginesDsh: '^0.4.0-rc.1', matrix,
    });
    assert.equal(compat.engines.accepted, true, 'the declared range still accepts the prerelease');
    assert.equal(compat.verification, 'partial', 'range acceptance and a partial 4.19 record are not verified');
    assert.ok(compat.testedOn.soulheartVersions.includes('4.19.0'));
  }
  const only417 = {
    schemaVersion: 1, asOfDate: '2026-12-30', policy: { maxStableSeries: 2, transitionDays: 7 },
    records: [{
      version: '0.4.0-rc.1', verification: 'partial', soulheartVersions: ['4.17.0'], verifiedAt: '2026-12-30',
      verifiedOn: { platform: 'win32', arch: 'x64', host: 'dsh', kind: 'web-not-desktop' },
    }],
  };
  const pending = buildHostCompatibility({
    runtime: { dshVersion: '0.4.0-rc.1', dshVersionSource: 'installation-manifest', platform: 'win32', arch: 'x64' },
    packageVersion: '4.19.0', enginesDsh: '^0.4.0-rc.1', matrix: only417,
  });
  assert.equal(pending.verification, 'pending', 'a 4.17.0 record never verifies 4.19.0');
  assert.equal(pending.nextStep.code, 'isolated-verification-required');
});

test('4.20 released matrix: rc.1 and rc.2 carry partial 4.20.0 records and the released status is recorded', () => {
  // The compatibility pointer (the matrix `candidate` field) follows the package version (5.1.0 released); the 4.20.0 released records stay in matrix.records.
  assert.equal(matrix.candidate.soulheartVersion, '5.1.0');
  assert.equal(matrix.candidate.status, 'released');
  assert.equal(matrix.candidate.enginesDsh, '^0.4.0-rc.1');
  for (const version of ['0.4.0-rc.1', '0.4.0-rc.2']) {
    const records = matrix.records.filter((record) => record.version === version
      && Array.isArray(record.soulheartVersions) && record.soulheartVersions.includes('4.20.0'));
    assert.equal(records.length, 1, `one committed 4.20.0 record for ${version}`);
    const record = records[0];
    assert.equal(record.verification, 'partial');
    assert.equal(record.channel, 'prerelease');
    assert.equal(record.verifiedOn.platform, 'win32');
    assert.equal(record.verifiedOn.arch, 'x64');
    assert.equal(record.verifiedOn.kind, 'web-not-desktop');
    assert.deepEqual(record.evidence, ['docs/4.20/4.20.0-verification.md']);
    assert.ok(record.limitations.some((item) => /4\.20\.0/i.test(item)));
  }
  for (const dshVersion of ['0.4.0-rc.1', '0.4.0-rc.2']) {
    const compat = buildHostCompatibility({
      runtime: { dshVersion, dshVersionSource: 'installation-manifest', platform: 'win32', arch: 'x64' },
      packageVersion: '4.20.0', enginesDsh: '^0.4.0-rc.1', matrix,
    });
    assert.equal(compat.engines.accepted, true, 'the declared range still accepts the prerelease');
    assert.equal(compat.verification, 'partial', 'range acceptance and a partial candidate record are not verified');
    assert.ok(compat.testedOn.soulheartVersions.includes('4.20.0'));
  }
});

test('5.0.1 released matrix: rc.1 and rc.2 carry partial 5.0.1 records and the released status is recorded', () => {
  assert.equal(matrix.candidate.soulheartVersion, '5.1.0');
  assert.equal(matrix.candidate.status, 'released');
  assert.equal(matrix.candidate.enginesDsh, '^0.4.0-rc.1');
  for (const version of ['0.4.0-rc.1', '0.4.0-rc.2']) {
    const records = matrix.records.filter((record) => record.version === version
      && Array.isArray(record.soulheartVersions) && record.soulheartVersions.includes('5.0.1'));
    assert.equal(records.length, 1, `one committed 5.0.1 record for ${version}`);
    const record = records[0];
    assert.equal(record.verification, 'partial');
    assert.equal(record.channel, 'prerelease');
    assert.equal(record.verifiedOn.platform, 'win32');
    assert.equal(record.verifiedOn.arch, 'x64');
    assert.equal(record.verifiedOn.kind, 'web-not-desktop');
    assert.deepEqual(record.evidence, ['docs/5.0/5.0.1-verification.md']);
    assert.ok(record.limitations.length > 0);
  }
  for (const dshVersion of ['0.4.0-rc.1', '0.4.0-rc.2']) {
    const compat = buildHostCompatibility({
      runtime: { dshVersion, dshVersionSource: 'installation-manifest', platform: 'win32', arch: 'x64' },
      packageVersion: '5.0.1', enginesDsh: '^0.4.0-rc.1', matrix,
    });
    assert.equal(compat.engines.accepted, true, 'the declared range still accepts the prerelease');
    assert.equal(compat.verification, 'partial', 'range acceptance and a partial 5.0.1 record are not verified');
    assert.ok(compat.testedOn.soulheartVersions.includes('5.0.1'));
  }
});

test('5.1.0 released matrix: only rc.2 carries a partial 5.1.0 record; rc.1 verification is not inherited', () => {
  assert.equal(matrix.candidate.soulheartVersion, '5.1.0');
  assert.equal(matrix.candidate.status, 'released');
  assert.equal(matrix.candidate.enginesDsh, '^0.4.0-rc.1');
  const rc2Records = matrix.records.filter((record) => record.version === '0.4.0-rc.2'
    && Array.isArray(record.soulheartVersions) && record.soulheartVersions.includes('5.1.0'));
  assert.equal(rc2Records.length, 1, 'one committed 5.1.0 record for rc.2');
  const rc2 = rc2Records[0];
  assert.equal(rc2.verification, 'partial');
  assert.equal(rc2.channel, 'prerelease');
  assert.equal(rc2.verifiedOn.platform, 'win32');
  assert.equal(rc2.verifiedOn.arch, 'x64');
  assert.equal(rc2.verifiedOn.kind, 'web-not-desktop');
  assert.deepEqual(rc2.evidence, ['docs/5.1/5.1.0-verification.md']);
  assert.ok(rc2.limitations.length > 0);

  const rc1Records = matrix.records.filter((record) => record.version === '0.4.0-rc.1'
    && Array.isArray(record.soulheartVersions) && record.soulheartVersions.includes('5.1.0'));
  assert.equal(rc1Records.length, 0, 'rc.1 is not verified for the final 5.1.0 and must not inherit R1 smoke evidence');

  const rc2Compat = buildHostCompatibility({
    runtime: { dshVersion: '0.4.0-rc.2', dshVersionSource: 'installation-manifest', platform: 'win32', arch: 'x64' },
    packageVersion: '5.1.0', enginesDsh: '^0.4.0-rc.1', matrix,
  });
  assert.equal(rc2Compat.engines.accepted, true);
  assert.equal(rc2Compat.verification, 'partial');
  assert.ok(rc2Compat.testedOn.soulheartVersions.includes('5.1.0'));

  const rc1Compat = buildHostCompatibility({
    runtime: { dshVersion: '0.4.0-rc.1', dshVersionSource: 'installation-manifest', platform: 'win32', arch: 'x64' },
    packageVersion: '5.1.0', enginesDsh: '^0.4.0-rc.1', matrix,
  });
  assert.equal(rc1Compat.engines.accepted, true, 'range acceptance is not verification');
  assert.equal(rc1Compat.verification, 'pending', 'rc.1 has no 5.1.0 record and must ask for isolated verification');
  assert.equal(rc1Compat.nextStep.code, 'isolated-verification-required');
});
