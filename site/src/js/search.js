// ---------------------------------------------------------------- phrase search
// Parses a short phrase ("Africa >1M with translation no speech-to-text", "India no Google translation")
// into Ranking filters (places, families, scripts, tiers, providers, speaker bounds, and per-technology
// statuses) using only the names the site already has: no external service or model.
import {
  $, ALL, CFG, DATA, LANGS, LH, REGION_OF, curRoute, esc, go, people, pickMatches, setNavPhrase, tierOf
} from './core.js';
import { COUNTRY_NAMES, COUNTRY_REGION, FAMILIES, REGIONS, SCRIPTS } from './opportunities.js';
import { PROV_ALL } from './language.js';
import { QUALITY_RULES, TECH_SHORT, TIER_KEYS, matchTechRule } from './ranking.js';

// Lower-case, no accents, "&" as "and", punctuation as spaces: "Côte d’Ivoire" -> "cote d'ivoire"
const asFold = s => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[’‘`]/g, "'").replace(/&/g, ' and ')
  .replace(/[^\p{L}\p{N}']+/gu, ' ').replace(/\s+/g, ' ').trim();
const AS_LANG_NAMES = new Set(ALL.map(l => asFold(l.name)));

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
];
const AS_REGION_EXTRA = [
  ['asia', ['South Asia', 'Rest of Asia']],
  ['asian', ['South Asia', 'Rest of Asia']],
  ['african', ['Africa']],
  ['european', ['Europe']],
  ['america', ['Americas']],
  ['american', ['Americas']],
  ['pacific', ['Oceania']],
];
const AS_COUNTRY_EXTRA = [
  ['usa', 'us'], ['united states of america', 'us'], ['uk', 'gb'], ['britain', 'gb'], ['great britain', 'gb'],
  ['drc', 'cd'], ['democratic republic of the congo', 'cd'], ['congo', 'cd'], ['congo', 'cg'],
  ['ivory coast', 'ci'], ['burma', 'mm'], ['turkey', 'tr'], ['czech republic', 'cz'], ['swaziland', 'sz'], ['east timor', 'tl'],
  ['nigerian', 'ng'], ['indian', 'in'], ['kenyan', 'ke'], ['ethiopian', 'et'], ['ugandan', 'ug'],
  ['ghanaian', 'gh'], ['tanzanian', 'tz'], ['brazilian', 'br'], ['mexican', 'mx'], ['pakistani', 'pk'],
];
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
    add(n, 'country', c);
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
    if (k.length >= 3 && !AS_LANG_NAMES.has(k)) add(k, 'provider', k);
  }
  for (const [p, k] of AS_PROVIDER_EXTRA) if (PROV_ALL[k]) add(p, 'provider', k);
  for (const [k, ps] of Object.entries(AS_TECH_WORDS)) if (CFG.tech.technologies[k]) for (const p of ps) add(p, 'tech', k);
  for (const [k, ps] of Object.entries(AS_STATE_WORDS)) for (const p of ps) add(p, 'state', k);
  for (const p of AS_FILLER) add(p, 'filler', p);
  return AS_LEX;
}
const AS_MAXW = 8;

// Parse a phrase into Ranking filters (supporting mixed tech statuses, speaker ranges, and providers,
// while catching negations before non-tech filters so "non-Latin script" never silently returns Latin).
export function parseSearch(rawText) {
  const { text, min: spkMin, max: spkMax } = asExtractSpeakers(rawText || '');
  const lex = asLexicon(), w = asFold(text).split(' ').filter(Boolean);
  const f = {
    region: new Set(), country: new Set(), family: new Set(), script: new Set(), tier: new Set(),
    provider: null, techRules: new Map(), spkMin, spkMax,
    negated: [], outside: null, rest: [], any: false,
  };
  const tokens = [];  // [{ raw, entries, at }]: at, the word it starts at
  const restAt = [];  // where each word not understood was, so words put back keep their order
  for (let i = 0; i < w.length;) {
    // Handle "non-Latin script" / "non African" where "non" precedes a known non-tech filter
    if (w[i] === 'non' && i + 1 < w.length) {
      let m = Math.min(AS_MAXW, w.length - (i + 1));
      while (m > 0 && !lex.has(w.slice(i + 1, i + 1 + m).join(' '))) m--;
      const next = m > 0 ? lex.get(w.slice(i + 1, i + 1 + m).join(' ')) : null;
      if (next && next.some(([k]) => ['region', 'country', 'family', 'script', 'tier'].includes(k))) {
        f.negated.push('non-' + w.slice(i + 1, i + 1 + m).join(' '));
        i += 1 + m;
        continue;
      }
    }
    let n = Math.min(AS_MAXW, w.length - i);
    while (n > 0 && !lex.has(w.slice(i, i + n).join(' '))) n--;
    if (!n) {
      if (AS_NEG_WORDS.has(w[i])) tokens.push({ raw: w[i], entries: [['neg', w[i]]], at: i });
      else { f.rest.push(w[i]); restAt.push(i); }
      i++;
      continue;
    }
    const phrase = w.slice(i, i + n).join(' ');
    tokens.push({ raw: phrase, entries: lex.get(phrase), at: i });
    i += n;
  }

  // Flag negations immediately preceding non-tech filters ("not Latin script", "outside Africa", "not Nigeria")
  // rather than silently returning the positive set.
  const hits = [];
  for (let i = 0; i < tokens.length; i++) {
    const { raw, entries, at } = tokens[i];
    const isPureNeg = entries.every(([k]) => k === 'neg') || (entries.length === 1 && entries[0][0] === 'state' && entries[0][1] === 'off' && AS_NEG_WORDS.has(raw));
    if (isPureNeg && i + 1 < tokens.length) {
      const next = tokens[i + 1];
      const nextNonTech = next.entries.every(([k]) => ['region', 'country', 'family', 'script', 'tier'].includes(k));
      if (nextNonTech) {
        f.negated.push(`${raw} ${next.raw}`);
        i++;
        continue;
      }
    }
    for (const [k, v] of entries) {
      if (k !== 'neg') hits.push([k, v, raw, at]);
      else { f.rest.push(raw); restAt.push(at); }
    }
  }

  // Status applies to technologies after it (even across a provider name, e.g. "no Google translation"),
  // or to technologies before it if it appears trailing ("translation missing").
  let st = null, since = [];
  const techList = [];
  const used = new Set();  // the quality words that went with a technology
  hits.forEach(([kind, v, raw], i) => {
    if (kind === 'state') {
      if (since.length && !hits.slice(i + 1).some(h => h[0] === 'tech')) { since.forEach(t => { t.st = v; }); used.add(i); }
      else if (hits.slice(i + 1).some(h => h[0] === 'tech')) used.add(i);
      st = v; since = [];
    } else if (kind === 'tech') {
      const t = { k: v, st };
      techList.push(t);
      if (!st) since.push(t);
    } else if (kind === 'provider') {
      if (!f.provider) f.provider = v;
    } else if (kind !== 'filler') {
      f[kind].add(v);
    }
  });
  // a quality word with no technology is left for the language names ("Low German")
  hits.forEach(([kind, v, raw, at], i) => {
    if (kind === 'state' && QUALITY_RULES.includes(v) && !used.has(i)) raw.split(' ').forEach((x, j) => { f.rest.push(x); restAt.push(at + j); });
  });
  f.rest = f.rest.map((x, j) => [restAt[j] ?? 1e9, x]).sort((a, b) => a[0] - b[0]).map(([, x]) => x);
  for (const t of techList) {
    t.st ||= 'on';
    // a quality label only for a technology that has them ("poor keyboards" isn't understood)
    if (QUALITY_RULES.includes(t.st) && !DATA.quality_order.includes(t.k)) { f.unrated = (f.unrated || []).concat(t.k); continue; }
    f.techRules.set(t.k, t.st);
  }
  // Countries outside the regions given are left out, matching Ranking's own filters
  if (f.region.size) {
    for (const c of [...f.country]) {
      if (!f.region.has(REGION_OF[COUNTRY_REGION[c]])) {
        f.country.delete(c);
        f.outside = (f.outside || []).concat(c);
      }
    }
  }
  f.any = f.region.size + f.country.size + f.family.size + f.script.size + f.tier.size + f.techRules.size + (f.provider ? 1 : 0) + (f.spkMin || f.spkMax ? 1 : 0) > 0;
  return f;
}

const asTechName = k => TECH_SHORT[k] || CFG.tech.technologies[k].label;
const asFamLabel = Object.fromEntries(FAMILIES), asScLabel = Object.fromEntries(SCRIPTS), asTierLabel = Object.fromEntries(TIER_KEYS);
const AS_STATE_TEXT = { off: 'none found', pale: 'open source only', on: 'offered', gap: 'no commercial service', good: 'good quality', fair: 'fair quality', low: 'low quality', nm: 'not measured' };

function asSpkInView(l, f) {  // as the Ranking's vSpk: with places given, only the speakers there
  if (!f.region.size && !f.country.size) return l.speakers || 0;
  const inF = c => (!f.country.size || f.country.has(c)) && (!f.region.size || f.region.has(REGION_OF[COUNTRY_REGION[c]]));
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
    && (!f.spkMax || asSpkInView(l, f) <= f.spkMax)
    && [...f.techRules].every(([k, st]) => matchTechRule(l, k, st, f.provider || 'All'));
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
  if (f.provider && !f.techRules.size) push('Provider', PROV_ALL[f.provider]);
  for (const [k, v] of asTechParts(f)) push(k, v);
  if (plain) return items.map(([k, v]) => `${k} ${v}`).join(' · ');
  return items.map(([k, v]) => `<span class="as-k">${esc(k)}</span> ${esc(v)}`).join('<span class="as-sep" aria-hidden="true"> · </span>');
}

function asNotes(f, rawText) {
  const notes = [];
  if (f.negated.length) notes.push(`exclusion not supported: “${esc(f.negated.join(', '))}”`);
  if (f.unrated) notes.push(`no quality labels for ${esc(f.unrated.map(asTechName).join(', '))}`);
  if (f.outside) notes.push(`left out: ${esc(f.outside.map(c => COUNTRY_NAMES[c]).join(', '))} (outside the region given)`);
  if (f.any && f.rest.length) notes.push(`not understood: “${esc(f.rest.join(' '))}”`);
  const same = f.any && pickMatches(rawText).find(({ l }) => asFold(l.name) === asFold(rawText));
  if (same) notes.push(`also a language: <a href="${LH(same.l.code)}">${esc(same.l.name)}</a>`);
  return notes;
}

// Phrase search in the site's search box (#go), on every view
export function wireSearch() {
  setNavPhrase((raw, langHits) => {
    const q = (raw || '').trim();
    if (q.length < 3) return null;
    const f = parseSearch(q);
    if (!f.any) return null;
    const exactLang = langHits.some(({ l }) => asFold(l.name) === asFold(q) || l.code.toLowerCase() === q.toLowerCase());
    // Put the filter suggestion first when there is no exact single-language hit (e.g. "Nigeria no ASR");
    // keep language hits first for single-word collisions like "Tonga".
    const first = !exactLang && (!langHits.length || q.includes(' ') || f.techRules.size > 0 || f.spkMin > 0 || f.spkMax > 0 || !!f.provider);
    const count = LANGS.filter(matchesSearch(f)).length;
    return { hash: rankingHash(f), html: asUnderstood(f), count, first };
  });
  hintSearches();
}
// On Home, the search box's placeholder types out searches it understands, once through, so it's plain the box
// takes a phrase, then rests on AS_DONE, the box's own text everywhere; clicking into the box ends them for the
// visit, and elsewhere, or with reduced motion, the box keeps its own text. Called on
// each view.
// each in plain English, then the short way
const AS_HINTS = [
  'languages with over 10m speakers and no chatbots, or >10m no chatbots',
  'languages in Nigeria in the data only tier, or Nigeria data only tier',
  'Cyrillic-script languages without text-to-speech, or Cyrillic no TTS',
  'languages in Australia with fewer than 100 speakers, or Australia <100',
  'Turkic languages with good speech-to-text, or Turkic good ASR',
  'languages in Mexico with 100k-1m speakers, or Mexico 100k-1m',
  "languages in Africa that don't have machine translation, or Africa no MT",
];
const AS_DONE = 'Search for languages, technologies and more';
let asTyping = null, asHint = 0;
export function typeExamples() {
  clearTimeout(asTyping); asTyping = null;
  const inp = $('#go');
  if (!inp) return;
  const own = inp.getAttribute('aria-label') || 'Search for languages, technologies and more';
  const home = () => ['', 'home'].includes(curRoute().split('?')[0]);
  if (!home() || matchMedia('(prefers-reduced-motion: reduce)').matches) { inp.placeholder = own; return; }
  if (asHint >= AS_HINTS.length) { inp.placeholder = AS_DONE; return; }
  let n = 0, back = false;
  const tick = () => {
    if (!home() || document.activeElement === inp || inp.value) { inp.placeholder = own; asTyping = null; return; }
    const s = AS_HINTS[asHint % AS_HINTS.length];
    n += back ? -1 : 1;
    inp.placeholder = 'Try: ' + s.slice(0, n);
    if (!back && n >= s.length) { back = true; asTyping = setTimeout(tick, 3500); }  // held, to be read
    else if (back && n <= 0) { back = false; if (++asHint >= AS_HINTS.length) { inp.placeholder = AS_DONE; asTyping = null; return; } asTyping = setTimeout(tick, 350); }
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
  inp.addEventListener('focus', () => { clearTimeout(asTyping); asTyping = null; asHint = AS_HINTS.length; inp.placeholder = inp.getAttribute('aria-label') || AS_DONE; });
  inp.addEventListener('blur', () => { if (!inp.value) typeExamples(); });
}

// The guide and a box to try phrases in, at #search (linked from About, under Site features)
let asText = '';
export const searchFromHash = h => { asText = new URLSearchParams(h.split('?')[1] || '').get('q') || ''; };
const AS_EXAMPLES = [
  'Africa >1M with translation no speech-to-text',
  'Nigeria no commercial speech-to-text',
  'India no Google translation',
  'Ethiopic script no OCR',
  'Austronesian over 500k no keyboards',
  'Data only tier Papua New Guinea',
];

export function searchPage() {
  const T = CFG.tech.technologies, tl = k => esc(T[k].label);
  $('#view').innerHTML = `<article class="about asearch">
    <h2>Advanced search</h2>
    <p class="lede">Describe the languages you're looking for in a few words.</p>
    <form id="as-form" role="search" class="as-form"><input type="search" id="as-q" autocomplete="off" spellcheck="false" aria-label="Advanced search" aria-describedby="as-out" placeholder="e.g. Africa &gt;1M with translation no speech-to-text">
      <button type="submit" class="chip" id="as-go">Show in Ranking</button></form>
    <p id="as-out" class="as-out" aria-live="polite"></p>
    <p class="as-ex">Try: ${AS_EXAMPLES.map(x => `<button type="button" class="chip" data-ex="${esc(x)}">${esc(x)}</button>`).join(' ')}</p>
    <h3>Filter types</h3>
    <table class="as-guide"><tbody>
      <tr><th scope="row">Places</th><td>Any country (<i>Nigeria</i>, <i>Papua New Guinea</i>), common demonym (<i>African</i>, <i>Nigerian</i>), or region (${REGIONS.map(r => `<i>${esc(r)}</i>`).join(', ')}).</td></tr>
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
  </article>`;
  const inp = $('#as-q'), out = $('#as-out');
  inp.value = asText;
  const draw = () => {
    asText = inp.value;
    const want = asText.trim() ? `#search?q=${encodeURIComponent(asText.trim()).replace(/%20/g, '+')}` : '#search';
    if (location.hash !== want) history.replaceState(history.state, '', want);
    if (!asText.trim()) { out.innerHTML = ''; $('#as-go').disabled = true; return; }
    const f = parseSearch(asText), langs = f.rest.length ? pickMatches(f.rest.join(' ')) : [];
    $('#as-go').disabled = !f.any && !langs.length;
    const notes = asNotes(f, asText);
    if (f.any) {
      const n = LANGS.filter(matchesSearch(f)).length;
      out.innerHTML = `${asUnderstood(f)}<span class="as-sep" aria-hidden="true"> · </span><b>${n.toLocaleString()} language${n === 1 ? '' : 's'}</b>${notes.length ? `<br><span class="muted">${notes.join('; ')}</span>` : ''}`;
    } else if (notes.length) {
      out.innerHTML = `<span class="muted">${notes.join('; ')}</span>`;
    } else if (langs.length) {
      out.innerHTML = `<span class="as-k">Languages named “${esc(f.rest.join(' '))}”</span> ${langs.slice(0, 6).map(({ l }) => `<a href="${LH(l.code)}">${esc(l.name)}</a>`).join(', ')}${langs.length > 6 ? ', …' : ''}`;
    } else {
      out.innerHTML = `<span class="muted">Nothing recognised in “${esc(asText.trim())}”.</span>`;
    }
  };
  inp.oninput = draw;
  $('#as-form').onsubmit = e => {
    e.preventDefault();
    if (!asText.trim()) return;
    const f = parseSearch(asText);
    if (f.any) go(rankingHash(f));
    else { const m = pickMatches(f.rest.join(' ')); if (m.length) go('lang-' + m[0].l.code); }
  };
  document.querySelector('.as-ex').onclick = e => { const b = e.target.closest('[data-ex]'); if (b) { inp.value = b.dataset.ex; draw(); inp.focus(); } };
  draw();
  if (curRoute().startsWith('search')) inp.focus({ preventScroll: true });
}
