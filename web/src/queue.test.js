import test from 'node:test';
import assert from 'node:assert/strict';
import { defaults, selectQueue, corrected } from './queue.js';

const records = { priority: 'routine', category: 'records', flagged: false };
const notes = [
  { text: 'Inbox', prediction: { priority: null, category: null, flagged: true }, createdAt: '2026-03-12' },
  { text: 'Copy', prediction: { ...records, priority: 'critical', flagged: true }, createdAt: '2026-03-13' },
  { text: 'File copy', prediction: records, createdAt: '2026-03-11' },
];

test('keeps server order and does not count flagged priorities twice in the total', () => {
  const { rows, counts } = selectQueue(notes, defaults);
  assert.deepEqual(rows, notes);
  assert.deepEqual(counts, { all: 3, critical: 1, urgent: 0, routine: 1, flagged: 2 });
});

test('combines text, category and priority while retaining counts for other priorities', () => {
  const { rows, counts } = selectQueue(notes, { ...defaults, search: ' COPY ', category: 'records', priority: 'flagged' });
  assert.deepEqual(rows, [notes[1]]);
  assert.equal(counts.all, 2);
  assert.equal(counts.routine, 1);
  assert.deepEqual(selectQueue(notes, { ...defaults, category: 'unassigned' }).rows, [notes[0]]);
});

test('sorts by submission date without changing the default order', () => {
  const original = notes.slice();
  for (const [sort, indices] of [['oldest', [2, 0, 1]], ['newest', [1, 0, 2]]]) {
    assert.deepEqual(selectQueue(notes, { ...defaults, sort }).rows, indices.map(i => original[i]));
  }
  assert.deepEqual(notes, original);
});

test('history compares both fields and filters on the final decision', () => {
  const reviewed = notes.map(note => ({ ...note, review: records }));
  assert.deepEqual(reviewed.map(corrected), [true, true, false]);
  assert.equal(corrected({ ...notes[2], review: { ...records, category: 'results' } }), true);
  assert.deepEqual(selectQueue(reviewed, { ...defaults, changed: true, priority: 'routine' }).rows,
    reviewed.slice(0, 2));
});
