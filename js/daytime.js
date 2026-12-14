// One day's time, from the planner's own data: what is fixed or booked, and what is free to work in.
// Shared by Today (timeline, Now card, fit line) and Replan.
import * as D from './dates.js';
import * as store from './store.js';
import * as J from './jewish.js';
import * as M from './model.js';
import * as S from './schedule.js';
import { eventsOn, taskSort } from './agenda.js';
import * as R from './regular.js';

const p2 = (n) => String(n).padStart(2, '0');
export const hm = (d) => `${p2(d.getHours())}:${p2(d.getMinutes())}`;

// skip: ids of tasks being replanned, so their current times do not count as busy.
export function dayTime(day, today = D.iso(), { skip = new Set(), now = new Date() } = {}) {
  const evs = eventsOn(day);
  const tasks = store.all('task').filter((t) => M.dayOf(t) === day && (!t.done || D.iso(new Date(t.done)) >= day)).sort(taskSort);
  const anytime = [...evs.filter((e) => !e.time && !(e.cont && e.end)), ...tasks.filter((t) => !t.time)];
  const timed = [
    ...evs.filter((e) => e.time || (e.cont && e.end)).map((e) => ({ kind: 'event', at: e.time || '00:00', end: e.end, e })),
    ...tasks.filter((t) => t.time).map((t) => ({ kind: 'task', at: t.time, end: t.dur ? D.addMinutes(t.time, t.dur) : null, t })),
    // Your regular day (js/regular.js): wake up, davening, meals, lights out.
    ...R.on(day).map((b) => ({ kind: 'routine', at: b.at, end: b.end, b })),
  ];
  // Sunrise, sunset and candle lighting sit in the day as markers.
  const z = J.zmanim(day);
  if (z) {
    const pick = { sunrise: 'sunrise', sunset: 'sunset' };
    for (const x of z) if (pick[x.id]) timed.push({ kind: 'zman', at: hm(x.at), name: x.name, emoji: pick[x.id], when: x.at });
    for (const x of J.day(day).items) if (x.at && (x.kind === 'candles' || x.kind === 'ends')) timed.push({ kind: 'zman', at: hm(x.at), name: x.text, emoji: 'candle', when: x.at, holy: true });
  }
  const nowM = day === today ? now.getHours() * 60 + now.getMinutes() : null;
  // Free time to work in: within working hours, from now on today, around everything timed (with the buffer), on
  // days that are not Shabbos or Yom Tov, and ending an hour (prepMin) before candle lighting.
  const s = store.settings(), W = S.workOf(s);
  const busy = timed.filter((x) => x.kind !== 'zman' && !(x.kind === 'task' && (x.t.done || skip.has(x.t.id))) && !(x.kind === 'routine' && x.b.open)).map((x) => (x.kind === 'event'
    ? (x.e.time ? S.stretch(x.e.time, x.e.end, 30) : { s: 0, e: S.mins(x.e.end) })
    : x.kind === 'routine' ? S.stretch(x.at, x.end, 15)
    : S.stretch(x.at, null, M.leftOf(x.t).min)));
  const candles = J.day(day).items.find((x) => x.kind === 'candles' && x.at);
  const prep = Number.isFinite(s.prepMin) ? s.prepMin : 60;
  const from = Math.max(S.mins(W.dayStart), nowM ?? 0), to = Math.min(S.mins(W.dayEnd), candles ? S.mins(hm(candles.at)) - prep : 1440);
  const free = day < today || J.isRestDay(day) ? [] : S.freeBlocks(busy, { from: Math.ceil(from / 5) * 5, to, buffer: W.buffer, min: W.minBlock });
  return { evs, tasks, anytime, timed, busy, free, nowM, W };
}
