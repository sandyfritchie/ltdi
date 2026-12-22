// ---------------------------------------------------------- opportunities
import {
  $, flash, BY, CFG, DATA, big, csvText, dataLinks, safeUrl, download, L, LANGS, LH, REGION_INFO, REGION_OF, REGION_PARENT, regionLine, TOP, countryPool, curRoute, curView, dict, esc, go, navBox, need,
  people, showValue, tierOf, topOpps
} from './core.js';
import { TIER_KEYS, msel, pctBand, tierPicker, tierSel, wireMsel, inSpk, setSpkRange, spkMax, spkMin, spkPicker, SPK_BANDS, spkSel } from './ranking.js';
import { COMMERCIAL, ROLE_OF, SVC, TICON, TW, brief, flagLabels, fmtDay } from './language.js';
import { AREAS, GEO, onMap, provMissing, provider, providerSelect, setProvider } from './charts-map.js';
import { CORRECTIONS_EMAIL, REPO_URL } from './about.js';
import { slButton } from './plan-shortlist.js';
const WEIGHT = {
  '5y': { key: 'priority_5y', label: 'Users in five years', note: 'projected online speakers in five years, boosted for fast-growing languages' },
  now: { key: 'priority_now', label: 'Users today', note: 'speakers online today' },
  speakers: { key: 'priority', label: 'All speakers', note: 'all speakers, online or not' },
};
export let weight = '5y';
export const prio = o => o[WEIGHT[weight].key] ?? o.priority;

const TEAMS = DATA.teams;
// The UN M49 regions with languages, in order: each statistical region, then its sub-regions (and, in Africa and
// Latin America, their intermediate regions). The top level alone is TOP_REGIONS
export const REGIONS = Object.values(REGION_OF).filter(r => LANGS.some(l => l._rg.has(r)));
export const TOP_REGIONS = REGIONS.filter(r => !REGION_PARENT[r]);
const regionDepth = r => regionLine(r).length - 1;
// An address's regions (r=West Africa|Asia): the site's older names too (Rest of Asia: the rest of Asia's sub-regions)
const OLD_REGIONS = { 'Rest of Asia': ['Central Asia', 'East Asia', 'Southeast Asia', 'West Asia'] };
export const regionsFromParam = v => (v || '').split('|').flatMap(r => OLD_REGIONS[r] || [r]).filter(r => REGIONS.includes(r));
// Regions are tick-boxes, so several can be looked at together (West Africa and Central Africa).
// None ticked means every region; ticking them all clears the set.
export const regionSel = new Set();
export const inRegion = l => !regionSel.size || [...regionSel].some(r => l._rg.has(r));
// Countries: languages spoken there (LinguaMeta's country list), several at once like regions
export const countrySel = new Set();
let countryQuery = '';  // what's typed in the country drop-down's search box
export const inCountry = l => !countrySel.size || [...countrySel].some(c => l._cc.has(c));
// Language family (Glottolog's top-level families with many languages or speakers) and script, several at once
export const famSel = new Set(), scriptSel = new Set();
export const inFamily = l => !famSel.size || famSel.has(String(l._gp[0]));
export const inScript = l => !scriptSel.size || l._sc.some(s => scriptSel.has(s));
// region, country, tier, family and script together (the sets are shared by every page)
export const inView = l => inRegion(l) && inCountry(l) && (!tierSel.size || tierSel.has(tierOf(l)[0])) && inFamily(l) && inScript(l) && inSpk(l);
// whether any of the shared filters is on, and taking them all off (each page's Reset filters)
export const anyFilter = () => !!(regionSel.size || countrySel.size || tierSel.size || famSel.size || scriptSel.size || spkMin || spkMax || spkSel.size);
export function clearFilters() { regionSel.clear(); countrySel.clear(); countryQuery = ''; tierSel.clear(); famSel.clear(); scriptSel.clear(); setSpkRange(0, 0); spkSel.clear(); }
export const COUNTRY_NAMES = dict(Object.entries(DATA.country_names || {}));
// A rank, with "=" where languages share a score (and so a rank): "=1,914"
// Where the rank falls in 90% of re-scorings with other reasonable weights, goalposts and floors (ltdi.sensitivity)
const rangeText = l => l.rr && l.rr[0] !== l.rr[1] ? `${l.rr[0].toLocaleString()}–${l.rr[1].toLocaleString()}` : '';
export const rankTitle = l => [l.tied ? `Tied with ${l.tied.toLocaleString()} other ${l.tied === 1 ? 'language' : 'languages'}` : '',
  rangeText(l) ? `Ranks ${rangeText(l)} under other reasonable weightings` : ''].filter(Boolean).join('\n');
