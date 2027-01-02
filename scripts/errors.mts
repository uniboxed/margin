// Margin's error reports, read (docs/ERROR-REPORTS.md): what went wrong most often in the last days, each with the code it
// stands for. `npm run errors -- [--days 30] [--app <folder>/Margin.app]`: the app is the version a crash or a script's place is
// looked up in. Reads the counts with the Cloudflare sign-in this computer's wrangler has; changes nothing.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
export type Row = { margin: string, kind: string, place: string, macos: string, times: number, reports: number, first: string, last: string };
export const QUERY = (days: number) => `SELECT margin, kind, place, group_concat(DISTINCT macos) AS macos, sum(times) AS times, sum(reports) AS reports, min(day) AS first, max(day) AS last
FROM errors WHERE day >= date('now', '-${Math.max(0, Math.round(days))} days') GROUP BY margin, kind, place ORDER BY reports DESC, times DESC LIMIT 60`;
const run = (program: string, args: string[], cwd = ROOT) => execFileSync(program, args, { cwd, encoding: 'utf8', maxBuffer: 64 << 20, stdio: ['ignore', 'pipe', 'pipe'] });

/** The line of Margin's source a warning came from, as that version had it; '' when its tag or its file isn't here. */
export function sourceLine(margin: string, place: string, git = (...args: string[]) => run('git', args)): string {
  const [file, line] = place.split(':'), tag = `v${margin}`;
  try {
    const path = git('ls-tree', '-r', '--name-only', tag, 'app/').split('\n').find((p) => p.endsWith(`/${file}`));
    return path ? `${path}:${line}  ${git('show', `${tag}:${path}`).split('\n')[Number(line) - 1]?.trim() ?? ''}` : '';
  } catch { return ''; }
}

/** The app's own version, as its Info.plist says it. */
const versionOf = (app: string) => run('/usr/bin/plutil', ['-extract', 'CFBundleShortVersionString', 'raw', join(app, 'Contents/Info.plist')]).trim();
/** A crash's places by name (the release keeps its symbols), or a script's line, in that version's app. */
function inApp(app: string, row: Row): string[] {
  if (row.kind === 'crash') return run('/usr/bin/atos', ['-o', join(app, 'Contents/MacOS/Margin'), '-arch', 'arm64', '-offset', ...row.place.split(' ').map((p) => `0x${Number(p.split('+')[1]).toString(16)}`)]).trim().split('\n');
  const [file, line, column] = row.place.split(':'), found = run('/usr/bin/find', [join(app, 'Contents/Resources'), '-name', file]).split('\n')[0];
  if (!found || !existsSync(found)) return [];
  const text = readFileSync(found, 'utf8').split('\n')[Number(line) - 1] ?? '', at = Math.max(0, Number(column) - 60);
  return [text.slice(at, at + 160).trim()];
}

function main(args: string[]) {
  const value = (name: string) => { const i = args.indexOf(name); return i < 0 ? undefined : args[i + 1]; };
  const app = value('--app'), version = app ? versionOf(app) : '';
  const said = run('npx', ['wrangler@4', 'd1', 'execute', 'margin-errors', '--remote', '--json', '--command', QUERY(Number(value('--days') ?? 30))], join(ROOT, 'cloud/errors'));
  const rows = (JSON.parse(said.slice(said.indexOf('['))) as { results: Row[] }[])[0]?.results ?? [];
  if (!rows.length) return console.log('No errors reported.');
  for (const r of rows) {
    console.log(`\n${r.reports} ${r.reports === 1 ? 'report' : 'reports'}, ${r.times}×  Margin ${r.margin}  ${r.kind}  macOS ${r.macos}  ${r.first === r.last ? r.last : `${r.first} to ${r.last}`}`);
    if (r.kind === 'warn') console.log(`  ${sourceLine(r.margin, r.place) || r.place}`);
    else if (r.kind === 'card') console.log(`  the card “${r.place}” (app/shared/core/src/session/failed.rs)`);
    else for (const line of app && version === r.margin ? inApp(app, r) : [`${r.place}  (--app with Margin ${r.margin} says what it is)`]) console.log(`  ${line}`);
  }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
