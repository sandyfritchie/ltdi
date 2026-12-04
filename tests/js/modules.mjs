// The app's ES modules (site/src/js) are joined into one script by ltdi/build_site.py, which doesn't
// check them, so this does, as a browser loading them as modules would:
//   - every name a module uses is its own, imported, or one the browser provides
//   - every import names a module in main.js and something that module exports
//   - no module assigns a name it imports (an imported binding is read-only; the owner exports a setter)
//   - no import goes unused, and no two modules declare the same name (they share one scope when joined)
//   - the imports are in the form the joiner removes
//
//   node tests/js/modules.mjs
import fs from 'fs';
import path from 'path';
import * as acorn from 'acorn';
import * as eslintScope from 'eslint-scope';
import globals from 'globals';

const dir = path.join(path.dirname(new URL(import.meta.url).pathname), '../../site/src/js');
const BROWSER = new Set([...Object.keys(globals.browser), ...Object.keys(globals.es2021)]);
const IMPORT = /^import (?:\{([^}]*)\} from )?'(\.\/[\w-]+\.js)';$/gm;
const problems = [];
const say = (f, msg) => problems.push(`${f}: ${msg}`);

// the names a top-level declaration introduces
function declared(d) {
  if (d.id && d.type !== 'VariableDeclaration') return [d.id.name];
  const out = [], walk = p => {
    if (!p) return;
    if (p.type === 'Identifier') out.push(p.name);
    else if (p.type === 'ObjectPattern') p.properties.forEach(q => walk(q.value || q.argument));
    else if (p.type === 'ArrayPattern') p.elements.forEach(walk);
    else if (p.type === 'RestElement') walk(p.argument);
    else if (p.type === 'AssignmentPattern') walk(p.left);
  };
  d.declarations.forEach(x => walk(x.id));
  return out;
}

const order = [...fs.readFileSync(path.join(dir, 'main.js'), 'utf8').matchAll(IMPORT)].map(m => m[2].slice(2));
const mods = {};
for (const f of order) {
  const src = fs.readFileSync(path.join(dir, f), 'utf8');
  const ast = acorn.parse(src, { ecmaVersion: 'latest', sourceType: 'module', ranges: true });
  const scope = eslintScope.analyze(ast, { ecmaVersion: 2022, sourceType: 'module' }).acquire(ast, true);  // the module scope (inside the global one)
  const exported = new Set();
  for (const st of ast.body) {
    if (st.type === 'ImportDeclaration' && !st.specifiers.every(s => s.type === 'ImportSpecifier' && s.imported.name === s.local.name))
      say(f, `import from ${st.source.value}: only plain named imports ({ a, b }) are joined`);
    if (st.type === 'ExportNamedDeclaration') {
      if (!st.declaration) say(f, 'export lists (export { a }) are not joined; export the declaration');
      else declared(st.declaration).forEach(n => exported.add(n));
    } else if (st.type.startsWith('Export')) say(f, `${st.type} is not joined`);
  }
  const imports = [...src.matchAll(IMPORT)];
  const nImports = ast.body.filter(s => s.type === 'ImportDeclaration').length;
  if (imports.length !== nImports) say(f, 'an import the joiner would miss: write each as import { a, b } from \'./x.js\';');
  mods[f] = { scope, exported, imports: imports.map(m => ({ names: (m[1] || '').split(',').map(s => s.trim()).filter(Boolean), from: m[2].slice(2) })) };
}

const owner = {};
for (const f of order) for (const v of mods[f].scope.variables) {
  if (v.defs.some(d => d.type === 'ImportBinding')) continue;
  if (owner[v.name]) say(f, `declares ${v.name}, as ${owner[v.name]} does`);
  owner[v.name] = f;
}
for (const f of order) {
  const { scope, imports } = mods[f];
  for (const { names, from } of imports) {
    if (!mods[from]) { say(f, `imports from ${from}, which main.js doesn't list`); continue; }
    for (const n of names) if (!mods[from].exported.has(n)) say(f, `imports ${n} from ${from}, which doesn't export it`);
  }
  for (const r of scope.through) {
    const n = r.identifier.name;
    if (!BROWSER.has(n)) say(f, `uses ${n} without importing it` + (owner[n] ? ` (from ${owner[n]})` : ''));
  }
  for (const v of scope.variables) {
    if (!v.defs.some(d => d.type === 'ImportBinding')) continue;
    if (!v.references.length) say(f, `imports ${v.name} but doesn't use it`);
    if (v.references.some(r => r.isWrite())) say(f, `assigns ${v.name}, which it imports: use the owner's setter`);
  }
}
if (problems.length) { console.error(problems.join('\n')); process.exit(1); }
console.log(`modules: ${order.length} checked (${order.join(', ')})`);
