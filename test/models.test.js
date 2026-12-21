import test from 'node:test';
import assert from 'node:assert/strict';
import { classScheduleModel } from '../src/lib/models.js';

test('class schedule keeps the default range when every class fits', () => {
  const model = classScheduleModel({
    daysMode: 'weekdays',
    startTime: '08:00',
    endTime: '18:00',
    classes: [
      { name: 'Math', day: 'Mon', start: '09:00', end: '10:30', room: '' },
    ],
  });
  assert.equal(model.start, 8 * 60);
  assert.equal(model.end, 18 * 60);
  assert.equal(model.slots[0], 8 * 60);
  assert.equal(model.slots.at(-1), 17 * 60 + 30);
});

test('class schedule expands to include early and late classes', () => {
  const model = classScheduleModel({
    daysMode: 'weekdays',
    startTime: '08:00',
    endTime: '18:00',
    classes: [
      { name: 'Early Swim', day: 'Wed', start: '06:30', end: '07:30', room: '' },
      { name: 'Yoga', day: 'Tue', start: '18:00', end: '19:00', room: '' },
      { name: 'Evening Yoga', day: 'Tue', start: '19:00', end: '20:00', room: '' },
    ],
  });
  assert.equal(model.start, 6 * 60 + 30);
  assert.equal(model.end, 20 * 60);
  assert.equal(model.slots[0], 6 * 60 + 30);
  assert.ok(model.slots.includes(18 * 60));
  assert.ok(model.slots.includes(19 * 60));
  assert.equal(model.slots.at(-1), 19 * 60 + 30);
});
