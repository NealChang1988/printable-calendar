import { formatISO, localDateParts, weekRange } from './dates.js';

/**
 * Non-date settings for every tool. Date fields are filled from the visitor's
 * local calendar when a tool default object is built.
 */
export const STATIC_TOOL_DEFAULTS = {
  monthly: {
    year: 0, month: 0, weekStart: 'sunday', holidays: false, paper: 'letter', orientation: 'portrait',
    style: 'classic', weekendShade: true, notes: {},
  },
  yearly: {
    year: 0, startMonth: 1, weekStart: 'sunday', holidays: false, paper: 'letter', orientation: 'landscape', style: 'classic',
  },
  'weekly-calendar': {
    startDate: '', weekStart: 'sunday', showTimes: false, weeks: 1, paper: 'letter', orientation: 'portrait', style: 'classic',
  },
  'weekly-planner': {
    startDate: '', weekStart: 'monday', showTodo: true, showGoals: true, showNotes: true, paper: 'letter', orientation: 'landscape', style: 'classic',
  },
  'class-schedule': {
    daysMode: 'weekdays', startTime: '08:00', endTime: '18:00', paper: 'letter', orientation: 'landscape', style: 'classic',
    classes: [
      { name: 'Math', day: 'Mon', start: '09:00', end: '10:30', room: '' },
      { name: 'History', day: 'Wed', start: '13:00', end: '14:00', room: '' },
    ],
  },
  checklist: {
    title: 'Camping', columns: 2, paper: 'letter', orientation: 'portrait', style: 'classic',
    itemsText: 'Tent\nSleeping bag\nFlashlight\nWater bottles\nTrail map\nFirst aid kit',
  },
  grocery: {
    grouped: true, paper: 'letter', orientation: 'portrait', style: 'classic',
    itemsText: 'Produce: Apples\nDairy: Milk\nBread',
  },
  habit: {
    year: 0, month: 0, habitsText: 'Read\nWalk', paper: 'letter', orientation: 'landscape', style: 'classic',
  },
  quarterly: {
    year: 0, quarter: 0, weekStart: 'sunday', holidays: false, paper: 'letter', orientation: 'landscape', style: 'classic',
  },
  todo: {
    title: 'To Do', date: '', rows: 20, priority: true, paper: 'letter', orientation: 'portrait', style: 'classic',
  },
  'daily-planner': {
    date: '', startTime: '06:00', endTime: '22:00', interval: 60, showTodo: true, showNotes: true, paper: 'letter', orientation: 'portrait', style: 'classic',
  },
  'work-schedule': {
    employeesText: 'Amy\nBen\nCara', startDate: '', weekStart: 'monday', shifts: {}, paper: 'letter', orientation: 'landscape', style: 'classic',
  },
};

export const DATE_BEARING_TOOLS = [
  'monthly',
  'yearly',
  'quarterly',
  'habit',
  'weekly-calendar',
  'weekly-planner',
  'work-schedule',
  'todo',
  'daily-planner',
];

/**
 * YYYY-MM-DD from local getters, not from a UTC ISO timestamp.
 * @param {Date} [now]
 */
export function localISODate(now = new Date()) {
  return formatISO(localDateParts(now));
}

/** @param {Date} [now] */
export function localQuarter(now = new Date()) {
  return Math.floor(now.getMonth() / 3) + 1;
}

/**
 * Start date of the week that contains local today, using the tool's week start.
 * @param {Date} now
 * @param {'sunday' | 'monday'} weekStart
 */
export function weekStartISO(now, weekStart) {
  const range = weekRange(localISODate(now), weekStart);
  if (!range) return localISODate(now);
  return formatISO(range.start);
}

/**
 * Default settings for a tool, with date fields taken from the visitor's local date.
 * @param {string} tool
 * @param {Date} [now]
 */
export function toolDefaults(tool, now = new Date()) {
  const base = STATIC_TOOL_DEFAULTS[tool];
  if (!base) return null;
  const defaults = structuredClone(base);
  const parts = localDateParts(now);

  if (tool === 'monthly' || tool === 'habit') {
    defaults.year = parts.year;
    defaults.month = parts.month;
  }
  if (tool === 'yearly') {
    defaults.year = parts.year;
  }
  if (tool === 'quarterly') {
    defaults.year = parts.year;
    defaults.quarter = localQuarter(now);
  }
  if (tool === 'weekly-calendar' || tool === 'weekly-planner' || tool === 'work-schedule') {
    defaults.startDate = weekStartISO(now, defaults.weekStart);
  }
  if (tool === 'todo' || tool === 'daily-planner') {
    defaults.date = localISODate(now);
  }
  return defaults;
}

/**
 * Years present on saved or current tool state, used to expand picker bounds.
 * @param {Record<string, unknown>} [state]
 * @returns {number[]}
 */
export function yearsFromState(state) {
  if (!state || typeof state !== 'object') return [];
  /** @type {number[]} */
  const years = [];
  if (typeof state.year === 'number' && Number.isInteger(state.year)) years.push(state.year);
  for (const key of ['date', 'startDate']) {
    const value = state[key];
    if (typeof value !== 'string') continue;
    const match = /^(\d{4})-/.exec(value);
    if (match) years.push(Number(match[1]));
  }
  return years;
}
