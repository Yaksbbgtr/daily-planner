// What a task means, in one place. A task's deadline (due) is not the same as when you plan to work on it
// (date/time): moving a work session never moves the deadline.
//
// Tasks saved before deadlines existed had one `date` that meant both, so for them the date counts as the deadline
// until they are next moved; moving writes `due` explicitly first. No bulk migration is needed.
import * as D from './dates.js';
import { nextAfter } from './recur.js';

export const dueOf = (t) => (t ? (Object.hasOwn(t, 'due') ? t.due || null : t.date || null) : null);

// The three kinds of task (kind):
//   'day'  On a day: it is for that one date. It shows up only on that day, and if it is missed it is "left from
//          before" until you move it. Apple Reminders with a date are this kind: Apple's date is the day.
//   'due'  By a deadline: it can be done any day up to its due date, so it is open now. A day you plan to work on
//          it (date, with pin or a time) is only a plan; past the due date it is overdue.
//   'any'  Anytime: a to-do with no date at all.
// Older tasks have no kind: one with a due date of its own is 'due', one with only a date is 'day'.
export const KINDS = ['any', 'day', 'due'];
export function kindOf(t) {
  if (!t) return 'any';
  if (KINDS.includes(t.kind)) return t.kind;
  if (t.src === 'rem') return t.due || t.date ? 'day' : 'any';
  if (Object.hasOwn(t, 'due') && t.due) return 'due';
  return t.date ? 'day' : 'any';
}
// The date an On-a-day task is for (Apple Reminders: Apple's date, which a planned work day never overrides).
export const onDay = (t) => (kindOf(t) !== 'day' ? null : t.src === 'rem' ? t.due || t.date || null : t.date || t.due || null);
// A planned work session (a day you picked, or a booked time) for a By-a-deadline task.
const planned = (t) => (t.date && (t.time || t.pin) ? t.date : null);
export const fixDue = (t) => ({ ...t, kind: kindOf(t), due: kindOf(t) === 'due' || t.src === 'rem' ? dueOf(t) : null });

// Where a task came from: '' (made here), 'rem' (Apple Reminders), 'mail' (Gmail).
export const srcOf = (t) => (t.src === 'rem' ? 'rem' : t.mail ? 'mail' : '');

// Priority 0-3 (none, low, medium, high). A starred task counts as high.
export const prioOf = (t) => Math.max(t.star ? 3 : 0, Number.isInteger(t.prio) ? Math.max(0, Math.min(3, t.prio)) : 0);

// How long a task takes: what you set, or a learned or default guess that says it is one.
export const DEFAULT_EST = 30;
export function estOf(t, learned = null) {
  if (Number.isFinite(t.dur) && t.dur > 0) return { min: t.dur, guess: false };
  if (Number.isFinite(learned) && learned > 0) return { min: Math.round(learned), guess: true, learned: true };
  return { min: DEFAULT_EST, guess: true };
}
// What is left of it, given the progress logged so far (never less than 5 minutes for an open task).
export function leftOf(t, learned = null) {
  const e = estOf(t, learned);
  const done = Math.max(0, Math.min(100, t.prog || 0));
  return { ...e, min: Math.max(5, Math.round(e.min * (1 - done / 100))) };
}

// Moving: an On-a-day task (or an Anytime one) becomes a task for the new day; a By-a-deadline task gets a planned
// work day and keeps its deadline.
export function moveTo(t, date, time = null) {
  if (!date) return unschedule(t);
  const k = kindOf(t);
  if (k === 'due') return { ...fixDue(t), date, time: time || null, pin: true };
  return { ...fixDue(t), kind: 'day', date, time: time || null, pin: true, due: t.src === 'rem' ? date : null };
}
// "Later": an On-a-day task goes back to Anytime; a By-a-deadline task loses its work day but keeps the deadline.
export function unschedule(t) {
  const k = kindOf(t);
  if (k === 'due') return { ...fixDue(t), date: null, time: null, pin: false };
  return { ...fixDue(t), kind: 'any', date: null, time: null, pin: false, due: null };
}

// The day a task sits on in the calendar and the day's timeline: an On-a-day task's date; a By-a-deadline task's
// planned work session, or else its due date; nothing for Anytime.
export const dayOf = (t) => (!t ? null : kindOf(t) === 'day' ? onDay(t) : kindOf(t) === 'due' ? planned(t) || dueOf(t) : t.date && t.time ? t.date : null);
// Not open yet: an On-a-day task before its day, or a By-a-deadline task you chose to start on a later day.
export function notYet(t, today = D.iso()) {
  const k = kindOf(t);
  if (k === 'day') return !!onDay(t) && onDay(t) > today;
  if (k === 'due') return !!planned(t) && planned(t) > today;
  return false;
}
export const isLate = (t, today = D.iso()) => !t.done && kindOf(t) === 'due' && !!dueOf(t) && dueOf(t) < today;
// An On-a-day task whose day has gone by.
export const isLeftover = (t, today = D.iso()) => !t.done && kindOf(t) === 'day' && !!onDay(t) && onDay(t) < today;
// On today's list: On-a-day tasks for today, and By-a-deadline tasks due today or planned for today.
export const isToday = (t, today = D.iso()) => (kindOf(t) === 'day' ? onDay(t) === today : kindOf(t) === 'due' && (dueOf(t) === today || planned(t) === today));

