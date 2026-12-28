// The time in a theme's window (a taskbar's or a panel's clock): `<time m-clock="time">`, empty, and Margin writes it there,
// the way the system writes times (ui/themes/README.md).
// - One timer for the window, however many clocks it draws: once a minute, just as it changes. None while the page isn't
//   shown (a hidden or covered window), nor in a theme with no clock.
// - Read again when the window is shown, and at a drawing that finds the minute over: the Mac was asleep, and no timer
//   ran on.
import type { Rt } from '../runtime.ts';

/** What `m-clock` can show, and how: 10:24, Mon 28 Dec, Monday, Mon, 28. */
export const CLOCKS: Readonly<Record<string, Intl.DateTimeFormatOptions>> = Object.freeze({
  time: { hour: 'numeric', minute: '2-digit' },
  date: { weekday: 'short', day: 'numeric', month: 'short' },
  weekday: { weekday: 'long' },
  'weekday-short': { weekday: 'short' },
  day: { day: 'numeric' },
});
const MINUTE = 60_000;

export function installClock(rt: Rt) {
  const { doc, view } = rt;
  const formats = new Map<string, Intl.DateTimeFormat>();
  let timer: ReturnType<Rt['later']> | undefined, over = 0, drawn = new Set<Element>();

  function stop() { if (timer !== undefined) rt.cancel(timer); timer = undefined; }
  function write(els: readonly Element[], now: number) {
    for (const el of els) {
      const kind = el.getAttribute('m-clock')!;
      let format = formats.get(kind);
      if (!format) formats.set(kind, format = new Intl.DateTimeFormat(undefined, CLOCKS[kind]));
      const text = format.format(now);
      if (el.textContent !== text) el.textContent = text;
    }
  }
  function run() {
    stop();
    if (doc.hidden) return;
    const els = view.marked('m-clock');
    drawn = new Set(els);
    if (!els.length) return;
    const now = Date.now();
    write(els, now);
    over = now - (now % MINUTE) + MINUTE;
    timer = rt.later(run, over - now);
  }
  rt.listen(doc, 'visibilitychange', run);

  return {
    afterRender() {
      if (doc.hidden) return;
      const els = view.marked('m-clock');
      if (els.length !== drawn.size || els.some((el) => !drawn.has(el)) || (els.length > 0 && Date.now() >= over)) run();
    },
    busy: () => false,
    destroy: stop,
  };
}
