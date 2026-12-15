// Apple Reminders and calendar sync: the three-way merge, with the situations that happen in real use.
import test from 'node:test';
import assert from 'node:assert/strict';
import { reconcile } from '../js/applesync.js';

const idFor = (ext) => 'r:' + ext;
const rem = (o) => ({ ext: 'E1', list: 'L1', title: 'Essay', notes: '', due: '2026-12-11', dueTime: null, prio: 0, done: null, rrule: null, ...o });
const task = (o) => ({ id: 'r:E1', k: 'task', u: 100, src: 'rem', ext: 'E1', list: 'L1', title: 'Essay', notes: '', due: '2026-12-11', dueTime: null, prio: 0, star: false, done: null, date: '2026-12-09', time: '19:00', dur: 90, ...o });
const baseOf = (o = {}) => ({ 'r:E1': { ext: 'E1', v: { title: 'Essay', notes: '', due: '2026-12-11', dueTime: null, prio: 0, done: false, list: 'L1', ...o } } });
const run = (o) => reconcile({ kind: 'rem', complete: true, scope: ['L1'], idFor, now: 1000, ...o });

test('a reminder made in Apple becomes a task, once', () => {
  const out = run({ apple: [rem()], recs: [], base: {} });
  assert.equal(out.creates.length, 1);
  assert.equal(out.creates[0].id, 'r:E1');
  assert.equal(out.creates[0].due, '2026-12-11');
  assert.equal(out.creates[0].date, null, 'the planned work day is the planner’s own');
  assert.deepEqual(out.ops, []);
  // The next run sees the task: nothing new.
  const again = run({ apple: [rem()], recs: [task({ date: null, time: null, dur: null })], base: out.base });
  assert.deepEqual([again.creates, again.patches, again.ops], [[], [], []]);
});

test('reminders finished long ago in Apple are not imported', () => {
  assert.equal(run({ apple: [rem({ done: 5 })], recs: [], base: {} }).creates.length, 0);
});

test('lists that are not synced are left alone', () => {
  assert.equal(run({ apple: [rem({ list: 'L2' })], recs: [], base: {} }).creates.length, 0);
});

test('checking it off in the planner completes it in Apple', () => {
  const out = run({ apple: [rem()], recs: [task({ done: 900 })], base: baseOf() });
  assert.deepEqual(out.ops, [{ op: 'update', ext: 'E1', rid: 'r:E1', fields: { done: true } }]);
  assert.equal(out.patches.length, 0);
});

test('checking it off in Apple completes it in the planner, and keeps the planner’s own fields', () => {
  const out = run({ apple: [rem({ done: 777 })], recs: [task()], base: baseOf() });
  assert.deepEqual(out.patches, [{ id: 'r:E1', u: 100, set: { done: 777 } }]);
  assert.deepEqual(out.ops, []);
});

test('an edit on one side goes to the other; the planner never sends its planning fields', () => {
  const a = run({ apple: [rem({ title: 'Essay draft', due: '2026-12-12' })], recs: [task()], base: baseOf() });
  assert.deepEqual(a.patches[0].set, { title: 'Essay draft', due: '2026-12-12' });
  const p = run({ apple: [rem()], recs: [task({ notes: 'Use the library', date: '2026-12-10', dur: 120 })], base: baseOf() });
  assert.deepEqual(p.ops[0].fields, { notes: 'Use the library' });
});

test('starring in the planner is high priority in Apple, and the other way round', () => {
  assert.deepEqual(run({ apple: [rem()], recs: [task({ star: true })], base: baseOf() }).ops[0].fields, { prio: 3 });
  assert.deepEqual(run({ apple: [rem({ prio: 3 })], recs: [task()], base: baseOf() }).patches[0].set, { prio: 3, star: true });
});

test('both sides changed the same field: Apple wins, the planner’s value is kept in a note', () => {
  const out = run({ apple: [rem({ title: 'Essay (Apple)' })], recs: [task({ title: 'Essay (planner)' })], base: baseOf() });
  assert.equal(out.patches[0].set.title, 'Essay (Apple)');
  assert.match(out.patches[0].set.conflict[0], /Essay \(planner\)/);
  assert.deepEqual(out.ops, []);
});

test('a task made in the planner for a reminders list is created in Apple, and matched by its id afterwards', () => {
  const mine = { id: 'abc', k: 'task', u: 5, src: 'rem', ext: null, list: 'L1', title: 'Buy milk', notes: '', done: null };
  const first = run({ apple: [], recs: [mine], base: {} });
  assert.equal(first.ops[0].op, 'create');
  assert.equal(first.ops[0].rid, 'abc');
  assert.equal(first.ops[0].fields.list, 'L1');
  // The reply was lost, but Apple's copy carries the planner id: linked, not created twice.
  const next = run({ apple: [rem({ ext: 'E9', rid: 'abc', title: 'Buy milk', due: null })], recs: [mine], base: {} });
  assert.equal(next.creates.length, 0);
  assert.equal(next.ops.length, 0);
  assert.equal(next.patches[0].set.ext, 'E9');
});

