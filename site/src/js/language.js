// --------------------------------------------------------------- language
import {
  $, BY, CFG, DATA, DIMS, LANGS, RES, abbrev, bar, big, curRoute, dataLinks, dict, esc, safeUrl, navBox, need, people, qualityMark, showValue,
  tierChip
} from './core.js';
import { COUNTRY_NAMES, infoTip, prio } from './opportunities.js';
import { END_LABEL, endKey, ranking, techColour, techState } from './ranking.js';
import { varNames } from './names.js';
import { bindMiniMap, miniMap } from './map.js';
import { TECH_GROUPS } from './providers.js';
import { CORRECTIONS_EMAIL, REPO_URL } from './about.js';
import { slButton } from './plan-shortlist.js';

// Service tiles on the technology panel: plain names (no logos), status, and what each offers
// Service names, kinds and providers come from config/services.csv
// a kind with a qualifier ("Open model, languages its paper evaluates"): the tile shows what comes before the comma,
// the sources table's notes the rest
const kindParts = k => { const i = k.search(/, [a-z]/); return i < 0 ? [k, ''] : [k.slice(0, i), k.slice(i + 2)]; };  // not "MMMLU, 2025"
export const SVC = dict(DATA.services.map(s => [s.id, [s.name, kindParts(s.kind)[0], s.provider, kindParts(s.kind)[1]]]));
// benchmark results, shown in their own row under a technology's services, with the result in place of a tick
const MEASURED_IDS = new Set(DATA.services.filter(s => s.role === 'measured').map(s => s.id));
// a benchmark tile's figure, on its own line under the model's name
const result = f => /^chrF/.test(f.unit) ? `${Math.round(f.value)} ${f.unit.split(' ')[0]}` : f.unit === 'accuracy' ? `${Math.round(f.value * 100)}%` : f.unit === '% of English' ? `${Math.round(f.value)}% of EN` : '';  // short, to share a line with the benchmark's name
// Providers in alphabetical order, open source last; tiles, menus and keys all follow it
export const PROV = dict([...Object.entries({ google: 'Google', microsoft: 'Microsoft', amazon: 'Amazon', openai: 'OpenAI', anthropic: 'Anthropic', apple: 'Apple', meta: 'Meta', deepl: 'DeepL', mistral: 'Mistral AI', alibaba: 'Alibaba', elevenlabs: 'ElevenLabs', deepgram: 'Deepgram', assemblyai: 'AssemblyAI', speechmatics: 'Speechmatics', abbyy: 'ABBYY', cohere: 'Cohere', grammarly: 'Grammarly', xai: 'xAI', samsung: 'Samsung' ,  yandex: 'Yandex', baidu: 'Baidu', naver: 'Naver', sarvam: 'Sarvam AI', lelapa: 'Lelapa AI', ghananlp: 'GhanaNLP', sunbird: 'Sunbird AI', bhashini: 'Bhashini', intron: 'Intron', tilde: 'Tilde', reverie: 'Reverie', lesan: 'Lesan AI', mcgill: 'McGill NLP', aisingapore: 'AI Singapore', sea: 'Sea AI Lab'  })]
  .sort((a, b) => a[1].localeCompare(b[1], 'en', { sensitivity: 'base' })).concat([['open', 'Open source']]));
export const PROV_ALL = PROV;
export const PROV_ORDER = Object.keys(PROV);
// Provider highlight: dim every other provider's tiles (one rule per provider, so new providers just work)
document.head.insertAdjacentHTML('beforeend', `<style>${Object.keys(PROV).map(k =>
  `section.focus-${k} .tile[data-prov]:not([data-prov="${k}"]) { opacity: .3; }`).join('\n')}</style>`);
