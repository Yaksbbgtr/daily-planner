// Keeps the harness honest without opening a browser: every action is documented, every scenario only uses
// actions and parameters that exist, and docs/HARNESS-ACTIONS.md matches the registry.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ACTIONS, checkStep } from '../harness/actions.mjs';
import { actionsDoc } from '../harness/docs.mjs';
import { ROOT } from '../harness/lib.mjs';

test('every harness action says what it does and takes a run function', () => {
  for (const [n, a] of Object.entries(ACTIONS)) {
    assert.ok(a.does && a.does.length > 10, `${n} needs a "does" description`);
    assert.equal(typeof a.run, 'function', `${n} needs run()`);
    assert.equal(typeof a.params, 'object', `${n} needs params`);
  }
});

test('every scenario uses only real actions and parameters', () => {
  const dir = path.join(ROOT, 'harness', 'scenarios');
  for (const f of fs.readdirSync(dir).filter((x) => x.endsWith('.json'))) {
    const s = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8'));
    assert.ok(Array.isArray(s.steps) && s.steps.length, `${f} has steps`);
    s.steps.forEach((st, i) => assert.equal(checkStep(st, i), null, `${f}: ${checkStep(st, i)}`));
  }
});

test('docs/HARNESS-ACTIONS.md is up to date (run npm run harness:docs)', () => {
  assert.equal(fs.readFileSync(path.join(ROOT, 'docs', 'HARNESS-ACTIONS.md'), 'utf8'), actionsDoc());
});
