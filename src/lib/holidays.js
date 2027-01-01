import { addDays, weekday } from './dates.js';

/**
 * @typedef {{ year: number, month: number, day: number, name: string, observed: boolean }} Holiday
 */

/**
 * @param {number} year
 * @param {number} month
 * @param {number} weekdayIndex
 * @param {number} n
 */
function nthWeekday(year, month, weekdayIndex, n) {
  const first = weekday(year, month, 1);
  return 1 + ((weekdayIndex - first + 7) % 7) + (n - 1) * 7;
}

/**
 * @param {number} year
 * @param {number} month
 * @param {number} weekdayIndex
 */
function lastWeekday(year, month, weekdayIndex) {
  const last = new Date(year, month, 0).getDate();
  const lastDow = weekday(year, month, last);
  return last - ((lastDow - weekdayIndex + 7) % 7);
}

/**
 * Saturday holidays observe Friday; Sunday holidays observe Monday.
 * New Year's Day on Saturday is observed on December 31 of the previous year.
 * @param {number} year
 * @param {number} month
 * @param {number} day
 */
export function observedDate(year, month, day) {
  const dow = weekday(year, month, day);
  if (dow === 6) return addDays(year, month, day, -1);
  if (dow === 0) return addDays(year, month, day, 1);
  return { year, month, day };
}

/**
 * United States federal holidays for a calendar year, including observed dates
 * when they fall on a different day.
 * @param {number} year
 * @returns {Holiday[]}
 */
export function usFederalHolidays(year) {
  /** @type {{ month: number, day: number, name: string }[]} */
  const actual = [
    { month: 1, day: 1, name: "New Year's Day" },
    { month: 1, day: nthWeekday(year, 1, 1, 3), name: 'Martin Luther King Jr. Day' },
    { month: 2, day: nthWeekday(year, 2, 1, 3), name: "Washington's Birthday" },
    { month: 5, day: lastWeekday(year, 5, 1), name: 'Memorial Day' },
    { month: 6, day: 19, name: 'Juneteenth National Independence Day' },
    { month: 7, day: 4, name: 'Independence Day' },
    { month: 9, day: nthWeekday(year, 9, 1, 1), name: 'Labor Day' },
    { month: 10, day: nthWeekday(year, 10, 1, 2), name: 'Columbus Day' },
    { month: 11, day: 11, name: 'Veterans Day' },
    { month: 11, day: nthWeekday(year, 11, 4, 4), name: 'Thanksgiving Day' },
    { month: 12, day: 25, name: 'Christmas Day' },
  ];

  /** @type {Holiday[]} */
  const holidays = [];
  for (const item of actual) {
    holidays.push({ year, month: item.month, day: item.day, name: item.name, observed: false });
    const observed = observedDate(year, item.month, item.day);
    if (observed.year !== year || observed.month !== item.month || observed.day !== item.day) {
      // Keep observed dates that fall in this holiday year. A Saturday New Year's
      // Day is observed on December 31 of the previous year; that date is added
      // once by the previous year's next-New-Year block below.
      if (observed.year === year) {
        holidays.push({
          year: observed.year,
          month: observed.month,
          day: observed.day,
          name: `${item.name} (observed)`,
          observed: true,
        });
      }
    }
  }

  const nextNewYearObserved = observedDate(year + 1, 1, 1);
  if (nextNewYearObserved.year === year) {
    holidays.push({
      year,
      month: nextNewYearObserved.month,
      day: nextNewYearObserved.day,
      name: "New Year's Day (observed)",
      observed: true,
    });
  }

  return holidays;
}

/**
 * @param {Holiday[]} holidays
 * @param {number} year
 * @param {number} month
 * @param {number} day
 */
export function holidaysOn(holidays, year, month, day) {
  return dedupeHolidayNames(holidays.filter((item) => item.year === year && item.month === month && item.day === day));
}

/**
 * @param {number} year
 * @param {number} month
 */
export function holidaysForMonth(year, month) {
  const years = [year - 1, year, year + 1];
  const items = years.flatMap((value) => usFederalHolidays(value)).filter((item) => item.year === year && item.month === month);
  return dedupeHolidayNames(items);
}

/**
 * Keep the first holiday of each name on a given date.
 * @param {Holiday[]} holidays
 * @returns {Holiday[]}
 */
export function dedupeHolidayNames(holidays) {
  const seen = new Set();
  /** @type {Holiday[]} */
  const unique = [];
  for (const item of holidays) {
    const key = `${item.year}-${item.month}-${item.day}|${item.name}`;
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(item);
  }
  return unique;
}
