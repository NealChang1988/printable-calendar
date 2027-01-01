import {
  MONTHS,
  WEEKDAYS_SHORT,
  addDays,
  dailySlots,
  daysInMonth,
  formatLongDate,
  formatMonthYear,
  formatShortMd,
  formatTime12,
  formatWeekSpan,
  monthGrid,
  parseHHMM,
  parseISODate,
  quarterMonths,
  weekday,
  weekdayLabels,
  weekRange,
  yearlyMonths,
} from './dates.js';
import { holidaysForMonth, holidaysOn, usFederalHolidays } from './holidays.js';

/**
 * @typedef {import('./dates.js').WeekStart} WeekStart
 * @typedef {import('./paper.js').PaperSize} PaperSize
 * @typedef {import('./paper.js').Orientation} Orientation
 */

/**
 * @param {Record<string, string>} notes
 * @param {number} year
 * @param {number} month
 * @param {number} day
 */
function noteFor(notes, year, month, day) {
  const key = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  const value = notes[key] || '';
  return value.split('\n').slice(0, 3).join('\n');
}

/**
 * @param {object} settings
 * @param {number} settings.year
 * @param {number} settings.month
 * @param {WeekStart} settings.weekStart
 * @param {boolean} settings.holidays
 * @param {Record<string, string>} [settings.notes]
 * @param {boolean} [settings.weekendShade]
 * @param {string} [settings.style]
 */
export function monthlyModel(settings) {
  const labels = weekdayLabels(settings.weekStart);
  const holidayList = settings.holidays ? holidaysForMonth(settings.year, settings.month) : [];
  const notes = settings.notes || {};
  const weeks = monthGrid(settings.year, settings.month, settings.weekStart).map((week) =>
    week.map((day, index) => {
      if (day == null) return { day: null, weekday: labels[index], holiday: '', note: '', weekend: false };
      const dow = weekday(settings.year, settings.month, day);
      const holidayNames = [];
      for (const item of holidaysOn(holidayList, settings.year, settings.month, day)) {
        if (!holidayNames.includes(item.name)) holidayNames.push(item.name);
      }
      const holiday = holidayNames.join(', ');
      return {
        day,
        weekday: WEEKDAYS_SHORT[dow],
        holiday,
        note: noteFor(notes, settings.year, settings.month, day),
        weekend: dow === 0 || dow === 6,
      };
    }),
  );
  return {
    kind: 'monthly',
    title: formatMonthYear(settings.year, settings.month),
    year: settings.year,
    month: settings.month,
    labels,
    weeks,
    dayCount: daysInMonth(settings.year, settings.month),
    holidaysOn: Boolean(settings.holidays),
    weekendShade: settings.weekendShade !== false,
    style: settings.style || 'classic',
  };
}

/**
 * @param {object} settings
 * @param {number} settings.year
 * @param {number} settings.startMonth
 * @param {WeekStart} settings.weekStart
 * @param {boolean} settings.holidays
 */
export function yearlyModel(settings) {
  const months = yearlyMonths(settings.year, settings.startMonth).map((item) =>
    monthlyModel({
      year: item.year,
      month: item.month,
      weekStart: settings.weekStart,
      holidays: settings.holidays,
      notes: {},
      weekendShade: true,
      style: 'compact',
    }),
  );
  const first = months[0];
  const last = months[11];
  const title = first.year === last.year
    ? `${first.year} Yearly Calendar`
    : `${MONTHS[first.month - 1]} ${first.year} – ${MONTHS[last.month - 1]} ${last.year}`;
  const holidaysOn = Boolean(settings.holidays);
  return {
    kind: 'yearly',
    title,
    months,
    labels: weekdayLabels(settings.weekStart),
    holidaysOn,
    holidayLegend: holidaysOn ? yearlyHolidayLegend(months) : { title: '', entries: [] },
  };
}

const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/**
 * Deduplicated holiday legend rows for a yearly calendar model.
 * @param {Array<{ year: number, month: number, weeks: Array<Array<{ day: number | null, holiday: string }>> }>} months
 */
export function yearlyHolidayLegend(months) {
  const years = [...new Set(months.map((month) => month.year))];
  const spanYears = years.length > 1;
  const title = spanYears
    ? `US Holidays (${years[0]}\u2013${years[years.length - 1]})`
    : `US Holidays (${years[0]})`;
  /** @type {{ year: number, month: number, day: number, name: string, dateLabel: string, label: string }[]} */
  const entries = [];
  const seen = new Set();
  for (const month of months) {
    for (const cell of month.weeks.flat()) {
      if (cell.day == null || !cell.holiday) continue;
      for (const name of cell.holiday.split(', ')) {
        const key = `${month.year}-${month.month}-${cell.day}|${name}`;
        if (seen.has(key)) continue;
        seen.add(key);
        const dateLabel = spanYears
          ? `${MONTH_ABBR[month.month - 1]} ${cell.day}, ${month.year}`
          : `${MONTH_ABBR[month.month - 1]} ${cell.day}`;
        entries.push({
          year: month.year,
          month: month.month,
          day: cell.day,
          name,
          dateLabel,
          label: `${dateLabel} \u2014 ${name}`,
        });
      }
    }
  }
  return { title, entries };
}

