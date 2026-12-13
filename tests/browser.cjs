// End-to-end check in Chromium with a fake GitHub. Usage: node tests/browser.cjs <playwright path> <screenshot dir>
const { chromium } = require(process.argv[2]);
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
const shots = process.argv[3];
const root = path.join(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json' };
const srv = http.createServer((q, r) => {
  let p = path.join(root, decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html'));
  if (!p.startsWith(root) || !fs.existsSync(p)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'text/plain' }); r.end(fs.readFileSync(p));
});
(async () => {
  await new Promise((f) => srv.listen(0, f));
  const url = `http://localhost:${srv.address().port}/`;
  const b = await chromium.launch();
  const errors = [];
  const { makeDb, user, as } = await import('./db.js');
  const db = await makeDb();
  const me = await user(db, 'me@example.com');
  const pages = [];
  // Runs what the fake client asks, the way the Supabase API would, then tells the other devices like Realtime does.
  async function pg(u, op) {
    try {
      let rows;
      if (op.kind === 'rpc') rows = (await as(db, u, `select ${op.fn === 'push' ? 'push($1::jsonb)' : 'x'}`, [JSON.stringify(op.args.rows)])).rows;
      else if (op.kind === 'insert' && ['mail_keys', 'widget_keys'].includes(op.table)) rows = (await as(db, u, 'insert into ' + op.table + ' (user_id, key_hash) values ($1, $2)', [op.row.user_id, op.row.key_hash])).rows;
      else if (op.kind === 'upsert') rows = (await as(db, u, 'insert into feed_keys (user_id, key_hash) values ($1, $2) on conflict (user_id) do update set key_hash = excluded.key_hash', [op.row.user_id, op.row.key_hash])).rows;
      else if (op.table === 'records') rows = (await as(db, u, 'select body, sv from records where sv > $1 order by sv limit $2', [op.filters[0][2], op.limit])).rows;
      else if (op.table === 'apple') { rows = (await as(db, u, 'select data, updated::text from apple')).rows; return { data: rows[0] || null, error: null }; }
      if (op.kind !== 'select') setTimeout(live, 50);
      return { data: rows, error: null };
    } catch (e) { return { data: null, error: { message: e.message } }; }
  }
  const live = () => pages.forEach((p) => p.evaluate(() => window.__live?.()).catch(() => {}));
  async function device(opts) {
    const c = await b.newContext({ timezoneId: 'America/New_York', serviceWorkers: 'block', ...opts });
    const p = await c.newPage();
    await p.clock.install({ time: new Date('2026-11-27T13:20:00-05:00') });
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('console', (m) => m.type() === 'error' && !/Failed to load resource/.test(m.text()) && errors.push(m.text()));
    await c.route('**/vendor/supabase.js', (r) => r.fulfill({ contentType: 'text/javascript', body: fs.readFileSync(path.join(__dirname, 'fake-supabase.js'), 'utf8') }));
    await c.route('**/js/config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: "export const CLOUD = { url: 'https://test.supabase.co', key: 'test' };" }));
    await c.exposeBinding('__pg', (src, u, op) => pg(u, op));
    await c.addInitScript((u) => localStorage.setItem('fake.account', JSON.stringify(u)), me);
    // Today's extra sections start folded; these tests use them, so they start unfolded (folding is tested below).
    if (!opts.folded) await c.addInitScript(() => { if (!localStorage.getItem('planner.folds')) localStorage.setItem('planner.folds', JSON.stringify(['f-late', 'f-check', 'f-habits', 'f-journal'])); });
    pages.push(p);
    await p.goto(url);
    return p;
  }
  const add = async (p, text, kind) => {
    await p.evaluate(() => import('./js/editors.js').then((m) => m.quickAdd({}))); await p.waitForSelector('#qa'); await p.fill('#qa', text);
    if (kind) await p.click(`[data-kind=${kind}] >> nth=-1`);
    await p.click('#sheet .primary');
  };
  // A fresh device: Today's extras start folded, and stay open once opened, after a reload too.
  const fresh = await device({ folded: true });
  await fresh.waitForSelector('#f-habits');
  assert.equal(await fresh.evaluate(() => [...document.querySelectorAll('details.fold')].some((d) => d.open)), false, 'folded at first');
  await fresh.click('#f-habits > summary'); await fresh.waitForFunction(() => localStorage.getItem('planner.folds')?.includes('f-habits'));
  await fresh.reload(); await fresh.waitForSelector('#f-habits');
  assert.equal(await fresh.evaluate(() => document.querySelector('#f-habits').open), true, 'remembered');
  // Three tabs: Today, Plan and More, and Plan returns to whichever of its screens was open.
  assert.deepEqual(await fresh.locator('#nav a span').allTextContents(), ['Today', 'Plan', 'More']);
  await fresh.click('#nav a[data-tab=plan]'); await fresh.waitForSelector('.planswitch');
  await fresh.click('.planswitch a[href="#/calendar"]'); await fresh.waitForSelector('.calhead');
  await fresh.click('#nav a[data-tab=more]'); await fresh.waitForSelector('.moregrid');
  await fresh.click('#nav a[data-tab=plan]'); await fresh.waitForSelector('.calhead');
  // data saved under the old name carries over
  const old = await device({});
  await old.evaluate(() => { localStorage.clear(); localStorage.setItem('luach.data', JSON.stringify({ v: 1, recs: { x: { id: 'x', k: 'task', u: 1, title: 'Old task', date: null, done: null } } })); });
  await old.reload(); await old.evaluate(() => { location.hash = '#/tasks'; });
  assert.match(await old.textContent('main'), /Old task/);
  await old.evaluate(() => localStorage.clear()); await old.close();
  const mac = await device({ viewport: { width: 1280, height: 860 } });
  await mac.waitForSelector('.nudge');
  await mac.evaluate(() => { location.hash = '#/settings'; });
  await mac.selectOption('[data-change=city]', 'New York');
  await mac.evaluate(() => { location.hash = '#/today'; });
  await mac.waitForSelector('.glancecard.sun');
  await add(mac, 'Dentist 3-4pm');
  await add(mac, 'Parent meeting sunday 8pm');
  await add(mac, 'Pay electric bill #home !');
  await add(mac, 'Buy challah today');
  await add(mac, 'Trash every mon and thu');
  await add(mac, '<img src=x onerror=alert(1)> today');
  assert.equal(await mac.locator('.timeline .block').count(), 1);
  // Top 3 holds today's two tasks and the starred one (the rest of today's tasks would sit under Also today).
  assert.equal(await mac.locator('.today .task').count(), 3);
  assert.deepEqual(await mac.locator('.top3 .task .t').allTextContents(), ['Buy challah', '<img src=x onerror=alert(1)>', 'Pay electric bill']);
  assert.equal(await mac.locator('main img').count(), 0);
  // complete and undo
  await mac.click('.tick[aria-label="Buy challah today"], .tick[aria-label="Buy challah"]');
  assert.equal(await mac.locator('.top3 .task:not(.done)').count(), 2);
  await mac.click('#toast button');
  assert.equal(await mac.locator('.top3 .task:not(.done)').count(), 3);
  // repeating task moves on
  await mac.evaluate(() => { location.hash = '#/tasks'; });
  await mac.click('.tick[aria-label="Trash"]');
  assert.match(await mac.textContent('#toast'), /Next: (Thursday|Thu)/);
  await mac.fill('#newtask', 'Order seforim next week #school'); await mac.press('#newtask', 'Enter');
  await mac.fill('#newtask', 'Fix shelf #home'); await mac.press('#newtask', 'Enter');
  assert.equal(await mac.evaluate(() => document.activeElement.id), 'newtask');
  await mac.click('.tags [data-tag=home]');
  assert.equal(await mac.locator('.rows .task').count(), 2);
  await mac.click('.tags [data-tag=""]');
  await mac.screenshot({ path: shots + '/tasks.png' });
  // habit
  await mac.evaluate(() => { location.hash = '#/today'; });
  for (const h of ['Walk 20 minutes', 'Read']) { await mac.click('[data-act=editHabit]:not([data-id])'); await mac.fill('#sheet [name=title]', h); await mac.click('#sheet .primary'); }
  for (const d of ['2026-11-25', '2026-11-26', '2026-11-27']) { await mac.evaluate((d) => import('./js/views/today.js').then((m) => { m.st.day = d; dispatchEvent(new HashChangeEvent('hashchange')); }), d); await mac.waitForFunction((d) => document.querySelector('.habbtn')?.dataset.day === d, d); await mac.locator('.hab .habbtn').first().click(); }
  assert.match(await mac.textContent('.hab .meta'), /3 in a row/);
  await mac.screenshot({ path: shots + '/today-habits.png' });
  await mac.locator('.hab .habname').first().click(); await mac.waitForSelector('.hstats');
  assert.match(await mac.textContent('.hstats .nums'), /3\s*now\s*3\s*best run\s*3\s*total/);
  await mac.screenshot({ path: shots + '/habit-stats.png' });
  await mac.click('#sheet [data-close]');
  // journal saves while typing, survives reload
  await mac.fill('#journal', 'A good day.'); await mac.clock.runFor(700);
  await mac.reload(); await mac.waitForSelector('#journal');
  assert.equal(await mac.inputValue('#journal'), 'A good day.');
  // left focused past midnight, the journal starts a new page and keeps the old one
  const night = await device({ viewport: { width: 900, height: 700 } });
  await night.fill('#journal', 'Friday text'); await night.clock.fastForward('11:00:00'); await night.clock.runFor(61000);
  await night.waitForFunction(() => document.querySelector('#journal').dataset.day === '2026-11-28');
  assert.equal(await night.inputValue('#journal'), '');
  assert.match(await night.evaluate(() => localStorage.getItem('planner.data')), /Friday text/);
  // events: edit, repeat by Hebrew date, validation
  await mac.click('.timeline .block'); await mac.fill('#sheet [name=end]', '14:00'); await mac.click('#sheet .primary');
  assert.match(await mac.textContent('#sheet .err'), /not after/);
  await mac.fill('#sheet [name=end]', '16:30'); await mac.selectOption('#sheet [name=f]', 'weekly'); await mac.screenshot({ path: shots + '/event.png' });
  await mac.click('#sheet .primary');
  assert.match(await mac.textContent('.timeline .block'), /4:30 PM/);
  await mac.evaluate(() => { location.hash = '#/calendar'; });
  assert.equal(await mac.locator('.cell .pill', { hasText: 'Dentist' }).count() >= 1, true);
  await mac.click('[data-day="2026-12-04"]');
  assert.match(await mac.textContent('.daypane'), /Candle lighting 4:10/);
  await mac.click('.daypane .event'); await mac.click('[data-skip]');
  assert.equal(await mac.locator('.daypane .event').count(), 0);
  await mac.focus('.cell.sel'); await mac.keyboard.press('ArrowRight');
  assert.equal(await mac.getAttribute('.cell.sel', 'data-day'), '2026-12-05');
  await mac.screenshot({ path: shots + '/calendar.png' });
  await mac.click('[data-mode=list]'); await mac.screenshot({ path: shots + '/upcoming.png' });
  // lists
  await mac.evaluate(() => { location.hash = '#/lists'; });
  await mac.click('[data-act=renameList]'); await mac.fill('#sheet [name=title]', 'Shabbos shopping'); await mac.click('#sheet .primary');
  for (const x of ['Challah', 'Grape juice', 'דגים']) { await mac.fill('#newitem', x); await mac.press('#newitem', 'Enter'); }
  await mac.locator('.tick').first().click();
  assert.equal(await mac.locator('.task.done').count(), 1);
  await mac.screenshot({ path: shots + '/list.png' });
  // notes
  await mac.evaluate(() => { location.hash = '#/notes'; });
  await mac.click('[data-act=newNote]'); await mac.fill('#notetitle', 'Ideas'); await mac.fill('#notebody', 'First idea');
  await mac.evaluate(() => { location.hash = '#/notes'; });
  await mac.waitForSelector('.note');
  assert.match(await mac.textContent('.note'), /Ideas.*First idea/s);
  await mac.fill('#notesearch', 'zzz'); assert.equal(await mac.locator('.note').count(), 0);
  await mac.fill('#notesearch', '');
  // note folders
  await mac.click('.ftile.add'); await mac.fill('#sheet [name=title]', 'Recipes'); await mac.click('#sheet .primary');
  await mac.waitForFunction(() => /Recipes/.test(document.querySelector('.fgrid.folders [aria-pressed=true]')?.textContent));
  assert.equal(await mac.locator('.note').count(), 0);
  await mac.click('[data-act=newNote]'); await mac.fill('#notetitle', 'Kugel');
  await mac.evaluate(() => { location.hash = '#/notes'; });
  await mac.waitForSelector('.note');
  assert.equal(await mac.locator('.note').count(), 1);
  await mac.click('.fgrid.folders [data-id=""]');
  assert.equal(await mac.locator('.note').count(), 2);
  await mac.screenshot({ path: shots + '/folders.png' });
  // projects with subtasks
  await mac.evaluate(() => { location.hash = '#/tasks/projects'; });
  await mac.click('[data-act=editProject]'); await mac.fill('#sheet [name=title]', 'Pesach cleaning'); await mac.click('#sheet .primary');
  await mac.waitForSelector('[data-proj]');
  for (const x of ['Kitchen', 'Car']) { await mac.fill('#newtask', x); await mac.press('#newtask', 'Enter'); }
  await mac.locator('.task', { hasText: 'Kitchen' }).locator('.editbtn').click();
  for (const x of ['Oven', 'Fridge']) { await mac.fill('#sheet [data-newsub]', x); await mac.press('#sheet [data-newsub]', 'Enter'); }
  await mac.click('#sheet .primary');
  await mac.waitForSelector('li.steps');
  await mac.locator('[data-act=toggleStep]').first().click();
  assert.equal(await mac.locator('li.steps li.on').count(), 1);
  await mac.locator('.task .tick').last().click();
  assert.match(await mac.textContent('.bar .hint'), /1 of 2 done/);
  await mac.screenshot({ path: shots + '/project.png' });
  await mac.evaluate(() => { location.hash = '#/tasks/projects'; });
  assert.match(await mac.textContent('.tile.project'), /1 left of 2/);
  // daily checklist
  await mac.evaluate(() => { location.hash = '#/today'; });
  await mac.click('[data-act=sampleRoutine]');
  await mac.waitForSelector('.parts');
  await mac.click('.parts [data-part=morning]');
  assert.equal(await mac.locator('.cklist li').count(), 5);
  await mac.locator('.cklist .ck').first().click();
  assert.equal(await mac.locator('.cklist li.on').count(), 1);
  assert.match(await mac.textContent('.parts [data-part=morning]'), /1\/5/);
  await mac.click('[data-act=editRoutine][data-part=morning]'); await mac.fill('#sheet [name=title]', 'Stretch'); await mac.click('#sheet .primary');
  assert.equal(await mac.locator('.cklist li').count(), 6);
  // tapping anywhere on the bar ticks it off; the pencil opens the editor
  await mac.locator('.cklist li', { hasText: 'Stretch' }).locator('.ckname').click();
  assert.equal(await mac.locator('.cklist li.on', { hasText: 'Stretch' }).count(), 1);
  await mac.locator('.cklist li', { hasText: 'Stretch' }).locator('.editbtn').click();
  await mac.waitForSelector('#sheet[open]'); assert.equal(await mac.inputValue('#sheet [name=title]'), 'Stretch'); await mac.click('#sheet [data-close]');
  await mac.locator('.checklist').screenshot({ path: shots + '/checklist.png' });
  // a finished part shows a check, not a fill (only the chosen part is filled)
  for (let i = 0; i < 4; i++) await mac.locator('.cklist li:not(.on) .ck').first().click();
  await mac.click('.parts [data-part=night]');
  assert.match(await mac.textContent('.parts [data-part=morning]'), /Done/);
  assert.equal(await mac.locator('.parts [aria-pressed=true]').count(), 1);
  // a checklist of your own, then deleting it with its items
  await mac.evaluate(() => { location.hash = '#/settings'; });
  await mac.click('[data-act=editCkList]:not([data-id])'); await mac.fill('#sheet [name=title]', 'Workout'); await mac.click('#sheet .primary');
  assert.match(await mac.textContent('.ckrow'), /Workout/);
  await mac.evaluate(() => { location.hash = '#/today'; }); await mac.waitForSelector('.parts');
  assert.match(await mac.textContent('.parts [aria-pressed=true]'), /Workout/);
  await mac.click('.checklist >> text=+ Add to Workout'); await mac.fill('#sheet [name=title]', 'Pushups'); await mac.click('#sheet .primary');
  assert.deepEqual(await mac.locator('.cklist .ckname').allTextContents(), ['Pushups']);
  await mac.evaluate(() => { location.hash = '#/settings'; });
  await mac.click('.ckrow'); await mac.click('#sheet [data-del]');
  await mac.evaluate(() => { location.hash = '#/today'; }); await mac.waitForSelector('.parts');
  assert.equal(await mac.locator('.parts button', { hasText: 'Workout' }).count(), 0);
  assert.equal(await mac.evaluate(() => import('./js/store.js').then((s) => s.all('routine').filter((r) => r.title === 'Pushups').length)), 0);
  // sync: sign in, then a change on one device shows up on the other by itself
  await mac.evaluate(() => { location.hash = '#/settings'; });
  await mac.click('[data-act=signIn]');
  await mac.waitForFunction(() => /Synced/.test(document.querySelector('#syncline')?.textContent));
  assert.match(await mac.textContent('main'), /me@example\.com/);
  const phone = await device({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await phone.evaluate(() => { location.hash = '#/settings'; });
  await phone.click('[data-act=signIn]');
  await phone.waitForFunction(() => /Synced/.test(document.querySelector('#syncline')?.textContent));
  await phone.evaluate(() => { location.hash = '#/today'; });
  await phone.waitForSelector('.timeline .block');
  // Nothing on a phone may be wider than the screen (iPhone would zoom out and push the tab bar off the bottom).
  for (const h of ['#/today', '#/tasks', '#/calendar', '#/settings']) {
    await phone.evaluate((h) => { location.hash = h; }, h); await phone.waitForTimeout(100);
    const wide = await phone.evaluate(() => { const W = document.documentElement.clientWidth; return [...document.querySelectorAll('main *')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.right > W + 1 && !e.closest('.chips, .parts, .tiles, .planswitch'); }).map((e) => e.tagName + '.' + e.className).slice(0, 3); });
    assert.deepEqual(wide, [], `${h} has things wider than the phone`);
  }
  await phone.evaluate(() => { location.hash = '#/today'; }); await phone.waitForSelector('.timeline .block');
  assert.equal(await phone.inputValue('#journal'), 'A good day.');
  assert.match(await phone.textContent('main'), /Dentist/);
  await phone.evaluate(() => { location.hash = '#/tasks'; });
  await phone.fill('#newtask', 'From phone'); await phone.press('#newtask', 'Enter');
  await phone.clock.runFor(1500);
  await mac.evaluate(() => { location.hash = '#/tasks'; });
  await mac.clock.runFor(1500);
  await mac.waitForFunction(() => /From phone/.test(document.querySelector('main').textContent));
  // Ticking a task far down the list: the page stays still, and the task folds away instead of vanishing.
  for (let i = 1; i <= 14; i++) { await phone.fill('#newtask', `Jump test ${i}`); await phone.press('#newtask', 'Enter'); }
  const jt = phone.locator('main li.task .text', { hasText: 'Jump test 9' });
  await jt.evaluate((e) => scrollBy(0, e.getBoundingClientRect().top - 400));
  const at = await phone.evaluate(() => { const r = [...document.querySelectorAll('main li.task')].find((l) => /Jump test 8$/.test(l.textContent.trim())) || [...document.querySelectorAll('main li.task')].find((l) => l.textContent.includes('Jump test 8')); return { y: scrollY, top: r.getBoundingClientRect().top }; });
  assert.ok(at.y > 100, 'the tasks page scrolls on a phone');
  const bb = await jt.boundingBox();
  await phone.touchscreen.tap(bb.x + 20, bb.y + bb.height / 2);
  const tapped = await phone.evaluate(() => ({ top: [...document.querySelectorAll('main li.task:not(.leaving)')].find((l) => l.textContent.includes('Jump test 8')).getBoundingClientRect().top, ghost: !!document.querySelector('li.task.leaving') }));
  assert.ok(Math.abs(tapped.top - at.top) < 2, `the row above the ticked task stays put (${at.top} -> ${tapped.top})`);
  assert.ok(tapped.ghost, 'the ticked task folds away');
  await phone.evaluate(() => document.querySelector('#toast button')?.click());
  // email to tasks: the setup sheet hands over a script with the key filled in
  await mac.evaluate(() => { location.hash = '#/settings'; });
  await mac.click('[data-act=mailSetup]'); await mac.waitForSelector('#mailscript');
  assert.match(await mac.inputValue('#mailscript'), /const KEY = "[0-9a-f]{64}";[\s\S]*rpc\/add_mail/);
  await mac.click('#sheet [data-close]');
  // phone widget: the setup sheet hands over a Scriptable script with a read-only key
  await mac.click('[data-act=widgetSetup]'); await mac.waitForSelector('#widgetscript');
  assert.match(await mac.inputValue('#widgetscript'), /const KEY = "[0-9a-f]{64}";[\s\S]*rpc\/widget_data/);
  await mac.click('#sheet [data-close]');
  await mac.evaluate(() => { location.hash = '#/tasks'; }); await mac.waitForSelector('#newtask');
  // edits made offline go up when the connection is back, and the newest edit wins
  await mac.context().setOffline(true);
  await mac.fill('#newtask', 'Made offline'); await mac.press('#newtask', 'Enter');
  await mac.clock.runFor(1500);
  await mac.context().setOffline(false);
  await mac.evaluate(() => dispatchEvent(new Event('online')));
  await phone.waitForTimeout(300);
  await phone.clock.runFor(1500);
  await phone.waitForFunction(() => /Made offline/.test(document.querySelector('main').textContent));
  // Apple Calendar through the Mac key
  await phone.evaluate(() => { location.hash = '#/settings'; });
  await phone.click('[data-act=macKey]');
  const key = await phone.inputValue('#mackey');
  assert.match(key, /^[0-9a-f]{64}$/);
  await phone.click('#sheet [data-close]');
  const noon = Math.floor(new Date('2026-11-27T12:00:00-05:00') / 1000);
  await as(db, null, 'select put_apple($1, $2::jsonb)', [key, JSON.stringify({ v: 1, events: [
    { id: 'a1', t: 'Staff lunch', cal: 'Work', color: '#1badf8', s: noon, e: noon + 3600, loc: 'https://us02web.zoom.us/j/123', links: ['https://us02web.zoom.us/j/123', 'https://example.com/menu', 'javascript:alert(1)'] }, { id: 'a2', t: 'Trip', cal: 'Family', color: 'red;x', day: '2026-11-26', endDay: '2026-11-28' }] })]);
  live(); await phone.waitForTimeout(200); await phone.clock.runFor(1000);
  await phone.waitForSelector('[data-change=cal]');
  await phone.screenshot({ path: shots + '/p-settings.png' });
  await phone.evaluate(() => { location.hash = '#/today'; });
  await phone.waitForSelector('.event');
  assert.match(await phone.textContent('main'), /Staff lunch/); assert.match(await phone.textContent('main'), /Trip/);
  for (const v of ['today', 'calendar', 'tasks', 'lists', 'notes', 'settings']) {
    await phone.evaluate((x) => { location.hash = '#/' + x; }, v);
    await phone.waitForTimeout(60);
    const o = await phone.evaluate(() => document.documentElement.scrollWidth - innerWidth);
    assert.ok(o <= 0, `${v} overflows by ${o}`);
    await phone.screenshot({ path: `${shots}/p-${v}.png` });
  }
  await phone.evaluate(() => import('./js/editors.js').then((m) => m.showApple(m && { title: 'Staff lunch', cal: 'Work', time: '12:00', end: '13:00', loc: 'https://us02web.zoom.us/j/123', links: ['https://us02web.zoom.us/j/123', 'https://example.com/menu', 'javascript:alert(1)'] }, '2026-11-27')));
  await phone.waitForSelector('#sheet a.plain');
  assert.deepStrictEqual(await phone.$$eval('#sheet a.plain', (a) => a.map((x) => [x.textContent, x.getAttribute('href')])), [['Join Zoom', 'https://us02web.zoom.us/j/123'], ['Open example.com', 'https://example.com/menu']]);
  await phone.waitForTimeout(400); await phone.screenshot({ path: shots + '/p-apple.png' });
  await phone.click('#sheet [data-close]');
  await phone.evaluate(() => import('./js/editors.js').then((m) => m.quickAdd({}))); await phone.waitForSelector('#qa'); await phone.fill('#qa', 'Shiur motzei shabbos tomorrow 8:30pm every week'); await phone.waitForTimeout(400); await phone.screenshot({ path: shots + '/p-add.png' });
  await phone.click('#sheet [data-close]');
  // tab bar: the highlight sits on the current tab, and dragging along the bar switches tabs
  await phone.evaluate(() => { location.hash = '#/today'; }); await phone.waitForTimeout(600);
  const pillOn = (p) => p.evaluate(() => { const a = document.querySelector('#nav [aria-current]').getBoundingClientRect(), b = document.querySelector('#nav .pill').getBoundingClientRect(); return Math.abs(a.left - b.left) < 3 && Math.abs(a.width - b.width) < 3; });
  assert.ok(await pillOn(phone), 'highlight on Today');
  await phone.screenshot({ path: shots + '/p-dock.png', clip: { x: 0, y: 700, width: 390, height: 144 } });
  const tabAt = (n) => phone.evaluate((n) => { const r = document.querySelectorAll('#nav a')[n].getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, n);
  const [x0, y0] = await tabAt(0), [x3] = await tabAt(2);
  await phone.mouse.move(x0, y0); await phone.mouse.down();
  for (let i = 1; i <= 8; i++) await phone.mouse.move(x0 + ((x3 - x0) * i) / 8, y0);
  await phone.mouse.up();
  await phone.waitForFunction(() => location.hash === '#/more');
  await phone.waitForTimeout(600);
  assert.ok(await pillOn(phone), 'highlight slid to More');
  await phone.evaluate(() => { location.hash = '#/calendar'; });
  await phone.waitForFunction(() => document.querySelector('#nav [data-tab=plan]').getAttribute('aria-current') === 'page');
  // swiping a task row right finishes it
  await phone.evaluate(() => { location.hash = '#/tasks'; }); await phone.waitForTimeout(100);
  const row = await phone.evaluate(() => { const li = [...document.querySelectorAll('li.task')].find((x) => /Fix shelf/.test(x.textContent)); li.scrollIntoView({ block: 'center' }); const r = li.getBoundingClientRect(); return [r.left + 60, r.top + r.height / 2]; });
  await phone.mouse.move(row[0], row[1]); await phone.mouse.down();
  for (let i = 1; i <= 10; i++) await phone.mouse.move(row[0] + i * 14, row[1]);
  await phone.mouse.up();
  await phone.waitForFunction(() => /Task done|Done/.test(document.querySelector('#toast')?.textContent || ''));
  assert.ok(await phone.evaluate(() => !document.querySelector('#sheet').open), 'a swipe is not a tap');
  // a tap on the backdrop closes the sheet and nothing else: it must not also tick the task under the finger
  const under = await phone.evaluate(() => { const li = document.querySelector('li.task:not(.done)'); li.scrollIntoView({ block: 'start' }); const r = li.querySelector('.text').getBoundingClientRect(); return { id: li.querySelector('[data-act=toggleTask]').dataset.id, x: r.left + r.width / 2, y: r.top + r.height / 2 }; });
  await phone.evaluate(() => import('./js/ui.js').then((m) => m.sheet('Short', '<p>Hi</p>')));
  await phone.waitForSelector('#sheet[open]');
  assert.ok(under.y < (await phone.locator('#sheet').boundingBox()).y, 'the task is under the backdrop');
  await phone.touchscreen.tap(under.x, under.y);
  await phone.waitForFunction(() => !document.querySelector('#sheet').open);
  assert.equal(await phone.evaluate((id) => !!JSON.parse(localStorage.getItem('planner.data')).recs[id].done, under.id), false, 'the backdrop tap did not reach the task');
  // More options turns the quick add sheet into the full form in place, instead of closing and rising a second time
  await phone.evaluate(() => import('./js/editors.js').then((m) => m.quickAdd({}))); await phone.waitForSelector('#qa');
  await phone.fill('#qa', 'Call Sam');
  await phone.evaluate(() => { window.__shown = 0; const s = HTMLDialogElement.prototype.showModal; HTMLDialogElement.prototype.showModal = function () { window.__shown++; return s.call(this); }; });
  await phone.tap('#sheet .more');
  await phone.waitForSelector('#sheet[aria-label="New task"]');
  assert.ok(await phone.evaluate(() => window.__shown === 1 && getComputedStyle(document.querySelector('#sheet')).animationName === 'none'), 'the sheet swaps without a second rise');
  // a switch row (Star this task) spans the sheet, not squeezed to the width of a task tick
  assert.ok(await phone.evaluate(() => document.querySelector('#sheet label.check').offsetWidth > 250), 'switch rows are full width');
  await phone.tap('#sheet [data-close]');
  // Ask Claude: one sentence becomes several entries, with one Undo
  await phone.waitForFunction(() => !document.querySelector('#sheet').open);
  await phone.evaluate(() => { window.__fn = { ai: (b) => { window.__asked = b; return { items: [{ kind: 'task', title: 'Call mom', date: null, time: null, end: null, star: false, tags: [], notes: '' }, { kind: 'event', title: 'Gym', date: '2026-11-25', time: '07:00', end: null, star: false, tags: [], notes: '' }] }; } }; });
  // Claude's buttons only show once the function answers the health check (bug: shown before it was known to work).
  assert.equal(await phone.evaluate(() => import('./js/ai.js').then((m) => m.ready())), false, 'not ready before the check');
  assert.equal(await phone.evaluate(() => import('./js/ai.js').then((m) => m.probe(true))), true, 'ready once the function answers');
  await phone.evaluate(() => import('./js/editors.js').then((m) => m.quickAdd({}))); await phone.waitForSelector('#qa');
  await phone.fill('#qa', 'call mom and gym tomorrow 7am');
  await phone.tap('#sheet .ask');
  await phone.waitForFunction(() => /Claude added 2/.test(document.querySelector('#toast').textContent));
  const made = await phone.evaluate(() => Object.values(JSON.parse(localStorage.getItem('planner.data')).recs).filter((r) => ['Call mom', 'Gym'].includes(r.title) && !r.del));
  assert.equal(made.length, 2, 'Claude made two entries');
  assert.equal(made.find((r) => r.title === 'Gym').end, '08:00', 'an event without an end gets an hour');
  assert.equal(await phone.evaluate(() => window.__asked.text), 'call mom and gym tomorrow 7am');
  await phone.tap('#toast button');
  assert.equal(await phone.evaluate(() => Object.values(JSON.parse(localStorage.getItem('planner.data')).recs).filter((r) => ['Call mom', 'Gym'].includes(r.title) && !r.del).length), 0, 'one Undo takes both back');
  // The assistant: sees the planner, proposes changes (bad ids dropped), applies only what is ticked, one Undo
  const tid = await phone.evaluate(() => Object.values(JSON.parse(localStorage.getItem('planner.data')).recs).find((r) => r.k === 'task' && !r.done && !r.del).id);
  await phone.evaluate((tid) => { window.__fn.ai = (b) => { window.__asked = b; return b.mode === 'steps' ? { steps: ['Find the number', 'Call'], minutes: 20 } : { reply: 'Here is a plan.\nTwo things.', actions: [
    { op: 'update', id: tid, kind: 'task', title: null, date: '2026-11-26', time: '09:30', end: null, dur: 30, star: null, notes: null, steps: null, proj: null },
    { op: 'add', id: null, kind: 'event', title: 'Lunch with Dovid', date: '2026-11-26', time: '12:00', end: null, dur: null, star: null, notes: null, steps: null, proj: null },
    { op: 'done', id: 'made-up', kind: 'task', title: null, date: null, time: null, end: null, dur: null, star: null, notes: null, steps: null, proj: null },
  ] }; }; }, tid);
  await phone.evaluate(() => import('./js/assistant.js').then((m) => m.open({})));
  await phone.waitForSelector('#askq');
  await phone.fill('#askq', 'Plan my Thursday');
  await phone.tap('#sheet .askrow .primary');
  await phone.waitForSelector('#sheet .proposal');
  assert.equal(await phone.locator('#sheet .proposal li').count(), 2, 'a made-up id is dropped');
  const ctx = await phone.evaluate(() => window.__asked);
  assert.ok(ctx.mode === 'assist' && ctx.context.tasks.some((t) => t.id === ctx.context.tasks[0].id) && ctx.context.days.length === 15, 'Claude gets tasks and two weeks of days');
  await phone.tap('#sheet .proposal .primary');
  const moved = await phone.evaluate((tid) => { const r = JSON.parse(localStorage.getItem('planner.data')).recs; return { t: r[tid], lunch: Object.values(r).find((x) => x.title === 'Lunch with Dovid' && !x.del) }; }, tid);
  assert.ok(moved.t.date === '2026-11-26' && moved.t.time === '09:30' && moved.t.dur === 30, 'the task moved');
  assert.equal(moved.lunch?.end, '13:00', 'the new event got an hour');
  await phone.tap('#sheet [data-close]');
  await phone.tap('#toast button');
  assert.equal(await phone.evaluate(() => !Object.values(JSON.parse(localStorage.getItem('planner.data')).recs).some((x) => x.title === 'Lunch with Dovid' && !x.del)), true, 'Undo takes the changes back');
  // Break into steps fills the subtasks and a length
  await phone.evaluate((tid) => import('./js/editors.js').then((m) => m.editTask(JSON.parse(localStorage.getItem('planner.data')).recs[tid])), tid);
  await phone.waitForSelector('#sheet [data-aisteps]');
  await phone.evaluate(() => { document.querySelector('#sheet [name=dur]').value = ''; });
  await phone.tap('#sheet [data-aisteps]');
  await phone.waitForFunction(() => document.querySelectorAll('#sheet [data-subt]').length >= 2);
  assert.equal(await phone.evaluate(() => document.querySelector('#sheet [name=dur]').value), '15', 'about 20 minutes rounds to 15');
  await phone.tap('#sheet [data-close]');
  await phone.waitForFunction(() => !document.querySelector('#sheet').open);
  // a project: Claude breaks it into tasks (only what is ticked is added, in order), then it is spread over days
  await phone.evaluate(() => import('./js/store.js').then((s) => s.change(() => s.put({ id: 'pj', k: 'project', title: 'Move apartments', made: 1, due: '2026-12-04', notes: '' }))));
  await phone.evaluate(() => { window.__fn.ai = (b) => { window.__asked = b; return { tasks: [{ title: 'Book movers', minutes: 30 }, { title: 'Pack the kitchen', minutes: 120 }, { title: 'Change address', minutes: 20 }] }; }; location.hash = '#/tasks/projects/pj'; });
  await phone.waitForSelector('[data-act=projBreak]'); await phone.tap('[data-act=projBreak]');
  await phone.waitForSelector('#sheet[open] [data-i]');
  assert.deepEqual(await phone.evaluate(() => [window.__asked.mode, window.__asked.project.title, window.__asked.project.deadline]), ['project', 'Move apartments', '2026-12-04']);
  await phone.evaluate(() => { document.querySelector('#sheet [data-i="2"]').checked = false; });
  await phone.tap('#sheet .primary');
  const ptasks = await phone.evaluate(() => import('./js/store.js').then((s) => s.all('task').filter((t) => t.proj === 'pj').sort((a, b) => a.made - b.made).map((t) => [t.title, t.dur])));
  assert.deepEqual(ptasks, [['Book movers', 30], ['Pack the kitchen', 120]]);
  await phone.waitForFunction(() => !document.querySelector('#sheet').open);
  await phone.tap('[data-act=projPlan]'); await phone.waitForSelector('#sheet[open] [data-cap]');
  const prow = await phone.evaluate(() => [...document.querySelectorAll('#sheet .replan li')].map((l) => l.textContent.trim()));
  assert.ok(prow.length === 2 && /^Book movers/.test(prow[0]) && /^Pack the kitchen/.test(prow[1]), prow.join(' | '));
  await phone.tap('#sheet [data-cap="60"]');
  assert.match(await phone.textContent('#sheet .replan'), /Pack the kitchen: no room/, 'two hours does not fit in an hour a day');
  await phone.tap('#sheet [data-cap="0"]');
  await phone.tap('#sheet .primary');
  assert.ok(await phone.evaluate(() => import('./js/store.js').then((s) => s.all('task').filter((t) => t.proj === 'pj').every((t) => t.date && t.time && t.date <= '2026-12-04'))));
  await phone.evaluate(() => { location.hash = '#/today'; });
  // a sheet that opens with the keyboard starts at its top and does not slide (iPhone would scroll it away)
  await phone.evaluate(() => import('./js/editors.js').then((m) => m.editTask({ id: 'nt', k: 'task', title: '' }, { isNew: true })));
  await phone.waitForSelector('#sheet[open]'); await phone.waitForTimeout(50);
  assert.deepEqual(await phone.evaluate(() => [document.querySelector('#sheet').scrollTop, getComputedStyle(document.querySelector('#sheet')).animationName, document.activeElement.name]), [0, 'fadein', 'title']);
  assert.ok(await phone.evaluate(() => document.querySelectorAll('#sheet .emojis label').length > 150), 'lots of icons to pick from');
  await phone.tap('#sheet [data-close]');
  // Today: the arrows and the date picker move to other days
  await phone.evaluate(() => { location.hash = '#/today'; });
  const hero = () => phone.textContent('.hero h1');
  const was = await hero();
  await phone.click('[data-act=dayStep][data-n="-1"]'); assert.notEqual(await hero(), was);
  await phone.click('[data-act=pickToday]'); assert.equal(await hero(), was);
  await phone.evaluate(() => { const i = document.querySelector('#daypick'); i.value = '2026-12-25'; i.dispatchEvent(new Event('change', { bubbles: true })); });
  assert.match(await phone.textContent('.hero .sub'), /December 25/);
  await phone.click('[data-act=pickToday]');
  // Calendar week and day views
  await phone.evaluate(() => { location.hash = '#/calendar'; }); await phone.click('[data-mode=week]');
  assert.equal(await phone.locator('.tg-col').count(), 7);
  await phone.screenshot({ path: shots + '/p-week.png' });
  await phone.click('.tg-day >> nth=3'); assert.equal(await phone.locator('.tgrid.one .tg-col').count(), 1);
  await phone.screenshot({ path: shots + '/p-dayview.png' });
  await phone.click('.tg-slot[data-time="15:00"]'); await phone.fill('#qa', 'Haircut'); await phone.click('#sheet .primary');
  assert.match(await phone.textContent('.tgrid'), /Haircut/);
  await phone.click('[data-mode=month]');
  // A project's own checklist, photos and files
  const pid = await phone.evaluate(() => import('./js/store.js').then((st) => { const id = 'proj-t'; st.put({ id, k: 'project', made: 1, title: 'Move', color: '#4cc9f0' }); return id; }));
  await phone.evaluate((id) => { location.hash = '#/tasks/projects/' + id; }, pid);
  await phone.click('[data-act=renameList][data-proj]'); await phone.fill('#sheet [name=title]', 'Packing'); await phone.click('#sheet .primary');
  await phone.waitForFunction(() => document.activeElement?.id?.startsWith('ck-'));
  await phone.keyboard.type('Boxes'); await phone.keyboard.press('Enter');
  assert.match(await phone.textContent('.pcheck'), /Boxes/);
  await phone.setInputFiles('.padd input[type=file]', [{ name: 'photo.png', mimeType: 'image/png', buffer: fs.readFileSync(path.join(root, 'icons/icon-192.png')) }, { name: 'Lease.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4') }]);
  await phone.waitForSelector('.thumb img.ok');
  assert.equal(await phone.locator('.thumb').count(), 2);
  assert.ok(!(await phone.textContent('main')).includes('Packing') || await phone.evaluate(() => import('./js/views/lists.js').then((l) => !l.render().includes('Packing'))), 'project checklists stay off the Lists page');
  await phone.screenshot({ path: shots + '/p-project.png', fullPage: true });
  await phone.click('.thumb >> nth=0'); await phone.waitForSelector('#sheet [data-big][src^="blob:"]');
  await phone.tap('#sheet [data-close]');
  // a new note, list or project opens its page with one draw, without first redrawing the page it came from
  const draws = () => phone.evaluate(() => { window.__draws = 0; window.__mo?.disconnect(); window.__mo = new MutationObserver((ms) => { window.__draws += ms.filter((m) => m.addedNodes.length).length; }); window.__mo.observe(document.querySelector('main'), { childList: true }); });
  await phone.evaluate(() => { location.hash = '#/notes'; }); await phone.waitForSelector('[data-act=newNote]');
  await draws(); await phone.tap('[data-act=newNote]'); await phone.waitForSelector('#notetitle'); await phone.waitForTimeout(100);
  assert.equal(await phone.evaluate(() => window.__draws), 1, 'new note draws once');
  await phone.tap('[data-act=deleteNote]');
  await phone.evaluate(() => { location.hash = '#/lists'; }); await phone.waitForSelector('main [data-act=renameList]');
  await draws(); await phone.tap('main [data-act=renameList]'); await phone.fill('#sheet [name=title]', 'Packing'); await phone.tap('#sheet .primary'); await phone.waitForSelector('#newitem'); await phone.waitForTimeout(100);
  assert.equal(await phone.evaluate(() => window.__draws), 1, 'new list draws once');
  await phone.evaluate(() => window.__mo.disconnect());
  // signing out keeps the data here
  await phone.evaluate(() => { location.hash = '#/settings'; });
  await phone.click('[data-act=signOut]');
  await phone.waitForSelector('[data-act=signIn]');
  await phone.evaluate(() => { location.hash = '#/tasks'; });
  assert.match(await phone.textContent('main'), /From phone/);
  // looks
  await mac.evaluate(() => { location.hash = '#/today'; }); await mac.waitForTimeout(50); await mac.screenshot({ path: shots + '/today.png' });
  await mac.click('.glancecard.sun'); await mac.waitForSelector('.zlist'); await mac.screenshot({ path: shots + '/zmanim.png' });
  // looks: each theme, on the phone
  await phone.evaluate(() => { location.hash = '#/today'; }); await phone.waitForTimeout(100);
  for (const t of ['dusk', 'daylight', 'gold', 'ocean']) {
    await phone.evaluate((t) => { location.hash = '#/settings'; }, t);
    await phone.click(`.themes input[value=${t}]`, { force: true });
    // the new look fades in over the whole screen at once
    await phone.waitForTimeout(400);
    assert.equal(await phone.evaluate(() => document.documentElement.dataset.theme), t);
    await phone.evaluate(() => { location.hash = '#/today'; }); await phone.waitForTimeout(80);
    await phone.screenshot({ path: `${shots}/theme-${t}.png` });
  }
  // Auto follows the system's light or dark appearance, and switches when it changes
  await phone.evaluate(() => { location.hash = '#/settings'; }); await phone.emulateMedia({ colorScheme: 'light' });
  await phone.click('.themes input[value=auto]', { force: true }); await phone.waitForTimeout(400);
  assert.equal(await phone.evaluate(() => document.documentElement.dataset.theme), 'daylight');
  await phone.emulateMedia({ colorScheme: 'dark' }); await phone.waitForTimeout(400);
  assert.equal(await phone.evaluate(() => document.documentElement.dataset.theme), 'dusk');
  assert.equal(await phone.evaluate(() => document.querySelector('.themes input[value=auto]').checked), true);
  await phone.emulateMedia({ colorScheme: null });
  await phone.evaluate(() => { location.hash = '#/settings'; }); await phone.click('.themes input[value=dusk]', { force: true });
  // your own colors, which reach the other device too
  await phone.waitForTimeout(500);
  await phone.click('.swatches input[name=accent][value="#0088ff"]', { force: true }); await phone.waitForTimeout(500);
  await phone.click('.swatches input[name=bg][value="#ffffff"]', { force: true }); await phone.waitForTimeout(500);
  assert.equal(await phone.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()), '#0088ff');
  assert.equal(await phone.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(255, 255, 255)');
  await phone.evaluate(() => { location.hash = '#/today'; }); await phone.waitForTimeout(80);
  await phone.screenshot({ path: `${shots}/own-colors.png` });
  await phone.evaluate(() => { location.hash = '#/settings'; });
  // button text and highlight colors
  for (const sel of ['input[name=ink][value="#ffffff"]', 'input[name=hl][value="none"]']) { await phone.$eval('.swatches ' + sel, (el) => el.click()); await phone.waitForTimeout(500); }
  assert.equal(await phone.evaluate(() => getComputedStyle(document.querySelector('.btnsample .plain')).color), 'rgb(255, 255, 255)');
  assert.equal(await phone.evaluate(() => getComputedStyle(document.querySelector('.btnsample .plain')).backgroundColor), 'rgba(0, 0, 0, 0)');
  await phone.screenshot({ path: `${shots}/text-colors.png` });
  await phone.$eval('[data-act=resetColors]', (el) => el.click()); await phone.waitForTimeout(400);
  assert.equal(await phone.evaluate(() => getComputedStyle(document.querySelector('[data-act=forceUpdate]')).color), 'rgb(255, 138, 92)');
  assert.equal(await phone.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(5, 5, 5)');
  // plan the day, wrap it up, and the focus timer
  await mac.evaluate(() => { location.hash = '#/today'; });
  // Regression (overhaul phase 1): it is 1:20 PM and the plan button is still there (it used to vanish at 11 AM).
  await mac.evaluate(() => import('./js/store.js').then((s) => s.change(() => { s.remove('plan:2026-11-27'); s.put({ id: 'late1', k: 'task', made: 1, title: 'Old essay', date: '2026-11-20', done: null }); s.put({ id: 'late2', k: 'task', made: 2, title: 'Draft', date: '2026-11-25', due: '2026-12-04', done: null }); })));
  await mac.waitForSelector('.ritual[data-act=planDay]');
  // Free time shows up to the end of the working day, as a tappable block, not only 90-minute gaps between items.
  assert.ok(await mac.locator('.timeline .gap button').count() > 0, 'free blocks on the timeline');
  // Planning the day leaves late tasks where they are unless you choose (it used to move them all to today).
  await mac.evaluate(() => import('./js/rituals.js').then((m) => m.planDay())); await mac.waitForSelector('#sheet[open]');
  await mac.screenshot({ path: shots + '/plan.png' });
  await mac.click('#sheet .primary');
  // Then Replan opens with proposals: today's flexible work fitted into free time, appointments untouched.
  await mac.waitForFunction(() => !document.querySelector('#sheet').open); await mac.clock.runFor(600);
  await mac.waitForSelector('#sheet[aria-label="Replan"][open], #sheet[open] .replan');
  await mac.screenshot({ path: shots + '/replan.png' });
  const dentistBefore = await mac.evaluate(() => import('./js/store.js').then((s) => s.all('event').filter((e) => e.title === 'Dentist').map((e) => e.date + e.time)));
  assert.ok(await mac.locator('#sheet .replan [data-i]:checked').count() > 0, 'there are proposals');
  await mac.click('#sheet .primary');
  await mac.waitForFunction(() => /Replanned/.test(document.querySelector('#toast').textContent));
  const placed = await mac.evaluate(() => import('./js/store.js').then((s) => s.all('task').filter((t) => !t.done && t.date === '2026-11-27' && t.time).map((t) => t.time)));
  assert.ok(placed.length > 0 && placed.every((t) => t >= '13:20' && t < '15:12'), 'placed in today’s free time before Shabbos prep: ' + placed);
  assert.deepEqual(await mac.evaluate(() => import('./js/store.js').then((s) => s.all('event').filter((e) => e.title === 'Dentist').map((e) => e.date + e.time))), dentistBefore, 'appointments untouched');
  // Undo puts everything back.
  await mac.click('#toast button');
  assert.equal(await mac.evaluate(() => import('./js/store.js').then((s) => s.all('task').filter((t) => !t.done && t.date === '2026-11-27' && t.time && t.time < '15:00').length)), 0);
  const kept = await mac.evaluate(() => import('./js/store.js').then((s) => [s.get('late1').date, s.get('late2').date]));
  assert.deepEqual(kept, ['2026-11-20', '2026-11-25'], 'nothing moved by default');
  // "Later" clears the planned day and keeps the deadline.
  await mac.evaluate(() => import('./js/rituals.js').then((m) => m.planDay())); await mac.waitForSelector('#sheet[open]');
  await mac.click('#sheet button[data-id="late1"][data-v="later"]');
  await mac.click('#sheet .primary');
  await mac.waitForFunction(() => !document.querySelector('#sheet').open); await mac.clock.runFor(600);
  if (await mac.evaluate(() => document.querySelector('#sheet').open)) { await mac.click('#sheet [data-close]'); await mac.waitForFunction(() => !document.querySelector('#sheet').open); }
  const later = await mac.evaluate(() => import('./js/store.js').then((s) => s.get('late1')));
  assert.deepEqual([later.date, later.due], [null, '2026-11-20'], 'Later keeps the deadline');
  await mac.evaluate(() => import('./js/store.js').then((s) => s.change(() => { s.remove('late1'); s.remove('late2'); })));
  await mac.evaluate(() => import('./js/rituals.js').then((m) => m.wrapDay())); await mac.waitForSelector('#sheet[open]');
  assert.match(await mac.textContent('#sheet'), /TomorrowTomorrow is a day of rest/, 'the review looks at tomorrow (Shabbos)');
  await mac.screenshot({ path: shots + '/wrap.png' });
  await mac.click('#sheet .primary');
  // email waiting for review: one per thread, a deadline found in it, Keep sets it, Not a task removes it
  await mac.evaluate(() => import('./js/store.js').then((s) => s.change(() => {
    const at = new Date('2026-11-27T08:00').getTime(), base = { k: 'task', mail: 'https://mail.google.com/x', tags: ['email'], date: null, done: null };
    s.put({ ...base, id: 'mail:a', made: at, u: at, title: 'Permission slip', notes: 'From School <s@school.org>\nTo me\n\nPlease sign and return it by Tuesday.' });
    s.put({ ...base, id: 'mail:b', made: at + 60000, u: at, title: 'Re: Permission slip', notes: 'From School <s@school.org>\nTo me\n\nReminder!' });
    s.put({ ...base, id: 'mail:c', made: at, u: at, title: 'Action required: update', notes: 'From Spam <x@y.com>\nTo me\n\nClick here.' });
  })));
  await mac.evaluate(() => { location.hash = '#/tasks'; });
  await mac.waitForSelector('.ritual[data-act=mailReview]');
  assert.match(await mac.textContent('.ritual[data-act=mailReview]'), /^\s*2 from email/);
  await mac.click('.ritual[data-act=mailReview]'); await mac.waitForSelector('#sheet[open] .mailrow');
  assert.match(await mac.textContent('#sheet .mailrow:first-child'), /2 in thread.*Deadline Tuesday “Please sign/s);
  await mac.screenshot({ path: shots + '/mailreview.png' });
  await mac.click('#sheet .mailrow:nth-child(1) [data-v=keep]'); await mac.click('#sheet .mailrow:nth-child(2) [data-v=drop]');
  await mac.click('#sheet .primary');
  const mails = await mac.evaluate(() => import('./js/store.js').then((s) => ['mail:a', 'mail:b', 'mail:c'].map((id) => s.get(id) && [s.get(id).reviewed, s.get(id).due])));
  assert.deepEqual(mails, [null, [true, '2026-12-01'], null]);
  assert.equal(await mac.locator('.ritual[data-act=mailReview]').count(), 0);
  await mac.evaluate(() => import('./js/store.js').then((s) => s.change(() => s.remove('mail:b'))));
  // speed: a big planner still draws Today and Tasks quickly
  const ms = await mac.evaluate(() => import('./js/store.js').then((s) => {
    s.change(() => { for (let i = 0; i < 3000; i++) s.put({ id: 'bulk' + i, k: 'task', title: 'Bulk ' + i, made: i, date: i % 3 ? '2026-1' + (1 + (i % 2)) + '-' + String(1 + (i % 28)).padStart(2, '0') : null, done: i % 2 ? 1700000000000 : null }); }, { quiet: true });
    const t0 = performance.now(); location.hash = '#/today'; return new Promise((r) => setTimeout(() => { const t1 = performance.now(); location.hash = '#/tasks'; setTimeout(() => r([t1 - t0, performance.now() - t1]), 0); }, 0));
  }));
  console.log('render ms with 3000 more tasks:', ms.map((x) => Math.round(x)).join(', '));
  await mac.evaluate(() => import('./js/store.js').then((s) => s.change(() => { for (let i = 0; i < 3000; i++) s.remove('bulk' + i); })));
  await mac.evaluate(() => { location.hash = '#/tasks'; });
  await mac.locator('.task:not(.done) .editbtn').first().click();
  await mac.click('#sheet [data-focus]');
  await mac.waitForSelector('#focus');
  const fid = await mac.evaluate(() => JSON.parse(localStorage.getItem('planner.focus')).task);
  await mac.click('#focus [data-len="15"]'); await mac.click('#focus [data-f=go]');
  await mac.clock.runFor(60000);
  assert.match(await mac.textContent('#focus .left'), /^14:0\d$/);
  // focus time counts toward the task's percentage (no length set: the 15 minute timer is the whole), and the
  // estimate line says what it has taken so far
  assert.match(await mac.textContent('#focus [data-ptext]'), /^[67]% done$/);
  assert.match(await mac.textContent('#focus [data-est]'), /1 min so far/);
  await mac.screenshot({ path: shots + '/focus.png' });
  await mac.click('#focus [data-f=go]'); // pause logs it
  const after = await mac.evaluate((id) => import('./js/store.js').then((s) => s.get(id)), fid);
  assert.ok(after.prog >= 6 && after.prog <= 7 && after.spent >= 0.9, JSON.stringify(after));
  // set it by hand
  await mac.locator('#focus [data-plog]').fill('60');
  assert.equal((await mac.evaluate((id) => import('./js/store.js').then((s) => s.get(id)), fid)).prog, 60);
  await mac.click('#focus [data-f=go]');
  // more time while it runs
  await mac.click('#focus [data-more="5"]');
  await mac.click('#focus [data-f=hide]');
  await mac.waitForSelector('#focuspill');
  await mac.clock.runFor(19 * 60000);
  // time is up: it asks instead of stopping, and the time is on the task
  await mac.waitForFunction(() => /Time is up/.test(document.querySelector('#toast')?.textContent));
  await mac.click('#toast button'); await mac.waitForSelector('#focus.up');
  await mac.click('#focus [data-more="5"]'); await mac.clock.runFor(60000);
  assert.match(await mac.textContent('#focus .left'), /^4:0\d$/);
  await mac.click('#focus [data-f=stop]');
  assert.ok((await mac.evaluate((id) => import('./js/store.js').then((s) => s.get(id)), fid)).spent >= 20);
  // the stopwatch counts up and logs the same way
  await mac.evaluate((id) => import('./js/focus.js').then((m) => m.start(id)), fid); await mac.waitForSelector('#focus');
  await mac.click('#focus [data-len="watch"]'); await mac.click('#focus [data-f=go]');
  await mac.clock.runFor(125000);
  assert.match(await mac.textContent('#focus .left'), /^2:0\d$/);
  const sp0 = (await mac.evaluate((id) => import('./js/store.js').then((s) => s.get(id)), fid)).spent;
  await mac.click('#focus [data-f=stop]');
  const sp1 = (await mac.evaluate((id) => import('./js/store.js').then((s) => s.get(id)), fid)).spent;
  assert.ok(sp1 - sp0 >= 2, `stopwatch logged ${sp1 - sp0}`);
  await mac.evaluate((id) => import('./js/store.js').then((s) => s.change(() => s.put({ ...s.get(id), prog: 100 }))), fid);
  await mac.evaluate(() => { location.hash = '#/tasks'; }); await mac.waitForTimeout(100);
  assert.match(await mac.textContent(`.task:has([data-id="${fid}"]) .meta`), /100% done/);
  // log time yourself in the task: an hour-long task, 30 minutes worked
  await mac.evaluate((id) => import('./js/store.js').then((s) => s.change(() => s.put({ ...s.get(id), prog: 10, dur: 60 }))), fid);
  await mac.click(`.editbtn[data-id="${fid}"]`);
  await mac.fill('#sheet [data-logmin]', '30'); await mac.click('#sheet [data-logtime]');
  assert.equal(await mac.textContent('#sheet [data-pout]'), '60%');
  await mac.click('#sheet [type=submit]');
  const logged = await mac.evaluate((id) => import('./js/store.js').then((s) => s.get(id)), fid);
  assert.equal(logged.prog, 60); assert.ok(logged.spent >= 34, JSON.stringify(logged));
  // links for Shortcuts and the widget: Add filled in (not saved until Add), a task, focus
  await mac.evaluate(() => { location.hash = '#/add?text=Call%20the%20bank%20tomorrow%203pm'; });
  await mac.waitForSelector('#sheet #qa');
  assert.equal(await mac.inputValue('#sheet #qa'), 'Call the bank tomorrow 3pm');
  assert.match(await mac.textContent('#sheet .preview'), /3:00/);
  assert.equal(await mac.evaluate(() => location.hash), '#/today');
  await mac.click('#sheet [data-close]'); await mac.waitForFunction(() => !document.querySelector('#sheet')?.open);
  await mac.evaluate((id) => { location.hash = '#/task/' + id; }, fid);
  await mac.waitForSelector('#sheet [data-focus]'); await mac.click('#sheet [data-close]'); await mac.waitForFunction(() => !document.querySelector('#sheet')?.open);
  await mac.evaluate(() => { location.hash = '#/task/nope'; }); await mac.waitForTimeout(150);
  assert.equal(await mac.evaluate(() => !!document.querySelector('#sheet')?.open), false, 'an unknown task opens nothing');
  // quiet hours in Settings
  await mac.evaluate(() => { location.hash = '#/settings'; });
  await mac.selectOption('[data-change=quiet]', '22:00-07:00');
  assert.deepEqual(await mac.evaluate(() => import('./js/store.js').then((s) => [s.settings().quietFrom, s.settings().quietTo])), ['22:00', '07:00']);
  await mac.waitForSelector('[data-change=quietEvents]');
  assert.ok(await mac.locator('[data-copylink]').count() >= 3);
  // offline through the service worker
  const c = await b.newContext(); const off = await c.newPage(); await off.goto(url);
  await off.evaluate(() => navigator.serviceWorker.ready); await off.reload(); await off.waitForSelector('.hero');
  await c.setOffline(true); await off.reload(); await off.waitForSelector('.hero');
  // an open app reloads itself when a newer version goes live
  await off.close(); await c.close();
  const up = await device({});
  // an older copy (a stale server) never reloads it
  let liveVersion = '2000.1.1-1';
  await up.route('**/?check=*', async (r) => { const res = await r.fetch(); r.fulfill({ response: res, body: (await res.text()).replace(/app-version" content="[^"]+"/, `app-version" content="${liveVersion}"`) }); });
  let reloaded = false; const seen = () => { reloaded = true; }; up.on('framenavigated', seen);
  await up.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await up.waitForTimeout(500);
  assert.equal(reloaded, false, 'no reload for an older version');
  up.off('framenavigated', seen);
  liveVersion = '2999.1.1-1';
  const nav = up.waitForEvent('framenavigated');
  await up.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await nav;
  await up.waitForSelector('.hero');
  assert.equal(await up.evaluate(() => sessionStorage.getItem('planner.reloadedFor')), '2999.1.1-1');
  assert.deepEqual(errors, []);
  console.log('browser test passed');
  await b.close(); srv.close();
})().catch((e) => { console.error(e); process.exit(1); });
