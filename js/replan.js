// Replan: fits today's and the coming days' flexible work into free time (js/schedule.js) and shows it as proposals
// to tick. Nothing changes until Apply, and Apply can be undone. Fixed appointments and deadlines are never moved.
import * as D from './dates.js';
import * as store from './store.js';
import * as M from './model.js';
import * as S from './schedule.js';
import * as sync from './sync.js';
import { dayTime } from './daytime.js';
import { esc, sheet, toast } from './ui.js';

const DAYS = 7;
const span = (m) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`);

// What Replan looks at: work planned for today (not yet at a set time still ahead), work left from before, things
// past their deadline, and unplanned things due today.
export function scope(today = D.iso(), now = new Date()) {
  const nowM = now.getHours() * 60 + now.getMinutes(), soon = D.addDays(today, 3);
  return store.all('task').filter((t) => {
    if (t.done || M.notYet(t, today)) return false;
    const day = M.dayOf(t);
    if (day === today && M.kindOf(t) !== 'any') return !t.time || S.mins(t.time) < nowM;
    if (M.isLeftover(t, today) || M.isLate(t, today)) return true;
    const due = M.kindOf(t) === 'due' ? M.dueOf(t) : null;
    return !!due && due <= soon;
  });
}

export function proposals(today = D.iso(), now = new Date()) {
  const tasks = scope(today, now);
  const skip = new Set(tasks.map((t) => t.id));
  const free = {};
  for (let i = 0; i < DAYS; i++) { const d = D.addDays(today, i); free[d] = dayTime(d, today, { skip, now }).free; }
  const W = S.workOf(store.settings());
  // Past its deadline: still as soon as possible; its deadline is not changed.
  const due = (t) => { const d = M.dueOf(t); return d && d < today ? today : d; };
  // Lengths learned from finished work: longer when you usually run over, a guess from like tasks when unset.
  const H = M.history(store.all('task')), len = (t) => M.planLen(t, H);
  const out = S.placeTasks({ tasks, free, est: (t) => len(t).min, dueOf: due, rank: (t) => M.urgency(t, today), buffer: W.buffer, minBlock: W.minBlock });
  const byId = Object.fromEntries(tasks.map((t) => [t.id, t]));
  const rows = [];
  for (const m of out.moves) {
    const t = byId[m.id];
    if (t.date === m.date && t.time === m.time) continue;
    const later = m.date > today && t.date === today;
    rows.push({ kind: 'move', t, ...m, on: true, text: `${t.title}: ${m.date === today ? 'today' : D.friendly(m.date, today)} at ${D.time(m.time)} (${len(t).guess ? 'about ' : ''}${span(m.min)}${len(t).stretched ? `, since you usually need ${len(t).stretched}× your estimate` : ''})${later ? ', since today is full' : ''}` });
  }
  const sess = {};
  for (const x of out.sessions) (sess[x.id] ||= []).push(x);
  for (const [id, parts] of Object.entries(sess)) {
    const t = byId[id];
    rows.push({ kind: 'sessions', t, parts, on: true, text: `${t.title}: ${parts.length} work sessions, ${parts.map((p) => `${p.date === today ? 'today' : D.friendly(p.date, today)} ${D.time(S.hhmm(p.s))}–${D.time(S.hhmm(p.e))}`).join(', ')}` });
  }
  for (const c of out.cant) {
    const t = byId[c.id], d = M.dueOf(t);
    rows.push(d
      ? { kind: 'warn', t, on: false, text: `${t.title} does not fit before its deadline (${D.friendly(d, today)}). Make time, shorten it, or change the deadline yourself.` }
      : { kind: 'later', t, on: false, text: `${t.title}: no room this week. Move it to Later?` });
  }
  return rows;
}

export function open() {
  review('Replan', proposals(D.iso()), 'Fits your flexible work into free time. Appointments and deadlines stay put. Untick anything you don\'t want.', 'Nothing to replan: everything for today already has a time, or there is nothing pressing.');
}

// Shows proposals to tick; Apply does the ticked ones as one change that Undo takes back. extra: HTML above the list
// (with setup(form, redraw) to wire it).
// A task's name in its own direction (Hebrew stays right to left), the rest of the line left to right.
const line = (r) => { const n = r.t?.title || ''; return n && r.text.startsWith(n) ? `<bdi>${esc(n)}</bdi>${esc(r.text.slice(n.length))}` : esc(r.text); };
export function review(title, rows, intro, none, { extra = '', setup = null } = {}) {
  const focusCal = (sync.appleInfo()?.cals || []).find((c) => c.focus)?.id;
  const list = (rs) => (rs.length
    ? `<ul class="rows card replan">${rs.map((r, i) => `<li><label class="check ${r.kind === 'warn' ? 'warnrow' : ''}">${r.kind === 'warn' ? '<span class="warnmark" aria-hidden="true">!</span>' : `<input type="checkbox" data-i="${i}" ${r.on ? 'checked' : ''}>`} <span>${line(r)}</span></label></li>`).join('')}</ul>`
    : `<p class="hint">${esc(none)}</p>`);
  sheet(title, `<p class="hint">${esc(intro)}</p>${extra}<div data-rows>${list(rows)}</div>`, {
    save: 'Apply',
    setup: (f) => setup?.(f, (rs) => { rows = rs; f.querySelector('[data-rows]').innerHTML = list(rs); }),
    on: { save: (f) => {
      const picked = [...f.querySelectorAll('[data-i]:checked')].map((x) => rows[+x.dataset.i]);
      if (!picked.length) return;
      const undo = store.change(() => {
        for (const r of picked) {
          const t = store.get(r.t.id);
          if (!t || t.done) continue;
          if (r.kind === 'move') store.put(M.moveTo(t, r.date, r.time));
          else if (r.kind === 'later') store.put(M.unschedule(t));
          else if (r.kind === 'sessions') {
            store.put(M.moveTo(t, r.parts[0].date, null));
            for (const p of r.parts) store.put({ id: store.uid(), k: 'event', made: Date.now(), title: t.title, date: p.date, time: S.hhmm(p.s), end: S.hhmm(p.e), rule: null, color: t.color || '#ff8a5c', loc: '', notes: '', task: t.id, session: true, ...(focusCal ? { acal: focusCal } : {}) });
          }
        }
      });
      toast(`${title === 'Replan' ? 'Replanned' : 'Planned'} ${picked.length} thing${picked.length === 1 ? '' : 's'}`, undo);
    } },
  });
}