/**
 * @param {object} settings
 * @param {string} settings.startDate
 * @param {WeekStart} settings.weekStart
 * @param {boolean} [settings.showTimes]
 * @param {number} [settings.weeks]
 */
export function weeklyCalendarModel(settings) {
  const range = weekRange(settings.startDate, settings.weekStart);
  if (!range) return null;
  const count = Math.min(4, Math.max(1, settings.weeks || 1));
  const pages = [];
  for (let i = 0; i < count; i += 1) {
    const start = addDays(range.start.year, range.start.month, range.start.day, i * 7);
    const week = weekRange(
      `${start.year}-${String(start.month).padStart(2, '0')}-${String(start.day).padStart(2, '0')}`,
      settings.weekStart,
    );
    if (!week) continue;
    pages.push({
      title: formatWeekSpan(week.start, week.end),
      days: week.days.map((date) => ({
        ...date,
        weekday: WEEKDAYS_SHORT[weekday(date.year, date.month, date.day)],
        label: `${WEEKDAYS_SHORT[weekday(date.year, date.month, date.day)]} ${date.day}`,
        longLabel: formatLongDate(date.year, date.month, date.day),
      })),
    });
  }
  return {
    kind: 'weekly-calendar',
    title: pages[0]?.title || '',
    pages,
    showTimes: Boolean(settings.showTimes),
  };
}

/**
 * @param {object} settings
 * @param {string} settings.startDate
 * @param {WeekStart} settings.weekStart
 * @param {boolean} settings.showTodo
 * @param {boolean} settings.showGoals
 * @param {boolean} settings.showNotes
 */
export function weeklyPlannerModel(settings) {
  const range = weekRange(settings.startDate, settings.weekStart);
  if (!range) return null;
  const side = [];
  if (settings.showTodo) side.push('To-Do');
  if (settings.showGoals) side.push('Goals');
  if (settings.showNotes) side.push('Notes');
  return {
    kind: 'weekly-planner',
    title: `Week of ${MONTHS[range.start.month - 1]} ${range.start.day}, ${range.start.year}`,
    days: range.days.map((date) => ({
      ...date,
      weekday: WEEKDAYS_SHORT[weekday(date.year, date.month, date.day)],
      label: `${WEEKDAYS_SHORT[weekday(date.year, date.month, date.day)]} ${date.day}`,
    })),
    side: side.slice(0, 3),
  };
}

/**
 * @param {object} settings
 * @param {{ name: string, day: string, start: string, end: string, room?: string }[]} settings.classes
 * @param {'weekdays' | 'full'} settings.daysMode
 * @param {string} settings.startTime
 * @param {string} settings.endTime
 */
export function classScheduleModel(settings) {
  const days = settings.daysMode === 'full'
    ? ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
    : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];
  let start = parseHHMM(settings.startTime) ?? 8 * 60;
  let end = parseHHMM(settings.endTime) ?? 18 * 60;
  const classes = (settings.classes || []).slice(0, 30).map((item, index) => ({
    ...item,
    index,
    startMin: parseHHMM(item.start) ?? 0,
    endMin: parseHHMM(item.end) ?? 0,
  }));
  for (const item of classes) {
    if (item.startMin < start) start = Math.floor(item.startMin / 30) * 30;
    if (item.endMin > end) end = Math.ceil(item.endMin / 30) * 30;
  }
  if (end <= start) end = start + 30;
  /** @type {number[]} */
  const slots = [];
  for (let t = start; t < end; t += 30) slots.push(t);
  /** @type {string[]} */
  const overlaps = [];
  for (let i = 0; i < classes.length; i += 1) {
    for (let j = i + 1; j < classes.length; j += 1) {
      const a = classes[i];
      const b = classes[j];
      if (a.day === b.day && a.startMin < b.endMin && b.startMin < a.endMin) {
        overlaps.push(`${a.name} overlaps ${b.name} on ${a.day}`);
      }
    }
  }
  return {
    kind: 'class-schedule',
    title: 'Weekly Class Schedule',
    days,
    slots,
    start,
    end,
    classes,
    overlaps,
  };
}

/** @param {string} text */
export function parseChecklistItems(text) {
  return text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 100);
}

/**
 * @param {object} settings
 * @param {string} settings.title
 * @param {string} settings.itemsText
 * @param {1 | 2} settings.columns
 */
export function checklistModel(settings) {
  const items = parseChecklistItems(settings.itemsText || '');
  const columns = settings.columns === 2 ? 2 : 1;
  const mid = columns === 2 ? Math.ceil(items.length / 2) : items.length;
  return {
    kind: 'checklist',
    title: settings.title || 'Checklist',
    columns,
    groups: columns === 2 ? [items.slice(0, mid), items.slice(mid)] : [items],
    items,
  };
}