export const rankLabel = l => l.rank ? `${l.tied ? '=' : ''}${l.rank.toLocaleString()}` : '–';
export const COUNTRY_REGION = DATA.country_regions || {};
// every region a country is in (its sub-region and those above it)
const COUNTRY_RGS = Object.fromEntries(Object.entries(COUNTRY_REGION).map(([c, k]) => [c, new Set(regionLine(REGION_OF[k]))]));
export const countryInRegions = (c, sel = regionSel) => !sel.size || [...sel].some(r => COUNTRY_RGS[c] && COUNTRY_RGS[c].has(r));
const COUNTRY_ONLINE = DATA.country_online || {};
// Speakers in view: with a region or country chosen, a language counts only its speakers in the
// countries chosen (or the chosen regions' countries), from LinguaMeta's per-country figures; online,
// each country's share of people using the internet. English in Africa is its speakers in Nigeria,
// South Africa and the rest, not its world total.
export const narrowed = () => regionSel.size > 0 || countrySel.size > 0;
export const countryIn = c => (!countrySel.size || countrySel.has(c)) && countryInRegions(c);
function inViewCounts(l) {
  const cs = Object.entries(l._cs), here = cs.filter(([c]) => countryIn(c)), known = here.filter(([, n]) => n);
  if (known.length) return known;
  // no per-country figure: the whole language if all of it is in view (or it has no countries listed)
  return (!cs.length || here.length === cs.length) && l.speakers ? null : [];
}
export function vSpk(l) {
  if (!narrowed()) return l.speakers;
  const k = inViewCounts(l);
  return k === null ? l.speakers : k.reduce((n, [, x]) => n + x, 0);
}
export function vOn(l) {
  if (!narrowed()) return l.online;
  const k = inViewCounts(l), rate = l.speakers && l.online ? l.online / l.speakers : null;
  if (k === null) return l.online;
  // a place with a population but no internet figure counts as nobody online, as in People
  const on = k.reduce((n, [c, x]) => n + x * (COUNTRY_ONLINE[c] ?? (c in COUNTRY_POP ? 0 : rate ?? 0)), 0);
  return on || (rate == null ? null : 0);
}
// People rather than speakers: each person once, by first language, so the languages with text-to-speech don't add
// up to everyone on Earth because most people also speak one of them. A language's first-language speakers are its
// own count where Wikipedia separates them (l.l1, by country in l.l1c: build_site.first_language_counts), else its
// speakers. Where a country's languages come to more than live there, all are scaled down to its population.
const COUNTRY_POP = DATA.country_pop || {};
const WORLD = Object.entries(COUNTRY_POP).reduce(([p, o], [c, n]) => [p + n, o + n * (COUNTRY_ONLINE[c] ?? 0)], [0, 0]);
const toCounts = s => Object.fromEntries((s || '').split(' ').filter(Boolean).map(t => { const [c, n] = t.split(':'); return [c, +n || 0]; }));
// its first-language speakers: [[country, how many]], and those with no country figure
function firsts(l) {
  if (l._l1) return l._l1;
  const all = l.l1 ?? l.speakers ?? 0, known = Object.entries(l.l1c ? toCounts(l.l1c) : l._cs).filter(([, n]) => n), sum = known.reduce((n, [, x]) => n + x, 0);
  const f = all && sum > all ? all / sum : 1;  // countries that add up to more than the language's speakers are scaled down to them
  return l._l1 = [f < 1 ? known.map(([c, x]) => [c, x * f]) : known, Math.max(0, all - sum)];
}
let FILL = null;  // country -> what its languages' counts are scaled by, so they come to no more than live there
const fill = c => {
  if (!FILL) { const t = {}; for (const l of LANGS) for (const [k, n] of firsts(l)[0]) t[k] = (t[k] || 0) + n;
    FILL = Object.fromEntries(Object.entries(t).map(([k, n]) => [k, COUNTRY_POP[k] ? Math.min(1, COUNTRY_POP[k] / n) : 1])); }
  return FILL[c] ?? 1;
};
export function peopleIn(ls) {
  // every language there is, or of the places chosen: everyone there
  const place = narrowed(), here = l => !place || Object.keys(l._cs).some(countryIn), set = new Set(ls);
  if (LANGS.every(l => set.has(l) || !here(l))) {
    if (!place) return WORLD;
    return Object.entries(COUNTRY_POP).filter(([c]) => countryIn(c)).reduce(([p, o], [c, n]) => [p + n, o + n * (COUNTRY_ONLINE[c] ?? 0)], [0, 0]);
  }
  if (ls.length === 1) return [vSpk(ls[0]) || 0, vOn(ls[0]) || 0];  // one language: its speakers, as its row gives them
  let people = 0, online = 0;
  for (const l of ls) {
    const [known, rest] = firsts(l), rate = l.speakers && l.online ? l.online / l.speakers : 0;
    // with places chosen, those there; a language with no figure for any country, where all its countries are chosen
    const at = place ? known.filter(([c]) => countryIn(c)) : known, left = !place || (!known.length && inViewCounts(l) === null) ? rest : 0;
    people += left; online += left * rate;
    // a country with a population but no internet figure: nobody counted online
    for (const [c, x] of at) { const n = x * fill(c); people += n; online += n * (COUNTRY_ONLINE[c] ?? (c in COUNTRY_POP ? 0 : rate)); }
  }
  return [Math.min(people, WORLD[0]), Math.min(online, WORLD[1])];
}
// In five years, in the countries chosen (Plan): [people online, the share of the speakers there that is],
// each country's projected internet use and population growth (data/countries.csv), as the connectivity
// collector works it out for the whole language; the language's own figures where a country has none
const COUNTRY_ONLINE_5Y = DATA.country_online_5y || {}, COUNTRY_GROWTH_5Y = DATA.country_growth_5y || {};
export function vOnline5(l) {
  const growth = l.speakers && l.o5 && l.o5s ? l.o5 / (l.speakers * l.o5s) : 1;
  if (!narrowed()) return [l.o5 || 0, l.o5s || 0];
  const k = inViewCounts(l);
  if (k === null) return [l.o5 || 0, l.o5s || 0];
  let on = 0, people = 0, spk = 0;
  for (const [c, x] of k) {
    const share = COUNTRY_ONLINE_5Y[c] ?? l.o5s ?? 0;
    on += x * share; people += x * share * (COUNTRY_GROWTH_5Y[c] ?? growth); spk += x;
  }
  return [people, spk ? on / spk : 0];
}
const COUNTRY_N = {};  // languages listed for each country
for (const l of LANGS) for (const c of l._cc) COUNTRY_N[c] = (COUNTRY_N[c] || 0) + 1;
const COUNTRIES = Object.keys(COUNTRY_N).filter(c => COUNTRY_NAMES[c]).sort((a, b) => COUNTRY_NAMES[a].localeCompare(COUNTRY_NAMES[b]));
// Names for the chosen countries' main languages on the areas map: the ten with the most speakers in
// each country (LinguaMeta's per-country figures, then the area they cover there), at the most central
// point of their largest piece inside it (from the areas step)
export function areaLabels(also) {
  const L = (AREAS && AREAS.labels) || {}, seen = new Set(), out = [];
  for (const c of countrySel) {
    const rows = (L[c] || []).filter(([code]) => BY[code] && !BY[code].extinct && inView(BY[code]) && onMap(BY[code]) && also(BY[code]));
    rows.sort((a, b) => (BY[b[0]]._cs[c] || 0) - (BY[a[0]]._cs[c] || 0) || b[3] - a[3]);
    for (const r of rows.slice(0, 10)) if (!seen.has(r[0])) { seen.add(r[0]); out.push(r); }
  }
  return out;
}
// Two hundred countries: the drop-down has a search box, and lists the ticked ones first. With regions
// chosen it lists only their countries, and choosing regions drops the countries outside them.
export const pruneCountries = () => { for (const c of [...countrySel]) if (!countryInRegions(c)) countrySel.delete(c); };
export function countryPicker() {
  const opts = COUNTRIES.filter(countryInRegions).sort((a, b) => countrySel.has(b) - countrySel.has(a));
  const label = !countrySel.size ? 'All countries' : COUNTRIES.filter(c => countrySel.has(c)).map(c => COUNTRY_NAMES[c]).join(', ');
  const q = countryQuery.trim().toLowerCase();
  return `<details class="msel" id="ctrysel"><summary aria-label="Countries">${esc(label)}</summary><div class="msel-pop long">
    <input type="search" class="msel-find" placeholder="Find a country" aria-label="Find a country" value="${esc(countryQuery)}">
    ${opts.map(c => `<label data-name="${esc(COUNTRY_NAMES[c].toLowerCase())} ${c}"${q && !COUNTRY_NAMES[c].toLowerCase().includes(q) && c !== q && !countrySel.has(c) ? ' hidden' : ''}><input type="checkbox" value="${c}"${countrySel.has(c) ? ' checked' : ''}>${esc(COUNTRY_NAMES[c])} <span class="cnt">${COUNTRY_N[c].toLocaleString()}</span></label>`).join('')}
    ${countrySel.size ? '<button type="button" class="msel-clear">Show all countries</button>' : ''}</div></details>`;
}
// The country drop-down: as wireMsel, plus its search box, which filters the list as you type and
// keeps its text and focus when ticking redraws the list
export function wireCountries(wrap, draw) {
  const d = $(`#${wrap} details`), find = d.querySelector('.msel-find');
  const filter = () => {
    const q = find.value.trim().toLowerCase(); countryQuery = find.value;
    d.querySelectorAll('label[data-name]').forEach(lab => {
      lab.hidden = !!q && !lab.dataset.name.includes(q) && !lab.querySelector('input').checked;
    });
  };
  find.oninput = filter;
  d.ontoggle = () => { if (d.open && document.activeElement !== find) find.focus(); };  // opened: type straight away
  find.onkeydown = e => {  // Enter ticks the first country shown
    if (e.key !== 'Enter') return;
    e.preventDefault();
    const q = find.value.trim().toLowerCase();
    const shown = [...d.querySelectorAll('label[data-name]')].filter(lab => !lab.hidden && !lab.querySelector('input').checked);
    const first = shown.find(lab => lab.dataset.name.startsWith(q)) || shown.find(lab => lab.dataset.name.split(' ').pop() === q) || shown[0];
    if (first) { const box = first.querySelector('input'); box.checked = true; box.dispatchEvent(new Event('change', { bubbles: true })); }
  };
  const redraw = () => {
    notePop(wrap); $(`#${wrap}`).innerHTML = countryPicker(); const nd = $(`#${wrap} details`); nd.open = true; keepPop(wrap);
    wireCountries(wrap, draw); const f = nd.querySelector('.msel-find'); f.focus(); f.setSelectionRange(f.value.length, f.value.length);
  };
  d.onchange = e => {
    if (e.target.type !== 'checkbox') return;
    if (e.target.checked) { countrySel.add(e.target.value); countryQuery = ''; } else countrySel.delete(e.target.value);
    redraw(); draw();
  };
  d.onclick = e => { if (e.target.closest('.msel-clear')) { countrySel.clear(); countryQuery = ''; redraw(); draw(); } };
}
// The families: those with 30 or more living languages or 10 million speakers, by name ("Atlantic-Congo",
// "Indo-European"); smaller families and isolates are found under all families
const FAM_N = {}, FAM_SP = {};
for (const l of LANGS) if (l._gp.length && !l.extinct) { const f = l._gp[0]; FAM_N[f] = (FAM_N[f] || 0) + 1; FAM_SP[f] = (FAM_SP[f] || 0) + (l.speakers || 0); }
export const FAMILIES = Object.keys(FAM_N).filter(f => FAM_N[f] >= 30 || FAM_SP[f] >= 1e7)
  .map(f => [f, DATA.gnodes[f][1]]).sort((a, b) => a[1].localeCompare(b[1]));
