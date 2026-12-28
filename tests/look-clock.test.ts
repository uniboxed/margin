// A theme's clock (`<time m-clock>`, ui/behaviors/clock.ts): one timer for the window, once a minute as it changes; none while
// the page isn't shown or in a theme with no clock.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CLOCKS, installClock } from '../app/shared/ui/behaviors/clock.ts';
import type { Rt } from '../app/shared/ui/runtime.ts';

const MINUTE = 60_000;
// A window with these clocks, its time and its timers in the test's hands.
function made(t: { mock: { method: typeof import('node:test').mock.method }, after: (f: () => void) => void }, kinds: string[], at: number) {
  let now = at, on: () => void = () => {};
  const timers = new Map<number, { fn: () => void, due: number }>();
  let id = 0, writes = 0;
  const clock = (kind: string) => { let text = ''; return { getAttribute: () => kind, get textContent() { return text; }, set textContent(v: string) { text = v; writes++; } }; };
  const els = kinds.map(clock), doc = { hidden: false };
  t.mock.method(Date, 'now', () => now);
  const rt = {
    doc, view: { marked: () => [...els] }, listen: (_: unknown, __: string, fn: () => void) => { on = fn; },
    later: (fn: () => void, ms: number) => { timers.set(++id, { fn, due: now + ms }); return id; }, cancel: (i: number) => { timers.delete(i); },
  };
  const clocks = installClock(rt as unknown as Rt);
  return {
    clocks, els, timers, clock, writes: () => writes,
    pass(ms: number) { now += ms; for (const [i, x] of [...timers]) if (x.due <= now) { timers.delete(i); x.fn(); } },
    asleep(ms: number) { now += ms; for (const x of timers.values()) x.due += ms; },
    show(shown: boolean) { doc.hidden = !shown; on(); },
  };
}
const says = (kind: string, at: number) => new Intl.DateTimeFormat(undefined, CLOCKS[kind]).format(at);
const START = new Date(2026, 11, 28, 10, 24, 37, 250).getTime();

test('each kind of clock, written the way the system writes it, once a minute as the minute changes', (t) => {
  const w = made(t, Object.keys(CLOCKS), START);
  w.clocks.afterRender();
  assert.deepEqual(w.els.map((e) => e.textContent), Object.keys(CLOCKS).map((k) => says(k, START)));
  assert.equal(w.timers.size, 1, 'one timer for all of them');
  assert.equal([...w.timers.values()][0].due % MINUTE, 0, 'just as the minute changes');
  const first = w.writes();
  w.pass(20_000);
  w.clocks.afterRender();
  assert.deepEqual([w.writes(), w.timers.size], [first, 1], 'nothing in between, whatever is drawn');
  w.pass(2_750);
  assert.equal(w.els[0].textContent, says('time', START + 22_750));
  assert.notEqual(w.els[0].textContent, says('time', START));
  assert.deepEqual([w.writes(), w.timers.size], [first + 1, 1], 'only what changed is written');
  w.pass(14 * 60 * MINUTE);
  assert.deepEqual(w.els.map((e) => e.textContent), Object.keys(CLOCKS).map((k) => says(k, START + 22_750 + 14 * 60 * MINUTE)), 'the next day');
});

test('no timer with no clock, while the page is not shown, or once the theme is gone', (t) => {
  const none = made(t, [], START);
  none.clocks.afterRender();
  assert.equal(none.timers.size, 0);
  const w = made(t, ['time'], START);
  w.clocks.afterRender();
  w.show(false);
  assert.equal(w.timers.size, 0, 'hidden');
  w.pass(5 * MINUTE);
  w.clocks.afterRender();
  assert.deepEqual([w.timers.size, w.els[0].textContent], [0, says('time', START)], 'nothing read nor written behind another window');
  w.show(true);
  assert.deepEqual([w.timers.size, w.els[0].textContent], [1, says('time', START + 5 * MINUTE)], 'right at once when it is shown');
  w.clocks.destroy();
  assert.equal(w.timers.size, 0);
});

test('right again at the next drawing after a sleep, and when a clock comes or goes', (t) => {
  const w = made(t, ['time'], START);
  w.clocks.afterRender();
  w.asleep(90 * MINUTE);
  assert.equal(w.els[0].textContent, says('time', START));
  w.clocks.afterRender();
  assert.deepEqual([w.els[0].textContent, w.timers.size], [says('time', START + 90 * MINUTE), 1]);
  w.els[0] = w.clock('day');
  w.clocks.afterRender();
  assert.equal(w.els[0].textContent, says('day', START + 90 * MINUTE), 'another in its place');
  w.els.length = 0;
  w.clocks.afterRender();
  assert.equal(w.timers.size, 0);
});
