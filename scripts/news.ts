// What's new in a version, as Settings shows it (app/shared/ui/updates.ts): the first list in its release's notes
// (docs/releases/<version>.md, the ones GitHub's release has), a line each, its links and marks taken out. A nightly's
// (`0.2.0.14`) are docs/releases/next.md's: what's written there for the version it leads to.
import { existsSync, readFileSync } from 'node:fs';
import type { News } from '../app/shared/ui/updates.ts';

export const MOST_NEWS = 12;
export function newsIn(notes: string, version: string): News | null {
  const lines: string[] = [];
  const plain = (s: string) => s.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/(\*\*|__|`)(.+?)\1/g, '$2').trim();
  let on = false;
  for (const line of notes.replace(/<!--[\s\S]*?-->/g, '').split('\n')) {
    const item = /^[-*]\s+(.*)$/.exec(line);
    if (/^##\s/.test(line)) { if (lines.length) break; on = true; }
    else if (on && item) lines.push(plain(item[1]));
    else if (on && lines.length && /^\s+\S/.test(line)) lines.push(`${lines.pop()} ${plain(line)}`); // (a line gone on)
  }
  return lines.length ? { version, lines: lines.slice(0, MOST_NEWS) } : null;
}
export function newsFor(version: string, root = new URL('../', import.meta.url)): News | null {
  const file = new URL(`docs/releases/${version.split('.').length > 3 ? 'next' : version}.md`, root);
  return existsSync(file) ? newsIn(readFileSync(file, 'utf8'), version) : null;
}
