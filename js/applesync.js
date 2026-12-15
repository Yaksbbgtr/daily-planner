// Two-way sync between Apple (Reminders, and the calendar events Daily Planner owns) and the planner's records.
// Pure: the `mac` cloud function calls reconcile() with what the Mac helper saw in Apple, the planner's linked
// records, and the last synced copy of each (base). It returns what to change on each side:
//   patches  - fields to set on planner records (only the fields Apple owns; planning fields are never touched)
//   creates  - new planner records for reminders made in Apple
//   ops      - changes for the helper to make in Apple
//   base     - the new last-synced copy, keyed by record id
//   notes    - what was skipped and why
// For each field: if only one side changed since base, that change wins; if both changed to different values,
// Apple wins and the planner's value is kept in a conflict note on the record, so nothing is lost silently.

export const KINDS = {
  // Apple Reminders <-> tasks. Apple is the source of truth for these fields.
  rem: { fields: ['title', 'notes', 'due', 'dueTime', 'prio', 'done', 'list'], k: 'task', prefix: 'r:' },
  // Events the planner made in Apple Calendar (focus blocks, events saved to an Apple calendar).
  cal: { fields: ['title', 'notes', 'date', 'time', 'end', 'cal'], k: 'event', prefix: 'c:' },
};

const day = (v) => (typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) ? v : null);
const hm = (v) => (typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : null);
const str = (v, n) => (typeof v === 'string' ? v : v == null ? '' : String(v)).slice(0, n);

// Values compared the same way on both sides. `done` is compared as a yes/no; the moment comes from its side.
export function norm(kind, x) {
  if (kind === 'rem') return {
    title: str(x.title, 300).trim() || 'Untitled', notes: str(x.notes, 4000).replace(/\s+$/, ''),
    due: day(x.due), dueTime: day(x.due) ? hm(x.dueTime) : null,
    prio: Number.isInteger(x.prio) ? Math.max(0, Math.min(3, x.prio)) : 0,
    done: !!x.done, list: str(x.list, 200) || null,
  };
  return {
    title: str(x.title, 300).trim() || 'Untitled', notes: str(x.notes, 4000).replace(/\s+$/, ''),
    date: day(x.date), time: hm(x.time), end: hm(x.end), cal: str(x.cal, 200) || null,
  };
}
// A planner record's view of the same fields. A starred task counts as high priority.
function fromRec(kind, r) {
  if (kind === 'rem') return norm(kind, { ...r, due: Object.hasOwn(r, 'due') ? r.due : r.date, prio: Math.max(r.star ? 3 : 0, r.prio || 0) });
  return norm(kind, { ...r, cal: r.acal });
}
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// What to write on the planner record for these Apple values.
function toRec(kind, v, apple) {
  if (kind === 'rem') {
    const out = { title: v.title, notes: v.notes, due: v.due, dueTime: v.dueTime, prio: v.prio, star: v.prio === 3, list: v.list };
    out.done = v.done ? apple?.done || Date.now() : null;
    if (apple && 'rrule' in apple) out.rtext = apple.rrule || null;
    if (apple?.listName) out.listName = apple.listName;
    return out;
  }
  return { title: v.title, notes: v.notes, date: v.date, time: v.time, end: v.end, acal: v.cal };
}

/**
 * @param kind      'rem' or 'cal'
 * @param apple     what the helper saw: [{ ext, rid?, ...fields, done? (ms), rrule?, listName? }]
 * @param complete  true when `apple` is everything in the synced lists or calendars (needed before deleting)
 * @param scope     ids of the lists or calendars being synced (an item outside them is left alone)
 * @param recs      planner records linked to Apple (src 'rem' for tasks, acal set for events), deleted ones included
 * @param base      { [recordId]: { ext, v } } last synced values
 * @param idFor     ext -> record id for a reminder made in Apple
 */