export const familyPicker = () => msel('famsel', famSel, FAMILIES.map(([f, n]) => [f, n, '', ` <span class="cnt">${FAM_N[f].toLocaleString()}</span>`]),
  'All families', 'All families', '', 'Show all families').replace('class="msel-pop"', 'class="msel-pop long"');
// Every script in use, by name, with how many languages use it
const SC_N = {};
for (const l of LANGS) for (const s of l._sc) SC_N[s] = (SC_N[s] || 0) + 1;
const SCRIPT_NAMES = DATA.script_names || {};
export const SCRIPTS = Object.keys(SC_N).map(s => [s, SCRIPT_NAMES[s] || s]).sort((a, b) => a[1].localeCompare(b[1]));
// in the address: families by glottocode (fam=atla1278), scripts by code (sc=Ethi)
const FAM_BY_GC = Object.fromEntries(FAMILIES.map(([f]) => [DATA.gnodes[f][0], f]));
export function famScriptParams(q) {
  if (famSel.size) q.set('fam', [...famSel].map(f => DATA.gnodes[f][0]).join(','));
  if (scriptSel.size) q.set('sc', [...scriptSel].join(','));
  return q;
}
export function famScriptFromParams(q, full) {
  if (q.has('fam') || full) { famSel.clear(); (q.get('fam') || '').split(',').filter(g => FAM_BY_GC[g]).forEach(g => famSel.add(FAM_BY_GC[g])); }
  if (q.has('sc') || full) { scriptSel.clear(); (q.get('sc') || '').split(',').filter(s => SC_N[s]).forEach(s => scriptSel.add(s)); }
}
export const scriptPicker = () => msel('scsel', scriptSel, SCRIPTS.map(([s, n]) => [s, n, '', ` <span class="cnt">${SC_N[s].toLocaleString()}</span>`]),
  'All scripts', 'All scripts', '', 'Show all scripts').replace('class="msel-pop"', 'class="msel-pop long"');
