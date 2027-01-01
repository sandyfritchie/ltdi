// ----------------------------------------------------------------- charts
// Each chart is a function of what's in view (chartData) that returns its HTML; charts() puts them on the page
import { $, CFG, DATA, HIST, LANGS, abbrev, bestMeasured, esc, go, people } from './core.js';
import {
  REGIONS, TOP_REGIONS, anyFilter, clearFilters, filterBar, inView, rankLabel, regionSel, vSpk, wireFilters
} from './opportunities.js';
import { PROV, PROV_ALL, SVC } from './language.js';
import { bindTips, tipHide, tipShow } from './layout.js';
import {
  LEVELS, TECH_GROUPS, levelOf, mainIds, ownOffers, provCoverage, provider, providerSelect, setProvider
} from './providers.js';

let histMode = 'langs';  // the growth charts count languages, or their speakers
let qProvTech = 'mt';    // the technology the quality-by-provider chart shows
let stripMode = 'all';   // the region chart: every language spoken in a region, or only those from it
let STRIP = [];          // the region chart's dots: {x, y, r, l, tip}
const SERIES_PROV = { deepl: 'deepl', open_mt: 'open', open_asr: 'open' };  // open models count under Open source
const PLEVELS = [['full', 'Offered'], ['part', 'In some of its services'], ['none', 'Not found']];
// Open source isn't one organisation: its services aren't "its"
const OPEN_PLEVELS = [['full', 'Offered'], ['part', 'In some services'], ['none', 'Not found']];
const provSvcs = (prov, name) => prov === 'open' ? 'open source services' : `${name}'s services`;
function provLevel(l, ids) { const n = ids.filter(id => ownOffers(l, id)).length; return n === ids.length ? 'full' : n ? 'part' : 'none'; }
// tooltips name languages by speakers, up to 12 (or 13, rather than "and 1 more"), so they stay readable with thousands of languages
const topNames = ls => {  // the 12 most spoken, picked in one pass rather than sorting the whole list
  let top = ls;
  if (ls.length > 13) { top = []; for (const l of ls) { const s = l.speakers || 0;
    if (top.length < 12 || s > (top[11].speakers || 0)) { let k = top.length; while (k && (top[k - 1].speakers || 0) < s) k--; top.splice(k, 0, l); if (top.length > 12) top.pop(); } } }
  return (top.map(l => esc(l.name)).join(', ') || '—') + (ls.length > 13 ? ` and ${(ls.length - 12).toLocaleString()} more` : ''); };

// The languages in view, and the provider chosen with its own names for the levels
function chartData() {
  const langs = LANGS.filter(inView), P = provider !== 'All';
  return { langs, N: langs.length, P, pn: P ? PROV_ALL[provider] : '', LV: P ? (provider === 'open' ? OPEN_PLEVELS : PLEVELS) : LEVELS };
}
const chartTable = (head, rows) => `<div class="tablebox"><table><thead><tr>${head}</tr></thead>
    <tbody>${rows}</tbody></table></div>`;
const numTh = lab => `<th class="num">${esc(lab)}</th>`;

// ---- 1. how many languages, and speakers, each technology reaches (for one provider: its own services only)
// The key for all providers and the key for one, in the same place, the one not in use hidden: the box is
// the size of the larger, so choosing a provider moves nothing (tests/browser/smoke.js)
function levelKey({ P, LV }) {
  const set = (L, on) => `<div class="lgset"${on ? '' : ' aria-hidden="true"'}>${L.map(([lv, lab]) => `<span><i class="sw" style="background:var(--ord-${lv})"></i>${esc(lab)}</span>`).join('')}</div>`;
  return set(LEVELS, !P) + set(P ? LV : PLEVELS, P);
}
// Each technology's languages by level. Every technology keeps its row; one the provider has no service for is off
function levelRows({ langs, P, LV }) {
  return Object.entries(CFG.tech.technologies).map(([k, t]) => {
    const ids = P ? mainIds(t, provider) : null, off = P && !ids.length;
    const lvl = l => P ? provLevel(l, ids) : levelOf(l, k);
    return { t, off, by: Object.fromEntries(LV.map(([lv]) => [lv, off ? [] : langs.filter(l => lvl(l) === lv)])),
      label: P ? `${t.label} (${ids.map(id => SVC[id][0]).join(', ')})` : t.label };
  });
}
const offRow = t => `<div class="lab off">${esc(t.short || t.label)}</div><div class="stack off"></div>`;
const covRows = html => TECH_GROUPS.map(([g, name]) => {
  const rows = Object.values(CFG.tech.technologies).map((t, i) => (t.group || 'capabilities') === g ? html[i] : '').filter(Boolean);
  return rows.length ? `<p class="prov-sub">${name}</p><div class="covrows">${rows.join('')}</div>` : '';
}).join('');

