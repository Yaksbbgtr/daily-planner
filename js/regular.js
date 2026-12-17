// Your regular day: the fixed shape of an ordinary day (wake up, davening, meals, lights out), set once. There can
// be several kinds of day (Weekday, Sunday, Shabbos, Vacation, your own), each with its own times. Every day of the
// week has its usual kind, and any dates can be set to another kind (a vacation, a day off).
// It shows on Today's timeline and in the calendar's Day and Week views, and its times count as taken when the
// planner looks for free time, except ones marked open (work, homework): tasks can be planned into those.
import * as D from './dates.js';
import * as store from './store.js';
import { isRestDay } from './jewish.js';
import { emojiOf, glyph, iconName, iconChoices } from './emoji.js';
import { esc, sheet, toast, $ } from './ui.js';

const DAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'], DAYNAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const st = { type: null };

// The four kinds of day everyone starts with. Nothing is saved for them until you change one, so a new device
// that has not synced yet cannot overwrite your changes with these.
const BUILTIN = [
  { id: 'dt-weekday', title: 'Weekday', emoji: 'briefcase', days: [1, 2, 3, 4, 5], order: 0 },
  { id: 'dt-sunday', title: 'Sunday', emoji: 'sun', days: [0], order: 1 },
  { id: 'dt-shabbos', title: 'Shabbos', emoji: 'candle', days: [6], order: 2 },
  { id: 'dt-vacation', title: 'Vacation', emoji: 'plane', days: [], order: 3 },
];
const FIRST = 'dt-weekday';
export function types() {
  const out = BUILTIN.map((b) => ({ ...b, k: 'dtype', made: b.order, ...(store.get(b.id) || {}) }));
  for (const t of store.all('dtype')) if (!BUILTIN.some((b) => b.id === t.id)) out.push({ order: 10, ...t });
  return out.filter((t) => !t.gone).sort((a, b) => (a.order ?? 10) - (b.order ?? 10) || a.made - b.made);
}
export const typeById = (id) => types().find((t) => t.id === id) || null;
const usualOf = (dow) => types().find((t) => (t.days || []).includes(dow)) || null;

// The dates set to another kind of day. The newest setting wins where two overlap; 'usual' puts dates back.
const spans = () => store.all('dspan').sort((a, b) => b.made - a.made);
const spanOn = (day) => spans().find((s) => s.from <= day && day <= s.to);
// The usual kind for a date: Shabbos and Yom Tov get the Saturday kind.
export const usualFor = (day) => usualOf(isRestDay(day) ? 6 : D.dow(day));
export function typeOf(day) {
  const s = spanOn(day);
  if (s && s.type !== 'usual') { const t = typeById(s.type); if (t) return t; }
  return usualFor(day);
}
export const isOverride = (day) => { const s = spanOn(day); return !!(s && s.type !== 'usual' && typeById(s.type) && typeById(s.type).id !== usualFor(day)?.id); };

export const all = () => store.all('rblock').sort((a, b) => a.at.localeCompare(b.at) || a.made - b.made);
// Times saved before there were kinds of day belong to Weekday.
const typeOfBlock = (b) => (typeById(b.type || FIRST) ? b.type || FIRST : null);
export const blocksOf = (tid) => all().filter((b) => typeOfBlock(b) === tid);
// A time moved on the Timeline moves on that date only: its block keeps { moved: { date: { at, end } } }.
export const on = (day) => { const t = typeOf(day); return t ? blocksOf(t.id).map((b) => (b.moved?.[day] ? { ...b, ...b.moved[day] } : b)).sort((a, b) => a.at.localeCompare(b.at)) : []; };
// The block with its time on one date set to at–end (back to its usual time drops the change); old dates are let go.
export function moveOn(b, day, at, end) {
  const keep = Object.entries(b.moved || {}).filter(([d]) => d !== day && d >= D.addDays(D.iso(), -7));
  if (at !== b.at || end !== b.end) keep.push([day, { at, end }]);
  const { moved, ...rest } = b;
  return keep.length ? { ...rest, moved: Object.fromEntries(keep) } : rest;
}
export const range = (b) => (b.end ? `${D.time(b.at)} – ${D.time(b.end)}` : D.time(b.at));
export function daysText(days = []) {
  const k = [...days].sort().join('');
  if (!k) return 'Only on dates you pick';
  if (k === '0123456') return 'Every day';
  const runs = { 12345: 'Monday to Friday', '012345': 'Sunday to Friday', '01234': 'Sunday to Thursday', 1234: 'Monday to Thursday', '06': 'Saturday and Sunday' };
  return runs[k] || [...days].sort().map((d) => (days.length === 1 ? DAYNAMES[d] : DAYNAMES[d].slice(0, 3))).join(', ');
}
const pickTypes = (name, cur, extra = '', list = types()) => `<div class="seg wide" role="radiogroup">${extra}${list.map((t) => `<label><input type="radio" name="${name}" value="${esc(t.id)}" ${cur === t.id ? 'checked' : ''}><span>${glyph(t.emoji || 'calendar')} ${esc(t.title)}</span></label>`).join('')}</div>`;
const errOf = (f) => (m) => { $('.err', f).textContent = m; $('.err', f).hidden = false; return false; };

