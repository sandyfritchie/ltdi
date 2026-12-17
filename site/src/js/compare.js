// Compare: which languages providers support now. Either one technology across several providers
// (Google and Apple speech-to-text), or one provider across several technologies; never both at once.
// Each provider counts by its main product for a technology (charts-map.js: mainIds), as on Charts.
import { $, flash, BY, CFG, DATA, LANGS, LH, bestMeasured, esc, people, qualityKey, qualityName } from './core.js';
import {
  COUNTRY_NAMES, FAMILIES, REGIONS, SCRIPTS, countryPicker, countrySel, famSel, familyPicker, inView, scriptPicker, scriptSel, regionPicker, regionSel, reopen, reopenCountries,
  setCountryQuery, vSpk, wireCountries
} from './opportunities.js';
import { TIER_KEYS, TIER_LABEL, tierPicker, tierSel, wireMsel } from './ranking.js';
import { PROV, PROV_ALL, SVC, TICON } from './language.js';
import { mainIds } from './charts-map.js';
import { filterParams, filtersFromHash } from './routing.js';
import { slChip } from './plan-shortlist.js';
const CMP_MAIN = Object.entries(CFG.tech.technologies).filter(([, t]) => !t.secondary).map(([k]) => k);
const cmp = { m: 'p', t: 'speech_input', provs: null, p: 'google', techs: null, diff: false, none: false, n: 100, langs: null };  // langs: the shortlist's, from its Compare link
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
export function cmpFromHash(h) {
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

// The filters in the headline, so none is forgotten: "Data-only languages of Africa"
const CMP_TIER = { vh: 'Very-high-tier', h: 'High-tier', m: 'Medium-tier', lc: 'Commercial-tier', lk: 'Keyboard-only', lo: 'Open-only', ld: 'Data-only', ln: 'Unrecorded' };
function cmpScope() {
  const list = xs => xs.length > 3 ? `${xs.slice(0, 2).join(', ')} and ${xs.length - 2} more` : xs.length > 1 ? `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}` : xs[0];
  const tiers = TIER_KEYS.map(([k]) => k).filter(k => tierSel.has(k)).map(k => CMP_TIER[k] || TIER_LABEL[k]);
  const where = countrySel.size ? [...countrySel].map(c => COUNTRY_NAMES[c] || c.toUpperCase()) : [...regionSel];
  return `${cmp.langs ? 'shortlisted ' : ''}${tiers.length ? `${list(tiers)} languages` : 'languages'}${where.length ? ` of ${list(where)}` : ''}`;
}
export function comparePage() {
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
    <h2 class="sronly">Compare</h2>
    <div class="controls"><span id="cmregwrap">${regionPicker()}</span><span id="cmctrywrap">${countryPicker()}</span><span id="cmtierwrap">${tierPicker()}</span><span id="cmfamwrap">${familyPicker()}</span><span id="cmscwrap">${scriptPicker()}</span>
      <button type="button" class="reset" id="cmresetf"${!regionSel.size && !countrySel.size && !tierSel.size && !famSel.size && !scriptSel.size && !cmp.langs ? ' hidden' : ''}>Reset filters</button></div>
    <div class="viewbar"><select id="cm-m" aria-label="Compare"><option value="p"${cmp.m === 'p' ? ' selected' : ''}>Compare providers</option><option value="t"${cmp.m === 't' ? ' selected' : ''}>Compare technologies</option></select>
        ${what}${add}<label class="switch" title="Show only languages where columns differ"><input type="checkbox" role="switch" id="cm-diff"${cmp.diff ? ' checked' : ''}><span class="track" aria-hidden="true"></span>Show differences only</label><label class="switch"><input type="checkbox" role="switch" id="cm-none"${cmp.none ? ' checked' : ''}><span class="track" aria-hidden="true"></span>Include unsupported languages</label></div>
    <section class="chart">
      <div class="plan-tablehead"><h3>${esc(cmp.m === 'p' ? CFG.tech.technologies[cmp.t].label : cmpProvName(cmp.p))}: ${esc(cmpScope())} by ${cmp.m === 'p' ? 'provider' : 'technology'}</h3><span>${slChip()} <button type="button" class="chip" id="cm-csv">Download CSV</button> <button type="button" class="chip" id="cm-link">Copy link</button></span></div>
      <div class="legend">${qualityKey}<span><span class="cm-on" aria-hidden="true">✓</span>Offered</span></div>
      <div class="tablebox"><table class="plantab cmptab"><thead><tr><th class="num pc-n">#</th><th class="pc-lang">Language</th><th class="pc-code">Code</th><th class="num cm-spk">Speakers</th>${cols.map(head).join('')}</tr></thead>
      <tbody>${shown.map((r, i) => `<tr><td class="num">${i + 1}</td><td class="pc-ln"><a href="${LH(r.l.code)}" title="${esc(r.l.name)}">${esc(r.l.name)}</a></td><td class="pc-m">${r.l.code}</td><td class="num">${vSpk(r.l) ? people(vSpk(r.l)) : '—'}</td>${r.lv.map((v, j) => `<td class="cm-c"${v === 'part' ? ` title="${esc(cmpPartTitle(r.l, cols[j]))}"` : ''}>${cmpMark(r.l, cols[j], v)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
      ${!cols.length ? `<p class="note">Add a ${cmp.m === 'p' ? 'provider' : 'technology'} to compare.</p>` : rows.length > shown.length ? `${rows.length - shown.length > 100 ? '<button type="button" class="chip more" id="cm-more">Show 100 more</button> ' : ''}<button type="button" class="chip more" id="cm-all">Show all ${rows.length.toLocaleString()}</button>` : ''}
    </section>`;
  const redraw = () => { history.replaceState(history.state, '', cmpHash()); const y = scrollY; comparePage(); scrollTo(0, y); };
  $('#cm-m').onchange = e => { cmp.m = e.target.value; cmp.n = 100; redraw(); };
  $('#cm-diff').onchange = e => { cmp.diff = e.target.checked; cmp.n = 100; redraw(); };
  $('#cm-none').onchange = e => { cmp.none = e.target.checked; cmp.n = 100; redraw(); };
  $('#cmresetf').onclick = () => { regionSel.clear(); countrySel.clear(); setCountryQuery(''); tierSel.clear(); famSel.clear(); scriptSel.clear(); cmp.langs = null; cmp.n = 100; redraw(); };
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
    const q = s => /[",\n]/.test(s) ? `"${String(s).replace(/"/g, '""')}"` : s;
    const name = ([t, p]) => cmp.m === 'p' ? cmpProvName(p) : CFG.tech.technologies[t].label;
    const lines = [['Language', 'Code', 'Speakers', ...cols.flatMap(c => cmpRated(c) ? [name(c), `${name(c)} score`, `${name(c)} quality`] : [name(c)])].map(q).join(',')]
      .concat(rows.map(r => [r.l.name, r.l.code, Math.round(vSpk(r.l) || 0), ...r.lv.flatMap((v, j) => {
        const on = { full: 'yes', part: 'some', none: '' }[v], m = cmpMeasured(r.l, cols[j]);
        return !cmpRated(cols[j]) ? [on] : [on, m ? m.text : '', m ? qualityName(m.band) : on ? qualityName('none') : ''];
      })].map(q).join(',')));
    const blob = new Blob([lines.join('\n') + '\n'], { type: 'text/csv' }), a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = `ltdi-compare-${cmp.m === 'p' ? cmp.t : cmp.p}.csv`; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 0);
  };
  $('#cm-link').onclick = async e => {
    try { await navigator.clipboard.writeText(location.href.split('#')[0] + cmpHash()); flash(e.target, 'Link copied'); } catch (err) { flash(e.target, 'Copy the address bar'); }
  };
  wireMsel('cmregwrap', regionPicker, regionSel, REGIONS.length, () => { redraw(); reopen('cmregwrap'); });
  wireCountries('cmctrywrap', () => { redraw(); reopenCountries('cmctrywrap'); });
  wireMsel('cmtierwrap', tierPicker, tierSel, TIER_KEYS.length, () => { redraw(); reopen('cmtierwrap'); });
  wireMsel('cmfamwrap', familyPicker, famSel, FAMILIES.length, () => { redraw(); reopen('cmfamwrap'); });
  wireMsel('cmscwrap', scriptPicker, scriptSel, SCRIPTS.length, () => { redraw(); reopen('cmscwrap'); });
}
// "In some of its products": which of them offer it
function cmpPartTitle(l, [t, p]) {
  const ids = cmpIds(t, p);
  return ids.map(id => `${[SVC[id][0], SVC[id][1]].filter(Boolean).join(' ')}: ${l._offers.has(id) ? 'offered' : 'not found'}`).join('\n');
}
