// Timeline: the picked day's hours (the same grid as the calendar's Day view), with your regular day behind it.
// It fills the screen; hold anything and drag it to a new time (js/dragtime.js). It follows the day picked on Today.
import * as D from '../dates.js';
import * as R from '../regular.js';
import { esc, icon } from '../ui.js';
import { st } from './today.js';
import { dayGrid, after as calAfter } from './calendar.js';

export function render() {
  const today = D.iso(), day = st.day || today;
  const arrow = (n, dir, label) => `<button class="roundbtn" data-act="dayStep" data-n="${n}" aria-label="${label}">${icon(dir)}</button>`;
  return `<div class="tl-page"><header class="bar"><div class="tl-day">${arrow(-1, 'left', 'Day before')}<h1>${esc(D.friendly(day, today))}</h1>${arrow(1, 'right', 'Day after')}</div>
    <div class="tools">${day !== today ? `<button class="plain" data-act="pickToday" data-day="${today}">Today</button>` : ''}${R.types().length ? R.dayChip(day) : ''}<button class="plain" data-act="quickAdd" data-kind="event" data-date="${day}">Add</button></div></header>
    ${dayGrid(day)}</div>`;
}
export const after = calAfter;
