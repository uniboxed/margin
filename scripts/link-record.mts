// What Margin.app and its extension say to each other, read from their code: written down for each version given out
// (tests/link-versions/), so that a later one is checked against it (docs/UPDATES.md "App and extension a version apart").
//
//   node scripts/link-record.mts 0.3.0   writes tests/link-versions/0.3.0.json, with the version's release notes
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { APP_REQUESTS } from '../extension/background/link.ts';
import { isNightly, readVersion } from './updates.mts';

const ROOT = join(import.meta.dirname, '..');
export const RECORDS = join(ROOT, 'tests/link-versions');
export type LinkRecord = {
  /** The link's own version, the same on both ends. */
  link: number,
  /** What the app asks of the extension. */
  requests: string[],
  /** The kinds of message the app sends that the extension does something with. */
  toExtension: string[],
  /** The kinds of message the app takes from the extension. */
  toApp: string[],
};

export function linkNow(): LinkRecord {
  const core = readFileSync(join(ROOT, 'app/shared/core/src/protocol.rs'), 'utf8'), copy = readFileSync(join(ROOT, 'extension/background/link.ts'), 'utf8');
  const all = (text: string, what: RegExp) => [...text.matchAll(what)].map((m) => m[1]);
  const between = (text: string, from: string, to: string) => {
    const start = text.indexOf(from), end = text.indexOf(to, start);
    if (start < 0 || end < 0) throw Error(`The link’s code isn’t as it was: no “${from}” … “${to}”`);
    return text.slice(start, end);
  };
  const versions = [Number(core.match(/^pub const VERSION: i64 = (\d+);/m)?.[1]), Number(copy.match(/^const VERSION = (\d+);/m)?.[1])];
  if (!versions[0] || versions[0] !== versions[1]) throw Error(`The app’s link is version ${versions[0]}, the extension’s ${versions[1]}`);
  const sent = new Set(all(between(core, 'impl AppMessage {', '\n}\n'), /"k",[^;]*?"(\w+)"/g).concat('parked'));
  const taken = all(copy, /^ {6}case '(\w+)':/gm).concat(all(copy, /m\?\.k !== '(\w+)'/g));
  return {
    link: versions[0],
    requests: [...APP_REQUESTS].sort(),
    toExtension: [...new Set(taken)].filter((k) => sent.has(k)).sort(),
    toApp: all(between(core, 'pub fn from_value(value: &Value)', '\n    }\n'), /^ {12}"(\w+)" =>/gm).sort(),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const version = process.argv[2];
  if (!readVersion(version) || isNightly(version)) throw Error('Which version? node scripts/link-record.mts 0.3.0');
  writeFileSync(join(RECORDS, `${version}.json`), `${JSON.stringify(linkNow(), null, 2)}\n`);
  console.log(`tests/link-versions/${version}.json`);
}