test('new planner tasks go to the default list when none is picked', () => {
  const out = run({ apple: [], recs: [{ id: 'x', k: 'task', u: 1, src: 'rem', title: 'Call', done: null }], base: {}, defaultList: 'L1' });
  assert.equal(out.ops[0].fields.list, 'L1');
});

test('deleted in Apple: deleted here, unless it changed here since', () => {
  const out = run({ apple: [], recs: [task()], base: baseOf() });
  assert.deepEqual(out.patches, [{ id: 'r:E1', u: 100, del: true }]);
  const kept = run({ apple: [], recs: [task({ title: 'Essay v2' })], base: baseOf() });
  assert.equal(kept.patches[0].set.ext, null);
  assert.match(kept.patches[0].set.conflict[0], /kept here only/);
});

test('nothing is deleted when the snapshot is incomplete or too much vanished at once', () => {
  assert.equal(run({ apple: [], recs: [task()], base: baseOf(), complete: false }).patches.length, 0);
  const many = Array.from({ length: 8 }, (_, i) => task({ id: 'r:E' + i, ext: 'E' + i }));
  const base = Object.fromEntries(many.map((r) => [r.id, { ext: r.ext, v: baseOf()['r:E1'].v }]));
  const out = run({ apple: [], recs: many, base });
  assert.equal(out.patches.length, 0);
  assert.match(out.notes[0], /not deleting/);
});

test('deleted in the planner: deleted in Apple, unless Apple changed it since', () => {
  const del = { id: 'r:E1', k: 'task', u: 200, del: 1 };
  assert.deepEqual(run({ apple: [rem()], recs: [del], base: baseOf() }).ops, [{ op: 'delete', ext: 'E1', rid: 'r:E1' }]);
  const back = run({ apple: [rem({ title: 'Essay final' })], recs: [del], base: baseOf() });
  assert.equal(back.ops.length, 0);
  assert.equal(back.creates[0].title, 'Essay final');
});

test('a finished task that drops out of Apple’s recent list is kept', () => {
  const out = run({ apple: [], recs: [task({ done: 50 })], base: baseOf({ done: true }) });
  assert.deepEqual(out.patches[0].set, { ext: null, src: null });
});

test('a repeating reminder finished here and moved on by Apple reopens with its next date, without looping', () => {
  // 1. Done in the planner: complete in Apple, and the base remembers it was sent as done.
  const r1 = run({ apple: [rem({ rrule: 'Every week' })], recs: [task({ done: 900, rtext: 'Every week' })], base: baseOf() });
  assert.deepEqual(r1.ops[0].fields, { done: true });
  assert.equal(r1.base['r:E1'].v.done, true);
  // 2. Apple moved it to next week and left it open: the planner follows and does not complete it again.
  const r2 = run({ apple: [rem({ rrule: 'Every week', due: '2026-12-18' })], recs: [task({ done: 900, rtext: 'Every week', prog: 100, spent: 30, checklist: [{ id: 's', t: 'Draft', on: true }] })], base: r1.base });
  assert.deepEqual(r2.ops, []);
  // The next time starts fresh: no progress, steps unticked.
  assert.deepEqual(r2.patches[0].set, { due: '2026-12-18', done: null, prog: 0, spent: 0, checklist: [{ id: 's', t: 'Draft', on: false }] });
});

test('calendar: events the planner made follow moves made in Apple Calendar', () => {
  const ev = { id: 'blk', k: 'event', u: 3, acal: 'FOCUS', ext: 'X1', title: 'Essay', notes: '', date: '2026-12-10', time: '10:00', end: '11:00' };
  const b = { blk: { ext: 'X1', v: { title: 'Essay', notes: '', date: '2026-12-10', time: '10:00', end: '11:00', cal: 'FOCUS' } } };
  const out = reconcile({ kind: 'cal', complete: true, scope: ['FOCUS'], recs: [ev], base: b, idFor, apple: [{ ext: 'X1', rid: 'blk', title: 'Essay', notes: '', date: '2026-12-10', time: '14:00', end: '15:00', cal: 'FOCUS' }] });
  assert.deepEqual(out.patches[0].set, { time: '14:00', end: '15:00' });
  // An Apple event the planner did not make is never imported or changed.
  const other = reconcile({ kind: 'cal', complete: true, scope: ['FOCUS'], recs: [], base: {}, idFor, apple: [{ ext: 'Z', title: 'Dentist', date: '2026-12-10', time: '09:00', end: '10:00', cal: 'FOCUS' }] });
  assert.deepEqual([other.creates, other.ops, other.patches], [[], [], []]);
});
