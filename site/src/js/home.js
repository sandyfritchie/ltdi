// Home: the Index at a glance (the totals, the share by tier and the speakers with no commercial service, for
// every language whatever filters are set elsewhere) and where to start: a question for each kind of visitor,
// with the views that answer it. A few searches the box understands, each opening its results.
import { $, DATA, LANGS, esc } from './core.js';
import { countrySel, peopleIn, regionSel } from './opportunities.js';
import { TIER_KEYS, rankSummary } from './ranking.js';
import { parseSearch, rankingHash } from './search.js';
import { REPO_URL } from './about.js';

// Sample questions: searches a click runs, each a few conditions at once (not the box's own examples)
const HOME_ASK = [
  'languages in Africa with over 1m speakers and MT but no speech-to-text',
  'Austronesian languages in the Philippines with MT and speech-to-text',
  'languages in China with over 1m speakers and no translation',
  'languages in Oceania in the data only tier with over 10k speakers',
  'languages in Africa with speech-to-text from Microsoft',
  'languages in Europe with fewer than 100k speakers and translation',
];
// the technologies the opening counts as "some language technology": a commercial service for any of them
const HOME_SERVED = ['mt', 'speech_input', 'llm'];
const HOME_START = [
  ['How does each language rank, and which are best served?', [['Search the ranking', '#ranking']]],
  ['Where are languages spoken, and by how many people?', [['Explore the map', '#map']]],
  ['Planning which languages to add to a product?', [['Build a plan', '#plan'], ['Compare languages', '#compare']]],
  ['Looking for the biggest gaps to fund or work on?', [['Find opportunities', '#opportunities'], ['Browse the charts', '#charts']]],
  ['How good is the technology that exists?', [['See quality results', '#quality']]],
  ['Want the data itself, or to see how it’s built?', [['Download the data', '#download'], ['Read the code on GitHub', REPO_URL]]],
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
    `Around <b>${Math.round(share * 100)}%</b> have access to some language technologies, like automatic translation, voice transcription or generative AI.`,
    `But they speak only <b>${Math.round(nServed / 7000 * 100)}%</b> of the world’s languages, around <b>${round(nServed, 10)}</b>.`,
    `For the other <b>${(Math.floor((7000 - nServed) / 100) * 100).toLocaleString()}+</b>, support is patchy, uneven or simply non-existent.`,
    `We track technology support and data availability for <b>${LANGS.length.toLocaleString()}</b> languages.`,
  ].map(x => `<p>${x}</p>`).join('');
}

export function homePage() {
  // the totals are for every language: the places chosen on another tab are set aside while they're counted
  const saved = [[...regionSel], [...countrySel]];
  regionSel.clear(); countrySel.clear();
  const sum = rankSummary(LANGS);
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
    <h3 class="home-h">Sample questions</h3>
    <div class="home-asks">${HOME_ASK.map(q => `<a class="home-cta home-ask" href="#${esc(rankingHash(parseSearch(q)))}">${ARROW}<span>${esc(q[0].toUpperCase() + q.slice(1)).replace(/-/g, '\u2011')}</span></a>`).join('')}</div>
    <h3 class="home-h">Explore the data</h3>
    <div class="home-start">${HOME_START.map(([q, ls]) => `<div class="home-card"><p>${esc(q)}</p><div class="home-ctas">${ls.map(link).join('')}</div></div>`).join('')}</div>
`;
}
