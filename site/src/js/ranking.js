// ---------------------------------------------------------------- ranking
import {
  $, BY, CFG, DATA, LANGS, LH, TOP, bestMeasured, countryPool, csvText, dict, download, esc, go, navBox, need, people, qualityName, rawText, setNavFilter, tierChip,
  tierOf, topOpps, qualityMark
} from './core.js';
import {
  COUNTRY_NAMES, FAMILIES, REGIONS, SCRIPTS, countryPicker, countrySel, famSel, familyPicker, inView, scriptPicker, scriptSel, narrowed, prio, pruneCountries, rankLabel,
  rankTitle, regionPicker, peopleIn, regionSel, vOn, vSpk, weight, wireCountries, filterBar, setRefilter, anyFilter, clearFilters, keepPop, notePop
} from './opportunities.js';
import { PROV_ALL, SVC, TICON, famName, CHEV } from './language.js';
import { TIERC } from './map.js';
import { mainIds, offeredBy, ownOffers, provMissing, provider, providerSelect, setProvider } from './providers.js';
import { drawTotals } from './routing.js';
import { altHit, matches, nearNames } from './names.js';
let query = '', rankAll = false, rankShown = 100, sortBy = 'rank', sortDir = 1, sortChosen = false;  // until a column is chosen: by rank, or by speakers with a region or country chosen
export const tierSel = new Set();  // tiers shown in the ranking; empty means all
let showGaps = false;       // only languages with something in the Gaps column
// UNESCO's levels as LinguaMeta gives them; "extinct" covers languages LTDI keeps out of the ranking
const END_LEVELS = [['not_endangered', 'Not endangered'], ['vulnerable', 'Vulnerable'], ['definitely_endangered', 'Definitely endangered'],
  ['severely_endangered', 'Severely endangered'], ['critically_endangered', 'Critically endangered'], ['revitalizing', 'Revitalizing'],
  ['extinct', 'Extinct'], ['none', 'Not assessed']];
