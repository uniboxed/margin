// A page's own frames, waited for from Node (tests/support/wait.ts says the rule): `n` animation frames drawn, each
// requestAnimationFrame calling the next, so whatever the page did is laid out and painted before the test reads it.
import type { Page } from 'playwright';

/** Waits for `n` (default 2) of the page's animation frames, one after another. */
export const frames = (page: Page, n = 2) => page.evaluate((count) => new Promise<void>((resolve) => {
  const next = (left: number) => (left <= 0 ? resolve() : requestAnimationFrame(() => next(left - 1)));
  next(count);
}), n);
