import { chromium } from 'playwright';
const langs = process.argv[2].split(','), width = +process.argv[3];
const b = await chromium.launch(); const p = await b.newPage({ viewport: { width, height: 1200 } });
const found = new Map(); let tall = 0;
for (const c of langs) {
  await p.goto(`http://localhost:8765/#lang-${c}`); await p.waitForTimeout(1100);
  for (const k of ['tech', 'data', 'opps']) { const s = await p.$(`section[data-panel="${k}"] .lp-face`); if (s && await s.isVisible()) { await s.click(); await p.waitForTimeout(200); } }
  const xall = await p.$('[data-xall]'); if (xall) { await xall.click(); await p.waitForTimeout(150); }
  for (const t of await p.$$('.dtile.dk .dt-btn')) await t.click();
  await p.waitForTimeout(200);
  const r = await p.$$eval('#view .tile b, #view .tile small, #view .tile .by, #view .dtile .dt-h b, #view .dtile > small, #view .dt-btn > small, #view .ocard small', els => els.filter(e => e.offsetParent).map(e => {
    const fs = parseFloat(getComputedStyle(e).fontSize), wrap = e.getBoundingClientRect().height > fs * 1.9, cut = e.scrollWidth > e.clientWidth + 1;
    return wrap || cut ? (wrap ? 'WRAP ' : 'CUT ') + e.tagName + ' ' + e.textContent.trim().replace(/\s+/g, ' ') : null; }).filter(Boolean));
  for (const x of r) found.set(x, (found.get(x) || []).concat(c));
}
for (const [k, v] of [...found].sort((a, b) => b[1].length - a[1].length)) console.log(v.length, k, ' e.g.', v.slice(0, 3).join(' '));
await b.close();
