// A spring's progress, as Arc's own motion code and SwiftUI have one: `(response, dampingRatio)`, ω₀ = 2π / response,
// released at rest from 0 toward 1 (docs/ARC-MOTION.md).

/** The spring's progress at `t` seconds (0 to 1, past 1 where it overshoots). */
export function springAt(response: number, damping: number, t: number) {
  if (t <= 0) return 0;
  const w0 = (2 * Math.PI) / response;
  if (damping < 1) {
    const wd = w0 * Math.sqrt(1 - damping * damping);
    return 1 - Math.exp(-damping * w0 * t) * (Math.cos(wd * t) + ((damping * w0) / wd) * Math.sin(wd * t));
  }
  if (damping === 1) return 1 - Math.exp(-w0 * t) * (1 + w0 * t);
  const root = Math.sqrt(damping * damping - 1);
  const s1 = -w0 * (damping - root), s2 = -w0 * (damping + root);
  return 1 - (s2 * Math.exp(s1 * t) - s1 * Math.exp(s2 * t)) / (s2 - s1);
}

/** How long the spring takes to come to rest: its progress within `rest` of 1 from then on (seconds, `cap` at most). */
export function springRest(response: number, damping: number, { rest = 0.001, cap = 3, hz = 240 } = {}) {
  let last = 0;
  for (let i = 0, n = Math.ceil(cap * hz); i <= n; i++) if (Math.abs(1 - springAt(response, damping, i / hz)) >= rest) last = i + 1;
  return Math.min(cap, last / hz);
}
