// Opens every view of the built site in a browser and fails on: a script error, a missing file, a page
// wider than the screen, an empty view, a wrong address, or an accessibility problem (axe-core).
// Run after python -m ltdi.build_site, with python tools/serve.py running:
//     npm ci && npx playwright install chromium && node tests/browser/smoke.js
// ENGINE=firefox or ENGINE=webkit (Safari's) runs it there, once installed the same way.
const browser = require('playwright')[process.env.ENGINE || 'chromium'];
const fs = require('fs');
const BASE = process.env.SITE || 'http://localhost:8765';
const axe = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const VIEWS = ['/', '/#ranking', '/#map', '/#charts', '/#opportunities', '/#plan', '/#compare', '/#compare?m=t&p=apple', '/#quality', '/#quality?t=speech_input&q=l', '/#quality?t=llm', '/#plan?t=mt&from=none&s=ready', '/#shortlist?codes=yo,ha',
  '/#about', '/#feedback', '/#method', '/#caveats', '/#sources', '/#providers', '/#download', '/#glossary', '/language/yo', '/language/en', '/language/cop', '/#opportunities-yo', '/language/xx',
  '/about', '/opportunities', '/#map?r=Africa', '/#opp-yo-llm-apps', '/#plan?s=toString', '/#opportunities-constructor'];
const fail = [];