export function reconcile({ kind, apple, complete, scope, recs, base, idFor, now = Date.now(), defaultList = null }) {
  const K = KINDS[kind];
  const out = { patches: [], creates: [], ops: [], base: {}, dropBase: [], notes: [] };
  const inScope = (x) => !scope || scope.includes(kind === 'rem' ? x.list : x.cal);
  const recById = new Map(recs.map((r) => [r.id, r]));
  const recByExt = new Map(recs.filter((r) => r.ext && !r.del).map((r) => [r.ext, r]));
  const baseByExt = new Map(Object.entries(base).map(([id, b]) => [b.ext, { id, ...b }]));
  const seen = new Set();
  const conflict = (r, f, mine, theirs) => `Changed in both places: kept Apple's ${f} “${fmt(theirs)}”; Daily Planner had “${fmt(mine)}”.`;
  const gone = [];

  for (const a of apple) {
    if (!a?.ext || !inScope(a)) continue;
    const A = norm(kind, a);
    // Match: by the planner id it carries (made here), by its Apple id, or by the base entry.
    let r = (a.rid && recById.get(a.rid)) || recByExt.get(a.ext) || null;
    const b0 = baseByExt.get(a.ext);
    if (!r && b0) r = recById.get(b0.id) || { id: b0.id, del: 1 };
    if (r) seen.add(r.id);
    if (!r) {
      // New in Apple: a new planner record (only reminders; events the planner did not make stay read-only).
      if (kind !== 'rem' || A.done) continue;
      const id = idFor(a.ext);
      seen.add(id);
      out.creates.push({ id, k: K.k, src: 'rem', ext: a.ext, made: now, tags: [], checklist: [], date: null, time: null, ...toRec(kind, A, a) });
      out.base[id] = { ext: a.ext, v: A };
      continue;
    }
    const b = base[r.id]?.ext === a.ext ? base[r.id].v : null;
    if (r.del) {
      // Deleted in the planner. If Apple has not changed since, delete it there too; otherwise Apple wins and it
      // comes back.
      if (b && same(A, b)) { out.ops.push({ op: 'delete', ext: a.ext, rid: r.id }); out.dropBase.push(r.id); }
      else {
        out.creates.push({ id: r.id, k: K.k, ...(kind === 'rem' ? { src: 'rem', tags: [], checklist: [] } : {}), ext: a.ext, made: now, ...toRec(kind, A, a), revived: 'It was deleted here, but it changed in Apple afterwards, so it came back.' });
        out.base[r.id] = { ext: a.ext, v: A };
      }
      continue;
    }
    const P = fromRec(kind, r);
    const set = {}, toApple = {}, notes = [];
    if (!r.ext) set.ext = a.ext;
    for (const f of K.fields) {
      const av = A[f], pv = P[f], bv = b ? b[f] : undefined;
      if (same(av, pv)) continue;
      const aChanged = !b || !same(av, bv), pChanged = b && !same(pv, bv);
      if (aChanged && !pChanged) Object.assign(set, pick(toRec(kind, A, a), f, kind));
      else if (pChanged && !aChanged) toApple[f] = pv;
      else { Object.assign(set, pick(toRec(kind, A, a), f, kind)); notes.push(conflict(r, f, pv, av)); }
    }
    if (kind === 'rem' && 'rrule' in a && (r.rtext || null) !== (a.rrule || null)) set.rtext = a.rrule || null;
    // A repeating reminder that Apple moved on to its next date starts that time fresh: no progress, steps unticked.
    if (kind === 'rem' && b && (a.rrule || r.rtext) && !A.done && 'due' in set) Object.assign(set, { prog: 0, spent: 0, checklist: (r.checklist || []).map((x) => ({ ...x, on: false })) });
    if (notes.length) set.conflict = [...(Array.isArray(r.conflict) ? r.conflict : []), ...notes].slice(-5);
    if (Object.keys(set).length) out.patches.push({ id: r.id, u: r.u, set });
    if (Object.keys(toApple).length) out.ops.push({ op: 'update', ext: a.ext, rid: r.id, fields: toApple });
    // What Apple will have once the helper applies this.
    out.base[r.id] = { ext: a.ext, v: { ...A, ...toApple } };
  }

  // Linked records Apple did not report.
  for (const r of recs) {
    if (seen.has(r.id)) continue;
    const b = base[r.id];
    if (r.del) { if (b) out.dropBase.push(r.id); continue; }
    if (!r.ext) {
      // Made in the planner and not in Apple yet: create it there. It carries the planner id, so a lost reply
      // can't make a second copy.
      const P = fromRec(kind, r);
      const where = kind === 'rem' ? P.list || defaultList : P.cal;
      if (!where) { out.notes.push(`${r.id}: no list or calendar to put it in`); continue; }
      if (scope && !scope.includes(where) && kind === 'rem') { out.notes.push(`${r.id}: its list is not synced`); continue; }
      out.ops.push({ op: 'create', rid: r.id, fields: { ...P, ...(kind === 'rem' ? { list: where } : {}) } });
      continue;
    }
    if (!complete) continue;
    const P = fromRec(kind, r);
    if (scope && !scope.includes(kind === 'rem' ? P.list : P.cal)) continue;
    if (r.done && kind === 'rem') {
      // Finished long ago and out of Apple's recent list: keep it, just stop syncing it.
      out.patches.push({ id: r.id, u: r.u, set: { ext: null, src: null } });
      out.dropBase.push(r.id);
      continue;
    }
    if (b && same(P, b.v)) gone.push(r);
    else {
      // Gone from Apple but changed here since: keep it as a planner-only item.
      out.patches.push({ id: r.id, u: r.u, set: { ext: null, src: null, acal: kind === 'cal' ? null : undefined, conflict: [...(Array.isArray(r.conflict) ? r.conflict : []), 'Deleted in Apple after you changed it here, so it was kept here only.'].slice(-5) } });
      out.dropBase.push(r.id);
    }
  }
  // Deleted in Apple: delete here too, unless an unusual number vanished at once (a list hidden, an account signed
  // out), which is more likely a problem than a real cleanup.
  const linked = recs.filter((r) => r.ext && !r.del).length;
  if (gone.length > 5 && gone.length > linked * 0.3) out.notes.push(`${gone.length} items disappeared from Apple at once; not deleting any of them`);
  else for (const r of gone) { out.patches.push({ id: r.id, u: r.u, del: true }); out.dropBase.push(r.id); }
  return out;
}

const fmt = (v) => (v === true ? 'done' : v === false ? 'not done' : v == null || v === '' ? '(empty)' : String(v)).slice(0, 80);
// The planner fields behind one Apple field.
function pick(rec, f, kind) {
  if (kind === 'rem' && f === 'prio') return { prio: rec.prio, star: rec.star };
  if (kind === 'rem' && f === 'list') return { list: rec.list, ...(rec.listName ? { listName: rec.listName } : {}) };
  if (kind === 'cal' && f === 'cal') return { acal: rec.acal };
  return { [f]: rec[f] };
}
