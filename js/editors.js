// The forms for adding and changing things.
import * as D from './dates.js';
import * as store from './store.js';
import { parse } from './quickadd.js';
import { describe, nextAfter } from './recur.js';
import { day as hebDay } from './jewish.js';
import { $, esc, icon, sheet, closeSheet, toast, download, color } from './ui.js';
import { PICKS, guess, emojiOf, glyph, iconName } from './emoji.js';
import { LEADS, DEFAULTS as REM, leadName } from './reminders.js';
import * as ai from './ai.js';
import * as M from './model.js';
import * as sync from './sync.js';

export const fileGlyph = () => glyph('file-text');
export const COLORS = ['#ff8a5c', '#ffc145', '#5fd3a5', '#4cc9f0', '#b69cff', '#ff7eb6', '#9aa5b1'];
const DAYS = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const DAYNAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

const dayPicks = (picked) => `<div class="days" role="group" aria-label="Days">${DAYS.map((d, i) => `<label><input type="checkbox" name="wd" value="${i}" ${picked.includes(i) ? 'checked' : ''} aria-label="${DAYNAMES[i]}"><span>${d}</span></label>`).join('')}</div>`;
const readDays = (f) => [...f.querySelectorAll('[name=wd]:checked')].map((x) => +x.value);

function repeatFields(rule, hebrew) {
  const opts = [['', 'Does not repeat'], ['daily', 'Days'], ['weekly', 'Weeks'], ['monthly', 'Months'], ['yearly', 'Years'], ...(hebrew ? [['hebrew', 'Hebrew year (birthday, anniversary)'], ['yahrzeit', 'Yahrzeit']] : [])];
  return `<div class="row2"><label>Repeat <select name="f">${opts.map(([v, t]) => `<option value="${v}" ${rule?.f === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    <label data-when="n">Every <input type="number" name="n" min="1" max="99" inputmode="numeric" value="${rule?.n || 1}"></label></div>
    <div data-when="wd">${dayPicks(rule?.days || [])}</div>
    <label data-when="until">Until (optional) <input type="date" name="until" value="${esc(rule?.until || '')}"></label>`;
}
function wireRepeat(form) {
  const upd = () => {
    const f = form.f.value;
    const show = { n: ['daily', 'weekly', 'monthly', 'yearly'].includes(f), wd: f === 'weekly', until: !!f };
    form.querySelectorAll('[data-when]').forEach((el) => { el.hidden = !show[el.dataset.when]; });
  };
  form.f.addEventListener('change', upd);
  upd();
}
function readRepeat(form, old, date) {
  const f = form.f.value;
  if (!f) return null;
  const n = Math.min(99, Math.max(1, parseInt(form.n.value, 10) || 1));
  const days = f === 'weekly' ? readDays(form) : [];
  const until = D.isRealDate(form.until.value) && form.until.value >= date ? form.until.value : null;
  return { f, n, ...(days.length ? { days } : {}), ...(until ? { until } : {}), ...(old?.ex?.length ? { ex: old.ex } : {}) };
}
// A round picture for the item: picked from a grid, or guessed from the title ("Auto").
function iconField(rec, kind) {
  const cur = rec.emoji ? iconName(rec) : '';
  return `<div class="picked"><span class="bubble" data-preview style="--c:${color(rec.color)}">${emojiOf({ ...rec, k: kind })}</span><div class="grow"><b>Icon</b><p class="hint">Pick one, or leave it on Auto</p></div></div>
    <div class="emojis" role="radiogroup" aria-label="Icon"><label class="auto"><input type="radio" name="emoji" value="" ${cur ? '' : 'checked'} aria-label="Auto"><span>Auto</span></label>${PICKS.map((e) => `<label><input type="radio" name="emoji" value="${e}" ${cur === e ? 'checked' : ''} aria-label="${e.replace(/-/g, ' ')}"><span>${glyph(e)}</span></label>`).join('')}</div>`;
}
function wireIcon(form, kind) {
  const upd = () => {
    const b = form.querySelector('[data-preview]');
    b.innerHTML = glyph(form.emoji.value || guess(form.title.value, kind));
    const c = form.querySelector('[name=color]:checked');
    if (c) b.style.setProperty('--c', c.value);
  };
  form.addEventListener('change', upd);
  form.title.addEventListener('input', upd);
}
// A color picked elsewhere (like a class's calendar color) stays as its own swatch, so saving keeps it.
const colorField = (cur) => `<div class="colors" role="radiogroup" aria-label="Color">${[...COLORS, ...(/^#[0-9a-f]{6}$/i.test(cur || '') && !COLORS.includes(cur) ? [cur] : [])].map((c, i) => `<label><input type="radio" name="color" value="${c}" ${(cur || COLORS[0]) === c ? 'checked' : ''} aria-label="Color ${i + 1}"><span style="background:${c}"></span></label>`).join('')}</div>`;
// Reminder for one task or event: the default from Settings, none, or its own.
function remField(rec, kind) {
  const d = store.settings()[kind === 'event' ? 'remEv' : 'remTask'] ?? REM[kind === 'event' ? 'remEv' : 'remTask'];
  const cur = Number.isFinite(rec.rem) ? rec.rem : '';
  const o = (v, t) => `<option value="${v}" ${String(cur) === String(v) ? 'selected' : ''}>${t}</option>`;
  return `<label data-remf>Reminder <select name="rem">${o('', d < 0 ? 'Default (off)' : `Default: ${leadName(d).replace(' before', '').toLowerCase()}`)}${o(-1, 'None')}${LEADS.map(([v, n]) => o(v, n)).join('')}</select></label>`;
}
const readRem = (f) => (f.rem.value === '' ? null : +f.rem.value);
const fail = (form, msg) => { const e = $('.err', form); e.textContent = msg; e.hidden = false; return false; };
const ERR = '<p class="err" role="alert" hidden></p>';

/* ---------- quick add ---------- */
export function quickAdd({ kind = null, date = null, time = null, text = '' } = {}) {
  let picked = kind;
  sheet('Add', `<input id="qa" name="text" autofocus autocomplete="off" enterkeyhint="done" placeholder="Dentist tomorrow 3pm" aria-label="What to add">
    <div class="seg" role="group" aria-label="Type">${[['task', 'Task'], ['event', 'Event'], ['note', 'Note']].map(([k, t]) => `<button type="button" data-kind="${k}">${t}</button>`).join('')}</div>
    <div class="picked qa-preview"><span class="bubble" data-qabub aria-hidden="true">${glyph('circle-check')}</span><p class="preview grow" aria-live="polite"></p></div>${ERR}`, {
    save: 'Add',
    on: { save: (form) => {
      const r = build(form.text.value, picked, date, time);
      if (!r.rec.title) return fail(form, 'Type something first.');
      const undo = store.change(() => store.put(r.rec));
      toast(`Added to ${{ task: 'tasks', event: 'calendar', note: 'notes' }[r.kind]}`, undo);
    } },
    setup: (form, d) => {
      const upd = () => {
        const r = build(form.text.value, picked, date, time);
        form.querySelectorAll('[data-kind]').forEach((b) => b.setAttribute('aria-pressed', b.dataset.kind === r.kind));
        $('.preview', form).textContent = summary(r);
        $('[data-qabub]', form).innerHTML = glyph(r.kind === 'note' ? 'notebook-pen' : guess(r.rec.title, r.kind));
        $('.err', form).hidden = true;
      };
      form.text.oninput = upd;
      if (text) { form.text.value = String(text).slice(0, 500); upd(); }
      form.querySelectorAll('[data-kind]').forEach((b) => { b.onclick = () => { picked = b.dataset.kind; upd(); form.text.focus(); }; });
      const more = document.createElement('button');
      more.type = 'button'; more.className = 'plain more'; more.textContent = 'More options';
      more.onclick = () => {
        const r = build(form.text.value, picked, date, time);
        if (r.kind === 'note') { closeSheet(); store.change(() => store.put(r.rec), { quiet: true }); location.hash = '#/notes/' + r.rec.id; }
        // The full form takes over the open sheet, rather than closing it and rising again.
        else (r.kind === 'event' ? editEvent : editTask)(r.rec, { isNew: true });
      };
      $('.body', d).append(more);
      // Claude reads the whole sentence and can make several entries from it.
      if (ai.ready()) {
        const ask = document.createElement('button');
        ask.type = 'button'; ask.className = 'plain ask'; ask.textContent = '✨ Ask Claude';
        ask.onclick = async () => {
          const text = form.text.value.trim();
          if (!text) return fail(form, 'Type what you need to do, even several things at once.');
          ask.disabled = true; ask.textContent = 'Asking Claude…';
          try {
            const items = await ai.plan(text);
            if (!items.length) { fail(form, 'Claude found nothing to add in that.'); return; }
            const recs = items.map((x) => fromClaude(x, date));
            closeSheet();
            const undo = store.change(() => recs.forEach((r) => store.put(r)));
            toast(recs.length === 1 ? `Added “${recs[0].title}”` : `Claude added ${recs.length} things`, undo);
          } catch (e) { fail(form, e.message); }
          finally { ask.disabled = false; ask.textContent = '✨ Ask Claude'; }
        };
        more.before(ask);
      }
      upd();
    },
  });
}
function build(text, picked, date, at = null) {
  const p = parse(text);
  // A tap on an hour in the calendar starts the event at that hour, unless a time is typed.
  if (at && !p.time) { p.time = at; p.defaultEnd = D.addMinutes(at, 60); }
  const kind = picked || p.kind;
  const id = store.uid(), made = Date.now();
  if (kind === 'note') return { kind, rec: { id, k: 'note', made, title: text.trim(), body: '' } };
  if (kind === 'event') return { kind, rec: { id, k: 'event', made, title: p.title, date: p.date || date || D.iso(), time: p.time, end: p.end || p.defaultEnd || null, rule: p.rule, color: COLORS[0], loc: '', notes: '' } };
  // New tasks go to Apple Reminders when that is switched on (the default list), else stay here.
  const s = store.settings(), rem = s.remOn && s.remDefault ? { src: 'rem', list: s.remDefault, listName: (sync.appleInfo()?.lists || []).find((l) => l.id === s.remDefault)?.title || null } : {};
  return { kind, rec: { id, k: 'task', made, title: p.title, ...(p.due ? { due: p.due, dueTime: p.dueTime || null } : {}), kind: p.due ? 'due' : p.date || date ? 'day' : 'any', pin: !p.due && !!(p.date || date), date: p.due ? null : p.date || date, time: p.due ? null : p.time, dur: p.dur, rule: rem.src ? null : p.rule, star: p.star, tags: p.tags, notes: '', done: null, ...rem } };
}
function fromClaude(x, date) {
  const id = store.uid(), made = Date.now();
  if (x.rule) x = { ...x, date: ai.firstDay(x.date || date || D.iso(), x.rule) };
  if (x.kind === 'event') return { id, k: 'event', made, title: x.title, date: x.date || date || D.iso(), time: x.time, end: x.time ? x.end || D.addMinutes(x.time, 60) : null, rule: x.rule || null, color: COLORS[0], loc: '', notes: x.notes };
  const day = x.date || (x.time ? date || D.iso() : null);
  return { id, k: 'task', made, title: x.title, kind: day ? 'day' : 'any', pin: !!day, due: null, date: day, time: x.time, rule: x.rule || null, star: x.star, tags: x.tags, notes: x.notes, done: null };
}
function summary({ kind, rec }) {
  if (!rec.title) return 'Dates, times, “by Friday”, “takes an hour”, #tags, “Tuesdays and Thursdays”, “every Monday” and ! are understood.';
  if (kind === 'note') return 'Saved as a note';
  const bits = rec.due ? [`due ${D.friendly(rec.due)}${rec.dueTime ? ' ' + D.time(rec.dueTime) : ''}`] : [rec.date ? D.friendly(rec.date) : 'No date'];
  if (rec.due && rec.date) bits.push(`work on it ${D.friendly(rec.date)}`);
  if (rec.dur && !rec.time) bits.push(rec.dur >= 60 ? `${rec.dur / 60} h` : `${rec.dur} min`);
  if (rec.src === 'rem') bits.push('in Apple Reminders');
  if (rec.time) bits.push(D.time(rec.time) + (rec.end ? ' to ' + D.time(rec.end) : ''));
  else if (kind === 'event') bits.push('All day');
  if (rec.rule) bits.push(describe(rec.rule));
  if (rec.star) bits.push('Starred');
  if (rec.tags?.length) bits.push(rec.tags.map((t) => '#' + t).join(' '));
  return `${rec.title}: ${bits.join(', ')}`;
}

/* ---------- tasks ---------- */
const projectField = (cur) => {
  const ps = store.all('project').filter((p) => !p.done || p.id === cur).sort((a, b) => a.made - b.made);
  return `<label>Project <select name="proj"><option value="">None</option>${ps.map((p) => `<option value="${esc(p.id)}" ${p.id === cur ? 'selected' : ''}>${esc(p.title)}</option>`).join('')}</select></label>`;
};
export function toggleStep(id, step) {
  const t = store.get(id);
  if (!t?.checklist) return;
  store.change(() => store.put({ ...t, checklist: t.checklist.map((x) => (x.id === step ? { ...x, on: !x.on } : x)) }));
}

/* ---------- projects ---------- */
export function editProject(p) {
  const isNew = !p;
  p ||= { id: store.uid(), k: 'project', made: Date.now(), title: '', color: COLORS[3] };
  sheet(isNew ? 'New project' : 'Project', `<label>Project <input name="title" ${isNew ? 'autofocus' : ''} value="${esc(p.title)}" placeholder="Pesach cleaning"></label>
    ${iconField(p, 'project')}
    <fieldset><legend>Color</legend>${colorField(p.color)}</fieldset>
    <label>Due (optional) <input type="date" name="due" value="${esc(p.due || '')}"></label>
    <label>Notes <textarea name="notes" rows="3">${esc(p.notes)}</textarea></label>
    ${isNew ? '' : `<label class="check"><input type="checkbox" name="done" ${p.done ? 'checked' : ''}> Finished</label>`}${ERR}`, {
    setup: (f) => wireIcon(f, 'project'),
    del: isNew ? null : 'Delete project',
    on: {
      save: (f) => {
        const title = f.title.value.trim();
        if (!title) return fail(f, 'Give the project a name.');
        // A new project opens on its own page, which the route change draws.
        store.change(() => store.put({ ...p, title, emoji: f.emoji.value || null, color: f.color.value, due: D.isRealDate(f.due.value) ? f.due.value : null, notes: f.notes.value.trim(), done: f.done?.checked ? p.done || Date.now() : null }), { quiet: isNew });
        if (isNew) location.hash = '#/tasks/projects/' + p.id;
      },
      // Its tasks are kept; they just stop belonging to a project.
      // Its checklists, photos and files go with it (Undo brings them back).
      del: () => {
        const ts = store.all('task').filter((t) => t.proj === p.id);
        const ls = store.all('list').filter((l) => l.proj === p.id), its = store.all('item').filter((x) => ls.some((l) => l.id === x.list));
        const fs = store.all('file').filter((f) => f.proj === p.id);
        const undo = store.change(() => { ts.forEach((t) => store.put({ ...t, proj: null })); [...ls, ...its, ...fs].forEach((x) => store.remove(x.id)); store.remove(p.id); }, { quiet: true });
        if (fs.length) import('./files.js').then((m) => m.purgeLater(fs));
        location.hash = '#/tasks/projects';
        toast(ts.length ? `Project deleted. Its ${ts.length} tasks are still in Tasks.` : 'Project deleted', undo);
      },
    },
  });
}
export function toggleTask(id) {
  const t = store.get(id);
  if (!t) return;
  if (t.done) { store.change(() => store.put(M.reopen(t))); return; }
  const { recs, next } = M.completeRecs(t, { uid: store.uid });
  const undo = store.change(() => recs.forEach((r) => store.put(r)));
  toast(next ? `Done. Next: ${D.friendly(next)}` : 'Task done', undo);
}
// Progress on a task, 0-100. Focus time counts toward it: by the task's length, or the timer's length if it has none.
export const progOf = (t) => Math.max(0, Math.min(100, Math.round(t?.prog || 0)));
export const spentText = (m) => { m = Math.round(m || 0); return m < 60 ? `${m} min` : `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}`; };
export function logTime(id, mins, target) {
  const t = store.get(id);
  if (!t || !(mins > 0)) return null;
  const per = t.dur || target || 25;
  const prog = Math.min(100, Math.round((t.prog || 0) + (mins / per) * 100));
  const spent = Math.round(((t.spent || 0) + mins) * 10) / 10;
  store.change(() => store.put({ ...t, prog, spent }));
  return { mins, prog, spent };
}
export const progBar = (p) => `<span class="tprog" role="progressbar" aria-valuenow="${p}" aria-valuemin="0" aria-valuemax="100" aria-label="${p}% done"><b style="width:${p}%"></b></span>`;
// Where a task lives: here only, or in an Apple Reminders list (once Reminders sync is on).
function remListField(t, isNew) {
  const s = store.settings(), lists = (sync.appleInfo()?.lists || []).filter((l) => !Array.isArray(s.remLists) || s.remLists.includes(l.id));
  if (!s.remOn || !lists.length) return t.src === 'rem' ? `<p class="hint">In Apple Reminders${t.listName ? `: ${esc(t.listName)}` : ''}</p>` : '';
  const cur = t.src === 'rem' ? t.list || '' : isNew ? s.remDefault || lists[0].id : '';
  // Once a task is in Apple Reminders it stays there (move or delete it in Reminders).
  if (t.src === 'rem' && t.ext) return `<label>List <select name="remlist">${lists.map((l) => `<option value="${esc(l.id)}" ${cur === l.id ? 'selected' : ''}>${esc(l.title)}</option>`).join('')}</select></label>`;
  return `<label>List <select name="remlist"><option value="">Daily Planner only</option>${lists.map((l) => `<option value="${esc(l.id)}" ${cur === l.id ? 'selected' : ''}>${esc(l.title)} (Apple Reminders)</option>`).join('')}</select></label>`;
}
function remListRead(f, t) {
  if (!f.remlist) return {};
  const v = f.remlist.value, l = (sync.appleInfo()?.lists || []).find((x) => x.id === v);
  if (!v) return t.ext ? {} : { src: null, list: null };
  return { src: 'rem', list: v, listName: l?.title || null };
}
// When a task can be done: Anytime, On a day (only that day), or By a deadline (any day up to it).
function whenField(t) {
  const k = M.kindOf(t), day = M.onDay(t) || (k === 'day' ? t.date : '') || '';
  const plan = k === 'due' && t.date && (t.pin || t.time) ? t.date : '';
  const opts = [['any', 'Anytime'], ['day', 'On a day'], ['due', 'By a deadline']];
  return `<fieldset class="whenf" data-kind="${k}"><legend>When</legend>
    <div class="seg wide three" role="radiogroup" aria-label="When">${opts.map(([v, n]) => `<label><input type="radio" name="kind" value="${v}" ${k === v ? 'checked' : ''}><span>${n}</span></label>`).join('')}</div>
    <p class="hint" data-for="any">A to-do with no date. It waits in Tasks under Anytime.</p>
    <div data-for="day"><p class="hint">It shows up only on this day. A time is optional.</p><div class="row2"><label>Day <input type="date" name="date" value="${esc(day)}"></label><label>Time <input type="time" name="time" value="${esc(k === 'day' ? t.time || '' : '')}"></label></div></div>
    <div data-for="due"><p class="hint">Do it any day up to the due date. You can also plan a day to work on it.</p><label>Due <input type="date" name="due" value="${esc(k === 'due' ? M.dueOf(t) || '' : '')}"></label>
      <div class="row2"><label>Work on it <input type="date" name="wdate" value="${esc(plan)}"></label><label>Time <input type="time" name="wtime" value="${esc(plan ? t.time || '' : '')}"></label></div></div>
  </fieldset>`;
}
function wireWhen(f) {
  const box = f.querySelector('.whenf');
  if (!box) return;
  box.addEventListener('change', (e) => {
    if (e.target.name !== 'kind') return;
    const k = box.dataset.kind = e.target.value;
    // carry the date over when switching between On a day and By a deadline
    if (k === 'day' && !f.date.value) f.date.value = f.due.value || D.iso();
    if (k === 'due' && !f.due.value) f.due.value = f.date.value || '';
  });
}
// The when fields as task fields, or an error to show.
function readWhen(f, t) {
  const k = f.querySelector('[name=kind]:checked')?.value || 'any';
  const rem = t.src === 'rem';
  if (k === 'day') {
    const date = f.date.value || D.iso();
    return { kind: 'day', date, time: f.time.value || null, pin: true, due: rem ? date : null };
  }
  if (k === 'due') {
    if (!f.due.value) return { err: 'Pick the due date, or choose Anytime.' };
    const date = f.wdate.value || (f.wtime.value ? D.iso() : null);
    return { kind: 'due', due: f.due.value, date, time: date ? f.wtime.value || null : null, pin: !!date };
  }
  return { kind: 'any', date: null, time: null, pin: false, due: null };
}
export function editTask(t, { isNew } = {}) {
  const LEN = [['', 'No length'], [15, '15 min'], [30, '30 min'], [45, '45 min'], [60, '1 hour'], [90, '1½ hours'], [120, '2 hours'], [180, '3 hours']];
  let subs = (t.checklist || []).map((x) => ({ ...x }));
  const subRows = () => subs.map((x, i) => `<div class="subrow"><input type="checkbox" data-sub="${i}" ${x.on ? 'checked' : ''} aria-label="Done"><input type="text" data-subt="${i}" value="${esc(x.t)}" aria-label="Subtask ${i + 1}"><button type="button" class="icon faint" data-subdel="${i}" aria-label="Remove subtask">${icon('close')}</button></div>`).join('');
  sheet(isNew ? 'New task' : 'Task', `<label>Task <input name="title" ${isNew ? 'autofocus' : ''} value="${esc(t.title)}"></label>
    ${whenField(t)}
    ${iconField(t, 'task')}
    ${t.conflict?.length ? `<div class="conflict" role="note"><b>Synced with Apple Reminders</b>${t.conflict.map((c) => `<p>${esc(c)}</p>`).join('')}<p class="hint">Saving clears this note.</p></div>` : ''}
    ${t.revived ? `<p class="hint">${esc(t.revived)}</p>` : ''}
    ${remListField(t, isNew)}
    <div class="row2"><label>How long <select name="dur">${LEN.map(([v, n]) => `<option value="${v}" ${String(t.dur || '') === String(v) ? 'selected' : ''}>${n}</option>`).join('')}</select></label>${remField(t, 'task')}</div>
    ${t.src === 'rem' ? (t.rtext ? `<p class="hint">${icon('repeat')} Repeats in Apple Reminders: ${esc(t.rtext)}</p>` : '') : repeatFields(t.rule)}
    ${projectField(t.proj)}
    <fieldset><legend>Subtasks</legend><div class="sublist" data-subs>${subRows()}</div><div class="inline" style="margin:8px 0 0"><input data-newsub placeholder="Add a subtask" aria-label="Add a subtask"><button type="button" class="plain" data-addsub>Add</button></div>${ai.ready() ? '<button type="button" class="plain spark" data-aisteps>✨ Break into steps</button>' : ''}</fieldset>
    <fieldset><legend>Color</legend>${colorField(t.color)}</fieldset>
    <label>Tags <input name="tags" value="${esc((t.tags || []).join(' '))}" placeholder="home school" autocapitalize="off"></label>
    <label class="check"><input type="checkbox" name="star" ${t.star ? 'checked' : ''}> Star this task</label>
    <label class="check"><input type="checkbox" name="split" ${t.split ? 'checked' : ''}> Can be done in parts (Replan may split it into work sessions)</label>
    <label>Notes <textarea name="notes" rows="3">${esc(t.notes)}</textarea></label>
    ${/^https:\/\/mail\.google\.com\//.test(t.mail || '') ? `<a class="plain mailbtn" href="${esc(t.mail)}" target="_blank" rel="noopener">${glyph('mail')} Open the email</a>` : ''}
    ${isNew ? '' : `<fieldset class="progf"><legend>Progress</legend><div class="prow"><input type="range" name="prog" min="0" max="100" step="1" value="${progOf(t)}" aria-label="Percent done"><output data-pout>${progOf(t)}%</output></div>
      <div class="inline"><input type="number" data-logmin min="1" max="720" inputmode="numeric" placeholder="Minutes worked" aria-label="Minutes worked"><button type="button" class="plain" data-logtime>Log time</button></div>
      <p class="hint" data-spent>${t.spent ? `${spentText(t.spent)} logged so far.` : `Focus on it, or log what you did yourself.`}${t.dur ? '' : ' Set how long it takes to count time as a percentage.'}</p></fieldset>`}
    ${isNew || t.done ? '' : `<button type="button" class="primary" data-focus>${glyph('target')} Focus on this</button>`}${ERR}`, {
    setup: (f) => {
      if (f.f) wireRepeat(f);
      wireIcon(f, 'task');
      wireWhen(f);
      const box = f.querySelector('[data-subs]'), add = f.querySelector('[data-newsub]');
      const redraw = () => { box.innerHTML = subRows(); };
      box.addEventListener('input', (e) => { const i = e.target.dataset.subt; if (i !== undefined) subs[i].t = e.target.value; });
      box.addEventListener('change', (e) => { const i = e.target.dataset.sub; if (i !== undefined) subs[i].on = e.target.checked; });
      box.addEventListener('click', (e) => { const b = e.target.closest('[data-subdel]'); if (b) { subs.splice(+b.dataset.subdel, 1); redraw(); } });
      const push = () => { const v = add.value.trim(); if (!v) return; subs.push({ id: store.uid(), t: v, on: false }); add.value = ''; redraw(); add.focus(); };
      f.querySelector('[data-addsub]').onclick = push;
      add.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); push(); } });
      // Claude suggests the steps (and how long it takes, if no length is set yet).
      const sb = f.querySelector('[data-aisteps]');
      if (sb) sb.onclick = async () => {
        const title = f.title.value.trim();
        if (!title) { f.title.focus(); return; }
        sb.disabled = true; sb.textContent = 'Thinking…';
        try {
          const r = await ai.steps({ title, notes: f.notes.value, proj: f.proj.value || null, checklist: subs });
          r.steps.forEach((x) => subs.push({ id: store.uid(), t: x, on: false }));
          redraw();
          if (!f.dur.value && r.minutes) f.dur.value = String(LEN.slice(1).reduce((best, [v]) => (Math.abs(v - r.minutes) < Math.abs(best - r.minutes) ? v : best), 15));
          if (!r.steps.length) toast('Claude had no steps to add');
        } catch (e) { toast(e.message); }
        sb.disabled = false; sb.textContent = '✨ Break into steps';
      };
      let spent = t.spent || 0;
      const pr = f.querySelector('[name=prog]');
      if (pr) {
        const out = f.querySelector('[data-pout]'), lm = f.querySelector('[data-logmin]');
        pr.addEventListener('input', () => { out.textContent = `${pr.value}%`; });
        const logIt = () => {
          const m = Math.round(+lm.value);
          if (!(m > 0)) { lm.focus(); return; }
          spent += m; lm.value = '';
          const per = +f.dur.value || 0;
          if (per) { pr.value = Math.min(100, +pr.value + Math.round((m / per) * 100)); out.textContent = `${pr.value}%`; }
          f.querySelector('[data-spent]').textContent = `${spentText(spent)} logged so far.${per ? '' : ' Set how long it takes to count time as a percentage.'}`;
        };
        f.querySelector('[data-logtime]').onclick = logIt;
        lm.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); logIt(); } });
      }
      f.__spent = () => spent;
      const fb = f.querySelector('[data-focus]');
      if (fb) fb.onclick = () => { closeSheet(); import('./focus.js').then((m) => m.start(t.id)); };
    },
    del: isNew ? null : 'Delete',
    on: {
      save: (f) => {
        const title = f.title.value.trim();
        if (!title) return fail(f, 'Give the task a name.');
        let w = readWhen(f, t);
        if (w.err) return fail(f, w.err);
        // a repeat needs a day to start from
        if (w.kind === 'any' && f.f?.value) w = { ...w, kind: 'day', date: D.iso(), pin: true, due: t.src === 'rem' ? D.iso() : null };
        const date = w.date;
        const rem = remListRead(f, t);
        const tags = [...new Set(f.tags.value.toLowerCase().match(/[\p{L}\p{N}_-]+/gu) || [])];
        const checklist = subs.map((x) => ({ ...x, t: x.t.trim() })).filter((x) => x.t);
        store.change(() => store.put({ ...t, ...rem, conflict: null, revived: null, title, ...w, dur: +f.dur.value || null, rule: f.f ? readRepeat(f, t.rule, date || w.due) : t.rule || null, star: f.star.checked, split: f.split.checked, tags, notes: f.notes.value.trim(), emoji: f.emoji.value || null, color: f.color.value, checklist, proj: f.proj.value || null, rem: readRem(f), ...(f.prog ? { prog: +f.prog.value || 0, spent: f.__spent() } : {}) }));
      },
      del: () => toast('Task deleted', store.change(() => store.remove(t.id))),
    },
  });
}

