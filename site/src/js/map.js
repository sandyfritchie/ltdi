// ---------------------------------------------------------------- map
import {
  $, ALL, BY, DATA, LANGS, LH, curRoute, curView, esc, getJSON, go, navBox, people, tierOf
} from './core.js';
import {
  countryInRegions, areaLabels, inFamily, inScript, countrySel, inView, rankLabel, regionFrame, regionSel, reopenCountries, filterBar,
  wireFilters, anyFilter, clearFilters
} from './opportunities.js';
import { inSpk, TIER_KEYS, TIER_LABEL, tierSel } from './ranking.js';
import { bindTips, tipHide, tipShow } from './layout.js';
import { offeredBy, provider, providerSelect, setProvider } from './providers.js';

// The map's outlines, areas and points: inline in the preview; on the public site its own file
// (data/map.json), loaded once the first view is drawn, or at once for a view that draws a map
export let GEO = window.LTDI_DATA ? null : JSON.parse(document.getElementById('ltdi-map').textContent || 'null');
let geoLoading = null;
const NOMAP = new Set(DATA.nomap || []);  // languages with no area or point: no small map on their pages
export function loadGeo() {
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
export const TIERC = { vh: '--t-vh', h: '--t-h', m: '--t-m', lc: '--t-lc', lk: '--t-lk', lo: '--t-lo', ld: '--t-ld', ln: '--t-ln', l: '--t-l' };
const bgDots = (pts, r) => pts.map(p => `M${(p[2] - r).toFixed(2)},${p[3]}a${r.toFixed(2)},${r.toFixed(2)} 0 1,0 ${(2 * r).toFixed(2)},0a${r.toFixed(2)},${r.toFixed(2)} 0 1,0 ${(-2 * r).toFixed(2)},0`).join('');
let mapR = null;  // base radii for the current render
let mapFocus = null, mapFocusFresh = false;  // a language found with the search box while the map is showing
// "Show English, French, Spanish, Portuguese and Arabic" off: those five left off the map
let mapMajors = false;  // off to begin with: the languages that belong to each place
const MAP_MAJORS = new Set(['en', 'fr', 'es', 'pt', 'ar']);
export function onMap(l) { return mapMajors || !MAP_MAJORS.has(l.code) || l.code === mapFocus; }
let mapView = null;  // the map's zoom, kept while the map page redraws (switching areas and dots, say)
// Map view: the areas where languages are spoken, shaded by tier (Glottography), or a dot per language
let mapMode = 'areas';
export let AREAS = GEO && GEO.areas;  // embedded with the basemap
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
export function officialNames() {
  const ns = [...OFFICIAL_AREA].filter(c => BY[c]).map(c => BY[c].name).sort();
  return ns.length > 1 ? `${ns.slice(0, -1).join(', ')} and ${ns[ns.length - 1]}` : ns[0] || '';
}
// A small map on a language's page: its area in the atlas, or its dot where it has none, framed as the
// Map tab frames a language found with the search box. Selecting it opens the language on the Map tab.
const MINI_ASPECT = 0.62;
export function miniMap(l) {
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
export function bindMiniMap(l) {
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

// The languages the Map shows: those in view that the provider chosen offers: English, French... count once their switch is on
export const inMapView = l => inView(l) && offeredBy(l, provider) && onMap(l);

// The map has the region, country and tier filters; the search box finds a language on it
export function mapPage() {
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
  $('#mpsel').onchange = e => { setProvider(e.target.value); const y = scrollY; mapPage(); scrollTo(0, y); };
  $('#mresetf').onclick = () => { const y = scrollY; clearFilters(); setProvider('All'); mapFocus = null; mapView = null; mapPage(); scrollTo(0, y); };
  $('#mmajors').onchange = e => { mapMajors = e.target.checked; const y = scrollY; mapPage(); scrollTo(0, y); };
  // a language found on the map (with the search box, or from a language page's small map) stays in the box
  const F = mapFocus && BY[mapFocus];
  navBox('map', 'Search for languages, technologies and more', F ? `${F.name} (${F.code})` : '');
}
// for other modules, which can read these bindings but not assign them
export function setMapFocus(v) { mapFocus = v; }
export function setMapFocusFresh(v) { mapFocusFresh = v; }
export function setMapView(v) { mapView = v; }
