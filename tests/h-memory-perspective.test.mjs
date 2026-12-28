import test from 'node:test';
import assert from 'node:assert/strict';
import {
  renderPerspective, timeWordFor, legacySummaryHasPronouns, H_LEGACY_IDENTITY_NOTICE,
} from '../src/core/h-memory-perspective.js';

const P = {
  shengen: { id: 'per_shengen', displayName: '晟恩', kind: 'user' },
  xx: { id: 'per_xx', displayName: '小小汐', kind: 'agent' },
  xi: { id: 'per_xi', displayName: '小汐', kind: 'other' },
  hx: { id: 'per_hx', displayName: '海星', kind: 'other' },
};
const persons = Object.fromEntries(Object.values(P).map((person) => [person.id, person]));
const EVENT_AT = '2026-12-26T10:00:00+08:00';
const SAME_DAY = Date.parse('2026-12-26T20:00:00+08:00');
const NEXT_DAY = Date.parse('2026-12-27T20:00:00+08:00');
const LATER = Date.parse('2026-12-28T10:00:00+08:00');

function claim({ actor, target, predicate = '夸', objectText = '好看', occurredAt = EVENT_AT,
  reported = false, layer = 0, id = 'clm_1', roles } = {}) {
  return {
    id, predicate, objectText, occurredAt, certainty: 'confirmed', reported, layer,
    roles: roles ?? [
      { role: 'actor', personId: actor, resolution: 'resolved' },
      { role: 'target', personId: target, resolution: 'resolved' },
    ],
  };
}
function utterance({ speaker = P.shengen.id, listener = P.xx.id, rawQuote = '你今天真好看',
  quoteAvailable = true, quotePolicy = 'stored', occurredAt = EVENT_AT } = {}) {
  return {
    id: 'utt_1', speakerPersonId: speaker, listenerPersonId: listener, occurredAt,
    quotePolicy, quoteAvailable, rawQuote: quoteAvailable ? rawQuote : null, sourceId: 'src_1',
  };
}
function record({ claims = [claim({ actor: P.shengen.id, target: P.xx.id })], utterances = [utterance()],
  content = '晟恩夸小小汐好看', legacy } = {}) {
  return { content, claims, utterances, persons, ...(legacy === undefined ? {} : { legacy }) };
}
const baseView = { language: 'zh', timeZone: 'Asia/Shanghai', nowUtcMs: LATER };

test('V08 prototype: neutral, recall, diary and quote views come from one structured record', () => {
  const rec = record();
  assert.equal(renderPerspective(rec, { ...baseView, mode: 'neutral' }).text, '晟恩夸小小汐好看。');
  const recall = renderPerspective(rec, { ...baseView, mode: 'recall', viewerPersonId: P.xx.id, addresseePersonId: P.shengen.id });
  assert.equal(recall.text, '你那天夸我好看。');
  assert.deepEqual(recall.usedPronouns.map((item) => item.text).sort(), ['你', '我']);
  const diary = renderPerspective(rec, {
    language: 'zh', timeZone: 'Asia/Shanghai', nowUtcMs: SAME_DAY,
    mode: 'diary', viewerPersonId: P.xx.id,
  });
  assert.equal(diary.text, '晟恩今天夸我好看了。');
  const quote = renderPerspective(rec, { ...baseView, mode: 'quote' });
  assert.equal(quote.text, '晟恩说“你今天真好看”。');
  assert.equal(quote.quote.available, true);
  assert.equal(quote.quote.exact, true);
  assert.equal(quote.segments.find((segment) => segment.kind === 'quote').text, '你今天真好看');
});