function languageBars({ N, LV }, rows) {
  return covRows(rows.map(r => {
    if (r.off) return offRow(r.t);
    const segs = LV.filter(([lv]) => r.by[lv].length).map(([lv, lab]) => {
      const n = r.by[lv].length;
      return `<div class="seg ${lv}" tabindex="0" style="flex:${n}" data-tip="${esc(`<b>${esc(r.label)}: ${esc(lab)}</b><br>${n} of ${N}: ${topNames(r.by[lv])}`)}">${n / N >= 0.08 ? n : ''}</div>`;
    }).join('');
    return `<div class="lab" title="${esc(r.label)}">${esc(r.t.short || r.t.label)}</div><div class="stack" role="img" aria-label="${esc(r.label)}: ${LV.map(([lv, lab]) => `${r.by[lv].length} ${lab.toLowerCase()}`).join(', ')}">${segs}</div>`;
  }));
}
const languageTable = ({ LV }, rows) => chartTable(`<th>Technology</th>${LV.map(([, lab]) => numTh(lab)).join('')}`,
  rows.map(r => `<tr><td>${esc(r.t.label)}</td>${LV.map(([lv]) => r.off ? '<td class="num">–</td>' : `<td class="num" title="${topNames(r.by[lv])}">${r.by[lv].length}</td>`).join('')}</tr>`).join(''));

// The same split weighted by speakers: how many people each technology reaches
const spkSum = ls => ls.reduce((n, l) => n + (vSpk(l) || 0), 0);
function speakerShares(langs) {
  const all = spkSum(langs) || 1;
  return { all, pct: v => { const p = v / all * 100; return p > 0 && p < 1 ? '<1%' : Math.round(p) + '%'; } };
}
function speakerBars({ langs, LV }, rows) {
  const { all, pct } = speakerShares(langs);
  return covRows(rows.map(r => {
    if (r.off) return offRow(r.t);
    const segs = LV.filter(([lv]) => spkSum(r.by[lv])).map(([lv, lab]) => {
      const n = spkSum(r.by[lv]);
      return `<div class="seg ${lv}" tabindex="0" style="flex:${n}" data-tip="${esc(`<b>${esc(r.t.label)}: ${esc(lab)}</b><br>${people(n)} speakers (${pct(n)}) in ${r.by[lv].length.toLocaleString()} ${r.by[lv].length === 1 ? 'language' : 'languages'}: ${topNames(r.by[lv])}`)}">${n / all >= 0.08 ? people(n) : ''}</div>`;
    }).join('');
    return `<div class="lab" title="${esc(r.label)}">${esc(r.t.short || r.t.label)}</div><div class="stack" role="img" aria-label="${esc(r.t.label)}: ${LV.map(([lv, lab]) => `${people(spkSum(r.by[lv]))} speakers ${lab.toLowerCase()}`).join(', ')}">${segs}</div>`;
  }));
}
function speakerTable({ langs, LV }, rows) {
  const { pct } = speakerShares(langs);
  return chartTable(`<th>Technology</th>${LV.map(([, lab]) => numTh(lab)).join('')}`,
    rows.map(r => `<tr><td>${esc(r.t.label)}</td>${LV.map(([lv]) => r.off ? '<td class="num">–</td>' : `<td class="num">${people(spkSum(r.by[lv]))} <span class="pct">(${pct(spkSum(r.by[lv]))})</span></td>`).join('')}</tr>`).join(''));
}

