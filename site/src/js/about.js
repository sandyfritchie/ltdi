// ---------------------------------------------------------------- about
// What's tracked, the rule for including a service, and what's known to be missing
import { $, DATA, LANGS, LH, PATHS, curRoute, esc, numWord } from './core.js';
import { TIER_KEYS, TIER_LABEL } from './ranking.js';
import { PROV_ALL, PROV_ORDER, scriptName } from './language.js';
import { TIERC, loadGeo, officialNames } from './charts-map.js';
function inclusionSection() {
  const S = DATA.services;
  const by = role => S.filter(s => s.role === role);
  const companies = [...new Set([...by('consumer'), ...by('regional')].map(s => s.provider))].sort((a, b) => PROV_ORDER.indexOf(a) - PROV_ORDER.indexOf(b));
  const regional = [...new Set(by('regional').map(s => s.provider))].sort((a, b) => PROV_ORDER.indexOf(a) - PROV_ORDER.indexOf(b));
  return `<h3>What's included and why</h3>
    <p>The Index tracks ${by('consumer').length + by('regional').length} commercial services from ${companies.length} providers (${companies.map(p => esc(PROV_ALL[p] || p)).join(', ')}), ${by('open').length} open models and tools, and ${by('measured').length} published LLM benchmarks. Full details are in <a href="${REPO_URL}/blob/main/config/services.csv" target="_blank" rel="noopener">config/services.csv</a>.</p>
    <p>We include widely used products and open tools whose makers publish an official, verifiable language list (or per-language benchmark results). Because we read official lists rather than testing products, unlisted languages aren't counted even if a tool handles them. Regional providers (${regional.map(p => esc(PROV_ALL[p] || p)).join(', ')}) count together as one extra service for the languages they list, so languages outside their regions aren't penalised.</p>
    <p>Some major products are omitted because they publish no language list: Samsung Keyboard, the Facebook, WhatsApp and Google Search interfaces, and models that state a language count without naming them (Gemma, Muse Glimmer, DeepSeek). If an official list exists, send us a link below.</p>`;
}
// How much ranks depend on the method's working choices (ltdi.sensitivity)
function stabilitySection() {
  const S = DATA.sensitivity;
  if (!S) return '';
  return `<h3>How stable the ranks are</h3>
    <p>The weights, goals and floor are working choices. To test how sensitive the ranking is, we re-scored every language ${S.draws.toLocaleString()} times with random variations: each weight between 0.5× and 1.5× its default, each data goal up to 10× higher or lower, and the floor between 0.025 and 0.075. The table shows how far ranks move across 90% of runs.</p>
    <div class="tablebox"><table class="covtab"><thead><tr><th>Ranks</th><th class="num">Languages</th><th class="num">Typical range</th><th class="num">Within ±10% of rank</th></tr></thead>
    <tbody>${S.bands.map(b => `<tr><td>${esc(b.ranks)}</td><td class="num">${b.languages.toLocaleString()}</td><td class="num">${b.median_range.toLocaleString()} places</td><td class="num">${Math.round(b.within_10pct * 100)}%</td></tr>`).join('')}</tbody></table></div>`;
}
// How LTDI compares with Joshi et al.'s resource classes and SIL's Digital Language Support levels
// (tools/validate.py): a table per classification, with LTDI's median and tiers in each group, and
// the languages where the two disagree most
function validationSection() {
  const V = DATA.validation;
  if (!V) return '';
  const order = TIER_KEYS.map(([k]) => k);
  const tierBar = t => {
    const n = Object.values(t).reduce((a, b) => a + b, 0) || 1;
    return `<span class="vbar">${order.filter(k => t[k]).map(k => `<i style="width:${(t[k] / n * 100).toFixed(1)}%;background:var(${TIERC[k]})" title="${esc(TIER_LABEL[k])}: ${t[k]}"></i>`).join('')}</span>`;
  };
  const table = (v, head) => `<div class="tablebox"><table class="covtab vtab"><thead><tr><th>${head}</th><th class="num">Languages</th><th class="num">Median LTDI</th><th>LTDI tiers</th></tr></thead>
    <tbody>${v.groups.map(g => `<tr><td>${esc(g.label)}</td><td class="num">${g.n.toLocaleString()}</td><td class="num">${g.median_ltdi == null ? '–' : g.median_ltdi.toFixed(3)}</td><td>${tierBar(g.tiers)}</td></tr>`).join('')}</tbody></table></div>`;
  const dis = (v, what) => `<details class="covsvc vdis"><summary>Where they disagree most <span class="muted">· ${v.disagreements.length} languages</span></summary>
    <ul>${v.disagreements.map(x => `<li><span><a href="${LH(x.code)}">${esc(x.name)}</a> <span class="muted">${x.gap > 0 ? 'higher in LTDI' : 'lower in LTDI'}</span></span><b>${x.ltdi.toFixed(3)} · ${esc(TIER_LABEL[x.tier] || x.tier)} <span class="muted">vs ${esc(what(x.other))}</span></b></li>`).join('')}</ul></details>`;
  const J = V.joshi, D = V.dls, B = V.between;
  const pair = (a, b, r) => `<tr><td>${a}</td><td>${b}</td><td class="num">${r.toFixed(2)}</td></tr>`;
  return `<h3>How it compares with other classifications</h3>
    <p>LTDI broadly agrees with two earlier classifications of digital language resources: its median score rises consistently across their groups. Exact agreement isn't expected, as each draws on different sources from different years.</p>
    <h4>Joshi et al. (2020), resource classes</h4>
    <p class="note"><a href="${esc(J.source)}" target="_blank" rel="noopener">The State and Fate of Linguistic Diversity and Inclusion in the NLP World</a>: six classes based on labelled and unlabelled data. Covers ${J.n.toLocaleString()} ranked languages (rank correlation: ${J.spearman.toFixed(2)}).</p>
    ${table(J, 'Class')}${dis(J, o => `class ${o}`)}
    <h4>Simons, Thomas and White (2022), Digital Language Support</h4>
    <p class="note"><a href="${esc(D.paper)}" target="_blank" rel="noopener">Assessing Digital Language Support on a Global Scale</a>: five levels from 143 tools (${esc(D.as_of)}). Only a 10% sample is public (<a href="${esc(D.source)}" target="_blank" rel="noopener">sil-ai/dls-results</a>), matching ${D.n.toLocaleString()} ranked languages (rank correlation: ${D.spearman.toFixed(2)} by score, ${D.spearman_level.toFixed(2)} by level).</p>
    ${table(D, 'Level')}${dis(D, o => o)}
    ${B ? `<h4>All three compared</h4>
    <p>Across the ${B.n} languages all three studies cover, LTDI correlates more closely with each study than the two studies do with each other (Spearman rank correlation; 1.0 is identical):</p>
    <div class="tablebox vpair"><table class="covtab"><thead><tr><th>Measure</th><th>Compared with</th><th class="num">Correlation</th></tr></thead>
    <tbody>${pair('Joshi et al.', 'Digital Language Support', B.joshi_dls)}${pair('LTDI', 'Joshi et al.', B.ltdi_joshi)}${pair('LTDI', 'Digital Language Support', B.ltdi_dls)}</tbody></table></div>` : ''}`;
}
// How a service's languages are counted, said wherever a count appears (About, Charts, For providers)
const COUNTING_NOTE = "Each count reflects the distinct languages in a provider's published list, linked on every language profile. Providers often list regional locales, separate scripts or sub-varieties as individual entries; we count each language once, so our totals are usually lower than a provider's headline number.";
// Scripts by type (SIL's Writing Systems Technical Resources), with examples and counts in the Index
// Each example: [scriptTitle, subtitleHtml, items, contextHtml]
// Items: [glyph, readingHtml, opts?] or an operator string ('+', '=', '→', '|')
const SCRIPT_TYPES = [
  ['alphabet', 'Alphabet',
    'Consonants and vowels are written as separate, equal letters in sequence. Because each sound gets its own letter, most alphabets need only 20 to 40 characters.',
    [
      ['Greek', '<bdi lang="el">λόγος</bdi> <i>lógos</i> ‘word’',
        [['λ', 'l', { lang: 'el' }], ['ό', 'o', { lang: 'el' }], ['γ', 'g', { lang: 'el' }], ['ο', 'o', { lang: 'el' }], ['ς', 's', { lang: 'el' }]],
        'Every consonant and vowel appears as an independent letter from left to right. Latin and Cyrillic work the same way.'],
      ['Georgian', '<bdi lang="ka">ენა</bdi> <i>ena</i> ‘language’',
        [['ე', 'e', { lang: 'ka' }], ['ნ', 'n', { lang: 'ka' }], ['ა', 'a', { lang: 'ka' }]],
        'Alphabets don’t have to resemble Latin or have capital letters: modern Georgian uses a single case and maps each letter directly to one sound.'],
    ]],
  ['abugida', 'Abugida',
    'Each base letter encodes a consonant with a built-in default vowel. Attached marks—or systematic rotations of the shape—change or remove that vowel.',
    [
      ['Devanagari', 'Hindi',
        [['क', 'ka', { lang: 'hi' }], ['कि', 'ki', { lang: 'hi' }], ['कु', 'ku', { lang: 'hi' }], ['के', 'ke', { lang: 'hi' }], ['क्', 'k', { lang: 'hi' }]],
        'Bare <bdi lang="hi">क</bdi> already reads <i>ka</i>. Vowel marks attach around it to change the vowel, while a stroke underneath (<i>halant</i>) strips the vowel away.'],
      ['Canadian Syllabics', 'Inuktitut',
        [['ᐱ', 'pi', { lang: 'iu' }], ['ᐳ', 'pu', { lang: 'iu' }], ['ᐸ', 'pa', { lang: 'iu' }], ['ᑉ', 'p', { lang: 'iu' }]],
        'Instead of adding diacritics, one consonant shape rotates for each vowel—up for <i>i</i>, right for <i>u</i>, left for <i>a</i>—with a smaller raised form for bare <i>p</i>.'],
    ]],
  ['abjad', 'Abjad',
    'Letters primarily write consonants (and long vowels). Readers infer short vowels from context, though optional marks can show them explicitly.',
    [
      ['Arabic', 'root <bdi lang="ar" dir="rtl">كتب</bdi> <i>k–t–b</i> · right to left',
        [['كتب', '<i>k–t–b</i>', { lang: 'ar', dir: 'rtl' }], '→', ['كَتَبَ', '<i>kataba</i> ‘wrote’', { lang: 'ar', dir: 'rtl', res: true }], ['كُتُب', '<i>kutub</i> ‘books’', { lang: 'ar', dir: 'rtl', res: true }]],
        'Everyday text writes only the consonant root; short-vowel marks are added in dictionaries, children’s books and religious texts.'],
      ['Hebrew', 'root <bdi lang="he" dir="rtl">ספר</bdi> <i>s–f–r</i> · right to left',
        [['ספר', '<i>s–f–r</i>', { lang: 'he', dir: 'rtl' }], '→', ['סֵפֶר', '<i>sefer</i> ‘book’', { lang: 'he', dir: 'rtl', res: true }], ['סַפָּר', '<i>sapar</i> ‘barber’', { lang: 'he', dir: 'rtl', res: true }]],
        'Without vowel dots (<i>niqqud</i>), the same three consonant letters spell different words; readers tell them apart from the sentence.'],
    ]],
  ['syllabary', 'Syllabary',
    'Each character represents a whole syllable—usually a consonant plus a vowel—with no shared base shape linking syllables that start with the same consonant.',
    [
      ['Yi', 'Sichuan Yi (Nuosu)',
        [['ꀠ', 'ba', { lang: 'ii' }], ['ꀘ', 'bi', { lang: 'ii' }], ['ꀧ', 'bo', { lang: 'ii' }], ['ꀮ', 'bu', { lang: 'ii' }]],
        'Unlike an abugida, these four <i>b-</i> syllables share no base shape for <i>b</i>. Standardised Sichuan Yi has 819 distinct signs—one per syllable and tone (such as <bdi lang="ii">ꆈꌠꉙ</bdi>, <i>Nuosu hxop</i> ‘Yi language’).'],
      ['Cherokee', '<bdi lang="chr">ᏣᎳᎩ</bdi> <i>Tsalagi</i> ‘Cherokee’',
        [['Ꮳ', 'tsa', { lang: 'chr' }], '+', ['Ꮃ', 'la', { lang: 'chr' }], '+', ['Ꭹ', 'gi', { lang: 'chr' }], '=', ['ᏣᎳᎩ', '<i>Tsalagi</i>', { lang: 'chr', res: true }]],
        'Three syllable signs spell the language’s own name. Because Cherokee has about 85 distinct syllables, every one fits into a compact syllabary.'],
    ]],
  ['logo-syllabary', 'Logo-syllabary',
    'Characters represent words or units of meaning (morphemes), often pairing a meaning clue with a phonetic clue—or combining meaning signs with syllabic ones.',
    [
      ['Han', 'Chinese phono-semantic compound',
        [['女', '‘woman’<small>meaning</small>', { lang: 'zh' }], '+', ['马', '<i>mǎ</i> ‘horse’<small>sound</small>', { lang: 'zh' }], '=', ['妈', '<i>mā</i><small>‘mother’</small>', { lang: 'zh', res: true }]],
        'Most Chinese characters pair a meaning radical with a sound hint. Because they encode meaning, Mandarin and Cantonese readers can read the same text.'],
      ['Japanese', 'kanji + kana',
        [['食', '‘eat’<small>kanji</small>', { lang: 'ja' }], '+', ['べる', '<i>-beru</i><small>kana</small>', { lang: 'ja' }], '=', ['食べる', '<i>taberu</i><small>‘to eat’</small>', { lang: 'ja', res: true }]],
        'Japanese blends Han characters (<i>kanji</i>) for word stems with syllabic <i>kana</i> for grammar—here <bdi lang="ja">食</bdi> gives the meaning and <bdi lang="ja">べる</bdi> marks the verb ending.'],
    ]],
  ['featural', 'Featural',
    'Letter shapes systematically reflect how each sound is made in the mouth—such as tongue position and airflow—rather than using arbitrary symbols.',
    [
      ['Hangul', 'Korean phonetic shapes',
        [[['ㄱ', 'g', { lang: 'ko' }], '→', ['ㅋ', 'k', { lang: 'ko' }]], '|', [['ㄴ', 'n', { lang: 'ko' }], '→', ['ㄷ', 'd', { lang: 'ko' }], '→', ['ㅌ', 't', { lang: 'ko' }]]],
        '<bdi lang="ko">ㄱ</bdi> traces the back of the tongue raised to the soft palate, and <bdi lang="ko">ㄴ</bdi> shows the tongue tip behind the teeth; extra strokes mark harder stops or a puff of air.'],
      ['Hangul', 'syllable blocks',
        [['ㅎ', 'h', { lang: 'ko' }], '+', ['ㅏ', 'a', { lang: 'ko' }], '+', ['ㄴ', 'n', { lang: 'ko' }], '=', ['한', '<i>han</i>', { lang: 'ko', res: true }]],
        'Instead of writing letters in a flat line, Hangul stacks each syllable’s letters into a square block—so <bdi lang="ko">한글</bdi> (<i>Hangul</i>) packs six letters into two blocks.'],
    ]],
];
function wsToken(it) {
  if (it === '|') return '<span class="ws-sep" aria-hidden="true"></span>';
  if (typeof it === 'string') return `<span class="ws-op" aria-hidden="true">${esc(it)}</span>`;
  if (Array.isArray(it[0])) return `<span class="ws-grp">${it.map(wsToken).join('')}</span>`;
  const [ch, rd, o = {}] = it;
  const attrs = `${o.lang ? ` lang="${o.lang}"` : ''}${o.dir ? ` dir="${o.dir}"` : ''}`;
  return `<span class="ws-g${o.res ? ' res' : ''}"><bdi class="ws-ch"${attrs}>${esc(ch)}</bdi><span class="ws-rd">${rd}</span></span>`;
}
function wsExample([title, sub, items, note]) {
  return `<div class="ws-ex"><div class="ws-ex-h"><b>${esc(title)}</b>${sub ? `<span class="muted">${sub}</span>` : ''}</div><div class="ws-glyphs">${items.map(wsToken).join('')}</div><p class="ws-ex-p">${note}</p></div>`;
}
function scriptSection() {
  const T = DATA.script_table || {}, by = {};
  for (const l of LANGS) for (const sc of l._sc) (by[sc] = by[sc] || []).push(l);
  const CHIP_LIMIT = 9;
  // each script links to the ranking filtered by it, or directly to its sole language
  const chip = sc => {
    const ls = by[sc], name = scriptName((DATA.script_names || {})[sc] || sc);
    if (ls.length === 1) {
      const same = ls[0].name.toLowerCase() === name.toLowerCase();
      return `<a class="ws-chip" href="${LH(ls[0].code)}" title="${esc(`View ${ls[0].name} (only language in the Index written in ${name})`)}">${esc(name)} <span class="ws-cnt">${same ? '1' : esc(ls[0].name)}</span></a>`;
    }
    return `<a class="ws-chip" href="#ranking?sc=${sc}" title="${esc(`Filter ranking by ${name} (${ls.length.toLocaleString()} languages)`)}">${esc(name)} <span class="ws-cnt">${ls.length.toLocaleString()}</span></a>`;
  };
  const cards = SCRIPT_TYPES.map(([k, label, how, exs]) => {
    const scs = (T[k] || []).filter(sc => by[sc]).sort((a, b) => by[b].length - by[a].length);
    if (!scs.length) return '';
    const langN = new Set(scs.flatMap(sc => by[sc].map(l => l.code))).size;
    const meta = `${scs.length} ${scs.length === 1 ? 'script' : 'scripts'} · ${langN.toLocaleString()} ${langN === 1 ? 'language' : 'languages'}`;
    const cut = scs.length > CHIP_LIMIT + 2 ? CHIP_LIMIT : scs.length;
    const shown = scs.slice(0, cut).map(chip).join('');
    const rest = scs.slice(cut).map(chip).join('');
    return `<section class="ws-card">
      <div class="ws-head"><h4>${esc(label)}</h4><span class="ws-meta">${meta}</span></div>
      <p class="ws-desc">${how}</p>
      <div class="ws-exs">${exs.map(wsExample).join('')}</div>
      <div class="ws-scripts"><span class="ws-slab">Scripts</span><div class="ws-chips">${shown}</div>${rest ? `<details class="more ws-more"><summary>Show ${scs.length - cut} more scripts</summary><div class="ws-chips">${rest}</div></details>` : ''}</div>
    </section>`;
  }).filter(Boolean).join('');
  return `<h3>Writing systems</h3>
    <p>Scripts grouped by type using SIL's <a href="https://writingsystems.info" target="_blank" rel="noopener">Writing Systems Technical Resources</a>. Select any script to filter the Ranking by languages written in it.</p>
    <div class="ws-types">${cards}</div>`;
}

