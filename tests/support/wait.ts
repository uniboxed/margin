// The tests' one way to wait (TESTING.md, "Waiting").
//
// THE RULE: wait on a condition (`until`, `untilOr`, `eventually`) or on an event, never for a fixed time and then
// act. Real time passes only through `elapse(ms, why)`: a timer under test (its limits are fixed, so never scaled), a
// fake's own latency, or a deliberate "nothing happens within N ms" check, each saying why. Every timeout of a wait for
// what does come is scaled for slow machines: `scaled(ms)`, ms × MARGIN_E2E_SLOW (CI's GitHub-hosted runners: 3; a
// real Mac: 1). tests/wait-rule.test.ts keeps it: no test file defines its own sleep, until or eventually.
//
// Pure TypeScript with no Playwright: unit tests, the theme and the e2e tests all use it (a page's own waits, inside
// page.evaluate, can't: tests/support/frames.ts waits for a page's frames).

/** How much longer a wait for what does come may run: MARGIN_E2E_SLOW (at least 1). Read once, at load. */
export const SLOW = Math.max(1, Number(process.env.MARGIN_E2E_SLOW) || 1);

/** A wait's timeout for this machine: `ms` × SLOW. */
export const scaled = (ms: number) => ms * SLOW;

export type UntilOptions = {
  /** The cap in ms before scaling (default 5000); the wait gives up after `scaled(timeout)`. */
  timeout?: number;
  /** Time between checks, in ms (default 20; never scaled). */
  interval?: number;
  /** What is waited for, said when it times out. */
  what?: string;
};

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
type Truthy<T> = Exclude<T, false | 0 | '' | null | undefined>;

/** Checks `check` until it gives something truthy, which it resolves with: at once, then every `interval` ms, one
 * last time once the scaled timeout has passed. If it never does, it throws an Error naming `what` and the scaled
 * timeout. (A check that throws ends the wait with that error: `eventually` is the one for assertions.) */
export async function until<T>(check: () => T | Promise<T>, { timeout = 5000, interval = 20, what = 'a condition' }: UntilOptions = {}): Promise<Truthy<T>> {
  const ms = scaled(timeout);
  const found = await poll(check, ms, interval);
  if (found.ok) return found.value as Truthy<T>;
  throw new Error(`waited ${ms} ms (${timeout} ms × MARGIN_E2E_SLOW ${SLOW}) for ${what}`);
}

/** `until`, giving false on timeout instead of throwing: only for a call site that goes on (or asserts the result
 * itself) when the condition never came. */
export async function untilOr<T>(check: () => T | Promise<T>, { timeout = 5000, interval = 20 }: Omit<UntilOptions, 'what'> = {}): Promise<Truthy<T> | false> {
  const found = await poll(check, scaled(timeout), interval);
  return found.ok ? found.value as Truthy<T> : false;
}

async function poll<T>(check: () => T | Promise<T>, ms: number, interval: number): Promise<{ ok: true, value: T } | { ok: false }> {
  const end = Date.now() + ms;
  for (;;) {
    const value = await check();
    if (value) return { ok: true, value };
    if (Date.now() >= end) return { ok: false };
    await pause(interval);
  }
}

/** Runs `assertion` (which throws while it doesn't hold) until it passes, resolving with what it returns: at once,
 * then every `interval` ms (default 30). After the scaled timeout (default 3000 ms) the last error is thrown again. */
export async function eventually<T>(assertion: () => T | Promise<T>, { timeout = 3000, interval = 30 }: { timeout?: number, interval?: number } = {}): Promise<T> {
  const end = Date.now() + scaled(timeout);
  for (;;) {
    try {
      return await assertion();
    } catch (error) {
      if (Date.now() > end) throw error;
    }
    await pause(interval);
  }
}

/** Real time passing on purpose, NOT scaled: a timer under test, a fake's own latency, or a deliberate "nothing
 * happens within `ms`" check. `why` says which (it documents the wait; never empty). */
export function elapse(ms: number, why: string): Promise<void> {
  if (!why.trim()) throw new Error('elapse: say why real time has to pass');
  return pause(ms);
}

/** Yields to the event loop once: what's queued runs (promise jobs, then due timers: a setTimeout of 0). */
export const tick = () => pause(0);
