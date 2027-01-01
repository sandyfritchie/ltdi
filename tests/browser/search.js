// What the search box must find: real searches, typed into the box, with what its list should start with. Run as
// smoke.js is, with python tools/serve.py running:
//     node tests/browser/search.js
const browser = require('playwright')[process.env.ENGINE || 'chromium'];
const BASE = process.env.SITE || 'http://localhost:8765';
// [typed, the start of the first choice, then of the next ones; a string must be somewhere in the choice]
const CASES = [
  // a language by its own name, another name, its autonym or a code
  ['Yoruba', 'Yoruba'], ['yo', 'Yoruba'], ['yor', 'Yoruba'], ['Akan', 'Twi'], ['Twi', 'Twi'], ['Yue Chinese', 'Cantonese'],
  ['Chinese', 'Mandarin Chinese'], ['zh', 'Mandarin Chinese'], ['no', 'Norwegian Bokmål'], ['Mandarin', 'Mandarin Chinese'], ['Farsi', 'Persian'],
  ['Tagalog', 'Filipino'], ['isiZulu', 'Zulu'], ['Flemish', 'Dutch'], ['Hokkien', 'Min Nan Chinese'], ['Taiwanese', 'Min Nan Chinese'],
  ['Kiswahili', 'Swahili'], ['Gikuyu', 'Kikuyu'], ['Dholuo', 'Luo'], ['Uighur', 'Uyghur'], ['Moldovan', 'Romanian'],
  ['Pidgin', 'Nigerian Pidgin'], ['Dinka', 'Southwestern Dinka'], ['Kurdish', 'Kurmanji'], ['Creole', 'Haitian Creole'],
  ['Romani', /^(Vlax|Balkan) Romani/], ['Punjabi', /^Punjabi \((Gur|Shah)mukhi\)/, /^Punjabi \((Gur|Shah)mukhi\)/], ['Egba', 'Yoruba'],
  // accents, vowel points, scripts, capitals
  ['Tsimane', 'Tsimane\'-Mosetén'], ['Tsimané', 'Tsimane\'-Mosetén'], ['tsimane\'', 'Tsimane\'-Mosetén'], ['Chimane', 'Tsimane\'-Mosetén'], ['Mosetén', 'Tsimane\'-Mosetén'], ['Maori', 'Maori'], ['Māori', 'Maori'], ['bokmal', 'Norwegian Bokmål'],
  ['中文', 'Mandarin Chinese'], ['עברית', 'Hebrew'], ['हिन्दी', 'Hindi'], ['العربية', 'Arabic'], ['日本語', 'Japanese'], ['Yorùbá', 'Yoruba'],
  // slips
  ['Yourba', 'Yoruba'], ['yoruuba', 'Yoruba'], ['Swahilli', 'Swahili'], ['Portugese', 'Portuguese'], ['Kinyarwandan', 'Kinyarwanda'],
  // being typed
  ['Portug', 'Portuguese'], ['Indon', 'Indonesian'], ['Engl', 'English'], ['Span', 'Spanish'],
  // a language named in a longer search: its page first, then the filters, saying what they leave out
  ['best ASR for Swahili', 'Swahili', 'ignoring “swahili best”'], ['yoruba tts', 'Yoruba', 'Text-to-speech offered'],
  ['hausa translation', 'Hausa', 'Translation offered'], ['speech datasets for Hausa', 'Hausa'], ['Mandarin Chinese speech to text', 'Mandarin Chinese'],
  // filters
  ['languages in Nigeria without tts', 'Country Nigeria · Text-to-speech none found'], ['languages of Peru', 'Country Peru'],
  ['which languages are spoken in Kenya', 'Country Kenya'], ['Africa >1M no ASR', 'Region Africa · Speakers ≥ 1'],
  ['Dravidian with good translation', 'Family Dravidian · Translation good quality'], ['Nigeria', 'Country Nigeria'],
  ['endangered languages in India', 'ignoring “endangered”'], ['low resource languages in africa', 'ignoring “low resource”'],
  // a provider: what it offers, or what it doesn't
  ['languages supported by Claude', /^Provider Anthropic \d\d languages$/], ['languages not supported by Claude', /^Not supported by Anthropic 6,/],
  ['missing from Google', /^Not supported by Google /], ['languages not supported by Google Translate', /^Translation not in Google /],
  // nothing
  ['xyzzy', 'No language found'], ['Klingon', 'No language found'],
];
// searches understood in full, so with nothing left out
const WHOLE = ['languages in Nigeria without tts', 'which languages are spoken in Kenya', 'languages of Peru', 'Africa >1M no ASR', 'African languages with no keyboard',
  'languages with 10m+ speakers and no chatbots', 'under 1000 speakers in Papua New Guinea', 'India no Google translation', 'Ethiopic-script languages with keyboards', 'Turkic languages with good speech-to-text'];

