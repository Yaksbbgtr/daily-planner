// Morning planning and evening wrap-up, after Sunsama's daily rituals.
import * as D from './dates.js';
import * as store from './store.js';
import { emojiOf, glyph } from './emoji.js';
import { esc, sheet, toast, color } from './ui.js';
import * as M from './model.js';
import * as S from './schedule.js';
import * as J from './jewish.js';
import { dayTime } from './daytime.js';

const row = (t, opts, pick) => `<li class="task"><div class="text" style="--c:${color(t.color)}"><span class="bubble" aria-hidden="true">${emojiOf(t)}</span><span class="tx"><span class="t">${esc(t.title)}</span>${t.date || M.dueOf(t) ? `<span class="meta">${[t.date ? esc(D.friendly(t.date)) : '', M.dueOf(t) && M.dueOf(t) !== t.date ? `due ${esc(D.friendly(M.dueOf(t)))}` : ''].filter(Boolean).join(' · ')}</span>` : ''}</span></div>
  <div class="movebtns" role="group" aria-label="${esc(t.title)}">${opts.map(([v, n]) => `<button type="button" data-id="${esc(t.id)}" data-v="${v}" aria-pressed="${v === pick}">${n}</button>`).join('')}</div></li>`;

function choices(form) {
  form.addEventListener('click', (e) => {
    const b = e.target.closest('.movebtns button');
    if (!b) return;
    b.parentElement.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b));
  });
  return () => Object.fromEntries([...form.querySelectorAll('.movebtns [aria-pressed=true]')].map((b) => [b.dataset.id, b.dataset.v]));
}

export function planDay() {
  const today = D.iso();
  // Left from before: planned for a past day, or past its deadline. Nothing moves unless you say so.
  const late = store.all('task').filter((t) => M.isLate(t, today) || M.isLeftover(t, today));
  // Anytime to-dos, and By-a-deadline tasks not planned yet (soonest deadline first)
  const inbox = store.all('task').filter((t) => !t.done && M.kindOf(t) !== 'day' && !t.date && !M.isLate(t, today) && !M.isToday(t, today) && !M.notYet(t, today))
    .sort((a, b) => (M.dueOf(a) || '9999').localeCompare(M.dueOf(b) || '9999')).slice(0, 30);
  const due = store.all('task').filter((t) => !t.done && M.isToday(t, today));
  let read;
  sheet('Plan your day', `<p class="hint">${due.length ? `${due.length} task${due.length > 1 ? 's' : ''} already on today.` : 'Nothing on today yet.'} Choose what else today is for.</p>
    ${late.length ? `<h3>Left from before</h3><ul class="rows card ritual-list">${late.map((t) => row(t, [['keep', 'Leave it'], ['today', 'Today'], ['later', 'Later'], ['done', 'Done']], 'keep')).join('')}</ul>` : ''}
    ${inbox.length ? `<h3>From your inbox</h3><ul class="rows card ritual-list">${inbox.map((t) => row(t, [['today', 'Today'], ['skip', 'Not today']], 'skip')).join('')}</ul>` : ''}
    ${!late.length && !inbox.length ? `<p class="bigcount">${glyph('sun', 'g big')}</p><p class="hint" style="text-align:center">You are all caught up.</p>` : ''}`, {
    save: 'Start my day',
    setup: (f) => { read = choices(f); },
    on: { save: () => {
      const pick = read();
      const undo = store.change(() => {
        for (const [id, v] of Object.entries(pick)) {
          const t = store.get(id);
          if (!t) continue;
          if (v === 'today') store.put(M.moveTo(t, today, t.time));
          else if (v === 'later') store.put(M.unschedule(t));
          else if (v === 'done') M.completeRecs(t, { uid: store.uid }).recs.forEach((r) => store.put(r));
        }
        store.put({ id: 'plan:' + today, k: 'mark' });
      });
      toast('Your day is planned', undo);
      // Then fit today's work into the free time, as proposals (Replan). The sheet closes first.
      setTimeout(() => import('./replan.js').then((r) => { if (r.proposals().length) r.open(); }), 450);
    } },
  });
}

