import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const source = fs.readFileSync(path.join(root, 'src', 'client', 'index.js'), 'utf8');

function between(startToken, endToken) {
  const start = source.indexOf(startToken);
  const end = source.indexOf(endToken, start);
  assert.ok(start > 0 && end > start, `${startToken} block not found`);
  return source.slice(start, end);
}

function loadPlugin() {
  let definition;
  const React = { createElement: () => null, Component: class {} };
  const sandbox = { window: { __ModuleLoader__: { load(value) { definition = value; } } }, console };
  vm.runInNewContext(source, sandbox, { filename: 'src/client/index.js' });
  assert.ok(definition && typeof definition.factory === 'function');
  return definition.factory((name) => {
    if (name === 'react') return React;
    throw new Error(`unexpected require ${name}`);
  });
}

test('4.13 client registers direct sleep/days/dates tabs, keyboard order and panels', () => {
  const plugin = loadPlugin();
  assert.equal(plugin.name, 'soulheart-prototype-client');
  for (const token of [
    "id: 'soulheart-tab-button-sleep'", "id: 'soulheart-tab-button-days'", "id: 'soulheart-tab-button-dates'",
    "'aria-controls': 'soulheart-tab-sleep'", "'aria-controls': 'soulheart-tab-days'", "'aria-controls': 'soulheart-tab-dates'",
    "const isSleep = activeTab === 'sleep'", "const isDays = activeTab === 'days'", "const isDates = activeTab === 'dates'",
    "'life', 'sleep', 'days', 'dates', 'continuity'",
    'h(SleepPanel, { t, lang, data, call, onRefresh })',
    'h(DaysPanel, { t, lang, data, call, onRefresh })',
    'h(DatesPanel, { t, lang, data, call, onRefresh })',
    "id: 'soulheart-tab-sleep'", "id: 'soulheart-tab-days'", "id: 'soulheart-tab-dates'",
  ]) assert.ok(source.includes(token), `missing tab/panel wiring: ${token}`);
});

test('4.13 B/D/E panels expose stable QA controls and call the scoped RPC surface', () => {
  loadPlugin();
  for (const id of [
    'sleep-start', 'sleep-wake', 'sleep-tonight', 'sleep-new-dream', 'sleep-save-dream',
    'sleep-preview-confirm', 'sleep-preview-cancel', 'days-new-plan', 'days-plan-preview',
    'dates-new-event', 'dates-event-preview', 'dates-reveal-hidden', 'g-source-dates',
  ]) assert.ok(source.includes(`'${id}'`), `missing stable control id ${id}`);
  for (const token of [
    "call('sleep.view'", "call('sleep.preview'", "call('sleep.apply'", "call('sleep.cancelPreview'",
    "call('dayplan.view'", "call('dayplan.preview'", "call('dayplan.apply'", "call('dayplan.cancelPreview'",
    "call('dates.view'", "call('dates.preview'", "call('dates.apply'", "call('dates.cancelPreview'",
    "call('dates.listCandidates'",
    "accept ? 'dayplan.acceptProposal' : 'dayplan.rejectProposal'",
    "accept ? 'dates.acceptCandidate' : 'dates.rejectCandidate'",
    "bdeScopeFromDiary(data)", "contextAudience: 'owner'",
  ]) assert.ok(source.includes(token), `missing RPC/scope wiring: ${token}`);
  for (const action of [
    'start-sleep', 'wake-sleep', 'set-sleep-enabled', 'suppress-night', 'save-dream', 'save-life-dream',
    'correct-dream', 'archive-dream', 'restore-dream', 'create-plan', 'pause-plan', 'resume-plan',
    'reschedule-plan', 'progress-plan', 'record-attempt', 'record-result', 'pause-interest',
    'resume-interest', 'create-event', 'pause-event', 'resume-event', 'archive-event', 'set-hidden',
    'change-start', 'skip-occurrence', 'prepare-draft',
  ]) assert.ok(source.includes(`'${action}'`), `missing panel action ${action}`);
  assert.ok(source.includes('soulheart-guide-textarea'));
  assert.ok(source.includes('function BdePreviewPanel'));
  assert.ok(source.includes("confirmId: 'sleep-preview-confirm'"));
  assert.ok(source.includes("cancelId: 'sleep-preview-cancel'"));
  assert.ok(source.includes("id: 'dates-reveal-hidden'"));
  assert.ok(source.includes('safeEventTitle'));
  assert.ok(source.includes('event.hidden === true && !revealHidden'));
  assert.ok(source.includes('candidate.hidden === true && !revealHidden'));
  assert.ok(source.includes('function toggleReveal()'));
  assert.ok(source.includes("onClick: toggleReveal"));
  assert.ok(source.includes('selectedEvent && eventNoteVisible(selectedEvent)'));
  assert.ok(source.includes('隐藏期间不会读取或改写其草稿'));
});

