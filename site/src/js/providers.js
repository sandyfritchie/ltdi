// ------------------------------------------------ levels and the provider filter
import { CFG, esc } from './core.js';
import { PROV, SVC } from './language.js';

export const LEVELS = [['full', 'Widely available'], ['part', 'In some services'], ['open', 'Open source only'], ['none', 'None found']];
export const levelOf = (l, key) => l.levels[key];  // worked out when scoring: full, part, open or none
// The technologies' groups, in order, each with its name
export const TECH_GROUPS = [['foundations', 'Foundations'], ['capabilities', 'Capabilities']];

// ---- provider filter --------------------------------------------------------
// A provider's view counts its own services only: how many languages each one offers.
export let provider = 'All';
export const setProvider = v => { provider = v; };
export const ownOffers = (l, id) => l._offers.has(id);  // whether a service's own list has the language
const covCache = new Map();
// Charts: a company's main product for each technology, without its open models, benchmark results or a
// second product; Open source: every open model and tool, whoever made it
const SECONDARY = new Set(['asr_youtube', 'ui_office']);
export const mainIds = (t, prov) => prov === 'open' ? [...(t.open || [])]
  : [...(t.consumer || []), ...(t.regional || [])].filter(id => (SVC[id] || [])[2] === prov && !SECONDARY.has(id));
// How many of a provider's main products offer a language
export function provCoverage(l, prov) {
  const key = prov + ' ' + l.code;
  if (!covCache.has(key)) {
    const ids = Object.values(CFG.tech.technologies).flatMap(t => mainIds(t, prov));
    const n = ids.filter(id => ownOffers(l, id)).length;
    covCache.set(key, { n, of: ids.length, share: ids.length ? n / ids.length : 0 });
  }
  return covCache.get(key);
}
// A provider chosen on the Ranking or the Map keeps the languages it offers anything in, by its main products
export const offeredBy = (l, prov) => !prov || prov === 'All' || provCoverage(l, prov).n > 0;
export function provMissing(o, l, prov) {  // the provider's main product for this opportunity's technology, if it lacks the language (as Ranking's orange icons)
  const t = CFG.tech.technologies[o.technology];
  const label = id => { const [name, kind] = SVC[id];
    if (t.measured && id in t.measured) return `${kind} results`;
    return /^(iOS|Google Cloud(?: \/ Gemini API)?|Azure|Microsoft 365|YouTube)$/.test(name) ? `${name} ${/[A-Z]/.test(kind.slice(1)) ? kind : kind.toLowerCase()}` : name; };
  // a list of an app's language setting doesn't say a language is missing, only that the setting lacks it
  // products only: a missing benchmark result isn't a missing service
  return t ? mainIds(t, prov).filter(id => !ownOffers(l, id) && !(t.listed_only || []).includes(id)).map(label) : [];
}
export function providerSelect(id) {
  const opt = ([k, n]) => `<option value="${k}"${k === provider ? ' selected' : ''}>${esc(n)}</option>`;
  return `<select id="${id}" aria-label="Provider"><option value="All"${provider === 'All' ? ' selected' : ''}>All providers</option>${Object.entries(PROV).map(opt).join('')}</select>`;
}
