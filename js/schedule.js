// Time on one day, worked out without the screen: what is busy, what is free, and whether a time fits.
// Pure functions on minutes since midnight, so they are easy to test. Phase 3's scheduler builds on these.

export const mins = (t) => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; };
export const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

export const WORK_DEFAULTS = { dayStart: '08:00', dayEnd: '22:00', buffer: 10, minBlock: 20 };
export const workOf = (s = {}) => ({
  dayStart: /^\d\d:\d\d$/.test(s.dayStart || '') ? s.dayStart : WORK_DEFAULTS.dayStart,
  dayEnd: /^\d\d:\d\d$/.test(s.dayEnd || '') ? s.dayEnd : WORK_DEFAULTS.dayEnd,
  buffer: Number.isFinite(s.buffer) ? Math.max(0, Math.min(60, s.buffer)) : WORK_DEFAULTS.buffer,
  minBlock: Number.isFinite(s.minBlock) ? Math.max(5, Math.min(120, s.minBlock)) : WORK_DEFAULTS.minBlock,
});

// A busy stretch from a start and an optional end time. An end at or before the start runs past midnight, so on
// this day it lasts until midnight (bug: a 22:00-01:00 event ended at 1 AM on the same day). No end: `dflt` minutes.
export function stretch(time, end, dflt = 30) {
  const s = mins(time);
  if (!end) return { s, e: Math.min(1440, s + dflt) };
  const e = mins(end);
  return { s, e: e > s ? e : 1440 };
}

// Merge overlapping busy stretches.
export function merge(busy) {
  const out = [];
  for (const b of [...busy].filter((x) => x.e > x.s).sort((a, b) => a.s - b.s)) {
    const last = out[out.length - 1];
    if (last && b.s <= last.e) last.e = Math.max(last.e, b.e);
    else out.push({ s: b.s, e: b.e });
  }
  return out;
}

// Free blocks between `from` and `to` (minutes), leaving `buffer` minutes after each busy stretch and before the
// next, and only those at least `min` long. Counts the time before the first item and after the last (bug: only
// gaps between two items showed, and only from 90 minutes).
export function freeBlocks(busy, { from, to, buffer = 0, min = 20 }) {
  const out = [];
  let cur = from;
  for (const b of merge(busy)) {
    if (b.e <= from) continue;
    if (b.s >= to) break;
    const end = Math.min(to, b.s - buffer);
    if (end - cur >= min) out.push({ s: cur, e: end });
    cur = Math.max(cur, b.e + buffer);
  }
  if (to - cur >= min) out.push({ s: cur, e: to });
  return out;
}

export const freeTotal = (blocks) => blocks.reduce((n, b) => n + b.e - b.s, 0);

// Busy stretches that overlap a proposed one.
export const clashes = (busy, s, e) => busy.filter((b) => b.s < e && b.e > s);

/**
 * Fits flexible tasks into free time, deterministically. Fixed appointments are only ever obstacles, deadlines are
 * never changed, and nothing is applied here: the caller shows the result as proposals.
 * @param tasks   tasks to place (open, flexible)
 * @param free    { 'YYYY-MM-DD': [{s, e}] } free blocks per day, in order, from today on
 * @param est     t -> minutes it still needs
 * @param dueOf   t -> deadline day or null
 * @param rank    t -> number, higher goes first among equal deadlines
 * @param inOrder keep the tasks in the order given, each on or after the day of the one before (a project's steps)
 * @returns { moves: [{id, date, time, min}], sessions: [{id, date, s, e}], cant: [{id, why, due}] }
 */
export function placeTasks({ tasks, free, est, dueOf, rank = () => 0, buffer = 10, minBlock = 20, minSession = 25, inOrder = false }) {
  const days = Object.keys(free).sort();
  const room = Object.fromEntries(days.map((d) => [d, free[d].map((b) => ({ ...b }))]));
  const order = inOrder ? [...tasks] : [...tasks].sort((a, b) => (dueOf(a) || '9999').localeCompare(dueOf(b) || '9999') || rank(b) - rank(a) || (a.made || 0) - (b.made || 0));
  const out = { moves: [], sessions: [], cant: [] };
  const take = (d, b, min) => { const s = b.s; b.s = Math.min(b.e, s + min + buffer); room[d] = room[d].filter((x) => x.e - x.s >= minBlock); return s; };
  let after = '';
  for (const t of order) {
    const need = Math.max(5, Math.round(est(t)));
    const due = dueOf(t);
    const ok = days.filter((d) => (!due || d <= due) && d >= after);
    let placed = false;
    for (const d of ok) {
      const b = room[d].find((x) => x.e - x.s >= need);
      if (b) { out.moves.push({ id: t.id, date: d, time: hhmm(take(d, b, need)), min: need }); placed = true; if (inOrder) after = d; break; }
    }
    // Too long for any one block: tasks that may be split get work sessions across blocks before the deadline.
    if (!placed && t.split) {
      let left = need;
      const parts = [];
      for (const d of ok) {
        for (const b of room[d]) {
          if (left <= 0) break;
          const len = Math.min(left, b.e - b.s);
          if (len < Math.min(minSession, left)) continue;
          parts.push({ id: t.id, date: d, s: b.s, e: b.s + len, b, len });
          left -= len;
        }
        if (left <= 0) break;
      }
      if (left <= 0) {
        for (const p of parts) { take(p.date, p.b, p.len); out.sessions.push({ id: p.id, date: p.date, s: p.s, e: p.e }); }
        placed = true;
        if (inOrder) after = parts[parts.length - 1].date;
      }
    }
    if (!placed) out.cant.push({ id: t.id, due, why: due ? 'does not fit before its deadline' : 'no free time for it in these days' });
  }
  return out;
}

// What to do now: the most pressing task that fits in the time until the next commitment (or the most pressing one
// if none fits), with the reason in words.
export function pickNow({ tasks, urgency, est, dueOf, today, minsFree, nextTitle = null, span = (m) => `${m} min` }) {
  const open = tasks.map((t) => ({ t, u: urgency(t), m: est(t) })).filter((x) => x.u > 0).sort((a, b) => b.u - a.u || (a.t.made || 0) - (b.t.made || 0));
  if (!open.length) return null;
  const fits = minsFree == null ? open : open.filter((x) => x.m <= minsFree);
  const best = fits[0] || open[0];
  const t = best.t, due = dueOf(t), why = [];
  if (due && due < today) why.push('it is past its deadline');
  else if (due === today) why.push('it is due today');
  else if (t.date === today) why.push('you planned it for today');
  else if (due) why.push(`it is due soon`);
  else why.push('it is your top priority');
  if (minsFree != null) why.push(fits.length ? `it fits in the ${span(minsFree)} you have${nextTitle ? ` before ${nextTitle}` : ''}` : `nothing fits in ${span(minsFree)}, so start it now`);
  return { task: t, reason: why.join(', and '), fits: !!fits.length };
}

// Free blocks cut down to at most cap minutes in all (from the start of the day), for spreading work out.
export function capFree(blocks, cap) {
  if (!cap) return blocks;
  const out = [];
  let left = cap;
  for (const b of blocks) {
    if (left <= 0) break;
    const len = Math.min(left, b.e - b.s);
    out.push({ s: b.s, e: b.s + len });
    left -= len;
  }
  return out;
}
