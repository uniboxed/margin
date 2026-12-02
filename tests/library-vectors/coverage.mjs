// What the library's vectors reach of extension/state/model.ts (tests/fixtures/library/README.md, "What the vectors
// cover"): model.ts's exports the extension or Margin's page calls at runtime, split into those library.ts calls (or
// that those call in model.ts, followed through its function bodies by name) and those it never reaches; and the
// exports nothing at runtime imports. A static reading by names (no run): node tests/library-vectors/coverage.mjs

import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
const norm = (p) => p.split('\\').join('/');
const model = readFileSync('extension/state/model.ts', 'utf8');
const block = model.slice(model.lastIndexOf('export {'));
const exps = [...block.matchAll(/^\s+(\w+),?$/gm)].map((m) => m[1]);
const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? (f === 'tests' ? [] : walk(p)) : p.endsWith('.ts') ? [p] : []; });
const runtime = new Map();
for (const f of [...walk('extension'), ...walk('app/shared/ui')]) {
  if (norm(f) === 'extension/state/model.ts') continue;
  const t = readFileSync(f, 'utf8');
  if (!/state\/model(\.ts)?['"]/.test(t)) continue;
  for (const e of exps) if (new RegExp(`\\bM\\.${e}\\b|[{,]\\s*${e}\\s*[,}]`).test(t)) { if (!runtime.has(e)) runtime.set(e, []); runtime.get(e).push(norm(f).replace(/^extension\//, '')); }
}
const lt = readFileSync('app/shared/library/library.ts', 'utf8');
const viaLt = new Set(exps.filter((e) => new RegExp(`\\bM\\.${e}\\b`).test(lt)));
const body = (name) => { const i = model.search(new RegExp(`\\nfunction ${name}\\b|\\nconst ${name} =`)); if (i < 0) return ''; const j = model.indexOf('\nfunction ', i + 10); return model.slice(i, j < 0 ? undefined : j); };
const reach = new Set(viaLt);
for (let grew = true; grew;) { grew = false; for (const r of [...reach]) for (const e of exps) if (!reach.has(e) && new RegExp(`\\b${e}\\b`).test(body(r))) { reach.add(e); grew = true; } }
const out = {
  exports: exps.length,
  runtime: runtime.size,
  reached: [...runtime.keys()].filter((e) => reach.has(e)).sort(),
  notReached: [...runtime.keys()].filter((e) => !reach.has(e)).sort().map((e) => `${e}: ${[...new Set(runtime.get(e))].slice(0, 4).join(', ')}`),
  notRuntime: exps.filter((e) => !runtime.has(e)).sort(),
};
console.log(JSON.stringify(out, null, 1));
