// Timeline: the picked day's hours (the same grid as the calendar's Day view), with your regular day behind it.
// It opens as the whole day at once, squeezed to fit the screen. Tap a time or anything on it and the hours grow
// around that spot, with every detail; the shrink button goes back to the whole day. Hold anything
// and drag it to a new time (js/dragtime.js), in either size. It follows the day picked on Today.
import * as D from '../dates.js';
import * as R from '../regular.js';
import { esc, icon } from '../ui.js';
import { st } from './today.js';
import { dayGrid } from './calendar.js';
import { busy } from '../dragtime.js';

const BIG = 100; // an hour's height when zoomed in, in px (the CSS default for this grid)
const z = { on: false, y: 0 }; // zoomed in, and where the hours were scrolled to

export function render() {
  const today = D.iso(), day = st.day || today;
  const arrow = (n, dir, label) => `<button class="roundbtn" data-act="dayStep" data-n="${n}" aria-label="${label}">${icon(dir)}</button>`;
  // One row beside ☰: the day with arrows (tap its name to come back to today), the kind of day, and add or shrink.
  const name = esc(D.friendly(day, today));
  return `<div class="tl-page ${z.on ? '' : 'compact'}"><header class="bar"><div class="tl-day">${arrow(-1, 'left', 'Day before')}<h1>${day !== today ? `<button data-act="pickToday" data-day="${today}" aria-label="${name}. Back to today">${name}</button>` : name}</h1>${arrow(1, 'right', 'Day after')}</div>
    <div class="tools">${R.types().length ? R.dayChip(day) : ''}<button class="roundbtn tl-out" aria-label="Whole day" ${z.on ? '' : 'hidden'}>${icon('shrink')}</button><button class="roundbtn tl-add" data-act="quickAdd" data-kind="event" data-date="${day}" aria-label="Add">${icon('plus')}</button></div></header>
    ${dayGrid(day)}</div>`;
}

// The parts of the page that zooming works with, and the hours the whole-day view shows: at least 7 AM to 9 PM,
// stretched to take in everything on the day.
function parts(main) {
  const page = main.querySelector('.tl-page'), body = page?.querySelector('#tgbody');
  if (!body) return null;
  const grid = body.closest('.tgrid'), col = body.querySelector('.tg-col'), cols = body.querySelector('.tg-cols');
  const hh = parseFloat(getComputedStyle(grid).getPropertyValue('--hh')) || BIG;
  let from = 7 * 60, to = 21 * 60;
  for (const b of col.querySelectorAll('.tb')) { from = Math.min(from, (b.offsetTop / hh) * 60); to = Math.max(to, ((b.offsetTop + b.offsetHeight) / hh) * 60); }
  from = Math.max(0, Math.floor(from / 60)); to = Math.min(24, Math.ceil(to / 60));
  const room = body.clientHeight - parseFloat(getComputedStyle(cols).paddingBottom) - col.offsetTop;
  return { page, body, grid, col, from, small: Math.max(22, room / (to - from)) };
}
// Each block shows what fits its height: just the bar, one small line, a small icon and a line, or everything.
const fit = (col) => { for (const b of col.querySelectorAll('.tb')) { const h = b.offsetHeight; if (h < 15) b.dataset.fit = '0'; else if (h < 26) b.dataset.fit = '1'; else if (h < 44) b.dataset.fit = '2'; else delete b.dataset.fit; } };
const setH = (p, hh) => { p.grid.style.setProperty('--hh', hh + 'px'); fit(p.col); };

// Grow or shrink the hours, keeping minute m where it is on screen and easing it to `y` px from the top.
function zoomTo(p, hh1, m, y1) {
  const hh0 = parseFloat(getComputedStyle(p.grid).getPropertyValue('--hh')), y0 = p.col.offsetTop + (m / 60) * hh0 - p.body.scrollTop;
  const t0 = performance.now(), ease = (t) => 1 - (1 - t) ** 3;
  const step = (now) => {
    const t = ease(Math.min(1, (now - t0) / 320)), hh = hh0 + (hh1 - hh0) * t;
    setH(p, hh);
    p.body.scrollTop = p.col.offsetTop + (m / 60) * hh - (y0 + (y1 - y0) * t);
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
function zoomIn(p, m) {
  z.on = true;
  p.page.classList.remove('compact');
  p.page.querySelector('.tl-out').hidden = false;
  zoomTo(p, BIG, m, p.body.clientHeight * 0.3);
}
function zoomOut(p) {
  z.on = false;
  p.page.classList.add('compact');
  p.page.querySelector('.tl-out').hidden = true;
  zoomTo(p, p.small, p.from * 60, 0);
}

// After drawing: the whole day, fitted; or zoomed in where you were.
export function after(main) {
  const p = parts(main);
  if (!p) return;
  if (z.on) { fit(p.col); p.body.scrollTop = z.y; } else { setH(p, p.small); p.body.scrollTop = p.col.offsetTop + p.from * p.small; }
  p.body.onscroll = () => { if (z.on) z.y = p.body.scrollTop; };
}

// In the whole-day view, a tap on a time or on anything there zooms in on it; zoomed in, taps work as usual.
document.addEventListener('click', (e) => {
  const out = e.target.closest?.('.tl-page .tl-out');
  const col = !out && e.target.closest?.('.tl-page.compact .tg-col');
  if (!out && !col) return;
  e.preventDefault(); e.stopPropagation();
  if (busy()) return;
  const p = parts(document.querySelector('main'));
  if (!p) return;
  if (out) return zoomOut(p);
  const hh = parseFloat(getComputedStyle(p.grid).getPropertyValue('--hh'));
  zoomIn(p, Math.max(0, ((e.clientY - p.col.getBoundingClientRect().top) / hh) * 60));
}, true);
