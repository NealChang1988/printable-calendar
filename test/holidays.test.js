import test from 'node:test';
import assert from 'node:assert/strict';
import { holidaysForMonth } from '../src/lib/holidays.js';

function namesOn(year, month, day) {
  return holidaysForMonth(year, month).filter((item) => item.day === day).map((item) => item.name);
}

test('2027 federal holidays match the spec examples', () => {
  assert.ok(namesOn(2027, 1, 1).includes("New Year's Day"));
  assert.ok(namesOn(2027, 1, 18).includes('Martin Luther King Jr. Day'));
  assert.ok(namesOn(2027, 7, 4).includes('Independence Day'));
  assert.ok(namesOn(2027, 11, 25).includes('Thanksgiving Day'));
});
