import test from 'node:test';
import assert from 'node:assert/strict';
import {
  dailySlots,
  daysInMonth,
  formatLongDate,
  formatWeekSpan,
  isLeapYear,
  monthGrid,
  weekRange,
  weekday,
  yearlyMonths,
} from '../src/lib/dates.js';
import { habitTrackerModel, quarterlyModel as quarterModel, weeklyCalendarModel } from '../src/lib/models.js';

test('January 2027 Sunday start places Friday 1 and Sunday 31', () => {
  assert.equal(weekday(2027, 1, 1), 5);
  const weeks = monthGrid(2027, 1, 'sunday');
  assert.deepEqual(weeks[0], [null, null, null, null, null, 1, 2]);
  assert.equal(weeks.at(-1)[0], 31);
  assert.equal(daysInMonth(2027, 1), 31);
});

test('January 2027 Monday start places Friday 1, Saturday 2, Sunday 3', () => {
  const weeks = monthGrid(2027, 1, 'monday');
  assert.deepEqual(weeks[0], [null, null, null, null, 1, 2, 3]);
});

test('February 2028 is a leap month ending Tuesday 29', () => {
  assert.equal(isLeapYear(2028), true);
  assert.equal(daysInMonth(2028, 2), 29);
  assert.equal(weekday(2028, 2, 1), 2);
  assert.equal(weekday(2028, 2, 29), 2);
});

test('weekly range for 2027-01-06', () => {
  const sunday = weekRange('2027-01-06', 'sunday');
  assert.equal(formatWeekSpan(sunday.start, sunday.end), 'January 3 – January 9, 2027');
  assert.equal(sunday.days[0].day, 3);
  assert.equal(sunday.days[6].day, 9);
  const monday = weekRange('2027-01-06', 'monday');
  assert.equal(formatWeekSpan(monday.start, monday.end), 'January 4 – January 10, 2027');
});

test('yearly start month July 2027 runs through June 2028', () => {
  const months = yearlyMonths(2027, 7);
  assert.equal(months.length, 12);
  assert.deepEqual(months[0], { year: 2027, month: 7 });
  assert.deepEqual(months[11], { year: 2028, month: 6 });
});

test('Q2 is April May June', () => {
  const model = quarterModel({ year: 2027, quarter: 2, weekStart: 'sunday', holidays: false });
  assert.equal(model.title, 'Q2 2027');
  assert.deepEqual(model.months.map((month) => month.title), ['April 2027', 'May 2027', 'June 2027']);
  assert.equal(weekday(2027, 4, 1), 4);
  assert.equal(weekday(2027, 5, 1), 6);
  assert.equal(weekday(2027, 6, 1), 2);
});

test('habit tracker February columns', () => {
  assert.equal(habitTrackerModel({ year: 2027, month: 2, habitsText: 'Read\nWalk' }).days.length, 28);
  assert.equal(habitTrackerModel({ year: 2028, month: 2, habitsText: 'Read\nWalk' }).days.length, 29);
});

test('daily planner row counts', () => {
  assert.equal(dailySlots('06:00', '22:00', 60).length, 17);
  assert.equal(dailySlots('06:00', '22:00', 30).length, 33);
  assert.equal(formatLongDate(2027, 1, 4), 'Monday, January 4, 2027');
});

test('weekly calendar model titles', () => {
  const model = weeklyCalendarModel({ startDate: '2027-01-06', weekStart: 'sunday' });
  assert.equal(model.title, 'January 3 – January 9, 2027');
});
