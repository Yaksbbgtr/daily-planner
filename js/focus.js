// Focus mode: a full-screen timer for one task, counting down (a set length) or up (a stopwatch).
// What it saves is the moment it ends or started, so it keeps going if the app is closed and opened again.
// Focused time goes on the task (spent, and toward its percentage), which is how estimates learn (model.history).
import * as store from './store.js';
import * as M from './model.js';
import { emojiOf, glyph } from './emoji.js';
import { esc, toast } from './ui.js';
import { toggleTask, logTime, progOf, spentText, progBar } from './editors.js';

const { local } = store;
const LENGTHS = [15, 25, 45, 60];
let tick = null;

const fmt = (ms) => { const s = Math.max(0, Math.round(ms / 1000)); const h = Math.floor(s / 3600); return `${h ? h + ':' + String(Math.floor((s % 3600) / 60)).padStart(2, '0') : Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const state = () => local.get('focus');
const save = (f) => local.set('focus', f);
const watch = (f) => f?.mode === 'watch';
const running = (f) => !!(f && (f.end || (watch(f) && f.run)));
// Minutes since the timer was last started or its time was last logged.
const runMins = (f) => (!f?.run ? 0 : watch(f) ? (Date.now() - f.run) / 60000 : f.end ? Math.max(0, Math.min(Date.now(), f.end) - f.run) / 60000 : 0);
// Puts the time focused so far on the task and starts counting afresh.
function flush(f) {
  const m = runMins(f);
  const r = m >= 0.25 ? logTime(f.task, m, f.mins) : null;
  if (f.run) save({ ...f, run: Date.now(), acc: watch(f) ? (f.acc || 0) + m * 60000 : f.acc });
  return r;
}
const shown = (f) => (watch(f) ? (f.acc || 0) + (f.run ? Date.now() - f.run : 0) : f.end ? f.end - Date.now() : f.paused ?? f.mins * 60000);
const liveProg = (f, t) => Math.min(100, Math.round(progOf(t) + (runMins(f) / (t.dur || f.mins || 25)) * 100));

export function start(taskId) {
  const f = state();
  if (f && f.task !== taskId && (running(f) || f.paused || f.up)) { show(); return; }
  const t = store.get(taskId);
  // Start from what is left of its estimate (rounded to 5 minutes), or 25 minutes.
  const left = t?.dur ? Math.max(5, Math.round(M.leftOf(t).min / 5) * 5) : 25;
  save(f?.task === taskId ? f : { task: taskId, mode: 'timer', mins: left, end: null, paused: null, run: null, acc: 0 });
  show();
}

function stop() {
  const f = state();
  if (f) flush(f);
  save(null);
  clearInterval(tick); tick = null;
  document.getElementById('focus')?.remove();
  document.getElementById('focuspill')?.remove();
}

function draw() {
  const f = state();
  const el = document.getElementById('focus');
  if (!f || !el) return;
  if (f.end && f.end <= Date.now()) return timeUp();
  const t = store.get(f.task);
  const r = 140, c = 2 * Math.PI * r, v = shown(f);
  // Countdown: the ring empties. Stopwatch: it fills once per estimate (or hour), and goes round again after.
  const frac = watch(f) ? ((v / 60000) % (t?.dur || 60)) / (t?.dur || 60) : v / (f.mins * 60000);
  el.querySelector('.fill').setAttribute('stroke-dasharray', `${(c * Math.max(0, Math.min(1, frac))).toFixed(1)} ${c.toFixed(1)}`);
  el.querySelector('.left').textContent = f.up ? 'Time’s up' : fmt(v);
  el.classList.toggle('up', !!f.up);
  const go = el.querySelector('[data-f=go]');
  go.textContent = running(f) ? 'Pause' : f.paused || (watch(f) && f.acc) ? 'Resume' : 'Start';
  go.hidden = !!f.up;
  el.querySelectorAll('[data-more]').forEach((b) => { b.hidden = !(f.up || (f.end && !watch(f))); });
  go.classList.toggle('pause', running(f));
  const busyNow = running(f) || f.paused || f.up || (watch(f) && f.acc);
  el.querySelector('[data-f=stop]').textContent = busyNow ? 'Stop' : 'Cancel';
  el.querySelector('.lengths').hidden = !!busyNow;
  if (t) {
    const p = liveProg(f, t), sp = (t.spent || 0) + runMins(f);
    el.querySelector('.tprog b').style.width = p + '%';
    el.querySelector('.tprog').setAttribute('aria-valuenow', p);
    el.querySelector('[data-ptext]').textContent = `${p}% done`;
    // Estimate against what it has really taken so far.
    const est = el.querySelector('[data-est]');
    est.textContent = t.dur ? `Estimate ${spentText(t.dur)} · so far ${spentText(sp)}` : sp >= 0.5 ? `${spentText(sp)} so far · no estimate set` : 'No estimate set';
    est.classList.toggle('late', !!t.dur && sp > t.dur);
    const sl = el.querySelector('[data-plog]');
    if (document.activeElement !== sl) sl.value = p;
  }
  el.querySelectorAll('[data-len]').forEach((b) => {
    b.setAttribute('aria-pressed', b.dataset.len === 'watch' ? watch(f) : !watch(f) && +b.dataset.len === f.mins);
  });
}

// The countdown ran out: the time is logged, and you choose: done, more time, or stop.
function timeUp() {
  const f = state();
  if (!f) return;
  flush(f);
  save({ ...state(), end: null, run: null, paused: null, up: true });
  try { navigator.vibrate?.([200, 100, 200]); } catch { /* not supported */ }
  const t = store.get(f.task);
  if (!document.getElementById('focus')) {
    document.getElementById('focuspill')?.remove();
    if (t && !t.done) toast(`Time is up for “${t.title}”`, Object.assign(show, { label: 'Open' }));
  }
  draw();
}

function pill() {
  let p = document.getElementById('focuspill');
  const f = state();
  if (!running(f)) { p?.remove(); return; }
  if (f.end && f.end <= Date.now()) { timeUp(); return; }
  if (!p) {
    p = document.createElement('button');
    p.id = 'focuspill';
    p.onclick = show;
    document.body.append(p);
  }
  p.innerHTML = `${glyph('target')} ${watch(f) ? '+' : ''}${fmt(shown(f))}`;
}

function loop() {
  clearInterval(tick);
  tick = setInterval(() => { if (document.getElementById('focus')) draw(); else pill(); }, 500);
}

export function show() {
  const f = state();
  if (!f) return;
  const t = store.get(f.task);
  if (!t) { stop(); return; }
  document.getElementById('focuspill')?.remove();
  document.getElementById('focus')?.remove();
  const r = 140, c = 2 * Math.PI * r;
  const el = document.createElement('div');
  el.id = 'focus';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'Focus timer');
  const lens = [...new Set([...(t.dur ? [Math.max(5, Math.round(M.leftOf(t).min / 5) * 5)] : []), ...LENGTHS])].sort((a, b) => a - b);
  // Laid out like the Clock app's timer, so it fits on one phone screen: Hide and Mark done at the top, the dial,
  // the lengths only before it starts, two big round buttons (Cancel or Stop, and Start, Pause or Resume) with
  // +5 and +15 between them while it runs, and progress folded away at the bottom.
  el.innerHTML = `<div class="inner"><div class="ftop"><button type="button" class="txt" data-f="hide">Hide</button><button type="button" class="txt strong" data-f="done">Mark done</button></div>
    <span class="emoji" aria-hidden="true">${emojiOf(t)}</span><h2>${esc(t.title)}</h2>
    <div class="dial"><svg viewBox="0 0 320 320" aria-hidden="true"><circle cx="160" cy="160" r="${r}" class="track"/><circle cx="160" cy="160" r="${r}" class="fill" stroke-dasharray="${c} ${c}"/></svg><div class="left" role="timer" aria-live="off"></div></div>
    <p class="fest" data-est></p>
    <div class="lengths" role="group" aria-label="Length">${lens.map((m) => `<button type="button" data-len="${m}">${m} min</button>`).join('')}<button type="button" data-len="watch">Stopwatch</button></div>
    <div class="controls"><button type="button" class="roundctl stop" data-f="stop">Cancel</button><span class="mid"><button type="button" class="pillbtn" data-more="5">+5 min</button><button type="button" class="pillbtn" data-more="15">+15 min</button></span><button type="button" class="roundctl go" data-f="go">Start</button></div>
    <details class="fprog"><summary><span data-ptext></span></summary><div class="fpbody">${progBar(progOf(t))}<label>Set how much is done <input type="range" data-plog min="0" max="100" step="1" value="${progOf(t)}" aria-label="Percent done"></label></div></details></div>`;
  // Setting the percentage by hand: what was focused so far is kept, and the slider's value becomes the new total.
  const sl = el.querySelector('[data-plog]');
  sl.addEventListener('input', () => { el.querySelector('[data-ptext]').textContent = `${sl.value}% done`; el.querySelector('.tprog b').style.width = sl.value + '%'; });
  sl.addEventListener('change', () => {
    const cur = state();
    if (!cur) return;
    flush(cur);
    const task = store.get(cur.task);
    if (task) store.change(() => store.put({ ...task, prog: +sl.value }));
    draw();
  });
  el.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    const cur = state();
    if (b.dataset.len) { save(b.dataset.len === 'watch' ? { ...cur, mode: 'watch', acc: 0 } : { ...cur, mode: 'timer', mins: +b.dataset.len }); draw(); return; }
    // More time: from now when time was up, else added to the running countdown.
    if (b.dataset.more) {
      const add = +b.dataset.more * 60000;
      save(cur.up ? { ...cur, up: false, end: Date.now() + add, run: Date.now(), mins: +b.dataset.more } : { ...cur, end: cur.end + add, mins: cur.mins + +b.dataset.more });
      draw(); loop(); return;
    }
    const act = b.dataset.f;
    if (act === 'go') {
      if (watch(cur)) {
        if (cur.run) { flush(cur); save({ ...state(), run: null }); } else save({ ...cur, run: Date.now() });
      } else if (cur.end) { flush(cur); save({ ...state(), paused: cur.end - Date.now(), end: null, run: null }); }
      else save({ ...cur, end: Date.now() + (cur.paused ?? cur.mins * 60000), paused: null, run: Date.now() });
      draw();
    } else if (act === 'hide') { el.remove(); pill(); }
    else if (act === 'stop') stop();
    else if (act === 'done') {
      const id = cur.task;
      stop();
      const t2 = store.get(id);
      if (t2 && !t2.done) {
        if (progOf(t2) < 100) store.change(() => store.put({ ...t2, prog: 100 }), { quiet: true });
        toggleTask(id);
      }
    }
  });
  document.body.append(el);
  draw();
  loop();
  el.querySelector('[data-f=go]').focus();
}

// Pick up a timer left running, or one whose time ran out while the app was closed.
export function resume() { const f = state(); if (running(f) || f?.paused || f?.up || (watch(f) && f?.acc)) { pill(); loop(); if (f.up) show(); } }
