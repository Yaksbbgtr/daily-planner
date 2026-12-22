// Drag things to a new time on the hour grids (Today > Timeline, and the calendar's Week and Day). A time of your
// regular day, or one date of a repeating event, moves on that day only.
// Touch: hold for a moment, then drag; a quick swipe still scrolls. Mouse: just drag. Snaps to 5 minutes and stays on
// its day. A tap still opens the item, as before. Dragged near the top or bottom, the hours scroll along.
// Pinch an item (a second finger while one is on it, then apart or together) to make it longer or shorter. Things
// attached to each other move together. A locked thing stays where it is, and nothing can be moved or stretched onto
// its time. Hold and let go without moving (or right-click) and 'dragtime:hold' asks js/timeactions.js for its menu.
import * as store from './store.js';
import * as D from './dates.js';
import { toast } from './ui.js';
import * as R from './regular.js';

const SNAP = 5, HOLD = 350;
const EDGE = 90, FAST = 900; // the hours scroll with a drag this close to their top or bottom (px), up to this fast (px a second)
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const toM = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const long = (m) => (m < 60 ? `${m} min` : `${Math.floor(m / 60)} hr${m % 60 ? ` ${m % 60} min` : ''}`);
const hhOf = (el) => parseFloat(getComputedStyle(el.closest('.tgrid')).getPropertyValue('--hh')) || 56;
const nameOf = (el) => el.querySelector('.tx b')?.textContent.trim() || 'That';
let g = null; // the drag or pinch in progress
let quietUntil = 0; // the tap that ends a drag must not also open the item
// True while something is being dragged, or its drag just ended (so that tap is not a tap).
export const busy = () => !!g?.on || Date.now() < quietUntil;

// What moves with el: itself and what is attached to it, on the same day.
const crewOf = (el) => (el.dataset.grp ? [el, ...[...el.closest('.tg-col').querySelectorAll('.tb[data-move]')].filter((o) => o !== el && o.dataset.grp === el.dataset.grp)] : [el]);
// The locked thing (not one of those moving) that a–b would run into, if any.
const lockAt = (col, a, b, moving) => [...col.querySelectorAll('.tb[data-lock]')].find((o) => !moving.includes(o) && +o.dataset.a < b && a < +o.dataset.b) || null;
function show(label, lock) {
  g.el.dataset.to = lock ? `“${nameOf(lock)}” is locked` : label;
  g.el.classList.toggle('blocked', !!lock);
  g.lock = lock;
}

