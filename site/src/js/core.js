// The public site loads its data as data/index.js (window.LTDI_DATA, LTDI_MAP, LTDI_LANGS) and gives each
// language its own address, /language/<code>; the preview inlines the data and uses #lang-<code>.
import { countryIn, inView } from './opportunities.js';
import { TIER_DESC, TIER_LABEL } from './ranking.js';
import { nearNames, pickMatches } from './names.js';
import { GEO, mapPage, setMapFocus, setMapFocusFresh } from './map.js';
import { route } from './routing.js';
export const DATA = window.LTDI_DATA || JSON.parse(document.getElementById('ltdi-data').textContent);
export const PATHS = !!window.LTDI_DATA;
export const LH = code => PATHS ? `/language/${code}` : `#lang-${code}`;  // a language page's address
// Views with a page of their own on the public site (ltdi/pages.py), so search engines can find them
export const VIEW_PATH = /^\/(about|opportunities)\/?$/;
// The current view: lang-yo for /language/yo, about for /about, otherwise what follows the #
export function curRoute() {
  const m = PATHS && location.pathname.match(/^\/language\/([a-z0-9]+)\/?$/);
  const v = PATHS && !location.hash && location.pathname.match(VIEW_PATH);
  return v ? v[1] : m && (!location.hash || location.hash.startsWith('#lang-')) ? 'lang-' + m[1] : location.hash.slice(1);
}
// The view without the filters in its address (#ranking?r=Africa -> ranking)
export const curView = () => curRoute().split('?')[0];
// Go to a view: languages by their path, everything else by its # on the home page
export function go(h) {
  if (!PATHS) { location.hash = h; return; }
  const m = h.match(/^lang-([a-z0-9]+)$/);
  history.pushState(null, '', m ? `/language/${m[1]}` : VIEW_PATH.test('/' + h) ? '/' + h : '/#' + h);
  route();
}
// The UN M49 regions, in order (config/m49_regions.csv): a letter each, its parent, M49's own name and other names
export const REGION_OF = Object.fromEntries((DATA.regions || []).map(([k, n]) => [k, n]));
export const REGION_PARENT = Object.fromEntries((DATA.regions || []).map(([, n, p]) => [n, p ? REGION_OF[p] : '']));
export const REGION_INFO = (DATA.regions || []).map(([, n, , m49, aka]) => ({ name: n, m49, aka: aka ? aka.split(';') : [] }));
// a region and every region above it: West Africa, Sub-Saharan Africa, Africa
export const regionLine = r => { const out = []; while (r && !out.includes(r)) { out.push(r); r = REGION_PARENT[r]; } return out; };
// Extinct languages keep their pages and turn up in search, but are left out of the ranking, totals,
// charts and map (LANGS) unless chosen in the ranking's endangerment drop-down
// Tables an address indexes into have no prototype, so a name like "constructor" or "toString" in an
// address finds nothing rather than one of Object's own methods
export const dict = entries => Object.assign(Object.create(null), Object.fromEntries(entries));
// A language. Its fields come as the index has them (build_site.split, compact); those below are read from the short
// forms the first time they're asked for, and kept: a page about one language shouldn't wait for 7,450
const words = s => s ? s.split(' ').filter(Boolean) : [];
const TECHS = Object.keys(DATA.config.dimensions.tech.technologies);
class Language {
  $gaps; $scores; $raw; $dimensions; $levels; $under; $quality; $cs; $cc; $im; $sc; $fx; $of; $gp; $csc; $rg; $hr; $offers;
  get gaps() { return this.$gaps ??= Object.fromEntries([...(this.gx || '')].map((c, i) => [DATA.gap_order[i], GAP_CODE[c]]).filter(([, g]) => g)); }
  get scores() { return this.$scores ??= Object.fromEntries(DATA.dim_order.map((k, i) => [k, this.s[i]])); }
  get raw() { return this.rw ? this.$raw ??= Object.fromEntries(DATA.dim_order.map((k, i) => [k, this.rw[i]]).filter(([, v]) => v != null)) : null; }
  get dimensions() { return this.$dimensions ??= Object.fromEntries(DATA.dim_order.map((k, i) => [k, { score: this.s[i], indicators: {} }])); }
  set dimensions(v) { this.$dimensions = v; }  // its own detail, once loaded
  get endangerment() { return this.en != null ? DATA.endangerment_levels[this.en] : null; }
  get opportunity_count() { return this.oc; }
  get levels() { return this.$levels ??= Object.fromEntries(TECHS.map((t, i) => [t, LEVEL_CODE[this.lv[i]]])); }
  get under() { return this.un ? this.$under ??= Object.fromEntries(TECHS.map((t, i) => [t, this.un[i] || 'a'])) : undefined; }
  // its label for each technology with any
  get quality() { return this.$quality ??= this.ql ? Object.fromEntries(DATA.quality_order.map((t, i) => [t, QUALITY_CODE[this.ql[i]]]).filter(([, v]) => v)) : {}; }
  // its countries, with speakers there where LinguaMeta gives them ("us:319000000 gb:64000000 jm")
  get _cs() { return this.$cs ??= Object.fromEntries(words(this.cc).map(t => { const [c, n] = t.split(':'); return [c, n ? +n : null]; })); }
  get _cc() { return this.$cc ??= new Set(Object.keys(this._cs)); }
  get _im() { return this.$im ??= new Set(words(this.im)); }  // countries where only immigrant communities speak it
  get _sc() { return this.$sc ??= words(this.sc); }  // its scripts, main one first
  get _fx() { return this.$fx ??= [...(this.fx || '')]; }  // engineering flags (DATA.flags)
  get _of() { return this.$of ??= Object.fromEntries(words(this.of).map(t => { const [c, st] = t.split(':'); return [c, st || 'o']; })); }  // official status by country (CLDR)
  get _gp() { return this.$gp ??= words(this.gp).map(x => parseInt(x, 36)); }  // Glottolog groups above it, family first (DATA.gnodes)
  get _csc() { return this.$csc ??= Object.fromEntries(words(this.csc).map(t => { const [c, v] = t.split('='); return [c, v.split(',')]; })); }
  // every region it's spoken in, not just its home: English counts in the Americas and Oceania too
  get _rg() { return this.$rg ??= new Set([...(this.rg || '')].map(c => REGION_OF[c]).concat(this.region ? [this.region] : [])); }
  get _hr() { return this.$hr ??= new Set(this.hr ? regionLine(REGION_OF[this.hr]) : this.region ? [this.region] : []); }  // its home sub-region and those above it
  get _offers() { return this.$offers ??= new Set(this.offers.map(i => DATA.services[i].id)); }
  // the file its detail is in (build_site: SHARD_SIZE languages a file, in code order)
  get shard() { return Math.floor(ALL.reduce((n, l) => n + (l.code < this.code), 0) / DATA.shard_size); }
}
// The languages, from the index's columns (build_site.tabulate)
export const ALL = (({ n, all, some, few }) => {
  const out = Array.from({ length: n }, () => new Language());
  for (const [k, vs] of Object.entries(all)) for (let i = 0; i < n; i++) out[i][k] = vs[i];
  for (const [k, vs] of Object.entries(some)) for (let i = 0; i < n; i++) out[i][k] = vs[i] ?? undefined;  // on every one, so they stay alike, which browsers read fastest
  for (const [k, [steps, vs]] of Object.entries(few)) { let at = 0; steps.forEach((d, i) => { out[at += d][k] = vs[i]; }); }
  for (const l of out) { if (l.iso_639_3 === 1) l.iso_639_3 = l.code; l.region = REGION_OF[l.region] || l.region; }
  return out;
})(DATA.languages);
export const BY = Object.create(null);
for (const l of ALL) BY[l.code] = l;
export const LANGS = ALL.filter(l => !l.extinct);
export const CFG = DATA.config.dimensions, L = DATA.labels;
export const numWord = n => ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'][n] || String(n);
// The page carries an index (every language's scores, coverage and gaps, and the top opportunities).
// Each language's own detail (facts, opportunities, reach by country) is embedded when small,
// otherwise fetched the first time one of its pages opens, from data/lang/<shard>.json, which holds
// the detail of the languages in that shard (so the site is a few dozen files, not thousands).
const EMBED = window.LTDI_DATA ? window.LTDI_LANGS || null : JSON.parse(document.getElementById('ltdi-langs').textContent || 'null');
const SHARDS = {};
// a file that failed to load isn't kept: the next view that needs it fetches it again
export const getJSON = u => fetch(u).then(r => { if (!r.ok) throw new Error(`${r.status} ${u}`); return r.json(); });
const shard = n => SHARDS[n] ??= getJSON(`data/lang/${n}.json?v=${DATA.v}`).catch(e => { delete SHARDS[n]; throw e; });
export const RULES = DATA.rules, RES = DATA.resources;
DATA.facts = {};
const LEVEL_CODE = { f: 'full', p: 'part', o: 'open', n: 'none' };
const GAP_CODE = { n: 'none', o: 'open' };
const QUALITY_CODE = { g: 'good', f: 'fair', l: 'low', n: 'none', x: 'na' };
// A quality label, the same on every page: a small square in its colour and its name (ltdi/quality.py: the bands)
const QUALITY_NAME = { good: 'Good', fair: 'Fair', low: 'Low', none: 'Not measured', na: 'Not applicable' };  // na: English, for what's measured into English
export const qualityMark = q => `<span class="ql q-${q}"><i aria-hidden="true"></i>${QUALITY_NAME[q]}</span>`;
export const qualityKey = `<span class="ql-key"><span>Quality:</span>${['good', 'fair', 'low'].map(qualityMark).join('')}</span>`;
// A service's counted figure for a language: { band, text: "39.5% WER" }, or undefined where it isn't measured
const FIGURES = {};
export function measuredFor(l, id) {
  const f = (FIGURES[id] ??= Object.fromEntries((DATA.figures[id] || '').split(' ').filter(Boolean).map(x => x.split(':'))))[l.code];
  if (!f) return;
  const value = +f.slice(1).replace('c', ''), v = value.toFixed(1);
  return { band: QUALITY_CODE[f[0]], value, text: id.startsWith('mt_') ? `${v} chrF++` : `${v}% ${f.endsWith('c') ? 'CER' : 'WER'}` };
}
// The best band among some services' figures, as a technology's label takes it, with the figure behind it
export const bestMeasured = (l, ids) => ids.filter(id => l._offers.has(id)).map(id => measuredFor(l, id)).filter(Boolean)
  .sort((a, b) => ['good', 'fair', 'low'].indexOf(a.band) - ['good', 'fair', 'low'].indexOf(b.band) || (a.text.endsWith('chrF++') ? b.value - a.value : a.value - b.value))[0];
