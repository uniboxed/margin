// What chrome-build.test.ts keeps of the old overlay e2e harness (removed 2026-12-02): the search engines' addresses
// it answers locally, the window's size, and its pictures for a person to look at, never compared: under
// $MARGIN_E2E_SHOTS/<file>-<test>/ (default $TMPDIR/margin-e2e-shots; never in the repo).
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Page } from 'playwright';

// Addresses of search engines the copy may go to (Safari's default, the learned ones).
export const ENGINES = /^https?:\/\/([a-z0-9-]+\.)*(google|bing|duckduckgo|yahoo|ecosia|startpage|baidu|yandex|kagi)\.[a-z.]+\//i;
export const SIZE = { width: 1440, height: 900 };

export const SHOTS = process.env.MARGIN_E2E_SHOTS || join(tmpdir(), 'margin-e2e-shots');

const slug = (s: unknown) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 48);

/** The test a picture is for: node:test's context (its name), or a string. */
export type ShotTest = string | { name?: string } | null | undefined;

/** A picture of `page` as <label>-page.png, in the file's (`file`) folder for the test `t`. */
export async function shoot(file: string, t: ShotTest, label: string, page: Page) {
  const dir = join(SHOTS, `${slug(file)}-${slug(typeof t === 'string' ? t : t?.name ?? 'test')}`);
  mkdirSync(dir, { recursive: true });
  const png = await page.screenshot({ timeout: 5000 }).catch(() => null);
  if (png) writeFileSync(join(dir, `${slug(label)}-page.png`), png);
  return { dir, page: !!png };
}
