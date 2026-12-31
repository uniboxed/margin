// Playwright's browsers where this machine has them (CLAUDE.md: never `playwright install`). On Windows a browser not
// installed skips its tests, saying so, as the symbolic-link cases do; anywhere else a missing browser fails, as before.
// A test in one engine only is skipped too where CI asks for the other (MARGIN_TEST_ENGINES, below).
import { existsSync } from 'node:fs';
import { chromium, type BrowserType } from 'playwright';

// Headless Chromium on Linux fits every letter to whole points, so a name comes out wider than a Mac or a PC draws it
// (Raycast's "Personal" was cut by 4 px in its narrowest sidebar): told not to, as CI's step tells it to draw letters in
// grey (.github/workflows/ci.yml). No one uses Margin on Linux: it stands in for the two there.
if (process.platform === 'linux') {
  const launch = chromium.launch.bind(chromium);
  chromium.launch = (options = {}) => launch({ ...options, args: [...(options.args ?? []), '--font-render-hinting=none'] });
}

export function absent(engine: BrowserType): string | false {
  const want = asked();
  if (want.length && !want.includes(engine.name())) return `in ${engine.name()} only: CI's other half runs it (here ${want.join(', ')})`;
  if (process.platform !== 'win32' || existsSync(engine.executablePath())) return false;
  return `no Playwright ${engine.name()} on this PC (CLAUDE.md: never playwright install): not run`;
}

/** The engines CI's two halves run the theme tests in (scripts/ci-plan.mts): every theme test file has one of them. */
const CI_ENGINES = ['webkit', 'chromium'];
/** The engines asked for by MARGIN_TEST_ENGINES; none: every one. A typo throws, never quietly runs nothing. */
function asked(env: string = process.env.MARGIN_TEST_ENGINES ?? ''): string[] {
  const want = env.split(',').map((w) => w.trim().toLowerCase()).filter(Boolean);
  if (want.includes('all')) return [];
  for (const w of want) if (!CI_ENGINES.includes(w)) throw new Error(`MARGIN_TEST_ENGINES: ${w} isn't one of CI's engines (${CI_ENGINES.join(', ')} or all)`);
  return want;
}

/**
 * Which of a test file's engines it runs in: MARGIN_TEST_ENGINES, set by CI (.github/workflows/ci.yml): Chromium on a
 * Linux runner, WebKit on a Mac, so the Mac runners, few for a public repository, carry only what needs Safari's engine
 * on a Mac. Unset, empty or `all`: every engine, as `npm run gate` and every local run have it. A file that runs in one
 * engine only has none left where CI asks for the other: it runs in the other half's job, and says so here.
 */
export function enginesInScope<T extends readonly [string, BrowserType]>(engines: readonly T[], env: string = process.env.MARGIN_TEST_ENGINES ?? ''): T[] {
  const want = asked(env);
  if (!want.length) return [...engines];
  const picked = engines.filter(([, e]) => want.includes(e.name()));
  if (!picked.length) console.log(`not in ${want.join(', ')}: this file's engines are ${engines.map(([, e]) => e.name()).join(', ')}`);
  return picked;
}
