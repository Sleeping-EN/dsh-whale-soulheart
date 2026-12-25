/**
 * Deterministic first-pass classifier for persona wishes.
 *
 * This is intentionally conservative: it never promotes an ambiguous or
 * temporary wish into a persistent preference. The result is a suggestion for
 * preview/confirmation, not an action. Callers that need to persist a final
 * preference must still go through the persona preview -> user confirmation
 * pipeline.
 */
export function classifyPersonaWish(text) {
  const raw = typeof text === 'string' ? text.trim() : '';
  if (!raw) return { ok: false, code: 'empty-wish' };
  if (raw.length > 2000) return { ok: false, code: 'wish-too-long' };

  if (/开玩笑|逗你|说着玩|哈哈|just\s+kidding|\bjk\b|\bjoke\b/i.test(raw)) {
    return {
      ok: true, kind: 'joke', persisted: false, scope: 'none',
      summary: '像玩笑或试探，不当作长期偏好；若你认真想改，请在确认前改写为明确要求。',
    };
  }
  const temporary = /今晚|今天|这次|这一次|只此一次|暂时|一会儿|等会|稍后|this time|tonight|temporar/i.test(raw);
  const longTerm = /以后|今后|平时|从现在起|从现在开始|一直|始终|长期|from now on|from today on|always|in the future/i.test(raw);
  const workScope = /工作|上班|开工|做事|职场|work/i.test(raw);

  if (temporary && !longTerm) {
    return {
      ok: true, kind: 'temporary', persisted: false, scope: workScope ? 'work' : 'temporary',
      summary: '像只对当前这段对话/这次场景有效的临时表达；不会写成长期规则，也不会修改人设账本。',
    };
  }
  if (longTerm) {
    return {
      ok: true, kind: 'long_term', persisted: false, scope: workScope ? 'work' : 'global',
      summary: workScope
        ? '像长期的工作场景偏好；只影响工作场景，需预览并确认后才保存。'
        : '像长期偏好；会修改已确认的人设配置，需预览并确认后才保存。',
    };
  }
  return {
    ok: true, kind: 'ambiguous', persisted: false, scope: 'unresolved',
    summary: '还分不清是临场表达、长期修改还是玩梗；先询问对象与范围，或将原话改写为明确更改后再预览。',
  };
}

/**
 * Date/fact attribution helper for the D/E sample set. A first-person
 * possessive is attributed to the speaker; a named third party is not. A
 * bare "today" without an owner must not be migrated or assigned silently.
 * This is a classifier only; no date record is written here.
 */
export function classifyOccasionOwner(text, speaker = null) {
  const raw = typeof text === 'string' ? text.trim() : '';
  if (!raw) return { ok: false, code: 'empty-occasion', write: false };
  const recorder = typeof speaker === 'string' && speaker.length > 0 ? speaker : null;
  const base = { write: false, recorder, remindee: null, reminders: false };
  if (/(?:今天.*(?:我们|咱们|咱俩|我俩).*(?:纪念日|生日|满月|anniversary|birthday))|(?:今天.*(?:和|与|跟).*(?:我|我们).*(?:纪念日|生日|满月)|今天.*(?:我|我们).*(?:和|与|跟).*(?:纪念日|生日|满月))/i.test(raw)) {
    return {
      ...base, ok: true, owner: 'shared', shared: true, subject: 'shared', participants: recorder ? [recorder, 'other_named'] : ['speaker', 'other_named'],
      reason: '原话明确是共同日期；只作归属判定，不创建提醒或日期记录，参与者的具体身份仍需确认。',
    };
  }
  const named = raw.match(/^今天是\s*(.+?)(?:的)?(生日|满月|纪念日|周年纪念日|周年|anniversary|birthday)\s*$/i);
  if (named) {
    const subject = named[1].trim();
    if (/^我$/.test(subject)) {
      return { ...base, ok: true, owner: 'speaker', subject: recorder, shared: false, participants: recorder ? [recorder] : ['speaker'], reason: '第一人称生日归属说话者；仍需用户确认后才可作为日期记录。' };
    }
    if (/(?:你|您|他|她|它|他们|她们)/.test(subject)) {
      return { ...base, ok: true, owner: 'ambiguous', shared: false, subject: null, participants: [], reason: '第二/第三人称指代可能随对话改变；先问清是谁的日子与说话者关系，不能直接迁移。' };
    }
    if (/(什么|哪|谁|几|吗|呢|？|\?)/.test(subject)) {
      return { ...base, ok: true, owner: 'ambiguous', shared: false, subject: null, participants: [], reason: '没有稳定的主语；先问清是谁的日子。' };
    }
    return {
      ...base, ok: true, owner: 'other_named', subject, shared: false, participants: [subject],
      reason: '按原话是命名对象的纪念日，不自动归给说话者或共同日期。',
    };
  }
  if (/今天是我的生日|今天是我生日|today is my birthday/i.test(raw)) {
    return { ...base, ok: true, owner: 'speaker', subject: recorder, shared: false, participants: recorder ? [recorder] : ['speaker'], reason: '第一人称生日归属说话者；仍需用户确认后才可作为日期记录。' };
  }
  if (/今天.*(?:生日|满月|纪念日|日子|anniversary|birthday)/i.test(raw)) {
    return { ...base, ok: true, owner: 'ambiguous', subject: null, shared: null, participants: [], reason: '句子没有稳定的第一人称/命名主语；先问清是谁的日子，不能从“我/你/昵称”猜测。' };
  }
  return { ...base, ok: true, owner: 'unclassified', subject: null, shared: null, participants: [], reason: '没有可确认的归属。' };
}