// ---- 2. quality: the languages each technology's label puts in each band (ltdi/quality.py: labels); for one
// provider, its own main services' best measured figure, where it offers the language. Bars are drawn to
// one scale, the longest row's count, so rows compare by count as well as by split
const QL = [['good', 'Good'], ['fair', 'Fair'], ['low', 'Low'], ['none', 'Not measured']];
const QP_TECHS = ['mt', 'speech_input', 'ocr'];
const qKey = `<div class="legend ord"><div class="lgset">${QL.map(([q, lab]) => `<span><i class="sw q${q}"></i>${lab}</span>`).join('')}</div></div>`;
function byBand(langs, band) {  // band: a language's; one of none of these (English's "na") isn't counted
  const by = Object.fromEntries(QL.map(([q]) => [q, []]));
  for (const l of langs) { const q = band(l); if (by[q]) by[q].push(l); }
  return by;
}
const bandCount = by => QL.reduce((a, [q]) => a + by[q].length, 0);
const mostBands = rows => Math.max(1, ...rows.filter(Boolean).map(bandCount));
function provBand(k, p) {
  const ids = mainIds(CFG.tech.technologies[k], p);
  return l => ids.some(id => ownOffers(l, id)) ? (bestMeasured(l, ids) || { band: 'none' }).band : null;
}
function bandStack(label, by, max) {
  const n = bandCount(by), segs = QL.filter(([q]) => by[q].length).map(([q, lab]) => {
    const k = by[q].length;
    return `<div class="seg q${q}" tabindex="0" style="flex:${k}" data-tip="${esc(`<b>${esc(label)}: ${esc(lab)}</b><br>${k} of ${n}: ${topNames(by[q])}`)}">${k / max >= 0.06 ? k : ''}</div>`;
  }).join('');
  return `<div class="stack" role="img" aria-label="${esc(label)}: ${QL.map(([q, lab]) => `${by[q].length} ${lab.toLowerCase()}`).join(', ')}">${segs}${max > n ? `<div class="seg-pad" style="flex:${max - n}"></div>` : ''}</div>`;
}
const bandTable = (rows, head) => chartTable(`<th>${head}</th>${QL.map(([, lab]) => numTh(lab)).join('')}`,
  rows.map(([name, by]) => `<tr><td>${esc(name)}</td>${QL.map(([q]) => `<td class="num">${by ? by[q].length : '–'}</td>`).join('')}</tr>`).join(''));

function qualityByTech({ langs, P }) {
  const rows = DATA.quality_order.map(k => {
    const t = CFG.tech.technologies[k], off = P && (k === 'llm' || !mainIds(t, provider).length);
    return [t, off ? null : byBand(langs, P ? provBand(k, provider) : l => l.quality[k])];
  }), max = mostBands(rows.map(r => r[1]));
  return { bars: rows.map(([t, by]) => by ? `<div class="lab">${esc(t.short || t.label)}</div>${bandStack(t.label, by, max)}` : offRow(t)).join(''),
    table: bandTable(rows.map(([t, by]) => [t.label, by]), 'Technology') };
}
// The same split for each provider with a measured service for the technology, alphabetically, open source
// last; every technology's chart keeps as many rows as the longest, so switching moves nothing below it
function qualityByProvider({ langs }) {
  const measured = k => {
    const has = p => mainIds(CFG.tech.technologies[k], p).some(id => DATA.figures[id]);
    return [...Object.keys(PROV).filter(p => p !== 'open' && has(p)).sort((a, b) => PROV[a].localeCompare(PROV[b])), ...(has('open') ? ['open'] : [])];
  };
  const rows = measured(qProvTech).map(p => [p === 'open' ? 'Open source' : PROV[p], byBand(langs, provBand(qProvTech, p))]);
  const max = mostBands(rows.map(r => r[1])), spare = Math.max(...QP_TECHS.map(k => measured(k).length)) - rows.length;
  return { bars: rows.map(([name, by]) => `<div class="lab">${esc(name)}</div>${bandStack(`${CFG.tech.technologies[qProvTech].label}, ${name}`, by, max)}`).join('')
      + '<div class="lab" aria-hidden="true"></div><div class="stack" aria-hidden="true"></div>'.repeat(spare),
    table: bandTable(rows, 'Provider') };
}

