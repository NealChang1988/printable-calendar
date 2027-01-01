import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { yearBounds, yearOptions } from '../src/lib/dates.js';
import {
  DATE_BEARING_TOOLS,
  localISODate,
  localQuarter,
  toolDefaults,
  weekStartISO,
  yearsFromState,
} from '../src/lib/defaults.js';
import { loadState, saveState } from '../src/client/storage.js';
import { weekRange } from '../src/lib/dates.js';

const SAMPLE_DATES = [
  new Date(2027, 0, 1),
  new Date(2028, 1, 29),
  new Date(2028, 6, 19),
  new Date(2026, 3, 15),
  new Date(2029, 9, 31),
  new Date(2030, 11, 25),
];

function installMemoryStorage() {
  const store = new Map();
  globalThis.localStorage = {
    getItem(key) {
      return store.has(key) ? store.get(key) : null;
    },
    setItem(key, value) {
      store.set(key, String(value));
    },
    removeItem(key) {
      store.delete(key);
    },
    clear() {
      store.clear();
    },
  };
  return store;
}

test('local ISO dates use local getters, including leap day and a future mid-year date', () => {
  assert.equal(localISODate(new Date(2028, 1, 29)), '2028-02-29');
  assert.equal(localISODate(new Date(2028, 6, 19)), '2028-07-19');
  assert.equal(localISODate(new Date(2027, 0, 1)), '2027-01-01');
  const late = new Date(2028, 6, 19, 23, 30, 0);
  assert.equal(localISODate(late), '2028-07-19');
  assert.equal(late.getFullYear(), 2028);
  assert.equal(late.getMonth() + 1, 7);
  assert.equal(late.getDate(), 19);
});