// what's open on a language page: kept while the page redraws, reset on another language
let provFocus = null, openFor = null;
const techOpen = new Set();  // the technologies whose services are shown
const dataOpen = new Set();  // the data measures whose parts are shown
let panelOpen = null;  // which of the Technology and Data tiles is open, if any (kept between languages)
export const ROLE_OF = Object.fromEntries(DATA.services.map(s => [s.id, s.role]));
const DEPTH_OF = Object.fromEntries(DATA.services.filter(s => s.depth).map(s => [s.id, s.depth]));
// A published quality measure that discounts a service where it's poor (services.csv: quality)
const QUALITY_OF = Object.fromEntries(DATA.services.filter(s => s.quality).map(s => [s.id, s]));
// Who measured each published quality figure, and on what (services.csv: quality_by, test_set, test_size, test_public)
const TEST_OF = Object.fromEntries(DATA.services.filter(s => s.test_set).map(s => [s.id, s]));
// Families (Glottolog): the groups above each language
const GN = DATA.gnodes;
export const famName = l => l._gp.length ? GN[l._gp[0]][1] : l.giso ? 'Isolate' : '';
export const branchName = l => l._gp.length > 1 ? GN[l._gp[l._gp.length - 1]][1] : '';
// Engineering flags: what makes building for a language cost more (ltdi.engineering)
// A flag its main script doesn't have names the scripts it comes from (Yoruba: "Written right to left in the Arabic script")
export const flagLabels = l => l._fx.map(f => {
  const text = (DATA.flags[f] || [, f])[1], has = sc => (DATA.script_flags[sc] || '').includes(f), from = l._sc.filter(has);
  if (!from.length || has(l._sc[0])) return text;
  const [, head, note] = text.match(/^(.*?)( \(.*\))?$/), names = from.map(sc => DATA.script_names[sc] || sc);
  return `${head} in the ${names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]} scripts` : `${names[0]} script`}${note || ''}`;
});
// A figure passes the planner's quality filter: all, on public test sets, or independent only
const qualityOK = (id, q) => { const t = TEST_OF[id]; if (!t) return false;
  return q === 'pub' ? t.test_public !== 'no' : q === 'ind' ? t.quality_by === 'independent' : true; };
// Readiness: for each technology, the ingredients a team would look for before building, and whether
// each is recorded here. o.com counts only commercially usable data and models; o.q is the quality filter.
const KB_ALL = ['kb_gboard', 'kb_apple', 'kb_swiftkey', 'kb_open_keyman', 'kb_open_xkb'];
const LLM_RESULTS = ['llm_global_mmlu_rel', 'llm_mmmlu_openai', 'llm_afrobench_gpt4o', 'llm_afrobench_gemini', 'llm_afrobench_tasks_gpt4o', 'llm_afrobench_tasks_gemini', 'llm_global_piqa', 'llm_mmlu_prox', 'llm_bouquet'];
// a dataset whose terms rule out a technology or that is unsuited to it (resources.csv not_for: Swivuriso's terms and
// YODAS2's YouTube audio, for text-to-speech)
export const notFor = (i, t) => ((RES[i] || {}).not_for || '').split(' ').includes(t);
export function readiness(l, t, o = { com: false, q: 'all' }) {
  const has = id => l._offers.has(id) && !(o.com && RES[id] && RES[id].commercial !== 'yes');  // commercially usable: marked yes, not "varies"
  const fl = k => (l.rk || '').includes(k), ww = l.ww || 0;
  const barred = Object.entries(l.sd || {}).reduce((n, [i, v]) => n + (notFor(i, t) && !(o.com && (RES[i] || {}).commercial !== 'yes') ? v : 0), 0);
  // the hours Plan's Ready to build asks for: 100 to train speech-to-text, 10 for a voice
  const need = t === 'speech_input' ? 100 : 10, hours = ((o.com ? l.shc : l.sh) || 0) - barred >= need, use = o.com ? 'commercially usable ' : 'open ';
  const asrModel = ['asr_open_whisper', 'asr_open_mms', 'asr_open_omnilingual', 'asr_open_seamless', 'asr_open_cohere'].some(has);
  const voice = ['tts_open_mms', 'tts_open_piper', 'tts_open_seamless', 'tts_open_cosyvoice'].some(has);
  const mtModel = ['mt_open_nllb', 'mt_open_madlad', 'mt_open_indictrans2', 'mt_open_seamless', 'mt_open_opusmt', 'mt_open_tartunlp', 'mt_open_mint', 'mt_open_apertium'].some(has);
  const llmResult = LLM_RESULTS.some(id => l._offers.has(id) && qualityOK(id, o.q));
  const unicode = ['Script encoded in Unicode', fl('u')], cldr = ['Locale data in CLDR', fl('l')], text1m = ok => ['1M+ words of web text' + ok, ww >= 1e6];
  const list = {
    speech_input: [[`100+ hours of ${use}speech data`, hours], ['Open speech-to-text model' + (o.com ? ' (commercial licence)' : ''), asrModel],
      ['Public test set (FLEURS or Common Voice)', fl('f') || fl('c')], text1m(' (for a language model)')],
    tts: [[`10+ hours of ${use}speech data`, hours], ['Open text-to-speech' + (o.com ? ' (commercial licence)' : ''), voice],
      ['Keyboard available', KB_ALL.some(id => l._offers.has(id))], text1m(' (for text normalisation)')],
    mt: [['100K+ English sentence pairs', (l.ps || 0) >= 1e5], ['FLORES+ evaluation set', fl('F')],
      ['Open translation model' + (o.com ? ' (commercial licence)' : ''), mtModel]],
    llm: [['100M+ words of web text', ww >= 1e8], ['Public benchmark', fl('b')], ['Published LLM benchmark result', llmResult]],
    keyboard: [unicode, ['Open keyboard layout (Keyman or XKB)', has('kb_open_keyman') || has('kb_open_xkb')], ['Spell-check dictionary or 1M+ words of text', has('proof_hunspell') || ww >= 1e6],
      ['Word-frequency list for predictions (Corpus Crawler)', fl('w')], cldr],
    interface: [unicode, cldr, ['Volunteer localisers (Firefox, LibreOffice, WordPress or MediaWiki)', ['ui_firefox', 'ui_libreoffice', 'ui_wordpress', 'ui_mediawiki'].some(id => l._offers.has(id))]],
    ocr: [unicode, ['Noto font', fl('n')], ['Open OCR model (Tesseract, EasyOCR or Surya)', ['ocr_open_tesseract', 'ocr_open_easyocr', 'ocr_open_surya'].some(has)], text1m(' (for training)')],
    proofing: [['Open spell checker (Hunspell or LanguageTool)', has('proof_hunspell') || has('proof_languagetool')], text1m(''),
      ['Word-frequency list (Corpus Crawler)', fl('w')], ['Universal Dependencies treebank', fl('d')]],
    assistant: [['Open speech-to-text model' + (o.com ? ' (commercial licence)' : ''), asrModel], ['Open text-to-speech' + (o.com ? ' (commercial licence)' : ''), voice],
      ['LLM benchmark result or AI app listing', llmResult || ['llm_app_gemini', 'llm_app_copilot', 'llm_app_chatgpt'].some(id => l._offers.has(id))]],
  }[t] || [];
  return { items: list.map(([label, ok]) => ({ label, ok: !!ok })), n: list.filter(x => x[1]).length, of: list.length };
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
  unicode: ICON('<path d="M3.5 18L8 6l4.5 12M5.2 14h5.6"/><circle cx="17" cy="15" r="3"/><path d="M20 12v6"/>'),
  locale: ICON('<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 9.5h17M8.5 3v4M15.5 3v4M7.5 13.5h2M11 13.5h2M14.5 13.5h2M7.5 16.5h2M11 16.5h2"/>'),
};
// A data tile's figure, its unit in full (21.3 hours, not 21.3 h)
// on a tile, under a label that says the rest ("Wikipedia active editors"): "220 editors", "1.0B pairs"
const tileValue = f => showValue(f).replace(/ h$/, ' hours').replace(/ active editors$/, ' editors').replace(/ sentence pairs$/, ' pairs');
// The linguistic documentation tiles' icons
const DOC_ICON = {
  grammar: ICON('<path d="M4 5.5C6.5 4 9.5 4 12 5.5v14c-2.5-1.5-5.5-1.5-8 0z"/><path d="M20 5.5C17.5 4 14.5 4 12 5.5v14c2.5-1.5 5.5-1.5 8 0z"/>'),
  words: ICON('<path d="M9 6.5h11M9 12h11M9 17.5h11"/><circle cx="5" cy="6.5" r="1"/><circle cx="5" cy="12" r="1"/><circle cx="5" cy="17.5" r="1"/>'),
  typology: ICON('<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.3 3.5 5.2 3.5 8.5s-1 6.2-3.5 8.5c-2.5-2.3-3.5-5.2-3.5-8.5s1-6.2 3.5-8.5z"/>'),
  grammar_features: ICON('<rect x="4" y="4" width="16" height="16" rx="1.5"/><path d="M4 9.3h16M4 14.7h16M9.3 4v16M14.7 4v16"/>'),
  sounds: ICON('<path d="M4 12h1.5M7.5 8v8M10.5 5v14M13.5 9v6M16.5 6.5v11M19.5 10.5v3"/>'),
  forms: ICON('<path d="M12 3.5l8 4.5-8 4.5-8-4.5z"/><path d="M4 12.5l8 4.5 8-4.5M4 16.5l8 4.5 8-4.5"/>'),
  archives: ICON('<rect x="3.5" y="4" width="17" height="4.5" rx="1"/><path d="M5 8.5V20h14V8.5M10 12h4"/>'),
};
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
  nonopen_speech: ICON('<rect x="5" y="11" width="14" height="9.5" rx="2"/><path d="M8 11V7.5a4 4 0 0 1 8 0V11"/>'),
  untranscribed_hours: ICON('<circle cx="7" cy="12" r="3.5"/><circle cx="17" cy="12" r="3.5"/><path d="M7 15.5h10"/>'),
};
function depthText(f, ind) {
  if (!f) return '';
  if (f.unit === '% WER') return f.value >= 100 ? 'No published error rate' : `${Math.round(f.value)}% word error rate`;
  if (f.unit === '% CER') return f.value >= 100 ? 'No published error rate' : `${Math.round(f.value)}% character error rate`;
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
// Benchmarks of some languages only (AfroBench: African languages; Global PIQA; BOUQuET) show a tile only where they have a result
const ONLY_IF_MEASURED = new Set(['llm_afrobench_gpt4o', 'llm_afrobench_gemini', 'llm_afrobench_tasks_gpt4o', 'llm_afrobench_tasks_gemini', 'llm_global_piqa', 'llm_bouquet']);
// Providers covering only some regions appear only where they offer the language: a row of 'not yet' tiles for every
// language would be noise
const LISTED_ONLY = new Set(Object.values(DATA.config.dimensions.tech.technologies).flatMap(t => t.listed_only || []));
const regionalOn = (t, facts) => (t.regional || []).filter(id => facts[id] && facts[id].value);
// Shorter names on the provider tiles, so each fits on one line (the provider is named above it)
const TILE_NAME = { tts_google: 'Cloud / Gemini API', va_gemini_live: 'Gemini Live', va_claude_voice: 'Voice mode', lid_azure: 'Azure Language', ocr_abbyy: 'FineReader',
  asr_open_cohere: 'Transcribe 2', bench_sunbird_speech: 'Sunbird benchmark' };
// and shorter kinds beneath them, for the same reason
const TILE_KIND = { mt_alibaba: 'Machine Translation', mt_open_mint: 'Open, hosted', mt_open_tartunlp: 'Open Uralic MT',
  llm_afrobench_tasks_gpt4o: 'AfroBench', llm_afrobench_tasks_gemini: 'AfroBench' };
// a service with more than one model: the kind of the one LTDI tested for the language
const MODEL_KIND = { 'qwen-mt-plus': 'Qwen-MT', 'alibaba-alimt-general': 'Machine Translation' };
// and shorter descriptions: no bracketed detail, benchmark year or long product name (all in the sources below)
const tileKind = k => k.replace(/ \(.*\)$/, '').replace(/, \d{4}$/, '').replace('Open model language list', 'Model language list')
  .replace('Live Translate and Interpreter', 'Live Translate').replace('AfroBench translation', 'AfroBench').replace('BOUQuET translation', 'BOUQuET');
// what an LLM benchmark tests, after the provider ("Google · Translation") or above the model with its best result
// ("Best at translation"); AfroBench's tasks: topics, reading, knowledge, maths, intent and news
const BENCH_TASK = { llm_global_piqa: 'Reasoning', llm_bouquet: 'Translation', llm_afrobench_gpt4o: 'Translation', llm_afrobench_gemini: 'Translation',
  llm_afrobench_tasks_gpt4o: 'Mixed tasks', llm_afrobench_tasks_gemini: 'Mixed tasks', llm_global_mmlu_rel: 'Knowledge', llm_mmmlu_openai: 'Knowledge', llm_mmlu_prox: 'Knowledge' };
// a benchmark whose tile shows another measure of it: translation into English, which the quality label is set by
const INTO_ENGLISH = { llm_bouquet: 'llm_bouquet_into_english' };
const modelOf = f => ((f.source || '').match(/^[^:]+: (.+) \(\d{4}\)$/) || [])[1];
const MODEL_PROV = [[/^Claude/, 'anthropic'], [/^Gemini/, 'google'], [/^GPT/, 'openai']];
// Global PIQA: a tile for each model's own result, with its provider
const piqaTiles = l => (l.pt.llm_global_piqa || []).map(([name, v, url, note]) => {
  const prov = MODEL_PROV.find(([re]) => re.test(name))[1];
  return [prov, `<a class="tile res" data-prov="${prov}" style="--p:var(--prov-${prov})" href="${safeUrl(viewUrl(url))}" target="_blank" rel="noopener">
    <div><span class="by">${esc(PROV_ALL[prov])} · ${BENCH_TASK.llm_global_piqa}</span><b>${esc(name)}</b><span class="res-l"><span class="res-v">${Math.round(v * 100)}%</span><small>${esc(note)}</small></span></div></a>`];
});
// the benchmarks' tiles, providers alphabetically, a best result across providers last
const benchTiles = (ids, l, tile) => ids.flatMap(id => id === 'llm_global_piqa' && l.pt.llm_global_piqa ? piqaTiles(l) : [[(SVC[id] || [])[2], tile(id)]])
  .map(([prov, html]) => [PROV_ORDER.indexOf(prov), html]).sort((a, b) => (a[0] < 0) - (b[0] < 0) || a[0] - b[0]).map(x => x[1]).join('');
function svcTile(id, facts, l, rated) {  // a language's own support only: a written standard's is on the standard's page
  const f = facts[INTO_ENGLISH[id]] || facts[id];
  let [name, kind, prov] = SVC[id] || [id, '', ''];
  const year = MEASURED_IDS.has(id) && kind.match(/, \d{4}$/);  // a benchmark's: its models are soon replaced
  if (TILE_NAME[id]) name = TILE_NAME[id];
  kind = (MODEL_KIND[(l.qm[id] || [])[7]] || TILE_KIND[id] || tileKind(kind)) + (year ? year[0] : '');
  // a benchmark's best result across several providers' models: the tile names the model ("Global PIQA: GPT-5.4 (2026)")
  const best = !prov && f && MEASURED_IDS.has(id) && modelOf(f);
  if (best) name = best;
  const pv = prov ? ` data-prov="${prov}" style="--p:var(--prov-${prov})"` : '';
  const task = BENCH_TASK[id];
  const by = prov ? `<span class="by">${esc(PROV_ALL[prov] || prov)}${task ? ` · ${task}` : ''}</span>` : best ? `<span class="by">${task ? `Best at ${task.toLowerCase()}` : 'Best result'}</span>` : '';
  if (!f) return `<div class="tile off"${pv}><span class="mark" aria-hidden="true">–</span><div>${by}<b>${esc(name)}</b><small>Not in ${esc(kind)}</small></div></div>`;
  const on = f.unit === 'bool' ? !!f.value : true;
  const lo = !on && LISTED_ONLY.has(id);  // an app's language setting: absence isn't a gap
  const measured = ['% of English', 'accuracy', 'chrF', 'chrF++', UNIT_MT].includes(f.unit);
  // figures, features and levels are in "Sources", not on the tile; hover still has the source
  const hover = [f.source, lo ? 'Not in the app\u2019s language setting. Because the assistant may still work in unlisted languages, this is left blank instead of marked as missing.' : ''].filter(Boolean).join('\n');
  const res = measured && on ? result(f) : '';
  // how good it is for the language, where the technology has labels: the label and the figure it's set by
  const m = l.qm[id];
  const q = !on ? '' : INTO_ENGLISH[id] && f.unit === UNIT_MT ? qualityMark(l.quality.llm) : rated ? m ? `${qualityMark(m[0])}<span>${esc(qualityFigure(m))}</span>` : qualityMark(rated === 'na' ? 'na' : 'none') : '';
  return `<a class="tile ${res ? 'res' : on ? 'on' : 'off'}"${pv} href="${safeUrl(viewUrl(f.url.split(' ')[0]))}" target="_blank" rel="noopener" title="${esc(hover)}">
    ${res ? '' : `<span class="mark" aria-hidden="true">${on ? '✓' : '–'}</span>`}
    <div>${by}<b>${esc(name)}</b>${res ? `<span class="res-l"><span class="res-v">${esc(res)}</span><small>${esc(kind)}</small></span>` : `<small>${lo ? 'Not in app settings' : esc(kind)}</small>`}${q ? `<span class="tq">${q}</span>` : ''}</div></a>`;
}

// A technology's services, in tile order: providers alphabetically (those covering some regions where they offer it), open source,
// and benchmarks (some only where they cover the language)
function techIds(t, tk, facts) {
  const ids = [...(t.consumer || []), ...regionalOn(t, facts), ...(t.open || []),
    ...Object.keys(t.measured || {}).filter(id => facts[id] || facts[INTO_ENGLISH[id]] || !ONLY_IF_MEASURED.has(id)),
    // benchmarks that are shown but not scored (measured by the makers): only where they cover the language
    ...DATA.services.filter(s => s.technology === tk && s.role === 'measured' && !(s.id in (t.measured || {})) && facts[s.id]).map(s => s.id)];
  const rank = id => { const i = PROV_ORDER.indexOf((SVC[id] || [])[2]); return i < 0 ? PROV_ORDER.length : i; };
  return [...new Set(ids)].sort((a, b) => rank(a) - rank(b));
}
// Locale data: CLDR's coverage level, a tile of its own since no service offers it
const CLDR_LEVEL = ['Not in CLDR', 'Basic coverage', 'Moderate coverage', 'Modern coverage'];
function localeTile(g) {
  if (!g) return `<div class="tile off"><span class="mark" aria-hidden="true">–</span><div><span class="by">Unicode CLDR</span><b>Locale data</b><small><span class="vis">Not in CLDR</span></small></div></div>`;
  const lv = Math.round(g.value);
  const below = !lv && /below basic/.test(g.note);
  return `<a class="tile ${lv ? 'on' : 'off'}" href="${safeUrl(viewUrl(g.url.split(' ')[0]))}" target="_blank" rel="noopener" title="${esc([g.source, g.note].filter(Boolean).join('\n'))}">
    <span class="mark" aria-hidden="true">${lv ? '✓' : '–'}</span>
    <div><span class="by">Unicode CLDR</span><b>Locale data</b><small>${lv ? 'Dates and numbers' : `<span class="vis">${below ? 'Below basic' : 'Not in CLDR'}</span>`}</small></div></a>`;
}
// SIL's locale data (SLDR), shown where it has the language
function sldrTile(g) {
  if (!g || !g.value) return '';
  return `<a class="tile on" href="${safeUrl(g.url)}" target="_blank" rel="noopener" title="${esc([g.source, g.note].filter(Boolean).join('\n'))}">
    <span class="mark" aria-hidden="true">✓</span>
    <div><span class="by">SIL SLDR</span><b>Locale data</b><small>Character set</small></div></a>`;
}
// Commercial use: what each open resource's licence permits (resources.csv: yes, no, varies)
// a small collection's hours, in minutes under one hour
const fmtMinutes = h => h >= 0.995 ? fmtHours(h) : `${Math.max(1, Math.round(h * 60))} min`;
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
    const f = facts[i], R = RES[i] || {}, u = viewUrl((f.url || '').split(' ')[0]), mk = SPEECH_MARK[f.method] || '';
    if (mk) used.add(mk);
    const name = u ? `<a href="${safeUrl(u)}" target="_blank" rel="noopener">${esc(R.name || f.source)}</a>` : esc(R.name || f.source);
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
const licNotes = (steward, task, where) => { const d = DIST[where] || (where === 'Language Data Trust' ? '' : where);  // the trust is the dataset's own name
 
  return [task && task[0].toUpperCase() + task.slice(1), steward && !/^(Linguistic Data Consortium|MDC Datasets)$/.test(steward) ? steward : '', d].filter(Boolean).join('; '); };
function speechDetail(l, facts) {
  const sets = speechSets(l, facts);
  const usable = l.sh && l.shc < l.sh
    ? `<p>${l.shc >= 0.05 ? `${fmtHours(l.shc)} of ${fmtHours(l.sh)} allow commercial use.` : `None of the ${fmtHours(l.sh)} allow commercial use.`}</p>` : '';
  const lic = l.licensed && l.licensed.length
    ? `<p class="prov-sub">Non-open data</p>${ptable(['Dataset', 'Hours', 'Access', 'Notes'], licensedShown(l.licensed).map(([name, steward, task, h, licence, paid, url, where]) =>
      `<tr><td><a href="${safeUrl(url)}" target="_blank" rel="noopener">${esc(name)}</a></td><td class="num">${h !== '' ? esc(fmtH(+h)) : ''}</td><td class="nw">${esc(licPrice(licence) || (paid === 'yes' ? 'For a fee' : 'Data licence'))}</td><td>${esc(licNotes(steward, task, where))}</td></tr>`), 'pt-speech')}${l.licensed.length > LICENSED_SHOWN ? `<p class="mkey"><span>And ${l.licensed.length - LICENSED_SHOWN} more in the database download</span></p>` : ''}` : '';
  if (!sets && !usable && !lic) return '';
  return `<div class="prov-speech"><h4>Speech data</h4>${usable}${sets}${lic}</div>`;  // its heading as the table's groups
}
// Notes in the sources tables, kept to what a reader wants: what it is, the figures that matter, the licence
const top3 = s => { const xs = s.split(', ').map(x => x.match(/^(.+) ([\d,]+)$/)).filter(Boolean); if (xs.length < 2) return s;
  const n = xs.length === 4 ? 0 : xs.length - 3; return xs.slice(0, n ? 3 : 4).map(m => `${m[1]} ${m[2]}`).join(', ') + (n > 0 ? ` and ${n} more` : ''); };
const NOTE_RULES = [
  // parallel text: the corpora, how much is web-mined, and the professionally translated pairs
  [/^(\d+ corpora)(?:; (\d+% web-mined))?(?:; [\d,]+ pairs listed)?(?:; checked web-mined [^;]*)?(?:; plus ([\d,]+) pairs professionally translated for Google's SMOL and GATITOS \([^)]*\))?((?:; plus \S+'s [\d,]+ pairs with [^;]+)*)(?:; OPUS codes .*)?$/,
    (_, c, w, p, o) => [c, w, p && `${p} pairs from SMOL and GATITOS`, o && `${o.split('; plus ').length - 1} more paired with other languages`].filter(Boolean).join('; ')],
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
  [/^(\w+)-choice .*?: (\d+% is chance)$/, '$1-choice; $2'],
  [/^Zero-shot Global-MMLU score as a percentage of the model's English score.*$/, 'Relative to its English score'],
  [/^Translation from English on FLORES-200 \(chrF, best of three prompts\): about 50 or more reads well, under 30 is often hard to use$/, '50+ reads well; under 30 is hard to use'],
  [/^Absolute accuracy$/, ''], [/^English: the original MMLU, which MMMLU translates$/, 'The original MMLU'],
  [/^Registered users with an edit in the last 30 days$/, 'Edited in the last 30 days'],
  [/^Train split, all scripts summed$/, 'All scripts'],
  [/^Train split, all scripts summed; (\d+%) of a sample of its text is in the language, so [\d,]+ of ([\d,]+) words are counted$/, 'All scripts; $1 of its $2 words are in the language'],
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
const DAY = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }), DAYS = {};
export const fmtDay = d => DAYS[d] ??= (() => { try { return DAY.format(new Date(d + 'T12:00:00')); } catch (e) { return d; } })();
// One row of the sources table: what, any figure or detail, its source(s), when retrieved, and notes
// a value drawn from several pages lists each: the source's name links the first, the others follow by address
// A source's link in a word or two: the row names the item and provider, so a service's page is just its
// Languages page unless it's something more particular; data sources keep their names
const SRC_LINK = { 'Apple iOS QuickType keyboard features': 'Features', 'Azure Translator language features': 'Features',
  'Azure speech-to-text features': 'Features', 'DeepL language features': 'Features', 'Google Cloud TTS voice types': 'Voice types',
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
  'LTDI evaluation': 'LTDI evaluation', 'Unicode CLDR': 'Coverage', 'SIL Locale Data Repository (SLDR)': 'Locale', 'MADLAD-400 (clean)': 'MADLAD-400', 'Universal Dependencies 2.19': 'Universal Dependencies',
  'Open speech datasets': 'Datasets', 'PanLex (2024-03-01 dump)': 'PanLex', 'Public benchmarks': 'Benchmarks',
  'Corpus Crawler word-frequency lists': 'Corpus Crawler', 'StatCounter Global Stats': 'StatCounter', 'Wikimedia pageviews': 'Pageviews' };
const srcText = (src, prov) => SRC_LINK[src] || (/^(?:Global PIQA|MMLU-ProX|AfroBench|BOUQuET|GigaSpeechBench): /.test(src) ? src.split(':')[0] : prov ? 'Languages' : src);
// a row's links, each address once: a source's first page under its short name, its others under their last part
const host = u => (u.match(/^https?:\/\/(?:www\.)?([^/]+)/) || [, u])[1];
const lastPart = u => { const p = (u.match(/\/([^/?#]+)\/?(?:[?#].*)?$/) || [, host(u)])[1]; return /^\d+$/.test(p) ? 'More' : p.length > 16 ? p.slice(0, 15) + '…' : p; };
const srcLinks = (fs, prov) => { const seen = new Set(), out = [];
  for (const f of fs) (f.url || '').split(' ').filter(Boolean).forEach((u, i) => { if (seen.has(u)) return; seen.add(u);
    out.push(`<a${i ? ' class="small"' : ''} href="${safeUrl(u)}" target="_blank" rel="noopener">${esc(!i ? srcText(f.source, prov) : host(u) !== host(out.first) ? host(u) : lastPart(u))}</a>`); if (!out.first) out.first = u; });
  return out.length ? out.join('<br>') : esc(srcText(fs[0].source, prov)); };
function provRow(label, f, o = {}) {
  const more = (o.extra || []).filter(g => g && g.source && g.source !== f.source);
  return `<tr><td><b>${esc(label.replace(/ \([^)]*\)/g, '').replace(' covering the language', '').replace('Datasets on the Hugging Face Hub', 'AI datasets'))}</b></td>
    <td>${srcLinks([f, ...more], o.prov)}</td><td class="nw">${esc(fmtDay(f.retrieved))}</td>${o.detailCol ? `<td class="det">${o.detail || ''}</td>` : ''}<td>${esc(brevity([...new Set((o.notes || [f.note]).filter(Boolean))].join(' ')))}</td></tr>`;
}
// Who measured a quality figure, as marks on it: * by its makers, † on test data that isn't public (a key under the table)
// a measured figure as the pages write it: "39.5% WER", "50.3 chrF++"
const UNIT_MT = 'chrF++ into English';
const qualityFigure = ([, v, unit]) => unit[0] === '%' ? `${v.toFixed(1)}${unit}` : `${v.toFixed(1)} chrF++`;
const MARKS = { own: '*', hidden: '\u2020' };
const marksOf = id => { const t = TEST_OF[id]; return t ? (t.quality_by === 'own' ? MARKS.own : '') + (t.test_public === 'no' ? MARKS.hidden : '') : ''; };
// A service's figures and details for its row: a measured result, its features or level, a quality figure
function svcFacts(id, facts, l) {
  const more = (SVC[id] || [])[3] && !((facts[id] || facts[INTO_ENGLISH[id]]).source || '').toLowerCase().includes(SVC[id][3]) ? SVC[id][3] : '';  // unless the source's title says it
  const f = facts[id] || facts[INTO_ENGLISH[id]], out = { detail: '', notes: [more ? more[0].toUpperCase() + more.slice(1) + '.' : '', f.note], extra: [] };
  const on = f.unit === 'bool' ? !!f.value : true;
  const parts = [];
  if (f.unit === '% of English') parts.push(`${Math.round(f.value)}% of English`);
  else if (f.unit === 'accuracy') parts.push(`${Math.round(f.value * 100)}% accuracy`);
  else if (f.unit === 'chrF' || f.unit === 'chrF++') parts.push(`${Math.round(f.value)} ${f.unit} from English`);
  const dp = on && DEPTH_OF[id] ? facts[DEPTH_OF[id]] : null;
  if (dp) { const t = depthText(dp, DEPTH_OF[id]); if (t) parts.push(t); out.notes.push(dp.note); out.extra.push(dp); }
  const into = facts[INTO_ENGLISH[id]];
  if (into) parts.push(`${Math.round(into.value)} chrF++ into English${modelOf(into) ? ` (${modelOf(into)})` : ''}`);
  const q = QUALITY_OF[id], qf = on && q ? facts[q.quality] : null;
  // LTDI's own evaluation (a published figure that counts in its place is the one below)
  const m = on && (l.qm[id] || [])[6] && !(qf && l.qm[id][6] === qf.url) ? l.qm[id] : null;
  if (m) {
    const [, v, unit, second, set, day, url] = m;
    const also = second == null ? '' : unit === UNIT_MT ? `, ${second.toFixed(1)} into ${l.name}` : Math.abs(v - second) >= 5 ? `, ${second.toFixed(1)}% ignoring tone and vowel marks` : '';
    parts.push(`${qualityFigure(m)}${unit === UNIT_MT ? ' into English' : ''}${also} (${set})`);
    out.extra.push({ source: 'LTDI evaluation', url, retrieved: day });
  }
  if (qf) {
    // word/character error rates as WER/CER (a key under the table)
    const fig = qf.unit === '% WER' ? depthText(qf, q.quality).replace('% word error rate', '% WER')
      : qf.unit === '% CER' ? depthText(qf, q.quality).replace('% character error rate', '% CER')
      : qf.unit === 'WER band' ? qf.note.replace(/, as .*/, '').replace(/^Word error rate /, 'WER ')
      : `${Math.round(qf.value)} ${qf.unit} from English`;
    parts.push(m && q.test_set ? `${fig} (${q.test_set.replace(/^the /, '')})` : fig);
    if (qf.unit !== 'WER band') { out.notes.push(qf.note); out.extra.push(qf); }  // a band: the service's own page, one link
  }
  const figure = ['% of English', 'accuracy', 'chrF', 'chrF++'].includes(f.unit) || (qf && !((qf.unit === '% WER' || qf.unit === '% CER') && qf.value >= 100));
  const t = TEST_OF[id];
  if (figure && t && t.test_public !== 'no') out.notes.push(`Test set: ${t.test_set.replace(/^the /, '')}${t.test_size ? ` (${t.test_size})` : ''}.`);
  const said = parts.join('; ').toLowerCase();
  out.notes = out.notes.filter(n => n && n.toLowerCase() !== said);  // a note that only repeats the detail
  out.detail = esc(parts.join('; ')) + (figure ? `<sup class="mk">${marksOf(id)}</sup>` : '');
  out.marks = figure ? marksOf(id) : '';
  return out;
}
const markKey = used => [used.includes(MARKS.own) ? `${MARKS.own} Provider-reported; shown for reference, not scored` : '',
  used.includes(MARKS.hidden) ? `${MARKS.hidden} Private test set; cannot be independently verified` : '',
  used.includes('W') ? 'WER = word error rate' : '',
  used.includes('C') ? 'CER = character error rate' : ''].filter(Boolean).map(t => `<span>${t}</span>`).join('');
// a disclosure triangle, drawn the same for every drop-down in the panels
// the drop-down arrow, as on the Tools and About menus: down when closed, up when open
export const CHEV = '<svg class="chev" viewBox="0 0 12 8" width="12" height="8" aria-hidden="true"><path d="m1 1.5 5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
export const TW = `<span class="tw">${CHEV}</span>`;
// Every source on the page in one table, at its foot: a group for each technology, then the data measures,
// so a name isn't repeated on every line; open speech in detail after it
// the sources tables' columns, the same in each so they line up
const PT_COLS = `<colgroup>${[20, 15, 11, 15, 39].map(w => `<col style="width:${w}%">`).join('')}</colgroup>`;
function sourcesPanel(l) {
  const facts = DATA.facts[l.code] || {};
  let body = '', marks = '';
  const head = cols => `<thead><tr>${cols.map(c => `<th scope="col">${c}</th>`).join('')}</tr></thead>`;
  const groups = [];
  {
    for (const [tk, t] of Object.entries(CFG.tech.technologies)) {
      const rows = [];
      if (t.indicator) {
        const f = facts[t.indicator];
        if (f) rows.push(provRow('Unicode CLDR', f, { detailCol: true, detail: esc(CLDR_LEVEL[Math.round(f.value)] || '') }));
        const g = t.also && facts[t.also.indicator];
        if (g && g.value) rows.push(provRow('SIL SLDR', g, { detailCol: true, detail: 'Character set' }));
      } else for (const id of techIds(t, tk, facts)) {
        const f = facts[id] || facts[INTO_ENGLISH[id]];
        if (!f) continue;
        const x = svcFacts(id, facts, l);
        marks += x.marks + (/WER/.test(x.detail) ? 'W' : '') + (/CER/.test(x.detail) ? 'C' : '');
        rows.push(provRow((SVC[id] || [])[0] || DATA.labels[id] || id, f, { detailCol: true, detail: x.detail, notes: x.notes, extra: x.extra, prov: (SVC[id] || [])[2] }));
      }
      if (rows.length) groups.push(`<tbody><tr class="pg"><th colspan="5" scope="rowgroup">${esc(t.label)}</th></tr>${rows.join('')}</tbody>`);
    }
  }
  {  // the data measures, each with its value as the detail
    const rows = [];
    const add = (label, id) => {
      if (facts[id]) rows.push(provRow(label, facts[id], { detailCol: true, detail: esc(id === 'untranscribed_hours' ? fmtMinutes(facts[id].value) : showValue(facts[id])) }));
    };
    for (const [ik, spec] of Object.entries(CFG.data.indicators)) {
      add(spec.label, ik);
      if (spec.narrowed_by) add(spec.label + ' · Bible-site share', spec.narrowed_by);
    }
    add('Untranscribed speech (not scored)', 'untranscribed_hours');
    add('Word-frequency list (not scored)', 'wordlist_corpuscrawler');
    if (rows.length) groups.push(`<tbody><tr class="pg"><th colspan="5" scope="rowgroup">${esc(CFG.data.label)}</th></tr>${rows.join('')}</tbody>`);
  }
  // after the speech data, the sources of the figures and the sentence at the top of the page, in the same columns
  const info = [['Online today', 'reach_voice_share'], ['Online in five years', 'reach_voice_share_5y'], ['iOS share of mobile', 'mobile_ios_share'],
    ['Wikipedia page views', 'wikipedia_pageviews']].filter(([, id]) => facts[id]).map(([label, id]) => provRow(label, facts[id], { detailCol: true,
      detail: esc(facts[id].unit === 'share' ? `${Math.round(facts[id].value * 100)}%` : big(facts[id].value)) }));
  // the speaker count: where it's from, and the date its source gives (LinguaMeta's: the sum of its figures by country)
  const ss = l.speakers_source && (l.speakers_source.by === 'LinguaMeta' ? { by: 'LinguaMeta', url: l.source,
    note: `Sum of country figures from ${l.speakers_source.from} (undated)` } : l.speakers_source);
  if (ss && l.speakers) info.unshift(`<tr><td><b>Speakers</b></td><td>${ss.url ? `<a href="${safeUrl(ss.url)}" target="_blank" rel="noopener">${esc(ss.by)}</a>` : esc(ss.by === 'Correction' ? 'Corrected' : ss.by)}</td>
    <td></td><td class="det">${esc(l.speakers.toLocaleString())}${ss.date ? ` (${esc(ss.date)})` : ''}</td><td>${esc(ss.note || '')}</td></tr>`);
  // where the facts at the top come from: countries, writing system, family and endangerment
  const GL = l.glottocode && `https://glottolog.org/resource/languoid/id/${encodeURIComponent(l.glottocode)}`;
  const FACT_SRC = { linguameta: ['LinguaMeta', l.source], glottolog: ['Glottolog 5.4', GL], correction: ['Corrected', ''],
    qq: ['QQ', 'https://github.com/WPoelman/qwanqwa'], sil: ['SIL WSTR', 'https://github.com/silnrsi/wstr'],
    review: ['Reviewed by LTDI', ''], member: ['Its most-spoken member', ''] };
  const srcCell = keys => keys.map(k => FACT_SRC[k]).filter(Boolean).map(([n, u]) => u ? `<a href="${safeUrl(u)}" target="_blank" rel="noopener">${esc(n)}</a>` : esc(n)).join(' · ');
  const factRow = (item, keys, detail) => keys.length ? `<tr><td><b>${item}</b></td><td>${srcCell(keys)}</td><td></td><td class="det">${esc(detail)}</td><td></td></tr>` : '';
  const fs = l.fact_sources || {}, end = endKey(l), nC = countryNames(l).length;
  const facts0 = [
    factRow('Countries', fs.countries || [], nC ? `${nC} ${nC === 1 ? 'country' : 'countries'}` : ''),
    factRow(wsLabel(l), l.script_names.length ? fs.scripts || [] : [], l.script_names.join(', ')),
    factRow('Family', famName(l) && GL ? ['glottolog'] : [], famName(l) || ''),
    factRow('Endangerment', l.endangerment_source && !['none', 'not_endangered'].includes(end) ? [l.endangerment_source] : [], END_LABEL[end] || '')].filter(Boolean);
  info.splice(ss && l.speakers ? 1 : 0, 0, ...facts0);
  if ((l.samples || []).some(sm => sm[7])) info.push(`<tr><td><b>Transliteration</b></td><td><a href="https://unicode-org.github.io/icu/userguide/transforms/general/" target="_blank" rel="noopener">ICU transforms</a></td>
    <td></td><td class="det"></td><td>${l.code === 'ko' ? 'Revised Romanization' : l.code === 'el' ? 'ELOT 743' : 'CLDR\u2019s romanisation rules'}</td></tr>`);
  for (const sm of l.samples || []) info.push(`<tr><td><b>Writing sample</b></td><td><a href="${sm[8] ? safeUrl(sm[4]) : `${UDHR}/blob/${UDHR_COMMIT}/data/udhr/udhr_${esc(sm[4])}.xml`}" target="_blank" rel="noopener">${esc(sm[8] || 'UDHR in XML')}</a></td>
    <td></td><td class="det">${esc(sm[9] ? (sm[8] === 'Wikipedia' ? 'Opening sentence' : 'Example sentence') : 'Article 1')}</td><td>${esc(sm[3])}</td></tr>`);
  if (l.hear && l.hear.mp3) info.push(`<tr><td><b>Recording</b></td><td><a href="${safeUrl(l.hear.page)}" target="_blank" rel="noopener">Wikimedia Commons</a></td>
    <td></td><td class="det">Article 1</td><td>${esc(l.hear.licence || '')}</td></tr>`);
  // the same columns as the table above, named for screen readers
  const infoTable = info.length ? `<div class="prov-speech"><h4>Language information</h4><div class="ptable"><table class="pt-main">${PT_COLS}${head(['Item', 'Source', 'Retrieved', 'Detail', 'Notes']).replace('<thead>', '<thead class="sr">')}<tbody>${info.join('')}</tbody></table></div></div>` : '';
  if (groups.length) body = `<div class="ptable"><table class="pt-main">${PT_COLS}${head(['Item', 'Source', 'Retrieved', 'Detail', 'Notes'])}${groups.join('')}</table></div>${marks ? `<p class="mkey">${markKey(marks)}</p>` : ''}`;
  const speech = speechDetail(l, facts);
  if (!body && !speech && !infoTable) return '';
  return `<section class="srcpanel"><details class="prov"><summary>${TW}<span class="dd-title">Sources</span></summary>${body}${speech}${infoTable}${dataLinks(l.code)}</details></section>`;
}
// A panel's tiles, all shown: the panel itself is what opens; extra (the data panel's documentation) after them
function tileRows(tiles, cls = 'dgrid', extra = '') {
  return `<div class="${cls}">${tiles.join('')}</div>${extra}`;
}
// What a data measure is made of, as tiles linking to each part's source: the corpora, treebanks and web crawls its
// collector records (l.pt), the speech datasets, the benchmarks, and for the dictionary, PanLex's word list, Kaikki
// (English Wiktionary's entries for the language) and the Wiktionary written in it (neither scored). Nothing where there's only the one source the tile names.
// Where a tile links: a page where the data, list or results can be seen or downloaded, in place of the file or API
// answer a figure was read from (Sources, further down the page, keeps that). Documentation read as Markdown links
// to its web page; a file in a repository to GitHub's view of it; OPUS's API to its search for the language pair
const VIEW = [
  [/^https:\/\/opus\.nlpl\.eu\/opusapi\/?\?source=([^&]+)&target=([^&]+).*$/, 'https://opus.nlpl.eu/corpora-search/$1&$2'],
  [/^https:\/\/raw\.githubusercontent\.com\/huggingface\/fineweb-2\/.*$/, 'https://huggingface.co/datasets/HuggingFaceFW/fineweb-2'],
  [/^https:\/\/raw\.githubusercontent\.com\/common-voice\/cv-dataset\/.*$/, 'https://commonvoice.mozilla.org/en/datasets'],
  [/^https:\/\/raw\.githubusercontent\.com\/facebookresearch\/belebele\/.*$/, 'https://huggingface.co/datasets/facebook/belebele'],
  [/^https:\/\/raw\.githubusercontent\.com\/DeepLcom\/api-docs\/.*$/, 'https://developers.deepl.com/docs/getting-started/supported-languages'],
  [/^https:\/\/raw\.githubusercontent\.com\/unicode-org\/cldr-json\/.*coverageLevels\.json$/, 'https://www.unicode.org/cldr/charts/latest/supplemental/locale_coverage.html'],
  [/^https:\/\/raw\.githubusercontent\.com\/JaidedAI\/EasyOCR\/.*$/, 'https://www.jaided.ai/easyocr/'],
  [/^https:\/\/github\.com\/McGill-NLP\/AfroBench\/.*$/, 'https://mcgill-nlp.github.io/AfroBench/'],
  [/^https:\/\/api\.tartunlp\.ai\/.*$/, 'https://translate.ut.ee/'],
  [/^https:\/\/api\.wordpress\.org\/translations\/.*$/, 'https://translate.wordpress.org/'],
  [/^https:\/\/cxserver\.wikimedia\.org\/v2\/list\/mt$/, 'https://www.mediawiki.org/wiki/MinT'],
  [/^https:\/\/apertium\.org\/apy\/.*$/, 'https://www.apertium.org/'],
  [/^https:\/\/raw\.githubusercontent\.com\/([^/]+)\/([^/]+)\/([^/]+)\/(.+)$/, 'https://github.com/$1/$2/blob/$3/$4'],
  [/^(https:\/\/gitlab\.[^/]+\/.+?)\/-\/raw\/(.+)$/, '$1/-/blob/$2'],
  [/^(https:\/\/huggingface\.co\/(?:datasets\/|spaces\/)?[^/]+\/[^/]+)\/(?:(?:raw|resolve)\/.*|(?:tree|blob)\/[0-9a-f]{40}(?:\/.*)?)$/, '$1'],
  [/^(https:\/\/[^/]+\/.+)\.md\.txt$/, '$1'],
  [/^(https:\/\/docs\.aws\.amazon\.com\/.+)\.md$/, '$1.html'],
  [/^(https:\/\/(?!github\.com|gitlab\.)[^/]+\/.+)\.md$/, '$1'],
];
const viewUrl = u => { for (const [re, to] of VIEW) if (re.test(u || '')) return u.replace(re, to); return u || ''; };
// benchmarks recorded without a page of their own, and the open speech total (counted from the Index's list), link to
// where the data is
const VIEW_BY = { bench_flores_plus: 'https://huggingface.co/datasets/openlanguagedata/flores_plus', bench_belebele: 'https://huggingface.co/datasets/facebook/belebele',
  bench_fleurs: 'https://huggingface.co/datasets/google/fleurs' };