/* ---------- events ---------- */
// Put an event in Apple Calendar too: the Mac helper makes it there and keeps both in step. Only one-time events.
function acalField(e) {
  const cals = (sync.appleInfo()?.cals || []).filter((c) => c.id);
  if (!sync.appleInfo()?.seen || !cals.length) return '';
  const cur = Object.hasOwn(e, 'acal') ? e.acal : store.everything()[e.id] ? null : store.settings().acalAuto;
  return `<label>Also in Apple Calendar <select name="acal"><option value="">No</option>${cals.map((c) => `<option value="${esc(c.id)}" ${cur === c.id ? 'selected' : ''}>${esc(c.title)}${c.focus ? ' (focus blocks)' : ''}</option>`).join('')}</select></label>${e.acal && e.rule ? '<p class="hint">Repeating events stay here only.</p>' : ''}`;
}
export function editEvent(e, { isNew, occ } = {}) {
  const repeats = !isNew && !!e.rule;
  sheet(isNew ? 'New event' : 'Event', `<label>Event <input name="title" ${isNew ? 'autofocus' : ''} value="${esc(e.title)}"></label>
    ${iconField(e, 'event')}
    <label class="check"><input type="checkbox" name="allday" ${e.time ? '' : 'checked'}> All day</label>
    <div class="row2"><label>Starts <input type="date" name="date" value="${esc(e.date)}"></label><label data-timed>Time <input type="time" name="time" value="${esc(e.time || '')}"></label></div>
    <div class="row2"><label>Ends <input type="date" name="endDate" value="${esc(e.endDate || e.date)}"></label><label data-timed>Time <input type="time" name="end" value="${esc(e.end || '')}"></label></div>
    <p class="hint" data-heb></p>
    ${remField(e, 'event')}
    ${repeatFields(e.rule, true)}
    ${repeats ? '<p class="hint">Changes apply to every time this event repeats.</p>' : ''}
    ${acalField(e)}
    <label>Location <input name="loc" value="${esc(e.loc)}"></label>
    <fieldset><legend>Color</legend>${colorField(e.color)}</fieldset>
    <label>Notes <textarea name="notes" rows="3">${esc(e.notes)}</textarea></label>
    ${isNew ? '' : `<div class="links"><button type="button" class="plain" data-ics>Add to Apple Calendar</button>${repeats && occ ? `<button type="button" class="plain" data-skip>Skip ${esc(D.shortDay(occ))}</button>` : ''}</div>`}${ERR}`, {
    setup: (f) => {
      wireRepeat(f);
      wireIcon(f, 'event');
      const timed = () => {
        f.querySelectorAll('[data-timed], [data-remf]').forEach((x) => { x.hidden = f.allday.checked; });
        if (!f.allday.checked && !f.time.value) { f.time.value = '09:00'; f.end.value = '10:00'; }
      };
      f.allday.onchange = timed;
      timed();
      let prev = f.date.value;
      const heb = () => { $('[data-heb]', f).textContent = D.isRealDate(f.date.value) ? hebDay(f.date.value).full : ''; };
      heb();
      f.date.onchange = () => {
        // Moving the start keeps the length.
        if (D.isRealDate(f.date.value) && D.isRealDate(prev) && D.isRealDate(f.endDate.value)) f.endDate.value = D.addDays(f.endDate.value, D.diffDays(prev, f.date.value));
        prev = f.date.value;
        heb();
      };
      const ics = $('[data-ics]', f);
      if (ics) ics.onclick = () => download('event.ics', toIcs(e, occ || e.date), 'text/calendar');
      const skip = $('[data-skip]', f);
      if (skip) skip.onclick = () => { closeSheet(); toast(`Skipped ${D.shortDay(occ)}`, store.change(() => store.put({ ...e, rule: { ...e.rule, ex: [...(e.rule.ex || []), occ] } }))); };
    },
    del: isNew ? null : repeats ? 'Delete all' : 'Delete',
    on: {
      save: (f) => {
        const title = f.title.value.trim();
        if (!title) return fail(f, 'Give the event a name.');
        const date = f.date.value;
        if (!D.isRealDate(date)) return fail(f, 'Pick a start date.');
        const endDate = D.isRealDate(f.endDate.value) ? f.endDate.value : date;
        if (endDate < date) return fail(f, 'The event ends before it starts.');
        const time = f.allday.checked ? null : f.time.value || null;
        const end = time ? f.end.value || null : null;
        if (time && end && endDate === date && end <= time) return fail(f, 'The end time is not after the start time.');
        store.change(() => store.put({ ...e, title, date, endDate: endDate > date ? endDate : null, time, end, rule: readRepeat(f, e.rule, date), loc: f.loc.value.trim(), color: f.color.value, notes: f.notes.value.trim(), emoji: f.emoji.value || null, rem: readRem(f), ...(f.acal ? { acal: f.acal.value || null } : {}) }));
      },
      del: () => toast('Event deleted', store.change(() => store.remove(e.id))),
    },
  });
}
// A short name for a link: the meeting app if it is one, otherwise the site.
export function linkName(url) {
  let h;
  try { const u = new URL(url); if (!/^https?:$/.test(u.protocol)) return null; h = u.hostname.replace(/^www\./, ''); } catch { return null; }
  if (/(^|\.)zoom\.(us|com)$/.test(h)) return 'Join Zoom';
  if (h === 'meet.google.com') return 'Join Google Meet';
  if (/teams\.(microsoft|live)\.com$/.test(h)) return 'Join Teams';
  if (/(^|\.)webex\.com$/.test(h)) return 'Join Webex';
  if (h === 'facetime.apple.com') return 'Join FaceTime';
  return 'Open ' + h;
}
export function showApple(e, day) {
  const links = (e.links || []).map((u) => [u, linkName(u)]).filter(([, n]) => n);
  sheet('Apple Calendar', `<h3>${esc(e.title)}</h3><p>${esc(D.friendly(day))}${e.time ? ', ' + D.time(e.time) + (e.end ? ' to ' + D.time(e.end) : '') : ', all day'}</p>${e.loc && !links.some(([u]) => e.loc.trim() === u) ? `<p>${esc(e.loc)}</p>` : ''}${links.length ? `<div class="links">${links.map(([u, n]) => `<a class="plain" href="${esc(u)}" target="_blank" rel="noopener">${esc(n)}</a>`).join('')}</div>` : ''}<p class="hint">From “${esc(e.cal)}”. Change it in Apple Calendar; Daily Planner shows the update after the Mac helper next runs.</p>`);
}

