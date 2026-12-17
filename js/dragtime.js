// Drag things to a new time on the hour grids (Today > Timeline, and the calendar's Week and Day). A time of your
// regular day moves on every day of its kind, and says so.
// Touch: hold for a moment, then drag; a quick swipe still scrolls. Mouse: just drag. Snaps to 15 minutes and stays on
// its day. A tap still opens the item, as before.
import * as store from './store.js';
import * as D from './dates.js';
import { toast } from './ui.js';
import * as R from './regular.js';

const SNAP = 15, HOLD = 350;
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
let g = null; // the drag in progress
let quietUntil = 0; // the tap that ends a drag must not also open the item
// True while something is being dragged, or its drag just ended (so that tap is not a tap).
export const busy = () => !!g?.on || Date.now() < quietUntil;

function begin() {
  g.on = true;
  g.el.classList.add('moving');
  navigator.vibrate?.(10);
}
function moveTo(y) {
  const dm = Math.round((((y - g.y) / g.hh) * 60) / SNAP) * SNAP;
  g.dm = Math.max(-g.a, Math.min(1440 - SNAP - g.a, dm));
  g.el.style.transform = `translateY(${(g.dm / 60) * g.hh}px)`;
  g.el.dataset.to = D.time(hhmm(g.a + g.dm));
}
function end(apply) {
  const x = g;
  g = null;
  clearTimeout(x.timer);
  if (!x.on) return;
  x.el.classList.remove('moving');
  x.el.style.transform = '';
  delete x.el.dataset.to;
  quietUntil = Date.now() + 400;
  if (apply && x.dm) save(x);
  document.dispatchEvent(new CustomEvent('dragtime:end'));
}
// Start dragging el right away, for a press that began somewhere else (the Timeline's list hands its item over).
export function startDrag(el, e) {
  const hh = parseFloat(getComputedStyle(el.closest('.tgrid')).getPropertyValue('--hh')) || 56;
  g = { el, id: e.pointerId, y: e.clientY, x: e.clientX, a: +el.dataset.a, dm: 0, hh, on: false, touch: true };
  begin();
}
function save({ el, a, dm }) {
  const rec = store.get(el.dataset.id);
  if (!rec) return;
  const at = hhmm(a + dm);
  if (el.dataset.move === 'task') {
    const undo = store.change(() => store.put({ ...rec, time: at }));
    toast(`Moved to ${D.time(at)}`, undo);
    return;
  }
  if (el.dataset.move === 'block') {
    const e = rec.end && toM(rec.end), end = rec.end ? hhmm(e > toM(rec.at) ? Math.min(1439, e + dm) : (e + dm + 1440) % 1440) : null;
    const moved = { ...rec, at, end }, kind = R.typeById(rec.type || 'dt-weekday')?.title;
    const undo = store.change(() => store.put(moved));
    toast(`${rec.title}: ${R.range(moved)}${kind ? ` on every ${kind}` : ''}`, undo);
    return;
  }
  if (rec.rule) { toast('It repeats: open it to change its time'); return; }
  const end = rec.end ? hhmm(Math.min(1439, toM(rec.end) + dm)) : null;
  const undo = store.change(() => store.put({ ...rec, time: at, ...(end ? { end } : {}) }));
  toast(`Moved to ${D.time(at)}`, undo);
}
const toM = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };

document.addEventListener('pointerdown', (e) => {
  const el = e.target.closest?.('.tg-col .tb[data-move]');
  if (!el || e.button > 0) return;
  const hh = parseFloat(getComputedStyle(el.closest('.tgrid')).getPropertyValue('--hh')) || 56;
  g = { el, id: e.pointerId, y: e.clientY, x: e.clientX, a: +el.dataset.a, dm: 0, hh, on: false, touch: e.pointerType !== 'mouse' };
  if (g.touch) g.timer = setTimeout(() => g && begin(), HOLD);
});
document.addEventListener('pointermove', (e) => {
  if (!g || e.pointerId !== g.id) return;
  if (!g.on) {
    const far = Math.abs(e.clientY - g.y) > 6 || Math.abs(e.clientX - g.x) > 6;
    if (!far) return;
    if (g.touch) { end(false); return; } // moved before the hold: it is a scroll
    begin();
  }
  e.preventDefault();
  moveTo(e.clientY);
}, { passive: false });
document.addEventListener('pointerup', (e) => { if (g && e.pointerId === g.id) end(true); });
document.addEventListener('pointercancel', (e) => { if (g && e.pointerId === g.id) end(false); });
// Once a drag has begun, the finger moves the item, not the page.
document.addEventListener('touchmove', (e) => { if (g?.on) e.preventDefault(); }, { passive: false });
document.addEventListener('click', (e) => { if (Date.now() < quietUntil) { e.preventDefault(); e.stopPropagation(); } }, true);
document.addEventListener('contextmenu', (e) => { if (g) e.preventDefault(); });