export const qualityName = q => QUALITY_NAME[q];
// An opportunity carries only what differs by language; the rest is on its rule
const withRule = (o, lang) => ({ ...RULES[o.key], ...o, id: `${lang}-${o.key}` });
// The top opportunities worldwide (data/top_opportunities.json), fetched when the Opportunities tab first needs them
export let TOP = [], TOPP;
// every opportunity, its priorities worked out from b, u and m as ltdi.opportunities.rank does
const oppReach = n => Math.max(0, Math.log10(Math.max(n, 1)) - 4);
// the file is a table (build_site.table_opps): each row's texts by their place in the lists beside it
const untable = t => t.rows ? t.rows.map(([k, s, f, z, b, u0, u1, u2, m, lang]) =>
  ({ key: t.keys[k], short: t.shorts[s], fact: t.facts[f], size: t.sizes[z], b, u: [u0, u1, u2], m, lang })) : t;
export const topOpps = () => TOPP ??= getJSON(`data/top_opportunities.json?v=${DATA.v}`).then(untable).catch(() => { TOPP = null; return []; }).then(t => (TOP = t.map(o => withRule({ ...o,
  priority: oppReach(o.u[0]) * o.b, priority_now: oppReach(o.u[1]) * o.b, priority_5y: oppReach(o.u[2]) * o.b * o.m }, o.lang))));
