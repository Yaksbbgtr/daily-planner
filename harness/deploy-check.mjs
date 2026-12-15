#!/usr/bin/env node
// After a push to main: waits until GitHub Pages serves this checkout's app-version, then runs the smoke scenario
// against the LIVE site (signed out, in fresh browsers; the safety guard blocks any request to outside sites).
//   npm run harness:deploy            (gives up after 10 minutes; Pages usually takes 20-60 s, its CDN up to 10 min)
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { ROOT, LIVE } from './lib.mjs';

const want = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8').match(/name="app-version" content="([^"]+)"/)?.[1];
if (!want) { console.error('No app-version in index.html'); process.exit(2); }
const t0 = Date.now();
let live = null;
while (Date.now() - t0 < 10 * 60000) {
  try {
    const html = await (await fetch(`${LIVE}?check=${Date.now()}`, { cache: 'no-store' })).text();
    live = html.match(/name="app-version" content="([^"]+)"/)?.[1] || null;
  } catch (e) { live = 'unreachable: ' + e.message; }
  if (live === want) break;
  console.log(`live is ${live}, waiting for ${want}…`);
  await new Promise((r) => setTimeout(r, 10000));
}
if (live !== want) { console.error(`✗ After 10 minutes the live site still shows ${live}, not ${want}. Check: gh api repos/Yaksbbgtr/daily-planner/pages/builds/latest`); process.exit(1); }
console.log(`✓ ${LIVE} is serving ${want} (${Math.round((Date.now() - t0) / 1000)} s). Running the smoke scenario on the live site…`);
const r = spawnSync(process.execPath, [path.join(ROOT, 'harness/run.mjs'), '--live', path.join(ROOT, 'harness/scenarios/smoke.json')], { stdio: 'inherit' });
process.exit(r.status);