test('dynamic defaults for all 9 date-bearing tools follow the injected local date', () => {
  for (const now of SAMPLE_DATES) {
    const year = now.getFullYear();
    const month = now.getMonth() + 1;
    const iso = `${year}-${String(month).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;

    const monthly = toolDefaults('monthly', now);
    assert.equal(monthly.year, year);
    assert.equal(monthly.month, month);

    const yearly = toolDefaults('yearly', now);
    assert.equal(yearly.year, year);

    const quarterly = toolDefaults('quarterly', now);
    assert.equal(quarterly.year, year);
    assert.equal(quarterly.quarter, Math.floor(now.getMonth() / 3) + 1);
    assert.equal(localQuarter(now), quarterly.quarter);

    const habit = toolDefaults('habit', now);
    assert.equal(habit.year, year);
    assert.equal(habit.month, month);

    const weeklyCalendar = toolDefaults('weekly-calendar', now);
    assert.equal(weeklyCalendar.weekStart, 'sunday');
    assert.equal(weeklyCalendar.startDate, weekStartISO(now, 'sunday'));
    const sundayWeek = weekRange(iso, 'sunday');
    assert.equal(weeklyCalendar.startDate, `${sundayWeek.start.year}-${String(sundayWeek.start.month).padStart(2, '0')}-${String(sundayWeek.start.day).padStart(2, '0')}`);
    assert.equal(sundayWeek.days.some((day) => day.year === year && day.month === month && day.day === now.getDate()), true);

    const weeklyPlanner = toolDefaults('weekly-planner', now);
    assert.equal(weeklyPlanner.weekStart, 'monday');
    assert.equal(weeklyPlanner.startDate, weekStartISO(now, 'monday'));
    const plannerWeek = weekRange(iso, 'monday');
    assert.equal(plannerWeek.days.some((day) => day.year === year && day.month === month && day.day === now.getDate()), true);

    const work = toolDefaults('work-schedule', now);
    assert.equal(work.weekStart, 'monday');
    assert.equal(work.startDate, weekStartISO(now, 'monday'));
    const workWeek = weekRange(iso, 'monday');
    assert.equal(workWeek.days.some((day) => day.year === year && day.month === month && day.day === now.getDate()), true);

    const todo = toolDefaults('todo', now);
    assert.equal(todo.date, iso);

    const daily = toolDefaults('daily-planner', now);
    assert.equal(daily.date, iso);
  }

  assert.deepEqual(DATE_BEARING_TOOLS, [
    'monthly',
    'yearly',
    'quarterly',
    'habit',
    'weekly-calendar',
    'weekly-planner',
    'work-schedule',
    'todo',
    'daily-planner',
  ]);
});

test('week defaults keep today inside the displayed week on Sunday and Monday starts', () => {
  const friday = new Date(2027, 0, 1);
  assert.equal(weekStartISO(friday, 'sunday'), '2026-12-27');
  assert.equal(weekStartISO(friday, 'monday'), '2026-12-28');

  const leapTuesday = new Date(2028, 1, 29);
  assert.equal(weekStartISO(leapTuesday, 'sunday'), '2028-02-27');
  assert.equal(weekStartISO(leapTuesday, 'monday'), '2028-02-28');

  const midYearWednesday = new Date(2028, 6, 19);
  assert.equal(weekStartISO(midYearWednesday, 'sunday'), '2028-07-16');
  assert.equal(weekStartISO(midYearWednesday, 'monday'), '2028-07-17');
});

test('year dropdown range covers at least currentYear through currentYear + 3', () => {
  for (const now of SAMPLE_DATES) {
    const currentYear = now.getFullYear();
    const years = yearOptions(now);
    const bounds = yearBounds(now);
    assert.equal(bounds.min, Math.min(2025, currentYear - 1));
    assert.equal(bounds.max, currentYear + 3);
    assert.equal(years[0], bounds.min);
    assert.equal(years.at(-1), bounds.max);
    for (let year = currentYear; year <= currentYear + 3; year += 1) {
      assert.equal(years.includes(year), true, `missing ${year} for ${currentYear}`);
    }
  }

  const savedOutside = yearOptions(new Date(2028, 6, 19), [2022, 2035]);
  assert.equal(savedOutside.includes(2022), true);
  assert.equal(savedOutside.includes(2035), true);
  assert.equal(savedOutside[0], 2022);
  assert.equal(savedOutside.at(-1), 2035);
});

test('existing localStorage values win over dynamic defaults for every date-bearing tool', () => {
  installMemoryStorage();
  const now = new Date(2028, 6, 19);

  const savedByTool = {
    monthly: { year: 2026, month: 3, notes: { '2026-03-04': 'Keep note' }, paper: 'a4' },
    yearly: { year: 2024, startMonth: 7, holidays: true },
    quarterly: { year: 2025, quarter: 4, holidays: true },
    habit: { year: 2026, month: 2, habitsText: 'Stretch\nJournal' },
    'weekly-calendar': { startDate: '2026-05-10', weekStart: 'monday', weeks: 3 },
    'weekly-planner': { startDate: '2026-08-03', showTodo: false },
    'work-schedule': { startDate: '2026-11-02', employeesText: 'Dana', shifts: { 'Dana-2026-11-02': 'Off' } },
    todo: { date: '2026-09-09', title: 'Saved list', rows: 12 },
    'daily-planner': { date: '2026-12-24', interval: 30, showNotes: false },
  };

  for (const tool of DATE_BEARING_TOOLS) {
    const defaults = toolDefaults(tool, now);
    const empty = loadState(tool, defaults);
    assert.deepEqual(empty, defaults);

    saveState(tool, savedByTool[tool]);
    const loaded = loadState(tool, toolDefaults(tool, now));
    for (const [key, value] of Object.entries(savedByTool[tool])) {
      assert.deepEqual(loaded[key], value, `${tool} lost saved ${key}`);
    }
  }

  const monthly = loadState('monthly', toolDefaults('monthly', now));
  assert.equal(monthly.year, 2026);
  assert.equal(monthly.month, 3);
  assert.equal(monthly.notes['2026-03-04'], 'Keep note');
  assert.notEqual(monthly.year, now.getFullYear());
});

test('saved years outside the dynamic window expand picker bounds', () => {
  const now = new Date(2028, 6, 19);
  const extra = yearsFromState({ year: 2022, date: '2036-01-02', startDate: '2021-12-31' });
  assert.deepEqual(extra.sort((a, b) => a - b), [2021, 2022, 2036]);
  const years = yearOptions(now, extra);
  assert.equal(years.includes(2021), true);
  assert.equal(years.includes(2022), true);
  assert.equal(years.includes(2036), true);
  assert.equal(years.includes(2028), true);
  assert.equal(years.includes(2031), true);
});

test('default date helpers never format local dates with UTC ISO slicing', async () => {
  const files = [
    'src/lib/dates.js',
    'src/lib/defaults.js',
    'src/client/app.js',
    'src/client/storage.js',
  ];
  for (const file of files) {
    const source = await readFile(join(process.cwd(), file), 'utf8');
    assert.equal(/toISOString\(\)\s*\.slice\(\s*0\s*,\s*10\s*\)/.test(source), false, file);
  }
});