export const END_LABEL = Object.fromEntries(END_LEVELS);
export const endKey = l => l.extinct ? 'extinct' : l.endangerment || 'none';
// Tiers ([tiers] in the methodology): score cut-offs for the top three, then stages by what's recorded
export const TIER_KEYS = [...DATA.config.tiers.cutoffs.map(([k, t]) => [k, t]), ...DATA.config.tiers.stages];
export const TIER_LABEL = dict(TIER_KEYS);
// The filters as words, for a headline, so none is forgotten: "Medium-tier languages of Africa"; with none
// chosen, none ("languages", or "all languages")
const TIER_WORD = { vh: 'Very-high-tier', h: 'High-tier', m: 'Medium-tier', lc: 'Commercial-tier', lk: 'Keyboard-only', lo: 'Open-only', ld: 'Data-only', ln: 'Unrecorded' };
export function filterScope(none = 'languages') {
  const list = xs => xs.length > 3 ? `${xs.slice(0, 2).join(', ')} and ${xs.length - 2} more` : xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}` : xs[0];
  const tiers = TIER_KEYS.map(([k]) => k).filter(k => tierSel.has(k)).map(k => TIER_WORD[k] || TIER_LABEL[k]);
  const where = countrySel.size ? [...countrySel].map(c => COUNTRY_NAMES[c] || c.toUpperCase()) : [...regionSel];
  return `${tiers.length ? `${list(tiers)} languages` : famSel.size || scriptSel.size || where.length ? 'languages' : none}${where.length ? ` of ${list(where)}` : ''}`;
}
// what each tier means, on hover: the score range for the top three, what's recorded for the stages
export const TIER_DESC = Object.fromEntries([...DATA.config.tiers.cutoffs.map(([k, t, c], i, a) => [k, `${t}: LTDI ${c.toFixed(2)}${i ? `–${a[i - 1][2].toFixed(2)}` : ' and above'}`]),
  ...DATA.config.tiers.stages.map(([k, t, d]) => [k, `${t}: ${d.charAt(0).toLowerCase() + d.slice(1)}`])]);
// A drop-down of tick boxes, so several values can be chosen at once (Medium and Low, say)
// With find (its placeholder), a long list with a search box, as for countries: what's typed is kept in
// MSEL_Q while the list is drawn again; each option's search text is its name and any other names (opts[4])
export const MSEL_Q = {};
export function msel(id, sel, opts, none, all, prefix, clear, find) {
  const label = !sel.size ? none : sel.size === opts.length && all ? all
    : prefix + opts.filter(([k]) => sel.has(k)).map(([, t]) => t).join(', ');
  const q = (MSEL_Q[id] || '').trim().toLowerCase(), names = (t, aka = []) => [t, ...aka].join(' ').toLowerCase();
  return `<details class="msel" id="${id}"><summary aria-label="${esc(none)}">${esc(label)}</summary><div class="msel-pop${find ? ' long' : ''}">
    ${find ? `<input type="search" class="msel-find" placeholder="${esc(find)}" aria-label="${esc(find)}" value="${esc(MSEL_Q[id] || '')}">` : ''}
    ${opts.map(([k, t, mark, after = '', aka]) => `<label${find ? ` data-name="${esc(names(t, aka))}"${q && !names(t, aka).includes(q) && !sel.has(k) ? ' hidden' : ''}` : ''}><input type="checkbox" value="${k}"${sel.has(k) ? ' checked' : ''}>${mark}${esc(t)}${after}</label>`).join('')}
    ${sel.size ? `<button type="button" class="msel-clear">${esc(clear)}</button>` : ''}</div></details>`;
}
export const tierPicker = () => msel('tiersel', tierSel, TIER_KEYS.map(([k, t]) => [k, t, `<i style="background:var(${TIERC[k]})"></i>`]),
  'All tiers', 'All tiers', '', 'Show all tiers');
// Wire a drop-down: ticking updates the set, redraws, and keeps the drop-down open
export function wireMsel(wrap, make, sel, size, draw) {
  const d = $(`#${wrap} details`);
  // the picker is drawn again (and often the whole view): focus goes back to the box just ticked, or to
  // the picker's button after Clear, so a keyboard user carries on where they were
  const refocus = sel => { const el = document.querySelector(`#${wrap} ${sel}`); if (el) el.focus({ preventScroll: true }); };
  const find = d.querySelector('.msel-find');
  if (find) {  // filters as you type; Enter ticks the first shown
    find.oninput = () => {
      MSEL_Q[d.id] = find.value; const q = find.value.trim().toLowerCase();
      d.querySelectorAll('label[data-name]').forEach(lab => { lab.hidden = !!q && !lab.dataset.name.includes(q) && !lab.querySelector('input').checked; });
    };
    d.ontoggle = () => { if (d.open && document.activeElement !== find) find.focus(); };
    find.onkeydown = e => {
      if (e.key !== 'Enter') return;
      e.preventDefault();
      const first = [...d.querySelectorAll('label[data-name]')].find(lab => !lab.hidden && !lab.querySelector('input').checked);
      if (first) { const box = first.querySelector('input'); box.checked = true; box.dispatchEvent(new Event('change', { bubbles: true })); }
    };
  }
  d.onchange = e => {
    if (e.target.type !== 'checkbox') return;
    if (e.target.checked) { sel.add(e.target.value); delete MSEL_Q[d.id]; } else sel.delete(e.target.value);
    if (size && sel.size === size) sel.clear();
    if (sel === regionSel) pruneCountries();
    const box = `input[value="${CSS.escape(e.target.value)}"]`;
    notePop(wrap); $(`#${wrap}`).innerHTML = make(); $(`#${wrap} details`).open = true; keepPop(wrap); wireMsel(wrap, make, sel, size, draw);
    Promise.resolve(draw()).then(() => refocus(box));  // (some views draw once their files arrive)
  };
  d.onclick = e => { if (e.target.closest('.msel-clear')) { sel.clear(); delete MSEL_Q[d.id]; $(`#${wrap}`).innerHTML = make(); wireMsel(wrap, make, sel, size, draw);
    Promise.resolve(draw()).then(() => refocus('summary')); } };
}
// The technology filter: each technology its own status (offered, open source only, none found; from a
// phrase, also "no commercial"), shown on its icon as in the Technology support column. Every technology
// given a status must have it. Addresses carry it as tr=mt:on,speech_input:off, or tech=mt&ts=open for one status.
// From a phrase, a technology with quality labels can also want a label: good, fair, low, or nm (offered, not
// measured), as its icon's mark shows it (for one provider: its own best measured service's)
export const techRules = new Map();  // tech -> 'off' | 'pale' | 'on' | 'gap' | 'good' | 'fair' | 'low' | 'nm'
export const QUALITY_RULES = ['good', 'fair', 'low', 'nm'];
export const setTechRules = entries => { techRules.clear(); for (const [k, st] of entries) techRules.set(k, st); };
export let spkMin = 0, spkMax = 0;  // a range, from a search ("10m+")
export const setSpkRange = (lo, hi) => { spkMin = lo || 0; spkMax = hi || 0; };
// The speakers menu: bands, any number ticked, and the languages with no count. A band holds counts above its
// lower end, up to and including its upper end (0–10: 10 or fewer)
export const spkSel = new Set();
export const SPK_BANDS = [['8', '100M+', 1e8, Infinity], ['7', '10M–100M', 1e7, 1e8], ['6', '1M–10M', 1e6, 1e7], ['5', '100K–1M', 1e5, 1e6],
  ['4', '10K–100K', 1e4, 1e5], ['3', '1K–10K', 1e3, 1e4], ['2', '100–1K', 100, 1e3], ['1', '10–100', 10, 100], ['0', '0–10', -1, 10], ['u', 'Unknown', 0, 0]];
const SPK_BAND = Object.fromEntries(SPK_BANDS.map(b => [b[0], b]));
export const spkBandLabel = k => k === 'u' ? 'Unknown speaker count' : `${SPK_BAND[k][1]} speakers`;
const inBand = (l, k) => k === 'u' ? !l.speakers : !!l.speakers && (vSpk(l) || 0) > SPK_BAND[k][2] && (vSpk(l) || 0) <= SPK_BAND[k][3];
export const TECH_STATES = [['on', 'Offered'], ['pale', 'Open source only'], ['off', 'None found']];
export const RULE_TEXT = { off: 'none found', pale: 'open source only', on: 'offered', gap: 'no commercial', good: 'good quality', fair: 'fair quality', low: 'low quality', nm: 'not measured' };
export const TECH_SHORT = { keyboard: 'Keyboards', speech_input: 'Speech-to-text', tts: 'Text-to-speech', mt: 'Translation', llm: 'Language models',
  assistant: 'Voice assistants', interface: 'Interface', ocr: 'OCR', proofing: 'Spelling', langid: 'Language ID', locale: 'Locale data' };