function begin() {
  g.on = true;
  g.crew = crewOf(g.el);
  for (const el of g.crew) el.classList.add('moving');
  navigator.vibrate?.(10);
  if (g.el.dataset.lock) show('Locked here', null);
  else autoScroll(g, performance.now());
}
// Runs every frame of a drag: the closer to the edge, the faster. Only once pulled that way from where it was picked
// up, so holding something that already sits near an edge doesn't run off with it.
function autoScroll(x, last) {
  requestAnimationFrame((t) => {
    if (g !== x || x.wasPinch) return;
    const y = x.pts.get(x.id), r = x.body.getBoundingClientRect();
    const bar = document.getElementById('nav')?.getBoundingClientRect(); // the hours run on under the bottom bar
    const top = Math.max(0, r.top), bottom = Math.min(r.bottom, bar?.height ? bar.top : innerHeight);
    const up = Math.min(top + EDGE, x.y - 10) - y, down = y - Math.max(bottom - EDGE, x.y + 10);
    const pull = up > 0 ? -up : Math.max(0, down);
    if (pull) {
      const px = Math.min(1, Math.abs(pull) / EDGE) * FAST * Math.min(50, t - last) / 1000;
      x.body.scrollTop += Math.sign(pull) * Math.max(1, Math.round(px));
      moveTo(y);
    }
    autoScroll(x, t);
  });
}
function moveTo(y) {
  if (g.el.dataset.lock) return; // a locked thing stays put
  const as = g.crew.map((el) => +el.dataset.a);
  const dm = Math.round((((y - g.y + g.body.scrollTop - g.from) / g.hh) * 60) / SNAP) * SNAP;
  g.dm = Math.max(-Math.min(...as), Math.min(1440 - SNAP - Math.max(...as), dm));
  for (const el of g.crew) el.style.transform = `translateY(${(g.dm / 60) * g.hh}px)`;
  const col = g.el.closest('.tg-col');
  show(D.time(hhmm(g.a + g.dm)), g.dm ? g.crew.map((el) => lockAt(col, +el.dataset.a + g.dm, +el.dataset.b + g.dm, g.crew)).find(Boolean) : null);
}
function pinchTo() {
  const [y1, y2] = [...g.pts.values()];
  const len = Math.round((g.pinch.len + ((Math.abs(y1 - y2) - g.pinch.d) / g.hh) * 60) / SNAP) * SNAP;
  g.len = Math.max(SNAP, Math.min(1440 - g.a, len));
  g.el.style.height = `${(g.len / 60) * g.hh - 2}px`;
  show(long(g.len), lockAt(g.el.closest('.tg-col'), g.a, g.a + g.len, [g.el]));
}
function end(apply) {
  const x = g;
  g = null;
  clearTimeout(x.timer);
  if (!x.on) return;
  for (const el of x.crew) { el.classList.remove('moving', 'blocked'); el.style.transform = ''; delete el.dataset.to; }
  if (x.pinch) x.el.style.height = x.pinch.h;
  quietUntil = Date.now() + 400;
  if (apply) {
    if (x.lock) toast(`“${nameOf(x.lock)}” is locked at that time`);
    else if (x.pinch) { if (x.len !== x.pinch.len) commit([x.el], { len: x.len }, `${nameOf(x.el)}: ${long(x.len)}`); }
    else if (x.dm) commit(x.crew, { dm: x.dm }, `Moved to ${D.time(hhmm(x.a + x.dm))}`);
    else if (!x.wasPinch) document.dispatchEvent(new CustomEvent('dragtime:hold', { detail: { el: x.el } }));
  }
  document.dispatchEvent(new CustomEvent('dragtime:end'));
}
// A press on el; from = where its hours were scrolled to.
function press(el, e, touch) {
  const body = el.closest('.tg-body');
  return { el, body, from: body.scrollTop, id: e.pointerId, y: e.clientY, x: e.clientX, a: +el.dataset.a, dm: 0, hh: hhOf(el), on: false, touch, pts: new Map([[e.pointerId, e.clientY]]) };
}
// Start dragging el right away, for a press that began somewhere else (the Timeline's list hands its item over).
export function startDrag(el, e) {
  g = press(el, e, true);
  begin();
}

// The change for one thing, moved by dm minutes or made len minutes long: { run } to make it, or { err } if it can't,
// with a note when it changes that day only.
function plan(el, { dm = 0, len = null }) {
  const rec = store.get(el.dataset.id);
  if (!rec) return null;
  const day = el.dataset.day, a = +el.dataset.a + dm, at = hhmm(a);
  const sized = len !== null ? hhmm(Math.min(1439, a + len)) : null;
  if (el.dataset.move === 'task') return { run: () => store.put({ ...store.get(rec.id), time: at, ...(len !== null ? { dur: len } : {}) }) };
  // Only that day changes: a time of your regular day moves on this date only, and so does one date of a repeat.
  if (el.dataset.move === 'block') {
    const cur = R.on(day).find((b) => b.id === rec.id) || rec, e = cur.end && toM(cur.end);
    const end = sized || (cur.end ? hhmm(e > toM(cur.at) ? Math.min(1439, e + dm) : (e + dm + 1440) % 1440) : null);
    return { run: () => store.put(R.moveOn(store.get(rec.id), day, at, end)), note: `${D.friendly(day)} only` };
  }
  const end = sized || (rec.end ? hhmm(Math.min(1439, toM(rec.end) + dm)) : null);
  if (rec.rule) {
    const occ = el.dataset.occ || day;
    if (rec.endDate && rec.endDate !== rec.date) return { err: 'It repeats over several days: open it to change its time' };
    return {
      note: `${D.friendly(occ)} only`,
      run: () => {
        const now = store.get(rec.id);
        store.put({ ...now, rule: { ...now.rule, ex: [...(now.rule.ex || []), occ] } });
        const { ext, ...copy } = now; // a copy of its own, not linked to anything outside
        store.put({ ...copy, id: store.uid(), made: Date.now(), rule: null, date: occ, endDate: null, time: at, end });
      },
    };
  }
  return { run: () => store.put({ ...store.get(rec.id), time: at, ...(end ? { end } : {}) }) };
}
function commit(els, how, what) {
  const plans = els.map((el) => plan(el, how)).filter(Boolean);
  if (!plans.length) return;
  const bad = plans.find((p) => p.err);
  if (bad) { toast(bad.err); return; }
  const undo = store.change(() => plans.forEach((p) => p.run()));
  toast(`${what}${plans.length > 1 ? `, with ${plans.length - 1} attached` : ''}${plans[0].note ? `, ${plans[0].note}` : ''}`, undo);
}

