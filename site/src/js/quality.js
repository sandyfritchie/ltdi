// Quality: every result of LTDI's own evaluations in one table (data/quality.json, build_site.quality_table),
// one technology at a time: a row per language, service and test set. Language models have the published
// results their pages show: each model's BOUQuET translation and Global PIQA accuracy. The columns are the same in number,
// order and width for every technology; only the two scores' headings change.
import { $, flash, BY, CFG, DATA, LH, esc, getJSON, navBox, people, qualityKey, qualityName, setNavFilter } from './core.js';
import {
  COUNTRY_NAMES, FAMILIES, REGIONS, SCRIPTS, countryPicker, countrySel, famSel, familyPicker, inView, scriptPicker, scriptSel, regionPicker, regionSel, reopen, reopenCountries,
  setCountryQuery, vSpk, wireCountries
} from './opportunities.js';
import { TIER_KEYS, TIER_LABEL, matches, tierPicker, tierSel, wireMsel } from './ranking.js';
import { PROV, SVC } from './language.js';
import { filterParams, filtersFromHash } from './routing.js';
import { slChip } from './plan-shortlist.js';

let QD = null, QDP;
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
// in the all view every headline figure names its measure: "55.2 chrF++", "F1 99.1"
const fmt = (r, v, first) => v == null ? '—' : LOWER_BETTER(r.t) ? `${v.toFixed(1)}%${first ? ` ${UNIT[r.measure] || ''}` : ''}`
  : r.measure === 'accuracy' ? `${Math.round(v)}%` : (r.t === 'llm' || r.t === 'mt' && qt.t === 'all') && first ? `${v.toFixed(1)} chrF++`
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

