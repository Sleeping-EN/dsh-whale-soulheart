import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

// R2 targeted-repair contracts. These are durable source-level guards plus a few
// vm-loaded pure helpers. Real DSH/Edge/Host behaviour remains covered by the
// isolated QA evidence recorded outside the package.
const ROOT = path.resolve(import.meta.dirname, '..');
const PARTS = path.join(ROOT, 'src', 'client', 'parts');
const readPart = (name) => fs.readFileSync(path.join(PARTS, name), 'utf8');
const legacy = readPart('010-legacy-core.js');
const style = readPart('100-sh51-style.js');
const dataPart = readPart('110-sh51-data.js');
const hero = readPart('120-sh51-hero.js');
const quickAuth = readPart('150-sh51-quick-auth.js');
const quiet = readPart('170-sh51-quiet.js');
const root = readPart('999-sh51-root.js');

function sliceBetween(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  assert.notEqual(start, -1, `missing start marker: ${startMarker}`);
  const end = source.indexOf(endMarker, start + startMarker.length);
  assert.notEqual(end, -1, `missing end marker: ${endMarker}`);
  return source.slice(start, end);
}

function expectInOrder(source, tokens, label) {
  let last = -1;
  for (const token of tokens) {
    const index = source.indexOf(token, last + 1);
    assert.ok(index > last, `${label}: expected ${token} after the previous marker`);
    last = index;
  }
}

// The QuickAuth pure helpers are a self-contained function fragment, so the
// real implementation can be exercised without a React renderer. This mirrors
// the pattern used by tests/r2-d1-continuity-ui.test.mjs.
function loadQuickAuth() {
  const names = [
    'SH51_QA_READBACK_BOUND_MS', 'Sh51QaReadbackRule', 'Sh51QaRuleMatchesRecord',
    'Sh51QaApplyKey', 'Sh51QaApplyPut', 'Sh51QaApplyDrop', 'Sh51QaApplyPhase',
  ];
  const wrapped = `(function(){\n${quickAuth}\nreturn { ${names.join(', ')} };\n})()`;
  return vm.runInNewContext(wrapped, { console }, { filename: '150-sh51-quick-auth.js' });
}

// The Quiet card builders only depend on the real 100/110/170 parts; load them
// together in one vm context (same approach as the Quiet centre self-test).
function loadQuiet() {
  const h = (type, props, ...children) => ({
    type, props: props || {}, children: children.flat(Infinity).filter((child) => child !== null && child !== undefined && child !== false),
  });
  const React = {
    createElement: h,
    Fragment: 'Fragment',
    useState(initial) { return [typeof initial === 'function' ? initial() : initial, () => {}]; },
    useEffect() {},
    useRef(initial) { return { current: initial }; },
    useId() { return 'r2test'; },
    useCallback(fn) { return fn; },
    useMemo(fn) { return fn(); },
  };
  const sandbox = { React, h, console, setTimeout, clearTimeout, VERSION: undefined };
  const context = vm.createContext(sandbox);
  const bundle = [style, dataPart, quiet].join('\n');
  vm.runInContext(`${bundle}
globalThis.__r2Quiet = { Sh51QuietCardB, Sh51QuietCardG, Sh51QuietCardGContact, Sh51QuietCardAutonomy, Sh51QuietCardGuide, Sh51QuietSourceCard };`, context, { filename: 'r2-quiet-bundle.js' });
  return sandbox.__r2Quiet;
}

function textOf(node) {
  if (node === null || node === undefined || node === false) return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join(' ');
  return textOf(node.children);
}

function findAll(node, predicate, output = []) {
  if (!node || typeof node !== 'object') return output;
  if (Array.isArray(node)) {
    for (const child of node) findAll(child, predicate, output);
    return output;
  }
  if (predicate(node)) output.push(node);
  for (const child of node.children || []) findAll(child, predicate, output);
  return output;
}

/* ------------------------------------------------------------------ QuickAuth */

test('R2 QuickAuth: authorization.apply keeps exactly one call site', () => {
  assert.equal((quickAuth.match(/'authorization\.apply'/g) || []).length, 1, 'authorization.apply is still the single apply RPC');
  assert.match(quickAuth, /callRef\.current\('authorization\.apply', \{ previewId: raw\.previewId, confirmationToken: raw\.confirmationToken, confirm: true \}\);/);
  // The only other way to write a rule is this preview; the R2 readback path
  // must not introduce a second apply/preview-and-apply helper.
  assert.doesNotMatch(quickAuth, /'authorization\.(batchApply|bulkApply|reapply|autoApply)'/);
});

