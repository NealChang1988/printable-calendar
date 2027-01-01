import test from 'node:test';
import assert from 'node:assert/strict';
import { holidaysForMonth, holidaysOn, usFederalHolidays } from '../src/lib/holidays.js';
import { yearlyModel } from '../src/lib/models.js';
import { daysInMonth } from '../src/lib/dates.js';

function namesOn(year, month, day) {
  return holidaysForMonth(year, month).filter((item) => item.day === day).map((item) => item.name);
}

test('2027 federal holidays match the spec examples', () => {
  assert.ok(namesOn(2027, 1, 1).includes("New Year's Day"));
  assert.ok(namesOn(2027, 1, 18).includes('Martin Luther King Jr. Day'));
  assert.ok(namesOn(2027, 7, 4).includes('Independence Day'));
  assert.ok(namesOn(2027, 11, 25).includes('Thanksgiving Day'));
});

test('2027-12-31 lists New Year\'s Day (observed) once', () => {
  const names = namesOn(2027, 12, 31);
  assert.deepEqual(names, ["New Year's Day (observed)"]);
  assert.equal(names.filter((name) => name === "New Year's Day (observed)").length, 1);

  const yearly = yearlyModel({ year: 2027, startMonth: 1, weekStart: 'sunday', holidays: true });
  const december = yearly.months.find((month) => month.month === 12 && month.year === 2027);
  const cell = december.weeks.flat().find((item) => item.day === 31);
  assert.equal(cell.holiday, "New Year's Day (observed)");
  assert.equal(cell.holiday.includes("New Year's Day (observed), New Year's Day (observed)"), false);
});

test('no duplicate US holiday names on any date in 2026-2030', () => {
  for (let year = 2026; year <= 2030; year += 1) {
    const fromYearFn = usFederalHolidays(year);
    const yearKeys = fromYearFn.map((item) => `${item.year}-${item.month}-${item.day}|${item.name}`);
    assert.equal(new Set(yearKeys).size, yearKeys.length, `usFederalHolidays(${year}) has duplicate names`);

    for (let month = 1; month <= 12; month += 1) {
      const monthHolidays = holidaysForMonth(year, month);
      for (let day = 1; day <= daysInMonth(year, month); day += 1) {
        const names = holidaysOn(monthHolidays, year, month, day).map((item) => item.name);
        assert.equal(new Set(names).size, names.length, `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')} duplicates: ${names.join(', ')}`);
      }
    }

    const yearly = yearlyModel({ year, startMonth: 1, weekStart: 'sunday', holidays: true });
    for (const month of yearly.months) {
      for (const cell of month.weeks.flat()) {
        if (!cell.day || !cell.holiday) continue;
        const names = cell.holiday.split(', ');
        assert.equal(
          new Set(names).size,
          names.length,
          `${month.year}-${month.month}-${cell.day} yearly cell duplicates: ${cell.holiday}`,
        );
      }
    }
  }
});

test('Saturday New Year is observed on the previous December 31 only once', () => {
  const observed2028 = usFederalHolidays(2028).filter((item) => item.name === "New Year's Day (observed)");
  assert.equal(observed2028.some((item) => item.year === 2027 && item.month === 12 && item.day === 31), false);

  const observed2027 = usFederalHolidays(2027).filter((item) => (
    item.year === 2027 && item.month === 12 && item.day === 31 && item.name === "New Year's Day (observed)"
  ));
  assert.equal(observed2027.length, 1);
});
