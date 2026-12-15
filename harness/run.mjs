#!/usr/bin/env node
// Runs harness scenarios on real browsers and writes a report an AI session (or a person) can read and act on.
//   npm run harness -- harness/scenarios/add-task.json            one scenario, on its devices
//   npm run harness -- harness/scenarios                          every scenario in the folder
//   npm run harness -- --steps '[{"do":"open","route":"#/tasks"},{"check":"see","text":"Tasks"}]'
//   options: --device phone,safari,mac   --live (the deployed site instead of this checkout)   --out <dir>
//   npm run harness -- --list           every action and check (from harness/actions.mjs)
// Full guide: docs/HARNESS.md
import fs from 'node:fs';
import path from 'node:path';
import { ACTIONS, checkStep } from './actions.mjs';
import { ROOT, LIVE, DEVICES, serve, openDevice, shot, stamp } from './lib.mjs';
import { project, testSession } from './cloud.mjs';

const argv = process.argv.slice(2);
const opt = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
const flag = (k) => argv.includes(k);

if (flag('--list')) {
  for (const [n, a] of Object.entries(ACTIONS)) console.log(`${a.check ? 'check' : 'do   '} ${n.padEnd(11)} ${a.does}\n${Object.entries(a.params).map(([p, d]) => `              ${p}: ${d}`).join('\n')}`);
  console.log('\nDevices: ' + Object.entries(DEVICES).map(([k, d]) => `${k} (${d.about})`).join('; '));
  process.exit(0);
}

const scenarios = [];
if (opt('--steps')) scenarios.push({ name: 'inline', steps: JSON.parse(opt('--steps')), file: '(inline)' });
for (const a of argv.filter((x, i) => !x.startsWith('--') && !['--steps', '--device', '--out'].includes(argv[i - 1]))) {
  const p = path.resolve(a);
  const files = fs.statSync(p).isDirectory() ? fs.readdirSync(p).filter((f) => f.endsWith('.json')).sort().map((f) => path.join(p, f)) : [p];
  for (const f of files) scenarios.push({ name: path.basename(f, '.json'), ...JSON.parse(fs.readFileSync(f, 'utf8')), file: path.relative(ROOT, f) });
}
if (!scenarios.length) { console.error('Nothing to run. Give a scenario file or folder, or --steps. See docs/HARNESS.md'); process.exit(2); }

// Validate everything first, so a typo doesn't cost a browser run.
const problems = scenarios.flatMap((s) => (s.steps || []).map((st, i) => checkStep(st, i)).filter(Boolean).map((m) => `${s.name}: ${m}`));
if (problems.length) { console.error(problems.join('\n')); process.exit(2); }

const live = flag('--live');
// --cloud: sync through the real Supabase project as the TEST account (see harness/cloud.mjs). Started by the owner.
const cloud = flag('--cloud') ? project() : null;
if (cloud && live) { console.error('--cloud runs this checkout against the real project; it cannot be combined with --live'); process.exit(2); }
const out = path.resolve(opt('--out') || path.join(ROOT, 'harness', 'out', stamp()));
fs.mkdirSync(out, { recursive: true });
const server = live ? null : await serve({ localConfig: !cloud });
const base = live ? LIVE : server.url;
const results = [];
let failed = 0;

// {run} in any step text becomes this run's id, so cloud scenarios can tell their own records from earlier runs'.
const RUN = stamp().slice(5).replace(/[-T]/g, '');
const fill = (v) => (typeof v === 'string' ? v.replaceAll('{run}', RUN) : Array.isArray(v) ? v.map(fill) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fill(x)])) : v);