const techName = k => TECH_SHORT[k] || CFG.tech.technologies[k].label;
// seen: no provider lists the language, but an independent test shows their models handle it (score.coverage)
export const techState = (l, k) => ({ full: 'on', part: 'on' })[l.levels[k]] || (l.tested?.includes(k) ? 'seen' : l.levels[k] === 'open' ? 'pale' : 'off');
export const SEEN_TEXT = 'works in tests, not listed';
export function provTechState(l, k, p) {
  if (!p || p === 'All') return techState(l, k);
  const ids = mainIds(CFG.tech.technologies[k], p);
  if (!ids.length) return 'na';
  return ids.some(id => ownOffers(l, id)) ? 'on' : 'off';
}
export const matchTechRule = (l, k, want, p = 'All') => {
  if (QUALITY_RULES.includes(want)) {
    if (!DATA.quality_order.includes(k)) return false;
    const q = !p || p === 'All' ? l.quality[k]
      : provTechState(l, k, p) === 'on' && k !== 'llm' ? (bestMeasured(l, mainIds(CFG.tech.technologies[k], p))?.band || 'none') : null;
    return q === (want === 'nm' ? 'none' : want);
  }
  const st = provTechState(l, k, p);
  if (want === 'gap') return p && p !== 'All' ? st === 'off' : st !== 'on';
  if (st === 'seen') return want === 'pale' && l.levels[k] === 'open';  // there's an open model too
  return st === want;
};
// With a provider, the languages it offers something in; but a technology chosen says what it offers there or
// doesn't ("no Google translation"), and Show opportunities wants what it lacks
export const techMatch = (l, rules, p) => rules.size ? [...rules].every(([k, st]) => matchTechRule(l, k, st, p)) : offeredBy(l, p);
const inTech = l => techMatch(l, techRules, showGaps && !techRules.size ? 'All' : provider);
// an upper limit only counts languages with a count (0–10 isn't the ones with none)
export const inSpk = l => (!spkSel.size || [...spkSel].some(k => inBand(l, k)))
  && (!spkMin || (vSpk(l) || 0) >= spkMin) && (!spkMax || (!!l.speakers && (vSpk(l) || 0) <= spkMax));
const spkNum = n => n >= 1e6 && n % 1e6 === 0 ? `${n / 1e6}M` : n >= 1e3 && n % 1e3 === 0 ? `${n / 1e3}K` : people(n);
export const spkRangeText = () => spkMin && spkMax ? `${spkNum(spkMin)}–${spkNum(spkMax)} speakers`
  : spkMin ? `${spkNum(spkMin)}+ speakers` : spkMax ? `0–${spkNum(spkMax)} speakers` : '';
