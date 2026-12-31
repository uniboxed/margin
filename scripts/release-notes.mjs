#!/usr/bin/env node
// A release's notes (the release workflow: .github/workflows/release.yml): docs/releases/<version>.md where someone wrote
// them, else from the Conventional Commits since the previous tag. Features, fixes and speed first; the rest counted, not
// listed. GitHub takes 125,000 characters: of a release with more, each part's first lines, the others counted.
//   node scripts/release-notes.mjs v0.2.0 > notes.md
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const tag = process.argv[2];
if (!tag) { console.error('usage: node scripts/release-notes.mjs <tag>'); process.exit(2); }
const written = new URL(`../docs/releases/${tag.replace(/^v/, '')}.md`, import.meta.url);
if (existsSync(written)) { process.stdout.write(readFileSync(written, 'utf8')); process.exit(0); }
const MOST = 200;
const git = (...args) => { try { return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };
const previous = git('describe', '--tags', '--abbrev=0', `${tag}^`);
const range = previous ? `${previous}..${tag}` : tag;
// Each commit's subject, merges left out (their branches' commits are listed themselves).
const subjects = git('log', '--no-merges', '--format=%s', range).split('\n').filter(Boolean);

const SECTIONS = [['feat', 'New'], ['fix', 'Fixed'], ['perf', 'Faster']];
// The first release: everything since the start would be hundreds of lines; its notes are written by hand (the
// draft's text), and these only count what went in.
if (!previous) {
  const count = (type) => subjects.filter((s) => s.startsWith(`${type}(`) || s.startsWith(`${type}:`)).length;
  console.log([`## Margin ${tag.replace(/^v/, '')}`, '', 'The first release.', '',
    `${subjects.length} changes went into it: ${count('feat')} new, ${count('fix')} fixed, ${count('perf')} faster, and the rest refactoring, tests, docs and build.`].join('\n'));
  process.exit(0);
}
const parse = (s) => /^(\w+)(?:\(([^)]+)\))?(!)?: (.+)$/.exec(s);
const out = [`## Margin ${tag.replace(/^v/, '')}`, ''];
let rest = 0;
for (const [type, title] of SECTIONS) {
  const items = subjects.map(parse).filter((m) => m && m[1] === type);
  if (!items.length) continue;
  out.push(`### ${title}`, '');
  // (What breaks is always said.)
  const said = items.length > MOST ? [...items.filter((m) => m[3]), ...items.filter((m) => !m[3])].slice(0, MOST) : items;
  for (const [, , scope, breaking, text] of said) out.push(`- ${breaking ? '**Breaking:** ' : ''}${scope ? `**${scope}:** ` : ''}${text}`);
  if (said.length < items.length) out.push(`- and ${items.length - said.length} more`);
  out.push('');
}
for (const s of subjects) { const m = parse(s); if (!m || !SECTIONS.some(([t]) => t === m[1])) rest += 1; }
if (rest) out.push(`Also ${rest} other change${rest === 1 ? '' : 's'} (refactoring, tests, docs, build).`, '');
out.push(previous ? `Everything since ${previous}: \`git log ${previous}..${tag}\`.` : 'The first release.');
console.log(out.join('\n'));