/**
 * @param {string} text
 * @param {boolean} grouped
 */
export function parseGroceryItems(text, grouped) {
  const items = text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 150)
    .map((line) => {
      const split = line.split(':');
      if (grouped && split.length > 1) {
        return { category: split[0].trim() || 'Other', name: split.slice(1).join(':').trim() };
      }
      return { category: grouped ? 'Other' : '', name: line };
    })
    .filter((item) => item.name);
  if (!grouped) return [{ category: '', items: items.map((item) => item.name) }];
  /** @type {Map<string, string[]>} */
  const map = new Map();
  for (const item of items) {
    const list = map.get(item.category) || [];
    list.push(item.name);
    map.set(item.category, list);
  }
  return [...map.entries()].map(([category, names]) => ({ category, items: names }));
}

/**
 * @param {object} settings
 * @param {string} settings.itemsText
 * @param {boolean} settings.grouped
 */
export function groceryModel(settings) {
  return {
    kind: 'grocery',
    title: 'Grocery List',
    grouped: Boolean(settings.grouped),
    groups: parseGroceryItems(settings.itemsText || '', Boolean(settings.grouped)),
  };
}

/**
 * @param {object} settings
 * @param {number} settings.year
 * @param {number} settings.month
 * @param {string} settings.habitsText
 */
export function habitTrackerModel(settings) {
  const habits = (settings.habitsText || '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 20);
  const count = daysInMonth(settings.year, settings.month);
  return {
    kind: 'habit-tracker',
    title: formatMonthYear(settings.year, settings.month),
    days: Array.from({ length: count }, (_, i) => i + 1),
    habits,
  };
}

/**
 * @param {object} settings
 * @param {number} settings.year
 * @param {number} settings.quarter
 * @param {WeekStart} settings.weekStart
 * @param {boolean} settings.holidays
 */
export function quarterlyModel(settings) {
  const months = quarterMonths(settings.quarter).map((month) =>
    monthlyModel({
      year: settings.year,
      month,
      weekStart: settings.weekStart,
      holidays: settings.holidays,
      notes: {},
      weekendShade: true,
      style: 'compact',
    }),
  );
  return {
    kind: 'quarterly',
    title: `Q${settings.quarter} ${settings.year}`,
    months,
    labels: weekdayLabels(settings.weekStart),
    holidaysOn: Boolean(settings.holidays),
  };
}

/**
 * @param {object} settings
 * @param {string} settings.title
 * @param {string} settings.date
 * @param {number} settings.rows
 * @param {boolean} settings.priority
 */
export function todoModel(settings) {
  const date = settings.date ? parseISODate(settings.date) : null;
  const rows = Math.min(40, Math.max(1, Number(settings.rows) || 20));
  return {
    kind: 'todo',
    title: settings.title || 'To Do',
    dateLabel: date ? formatLongDate(date.year, date.month, date.day) : '',
    rows,
    priority: Boolean(settings.priority),
  };
}

/**
 * @param {object} settings
 * @param {string} settings.date
 * @param {string} settings.startTime
 * @param {string} settings.endTime
 * @param {30 | 60} settings.interval
 * @param {boolean} settings.showTodo
 * @param {boolean} settings.showNotes
 */
export function dailyPlannerModel(settings) {
  const date = parseISODate(settings.date);
  const slots = dailySlots(settings.startTime, settings.endTime, settings.interval);
  return {
    kind: 'daily-planner',
    title: date ? formatLongDate(date.year, date.month, date.day) : 'Daily Planner',
    slots: slots.map((value) => ({ minutes: value, label: formatTime12(value) })),
    showTodo: Boolean(settings.showTodo),
    showNotes: Boolean(settings.showNotes),
  };
}

/**
 * @param {object} settings
 * @param {string} settings.employeesText
 * @param {string} settings.startDate
 * @param {WeekStart} settings.weekStart
 * @param {Record<string, string>} [settings.shifts]
 */
export function workScheduleModel(settings) {
  const range = weekRange(settings.startDate, settings.weekStart);
  const employees = (settings.employeesText || '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, 40);
  if (!range) {
    return { kind: 'work-schedule', title: 'Week schedule', employees, days: [], shifts: settings.shifts || {} };
  }
  return {
    kind: 'work-schedule',
    title: `Week of ${MONTHS[range.start.month - 1]} ${range.start.day}, ${range.start.year}`,
    employees,
    days: range.days.map((date) => ({
      ...date,
      weekday: WEEKDAYS_SHORT[weekday(date.year, date.month, date.day)],
      label: `${WEEKDAYS_SHORT[weekday(date.year, date.month, date.day)]} ${formatShortMd(date)}`,
    })),
    shifts: settings.shifts || {},
  };
}

export { usFederalHolidays };
