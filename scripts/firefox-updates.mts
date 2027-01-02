// The list Firefox reads to find a newer add-on of Margin's (docs/UPDATES.md): https://updates.margin.style/firefox.json, the
// address in the add-on's own manifest. It offers the add-on of the newest release that has one signed by Mozilla.
//   node scripts/firefox-updates.mts <out.json>     from what's released on GitHub now (`gh`, `unzip`)
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { compareVersions, readVersion, REPO, type Release } from './updates.mts';

const OURS = JSON.parse(readFileSync(new URL('../extension/engines/gecko/manifest.json', import.meta.url), 'utf8')).browser_specific_settings.gecko;
const LOOKED_AT = 5; // releases with an add-on, the newest first, until one has it signed

export type Offer = { version: string, link: string, hash: string, from: string };
/** The releases that have an add-on on them, the newest first. */
export const withAddOn = (releases: Release[]) => releases
  .flatMap((r) => {
    const version = r.tag_name.slice(1), name = `margin-${version}-firefox-extension.xpi`;
    const out = r.tag_name[0] === 'v' && readVersion(version)?.length === 3 && !r.draft && !r.prerelease && r.published_at;
    return out && r.assets.some((a) => a.name === name) ? [{ tag: r.tag_name, version, name }] : [];
  })
  .sort((a, b) => compareVersions(b.version, a.version));

/** What an add-on's file is offered as. Null: not signed by Mozilla, so Firefox would refuse it. Its version is the release's
 *  with a fourth number (scripts/sign-firefox.sh), which is what Firefox compares. */
export function offer(file: string, release: { tag: string, version: string, name: string }): Offer | null {
  const files = execFileSync('unzip', ['-Z1', file], { encoding: 'utf8' }).split('\n');
  if (!files.includes('META-INF/mozilla.rsa')) return null;
  const its = JSON.parse(execFileSync('unzip', ['-p', file, 'manifest.json'], { encoding: 'utf8', maxBuffer: 1 << 24 }));
  const gecko = its.browser_specific_settings?.gecko;
  if (gecko?.id !== OURS.id) throw Error(`${release.name} is ${gecko?.id}, not ${OURS.id}`);
  if (readVersion(its.version)?.slice(0, 3).join('.') !== release.version) throw Error(`${release.name} is version ${its.version}`);
  return {
    version: its.version, from: gecko.strict_min_version, link: `https://github.com/${REPO}/releases/download/${release.tag}/${release.name}`,
    hash: `sha256:${createHash('sha256').update(readFileSync(file)).digest('hex')}`,
  };
}
export const listText = (o: Offer | null) => `${JSON.stringify({ addons: { [OURS.id]: { updates: o ? [{
  version: o.version, update_link: o.link, update_hash: o.hash, applications: { gecko: { strict_min_version: o.from } },
}] : [] } } }, null, 2)}\n`;

function main(out?: string) {
  if (!out) throw Error('Where to: node scripts/firefox-updates.mts <out.json>');
  const gh = (...args: string[]) => execFileSync('gh', args, { encoding: 'utf8', maxBuffer: 1 << 28 });
  const work = mkdtempSync(join(tmpdir(), 'margin-firefox-'));
  try {
    let found: Offer | null = null;
    for (const r of withAddOn(JSON.parse(gh('api', '--paginate', '--slurp', `repos/${REPO}/releases?per_page=100`)).flat()).slice(0, LOOKED_AT)) {
      gh('release', 'download', r.tag, '--repo', REPO, '--dir', work, '--pattern', r.name);
      if ((found = offer(join(work, r.name), r))) break;
      console.error(`${r.name}: not signed by Mozilla, so it isn’t offered`);
    }
    writeFileSync(out, listText(found));
    console.error(`${out}: ${found?.version ?? 'offers nothing'}`);
  } finally { rmSync(work, { recursive: true, force: true }); }
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try { main(process.argv[2]); } catch (e) { console.error((e as Error).message); process.exit(1); }
}
