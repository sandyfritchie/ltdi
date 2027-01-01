// A language address that isn't a code the Index uses: its ISO 639-3 code, a code scored under it, name, own name or another name
import {
  $, ALL, BY, CFG, DATA, HIST, LH, PATHS, VIEW_PATH, curRoute, curView, dict, esc, go, histData, markScrollables, navBox, tierChip, LANGS, people
} from './core.js';
import {
  COUNTRY_NAMES, regionsFromParam, countrySel, famScriptFromParams, famScriptParams, famSel, oppDetail, oppFromHash, oppParams, scriptSel, opportunities, pruneCountries,
  regionSel, FAMILIES, SCRIPTS, refilter, inView, peopleIn, oppTeamEffort, setOppTeamEffort
} from './opportunities.js';
import {
  TIER_LABEL, ranking, setSpkRange, setTechRules, spkMax, spkMin, techRules, tierSel, RULE_TEXT, TECH_SHORT, spkRangeText, SPK_BANDS, spkBandLabel, spkSel
} from './ranking.js';
import { altNames } from './names.js';
import { PROV, hearAudio, language } from './language.js';
import { pinBar, tipHide } from './layout.js';
import { offeredBy, provider, setProvider } from './providers.js';
import { charts } from './charts.js';
import { inMapView, loadGeo, mapPage, setMapFocus, setMapView } from './map.js';
import { about, caveatsPage, downloadPage, feedbackPage, glossaryPage, methodPage, providersPage, sourcesPage } from './about.js';
import { planFromHash, planPage, shortlistPage, slFromHash } from './plan-shortlist.js';
import { cmpFromHash, comparePage } from './compare.js';
import { qtFromHash, qualityPage, qualityPending } from './quality.js';
import { homePage } from './home.js';
import { typeExamples } from './search.js';
import { searchFromHash, searchPage, wireSearch } from './search.js';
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
// Charts and Quality need data of their own: fetched first, with the page left as it is meanwhile, so the
// view isn't drawn empty (once per address, so a failed fetch still shows the view's own message)
function waitForData() {
  const view = curView();
  const pending = waited === location.href ? null : view === 'charts' ? (HIST ? null : histData()) : view === 'quality' ? qualityPending() : null;
  if (!pending) { waited = ''; return false; }
  const here = waited = location.href;
  document.documentElement.classList.add('loading');
  pending.then(() => { document.documentElement.classList.remove('loading'); if (location.href === here) route(); });
  return true;
}

// Count how deep this page is, and say whether its address is the whole story: an entry already visited
// (Back, Forward, a reload) or the visit's first page
function noteDepth() {
  const st = history.state, seen = !!(st && st.depth != null), revisit = seen || !routed;
  if (seen) depth = st.depth;
  else { depth = routed ? depth + 1 : 0; history.replaceState({ ...(st || {}), depth }, ''); }
  routed = true;
  return revisit;
}

// Move old and loose addresses to the page's own: /#lang-yo to /language/yo, /#about to /about, a # view on a
// language's path to the home page. Returns what's missing if the address names nothing: the language asked
// for, or null for any other path
function tidyAddress() {
  if (!PATHS) return undefined;
  const move = to => { history.replaceState(history.state, '', to); };
  // (then resolved like any language address: /#lang-eng finds English, /language/en)
  if (location.hash.startsWith('#lang-')) move(`/language/${location.hash.slice(6)}`);
  else if (location.pathname === '/' && VIEW_PATH.test('/' + location.hash.slice(1))) move('/' + location.hash.slice(1));
  const lp = location.pathname.match(/^\/language\/([^/]+)\/?$/);
  if (location.hash && location.pathname !== '/') move('/' + location.hash);
  else if (lp && !BY[lp[1]]) {
    const hit = resolveLang(lp[1]);
    if (!hit) return lp[1];
    move(`/language/${hit.code}`);
  } else if (location.pathname !== '/' && !lp && !VIEW_PATH.test(location.pathname)) return null;
  return undefined;
}

