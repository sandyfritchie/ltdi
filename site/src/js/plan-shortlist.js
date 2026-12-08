// ---------------------------------------------------------------------------------------- Plan ---
// Which languages next for a product: choose a technology and a starting point (nothing, a tracked
// service's list, or a pasted list); the languages not yet supported are ranked by the people they
// would reach online in five years, with what already exists for each. State lives in the address
// (#plan?t=...&from=...), so a plan can be shared.
import { $, flash, ALL, BY, CFG, DATA, LANGS, LH, RES, big, csvText, curRoute, download, esc, markScrollables, need, people, tierOf } from './core.js';
import {
  COUNTRY_NAMES, FAMILIES, REGIONS, SCRIPTS, countryIn, famScriptFromParams, famScriptParams, famSel, familyPicker, inFamily, inScript, scriptPicker, scriptSel, countryPicker, countrySel, inCountry, inRegion, narrowed, pruneCountries,
  regionPicker, regionSel, reopen, reopenCountries, setCountryQuery, vOn, vOnline5, wireCountries
} from './opportunities.js';
import { TIER_KEYS, TIER_LABEL, pctBand, tierPicker, tierSel, varNames, wireMsel } from './ranking.js';
import { PROV_ORDER, SVC, branchName, famName, flagLabels, notFor, readiness } from './language.js';
import { levelOf } from './charts-map.js';
const PLAN_TECHS = ['speech_input', 'tts', 'mt', 'llm', 'keyboard', 'interface', 'ocr', 'proofing', 'assistant'];
const PLAN_VOICE = new Set(['speech_input', 'tts', 'assistant']);
let plan = { t: 'speech_input', from: 'under', picked: false, codes: '', ex: true, com: false, q: 'all', s: 'reach', d: 0, n: 100 };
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
    '100 hours or more of speech data, not counting test sets (licensed for commercial use, with that switch on), and a public test set (FLEURS or Common Voice)'],
  tts: [l => usableTrain(l) >= 10, '10 hours or more of speech data suited to voices (licensed for commercial use, with that switch on)'],
  mt: [l => (l.ps || 0) >= 1e5 && inFlores(l), '100,000 sentence pairs or more with English, and the FLORES+ evaluation set'],
  llm: [l => (l.ww || 0) >= 1e8 && (flag(l, 'B') || inFlores(l)), '100 million words of web text or more, and a public test set (Belebele or FLORES+)'],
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
export function planFromHash(h) {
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
  if (q.has('r') || full) { regionSel.clear(); (q.get('r') || '').split('|').filter(r => REGIONS.includes(r)).forEach(r => regionSel.add(r)); }
  if (q.has('c') || full) { countrySel.clear(); (q.get('c') || '').split(',').filter(c => COUNTRY_NAMES[c]).forEach(c => countrySel.add(c)); }
  pruneCountries();
  if (q.has('tier') || full) { tierSel.clear(); (q.get('tier') || '').split(',').filter(k => TIER_LABEL[k]).forEach(k => tierSel.add(k)); }
  famScriptFromParams(q, full);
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
  if (regionSel.size) q.set('r', [...regionSel].join('|'));
  if (countrySel.size) q.set('c', [...countrySel].join(','));
  if (tierSel.size) q.set('tier', [...tierSel].join(','));
  famScriptParams(q);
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
    // and an LTDI of at least served_min, or else with enough open data and no poor accuracy (ltdi.score.coverage: under);
    // what's left is underrepresented
    for (const l of LANGS) if ((l.under ? l.under[plan.t] : levelOf(l, plan.t) === 'full' && 'w') === 'w') supported.add(l.code);
    baseName = 'the languages already well served';
  }
  const inScope = l => inRegion(l) && inCountry(l) && (!tierSel.size || tierSel.has(tierOf(l)[0])) && inFamily(l) && inScript(l) && reach5(l) > 0;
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
  // underrepresented though widely available: short of open data or with poor published accuracy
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
    data = parts.length ? parts.join(' · ') + (usable != null ? ` (${hShort(usable)} h of the training data usable commercially)` : '') : '—';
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
export const slButton = l => { const on = onShortlist(l.code);
  return `<button type="button" class="slbtn" data-sl="${l.code}" aria-pressed="${on}" title="${on ? 'On your shortlist' : 'Add to your shortlist'}" aria-label="${on ? 'Remove' : 'Add'} ${esc(l.name)} ${on ? 'from' : 'to'} the shortlist">${on ? '✓' : '+'}</button>`; };