export const spkPicker = () => msel('spksel', spkSel, SPK_BANDS.map(([k, t]) => [k, t, '']), 'All speaker counts', 'All speaker counts', 'Speakers: ', 'Show all speaker counts');
// a click moves a technology on: any, offered, open source only, none found, any again (with a provider
// chosen, which has no open-source-only state: any, offered, none found)
const nextRule = st => (provider === 'All' ? { '': 'on', on: 'pale', pale: 'off' } : { '': 'on', on: 'off' })[st || ''] || '';
const techLabel = () => techRules.size ? Object.keys(CFG.tech.technologies).filter(k => techRules.has(k)).map(k => [k, techRules.get(k)]).map(([k, st]) => `${techName(k)} ${RULE_TEXT[st] || st}`).join(', ') : 'All technologies';
function techPicker() {
  const ks = Object.keys(CFG.tech.technologies);
  const states = [...(provider === 'All' ? TECH_STATES : TECH_STATES.filter(([k]) => k !== 'pale')), ['gap', 'No commercial'],
    ['good', 'Good'], ['fair', 'Fair'], ['low', 'Low'], ['nm', 'Not measured']];
  const shown = k => !['gap', ...QUALITY_RULES].includes(k) || [...techRules.values()].includes(k);  // a phrase's own statuses, while in use
  return `<details class="msel" id="techsel"><summary aria-label="All technologies">${esc(techLabel())}</summary><div class="msel-pop techpop">
    <div class="msel-st tkey" aria-hidden="true">${states.map(([k, t]) => `<span data-st="${k}"${shown(k) ? '' : ' hidden'}><i class="st-${k}"></i>${esc(t)}</span>`).join('')}</div>
    ${ks.map(k => `<button type="button" class="trow" data-k="${k}"><span class="pv-i">${TICON[k]}</span>${esc(techName(k))}</button>`).join('')}
    <button type="button" class="msel-clear" hidden>Show all technologies</button></div></details>`;
}
// each row's icon and name for screen readers, the label, the key's "no commercial" and Clear, as the rules are
// (changed in place: the row just clicked stays where it is, and the menu stays open)
function syncTech() {
  const w = $('#techwrap'); if (!w) return;
  w.querySelector('summary').textContent = techLabel();
  w.querySelectorAll('.trow').forEach(b => { const st = techRules.get(b.dataset.k) || '', q = QUALITY_RULES.includes(st), i = b.querySelector('.pv-i');
    i.className = `pv-i ${q ? 'on' : st || 'any'}`;
    i.querySelector('.qd')?.remove();
    if (q && st !== 'nm') i.insertAdjacentHTML('beforeend', `<i class="qd q-${st}" aria-hidden="true"></i>`);
    b.setAttribute('aria-label', `${techName(b.dataset.k)}: ${st ? RULE_TEXT[st] : 'any'}`); });
  for (const k of ['gap', ...QUALITY_RULES]) w.querySelector(`.tkey [data-st="${k}"]`).hidden = ![...techRules.values()].includes(k);
  w.querySelector('.msel-clear').hidden = !techRules.size;
}
function wireTech(draw) {
  const d = $('#techwrap details');
  syncTech();
  d.onclick = e => {
    const row = e.target.closest('.trow'), clear = e.target.closest('.msel-clear');
    if (!row && !clear) return;
    if (clear) { techRules.clear(); d.open = false; }
    else { const k = row.dataset.k, st = nextRule(techRules.get(k)); if (st) techRules.set(k, st); else techRules.delete(k); }
    syncTech(); draw();
    if (clear) d.querySelector('summary').focus();
  };
}
// Sortable columns: [key, label, value for sorting, natural direction (1 = ascending first)]
const GAP_WEIGHT = { none: 2, open: 1 };  // a technology with nothing found counts twice one with an open model only
const SORTS = {
  rank: ['#', l => l.rank ?? 1e9, 1], name: ['Language', l => l.name.toLowerCase(), 1], speakers: ['Speakers', l => vSpk(l) || 0, -1],
  online: ['Online', l => vOn(l) || 0, -1],
  ltdi: ['LTDI', l => l.ltdi, -1], tier: ['Tier', l => l.ltdi, -1],
  // with Show opportunities on: the best opportunity first, as on the Opportunities tab; otherwise the fewest gaps first
  gaps: ['Technology support', l => showGaps ? -(rankOpp.best.get(l.code) ?? -1)
    : gapCount(l) * 1e5 + (l.rank ?? 9e4), 1],
};
function sortBtn(key, inner = SORTS[key][0]) {
  const on = sortBy === key, arr = on ? (sortDir === SORTS[key][2] ? (SORTS[key][2] > 0 ? '▲' : '▼') : (SORTS[key][2] > 0 ? '▼' : '▲')) : '';
  return `<button type="button" class="sort" data-sort="${key}" aria-pressed="${on}" title="Sort by ${esc(SORTS[key][0].toLowerCase())}${on ? ' (select again to reverse)' : ''}">${inner}<span class="arr" aria-hidden="true">${arr}</span></button>`;
}
function rankHead() {
  const aria = k => sortBy === k ? ` aria-sort="${(sortDir === SORTS[k][2]) === (SORTS[k][2] > 0) ? 'ascending' : 'descending'}"` : '';
  return `<th class="c-rank"${aria('rank')}>${sortBtn('rank')}</th><th class="c-name"${aria('name')}>${sortBtn('name')}</th>
    <th class="num hide-nar c-spk"${aria('speakers')}>${sortBtn('speakers')}</th><th class="num hide-sm c-onl" title="Estimated online speakers today and share of total speakers"${aria('online')}>${sortBtn('online')}</th>
    <th class="num hide-sm c-ltdi"${aria('ltdi')}>${sortBtn('ltdi')}</th><th class="c-tier hide-tab"${aria('tier')}>${sortBtn('tier')}</th>
    <th class="hide-sm c-gaps" title="${provider === 'All' ? 'Technology status: offered, open model only, or none found' : `${esc(PROV_ALL[provider])}: offered, missing for this language, or no service`}"${aria('gaps')}>${sortBtn('gaps')}</th>`;
}
const RANK_PAGE = 100;  // rows shown at first and added by "Show 100 more"; searching shows every match
// The last column: every technology's icon in its place, the six main ones above the other five.
// All providers: full colour where a commercial service offers it, pale where only an open model (or a
// benchmark result) does, red where none was found. With a provider chosen: full colour where its main
// product offers it, red where it has the technology but not for this language, grey where it has no such
// product. An icon with an opportunity behind it opens it.
const ALL_TECH = Object.keys(CFG.tech.technologies);
const provTechIds = k => mainIds(CFG.tech.technologies[k], provider);
// a gap, as the Opportunities filter counts one (provMissing): the main product lacks the language, and its list
// says so (an app's language setting that leaves a language out doesn't: ChatGPT and Claude are used beyond it)
const provGap = (l, k) => provMissing({ technology: k }, l, provider).length > 0 || rankOpp.card.has(l.code + ' ' + k);
const provGapCount = l => ALL_TECH.filter(k => provGap(l, k)).length;
const gapCount = l => provider === 'All' ? ALL_TECH.reduce((n, k) => n + (GAP_WEIGHT[l.levels[k]] || 0), 0) : provGapCount(l);
// The quality mark on an icon: Good, Fair or Low in its corner, for the technologies whose services are measured
// (the language models' label is from open models, not from the services their icon stands for)
const MARKED = ['mt', 'speech_input', 'ocr'];
const qualityOn = (l, k) => {
  if (!MARKED.includes(k)) return null;
  const q = provider === 'All' ? l.quality[k] : bestMeasured(l, provTechIds(k))?.band;
  return q && q !== 'none' && q !== 'na' ? q : null;
};
const iconMark = q => q ? `<i class="qd q-${q}" aria-hidden="true"></i>` : '';
const iconText = q => q ? `, ${qualityName(q)} quality` : '';
function provCell(l) {
  return `<div class="gaps">${ALL_TECH.map(k => {
    const t = CFG.tech.technologies[k], ids = provTechIds(k);
    if (!ids.length) { const what = `${t.label}: no ${PROV_ALL[provider]} service`;
      return `<span class="pv-i na" title="${esc(what)}">${TICON[k]}<span class="sr">${esc(what)}</span></span>`; }
    // the provider's own list, as on Compare, Charts and the Map; red where the list leaves the language out,
    // linked where there's an opportunity
    const on = ids.some(id => ownOffers(l, id)), names = ids.map(id => SVC[id][0]).join(', ');
    const gap = !on && ids.some(id => !ownOffers(l, id) && !(t.listed_only || []).includes(id));
    const q = on ? qualityOn(l, k) : null;
    const what = `${t.label} (${names}): ${on ? `offered${iconText(q)}` : gap ? 'not for this language' : 'not in app language settings (may still work)'}`;
    // a red icon opens the opportunity behind it: for a language with nothing recorded yet, documenting it
    const card = gap && provGap(l, k) && (rankOpp.card.get(l.code + ' ' + k) || rankOpp.doc.get(l.code));
    const inner = `${TICON[k]}${iconMark(q)}<span class="sr">${esc(what)}</span>`;
    return card ? `<a class="pv-i off" href="#opp-${card.id}" title="${esc(what)}">${inner}</a>`
      : `<span class="pv-i ${on ? 'on' : gap ? 'off' : 'na'}" title="${esc(what)}">${inner}</span>`;
  }).join('')}</div>`;
}
// The opportunities behind the Ranking's last column, as the Opportunities tab ranks them with the same filters:
// each language's best opportunity (for the provider chosen, those its main products lack), which orders the
// table when Show opportunities is on, and for each language and technology the card an orange icon opens
let rankOpp = { key: null, best: new Map(), card: new Map(), doc: new Map() };
const rankOf = o => [o.type !== 'collect', prio(o)];  // a product card before a data one
const better = (a, b) => { const x = rankOf(a), y = rankOf(b); return x[0] !== y[0] ? x[0] : x[1] > y[1]; };
// The card an icon opens. With no filter that changes the ranking of opportunities, the language's own file
// has them all (a few hundred KB), so the full list (several MB) isn't fetched for one click
async function iconCard(c, tech) {
  if (narrowed() || provider !== 'All') { const o = await rankOppData(); return o.card.get(c + ' ' + tech) || o.doc.get(c); }
  await need(c);
  let card = null;
  for (const o of BY[c].opportunities) if (o.technology === tech && (!card || better(o, card))) card = o;
  return card || BY[c].opportunities.find(o => o.key === 'document');
}
async function rankOppData() {
  const key = [provider, [...regionSel], [...countrySel], [...tierSel], [...famSel], [...scriptSel], weight].join('|');
  if (rankOpp.key === key) return rankOpp;
  const pool = narrowed() ? await countryPool() : (await topOpps(), TOP.map(o => ({ o, l: BY[o.lang] })).filter(x => x.l && inView(x.l)));
  const best = new Map(), card = new Map(), doc = new Map();
  for (const { o, l } of pool) {
    if (o.key === 'document') doc.set(l.code, o);
    if (provider !== 'All' && !provMissing(o, l, provider).length) continue;
    if (!(best.get(l.code) >= prio(o))) best.set(l.code, prio(o));
    const k = l.code + ' ' + o.technology; if (!card.has(k) || better(o, card.get(k))) card.set(k, o);
  }
  return rankOpp = { key, best, card, doc };
}
// under them on a language's closed panel, one line that is both their key and the count of each status
const TECH_COUNT = { on: 'offered', seen: 'in tests', pale: 'open source', off: 'none found' };
export const techKey = l => {
  const states = ALL_TECH.map(k => techState(l, k));
  return `<span class="lp-key">${Object.entries(TECH_COUNT).map(([s, w]) => [s, w, states.filter(x => x === s).length])
    .filter(([, , n]) => n).map(([s, w, n]) => `<span><i class="pv-i ${s}"></i>${n} ${w}</span>`).join(' ')}</span>`;
};
// a language's page, on its closed Technology tile: the same icons, with no provider chosen and not linked
// (the tile is a button)
export const techIcons = l => `<span class="gaps lp-tech">${ALL_TECH.map(k => {
  const t = CFG.tech.technologies[k], st = techState(l, k), q = st === 'on' && MARKED.includes(k) && !['none', 'na'].includes(l.quality[k]) ? l.quality[k] : null;
  const what = `${t.label}: ${st === 'on' ? `offered${iconText(q)}` : st === 'seen' ? SEEN_TEXT : st === 'pale' ? (t.measured && !t.consumer?.length ? 'benchmark results only' : 'open model only') : 'none found'}`;
  return `<span class="pv-i ${st}" title="${esc(what)}">${TICON[k]}${iconMark(q)}<span class="sr">${esc(what)}</span></span>`;
}).join('')}</span>`;
function gapsCell(l) {
  if (provider !== 'All') return provCell(l);
  return `<div class="gaps">${ALL_TECH.map(k => {
    const t = CFG.tech.technologies[k], st = techState(l, k);
    const q = st === 'on' ? qualityOn(l, k) : null;
    const what = `${t.label}: ${st === 'on' ? `offered${iconText(q)}` : st === 'seen' ? SEEN_TEXT : st === 'pale' ? (t.measured && !t.consumer?.length ? 'benchmark results only' : 'open model only') : 'none found'}`;
    // opens the opportunity behind it, found when clicked (the opportunities load only then); its address,
    // for a new tab or a copied link, is the language's page
    return `<a class="pv-i ${st}" href="${LH(l.code)}" data-opp="${k}" title="${esc(what)}">${TICON[k]}${iconMark(q)}<span class="sr">${esc(what)}</span></a>`;
  }).join('')}</div>`;
}