test('time words require an explicit time zone and clock', () => {
  const rec = record();
  const recallSame = renderPerspective(rec, {
    language: 'zh', timeZone: 'Asia/Shanghai', nowUtcMs: SAME_DAY, mode: 'recall',
    viewerPersonId: P.xx.id, addresseePersonId: P.shengen.id,
  });
  assert.equal(recallSame.text, '你今天夸我好看。');
  assert.equal(recallSame.timeWord, '今天');
  const recallNext = renderPerspective(rec, {
    language: 'zh', timeZone: 'Asia/Shanghai', nowUtcMs: NEXT_DAY, mode: 'recall',
    viewerPersonId: P.xx.id, addresseePersonId: P.shengen.id,
  });
  assert.equal(recallNext.text, '你昨天夸我好看。');
  const noZone = renderPerspective(rec, {
    language: 'zh', nowUtcMs: LATER, mode: 'recall', viewerPersonId: P.xx.id, addresseePersonId: P.shengen.id,
  });
  assert.equal(noZone.text, '你夸我好看。');
  const noClock = renderPerspective(rec, {
    language: 'zh', timeZone: 'Asia/Shanghai', mode: 'recall', viewerPersonId: P.xx.id, addresseePersonId: P.shengen.id,
  });
  assert.equal(noClock.text, '你夸我好看。');
  assert.deepEqual(timeWordFor(EVENT_AT, LATER, 'Asia/Shanghai', 'zh'), { word: '那天', kind: 'that-day' });
  assert.deepEqual(timeWordFor(EVENT_AT, undefined, 'Asia/Shanghai', 'zh'), { word: '', kind: null });
  assert.deepEqual(timeWordFor('not-a-date', LATER, 'Asia/Shanghai', 'zh'), { word: '', kind: null });
  const future = renderPerspective(rec, {
    language: 'zh', timeZone: 'Asia/Shanghai', nowUtcMs: Date.parse('2026-12-20T10:00:00+08:00'),
    mode: 'recall', viewerPersonId: P.xx.id, addresseePersonId: P.shengen.id,
  });
  assert.equal(future.text, '你夸我好看。');
});

test('reverse and negative praise keep the actor/target direction and original polarity', () => {
  const rec = record({ claims: [claim({ actor: P.xx.id, target: P.shengen.id, objectText: '不好看' })] });
  const neutral = renderPerspective(rec, { ...baseView, mode: 'neutral' });
  assert.equal(neutral.text, '小小汐夸晟恩不好看。');
  const recall = renderPerspective(rec, { ...baseView, mode: 'recall', viewerPersonId: P.shengen.id, addresseePersonId: P.xx.id });
  assert.equal(recall.text, '你那天夸我不好看。');
  const diary = renderPerspective(rec, {
    language: 'zh', timeZone: 'Asia/Shanghai', nowUtcMs: LATER, mode: 'diary', viewerPersonId: P.xx.id,
  });
  assert.equal(diary.text, '我那天夸晟恩不好看了。');
  assert.equal(recall.text.includes('不好看'), true);
  assert.equal(neutral.text.includes('晟恩夸小小汐'), false);
});

test('third-party reported speech keeps layers distinct and distinguishes 小汐 from 小小汐', () => {
  const rec = record({
    content: '海星夸小汐好看（晟恩转述）',
    claims: [claim({ actor: P.hx.id, target: P.xi.id, reported: true, layer: 1, id: 'clm_inner' })],
    utterances: [utterance({ rawQuote: '海星夸小汐好看' })],
  });
  const quote = renderPerspective(rec, { ...baseView, mode: 'quote' });
  assert.equal(quote.text, '晟恩说“海星夸小汐好看”。');
  assert.equal(quote.segments.find((segment) => segment.kind === 'quote').text, '海星夸小汐好看');
  const recall = renderPerspective(rec, {
    ...baseView, mode: 'recall', viewerPersonId: P.xx.id, addresseePersonId: P.shengen.id,
  });
  assert.equal(recall.text, '转述：海星夸小汐好看。');
  assert.equal(recall.usedPronouns.length, 0);
  assert.equal(recall.text.includes('你'), false);
  assert.equal(recall.text.includes('我'), false);
  assert.equal(recall.text.includes('小小汐'), false);
  const neutral = renderPerspective(rec, { ...baseView, mode: 'neutral' });
  assert.equal(neutral.text.includes('小汐'), true);
  assert.equal(neutral.text.includes('小小汐'), false);
});