// With countries or regions chosen, every opportunity of the languages spoken there (data/country_opportunities.json
// lists each country's languages and speakers, fetched once), ranked by reach there: each one's potential
// users scaled to the language's speakers in the countries chosen, then priority = reach x (gap x need x
// weight) [x momentum], as for the global list
let COPP = null;
// Each language's variety names, for search (data/varnames.json), fetched when three letters are first typed;
// the search then runs again with them
let VARP = null;
function loadVarNames() {
  if (VARP) return;
  VARP = getJSON(`data/varnames.json?v=${DATA.v}`).then(m => {
    for (const [c, v] of Object.entries(m)) if (BY[c] && !BY[c].vn) BY[c].vn = v;
    VARP = true;
    const a = document.activeElement;
    if (a?.matches?.('input.pick, #go') && a.value.trim().length >= 3) a.dispatchEvent(new Event('input', { bubbles: true }));
  }).catch(() => { VARP = null; });
}
document.addEventListener('input', e => { if (e.target.matches?.('input.pick, #go') && e.target.value.trim().length >= 3) loadVarNames(); });
// The over-time history, for the Charts page only (data/history.json), fetched when that first opens
export let HIST = null, HISTP;
export const histData = () => HISTP ??= getJSON(`data/history.json?v=${DATA.v}`).catch(() => { HISTP = null; return null; }).then(h => (HIST = h));
const countryOpps = () => COPP ??= getJSON(`data/country_opportunities.json?v=${DATA.v}`).catch(e => { COPP = null; throw e; });
export async function countryPool() {
  const [d] = await Promise.all([countryOpps(), topOpps()]), here = new Map();
  // the countries chosen, or every country in the regions chosen
  for (const [c, rows] of Object.entries(d.by_country)) if (countryIn(c)) for (const [lang, n] of rows) here.set(lang, (here.get(lang) || 0) + n);
  const reach = n => Math.max(0, Math.log10(Math.max(n, 1)) - 4);
  return TOP.filter(o => here.has(o.lang)).map(o => {
    const f = Math.min(1, here.get(o.lang) / (o.u[0] || here.get(o.lang)));
    return { o: { ...o, priority: reach(o.u[0] * f) * o.b, priority_now: reach(o.u[1] * f) * o.b, priority_5y: reach(o.u[2] * f) * o.b * o.m }, l: BY[o.lang], n: here.get(o.lang) };
  }).filter(x => x.l && inView(x.l));
}
// A kit item's link: Wikipedia's is the language's own Wikipedia, not the dumps page
const kitLink = (c, i) => { const f = DATA.facts[c][i]; return /^wikipedia_/.test(i) && f && /\.wikipedia\.org\//.test(f.url) ? { link: f.url } : {}; };
export async function need(...codes) {
  await Promise.all(codes.filter(c => BY[c] && !BY[c].opportunities).map(async c => {
    const d = EMBED ? EMBED[c] : (await shard(BY[c].shard))[c];
    const l = BY[c];
    const facts = { ...DATA.fact_defaults };
    for (const i of d.lacks || []) delete facts[i];
    const decode = fs => Object.fromEntries(Object.entries(fs).map(([i, [value, s, note]]) => {
      const [source, u, retrieved, method] = DATA.sources[s], url = u.replaceAll('{lang}', c);
      return [i, { value, unit: DATA.units[i], source, url, retrieved, method, note: note || '' }];
    }));
    DATA.facts[c] = decode({ ...facts, ...d.facts });
    Object.assign(l, { dimensions: d.dimensions, reach_by_country: d.reach_by_country, countries: d.countries,
                       glottocode: d.glottocode, script_names: d.script_names, note: d.note, source: d.source, speakers_source: d.speakers_source, speakers_note: d.speakers_note,
                       fact_sources: d.fact_sources || {}, endangerment_source: d.endangerment_source,
                       samples: d.samples, hear: d.hear, licensed: d.licensed, hf: d.hf || [], kin: d.kin || [], doc: d.doc, pt: d.pt || {}, qm: d.qm || {}, mem: d.mem || [], mac: d.mac,
                       ...(d.vn ? { vn: d.vn } : {}) });
    // each opportunity's fields as most languages have them (DATA.opp_usual), then its own
    l.opportunities = d.opportunities.map(own => { const o = { ...(DATA.opp_usual || {})[own.key], ...own };
      if (o.checked === '=') o.checked = o.evidence;
      return { ...withRule(o, c), kit: o.kit.map(([i, size]) => ({ ...RES[i], id: i, size, ...kitLink(c, i) })) }; });
  }));
}
let navPhrase = null;
export function setNavPhrase(fn) { navPhrase = fn; }
(function wirePickers() {
  const listOf = inp => document.getElementById(inp.id + '-list');
  const close = inp => { const ul = listOf(inp); if (ul) { ul.hidden = true; inp.setAttribute('aria-expanded', 'false'); } inp.removeAttribute('aria-activedescendant'); };
  const choose = (inp, item) => {
    if (item.hash) { inp.value = ''; if (navMode === 'filter' && navFilter) navFilter(''); close(inp); inp.blur(); go(item.hash); return; }
    const { l } = item;
    if (inp.id === 'go' && navMode === 'filter') { close(inp); inp.blur(); go(`lang-${l.code}`); return; }
    inp.value = `${l.name} (${l.code})`; close(inp); inp.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const show = inp => {
    // the languages by that name; else those a longer search names; else, where it isn't filters either, the
    // nearest names
    const ul = listOf(inp); let langHits = pickMatches(inp.value);
    const phrase = inp.id === 'go' && navPhrase ? navPhrase(inp.value, langHits) : null;
    if (!langHits.length) langHits = phrase?.named?.map(l => ({ l })) || (phrase ? [] : nearNames(inp.value));
    // on the Ranking the box filters the list by name as you type: its list offers a phrase's filters, before them a
    // language whose code was typed ("eng", which also begins England), and languages the Ranking leaves out
    const filtering = inp.id === 'go' && navMode === 'filter';
    const filters = phrase?.hash ? phrase : null;
    const typed = inp.value.trim().toLowerCase(), isCode = l => [l.code, l.iso_639_3].includes(typed);
    const coded = filters && !filters.first ? langHits.filter(({ l }) => isCode(l)) : [];
    const unranked = langHits.filter(x => x.l.extinct && !coded.includes(x) && (isCode(x.l) || x.l.name.toLowerCase() === typed));
    const found = filtering ? [...coded, ...(filters ? [filters] : []), ...unranked] : filters ? (filters.first ? [filters, ...langHits] : filters.second && langHits.length ? [langHits[0], filters, ...langHits.slice(1)] : [...langHits, filters]) : langHits;
    ul._found = found; ul._active = found.length ? 0 : -1;
    ul.innerHTML = found.map((item, i) => item.hash
      ? `<li role="option" class="pick-filter" id="${inp.id}-o${i}" data-i="${i}" aria-selected="${i === 0}">${item.tag ? `<span class="pf-tag">${item.tag}</span> ` : ''}${item.html} <span class="auto">${item.count.toLocaleString()} ${item.count === 1 ? 'language' : 'languages'}</span></li>`
      : `<li role="option" id="${inp.id}-o${i}" data-i="${i}" aria-selected="${i === 0}">${esc(item.l.name)}
      <span class="auto">${item.also ? esc(item.also) : esc(item.l.autonym && item.l.autonym !== item.l.name ? item.l.autonym : '')} [${item.l.code}]</span></li>`).join('')
      || '<li class="none" aria-disabled="true">No language found</li>';
    ul.hidden = !inp.value.trim() || (filtering && !found.length);
    inp.setAttribute('aria-expanded', String(!ul.hidden));
    // the highlighted choice (the first), for screen readers as for sight
    if (!ul.hidden && found.length) inp.setAttribute('aria-activedescendant', `${inp.id}-o0`); else inp.removeAttribute('aria-activedescendant');
  };
  const move = (inp, d) => {
    const ul = listOf(inp); if (ul.hidden || !ul._found?.length) return;
    ul._active = (ul._active + d + ul._found.length) % ul._found.length;
    ul.querySelectorAll('li[role=option]').forEach((li, i) => li.setAttribute('aria-selected', String(i === ul._active)));
    const li = ul.children[ul._active]; li.scrollIntoView({ block: 'nearest' }); inp.setAttribute('aria-activedescendant', li.id);
  };
  document.addEventListener('input', e => { if (e.target.matches?.('input.pick')) show(e.target); });
  document.addEventListener('keydown', e => {
    const inp = e.target; if (!inp.matches?.('input.pick')) return;
    const ul = listOf(inp);
    if (inp.id === 'go' && navMode === 'filter' && ul.hidden) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); ul.hidden ? show(inp) : move(inp, 1); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); move(inp, -1); }
    else if (e.key === 'Enter') { const item = ul?._found?.[ul._active]; if (!ul.hidden && item) { e.preventDefault(); choose(inp, item); } }
    else if (e.key === 'Escape') close(inp);
  });
  document.addEventListener('mousedown', e => {
    const li = e.target.closest?.('.picklist li[role=option]');
    if (!li) return;
    e.preventDefault();  // keep focus in the box until the choice is made
    const inp = li.closest('.pickwrap').querySelector('input.pick');
    choose(inp, listOf(inp)._found[+li.dataset.i]);
  });
  document.addEventListener('focusout', e => { if (e.target.matches?.('input.pick')) close(e.target); });
})();
const pickedCode = v => { const m = /\(([^()]+)\)\s*$/.exec(v || ''); return m && BY[m[1]] ? m[1] : null; };
// The search box beside the tabs does what suits the page (each view sets it with navBox):
//   filter   the ranking: filters the list as you type, no drop-down (navFilter redraws it)
//   opps     opportunities: the drop-down's choice filters them to that language
//   map      charts: the choice is found on the map
//   go       anywhere else: the choice's page opens (or a filter phrase opens Ranking)
let navMode = 'go', navFilter = null;
// the box's text is shorter on a phone, where it has a row of its own, and on a tablet, where it shares one (its label stays whole)
const NARROW = matchMedia('(max-width: 960px)'), TIGHT = matchMedia('(min-width: 641px) and (max-width: 820px)');
const BOX_TEXT = 'Search for languages, technologies and more', BOX_SHORT = 'Search languages and more', BOX_TIGHT = 'Search';
export const narrowBox = () => NARROW.matches, tightBox = () => TIGHT.matches;
export const boxText = t => t !== BOX_TEXT ? t : TIGHT.matches ? BOX_TIGHT : NARROW.matches ? BOX_SHORT : t;
for (const q of [NARROW, TIGHT]) q.addEventListener('change', () => { const inp = document.getElementById('go'); if ([BOX_TEXT, BOX_SHORT, BOX_TIGHT].includes(inp.placeholder)) inp.placeholder = boxText(BOX_TEXT); });
export function navBox(mode, placeholder, value = '') {
  const inp = document.getElementById('go');
  navMode = mode; navFilter = null;
  inp.placeholder = boxText(placeholder); inp.setAttribute('aria-label', placeholder);
  inp.value = value;
  const ul = document.getElementById('go-list'); ul.hidden = true;
  // a combobox in every view: on the Ranking its list opens only for a phrase's filters
  inp.removeAttribute('aria-activedescendant');
  inp.setAttribute('aria-expanded', 'false');
}
document.getElementById('go').addEventListener('input', e => {
  // a phrase that reads as filters ("Kenya no ASR") doesn't also filter the list by name: its choice opens below
  if (navMode === 'filter' && navFilter) { const v = e.target.value, ph = navPhrase && navPhrase(v, pickMatches(v)); navFilter(ph?.named ? ph.named[0].name : ph && ph.first ? '' : v); }
  if (navMode === 'opps' && !e.target.value && /^opportunities-/.test(curRoute())) go('opportunities');  // cleared: all again
  if (navMode === 'map' && !e.target.value && document.getElementById('worldmap')) { setMapFocus(null); const y = scrollY; mapPage(); scrollTo(0, y); }  // cleared: the whole map
});
// The arrow in the search box: as Enter would (the box keeps focus, so its list stays open)
document.getElementById('gobtn').addEventListener('mousedown', e => e.preventDefault());
document.getElementById('gobtn').addEventListener('click', () => {
  const inp = document.getElementById('go');
  if (document.activeElement !== inp) { inp.focus(); inp.dispatchEvent(new Event('input', { bubbles: true })); }  // reached by Tab: its list again
  inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
});
document.getElementById('go').addEventListener('change', e => {
  if (navMode === 'filter') return;
  const c = pickedCode(e.target.value);
  if (navMode === 'opps') {  // a language filters the opportunities; an empty box shows them all
    if (c) go('opportunities-' + c);
    else if (!e.target.value.trim()) go('opportunities');
    return;
  }
  if (!c) return;
  if (navMode !== 'map') e.target.value = '';
  e.target.blur();
  if (navMode === 'map' && GEO && document.getElementById('worldmap')) {
    setMapFocus(c); setMapFocusFresh(true);
    const y = scrollY; mapPage(); scrollTo(0, y);  // the page stays put, so the box stays in reach
  } else go('lang-' + c);
});
export const DIMS = [['tech', 't', '--tech'], ['data', 'd', '--data']];  // the order on a language's page
export const $ = (s, el = document) => el.querySelector(s);
// A link to a source: http and https addresses only (anything else from upstream data goes nowhere)
export const safeUrl = u => /^https?:\/\//i.test(u = String(u ?? '').trim()) ? esc(u) : '#';
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Where the floor lifts a dimension, its unfloored score: what the rank goes by among languages the floor puts level
export const rawText = l => l.raw ? `Before the floor of ${DATA.config.meta.floor}: ${DIMS.filter(([k]) => k in l.raw).map(([k]) => `${CFG[k].label.toLowerCase()} ${l.raw[k].toFixed(3)}`).join(', ')}` : '';