test('4.13 console cards read only summary counts and keep legacy dream/dates cards', () => {
  const plugin = loadPlugin();
  const cards = plugin.__consoleRegistry.cards;
  const byId = new Map(cards.map((card) => [card.id, card]));
  assert.equal(byId.get('sleep-summary')?.moduleId, 'B');
  assert.equal(byId.get('day-summary')?.moduleId, 'D');
  assert.equal(byId.get('dates-summary')?.moduleId, 'E');
  assert.ok(byId.get('dream'), 'legacy dream card must remain');
  assert.ok(byId.get('dates'), 'legacy dates card must remain');
  assert.equal(byId.has('legacy-dates'), false);

  const t = (key, args = {}) => {
    if (key === 'console.sleepSummary') return `SLEEP:${args.dreams}:${args.life}`;
    if (key === 'console.daySummary') return `DAY:${args.plans}:${args.proposals}`;
    if (key === 'console.datesSummary') return `DATES:${args.events}:${args.hidden}`;
    return key;
  };
  const read = (id, data) => plugin.__consoleRegistry.readCard(byId.get(id), {
    t, lang: 'en', data, loading: false, error: null,
  });
  const sleep = read('sleep-summary', {
    sleepSummary: {
      ok: true, sleepTrackingEnabled: true, currentSession: { needsConfirmation: true },
      savedDreamCount: 3, lifeDreamCount: 2, legacyAvailable: true,
      tonight: { suppressionActive: true, nightDate: '2026-12-28', timeZone: 'UTC' },
    },
  });
  assert.equal(sleep.ok, true, JSON.stringify(sleep));
  assert.equal(sleep.model.value, 'SLEEP:3:2');
  assert.ok(String(sleep.model.help).includes('console.sleepSuppressed'));
  const day = read('day-summary', {
    dayPlanSummary: {
      ok: true, planCount: 4, activePlanCount: 2, pausedPlanCount: 1, draftProposalCount: 3, interestCount: 5,
    },
  });
  assert.equal(day.ok, true);
  assert.equal(day.model.value, 'DAY:4:3');
  const dates = read('dates-summary', {
    datesSummary: {
      ok: true, eventCount: 7, hiddenCount: 2, candidateCount: 1, reminderEligibleCount: 4,
    },
  });
  assert.equal(dates.ok, true);
  assert.equal(dates.model.value, 'DATES:7:2');
  assert.equal(JSON.stringify(dates.model).includes('SECRET'), false);
  assert.equal(read('sleep-summary', { sleepSummary: { ok: false, code: 'sleep-summary-failed' } }).model.value, 'value.unavailable');
  assert.equal(read('dates-summary', { datesSummary: 'bad-shape' }).ok, false, 'malformed summary is isolated by the registry');
});