export function wrapDay() {
  const today = D.iso(), tomorrow = D.addDays(today, 1);
  const done = store.all('task').filter((t) => t.done && D.iso(new Date(t.done)) === today);
  const open = store.all('task').filter((t) => !t.done && t.date && t.date <= today);
  // What got done (with the time focused on it), what is left, and what tomorrow looks like. Nothing left moves
  // unless you pick it. The journal is optional.
  const spent = Math.round(done.reduce((n, t) => n + (t.spent || 0), 0));
  const fmt = (m) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`);
  const tm = dayTime(tomorrow, today);
  const tEv = tm.evs.filter((e) => e.time).sort((a, b) => a.time.localeCompare(b.time));
  const tTasks = tm.tasks.filter((t) => !t.done);
  const H = M.history(store.all('task'));
  const work = tTasks.filter((t) => !t.time).reduce((n, t) => n + M.planLen(t, H).min, 0);
  const freeT = S.freeTotal(tm.free);
  const tomorrowLine = J.isRestDay(tomorrow) ? 'Tomorrow is a day of rest.'
    : `${tEv.length ? `${tEv.length} event${tEv.length > 1 ? 's' : ''}, the first at ${D.time(tEv[0].time)}` : 'No events'}; ${tTasks.length} task${tTasks.length === 1 ? '' : 's'} planned${work ? ` (about ${fmt(work)})` : ''}; ${fmt(freeT)} free to work.${work > freeT ? ' That is more than fits: leave some for later.' : ''}`;
  let read;
  sheet('Review your day', `<p class="bigcount">${done.length ? `${done.length} ${glyph('party-popper', 'g big')}` : glyph('moon', 'g big')}</p><p class="hint" style="text-align:center">${done.length ? `You finished ${done.length} task${done.length > 1 ? 's' : ''} today${spent ? `, with ${fmt(spent)} of focus` : ''}.` : 'A quiet day. That counts too.'}</p>
    ${done.length ? `<details><summary>Done today</summary><ul class="rows">${done.map((t) => `<li class="task"><span class="tx"><span class="t">${esc(t.title)}</span>${t.spent ? `<span class="meta">${fmt(Math.round(t.spent))}${t.dur ? ` of ${fmt(t.dur)} estimated` : ''}</span>` : ''}</span></li>`).join('')}</ul></details>` : ''}
    ${open.length ? `<h3>Still open</h3><ul class="rows card ritual-list">${open.map((t) => row(t, [['keep', 'Leave it'], ['tomorrow', 'Tomorrow'], ['later', 'Later'], ['done', 'Done']], 'keep')).join('')}</ul>` : ''}
    <h3>Tomorrow</h3><p class="hint">${esc(tomorrowLine)}</p>
    <label>A line for your journal (optional) <textarea name="j" rows="3" placeholder="What went well today?">${esc(store.get('j:' + today)?.body)}</textarea></label>`, {
    save: 'Close the day',
    setup: (f) => { read = choices(f); },
    on: { save: (f) => {
      const pick = read(), j = f.j.value;
      const undo = store.change(() => {
        for (const [id, v] of Object.entries(pick)) {
          const t = store.get(id);
          if (!t) continue;
          if (v === 'tomorrow') store.put(M.moveTo(t, tomorrow, t.time));
          else if (v === 'later') store.put(M.unschedule(t));
          else if (v === 'done') M.completeRecs(t, { uid: store.uid }).recs.forEach((r) => store.put(r));
        }
        if (j.trim() && j !== store.get('j:' + today)?.body) store.put({ id: 'j:' + today, k: 'journal', body: j });
        store.put({ id: 'wrap:' + today, k: 'mark' });
      });
      toast('Good night', undo);
    } },
  });
}

export function rollOver() {
  const today = D.iso();
  const late = store.all('task').filter((t) => !t.done && t.date && t.date < today);
  // Only what you asked for: the planned day moves, deadlines stay.
  toast(`Moved ${late.length} to today`, store.change(() => late.forEach((t) => store.put(M.moveTo(t, today, t.time)))));
}