// The records to write when a task is finished. A repeating task made here rolls forward to its next day (a copy is
// kept as done); an Apple Reminders task is only marked done, since Apple moves its repeats itself.
export function completeRecs(t, { now = Date.now(), today = D.iso(), uid }) {
  if (!t || t.done) return { recs: [], next: null };
  if (t.src !== 'rem' && t.rule) {
    const from = (kindOf(t) === 'day' ? onDay(t) : t.date || dueOf(t)) || today;
    const next = nextAfter(from, t.rule, from > today ? from : today);
    if (next) {
      const shift = (d) => (d ? D.addDays(next, D.diffDays(from, d)) : d);
      const done = { ...fixDue(t), id: uid(), rule: null, done: now };
      // The deadline moves with the repeat by the same number of days it was from the work day.
      const k = kindOf(t);
      const again = { ...fixDue(t), date: t.date ? next : null, due: k === 'due' && dueOf(t) ? shift(dueOf(t)) : null, prog: 0, spent: 0, done: null, checklist: (t.checklist || []).map((x) => ({ ...x, on: false })) };
      if (k === 'due' && !t.date) again.due = next;
      if (k !== 'due') { again.kind = 'day'; again.date = next; }
      return { recs: [done, again], next };
    }
  }
  return { recs: [{ ...fixDue(t), done: now }], next: null };
}
export const reopen = (t) => ({ ...t, done: null });

// What a task row says about when: the deadline (and whether it has passed) and the planned day. Tasks from
// before deadlines existed just show their date, as they always did.
export function whenText(t, today = D.iso(), { showDate = true } = {}) {
  const k = kindOf(t), bits = [];
  if (k === 'day') {
    const d = onDay(t);
    if (showDate && d) bits.push({ text: D.friendly(d, today), late: false });
  } else if (k === 'due') {
    const due = dueOf(t), p = planned(t);
    if (due) bits.push({ text: due === today ? 'Due today' : `Due ${D.friendly(due, today)}`, late: isLate(t, today), due: true });
    if (showDate && p && p !== due) bits.push({ text: p === today ? 'Working on it today' : `Work on ${D.friendly(p, today)}`, late: false });
  }
  return bits;
}

// How much a task matters today, for Top 3 (deterministic: deadline, then the day you picked, then priority).
// 0 means it has no claim on today. Tasks with a set time today are on the timeline instead.
export function urgency(t, today = D.iso()) {
  if (t.done || notYet(t, today)) return 0;
  const k = kindOf(t);
  let s = 0;
  if (k === 'due') {
    const d = D.diffDays(today, dueOf(t));
    s += d < 0 ? 100 + Math.min(-d, 10) : d === 0 ? 80 : d === 1 ? 50 : d <= 3 ? 30 : d <= 7 ? 10 : 0;
    if (planned(t) === today) s += 40;
  } else if (k === 'day') {
    s += onDay(t) === today ? 40 : 20;
  }
  s += prioOf(t) * 12;
  if (s && (t.prog || 0) > 0) s += 5;
  return s;
}
export function topTasks(tasks, today = D.iso(), n = 3) {
  return tasks.filter((t) => !(t.date === today && t.time))
    .map((t) => [urgency(t, today), t]).filter(([s]) => s > 0)
    .sort((a, b) => b[0] - a[0] || (a[1].made || 0) - (b[1].made || 0)).slice(0, n).map(([, t]) => t);
}

// What past work says about estimates: finished tasks with focus time logged (spent).
//   ratio  how much longer things take than you estimate (median spent/dur), once there are 5 such tasks
//   guess  t -> a learned length for a task without one: like tasks in the same project, then with a shared tag,
//          then everything, using the median time those took
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null; };
export function history(tasks) {
  const done = tasks.filter((t) => t.done && (t.spent || 0) >= 5);
  const withEst = done.filter((t) => t.dur > 0);
  const r = withEst.length >= 5 ? median(withEst.map((t) => t.spent / t.dur)) : null;
  const ratio = r ? Math.max(0.5, Math.min(3, Math.round(r * 100) / 100)) : null;
  const guess = (t) => {
    const like = (f) => { const xs = done.filter(f).map((x) => x.spent); return xs.length >= 2 ? median(xs) : null; };
    return (t.proj && like((x) => x.proj === t.proj))
      || (t.tags?.length && like((x) => x.tags?.some((g) => t.tags.includes(g))))
      || (done.length >= 5 ? median(done.map((x) => x.spent)) : null);
  };
  return { ratio, guess, n: done.length };
}
// The length to plan with: your estimate, made longer when you usually run over (never shorter); or a learned guess.
export function planLen(t, H) {
  if (t.dur > 0) {
    const left = leftOf(t).min;
    return H?.ratio > 1.1 ? { min: Math.round((left * H.ratio) / 5) * 5, guess: false, stretched: H.ratio } : { min: left, guess: false };
  }
  return leftOf(t, H?.guess(t) ?? null);
}