// One time of the day. From the calendar (day and time given) there is also a way to add an event there instead,
// since the regular day covers the empty hours you would otherwise tap.
export function edit(b, { type, day } = {}) {
  const isNew = !b;
  b ||= { id: store.uid(), k: 'rblock', made: Date.now(), title: '', at: '', end: null, type: type || st.type || FIRST, emoji: null };
  const tid = typeOfBlock(b) || FIRST;
  sheet(isNew ? 'Add a time' : 'Regular day', `<label>What <input name="title" ${isNew ? 'autofocus' : ''} value="${esc(b.title)}" placeholder="Shacharis"></label>
    <div class="row2"><label>From <input type="time" name="at" value="${esc(b.at)}" required></label><label>Until <input type="time" name="end" value="${esc(b.end || '')}"></label></div>
    <p class="hint">“Until” is optional.</p>
    <label class="check"><input type="checkbox" name="open" ${b.open ? 'checked' : ''}> Open for tasks</label>
    <p class="hint">On for times like work or homework, when tasks can be planned in. Off: the planner keeps this time free of tasks.</p>
    <fieldset><legend>Kind of day</legend>${pickTypes('type', tid)}</fieldset>
    <fieldset><legend>Icon</legend>${iconChoices(b.emoji ? iconName({ ...b, k: 'routine' }) : '')}</fieldset>
    ${day && !isNew ? `<button type="button" class="plain" data-act="quickAdd" data-kind="event" data-date="${esc(day)}" data-time="${esc(b.at)}">+ Add an event at ${esc(D.time(b.at))} instead</button>` : ''}
    <p class="err" role="alert" hidden></p>`, {
    del: isNew ? null : 'Delete',
    on: {
      save: (f) => {
        const title = f.title.value.trim(), at = f.at.value, end = f.end.value || null, err = errOf(f);
        if (!title) return err('Give it a name.');
        if (!at) return err('Pick a time.');
        if (end === at) return err('“Until” has to be after “From”.');
        const { days, ...rest } = b; // Kinds of day decide the days now.
        st.type = f.type.value || tid;
        store.change(() => store.put({ ...rest, title: title.slice(0, 60), at, end, type: st.type, emoji: f.emoji.value || null, open: f.open.checked || undefined }));
      },
      del: () => toast(`“${b.title}” removed`, store.change(() => store.remove(b.id))),
    },
  });
}

// A kind of day: its name, icon and the days of the week it is usually. A day of the week has one usual kind, so
// picking it here takes it from the kind that had it.
export function editType(t) {
  const isNew = !t;
  t ||= { id: store.uid(), k: 'dtype', made: Date.now(), title: '', emoji: 'calendar', days: [] };
  const days = t.days || [];
  sheet(isNew ? 'New kind of day' : 'Kind of day', `<label>Name <input name="title" ${isNew ? 'autofocus' : ''} value="${esc(t.title)}" placeholder="Bein hazmanim"></label>
    <fieldset><legend>Usually on</legend><div class="days" role="group" aria-label="Days">${DAYS.map((d, i) => `<label><input type="checkbox" name="wd" value="${i}" ${days.includes(i) ? 'checked' : ''} aria-label="${DAYNAMES[i]}"><span>${d}</span></label>`).join('')}</div>
    <p class="hint">Leave them all off for a kind of day you pick for certain dates, like a vacation. Saturday’s kind is used on Yom Tov too.</p></fieldset>
    <fieldset><legend>Icon</legend>${iconChoices(t.emoji || 'calendar', { auto: false })}</fieldset>
    <p class="err" role="alert" hidden></p>`, {
    del: isNew ? null : 'Delete this kind of day',
    on: {
      save: (f) => {
        const title = f.title.value.trim(), wd = [...f.querySelectorAll('[name=wd]:checked')].map((x) => +x.value);
        if (!title) return errOf(f)('Give it a name.');
        st.type = t.id;
        store.change(() => {
          for (const o of types()) if (o.id !== t.id && o.days?.some((d) => wd.includes(d))) store.put({ ...o, days: o.days.filter((d) => !wd.includes(d)) });
          store.put({ ...t, k: 'dtype', title: title.slice(0, 30), emoji: f.emoji.value || t.emoji, days: wd });
        });
      },
      del: () => {
        if (st.type === t.id) st.type = null;
        toast(`“${t.title}” deleted`, store.change(() => {
          blocksOf(t.id).forEach((b) => store.remove(b.id));
          store.all('dspan').filter((s) => s.type === t.id).forEach((s) => store.remove(s.id));
          if (BUILTIN.some((b) => b.id === t.id)) store.put({ ...t, k: 'dtype', gone: true, days: [] }); else store.remove(t.id);
        }));
      },
    },
  });
}

