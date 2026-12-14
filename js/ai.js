// Claude, through the planner's own cloud function (supabase/functions/ai). The Anthropic key stays there.
import * as sync from './sync.js';
import * as D from './dates.js';
import * as store from './store.js';
import * as J from './jewish.js';
import { eventsOn } from './agenda.js';
import * as M from './model.js';

// Claude is offered only once the function has answered that it works (signed in, allowed, and Anthropic accepts
// the key). The answer is remembered for 6 hours; probe() asks again in the background.
const HEALTH_MS = 6 * 3600e3;
export const ready = () => { const h = store.local.get('ai.ok'); return !!sync.client() && !!h?.ok && Date.now() - h.at < HEALTH_MS; };
// A failed check is asked again after 5 minutes (it may only have been offline).
const fresh = (h) => h && Date.now() - h.at < (h.ok ? HEALTH_MS : 5 * 60000);
let probing = null;
export function probe(force = false) {
  const h = store.local.get('ai.ok');
  if (!sync.client() || probing || (!force && fresh(h))) return probing || Promise.resolve(ready());
  probing = check().then(() => true, (e) => { store.local.set('ai.err', e.message); return false; })
    .then((ok) => { store.local.set('ai.ok', { ok, at: Date.now() }); probing = null; return ok; });
  return probing;
}

