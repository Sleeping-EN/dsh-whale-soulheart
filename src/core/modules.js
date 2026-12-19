/**
 * Shared descriptions for the A–H modules.
 *
 * These are definitions from the documentation protocol, not runtime
 * capabilities. The prototype renders this list and marks every module as
 * "documented only".
 */
export const MODULES = Object.freeze([
  {
    id: 'A',
    slug: 'rhythm',
    name: { zh: '作息与心跳', en: 'Routines & heartbeat' },
    summary: {
      zh: '约定睡眠与清醒时段，并按随机间隔预约下一次心跳。',
      en: 'Sleep and wake windows, with a heartbeat scheduled at random intervals.',
    },
    state: 'documented',
    requiresMemory: false,
  },
  {
    id: 'B',
    slug: 'dreams',
    name: { zh: '梦与睡眠', en: 'Dreams & sleep' },
    summary: {
      zh: '在睡眠时段做梦，醒来后记录梦与睡眠质量。',
      en: 'Dreams during sleep, recorded on waking with sleep quality.',
    },
    state: 'documented',
    requiresMemory: false,
  },
  {
    id: 'C',
    slug: 'mood',
    name: { zh: '心情', en: 'Mood' },
    summary: {
      zh: '记录当天心情，让它随经历和梦境变化，并延续到第二天。',
      en: 'A mood record that can change with the day and carry into tomorrow.',
    },
    state: 'documented',
    requiresMemory: false,
  },
  {
    id: 'D',
    slug: 'small-days',
    name: { zh: '小日子', en: 'Small days' },
    summary: {
      zh: '今天给自己留一件小事，再留一个明天想问的问题。',
      en: 'One small plan for today and one question for tomorrow.',
    },
    state: 'documented',
    requiresMemory: false,
  },
  {
    id: 'E',
    slug: 'dates',
    name: { zh: '纪念日', en: 'Dates' },
    summary: {
      zh: '用 dates 记录生日、纪念日、截止日等重要的日子。',
      en: 'Important days kept in the dates list.',
    },
    state: 'documented',
    requiresMemory: false,
  },
  {
    id: 'F',
    slug: 'diary',
    name: { zh: '日记', en: 'Diary' },
    summary: {
      zh: '在愿意时用 memory_save 写一篇给自己的日记。',
      en: 'A diary entry written with memory_save when the assistant wants to.',
    },
    state: 'documented',
    requiresMemory: true,
  },
  {
    id: 'G',
    slug: 'style',
    name: { zh: '主动沟通风格', en: 'Proactive style' },
    summary: {
      zh: '约定平时、想念、疲倦时的间隔与表达方式。',
      en: 'Preferred pacing and tone for proactive messages.',
    },
    state: 'documented',
    requiresMemory: false,
  },
  {
    id: 'H',
    slug: 'memory',
    name: { zh: '记忆联动', en: 'Memory integration' },
    summary: {
      zh: '按需检索记忆，并在睡前写一条当天小记。',
      en: 'On-demand memory recall and an optional nightly note.',
    },
    state: 'documented',
    requiresMemory: true,
  },
]);

export const MODULE_IDS = Object.freeze(MODULES.map((module) => module.id));
