// The day at a glance: a strip of days, a progress ring, and a timeline of round bubbles (after Structured and Tiimo).
import * as D from '../dates.js';
import * as store from '../store.js';
import * as J from '../jewish.js';
import { eventsOn, tasksDue, taskSort } from '../agenda.js';
import { taskRow, streak, hid, progOf, progBar } from '../editors.js';
import { emojiOf, glyph } from '../emoji.js';
import { color, esc, icon } from '../ui.js';
import * as checklist from '../checklist.js';
import { ready as aiReady } from '../ai.js';
import * as M from '../model.js';
import * as S from '../schedule.js';
import * as sync from '../sync.js';
import { dayTime } from '../daytime.js';
import * as R from '../regular.js';
import { ago } from './settings.js';
import * as mail from '../mailreview.js';
import { dayGrid, after as calAfter } from './calendar.js';

export const st = { day: null };

// Top 3 holds still while you work through it: a task you tick stays in its place, ticked, instead of dropping out
// and having the next task jump up from the list below. Open slots fill from what matters most right now.
let shownTop = { day: null, ids: [] };
function stableTop(today) {
  const done = (t) => t && t.done && D.iso(new Date(t.done)) === today;
  const kept = shownTop.day === today ? shownTop.ids.map((id) => store.get(id)).map((t) => (done(t) ? t : null)) : [];
  const fresh = M.topTasks(store.all('task'), today).filter((t) => !kept.some((k) => k?.id === t.id));
  const top = [];
  for (let i = 0; i < 3; i++) { const t = kept[i] || fresh.shift(); if (t) top.push(t); }
  shownTop = { day: today, ids: top.map((t) => t.id) };
  return top;
}
// Apple data that may be out of date says so, instead of looking current.
function staleNote() {
  const f = sync.appleFresh();
  return f?.stale ? `<p class="stalenote" role="status">${glyph('cloud-off', 'g s')} Apple Calendar and Reminders as of ${esc(ago(f.at))}. <a href="#/settings">Why?</a></p>` : '';
}
const p2 = (n) => String(n).padStart(2, '0');
const mins = S.mins;
const hm = (d) => `${p2(d.getHours())}:${p2(d.getMinutes())}`;
const span = (m) => (m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`);

export function eventRows(day) {
  return eventsOn(day).map((e) => `<li><button class="event" data-act="openEvent" data-id="${esc(e.id)}" data-day="${day}" ${e.occ ? `data-occ="${e.occ}"` : ''} style="--c:${color(e.color)}">
    <span class="bubble" aria-hidden="true">${emojiOf({ ...e, k: 'event' })}</span><span class="what"><span class="t">${esc(e.title)}</span><span class="meta">${[e.time ? D.time(e.time) + (e.end ? ' – ' + D.time(e.end) : '') : e.cont && e.end ? `until ${D.time(e.end)}` : 'All day', esc(e.loc || ''), e.apple ? esc(e.cal) : '', e.links?.length ? '🔗' : ''].filter(Boolean).join('<i></i>')}</span></span></button></li>`).join('');
}
export function jewishChips(items) {
  return items.map((x) => `<span class="chip ${x.kind}">${esc(x.text)}${x.at ? ` <b>${esc(J.formatTime(x.at))}</b>` : ''}</span>`).join('');
}



// What is happening now or next: timed events (yours and Apple's) and timed tasks, looking up to two weeks ahead.
function upcoming(day, today) {
  const now = Date.now(), from = day === today ? now : new Date(`${day}T00:00`).getTime();
  for (let i = 0, d = day; i < 14; i++, d = D.addDays(d, 1)) {
    const items = [
      ...eventsOn(d).filter((e) => e.time && !e.cont).map((e) => ({ e, d, at: new Date(`${d}T${e.time}`).getTime(), end: e.end ? new Date(`${d}T${e.end}`).getTime() : null })),
      ...store.all('task').filter((t) => t.date === d && t.time && !t.done).map((t) => ({ t, d, at: new Date(`${d}T${t.time}`).getTime(), end: t.dur ? new Date(`${d}T${t.time}`).getTime() + t.dur * 60000 : null })),
    ].sort((a, b) => a.at - b.at);
    const hit = items.find((x) => x.at >= from || (x.end && x.end > from && day === today));
    if (hit) return hit;
  }
  return null;
}

// Tefillin, on days they are worn (not Shabbos or Yom Tov): asks until you tap "Did it". If you have not by a
// little before sunset, a reminder goes out (reminders.js, from the sunset times saved in planTefillin).
export const tfid = (d) => 'tf:' + d;
function tefillin(day, today) {
  const s = store.settings();
  // Only today, and only until sunset (6 PM without a location): after that the day for tefillin is over.
  if (s.tfOff || day !== today || J.isRestDay(day)) return '';
  const sunset = J.zmanim(day)?.find((x) => x.id === 'sunset')?.at;
  const end = sunset && !isNaN(sunset) ? +sunset : new Date(`${day}T18:00`).getTime();
  if (Date.now() >= end) return '';
  if (store.get(tfid(day))) return `<button class="ritual tfdone" data-act="tefillin" data-day="${day}" aria-pressed="true"><span class="bubble">${glyph('check')}</span><span><b>Tefillin</b><span class="meta">Put on today · tap to undo</span></span></button>`;
  const hint = sunset ? `Before sunset at ${J.formatTime(sunset, false)}` : 'Set your location for a reminder before sunset';
  return `<div class="ritual tfask"><span class="bubble">${glyph('hand-heart')}</span><span><b>Did you put on tefillin yet today?</b><span class="meta">${esc(hint)}</span></span><button class="primary" data-act="tefillin" data-day="${day}">Did it</button></div>`;
}

function glance(day, today, P) {
  const z = J.zmanim(day);
  let sun = '';
  if (!z) sun = `<a class="glancecard nudge" href="#/settings"><span class="big">${glyph('map-pin', 'g big')}</span><span>Set your location for zmanim and candle lighting</span></a>`;
  else {
    const now = Date.now();
    const candles = J.day(day).items.find((x) => x.kind === 'candles' || x.kind === 'ends');
    const next = day === today ? z.find((x) => x.at > now) : null;
    const show = candles && (day !== today || candles.at > now) ? { name: candles.text, at: candles.at, holy: true } : next || z.find((x) => x.id === 'sunset');
    sun = `<button class="glancecard sun ${show.holy ? 'holy' : ''}" data-act="go" data-to="#/today/zmanim"><span class="lbl">${esc(day === today && !show.holy ? 'Next · ' + show.name : show.name)}</span><span class="big">${esc(J.formatTime(show.at))}</span><span class="lbl">All zmanim ›</span></button>`;
  }
  return `<div class="glance">${nowNext(day, today, P)}${sun}</div>`;
}

const dayPlan = (day, today) => dayTime(day, today);

// Anytime: today's things without a time (the timed ones are on the Timeline tab).
function anytimeCard(day, P, skip) {
  const any = P.anytime.filter((x) => !skip.has(x.id)).map((x) => (x.k === 'task' ? taskRow(x, { showDate: false }) : eventRows(day).split('</li>').find((r) => r.includes(`data-id="${esc(x.id)}"`)) + '</li>')).join('');
  return any ? `<section class="card anytime"><header><h2>${skip.size ? 'Also today' : 'Anytime'}</h2><button class="plain" data-act="quickAdd" data-kind="task" data-date="${day}">Add</button></header><ul class="rows">${any}</ul></section>` : '';
}
// Today has two tabs: the day at a glance, and its timeline, where anything with a time can be dragged to a new one.
const switcher = (on) => `<nav class="seg planswitch" aria-label="Today">${[['', '#/today', 'Today'], ['timeline', '#/today/timeline', 'Timeline']].map(([k, href, n]) => `<a href="${href}" aria-current="${k === on ? 'page' : 'false'}">${n}</a>`).join('')}</nav>`;
function timelinePage(day, today) {
  return `<div class="today tl-page">${switcher('timeline')}<header class="bar"><h1>${esc(D.friendly(day, today))}</h1><div class="tools"><button class="plain" data-act="quickAdd" data-kind="event" data-date="${day}">Add</button></div></header>
    <div class="daynav"><button class="roundbtn" data-act="dayStep" data-n="-1" aria-label="Day before">${icon('left')}</button>${day !== today ? `<button class="pillbtn" data-act="pickToday" data-day="${today}">Back to today</button>` : `<span class="hint">Hold anything and drag it to a new time</span>`}<button class="roundbtn" data-act="dayStep" data-n="1" aria-label="Day after">${icon('right')}</button></div>
    ${R.types().length ? `<div class="chips">${R.dayChip(day)}</div>` : ''}${dayGrid(day)}</div>`;
}
export const after = (main) => { if (main.querySelector('.tl-page')) calAfter(main); };

// Now and next: what is happening (an appointment, a timed task, a focus session, or free time) and the next fixed
// commitment with a countdown.
function nowNext(day, today, P) {
  const now = Date.now(), x = upcoming(day, today);
  const f = store.local.get('focus'), ft = f?.task && store.get(f.task);
  let nowHtml = '';
  if (day === today) {
    const live = x && x.at <= now && x.end && x.end > now ? x : null;
    if (ft && !ft.done && (f.end || f.paused || f.run || f.up || f.acc)) nowHtml = `<button class="nowrow" data-act="focusShow"><span class="lbl">Now · focusing</span><span class="nt" dir="auto">${esc(ft.title)}</span><span class="lbl">${f.up ? 'Time is up' : f.end ? `until ${esc(D.time(hm(new Date(f.end))))}` : f.run ? 'Stopwatch running' : 'Paused'}</span></button>`;
    else if (live) { const it = live.e || live.t; nowHtml = `<button class="nowrow live" ${live.e ? `data-act="openEvent" data-id="${esc(live.e.id)}" data-day="${live.d}" ${live.e.occ ? `data-occ="${live.e.occ}"` : ''}` : `data-act="editTask" data-id="${esc(live.t.id)}"`}><span class="lbl">Now · until ${esc(D.time(hm(new Date(live.end))))}</span><span class="nt" dir="auto">${esc(it.title || 'Untitled')}</span></button>`; }
    else {
      const b = P.free.find((b) => b.s <= P.nowM + 5 && b.e > P.nowM);
      if (b) {
        // What should I do now? The most pressing task that fits in this free time, and why.
        const nxt = x && x.d === today ? x : null;
        const pick = S.pickNow({ tasks: store.all('task'), urgency: (t) => (t.date === today && t.time ? 0 : M.urgency(t, today)), est: (t) => M.leftOf(t).min, dueOf: M.dueOf, today, minsFree: b.e - P.nowM, nextTitle: nxt ? (nxt.e || nxt.t).title : null, span });
        nowHtml = pick
          ? `<div class="nowrow free suggest"><span class="lbl">Now · ${esc(span(b.e - P.nowM))} free · what to do</span><span class="nt" dir="auto">${esc(pick.task.title)}</span><span class="lbl why">Because ${esc(pick.reason)}.</span><span class="sugbtns"><button class="primary small" data-act="startFocus" data-id="${esc(pick.task.id)}">Start</button><button class="plain" data-act="editTask" data-id="${esc(pick.task.id)}">Open</button></span></div>`
          : `<button class="nowrow free" data-act="quickAdd" data-kind="task" data-date="${day}" data-time="${S.hhmm(Math.ceil(P.nowM / 5) * 5)}"><span class="lbl">Now · free</span><span class="nt">${esc(span(b.e - P.nowM))} until ${esc(D.time(S.hhmm(b.e)))}</span><span class="lbl">Tap to add something</span></button>`;
      }
    }
  }
  const nx = x && !(x.at <= now && x.end && x.end > now) ? x : null;
  let nextHtml = '<div class="nowrow empty"><span class="lbl">Next</span><span class="nt">Nothing in the next two weeks</span></div>';
  if (nx) {
    const it = nx.e || nx.t, until = Math.round((nx.at - now) / 60000);
    const count = nx.d === today && until >= 0 ? (until < 60 ? `in ${Math.max(1, until)} min` : `in ${span(Math.round(until / 5) * 5)}`) : D.friendly(nx.d, today);
    const act = nx.e ? `data-act="openEvent" data-id="${esc(nx.e.id)}" data-day="${nx.d}" ${nx.e.occ ? `data-occ="${nx.e.occ}"` : ''}` : `data-act="editTask" data-id="${esc(nx.t.id)}"`;
    nextHtml = `<button class="nowrow ${nx.d === today && until < 15 ? 'soon' : ''}" ${act} style="--c:${color(it.color)}"><span class="lbl">Next · <b>${esc(count)}</b></span><span class="nt"><span class="ne" aria-hidden="true">${emojiOf({ ...it, k: nx.e ? 'event' : 'task' })}</span><span dir="auto">${esc(it.title || 'Untitled')}</span></span><span class="lbl">${esc(D.time(it.time))}${nx.e?.end ? ` – ${esc(D.time(nx.e.end))}` : ''}${nx.e?.loc ? ` · ${esc(nx.e.loc)}` : ''}</span></button>`;
  }
  return `<div class="glancecard nownext">${nowHtml}${nextHtml}</div>`;
}

// The three things that matter most today (model.topTasks), and how the work fits in the free time left.
function focusCard(day, today, P, top) {
  if (day !== today) return '';
  const freeMin = S.freeTotal(P.free);
  const todays = store.all('task').filter((t) => !t.done && t.date === today && !t.time);
  const H = M.history(store.all('task'));
  const planned = todays.reduce((n, t) => n + M.planLen(t, H).min, 0), guessed = todays.filter((t) => M.planLen(t, H).guess).length;
  const over = planned - freeMin;
  const fit = `<li class="fit ${over > 0 ? 'late' : ''}" role="status">${freeMin ? `<b>${esc(span(freeMin))}</b> free${J.isRestDay(today) ? '' : ' to work'} today` : 'No free working time left today'}${planned ? ` · <b>${esc(span(planned))}</b> of tasks planned${guessed ? ` (${guessed} guessed)` : ''}` : ''}${over > 0 ? `. That is ${esc(span(over))} more than you have. <button class="plain inline" data-act="replan">See what fits</button>` : ''}</li>`;
  if (!top.length) return `<section class="card top3"><header><h2>Top 3</h2></header><ul class="rows">${fit}</ul><p class="empty">Nothing pressing. Star a task or give it a deadline and it shows up here.</p></section>`;
  return `<section class="card top3"><header><h2>Top 3</h2><button class="plain" data-act="replan">Replan</button><a class="plain" href="#/tasks">All</a></header><ul class="rows">${fit}${top.map((t) => taskRow(t)).join('')}</ul></section>`;
}

// Less important things, folded away until opened (the app keeps them open or closed across redraws).
const fold = (id, title, meta, inner) => (inner ? `<details class="card fold" id="${id}"><summary><span class="ft">${title}</span>${meta ? `<span class="hint">${meta}</span>` : ''}</summary>${inner}</details>` : '');

function habitsMeta(day) {
  const on = store.all('habit').filter((h) => h.days.includes(D.dow(day)));
  return on.length ? `${on.filter((h) => store.get(hid(h.id, day))).length}/${on.length}` : '';
}
function habits(day, today) {
  const all = store.all('habit').sort((a, b) => a.made - b.made);
  const on = all.filter((h) => h.days.includes(D.dow(day)));
  const rows = on.map((h) => {
    const did = !!store.get(hid(h.id, day)), n = streak(h, day);
    return `<li class="hab ${did ? 'did' : ''}"><button class="habbtn" data-act="toggleHabit" data-id="${esc(h.id)}" data-day="${day}" aria-pressed="${did}" aria-label="${esc(h.title)}"><span class="bubble">${emojiOf({ ...h, k: 'habit' })}</span></button>
      <button class="habname" data-act="editHabit" data-id="${esc(h.id)}"><span class="t">${esc(h.title)}</span><span class="meta">${n > 0 ? `${glyph('flame', 'g s')}${n} in a row` : 'Tap the circle when done'}</span></button></li>`;
  }).join('');
  const rest = all.length - on.length;
  return `<section class="card habits"><header><h2>Habits</h2><button class="plain" data-act="editHabit">Add</button></header>${rows ? `<ul class="habs">${rows}</ul>` : `<p class="empty">${all.length ? 'No habits on this day.' : 'Things you want to do regularly. Tick them off here each day.'}</p>`}${rows && rest ? `<p class="hint pad-s">${rest} more on other days</p>` : ''}</section>`;
}

export function zmanimPage(day) {
  const z = J.zmanim(day);
  const now = Date.now();
  const next = z?.find((x) => x.at > now);
  return `<header class="bar"><div class="crumb"><a class="roundbtn" href="#/today" aria-label="Back">${icon('left')}</a><div><h1>Zmanim</h1><p class="hint">${esc(D.friendly(day))} · <span lang="he">${esc(J.day(day).full)}</span></p></div></div></header>
    ${z ? `<section class="card"><ul class="rows zlist">${z.map((x) => `<li class="${x.at < now ? 'past' : x === next ? 'next' : ''}"><span>${esc(x.name)}</span><b>${esc(J.formatTime(x.at))}</b></li>`).join('')}</ul></section>` : '<p class="empty big">Set your location in Settings first.</p>'}`;
}

export function render(sub) {
  const today = D.iso();
  if (!st.day) st.day = today;
  const day = st.day;
  if (sub === 'zmanim') return zmanimPage(day);
  if (sub === 'timeline') return timelinePage(day, today);
  const heb = day === today ? J.hebrewNow() : { ...J.day(day), night: false };
  const items = J.day(day).items.filter((x) => x.kind !== 'parsha' && x.kind !== 'candles' && x.kind !== 'ends');
  const parsha = J.parshaFor(day);
  const hour = new Date().getHours();
  const hello = day !== today ? D.friendly(day, today) : hour < 5 ? 'Good night' : hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  // Past their deadline, or planned for a day that has gone by. Nothing moves by itself.
  const late = day === today ? store.all('task').filter((t) => M.isLate(t, today) || M.isLeftover(t, today)).sort(taskSort) : [];
  const overdue = late.filter((t) => M.isLate(t, today)).length;
  const P = dayPlan(day, today);
  const top = day === today ? stableTop(today) : [];
  // Tap the day's name or date to jump to any day; the arrows step a day back or forward.
  return `<div class="today">${switcher('')}<header class="hero"><div class="daypick"><p class="eyebrow">${esc(hello)}</p><h1>${esc(D.weekday(day))} <span class="caret" aria-hidden="true">${icon('right')}</span></h1>
      <p class="sub">${esc(D.monthDay(day))} · <span lang="he" dir="rtl">${esc(heb.full)}</span>${heb.night ? ' · after sunset' : ''}</p>
      <input type="date" id="daypick" data-change="pickDate" value="${day}" aria-label="Pick a day"></div>
      <div class="herobtns">${aiReady() ? '<button class="roundbtn spark" data-act="askClaude" aria-label="Ask Claude">✨</button>' : ''}<a class="roundbtn gear" href="#/settings" aria-label="Settings">${icon('settings')}</a></div></header>
    <div class="daynav"><button class="roundbtn" data-act="dayStep" data-n="-1" aria-label="Day before">${icon('left')}</button>${day !== today ? `<button class="pillbtn" data-act="pickToday" data-day="${today}">Back to today</button>` : `<span class="hint">Tap the date to pick a day</span>`}<button class="roundbtn" data-act="dayStep" data-n="1" aria-label="Day after">${icon('right')}</button></div>
    ${items.length || parsha ? `<div class="chips">${jewishChips(items)}${parsha ? `<span class="chip parsha">${esc(parsha)}</span>` : ''}</div>` : ''}
    ${glance(day, today, P)}
    ${staleNote()}
    ${day === today && !store.get('plan:' + today) ? `<button class="ritual" data-act="planDay"><span class="bubble">${glyph('sun')}</span><span><b>Plan your day</b><span class="meta">About 2 minutes: pick what today is for</span></span></button>` : ''}
    ${day === today ? rituals(today) : ''}
    ${tefillin(day, today)}
    ${focusCard(day, today, P, top)}
    <div class="cols"><div>${anytimeCard(day, P, new Set(top.map((t) => t.id)))}</div><div class="folds">
      ${fold('f-late', `<span class="${overdue ? 'late' : ''}">${overdue === late.length ? 'Overdue' : overdue ? 'Overdue and left from before' : 'Left from before'}</span>`, String(late.length), late.length ? `<div class="foldtools">${aiReady() ? '<button class="plain" data-act="askClaude" data-q="Find a good time for my overdue tasks in the next few days">✨ Reschedule</button>' : ''}<button class="plain" data-act="rollOver">Move all to today</button></div><ul class="rows">${late.map((t) => taskRow(t)).join('')}</ul>` : '')}
      ${fold('f-check', 'Daily checklist', '', checklist.card(day, today))}
      ${fold('f-habits', 'Habits', habitsMeta(day), habits(day, today))}
      ${fold('f-journal', 'Journal', store.get('j:' + day)?.body ? 'written' : '', `<div class="pad"><div class="foldtools"><button class="plain" data-act="go" data-to="#/notes/journal">Past days</button></div><textarea id="journal" class="paper" data-save="journal" data-day="${day}" dir="auto" aria-label="Journal for ${esc(D.friendly(day, today))}" placeholder="${day === today ? 'How was today?' : 'Notes for this day'}">${esc(store.get('j:' + day)?.body)}</textarea></div>`)}
    </div></div></div>`;
}

// Evening review (from 6 PM, or when the working day is over) and email waiting for review.
function rituals(today) {
  const h = new Date().getHours(), end = S.mins(S.workOf(store.settings()).dayEnd);
  const evening = !store.get('wrap:' + today) && (h >= 18 || h * 60 >= end - 120);
  const n = mail.count();
  return (evening ? `<button class="ritual" data-act="wrapDay"><span class="bubble">${glyph('moon')}</span><span><b>Review your day</b><span class="meta">What got done, what is left, and a look at tomorrow</span></span></button>` : '')
    + (n ? `<button class="ritual" data-act="mailReview"><span class="bubble">${glyph('mail')}</span><span><b>${n} from email to review</b><span class="meta">Keep what is a task, with its deadline</span></span></button>` : '');
}
