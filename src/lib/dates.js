/** @typedef {'sunday' | 'monday'} WeekStart */

export const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
];

export const WEEKDAYS_LONG = [
  'Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday',
];

export const WEEKDAYS_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** Historical floor for the year picker. Dynamic bounds may start earlier. */
export const YEAR_MIN = 2025;

/**
 * Local calendar parts. Uses local getters, never UTC ISO slicing.
 * @param {Date} [now]
 */
export function localDateParts(now = new Date()) {
  return {
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    day: now.getDate(),
  };
}

/**
 * Inclusive year range for pickers and date inputs:
 * from Math.min(2025, currentYear - 1) through currentYear + 3,
 * expanded to include any extra years (for example a saved localStorage year).
 * @param {Date} [now]
 * @param {number[]} [extraYears]
 */
export function yearBounds(now = new Date(), extraYears = []) {
  const currentYear = now.getFullYear();
  let min = Math.min(YEAR_MIN, currentYear - 1);
  let max = currentYear + 3;
  for (const year of extraYears) {
    const value = Number(year);
    if (!Number.isInteger(value)) continue;
    if (value < min) min = value;
    if (value > max) max = value;
  }
  return { min, max };
}

/**
 * @param {Date} [now]
 * @param {number[]} [extraYears]
 * @returns {number[]}
 */
export function yearOptions(now = new Date(), extraYears = []) {
  const { min, max } = yearBounds(now, extraYears);
  /** @type {number[]} */
  const years = [];
  for (let year = min; year <= max; year += 1) years.push(year);
  return years;
}

/**
 * @param {number} year
 * @param {number} month 1-12
 */
export function daysInMonth(year, month) {
  return new Date(year, month, 0).getDate();
}

/** @param {number} year */
export function isLeapYear(year) {
  return daysInMonth(year, 2) === 29;
}

/**
 * Local calendar weekday. 0 = Sunday.
 * @param {number} year
 * @param {number} month
 * @param {number} day
 */
export function weekday(year, month, day) {
  return new Date(year, month - 1, day).getDay();
}

/**
 * @param {number} year
 * @param {number} month
 * @param {number} day
 * @param {number} delta
 */
export function addDays(year, month, day, delta) {
  const next = new Date(year, month - 1, day + delta);
  return { year: next.getFullYear(), month: next.getMonth() + 1, day: next.getDate() };
}

/** @param {string} iso */
export function parseISODate(iso) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > daysInMonth(year, month)) return null;
  return { year, month, day };
}

/** @param {{ year: number, month: number, day: number }} date */
export function formatISO(date) {
  return `${date.year}-${String(date.month).padStart(2, '0')}-${String(date.day).padStart(2, '0')}`;
}

/** @param {WeekStart} weekStart */
export function weekdayLabels(weekStart) {
  return weekStart === 'monday'
    ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
    : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
}

/**
 * @param {number} year
 * @param {number} month
 * @param {WeekStart} weekStart
 * @returns {(number | null)[][]}
 */
export function monthGrid(year, month, weekStart) {
  const startDow = weekStart === 'monday' ? 1 : 0;
  const lead = (weekday(year, month, 1) - startDow + 7) % 7;
  const total = daysInMonth(year, month);
  /** @type {(number | null)[]} */
  const cells = [];
  for (let i = 0; i < lead; i += 1) cells.push(null);
  for (let day = 1; day <= total; day += 1) cells.push(day);
  while (cells.length % 7 !== 0) cells.push(null);
  /** @type {(number | null)[][]} */
  const weeks = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/**
 * @param {string} iso
 * @param {WeekStart} weekStart
 */
export function weekRange(iso, weekStart) {
  const date = parseISODate(iso);
  if (!date) return null;
  const startDow = weekStart === 'monday' ? 1 : 0;
  const diff = (weekday(date.year, date.month, date.day) - startDow + 7) % 7;
  const start = addDays(date.year, date.month, date.day, -diff);
  const days = [];
  for (let i = 0; i < 7; i += 1) days.push(addDays(start.year, start.month, start.day, i));
  return { start, end: days[6], days };
}

/**
 * @param {{ year: number, month: number, day: number }} start
 * @param {{ year: number, month: number, day: number }} end
 */
export function formatWeekSpan(start, end) {
  if (start.year !== end.year) {
    return `${MONTHS[start.month - 1]} ${start.day}, ${start.year} – ${MONTHS[end.month - 1]} ${end.day}, ${end.year}`;
  }
  return `${MONTHS[start.month - 1]} ${start.day} – ${MONTHS[end.month - 1]} ${end.day}, ${end.year}`;
}

/**
 * @param {number} year
 * @param {number} startMonth
 */
export function yearlyMonths(year, startMonth) {
  /** @type {{ year: number, month: number }[]} */
  const months = [];
  for (let i = 0; i < 12; i += 1) {
    const index = startMonth - 1 + i;
    months.push({ year: year + Math.floor(index / 12), month: (index % 12) + 1 });
  }
  return months;
}

/** @param {number} quarter 1-4 */
export function quarterMonths(quarter) {
  const start = (quarter - 1) * 3 + 1;
  return [start, start + 1, start + 2];
}

/**
 * @param {string} startHHMM
 * @param {string} endHHMM
 * @param {number} intervalMin
 */
export function dailySlots(startHHMM, endHHMM, intervalMin) {
  const start = parseHHMM(startHHMM);
  const end = parseHHMM(endHHMM);
  if (start == null || end == null || end < start || intervalMin <= 0) return [];
  /** @type {number[]} */
  const slots = [];
  for (let t = start; t <= end && slots.length < 48; t += intervalMin) slots.push(t);
  return slots;
}

/** @param {string} value */
export function parseHHMM(value) {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (hours > 23 || minutes > 59) return null;
  return hours * 60 + minutes;
}

/** @param {number} minutes */
export function formatTime12(minutes) {
  const rawHours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  const suffix = rawHours >= 12 ? 'PM' : 'AM';
  const hours = rawHours % 12 === 0 ? 12 : rawHours % 12;
  return `${hours}:${String(mins).padStart(2, '0')} ${suffix}`;
}

/**
 * @param {number} year
 * @param {number} month
 * @param {number} day
 */
export function formatLongDate(year, month, day) {
  return `${WEEKDAYS_LONG[weekday(year, month, day)]}, ${MONTHS[month - 1]} ${day}, ${year}`;
}

/** @param {number} year @param {number} month */
export function formatMonthYear(year, month) {
  return `${MONTHS[month - 1]} ${year}`;
}

/**
 * @param {{ year: number, month: number, day: number }} date
 */
export function formatShortMd(date) {
  return `${date.month}/${date.day}`;
}

/**
 * @param {number} year
 * @param {Date} [now]
 * @param {number[]} [extraYears]
 */
export function clampYear(year, now = new Date(), extraYears = []) {
  const { min, max } = yearBounds(now, extraYears);
  if (year < min) return min;
  if (year > max) return max;
  return year;
}
