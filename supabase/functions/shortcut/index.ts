// Siri's "Add a task" shortcut sends what you said here, signed with its Shortcut key, and the task is saved without
// opening the app. The same parser and task shape as the Add box (js/quickadd.js, copied into ./lib by
// supabase/setup-shortcut.sh), so "call mom tomorrow 3pm" lands exactly as if typed. With Apple Reminders switched
// on, the task goes to your default list, as the Add box does; the Mac helper makes the reminder.
// Asks: { key, text, time?, today? } (today: the phone's date, yyyy-MM-dd, so "tomorrow" means your tomorrow).
// Answers: { said } for Siri to say, or { error, said }.
import { createClient } from 'npm:@supabase/supabase-js@2';
import { parse, withTime, taskFrom } from './lib/quickadd.js';
import { friendly, time as clock, iso } from './lib/dates.js';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
const reply = (body: Record<string, unknown>, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const fail = (error: string, said: string, status: number) => reply({ error, said }, status);
const hex = async (s: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');
const isDay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v);

Deno.serve(async (req) => {
  if (req.method !== 'POST') return fail('POST only', 'That did not work.', 405);
  const body = await req.json().catch(() => null);
  const key = String(body?.key || '').trim();
  if (!/^[0-9a-f]{64}$/.test(key)) return fail('unknown key', 'The shortcut needs its key. Set it up again from Settings, Shortcuts and Siri.', 401);
  const { data: k } = await db.from('shortcut_keys').select('user_id').eq('key_hash', await hex(key)).maybeSingle();
  const who = k?.user_id as string | undefined;
  if (!who) return fail('unknown key', 'That key is not set up. Set the shortcut up again from Settings, Shortcuts and Siri.', 401);

  const text = withTime(String(body.text || '').slice(0, 500), String(body.time || '').slice(0, 60));
  if (!text) return fail('nothing to add', 'There was nothing to add.', 400);
  const today = isDay(body.today) ? body.today : iso();
  const p = parse(text, today);
  if (!p.title) return fail('nothing to add', 'There was nothing to add.', 400);

  // Apple Reminders, when on: the default list, as in the Add box.
  const { data: linked, error: le } = await db.rpc('apple_linked', { who, ids: [] });
  if (le) return fail('could not read', 'Sorry, the task was not saved. Try again.', 500);
  const s = ((linked || []) as Record<string, unknown>[]).find((r) => r.id === 'settings') || {};
  let rem = {};
  if (s.remOn && typeof s.remDefault === 'string') {
    const { data: a } = await db.from('apple').select('info').eq('user_id', who).maybeSingle();
    const list = ((a?.info?.lists || []) as { id?: string; title?: string }[]).find((l) => l.id === s.remDefault);
    rem = { src: 'rem', list: s.remDefault, listName: list?.title || null };
  }
  const id = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  const rec = taskFrom({ ...p, title: p.title.slice(0, 300) }, { id, made: Date.now(), rem });
  const { data: skipped, error } = await db.rpc('apple_patch', { who, rows: [{ create: rec }] });
  if (error || (skipped || []).length) return fail('could not save', 'Sorry, the task was not saved. Try again.', 500);

  const when = rec.due ? `due ${friendly(rec.due, today)}${rec.dueTime ? ' at ' + clock(rec.dueTime) : ''}` : rec.date ? `${friendly(rec.date, today)}${rec.time ? ' at ' + clock(rec.time) : ''}` : '';
  return reply({ said: `Added ${rec.title}${when ? ', ' + when.charAt(0).toLowerCase() + when.slice(1) : ''}.`, id });
});