(async () => {
  const b = await browser.launch(), p = await b.newPage(), fail = [];
  p.on('pageerror', e => fail.push(`script error: ${e.message}`));
  await p.goto(BASE + '/#about'); await p.waitForSelector('.about');
  await p.fill('#go', 'egba'); await p.waitForFunction(() => /Yoruba/.test(document.querySelector('#go-list').textContent));  // the varieties' names have come
  const list = q => p.evaluate(q => { const i = document.querySelector('#go'); i.value = q; i.dispatchEvent(new Event('input', { bubbles: true }));
    return [...document.querySelectorAll('#go-list li')].map(l => { const c = l.cloneNode(true); c.querySelector('.pf-tag')?.remove(); return c.textContent.replace(/\s+/g, ' ').trim(); }); }, q);
  const ok = (got, want) => got && (want instanceof RegExp ? want.test(got) : /^(ignoring|Country|Region|Family|Text-to-speech|Translation|No language)/.test(want) ? got.includes(want) : got.startsWith(want + ' '));
  for (const [q, ...want] of CASES) {
    const got = await list(q);
    want.forEach((w, i) => { if (!ok(got[i], w)) fail.push(`"${q}": choice ${i + 1} should be ${w}; the list: ${got.slice(0, 3).join(' | ')}`); });
  }
  for (const q of WHOLE) { const got = await list(q); if (!got[0] || /ignoring|No language/.test(got[0])) fail.push(`"${q}" should be understood in full: ${got[0]}`); }
  // on the Ranking: a language named with a filter's words narrows the table to it, and a slip finds the nearest
  await p.goto(BASE + '/#ranking'); await p.waitForSelector('.ranktab tbody tr');
  for (const [q, name] of [['yoruba tts', 'Yoruba'], ['Tsimane', 'Tsimane\'-Mosetén'], ['Yourba', 'Yoruba']]) {
    await p.fill('#go', q);  // drawn once the typing pauses
    await p.waitForFunction(() => document.querySelectorAll('.ranktab tbody .lname').length <= 40, null, { timeout: 5000 }).catch(() => {}); await p.waitForTimeout(200);
    const rows = await p.$$eval('.ranktab tbody .lname', a => a.map(x => x.textContent));
    if (!rows.length || rows.length > 40 || !rows.includes(name)) fail.push(`Ranking "${q}": ${rows.length} rows, ${rows.slice(0, 3).join(', ')}`);
  }
  // a provider keeps the languages it offers something in, the same ones on the Ranking and the Map
  const n = async h => { await p.goto('about:blank'); await p.goto(BASE + '/#' + h); await p.waitForSelector('#view .withside'); await p.waitForTimeout(500);
    return p.$eval('#totnums b', x => +x.textContent.replace(/,/g, '')); };
  for (const prov of ['anthropic', 'google']) {
    const r = await n('ranking?p=' + prov); await n('map?p=' + prov);
    await p.evaluate(() => document.querySelector('#mmajors').checked || document.querySelector('#mmajors').click()); await p.waitForTimeout(500);
    const m = await p.$eval('#totnums b', x => +x.textContent.replace(/,/g, ''));
    if (!(r > 0 && r < 2000) || r !== m) fail.push(`${prov}: ${r} languages on the Ranking, ${m} on the Map`);
  }
  // the speakers filter leaves areas out of the Map's Areas view too
  await n('map'); await p.waitForSelector('.areas path'); const areas = () => p.$$eval('.areas path', x => x.length), all = await areas();
  await n('map?sp=8'); await p.waitForSelector('.areas path'); const big = await areas();
  if (!(big > 0 && big < 40 && all > 1000)) fail.push(`Map areas: ${all}, and ${big} with over 100M speakers`);
  // the total follows the switch for English, French..., as the areas do (every language this big has one)
  const total = () => p.$eval('#totnums b', x => +x.textContent.replace(/,/g, '')), off = await total();
  await p.evaluate(() => document.querySelector('#mmajors').click()); await p.waitForTimeout(500);
  if (off !== big || await total() !== await areas() || await total() !== off + 5) fail.push(`Map total with the switch off and on: ${off} and ${await total()}; areas ${big} and ${await areas()}`);
  await b.close();
  if (fail.length) { console.error(fail.join('\n')); process.exit(1); }
  console.log(`search checks passed: ${CASES.length + WHOLE.length + 3} searches`);
})();
