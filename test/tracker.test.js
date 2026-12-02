import assert from 'node:assert/strict';
import test from 'node:test';
import { dayNumber, parseTracker, serializeTracker, summarize } from '../src/cycles.js';
import { updateTracker } from '../src/block.js';

const today = '2026-09-10';
const starts = '- 2026-04-01\n- 2026-04-28\n- 2026-05-26\n- 2026-06-25\n- 2026-08-10';
const fence = '```cycletracker\n';
const close = '\n```';

test('rejects invalid and duplicate dates and uses calendar days through DST', () => {
  assert.throws(() => parseTracker('- 2026-02-29'), /valid calendar date/);
  assert.throws(() => parseTracker('- 2026-04-01\n- 2026-04-01'), /duplicate/);
  assert.equal(dayNumber('2026-03-09') - dayNumber('2026-03-07'), 2);
});

test('flags the unusual interval and estimates with the included mean', () => {
  const state = parseTracker(starts);
  const result = summarize(state, today);
  assert.deepEqual(result.rows.map(({ length, included, flag }) => [length, included, flag]), [
    [46, false, 'Unusually long'], [30, true, null], [28, true, null], [27, true, null],
  ]);
  assert.equal(result.count, 3);
  assert.equal(result.mean, 85 / 3);
  assert.equal(result.median, 28);
  assert.equal(result.sd.toFixed(1), '1.2');
  assert.equal(result.estimate, '2026-09-07');
  assert.equal(result.daysPast, 3);
});

test('supports zero and one included cycle, and explicit inclusion of a flag', () => {
  const state = parseTracker(starts);
  const { rows } = summarize(state, today);
  for (const row of rows) state.choices.set(row.key, false);
  assert.equal(summarize(state, today).estimate, undefined);
  state.choices.set(rows[0].key, true);
  const result = summarize(parseTracker(serializeTracker(state)), today);
  assert.equal(result.count, 1);
  assert.equal(result.mean, 46);
  assert.equal(result.sd, 0);
  assert.equal(result.estimate, '2026-09-25');
  assert.equal(result.daysPast, 0);
  assert.equal(result.daysUntil, 15);
  assert.equal(summarize(state, result.estimate).daysUntil, 0);
  assert.equal(result.rows[0].flag, 'Unusually long');
});

test('zero MAD applies the three-day floor', () => {
  const state = parseTracker('- 2026-01-01\n- 2026-01-29\n- 2026-02-26\n- 2026-03-26\n- 2026-04-27');
  assert.equal(summarize(state, today).rows[0].flag, 'Unusually long');
});

test('editing a block preserves surrounding text and drops a split interval choice', () => {
  const source = starts + '\n- Include 2026-06-25 → 2026-08-10';
  const note = 'Before\n\n' + fence + source + close + '\n\nAfter\n';
  const next = updateTracker(note, source, 2, ({ dates }) => dates.push('2026-07-17'));
  assert(!next.source.includes('Include'));
  assert(next.source.includes('- 2026-07-17'));
  assert.equal(next.markdown, 'Before\n\n' + fence + next.source + close + '\n\nAfter\n');
});

test('refuses stale targets and fenced examples and preserves CRLF', () => {
  const block = fence + starts + close;
  const example = '````markdown\n' + block + '\n````\n';
  assert.throws(() => updateTracker(block, '', 0, () => {}), /changed/);
  assert.throws(() => updateTracker(block, starts, 2, () => {}), /changed/);
  const original = (example + block).replaceAll('\n', '\r\n');
  assert.throws(() => updateTracker(original, starts, 1, () => {}), /changed/);
  const next = updateTracker(original, starts, example.split('\n').length - 1, ({ dates }) => dates.push('2026-09-01'));
  assert(next.markdown.startsWith(example.replaceAll('\n', '\r\n')));
  assert(next.markdown.endsWith('- 2026-09-01\r\n```'));
});

test('updates only the target among identical trackers and ignores commented fences', () => {
  const block = fence + starts + close;
  const addDate = ({ dates }) => dates.push('2026-09-01');
  const edited = fence + starts + '\n- 2026-09-01' + close;
  const separator = '\n\n';
  const note = block + separator + block;
  assert.equal(updateTracker(note, starts, 0, addDate).markdown, edited + separator + block);
  assert.equal(updateTracker(note, starts, block.split('\n').length + 1, addDate).markdown,
    block + separator + edited);

  for (const [opening, closing] of [['<!--', '-->'], ['%%', '%%']]) {
    const comment = opening + '\n' + block + '\n' + fence + closing + separator;
    assert.throws(() => updateTracker(comment + block, starts, 1, addDate), /changed/);
    assert.equal(updateTracker(comment + block, starts, comment.split('\n').length - 1, addDate).markdown,
      comment + edited);
  }
});