export function toIcs(e, occ) {
  const q = (s) => String(s || '').replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
  const d8 = (s) => s.replaceAll('-', '');
  const span = e.endDate ? D.diffDays(e.date, e.endDate) : 0;
  const last = D.addDays(occ, span);
  const t6 = (t) => t.replace(':', '') + '00';
  const r = e.rule;
  const FREQ = { daily: 'DAILY', weekly: 'WEEKLY', monthly: 'MONTHLY', yearly: 'YEARLY' };
  const rr = r && FREQ[r.f] ? `RRULE:FREQ=${FREQ[r.f]};INTERVAL=${r.n || 1}${r.days?.length ? ';BYDAY=' + r.days.map((x) => ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'][x]).join(',') : ''}${r.until ? ';UNTIL=' + d8(r.until) + (e.time ? 'T235959' : '') : ''}` : null;
  const ex = rr ? (r.ex || []).filter((x) => x >= occ).map((x) => (e.time ? `EXDATE:${d8(x)}T${t6(e.time)}` : `EXDATE;VALUE=DATE:${d8(x)}`)) : [];
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Daily Planner//EN', 'BEGIN:VEVENT', `UID:${e.id}@daily-planner`, `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g, '')}`,
    ...(e.time ? [`DTSTART:${d8(occ)}T${t6(e.time)}`, `DTEND:${d8(last)}T${t6(e.end || D.addMinutes(e.time, 60))}`] : [`DTSTART;VALUE=DATE:${d8(occ)}`, `DTEND;VALUE=DATE:${d8(D.addDays(last, 1))}`]),
    ...(rr ? [rr, ...ex] : []), `SUMMARY:${q(e.title)}`, ...(e.loc ? [`LOCATION:${q(e.loc)}`] : []), ...(e.notes ? [`DESCRIPTION:${q(e.notes)}`] : []), 'END:VEVENT', 'END:VCALENDAR'];
  return lines.join('\r\n') + '\r\n';
}

