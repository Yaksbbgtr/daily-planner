// Timeline: the picked day as a list of times and the main things in it (your regular day's longer times, events and
// timed tasks). Hold one and drag: the list opens into the day's hours with it under your finger, and goes back to the
// list when you let go. The hours button shows the hours to look around in (the same grid as the calendar's Day view).
// Dragging itself is js/dragtime.js. It follows the day picked on Today.
import * as D from '../dates.js';
import * as R from '../regular.js';
import { esc, icon } from '../ui.js';
import { st } from './today.js';
import { dayGrid } from './calendar.js';
import { startDrag } from '../dragtime.js';

const BIG = 100; // an hour's height in the hours view, in px
const MAIN = 30; // regular-day times shorter than this (in minutes) stay out of the list; the hours show them
const HOLD = 350;
const z = { hours: false, y: null }; // showing the hours, and where they were scrolled to

export function render() {
  const today = D.iso(), day = st.day || today;
  const arrow = (n, dir, label) => `<button class="roundbtn" data-act="dayStep" data-n="${n}" aria-label="${label}">${icon(dir)}</button>`;
  // One row beside ☰: the day with arrows (tap its name to come back to today), the kind of day, list or hours, add.
  const name = esc(D.friendly(day, today));
  return `<div class="tl-page ${z.hours ? '' : 'listing'}"><header class="bar"><div class="tl-day">${arrow(-1, 'left', 'Day before')}<h1>${day !== today ? `<button data-act="pickToday" data-day="${today}" aria-label="${name}. Back to today">${name}</button>` : name}</h1>${arrow(1, 'right', 'Day after')}</div>
    <div class="tools">${R.types().length ? R.dayChip(day) : ''}<button class="roundbtn tl-view" aria-label="${z.hours ? 'Show the list' : 'Show the hours'}">${icon(z.hours ? 'lists' : 'timeline')}</button><button class="roundbtn tl-add" data-act="quickAdd" data-kind="event" data-date="${day}" aria-label="Add">${icon('plus')}</button></div></header>
    <div class="tl-list" role="list"></div>${dayGrid(day)}</div>`;
}

