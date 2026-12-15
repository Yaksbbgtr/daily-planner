#!/usr/bin/env node
// Writes docs/HARNESS-ACTIONS.md from the action registry (harness/actions.mjs) and the device list (harness/lib.mjs).
// Never edit that file by hand: change the registry and run `npm run harness:docs`. tests/harness.test.js fails
// when the file is out of date.
import fs from 'node:fs';
import path from 'node:path';
import { ACTIONS } from './actions.mjs';
import { ROOT, DEVICES, ROUTES } from './lib.mjs';

export function actionsDoc() {
  const row = ([n, a]) => `| \`${n}\` | ${a.does} | ${Object.entries(a.params).map(([p, d]) => `\`${p}\`: ${d}`).join('<br>') || '–'} | ${a.wd ? 'yes' : 'no'} |`;
  const list = Object.entries(ACTIONS);
  return ['# Harness actions and checks', '', '<!-- Made by `npm run harness:docs` from harness/actions.mjs. Do not edit by hand. -->', '',
    'Use actions as `{"do": "<name>", ...params}` and checks as `{"check": "<name>", ...params}` in a scenario\'s `steps`.',
    'Any step may also have `"only": ["phone"]` (run on those devices only), `"shot": true` (screenshot after it) and `"note"`.', '',
    '## Actions', '', '| Name | What it does | Parameters | Real Safari |', '|---|---|---|---|', ...list.filter(([, a]) => !a.check).map(row), '',
    '## Checks', '', '| Name | What it checks | Parameters | Real Safari |', '|---|---|---|---|', ...list.filter(([, a]) => a.check).map(row), '',
    '## Devices', '', ...Object.entries(DEVICES).map(([k, d]) => `- \`${k}\`: ${d.about}`), '',
    '## Routes', '', ROUTES.map((r) => `\`${r}\``).join(' · '), ''].join('\n');
}
if (process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))) {
  fs.writeFileSync(path.join(ROOT, 'docs', 'HARNESS-ACTIONS.md'), actionsDoc());
  console.log('wrote docs/HARNESS-ACTIONS.md');
}