// Copy another kind's times into this one, to start a Sunday from your Weekday and change what differs.
export function copyInto(tid) {
  const t = typeById(tid), from = types().filter((o) => o.id !== tid && blocksOf(o.id).length);
  if (!t || !from.length) return;
  sheet(`Copy times into ${t.title}`, `<fieldset><legend>Copy from</legend>${pickTypes('from', from[0].id, '', from)}</fieldset>
    <p class="hint">The times are added to ${esc(t.title)}. Change or delete any of them after.</p>`, {
    save: 'Copy',
    on: {
      save: (f) => {
        const src = blocksOf(f.from.value);
        let n = 0;
        toast(`${src.length} times copied into ${t.title}`, store.change(() => src.forEach((b) => { const { days, ...rest } = b; store.put({ ...rest, id: store.uid(), made: Date.now() + n++, type: tid }); })));
      },
    },
  });
}

// Set some dates to a kind of day: a vacation, a day off, a Sunday that runs like a weekday.
export function editSpan(s, day) {
  const isNew = !s;
  const d0 = day || D.iso();
  s ||= { id: store.uid(), k: 'dspan', made: Date.now(), from: d0, to: d0, type: typeOf(d0)?.id || FIRST };
  const usual = usualFor(s.from), cur = day && !isOverride(day) ? 'usual' : s.type;
  sheet(day ? `${D.shortDay(day)}` : isNew ? 'Set a kind of day' : 'Dates', `<fieldset><legend>Kind of day</legend>${pickTypes('type', cur, day ? `<label><input type="radio" name="type" value="usual" ${cur === 'usual' ? 'checked' : ''}><span>${glyph('calendar-check')} Usual${usual ? ` (${esc(usual.title)})` : ''}</span></label>` : '', types().filter((t) => !day || t.id !== usual?.id))}</fieldset>
    <div class="row2"><label>From <input type="date" name="from" value="${esc(s.from)}"></label><label>Through <input type="date" name="to" value="${esc(s.to)}"></label></div>
    <p class="hint">For one day, leave both the same.</p>
    <p class="err" role="alert" hidden></p>`, {
    del: isNew || day ? null : 'Remove',
    on: {
      save: (f) => {
        const type = f.type.value, from = f.from.value, to = f.to.value, err = errOf(f);
        if (!type) return err('Pick a kind of day.');
        if (!D.isRealDate(from) || !D.isRealDate(to)) return err('Pick the dates.');
        if (to < from) return err('“Through” can’t be before “From”.');
        store.change(() => {
          // Settings for exactly these dates are replaced, not stacked up.
          store.all('dspan').filter((o) => o.id !== s.id && o.from >= from && o.to <= to).forEach((o) => store.remove(o.id));
          store.put({ ...s, from, to, type, made: Math.max(Date.now(), ...store.all('dspan').map((o) => o.made + 1)) });
        });
      },
      del: () => toast('Back to the usual days', store.change(() => store.remove(s.id))),
    },
  });
}

const spanText = (s) => (s.from === s.to ? D.shortDay(s.from) : `${D.shortDay(s.from)} – ${D.shortDay(s.to)}`);