const tileUrl = (ik, f, code) => ik === 'open_speech_hours'
  ? `https://huggingface.co/datasets?language=language:${encodeURIComponent(code)}&task_categories=task_categories:automatic-speech-recognition`
  : viewUrl((f.url || '').split(' ')[0]) || VIEW_BY[ik] || '';
// a part's name without what its note already says ("Bloom Library (SIL; non-commercial)" -> "Bloom Library")
const PART_NAME = { 'Common Voice Spontaneous Speech': 'CV Spontaneous', 'Sunbird Speech Benchmark': 'Sunbird benchmark', 'MADLAD-400 (clean)': 'MADLAD-400' };
const partName = n => PART_NAME[n] || n.replace(/ \(.*\)$/, '');
const partTile = (name, value, url, note) => (url = viewUrl(url), `<${url ? `a href="${safeUrl(url)}" target="_blank" rel="noopener"` : 'div'} class="tile on part">
    <div><b>${esc(partName(name))}</b><small>${esc([value, note].filter(Boolean).join(' · '))}</small></div></${url ? 'a' : 'div'}>`);
const UNIT_WORD = { words: 'words', 'sentence pairs': 'pairs' };
// a collector's note on a part, in a word or two ("Web-mined; 94% in the language" -> "Web-mined")
const PART_NOTE = n => (n || '').replace(/;.*$/, '').replace('Professionally translated', 'Professional');
const USE = { yes: 'Commercial use', no: 'Non-commercial', varies: 'Licences vary' };
function measureParts(l, ik, facts) {
  const f = facts[ik];
  if (ik === 'lexicon_panlex') {  // PanLex, and Wiktionary's entries for the language and the edition written in it
    const ew = (l.doc || {}).wiktionary, w = facts.wiktionary_entries;
    const more = [...(ew ? [partTile('Kaikki', `${big(ew[1])} senses`, `https://kaikki.org/dictionary/${encodeURIComponent(ew[0])}/index.html`, 'Not scored')] : []),
      ...(w && w.value ? [partTile(`${l.name} Wiktionary`, `${big(w.value)} entries`, w.url, 'Not scored')] : [])];
    return more.length ? [...(f && f.value ? [partTile('PanLex', `${big(f.value)} ${f.unit}`, f.url.split(' ')[0], 'Word list')] : []), ...more] : [];
  }
  if (!f || !f.value) return [];
  const pt = (l.pt || {})[ik] || [];
  if (ik === 'web_text_words' && pt.length > 1) {  // the largest is the one counted
    const top = Math.max(...pt.map(p => p[1] || 0));
    return pt.map(([name, v, url]) => partTile(name, `${big(v)} words`, url, v === top ? 'Counted' : 'Smaller'));
  }
  if (pt.length && ik !== 'web_text_words') return pt.map(([name, v, url, note]) => partTile(name, v == null ? '' : `${big(v)} ${UNIT_WORD[f.unit] || f.unit}`, url, PART_NOTE(note)));
  if (ik === 'open_speech_hours') return Object.entries(l.sd || {}).filter(([i, h]) => facts[i] && h).sort((a, b) => b[1] - a[1])
    .map(([i, h]) => partTile((RES[i] || {}).name || facts[i].source, h >= 1000 ? `${big(h)} hours` : fmtHours(h), (facts[i].url || '').split(' ')[0], USE[(RES[i] || {}).commercial] || ''));
  if (ik === 'eval_benchmarks') return Object.entries(facts).filter(([i, x]) => i.startsWith('bench_') && x.value)
    .sort((a, b) => a[1].source.localeCompare(b[1].source)).map(([i, x]) => partTile(x.source, '', (x.url || '').split(' ')[0] || VIEW_BY[i] || '', ''));
  return [];
}
// the data tiles' order: the five headline measures first
const DATA_FIRST = ['web_text_words', 'parallel_sentences', 'wikipedia_articles', 'open_speech_hours', 'lexicon_panlex'];
// A technology tile's one line: how many of the worldwide services tracked offer the language, as the opportunity
// cards count them, and whether services covering some regions do; failing that, an open model; or what CLDR and
// Shorter names on the technology tiles, so each fits on one line beside its score
const STATE = { full: 'Offered', part: 'Offered', open: 'Open source only' };
const segIcon = (icon, says) => `<span class="pv-i sg-i">${icon || ''}<span class="sr">${says}</span></span>`;
const stateIcon = (l, tk) => segIcon(TICON[tk], techState(l, tk) === 'seen' ? 'Works in tests, not listed' : STATE[l.levels[tk]] || 'None found');
const TECH_TILE = { ocr: 'OCR', proofing: 'Spelling', langid: 'Language ID', interface: 'Interface', llm: 'Language models', assistant: 'Voice assistants' };
// The technology panel in its two groups (methodology.toml), each named by its band beside it: from the weighted
// mean of its technologies, and for Foundations, Unicode and fonts too (half for the script's encoding, half for a
// Noto font, at unicode_weight), which has a figure and bar like the others but isn't in the technology score
const groupScore = (d, g, uv) => {
  const ts = Object.entries(CFG.tech.technologies).filter(([tk, t]) => (t.group || 'capabilities') === g && d.indicators[tk] != null)
    .map(([tk, t]) => [d.indicators[tk], t.weight]);
  // a script's encoding and font come with the script, not from work on the language: they count once a scored foundation has something
  if (g === 'foundations') { if (!ts.some(([v]) => v > 0)) return 0; ts.push([uv, CFG.tech.unicode_weight]); }
  const w = ts.reduce((n, [, x]) => n + x, 0);
  return w ? ts.reduce((n, [v, x]) => n + v * x, 0) / w : null;
};
const groupBand = v => v > 0 ? CFG.tech.group_bands.find(([, min]) => v >= min)[0] : 'None';
// Unicode and fonts: whether the language's main script is encoded, and a Noto font displays it
function unicodeTile(f) {
  const on = !!(f && f.value);
  return `<${on ? `a href="${safeUrl(viewUrl(f.url.split(' ')[0]))}" target="_blank" rel="noopener"` : 'div'} class="tile ${on ? 'on' : 'off'}"${f ? ` title="${esc([f.source, f.note].filter(Boolean).join('\n'))}"` : ''}>
    <span class="mark" aria-hidden="true">${on ? '✓' : '–'}</span>
    <div><span class="by">Unicode</span><b>Script encoding</b><small>${on ? 'Encoded' : '<span class="vis">Not encoded</span>'}</small></div></${on ? 'a' : 'div'}>`;
}
function notoTile(f) {
  const on = !!(f && f.value);
  return `<${on ? `a href="${safeUrl(viewUrl(f.url.split(' ')[0]))}" target="_blank" rel="noopener"` : 'div'} class="tile ${on ? 'on' : 'off'}"${f ? ` title="${esc([f.source, f.note].filter(Boolean).join('\n'))}"` : ''}>
    <span class="mark" aria-hidden="true">${on ? '✓' : '–'}</span>
    <div><span class="by">Google Noto</span><b>Font</b><small>${on ? esc((f.note || '').replace(/^Displayed with /, '') || 'Noto font') : '<span class="vis">No Noto font</span>'}</small></div></${on ? 'a' : 'div'}>`;
}
function techStatus(l, tk, t, facts) {
  const on = id => { const f = facts[id]; return !!f && (f.unit === 'bool' ? !!f.value : true); };
  if (t.indicator) {  // locale data: CLDR's coverage level, or SIL's locale data where CLDR has none
    const f = facts[t.indicator], lv = f ? Math.round(f.value) : 0;
    return !lv && t.also && on(t.also.indicator) ? "In SIL's locale data" : CLDR_LEVEL[lv];
  }
  if (t.any_tool) return [...(t.consumer || []), ...(t.open || []), ...(t.regional || [])].some(on) ? 'Recognised' : 'Not recognised';
  if (techState(l, tk) === 'seen') return 'Works in tests, not listed';
  // of the companies' services tracked worldwide; regional services, each tracked only where it's offered,
  // and open models and tools are added on
  const all = t.consumer || [], n = all.filter(on).length, reg = (t.regional || []).some(on), open = (t.open || []).some(on);
  if (n) return `${n}/${all.length} services${reg ? ' + regional' : ''}${open ? ' + open source' : ''}`;
  return reg ? `Regional${open ? ' + open source' : ' services only'}` : open ? 'Open source only' : 'None found';
}
// A technology tile's second line: what's offered, with its quality label at the end where it has one. The line is
// always one high: what doesn't fit beside the label ("+ open source", "+ regional", then "services") is left off
const statusLine = (status, more, q) => {
  if (!q && !more && !status.includes(' + ')) return `<small>${esc(status)}</small>`;
  const [, n, unit, rest] = status.match(/^(\d+\/\d+)( services)(.*)$/) || status.match(/^(Works in tests)(, not listed)()$/) || status.match(/^(Regional)()( .*)$/) || [, status, '', ''], add = rest.split(/(?= \+ )/);
  const small = `<small class="fit">${[n, unit, ...add, more].filter(Boolean).map(x => `<span>${esc(x)}</span>`).join('')}</small>`;
  return q ? `<span class="dt-q">${small}${qualityMark(q)}</span>` : small;
};
// Technology, Data and Opportunities: three tiles side by side: each a ring round its score or count. The tiles never move: a click opens one's panel under the row (on phones,
// under the tile), in place of any other that's open, and a second click closes it
const panelFace = (key, title, under) => `<button type="button" class="lp-face" aria-expanded="${panelOpen === key}" aria-controls="lp-${key}">
    <span class="lp-top"><span class="lp-t">${CHEV}${esc(title)}</span></span>${under}</button>`;