// The link to the shortlist, with its count, on Plan and Compare
export const slChip = () => `<a class="chip slchip" href="${slHash()}">Shortlist (<span class="slcount">${shortlist.length}</span>)</a>`;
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
export function slFromHash(h) {
  const q = new URLSearchParams((h.split('?')[1]) || '');
  if (q.has('codes')) { shortlist = [...new Set(q.get('codes').split(',').map(c => c.trim().toLowerCase()).filter(c => BY[c]))]; saveShortlist(); }
  if (q.get('t') && PLAN_TECHS.includes(q.get('t'))) plan.t = q.get('t');
  plan.com = q.get('com') === '1';
  plan.q = 'all';
  plan.s = Object.hasOwn(PLAN_SORTS, q.get('s')) ? q.get('s') : 'reach'; plan.d = q.get('d') === 'asc' ? 1 : q.get('d') === 'desc' ? -1 : 0;
  // the region or country in view, as on Plan: a link with its codes sets them, a bare #shortlist keeps them
  if (q.has('codes')) {
    regionSel.clear(); (q.get('r') || '').split('|').filter(r => REGIONS.includes(r)).forEach(r => regionSel.add(r));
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
  open: '<span aria-label="Open model only">Open</span>', none: '<span class="muted" aria-label="None found">–</span>' };
const LEVEL_WORD = { full: 'widely available', part: 'in some services', open: 'open model only', none: 'none found' };
// The builder pack: for each language on the shortlist, what a team starting on it needs in one file
async function builderPack(langs) {
  await need(...langs.map(l => l.code));
  return langs.map(l => ({
    code: l.code, name: l.name, autonym: l.autonym || '', family: famName(l), scripts: l._sc,
    engineering: flagLabels(l), speakers: l.speakers ?? null, varieties: varNames(l),
    technologies: Object.fromEntries(PLAN_TECHS.map(t => [t, LEVEL_WORD[levelOf(l, t)] || LEVEL_WORD.none])),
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
export function shortlistPage() {
  const P = shortlistRows(), T = P.T, who = 'speakers online';  // added up language by language, so people who speak several count in each
  const sum5 = P.rows.reduce((n, r) => n + r.r5, 0), sum0 = P.rows.reduce((n, r) => n + r.r0, 0);
  const pct = v => `${Math.round(v * 100)}%`, n = P.rows.length;
  $('#view').innerHTML = `
    <div class="controls"><span id="slregwrap">${regionPicker()}</span><span id="slctrywrap">${countryPicker()}</span>
      <button type="button" class="reset" id="slresetf"${!regionSel.size && !countrySel.size ? ' hidden' : ''}>Reset filters</button>
    </div>
    <section class="chart">
      <h2 class="plan-h">Shortlist</h2>
      <div class="sl-controls">
        <label class="plan-l">Technology <select id="sl-t">${PLAN_TECHS.map(k => `<option value="${k}"${plan.t === k ? ' selected' : ''}>${esc(CFG.tech.technologies[k].label)}</option>`).join('')}</select></label>
        <label class="switch" title="Count only open data and models whose licence permits commercial use"><input type="checkbox" role="switch" id="sl-com"${plan.com ? ' checked' : ''}><span class="track" aria-hidden="true"></span>Commercially usable data and models only</label>
      </div>
      <form class="sl-add" id="sl-form"><input id="sl-in" type="text" autocomplete="off" aria-label="Languages to add" placeholder="Add languages: codes or names, such as yo, ha, Igbo"><button type="submit" class="chip">Add</button></form>
      <p class="note sl-msg" id="sl-msg" aria-live="polite"></p>
    </section>
    <section class="chart">
      <div class="plan-tablehead"><h3>${n ? `${n} ${n === 1 ? 'language' : 'languages'}: ${people(sum5)} ${who} in five years (${pct(sum5 / (P.total || 1))} of ${narrowed() ? `all in ${esc(countrySel.size ? [...countrySel].map(c => COUNTRY_NAMES[c]).join(', ') : [...regionSel].join(', '))}` : 'the world\u2019s'}), ${people(sum0)} today` : 'No languages yet'}</h3><span>${n ? `<a class="chip" id="sl-cmp" href="${slCompare()}">Compare these</a>` : '<button type="button" class="chip" id="sl-cmp" disabled>Compare these</button>'} <button type="button" class="chip" id="sl-csv"${n ? '' : ' disabled'}>Download CSV</button> <button type="button" class="chip" id="sl-link"${n ? '' : ' disabled'}>Copy link</button> <button type="button" class="chip" id="sl-clear" style="min-width:8.5em"${n ? '' : ' disabled'}>Clear</button></span></div>
      ${n ? `<div class="tablebox">${planHead(T, P, who, narrowed() ? 'the places chosen' : 'the world', true)}<tbody>${planSorted(P.rows, T, true).map((r, i) => planRow(r, i, T, true)).join('')}</tbody></table></div>`
          : `<p class="note">Nothing on the shortlist. Open the <a href="#plan">Plan tab</a> and select + beside the languages you want to compare, or add them above.</p>`}
    </section>
    ${n ? `<section class="chart">
      <div class="plan-tablehead"><h3>Technologies</h3><span><button type="button" class="chip" id="sl-pack-csv">Builder pack (CSV)</button> <button type="button" class="chip" id="sl-pack-json">Builder pack (JSON)</button></span></div>
      <div class="tablebox"><table class="cmptab sltech"><thead><tr><th class="pc-lang" scope="col">Language</th>${PLAN_TECHS.map(t => `<th scope="col">${esc(CFG.tech.technologies[t].label)}</th>`).join('')}</tr></thead>
      <tbody>${P.rows.map(({ l }) => `<tr><th scope="row" class="pc-lang"><a href="${LH(l.code)}">${esc(l.name)}</a></th>${PLAN_TECHS.map(t => `<td class="cm-c">${SL_MARK[levelOf(l, t)] || SL_MARK.none}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    </section>` : ''}`;
  const redraw = () => { history.replaceState(history.state, '', slHash()); const y = scrollY; shortlistPage(); scrollTo(0, y); };
  $('#sl-t').onchange = e => { plan.t = e.target.value; redraw(); };
  $('#slresetf').onclick = () => { regionSel.clear(); countrySel.clear(); setCountryQuery(''); redraw(); };
  wireMsel('slregwrap', regionPicker, regionSel, REGIONS.length, () => { redraw(); reopen('slregwrap'); });
  wireCountries('slctrywrap', () => { redraw(); reopenCountries('slctrywrap'); });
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
    else { e.target.dataset.armed = '1'; flash(e.target, 'Select to confirm', 3000); }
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
  return `<button type="button" class="sort" data-psort="${key}" aria-pressed="${on}" title="Sort by this column${on ? ' (select again to reverse)' : ''}">${label}<span class="arr" aria-hidden="true">${on ? (dir > 0 ? '▲' : '▼') : ''}</span></button>`;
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
    ? `<th class="num pc-h"${psAria('read')}>${psBtn('read', 'Read (h)')}</th><th class="num pc-h"${psAria('spont')}>${psBtn('spont', 'Spont&shy;aneous (h)')}</th><th class="num pc-h"${psAria('media')}>${psBtn('media', 'Media (h)')}</th><th class="pc-fl"${psAria('test')} title="Whether a public speech test set covers the language: FLEURS, Google's open speech benchmark (sentences from FLORES read aloud, in 102 languages), or Common Voice's test split">${psBtn('test', 'Test set')}</th><th class="pc-fl"${psAria('flores')} title="Whether the language is in FLORES+, the Open Language Data Initiative's continuation of Meta's FLORES-200: about 2,000 sentences professionally translated from English, the text FLEURS speakers read aloud">${psBtn('flores', 'In FLORES')}</th>`
    : `<th class="num pc-h"${psAria('data')}>${psBtn('data', plan.t === 'mt' ? 'Sentence pairs with English' : 'Words of web text')}</th>`;
  return `<table class="plantab"><thead><tr><th class="num pc-n">#</th><th class="pc-lang"${psAria('name')}>${psBtn('name', 'Language')}</th><th class="pc-code"${psAria('code')}>${psBtn('code', 'Code')}</th><th class="pc-code"${psAria('script')}>${psBtn('script', 'Script')}</th><th class="pc-cty"${psAria('countries')}>${psBtn('countries', 'Countries')}</th><th class="num pc-var"${psAria('vars')}>${psBtn('vars', 'Var&shy;ieties')}</th><th class="num pc-now"${psAria('reach')}>${psBtn('reach', 'Online in 5 yrs')}</th><th class="pc-mod"${psAria('models')}>${psBtn('models', 'Open models')}</th>${PLAN_QCOL[plan.t] ? `<th class="num pc-q"${psAria('qual')}>${psBtn('qual', PLAN_QCOL[plan.t][1])}</th>` : ''}${data}${voice ? `<th class="num pc-need" title="Read, spontaneous and media hours together, not counting test sets"${psAria('total')}>${psBtn('total', 'Total hours')}</th>`
    : `<th class="num pc-need" title="How much more open data it needs to reach the target, ${esc(magn(planTarget()))} ${esc(U.label)}"${psAria('short')}>${psBtn('short', `Short of ${esc(magn(planTarget()))}`)}</th>`}${READY[plan.t] ? `<th class="pc-fl" title="${esc(READY[plan.t][1])}"${psAria('ready')}>${psBtn('ready', 'Ready to build')}</th>` : ''}</tr></thead>`;
}
function planRow(r, i, T, sl) {
  const c = planCells(r, T, sl), l = r.l, voice = PLAN_VOICE.has(plan.t);
  const share = vOnline5(l)[1];
  const onCell = `${people(r.r5)}${share ? ` <span class="pct p${pctBand(share)}">(${Math.round(share * 100)}%)</span>` : ''}`;
  const h = v => v >= 0.05 ? hShort(v) : '—';
  const tip = k => { const t = speechSources(l, k); return t ? ` title="${esc(t)}"` : ''; };
  const data = voice ? c.kinds.slice(0, 3).map((v, k) => `<td class="num${v >= 0.05 ? ' pc-src' : ''}"${tip(k)}>${h(v)}</td>`).join('') + `<td class="pc-fl"${(t => t ? ` title="${esc(t)}"` : '')([c.kinds[3] >= 0.05 ? 'FLEURS' : '', flag(l, 'c') ? 'Common Voice' : ''].filter(Boolean).join(', '))}>${hasTest(l) ? '<span aria-label="yes">✓</span>' : '<span class="muted" aria-label="no">—</span>'}</td><td class="pc-fl">${inFlores(l) ? '<span aria-label="yes">✓</span>' : '<span class="muted" aria-label="no">—</span>'}</td>`
    : `<td class="num">${(plan.t === 'mt' ? l.ps : l.ww) ? big(plan.t === 'mt' ? l.ps : l.ww) : '—'}</td>`;
  return `<tr><td class="num">${i + 1}</td><td class="pc-ln">${slButton(l)}<a href="${LH(l.code)}" title="${esc([famName(l), branchName(l)].filter(Boolean).join(' › '))}">${esc(l.name)}</a></td><td class="pc-m">${l.code}</td><td class="pc-m">${c.scripts.join(' ') || '—'}</td><td class="pc-m" title="${esc(c.locales.join(' '))}">${planCodes(c.countries, l)}</td><td class="num">${l.nv || '<span class="muted">—</span>'}</td><td class="num">${onCell}</td><td class="small">${esc(c.models)}</td>${PLAN_QCOL[plan.t] ? `<td class="num">${c.qual}</td>` : ''}${data}${voice ? `<td class="num" title="${esc(c.short ? `${hShort(c.short)} hours short of the target, ${magn(planTarget())}` : `Meets the target, ${magn(planTarget())} hours`)}">${trainHours(c.kinds) >= 0.05 ? hShort(trainHours(c.kinds)) : '—'}</td>`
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
export function planPage() {
  if (location.hash !== planHash()) history.replaceState(history.state, '', planHash());  // the filters in view, in the address from the start
  const P = planRows(), T = P.T;
  // by provider, alphabetically (open source last), then product
  const svcOpts = [...(T.consumer || []), ...(T.regional || []), ...(T.open || [])].filter(id => SVC[id])
    .sort((a, b) => PROV_ORDER.indexOf(SVC[a][2]) - PROV_ORDER.indexOf(SVC[b][2]) || SVC[a][0].localeCompare(SVC[b][0]))
    .map(id => `<option value="svc:${id}"${plan.from === 'svc:' + id ? ' selected' : ''}>${esc(SVC[id][0])}${SVC[id][1] ? ` · ${esc(SVC[id][1])}` : ''}</option>`).join('');
  const scopeName = countrySel.size ? [...countrySel].map(c => COUNTRY_NAMES[c]).join(', ') : regionSel.size ? [...regionSel].join(', ') : 'the world';

  $('#view').innerHTML = `
    <h2 class="sronly">Plan</h2>
    <div class="controls"><span id="plregwrap">${regionPicker()}</span><span id="plctrywrap">${countryPicker()}</span><span id="pltierwrap">${tierPicker()}</span><span id="plfamwrap">${familyPicker()}</span><span id="plscwrap">${scriptPicker()}</span>
      <button type="button" class="reset" id="plresetf"${!regionSel.size && !countrySel.size && !tierSel.size && !famSel.size && !scriptSel.size ? ' hidden' : ''}>Reset filters</button>
    </div>
    <div class="viewbar">
      <select id="pl-from" aria-label="Starting from" title="The languages you already support. The table below ranks the ones you don't yet support by the people they'd reach online in five years.">${plan.picked ? '' : '<option value="" selected disabled hidden>Starting from well-served languages</option>'}<option value="none"${plan.from === 'none' ? ' selected' : ''}>Starting from nothing</option><option value="under"${plan.picked && plan.from === 'under' ? ' selected' : ''} title="Every language offered by most worldwide services and either comfortably Medium or above overall or with enough open data for the technology">Starting from well-served languages</option><option value="list"${plan.from === 'list' ? ' selected' : ''}>Starting from a list I paste</option><optgroup label="Starting from this list">${svcOpts}</optgroup></select>
      <select id="pl-t" aria-label="Technology">${PLAN_TECHS.map(k => `<option value="${k}"${plan.t === k ? ' selected' : ''}>${esc(CFG.tech.technologies[k].label)}</option>`).join('')}</select>
      <label class="switch" title="Count spoken varieties whose speakers mostly read and write a major standard language (Wu, Egyptian Arabic, Bhojpuri)"><input type="checkbox" role="switch" id="pl-ex"${plan.ex ? '' : ' checked'}><span class="track" aria-hidden="true"></span>Include varieties of major languages</label>
      <label class="switch" title="Count only open data and models whose licence permits commercial use"><input type="checkbox" role="switch" id="pl-com"${plan.com ? ' checked' : ''}><span class="track" aria-hidden="true"></span>Commercially usable data and models only</label>
    </div>
    ${plan.from === 'list' ? `<div class="plan-paste"><textarea id="pl-codes" rows="3" placeholder="Paste the languages you already support, as codes or names separated by commas, tabs or new lines (en, es, yo, Hausa …). The table below then gives a prioritised list of the next languages you could add.">${esc(plan.codes)}</textarea>
      <p class="note" id="pl-rec">${planRecognised(P)}</p></div>` : ''}
    ${planTable(P, scopeName)}`;
  const redraw = () => { history.replaceState(history.state, '', planHash()); const y = scrollY; planPage(); scrollTo(0, y); };
  $('#pl-t').onchange = e => { plan.t = e.target.value; if (plan.from.startsWith('svc:')) plan.from = 'under'; plan.n = 100; redraw(); };
  $('#pl-from').onchange = e => { plan.from = e.target.value; plan.picked = true; plan.n = 100; redraw(); };
  $('#pl-ex').onchange = e => { plan.ex = !e.target.checked; redraw(); };
  $('#pl-com').onchange = e => { plan.com = e.target.checked; redraw(); };
  $('#plresetf').onclick = () => { regionSel.clear(); countrySel.clear(); setCountryQuery(''); tierSel.clear(); famSel.clear(); scriptSel.clear(); plan.n = 100; redraw(); };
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
  wireMsel('plregwrap', regionPicker, regionSel, REGIONS.length, () => { redraw(); reopen('plregwrap'); });
  wireCountries('plctrywrap', () => { redraw(); reopenCountries('plctrywrap'); });
  wireMsel('pltierwrap', tierPicker, tierSel, TIER_KEYS.length, () => { redraw(); reopen('pltierwrap'); });
  wireMsel('plfamwrap', familyPicker, famSel, FAMILIES.length, () => { redraw(); reopen('plfamwrap'); });
  wireMsel('plscwrap', scriptPicker, scriptSel, SCRIPTS.length, () => { redraw(); reopen('plscwrap'); });
}

