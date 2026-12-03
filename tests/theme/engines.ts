// Playwright's browsers where this machine has them (CLAUDE.md: never `playwright install`). On Windows a browser not
// installed skips its tests, saying so, as the symbolic-link cases do; anywhere else a missing browser fails, as before.
import { existsSync } from 'node:fs';
import type { BrowserType } from 'playwright';

export function absent(engine: BrowserType): string | false {
  if (process.platform !== 'win32' || existsSync(engine.executablePath())) return false;
  return `no Playwright ${engine.name()} on this PC (CLAUDE.md: never playwright install): not run`;
}
/**
 * Which of a test file's engines it runs in: MARGIN_TEST_ENGINES, set by CI (.github/workflows/ci.yml): Chromium on a
 * Linux runner, WebKit on a Mac, so the Mac runners, few for a public repository, carry only what needs Safari's engine
 * on a Mac. Unset, empty or `all`: every engine, as `npm run gate` and every local run have it.
 */
export function enginesInScope<T extends readonly [string, BrowserType]>(engines: readonly T[], env: string = process.env.MARGIN_TEST_ENGINES ?? ''): T[] {
  const want = env.split(',').map((w) => w.trim().toLowerCase()).filter(Boolean);
  if (!want.length || want.includes('all')) return [...engines];
  const known = engines.map(([, e]) => e.name());
  for (const w of want) if (!known.includes(w)) throw new Error(`MARGIN_TEST_ENGINES: ${w} isn't one of this file's engines (${known.join(', ')} or all)`);
  return engines.filter(([, e]) => want.includes(e.name()));
}