const panelFull = (key, title, body) => `<div class="lp-full" id="lp-${key}"${panelOpen === key ? '' : ' hidden'}>
    <h3 class="sr">${esc(title)}</h3>${body}</div>`;
const openClass = key => (panelOpen === key ? ' open' : '');
// A dimension's tile: a ring round its score, with an equal segment for each technology or measure, filled outwards by its
// score, by area. Technology's segments are coloured by tested quality. The
// names sit around the ring, each on its own side, on two lines where one would run out of room, moved apart where two would touch
const RING_NAME = { keyboard: 'Keyboards', interface: 'Interface', locale: 'Locale data', langid: 'Language ID', llm: 'Language models', mt: 'Translation',
  speech_input: 'Speech-to-text', tts: 'Text-to-speech', assistant: 'Voice assistants', proofing: 'Spelling', ocr: 'OCR',
  web_text_words: 'Web text', parallel_sentences: 'Parallel text', ud_treebank_words: 'Annotated text', wikipedia_articles: 'Wikipedia articles',
  wikipedia_active_editors: 'Wikipedia editors', open_speech_hours: 'Speech data', lexicon_panlex: 'Dictionaries', hf_datasets: 'AI datasets', eval_benchmarks: 'Benchmarks' };
const RING = { w: 316, h: 214, r: 80, hole: 37, line: 15, gap: 0.05, letter: 6.7 };  // letter: a name's average letter, in width
const twoLines = name => { const at = name.includes(' ') ? name.indexOf(' ') : name.indexOf('-', name.indexOf('-') + 1); return at < 0 ? [name] : [name.slice(0, at + 1).trim(), name.slice(at + 1)]; };
function ring(figure, segments) {  // [name around it, filled 0-1, class, what it says on hover and to a screen reader]
  const { w, h, r, hole, line, gap, letter } = RING, cx = w / 2, cy = h / 2, n = segments.length;
  const turn = 2 * Math.PI / n - gap;
  const at = (a, d) => `${(cx + d * Math.sin(a)).toFixed(1)} ${(cy - d * Math.cos(a)).toFixed(1)}`;
  let a = gap / 2;
  // how far from the centre a name starts: just clear of the ring at its height (hh: half the name's own), and no nearer than its segment's middle
  const start = (y, hh, mid) => { const dy = Math.max(0, Math.abs(y - cy) - hh), out = r + 7; return Math.max(dy < out ? Math.sqrt(out * out - dy * dy) : 0, out * Math.abs(Math.sin(mid))); };
  const parts = segments.map(([name, fill, cls, says]) => {
    const from = a, to = a + turn, mid = (from + to) / 2, big = to - from > Math.PI ? 1 : 0;
    a = to + gap;
    const shape = d => `M${at(from, hole)}L${at(from, d)}A${d.toFixed(1)} ${d.toFixed(1)} 0 ${big} 1 ${at(to, d)}L${at(to, hole)}A${hole} ${hole} 0 ${big} 0 ${at(from, hole)}Z`;
    const y = cy - (r + 9 + 6 * Math.cos(mid) ** 2) * Math.cos(mid), foot = Math.abs(Math.sin(mid)) < 0.01;
    const lines = foot || name.length * letter <= w / 2 - start(y, 4, mid) ? [name] : twoLines(name);
    return { lines, foot, mid, cls, says, shape, d: fill ? Math.sqrt(hole * hole + fill * (r * r - hole * hole)) : 0, right: Math.sin(mid) >= 0, y, hh: lines.length * line / 2 };
  });
  // names down each side (one centred at the foot is on both) keep clear of each other, within the drawing
  for (const right of [true, false]) {
    const side = parts.filter(p => p.foot || p.right === right).sort((a, b) => a.y - b.y);
    side.forEach((p, i) => { p.y = Math.max(p.y, i ? side[i - 1].y + side[i - 1].hh + p.hh : p.hh); });
    side.reverse().forEach((p, i) => { p.y = Math.min(p.y, i ? side[i - 1].y - side[i - 1].hh - p.hh : h - p.hh); });
  }
  // each name's baseline is set a little under its middle: Safari has no dominant-baseline on a line within a text
  if (!n) return `<svg class="ring" viewBox="0 0 ${w} ${h}" aria-hidden="true"><text class="nil" x="${cx}" y="${cy}" text-anchor="middle">None listed</text></svg><span class="sr">None listed</span>`;
  return `<svg class="ring" viewBox="0 0 ${w} ${h}" aria-hidden="true">${parts.map(p => {
    const x = (cx + (p.foot ? 0 : (p.right ? 1 : -1) * start(p.y, p.hh - 3, p.mid))).toFixed(1);
    return `<g><title>${esc(p.says)}</title><path class="rg-bg" d="${p.shape(r)}"/>${p.d ? `<path class="rg-on ${p.cls || ''}" d="${p.shape(p.d)}"/>` : ''}
      <text${p.foot ? ' text-anchor="middle"' : p.right ? '' : ' text-anchor="end"'}${p.d ? '' : ' class="nil"'}>${p.lines.map((t, i) => `<tspan x="${x}" y="${(p.y + (i - (p.lines.length - 1) / 2) * line + 4.7).toFixed(1)}">${esc(t)}</tspan>`).join('')}</text></g>`; }).join('')}<text class="rg-v" x="${cx}" y="${cy + 10}" text-anchor="middle">${figure}</text></svg>
    <span class="sr">${figure}. ${esc(parts.map(p => p.says).join('; '))}</span>`;
}
const scored = (label, score, q) => `${label}: ${score == null ? '–' : score.toFixed(2)}${q ? `, ${q}` : ''}`;
const ringTechs = () => TECH_GROUPS.flatMap(([g]) => Object.entries(CFG.tech.technologies).filter(([, t]) => (t.group || 'capabilities') === g));
const techRing = (l, d) => ring(d.score.toFixed(2), ringTechs().map(([tk, t]) => { const v = d.indicators[tk], c = techColour(l, tk);
  return [RING_NAME[tk] || t.label, v, `sg-${c}`, scored(t.label, v, l.quality[tk] === 'na' ? 'quality not applicable' : ['good', 'fair', 'low'].includes(c) ? `${c} quality` : '')]; }));
