// The Mac helper's partner in the cloud. Every minute or so the helper (mac/main.swift) sends what it sees in Apple
// Calendar and Apple Reminders, signed with its Mac key. This function:
//   - stores the calendar feed for the app (as put_apple did) and notes when the Mac last checked in;
//   - merges Apple Reminders with the planner's tasks, both ways (js/applesync.js, the same file the tests use);
//   - does the same for events the planner made in Apple Calendar (Focus Blocks, events saved to an Apple calendar);
//   - answers with the changes the helper should make in Apple.
// Apple is the source of truth for reminders; the planner's own fields (planned day, estimate, focus time) stay here.
// Deployed by supabase/setup-mac.sh, which copies js/applesync.js into ./lib first.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { reconcile } from './lib/applesync.js';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const hex = async (s: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');
const isDay = (v: unknown) => typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v);
type Rec = Record<string, unknown> & { id: string; u?: number; del?: number };

Deno.serve(async (req) => {
  if (req.method !== 'POST') return reply({ error: 'POST only' }, 405);
  const body = await req.json().catch(() => null);
  if (!body || typeof body.key !== 'string' || !/^[0-9a-f]{64}$/.test(body.key)) return reply({ error: 'unknown key' }, 401);
  const { data: k } = await db.from('feed_keys').select('user_id').eq('key_hash', await hex(body.key)).maybeSingle();
  const who = k?.user_id as string | undefined;
  if (!who) return reply({ error: 'unknown key' }, 401);
  if (JSON.stringify(body).length > 6_000_000) return reply({ error: 'too big' }, 413);

  const now = Date.now();
  const info = {
    lists: Array.isArray(body.lists) ? body.lists.slice(0, 200) : [],
    cals: Array.isArray(body.cals) ? body.cals.slice(0, 200) : [],
    errors: Array.isArray(body.errors) ? body.errors.slice(0, 20).map((e: unknown) => String(e).slice(0, 300)) : [],
    access: body.access && typeof body.access === 'object' ? body.access : {},
    version: String(body.version || '').slice(0, 20),
  };
  // The calendar feed, only when it changed (the helper knows), plus the check-in on every call.
  const row: Record<string, unknown> = { user_id: who, seen: new Date(now).toISOString(), info };
  if (body.feed && Array.isArray(body.feed.events)) { row.data = { v: 1, events: body.feed.events }; row.updated = new Date(now).toISOString(); }
  const { data: had } = await db.from('apple').select('user_id').eq('user_id', who).maybeSingle();
  if (!had && !row.data) row.data = { v: 1, events: [] };
  const up = had ? await db.from('apple').update(row).eq('user_id', who) : await db.from('apple').insert(row);
  if (up.error) return reply({ error: 'could not save' }, 500);

  const { data: baseRows } = await db.from('apple_base').select('id,kind,ext,v').eq('user_id', who);
  const base = { rem: {} as Record<string, { ext: string; v: unknown }>, cal: {} as Record<string, { ext: string; v: unknown }> };
  for (const b of baseRows || []) base[b.kind as 'rem' | 'cal'][b.id] = { ext: b.ext, v: b.v };
  const { data: linked, error: le } = await db.rpc('apple_linked', { who, ids: [...Object.keys(base.rem), ...Object.keys(base.cal)] });
  if (le) return reply({ error: 'could not read' }, 500);
  const recs = (linked || []) as Rec[];
  const settings = (recs.find((r) => r.id === 'settings') || {}) as Record<string, unknown>;
  const ops: unknown[] = [];
  const notes: string[] = [];
  const writes: unknown[] = [];
  const baseUp: unknown[] = [];
  const baseDrop: string[] = [];

  const merge = async (kind: 'rem' | 'cal', apple: Record<string, unknown>[], complete: boolean, scope: string[] | null, mine: Rec[], extra = {}) => {
    const ids = new Map<string, string>();
    for (const a of apple) if (typeof a.ext === 'string') ids.set(a.ext, 'r:' + (await hex(a.ext)).slice(0, 24));
    const out = reconcile({ kind, apple, complete, scope, recs: mine, base: base[kind], idFor: (e: string) => ids.get(e)!, now, ...extra });
    ops.push(...out.ops.map((o: Record<string, unknown>) => ({ ...o, kind })));
    notes.push(...out.notes);
    for (const p of out.patches) writes.push(p);
    for (const c of out.creates) writes.push({ create: c });
    for (const [id, b] of Object.entries(out.base)) baseUp.push({ user_id: who, id, kind, ext: (b as { ext: string }).ext, v: (b as { v: unknown }).v });
    baseDrop.push(...out.dropBase);
  };

  // Reminders: only once switched on in the app, and only the lists picked there (all lists if none picked).
  if (settings.remOn && Array.isArray(body.reminders)) {
    const lists = info.lists.map((l: { id?: string }) => l.id).filter(Boolean) as string[];
    const picked = Array.isArray(settings.remLists) ? (settings.remLists as string[]).filter((x) => lists.includes(x)) : lists;
    const dflt = typeof settings.remDefault === 'string' && lists.includes(settings.remDefault) ? settings.remDefault : picked[0] || null;
    const mine = recs.filter((r) => r.id !== 'settings' && (r.src === 'rem' || (r.del && base.rem[r.id])));
    await merge('rem', body.reminders.slice(0, 5000), !!body.remComplete, picked, mine, { defaultList: dflt });
  }
  // Calendar events the planner owns, within the window the helper reads (31 days back, a year ahead).
  if (Array.isArray(body.events)) {
    const lo = new Date(now - 30 * 864e5).toISOString().slice(0, 10), hi = new Date(now + 365 * 864e5).toISOString().slice(0, 10);
    const mine = recs.filter((r) => r.id !== 'settings' && ((r.del && base.cal[r.id]) || (r.k === 'event' && r.acal && !r.rule && !(isDay(r.endDate) && (r.endDate as string) > (r.date as string)) && isDay(r.date) && (r.date as string) >= lo && (r.date as string) <= hi)));
    await merge('cal', body.events.slice(0, 5000), !!body.calComplete, null, mine);
  }

  let skipped: string[] = [];
  if (writes.length) {
    const { data, error } = await db.rpc('apple_patch', { who, rows: writes });
    if (error) return reply({ error: 'could not write' }, 500);
    skipped = data || [];
  }
  // A record changed in the app while this ran keeps its old base, so the next run merges that change instead of
  // mistaking it for an older value.
  const keep = baseUp.filter((b) => !skipped.includes((b as { id: string }).id));
  if (keep.length) await db.from('apple_base').upsert(keep);
  if (baseDrop.length) await db.from('apple_base').delete().eq('user_id', who).in('id', baseDrop);
  if (notes.length) await db.from('apple').update({ info: { ...info, notes: notes.slice(0, 20) } }).eq('user_id', who);

  // The app's Refresh button asks for a quick turn; otherwise once a minute.
  const asked = Number(settings.refreshAt) || 0;
  const sendOps = ops.filter((o) => !skipped.includes((o as { rid?: string }).rid || ''));
  const remLists = Array.isArray(settings.remLists) ? settings.remLists : null;
  return reply({ ops: sendOps, remOn: !!settings.remOn, remLists, focus: settings.focusOn ? 'Focus Blocks' : null, next: now - asked < 120000 ? 10 : 60 });
});
