# Site source

`python -m ltdi.build_site` builds the site from these files: it replaces each `<!--#include …-->` in `page.html` with that file, joins the ES modules listed in `<!--#modules js/main.js-->` into one script, and embeds the data. Output goes to the self-contained preview (`site/artifact.html`) and the public site (`index.html`, `app.css` and `app.js`).

| File | Role |
|---|---|
| `page.html` | Document head, header, navigation tabs and script/style placeholders |
| `styles.css` | Stylesheet, with light and dark colour tokens at the top |
| `fonts.css` | Self-hosted fonts for the public site (`site/fonts/`, built by `tools/web_fonts.py`), prepended to `app.css`; the preview uses Google Fonts |
| `js/main.js` | Module load order |
| `js/core.js` | Data loading and decoding, routing helpers, language pickers, formatting and filters |
| `js/opportunities.js` | Opportunities tab and opportunity detail pages |
| `js/ranking.js` | Ranking table, filters and summary |
| `js/language.js` | Individual language pages |
| `js/layout.js` | Tooltips, and bars that stay in view |
| `js/providers.js` | Levels, the provider picker and which products are a provider's main ones |
| `js/charts.js` | Charts tab, one function per chart |
| `js/map.js` | Map tab, and the small map on a language's page |
| `js/about.js` | About, For providers and Download pages |
| `js/plan-shortlist.js` | Plan tab and shortlist |
| `js/compare.js` | Compare tab |
| `js/routing.js` | 404 page, GoatCounter analytics and view routing |

The JavaScript is written as standard ES modules, joined without a bundler by `join_modules` in `ltdi/build_site.py`. It concatenates files in `main.js` order and strips `import` lines and `export` keywords so they share one scope. Use `import { a, b } from './x.js';` and direct `export` declarations (`export function f`, `export const X`). Because imported bindings are read-only in ES modules, export a setter (such as `setProvider`) when another module needs to update shared state. Run `node tests/js/modules.mjs` (also run by CI) to verify imports and exports.
