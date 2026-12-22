
// The public site loads its data as data/index.js (window.LTDI_DATA, LTDI_MAP, LTDI_LANGS) and gives each
// language its own address, /language/<code>; the preview inlines the data and uses #lang-<code>.
const DATA = window.LTDI_DATA || JSON.parse(document.getElementById('ltdi-data').textContent);
const PATHS = !!window.LTDI_DATA;
const LH = code => PATHS ? `/language/${code}` : `#lang-${code}`;  // a language page's address
// Views with a page of their own on the public site (ltdi/pages.py), so search engines can find them
const VIEW_PATH = /^\/(about|opportunities)\/?$/;
// The current view: lang-yo for /language/yo, about for /about, otherwise what follows the #
function curRoute() {
  const m = PATHS && location.pathname.match(/^\/language\/([a-z0-9]+)\/?$/);
  const v = PATHS && !location.hash && location.pathname.match(VIEW_PATH);
  return v ? v[1] : m && (!location.hash || location.hash.startsWith('#lang-')) ? 'lang-' + m[1] : location.hash.slice(1);
}
// The view without the filters in its address (#ranking?r=Africa -> ranking)
const curView = () => curRoute().split('?')[0];
// Go to a view: languages by their path, everything else by its # on the home page
function go(h) {
  if (!PATHS) { location.hash = h; return; }
  const m = h.match(/^lang-([a-z0-9]+)$/);
  history.pushState(null, '', m ? `/language/${m[1]}` : VIEW_PATH.test('/' + h) ? '/' + h : '/#' + h);
  route();
}
// The UN M49 regions, in order (config/m49_regions.csv): a letter each, its parent, M49's own name and other names
const REGION_OF = Object.fromEntries((DATA.regions || []).map(([k, n]) => [k, n]));
const REGION_PARENT = Object.fromEntries((DATA.regions || []).map(([, n, p]) => [n, p ? REGION_OF[p] : '']));
const REGION_INFO = (DATA.regions || []).map(([, n, , m49, aka]) => ({ name: n, m49, aka: aka ? aka.split(';') : [] }));
// a region and every region above it: West Africa, Sub-Saharan Africa, Africa
const regionLine = r => { const out = []; while (r && !out.includes(r)) { out.push(r); r = REGION_PARENT[r]; } return out; };
// Extinct languages keep their pages and turn up in search, but are left out of the ranking, totals,
// charts and map (LANGS) unless chosen in the ranking's endangerment drop-down
// Tables an address indexes into have no prototype, so a name like "constructor" or "toString" in an
// address finds nothing rather than one of Object's own methods
const dict = entries => Object.assign(Object.create(null), Object.fromEntries(entries));
const ALL = DATA.languages, BY = dict(ALL.map(l => [l.code, l]));
const LANGS = ALL.filter(l => !l.extinct);
const CFG = DATA.config.dimensions, L = DATA.labels;
const numWord = n => ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten'][n] || String(n);
// The page carries an index (every language's scores, coverage and gaps, and the top opportunities).
// Each language's own detail (facts, opportunities, reach by country) is embedded when small,
// otherwise fetched the first time one of its pages opens, from data/lang/<shard>.json, which holds
// the detail of the languages in that shard (so the site is a few dozen files, not thousands).
const EMBED = window.LTDI_DATA ? window.LTDI_LANGS || null : JSON.parse(document.getElementById('ltdi-langs').textContent || 'null');
const SHARDS = {};
// a file that failed to load isn't kept: the next view that needs it fetches it again
const getJSON = u => fetch(u).then(r => { if (!r.ok) throw new Error(`${r.status} ${u}`); return r.json(); });
const shard = n => SHARDS[n] ??= getJSON(`data/lang/${n}.json?v=${DATA.v}`).catch(e => { delete SHARDS[n]; throw e; });
const RULES = DATA.rules, RES = DATA.resources;
DATA.facts = {};
const LEVEL_CODE = { f: 'full', p: 'part', o: 'open', n: 'none' };
const GAP_CODE = { n: 'none', o: 'open' };
const QUALITY_CODE = { g: 'good', f: 'fair', l: 'low', n: 'none', x: 'na' };
// A quality label, the same on every page: a small square in its colour and its name (ltdi/quality.py: the bands)
const QUALITY_NAME = { good: 'Good', fair: 'Fair', low: 'Low', none: 'Not measured', na: 'Not applicable' };  // na: English, for what's measured into English
const qualityMark = q => `<span class="ql q-${q}"><i aria-hidden="true"></i>${QUALITY_NAME[q]}</span>`;
const qualityKey = `<span class="ql-key"><span>Quality:</span>${['good', 'fair', 'low'].map(qualityMark).join('')}</span>`;
// A service's counted figure for a language: { band, text: "39.5% WER" }, or undefined where it isn't measured
const FIGURES = {};
function measuredFor(l, id) {
  const f = (FIGURES[id] ??= Object.fromEntries((DATA.figures[id] || '').split(' ').filter(Boolean).map(x => x.split(':'))))[l.code];
  if (!f) return;
  const value = +f.slice(1).replace('c', ''), v = value.toFixed(1);
  return { band: QUALITY_CODE[f[0]], value, text: id.startsWith('mt_') ? `${v} chrF++` : `${v}% ${f.endsWith('c') ? 'CER' : 'WER'}` };
}
// The best band among some services' figures, as a technology's label takes it, with the figure behind it
const bestMeasured = (l, ids) => ids.filter(id => l._offers.has(id)).map(id => measuredFor(l, id)).filter(Boolean)
  .sort((a, b) => ['good', 'fair', 'low'].indexOf(a.band) - ['good', 'fair', 'low'].indexOf(b.band) || (a.text.endsWith('chrF++') ? b.value - a.value : a.value - b.value))[0];
const qualityName = q => QUALITY_NAME[q];
// each language's detail file (build_site: SHARD_SIZE languages a file, in code order)
if (DATA.shard_size) [...ALL].sort((a, b) => a.code < b.code ? -1 : 1).forEach((l, i) => { l.shard = Math.floor(i / DATA.shard_size); });
for (const l of ALL) {
  // the compact per-language fields (build_site.compact), back to their usual shape
  if (REGION_OF[l.region]) l.region = REGION_OF[l.region];
  l.gaps = {};
  if (l.gx) [...l.gx].forEach((c, i) => { if (GAP_CODE[c]) l.gaps[DATA.gap_order[i]] = GAP_CODE[c]; });
  l.scores = Object.fromEntries(DATA.dim_order.map((k, i) => [k, l.s[i]]));
  l.raw = l.rw ? Object.fromEntries(DATA.dim_order.map((k, i) => [k, l.rw[i]]).filter(([, v]) => v != null)) : null;
  l.endangerment = l.en != null ? DATA.endangerment_levels[l.en] : null;
  l.opportunity_count = l.oc;
  // its countries, with speakers there where LinguaMeta gives them ("us:319000000 gb:64000000 jm")
  l._cs = Object.fromEntries((l.cc || '').split(' ').filter(Boolean).map(t => { const [c, n] = t.split(':'); return [c, n ? +n : null]; }));
  l._cc = new Set(Object.keys(l._cs));
  l._im = new Set((l.im || '').split(' ').filter(Boolean));  // countries where only immigrant communities speak it
  l._sc = (l.sc || '').split(' ').filter(Boolean);  // its scripts, main one first
  l._fx = (l.fx || '').split('');  // engineering flags (DATA.flags)
  l._of = Object.fromEntries((l.of || '').split(' ').filter(Boolean).map(t => { const [c, st] = t.split(':'); return [c, st || 'o']; }));  // official status by country (CLDR)
  l._gp = l.gp ? l.gp.split(' ').map(x => parseInt(x, 36)) : [];  // Glottolog groups above it, family first (DATA.gnodes)
  l._csc = Object.fromEntries((l.csc || '').split(' ').filter(Boolean).map(t => { const [c, v] = t.split('='); return [c, v.split(',')]; }));
  // every region it's spoken in, not just its home: English counts in the Americas and Oceania too
  l._rg = new Set([...(l.rg || '')].map(c => REGION_OF[c]).concat(l.region ? [l.region] : []));
  l._hr = new Set(l.hr ? regionLine(REGION_OF[l.hr]) : l.region ? [l.region] : []);  // its home sub-region and those above it
  l._offers = new Set(l.offers.map(i => DATA.services[i].id));
  l.levels = Object.fromEntries(Object.keys(CFG.tech.technologies).map((t, i) => [t, LEVEL_CODE[l.levels[i]]]));
  l.quality = l.ql ? Object.fromEntries(DATA.quality_order.map((t, i) => [t, QUALITY_CODE[l.ql[i]]]).filter(([, v]) => v)) : {};  // its label for each technology with any
  if (typeof l.under === 'string') l.under = Object.fromEntries(Object.keys(CFG.tech.technologies).map((t, i) => [t, l.under[i] || 'a']));
  l.dimensions = Object.fromEntries(Object.entries(l.scores).map(([k, v]) => [k, { score: v, indicators: {} }]));
}
// An opportunity carries only what differs by language; the rest is on its rule
const withRule = (o, lang) => ({ ...RULES[o.key], ...o, id: `${lang}-${o.key}` });
// The top opportunities worldwide (data/top_opportunities.json), fetched when the Opportunities tab first needs them
let TOP = [], TOPP;
// every opportunity, its priorities worked out from b, u and m as ltdi.opportunities.rank does
const oppReach = n => Math.max(0, Math.log10(Math.max(n, 1)) - 4);
// the file is a table (build_site.table_opps): each row's texts by their place in the lists beside it
const untable = t => t.rows ? t.rows.map(([k, s, f, z, b, u0, u1, u2, m, lang]) =>
  ({ key: t.keys[k], short: t.shorts[s], fact: t.facts[f], size: t.sizes[z], b, u: [u0, u1, u2], m, lang })) : t;