// Each view, by its address: how it's drawn, its tab, and its title where that isn't the tab's
const HOME_TITLE = 'Language Technology Development Index';
const VIEWS = dict([
  ['', { draw: homePage, tab: 'home' }],
  ['home', { draw: homePage, tab: 'home' }],
  ['ranking', { draw: ranking, tab: 'ranking' }],
  ['charts', { draw: charts, tab: 'charts', title: 'Charts' }],  // its history fetched first; without it, the other charts
  ['map', { draw: mapPage, tab: 'map', title: 'Map' }],
  ['opportunities', { draw: () => opportunities(), tab: 'opportunities', title: 'Opportunities' }],
  ['about', { draw: about, tab: 'about', title: 'About' }],
  ['method', { draw: methodPage, tab: 'about', title: 'How it works' }],
  ['caveats', { draw: caveatsPage, tab: 'about', title: 'Caveats' }],
  ['sources', { draw: sourcesPage, tab: 'about', title: 'Sources' }],
  ['providers', { draw: providersPage, tab: 'about', title: 'For providers' }],
  ['glossary', { draw: glossaryPage, tab: 'about', title: 'Glossary' }],
  ['download', { draw: downloadPage, tab: 'about', title: 'Download the database' }],
  ['feedback', { draw: feedbackPage, tab: 'feedback', title: 'Feedback' }],
  // settings: what the view reads from the rest of its address (#plan?t=mt)
  ['plan', { settings: planFromHash, draw: planPage, tab: 'plan', title: 'Plan' }],
  ['shortlist', { settings: slFromHash, draw: shortlistPage, tab: 'plan', title: 'Plan' }],
  ['compare', { settings: cmpFromHash, draw: comparePage, tab: 'compare', title: 'Compare' }],
  ['quality', { settings: qtFromHash, draw: qualityPage, tab: 'quality', title: 'Quality' }],
  ['search', { settings: searchFromHash, draw: searchPage, tab: 'about', title: 'Search guide' }],
]);
// The view an address names, with its draw ready to call; anything not known shows the Ranking
function viewAt(h) {
  let m;
  if ((m = h.match(/^lang-([a-z0-9]+)$/))) {
    const l = BY[m[1]];
    return l ? { draw: () => language(m[1]), title: `${l.name}: language technology support · LTDI`, whole: true } : nothingAt(m[1]);
  }
  if ((m = h.match(/^compare-([a-z]+)-([a-z]+)$/))) return { draw: () => go('lang-' + m[1]) };  // comparison pages are gone: the first language
  if ((m = h.match(/^opportunities-([a-z0-9]+)$/))) return { ...VIEWS.opportunities, draw: () => opportunities(m[1]) };
  if ((m = h.match(/^opp-([a-z0-9-]+)$/))) return { ...VIEWS.opportunities, draw: () => oppDetail(m[1]) };
  const base = h.split('?')[0], v = VIEWS[base];
  if (v && (h === base || v.settings)) return { ...v, draw: () => { if (v.settings) v.settings(h); v.draw(); } };
  return { draw: ranking };
}
const nothingAt = raw => ({ draw: () => notFound(raw), title: `Not found · ${HOME_TITLE}`, whole: true });

// The tabs and the About menu: the view open marked, the menus shut
function markTabs(view, h) {
  const mark = (a, on) => on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  for (const t of new Set(Object.values(VIEWS).map(v => v.tab))) {
    const a = document.getElementById('tab-' + t);
    if (a) mark(a, t === view.tab);
  }
  // The Opportunities tab always opens the full list, with the filters left as they were
  const otab = document.getElementById('tab-opportunities');
  if (otab) otab.setAttribute('href', PATHS ? '/opportunities' : '#opportunities');
  // (the search guide's address carries its search)
  const page = h.startsWith('search?') ? 'search' : h;
  for (const a of document.querySelectorAll('#aboutmenu a[id^="page-"]')) mark(a, a.id === 'page-' + page);
  for (const d of document.querySelectorAll('details.tools')) d.removeAttribute('open');
}

export function route() {
  if (waitForData()) return;
  const wasRouted = routed, revisit = noteDepth(), missing = tidyAddress();
  const full = missing !== undefined ? '' : curRoute(), base = full.split('?')[0];
  // the views with filters in their address: the view's name alone below, the filters set from the rest
  const h = base in FILTER_VIEWS ? base : full;
  if (base in FILTER_VIEWS) filtersFromHash(full, 'c', true, revisit);
  if (base === 'opportunities') oppFromHash(full, revisit);
  if (h !== 'map') { setMapFocus(null); setMapView(null); }
  else if (full.includes('?') && !revisit) setMapView(null);  // filters from an address (a search): framed afresh
  if (hearAudio && !hearAudio.paused) hearAudio.pause();  // a language's recording stops when its page is left
  navBox('go', 'Search for languages, technologies and more');  // each view may give the box another job
  const view = missing !== undefined ? nothingAt(missing) : viewAt(h);
  view.draw();
  markTabs(view, h);
  tipHide();
  document.title = view.whole ? view.title : view.title ? `${view.title} · ${HOME_TITLE}` : HOME_TITLE;
  countView();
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
export function filterParams(withProvider, country = 'c') {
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
export function filtersFromHash(h, country = 'c', withProvider = true, full = false) {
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
  if (curView() === 'charts' && provider !== 'All') { const ls = LANGS.filter(inView); drawTotals(ls.filter(l => offeredBy(l, provider)), ls.length); }
  else if (!['ranking', 'quality'].includes(curView())) drawTotals(LANGS.filter(curView() === 'map' ? inMapView : inView));  // the Ranking and Quality give their tables'
  filtersToAddress();
}
// The languages in view, the people who speak them and those online: "1,234 languages · 410M people · 220M online";
// on Charts a provider's are a share of those shown: "662 of 6,958 languages"
export function drawTotals(ls, of) {
  const t = $('#totnums');
  if (!t) return;
  const [ppl, on] = peopleIn(ls);
  t.innerHTML = `<b>${ls.length.toLocaleString()}</b> ${of ? `of ${of.toLocaleString()} ` : ''}${(of || ls.length) === 1 ? 'language' : 'languages'} · <b>${people(ppl)}</b> people · <b>${people(on)}</b> online`;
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
