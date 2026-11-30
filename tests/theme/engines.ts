// Playwright's browsers where this machine has them (CLAUDE.md: never `playwright install`). On Windows a browser not
// installed skips its tests, saying so, as the symbolic-link cases do; anywhere else a missing browser fails, as before.
import { existsSync } from 'node:fs';
import type { BrowserType } from 'playwright';

export function absent(engine: BrowserType): string | false {
  if (process.platform !== 'win32' || existsSync(engine.executablePath())) return false;
  return `no Playwright ${engine.name()} on this PC (CLAUDE.md: never playwright install): not run`;
}