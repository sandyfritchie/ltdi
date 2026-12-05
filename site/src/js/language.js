// --------------------------------------------------------------- language
import {
  $, BY, CFG, DATA, DIMS, LANGS, LH, RES, bar, big, curRoute, dict, effortBar, esc, navBox, need, people, rawText, showValue,
  tierChip, tierOf
} from './core.js';
import { COUNTRY_NAMES, infoTip, prio } from './opportunities.js';
import { END_LABEL, endKey, ranking } from './ranking.js';
import { bindMiniMap, miniMap } from './charts-map.js';
import { CORRECTIONS_EMAIL, REPO_URL } from './about.js';

// Service tiles on the technology panel: plain names (no logos), status, and what each offers
// Service names, kinds and providers come from config/services.csv
// a kind with a qualifier ("Open model, languages its paper evaluates"): the tile shows what comes before the comma,
// the sources table's notes the rest
const kindParts = k => { const i = k.search(/, [a-z]/); return i < 0 ? [k, ''] : [k.slice(0, i), k.slice(i + 2)]; };  // not "MMMLU, 2025"
export const SVC = dict(DATA.services.map(s => [s.id, [s.name, kindParts(s.kind)[0], s.provider, kindParts(s.kind)[1]]]));
// benchmark results, shown in their own row under a technology's services, with the result in place of a tick
const MEASURED_IDS = new Set(DATA.services.filter(s => s.role === 'measured').map(s => s.id));
// a benchmark tile's figure, on its own line under the model's name
const result = f => f.unit === 'chrF' ? `${Math.round(f.value)} chrF` : f.unit === 'accuracy' ? `${Math.round(f.value * 100)}%` : f.unit === '% of English' ? `${Math.round(f.value)}% of EN` : '';  // short, to share a line with the benchmark's name
// Providers in alphabetical order, open source last; tiles, menus and keys all follow it
export const PROV = dict([...Object.entries({ google: 'Google', microsoft: 'Microsoft', amazon: 'Amazon', openai: 'OpenAI', anthropic: 'Anthropic', apple: 'Apple', meta: 'Meta', deepl: 'DeepL', mistral: 'Mistral AI', alibaba: 'Alibaba', elevenlabs: 'ElevenLabs', deepgram: 'Deepgram', assemblyai: 'AssemblyAI', speechmatics: 'Speechmatics', abbyy: 'ABBYY', cohere: 'Cohere', grammarly: 'Grammarly', xai: 'xAI', samsung: 'Samsung' ,  yandex: 'Yandex', baidu: 'Baidu', naver: 'Naver', sarvam: 'Sarvam AI', lelapa: 'Lelapa AI', ghananlp: 'GhanaNLP', sunbird: 'Sunbird AI', bhashini: 'Bhashini', intron: 'Intron'  })]
  .sort((a, b) => a[1].localeCompare(b[1], 'en', { sensitivity: 'base' })).concat([['open', 'Open source']]));
export const PROV_ALL = PROV;
export const PROV_ORDER = Object.keys(PROV);
// Provider highlight: dim every other provider's tiles (one rule per provider, so new providers just work)
document.head.insertAdjacentHTML('beforeend', `<style>${Object.keys(PROV).map(k =>
  `section.focus-${k} .tile[data-prov]:not([data-prov="${k}"]) { opacity: .3; }`).join('\n')}</style>`);
// what's open on a language page: kept while the page redraws, reset on another language
let provFocus = null, openFor = null;
const techOpen = new Set();  // the technologies whose services are shown
const moreOpen = new Set();  // the panels (tech, data, opps) whose tiles past the first row are shown
export const ROLE_OF = Object.fromEntries(DATA.services.map(s => [s.id, s.role]));
const DEPTH_OF = Object.fromEntries(DATA.services.filter(s => s.depth).map(s => [s.id, s.depth]));
// A published quality measure that discounts a service where it's poor (services.csv: quality)
const QUALITY_OF = Object.fromEntries(DATA.services.filter(s => s.quality).map(s => [s.id, s]));
// Who measured each published quality figure, and on what (services.csv: quality_by, test_set, test_size, test_public)
const TEST_OF = Object.fromEntries(DATA.services.filter(s => s.test_set).map(s => [s.id, s]));
// Families (Glottolog): the groups above each language, and the nearest relatives with more support
const GN = DATA.gnodes, GN_BY = Object.fromEntries(GN.map(([g], i) => [g, i]));
export const famName = l => l._gp.length ? GN[l._gp[0]][1] : l.giso ? 'Isolate' : '';
export const branchName = l => l._gp.length > 1 ? GN[l._gp[l._gp.length - 1]][1] : '';
// Engineering flags: what makes building for a language cost more (ltdi.engineering)
export const flagLabels = l => l._fx.map(f => (DATA.flags[f] || [, f])[1]);
// A figure passes the planner's quality filter: all, on public test sets, or independent only
const qualityOK = (id, q) => { const t = TEST_OF[id]; if (!t) return false;
  return q === 'pub' ? t.test_public !== 'no' : q === 'ind' ? t.quality_by === 'independent' : true; };
