// Home: the Index at a glance (the totals, the share by tier and the speakers with no commercial service, for
// every language whatever filters are set elsewhere) and where to start: a question for each kind of visitor,
// with the views that answer it. A few searches the box understands, each opening its results.
import { $, DATA, LANGS, esc } from './core.js';
import { countrySel, regionSel } from './opportunities.js';
import { rankSummary } from './ranking.js';
import { parseSearch, rankingHash } from './search.js';
import { REPO_URL } from './about.js';

const HOME_TRY = ['India no speech-to-text', 'Africa poor ASR', 'Arabic script no OCR'];
const HOME_START = [
  ['How does each language rank, and which are best served?', [['Ranking', '#ranking']]],
  ['Where are languages spoken, and by how many people?', [['Map', '#map'], ['Language pages', 'search']]],
  ['Planning which languages to add to a product?', [['Plan', '#plan'], ['Compare', '#compare']]],
  ['Looking for the biggest gaps to fund or work on?', [['Opportunities', '#opportunities'], ['Charts', '#charts']]],
  ['How good is the technology that exists?', [['Quality', '#quality']]],
  ['Want the data itself, or to see how it’s built?', [['Downloads', '#download'], ['GitHub', REPO_URL]]],
];

export function homePage() {
  // the totals are for every language: the places chosen on another tab are set aside while they're counted
  const saved = [[...regionSel], [...countrySel]];
  regionSel.clear(); countrySel.clear();
  const sum = rankSummary(LANGS);
  saved[0].forEach(r => regionSel.add(r)); saved[1].forEach(c => countrySel.add(c));
  const ed = /^\d{4}-\d{2}$/.test(DATA.edition || '') ? new Date(DATA.edition + '-01T00:00:00Z').toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' }) : DATA.edition;
  const link = ([t, h]) => h === 'search' ? `<button type="button" class="dlink home-find">${esc(t)}</button>`
    : `<a href="${esc(h)}"${/^https?:/.test(h) ? ' target="_blank" rel="noopener"' : ''}>${esc(t)}</a>`;
  $('#view').innerHTML = `<h2 class="sronly">Home</h2>
    <p class="home-lede">The Language Technology Development Index tracks how well technology supports each language, and how much data exists to build more.</p>
    <p class="home-try">Try: ${HOME_TRY.map(x => `<a href="#${esc(rankingHash(parseSearch(x)))}">${esc(x)}</a>`).join(' · ')}</p>
    <div class="rsum-wrap"><div class="rsum home-sum">${sum}</div></div>
    <h3 class="home-h">Where to start</h3>
    <div class="home-start">${HOME_START.map(([q, ls]) => `<div class="home-card"><p>${esc(q)}</p><div>${ls.map(link).join(' · ')}</div></div>`).join('')}</div>
    <p class="home-foot">${esc(ed)} edition · <a href="#about">How the index works, and its limits</a></p>`;
  // Language pages: the search box finds any language
  $('#view').querySelector('.home-find').onclick = () => { const g = $('#go'); g.focus(); g.scrollIntoView({ block: 'center' }); };
}
