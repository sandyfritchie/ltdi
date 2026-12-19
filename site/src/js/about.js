// ---------------------------------------------------------------- about
// What's tracked, the rule for including a service, and what's known to be missing
import { $, DATA, LANGS, LH, PATHS, curRoute, esc, numWord } from './core.js';
import { TIER_KEYS, TIER_LABEL } from './ranking.js';
import { PROV_ALL, PROV_ORDER } from './language.js';
import { TIERC, loadGeo, officialNames } from './charts-map.js';
// Widely used products that publish no list of the languages they support, so the Index can't count them:
// [technology, product, provider, what the provider says, its page]. Shown on For providers, in About's caveats and
// under each technology in About's coverage table
const UNLISTED = [
  ['llm', 'DeepSeek-V4', 'DeepSeek', 'No statement of supported languages', 'https://api-docs.deepseek.com/news/news260424'],
  ['llm', 'Gemma 4', 'Google', 'Out-of-the-box support for 35+ languages, pre-trained on 140+', 'https://ai.google.dev/gemma/docs/core/model_card_4'],
  ['llm', 'Muse Glimmer', 'Meta', 'Trained on more than 100 languages', 'https://huggingface.co/meta-models/Muse-Glimmer-30B'],
  ['llm', 'Qwen3.5', 'Alibaba', '201 languages and dialects (the Index uses Qwen3\u2019s list of 119)', 'https://www.alibabacloud.com/blog/qwen3-5-towards-native-multimodal-agents_602894'],
  ['speech_input', 'GPT Transcribe', 'OpenAI', 'Accepts language codes but names none; the older whisper-1 has Whisper\u2019s 98', 'https://developers.openai.com/api/docs/guides/speech-to-text'],
  ['speech_input', 'Gemini API transcription', 'Google', 'No language list; Google points to Cloud Speech-to-Text for dedicated use', 'https://ai.google.dev/gemini-api/docs/audio'],
  ['keyboard', 'Samsung Keyboard', 'Samsung', 'No list of keyboard languages', ''],
  ['interface', 'Facebook and WhatsApp', 'Meta', 'No list of interface languages', ''],
  ['interface', 'Google Search', 'Google', 'No list of interface languages', ''],
];
function inclusionSection() {
  const S = DATA.services;
  const by = role => S.filter(s => s.role === role);
  const companies = [...new Set([...by('consumer'), ...by('regional')].map(s => s.provider))].sort((a, b) => PROV_ORDER.indexOf(a) - PROV_ORDER.indexOf(b));
  const regional = [...new Set(by('regional').map(s => s.provider))].sort((a, b) => PROV_ORDER.indexOf(a) - PROV_ORDER.indexOf(b));
  return `<h3>What's included and why</h3>
    <p>The Index tracks ${by('consumer').length + by('regional').length} commercial services from ${companies.length} providers (${companies.map(p => esc(PROV_ALL[p] || p)).join(', ')}), ${by('open').length} open models and tools, and ${by('measured').length} published LLM benchmarks. Full details are in <a href="${REPO_URL}/blob/main/config/services.csv" target="_blank" rel="noopener">config/services.csv</a>.</p>
    <p>We include widely used products and open tools whose makers publish an official, verifiable language list (or per-language benchmark results). Because we read official lists rather than testing products, unlisted languages aren't counted even if a tool handles them. Regional providers (${regional.map(p => esc(PROV_ALL[p] || p)).join(', ')}) count together as one extra service for the languages they list, so languages outside their regions aren't penalised.</p>
    <p>Some major products are omitted because they publish no language list, such as Samsung Keyboard, Gemma 4 and DeepSeek; <a href="#providers">For providers</a> lists them all. If an official list exists, send us a link below.</p>`;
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
const COUNTING_NOTE = "Each count reflects distinct languages in a provider's published list, linked on every language profile. Providers often list regional locales, separate scripts or sub-varieties individually; we count each language once, so our totals are usually lower than a provider's headline number.";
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

export const CORRECTIONS_EMAIL = 'corrections@langtechindex.org';
const SUPPORT_EMAIL = 'support@langtechindex.org';
const INDEPENDENCE = "The Index is maintained by Sandy Ritchie, an independent researcher formerly at Google and Google DeepMind. It receives no funding from, and has no affiliation with, any organisation it tracks, and applies the same rules to every provider.";
// Services listed by provider, alphabetically (open source and benchmarks last), then by name
const provRank = p => { const i = PROV_ORDER.indexOf(p); return i < 0 ? PROV_ORDER.length : i; };
const svcSort = (a, b) => provRank(a[1]) - provRank(b[1]) || a[0].localeCompare(b[0]);
// For providers: how a company's numbers are made, which companies count, and how to correct them
export function providersPage() {
  const C = DATA.coverage || { tech: [] }, T = DATA.config.dimensions.tech.technologies;
  const role = r => ({ consumer: 'Worldwide', regional: 'Some regions', open: 'Open source', quality: 'Benchmark' })[r] || r;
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
    <p>We read providers' public pages—automatically where possible, and by hand where not—and record the source URL and date on every language profile. Country-only lists (such as Siri's) map to each country's main language. Speech locales map to the local variety (so ar-EG counts for Egyptian Arabic), while country text-to-speech voices count for both the variety and the standard language.</p>
    <p>We count only documented support. Where a provider publishes no product list, we use the nearest official source: Android framework translations from AOSP, Meta AI's languages from the Llama 4 model card, and Gemini Live's from the Gemini Live API.</p>
    <h3>Published quality</h3>
    <p>Where an independent evaluation from the last ${numWord(DATA.config.dimensions.tech.quality_max_age)} years measures a service's accuracy, it scales credit from half (poor) to full (good). Self-reported accuracy appears on language profiles for reference without affecting scores; results older than ${numWord(DATA.config.dimensions.tech.quality_max_age)} years are excluded.</p>
    <p>For language models, we track each provider's official language list—whether app interface languages or model languages (noted below). Because app-setting lists (ChatGPT, Claude, Grok) don't cover every language an assistant handles, absent languages are omitted rather than penalised. Counting documented support keeps the rules consistent across providers.</p>
    <h3>Which providers count, and how</h3>
    <p>A service counts as worldwide if it is offered globally and publishes a language list. Let us know below if we have missed one.</p>
    <p>A language is widely available for a technology when at least half of tracked worldwide services—or at least ${numWord(DATA.config.dimensions.tech.full_min)} of them—support it; that floor keeps the bar steady as new services are added. Regional providers count together as one extra service for the languages they offer, while open models carry less weight and never count as worldwide services.</p>
    <p>A widely available language counts as well served unless its best measured service is of Low quality, if its LTDI score is at least ${DATA.config.dimensions.tech.served_min}. Below that threshold, it also needs sufficient open data (1,000 hours of transcribed speech, a million sentence pairs or a billion words of web text). All other languages are treated as underrepresented for that technology.</p>
    <div class="tablebox"><table class="covtab provtab"><thead><tr><th>Technology</th><th>Service</th><th>Counted as</th><th class="num">Languages</th><th class="num">List entries</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="note">Counts are among the ${(DATA.coverage || {}).n?.toLocaleString() || ''} ranked languages. List entries appear where known.</p>
    <h3>Products not tracked</h3>
    <p>These widely used products publish no list of the languages they support, so the Index can't count them. We'll add each one when its provider publishes a list.</p>
    <div class="tablebox"><table class="covtab provtab"><thead><tr><th>Technology</th><th>Product</th><th>What the provider says</th></tr></thead><tbody>${
      UNLISTED.map(([tk, name, prov, says, url]) => `<tr><td>${esc(T[tk].label)}</td><td>${esc(name)}${name.includes(prov) ? '' : ` <span class="muted">${esc(prov)}</span>`}</td><td>${url ? `<a href="${url}" target="_blank" rel="noopener">${esc(says)}</a>` : esc(says)}</td></tr>`).join('')}</tbody></table></div>
    <h3>Sending corrections or updates</h3>
    <p>To fix an error or report new languages, email <span class="email">${CORRECTIONS_EMAIL}</span> or <a href="${REPO_URL}/issues/new/choose" target="_blank" rel="noopener">open a correction on GitHub</a> with a link to the official public page (documentation, help article or announcement). Spreadsheets or data files are welcome if they match a published source. Verified updates go live promptly and enter the next archived edition.</p>
    <h3>What providers can do</h3>
    <ul>
      <li><b>Publish a complete language list for each product</b> using BCP-47 codes (such as sw or ar-EG) and distinct variety names ("Egyptian Arabic", not "Arabic (Egypt)"). A machine-readable table on a docs page is easiest to keep current.</li>
      <li><b>State what each list covers:</b> model capabilities, app interface translations, or both.</li>
      <li><b>Publish per-language accuracy on public benchmarks</b> such as FLEURS (speech) or FLORES+ (translation)—ideally independently evaluated. Only independent figures affect scores, though self-reported numbers still help users judge readiness.</li>
      <li><b>Check the Opportunities tab</b> to see where your products have gaps and which open datasets are ready to build from; filter by provider to view your own.</li>
      <li><b>Release open data and models.</b> Open speech, text and evaluation sets raise the baseline for everyone and improve a language's data score.</li>
    </ul>
    <p>Every change and correction is logged with its source in the repository's public history.</p>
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
  ['quality_results', 'Every quality score: LTDI\u2019s own evaluations and the published language-model results, with test set, items scored, margin of error and run date'],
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
  ["Federmann, Christian, Tom Kocmi and Ying Xin", "2022", "NTREX-128 – News Test References for MT Evaluation of 128 Languages", "Proceedings of the First Workshop on Scaling Up Multilingual Evaluation (SUMEval 2022): 21–24", "https://aclanthology.org/2022.sumeval-1.4/"],
  ["Gala, Jay, et al.", "2023", "IndicTrans2: Towards High-Quality and Accessible Machine Translation Models for all 22 Scheduled Indian Languages", "Transactions on Machine Learning Research (TMLR)", "https://arxiv.org/abs/2305.16307"],
  ["Global Recordings Network", "2026", "Registry of Language Varieties (ROLV)", "Used with permission", "https://globalrecordings.net/en/rolv"],
  ["Hammarström, Harald, Robert Forkel, Martin Haspelmath and Sebastian Bank", "2026", "Glottolog 5.4", "Leipzig: Max Planck Institute for Evolutionary Anthropology", "https://glottolog.org"],
  ["Hendrycks, Dan, Collin Burns, Steven Basart, Andy Zou, Mantas Mazeika, Dawn Song and Jacob Steinhardt", "2021", "Measuring Massive Multitask Language Understanding", "International Conference on Learning Representations (ICLR 2021)", "https://arxiv.org/abs/2009.03300"],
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
  ["Nsumba, Solomon, Benjamin Akera, Evelyn Nafula Ouma, Medadi E. Ssentanda, Deo Kawalya, Engineer Bainomugisha, Ernest Tonny Mwebaze and John Quinn", "2026", "SALT-31: A Machine Translation Benchmark Dataset for 31 Ugandan Languages", "Proceedings of the 7th Workshop on African Natural Language Processing (AfricaNLP 2026): 211–216", "https://aclanthology.org/2026.africanlp-main.21/"],
  ["Oepen, Stephan, et al.", "2026", "HPLT 3.0: Very Large-Scale Multilingual Resources for LLMs and MT", "Proceedings of the Fifteenth Language Resources and Evaluation Conference (LREC 2026): 1409–1434", "https://arxiv.org/abs/2511.01066"],
  ["Ojo, Jessica, Odunayo Ogundepo, Akintunde Oladipo, Kelechi Ogueji, Jimmy Lin, Pontus Stenetorp and David Ifeoluwa Adelani", "2025", "AfroBench: How Good are Large Language Models on African Languages?", "Findings of the Association for Computational Linguistics: ACL 2025: 19048–19095", "https://aclanthology.org/2025.findings-acl.976/"],
  ["Omnilingual ASR team: Gil Keren, et al.", "2025", "Omnilingual ASR: Open-Source Multilingual Speech Recognition for 1600+ Languages", "arXiv:2511.09690", "https://arxiv.org/abs/2511.09690"],
  ["Omnilingual MT Team, Pierre Andrews, et al.", "2025", "BOUQuET: dataset, Benchmark and Open initiative for Universal Quality Evaluation in Translation", "Proceedings of the 2025 Conference on Empirical Methods in Natural Language Processing (EMNLP 2025)", "https://aclanthology.org/2025.emnlp-main.1400/"],
  ["Open Language Data Initiative", "", "FLORES+", "Multilingual machine translation evaluation benchmark", "https://huggingface.co/datasets/openlanguagedata/flores_plus"],
  ["OpenAI", "2024", "Multilingual Massive Multitask Language Understanding (MMMLU)", "", "https://huggingface.co/datasets/openai/MMMLU"],
  ["Penedo, Guilherme, Hynek Kydlíček, Vinko Sabolčec, Bettina Messmer, Negar Foroutan, Amir Hossein Kargaran, Colin Raffel, Martin Jaggi, Leandro von Werra and Thomas Wolf", "2025", "FineWeb2: One Pipeline to Scale Them All: Adapting Pre-Training Data Processing to Every Language", "arXiv:2506.20920", "https://arxiv.org/abs/2506.20920"],
  ["Poelman, Wessel, Yanran Chen and Miryam de Lhoneux", "2026", "QQ: A Language Metadata Toolkit for Multilingual NLP", "arXiv:2603.00620", "https://arxiv.org/abs/2603.00620"],
  ["Popović, Maja", "2017", "chrF++: words helping character n-grams", "Proceedings of the Second Conference on Machine Translation: 612–618", "https://aclanthology.org/W17-4770/"],
  ["Pratap, Vineel, et al.", "2024", "Scaling Speech Technology to 1,000+ Languages", "Journal of Machine Learning Research 25(97): 1–52", "https://jmlr.org/papers/v25/23-1318.html"],
  ["Radford, Alec, Jong Wook Kim, Tao Xu, Greg Brockman, Christine McLeavey and Ilya Sutskever", "2023", "Robust Speech Recognition via Large-Scale Weak Supervision", "Proceedings of the 40th International Conference on Machine Learning (ICML 2023)", "https://arxiv.org/abs/2212.04356"],
  ["Ritchie, Sandy, Daan van Esch, Uche Okonkwo, Shikhar Vashishth and Emily Drummond", "2024", "LinguaMeta: Unified Metadata for Thousands of Languages", "Proceedings of the 2024 Joint International Conference on Computational Linguistics, Language Resources and Evaluation (LREC-COLING 2024): 10530–10538", "https://aclanthology.org/2024.lrec-main.921/"],
  ["SIL International", "", "Writing Systems Technical Resources", "", "https://writingsystems.info"],
  ["SIL International", "", "ISO 639-3 code set", "Registration Authority for ISO 639-3", "https://iso639-3.sil.org"],
  ["SIL International", "", "SIL Locale Data Repository (SLDR)", "", "https://github.com/silnrsi/sldr"],
  ["Simons, Gary F., Abbey L. L. Thomas and Chad K. K. White", "2022", "Assessing Digital Language Support on a Global Scale", "Proceedings of the 29th International Conference on Computational Linguistics (COLING 2022): 4299–4305", "https://aclanthology.org/2022.coling-1.379/"],
  ["Singh, Shivalika, et al.", "2025", "Global MMLU: Understanding and Addressing Cultural and Linguistic Biases in Multilingual Evaluation", "Proceedings of the 63rd Annual Meeting of the Association for Computational Linguistics (ACL 2025): 18761–18799", "https://aclanthology.org/2025.acl-long.919/"],
  ["Skirgård, Hedvig, et al.", "2023", "Grambank reveals the importance of genealogical constraints on linguistic diversity and highlights the impact of language loss", "Science Advances 9(16): eadg6175", "https://doi.org/10.1126/sciadv.adg6175"],
  ["Tiedemann, Jörg", "2012", "Parallel Data, Tools and Interfaces in OPUS", "Proceedings of the Eighth International Conference on Language Resources and Evaluation (LREC 2012): 2214–2218", "https://aclanthology.org/L12-1246/"],
  ["Tu, Yujie, et al.", "2026", "GigaSpeechBench: A Real-World Multilingual Speech-to-Text Benchmark", "arXiv:2606.28884", "https://arxiv.org/abs/2606.28884"],
  ["Unicode Consortium", "2026", "Unicode Common Locale Data Repository (CLDR), version 49", "", "https://cldr.unicode.org"],
  ["United Nations Statistics Division", "", "Standard Country or Area Codes for Statistical Use (M49)", "", "https://unstats.un.org/unsd/methodology/m49/"],
  ["Xuan, Weihao, et al.", "2025", "MMLU-ProX: A Multilingual Benchmark for Advanced Large Language Model Evaluation", "Proceedings of the 2025 Conference on Empirical Methods in Natural Language Processing: 1514–1533", "https://aclanthology.org/2025.emnlp-main.79/"]
];
const dbCite = () => `Ritchie, Sandy (${DATA.edition.slice(0, 4)}). Language Technology Development Index (LTDI) database, edition ${DATA.edition}. https://langtechindex.org/#download`;
// The Glossary: every technical term and acronym the site uses, grouped, alphabetical within each group
// (tiers and a technology's states in their own order)
function glossaryTerms() {
  const T = DATA.config.dimensions.tech, floor = DATA.config.meta.floor, yrs = numWord(T.quality_max_age);
  const stage = Object.fromEntries(DATA.config.tiers.stages.map(([k, t, d]) => [t, d]));
  const cut = Object.fromEntries(DATA.config.tiers.cutoffs.map(([k, t, c]) => [t, c]));
  return [
    ['The Index', [
      ['Data', 'One of the Index\'s two dimensions, also called data availability: how much open data exists in the language, such as web text, transcribed speech and translated sentences.'],
      ['Dimension', 'One of the two halves of the score: data or technology. Each averages its indicators.'],
      ['Edition', `A dated release of the Index, with its scores fixed. This is edition ${esc(DATA.edition)}; the method version numbers the scoring rules it used.`],
      ['Floor', `The ${floor} each dimension is given at least, so that a language with no data, say, doesn't score zero overall. Ranks use the values before the floor.`],
      ['Geometric mean', 'The square root of two numbers multiplied together. Unlike an ordinary average, it stays low when either number is low, so a language needs both data and technology to score well.'],
      ['Indicator', 'A single measure within a dimension, such as hours of open speech or Wikipedia articles, scaled from 0 to 1 before it is averaged.'],
      ['Logarithmic scale', 'How most indicators are scaled: each tenfold increase adds the same amount, so the first thousand sentences count for more than the millionth.'],
      ['LTDI (Language Technology Development Index)', 'A score from 0 to 1 for each language: the geometric mean of its data and technology scores, √(data × technology).'],
      ['Rank', 'A language\'s position by score; = marks a tie. Extinct languages keep their pages but aren\'t ranked.'],
      ['Technology', 'The Index\'s other dimension, also called technology support: how many of the tracked services offer the language, across eleven technologies.'],
      ['Tier', 'A band of languages. The top three tiers are set by score; below them, tiers describe what is recorded (Commercial, Keyboard only, Open only, Data only, None recorded), since small differences in low scores mean little.'],
    ]],
    ['Tiers', [
      ['Very high', `A score of ${cut['Very high']} or more.`],
      ['High', `A score of ${cut['High']} or more, below Very high.`],
      ['Medium', `A score of ${cut['Medium']} or more, below High.`],
      ['Commercial', `${esc(stage['Commercial'])}.`],
      ['Keyboard only', `${esc(stage['Keyboard only'])}.`],
      ['Open only', `${esc(stage['Open only'])}.`],
      ['Data only', `${esc(stage['Data only'])}.`],
      ['None recorded', `${esc(stage['None recorded'])}.`],
    ], true],
    ['Availability', [
      ['Widely available', `At least half of the tracked worldwide services, or at least ${numWord(T.full_min)} of them, offer the technology for the language.`],
      ['In some services', 'Some tracked commercial services offer the technology for the language, but fewer than needed for widely available.'],
      ['Offered', 'At least one tracked commercial service offers the technology for the language.'],
      ['Open source only', 'The technology exists for the language only as an open model or tool, with no commercial service.'],
      ['None found', 'No tracked service or open tool offers the technology for the language.'],
      ['Well served', `A language is well served for a technology when the technology is widely available for it, its best measured service isn't of Low quality, and either its LTDI score is at least ${T.served_min} or it has enough open data to build on (1,000 hours of transcribed speech, a million sentence pairs or a billion words of web text).`],
      ['Underrepresented', 'A language that isn\'t well served for a technology.'],
    ], true],
    ['Technologies', [
      ['ASR (automatic speech recognition)', 'Another name for speech-to-text.'],
      ['Interface language', 'Whether operating systems and apps (iOS, Android, Windows, Microsoft 365, and open projects such as Firefox, LibreOffice, MediaWiki and WordPress) can show their menus and messages in the language.'],
      ['Keyboards', 'Layouts for typing the language on phones and computers: Gboard, Apple\'s iOS keyboard and SwiftKey, and open layouts from Keyman and Linux XKB.'],
      ['Language identification (Language ID, LID)', 'Software that recognises which language a text is written in, needed to find and filter text in the language on the web. Scored in full when any tracked tool recognises the language, at half weight.'],
      ['Language models (LLMs)', 'AI models that read and write text, used in chat apps and writing tools such as ChatGPT, Claude, Gemini and Copilot. The Index tracks the languages each app or model officially supports.'],
      ['Locale data', 'The formats a computer needs to work in a language: dates, numbers, currencies, and the names of languages and countries. Comes from CLDR, or from SIL\'s SLDR where CLDR has none. Scored at half weight.'],
      ['MT (machine translation)', 'Another name for translation by software.'],
      ['OCR (optical character recognition)', 'Text recognition: turning images of printed or handwritten text into editable text.'],
      ['Speech-to-text', 'Software that transcribes spoken language into text, also called speech recognition or ASR.'],
      ['Spelling and grammar', 'Spell-checkers and grammar checkers, such as those in Microsoft 365, Chrome, macOS, Grammarly and LanguageTool.'],
      ['Text recognition', 'See OCR.'],
      ['Text-to-speech (TTS)', 'Software that reads text aloud in a synthetic voice.'],
      ['Token cost', 'How many tokens (the pieces of words LLMs read and write) the tokenizers of open models (GPT-OSS, Qwen3, DeepSeek-V3, Mistral NeMo, and Phi-4 and OLMo 2, which share one) spend on a text in the language, as a multiple of the same text in English: the median across them, counted on FLORES+, or on the UDHR where a language isn\'t in FLORES+. A higher number means requests cost more, fit less in a model\'s context and take longer to generate. Shown on the LLMs tile, not scored.'],
      ['Translation', 'Automatic translation between the language and others, by commercial services such as Google Translate and DeepL or open models such as NLLB-200.'],
      ['Unicode', 'The standard that gives every character of the world\'s writing systems a number, so text can be stored and shown on any device. Reported but not scored, since nearly every documented script is encoded.'],
      ['Voice assistants', 'A spoken assistant, such as Siri, Alexa, Bixby, or the voice modes of ChatGPT, Claude, Copilot and Gemini. Scored at half weight, since it mostly combines speech-to-text, text-to-speech and LLMs.'],
    ]],
    ['Services and providers', [
      ['Benchmark', 'A public test set for measuring how well technology works in a language, such as FLORES+ for translation or FLEURS for speech-to-text. A language\'s data score counts how many benchmarks include it.'],
      ['Depth', 'How much of a service a language gets, such as the number of voice types or features, where the provider publishes it. It weights that service\'s credit.'],
      ['Independent evaluation', `A measurement of a service\'s accuracy by someone other than its maker. Those from the last ${yrs} years scale the service\'s credit from half (poor) to full (good); unmeasured services count in full.`],
      ['Open model', 'A model whose weights are published for anyone to download and run, such as Whisper or NLLB-200. Open models count for less than commercial services, and some licences forbid commercial use.'],
      ['Open source', 'On menus and tiles, the open models and tools tracked, whoever made them, grouped as if one provider.'],
      ['Provider', 'A company or organisation whose services are tracked.'],
      ['Regional provider', 'A company serving some regions only, such as Yandex, Baidu, Sarvam AI or Lelapa AI. Regional providers count together as one extra service, only for the languages they offer.'],
      ['Self-reported results', 'Accuracy figures a provider publishes for its own service. Shown on language pages for reference, but not scored.'],
      ['Service', 'A product or model offering a technology, such as Google Translate or Whisper.'],
      ['Worldwide service', 'A commercial service sold worldwide with a published language list.'],
    ]],
    ['Languages', [
      ['Autonym', 'A language\'s name for itself, such as Yorùbá or Deutsch.'],
      ['BCP 47 tag', 'The standard code for a language on computers and the web, built from a language code and optionally a script and country, such as pnb-Arab-PK (Western Punjabi in Arabic script, as used in Pakistan). Its parts are listed in the IANA subtag registry.'],
      ['Endangerment', 'How threatened a language is, on UNESCO\'s levels: not endangered, vulnerable, definitely, severely or critically endangered, and extinct; revitalizing marks languages being brought back into use. From LinguaMeta, or Glottolog\'s Agglomerated Endangerment Status (AES) where LinguaMeta has none.'],
      ['Family', 'The group of related languages a language belongs to, from Glottolog, such as Atlantic-Congo or Indo-European.'],
      ['Glottocode', 'Glottolog\'s identifier for a language, dialect or family, such as stan1295 for German.'],
      ['ISO 639-1 and ISO 639-3', 'The international standards for language codes: two letters for major languages (de) and three letters for all (deu). SIL International maintains ISO 639-3.'],
      ['ISO 3166', 'The international standard for country codes, such as NG for Nigeria.'],
      ['ISO 15924', 'The international standard for script codes, such as Arab or Latn.'],
      ['Locale', 'A language as used in a particular country or script, written as a BCP 47 tag such as ar-EG (Egyptian Arabic) or pnb-Arab-PK.'],
      ['Macrolanguage', 'A group of closely related languages that ISO 639-3 also treats as one language, such as Arabic, Quechua or Malagasy. The Index scores some as single entries, such as Arabic, Swahili and Persian.'],
      ['Member language', 'A language belonging to a macrolanguage, such as Egyptian Arabic within Arabic.'],
      ['Official (regional)', 'Official in part of a country, such as Irish in Northern Ireland or Catalan in Catalonia.'],
      ['Script', 'A writing system, such as Latin, Arabic or Devanagari. Some languages are written in more than one.'],
      ['Speakers', 'People who speak the language as a first or second language where sources count both; otherwise first-language speakers only.'],
      ['Android / iOS', 'The share of phones running each system among the language\'s speakers online, from StatCounter\'s figures for the countries where it\'s spoken.'],
      ['Speakers online', 'Speakers who use the internet, estimated from each country\'s share of people online (World Bank). Online in 5 yrs projects the same five years ahead.'],
      ['Variety', 'A distinct form of a language, such as a regional dialect.'],
      ['Written standard', 'For a spoken variety whose speakers normally write another, standard language (Swiss German, Egyptian Arabic, Cantonese), that standard. The variety is scored on its own resources; the standard\'s written data and text tools count for the standard.'],
    ]],
    ['Data', [
      ['Annotated text', 'Text in which each word is tagged with its grammar, counted here from Universal Dependencies treebanks.'],
      ['Corpus', 'A collection of text or speech gathered for study or for training technology.'],
      ['Dictionary entries', 'Words with their translations, counted from PanLex.'],
      ['Media speech', 'Speech from broadcasts, parliaments and subtitled video, such as VoxPopuli and YODAS2.'],
      ['Open data', 'Data published under a licence that lets anyone use it, sometimes for non-commercial purposes only.'],
      ['Parallel text', 'The same text in two languages, aligned sentence by sentence, used to build translation. Counted in sentence pairs with English.'],
      ['Read speech', 'Recordings of people reading set sentences aloud, such as Common Voice.'],
      ['Sentence pairs', 'Sentences in the language matched with their English translations, from OPUS and Google\'s SMOL and GATITOS.'],
      ['Speech hours', 'Hours of openly licensed, human-transcribed recordings in the language: read, spontaneous and media speech, excluding test sets.'],
      ['Spontaneous speech', 'Recordings of unscripted, conversational speech, such as Common Voice Spontaneous Speech and IndicVoices.'],
      ['Test set', 'Data kept apart from training to measure how well technology works, such as FLEURS for speech. Not counted in training totals.'],
      ['Treebank', 'A collection of sentences annotated with their grammatical structure.'],
      ['Web text', 'Text in the language found on the web, in words, taking the largest count among FineWeb-2, MADLAD-400 and HPLT 3.0.'],
    ]],
    ['Quality measurement', [
      ['F1 and recall', 'Scores for language identification, from 0 to 100: recall is the share of the language\u2019s sentences recognised as it, and F1 also counts other sentences mistaken for it.'],
      ['Margin of error', 'How far a measured score could be from the true one, at 95% confidence, given how many sentences or clips were tested.'],
      ['Quality label', 'Good, Fair or Low, from a technology\u2019s best measured commercial service for the language (language models: the best open-weight model\u2019s translation into English); Not measured where none has been tested. The marks are in <a href="#method">How it works</a>.'],
      ['CER (character error rate)', 'The share of characters a speech-to-text system gets wrong; lower is better. Often used for languages written without spaces between words.'],
      ['chrF and chrF++', 'Scores for translation quality based on matching sequences of characters (and, for chrF++, words) against a human translation, from 0 to 100; higher is better.'],
      ['WER (word error rate)', 'The share of words a speech-to-text system gets wrong; lower is better.'],
    ]],
    ['Plan, Shortlist and Opportunities', [
      ['Commercial-use switch', 'Counts only data and models whose licences allow commercial use. Individual OPUS licences aren\'t checked.'],
      ['Countries (Plan)', 'Where the language is spoken, as ISO 3166 codes by speaker count, excluding immigrant-only populations so that language, script and country form a standard locale.'],
      ['Effort', 'A rough guide to the size of an opportunity, from S (small) to XL (very large), based on the open models, data and test sets already available. Not a project estimate.'],
      ['In FLORES', 'The language is in FLORES+, so translation into it can be evaluated.'],
      ['Online in 5 yrs', 'Speakers projected to be online in five years, and their share of all speakers.'],
      ['Open models (Plan)', 'The open models that support the language. Self-reported benchmark results aren\'t shown, since they use inconsistent test sets.'],
      ['Opportunity', 'A gap in a language\'s technology or data with a practical first step, ranked by its potential impact: reach, gap size and the technology\'s weight in the Index.'],
      ['Reach', 'How many people a technology could serve in the language: its speakers, those online today, or those expected online in five years.'],
      ['Ready to build', 'The language has enough open data and a public test set to start building: 100+ speech hours plus FLEURS or Common Voice (speech-to-text); 10+ hours of speech suited to voices (text-to-speech, evaluated by listening); 100,000+ sentence pairs plus FLORES+ (translation); 100 million+ words of web text plus Belebele or FLORES+ (LLMs).'],
      ['Short of target', 'The open data still needed to reach 1 million sentence pairs or 100 million words of web text.'],
      ['Shortlist', 'Languages you\'ve picked on the Plan tab to compare side by side.'],
      ['Team', 'The kind of team an opportunity suits, such as Data collection, Evaluation and benchmarks, or Standards and localisation.'],
      ['Starter kit', 'The open data, models and test sets listed on an opportunity\'s page as a starting point.'],
    ]],
    ['Charts and maps', [
      ['Region', 'A grouping of countries from the UN M49 standard: Africa, the Americas, Asia, Europe and Oceania, and the sub-regions within them, such as West Africa or South Asia. A language is in every region where it is spoken.'],
      ['Speaker-weighted mean', 'An average of languages\' scores in which each counts by its number of speakers, so large languages count for more.'],
    ]],
    ['Sources, datasets and benchmarks', [
      ['AfroBench', 'A benchmark of LLMs on translation and other tasks in 60+ African languages (2025).'],
      ['AOSP', 'The Android Open Source Project: the open code Android is built from, whose language resources show what Android supports.'],
      ['Belebele', 'A reading-comprehension benchmark in 120+ languages from Meta.'],
      ['BOUQuET', 'A translation benchmark from Meta covering many underrepresented languages (2025).'],
      ['CLDR (Common Locale Data Repository)', 'Unicode\'s collection of locale data, used by nearly all operating systems and browsers. Its coverage levels (basic, moderate, modern) measure how complete a language\'s data is.'],
      ['Common Voice', 'Mozilla\'s crowdsourced collection of read speech, now on the Mozilla Data Collective.'],
      ['FineWeb-2', 'Hugging Face\'s web text collection in 1,000+ languages.'],
      ['FLEURS', 'A speech benchmark of the same sentences read aloud in 100+ languages, from Google.'],
      ['FLORES+', 'About 2,000 sentences professionally translated into 200+ languages, used to evaluate translation and LLMs.'],
      ['GATITOS', 'Google\'s professionally translated words and short phrases for 170+ languages.'],
      ['GigaSpeechBench', 'A benchmark of speech-to-text services on real-world speech (2026).'],
      ['Global PIQA', 'A benchmark of everyday physical reasoning written natively in 100+ languages (2026).'],
      ['Census sources (UNSD, ACS, ONS, ABS, IBGE)', 'The UN Statistics Division and the national statistics offices of the US (American Community Survey), the UK, Australia and Brazil, whose censuses give speaker counts by country. Census figures affect country and region views only, never scores.'],
      ['Glottography', 'Digitised maps of where languages are spoken, used for the language areas on the map.'],
      ['Glottolog', 'A catalogue of the world\'s languages, dialects and families, with references to their documentation.'],
      ['HPLT', 'High Performance Language Technologies: a European project publishing web text and models in many languages.'],
      ['Hugging Face Hub', 'The main website for sharing AI models and datasets.'],
      ['LinguaMeta', 'An open collection of facts about 7,500+ languages (codes, names, speakers, countries, scripts) from Google Research, the Index\'s main source of language information.'],
      ['MADLAD-400', 'Google\'s audited web text collection in 400+ languages, and the translation model trained on it.'],
      ['MMLU', 'A multiple-choice test of knowledge across many subjects. Translated and adapted versions include MMMLU, Global-MMLU and MMLU-ProX.'],
      ['MMS (Massively Multilingual Speech)', 'Meta\'s open speech-to-text and text-to-speech models for 1,000+ languages (MMS-TTS is the text-to-speech part).'],
      ['NLLB-200', 'Meta\'s open translation model for 200 languages (No Language Left Behind), licensed for non-commercial use.'],
      ['OPUS', 'A collection of parallel text gathered from the web and other sources by the University of Helsinki.'],
      ['PanLex', 'A database of word translations across thousands of languages.'],
      ['QQ (Qwanqwa)', 'An open dataset of language codes and the scripts each language is written in.'],
      ['SIL International', 'A language development organisation that maintains ISO 639-3, the Keyman keyboards and the SLDR.'],
      ['SLDR', 'SIL\'s Locale Data Repository: locale data for languages CLDR doesn\'t cover.'],
      ['SMOL', 'Google\'s professionally translated sentences and documents for 100+ underrepresented languages.'],
      ['UDHR', 'The Universal Declaration of Human Rights. Its Article 1, translated into many languages, is the writing sample and recording on language pages.'],
      ['Universal Dependencies (UD)', 'A collection of treebanks in 100+ languages annotated in one consistent way.'],
      ['Whisper', 'OpenAI\'s open speech-to-text model for about 100 languages.'],
      ['Wiktionary', 'Wikimedia\'s collaborative dictionary, with an edition written in each of many languages. Kaikki publishes its entries in a machine-readable form.'],
      ['YODAS2', 'Speech from YouTube videos with their subtitles, in many languages.'],
    ]],
    ['Linguistic documentation', [
      ['Grambank', 'A database of nearly 200 grammatical features for 2,400+ languages.'],
      ['Grammar sketch', 'A short description of a language\'s grammar, shorter than a full grammar; one of Glottolog\'s levels of description, from wordlist to long grammar.'],
      ['Lexibank', 'A collection of standardised wordlists comparing basic vocabulary across languages.'],
      ['OLAC', 'The Open Language Archives Community: a catalogue searching the holdings of many language archives at once.'],
      ['PHOIBLE', 'A database of the sound systems (phoneme inventories) of 2,000+ languages.'],
      ['Phoneme', 'One of the distinct sounds a language uses to tell words apart.'],
      ['Typology', 'The comparison of languages by their structural features, such as word order.'],
      ['UniMorph', 'A collection of word forms (such as plurals and verb tenses) with their grammatical tags.'],
      ['WALS', 'The World Atlas of Language Structures: a database of grammatical and sound features across 2,600+ languages.'],
    ]],
    ['Licences and files', [
      ['API', 'An interface for programs: here, the Index\'s data for each language as JSON files at stable addresses.'],
      ['CC0', 'A Creative Commons dedication placing a work in the public domain: free to use for any purpose.'],
      ['CC BY', 'A Creative Commons licence allowing any use, including commercial, with credit to the source. CC BY-SA also requires sharing adaptations under the same licence.'],
      ['CC BY-NC and CC BY-ND', 'Creative Commons licences that forbid commercial use (NC) or adapted versions (ND). The Index counts NC data and models as open, and the commercial-use switch leaves them out.'],
      ['CSV', 'Comma-separated values: a plain table file that opens in any spreadsheet.'],
      ['JSON', 'A plain-text format for structured data, read by most programming languages.'],
      ['LDC and ELRA', 'The Linguistic Data Consortium and the European Language Resources Association, which sell or license speech and text collections. Their data is listed for reference but not counted, since it isn\'t open.'],
      ['NOODL', 'The Nwulite Obodo Open Data License, used for some African speech data, which restricts commercial use; treated like a non-commercial licence.'],
      ['SQLite', 'A database in a single file, readable with many free tools.'],
    ]],
  ];
}
const gslug = t => 'g-' + t.toLowerCase().replace(/\(.*?\)/g, '').normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
export function glossaryPage() {
  $('#view').innerHTML = `<article class="about gloss">
    <h2>Glossary</h2>
    ${glossaryTerms().map(([h, ts, ordered]) => `<h3>${esc(h)}</h3>
    <dl>${(ordered ? ts : ts.slice().sort((a, b) => a[0].localeCompare(b[0], 'en', { sensitivity: 'base' }))).map(([t, d]) => `<dt id="${gslug(t)}">${esc(t)}</dt><dd>${d}</dd>`).join('')}</dl>`).join('')}
  </article>`;
}