test('exact raw quotes are preserved byte-for-character when stored and available', () => {
  const raw = '他夸我“好看”\n第二行：不变';
  const rec = record({ utterances: [utterance({ rawQuote: raw })] });
  const rendered = renderPerspective(rec, { ...baseView, mode: 'quote' });
  assert.equal(rendered.quote.available, true);
  assert.equal(rendered.quote.texts[0], raw);
  assert.equal(rendered.text, `晟恩说“${raw}”。`);
  const quoteSegment = rendered.segments.find((segment) => segment.kind === 'quote');
  assert.equal(quoteSegment.text, raw);
  assert.equal(quoteSegment.exact, true);
});

test('reference-only, missing, revoked or purged quotes never fabricate quotation text', () => {
  for (const reason of ['reference-only', 'source-missing', 'source-revoked', 'source-purged']) {
    const rec = record({
      utterances: [{
        ...utterance(), quoteAvailable: false, rawQuote: null, quotePolicy: reason === 'reference-only' ? 'reference-only' : 'stored',
        quoteUnavailableReason: reason,
      }],
      content: '晟恩夸小小汐好看',
    });
    const rendered = renderPerspective(rec, { ...baseView, mode: 'quote' });
    assert.equal(rendered.quote.available, false, reason);
    assert.equal(rendered.quote.why, reason);
    assert.equal(rendered.fallback, 'quote-unavailable');
    assert.equal(rendered.text, '晟恩夸小小汐好看。');
    assert.equal(rendered.text.includes('“'), false);
    assert.equal(rendered.text.includes('”'), false);
    assert.equal(rendered.segments.some((segment) => segment.kind === 'quote'), false);
    assert.equal(Array.isArray(rendered.quote.citations), true);
    assert.equal(rendered.quote.citations.length >= 1, true);
    assert.equal(typeof rendered.quote.citationText, 'string');
  }
});

test('legacy context-free summary is unresolved and never assigns 他/我', () => {
  const rec = { content: '他夸我好看', claims: [], utterances: [], persons: {}, legacy: true };
  assert.equal(legacySummaryHasPronouns(rec.content), true);
  const neutral = renderPerspective(rec, { mode: 'neutral', language: 'zh' });
  assert.equal(neutral.text, '他夸我好看');
  assert.equal(neutral.identityStatus, 'unresolved');
  assert.equal(neutral.needsIdentityConfirmation, true);
  assert.equal(neutral.notice, H_LEGACY_IDENTITY_NOTICE);
  assert.equal(neutral.refused, false);
  const recall = renderPerspective(rec, {
    mode: 'recall', viewerPersonId: P.xx.id, addresseePersonId: P.shengen.id, language: 'zh',
  });
  assert.equal(recall.identityStatus, 'unresolved');
  assert.equal(recall.text, '他夸我好看');
  assert.equal(recall.refused, true);
  assert.equal(recall.usedPronouns.length, 0);
  assert.equal(recall.text.includes('晟恩'), false);
  assert.equal(recall.text.includes('小小汐'), false);
  const quote = renderPerspective(rec, { mode: 'quote' });
  assert.equal(quote.quote.available, false);
  assert.equal(quote.quote.why, 'legacy-no-structured-quote');
});

test('perspective is generated from roles, never by replacing pronouns in the stored summary', () => {
  const rec = record({ content: '他夸我好看' });
  const neutral = renderPerspective(rec, { ...baseView, mode: 'neutral' });
  assert.equal(neutral.text, '晟恩夸小小汐好看。');
  const recall = renderPerspective(rec, {
    ...baseView, mode: 'recall', viewerPersonId: P.xx.id, addresseePersonId: P.shengen.id,
  });
  assert.equal(recall.text, '你那天夸我好看。');
  assert.equal(recall.identityStatus, 'resolved');
});