// ---- 3. over time: one small chart for each kind of support, and what each half-year added
// One string per series and language: '1', '0' or '.' (no data) for each period; a language not listed has
// the series' usual one (HIST.base)
const histStr = (key, code) => (HIST.values[key] || {})[code] ?? (HIST.base || {})[key] ?? '';
const histSeries = () => Object.entries(HIST ? HIST.series : {}).filter(([key]) => provider === 'All' || SERIES_PROV[key] === provider);

// Each series' count at each period (null where it has no record), and the languages it gained at each,
// against its previous recorded period
function historyCounts(langs, series, wt) {
  const P = HIST.periods, vals = {}, gained = {};
  for (const [key] of series) {
    const strs = langs.map(l => histStr(key, l.code)), tot = P.map(() => 0), seen = P.map(() => false);
    strs.forEach((str, j) => { for (let i = 0; i < str.length; i++) { const c = str[i]; if (c === '1') { tot[i] += wt(langs[j]); seen[i] = true; } else if (c === '0') seen[i] = true; } });
    vals[key] = tot.map((v, i) => seen[i] ? v : null);
    const avail = P.map((p, i) => i).filter(i => vals[key][i] != null);
    gained[key] = Object.fromEntries(avail.slice(1).map((i, k) => [i, strs.flatMap((str, j) => str[i] === '1' && str[avail[k]] !== '1' ? [langs[j]] : [])]));
  }
  return { vals, gained };
}