// Totals for the languages in view: people and people online (peopleIn), the share of languages and of
// speakers in each tier, and the speakers of languages with no commercial service for each main technology
// (summed per language, so people who speak several are counted in each)
export const pctBand = r => r >= 0.75 ? 4 : r >= 0.5 ? 3 : r >= 0.25 ? 2 : 1;  // share online, for colour
const GAP_SHORT = { speech_input: 'Speech-to-text', tts: 'Text-to-speech', mt: 'Translation', llm: 'Language models', keyboard: 'Keyboards', assistant: 'Voice assistants' };
const GAP_GROUPS = [['Text', ['keyboard', 'mt']], ['Speech', ['speech_input', 'tts']], ['AI', ['llm', 'assistant']]];
// linked (Home): each tier's segments and key entry open the Ranking with that tier alone
export function rankSummary(ls, linked = false) {
  const sum = f => ls.reduce((n, l) => n + (f(l) || 0), 0);
  const sp = sum(vSpk), [ppl, on] = peopleIn(ls);
  const tiers = TIER_KEYS.map(([k]) => k), label = TIER_LABEL;
  const by = Object.fromEntries(tiers.map(t => [t, { n: 0, sp: 0 }]));
  for (const l of ls) { const t = tierOf(l)[0]; by[t].n++; by[t].sp += vSpk(l) || 0; }
  const pct = (x, of) => of ? x / of * 100 : 0;
  const fmtPct = v => v > 0 && v < 1 ? '<1%' : Math.round(v) + '%';
  const row = (name, key, total, tip) => `<div class="tbar-row"><span class="tbar-k"${tip ? ` title="${esc(tip)}"` : ''}>${name}</span><div class="tbar">${tiers.map(t => {
      const v = pct(by[t][key], total);
      const tip = `${label[t]}: ${fmtPct(v)} of ${key === 'n' ? 'languages' : 'speakers'}\n${by[t].n.toLocaleString()} ${by[t].n === 1 ? 'language' : 'languages'} with ${people(by[t].sp)} speakers`;
      // linked, the key's entries are the ones for the keyboard: the segments are for the pointer alone
      return !v ? '' : linked ? `<a href="#ranking?tier=${t}" tabindex="-1" aria-hidden="true" style="width:${v}%;background:var(${TIERC[t]})" title="${tip}"></a>`
        : `<i style="width:${v}%;background:var(${TIERC[t]})" title="${tip}"></i>`;
    }).join('')}</div></div>`;
  // Grouped by kind, two technologies each: no commercial service (an open model or benchmark
  // alone still counts), the same definition as the Gaps column and the Charts bars' last two segments
  const gapItem = k => {
    const t = CFG.tech.technologies[k], n = sum(l => l.gaps[k] ? vSpk(l) : 0);
    return `<span class="rgap">
      <span class="pv-i off">${TICON[k]}</span><b>${n ? people(n) : '0'}</b><small>${esc(GAP_SHORT[k] || t.label)}</small></span>`;
  };
  const gaps = GAP_GROUPS.map(([g, ks]) => `<div class="rgcol" aria-label="${g}">${ks.map(gapItem).join('')}</div>`).join('');
  return `
    <div class="rsum-totals">
      <div><div class="eyebrow">Languages</div><b>${ls.length.toLocaleString()}</b></div>
      <div><div class="eyebrow">People</div><b>${people(ppl)}</b></div>
      <div><div class="eyebrow">Online</div><b>${people(on)}</b></div>
    </div>
    <div class="rsum-tiers">
      <div class="eyebrow">Share by tier</div>
      ${row('Languages', 'n', ls.length)}${row('Speakers', 'sp', sp, 'Exceeds total population because multilingual speakers are counted in each language')}
      <div class="tbar-key">${tiers.map(t => { const tag = linked ? 'a' : 'span';
        return `<${tag}${linked ? ` href="#ranking?tier=${t}"` : ''}${TIER_DESC[t] ? ` title="${esc(TIER_DESC[t])}"` : ''}><i style="background:var(${TIERC[t]})"></i>${label[t]}</${tag}>`; }).join('')}</div>
    </div>
    <div class="rsum-gaps">
      <div class="eyebrow" title="No commercial service found (open models excluded)">Speakers with no commercial service</div>
      <div class="rgaps">${gaps}</div>
    </div>
`;
}

