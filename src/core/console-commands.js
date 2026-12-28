/**
 * Deterministic one-sentence console commands.
 *
 * This is intentionally a small, published grammar rather than an NLP model.
 * Chinese and English template families are supported; anything else returns
 * `wish-unparsed` so the caller can keep the entered form and fall back to
 * explicit controls. Parsing and the form both feed the same Host preview and
 * confirmation path, which performs all identity, revision and duplicate
 * checks.
 */

export const CONSOLE_COMMAND_LANGUAGES = Object.freeze(['zh', 'en']);
export const CONSOLE_COMMAND_EXAMPLES = Object.freeze({
  zh: [
    '给鲸鲸加一个总览',
    '把当前总览改成鲸鲸的小屋',
    '把第二页移到最前',
    '隐藏工作页',
    '恢复工作页',
    '只复制鱼鱼的卡片布局给鲸鲸',
    '把日记卡加到当前页',
  ],
  en: [
    'Add an overview for 鲸鲸',
    'Rename the current overview to 鲸鲸的小屋',
    'Move page 2 to the front',
    'Hide 工作页',
    'Show 工作页',
    'Copy only the card layout from 鱼鱼 to 鲸鲸',
    'Add the diary card to the current page',
  ],
});

const CARD_ALIASES = Object.freeze({
  source: ['source', '数据源'],
  rhythm: ['rhythm', '节律', '节律概览'],
  today: ['today', '今日'],
  'routine-summary': ['routine', '作息'],
  heartbeat: ['heartbeat', '心跳'],
  delivery: ['delivery', '投递'],
  'heartbeat-details': ['heartbeat details', 'heartbeat-detail', '心跳详情'],
  dream: ['dream', '梦', '梦境'],
  'legacy-mood': ['legacy mood', '旧心情'],
  dates: ['dates', '纪念日'],
  'mood-summary': ['mood', 'mood summary', '心情', '心情卡'],
  'f-diary-summary': ['diary', 'f diary', 'f-diary', '日记', '日记卡'],
  'autonomy-status': ['autonomy', '自主'],
  'life-status': ['life', 'life status', '自主生活', '生活'],
  'continuity-status': ['continuity', '个体连续性', '连续性'],
  'g-proactive': ['g proactive', 'g-proactive', '主动沟通', 'g 主动'],
  'j-knowledge': ['j knowledge', 'j-knowledge', '知识', 'j 知识'],
  'persona-status': ['persona', '人设'],
  modules: ['modules', '模块'],
  'sleep-summary': ['sleep', 'sleep summary', '睡眠'],
  'day-summary': ['day plan', 'day-summary', '小日子'],
  'dates-summary': ['dates summary', 'dates-summary', '纪念日摘要'],
  'overview-notes': ['overview notes', 'notes', '总览说明', '备注'],
});

const CURRENT_WORDS = new Set([
  '当前', '当前页', '当前总览', '当前视图', '当前页面', 'current', 'current page',
  'current overview', 'current view', 'the current page', 'the current overview',
]);

