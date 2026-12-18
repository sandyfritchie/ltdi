// Home: the Index at a glance (the totals, the share by tier and the speakers with no commercial service, for
// every language whatever filters are set elsewhere) and where to start: a question for each kind of visitor,
// with the views that answer it. A few searches the box understands, each opening its results.
import { $, DATA, LANGS, esc } from './core.js';
import { countrySel, peopleIn, regionSel } from './opportunities.js';
import { rankSummary } from './ranking.js';
import { REPO_URL } from './about.js';

// the technologies the opening counts as "some language technology": a commercial service for any of them
const HOME_SERVED = ['mt', 'speech_input', 'llm'];
const HOME_START = [
  ['How does each language rank, and which are best served?', [['Ranking', '#ranking']]],
  ['Where are languages spoken, and by how many people?', [['Map', '#map'], ['Language pages', 'search']]],
  ['Planning which languages to add to a product?', [['Plan', '#plan'], ['Compare', '#compare']]],
  ['Looking for the biggest gaps to fund or work on?', [['Opportunities', '#opportunities'], ['Charts', '#charts']]],
  ['How good is the technology that exists?', [['Quality', '#quality']]],
  ['Want the data itself, or to see how it’s built?', [['Downloads', '#download'], ['GitHub', REPO_URL]]],
];

// The opening, beside the statement: one sentence a line, its figures worked out from this edition
function homeStory() {
  // the share of people is by first language (build_site), rounded down to 5%: some languages' counts include
  // second-language speakers
  const served = LANGS.filter(l => HOME_SERVED.some(k => !l.gaps[k])), world = peopleIn(LANGS)[0];
  const share = Math.floor((DATA.served_l1_share || 0) * 20) / 20, nServed = served.length, rest = LANGS.length - nServed;
  const round = (n, to) => (Math.round(n / to) * to).toLocaleString();
  const bil = (world / 1e9).toFixed(1).replace(/\.0$/, '');
  const nq = DATA.quality_n || 0;
  return [
    `Over <b>7,000</b> languages are in use today by the world’s <b>${bil} billion</b> people.`,
    `Around <b>${Math.round(share * 100)}%</b> of people have some kind of language technology in their first language, such as automatic translation, voice transcription or chatbots.`,
    `But they speak only around <b>${Math.round(nServed / LANGS.length * 100)}%</b> of the world’s languages, about <b>${round(nServed, 10)}</b>.`,
    `For the other <b>${round(rest, 100)}</b> languages, technology support is patchy, uneven or, in most cases, simply non-existent.`,
    `We track <b>${LANGS.length.toLocaleString()}</b> spoken languages and the technologies that support them, with quality evaluations for <b>${nq}</b>.`,
  ].map(x => `<p>${x}</p>`).join('');
}

export function homePage() {
  // the totals are for every language: the places chosen on another tab are set aside while they're counted
  const saved = [[...regionSel], [...countrySel]];
  regionSel.clear(); countrySel.clear();
  const sum = rankSummary(LANGS);
  saved[0].forEach(r => regionSel.add(r)); saved[1].forEach(c => countrySel.add(c));
  const link = ([t, h]) => h === 'search' ? `<button type="button" class="dlink home-find">${esc(t)}</button>`
    : `<a href="${esc(h)}"${/^https?:/.test(h) ? ' target="_blank" rel="noopener"' : ''}>${esc(t)}</a>`;
  $('#view').innerHTML = `<h2 class="sronly">Home</h2>
    <div class="home-hero"><p class="home-lede">The Language Technology Development Index tracks how well technology supports each language, and how much data exists to build more.</p>
      <div class="home-story">${homeStory()}</div></div>
    <div class="rsum-wrap"><div class="rsum home-sum">${sum}</div></div>
    <h3 class="home-h">Where to start</h3>
    <div class="home-start">${HOME_START.map(([q, ls]) => `<div class="home-card"><p>${esc(q)}</p><div>${ls.map(link).join(' · ')}</div></div>`).join('')}</div>
`;
  // Language pages: the search box finds any language
  $('#view').querySelector('.home-find').onclick = () => { const g = $('#go'); g.focus(); g.scrollIntoView({ block: 'center' }); };
}
