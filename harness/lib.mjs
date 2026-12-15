// Shared plumbing for the test harness: the local server, the devices, the safety guard and the run report.
// The list of things a test can DO lives in actions.mjs (the single source of truth); this file only runs them.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pw from 'playwright';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const LIVE = 'https://yaksbbgtr.github.io/daily-planner/';

// Every screen a person can reach. Kept here for the harness (the app itself defines screens in several places,
// see docs/CODEBASE-REVIEW.md 12.5); update it when a screen is added or removed.
export const ROUTES = ['#/today', '#/today/zmanim', '#/tasks', '#/tasks/projects', '#/calendar', '#/lists', '#/notes',
  '#/notes/journal', '#/more', '#/settings', '#/settings/account', '#/settings/reminders', '#/settings/apple',
  '#/settings/email', '#/settings/widget', '#/settings/claude', '#/settings/shortcuts', '#/settings/backup', '#/settings/about'];

// The devices a scenario can run on. "phone" is the main one: an iPhone-sized Chrome with real touch.
export const DEVICES = {
  phone: { engine: 'chromium', profile: 'iPhone 15', touch: 'cdp', about: 'iPhone 15 size, Chromium, real touch events (swipes work)' },
  safari: { engine: 'webkit', profile: 'iPhone 15', touch: 'tap', about: 'iPhone 15 size, WebKit (Safari engine); taps work, swipes fall back to mouse drags' },
  mac: { engine: 'chromium', viewport: { width: 1280, height: 860 }, touch: 'none', about: 'Mac window, Chromium, mouse and keyboard' },
  realsafari: { engine: 'safaridriver', touch: 'none', about: 'the real Safari app on this Mac (WebDriver; needs Safari > Develop > Allow Remote Automation). No request blocking or fake clock: local runs only, sync is off' },
};

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };
// Serves the repo the way GitHub Pages does (no build step), on 127.0.0.1 so service workers are allowed.
// Sync is switched off for every local run by serving js/config.js with CLOUD = null (so even a real Safari, where
// requests can't be intercepted, can never reach the owner's Supabase).
export const LOCAL_CONFIG = "export const CLOUD = null; export const PUSH = '';";
export function serve({ localConfig = true } = {}) {
  const srv = http.createServer((q, r) => {
    if (localConfig && q.url.split('?')[0] === '/js/config.js') { r.writeHead(200, { 'content-type': 'text/javascript', 'cache-control': 'no-store' }); return r.end(LOCAL_CONFIG); }
    let p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]));
    if (!p.startsWith(ROOT)) { r.writeHead(403); return r.end(); }
    if (p.endsWith('/')) p += 'index.html';
    fs.readFile(p, (e, b) => {
      if (e) { r.writeHead(404); return r.end(); }
      r.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream', 'cache-control': 'no-cache' });
      r.end(b);
    });
  });
  return new Promise((ok) => srv.listen(0, '127.0.0.1', () => ok({ url: `http://127.0.0.1:${srv.address().port}/`, close: () => srv.close() })));
}

// Fills in the fields every record has, so scenarios can seed short records like {k:'task', title:'Pay rent'}.
export function seedRecords(list = []) {
  const recs = {};
  list.forEach((r, i) => {
    const id = r.id || `seed${i}`;
    const base = { id, u: 1, made: i };
    if (r.k === 'task') Object.assign(base, { done: null, tags: [], date: null });
    recs[id] = { ...base, ...r, id };
  });
  return recs;
}

