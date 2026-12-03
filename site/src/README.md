# The page's source

`python -m ltdi.build_site` assembles these into the site: `page.html` with each `<!--#include …-->`
line replaced by that file, `<!--#modules js/main.js-->` by the app's modules joined into one script,
then the data filled in. The result is the preview (`site/artifact.html`,
everything inline) and the public site's `index.html`, `app.css` and `app.js`.

| File | What it holds |
|---|---|
| `page.html` | The page's head, the header and tabs, and where the styles and script go |
| `styles.css` | All the styles, with the colour tokens for light and dark at the top |
| `fonts.css` | The public site's own copies of its fonts (`site/fonts/`, written by `tools/web_fonts.py`), put at the top of `app.css`; the preview keeps Google Fonts |
| `js/main.js` | The app's modules, in the order they run |
| `js/core.js` | Data loading and decoding, addresses, the language pickers, number formats, filters |
| `js/opportunities.js` | The Opportunities tab and each opportunity's detail |
| `js/ranking.js` | The ranking table, its filters and summary |
| `js/language.js` | A language's page |
| `js/charts-map.js` | Tooltips, the provider picker, the map (and each language's mini map), the Charts tab and the Map tab |
| `js/about.js` | The About tab |
| `js/plan-shortlist.js` | The Plan tab and the shortlist |
| `js/compare.js` | The Compare tab |
| `js/routing.js` | The not-found page, visit counting, and which view each address opens |

The script is ES modules: each file imports what it uses from the others and exports what they use.
The build joins them into one script without a bundler (`join_modules` in `ltdi/build_site.py`): it
takes them in `main.js`'s order, drops the import lines and the `export` keywords, so they share one
scope, and a module can use at load time what an earlier one defines. Write imports as
`import { a, b } from './x.js';` and export declarations (`export function f`, `export const X`); a
module can't assign a name it imports, so the owner exports a setter (`setProvider`). `node
tests/js/modules.mjs` checks all of this as a browser would (Check runs it).
