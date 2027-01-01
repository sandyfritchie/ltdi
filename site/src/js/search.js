// ---------------------------------------------------------------- phrase search
// Parses a short phrase ("Africa >1M with translation no speech-to-text", "India no Google translation")
// into Ranking filters (places, families, scripts, tiers, providers, speaker bounds, and per-technology
// statuses) using only the names the site already has: no external service or model.
import {
  $, ALL, CFG, DATA, LANGS, REGION_INFO, curRoute, esc, go, people, setNavPhrase, tierOf, boxText, narrowBox, tightBox
} from './core.js';
import { COUNTRY_NAMES, FAMILIES, REGIONS, TOP_REGIONS, SCRIPTS, countryInRegions } from './opportunities.js';
import { namesWithin, pickMatches } from './names.js';
import { PROV_ALL } from './language.js';
import { QUALITY_RULES, TECH_SHORT, TIER_KEYS, techMatch } from './ranking.js';
import { onMap } from './map.js';
import { mainIds } from './providers.js';

// Lower-case, no accents, "&" as "and", punctuation as spaces: "Côte d’Ivoire" -> "cote d'ivoire"
const asFold = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[’‘`]/g, "'").replace(/&/g, ' and ')
  .replace(/[^\p{L}\p{N}']+/gu, ' ').replace(/\s+/g, ' ').trim();
let asNames = null;  // the languages' names, folded, when a search first needs them
const AS_LANG_NAMES = { has: n => (asNames ??= new Set(ALL.map(l => asFold(l.name)))).has(n) };

const AS_TECH_WORDS = {
  keyboard: ['keyboard', 'keyboards'],
  interface: ['interface', 'interface language', 'ui', 'user interface'],
  locale: ['locale', 'locale data', 'cldr'],
  langid: ['language id', 'language identification', 'langid', 'lid'],
  llm: ['llm', 'llms', 'language model', 'language models', 'chatbot', 'chatbots'],
  mt: ['mt', 'translation', 'machine translation', 'translate'],
  speech_input: ['asr', 'stt', 'speech to text', 'speech recognition', 'transcription'],
  tts: ['tts', 'text to speech', 'speech synthesis'],
  assistant: ['assistant', 'assistants', 'voice assistant', 'voice assistants'],
  proofing: ['spelling', 'spellcheck', 'spell check', 'spelling and grammar', 'grammar', 'proofing'],
  ocr: ['ocr', 'text recognition'],
};
// Compound negated phrases come first in longest-match order, so "no commercial ASR" means "no commercial
// service" (gap) and "no open source ASR" means "none found" (off) instead of inverting to offered/open.
const AS_STATE_WORDS = {
  gap: [
    'no commercial', 'without commercial', 'missing commercial', 'lacking commercial', 'not commercial',
    'no commercial service', 'no commercial services', 'no commercial support', 'unserved', 'no paid',
  ],
  off: [
    'no', 'without', 'not', 'missing', 'lacking', 'lacks', 'none',
    'no open source', 'without open source', 'no open', 'without open', 'no open model', 'no open models',
    // plain English: "languages in Africa that don't have machine translation"
    "don't", "don't have", 'dont', 'dont have', 'do not', 'do not have', "doesn't", "doesn't have", 'doesnt', 'doesnt have',
    'not supported', 'not supported by', 'not offered', 'not offered by', 'not available', 'unsupported', 'unsupported by', 'missing from',
    'does not', 'does not have', 'has no', 'have no', 'with no', 'without any', 'lack', 'lack of',
  ],
  pale: ['open', 'open source', 'open source only', 'only open source', 'open only', 'only open', 'open model', 'open models'],
  on: ['with', 'has', 'have', 'having', 'offered', 'offering', 'commercial', 'supported by', 'from'],
  // quality labels, for the technologies that have them (translation, speech-to-text, OCR, language models)
  good: ['good', 'good quality', 'high quality', 'accurate', 'strong'],
  fair: ['fair', 'fair quality', 'ok', 'okay', 'moderate', 'mediocre', 'average', 'medium quality'],
  low: ['low', 'low quality', 'poor', 'poor quality', 'bad', 'weak', 'inaccurate'],
  nm: ['not measured', 'unmeasured', 'untested', 'not tested'],
};
const AS_NEG_WORDS = new Set(['non', 'not', 'no', 'without', 'outside', 'except', 'excluding', 'exclude']);
const AS_FILLER = [
  'languages', 'language', 'in', 'of', 'the', 'and', 'or', 'but', 'for', 'spoken', 'any', 'only',
  'support', 'supported', 'available', 'tier', 'tiers', 'script', 'scripts', 'a', 'an', 'all', 'by', 'that',
  'speakers', 'speaker', 'people', 'service', 'services',
  'which', 'what', "what's", 'where', 'are', 'is', 'there', 'show', 'me', 'find', 'list', 'to', 'on', 'can', 'do', 'does', 'i', 'my',
];
// Each region's other names (config/m49_regions.csv): M49's own (Western Africa), demonyms (African) and
// acronyms (SSA, SEA, LAC)
const AS_REGION_EXTRA = REGION_INFO.flatMap(({ name, m49, aka }) => [[m49, [name]], ...aka.map(a => [a, [name]])]);
const AS_COUNTRY_EXTRA = [
  ['usa', 'us'], ['us', 'us'], ['united states of america', 'us'], ['uk', 'gb'], ['britain', 'gb'], ['great britain', 'gb'],
  ['england', 'gb'], ['scotland', 'gb'], ['wales', 'gb'], ['uae', 'ae'], ['png', 'pg'], ['holland', 'nl'],
  ['sao tome', 'st'], ['cabo verde', 'cv'], ['macau', 'mo'], ['federated states of micronesia', 'fm'], ['fsm', 'fm'],
  ['drc', 'cd'], ['democratic republic of the congo', 'cd'], ['congo', 'cd'], ['congo', 'cg'],
  ['ivory coast', 'ci'], ['burma', 'mm'], ['turkey', 'tr'], ['czech republic', 'cz'], ['swaziland', 'sz'], ['east timor', 'tl'],
  ['nigerian', 'ng'], ['indian', 'in'], ['kenyan', 'ke'], ['ethiopian', 'et'], ['ugandan', 'ug'],
  ['ghanaian', 'gh'], ['tanzanian', 'tz'], ['brazilian', 'br'], ['mexican', 'mx'], ['pakistani', 'pk'],
];
// short names that are also language codes (uk Ukrainian, usa Usarufa): the country comes first all the same
const AS_COUNTRY_ABBR = new Set(['uk', 'usa', 'us', 'uae', 'drc', 'png', 'sea', 'ssa', 'lac', 'anz', 'fsm']);  // regions' too (sea: Semai)
const AS_PROVIDER_EXTRA = [
  ['azure', 'microsoft'], ['aws', 'amazon'], ['chatgpt', 'openai'], ['gpt', 'openai'],
  ['claude', 'anthropic'], ['gemini', 'google'], ['qwen', 'alibaba'], ['sarvam', 'sarvam'],
  ['sunbird', 'sunbird'], ['lelapa', 'lelapa'], ['mistral', 'mistral'], ['lesan', 'lesan'],
];

const AS_MULT = { k: 1e3, thousand: 1e3, m: 1e6, million: 1e6, mn: 1e6, b: 1e9, billion: 1e9, bn: 1e9 };
function asParseCount(numStr, unit) {
  const n = parseFloat(numStr.replace(/,/g, ''));
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.round(n * (AS_MULT[(unit || '').toLowerCase()] || 1));
}
// Extract speaker-count thresholds before general word tokenisation so ">1M", "over 1 million speakers",
// "under 100k", and "500k-5m" parse cleanly without colliding with language/place names.
function asExtractSpeakers(raw) {
  let text = raw, min = 0, max = 0;
  const NUM = '(\\d+(?:,\\d{3})*(?:\\.\\d+)?)\\s*(thousand|million|billion|mn|bn|k|m|b)?\\b';
  const TAIL = '(?:\\s+(?:speakers?|people))?';
  // Range: "500k-5m", "1 million to 10 million speakers", "between 100k and 1m"
  const reRange = new RegExp(`(?:\\bbetween\\s+)?${NUM}\\s*(?:[-–—]|\\bto\\b|\\band\\b)\\s*${NUM}${TAIL}`, 'gi');
  text = text.replace(reRange, (m, a, au, b, bu) => {
    if (!au && !bu && !/\b(?:speakers?|people)\b/i.test(m)) return m;
    const lo = asParseCount(a, au || bu), hi = asParseCount(b, bu);
    if (lo && hi) { min = Math.min(lo, hi); max = Math.max(lo, hi); return ' '; }
    return m;
  });
  // Lower bound: ">1M", ">= 500k", "over 1 million speakers", "at least 2m", "1m+"
  const reMin1 = new RegExp(`(?:>=?|≥|\\b(?:over|above|at\\s+least|more\\s+than|min(?:imum)?)\\b)\\s*${NUM}${TAIL}`, 'gi');
  text = text.replace(reMin1, (m, a, au) => {
    const v = asParseCount(a, au);
    if (v) { min = Math.max(min, v); return ' '; }
    return m;
  });
  const reMin2 = new RegExp(`\\b${NUM}\\s*\\+${TAIL}`, 'gi');
  text = text.replace(reMin2, (m, a, au) => {
    const v = asParseCount(a, au);
    if (v) { min = Math.max(min, v); return ' '; }
    return m;
  });
  // Upper bound: "<100k", "<= 50k", "under 1 million speakers", "fewer than 10k"
  const reMax = new RegExp(`(?:<=?|≤|\\b(?:under|below|at\\s+most|less\\s+than|fewer\\s+than|max(?:imum)?)\\b)\\s*${NUM}${TAIL}`, 'gi');
  text = text.replace(reMax, (m, a, au) => {
    const v = asParseCount(a, au);
    if (v) { max = max ? Math.min(max, v) : v; return ' '; }
    return m;
  });
  return { text, min, max };
}

let AS_LEX = null;  // phrase -> [[kind, value], ...], built lazily
function asLexicon() {
  if (AS_LEX) return AS_LEX;
  AS_LEX = new Map();
  const add = (p, kind, value) => {
    p = asFold(p);
    if (!p) return;
    if (!AS_LEX.has(p)) AS_LEX.set(p, []);
    const list = AS_LEX.get(p);
    if (!list.some(([k, v]) => k === kind && v === value)) list.push([kind, value]);
  };
  for (const r of REGIONS) add(r, 'region', r);
  for (const [p, rs] of AS_REGION_EXTRA) for (const r of rs) if (REGIONS.includes(r)) add(p, 'region', r);
  for (const [c, n] of Object.entries(COUNTRY_NAMES)) {
    if (!REGIONS.some(r => asFold(r) === asFold(n))) add(n, 'country', c);  // Micronesia: the region (the country is FSM)
    if (/^St\. /.test(n)) add(n.replace(/^St\. /, 'Saint '), 'country', c);
  }
  for (const [p, c] of AS_COUNTRY_EXTRA) if (COUNTRY_NAMES[c] && !AS_LANG_NAMES.has(p)) add(p, 'country', c);
  for (const [f, n] of FAMILIES) add(n, 'family', f);
  // Script by "X script"; by name alone only where no language has that name (Devanagari works; Arabic needs "Arabic script")
  for (const [s, n] of SCRIPTS) {
    add(n + ' script', 'script', s);
    add('script ' + n, 'script', s);
    if (!AS_LANG_NAMES.has(asFold(n))) add(n, 'script', s);
  }
  for (const [k, t] of TIER_KEYS) { add(t + ' tier', 'tier', k); add('tier ' + t, 'tier', k); }
  for (const [k, n] of Object.entries(PROV_ALL)) {
    if (k === 'open') continue;
    add(n, 'provider', k);
    if (k.length >= 3 && !AS_LANG_NAMES.has(k) && !(AS_LEX.get(k) || []).some(([kind]) => kind === 'region')) add(k, 'provider', k);  // sea: Southeast Asia, not Sea AI Lab
  }
  for (const [p, k] of AS_PROVIDER_EXTRA) if (PROV_ALL[k]) add(p, 'provider', k);
  for (const [k, ps] of Object.entries(AS_TECH_WORDS)) if (CFG.tech.technologies[k]) for (const p of ps) add(p, 'tech', k);
  for (const [k, ps] of Object.entries(AS_STATE_WORDS)) for (const p of ps) add(p, 'state', k);
  for (const p of AS_FILLER) add(p, 'filler', p);
  return AS_LEX;
}
const AS_MAXW = 8;

const AS_FILTER_KINDS = new Set(['region', 'country', 'family', 'script', 'tier']);
// How many of the words from i on make the longest phrase the search knows (0: none)
function asPhraseAt(w, i) {
  const lex = asLexicon();
  let n = Math.min(AS_MAXW, w.length - i);
  while (n > 0 && !lex.has(w.slice(i, i + n).join(' '))) n--;
  return n;
}

// The words as phrases the search knows: [{ raw, entries, at }] (at, the word it starts at). Words not
// understood go to rest, and "non-Latin script" or "non African" to negated
function asTokens(w, negated, rest) {
  const tokens = [], entriesAt = (i, n) => asLexicon().get(w.slice(i, i + n).join(' '));
  for (let i = 0; i < w.length;) {
    if (w[i] === 'non') {
      const m = asPhraseAt(w, i + 1);
      if (m && entriesAt(i + 1, m).some(([k]) => AS_FILTER_KINDS.has(k))) {
        negated.push('non-' + w.slice(i + 1, i + 1 + m).join(' '));
        i += 1 + m;
        continue;
      }
    }
    const n = asPhraseAt(w, i);
    if (n) tokens.push({ raw: w.slice(i, i + n).join(' '), entries: entriesAt(i, n), at: i });
    else if (AS_NEG_WORDS.has(w[i])) tokens.push({ raw: w[i], entries: [['neg', w[i]]], at: i });
    else rest.push([i, w[i]]);
    i += n || 1;
  }
  return tokens;
}

// What each phrase stands for: [kind, value, raw, at]. A negation right before a filter other than a technology
// ("not Latin script", "outside Africa", "not Nigeria") goes to negated with it, rather than silently giving
// the positive set
function asHits(tokens, negated, rest) {
  const hits = [];
  const isNegation = ({ raw, entries }) => entries.every(([k]) => k === 'neg')
    || (entries.length === 1 && entries[0][0] === 'state' && entries[0][1] === 'off' && AS_NEG_WORDS.has(raw));
  for (let i = 0; i < tokens.length; i++) {
    const { raw, entries, at } = tokens[i], next = tokens[i + 1];
    if (next && isNegation(tokens[i]) && next.entries.every(([k]) => AS_FILTER_KINDS.has(k))) {
      negated.push(`${raw} ${next.raw}`);
      i++;
      continue;
    }
    for (const [k, v] of entries) {
      if (k !== 'neg') hits.push([k, v, raw, at]);
      else rest.push([at, raw]);
    }
  }
  return hits;
}

// The technologies asked for, each with its status: one applies to the technologies after it (even across a
// provider name, e.g. "no Google translation"), or to those before it if it trails ("translation missing")
function asTechs(hits, rest) {
  const techs = [], used = new Set();  // used: the statuses that went with a technology
  let st = null, since = [];
  hits.forEach(([kind, v], i) => {
    if (kind === 'state') {
      if (hits.slice(i + 1).some(h => h[0] === 'tech')) used.add(i);
      else if (since.length) { since.forEach(t => { t.st = v; }); used.add(i); }
      st = v; since = [];
    } else if (kind === 'tech') {
      const t = { k: v, st };
      techs.push(t);
      if (!st) since.push(t);
    }
  });
  // a quality word with no technology is left for the language names ("Low German")
  hits.forEach(([kind, v, raw, at], i) => {
    if (kind === 'state' && QUALITY_RULES.includes(v) && !used.has(i)) raw.split(' ').forEach((x, j) => rest.push([at + j, x]));
  });
  return techs.map(t => ({ k: t.k, st: t.st || 'on' }));
}

// Parse a phrase into Ranking filters (supporting mixed tech statuses, speaker ranges, and providers,
// while catching negations before non-tech filters so "non-Latin script" never silently returns Latin).
export function parseSearch(rawText) {
  const { text, min: spkMin, max: spkMax } = asExtractSpeakers(rawText || '');
  const f = {
    region: new Set(), country: new Set(), family: new Set(), script: new Set(), tier: new Set(),
    provider: null, techRules: new Map(), spkMin, spkMax,
    negated: [], outside: null, rest: [], any: false,
  };
  const rest = [];  // [where it was, a word not understood], so words put back keep their order
  const hits = asHits(asTokens(asFold(text).split(' ').filter(Boolean), f.negated, rest), f.negated, rest);
  for (const [kind, v] of hits) {
    if (AS_FILTER_KINDS.has(kind)) f[kind].add(v);
    else if (kind === 'provider') f.provider ||= v;
  }
  const techs = asTechs(hits, rest);
  f.rest = rest.sort((a, b) => a[0] - b[0]).map(([, x]) => x);
  for (const { k, st } of techs) {
    // a quality label only for a technology that has them ("poor keyboards" isn't understood)
    if (QUALITY_RULES.includes(st) && !DATA.quality_order.includes(k)) f.unrated = (f.unrated || []).concat(k);
    else f.techRules.set(k, st);
  }
  // "not supported by Claude", with no technology: none of what the provider has
  if (f.provider && !techs.length && hits.some(([kind, v]) => kind === 'state' && v === 'off')) {
    for (const [k, t] of Object.entries(CFG.tech.technologies)) if (mainIds(t, f.provider).length) f.techRules.set(k, 'off');
    f.lacks = true;
  }
  // Countries outside the regions given are left out, matching Ranking's own filters
  if (f.region.size) {
    for (const c of [...f.country]) {
      if (!countryInRegions(c, f.region)) {
        f.country.delete(c);
        f.outside = (f.outside || []).concat(c);
      }
    }
  }
  f.any = !!(f.region.size || f.country.size || f.family.size || f.script.size || f.tier.size || f.techRules.size || f.provider || f.spkMin || f.spkMax);
  return f;
}

const asTechName = k => TECH_SHORT[k] || CFG.tech.technologies[k].label;
const asFamLabel = Object.fromEntries(FAMILIES), asScLabel = Object.fromEntries(SCRIPTS), asTierLabel = Object.fromEntries(TIER_KEYS);
const AS_STATE_TEXT = { off: 'none found', pale: 'open source only', on: 'offered', gap: 'no commercial service', good: 'good quality', fair: 'fair quality', low: 'low quality', nm: 'not measured' };

function asSpkInView(l, f) {  // as the Ranking's vSpk: with places given, only the speakers there
  if (!f.region.size && !f.country.size) return l.speakers || 0;
  const inF = c => (!f.country.size || f.country.has(c)) && countryInRegions(c, f.region);
  const cs = Object.entries(l._cs), here = cs.filter(([c]) => inF(c)), known = here.filter(([, n]) => n);
  if (known.length) return known.reduce((n, [, x]) => n + x, 0);
  return (!cs.length || here.length === cs.length) && l.speakers ? l.speakers : 0;
}
export function matchesSearch(f) {
  return l => (!f.region.size || [...f.region].some(r => l._rg.has(r)))
    && (!f.country.size || [...f.country].some(c => l._cc.has(c)))
    && (!f.tier.size || f.tier.has(tierOf(l)[0]))
    && (!f.family.size || f.family.has(String(l._gp[0])))
    && (!f.script.size || l._sc.some(s => f.script.has(s)))
    && (!f.spkMin || asSpkInView(l, f) >= f.spkMin)
    && (!f.spkMax || (!!l.speakers && asSpkInView(l, f) <= f.spkMax))  // as the Ranking: an upper limit only counts known counts
    && techMatch(l, f.techRules, f.provider || 'All');
}

export function rankingHash(f) {
  const q = new URLSearchParams();
  if (f.region.size) q.set('r', [...f.region].join('|'));
  if (f.country.size) q.set('c', [...f.country].join(','));
  if (f.tier.size) q.set('tier', [...f.tier].join(','));
  if (f.family.size) q.set('fam', [...f.family].map(x => DATA.gnodes[x][0]).join(','));
  if (f.script.size) q.set('sc', [...f.script].join(','));
  if (f.provider) q.set('p', f.provider);
  if (f.spkMin) q.set('smin', String(f.spkMin));
  if (f.spkMax) q.set('smax', String(f.spkMax));
  if (f.techRules.size) {
    const states = [...new Set(f.techRules.values())];
    const single = states.length === 1 && ['on', 'pale', 'off'].includes(states[0]) ? states[0] : null;
    if (single) {
      q.set('tech', [...f.techRules.keys()].join(','));
      if (single !== 'off') q.set('ts', { pale: 'open', on: 'offered' }[single]);
    } else {
      q.set('tr', [...f.techRules].map(([k, st]) => `${k}:${st}`).join(','));
    }
  }
  return 'ranking?' + q.toString().replace(/%2C/g, ',').replace(/%7C/g, '|').replace(/%3A/g, ':');
}

function asTechParts(f) {
  // Group technologies that share a status ("Translation and Speech-to-text none found"), preserving order
  const groups = [];
  for (const [k, st] of f.techRules) {
    const g = groups.find(x => x.st === st);
    if (g) g.ks.push(k); else groups.push({ st, ks: [k] });
  }
  const joinAnd = xs => xs.length <= 1 ? xs[0] : xs.slice(0, -1).join(', ') + ' and ' + xs[xs.length - 1];
  return groups.map(({ st, ks }) => {
    const names = joinAnd(ks.map(asTechName));
    const stText = f.provider && st === 'off' ? `not in ${PROV_ALL[f.provider]}` : f.provider && st === 'on' ? `in ${PROV_ALL[f.provider]}`
      : f.provider && QUALITY_RULES.includes(st) ? `${AS_STATE_TEXT[st]} in ${PROV_ALL[f.provider]}` : AS_STATE_TEXT[st];
    return [names, stText];
  });
}

function asUnderstood(f, plain = false) {
  const spk = f.spkMin && f.spkMax ? `${people(f.spkMin)}–${people(f.spkMax)}`
    : f.spkMin ? `≥ ${people(f.spkMin)}` : f.spkMax ? `≤ ${people(f.spkMax)}` : '';
  const items = [];
  const push = (k, v) => { if (v) items.push([k, v]); };
  if (f.region.size) push(f.region.size > 1 ? 'Regions' : 'Region', [...f.region].join(', '));
  if (f.country.size) push(f.country.size > 1 ? 'Countries' : 'Country', [...f.country].map(c => COUNTRY_NAMES[c]).join(', '));
  if (f.family.size) push(f.family.size > 1 ? 'Families' : 'Family', [...f.family].map(x => asFamLabel[x]).join(', '));
  if (f.script.size) push(f.script.size > 1 ? 'Scripts' : 'Script', [...f.script].map(s => asScLabel[s]).join(', '));
  if (f.tier.size) push(f.tier.size > 1 ? 'Tiers' : 'Tier', [...f.tier].map(k => asTierLabel[k]).join(', '));
  if (spk) push('Speakers', spk);
  if (f.provider && (!f.techRules.size || f.lacks)) push(f.lacks ? 'Not supported by' : 'Provider', PROV_ALL[f.provider]);
  if (!f.lacks) for (const [k, v] of asTechParts(f)) push(k, v);
  if (plain) return items.map(([k, v]) => `${k} ${v}`).join(' · ');
  return items.map(([k, v]) => `<span class="as-k">${esc(k)}</span> ${esc(v)}`).join('<span class="as-sep" aria-hidden="true"> · </span>');
}


// An unfinished place, family or script at the end of a search ("indon", "south af"): the search finished with
// the shortest name it could be, as the language names are matched while typing
const AS_COMPLETES = new Set(['region', 'country', 'family', 'script']);
function asComplete(q) {
  const lex = asLexicon(), w = asFold(q).split(' ').filter(Boolean);
  for (let n = Math.min(3, w.length); n >= 1; n--) {
    const frag = w.slice(-n).join(' ');
    if (frag.length < 3 || lex.has(frag)) continue;
    let best = null;
    for (const [k, list] of lex) if (k.length > frag.length && k.startsWith(frag) && list.some(([kind]) => AS_COMPLETES.has(kind)) && (!best || k.length < best.length)) best = k;
    if (best) return { text: [...w.slice(0, -n), best].join(' '), frag };
  }
  return null;
}
// The words of a search that no filter or language name took up ("endangered languages in India"), said beside
// what it does find rather than dropped without a word; not the last one while it could still be a filter's name
function asUnused(f, raw, used) {
  const rest = f.rest.filter(w => !used.includes(w)), last = rest[rest.length - 1];
  if (last && !/\s$/.test(raw) && asFold(raw).endsWith(last) && [...asLexicon().keys()].some(k => k.startsWith(last))) rest.pop();
  return [...rest, ...f.negated];
}
const SEARCH_VIEWS = { map: { name: 'Map' }, charts: { name: 'Charts', all: true }, opportunities: { name: 'Opportunities', all: true } };  // all: a provider there doesn't leave languages out
// Phrase search in the site's search box (#go), on every view
export function wireSearch() {
  setNavPhrase((raw, langHits) => {
    const q = (raw || '').trim();
    if (q.length < 3 && !AS_COUNTRY_ABBR.has(q.toLowerCase())) return null;  // two letters: only uk and us
    let f = parseSearch(q), part = null;
    if (!f.any || f.rest.length) {  // not all understood: perhaps a name still being typed
      const c = asComplete(q), g = c && parseSearch(c.text);
      if (g && g.any && !g.rest.length) { f = g; part = c; }
    }
    // languages it names besides ("Swahili" in "best ASR for Swahili") come first, for their pages
    const [named, used] = langHits.length ? [[], []] : namesWithin(f.rest);
    if (!f.any) return named.length ? { named } : null;
    const unused = asUnused(f, raw, used), note = [...used.length ? [used.join(' ')] : [], ...unused];
    const exactLang = langHits.some(({ l }) => asFold(l.name) === asFold(q) || (l.code.toLowerCase() === q.toLowerCase() && !AS_COUNTRY_ABBR.has(q.toLowerCase())));
    // Put the filter suggestion first when there is no exact single-language hit (e.g. "Nigeria no ASR");
    // keep language hits first for single-word collisions like "Tonga".
    // an unfinished name: first, unless a language's name starts the same way (indon: Indonesian, then Indonesia)
    const first = named.length ? false : part ? !langHits.some(({ l }) => asFold(l.name).startsWith(part.frag))
      : !exactLang && (!langHits.length || q.includes(' ') || !f.rest.length || f.techRules.size > 0 || f.spkMin > 0 || f.spkMax > 0 || !!f.provider);  // a word that is all filter (Ghana) puts the filter first too
    const second = !first && !!part;
    const html = asUnderstood(f) + (note.length ? ` <span class="as-no">ignoring “${esc(note.join(' '))}”</span>` : '');
    const by = named.length ? { named } : {};
    const count = LANGS.filter(matchesSearch(f)).length;
    // On the Map, Charts and Opportunities, a search using only that view's own filters (places, tiers, families,
    // scripts, a provider) filters that view; one with technologies or speakers, which only
    // the Ranking has, opens the Ranking
    const here = curRoute().split('?')[0], v = SEARCH_VIEWS[here];
    if (v && !f.techRules.size && !f.spkMin && !f.spkMax)
      return { hash: rankingHash(f).replace(/^ranking/, here), tag: '', html, count: LANGS.filter(matchesSearch(v.all ? { ...f, provider: null } : f)).filter(l => here !== 'map' || onMap(l)).length, first, second, ...by };
    // the label says where a search goes only when it leaves the page: on the Ranking, none
    return { hash: rankingHash(f), tag: here === 'ranking' ? '' : 'Filter Ranking', html, count, first, second, ...by };
  });
  hintSearches();
}
// On Home, the search box's placeholder types out searches it understands, once through, so it's plain the box
// takes a phrase, then rests on AS_DONE, the box's own text everywhere; clicking into the box ends them for the
// visit, and elsewhere, or with reduced motion, the box keeps its own text. Called on
// each view.
// each in plain English, and the short way, which a phone shows (the long one wouldn't fit its box)
const AS_HINTS = [
  ['languages with 10m+ speakers and no chatbots', '>10m no chatbots'],
  ['Nigerian languages in the data only tier', 'Nigeria data only tier'],
  ['Cyrillic languages with no text-to-speech', 'Cyrillic no TTS'],
  ['languages in Australia with under 100 speakers', 'Australia <100'],
  ['Turkic languages with good speech-to-text', 'Turkic good ASR'],
  ['Mexican languages with 100k-1m speakers', 'Mexico 100k-1m'],
  ['African languages with no machine translation', 'Africa no MT'],
];
const AS_DONE = 'Search for languages, technologies and more';
let asTyping = null, asHint = 0;
export function typeExamples() {
  clearTimeout(asTyping); asTyping = null;
  const inp = $('#go');
  if (!inp) return;
  const own = boxText(inp.getAttribute('aria-label') || AS_DONE);
  const home = () => ['', 'home'].includes(curRoute().split('?')[0]);
  if (!home() || tightBox() || matchMedia('(prefers-reduced-motion: reduce)').matches) { inp.placeholder = own; return; }
  if (asHint >= AS_HINTS.length) { inp.placeholder = boxText(AS_DONE); return; }
  let n = 0, back = false;
  const tick = () => {
    if (!home() || document.activeElement === inp || inp.value) { inp.placeholder = own; asTyping = null; return; }
    const s = AS_HINTS[asHint % AS_HINTS.length][narrowBox() ? 1 : 0];
    n += back ? -1 : 1;
    inp.placeholder = 'Try: ' + s.slice(0, n);
    if (!back && n >= s.length) { back = true; asTyping = setTimeout(tick, 3500); }  // held, to be read
    else if (back && n <= 0) { back = false; if (++asHint >= AS_HINTS.length) { inp.placeholder = boxText(AS_DONE); asTyping = null; return; } asTyping = setTimeout(tick, 350); }
    else asTyping = setTimeout(tick, back ? 12 : 28);
  };
  inp.placeholder = 'Try: ';
  asTyping = setTimeout(tick, 500);
}
let asWired = false;
function hintSearches() {
  const inp = $('#go');
  if (!inp || asWired) return;
  asWired = true;
  // clicking into the box ends the examples for the visit: they don't start again on leaving it
  inp.addEventListener('focus', () => { clearTimeout(asTyping); asTyping = null; asHint = AS_HINTS.length; inp.placeholder = boxText(inp.getAttribute('aria-label') || AS_DONE); });
  inp.addEventListener('blur', () => { if (!inp.value) typeExamples(); });
}

// Sample searches, on Home and the Search guide: a click runs each; a mix of one, two and three conditions,
// and a language by name (its page)
const SAMPLE_SEARCHES = [
  'languages in Africa with over 1m speakers but no speech-to-text',
  'Austronesian languages with good translation',
  'languages in India with text-to-speech from Google',
  'languages in Oceania in the data only tier',
  'Ethiopic-script languages with keyboards',
  ['Quechua', '#lang-qu'],
];
const SS_ICON = '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><circle cx="8" cy="8" r="6.8"/><path d="M6.1 6.2a2 2 0 1 1 2.8 1.8c-.6.3-.9.7-.9 1.3v.4"/><circle cx="8" cy="11.6" r=".35" fill="currentColor"/></svg>';  // a question mark: these are questions put to the data
export const sampleSearches = () => `<div class="home-asks">${SAMPLE_SEARCHES.map(e => {
  const [q, h] = Array.isArray(e) ? e : [e, '#' + rankingHash(parseSearch(e))];
  return `<a class="home-cta home-ask" href="${esc(h)}">${SS_ICON}<span>${esc(q[0].toUpperCase() + q.slice(1)).replace(/-/g, '\u2011')}</span></a>`;  // hyphens that don't break a line
}).join('')}</div>`;

// The Search guide, at #search: what the search box understands, then sample searches. An old address with a
// search in it (#search?q=…) opens what the search finds.
let asText = '';
export const searchFromHash = h => { asText = new URLSearchParams(h.split('?')[1] || '').get('q') || ''; };
export function searchPage() {
  if (asText.trim()) {
    // a language it names, else its filters, else the closest name
    const f = parseSearch(asText), [named] = pickMatches(asText).length ? [[]] : namesWithin(f.rest), m = f.any ? null : pickMatches(asText);
    asText = '';
    if (named.length) return go('lang-' + named[0].code);
    if (f.any) return go(rankingHash(f));
    if (m && m.length) return go('lang-' + m[0].l.code);
  }
  const T = CFG.tech.technologies, tl = k => esc(T[k].label);
  $('#view').innerHTML = `<article class="about asearch">
    <h2>Search guide</h2>
    <h3>Filters</h3>
    <table class="as-guide"><tbody>
      <tr><th scope="row">Places</th><td>Any country (<i>Nigeria</i>, <i>Papua New Guinea</i>), common demonym (<i>African</i>, <i>Nigerian</i>), or UN M49 region (${TOP_REGIONS.map(r => `<i>${esc(r)}</i>`).join(', ')}) and sub-region (<i>West Africa</i>, <i>South Asia</i>, <i>Southeast Asia</i> or <i>SEA</i>, <i>Sub-Saharan Africa</i> or <i>SSA</i>).</td></tr>
      <tr><th scope="row">Speakers</th><td>Thresholds like <i>&gt;1M</i>, <i>over 1 million speakers</i>, <i>under 100k</i>, or ranges like <i>500k–5m</i>.</td></tr>
      <tr><th scope="row">Families</th><td>Language families, such as <i>Austronesian</i>, <i>Atlantic-Congo</i> or <i>Sino-Tibetan</i>.</td></tr>
      <tr><th scope="row">Scripts</th><td>A script's name followed by "script" (<i>Arabic script</i>, <i>Ethiopic script</i>), or alone where no language shares the name (<i>Devanagari</i>).</td></tr>
      <tr><th scope="row">Tiers</th><td>A tier followed by "tier": ${TIER_KEYS.map(([, t]) => `<i>${esc(t)} tier</i>`).join(', ')}.</td></tr>
      <tr><th scope="row">Technologies</th><td>${tl('keyboard')}, ${tl('interface')}, ${tl('locale')}, ${tl('langid')}, ${tl('llm')} (<i>LLM</i>), ${tl('mt')} (<i>MT</i>), ${tl('speech_input')} (<i>ASR</i>), ${tl('tts')} (<i>TTS</i>), ${tl('assistant')}, ${tl('proofing')}, <i>OCR</i>.</td></tr>
      <tr><th scope="row">Status</th><td><i>no</i> or <i>without</i>: none found. <i>no commercial</i>: none found or open source only. <i>open source</i>: open source only. <i>with</i>: offered.</td></tr>
      <tr><th scope="row">Quality</th><td><i>good</i>, <i>fair</i> or <i>poor</i> (or <i>low</i>), and <i>not measured</i>, for ${tl('mt')}, ${tl('speech_input')}, OCR and ${tl('llm')}: e.g. <i>Africa poor ASR</i>, <i>India good translation</i>.</td></tr>
      <tr><th scope="row">Providers</th><td>Any tracked provider (<i>Google</i>, <i>Azure</i>, <i>Amazon</i>, <i>Meta</i>, <i>Mistral</i>, …), e.g. <i>India no Google translation</i>.</td></tr>
    </tbody></table>
    <p>Several places, families, scripts or tiers widen the search: e.g. <i>Ghana Togo</i> finds languages spoken in either country. Several technologies narrow it: <i>no translation no speech-to-text</i> finds languages missing both.</p>
    <h3>Sample searches</h3>
    ${sampleSearches()}
  </article>`;
}