export const regionPicker = () => msel('regsel', regionSel, REGIONS.map(r => [r, r, regionDepth(r) ? `<span class="rind" style="width:${regionDepth(r) * 16}px"></span>` : '', ` <span class="cnt">${LANGS.filter(l => l._rg.has(r)).length.toLocaleString()}</span>`, REGION_AKA[r]]),
  'All regions', 'All regions', '', 'Show all regions', 'Find a region');
const REGION_AKA = Object.fromEntries(REGION_INFO.map(x => [x.name, [...x.aka, x.m49 || '']]));
// The filter drop-downs a page shows, each in a span whose id is the page's prefix, the filter's key and "wrap"
// (cregwrap): regions, countries, tiers, families and scripts (a function: the tiers' set is in a later module)
const picks = () => ({ reg: [regionPicker, regionSel, REGIONS.length], tier: [tierPicker, tierSel, TIER_KEYS.length],
  fam: [familyPicker, famSel, FAMILIES.length], sc: [scriptPicker, scriptSel, SCRIPTS.length], spk: [spkPicker, spkSel, SPK_BANDS.length] });
const PICK_KEYS = ['reg', 'ctry', 'tier', 'fam', 'sc', 'spk'];
export const filterBar = (p, keys = PICK_KEYS) => keys.map(k => `<span id="${p}${k}wrap">${k === 'ctry' ? countryPicker() : picks()[k][0]()}</span>`).join('');
// Each choice redraws the page through draw(key) (which may return a promise), then opens its drop-down again
// where it was, the page scrolled as it was
// the page's own redraw, for the bar's filter chips: draw(key), the key of the filter taken off
export let refilter = null;
// how far each open drop-down's list was scrolled when a box in it was ticked: drawn again, it's put back there
export const popTop = {};
export const notePop = w => { popTop[w] = $(`#${w} .msel-pop`)?.scrollTop || 0; };
export const keepPop = w => { const pop = $(`#${w} .msel-pop`); if (pop) pop.scrollTop = popTop[w] || 0; };
export const setRefilter = f => { refilter = f; };
export function wireFilters(p, draw, keys = PICK_KEYS) {
  refilter = draw;
  for (const k of keys) {
    // its list scrolled as it was too (popTop), so the next choice is where it was
    const w = `${p}${k}wrap`, after = async () => { const y = scrollY; await draw(k); (k === 'ctry' ? reopenCountries : reopen)(w); keepPop(w); scrollTo(0, y); };
    if (!$(`#${w}`)) continue;
    if (k === 'ctry') wireCountries(w, after); else { const [make, sel, n] = picks()[k]; wireMsel(w, make, sel, n, after); }
  }
}
// The map frame for the countries ticked (their outlines, and a box around their mainlands), else
// for the regions ticked: their outlines together, and a box around them all
export function regionFrame() {
  const C = GEO.basemap.countries, cs = C ? [...countrySel].map(c => C[c]).filter(Boolean) : [];
  const R = GEO.basemap.regions, fs = cs.length ? cs : R ? [...regionSel].map(r => R[r]).filter(Boolean) : [];
  if (!fs.length) return null;
  if (fs.length === 1) return fs[0];
  return { outline: fs.map(f => f.outline).join(''), box: [Math.min(...fs.map(f => f.box[0])), Math.min(...fs.map(f => f.box[1])),
    Math.max(...fs.map(f => f.box[2])), Math.max(...fs.map(f => f.box[3]))] };
}
// After a view redraws itself, open its drop-down again so several boxes can be ticked in a row
document.addEventListener('click', e => {
  document.querySelectorAll('details.msel[open], details.info[open], details.keydrop[open]').forEach(d => { if (!d.contains(e.target)) d.open = false; });
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') document.querySelectorAll('details.msel[open], details.info[open], details.keydrop[open]').forEach(d => { d.open = false; d.querySelector('summary')?.focus(); });
});
// A small "i" after a fact, opening a note about it (where its figures come from, how it's counted)
export function infoTip(label, html) {
  return `<details class="info"><summary aria-label="${esc(label)}" title="${esc(label)}">i</summary><div class="info-pop" role="note">${html}</div></details>`;
}
// keep an opened note inside the window
document.addEventListener('toggle', e => {
  const d = e.target;
  if (!(d instanceof HTMLElement) || !d.matches('details.info') || !d.open) return;
  const pop = d.querySelector('.info-pop');
  pop.style.left = '';
  const r = pop.getBoundingClientRect(), over = r.right - (document.documentElement.clientWidth - 12);
  if (over > 0) pop.style.left = `${-8 - over}px`;
}, true);
const reopen = wrap => { const d = $(`#${wrap} details`); if (d) d.open = true; };
export const reopenCountries = wrap => { const d = $(`#${wrap} details`); if (!d) return; d.open = true;
  const f = d.querySelector('.msel-find'); if (f) { f.focus(); f.setSelectionRange(f.value.length, f.value.length); } };
