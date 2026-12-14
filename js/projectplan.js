// Projects: break one into tasks (Claude proposes, you pick) and spread its tasks over the days before its deadline
// (js/schedule.js, in order, as proposals). Nothing is added or moved until you tap Add or Apply.
import * as D from './dates.js';
import * as store from './store.js';
import * as M from './model.js';
import * as S from './schedule.js';
import * as ai from './ai.js';
import { dayTime } from './daytime.js';
import { review } from './replan.js';
import { esc, sheet, toast } from './ui.js';

const span = (m) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`);
const tasksOf = (pid) => store.all('task').filter((t) => t.proj === pid).sort((a, b) => (a.made || 0) - (b.made || 0));

export async function breakdown(pid) {
  const p = store.get(pid);
  if (!p) return;
  toast('Asking Claude…');
  let list;
  try { list = await ai.projectTasks(p, tasksOf(pid).map((t) => t.title)); } catch (e) { toast(e.message); return; }
  if (!list.length) { toast('Claude had nothing to add.'); return; }
  sheet('Break into tasks', `<p class="hint">Claude saw the project's name, notes, deadline and the names of its tasks. Untick what you don't want.</p>
    <ul class="rows card replan">${list.map((x, i) => `<li><label class="check"><input type="checkbox" data-i="${i}" checked> <span dir="auto">${esc(x.title)}</span> <span class="hint">${esc(span(x.minutes))}</span></label></li>`).join('')}</ul>`, {
    save: 'Add',
    on: { save: (f) => {
      const picked = [...f.querySelectorAll('[data-i]:checked')].map((x) => list[+x.dataset.i]);
      if (!picked.length) return;
      // made goes up by one each, so the tasks keep Claude's order.
      const now = Date.now();
      const undo = store.change(() => picked.forEach((x, i) => store.put({ id: store.uid(), k: 'task', made: now + i, title: x.title, proj: pid, dur: x.minutes, date: null, due: null, time: null, rule: null, star: false, tags: [], notes: '', done: null })));
      toast(`Added ${picked.length} task${picked.length === 1 ? '' : 's'}`, undo);
    } },
  });
}

// Proposals for the project's open tasks, in order, from today to its deadline (or the next two weeks), at most
// cap minutes of it a day. Tasks already planned for today or later stay where they are.
export function proposals(pid, cap = 120, today = D.iso()) {
  const p = store.get(pid);
  const last = p?.due && p.due >= today ? p.due : D.addDays(today, 13);
  const days = Math.min(60, D.diffDays(today, last) + 1);
  const tasks = tasksOf(pid).filter((t) => !t.done && !(t.date && t.date >= today) && !(M.kindOf(t) === 'day' && M.onDay(t) >= today));
  const skip = new Set(tasks.map((t) => t.id));
  const free = {};
  for (let i = 0; i < days; i++) { const d = D.addDays(today, i); free[d] = S.capFree(dayTime(d, today, { skip }).free, cap); }
  const H = M.history(store.all('task')), len = (t) => M.planLen(t, H);
  const W = S.workOf(store.settings());
  const due = (t) => { const d = M.dueOf(t) || p?.due || null; return d && d < today ? today : d; };
  const out = S.placeTasks({ tasks, free, est: (t) => len(t).min, dueOf: due, buffer: W.buffer, minBlock: W.minBlock, inOrder: true });
  const byId = Object.fromEntries(tasks.map((t) => [t.id, t]));
  const rows = out.moves.map((m) => ({ kind: 'move', t: byId[m.id], ...m, on: true, text: `${byId[m.id].title}: ${m.date === today ? 'today' : D.friendly(m.date, today)} at ${D.time(m.time)} (${len(byId[m.id]).guess ? 'about ' : ''}${span(m.min)})` }));
  for (const c of out.cant) rows.push({ kind: 'warn', t: byId[c.id], on: false, text: `${byId[c.id].title}: no room${c.due ? ` before ${D.friendly(c.due, today)}` : ''}. Allow more time a day, or move the deadline.` });
  return rows;
}

export function schedule(pid) {
  const p = store.get(pid);
  if (!p) return;
  let cap = 120;
  const caps = [[60, '1 h'], [120, '2 h'], [180, '3 h'], [0, 'All that fits']];
  review(`Plan “${p.title}”`, proposals(pid, cap),
    `Spreads the open tasks over the days ${p.due ? `until ${D.friendly(p.due)}` : 'of the next two weeks'}, in order, around your appointments. Choose how much time a day:`,
    'Every task is already planned or done.', {
      extra: `<div class="seg" role="group" aria-label="Time a day">${caps.map(([v, n]) => `<button type="button" data-cap="${v}" aria-pressed="${v === cap}">${n}</button>`).join('')}</div>`,
      setup: (f, redraw) => f.querySelectorAll('[data-cap]').forEach((b) => { b.onclick = () => { cap = +b.dataset.cap; f.querySelectorAll('[data-cap]').forEach((x) => x.setAttribute('aria-pressed', x === b)); redraw(proposals(pid, cap)); }; }),
    });
}
