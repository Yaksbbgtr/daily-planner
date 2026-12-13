// Deadlines vs planned work, completing tasks (with repeats), and what Claude's proposals are checked for.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../js/model.js';

const uid = (() => { let n = 0; return () => 'id' + ++n; })();
const T = '2026-12-10';

test('old tasks: their date is the deadline until they are moved; moving never changes the deadline', () => {
  const old = { id: 'a', k: 'task', title: 'Essay', date: '2026-12-12', time: '09:00' };
  assert.equal(M.dueOf(old), '2026-12-12');
  const moved = M.moveTo(old, '2026-12-11', '19:00');
  assert.equal(moved.due, '2026-12-12', 'deadline kept');
  assert.equal(moved.date, '2026-12-11');
  assert.equal(M.dueOf(M.moveTo(moved, '2026-12-20')), '2026-12-12', 'moved again: still the same deadline');
  assert.equal(M.dueOf({ date: '2026-12-01', due: null }), null, 'explicit no deadline stays none');
});

test('“Later” keeps the deadline (bug: it used to wipe the only date)', () => {
  const t = M.unschedule({ id: 'a', k: 'task', date: '2026-12-08' });
  assert.equal(t.date, null);
  assert.equal(t.due, '2026-12-08');
  assert.ok(M.isLate(t, T), 'still overdue, not lost in the inbox');
});

test('overdue is about the deadline; a past planned day with a later deadline waits for that deadline', () => {
  const t = { k: 'task', date: '2026-12-08', due: '2026-12-15' };
  assert.equal(M.isLate(t, T), false);
  assert.equal(M.isLeftover(t, T), false);
  assert.equal(M.dayOf(t), '2026-12-15');
  const moved = M.moveTo(t, '2026-12-08');
  assert.equal(M.dayOf(moved), '2026-12-08', 'a work day you chose counts');
  assert.equal(M.isLeftover(moved, T), true);
  assert.equal(M.isLate({ k: 'task', date: '2026-12-08' }, T), true);
});

test('completing a repeating task rolls it forward, from any path (bug: Claude and rituals ended the repeat)', () => {
  const t = { id: 'w', k: 'task', title: 'Water plants', date: '2026-12-10', rule: { f: 'daily', n: 1 }, prog: 50, checklist: [{ id: 'c', t: 'x', on: true }] };
  const { recs, next } = M.completeRecs(t, { uid, today: T, now: 5 });
  assert.equal(next, '2026-12-11');
  assert.equal(recs.length, 2);
  assert.equal(recs[0].done, 5); assert.equal(recs[0].rule, null);
  assert.equal(recs[1].id, 'w'); assert.equal(recs[1].date, '2026-12-11'); assert.equal(recs[1].done, null);
  assert.equal(recs[1].prog, 0); assert.equal(recs[1].checklist[0].on, false);
});

test('a repeating task keeps the gap between work day and deadline', () => {
  const t = { id: 'w', k: 'task', date: '2026-12-08', due: '2026-12-10', rule: { f: 'weekly', n: 1 } };
  const { recs } = M.completeRecs(t, { uid, today: T });
  assert.equal(recs[1].date, '2026-12-15');
  assert.equal(recs[1].due, '2026-12-17');
});

test('Apple Reminders tasks are just marked done (Apple moves its own repeats)', () => {
  const { recs, next } = M.completeRecs({ id: 'r', k: 'task', src: 'rem', rule: { f: 'daily', n: 1 }, date: T }, { uid, today: T, now: 9 });
  assert.equal(next, null); assert.equal(recs.length, 1); assert.equal(recs[0].done, 9);
});

test('estimates say when they are guesses (bug: unknown lengths were silently 30 minutes)', () => {
  assert.deepEqual(M.estOf({ dur: 45 }), { min: 45, guess: false });
  assert.deepEqual(M.estOf({}), { min: 30, guess: true });
  assert.equal(M.estOf({}, 52).learned, true);
  assert.equal(M.leftOf({ dur: 60, prog: 50 }).min, 30);
});

test('what a task row says about when', () => {
  assert.deepEqual(M.whenText({ date: '2026-12-11' }, T).map((b) => b.text), ['Tomorrow']);
  assert.deepEqual(M.whenText({ date: T, due: '2026-12-12' }, T).map((b) => b.text), ['Due Saturday', 'Working on it today']);
});

test('Top 3: overdue first, then due today, then what you planned for today, then priority', () => {
  const ts = [
    { id: 'plain', k: 'task', made: 1 },
    { id: 'today', k: 'task', made: 2, date: T, due: null },
    { id: 'late', k: 'task', made: 3, date: '2026-12-01' },
    { id: 'dueToday', k: 'task', made: 4, due: T, date: null },
    { id: 'star', k: 'task', made: 5, star: true },
    { id: 'timed', k: 'task', made: 6, date: T, time: '10:00', due: T },
    { id: 'tomorrow', k: 'task', made: 7, date: '2026-12-11' },
    { id: 'done', k: 'task', made: 8, due: '2026-12-01', done: 5 },
  ];
  assert.deepEqual(M.topTasks(ts, T).map((t) => t.id), ['late', 'dueToday', 'today']);
  assert.deepEqual(M.topTasks(ts, T, 9).map((t) => t.id), ['late', 'dueToday', 'today', 'star']);
});

