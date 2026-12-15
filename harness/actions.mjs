// THE registry of everything a harness scenario can do or check. Single source of truth: the runner, the
// `--list` command and docs/HARNESS-ACTIONS.md (made by `npm run harness:docs`) all come from this list.
//
// Conventions (see docs/HARNESS.md):
// - Name actions after what a PERSON does or sees ("tap", "quickAdd", "see"), never after code internals.
// - Prefer driving the real UI (taps, typing, swipes). Reading saved data is allowed only in checks ("record").
// - Each entry: { does, params: {name: 'description'}, check?: true, run: async (dev, args, h) => message? }.
//   Throw an Error to fail the step; return a short string to say what happened.
// - Real Safari (device "realsafari", WebDriver) runs an action's `wd(dev, args)` instead of `run`; `wd: 'same'`
//   means run() already works there (it only uses dev.evaluate). Actions without wd are skipped on real Safari.
import { drag, shot } from './lib.mjs';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const isTouch = (dev) => dev.device.touch !== 'none';

// Finds one visible element by what a person would point at: its text, its accessible label, or (last resort) a CSS selector.
function find(dev, a) {
  const p = dev.page;
  let loc;
  if (a.selector) loc = p.locator(a.selector);
  else if (a.label) loc = p.getByLabel(a.label, { exact: !!a.exact }).or(p.getByRole('button', { name: a.label, exact: !!a.exact })).or(p.getByRole('link', { name: a.label, exact: !!a.exact }));
  else if (a.text) loc = p.getByText(a.text, { exact: !!a.exact });
  else throw new Error('Say which element: text, label or selector.');
  loc = loc.locator('visible=true');
  return a.nth != null ? loc.nth(a.nth) : loc.first();
}
async function press(dev, loc) {
  await loc.scrollIntoViewIfNeeded({ timeout: 5000 });
  if (isTouch(dev)) await loc.tap({ timeout: 5000 }); else await loc.click({ timeout: 5000 });
}
const settle = (dev, ms = 350) => (dev.clock ? dev.page.clock.runFor(ms) : wait(ms));
const records = (dev) => dev.evaluate(() => JSON.parse(localStorage.getItem('planner.data') || '{"recs":{}}').recs);
// A wanted value: plain values must be equal; '~text' means the field contains text; '@set' means any non-empty
// value (e.g. done), '@unset' means null/missing.
const same = (have, want) => (want === '@set' ? have != null && have !== '' && have !== false : want === '@unset' ? have == null
  : typeof want === 'string' && want.startsWith('~') && typeof have === 'string' ? have.includes(want.slice(1)) : JSON.stringify(have) === JSON.stringify(want));
const matches = (r, where) => Object.entries(where).every(([k, v]) => same(r[k], v));