test('4.13 dictionary keys are bilingual and the G panel exposes the dates source toggle/status', () => {
  loadPlugin();
  for (const key of [
    'tab.sleep', 'tab.days', 'tab.dates',
    'card.sleepSummary', 'card.daySummary', 'card.datesSummary',
    'console.card.sleep-summary.desc', 'console.card.day-summary.desc', 'console.card.dates-summary.desc',
    'console.sleepSummary', 'console.daySummary', 'console.datesSummary', 'g.sourceDates',
  ]) {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const count = (source.match(new RegExp(`'${escaped}':`, 'g')) || []).length;
    assert.ok(count >= 2, `${key} needs zh and en dictionary entries`);
  }
  for (const token of [
    'sourceDates: policy?.sources?.dates === true',
    'sources: { timedReview: Boolean(draft.sourceTimedReview), dates: Boolean(draft.sourceDates) }',
    "id: 'g-source-dates'",
    "t('g.sourceDates')",
    'const dateSource = view?.dateSource ?? null',
    "reminder.kind === 'date-reminder'",
    "ref?.kind === 'dates-occasion'",
    "call('dates.view', fields)",
  ]) {
    assert.ok(source.includes(token), `missing G dates UI token: ${token}`);
  }
  assert.ok(source.includes('纪念日提醒'));
  assert.ok(source.includes('Anniversary reminder'));
  assert.ok(source.includes('openDates'));
});

test('4.13 Guide wish form adds B/D/E controls, mode-aware clarifications and capability routing', () => {
  loadPlugin();
  const guide = between('function GuidePanel(', 'function bdeTimeZone(');
  assert.ok(guide.includes("useState(['routine', 'persona'])"), 'routine/persona stay the default selected modules');
  assert.equal(guide.includes("useState(['routine', 'persona', 'dream-pause'"), false, 'B/D/E start off by default');
  for (const token of [
    "id: 'guide-wish-form-dream-pause'", "id: 'guide-wish-form-plan-move'", "id: 'guide-wish-form-anniversary'",
    "id: 'guide-wish-anniversary-subject'", "id: 'guide-wish-anniversary-title'", "id: 'guide-wish-anniversary-start'",
    "id: 'guide-clarify-repreview'", "id: 'guide-clarify-routine-shift'", "id: 'guide-clarify-persona-text'",
    "useState(['routine', 'persona'])",
    "value: 'user'", "value: 'agent'", "value: 'joint'", "value: 'third-party'",
    "const [wishPreviewMode, setWishPreviewMode] = React.useState(null);",
    "setWishPreviewMode('text')", "setWishPreviewMode('form')",
    "selectedModules: selected", "answers: { ...answersToUse }",
    "if (selected.includes('dream-pause')) payload.dreamPause = { subject: 'agent', timeZone };",
    "if (selected.includes('plan-move')) payload.planMove = { subject: 'agent', timeZone };",
    "if (selected.includes('anniversary')) {",
    "subject: wishAnniversary.subject", "title: wishAnniversary.title", "startDate: wishAnniversary.startDate",
    "const switchingMode = wishPreviewMode !== null && wishPreviewMode !== 'form';",
    "const switchingMode = wishPreviewMode !== null && wishPreviewMode !== 'text';",
    "wishFormPayload(switchingMode ? {} : answersToUse)",
    "onClick: () => (wishPreviewMode === 'form' ? previewWishFromForm(answers) : previewWishFromText(answers))",
    "clarificationAnswerFields[id] || field || id",
    "plan_move_target: 'planMovePlanId'", "anniversary_start: 'anniversaryStart'",
    "dream_pause_subject: 'dreamPauseSubject'", "plan_move_subject: 'planMoveSubject'",
    "anniversary_subject: 'anniversarySubject'", "dream_pause_timezone: 'dreamPauseTimeZone'",
    "anniversary_timezone: 'anniversaryTimeZone'",
    "clarification.kind === 'choice' && Array.isArray(clarification.options) && clarification.options.length > 0",
    "Array.isArray(clarification.planOptions)",
    "[option.title || option.planId, option.date, option.timeZone, option.status]",
    "id: `guide-clarify-${id}`",
    "value: answers[answerField] ?? ''",
    "id === 'sleep-dream' ? 'sleep' : id === 'day-plan' ? 'days' : id === 'dates' ? 'dates' : 'overview'",
  ]) assert.ok(guide.includes(token), `missing Guide wish behavior: ${token}`);
  assert.ok(guide.includes('subject must be chosen explicitly') || guide.includes('纪念日必须由你明确选择主体'));
});

