import assert from 'node:assert/strict';
import test from 'node:test';
import { estimateOvulation, parseTracker, summarize, todayDate } from '../src/cycles.js';

const today = '2027-03-10';
const history = '- 2026-12-07\n- 2027-01-04\n- 2027-02-01\n- 2027-03-01';

test('three included cycles enable the range and two hide it without losing the period date', () => {
  const state = parseTracker(history);
  for (let count = 0; count <= 3; count++) {
    summarize(state, today).rows.forEach(({ key }, i) => state.choices.set(key, i < count));
    const summary = summarize(state, today);
    assert.equal(summary.estimate, count ? '2027-03-29' : undefined);
    assert.deepEqual(estimateOvulation(summary, today), count < 3 ? null : {
      start: '2027-03-13', end: '2027-03-19', central: '2027-03-15', daysUntil: 5, past: false,
    });
  }
  state.choices.set('2027-02-01 → 2027-03-01', false);
  assert.equal(estimateOvulation(summarize(state, today), today), null);
});

test('excluding a flagged cycle moves both forecasts', () => {
  const state = parseTracker('- 2026-11-09\n' + history.replace('03-01', '03-05'));
  for (const include of [true, false]) {
    state.choices.set('2027-02-01 → 2027-03-05', include);
    const summary = summarize(state, today);
    assert.equal(summary.estimate, include ? '2027-04-03' : '2027-04-02');
    const range = estimateOvulation(summary, today);
    assert.equal(range.central, include ? '2027-03-20' : '2027-03-19');
    assert.equal(range.start, include ? '2027-03-18' : '2027-03-17');
    assert.equal(range.end, include ? '2027-03-24' : '2027-03-23');
  }
});

test('past only after the inclusive end, even when the central date has passed', () => {
  const summary = summarize(parseTracker(history), today);
  for (const day of [15, 16, 19, 20, 31]) {
    const range = estimateOvulation(summary, '2027-03-' + day);
    assert.equal(range.past, day > 19);
    assert.equal(range.daysUntil, 15 - day);
    assert.equal(range.end, '2027-03-19');
  }
});

test('calendar offsets span year, leap day and clock changes', () => {
  for (const [estimate, start, end] of [
    ['2027-01-14', '2026-12-29', '2027-01-04'],
    ['2028-03-16', '2028-02-29', '2028-03-06'],
    ['2027-04-10', '2027-03-25', '2027-03-31'],
  ]) {
    const range = estimateOvulation({ count: 3, estimate, last: '2026-12-01' }, today);
    assert.equal(range.start, start);
    assert.equal(range.end, end);
  }
});

test('short cycles suppress inconsistent dates and fractional means round once', () => {
  const short = summarize(parseTracker('- 2027-01-01\n- 2027-01-11\n- 2027-01-21\n- 2027-01-31'), today);
  assert.equal(short.estimate, '2027-02-10');
  assert.equal(estimateOvulation(short, today), null);
  const rounded = summarize(parseTracker(history + '\n- 2027-03-31'), today);
  assert.equal(rounded.mean, 28.5);
  assert.equal(rounded.estimate, '2027-04-29');
  assert.equal(estimateOvulation(rounded, today).central, '2027-04-15');
});

test('extended forecasts preserve period statistics and omit ovulation', () => {
  for (const [source, expected] of [
    ['- 9999-10-29\n- 9999-11-14\n- 9999-11-30\n- 9999-12-16', '+010000-01-01'],
    ['- 2026-01-01\n- 2026-01-29\n- 2026-02-26\n- 9999-12-01', '+012657-11-20'],
  ]) {
    const summary = summarize(parseTracker(source), today);
    assert.equal(summary.estimate, expected);
    assert.equal(summary.rows.length, 3);
    assert.equal(summary.count, 3);
    assert.equal(estimateOvulation(summary, today), null);
    assert.throws(() => parseTracker('- ' + expected), /invalid/);
  }
});

test('the last four-digit forecast allows a range starting on the latest period', () => {
  const state = parseTracker('- 9999-10-28\n- 9999-11-13\n- 9999-11-29\n- 9999-12-15');
  const summary = summarize(state, '9999-12-15');
  assert.equal(summary.estimate, '9999-12-31');
  assert.deepEqual(estimateOvulation(summary, '9999-12-15'), {
    start: '9999-12-15', end: '9999-12-21', central: '9999-12-17', daysUntil: 2, past: false,
  });
});

test('local dates preserve leading zeros in the year', () => {
  assert.equal(todayDate(new Date(999, 0, 2)), '0999-01-02');
});