// Runs one scenario on a group of devices. Normally each device is its own group (the scenario runs on each in turn);
// with "together": true all devices are open at once and each step runs on the devices it names in "only" (default all),
// e.g. add on the phone, then see it arrive on the Mac.
async function runGroup(s, names) {
  const devs = [];
  const res = { scenario: s.name, file: s.file, device: names.join('+'), steps: [], ok: true, errors: [], blockedRequests: [], shots: [] };
  console.log(`\n▶ ${s.name} on ${names.join(' + ')}${live ? ' (LIVE site)' : ''}${cloud ? ' (CLOUD: test account)' : ''}${s.about ? ' — ' + s.about : ''}`);
  for (const name of names) {
    try {
      const c = cloud ? { origin: cloud.origin, session: await testSession() } : null;
      const dev = await openDevice(name, { base, local: !live && !cloud, scenario: s, out, cloud: c });
      dev.label = `${s.name}-${name}`; devs.push(dev);
    } catch (e) { console.log(`  ✗ could not start ${name}: ${e.message}`); res.ok = false; res.errors.push(e.message); }
  }
  if (res.ok) {
    steps: for (const [i, raw] of (s.steps || []).entries()) {
      const st = fill(raw), kind = st.do || st.check;
      for (const dev of devs.filter((d) => !st.only || st.only.includes(d.name))) {
        const fn = dev.wd ? ACTIONS[kind].wd : ACTIONS[kind].run;
        const who = devs.length > 1 ? `[${dev.name}] ` : '';
        if (!fn) {
          // A check that can't run here is skipped; an action that can't ends the run (later steps depend on it).
          console.log(`  – ${i + 1}. ${who}${kind}: not available on ${dev.name}${st.check ? ', skipped' : '; the rest of this scenario is skipped here'}`);
          res.steps.push({ n: i + 1, device: dev.name, [st.check ? 'check' : 'do']: kind, ok: true, skipped: true, msg: 'not available on this device' });
          if (st.check) continue;
          res.skipped = true; break steps;
        }
        const t0 = Date.now(); let msg = '', ok = true;
        try { msg = (await fn(dev, st)) || ''; } catch (e) { ok = false; msg = e.message.split('\n')[0]; }
        const step = { n: i + 1, device: dev.name, [st.check ? 'check' : 'do']: kind, args: Object.fromEntries(Object.entries(st).filter(([k]) => !['do', 'check'].includes(k))), ok, msg: String(msg).slice(0, 400), ms: Date.now() - t0 };
        if (!ok || st.shot) step.screenshot = await shot(dev, `${i + 1}-${kind}${ok ? '' : '-FAILED'}`);
        res.steps.push(step);
        console.log(`  ${ok ? '✓' : '✗'} ${i + 1}. ${who}${st.check ? 'check ' : ''}${kind} ${JSON.stringify(step.args)}${msg ? ' → ' + String(msg).slice(0, 160) : ''}`);
        if (!ok) { res.ok = false; break steps; } // later steps usually depend on this one
      }
    }
  }
  for (const dev of devs) {
    res.shots.push(await shot(dev, 'end'));
    res.errors.push(...dev.errors.map((e) => `${dev.name}: ${e}`));
    res.blockedRequests.push(...dev.blocked);
    await dev.close();
  }
  res.blockedRequests = [...new Set(res.blockedRequests)];
  res.finalScreenshot = res.shots.join(', ');
  if (devs.some((d) => d.errors.length)) { res.ok = false; console.log('  ✗ JavaScript errors: ' + res.errors.slice(0, 5).join(' | ')); }
  if (res.blockedRequests.length) console.log(`  ! blocked ${res.blockedRequests.length} request(s) by the safety guard: ${res.blockedRequests.slice(0, 3).join(', ')}`);
  console.log(`  ${res.ok ? (res.skipped ? 'PASS (partly skipped)' : 'PASS') : 'FAIL'} — screenshots: ${res.finalScreenshot}`);
  if (!res.ok) failed++;
  results.push(res);
}

for (const s of scenarios) {
  if (s.cloud && !cloud) { console.log(`\n– ${s.name}: a cloud scenario; run it with npm run harness:cloud (the owner starts those)`); continue; }
  const names = (opt('--device') || (s.devices || ['phone']).join(',')).split(',');
  if (s.together) await runGroup(s, names);
  else for (const name of names) await runGroup(s, [name]);
}
server?.close();

const md = [`# Harness run ${path.basename(out)}`, '', `Base: ${base}`, '', ...results.flatMap((r) => [
  `## ${r.ok ? 'PASS' : 'FAIL'}: ${r.scenario} on ${r.device}`, '',
  ...r.steps.map((s) => `- ${s.ok ? '✓' : '✗'} ${s.n}. ${r.device.includes('+') ? `[${s.device}] ` : ''}${s.check ? 'check ' + s.check : s.do} \`${JSON.stringify(s.args)}\`${s.msg ? ' → ' + s.msg : ''}${s.screenshot ? ` ([shot](${path.basename(s.screenshot)}))` : ''}`),
  r.errors.length ? `- ✗ JavaScript errors: ${r.errors.join(' | ')}` : '', r.blockedRequests.length ? `- blocked outside requests: ${r.blockedRequests.join(', ')}` : '',
  `- final screenshots: ${r.shots.map((x) => path.basename(x)).join(', ')}`, ''])];
fs.writeFileSync(path.join(out, 'report.md'), md.join('\n'));
fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify(results, null, 1));
console.log(`\n${results.length - failed}/${results.length} passed. Report: ${path.join(out, 'report.md')}`);
process.exit(failed ? 1 : 0);