// the data measures in the order both the ring and the panel show them
const dataMeasures = () => { const rank = k => { const i = DATA_FIRST.indexOf(k); return i < 0 ? DATA_FIRST.length : i; };
  return Object.entries(CFG.data.indicators).sort(([a], [b]) => rank(a) - rank(b)); };
const dataRing = d => ring(d.score.toFixed(2), dataMeasures().map(([ik, spec]) => { const v = d.indicators[ik], label = measureName(ik, spec);
  return [RING_NAME[ik] || label, v, '', scored(label, v)]; }));
// Opportunities: a box for each effort the language has any of, the larger the more it's estimated to take, with its
// opportunities' names inside, each in a size by its own. The fewer and easier they are, the less of the tile they fill
const EFFORT = { S: 'Small', M: 'Medium', L: 'Large', XL: 'Very large' };
const OPP_DATA = { document: 'Documentation', 'text-collect': 'Text data', 'wiki-community': 'Wikipedia', 'asr-collect': 'Speech data' };
const oppName = o => OPP_DATA[o.key] || (o.key === 'llm-apps' ? 'LLM apps' : RING_NAME[o.technology]) || o.short;
// a name's width in a font, measured
const pen = document.createElement('canvas').getContext('2d');
const wide = (font, t) => { pen.font = font; return pen.measureText(t).width; };
const fontOf = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
// the boxes' room: a tile's width, or on a tablet, where the tile is as wide as the page, the whole of it
const WIDE_TILE = matchMedia('(min-width: 641px) and (max-width: 960px)');
const boxesRoom = () => (WIDE_TILE.matches ? { w: 640, h: 180 } : { w: RING.w, h: 222 });
const oppSvg = body => { const { w, h } = boxesRoom();
  return `<svg class="ring opw" viewBox="0 0 ${w} ${h}" role="group" aria-label="Opportunities">${body || `<text class="nil" x="${w / 2}" y="${h / 2}" text-anchor="middle">None listed</text>`}</svg>`; };
