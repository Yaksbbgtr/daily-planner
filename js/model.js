// What a task means, in one place. A task's deadline (due) is not the same as when you plan to work on it
// (date/time): moving a work session never moves the deadline.
//
// Tasks saved before deadlines existed had one `date` that meant both, so for them the date counts as the deadline
// until they are next moved; moving writes `due` explicitly first. No bulk migration is needed.
import * as D from './dates.js';
import { nextAfter } from './recur.js';

export const dueOf = (t) => (t ? (Object.hasOwn(t, 'due') ? t.due || null : t.date || null) : null);
export const fixDue = (t) => ({ ...t, due: dueOf(t) });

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

// Moving the planned work time keeps the deadline.
export const moveTo = (t, date, time = null) => ({ ...fixDue(t), date: date || null, time: date ? time || null : null });
// "Later": no planned work day, but still the same deadline.
export const unschedule = (t) => ({ ...fixDue(t), date: null, time: null });

// An Apple Reminders task with a date belongs to that date: it does not show up on Today (Top 3, Now, Replan,
// Plan your day) before then. Its day is its due date unless you planned a work day for it.
export const remDay = (t) => (t && t.src === 'rem' ? t.date || dueOf(t) : null);
export const notYet = (t, today = D.iso()) => !!remDay(t) && remDay(t) > today;
// The day a task sits on in a day's list: its planned day, or for a reminder with only a due date, that date.
export const dayOf = (t) => t.date || (t.src === 'rem' ? dueOf(t) : null);

export const isLate = (t, today = D.iso()) => !t.done && !!dueOf(t) && dueOf(t) < today;
// Planned for a day that has passed, but its deadline (if any) has not.
export const isLeftover = (t, today = D.iso()) => !t.done && !!t.date && t.date < today && !isLate(t, today);

// The records to write when a task is finished. A repeating task made here rolls forward to its next day (a copy is
// kept as done); an Apple Reminders task is only marked done, since Apple moves its repeats itself.
export function completeRecs(t, { now = Date.now(), today = D.iso(), uid }) {
  if (!t || t.done) return { recs: [], next: null };
  if (t.src !== 'rem' && t.rule) {
    const from = t.date || dueOf(t) || today;
    const next = nextAfter(from, t.rule, from > today ? from : today);
    if (next) {
      const shift = (d) => (d ? D.addDays(next, D.diffDays(from, d)) : d);
      const done = { ...fixDue(t), id: uid(), rule: null, done: now };
      // The deadline moves with the repeat by the same number of days it was from the work day.
      const again = { ...fixDue(t), date: t.date ? next : null, due: dueOf(t) ? shift(dueOf(t)) : null, prog: 0, spent: 0, done: null, checklist: (t.checklist || []).map((x) => ({ ...x, on: false })) };
      if (!t.date) again.due = next;
      return { recs: [done, again], next };
    }
  }
  return { recs: [{ ...fixDue(t), done: now }], next: null };
}
export const reopen = (t) => ({ ...t, done: null });

// What a task row says about when: the deadline (and whether it has passed) and the planned day. Tasks from
// before deadlines existed just show their date, as they always did.
export function whenText(t, today = D.iso(), { showDate = true } = {}) {
  const due = dueOf(t), bits = [];
  if (!Object.hasOwn(t, 'due')) {
    if (showDate && t.date) bits.push({ text: D.friendly(t.date, today), late: isLate(t, today) });
    return bits;
  }
  if (due) bits.push({ text: due === today ? 'Due today' : `Due ${D.friendly(due, today)}`, late: isLate(t, today), due: true });
  if (showDate && t.date && t.date !== due) bits.push({ text: t.date === today ? 'Working on it today' : `Work on ${D.friendly(t.date, today)}`, late: false });
  return bits;
}

// How much a task matters today, for Top 3 (deterministic: deadline, then the day you picked, then priority).
// 0 means it has no claim on today. Tasks with a set time today are on the timeline instead.
export function urgency(t, today = D.iso()) {
  if (t.done || (t.date && t.date > today) || notYet(t, today)) return 0;
  let s = 0;
  const due = dueOf(t);
  if (due) {
    const d = D.diffDays(today, due);
    s += d < 0 ? 100 + Math.min(-d, 10) : d === 0 ? 80 : d === 1 ? 50 : d <= 3 ? 30 : d <= 7 ? 10 : 0;
  }
  if (t.date === today) s += 40;
  else if (t.date && t.date < today) s += 20;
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