// One opportunity as on a language's page: the action, its one line and its size; the language named
// above it where the list spans languages
function oppItem(o, l) {
  return `<a class="otile ocard" href="#opp-${o.id}" title="${esc(o.title)}">
    <span class="dt-h">${TICON[o.technology] || ''}<b>${esc(o.short || o.title)}</b><span class="osize" title="Estimated effort from open resources"><span aria-hidden="true">${esc(o.size)}</span><span class="sr">${EFFORTS[o.size] || ''}</span></span></span>${o.fact ? `<small>${esc(brief(o.fact))}</small>` : ''}${provider !== 'All' ? provMissing(o, l, provider).map(n => `<small class="opp-prov"><span class="xmark" aria-label="Not in">\u2717</span>${esc(n)}</small>`).join('') : ''}</a>`;
}

// Grouped by language, each language where its best opportunity ranks; languages whose one opportunity is
// to start documenting them share a group at the end, named by that action, with the languages as links
function oppGroups(list, one = false) {
  const by = new Map();
  for (const x of list) {
    if (!by.has(x.l.code)) by.set(x.l.code, { l: x.l, n: x.n, items: [] });
    by.get(x.l.code).items.push(x.o);
  }
  const out = [], doc = { doc: true, langs: [] };
  for (const g of by.values()) (!one && g.items.length === 1 && g.items[0].key === 'document' ? doc.langs : out).push(g);
  return doc.langs.length ? [...out, doc] : out;  // the documentation list always last
}
const GROUPS_SHOWN = 20, GROUPS_MORE = 100, DOC_SHOWN = 60;
// speakers, after the name: in the countries or regions chosen, else everywhere
const spk = g => { const n = g.n ?? g.l.speakers; return n ? ` <span class="ospk">${people(n)}</span>` : ''; };
function oppGroup(g) {
  if (!g.doc) return `<section class="ogroup"><h2 class="ogh"><a href="${LH(g.l.code)}">${esc(g.l.name)}</a>${spk(g)}</h2>
    <div class="otiles" style="--c:var(--opp)">${g.items.map(o => oppItem(o, g.l)).join('')}</div></section>`;
  const names = docAll ? g.langs : g.langs.slice(0, DOC_SHOWN);
  return `<section class="ogroup"><h2 class="ogh">Start documenting</h2>
    <div class="ochips" style="--c:var(--opp)">${names.map(x => `<a class="ochip" href="#opp-${x.items[0].id}">${esc(x.l.name)}${spk(x)}</a>`).join('')}${g.langs.length > names.length ? `<button type="button" class="chip" id="docall">And ${(g.langs.length - names.length).toLocaleString()} more</button>` : ''}</div></section>`;
}

