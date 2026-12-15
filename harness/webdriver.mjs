// The "realsafari" device: drives the real Safari app through Apple's safaridriver (W3C WebDriver over HTTP).
// Safari runs automation in its own clean, separate session (none of the owner's tabs, cookies or sign-ins).
// Actions use it through dev.wd (low level) and the same dev.evaluate / dev.shot helpers the other devices have.
import { spawn } from 'node:child_process';
import net from 'node:net';
import fs from 'node:fs';
import path from 'node:path';

const ELEMENT = 'element-6066-11e4-a52e-4f735466cecf';
const freePort = () => new Promise((ok) => { const s = net.createServer().listen(0, () => { const p = s.address().port; s.close(() => ok(p)); }); });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

export async function openSafari(name, device, { base, scenario, out, seed }) {
  const port = await freePort();
  const proc = spawn('safaridriver', ['-p', String(port)], { stdio: 'ignore' });
  const root = `http://127.0.0.1:${port}`;
  const call = async (method, url, body) => {
    for (let i = 0; ; i++) {
      try {
        const r = await fetch(root + url, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
        const j = await r.json();
        if (j.value && j.value.error) throw Object.assign(new Error(j.value.message || j.value.error), { wd: true });
        return j.value;
      } catch (e) { if (e.wd || i > 20) throw e; await wait(250); } // safaridriver takes a moment to start
    }
  };
  let sid;
  try { sid = (await call('POST', '/session', { capabilities: { alwaysMatch: { browserName: 'safari' } } })).sessionId; }
  catch (e) { proc.kill(); throw new Error('Real Safari is not available: ' + e.message); }
  const s = (u) => `/session/${sid}${u}`;
  const wd = {
    go: (url) => call('POST', s('/url'), { url }),
    exec: (script, args = []) => call('POST', s('/execute/sync'), { script, args }),
    click: (el) => call('POST', s(`/element/${el[ELEMENT]}/click`), {}),
    keys: (el, text) => call('POST', s(`/element/${el[ELEMENT]}/value`), { text }),
    clear: (el) => call('POST', s(`/element/${el[ELEMENT]}/clear`), {}),
    // Finds a visible element by CSS selector, visible text, or accessible label, inside the page (null if none).
    find: (a) => call('POST', s('/execute/sync'), { script: FIND, args: [a] }),
    // Waits up to ms for find() to return something.
    async waitFind(a, ms = 5000) { const t = Date.now(); for (;;) { const el = await wd.find(a); if (el) return el; if (Date.now() - t > ms) return null; await wait(150); } },
  };
  await call('POST', s('/window/rect'), { width: 1280, height: 900 });
  if (seed) { await wd.go(base + '#/today'); await wd.exec('localStorage.clear(); localStorage.setItem("planner.data", JSON.stringify({v:1,recs:arguments[0]}));', [seed]); }
  await wd.go(base + '#/today').then(() => wd.exec('localStorage.setItem("planner.folds", localStorage.getItem("planner.folds") || JSON.stringify(["f-late","f-check","f-habits","f-journal"]))'));
  const dev = {
    name, device, base, out, wd, errors: [], blocked: [], shots: [], clock: false,
    // Runs a function in the page, like Playwright's page.evaluate (sync or async functions, one JSON argument).
    evaluate: (fn, arg) => call('POST', s('/execute/async'), { script: `const done = arguments[arguments.length - 1]; Promise.resolve((${fn.toString()})(arguments[0])).then(done, (e) => done({ __error: String(e) }));`, args: [arg ?? null] }).then((v) => { if (v && v.__error) throw new Error(v.__error); return v; }),
    async shot(label) {
      const file = path.join(out, `${dev.label || name}-${String(dev.shots.length + 1).padStart(2, '0')}-${label.replace(/[^a-z0-9]+/gi, '-').slice(0, 40)}.png`);
      fs.writeFileSync(file, Buffer.from(await call('GET', s('/screenshot')), 'base64')); dev.shots.push(file); return file;
    },
    close: async () => { await call('DELETE', s('')).catch(() => {}); proc.kill(); },
  };
  return dev;
}

// Runs inside the page. a = {selector} | {text, exact} | {label, exact}; returns the first visible match.
const FIND = `
const a = arguments[0];
const vis = (e) => { const r = e.getBoundingClientRect(); const cs = getComputedStyle(e); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
const norm = (t) => (t || '').replace(/\\s+/g, ' ').trim();
const ok = (t, want) => a.exact ? norm(t) === want : norm(t).includes(want);
let list = [];
if (a.selector) list = [...document.querySelectorAll(a.selector)];
else if (a.label) list = [...document.querySelectorAll('[aria-label],button,a,input,textarea,[role]')].filter((e) => ok(e.getAttribute('aria-label') || e.getAttribute('placeholder') || e.textContent, a.label));
else if (a.text) { list = [...document.querySelectorAll('body *')].filter((e) => ok(e.textContent, a.text) && ![...e.children].some((c) => ok(c.textContent, a.text) && vis(c))); }
list = list.filter(vis);
return list[a.nth || 0] || null;`;