const topOpps = () => TOPP ??= getJSON(`data/top_opportunities.json?v=${DATA.v}`).then(untable).catch(() => { TOPP = null; return []; }).then(t => (TOP = t.map(o => withRule({ ...o,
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
let HIST = null, HISTP;
const histData = () => HISTP ??= getJSON(`data/history.json?v=${DATA.v}`).catch(() => { HISTP = null; return null; }).then(h => (HIST = h));
const countryOpps = () => COPP ??= getJSON(`data/country_opportunities.json?v=${DATA.v}`).catch(e => { COPP = null; throw e; });
async function countryPool() {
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
async function need(...codes) {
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
function setNavPhrase(fn) { navPhrase = fn; }
(function wirePickers() {
  const listOf = inp => document.getElementById(inp.id + '-list');
  const close = inp => { const ul = listOf(inp); if (ul) { ul.hidden = true; inp.setAttribute('aria-expanded', 'false'); } inp.removeAttribute('aria-activedescendant'); };
  const choose = (inp, item) => {
    if (item.hash) { inp.value = ''; if (navMode === 'filter' && navFilter) navFilter(''); close(inp); inp.blur(); go(item.hash); return; }
    const { l } = item;
    inp.value = `${l.name} (${l.code})`; close(inp); inp.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const show = inp => {
    // the languages by that name; else those a longer search names; else, where it isn't filters either, the
    // nearest names
    const ul = listOf(inp); let langHits = pickMatches(inp.value);
    const phrase = inp.id === 'go' && navPhrase ? navPhrase(inp.value, langHits) : null;
    if (!langHits.length) langHits = phrase?.named?.map(l => ({ l })) || (phrase ? [] : nearNames(inp.value));
    // on the Ranking the box filters the list by name as you type: its list offers only a phrase's filters
    const filtering = inp.id === 'go' && navMode === 'filter';
    const filters = phrase?.hash ? phrase : null;
    const found = filtering ? (filters ? [filters] : []) : filters ? (filters.first ? [filters, ...langHits] : filters.second && langHits.length ? [langHits[0], filters, ...langHits.slice(1)] : [...langHits, filters]) : langHits;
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
// on a phone the box's text is shorter, so it fits (its label stays whole)
const NARROW = matchMedia('(max-width: 640px)'), BOX_TEXT = 'Search for languages, technologies and more', BOX_SHORT = 'Search languages and more';
const narrowBox = () => NARROW.matches;
const boxText = t => NARROW.matches && t === BOX_TEXT ? BOX_SHORT : t;
NARROW.addEventListener('change', () => { const inp = document.getElementById('go'); if ([BOX_TEXT, BOX_SHORT].includes(inp.placeholder)) inp.placeholder = boxText(BOX_TEXT); });
function navBox(mode, placeholder, value = '') {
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
const DIMS = [['tech', 't', '--tech'], ['data', 'd', '--data']];  // the order on a language's page
const $ = (s, el = document) => el.querySelector(s);
// A link to a source: http and https addresses only (anything else from upstream data goes nowhere)
const safeUrl = u => /^https?:\/\//i.test(u = String(u ?? '').trim()) ? esc(u) : '#';
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
// Where the floor lifts a dimension, its unfloored score: what the rank goes by among languages the floor puts level
const rawText = l => l.raw ? `Before the floor of ${DATA.config.meta.floor}: ${DIMS.filter(([k]) => k in l.raw).map(([k]) => `${CFG[k].label.toLowerCase()} ${l.raw[k].toFixed(3)}`).join(', ')}` : '';

// A language's tier [key, label]; or of a tier key's
const tierOf = l => { const k = typeof l === 'string' ? l : l.tier; return [k, TIER_LABEL[k] || k]; };
const tierChip = l => { const [c, t] = tierOf(l); return `<span class="tier ${c}"${TIER_DESC[c] ? ` title="${esc(TIER_DESC[c])}"` : ''}>${esc(t)}</span>`; };
// n in the largest unit it reaches once rounded, so 999,960 reads 1.0M, not 1000K; dec(size) gives the decimals
const UNITS = [[1e12, 'T'], [1e9, 'B'], [1e6, 'M'], [1e3, 'K']];
function abbrev(n, dec, plain = x => String(Math.round(x))) {
  const at = i => (n / UNITS[i][0]).toFixed(dec(UNITS[i][0], n)) + UNITS[i][1];
  for (let i = 0; i < UNITS.length; i++) {
    if (n < UNITS[i][0]) continue;
    return i && parseFloat(at(i)) >= 1000 ? at(i - 1) : at(i);
  }
  return Math.round(n) >= 1000 ? at(UNITS.length - 1) : plain(n);
}
function people(n) {
  if (!n) return '—';
  return abbrev(n, size => size >= 1e9 ? 2 : size === 1e6 ? (n >= 1e8 ? 0 : 1) : 0);
}
const big = n => abbrev(n, () => 1, x => x.toLocaleString());
function showValue(f) {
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
    return `${v >= 1000 ? big(v) : v >= 1 ? Math.round(v) : 'Under 1'} ${v >= 1.5 ? 'datasets' : 'dataset'}`;
  }
  if (/^benchmarks of \d+$/.test(f.unit)) return `${v} of ${f.unit.split(' ').pop()}`;
  return v;
}
// A table as CSV text, and a file saved from text
const csvText = rows => rows.map(r => r.map(v => /[",\n]/.test(v = String(v ?? '')) ? `"${v.replace(/"/g, '""')}"` : v).join(',')).join('\n') + '\n';
function download(text, name, type = 'text/csv') {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 0);
}
// At the foot of a page's Sources: the language's JSON file and the whole database
const dataLinks = code => `<p class="note srclinks"><a href="${PATHS ? '' : 'https://langtechindex.org'}/api/v1/languages/${code}.json">JSON API</a> · <a href="#download">Full database</a></p>`;
// A button's label for a moment (Link copied), then its own again
function flash(el, text, ms = 2000) {
  el._label ??= el.textContent; el.textContent = text;
  clearTimeout(el._flash); el._flash = setTimeout(() => { el.textContent = el._label; delete el.dataset.armed; }, ms);
}
const bar = (v, color) => `<div class="bar"><i style="width:${(v * 100).toFixed(1)}%;${color ? `background:var(${color})` : ''}"></i></div>`;
// for other modules, which can read these bindings but not assign them
function setNavFilter(v) { navFilter = v; }
// A table wider than its box scrolls sideways: such a box takes keyboard focus, so the arrow keys can
// scroll it (and a narrower window may need it where a wider one didn't)
function markScrollables() {
  for (const t of document.querySelectorAll('#view .tablebox')) {
    if (t.scrollWidth > t.clientWidth + 1) t.tabIndex = 0; else t.removeAttribute('tabindex');
  }
}
// ---------------------------------------------------------------- names
// Finding a language by name: its own, its autonym, other names, codes and varieties, whatever the accents, and
// the nearest names to a misspelt one. tests/js/search.mjs has the searches this must get right.

// A name as it's compared: lower case, without accents or vowel points (Tsimané, עִבְרִית), special Latin letters
// as plain ones (Ɓ, ŋ), punctuation as spaces. The signs of Indic scripts stay: they're part of the word
const LETTERS = { 'ɓ': 'b', 'ɗ': 'd', 'ɖ': 'd', 'đ': 'd', 'ð': 'd', 'ɛ': 'e', 'ə': 'e', 'ǝ': 'e', 'ƒ': 'f', 'ɣ': 'g', 'ɠ': 'g', 'ħ': 'h', 'ı': 'i', 'ɨ': 'i', 'ɩ': 'i', 'ƙ': 'k', 'ł': 'l', 'ŋ': 'n', 'ɲ': 'n', 'ɔ': 'o', 'ø': 'o', 'ʉ': 'u', 'ʋ': 'v', 'ƴ': 'y', 'ß': 'ss', 'æ': 'ae', 'œ': 'oe' };
const LETTER_RE = new RegExp(`[${Object.keys(LETTERS).join('')}]`, 'g');
const fold = s => (s || '').normalize('NFD').replace(/[\u0300-\u036f\u0591-\u05c7\u064b-\u065f\u0670]/g, '').normalize('NFC')
  .toLowerCase().replace(LETTER_RE, c => LETTERS[c]).replace(/['’‘`´ʼʻʿʾꞌ]/g, '').replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ').trim();

// Any other English name LinguaMeta records ("Cantonese" finds Yue Chinese, "Buryat" the Buriat languages)
const altNames = l => l._alt ??= (l.alt ? l.alt.split('|') : []);
// and its varieties' names ("Egba" finds Yoruba): a word of one starting with what's typed, three letters or more
const varNames = l => l.vn ? (l._vn ??= l.vn.split(';').sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }))) : [];
const varHit = (l, q) => q.length >= 3 ? varNames(l).find(v => ` ${fold(v)}`.includes(' ' + q)) : undefined;
// its other names, each as written and as compared; l.sn: names only the search knows (config/search_names.csv)
const others = l => l._others ??= [...(l.autonym || '').split(' · '), ...altNames(l), ...(l.sn ? l.sn.split('|') : [])].filter(Boolean).map(n => [n, fold(n)]);
const ownName = l => l._fold ??= fold(l.name);

// How a language answers to a name (folded): [how closely, 0 best; the other name or variety it was found by].
// Null: it doesn't
function nameHit(l, q) {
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
const matches = (l, q) => !!nameHit(l, fold(q));
// "also Cantonese", "including Egba": the name a language was found by, where it isn't its own name or autonym
const alsoText = (l, hit) => !hit || !hit[1] || (l.autonym || '').split(' · ').includes(hit[1]) ? null : `${hit[0] === 6 ? 'including' : 'also'} ${hit[1]}`;
const altHit = (l, q) => alsoText(l, nameHit(l, fold(q)));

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
function nearNames(raw, among = ALL) {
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
function pickMatches(raw) {
  const q = fold(raw), weight = ([, h, l]) => (l.speakers || 0) * ({ 2: 1000, 3: 100 }[h[0]] || 1);
  return ALL.map(l => [0, nameHit(l, q), l]).filter(([, h]) => h).map(([, h, l]) => [h[0] === 2 ? 3 : Math.floor(h[0]), h, l])
    .sort((x, y) => x[0] - y[0] || weight(y) - weight(x)).slice(0, 12)
    .map(([, h, l]) => ({ l, also: alsoText(l, h) }));
}
// Languages named within a longer search ("best ASR for Swahili"), by a whole name; words: those that aren't
// filters. The longest name wins, and each word is used once: [[language, ...], the words used]
let NAMED = null;
function namesWithin(words) {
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
// ---------------------------------------------------------- opportunities
const WEIGHT = {
  '5y': { key: 'priority_5y', label: 'Users in five years', note: 'projected online speakers in five years, boosted for fast-growing languages' },
  now: { key: 'priority_now', label: 'Users today', note: 'speakers online today' },
  speakers: { key: 'priority', label: 'All speakers', note: 'all speakers, online or not' },
};
let weight = '5y';
const prio = o => o[WEIGHT[weight].key] ?? o.priority;

const TEAMS = DATA.teams;
// The UN M49 regions with languages, in order: each statistical region, then its sub-regions (and, in Africa and
// Latin America, their intermediate regions). The top level alone is TOP_REGIONS
const REGIONS = Object.values(REGION_OF).filter(r => LANGS.some(l => l._rg.has(r)));
const TOP_REGIONS = REGIONS.filter(r => !REGION_PARENT[r]);
const regionDepth = r => regionLine(r).length - 1;
// An address's regions (r=West Africa|Asia): the site's older names too (Rest of Asia: the rest of Asia's sub-regions)
const OLD_REGIONS = { 'Rest of Asia': ['Central Asia', 'East Asia', 'Southeast Asia', 'West Asia'] };
const regionsFromParam = v => (v || '').split('|').flatMap(r => OLD_REGIONS[r] || [r]).filter(r => REGIONS.includes(r));
// Regions are tick-boxes, so several can be looked at together (West Africa and Central Africa).
// None ticked means every region; ticking them all clears the set.
const regionSel = new Set();
const inRegion = l => !regionSel.size || [...regionSel].some(r => l._rg.has(r));
// Countries: languages spoken there (LinguaMeta's country list), several at once like regions
const countrySel = new Set();
let countryQuery = '';  // what's typed in the country drop-down's search box
const inCountry = l => !countrySel.size || [...countrySel].some(c => l._cc.has(c));
// Language family (Glottolog's top-level families with many languages or speakers) and script, several at once
const famSel = new Set(), scriptSel = new Set();
const inFamily = l => !famSel.size || famSel.has(String(l._gp[0]));
const inScript = l => !scriptSel.size || l._sc.some(s => scriptSel.has(s));
// region, country, tier, family and script together (the sets are shared by every page)
const inView = l => inRegion(l) && inCountry(l) && (!tierSel.size || tierSel.has(tierOf(l)[0])) && inFamily(l) && inScript(l) && inSpk(l);
// whether any of the shared filters is on, and taking them all off (each page's Reset filters)
const anyFilter = () => !!(regionSel.size || countrySel.size || tierSel.size || famSel.size || scriptSel.size || spkMin || spkMax || spkSel.size);
function clearFilters() { regionSel.clear(); countrySel.clear(); countryQuery = ''; tierSel.clear(); famSel.clear(); scriptSel.clear(); setSpkRange(0, 0); spkSel.clear(); }
const COUNTRY_NAMES = dict(Object.entries(DATA.country_names || {}));
// A rank, with "=" where languages share a score (and so a rank): "=1,914"
// Where the rank falls in 90% of re-scorings with other reasonable weights, goalposts and floors (ltdi.sensitivity)
const rangeText = l => l.rr && l.rr[0] !== l.rr[1] ? `${l.rr[0].toLocaleString()}–${l.rr[1].toLocaleString()}` : '';
const rankTitle = l => [l.tied ? `Tied with ${l.tied.toLocaleString()} other ${l.tied === 1 ? 'language' : 'languages'}` : '',
  rangeText(l) ? `Ranks ${rangeText(l)} under other reasonable weightings` : ''].filter(Boolean).join('\n');
const rankLabel = l => l.rank ? `${l.tied ? '=' : ''}${l.rank.toLocaleString()}` : '–';
const COUNTRY_REGION = DATA.country_regions || {};
// every region a country is in (its sub-region and those above it)
const COUNTRY_RGS = Object.fromEntries(Object.entries(COUNTRY_REGION).map(([c, k]) => [c, new Set(regionLine(REGION_OF[k]))]));
const countryInRegions = (c, sel = regionSel) => !sel.size || [...sel].some(r => COUNTRY_RGS[c] && COUNTRY_RGS[c].has(r));
const COUNTRY_ONLINE = DATA.country_online || {};
// Speakers in view: with a region or country chosen, a language counts only its speakers in the
// countries chosen (or the chosen regions' countries), from LinguaMeta's per-country figures; online,
// each country's share of people using the internet. English in Africa is its speakers in Nigeria,
// South Africa and the rest, not its world total.
const narrowed = () => regionSel.size > 0 || countrySel.size > 0;
const countryIn = c => (!countrySel.size || countrySel.has(c)) && countryInRegions(c);
function inViewCounts(l) {
  const cs = Object.entries(l._cs), here = cs.filter(([c]) => countryIn(c)), known = here.filter(([, n]) => n);
  if (known.length) return known;
  // no per-country figure: the whole language if all of it is in view (or it has no countries listed)
  return (!cs.length || here.length === cs.length) && l.speakers ? null : [];
}
function vSpk(l) {
  if (!narrowed()) return l.speakers;
  const k = inViewCounts(l);
  return k === null ? l.speakers : k.reduce((n, [, x]) => n + x, 0);
}
function vOn(l) {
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
function peopleIn(ls) {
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
function vOnline5(l) {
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
function areaLabels(also) {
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
const pruneCountries = () => { for (const c of [...countrySel]) if (!countryInRegions(c)) countrySel.delete(c); };
function countryPicker() {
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
function wireCountries(wrap, draw) {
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
const FAMILIES = Object.keys(FAM_N).filter(f => FAM_N[f] >= 30 || FAM_SP[f] >= 1e7)
  .map(f => [f, DATA.gnodes[f][1]]).sort((a, b) => a[1].localeCompare(b[1]));
const familyPicker = () => msel('famsel', famSel, FAMILIES.map(([f, n]) => [f, n, '', ` <span class="cnt">${FAM_N[f].toLocaleString()}</span>`]),
  'All families', 'All families', '', 'Show all families').replace('class="msel-pop"', 'class="msel-pop long"');
// Every script in use, by name, with how many languages use it
const SC_N = {};
for (const l of LANGS) for (const s of l._sc) SC_N[s] = (SC_N[s] || 0) + 1;
const SCRIPT_NAMES = DATA.script_names || {};
const SCRIPTS = Object.keys(SC_N).map(s => [s, SCRIPT_NAMES[s] || s]).sort((a, b) => a[1].localeCompare(b[1]));
// in the address: families by glottocode (fam=atla1278), scripts by code (sc=Ethi)
const FAM_BY_GC = Object.fromEntries(FAMILIES.map(([f]) => [DATA.gnodes[f][0], f]));
function famScriptParams(q) {
  if (famSel.size) q.set('fam', [...famSel].map(f => DATA.gnodes[f][0]).join(','));
  if (scriptSel.size) q.set('sc', [...scriptSel].join(','));
  return q;
}
function famScriptFromParams(q, full) {
  if (q.has('fam') || full) { famSel.clear(); (q.get('fam') || '').split(',').filter(g => FAM_BY_GC[g]).forEach(g => famSel.add(FAM_BY_GC[g])); }
  if (q.has('sc') || full) { scriptSel.clear(); (q.get('sc') || '').split(',').filter(s => SC_N[s]).forEach(s => scriptSel.add(s)); }
}
const scriptPicker = () => msel('scsel', scriptSel, SCRIPTS.map(([s, n]) => [s, n, '', ` <span class="cnt">${SC_N[s].toLocaleString()}</span>`]),
  'All scripts', 'All scripts', '', 'Show all scripts').replace('class="msel-pop"', 'class="msel-pop long"');
const regionPicker = () => msel('regsel', regionSel, REGIONS.map(r => [r, r, regionDepth(r) ? `<span class="rind" style="width:${regionDepth(r) * 16}px"></span>` : '', ` <span class="cnt">${LANGS.filter(l => l._rg.has(r)).length.toLocaleString()}</span>`, REGION_AKA[r]]),
  'All regions', 'All regions', '', 'Show all regions', 'Find a region');
const REGION_AKA = Object.fromEntries(REGION_INFO.map(x => [x.name, [...x.aka, x.m49 || '']]));
// The filter drop-downs a page shows, each in a span whose id is the page's prefix, the filter's key and "wrap"
// (cregwrap): regions, countries, tiers, families and scripts (a function: the tiers' set is in a later module)
const picks = () => ({ reg: [regionPicker, regionSel, REGIONS.length], tier: [tierPicker, tierSel, TIER_KEYS.length],
  fam: [familyPicker, famSel, FAMILIES.length], sc: [scriptPicker, scriptSel, SCRIPTS.length], spk: [spkPicker, spkSel, SPK_BANDS.length] });
const PICK_KEYS = ['reg', 'ctry', 'tier', 'fam', 'sc', 'spk'];
const filterBar = (p, keys = PICK_KEYS) => keys.map(k => `<span id="${p}${k}wrap">${k === 'ctry' ? countryPicker() : picks()[k][0]()}</span>`).join('');
// Each choice redraws the page through draw(key) (which may return a promise), then opens its drop-down again
// where it was, the page scrolled as it was
// the page's own redraw, for the bar's filter chips: draw(key), the key of the filter taken off
let refilter = null;
// how far each open drop-down's list was scrolled when a box in it was ticked: drawn again, it's put back there
const popTop = {};
const notePop = w => { popTop[w] = $(`#${w} .msel-pop`)?.scrollTop || 0; };
const keepPop = w => { const pop = $(`#${w} .msel-pop`); if (pop) pop.scrollTop = popTop[w] || 0; };
const setRefilter = f => { refilter = f; };
function wireFilters(p, draw, keys = PICK_KEYS) {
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
function regionFrame() {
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
function infoTip(label, html) {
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
const reopenCountries = wrap => { const d = $(`#${wrap} details`); if (!d) return; d.open = true;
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
const oppTeamEffort = () => [team, effort];
function setOppTeamEffort(t, e) { team = t; effort = e; }
// Effort, from what's openly available (ltdi.opportunities EFFORT): the letters on the cards
const EFFORTS = { S: 'Small effort', M: 'Medium effort', L: 'Large effort', XL: 'Very large effort' };
let withVarieties = false;  // varieties whose speakers write a major standard (Egyptian Arabic, Wu): off by default, as on the Plan page
// The team, effort and varieties menus in the address too (#opportunities?tm=asr&ef=S&v=1), so a shared link
// opens the same list; an address with none of them sets them back to their defaults only when it's the whole story
function oppParams(q) {
  if (team !== 'all') q.set('tm', team);
  if (effort !== 'all') q.set('ef', effort);
  if (withVarieties) q.set('v', '1');
  return q;
}
function oppFromHash(h, full) {
  const q = new URLSearchParams(h.split('?')[1] || '');
  if (!full && !['tm', 'ef', 'v'].some(k => q.has(k))) return;
  team = TEAMS[q.get('tm')] ? q.get('tm') : 'all';
  effort = EFFORTS[q.get('ef')] ? q.get('ef') : 'all';
  withVarieties = q.get('v') === '1';
}
async function opportunities(lang) {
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

async function oppDetail(id) {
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
function setCountryQuery(v) { countryQuery = v; }
// ---------------------------------------------------------------- ranking
let query = '', rankAll = false, rankShown = 100, sortBy = 'rank', sortDir = 1, sortChosen = false;  // until a column is chosen: by rank, or by speakers with a region or country chosen
const tierSel = new Set();  // tiers shown in the ranking; empty means all
let showGaps = false;       // only languages with something in the Gaps column
// UNESCO's levels as LinguaMeta gives them; "extinct" covers languages LTDI keeps out of the ranking
const END_LEVELS = [['not_endangered', 'Not endangered'], ['vulnerable', 'Vulnerable'], ['definitely_endangered', 'Definitely endangered'],
  ['severely_endangered', 'Severely endangered'], ['critically_endangered', 'Critically endangered'], ['revitalizing', 'Revitalizing'],
  ['extinct', 'Extinct'], ['none', 'Not assessed']];
const END_LABEL = Object.fromEntries(END_LEVELS);
const endKey = l => l.extinct ? 'extinct' : l.endangerment || 'none';
// Tiers ([tiers] in the methodology): score cut-offs for the top three, then stages by what's recorded
const TIER_KEYS = [...DATA.config.tiers.cutoffs.map(([k, t]) => [k, t]), ...DATA.config.tiers.stages];
const TIER_LABEL = dict(TIER_KEYS);
// The filters as words, for a headline, so none is forgotten: "Medium-tier languages of Africa"; with none
// chosen, none ("languages", or "all languages")
const TIER_WORD = { vh: 'Very-high-tier', h: 'High-tier', m: 'Medium-tier', lc: 'Commercial-tier', lk: 'Keyboard-only', lo: 'Open-only', ld: 'Data-only', ln: 'Unrecorded' };
function filterScope(none = 'languages') {
  const list = xs => xs.length > 3 ? `${xs.slice(0, 2).join(', ')} and ${xs.length - 2} more` : xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}` : xs[0];
  const tiers = TIER_KEYS.map(([k]) => k).filter(k => tierSel.has(k)).map(k => TIER_WORD[k] || TIER_LABEL[k]);
  const where = countrySel.size ? [...countrySel].map(c => COUNTRY_NAMES[c] || c.toUpperCase()) : [...regionSel];
  return `${tiers.length ? `${list(tiers)} languages` : famSel.size || scriptSel.size || where.length ? 'languages' : none}${where.length ? ` of ${list(where)}` : ''}`;
}
// what each tier means, on hover: the score range for the top three, what's recorded for the stages
const TIER_DESC = Object.fromEntries([...DATA.config.tiers.cutoffs.map(([k, t, c], i, a) => [k, `${t}: LTDI ${c.toFixed(2)}${i ? `–${a[i - 1][2].toFixed(2)}` : ' and above'}`]),
  ...DATA.config.tiers.stages.map(([k, t, d]) => [k, `${t}: ${d.charAt(0).toLowerCase() + d.slice(1)}`])]);
// A drop-down of tick boxes, so several values can be chosen at once (Medium and Low, say)
// With find (its placeholder), a long list with a search box, as for countries: what's typed is kept in
// MSEL_Q while the list is drawn again; each option's search text is its name and any other names (opts[4])
const MSEL_Q = {};
function msel(id, sel, opts, none, all, prefix, clear, find) {
  const label = !sel.size ? none : sel.size === opts.length && all ? all
    : prefix + opts.filter(([k]) => sel.has(k)).map(([, t]) => t).join(', ');
  const q = (MSEL_Q[id] || '').trim().toLowerCase(), names = (t, aka = []) => [t, ...aka].join(' ').toLowerCase();
  return `<details class="msel" id="${id}"><summary aria-label="${esc(none)}">${esc(label)}</summary><div class="msel-pop${find ? ' long' : ''}">
    ${find ? `<input type="search" class="msel-find" placeholder="${esc(find)}" aria-label="${esc(find)}" value="${esc(MSEL_Q[id] || '')}">` : ''}
    ${opts.map(([k, t, mark, after = '', aka]) => `<label${find ? ` data-name="${esc(names(t, aka))}"${q && !names(t, aka).includes(q) && !sel.has(k) ? ' hidden' : ''}` : ''}><input type="checkbox" value="${k}"${sel.has(k) ? ' checked' : ''}>${mark}${esc(t)}${after}</label>`).join('')}
    ${sel.size ? `<button type="button" class="msel-clear">${esc(clear)}</button>` : ''}</div></details>`;
}
const tierPicker = () => msel('tiersel', tierSel, TIER_KEYS.map(([k, t]) => [k, t, `<i style="background:var(${TIERC[k]})"></i>`]),
  'All tiers', 'All tiers', '', 'Show all tiers');
// Wire a drop-down: ticking updates the set, redraws, and keeps the drop-down open
function wireMsel(wrap, make, sel, size, draw) {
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
const techRules = new Map();  // tech -> 'off' | 'pale' | 'on' | 'gap' | 'good' | 'fair' | 'low' | 'nm'
const QUALITY_RULES = ['good', 'fair', 'low', 'nm'];
const setTechRules = entries => { techRules.clear(); for (const [k, st] of entries) techRules.set(k, st); };
let spkMin = 0, spkMax = 0;  // a range, from a search ("10m+")
const setSpkRange = (lo, hi) => { spkMin = lo || 0; spkMax = hi || 0; };
// The speakers menu: bands, any number ticked, and the languages with no count. A band holds counts above its
// lower end, up to and including its upper end (0–10: 10 or fewer)
const spkSel = new Set();
const SPK_BANDS = [['8', '100M+', 1e8, Infinity], ['7', '10M–100M', 1e7, 1e8], ['6', '1M–10M', 1e6, 1e7], ['5', '100K–1M', 1e5, 1e6],
  ['4', '10K–100K', 1e4, 1e5], ['3', '1K–10K', 1e3, 1e4], ['2', '100–1K', 100, 1e3], ['1', '10–100', 10, 100], ['0', '0–10', -1, 10], ['u', 'Unknown', 0, 0]];
const SPK_BAND = Object.fromEntries(SPK_BANDS.map(b => [b[0], b]));
const spkBandLabel = k => k === 'u' ? 'Unknown speaker count' : `${SPK_BAND[k][1]} speakers`;
const inBand = (l, k) => k === 'u' ? !l.speakers : !!l.speakers && (vSpk(l) || 0) > SPK_BAND[k][2] && (vSpk(l) || 0) <= SPK_BAND[k][3];
const TECH_STATES = [['on', 'Offered'], ['pale', 'Open source only'], ['off', 'None found']];
const RULE_TEXT = { off: 'none found', pale: 'open source only', on: 'offered', gap: 'no commercial', good: 'good quality', fair: 'fair quality', low: 'low quality', nm: 'not measured' };
const TECH_SHORT = { keyboard: 'Keyboards', speech_input: 'Speech-to-text', tts: 'Text-to-speech', mt: 'Translation', llm: 'Language models',
  assistant: 'Voice assistants', interface: 'Interface', ocr: 'OCR', proofing: 'Spelling', langid: 'Language ID', locale: 'Locale data' };
const techName = k => TECH_SHORT[k] || CFG.tech.technologies[k].label;
// seen: no provider lists the language, but an independent test shows their models handle it (score.coverage)
const techState = (l, k) => ({ full: 'on', part: 'on' })[l.levels[k]] || (l.tested?.includes(k) ? 'seen' : l.levels[k] === 'open' ? 'pale' : 'off');
const SEEN_TEXT = 'works in tests, not listed';
function provTechState(l, k, p) {
  if (!p || p === 'All') return techState(l, k);
  const ids = mainIds(CFG.tech.technologies[k], p);
  if (!ids.length) return 'na';
  return ids.some(id => ownOffers(l, id)) ? 'on' : 'off';
}
const matchTechRule = (l, k, want, p = 'All') => {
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
const techMatch = (l, rules, p) => rules.size ? [...rules].every(([k, st]) => matchTechRule(l, k, st, p)) : offeredBy(l, p);
const inTech = l => techMatch(l, techRules, showGaps && !techRules.size ? 'All' : provider);
// an upper limit only counts languages with a count (0–10 isn't the ones with none)
const inSpk = l => (!spkSel.size || [...spkSel].some(k => inBand(l, k)))
  && (!spkMin || (vSpk(l) || 0) >= spkMin) && (!spkMax || (!!l.speakers && (vSpk(l) || 0) <= spkMax));
const spkNum = n => n >= 1e6 && n % 1e6 === 0 ? `${n / 1e6}M` : n >= 1e3 && n % 1e3 === 0 ? `${n / 1e3}K` : people(n);
const spkRangeText = () => spkMin && spkMax ? `${spkNum(spkMin)}–${spkNum(spkMax)} speakers`
  : spkMin ? `${spkNum(spkMin)}+ speakers` : spkMax ? `0–${spkNum(spkMax)} speakers` : '';
const spkPicker = () => msel('spksel', spkSel, SPK_BANDS.map(([k, t]) => [k, t, '']), 'All speaker counts', 'All speaker counts', 'Speakers: ', 'Show all speaker counts');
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
    <th class="num hide-sm hide-nar c-spk"${aria('speakers')}>${sortBtn('speakers')}</th><th class="num hide-sm c-onl" title="Estimated online speakers today and share of total speakers"${aria('online')}>${sortBtn('online')}</th>
    <th class="num c-ltdi"${aria('ltdi')}>${sortBtn('ltdi')}</th><th class="c-tier hide-sm hide-tab"${aria('tier')}>${sortBtn('tier')}</th>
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
// a language's page, on its closed Technology tile: the same icons, with no provider chosen and not linked
// (the tile is a button)
const techIcons = l => `<span class="gaps lp-tech">${ALL_TECH.map(k => {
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
const pctBand = r => r >= 0.75 ? 4 : r >= 0.5 ? 3 : r >= 0.25 ? 2 : 1;  // share online, for colour
const GAP_SHORT = { speech_input: 'Speech-to-text', tts: 'Text-to-speech', mt: 'Translation', llm: 'Language models', keyboard: 'Keyboards', assistant: 'Voice assistants' };
const GAP_GROUPS = [['Text', ['keyboard', 'mt']], ['Speech', ['speech_input', 'tts']], ['AI', ['llm', 'assistant']]];
// linked (Home): each tier's segments and key entry open the Ranking with that tier alone
function rankSummary(ls, linked = false) {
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
function ranking() {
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
  let drawn = 0, inTable = [];
  const draw = async () => {
    const seq = ++drawn;
    if (showGaps || provider !== 'All') await rankOppData();  // the opportunities behind the last column
    if (seq !== drawn || !document.getElementById('rows')) return;  // a later change has drawn already, or another view
    const q = query.trim(), near = q && !LANGS.some(l => matches(l, q)) ? new Set(nearNames(q, LANGS).map(x => x.l)) : null;  // a misspelt name: the nearest
    const all = LANGS.filter(l => inView(l) && inTech(l)
      && (!showGaps || gapCount(l) > 0) && (!q || (near ? near.has(l) : matches(l, q))));  // a red or pale icon; ordered as on the Opportunities tab
    if (!sortChosen) { sortBy = showGaps ? 'gaps' : countrySel.size || regionSel.size || spkMin || spkMax ? 'speakers' : 'rank'; sortDir = SORTS[sortBy][2]; }
    const [, val, natural] = SORTS[sortBy], dir = sortDir;
    all.sort((a, b) => { const x = val(a), y = val(b); return (x < y ? -1 : x > y ? 1 : (a.rank ?? 1e9) - (b.rank ?? 1e9)) * dir; });
    inTable = all; drawTotals(all);
    $('#resetf').hidden = !anyFilter() && !techRules.size && provider === 'All' && !showGaps && !q;
    $('#rankhead').innerHTML = rankHead(); $('#rkey').innerHTML = rankKey(); $('#rkeyt').innerHTML = rankKeyTitle();
    const rows = rankAll ? all : all.slice(0, rankShown);  // a search shows its matches a page at a time too
    $('#rankmore').innerHTML = rows.length < all.length ? (all.length - rows.length > RANK_PAGE ? `<button type="button" class="chip more" id="rank100">Show ${RANK_PAGE} more</button> ` : '')
      + `<button type="button" class="chip more" id="rankall">Show all ${all.length.toLocaleString()}</button>` : '';
    const btn = $('#rankall'); if (btn) btn.onclick = () => { rankAll = true; draw(); };
    const more = $('#rank100'); if (more) more.onclick = () => { rankShown += RANK_PAGE; draw(); };
    $('#rows').innerHTML = rows.map(l => `
      <tr data-code="${l.code}">
        <td class="rank"${rankTitle(l) ? ` title="${esc(rankTitle(l))}"` : ''}>${rankLabel(l)}</td>
        <td class="c-name" title="${esc(l.name)}${l.autonym && l.autonym !== l.name ? ' · ' + esc(l.autonym) : ''}"><a class="lname" href="${LH(l.code)}">${esc(l.name)}</a><div class="auto">${altHit(l, q) ? esc(altHit(l, q)) : esc(l.autonym !== l.name ? l.autonym : '')} <span class="code">[${l.code}]</span></div></td>
        <td class="num hide-sm hide-nar">${people(vSpk(l))}</td>
        <td class="num hide-sm">${people(vOn(l))}${vOn(l) && vSpk(l) ? ` <span class="pct p${pctBand(vOn(l) / vSpk(l))}">(${Math.round(vOn(l) / vSpk(l) * 100)}%)</span>` : ''}</td>
        <td class="num score"${l.raw ? ` title="${esc(rawText(l))}"` : ''}>${l.ltdi.toFixed(3)}</td>
        <td class="hide-sm hide-tab">${tierChip(l)}</td>
        <td class="hide-sm">${gapsCell(l)}</td>
      </tr>`).join('') || `<tr><td colspan="7">${query ? `No language matches “${esc(query)}”${esc(notHere())}.` : 'No languages match these filters.'}</td></tr>`;
  };
  draw();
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
  // every language the filters leave in, in the table's order
  $('#rk-csv').onclick = () => {
    const techs = Object.keys(CFG.tech.technologies);
    download(csvText([['rank', 'name', 'autonym', 'code', 'speakers', 'speakers_online', 'ltdi', 'technology', 'data', 'tier', 'family', 'scripts', ...techs, ...DATA.quality_order.map(t => `${t}_quality`)],
      ...inTable.map(l => [l.rank ?? '', l.name, l.autonym || '', l.code, Math.round(vSpk(l) || 0) || '', Math.round(vOn(l) || 0) || '', l.ltdi.toFixed(3),
        l.dimensions.tech.score.toFixed(3), l.dimensions.data.score.toFixed(3), tierOf(l)[1], famName(l), l._sc.join(' '), ...techs.map(t => l.levels[t] || ''), ...DATA.quality_order.map(t => l.quality[t] ? qualityName(l.quality[t]) : '')])]), 'ltdi-ranking.csv');
  };
  if (!ranking.closer) {  // once: a click elsewhere closes the drop-downs
    ranking.closer = e => document.querySelectorAll('details.msel[open]').forEach(d => { if (!d.contains(e.target)) d.open = false; });
    document.addEventListener('click', ranking.closer);
  }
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
    draw();
    $(`#rankhead [data-sort="${k}"]`)?.focus();
  };
}

// --------------------------------------------------------------- language

// Service tiles on the technology panel: plain names (no logos), status, and what each offers
// Service names, kinds and providers come from config/services.csv
// a kind with a qualifier ("Open model, languages its paper evaluates"): the tile shows what comes before the comma,
// the sources table's notes the rest
const kindParts = k => { const i = k.search(/, [a-z]/); return i < 0 ? [k, ''] : [k.slice(0, i), k.slice(i + 2)]; };  // not "MMMLU, 2025"
const SVC = dict(DATA.services.map(s => [s.id, [s.name, kindParts(s.kind)[0], s.provider, kindParts(s.kind)[1]]]));
// benchmark results, shown in their own row under a technology's services, with the result in place of a tick
const MEASURED_IDS = new Set(DATA.services.filter(s => s.role === 'measured').map(s => s.id));
// a benchmark tile's figure, on its own line under the model's name
const result = f => /^chrF/.test(f.unit) ? `${Math.round(f.value)} ${f.unit.split(' ')[0]}` : f.unit === 'accuracy' ? `${Math.round(f.value * 100)}%` : f.unit === '% of English' ? `${Math.round(f.value)}% of EN` : '';  // short, to share a line with the benchmark's name
// Providers in alphabetical order, open source last; tiles, menus and keys all follow it
const PROV = dict([...Object.entries({ google: 'Google', microsoft: 'Microsoft', amazon: 'Amazon', openai: 'OpenAI', anthropic: 'Anthropic', apple: 'Apple', meta: 'Meta', deepl: 'DeepL', mistral: 'Mistral AI', alibaba: 'Alibaba', elevenlabs: 'ElevenLabs', deepgram: 'Deepgram', assemblyai: 'AssemblyAI', speechmatics: 'Speechmatics', abbyy: 'ABBYY', cohere: 'Cohere', grammarly: 'Grammarly', xai: 'xAI', samsung: 'Samsung' ,  yandex: 'Yandex', baidu: 'Baidu', naver: 'Naver', sarvam: 'Sarvam AI', lelapa: 'Lelapa AI', ghananlp: 'GhanaNLP', sunbird: 'Sunbird AI', bhashini: 'Bhashini', intron: 'Intron', tilde: 'Tilde', reverie: 'Reverie', lesan: 'Lesan AI', mcgill: 'McGill NLP', aisingapore: 'AI Singapore', sea: 'Sea AI Lab'  })]
  .sort((a, b) => a[1].localeCompare(b[1], 'en', { sensitivity: 'base' })).concat([['open', 'Open source']]));
const PROV_ALL = PROV;
const PROV_ORDER = Object.keys(PROV);
// Provider highlight: dim every other provider's tiles (one rule per provider, so new providers just work)
document.head.insertAdjacentHTML('beforeend', `<style>${Object.keys(PROV).map(k =>
  `section.focus-${k} .tile[data-prov]:not([data-prov="${k}"]) { opacity: .3; }`).join('\n')}</style>`);
// what's open on a language page: kept while the page redraws, reset on another language
let provFocus = null, openFor = null;
const techOpen = new Set();  // the technologies whose services are shown
const dataOpen = new Set();  // the data measures whose parts are shown
const panelOpen = new Set();  // the Technology, Data and Opportunities panels opened out from their tiles (kept between languages)
const ROLE_OF = Object.fromEntries(DATA.services.map(s => [s.id, s.role]));
const DEPTH_OF = Object.fromEntries(DATA.services.filter(s => s.depth).map(s => [s.id, s.depth]));
// A published quality measure that discounts a service where it's poor (services.csv: quality)
const QUALITY_OF = Object.fromEntries(DATA.services.filter(s => s.quality).map(s => [s.id, s]));
// Who measured each published quality figure, and on what (services.csv: quality_by, test_set, test_size, test_public)
const TEST_OF = Object.fromEntries(DATA.services.filter(s => s.test_set).map(s => [s.id, s]));
// Families (Glottolog): the groups above each language
const GN = DATA.gnodes, GN_BY = Object.fromEntries(GN.map(([g], i) => [g, i]));
const famName = l => l._gp.length ? GN[l._gp[0]][1] : l.giso ? 'Isolate' : '';
const branchName = l => l._gp.length > 1 ? GN[l._gp[l._gp.length - 1]][1] : '';
// Engineering flags: what makes building for a language cost more (ltdi.engineering)
// A flag its main script doesn't have names the scripts it comes from (Yoruba: "Written right to left in the Arabic script")
const flagLabels = l => l._fx.map(f => {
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
const notFor = (i, t) => ((RES[i] || {}).not_for || '').split(' ').includes(t);
function readiness(l, t, o = { com: false, q: 'all' }) {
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
const TICON = {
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
const fmtHours = h => h >= 10 ? `${Math.round(h).toLocaleString()} hours` : `${(+h).toFixed(1)} hours`;
// Licensed corpora shown on a page: the largest first (by hours where given), at most LICENSED_SHOWN
const LICENSED_SHOWN = 6;
const licensedShown = list => [...list].sort((a, b) => (+b[3] || 0) - (+a[3] || 0)).slice(0, LICENSED_SHOWN);
const COMMERCIAL = { yes: 'Permitted', no: 'Not permitted', varies: 'Varies' };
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
const licNotes = (steward, task, where) => { const d = DIST[where] || where;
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
const fmtDay = d => { try { return new Date(d + 'T12:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }); } catch (e) { return d; } };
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
  return `<tr><td><b>${esc(label.replace(/ \([^)]*\)/g, '').replace(' covering the language', '').replace('Datasets on the Hugging Face Hub', 'Hugging Face datasets'))}</b></td>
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
const CHEV = '<svg class="chev" viewBox="0 0 12 8" width="12" height="8" aria-hidden="true"><path d="m1 1.5 5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const TW = `<span class="tw">${CHEV}</span>`;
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
      if (facts[id]) rows.push(provRow(label, facts[id], { detailCol: true, detail: esc(showValue(facts[id])) }));
    };
    for (const [ik, spec] of Object.entries(CFG.data.indicators)) {
      add(spec.label, ik);
      if (spec.narrowed_by) add(spec.label + ' · Bible-site share', spec.narrowed_by);
    }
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
// A technology's icon coloured by what's found, as in the Ranking: offered, open model only, none found
const STATE = { full: ['on', 'Offered'], part: ['on', 'Offered'], open: ['pale', 'Open source only'] };
const stateIcon = (l, tk) => { const [c, w] = techState(l, tk) === 'seen' ? ['seen', 'Works in tests, not listed'] : STATE[l.levels[tk]] || ['off', 'None found'];
  return `<span class="pv-i ${c}">${TICON[tk] || ''}<span class="sr">${w}</span></span>`; };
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
// Technology, Data and Opportunities: three tiles side by side, each its figure top right and beneath, the score's
// bar or the opportunities' technologies; a click opens one out across the row into the full panel, and a click on
// its heading (but its menu and button) closes it again
const panelFace = (title, fig, under, open) => `<button type="button" class="lp-face" aria-expanded="false"${open ? ' hidden' : ''}>
    <span class="lp-top"><span class="lp-t">${CHEV}${esc(title)}</span><b class="lp-v">${fig}</b></span>${under || ''}</button>`;
const panelTitle = title => `<button type="button" class="lp-close" aria-expanded="true">${CHEV}${esc(title)}</button>`;
// each opportunity's technology, shaded by its effort: the lighter, the smaller
const EFFORT_NAME = { S: 'Small', M: 'Medium', L: 'Large', XL: 'Very large' };
const oppIcons = os => os.length ? `<span class="lp-icons">${os.map(o => `<span class="lp-ic e${esc(o.size)}" title="${esc(o.short || o.title)}: ${(EFFORT_NAME[o.size] || '').toLowerCase()} effort">${TICON[o.technology] || ''}</span>`).join('')}</span>` : '';
// Technology's closed tile shows what's offered and how good, as the Ranking does; Data's, its score's bar
function dimPanel(l, key, color) {
  const d = l.dimensions[key], facts = DATA.facts[l.code] || {}, cfg = CFG[key];
  let body = '', provMenu = '', nTiles = 0;
  if (key === 'tech') {
    // a menu of the providers with a tile on the page, as on the other views: choosing one highlights its tiles
    const onPage = new Set(Object.entries(cfg.technologies).flatMap(([tk, t]) => t.indicator ? [] : techIds(t, tk, facts)).map(id => (SVC[id] || [])[2]));
    provMenu = `<select id="lpsel" aria-label="Highlight a provider"${techOpen.size ? '' : ' class="off"'}><option value="">All providers</option>${PROV_ORDER.filter(k => onPage.has(k)).map(k =>
      `<option value="${k}"${provFocus === k ? ' selected' : ''}>${esc(PROV[k])}</option>`).join('')}</select>`;
    const tiles = {};
    const enc = facts.script_encoded, noto = facts.font_noto, uni = !!(enc && enc.value), uopen = techOpen.has('unicode');
    const uv = (uni ? 0.5 : 0) + (noto && noto.value ? 0.5 : 0);
    tiles.unicode = `<div class="dtile tk${uopen ? ' open' : ''}" data-tk="unicode">
        <button type="button" class="dt-btn" aria-expanded="${uopen}" aria-controls="td-unicode">
        <span class="dt-h"><span class="pv-i ${uni ? 'on' : 'off'}">${TICON.unicode}<span class="sr">${uni ? 'Encoded' : 'Not encoded'}</span></span><b>Unicode and fonts</b><span class="dt-v">${uv.toFixed(2)}</span></span>
        <small>${!uni ? 'Script not encoded' : noto && noto.value ? 'Encoded, Noto font' : 'Encoded, no Noto font'}</small>${bar(uv)}</button>
        <div class="dt-body" id="td-unicode"${uopen ? '' : ' hidden'}><div class="tiles">${unicodeTile(enc)}${notoTile(noto)}</div></div></div>`;
    for (const [tk, t] of Object.entries(cfg.technologies)) {
      const s = d.indicators[tk], sv = s == null ? '–' : s.toFixed(2);
      const ids = t.indicator ? [] : techIds(t, tk, facts), rated = tk !== 'llm' && DATA.quality_order.includes(tk) && (l.quality[tk] === 'na' ? 'na' : true);
      const tile = id => svcTile(id, facts, l, rated);
      const bench = ids.filter(id => MEASURED_IDS.has(id) && (facts[id] || facts[INTO_ENGLISH[id]]));
      const svcs = t.indicator ? localeTile(facts[t.indicator]) + (t.also ? sldrTile(facts[t.also.indicator]) : '')
        : ids.filter(id => !bench.includes(id)).map(tile).join('');
      const open = techOpen.has(tk);
      // the test sets its services' figures come from, over them
      const sets = [...new Set(ids.filter(id => l.qm[id]).map(id => l.qm[id][4]))].sort();
      // LLMs: on the tile's one line after what's offered, where it fits; and opened, what open models' tokenizers spend on the language, as a multiple of English (not scored), the median and each tokenizer
      const tr = tk === 'llm' && facts.token_ratio, times = v => `${v.toFixed(v < 10 ? 1 : 0)}× English`;
      const tokens = tr && tr.value ? `<p class="prov-sub">Median token cost: ${times(tr.value)}</p><div class="tiles">${((l.pt || {}).token_ratio || [])
        .map(([name, v, url]) => partTile(name, times(v), url, tr.source)).join('')}</div>` : '';
      // the tile: the score top right, what's offered and the bar; a click opens it across its grid's first row, with the
      // services it rests on, and the other tiles move down beneath it
      tiles[tk] = (`<div class="dtile tk${open ? ' open' : ''}" data-tk="${tk}">
        <button type="button" class="dt-btn" aria-expanded="${open}" aria-controls="td-${tk}">
        <span class="dt-h">${stateIcon(l, tk)}<b>${esc(TECH_TILE[tk] || t.label)}</b><span class="dt-v">${sv}</span></span>
        ${statusLine(techStatus(l, tk, t, facts), tr && tr.value ? ` · ${times(tr.value)} tokens` : '', l.quality[tk])}${s == null ? '' : bar(s)}</button>
        <div class="dt-body" id="td-${tk}"${open ? '' : ' hidden'}>${t.help ? `<p class="tech-help">${esc(t.help.replace('{name}', l.name))}</p>` : ''}${sets.length ? `<p class="prov-sub">Tested on ${esc(sets.join(' and '))}</p>` : ''}<div class="tiles">${svcs}</div>${bench.length ? `<p class="prov-sub">Benchmarks</p><div class="tiles">${benchTiles(bench, l, tile)}</div>` : ''}${tokens}</div></div>`);
    }
    nTiles = Object.keys(tiles).length;
    body += TECH_GROUPS.map(([g, name]) => {
      const keys = [...Object.keys(cfg.technologies).filter(tk => (cfg.technologies[tk].group || 'capabilities') === g), ...(g === 'foundations' ? ['unicode'] : [])];
      const v = groupScore(d, g, uv);
      return `<p class="prov-sub tgh"><span>${name}</span>${v == null ? '' : `<span class="tgv">${groupBand(v)}</span>`}</p>${tileRows(keys.map(tk => tiles[tk]))}`;
    }).join('');
  } else {
    const dtiles = [];
    const rank = k => { const i = DATA_FIRST.indexOf(k); return i < 0 ? DATA_FIRST.length : i; };
    const inds = Object.entries(cfg.indicators).sort(([a], [b]) => rank(a) - rank(b));
    for (const [ik, spec] of inds) {
      const f = facts[ik], n = d.indicators[ik];
      // web text comes from FineWeb-2, MADLAD-400 or HPLT 3.0, whichever holds most: the label names the one counted
      const name = ik === 'web_text_words' && f && f.source && ik in facts && f.source !== 'FineWeb' ? `Web text (${f.source.replace(' (clean)', '')} words)` : spec.label;
      // on one line: the label without its bracketed source or unit, which the link's page gives
      const short = name.replace(/ \(.*\)$/, '').replace(' covering the language', '').replace('Datasets on the Hugging Face Hub', 'Hugging Face datasets');
      // the whole tile links to the source: the label's link reaches across it (.dt-link)
      // its name read with the figure ("Web text, 1.2B words"), as the tile shows them
      const lab = f && tileUrl(ik, f, l.code) ? `<a class="dt-link" href="${safeUrl(tileUrl(ik, f, l.code))}" target="_blank" rel="noopener" aria-label="${esc(`${short}, ${tileValue(f)}`)}">${esc(short)}</a>` : esc(short);
      const nb = spec.narrowed_by && facts[spec.narrowed_by];  // e.g. how much of the web text is from Bible sites
      const narrow = nb && nb.value >= 0.1 && f && f.value
        ? `<div class="missing">${/MADLAD/.test(nb.source) ? `${nb.value >= 1 ? 'Only' : 'Partly'} Bible or jw.org text` : `${Math.round(nb.value * 100)}% from Bible sites`}</div>` : '';
      // a measure made of several parts opens, like a technology, into them, each linking to its source
      const parts = measureParts(l, ik, facts);
      if (parts.length) {
        const open = dataOpen.has(ik);
        dtiles.push(`<div class="dtile tk dk${open ? ' open' : ''}" data-dk="${ik}">
        <button type="button" class="dt-btn" aria-expanded="${open}" aria-controls="dd-${ik}"><span class="dt-h">${DICON[ik] || ''}<b>${esc(tileValue(f))}</b></span><small>${esc(short)}</small>${narrow}
        ${n == null ? '' : bar(n)}</button>
        <div class="dt-body" id="dd-${ik}"${open ? '' : ' hidden'}><div class="tiles">${parts.join('')}</div></div></div>`);
      } else dtiles.push(`<div class="dtile"><span class="dt-h">${DICON[ik] || ''}<b>${esc(tileValue(f))}</b></span><small>${lab}</small>${narrow}
        ${n == null ? '' : bar(n)}</div>`);
    }
    const ms = facts.massive_utterances;
    if (ms && ms.value) dtiles.push(`<div class="dtile"><span class="dt-h">${DICON.massive_utterances}<b>${big(ms.value)} requests</b></span>
        <small><a class="dt-link" href="${safeUrl(viewUrl(ms.url.split(' ')[0]))}" target="_blank" rel="noopener" aria-label="Voice assistant data, ${big(ms.value)} requests">Voice assistant data</a></small><div class="missing">Not scored</div></div>`);
    const doc = l.doc || {};
    const dlinks = [];
    // each resource as a data tile: its icon, a figure, and what it is, linking to it
    const docTile = (icon, head, what, url) => dlinks.push(`<div class="dtile"><span class="dt-h">${DOC_ICON[icon]}<b>${esc(head)}</b></span>
      <small><a class="dt-link" href="${safeUrl(url)}" target="_blank" rel="noopener" aria-label="${esc(`${what}, ${head}`)}">${esc(what)}</a></small></div>`);
    const n = (x, one, many) => `${big(x)} ${x === 1 ? one : many}`;
    if (doc.med_label && l.glottocode) docTile('grammar', doc.med_label.replace(/ \(.*\)$/, ''), "Glottolog's fullest source", `https://glottolog.org/resource/languoid/id/${encodeURIComponent(l.glottocode)}`);
    if (doc.lexibank) docTile('words', n(doc.lexibank[0], 'concept', 'concepts'), `Lexibank: ${n(doc.lexibank[1], 'wordlist', 'wordlists')}`, 'https://lexibank.clld.org/');
    if (doc.wals) docTile('typology', doc.wals[1] ? n(doc.wals[1], 'feature', 'features') : 'Typology', 'WALS typology data', `https://wals.info/languoid/lect/wals_code_${encodeURIComponent(doc.wals[0])}`);
    if (doc.grambank) docTile('grammar_features', n(doc.grambank[1], 'feature', 'features'), 'Grambank grammar', `https://grambank.clld.org/languages/${encodeURIComponent(doc.grambank[0])}`);
    if (doc.phoible) docTile('sounds', n(doc.phoible[1], 'phoneme', 'phonemes'), 'PHOIBLE sound system', `https://phoible.org/languages/${encodeURIComponent(doc.phoible[0])}`);
    if (doc.unimorph) docTile('forms', doc.unimorph[1] ? n(doc.unimorph[1], 'form', 'forms') : 'Morphology', 'UniMorph word forms', `https://github.com/unimorph/${encodeURIComponent(doc.unimorph[0])}`);
    if (l.iso_639_3) docTile('archives', 'Archives', 'OLAC catalogue search', `http://www.language-archives.org/language/${encodeURIComponent(l.iso_639_3)}`);
    const docExtra = dlinks.length ? `<p class="prov-sub">Linguistic documentation</p><div class="dgrid">${dlinks.join('')}</div>` : '';
    body += tileRows(dtiles, 'dgrid', docExtra);
  }
  // the panel's score and bar, then a tile for each technology or measure, five across at full width
  const open = panelOpen.has(key);
  return `<section class="dim lpanel${open ? ' open' : ''}${key === 'tech' ? ' techdim' : ''}${key === 'tech' && provFocus && provMenu.includes(`value="${provFocus}"`) ? ' focus-' + provFocus : ''}" data-panel="${key}" style="--c:var(${color})">
    ${panelFace(CFG[key].label, d.score.toFixed(2), key === 'tech' ? techIcons(l) : bar(d.score), open)}<div class="lp-full"${open ? '' : ' hidden'}><div class="dim-top"><div class="lp-head"><h3>${panelTitle(CFG[key].label)}</h3>${provMenu}${key === 'tech' ? `<button type="button" class="chip xall" data-xall>${techOpen.size === nTiles ? 'Hide all' : 'Show all'}</button>` : ''}<span class="hs">${d.score.toFixed(2)}</span></div></div>
    <div class="dim-body">${body}</div></div></section>`;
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
let hearAudio = null;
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
// Under the score: the score before the floor
function scoreNotes(l) {
  const out = [];
  if (l.raw) {  // nothing recorded at all reads 0.000, as any other language beneath the floor does
    const un = Math.sqrt(DIMS.reduce((p, [k]) => p * (k in l.raw ? l.raw[k] : l.scores[k]), 1));
    out.push(`<div class="snote" title="${esc(rawText(l))}. Rankings use unfloored scores so any recorded resource counts.">${un.toFixed(3)} before the floor</div>`);
  }
  return out.join('');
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
  // the speaker count's source, where it isn't LinguaMeta's, on hover over the count and its label
  const tip = (lab) => lab === 'speakers' && sp && l.speakers_note ? ` title="${esc(l.speakers_note)}"` : '';
  return `<section class="ipanel ppl"><div class="dgrid" style="--n:${stats.length}">${stats.map(([n, lab]) => `<div class="pstat"${tip(lab)}><b>${n}</b><span>${lab}</span></div>`).join('')}</div></section>`;
}
// The second: its writing. The script as a heading over a sentence written in it; a few words spoken
// "Han (Simplified)" as "Simplified Han", so it reads in brackets
const scriptName = n => n.replace(/^(.+) \((.+)\)$/, '$2 $1');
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
// as many items as fit on `lines` lines, "and N more" included (never "and 1 more"); line(shown) draws them
function fitLines(el, total, line, lines) {
  const lh = parseFloat(getComputedStyle(el).lineHeight) || 20;
  let shown = total;
  el.innerHTML = line(shown);
  const tooTall = () => el.getBoundingClientRect().height > lh * (lines + 0.5);
  while (shown > 1 && (tooTall() || shown === total - 1)) el.innerHTML = line(--shown);
  return shown;
}
const fitMembers = (el, codes) => fitLines(el, codes.length, k => memberLine(codes, false, k), 2);
function placePanel(l) {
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
    .replace(/ keyboard features$/, ' features').replace(/ accuracy on /, ' on ').replace(/ word error rate$/, ' WER');
  return rest ? `${head}, ${avail(rest)}` : head;
}

// hyphenated words (speech-to-text) move to the next line whole, not broken at a hyphen
const whole = h => h.replace(/[^\s<>]+-[^\s<>]+/g, w => `<span class="whole">${w}</span>`);
function oppPanel(l) {
  const os = [...l.opportunities].sort((a, b) => prio(b) - prio(a));
  // the technology's icon by the title, as on the technology tiles; the figure only
  const card = o => `<a class="otile ocard" href="#opp-${o.id}">
      <span class="dt-h">${TICON[o.technology] || ''}<b>${whole(esc(o.short || o.title))}</b><span class="osize" title="Estimated effort from open resources"><span aria-hidden="true">${esc(o.size)}</span><span class="sr">${EFFORT_NAME[o.size] || ''} effort</span></span></span>${o.fact ? `<small>${esc(brief(o.fact))}</small>` : ''}</a>`;
  const open = panelOpen.has('opps');
  return `<section class="dim lpanel opps-panel${open ? ' open' : ''}" data-panel="opps" style="--c:var(--opp)">
    ${panelFace('Opportunities', os.length.toLocaleString(), oppIcons(os), open)}<div class="lp-full"${open ? '' : ' hidden'}>
    <div class="lp-head"><h3>${panelTitle('Opportunities')}</h3>${os.length ? `<span class="hs">${os.length}</span>` : ''}</div>
    ${os.length ? tileRows(os.map(card), 'otiles dgrid')
      : `<p class="note">${l.extinct ? 'None listed (no speakers recorded).' : 'No opportunities found from tracked indicators.'}</p>`}</div></section>`;
}
// The closed tiles first, then the open panels, each in this order: what's on screen is the Tab order
const PANEL_ORDER = ['tech', 'data', 'opps'];
function arrangePanels(box) {
  const secs = [...box.children], at = k => PANEL_ORDER.indexOf(k);
  secs.sort((a, b) => a.classList.contains('open') - b.classList.contains('open') || at(a.dataset.panel) - at(b.dataset.panel))
    .forEach(s => box.appendChild(s));
}
async function language(code) {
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
      <div class="lscore"><div class="lsc-top"><div class="lsub"><div class="lrk"><div class="lrank"${l.tied ? ` title="Tied with ${l.tied.toLocaleString()} ${l.tied === 1 ? 'other language' : 'other languages'}"` : ''}>${!l.rank ? 'Extinct · not ranked' : `${l.tied ? '=' : ''}#${l.rank.toLocaleString()} of ${LANGS.length.toLocaleString()}`}</div>
          ${tierChip(l)}</div></div><div class="big">${l.ltdi.toFixed(3)}</div></div>
        <div class="lnotes">${scoreNotes(l)}</div></div>
    </div>
    <div class="ipanels">${peoplePanel(l)}${voicePanel(l)}${placePanel(l)}</div>
    <div class="lpanels">${PANEL_ORDER.filter(k => !panelOpen.has(k)).concat(PANEL_ORDER.filter(k => panelOpen.has(k)))
      .map(k => k === 'opps' ? oppPanel(l) : dimPanel(l, k, DIMS.find(d => d[0] === k)[2])).join('')}</div>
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
  $('#view').querySelectorAll('.lpanel .lp-face, .lpanel .lp-head').forEach(b => b.onclick = e => {
    if (e.target.closest('select, .xall')) return;  // the tech panel's provider menu and Show all
    const sec = b.closest('.lpanel'), key = sec.dataset.panel, open = !panelOpen.has(key);
    open ? panelOpen.add(key) : panelOpen.delete(key);
    sec.classList.toggle('open', open);
    sec.querySelector('.lp-face').hidden = open; sec.querySelector('.lp-full').hidden = !open;
    arrangePanels(sec.parentNode);
    (open ? sec.querySelector('.lp-close') : sec.querySelector('.lp-face')).focus();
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



// ----------------------------------------------------------------- charts
const tipEl = () => document.getElementById('tip');
function tipShow(e, html) { const t = tipEl(); if (!t) return; t.innerHTML = html; t.hidden = false;
  // beside the pointer, kept inside the window: above it near the bottom edge, left of it near the right
  const w = t.offsetWidth, h = t.offsetHeight, W = window.innerWidth, H = window.innerHeight;
  const x = Math.max(8, Math.min(e.clientX + 14, W - w - 8)), y = e.clientY + 14 + h > H - 8 ? Math.max(8, e.clientY - h - 10) : e.clientY + 14;
  t.style.left = x + 'px'; t.style.top = y + 'px'; }
function tipHide() { const t = tipEl(); if (t) t.hidden = true; }
// The region chart: the nearest dot to the pointer within its radius shows its tip; selecting it opens the language
function bindStrip() {
  const svg = document.getElementById('strip'), hit = document.getElementById('strip-hit');
  if (!svg) return;
  const at = e => {
    const m = svg.getScreenCTM(); if (!m) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    let best = null, bd = Infinity;
    for (const d of STRIP) { const dd = (d.x - p.x) ** 2 + (d.y - p.y) ** 2; if (dd < bd && dd <= (d.r + 2) ** 2) { bd = dd; best = d; } }
    return best;
  };
  svg.addEventListener('mousemove', e => {
    const d = at(e);
    svg.style.cursor = d ? 'pointer' : '';
    if (!d) { hit.setAttribute('visibility', 'hidden'); tipHide(); return; }
    hit.setAttribute('cx', d.x); hit.setAttribute('cy', d.y); hit.setAttribute('r', d.r + 1.5); hit.setAttribute('visibility', 'visible');
    tipShow(e, d.tip());
  });
  svg.addEventListener('mouseleave', () => { hit.setAttribute('visibility', 'hidden'); tipHide(); });
  svg.addEventListener('click', e => { const d = at(e); if (d) { tipHide(); go('lang-' + d.l.code); } });
}
// One set of listeners on the container for all its tips (the map has thousands of dots and areas), once
// per container: the tip of whatever [data-tip] element the pointer or focus is on
function bindTips(root) {
  if (root._tips) return;
  root._tips = true;
  let over = null;
  root.addEventListener('mousemove', e => { const el = e.target.closest && e.target.closest('[data-tip]');
    if (el && root.contains(el)) { over = el; tipShow(e, el.getAttribute('data-tip')); } else if (over) { over = null; tipHide(); } });
  root.addEventListener('mouseleave', () => { over = null; tipHide(); });
  root.addEventListener('focusin', e => { const el = e.target.closest && e.target.closest('[data-tip]');
    if (el && root.contains(el)) { const r = el.getBoundingClientRect(); tipShow({ clientX: r.left, clientY: r.bottom }, el.getAttribute('data-tip')); } });
  root.addEventListener('focusout', tipHide);
}

const LEVELS = [['full', 'Widely available'], ['part', 'In some services'], ['open', 'Open source only'], ['none', 'None found']];
const levelOf = (l, key) => l.levels[key];  // worked out when scoring: full, part, open or none

// ---- provider filter --------------------------------------------------------
// A provider's view counts its own services only: how many languages each one offers.
let provider = 'All';
const SERIES_PROV = { deepl: 'deepl', open_mt: 'open', open_asr: 'open' };  // on Charts, open models count under Open source
let histMode = 'langs';
let qProvTech = 'mt';  // the technology the quality-by-provider chart shows
let stripMode = 'all';
let STRIP = [];  // the region chart's dots: {x, y, r, l, tip}  // the region chart: every language spoken in a region, or only those from it  // the growth charts count languages, or their speakers
const offers = (l, id) => l._offers.has(id);
// A provider's own list, for its coverage on Charts and the Map
const ownOffers = offers;
const provIds = (t, prov) => [...(t.consumer || []), ...(t.regional || []), ...(t.open || []), ...Object.keys(t.measured || {})].filter(id => (SVC[id] || [])[2] === prov);
const PLEVELS = [['full', 'Offered'], ['part', 'In some of its services'], ['none', 'Not found']];
// Open source isn't one organisation: its services aren't "its"
const OPEN_PLEVELS = [['full', 'Offered'], ['part', 'In some services'], ['none', 'Not found']];
const provSvcs = (prov, name) => prov === 'open' ? 'open source services' : `${name}'s services`;
function provLevel(l, ids) { const n = ids.filter(id => ownOffers(l, id)).length; return n === ids.length ? 'full' : n ? 'part' : 'none'; }
const covCache = new Map();
// Charts: a company's main product for each technology, without its open models, benchmark results or a
// second product; Open source: every open model and tool, whoever made it
const SECONDARY = new Set(['asr_youtube', 'ui_office']);
const mainIds = (t, prov) => prov === 'open' ? [...(t.open || [])]
  : [...(t.consumer || []), ...(t.regional || [])].filter(id => (SVC[id] || [])[2] === prov && !SECONDARY.has(id));
function provCoverage(l, prov, idsOf = provIds) {
  const key = prov + ' ' + l.code + (idsOf === mainIds ? ' main' : '');
  if (!covCache.has(key)) {
    const ids = Object.values(CFG.tech.technologies).flatMap(t => idsOf(t, prov));
    const n = ids.filter(id => ownOffers(l, id)).length;
    covCache.set(key, { n, of: ids.length, share: ids.length ? n / ids.length : 0 });
  }
  return covCache.get(key);
}
// A provider chosen on the Ranking or the Map keeps the languages it offers anything in, by its main products
const offeredBy = (l, prov) => !prov || prov === 'All' || provCoverage(l, prov, mainIds).n > 0;
// and only those it shows: English, French... count once their switch is on
const inMapView = l => inView(l) && offeredBy(l, provider) && onMap(l);
function provMissing(o, l, prov) {  // the provider's main product for this opportunity's technology, if it lacks the language (as Ranking's orange icons)
  const t = CFG.tech.technologies[o.technology];
  const label = id => { const [name, kind] = SVC[id];
    if (t.measured && id in t.measured) return `${kind} results`;
    return /^(iOS|Google Cloud(?: \/ Gemini API)?|Azure|Microsoft 365|YouTube)$/.test(name) ? `${name} ${/[A-Z]/.test(kind.slice(1)) ? kind : kind.toLowerCase()}` : name; };
  // a list of an app's language setting doesn't say a language is missing, only that the setting lacks it
  // products only: a missing benchmark result isn't a missing service
  // a card for adapting a standard's service to a spoken variety: the provider's own list is what lacks it
  const has = /-variety$/.test(o.key || '') ? ownOffers : offers;
  return t ? mainIds(t, prov).filter(id => !has(l, id) && !(t.listed_only || []).includes(id)).map(label) : [];
}
function providerSelect(id) {
  const opt = ([k, n]) => `<option value="${k}"${k === provider ? ' selected' : ''}>${esc(n)}</option>`;
  return `<select id="${id}" aria-label="Provider"><option value="All"${provider === 'All' ? ' selected' : ''}>All providers</option>${Object.entries(PROV).map(opt).join('')}</select>`;
}

// The map's outlines, areas and points: inline in the preview; on the public site its own file
// (data/map.json), loaded once the first view is drawn, or at once for a view that draws a map
let GEO = window.LTDI_DATA ? null : JSON.parse(document.getElementById('ltdi-map').textContent || 'null');
let geoLoading = null;
const NOMAP = new Set(DATA.nomap || []);  // languages with no area or point: no small map on their pages
function loadGeo() {
  if (GEO || !window.LTDI_MAP_URL) return Promise.resolve(GEO);
  return geoLoading ??= getJSON(window.LTDI_MAP_URL).then(g => {
    GEO = g; AREAS = g && g.areas; OFFICIAL_AREA = new Set((AREAS && AREAS.official) || []);
    const h = curRoute(), m = h.match(/^lang-([a-z0-9]+)$/);
    if (curView() === 'map' && document.getElementById('mapwait')) mapPage();
    else if (m && BY[m[1]] && document.getElementById('minimap')) {  // fill in the small map, in the space kept for it
      document.getElementById('minimap').outerHTML = miniMap(BY[m[1]]); bindMiniMap(BY[m[1]]);
    }
    return GEO;
  }).catch(() => { geoLoading = null; return null; });  // tried again the next time the map is wanted
}
const TIERC = { vh: '--t-vh', h: '--t-h', m: '--t-m', lc: '--t-lc', lk: '--t-lk', lo: '--t-lo', ld: '--t-ld', ln: '--t-ln', l: '--t-l' };
const bgDots = (pts, r) => pts.map(p => `M${(p[2] - r).toFixed(2)},${p[3]}a${r.toFixed(2)},${r.toFixed(2)} 0 1,0 ${(2 * r).toFixed(2)},0a${r.toFixed(2)},${r.toFixed(2)} 0 1,0 ${(-2 * r).toFixed(2)},0`).join('');
let mapR = null;  // base radii for the current render
let mapFocus = null, mapFocusFresh = false;  // a language found with the search box while the map is showing
// "Show English, French, Spanish, Portuguese and Arabic" off: those five left off the map
let mapMajors = false;  // off to begin with: the languages that belong to each place
const MAP_MAJORS = new Set(['en', 'fr', 'es', 'pt', 'ar']);
function onMap(l) { return mapMajors || !MAP_MAJORS.has(l.code) || l.code === mapFocus; }
let mapView = null;  // the map's zoom, kept while the map page redraws (switching areas and dots, say)
// Map view: the areas where languages are spoken, shaded by tier (Glottography), or a dot per language
let mapMode = 'areas';
let AREAS = GEO && GEO.areas;  // embedded with the basemap
// Natural Earth 50m outlines (data/borders.json), fetched the first time the map is zoomed to chosen
// countries; until they arrive the world map's own (110m) are drawn, then the map redraws in place
let BORDERS = null, bordersLoading = null;
function loadBorders() {
  bordersLoading ??= getJSON(`data/borders.json?v=${DATA.v}`).then(d => {
    BORDERS = { ...d, all: Object.values(d.countries).join('') + d.other };
    if (countrySel.size && document.getElementById('worldmap') && curView() === 'map') {
      const y = scrollY, open = document.querySelector('#mctrywrap details')?.open;  // a drop-down left open stays open
      mapPage(); if (open) reopenCountries('mctrywrap'); scrollTo(0, y);
    }
  }).catch(() => { bordersLoading = null; });
  return bordersLoading;
}
// The same outlines simplified for the small map on a language's page (data/borders_mini.json, a third the size)
let miniBordersLoading = null;
const loadMiniBorders = () => miniBordersLoading ??= getJSON(`data/borders_mini.json?v=${DATA.v}`)
  .then(d => Object.values(d.countries).join('') + d.other).catch(() => { miniBordersLoading = null; return null; });
// Share of the land drawn where the best-covered language is in each tier: paint the areas, lowest
// tier first, on a small canvas and count pixels (Equal Earth keeps areas true)
// The same languages, tiers and frame give the same shares: worked out once (the count reads every pixel
// of a map three times the size), not again on every redraw (closing a found language, switching views)
const LAND_SHARES = new Map();
function tierLandShares(ls, tierKey, frame, keys) {
  const id = [frame || '', keys.join(','), ls.map(l => l.code + ':' + tierKey(l)).sort().join(' ')].join('|');
  if (!LAND_SHARES.has(id)) {
    if (LAND_SHARES.size > 30) LAND_SHARES.delete(LAND_SHARES.keys().next().value);
    LAND_SHARES.set(id, countLandShares(ls, tierKey, frame, keys));
  }
  return LAND_SHARES.get(id);
}
function countLandShares(ls, tierKey, frame, keys) {
  const { width: W0, height: H0, path } = GEO.basemap, c = document.createElement('canvas');
  const S = 3, W = W0 * S, H = H0 * S;  // drawn at three times the map's size, so edges are a small share
  c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g || typeof Path2D === 'undefined') return null;
  g.scale(S, S);
  if (frame) g.clip(new Path2D(frame));  // a region: only the land inside its frame counts
  // Each tier in its own colour, a corner of the colour cube, so none is a blend of two others and the
  // anti-aliased edges between areas (blends) match no tier and are left out rather than miscounted
  // (an eighth tier takes a colour off every edge of the cube: three different middle values)
  const CORNERS = [[0, 255, 0], [0, 0, 255], [255, 255, 0], [0, 255, 255], [255, 0, 255], [255, 255, 255], [0, 0, 0], [64, 128, 192]];
  const COL = { none: [255, 0, 0], ...Object.fromEntries(keys.map((k, i) => [k, CORNERS[i]])) };
  const rgb = t => `rgb(${COL[t].join(',')})`;
  g.fillStyle = rgb('none'); g.fill(new Path2D(path));
  for (const t of [...keys].reverse()) {  // least-covered first, so the best-covered language in each place is on top
    g.fillStyle = rgb(t);
    for (const l of ls) if (tierKey(l) === t && AREAS.paths[l.code]) g.fill(new Path2D(AREAS.paths[l.code]));
  }
  const key = Object.fromEntries(Object.entries(COL).map(([t, c]) => [c.join(','), t]));
  const px = g.getImageData(0, 0, W, H).data, n = Object.fromEntries(Object.keys(COL).map(k => [k, 0]));
  for (let i = 0; i < px.length; i += 4) {
    if (px[i + 3] < 255) continue;
    const t = key[`${px[i]},${px[i + 1]},${px[i + 2]}`];
    if (t) n[t]++;
  }
  const land = Object.values(n).reduce((a, b) => a + b, 0) || 1;
  return Object.fromEntries(Object.entries(n).map(([k, v]) => [k, v / land]));
}
// The key's items keep their places whichever view is shown (areas or languages) and whatever is filtered:
// one slot each, sized for its longest wording and number, on one line where there's room
const keyCanvas = document.createElement('canvas').getContext('2d');
const keyCols = () => {
  keyCanvas.font = `12px ${getComputedStyle(document.body).fontFamily}`;
  const w = t => keyCanvas.measureText(String(t)).width;
  // the widest number each slot shows: its share of land, or its count of languages unfiltered (the most)
  const total = {}; for (const l of LANGS) { const k = tierOf(l)[0]; total[k] = (total[k] || 0) + 1; }
  const num = c => Math.max(w('100%'), w((total[c] ?? 99999).toLocaleString()));
  const unscored = GEO ? Math.max(0, GEO.points.length - LANGS.length) : 99999;
  const slot = (t, n) => Math.ceil(12 + 6 + w(t) + 6 + n + 4);  // dot, label, number, a little to spare
  const last = Math.max(slot('No mapped area', w('100%')), slot('Not scored', w(unscored.toLocaleString())));
  const tiers = [...TIER_KEYS.map(([c]) => slot(TIER_LABEL[c], num(c))), last];
  return `grid-template-columns: ${tiers.map(x => `minmax(0, ${x}fr)`).join(' ')}`;
};
function mapSection() {
  if (!GEO) return '';
  const { width: W, height: Hh, path } = GEO.basemap;
  const scored = new Set(ALL.map(l => l.code));  // extinct languages: neither scored dots nor background
  const pt = Object.fromEntries(GEO.points.map(p => [p[0], p]));
  const bg = GEO.points.filter(p => !scored.has(p[0]));
  // keep dots a readable size on screen whatever the map's rendered width
  const px = Math.max(300, Math.min(1000, (window.innerWidth || 1000) - 70)) / W;
  const many = LANGS.length > 500;  // thousands of dots: smaller, so neighbours stay visible
  const r0 = Math.max(1.7, 0.9 / px), rs = many ? Math.max(3, 2.2 / px) : Math.max(6.5, 4.5 / px), sw = many ? Math.max(0.6, 0.5 / px) : Math.max(1.6, 1.1 / px);
  mapR = { r0, rs, sw };
  const bgPath = bgDots(bg, r0);
  // coloured by tier
  const val = l => l.ltdi, tierKey = l => tierOf(l)[0];
  const colour = c => TIERC[c];
  const tip = l => `${l.speakers ? `${people(l.speakers)} speakers` : 'Speakers unknown'} · ${tierOf(l)[1]} · rank ${rankLabel(l)}`;
  const dots = LANGS.filter(l => pt[l.code] && onMap(l)).sort((a, b) => (a.code === mapFocus) - (b.code === mapFocus) || val(a) - val(b)).map(l => {
    const c = tierKey(l), p = pt[l.code];
    // out of the tab order (thousands of dots): from the keyboard, the search box above finds a language here
    return `<a href="${LH(l.code)}" tabindex="-1"><circle class="sdot${l.code === mapFocus ? ' hit' : ''}" cx="${p[2]}" cy="${p[3]}" r="${rs.toFixed(1)}" fill="var(${colour(c)})" stroke="var(--surface)" stroke-width="${sw.toFixed(1)}"
      opacity="${inMapView(l) ? 1 : 0.25}" data-tip="${esc(`<b>${esc(l.name)}</b><br>${tip(l)}`)}"/></a>`;
  }).join('');
  const keys = TIER_KEYS.map(([k]) => k);
  const counts = Object.fromEntries(keys.map(k => [k, 0]));
  LANGS.filter(inMapView).forEach(l => counts[tierKey(l)]++);  // as drawn
  const legendLabels = TIER_LABEL;
  const areasOn = mapMode === 'areas' && AREAS;
  const toggle = AREAS ? `<div class="chips mapmode" role="group" aria-label="Map view">
      <button type="button" class="chip" data-mode="areas" aria-pressed="${!!areasOn}">Areas</button>
      <button type="button" class="chip" data-mode="dots" aria-pressed="${!areasOn}">Languages</button></div>` : '';
  let layer = dots, legend;
  if (areasOn) {
    // a region is a place here: its frame, with every area in it at full strength (English and Spanish
    // in the Americas, though their region group is Europe)
    const frame = regionFrame();
    const inTiers = l => !tierSel.size || tierSel.has(tierOf(l)[0]) || l.code === mapFocus;
    const withArea = LANGS.filter(l => AREAS.paths[l.code] && inTiers(l) && inFamily(l) && inScript(l) && onMap(l) && ((inSpk(l) && offeredBy(l, provider)) || l.code === mapFocus));
    // One area the atlas draws for several LTDI languages (Serbian, Croatian, Bosnian, Montenegrin) is
    // drawn once, for the one on top, so the shared area isn't darkened by stacking
    // the biggest areas underneath and the smallest on top, whatever their tier, so a small language is never
    // hidden under a big one (Indonesian, Swahili, Tok Pisin): the big one is reached wherever nothing smaller lies
    const drawn = withArea.sort((a, b) => (a.code === mapFocus) - (b.code === mapFocus) || (AREAS.area[b.code] || 0) - (AREAS.area[a.code] || 0));
    const top = new Map(drawn.map(l => [AREAS.paths[l.code], l.code]));
    layer = `<g class="areas${mapFocus ? ' focusing' : ''}">${drawn.filter(l => top.get(AREAS.paths[l.code]) === l.code).map(l =>
      `<path d="${AREAS.paths[l.code]}" data-code="${l.code}"${l.code === mapFocus ? ' class="hit"' : ''} fill="var(${colour(tierKey(l))})" fill-opacity="0.5" data-tip="${esc(`<b>${esc(l.name)}</b><br>${tip(l)}`)}"/>`).join('')}</g>`;
    const sh = tierLandShares(withArea, tierKey, frame && frame.outline, keys), pct = v => v == null ? '' : `<span class="n">${v > 0 && v < 0.01 ? '<1' : Math.round(v * 100)}%</span>`;
    legend = `${keys.map(c => `<span><i class="dot" style="background:var(${colour(c)})"></i>${legendLabels[c]}${sh ? pct(sh[c]) : ''}</span>`).join('')}
      ${sh ? `<span><i class="dot" style="background:var(--land);box-shadow:inset 0 0 0 1px var(--t-none-edge)"></i>No mapped area${pct(sh.none)}</span>` : ''}`;
  } else {
    legend = `${keys.map(c => `<span><i class="dot" style="background:var(${colour(c)})"></i>${legendLabels[c]}<span class="n">${counts[c].toLocaleString()}</span></span>`).join('')}
      <span><i class="dot" style="background:var(--t-none);box-shadow:inset 0 0 0 1px var(--t-none-edge)"></i>Not scored<span class="n">${bg.length.toLocaleString()}</span></span>`;
  }
  const F = mapFocus && BY[mapFocus], fp = F && pt[F.code];
  const C = countrySel.size > 0;  // countries chosen: borders, softened areas and the main languages named
  if (C && !BORDERS) loadBorders();
  const land = C && BORDERS ? BORDERS.all : path;  // detailed coasts when zoomed to countries
  // a region chosen (and no countries): the countries outside it faded
  const outside = !C && regionSel.size ? Object.entries(GEO.basemap.countries || {})
    .filter(([c]) => !countryInRegions(c)).map(([, f]) => f.outline).join('') : '';
  return `<section class="chart">
    ${toggle ? `<div class="maphead"><div class="mapopts">${toggle}</div></div>` : ''}
    <div class="legend map" style="${keyCols()}">${legend}</div>
    <div class="mapwrap"><div class="mapctl">
        <button type="button" id="zin" aria-label="Zoom in" title="Zoom in">+</button><button type="button" id="zout" aria-label="Zoom out" title="Zoom out">−</button><button type="button" id="zreset" class="reset" aria-label="Reset zoom" title="Reset">⟲</button>
      </div><svg id="worldmap"${F ? ' class="focusing"' : ''} viewBox="0 0 ${W} ${Hh}" role="img" aria-label="Map of ${GEO.points.length} languages; ${LANGS.length} scored">
      ${areasOn ? `<defs><clipPath id="landclip"><path d="${land}"/></clipPath></defs>` : ''}
      <path d="${land}" fill="var(--land)" stroke="var(--surface)" stroke-width="0.8" vector-effect="non-scaling-stroke"/>
      ${areasOn ? `<g clip-path="url(#landclip)">${layer}</g>` : `<path id="bgdots" d="${bgPath}" fill="var(--t-none)" stroke="var(--t-none-edge)" stroke-width="0.4" fill-opacity="var(--t-none-op)" stroke-opacity="var(--t-none-op)"/>
      ${dots}`}
      ${outside ? `<path class="fadeout" d="${outside}"/>` : ''}
      ${C ? `<path class="borders" d="${land}"/><path class="cborders" d="${[...countrySel].map(c => (BORDERS && BORDERS.countries[c]) || (GEO.basemap.countries || {})[c]?.outline || '').join('')}"/>` : ''}
      ${C ? [...countrySel].map(c => (GEO.basemap.countries || {})[c]).filter(f => f && Math.max(f.box[2] - f.box[0], f.box[3] - f.box[1]) < W / 150)
        .map(f => `<circle class="cring" cx="${(f.box[0] + f.box[2]) / 2}" cy="${(f.box[1] + f.box[3]) / 2}" r="0"/>`).join('') : ''}
      ${C && areasOn ? `<g class="alabels">${areaLabels(l => offeredBy(l, provider)).map(([code, x, y]) => `<text x="${x}" y="${y}" data-code="${code}">${esc(BY[code].name)}</text>`).join('')}</g>` : ''}
      ${F && !F.extinct && areasOn && !AREAS.paths[F.code] && fp ? `<circle class="sdot hit" cx="${fp[2]}" cy="${fp[3]}" r="${rs.toFixed(1)}" fill="var(${colour(tierKey(F))})" stroke="var(--surface)" stroke-width="${sw.toFixed(1)}"/>` : ''}
      ${F && !F.extinct && (fp || (areasOn && AREAS.paths[F.code])) ? '<circle id="focusring" r="0"/>' : ''}
    </svg></div>
    <p class="maphint">Drag to pan · double-click or + to zoom · Ctrl/⌘ + scroll to zoom</p>
  </section>`;
}
function bindMap() {
  document.querySelectorAll('.mapmode [data-mode]').forEach(b => b.onclick = () => {
    mapMode = b.dataset.mode; const y = scrollY; mapPage(); scrollTo(0, y);  // same place, same zoom
  });
  const svg = document.getElementById('worldmap');
  if (!svg || !GEO || !svg.getScreenCTM) return;
  const scored = new Set(ALL.map(l => l.code));  // extinct languages: neither scored dots nor background
  const bg = GEO.points.filter(p => !scored.has(p[0]));
  const { width: W, height: H } = GEO.basemap;
  let vb = mapView ? { ...mapView } : { x: 0, y: 0, w: W, h: H }, raf = 0;
  const k = () => W / vb.w;
  // Language names keep about 13px on screen; where two would overlap, the one listed first (more
  // speakers) stays
  const labs = [...svg.querySelectorAll('.alabels text')];
  const placeLabels = () => {
    if (!labs.length) return;
    const fs = vb.w / 80, kept = [];
    for (const t of labs) {
      t.setAttribute('font-size', fs.toFixed(3)); t.setAttribute('stroke-width', (fs * 0.28).toFixed(3));
      const x = +t.getAttribute('x'), y = +t.getAttribute('y'), w = t.textContent.length * fs * 0.56, h = fs * 1.1;
      const box = [x - w / 2, y - h / 2, x + w / 2, y + h / 2];
      const clash = kept.some(b => box[0] < b[2] && box[2] > b[0] && box[1] < b[3] && box[3] > b[1]);
      t.style.display = clash ? 'none' : '';
      if (!clash) kept.push(box);
    }
  };
  const apply = () => {
    svg.setAttribute('viewBox', `${vb.x} ${vb.y} ${vb.w} ${vb.h}`);
    mapView = { ...vb };
    placeLabels();
    svg.querySelectorAll('.cring').forEach(c => c.setAttribute('r', (vb.w * 0.025).toFixed(3)));
    cancelAnimationFrame(raf);
    raf = requestAnimationFrame(() => {   // keep dots the same size on screen
      const z = k();
      svg.querySelectorAll('circle.sdot').forEach(c => { c.setAttribute('r', (mapR.rs / Math.sqrt(z)).toFixed(2)); c.setAttribute('stroke-width', (mapR.sw / Math.sqrt(z)).toFixed(2)); });
      const bgEl = document.getElementById('bgdots');
      if (bgEl) { bgEl.setAttribute('d', bgDots(bg, mapR.r0 / Math.sqrt(z))); bgEl.setAttribute('stroke-width', (0.4 / z).toFixed(3)); }
    });
  };
  const clamp = () => {
    vb.w = Math.min(W, Math.max(W / 16, vb.w)); vb.h = vb.w * H / W;
    vb.x = Math.min(W - vb.w, Math.max(0, vb.x)); vb.y = Math.min(H - vb.h, Math.max(0, vb.y));
  };
  const toMap = (cx, cy) => { const pnt = svg.createSVGPoint(); pnt.x = cx; pnt.y = cy; return pnt.matrixTransform(svg.getScreenCTM().inverse()); };
  const zoomAt = (factor, mx, my) => {
    const nw = Math.min(W, Math.max(W / 16, vb.w / factor)), nh = nw * H / W;
    vb.x = mx - (mx - vb.x) * nw / vb.w; vb.y = my - (my - vb.y) * nh / vb.h; vb.w = nw; vb.h = nh;
    clamp(); apply();
  };
  const centre = () => [vb.x + vb.w / 2, vb.y + vb.h / 2];
  // A region chosen in the filter: start framed on that region's land (boxes from ltdi.geo)
  const rv = !mapView && regionFrame();
  if (mapView) apply();
  else if (rv) {
    // a region fills the view; a country gets a margin, and a small one still shows its neighbours
    // (the view is never narrower than a twelfth of the world), centred on it
    const [x0, y0, x1, y1] = rv.box, fit = Math.max(x1 - x0, (y1 - y0) * W / H);
    const w = countrySel.size ? Math.min(W, Math.max(W / 12, fit * 1.3)) : fit * 1.04;
    vb = { x: (x0 + x1) / 2 - w / 2, y: (y0 + y1) / 2 - w * H / W / 2, w, h: w * H / W };
    clamp(); apply();
  }
  // A language found with the search box: zoom to its area. The area fills about two-fifths of the
  // view, but the view never narrows below an eighth of the world, so a small area still shows enough
  // coast and borders around it to tell where it is (and a ring marks it). The dots view uses the same
  // frame, ringing the dot; a language with no area is shown a third of the world across.
  const F = mapFocus && BY[mapFocus], ring = document.getElementById('focusring');
  if (F && ring) {
    const hit = svg.querySelector('.areas path.hit'), p = GEO.points.find(q => q[0] === F.code);
    // the area's outline frames the view in either mode (in the dots view it's measured, not drawn),
    // so switching views keeps the same frame; a language with no area gets a third of the world
    let area = hit;
    if (!area && AREAS && AREAS.paths[F.code]) {
      area = document.createElementNS('http://www.w3.org/2000/svg', 'path');
      area.setAttribute('d', AREAS.paths[F.code]); area.setAttribute('visibility', 'hidden'); svg.appendChild(area);
    }
    let cx, cy, w, small = true;
    if (area) {
      const b = area.getBBox();
      if (area !== hit) area.remove();
      cx = b.x + b.width / 2; cy = b.y + b.height / 2;
      w = Math.min(W, Math.max(W / 8, Math.max(b.width, b.height * W / H) * 2.5));
      small = Math.max(b.width, b.height * W / H) < w / 12;
    } else { cx = p[2]; cy = p[3]; w = W / 3; }
    if (!hit && p) { small = true; ring.setAttribute('cx', p[2]); ring.setAttribute('cy', p[3]); }  // a dot is always ringed
    const target = { w, h: w * H / W, x: cx - w / 2, y: cy - w * H / W / 2 };
    target.x = Math.min(W - target.w, Math.max(0, target.x)); target.y = Math.min(H - target.h, Math.max(0, target.y));
    if (hit || !p) { ring.setAttribute('cx', cx); ring.setAttribute('cy', cy); }
    ring.setAttribute('r', small ? (w * 0.03).toFixed(2) : 0);
    const from = { ...vb }, t0 = performance.now(), ms = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 700;
    if (!mapFocusFresh) { target.x = vb.x; target.y = vb.y; target.w = vb.w; target.h = vb.h; }  // a redraw keeps the view
    mapFocusFresh = false;
    const ease = t => t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
    const step = now => {
      const t = ms ? Math.min(1, (now - t0) / ms) : 1, e = ease(t);
      vb = Object.fromEntries(Object.keys(target).map(k2 => [k2, from[k2] + (target[k2] - from[k2]) * e]));
      apply();
      if (t < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }
  document.getElementById('zin').onclick = () => zoomAt(2, ...centre());
  document.getElementById('zout').onclick = () => zoomAt(0.5, ...centre());
  document.getElementById('zreset').onclick = () => { vb = { x: 0, y: 0, w: W, h: H }; apply(); };
  svg.addEventListener('dblclick', e => { e.preventDefault(); const q = toMap(e.clientX, e.clientY); zoomAt(2, q.x, q.y); });
  svg.addEventListener('wheel', e => {
    if (!(e.ctrlKey || e.metaKey)) return;   // plain scrolling scrolls the page
    e.preventDefault(); const q = toMap(e.clientX, e.clientY); zoomAt(Math.exp(-e.deltaY * 0.0025), q.x, q.y);
  }, { passive: false });
  // drag to pan, pinch to zoom
  const pts = new Map(); let last = null, moved = false, pinch = null;
  svg.addEventListener('pointerdown', e => { pts.set(e.pointerId, [e.clientX, e.clientY]); last = [e.clientX, e.clientY]; moved = false;
    if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = Math.hypot(a[0] - b[0], a[1] - b[1]); } });
  svg.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId)) return;
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 2 && pinch) {
      const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      const q = toMap((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); zoomAt(d / pinch, q.x, q.y); pinch = d; moved = true; return;
    }
    const dx = e.clientX - last[0], dy = e.clientY - last[1];
    if (!moved && Math.hypot(dx, dy) < 4) return;
    if (!moved) { moved = true; svg.setPointerCapture(e.pointerId); svg.classList.add('dragging'); tipHide(); }
    const s = vb.w / svg.getBoundingClientRect().width;
    vb.x -= dx * s; vb.y -= dy * s; last = [e.clientX, e.clientY]; clamp(); apply();
  });
  const end = e => { pts.delete(e.pointerId); if (pts.size < 2) pinch = null; svg.classList.remove('dragging'); };
  svg.addEventListener('pointerup', end); svg.addEventListener('pointercancel', end);
  svg.addEventListener('click', e => { if (moved) { e.preventDefault(); e.stopPropagation(); moved = false; } }, true);
  // an area opens its language (areas are plain paths, not links, so dragging doesn't leave a focus box)
  svg.addEventListener('click', e => { const a = e.target.closest('.areas path[data-code]'); if (a) go('lang-' + a.dataset.code); });
  // hover names for the unscored languages
  svg.addEventListener('mousemove', e => {
    if (svg.classList.contains('dragging') || e.target.closest('[data-tip]') || mapMode === 'areas') return;  // those have their own tips
    const q = toMap(e.clientX, e.clientY), lim = (6 / k()) ** 2;
    let best = null, bd = lim;
    for (const p of bg) { const d = (p[2] - q.x) ** 2 + (p[3] - q.y) ** 2; if (d < bd) { bd = d; best = p; } }
    if (best) tipShow(e, `<b>${esc(best[1])}</b><br>${best[4] ? people(best[4]) + ' speakers · ' : ''}not yet scored`); else tipHide();
  });
  svg.addEventListener('mouseleave', tipHide);
}

// The languages whose area is where they're official (Wikipedia, via Glottography) rather than the atlas's
let OFFICIAL_AREA = new Set((AREAS && AREAS.official) || []);
function officialNames() {
  const ns = [...OFFICIAL_AREA].filter(c => BY[c]).map(c => BY[c].name).sort();
  return ns.length > 1 ? `${ns.slice(0, -1).join(', ')} and ${ns[ns.length - 1]}` : ns[0] || '';
}
// A small map on a language's page: its area in the atlas, or its dot where it has none, framed as the
// Map tab frames a language found with the search box. Selecting it opens the language on the Map tab.
const MINI_ASPECT = 0.62;
function miniMap(l) {
  if (l.extinct || NOMAP.has(l.code)) return '';
  if (!GEO) {  // the map's file is still on its way: keep the small map's space (the basemap is 1000 wide)
    loadGeo();
    return `<a class="minimap" id="minimap" href="#map" aria-label="${esc(l.name)} on the map"><svg viewBox="0 0 1000 ${1000 * MINI_ASPECT}" preserveAspectRatio="xMidYMid slice" aria-hidden="true"></svg></a>`;
  }
  const area = AREAS && AREAS.paths[l.code], p = GEO.points.find(q => q[0] === l.code);
  if (!area && !p) return '';
  const col = `var(${TIERC[tierOf(l)[0]]})`, land = GEO.basemap.path;
  return `<a class="minimap" id="minimap" href="#map" aria-label="${esc(l.name)} on the map">
    <svg viewBox="0 0 ${GEO.basemap.width} ${GEO.basemap.width * MINI_ASPECT}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs><filter id="msoft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur id="msoftblur" stdDeviation="1"/></filter></defs>
      <path class="land" d="${land}"/>
      ${area ? `<path class="marea" d="${area}" fill="${col}" filter="url(#msoft)"/>` : ''}
      <path class="mborders" d="${land}"/>
      ${area ? '' : `<circle class="mdot" cx="${p[2]}" cy="${p[3]}" r="0" fill="${col}"/>`}
      <circle class="mring" r="0"/>
    </svg></a>`;
}
// the small map fills its panel's width (styles.css); on a resize, it's framed again
let miniRaf = 0;
addEventListener('resize', () => { cancelAnimationFrame(miniRaf); miniRaf = requestAnimationFrame(frameMiniMap); });
function bindMiniMap(l) {
  const a = document.getElementById('minimap'), svg = a && a.querySelector('svg');
  if (!svg) return;
  if (!GEO) return;
  frameMiniMap();
  const svgw = +svg.getAttribute('viewBox').split(' ')[2], { width: W } = GEO.basemap;
  if (svgw < W / 3) loadMiniBorders().then(all => {
    if (all && svg.isConnected) svg.querySelectorAll('.land, .mborders').forEach(e => e.setAttribute('d', all));
  });
  a.onclick = e => { e.preventDefault(); mapFocus = l.code; mapFocusFresh = true; go('map'); };
}
// Frame the language's area (or dot) in the small map, at the map's shape on screen, so it sits in the middle
function frameMiniMap() {
  const svg = document.querySelector('#minimap svg');
  if (!svg || !GEO) return;
  const r = svg.getBoundingClientRect(), asp = r.width && r.height ? r.height / r.width : MINI_ASPECT;
  const { width: W, height: H } = GEO.basemap, area = svg.querySelector('.marea'), dot = svg.querySelector('.mdot');
  let cx, cy, w, small = true;
  if (area) {
    const b = area.getBBox(), size = Math.max(b.width, b.height / asp);
    cx = b.x + b.width / 2; cy = b.y + b.height / 2;
    w = Math.min(W, Math.max(W / 8, size * 2.5));
    // near the map's left or right edge, zoom in rather than slide the area off the middle
    if (w < W) w = Math.max(Math.min(w, 2 * Math.min(cx, W - cx)), b.width * 1.15, W / 8);  // never closer than an eighth of the world (Fiji, by the 180° line)
    small = size < w / 12;
  } else { cx = +dot.getAttribute('cx'); cy = +dot.getAttribute('cy'); w = W / 7; }
  const h = w * asp;
  const x = w < W ? Math.min(W - w, Math.max(0, cx - w / 2)) : (W - w) / 2, y = h < H ? Math.min(H - h, Math.max(0, cy - h / 2)) : (H - h) / 2;
  svg.setAttribute('viewBox', `${x} ${y} ${w} ${h}`);
  document.getElementById('msoftblur').setAttribute('stdDeviation', (w / 250).toFixed(3));
  if (dot) dot.setAttribute('r', (w * 0.014).toFixed(3));
  const ring = svg.querySelector('.mring');
  ring.setAttribute('cx', cx); ring.setAttribute('cy', cy); ring.setAttribute('r', small ? (w * 0.06).toFixed(3) : 0);
}

// Keep the filters at the top of the window once they scroll up there. Done in script rather than
// with position: sticky, which stops working when the page is hosted inside a frame or a container
// that clips overflow; a scroll listener on the document hears whichever element is scrolling.
// what stays at the top of the window: the header, bar and totals, or on a phone the header alone, held up so
// only its search box shows (--stickoff); its height kept in --toph for the styles
const stuckTop = () => { const t = document.querySelector('.top'); return t && getComputedStyle(t).display === 'contents' ? t.querySelector('header') : t; };
const topH = () => { const e = stuckTop(); return e ? e.offsetHeight + (parseFloat(getComputedStyle(e).top) || 0) : 0; };
function setTop() {
  const t = document.querySelector('.top'), h = t.querySelector('header'), root = document.documentElement.style;
  root.setProperty('--stickoff', -(document.getElementById('go').getBoundingClientRect().top - h.getBoundingClientRect().top - 12) + 'px');
  root.setProperty('--toph', topH() + 'px');
}
if (window.ResizeObserver && document.querySelector('.top')) { const ro = new ResizeObserver(setTop); ro.observe(document.querySelector('.top')); ro.observe(document.querySelector('.top header')); }
function pinBar(bar) {
  if (!bar) return;
  const spot = document.createElement('div'); bar.before(spot);
  const update = () => {
    if (!bar.isConnected) { document.removeEventListener('scroll', update, true); removeEventListener('resize', update); return; }
    // pinned 12px under what stays at the top, once it would scroll above that; not while the panel is shut,
    // when its place has no position
    const r = spot.getBoundingClientRect(), pin = !!spot.offsetParent && r.top < topH() + 12;
    if (pin !== bar.classList.contains('stuck')) {
      bar.classList.toggle('stuck', pin);
      spot.style.height = pin ? bar.offsetHeight + 'px' : '';
    }
    if (pin) { bar.style.left = r.left + 'px'; bar.style.width = r.width + 'px'; } else { bar.style.left = bar.style.width = ''; }
  };
  document.addEventListener('scroll', update, true);
  addEventListener('resize', update);
  // opening or shutting the panel (a class on the box round it) places it afresh
  const box = bar.closest('.withside'); if (box) new MutationObserver(update).observe(box, { attributes: true, attributeFilter: ['class'] });
  update();
}

// The coverage charts: the foundations, then the capabilities, each under its name
const TECH_GROUPS = [['foundations', 'Foundations'], ['capabilities', 'Capabilities']];
const covRows = html => TECH_GROUPS.map(([g, name]) => {
  const rows = Object.values(CFG.tech.technologies).map((t, i) => (t.group || 'capabilities') === g ? html[i] : '').filter(Boolean);
  return rows.length ? `<p class="prov-sub">${name}</p><div class="covrows">${rows.join('')}</div>` : '';
}).join('');

function charts() {
  const langs = LANGS.filter(inView), N = langs.length;
  const techs = Object.entries(CFG.tech.technologies);
  // tooltips name languages by speakers, up to 12, so they stay readable with thousands of languages
  const names = ls => {  // the 12 most spoken, picked in one pass rather than sorting the whole list
    let top = ls;
    if (ls.length > 12) { top = []; for (const l of ls) { const s = l.speakers || 0;
      if (top.length < 12 || s > (top[11].speakers || 0)) { let k = top.length; while (k && (top[k - 1].speakers || 0) < s) k--; top.splice(k, 0, l); if (top.length > 12) top.pop(); } } }
    return (top.map(l => esc(l.name)).join(', ') || '—') + (ls.length > 12 ? ` and ${(ls.length - 12).toLocaleString()} more` : ''); };

  // 1. Coverage now (for one provider: its own services only)
  const P = provider !== 'All', pn = P ? PROV_ALL[provider] : '';
  const LV = P ? (provider === 'open' ? OPEN_PLEVELS : PLEVELS) : LEVELS;
  // the key for all providers and the key for one, in the same place, the one not in use hidden: the box is
  // the size of the larger, so choosing a provider moves nothing (tests/browser/smoke.js)
  const keySet = (L, on) => `<div class="lgset"${on ? '' : ' aria-hidden="true"'}>${L.map(([lv, lab]) => `<span><i class="sw" style="background:var(--ord-${lv})"></i>${esc(lab)}</span>`).join('')}</div>`;
  const legendOrd = keySet(LEVELS, !P) + keySet(P ? LV : PLEVELS, P);
  // every technology keeps its row; one the provider has no service for is greyed out
  const rows = techs.map(([k, t]) => [k, t, P ? mainIds(t, provider) : null]).map(([k, t, ids]) => {
    const off = P && !ids.length;
    if (off) return { k, t, off, by: Object.fromEntries(LV.map(([lv]) => [lv, []])),
      html: `<div class="lab off">${esc(t.short || t.label)}</div><div class="stack off"></div>` };
    const lvl = l => P ? provLevel(l, ids) : levelOf(l, k, t);
    const by = Object.fromEntries(LV.map(([lv]) => [lv, langs.filter(l => lvl(l) === lv)]));
    const label = P ? `${t.label} (${ids.map(id => SVC[id][0]).join(', ')})` : t.label;
    const segs = LV.filter(([lv]) => by[lv].length).map(([lv, lab]) => {
      const n = by[lv].length;
      return `<div class="seg ${lv}" tabindex="0" style="flex:${n}" data-tip="${esc(`<b>${esc(label)}: ${esc(lab)}</b><br>${n} of ${N}: ${names(by[lv])}`)}">${n / N >= 0.08 ? n : ''}</div>`;
    }).join('');
    return { k, t, by, label, html: `<div class="lab" title="${esc(label)}">${esc(t.short || t.label)}</div><div class="stack" role="img" aria-label="${esc(label)}: ${LV.map(([lv, lab]) => `${by[lv].length} ${lab.toLowerCase()}`).join(', ')}">${segs}</div>` };
  });
  // 1b. The same split weighted by speakers: how many people each technology reaches
  const spk = ls => ls.reduce((n, l) => n + (vSpk(l) || 0), 0), SP = spk(langs) || 1;
  const pctS = v => { const p = v / SP * 100; return p > 0 && p < 1 ? '<1%' : Math.round(p) + '%'; };
  const rowsS = rows.map(r => {
    if (r.off) return r.html;
    const segs = LV.filter(([lv]) => spk(r.by[lv])).map(([lv, lab]) => {
      const n = spk(r.by[lv]);
      return `<div class="seg ${lv}" tabindex="0" style="flex:${n}" data-tip="${esc(`<b>${esc(r.t.label)}: ${esc(lab)}</b><br>${people(n)} speakers (${pctS(n)}) in ${r.by[lv].length.toLocaleString()} ${r.by[lv].length === 1 ? 'language' : 'languages'}: ${names(r.by[lv])}`)}">${n / SP >= 0.08 ? people(n) : ''}</div>`;
    }).join('');
    return `<div class="lab" title="${esc(r.label)}">${esc(r.t.short || r.t.label)}</div><div class="stack" role="img" aria-label="${esc(r.t.label)}: ${LV.map(([lv, lab]) => `${people(spk(r.by[lv]))} speakers ${lab.toLowerCase()}`).join(', ')}">${segs}</div>`;
  });
  const tableS = `<div class="tablebox"><table><thead><tr><th>Technology</th>${LV.map(([, lab]) => `<th class="num">${esc(lab)}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(r => `<tr><td>${esc(r.t.label)}</td>${LV.map(([lv]) => r.off ? '<td class="num">–</td>' : `<td class="num">${people(spk(r.by[lv]))} <span class="pct">(${pctS(spk(r.by[lv]))})</span></td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  const table1 = `<div class="tablebox"><table><thead><tr><th>Technology</th>${LV.map(([, lab]) => `<th class="num">${esc(lab)}</th>`).join('')}</tr></thead>
    <tbody>${rows.map(r => `<tr><td>${esc(r.t.label)}</td>${LV.map(([lv]) => r.off ? '<td class="num">–</td>' : `<td class="num" title="${names(r.by[lv])}">${r.by[lv].length}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;

  // 1c. Quality: the languages each technology's label puts in each band (ltdi/quality.py: labels); for one
  // provider, its own main services' best measured figure, where it offers the language. Bars are drawn to
  // one scale, the longest row's count, so rows compare by count as well as by split
  const QL = [['good', 'Good'], ['fair', 'Fair'], ['low', 'Low'], ['none', 'Not measured']];
  const qBy = lab => { const by = Object.fromEntries(QL.map(([q]) => [q, []])); for (const l of langs) { const q = lab(l); if (by[q]) by[q].push(l); } return by; };  // not English's na
  const qN = by => QL.reduce((a, [q]) => a + by[q].length, 0);
  const qStack = (label, by, max) => {
    const n = qN(by), segs = QL.filter(([q]) => by[q].length).map(([q, lab]) => {
      const k = by[q].length;
      return `<div class="seg q${q}" tabindex="0" style="flex:${k}" data-tip="${esc(`<b>${esc(label)}: ${esc(lab)}</b><br>${k} of ${n}: ${names(by[q])}`)}">${k / max >= 0.06 ? k : ''}</div>`;
    }).join('');
    return `<div class="stack" role="img" aria-label="${esc(label)}: ${QL.map(([q, lab]) => `${by[q].length} ${lab.toLowerCase()}`).join(', ')}">${segs}${max > n ? `<div class="seg-pad" style="flex:${max - n}"></div>` : ''}</div>`;
  };
  const provLab = (t, p) => { const ids = mainIds(CFG.tech.technologies[t], p); return l => ids.some(id => offers(l, id)) ? (bestMeasured(l, ids) || { band: 'none' }).band : null; };
  const qRows = DATA.quality_order.map(k => {
    const t = CFG.tech.technologies[k], off = P && (k === 'llm' || !mainIds(t, provider).length);
    return { k, t, off, by: off ? null : qBy(P ? provLab(k, provider) : l => l.quality[k]) };
  });
  const qMax = Math.max(1, ...qRows.filter(r => !r.off).map(r => qN(r.by)));
  const qualityRows = qRows.map(r => r.off ? `<div class="lab off">${esc(r.t.short || r.t.label)}</div><div class="stack off"></div>`
    : `<div class="lab">${esc(r.t.short || r.t.label)}</div>${qStack(r.t.label, r.by, qMax)}`).join('');
  const qTable = (rs, head) => `<div class="tablebox"><table><thead><tr><th>${head}</th>${QL.map(([, lab]) => `<th class="num">${lab}</th>`).join('')}</tr></thead>
    <tbody>${rs.map(([name, by]) => `<tr><td>${esc(name)}</td>${QL.map(([q]) => `<td class="num">${by ? by[q].length : '–'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  // the same split for each provider with a measured service for the technology, alphabetically, open source
  // last; every technology's chart keeps as many rows as the longest, so switching moves nothing below it
  const QP_TECHS = ['mt', 'speech_input', 'ocr'];
  const measuredProvs = k => {
    const t = CFG.tech.technologies[k], has = p => mainIds(t, p).some(id => DATA.figures[id]);
    return [...Object.keys(PROV).filter(p => p !== 'open' && has(p)).sort((a, b) => PROV[a].localeCompare(PROV[b])), ...(has('open') ? ['open'] : [])];
  };
  const qpRowsMax = Math.max(...QP_TECHS.map(k => measuredProvs(k).length));
  const qpRows = measuredProvs(qProvTech).map(p => [p === 'open' ? 'Open source' : PROV[p], qBy(provLab(qProvTech, p))]);
  const qpMax = Math.max(1, ...qpRows.map(([, by]) => qN(by)));
  const qpChart = qpRows.map(([name, by]) => `<div class="lab">${esc(name)}</div>${qStack(`${CFG.tech.technologies[qProvTech].label}, ${name}`, by, qpMax)}`).join('')
    + '<div class="lab" aria-hidden="true"></div><div class="stack" aria-hidden="true"></div>'.repeat(qpRowsMax - qpRows.length);
  const qKey = `<div class="legend ord"><div class="lgset">${QL.map(([q, lab]) => `<span><i class="sw q${q}"></i>${lab}</span>`).join('')}</div></div>`;

  // 2. Over time: small multiples
  const H = HIST;
  // one string per series and language: '1', '0' or '.' (no data) for each period; a language not listed
  // has the series' usual one (H.base)
  const hstr = (key, code) => (H.values[key] || {})[code] ?? (H.base || {})[key] ?? '';
  const hv = (key, code, i) => { const c = hstr(key, code)[i]; return c === '1' ? 1 : c === '0' ? 0 : null; };
  let multiples = '<p class="note">No history collected yet.</p>', added = '';
  if (H) {
    const spkMode = histMode === 'speakers';
    const P = H.periods, W = 300, Ht = 150, L = spkMode ? 38 : 30, R = spkMode ? 44 : 34, T = 12, B = 26;
    const axisN = v => !v ? '0' : abbrev(v, () => 1).replace(/\.0(?=[A-Z])/, '');
    const series = Object.entries(H.series).filter(([key]) => provider === 'All' || SERIES_PROV[key] === provider);  // P is the periods here
    const wt = histMode === 'speakers' ? (l => vSpk(l) || 0) : (() => 1), fmtH = histMode === 'speakers' ? people : (v => v.toLocaleString());
    // each language's history string per series, read once: '1' supported, '0' not, '.' no record
    const HS = Object.fromEntries(series.map(([key]) => [key, langs.map(l => hstr(key, l.code))]));
    const VALS = Object.fromEntries(series.map(([key]) => {
      const tot = P.map(() => 0), seen = P.map(() => false);
      HS[key].forEach((str, j) => { for (let i = 0; i < str.length; i++) { const c = str[i]; if (c === '1') { tot[i] += wt(langs[j]); seen[i] = true; } else if (c === '0') seen[i] = true; } });
      return [key, tot.map((v, i) => seen[i] ? v : null)];
    }));
    // the languages each series gained at each period, against its previous recorded period
    const GAINED = Object.fromEntries(series.map(([key]) => {
      const avail = P.map((p, i) => i).filter(i => VALS[key][i] != null), out = {};
      avail.slice(1).forEach((i, k) => { const prev = avail[k]; out[i] = HS[key].flatMap((str, j) => str[i] === '1' && str[prev] !== '1' ? [langs[j]] : []); });
      return [key, out];
    }));
    // one scale for all panels, up to a round number just above the largest count, so they compare
    const top = Math.max(1, ...Object.values(VALS).flat().filter(v => v != null));
    const mag = 10 ** Math.floor(Math.log10(top)), YMAX0 = [1, 2, 2.5, 5, 10].map(m => m * mag).find(v => v >= top), YMAX = histMode === 'speakers' ? YMAX0 : Math.min(N, YMAX0);
    const x = i => L + i * (W - L - R) / (P.length - 1), y = v => T + (Ht - T - B) * (1 - v / Math.max(YMAX, 1));
    const yearTicks = P.map((p, i) => [p, i]).filter(([p]) => p.endsWith('-12') && ['2019', '2022', '2025'].includes(p.slice(0, 4)));
    multiples = series.map(([key, label]) => {
      const vals = VALS[key];
      const pts = vals.map((v, i) => v == null ? null : [x(i), y(v), v, i]).filter(Boolean);
      if (!pts.length) return '';
      const step = pts.map(([px, py], j) => j ? `H${px.toFixed(1)}V${py.toFixed(1)}` : `M${px.toFixed(1)},${py.toFixed(1)}`).join('');
      const area = `${step}V${y(0)}H${pts[0][0].toFixed(1)}Z`;
      const last = pts[pts.length - 1];
      const hits = pts.map(([px, , v, i], j) => {
        const prev = j ? vals[pts[j - 1][3]] : null;
        const gained = j ? GAINED[key][i] || [] : [];
        const when = (P[i].endsWith('-06') ? 'Mid ' : 'End ') + P[i].slice(0, 4);
        const tip = `<b>${when}</b><br>${histMode === 'speakers' ? `${people(v)} speakers` : `${v} of ${N} languages`}${gained.length ? `<br>New: ${names(gained)}` : ''}`;
        const w = (W - L - R) / (P.length - 1);
        return `<rect x="${(px - w / 2).toFixed(1)}" y="${T}" width="${w.toFixed(1)}" height="${Ht - T - B}" fill="transparent" tabindex="0" role="img" aria-label="${esc(tip.replace(/<br>/g, ', ').replace(/<[^>]+>/g, ''))}" data-tip="${esc(tip)}"/>`;
      }).join('');
      return `<div class="panel"><h4>${esc(label)}</h4><div class="now">${histMode === 'speakers' ? `${people(last[2])} speakers now` : `${last[2]} of ${N.toLocaleString()} languages now`}</div>
        <svg viewBox="0 0 ${W} ${Ht}" role="img" aria-label="${esc(label)}: ${pts.map(([, , v, i]) => `${P[i]} ${v}`).join(', ')}">
          <g class="grid">${[0, YMAX / 2, YMAX].map(v => `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${spkMode ? axisN(v) : v}</text>`).join('')}</g>
          <g class="axis">${yearTicks.map(([p, i]) => `<text x="${x(i)}" y="${Ht - 8}" text-anchor="middle">${p.slice(0, 4)}</text>`).join('')}</g>
          <path d="${area}" fill="var(--accent)" fill-opacity="0.12"/>
          <path d="${step}" fill="none" stroke="var(--accent)" stroke-width="2"/>
          <circle cx="${last[0]}" cy="${last[1]}" r="4.5" fill="var(--accent)" stroke="var(--surface)" stroke-width="2"/>
          <text x="${last[0] + 8}" y="${last[1] + 4}" fill="var(--ink)" font-size="12" font-weight="600">${spkMode ? axisN(last[2]) : last[2]}</text>
          ${hits}
        </svg></div>`;
    }).join('');
    // When languages were added: one row of bars per source, a bar for each half-year's additions
    const gains = series.map(([key, label]) => {
      const avail = P.map((p, i) => i).filter(i => VALS[key][i] != null);
      return [key, label, avail.slice(1).map(i => { const g = GAINED[key][i] || [];
        return [i, g, g.reduce((n, l) => n + wt(l), 0)]; })];
    }).filter(([, , gs]) => gs.some(g => g[1].length));  // sources that launched in one release add nothing later
    const gTop = Math.max(1, ...gains.flatMap(([, , gs]) => gs.map(g => g[2])));
    const AW = 720, AH = 64, AL = 8, AR = 8, AT = 16, AB = 4, bw = (AW - AL - AR) / P.length;
    const ax = i => AL + i * bw;
    added = gains.length ? `<div class="added">${gains.map(([key, label, gs]) => `<div class="added-row"><div class="added-lab">${esc(label)}</div>
      <svg viewBox="0 0 ${AW} ${AH}" role="img" aria-label="${esc(label)}: ${gs.filter(g => g[1].length).map(([i, g]) => `${P[i]} ${g.length}`).join(', ') || 'no additions'}">
        <line x1="${AL}" x2="${AW - AR}" y1="${AH - AB}" y2="${AH - AB}" stroke="var(--rule)"/>
        ${gs.map(([i, g, v]) => { const h = v ? Math.max(2, (AH - AT - AB) * v / gTop) : 0, when = (P[i].endsWith('-06') ? 'First half of ' : 'Second half of ') + P[i].slice(0, 4);
          return `${h ? `<rect x="${(ax(i) + 2).toFixed(1)}" y="${(AH - AB - h).toFixed(1)}" width="${(bw - 4).toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="var(--accent)"/>` : ''}${g.length && v / gTop > 0.06 ? `<text x="${(ax(i) + bw / 2).toFixed(1)}" y="${(AH - AB - h - 4).toFixed(1)}" text-anchor="middle" font-size="11" fill="var(--ink)">${histMode === 'speakers' ? people(v) : g.length}</text>` : ''}
            <rect x="${ax(i).toFixed(1)}" y="0" width="${bw.toFixed(1)}" height="${AH}" fill="transparent" tabindex="0" role="img" aria-label="${esc(`${when}: ${g.length ? `${g.length} ${g.length === 1 ? 'language' : 'languages'} added` : 'none added'}`)}" data-tip="${esc(`<b>${when}</b><br>${g.length ? `${g.length} ${g.length === 1 ? 'language' : 'languages'} added${histMode === 'speakers' ? ` (${people(v)} speakers)` : ''}: ${names(g)}` : 'None added'}`)}"/>`; }).join('')}
      </svg></div>`).join('')}
      <div class="added-row"><div></div><svg viewBox="0 0 ${AW} 16" aria-hidden="true">${P.map((p, i) => p.endsWith('-12') ? `<text x="${(ax(i)).toFixed(1)}" y="12" text-anchor="middle" font-size="11" fill="var(--muted)">${p.slice(0, 4)}</text>` : '').join('')}</svg></div></div>` : '';
    multiples = series.length ? `<div class="multiples">${multiples}</div>`
      : `<p class="note">No history collected yet for ${esc(provSvcs(provider, pn))}.</p>`;
  }
  const table2 = H ? `<div class="tablebox"><table><thead><tr><th>Kind of support</th>${H.periods.filter(p => p.endsWith('-12')).map(p => `<th class="num">${p.slice(0, 4)}</th>`).join('')}</tr></thead>
    <tbody>${Object.entries(H.series).filter(([k]) => provider === 'All' || SERIES_PROV[k] === provider).map(([k, lab]) => `<tr><td>${esc(lab)}</td>${H.periods.map((p, pi) => [p, pi]).filter(([p]) => p.endsWith('-12')).map(([, pi]) => { let n = 0, any = false;
      for (const l of langs) { const c = hstr(k, l.code)[pi]; if (c === '1') { n++; any = true; } else if (c === '0') any = true; }
      return `<td class="num">${any ? n : '—'}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div>` : '';

  // 3. LTDI by region: dot strip
  const regs = regionSel.size ? REGIONS.filter(r => regionSel.has(r)) : TOP_REGIONS;  // the five, or those chosen
  const sval = l => P ? provCoverage(l, provider, mainIds).share : l.ltdi;
  const SW = Math.max(340, Math.min(720, (window.innerWidth || 720) - 70)), lab = SW < 500 ? 92 : 120, top = 26, rowH = 58, x1 = 1.0;
  const x0 = P || LANGS.some(l => l.ltdi < 0.3) ? 0 : 0.3;  // start at 0 once any language scores that low
  const sx = v => lab + (Math.max(x0, v) - x0) / (x1 - x0) * (SW - lab - 30);
  const SH = top + regs.length * rowH + 24;
  // Each row's dots are a few shapes (crowded rows split in eight, so overlaps still darken where
  // languages cluster), and the dot under the pointer is found from STRIP (not one link per
  // dot, which would be thousands of elements, slow on phones and thousands of keyboard stops)
  STRIP = [];
  const stripRows = [];
  const tipOf = l => `<b>${esc(l.name)}</b><br>${P ? `${esc(pn)}: ${provCoverage(l, provider, mainIds).n} of ${provCoverage(l, provider, mainIds).of} services` : `LTDI ${l.ltdi.toFixed(3)} · rank ${rankLabel(l)}`}`;
  const strip = `<svg id="strip" viewBox="0 0 ${SW} ${SH}" role="img" aria-label="${esc(P ? `Share of ${provSvcs(provider, pn)} covering each language, by region` : 'LTDI of each language, by region')}: one dot per language; the table below lists each region's figures" style="width:100%;height:auto">
    <g class="grid">${(P ? [0, 0.25, 0.5, 0.75, 1.0] : x0 ? [0.4, 0.6, 0.8, 1.0] : [0, 0.2, 0.4, 0.6, 0.8, 1.0]).map(v => `<line x1="${sx(v)}" x2="${sx(v)}" y1="${top - 6}" y2="${SH - 22}"/><text x="${sx(v)}" y="${SH - 6}" text-anchor="middle">${P ? Math.round(v * 100) + '%' : v.toFixed(1)}</text>`).join('')}</g>
    ${regs.map((r, i) => {
      const ls = langs.filter(l => stripMode === 'home' ? l._hr.has(r) : l._rg.has(r)).sort((a, b) => sval(a) - sval(b)), cy = top + i * rowH + rowH / 2;
      if (!ls.length) return `<text x="0" y="${cy + 4}" fill="var(--ink)" font-size="13" font-weight="600">${esc(r)}</text>`;
      const lo = ls[0], hi = ls[ls.length - 1];
      // where several share the lowest (or highest) value, say how many rather than name one of them
      const nLo = ls.filter(l => sval(l) === sval(lo)).length, nHi = ls.filter(l => sval(l) === sval(hi)).length;
      const loName = nLo > 1 ? `${nLo.toLocaleString()} tied lowest` : lo.name, hiName = nHi > 1 ? `${nHi.toLocaleString()} tied highest` : hi.name;
      // nudge dots that would overlap above and below the row line
      // crowded rows (many languages) get small, translucent dots spread vertically instead
      const crowd = ls.length > 60;
      let prevX = -99, flip = 1;
      const dots = ls.map((l, k) => { const x = sx(sval(l)); let dy = 0;
        if (crowd) dy = ((k * 7919) % 17 - 8) * 1.2;
        else if (x - prevX < 13) { dy = 6 * flip; flip = -flip; } else flip = 1;
        prevX = x; return { l, x, y: cy + dy }; });
      const rad = crowd ? 3 : 6.5;
      dots.forEach(d => STRIP.push({ x: d.x, y: d.y, r: rad, l: d.l, tip: () => tipOf(d.l) }));
      // the mean, and the mean weighted by speakers: the score of the average speaker's language
      // (speakers in the countries chosen, as elsewhere on the page)
      const mean = ls.reduce((n, l) => n + sval(l), 0) / ls.length, spk = ls.reduce((n, l) => n + (vSpk(l) || 0), 0);
      const wmean = spk ? ls.reduce((n, l) => n + (vSpk(l) || 0) * sval(l), 0) / spk : null;
      stripRows.push([r, ls.length, mean, wmean, hiName, loName]);
      return `<text x="0" y="${cy + 4}" fill="var(--ink)" font-size="13" font-weight="600">${esc(r)}</text>
        ${[...Array(crowd ? 8 : 1).keys()].map(g => `<path d="${dots.filter((d, k) => !crowd || k % 8 === g).map(d => `M${(d.x - rad).toFixed(1)},${d.y}a${rad},${rad} 0 1,0 ${2 * rad},0a${rad},${rad} 0 1,0 ${-2 * rad},0`).join('')}" fill="var(--accent)" fill-opacity="${crowd ? 0.45 : 0.85}" stroke="var(--surface)" stroke-width="${crowd ? 0 : 2}"/>`).join('')}
        <text x="${sx(sval(lo))}" y="${cy + 24}" text-anchor="middle" fill="var(--muted)" font-size="11">${esc(loName)}</text>
        ${ls.length > 1 ? `<text x="${Math.min(sx(sval(hi)), SW - 4)}" y="${cy - 14}" text-anchor="${sx(sval(hi)) > SW - 40 ? 'end' : 'middle'}" fill="var(--muted)" font-size="11">${esc(hiName)}</text>` : ''}`;
    }).join('')}
    <circle id="strip-hit" r="7" fill="none" stroke="var(--ink)" stroke-width="2" visibility="hidden" pointer-events="none"/>
  </svg>`;
  const fmtS = v => v == null ? '—' : P ? Math.round(v * 100) + '%' : v.toFixed(3);
  const stripTable = `<div class="tablebox"><table><thead><tr><th>Region</th><th class="num">Languages</th><th class="num">Mean ${P ? 'share' : 'LTDI'}</th><th class="num">Speaker-weighted mean</th><th>Highest</th><th>Lowest</th></tr></thead><tbody>${stripRows.map(([r, n, mean, wmean, hi, lo]) =>
    `<tr><td>${esc(r)}</td><td class="num">${n.toLocaleString()}</td><td class="num">${fmtS(mean)}</td><td class="num">${fmtS(wmean)}</td><td>${esc(hi)}</td><td>${esc(lo)}</td></tr>`).join('')}</tbody></table></div>`;

  $('#view').innerHTML = `<div class="controls">${filterBar('c')}${providerSelect('cpsel')}<span class="note" style="margin:0">${N.toLocaleString()} languages</span>
      <button type="button" class="reset" id="cresetf"${!anyFilter() && !P ? ' hidden' : ''}>Reset filters</button></div>
    <section class="chart">
      <h3>Languages reached by each technology</h3>
      <div class="legend ord">${legendOrd}</div>
      ${covRows(rows.map(r => r.html), 'n')}

      <details class="tbl"><summary>Show as a table</summary>${table1}</details>
    </section>
    <section class="chart">
      <h3>Speakers reached by each technology</h3>
      <div class="legend ord">${legendOrd}</div>
      ${covRows(rowsS, 's')}
      <details class="tbl"><summary>Show as a table</summary>${tableS}</details>
    </section>
    <section class="chart">
      <h3>Languages by quality</h3>
      ${qKey}
      <div class="covrows">${qualityRows}</div>
      <details class="tbl"><summary>Show as a table</summary>${qTable(qRows.map(r => [r.t.label, r.by]), 'Technology')}</details>
    </section>
    <section class="chart">
      <div class="plan-tablehead"><h3>Languages by quality, for each provider</h3><span class="chips" role="group" aria-label="Technology">${QP_TECHS.map(k => `<button type="button" class="chip" data-qp="${k}" aria-pressed="${qProvTech === k}">${esc(CFG.tech.technologies[k].short || CFG.tech.technologies[k].label)}</button>`).join('')}</span></div>
      ${qKey}
      <div class="covrows">${qpChart}</div>
      <details class="tbl"><summary>Show as a table</summary>${qTable(qpRows, 'Provider')}</details>
    </section>
    <section class="chart">
      <div class="plan-tablehead"><h3>${P ? 'Provider coverage by region' : 'Scores by region'}</h3><span class="chips" role="group" aria-label="Which languages">${[['all', 'Spoken in region'], ['home', 'From the region']].map(([k, lab]) => `<button type="button" class="chip" data-sm="${k}" aria-pressed="${stripMode === k}">${lab}</button>`).join('')}</span></div>
      ${strip}
      <details class="tbl"><summary>Show as a table</summary>${stripTable}</details>
    </section>
    ${P && !Object.keys(H ? H.series : {}).some(k => SERIES_PROV[k] === provider) ? '' : `<section class="chart">
      <div class="plan-tablehead"><h3>Support growth since 2019</h3><span class="chips" role="group" aria-label="Count">${[['langs', 'Languages'], ['speakers', 'Speakers']].map(([k, lab]) => `<button type="button" class="chip" data-hm="${k}" aria-pressed="${histMode === k}">${lab}</button>`).join('')}</span></div>
      ${multiples}
      <details class="tbl"><summary>Show as a table</summary>${table2}</details>
    </section>
    ${added ? `<section class="chart">
      <h3>When languages were added</h3>
      ${added}
    </section>` : ''}`}`;
  bindTips($('#view'));
  bindStrip();
  // keep the page where it is when a filter redraws the charts below
  const keep = f => e => { const y = scrollY; f(e.target.value); charts(); scrollTo(0, y); };
  wireFilters('c', charts);
  $('#cpsel').onchange = keep(v => { provider = v; });
  $('#view').querySelectorAll('[data-sm]').forEach(b => b.onclick = () => { const y = scrollY; stripMode = b.dataset.sm; charts(); scrollTo(0, y); });
  $('#view').querySelectorAll('[data-qp]').forEach(b => b.onclick = () => { const y = scrollY; qProvTech = b.dataset.qp; charts(); scrollTo(0, y); });
  $('#view').querySelectorAll('[data-hm]').forEach(b => b.onclick = () => { const y = scrollY; histMode = b.dataset.hm; charts(); scrollTo(0, y); });
  $('#cresetf').onclick = () => { const y = scrollY; clearFilters(); provider = 'All'; charts(); scrollTo(0, y); };
}

// ---------------------------------------------------------------- map
// The map has the region, country and tier filters; the search box finds a language on it
function mapPage() {
  if (!GEO && window.LTDI_MAP_URL) {  // the map's file is still on its way: draw the page when it arrives
    $('#view').innerHTML = '<div id="mapwait" class="muted" role="status" style="min-height:70vh">Loading map\u2026</div>';
    loadGeo();
    return;
  }
  const N = LANGS.filter(inMapView).length;
  $('#view').innerHTML = `<div class="controls">${filterBar('m')}${providerSelect('mpsel')}<span class="note" style="margin:0">${N.toLocaleString()} languages</span>
      <button type="button" class="reset" id="mresetf"${!anyFilter() && provider === 'All' && !mapFocus ? ' hidden' : ''}>Reset filters</button></div>
    ${mapSection()}`;
  // on the totals line under the bar, at its end
  $('#totmore').innerHTML = `<label class="switch keysw"><input type="checkbox" role="switch" id="mmajors"${mapMajors ? ' checked' : ''}><span class="track" aria-hidden="true"></span>Show English, French, Spanish, Portuguese and Arabic</label>`;
  bindTips($('#view'));
  bindMap();
  wireFilters('m', k => { if (k === 'reg' || k === 'ctry') mapView = null; mapPage(); });
  $('#mpsel').onchange = e => { provider = e.target.value; const y = scrollY; mapPage(); scrollTo(0, y); };
  $('#mresetf').onclick = () => { const y = scrollY; clearFilters(); provider = 'All'; mapFocus = null; mapView = null; mapPage(); scrollTo(0, y); };
  $('#mmajors').onchange = e => { mapMajors = e.target.checked; const y = scrollY; mapPage(); scrollTo(0, y); };
  // a language found on the map (with the search box, or from a language page's small map) stays in the box
  const F = mapFocus && BY[mapFocus];
  navBox('map', 'Search for languages, technologies and more', F ? `${F.name} (${F.code})` : '');
}
// for other modules, which can read these bindings but not assign them
function setMapFocus(v) { mapFocus = v; }
function setMapFocusFresh(v) { mapFocusFresh = v; }
function setMapView(v) { mapView = v; }
function setProvider(v) { provider = v; }
// ---------------------------------------------------------------- about
// What's tracked, the rule for including a service, and what's known to be missing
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
    <p>LTDI currently tracks ${by('consumer').length + by('regional').length} commercial services from ${companies.length} providers (${companies.map(p => esc(PROV_ALL[p] || p)).join(', ')}), ${by('open').length} open models and tools, and ${by('measured').length} published LLM benchmarks. The full list is in <a href="${REPO_URL}/blob/main/config/services.csv" target="_blank" rel="noopener">config/services.csv</a>.</p>
    <p>To be included, a product or open tool needs an official, verifiable language list (or published per-language benchmark results). Because coverage is taken from published lists, a language isn't counted unless the provider actually lists it, even if the product handles it informally. Regional providers (${regional.map(p => esc(PROV_ALL[p] || p)).join(', ')}) are grouped together as one extra service for the languages they cover, so languages outside those regions aren't penalised.</p>
    <p>Several major products are left out because they don't publish a language list, including Samsung Keyboard, Gemma 4 and DeepSeek. They are listed on <a href="#providers">For providers</a>. If I've missed an official list, please send a link via <a href="#feedback">Feedback</a>.</p>`;
}
// How much ranks depend on the method's working choices (ltdi.sensitivity)
function stabilitySection() {
  const S = DATA.sensitivity;
  if (!S) return '';
  return `<h3>How stable the ranks are</h3>
    <p>The indicator weights, data targets and floor are all modelling choices. To see how much the rankings depend on them, I re-scored every language ${S.draws.toLocaleString()} times with random perturbations: varying each weight between 0.5× and 1.5× its default, each data target up to 10× higher or lower, and the floor between 0.025 and 0.075. The table below shows how far ranks move across 90% of those runs.</p>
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
    <p>LTDI lines up well with two earlier classifications of digital language resources, with median LTDI scores rising across their categories. Some disagreement is expected because each study used different sources at different times.</p>
    <h4>Joshi et al. (2020), resource classes</h4>
    <p class="note"><a href="${esc(J.source)}" target="_blank" rel="noopener">The State and Fate of Linguistic Diversity and Inclusion in the NLP World</a>: six classes based on labelled and unlabelled data. Covers ${J.n.toLocaleString()} ranked languages (rank correlation: ${J.spearman.toFixed(2)}).</p>
    ${table(J, 'Class')}${dis(J, o => `class ${o}`)}
    <h4>Simons, Thomas and White (2022), Digital Language Support</h4>
    <p class="note"><a href="${esc(D.paper)}" target="_blank" rel="noopener">Assessing Digital Language Support on a Global Scale</a>: five levels from 143 tools (${esc(D.as_of)}). Only a 10% sample is public (<a href="${esc(D.source)}" target="_blank" rel="noopener">sil-ai/dls-results</a>), matching ${D.n.toLocaleString()} ranked languages (rank correlation: ${D.spearman.toFixed(2)} by score, ${D.spearman_level.toFixed(2)} by level).</p>
    ${table(D, 'Level')}${dis(D, o => o)}
    ${B ? `<h4>All three compared</h4>
    <p>Across the ${B.n} languages covered by all three studies, LTDI correlates more closely with each of them than they correlate with each other (Spearman rank correlation, where 1.0 means identical rankings):</p>
    <div class="tablebox vpair"><table class="covtab"><thead><tr><th>Measure</th><th>Compared with</th><th class="num">Correlation</th></tr></thead>
    <tbody>${pair('Joshi et al.', 'Digital Language Support', B.joshi_dls)}${pair('LTDI', 'Joshi et al.', B.ltdi_joshi)}${pair('LTDI', 'Digital Language Support', B.ltdi_dls)}</tbody></table></div>` : ''}`;
}
// How a service's languages are counted, said wherever a count appears (About, Charts, For providers)
const COUNTING_NOTE = "Counts are based on distinct languages in each provider's published list, linked from every language page. Many providers list regional locales, scripts or sub-varieties as separate entries; LTDI counts each language once, so the totals here are often lower than a company's headline figure.";
const CORRECTIONS_EMAIL = 'corrections@langtechindex.org';
const SUPPORT_EMAIL = 'support@langtechindex.org';
const INDEPENDENCE = "LTDI is an independent project by Sandy Ritchie, a linguist and researcher formerly at Google and Google DeepMind. It receives no funding from and has no affiliation with any organisation tracked here, and applies the same rules to every provider.";
// Services listed by provider, alphabetically (open source and benchmarks last), then by name
const provRank = p => { const i = PROV_ORDER.indexOf(p); return i < 0 ? PROV_ORDER.length : i; };
const svcSort = (a, b) => provRank(a[1]) - provRank(b[1]) || a[0].localeCompare(b[0]);
// For providers: how a company's numbers are made, which companies count, and how to correct them
function providersPage() {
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
    <p class="lede">How language support is counted for each product, which services are included, and how to send updates or corrections.</p>
    <h3>How a product's languages are counted</h3>
    <p>${COUNTING_NOTE}</p>
    <p>Collectors pull directly from providers' public documentation where possible, and pages without machine-readable lists are checked by hand. Every language profile links to the exact source URL and retrieval date. Country-only lists (such as Siri's) are mapped to each country's main language. Speech locales map to the local variety (for example, ar-EG counts for Egyptian Arabic), while country text-to-speech voices count for both the local variety and the standard language.</p>
    <p>Only documented support is counted. When a product doesn't publish its own list, LTDI uses the closest official source: Android system translations from AOSP, Meta AI's languages from the Llama 4 model card, and Gemini Live's from the Gemini Live API.</p>
    <h3>Quality</h3>
    <p>LTDI runs its own evaluations on public test sets for translation, speech-to-text, text recognition and language identification. All results are published on the <a href="#quality">Quality</a> tab, and <a href="#method">How it works</a> explains how they set quality labels and adjust technology scores.</p>
    <p>Independent evaluations from the last ${numWord(DATA.config.dimensions.tech.quality_max_age)} years scale a service's credit from 50% (for poor accuracy) to 100% (for good accuracy). Self-reported figures are shown on language pages for reference without changing scores, and results older than ${numWord(DATA.config.dimensions.tech.quality_max_age)} years are dropped.</p>
    <p>For language models, LTDI tracks whatever official list each provider publishes, whether that is app interface languages or model languages (noted in the table below). Because app-setting lists (ChatGPT, Claude, Grok) don't reflect every language a model can actually use, unlisted languages are left blank on their profiles instead of marked as missing.</p>
    <h3>Which providers count, and how</h3>
    <p>A commercial service counts as worldwide if it is available globally and publishes a language list. If I've missed one, please get in touch.</p>
    <p>A language counts as widely available for a technology when at least half of tracked worldwide services support it, or at least ${numWord(DATA.config.dimensions.tech.full_min)} of them (so adding new services doesn't move the bar). Regional providers count together as one extra service for the languages they offer. Open models carry less weight and never count as worldwide services.</p>
    <p>A widely available language counts as well served if its best measured service isn't rated Low and its LTDI score is at least ${DATA.config.dimensions.tech.served_min}. Below that score, it also needs substantial open data (1,000 hours of transcribed speech, a million sentence pairs or a billion words of web text). Everything else is classed as underrepresented for that technology.</p>
    <div class="tablebox"><table class="covtab provtab"><thead><tr><th>Technology</th><th>Service</th><th>Counted as</th><th class="num">Languages</th><th class="num">List entries</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="note">Counts are among the ${(DATA.coverage || {}).n?.toLocaleString() || ''} ranked languages. List entries appear where known.</p>
    <h3>Products not tracked</h3>
    <p>These products don't publish a language list, so LTDI can't include them yet. Once a provider publishes an official list, I'll add it.</p>
    <div class="tablebox"><table class="covtab provtab"><thead><tr><th>Technology</th><th>Product</th><th>What the provider says</th></tr></thead><tbody>${
      UNLISTED.map(([tk, name, prov, says, url]) => `<tr><td>${esc(T[tk].label)}</td><td>${esc(name)}${name.includes(prov) ? '' : ` <span class="muted">${esc(prov)}</span>`}</td><td>${url ? `<a href="${url}" target="_blank" rel="noopener">${esc(says)}</a>` : esc(says)}</td></tr>`).join('')}</tbody></table></div>
    <h3>Sending corrections or updates</h3>
    <p>To flag an error or report newly added languages, email <span class="email">${CORRECTIONS_EMAIL}</span> or <a href="${REPO_URL}/issues/new/choose" target="_blank" rel="noopener">open an issue on GitHub</a> with a link to the official public page (documentation, help centre or release notes). Spreadsheets or data files are fine too, as long as they match a public source. Verified changes go into the next build and are logged with their sources in the repository history.</p>
    <h3>What helps most</h3>
    <ul>
      <li>Publish a complete, machine-readable language list for each product using BCP-47 tags (like sw or ar-EG) and explicit variety names ("Egyptian Arabic" instead of "Arabic (Egypt)").</li>
      <li>Be clear about what a list covers: model capabilities, UI translations, or both.</li>
      <li>Publish per-language results on public benchmarks like FLEURS or FLORES+. Only independent evaluations affect scores, though self-reported numbers are still useful to show on language pages.</li>
      <li>Use the Opportunities tab (filtered by your provider) to see where your products have gaps and which open datasets already exist for those languages.</li>
      <li>Release open speech, text and evaluation datasets where you can. They directly improve a language's data score and make it easier for everyone else to build for it.</li>
    </ul>
    <h3>Who makes the Index</h3>
    <p>${INDEPENDENCE} All code, sourced values and past editions are open on <a href="${REPO_URL}" target="_blank" rel="noopener">GitHub</a>.</p>
  </article>`;
}
// What the Index is for, how far each source reaches, and the limits of the data, sources and views
const REPO_URL = 'https://github.com/sandyfritchie/ltdi';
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
      ['Floor', `The minimum of ${floor} each dimension is given, so a language with no data, for example, doesn't score zero overall. Ranks use the unfloored values.`],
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
      ['Works in tests, not listed', 'No provider lists the language, but a commercial model scores 90% or more in it on Global PIQA, an independent test. Used for language models only.'],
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
      ['Token cost', 'How many tokens (the pieces of words LLMs read and write) a text in the language takes, as a multiple of the same text in English. It is the median across the tokenisers of several open models (GPT-OSS, Qwen3, DeepSeek-V3, Mistral NeMo, and Phi-4 and OLMo 2, which share one), counted on FLORES+, or on the UDHR where a language isn\'t in FLORES+. A higher number means requests cost more, fit less into a model\'s context and take longer to generate. Shown on the LLMs tile but not scored.'],
      ['Translation', 'Automatic translation between the language and others, by commercial services such as Google Translate and DeepL or open models such as NLLB-200.'],
      ['Unicode', 'The standard that gives every character of the world\'s writing systems a number, so text can be stored and shown on any device. Reported but not scored, since nearly every documented script is encoded.'],
      ['Voice assistants', 'A spoken assistant, such as Siri, Alexa, Bixby, or the voice modes of ChatGPT, Claude, Copilot and Gemini. Scored at half weight, since it mostly combines speech-to-text, text-to-speech and LLMs.'],
    ]],
    ['Services and providers', [
      ['Benchmark', 'A public test set for measuring how well technology works in a language, such as FLORES+ for translation or FLEURS for speech-to-text. A language\'s data score counts how many benchmarks include it.'],
      ['Depth', 'How much of a service a language gets, such as the number of voice types or features, where the provider publishes it. It weights that service\'s credit.'],
      ['Independent evaluation', `A measurement of a service\'s accuracy by someone other than its provider, including LTDI\'s own evaluations. Those from the last ${yrs} years scale the service\'s credit from 50% (poor) to 100% (good); unmeasured services keep full credit.`],
      ['Open model', 'A model whose weights are published for anyone to download and run, such as Whisper or NLLB-200. Open models count for less than commercial services, and some licences forbid commercial use.'],
      ['Open source', 'On menus and tiles, the open models and tools tracked, grouped together as if they were one provider, whoever made them.'],
      ['Provider', 'A company or organisation whose services are tracked.'],
      ['Regional provider', 'A company serving some regions only, such as Yandex, Baidu, Sarvam AI or Lelapa AI. Regional providers count together as one extra service, only for the languages they offer.'],
      ['Self-reported results', 'Accuracy figures a provider publishes for its own service. Shown on language pages for reference, but not scored.'],
      ['Service', 'A product or model offering a technology, such as Google Translate or Whisper.'],
      ['Worldwide service', 'A commercial service sold worldwide with a published language list.'],
    ]],
    ['Languages', [
      ['Autonym', 'A language\'s name for itself, such as Yorùbá or Deutsch.'],
      ['BCP 47 tag', 'The standard code for a language on computers and the web, built from a language code and optionally a script and country, such as pnb-Arab-PK (Western Punjabi in Arabic script, as used in Pakistan). Its parts are listed in the IANA subtag registry.'],
      ['Endangerment', 'How threatened a language is, on UNESCO\'s levels: not endangered, vulnerable, definitely, severely or critically endangered, and extinct; revitalising marks languages being brought back into use. From LinguaMeta, or Glottolog\'s Agglomerated Endangerment Status (AES) where LinguaMeta has none.'],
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
      ['Quality label', 'Good, Fair or Low, taken from the best measured commercial service for a technology in the language (for language models, the best open-weight model\u2019s translation into English), or Not measured if none has been tested. The thresholds are in <a href="#method">How it works</a>.'],
      ['CER (character error rate)', 'The share of characters a speech-to-text or text recognition system gets wrong; lower is better. Used for text recognition, and for speech-to-text in languages written without spaces between words.'],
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
function glossaryPage() {
  $('#view').innerHTML = `<article class="about gloss">
    <h2>Glossary</h2>
    ${glossaryTerms().map(([h, ts, ordered]) => `<h3>${esc(h)}</h3>
    <dl>${(ordered ? ts : ts.slice().sort((a, b) => a[0].localeCompare(b[0], 'en', { sensitivity: 'base' }))).map(([t, d]) => `<dt id="${gslug(t)}">${esc(t)}</dt><dd>${d}</dd>`).join('')}</dl>`).join('')}
  </article>`;
}

function downloadPage() {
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
    <p class="lede">Every recorded value in the Index as plain tables: service support, open datasets and where to find them, and all language facts, each with its source and retrieval date.</p>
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
    <h3>Notes on the tables</h3>
    <ul>
      <li>No row in <span class="code">service_languages</span> means the service doesn't list the language; no row in <span class="code">dataset_languages</span> means no data was found. Uncollected values are listed in <span class="code">not_collected</span>.</li>
      <li><span class="code">how_counted</span> records how each amount was obtained: <span class="code">measured</span> across all files, <span class="code">sampled</span> and scaled up, <span class="code">published</span> by the source, <span class="code">listing</span> from catalogue text, or <span class="code">counted</span> from source files.</li>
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
  const when = Q.runs.length ? (Q.runs[0] === Q.runs[1] ? `on ${day(Q.runs[0])}` : `between ${day(Q.runs[0])} and ${day(Q.runs[1])}`) : '';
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
    <p>Alongside tracking language lists, LTDI runs evaluations on public benchmarks: ${Q.services} commercial and open services across ${Q.languages.toLocaleString()} languages (${Q.results.toLocaleString()} results, run ${when}). Translation is tested on FLORES+ (falling back to BOUQuET, NTREX-128 or SALT-31 for languages missing from FLORES+); speech-to-text on FLEURS read speech; text recognition on FLORES+ and BOUQuET sentences; and language identification on FLORES+, BOUQuET and SALT-31. Every score, along with its test set, 95% margin of error and run date, is on the <a href="#quality">Quality</a> tab and in the <a href="#download">database</a>.</p>
    <p>On each language page, a technology gets the quality label of its best measured commercial service (Good, Fair or Low using the thresholds below, or Not measured if none of the listed services has been tested). For language models, the label comes from the best open-weight model's translation into English on Meta's BOUQuET benchmark, because commercial LLMs don't have per-language results there; Global PIQA scores from its authors are shown alongside it. Where no provider lists a language but a commercial model scores 90% or more on Global PIQA, language models are marked “Works in tests, not listed”; the score stays the same. Published benchmark results include their year because models go out of date quickly. English has no quality label for translation or language models, since both are measured by translating into English.</p>
    <div class="tablebox"><table class="covtab"><thead><tr><th>Technology</th><th>Measure</th><th>Good</th><th>Fair</th><th>Low</th></tr></thead><tbody>${rows}</tbody></table></div>
    ${scoped ? `<p class="muted small">${scoped}</p>` : ''}
    <p>When a service has been measured, its score scales its contribution to the language's technology score: 100% at or above the Good threshold, 75% at the Low threshold, and 50% for results as far below Low as Good is above it, or lower (scaled linearly in between). Unmeasured services still receive full credit. If a technology's best measured service is rated Low, that language isn't counted as well served for that technology. For speech-to-text, FLEURS sets the label; everyday-speech scores from GigaSpeechBench are used only for the Arabic and Chinese varieties absent from FLEURS.</p>
    <p>Some FLEURS reference sentences in non-Latin scripts include a foreign name's original spelling in brackets, such as 埃尔多安(Recep Tayyip Erdoğan). Speakers read the name, not the bracketed gloss, so an accurate transcription would otherwise be penalised for every character inside the brackets. I strip these glosses from the reference before scoring (and from the transcript if a speaker did read one aloud). This mainly affects Mandarin, Korean, Khmer and Lao. In Latin-script languages bracketed text is left in, since speakers may read it.</p>`;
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
    <p class="lede">The Language Technology Development Index tracks technology support and open data across ${LANGS.length.toLocaleString()} living languages. Edition ${esc(DATA.edition)} (methodology ${esc(DATA.config.meta.methodology_version)}) scores each language from 0 to 1 on both dimensions and assigns it to a tier.</p>
    <p>Technical terms used across the site are defined in the <a href="#glossary">Glossary</a>.</p>
    <h3>Why this exists</h3>
    <p>Most benchmarks and product lists only look at the hundred or so languages that commercial tools already support. LTDI maps all of them, putting commercial services, open models and quality evaluations alongside the open datasets available to build more. Combining that with speaker counts, geography and internet access makes it easier to see where large populations are still left out.</p>
    <p>Where tools or datasets are missing, the Opportunities and Plan pages point to the open data, models and benchmarks a team can start from. Every number links back to its source, all code and data are public on <a href="${REPO_URL}" target="_blank" rel="noopener">GitHub</a>, and where historical records exist, the Charts tab tracks how support has grown since 2019.</p>
    <h3>Scope and approach</h3>
    <p>LTDI covers languages spoken and written today, including constructed and classical languages still in active use (such as Esperanto, Latin and Sanskrit). Extinct languages keep their pages for reference, though they aren't ranked. Sign languages aren't included yet: the tools and datasets tracked here are built around speech and text, and sign language technology needs measures of its own.</p>
    <p>A low score only reflects what the tracked services and repositories contain. Some communities have no interest in outside technology for their language, prefer to build tools themselves, or restrict access to recordings and texts (especially sacred or ceremonial material). The Opportunities pages show where tracked tools are absent; they aren't a recommendation to build anything without the people who speak the language.</p>
    <p>Work on any language should be led by its speakers or done in partnership with them, following the <a href="https://doi.org/10.5334/dsj-2020-043" target="_blank" rel="noopener">CARE Principles for Indigenous Data Governance</a> (collective benefit, authority to control, responsibility and ethics) where they apply. LTDI only counts openly licensed or published data, and an open licence doesn't override community wishes. Language pages also link to PanLex wordlists; if a community would prefer its list removed, email <span class="email">${CORRECTIONS_EMAIL}</span> and I'll take it down.</p>
    <h3>Independence and accuracy</h3>
    <p>${INDEPENDENCE} Because the Index relies on public product lists and open repositories, there will be gaps and errors. Plenty of real language work happens inside communities, universities or local projects that never shows up in global catalogues. Treat the scores as a starting point and follow the source links on each page for full detail.</p>
    <h3>Corrections and feedback</h3>
    <p>If you spot an error, an out-of-date product listing or a missing source, email <span class="email">${CORRECTIONS_EMAIL}</span> or <a href="${REPO_URL}/issues/new/choose" target="_blank" rel="noopener">open an issue on GitHub</a>. A link to an official source is the quickest way to get something updated, and verified changes go into the next build with citations. Providers can see how counts work on <a href="#providers">For providers</a>. For anything else, email <span class="email">${SUPPORT_EMAIL}</span>.</p>
    ${PATHS && window.goatcounter ? `<h3>Privacy</h3>
    <p>Visits are counted with <a href="https://www.goatcounter.com" target="_blank" rel="noopener">GoatCounter</a>, which sets no cookies and collects no personal data (only page path, referrer, browser, screen size and approximate country).</p>` : ''}`,
    method: `    <h2>How it works</h2>
    <h3>Scoring</h3>
    <p>Each language is scored on two dimensions: data and technology. Within each dimension, indicators are scaled from 0 to 1 (most of them logarithmically, so the first thousand sentences count far more than the millionth) and averaged. The overall LTDI score is their geometric mean, √(data × technology), following the UN Human Development Index. Using a geometric mean penalises imbalance: a language with plenty of text data but no keyboard or tools still gets a low overall score.</p>
    <p>For each technology, a language's score depends on how many commercial services support it, capped at five (once five services cover a language, users have real choice and it gets full credit). End-user apps and devices count as 1, while developer APIs count as 0.5 because people can't use them directly; a company's API list counts as an app when its own consumer products rely on it. Services are weighted by feature depth (such as voice types or capabilities) and discounted where quality measurements show poor accuracy. Because the score counts services instead of taking a share of those tracked, adding a new provider to the Index doesn't push existing languages down. The only exceptions are keyboards, interface languages and OCR, where fewer than five major apps exist to track, so the cap is the number of tracked apps and a new app raises the bar. Open models count only when no commercial service covers the language.</p>
    <p>Technologies fall into two groups: foundations (keyboards, interface language, locale data, language identification, and Unicode and fonts), which other tools depend on, and capabilities (language models, translation, speech-to-text, text-to-speech, voice assistants, spelling and grammar, and OCR). On language pages, each group gets a summary label from its weighted mean: Strong (0.75+), Fair (0.50+), Limited (0.25+) and Very limited (below 0.25).</p>
    <p>Three technologies carry half weight: locale data (CLDR dates, numbers and names, or SIL's SLDR at half of CLDR basic when CLDR has no entry), voice assistants (which mostly bundle speech-to-text, text-to-speech and LLMs that are already scored), and language identification. Language ID gets full credit as soon as any tracked tool (open or commercial) covers the language, since the practical question is whether its text can be detected at all. Unicode encoding and Noto font support carry half weight in the Foundations summary label once a language has at least one other foundation, though they don't enter the technology score itself because nearly every documented script is already in Unicode.</p>
    <p>Both dimensions have a floor of ${DATA.config.meta.floor} so a zero in one dimension doesn't wipe out the overall score. Rankings use the unfloored scores, so any language with recorded data or technology still ranks above one with none. Where the floor applies, language pages also show the unfloored score.</p>
    <p>The top three tiers use fixed score cut-offs: ${DATA.config.tiers.cutoffs.map(([, t, c]) => `${t} from ${c}`).join(', ')}. Below Medium, tiny score differences mean little, so the remaining tiers describe what kind of support is recorded: ${DATA.config.tiers.stages.map(([, t, d]) => `${esc(t)} (${esc(d.charAt(0).toLowerCase() + d.slice(1))})`).join('; ')}. Because these lower tiers group by type instead of score, a language with open tools only can occasionally have a higher numeric score than one with a single commercial service.</p>
    <p>Spoken varieties whose speakers normally read and write a standard language (such as Swiss German, Kölsch or Egyptian Arabic) are scored and ranked on their own resources, while written data and text tools for the standard stay with the standard. Dari and Southern Pashto are exceptions because their written forms are standard Persian and Pashto and sources label them accordingly.</p>
    <p>This rule applies when schooling, media and official writing use the standard and writing in the variety itself is mostly informal (like Cantonese or Swiss German in messaging). Varieties with their own written standard, literature or official status (including Saraiki, Western Punjabi, Low German, Scots, Sicilian, Neapolitan, Venetian and Montenegrin) are scored independently.</p>
    ${qualitySection()}
    <h3>Why something is missing for a language</h3>
    <p>Most sources only cover a small share of the world's languages, so blank fields are the norm. A missing entry usually just means a source doesn't track that language; it may still have archived recordings or an unlisted keyboard. Here is how many of the ${N.toLocaleString()} ranked languages each source covers.</p>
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
      <li>Language codes, names, countries, speaker counts, scripts and endangerment come from <a href="https://github.com/google-research/url-nlp/tree/main/linguameta" target="_blank" rel="noopener">LinguaMeta</a>, which compiles sources from different dates. For the 250 largest languages, Wikipedia's total is used where larger than LinguaMeta's to include second-language speakers; most other entries count first-language speakers only. All speaker figures are rough: sources disagree, censuses ask different questions and rely on self-reporting, and many counts are decades old. Each language page notes its count's source and date where known.</li>
      <li>Language boundaries follow LinguaMeta and ISO 639-3. A few macrolanguages (Arabic, Swahili, Persian) are scored as single entries, noted on their pages, while spoken varieties whose speakers write a standard language (such as Yue Chinese and Mandarin) are ranked on their own resources.</li>
      <li>Languages without a speaker count can't be ranked by reach in Opportunities.</li>
      <li>Endangerment uses UNESCO levels from LinguaMeta, falling back to Glottolog's Agglomerated Endangerment Status (mapped from safe through to extinct). Clear cases where a minority variety's status was applied to a whole language have been corrected. Extinct languages with no recorded speakers keep their pages for reference, though they are left out of rankings, totals and charts.</li>
    </ul>
    <h4>Quality</h4>
    <ul>
      <li>The translation bands are broad and provisional. Into-English scores share the same English reference sentences across all languages, though they still vary with a language's closeness to English and translator style, and haven't been checked by fluent speakers.</li>
      <li>Into-language translation scores on the Quality tab depend heavily on each language's script and morphology, so they are only meaningful for comparing services within the same language. Chinese, Japanese and Korean show the into-English score only.</li>
      <li>Eleven Arabic and Chinese varieties are evaluated only on everyday speech (GigaSpeechBench), which is much harder than FLEURS read speech. Held to the same WER/CER thresholds, all eleven come out Low.</li>
      <li>Language model quality labels come from BOUQuET, which tends to score lower than FLORES+ for several languages (9 to 14 chrF++ lower for Japanese, Tamil, Telugu, Marathi and Gujarati).</li>
      <li>Language identification quality labels appear on the Quality tab only; they don't change a language's score or show up on language pages.</li>
      <li>Scores affected by a confirmed fault in a service are withheld until fixed.</li>
    </ul>
    <h4>Countries</h4>
    <ul>
      <li>LinguaMeta records languages traditionally spoken in each country. Immigrant, diaspora and additional Indigenous populations are added from national censuses (UNSD, US ACS, UK ONS 2021, Australia ABS 2021, Statistics Canada 2021 and Brazil IBGE 2022). Many countries with large diaspora communities lack usable census language data (including France, Germany, Spain, Italy, the Netherlands, the Gulf states, Japan and Nigeria), so their views show LinguaMeta's lists only.</li>
      <li>Censuses differ in wording, date and grouping (such as lumping varieties under "Chinese"), so numbers aren't directly comparable across countries. Census counts affect country and region views only, never scores.</li>
    </ul>
    <h4>Data</h4>
    <ul>
      <li>Web text for underrepresented languages often contains wrong-language noise (Kreutzer et al., 2022). LTDI takes the largest count among FineWeb-2 (LID-filtered), MADLAD-400 (manually audited) and HPLT 3.0 (sampled and checked with GlotLID), discounting Bible-dominated sites. Web-mined OPUS corpora are LID-sampled to catch mislabelled text, though noisy translations remain, making OPUS an upper bound; SMOL and GATITOS count in full.</li>
      <li>Wikipedia article counts are capped per active editor to limit bot-generated stubs. Hugging Face datasets tagged with more than 20 languages count fractionally.</li>
      <li>Open speech hours combine studio reads, crowdsourced clips and subtitled video equally, except that YODAS2 YouTube audio is excluded for text-to-speech due to background music and loose alignment. Only human-transcribed or human-corrected speech counts; machine-transcribed sets (GigaSpeech 2, WenetSpeech, auto-captions) are excluded. Free Mozilla Data Collective datasets count at stated hours, while paid or restricted corpora (LDC, ELRA, ACLCLP) are listed for reference only. Each language's Sources section lists every dataset and how its hours were counted.</li>
      <li>Open non-commercial models and datasets (such as NLLB-200, SeamlessM4T v2, MMS-TTS, Tiny Aya and NaijaVoices) are counted in the main index because researchers and communities can use them freely. Use the commercial-use switch on the Plan tab to exclude them, or check commercial status under Sources and in the database.</li>
      <li>Font coverage is tracked for reference without entering the score, as Google Noto already covers almost every language with a documented character set.</li>
    </ul>
    <h4>Technology</h4>
    <ul>
      <li>Coverage comes from providers' published language lists, which can lag behind or overstate what actually works, and "supported" means different things to different companies. A handful of lists without machine-readable pages are checked by hand.</li>
      <li>Quality coverage is still incomplete. Only LTDI's own evaluations and independent ones from the last ${numWord(DATA.config.dimensions.tech.quality_max_age)} years adjust scores (scaling a service's credit down to 50% for poor results), while unmeasured services receive full credit. Recent self-reported figures appear on language pages without affecting scores, and older results are excluded. For most services, LTDI still mainly tracks listed availability.${qualityGap()}</li>
      <li>LLM coverage tracks official lists for chat apps (ChatGPT, Claude, Copilot, Gemini, Grok), writing tools (Apple Intelligence, Galaxy AI) and models (Llama 4, Mistral, Qwen3, Command A+, Amazon Nova). Because ChatGPT, Claude and Grok publish interface-language lists only, unlisted languages are left blank on their profiles instead of marked missing. Models may well handle languages beyond their official lists, but sticking to published lists keeps the rules consistent.</li>
      <li>Several widely used products publish no language list and aren't tracked yet, including DeepSeek, Gemma 4, Muse Glimmer, Qwen3.5, Samsung Keyboard, and the Facebook, WhatsApp and Google Search interfaces. <a href="#providers">For providers</a> notes what each says about its languages.</li>
      <li>Regional providers count together as one extra service for the languages they offer.</li>
      <li>Voice assistants combine traditional assistants (Siri, Alexa / Alexa+, Bixby) with AI voice modes (ChatGPT Voice, Claude voice mode, Copilot Voice, Gemini Live / Gemini for Home). Google's entry uses the Gemini Live API list, since the Gemini app publishes none and Gemini is replacing Google Assistant. Alexa+ languages come from launch announcements. This category carries half weight.</li>
      <li>Published independent benchmarks currently come from AfroBench (2025, GPT-4o and Gemini 1.5 Pro on translation and six other tasks), Global PIQA (2026, best of Gemini 3.1 Pro, GPT-5.4 and Claude Sonnet 4.6), BOUQuET (2026, MADLAD-400 and six LLMs) and GigaSpeechBench (2026, ASR error rates across six services). These reflect the model versions tested at the time and will lag newer releases. Self-reported figures (Claude Fable 5.2 on Global-MMLU, OpenAI o3 on MMMLU) and MMLU-ProX (2025) are shown for reference only.</li>
      <li>Country-coded speech locales (such as ar-EG) map to the local variety (Egyptian Arabic), while country TTS voices count for both the local variety and the standard language.</li>
    </ul>
    <h4>Reach</h4>
    <ul><li>Online speaker estimates rely on World Bank national averages, which overstate internet access among rural and minority-language speakers.</li>
      <li><b>Speakers</b> sums each language separately, so multilingual people are counted once per language and global totals exceed world population. <b>People</b> and <b>Online</b> count each person once, by first language, so they leave out people who could use a technology in their second language. Where Wikipedia separates first-language speakers, their split by country is estimated; for other languages all speakers are counted. No country counts more than its population.</li></ul>
    <h4>Maps</h4>
    <ul>
      <li>Language areas come from Glottography, mainly its digitisation of Asher and Moseley's <i>Atlas of the World's Languages</i> (2007), and cover ${nArea.toLocaleString()} languages; polygons are coarse and often overlap. For <span id="offnames">${officialNames() || 'a few languages'}</span>, areas show official status instead (Wikipedia via Glottography). For 34 languages that these maps leave out or draw far from where they're spoken, such as Egyptian Arabic, Oromo and Nigerian Pidgin, areas are the outline of the country or provinces where they're mainly spoken.</li>
      <li>On the Languages map, each language is plotted at a single LinguaMeta coordinate, so cross-border languages appear in only one country.</li>
      <li>Land share by tier shows the highest-tier language spoken in each area, meaning at least one supported language is present there, even if many residents speak another language.</li>
    </ul>
    <h4>Language pages</h4>
    <ul><li>Writing samples show Article 1 of the Universal Declaration of Human Rights where available, falling back to an example sentence from Tatoeba or Wikipedia if neither a UDHR text nor recording exists. Recordings are Article 1 read aloud (up to 25 seconds) from Wikimedia Commons, and are never paired with non-matching text.</li></ul>
    <h4>Opportunities</h4>
    <ul><li>Opportunities flag gaps in tracked sources, ranked by reach, gap size and technology weight. Effort tags (S to XL) are rough guides based on existing open models, data and test sets, and untracked tools may already cover a gap.</li>
      <li>The Plan tab ranks unsupported languages by projected online speakers in five years. Because those figures rely on LinguaMeta counts and national connectivity averages, they favour large languages, overstate rural reach, and ignore demand, cost and competition. "Commercially usable" reflects published licences and is not legal advice.</li>
      <li>Opportunities are listed only where a concrete first step exists (for instance, text tools require written text). Unserved technologies still get a first-step card, while languages with nothing recorded get a single documentation card. Before a language is selected, cards group by language in reach order.</li></ul>`,
    sources: `    <h2>Sources and credits</h2>
    <div class="tablebox"><table class="covtab srctab"><thead><tr><th>Data</th><th>Source</th><th>Licence</th></tr></thead><tbody>
${SOURCES.map(([d, n, u, l]) => `      <tr><td>${d}</td><td><a href="${u}" target="_blank" rel="noopener">${n}</a></td><td>${l}</td></tr>`).join('\n')}
    </tbody></table></div>
    <h3>References</h3>
    <ul class="refs">${REFS.map(([a, y, t, v, u]) => `<li>${esc(a)}${y ? ` (${y})` : ''}. ${esc(t)}.${v ? ` ${esc(v)}.` : ''} <a href="${u}" target="_blank" rel="noopener">${esc(u.replace(/^https:\/\//, '').replace(/\/$/, ''))}</a></li>`).join('')}</ul>`,
  };
  $('#view').innerHTML = `<article class="about">
${PAGES[which]}
  </article>`;
}
// Sources and credits: what each is used for, its name, its page and its licence (as in NOTICE)
const SOURCES = [
  ['Language metadata', 'LinguaMeta', 'https://github.com/google-research/url-nlp/tree/main/linguameta', 'Various'],
  ['Scripts', 'QQ', 'https://github.com/WPoelman/qwanqwa', 'CC BY-SA 4.0'],
  ['Script types', 'SIL Writing Systems Technical Resources', 'https://writingsystems.info', 'CC BY-SA 4.0'],
  ['Endangerment, countries and dialects', 'Glottolog', 'https://glottolog.org', 'CC BY 4.0'],
  ['Endangerment tie-breaks', 'UNESCO Atlas, via Wikidata', 'https://www.wikidata.org/wiki/Property:P1999', 'CC0'],
  ['Varieties', 'Global Recordings Network', 'https://globalrecordings.net/en/rolv', 'Used with permission'],
  ['Speaker counts', 'Wikipedia', 'https://www.wikipedia.org', 'CC BY-SA 4.0'],
  ['Census data', 'UNdata', 'https://data.un.org/legacy/Data.aspx?d=POP&f=tableCode:27', 'Free with credit'],
  ['Census data', 'US Census Bureau', 'https://www.census.gov/data/tables/time-series/demo/language-use/2017-2021-lang-tables.html', 'Public domain'],
  ['Census data', 'UK Office for National Statistics', 'https://www.nomisweb.co.uk/datasets/c2021ts024', 'Open Government Licence v3.0'],
  ['Census data', 'Australian Bureau of Statistics', 'https://www.abs.gov.au/statistics/people/people-and-communities/cultural-diversity-census/2021', 'CC BY 4.0'],
  ['Census data', 'Statistics Canada', 'https://www150.statcan.gc.ca/t1/tbl1/en/tv.action?pid=9810017501', 'Statistics Canada Open Licence'],
  ['Census data', 'IBGE', 'https://sidra.ibge.gov.br/tabela/10423', 'Free with credit'],
  ['Connectivity', 'World Bank', 'https://data.worldbank.org', 'CC BY 4.0'],
  ['Map areas', 'Glottography', 'https://glottography.github.io', 'CC BY 4.0'],
  ['Base map', 'Natural Earth', 'https://www.naturalearthdata.com', 'Public domain'],
  ['Writing samples', 'UDHR in XML', 'https://github.com/eric-muller/udhr', 'None stated'],
  ['Writing samples', 'Wikisource', 'https://wikisource.org', 'CC BY-SA 4.0'],
  ['Writing samples', 'Tatoeba', 'https://tatoeba.org', 'CC BY 2.0 FR'],
  ['Writing samples', 'Wikipedia', 'https://www.wikipedia.org', 'CC BY-SA 4.0'],
  ['Article 1 recordings', 'Wikimedia Commons', 'https://commons.wikimedia.org/wiki/Category:Audio_recordings_of_Article_1_of_the_Universal_Declaration_of_Human_Rights', 'Various'],
  ['Article 1 recordings', 'LibriVox', 'https://librivox.org', 'Public domain'],
];
// Feedback: who to write to, and the GitHub issue forms
function feedbackPage() {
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
const about = () => aboutPage('about');
const methodPage = () => aboutPage('method');
const caveatsPage = () => aboutPage('caveats');
const sourcesPage = () => aboutPage('sources');
// the Index's own scores and API, on the Download page
const scoresSection = () => `    <h3>Index scores</h3>
    <p>Edition scores are available as a <a href="data/ltdi-${DATA.edition}.csv" target="_blank" rel="noopener">CSV</a> (rank, tier, floored and unfloored dimensions, technology scores and written standards; see <a href="data/ltdi-${DATA.edition}.json" target="_blank" rel="noopener">schema and method hashes</a>) and a <a href="data/ltdi-${DATA.edition}-services.csv" target="_blank" rel="noopener">services CSV</a> listing every service and benchmark per language.</p>
    <p>Raw records live in <a href="${REPO_URL}/tree/main/data/records" target="_blank" rel="noopener">data/records</a>. Every edition's files are kept in <a href="${REPO_URL}/tree/main/data/editions" target="_blank" rel="noopener">data/editions</a>, so figures from earlier editions can still be checked. Data is <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a>; code is MIT.</p>
    <p class="cite">${esc(citeText())}</p>
    <h3>JSON API</h3>
    <p>Every language has a stable JSON endpoint, such as <span class="code">https://langtechindex.org/api/v1/languages/yo.json</span>, containing scores, service coverage, sourced facts, countries, locales, family, engineering flags and opportunities. Also available: <span class="code">api/v1/index.json</span> (all languages), <span class="code">api/v1/languages.ndjson.gz</span> (bulk archive), <span class="code">api/v1/lookup.json</span> (lookup by ISO 639-3, Glottocode or name) and <span class="code">api/v1/schema.json</span>. Within v1, fields are only ever added, never renamed or removed; breaking changes move to v2 while v1 stays live for at least one edition.</p>`;

// ---------------------------------------------------------------------------------------- Plan ---
// Which languages next for a product: choose a technology and a starting point (nothing, a tracked
// service's list, or a pasted list); the languages not yet supported are ranked by the people they
// would reach online in five years, with what already exists for each. State lives in the address
// (#plan?t=...&from=...), so a plan can be shared.
const PLAN_TECHS = ['speech_input', 'tts', 'mt', 'llm', 'keyboard', 'interface', 'ocr', 'proofing', 'assistant'];
const PLAN_VOICE = new Set(['speech_input', 'tts', 'assistant']);
let plan = { t: 'llm', from: 'under', picked: false, codes: '', ex: true, com: false, q: 'all', s: 'reach', d: 0, n: 100 };
// The data target: how much open data each language should have, in the unit the Open data column counts
// for the technology
const PLAN_TARGETS = {
  hours: { def: 1e3, label: 'hours of speech data' },
  pairs: { def: 1e6, label: 'sentence pairs with English' },
  words: { def: 1e8, label: 'words of web text' },
};
const planUnit = t => PLAN_VOICE.has(t) ? 'hours' : t === 'mt' ? 'pairs' : 'words';
const planTarget = () => PLAN_TARGETS[planUnit(plan.t)].def;
const magn = n => n >= 1e9 ? `${n / 1e9} billion` : n >= 1e6 ? `${n / 1e6} million` : n.toLocaleString();
const SPEECH_KIND_LABELS = ['read', 'spontaneous', 'media', 'test set'];
const hShort = h => h >= 10 ? Math.round(h).toLocaleString() : (+h).toFixed(1).replace(/\.0$/, '');
// Open speech hours by kind ([read, spontaneous, media, test set]), following the
// commercial-use switch; training hours leave out benchmarks, which should stay out of training
// minus the hours of datasets whose terms rule out the technology's use (language.js: notFor)
// (com: hours that count only datasets licensed for commercial use, so only those are taken off)
const withoutBarred = (l, k, com = plan.com) => { k = [...k];
  for (const [i, v] of Object.entries(l.sd || {})) if (notFor(i, plan.t) && DATA.speech_kind[i] != null && !(com && (RES[i] || {}).commercial !== 'yes')) k[DATA.speech_kind[i]] = Math.max(0, k[DATA.speech_kind[i]] - v);
  return k; };
const speechKinds = l => withoutBarred(l, (plan.com ? l.skc || l.sk : l.sk) || (l.sh ? [l.sh, 0, 0, 0] : [0, 0, 0, 0]));
const trainHours = k => k[0] + k[1] + k[2];
const inFlores = l => (l.rk || '').includes('F');  // in FLORES+
// Ready to build: enough data to build from, and a public test set to measure the result by. Speech hours
// count only data licensed for commercial use, leaving out test sets and data unsuited to the technology
// (YODAS2 and Swivuriso, for voices); a voice is judged by listening, so it needs no recorded test set.
const flag = (l, k) => (l.rk || '').includes(k);
// the hours as the table shows them: with the commercial-use switch on, only data licensed for commercial use
const usableTrain = l => trainHours(speechKinds(l));
const hasTest = l => flag(l, 'f') || flag(l, 'c');  // FLEURS, or Common Voice's test split
const READY = {
  speech_input: [l => usableTrain(l) >= 100 && hasTest(l),
    '100+ hours of training speech (commercial licences only when switched on) plus FLEURS or Common Voice test set'],
  tts: [l => usableTrain(l) >= 10, '10+ hours of voice-suited speech (commercial licences only when switched on)'],
  mt: [l => (l.ps || 0) >= 1e5 && inFlores(l), '100,000+ English sentence pairs plus FLORES+'],
  llm: [l => (l.ww || 0) >= 1e8 && (flag(l, 'B') || inFlores(l)), '100M+ words of web text plus Belebele or FLORES+'],
};
const isReady = l => READY[plan.t] ? READY[plan.t][0](l) : null;
// The datasets behind one kind's hours, for the cell's hover text: name, hours and licence, largest first
function speechSources(l, kind) {
  return Object.entries(l.sd || {}).filter(([i]) => DATA.speech_kind[i] === kind && !notFor(i, plan.t) && !(plan.com && RES[i] && RES[i].commercial !== 'yes'))
    .sort((a, b) => b[1] - a[1])
    .map(([i, v]) => { const R = RES[i] || {}; return `${R.name || i}: ${i === 'speech_fleurs' ? 'about ' : ''}${hShort(v)} hours${R.licence ? `, ${R.licence}` : ''}${R.commercial === 'no' ? ' (not for commercial use)' : ''}`; })
    .join('\n');
}
// No quality figures in the table: those published are each the makers' own, on their own test data, and
// say too little to compare languages by (a column per technology could go here: [indicator, label, format])
const PLAN_QCOL = {};
const PLAN_SHORT = { asr_open_omnilingual: 'OASR' };  // short names in the narrow models column
const planQual = l => { const Q = PLAN_QCOL[plan.t], v = Q && l.qv && l.qv[Q[0]]; return v != null ? Q[2](v) : '—'; };
function planFromHash(h) {
  // A link with its settings (t=...) sets them all, a setting left out being the default, so a shared
  // link shows the same table to everyone; a bare #plan (the tab) keeps the settings already chosen
  const q = new URLSearchParams((h.split('?')[1]) || ''), full = q.has('t');
  if (q.get('t') && PLAN_TECHS.includes(q.get('t'))) plan.t = q.get('t');
  // until a starting point is chosen, the menu shows the default, well-served languages, unchosen
  if (q.get('from')) { plan.from = q.get('from'); plan.picked = true; } else if (full) { plan.from = 'under'; plan.picked = false; }
  if (q.has('codes') || full) plan.codes = q.get('codes') || '';
  if (q.has('ex') || full) plan.ex = q.get('ex') !== '0';
  if (q.has('com') || full) plan.com = q.get('com') === '1';
  plan.s = Object.hasOwn(PLAN_SORTS, q.get('s')) ? q.get('s') : 'reach'; plan.d = q.get('d') === 'asc' ? 1 : q.get('d') === 'desc' ? -1 : 0;
  plan.q = 'all';
  if (q.has('r') || full) { regionSel.clear(); regionsFromParam(q.get('r')).forEach(r => regionSel.add(r)); }
  if (q.has('c') || full) { countrySel.clear(); (q.get('c') || '').split(',').filter(c => COUNTRY_NAMES[c]).forEach(c => countrySel.add(c)); }
  pruneCountries();
  if (q.has('tier') || full) { tierSel.clear(); (q.get('tier') || '').split(',').filter(k => TIER_LABEL[k]).forEach(k => tierSel.add(k)); }
  famScriptFromParams(q, full);
  if (q.has('smin') || q.has('smax') || full) setSpkRange(parseInt(q.get('smin') || '0', 10), parseInt(q.get('smax') || '0', 10));
  if (q.has('sp') || full) { spkSel.clear(); (q.get('sp') || '').split(',').filter(k => SPK_BANDS.some(b => b[0] === k)).forEach(k => spkSel.add(k)); }
}
function planHash() {
  const q = new URLSearchParams({ t: plan.t });
  if (plan.picked) q.set('from', plan.from);
  if (plan.from === 'list' && plan.codes.trim()) q.set('codes', plan.codes.split(/[\n,;\t]+/).map(x => x.trim()).filter(Boolean).join(','));
  if (!plan.ex) q.set('ex', '0');
  if (plan.com) q.set('com', '1');
  if (plan.q !== 'all') q.set('q', plan.q);
  if (plan.s !== 'reach') q.set('s', plan.s);
  if (plan.d) q.set('d', plan.d > 0 ? 'asc' : 'desc');
  for (const [k, v] of filterParams(false)) q.set(k, v);
  return '#plan?' + q.toString();
}
// Languages in a pasted list, by code, ISO 639-3 code or name
// vendors' codes and names for languages the Index names differently
const PLAN_ALIAS = { zh: 'cmn', 'zh-cn': 'cmn', 'zh-tw': 'cmn', 'zh-hans': 'cmn', 'zh-hant': 'cmn', 'zh-hk': 'yue', iw: 'he', in: 'id', ji: 'yi',
  tl: 'fil', no: 'nb', jw: 'jv', mo: 'ro', chinese: 'cmn', mandarin: 'cmn', cantonese: 'yue', farsi: 'fa', burmese: 'my', tagalog: 'fil',
  norwegian: 'nb', punjabi: 'pa', kurdish: 'ku', 'pa-arab': 'pnb' };
function planParse(text) {
  const found = new Set(), unknown = [];
  for (const raw of text.split(/[\n,;\t]+/).map(x => x.trim()).filter(Boolean)) {
    const k = raw.toLowerCase().replace(/_/g, '-');
    const l = BY[PLAN_ALIAS[k]] || BY[k] || ALL.find(x => (x.iso_639_3 || '') === k || x.name.toLowerCase() === k || (x.autonym || '').toLowerCase() === k
        || (x.alt || '').toLowerCase().split('|').includes(k))
      || BY[PLAN_ALIAS[k.split('-')[0]]] || BY[k.split('-')[0]];
    if (l) found.add(l.code); else unknown.push(raw);
  }
  return { found, unknown };
}
function planRows() {
  const T = CFG.tech.technologies[plan.t], voice = PLAN_VOICE.has(plan.t);
  // in the countries chosen: each country's own internet use, now and projected (opportunities.js: vOn, vOnline5)
  const reach5 = l => vOnline5(l)[0], reachNow = l => vOn(l) || 0;
  let supported = new Set(), unknown = [], baseName = '';
  if (plan.from.startsWith('svc:')) {
    const id = plan.from.slice(4);
    for (const l of LANGS) if (l._offers.has(id)) supported.add(l.code);
    baseName = (SVC[id] || [id])[0] + (SVC[id] && SVC[id][1] ? ` (${SVC[id][1]})` : '');
  } else if (plan.from === 'list') {
    ({ found: supported, unknown } = planParse(plan.codes));
    baseName = 'your list';
  } else if (plan.from === 'under') {
    // well served: widely available (at least half the worldwide services tracked, or at least full_min of them),
    // no Low quality, and an LTDI of at least served_min or else enough open data (ltdi.score.coverage: under);
    // what's left is underrepresented
    for (const l of LANGS) if ((l.under ? l.under[plan.t] : levelOf(l, plan.t) === 'full' && 'w') === 'w') supported.add(l.code);
    baseName = 'the languages already well served';
  }
  const inScope = l => inView(l) && reach5(l) > 0;
  // varieties of major languages (those whose speakers write another language's standard) are left out,
  // from the list and the totals, unless the starting list includes them
  const considered = LANGS.filter(l => inScope(l) && !(plan.ex && l.wi && !supported.has(l.code)));
  const total = considered.reduce((n, l) => n + reach5(l), 0);
  const base = considered.filter(l => supported.has(l.code)).reduce((n, l) => n + reach5(l), 0);
  const o = { com: plan.com, q: plan.q };
  const cands = considered.filter(l => !supported.has(l.code)).map(l => ({ l, r5: reach5(l), r0: reachNow(l), rd: readiness(l, plan.t, o) }))
    .sort((a, b) => b.r5 - a.r5);
  let cum = base;
  const rows = cands.map(r => { cum += r.r5; return { ...r, share: total ? cum / total : 0 }; });
  // underrepresented though widely available: short of open data or of Low quality
  const nAttention = plan.from === 'under' ? rows.filter(r => r.l.under && 'dq'.includes(r.l.under[plan.t])).length : 0;
  return { T, voice, rows, total, base, supported, unknown, baseName, nAttention, nSupported: considered.filter(l => supported.has(l.code)).length };
}
function cellsFor(r, T, sl = false) {
  const l = r.l, cons = [...(T.consumer || [])], baseId = !sl && plan.from.startsWith('svc:') ? plan.from.slice(4) : null;
  const others = cons.filter(id => id !== baseId), nOn = others.filter(id => l._offers.has(id)).length;
  const reg = (T.regional || []).filter(id => id !== baseId && l._offers.has(id)).map(id => SVC[id][0]);
  const models = (T.open || []).filter(id => id !== baseId && l._offers.has(id) && !(plan.com && RES[id] && RES[id].commercial !== 'yes')).map(id => PLAN_SHORT[id] || (SVC[id] || [id])[0]);
  let data = '—', have, kinds = null;
  if (PLAN_VOICE.has(plan.t)) {
    kinds = speechKinds(l); have = trainHours(kinds);
    const parts = kinds.map((h, i) => h >= 0.05 ? `${hShort(h)} h ${SPEECH_KIND_LABELS[i]}` : '').filter(Boolean);
    const usable = !plan.com && l.skc ? trainHours(withoutBarred(l, l.skc, true)) : null;
    data = parts.length ? parts.join(' · ') + (usable != null ? ` (${hShort(usable)} h commercially usable)` : '') : '—';
  } else if (plan.t === 'mt') { have = l.ps || 0; data = l.ps ? big(l.ps) + ' sentence pairs' : '—'; }
  else { have = l.ww || 0; data = l.ww ? big(l.ww) + ' words of web text' : '—'; }
  const target = planTarget(), short = Math.max(0, target - have);
  const need = short ? (PLAN_VOICE.has(plan.t) ? hShort(short) : big(short)) : 'Met';
  // its countries in scope, most speakers first, leaving out those where only immigrant communities speak it
  // (unless those are all there is in scope: Tagalog with the United States chosen, say)
  const here = Object.entries(l._cs).filter(([c]) => countryIn(c)).sort((a, b) => (b[1] || 0) - (a[1] || 0)).map(([c]) => c);
  const home = here.filter(c => !l._im.has(c));
  const cs = home.length ? home : here;
  const scriptsIn = c => l._csc[c] || l._sc.slice(0, 1);
  const scripts = [...new Set(cs.flatMap(scriptsIn))].sort((a, b) => l._sc.indexOf(a) - l._sc.indexOf(b));
  const locales = cs.flatMap(c => scriptsIn(c).map(sc => `${l.code}-${sc}-${c.toUpperCase()}`));
  if (!cs.length) scripts.push(...l._sc.slice(0, 1));
  return { scripts, locales, others: `${nOn} of ${others.length}${reg.length ? ` + ${reg.join(', ')}` : ''}`, models: models.join(', ') || '—', data, kinds, short, need, countries: cs, qual: planQual(l) };
}
// worked out once per row and table: the sort and the row both need them
function planCells(r, T, sl = false) {
  if (!r._cells || r._cells[0] !== T || r._cells[1] !== sl) r._cells = [T, sl, cellsFor(r, T, sl)];
  return r._cells[2];
}
// up to four country codes, then how many more
// up to four country codes, then how many more; where it's official (CLDR) in bold
function planCodes(cs, l) {
  if (!cs.length) return '—';
  const up = cs.map(c => l && l._of[c] ? `<b title="${esc(OFFICIAL_LABEL[l._of[c]])}">${c.toUpperCase()}</b>` : c.toUpperCase());
  return up.slice(0, 4).join(' ') + (up.length > 4 ? ` <span class="muted">+${up.length - 4}</span>` : '');
}
const OFFICIAL_LABEL = { o: 'Official', d: 'Official in practice', r: 'Official in a region' };
function planCSV(P, sl = false) {
  const head = ['rank', 'code', 'name', 'family', 'branch', 'official_in', 'wikipedia_views_12_months', 'hf_models', 'hf_model_downloads_30_days', 'scripts', 'engineering_flags', 'countries', 'varieties', 'locales', 'online_in_5_years', 'online_today', 'cumulative_share', 'ready', 'missing', 'ready_to_build', 'other_services_offering', 'open_models', 'data', 'hours_read', 'hours_spontaneous', 'hours_media', 'in_fleurs', 'in_common_voice_test', 'in_flores_plus', 'target', 'short_of_target'];
  const q = v => /[",\n]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : v;
  // in the order on screen
  const lines = [head.join(',')].concat(planSorted(P.rows, P.T, sl).map((r, i) => { const c = planCells(r, P.T, sl);
    return [i + 1, r.l.code, r.l.name, famName(r.l), branchName(r.l), Object.entries(r.l._of).map(([cc, st]) => cc.toUpperCase() + (st === 'o' ? '' : ':' + st)).join(' '),
      r.l.wv || '', r.l.hm || '', r.l.hd || '', c.scripts.join(' '), flagLabels(r.l).join('; '), c.countries.map(x => x.toUpperCase()).join(' '), r.l.nv || 0, c.locales.join(' '),
      Math.round(r.r5), Math.round(r.r0), r.share.toFixed(4), `${r.rd.n} of ${r.rd.of}`, r.rd.items.filter(x => !x.ok).map(x => x.label).join('; '), READY[plan.t] ? (isReady(r.l) ? 'yes' : 'no') : '', c.others, c.models, c.data, ...(c.kinds ? [...c.kinds.slice(0, 3).map(h => h.toFixed(1)), c.kinds[3] >= 0.05 ? 'yes' : 'no', flag(r.l, 'c') ? 'yes' : 'no', inFlores(r.l) ? 'yes' : 'no'] : ['', '', '', '', '', '']), planTarget(), c.short].map(q).join(','); }));
  return lines.join('\n') + '\n';
}
// The shortlist: languages a team is weighing for its next wave. Kept in the link (#shortlist?codes=...)
// so a colleague opens the same table, and in this browser so it survives moving between pages.
let shortlist = (() => { try { return JSON.parse(localStorage.getItem('ltdi-shortlist') || '[]').filter(c => BY[c]); } catch (e) { return []; } })();
const saveShortlist = () => { try { localStorage.setItem('ltdi-shortlist', JSON.stringify(shortlist)); } catch (e) { /* kept for this visit only */ } };
const onShortlist = code => shortlist.includes(code);
const slButton = l => { const on = onShortlist(l.code);
  return `<button type="button" class="slbtn" data-sl="${l.code}" aria-pressed="${on}" title="${on ? 'On your shortlist' : 'Add to your shortlist'}" aria-label="${on ? 'Remove' : 'Add'} ${esc(l.name)} ${on ? 'from' : 'to'} the shortlist">${on ? '✓' : '+'}</button>`; };
// The link to the shortlist, with its count, on Plan and Compare
const slChip = () => `<a class="chip slchip" href="${slHash()}">Shortlist (<span class="slcount">${shortlist.length}</span>)</a>`;
// The shortlist's languages on Compare, with the region or country in view
const slCompare = () => `#compare?l=${shortlist.join(',')}&n=1${regionSel.size ? `&r=${[...regionSel].join('|')}` : ''}${countrySel.size ? `&ctry=${[...countrySel].join(',')}` : ''}`;
function slHash() {
  const q = new URLSearchParams({ codes: shortlist.join(','), t: plan.t });
  if (plan.com) q.set('com', '1');
  if (plan.q !== 'all') q.set('q', plan.q);
  if (plan.s !== 'reach') q.set('s', plan.s);
  if (plan.d) q.set('d', plan.d > 0 ? 'asc' : 'desc');
  if (regionSel.size) q.set('r', [...regionSel].join('|'));
  if (countrySel.size) q.set('c', [...countrySel].join(','));
  return '#shortlist?' + q.toString().replace(/%2C/g, ',');
}
function toggleShortlist(code) {
  shortlist = onShortlist(code) ? shortlist.filter(c => c !== code) : [...shortlist, code];
  saveShortlist();
  document.querySelectorAll(`[data-sl="${code}"]`).forEach(b => {
    const on = onShortlist(code), name = (BY[code] || {}).name || code;
    b.setAttribute('aria-pressed', String(on));
    b.textContent = on ? '✓' : '+'; b.title = on ? 'On your shortlist' : 'Add to your shortlist';
    b.setAttribute('aria-label', `${on ? 'Remove' : 'Add'} ${name} ${on ? 'from' : 'to'} the shortlist`);
  });
  document.querySelectorAll('.slcount').forEach(x => x.textContent = shortlist.length);
  document.querySelectorAll('a.slchip').forEach(a => a.setAttribute('href', slHash()));
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-sl]');
  if (!b) return;
  e.preventDefault();
  toggleShortlist(b.dataset.sl);
  if (curRoute().startsWith('shortlist')) { history.replaceState(history.state, '', slHash()); const y = scrollY; shortlistPage(); scrollTo(0, y); }
});
function slFromHash(h) {
  const q = new URLSearchParams((h.split('?')[1]) || '');
  if (q.has('codes')) { shortlist = [...new Set(q.get('codes').split(',').map(c => c.trim().toLowerCase()).filter(c => BY[c]))]; saveShortlist(); }
  if (q.get('t') && PLAN_TECHS.includes(q.get('t'))) plan.t = q.get('t');
  plan.com = q.get('com') === '1';
  plan.q = 'all';
  plan.s = Object.hasOwn(PLAN_SORTS, q.get('s')) ? q.get('s') : 'reach'; plan.d = q.get('d') === 'asc' ? 1 : q.get('d') === 'desc' ? -1 : 0;
  // the region or country in view, as on Plan: a link with its codes sets them, a bare #shortlist keeps them
  if (q.has('codes')) {
    regionSel.clear(); regionsFromParam(q.get('r')).forEach(r => regionSel.add(r));
    countrySel.clear(); (q.get('c') || '').split(',').filter(c => COUNTRY_NAMES[c]).forEach(c => countrySel.add(c));
    pruneCountries();
  }
}
function shortlistRows() {
  const T = CFG.tech.technologies[plan.t], voice = PLAN_VOICE.has(plan.t), o = { com: plan.com, q: plan.q };
  // its speakers online in the region or countries in view, as on Plan
  const r5 = l => vOnline5(l)[0] || 0, r0 = l => vOn(l) || 0;
  const total = LANGS.reduce((n, l) => n + r5(l), 0);
  let cum = 0;
  const rows = shortlist.map(c => BY[c]).filter(Boolean).map(l => ({ l, r5: r5(l), r0: r0(l), rd: readiness(l, plan.t, o) }))
    .sort((a, b) => b.r5 - a.r5)
    .map(r => { cum += r.r5; return { ...r, share: total ? cum / total : 0 }; });
  return { T, voice, rows, total, base: 0 };
}
// Support by technology on the shortlist (as Compare marks it, with open models only as Open)
const SL_MARK = { full: '<span class="cm-on" aria-label="Widely available">✓</span>', part: '<span aria-label="In some services">Some</span>',
  open: '<span aria-label="Open source only">Open</span>', none: '<span class="muted" aria-label="None found">–</span>' };
const LEVEL_WORD = { full: 'widely available', part: 'in some services', open: 'open model only', none: 'none found' };
// The builder pack: for each language on the shortlist, what a team starting on it needs in one file
async function builderPack(langs) {
  await need(...langs.map(l => l.code));
  return langs.map(l => ({
    code: l.code, name: l.name, autonym: l.autonym || '', family: famName(l), scripts: l._sc,
    engineering: flagLabels(l), speakers: l.speakers ?? null, varieties: varNames(l),
    technologies: Object.fromEntries(PLAN_TECHS.map(t => [t, techState(l, t) === 'seen' ? SEEN_TEXT : LEVEL_WORD[levelOf(l, t)] || LEVEL_WORD.none])),
    better_supported_relatives: (l.kin || []).filter(c => BY[c]).map(c => ({ code: c, name: BY[c].name })),
    huggingface: (l.hf || []).map(([indicator, repo, config]) => ({ indicator, repo, config, load: `load_dataset("${repo}"${config ? `, "${config}"` : ''})` })),
    page: new URL(LH(l.code), location.href).href,
  }));
}
function packCSV(pack) {
  const head = ['code', 'name', 'autonym', 'family', 'scripts', 'engineering', 'speakers', 'varieties', ...PLAN_TECHS, 'better_supported_relatives', 'huggingface_datasets', 'page'];
  return csvText([head, ...pack.map(p => [p.code, p.name, p.autonym, p.family, p.scripts.join(' '), p.engineering.join('; '), p.speakers ?? '', p.varieties.join('; '),
    ...PLAN_TECHS.map(t => p.technologies[t]), p.better_supported_relatives.map(r => r.code).join(' '),
    p.huggingface.map(h => h.config ? `${h.repo}:${h.config}` : h.repo).join(' '), p.page])]);
}
function shortlistPage() {
  const P = shortlistRows(), T = P.T, who = 'speakers online';  // added up language by language, so people who speak several count in each
  const sum5 = P.rows.reduce((n, r) => n + r.r5, 0), sum0 = P.rows.reduce((n, r) => n + r.r0, 0);
  const pct = v => `${Math.round(v * 100)}%`, n = P.rows.length;
  $('#view').innerHTML = `
    <div class="controls">${filterBar('sl', ['reg', 'ctry'])}
      <button type="button" class="reset" id="slresetf"${!regionSel.size && !countrySel.size ? ' hidden' : ''}>Reset filters</button>
    </div>
    <section class="chart">
      <div class="sl-controls">
        <label class="plan-l">Technology <select id="sl-t">${PLAN_TECHS.map(k => `<option value="${k}"${plan.t === k ? ' selected' : ''}>${esc(CFG.tech.technologies[k].label)}</option>`).join('')}</select></label>
        <label class="switch" title="Count only commercially licensed open data and models"><input type="checkbox" role="switch" id="sl-com"${plan.com ? ' checked' : ''}><span class="track" aria-hidden="true"></span>Commercially usable data and models only</label>
      </div>
      <form class="sl-add" id="sl-form"><input id="sl-in" type="text" autocomplete="off" aria-label="Languages to add" placeholder="Add languages by code or name (e.g. yo, ha, Igbo)"><button type="submit" class="chip">Add</button></form>
      <p class="note sl-msg" id="sl-msg" aria-live="polite"></p>
    </section>
    <section class="chart">
      <div class="plan-tablehead"><h3>${n ? `${n} ${n === 1 ? 'language' : 'languages'} · ${people(sum5)} online in 5 yrs (${pct(sum5 / (P.total || 1))}${narrowed() ? ` in ${esc(countrySel.size ? [...countrySel].map(c => COUNTRY_NAMES[c]).join(', ') : [...regionSel].join(', '))}` : ' globally'}), ${people(sum0)} today` : 'No languages yet'}</h3><span>${n ? `<a class="chip" id="sl-cmp" href="${slCompare()}">Compare these</a>` : '<button type="button" class="chip" id="sl-cmp" disabled>Compare these</button>'} <button type="button" class="chip" id="sl-csv"${n ? '' : ' disabled'}>Download CSV</button> <button type="button" class="chip" id="sl-link"${n ? '' : ' disabled'}>Copy link</button> <button type="button" class="chip" id="sl-clear" style="min-width:8.5em"${n ? '' : ' disabled'}>Clear</button></span></div>
      ${n ? `<div class="tablebox">${planHead(T, P, who, narrowed() ? 'the places chosen' : 'the world', true)}<tbody>${planSorted(P.rows, T, true).map((r, i) => planRow(r, i, T, true)).join('')}</tbody></table></div>`
          : `<p class="note">Your shortlist is empty. Select + beside languages on the <a href="#plan">Plan tab</a>, or add them above.</p>`}
    </section>
    ${n ? `<section class="chart">
      <div class="plan-tablehead"><h3>Technologies</h3><span><button type="button" class="chip" id="sl-pack-csv">Builder pack (CSV)</button> <button type="button" class="chip" id="sl-pack-json">Builder pack (JSON)</button></span></div>
      <div class="tablebox"><table class="cmptab sltech"><thead><tr><th class="pc-lang" scope="col">Language</th>${PLAN_TECHS.map(t => `<th scope="col">${esc(CFG.tech.technologies[t].label)}</th>`).join('')}</tr></thead>
      <tbody>${P.rows.map(({ l }) => `<tr><th scope="row" class="pc-lang"><a href="${LH(l.code)}">${esc(l.name)}</a></th>${PLAN_TECHS.map(t => `<td class="cm-c">${SL_MARK[levelOf(l, t)] || SL_MARK.none}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    </section>` : ''}`;
  const redraw = () => { history.replaceState(history.state, '', slHash()); const y = scrollY; shortlistPage(); scrollTo(0, y); };
  $('#sl-t').onchange = e => { plan.t = e.target.value; redraw(); };
  $('#slresetf').onclick = () => { regionSel.clear(); countrySel.clear(); setCountryQuery(''); redraw(); };
  wireFilters('sl', redraw, ['reg', 'ctry']);
  $('#sl-com').onchange = e => { plan.com = e.target.checked; redraw(); };
  $('#view').querySelectorAll('[data-psort]').forEach(b => b.onclick = () => { planSortClick(b.dataset.psort); redraw(); });
  $('#sl-form').onsubmit = e => {
    e.preventDefault();
    const { found, unknown } = planParse($('#sl-in').value), added = [...found].filter(c => !onShortlist(c));
    shortlist = [...shortlist, ...added]; saveShortlist(); redraw();
    $('#sl-msg').textContent = [added.length ? `Added ${added.length}.` : found.size ? 'Already on the shortlist.' : '', unknown.length ? `Not recognised: ${unknown.slice(0, 12).join(', ')}${unknown.length > 12 ? ' …' : ''}.` : ''].filter(Boolean).join(' ');
  };
  if ($('#sl-csv')) $('#sl-csv').onclick = () => {
    const blob = new Blob([planCSV(P, true)], { type: 'text/csv' }), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `ltdi-shortlist-${plan.t}.csv`; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 0);
  };
  if ($('#sl-pack-csv')) $('#sl-pack-csv').onclick = async () => download(packCSV(await builderPack(P.rows.map(r => r.l))), 'ltdi-builder-pack.csv');
  if ($('#sl-pack-json')) $('#sl-pack-json').onclick = async () => download(JSON.stringify(await builderPack(P.rows.map(r => r.l)), null, 2), 'ltdi-builder-pack.json', 'application/json');
  $('#sl-link').onclick = async e => {
    try { await navigator.clipboard.writeText(location.href.split('#')[0] + slHash()); flash(e.target, 'Link copied'); } catch (err) { flash(e.target, 'Copy the address bar'); }
  };
  $('#sl-clear').onclick = e => {
    if (e.target.dataset.armed) { shortlist = []; saveShortlist(); redraw(); }
    else { e.target.dataset.armed = '1'; flash(e.target, 'Confirm clear', 3000); }
  };
}

// The planner's table head and rows, shared by the Plan tab and the shortlist (sl: no starting list or scope)
// Every column of the table sorts it (the curve keeps the order of reach): [default direction, value];
// a missing value (null) sorts last either way
const PLAN_SORTS = {
  name: [1, r => r.l.name], code: [1, r => r.l.code], script: [1, (r, c) => c.scripts[0] || null],
  countries: [1, (r, c) => c.countries[0] || null], vars: [-1, r => r.l.nv || null], reach: [-1, r => r.r5],
  models: [-1, (r, c) => c.models === '—' ? 0 : c.models.split(', ').length],
  qual: [1, r => { const Q = PLAN_QCOL[plan.t], v = Q && r.l.qv && r.l.qv[Q[0]]; return v ?? null; }],
  read: [-1, (r, c) => c.kinds ? c.kinds[0] : null], spont: [-1, (r, c) => c.kinds ? c.kinds[1] : null],
  media: [-1, (r, c) => c.kinds ? c.kinds[2] : null], test: [-1, (r, c) => c.kinds ? +hasTest(r.l) : null], flores: [-1, r => +inFlores(r.l)],
  data: [-1, r => (plan.t === 'mt' ? r.l.ps : r.l.ww) || 0], short: [-1, (r, c) => c.short],
  total: [-1, (r, c) => c.kinds ? trainHours(c.kinds) : null],
  ready: [-1, r => { const v = isReady(r.l); return v == null ? null : +v; }],
};
function planSorted(rows, T, sl) {
  const S = PLAN_SORTS[plan.s] || PLAN_SORTS.reach, dir = plan.d || S[0];
  const keyed = rows.map(r => ({ r, v: S[1](r, planCells(r, T, sl)) }));
  keyed.sort((a, b) => (a.v == null) - (b.v == null) || (a.v == null ? 0 : (typeof a.v === 'string' ? a.v.localeCompare(b.v, 'en', { ignorePunctuation: true, sensitivity: 'base' }) : a.v - b.v) * dir) || b.r.r5 - a.r.r5);
  return keyed.map(x => x.r);
}
function psBtn(key, label) {
  const on = plan.s === key, S = PLAN_SORTS[key], dir = plan.d || S[0];
  return `<button type="button" class="sort" data-psort="${key}" aria-pressed="${on}" title="Sort column${on ? ' (select again to reverse)' : ''}">${label}<span class="arr" aria-hidden="true">${on ? (dir > 0 ? '▲' : '▼') : ''}</span></button>`;
}
const psAria = key => plan.s === key ? ` aria-sort="${(plan.d || PLAN_SORTS[key][0]) > 0 ? 'ascending' : 'descending'}"` : '';
function planSortClick(key) {
  if (plan.s === key) plan.d = -(plan.d || PLAN_SORTS[key][0]);
  else { plan.s = key; plan.d = 0; }
  if (plan.d === PLAN_SORTS[key][0]) plan.d = 0;  // the column's own default direction needs no setting
}
function planHead(T, P, who, scopeName, sl) {
  const voice = PLAN_VOICE.has(plan.t), U = PLAN_TARGETS[planUnit(plan.t)];
  const data = voice
    ? `<th class="num pc-need" title="Read, spontaneous and media hours combined (excluding test sets)"${psAria('total')}>${psBtn('total', 'Speech hours')}</th><th class="pc-fl pc-test"${psAria('test')} title="Covered by a public speech test set (FLEURS or Common Voice)">${psBtn('test', 'Test set')}</th><th class="pc-fl pc-flo"${psAria('flores')} title="Covered by FLORES+ (~2,000 professionally translated evaluation sentences)">${psBtn('flores', 'In FLORES')}</th>`
    : `<th class="num pc-h"${psAria('data')}>${psBtn('data', plan.t === 'mt' ? 'Sentence pairs with English' : 'Words of web text')}</th>`;
  return `<table class="plantab"><thead><tr><th class="num pc-n">#</th><th class="pc-lang"${psAria('name')}>${psBtn('name', 'Language')}</th><th class="pc-code"${psAria('code')}>${psBtn('code', 'Code')}</th><th class="pc-code"${psAria('script')}>${psBtn('script', 'Script')}</th><th class="pc-cty"${psAria('countries')}>${psBtn('countries', 'Countries')}</th><th class="num pc-var"${psAria('vars')}>${psBtn('vars', 'Varieties')}</th><th class="num pc-now"${psAria('reach')}>${psBtn('reach', 'Online in 5&nbsp;yrs')}</th><th class="pc-mod"${psAria('models')}>${psBtn('models', 'Open models')}</th>${PLAN_QCOL[plan.t] ? `<th class="num pc-q"${psAria('qual')}>${psBtn('qual', PLAN_QCOL[plan.t][1])}</th>` : ''}${data}${voice ? ''
    : `<th class="num pc-need" title="Additional open data needed to reach ${esc(magn(planTarget()))} ${esc(U.label)}"${psAria('short')}>${psBtn('short', `Short of ${esc(magn(planTarget()))}`)}</th>`}${READY[plan.t] ? `<th class="pc-fl pc-rdy" title="${esc(READY[plan.t][1])}"${psAria('ready')}>${psBtn('ready', 'Ready to build')}</th>` : ''}</tr></thead>`;
}
function planRow(r, i, T, sl) {
  const c = planCells(r, T, sl), l = r.l, voice = PLAN_VOICE.has(plan.t);
  const share = vOnline5(l)[1];
  const onCell = `${people(r.r5)}${share ? ` <span class="pct p${pctBand(share)}">(${Math.round(share * 100)}%)</span>` : ''}`;
  const h = v => v >= 0.05 ? hShort(v) : '—';
  // the hours' sources and how far they are from the target, on hover over the total
  const tip = [0, 1, 2].map(k => speechSources(l, k)).filter(Boolean).concat(c.short ? `${hShort(c.short)} hours short of ${magn(planTarget())} target` : `Meets ${magn(planTarget())}-hour target`).join('; ');
  const data = voice ? `<td class="num${trainHours(c.kinds) >= 0.05 ? ' pc-src' : ''}" title="${esc(tip)}">${h(trainHours(c.kinds))}</td><td class="pc-fl"${(t => t ? ` title="${esc(t)}"` : '')([c.kinds[3] >= 0.05 ? 'FLEURS' : '', flag(l, 'c') ? 'Common Voice' : ''].filter(Boolean).join(', '))}>${hasTest(l) ? '<span aria-label="yes">✓</span>' : '<span class="muted" aria-label="no">—</span>'}</td><td class="pc-fl">${inFlores(l) ? '<span aria-label="yes">✓</span>' : '<span class="muted" aria-label="no">—</span>'}</td>`
    : `<td class="num">${(plan.t === 'mt' ? l.ps : l.ww) ? big(plan.t === 'mt' ? l.ps : l.ww) : '—'}</td>`;
  return `<tr><td class="num">${i + 1}</td><td class="pc-ln">${slButton(l)}<a href="${LH(l.code)}" title="${esc([famName(l), branchName(l)].filter(Boolean).join(' › '))}">${esc(l.name)}</a></td><td class="pc-m">${l.code}</td><td class="pc-m">${c.scripts.join(' ') || '—'}</td><td class="pc-m" title="${esc(c.locales.join(' '))}">${planCodes(c.countries, l)}</td><td class="num">${l.nv || '<span class="muted">—</span>'}</td><td class="num">${onCell}</td><td class="small">${esc(c.models)}</td>${PLAN_QCOL[plan.t] ? `<td class="num">${c.qual}</td>` : ''}${data}${voice ? ''
    : `<td class="num${c.short ? '' : ' muted'}">${esc(c.need)}</td>`}${READY[plan.t] ? `<td class="pc-fl">${isReady(l) ? '<span aria-label="yes">✓</span>' : '<span class="muted" aria-label="no">—</span>'}</td>` : ''}</tr>`;
}
const planRecognised = P => `${P.supported.size.toLocaleString()} recognised${P.unknown.length ? `; not recognised: ${esc(P.unknown.slice(0, 12).join(', '))}${P.unknown.length > 12 ? ' …' : ''}` : ''}.`;
function planTable(P, scopeName) {
  const shown = planSorted(P.rows, P.T, false).slice(0, plan.n);
  return `<section class="chart" id="pl-table">
      <div class="plan-tablehead"><h3 class="oneline">${esc(P.T.label)}: languages to add${scopeName !== 'the world' ? ` in ${esc(scopeName)}` : ''}</h3><span>${slChip()} <button type="button" class="chip" id="pl-csv">Download CSV</button> <button type="button" class="chip" id="pl-link">Copy link</button></span></div>
      <div class="tablebox">${planHead(P.T, P, 'people online', scopeName, false)}
      <tbody>${shown.map((r, i) => planRow(r, i, P.T, false)).join('')}</tbody></table></div>
      ${P.rows.length > shown.length ? `${P.rows.length - shown.length > 100 ? '<button type="button" class="chip more" id="pl-more">Show 100 more</button> ' : ''}<button type="button" class="chip more" id="pl-all">Show all ${P.rows.length.toLocaleString()}</button>` : ''}
    </section>`;
}
function wirePlanTable(P, redraw) {
  $('#pl-table').querySelectorAll('[data-psort]').forEach(b => b.onclick = () => { planSortClick(b.dataset.psort); redraw(); });
  if ($('#pl-more')) $('#pl-more').onclick = () => { plan.n += 100; redraw(); };
  if ($('#pl-all')) $('#pl-all').onclick = () => { plan.n = P.rows.length; redraw(); };
  $('#pl-csv').onclick = () => {
    const blob = new Blob([planCSV(P)], { type: 'text/csv' }), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `ltdi-plan-${plan.t}.csv`; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 0);
  };
  $('#pl-link').onclick = async e => {
    const url = location.href.split('#')[0] + planHash();
    try { await navigator.clipboard.writeText(url); flash(e.target, 'Link copied'); } catch (err) { flash(e.target, 'Copy the address bar'); }
  };
}
function planPage() {
  if (location.hash !== planHash()) history.replaceState(history.state, '', planHash());  // the filters in view, in the address from the start
  const P = planRows(), T = P.T;
  // by provider, alphabetically (open source last), then product
  const svcOpts = [...(T.consumer || []), ...(T.regional || []), ...(T.open || [])].filter(id => SVC[id])
    .sort((a, b) => PROV_ORDER.indexOf(SVC[a][2]) - PROV_ORDER.indexOf(SVC[b][2]) || SVC[a][0].localeCompare(SVC[b][0]))
    .map(id => `<option value="svc:${id}"${plan.from === 'svc:' + id ? ' selected' : ''}>${esc(SVC[id][0])}${SVC[id][1] ? ` · ${esc(SVC[id][1])}` : ''}</option>`).join('');
  const scopeName = countrySel.size ? [...countrySel].map(c => COUNTRY_NAMES[c]).join(', ') : regionSel.size ? [...regionSel].join(', ') : 'the world';

  $('#view').innerHTML = `
    <div class="controls">${filterBar('pl')}
      <button type="button" class="reset" id="plresetf"${!anyFilter() ? ' hidden' : ''}>Reset filters</button>
    </div>
    <div class="viewbar">
      <select id="pl-from" aria-label="Starting from" title="Languages you already support. The table ranks remaining languages by projected online speakers in five years.">${plan.picked ? '' : '<option value="" selected disabled hidden>Starting from well-served languages</option>'}<option value="none"${plan.from === 'none' ? ' selected' : ''}>Starting from nothing</option><option value="under"${plan.picked && plan.from === 'under' ? ' selected' : ''} title="Languages offered by most worldwide services, better than Low quality, and either Medium+ overall or backed by sufficient open data">Starting from well-served languages</option><option value="list"${plan.from === 'list' ? ' selected' : ''}>Starting from a list I paste</option><optgroup label="Starting from this list">${svcOpts}</optgroup></select>
      <select id="pl-t" aria-label="Technology">${PLAN_TECHS.map(k => `<option value="${k}"${plan.t === k ? ' selected' : ''}>${esc(CFG.tech.technologies[k].label)}</option>`).join('')}</select>
      <label class="switch" title="Include spoken varieties whose speakers mostly read and write a major standard (e.g. Wu, Egyptian Arabic, Bhojpuri)"><input type="checkbox" role="switch" id="pl-ex"${plan.ex ? '' : ' checked'}><span class="track" aria-hidden="true"></span>Include varieties of major languages</label>
      <label class="switch" title="Count only commercially licensed open data and models"><input type="checkbox" role="switch" id="pl-com"${plan.com ? ' checked' : ''}><span class="track" aria-hidden="true"></span>Commercially usable data and models only</label>
    </div>
    ${plan.from === 'list' ? `<div class="plan-paste"><textarea id="pl-codes" rows="3" placeholder="Paste languages you already support (codes or names separated by commas, tabs or new lines, e.g. en, es, yo, Hausa) to prioritise which to add next.">${esc(plan.codes)}</textarea>
      <p class="note" id="pl-rec">${planRecognised(P)}</p></div>` : ''}
    ${planTable(P, scopeName)}`;
  const redraw = () => { history.replaceState(history.state, '', planHash()); const y = scrollY; planPage(); scrollTo(0, y); };
  $('#pl-t').onchange = e => { plan.t = e.target.value; if (plan.from.startsWith('svc:')) plan.from = 'under'; plan.n = 100; redraw(); };
  $('#pl-from').onchange = e => { plan.from = e.target.value; plan.picked = true; plan.n = 100; redraw(); };
  $('#pl-ex').onchange = e => { plan.ex = !e.target.checked; redraw(); };
  $('#pl-com').onchange = e => { plan.com = e.target.checked; redraw(); };
  $('#plresetf').onclick = () => { clearFilters(); plan.n = 100; redraw(); };
  wirePlanTable(P, redraw);
  // a pasted or typed list applies as it's typed (after a short pause), redrawing the table and the
  // recognised line only, so the box keeps its focus (and a phone its keyboard)
  const ta = $('#pl-codes');
  if (ta) {
    let timer;
    ta.oninput = () => { clearTimeout(timer); timer = setTimeout(() => {
      if (!ta.isConnected || ta.value === plan.codes) return;  // moved on to another view, or nothing changed
      plan.codes = ta.value; plan.n = 100; history.replaceState(history.state, '', planHash());
      const Q = planRows();
      $('#pl-rec').innerHTML = planRecognised(Q);
      $('#pl-table').outerHTML = planTable(Q, scopeName);
      wirePlanTable(Q, redraw); markScrollables();
    }, 350); };
  }
  wireFilters('pl', redraw);
}

// Compare: which languages providers support now. Either one technology across several providers
// (Google and Apple speech-to-text), or one provider across several technologies; never both at once.
// Each provider counts by its main product for a technology (charts-map.js: mainIds), as on Charts.
const CMP_MAIN = Object.entries(CFG.tech.technologies).filter(([, t]) => !t.secondary).map(([k]) => k);
const cmp = { m: 'p', t: 'llm', provs: null, p: 'google', techs: null, diff: false, none: false, n: 100, langs: null };  // langs: the shortlist's, from its Compare link
const cmpProvName = p => PROV_ALL[p] || p;
const cmpIds = (t, p) => mainIds(CFG.tech.technologies[t], p);
// The providers with a main product for a technology, and the technologies a provider has one for
const cmpProvsFor = t => Object.keys(PROV_ALL).filter(p => cmpIds(t, p).length);
const cmpTechsFor = p => Object.keys(CFG.tech.technologies).filter(t => cmpIds(t, p).length);
// To start with, the two providers whose main products cover the most languages for the technology
// (companies only: open source isn't one provider)
const cmpTopTwo = t => cmpProvsFor(t).filter(p => p !== 'open')
  .map(p => [p, LANGS.filter(l => cmpLevel(l, t, p) !== 'none').length]).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([p]) => p);
// The table's columns: [technology, provider] pairs
function cmpCols() {
  if (cmp.m === 'p') return (cmp.provs ??= cmpTopTwo(cmp.t)).filter(p => cmpIds(cmp.t, p).length).map(p => [cmp.t, p]);
  // to start with, the provider's main technologies, or all it has where it has none of those (ABBYY: OCR)
  const main = CMP_MAIN.filter(t => cmpIds(t, cmp.p).length), techs = cmp.techs || (main.length ? main : cmpTechsFor(cmp.p));
  return techs.filter(t => cmpIds(t, cmp.p).length).map(t => [t, cmp.p]);
}
// full: every main product offers it; part: some of them do (Google's Cloud and Gboard, say)
function cmpLevel(l, t, p) {
  const ids = cmpIds(t, p), n = ids.filter(id => l._offers.has(id)).length;
  return n === ids.length ? 'full' : n ? 'part' : 'none';
}
const cmpProducts = (t, p) => cmpIds(t, p).map(id => [SVC[id][0], SVC[id][1]].filter(Boolean).join(' ')).join(', ');

function cmpHash() {
  const q = cmp.m === 'p' ? `m=p&t=${cmp.t}&c=${(cmp.provs ??= cmpTopTwo(cmp.t)).join('.')}` : `m=t&p=${cmp.p}${cmp.techs ? `&c=${cmp.techs.join('.')}` : ''}`;
  const f = filterParams(false, 'ctry').toString().replace(/%2C/g, ',').replace(/%7C/g, '|');  // the filters too (ctry: c is the columns here)
  return `#compare?${q}${cmp.diff ? '&d=1' : ''}${cmp.none ? '&n=1' : ''}${cmp.langs ? `&l=${[...cmp.langs].join(',')}` : ''}${f ? '&' + f : ''}`;
}
function cmpFromHash(h) {
  const q = new URLSearchParams(h.split('?')[1] || '');
  filtersFromHash(h, 'ctry', false, q.has('m'));  // a link with its settings (m=...) sets the filters too
  cmp.diff = q.get('d') === '1';
  cmp.none = q.get('n') === '1';
  if (q.has('l') || q.has('m')) { const ls = (q.get('l') || '').split(',').filter(c => BY[c]); cmp.langs = ls.length ? new Set(ls) : null; }
  if (q.get('m') === 't') {
    cmp.m = 't';
    if (PROV_ALL[q.get('p')]) cmp.p = q.get('p');
    cmp.techs = q.get('c') ? q.get('c').split('.').filter(t => CFG.tech.technologies[t]) : null;
  } else if (q.get('m') === 'p') {
    cmp.m = 'p';
    if (CFG.tech.technologies[q.get('t')] && cmpProvsFor(q.get('t')).length) cmp.t = q.get('t');
    cmp.provs = q.get('c') != null ? q.get('c').split('.').filter(p => PROV_ALL[p]) : null;
  }
}

function cmpRows(cols) {
  const rows = [];
  for (const l of LANGS) {
    if (!inView(l) || (cmp.langs && !cmp.langs.has(l.code))) continue;
    const lv = cols.map(([t, p]) => cmpLevel(l, t, p));
    // differences only: languages the columns don't all agree on (with one column, all of its languages)
    // with the switch on, the languages none of them supports too: where none of them is yet
    if ((cmp.none || lv.some(v => v !== 'none')) && (!cmp.diff || cols.length < 2 || lv.some(v => v !== lv[0]))) rows.push({ l, lv });
  }
  return rows.sort((a, b) => (vSpk(b.l) || 0) - (vSpk(a.l) || 0) || a.l.name.localeCompare(b.l.name));
}
const CMP_MARK = { full: '<span class="cm-on" aria-label="Offered">✓</span>', part: '<span class="cm-part" aria-label="In some products">Some</span>', none: '<span class="muted" aria-label="Not found">–</span>' };

// Where one of the provider's main products for it is measured: the best one's figure, with its label's square, in
// place of the tick
const cmpRated = ([t]) => t !== 'llm' && DATA.quality_order.includes(t);
const cmpMeasured = (l, [t, p]) => bestMeasured(l, cmpIds(t, p));
const cmpMark = (l, col, v) => { const m = cmpMeasured(l, col); return m ? `<span class="ql q-${m.band}"><i aria-hidden="true"></i>${m.text}<span class="sr">, ${qualityName(m.band)}</span></span>` : CMP_MARK[v]; };

function comparePage() {
  if (location.hash !== cmpHash()) history.replaceState(history.state, '', cmpHash());  // the filters in view, in the address from the start
  const cols = cmpCols(), rows = cmpRows(cols), shown = rows.slice(0, cmp.n);
  const count = i => rows.filter(r => r.lv[i] !== 'none').length;
  const head = ([t, p], i) => {
    const label = cmp.m === 'p' ? esc(cmpProvName(p)) : `${TICON[t] || ''}${esc(CFG.tech.technologies[t].label)}`;
    return `<th class="cm-col${cmp.m === 't' ? ' cm-tech' : ''}" title="${esc(cmpProducts(t, p))}"><span class="cm-h"><span class="cm-n">${label}</span><button type="button" class="cm-x" data-cmx="${i}" aria-label="Remove ${esc(cmp.m === 'p' ? cmpProvName(p) : CFG.tech.technologies[t].label)}">×</button></span><small>${count(i).toLocaleString()} language${count(i) === 1 ? '' : 's'}</small></th>`;
  };
  const addable = cmp.m === 'p' ? cmpProvsFor(cmp.t).filter(p => !cmp.provs.includes(p)).map(p => [p, cmpProvName(p)])
    : cmpTechsFor(cmp.p).filter(t => !cols.some(c => c[0] === t)).map(t => [t, CFG.tech.technologies[t].label]);
  // always there, so nothing beside it moves; with nothing left to add, disabled
  const add = `<select id="cm-add" aria-label="${cmp.m === 'p' ? 'Add a provider' : 'Add a technology'}"${addable.length ? '' : ' disabled'}><option value="">${cmp.m === 'p' ? 'Add a provider' : 'Add a technology'}</option>${addable.map(([k, n]) => `<option value="${k}">${esc(n)}</option>`).join('')}</select>`;
  const what = cmp.m === 'p' ? `<select id="cm-t" aria-label="Technology">${Object.entries(CFG.tech.technologies).filter(([k]) => cmpProvsFor(k).length).map(([k, t]) => `<option value="${k}"${k === cmp.t ? ' selected' : ''}>${esc(t.label)}</option>`).join('')}</select>`
    : `<select id="cm-p" aria-label="Provider">${Object.entries(PROV).map(([k, n]) => `<option value="${k}"${k === cmp.p ? ' selected' : ''}>${esc(n)}</option>`).join('')}</select>`;
  $('#view').innerHTML = `
    <div class="controls">${filterBar('cm')}
      <button type="button" class="reset" id="cmresetf"${!anyFilter() && !cmp.langs ? ' hidden' : ''}>Reset filters</button></div>
    <div class="viewbar"><select id="cm-m" aria-label="Compare"><option value="p"${cmp.m === 'p' ? ' selected' : ''}>Compare providers</option><option value="t"${cmp.m === 't' ? ' selected' : ''}>Compare technologies</option></select>
        ${what}${add}<label class="switch" title="Show only languages where columns differ"><input type="checkbox" role="switch" id="cm-diff"${cmp.diff ? ' checked' : ''}><span class="track" aria-hidden="true"></span>Show differences only</label><label class="switch"><input type="checkbox" role="switch" id="cm-none"${cmp.none ? ' checked' : ''}><span class="track" aria-hidden="true"></span>Include unsupported languages</label></div>
    <section class="chart">
      <div class="plan-tablehead"><h3>${esc(cmp.m === 'p' ? CFG.tech.technologies[cmp.t].label : cmpProvName(cmp.p))}: ${esc(`${cmp.langs ? 'shortlisted ' : ''}${filterScope()}`)} by ${cmp.m === 'p' ? 'provider' : 'technology'}</h3><span>${slChip()} <button type="button" class="chip" id="cm-csv">Download CSV</button> <button type="button" class="chip" id="cm-link">Copy link</button></span></div>
      <div class="legend">${qualityKey}<span><span class="cm-on" aria-hidden="true">✓</span>Offered</span></div>
      <div class="tablebox"><table class="plantab cmptab"><thead><tr><th class="num pc-n">#</th><th class="pc-lang">Language</th><th class="pc-code">Code</th><th class="num cm-spk">Speakers</th>${cols.map(head).join('')}</tr></thead>
      <tbody>${shown.map((r, i) => `<tr><td class="num">${i + 1}</td><td class="pc-ln"><a href="${LH(r.l.code)}" title="${esc(r.l.name)}">${esc(r.l.name)}</a></td><td class="pc-m">${r.l.code}</td><td class="num">${vSpk(r.l) ? people(vSpk(r.l)) : '—'}</td>${r.lv.map((v, j) => `<td class="cm-c"${v === 'part' ? ` title="${esc(cmpPartTitle(r.l, cols[j]))}"` : ''}>${cmpMark(r.l, cols[j], v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
      ${!cols.length ? `<p class="note">Add a ${cmp.m === 'p' ? 'provider' : 'technology'} to compare.</p>` : rows.length > shown.length ? `${rows.length - shown.length > 100 ? '<button type="button" class="chip more" id="cm-more">Show 100 more</button> ' : ''}<button type="button" class="chip more" id="cm-all">Show all ${rows.length.toLocaleString()}</button>` : ''}
    </section>`;
  const redraw = () => { history.replaceState(history.state, '', cmpHash()); const y = scrollY; comparePage(); scrollTo(0, y); };
  $('#cm-m').onchange = e => { cmp.m = e.target.value; cmp.n = 100; redraw(); };
  $('#cm-diff').onchange = e => { cmp.diff = e.target.checked; cmp.n = 100; redraw(); };
  $('#cm-none').onchange = e => { cmp.none = e.target.checked; cmp.n = 100; redraw(); };
  $('#cmresetf').onclick = () => { clearFilters(); cmp.langs = null; cmp.n = 100; redraw(); };
  if ($('#cm-t')) $('#cm-t').onchange = e => { cmp.t = e.target.value; cmp.provs = null; cmp.n = 100; redraw(); };
  if ($('#cm-p')) $('#cm-p').onchange = e => { cmp.p = e.target.value; cmp.techs = null; cmp.n = 100; redraw(); };
  if ($('#cm-add')) $('#cm-add').onchange = e => {
    const k = e.target.value;
    if (!k) return;
    if (cmp.m === 'p') cmp.provs = [...cmp.provs, k]; else cmp.techs = [...cols.map(c => c[0]), k];
    redraw();
  };
  $('#view').querySelectorAll('[data-cmx]').forEach(b => b.onclick = () => {
    const i = +b.dataset.cmx;
    if (cmp.m === 'p') cmp.provs = cmp.provs.filter(p => p !== cols[i][1]); else cmp.techs = cols.map(c => c[0]).filter((_, j) => j !== i);
    redraw();
  });
  if ($('#cm-more')) $('#cm-more').onclick = () => { cmp.n += 100; redraw(); };
  if ($('#cm-all')) $('#cm-all').onclick = () => { cmp.n = rows.length; redraw(); };
  $('#cm-csv').onclick = () => {
    const name = ([t, p]) => cmp.m === 'p' ? cmpProvName(p) : CFG.tech.technologies[t].label;
    download(csvText([['Language', 'Code', 'Speakers', ...cols.flatMap(c => cmpRated(c) ? [name(c), `${name(c)} score`, `${name(c)} quality`] : [name(c)])],
      ...rows.map(r => [r.l.name, r.l.code, Math.round(vSpk(r.l) || 0), ...r.lv.flatMap((v, j) => {
        const on = { full: 'yes', part: 'some', none: '' }[v], m = cmpMeasured(r.l, cols[j]);
        return !cmpRated(cols[j]) ? [on] : [on, m ? m.text : '', m ? qualityName(m.band) : on ? qualityName('none') : ''];
      })])]), `ltdi-compare-${cmp.m === 'p' ? cmp.t : cmp.p}.csv`);
  };
  $('#cm-link').onclick = async e => {
    try { await navigator.clipboard.writeText(location.href.split('#')[0] + cmpHash()); flash(e.target, 'Link copied'); } catch (err) { flash(e.target, 'Copy the address bar'); }
  };
  wireFilters('cm', redraw);
}
// "In some of its products": which of them offer it
function cmpPartTitle(l, [t, p]) {
  const ids = cmpIds(t, p);
  return ids.map(id => `${[SVC[id][0], SVC[id][1]].filter(Boolean).join(' ')}: ${l._offers.has(id) ? 'offered' : 'not found'}`).join('\n');
}
// Quality: every result of LTDI's own evaluations in one table (data/quality.json, build_site.quality_table),
// one technology at a time: a row per language, service and test set. Language models have the published
// results their pages show: each model's BOUQuET translation and Global PIQA accuracy. The columns are the same in number,
// order and width for every technology; only the two scores' headings change.

let QD = null, QDP;
// for the router: the results' loading, or nothing once they're here
const qualityPending = () => QD ? null : qualityData();
const qualityData = () => QDP ??= getJSON(`data/quality.json?v=${DATA.v}`).catch(() => { QDP = null; return null; }).then(d => (QD = d && prepare(d)));
const QT = ['all', 'mt', 'speech_input', 'ocr', 'langid', 'llm'];  // all: every technology, one headline figure each
const QT_LABEL = k => k === 'all' ? 'All technologies' : CFG.tech.technologies[k].label;
// in the all view, the second score's column names each row's technology, and a language's rows follow the
// Technology menu's order (translation, speech-to-text, OCR, language ID, language models)
const QT_TECH = { mt: 'Translation', speech_input: 'Speech-to-text', ocr: 'OCR', langid: 'Language ID', llm: 'Language models' };
const techOrder = r => QT.indexOf(r.t);
const TEST_NAME = { flores: 'FLORES+', bouquet: 'BOUQuET', ntrex: 'NTREX-128', salt31: 'SALT-31', fleurs: 'FLEURS', global_piqa: 'Global PIQA' };
const TEST_ORDER = Object.keys(TEST_NAME);
const BAND = { g: 'good', f: 'fair', l: 'low' };
// who ran the evaluation: language models' results are published ones, the rest LTDI's own
const evaluator = r => r.t !== 'llm' ? 'LTDI' : r.test === 'bouquet' ? 'Meta (BOUQuET leaderboard)' : 'Global PIQA authors';
// the two scores' headings, and how a score reads in its cell
const HEADS = { mt: ['Into English', 'Into the language'], speech_input: ['Error rate', 'Without marks'], ocr: ['Error rate', 'Without marks'], langid: ['F1', 'Recall'], llm: ['Score', 'Into the language'], all: ['Score', 'Technology'] };
const LOWER_BETTER = t => t === 'speech_input' || t === 'ocr';
const UNIT = { wer: 'WER', cer: 'CER' };
// a language model's score names its measure, since the column holds two: "55.9 chrF++" (BOUQuET, into English) or "96%" (Global PIQA)
// translation's first figure names its measure in every view ("57.4 chrF++"); in the all view every headline figure
// does: "55.2 chrF++", "F1 99.1"
const fmt = (r, v, first) => v == null ? '—' : LOWER_BETTER(r.t) ? `${v.toFixed(1)}%${first ? ` ${UNIT[r.measure] || ''}` : ''}`
  : r.measure === 'accuracy' ? `${Math.round(v)}%` : (r.t === 'llm' || r.t === 'mt') && first ? `${v.toFixed(1)} chrF++`
  : r.t === 'langid' && first && qt.t === 'all' ? `F1 ${v.toFixed(1)}` : v.toFixed(1);
const MAKERS = { deepseek: 'DeepSeek', moonshot: 'Moonshot AI' };  // language models' makers the site has no other services from
const provName = p => p === 'open' ? 'Open source' : PROV[p] || MAKERS[p] || p;
const svcName = id => { const [name, kind] = SVC[id] || [id, '']; return /^open/i.test(kind || '') ? `${name} (open)` : name; };  // a language model: its own name
const DATE = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const showDate = d => { const t = Date.parse(d); return /^\d{4}$/.test(d) || isNaN(t) ? d : DATE.format(t); };  // a published result's year alone

function prepare(d) {
  const rows = d.rows.filter(x => BY[x[0]]).map(([lang, t, svc, model, test, measure, v, ci, measure2, v2, ci2, n, nUnit, date, url, b, maker]) => ({
    l: BY[lang], t, svc: svc || d.models[model], prov: maker || (SVC[svc] || [])[2] || '', model: d.models[model], test, measure, v, ci, measure2, v2, ci2, n, nUnit, date, url: d.urls[url], band: BAND[b] || ''
  }));
  // English has no translation results, since translation is measured into English: one row says so
  if (BY.en) rows.push({ l: BY.en, t: 'mt', svc: '', prov: '', model: '', test: '', measure: '', v: null, ci: null, v2: null, date: '', band: 'na', none: true });
  return { rows };
}

// name: a language's name typed in the search box, which narrows the table as on the Ranking (as typed, for the box)
const qt = { t: 'all', p: '', s: '', q: '', o: 'spk', d: -1, n: 100, name: '' };
function qtHash() {
  const q = new URLSearchParams({ t: qt.t });
  if (qt.p) q.set('p', qt.p);
  if (qt.s) q.set('s', qt.s);
  if (qt.q) q.set('q', qt.q);
  if (qt.o !== 'spk' || qt.d !== -1) { q.set('o', qt.o); q.set('d', qt.d > 0 ? 'asc' : 'desc'); }
  for (const [k, v] of filterParams(false)) q.set(k, v);
  return '#quality?' + q.toString().replace(/%2C/g, ',').replace(/%7C/g, '|');
}
function qtFromHash(h) {
  const q = new URLSearchParams(h.split('?')[1] || '');
  filtersFromHash(h, 'c', false, q.has('t'));  // a link with its settings (t=...) sets the filters too
  if (!q.has('t')) return;
  qt.t = QT.includes(q.get('t')) ? q.get('t') : 'all';
  qt.p = q.get('p') || ''; qt.s = TEST_NAME[q.get('s')] ? q.get('s') : ''; qt.q = BAND[q.get('q')] ? q.get('q') : '';
  qt.o = QT_SORTS[q.get('o')] ? q.get('o') : 'spk'; qt.d = q.get('d') === 'asc' ? 1 : -1; qt.n = 100;
}

// Sorting: by speakers to start with, most first; a score's column puts the best first
const band3 = r => ['good', 'fair', 'low'].indexOf(r.band);
const qtBetter = (r, v) => v == null ? null : LOWER_BETTER(r.t) ? -v : v;
const QT_SORTS = {
  lang: r => r.l.name, code: r => r.l.code, spk: r => vSpk(r.l) || 0, prov: r => provName(r.prov), svc: r => svcName(r.svc),
  s1: r => qtBetter(r, r.v), s2: r => qt.t === 'all' ? techOrder(r) : qtBetter(r, r.v2), ci: r => r.ci, q: r => r.band ? -band3(r) : null, test: r => TEST_ORDER.indexOf(r.test), date: r => r.date
};
const FIRST = { lang: 1, code: 1, prov: 1, svc: 1, test: 1, ci: 1, s2: 1 };  // ascending at first; the rest best or most first
function sorted(rows) {
  const key = QT_SORTS[qt.o], d = qt.d;
  // ties: a language's rows together, technology by technology, the best first (by label, then score)
  const rank = r => r.band ? band3(r) : 3, score = r => qtBetter(r, r.v) ?? -1e9;
  const tie = (a, b) => (vSpk(b.l) || 0) - (vSpk(a.l) || 0) || a.l.name.localeCompare(b.l.name) || techOrder(a) - techOrder(b)
    || rank(a) - rank(b) || score(b) - score(a) || provName(a.prov).localeCompare(provName(b.prov)) || svcName(a.svc).localeCompare(svcName(b.svc)) || TEST_ORDER.indexOf(a.test) - TEST_ORDER.indexOf(b.test);
  return rows.map(r => [key(r), r]).sort(([x, a], [y, b]) => {
    // scores compare only within a technology: in the all view, technology by technology
    if (qt.t === 'all' && qt.o === 's1' && a.t !== b.t) return techOrder(a) - techOrder(b);
    if (x == null || y == null) return x == null && y == null ? tie(a, b) : x == null ? 1 : -1;  // no value: last either way
    return (typeof x === 'string' ? x.localeCompare(y) : x - y) * d || tie(a, b);
  }).map(([, r]) => r);
}
const qtSortBtn = (key, label) => {
  const on = qt.o === key;
  return `<button type="button" class="sort" data-qsort="${key}" aria-pressed="${on}" title="Sort column${on ? ' (select again to reverse)' : ''}">${label}<span class="arr" aria-hidden="true">${on ? (qt.d > 0 ? '▲' : '▼') : ''}</span></button>`;
};

function qualityPage(first = true) {
  if (!QD) {
    $('#view').innerHTML = '';
    qualityData().then(d => { if (location.hash.startsWith('#quality')) d ? qualityPage() : ($('#view').innerHTML = '<section class="chart"><p class="note">The results couldn’t be loaded. Try again later.</p></section>'); });
    return;
  }
  if (location.hash !== qtHash()) history.replaceState(history.state, '', qtHash());
  const all = qt.t === 'all' ? QD.rows : QD.rows.filter(r => r.t === qt.t);
  const provs = [...new Set(all.filter(r => !r.none).map(r => r.prov))].sort((a, b) => provName(a).localeCompare(provName(b)));
  const tests = TEST_ORDER.filter(s => all.some(r => r.test === s));
  if (qt.p && !provs.includes(qt.p)) qt.p = '';
  if (qt.s && !tests.includes(qt.s)) qt.s = '';
  const name = qt.name.trim();
  const rows = sorted(all.filter(r => inView(r.l) && (!qt.p || r.prov === qt.p) && (!qt.s || r.test === qt.s) && (!qt.q || r.band === BAND[qt.q]) && (!name || matches(r.l, name))));
  const shown = rows.slice(0, qt.n), [h1, h2] = HEADS[qt.t], label = QT_LABEL(qt.t);
  const opt = (v, label, cur) => `<option value="${v}"${v === cur ? ' selected' : ''}>${esc(label)}</option>`;
  const results = rows.filter(r => !r.none).length;  // English's translation row is no result
  const cell = r => `<tr><td class="pc-ln"><a href="${LH(r.l.code)}" title="${esc(r.l.name)}">${esc(r.l.name)}</a></td><td class="pc-m">${r.l.code}</td><td class="num">${vSpk(r.l) ? people(vSpk(r.l)) : '—'}</td>`
    + `<td>${r.none ? '—' : esc(provName(r.prov))}</td>${r.none ? '<td colspan="2"><em>Not scored: tests are into English</em></td>' : `<td>${esc(svcName(r.svc))}</td><td class="num">${fmt(r, r.v, true)}</td>`}${qt.t === 'all' ? `<td>${QT_TECH[r.t]}</td>` : `<td class="num">${fmt(r, r.v2, false)}</td>`}`
    + `<td class="num muted">${r.ci == null ? '—' : r.ci.toFixed(1)}</td><td>${r.none ? 'N/A' : r.band ? `<span class="ql q-${r.band}"><i aria-hidden="true"></i>${qualityName(r.band)}</span>` : '<span class="muted">—</span>'}</td>`
    + `<td>${r.none ? '—' : TEST_NAME[r.test] || esc(r.test)}</td><td>${r.none ? '—' : showDate(r.date)}</td></tr>`;
  $('#view').innerHTML = `
    <div class="controls">${filterBar('qt')}
      <button type="button" class="reset" id="qtresetf"${!anyFilter() && !name ? ' hidden' : ''}>Reset filters</button></div>
    <div class="viewbar"><select id="qt-t" aria-label="Technology">${QT.map(k => opt(k, QT_LABEL(k), qt.t)).join('')}</select>
      <select id="qt-p" aria-label="Provider">${opt('', 'All providers', qt.p)}${provs.map(p => opt(p, provName(p), qt.p)).join('')}</select>
      <select id="qt-s" aria-label="Test set">${opt('', 'All test sets', qt.s)}${tests.map(s => opt(s, TEST_NAME[s], qt.s)).join('')}</select>
      <select id="qt-q" aria-label="Quality">${opt('', 'Any quality', qt.q)}${['g', 'f', 'l'].map(k => opt(k, qualityName(BAND[k]), qt.q)).join('')}</select></div>
    <section class="chart">
      <div class="plan-tablehead"><h3 class="oneline">${esc(label)}: ${results.toLocaleString()} result${results === 1 ? '' : 's'} for ${esc(name ? filterScope('all languages').replace(/^all languages/, 'languages') : filterScope('all languages'))}${name ? ` matching “${esc(qt.name.trim())}”` : ''}</h3><span>${slChip()} <button type="button" class="chip" id="qt-csv">Download CSV</button> <button type="button" class="chip" id="qt-link">Copy link</button></span></div>
      <div class="legend">${qualityKey}</div>
      <div class="tablebox"><table class="plantab qtab"><thead><tr><th class="pc-lang">${qtSortBtn('lang', 'Language')}</th><th class="pc-code">${qtSortBtn('code', 'Code')}</th><th class="num qt-spk">${qtSortBtn('spk', 'Speakers')}</th>`
    + `<th class="qt-prov">${qtSortBtn('prov', 'Provider')}</th><th class="qt-svc">${qtSortBtn('svc', 'Service')}</th><th class="num qt-s">${qtSortBtn('s1', h1)}</th><th class="${qt.t === 'all' ? '' : 'num '}qt-s qt-s2">${qtSortBtn('s2', h2)}</th>`
    + `<th class="num qt-ci">${qtSortBtn('ci', '±')}</th><th class="qt-q">${qtSortBtn('q', 'Quality')}</th><th class="qt-test">${qtSortBtn('test', 'Test set')}</th><th class="qt-date">${qtSortBtn('date', 'Run date')}</th></tr></thead>
      <tbody>${shown.map(cell).join('')}</tbody></table></div>
      ${!rows.length ? `<p class="note">${name && !all.some(r => matches(r.l, name)) ? `No quality results for “${esc(qt.name.trim())}”.` : 'No results match these settings.'}</p>` : rows.length > shown.length ? `${rows.length - shown.length > 100 ? '<button type="button" class="chip more" id="qt-more">Show 100 more</button> ' : ''}<button type="button" class="chip more" id="qt-all">Show all ${rows.length.toLocaleString()}</button>` : ''}
    </section>`;
  const redraw = (keep = false) => { if (!keep) qt.n = 100; history.replaceState(history.state, '', qtHash()); const y = scrollY; qualityPage(false); scrollTo(0, y); };
  $('#qt-t').onchange = e => { qt.t = e.target.value; redraw(); };
  $('#qt-p').onchange = e => { qt.p = e.target.value; redraw(); };
  $('#qt-s').onchange = e => { qt.s = e.target.value; redraw(); };
  $('#qt-q').onchange = e => { qt.q = e.target.value; redraw(); };
  $('#view').querySelectorAll('[data-qsort]').forEach(b => b.onclick = () => {
    const k = b.dataset.qsort;
    if (qt.o === k) qt.d = -qt.d; else { qt.o = k; qt.d = FIRST[k] ? 1 : -1; }
    redraw(true);
  });
  $('#qtresetf').onclick = () => { clearFilters(); qt.name = ''; $('#go').value = ''; redraw(); };
  // the search box narrows the table to the languages it names, as on the Ranking (drawn once typing pauses; a
  // name with no results says so); set up
  // when the tab opens, not at each redraw, so the box keeps what's being typed
  if (first) {
    navBox('filter', 'Search for languages, technologies and more', qt.name);
    let typing;
    setNavFilter(v => {
      const q = (v || '').trim().toLowerCase();
      qt.name = q ? v : '';
      clearTimeout(typing); typing = setTimeout(() => redraw(), 120);
    });
  }
  if ($('#qt-more')) $('#qt-more').onclick = () => { qt.n += 100; redraw(true); };
  if ($('#qt-all')) $('#qt-all').onclick = () => { qt.n = rows.length; redraw(true); };
  $('#qt-csv').onclick = () => {
    const head = ['Language', 'Code', 'Speakers', 'Technology', 'Provider', 'Service', 'Model', 'Evaluated by', 'Test set', 'Measure', 'Score', 'Margin of error (95%)', 'Second measure', 'Second score', 'Second margin of error (95%)', 'Quality', 'Test items', 'Item type', 'Run date', 'Results file'];
    download(csvText([head, ...rows.filter(r => !r.none).map(r => [r.l.name, r.l.code, Math.round(vSpk(r.l) || 0), CFG.tech.technologies[r.t].label, provName(r.prov), svcName(r.svc), r.model, evaluator(r), TEST_NAME[r.test] || r.test,
      r.measure, r.v, r.ci, r.measure2, r.v2, r.ci2, r.band ? qualityName(r.band) : '', r.n, r.nUnit, r.date, r.url])]), `ltdi-quality-${qt.t}.csv`);
  };
  $('#qt-link').onclick = async e => {
    try { await navigator.clipboard.writeText(location.href.split('#')[0] + qtHash()); flash(e.target, 'Link copied'); } catch (err) { flash(e.target, 'Copy the address bar'); }
  };
  wireFilters('qt', () => redraw());
  drawTotals([...new Set(rows.filter(r => !r.none).map(r => r.l))]);  // the totals line: the languages in the table
}
// ---------------------------------------------------------------- phrase search
// Parses a short phrase ("Africa >1M with translation no speech-to-text", "India no Google translation")
// into Ranking filters (places, families, scripts, tiers, providers, speaker bounds, and per-technology
// statuses) using only the names the site already has: no external service or model.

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

// Parse a phrase into Ranking filters (supporting mixed tech statuses, speaker ranges, and providers,
// while catching negations before non-tech filters so "non-Latin script" never silently returns Latin).
function parseSearch(rawText) {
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
  // "not supported by Claude", with no technology: none of what the provider has
  if (f.provider && !techList.length && hits.some(([kind, v]) => kind === 'state' && v === 'off')) {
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
  f.any = f.region.size + f.country.size + f.family.size + f.script.size + f.tier.size + f.techRules.size + (f.provider ? 1 : 0) + (f.spkMin || f.spkMax ? 1 : 0) > 0;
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
function matchesSearch(f) {
  return l => (!f.region.size || [...f.region].some(r => l._rg.has(r)))
    && (!f.country.size || [...f.country].some(c => l._cc.has(c)))
    && (!f.tier.size || f.tier.has(tierOf(l)[0]))
    && (!f.family.size || f.family.has(String(l._gp[0])))
    && (!f.script.size || l._sc.some(s => f.script.has(s)))
    && (!f.spkMin || asSpkInView(l, f) >= f.spkMin)
    && (!f.spkMax || (!!l.speakers && asSpkInView(l, f) <= f.spkMax))  // as the Ranking: an upper limit only counts known counts
    && techMatch(l, f.techRules, f.provider || 'All');
}

function rankingHash(f) {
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
function wireSearch() {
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
function typeExamples() {
  clearTimeout(asTyping); asTyping = null;
  const inp = $('#go');
  if (!inp) return;
  const own = boxText(inp.getAttribute('aria-label') || AS_DONE);
  const home = () => ['', 'home'].includes(curRoute().split('?')[0]);
  if (!home() || matchMedia('(prefers-reduced-motion: reduce)').matches) { inp.placeholder = own; return; }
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
const sampleSearches = () => `<div class="home-asks">${SAMPLE_SEARCHES.map(e => {
  const [q, h] = Array.isArray(e) ? e : [e, '#' + rankingHash(parseSearch(e))];
  return `<a class="home-cta home-ask" href="${esc(h)}">${SS_ICON}<span>${esc(q[0].toUpperCase() + q.slice(1)).replace(/-/g, '\u2011')}</span></a>`;  // hyphens that don't break a line
}).join('')}</div>`;

// The Search guide, at #search: what the search box understands, then sample searches. An old address with a
// search in it (#search?q=…) opens what the search finds.
let asText = '';
const searchFromHash = h => { asText = new URLSearchParams(h.split('?')[1] || '').get('q') || ''; };
function searchPage() {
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
// Home: the Index at a glance (the totals, the share by tier and the speakers with no commercial service, for
// every language whatever filters are set elsewhere) and where to start: a question for each kind of visitor,
// with the views that answer it. A few searches the box understands, each opening its results.

// the technologies the opening counts as "some language technology": a commercial service for any of them
const HOME_SERVED = ['mt', 'speech_input', 'llm'];
// each card's icon, drawn in its colour beside the question
const HOME_ICON = {
  rank: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
  map: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/></svg>',
  plan: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V2.8h6V4M8.5 10l1.5 1.5 3-3M8.5 16l1.5 1.5 3-3"/></svg>',
  gaps: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/></svg>',
  quality: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 17a8 8 0 1 1 16 0"/><path d="M12 17l4-5"/><path d="M4 21h16"/></svg>',
  data: '<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="12" cy="5.5" rx="7.5" ry="2.8"/><path d="M4.5 5.5v13c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8v-13M4.5 12c0 1.5 3.4 2.8 7.5 2.8s7.5-1.3 7.5-2.8"/></svg>',
};
const HOME_START = [
  ['rank', 'How does each language rank, and which are best served?', [['Search the ranking', '#ranking']]],
  ['map', 'Where are languages spoken, and by how many people?', [['Explore the map', '#map']]],
  ['plan', 'Planning which languages to add to a product?', [['Build a plan', '#plan'], ['Compare languages', '#compare']]],
  ['gaps', 'Looking for the biggest gaps to fund or work on?', [['Find opportunities', '#opportunities'], ['Browse the charts', '#charts']]],
  ['quality', 'How good is the technology that exists?', [['See quality results', '#quality']]],
  ['data', 'Want the data itself, or to see how it’s built?', [['Download the data', '#download'], ['Read the code on GitHub', REPO_URL]]],
];

// The opening, beside the statement: one sentence a line, its figures worked out from this edition
function homeStory() {
  // the share of people is by first language (build_site), rounded down to 5%: some languages' counts include
  // second-language speakers
  const served = LANGS.filter(l => HOME_SERVED.some(k => !l.gaps[k])), world = peopleIn(LANGS)[0];
  const share = Math.floor((DATA.served_l1_share || 0) * 20) / 20, nServed = served.length;  // the other languages are of the 7,000+ in use, as the opening line says
  const round = (n, to) => (Math.round(n / to) * to).toLocaleString();
  const bil = (world / 1e9).toFixed(1).replace(/\.0$/, '');
  return [
    `Over <b>7,000</b> languages are in use by the world’s <b>${bil} billion</b> people.`,
    `Around <b>${Math.round(share * 100)}%</b> of people have access to some language technologies, like automatic translation, voice transcription or generative AI.`,
    `But they speak only <b>${Math.round(nServed / 7000 * 100)}%</b> of the world’s languages, around <b>${round(nServed, 10)}</b>.`,
    `For the other <b>${(Math.floor((7000 - nServed) / 100) * 100).toLocaleString()}+</b>, support is patchy, uneven or simply non-existent.`,
    `We track technology support and data availability for <b>${LANGS.length.toLocaleString()}</b> languages.`,
  ].map(x => `<p>${x}</p>`).join('');
}

function homePage() {
  // the totals are for every language: the places chosen on another tab are set aside while they're counted
  const saved = [[...regionSel], [...countrySel]];
  regionSel.clear(); countrySel.clear();
  const sum = rankSummary(LANGS, true);
  saved[0].forEach(r => regionSel.add(r)); saved[1].forEach(c => countrySel.add(c));
  const ARROW = '<svg viewBox="0 0 14 10" width="14" height="10" aria-hidden="true"><path d="M1 5h11M8 1l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const link = ([t, h]) => `<a class="home-cta" href="${esc(h)}"${/^https?:/.test(h) ? ' target="_blank" rel="noopener"' : ''}>${ARROW}${esc(t)}</a>`;
  $('#view').innerHTML = `<h2 class="sronly">Home</h2>
    <div class="home-hero"><p class="home-lede">The Language Technology Development Index tracks how well technology supports each language, and how much data exists to build more.</p>
      <div class="home-story">${homeStory()}</div></div>
    <h3 class="home-h">Our method</h3>
    <ul class="home-tiers">
      <li>We organise levels of technology support into tiers, from ${TIER_KEYS[0][1]} to ${TIER_KEYS.at(-1)[1]}.</li>
      <li>Most languages have partial or no support, but most people have access to some technology in their first language.</li>
      <li>Where there are gaps, we provide pointers to data and resources which can be used to improve or develop technology.</li>
    </ul>
    <div class="rsum-wrap"><div class="rsum home-sum">${sum}</div></div>
    <h3 class="home-h">Explore the data</h3>
    <div class="home-start">${HOME_START.map(([ic, q, ls]) => `<div class="home-card"><p>${HOME_ICON[ic]}${esc(q)}</p><div class="home-ctas">${ls.map(link).join('')}</div></div>`).join('')}</div>
    <h3 class="home-h">Sample searches</h3>
    ${sampleSearches()}
`;
}
// A language address that isn't a code the Index uses: its ISO 639-3 code, a code scored under it, name, own name or another name
function resolveLang(raw) {
  let q;
  try { q = decodeURIComponent(raw); } catch (e) { q = raw; }
  q = q.toLowerCase().replace(/[_+]/g, ' ').replace(/ language$/, '').trim();
  if (BY[q]) return BY[q];
  if (BY[(DATA.absorbed || {})[q]]) return BY[DATA.absorbed[q]];  // a code scored under another (azj: Azerbaijani)
  const same = s => (s || '').toLowerCase() === q || (s || '').toLowerCase().replace(/-/g, ' ') === q.replace(/-/g, ' ');
  return ALL.find(l => l.iso_639_3 === q) || ALL.find(l => same(l.name) || (l.autonym || '').split(' · ').some(same)) || ALL.find(l => altNames(l).some(same)) || null;
}
// Nothing at this address: say so, and suggest languages whose names or codes are close
function notFound(raw) {
  let q = raw;
  try { q = decodeURIComponent(raw || ''); } catch (e) { /* keep it as typed */ }
  q = (q || '').toLowerCase().replace(/[_+-]/g, ' ').replace(/ language$/, '').trim();
  // names that start with what was typed, or are a letter or two away from it (Yorba, Swahli)
  const edits = (a, b, max) => {  // edit distance, giving up past max
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let prev = [...Array(b.length + 1).keys()];
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (Math.min(...cur) > max) return max + 1;
      prev = cur;
    }
    return prev[b.length];
  };
  const names = l => [l.name, l.autonym, ...altNames(l)].filter(Boolean).map(n => n.toLowerCase());
  const near = q.length >= 3 ? ALL.filter(l => names(l).some(n => n.startsWith(q) || (q.length >= 4 && edits(q, n, q.length >= 7 ? 2 : 1) <= (q.length >= 7 ? 2 : 1))))
    .sort((a, b) => (b.speakers || 0) - (a.speakers || 0)).slice(0, 8) : [];
  $('#view').innerHTML = `<section class="chart">
    <h2 class="plan-h">${raw != null ? 'Language not found' : 'Page not found'}</h2>
    <p class="sub">${raw != null ? `No language matches <b>${esc(q || raw)}</b>. Language URLs use BCP 47 codes (ISO 639-1 where available, like <a href="/language/yo">/language/yo</a> for Yoruba, otherwise ISO 639-3) or a language name.`
      : `Nothing exists at <span class="code">${esc(location.pathname)}</span>.`} Use the search box above to find any language.</p>
    ${near.length ? `<h3 class="panel-h">Did you mean:</h3><ul class="rel-list">${near.map(l => `<li><a href="${LH(l.code)}">${esc(l.name)}</a> <span class="code">${l.code}</span> ${tierChip(l)}</li>`).join('')}</ul>` : ''}
    <p class="note"><a href="/#ranking">View all languages</a></p></section>`;
}
// Visits are counted on the public site with GoatCounter, when pages.py sets it up: no cookies and nothing
// personal, just the view's address (without a shortlist's codes or a plan's settings)
let lastCounted;
function countView() {
  const gc = window.goatcounter;
  if (!PATHS || !gc) return;
  const path = (location.pathname + location.hash).replace(/\?.*$/, '');
  if (path === lastCounted) return;
  lastCounted = path;
  const title = document.title;  // route() calls this once the view's title is set
  const send = () => window.goatcounter.count && window.goatcounter.count({ path, title });
  gc.count ? send() : addEventListener('load', send, { once: true });
}
// How many pages deep this visit is, kept with each history entry, so Back stays on the site
let depth = 0, routed = false, waited = '';
function route() {
  // Charts and Quality need data of their own: fetched first, with the page left as it is meanwhile, so the
  // view isn't drawn empty (once per address, so a failed fetch still shows the view's own message)
  const want = curRoute().split('?')[0], pending = waited !== location.href &&
    (want === 'charts' ? (HIST ? null : histData()) : want === 'quality' ? qualityPending() : null);
  if (pending) {
    const here = waited = location.href;
    document.documentElement.classList.add('loading');
    pending.then(() => { document.documentElement.classList.remove('loading'); if (location.href === here) route(); });
    return;
  }
  waited = '';
  const st = history.state;
  // an entry already visited (Back, Forward, a reload) or the visit's first page: its address is the whole story
  const revisit = !!(st && st.depth != null) || !routed;
  if (st && st.depth != null) depth = st.depth;
  else { depth = routed ? depth + 1 : 0; history.replaceState({ ...(st || {}), depth }, ''); }
  const wasRouted = routed;
  routed = true;
  let missing;  // set when the address names nothing: the language asked for, or null for any other path
  if (PATHS) {  // old /#lang-yo links move to /language/yo; a # view on a language's path moves home
    // (then resolved like any language address: /#lang-eng finds English, /language/en)
    if (location.hash.startsWith('#lang-')) history.replaceState(history.state, '', `/language/${location.hash.slice(6)}`);
    // /#about and /#opportunities move to the views' own pages
    else if (location.pathname === '/' && VIEW_PATH.test('/' + location.hash.slice(1))) history.replaceState(history.state, '', '/' + location.hash.slice(1));
    const lp = location.pathname.match(/^\/language\/([^/]+)\/?$/);
    if (location.hash && location.pathname !== '/') history.replaceState(history.state, '', '/' + location.hash);
    else if (lp && !BY[lp[1]]) {
      const hit = resolveLang(lp[1]);
      if (hit) history.replaceState(history.state, '', `/language/${hit.code}`); else missing = lp[1];
    } else if (location.pathname !== '/' && !lp && !VIEW_PATH.test(location.pathname)) missing = null;
  }
  const full = missing !== undefined ? '' : curRoute(), base = full.split('?')[0];
  // the views with filters in their address: the view's name alone below, the filters set from the rest
  const h = base in FILTER_VIEWS ? base : full;
  if (base in FILTER_VIEWS) filtersFromHash(full, 'c', true, revisit);
  if (base === 'opportunities') oppFromHash(full, revisit);
  let m;
  if (h !== 'map') { setMapFocus(null); setMapView(null); }
  else if (full.includes('?') && !revisit) setMapView(null);  // filters from an address (a search): framed afresh
  if (hearAudio && !hearAudio.paused) hearAudio.pause();  // a language's recording stops when its page is left
  navBox('go', 'Search for languages, technologies and more');  // each view may give the box another job
  if (missing !== undefined) notFound(missing);
  else if ((m = h.match(/^lang-([a-z0-9]+)$/)) && BY[m[1]]) language(m[1]);
  else if (m) notFound(m[1]);  // #lang-xx for a code the Index doesn't have
  else if ((m = h.match(/^compare-([a-z]+)-([a-z]+)$/))) go('lang-' + m[1]);  // comparison pages are gone: the first language
  else if (h === 'charts') charts();  // its history fetched first (above); without it, the other charts
  else if (h === 'map') mapPage();
  else if (h === 'about') about();
  else if (h === 'method') methodPage();
  else if (h === 'feedback') feedbackPage();
  else if (h === 'caveats') caveatsPage();
  else if (h === 'sources') sourcesPage();
  else if (h === 'providers') providersPage();
  else if (h === 'glossary') glossaryPage();
  else if (h === 'download') downloadPage();
  else if (h === 'opportunities') opportunities();
  else if ((m = h.match(/^opportunities-([a-z0-9]+)$/))) opportunities(m[1]);
  else if ((m = h.match(/^opp-([a-z0-9-]+)$/))) oppDetail(m[1]);
  else if (h === 'plan' || h.startsWith('plan?')) { planFromHash(h); planPage(); }
  else if (h === 'shortlist' || h.startsWith('shortlist?')) { slFromHash(h); shortlistPage(); }
  else if (h === 'compare' || h.startsWith('compare?')) { cmpFromHash(h); comparePage(); }
  else if (h === 'quality' || h.startsWith('quality?')) { qtFromHash(h); qualityPage(); }
  else if (h === 'search' || h.startsWith('search?')) { searchFromHash(h); searchPage(); }
  else if (h === '' || h === 'home') homePage();
  else ranking();
  // The Opportunities tab always opens the full list, with the filters left as they were
  const otab = document.getElementById('tab-opportunities');
  if (otab) otab.setAttribute('href', PATHS ? '/opportunities' : '#opportunities');
  const tab = missing !== undefined ? '' : h.startsWith('opp') ? 'opportunities' : h.startsWith('plan') || h.startsWith('shortlist') ? 'plan' : h === 'compare' || h.startsWith('compare?') ? 'compare' : h === 'quality' || h.startsWith('quality?') ? 'quality' : ['charts', 'map', 'about', 'feedback'].includes(h) ? h : ['providers', 'download', 'glossary', 'method', 'caveats', 'sources'].includes(h) || h === 'search' || h.startsWith('search?') ? 'about' : h === 'ranking' || h.startsWith('ranking?') ? 'ranking' : h === '' || h === 'home' ? 'home' : '';
  tipHide();
  const lm = h.match(/^lang-([a-z0-9]+)$/), TT = { map: 'Map', charts: 'Charts', opportunities: 'Opportunities', plan: 'Plan', compare: 'Compare', quality: 'Quality', about: 'About', search: 'Search guide', providers: 'For providers', download: 'Download the database', glossary: 'Glossary', method: 'How it works', caveats: 'Caveats', sources: 'Sources', feedback: 'Feedback' };
  const titleKey = ['providers', 'download', 'glossary', 'method', 'caveats', 'sources', 'feedback'].includes(h) ? h : (h === 'search' || h.startsWith('search?')) ? 'search' : tab;
  document.title = missing !== undefined || (lm && !BY[lm[1]]) ? 'Not found · Language Technology Development Index'
    : lm && BY[lm[1]] ? `${BY[lm[1]].name}: language technology support · LTDI`
    : TT[titleKey] ? `${TT[titleKey]} · Language Technology Development Index` : 'Language Technology Development Index';
  countView();
  for (const t of ['home', 'ranking', 'map', 'charts', 'opportunities', 'plan', 'compare', 'quality', 'about', 'feedback']) {
    const a = document.getElementById('tab-' + t);
    if (a) t === tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  }
  // in the About menu, the page open (the search guide's address carries its search)
  const page = h === 'search' || h.startsWith('search?') ? 'search' : h;
  for (const a of document.querySelectorAll('#aboutmenu a[id^="page-"]')) a.id === 'page-' + page ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  for (const d of document.querySelectorAll('details.tools')) d.removeAttribute('open');  // a page chosen: the menus shut
  typeExamples();
  window.scrollTo(0, 0);
  // after following a link or Back, keyboard and screen reader users start on the new page, not on the
  // link they left (not on first load, and not while typing in the search box)
  if (wasRouted && document.activeElement !== $('#go')) $('#view').focus({ preventScroll: true });
}
document.getElementById('skip').onclick = () => { $('#view').focus(); };
// The filters sit in a panel on the left, over the content, which the button beside the tabs shows and
// hides (shut when the page opens, and kept open or shut while moving between views). Each view draws its
// .controls first; they move into the panel as the view is drawn, which stays at the top of the window as
// the page scrolls.
let sideOpen = false;
function sidebarize() {
  const v = $('#view'), c = v.querySelector(':scope > .controls'), btn = $('#sidetoggle');
  if (btn) {  // the filters' menu where the view has filters, otherwise Back
    const filters = !!(c || v.querySelector(':scope > .withside'));
    const home = ['', 'home'].includes(curView());  // Home has no filters, and Back would lead nowhere: no row under the header
    document.querySelector('.subbar').hidden = home; btn.style.visibility = 'visible'; btn.classList.toggle('is-back', !filters);
    // the tool's name, as the page's heading, where the bar has the filters (pages with Back have their own)
    const name = $('#pagename'); name.textContent = filters ? TOOL_NAMES[curView()] || '' : ''; name.hidden = !name.textContent;
    $('#totals').hidden = !filters;
    if (!['ranking', 'map'].includes(curView())) $('#totmore').innerHTML = '';  // those pages' key, switches and downloads
    if (filters) { btn.setAttribute('aria-expanded', sideOpen); btn.setAttribute('aria-controls', 'side'); }
    else { btn.removeAttribute('aria-expanded'); btn.removeAttribute('aria-controls'); }
  }
  markScrollables();
  if (!c) return countFilters();
  const box = document.createElement('div'), side = document.createElement('aside'), inner = document.createElement('div'), main = document.createElement('div');
  box.className = 'withside' + (sideOpen ? '' : ' shut'); side.className = 'side'; side.id = 'side'; side.setAttribute('aria-label', 'Filters');
  inner.className = 'side-in'; main.className = 'sidemain';
  // moving the controls takes focus off whatever had it (a filter just ticked): given back after
  const had = c.contains(document.activeElement) ? document.activeElement : null;
  [...v.childNodes].filter(n => n !== c).forEach(n => main.appendChild(n));
  inner.appendChild(c); side.appendChild(inner); box.append(side, main); v.appendChild(box);
  if (had && had.isConnected) had.focus({ preventScroll: true });
  pinBar(inner);
  countFilters();
}
let scrollTimer; addEventListener('resize', () => { clearTimeout(scrollTimer); scrollTimer = setTimeout(markScrollables, 200); });
// a table scrolled sideways shades the edge of the column that stays in view (Plan's and Compare's language)
document.addEventListener('scroll', e => {
  const t = e.target; if (t instanceof Element && t.classList.contains('tablebox')) t.classList.toggle('scrolled', t.scrollLeft > 0);
}, { capture: true, passive: true });
// The filters in the address, so a view can be bookmarked or sent as it is: #ranking?r=Africa&tier=lk,lo
// (regions, countries, tiers, and the provider where the view has one; the same names as Plan's)
const FILTER_VIEWS = dict([['ranking', true], ['charts', true], ['opportunities', true], ['map', true]]);  // view: has a provider menu
function filterParams(withProvider, country = 'c') {
  const q = new URLSearchParams();
  if (regionSel.size) q.set('r', [...regionSel].join('|'));
  if (countrySel.size) q.set(country, [...countrySel].join(','));
  if (tierSel.size) q.set('tier', [...tierSel].join(','));
  famScriptParams(q);
  if (spkMin) q.set('smin', String(spkMin));
  if (spkMax) q.set('smax', String(spkMax));
  if (spkSel.size) q.set('sp', [...spkSel].join(','));
  if (withProvider && provider !== 'All') q.set('p', provider);
  return q;
}
// An address with filters sets them all (one left out is off); a bare tab (#map) keeps those already chosen,
// unless the address is the whole story (full): Back and Forward, the first page of a visit, or a shared link
// with its own settings, which show exactly what their address says
function filtersFromHash(h, country = 'c', withProvider = true, full = false) {
  const q = new URLSearchParams(h.split('?')[1] || '');
  if (!full && !['r', country, 'tier', 'p', 'fam', 'sc', 'tech', 'tr', 'smin', 'smax', 'sp'].some(k => q.has(k))) return;
  // a technology filter: tr=mt:on,speech_input:off, or the older tech=mt,speech_input&ts=open (one status for all)
  const VALID_RULE = new Set(['off', 'pale', 'on', 'gap', 'good', 'fair', 'low', 'nm']), ts = { none: 'off', open: 'pale', offered: 'on' }[q.get('ts')] || 'off';
  setTechRules([...(q.get('tech') || '').split(',').filter(k => CFG.tech.technologies[k]).map(k => [k, ts]),
    ...(q.get('tr') || '').split(',').map(p => p.split(':')).filter(([k, st]) => CFG.tech.technologies[k] && VALID_RULE.has(st))]);
  const lo = parseInt(q.get('smin') || '0', 10), hi = parseInt(q.get('smax') || '0', 10);
  setSpkRange(lo > 0 ? lo : 0, hi > 0 ? hi : 0);
  spkSel.clear(); (q.get('sp') || '').split(',').filter(k => SPK_BANDS.some(b => b[0] === k)).forEach(k => spkSel.add(k));
  regionSel.clear(); regionsFromParam(q.get('r')).forEach(r => regionSel.add(r));
  countrySel.clear(); (q.get(country) || '').split(',').filter(c => COUNTRY_NAMES[c]).forEach(c => countrySel.add(c));
  pruneCountries();
  tierSel.clear(); (q.get('tier') || '').split(',').filter(k => TIER_LABEL[k]).forEach(k => tierSel.add(k));
  famScriptFromParams(q, true);
  if (withProvider) setProvider(PROV[q.get('p')] || q.get('p') === 'open' ? q.get('p') : 'All');
}
// After each change, the address says what's shown (replaced, not added: Back still leaves the view)
function filtersToAddress() {
  const h = curRoute(), base = h.split('?')[0];
  if (!(base in FILTER_VIEWS) || (!PATHS ? false : location.pathname !== '/' && !VIEW_PATH.test(location.pathname))) return;
  const params = filterParams(FILTER_VIEWS[base]);
  if (base === 'ranking' || base === '') {
    // the technology filter: one status for all as tech=...&ts=..., mixed as tr=tech:status,...
    const sts = [...new Set(techRules.values())];
    if (sts.length === 1 && ['on', 'pale', 'off'].includes(sts[0])) {
      params.set('tech', [...techRules.keys()].join(','));
      if (sts[0] !== 'off') params.set('ts', { pale: 'open', on: 'offered' }[sts[0]]);
    } else if (techRules.size) params.set('tr', [...techRules].map(([k, st]) => `${k}:${st}`).join(','));
  }
  if (base === 'opportunities') oppParams(params);
  const q = params.toString().replace(/%2C/g, ',').replace(/%7C/g, '|').replace(/%3A/g, ':'), want = q ? `#${base || 'ranking'}?${q}` : base ? `#${base}` : '';
  // a view with its own page keeps it while no filter is on (/opportunities), and moves to /#opportunities?r=... with one
  if (PATHS && !q && VIEW_PATH.test('/' + base)) { if (location.pathname !== '/' + base || location.hash) history.replaceState(history.state, '', '/' + base); return; }
  if (want !== location.hash || location.pathname !== '/') history.replaceState(history.state, '', (PATHS ? '/' : location.pathname) + (want || (PATHS ? '' : '#')));
}
const TOOL_NAMES = { ranking: 'Ranking', map: 'Map', charts: 'Charts', opportunities: 'Opportunities', plan: 'Plan', compare: 'Compare',
  quality: 'Quality', shortlist: 'Shortlist' };
// The filters on, as chips on the bar that each take theirs off: [key, value, label]
function filterChips(side) {
  const out = [], has = id => side && side.querySelector('#' + id), opp = id => document.querySelector('#view .viewbar #' + id),  // Opportunities' provider, team and effort menus, above its list
    ps = (side && side.querySelector('select[id$="psel"]')) || opp('opsel'), hasTech = has('techsel');
  const fam = Object.fromEntries(FAMILIES), sc = Object.fromEntries(SCRIPTS);  // only the filters this page has
  if (has('regsel')) regionSel.forEach(r => out.push(['reg', r, r]));
  if (has('ctrysel')) countrySel.forEach(c => out.push(['ctry', c, COUNTRY_NAMES[c] || c.toUpperCase()]));
  if (has('tiersel')) tierSel.forEach(k => out.push(['tier', k, TIER_LABEL[k] + (['vh', 'h', 'm', 'lc'].includes(k) ? ' tier' : '')]));
  if (has('famsel')) famSel.forEach(f => out.push(['fam', f, fam[f] || f]));
  if (has('scsel')) scriptSel.forEach(x => out.push(['sc', x, sc[x] || x]));
  if (hasTech) techRules.forEach((st, k) => out.push(['tech', k, `${TECH_SHORT[k] || k}: ${RULE_TEXT[st]}`]));
  if (has('spksel')) { SPK_BANDS.forEach(([k]) => { if (spkSel.has(k)) out.push(['spkb', k, spkBandLabel(k)]); }); if (spkMin || spkMax) out.push(['spk', '', spkRangeText()]); }
  if (ps && provider !== 'All') out.push(['prov', provider, ps.selectedOptions[0] ? ps.selectedOptions[0].textContent : provider]);
  // Opportunities' team and effort menus, named as they are, without their counts
  const [team, effort] = oppTeamEffort(), named = id => (opp(id).selectedOptions[0]?.textContent || '').replace(/ \([\d,]+\)$/, '');
  if (opp('tmsel') && team !== 'all') out.push(['team', team, named('tmsel')]);
  if (opp('efsel') && effort !== 'all') out.push(['effort', effort, named('efsel')]);
  return out;
}
function drawChips(chips) {
  const box = $('#fchips');
  if (!box) return;
  const chip = ([k, v, t]) => `<button type="button" class="fchip" data-k="${k}" data-v="${esc(v)}" aria-label="Remove filter: ${esc(t)}">${esc(t)}<span class="x" aria-hidden="true">×</span></button>`;
  const show = n => { box.innerHTML = chips.slice(0, n).map(chip).join('') + (n < chips.length ? `<button type="button" class="fchip more" aria-label="Show all the filters on">+${chips.length - n} more</button>` : ''); };
  // what doesn't fit on the line folds into "+2 more", which opens the panel
  let n = chips.length;
  show(n);
  while (n > 1 && box.scrollWidth > box.clientWidth) show(--n);
}
$('#fchips').onclick = async e => {
  const b = e.target.closest('.fchip');
  if (!b) return;
  if (b.classList.contains('more')) { e.stopPropagation(); return setSide(true); }
  const { k, v } = b.dataset;
  if (k === 'reg') { regionSel.delete(v); pruneCountries(); }
  else if (k === 'ctry') countrySel.delete(v);
  else if (k === 'tier') tierSel.delete(v);
  else if (k === 'fam') famSel.delete(v);
  else if (k === 'sc') scriptSel.delete(v);
  else if (k === 'tech') techRules.delete(v);
  else if (k === 'spk') setSpkRange(0, 0);
  else if (k === 'spkb') spkSel.delete(v);
  else if (k === 'team') setOppTeamEffort('all', oppTeamEffort()[1]);
  else if (k === 'effort') setOppTeamEffort(oppTeamEffort()[0], 'all');
  else if (k === 'prov') setProvider('All');
  const y = scrollY;
  if (refilter) await refilter(k);
  scrollTo(0, y);
  const next = $('#fchips .fchip') || $('#sidetoggle'); next.focus({ preventScroll: true });
};
// How many kinds of the page's filters are on, on the button: "Filters (2)", so a filter set on one tab isn't
// forgotten on the next; and each filter on, as a chip on the bar
function countFilters() {
  const side = document.getElementById('side'), out = document.getElementById('nfilters');
  if (!out) return;
  const chips = filterChips(side);
  out.textContent = new Set(chips.map(c => c[0])).size;
  drawChips(chips);
  if (!['ranking', 'quality'].includes(curView())) drawTotals(LANGS.filter(curView() === 'map' ? inMapView : inView));  // the Ranking and Quality give their tables'
  filtersToAddress();
}
// The languages in view, the people who speak them and those online: "1,234 languages · 410M people · 220M online"
function drawTotals(ls) {
  const t = $('#totnums');
  if (!t) return;
  const [ppl, on] = peopleIn(ls);
  t.innerHTML = `<b>${ls.length.toLocaleString()}</b> ${ls.length === 1 ? 'language' : 'languages'} · <b>${people(ppl)}</b> people · <b>${people(on)}</b> online`;
}
// after a filter's own handler has redrawn the view (Opportunities' team, effort and varieties menus too)
for (const id of ['tmsel', 'efsel', 'op-var']) document.addEventListener('change', e => { if (e.target.id === id) setTimeout(filtersToAddress); });
for (const ev of ['change', 'click']) document.addEventListener(ev, e => { if (e.target.closest && e.target.closest('#side')) setTimeout(countFilters); });
new MutationObserver(sidebarize).observe($('#view'), { childList: true });
// Reset filters beside the search box: shown while the view's own Reset filters is, and does the same
const navReset = () => { const r = document.querySelector('#view .reset[id$="resetf"]'), b = $('#navreset'); if (b) b.hidden = !r || r.hidden; };
new MutationObserver(navReset).observe($('#view'), { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
$('#navreset').onclick = () => { const r = document.querySelector('#view .reset[id$="resetf"]'); if (r) r.click(); };
const setSide = open => {
  sideOpen = open;
  $('#sidetoggle').setAttribute('aria-expanded', open);
  const box = $('#view .withside'); if (box) box.classList.toggle('shut', !open);
};
// Back: the page seen before this one on the site, or the Ranking for a page opened directly
$('#sidetoggle').onclick = () => {
  if (!$('#sidetoggle').classList.contains('is-back')) return setSide(!sideOpen);
  if (depth > 0) history.back(); else go('ranking');
};
addEventListener('keydown', e => { if (e.key === 'Escape' && sideOpen && !e.target.closest('details[open]')) setSide(false); });
// a click anywhere outside the panel closes it (the path is the click's as it began: a filter that redraws
// the view replaces the panel it was clicked in)
document.addEventListener('click', e => { if (sideOpen && !e.composedPath().some(n => n.id === 'side' || n.id === 'sidetoggle')) setSide(false); });
// Back and Forward between # addresses fire both: the view is drawn once
let lastRoute = '';
const routeOnce = () => { if (location.href === lastRoute) return; lastRoute = location.href; setTimeout(() => { lastRoute = ''; }, 100); route(); };
addEventListener('hashchange', routeOnce);
addEventListener('popstate', routeOnce);
// Printing: the tiles behind each More print too, and close again afterwards
// A control that redraws its view (a menu or switch on Opportunities, Plan or Compare) has focus again once the
// view is redrawn, so keyboard users don't start over from the top of the page: the same control, found by
// its id, while the address is the same view's
let lastFocus = null;
document.addEventListener('focusin', e => {
  const el = e.target;
  if (el.id && el.closest && el.closest('#view')) lastFocus = { id: el.id, view: curView() };
});
new MutationObserver(() => {
  if (!lastFocus || lastFocus.view !== curView()) return;
  const a = document.activeElement;
  if (a && a !== document.body && document.contains(a)) return;  // focus is still somewhere: leave it there
  const el = document.getElementById(lastFocus.id);
  if (el && el.closest('#view')) el.focus({ preventScroll: true });
}).observe(document.getElementById('view'), { childList: true });
let openedForPrint = [];
addEventListener('beforeprint', () => { openedForPrint = [...document.querySelectorAll('details.more:not([open])')]; openedForPrint.forEach(d => { d.open = true; }); });
addEventListener('afterprint', () => { openedForPrint.forEach(d => { d.open = false; }); openedForPrint = []; });
// once the first view is drawn, the map's file loads in the background, ready for the Map tab
// the map's data ahead of time, but not on phones or when the browser asks to save data: there it loads when a map is shown
addEventListener('load', () => {
  if ((navigator.connection && navigator.connection.saveData) || matchMedia('(max-width: 640px)').matches) return;
  setTimeout(loadGeo, 300);
});
// A link the data supplies goes only to a web address: one that would run script (javascript:, data:)
// isn't followed, whatever a source's record holds
document.addEventListener('click', e => {
  const a = e.target.closest && e.target.closest('a[href]');
  if (a && /^\s*(javascript|data|vbscript):/i.test(a.getAttribute('href'))) e.preventDefault();
}, true);
// On the public site, links to the site's own views move between them without reloading the page
if (PATHS) document.addEventListener('click', e => {
  const a = e.target.closest('a[href]');
  if (!a || e.defaultPrevented || e.button || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || a.getAttribute('target')) return;
  const u = new URL(a.getAttribute('href'), document.baseURI);  // getAttribute: an SVG link's href isn't a string
  if (u.origin !== location.origin || !(u.pathname === '/' && u.hash || /^\/language\/[a-z0-9]+\/?$/.test(u.pathname) || VIEW_PATH.test(u.pathname))) return;
  e.preventDefault();
  if (u.href !== location.href) history.pushState(null, '', u.pathname + u.search + u.hash);
  route();
});
wireSearch();
route();

// The Tools and About menus shut on a click elsewhere or Escape, and one opening shuts the other
const menus = () => document.querySelectorAll('details.tools');
document.addEventListener('click', e => { for (const t of menus()) if (t.open && !t.contains(e.target)) t.removeAttribute('open'); });
document.addEventListener('keydown', e => { if (e.key !== 'Escape') return; for (const t of menus()) if (t.open) { t.removeAttribute('open'); t.querySelector('summary').focus(); } });