document.addEventListener('pointerdown', (e) => {
  // A second finger while one is down on something: pinch it.
  if (g && g.touch && e.pointerType !== 'mouse' && !g.pts.has(e.pointerId) && !g.wasPinch) {
    g.pts.set(e.pointerId, e.clientY);
    clearTimeout(g.timer);
    if (!g.on) begin();
    for (const el of g.crew) { el.style.transform = ''; if (el !== g.el) el.classList.remove('moving'); }
    g.crew = [g.el]; g.dm = 0; g.wasPinch = true;
    if (g.el.dataset.lock) { show('Locked here', null); return; }
    const [y1, y2] = [...g.pts.values()];
    g.pinch = { d: Math.max(20, Math.abs(y1 - y2)), len: +g.el.dataset.b - +g.el.dataset.a, h: g.el.style.height };
    g.len = g.pinch.len;
    show(long(g.len), null);
    return;
  }
  const el = e.target.closest?.('.tg-col .tb[data-move]');
  if (!el || e.button > 0) return;
  g = press(el, e, e.pointerType !== 'mouse');
  if (g.touch) g.timer = setTimeout(() => g && begin(), HOLD);
});
document.addEventListener('pointermove', (e) => {
  if (!g || !g.pts.has(e.pointerId)) return;
  g.pts.set(e.pointerId, e.clientY);
  if (g.wasPinch) { e.preventDefault(); if (g.pinch) pinchTo(); return; }
  if (!g.on) {
    const far = Math.abs(e.clientY - g.y) > 6 || Math.abs(e.clientX - g.x) > 6;
    if (!far) return;
    if (g.touch) { end(false); return; } // moved before the hold: it is a scroll
    begin();
  }
  e.preventDefault();
  moveTo(e.clientY);
}, { passive: false });
document.addEventListener('pointerup', (e) => { if (g && g.pts.has(e.pointerId)) end(true); });
document.addEventListener('pointercancel', (e) => { if (g && g.pts.has(e.pointerId)) end(false); });
// Once a drag or pinch has begun, the fingers move the item, not the page; a second finger never zooms the page.
document.addEventListener('touchmove', (e) => { if (g?.on) e.preventDefault(); }, { passive: false });
document.addEventListener('touchstart', (e) => { if (g && e.touches.length > 1) e.preventDefault(); }, { passive: false });
document.addEventListener('click', (e) => { if (Date.now() < quietUntil) { e.preventDefault(); e.stopPropagation(); } }, true);
document.addEventListener('contextmenu', (e) => {
  if (g) { e.preventDefault(); return; }
  const el = e.target.closest?.('.tg-col .tb[data-move]');
  if (el && matchMedia('(pointer: fine)').matches) { e.preventDefault(); document.dispatchEvent(new CustomEvent('dragtime:hold', { detail: { el } })); }
});
