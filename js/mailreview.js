// Email review: tasks made from email (mail/script.js -> add_mail) wait here until you keep or dismiss them.
// Deadlines are read out of the subject and the start of the email on this device; nothing from the email is sent
// to Claude or anywhere else for this. Replies in the same thread are shown as one.
import * as D from './dates.js';
import * as store from './store.js';
import * as M from './model.js';
import { parse } from './quickadd.js';
import { esc, sheet, toast } from './ui.js';

// Waiting for review: from email, not done, and not yet kept, planned or given a deadline by you.
export const waiting = (t) => !!t.mail && !t.done && !t.reviewed && !t.date && !M.dueOf(t);

// The thread an email belongs to, from its subject without Re:/Fwd: and its sender.
const subjectKey = (s) => String(s || '').toLowerCase().replace(/^\s*((re|fwd?|fw|aw)\s*(\[\d+\])?\s*:\s*)+/i, '').replace(/\s+/g, ' ').trim();
const sender = (t) => (String(t.notes || '').match(/^From (.*)$/m)?.[1] || '').toLowerCase().replace(/.*<([^>]+)>.*/, '$1').trim();
export function threads(tasks) {
  const map = new Map();
  for (const t of tasks.filter(waiting).sort((a, b) => (a.made || 0) - (b.made || 0))) {
    const k = subjectKey(t.title) + '|' + sender(t);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(t);
  }
  // The newest email of each thread leads; the rest are the earlier ones in it.
  return [...map.values()].map((l) => ({ lead: l[l.length - 1], rest: l.slice(0, -1) })).sort((a, b) => (b.lead.made || 0) - (a.lead.made || 0));
}

// A deadline in the email: the earliest date on a line that says due, deadline, by, before or until, counted from
// the day the email came. Returns { due, dueTime, line } or null.
const CUE = /\b(due|deadline|by|before|until|no later than|closes?|submit|rsvp|register)\b/i;
export function deadline(t) {
  const sent = t.made ? D.iso(new Date(t.made)) : D.iso();
  const body = String(t.notes || '').replace(/^(From|To) .*$/gm, '');
  const lines = [t.title || '', ...body.split(/\n+|(?<=[.!?])\s+/)].map((l) => l.trim()).filter((l) => l && l.length < 300).slice(0, 60);
  let best = null;
  for (const line of lines) {
    if (!CUE.test(line) && line !== t.title) continue;
    const norm = line.replace(/\b(deadline\s*:?|no later than|before|until|closes?\s+(on)?)\s+/gi, 'due ').replace(/\bdue\s+(on|by)\s+/gi, 'due ');
    const p = parse(' ' + norm.replace(/[.!?,;:]+$/, '') + ' ', sent);
    const d = p.due || (CUE.test(line) || line === t.title ? p.date : null);
    if (!d || d < sent || d > D.addDays(sent, 366)) continue;
    if (!best || d < best.due) best = { due: d, dueTime: p.dueTime || null, line: line.slice(0, 140) };
  }
  return best;
}

export function count() { return threads(store.all('task')).length; }

export function open() {
  const list = threads(store.all('task'));
  const rows = list.map(({ lead, rest }, i) => {
    const dl = deadline(lead) || rest.map(deadline).find(Boolean);
    const from = String(lead.notes || '').match(/^From (.*)$/m)?.[1]?.replace(/<.*>/, '').trim() || '';
    return { lead, rest, dl, html: `<li class="mailrow" data-i="${i}"><div class="mtop"><b dir="auto">${esc(lead.title)}</b>${rest.length ? `<span class="chip">${rest.length + 1} in thread</span>` : ''}</div>
      <span class="hint">${esc(from)}${lead.made ? ` · ${esc(D.friendly(D.iso(new Date(lead.made))))}` : ''}${lead.mail ? ` · <a href="${esc(lead.mail)}" target="_blank" rel="noopener">Open email</a>` : ''}</span>
      ${dl ? `<label class="check"><input type="checkbox" data-dl checked> Deadline ${esc(D.friendly(dl.due))}${dl.dueTime ? ` ${esc(D.time(dl.dueTime))}` : ''} <span class="hint">“${esc(dl.line)}”</span></label>` : ''}
      <div class="movebtns" role="group"><button type="button" data-v="keep" aria-pressed="false">Keep</button><button type="button" data-v="today" aria-pressed="false">Do today</button><button type="button" data-v="drop" aria-pressed="false">Not a task</button><button type="button" data-v="" aria-pressed="true">Decide later</button></div></li>` };
  });
  sheet('From email', list.length
    ? `<p class="hint">Emails that look like something to do. Keep the ones that are. Deadlines are found on this device; nothing here is sent to Claude.</p><ul class="rows card mailreview">${rows.map((r) => r.html).join('')}</ul>`
    : '<p class="hint">Nothing from email to review.</p>', {
    save: list.length ? 'Save' : 'Done',
    setup: (f) => f.addEventListener('click', (e) => {
      const b = e.target.closest('.movebtns button');
      if (b) b.parentElement.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', x === b));
    }),
    on: { save: (f) => {
      let kept = 0, dropped = 0;
      const undo = store.change(() => {
        for (const li of f.querySelectorAll('.mailrow')) {
          const r = rows[+li.dataset.i], v = li.querySelector('.movebtns [aria-pressed=true]')?.dataset.v;
          if (!v) continue;
          const t = store.get(r.lead.id);
          if (!t) continue;
          // The earlier emails in the thread are the same task: they go, with the lead kept or dropped.
          r.rest.forEach((x) => store.get(x.id) && store.remove(x.id));
          if (v === 'drop') { store.remove(t.id); dropped++; continue; }
          const useDl = r.dl && li.querySelector('[data-dl]')?.checked;
          let nt = { ...t, reviewed: true, ...(useDl ? { kind: 'due', due: r.dl.due, ...(r.dl.dueTime ? { dueTime: r.dl.dueTime } : {}) } : {}) };
          if (v === 'today') nt = M.moveTo(nt, D.iso());
          store.put(nt); kept++;
        }
      });
      if (kept || dropped) toast([kept && `Kept ${kept}`, dropped && `Dismissed ${dropped}`].filter(Boolean).join(', '), undo);
    } },
  });
}