test('missing viewer, missing addressee, same viewer/addressee and unresolved roles fall back safely', () => {
  const rec = record();
  const missingViewer = renderPerspective(rec, { ...baseView, mode: 'recall', addresseePersonId: P.shengen.id });
  assert.equal(missingViewer.text, '晟恩夸小小汐好看。');
  assert.equal(missingViewer.fallback, 'missing-viewer');
  assert.equal(missingViewer.usedPronouns.length, 0);
  const same = renderPerspective(rec, {
    ...baseView, mode: 'recall', viewerPersonId: P.xx.id, addresseePersonId: P.xx.id,
  });
  assert.equal(same.fallback, 'viewer-addressee-same');
  assert.equal(same.text, '晟恩夸小小汐好看。');
  const unknown = record({
    claims: [claim({
      roles: [
        { role: 'actor', personId: null, resolution: 'ambiguous', surfaceText: '他' },
        { role: 'target', personId: P.xx.id, resolution: 'resolved' },
      ],
    })],
    utterances: [],
  });
  const rendered = renderPerspective(unknown, {
    ...baseView, mode: 'recall', viewerPersonId: P.xx.id, addresseePersonId: P.shengen.id,
  });
  assert.equal(rendered.usedPronouns.length, 0);
  assert.equal(rendered.fallback, 'ambiguous-role');
  assert.equal(rendered.text.includes('他'), false);
  assert.equal(rendered.text.includes('我'), false);
  assert.equal(rendered.text.includes('你'), false);
  assert.equal(rendered.text.includes('某人（身份待确认）'), true);
});

test('same display names are disambiguated and never pronoun-mapped', () => {
  const pA = { id: 'per_aaaa', displayName: '小汐', kind: 'other' };
  const pB = { id: 'per_bbbb', displayName: '小汐', kind: 'other' };
  const pViewer = { id: 'per_cccc', displayName: '旁观者', kind: 'user' };
  const pAddressee = { id: 'per_dddd', displayName: '听者', kind: 'agent' };
  const local = {
    persons: Object.fromEntries([pA, pB, pViewer, pAddressee].map((person) => [person.id, person])),
    content: '小汐夸小汐好看',
    claims: [claim({ actor: pA.id, target: pB.id })],
    utterances: [],
  };
  const rendered = renderPerspective(local, {
    ...baseView, mode: 'recall', viewerPersonId: pViewer.id, addresseePersonId: pAddressee.id,
  });
  assert.equal(rendered.usedPronouns.length, 0);
  assert.equal(rendered.fallback, 'same-name-ambiguous');
  assert.equal(rendered.text.includes('（aaaa）'), true);
  assert.equal(rendered.text.includes('（bbbb）'), true);
  const ambiguousResolution = renderPerspective(local, { ...baseView, mode: 'neutral' });
  assert.equal(ambiguousResolution.text.includes('（aaaa）'), true);
  assert.equal(ambiguousResolution.text.includes('（bbbb）'), true);
});

test('reported claims are never folded into the outer viewer/addressee pronouns', () => {
  const rec = record({
    claims: [claim({ actor: P.hx.id, target: P.xx.id, reported: true, layer: 1 })],
    utterances: [utterance({ rawQuote: '海星夸小小汐好看' })],
  });
  const recall = renderPerspective(rec, {
    ...baseView, mode: 'recall', viewerPersonId: P.xx.id, addresseePersonId: P.shengen.id,
  });
  assert.equal(recall.text, '转述：海星夸小小汐好看。');
  assert.equal(recall.usedPronouns.length, 0);
  const quote = renderPerspective(rec, { ...baseView, mode: 'quote' });
  assert.equal(quote.text, '晟恩说“海星夸小小汐好看”。');
});

test('English fallback renders names and neutral grammar without guessing pronouns', () => {
  const rec = record();
  const neutral = renderPerspective(rec, { ...baseView, language: 'en', mode: 'neutral' });
  assert.equal(neutral.text, '晟恩 夸 小小汐 好看.');
  const missing = renderPerspective(rec, { ...baseView, language: 'en', mode: 'recall' });
  assert.equal(missing.usedPronouns.length, 0);
});