// How a series grew, as a step line
function growthPanel([key, label], { N }, { vals: VALS, gained: GAINED }, YMAX) {
  const spkMode = histMode === 'speakers', vals = VALS[key];
  const P = HIST.periods, W = 300, Ht = 150, L = spkMode ? 38 : 30, R = spkMode ? 44 : 34, T = 12, B = 26;
  const axisN = v => !v ? '0' : abbrev(v, () => 1).replace(/\.0(?=[A-Z])/, '');
  const x = i => L + i * (W - L - R) / (P.length - 1), y = v => T + (Ht - T - B) * (1 - v / Math.max(YMAX, 1));
  const yearTicks = P.map((p, i) => [p, i]).filter(([p]) => p.endsWith('-12') && ['2019', '2022', '2025'].includes(p.slice(0, 4)));
  const pts = vals.map((v, i) => v == null ? null : [x(i), y(v), v, i]).filter(Boolean);
  if (!pts.length) return '';
  const step = pts.map(([px, py], j) => j ? `H${px.toFixed(1)}V${py.toFixed(1)}` : `M${px.toFixed(1)},${py.toFixed(1)}`).join('');
  const area = `${step}V${y(0)}H${pts[0][0].toFixed(1)}Z`;
  const last = pts[pts.length - 1];
  const hits = pts.map(([px, , v, i], j) => {
    const prev = j ? vals[pts[j - 1][3]] : null;
    const gained = j ? GAINED[key][i] || [] : [];
    const when = (P[i].endsWith('-06') ? 'Mid ' : 'End ') + P[i].slice(0, 4);
    const tip = `<b>${when}</b><br>${histMode === 'speakers' ? `${people(v)} speakers` : `${v} of ${N} languages`}${gained.length ? `<br>New: ${topNames(gained)}` : ''}`;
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
}

// One row of bars per source, a bar for each half-year's additions
function additions(series, { vals: VALS, gained: GAINED }, wt) {
  const P = HIST.periods;
  const gains = series.map(([key, label]) => {
    const avail = P.map((p, i) => i).filter(i => VALS[key][i] != null);
    return [key, label, avail.slice(1).map(i => { const g = GAINED[key][i] || [];
      return [i, g, g.reduce((n, l) => n + wt(l), 0)]; })];
  }).filter(([, , gs]) => gs.some(g => g[1].length));  // sources that launched in one release add nothing later
  const gTop = Math.max(1, ...gains.flatMap(([, , gs]) => gs.map(g => g[2])));
  const AW = 720, AH = 64, AL = 8, AR = 8, AT = 16, AB = 4, bw = (AW - AL - AR) / P.length;
  const ax = i => AL + i * bw;
  return gains.length ? `<div class="added">${gains.map(([key, label, gs]) => `<div class="added-row"><div class="added-lab">${esc(label)}</div>
      <svg viewBox="0 0 ${AW} ${AH}" role="img" aria-label="${esc(label)}: ${gs.filter(g => g[1].length).map(([i, g]) => `${P[i]} ${g.length}`).join(', ') || 'no additions'}">
        <line x1="${AL}" x2="${AW - AR}" y1="${AH - AB}" y2="${AH - AB}" stroke="var(--rule)"/>
        ${gs.map(([i, g, v]) => { const h = v ? Math.max(2, (AH - AT - AB) * v / gTop) : 0, when = (P[i].endsWith('-06') ? 'First half of ' : 'Second half of ') + P[i].slice(0, 4);
          return `${h ? `<rect x="${(ax(i) + 2).toFixed(1)}" y="${(AH - AB - h).toFixed(1)}" width="${(bw - 4).toFixed(1)}" height="${h.toFixed(1)}" rx="2" fill="var(--accent)"/>` : ''}${g.length && v / gTop > 0.06 ? `<text x="${(ax(i) + bw / 2).toFixed(1)}" y="${(AH - AB - h - 4).toFixed(1)}" text-anchor="middle" font-size="11" fill="var(--ink)">${histMode === 'speakers' ? people(v) : g.length}</text>` : ''}
            <rect x="${ax(i).toFixed(1)}" y="0" width="${bw.toFixed(1)}" height="${AH}" fill="transparent" tabindex="0" role="img" aria-label="${esc(`${when}: ${g.length ? `${g.length} ${g.length === 1 ? 'language' : 'languages'} added` : 'none added'}`)}" data-tip="${esc(`<b>${when}</b><br>${g.length ? `${g.length} ${g.length === 1 ? 'language' : 'languages'} added${histMode === 'speakers' ? ` (${people(v)} speakers)` : ''}: ${topNames(g)}` : 'None added'}`)}"/>`; }).join('')}
      </svg></div>`).join('')}
      <div class="added-row"><div></div><svg viewBox="0 0 ${AW} 16" aria-hidden="true">${P.map((p, i) => p.endsWith('-12') ? `<text x="${(ax(i)).toFixed(1)}" y="12" text-anchor="middle" font-size="11" fill="var(--muted)">${p.slice(0, 4)}</text>` : '').join('')}</svg></div></div>` : '';
}

function growthTable(langs, series) {
  const years = HIST.periods.map((p, i) => [p, i]).filter(([p]) => p.endsWith('-12'));
  return chartTable(`<th>Kind of support</th>${years.map(([p]) => numTh(p.slice(0, 4))).join('')}`,
    series.map(([k, lab]) => `<tr><td>${esc(lab)}</td>${years.map(([, i]) => { let n = 0, any = false;
      for (const l of langs) { const c = histStr(k, l.code)[i]; if (c === '1') { n++; any = true; } else if (c === '0') any = true; }
      return `<td class="num">${any ? n : '—'}</td>`; }).join('')}</tr>`).join(''));
}

function growthCharts(c) {
  if (!HIST) return { panels: '<p class="note">No history collected yet.</p>', added: '', table: '' };
  const spkMode = histMode === 'speakers', series = histSeries(), wt = spkMode ? (l => vSpk(l) || 0) : (() => 1);
  const counts = historyCounts(c.langs, series, wt);
  // one scale for all panels, up to a round number just above the largest count, so they compare
  const top = Math.max(1, ...Object.values(counts.vals).flat().filter(v => v != null));
  const mag = 10 ** Math.floor(Math.log10(top)), round = [1, 2, 2.5, 5, 10].map(m => m * mag).find(v => v >= top);
  const panels = series.map(s => growthPanel(s, c, counts, spkMode ? round : Math.min(c.N, round))).join('');
  return { added: additions(series, counts, wt), table: growthTable(c.langs, series),
    panels: series.length ? `<div class="multiples">${panels}</div>`
      : `<p class="note">No history collected yet for ${esc(provSvcs(provider, c.pn))}.</p>` };
}

// ---- 4. LTDI by region, a dot for each language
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
// Its dots. Each row's are a few shapes (crowded rows split in eight, so overlaps still darken where languages
// cluster), and the dot under the pointer is found from STRIP (not one link per dot, which would be thousands
// of elements, slow on phones and thousands of keyboard stops)
function regionStrip({ langs, P, pn }) {
  const regs = regionSel.size ? REGIONS.filter(r => regionSel.has(r)) : TOP_REGIONS;  // the five, or those chosen
  const sval = l => P ? provCoverage(l, provider).share : l.ltdi;
  const SW = Math.max(340, Math.min(720, (window.innerWidth || 720) - 70)), lab = SW < 500 ? 92 : 120, top = 26, rowH = 58, x1 = 1.0;
  const x0 = P || LANGS.some(l => l.ltdi < 0.3) ? 0 : 0.3;  // start at 0 once any language scores that low
  const sx = v => lab + (Math.max(x0, v) - x0) / (x1 - x0) * (SW - lab - 30);
  const SH = top + regs.length * rowH + 24;
  STRIP = [];
  const stripRows = [];
  const tipOf = l => `<b>${esc(l.name)}</b><br>${P ? `${esc(pn)}: ${provCoverage(l, provider).n} of ${provCoverage(l, provider).of} services` : `LTDI ${l.ltdi.toFixed(3)} · rank ${rankLabel(l)}`}`;
  const row = (r, i) => {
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
    const mean = ls.reduce((n, l) => n + sval(l), 0) / ls.length, spk = spkSum(ls);
    const wmean = spk ? ls.reduce((n, l) => n + (vSpk(l) || 0) * sval(l), 0) / spk : null;
    stripRows.push([r, ls.length, mean, wmean, hiName, loName]);
    return `<text x="0" y="${cy + 4}" fill="var(--ink)" font-size="13" font-weight="600">${esc(r)}</text>
      ${[...Array(crowd ? 8 : 1).keys()].map(g => `<path d="${dots.filter((d, k) => !crowd || k % 8 === g).map(d => `M${(d.x - rad).toFixed(1)},${d.y}a${rad},${rad} 0 1,0 ${2 * rad},0a${rad},${rad} 0 1,0 ${-2 * rad},0`).join('')}" fill="var(--accent)" fill-opacity="${crowd ? 0.45 : 0.85}" stroke="var(--surface)" stroke-width="${crowd ? 0 : 2}"/>`).join('')}
      <text x="${sx(sval(lo))}" y="${cy + 24}" text-anchor="middle" fill="var(--muted)" font-size="11">${esc(loName)}</text>
      ${ls.length > 1 ? `<text x="${Math.min(sx(sval(hi)), SW - 4)}" y="${cy - 14}" text-anchor="${sx(sval(hi)) > SW - 40 ? 'end' : 'middle'}" fill="var(--muted)" font-size="11">${esc(hiName)}</text>` : ''}`;
  };
  const svg = `<svg id="strip" viewBox="0 0 ${SW} ${SH}" role="img" aria-label="${esc(P ? `Share of ${provSvcs(provider, pn)} covering each language, by region` : 'LTDI of each language, by region')}: one dot per language; the table below lists each region's figures" style="width:100%;height:auto">
    <g class="grid">${(P ? [0, 0.25, 0.5, 0.75, 1.0] : x0 ? [0.4, 0.6, 0.8, 1.0] : [0, 0.2, 0.4, 0.6, 0.8, 1.0]).map(v => `<line x1="${sx(v)}" x2="${sx(v)}" y1="${top - 6}" y2="${SH - 22}"/><text x="${sx(v)}" y="${SH - 6}" text-anchor="middle">${P ? Math.round(v * 100) + '%' : v.toFixed(1)}</text>`).join('')}</g>
    ${regs.map(row).join('')}
    <circle id="strip-hit" r="7" fill="none" stroke="var(--ink)" stroke-width="2" visibility="hidden" pointer-events="none"/>
  </svg>`;
  const fmtS = v => v == null ? '—' : P ? Math.round(v * 100) + '%' : v.toFixed(3);
  return { svg, table: `<div class="tablebox"><table><thead><tr><th>Region</th><th class="num">Languages</th><th class="num">Mean ${P ? 'share' : 'LTDI'}</th><th class="num">Speaker-weighted mean</th><th>Highest</th><th>Lowest</th></tr></thead><tbody>${stripRows.map(([r, n, mean, wmean, hi, lo]) =>
    `<tr><td>${esc(r)}</td><td class="num">${n.toLocaleString()}</td><td class="num">${fmtS(mean)}</td><td class="num">${fmtS(wmean)}</td><td>${esc(hi)}</td><td>${esc(lo)}</td></tr>`).join('')}</tbody></table></div>` };
}

// ---- the page
const chartChips = (label, attr, opts, on) => `<span class="chips" role="group" aria-label="${label}">${opts.map(([k, lab]) => `<button type="button" class="chip" data-${attr}="${k}" aria-pressed="${on === k}">${lab}</button>`).join('')}</span>`;

export function charts() {
  const c = chartData(), { N, P } = c, rows = levelRows(c), key = levelKey(c);
  const quality = qualityByTech(c), byProv = qualityByProvider(c), strip = regionStrip(c), growth = growthCharts(c);
  const short = k => esc(CFG.tech.technologies[k].short || CFG.tech.technologies[k].label);
  $('#view').innerHTML = `<div class="controls">${filterBar('c')}${providerSelect('cpsel')}<span class="note" style="margin:0">${N.toLocaleString()} languages</span>
      <button type="button" class="reset" id="cresetf"${!anyFilter() && !P ? ' hidden' : ''}>Reset filters</button></div>
    <section class="chart">
      <h3>Languages reached by each technology</h3>
      <div class="legend ord">${key}</div>
      ${languageBars(c, rows)}

      <details class="tbl"><summary>Show as a table</summary>${languageTable(c, rows)}</details>
    </section>
    <section class="chart">
      <h3>Speakers reached by each technology</h3>
      <div class="legend ord">${key}</div>
      ${speakerBars(c, rows)}
      <details class="tbl"><summary>Show as a table</summary>${speakerTable(c, rows)}</details>
    </section>
    <section class="chart">
      <h3>Languages by quality</h3>
      ${qKey}
      <div class="covrows">${quality.bars}</div>
      <details class="tbl"><summary>Show as a table</summary>${quality.table}</details>
    </section>
    <section class="chart">
      <div class="plan-tablehead"><h3>Languages by quality, for each provider</h3>${chartChips('Technology', 'qp', QP_TECHS.map(k => [k, short(k)]), qProvTech)}</div>
      ${qKey}
      <div class="covrows">${byProv.bars}</div>
      <details class="tbl"><summary>Show as a table</summary>${byProv.table}</details>
    </section>
    <section class="chart">
      <div class="plan-tablehead"><h3>${P ? 'Provider coverage by region' : 'Scores by region'}</h3>${chartChips('Which languages', 'sm', [['all', 'Spoken in region'], ['home', 'From the region']], stripMode)}</div>
      ${strip.svg}
      <details class="tbl"><summary>Show as a table</summary>${strip.table}</details>
    </section>
    ${P && !histSeries().length ? '' : `<section class="chart">
      <div class="plan-tablehead"><h3>Support growth since 2019</h3>${chartChips('Count', 'hm', [['langs', 'Languages'], ['speakers', 'Speakers']], histMode)}</div>
      ${growth.panels}
      <details class="tbl"><summary>Show as a table</summary>${growth.table}</details>
    </section>
    ${growth.added ? `<section class="chart">
      <h3>When languages were added</h3>
      ${growth.added}
    </section>` : ''}`}`;
  bindTips($('#view'));
  bindStrip();
  // keep the page where it is when a filter redraws the charts below
  const redraw = change => { const y = scrollY; change(); charts(); scrollTo(0, y); };
  const chips = (attr, set) => $('#view').querySelectorAll(`[data-${attr}]`).forEach(b => b.onclick = () => redraw(() => set(b.dataset[attr])));
  wireFilters('c', charts);
  $('#cpsel').onchange = e => redraw(() => setProvider(e.target.value));
  chips('sm', v => { stripMode = v; }); chips('qp', v => { qProvTech = v; }); chips('hm', v => { histMode = v; });
  $('#cresetf').onclick = () => redraw(() => { clearFilters(); setProvider('All'); });
}