// Readiness: for each technology, the ingredients a team would look for before building, and whether
// each is recorded here. o.com counts only commercially usable data and models; o.q is the quality filter.
const KB_ALL = ['kb_gboard', 'kb_apple', 'kb_swiftkey', 'kb_open_keyman'];
const LLM_RESULTS = ['llm_global_mmlu_rel', 'llm_mmmlu_openai', 'llm_afrobench_gpt4o', 'llm_afrobench_gemini', 'llm_global_piqa', 'llm_mmlu_prox'];
// a dataset whose terms rule out a technology or that is unsuited to it (resources.csv not_for: Swivuriso's terms and
// YODAS2's YouTube audio, for text-to-speech)
export const notFor = (i, t) => ((RES[i] || {}).not_for || '').split(' ').includes(t);
export function readiness(l, t, o = { com: false, q: 'all' }) {
  const has = id => l._offers.has(id) && !(o.com && RES[id] && RES[id].commercial === 'no');
  const fl = k => (l.rk || '').includes(k), ww = l.ww || 0;
  const barred = Object.entries(l.sd || {}).reduce((n, [i, v]) => n + (notFor(i, t) && !(o.com && (RES[i] || {}).commercial !== 'yes') ? v : 0), 0);
  const hours = ((o.com ? l.shc : l.sh) || 0) - barred >= 10, use = o.com ? 'commercially usable ' : 'open ';
  const asrModel = ['asr_open_whisper', 'asr_open_mms', 'asr_open_omnilingual'].some(has);
  const voice = has('tts_open_mms');
  const llmResult = LLM_RESULTS.some(id => l._offers.has(id) && qualityOK(id, o.q));
  const unicode = ['Its script is in Unicode', fl('u')], cldr = ['Locale data in CLDR', fl('l')], text1m = ok => ['A million words of web text' + ok, ww >= 1e6];
  const list = {
    speech_input: [[`10 hours or more of ${use}speech data`, hours], ['An open speech-to-text model' + (o.com ? ' licensed for commercial use' : ''), asrModel],
      ['A public test set (FLEURS or Common Voice)', fl('f') || fl('c')], text1m(', for a language model')],
    tts: [[`10 hours or more of ${use}speech data`, hours], ['Open text-to-speech' + (o.com ? ' licensed for commercial use' : ''), voice],
      ['A keyboard to type text with', KB_ALL.some(id => l._offers.has(id))], text1m(', for text normalisation')],
    mt: [['100,000 sentence pairs with English', (l.ps || 0) >= 1e5], ['The FLORES+ evaluation set', fl('F')],
      ['An open translation model' + (o.com ? ' licensed for commercial use' : ''), has('mt_open_nllb') || has('mt_open_madlad')]],
    llm: [['100 million words of web text', ww >= 1e8], ['Covered by a public benchmark', fl('b')], ['A published LLM result', llmResult]],
    keyboard: [unicode, ['An open keyboard layout (Keyman)', has('kb_open_keyman')], ['A spell-check dictionary or a million words of text', has('proof_hunspell') || ww >= 1e6],
      ['A word-frequency list, for predictions (Corpus Crawler)', fl('w')], cldr],
    interface: [unicode, cldr, ['Volunteer localisers (Firefox or MediaWiki is translated)', l._offers.has('ui_firefox') || l._offers.has('ui_mediawiki')]],
    ocr: [unicode, ['A Noto font', fl('n')], ['An open OCR model (Tesseract)', has('ocr_open_tesseract')], text1m(', for training')],
    proofing: [['An open spell checker (Hunspell or LanguageTool)', has('proof_hunspell') || has('proof_languagetool')], text1m(''),
      ['A word-frequency list (Corpus Crawler)', fl('w')], ['A Universal Dependencies treebank', fl('d')]],
    assistant: [['An open speech-to-text model' + (o.com ? ' licensed for commercial use' : ''), asrModel], ['Open text-to-speech' + (o.com ? ' licensed for commercial use' : ''), voice],
      ['An LLM benchmark result or AI app listing', llmResult || ['llm_app_gemini', 'llm_app_copilot', 'llm_app_chatgpt'].some(id => l._offers.has(id))]],
  }[t] || [];
  return { items: list.map(([label, ok]) => ({ label, ok: !!ok })), n: list.filter(x => x[1]).length, of: list.length };
}
function qualityText(f, q) {
  if (!f) return '';
  if (f.unit === '% WER') return depthText(f, q.quality);
  if (f.unit === 'WER band') return f.note.replace(/, as .*/, '');  // 'Word error rate 25-50%'
  const v = f.value, poor = +q.quality_poor, good = +q.quality_good;
  const band = (v - poor) / (good - poor) >= 1 ? 'good' : (v - poor) / (good - poor) > 0.4 ? 'fair' : 'low';
  const year = ((f.source || '').match(/(\d{4})\)?$/) || [])[1];  // when it was measured, from the source
  return `${band[0].toUpperCase() + band.slice(1)} quality${year ? ` (${year})` : ''}`;
}
const ICON = p => `<svg class="ticon" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${p}</svg>`;
export const TICON = {
  keyboard: ICON('<rect x="2.5" y="6" width="19" height="12" rx="2"/><path d="M6 10h.01M9.5 10h.01M13 10h.01M16.5 10h.01M7 14h10"/>'),
  speech_input: ICON('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>'),
  tts: ICON('<path d="M4 10v4h3.5L12 18V6L7.5 10H4z"/><path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11"/>'),
  mt: ICON('<path d="M3.5 5.5h9v7h-5l-3 2.5v-2.5h-1z"/><path d="M12.5 9.5h8v7h-1V19l-3-2.5h-4z"/>'),
  llm: ICON('<path d="M4 5.5h16v10H9l-4 3.5v-3.5H4z"/><path d="M8.5 10.5h.01M12 10.5h.01M15.5 10.5h.01"/>'),
  interface: ICON('<rect x="3" y="4.5" width="18" height="12" rx="1.5"/><path d="M8.5 20h7M12 16.5V20M7 9h6M7 12h10"/>'),
  ocr: ICON('<path d="M4 8V5.5A1.5 1.5 0 0 1 5.5 4H8M16 4h2.5A1.5 1.5 0 0 1 20 5.5V8M20 16v2.5a1.5 1.5 0 0 1-1.5 1.5H16M8 20H5.5A1.5 1.5 0 0 1 4 18.5V16"/><path d="M8 9.5h8M8 12h8M8 14.5h5"/>'),
  proofing: ICON('<path d="M4 15l3.5-9L11 15M5.3 12h4.4"/><path d="M13 14.5l2.5 2.5 5-6"/>'),
  assistant: ICON('<path d="M12 3.5l1.6 3.9 3.9 1.6-3.9 1.6L12 14.5l-1.6-3.9L6.5 9l3.9-1.6z"/><path d="M5 17.5c1.5 1.8 4 3 7 3s5.5-1.2 7-3"/>'),
  langid: ICON('<circle cx="11" cy="11" r="6.5"/><path d="M15.8 15.8L20 20M8 11h6M11 8v6"/>'),
  data: ICON('<ellipse cx="12" cy="6" rx="7" ry="2.5"/><path d="M5 6v6c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5V6M5 12v6c0 1.4 3.1 2.5 7 2.5s7-1.1 7-2.5v-6"/>'),
  locale: ICON('<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 9.5h17M8.5 3v4M15.5 3v4M7.5 13.5h2M11 13.5h2M14.5 13.5h2M7.5 16.5h2M11 16.5h2"/>'),
};
// A data tile's figure, its unit in full (21.3 hours, not 21.3 h)
const tileValue = f => showValue(f).replace(/ h$/, ' hours');
// The data tiles' icons, one for each kind of data
const DICON = {
  web_text_words: ICON('<path d="M6 3h8.5L19 7.5V21H6z"/><path d="M14 3v5h5M9 11.5h7M9 14.5h7M9 17.5h4.5"/>'),
  parallel_sentences: ICON('<path d="M8.5 7V3H16l4 4v10h-4"/><path d="M4 7h7.5l4 4v10H4z"/><path d="M7 14h5.5M7 17h5.5"/>'),
  ud_treebank_words: ICON('<circle cx="12" cy="5" r="2"/><circle cx="5.5" cy="19" r="2"/><circle cx="12" cy="19" r="2"/><circle cx="18.5" cy="19" r="2"/><path d="M12 7v10M11 6.8L6.4 17.2M13 6.8l4.6 10.4"/>'),
  wikipedia_articles: ICON('<rect x="4" y="3.5" width="16" height="17" rx="1.5"/><rect x="7" y="7" width="4.5" height="4.5"/><path d="M14 7.5h3M14 10.5h3M7 14.5h10M7 17.5h7"/>'),
  wikipedia_active_editors: ICON('<circle cx="9" cy="8" r="3.5"/><path d="M3 20.5c0-3.3 2.7-6 6-6 1.3 0 2.4.4 3.4 1"/><path d="M14 20.5l.5-2.5 5-5 2 2-5 5z"/>'),
  open_speech_hours: ICON('<path d="M4 5h16v10.5H9l-4 3.5v-3.5H4z"/><path d="M8.5 10.2v.1M10.5 8.8v3M12.5 7.5v5.5M14.5 8.8v3M16.5 10.2v.1"/>'),
  lexicon_panlex: ICON('<path d="M5 19V5.5A2 2 0 0 1 7 3.5h12v13H7a2 2 0 0 0-2 2.5 2 2 0 0 0 2 1.5h12"/><path d="M9.5 12l2.5-5.5 2.5 5.5M10.4 10h3.2"/>'),
  hf_datasets: TICON.data,
  eval_benchmarks: ICON('<rect x="5" y="4.5" width="14" height="16.5" rx="1.5"/><path d="M9 3h6v3H9z"/><path d="M9 13.5l2 2 4-4.5"/>'),
  massive_utterances: TICON.assistant,
};
function depthText(f, ind) {
  if (!f) return '';
  if (f.unit === '% WER') return f.value >= 100 ? 'No published error rate' : `${Math.round(f.value)}% word error rate`;
  if (f.unit === 'levels of 2') {
    if (ind === 'ocr_google_level') return f.value >= 2 ? '' : 'Experimental';
    return f.value >= 2 ? 'Fully translated' : 'Partly translated';
  }
  if (ind === 'ocr_azure_handwriting') return f.value ? 'Printed and handwriting' : 'Printed text only';
  if (/^features of/.test(f.unit) || /^types of/.test(f.unit)) {
    const has = (f.note || '').replace(/^Has: /, '');
    const what = /^types of/.test(f.unit) ? 'voice types' : 'features';
    const total = f.unit.split(' ').pop();
    return `${f.value} of ${total} ${what}`;
  }
  return showValue(f);
}
// Benchmarks of some languages only (AfroBench: African languages; Global PIQA) show a tile only where they have a result
const ONLY_IF_MEASURED = new Set(['llm_afrobench_gpt4o', 'llm_afrobench_gemini', 'llm_global_piqa']);
// Providers covering only some regions appear only where they offer the language: a row of 'not yet' tiles for every
// language would be noise
const LISTED_ONLY = new Set(Object.values(DATA.config.dimensions.tech.technologies).flatMap(t => t.listed_only || []));
const regionalOn = (t, facts) => (t.regional || []).filter(id => facts[id] && facts[id].value);
// stdOn: for a technology a variety's speakers can use in their standard only in part (text-to-speech), the
// standard's services: the tile stays off, and says the standard is available there
// Shorter names on the provider tiles, so each fits on one line (the provider is named above it)
const TILE_NAME = { va_google_assistant: 'Assistant', va_claude_voice: 'Voice mode', lid_azure: 'Azure Language', ocr_abbyy: 'FineReader' };
// and shorter descriptions: no bracketed detail, benchmark year or long product name (all in the sources below)
const tileKind = k => k.replace(/ \(.*\)$/, '').replace(/, \d{4}$/, '').replace('Open model language list', 'Model language list')
  .replace('Live Translate and Interpreter', 'Live Translate').replace('AfroBench translation', 'AfroBench');
function svcTile(id, own, open, via, wname, stdOn) {
  // a spoken variety: where it isn't offered itself but its written standard is, the tile shows that
  const ownOn = own[id] && (own[id].unit === 'bool' ? !!own[id].value : true);
  const thru = !ownOn && via && via[id] && (via[id].unit === 'bool' ? !!via[id].value : true);
  const facts = thru ? { ...own, ...via } : own;
  const f = facts[id];
  let [name, kind, prov] = SVC[id] || [id, '', ''];
  if (TILE_NAME[id]) name = TILE_NAME[id];
  kind = tileKind(kind);
  // a benchmark's best result across several providers' models: the tile names the model ("Global PIQA: GPT-5.4 (2026)")
  const best = !prov && f && MEASURED_IDS.has(id) && (f.source || '').match(/^[^:]+: (.+) \(\d{4}\)$/);
  if (best) name = best[1];
  const pv = prov ? ` data-prov="${prov}" style="--p:var(--prov-${prov})"` : '';
  const by = prov ? `<span class="by">${esc(PROV_ALL[prov] || prov)}</span>` : best ? '<span class="by">Best result</span>' : '';
  if (!f) return `<div class="tile off"${pv}><span class="mark" aria-hidden="true">–</span><div>${by}<b>${esc(name)}</b><small>Not in ${esc(kind)}</small></div></div>`;
  const on = f.unit === 'bool' ? !!f.value : true;
  const lo = !on && LISTED_ONLY.has(id);  // an app's language setting: absence isn't a gap
  const measured = ['% of English', 'accuracy', 'chrF'].includes(f.unit);
  // figures, features and levels are in "Sources", not on the tile; hover still has the source
  const hover = [f.source, lo ? 'Not in the app\u2019s language setting. The provider says the assistant can be used in other languages too, so the Index leaves this out rather than counting it as missing.' : ''].filter(Boolean).join('\n');
  const detail = thru ? `Through ${wname}` : !on && stdOn && stdOn.has(id) ? `${wname} is available` : '';
  const res = measured && on ? result(f) : '';
  return `<a class="tile ${thru ? 'thru' : res ? 'res' : on ? 'on' : 'off'}"${pv} href="${esc(f.url.split(' ')[0])}" target="_blank" rel="noopener" title="${esc(hover)}">
    ${res ? '' : `<span class="mark" aria-hidden="true">${thru ? '↳' : on ? '✓' : '–'}</span>`}
    <div>${by}<b>${esc(name)}</b>${res ? `<span class="res-l"><span class="res-v">${esc(res)}</span><small>${esc(kind)}</small></span>` : `<small>${lo ? 'Not in app settings' : esc(kind)}</small>`}${detail ? `<span class="det">${esc(detail)}</span>` : ''}</div></a>`;
}