// a name's size, from the least to the most work within its effort (ltdi.opportunities: _work)
const NAME_PX = { S: [12, 14], M: [15, 19], L: [20, 26.5], XL: [28, 34] }, NAME_MIN = { S: 12, M: 13, L: 15, XL: 18 }, BOX_GAP = 4, BOX_PAD = 9, BOX_TOP = 7, BOX_UNDER = 20, BOX_CORNER = 19, BOX_LINE = 1.13, ROW_LEAST = 18;
const rowHigh = (row, k) => Math.max(ROW_LEAST, row.px * k * BOX_LINE);  // room enough to tap
const SIZE_ORDER = ['XL', 'L', 'M', 'S'];
const namePx = o => { const [lo, hi] = NAME_PX[o.size], at = ((o.work || 0) % 1 - 0.3) / 0.5; return lo + (hi - lo) * Math.min(1, Math.max(0, at)); };
// the ways a box's names can go in rows, the most work first, a row with room to spare taking the next that fits it: one
// for each width, with the first row shorter by a little or a lot, as it leaves the corner to the box's letters
function rowSets(names) {
  const sets = new Map(), least = Math.max(...names.map(n => n.tw)), most = names.reduce((w, n) => w + n.tw + n.px * 0.75, 0);
  for (const short of [0, 15, 24, 40]) for (let i = 0; i <= 16; i++) {
    const room = least + (most - least) * i / 16, left = [...names], rows = [];
    while (left.length) {
      const row = [], at = rows.length ? room : Math.max(room - short, 0);
      let x = 0, w = 0;
      for (let j; (j = left.findIndex(n => x + n.tw <= at)) >= 0;) { const [n] = left.splice(j, 1); row.push({ ...n, x }); w = x + n.tw; x = w + n.px * 0.75; }
      if (!row.length) { const n = left.shift(); row.push({ ...n, x: 0 }); w = n.tw; }
      rows.push({ names: row, w, px: Math.max(...row.map(n => n.px)) });
    }
    sets.set(rows.map(r => r.names.map(n => n.t)).join('/'), rows);
  }
  return [...sets.values()];
}
// how much larger or smaller than its own size a set of rows can be in a box
function rowsScale(rows, w, h, top) {
  const room = w - 2 * BOX_PAD, deep = h - top - 7;
  let k = 2.2, px = 0;
  rows.forEach((r, i) => { k = Math.min(k, (i || top === BOX_UNDER ? room : room - BOX_CORNER) / r.w); px += r.px; });
  k = Math.min(k, deep / (px * BOX_LINE));
  for (let least = 0, more = true; more && k > 0;) {  // rows at their least height leave less to the rest
    const low = rows.filter(r => r.px * k * BOX_LINE < ROW_LEAST);
    more = low.length > least; least = low.length;
    if (!more) break;
    const rest = rows.reduce((n, r) => n + (low.includes(r) ? 0 : r.px), 0);
    if (rest) k = Math.min(k, (deep - ROW_LEAST * least) / (rest * BOX_LINE)); else if (ROW_LEAST * least > deep) return 0;
  }
  return Math.max(0, k);
}
// how large a box's names can be, and how they're set: the first row beside the box's letters, or under them where that's
// larger; and turned to read down the box, in one column, as a tall one's are where that fills it better
function boxScale(b) {
  const best = (w, h, top, sets) => sets.reduce((m, rows) => { const k = rowsScale(rows, w, h, top); return k > m.k ? { k, rows, top } : m; }, { k: 0 });
  const set = (w, h, sets) => ({ beside: best(w, h, BOX_TOP, sets), under: best(w, h, BOX_UNDER, sets) }), scale = o => Math.max(o.beside.k, o.under.k);
  const flat = set(b.w, b.h, b.sets), line = b.sets.filter(rows => rows.length === 1), down = b.h > b.w * 1.25 && line.length ? set(b.h, b.w, line) : null;
  b.down = !!down && scale(down) > scale(flat) * 1.05;
  b.ways = b.down ? down : flat;
  return scale(b.ways);
}
// a box's rows at a scale, and the space they leave, if they fit
function boxRows(b, k) {
  const way = b.ways.beside.k >= k ? b.ways.beside : b.ways.under;
  return way.k ? { rows: way.rows, top: way.top, spare: (b.down ? b.w : b.h) - way.top - 7 - way.rows.reduce((n, r) => n + rowHigh(r, k), 0) } : {};
}
// boxes set in a rectangle, by cutting it in two, and each part again, in proportion to what goes in them
function cutUp(tree, x, y, w, h, seams) {
  if (tree.box) return [Object.assign(tree.box, { x, y, w, h })];
  const area = t => (t.box ? t.box.area : area(t.one) + area(t.two)), across = tree.across, side = (across ? w : h) - BOX_GAP;
  const cut = side * area(tree.one) / area(tree), rest = side - cut;
  seams.push([across, (across ? x : y) + cut]);
  return across ? [...cutUp(tree.one, x, y, cut, h, seams), ...cutUp(tree.two, x + cut + BOX_GAP, y, rest, h, seams)]
    : [...cutUp(tree.one, x, y, w, cut, seams), ...cutUp(tree.two, x, y + cut + BOX_GAP, w, rest, seams)];
}
// Many ways to cut it up are tried, each then adjusted until every box fits its names as closely as the next, and the best
// kept: the least empty space, no slivers, and no plain stack, nor cuts in line with each other, as a grid's are. Chance comes from the
// language's code, so a page always has the same arrangement
function oppFace(os, code) {
  if (!os.length) return oppSvg('');
  const { w: W, h: H } = boxesRoom(), flat = W > 2 * H, font = `700 semi-condensed 100px ${fontOf('--font-display')}`;
  let seed = [...code].reduce((n, c) => Math.imul(n ^ c.charCodeAt(0), 16777619), 2166136261) >>> 0;
  const rnd = () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const sizes = ['S', 'M', 'L', 'XL'].map(size => ({ size, names: os.filter(o => o.size === size).map(o => { const px = namePx(o), t = oppName(o); return { o, t, px, tw: wide(font, t) * px / 100 }; }).sort((a, b) => b.px - a.px) })).filter(b => b.names.length).map(b => ({ ...b, sets: rowSets(b.names) }));
  const need = b => 1.25 * b.names.reduce((n, { tw, px }) => n + (tw + px * 0.75) * px * BOX_LINE, 0) + 1500;
  const grow = boxes => { if (boxes.length === 1) return { box: boxes[0] }; const n = 1 + Math.floor(rnd() * (boxes.length - 1)); return { across: rnd() < 0.5, one: grow(boxes.slice(0, n)), two: grow(boxes.slice(n)) }; };
  let best = null;
  for (let i = 0; i < 120; i++) {
    const boxes = sizes.map(b => ({ ...b, area: need(b) })), tree = grow(boxes.map(b => [rnd(), b]).sort((a, b) => a[0] - b[0]).map(([, b]) => b)), shape = boxes.length > 1 ? (flat ? 2.2 + rnd() * 2.4 : 1.15 + rnd() * 1.3) : 2 + rnd() * 3.5;
    const chance = rnd() * 0.25;
    let total = boxes.reduce((n, b) => n + b.area, 0);
    for (let turn = 0; turn < 10; turn++) {
      total = Math.min(total, W * H);
      const w = Math.min(W, Math.max(total / H, Math.sqrt(total * shape))), h = total / w, seams = [];
      const put = cutUp(tree, (W - w) / 2, (H - h) / 2, w, h, seams), own = put.map(boxScale), k = Math.min(1, ...own);
      // one scale for the page, so that sizes compare, but a box whose names would be too small to read uses the room it has
      const least = put.map(b => Math.max(k, NAME_MIN[b.size] / b.names.at(-1).px));
      const fitted = put.map((b, j) => { const at = Math.max(k, Math.min(own[j], least[j])); return { ...b, k: at, ...boxRows(b, at) }; });
      if (fitted.every(b => b.rows)) {
        let cost = (1 - k) * 12 + fitted.reduce((n, b) => n + b.w * b.h - b.names.reduce((m, { tw, px }) => m + tw * px * b.k * b.k * BOX_LINE, 0), 0) / total * 7 + chance + (!flat && seams.length > 1 && seams.every(([d]) => d === seams[0][0]) ? 1.6 : 0);
        for (const b of fitted) { const r = b.w / b.h, full = b.names.reduce((m, { tw, px }) => m + tw * px * b.k * b.k, 0) / (b.w * b.h); cost += Math.max(0, 0.3 - full) * 16 + (b.top === BOX_UNDER ? 1.2 : 0) + Math.max(0, NAME_MIN[b.size] - b.names.at(-1).px * b.k) * 1.5 + Math.max(0, (b.down ? 0.25 : 0.7) - r) * 2 + Math.max(0, r - (boxes.length > 1 && !flat ? 3.6 : 6)) * 0.8; }
        seams.forEach(([d, at], j) => seams.slice(0, j).forEach(([e, by]) => { if (d === e && Math.abs(at - by) < 14) cost += 1; }));
        if (!best || cost < best.cost) best = { cost, put: fitted };
      }
      // less room for a box its names don't fill, more for one they're tight in
      const page = Math.min(1, [...own].sort((a, b) => a - b)[own.length >> 1]);
      put.forEach((b, j) => { b.area *= Math.min(1.5, Math.max(0.65, Math.max(page, NAME_MIN[b.size] / b.names.at(-1).px) / own[j])) * Math.min(1.3, 1 / page); });
      total = put.reduce((n, b) => n + b.area, 0);
    }
  }
  // each name links to its opportunity's page, and the links share out the whole of their box
  const order = (best ? best.put : []).sort((a, b) => SIZE_ORDER.indexOf(a.size) - SIZE_ORDER.indexOf(b.size)), rect = (x, y, w, h, more) => `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${w.toFixed(1)}" height="${h.toFixed(1)}" ${more}/>`;
  return oppSvg(order.map(b => {
    const space = Math.min(b.spare / (b.rows.length + 1), 12), [long, deep] = b.down ? [b.h, b.w] : [b.w, b.h];  // what's left over goes between the rows
    let y = b.top, from = 0;
    return `<g class="e${b.size}">${rect(b.x, b.y, b.w, b.h, 'rx="3"')}<text class="ol" x="${(b.x + b.w - 7).toFixed(1)}" y="${(b.y + 15).toFixed(1)}" text-anchor="end" aria-hidden="true">${b.size}</text>${b.rows.map((r, i) => {
      const high = rowHigh(r, b.k), px = r.px * b.k, base = y + space + (high - px * BOX_LINE) / 2 + px * BOX_LINE * 0.8;
      y += space + high;
      const to = i < b.rows.length - 1 ? y + space / 2 : deep, lead = BOX_PAD + (b.down && !i && b.top === BOX_TOP ? BOX_CORNER : 0);  // turned, the first row is down the right, starting under the box's letters
      const links = r.names.map((n, j) => {
        const along = lead + n.x * b.k, x0 = j ? along - r.names[j - 1].px * b.k * 0.375 : 0, x1 = j < r.names.length - 1 ? lead + r.names[j + 1].x * b.k - n.px * b.k * 0.375 : long;
        const hit = b.down ? rect(b.x + b.w - to, b.y + x0, to - from, x1 - x0, 'class="hit"') : rect(b.x + x0, b.y + from, x1 - x0, to - from, 'class="hit"');
        const [tx, ty] = (b.down ? [b.x + b.w - base, b.y + along] : [b.x + along, b.y + base]).map(v => v.toFixed(1));
        return `<a href="#opp-${esc(n.o.id)}" aria-label="${esc(`${n.t}: ${n.o.short || n.o.title}, ${EFFORT[b.size].toLowerCase()} effort`)}">${hit}<text class="ow" style="font-size:${(n.px * b.k).toFixed(1)}px" x="${tx}" y="${ty}"${b.down ? ` transform="rotate(90 ${tx} ${ty})"` : ''}><tspan>${esc(n.t)}</tspan></text></a>`;
      }).join('');
      from = to;
      return links;
    }).join('')}</g>`; }).join(''));
}
// most important first, as on the Opportunities page
const oppsInOrder = l => [...l.opportunities].sort((a, b) => prio(b) - prio(a));
function drawOpps(os, code) {
  const svg = $('.opps-panel .opw');
  if (svg) svg.outerHTML = oppFace(os, code);
}
WIDE_TILE.addEventListener('change', () => { const l = BY[openFor]; if (l && $('.opps-panel .opw')) drawOpps(oppsInOrder(l), l.code); });
// The technology panel's tiles. Each has the score top right, what's offered and the bar; a click opens it across
// its grid's first row, with the services it rests on, and the other tiles move down beneath it
function unicodeTechTile(facts) {
  const enc = facts.script_encoded, noto = facts.font_noto, uni = !!(enc && enc.value), font = !!(noto && noto.value), open = techOpen.has('unicode');
  const score = (uni ? 0.5 : 0) + (font ? 0.5 : 0);
  return [score, `<div class="dtile tk sg-${score ? 'none' : 'off'}${open ? ' open' : ''}" data-tk="unicode">
        <button type="button" class="dt-btn" aria-expanded="${open}" aria-controls="td-unicode">
        <span class="dt-h">${segIcon(TICON.unicode, uni ? 'Encoded' : 'Not encoded')}<b>Unicode and fonts</b><span class="dt-v">${score.toFixed(2)}</span></span>
        <small>${!uni ? 'Script not encoded' : font ? 'Encoded, Noto font' : 'Encoded, no Noto font'}</small>${bar(score)}</button>
        <div class="dt-body" id="td-unicode"${open ? '' : ' hidden'}><div class="tiles">${unicodeTile(enc)}${notoTile(noto)}</div></div></div>`];
}
// What open models' tokenizers spend on the language, as a multiple of English (not scored): the median on the
// LLMs tile's one line, where it fits, and each tokenizer's in the opened tile
const timesEnglish = v => `${v.toFixed(v < 10 ? 1 : 0)}× English`;
function tokenTiles(l, ratio) {
  if (!ratio || !ratio.value) return '';
  return `<p class="prov-sub">Median token cost: ${timesEnglish(ratio.value)}</p><div class="tiles">${((l.pt || {}).token_ratio || [])
    .map(([name, v, url]) => partTile(name, timesEnglish(v), url, ratio.source)).join('')}</div>`;
}
function techTile(l, tk, t, score, facts) {
  const ids = t.indicator ? [] : techIds(t, tk, facts), rated = tk !== 'llm' && DATA.quality_order.includes(tk) && (l.quality[tk] === 'na' ? 'na' : true);
  const tile = id => svcTile(id, facts, l, rated);
  const bench = ids.filter(id => MEASURED_IDS.has(id) && (facts[id] || facts[INTO_ENGLISH[id]]));
  const svcs = t.indicator ? localeTile(facts[t.indicator]) + (t.also ? sldrTile(facts[t.also.indicator]) : '')
    : ids.filter(id => !bench.includes(id)).map(tile).join('');
  const open = techOpen.has(tk), ratio = tk === 'llm' && facts.token_ratio;
  // the test sets its services' figures come from, over them
  const sets = [...new Set(ids.filter(id => l.qm[id]).map(id => l.qm[id][4]))].sort();
  return `<div class="dtile tk sg-${techColour(l, tk)}${open ? ' open' : ''}" data-tk="${tk}">
        <button type="button" class="dt-btn" aria-expanded="${open}" aria-controls="td-${tk}">
        <span class="dt-h">${stateIcon(l, tk)}<b>${esc(TECH_TILE[tk] || t.label)}</b><span class="dt-v">${score == null ? '–' : score.toFixed(2)}</span></span>
        ${statusLine(techStatus(l, tk, t, facts), ratio && ratio.value ? ` · ${timesEnglish(ratio.value)} tokens` : '', l.quality[tk])}${score == null ? '' : bar(score)}</button>
        <div class="dt-body" id="td-${tk}"${open ? '' : ' hidden'}>${t.help ? `<p class="tech-help">${esc(t.help.replace('{name}', l.name))}</p>` : ''}${sets.length ? `<p class="prov-sub">Tested on ${esc(sets.join(' and '))}</p>` : ''}<div class="tiles">${svcs}</div>${bench.length ? `<p class="prov-sub">Benchmarks</p><div class="tiles">${benchTiles(bench, l, tile)}</div>` : ''}${tokenTiles(l, ratio)}</div></div>`;
}
// The menu of the providers with a tile on the page, as on the other views: choosing one highlights its tiles
function provMenu(facts) {
  const onPage = new Set(Object.entries(CFG.tech.technologies).flatMap(([tk, t]) => t.indicator ? [] : techIds(t, tk, facts)).map(id => (SVC[id] || [])[2]));
  return `<select id="lpsel" aria-label="Highlight a provider"${techOpen.size ? '' : ' class="off"'}><option value="">All providers</option>${PROV_ORDER.filter(k => onPage.has(k)).map(k =>
    `<option value="${k}"${provFocus === k ? ' selected' : ''}>${esc(PROV[k])}</option>`).join('')}</select>`;
}
function techPanel(l, color) {
  const d = l.dimensions.tech, facts = DATA.facts[l.code] || {}, techs = Object.entries(CFG.tech.technologies);
  const [encoded, unicode] = unicodeTechTile(facts);
  const tiles = { unicode, ...Object.fromEntries(techs.map(([tk, t]) => [tk, techTile(l, tk, t, d.indicators[tk], facts)])) };
  const menu = provMenu(facts), focus = provFocus && menu.includes(`value="${provFocus}"`) ? ' focus-' + provFocus : '';
  // the provider menu and Show all sit on the first group's heading line
  const tools = `${menu}<button type="button" class="chip xall" data-xall>${techOpen.size === Object.keys(tiles).length ? 'Hide all' : 'Show all'}</button>`;
  const body = TECH_GROUPS.map(([g, name], i) => {
    const keys = [...techs.filter(([, t]) => (t.group || 'capabilities') === g).map(([tk]) => tk), ...(g === 'foundations' ? ['unicode'] : [])];
    const v = groupScore(d, g, encoded);
    const head = `<p class="prov-sub tgh"><span>${name}</span>${v == null ? '' : `<span class="tgv">${groupBand(v)}</span>`}</p>`;
    return `${i ? head : `<div class="lp-head">${head}${tools}</div>`}${tileRows(keys.map(tk => tiles[tk]))}`;
  }).join('');
  return dimPanel('tech', color, d.score, {
    cls: ' techdim' + focus, face: techRing(l, d), body,
  });
}

// The data panel's tiles: one for each measure
// web text comes from FineWeb-2, MADLAD-400 or HPLT 3.0, whichever holds most: the label names the one counted. On one
// line: without its bracketed source or unit, which the link's page gives
const measureName = (ik, spec, f) => (ik === 'web_text_words' && f && f.source && f.source !== 'FineWeb' ? `Web text (${f.source.replace(' (clean)', '')} words)` : spec.label)
  .replace(/ \(.*\)$/, '').replace(' covering the language', '').replace('Datasets on the Hugging Face Hub', 'AI datasets');
function measureTile(l, ik, spec, score, facts) {
  const f = facts[ik], name = measureName(ik, spec, f), url = f && tileUrl(ik, f, l.code), scoreBar = score == null ? '' : bar(score);
  const nb = spec.narrowed_by && facts[spec.narrowed_by];  // e.g. how much of the web text is from Bible sites
  const narrow = nb && nb.value >= 0.1 && f && f.value
    ? (/MADLAD/.test(nb.source) ? [`${nb.value >= 1 ? 'only' : 'partly'} Bible`, ' or jw.org'] : [`${Math.round(nb.value * 100)}% Bible`, ' sites']) : null;
  const head = `<span class="dt-h">${DICON[ik] || ''}<b>${esc(tileValue(f))}</b></span>`;
  const line = label => (narrow ? `<small class="fit"><span>${label}</span><span> · ${narrow[0]}</span><span>${narrow[1]}</span></small>` : `<small>${label}</small>`);
  // a measure made of several parts opens, like a technology, into them, each linking to its source
  const parts = measureParts(l, ik, facts);
  if (parts.length) {
    const open = dataOpen.has(ik);
    return `<div class="dtile tk dk${open ? ' open' : ''}" data-dk="${ik}">
        <button type="button" class="dt-btn" aria-expanded="${open}" aria-controls="dd-${ik}">${head}${line(esc(name))}
        ${scoreBar}</button>
        <div class="dt-body" id="dd-${ik}"${open ? '' : ' hidden'}><div class="tiles">${parts.join('')}</div></div></div>`;
  }
  return `<div class="dtile">${head}${line(url ? tileLink(name, tileValue(f), url) : esc(name))}
        ${scoreBar}</div>`;
}
// The whole tile links to the source: the label's link reaches across it (.dt-link), its name read with the figure
// ("Web text, 1.2B words"), as the tile shows them
const tileLink = (name, figure, url) => `<a class="dt-link" href="${safeUrl(url)}" target="_blank" rel="noopener" aria-label="${esc(`${name}, ${figure}`)}">${esc(name)}</a>`;
const unscoredTile = (icon, figure, name, url) => `<div class="dtile"><span class="dt-h">${DICON[icon]}<b>${figure}</b></span>
        <small>${tileLink(name, figure, url)}</small><div class="missing">Not scored</div></div>`;