let team = 'all', effort = 'all', shownGroups = GROUPS_SHOWN, docAll = false;
// for the bar's chips, which take a team or an effort off
export const oppTeamEffort = () => [team, effort];
export function setOppTeamEffort(t, e) { team = t; effort = e; }
// Effort, from what's openly available (ltdi.opportunities EFFORT): the letters on the cards
const EFFORTS = { S: 'Small effort', M: 'Medium effort', L: 'Large effort', XL: 'Very large effort' };
let withVarieties = false;  // varieties whose speakers write a major standard (Egyptian Arabic, Wu): off by default, as on the Plan page
// The team, effort and varieties menus in the address too (#opportunities?tm=asr&ef=S&v=1), so a shared link
// opens the same list; an address with none of them sets them back to their defaults only when it's the whole story
export function oppParams(q) {
  if (team !== 'all') q.set('tm', team);
  if (effort !== 'all') q.set('ef', effort);
  if (withVarieties) q.set('v', '1');
  return q;
}
export function oppFromHash(h, full) {
  const q = new URLSearchParams(h.split('?')[1] || '');
  if (!full && !['tm', 'ef', 'v'].some(k => q.has(k))) return;
  team = TEAMS[q.get('tm')] ? q.get('tm') : 'all';
  effort = EFFORTS[q.get('ef')] ? q.get('ef') : 'all';
  withVarieties = q.get('v') === '1';
}
export async function opportunities(lang) {
  const focus = lang && BY[lang] ? BY[lang] : null, r = curView();
  if (focus) await need(focus.code);
  else if (!narrowed()) await topOpps();
  // with countries or regions chosen, ranked by reach there: each language's speakers in those places
  const pool = focus ? focus.opportunities.map(o => ({ o, l: focus })) : narrowed() ? await countryPool()
    : TOP.map(o => ({ o, l: BY[o.lang] })).filter(x => inView(x.l));
  if (curView() !== r) return;  // moved on to another view while the files loaded
  const all = pool
    .filter(x => provider === 'All' || provMissing(x.o, x.l, provider).length)
    .filter(x => withVarieties || !x.l.wi || focus)
    .sort((a, b) => prio(b.o) - prio(a.o));
  // each menu counts what the other leaves in
  const inTeam = x => team === 'all' || x.o.teams.includes(team), ofEffort = x => effort === 'all' || x.o.size === effort;
  const byTeam = all.filter(x => inTeam(x) && ofEffort(x)), forTeams = all.filter(ofEffort), forEfforts = all.filter(inTeam);
  const tcount = Object.fromEntries(Object.keys(TEAMS).map(k => [k, forTeams.filter(x => x.o.teams.includes(k)).length]));
  const ecount = Object.fromEntries(Object.keys(EFFORTS).map(k => [k, forEfforts.filter(x => x.o.size === k).length]));
  const groups = oppGroups(byTeam, !!focus), shown = groups.slice(0, shownGroups);
  const filtered = (anyFilter() || provider !== 'All' || team !== 'all' || effort !== 'all') && !focus;
  $('#view').innerHTML = `
    ${focus ? '' : `<div class="controls">
      ${filterBar('o')}
      <button type="button" class="reset" id="oresetf"${filtered ? '' : ' hidden'}>Reset filters</button>
    </div>`}
    <div class="viewbar">
      ${providerSelect('opsel')}
      <select id="tmsel" aria-label="Team focus"><option value="all">Every team (${forTeams.length.toLocaleString()})</option>${Object.entries(TEAMS).filter(([k]) => tcount[k] || team === k).map(([k, t]) => `<option value="${k}"${team === k ? ' selected' : ''}>${esc(t)} (${tcount[k].toLocaleString()})</option>`).join('')}</select>
      <select id="efsel" aria-label="Effort"><option value="all">Any effort (${forEfforts.length.toLocaleString()})</option>${Object.entries(EFFORTS).map(([k, t]) => `<option value="${k}"${effort === k ? ' selected' : ''}>${t} (${ecount[k].toLocaleString()})</option>`).join('')}</select>
      ${focus ? '' : `<label class="switch"><input type="checkbox" role="switch" id="op-var"${withVarieties ? ' checked' : ''}><span class="track" aria-hidden="true"></span>Include varieties of major languages</label>`}
      <button type="button" class="dlink hide-sm" id="op-csv">Download CSV</button>
    </div>
    ${shown.length ? `<div class="opp-list">${shown.map(oppGroup).join('')}</div>` : '<p class="note">No opportunities match these filters.</p>'}
    ${groups.length > shown.length ? `${groups.length - shown.length > GROUPS_MORE ? `<button type="button" class="chip more" id="showmore">Show ${GROUPS_MORE} more</button> ` : ''}<button type="button" class="chip more" id="showall">Show all ${groups.length.toLocaleString()}</button>` : ''}`;
  if ($('#op-var')) $('#op-var').onchange = e => { withVarieties = e.target.checked; shownGroups = GROUPS_SHOWN; docAll = false; opportunities(lang); };
  // every opportunity the filters and menus leave in, in the list's order
  $('#op-csv').onclick = () => download(csvText([['rank', 'language', 'code', 'opportunity', 'teams', 'effort', 'priority', 'page'],
    ...byTeam.map((x, i) => [i + 1, x.l.name, x.l.code, x.o.short || x.o.title, x.o.teams.map(t => TEAMS[t] || t).join('; '), EFFORTS[x.o.size] || x.o.size,
      prio(x.o).toFixed(3), new URL('#opp-' + x.o.id, location.href).href])]), `ltdi-opportunities${focus ? '-' + focus.code : ''}.csv`);
  $('#tmsel').onchange = e => { team = e.target.value; shownGroups = GROUPS_SHOWN; docAll = false; opportunities(lang); };
  $('#efsel').onchange = e => { effort = e.target.value; shownGroups = GROUPS_SHOWN; docAll = false; opportunities(lang); };
  if ($('#oresetf')) $('#oresetf').onclick = () => { clearFilters(); setProvider('All'); team = 'all'; effort = 'all'; shownGroups = GROUPS_SHOWN; docAll = false;
    opportunities(lang); };
  wireFilters('o', () => { shownGroups = GROUPS_SHOWN; docAll = false; return opportunities(lang); });
  $('#opsel').onchange = e => { setProvider(e.target.value); team = 'all'; effort = 'all'; shownGroups = GROUPS_SHOWN; docAll = false; opportunities(lang); };
  const more = $('#showmore'); if (more) more.onclick = () => { shownGroups += GROUPS_MORE; opportunities(lang); };
  const every = $('#showall'); if (every) every.onclick = () => { shownGroups = groups.length; opportunities(lang); };
  const da = $('#docall'); if (da) da.onclick = () => { docAll = true; opportunities(lang); };
  navBox('opps', 'Search for languages, technologies and more', focus ? `${focus.name} (${focus.code})` : '');
}

// The kind of resource, for the starter kit's subheadings (shown when a kit holds more than one kind)
const KIT_GROUP = [[/^asr_open_/, 'Speech-to-text models'], [/^tts_open_/, 'Text-to-speech voices'],
  [/^llm_/, 'Language models'], [/^mt_open_/, 'Translation models'], [/^ocr_open_/, 'Text recognition models'],
  [/^kb_open_/, 'Keyboard layouts'], [/^proof_/, 'Spell-checkers'], [/^ui_/, 'Volunteer translations'],
  [/^massive_/, 'Voice assistant data'], [/^(speech_fleurs|flores|belebele|test_)/, 'Test sets'], [/^(cv_|speech_|open_speech)/, 'Speech data'],
  [/^(parallel_|oldi_seed)/, 'Parallel text'], [/^(web_text|wikipedia|ud_)/, 'Text'], [/^cldr/, 'Locale data'], [/^font_/, 'Fonts'],
  [/^doc_/, 'Linguistic documentation']];
