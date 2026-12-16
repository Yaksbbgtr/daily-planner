// Timeline: the picked day's hours (the same grid as the calendar's Day view), with your regular day behind it.
// Hold anything and drag it to a new time (js/dragtime.js). It follows the day picked on Today.
import * as D from '../dates.js';
import * as R from '../regular.js';
import { esc, icon } from '../ui.js';
import { st } from './today.js';
import { dayGrid, after as calAfter } from './calendar.js';

export function render() {
  const today = D.iso(), day = st.day || today;
  return `<div class="tl-page"><header class="bar"><h1>${esc(D.friendly(day, today))}</h1><div class="tools"><button class="plain" data-act="quickAdd" data-kind="event" data-date="${day}">Add</button></div></header>
    <div class="daynav"><button class="roundbtn" data-act="dayStep" data-n="-1" aria-label="Day before">${icon('left')}</button>${day !== today ? `<button class="pillbtn" data-act="pickToday" data-day="${today}">Back to today</button>` : `<span class="hint">Hold anything and drag it to a new time</span>`}<button class="roundbtn" data-act="dayStep" data-n="1" aria-label="Day after">${icon('right')}</button></div>
    ${R.types().length ? `<div class="chips">${R.dayChip(day)}</div>` : ''}${dayGrid(day)}</div>`;
}
export const after = calAfter;