const parts = (root) => {
  const page = root.querySelector('.tl-page'), body = page?.querySelector('#tgbody');
  return body ? { page, body, grid: body.closest('.tgrid'), col: body.querySelector('.tg-col'), list: page.querySelector('.tl-list') } : null;
};
// Each block on the hours shows what fits its height: just the bar, one small line, a small icon and a line, or all.
const fit = (col) => { for (const b of col.querySelectorAll('.tb')) { const h = b.offsetHeight; if (h < 15) b.dataset.fit = '0'; else if (h < 26) b.dataset.fit = '1'; else if (h < 44) b.dataset.fit = '2'; else delete b.dataset.fit; } };
const hm = (m) => D.time(`${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);

// The list is made from the hours' own blocks, so it opens and looks the same; each row says when.
function fillList(p, day) {
  const now = new Date(), nowM = day === D.iso() ? now.getHours() * 60 + now.getMinutes() : -1;
  const rows = [...p.col.querySelectorAll('.tb')].filter((b) => !b.classList.contains('rb') || +b.dataset.b - +b.dataset.a >= MAIN)
    .sort((x, y) => +x.dataset.a - +y.dataset.a || (y.classList.contains('rb') ? 1 : 0) - (x.classList.contains('rb') ? 1 : 0));
  p.list.innerHTML = rows.length ? '' : '<p class="empty">Nothing planned. Tap + to add something, or the hours button to see the day.</p>';
  for (const b of rows) {
    const a = +b.dataset.a, e = +b.dataset.b, row = b.cloneNode(true);
    row.removeAttribute('data-move'); row.removeAttribute('data-fit');
    row.style.cssText = `--c:${b.style.getPropertyValue('--c')}`;
    row.classList.remove('short', 'tiny', 'over');
    row.classList.toggle('now', a <= nowM && nowM < e);
    row.setAttribute('role', 'listitem');
    row.querySelector('.tx > span')?.remove();
    row.insertAdjacentHTML('afterbegin', `<span class="tl-t"><b>${esc(hm(a))}</b>${e > a + 15 && e < 1440 ? `<span>${esc(hm(e))}</span>` : ''}</span>`);
    if (b.dataset.move) row.dataset.from = b.dataset.id + '|' + (b.dataset.occ || '');
    p.list.append(row);
  }
}

function showHours(p, on) {
  p.page.classList.toggle('listing', !on);
  if (!on) return;
  p.grid.style.setProperty('--hh', BIG + 'px');
  fit(p.col);
}
// Opening and closing move, not jump: the hours unfold from where you pressed (y, px from the top of the screen),
// and the list settles back in when they close. Skipped for Reduce Motion.
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function unfold(p, y) {
  if (calm() || !p.body.animate) return;
  const top = p.body.getBoundingClientRect().top;
  p.body.style.transformOrigin = `50% ${Math.max(0, y - top)}px`;
  p.body.animate([{ transform: 'scaleY(.3)', opacity: 0 }, { transform: 'scaleY(1)', opacity: 1 }], { duration: 300, easing: 'cubic-bezier(.2, .9, .25, 1)' });
}
function settle(list) {
  if (calm() || !list.animate) return;
  list.animate([{ transform: 'scaleY(1.12)', opacity: 0 }, { transform: 'scaleY(1)', opacity: 1 }], { duration: 260, easing: 'cubic-bezier(.2, .9, .25, 1)' });
}
let closing = false; // the list is coming back after a drag: settle it in once it is drawn

export function after(main) {
  const p = parts(main);
  if (!p) return;
  fillList(p, st.day || D.iso());
  showHours(p, z.hours);
  if (closing && !z.hours) settle(p.list);
  closing = false;
  if (z.hours) {
    if (z.y === null) z.y = p.col.offsetTop + Math.max(0, new Date().getHours() - 2) * BIG;
    p.body.scrollTop = z.y;
  }
  p.body.onscroll = () => { if (z.hours) z.y = p.body.scrollTop; };
}

// The list or hours button.
document.addEventListener('click', (e) => {
  if (!e.target.closest?.('.tl-page .tl-view')) return;
  z.hours = !z.hours;
  const p = parts(document);
  if (!p) return;
  showHours(p, z.hours);
  const v = p.page.querySelector('.tl-view');
  v.innerHTML = icon(z.hours ? 'lists' : 'timeline');
  v.setAttribute('aria-label', z.hours ? 'Show the list' : 'Show the hours');
  if (z.hours) { p.body.scrollTop = z.y ?? p.col.offsetTop + Math.max(0, new Date().getHours() - 2) * BIG; unfold(p, p.body.getBoundingClientRect().top); } else settle(p.list);
});

// Hold a row in the list (or press and move it with a mouse): the hours open with that thing under the pointer, and
// the drag carries on there. A quick swipe still scrolls the list.
let press = null, opened = false;
function handOver() {
  const x = press;
  press = null;
  clearTimeout(x.timer);
  const p = parts(document);
  if (!p) return;
  const [id, occ] = x.from.split('|');
  const block = [...p.col.querySelectorAll('.tb[data-move]')].find((b) => b.dataset.id === id && (b.dataset.occ || '') === occ);
  if (!block) return;
  opened = !z.hours;
  showHours(p, true);
  // Put the block's top where the finger is, so it moves from there.
  p.body.scrollTop = p.body.scrollTop + block.getBoundingClientRect().top - x.y + 16;
  unfold(p, x.y);
  startDrag(block, { pointerId: x.id, clientX: x.x, clientY: x.y });
}
document.addEventListener('pointerdown', (e) => {
  const row = e.target.closest?.('.tl-list .tb[data-from]');
  if (!row || e.button > 0) return;
  press = { from: row.dataset.from, id: e.pointerId, x: e.clientX, y: e.clientY, touch: e.pointerType !== 'mouse' };
  if (press.touch) press.timer = setTimeout(() => press && handOver(), HOLD);
});
document.addEventListener('pointermove', (e) => {
  if (!press || e.pointerId !== press.id) return;
  if (Math.abs(e.clientY - press.y) < 6 && Math.abs(e.clientX - press.x) < 6) return;
  if (press.touch) { clearTimeout(press.timer); press = null; return; } // moved before the hold: a scroll
  press.y = e.clientY; press.x = e.clientX;
  handOver();
});
const letGo = (e) => { if (press && e.pointerId === press.id) { clearTimeout(press.timer); press = null; } };
document.addEventListener('pointerup', letGo);
document.addEventListener('pointercancel', letGo);
document.addEventListener('contextmenu', (e) => { if (e.target.closest?.('.tl-list .tb')) e.preventDefault(); });
// Back to the list when a drag that opened the hours ends (a move that changed something redraws it anyway).
document.addEventListener('dragtime:end', () => {
  if (!opened) return;
  opened = false;
  closing = true; // a move redraws the page, and after() settles the list in; otherwise do it here
  setTimeout(() => {
    if (!closing) return;
    closing = false;
    const p = parts(document);
    if (p && !z.hours) { showHours(p, false); settle(p.list); }
  });
});
