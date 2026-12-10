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