const mins = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const pad = (n) => String(n).padStart(2, '0');
function when() {
  const now = new Date();
  return `${now.toLocaleDateString('en-US', { weekday: 'long' })} ${D.iso(now)} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
}
async function call(body) {
  const sb = sync.client();
  if (!sb) throw new Error('Sign in first (Settings > Sync) to use Claude.');
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const { data, error } = await sb.functions.invoke('ai', { body: { ...body, now: when(), tz } });
  if (error) {
    // The function says why in its reply, when it answered at all.
    const why = await error.context?.json?.().then((b) => b?.error, () => null);
    throw new Error(why || 'Claude is not answering. Check your connection.');
  }
  return data || {};
}

// What you typed, as tasks and events: [{ kind, title, date, time, end, star, tags, notes }].
export async function plan(text) {
  return clean((await call({ text })).items);
}

// A task's steps (and about how long it takes): { steps: [..], minutes }.
export async function steps(t) {
  const proj = t.proj ? store.get(t.proj)?.title : null;
  const out = await call({ mode: 'steps', task: { title: t.title, notes: t.notes || '', project: proj || null, have: (t.checklist || []).map((x) => x.t) } });
  const list = (Array.isArray(out.steps) ? out.steps : []).map((x) => String(x).trim().slice(0, 200)).filter(Boolean).slice(0, 15);
  const m = Number.isInteger(out.minutes) && out.minutes > 0 && out.minutes <= 24 * 60 ? out.minutes : null;
  return { steps: list, minutes: m };
}

// A project broken into tasks by Claude: [{ title, minutes }], checked. Only the project's title, notes, deadline
// and the titles of its tasks are sent.
export async function projectTasks(p, have = []) {
  const out = await call({ mode: 'project', project: { title: p.title, notes: String(p.notes || '').slice(0, 2000), deadline: p.due || null, have: have.slice(0, 60) } });
  return (Array.isArray(out.tasks) ? out.tasks : []).map((x) => ({
    title: String(x?.title || '').trim().slice(0, 200),
    minutes: Number.isInteger(x?.minutes) ? Math.max(5, Math.min(480, x.minutes)) : 30,
  })).filter((x) => x.title).slice(0, 20);
}

// A conversation with Claude about the whole planner. Returns { reply, actions } (actions are only proposed).
export async function assist(text, { history = [], focus = null } = {}) {
  const out = await call({ mode: 'assist', text, history, context: context(focus) });
  return { reply: String(out.reply || '').slice(0, 6000), actions: cleanActions(out.actions) };
}

// What Claude sees: open tasks, the next two weeks of events, projects, rest days, and what you have open.
export function context(focus = null, today = D.iso()) {
  const short = (t) => ({ id: t.id, title: t.title, due: M.dueOf(t) || undefined, date: t.date || null, time: t.time || null, dur: t.dur || null, durIsGuess: t.dur ? undefined : true, prio: M.prioOf(t) || undefined, fromApple: t.src === 'rem' || undefined, star: !!t.star || undefined, proj: t.proj || undefined, tags: t.tags?.length ? t.tags : undefined, steps: t.checklist?.length ? t.checklist.map((x) => (x.on ? '✓ ' : '') + x.t) : undefined, repeats: t.rule ? true : undefined, progress: t.prog || undefined });
  const tasks = store.all('task').filter((t) => !t.done).sort((a, b) => (a.date || '9').localeCompare(b.date || '9')).slice(0, 300).map(short);
  const doneToday = store.all('task').filter((t) => t.done && D.iso(new Date(t.done)) === today).map((t) => t.title).slice(0, 50);
  const days = [];
  for (let i = -1; i < 14; i++) {
    const d = D.addDays(today, i);
    const evs = eventsOn(d).map((e) => ({ id: e.k === 'event' ? e.id : undefined, title: e.title, time: e.time || 'all day', end: e.end || undefined, apple: e.k === 'event' ? undefined : true }));
    const jewish = J.day(d).items.map((x) => x.text).filter(Boolean);
    days.push({ date: d, weekday: D.weekday(d), rest: J.isRestDay(d) || undefined, jewish: jewish.length ? jewish : undefined, events: evs });
  }
  const projects = store.all('project').filter((p) => !p.done).map((p) => ({ id: p.id, title: p.title, due: p.due || undefined }));
  let open = null;
  const f = focus && store.get(focus);
  if (f?.k === 'note') open = { kind: 'note', id: f.id, title: f.title, text: (f.body || '').slice(0, 20000) };
  else if (f?.k === 'project') open = { kind: 'project', ...projects.find((p) => p.id === f.id), notes: f.notes || undefined, tasks: store.all('task').filter((t) => t.proj === f.id).map((t) => ({ ...short(t), done: !!t.done })) };
  else if (f?.k === 'task') open = { kind: 'task', ...short(f), notes: f.notes || undefined };
  return { today, tasks, doneToday, days, projects, open };
}

// Only real ids, only sensible values, and nothing Claude may not touch.
// A repeat from Claude, checked: only the shapes the planner's repeat rules know.
export function cleanRepeat(x) {
  if (!x || !['daily', 'weekly', 'monthly', 'yearly'].includes(x.f)) return null;
  const n = Number.isInteger(x.n) && x.n >= 1 && x.n <= 99 ? x.n : 1;
  const days = x.f === 'weekly' && Array.isArray(x.days) ? [...new Set(x.days.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : [];
  return { f: x.f, n, ...(days.length ? { days } : {}) };
}
// A repeating item starts on a day the repeat covers (Tuesdays and Thursdays starting on a Wednesday starts Thursday).
export function firstDay(date, rule) {
  let d = date;
  if (rule?.days?.length) for (let i = 0; i < 7 && !rule.days.includes(D.dow(d)); i++) d = D.addDays(d, 1);
  return d;
}
export function cleanActions(list) {
  const out = [];
  for (const a of (Array.isArray(list) ? list : []).slice(0, 40)) {
    const op = ['add', 'update', 'done'].includes(a?.op) ? a.op : null;
    if (!op) continue;
    const cur = op === 'add' ? null : store.get(String(a.id || ''));
    if (op !== 'add' && (!cur || cur.del || !['task', 'event'].includes(cur.k))) continue;
    if (op === 'done' && cur.k !== 'task') continue;
    const kind = cur ? cur.k : a.kind === 'event' ? 'event' : 'task';
    const title = typeof a.title === 'string' ? a.title.trim().slice(0, 200) : null;
    if (op === 'add' && !title) continue;
    const proj = typeof a.proj === 'string' && store.get(a.proj)?.k === 'project' ? a.proj : null;
    out.push({
      op, id: cur?.id || null, kind, title,
      date: day(a.date), time: hm(a.time), end: kind === 'event' ? hm(a.end) : null, due: kind === 'task' ? day(a.due) : null,
      dur: Number.isInteger(a.dur) && a.dur > 0 && a.dur <= 1440 ? a.dur : null,
      star: typeof a.star === 'boolean' ? a.star : null,
      notes: typeof a.notes === 'string' ? a.notes.slice(0, 2000) : null,
      steps: Array.isArray(a.steps) ? a.steps.map((x) => String(x).trim().slice(0, 200)).filter(Boolean).slice(0, 15) : null,
      proj, rule: cleanRepeat(a.repeat),
    });
  }
  return out.map((a) => ({ ...a, warn: problems(a) }));
}

// What is wrong with a proposed change, checked here rather than trusted: a time on a fixed appointment, Shabbos or
// Yom Tov, a time already past, or work planned after its own deadline. Shown with the proposal, which then starts
// unticked.
export function problems(a, now = new Date()) {
  const out = [];
  const cur = a.id ? store.get(a.id) : null;
  const date = a.date || (a.time ? cur?.date : null);
  const time = a.time || (a.date ? cur?.time : null);
  if (date && J.isRestDay(date)) out.push(`${D.friendly(date)} is Shabbos or Yom Tov`);
  if (date && time) {
    const len = a.kind === 'event' ? (a.end ? mins(a.end) - mins(time) : 60) : a.dur || cur?.dur || 30;
    const s = mins(time), e = s + Math.max(5, len);
    const endOf = (ev) => (!ev.end ? mins(ev.time) + 30 : mins(ev.end) > mins(ev.time) ? mins(ev.end) : 1440);
    const hit = eventsOn(date).find((ev) => ev.time && ev.id !== a.id && !ev.cont && mins(ev.time) < e && endOf(ev) > s);
    if (hit) out.push(`overlaps “${hit.title}” at ${D.time(hit.time)}`);
    if (date === D.iso(now) && s < now.getHours() * 60 + now.getMinutes()) out.push('that time has passed');
  } else if (date && date < D.iso(now) && a.op !== 'done') out.push('that day has passed');
  const due = a.due || (cur && M.dueOf(cur));
  if (a.kind === 'task' && date && due && date > due) out.push(`after its deadline (${D.friendly(due)})`);
  return out;
}

// The records an action makes or changes.
// Always a list: finishing a repeating task writes two records.
export function apply(a, fallbackDay = D.iso()) {
  const steps = a.steps?.length ? a.steps.map((t) => ({ id: store.uid(), t, on: false })) : null;
  if (a.op === 'done') return M.completeRecs(store.get(a.id), { uid: store.uid }).recs;
  if (a.op === 'update') {
    const was0 = store.get(a.id);
    // Moving a task's work time never moves its deadline.
    const r = was0.k === 'task' ? M.fixDue(was0) : { ...was0 };
    for (const k of ['title', 'date', 'time', 'dur', 'notes', 'proj', 'due']) if (a[k] !== null && a[k] !== undefined) r[k] = a[k];
    // Keep the kind of task (model.js kindOf) in step: a deadline makes it By a deadline; a day for an Anytime
    // task makes it On a day; an Apple reminder's day is its Apple date.
    if (r.k === 'task') {
      if (a.due) r.kind = 'due';
      else if (a.date && r.kind === 'any') { r.kind = 'day'; r.pin = true; }
      if (r.kind === 'day' && r.src === 'rem' && a.date) r.due = a.date;
      if (r.kind === 'due' && a.date) r.pin = true;
    }
    // Apple Reminders tasks repeat in Apple, so a repeat is only set on the planner's own items.
    if (a.rule && r.src !== 'rem') { r.rule = a.rule; r.date = firstDay(r.date || fallbackDay, a.rule); }
    if (a.star !== null) r.star = a.star;
    if (r.k === 'event' && a.end) r.end = a.end;
    // An event moved to a new time keeps its length.
    const was = store.get(a.id);
    if (r.k === 'event' && a.time && !a.end && was.time && was.end) r.end = D.addMinutes(a.time, mins(was.end) - mins(was.time));
    if (steps) r.checklist = [...(r.checklist || []), ...steps];
    return [r];
  }
  const id = store.uid(), made = Date.now();
  if (a.kind === 'event') return [{ id, k: 'event', made, title: a.title, date: a.rule ? firstDay(a.date || fallbackDay, a.rule) : a.date || fallbackDay, time: a.time, end: a.time ? a.end || D.addMinutes(a.time, a.dur || 60) : null, rule: a.rule || null, color: '#ff8a5c', loc: '', notes: a.notes || '' }];
  return [{ id, k: 'task', made, title: a.title, due: a.due || null, date: a.rule ? firstDay(a.date || fallbackDay, a.rule) : a.date || (a.time ? fallbackDay : null), time: a.time, dur: a.dur, rule: a.rule || null, star: !!a.star, tags: [], notes: a.notes || '', checklist: steps || [], proj: a.proj, done: null }];
}

// Asks the function whether Claude is set up for this account.
export async function check() {
  const sb = sync.client();
  if (!sb) throw new Error('Sign in first.');
  const { error } = await sb.functions.invoke('ai', { body: { ping: true } });
  if (error) throw new Error((await error.context?.json?.().then((b) => b?.error, () => null)) || 'Claude is not set up yet.');
}

const hm = (v) => (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : null);
const day = (v) => (typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && D.isRealDate(v) ? v : null);
// Never trust the shape of what comes back.
export function clean(items) {
  return (Array.isArray(items) ? items : []).slice(0, 30).map((x) => ({
    kind: x?.kind === 'event' ? 'event' : 'task',
    title: String(x?.title || '').trim().slice(0, 200),
    date: day(x?.date),
    time: hm(x?.time),
    end: hm(x?.end),
    star: x?.star === true,
    tags: (Array.isArray(x?.tags) ? x.tags : []).map((t) => String(t).toLowerCase().replace(/^#/, '').replace(/[^\p{L}\p{N}_-]/gu, '')).filter(Boolean).slice(0, 5),
    notes: String(x?.notes || '').slice(0, 2000),
    rule: cleanRepeat(x?.repeat),
  })).filter((x) => x.title);
}