export const CORRECTIONS_EMAIL = 'corrections@langtechindex.org';
const SUPPORT_EMAIL = 'support@langtechindex.org';
const INDEPENDENCE = "The Index is maintained by Sandy Ritchie, an independent researcher formerly at Google and Google DeepMind. It receives no funding from, and has no affiliation with, any organisation it tracks, and applies the same rules to every provider.";
// Services listed by provider, alphabetically (open source and benchmarks last), then by name
const provRank = p => { const i = PROV_ORDER.indexOf(p); return i < 0 ? PROV_ORDER.length : i; };
const svcSort = (a, b) => provRank(a[1]) - provRank(b[1]) || a[0].localeCompare(b[0]);
// For providers: how a company's numbers are made, which companies count, and how to correct them
export function providersPage() {
  const C = DATA.coverage || { tech: [] }, T = DATA.config.dimensions.tech.technologies;
  const role = r => ({ consumer: 'Worldwide', regional: 'Some regions', open: 'Open model', quality: 'Benchmark' })[r] || r;
  // LLM lists differ in kind (an app's interface languages, or a model's), so say which each is
  const kindOf = (label, name, prov) => { if (label !== T.llm.label) return '';
    const s = DATA.services.find(x => x.technology === 'llm' && x.role === 'consumer' && x.name === name && x.provider === prov);
    return s ? `<br><span class="muted small">${esc(s.kind)}</span>` : ''; };
  const rows = C.tech.filter(([, , svcs]) => svcs.some(x => x[2] !== 'quality')).map(([label, , svcs]) => svcs.filter(x => x[2] !== 'quality').sort(svcSort)
    .map(([name, prov, r, n, ent], i) => `<tr>${i ? '' : `<td rowspan="${svcs.filter(x => x[2] !== 'quality').length}">${esc(label)}</td>`}<td>${esc(name)}${prov && PROV_ALL[prov] && !name.includes(PROV_ALL[prov]) && prov !== 'open' ? ` <span class="muted">${esc(PROV_ALL[prov])}</span>` : ''}${kindOf(label, name, prov)}</td><td>${role(r)}</td><td class="num">${n.toLocaleString()}</td><td class="num">${ent > n ? ent.toLocaleString() : ''}</td></tr>`).join('')).join('');
  $('#view').innerHTML = `<article class="about">
    <h2>For providers</h2>
    <p class="lede">How we count each provider's language support, which services are included, and how to send updates or corrections.</p>
    <h3>How a product's languages are counted</h3>
    <p>${COUNTING_NOTE}</p>
    <p>We read lists from providers' public pages—automatically on each build where possible, and by hand where not—and record the exact URL and date on every language profile. A product counts for any language its list names. Country-only lists (such as Siri's) map to each country's main language. Speech locales map to the variety spoken in that country (for example, ar-EG counts for Egyptian Arabic), while country-specific text-to-speech voices count for both the variety and the standard language.</p>
    <p>We only count documented support. Where a provider publishes no list, we use the nearest official source: Android translations from the Android Open Source Project, and Meta AI's languages from the Llama 4 model card.</p>
    <h3>Published quality</h3>
    <p>Where an independent evaluation from the last ${numWord(DATA.config.dimensions.tech.quality_max_age)} years measures a service's accuracy, that result scales its credit from half (poor) to full (good). Providers' own accuracy figures appear on language profiles for reference without affecting scores, and results older than ${numWord(DATA.config.dimensions.tech.quality_max_age)} years are excluded.</p>
    <p>For LLMs, we record each provider's official language list—whether app interface languages or supported model languages (specified in the table below). Because app-setting lists (ChatGPT, Claude, Grok) don't cover every language an assistant handles, languages absent from those lists are omitted rather than counted as missing. Models may also work unevenly in unlisted languages; counting documented support keeps the rules consistent across providers.</p>
    <h3>Which providers count, and how</h3>
    <p>A service counts as worldwide if it is offered globally and publishes a language list. Tell us below if we have missed one.</p>
    <p>A language is considered widely available for a technology when at least half of tracked worldwide services—or at least ${numWord(DATA.config.dimensions.tech.full_min)} of them—support it; the fixed floor stops the bar rising as we add services. A widely available language counts as well served if its LTDI score is at least ${DATA.config.dimensions.tech.served_min}. Below that threshold, it also needs sufficient open data (1,000 hours of transcribed speech, a million sentence pairs, or a billion words of web text) and no independent measurement from the last ${numWord(DATA.config.dimensions.tech.quality_max_age)} years showing poor accuracy. All other languages are treated as underrepresented for that technology. Regional services count together as one extra service for the languages they offer. Open models carry less weight than commercial services and never count as worldwide services.</p>
    <div class="tablebox"><table class="covtab provtab"><thead><tr><th>Technology</th><th>Service</th><th>Counted as</th><th class="num">Languages</th><th class="num">List entries</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="note">Counts are among the ${(DATA.coverage || {}).n?.toLocaleString() || ''} ranked languages. List entries are shown where known.</p>
    <h3>Correcting a count, or sending an updated list</h3>
    <p>To fix an error or report newly launched languages, email <span class="email">${CORRECTIONS_EMAIL}</span> or <a href="${REPO_URL}/issues/new/choose" target="_blank" rel="noopener">open a correction on GitHub</a> with a link to the official public page (documentation, help article or announcement). Spreadsheets or data files are welcome if they match a published source, as every value on the site links to one. Verified updates go live promptly and are archived in the next edition.</p>
    <h3>What providers can do</h3>
    <ul>
      <li><b>Publish a complete language list for each product</b> using BCP-47 codes (such as sw or ar-EG) and distinct variety names ("Egyptian Arabic", not "Arabic (Egypt)"). A machine-readable table on a documentation page is easiest to keep current.</li>
      <li><b>State what each list means:</b> model capabilities, app interface translations, or both.</li>
      <li><b>Publish per-language accuracy on public benchmarks</b> such as FLEURS (speech) or FLORES+ (translation)—ideally independently evaluated. Only independent figures affect scores, but self-reported numbers still help users judge readiness.</li>
      <li><b>Review the Opportunities tab</b> to see where your products have gaps and which open datasets are ready to build from; filter by company to view your own.</li>
      <li><b>Release open data and models.</b> Open speech, text and evaluation sets raise the baseline for every provider and improve a language's data score.</li>
    </ul>
    <p>Every data change and correction is recorded with its source in the repository's public history.</p>
    <h3>Who makes the Index</h3>
    <p>${INDEPENDENCE} All code, sourced values and past editions are open on <a href="${REPO_URL}" target="_blank" rel="noopener">GitHub</a>.</p>
  </article>`;
}
// What the Index is for, how far each source reaches, and the limits of the data, sources and views
export const REPO_URL = 'https://github.com/sandyfritchie/ltdi';
// The database download (ltdi/export.py writes the files and data/database.json when the site is published)
const DB_TABLES = [
  ['languages', 'One row per language or variety: codes, names, speakers, countries, scripts and endangerment'],
  ['technologies', 'The technologies tracked'],
  ['services', 'Every product, open model and benchmark checked, with its provider and source URL'],
  ['service_languages', 'Which services cover which languages, with source URL, date and any published quality figure'],
  ['datasets', 'Each dataset: contents, steward, licence and commercial-use status'],
  ['dataset_languages', 'Amount of data per language, how it was counted, and where to access it'],
  ['language_facts', 'All other recorded values: Wikipedia, Hugging Face, fonts, Unicode, service features and connectivity'],
  ['not_collected', 'Indicators not collected for a language, distinguishing uncollected data from zero'],
  ['indicators', 'Indicator definitions, units and target tables'],
];
let DB_INFO = null;
// Works and standards the Index draws on: [authors, year, title, venue, address] (the README lists the same)
const REFS = [
  ["Adebara, Ife, AbdelRahim Elmadany, Muhammad Abdul-Mageed and Alcides Alcoba Inciarte", "2022", "AfroLID: A Neural Language Identification Tool for African Languages", "Proceedings of the 2022 Conference on Empirical Methods in Natural Language Processing (EMNLP 2022)", "https://aclanthology.org/2022.emnlp-main.128/"],
  ["Ardila, Rosana, Megan Branson, Kelly Davis, Michael Henretty, Michael Kohler, Josh Meyer, Reuben Morais, Lindsay Saunders, Francis M. Tyers and Gregor Weber", "2020", "Common Voice: A Massively-Multilingual Speech Corpus", "Proceedings of the Twelfth Language Resources and Evaluation Conference (LREC 2020)", "https://aclanthology.org/2020.lrec-1.520/"],
  ["Asher, R. E. and Christopher Moseley (eds.)", "2007", "Atlas of the World's Languages", "2nd edn. London: Routledge", "https://www.routledge.com/Atlas-of-the-Worlds-Languages-2nd-Edition/Asher-Moseley/p/book/9780415310741"],
  ["Bandarkar, Lucas, et al.", "2024", "The Belebele Benchmark: a Parallel Reading Comprehension Dataset in 122 Language Variants", "Proceedings of the 62nd Annual Meeting of the Association for Computational Linguistics (ACL 2024)", "https://aclanthology.org/2024.acl-long.44/"],
  ["Barrault, Loïc, et al.", "2023", "Seamless: Multilingual Expressive and Streaming Speech Translation", "arXiv:2312.05187", "https://arxiv.org/abs/2312.05187"],
  ["Batsuren, Khuyagbaatar, et al.", "2022", "UniMorph 4.0: Universal Morphology", "Proceedings of the Thirteenth Language Resources and Evaluation Conference (LREC 2022)", "https://aclanthology.org/2022.lrec-1.89/"],
  ["Chang, Tyler A., Catherine Arnett, et al.", "2025", "Global PIQA: Evaluating Physical Commonsense Reasoning Across 100+ Languages and Cultures", "arXiv:2510.24081", "https://arxiv.org/abs/2510.24081"],
  ["Conneau, Alexis, Min Ma, Simran Khanuja, Yu Zhang, Vera Axelrod, Siddharth Dalmia, Jason Riesa, Clara Rivera and Ankur Bapna", "2023", "FLEURS: Few-Shot Learning Evaluation of Universal Representations of Speech", "2022 IEEE Spoken Language Technology Workshop (SLT)", "https://arxiv.org/abs/2205.12446"],
  ["Dryer, Matthew S. and Martin Haspelmath (eds.)", "2013", "The World Atlas of Language Structures Online (WALS)", "Leipzig: Max Planck Institute for Evolutionary Anthropology", "https://wals.info"],
  ["van Esch, Daan, Sandy Ritchie, Sebastian Ruder, Julia Kreutzer, Clara Rivera, Ishank Saxena and Isaac Caswell", "2024", "Connecting Language Technologies with Rich, Diverse Data Sources Covering Thousands of Languages", "Proceedings of the 2024 Joint International Conference on Computational Linguistics, Language Resources and Evaluation (LREC-COLING 2024): 3729–3746", "https://aclanthology.org/2024.lrec-main.331/"],
  ["Gala, Jay, et al.", "2023", "IndicTrans2: Towards High-Quality and Accessible Machine Translation Models for all 22 Scheduled Indian Languages", "Transactions on Machine Learning Research (TMLR)", "https://arxiv.org/abs/2305.16307"],
  ["Global Recordings Network", "2026", "Registry of Language Varieties (ROLV)", "Used with permission", "https://globalrecordings.net/en/rolv"],
  ["Hammarström, Harald, Robert Forkel, Martin Haspelmath and Sebastian Bank", "2026", "Glottolog 5.4", "Leipzig: Max Planck Institute for Evolutionary Anthropology", "https://glottolog.org"],
  ["Joshi, Pratik, Sebastin Santy, Amar Budhiraja, Kalika Bali and Monojit Choudhury", "2020", "The State and Fate of Linguistic Diversity and Inclusion in the NLP World", "Proceedings of the 58th Annual Meeting of the Association for Computational Linguistics (ACL 2020): 6282–6293", "https://aclanthology.org/2020.acl-main.560/"],
  ["Kargaran, Amir Hossein, Ayyoob Imani, François Yvon and Hinrich Schütze", "2023", "GlotLID: Language Identification for Low-Resource Languages", "Findings of the Association for Computational Linguistics: EMNLP 2023: 6155–6218", "https://aclanthology.org/2023.findings-emnlp.410/"],
  ["Kreutzer, Julia, et al.", "2022", "Quality at a Glance: An Audit of Web-Crawled Multilingual Datasets", "Transactions of the Association for Computational Linguistics 10: 50–72", "https://aclanthology.org/2022.tacl-1.4/"],
  ["Kudugunta, Sneha, et al.", "2023", "MADLAD-400: A Multilingual And Document-Level Large Audited Dataset", "Advances in Neural Information Processing Systems 36 (NeurIPS 2023), Datasets and Benchmarks Track", "https://arxiv.org/abs/2309.04662"],
  ["Li, Xinjian, Shinnosuke Takamichi, Takaaki Saeki, William Chen, Sayaka Shiota and Shinji Watanabe", "2023", "YODAS: YouTube-Oriented Dataset for Audio and Speech", "2023 IEEE Automatic Speech Recognition and Understanding Workshop (ASRU)", "https://arxiv.org/abs/2406.00899"],
  ["List, Johann-Mattis, et al.", "2022", "Lexibank: A Public Repository of Standardized Wordlists with Computed Phonological and Lexical Features", "Scientific Data 9: 316", "https://lexibank.clld.org"],
  ["de Marneffe, Marie-Catherine, Christopher D. Manning, Joakim Nivre and Daniel Zeman", "2021", "Universal Dependencies", "Computational Linguistics 47(2): 255–308", "https://aclanthology.org/2021.cl-2.11/"],
  ["Moran, Steven and Daniel McCloy (eds.)", "2019", "PHOIBLE 2.0", "Jena: Max Planck Institute for the Science of Human History", "https://phoible.org"],
  ["Moseley, Christopher (ed.)", "2010", "Atlas of the World's Languages in Danger", "3rd edn. Paris: UNESCO Publishing", "https://unesdoc.unesco.org/ark:/48223/pf0000187026"],
  ["NLLB Team, Marta R. Costa-jussà, et al.", "2022", "No Language Left Behind: Scaling Human-Centered Machine Translation", "arXiv:2207.04672", "https://arxiv.org/abs/2207.04672"],
  ["Oepen, Stephan, et al.", "2026", "HPLT 3.0: Very Large-Scale Multilingual Resources for LLMs and MT", "Proceedings of the Fifteenth Language Resources and Evaluation Conference (LREC 2026): 1409–1434", "https://arxiv.org/abs/2511.01066"],
  ["Ojo, Jessica, Odunayo Ogundepo, Akintunde Oladipo, Kelechi Ogueji, Jimmy Lin, Pontus Stenetorp and David Ifeoluwa Adelani", "2025", "AfroBench: How Good are Large Language Models on African Languages?", "Findings of the Association for Computational Linguistics: ACL 2025: 19048–19095", "https://aclanthology.org/2025.findings-acl.976/"],
  ["Omnilingual ASR team: Gil Keren, et al.", "2025", "Omnilingual ASR: Open-Source Multilingual Speech Recognition for 1600+ Languages", "arXiv:2511.09690", "https://arxiv.org/abs/2511.09690"],
  ["Omnilingual MT Team, Pierre Andrews, et al.", "2025", "BOUQuET: dataset, Benchmark and Open initiative for Universal Quality Evaluation in Translation", "Proceedings of the 2025 Conference on Empirical Methods in Natural Language Processing (EMNLP 2025)", "https://aclanthology.org/2025.emnlp-main.1400/"],
  ["Open Language Data Initiative", "", "FLORES+", "Multilingual machine translation evaluation benchmark", "https://huggingface.co/datasets/openlanguagedata/flores_plus"],
  ["Penedo, Guilherme, Hynek Kydlíček, Vinko Sabolčec, Bettina Messmer, Negar Foroutan, Amir Hossein Kargaran, Colin Raffel, Martin Jaggi, Leandro von Werra and Thomas Wolf", "2025", "FineWeb2: One Pipeline to Scale Them All: Adapting Pre-Training Data Processing to Every Language", "arXiv:2506.20920", "https://arxiv.org/abs/2506.20920"],
  ["Poelman, Wessel, Yanran Chen and Miryam de Lhoneux", "2026", "QQ: A Language Metadata Toolkit for Multilingual NLP", "arXiv:2603.00620", "https://arxiv.org/abs/2603.00620"],
  ["Pratap, Vineel, et al.", "2024", "Scaling Speech Technology to 1,000+ Languages", "Journal of Machine Learning Research 25(97): 1–52", "https://jmlr.org/papers/v25/23-1318.html"],
  ["Radford, Alec, Jong Wook Kim, Tao Xu, Greg Brockman, Christine McLeavey and Ilya Sutskever", "2023", "Robust Speech Recognition via Large-Scale Weak Supervision", "Proceedings of the 40th International Conference on Machine Learning (ICML 2023)", "https://arxiv.org/abs/2212.04356"],
  ["Ritchie, Sandy, Daan van Esch, Uche Okonkwo, Shikhar Vashishth and Emily Drummond", "2024", "LinguaMeta: Unified Metadata for Thousands of Languages", "Proceedings of the 2024 Joint International Conference on Computational Linguistics, Language Resources and Evaluation (LREC-COLING 2024): 10530–10538", "https://aclanthology.org/2024.lrec-main.921/"],
  ["SIL International", "", "Writing Systems Technical Resources", "", "https://writingsystems.info"],
  ["SIL International", "", "ISO 639-3 code set", "Registration Authority for ISO 639-3", "https://iso639-3.sil.org"],
  ["SIL International", "", "SIL Locale Data Repository (SLDR)", "", "https://github.com/silnrsi/sldr"],
  ["Simons, Gary F., Abbey L. L. Thomas and Chad K. K. White", "2022", "Assessing Digital Language Support on a Global Scale", "Proceedings of the 29th International Conference on Computational Linguistics (COLING 2022): 4299–4305", "https://aclanthology.org/2022.coling-1.379/"],
  ["Singh, Shivalika, et al.", "2025", "Global MMLU: Understanding and Addressing Cultural and Linguistic Biases in Multilingual Evaluation", "Proceedings of the 63rd Annual Meeting of the Association for Computational Linguistics (ACL 2025): 18761–18799", "https://aclanthology.org/2025.acl-long.919/"],
  ["Skirgård, Hedvig, et al.", "2023", "Grambank reveals the importance of genealogical constraints on linguistic diversity and highlights the impact of language loss", "Science Advances 9(16): eadg6175", "https://doi.org/10.1126/sciadv.adg6175"],
  ["SpeechColab", "2026", "GigaSpeechBench: Multilingual Real-World Speech Recognition Benchmark", "", "https://github.com/SpeechColab/GigaSpeechBench"],
  ["Tiedemann, Jörg", "2012", "Parallel Data, Tools and Interfaces in OPUS", "Proceedings of the Eighth International Conference on Language Resources and Evaluation (LREC 2012): 2214–2218", "https://aclanthology.org/L12-1246/"],
  ["Unicode Consortium", "2026", "Unicode Common Locale Data Repository (CLDR), version 49", "", "https://cldr.unicode.org"]
];
const dbCite = () => `Ritchie, Sandy (${DATA.edition.slice(0, 4)}). Language Technology Development Index (LTDI) database, edition ${DATA.edition}. https://langtechindex.org/#download`;
export function downloadPage() {
  const ed = DATA.edition, csvFile = `data/ltdi-database-${ed}.zip`, sqlFile = `data/ltdi-database-${ed}-sqlite.zip`;
  const mb = b => b ? `${(b / 1e6).toFixed(1)} MB` : '';
  const fill = () => {
    if (!DB_INFO || curRoute() !== 'download') return;
    const rows = Object.fromEntries(DB_INFO.tables.map(t => [t.name, t]));
    for (const el of document.querySelectorAll('[data-db-rows]')) el.textContent = (rows[el.dataset.dbRows]?.rows ?? '').toLocaleString();
    for (const el of document.querySelectorAll('[data-db-size]')) el.textContent = mb(DB_INFO[el.dataset.dbSize]?.bytes);
    for (const el of document.querySelectorAll('[data-db-cols]')) {
      const t = rows[el.dataset.dbCols];
      el.innerHTML = t ? `<div class="tablebox"><table class="covtab dbcols"><thead><tr><th>Column</th><th>Type</th><th>Meaning</th></tr></thead><tbody>${t.columns.map(c => `<tr><td><span class="code">${esc(c.name)}</span></td><td class="muted">${esc(c.type)}</td><td>${esc(c.description)}</td></tr>`).join('')}</tbody></table></div>` : '';
    }
  };
  $('#view').innerHTML = `<article class="about dbpage">
    <h2>Download the database</h2>
    <p class="lede">Every recorded value in the Index as plain tables: service support, open datasets and where to find them, and all language facts—each with its source and retrieval date.</p>
    <div class="dbfiles">
      <a class="dbfile" href="${csvFile}" download><span class="dbfmt">CSV</span><span><b>Tables as CSV files</b><br><span class="muted small">One file per table, with column README and Data Package metadata · zip, <span data-db-size="csv"></span></span></span></a>
      <a class="dbfile" href="${sqlFile}" download><span class="dbfmt">SQL</span><span><b>One SQLite database</b><br><span class="muted small">Indexed SQLite database with the same tables · zip, <span data-db-size="sqlite"></span></span></span></a>
    </div>
    <p class="muted small">Edition ${esc(ed)}, rebuilt for every edition under <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a>. Index scores aren't included here—download them from the <a href="#about">About page</a>.</p>
    <h3>What's in it</h3>
    <div class="tablebox"><table class="covtab dbcols"><thead><tr><th>Table</th><th class="num">Rows</th><th>Each row</th></tr></thead><tbody>
      ${DB_TABLES.map(([t, d]) => `<tr><td><span class="code">${t}</span></td><td class="num" data-db-rows="${t}"></td><td>${d}</td></tr>`).join('')}
    </tbody></table></div>
    <p>Every table joins to <span class="code">languages</span> on the language code used in page URLs. Column definitions:</p>
    ${DB_TABLES.map(([t]) => `<details class="prov"><summary><span class="code">${t}</span></summary><div data-db-cols="${t}"></div></details>`).join('')}
    <h3>Getting the data itself</h3>
    <p>In <span class="code">dataset_languages</span>, <span class="code">repository</span> identifies the host (<span class="code">huggingface:google/fleurs</span>, <span class="code">commonvoice</span>, <span class="code">openslr</span>, <span class="code">mozilladatacollective</span>, or a website), <span class="code">subset</span> gives the language identifier (a Hugging Face config such as <span class="code">ha_ng</span>, a folder or a locale), and <span class="code">access_url</span> links to the source page. With Hugging Face <span class="code">datasets</span>, these load as <span class="code">load_dataset("google/fleurs", "ha_ng")</span>. Some datasets require accepting terms on their host page; always check <span class="code">datasets.licence</span> and the original page before use. Paid or restricted corpora have <span class="code">access</span> set to <span class="code">licence</span> and are excluded from scores.</p>
    <p>Example: all open speech datasets for Hausa that allow commercial use, largest first:</p>
    <pre class="dbcode">SELECT d.name, dl.amount, dl.unit, d.licence, dl.repository, dl.subset
FROM dataset_languages dl JOIN datasets d ON d.id = dl.dataset
WHERE dl.language = 'ha' AND d.category = 'speech'
  AND d.counted AND d.commercial_use = 'yes'
ORDER BY dl.amount DESC;</pre>
    <p>Or in Python (pandas): languages with over 100 hours of open speech and no worldwide speech-to-text service:</p>
    <pre class="dbcode">import pandas as pd
t = lambda n: pd.read_csv(f"ltdi-database-${esc(ed)}/{n}.csv")
langs, facts, svc, offers = t("languages"), t("language_facts"), t("services"), t("service_languages")
hours = facts[facts.indicator == "open_speech_hours"].set_index("language").value
worldwide_asr = svc[(svc.technology == "speech_input") &amp; (svc.role == "consumer")].id
served = set(offers[offers.service.isin(worldwide_asr) &amp; (offers.listing == "listed")].language)
print(langs[langs.code.map(hours).gt(100) &amp; ~langs.code.isin(served)][["code", "name", "speakers"]])</pre>
    <h3>Reading it carefully</h3>
    <ul>
      <li>No row in <span class="code">service_languages</span> means the service doesn't list the language; no row in <span class="code">dataset_languages</span> means no data was found. Uncollected values are listed in <span class="code">not_collected</span>.</li>
      <li><span class="code">how_counted</span> records how each amount was obtained: <span class="code">measured</span> across all files, <span class="code">sampled</span> and scaled up, <span class="code">published</span> by the makers, <span class="code">listing</span> from catalogue text, or <span class="code">counted</span> from source files.</li>
      <li>Datasets can overlap. Use <span class="code">open_speech_hours</span> in <span class="code">language_facts</span> for deduplicated totals rather than summing rows in <span class="code">dataset_languages</span>.</li>
      <li>Service lists reflect documented support, not quality. Speech locales (like ar-EG) map to local varieties (Egyptian Arabic); country TTS voices count for both the variety and the standard. Quality figures appear in <span class="code">result</span> with evaluator and date.</li>
      <li>Every row cites its source and retrieval date (<span class="code">retrieved</span>). See <a href="#about">About</a> to report corrections.</li>
    </ul>
    <h3>Cite</h3>
    <p class="cite">${esc(dbCite())}</p>
  </article>`;
  if (DB_INFO) fill();
  else fetch(`data/database.json?v=${DATA.v}`).then(r => r.ok ? r.json() : null).then(j => { if (j) { DB_INFO = j; fill(); } }).catch(() => {});
}
const citeText = () => `Ritchie, Sandy (${DATA.edition.slice(0, 4)}). Language Technology Development Index (LTDI), edition ${DATA.edition} (methodology ${DATA.config.meta.methodology_version}). https://langtechindex.org`;
export function about() {
  // the official-language areas' names come with the map's data: fill them in once it's loaded
  loadGeo().then(() => { const on = document.getElementById('offnames'); if (on && officialNames()) on.textContent = officialNames(); });
  const C = DATA.coverage || { n: LANGS.length, meta: [], data: [], tech: [] }, N = C.n;
  const pct = n => { const p = n / N * 100; return p > 0 && p < 1 ? '<1%' : Math.round(p) + '%'; };
  const row = (label, n, extra = '') => `<tr><td>${label}</td><td class="num">${n.toLocaleString()}</td>
    <td class="covbar"><span style="width:${Math.max(n ? 0.6 : 0, n / N * 100).toFixed(2)}%"></span></td><td class="num pct">${pct(n)}</td>${extra}</tr>`;
  const table = (rows, head = 'Source') => `<div class="tablebox"><table class="covtab"><thead><tr><th>${head}</th><th class="num">Languages</th><th class="covbar"><span class="sronly">Share of languages</span></th><th class="num">Share</th></tr></thead>
    <tbody>${rows}</tbody></table></div>`;
  const ROLE = { consumer: '', open: 'open', regional: 'some regions', quality: 'quality measured' };
  const techRows = C.tech.map(([label, any, svcs]) => `<tr class="grp"><td><details class="covsvc"><summary>${esc(label)} <span class="muted">· any service</span></summary>
      <ul>${svcs.slice().sort(svcSort).map(([name, prov, role, n, ent]) => `<li><span>${esc(name)}${prov && PROV_ALL[prov] && !name.includes(PROV_ALL[prov]) && prov !== 'open' ? ` <span class="muted">${esc(PROV_ALL[prov])}</span>` : ''}${ROLE[role] ? ` <span class="tag">${ROLE[role]}</span>` : ''}</span><b>${n.toLocaleString()}${ent > n ? ` <span class="muted" title="Entries in the company's own list, where several can be one language">of ${ent.toLocaleString()} entries</span>` : ''}</b></li>`).join('')}</ul></details></td>
    <td class="num">${any.toLocaleString()}</td><td class="covbar"><span style="width:${(any / N * 100).toFixed(2)}%"></span></td><td class="num pct">${pct(any)}</td></tr>`).join('');
  const nArea = (C.meta.find(m => /Area on the map/.test(m[0])) || [0, 0])[1];
  $('#view').innerHTML = `<article class="about">
    <h2>About the Index</h2>
    <p class="lede">The Language Technology Development Index tracks how well technology supports the world's languages, and how much open data exists to build more. Edition ${esc(DATA.edition)} (method ${esc(DATA.config.meta.methodology_version)}) scores ${LANGS.length.toLocaleString()} living languages from 0 to 1 on data and technology, placing each in a tier.</p>
    <h3>What it's for</h3>
    <ul class="aims">
      <li><b>The whole picture.</b> Every language with a record—not just the hundred or so usually covered by tech providers and benchmarks—making the gap between best- and least-served languages visible.</li>
      <li><b>Actionable opportunities.</b> A language-by-language breakdown of missing tools and data, highlighting where builders, researchers and funders can make the biggest difference.</li>
      <li><b>Speakers as well as languages.</b> Speaker counts, locations and internet access let you weigh coverage by population, not just language count.</li>
      <li><b>Transparent and verifiable.</b> Every value links to its source, and all code and data are open on <a href="${REPO_URL}" target="_blank" rel="noopener">GitHub</a>.</li>
      <li><b>Progress over time.</b> Where historical records exist, the Charts tab tracks how support has grown since 2019.</li>
    </ul>
    <h3>Scope and approach</h3>
    <p>The Index covers languages spoken and written today, including constructed and classical languages still in use, such as Esperanto, Latin and Sanskrit. Extinct languages keep their pages but aren't ranked. It doesn't yet cover sign languages: the technologies and data it tracks are for speech and text, and sign language technology needs measures of its own.</p>
    <p>A low score describes what the services and sources tracked here offer, not what a language or its speakers need. Some communities don't want technology built for their language, or want to build it themselves, and some restrict who may use their recordings and texts, especially of sacred or ceremonial language. The Opportunities pages show where technology is missing, not where it should be built without the people who speak the language.</p>
    <p>Work on a language should be led by its speakers or done with them, and, where they apply, should follow the <a href="https://www.gida-global.org/care" target="_blank" rel="noopener">CARE Principles for Indigenous Data Governance</a>: collective benefit, authority to control, responsibility and ethics. Only openly licensed or published data is counted here, and even open data should be used as its makers and communities intend.</p>
    <h3>How a language is scored</h3>
    <p>Each dimension averages indicators scaled from 0 to 1 (mostly logarithmically, so the first thousand sentences count more than the millionth). The overall score is their geometric mean, LTDI = √(data × technology), following the UN Human Development Index. Because of the geometric mean, a gap in either dimension pulls the score down: a language with abundant data but no keyboard cannot score highly.</p>
    <p>Each technology scores by the share of checked services that list the language, weighted by depth (such as features or voice types) and adjusted where independent quality measurements exist. Open models carry less weight than commercial services. Because scoring uses a share, adding a new service that omits a language lowers its score.</p>
    <p>Three foundational technologies carry half weight: locale data (CLDR dates, numbers and names; or SIL's SLDR at half of CLDR's basic level when CLDR has none), voice assistants (since they largely combine speech-to-text, text-to-speech and LLMs already scored), and language identification. Language identification scores in full when any tracked tool—open or commercial—recognises the language, as what matters is whether its text can be detected at all. Unicode script encoding is reported but not scored, as nearly every documented script is already encoded.</p>
    <p>Each dimension has a floor of ${DATA.config.meta.floor} so an empty dimension doesn't zero out the LTDI score. Ranks, however, use unfloored values: any language with recorded data or technology outranks those with none, and language pages show the unfloored score wherever the floor applies.</p>
    <p>The top three tiers use score thresholds: ${DATA.config.tiers.cutoffs.map(([, t, c]) => `${t} from ${c}`).join(', ')}. Below Medium, where small score differences mean little, tiers reflect what is recorded: ${DATA.config.tiers.stages.map(([, t, d]) => `<b>${esc(t)}</b>, ${esc(d.charAt(0).toLowerCase() + d.slice(1))}`).join('; ')}. Because these stages describe type rather than volume, a language with open tools only can outscore one with a single commercial service.</p>
    <p>Spoken varieties whose speakers normally write a standard language (such as Swiss German, Kölsch or Egyptian Arabic) are scored and ranked on their own resources alone; the standard's written data and text tools count for the standard. Dari and Southern Pashto are exceptions, as their written forms are standard Persian and Pashto and sources label them accordingly.</p>
    <p>A variety is treated this way when schooling, media and official writing use the standard and writing in the variety itself is mostly informal (such as Cantonese or Swiss German in messaging). Varieties with their own written standard, literature or official status—including Saraiki, Western Punjabi, Low German, Scots, Sicilian, Neapolitan, Venetian and Montenegrin—are scored as languages in their own right.</p>
    <h3>Why something is missing for a language</h3>
    <p>Most sources cover only a fraction of the world's languages, so most values are missing. Absence usually means a source doesn't track the language, not that nothing exists—it may have archived speech data or an unlisted keyboard. Below is the coverage of each source across the ${N.toLocaleString()} ranked languages.</p>
    <h4>Language information</h4>
    ${table(C.meta.map(([l, n]) => row(esc(l), n)).join(''), 'What the page shows')}
    <h4>Data</h4>
    ${table(C.data.map(([l, n]) => row(esc(l), n)).join(''), 'Indicator')}
    <h4>Technology</h4>
    ${table(techRows, 'Technology')}

    ${scriptSection()}
    <h3>The Plan tab's columns</h3>
    <p><b>Online in 5 yrs</b> estimates speakers online in five years and their share of all speakers. <b>Countries</b> uses ISO 3166 codes ordered by speaker count, excluding immigrant-only populations so the language, script and country form a standard locale (such as pnb-Arab-PK).</p>
    <p><b>Open models</b> lists open models covering the language; turning on the commercial-use switch excludes non-commercial licences. Self-reported model benchmarks aren't shown because they use inconsistent test sets.</p>
    <p><b>Speech</b> totals open speech data across three categories—<b>Read</b> (studio and scripted datasets such as Common Voice, Kathbath, NaijaVoices, Multilingual LibriSpeech, NCHLT, WAXAL, Bloom Library, OpenSLR and Mozilla Data Collective), <b>Spontaneous</b> (conversational speech such as Common Voice Spontaneous Speech, IndicVoices, SPRING-INX, Vaani, AfriVoice, WaZoBiaSpeech, Swivuriso and the Omnilingual ASR Corpus), and <b>Media</b> (radio, parliamentary recordings and subtitled YouTube audio from Shrutilipi, VoxPopuli, ParlaSpeech and YODAS2, filtered for language accuracy). <b>Total hours</b> sums all three. <b>Test set</b> indicates coverage by FLEURS or Common Voice's test split; test sets are excluded from training totals.</p>
    <p><b>Sentence pairs</b> combines OPUS with Google's professionally translated SMOL and GATITOS sets. <b>Words of web text</b> takes the largest count among FineWeb-2, MADLAD-400 and HPLT 3.0. <b>Short of target</b> shows the gap to one million sentence pairs or 100 million words. With the commercial-use switch on, only commercially licensed speech datasets are counted (individual OPUS corpus licences aren't checked).</p>
    <p><b>Ready to build</b> flags languages with enough data to start building plus a public evaluation set: 100+ speech hours and FLEURS or Common Voice for speech-to-text; 10+ voice-suited speech hours for text-to-speech (evaluated by listening); 100,000+ sentence pairs and FLORES+ for translation; and 100M+ web words plus Belebele or FLORES+ for LLMs. Sorting by this column puts ready languages first, ordered by reach. The CSV download also includes readiness checklists and commercial coverage.</p>
    <h3>Caveats and shortcomings</h3>
    <h4>Languages and speakers</h4>
    <ul>
      <li>Language codes, names, countries, speaker counts, scripts and endangerment come from <a href="https://github.com/google-research/url-nlp/tree/main/linguameta" target="_blank" rel="noopener">LinguaMeta</a>, which compiles sources from different dates. Speaker counts aim to include second-language speakers: for the 250 most spoken languages, Wikipedia's total is used where it's larger than LinguaMeta's. Most others count only first-language speakers, so figures aren't strictly comparable. All counts are rough: sources disagree, censuses ask different questions and rely on self-reporting, and many figures are decades old. Each language page gives its count's source and date where known.</li>
      <li>Language boundaries follow LinguaMeta and ISO 639-3. Some macrolanguages (Arabic, Swahili, Persian) are scored as single entries, noted on their pages; spoken varieties whose speakers write a standard language (such as Yue Chinese and Mandarin) are ranked on their own resources.</li>
      <li>Languages without a speaker count cannot be ranked by reach in Opportunities.</li>
      <li>Endangerment uses UNESCO levels from LinguaMeta, falling back to Glottolog's Agglomerated Endangerment Status (mapped from safe through to extinct). Clear cases where a minority variety's status was applied to a whole language are corrected. Extinct languages with no recorded speakers keep their pages but are excluded from rankings, totals and charts.</li>
    </ul>
    <h4>Countries</h4>
    <ul>
      <li>LinguaMeta lists languages traditionally spoken in each country. Immigrant, diaspora and additional Indigenous populations come from national censuses (UNSD, US ACS, UK ONS 2021, Australia ABS 2021, Statistics Canada 2021 and Brazil IBGE 2022). Many countries with large diaspora communities lack usable census language data (including France, Germany, Spain, Italy, the Netherlands, the Gulf states, Japan and Nigeria), so their views show LinguaMeta's lists only.</li>
      <li>Censuses vary in question wording, date and language grouping (such as "Chinese"), so counts aren't comparable across countries. Census figures affect country and region views only, never scores.</li>
    </ul>
    <h4>Data</h4>
    <ul>
      <li>Web-crawled text for underrepresented languages often contains wrong-language noise (Kreutzer et al., 2022). We take the largest count among FineWeb-2 (LID-filtered), MADLAD-400 (manually audited) and HPLT 3.0 (sampled and verified here with GlotLID). Text dominated by Bible sites is discounted. Web-mined OPUS corpora are LID-sampled to filter out wrong languages, though this doesn't catch poor translations, making OPUS totals an upper bound. Google's professionally translated SMOL and GATITOS count in full.</li>
      <li>Wikipedia article counts are capped per active editor to limit bot-generated stubs. Hugging Face datasets tagged with over 20 languages count fractionally.</li>
      <li>Open speech hours combine very different recordings—studio reads, crowdsourced clips and subtitled video—equally. For text-to-speech, YODAS2 YouTube audio is excluded due to background music and imprecise subtitles. Only human-transcribed or human-corrected speech counts; machine-transcribed sets (such as GigaSpeech 2, WenetSpeech and auto-captions) are excluded. Free datasets on Mozilla Data Collective count at their stated hours; paid or restricted corpora (including LDC, ELRA and ACLCLP) are listed on language pages for reference but excluded from scores. Each language's Sources section shows dataset breakdowns and how hours were measured.</li>
      <li>Open non-commercial models and datasets (such as NLLB-200, SeamlessM4T v2, MMS-TTS, Tiny Aya, NaijaVoices, BembaSpeech and JSUT) count in the main index because researchers and communities can use them freely. Product teams can filter them out on the Plan tab with the commercial-use switch, and commercial-use status is listed under Sources and in the database download.</li>
      <li>Font coverage is checked but not scored: Google Noto already renders nearly every language with a documented character set.</li>
    </ul>
    <h4>Technology</h4>
    <ul>
      <li>Support is read from providers' published language lists, which can lag behind or overstate actual capabilities, and "supported" means different things to different companies. A few lists without machine-readable pages are read by hand.</li>
      <li>Quality data is scarce. Only independent evaluations from the last ${numWord(DATA.config.dimensions.tech.quality_max_age)} years adjust scores—reducing credit down to half for poor results. Unmeasured services count in full. Providers' own recent figures appear on language pages without affecting scores; older results are excluded. For most services, the Index measures availability rather than quality.</li>
      <li>LLM support tracks official lists across chat apps (ChatGPT, Claude, Copilot, Gemini, Grok), writing tools (Apple Intelligence, Galaxy AI) and models (Llama 4, Mistral, Qwen3, Command A+, Amazon Nova). Because ChatGPT, Claude and Grok list app interface languages only, unlisted languages are omitted rather than penalised. Models may work unevenly beyond their official lists; counting documented support keeps the standard consistent.</li>
      <li>Regional providers count together as one extra service, only for the languages they offer.</li>
      <li>Voice assistants combine each provider's current and next-generation assistants (Google Assistant / Gemini for Home, Siri, Alexa / Alexa+, Bixby) plus AI voice modes (ChatGPT Voice, Claude voice mode, Copilot Voice). Gemini for Home and Alexa+ are in early access; Alexa+ languages come from Amazon's launch announcements. This row carries half weight.</li>
      <li>Scored independent quality results currently come from AfroBench (2025, GPT-4o and Gemini 1.5 Pro translation), Global PIQA (2026, best of Gemini 3.1 Pro, GPT-5.4 and Claude Sonnet 4.6), BOUQuET (2026, MADLAD-400 MT and six non-Meta LLMs) and GigaSpeechBench (2026, ASR error rates across six services). Each is a snapshot of specific models and may lag behind newer releases. Self-reported results (Claude Fable 5.2 on Global-MMLU, OpenAI o3 on MMMLU) and MMLU-ProX (2025) are shown for reference only.</li>
      <li>Country-coded speech locales (such as ar-EG) map to the local variety (Egyptian Arabic); country TTS voices count for both the variety and the standard language.</li>
    </ul>
    <h4>Reach</h4>
    <ul><li>Online speaker estimates use World Bank national averages, which overstate internet access among rural and minority-language speakers.</li>
      <li><b>Speakers</b> sums each language individually, so multilingual people are counted once per language and global totals exceed world population. <b>People</b> and <b>Online</b> cap each country's sum at its total population (or online population) before adding countries together. Within a country, speakers of different languages are still treated as distinct up to that cap, making it an upper estimate.</li></ul>
    <h4>Maps</h4>
    <ul>
      <li>Language areas come from Glottography's digitisation of Asher and Moseley's <i>Atlas of the World's Languages</i> (2007), covering ${nArea.toLocaleString()} languages; areas are coarse and often overlap. For <span id="offnames">${officialNames() || 'a few languages'}</span>, areas reflect official status (Wikipedia via Glottography).</li>
      <li>On the Languages map, each language appears as one point from LinguaMeta, so cross-border languages show in only one country.</li>
      <li>Land share by tier reflects the highest-tier language spoken in each place, showing where at least one supported language is present—not that every resident is served.</li>
    </ul>
    <h4>Language pages</h4>
    <ul><li>Writing samples show Article 1 of the Universal Declaration of Human Rights where available, or an example sentence from Tatoeba or Wikipedia if neither a UDHR text nor recording exists. Recordings are Article 1 read aloud (up to 25 seconds) from Wikimedia Commons, and are never paired with non-matching text.</li></ul>
    <h4>Opportunities</h4>
    <ul><li>Opportunities highlight gaps in tracked sources, ranked by potential community impact (reach, gap size and technology weight). Effort tags (S to XL) reflect available open models, data and test sets as rough guides, not project estimates; gaps may already be filled by untracked tools.</li>
      <li>The Plan tab ranks unsupported languages by projected online speakers in five years. Because estimates rely on LinguaMeta speaker counts and national connectivity averages, they favour large languages and overstate rural reach, and ignore demand, cost or competition. "Commercially usable" reflects published licences and is not legal advice.</li>
      <li>Opportunities appear only where a practical first step exists (for example, text tools require written text). Unserved technologies still receive a first-step card, while languages with nothing recorded get a single documentation card. Before you select a language, cards are grouped by language and ordered by reach.</li></ul>

    ${stabilitySection()}
    ${validationSection()}
    ${inclusionSection()}
    <h3>Independence and accuracy</h3>
    <p>${INDEPENDENCE} The Index is a starting point for exploring language technology and data, not an authoritative record. Errors and omissions are inevitable because it relies on public documentation and open repositories, while much language work lives elsewhere. Follow the source links on each page for full detail.</p>
    <h3>Corrections and feedback</h3>
    <p>Found an error, an outdated product row, or a missing source? Email <span class="email">${CORRECTIONS_EMAIL}</span> or <a href="${REPO_URL}/issues/new/choose" target="_blank" rel="noopener">open an issue on GitHub</a>. Including a link to an official source is the fastest way to get it updated; verified changes enter the next build with citations. Providers can see how counts work on <a href="#providers">For providers</a>. For anything else, email <span class="email">${SUPPORT_EMAIL}</span>.</p>
    ${PATHS && window.goatcounter ? `<h3>Privacy</h3>
    <p>We count visits with <a href="https://www.goatcounter.com" target="_blank" rel="noopener">GoatCounter</a>, which uses no cookies and collects no personal data—only page path, referrer, browser, screen size and approximate country.</p>` : ''}

    <h3>Download and cite</h3>
    <p><b><a href="#download">Download the full database</a></b> (CSV or SQLite): every recorded value, source and dataset location.</p>
    <p>Edition scores are available as a <a href="data/ltdi-${DATA.edition}.csv" target="_blank" rel="noopener">CSV file</a> (rank, tier, floored and unfloored dimensions, technology scores and written standards; see <a href="data/ltdi-${DATA.edition}.json" target="_blank" rel="noopener">schema and method hashes</a>) alongside a <a href="data/ltdi-${DATA.edition}-services.csv" target="_blank" rel="noopener">services table</a> listing every service and benchmark per language. Raw records live in <a href="${REPO_URL}/tree/main/data/records" target="_blank" rel="noopener">data/records</a> and past editions in <a href="${REPO_URL}/tree/main/data/editions" target="_blank" rel="noopener">data/editions</a>. Data is licensed <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a>; code is MIT.</p>
    <p class="cite">${esc(citeText())}</p>
    <h3>Data for your own tools</h3>
    <p>Every language has a stable JSON endpoint, such as <span class="code">https://langtechindex.org/api/v1/languages/yo.json</span>, containing scores, service coverage, sourced facts, countries, locales, family, engineering flags and opportunities. Also available: <span class="code">api/v1/index.json</span> (all languages), <span class="code">api/v1/languages.ndjson.gz</span> (bulk archive), <span class="code">api/v1/lookup.json</span> (lookup by ISO 639-3, Glottocode or name) and <span class="code">api/v1/schema.json</span>. Within v1, fields are only ever added, never renamed or removed; breaking changes move to v2 while v1 stays live for at least one edition.</p>
    <h3>Sources and credits</h3>
    <p>Metadata comes from LinguaMeta, with scripts from <a href="https://github.com/WPoelman/qwanqwa" target="_blank" rel="noopener">QQ</a> (CC BY-SA 4.0), fallback endangerment from Glottolog (with the UNESCO Atlas, via Wikidata, to settle disagreements), further countries from Glottolog, and fallback and second-language speaker counts from Wikipedia. Varieties combine Global Recordings Network's Registry of Language Varieties (used with permission) and Glottolog dialects. Census data comes from UNSD, the US Census Bureau and national statistics offices; connectivity from the World Bank. Map areas come from <a href="https://glottography.github.io" target="_blank" rel="noopener">Glottography</a> (CC BY 4.0) on a Natural Earth base map. Writing samples come from <a href="https://github.com/eric-muller/udhr" target="_blank" rel="noopener">UDHR in XML</a>, Wikisource, Tatoeba and Wikipedia; script types from SIL's <a href="https://writingsystems.info" target="_blank" rel="noopener">Writing Systems Technical Resources</a> (CC BY-SA 4.0); Article 1 recordings from <a href="https://commons.wikimedia.org/wiki/Category:Audio_recordings_of_Article_1_of_the_Universal_Declaration_of_Human_Rights" target="_blank" rel="noopener">Wikimedia Commons</a> (many via LibriVox). All other sources are cited on each language page. The methodology builds on van Esch, Ritchie et al. (2024), <a href="https://aclanthology.org/2024.lrec-main.331/" target="_blank" rel="noopener">Connecting Language Technologies with Rich, Diverse Data Sources Covering Thousands of Languages</a>.</p>
    <h3>References</h3>
    <ul class="refs">${REFS.map(([a, y, t, v, u]) => `<li>${esc(a)}${y ? ` (${y})` : ''}. ${esc(t)}.${v ? ` ${esc(v)}.` : ''} <a href="${u}" target="_blank" rel="noopener">${esc(u.replace(/^https:\/\//, '').replace(/\/$/, ''))}</a></li>`).join('')}</ul>
  </article>`;
}