// Speech that isn't open (sold, or lent under an agreement), for reference: its hours, opening into its datasets, the
// largest first. Speech made by a voice model is left out
function nonOpenTile(l) {
  const sets = (l.licensed || []).filter(([name, , , h]) => +h > 0 && !/synthetic/i.test(name)).sort((a, b) => b[3] - a[3]);
  if (!sets.length) return '';
  const open = dataOpen.has('nonopen_speech'), hours = fmtHours(sets.reduce((n, x) => n + +x[3], 0));
  const parts = sets.map(([name, steward, , h, licence, paid, url, where]) => partTile(name.replace(/ \([^()]*\)$/, '').replace(/ IARPA-babel\S*$/, ''), fmtHours(+h), url,
    /approved proposals/.test(licence) ? `${steward}, by proposal` : `${(DIST[where] || where).replace(/^the /, '')}, ${paid === 'yes' ? 'paid' : 'by agreement'}`));
  return `<div class="dtile tk dk${open ? ' open' : ''}" data-dk="nonopen_speech">
        <button type="button" class="dt-btn" aria-expanded="${open}" aria-controls="dd-nonopen_speech"><span class="dt-h">${DICON.nonopen_speech}<b>${hours}</b></span><small>Non-open speech</small><div class="missing">Not scored</div></button>
        <div class="dt-body" id="dd-nonopen_speech"${open ? '' : ' hidden'}><div class="tiles">${parts.join('')}</div></div></div>`;
}
// Dictionaries, grammars and databases, for reference: each a tile with its icon, a figure, and what it is, linking to it
function docTiles(l) {
  const doc = l.doc || {}, out = [], enc = encodeURIComponent, n = (x, one, many) => `${big(x)} ${x === 1 ? one : many}`;
  const add = (icon, head, what, url) => out.push(`<div class="dtile"><span class="dt-h">${DOC_ICON[icon]}<b>${esc(head)}</b></span>
      <small><a class="dt-link" href="${safeUrl(url)}" target="_blank" rel="noopener" aria-label="${esc(`${what}, ${head}`)}">${esc(what)}</a></small></div>`);
  if (doc.med_label && l.glottocode) add('grammar', doc.med_label.replace(/ \(.*\)$/, ''), "Glottolog's fullest source", `https://glottolog.org/resource/languoid/id/${enc(l.glottocode)}`);
  if (doc.lexibank) add('words', n(doc.lexibank[0], 'concept', 'concepts'), `Lexibank: ${n(doc.lexibank[1], 'wordlist', 'wordlists')}`, 'https://lexibank.clld.org/');
  if (doc.wals) add('typology', doc.wals[1] ? n(doc.wals[1], 'feature', 'features') : 'Typology', 'WALS typology data', `https://wals.info/languoid/lect/wals_code_${enc(doc.wals[0])}`);
  if (doc.grambank) add('grammar_features', n(doc.grambank[1], 'feature', 'features'), 'Grambank grammar', `https://grambank.clld.org/languages/${enc(doc.grambank[0])}`);
  if (doc.phoible) add('sounds', n(doc.phoible[1], 'phoneme', 'phonemes'), 'PHOIBLE sound system', `https://phoible.org/languages/${enc(doc.phoible[0])}`);
  if (doc.unimorph) add('forms', doc.unimorph[1] ? n(doc.unimorph[1], 'form', 'forms') : 'Morphology', 'UniMorph word forms', `https://github.com/unimorph/${enc(doc.unimorph[0])}`);
  if (l.iso_639_3) add('archives', 'Archives', 'OLAC catalogue search', `http://www.language-archives.org/language/${enc(l.iso_639_3)}`);
  return out;
}
function dataPanel(l, color) {
  const d = l.dimensions.data, facts = DATA.facts[l.code] || {};
  const tiles = dataMeasures().map(([ik, spec]) => measureTile(l, ik, spec, d.indicators[ik], facts));
  const no = nonOpenTile(l);
  if (no) tiles.push(no);
  // recordings nobody has transcribed: they order the lowest languages but aren't scored
  const ut = facts.untranscribed_hours, ms = facts.massive_utterances;
  if (ut && ut.value) tiles.push(unscoredTile('untranscribed_hours', fmtMinutes(ut.value), 'Untranscribed speech', ut.url));
  if (ms && ms.value) tiles.push(unscoredTile('massive_utterances', `${big(ms.value)} requests`, 'Voice assistant data', viewUrl(ms.url.split(' ')[0])));
  const docs = docTiles(l);
  const body = tileRows(tiles, 'dgrid', docs.length ? `<p class="prov-sub">Linguistic documentation</p><div class="dgrid">${docs.join('')}</div>` : '');
  return dimPanel('data', color, d.score, { face: dataRing(d), body });
}

// A dimension's tile, with its ring, and its panel: a tile for each technology or measure, five across at full width
function dimPanel(key, color, score, { cls = '', face, body }) {
  const label = CFG[key].label;
  return `<section class="dim lpanel${openClass(key)}${cls}" data-panel="${key}" style="--c:var(${color})">
    ${panelFace(key, label, face)}${panelFull(key, label, body)}</section>`;
}