export function downloadPage() {
  const ed = DATA.edition, csvFile = `data/ltdi-database-${ed}.zip`, sqlFile = `data/ltdi-database-${ed}-sqlite.zip`;
  const mb = b => b ? `${(b / 1e6).toFixed(1)} MB` : '';
  const fill = () => {
    if (!DB_INFO || curRoute() !== 'download') return;
    const rows = Object.fromEntries(DB_INFO.tables.map(t => [t.name, t]));
    for (const el of document.querySelectorAll('[data-db-rows]')) el.textContent = (rows[el.dataset.dbRows]?.rows ?? '').toLocaleString();
    for (const el of document.querySelectorAll('[data-db-size]')) el.textContent = mb(DB_INFO[el.dataset.dbSize]?.bytes);
  };
  $('#view').innerHTML = `<article class="about dbpage">
    <h2>Download the database</h2>
    <p class="lede">Every recorded value in the Index as plain tables: service support, open datasets and where to find them, and all language facts—each with its source and retrieval date.</p>
    <div class="dbfiles">
      <a class="dbfile" href="${csvFile}" download><span class="dbfmt">CSV</span><span><b>Tables as CSV files</b><br><span class="muted small">One file per table, with column README and Data Package metadata · zip, <span data-db-size="csv"></span></span></span></a>
      <a class="dbfile" href="${sqlFile}" download><span class="dbfmt">SQL</span><span><b>One SQLite database</b><br><span class="muted small">Indexed SQLite database with the same tables · zip, <span data-db-size="sqlite"></span></span></span></a>
    </div>
    <p class="muted small">Edition ${esc(ed)}, rebuilt for every edition under <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a>. Index scores aren't included here: see <a href="#scores">Index scores</a> below.</p>
    <h3>What's in it</h3>
    <div class="tablebox"><table class="covtab dbcols"><thead><tr><th>Table</th><th class="num">Rows</th><th>Each row</th></tr></thead><tbody>
      ${DB_TABLES.map(([t, d]) => `<tr><td><span class="code">${t}</span></td><td class="num" data-db-rows="${t}"></td><td>${d}</td></tr>`).join('')}
    </tbody></table></div>
    <p>Every table joins to <span class="code">languages</span> on the language code used in page URLs. Column definitions are in the README in the CSV download.</p>
    <h3>Getting the data itself</h3>
    <p>In <span class="code">dataset_languages</span>, <span class="code">repository</span> identifies the host (such as <span class="code">huggingface:google/fleurs</span>, <span class="code">commonvoice</span>, <span class="code">openslr</span> or <span class="code">mozilladatacollective</span>), <span class="code">subset</span> gives the language config, folder or locale (e.g. <span class="code">ha_ng</span>), and <span class="code">access_url</span> links to the source page. Hugging Face datasets load directly as <span class="code">load_dataset("google/fleurs", "ha_ng")</span>.</p>
    <p>Some datasets require accepting terms on the host page; always check <span class="code">datasets.licence</span> and the source page before use. Paid or restricted corpora have <span class="code">access</span> set to <span class="code">licence</span> and are excluded from scores.</p>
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
      <li>Service lists reflect documented support, not quality. Speech locales (like ar-EG) map to local varieties (Egyptian Arabic); country TTS voices count for both the variety and the standard. Published quality figures appear in <span class="code">result</span> with evaluator and date; every score from LTDI's own evaluations, and each language model's published result, is in <span class="code">quality_results</span>.</li>
      <li>Every row cites its source and retrieval date (<span class="code">retrieved</span>). See <a href="#about">About the Index</a> to report corrections.</li>
    </ul>
    <h3>Cite</h3>
    <p class="cite">${esc(dbCite())}</p>
    <div id="scores">${scoresSection()}</div>
  </article>`;
  if (DB_INFO) fill();
  else fetch(`data/database.json?v=${DATA.v}`).then(r => r.ok ? r.json() : null).then(j => { if (j) { DB_INFO = j; fill(); } }).catch(() => {});
}
const citeText = () => `Ritchie, Sandy (${DATA.edition.slice(0, 4)}). Language Technology Development Index (LTDI), edition ${DATA.edition} (methodology ${DATA.config.meta.methodology_version}). https://langtechindex.org`;
// How quality is measured: LTDI's own evaluations, the labels' marks (config/quality_bands.csv) and what they change
const Q_TECH = { mt: 'Translation', speech_input: 'Speech-to-text', ocr: 'Text recognition', llm: 'Language models', langid: 'Language identification' };
const Q_MEASURE = { chrf_into_english: 'chrF++ into English', wer: 'Word error rate', cer: 'Character error rate', f1: 'F1' };
function qualitySection() {
  const Q = DATA.quality_info;
  if (!Q || !Q.bands) return '';
  const day = d => new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  const when = Q.runs.length ? (Q.runs[0] === Q.runs[1] ? `on ${day(Q.runs[0])}` : `from ${day(Q.runs[0])} to ${day(Q.runs[1])}`) : '';
  const fmt = v => `${v % 1 ? v.toFixed(1) : v}`;
  const mark = ([, m, higher, good, low]) => {
    const u = m === 'chrf_into_english' ? '' : '%';
    return higher ? [`${fmt(good)} or more`, `${fmt(low)} to ${fmt(good)}`, `Under ${fmt(low)}`] : [`${fmt(good)}${u} or less`, `${fmt(good)} to ${fmt(low)}${u}`, `Over ${fmt(low)}${u}`];
  };
  const rows = Q.bands.map(b => `<tr><td>${esc(Q_TECH[b[0]] || b[0])}</td><td>${esc(Q_MEASURE[b[1]] || b[1])}</td>${mark(b).map(x => `<td>${x}</td>`).join('')}</tr>`).join('');
  // which languages a technology's measures apply to, where it has more than one: a note under the table
  const lc = t => t[0].toLowerCase() + t.slice(1);
  const scoped = [...new Set(Q.bands.filter(b => b[5] !== 'all').map(b => b[0]))].map(t => {
    const bs = Q.bands.filter(b => b[0] === t);
    return `${esc(Q_TECH[t] || t)} uses ${bs.map(b => `${esc(lc(Q_MEASURE[b[1]] || b[1]))} for ${esc(b[5])}`).join(', and ')}.`;
  }).join(' ');
  return `<h3>Quality measurements</h3>
    <p>LTDI tests services itself on public test sets: ${Q.services} commercial and open services in ${Q.languages.toLocaleString()} languages, ${Q.results.toLocaleString()} results in all, run ${when}. Translation is tested on FLORES+, or on BOUQuET, NTREX-128 or SALT-31 where FLORES+ lacks the language; speech-to-text on FLEURS read speech; text recognition on FLORES+ and BOUQuET sentences; and language identification on FLORES+, BOUQuET and SALT-31 sentences. Every result, with its test set, margin of error and run date, is on the <a href="#quality">Quality</a> tab and in the <a href="#download">database</a>.</p>
    <p>For each language, a technology takes the label of its best measured commercial service: Good, Fair or Low by the marks below, or Not measured where no service offering the language has been tested. Language models take theirs from the best open-weight model's translation into English on BOUQuET, published by Meta, because commercial models have no per-language results there; Global PIQA results from their authors are shown beside it. Published results give their year, since the models tested are soon replaced. English has no label for translation or language models, which are measured by translation into English.</p>
    <div class="tablebox"><table class="covtab"><thead><tr><th>Technology</th><th>Measure</th><th>Good</th><th>Fair</th><th>Low</th></tr></thead><tbody>${rows}</tbody></table></div>
    ${scoped ? `<p class="muted small">${scoped}</p>` : ''}
    <p>Measured services count towards a language's score according to their results: in full at the Good mark or better, three-quarters at the Low mark, and half at results as far below the Low mark as Good is above it, or lower. Results in between count proportionally. Services that haven't been measured count in full. A technology whose best measured service is Low is never counted as well served. For speech-to-text, FLEURS sets the label; everyday-speech results from GigaSpeechBench count only for the Arabic and Chinese varieties FLEURS doesn't have.</p>
    <p>Some FLEURS sentences in languages not written in Latin letters add a name's original spelling in brackets, as in 埃尔多安(Recep Tayyip Erdoğan). Speakers read the name, not the bracket, so a service that wrote down exactly what was said would lose a point for every letter of it. We decided to leave these glosses out of the reference before scoring, and out of the transcript where a speaker did read one and the service wrote it down. This matters most for Mandarin, Korean, Khmer and Lao. In languages written in Latin letters, bracketed text stays, since it may well be read aloud.</p>`;
}
// how far quality evidence lags listed support (ltdi.build_site.coverage: languages with a technology listed, and with an
// independent measure of its quality)
function qualityGap() {
  const Q = (DATA.coverage || {}).quality;
  if (!Q || !Q.tts || !Q.speech_input) return '';
  const n = x => x.toLocaleString();
  const NAME = { ocr: 'text recognition', proofing: 'spelling and grammar checkers', assistant: 'voice assistants' };
  const none = Object.keys(NAME).filter(k => Q[k] && Q[k][0] && !Q[k][1]).map(k => NAME[k]);
  const list = none.length > 1 ? `${none.slice(0, -1).join(', ')} and ${none.slice(-1)}` : none[0];
  return ` Of the ${n(Q.tts[0])} languages with text-to-speech listed, ${Q.tts[1] ? `${n(Q.tts[1])} ${Q.tts[1] === 1 ? 'has' : 'have'}` : 'none has'} an independent quality measurement; speech-to-text has one for ${n(Q.speech_input[1])} of ${n(Q.speech_input[0])}, and translation for ${n(Q.mt[1])} of ${n(Q.mt[0])}.${list ? ` There are none for ${list}.` : ''}`;
}
// About, split in pages (the About menu): which = about | method | caveats | sources
function aboutPage(which) {
  // the official-language areas' names come with the map's data: fill them in once it's loaded
  loadGeo().then(() => { const on = document.getElementById('offnames'); if (on && officialNames()) on.textContent = officialNames(); });
  const C = DATA.coverage || { n: LANGS.length, meta: [], data: [], tech: [] }, N = C.n;
  const pct = n => { const p = n / N * 100; return p > 0 && p < 1 ? '<1%' : Math.round(p) + '%'; };
  const row = (label, n, extra = '') => `<tr><td>${label}</td><td class="num">${n.toLocaleString()}</td>
    <td class="covbar"><span style="width:${Math.max(n ? 0.6 : 0, n / N * 100).toFixed(2)}%"></span></td><td class="num pct">${pct(n)}</td>${extra}</tr>`;
  const table = (rows, head = 'Source') => `<div class="tablebox"><table class="covtab"><thead><tr><th>${head}</th><th class="num">Languages</th><th class="covbar"><span class="sronly">Share of languages</span></th><th class="num">Share</th></tr></thead>
    <tbody>${rows}</tbody></table></div>`;
  const ROLE = { consumer: '', open: 'open', regional: 'some regions', quality: 'quality measured' };
  const TECH = DATA.config.dimensions.tech.technologies;
  const techRows = C.tech.map(([label, any, svcs]) => `<tr class="grp"><td><details class="covsvc"><summary>${esc(label)} <span class="muted">· any service</span></summary>
      <ul>${svcs.slice().sort(svcSort).map(([name, prov, role, n, ent]) => `<li><span>${esc(name)}${prov && PROV_ALL[prov] && !name.includes(PROV_ALL[prov]) && prov !== 'open' ? ` <span class="muted">${esc(PROV_ALL[prov])}</span>` : ''}${ROLE[role] ? ` <span class="tag">${ROLE[role]}</span>` : ''}</span><b>${n.toLocaleString()}${ent > n ? ` <span class="muted" title="Entries in the company's own list, where several can be one language">of ${ent.toLocaleString()} entries</span>` : ''}</b></li>`).join('')}${
        UNLISTED.filter(([tk]) => (TECH[tk] || {}).label === label).map(([, name, prov]) => `<li><span>${esc(name)}${name.includes(prov) ? '' : ` <span class="muted">${esc(prov)}</span>`} <span class="tag">no list found</span></span><b>–</b></li>`).join('')}</ul></details></td>
    <td class="num">${any.toLocaleString()}</td><td class="covbar"><span style="width:${(any / N * 100).toFixed(2)}%"></span></td><td class="num pct">${pct(any)}</td></tr>`).join('');
  const nArea = (C.meta.find(m => /Area on the map/.test(m[0])) || [0, 0])[1];
  const PAGES = {
    about: `    <h2>About the Index</h2>
    <p class="lede">The Language Technology Development Index tracks how well technology supports the world's languages, and how much open data exists to build more. Edition ${esc(DATA.edition)} (method ${esc(DATA.config.meta.methodology_version)}) scores ${LANGS.length.toLocaleString()} living languages from 0 to 1 on data and technology, placing each in a tier.</p>
    <p>Terms used across the site are defined in the <a href="#glossary">Glossary</a>.</p>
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
    <p>Work on a language should be led by its speakers or done with them, and, where they apply, should follow the <a href="https://doi.org/10.5334/dsj-2020-043" target="_blank" rel="noopener">CARE Principles for Indigenous Data Governance</a>: collective benefit, authority to control, responsibility and ethics. Only openly licensed or published data is counted here, and even open data should be used as its makers and communities intend. Language pages link to each language's PanLex words and their translations; if a community would rather its language's list weren't offered here, email <span class="email">${CORRECTIONS_EMAIL}</span> and we'll remove it.</p>
    <h3>Independence and accuracy</h3>
    <p>${INDEPENDENCE} The Index is a starting point for exploring language technology and data, not an authoritative record. Errors and omissions are inevitable because it relies on public documentation and open repositories, while much language work lives elsewhere. Follow the source links on each page for full detail.</p>
    <h3>Corrections and feedback</h3>
    <p>Found an error, an outdated product row, or a missing source? Email <span class="email">${CORRECTIONS_EMAIL}</span> or <a href="${REPO_URL}/issues/new/choose" target="_blank" rel="noopener">open an issue on GitHub</a>. Including a link to an official source is the fastest way to get it updated; verified changes enter the next build with citations. Providers can see how counts work on <a href="#providers">For providers</a>. For anything else, email <span class="email">${SUPPORT_EMAIL}</span>.</p>
    ${PATHS && window.goatcounter ? `<h3>Privacy</h3>
    <p>We count visits with <a href="https://www.goatcounter.com" target="_blank" rel="noopener">GoatCounter</a>, which uses no cookies and collects no personal data—only page path, referrer, browser, screen size and approximate country.</p>` : ''}`,
    method: `    <h2>How it works</h2>
    <h3>Scoring</h3>
    <p>Each dimension averages indicators scaled from 0 to 1 (mostly logarithmically, so the first thousand sentences count more than the millionth). The overall score is their geometric mean, LTDI = √(data × technology), following the UN Human Development Index. Because of the geometric mean, a gap in either dimension pulls the score down: a language with abundant data but no keyboard cannot score highly.</p>
    <p>Each technology scores by how many commercial services offer the language, up to five: a language with five has a choice of services and scores in full. Apps and devices count in full; developer APIs, which people can't use directly, count half. A company's list counts as an app where its own products use it. Each service is weighted by depth (such as features or voice types) and adjusted where independent quality measurements exist. Because the score counts services rather than taking a share of those tracked, adding a service doesn't lower a language's score. The exceptions are keyboards, interface languages and OCR, which have fewer than five apps to count: there the apps tracked are the cap, so a new app raises the bar. Open models count only where no commercial service offers the language.</p>
    <p>The technologies fall into two groups: foundations (keyboards, interface language, locale data, language identification, and Unicode and fonts), which other technology is built on, and capabilities (language models, translation, speech-to-text, text-to-speech, voice assistants, spelling and grammar, and OCR), which people use, whatever model is behind them. A language page names each group's support from the weighted mean of its technologies: Strong from 0.75, Fair from 0.5, Limited from 0.25, and Very limited below that.</p>
    <p>Three technologies carry half weight: locale data (CLDR dates, numbers and names; or SIL's SLDR at half of CLDR's basic level when CLDR has none), voice assistants (since they largely combine speech-to-text, text-to-speech and language models already scored), and language identification. Language identification scores in full when any tracked tool—open or commercial—recognises the language, as what matters is whether its text can be detected at all. Unicode and fonts (whether the script is encoded and a Noto font displays it) counts at half weight towards the foundations' name, once a language has a keyboard, interface, locale data or language ID, but not towards the technology score, as nearly every documented script is already encoded.</p>
    <p>Each dimension has a floor of ${DATA.config.meta.floor} so an empty dimension doesn't zero out the LTDI score. Ranks, however, use unfloored values: any language with recorded data or technology outranks those with none, and language pages show the unfloored score wherever the floor applies.</p>
    <p>The top three tiers use score thresholds: ${DATA.config.tiers.cutoffs.map(([, t, c]) => `${t} from ${c}`).join(', ')}. Below Medium, where small score differences mean little, tiers reflect what is recorded: ${DATA.config.tiers.stages.map(([, t, d]) => `<b>${esc(t)}</b>, ${esc(d.charAt(0).toLowerCase() + d.slice(1))}`).join('; ')}. Because these stages describe type rather than volume, a language with open tools only can outscore one with a single commercial service.</p>
    <p>Spoken varieties whose speakers normally write a standard language (such as Swiss German, Kölsch or Egyptian Arabic) are scored and ranked on their own resources alone; the standard's written data and text tools count for the standard. Dari and Southern Pashto are exceptions, as their written forms are standard Persian and Pashto and sources label them accordingly.</p>
    <p>A variety is treated this way when schooling, media and official writing use the standard and writing in the variety itself is mostly informal (such as Cantonese or Swiss German in messaging). Varieties with their own written standard, literature or official status—including Saraiki, Western Punjabi, Low German, Scots, Sicilian, Neapolitan, Venetian and Montenegrin—are scored as languages in their own right.</p>
    ${qualitySection()}
    <h3>Why something is missing for a language</h3>
    <p>Most sources cover only a fraction of the world's languages, so most values are missing. Absence usually means a source doesn't track the language, not that nothing exists—it may have archived speech data or an unlisted keyboard. Below is the coverage of each source across the ${N.toLocaleString()} ranked languages.</p>
    <h4>Language information</h4>
    ${table(C.meta.map(([l, n]) => row(esc(l), n)).join(''), 'What the page shows')}
    <h4>Data</h4>
    ${table(C.data.map(([l, n]) => row(esc(l), n)).join(''), 'Indicator')}
    <h4>Technology</h4>
    ${table(techRows, 'Technology')}

    ${stabilitySection()}
    ${validationSection()}
    ${inclusionSection()}`,
    caveats: `    <h2>Caveats and shortcomings</h2>
    <h4>Languages and speakers</h4>
    <ul>
      <li>Language codes, names, countries, speaker counts, scripts and endangerment come from <a href="https://github.com/google-research/url-nlp/tree/main/linguameta" target="_blank" rel="noopener">LinguaMeta</a>, which compiles sources from different dates. For the 250 largest languages, Wikipedia's total is used where larger than LinguaMeta's to capture second-language speakers; most others count first-language speakers only. All figures are rough—sources disagree, censuses ask different questions and rely on self-reporting, and many counts are decades old. Each language page notes its count's source and date where known.</li>
      <li>Language boundaries follow LinguaMeta and ISO 639-3. Some macrolanguages (Arabic, Swahili, Persian) are scored as single entries, noted on their pages; spoken varieties whose speakers write a standard language (such as Yue Chinese and Mandarin) are ranked on their own resources.</li>
      <li>Languages without a speaker count cannot be ranked by reach in Opportunities.</li>
      <li>Endangerment uses UNESCO levels from LinguaMeta, falling back to Glottolog's Agglomerated Endangerment Status (mapped from safe through to extinct). Clear cases where a minority variety's status was applied to a whole language are corrected. Extinct languages with no recorded speakers keep their pages but are excluded from rankings, totals and charts.</li>
    </ul>
    <h4>Quality</h4>
    <ul>
      <li>The translation labels are broad and provisional. Scores into English use the same reference sentences for every language, but still vary with how close a language is to English and with the translators' style. They haven't been checked with fluent speakers.</li>
      <li>Scores for translation into the language, on the Quality tab, depend on its script and word structure: they compare services within a language, not languages with each other. Chinese, Japanese and Korean have the into-English score only.</li>
      <li>Eleven Arabic and Chinese varieties are tested only on everyday speech, which is harder than read speech. They are held to the same marks, so all come out Low.</li>
      <li>The language models' label comes from BOUQuET, which is harder than FLORES+ for some languages: for Japanese, Tamil, Telugu, Marathi and Gujarati, 9 to 14 chrF++ lower.</li>
      <li>Language identification's labels are on the Quality tab only: they don't change a language's score or appear on its page.</li>
      <li>Results affected by a known fault in a service are left out until it is fixed.</li>
    </ul>
    <h4>Countries</h4>
    <ul>
      <li>LinguaMeta lists languages traditionally spoken in each country. Immigrant, diaspora and additional Indigenous populations come from national censuses (UNSD, US ACS, UK ONS 2021, Australia ABS 2021, Statistics Canada 2021 and Brazil IBGE 2022). Many countries with large diaspora communities lack usable census language data (including France, Germany, Spain, Italy, the Netherlands, the Gulf states, Japan and Nigeria), so their views show LinguaMeta's lists only.</li>
      <li>Censuses vary in question wording, date and language grouping (such as "Chinese"), so counts aren't comparable across countries. Census figures affect country and region views only, never scores.</li>
    </ul>
    <h4>Data</h4>
    <ul>
      <li>Web text for underrepresented languages often contains wrong-language noise (Kreutzer et al., 2022). We take the largest count among FineWeb-2 (LID-filtered), MADLAD-400 (manually audited) and HPLT 3.0 (sampled and checked with GlotLID), discounting Bible-dominated sites. Web-mined OPUS sets are LID-sampled to filter out wrong languages, though poor translations remain, making OPUS an upper bound; SMOL and GATITOS count in full.</li>
      <li>Wikipedia article counts are capped per active editor to limit bot-generated stubs. Hugging Face datasets tagged with over 20 languages count fractionally.</li>
      <li>Open speech hours combine studio reads, crowdsourced clips and subtitled video equally, though YODAS2 YouTube audio is excluded for text-to-speech because of background music and loose alignment. Only human-transcribed or human-corrected speech counts—machine-transcribed sets (GigaSpeech 2, WenetSpeech, auto-captions) are excluded. Free Mozilla Data Collective sets count at stated hours; paid or restricted corpora (LDC, ELRA, ACLCLP) appear for reference only. Each language's Sources section lists every dataset and how hours were measured.</li>
      <li>Open non-commercial models and datasets (such as NLLB-200, SeamlessM4T v2, MMS-TTS, Tiny Aya and NaijaVoices) count in the main index because researchers and communities can use them freely. Filter them out on the Plan tab with the commercial-use switch, or check commercial status under Sources and in the database.</li>
      <li>Font coverage is checked but not scored: Google Noto already renders nearly every language with a documented character set.</li>
    </ul>
    <h4>Technology</h4>
    <ul>
      <li>Support is read from providers' published language lists, which can lag behind or overstate actual capabilities, and "supported" means different things to different companies. A few lists without machine-readable pages are read by hand.</li>
      <li>Quality data is scarce. Only LTDI's own evaluations and independent ones from the last ${numWord(DATA.config.dimensions.tech.quality_max_age)} years adjust scores—reducing credit down to half for poor results; unmeasured services count in full. Recent self-reported figures appear on language pages without affecting scores, and older results are excluded. For most services, the Index measures availability, not quality.${qualityGap()}</li>
      <li>LLM support tracks official lists for chat apps (ChatGPT, Claude, Copilot, Gemini, Grok), writing tools (Apple Intelligence, Galaxy AI) and models (Llama 4, Mistral, Qwen3, Command A+, Amazon Nova). ChatGPT, Claude and Grok list interface languages only, so unlisted languages are omitted rather than penalised. Models may work unevenly beyond their lists; counting documented support keeps the rule consistent.</li>
      <li>Some widely used products publish no list of supported languages, so they aren't tracked, including DeepSeek, Gemma 4, Muse Glimmer, Qwen3.5, Samsung Keyboard, and the Facebook, WhatsApp and Google Search interfaces. <a href="#providers">For providers</a> gives what each says about its languages.</li>
      <li>Regional providers count together as one extra service, only for the languages they offer.</li>
      <li>Voice assistants combine current and next-generation assistants (Siri, Alexa / Alexa+, Bixby) with AI voice modes (ChatGPT Voice, Claude voice mode, Copilot Voice, Gemini Live / Gemini for Home). Google's counts the Gemini Live API's languages, since the Gemini app publishes none and Gemini is replacing Google Assistant. Alexa+ is in early access (Alexa+ languages come from launch announcements). This row carries half weight.</li>
      <li>Scored independent benchmarks currently come from AfroBench (2025, GPT-4o and Gemini 1.5 Pro on translation and six other tasks), Global PIQA (2026, best of Gemini 3.1 Pro, GPT-5.4 and Claude Sonnet 4.6), BOUQuET (2026, MADLAD-400 and six LLMs) and GigaSpeechBench (2026, ASR error rates across six services). Each reflects specific model snapshots and may lag newer releases. Self-reported figures (Claude Fable 5.2 on Global-MMLU, OpenAI o3 on MMMLU) and MMLU-ProX (2025) are shown for reference only.</li>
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
    <ul><li>Opportunities highlight gaps in tracked sources, ranked by potential impact (reach, gap size and technology weight). Effort tags (S to XL) reflect available open models, data and test sets as rough guides, not project estimates; untracked tools may already fill a gap.</li>
      <li>The Plan tab ranks unsupported languages by projected online speakers in five years. Because estimates use LinguaMeta counts and national connectivity averages, they favour large languages, overstate rural reach, and ignore demand, cost and competition. "Commercially usable" reflects published licences and is not legal advice.</li>
      <li>Opportunities appear only where a practical first step exists (for example, text tools need written text). Unserved technologies still get a first-step card, while languages with nothing recorded get a single documentation card. Before a language is selected, cards group by language in reach order.</li></ul>`,
    sources: `    <h2>Sources and credits</h2>
    <div class="tablebox"><table class="covtab srctab"><thead><tr><th>Data</th><th>Source</th></tr></thead><tbody>
      <tr><td>Language metadata</td><td>LinguaMeta</td></tr>
      <tr><td>Scripts</td><td><a href="https://github.com/WPoelman/qwanqwa" target="_blank" rel="noopener">QQ</a> (CC BY-SA 4.0)</td></tr>
      <tr><td>Fallback endangerment and extra countries</td><td>Glottolog, with UNESCO Atlas via Wikidata to settle disagreements</td></tr>
      <tr><td>Fallback and second-language speaker counts</td><td>Wikipedia</td></tr>
      <tr><td>Varieties</td><td>Global Recordings Network's Registry of Language Varieties (used with permission), with Glottolog dialects</td></tr>
      <tr><td>Census data</td><td>UNSD, the US Census Bureau and national statistics offices</td></tr>
      <tr><td>Connectivity</td><td>World Bank</td></tr>
      <tr><td>Map areas</td><td><a href="https://glottography.github.io" target="_blank" rel="noopener">Glottography</a> (CC BY 4.0), on a Natural Earth base map</td></tr>
      <tr><td>Script types</td><td>SIL's <a href="https://writingsystems.info" target="_blank" rel="noopener">Writing Systems Technical Resources</a> (CC BY-SA 4.0)</td></tr>
      <tr><td>Writing samples</td><td><a href="https://github.com/eric-muller/udhr" target="_blank" rel="noopener">UDHR in XML</a>, Wikisource, Tatoeba and Wikipedia</td></tr>
      <tr><td>Article 1 recordings</td><td><a href="https://commons.wikimedia.org/wiki/Category:Audio_recordings_of_Article_1_of_the_Universal_Declaration_of_Human_Rights" target="_blank" rel="noopener">Wikimedia Commons</a> (many via LibriVox)</td></tr>
    </tbody></table></div>
    <h3>References</h3>
    <ul class="refs">${REFS.map(([a, y, t, v, u]) => `<li>${esc(a)}${y ? ` (${y})` : ''}. ${esc(t)}.${v ? ` ${esc(v)}.` : ''} <a href="${u}" target="_blank" rel="noopener">${esc(u.replace(/^https:\/\//, '').replace(/\/$/, ''))}</a></li>`).join('')}</ul>`,
  };
  $('#view').innerHTML = `<article class="about">
${PAGES[which]}
  </article>`;
}
// Feedback: who to write to, and the GitHub issue forms
export function feedbackPage() {
  const mail = a => `<a class="email" href="mailto:${a}">${a}</a>`, gh = t => `${REPO_URL}/issues/new?template=${t}`;
  $('#view').innerHTML = `<article class="about">
    <h2>Feedback</h2>
    <h3>Email</h3>
    <div class="tablebox"><table class="covtab"><tbody>
      <tr><td>Corrections to a language's data or a product's languages</td><td>${mail(CORRECTIONS_EMAIL)}</td></tr>
      <tr><td>Anything else</td><td>${mail(SUPPORT_EMAIL)}</td></tr>
    </tbody></table></div>
    <h3>GitHub</h3>
    <div class="home-ctas">
      <a class="home-cta" href="${gh('correction.yml')}" target="_blank" rel="noopener">Report a correction</a>
      <a class="home-cta" href="${gh('new_source.yml')}" target="_blank" rel="noopener">Suggest a source or service</a>
      <a class="home-cta" href="${REPO_URL}/issues" target="_blank" rel="noopener">See open issues</a>
    </div>
  </article>`;
}
export const about = () => aboutPage('about');
export const methodPage = () => aboutPage('method');
export const caveatsPage = () => aboutPage('caveats');
export const sourcesPage = () => aboutPage('sources');
// the Index's own scores and API, on the Download page
const scoresSection = () => `    <h3>Index scores</h3>
    <p>Edition scores are available as a <a href="data/ltdi-${DATA.edition}.csv" target="_blank" rel="noopener">CSV</a> (rank, tier, floored and unfloored dimensions, technology scores and written standards; see <a href="data/ltdi-${DATA.edition}.json" target="_blank" rel="noopener">schema and method hashes</a>) and a <a href="data/ltdi-${DATA.edition}-services.csv" target="_blank" rel="noopener">services CSV</a> listing every service and benchmark per language.</p>
    <p>Raw records live in <a href="${REPO_URL}/tree/main/data/records" target="_blank" rel="noopener">data/records</a>. Every edition's files are kept in <a href="${REPO_URL}/tree/main/data/editions" target="_blank" rel="noopener">data/editions</a>, so figures from earlier editions can still be checked. Data is <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a>; code is MIT.</p>
    <p class="cite">${esc(citeText())}</p>
    <h3>Data for your own tools</h3>
    <p>Every language has a stable JSON endpoint, such as <span class="code">https://langtechindex.org/api/v1/languages/yo.json</span>, containing scores, service coverage, sourced facts, countries, locales, family, engineering flags and opportunities. Also available: <span class="code">api/v1/index.json</span> (all languages), <span class="code">api/v1/languages.ndjson.gz</span> (bulk archive), <span class="code">api/v1/lookup.json</span> (lookup by ISO 639-3, Glottocode or name) and <span class="code">api/v1/schema.json</span>. Within v1, fields are only ever added, never renamed or removed; breaking changes move to v2 while v1 stays live for at least one edition.</p>`;