export const ACTIONS = {
  // ---------- getting around ----------
  open: {
    does: 'Open the app at a route, like typing the address or tapping a link from outside (a full page load).',
    params: { route: "hash route, e.g. '#/tasks' (default '#/today'). See ROUTES in harness/lib.mjs" },
    run: async (dev, a) => { await dev.page.goto(dev.base + (a.route || '#/today')); await dev.page.waitForSelector('#main *', { timeout: 10000 }); await settle(dev, 500); return dev.page.url(); },
  },
  link: {
    does: 'Open a deep link the way an iOS Shortcut, Siri or the widget does (a full page load of the app with that hash).',
    params: { link: "the part after the address, e.g. '#/add?kind=task&text=Call%20mom&time=3pm'" },
    run: async (dev, a) => { await dev.page.goto(dev.base + a.link); await dev.page.waitForSelector('#main *', { timeout: 10000 }); await settle(dev, 600); return dev.page.url(); },
  },
  tab: {
    does: 'Tap a tab in the bottom bar.',
    params: { name: 'Today | Tasks | Calendar | Notes | More' },
    run: async (dev, a) => { await press(dev, dev.page.locator('#nav a', { hasText: a.name }).first()); await settle(dev, 500); return dev.page.url(); },
  },
  menu: {
    does: 'Open the ☰ menu (top left) and tap an item in it.',
    params: { item: 'Today | Tasks | Calendar | Projects | Lists | Notes | Journal | Zmanim | Settings' },
    run: async (dev, a) => {
      await press(dev, dev.page.locator('#menubtn')); await dev.page.waitForSelector('#drawer.open');
      await press(dev, dev.page.locator('#drawer a', { hasText: a.item }).first()); await settle(dev, 500); return dev.page.url();
    },
  },
  edgeSwipe: {
    does: 'Swipe in from the left edge of the screen (opens the menu on a phone).',
    params: { distance: 'pixels to drag (default 230)' },
    run: async (dev, a) => { const h = dev.page.viewportSize().height; await drag(dev, 4, h / 2, 4 + (a.distance || 230), h / 2 + 4, 300); await settle(dev, 450); return 'menu ' + ((await dev.page.evaluate(() => document.querySelector('#drawer').classList.contains('open'))) ? 'open' : 'closed'); },
  },
  back: { does: 'Go back, like the browser back gesture.', params: {}, run: async (dev) => { await dev.page.goBack(); await settle(dev, 400); return dev.page.url(); } },
  reload: { does: 'Reload the page (like reopening the app).', params: {}, run: async (dev) => { await dev.page.reload(); await dev.page.waitForSelector('#main *', { timeout: 10000 }); await settle(dev, 500); } },
  scroll: {
    does: 'Scroll until some text is on screen, or to a vertical position.',
    params: { text: 'text to bring into view', y: 'or: pixels from the top' },
    run: async (dev, a) => { if (a.text) await find(dev, a).scrollIntoViewIfNeeded(); else await dev.page.evaluate((y) => scrollTo(0, y), a.y || 0); await settle(dev, 200); },
  },

  // ---------- doing things ----------
  tap: {
    does: 'Tap (or click, on the Mac device) something on screen.',
    params: { text: 'visible text to tap', label: 'or: its accessible name (aria-label / button name)', selector: 'or (last resort): a CSS selector', exact: 'true for an exact text match', nth: 'which match, from 0 (default the first visible)' },
    run: async (dev, a) => { await press(dev, find(dev, a)); await settle(dev); },
  },
  type: {
    does: 'Type into a text field (it is focused first; existing text is replaced).',
    params: { into: 'the field: its label, placeholder or a CSS selector', text: 'what to type', enter: 'true to press Return after' },
    run: async (dev, a) => {
      const p = dev.page;
      let loc = p.getByLabel(a.into).or(p.getByPlaceholder(a.into)).locator('visible=true').first();
      if (!(await loc.count())) loc = p.locator(a.into).locator('visible=true').first();
      await loc.fill(a.text, { timeout: 5000 });
      if (a.enter) await loc.press('Enter');
      await settle(dev);
    },
  },
  key: { does: 'Press a key on the keyboard (Mac device), e.g. "n" to add, "Escape".', params: { key: 'Playwright key name' }, run: async (dev, a) => { await dev.page.keyboard.press(a.key); await settle(dev); } },
  quickAdd: {
    does: 'Add something the everyday way: tap an Add button on Today, type into the Add box, optionally pick Task/Event/Note, tap Add.',
    params: { text: "what to type, e.g. 'Dentist tomorrow 3pm'", kind: 'task | event | note (optional)', submit: 'false to leave the sheet open (to check the preview)' },
    run: async (dev, a) => {
      const p = dev.page;
      if (!/#\/today/.test(p.url()) && !p.url().endsWith('/')) { await p.goto(dev.base + '#/today'); await p.waitForSelector('#main *'); }
      // Like a person: the plain task "Add" button if Today shows one, else whatever add button is on screen (on an
      // empty day that is the "Now · free, tap to add" card, which also fills in the current time).
      const plain = p.locator('#main [data-act=quickAdd][data-kind=task]:not([data-time])').locator('visible=true');
      await press(dev, (await plain.count()) ? plain.first() : p.locator('#main [data-act=quickAdd]').locator('visible=true').first());
      await p.waitForSelector('#qa'); await p.fill('#qa', a.text);
      if (a.kind) await press(dev, p.locator(`#sheet [data-kind=${a.kind}]`));
      const preview = (await p.locator('#sheet .preview').textContent().catch(() => '')) || '';
      if (a.submit !== false) { await press(dev, p.locator('#sheet .primary')); await settle(dev, 500); }
      return 'preview: ' + preview.trim();
    },
  },
  tick: {
    does: 'Tick a task done (taps its round checkbox).',
    params: { title: 'the task title as shown' },
    run: async (dev, a) => { await press(dev, dev.page.getByRole('checkbox', { name: a.title, exact: true }).locator('visible=true').first()); await settle(dev, 500); },
  },
  swipeRow: {
    does: 'Swipe a task row sideways with a finger (right = done, left = move).',
    params: { title: 'the task title as shown', direction: 'right | left', distance: 'pixels (default 160)' },
    run: async (dev, a) => {
      const row = dev.page.locator('li.task', { hasText: a.title }).locator('visible=true').first();
      await row.scrollIntoViewIfNeeded(); const b = await row.boundingBox();
      if (!b) throw new Error(`No visible row "${a.title}"`);
      const dx = (a.direction === 'left' ? -1 : 1) * (a.distance || 160), x = b.x + b.width / 2, y = b.y + b.height / 2;
      await drag(dev, x, y, x + dx, y + 2, 250, 10); await settle(dev, 500);
    },
  },
  offline: {
    does: 'Turn the network off or back on (airplane mode).',
    params: { on: 'true = offline, false = back online (default true)' },
    run: async (dev, a) => { await dev.ctx.setOffline(a.on !== false); await settle(dev, 200); },
  },
  wait: {
    does: 'Wait some time, or until some text shows up. With a scenario "clock", time passes on the fake clock.',
    params: { ms: 'milliseconds', for: 'or: text to wait for (up to 10 s)' },
    run: async (dev, a) => { if (a.for) await dev.page.getByText(a.for).locator('visible=true').first().waitFor({ timeout: 10000 }); else await settle(dev, a.ms || 500); },
  },
  advance: {
    does: 'Move the clock forward (needs "clock" in the scenario): e.g. to cross midnight or finish a focus timer.',
    params: { minutes: 'how far to move' },
    run: async (dev, a) => { if (!dev.clock) throw new Error('advance needs a "clock" time in the scenario'); await dev.page.clock.fastForward(a.minutes * 60000); await dev.page.clock.runFor(1000); },
  },
  screenshot: { does: 'Save a screenshot now (every run also saves one at the end and at any failure).', params: { name: 'a short label' }, run: async (dev, a) => shot(dev, a.name || 'shot') },

  // ---------- checks ----------
  see: {
    check: true, does: 'Check some text is visible on screen (including an open sheet or toast).',
    params: { text: 'the text', exact: 'true for exact match' },
    run: async (dev, a) => { await dev.page.getByText(a.text, { exact: !!a.exact }).locator('visible=true').first().waitFor({ timeout: a.timeout || 4000 }); },
  },
  notSee: {
    check: true, does: 'Check some text is NOT visible on screen.',
    params: { text: 'the text', exact: 'true for exact match' },
    run: async (dev, a) => { await settle(dev, 200); const n = await dev.page.getByText(a.text, { exact: !!a.exact }).locator('visible=true').count(); if (n) throw new Error(`"${a.text}" is visible (${n}×)`); },
  },
  value: {
    check: true, does: 'Check what is typed in a field.',
    params: { into: 'label, placeholder or CSS selector', equals: 'expected text' },
    run: async (dev, a) => {
      const p = dev.page; let loc = p.getByLabel(a.into).or(p.getByPlaceholder(a.into)).locator('visible=true').first();
      if (!(await loc.count())) loc = p.locator(a.into).first();
      const v = await loc.inputValue(); if (v !== a.equals) throw new Error(`field has "${v}", expected "${a.equals}"`); return v;
    },
  },
  route: {
    check: true, does: 'Check which screen is open (the hash in the address).',
    params: { is: "expected hash or its start, e.g. '#/tasks'" },
    run: async (dev, a) => { const h = await dev.evaluate(() => location.hash); if (!h.startsWith(a.is)) throw new Error(`on ${h}, expected ${a.is}`); return h; },
  },
  record: {
    check: true, does: 'Check what was really saved on the device (the records in localStorage), e.g. a task with its parsed date and time.',
    params: { where: "fields that pick the record, e.g. {k:'task', title:'Call mom'}; a string starting with ~ means 'contains'", has: 'fields it must have, e.g. {time:"15:00", kind:"day"}; "@today"/"@tomorrow" for dates, "@set"/"@unset" for any value/none, "~x" for contains', count: 'or: how many records must match (0 = none)' },
    run: async (dev, a) => {
      const today = await dev.evaluate(() => { const d = new Date(); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); });
      const tomorrow = await dev.evaluate(() => { const d = new Date(Date.now() + 864e5); return new Date(d - d.getTimezoneOffset() * 6e4).toISOString().slice(0, 10); });
      const fix = (o) => Object.fromEntries(Object.entries(o || {}).map(([k, v]) => [k, v === '@today' ? today : v === '@tomorrow' ? tomorrow : v]));
      const all = Object.values(await records(dev)).filter((r) => !r.del && matches(r, fix(a.where)));
      if (a.count != null) { if (all.length !== a.count) throw new Error(`${all.length} records match, expected ${a.count}`); return `${all.length} match`; }
      if (!all.length) throw new Error(`no record matches ${JSON.stringify(a.where)}`);
      const r = all[all.length - 1], want = fix(a.has);
      const bad = Object.entries(want).filter(([k, v]) => !same(r[k], v));
      if (bad.length) throw new Error('record differs: ' + bad.map(([k, v]) => `${k} is ${JSON.stringify(r[k])}, expected ${JSON.stringify(v)}`).join('; '));
      return JSON.stringify(Object.fromEntries(Object.entries(r).filter(([k]) => !['u', 'made'].includes(k)))).slice(0, 300);
    },
  },
  noErrors: {
    check: true, does: 'Check no JavaScript errors happened so far on this device (every run also checks this at the end).',
    params: {},
    run: async (dev) => { if (dev.errors.length) throw new Error(dev.errors.slice(0, 5).join(' | ')); },
  },
  noOverflow: {
    check: true, does: 'Check nothing sticks out sideways (no horizontal scrolling at phone width).',
    params: {},
    run: async (dev) => {
      const w = await dev.evaluate(() => [document.documentElement.scrollWidth, innerWidth, [...document.querySelectorAll('#main *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.right > innerWidth + 1; }).slice(0, 3).map((e) => e.tagName + '.' + e.className).join(', ')]);
      if (w[0] > w[1] + 1) throw new Error(`page is ${w[0]}px wide on a ${w[1]}px screen: ${w[2]}`);
    },
  },
  menuOpen: {
    check: true, does: 'Check whether the ☰ menu is open.',
    params: { is: 'true (default) or false' },
    run: async (dev, a) => { const o = await dev.evaluate(() => document.querySelector('#drawer').classList.contains('open')); if (o !== (a.is !== false)) throw new Error(`menu is ${o ? 'open' : 'closed'}`); },
  },
};

// ---------- real Safari (WebDriver) versions ----------
const wdSettle = (ms = 400) => wait(ms);
async function wdTap(dev, a) { const el = await dev.wd.waitFind(a); if (!el) throw new Error('nothing visible matches ' + JSON.stringify(a)); await dev.wd.exec('arguments[0].scrollIntoView({block:"center"})', [el]); await dev.wd.click(el); await wdSettle(); }
async function wdField(dev, into) { return (await dev.wd.waitFind({ label: into }, 1500)) || (await dev.wd.waitFind({ selector: into }, 3000)); }
const WD = {
  open: async (dev, a) => { await dev.wd.go(dev.base + (a.route || '#/today')); await wdSettle(800); },
  link: async (dev, a) => { await dev.wd.go(dev.base + a.link); await wdSettle(900); },
  reload: async (dev) => { await dev.wd.exec('location.reload()'); await wdSettle(1000); },
  tab: (dev, a) => wdTap(dev, { selector: `#nav a[data-tab=${a.name.toLowerCase()}]` }),
  tap: (dev, a) => wdTap(dev, a),
  type: async (dev, a) => { const el = await wdField(dev, a.into); if (!el) throw new Error('no field ' + a.into); await dev.wd.clear(el); await dev.wd.keys(el, a.text + (a.enter ? '\uE007' : '')); await wdSettle(); },
  wait: async (dev, a) => { if (a.for) { if (!(await dev.wd.waitFind({ text: a.for }, 10000))) throw new Error('never saw ' + a.for); } else await wait(a.ms || 500); },
  screenshot: (dev, a) => dev.shot(a.name || 'shot'),
  quickAdd: async (dev, a) => {
    if (!/#\/today/.test(await dev.evaluate(() => location.hash))) await WD.open(dev, {});
    const plain = await dev.wd.find({ selector: '#main [data-act=quickAdd][data-kind=task]:not([data-time])' });
    await wdTap(dev, plain ? { selector: '#main [data-act=quickAdd][data-kind=task]:not([data-time])' } : { selector: '#main [data-act=quickAdd]' });
    const qa = await dev.wd.waitFind({ selector: '#qa' }); await dev.wd.keys(qa, a.text); await wdSettle(250);
    if (a.kind) await wdTap(dev, { selector: `#sheet [data-kind=${a.kind}]` });
    const preview = await dev.evaluate(() => document.querySelector('#sheet .preview')?.textContent || '');
    if (a.submit !== false) { await wdTap(dev, { selector: '#sheet .primary' }); await wdSettle(500); }
    return 'preview: ' + preview.trim();
  },
  tick: async (dev, a) => { await wdTap(dev, { selector: `[role=checkbox][aria-label="${a.title.replace(/"/g, '\\"')}"]` }); await wdSettle(500); },
  see: async (dev, a) => { if (!(await dev.wd.waitFind({ text: a.text, exact: a.exact }, a.timeout || 4000))) throw new Error(`"${a.text}" is not visible`); },
  notSee: async (dev, a) => { await wdSettle(200); if (await dev.wd.find({ text: a.text, exact: a.exact })) throw new Error(`"${a.text}" is visible`); },
  value: async (dev, a) => { const el = await wdField(dev, a.into); const v = await dev.wd.exec('return arguments[0].value', [el]); if (v !== a.equals) throw new Error(`field has "${v}", expected "${a.equals}"`); return v; },
  route: 'same', record: 'same', noOverflow: 'same', menuOpen: 'same', // noErrors: WebDriver can't see page errors, so it is skipped there
};
WD.menu = async (dev, a) => { await wdTap(dev, { selector: '#menubtn' }); await wait(400); const el = await dev.wd.exec('return [...document.querySelectorAll("#drawer a")].find((x) => x.textContent.trim().includes(arguments[0])) || null', [a.item]); if (!el) throw new Error('no menu item ' + a.item); await dev.wd.click(el); await wdSettle(600); };
for (const [k, f] of Object.entries(WD)) ACTIONS[k].wd = f === 'same' ? ACTIONS[k].run : f;

// Checks the shape of a scenario step before anything runs, so a typo fails fast with a useful message.
export function checkStep(step, i) {
  const name = step.do || step.check;
  if (!name) return `step ${i + 1}: needs "do" (an action) or "check"`;
  const a = ACTIONS[name];
  if (!a) return `step ${i + 1}: unknown "${name}". Run \`npm run harness -- --list\` for the list.`;
  if (step.check && !a.check) return `step ${i + 1}: "${name}" is an action; use "do"`;
  const extra = Object.keys(step).filter((k) => !['do', 'check', 'only', 'note', 'timeout', 'shot'].includes(k) && !(k in a.params));
  if (extra.length) return `step ${i + 1} (${name}): unknown parameter(s) ${extra.join(', ')}. Known: ${Object.keys(a.params).join(', ') || 'none'}`;
  return null;
}