/* ---------- habits ---------- */
export function editHabit(h) {
  const isNew = !h;
  h ||= { id: store.uid(), k: 'habit', made: Date.now(), title: '', days: [0, 1, 2, 3, 4, 5, 6] };
  sheet(isNew ? 'New habit' : 'Habit', `<label>Habit <input name="title" ${isNew ? 'autofocus' : ''} value="${esc(h.title)}" placeholder="Walk 20 minutes"></label>${isNew ? '' : habitStats(h)}${iconField(h, 'habit')}<fieldset><legend>On these days</legend>${dayPicks(h.days)}</fieldset>${ERR}`, {
    setup: (f) => wireIcon(f, 'habit'),
    del: isNew ? null : 'Delete',
    on: {
      save: (f) => {
        const title = f.title.value.trim(), days = readDays(f);
        if (!title) return fail(f, 'Give the habit a name.');
        if (!days.length) return fail(f, 'Pick at least one day.');
        store.change(() => store.put({ ...h, title, days, emoji: f.emoji.value || null }));
      },
      del: () => toast('Habit deleted', store.change(() => { store.remove(h.id); })),
    },
  });
}
export const hid = (id, day) => `h:${id}:${day}`;
// The last five weeks as a grid of dots, with the longest run and the total (after TickTick's habit stats).
function habitStats(h) {
  const today = D.iso();
  const start = D.addDays(D.startOfWeek(today), -28);
  let total = 0, best = 0, run = 0;
  const logs = store.all('habitlog').filter((x) => x.id.startsWith(`h:${h.id}:`)).map((x) => x.id.slice(-10)).sort();
  total = logs.length;
  if (logs.length) for (let d = logs[0]; d <= today; d = D.addDays(d, 1)) {
    if (!h.days.includes(D.dow(d))) continue;
    if (store.get(hid(h.id, d))) { run++; best = Math.max(best, run); } else if (d !== today) run = 0;
  }
  const cells = Array.from({ length: 35 }, (_, i) => D.addDays(start, i)).map((d) => `<i class="${d > today ? 'fut' : store.get(hid(h.id, d)) ? 'on' : h.days.includes(D.dow(d)) ? '' : 'off'}" title="${esc(D.shortDay(d))}"></i>`).join('');
  return `<div class="hstats"><div class="nums"><div><b>${streak(h, today)}</b><span>now</span></div><div><b>${best}</b><span>best run</span></div><div><b>${total}</b><span>total</span></div></div><div class="heat" aria-label="Last five weeks">${cells}</div></div>`;
}
export function toggleHabit(id, day) {
  const key = hid(id, day);
  store.change(() => (store.get(key) ? store.remove(key) : store.put({ id: key, k: 'habitlog' })));
}
export function streak(h, today = D.iso()) {
  let n = 0;
  for (let d = today, i = 0; i < 1500; d = D.addDays(d, -1), i++) {
    if (!h.days.includes(D.dow(d))) continue;
    if (store.get(hid(h.id, d))) n++;
    else if (d !== today) break;
  }
  return n;
}

