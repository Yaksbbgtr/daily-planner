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
const out = path.resolve(opt('--out') || path.join(ROOT, 'harness', 'out', stamp()));
fs.mkdirSync(out, { recursive: true });
const server = live ? null : await serve();
const base = live ? LIVE : server.url;
const results = [];
let failed = 0;

for (const s of scenarios) {
  const devices = (opt('--device') || (s.devices || ['phone']).join(',')).split(',').filter((d) => !s.devices || s.devices.includes(d) || opt('--device'));
  for (const name of devices) {
    let dev;
    try { dev = await openDevice(name, { base, local: !live, scenario: s, out }); }
    catch (e) { console.log(`\n▶ ${s.name} on ${name}\n  ✗ could not start the device: ${e.message}`); results.push({ scenario: s.name, file: s.file, device: name, ok: false, steps: [], errors: [e.message], blockedRequests: [], finalScreenshot: '' }); failed++; continue; }
    dev.label = `${s.name}-${name}`;
    const res = { scenario: s.name, file: s.file, device: name, steps: [], ok: true };
    console.log(`\n▶ ${s.name} on ${name}${live ? ' (LIVE site)' : ''}${s.about ? ' — ' + s.about : ''}`);
    for (const [i, st] of (s.steps || []).entries()) {
      if (st.only && !st.only.includes(name)) continue;
      const kind = st.do || st.check, args = { ...st };
      const t0 = Date.now();
      let msg = '', ok = true;
      const fn = dev.wd ? ACTIONS[kind].wd : ACTIONS[kind].run;
      if (!fn) {
        // A check that can't run here is skipped; an action that can't, ends this device's run (later steps depend on it).
        console.log(`  – ${i + 1}. ${kind}: not available on ${name}${st.check ? ', skipped' : '; the rest of this scenario is skipped here'}`);
        res.steps.push({ n: i + 1, [st.check ? 'check' : 'do']: kind, ok: true, skipped: true, msg: 'not available on this device' });
        if (st.check) continue;
        res.skipped = true; break;
      }
      try { msg = (await fn(dev, args)) || ''; } catch (e) { ok = false; msg = e.message.split('\n')[0]; }
      const step = { n: i + 1, [st.check ? 'check' : 'do']: kind, args: Object.fromEntries(Object.entries(st).filter(([k]) => !['do', 'check'].includes(k))), ok, msg: String(msg).slice(0, 400), ms: Date.now() - t0 };
      if (!ok || st.shot) step.screenshot = await shot(dev, `${i + 1}-${kind}${ok ? '' : '-FAILED'}`);
      res.steps.push(step);
      console.log(`  ${ok ? '✓' : '✗'} ${i + 1}. ${st.check ? 'check ' : ''}${kind} ${JSON.stringify(step.args)}${msg ? ' → ' + String(msg).slice(0, 160) : ''}`);
      if (!ok) { res.ok = false; break; } // later steps usually depend on this one
    }
    res.finalScreenshot = await shot(dev, 'end');
    res.errors = dev.errors;
    res.blockedRequests = [...new Set(dev.blocked)];
    if (dev.errors.length) { res.ok = false; console.log('  ✗ JavaScript errors: ' + dev.errors.slice(0, 5).join(' | ')); }
    if (res.blockedRequests.length) console.log(`  ! blocked ${res.blockedRequests.length} request(s) to outside sites (the safety guard): ${res.blockedRequests.slice(0, 3).join(', ')}`);
    console.log(`  ${res.ok ? (res.skipped ? 'PASS (partly skipped)' : 'PASS') : 'FAIL'} — screenshot: ${res.finalScreenshot}`);
    if (!res.ok) failed++;
    results.push(res);
    await dev.close();
  }
}
server?.close();

const md = [`# Harness run ${path.basename(out)}`, '', `Base: ${base}`, '', ...results.flatMap((r) => [
  `## ${r.ok ? 'PASS' : 'FAIL'}: ${r.scenario} on ${r.device}`, '',
  ...r.steps.map((s) => `- ${s.ok ? '✓' : '✗'} ${s.n}. ${s.check ? 'check ' + s.check : s.do} \`${JSON.stringify(s.args)}\`${s.msg ? ' → ' + s.msg : ''}${s.screenshot ? ` ([shot](${path.basename(s.screenshot)}))` : ''}`),
  r.errors.length ? `- ✗ JavaScript errors: ${r.errors.join(' | ')}` : '', r.blockedRequests.length ? `- blocked outside requests: ${r.blockedRequests.join(', ')}` : '',
  `- final screenshot: ${path.basename(r.finalScreenshot)}`, ''])];
fs.writeFileSync(path.join(out, 'report.md'), md.join('\n'));
fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify(results, null, 1));
console.log(`\n${results.length - failed}/${results.length} passed. Report: ${path.join(out, 'report.md')}`);
process.exit(failed ? 1 : 0);