// Settings: the kinds of day as tiles, the chosen one's times, and the dates set to another kind.
export function card() {
  const ts = types();
  if (!ts.some((t) => t.id === st.type)) st.type = ts[0]?.id || null;
  const t = typeById(st.type), l = t ? blocksOf(t.id) : [];
  const tiles = ts.map((o) => `<button data-act="pickDayType" data-id="${esc(o.id)}" aria-pressed="${o.id === st.type}"><span class="pe">${glyph(o.emoji || 'calendar')}</span><span class="pn" dir="auto">${esc(o.title)}</span><span class="pc">${blocksOf(o.id).length || '–'}</span></button>`).join('')
    + '<button data-act="editDayType" aria-label="New kind of day"><span class="pe">+</span><span class="pn">New</span><span class="pc">&nbsp;</span></button>';
  const rows = l.map((b) => `<button class="calrow ckrow rbrow" data-act="editBlock" data-id="${esc(b.id)}"><span class="ckic" aria-hidden="true">${emojiOf({ ...b, k: 'routine' })}</span><span class="nm" dir="auto">${esc(b.title)}${b.open ? '<span class="hint">Open for tasks</span>' : ''}</span><span class="hint">${esc(range(b))}</span></button>`).join('');
  const today = D.iso(), up = spans().filter((s) => s.type !== 'usual' && s.to >= today && typeById(s.type)).sort((a, b) => a.from.localeCompare(b.from));
  const canCopy = t && types().some((o) => o.id !== t.id && blocksOf(o.id).length);
  return `<section class="card" id="regular"><header><h2>Regular day</h2></header>
    <div class="parts" role="group" aria-label="Kinds of day">${tiles}</div>
    ${t ? `<div class="pad"><p class="hint rbtype">${esc(t.title)}: ${esc(daysText(t.days))} · <button class="plain" data-act="editDayType" data-id="${esc(t.id)}">Change</button></p>
    ${rows || `<p class="empty">No times for ${esc(t.title)} yet.</p>`}
    <div class="links"><button class="plain" data-act="editBlock" data-type="${esc(t.id)}">+ Add a time</button>${!l.length && canCopy ? `<button class="plain" data-act="copyDayType" data-id="${esc(t.id)}">Copy times from another kind</button>` : ''}${all().length ? '' : '<button class="plain" data-act="sampleDay">Start with a sample day</button>'}</div></div>` : ''}
    <div class="pad"><h3 class="rbsub">Vacations and days off</h3>
    ${up.map((s) => { const o = typeById(s.type); return `<button class="calrow ckrow rbrow" data-act="editDaySpan" data-id="${esc(s.id)}"><span class="ckic" aria-hidden="true">${glyph(o.emoji || 'calendar')}</span><span class="nm" dir="auto">${esc(o.title)}</span><span class="hint">${esc(spanText(s))}</span></button>`; }).join('') || '<p class="hint">Set dates to another kind of day, like a vacation. You can also tap the kind of day in the calendar’s Day view.</p>'}
    <div class="links"><button class="plain" data-act="editDaySpan">+ Set dates</button></div></div></section>`;
}

// The kind of day for a date, as a button that changes it (Today's timeline, the calendar's Day view).
export function dayChip(day) {
  const t = typeOf(day);
  return `<button class="pillbtn rbchip ${isOverride(day) ? 'set' : ''}" data-act="dayType" data-day="${esc(day)}" aria-label="Kind of day: ${esc(t?.title || 'none')}. Change">${glyph(t?.emoji || 'calendar', 'g s')} ${esc(t?.title || 'Regular day')}</button>`;
}

export function sample() {
  const S = [['Wake up', '07:00', null, 'sunrise'], ['Shacharis', '07:15', '08:00', 'hand-heart'], ['Breakfast', '08:00', '08:30', 'chef-hat'], ['Lunch', '13:00', '13:30', 'utensils'],
    ['Mincha', '13:30', '13:45', 'hand-heart'], ['Supper', '18:30', '19:15', 'utensils'], ['Maariv', '21:00', '21:15', 'hand-heart'], ['Wind down', '22:30', '23:00', 'smartphone'], ['Lights out', '23:00', null, 'bed']];
  let n = 0;
  const type = st.type || FIRST;
  const undo = store.change(() => { for (const [title, at, end, emoji] of S) store.put({ id: store.uid(), k: 'rblock', made: Date.now() + n++, title, at, end, emoji, type }); });
  toast('Sample day added. Tap any time to change it.', undo);
}