test('4.13 direct B/D/E panels add correction, share draft, recent-action verify/undo, export/import and D interests', () => {
  loadPlugin();
  const sleep = between('function SleepPanel(', 'function bdeNewPlanForm(');
  const days = between('function DaysPanel(', 'function bdeNewEventForm(');
  const dates = between('function DatesPanel(', 'function Dashboard(');
  const recent = between('function BdeRecentActions(', 'function BdeExportImport(');
  const transfer = between('function BdeExportImport(', 'function BdePreviewPanel(');

  for (const token of [
    "id: 'sleep-quality'", "id: 'sleep-wake-feeling'", "id: 'sleep-correct-session'",
    "id: 'sleep-correct-start'", "id: 'sleep-correct-start-tz'", "id: 'sleep-correct-end'",
    "id: 'sleep-correct-end-tz'", "id: 'sleep-correct-quality'", "id: 'sleep-correct-feeling'",
    "id: 'sleep-correct-reason'", "id: 'sleep-correct-preview'", "id: 'sleep-correct-section'",
    "id: `sleep-share-draft-${dream.id}`", "id: `sleep-share-text-${dream.id}`",
    "id: `sleep-share-preview-${dream.id}`", "id: `sleep-share-saved-${dream.id}`",
    "'correct-sleep'", "'prepare-share-draft'", "call('sleep.undo'", "call('sleep.verify'",
    "prefix: 'sleep'", "onVerify: (action) => verifyAction(action.actionId)",
    "本地分享草稿", "不调用 G",
  ]) assert.ok(sleep.includes(token), `missing B panel control: ${token}`);
  assert.ok(sleep.includes("runPreview('wake-sleep', {"));
  assert.ok(sleep.includes('...(quality.trim() ? { quality } : {})'));
  assert.ok(sleep.includes('...(wakeFeeling.trim() ? { wakeFeeling } : {})'));
  assert.ok(sleep.includes('confirm: true'), 'undo must send confirm:true');

  for (const token of [
    "id: 'days-interest-new-label'", "id: 'days-interest-new-tags'", "id: 'days-interest-new-progress'",
    "id: 'days-interest-create-preview'", "id: `days-interest-edit-${interest.interestId}`",
    "id: `days-interest-edit-label-${interest.interestId}`", "id: `days-interest-edit-tags-${interest.interestId}`",
    "id: `days-interest-edit-progress-${interest.interestId}`", "id: `days-interest-edit-preview-${interest.interestId}`",
    "id: `days-interest-progress-preview-${interest.interestId}`", "id: `days-interest-edit-cancel-${interest.interestId}`",
    "'create-interest'", "'edit-interest'", "'progress-interest'", "pause-interest", "resume-interest",
    "options: { includeActions: true }", "call('dayplan.undo'", "call('dayplan.verify'",
    "onVerify: (action) => verifyAction(action.actionId)",
  ]) assert.ok(days.includes(token), `missing D panel control/action: ${token}`);
  assert.ok(days.includes("prefix: 'days', rpcPrefix: 'dayplan'"), 'days export must call dayplan.export');

  for (const token of [
    "const actions = Array.isArray(view?.actions)", "prefix: 'dates'", "call('dates.undo'", "call('dates.verify'",
    "onVerify: (action) => verifyAction(action.actionId)",
    "exportBlocked: hiddenUnrevealed",
    "const hiddenUnrevealed = !revealHidden && (Number(view?.hiddenCount) > 0 || hiddenTitleCount > 0);",
  ]) assert.ok(dates.includes(token), `missing E panel control/guard: ${token}`);
  assert.equal(recent.includes('.title'), false, 'recent actions must never render record titles');

  for (const token of [
    "id: `${prefix}-recent-actions`", "id: `${prefix}-action-verify-${action.actionId}`",
    "id: `${prefix}-action-undo-${action.actionId}`", "id: `${prefix}-action-undo-confirm-${action.actionId}`",
    "id: `${prefix}-action-undo-cancel-${action.actionId}`", "action.status === 'applied'",
    "action.undoAvailable !== false", "typeof onVerify === 'function'",
  ]) assert.ok(recent.includes(token), `missing recent-action control: ${token}`);

  for (const token of [
    "id: `${prefix}-export`", "id: `${prefix}-export-json`", "id: `${prefix}-export-download`",
    "id: `${prefix}-import-json`", "id: `${prefix}-import-preview`",
    "call(`${rpc}.export`, fields)", "JSON.parse(importText)", "onPreview(bundle)",
    "result.bundle", "exportBlocked",
  ]) assert.ok(transfer.includes(token), `missing export/import control: ${token}`);
  assert.ok(source.includes('bdeDownloadJson') && source.includes('anchor.download = filename'));
  assert.ok(source.includes("onPreview: (bundle) => runPreview('import', { bundle })"));
  for (const prefix of ['sleep', 'days', 'dates']) {
    assert.ok(source.includes(`confirmId: '${prefix}-preview-confirm'`));
    assert.ok(source.includes(`cancelId: '${prefix}-preview-cancel'`));
  }
});