// Where a name searched for isn't: "in Africa", "in the Medium tier in Kenya and Uganda", and "with these filters"
// for the rest (families, scripts, technologies, speakers, a provider, opportunities), which the menus show
function notHere() {
  const list = xs => xs.length > 3 ? `${xs.slice(0, 2).join(', ')} and ${xs.length - 2} others` : xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}` : xs[0] || '';
  const places = countrySel.size ? [...countrySel].map(c => COUNTRY_NAMES[c] || c.toUpperCase()) : [...regionSel];
  const tiers = TIER_KEYS.filter(([k]) => tierSel.has(k)).map(([, t]) => t);
  const rest = famSel.size || scriptSel.size || techRules.size || spkMin || spkMax || spkSel.size || provider !== 'All' || showGaps;
  return `${tiers.length ? ` in the ${list(tiers)} tier${tiers.length > 1 ? 's' : ''}` : ''}${places.length ? ` in ${list(places)}` : ''}${rest ? ' with these filters' : ''}`;
}
// The key for the last column: opportunities, or the chosen provider's support
// The key's availability row: across all providers, or one provider's (its title the provider's name)
const rankKeyTitle = () => provider === 'All' ? 'Availability' : esc(PROV_ALL[provider]);
const rankKey = () => provider === 'All'
  ? `<span><span class="pv-i on">${TICON.tts}</span>Offered</span>
      <span><span class="pv-i pale">${TICON.tts}</span>Open source only</span>
      <span><span class="pv-i seen">${TICON.llm}</span>${SEEN_TEXT[0].toUpperCase() + SEEN_TEXT.slice(1)}</span>
      <span><span class="pv-i off">${TICON.tts}</span>None found</span>`
  : `<span><span class="pv-i on">${TICON.tts}</span>Offered</span>
      <span><span class="pv-i off">${TICON.tts}</span>Not for this language</span>
      <span><span class="pv-i na">${TICON.tts}</span>No service</span>`;
function rankRow(l, q) {
  const spk = vSpk(l), on = vOn(l), alt = altHit(l, q), why = rankTitle(l);
  return `
      <tr data-code="${l.code}">
        <td class="rank"${why ? ` title="${esc(why)}"` : ''}>${rankLabel(l)}</td>
        <td class="c-name" title="${esc(l.name)}${l.autonym && l.autonym !== l.name ? ' · ' + esc(l.autonym) : ''}"><a class="lname" href="${LH(l.code)}">${esc(l.name)}</a><div class="auto">${alt ? esc(alt) : esc(l.autonym !== l.name ? l.autonym : '')} <span class="code">[${l.code}]</span></div></td>
        <td class="num hide-nar">${people(spk)}</td>
        <td class="num hide-sm">${people(on)}${on && spk ? ` <span class="pct p${pctBand(on / spk)}">(${Math.round(on / spk * 100)}%)</span>` : ''}</td>
        <td class="num hide-sm score"${l.raw ? ` title="${esc(rawText(l))}"` : ''}>${l.ltdi.toFixed(3)}</td>
        <td class="c-tier hide-tab">${tierChip(l)}</td>
        <td class="hide-sm">${gapsCell(l)}</td>
      </tr>`;
}

// The languages the filters and the search leave in, in the order chosen
function rankedLanguages(q) {
  const near = q && !LANGS.some(l => matches(l, q)) ? new Set(nearNames(q, LANGS).map(x => x.l)) : null;  // a misspelt name: the nearest
  const ls = LANGS.filter(l => inView(l) && inTech(l)
    && (!showGaps || gapCount(l) > 0) && (!q || (near ? near.has(l) : matches(l, q))));  // a red or pale icon; ordered as on the Opportunities tab
  if (!sortChosen) { sortBy = showGaps ? 'gaps' : countrySel.size || regionSel.size || spkMin || spkMax ? 'speakers' : 'rank'; sortDir = SORTS[sortBy][2]; }
  const val = SORTS[sortBy][1];
  return ls.sort((a, b) => { const x = val(a), y = val(b); return (x < y ? -1 : x > y ? 1 : (a.rank ?? 1e9) - (b.rank ?? 1e9)) * sortDir; });
}

let rankDrawn = 0, inTable = [];  // the last drawing begun, and the languages in the table
async function drawRanking() {
  const seq = ++rankDrawn;
  if (showGaps || provider !== 'All') await rankOppData();  // the opportunities behind the last column
  if (seq !== rankDrawn || !document.getElementById('rows')) return;  // a later change has drawn already, or another view
  const q = query.trim(), all = inTable = rankedLanguages(q);
  drawTotals(all);
  $('#resetf').hidden = !anyFilter() && !techRules.size && provider === 'All' && !showGaps && !q;
  $('#rankhead').innerHTML = rankHead(); $('#rkey').innerHTML = rankKey(); $('#rkeyt').innerHTML = rankKeyTitle();
  const rows = rankAll ? all : all.slice(0, rankShown);  // a search shows its matches a page at a time too
  $('#rankmore').innerHTML = rows.length < all.length ? (all.length - rows.length > RANK_PAGE ? `<button type="button" class="chip more" id="rank100">Show ${RANK_PAGE} more</button> ` : '')
    + `<button type="button" class="chip more" id="rankall">Show all ${all.length.toLocaleString()}</button>` : '';
  const btn = $('#rankall'); if (btn) btn.onclick = () => { rankAll = true; drawRanking(); };
  const more = $('#rank100'); if (more) more.onclick = () => { rankShown += RANK_PAGE; drawRanking(); };
  $('#rows').innerHTML = rows.map(l => rankRow(l, q)).join('')
    || `<tr><td colspan="7">${query ? `No language matches “${esc(query)}”${esc(notHere())}.` : 'No languages match these filters.'}</td></tr>`;
}

// The table as a CSV: every language the filters leave in, in the table's order
function rankingCsv() {
  const techs = Object.keys(CFG.tech.technologies);
  return csvText([['rank', 'name', 'autonym', 'code', 'speakers', 'speakers_online', 'ltdi', 'technology', 'data', 'tier', 'family', 'scripts', ...techs, ...DATA.quality_order.map(t => `${t}_quality`)],
    ...inTable.map(l => [l.rank ?? '', l.name, l.autonym || '', l.code, Math.round(vSpk(l) || 0) || '', Math.round(vOn(l) || 0) || '', l.ltdi.toFixed(3),
      l.dimensions.tech.score.toFixed(3), l.dimensions.data.score.toFixed(3), tierOf(l)[1], famName(l), l._sc.join(' '), ...techs.map(t => l.levels[t] || ''), ...DATA.quality_order.map(t => l.quality[t] ? qualityName(l.quality[t]) : '')])]);
}

function wireRankFilters() {
  const draw = drawRanking;
  setRefilter(() => ranking());
  // a region choice changes the countries offered, so the country drop-down is drawn again too
  wireMsel('regwrap', regionPicker, regionSel, REGIONS.length, () => { $('#ctrywrap').innerHTML = countryPicker(); wireCountries('ctrywrap', draw); draw(); });
  navBox('filter', 'Search for languages, technologies and more', query);
  // typed: drawn once the typing pauses, not on every keystroke; only while it could be a language's name, so a
  // phrase half typed ("Africa >") leaves the list as it is rather than emptying it
  let typing; setNavFilter(v => {
    const q = (v || '').trim();
    query = q && (LANGS.some(l => matches(l, q)) || nearNames(q, LANGS).length) ? v : '';
    clearTimeout(typing); typing = setTimeout(draw, 120);
  });
  $('#resetf').onclick = () => { clearFilters(); techRules.clear(); setProvider('All'); showGaps = false; query = ''; rankAll = false; rankShown = RANK_PAGE; sortChosen = false; ranking(); };
  wireMsel('tierwrap', tierPicker, tierSel, TIER_KEYS.length, draw);
  wireMsel('famwrap', familyPicker, famSel, FAMILIES.length, draw);
  wireMsel('scwrap', scriptPicker, scriptSel, SCRIPTS.length, draw);
  wireMsel('spkwrap', spkPicker, spkSel, SPK_BANDS.length, draw);
  wireTech(draw);
  wireCountries('ctrywrap', draw);
  // a provider has no open-source-only state: the technology menu's key and steps follow it
  $('#rpsel').onchange = e => { setProvider(e.target.value); $('#techwrap').innerHTML = techPicker(); wireTech(draw); draw(); };
  $('#gapsw').onchange = e => { showGaps = e.target.checked; draw(); };
  if (!ranking.closer) {  // once: a click elsewhere closes the drop-downs
    ranking.closer = e => document.querySelectorAll('details.msel[open]').forEach(d => { if (!d.contains(e.target)) d.open = false; });
    document.addEventListener('click', ranking.closer);
  }
}

function wireRankTable() {
  $('#rk-csv').onclick = () => download(rankingCsv(), 'ltdi-ranking.csv');
  $('#rows').onclick = async e => {
    const tr = e.target.closest('tr[data-code]'), a = e.target.closest('a');
    if (a && a.dataset.opp && tr) {  // an icon: its opportunity, or the language's page if it has none
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;  // a new tab or window: the language's page
      e.preventDefault();
      const c = tr.dataset.code, card = await iconCard(c, a.dataset.opp);
      go(card ? 'opp-' + card.id : 'lang-' + c);
    } else if (!a && tr) go('lang-' + tr.dataset.code);
  };
  $('#rankhead').onclick = e => {
    const b = e.target.closest('[data-sort]'); if (!b) return;
    const k = b.dataset.sort;
    if (sortBy === k) sortDir = -sortDir; else { sortBy = k; sortDir = SORTS[k][2]; }
    sortChosen = true;
    drawRanking();
    $(`#rankhead [data-sort="${k}"]`)?.focus();
  };
}