test('R2 QuickAuth: save-and-leave waits for a bounded, fresh readback of the original target before closing', () => {
  assert.match(quickAuth, /const SH51_QA_READBACK_BOUND_MS = 20000;/);
  const success = sliceBetween(quickAuth, 'const handleSuccess = (result) => {', 'const handleKnownFailure = (code, detail) => {');
  assert.match(success, /const fromLeave = opts\.fromSaveAndLeave === true;/);

  const normal = sliceBetween(success, 'if (!fromLeave) {', '/* R2: "Save and leave" must observe');
  assert.match(normal, /refreshAfterSuccess\(\);/);
  assert.match(normal, /finishCaller\(\{ ok: true, stay: false \}\);/);
  assert.doesNotMatch(normal, /record\.status = 'unknown'|leaveGateRef\.current|leaveWaitRef\.current = true/);

  const leave = success.slice(success.indexOf('/* R2: "Save and leave" must observe'));
  const beforeGate = leave.slice(0, leave.indexOf('const gate = {'));
  assert.match(beforeGate, /record\.status = 'unknown';/);
  assert.match(beforeGate, /record\.oldView = rawViewRef\.current;/);
  assert.match(beforeGate, /record\.readbackIssue = '';/);
  assert.match(beforeGate, /if \(Sh51QaApplyRecord\(recordKey\) === record\) Sh51QaApplyPut\(record\);/);
  assert.doesNotMatch(beforeGate, /closeEditor\(|finishCaller\(\{ ok: true/, 'Host success alone never closes the drawer or resolves save-and-leave');

  expectInOrder(leave, [
    'leaveWaitRef.current = true;',
    'setLeaveWait(true);',
    'const gate = {',
    'leaveGateRef.current = gate;',
    "gateTimer = setTimeout(() => { gateTimer = null; gate.settle('timeout'); }, SH51_QA_READBACK_BOUND_MS);",
    'refreshAfterSuccess();',
  ], 'the readback gate is installed before the fresh view is requested');

  const gate = sliceBetween(leave, 'const gate = {', 'leaveGateRef.current = gate;');
  const matchBranch = sliceBetween(gate, "if (kind === 'match') {", 'const safeKind = kind ||');
  assert.match(matchBranch, /if \(Sh51QaApplyRecord\(recordKey\) === record\) Sh51QaApplyDrop\(recordKey\);/);
  assert.match(matchBranch, /if \(uiAlive\(\)\) closeEditor\(false\);/);
  assert.match(matchBranch, /finishCaller\(\{ ok: true, stay: false \}\);/);

  // A readback is only accepted when it comes from a new view (not the view
  // captured before apply), both for the save-and-leave gate and the ledger.
  assert.match(quickAuth, /if \(pending\.oldView && currentView === pending\.oldView\) return;\s*\n\s*const rule = Sh51QaReadbackRule\(currentView, pending\);/);
  assert.match(quickAuth, /if \(record\.oldView && currentView === record\.oldView\) continue;\s*\n\s*const rule = Sh51QaReadbackRule\(currentView, \{/);

  const saveLeave = sliceBetween(quickAuth, 'async function saveAndLeave() {', 'void data;');
  const afterApply = saveLeave.slice(saveLeave.indexOf('const outcome = await runApply({ fromSaveAndLeave: true });'));
  assert.match(afterApply, /if \(outcome && outcome\.ok === true\) \{\s*\n\s*markCleanForLeave\(\);\s*\n\s*return \{ ok: true \};/);
  assert.doesNotMatch(afterApply, /closeEditor\(/, 'save-and-leave itself no longer closes before the readback confirms');

  // While the gate is active the drawer cannot close or discard, so the pending
  // prompt and Recheck entry stay visible.
  assert.match(quickAuth, /if \(!opts\.force && \(Sh51QaApplyPhase\(identityRef\.current\) === 'inflight' \|\| leaveGateActive\(\)\)\) return false;/);
  assert.match(quickAuth, /\/\* R1: an apply that has been sent cannot be discarded\. \*\/\s*\n\s*if \(Sh51QaApplyPhase\(identityRef\.current\) === 'inflight' \|\| leaveGateActive\(\)\) return false;/);
});

test('R2 QuickAuth: failed, mismatched or timed-out readback stays pending and never replays or closes', () => {
  const success = sliceBetween(quickAuth, 'const handleSuccess = (result) => {', 'const handleKnownFailure = (code, detail) => {');
  const leave = success.slice(success.indexOf('/* R2: "Save and leave" must observe'));
  const gate = sliceBetween(leave, 'const gate = {', 'leaveGateRef.current = gate;');

  assert.match(gate, /if \(kind === 'match'\) \{/);
  assert.equal((gate.match(/closeEditor\(/g) || []).length, 1, 'only the matching readback closes the drawer');
  assert.ok(gate.indexOf('closeEditor(false)') < gate.indexOf('const safeKind = kind'), 'closing happens only in the match branch');
  assert.ok(gate.indexOf('Sh51QaApplyDrop(recordKey)') < gate.indexOf('const safeKind = kind'), 'the pending ledger record is dropped only on a match');

  const failure = gate.slice(gate.indexOf('const safeKind = kind ||'));
  assert.match(failure, /record\.readbackIssue = safeKind;/);
  assert.match(failure, /finishCaller\(\{ ok: false, stay: true, pending: true, readbackIssue: safeKind, reason: pendingReason\(\) \}\);/);
  assert.doesNotMatch(failure, /closeEditor\(|finishCaller\(\{ ok: true|Sh51QaApplyDrop\(/);

  // A late Host success after the apply bound must not close or resolve ok.
  const late = sliceBetween(success, 'if (callerDone) {', 'if (!sameDraft) {');
  assert.match(late, /markLeaveIssue\('late'\);/);
  assert.match(late, /refreshAfterSuccess\(\);/);
  assert.doesNotMatch(late, /closeEditor\(|finishCaller\(/);

  const unmounted = sliceBetween(success, 'if (!uiAlive()) {', 'if (callerDone) {');
  assert.match(unmounted, /finishCaller\(\{ ok: false, stay: true, pending: true, readbackIssue: 'unmounted', reason: pendingReason\(\) \}\);/);
  assert.doesNotMatch(unmounted, /closeEditor\(|finishCaller\(\{ ok: true/);
  const draftChanged = sliceBetween(success, 'if (!sameDraft) {', 'if (timer) { clearTimeout(timer); timer = null; }');
  assert.match(draftChanged, /finishCaller\(\{ ok: false, stay: true, pending: true, readbackIssue: 'draft-changed', reason: pendingReason\(\) \}\);/);
  assert.doesNotMatch(draftChanged, /closeEditor\(|finishCaller\(\{ ok: true/);

  // User-facing copy keeps the pending/readback/timeout failure explicit and
  // points at Recheck (not at an automatic retry).
  assert.match(quickAuth, /已提交（Host 已确认），但回读超时；结果待核对，离开不会撤销。请点击「重新核对」只重新读取授权状态；不会重复提交，也不会自动离开。/);
  assert.match(quickAuth, /已应用（服务端确认），但回读失败；请重新读取授权状态核对。可在当前抽屉点击「重新核对」。不会重复提交，也不会自动离开。/);
  assert.match(quickAuth, /服务端返回应用成功，但回读未看到匹配规则/);
  assert.match(quickAuth, /不会自动重试，也不会自动离开/);

  // A second apply cannot start while the gate is active or while the ledger
  // still treats the operation as unknown.
  assert.match(quickAuth, /if \(leaveGateActive\(\)\) return Promise\.resolve\(\{ ok: false, stay: true, pending: true, readbackWaiting: true/);
  const runApply = sliceBetween(quickAuth, 'function runApply(options) {', 'const raw = previewNow.raw;');
  assert.match(runApply, /if \(leaveGateActive\(\)\) return Promise\.resolve/);
  assert.match(runApply, /if \(phaseNow === 'inflight'\) return Promise\.resolve\(\{ ok: false, stay: true, submitting: true/);
  assert.match(quickAuth, /if \(existing && existing\.effective === 'unknown'\) return Promise\.resolve\(\{ ok: false, stay: true, pending: true/);

  // save-and-leave reports pending on every non-ok outcome and never returns ok
  // or closes except through the gate's match branch.
  const saveLeave = sliceBetween(quickAuth, 'async function saveAndLeave() {', 'void data;');
  const afterApply = saveLeave.slice(saveLeave.indexOf('const outcome = await runApply({ fromSaveAndLeave: true });'));
  assert.match(afterApply, /const pendingNow = !!\(outcome && outcome\.pending\);/);
  assert.match(afterApply, /\.\.\.\(pendingNow \? \{ pending: true \} : \{\}\),/);
  assert.match(afterApply, /\.\.\.\(pendingNow \? \{\s*\n\s*message: L\('回读尚未确认；结果待核对，离开不会撤销。/);
  assert.match(afterApply, /return \{\s*\n\s*ok: false, stay: true,/);
});

test('R2 QuickAuth: failed readback keeps a visible, read-only Recheck entry that only reloads authorization state', () => {
  assert.match(quickAuth, /const readbackIssueRecord = identityRecords\.find\(\(record\) => record\.effective === 'unknown' && record\.readbackIssue\) \|\| null;/);
  assert.match(quickAuth, /const readbackIssue = readbackIssueRecord \? String\(readbackIssueRecord\.readbackIssue\) : '';/);
  assert.match(quickAuth, /readbackIssue, identityPhase, identityRecords, previewPendingRecord, ledgerTick,/);
  assert.match(quickAuth, /refreshAuth, recheckAuth, goModule, needTarget,/);
  assert.match(quickAuth, /const identityPhase = identity \? Sh51QaApplyPhase\(identity\) : '';/);
  assert.match(quickAuth, /const pendingVerification = identityPhase === 'pending';/);
  // reloadRef is the read-only authorization reload supplied by the 110 hook,
  // never the apply path.
  assert.match(quickAuth, /const reloadFn = typeof reloadAuth === 'function' \? reloadAuth : \(wrappedAuth && typeof auth\.reload === 'function' \? auth\.reload : null\);/);
  assert.match(quickAuth, /reloadRef\.current = reloadFn;/);

  const recheck = sliceBetween(quickAuth, 'function recheckAuth() {', 'function onOverlayKeyDown(event) {');
  assert.equal((recheck.match(/reloadRef\.current/g) || []).length, 1, 'Recheck uses the read-only reload');
  assert.match(recheck, /const result = reload\(\);/);
  const recheckCode = recheck.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(recheckCode, /callRef\.current|authorization\.apply|runApply|runPreview|saveAndLeave/, 'Recheck never invokes a write or preview path');
  assert.match(recheck, /if \(busyRef\.current \|\| leaveGateActive\(\)\) return;/);
  assert.match(recheck, /if \(Sh51QaApplyPhase\(identityRef\.current\) === 'inflight'\) return;/);

  // R2: every pending outcome (readback failure/mismatch/timeout, apply timeout,
  // unknown transport) gets the read-only Recheck entry once a readback wait is
  // not in progress. The copy above points at "重新核对" on all pending paths.
  const entry = sliceBetween(quickAuth, '(ctrl.pendingVerification && !ctrl.readbackWaiting)', ": null,\n        h('div', { className: 'sh51-qa-drawer-body' }");
  assert.match(entry, /className: 'sh51-qa-recheck', role: 'group', 'aria-label': L\('回读核对', 'Readback verification'\)/);
  assert.match(entry, /h\(Sh51Button, \{ size: 'sm', variant: 'secondary', icon: 'refresh', disabled: ctrl\.busy \|\| ctrl\.submitting \|\| ctrl\.readbackWaiting, onClick: ctrl\.recheckAuth \}, L\('重新核对', 'Recheck'\)\)/);
  assert.match(entry, /只重新读取授权状态，不会重复提交，也不会自动离开。/);
  assert.doesNotMatch(entry, /variant: 'primary'/, 'Recheck is a secondary action, not the primary submit');
  assert.match(quickAuth, /\.sh51-qa-recheck\{/);
  assert.match(quickAuth, /\.sh51-qa-recheck-hint\{/);
});

test('R2 QuickAuth ledger (dynamic): a failed readback stays pending and only a fresh matching view resolves it', () => {
  const lib = loadQuickAuth();
  assert.equal(lib.SH51_QA_READBACK_BOUND_MS, 20000);

  const key = lib.Sh51QaApplyKey('fish-a', 'proactive', null);
  const record = {
    key, identity: 'fish-a', operation: 'proactive', mode: 'absolute', channelKey: null,
    expiresAtUtcMs: null, status: 'unknown', boundAt: 0, readbackIssue: 'failed',
  };
  lib.Sh51QaApplyPut(record);
  assert.equal(lib.Sh51QaApplyPhase('fish-a'), 'pending', 'a Host-confirmed write whose readback failed stays pending');

  const pending = { operation: 'proactive', mode: 'absolute', channelKey: null, expiresAtUtcMs: null };
  const staleView = { rules: [{ operation: 'proactive', mode: 'absolute', revokedAt: 123 }] };
  assert.equal(lib.Sh51QaReadbackRule(staleView, pending), null, 'a revoked rule is not a readback match');
  assert.equal(lib.Sh51QaRuleMatchesRecord({ target: { individualId: 'fish-a' }, rules: staleView.rules }, record), false);
  assert.equal(lib.Sh51QaApplyPhase('fish-a'), 'pending', 'a failed/mismatched readback does not clear the pending result');

  const otherChannel = { rules: [{ operation: 'proactive', mode: 'absolute', channelKey: 'ws|sess' }] };
  assert.equal(lib.Sh51QaReadbackRule(otherChannel, pending), null, 'a channel-scoped rule is not an individual-level match');

  const view = { target: { individualId: 'fish-a' }, rules: [{ operation: 'proactive', mode: 'absolute', status: 'active' }] };
  const rule = lib.Sh51QaReadbackRule(view, pending);
  assert.equal(rule && rule.status, 'active');
  assert.equal(lib.Sh51QaRuleMatchesRecord(view, record), true, 'only the same target identity matches');
  assert.equal(lib.Sh51QaRuleMatchesRecord({ ...view, target: { individualId: 'fish-b' } }, record), false);
  assert.equal(lib.Sh51QaRuleMatchesRecord({ ...view, selectionRequired: true }, record), false);
  assert.equal(lib.Sh51QaApplyPhase('fish-a'), 'pending', 'readback alone does not rewrite the ledger');
  lib.Sh51QaApplyDrop(key);
  assert.equal(lib.Sh51QaApplyPhase('fish-a'), '', 'the pending phase clears once the matched readback drops the record');
});

/* ----------------------------------------------------------------------- root */

test('R2 root: guard save-and-leave clears the guard and navigates only when result.ok === true', () => {
  const saveLeave = sliceBetween(root, 'const guardSaveAndLeave = async () => {', 'const guardPendingLeave = () => {');
  assert.match(saveLeave, /const result = await guard\.saveAndLeave\(\);/);
  assert.match(saveLeave, /setGuardBusy\(true\); setGuardError\(''\);/);
  assert.match(saveLeave, /\} finally \{ setGuardBusy\(false\); \}/);

  const okBranch = sliceBetween(saveLeave, 'if (result && result.ok === true) {', '} else {');
  expectInOrder(okBranch, ['guardRef.current = null;', 'setGuardModal(null);', 'if (pending?.action) {', 'const outcome = pending.action();'], 'only the ok branch clears the guard and runs the original navigation');

  const notOk = sliceBetween(saveLeave, '} else {', '} catch (err) {');
  assert.doesNotMatch(notOk, /pending\.action\(/, 'a non-ok result never performs the original navigation');
  assert.doesNotMatch(notOk, /guardRef\.current = null/, 'a pending guard stays registered so the drawer prompt and Recheck remain reachable');
  assert.match(notOk, /setGuardModal\(null\);/);
  assert.match(notOk, /if \(result && result\.pending\) \{/);
  assert.match(notOk, /setGuardError\(''\);/);
  assert.match(notOk, /kind: 'warn'/);
  assert.match(notOk, /\(result\.message \|\| result\.reason\)/);
  assert.match(notOk, /回读尚未确认；结果待核对，离开不会撤销。请留在当前抽屉重新核对；不会自动重发或自动离开。/);

  const catchBranch = sliceBetween(saveLeave, '} catch (err) {', '} finally { setGuardBusy(false); }');
  assert.match(catchBranch, /setGuardError\(sh51ErrorText\(err,/);
  assert.doesNotMatch(catchBranch, /pending\.action\(|guardRef\.current = null/);

  assert.equal((saveLeave.match(/pending\.action\(/g) || []).length, 1, 'save-and-leave has one navigation call, in the ok===true branch');
  assert.equal((saveLeave.match(/guardRef\.current = null/g) || []).length, 1, 'the guard is cleared only once, in the ok===true branch');
  assert.doesNotMatch(root, /authorization\.apply/, 'root never submits an authorization write itself');
});

test('R2 root: verifying blocks other guarded actions and only explicit "leave anyway" discards and navigates', () => {
  assert.match(root, /const \[guardBusy, setGuardBusy\] = React\.useState\(false\)/);
  const request = sliceBetween(root, 'const requestAction = React.useCallback((action) => {', 'const registerEditorGuard');
  expectInOrder(request, [
    'if (guardBusy) {',
    "setToast({ kind: 'info', text: L('正在保存并核对结果，请稍候。'",
    'return false;',
    'const guard = guardRef.current;',
    "const phase = sh51GuardPhase(guard);",
  ], 'other guarded actions are blocked while save-and-leave verifies');
  assert.match(request, /\}, \[L, guardBusy\]\);/);

  const leave = sliceBetween(root, 'const guardPendingLeave = () => {', 'const handleRefresh = async () => {');
  expectInOrder(leave, [
    'if (guardBusy) return;',
    "if (sh51GuardPhase(guard) === 'submitting') {",
    "try { if (guard && typeof guard.discard === 'function') guard.discard(); }",
    'guardRef.current = null;',
    'if (pending?.action) {',
    'const result = pending.action();',
  ], 'explicit leave discards, clears the guard, then navigates once');
  assert.doesNotMatch(leave, /saveAndLeave\(|authorization\.apply/, 'leaving explicitly never resubmits');

  assert.match(root, /title: guardBusy\s*\n\s*\? L\('正在保存并核对结果…', 'Saving and verifying…'\)/);
  assert.match(root, /正在提交并按原目标回读确认；不会自动重发，也不会自动离开。/);
  assert.match(root, /h\(Sh51Button, \{ variant: 'primary', disabled: guardBusy, onClick: guardContinue \}, L\('留在这里核对', 'Stay and verify'\)\)/);
  assert.match(root, /h\(Sh51Button, \{ variant: 'quiet', disabled: guardBusy, onClick: guardPendingLeave \}, L\('仍然离开', 'Leave anyway'\)\)/);
  assert.match(root, /h\(Sh51Button, \{ variant: 'primary', disabled: guardBusy, onClick: guardSaveAndLeave \}, guardBusy \? L\('正在核对…', 'Checking…'\) : L\('保存并离开', 'Save and leave'\)\)/);
});

test('R2 root: Esc during verifying cannot dismiss the progress modal through a stale busy closure', () => {
  assert.match(root, /const guardBusyRef = React\.useRef\(false\);\s*\n\s*guardBusyRef\.current = guardBusy;/);
  assert.match(root, /const guardContinue = \(\) => \{ if \(!guardBusyRef\.current\) \{ setGuardModal\(null\); setGuardError\(''\); \} \};/);
  // Sh51Modal registers its Escape listener once per open ([open]), so Escape calls
  // the onClose captured at open time. Root must read the live busy flag via the ref.
  const modal = sliceBetween(style, 'function Sh51Modal(', 'if (!open) return null;');
  assert.match(modal, /if \(event\.key === 'Escape'\) \{[\s\S]*?onClose\(\)/);
  assert.match(modal, /\}, \[open\]\);/);
});

test('R2 persistence boundary: R2 client changes add no browser storage, IndexedDB or cookies', () => {
  for (const [name, source] of [['120-sh51-hero', hero], ['150-sh51-quick-auth', quickAuth], ['170-sh51-quiet', quiet], ['999-sh51-root', root]]) {
    assert.doesNotMatch(source, /localStorage|sessionStorage|indexedDB|document\.cookie/, `${name} adds no browser persistence`);
  }
  // 010 keeps its pre-existing tab-scoped lifecycle drafts (sessionStorage) from
  // before R2; the new D1 read controller and ContinuityPanel region add none.
  const d1Region = sliceBetween(legacy, 'function createContinuityReadController(read) {', 'function guideLocalized(value, lang) {');
  assert.doesNotMatch(d1Region, /localStorage|sessionStorage|indexedDB|document\.cookie/);
  assert.match(quickAuth, /R1 in-memory apply ledger\. No private content and no persistence\./);
  assert.match(quickAuth, /SH51_QA_APPLY_LEDGER\.set\(record\.key, record\)/);
});

/* ------------------------------------------------------------------- management */

test('R2 management: visited tab panels stay mounted and only the current one is visible', () => {
  const open = sliceBetween(hero, 'function openManage(tab, intent) {', 'function openBindings()');
  assert.match(open, /openDialog\(\{ type: 'manage', tab: nextTab, intent: intent === 'add' \? 'add' : 'manage', visited: \[nextTab\] \}\);/);

  const change = sliceBetween(hero, 'function changeManageTab(tabId) {', 'function onManageTabKeyDown');
  expectInOrder(change, [
    'const visited = new Set(Array.isArray(current.visited) ? current.visited : []);',
    'visited.add(previous);',
    'visited.add(tabId);',
    'setDialog({ ...current, tab: tabId, visited: Array.from(visited) });',
  ], 'tab switching records both the previous and the next tab as visited');

  const modal = sliceBetween(hero, 'const renderManageModal = () => {', 'const renderModals = () => {');
  assert.match(modal, /const visitedTabs = new Set\(Array\.isArray\(dialog && dialog\.visited\) \? dialog\.visited : \[\]\);/);
  assert.match(modal, /visitedTabs\.add\(manageTab\);/);
  assert.match(modal, /const active = manageTab === tab\.id;/);
  assert.match(modal, /className: 'sh51-hero-tabpanel', role: 'tabpanel'/);
  assert.match(modal, /hidden: !active,/);
  assert.match(modal, /visitedTabs\.has\(tab\.id\) \? renderManagePanel\(tab\.id\) : null/, 'only visited tabs mount their legacy panel; unvisited tabs are not preloaded');

  const panel = sliceBetween(hero, 'const renderManagePanel = (tabId) => {', 'const renderManageModal = () => {');
  assert.match(panel, /h\(ConsoleViewManager, \{/);
  assert.match(panel, /h\(IndividualChannelSection, \{/);
  assert.match(panel, /h\(IndividualLifecycleSection, \{/);
  assert.match(hero, /\.sh51-hero-tabpanel\[hidden\]\{display:none!important\}/, 'hidden panels are removed from layout even if legacy CSS sets display');
});

test('R2 management: visited state lives only on the open dialog and tab switching performs no RPC', () => {
  assert.match(hero, /const \[dialog, setDialog\] = React\.useState\(null\)/);
  const close = sliceBetween(hero, 'function closeDialogNow() {', 'function requestCloseDialog() {');
  assert.match(close, /setDialog\(null\);/);
  assert.doesNotMatch(close, /visited/, 'closing drops the whole dialog, so visited tabs cannot leak to a reopen');

  const change = sliceBetween(hero, 'function changeManageTab(tabId) {', 'function onManageTabKeyDown');
  const modal = sliceBetween(hero, 'const renderManageModal = () => {', 'const renderModals = () => {');
  for (const [name, block] of [['changeManageTab', change], ['renderManageModal', modal]]) {
    assert.doesNotMatch(block, /callRef\.current\(|\.call\(|fetch\(|XMLHttpRequest/, `${name} issues no RPC`);
    assert.doesNotMatch(block, /localStorage|sessionStorage|indexedDB|document\.cookie/, `${name} writes no browser persistence`);
  }

  const rpcNames = [...hero.matchAll(/callRef\.current\('([^']+)'/g)].map((match) => match[1]);
  assert.deepEqual([...new Set(rpcNames)].sort(), [
    'console.avatarApply', 'console.avatarPreview', 'console.avatarReset', 'console.setIndividualDisplay', 'sessions.directory',
  ], 'R2 adds no RPC to the hero; these are the pre-existing reads/writes');
});

/* ------------------------------------------------------------------------ quiet */

test('R2 Quiet: group titles describe policy enablement and never claim current quiet', () => {
  const groupSpec = sliceBetween(quiet, 'const groupSpec = [', 'const renderGroups = groupSpec.map');
  assert.match(groupSpec, /zh: '策略已启用 \/ 已配置 \/ 当前有状态（不代表当前正在静默）'/);
  assert.match(groupSpec, /zh: '策略未启用 \/ 未配置 \/ 当前无活动状态'/);
  assert.match(groupSpec, /本组不代表当前正在静默/);
  assert.match(groupSpec, /本组不代表当前不静默/);
  assert.match(groupSpec, /当前实际是否静默只看每卡“当前是否静默”，仅来源明确返回当前命中时判定，否则未知、不推算。/);
  assert.match(groupSpec, /本组不代表当前正在静默/);
  assert.match(groupSpec, /未知不当作关闭，也不当作启用\/有状态/);
  assert.match(quiet, /const renderGroups = groupSpec\.map\(\(spec\) => \{/);
  assert.match(quiet, /title: L\(`\$\{spec\.zh\}（\$\{list\.length\}）`/);

  const summary = sliceBetween(quiet, 'function Sh51QuietSummary', 'function Sh51QuietSourceCard');
  assert.match(summary, /策略已启用\/已配置\/当前有状态 \$\{groups\.active\}/);
  assert.match(summary, /策略未启用\/未配置\/当前无活动状态 \$\{groups\.inactive\}/);
  assert.match(summary, /当前实际静默（仅来源明确返回当前命中时；不作推断）：/);
  assert.match(summary, /L\(`当前静默 \$\{current\.yes\}`/);
  assert.match(summary, /L\(`当前不静默 \$\{current\.no\}`/);
  assert.match(summary, /L\(`当前是否静默未知 \$\{current\.unknown\}`/);
  assert.match(summary, /L\(`不适用 \$\{current\.na\}`/);
  assert.match(summary, /'data-sh51-quiet-now-stats': '1'/);
  assert.match(summary, /分组只表示规则\/策略已启用、已配置或来源当前有状态，不代表当前正在静默；当前是否静默只看每卡“当前是否静默”，仅在来源明确返回当前命中字段时判定，否则显示未知。/);

  const loop = sliceBetween(summary, 'for (const card of cards) {', 'const snapshotTime =');
  assert.match(loop, /const currentKey = card\.currentActuallyQuiet === 'n\/a' \? 'na' : card\.currentActuallyQuiet;/);
  assert.match(loop, /if \(Object\.prototype\.hasOwnProperty\.call\(current, currentKey\)\) current\[currentKey\] \+= 1;/);
  assert.match(loop, /else current\.unknown \+= 1;/, 'an absent/unknown current verdict is counted as unknown, never as not quiet');
});

test('R2 Quiet: each card gets a visible current-actual row; other cards default to unknown, the guide is n/a', () => {
  const currentModel = sliceBetween(quiet, 'function Sh51QuietCurrentModel(lang, kind, textZh, textEn, detailZh, detailEn) {', 'function Sh51QuietCurrentUnknown');
  expectInOrder(currentModel, [
    'currentActuallyQuiet: kind,',
    'currentActuallyQuietText: Sh51QuietL(lang, textZh, textEn),',
    'currentActuallyQuietDetail: Sh51QuietL(lang, detailZh, detailEn),',
  ], 'the shared card model carries the current verdict as data, not markup');

  // 7 sources have no current-hit field → unknown; B/GContact/autonomy use the
  // explicit model; the guide is n/a. No other card may synthesize a verdict.
  assert.equal((quiet.match(/\.\.\.Sh51QuietCurrentUnknown\(lang/g) || []).length, 7);
  assert.equal((quiet.match(/\.\.\.currentModel,?/g) || []).length, 3);
  assert.equal((quiet.match(/lang, 'n\/a',/g) || []).length, 1);
  assert.match(quiet, /function Sh51QuietCurrentUnknown\(lang, detailZh, detailEn\) \{\s*\n\s*return Sh51QuietCurrentModel\(\s*\n\s*lang, 'unknown',\s*\n\s*'未知（来源未提供当前命中\/不作推断）', 'Unknown \(the source provides no current-hit field; nothing is derived\)',/);

  const card = sliceBetween(quiet, 'function Sh51QuietSourceCard({ model, lang, idBase, onOpenLegacy }) {', 'function Sh51QuietPage(');
  assert.match(card, /const nowKind = model\.currentActuallyQuiet \|\| 'unknown';/);
  assert.match(card, /const nowText = model\.currentActuallyQuietText \|\| L\('未知（来源未提供当前命中\/不作推断）', 'Unknown \(the source provides no current-hit field; nothing is derived\)'\);/);
  expectInOrder(card, [
    "h('p', { className: 'sh51-quiet-headline' }",
    "className: `sh51-quiet-now sh51-quiet-now--${nowKind}`",
    "'data-sh51-quiet-now': nowKind",
    "h('span', { className: 'sh51-quiet-now-label' }, L('当前是否静默：', 'Quiet right now: '))",
    "h('strong', { className: 'sh51-quiet-now-value' }, nowText)",
    "h('p', { className: 'sh51-quiet-impact' }",
  ], 'the current row sits between the headline and the impact, outside details');
  const details = card.slice(card.indexOf("h('details', { className: 'sh51-quiet-details' }"));
  assert.doesNotMatch(details, /当前是否静默：|sh51-quiet-now|currentActuallyQuiet|currentActuallyQuietText/, 'details do not repeat the current-actual verdict');
  for (const rule of ['.sh51-quiet-now--yes{', '.sh51-quiet-now--unknown{', '.sh51-quiet-now--na{']) {
    assert.ok(quiet.includes(rule), `quiet current row style ${rule} exists`);
  }
});

test('R2 Quiet source mappings: only explicit current-hit fields create yes/no', () => {
  const cardB = sliceBetween(quiet, 'function Sh51QuietCardB({ lang, data, extra, ctx }) {', 'function Sh51QuietTonightOk(tonight)');
  assert.match(cardB, /const known = Boolean\(tonight && typeof tonight\.suppressionActive === 'boolean'\);/);
  assert.match(cardB, /const active = tonight\.suppressionActive === true;/);
  assert.match(cardB, /lang, active \? 'yes' : 'no',/);
  assert.match(cardB, /当前静默（suppressionActive=true\$\{night\}）` : `当前不静默（suppressionActive=false\$\{night\}）/);
  assert.match(cardB, /const group = loading \? 'unknown' : known \? \(tonight\.suppressionActive === true \? 'active' : 'inactive'\) : 'unknown';/);
  assert.match(cardB, /Sh51QuietCurrentUnknown\(lang,\s*\n\s*'B: 来源未返回 tonight\.suppressionActive（或字段不是布尔值）；不推断为已开启或关闭'/);

  const cardG = sliceBetween(quiet, 'function Sh51QuietCardG({ lang, data, extra, ctx }) {', 'function Sh51QuietCardGContact({ lang, data, extra, ctx }) {');
  assert.doesNotMatch(cardG, /const quietNow|quietNow\?\.active/, 'G view has no current-hit field and must not read one');
  assert.match(cardG, /\.\.\.Sh51QuietCurrentUnknown\(lang, 'G: g\.view 未返回 quietNow\/当前命中字段；phase 与 policy\.quiet\.mode\/windows 都是策略，不推算当前是否静默（mode=none 也不推算为当前不静默）'/);
  assert.match(cardG, /finalQuiet\.mode === 'none'\) \{\s*\n\s*group = 'inactive';\s*\n\s*headline = L\('G 已启用，但未设静默（mode=none）'/);

  const cardGc = sliceBetween(quiet, 'function Sh51QuietCardGContact({ lang, data, extra, ctx }) {', 'function Sh51QuietCardE({ lang, data, extra, ctx }) {');
  expectInOrder(cardGc, [
    "const statusHasTemporaryPause = Boolean(status && Object.prototype.hasOwnProperty.call(status, 'temporaryPause'));",
    'if (statusHasTemporaryPause) {',
    "if (status.temporaryPause && status.temporaryPause.active === true) temporaryPause = status.temporaryPause;",
    '} else if (viewTemporaryPause && viewTemporaryPause.active === true) {',
    'temporaryPause = viewTemporaryPause;',
  ], 'status temporaryPause wins; view is only a fallback when status omits the field');
  assert.match(cardGc, /const quietNow = !ownerBlocked && status\?\.quietNow && typeof status\.quietNow === 'object' \? status\.quietNow : null;/);
  assert.match(cardGc, /const quietNowKnown = Boolean\(quietNow && typeof quietNow\.active === 'boolean'\);/);
  assert.match(cardGc, /if \(ownerBlocked\) \{\s*\n\s*currentModel = Sh51QuietCurrentUnknown\(lang, 'GContact: 策略归属不一致，当前命中字段未读取；不推断'/);
  assert.match(cardGc, /else if \(temporaryPause \|\| \(quietNowKnown && quietNow\.active === true\)\) \{\s*\n\s*const bits = \[\];/);
  assert.match(cardGc, /if \(temporaryPause\) bits\.push\('temporaryPause\.active=true'\);/);
  assert.match(cardGc, /if \(quietNowKnown && quietNow\.active === true\) bits\.push\('quietNow\.active=true'\);/);
  assert.match(cardGc, /lang, 'yes',\s*\n\s*`当前静默（\$\{bits\.join\('；'\)\}）`/);
  assert.match(cardGc, /else if \(quietNowKnown && quietNow\.active === false\) \{\s*\n\s*currentModel = Sh51QuietCurrentModel\(\s*\n\s*lang, 'no',/);
  assert.match(cardGc, /'当前不静默（quietNow\.active=false）'/);
  assert.match(cardGc, /GContact: 来源未返回 quietNow\.active（或它不是布尔值），也没有 active 的临时暂停；不推断/);

  const cardAutonomy = sliceBetween(quiet, 'function Sh51QuietCardAutonomy({ lang, data, extra, ctx }) {', 'function Sh51QuietCardConsole({ lang, data, extra, ctx }) {');
  assert.match(cardAutonomy, /const restingNow = Boolean\(stateKnown && aut && aut\.phase === 'resting'\);/);
  assert.match(cardAutonomy, /const group = stateKnown \? \(restingNow \? 'active' : 'inactive'\) : 'unknown';/);
  const autonomyCurrent = sliceBetween(cardAutonomy, 'let currentModel;', 'return {');
  expectInOrder(autonomyCurrent, [
    "if (!aut || typeof aut.phase !== 'string') {",
    'currentModel = Sh51QuietCurrentUnknown(',
    "} else if (aut.phase === 'resting') {",
    "lang, 'yes',",
    '} else {',
    "lang, 'no',",
    '当前不静默（phase=${aut.phase}）',
  ], 'autonomy current verdict comes from phase, never from leftover restUntilUtcMs');
  assert.doesNotMatch(autonomyCurrent, /restUntilUtcMs > 0/, 'a stale rest timer is not a current-rest signal');
  assert.match(cardAutonomy, /restUntilUtcMs 虽有余量但当前 phase 非 resting，不视为休息中/);

  const guide = sliceBetween(quiet, 'function Sh51QuietCardGuide({ lang }) {', 'function Sh51QuietBuildCards({ lang, data, extra, ctx }) {');
  assert.match(guide, /\.\.\.Sh51QuietCurrentModel\(\s*\n\s*lang, 'n\/a',\s*\n\s*'不适用（说明项）', 'Not applicable \(explanatory item\)',/);
});

test('R2 Quiet dynamic: explicit current-hit fields map to yes/no; missing or policy-only fields stay unknown', () => {
  const lib = loadQuiet();
  const noCall = { canCall: false, diaryScope: false };
  const T0 = Date.UTC(2027, 0, 2, 0, 0, 0);
  const b = (tonight) => lib.Sh51QuietCardB({ lang: 'zh', data: { sleepSummary: { ok: true, ...(tonight ? { tonight } : {}) } }, ctx: noCall });

  const bOn = b({ suppressionActive: true, nightDate: '2027-01-02' });
  assert.equal(bOn.currentActuallyQuiet, 'yes');
  assert.equal(bOn.group, 'active');
  assert.match(bOn.currentActuallyQuietText, /^当前静默（suppressionActive=true/);
  const bOff = b({ suppressionActive: false });
  assert.equal(bOff.currentActuallyQuiet, 'no');
  assert.equal(bOff.group, 'inactive');
  assert.match(bOff.currentActuallyQuietText, /^当前不静默（suppressionActive=false/);
  assert.equal(b(null).currentActuallyQuiet, 'unknown', 'missing tonight.suppressionActive is not off');
  assert.equal(b({ suppressionActive: 'yes' }).currentActuallyQuiet, 'unknown', 'a non-boolean suppressionActive is not trusted');

  // G: an enabled policy (including mode=none) still has no current-hit field.
  const g = lib.Sh51QuietCardG({ lang: 'zh', data: { gProactive: { ok: true, phase: 'active', policy: { quiet: { mode: 'none', windows: [], exceptions: [] }, timeZone: 'Asia/Shanghai' } } }, ctx: noCall });
  assert.equal(g.group, 'inactive', 'mode=none is a policy state, not a current-quiet verdict');
  assert.equal(g.currentActuallyQuiet, 'unknown');
  assert.equal(g.currentActuallyQuietText, '未知（来源未提供当前命中/不作推断）');

  const guide = lib.Sh51QuietCardGuide({ lang: 'zh' });
  assert.equal(guide.currentActuallyQuiet, 'n/a');
  assert.equal(guide.currentActuallyQuietText, '不适用（说明项）');

  const aut = (autonomy) => lib.Sh51QuietCardAutonomy({ lang: 'zh', data: { autonomy: { ok: true, ...autonomy } }, ctx: noCall });
  const resting = aut({ phase: 'resting', restUntilUtcMs: T0 + 1800000, policy: { routine: { timeZone: 'Asia/Shanghai' } } });
  assert.equal(resting.currentActuallyQuiet, 'yes');
  assert.equal(resting.group, 'active');
  assert.match(resting.currentActuallyQuietText, /^当前静默（phase=resting/);
  const off = aut({ phase: 'active', policy: {} });
  assert.equal(off.currentActuallyQuiet, 'no');
  assert.equal(off.currentActuallyQuietText, '当前不静默（phase=active）');
  assert.equal(aut({}).currentActuallyQuiet, 'unknown', 'autonomy without a phase string is unknown');
});

test('R2 Quiet dynamic: GContact current hit is status-first with temporary-pause precedence, and paused rest is not current rest', () => {
  const lib = loadQuiet();
  const T0 = Date.UTC(2027, 0, 2, 0, 0, 0);
  const ctx = { canCall: true, diaryScope: true };
  const viewExtra = (temporaryPauseActive) => ({
    key: 'r2', status: 'done', loadedAt: T0,
    calls: {
      'gContact.view': {
        status: 'ok', at: T0,
        data: { policy: { configured: true, authorization: { status: 'active' }, schedule: { timeZone: 'Asia/Shanghai', quiet: { mode: 'absolute', windows: [{ start: '22:00', end: '08:00' }], exceptions: [] }, temporaryPause: { active: temporaryPauseActive } } } },
      },
    },
  });
  const gc = (status, temporaryPauseActive) => lib.Sh51QuietCardGContact({ lang: 'zh', data: { gContactStatus: status }, extra: viewExtra(temporaryPauseActive), ctx });

  const both = gc({ ok: true, configured: true, phase: 'active', quietNow: { active: true }, temporaryPause: { active: true, untilUtcMs: T0 + 7200000, timeZone: 'Asia/Shanghai' } }, false);
  assert.equal(both.currentActuallyQuiet, 'yes');
  assert.equal(both.currentActuallyQuietText, '当前静默（temporaryPause.active=true；quietNow.active=true）');

  // R2: status carries temporaryPause=false while an older view says true; the
  // status value wins, so an explicit quietNow.active=false stays "no".
  const staleViewPause = gc({ ok: true, configured: true, phase: 'active', quietNow: { active: false }, temporaryPause: { active: false } }, true);
  assert.equal(staleViewPause.currentActuallyQuiet, 'no', 'status temporaryPause=false must not be overridden by a stale view');
  assert.equal(staleViewPause.currentActuallyQuietText, '当前不静默（quietNow.active=false）');

  // Only when status omits temporaryPause entirely may the view policy supply it.
  const fallback = gc({ ok: true, configured: true, phase: 'active', quietNow: { active: false } }, true);
  assert.equal(fallback.currentActuallyQuiet, 'yes');
  assert.match(fallback.currentActuallyQuietText, /temporaryPause\.active=true/);

  const unknown = gc({ ok: true, configured: true, phase: 'active' }, false);
  assert.equal(unknown.currentActuallyQuiet, 'unknown');
  const ownerBlocked = gc({ ok: true, configured: true, phase: 'active', ownerRequired: true, quietNow: { active: true }, temporaryPause: { active: true, untilUtcMs: T0 + 1000 } }, true);
  assert.equal(ownerBlocked.currentActuallyQuiet, 'unknown', 'a non-owner status must not be read as a current hit');
  assert.match(ownerBlocked.currentActuallyQuietDetail, /策略归属不一致/);

  // R2: phase=resting is current rest, but paused with a leftover rest timer is not.
  const aut = (autonomy) => lib.Sh51QuietCardAutonomy({ lang: 'zh', data: { autonomy: { ok: true, ...autonomy } }, ctx: { canCall: false } });
  const paused = aut({ phase: 'paused', restUntilUtcMs: T0 + 1800000, policy: { routine: { timeZone: 'Asia/Shanghai' } } });
  assert.equal(paused.currentActuallyQuiet, 'no', 'a stale restUntilUtcMs with phase=paused is not current rest');
  assert.equal(paused.group, 'inactive');
  assert.match(paused.currentActuallyQuietDetail, /restUntilUtcMs 虽有余量但当前 phase 非 resting，不视为休息中/);
});

test('R2 Quiet rendering (dynamic): the current-actual row is visible once per card and details do not repeat it', () => {
  const lib = loadQuiet();
  const noCall = { canCall: false, diaryScope: false };
  const model = lib.Sh51QuietCardB({ lang: 'zh', data: { sleepSummary: { ok: true, tonight: { suppressionActive: true, nightDate: '2027-01-02' } } }, ctx: noCall });
  const tree = lib.Sh51QuietSourceCard({ model, lang: 'zh', idBase: 'r2' });
  const nowRows = findAll(tree, (node) => node.props && node.props['data-sh51-quiet-now'] !== undefined);
  assert.equal(nowRows.length, 1);
  assert.equal(nowRows[0].props['data-sh51-quiet-now'], 'yes');
  assert.match(textOf(nowRows[0]), /当前是否静默：/);
  assert.match(textOf(nowRows[0]), /suppressionActive=true/);
  const details = findAll(tree, (node) => node.props && node.props.className === 'sh51-quiet-details');
  assert.equal(details.length, 1);
  assert.equal(textOf(details[0]).includes('当前是否静默：'), false, 'the visible row is the single current-actual statement');

  const unknownModel = lib.Sh51QuietCardAutonomy({ lang: 'zh', data: { autonomy: { ok: true } }, ctx: noCall });
  const unknownTree = lib.Sh51QuietSourceCard({ model: unknownModel, lang: 'zh', idBase: 'r2' });
  const unknownRows = findAll(unknownTree, (node) => node.props && node.props['data-sh51-quiet-now'] !== undefined);
  assert.equal(unknownRows.length, 1);
  assert.equal(unknownRows[0].props['data-sh51-quiet-now'], 'unknown');
  assert.equal(textOf(unknownRows[0]), '当前是否静默： 未知（来源未提供当前命中/不作推断）');

  const guideModel = lib.Sh51QuietCardGuide({ lang: 'zh' });
  const guideTree = lib.Sh51QuietSourceCard({ model: guideModel, lang: 'zh', idBase: 'r2' });
  const guideRows = findAll(guideTree, (node) => node.props && node.props['data-sh51-quiet-now'] !== undefined);
  assert.equal(guideRows.length, 1);
  assert.equal(guideRows[0].props['data-sh51-quiet-now'], 'n/a');
  assert.equal(textOf(guideRows[0]), '当前是否静默： 不适用（说明项）');
});

test('R2 Quiet wording: runtime status text no longer says 生效中 or 静默中 (only the page title 静默中心 contains 静默中)', () => {
  assert.equal((quiet.match(/生效中/g) || []).length, 0);
  const lines = quiet.split('\n');
  const hits = lines.filter((line) => line.includes('静默中'));
  assert.equal(hits.length, 1);
  for (const line of hits) {
    assert.ok(line.includes('静默中心'), 'the only 静默中 substring is the page name 静默中心');
    assert.equal(line.replaceAll('静默中心', '').includes('静默中'), false);
    assert.match(line, /'静默中心', 'Quiet centre'/);
  }
  // Representative R2 state copy and the corrected phase/badge labels.
  assert.match(quiet, /if \(phase === 'active'\) return \{ label: L\('已启用', 'Enabled'\)/);
  assert.match(quiet, /label: L\('当前休息中', 'Resting right now'\)/);
  assert.match(quiet, /label: L\('当前临时暂停', 'Temporarily paused now'\)/);
  assert.match(quiet, /label: L\('当前静默', 'Quiet right now'\)/);
  assert.match(quiet, /badge = \{ label: L\('策略已启用', 'Policy enabled'\), tone: 'brand', icon: 'moon' \};/);
  assert.match(quiet, /各来源按自身作用域独立适用；这里不保存统一策略、不创建个体例外/);
  assert.match(quiet, /当前是否静默：'/, 'the per-card visible label is present');
});