// A technology's services, in tile order: providers alphabetically (those covering some regions where they offer it), open source,
// and benchmarks (some only where they cover the language)
function techIds(t, tk, facts) {
  const ids = [...(t.consumer || []), ...regionalOn(t, facts), ...(t.open || []),
    ...Object.keys(t.measured || {}).filter(id => facts[id] || !ONLY_IF_MEASURED.has(id)),
    // benchmarks that are shown but not scored (measured by the makers): only where they cover the language
    ...DATA.services.filter(s => s.technology === tk && s.role === 'measured' && !(s.id in (t.measured || {})) && facts[s.id]).map(s => s.id)];
  const rank = id => { const i = PROV_ORDER.indexOf((SVC[id] || [])[2]); return i < 0 ? PROV_ORDER.length : i; };
  return [...new Set(ids)].sort((a, b) => rank(a) - rank(b));
}
// Locale data: CLDR's coverage level, a tile of its own since no service offers it
const CLDR_LEVEL = ['Not in CLDR', 'Basic coverage', 'Moderate coverage', 'Modern coverage'];
function localeTile(f, vf, wname) {
  const thru = vf && (!f || vf.value > f.value);
  const g = thru ? vf : f;
  if (!g) return `<div class="tile off"><span class="mark" aria-hidden="true">–</span><div><span class="by">Unicode CLDR</span><b>Locale data</b><small><span class="vis">Not in CLDR</span></small></div></div>`;
  const lv = Math.round(g.value), det = thru ? `Through ${wname}` : '';
  const below = !lv && /below basic/.test(g.note);
  return `<a class="tile ${thru ? 'thru' : lv ? 'on' : 'off'}" href="${esc(g.url.split(' ')[0])}" target="_blank" rel="noopener" title="${esc([g.source, g.note].filter(Boolean).join('\n'))}">
    <span class="mark" aria-hidden="true">${thru ? '↳' : lv ? '✓' : '–'}</span>
    <div><span class="by">Unicode CLDR</span><b>Locale data</b><small>${lv ? 'Dates and numbers' : `<span class="vis">${below ? 'Below basic' : 'Not in CLDR'}</span>`}</small>${det ? `<span class="det">${esc(det)}</span>` : ''}</div></a>`;
}
// Commercial use: what each open resource's licence permits (resources.csv: yes, no, varies)
const fmtHours = h => h >= 10 ? `${Math.round(h).toLocaleString()} hours` : `${(+h).toFixed(1)} hours`;
// Licensed corpora shown on a page: the largest first (by hours where given), at most LICENSED_SHOWN
const LICENSED_SHOWN = 6;
const licensedShown = list => [...list].sort((a, b) => (+b[3] || 0) - (+a[3] || 0)).slice(0, LICENSED_SHOWN);
export const COMMERCIAL = { yes: 'Permitted', no: 'Not permitted', varies: 'Varies' };
// How each speech dataset's hours were obtained (the record's method; ltdi/collectors/speech.py), as a mark on the
// hours: none where its makers publish them (or the Mozilla Data Collective lists them), a key under the table
const SPEECH_MARK = { measured: '*', sampled: '\u2020' };
const SPEECH_KEY = { '*': 'measured from the audio', '\u2020': 'scaled from a sample of clips' };
const fmtH = h => h >= 10 ? Math.round(h).toLocaleString() : (+h).toFixed(1);
const ptable = (cols, rows, cls = '') => `<div class="ptable"><table${cls ? ` class="${cls}"` : ''}><thead><tr>${cols.map(c => `<th scope="col"${c === 'Hours' ? ' class="num"' : ''}>${c}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`;
function speechSets(l, facts) {
  const sets = Object.entries(l.sd || {}).filter(([i]) => facts[i]).sort((a, b) => b[1] - a[1]);
  if (!sets.length) return '';
  const used = new Set();
  const rows = sets.map(([i, h]) => {
    const f = facts[i], R = RES[i] || {}, u = (f.url || '').split(' ')[0], mk = SPEECH_MARK[f.method] || '';
    if (mk) used.add(mk);
    const name = u ? `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(R.name || f.source)}</a>` : esc(R.name || f.source);
    return `<tr><td>${name}</td><td class="num">${esc(fmtH(h))}${mk ? `<sup class="mk">${mk}</sup>` : ''}</td><td class="nw">${esc(COMMERCIAL[R.commercial] || '')}</td><td>${esc(brevity(f.note))}</td></tr>`;
  });
  return `${ptable(['Dataset', 'Hours', 'Commercial use', 'Notes'], rows, 'pt-speech')}
    ${used.size ? `<p class="mkey"><span>${[...used].map(m => `${m} ${SPEECH_KEY[m]}`).join('; ')}</span></p>` : ''}`;
}
// Open transcribed speech in detail, under its own heading in "Sources": how much is licensed for
// commercial use, the datasets the hours come from, and licensed corpora that are listed but not counted
// A licensed corpus's row, without the repetition in its catalogue entry: the price (for non-members) as its
// access, and as notes the task, the steward where it isn't the distributor, and the distributor
const DIST = { 'the Linguistic Data Consortium': 'LDC', 'the Mozilla Data Collective': 'MDC' };
const licPrice = lc => { const m = (lc || '').match(/non-members (\$[\d,]+)(?:\.00)?/) || (lc || '').match(/(NT\$[\d,]+(?: an? \w+)?)/); return m ? m[1] : ''; };
const licNotes = (steward, task, where) => { const d = DIST[where] || where;
  return [task && task[0].toUpperCase() + task.slice(1), steward && !/^(Linguistic Data Consortium|MDC Datasets)$/.test(steward) ? steward : '', d].filter(Boolean).join('; '); };
function speechDetail(l, facts) {
  const sets = speechSets(l, facts);
  const usable = l.sh && l.shc < l.sh
    ? `<p>${l.shc >= 0.05 ? `${fmtHours(l.shc)} of the ${fmtHours(l.sh)} are licensed for commercial use.` : `None of the ${fmtHours(l.sh)} are licensed for commercial use.`}</p>` : '';
  const lic = l.licensed && l.licensed.length
    ? `<p class="prov-sub">Non-open data</p>${ptable(['Dataset', 'Hours', 'Access', 'Notes'], licensedShown(l.licensed).map(([name, steward, task, h, licence, paid, url, where]) =>
      `<tr><td><a href="${esc(url)}" target="_blank" rel="noopener">${esc(name)}</a></td><td class="num">${h !== '' ? esc(fmtH(+h)) : ''}</td><td class="nw">${esc(licPrice(licence) || (paid === 'yes' ? 'For a fee' : 'Data licence'))}</td><td>${esc(licNotes(steward, task, where))}</td></tr>`), 'pt-speech')}${l.licensed.length > LICENSED_SHOWN ? `<p class="mkey"><span>And ${l.licensed.length - LICENSED_SHOWN} more, listed in the database download</span></p>` : ''}` : '';
  if (!sets && !usable && !lic) return '';
  return `<div class="prov-speech"><h4>Speech data</h4>${usable}${sets}${lic}</div>`;  // its heading as the table's groups
}
// Notes in the sources tables, kept to what a reader wants: what it is, the figures that matter, the licence
const top3 = s => { const xs = s.split(', ').map(x => x.match(/^(.+) ([\d,]+)$/)).filter(Boolean); if (xs.length < 2) return s;
  const n = xs.length - 3; return xs.slice(0, 3).map(m => `${m[1]} ${m[2]}`).join(', ') + (n > 0 ? ` and ${n} more` : ''); };
const NOTE_RULES = [
  // parallel text: the corpora, how much is web-mined, and the professionally translated pairs
  [/^(\d+ corpora)(?:; (\d+% web-mined))?(?:; [\d,]+ pairs listed)?(?:; checked web-mined [^;]*)?(?:; plus ([\d,]+) pairs professionally translated for Google's SMOL and GATITOS \([^)]*\))?(?:; OPUS codes .*)?$/,
    (_, c, w, p) => [c, w, p && `${p} pairs from SMOL and GATITOS`].filter(Boolean).join('; ')],
  [/^(HPLT 3\.0|MADLAD-400) holds more than .*?, so it's used instead(; its words are estimated from its characters.*)?$/, (_, s, est) => 'Largest source' + (est ? '; words estimated from characters' : '')],
  [/^English is not in FineWeb-2; FineWeb \(English\) holds ~15T tokens\. Recorded at a nominal 1T words.*$/, 'Not in FineWeb-2; FineWeb’s ~15T tokens recorded as 1T words'],
  [/^Active in the past year\. ([\d,]+) interface messages translated or updated in the year to [\d-]+; (\d+%) of MediaWiki's interface translated.*$/, '$2 translated; $1 messages updated in the past year'],
  [/^Read from the (.+?) on \d+ \w+ \d{4}: ([\d,]+ (?:entries|languages))\..*$/, '$2'],  // the link says where
  [/^([\d,]+) articles listed; counted up to ([\d,]+) per active editor, since most beyond that are bot-generated$/, '$1 listed; up to $2 per active editor counted, as the rest are mostly bots'],
  [/^FineWeb-2's share of the documents from Bible-related sites, standing in for HPLT 3\.0's, which isn't published$/, 'FineWeb-2’s, as HPLT 3.0 publishes none'],
  [/^FineWeb-2's share of the documents from Bible-related sites.*$/, 'Share of documents from Bible sites'],
  [/^Word list for .*?, from (.+?) tokens of crawled web text$/, 'From $1 tokens of web text'],
  [/^([\d,]+) datasets; ([\d,]+) tagged with more than 20 languages, counted in part.*$/, '$2 of $1 with 20+ languages, counted in part'],
  [/^[\d,]+ expressions in ([\d,]+) entries \(an expression with one of its meanings\), in (\d+ variet(?:y|ies))$/, '$1 entries in $2'],
  [/ ?Test set: .*$/, ''],
  [/Counted from [^.;]+[.;]?\s*/g, ''],  // the row says "through" the standard already
  [/^(\w+)-choice .*?: (\d+% is chance)$/, '$1-choice; $2'],
  [/^Zero-shot Global-MMLU score as a percentage of the model's English score.*$/, 'Relative to its English score'],
  [/^Translation from English on FLORES-200 \(chrF, best of three prompts\): about 50 or more reads well, under 30 is often hard to use$/, '50+ reads well; under 30 is hard to use'],
  [/^Absolute accuracy$/, ''], [/^English: the original MMLU, which MMMLU translates$/, 'The original MMLU'],
  [/^Registered users with an edit in the last 30 days$/, 'Edited in the last 30 days'],
  [/^Train split, all scripts summed$/, 'All scripts'],
  [/^Speakers who use the internet\. /, ''], [/^Internet use projected 5 years ahead on its recent trend\. /, ''],
  [/^Mobile page views, (\d{4}-\d\d) to (\d{4}-\d\d), weighted/, '$1 to $2, weighted'], [/, by people; editions: .*$/, ''],
  [/^Language interface pack: partly translated, over a base language$/, 'Interface pack over a base language'],
  [/^Partial: some apps and menus stay in another language$/, 'Some menus stay in another language'],
  [/^\d+ modern, \d+ moderate, \d+ basic, \d+ not in CLDR$/, ''], [/^None counted$/, ''], [/^None of the four$/, ''],
  [/^From the MADLAD-400 auditors' notes on a sample: /, 'Auditors’ sample: '],
  [/ aligned with (?:their )?transcripts/, ''], [/, transcribed;/, ';'], [/^Audiobooks \(training hours\)/, 'Audiobooks'],
  [/^Manually transcribed monologues and conversations \(IIT Madras SPRING Lab[^)]*\)/, 'Monologues and conversations (IIT Madras)'],
  [/^Studio recordings of single speakers reading phonetically balanced scripts/, 'Studio recordings, single speakers'],
  [/^Unscripted speech, with human transcripts \(([^)]*) and ([^)]*)\)/, 'Unscripted speech ($1, $2)'],
  [/; non-commercial licence;/, ';'],
  // speech datasets
  [/^Video hours with manually uploaded subtitles; (.+?)\. \d+% of a sample of its subtitle text is in the language \([^)]*\), so ([\d,]+) of ([\d,]+) hours are counted$/, 'Videos with uploaded subtitles; $1; $2 of $3 hours in the language'],
  [/^Video hours with manually uploaded subtitles/, 'Videos with uploaded subtitles'],
  [/^Read speech aligned with the text of illustrated books from bloomlibrary\.org \(SIL\)/, 'Read speech from illustrated books'],
  [/^Transcribed hours \([^)]+\), from the dataset card's per-language table(?:, of about [\d,]+ transcribed hours overall)?/, 'Transcribed speech'],
  [/: the card's total split [^;]*/, ''],
  [/, for the Department of Arts and Culture\)/, ')'],
  [/ \((?:MDC [^)]*|Mozilla Data Collective)\)/g, ''],
  [/ (\d+)\.0 h\b/g, ' $1 h'],
  [/gated: accept its terms on Hugging Face/, 'gated'],
];
// clauses that explain method rather than inform
const NOTE_DROP = [/^hours (?:measured|from)\b/, /^the NCHLT-clean release/, /^releases? .* as its download page gives them$/, /^available from /];
function brevity(note) {
  if (!note) return '';
  let s = note;
  for (const [re, to] of NOTE_RULES) s = s.replace(re, to);
  s = s.split('; ').filter(c => !NOTE_DROP.some(re => re.test(c))).join('; ');
  if (/^[^;:]+ [\d,]+(, [^;:]+ [\d,]+){2,}$/.test(s)) s = top3(s);
  s = s.replace(/^[\s;.]+|[\s;]+$/g, '');  // a list of datasets with their hours: the largest three
  return s;
}
// Every value's source, retrieval date and note, in a list that opens by click, tap or keyboard
// (the same details are on hover over each value, which touch and keyboard users can't reach)
export const fmtDay = d => { try { return new Date(d + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); } catch (e) { return d; } };
// One row of the sources table: what, any figure or detail, its source(s), when retrieved, and notes
// a value drawn from several pages lists each: the source's name links the first, the others follow by address
const shortUrl = u => { const m = u.match(/^https?:\/\/(?:www\.)?([^/]+)(?:\/.*\/([^/?#]+))?/); return m ? m[1] + (m[2] ? `/…/${m[2]}` : '') : u; };
// A source's link in a word or two: the row names the item and provider, so a service's page is just its
// Languages page unless it's something more particular; data sources keep their names
const SRC_LINK = { 'Apple iOS QuickType keyboard features': 'Features', 'Azure Translator language features': 'Features',
  'Azure speech to text features': 'Features', 'DeepL language features': 'Features', 'Google Cloud TTS voice types': 'Voice types',
  "AssemblyAI's published word error rate band": 'Error rates', "ElevenLabs's published word error rate band": 'Error rates',
  'Apple iOS VoiceOver voices': 'Voices', 'eSpeak NG voices': 'Voices', 'Keyman keyboards': 'Keyboards',
  'Azure AI Vision OCR (handwriting)': 'Handwriting', 'Azure AI Vision OCR (printed text)': 'Printed text',
  "Google Translate's language menu": 'Language menu', "Claude app's language setting": 'App setting',
  "Claude voice mode's language setting": 'Voice setting', "ChatGPT Voice's language setting": 'Voice setting',
  'Grok app languages (App Store)': 'App Store', 'Bhashini (ULCA model registry)': 'Model registry',
  "Google Chrome spell check (Chromium's dictionaries)": 'Dictionaries', 'LibreOffice spelling dictionaries (Hunspell)': 'Dictionaries',
  'Firefox interface translations': 'Translations', 'MediaWiki interface translations (translatewiki.net)': 'translatewiki.net',
  'Android system translations (AOSP framework resources)': 'Translations',
  'Anthropic multilingual support (Claude Fable 5.2, Global-MMLU)': 'Global-MMLU', 'OpenAI MMMLU (o3-high)': 'MMMLU', 'OpenAI MMLU (o3-high)': 'MMLU',
  'Unicode CLDR': 'Coverage', 'MADLAD-400 (clean)': 'MADLAD-400', 'Universal Dependencies 2.19': 'Universal Dependencies',
  'Open speech datasets': 'Datasets', 'PanLex (2024-03-01 dump)': 'PanLex', 'Public benchmarks': 'Benchmarks',
  'Corpus Crawler word-frequency lists': 'Corpus Crawler', 'StatCounter Global Stats': 'StatCounter', 'Wikimedia pageviews': 'Pageviews' };
const srcText = (src, prov) => SRC_LINK[src] || (/^(?:Global PIQA|MMLU-ProX|AfroBench): /.test(src) ? src.split(':')[0] : prov ? 'Languages' : src);
// a row's links, each address once: a source's first page under its short name, its others under their last part
const host = u => (u.match(/^https?:\/\/(?:www\.)?([^/]+)/) || [, u])[1];
const lastPart = u => { const p = (u.match(/\/([^/?#]+)\/?(?:[?#].*)?$/) || [, host(u)])[1]; return /^\d+$/.test(p) ? 'More' : p.length > 16 ? p.slice(0, 15) + '…' : p; };
const srcLinks = (fs, prov) => { const seen = new Set(), out = [];
  for (const f of fs) (f.url || '').split(' ').filter(Boolean).forEach((u, i) => { if (seen.has(u)) return; seen.add(u);
    out.push(`<a${i ? ' class="small"' : ''} href="${esc(u)}" target="_blank" rel="noopener">${esc(!i ? srcText(f.source, prov) : host(u) !== host(out.first) ? host(u) : lastPart(u))}</a>`); if (!out.first) out.first = u; });
  return out.length ? out.join('<br>') : esc(srcText(fs[0].source, prov)); };
function provRow(label, f, o = {}) {
  const more = (o.extra || []).filter(g => g && g.source && g.source !== f.source);
  return `<tr><td><b>${esc(label.replace(/ \([^)]*\)/g, '').replace(' covering the language', '').replace('Datasets on the Hugging Face Hub', 'Hugging Face datasets'))}</b>${o.thru ? ` <span class="muted">through ${esc(o.thru)}</span>` : ''}</td>
    <td>${srcLinks([f, ...more], o.prov)}</td><td class="nw">${esc(fmtDay(f.retrieved))}</td>${o.detailCol ? `<td class="det">${o.detail || ''}</td>` : ''}<td>${esc(brevity([...new Set((o.notes || [f.note]).filter(Boolean))].join(' ')))}</td></tr>`;
}
// Who measured a quality figure, as marks on it: * by its makers, † on test data that isn't public (a key under the table)
const MARKS = { own: '*', hidden: '\u2020' };
const marksOf = id => { const t = TEST_OF[id]; return t ? (t.quality_by === 'own' ? MARKS.own : '') + (t.test_public === 'no' ? MARKS.hidden : '') : ''; };
// A service's figures and details for its row: a measured result, its features or level, a quality figure
function svcFacts(id, facts) {
  const more = (SVC[id] || [])[3] && !(facts[id].source || '').toLowerCase().includes(SVC[id][3]) ? SVC[id][3] : '';  // unless the source's title says it
  const f = facts[id], out = { detail: '', notes: [more ? more[0].toUpperCase() + more.slice(1) + '.' : '', f.note], extra: [] };
  const on = f.unit === 'bool' ? !!f.value : true;
  const parts = [];
  if (f.unit === '% of English') parts.push(`${Math.round(f.value)}% of English`);
  else if (f.unit === 'accuracy') parts.push(`${Math.round(f.value * 100)}% accuracy`);
  else if (f.unit === 'chrF') parts.push(`${Math.round(f.value)} chrF from English`);
  const dp = on && DEPTH_OF[id] ? facts[DEPTH_OF[id]] : null;
  if (dp) { const t = depthText(dp, DEPTH_OF[id]); if (t) parts.push(t); out.notes.push(dp.note); out.extra.push(dp); }
  const q = QUALITY_OF[id], qf = on && q ? facts[q.quality] : null;
  if (qf) {
    // word error rates as WER (a key under the table)
    const fig = qf.unit === '% WER' ? depthText(qf, q.quality).replace('% word error rate', '% WER') : qf.unit === 'WER band' ? qf.note.replace(/, as .*/, '').replace(/^Word error rate /, 'WER ') : `${Math.round(qf.value)} ${qf.unit}, ${qualityText(qf, q).toLowerCase()}`;
    parts.push(fig);
    if (qf.unit !== 'WER band') { out.notes.push(qf.note); out.extra.push(qf); }  // a band: the service's own page, one link
  }
  const figure = ['% of English', 'accuracy', 'chrF'].includes(f.unit) || (qf && !(qf.unit === '% WER' && qf.value >= 100));
  const t = TEST_OF[id];
  if (figure && t && t.test_public !== 'no') out.notes.push(`Test set: ${t.test_set.replace(/^the /, '')}${t.test_size ? ` (${t.test_size})` : ''}.`);
  const said = parts.join('; ').toLowerCase();
  out.notes = out.notes.filter(n => n && n.toLowerCase() !== said);  // a note that only repeats the detail
  out.detail = esc(parts.join('; ')) + (figure ? `<sup class="mk">${marksOf(id)}</sup>` : '');
  out.marks = figure ? marksOf(id) : '';
  return out;
}
const markKey = used => [used.includes(MARKS.own) ? `${MARKS.own} Measured by its provider, so shown but not scored` : '',
  used.includes(MARKS.hidden) ? `${MARKS.hidden} On test data that isn\u2019t public, so the figure can\u2019t be checked` : '',
  used.includes('W') ? 'WER = word error rate' : ''].filter(Boolean).map(t => `<span>${t}</span>`).join('');
// a disclosure triangle, drawn the same for every drop-down in the panels
export const TW = '<span class="tw" aria-hidden="true"></span>';
// Every source on the page in one table, at its foot: a group for each technology, then the data measures,
// so a name isn't repeated on every line; open speech in detail after it
function sourcesPanel(l) {
  const facts = DATA.facts[l.code] || {}, vfacts = (DATA.via || {})[l.code], w = BY[l.written_in], wname = w ? w.name : '';
  let body = '', marks = '';
  const head = cols => `<thead><tr>${cols.map(c => `<th scope="col">${c}</th>`).join('')}</tr></thead>`;
  const groups = [];
  {
    for (const [tk, t] of Object.entries(CFG.tech.technologies)) {
      const rows = [];
      const add = (fs, thru) => {
        if (t.indicator) {
          const f = fs && fs[t.indicator];
          if (f) rows.push(provRow('Unicode CLDR', f, { thru, detailCol: true, detail: esc(CLDR_LEVEL[Math.round(f.value)] || '') }));
          return;
        }
        for (const id of techIds(t, tk, facts)) {
          const f = fs && fs[id];
          if (!f || (thru && f === facts[id])) continue;
          const x = svcFacts(id, fs);
          marks += x.marks + (/WER/.test(x.detail) ? 'W' : '');
          rows.push(provRow((SVC[id] || [])[0] || DATA.labels[id] || id, f, { thru, detailCol: true, detail: x.detail, notes: x.notes, extra: x.extra, prov: (SVC[id] || [])[2] }));
        }
      };
      add(facts); if (vfacts) add(vfacts, wname);
      if (rows.length) groups.push(`<tbody><tr class="pg"><th colspan="5" scope="rowgroup">${esc(t.label)}</th></tr>${rows.join('')}</tbody>`);
    }
  }
  {  // the data measures, each with its value as the detail
    const rows = [];
    const add = (label, id) => {
      if (facts[id]) rows.push(provRow(label, facts[id], { detailCol: true, detail: esc(showValue(facts[id])) }));
      if (vfacts && vfacts[id] && vfacts[id] !== facts[id]) rows.push(provRow(label, vfacts[id], { thru: wname, detailCol: true, detail: esc(showValue(vfacts[id])) }));
    };
    for (const [ik, spec] of Object.entries(CFG.data.indicators)) {
      add(spec.label, ik);
      if (spec.narrowed_by) add(spec.label + ' · Bible-site share', spec.narrowed_by);
    }
    add('Word-frequency list (not scored; in the keyboard and spelling checklists)', 'wordlist_corpuscrawler');
    if (rows.length) groups.push(`<tbody><tr class="pg"><th colspan="5" scope="rowgroup">${esc(CFG.data.label)}</th></tr>${rows.join('')}</tbody>`);
  }
  {  // the people figures at the top of the page
    const rows = [['Online today', 'reach_voice_share'], ['Online in five years', 'reach_voice_share_5y'], ['iOS share of mobile', 'mobile_ios_share'],
      ['Wikipedia page views', 'wikipedia_pageviews']].filter(([, id]) => facts[id]).map(([label, id]) => provRow(label, facts[id], { detailCol: true,
        detail: esc(facts[id].unit === 'share' ? `${Math.round(facts[id].value * 100)}%` : big(facts[id].value)) }));
    if (rows.length) groups.push(`<tbody><tr class="pg"><th colspan="5" scope="rowgroup">People</th></tr>${rows.join('')}</tbody>`);
  }
  if (groups.length) body = `<div class="ptable"><table class="pt-main">${head(['Item', 'Source', 'Retrieved', 'Detail', 'Notes'])}${groups.join('')}</table></div>${marks ? `<p class="mkey">${markKey(marks)}</p>` : ''}`;
  const speech = speechDetail(l, facts);
  if (!body && !speech) return '';
  return `<section class="srcpanel"><details class="prov"><summary>${TW}<span class="dd-title">Sources</span></summary>${body}${speech}</details></section>`;
}
// A panel's tiles: the first row of five shown, the rest behind a drop-down like the panel's others
const ROW = 5;
function tileRows(key, tiles, what, cls = 'dgrid') {
  const more = tiles.slice(ROW);
  return `<div class="${cls}">${tiles.slice(0, ROW).join('')}</div>${more.length ? `<details class="more" data-more-of="${key}"${moreOpen.has(key) ? ' open' : ''}><summary>${TW}<span class="dd-title">${esc(what)}</span></summary>
    <div class="${cls}">${more.join('')}</div></details>` : ''}`;
}
// the data tiles' order: the five headline measures first
const DATA_FIRST = ['web_text_words', 'parallel_sentences', 'wikipedia_articles', 'open_speech_hours', 'lexicon_panlex'];
// A technology tile's one line: how many of the worldwide services tracked offer the language, as the opportunity
// cards count them, and whether services covering some regions do; failing that, an open model; or what CLDR and
// the identifiers show
const SVC_NOUN = { keyboard: 'keyboards', llm: 'providers', assistant: 'assistants', interface: 'platforms' };
function techStatus(l, tk, t, facts, via) {
  const on = id => { const f = facts[id] || (via && via[id]); return !!f && (f.unit === 'bool' ? !!f.value : true); };
  if (t.indicator) {  // locale data: CLDR's coverage level
    const f = facts[t.indicator] || (via && via[t.indicator]), lv = f ? Math.round(f.value) : 0;
    return CLDR_LEVEL[lv];
  }
  if (t.any_tool) return [...(t.consumer || []), ...(t.open || []), ...(t.regional || [])].some(on) ? 'Recognised' : 'Not recognised';
  const cons = t.consumer || [];
  const n = cons.filter(on).length, reg = (t.regional || []).some(on);
  if (n) return `${n} of ${cons.length} ${SVC_NOUN[tk] || 'services'}${reg ? ' + regional' : ''}`;
  return reg ? 'Regional services only' : (t.open || []).some(on) ? 'Open model only' : 'None found';
}
function dimPanel(l, key, color) {
  const d = l.dimensions[key], facts = DATA.facts[l.code] || {}, cfg = CFG[key];
  const vfacts = (DATA.via || {})[l.code], vd = l.via_dims && l.via_dims[key], w = BY[l.written_in], wname = w ? w.name : '';
  let body = '', provMenu = '';
  if (key === 'tech') {
    // a menu of the providers with a tile on the page, as on the other views: choosing one highlights its tiles
    const onPage = new Set(Object.entries(cfg.technologies).flatMap(([tk, t]) => t.indicator ? [] : techIds(t, tk, facts)).map(id => (SVC[id] || [])[2]));
    provMenu = `<select id="lpsel" aria-label="Highlight a provider"${techOpen.size === Object.keys(cfg.technologies).length ? '' : ' style="visibility:hidden"'}><option value="">All providers</option>${PROV_ORDER.filter(k => onPage.has(k)).map(k =>
      `<option value="${k}"${provFocus === k ? ' selected' : ''}>${esc(PROV[k])}</option>`).join('')}</select>`;
    const tiles = [];
    for (const [tk, t] of Object.entries(cfg.technologies)) {
      const s = d.indicators[tk], sv = s == null ? '–' : s.toFixed(2);
      const partial = w && (DATA.config.written_standard?.partial || {})[tk];
      const ids = t.indicator ? [] : techIds(t, tk, facts), tile = id => svcTile(id, facts, (t.open || []).includes(id), vfacts, wname, partial ? w._offers : null);
      const bench = ids.filter(id => MEASURED_IDS.has(id) && facts[id]);
      const svcs = t.indicator ? localeTile(facts[t.indicator], vfacts && vfacts[t.indicator], wname)
        : ids.filter(id => !bench.includes(id)).map(tile).join('');
      const open = techOpen.has(tk);
      // the tile: the score top right, what's offered and the bar; a click opens it across its grid's first row, with the
      // services it rests on, and the other tiles move down beneath it
      tiles.push(`<div class="dtile tk${open ? ' open' : ''}" data-tk="${tk}">
        <button type="button" class="dt-btn" aria-expanded="${open}" aria-controls="td-${tk}">
        <span class="dt-h">${TICON[tk] || ''}<b>${esc(t.label)}</b><span class="dt-v">${sv}</span></span>
        <small>${esc(techStatus(l, tk, t, facts, partial ? null : vfacts))}</small>${s == null ? '' : bar(s)}</button>
        <div class="dt-body" id="td-${tk}"${open ? '' : ' hidden'}>${t.help ? `<p class="tech-help">${esc(t.help.replace('{name}', l.name))}</p>` : ''}<div class="tiles">${svcs}</div>${bench.length ? `<p class="prov-sub">Benchmarks</p><div class="tiles">${bench.map(tile).join('')}</div>` : ''}</div></div>`);
    }
    body += tileRows('tech', tiles, 'More');
  } else {
    const dtiles = [];
    const rank = k => { const i = DATA_FIRST.indexOf(k); return i < 0 ? DATA_FIRST.length : i; };
    const inds = Object.entries(cfg.indicators).sort(([a], [b]) => rank(a) - rank(b));
    for (const [ik, spec] of inds) {
      const f = facts[ik], n = d.indicators[ik];
      // web text comes from FineWeb-2, MADLAD-400 or HPLT 3.0, whichever holds most: the label names the one counted
      const name = ik === 'web_text_words' && f && f.source && ik in facts && f.source !== 'FineWeb' ? `Web text (${f.source.replace(' (clean)', '')} words)` : spec.label;
      // on one line: the label without its bracketed source or unit, which the link's page gives
      const short = name.replace(/ \(.*\)$/, '').replace(' covering the language', '');
      // the whole tile links to the source: the label's link reaches across it (.dt-link)
      const lab = f ? `<a class="dt-link" href="${esc(f.url.split(' ')[0])}" target="_blank" rel="noopener">${esc(short)}</a>` : esc(short);
      const nb = spec.narrowed_by && facts[spec.narrowed_by];  // e.g. how much of the web text is from Bible sites
      const narrow = nb && nb.value >= 0.1 && f && f.value
        ? `<div class="missing">${/MADLAD/.test(nb.source) ? `${nb.value >= 1 ? 'Only' : 'Partly'} Bible or jw.org text` : `${Math.round(nb.value * 100)}% from Bible sites`}</div>` : '';
      const vf = vfacts && vfacts[ik], vn = vd && vd.indicators[ik];
      const vline = vf && vn != null && vn !== n ? `<div class="thru-line">Through <a href="${LH(w.code)}">${esc(wname)}</a>: ${esc(tileValue(vf))}</div>` : '';
      dtiles.push(`<div class="dtile"><span class="dt-h">${DICON[ik] || ''}<b>${esc(tileValue(f))}</b></span><small>${lab}</small>${vline}${narrow}
        ${n == null ? '' : bar(n)}</div>`);
    }
    const ms = facts.massive_utterances;
    if (ms && ms.value) dtiles.push(`<div class="dtile"><span class="dt-h">${DICON.massive_utterances}<b>${big(ms.value)} requests</b></span>
        <small><a class="dt-link" href="${esc(ms.url.split(' ')[0])}" target="_blank" rel="noopener">Voice assistant data</a></small><div class="missing">Not scored.</div></div>`);
    body += tileRows('data', dtiles, 'More');
  }
  // the panel's score and bar, then a tile for each technology or measure, five across at full width
  return `<section class="dim wide${key === 'tech' ? ' techdim' : ''}${key === 'tech' && provFocus && provMenu.includes(`value="${provFocus}"`) ? ' focus-' + provFocus : ''}" style="--c:var(${color})"><div class="dim-top"><h3>${esc(CFG[key].label)}${provMenu}${key === 'tech' ? `<button type="button" class="chip xall" data-xall>${techOpen.size === Object.keys(cfg.technologies).length ? 'Hide all' : 'Show all'}</button>` : ''}<span class="hs">${d.score.toFixed(2)}</span></h3></div>
    <div class="dim-body">${vd && vd.score !== d.score ? `<div class="thru-dim">${esc(wname)}’s written resources counted in: ${vd.score.toFixed(2)}</div>` : ''}${d.raw < d.score ? `<div class="thru-dim">${d.raw.toFixed(3)} before the floor of ${DATA.config.meta.floor}</div>` : ''}${body}</div></section>`;
}

// Its codes, each linking to where it's defined or described: a small box beside the endonym
// Its family (Glottolog), the nearest relatives with more support (a start for transfer learning: up to
// three, from the smallest group of its family that has any and no more than 100 languages, so not
// distant cousins in a family of thousands; highest score first), and what makes it harder to build
// for (ltdi.engineering), with any look-alike letters its web text uses
const KIN_MAX = 100;
const FLAG_SHORT = { r: 'Right to left', s: 'Complex shaping', w: 'No spaces between words', i: 'Input method', m: 'Several scripts', l: 'Look-alike letters' };
let groupLangs = null;
function relatives(l) {
  if (!groupLangs) { groupLangs = new Map(); for (const x of LANGS) for (const g of x._gp) (groupLangs.get(g) || groupLangs.set(g, []).get(g)).push(x); }
  // the closest group with a better-supported member, up to the whole family where it's small (KIN_MAX)
  for (let d = l._gp.length - 1; d >= 0; d--) {
    const all = groupLangs.get(l._gp[d]) || [];
    if (all.length > KIN_MAX) break;
    const r = all.filter(x => x !== l && x.ltdi > l.ltdi).sort((a, b) => b.ltdi - a.ltdi).slice(0, 3);
    if (r.length) return { group: GN[l._gp[d]][1], r };
  }
  return null;
}
function codesRow(l) {
  // no labels: each says what it is on hover
  const code = (title, href, text) => `<a class="code" href="${href}" target="_blank" rel="noopener" title="${title}">${esc(text)}</a>`;
  return `<span class="codes" aria-label="Codes">${[
    code('BCP 47 tag: in the IANA subtag registry', `https://r12a.github.io/app-subtags/?check=${encodeURIComponent(l.code)}`, l.code),
    l.iso_639_3 ? code('ISO 639-3 code: in the SIL registry', `https://iso639-3.sil.org/code/${encodeURIComponent(l.iso_639_3)}`, l.iso_639_3) : '',
    l.glottocode ? code('Glottocode: on Glottolog', `https://glottolog.org/resource/languoid/id/${encodeURIComponent(l.glottocode)}`, l.glottocode) : ''].filter(Boolean).join(' · ')}</span>`;
}

// A writing sample: Article 1 of the Universal Declaration of Human Rights, from UDHR in XML (the
// translations the UN human rights office collects, in one form), with the English for comparison
const UDHR = 'https://github.com/eric-muller/udhr';
const UDHR_COMMIT = '588b3f4b2d0467aff54842a4b926551b69d5a66a';
function sampleBlock(l) {
  if (!l.sample) return '';
  const [text, tag, dir, name, f, script, sname] = l.sample;
  const italic = ['Latn', 'Cyrl', 'Grek'].includes(script);  // scripts with an italic style
  return `<figure class="sample">
    <blockquote lang="${esc(tag)}" dir="${dir === 'rtl' ? 'rtl' : 'ltr'}"${italic ? ' class="it"' : ''}>${esc(text)}</blockquote>
    <figcaption title="${l.code === 'en' ? '' : 'All human beings are born free and equal in dignity and rights. They are endowed with reason and conscience and should act towards one another in a spirit of brotherhood.'}">Article 1 of the Universal Declaration of Human Rights, written in <a href="${UDHR}/blob/${UDHR_COMMIT}/data/udhr/udhr_${esc(f)}.xml" target="_blank" rel="noopener" title="${esc(`UDHR in XML: ${name}`)}">${esc(l.name)}</a> (${esc(sname || script)} script)${unicodeNote(l)}${writtenInfo(l)}</figcaption>
  </figure>`;
}
// Hear the language: a few words spoken by one speaker, from Lingua Libre (Wikimedia Commons, CC BY-SA)
function hearBlock(l) {
  const h = l.hear;
  if (!h || !h.clips.length) return '';
  const an = /^[AEIOU]/.test(l.name) ? 'an' : 'a';
  const clip = ([word, gloss, src]) => `<button type="button" class="clip" data-src="${esc(src)}" aria-label="Play ${esc(word)}"${gloss ? ` title="${esc(gloss)}"` : ''}>
      <span class="ico" aria-hidden="true"></span><span lang="${esc(l.code)}">${esc(word)}</span>${gloss && gloss.length <= 28 ? `<small>${esc(gloss)}</small>` : ''}</button>`;
  return `<div class="hear" role="group" aria-label="Hear ${an} ${esc(l.name)} speaker say">${TICON.tts}
    <div class="clips">${h.clips.map(clip).join('')}</div>
    <div class="hear-src">Recorded by <a href="https://commons.wikimedia.org/wiki/File:${encodeURIComponent(h.clips[0][3])}" target="_blank" rel="noopener">${esc(h.speaker)}</a> for <a href="https://lingualibre.org" target="_blank" rel="noopener">Lingua Libre</a></div></div>`;
}
export let hearAudio = null;
function bindHear() {
  document.querySelectorAll('.hear .clip').forEach(b => b.onclick = () => {
    const same = hearAudio && hearAudio.dataset.src === b.dataset.src && !hearAudio.paused;
    if (hearAudio) { hearAudio.pause(); document.querySelectorAll('.hear .clip.playing').forEach(x => x.classList.remove('playing')); }
    if (same) return;  // a second press stops it
    hearAudio = new Audio(b.dataset.src); hearAudio.dataset.src = b.dataset.src;
    b.classList.add('playing');
    hearAudio.onended = hearAudio.onerror = () => b.classList.remove('playing');
    hearAudio.play().catch(() => b.classList.remove('playing'));
  });
}
// Where its speakers in a country are counted from a census (immigrant languages LinguaMeta doesn't
// list there): which countries, and the source
function censusInfo(l) {
  const cs = (l.census || []).filter(c => l.countries.includes(c[0]));  // only the countries the line shows
  if (!cs.length) return '';
  const year = c => (c[1].match(/(\d{4}(?:-\d{4})?)/) || [])[1];
  // the agency: the UN's tables, the American Community Survey, or a census office's own (config/census_extra.csv)
  const agency = c => c[1].startsWith('UN') ? 'UN Statistics Division' : /American Community|Census Bureau/.test(c[1]) ? 'US Census Bureau' : c[1].split(',')[0];
  const src = [...new Map(cs.map(c => [c[2], agency(c)])).entries()];
  return infoTip('Where these countries come from', `Countries and speaker numbers for the following ${cs.length > 1 ? 'countries come from national censuses' : 'country come from its national census'}:
    ${cs.map(c => `${esc(c[0])}${year(c) ? ` (${year(c).replace('-', '–')})` : ''}`).join(', ')}.
    <span class="info-src">${src.map(([u, n]) => `<a href="${esc(u)}" target="_blank" rel="noopener">${esc(n)}</a>`).join(' · ')}</span>`);
}
// Whether the main script is encoded in Unicode: reported, not scored
function unicodeNote(l) {
  const f = (DATA.facts[l.code] || {}).script_encoded;
  if (!f || f.value || !l.script_names.length) return '';  // nearly every recorded script is: only the exceptions are noted
  return ` <a class="uni no" href="${esc(f.url.split(' ')[0])}" target="_blank" rel="noopener" title="${esc([f.source, f.note].filter(Boolean).join('\n'))}">not yet in Unicode</a>`;
}
// Spoken varieties counted from a written standard for writing and text
function writtenInfo(l) {
  if (!l.written_in || !BY[l.written_in]) return '';
  const w = BY[l.written_in];
  if (l.shares_written) return infoTip('How writing is counted', `${esc(l.name)} is written in the standard form of <a href="${LH(w.code)}">${esc(w.name)}</a>, and sources label that text and its tools as ${esc(w.name)}, so ${esc(w.name)}’s written data and text technologies count as ${esc(l.name)}’s. Speech data and technologies are counted separately.`);
  return infoTip('How the standard is counted', `${esc(l.name)} speakers typically write the standard form of <a href="${LH(w.code)}">${esc(w.name)}</a>. The score and rank count only what exists for ${esc(l.name)} itself; a second score counts ${esc(w.name)}’s written data and text technologies too, as most speakers can use them. On this page, values marked “through ${esc(w.name)}” are ${esc(w.name)}’s.`);
}
// Under the score: a spoken variety's score through its written standard; the score before the floor
function scoreNotes(l) {
  const w = BY[l.written_in], out = [];
  if (l.via && w) {
    const [c, t] = tierOf(l.via[1]);
    out.push(`<div class="snote" title="Counting ${esc(w.name)}’s written data and text technologies, which ${esc(l.name)} speakers can typically use. The rank is on ${esc(l.name)}’s own score.">Through <a href="${LH(w.code)}">${esc(w.name)}</a> <b>${l.via[0].toFixed(3)}</b> <span class="tier ${c} sm">${esc(t)}</span></div>`);
  }
  if (l.raw && Object.values(l.raw).some(v => v > 0)) {
    const un = Math.sqrt(DIMS.reduce((p, [k]) => p * (k in l.raw ? l.raw[k] : l.scores[k]), 1));
    out.push(`<div class="snote" title="${esc(rawText(l))}. Ranks use the unfloored scores, so any recorded resource counts.">${un.toFixed(3)} before the floor</div>`);
  }
  return out.join('');
}
// Countries, by number of speakers: the top three, or all of them with a link back
// Adult literacy in the countries where it's the most widely spoken language, most speakers first: CLDR's rate
// for the language there where recorded, else the country's
function litList(l) {
  return Object.keys(l._cs).filter(c => DATA.country_top[c] === l.code).sort((a, b) => (l._cs[b] || 0) - (l._cs[a] || 0))
    .map(c => [c, l.literacy && l.literacy[c] != null ? l.literacy[c] : DATA.country_literacy[c]]).filter(([, v]) => v != null)
    .map(([c, v]) => `<b>${Math.round(v)}%</b> (${esc(COUNTRY_NAMES[c] || c.toUpperCase())})`);
}
// the first three, the rest behind "and N more", as the countries
function litLine(lit, all) {
  const n = lit.length - 3;
  if (n <= 1) return `Adult literacy ${lit.join(' ')}`;
  return all ? `Adult literacy ${lit.join(' ')} <button class="linkish" data-more="0">less</button>`
             : `Adult literacy ${lit.slice(0, 3).join(' ')} <button class="linkish" data-more="1">and ${n} more</button>`;
}
// The facts not in the three panels below: endangerment, adult literacy, relatives with more support, what
// makes it harder to build for, and its script where there's no writing sample to name it
function restRow(l) {
  const lit = litList(l), end = endKey(l), rel = l.extinct ? null : relatives(l);
  const flag = f => { const [, label] = DATA.flags[f] || [, f], short = FLAG_SHORT[f] || label;
    const look = f === 'l' && l.lookalikes && l.lookalikes.length ? ': ' + l.lookalikes.map(([used, for_]) => `${used} for ${for_}`).join(', ') : '';
    return `<b>${esc(short)}${look ? ` (${esc(look.slice(2))})` : ''}</b>`; };
  const parts = [
    !['none', 'not_endangered'].includes(end) && `<span>Endangerment <b>${esc(END_LABEL[end])}</b></span>`,
    lit.length && `<span id="litl">${litLine(lit, false)}</span>`,
    rel && `<span>Relatives with more support ${rel.r.map(x => `<a href="${LH(x.code)}">${esc(x.name)}</a>`).join(', ')}</span>`,
    l._fx.length && `<span>Engineering ${l._fx.map(flag).join(', ')}</span>`,
    !l.sample && l.script_names.length && `<span>${l.script_names.length > 1 ? 'Scripts' : 'Script'} <b>${esc(l.script_names.join(', '))}</b>${unicodeNote(l)}${writtenInfo(l)}</span>`].filter(Boolean);
  return parts.length ? `<div class="facts">${parts.join('')}</div>` : '';
}
// The first panel: its speakers, how many are online now and in five years (World Bank internet use), the
// mobile systems they use (StatCounter) and Wikipedia's page views in it
const PV_BANDS = [15e6, 4e6, 1.5e6];  // page views a year: about the quartiles of the languages with a Wikipedia
const pvBand = v => v >= PV_BANDS[0] ? 4 : v >= PV_BANDS[1] ? 3 : v >= PV_BANDS[2] ? 2 : 1;
function osPie(android, ios) {
  const t = android + ios, a = android / t, R = 30, C = 40;
  const pt = (frac, r) => [C + r * Math.sin(2 * Math.PI * frac), C - r * Math.cos(2 * Math.PI * frac)];
  const seg = (from, to, cls) => { if (to - from >= 1) return `<circle class="${cls}" cx="${C}" cy="${C}" r="${R}"/>`;
    const [x0, y0] = pt(from, R), [x1, y1] = pt(to, R);
    return `<path class="${cls}" d="M${C},${C}L${x0.toFixed(2)},${y0.toFixed(2)}A${R},${R} 0 ${to - from > 0.5 ? 1 : 0} 1 ${x1.toFixed(2)},${y1.toFixed(2)}Z"/>`; };
  // each share in its segment, or just outside it where the segment is too thin to hold it
  const lab = (from, to, cls) => { const f = to - from; if (f < 0.005) return '';
    const [x, y] = pt((from + to) / 2, f < 0.18 ? R + 12 : R * 0.6);
    return `<text class="${f < 0.18 ? 'out' : cls}" x="${x.toFixed(1)}" y="${y.toFixed(1)}">${Math.round(f * 100)}%</text>`; };
  return `<div class="ospie"><svg viewBox="-14 -14 108 108" role="img" aria-label="Mobile: ${Math.round(a * 100)}% Android, ${Math.round((1 - a) * 100)}% iOS">
    ${seg(0, 1 - a, 'ios')}${seg(1 - a, 1, 'and')}${lab(0, 1 - a, 'ios')}${lab(1 - a, 1, 'and')}</svg>
    <div class="oskey"><span><i class="ios"></i>iOS</span><span><i class="and"></i>Android</span></div></div>`;
}
function peoplePanel(l) {
  const f = DATA.facts[l.code] || {}, sp = l.speakers || 0, g = f.speaker_growth_5y ? f.speaker_growth_5y.value : 1;
  const stats = [[sp ? people(sp) : '—', 'speakers']];
  if (sp && f.reach_voice_share) stats.push([people(sp * f.reach_voice_share.value), 'online']);
  if (sp && f.reach_voice_share_5y) stats.push([people(sp * f.reach_voice_share_5y.value * g), 'in five years']);
  const wp = f.wikipedia_pageviews && f.wikipedia_pageviews.value;
  const pie = f.mobile_android_share && f.mobile_ios_share ? osPie(f.mobile_android_share.value, f.mobile_ios_share.value) : '';
  return `<section class="ipanel ppl"><div class="pstats">${stats.map(([n, lab]) => `<div class="pstat"><b>${n}</b><span>${lab}</span></div>`).join('')}</div>
    ${pie || wp ? `<div class="prow">${pie}${wp ? `<div class="pstat"><b class="pv p${pvBand(wp)}">${big(wp)}</b><span>Wikipedia page views</span></div>` : ''}</div>` : ''}</section>`;
}
// The second: a sentence written in it and a few words spoken
function voicePanel(l) {
  const body = sampleBlock(l) + hearBlock(l);
  return body ? `<section class="ipanel voice">${body}</section>` : '';
}
// The third: where it's spoken, on the small map and as a list of countries (most speakers first, official
// where it is, in any part of the country), and its family
const CTRY_SHOWN = 6;
function countryNames(l) {
  const cs = Object.keys(l._cs || {}).sort((a, b) => (l._cs[b] || 0) - (l._cs[a] || 0));
  return cs.length ? cs.map(c => `${COUNTRY_NAMES[c] || c.toUpperCase()}${l._of && l._of[c] ? ' (official)' : ''}`) : l.countries;
}
function countryLine(names, all) {
  const n = names.length - CTRY_SHOWN;
  if (n <= 1) return esc(names.join(', '));
  return all ? `${esc(names.join(', '))} <button class="linkish" data-more="0">less</button>`
             : `${esc(names.slice(0, CTRY_SHOWN).join(', '))} <button class="linkish" data-more="1">and ${n} more</button>`;
}
function placePanel(l) {
  const names = countryNames(l), fam = famName(l), path = l._gp.map(i => GN[i][1]).join(' › ');
  return `<section class="ipanel place">${miniMap(l)}
    ${names.length ? `<div class="pfact"><span class="plab">Countries${censusInfo(l)}</span><span id="ctry">${countryLine(names, false)}</span></div>` : ''}
    ${fam ? `<div class="pfact"><span class="plab">Family</span><span${path ? ` title="${esc(path)}"` : ''}>${esc(fam)}</span></div>` : ''}</section>`;
}
// Opportunities as a panel of compact cards, like the services on the technology panel: what to do, the one figure
// that matters, a link to the starter kit; coloured by kind of action, highest priority first
// A tile's line: what's offered, then what's available to build from, in a few words
// ("Offered by 2 of 8 services, 459 thousand sentence pairs available" -> "2 of 8 services, 459K sentence pairs")
const ABBR = { thousand: 'K', million: 'M', billion: 'B' };
const kilo = n => n >= 1e6 ? `${Math.round(n / 1e6)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}K` : String(n);
const num = s => s.replace(/ (thousand|million|billion)\b/g, (_, u) => ABBR[u]);
// what's available: the data if there is any, otherwise the open tools
function avail(s) {
  s = num(s.replace(/ (?:available(?: to train a model)?|found)$/, ''));
  const data = [s.match(/([\d.,]+) hours of speech data/), s.match(/([\d.,]+[KMB]?) words of web text/), s.match(/([\d.,]+[KMB]?) sentence pairs/)];
  if (data[0]) return `${data[0][1]}h of speech`;
  if (data[1]) return `${data[1][1]} words`;
  if (data[2]) return `${data[2][1]} sentence pairs`;
  if (/speech-to-text|LLM/.test(s)) {  // a voice assistant's parts
    const n = (s.match(/open/g) || []).length;
    return s.startsWith('no ') ? 'no open parts' : `${n} open part${n === 1 ? '' : 's'}`;
  }
  if (/volunteer/.test(s)) return s.startsWith('no ') ? '0 by volunteers' : `${s.split(' and ').length} by volunteers`;
  if (s.startsWith('no ')) return { speech_input: 'no open speech', tts: 'no open speech', mt: 'no sentence pairs', proofing: 'no web text', llm: 'no web text', langid: 'no web text' }[s.match(/speech data/) ? 'speech_input' : s.match(/parallel/) ? 'mt' : s.match(/text found|text$/) ? 'llm' : ''] || s.replace(/^no (.+?)( or .*)?$/, 'no $1');
  return s.replace(/^an? /, '').replace('open text-to-speech', 'open voice');
}
function brief(fact) {
  const [first, rest] = [fact.split(', ')[0], fact.split(', ').slice(1).join(', ')];
  let m;
  if ((m = first.match(/^Only (\d+) (?:open source )?(.+?)(?: and (.+))? available$/)))
    return `${m[1]} ${/volunteer/.test(m[2]) ? m[2] : 'open ' + m[2]}` + (m[3] ? `, ${avail(m[3])}` : '');
  if ((m = first.match(/^(.+?) words of web text(?: and ([\d,]+) Wikipedia articles)? available$/)))
    return m[2] ? `${num(m[1])} words, ${kilo(+m[2].replace(/,/g, ''))} articles` : `${num(m[1])} words of web text`;
  if ((m = fact.match(/^(\d+) active editors, ([\d,]+) articles$/))) return `${m[1]} editors, ${kilo(+m[2].replace(/,/g, ''))} articles`;
  let head = first;
  if ((m = first.match(/^Not (?:\w+ by|on) (?:any of )?the (one|\d+) (\w+) tracked$/))) head = m[1] === 'one' ? '0 of 1 service' : `0 of ${m[1]} ${m[2]}`;
  else head = first.replace(/^(?:Offered by|Listed by|On) /, '').replace(/^regional providers only$/, 'Regional only')
    .replace(/ keyboard features$/, ' features').replace(/ accuracy on /, ' on ');
  return rest ? `${head}, ${avail(rest)}` : head;
}

function oppPanel(l) {
  const os = [...l.opportunities].sort((a, b) => prio(b) - prio(a));
  // the technology's icon by the title, as on the technology tiles; the figure only
  const card = o => `<a class="otile" href="#opp-${o.id}">
      <span class="dt-h">${TICON[o.technology] || ''}<b>${esc(o.short || o.title)}</b><span class="osize" title="Effort, from what's openly available">${esc(o.size)}</span></span>${o.fact ? `<small>${esc(brief(o.fact))}</small>` : ''}${effortBar(o.size)}</a>`;
  return `<section class="dim wide opps-panel" style="--c:var(--opp)">
    <h3>Opportunities${os.length ? `<span class="hs">${os.length}</span>` : ''}</h3>
    ${os.length ? tileRows('opps', os.map(card), 'More', 'otiles dgrid')
      : `<p class="note">${l.extinct ? 'None listed; no speakers recorded.' : 'No opportunities found in the indicators collected so far.'}</p>`}</section>`;
}
export async function language(code) {
  if (code !== openFor) { provFocus = null; techOpen.clear(); moreOpen.clear(); openFor = code; }
  const l = BY[code];
  if (!l) return ranking();
  const r = curRoute();
  await need(code);
  if (curRoute() !== r) return;  // moved on to another view while the language's file loaded
  $('#view').innerHTML = `
    <div class="lhead lang">
      <div class="lmain"><h2>${esc(l.name)} <span class="auto">${esc(l.autonym !== l.name ? l.autonym : '')}</span> ${codesRow(l)}${l.note ? infoTip('About this language', esc(l.note)) : ''}</h2>
        ${restRow(l)}
      </div>
      <div class="lscore"><div class="lsc-top"><div class="lsub"><div class="lrk"><div class="lrank"${l.tied ? ` title="Tied with ${l.tied.toLocaleString()} ${l.tied === 1 ? 'other language' : 'other languages'}"` : ''}>${!l.rank ? 'Extinct · not ranked' : `${l.tied ? '=' : ''}#${l.rank.toLocaleString()} of ${LANGS.length.toLocaleString()}`}</div>
          ${tierChip(l)}</div></div><div class="big">${l.ltdi.toFixed(3)}</div></div>
        <div class="lnotes">${scoreNotes(l)}</div></div>
    </div>
    <div class="ipanels">${peoplePanel(l)}${voicePanel(l)}${placePanel(l)}</div>
    <div class="dims">${['tech', 'data'].map(k => dimPanel(l, k, DIMS.find(d => d[0] === k)[2])).join('')}</div>
    ${oppPanel(l)}
    ${sourcesPanel(l)}
    <p class="note">Something out of date or missing for ${esc(l.name)}? Email <span class="email">${CORRECTIONS_EMAIL}</span> or <a href="${REPO_URL}/issues/new/choose" target="_blank" rel="noopener">send a correction on GitHub</a>.</p>`;
  bindMiniMap(l);
  bindHear();
  const ctry = $('#ctry');
  if (ctry) { const names = countryNames(l); ctry.onclick = e => { const b = e.target.closest('[data-more]'); if (b) ctry.innerHTML = countryLine(names, b.dataset.more === '1'); }; }
  const litl = $('#litl');
  if (litl) { const all = litList(l); litl.onclick = e => { const b = e.target.closest('[data-more]'); if (b) litl.innerHTML = litLine(all, b.dataset.more === '1'); }; }
  bindTechPanel();
  $('#view').querySelectorAll('details.more').forEach(d => d.addEventListener('toggle', () => { d.open ? moreOpen.add(d.dataset.moreOf) : moreOpen.delete(d.dataset.moreOf); }));
  const lpsel = $('#lpsel');
  if (lpsel) lpsel.onchange = () => {
    provFocus = lpsel.value || null;
    const sec = $('section.dim.techdim');
    sec.className = sec.className.replace(/ focus-\w+/g, '') + (provFocus ? ' focus-' + provFocus : '');
  };
  navBox('go', 'Find another language');
}

// The technology panel's drop-downs: each technology's services, Providers (remembered between
// languages) and the sources; Expand all opens every one but the sources, Hide all closes every one (each greyed out when there's nothing to do)
function bindTechPanel() {
  const sec = $('section.dim.techdim');
  if (!sec) return;
  // a technology's tile opens, with its services, or closes again (remembered while the page is open)
  // one button: Show all while any technology is closed, Hide all once every one is open
  const xall = sec.querySelector('[data-xall]'), tiles = [...sec.querySelectorAll('.dtile.tk')];
  // the provider menu only once every technology is open, as only then does it show much; it keeps its
  // place while hidden, and a highlight it set goes with it
  const menu = sec.querySelector('#lpsel');
  const label = () => { const all = tiles.every(t => techOpen.has(t.dataset.tk));
    if (xall) xall.textContent = all ? 'Hide all' : 'Show all';
    if (menu) { menu.style.visibility = all ? '' : 'hidden';
      if (!all && menu.value) { menu.value = ''; menu.dispatchEvent(new Event('change')); } } };
  const setOpen = (t, open) => {
    open ? techOpen.add(t.dataset.tk) : techOpen.delete(t.dataset.tk);
    t.classList.toggle('open', open); t.querySelector('.dt-btn').setAttribute('aria-expanded', String(open)); t.querySelector('.dt-body').hidden = !open;
  };
  tiles.forEach(t => t.querySelector('.dt-btn').onclick = () => { setOpen(t, !techOpen.has(t.dataset.tk)); label(); });
  // Show all opens every technology, those under More technologies too; Hide all closes them again
  if (xall) xall.onclick = () => {
    const open = xall.textContent === 'Show all', more = sec.querySelector('details.more');
    tiles.forEach(t => setOpen(t, open));
    if (more) more.open = open;
    label();
  };
  label();
}