(async () => {
  const b = await browser.launch();
  for (const width of [1280, 400, 320]) {
    const p = await b.newPage({ viewport: { width, height: 900 } });
    p.on('pageerror', e => fail.push(`${width} script error: ${e.message}`));
    p.on('response', r => { const u = r.url(); if (r.status() >= 400 && u.startsWith(BASE) && !u.endsWith('/language/xx')) fail.push(`${width} ${r.status()} ${u}`); });
    for (const v of VIEWS) {
      await p.goto(BASE + v); await p.waitForTimeout(1200);
      const [sw, text] = await p.evaluate(() => [document.documentElement.scrollWidth, document.querySelector('#view').innerText.length]);
      if (sw > width) fail.push(`${width} ${v}: page is ${sw}px wide`);
      if (text < 150) fail.push(`${width} ${v}: the view is nearly empty`);
    }
    await p.close();
  }
  // layout: setting a filter mustn't move what's below the filter row (a reset button appearing, a count
  // growing); the first region in the first multi-select is ticked, and the block after the row is measured
  for (const width of [1280, 400, 320]) {
    const p = await b.newPage({ viewport: { width, height: 900 } });
    for (const v of ['/#ranking', '/#map', '/#charts', '/#opportunities', '/#plan', '/#compare', '/#quality']) {
      await p.goto(BASE + v); await p.waitForTimeout(1500);
      // the first block after the filter row, and on Ranking the table too, so a summary that grows
      // above it counts (elsewhere the blocks below change with what's filtered, as they should)
      const below = () => p.evaluate(() => { const c = document.querySelector('#view .controls'), m = document.querySelector('#view .sidemain'); let n = m ? m.firstElementChild : c && c.nextElementSibling;
        while (n && !n.offsetHeight) n = n.nextElementSibling;
        const t = document.querySelector('#view .ranktab'), top = e => Math.round(e.getBoundingClientRect().top + scrollY);
        return n ? [top(n), t ? top(t) : ''].join(',') : null; });
      const before = await below();
      if (await p.$('#sidetoggle[aria-expanded="false"]')) { await p.click('#sidetoggle'); await p.waitForTimeout(200); }  // open the filters
      const box = await p.$('#view .controls details.msel');
      if (!before || !box) continue;
      await box.evaluate(d => { d.open = true; });
      const tick = await box.$('input[type=checkbox]');
      if (!tick) continue;
      await tick.click(); await p.waitForTimeout(800);
      await p.evaluate(() => document.querySelectorAll('details.msel[open]').forEach(d => { d.open = false; }));
      const sel = await p.$('#view .controls select');  // and a provider or team, where the row has one
      if (sel) { const vs = await sel.$$eval('option', o => o.map(x => x.value).filter(v => v !== 'list')); if (vs.length > 2) { await sel.selectOption(vs[2]); await p.waitForTimeout(800); } }
      const after = await below();
      if (after !== before) fail.push(`${width} ${v}: setting a filter moved the content below it (${before} to ${after})`);
    }
    await p.close();
  }
  // Home's opening and a language's heading are in the page, before the data arrives, and stay where they are when the app draws them
  for (const [path, parts] of [['/', ['.home-lede', '.home-story']], ['/language/yo', ['.lhead h2', '.lhead .big', '.lrank', '.lhead .tier']]]) for (const width of [390, 1280]) {
    const p = await b.newPage({ viewport: { width, height: 900 } }); let go; const held = new Promise(r => { go = r; });
    await p.route(/data\/index\.js/, async r => { await held; await r.continue(); });
    await p.goto(BASE + path, { waitUntil: 'commit' }); await p.waitForSelector(parts[0]); await p.evaluate(() => Promise.race([document.fonts.ready, new Promise(r => setTimeout(r, 1500))]));  // Firefox and Safari hold fonts.ready until the page has loaded
    const at = () => p.evaluate(ps => ps.map(x => { const e = document.querySelector('#view ' + x), r = e.getBoundingClientRect(); return `${x} ${Math.round(r.x)},${Math.round(r.y)} ${e.textContent.trim()}`; }).join(' | '), parts);
    const before = await at(); go(); await p.waitForSelector(path === '/' ? '.home-cta' : '.lpanel'); await p.waitForTimeout(500);
    if (await at() !== before) fail.push(`${width} ${path}: the opening changed as the app loaded: ${before} -> ${await at()}`);
    await p.close();
  }
  // Charts: choosing a provider keeps the key and the row height of the first chart
  { const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
    await p.goto(BASE + '/#charts'); await p.waitForTimeout(1200); await p.click('#sidetoggle');
    const at = () => p.evaluate(() => { const s = document.querySelector('section.chart');
      return [s.querySelector('.legend').textContent, s.querySelector('.covrows').getBoundingClientRect().top, s.querySelector('.covrows .lab').getBoundingClientRect().height].join('|'); });
    const before = await at();
    for (const v of (await p.$$eval('#cpsel option', o => o.map(x => x.value))).slice(1, 4)) {
      await p.selectOption('#cpsel', v); await p.waitForTimeout(300);
      if (await at() !== before) fail.push(`charts: choosing ${v} changed the first chart's key or row height`);
    }
    await p.close(); }
  // addresses
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  const at = async (u, want, title) => { await p.goto(BASE + u); await p.waitForTimeout(1000);
    const [path, t] = await p.evaluate(() => [location.pathname + location.hash, document.title]);
    // Plan and Compare write their settings into the address as they open (#plan?t=...)
    if (path !== want && !(/^\/#(plan|compare|quality)$/.test(want) && path.startsWith(want + '?'))) fail.push(`${u} ended at ${path}, not ${want}`);
    if (title && !t.startsWith(title)) fail.push(`${u} title "${t}", not "${title}..."`); };
  await at('/language/yo', '/language/yo', 'Yoruba');
  await at('/#lang-ig', '/language/ig', 'Igbo');
  await at('/language/yor', '/language/yo', 'Yoruba');
  await at('/language/xx', '/language/xx', 'Not found');
  await at('/language/yo#plan', '/#plan', 'Plan');
  await p.goto(BASE + '/#ranking'); await p.waitForTimeout(1500); await p.evaluate(() => window.__same = 1);
  await p.click('#view a[href^="/language/"]:visible'); await p.waitForTimeout(800);  // a language link from the ranking
  if (!(await p.evaluate(() => window.__same === 1 && location.pathname.startsWith('/language/')))) fail.push('a language link reloaded the page or went elsewhere');
  // a filtered Map address draws the map (it waited for a plain #map before)
  await p.goto(BASE + '/#map?r=Africa'); await p.waitForTimeout(3000);
  if (await p.$('#mapwait') || !(await p.$('#worldmap'))) fail.push('/#map?r=Africa: the map never drew');
  // Opportunities: the effort menu keeps only cards of that size
  await p.goto(BASE + '/#opportunities'); await p.waitForTimeout(2000);
  await p.selectOption('#efsel', 'S'); await p.waitForTimeout(1000);
  const sizes = await p.$$eval('.otile .osize [aria-hidden]', e => [...new Set(e.map(x => x.textContent))]);
  if (sizes.join() !== 'S') fail.push(`effort menu: Small effort shows ${sizes.join(', ') || 'nothing'}`);
  // Plan: a pasted list applies as it's typed, and the box keeps its focus
  await p.goto(BASE + '/#plan?t=speech_input&from=list'); await p.waitForTimeout(1200);
  await p.click('#pl-codes'); await p.keyboard.type('en, fr, hi'); await p.waitForTimeout(800);
  const [rec, focus] = await p.evaluate(() => [document.querySelector('#pl-rec').textContent, document.activeElement.id]);
  if (!rec.startsWith('3 recognised') || focus !== 'pl-codes') fail.push(`Plan's pasted list: "${rec}", focus on ${focus}`);
  // Back and Forward show what their addresses say, filters included: a filter set, kept on the next tab,
  // then cleared there; Back brings it back, Forward clears it again
  await p.goto(BASE + '/#ranking?r=Africa'); await p.waitForTimeout(1500);
  await p.click('#tools > summary'); await p.click('#tab-charts'); await p.waitForTimeout(1500);
  await p.evaluate(() => document.querySelector('#view .reset').click()); await p.waitForTimeout(1000);
  await p.goBack(); await p.waitForTimeout(1200);
  const back = await p.evaluate(() => [location.hash, document.querySelector('#nfilters').textContent].join(' '));
  if (back !== '#ranking?r=Africa 1') fail.push(`Back to the filtered Ranking: ${back}`);
  await p.goForward(); await p.waitForTimeout(1200);
  const [addr, n] = await p.evaluate(() => [location.hash, document.querySelector('#nfilters').textContent]);
  if (addr !== '#charts' || n !== '0') fail.push(`Back then Forward to #charts: at ${addr} with ${n} filters`);
  // Varieties: listed on a language's page, the rest shown in place; a variety's name finds its language
  await p.goto(BASE + '/language/yo'); await p.waitForSelector('#vars');
  const vlab = await p.$eval('.pvar .plab', e => e.textContent);
  await p.click('#vars [data-more="1"]'); await p.waitForTimeout(200);
  if (vlab !== 'Varieties' || !(await p.$eval('#vars', e => e.textContent.includes('Egba') && e.textContent.includes('less')))) fail.push(`Yoruba's varieties: "${vlab}"`);
  await p.fill('#go', ''); await p.type('#go', 'Egba'); await p.waitForTimeout(1500);
  const egba = await p.$$eval('#go-list li[role=option]', ls => ls.map(l => l.textContent).join(' | '));
  if (!/Yoruba[\s\S]*including Egba/.test(egba)) fail.push(`searching Egba: ${egba || 'nothing'}`);
  await p.goto(BASE + '/#plan?t=speech_input'); await p.waitForTimeout(1200);
  if (!(await p.$('[data-psort="vars"]'))) fail.push('Plan: no Varieties column');
  await p.close();
  // the language page: its tiles open (and pass the accessibility check open, in both themes), four facts fit a phone,
  // a sample in two scripts with its romanisation, the player after leaving and coming back, and the printed page
  {
    const q = await b.newPage({ viewport: { width: 390, height: 844 } });
    await q.goto(BASE + '/language/abq'); await q.waitForSelector('.pfacts');
    const over = await q.$$eval('.pfacts .pfact', (fs) => fs.filter(f => f.getBoundingClientRect().right > f.closest('.pfacts').getBoundingClientRect().right + 1).length);
    if (over || (await q.$$('.pfacts .pfact')).length < 4) fail.push(`phone: Abaza's facts don't fit (${over} past the edge)`);
    await q.goto(BASE + '/language/cmn'); await q.waitForSelector('.sample');
    if ((await q.$$('.sample')).length < 2 || !(await q.$('.sample .translit'))) fail.push('Mandarin: two samples and a romanisation expected');
    // a second of silence in place of the recording, which the checks can't download
    const wav = Buffer.alloc(44 + 8000); wav.write('RIFF', 0); wav.writeUInt32LE(36 + 8000, 4); wav.write('WAVEfmt ', 8);
    wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(8000, 28);
    wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34); wav.write('data', 36); wav.writeUInt32LE(8000, 40); wav.fill(128, 44);
    await q.route(/upload\.wikimedia\.org/, r => r.fulfill({ status: 200, contentType: 'audio/wav', body: wav }));
    await q.goto(BASE + '/language/ca'); await q.waitForSelector('.hear .play');
    await q.goto(BASE + '/#ranking'); await q.waitForSelector('.ranktab');
    await q.goBack(); await q.waitForSelector('.hear .play');
    await q.click('.hear .play'); await q.waitForTimeout(400);
    // (Firefox stops at once where there's no sound card, as on GitHub's machines)
    if (process.env.ENGINE !== 'firefox' && !(await q.$('.hear .player.playing'))) fail.push('the player doesn\u2019t play after leaving the page and coming back');
    await q.close();
    for (const scheme of ['light', 'dark']) {
      const r = await b.newPage({ viewport: { width: 1280, height: 900 }, colorScheme: scheme });
      await r.goto(BASE + '/language/yo'); await r.waitForSelector('.lp-face');
      // the tiles never move: each opens its panel under the row, in place of the last
      const tiles = () => r.$$eval('.lp-face', fs => JSON.stringify(fs.map(f => { const b = f.getBoundingClientRect(); return [b.left, b.top + scrollY, b.width, b.height].map(Math.round); })));
      const before = await tiles();
      for (const k of ['data', 'tech']) {
        await r.click(`.lpanel[data-panel=${k}] .lp-face`); await r.waitForTimeout(500);
        const open = await r.$$eval('.lp-full:not([hidden])', fs => fs.map(f => f.id).join());
        if (open !== `lp-${k}`) fail.push(`language page: clicking the ${k} tile left open: ${open || 'nothing'}`);
        if (await tiles() !== before) fail.push(`language page: the tiles moved when ${k} opened`);
      }
      const names = await r.$$eval('.opw a', as => as.map(a => a.getAttribute('href')));
      if (!names.length || names.some(h => !/^#opp-yo-/.test(h))) fail.push(`language page: the opportunities' names don't link to their pages: ${names.join(' ')}`);
      await r.click('.dtile.tk .dt-btn'); await r.waitForTimeout(300);
      await r.addScriptTag({ content: axe });
      const vs = await r.evaluate(async () => (await axe.run(document, { resultTypes: ['violations'] })).violations.map(x => `${x.id} (${x.impact}) x${x.nodes.length}: ${x.nodes[0].target.join(' ')}`));
      vs.forEach(x => fail.push(`${scheme} /language/yo, tiles open, accessibility: ${x}`));
      if (scheme === 'light') {
        await r.emulateMedia({ media: 'print' });
        const shown = await r.$$eval('.lpanel .lp-full', fs => fs.filter(f => f.getBoundingClientRect().height > 0).length);
        const buttons = await r.$$eval('button', bs => bs.filter(x => x.getBoundingClientRect().width > 0 && !x.matches('.sort, .lp-face, .dt-btn')).length);
        if (shown !== 2 || buttons) fail.push(`printed language page: ${shown} of 2 panels, ${buttons} buttons showing`);
      }
      await r.close();
    }
  }
  // the map's big-languages switch takes them off the map and out of the key's counts
  {
    const q = await b.newPage({ viewport: { width: 1280, height: 900 } });
    await q.goto(BASE + '/#map'); await q.waitForSelector('#worldmap');
    await q.click('.mapmode [data-mode=dots]'); await q.waitForTimeout(500);
    const key = () => q.$eval('.legend.map', e => e.textContent.replace(/\s+/g, ' '));
    const dots = () => q.$$eval('#worldmap circle.sdot', c => c.length);
    const [k1, d1] = [await key(), await dots()];
    await q.click('label:has(#mmajors)'); await q.waitForTimeout(500);
    if (await key() === k1 || await dots() <= d1) fail.push('map: the big-languages switch changed neither the dots nor the key');
    await q.close();
  }
  // accessibility, both themes
  for (const scheme of ['light', 'dark']) for (const v of ['/', '/#ranking', '/#map', '/#charts', '/#opportunities', '/#plan', '/#compare', '/#quality', '/#about', '/#providers', '/language/yo', '/language/xx']) {
    const q = await b.newPage({ viewport: { width: 1280, height: 900 }, colorScheme: scheme });
    await q.goto(BASE + v); await q.waitForTimeout(1200); await q.addScriptTag({ content: axe });
    const vs = await q.evaluate(async () => (await axe.run(document, { resultTypes: ['violations'] })).violations.map(x => `${x.id} (${x.impact}) x${x.nodes.length}: ${x.nodes[0].target.join(' ')}`));
    vs.forEach(x => fail.push(`${scheme} ${v} accessibility: ${x}`));
    await q.close();
  }
  await b.close();
  if (fail.length) { console.error(fail.join('\n')); process.exit(1); }
  console.log(`browser checks passed: ${VIEWS.length} views at 3 widths, filters without layout shift, addresses, the language page's tiles, player and print, the map's switch, accessibility in both themes`);
})();