test('4.13 DaysPanel exposes plan edit, lifecycle reasons, J/life reference links and verified result evidence', () => {
  loadPlugin();
  const days = between('function DaysPanel(', 'function bdeNewEventForm(');
  for (const token of [
    "id: `days-plan-edit-${plan.planId}`", "disabled: busy || plan.status === 'archived'",
    "id: 'days-plan-edit-title'", "id: 'days-plan-edit-kind'", "id: 'days-plan-edit-date'",
    "id: 'days-plan-edit-end-date'", "id: 'days-plan-edit-time'", "id: 'days-plan-edit-timezone'",
    "id: 'days-plan-edit-tags'", "id: 'days-plan-edit-note'", "id: 'days-plan-edit-preview'",
    "id: 'days-plan-edit-cancel'",
    "id: 'days-plan-pause-reason'", "id: 'days-plan-pause-preview'", "id: 'days-plan-cancel-reason'",
    "id: `days-plan-cancel-${plan.planId}`", "id: `days-plan-restore-${plan.planId}`",
    "id: `days-plan-archive-${plan.planId}`",
    "id: 'days-link-j-note'", "id: 'days-link-j-direction'", "id: 'days-link-j-run'",
    "id: 'days-link-j-source'", "id: 'days-link-j-preview'",
    "id: 'days-link-life-event'", "id: 'days-link-life-entry'", "id: 'days-link-life-preview'",
    "id: 'days-result-evidence-note'", "id: 'days-result-evidence-direction'",
    "id: 'days-result-evidence-service'", "source: 'verified-local-readback'",
    "runPreview('restore-plan'", "runPreview('archive-plan'", "selectedPlan.jLinks", "selectedPlan.lifeLinks",
    "result.confirmedBy", "bdeConfirmedByLabel(result.confirmedBy, lang)",
    "bdeInterruptionSummary(interest.interrupt, lang)", "bdePlanInterruptionLine(plan, lang)",
  ]) assert.ok(days.includes(token), `missing D follow-up control: ${token}`);

  const editFn = between('function previewPlanEdit()', 'function previewPausePlan()');
  for (const token of [
    "const input = { planId: selectedPlan.planId };", "runPreview('edit-plan', input)",
    "const currentEnd = typeof selectedPlan.endDate === 'string' ? selectedPlan.endDate : '';",
    "const nextEnd = planEdit.endDate.trim();", "if (nextEnd !== currentEnd) input.endDate = nextEnd;",
    "const nextTags = bdeSplitTags(planEdit.tags);", "input.tags = nextTags",
    "input.title", "input.kind", "input.date", "input.time", "input.timeZone", "input.note",
  ]) assert.ok(editFn.includes(token), `missing D plan-edit semantics: ${token}`);
  assert.equal(editFn.includes('subject'), false, 'edit-plan must not send subject');

  const pauseFn = between('function previewPausePlan()', 'function previewCancelPlan(');
  assert.ok(pauseFn.includes("runPreview('pause-plan'"));
  assert.ok(pauseFn.includes('pauseReason.trim() ? { reason: pauseReason } : {}'));
  const cancelFn = between('function previewCancelPlan(', 'function previewLinkJ(');
  assert.ok(cancelFn.includes("runPreview('cancel-plan'"));
  assert.ok(cancelFn.includes('plan.planId === selectedPlanId ? cancelReason.trim() : \'\''));
  const linkJFn = between('function previewLinkJ()', 'function previewLinkLife()');
  for (const token of ["runPreview('link-j', input)", 'jRef.noteId', 'jRef.directionId', 'jRef.runId', 'jRef.sourceId']) {
    assert.ok(linkJFn.includes(token), `missing D link-j semantics: ${token}`);
  }
  assert.equal(linkJFn.includes("call('j"), false, 'J reference linking must not call J directly');
  const linkLifeFn = between('function previewLinkLife()', 'function previewResult()');
  assert.ok(linkLifeFn.includes("runPreview('link-life', input)"));
  assert.ok(linkLifeFn.includes('lifeRef.eventId') && linkLifeFn.includes('lifeRef.entryId'));
  assert.equal(linkLifeFn.includes('autonomous'), false);
  const resultFn = between('function previewResult()', 'function previewCreate()');
  for (const token of [
    "source: 'verified-local-readback'", 'evidence: {', "service: resultEvidenceService.trim() || 'j'",
    'noteId: resultEvidenceNote.trim()',
    '...(resultEvidenceDirection.trim() ? { directionId: resultEvidenceDirection.trim() } : {})',
    'simulated: resultSource === \'simulated\'', 'source: resultSource',
  ]) assert.ok(resultFn.includes(token), `missing verified result semantics: ${token}`);
  assert.ok(days.includes('失败或无法核验会按“结果不明”（unknown）记录，不会算成功'));
});