export function ranking() {
  $('#view').innerHTML = `<div class="controls">
      ${filterBar('')}
      <span id="techwrap">${techPicker()}</span>
      ${providerSelect('rpsel')}
      <button type="button" class="reset" id="resetf" hidden>Reset filters</button>
    </div>
    <div class="tablebox"><table class="ranktab">
      <thead><tr id="rankhead"></tr></thead>
      <tbody id="rows"></tbody>
    </table></div>
    <div id="rankmore"></div>
`;
  // on the totals line under the bar: the key, in a drop-down, then the switch and the download at its end
  $('#totmore').innerHTML = `<details class="keydrop hide-sm"><summary>Key${CHEV}</summary><div class="keypop">
      <span class="kt">Technologies</span><span class="kv tkey">${ALL_TECH.map(k => `<span>${TICON[k]}${esc(techName(k))}</span>`).join('')}</span>
      <span class="kt" id="rkeyt">${rankKeyTitle()}</span><span class="kv" id="rkey">${rankKey()}</span>
      <span class="kt">Quality</span><span class="kv">${['good', 'fair', 'low'].map(qualityMark).join('')}</span></div></details>
    <label class="switch keysw hide-sm" title="Show only languages with opportunities, ranked by priority"><input type="checkbox" role="switch" id="gapsw"${showGaps ? ' checked' : ''}><span class="track" aria-hidden="true"></span>Show opportunities</label>
    <button type="button" class="dlink hide-sm" id="rk-csv">Download CSV</button>`;
  drawRanking();
  wireRankFilters();
  wireRankTable();
}