/* ---------- shared rows ---------- */
export function taskRow(t, { showDate = true, subs = false, noProj = false } = {}) {
  const today = D.iso();
  const meta = [];
  // The deadline and the planned day are shown apart once a task has both (model.js).
  for (const b of M.whenText(t, today, { showDate })) if (!t.done || !b.due) meta.push(`<span class="${b.late && !t.done ? 'late' : ''}">${esc(b.text)}</span>`);
  if (t.src === 'rem') meta.push(`<span class="src">${glyph('list-checks', 'g s')}${esc(t.listName || 'Reminders')}</span>`);
  if (t.conflict?.length) meta.push(`<span class="late">Synced with a change: open to see</span>`);
  if (t.time) meta.push(`<span class="nw">${D.time(t.time)}${t.dur ? ` · ${t.dur} min` : ''}</span>`);
  const pc = progOf(t);
  if (pc && !t.done) meta.push(`<span class="nw">${pc}% done</span>`);
  if (t.checklist?.length) meta.push(`${glyph('check', 'g s')}${t.checklist.filter((x) => x.on).length}/${t.checklist.length}`);
  if (t.rule) meta.push(`${icon('repeat')}${esc(describe(t.rule))}`);
  else if (t.src === 'rem' && t.rtext) meta.push(`${icon('repeat')}${esc(t.rtext)}`);
  const p = !noProj && t.proj && store.get(t.proj);
  if (p) meta.push(`${glyph('folder-kanban', 'g s')}${esc(p.title)}`);
  meta.push(...(t.tags || []).map((x) => `#${esc(x)}`));
  const row = `<li class="task ${t.done ? 'done' : ''}"><button class="tick" data-act="toggleTask" data-id="${esc(t.id)}" role="checkbox" aria-checked="${!!t.done}" aria-label="${esc(t.title)}"></button>
    <button class="text" data-act="toggleTask" data-id="${esc(t.id)}" aria-hidden="true" tabindex="-1" style="--c:${color(t.color)}">${iconName(t) === 'circle-check' ? '' : `<span class="bubble" aria-hidden="true">${emojiOf(t)}</span>`}<span class="tx"><span class="t">${t.star ? `<span class="star" role="img" aria-label="Starred">${glyph('star', 'g s')}</span>` : ''}${esc(t.title)}</span>${meta.length ? `<span class="meta">${meta.join('<i></i>')}</span>` : ''}${pc && !t.done ? progBar(pc) : ''}</span></button><button class="editbtn" data-act="editTask" data-id="${esc(t.id)}" aria-label="Edit ${esc(t.title)}">${glyph('pencil')}</button></li>`;
  // Subtasks right under their task, each with its own round tick.
  if (!subs || t.done || !t.checklist?.length) return row;
  return row + `<li class="steps"><ul>${t.checklist.map((x) => `<li class="${x.on ? 'on' : ''}"><button data-act="toggleStep" data-id="${esc(t.id)}" data-step="${esc(x.id)}" role="checkbox" aria-checked="${!!x.on}"><span class="mini" aria-hidden="true"></span><span dir="auto">${esc(x.t)}</span></button></li>`).join('')}</ul></li>`;
}
