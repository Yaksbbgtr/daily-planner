import * as D from '../dates.js';
import * as store from '../store.js';
import * as sync from '../sync.js';
import { CITIES } from '../jewish.js';
import { color, esc, icon } from '../ui.js';
import * as notify from '../notify.js';
import * as R from '../reminders.js';
import { mine as myChecklists } from '../checklist.js';
import * as regular from '../regular.js';
import { glyph } from '../emoji.js';

export function ago(t) {
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  return new Date(t).toLocaleDateString('en-US');
}
export function syncText() {
  if (store.status.saveFailed) return 'This device is out of storage, so changes are not being saved. Download a backup now.';
  const s = sync.state;
  return s.busy ? 'Syncing…' : s.error ? s.error : s.last ? `Synced ${ago(s.last)}` : 'Signed in';
}
const ACCENTS = [['#ff8a5c', 'Coral'], ['#ff5a5f', 'Red'], ['#ff7eb6', 'Pink'], ['#b69cff', 'Lavender'], ['#7c5cff', 'Violet'], ['#0088ff', 'Blue'], ['#4cc9f0', 'Sky'], ['#2ec4b6', 'Teal'], ['#5fd3a5', 'Mint'], ['#d9b44a', 'Gold'], ['#ffffff', 'White'], ['#111111', 'Black']];
// A row of round swatches, plus one that opens the system color picker for any color at all.
const colorRow = (name, label, list, cur) => {
  const custom = cur && !list.some(([c]) => c === cur);
  return `<fieldset class="swatches"><legend>${label}</legend><div class="row">
    <label title="Default"><input type="radio" name="${name}" value="" data-change="${name}" ${cur ? '' : 'checked'} aria-label="Default ${label.toLowerCase()}"><span class="auto def"></span></label>
    ${list.map(([c, n]) => `<label title="${n}"><input type="radio" name="${name}" value="${c}" data-change="${name}" ${cur === c ? 'checked' : ''} aria-label="${n}"><span style="background:${c === 'none' ? 'transparent' : c}" class="${c === 'none' ? 'nohl' : ''}"></span></label>`).join('')}
    <label class="pick" title="Any color"><input type="color" value="${esc(cur || '#ff8a5c')}" data-change="${name}" aria-label="Pick any ${label.toLowerCase()}"><span ${custom ? `style="background:${esc(cur)}" class="on"` : ''}>${custom ? '' : '+'}</span></label>
  </div></fieldset>`;
};
// Light, Dark or Auto; looks from before (Dusk, Daylight, Gold, Ocean) count as Dark or Light.
const themePick = () => { const t = store.local.get('theme') || store.settings().theme; return !t || t === 'auto' ? 'auto' : t === 'light' || t === 'daylight' ? 'light' : 'dark'; };
export function render(sub) {
  const s = store.settings(), a = sync.apple(), on = !!sync.state.user;
  const opt = (v, t, cur) => `<option value="${v}" ${String(cur) === String(v) ? 'selected' : ''}>${t}</option>`;
  const custom = s.loc && !CITIES.includes(s.loc.name);
  const cals = a ? [...new Map(a.events.map((e) => [e.cal, e.color])).entries()].sort() : [];
    const page = {
    account: () => `<section class="card"><header><h2>Sync</h2></header><div class="pad">${!sync.ready ? '<p>Syncing with Google is not switched on yet. Until it is, everything stays on this device.</p>' : on ? `<p>Signed in as <b>${esc(sync.state.user.email)}</b></p><p id="syncline" class="${sync.state.error ? 'late' : ''}">${esc(syncText())}</p><div class="links"><button class="plain" data-act="syncNow">Sync now</button><button class="plain" data-act="signOut">Sign out</button></div>`
    : `<p>Sign in on your phone and your computer with the same Google account. Changes show up on the other one within seconds.</p><button class="primary google" data-act="signIn">Sign in with Google</button><p id="syncmsg" class="late" role="alert"></p>`}</div></section>`,
    reminders: () => `${reminders(s, on, true)}`,
    apple: () => `${appleCard(s, a, on, cals)}`,
    email: () => `<section class="card"><header><h2>Email to tasks</h2></header><div class="pad"><p>${s.mailOn ? `On since ${esc(D.friendly(new Date(s.mailOn).toISOString().slice(0, 10)))}. New emails that ask you to do something (assignments, due dates, quizzes, forms, \u201caction required\u201d) show up in Tasks under Inbox, tagged #email, within about 5 minutes. Codes, receipts, sales, newsletters, grade notices and chat stay in Gmail.` : 'New emails in your Gmail Primary inbox can show up as tasks by themselves. A small script runs in your own Google account to do it; nothing else reads your mail.'}</p>
    ${on ? `<button class="plain" data-act="mailSetup">${s.mailOn ? 'Add another Gmail account' : 'Set up email to tasks'}</button>` : '<p class="hint">Sign in with Google first (Account and sync).</p>'}</div></section>`,
    widget: () => `<section class="card"><header><h2>Phone widget</h2></header><div class="pad"><p>${s.widgetOn ? 'Your widget is set up. Making a new one gives that widget its own key; the old ones keep working.' : 'See today\'s schedule and tasks on your iPhone Home Screen or Lock Screen. It uses the free Scriptable app. Do this on your phone.'}</p>
    ${on ? `<button class="plain" data-act="widgetSetup">${s.widgetOn ? 'Set up another widget' : 'Set up the widget'}</button>` : '<p class="hint">Sign in with Google first (Account and sync).</p>'}</div></section>`,
    claude: () => `<section class="card"><header><h2>Claude</h2></header><div class="pad"><p>${on ? 'In <b>Add</b>, type everything on your mind, like “call mom, essay due Friday, gym tomorrow 7am”, then tap <b>✨ Ask Claude</b>. It turns it into separate tasks and events.' : 'Sign in first. Then Claude can turn a typed sentence into tasks and events.'}</p>${on ? '<div class="links"><button class="plain" data-act="aiCheck">Check Claude</button></div>' : ''}</div></section>`,
    appearance: () => `  <section class="card"><header><h2>Colors</h2></header><div class="pad">
    <fieldset class="mode"><legend>Appearance</legend><div class="seg wide three" role="radiogroup" aria-label="Appearance">${[['light', 'Light'], ['dark', 'Dark'], ['auto', 'Auto']].map(([v, n]) => `<label><input type="radio" name="theme" value="${v}" data-change="theme" ${themePick() === v ? 'checked' : ''}><span>${n}</span></label>`).join('')}</div>
    <p class="hint">Auto (recommended) matches your phone or Mac, so it changes when they do.</p></fieldset>
    ${colorRow('accent', 'Accent color', ACCENTS, s.accent)}
    <p class="hint">Icons, links and text buttons.</p>
    ${colorRow('press', 'Button highlight', ACCENTS, s.press)}
    <p class="hint">Filled buttons and whatever is selected: the current tab, menu item and choices. Default follows the accent color. Colors too dark or too light for the screen are lightened or darkened so they stay visible.</p>
    ${s.accent || s.press ? '<button class="plain" data-act="resetColors">Use the default colors</button>' : ''}</div></section>`,
    regular: () => regular.card(),
    shortcuts: () => `${shortcutsCard(s, on)}`,
    backup: () => `<section class="card"><header><h2>Backup</h2></header><div class="pad"><p>Everything in Daily Planner as one file. Restoring adds to what is here and keeps the newest version of each thing.</p><div class="links"><button class="plain" data-act="backup">Download backup</button><label class="plain filebtn">Restore backup<input type="file" accept=".json,application/json" data-change="restore"></label></div></div></section>`,
    about: () => `<section class="card"><header><h2>App</h2></header><div class="pad"><p class="hint">Version ${esc(document.querySelector('meta[name=app-version]')?.content || '')}</p><div class="links"><button class="plain" data-act="forceUpdate">Get the latest version</button></div></div></section>`,
  };
  if (page[sub]) {
    const [, title] = MORE.find(([k]) => k === sub);
    return `<header class="bar"><div class="crumb"><a class="roundbtn" href="#/settings" aria-label="Back to Settings">${icon('left')}</a><h1>${esc(title)}</h1></div></header><div class="narrow sub">${page[sub]()}</div>`;
  }
  // The things changed most, right here; everything set up once, a tap away in the list below.
  return `<header class="bar"><div class="crumb"><a class="roundbtn" href="#/today" aria-label="Back to Today">${icon('left')}</a><h1>Settings</h1></div></header><div class="narrow">
  ${reminders(s, on, false)}
  <section class="card"><header><h2>Jewish calendar</h2></header><div class="pad">
    <label>Location <select data-change="city">${opt('', 'Not set', s.loc ? 'x' : '')}${custom ? opt('keep', esc(s.loc.name), 'keep') : ''}${CITIES.map((c) => opt(c, c, s.loc?.name)).join('')}</select></label>
    <div class="links"><button class="plain" data-act="locate">Use this device’s location</button></div>
    <div class="row2"><label>Candle lighting <select data-change="candles">${[15, 18, 20, 22, 30, 40].map((n) => opt(n, `${n} min before`, s.candles)).join('')}</select></label>
    <label>Shabbos ends <select data-change="ends">${[['deg8.5', '8.5° (tzeis)'], ['deg7.083', '7.08°'], ['min42', '42 min'], ['min50', '50 min'], ['min60', '60 min'], ['min72', '72 min']].map(([v, t]) => opt(v, t, s.ends)).join('')}</select></label></div>
    <label>Spelling <select data-change="spelling">${opt('ashkenazi', 'Shabbos, Sukkos', s.spelling)}${opt('en', 'Shabbat, Sukkot', s.spelling)}</select></label></div></section>
  <section class="card"><header><h2>Checklists</h2></header><div class="pad"><p class="hint">Your own checklists (like Workout or Shabbos prep) come back fresh each day, next to Morning, Afternoon, Evening and Night.</p>${myChecklists().map((c) => `<button class="calrow ckrow" data-act="editCkList" data-id="${esc(c.id)}"><span class="ckic" aria-hidden="true">${glyph(c.emoji || 'list-todo')}</span><span class="nm" dir="auto">${esc(c.title)}</span><span class="hint">${((n) => `${n} item${n === 1 ? '' : 's'}`)(store.all('routine').filter((r) => !r.del && r.part === c.id).length)}</span>${icon('right')}</button>`).join('')}<div class="links"><button class="plain" data-act="editCkList">+ New checklist</button></div></div></section>
  <section class="card"><header><h2>More settings</h2></header><ul class="rows morelist">${MORE.map(([k, n, g, hint]) => `<li><a class="morerow" href="#/settings/${k}"><span class="mic" aria-hidden="true">${glyph(g)}</span><span class="nm">${esc(n)}</span><span class="hint">${esc(hint(s, on))}</span>${icon('right')}</a></li>`).join('')}</ul></section></div>`;
}

// Set up once and rarely touched: each on a page of its own.
const MORE = [
  ['appearance', 'Appearance', 'palette', () => ({ light: 'Light', dark: 'Dark', auto: 'Auto' })[themePick()]],
  ['regular', 'Regular day', 'sun', () => `${regular.types().length} kinds of day`],
  ['account', 'Account and sync', 'user', (s, on) => (on ? sync.state.user.email : 'Not signed in')],
  ['reminders', 'More reminders', 'bell', () => 'Tefillin and more'],
  ['apple', 'Apple Calendar and Reminders', 'calendar', (s) => (s.remOn ? 'Reminders on' : '')],
  ['email', 'Email to tasks', 'mail', (s) => (s.mailOn ? 'On' : 'Off')],
  ['widget', 'Phone widget', 'smartphone', (s) => (s.widgetOn ? 'On' : 'Off')],
  ['claude', 'Claude', 'sparkles', () => ''],
  ['shortcuts', 'Shortcuts and Siri', 'zap', () => ''],
  ['backup', 'Backup', 'package', () => ''],
  ['about', 'About', 'lightbulb', () => document.querySelector('meta[name=app-version]')?.content || ''],
];

function reminders(s, on, more) {
  const st = notify.status();
  const opt = (v, t, cur) => `<option value="${v}" ${String(cur) === String(v) ? 'selected' : ''}>${t}</option>`;
  const ev = s.remEv ?? R.DEFAULTS.remEv, tk = s.remTask ?? R.DEFAULTS.remTask, dy = s.remDay ?? R.DEFAULTS.remDay;
  const leads = (cur) => opt(-1, 'Off', cur) + R.LEADS.map(([v, n]) => opt(v, n, cur)).join('');
  const msg = !notify.ready() ? 'Reminders are not switched on for this app yet.'
    : !on ? 'Sign in first (Settings > Account and sync). Then your phone and computer can remind you of tasks and events.'
    : st === 'install' ? 'On iPhone, add Daily Planner to your Home Screen first: in Safari tap Share, then <b>Add to Home Screen</b>. Open it from there and come back here.'
    : st === 'unsupported' ? 'This browser cannot show notifications. On iPhone, use the app from your Home Screen (iOS 16.4 or later).'
    : st === 'blocked' ? 'Notifications are blocked for Daily Planner. On iPhone: Settings > Notifications > Planner. On a computer: the site settings in your browser.'
    : st === 'on' ? 'On for this device.'
    : 'Get a notification before events and timed tasks, and a morning note with the day’s to-dos. Turn it on on each device you want them on.';
  let soon = [];
  if (st === 'on') {
    const now = Date.now();
    try { soon = R.due({ recs: Object.values(store.everything()), apple: sync.apple(), tz: Intl.DateTimeFormat().resolvedOptions().timeZone, from: now, to: now + 36 * 3600e3 }).slice(0, 4); } catch { /* none */ }
  }
  const when = (ms) => new Date(ms).toLocaleString('en-US', { weekday: 'short', hour: 'numeric', minute: '2-digit' });
  if (more) {
    return `<section class="card"><div class="pad">
    <label>Tefillin (asks on Today; reminds if not done) <select data-change="remTf">${s.tfOff ? opt('off', 'Off, don’t ask', 'off') : opt('off', 'Off, don’t ask', '')}${[[10, '10 min before sunset'], [15, '15 min before sunset'], [30, '30 min before sunset'], [60, '1 hour before sunset'], [-1, 'Ask, but no reminder']].map(([v, n]) => opt(v, n, s.tfOff ? '' : s.remTf ?? R.DEFAULTS.remTf)).join('')}</select></label>
    <label class="calrow"><span class="nm">Ring for tasks from Apple Reminders<span class="hint">Apple already alerts at their due time. On: this also rings at the time you planned to work on them.</span></span><input type="checkbox" class="switch" data-change="remRemTasks" ${s.remRemTasks !== false ? 'checked' : ''} aria-label="Ring for tasks from Apple Reminders"></label>
    ${!s.loc && !s.tfOff ? '<p class="hint">Set your location (Jewish calendar, in Settings) so the tefillin reminder knows when sunset is.</p>' : ''}
    <p class="hint">Who rings for what: events and timed tasks in Daily Planner ring from here; Apple Calendar events ring from here too (set Apple Calendar’s own alerts to None if you get two); Apple Reminders ring at their due time from Apple.</p>
    ${soon.length ? `<p class="hint"><b>Coming up:</b> ${soon.map((x) => `${esc(when(x.at))} · ${esc(x.title)}`).join('; ')}</p>` : ''}</div></section>`;
  }
  return `<section class="card"><header><h2>Reminders</h2></header><div class="pad"><p>${msg}</p>
    ${notify.ready() && on && ['off', 'on'].includes(st) ? `<div class="links">${st === 'on' ? '<button class="plain" data-act="pushTest">Send a test</button><button class="plain" data-act="pushOff">Turn off here</button>' : '<button class="primary" data-act="pushOn">Turn on reminders</button>'}</div>` : ''}
    <div class="row2"><label>Events <select data-change="remEv">${leads(ev)}</select></label><label>Tasks with a time <select data-change="remTask">${leads(tk)}</select></label></div>
    <label>Morning note (all-day things and to-dos) <select data-change="remDay">${opt('', 'Off', dy)}${['06:00', '06:30', '07:00', '07:30', '08:00', '08:30', '09:00', '10:00'].map((t) => opt(t, D.time(t), dy)).join('')}</select></label>
    <label>Quiet hours (nothing rings) <select data-change="quiet">${[['', 'Off'], ['21:00-07:00', '9 PM – 7 AM'], ['22:00-07:00', '10 PM – 7 AM'], ['22:00-08:00', '10 PM – 8 AM'], ['23:00-07:00', '11 PM – 7 AM'], ['23:00-08:00', '11 PM – 8 AM'], ['00:00-08:00', '12 AM – 8 AM']].map(([v, n]) => opt(v, n, s.quietFrom && s.quietTo ? `${s.quietFrom}-${s.quietTo}` : '')).join('')}</select></label>
    ${s.quietFrom ? `<label class="calrow"><span class="nm">Still ring for events in quiet hours</span><input type="checkbox" class="switch" data-change="quietEvents" ${s.quietEvents ? 'checked' : ''} aria-label="Still ring for events in quiet hours"></label>` : ''}
    <p class="hint">Each task and event can have its own reminder too, in its Reminder setting.</p></div></section>`;
}

// Apple Calendar and Reminders, through the helper on the Mac: how fresh it is, what syncs, and a Refresh.
function appleCard(s, a, on, cals) {
  const info = sync.appleInfo(), fresh = sync.appleFresh(), v2 = !!info?.seen;
  const sw = (name, checked, label, hint = '') => `<label class="calrow"><span class="nm">${label}${hint ? `<span class="hint">${hint}</span>` : ''}</span><input type="checkbox" class="switch" data-change="${name}" ${checked ? 'checked' : ''} aria-label="${label}"></label>`;
  if (!a && !v2) return `<section class="card"><header><h2>Apple Calendar and Reminders</h2></header><div class="pad"><p>${on ? 'Your Apple Calendar events and Reminders can show up here too. Make a key for your Mac, then follow the steps it shows.' : 'Sign in first. Then your Mac can connect Apple Calendar and Reminders.'}</p>${on ? '<div class="links"><button class="plain" data-act="macKey">Make a Mac key</button></div>' : ''}</div></section>`;
  const status = !fresh ? '' : fresh.stale
    ? `<p class="late" role="status">Your Mac last checked in ${esc(ago(fresh.at))}. Changes made in Apple since then are not here yet. They come through once the Mac is awake.</p>`
    : `<p role="status">${fresh.live ? `Mac checked in ${esc(ago(fresh.at))}` : `Calendar updated ${esc(ago(fresh.at))}`}. ${a?.events?.length || 0} events.</p>`;
  const lists = info?.lists || [], picked = Array.isArray(s.remLists) ? s.remLists : lists.map((l) => l.id);
  const rem = !v2 ? '<p class="hint">For Apple Reminders, reinstall the Mac helper (mac/install.sh): the newer helper syncs Reminders both ways and checks in every minute.</p>'
    : `${sw('remOn', s.remOn, 'Sync with Apple Reminders', 'Apple Reminders stays in charge of these tasks. Your planned times and estimates stay here.')}
      ${s.remOn && info.access?.reminders === 'denied' ? '<p class="late">Reminders access is off on the Mac: System Settings > Privacy & Security > Reminders > Daily Planner Calendar.</p>' : ''}
      ${s.remOn && !lists.length && info.access?.reminders !== 'denied' ? '<p class="hint">Waiting for the Mac to list your Reminders lists (click Allow on the Mac if it asks).</p>' : ''}
      ${s.remOn && lists.length ? `<fieldset><legend>Lists to sync</legend>${lists.map((l) => `<label class="calrow"><span class="dot" style="background:${color(l.color)}"></span><span class="nm" dir="auto">${esc(l.title)}</span><input type="checkbox" class="switch" data-change="remList" value="${esc(l.id)}" ${picked.includes(l.id) ? 'checked' : ''} aria-label="Sync ${esc(l.title)}"></label>`).join('')}</fieldset>
        <label>New tasks go to <select data-change="remDefault"><option value="">Daily Planner only</option>${lists.filter((l) => picked.includes(l.id)).map((l) => `<option value="${esc(l.id)}" ${s.remDefault === l.id ? 'selected' : ''}>${esc(l.title)} (Reminders)</option>`).join('')}</select></label>` : ''}
      ${sw('focusOn', s.focusOn, 'Focus Blocks calendar', 'Work sessions you schedule here can go on a Focus Blocks calendar in Apple Calendar. Only events Daily Planner made are ever changed.')}
      ${(info.notes || []).length ? `<p class="hint"><b>Held back:</b> ${info.notes.map(esc).join('; ')}</p>` : ''}
      ${(info.errors || []).map((e) => `<p class="late">${esc(e)}</p>`).join('')}`;
  return `<section class="card"><header><h2>Apple Calendar and Reminders</h2>${v2 && on ? '<button class="plain" data-act="appleRefresh">Refresh</button>' : ''}</header><div class="pad">${status}
    ${cals.map(([c, k]) => `<label class="calrow"><span class="dot" style="background:${color(k)}"></span><span class="nm" dir="auto">${esc(c)}</span><input type="checkbox" class="switch" data-change="cal" value="${esc(c)}" ${s.hideCals.includes(c) ? '' : 'checked'} aria-label="Show ${esc(c)}"></label>`).join('')}
    ${v2 && (info.cals || []).length ? `<label>Put Daily Planner events in Apple Calendar <select data-change="acalAuto"><option value="">No, only ones I choose</option>${info.cals.map((c) => `<option value="${esc(c.id)}" ${s.acalAuto === c.id ? 'selected' : ''}>${esc(c.title)}</option>`).join('')}</select></label><p class="hint">New one-time events go there by themselves, and switching this on adds your upcoming ones too. Repeating and multi-day events stay here.</p>` : ''}
    ${sw('remApple', s.remApple, 'Remind me about Apple Calendar events too', 'Off by default, since Apple Calendar already alerts you.')}
    ${rem}
    ${on ? `<div class="links"><button class="plain" data-act="macKey">Make a new Mac key</button></div>` : ''}</div></section>`;
}

// Links for the Shortcuts app and Siri: an Open URLs action with one of these does that thing in the planner.
function shortcutsCard(s, on) {
  const base = location.origin + location.pathname;
  const links = [['Add something (asks what)', '#/add'], ['Add, filled in', '#/add?text=Call%20mom%20tomorrow%206pm'], ['Add a task with a time', '#/add?kind=task&text=Call%20mom&time=6pm'], ['Replan the rest of today', '#/replan'], ['Open Today', '#/now']];
  return `<section class="card"><header><h2>Shortcuts and Siri</h2></header><div class="pad">
    <p><b>Hey Siri, planner task</b>: Siri asks “What task?”, then “What time?” (say 3pm, or no), saves it and tells you, without opening the app. ${s.siriOn ? 'It is set up. Setting it up again makes a new key and the old shortcut stops working (do that if a phone is lost or the shortcut was shared).' : ''}</p>
    ${on ? `<button class="plain" data-act="siriSetup">${s.siriOn ? 'Set up Siri again' : 'Set up Siri'}</button>` : '<p class="hint">Sign in with Google first (Account and sync).</p>'}
    <p class="hint">Or <a href="shortcuts/Add-a-task.shortcut" download="Add a task.shortcut" target="_blank" rel="noopener">a shortcut that opens the Add box</a> filled in instead, so you can check it before saving.</p>
    <p>In the Shortcuts app, make a shortcut with <b>Open URLs</b> and one of these. Name it (say, “Plan my day”) and Siri runs it. Nothing is saved without you tapping Add or Apply.</p>
    <ul class="links col">${links.map(([n, h]) => `<li><span>${esc(n)}</span> <button class="plain" data-copylink="${esc(base + h)}">Copy link</button></li>`).join('')}</ul>
    <p class="hint">Use a Text action with “Ask Each Time” and the add link to dictate: <code>${esc(base)}#/add?text=</code> then the text, and add <code>&amp;time=</code> with a second Ask for Input for a time. A task’s own link (#/task/… and #/focus/…) opens it or starts focus on it; the phone widget uses these.</p></div></section>`;
}