// A language's results for one technology, best first, as a table for its opportunity cards ('' if none)
const QUALITY_TECHS = new Set(QT.slice(1));
export async function qualityTableFor(l, t) {
  if (!QUALITY_TECHS.has(t)) return '';
  const d = await qualityData();
  const rs = d ? d.rows.filter(r => r.l === l && r.t === t && !r.none) : [];
  if (!rs.length) return '';
  const rank = r => r.band ? band3(r) : 3, score = r => qtBetter(r, r.v) ?? -1e9;
  rs.sort((a, b) => rank(a) - rank(b) || score(b) - score(a) || provName(a.prov).localeCompare(provName(b.prov)));
  const one = r => `<tr><td>${esc(provName(r.prov))}</td><td>${esc(svcName(r.svc))}</td><td class="num nw">${t === 'mt' || t === 'llm' && r.measure !== 'accuracy' ? `${r.v.toFixed(1)} chrF++` : t === 'langid' ? `F1 ${r.v.toFixed(1)}` : fmt(r, r.v, true)}</td>`
    + `<td class="nw">${r.band ? `<span class="ql q-${r.band}"><i aria-hidden="true"></i>${qualityName(r.band)}</span>` : '<span class="muted">—</span>'}</td><td class="nw">${TEST_NAME[r.test] || esc(r.test)}</td><td class="nw">${showDate(r.date)}</td></tr>`;
  return `<div class="tablebox"><table class="otab"><thead><tr><th>Provider</th><th>Service</th><th class="num">Score</th><th>Quality</th><th>Test set</th><th>Run</th></tr></thead>
    <tbody>${rs.map(one).join('')}</tbody></table></div>`;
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
export function qtFromHash(h) {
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

// The filters in the headline, so none is forgotten: "Medium-tier languages of Africa"
const Q_TIER = { vh: 'Very-high-tier', h: 'High-tier', m: 'Medium-tier', lc: 'Commercial-tier', lk: 'Keyboard-only', lo: 'Open-only', ld: 'Data-only', ln: 'Unrecorded' };
function scope() {
  const list = xs => xs.length > 3 ? `${xs.slice(0, 2).join(', ')} and ${xs.length - 2} more` : xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}` : xs[0];
  const tiers = TIER_KEYS.map(([k]) => k).filter(k => tierSel.has(k)).map(k => Q_TIER[k] || TIER_LABEL[k]);
  const where = countrySel.size ? [...countrySel].map(c => COUNTRY_NAMES[c] || c.toUpperCase()) : [...regionSel];
  return `${tiers.length ? `${list(tiers)} languages` : famSel.size || scriptSel.size || where.length ? 'languages' : 'all languages'}${where.length ? ` of ${list(where)}` : ''}`;
}

export function qualityPage(first = true) {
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
  const name = qt.name.trim().toLowerCase();
  const rows = sorted(all.filter(r => inView(r.l) && (!qt.p || r.prov === qt.p) && (!qt.s || r.test === qt.s) && (!qt.q || r.band === BAND[qt.q]) && (!name || matches(r.l, name))));
  const shown = rows.slice(0, qt.n), [h1, h2] = HEADS[qt.t], label = QT_LABEL(qt.t);
  const opt = (v, label, cur) => `<option value="${v}"${v === cur ? ' selected' : ''}>${esc(label)}</option>`;
  const results = rows.filter(r => !r.none).length;  // English's translation row is no result
  const cell = r => `<tr><td class="pc-ln"><a href="${LH(r.l.code)}" title="${esc(r.l.name)}">${esc(r.l.name)}</a></td><td class="pc-m">${r.l.code}</td><td class="num">${vSpk(r.l) ? people(vSpk(r.l)) : '—'}</td>`
    + `<td>${r.none ? '—' : esc(provName(r.prov))}</td>${r.none ? '<td colspan="2"><em>Not scored: tests are into English</em></td>' : `<td>${esc(svcName(r.svc))}</td><td class="num">${fmt(r, r.v, true)}</td>`}${qt.t === 'all' ? `<td>${QT_TECH[r.t]}</td>` : `<td class="num">${fmt(r, r.v2, false)}</td>`}`
    + `<td class="num muted">${r.ci == null ? '—' : r.ci.toFixed(1)}</td><td>${r.none ? 'N/A' : r.band ? `<span class="ql q-${r.band}"><i aria-hidden="true"></i>${qualityName(r.band)}</span>` : '<span class="muted">—</span>'}</td>`
    + `<td>${r.none ? '—' : TEST_NAME[r.test] || esc(r.test)}</td><td>${r.none ? '—' : showDate(r.date)}</td></tr>`;
  $('#view').innerHTML = `
    <h2 class="sronly">Quality</h2>
    <div class="controls"><span id="qtregwrap">${regionPicker()}</span><span id="qtctrywrap">${countryPicker()}</span><span id="qttierwrap">${tierPicker()}</span><span id="qtfamwrap">${familyPicker()}</span><span id="qtscwrap">${scriptPicker()}</span>
      <button type="button" class="reset" id="qtresetf"${!regionSel.size && !countrySel.size && !tierSel.size && !famSel.size && !scriptSel.size && !name ? ' hidden' : ''}>Reset filters</button></div>
    <div class="viewbar"><select id="qt-t" aria-label="Technology">${QT.map(k => opt(k, QT_LABEL(k), qt.t)).join('')}</select>
      <select id="qt-p" aria-label="Provider">${opt('', 'All providers', qt.p)}${provs.map(p => opt(p, provName(p), qt.p)).join('')}</select>
      <select id="qt-s" aria-label="Test set">${opt('', 'All test sets', qt.s)}${tests.map(s => opt(s, TEST_NAME[s], qt.s)).join('')}</select>
      <select id="qt-q" aria-label="Quality">${opt('', 'Any quality', qt.q)}${['g', 'f', 'l'].map(k => opt(k, qualityName(BAND[k]), qt.q)).join('')}</select></div>
    <section class="chart">
      <div class="plan-tablehead"><h3 class="oneline">${esc(label)}: ${results.toLocaleString()} result${results === 1 ? '' : 's'} for ${esc(name ? scope().replace(/^all languages/, 'languages') : scope())}${name ? ` matching “${esc(qt.name.trim())}”` : ''}</h3><span>${slChip()} <button type="button" class="chip" id="qt-csv">Download CSV</button> <button type="button" class="chip" id="qt-link">Copy link</button></span></div>
      <div class="legend">${qualityKey}</div>
      <div class="tablebox"><table class="plantab qtab"><thead><tr><th class="pc-lang">${qtSortBtn('lang', 'Language')}</th><th class="pc-code">${qtSortBtn('code', 'Code')}</th><th class="num qt-spk">${qtSortBtn('spk', 'Speakers')}</th>`
    + `<th class="qt-prov">${qtSortBtn('prov', 'Provider')}</th><th class="qt-svc">${qtSortBtn('svc', 'Service')}</th><th class="num qt-s">${qtSortBtn('s1', h1)}</th><th class="${qt.t === 'all' ? '' : 'num '}qt-s qt-s2">${qtSortBtn('s2', h2)}</th>`
    + `<th class="num qt-ci">${qtSortBtn('ci', '±')}</th><th class="qt-q">${qtSortBtn('q', 'Quality')}</th><th class="qt-test">${qtSortBtn('test', 'Test set')}</th><th class="qt-date">${qtSortBtn('date', 'Run date')}</th></tr></thead>
      <tbody>${shown.map(cell).join('')}</tbody></table></div>
      ${!rows.length ? '<p class="note">No results match these settings.</p>' : rows.length > shown.length ? `${rows.length - shown.length > 100 ? '<button type="button" class="chip more" id="qt-more">Show 100 more</button> ' : ''}<button type="button" class="chip more" id="qt-all">Show all ${rows.length.toLocaleString()}</button>` : ''}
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
  $('#qtresetf').onclick = () => { regionSel.clear(); countrySel.clear(); setCountryQuery(''); tierSel.clear(); famSel.clear(); scriptSel.clear(); qt.name = ''; $('#go').value = ''; redraw(); };
  // the search box narrows the table to the languages it names, as on the Ranking (drawn once typing pauses, and
  // only while some language with results matches, so a phrase half typed leaves the table as it is); set up
  // when the tab opens, not at each redraw, so the box keeps what's being typed
  if (first) {
    navBox('filter', 'Search for languages, technologies and more', qt.name);
    let typing;
    setNavFilter(v => {
      const q = (v || '').trim().toLowerCase();
      qt.name = q && QD.rows.some(r => matches(r.l, q)) ? v : '';
      clearTimeout(typing); typing = setTimeout(() => redraw(), 120);
    });
  }
  if ($('#qt-more')) $('#qt-more').onclick = () => { qt.n += 100; redraw(true); };
  if ($('#qt-all')) $('#qt-all').onclick = () => { qt.n = rows.length; redraw(true); };
  $('#qt-csv').onclick = () => {
    const q = s => s == null ? '' : /[",\n]/.test(String(s)) ? `"${String(s).replace(/"/g, '""')}"` : String(s);
    const head = ['Language', 'Code', 'Speakers', 'Technology', 'Provider', 'Service', 'Model', 'Evaluated by', 'Test set', 'Measure', 'Score', 'Margin of error (95%)', 'Second measure', 'Second score', 'Second margin of error (95%)', 'Quality', 'Test items', 'Item type', 'Run date', 'Results file'];
    const lines = [head.join(',')].concat(rows.filter(r => !r.none).map(r => [r.l.name, r.l.code, Math.round(vSpk(r.l) || 0), CFG.tech.technologies[r.t].label, provName(r.prov), svcName(r.svc), r.model, evaluator(r), TEST_NAME[r.test] || r.test,
      r.measure, r.v, r.ci, r.measure2, r.v2, r.ci2, r.band ? qualityName(r.band) : '', r.n, r.nUnit, r.date, r.url].map(q).join(',')));
    const blob = new Blob([lines.join('\n') + '\n'], { type: 'text/csv' }), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `ltdi-quality-${qt.t}.csv`; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 0);
  };
  $('#qt-link').onclick = async e => {
    try { await navigator.clipboard.writeText(location.href.split('#')[0] + qtHash()); flash(e.target, 'Link copied'); } catch (err) { flash(e.target, 'Copy the address bar'); }
  };
  wireMsel('qtregwrap', regionPicker, regionSel, REGIONS.length, () => { redraw(); reopen('qtregwrap'); });
  wireCountries('qtctrywrap', () => { redraw(); reopenCountries('qtctrywrap'); });
  wireMsel('qttierwrap', tierPicker, tierSel, TIER_KEYS.length, () => { redraw(); reopen('qttierwrap'); });
  wireMsel('qtfamwrap', familyPicker, famSel, FAMILIES.length, () => { redraw(); reopen('qtfamwrap'); });
  wireMsel('qtscwrap', scriptPicker, scriptSel, SCRIPTS.length, () => { redraw(); reopen('qtscwrap'); });
}