// One device = one fresh browser context (no shared cookies, storage or caches with anything else, ever).
// Safety: every request that leaves the page's own site is blocked and written down, so a run can never reach the
// owner's Supabase account, Google or Claude. Local runs also switch sync off (js/config.js -> CLOUD = null).
export async function openDevice(name, { base, local, scenario = {}, out, cloud = null }) {
  const d = DEVICES[name];
  if (!d) throw new Error(`Unknown device "${name}". Devices: ${Object.keys(DEVICES).join(', ')}`);
  if (d.engine === 'safaridriver') {
    if (!local) throw new Error('realsafari runs only against this checkout (no --live): WebDriver cannot block outside requests');
    const { openSafari } = await import('./webdriver.mjs');
    return openSafari(name, d, { base, scenario, out, seed: scenario.seed ? seedRecords(scenario.seed) : null });
  }
  const browser = await pw[d.engine].launch();
  const opts = d.profile ? { ...pw.devices[d.profile] } : { viewport: d.viewport };
  if (d.engine === 'webkit' && opts.defaultBrowserType) delete opts.defaultBrowserType;
  const ctx = await browser.newContext({
    ...opts,
    timezoneId: scenario.timezone || 'America/New_York',
    colorScheme: scenario.colorScheme || 'light',
    serviceWorkers: scenario.serviceWorker ? 'allow' : 'block',
  });
  const origin = new URL(base).origin;
  const blocked = [];
  await ctx.route('**/*', (r) => {
    const u = r.request().url();
    if (u.startsWith(origin) || u.startsWith('data:') || u.startsWith('blob:')) return r.fallback();
    // Cloud runs (test account only) may reach the Supabase project, but never Claude or push sending.
    if (cloud && u.startsWith(cloud.origin) && !/\/functions\/v1\/(ai|remind)\b/.test(u)) return r.fallback();
    blocked.push(u); return r.abort();
  });
  if (cloud) await ctx.addInitScript((sess) => { if (!localStorage.getItem('planner.auth')) localStorage.setItem('planner.auth', JSON.stringify(sess)); }, cloud.session);
  if (local) await ctx.route('**/js/config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: "export const CLOUD = null; export const PUSH = '';" }));
  if (scenario.seed) await ctx.addInitScript((recs) => { if (!localStorage.getItem('planner.data')) localStorage.setItem('planner.data', JSON.stringify({ v: 1, recs })); }, seedRecords(scenario.seed));
  if (scenario.unfold !== false) await ctx.addInitScript(() => { if (!localStorage.getItem('planner.folds')) localStorage.setItem('planner.folds', JSON.stringify(['f-late', 'f-check', 'f-habits', 'f-journal'])); });
  if (scenario.storage) await ctx.addInitScript((s) => { for (const [k, v] of Object.entries(s)) if (localStorage.getItem(k) == null) localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); }, scenario.storage);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('page error: ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource|net::ERR_FAILED/.test(m.text())) errors.push('console: ' + m.text()); });
  if (scenario.clock) await page.clock.install({ time: new Date(scenario.clock) });
  const cdp = d.touch === 'cdp' ? await ctx.newCDPSession(page) : null;
  return { name, device: d, browser, ctx, page, cdp, base, errors, blocked, out, shots: [], clock: !!scenario.clock,
    evaluate: (fn, arg) => page.evaluate(fn, arg), close: () => browser.close() };
}

// A finger drag from (x0,y0) to (x1,y1) over ms milliseconds. Real touch events on "phone", a mouse drag elsewhere
// (the app listens to pointer events, so a mouse drag is the closest WebKit and desktop can get).
export async function drag(dev, x0, y0, x1, y1, ms = 300, steps = 12) {
  const wait = (t) => new Promise((r) => setTimeout(r, t));
  if (dev.cdp) {
    const t = (type, x, y) => dev.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
    await t('touchStart', x0, y0);
    for (let i = 1; i <= steps; i++) { await wait(ms / steps); await t('touchMove', x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps); }
    await t('touchEnd');
  } else {
    const m = dev.page.mouse;
    await m.move(x0, y0); await m.down();
    for (let i = 1; i <= steps; i++) { await wait(ms / steps); await m.move(x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps); }
    await m.up();
  }
}

export async function shot(dev, label) {
  if (dev.wd) return dev.shot(label);
  const file = path.join(dev.out, `${dev.label || dev.name}-${String(dev.shots.length + 1).padStart(2, '0')}-${label.replace(/[^a-z0-9]+/gi, '-').slice(0, 40)}.png`);
  await dev.page.screenshot({ path: file }).catch(() => {});
  dev.shots.push(file);
  return file;
}

export function stamp() { return new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19); }
