// A nightly's two decisions (.github/workflows/nightly.yml, docs/UPDATES.md): whether one is due, and what's kept.
//   node scripts/nightly.mts due             `version=0.2.0.14` for the workflow, or `version=` and why not (on its log)
//   node scripts/nightly.mts publish <zip>   that archive and its signature into the `nightly` pre-release, older ones out
import { execFileSync } from 'node:child_process';
import { basename } from 'node:path';
import { pathToFileURL } from 'node:url';
import { compareVersions, isNightly, nightlyVersion, REPO, type Release } from './updates.mts';

export const KEPT = 3;
/** What Margin.app is made of. (A note or a test changed: no new Margin.) */
const MADE_OF = /^(app|extension|types|vendor)\/|^scripts\/(build|safari|sparkle|build-core|browser-folder|news|look-parts)[.\w-]*$|^(package-lock\.json|Cargo\.(toml|lock))$|^docs\/releases\//;
const NOT = /(^|\/)tests?\/|\.md$|^app\/platforms\/windows\//;
export const isPart = (file: string) => MADE_OF.test(file) && (!NOT.test(file) || file.startsWith('docs/releases/'));

export type Facts = {
  tag: string, // the last stable version's tag before this commit
  changes: number, // the commits since
  releases: Release[],
  since: (from: string) => string[] | null, // the files changed since that nightly; null: there's none
  checked: string | null, // what CI said of this commit last
};
/** The version that's due, or why there's none. */
export function due(f: Facts): { version: string } | { why: string } {
  const stable = f.releases.find((r) => r.tag_name === f.tag);
  if (!stable || stable.draft || stable.prerelease || !stable.assets.some((a) => /-macOS\.zip\.sig$/.test(a.name))) return { why: `${f.tag} isn't out, or it can't update itself` };
  const version = nightlyVersion(f.tag, f.changes);
  if (!version) return { why: `nothing since ${f.tag}` };
  if (f.checked !== 'success') return { why: `CI hasn't passed for this commit (${f.checked ?? 'not run'})` };
  const last = f.releases.find((r) => r.tag_name === 'nightly');
  if (last?.assets.some((a) => a.name === `Margin-${version}-macOS.zip.sig`)) return { why: `${version} is out already` };
  const changed = f.since(last ? 'nightly' : f.tag);
  if (changed && !changed.some(isPart)) return { why: 'nothing in Margin.app changed since the last one' };
  return { version };
}

/** What leaves the pre-release: all but the newest ones, and one half of a pair. */
export function leaves(names: string[], kept = KEPT): string[] {
  const version = (n: string) => /^Margin-([\d.]+)-macOS\.zip(\.sig)?$/.exec(n)?.[1] ?? '';
  const whole = [...new Set(names.map(version))].filter((v) => isNightly(v) && names.includes(`Margin-${v}-macOS.zip`) && names.includes(`Margin-${v}-macOS.zip.sig`));
  const stay = new Set(whole.sort((a, b) => compareVersions(b, a)).slice(0, kept));
  return names.filter((n) => !stay.has(version(n)));
}

const out = (cmd: string, ...args: string[]) => execFileSync(cmd, args, { encoding: 'utf8', maxBuffer: 1 << 28 }).trim();
const gh = (...args: string[]) => out('gh', ...args);
const git = (...args: string[]) => out('git', ...args);
const releases = () => JSON.parse(gh('api', '--paginate', '--slurp', `repos/${REPO}/releases?per_page=100`)).flat() as Release[];

function main([what, zip]: string[]) {
  const head = git('rev-parse', 'HEAD');
  if (what === 'due') {
    const tag = git('describe', '--tags', '--abbrev=0', '--match', 'v[0-9]*.[0-9]*.[0-9]*');
    const runs = JSON.parse(gh('api', `repos/${REPO}/commits/${head}/check-runs?check_name=CI%20result&per_page=100`)).check_runs as { status: string, conclusion: string | null, started_at: string }[];
    const is = due({
      tag, changes: Number(git('rev-list', '--count', `${tag}..HEAD`)), releases: releases(),
      since: (from) => git('diff', '--name-only', `${from}..HEAD`).split('\n').filter(Boolean),
      checked: runs.sort((a, b) => b.started_at.localeCompare(a.started_at))[0]?.conclusion ?? null,
    });
    console.error('version' in is ? `Due: ${is.version}` : `None tonight: ${is.why}`);
    return console.log(`version=${'version' in is ? is.version : ''}`);
  }
  if (what !== 'publish' || !zip) throw Error('due, or publish <zip>');
  const version = /^Margin-([\d.]+)-macOS\.zip$/.exec(basename(zip))?.[1] ?? '';
  if (!isNightly(version)) throw Error(`${zip} isn't a nightly`);
  const notes = `The newest work, built every night something changed. Some of it may break.\n\nMargin gets these by itself: Settings › Apps & Startup › Updates › Nightly. The last ${KEPT} are here; the newest is ${version}.`;
  if (releases().some((r) => r.tag_name === 'nightly')) {
    gh('api', '-X', 'PATCH', `repos/${REPO}/git/refs/tags/nightly`, '-f', `sha=${head}`, '-F', 'force=true');
    gh('release', 'edit', 'nightly', '--repo', REPO, '--prerelease', '--latest=false', '--title', 'Nightly', '--notes', notes);
  } else gh('release', 'create', 'nightly', '--repo', REPO, '--target', head, '--prerelease', '--latest=false', '--title', 'Nightly', '--notes', notes);
  // (The archive first: one with no signature beside it isn't offered to anybody.)
  gh('release', 'upload', 'nightly', '--repo', REPO, '--clobber', zip);
  gh('release', 'upload', 'nightly', '--repo', REPO, '--clobber', `${zip}.sig`);
  const names = releases().find((r) => r.tag_name === 'nightly')?.assets.map((a) => a.name) ?? [];
  for (const name of leaves(names)) gh('release', 'delete-asset', 'nightly', name, '--repo', REPO, '--yes');
  console.error(`${version} is in the nightlies`);
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { main(process.argv.slice(2)); } catch (e) { console.error((e as Error).message); process.exit(1); }
}