test('4.13 DatesPanel adds post-creation edit, silent toggle, reminder edit and hidden preview redaction', () => {
  loadPlugin();
  const dates = between('function DatesPanel(', 'function Dashboard(');
  for (const token of [
    "id: 'dates-edit-title'", "id: 'dates-edit-note'", "id: 'dates-edit-preview'",
    "id: 'dates-edit-reminder-mode'", "id: 'dates-edit-reminder-at'",
    "id: 'dates-edit-reminder-offsets'", "id: 'dates-edit-reminder-preview'",
    "id: `dates-set-silent-${event.id}`", "runPreview('set-silent', { id: event.id, silent: !event.silent })",
    "runPreview('edit-event', { id: selectedEvent.id, title: editTitle, note: editNote })",
    "runPreview('set-reminder', { id: selectedEvent.id, reminder: buildReminder(reminderEdit) })",
    "reminderMode: event.reminder?.mode || 'record-only'", "reminderAt: event.reminder?.at || '09:00'",
    "selectedEvent && eventNoteVisible(selectedEvent)",
    "const readable = eventNoteVisible(event);", "setEditTitle(readable ? (event.title || '') : '');",
    "setEditNote(readable ? (event.note || '') : '');", "return !((event.hidden === true && !revealHidden) || event.redacted === true);",
    "const previewForDisplay = bdeDatesPreviewForDisplay(preview, revealHidden);", "preview: previewForDisplay",
    "dates-hide-${event.id}", "dates-archive-${event.id}", "dates-restore-${event.id}",
    "dates-change-start-preview", "dates-skip-preview", "dates-draft-preview",
    "非静默", "是（不产生提醒）",
  ]) assert.ok(dates.includes(token), `missing E follow-up control/guard: ${token}`);
  const editLine = dates.split('\n').find((line) => line.includes("id: 'dates-edit-preview'"));
  assert.ok(editLine && editLine.includes("runPreview('edit-event', { id: selectedEvent.id, title: editTitle, note: editNote })"));
  assert.equal(editLine.includes('subject'), false, 'edit-event must not send subject');
  const reminderLine = dates.split('\n').find((line) => line.includes("id: 'dates-edit-reminder-preview'"));
  assert.ok(reminderLine && reminderLine.includes("runPreview('set-reminder', { id: selectedEvent.id, reminder: buildReminder(reminderEdit) })"));
  for (const forbidden of ['title:', 'note:', 'rule:']) {
    assert.equal(reminderLine.includes(forbidden), false, `set-reminder must not send ${forbidden}`);
  }
  assert.ok(dates.indexOf("id: 'dates-edit-title'") > dates.indexOf('selectedEvent && eventNoteVisible(selectedEvent)'),
    'hidden events must not render the edit form before reveal');
  const toggleFn = between('function toggleReveal()', 'function eventNoteVisible(');
  assert.ok(toggleFn.includes("setEditTitle('')") && toggleFn.includes("setEditNote('')"));
  const previewHelper = between('function bdeDatesPreviewForDisplay(', 'function BdeRecentActions(');
  for (const token of [
    "['title', 'note', 'localDraft']", 'redacted: true',
    "before.hidden !== true && before.redacted !== true", 'redact(copy.preview.before)',
    'redact(copy.preview.after)',
  ]) assert.ok(previewHelper.includes(token), `missing Dates preview redaction: ${token}`);
});