function kitGroups(kit) {
  const out = new Map();
  for (const k of kit) {
    const g = (KIT_GROUP.find(([re]) => re.test(k.id)) || [, 'Other resources'])[1];
    out.set(g, [...(out.get(g) || []), k]);
  }
  return [...out];
}
function docKit(l) {
  const doc = l.doc || {}, out = [];
  if (doc.med_label && l.glottocode) out.push({
    id: 'doc_glottolog', name: 'Glottolog', what: 'Bibliography and most extensive description',
    size: doc.med_label, licence: 'Varies', commercial: 'varies',  // the works it lists keep their own terms
    link: `https://glottolog.org/resource/languoid/id/${encodeURIComponent(l.glottocode)}`,
  });
  if (doc.lexibank) out.push({
    id: 'doc_lexibank', name: 'Lexibank 2', what: 'Standardised comparative phonetic wordlists',
    size: `${big(doc.lexibank[0])} concepts (${doc.lexibank[1]} ${doc.lexibank[1] === 1 ? 'wordlist' : 'wordlists'})`,
    licence: 'Varies', commercial: 'varies', link: 'https://lexibank.clld.org/',
  });
  if (doc.grambank) out.push({
    id: 'doc_grambank', name: 'Grambank', what: 'Structural grammar features',
    size: 'Covered', licence: 'CC BY 4.0', commercial: 'yes',
    link: `https://grambank.clld.org/languages/${encodeURIComponent(doc.grambank)}`,
  });
  if (doc.wals) out.push({
    id: 'doc_wals', name: 'WALS', what: 'Typological features (phonology, grammar, lexicon)',
    size: 'Covered', licence: 'CC BY 4.0', commercial: 'yes',
    link: `https://wals.info/languoid/lect/wals_code_${encodeURIComponent(doc.wals)}`,
  });
  if (doc.phoible) out.push({
    id: 'doc_phoible', name: 'PHOIBLE', what: 'Phoneme inventory',
    size: 'Covered', licence: 'CC BY-SA 3.0', commercial: 'yes',
    link: `https://phoible.org/languages/${encodeURIComponent(doc.phoible)}`,
  });
  if (doc.unimorph) out.push({
    id: 'doc_unimorph', name: 'UniMorph', what: 'Inflected morphological paradigms',
    size: doc.unimorph[1] ? `${big(doc.unimorph[1])} forms` : 'Covered', licence: 'CC BY-SA 3.0', commercial: 'yes',
    link: `https://github.com/unimorph/${encodeURIComponent(doc.unimorph[0])}`,
  });
  if (doc.wiktionary) out.push({
    id: 'doc_wiktionary', name: 'Wiktionary (kaikki.org)', what: 'Structured dictionary extract from Wiktionary',
    size: `${big(doc.wiktionary[1])} senses`, licence: 'CC BY-SA 4.0', commercial: 'yes',
    link: `https://kaikki.org/dictionary/${encodeURIComponent(doc.wiktionary[0])}/index.html`,
  });
  if (l.iso_639_3) out.push({
    id: 'doc_olac', name: 'OLAC', what: 'Catalogue of archival recordings, grammars and texts',
    size: 'Archive index', licence: 'Varies', commercial: 'varies',
    link: `http://www.language-archives.org/language/${encodeURIComponent(l.iso_639_3)}`,
  });
  return out;
}

