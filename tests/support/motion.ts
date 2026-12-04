// Motion checks, apart from the behaviour checks (TESTING.md, "Motion and behaviour").
//
// THE RULE: a slow frame (a loaded machine) never fails a behaviour test. What judges motion or timing (frame pacing, a
// slide's duration or frame count, "still mid-slide when read", per-frame movement, a wall-clock budget) goes in a
// `motion(t, name, fn)` check beside the behaviour test, which keeps only outcomes (the end state, classes, what's
// shown, declared timings read from styles or getTiming: not real time).
//
// MARGIN_MOTION says what a motion check's failure does: `judge` fails (the default with CI unset: a person's Mac,
// npm run gate, npm run test:quick; CI's nightly run on our own Mac), `log` prints it, `motion (logged, not judged):
// <name>: <message>`, as the test's diagnostic (and in the job's summary under GitHub Actions) and passes (the default
// under CI). The Swift checks follow the same rule (tools/app-tests/e2e.swift, app/platforms/macos/shell/tests/tests.swift).
import { appendFileSync } from 'node:fs';
import type { TestContext } from 'node:test';

export type MotionMode = 'judge' | 'log';

/** MARGIN_MOTION from `env`: `judge` or `log`; unset (or empty), `judge` unless CI is set (then `log`). Anything else
 * throws: a typo never quietly stops judging. */
export function motionMode(env: Record<string, string | undefined> = process.env): MotionMode {
  const value = env.MARGIN_MOTION ?? '';
  if (value === 'judge' || value === 'log') return value;
  if (value !== '') throw new Error(`MARGIN_MOTION=${value}: judge or log`);
  return ['', '0', 'false'].includes(env.CI ?? '') ? 'judge' : 'log';
}

/** This run's mode (read once, at load). */
export const MOTION: MotionMode = motionMode();

/** The line a motion check's failure logs, under `log`. */
export const motionLine = (name: string, error: unknown) =>
  `motion (logged, not judged): ${name}: ${(error instanceof Error ? error.message : String(error)).replace(/\s+/g, ' ').trim()}`;

type Context = Pick<TestContext, 'test'>;

/** Runs `fn` as a subtest of `t` named `motion: <name>`. Under `judge` its failure fails it; under `log` the failure is
 * logged (the subtest's diagnostic, and GITHUB_STEP_SUMMARY's file when set) and it passes. `mode`: for its own tests. */
export async function motion(t: Context, name: string, fn: (t: TestContext) => unknown, mode: MotionMode = MOTION): Promise<void> {
  await t.test(`motion: ${name}`, async (sub: TestContext) => {
    if (mode === 'judge') {
      await fn(sub);
      return;
    }
    try {
      await fn(sub);
    } catch (error) {
      const line = motionLine(name, error);
      sub.diagnostic(line);
      const summary = process.env.GITHUB_STEP_SUMMARY;
      if (summary) {
        try {
          appendFileSync(summary, `${line}\n`);
        } catch { /* the summary is a courtesy: the diagnostic has the line */ }
      }
    }
  });
}