// Its codes, each linking to where it's defined or described: a small box beside the endonym
function codesRow(l) {
  // no labels: each says what it is on hover
  const code = (title, href, text) => `<a class="code" href="${href}" target="_blank" rel="noopener" title="${title}">${esc(text)}</a>`;
  return `<span class="codes" aria-label="Codes">${[
    code('BCP 47 tag (IANA subtag registry)', `https://r12a.github.io/app-subtags/?check=${encodeURIComponent(l.code)}`, l.code),
    l.iso_639_3 ? code('ISO 639-3 code (SIL registry)', `https://iso639-3.sil.org/code/${encodeURIComponent(l.iso_639_3)}`, l.iso_639_3) : '',
    l.glottocode ? code('Glottocode (Glottolog)', `https://glottolog.org/resource/languoid/id/${encodeURIComponent(l.glottocode)}`, l.glottocode) : ''].filter(Boolean).join(' · ')}</span>`;
}

// A writing sample: Article 1 of the Universal Declaration of Human Rights, from UDHR in XML (the
// translations the UN human rights office collects, in one form), with the English for comparison;
// or a Tatoeba sentence / Wikipedia opening sentence where no UDHR translation exists
const UDHR = 'https://github.com/eric-muller/udhr';
const UDHR_COMMIT = '588b3f4b2d0467aff54842a4b926551b69d5a66a';
// one for each of its scripts there's a text in, in the order of its writing systems
function sampleBlock(l) {
  if (!l.samples) return '';
  const multi = l._sc.length > 1;
  // the first says what it is, the rest just their script: "Article 1 of the Universal Declaration of Human Rights,
  // in Simplified Han script", "In Traditional Han script"
  return l.samples.map(([text, tag, dir, name, f, script, sname, latin, src, en], i) => {
    const tagged = multi || (l._sc.length && !sameScript(script, l._sc[0]));  // its script, where it isn't the only one
    const sn = esc(scriptName(sname || script));
    let caption, title;
    if (en) {
      caption = src === 'Wikipedia'
        ? `${esc(en)}${tagged ? `, in ${sn} script` : ''}`
        : `\u201c${esc(en)}\u201d \u00b7 ${esc(src || 'Writing sample')}${tagged ? `, in ${sn} script` : ''}`;
      title = esc(name || src || '');
    } else {
      caption = i ? `In ${sn} script` : `Article 1 of the Universal Declaration of Human Rights${tagged ? `, in ${sn} script` : ''}`;
      title = l.code === 'en' ? '' : 'All human beings are born free and equal in dignity and rights. They are endowed with reason and conscience and should act towards one another in a spirit of brotherhood.';
    }
    return `<figure class="sample">
    <blockquote lang="${esc(tag)}" dir="${dir === 'rtl' ? 'rtl' : 'ltr'}">${esc(text)}</blockquote>
    ${latin && latin !== (l.samples[i - 1] || [])[7] ? `<p class="translit" lang="${esc(tag.split('-')[0])}-Latn">${esc(latin)}</p>` : ''}
    <figcaption title="${title}">${caption}</figcaption>
  </figure>`;
  }).join('');
}
// Hear the language: Article 1 of the Universal Declaration of Human Rights read aloud, from Wikimedia Commons,
// with its waveform coloured in as it plays; a click seeks
const mmss = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
function waveSvg(peaks) {
  const vs = peaks ? [...peaks].map(c => parseInt(c, 36) / 35) : Array(72).fill(0.15), H = 32;
  return `<svg viewBox="0 0 ${vs.length * 4} ${H}" preserveAspectRatio="none" aria-hidden="true">${vs.map((v, i) => {
    const h = Math.max(2, v * H);
    return `<rect x="${i * 4 + 0.7}" y="${((H - h) / 2).toFixed(1)}" width="2.6" height="${h.toFixed(1)}" rx="1.3"/>`;
  }).join('')}</svg>`;
}
function hearBlock(l) {
  const h = l.hear;
  if (!h || !h.mp3) return '';
  // a Creative Commons licence that asks for credit is shown with the recording, as it requires
  const cc = /^CC BY/.test(h.licence || '') ? `, ${esc(h.licence)}` : '';
  const who = h.artist && !/^(unknown|anonymous)/i.test(h.artist) ? `Read by <a href="${safeUrl(h.page)}" target="_blank" rel="noopener">${esc(h.artist)}</a>`
    : `<a href="${safeUrl(h.page)}" target="_blank" rel="noopener">Recording</a>`;
  const wave = waveSvg(h.peaks), secs = Math.round(h.seconds);
  return `<div class="hear" role="group" aria-label="Hear Article 1 read aloud">${l.samples ? '' : `
    <p class="hear-cap">Article 1 of the Universal Declaration of Human Rights</p>`}
    <div class="player" data-src="${esc(h.mp3)}" data-secs="${h.seconds}">
      <button type="button" class="play" aria-label="Play"><span class="ico" aria-hidden="true"></span></button>
      <div class="wave" role="slider" tabindex="0" aria-label="Position" aria-valuemin="0" aria-valuemax="${secs}" aria-valuenow="0" aria-valuetext="0:00 of ${mmss(secs)}">
        <div class="w-base">${wave}</div><div class="w-done">${wave}</div></div>
      <span class="ptime">${mmss(secs)}</span>
    </div>
    <div class="hear-src">${who} on Wikimedia Commons${cc}</div></div>`;
}
export let hearAudio = null;
// Each time a page is drawn, its player gets a fresh audio object bound to its own elements: an earlier one
// (this language's on an earlier visit, or another's) is stopped and dropped, so no handler writes to a
// page that's gone.
function bindHear() {
  if (hearAudio) { hearAudio.pause(); hearAudio = null; }
  const pl = document.querySelector('.hear .player');
  if (!pl) return;
  const btn = pl.querySelector('.play'), wave = pl.querySelector('.wave'), time = pl.querySelector('.ptime');
  const total = +pl.dataset.secs || 0;
  let raf = 0, pending = null;  // pending: a point clicked before the recording's length is known
  const a = hearAudio = new Audio();
  a.preload = 'none';
  a.src = pl.dataset.src;
  const length = () => (isFinite(a.duration) && a.duration) || total;
  const show = t => {
    const d = length();
    t ??= a.currentTime;
    pl.style.setProperty('--p', `${d ? Math.min(100, t / d * 100) : 0}%`);
    time.textContent = t > 0 ? `${mmss(t)} / ${mmss(d)}` : mmss(d);
    wave.setAttribute('aria-valuenow', String(Math.round(t))); wave.setAttribute('aria-valuetext', `${mmss(t)} of ${mmss(d)}`);
  };
  const tick = () => { show(); raf = requestAnimationFrame(tick); };
  const stopped = () => { pl.classList.remove('playing'); btn.setAttribute('aria-label', 'Play'); cancelAnimationFrame(raf); };
  a.onplay = () => { pl.classList.add('playing'); btn.setAttribute('aria-label', 'Pause'); cancelAnimationFrame(raf); tick(); };
  a.onpause = a.onerror = () => { stopped(); show(); };
  a.onended = () => { stopped(); a.currentTime = 0; show(0); };
  a.onloadedmetadata = () => { if (pending !== null) { a.currentTime = Math.min(length(), pending); pending = null; } show(); };
  const seek = t => {
    t = Math.max(0, Math.min(length(), t));
    if (a.readyState < 1) pending = t; else a.currentTime = t;
    show(t);
  };
  btn.onclick = () => { a.paused ? a.play().catch(() => {}) : a.pause(); };
  wave.onclick = e => {
    const r = wave.getBoundingClientRect();
    seek((e.clientX - r.left) / r.width * length());
    if (a.paused) a.play().catch(() => {});
  };
  wave.onkeydown = e => {
    const step = { ArrowRight: 5, ArrowUp: 5, ArrowLeft: -5, ArrowDown: -5 }[e.key];
    if (step) { e.preventDefault(); seek((pending ?? a.currentTime) + step); }
    else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); seek(e.key === 'Home' ? 0 : length()); }
  };
}
// Across the top, one column for each figure: its speakers, how many are online
// (World Bank internet use), Wikipedia's page views in it over the last 12 months and the mobile systems they use (StatCounter)
function peoplePanel(l) {
  const f = DATA.facts[l.code] || {}, sp = l.speakers || 0;
  const pct = v => `${Math.round(v * 100)}%`, wp = f.wikipedia_pageviews && f.wikipedia_pageviews.value;
  const stats = [[sp ? people(sp) : '—', 'speakers'],
    sp && f.reach_voice_share && [people(sp * f.reach_voice_share.value), 'online'],
    wp && [big(wp), 'Wikipedia views / yr'],
    f.mobile_android_share && f.mobile_ios_share && [`${pct(f.mobile_android_share.value)} / ${pct(f.mobile_ios_share.value)}`, 'Android / iOS']].filter(Boolean);
  if (!sp && stats.length === 1) return '';  // nothing but a dash to show
  // the speaker count's source, where it isn't LinguaMeta's, on hover over the count and its label
  const tip = (lab) => lab === 'speakers' && sp && l.speakers_note ? ` title="${esc(l.speakers_note)}"` : '';
  return `<section class="ipanel ppl"><div class="dgrid${stats.length === 4 ? ' four' : ''}" style="--n:${stats.length}">${stats.map(([n, lab]) => `<div class="pstat"${tip(lab)}><b>${n}</b><span>${lab}</span></div>`).join('')}</div></section>`;
}
// The second: its writing. The script as a heading over a sentence written in it; a few words spoken
// "Han (Simplified)" as "Simplified Han", so it reads in brackets
export const scriptName = n => n.replace(/^(.+) \((.+)\)$/, '$2 $1');
// the same script, counting Han for Simplified or Traditional Han
const sameScript = (a, b) => a.toLowerCase() === b.toLowerCase() || (a === 'Hani' && /^Han[st]$/.test(b)) || (b === 'Hani' && /^Han[st]$/.test(a));
// its scripts, all of them, in order; the sample's where none is listed
function writingSystem(l) {
  const list = l._sc.length ? l._sc.map((c, i) => l.script_names[i] || c)
    : l.samples ? [l.samples[0][6] || l.samples[0][5]] : [];
  return list.map(n => esc(scriptName(n))).join(', ');
}
const wsLabel = l => l._sc.length > 1 ? 'Scripts' : 'Script';
function voicePanel(l) {
  const ws = writingSystem(l);
  const head = ws ? `<h3 class="ws-h"><span class="ws-l">${wsLabel(l)}</span> ${ws}</h3>` : '';
  const body = sampleBlock(l) + hearBlock(l);
  return body ? `<section class="ipanel voice">${head}${body}</section>` : '';  // without either, the script is a fact by the map
}
// The third: where it's spoken, on the small map and as a list of countries (most speakers first, official
// where it is, in any part of the country), with its family and any endangerment beside them
// the countries where it's spoken natively (LinguaMeta's), not those that census counts of immigrants add; official ones first
let CODE_OF = null;
function countryNames(l) {
  CODE_OF = CODE_OF || Object.fromEntries(Object.entries(COUNTRY_NAMES).map(([c, n]) => [n, c]));
  const off = n => l._of && l._of[CODE_OF[n]];
  return { off: l.countries.filter(off), rest: l.countries.filter(n => !off(n)), length: l.countries.length,
           regional: new Set(l.countries.filter(n => off(n) === 'r')) };
}
// "Official in Serbia, Montenegro; also Germany, Austria", each group most speakers first
function countryLine(names, all, shown = names.length) {
  const n = names.length - shown, cut = all || n <= 0 ? Infinity : shown;
  // a regional status (Catalan in Spain) is marked, as Plan does
  const off = names.off.slice(0, cut).map(n => names.regional.has(n) ? `${n} (regional)` : n), rest = names.rest.slice(0, Math.max(0, cut - off.length));
  const text = [off.length ? `Official in ${off.join(', ')}` : '', rest.length ? `${off.length ? 'also ' : ''}${rest.join(', ')}` : ''].filter(Boolean).join('; ');
  if (all) return `${esc(text)} <button type="button" class="linkish" data-more="0">less</button>`;
  if (n <= 0) return esc(text);
  return `${esc(text)} <button type="button" class="linkish" data-more="1">and ${n} more</button>`;
}
// "Egba, Ekiti, Ijebu, Ijesha, Ikale, Ila, Ilaje, Iworro and 39 more"
function varietyLine(names, all, shown = names.length) {
  const n = names.length - shown;
  if (all) return `${esc(names.join(', '))} <button type="button" class="linkish" data-more="0">less</button>`;
  if (n <= 0) return esc(names.join(', '));
  return `${esc(names.slice(0, shown).join(', '))} <button type="button" class="linkish" data-more="1">and ${n} more</button>`;
}
// A macrolanguage's member languages, each linking to its page: "Egyptian Arabic [arz], Sudanese Arabic [apd] … and 19 more",
// as many as fit on two lines (fitMembers), or all of them
function memberLine(codes, all, shown = codes.length) {
  const ls = codes.map(c => BY[c]).filter(Boolean).sort((a, b) => (b.speakers || 0) - (a.speakers || 0) || a.name.localeCompare(b.name));
  const link = m => `<a href="#lang-${encodeURIComponent(m.code)}">${esc(m.name)}</a> [${esc(m.code)}]`;
  const n = ls.length - shown;
  if (all || n <= 0) return ls.map(link).join(', ') + (all && ls.length > shown ? ' <button type="button" class="linkish" data-more="0">less</button>' : '');
  return `${ls.slice(0, shown).map(link).join(', ')} <button type="button" class="linkish" data-more="1">and ${n} more</button>`;
}
// as many items as fit on `lines` lines, "and N more" included; line(shown) draws them. Never "and 1 more": of two
// items, both show, however long
function fitLines(el, total, line, lines) {
  const lh = parseFloat(getComputedStyle(el).lineHeight) || 20;
  let shown = total;
  el.innerHTML = line(shown);
  const tooTall = () => el.getBoundingClientRect().height > lh * (lines + 0.5);
  while (total > 2 && shown > 1 && (tooTall() || shown === total - 1)) el.innerHTML = line(--shown);
  return shown;
}
const fitMembers = (el, codes) => fitLines(el, codes.length, k => memberLine(codes, false, k), 2);
function placePanel(l) {
  if (!l.countries.length && !famName(l) && !varNames(l).length) return '';  // Esperanto has nowhere to show
  const names = countryNames(l), fam = famName(l), path = l._gp.map(i => GN[i][1]).join(' › '), end = endKey(l);
  return `<section class="ipanel place">${miniMap(l)}
    <div class="pfacts">${names.length ? `<div class="pfact"><span class="plab">Countries</span><span id="ctry">${countryLine(names, false)}</span></div>` : ''}
    ${!l.samples && !hearBlock(l) && l.script_names.length ? `<div class="pfact"><span class="plab">${wsLabel(l)}</span><span>${writingSystem(l)}</span></div>` : ''}
    ${fam ? `<div class="pfact"><span class="plab">Family</span><span${path ? ` title="${esc(path)}"` : ''}>${esc(fam)}</span></div>` : ''}
    ${!['none', 'not_endangered'].includes(end) ? `<div class="pfact"><span class="plab">Endangerment</span><span>${esc(END_LABEL[end])}</span></div>` : ''}
    ${l.mem.length ? `<div class="pfact pvar"><span class="plab">Member languages</span><span id="mems">${memberLine(l.mem, false)}</span></div>` : ''}
    ${varNames(l).length ? `<div class="pfact pvar"><span class="plab">Varieties</span><span id="vars">${varietyLine(varNames(l), false)}</span></div>` : ''}
    ${l.mac && BY[l.mac] ? `<div class="pfact"><span class="plab">Macrolanguage</span><span><a href="#lang-${encodeURIComponent(l.mac)}">${esc(BY[l.mac].name)}</a> [${esc(l.mac)}]</span></div>` : ''}</div></section>`;
}
// Opportunities as a panel of compact cards, like the services on the technology panel: what to do, the one figure
// that matters, a link to the starter kit; coloured by kind of action, highest priority first
// A tile's line: what's offered, then what's available to build from, in a few words
// ("Offered by 2 of 8 services, 459 thousand sentence pairs available" -> "2 of 8 services, 459K sentence pairs")
const ABBR = { thousand: 'K', million: 'M', billion: 'B' };
const kilo = n => abbrev(n, () => 0);
const num = s => s.replace(/ (thousand|million|billion)\b/g, (_, u) => ABBR[u]);
// what's available: the data if there is any, otherwise the open tools
function avail(s) {
  s = num(s.replace(/ (?:available(?: to train a model)?|found)$/, ''));
  const data = [s.match(/([\d.,]+) hours of speech data/), s.match(/([\d.,]+[KMB]?) words of web text/), s.match(/([\d.,]+[KMB]?) sentence pairs/)];
  if (data[0]) return `${data[0][1]}h of speech`;
  if (data[1]) return `${data[1][1]} words`;
  if (data[2]) return `${data[2][1]} sentence pairs`;
  if (/^commercial speech-to-text and text-to-speech/.test(s)) return 'speech offered';
  if (/speech-to-text|LLM/.test(s)) {  // a voice assistant's open parts
    const n = (s.match(/open/g) || []).length;
    return s.startsWith('no ') ? 'no open parts' : `${n} open part${n === 1 ? '' : 's'}`;
  }
  if (/volunteer/.test(s)) return s.startsWith('no ') ? '0 by volunteers' : `${s.split(' and ').length} by volunteers`;
  if (s.startsWith('no ')) return { speech_input: 'no open speech', tts: 'no open speech', mt: 'no sentence pairs', proofing: 'no web text', llm: 'no web text', langid: 'no web text' }[s.match(/speech data/) ? 'speech_input' : s.match(/parallel/) ? 'mt' : s.match(/text found|text$/) ? 'llm' : ''] || s.replace(/^no (.+?)( or .*)?$/, 'no $1');
  return s.replace(/^an? /, '').replace('open text-to-speech', 'open voice');
}
export function brief(fact) {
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
    .replace(/ keyboard features$/, ' features').replace(/ accuracy on /, ' on ').replace(/ word error rate$/, ' WER');
  return rest ? `${head}, ${avail(rest)}` : head;
}

function oppPanel(l) {
  const os = oppsInOrder(l);
  // the names are measured, so they're set again if their font comes later
  const font = '700 semi-condensed 20px ' + fontOf('--font-display');
  if (!document.fonts.check(font)) document.fonts.load(font).then(() => { if (openFor === l.code) drawOpps(os, l.code); });
  return `<section class="dim lpanel opps-panel" data-panel="opps" style="--c:var(--opp)">
    <div class="lp-face lp-links"><div class="lp-top"><h3 class="lp-t">Opportunities</h3></div>${oppFace(os, l.code)}</div></section>`;
}
// Opens one tile's panel, or none. The tile clicked stays where it is on screen, even where a panel above it closes (on
// phones); then, where too little of its panel is in view to see that it opened, the page scrolls down to show some of it
const PANEL_ORDER = ['tech', 'data', 'opps'], PANEL_PEEK = 260;
function showPanel(face, key) {
  const top = face.getBoundingClientRect().top;
  panelOpen = key;
  face.closest('.lpanels').querySelectorAll('.lpanel').forEach(sec => {
    const open = sec.dataset.panel === key, full = sec.querySelector('.lp-full');
    if (!full) return;  // Opportunities, whose names are links
    sec.classList.toggle('open', open);
    sec.querySelector('.lp-face').setAttribute('aria-expanded', String(open)); full.hidden = !open;
  });
  const moved = face.getBoundingClientRect().top - top;
  if (Math.abs(moved) > 1) scrollBy({ top: moved, behavior: 'instant' });
  if (!key) return;
  const full = $(`#lp-${key}`).getBoundingClientRect(), under = full.top + Math.min(full.height, PANEL_PEEK) - innerHeight;
  const room = face.getBoundingClientRect().top - parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop || 0);  // the tile stays in view
  if (under > 0 && room > 0) scrollBy({ top: Math.min(under, room), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
}
export async function language(code) {
  if (code !== openFor) { provFocus = null; techOpen.clear(); dataOpen.clear(); openFor = code; }
  const l = BY[code];
  if (!l) return ranking();
  const r = curRoute();
  await need(code);
  if (curRoute() !== r) return;  // moved on to another view while the language's file loaded
  $('#view').innerHTML = `
    <div class="lhead lang">
      <div class="lmain"><h2>${esc(l.name)} <span class="auto">${esc(l.autonym !== l.name ? l.autonym : '')}</span> <span class="codesline">${codesRow(l)}${l.note ? infoTip('About this language', esc(l.note)) : ''}${slButton(l).replace('class="slbtn"', 'class="slbtn inl"')}</span></h2>
      </div>
      <div class="lscore"><div class="lsc-top"><div class="lsub"><div class="lrk"><div class="lrank"${l.tied ? ` title="Tied with ${l.tied.toLocaleString()} ${l.tied === 1 ? 'other language' : 'other languages'}"` : ''}>${!l.rank ? 'Not ranked' : `${l.tied ? '=' : ''}#${l.rank.toLocaleString()} of ${LANGS.length.toLocaleString()}`}</div>
          ${tierChip(l)}</div></div><div class="big">${l.ltdi.toFixed(3)}</div></div></div>
    </div>
    <div class="ipanels">${peoplePanel(l)}${voicePanel(l)}${placePanel(l)}</div>
    <div class="lpanels">${PANEL_ORDER
      .map(k => { const color = (DIMS.find(d => d[0] === k) || [])[2]; return k === 'opps' ? oppPanel(l) : k === 'tech' ? techPanel(l, color) : dataPanel(l, color); }).join('')}</div>
    ${sourcesPanel(l)}
    <p class="note">Something out of date or missing for ${esc(l.name)}? Email <span class="email">${CORRECTIONS_EMAIL}</span> or <a href="${REPO_URL}/issues/new?template=correction.yml&title=${encodeURIComponent(`Correction: ${l.name} [${l.code}] `)}&language=${encodeURIComponent(`${l.name} [${l.code}]`)}" target="_blank" rel="noopener">report a correction on GitHub</a>.</p>`;
  bindMiniMap(l);
  bindHear();
  const ctry = $('#ctry');
  // countries and varieties one line each, until "and N more"
  if (ctry) {
    const names = countryNames(l), fit = () => fitLines(ctry, names.length, k => countryLine(names, false, k), 1);
    fit();
    ctry.onclick = e => { const b = e.target.closest('[data-more]'); if (b) b.dataset.more === '1' ? ctry.innerHTML = countryLine(names, true) : fit(); };
  }
  const vars = $('#vars');
  if (vars) {
    const names = varNames(l), fit = () => fitLines(vars, names.length, k => varietyLine(names, false, k), 1);
    fit();
    vars.onclick = e => { const b = e.target.closest('[data-more]'); if (b) b.dataset.more === '1' ? vars.innerHTML = varietyLine(names, true) : fit(); };
  }
  const mems = $('#mems');
  if (mems) {
    let shown = fitMembers(mems, l.mem);
    mems.onclick = e => { const b = e.target.closest('[data-more]'); if (!b) return;
      if (b.dataset.more === '1') mems.innerHTML = memberLine(l.mem, true, shown); else shown = fitMembers(mems, l.mem); };
  }
  bindTechPanel();
  bindDataPanel();
  $('#view').querySelectorAll('.lpanel button.lp-face').forEach(b => b.onclick = () => {
    const key = b.closest('.lpanel').dataset.panel;
    showPanel(b, panelOpen === key ? null : key);
  });
  const lpsel = $('#lpsel');
  if (lpsel) lpsel.onchange = () => {
    provFocus = lpsel.value || null;
    const sec = $('section.dim.techdim');
    sec.className = sec.className.replace(/ focus-\w+/g, '') + (provFocus ? ' focus-' + provFocus : '');
  };
  navBox('go', 'Search for languages, technologies and more');
}

// The technology panel's drop-downs: each technology's services, Providers (remembered between
// languages) and the sources; Expand all opens every one but the sources, Hide all closes every one (each greyed out when there's nothing to do)
// The data panel's measures that open into their parts (remembered while the page is open)
function bindDataPanel() {
  document.querySelectorAll('section.dim[data-panel="data"] .dtile.dk').forEach(t => t.querySelector('.dt-btn').onclick = () => {
    const open = !dataOpen.has(t.dataset.dk);
    open ? dataOpen.add(t.dataset.dk) : dataOpen.delete(t.dataset.dk);
    t.classList.toggle('open', open); t.querySelector('.dt-btn').setAttribute('aria-expanded', String(open)); t.querySelector('.dt-body').hidden = !open;
  });
}
function bindTechPanel() {
  const sec = $('section.dim.techdim');
  if (!sec) return;
  // a technology's tile opens, with its services, or closes again (remembered while the page is open)
  // one button: Show all while any technology is closed, Hide all once every one is open
  const xall = sec.querySelector('[data-xall]'), tiles = [...sec.querySelectorAll('.dtile.tk')];
  // the provider menu once any technology is open, as only then are services shown; it keeps its place while
  // hidden (on phones it leaves the layout), and a highlight it set goes with it
  const menu = sec.querySelector('#lpsel');
  const label = () => { const all = tiles.every(t => techOpen.has(t.dataset.tk)), any = tiles.some(t => techOpen.has(t.dataset.tk));
    if (xall) xall.textContent = all ? 'Hide all' : 'Show all';
    if (menu) { menu.classList.toggle('off', !any);
      if (!any && menu.value) { menu.value = ''; menu.dispatchEvent(new Event('change')); } } };
  const setOpen = (t, open) => {
    open ? techOpen.add(t.dataset.tk) : techOpen.delete(t.dataset.tk);
    t.classList.toggle('open', open); t.querySelector('.dt-btn').setAttribute('aria-expanded', String(open)); t.querySelector('.dt-body').hidden = !open;
  };
  tiles.forEach(t => t.querySelector('.dt-btn').onclick = () => { setOpen(t, !techOpen.has(t.dataset.tk)); label(); });
  // Show all opens every technology; Hide all closes them again
  if (xall) xall.onclick = () => { tiles.forEach(t => setOpen(t, xall.textContent === 'Show all')); label(); };
  label();
}



