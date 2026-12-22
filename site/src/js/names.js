// ---------------------------------------------------------------- names
// Finding a language by name: its own, its autonym, other names, codes and varieties, whatever the accents, and
// the nearest names to a misspelt one. tests/js/search.mjs has the searches this must get right.
import { ALL } from './core.js';

// A name as it's compared: lower case, without accents or vowel points (Tsimané, עִבְרִית), special Latin letters
// as plain ones (Ɓ, ŋ), punctuation as spaces. The signs of Indic scripts stay: they're part of the word
const LETTERS = { 'ɓ': 'b', 'ɗ': 'd', 'ɖ': 'd', 'đ': 'd', 'ð': 'd', 'ɛ': 'e', 'ə': 'e', 'ǝ': 'e', 'ƒ': 'f', 'ɣ': 'g', 'ɠ': 'g', 'ħ': 'h', 'ı': 'i', 'ɨ': 'i', 'ɩ': 'i', 'ƙ': 'k', 'ł': 'l', 'ŋ': 'n', 'ɲ': 'n', 'ɔ': 'o', 'ø': 'o', 'ʉ': 'u', 'ʋ': 'v', 'ƴ': 'y', 'ß': 'ss', 'æ': 'ae', 'œ': 'oe' };
const LETTER_RE = new RegExp(`[${Object.keys(LETTERS).join('')}]`, 'g');
export const fold = s => (s || '').normalize('NFD').replace(/[\u0300-\u036f\u0591-\u05c7\u064b-\u065f\u0670]/g, '').normalize('NFC')
  .toLowerCase().replace(LETTER_RE, c => LETTERS[c]).replace(/['’‘`´ʼʻʿʾꞌ]/g, '').replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ').trim();

// Any other English name LinguaMeta records ("Cantonese" finds Yue Chinese, "Buryat" the Buriat languages)
export const altNames = l => l._alt ??= (l.alt ? l.alt.split('|') : []);
// and its varieties' names ("Egba" finds Yoruba): a word of one starting with what's typed, three letters or more
export const varNames = l => l.vn ? (l._vn ??= l.vn.split(';').sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }))) : [];
const varHit = (l, q) => q.length >= 3 ? varNames(l).find(v => ` ${fold(v)}`.includes(' ' + q)) : undefined;
// its other names, each as written and as compared; l.sn: names only the search knows (config/search_names.csv)
const others = l => l._others ??= [...(l.autonym || '').split(' · '), ...altNames(l), ...(l.sn ? l.sn.split('|') : [])].filter(Boolean).map(n => [n, fold(n)]);
const ownName = l => l._fold ??= fold(l.name);

// How a language answers to a name (folded): [how closely, 0 best; the other name or variety it was found by].
// Null: it doesn't
export function nameHit(l, q) {
  if (!q) return null;
  const n = ownName(l), o = others(l), word = x => ` ${x} `.includes(` ${q} `), starts = x => ` ${x}`.includes(' ' + q);
  const by = f => (o.find(([, x]) => f(x)) || [])[0];
  let a;
  if (n === q) return [0];
  if (l.code.toLowerCase() === q || l.iso_639_3 === q) return [1];
  if ((a = by(x => x === q))) return [2, a];
  if (word(n)) return [3];
  if (starts(n)) return [3.5];
  if ((a = by(word))) return [4, a];
  if ((a = by(starts))) return [5, a];
  if ((a = varHit(l, q))) return [6, a];
  if (n.includes(q)) return [7];
  if ((a = by(x => x.includes(q)))) return [8, a];
  return null;
}
export const matches = (l, q) => !!nameHit(l, fold(q));
// "also Cantonese", "including Egba": the name a language was found by, where it isn't its own name or autonym
export const alsoText = (l, hit) => !hit || !hit[1] || (l.autonym || '').split(' · ').includes(hit[1]) ? null : `${hit[0] === 6 ? 'including' : 'also'} ${hit[1]}`;
export const altHit = (l, q) => alsoText(l, nameHit(l, fold(q)));

// Edits between two names (a letter added, dropped, changed or two swapped), up to max
function edits(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let p2 = [], p = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const c = [i]; let low = i;
    for (let j = 1; j <= b.length; j++) {
      c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) c[j] = Math.min(c[j], p2[j - 2] + 1);
      if (c[j] < low) low = c[j];
    }
    if (low > max) return max + 1;
    [p2, p] = [p, c];
  }
  return p[b.length];
}
// The languages with the nearest names to one that nothing matches ("Yourba"): one slip in a name of four to
// seven letters, two in a longer one; the nearest first, then the most spoken
export function nearNames(raw, among = ALL) {
  const q = fold(raw), max = q.length < 4 ? 0 : q.length < 8 ? 1 : 2, out = [];
  if (!max) return out;
  for (const l of among) {
    let best = edits(q, ownName(l), max), by = null;
    for (const [n, x] of others(l)) { const d = edits(q, x, max); if (d < best) { best = d; by = n; } }
    if (best <= max) out.push({ l, d: best, also: alsoText(l, [2, by]) });
  }
  return out.sort((a, b) => a.d - b.d || (b.l.speakers || 0) - (a.l.speakers || 0)).slice(0, 6);
}
// The search box's languages for a name, the closest first: 12 at most. Where it's another name of some languages,
// and a word of others' names or the start of them, the most spoken come first, a whole name counting for more
// than a word and a word for more than a start ("Akan": Twi; "Pidgin": Nigerian Pidgin before Hawai'i's, whose
// autonym it is; "Romani": the Romani languages before Romanian)
export function pickMatches(raw) {
  const q = fold(raw), weight = ([, h, l]) => (l.speakers || 0) * ({ 2: 1000, 3: 100 }[h[0]] || 1);
  return ALL.map(l => [0, nameHit(l, q), l]).filter(([, h]) => h).map(([, h, l]) => [h[0] === 2 ? 3 : Math.floor(h[0]), h, l])
    .sort((x, y) => x[0] - y[0] || weight(y) - weight(x)).slice(0, 12)
    .map(([, h, l]) => ({ l, also: alsoText(l, h) }));
}
// Languages named within a longer search ("best ASR for Swahili"), by a whole name; words: those that aren't
// filters. The longest name wins, and each word is used once: [[language, ...], the words used]
let NAMED = null;
export function namesWithin(words) {
  if (!NAMED) {
    NAMED = new Map();
    for (const l of ALL) for (const n of new Set([ownName(l), ...others(l).map(([, x]) => x)])) NAMED.has(n) ? NAMED.get(n).push(l) : NAMED.set(n, [l]);
  }
  const w = words.map(fold), found = [], used = new Set();
  for (let n = Math.min(4, w.length); n; n--) for (let i = 0; i + n <= w.length; i++) {
    const at = [...Array(n).keys()].map(j => i + j), name = at.map(j => w[j]).join(' ');
    if (name.length < 3 || at.some(j => used.has(j)) || !NAMED.has(name)) continue;
    at.forEach(j => used.add(j));
    // the language of that very name alone, else the most spoken of those also called it
    const ls = NAMED.get(name), own = ls.filter(l => ownName(l) === name);
    found.push(...(own.length ? own : ls).slice().sort((a, b) => (b.speakers || 0) - (a.speakers || 0)).slice(0, 3));
  }
  return [[...new Set(found)], words.filter((x, i) => used.has(i))];
}