test('scheduler: fits by deadline, never past it, splits only when allowed, never touches fixed time', async () => {
  const S = await import('../js/schedule.js');
  const free = { '2026-12-10': [{ s: 600, e: 660 }, { s: 840, e: 900 }], '2026-12-11': [{ s: 540, e: 720 }] };
  const tasks = [
    { id: 'big', made: 1, dur: 120, due: '2026-12-11' },
    { id: 'soon', made: 2, dur: 45, due: '2026-12-10' },
    { id: 'split', made: 3, dur: 100, due: '2026-12-10', split: true },
    { id: 'none', made: 4, dur: 30 },
  ];
  const out = S.placeTasks({ tasks, free, est: (t) => t.dur, dueOf: (t) => t.due || null, buffer: 0, minBlock: 15 });
  const by = Object.fromEntries(out.moves.map((m) => [m.id, m]));
  assert.deepEqual([by.soon.date, by.soon.time], ['2026-12-10', '10:00']);
  assert.deepEqual([by.big.date, by.big.time], ['2026-12-11', '09:00']);
  assert.ok(!out.sessions.length && out.cant.some((c) => c.id === 'split'), 'only 75 min left today: the split task cannot be covered by its deadline');
  assert.deepEqual([by.none?.date, by.none?.time], ['2026-12-10', '14:00'], 'no deadline: the first room left');
  // With more room the split task gets sessions in two blocks, all before the deadline.
  const out2 = S.placeTasks({ tasks: [tasks[2]], free, est: (t) => t.dur, dueOf: (t) => t.due, buffer: 0 });
  assert.deepEqual(out2.sessions.map((x) => [x.date, x.s, x.e]), [['2026-12-10', 600, 660], ['2026-12-10', 840, 880]]);
});

test('what to do now: the most pressing task that fits, with a reason', async () => {
  const S = await import('../js/schedule.js');
  const tasks = [{ id: 'long', made: 1, due: T, dur: 120 }, { id: 'short', made: 2, due: T, dur: 30 }, { id: 'meh', made: 3, dur: 10 }];
  const r = S.pickNow({ tasks, urgency: (t) => M.urgency(t, T), est: (t) => t.dur, dueOf: M.dueOf, today: T, minsFree: 50, nextTitle: 'Dentist' });
  assert.equal(r.task.id, 'short');
  assert.match(r.reason, /due today.*before Dentist/);
  assert.equal(S.pickNow({ tasks, urgency: (t) => M.urgency(t, T), est: (t) => t.dur, dueOf: M.dueOf, today: T, minsFree: 5 }).fits, false);
});

test('estimates learn from finished work', () => {
  const done = (o) => ({ k: 'task', done: 1, ...o });
  const tasks = [
    done({ dur: 30, spent: 45, proj: 'p' }), done({ dur: 60, spent: 90, proj: 'p' }), done({ dur: 20, spent: 30 }),
    done({ dur: 40, spent: 60, tags: ['school'] }), done({ dur: 10, spent: 15, tags: ['school'] }), done({ spent: 2 }),
  ];
  const H = M.history(tasks);
  assert.equal(H.ratio, 1.5, 'you take about 1.5x your estimates');
  assert.deepEqual(M.planLen({ dur: 40 }, H), { min: 60, guess: false, stretched: 1.5 });
  assert.equal(M.planLen({ proj: 'p' }, H).min, 68, 'like tasks in the project took 45 and 90');
  assert.equal(M.planLen({ tags: ['school'] }, H).min, 38);
  assert.equal(M.planLen({}, H).min, 45, 'median of everything');
  assert.equal(M.planLen({ dur: 40 }, M.history([])).min, 40, 'no history: as estimated');
  assert.equal(M.planLen({}, M.history([])).guess, true);
});

test('a task or Apple reminder with a date only shows up on that date', () => {
  const today = '2026-12-13';
  const soon = { id: 'r1', src: 'rem', due: '2026-12-14', date: null, title: 'Call' };
  const now = { id: 'r2', src: 'rem', due: today, date: null, title: 'Pay' };
  const mine = { id: 't1', due: '2026-12-14', date: null, title: 'Report' };
  assert.equal(M.urgency(soon, today), 0);
  assert.ok(M.urgency(now, today) > 0);
  assert.equal(M.urgency(mine, today), 0);
  assert.ok(M.urgency({ ...mine, due: today }, today) > 0);
  assert.deepEqual(M.topTasks([soon, now, mine], today).map((t) => t.id), ['r2']);
  assert.equal(M.dayOf(soon), '2026-12-14');
  assert.equal(M.dayOf(mine), '2026-12-14');
  assert.equal(M.dayOf({ id: 'x', title: 'No date' }), null);
  assert.equal(M.dayOf({ ...soon, date: '2026-12-13' }), '2026-12-14'); // the due date wins over an untimed work day
  assert.equal(M.dayOf({ ...soon, date: '2026-12-13', time: '10:00' }), '2026-12-13'); // a booked session counts
  assert.equal(M.isLeftover({ id: 'c', due: '2027-01-01', date: '2026-12-11' }, today), false);
  assert.equal(M.isLeftover({ id: 'd', due: null, date: '2026-12-11' }, today), true);
});