test('4.13 G date-source wording distinguishes disabled-not-read from unreadable', () => {
  loadPlugin();
  assert.ok(source.includes("dateSource.enabled !== true ? '未启用（未读取）' : dateSource.available ? '可用' : '不可读'"));
  assert.ok(source.includes("dateSource.enabled !== true ? 'disabled (not read)' : dateSource.available ? 'available' : 'unreadable'"));
  assert.ok(source.includes("dateSource.blocked ? '已阻断' : dateSource.enabled !== true"));
  assert.ok(source.includes("dateSource.blocked ? 'blocked' : dateSource.enabled !== true"));
  assert.equal(source.includes("dateSource.blocked ? '已阻断' : dateSource.available ? '可用' : '不可读'"), false);
  assert.equal(source.includes("dateSource.blocked ? 'blocked' : dateSource.available ? 'available' : 'unreadable'"), false);
});

test('4.13 sleep history is fully discoverable and Days shows confirmers and interruption snapshots', () => {
  loadPlugin();
  const sleep = between('function SleepPanel(', 'function bdeNewPlanForm(');
  for (const token of [
    "const [showAllSleepHistory, setShowAllSleepHistory] = React.useState(false);",
    "const visibleSessions = showAllSleepHistory ? sessions.slice().reverse() : sessions.slice(-5).reverse();",
    "id: 'sleep-history-toggle'", "...visibleSessions.map((session) => h('p'",
    "L(`显示全部 ${sessions.length} 条`, `Show all ${sessions.length}`)",
    "L(`全部睡眠历史（${sessions.length} 条）`, `All sleep history (${sessions.length})`)",
  ]) assert.ok(sleep.includes(token), `missing sleep history control: ${token}`);
  assert.equal(sleep.includes('sessions.slice(-5).reverse().map('), false, 'sleep history rendering must use the visible set');
  const days = between('function DaysPanel(', 'function bdeNewEventForm(');
  assert.ok(days.includes('bdeConfirmedByLabel(result.confirmedBy, lang)'));
  assert.ok(days.includes('result.confirmedBy'));
  assert.ok(days.includes('bdeInterruptionSummary(interest.interrupt, lang)'));
  assert.ok(days.includes('bdePlanInterruptionLine(plan, lang)'));
  const interruptHelper = between('function bdeInterruptionSummary(', 'function bdePlanInterruptionLine(');
  assert.ok(interruptHelper.includes('interrupt.progressBefore'));
  assert.ok(interruptHelper.includes('interrupt.reasonText'));
  const confirmHelper = between('function bdeConfirmedByLabel(', 'function bdeInterruptionSummary(');
  assert.ok(confirmHelper.includes('confirmedBy.id'));
  assert.ok(confirmHelper.includes('confirmedBy.via'));
});
