// What you can do to something on the hour grids besides moving it: hold it and let go (or right-click it) for a menu.
// Lock: it stays at its time, and nothing else can be moved or stretched onto that time (js/dragtime.js checks).
// Attach: tap a second thing, and from then on the two move together. Both are saved on the records: lock: true and
// grp: an id shared by everything attached together. A time of your regular day keeps them on every day it shows.
import * as store from './store.js';
import { $, esc, sheet, closeSheet, toast } from './ui.js';
import { glyph } from './emoji.js';
import { busy } from './dragtime.js';

const KINDS = ['task', 'event', 'rblock'];
let picking = null; // the id of the thing waiting for what to attach it to
const titleOf = (r) => r.title || 'This';
const grpOf = (grp) => (grp ? KINDS.flatMap((k) => store.all(k)).filter((r) => r.grp === grp) : []);

function menu(el) {
  const r = store.get(el.dataset.id);
  if (!r) return;
  const others = grpOf(r.grp).filter((o) => o.id !== r.id);
  const every = r.k === 'rblock' ? ' This is part of your regular day, so it holds on every day it shows.' : '';
  sheet(titleOf(r), `<div class="tl-acts">
      <button type="button" class="pillbtn" data-do="lock">${glyph(r.lock ? 'lock-open' : 'lock')} ${r.lock ? 'Unlock' : 'Lock at this time'}</button>
      <p class="hint">${r.lock ? 'Locked: it stays at its time, and nothing else can be put there.' : 'It stays at its time, and nothing else can be moved onto that time.'}${every}</p>
      <button type="button" class="pillbtn" data-do="attach">${glyph('link')} ${others.length ? 'Attach something else' : 'Attach to something'}</button>
      ${others.length ? `<p class="hint">Moves together with ${others.map((o) => `“${esc(titleOf(o))}”`).join(', ')}.</p><button type="button" class="pillbtn" data-do="detach">${glyph('scissors')} Detach</button>` : '<p class="hint">Then tap the other one, and the two move together.</p>'}
      <button type="button" class="pillbtn" data-do="open">Open</button>
    </div>`, {
    setup: (form) => form.querySelectorAll('[data-do]').forEach((b) => { b.onclick = () => { closeSheet(); DO[b.dataset.do](r); }; }),
  });
}
const DO = {
  lock: (r) => toast(r.lock ? `“${titleOf(r)}” unlocked` : `“${titleOf(r)}” locked at its time`, store.change(() => store.put({ ...store.get(r.id), lock: r.lock ? undefined : true }))),
  attach: (r) => { picking = r.id; document.body.classList.add('picking'); toast(`Tap what to attach “${titleOf(r)}” to`); },
  detach: (r) => toast(`“${titleOf(r)}” detached`, store.change(() => {
    const rest = grpOf(r.grp).filter((o) => o.id !== r.id);
    store.put({ ...store.get(r.id), grp: undefined });
    if (rest.length === 1) store.put({ ...rest[0], grp: undefined }); // one left alone is attached to nothing
  })),
  open: (r) => document.querySelector(`.tg-col .tb[data-move][data-id="${CSS.escape(r.id)}"]`)?.click(),
};
// Join a and b, and everything already attached to either, into one group.
function attach(a, b) {
  const grp = a.grp || b.grp || store.uid();
  return store.change(() => {
    for (const r of [...grpOf(a.grp), ...grpOf(b.grp), a, b]) if (r.grp !== grp) store.put({ ...store.get(r.id), grp });
  });
}

document.addEventListener('dragtime:hold', (e) => { if (!picking) menu(e.detail.el); });
// While attaching, the next tap picks the other thing (on the hours or in the Timeline's list); a tap elsewhere stops.
document.addEventListener('click', (e) => {
  if (!picking || busy()) return;
  e.preventDefault(); e.stopPropagation();
  const id = picking, t = e.target.closest?.('.tb[data-id]');
  picking = null;
  document.body.classList.remove('picking');
  const a = store.get(id), b = t && store.get(t.dataset.id);
  if (!a || !b || a.id === b.id || !KINDS.includes(b.k)) { toast('Nothing attached'); return; }
  toast(`“${titleOf(a)}” and “${titleOf(b)}” now move together`, attach(a, b));
}, true);
// Leaving the screen stops attaching.
window.addEventListener('hashchange', () => { picking = null; $('body')?.classList.remove('picking'); });
