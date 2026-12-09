// ---------------------------------------------------------------- about
// What's tracked, the rule for including a service, and what's known to be missing
import { $, DATA, LANGS, LH, PATHS, curRoute, esc, numWord } from './core.js';
import { TIER_KEYS, TIER_LABEL } from './ranking.js';
import { PROV_ALL, PROV_ORDER } from './language.js';
import { TIERC, loadGeo, officialNames } from './charts-map.js';
function inclusionSection() {
  const S = DATA.services;
  const by = role => S.filter(s => s.role === role);
  const companies = [...new Set([...by('consumer'), ...by('regional')].map(s => s.provider))].sort((a, b) => PROV_ORDER.indexOf(a) - PROV_ORDER.indexOf(b));
  const regional = [...new Set(by('regional').map(s => s.provider))].sort((a, b) => PROV_ORDER.indexOf(a) - PROV_ORDER.indexOf(b));
  return `<h3>What's included and why</h3>
    <p>The Index tracks ${by('consumer').length + by('regional').length} commercial services from ${companies.length} providers (${companies.map(p => esc(PROV_ALL[p] || p)).join(', ')}), ${by('open').length} open models and tools, and ${by('measured').length} published LLM benchmark results. Every service, with what it counts for, is in <a href="${REPO_URL}/blob/main/config/services.csv" target="_blank" rel="noopener">config/services.csv</a>.</p>
    <p>A service is included when it's a product or open tool people and developers use across many languages, and its maker publishes an official list of the languages it supports (or, for a benchmark, results per language) that can be read, cited and re-checked. Lists are read from those official pages, not from testing the products, so a service that works in a language it doesn't list isn't counted for it. Services that cover only some regions (from ${regional.map(p => esc(PROV_ALL[p] || p)).join(', ')}) are included for the languages they list, and count together as one extra service, so a language they don't serve isn't marked down for it.</p>
    <p>Services known to be missing, because their makers publish no list of languages, include Samsung Keyboard, the Facebook, WhatsApp and Google Search interfaces, and models whose makers give a number of languages but no names (Gemma, Muse Glimmer and DeepSeek). They'll be added where an official language list can be read reliably; to propose one, send a link to its official language list (see below).</p>`;
}
// How much ranks depend on the method's working choices (ltdi.sensitivity)
function stabilitySection() {
  const S = DATA.sensitivity;
  if (!S) return '';
  return `<h3>How stable the ranks are</h3>
    <p>The weights, goalposts and floor are working choices. To see how much the ranking depends on them, every language was re-scored ${S.draws.toLocaleString()} times with different choices drawn at random: each weight from half to one and a half times its value, each data goal up to ten times higher or lower, and the floor from 0.025 to 0.075. The table shows how far ranks move in 90% of these re-scorings.</p>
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
    <p>Two earlier studies classify languages by their digital resources. LTDI broadly agrees with both: its median score never falls from one of their groups to the next. No two such measures agree exactly, since each draws on different, incomplete sources from a different year.</p>
    <h4>Joshi et al. (2020), resource classes</h4>
    <p class="note"><a href="${esc(J.source)}" target="_blank" rel="noopener">The State and Fate of Linguistic Diversity and Inclusion in the NLP World</a>: six classes by labelled and unlabelled data. ${J.n.toLocaleString()} ranked languages have a class; rank correlation with LTDI ${J.spearman.toFixed(2)}.</p>
    ${table(J, 'Class')}${dis(J, o => `class ${o}`)}
    <h4>Simons, Thomas and White (2022), Digital Language Support</h4>
    <p class="note"><a href="${esc(D.paper)}" target="_blank" rel="noopener">Assessing Digital Language Support on a Global Scale</a>: five levels from 143 tools' language lists, ${esc(D.as_of)}. Only a 10% sample is public (<a href="${esc(D.source)}" target="_blank" rel="noopener">sil-ai/dls-results</a>), of which ${D.n.toLocaleString()} languages match ranked ones; rank correlation with their score ${D.spearman.toFixed(2)}, with their level ${D.spearman_level.toFixed(2)}.</p>
    ${table(D, 'Level')}${dis(D, o => o)}
    ${B ? `<h4>All three compared</h4>
    <p>The useful question is whether LTDI differs from them more than they differ from each other. On the ${B.n} languages all three cover, LTDI agrees with each study more closely than the two studies agree with each other (rank correlations; 1 would be the same order):</p>
    <div class="tablebox vpair"><table class="covtab"><thead><tr><th>Measure</th><th>Compared with</th><th class="num">Correlation</th></tr></thead>
    <tbody>${pair('Joshi et al.', 'Digital Language Support', B.joshi_dls)}${pair('LTDI', 'Joshi et al.', B.ltdi_joshi)}${pair('LTDI', 'Digital Language Support', B.ltdi_dls)}</tbody></table></div>` : ''}`;
}
// How a service's languages are counted, said wherever a count appears (About, Charts, For providers)
const COUNTING_NOTE = "Each count is the number of distinct languages in the provider's own published list, read from the page linked on every language's profile. A list often has several entries for one language: English for each country, a language in two scripts, or both a language and its varieties. Those count once here, so a count is usually lower than the company's own figure, which may count them separately.";
export const CORRECTIONS_EMAIL = 'corrections@langtechindex.org';
const SUPPORT_EMAIL = 'support@langtechindex.org';
const INDEPENDENCE = "The Index is maintained by Sandy Ritchie, an independent researcher previously at Google and Google DeepMind. The Index has no funding from, and no affiliation with, any company or organisation whose products or data it tracks, and every company is counted by the same rules.";
// Services listed by provider, alphabetically (open source and benchmarks last), then by name
const provRank = p => { const i = PROV_ORDER.indexOf(p); return i < 0 ? PROV_ORDER.length : i; };
const svcSort = (a, b) => provRank(a[1]) - provRank(b[1]) || a[0].localeCompare(b[0]);
// For providers: how a company's numbers are made, which companies count, and how to correct them
export function providersPage() {
  const C = DATA.coverage || { tech: [] }, T = DATA.config.dimensions.tech.technologies;
  const role = r => ({ consumer: 'Worldwide', regional: 'Some regions', open: 'Open model', quality: 'Benchmark' })[r] || r;
  // LLM lists differ in kind (an app's interface languages, or a model's), so say which each is
  const kindOf = (label, name, prov) => { if (label !== T.llm.label) return '';
    const s = DATA.services.find(x => x.technology === 'llm' && x.role === 'consumer' && x.name === name && x.provider === prov);
    return s ? `<br><span class="muted small">${esc(s.kind)}</span>` : ''; };
  const rows = C.tech.filter(([, , svcs]) => svcs.some(x => x[2] !== 'quality')).map(([label, , svcs]) => svcs.filter(x => x[2] !== 'quality').sort(svcSort)
    .map(([name, prov, r, n, ent], i) => `<tr>${i ? '' : `<td rowspan="${svcs.filter(x => x[2] !== 'quality').length}">${esc(label)}</td>`}<td>${esc(name)}${prov && PROV_ALL[prov] && !name.includes(PROV_ALL[prov]) && prov !== 'open' ? ` <span class="muted">${esc(PROV_ALL[prov])}</span>` : ''}${kindOf(label, name, prov)}</td><td>${role(r)}</td><td class="num">${n.toLocaleString()}</td><td class="num">${ent > n ? ent.toLocaleString() : ''}</td></tr>`).join('')).join('');
  $('#view').innerHTML = `<article class="about">
    <h2>For providers</h2>
    <p class="lede">If your organisation provides a service the Index tracks, this page explains how its numbers are made and how to correct them.</p>
    <h3>How a product's languages are counted</h3>
    <p>${COUNTING_NOTE}</p>
    <p>Lists are read from the provider's own public pages: most automatically, when the site is rebuilt, and a few by hand where no page can be read automatically. Each language's profile links the exact page each value comes from, with the date it was read. A product counts for a language when its list names the language, whatever it calls it; a list that names only a country (Siri's, say) counts the country's main language. A speech locale counts for the variety spoken in that country: "Arabic (Egypt), ar-EG" counts for Egyptian Arabic, and a country's text-to-speech voice for both the variety and the standard language.</p>
    <p>The Index counts what providers document, so a product whose languages aren't written down anywhere can't be counted, however widely it ships. Where no list exists, the Index uses the nearest official source: Android's languages are read from the translations in the Android Open Source Project, and Meta AI's from Llama 4's model card.</p>
    <h3>Published quality</h3>
    <p>Where a service's accuracy for a language has been measured independently of its provider, in the last ${numWord(DATA.config.dimensions.tech.quality_max_age)} years, the measurement scales the service's credit, from half for poor results to full for good ones. Figures a company publishes about its own service are shown on each language's page but don't change scores, so publishing accuracy never costs a company anything, and figures older than ${numWord(DATA.config.dimensions.tech.quality_max_age)} years are left out.</p>
    <p>For LLMs, the count is the languages each provider documents, from its official list: for some providers the languages of its chat app's interface, for others the languages its model supports, as each publishes them (the table below says which). A language-setting list names the languages an app's interface is translated into (ChatGPT's, Claude's and Grok's App Store listing), and OpenAI and Anthropic say their assistants can be used in others too, so a language missing from such a list isn't counted against the app: it counts where it names a language and is left out where it doesn't. A model may also work, unevenly, in languages its company doesn't list; the Index counts what each company commits to, the one thing it can check the same way for every company.</p>
    <h3>Which providers count, and how</h3>
    <p>A service counts as worldwide when its provider offers it worldwide, rather than mainly in some countries or regions, and publishes a list of the languages it supports. Every such service the Index has found is tracked; if one is missing, say so (below) and it will be added from the next edition.</p>
    <p>For each technology, a language is widely available when at least half of the worldwide services tracked offer it, or at least ${numWord(DATA.config.dimensions.tech.full_min)} of them do; the second test keeps the bar from rising each time another service is tracked. A widely available language counts as well served if it's comfortably Medium or above overall, with an LTDI of at least ${DATA.config.dimensions.tech.served_min}. Below that it also has to have the open data the technology is built from (for speech, at least 1,000 hours of open transcribed speech; for translation, a million sentence pairs; for LLMs, a billion words of web text), with no independent measurement in the last ${numWord(DATA.config.dimensions.tech.quality_max_age)} years showing poor accuracy for it. Every other language is underrepresented for that technology, so being listed by several companies doesn't by itself take a language off that list. Services covering only some regions count together as one extra service where any of them offers a language. Open models count for less than commercial services, and never as a worldwide service.</p>
    <div class="tablebox"><table class="covtab provtab"><thead><tr><th>Technology</th><th>Service</th><th>Counted as</th><th class="num">Languages</th><th class="num">Entries in its list</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="note">Languages are counted among the ${(DATA.coverage || {}).n?.toLocaleString() || ''} ranked languages. Entries in a list are shown where they're known.</p>
    <h3>Correcting a count, or sending an updated list</h3>
    <p>If a product's row is wrong or out of date, or you've launched new languages, email <span class="email">${CORRECTIONS_EMAIL}</span> or <a href="${REPO_URL}/issues/new/choose" target="_blank" rel="noopener">open a correction on GitHub</a> with a link to the public page that lists them, and they'll be added. The page can be anything public and official: documentation, a help article or an announcement. A list sent as a spreadsheet or file is welcome too, as long as it matches what you publish, since every value on the site links to its public source. Updates go into the site as soon as they're checked, and into the next edition's archive.</p>
    <h3>What providers can do</h3>
    <ul>
      <li><b>Publish a complete language list for each product</b>, with a code for each entry (BCP-47, such as sw or ar-EG) and the variety's name where a locale is a distinct variety ("Egyptian Arabic", not "Arabic (Egypt)"). A machine-readable table on a documentation page is easiest to keep in step with launches.</li>
      <li><b>Say what each list means:</b> the languages a model is meant to work in, the languages an app's interface is translated into, or both.</li>
      <li><b>Publish per-language accuracy on a public test set</b>, such as FLEURS for speech or FLORES+ for translation, and better still have it measured independently. Only independent figures change scores, but your own help users judge where a product is ready.</li>
      <li><b>Look at the opportunities.</b> The Opportunities page lists, for each language, the services that don't offer it yet and the open data that could get them started; filter it by company to see your own.</li>
      <li><b>Release data and models openly.</b> Open speech, text and evaluation data for underrepresented languages raise every provider's starting point, and count towards the data dimension for those languages.</li>
    </ul>
    <p>Every change to the data, including each correction, is in the repository's public history, with its source.</p>
    <h3>Who makes the Index</h3>
    <p>${INDEPENDENCE} The method is open: the code, every value with its source, and every past edition are on <a href="${REPO_URL}" target="_blank" rel="noopener">GitHub</a>, so any count can be checked or reproduced.</p>
  </article>`;
}
// What the Index is for, how far each source reaches, and the limits of the data, sources and views
export const REPO_URL = 'https://github.com/sandyfritchie/ltdi';
// The database download (ltdi/export.py writes the files and data/database.json when the site is published)
const DB_TABLES = [
  ['languages', 'One row per language or variety: codes, names, speakers, countries, scripts, endangerment'],
  ['technologies', 'The technologies tracked'],
  ['services', 'Each product, open model and benchmark result checked, with its maker and where its list is read'],
  ['service_languages', 'Which service offers which language, with the page it was read from, the date, and any published quality figure'],
  ['datasets', 'Each dataset: what it holds, who shares it, its licence, whether it allows commercial use'],
  ['dataset_languages', 'How much of each dataset each language has, how that was counted, and where to get it'],
  ['language_facts', 'Every other recorded value: Wikipedia, Hugging Face, fonts, Unicode, service features, connectivity'],
  ['not_collected', "Values the Index didn't collect for a language, so their absence means nothing"],
  ['indicators', 'What each value means, its unit, and the table it is in'],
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
  ["Gala, Jay, et al.", "2023", "IndicTrans2: Towards High-Quality and Accessible Machine Translation Models for all 22 Scheduled Indian Languages", "Transactions on Machine Learning Research (TMLR)", "https://arxiv.org/abs/2305.16307"],
  ["Global Recordings Network", "2026", "Registry of Language Varieties (ROLV)", "Used with permission", "https://globalrecordings.net/en/rolv"],
  ["Hammarström, Harald, Robert Forkel, Martin Haspelmath and Sebastian Bank", "2026", "Glottolog 5.4", "Leipzig: Max Planck Institute for Evolutionary Anthropology", "https://glottolog.org"],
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
  ["Oepen, Stephan, et al.", "2026", "HPLT 3.0: Very Large-Scale Multilingual Resources for LLMs and MT", "Proceedings of the Fifteenth Language Resources and Evaluation Conference (LREC 2026): 1409–1434", "https://arxiv.org/abs/2511.01066"],
  ["Ojo, Jessica, Odunayo Ogundepo, Akintunde Oladipo, Kelechi Ogueji, Jimmy Lin, Pontus Stenetorp and David Ifeoluwa Adelani", "2025", "AfroBench: How Good are Large Language Models on African Languages?", "Findings of the Association for Computational Linguistics: ACL 2025: 19048–19095", "https://aclanthology.org/2025.findings-acl.976/"],
  ["Omnilingual ASR team: Gil Keren, et al.", "2025", "Omnilingual ASR: Open-Source Multilingual Speech Recognition for 1600+ Languages", "arXiv:2511.09690", "https://arxiv.org/abs/2511.09690"],
  ["Omnilingual MT Team, Pierre Andrews, et al.", "2025", "BOUQuET: dataset, Benchmark and Open initiative for Universal Quality Evaluation in Translation", "Proceedings of the 2025 Conference on Empirical Methods in Natural Language Processing (EMNLP 2025)", "https://aclanthology.org/2025.emnlp-main.1400/"],
  ["Open Language Data Initiative", "", "FLORES+", "Multilingual machine translation evaluation benchmark", "https://huggingface.co/datasets/openlanguagedata/flores_plus"],
  ["Penedo, Guilherme, Hynek Kydlíček, Vinko Sabolčec, Bettina Messmer, Negar Foroutan, Amir Hossein Kargaran, Colin Raffel, Martin Jaggi, Leandro von Werra and Thomas Wolf", "2025", "FineWeb2: One Pipeline to Scale Them All: Adapting Pre-Training Data Processing to Every Language", "arXiv:2506.20920", "https://arxiv.org/abs/2506.20920"],
  ["Poelman, Wessel, Yanran Chen and Miryam de Lhoneux", "2026", "QQ: A Language Metadata Toolkit for Multilingual NLP", "arXiv:2603.00620", "https://arxiv.org/abs/2603.00620"],
  ["Pratap, Vineel, et al.", "2024", "Scaling Speech Technology to 1,000+ Languages", "Journal of Machine Learning Research 25(97): 1–52", "https://jmlr.org/papers/v25/23-1318.html"],
  ["Radford, Alec, Jong Wook Kim, Tao Xu, Greg Brockman, Christine McLeavey and Ilya Sutskever", "2023", "Robust Speech Recognition via Large-Scale Weak Supervision", "Proceedings of the 40th International Conference on Machine Learning (ICML 2023)", "https://arxiv.org/abs/2212.04356"],
  ["Ritchie, Sandy, Daan van Esch, Uche Okonkwo, Shikhar Vashishth and Emily Drummond", "2024", "LinguaMeta: Unified Metadata for Thousands of Languages", "Proceedings of the 2024 Joint International Conference on Computational Linguistics, Language Resources and Evaluation (LREC-COLING 2024): 10530–10538", "https://aclanthology.org/2024.lrec-main.921/"],
  ["SIL International", "", "Writing Systems Technical Resources", "", "https://writingsystems.info"],
  ["SIL International", "", "ISO 639-3 code set", "Registration Authority for ISO 639-3", "https://iso639-3.sil.org"],
  ["SIL International", "", "SIL Locale Data Repository (SLDR)", "", "https://github.com/silnrsi/sldr"],
  ["Simons, Gary F., Abbey L. L. Thomas and Chad K. K. White", "2022", "Assessing Digital Language Support on a Global Scale", "Proceedings of the 29th International Conference on Computational Linguistics (COLING 2022): 4299–4305", "https://aclanthology.org/2022.coling-1.379/"],
  ["Singh, Shivalika, et al.", "2025", "Global MMLU: Understanding and Addressing Cultural and Linguistic Biases in Multilingual Evaluation", "Proceedings of the 63rd Annual Meeting of the Association for Computational Linguistics (ACL 2025): 18761–18799", "https://aclanthology.org/2025.acl-long.919/"],
  ["Skirgård, Hedvig, et al.", "2023", "Grambank reveals the importance of genealogical constraints on linguistic diversity and highlights the impact of language loss", "Science Advances 9(16): eadg6175", "https://doi.org/10.1126/sciadv.adg6175"],
  ["SpeechColab", "2026", "GigaSpeechBench: Multilingual Real-World Speech Recognition Benchmark", "", "https://github.com/SpeechColab/GigaSpeechBench"],
  ["Tiedemann, Jörg", "2012", "Parallel Data, Tools and Interfaces in OPUS", "Proceedings of the Eighth International Conference on Language Resources and Evaluation (LREC 2012): 2214–2218", "https://aclanthology.org/L12-1246/"],
  ["Unicode Consortium", "2026", "Unicode Common Locale Data Repository (CLDR), version 49", "", "https://cldr.unicode.org"]
];
const dbCite = () => `Ritchie, Sandy (${DATA.edition.slice(0, 4)}). Language Technology Development Index (LTDI) database, edition ${DATA.edition}. https://langtechindex.org/#download`;
export function downloadPage() {
  const ed = DATA.edition, csvFile = `data/ltdi-database-${ed}.zip`, sqlFile = `data/ltdi-database-${ed}-sqlite.zip`;
  const mb = b => b ? `${(b / 1e6).toFixed(1)} MB` : '';
  const fill = () => {
    if (!DB_INFO || curRoute() !== 'download') return;
    const rows = Object.fromEntries(DB_INFO.tables.map(t => [t.name, t]));
    for (const el of document.querySelectorAll('[data-db-rows]')) el.textContent = (rows[el.dataset.dbRows]?.rows ?? '').toLocaleString();
    for (const el of document.querySelectorAll('[data-db-size]')) el.textContent = mb(DB_INFO[el.dataset.dbSize]?.bytes);
    for (const el of document.querySelectorAll('[data-db-cols]')) {
      const t = rows[el.dataset.dbCols];
      el.innerHTML = t ? `<div class="tablebox"><table class="covtab dbcols"><thead><tr><th>Column</th><th>Type</th><th>Meaning</th></tr></thead><tbody>${t.columns.map(c => `<tr><td><span class="code">${esc(c.name)}</span></td><td class="muted">${esc(c.type)}</td><td>${esc(c.description)}</td></tr>`).join('')}</tbody></table></div>` : '';
    }
  };
  $('#view').innerHTML = `<article class="about dbpage">
    <h2>Download the database</h2>
    <p class="lede">Every data point the Index records, as plain tables for your own analysis or for finding data to build with: which products and open models support each language, what open data exists for it and where to get it, and the other facts on each language's page, each with its source and date.</p>
    <div class="dbfiles">
      <a class="dbfile" href="${csvFile}" download><span class="dbfmt">CSV</span><span><b>Tables as CSV files</b><br><span class="muted small">One file per table, with a README describing every column and a Data Package description · zip, <span data-db-size="csv"></span></span></span></a>
      <a class="dbfile" href="${sqlFile}" download><span class="dbfmt">SQL</span><span><b>One SQLite database</b><br><span class="muted small">The same tables, indexed, for SQL or any SQLite tool · zip, <span data-db-size="sqlite"></span></span></span></a>
    </div>
    <p class="muted small">Edition ${esc(ed)}, rebuilt with every edition. Licensed <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a>, like the rest of the site's data. The Index's own scores aren't in it: they're in the <a href="#about">scores table on the About page</a>.</p>
    <h3>What's in it</h3>
    <div class="tablebox"><table class="covtab dbcols"><thead><tr><th>Table</th><th class="num">Rows</th><th>Each row</th></tr></thead><tbody>
      ${DB_TABLES.map(([t, d]) => `<tr><td><span class="code">${t}</span></td><td class="num" data-db-rows="${t}"></td><td>${d}</td></tr>`).join('')}
    </tbody></table></div>
    <p>Every table joins to <span class="code">languages</span> on the language's code, the same one in each language page's address. The columns of each table:</p>
    ${DB_TABLES.map(([t]) => `<details class="prov"><summary><span class="code">${t}</span></summary><div data-db-cols="${t}"></div></details>`).join('')}
    <h3>Getting the data itself</h3>
    <p>For each dataset and language, <span class="code">dataset_languages</span> says where to get it: <span class="code">repository</span> names where it's hosted (<span class="code">huggingface:google/fleurs</span>, <span class="code">commonvoice</span>, <span class="code">openslr</span>, <span class="code">mozilladatacollective</span>, or a website), <span class="code">subset</span> is what that repository calls the language (a Hugging Face config such as <span class="code">ha_ng</span>, a folder, a locale, or a download address), and <span class="code">access_url</span> is a page to start from. With the Hugging Face <span class="code">datasets</span> library, a repository and subset load as <span class="code">load_dataset("google/fleurs", "ha_ng")</span>. Some datasets ask you to accept their terms on their page first, and each keeps its own licence: check <span class="code">datasets.licence</span> and the dataset's own page before you use it. Datasets sold or shared under a data licence agreement are listed with <span class="code">access</span> set to <span class="code">licence</span> and aren't counted in the Index.</p>
    <p>For example, every openly licensed speech dataset for Hausa that permits commercial use, largest first:</p>
    <pre class="dbcode">SELECT d.name, dl.amount, dl.unit, d.licence, dl.repository, dl.subset
FROM dataset_languages dl JOIN datasets d ON d.id = dl.dataset
WHERE dl.language = 'ha' AND d.category = 'speech'
  AND d.counted AND d.commercial_use = 'yes'
ORDER BY dl.amount DESC;</pre>
    <p>Or, in Python with pandas, the languages with more than 100 hours of open speech and no speech-to-text from a worldwide service:</p>
    <pre class="dbcode">import pandas as pd
t = lambda n: pd.read_csv(f"ltdi-database-${esc(ed)}/{n}.csv")
langs, facts, svc, offers = t("languages"), t("language_facts"), t("services"), t("service_languages")
hours = facts[facts.indicator == "open_speech_hours"].set_index("language").value
worldwide_asr = svc[(svc.technology == "speech_input") &amp; (svc.role == "consumer")].id
served = set(offers[offers.service.isin(worldwide_asr) &amp; (offers.listing == "listed")].language)
print(langs[langs.code.map(hours).gt(100) &amp; ~langs.code.isin(served)][["code", "name", "speakers"]])</pre>
    <h3>Reading it carefully</h3>
    <ul>
      <li>A language with no row in <span class="code">service_languages</span> for a service isn't in that service's list. A language with no row in <span class="code">dataset_languages</span> for a dataset has none of it, or none the Index could find. Where a value wasn't collected for a language at all, <span class="code">not_collected</span> says so.</li>
      <li>Amounts are as each source states them or as the Index measured them, and <span class="code">how_counted</span> says which: <span class="code">measured</span> from every clip or document, <span class="code">sampled</span> from a sample and scaled up, <span class="code">published</span> by the dataset's makers, <span class="code">listing</span> read from a catalogue's text, or <span class="code">counted</span> from the source's own files.</li>
      <li>Datasets overlap: some are collections of others, and the same recordings can appear in more than one. The <span class="code">open_speech_hours</span> value in <span class="code">language_facts</span> is the Index's own total with known overlaps removed, so use it rather than summing a language's rows.</li>
      <li>A service's list counts what the provider documents, not how well the service works. A speech locale (ar-EG) counts for the variety spoken in that country (Egyptian Arabic); a country's text-to-speech voice counts for both the variety and the standard language. Published quality figures are in <span class="code">result</span>, with who measured them and when.</li>
      <li>Values come from the sources named in each row, read on the date in <span class="code">retrieved</span>. Corrections are welcome: see <a href="#about">About</a>.</li>
    </ul>
    <h3>Cite</h3>
    <p class="cite">${esc(dbCite())}</p>
  </article>`;
  if (DB_INFO) fill();
  else fetch(`data/database.json?v=${DATA.v}`).then(r => r.ok ? r.json() : null).then(j => { if (j) { DB_INFO = j; fill(); } }).catch(() => {});
}
const citeText = () => `Ritchie, Sandy (${DATA.edition.slice(0, 4)}). Language Technology Development Index (LTDI), edition ${DATA.edition} (methodology ${DATA.config.meta.methodology_version}). https://langtechindex.org`;
export function about() {
  // the official-language areas' names come with the map's data: fill them in once it's loaded
  loadGeo().then(() => { const on = document.getElementById('offnames'); if (on && officialNames()) on.textContent = officialNames(); });
  const C = DATA.coverage || { n: LANGS.length, meta: [], data: [], tech: [] }, N = C.n;
  const pct = n => { const p = n / N * 100; return p > 0 && p < 1 ? '<1%' : Math.round(p) + '%'; };
  const row = (label, n, extra = '') => `<tr><td>${label}</td><td class="num">${n.toLocaleString()}</td>
    <td class="covbar"><span style="width:${Math.max(n ? 0.6 : 0, n / N * 100).toFixed(2)}%"></span></td><td class="num pct">${pct(n)}</td>${extra}</tr>`;
  const table = (rows, head = 'Source') => `<div class="tablebox"><table class="covtab"><thead><tr><th>${head}</th><th class="num">Languages</th><th class="covbar"><span class="sronly">Share of languages</span></th><th class="num">Share</th></tr></thead>
    <tbody>${rows}</tbody></table></div>`;
  const ROLE = { consumer: '', open: 'open', regional: 'some regions', quality: 'quality measured' };
  const techRows = C.tech.map(([label, any, svcs]) => `<tr class="grp"><td><details class="covsvc"><summary>${esc(label)} <span class="muted">· any service</span></summary>
      <ul>${svcs.slice().sort(svcSort).map(([name, prov, role, n, ent]) => `<li><span>${esc(name)}${prov && PROV_ALL[prov] && !name.includes(PROV_ALL[prov]) && prov !== 'open' ? ` <span class="muted">${esc(PROV_ALL[prov])}</span>` : ''}${ROLE[role] ? ` <span class="tag">${ROLE[role]}</span>` : ''}</span><b>${n.toLocaleString()}${ent > n ? ` <span class="muted" title="Entries in the company's own list, where several can be one language">of ${ent.toLocaleString()} entries</span>` : ''}</b></li>`).join('')}</ul></details></td>
    <td class="num">${any.toLocaleString()}</td><td class="covbar"><span style="width:${(any / N * 100).toFixed(2)}%"></span></td><td class="num pct">${pct(any)}</td></tr>`).join('');
  const nArea = (C.meta.find(m => /Area on the map/.test(m[0])) || [0, 0])[1];
  $('#view').innerHTML = `<article class="about">
    <h2>About the Index</h2>
    <p class="lede">The Language Technology Development Index tracks how well technology supports each of the world's languages, and how much data exists to build more. This edition, ${esc(DATA.edition)} (method version ${esc(DATA.config.meta.methodology_version)}), covers ${LANGS.length.toLocaleString()} living languages, each scored from 0 to 1 on two dimensions, data and technology, and placed in a tier.</p>
    <h3>What it's for</h3>
    <ul class="aims">
      <li><b>The whole picture.</b> Every language with a record, not only the hundred or so that technology providers and benchmarks usually report on, so the gap between the best- and least-served languages is visible.</li>
      <li><b>Opportunities you can act on.</b> Which technologies, services and kinds of data a language lacks, one language at a time, with the Opportunities pages suggesting where builders, researchers and funders could make the most difference.</li>
      <li><b>Speakers, not just languages.</b> How many people each language reaches, where they live and how many are online, so the views can be weighed by people as well as by languages.</li>
      <li><b>Checkable.</b> Every value on a language's page links to its source, and the code and data are open on <a href="${REPO_URL}" target="_blank" rel="noopener">GitHub</a>.</li>
      <li><b>Change over time.</b> Where a source keeps a record, the Charts show how support has grown since 2019.</li>
    </ul>
    <h3>Scope and approach</h3>
    <p>The Index covers languages spoken and written today, including constructed and classical languages still in use, such as Esperanto, Latin and Sanskrit. Extinct languages keep their pages but aren't ranked. It doesn't yet cover sign languages: the technologies and data it tracks are for speech and text, and sign language technology needs measures of its own.</p>
    <p>A low score describes what the services and sources tracked here offer, not what a language or its speakers need. Some communities don't want technology built for their language, or want to build it themselves, and some restrict who may use their recordings and texts, especially of sacred or ceremonial language. The Opportunities pages show where technology is missing, not where it should be built without the people who speak the language.</p>
    <p>Work on a language should be led by its speakers or done with them, and, where they apply, should follow the <a href="https://www.gida-global.org/care" target="_blank" rel="noopener">CARE Principles for Indigenous Data Governance</a>: collective benefit, authority to control, responsibility and ethics. Only openly licensed or published data is counted here, and even open data should be used as its makers and communities intend.</p>
    <h3>How a language is scored</h3>
    <p>Each dimension averages a few indicators, each scaled from 0 to 1 between a floor and a goal (most on a logarithmic scale, so the first thousand sentences count for more than the millionth). The two are combined with a geometric mean, LTDI = √(data × technology), as in the UN's Human Development Index, so a gap in either pulls the score down: a language with excellent data but no keyboard can't score highly. A technology scores by the share of the services checked that list the language, weighted by how fully each does (features, voice types) and adjusted for quality only where it has been measured independently, with open models counting for less than commercial services. Because it's a share, adding a service that doesn't list a language lowers that language's score. Locale data (CLDR's dates, numbers and names, which software needs before it can support a language) counts as a technology, at half weight, since it's a prerequisite rather than a product; without CLDR coverage, a locale in SIL's own repository (SLDR) counts for half of CLDR's basic level. Voice assistants also count half, since an assistant is built mostly from speech-to-text, text-to-speech and language models, which are already counted. Language identification counts half too, and scores in full when any identifier tracked, open or commercial, recognises the language: it's a building block inside other technologies, and what matters is whether a language's text can be found at all. Whether a language's script is encoded in Unicode is reported but not scored, as nearly every recorded script is.</p>
    <p>Each dimension has a floor of ${DATA.config.meta.floor}, so a language with nothing recorded in one still has a score, but ranks use the unfloored values: any language with something recorded ranks above every language with nothing, and a language's page shows its score before the floor where the floor lifts it.</p>
    <p>The top three tiers are set by score: ${DATA.config.tiers.cutoffs.map(([, t, c]) => `${t} from ${c}`).join(', ')}. Below Medium, where scores are close together and small differences mean little, a language's tier says what's recorded for it: ${DATA.config.tiers.stages.map(([, t, d]) => `<b>${esc(t)}</b>, ${esc(d.charAt(0).toLowerCase() + d.slice(1))}`).join('; ')}. These stages say what exists, not how much, so they aren't ordered by score: a language with open tools only can outscore one with a single commercial service.</p>
    <p>A spoken variety whose speakers typically write a standard language (Swiss German, Kölsch and Egyptian Arabic, say) is scored, ranked and shown on what exists for it alone; the standard's written data and text technologies count for the standard. Dari and Southern Pashto are the exceptions: their written form is the standard itself (Persian as written in Afghanistan, standard Pashto), which sources label as Persian and Pashto, so those resources count as their own.</p>
    <p>A variety is on this list when its speakers' schooling, press and official writing are in the standard, so what is written in the variety itself is mostly informal (Cantonese in Hong Kong's messaging, Swiss German in texts). Varieties with a written standard, literature or official status of their own, such as Saraiki, Western Punjabi, Low German, Scots, Sicilian, Neapolitan, Venetian and Montenegrin, are scored as languages in their own right, however close they are to a larger language.</p>
    <h3>Why something is missing for a language</h3>
    <p>Most sources cover only a small share of the world's languages, so most values on most pages are missing. A missing value nearly always means a source doesn't list or measure the language, not that the language has nothing: a language may have speech data in an archive no source here counts, or a keyboard that isn't in any app store. These are the ${N.toLocaleString()} ranked languages each source covers.</p>
    <h4>Language information</h4>
    ${table(C.meta.map(([l, n]) => row(esc(l), n)).join(''), 'What the page shows')}
    <h4>Data</h4>
    ${table(C.data.map(([l, n]) => row(esc(l), n)).join(''), 'Indicator')}
    <h4>Technology</h4>
    ${table(techRows, 'Technology')}

    <h3>The Plan tab's columns</h3>
    <p>Online in 5 yrs is the number of a language's speakers expected to be online in five years, with their share of its speakers. Countries are ISO 3166 codes, most speakers first, leaving out countries where only immigrant communities speak it, so the code, script and a country give a locale (pnb-Arab-PK).</p>
    <p>Open models are those listed for the language; the commercial-use switch leaves out those whose licence doesn't permit commercial use. Their makers publish quality figures, each on their own test data, which say too little to compare languages by, so they aren't shown.</p>
    <p>Speech is counted in hours of speech data in the open datasets tracked, in three kinds. Read: Common Voice, Kathbath, NaijaVoices, Multilingual LibriSpeech, NCHLT Speech, WAXAL's studio recordings, Bloom Library, KSC2, AISHELL-1 and AISHELL-3, Zeroth-Korean, BembaSpeech, JSUT, OpenSLR's read speech, the scripted parts of AfriVoices-KE, WaZoBiaSpeech and AfriVoice, and read speech shared on the Mozilla Data Collective (BibleTTS, Digital Divide Data and others). Spontaneous, people speaking in their own words: Common Voice Spontaneous Speech, WAXAL, AfriVoice, WaZoBiaSpeech, Swivuriso, AfriVoices-KE, RobotsMali's Bambara, the Omnilingual ASR Corpus, IndicVoices, SPRING-INX, Vaani, OpenSLR's unscripted speech, and conversation shared on the Mozilla Data Collective. Media: Shrutilipi's radio news, OpenSLR's broadcast news, VoxPopuli's European Parliament speeches, ParlamentParla and ParlaSpeech 4.0's national parliamentary speeches, and YouTube videos with their uploaders' subtitles in YODAS2, counted by the share of a sample of subtitles that is in the language. Total hours adds the three. A tick under Test set means a public speech test set covers the language: FLEURS, Google's test set of about 12 hours of read speech in each of 102 languages, or Common Voice's test split; test sets stay out of training, so they don't count towards the data target.</p>
    <p>Sentence pairs with English are those in OPUS, plus those professionally translated for Google's SMOL and GATITOS. Words of web text are those in FineWeb-2, or MADLAD-400 or HPLT 3.0 where one holds more. Short of the target is how many more are needed to reach a million sentence pairs, or 100 million words of web text. With the commercial-use switch on, only speech datasets whose licence permits commercial use are counted; OPUS corpora carry their own licences, which aren't checked.</p>
    <p>Ready to build marks languages with enough data to build from and a public test set to measure the result by. Speech-to-text: 100 hours or more of speech, not counting test sets, and FLEURS or Common Voice's test split. Text-to-speech: 10 hours or more of speech suited to voices; a voice is judged by listening, so no recorded test set is needed. Translation: 100,000 sentence pairs with English and FLORES+. LLMs: 100 million words of web text and Belebele or FLORES+. With the commercial-use switch on, the hours count only speech licensed for commercial use. Sorting by it puts these languages first, each group by reach.</p>
    <p>The CSV adds each language's readiness and the commercial services that offer it.</p>
    <h3>Caveats and shortcomings</h3>
    <h4>Languages and speakers</h4>
    <ul>
      <li>The list of languages, their codes, names, countries, speaker counts, scripts and endangerment levels come from <a href="https://github.com/google-research/url-nlp/tree/main/linguameta" target="_blank" rel="noopener">LinguaMeta</a>, which brings together several sources of different dates. Speaker counts for widely used languages often include second-language speakers (English's 1.27 billion), and for others only first-language speakers, so they aren't strictly comparable.</li>
      <li>What counts as a language follows LinguaMeta, by ISO 639-3 code. Some macrolanguages are scored as one language (Arabic, Swahili, Persian), with a note on the language's page; spoken varieties whose speakers write a standard language (Yue Chinese and Mandarin, say) are ranked on their own resources.</li>
      <li>Without a speaker count, a language's opportunities can't be ranked by reach.</li>
      <li>Endangerment levels are UNESCO's, from LinguaMeta, or, where it has none, from Glottolog's Agglomerated Endangerment Status, mapped as LinguaMeta maps it: not endangered is safe, threatened is vulnerable, shifting is definitely endangered, moribund is severely endangered, nearly extinct is critically endangered, and extinct is extinct. They sometimes belong to a minority variety rather than the whole language; clear cases are corrected. A language listed as extinct with no speakers recorded keeps its page but is left out of the ranking, totals and charts.</li>
    </ul>
    <h4>Countries</h4>
    <ul>
      <li>LinguaMeta lists the languages traditionally spoken in each country. Immigrant, diaspora and uncounted Indigenous languages come from national censuses: the UN Statistics Division's census tables, the US American Community Survey, the UK ONS 2021 Census, Australia's ABS 2021 Census, Statistics Canada's 2021 Census, and Brazil's IBGE 2022 Indigenous language census. Many countries with large immigrant communities have no usable census figures on language (France, Germany, Spain, Italy, the Netherlands, the Gulf states, Japan and Nigeria among them), so their views show only the languages LinguaMeta lists.</li>
      <li>Censuses ask different questions (mother tongue, language spoken at home, main language), some are old, and some group languages ("Chinese"), so census counts aren't comparable between countries. They change only the country and region views, never the scores.</li>
    </ul>
    <h4>Data</h4>
    <ul>
      <li>Web-crawled text for underrepresented languages is often not in the language at all (Kreutzer et al., 2022). FineWeb-2 filters by language identification, MADLAD-400's authors checked a sample of every language by hand, and HPLT 3.0's language labels aren't audited, so the Index checks a sample of each of its languages with GlotLID and counts only the share in the language (it counts whichever of the three holds most for a language, never more than one); text mostly from Bible sites counts for less; OPUS's web-mined corpora are checked by language identification on a random sample, which catches the wrong language but not poor translations, so OPUS counts are an upper bound. Google's SMOL and GATITOS, translated by professionals for languages with little else, count in full.</li>
      <li>Wikipedia article counts include bot-generated stubs, so articles count only up to a limit per active editor. Hugging Face datasets are counted by their language tags, and datasets tagged with dozens of languages count in part.</li>
      <li>Open speech hours add up datasets of very different kinds: read speech, crowd-sourced recordings and video with uploaded subtitles. An hour of one person reading the Bible in a studio counts the same as an hour of many people talking about their day. Towards building a voice, YODAS2's YouTube audio doesn't count, since it often has music and sound effects under the speech and subtitles that don't match it. Each language's page lists where its hours come from, under Sources, and how each figure was obtained: measured from the audio, as the makers publish it, or read from a listing. Only transcripts made or corrected by people count: hours transcribed by a model (GigaSpeech 2, WenetSpeech, YouTube's automatic captions, model-labelled sets) are left out. Datasets shared on the Mozilla Data Collective count with the hours each states, and only where they're free to download under an open or non-commercial licence; those sold for a fee or under a data licence agreement are listed on each language's page but not counted, as are corpora sold by other distributors, such as the Linguistic Data Consortium, ELRA and ACLCLP.</li>
      <li>Openly available non-commercial models and corpora (such as NLLB-200, SeamlessM4T v2, MMS-TTS, Tiny Aya, NaijaVoices, BembaSpeech and JSUT) count in the main index because they are free for researchers and language communities to download and build on; product teams can exclude non-commercial resources with the Plan tab's Commercially usable switch, and every dataset's commercial-use status is listed under Sources and in the downloadable database.</li>
      <li>Font support is checked but not scored: Noto displays nearly every language whose letters are known.</li>
    </ul>
    <h4>Technology</h4>
    <ul>
      <li>Coverage is read from each provider's published language lists, which can lag behind or run ahead of what a product actually does, and "supported" means different things to different providers. A few lists are read by hand where no page could be read automatically.</li>
      <li>Quality is published for few languages. Only results measured independently of the service's provider, in the last ${numWord(DATA.config.dimensions.tech.quality_max_age)} years, change scores: a weak result counts for less, down to half. Elsewhere a listed service counts in full, however well it works. Companies' own recent figures are shown on language pages but not scored; older results are left out. So for most services and languages the Index records whether a language is offered, not how well it works.</li>
      <li>LLM support means the languages each provider documents for its chat app or models, from its official list: the ChatGPT, Claude, Copilot, Gemini and Grok apps, Apple Intelligence's and Galaxy AI's writing tools, and the model lists of Llama 4, Mistral, Qwen3, Command A+ and Amazon Nova. ChatGPT's, Claude's and Grok's lists are the languages of their apps' settings, so they count where they name a language and are left out where they don't. A model may also work, unevenly, in languages its list doesn't name; the Index counts what each company commits to, which it can check the same way for every company.</li>
      <li>Services covering only some regions count together as one extra service, and only for the languages they offer.</li>
      <li>Voice assistants count each provider's assistant across its old and new generations: Google Assistant or Gemini for Home on speakers and displays, Siri, Alexa or Alexa+, and Bixby, along with the AI apps' voice modes (ChatGPT Voice, Claude voice mode and Copilot Voice). Gemini for Home and Alexa+ are in early access and so far cover only languages the older assistants already had. Amazon publishes no language list for Alexa+, so its languages are the ones Amazon's launch announcements name, or a country's main language where they name only the country. The row counts half as much as other technologies.</li>
      <li>Independent quality measurements that change scores currently come from AfroBench's translation results for GPT-4o and Gemini 1.5 Pro (2025), Global PIQA (2026; best of Gemini 3.1 Pro, GPT-5.4 and Claude Sonnet 4.6), BOUQuET (2026; translation quality from English for MADLAD-400 MT and six independently evaluated non-Meta frontier and open LLMs), and GigaSpeechBench (2026; word and character error rates across six speech-to-text services). Each reflects particular models at one point in time, so newer models may do better. Companies' own results, such as Claude Fable 5.2 on Global-MMLU (2026) and OpenAI o3 on MMMLU (2025), are shown but not scored, as are MMLU-ProX's results (2025) for languages Global PIQA doesn't cover.</li>
      <li>Speech services name varieties by country (ar-EG), so a country's speech locale counts for the variety spoken there (Egyptian Arabic), and a country's text-to-speech voice for both the variety and the standard language.</li>
    </ul>
    <h4>Reach</h4>
    <ul><li>People online are estimated from the World Bank's national averages for each country a language is spoken in, which overstate connectivity for rural and minority-language speakers.</li>
      <li>Speakers add up each language's speakers, so a person who speaks three languages counts three times, and the world's total is higher than its population. People and Online count people instead: in each country, the speakers of the languages in view are added up to at most the country's population (and, online, its people online), and the countries are then added up. Within a country, the count assumes speakers of different languages are different people until the population is reached, so it's an upper estimate: in India, the languages of one tier can add up to more people than actually speak them.</li></ul>
    <h4>Maps</h4>
    <ul>
      <li>Language areas come from Glottography's digitisation of Asher and Moseley's <i>Atlas of the World's Languages</i> (2007), drawn for a world map, so they're coarse and many overlap; ${nArea.toLocaleString()} languages have one. For <span id="offnames">${officialNames() || 'a few languages'}</span>, whose countries the atlas fits poorly, the areas are where they're official, from Wikipedia's list via Glottography.</li>
      <li>On the Languages map, each language is a single dot at a point LinguaMeta gives for it, so a language spoken across several countries appears in only one of them.</li>
      <li>The share of land in each tier counts, in each place, the best-covered language spoken there, so it shows where people can find some technology in a language they speak, not that everyone there can.</li>
    </ul>
    <h4>Language pages</h4>
    <ul><li>The writing sample is Article 1 of the Universal Declaration of Human Rights where a translation exists, or an example sentence from Tatoeba or Wikipedia where neither a UDHR translation nor a UDHR recording is available. Recordings are Article 1 read aloud (up to 25 seconds), from Wikimedia Commons, and are never paired with a non-matching text.</li></ul>
    <h4>Opportunities</h4>
    <ul><li>Opportunities are gaps in the sources tracked here, ranked by the impact on the community if the technology existed: how many people could use it, how big the gap is and the technology's weight in the index. Each also has an effort size, S to XL, from the open models, data and test sets available for the language. The sizes are rough guides, not estimates, and a gap may already be filled by something no source here records.</li>
      <li>The Plan tab ranks the languages a product doesn't yet support by the people they'd reach online in five years. That's an estimate from LinguaMeta's speaker counts and national connectivity averages, so it favours large languages and overstates reach in rural areas; it says nothing about demand, cost or competition. "Commercially usable" follows each dataset's and model's published licence, and isn't legal advice.</li>
      <li>Each kind of opportunity is suggested only where its first step is possible: text technologies and benchmarks need some written text, a Wikipedia card needs a Wikipedia. Where none fits, a technology that no worldwide service tracked offers still gets a card for its first step. A language with nothing recorded gets a single card about documentation and first recordings with its speakers. Before a language is chosen, the list groups the cards by language, those that would reach the most people first.</li></ul>

    ${stabilitySection()}
    ${validationSection()}
    ${inclusionSection()}
    <h3>Independence and accuracy</h3>
    <p>${INDEPENDENCE} It's offered as a way to explore the current state of technology and data for the world's languages, not as an authoritative record. There are very likely mistakes and omissions: it brings together only what could be found in open repositories and public documentation, and much work on many languages isn't published in either. For more detail on any language, follow the links to the source material on its page, or do your own research.</p>
    <h3>Corrections and feedback</h3>
    <p>If you spot a mistake, work on a product whose row is out of date, or know of a source we've missed, please email <span class="email">${CORRECTIONS_EMAIL}</span>, or, if you'd rather it be public, <a href="${REPO_URL}/issues/new/choose" target="_blank" rel="noopener">open an issue on GitHub</a> using the correction or new-source form. A link to the page that documents the change is the quickest way to get it fixed; corrections go into the next build with the source cited. Companies whose products are tracked will find how their numbers are made on the <a href="#providers">For providers</a> page. For anything else, email <span class="email">${SUPPORT_EMAIL}</span>.</p>
    ${PATHS && window.goatcounter ? `<h3>Privacy</h3>
    <p>The site counts visits with <a href="https://www.goatcounter.com" target="_blank" rel="noopener">GoatCounter</a>, which sets no cookies and records no personal information: only which page was opened, the referring site, and the browser, screen size and country in general terms. Nothing else is collected.</p>` : ''}

    <h3>Download and cite</h3>
    <p><b><a href="#download">Download the whole database</a></b>: every recorded value, with its source, and where to get each dataset, as CSV files or one SQLite file.</p>
    <p>The scores for this edition are a <a href="data/ltdi-${DATA.edition}.csv" target="_blank" rel="noopener">CSV file</a>: one row per language, with its rank, tier, both dimensions before and after the floor, each technology's score, and, for spoken varieties, the standard their speakers write (<a href="data/ltdi-${DATA.edition}.json" target="_blank" rel="noopener">column descriptions and the method's hashes</a>). A second <a href="data/ltdi-${DATA.edition}-services.csv" target="_blank" rel="noopener">services table</a> gives, for every language, what each service and benchmark tracked records: 1 where it's offered, 0 where it isn't, or the measured result. Every value with its source, date and note is in the repository's <a href="${REPO_URL}/tree/main/data/records" target="_blank" rel="noopener">data/records</a> folder, and every edition in <a href="${REPO_URL}/tree/main/data/editions" target="_blank" rel="noopener">data/editions</a>, so editions can be compared. The data is licensed <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA 4.0</a> and the code MIT.</p>
    <p class="cite">${esc(citeText())}</p>
    <h3>Data for your own tools</h3>
    <p>Each language is also a JSON file at a stable address, such as <span class="code">https://langtechindex.org/api/v1/languages/yo.json</span>, with its scores, the technologies and services that cover it, every recorded value with its source, its countries and locales, family, engineering flags and opportunities. <span class="code">api/v1/index.json</span> lists every language, <span class="code">api/v1/languages.ndjson.gz</span> has all of them in one file, <span class="code">api/v1/lookup.json</span> finds a language by its ISO 639-3 code, Glottocode or name, and <span class="code">api/v1/schema.json</span> describes the files. Within version 1, fields are only added, never renamed or removed; values change with each edition, and a change of method raises the methodology version. Anything that would break a reader goes to version 2, with version 1 kept beside it for at least one edition.</p>
    <h3>Sources and credits</h3>
    <p>Language metadata from LinguaMeta, with scripts from <a href="https://github.com/WPoelman/qwanqwa" target="_blank" rel="noopener">QQ</a> (CC BY-SA 4.0, so data derived from it carries the same licence), endangerment from Glottolog where LinguaMeta gives none, and speaker counts from Wikipedia where neither does. Each language's varieties are those listed in Global Recordings Network's Registry of Language Varieties, used with GRN's permission, and Glottolog's dialects, as one list. Census figures from the UN Statistics Division, the US Census Bureau and national statistics offices; connectivity from the World Bank. Language areas from <a href="https://glottography.github.io" target="_blank" rel="noopener">Glottography</a> (CC BY 4.0); map from Natural Earth. Writing samples from <a href="https://github.com/eric-muller/udhr" target="_blank" rel="noopener">UDHR in XML</a>, Wikisource, Tatoeba and Wikipedia, and each script's type from SIL's <a href="https://writingsystems.info" target="_blank" rel="noopener">Writing Systems Technical Resources</a> (CC BY-SA 4.0); recordings of Article 1 from <a href="https://commons.wikimedia.org/wiki/Category:Audio_recordings_of_Article_1_of_the_Universal_Declaration_of_Human_Rights" target="_blank" rel="noopener">Wikimedia Commons</a>, many read for LibriVox, under the licence each language page gives. Every other value names its source on the language's page. The method builds on van Esch, Ritchie et al. (2024), <a href="https://aclanthology.org/2024.lrec-main.331/" target="_blank" rel="noopener">Connecting Language Technologies with Rich, Diverse Data Sources Covering Thousands of Languages</a>.</p>
    <h3>References</h3>
    <ul class="refs">${REFS.map(([a, y, t, v, u]) => `<li>${esc(a)}${y ? ` (${y})` : ''}. ${esc(t)}.${v ? ` ${esc(v)}.` : ''} <a href="${u}" target="_blank" rel="noopener">${esc(u.replace(/^https:\/\//, '').replace(/\/$/, ''))}</a></li>`).join('')}</ul>
  </article>`;
}

