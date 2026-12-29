// npm run ai:try -- <id> [--only questions|themes|other] [--first 1] [--count 5] [--run]
// A dry run until explicitly asked. The ignored Rust trial uses the app's own instructions, checks, and wire.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { facts } from './facts.ts';

export interface Wish { ask: string, step?: Record<string, unknown>, reply?: string, fact?: string }
export const wishes: Record<string, Wish[]> = JSON.parse(readFileSync(new URL('../tests/fixtures/wishes.json', import.meta.url), 'utf8'));

export function trial(args: string[]) {
  const { positionals, values } = parseArgs({ args, allowPositionals: true, options: {
    only: { type: 'string' }, first: { type: 'string' }, count: { type: 'string' }, run: { type: 'boolean' },
  } });
  const [ai] = positionals;
  if (positionals.length !== 1 || !/^[a-z][a-z0-9-]+$/.test(ai)) throw Error('Give one AI id.');
  const all = values.only == null ? Object.values(wishes).flat() : wishes[values.only];
  if (!Array.isArray(all)) throw Error('Choose questions, themes or other.');
  const first = Number(values.first ?? 1), count = Number(values.count ?? all.length);
  if (![first, count].every((n) => Number.isSafeInteger(n) && n > 0) || first > all.length) throw Error('Choose a positive count and a first question in the list.');
  const rows = all.slice(first - 1, first - 1 + count);
  const { lines, keyNames, same } = facts('mac');
  // No paths, project identifiers or answers in a question. The app's name occurs in the settings themselves.
  const data = JSON.stringify({ rows, facts: { lines, keyNames, same } }).replace(/margin/gi, 'Harbor');
  return { ai, count: rows.length, run: values.run === true, data };
}

function main() {
  const { ai, count, run, data } = trial(process.argv.slice(2));
  console.log(`${count} questions for ${ai} in Harbor, with an invented library. Each may take several replies and count against your plan.`);
  if (!run) { console.log('Nothing sent. Add --run to ask and score them.'); return; }
  if (!process.stdin.isTTY || process.env.CI) throw Error('Run by hand to score the answers.');
  const dir = mkdtempSync(join(tmpdir(), 'harbor-'));
  try {
    const file = join(dir, 'trial.json');
    writeFileSync(file, data, { mode: 0o600 });
    const result = spawnSync('cargo', ['test', '-q', '-p', 'margin-core', '--lib', 'try_wishes_by_hand', '--', '--ignored', '--nocapture'], {
      stdio: 'inherit', env: { ...process.env, MARGIN_TRY_AI: ai, MARGIN_TRY_CASES: file },
    });
    if (result.error) throw result.error;
    process.exitCode = result.status ?? 1;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
