export const $ = (s, el = document) => el.querySelector(s);
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// Safe in a style attribute: anything that is not a plain hex color becomes the fallback.
export const color = (c) => (/^#[0-9a-f]{6}$/i.test(c || '') ? c : 'var(--accent)');

const PATHS = {
  today: '<path d="M4 17h16M7.5 17a4.5 4.5 0 0 1 9 0M12 8.5V6M6 11 4.6 9.600M18 11l1.400-1.400M9 20.500h6"/>',
  timeline: '<circle cx="12" cy="12" r="8.500"/><path d="M12 7v5l3.500 2"/>',
  calendar: '<rect x="4" y="5.500" width="16" height="14.500" rx="2.500"/><path d="M4 10h16M8.500 3.500v4M15.500 3.500v4"/>',
  tasks: '<circle cx="12" cy="12" r="8.500"/><path d="m8.500 12.200 2.500 2.500 4.800-5.200"/>',
  lists: '<path d="M9.500 6.500H20M9.500 12H20M9.500 17.500H20M4.500 6.500h.01M4.500 12h.01M4.500 17.500h.01"/>',
  notes: '<path d="M6 4h8.500L19 8.500V20H6zM14 4v5h5M9 13h7M9 16.500h5"/>',
  projects: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8.500 8v5M12 8v8M15.500 8v3"/>',
  plan: '<rect x="4" y="5.500" width="16" height="14.500" rx="2.500"/><path d="M4 10h16M8.500 3.500v4M15.500 3.500v4"/><path d="m9 14.500 2 2 4-4"/>',
  more: '<circle cx="6" cy="12" r="1.600"/><circle cx="12" cy="12" r="1.600"/><circle cx="18" cy="12" r="1.600"/>',
  settings: '<path d="M4 7.500h9M17.500 7.500H20M4 16.500h2.500M11 16.500h9"/><circle cx="15.200" cy="7.500" r="2.200"/><circle cx="8.700" cy="16.500" r="2.200"/>',
  left: '<path d="m14.500 6-6 6 6 6"/>', right: '<path d="m9.500 6 6 6-6 6"/>', plus: '<path d="M12 5v14M5 12h14"/>', shrink: '<path d="M4 14h6v6M20 10h-6V4M14 10l7-7M3 21l7-7"/>', close: '<path d="m6 6 12 12M18 6 6 18"/>',
  repeat: '<path d="M5 11V9.500A3.500 3.500 0 0 1 8.500 6H19l-3-3M19 13v1.500a3.500 3.500 0 0 1-3.500 3.500H5l3 3"/>',
};
export const icon = (n) => `<svg class="i" viewBox="0 0 24 24" aria-hidden="true">${PATHS[n]}</svg>`;

let toastTimer;
export function toast(msg, undo) {
  const t = $('#toast');
  t.innerHTML = `<span>${esc(msg)}</span>${undo ? `<button type="button">${undo.label || 'Undo'}</button>` : ''}`;
  t.hidden = false;
  if (undo) $('button', t).onclick = () => { t.hidden = true; undo(); };
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 6000);
}

// Opens the sheet. Handlers in `on` are called with the form element.
export function sheet(title, body, { on = {}, setup, save = 'Save', del, wide } = {}) {
  const d = $('#sheet');
  // One sheet swapping for another (Quick add > More options) changes in place instead of rising a second time.
  const swap = d.open;
  if (swap) d.close();
  d.className = (wide ? 'wide' : '') + (swap ? ' swap' : '');
  d.setAttribute('aria-label', title);
  d.innerHTML = `<form method="dialog" novalidate><span class="grabber" aria-hidden="true"></span><header>${on.save ? '<button type="button" class="txt" data-close>Cancel</button>' : '<span></span>'}<h2>${esc(title)}</h2>${on.save ? `<button class="primary" type="submit">${esc(save)}</button>` : '<button type="button" class="txt strong" data-close>Done</button>'}</header>
    <div class="body">${body}${del ? `<button type="button" class="danger wide" data-del>${esc(del)}</button>` : ''}</div></form>`;
  const form = $('form', d);
  form.onsubmit = (e) => { e.preventDefault(); if (on.save && on.save(form) !== false) d.close(); };
  d.querySelectorAll('[data-close]').forEach((b) => { b.onclick = () => d.close(); });
  if (del) $('[data-del]', d).onclick = () => { d.close(); on.del(); };
  // Close on a tap on the backdrop: it must start there (not a drag that merely ends there), and it closes on the
  // click, not the press, so the same tap does not also land on whatever is under the sheet.
  let fromBackdrop = false;
  d.onpointerdown = (e) => { fromBackdrop = e.target === d; };
  d.onclick = (e) => { if (fromBackdrop && e.target === d) { e.preventDefault(); d.close(); } fromBackdrop = false; };
  setup?.(form, d);
  // A sheet that opens with the keyboard does not slide up: on iPhone the page would scroll to where the field was
  // mid-slide, and the top of the sheet (with what you are typing) would end up off the screen.
  const first = form.querySelector('[autofocus]');
  if (first) d.classList.add('typing');
  d.showModal();
  fit();
  d.scrollTop = 0;
  (first || form.querySelector('[data-close]')).focus({ preventScroll: true });
  if (first) {
    const top = () => { if (document.activeElement === first) d.scrollTop = 0; };
    requestAnimationFrame(top);
    setTimeout(top, 350);
    setTimeout(top, 700);
  }
  d.onclose = () => { d.style.removeProperty('--kb'); d.style.removeProperty('--vvh'); };
  return d;
}
export const closeSheet = () => $('#sheet').close();
// Keeps an open sheet above the on-screen keyboard: its bottom sits on the top of the keyboard, and it is never
// taller than what is left, so the header with Cancel and Save stays in view.
const vv = globalThis.visualViewport;
function fit() {
  const d = document.getElementById('sheet');
  if (!vv || !d?.open) return;
  const kb = Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop));
  d.style.setProperty('--kb', kb + 'px');
  d.style.setProperty('--vvh', Math.round(vv.height) + 'px');
}
vv?.addEventListener('resize', fit);
vv?.addEventListener('scroll', fit);

export function download(name, text, type) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

// A round progress ring, filled by how much is done.
export function ring(done, total) {
  const r = 34, c = 2 * Math.PI * r, f = total ? done / total : 0;
  return `<svg class="ring" viewBox="0 0 84 84" aria-hidden="true"><circle cx="42" cy="42" r="${r}" class="track"/><circle cx="42" cy="42" r="${r}" class="fill" stroke-dasharray="${(c * f).toFixed(1)} ${c.toFixed(1)}"/></svg>`;
}
