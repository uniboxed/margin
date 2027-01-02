// The scanner of the "one table" rule (tests/one-table.test.ts, docs/EXTENDING.md): shared code names no browser and asks
// no OS outside the places listed there. Line-based: a string that is exactly a browser's id or an app's bundle id, in
// code, not in a comment.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

export type Found = { file: string, line: number, text: string };

const SKIP = new Set(['node_modules', 'dist', 'build', 'target', 'tests', 'e2e', '.git']);
const TESTS = /(^|\/)(tests?|[\w-]+[._-]tests?|fake-[\w-]+)\.(ts|rs|swift)$/;

/** The sources under `dir` (relative to `root`), tests left out. */
export function sources(root: string, dir: string): string[] {
  if (!statSync(join(root, dir)).isDirectory()) return [dir];
  const out: string[] = [];
  const walk = (at: string) => {
    for (const name of readdirSync(join(root, at))) {
      const rel = `${at}/${name}`;
      if (statSync(join(root, rel)).isDirectory()) { if (!SKIP.has(name)) walk(rel); }
      else if (/\.(ts|rs|swift)$/.test(name) && !TESTS.test(rel)) out.push(rel);
    }
  };
  walk(dir);
  return out.sort();
}

/** The code of a source: comments blanked out, and a Rust file's own tests (its last `#[cfg(test)] mod tests`). */
export function codeOf(file: string, text: string): string[] {
  const own = file.endsWith('.rs') ? text.search(/^#\[cfg\(test\)\]\n(#\[[^\n]*\n)*mod \w+ \{/m) : -1;
  return (own >= 0 ? text.slice(0, own) : text).split('\n').map((l) => (/^\s*(\/\/|\/?\*)/.test(l) ? '' : l.replace(/\s\/\/ .*$/, '')));
}

/** Every line of `files` whose code matches `what`. */
export function find(root: string, files: string[], what: RegExp): Found[] {
  const out: Found[] = [];
  for (const file of files) {
    codeOf(file, readFileSync(join(root, file), 'utf8')).forEach((l, i) => { if (what.test(l)) out.push({ file, line: i + 1, text: l.trim() }); });
  }
  return out;
}
