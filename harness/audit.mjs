#!/usr/bin/env node
// Readability audit of every screen in light and dark mode on the iPhone-size Safari engine: text contrast (WCAG
// 4.5:1), text smaller than 11 px, and tap targets smaller than about 44 px. Uses a small seeded day so screens have
// content. Writes screenshots and audit.md to harness/out/<time>-audit/ and exits 1 if anything is found.
//   npm run harness:audit
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, ROUTES, serve, openDevice, stamp } from './lib.mjs';

const out = path.join(ROOT, 'harness', 'out', stamp() + '-audit');
fs.mkdirSync(out, { recursive: true });
const day = new Date(); const iso = new Date(day - day.getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
const seed = [
  { k: 'task', title: 'Pay the electric bill', date: iso, time: '15:00' }, { k: 'task', title: 'Buy challah', date: iso, star: true },
  { k: 'task', title: 'Send the report', due: iso }, { k: 'task', title: 'Call the bank', date: '2020-01-01' },
  { k: 'event', title: 'Dentist', date: iso, time: '16:00', end: '17:00' },
];
const server = await serve();
const lines = ['# Readability audit ' + path.basename(out), ''];
let found = 0;
for (const colorScheme of ['light', 'dark']) {
  const dev = await openDevice('safari', { base: server.url, local: true, scenario: { seed, colorScheme, storage: { 'planner.theme': 'auto' } }, out });
  for (const route of ROUTES) {
    await dev.page.goto(server.url + route); await dev.page.waitForTimeout(350);
    await dev.page.screenshot({ path: path.join(out, `${colorScheme}-${route.slice(2).replace(/\//g, '-')}.png`), fullPage: true });
    const r = await dev.page.evaluate(() => {
      const parse = (s) => { const m = s.match(/[\d.]+/g); if (!m) return null; const [r, g, b, a = 1] = m.map(Number); return { r, g, b, a: m.length > 3 ? a : 1 }; };
      const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
      const L = (c) => 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
      const blend = (f, bg) => ({ r: f.a * f.r + (1 - f.a) * bg.r, g: f.a * f.g + (1 - f.a) * bg.g, b: f.a * f.b + (1 - f.a) * bg.b, a: 1 });
      const bgOf = (el) => { const layers = []; for (let e = el; e; e = e.parentElement) { const c = parse(getComputedStyle(e).backgroundColor); if (c && c.a > 0) { layers.push(c); if (c.a >= 1) break; } } let base = layers.length && layers[layers.length - 1].a >= 1 ? layers.pop() : parse(getComputedStyle(document.body).backgroundColor); for (const l of layers.reverse()) base = blend(l, base); return base; };
      const issues = []; const seen = new Set();
      for (const el of document.querySelectorAll('main *, nav *')) {
        const cs = getComputedStyle(el); const rect = el.getBoundingClientRect();
        if (!rect.width || cs.visibility === 'hidden' || el.closest('[aria-hidden=true], details:not([open]) > :not(summary)')) continue;
        if ([...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) {
          const t = el.textContent.trim().slice(0, 30), size = parseFloat(cs.fontSize);
          if (size < 11) issues.push(`small text ${size}px: "${t}"`);
          const fg = parse(cs.color), bg = bgOf(el), f = blend({ ...fg, a: fg.a * (parseFloat(cs.opacity) || 1) }, bg);
          const ratio = (Math.max(L(f), L(bg)) + 0.05) / (Math.min(L(f), L(bg)) + 0.05);
          if (ratio < 4.5 && !seen.has(el.className + t)) { seen.add(el.className + t); issues.push(`contrast ${ratio.toFixed(2)}:1: "${t}"`); }
        }
        if (el.matches('button, a, input:not([type=hidden]), select, [role=checkbox], summary') && !el.closest('.swatches')) {
          const tr = el.matches('input') && el.parentElement.matches('label') ? el.parentElement.getBoundingClientRect() : rect;
          if ((tr.width < 44 || tr.height < 44) && (tr.width < 28 || tr.height < 28 || tr.height < 40)) issues.push(`small tap target ${Math.round(tr.width)}×${Math.round(tr.height)}: ${el.tagName.toLowerCase()} "${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 20)}"`);
        }
      }
      return issues;
    });
    const uniq = [...new Set(r)];
    found += uniq.length;
    lines.push(`## ${colorScheme} ${route}: ${uniq.length ? uniq.length + ' issue(s)' : 'ok'}`, ...uniq.map((x) => '- ' + x), '');
    console.log(`${uniq.length ? '✗' : '✓'} ${colorScheme} ${route}${uniq.length ? ': ' + uniq.slice(0, 3).join(' | ') : ''}`);
  }
  if (dev.errors.length) { found++; lines.push('JavaScript errors: ' + dev.errors.join(' | ')); console.log('✗ errors: ' + dev.errors.join(' | ')); }
  await dev.browser.close();
}
server.close();
fs.writeFileSync(path.join(out, 'audit.md'), lines.join('\n'));
console.log(`\n${found ? found + ' issue(s)' : 'No issues'}. Report: ${path.join(out, 'audit.md')}`);
process.exit(found ? 1 : 0);