const trimPunctuation = (value) => String(value ?? '').trim().replace(/[。.!！]+$/u, '').trim();
const cleanName = (value) => trimPunctuation(value).replace(/^[「“"'《]+|[」”"'》]+$/gu, '').trim();
const currentOrName = (value) => {
  const name = cleanName(value);
  return CURRENT_WORDS.has(name.toLowerCase()) || CURRENT_WORDS.has(name) ? null : name;
};
const cleanCardName = (value) => cleanName(value).replace(/\s*卡片?$/u, '').replace(/\s+/g, ' ').trim();

export function resolveConsoleCardName(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  const normalized = cleanCardName(value).toLowerCase();
  for (const [id, aliases] of Object.entries(CARD_ALIASES)) {
    if (id === normalized || aliases.some((alias) => alias.toLowerCase() === normalized)) return id;
  }
  return null;
}

function positionOf(value) {
  const word = cleanName(value).toLowerCase();
  if (['最前', '顶部', '最前面', 'front', 'top', 'first'].includes(word)) return 'front';
  if (['最后', '末尾', '最后面', 'back', 'bottom', 'last'].includes(word)) return 'back';
  if (['前移', '前移一位', '前移一格', 'up', 'forward'].includes(word)) return 'up';
  if (['后移', '后移一位', '后移一格', 'down', 'backward'].includes(word)) return 'down';
  return null;
}

function cardFrom(aliasText) {
  const id = resolveConsoleCardName(aliasText);
  return id ? { ok: true, cardId: id } : { ok: false, code: 'unknown-card' };
}

/**
 * Parse the published templates. The returned `command` is intentionally
 * semantic (ids are resolved by the Host against the live directory), and
 * carries no permission or target identifiers supplied by the caller.
 */
export function parseConsoleCommand(input, options = {}) {
  if (typeof input !== 'string') return { ok: false, code: 'wish-required' };
  const text = input.replace(/[\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!text) return { ok: false, code: 'wish-required' };
  if (text.length > 500) return { ok: false, code: 'wish-too-long' };
  const lang = options.lang === 'en' ? 'en' : 'zh';
  let match;

  // Add an overview for an already-added fish. No new Host workspace/fish is
  // ever created from text.
  if ((match = /^(?:请)?(?:给|为)\s*(.+?)\s*(?:加|新建|添加|增加)(?:一个|一页|个)?\s*(?:总览|视图|页面)(?:[，,]\s*(?:名字?叫|命名为|叫)\s*(.+))?$/u.exec(text))
    || (match = /^(?:请)?(?:新建|添加|增加)(?:一个|一页)?\s*(.+?)\s*(?:的)?\s*(?:总览|视图|页面)(?:[，,]\s*(?:名字?叫|命名为|叫)\s*(.+))?$/u.exec(text))) {
    return { ok: true, lang, command: { type: 'add-view', targetName: cleanName(match[1]), ...(match[2] ? { label: cleanName(match[2]) } : {}) } };
  }
  if ((match = /^(?:please\s+)?add\s+(?:an?\s+)?(?:overview|view|page)\s+(?:for|to)\s+(.+?)(?:\s*[,;]\s*(?:named|called)\s+(.+))?$/iu.exec(text))
    || (match = /^(?:please\s+)?(?:create|make)\s+(?:an?\s+)?(?:overview|view)\s+for\s+(.+?)(?:\s*[,;]\s*(?:named|called)\s+(.+))?$/iu.exec(text))) {
    return { ok: true, lang, command: { type: 'add-view', targetName: cleanName(match[1]), ...(match[2] ? { label: cleanName(match[2]) } : {}) } };
  }

  // Rename.
  if ((match = /^(?:请)?把当前(?:总览|视图|页面)(?:改成|改名为|重命名为|命名为)\s*(.+)$/u.exec(text))) {
    return { ok: true, lang, command: { type: 'rename-view', targetName: null, label: cleanName(match[1]) } };
  }
  if ((match = /^(?:请)?把\s*(.+?)\s*(?:改名为|改成|重命名为|命名为)\s*(.+)$/u.exec(text))) {
    return { ok: true, lang, command: { type: 'rename-view', targetName: currentOrName(match[1]), label: cleanName(match[2]) } };
  }
  if ((match = /^(?:please\s+)?rename\s+(?:the\s+)?current\s+(?:overview|view|page)\s+to\s+(.+)$/iu.exec(text))) {
    return { ok: true, lang, command: { type: 'rename-view', targetName: null, label: cleanName(match[1]) } };
  }
  if ((match = /^(?:please\s+)?rename\s+(.+?)\s+to\s+(.+)$/iu.exec(text))) {
    return { ok: true, lang, command: { type: 'rename-view', targetName: currentOrName(match[1]), label: cleanName(match[2]) } };
  }

  // Move.
  if ((match = /^(?:请)?把\s*(.+?)\s*(?:移到|移动到|挪到|放到)\s*(最前|最前边|最前面|最后|最后边|最后面|顶部|末尾|front|top|back|bottom)[的]?$/iu.exec(text))) {
    const position = positionOf(match[2]);
    if (position) return { ok: true, lang, command: { type: 'move-view', targetName: currentOrName(match[1]), position } };
  }
  if ((match = /^(?:请)?把\s*(.+?)\s*(前移|后移)(?:一位|一格)?$/u.exec(text))) {
    const position = positionOf(match[2]);
    if (position) return { ok: true, lang, command: { type: 'move-view', targetName: currentOrName(match[1]), position } };
  }
  if ((match = /^(?:please\s+)?move\s+(.+?)\s+to\s+(?:the\s+)?(front|top|first|back|bottom|last)$/iu.exec(text))) {
    const position = positionOf(match[2]);
    if (position) return { ok: true, lang, command: { type: 'move-view', targetName: currentOrName(match[1]), position } };
  }
  if ((match = /^(?:please\s+)?move\s+(.+?)\s+(up|down)(?:\s+one)?$/iu.exec(text))) {
    const position = positionOf(match[2]);
    if (position) return { ok: true, lang, command: { type: 'move-view', targetName: currentOrName(match[1]), position } };
  }

  // Hide / restore (show).
  if (/^(?:请)?隐藏(?:当前)?(?:总览|视图|页面|标签)?$/u.test(text)) {
    return { ok: true, lang, command: { type: 'hide-view', targetName: null } };
  }
  if ((match = /^(?:请)?隐藏\s*(.+)$/u.exec(text))) {
    return { ok: true, lang, command: { type: 'hide-view', targetName: currentOrName(match[1]) } };
  }
  if ((match = /^(?:please\s+)?hide(?:\s+(?:the\s+)?(current|current\s+(?:overview|view|page)|.+?))?$/iu.exec(text))) {
    return { ok: true, lang, command: { type: 'hide-view', targetName: match[1] ? currentOrName(match[1]) : null } };
  }
  if (/^(?:请)?恢复(?:当前)?(?:总览|视图|页面|标签)?$/u.test(text)) {
    return { ok: true, lang, command: { type: 'restore-view', targetName: null } };
  }
  if ((match = /^(?:请)?(?:恢复|显示)\s*(.+)$/u.exec(text))) {
    return { ok: true, lang, command: { type: 'restore-view', targetName: currentOrName(match[1]) } };
  }
  if ((match = /^(?:please\s+)?(?:show|restore|unhide)(?:\s+(?:the\s+)?(current|current\s+(?:overview|view|page)|.+?))?$/iu.exec(text))) {
    return { ok: true, lang, command: { type: 'restore-view', targetName: match[1] ? currentOrName(match[1]) : null } };
  }

  // Copy only the layout from one view/fish to another.
  if ((match = /^(?:请)?(?:只)?复制\s*(.+?)\s*的\s*(?:卡片)?布局\s*(?:给|到)\s*(.+)$/u.exec(text))) {
    return { ok: true, lang, command: { type: 'copy-layout', sourceName: cleanName(match[1]), targetName: cleanName(match[2]) } };
  }
  if ((match = /^(?:please\s+)?copy\s+(?:only\s+)?(?:the\s+)?(?:card\s+)?layout\s+from\s+(.+?)\s+to\s+(.+?)$/iu.exec(text))) {
    return { ok: true, lang, command: { type: 'copy-layout', sourceName: cleanName(match[1]), targetName: cleanName(match[2]) } };
  }

  // Add a card to the current/explicit page.
  if ((match = /^(?:请)?把\s*(.+?)\s*卡(?:片)?\s*(?:加到|添加到|加入|放进)\s*(.+)$/u.exec(text))) {
    const card = cardFrom(match[1]);
    if (!card.ok) return card;
    // Keep the complete target text. The Host tries the full target first and
    // only then treats a trailing page word as grammar (R2-01).
    return { ok: true, lang, command: { type: 'add-card', cardId: card.cardId, targetName: currentOrName(match[2]) } };
  }
  if ((match = /^(?:请)?给\s*(当前(?:页|总览|视图)?|.+?)\s*(?:加|添加)(?:一张|一个)?\s*(.+?)\s*卡(?:片)?$/u.exec(text))) {
    const card = cardFrom(match[2]);
    if (!card.ok) return card;
    return { ok: true, lang, command: { type: 'add-card', cardId: card.cardId, targetName: currentOrName(match[1]) } };
  }
  if ((match = /^(?:please\s+)?add\s+(?:the\s+)?(.+?)\s+card\s+to\s+(?:the\s+)?(.+?)$/iu.exec(text))) {
    const card = cardFrom(match[1]);
    if (!card.ok) return card;
    return { ok: true, lang, command: { type: 'add-card', cardId: card.cardId, targetName: currentOrName(match[2]) } };
  }

  return { ok: false, code: 'wish-unparsed' };
}

export function consoleCommandCoverage() {
  return {
    languages: [...CONSOLE_COMMAND_LANGUAGES],
    model: 'deterministic-templates',
    fullNaturalLanguage: false,
    cases: ['add-view', 'rename-view', 'move-view', 'hide-view', 'restore-view', 'copy-layout', 'add-card'],
    examples: Object.fromEntries(CONSOLE_COMMAND_LANGUAGES.map((lang) => [lang, [...CONSOLE_COMMAND_EXAMPLES[lang]]])),
  };
}
