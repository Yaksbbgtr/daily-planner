// Cloud runs: the app syncing through the REAL Supabase project, signed in as the dedicated TEST account
// (planner-test@example.com, created by the owner 2026-12-15; row-level security keeps it apart from the owner's data,
// and it is not on the Claude allowlist). The password lives only in the macOS Keychain item "Daily Planner test
// account". Cloud runs are started by the OWNER (`npm run harness:cloud -- ...`), never by Claude on its own,
// because they sign in with a password on the live project.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './lib.mjs';

export const TEST_EMAIL = 'planner-test@example.com';
const KEYCHAIN = 'Daily Planner test account';

export function project() {
  const cfg = fs.readFileSync(path.join(ROOT, 'js', 'config.js'), 'utf8');
  const url = cfg.match(/url:\s*'([^']+)'/)?.[1], key = cfg.match(/key:\s*'([^']+)'/)?.[1];
  if (!url || !key) throw new Error('js/config.js names no Supabase project');
  return { url, key, origin: new URL(url).origin };
}

// One fresh session per device (so two devices never share a refresh token).
export async function testSession() {
  const { url, key } = project();
  let password;
  try { password = execFileSync('security', ['find-generic-password', '-s', KEYCHAIN, '-a', TEST_EMAIL, '-w'], { encoding: 'utf8' }).trim(); }
  catch { throw new Error(`No Keychain item "${KEYCHAIN}" for ${TEST_EMAIL}`); }
  const r = await fetch(`${url}/auth/v1/token?grant_type=password`, { method: 'POST', headers: { apikey: key, 'content-type': 'application/json' }, body: JSON.stringify({ email: TEST_EMAIL, password }) });
  const s = await r.json();
  if (!r.ok) throw new Error('Test account sign-in failed: ' + (s.error_description || s.msg || r.status));
  if (s.user?.email !== TEST_EMAIL) throw new Error('Signed in as the wrong account; refusing to continue');
  return { ...s, expires_at: s.expires_at || Math.floor(Date.now() / 1000) + s.expires_in };
}

// Marks every live record of the TEST account deleted (the app's own way: a newer tombstone through push()).
export async function resetTestAccount() {
  const { url, key } = project();
  const s = await testSession();
  const h = { apikey: key, authorization: `Bearer ${s.access_token}`, 'content-type': 'application/json' };
  const rows = await (await fetch(`${url}/rest/v1/records?select=body`, { headers: h })).json();
  const live = rows.map((x) => x.body).filter((b) => b && !b.del);
  const u = Date.now();
  for (let i = 0; i < live.length; i += 500) {
    const batch = live.slice(i, i + 500).map((b) => ({ id: b.id, k: b.k, u, del: 1 }));
    const r = await fetch(`${url}/rest/v1/rpc/push`, { method: 'POST', headers: h, body: JSON.stringify({ rows: batch }) });
    if (!r.ok) throw new Error('reset failed: ' + (await r.text()));
  }
  return live.length;
}

if (process.argv[1]?.endsWith('cloud.mjs') && process.argv[2] === 'reset') {
  console.log(`Test account: marked ${await resetTestAccount()} record(s) deleted.`);
}