export async function oppDetail(id) {
  const l = BY[id.split('-')[0]];
  if (!l) return opportunities();
  const r = curRoute();
  await need(l.code);
  if (curRoute() !== r) return;
  const o = l.opportunities.find(y => y.id === id);
  if (!o) return opportunities();
  const facts = DATA.facts[l.code] || {};
  // people, then their share in the ranking table's colours
  // where it's spoken in more than one country, the totals under the counts
  const total = cs => {
    if (cs.length < 2) return '';
    const spk = cs.reduce((a, c) => a + (c.speakers || 0), 0);
    // the speaker-weighted share over the countries with a figure (the others aren't counted as none online)
    const col = k => { const known = cs.filter(c => c[k] != null && c.speakers), kspk = known.reduce((a, c) => a + c.speakers, 0);
      return kspk ? known.reduce((a, c) => a + c.speakers * c[k], 0) / kspk : null; };
    return `<tfoot><tr><th scope="row">Total</th><td class="num">${people(spk)}</td>${['online', 'online_5y'].map(k => `<td class="num">${share(spk * (k === 'online_5y' ? grow : 1), col(k))}</td>`).join('')}</tr></tfoot>`;
  };
  // in five years: of the speakers then, as on the language page (its speaker growth)
  const grow = ((DATA.facts[l.code] || {}).speaker_growth_5y || {}).value || 1;
  const share = (n, v) => v == null ? '—' : `${people(n * v)} <span class="pct p${pctBand(v)}">(${Math.round(v * 100)}%)</span>`;
  // Document it: what's described and where, without a commercial-use column (documentation comes first)
  const isDoc = o.key === 'document', allKit = isDoc ? [...o.kit, ...docKit(l)] : o.kit;
  const kit = allKit.length ? `<div class="tablebox"><table class="otab">
      <thead><tr><th>Resource</th><th>What it is</th><th>${isDoc ? 'Coverage' : 'Details'}</th><th>Licence</th>${isDoc ? '' : '<th>Commercial use</th>'}</tr></thead>
      <tbody>${kitGroups(allKit).map(([g, ks], _, all) => (all.length > 1 ? `<tr class="kgroup"><th colspan="${isDoc ? 4 : 5}" scope="colgroup">${esc(g)}</th></tr>` : '')
        + ks.map(k => `<tr><td><a href="${safeUrl(k.link)}" target="_blank" rel="noopener">${esc(k.name)}</a></td><td>${esc(k.what)}</td><td class="nw">${esc(k.size)}</td><td class="nw">${esc(k.licence || '—')}</td>${isDoc ? '' : `<td class="nw${k.commercial === 'yes' ? ' yn-yes' : k.commercial === 'no' ? ' yn-no' : ''}">${esc(COMMERCIAL[k.commercial] || '—')}</td>`}</tr>`).join('')).join('')}</tbody></table></div>`
    : '<p class="note">No open resources found in tracked sources.</p>';
  // for builders: the writing system's engineering flags, close better-supported relatives in the same
  // script, and load_dataset() lines for the kit's datasets on Hugging Face
  const kitInds = new Set(o.kit.flatMap(k => k.indicator === 'web_text_words' ? ['web_text_fineweb2', 'web_text_madlad'] : [k.indicator]));
  const loads = [...new Set(l.hf.filter(([i]) => kitInds.has(i)).map(([, repo, cfg]) => `load_dataset("${repo}"${cfg ? `, "${cfg}"` : ''})`))];
  const kin = l.kin.filter(c => BY[c]), flags = flagLabels(l);
  const bits = [
    flags.length && ['Engineering', esc(flags.join('; '))],
    kin.length && ['Better-supported relatives', kin.map(c => `<a href="${LH(c)}" data-lang="${c}">${esc(BY[c].name)}</a>`).join(', ')],
    loads.length && ['Load in Python', `<pre class="dbcode" id="loadpy">from datasets import load_dataset\n${esc(loads.join('\n'))}</pre><button type="button" class="chip" id="copyload">Copy</button>`],
  ].filter(Boolean);
  const builders = bits.length ? `<h3 class="panel-h">For builders</h3><div class="tablebox"><table class="otab obuild"><tbody>${bits.map(([h, v]) => `<tr><th scope="row">${h}</th><td>${v}</td></tr>`).join('')}</tbody></table></div>` : '';
  const countries = l.reach_by_country.length ? `<div class="tablebox"><table class="otab opp-reach">
      <thead><tr><th>Country</th><th class="num">Speakers</th><th class="num">Online</th><th class="num">Online in 5 yrs</th></tr></thead>
      <tbody>${l.reach_by_country.map(c => `<tr><td>${esc(c.name)}</td><td class="num">${people(c.speakers)}</td>${[c.online, c.online_5y].map((v, i) => `<td class="num">${share(c.speakers * (i === 1 ? grow : 1), v)}</td>`).join('')}</tr>`).join('')}</tbody>${total(l.reach_by_country)}</table></div>` : '';
  // every source this card checked, with what it records for the language (or that it doesn't list it)
  // Yes first, then the other sources that record something, then those with no result for the language
  // services and benchmarks only: datasets are linked in "Ready to use" above
  const kitIds = new Set(o.kit.map(k => k.id));
  const isData = i => i in CFG.data.indicators || /^(cv_|speech_|massive_)/.test(i);
  const ids = (o.checked || o.evidence).filter(i => !kitIds.has(i) && !isData(i));
  const yes = i => facts[i] && showValue(facts[i]) === 'Yes';
  const checked = [...ids.filter(yes), ...ids.filter(i => facts[i] && !yes(i)), ...ids.filter(i => !facts[i])].map(i => {
    const f = facts[i], name = (SVC[i] ? `${SVC[i][0]}${SVC[i][1] ? ` \u2013 ${SVC[i][1]}` : ''}` : '') || L[i] || (f && f.source) || i;
    if (!f) return `<tr><td>${esc(name)}</td><td class="muted">${ROLE_OF[i] === 'measured' ? 'No published result' : 'Not listed'}</td><td class="nw">—</td><td></td></tr>`;
    const v = showValue(f), yn = v === 'Yes' ? ' class="yn-yes"' : v === 'No' ? ' class="yn-no"' : '';
    return `<tr><td><a href="${safeUrl(f.url.split(' ')[0])}" target="_blank" rel="noopener">${esc(name)}</a></td><td${yn}>${esc(v)}</td><td class="nw">${esc(fmtDay(f.retrieved))}</td><td>${esc(f.note || '')}</td></tr>`;
  }).join('');
  const needs = o.steps && o.steps.length ? o.steps : [[o.gap_text || o.title, o.missing], ...(o.also || [])];  // practical steps
  $('#view').innerHTML = `
    <div class="opp-hero" style="--c:var(--opp)">
      <h2><a href="${LH(l.code)}">${esc(l.name)}</a>: ${esc(o.short || o.title)}${slButton(l).replace('class="slbtn"', 'class="slbtn inl"')}</h2>
      ${o.fact ? `<p class="why">${esc(o.fact)}</p>` : ''}
      <div class="opp-foot"><span></span><button type="button" class="chip" id="copylink">Copy link</button></div>
    </div>
    <h3 class="panel-h">Ready to use</h3>${kit}
    <h3 class="panel-h">Still needed</h3><div class="tablebox"><table class="otab">
      <thead><tr><th>Step</th><th>Notes</th></tr></thead>
      <tbody>${needs.map(([g, w]) => `<tr><td>${esc(g)}</td><td>${esc(w)}</td></tr>`).join('')}</tbody></table></div>
    ${countries ? `<h3 class="panel-h">Who it would reach</h3>${countries}` : ''}${builders}
    <section class="srcpanel"><details class="prov"><summary>${TW}<span class="dd-title">Sources</span></summary>${checked ? `<div class="ptable"><table class="pt-main osrc-t">
      <colgroup>${[24, 18, 12, 46].map(w => `<col style="width:${w}%">`).join('')}</colgroup>
      <thead><tr><th scope="col">Source</th><th scope="col">For ${esc(l.name)}</th><th scope="col">Retrieved</th><th scope="col">Notes</th></tr></thead>
      <tbody>${checked}</tbody></table></div>` : '<p class="note">None of the tracked sources record anything for this language.</p>'}${dataLinks(l.code)}</details></section>
    <p class="note">Something out of date or missing for ${esc(l.name)}? Email <span class="email">${CORRECTIONS_EMAIL}</span> or <a href="${REPO_URL}/issues/new?template=correction.yml&title=${encodeURIComponent(`Correction: ${l.name} [${l.code}] `)}&language=${encodeURIComponent(`${l.name} [${l.code}]`)}" target="_blank" rel="noopener">report a correction on GitHub</a>.</p>`;
  document.querySelectorAll('.obuild a[data-lang]').forEach(a => a.onclick = e => { e.preventDefault(); go('lang-' + a.dataset.lang); });
  if ($('#copyload')) $('#copyload').onclick = async e => {
    try { await navigator.clipboard.writeText($('#loadpy').textContent); e.target.textContent = 'Copied'; } catch { e.target.textContent = 'Select and copy'; }
  };
  $('#copylink').onclick = async e => {
    const url = location.href.split('#')[0] + '#opp-' + o.id;
    try { await navigator.clipboard.writeText(url); flash(e.target, 'Link copied'); }
    catch { e.target.textContent = url; }
  };
}
// for other modules, which can read these bindings but not assign them
export function setCountryQuery(v) { countryQuery = v; }