// A language's tier [key, label]; or of a tier key's
export const tierOf = l => { const k = typeof l === 'string' ? l : l.tier; return [k, TIER_LABEL[k] || k]; };
export const tierChip = l => { const [c, t] = tierOf(l); return `<span class="tier ${c}"${TIER_DESC[c] ? ` title="${esc(TIER_DESC[c])}"` : ''}>${esc(t)}</span>`; };
// n in the largest unit it reaches once rounded, so 999,960 reads 1.0M, not 1000K; dec(size) gives the decimals
const UNITS = [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']];
export function abbrev(n, dec, plain = x => String(Math.round(x))) {
  const at = i => (n / UNITS[i][0]).toFixed(dec(UNITS[i][0], n)) + UNITS[i][1];
  for (let i = 0; i < UNITS.length; i++) {
    if (n < UNITS[i][0]) continue;
    return i && parseFloat(at(i)) >= 1000 ? at(i - 1) : at(i);
  }
  return Math.round(n) >= 1000 ? at(UNITS.length - 1) : plain(n);
}
export function people(n) {
  if (!n) return '—';
  return abbrev(n, size => size >= 1e9 ? 2 : size === 1e6 ? (n >= 1e8 ? 0 : 1) : 0);
}
export const big = n => abbrev(n, () => 1, x => x.toLocaleString());
export function showValue(f) {
  if (!f) return 'not collected';
  const v = f.value;
  if (f.unit === 'bool') return v ? 'Yes' : 'No';
  if (f.unit === 'level 0-3') return ['Not in CLDR', 'Basic', 'Moderate', 'Modern'][v] ?? v;
  if (f.unit === 'words') return big(v) + ' words';
  if (f.unit === 'hours') return (v >= 100 ? Math.round(v).toLocaleString() : v.toFixed(1)) + ' h';
  if (f.unit === 'articles') return big(v) + ' articles';
  if (f.unit === '% of English') return v + '% of English';
  if (/^features of \d+$/.test(f.unit)) return `${v} of ${f.unit.split(' ').pop()} features`;
  if (f.unit === 'accuracy') return (v * 100).toFixed(1) + '% accuracy';
  if (/^types of/.test(f.unit)) return `${v} of ${f.unit.split(' ').pop()} voice types`;
  if (f.unit === '% WER') return v >= 100 ? 'No published WER under 50%' : v + '% WER';
  if (f.unit === 'WER band') return f.note.replace(/, as .*/, '');
  if (f.unit === 'editors') return big(v) + ' active editors';
  if (f.unit === 'sentence pairs') return big(v) + ' sentence pairs';
  if (f.unit === 'expressions') return big(v) + ' expressions';
  if (f.unit === 'datasets') return big(v) + ' datasets';
  // the datasets tagged, as Hugging Face's list shows them; the score weights mass-tagged ones in part
  if (f.unit === 'datasets, weighted') {
    const n = +((/^([\d,]+) datasets?\b/.exec(f.note || '') || [])[1] || '').replace(/,/g, '');
    if (n) return `${big(n)} ${n === 1 ? 'dataset' : 'datasets'}`;
    if (!v) return '0 datasets';
    return `${v >= 1000 ? big(v) : v >= 1 ? Math.round(v) : 'Under 1'} ${v >= 1.5 ? 'datasets' : 'dataset'}`;
  }
  if (/^benchmarks of \d+$/.test(f.unit)) return `${v} of ${f.unit.split(' ').pop()}`;
  return v;
}
// A table as CSV text, and a file saved from text
export const csvText = rows => rows.map(r => r.map(v => /[",\n]/.test(v = String(v ?? '')) ? `"${v.replace(/"/g, '""')}"` : v).join(',')).join('\n') + '\n';
export function download(text, name, type = 'text/csv') {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 0);
}
// At the foot of a page's Sources: the language's JSON file and the whole database
export const dataLinks = code => `<p class="note srclinks"><a href="${PATHS ? '' : 'https://langtechindex.org'}/api/v1/languages/${code}.json">JSON API</a> · <a href="#download">Full database</a></p>`;
// A button's label for a moment (Link copied), then its own again
export function flash(el, text, ms = 2000) {
  el._label ??= el.textContent; el.textContent = text;
  clearTimeout(el._flash); el._flash = setTimeout(() => { el.textContent = el._label; delete el.dataset.armed; }, ms);
}
export const bar = (v, color) => `<div class="bar"><i style="width:${(v * 100).toFixed(1)}%;${color ? `background:var(${color})` : ''}"></i></div>`;
// for other modules, which can read these bindings but not assign them
export function setNavFilter(v) { navFilter = v; }
// A table wider than its box scrolls sideways: such a box takes keyboard focus, so the arrow keys can
// scroll it (and a narrower window may need it where a wider one didn't)
export function markScrollables() {
  for (const t of document.querySelectorAll('#view .tablebox')) {
    if (t.scrollWidth > t.clientWidth + 1) t.tabIndex = 0; else t.removeAttribute('tabindex');
  }
}
