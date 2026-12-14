// Your regular day: the fixed shape of an ordinary day (wake up, davening, meals, lights out), set once. It shows on
// Today's timeline every day it is set for, and its times count as taken when the planner looks for free time,
// except ones marked open (work, homework): tasks can be planned into those.
import * as D from './dates.js';
import * as store from './store.js';
import { isRestDay } from './jewish.js';
import { emojiOf, glyph, iconName, PICKS } from './emoji.js';
import { esc, sheet, toast, $ } from './ui.js';

const ALL = [0, 1, 2, 3, 4, 5, 6], WEEK = [0, 1, 2, 3, 4, 5];
const DAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'], DAYNAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

export const all = () => store.all('rblock').sort((a, b) => a.at.localeCompare(b.at) || a.made - b.made);
// On Shabbos and Yom Tov only what is set for Saturday shows, so a weekday Yom Tov does not get the work-day shape.
export const on = (day) => {
  const d = isRestDay(day) ? 6 : D.dow(day);
  return all().filter((b) => (b.days || ALL).includes(d));
};
export const range = (b) => (b.end ? `${D.time(b.at)} – ${D.time(b.end)}` : D.time(b.at));
export const daysText = (days = ALL) => {
  const k = [...days].sort().join('');
  return k === '0123456' ? 'Every day' : k === '012345' ? 'Sunday to Friday' : k === '01234' ? 'Sunday to Thursday' : k === '6' ? 'Shabbos' : days.map((d) => DAYNAMES[d].slice(0, 3)).join(', ');
};

export function edit(b) {
  const isNew = !b;
  b ||= { id: store.uid(), k: 'rblock', made: Date.now(), title: '', at: '', end: null, days: WEEK, emoji: null };
  const days = b.days || ALL;
  sheet(isNew ? 'Add to your regular day' : 'Regular day', `<label>What <input name="title" ${isNew ? 'autofocus' : ''} value="${esc(b.title)}" placeholder="Shacharis"></label>
    <div class="row2"><label>From <input type="time" name="at" value="${esc(b.at)}" required></label><label>Until <input type="time" name="end" value="${esc(b.end || '')}"></label></div>
    <p class="hint">“Until” is optional.</p>
    <label class="check"><input type="checkbox" name="open" ${b.open ? 'checked' : ''}> Open for tasks</label>
    <p class="hint">On for times like work or homework, when tasks can be planned in. Off: the planner keeps this time free of tasks.</p>
    <fieldset><legend>Days</legend><div class="days" role="group" aria-label="Days">${DAYS.map((d, i) => `<label><input type="checkbox" name="wd" value="${i}" ${days.includes(i) ? 'checked' : ''} aria-label="${DAYNAMES[i]}"><span>${d}</span></label>`).join('')}</div></fieldset>
    <fieldset><legend>Icon</legend><div class="emojis" role="radiogroup" aria-label="Icon"><label class="auto"><input type="radio" name="emoji" value="" ${b.emoji ? '' : 'checked'}><span>Auto</span></label>${PICKS.map((e) => `<label><input type="radio" name="emoji" value="${e}" ${iconName({ ...b, k: 'routine' }) === e && b.emoji ? 'checked' : ''} aria-label="${e.replace(/-/g, ' ')}"><span>${glyph(e)}</span></label>`).join('')}</div></fieldset>
    <p class="err" role="alert" hidden></p>`, {
    del: isNew ? null : 'Delete',
    on: {
      save: (f) => {
        const title = f.title.value.trim(), at = f.at.value, end = f.end.value || null, wd = [...f.querySelectorAll('[name=wd]:checked')].map((x) => +x.value);
        const err = (m) => { $('.err', f).textContent = m; $('.err', f).hidden = false; return false; };
        if (!title) return err('Give it a name.');
        if (!at) return err('Pick a time.');
        if (end === at) return err('“Until” has to be after “From”.');
        if (!wd.length) return err('Pick at least one day.');
        store.change(() => store.put({ ...b, title: title.slice(0, 60), at, end, days: wd, emoji: f.emoji.value || null, open: f.open.checked || undefined }));
      },
      del: () => toast(`“${b.title}” removed from your regular day`, store.change(() => store.remove(b.id))),
    },
  });
}

// The list on Settings: every part of the day, its time and its days; tap one to change it.
export function card() {
  const l = all();
  const rows = l.map((b) => `<button class="calrow ckrow rbrow" data-act="editBlock" data-id="${esc(b.id)}"><span class="ckic" aria-hidden="true">${emojiOf({ ...b, k: 'routine' })}</span><span class="nm" dir="auto">${esc(b.title)}<span class="hint">${esc(daysText(b.days))}${b.open ? ' · open for tasks' : ''}</span></span><span class="hint">${esc(range(b))}</span></button>`).join('');
  return `<section class="card" id="regular"><header><h2>Regular day</h2></header><div class="pad"><p class="hint">The usual shape of your day. It shows on Today’s timeline, and the planner keeps these times free of tasks, except ones marked open for tasks.</p>${rows}
    <div class="links"><button class="plain" data-act="editBlock">+ Add a time</button>${l.length ? '' : '<button class="plain" data-act="sampleDay">Start with a sample day</button>'}</div></div></section>`;
}

export function sample() {
  const S = [['Wake up', '07:00', null, 'sunrise'], ['Shacharis', '07:15', '08:00', 'hand-heart'], ['Breakfast', '08:00', '08:30', 'chef-hat'], ['Lunch', '13:00', '13:30', 'utensils'],
    ['Mincha', '13:30', '13:45', 'hand-heart'], ['Supper', '18:30', '19:15', 'utensils'], ['Maariv', '21:00', '21:15', 'hand-heart'], ['Wind down', '22:30', '23:00', 'smartphone'], ['Lights out', '23:00', null, 'bed']];
  let n = 0;
  const undo = store.change(() => { for (const [title, at, end, emoji] of S) store.put({ id: store.uid(), k: 'rblock', made: Date.now() + n++, title, at, end, emoji, days: WEEK }); });
  toast('Sample day added (Sunday to Friday). Tap any time to change it.', undo);
}
