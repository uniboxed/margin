// What colors a sky has, from its pixels (48 by 30 of them).
// The colour of the light a sky gives off: its brightest parts, at full strength.
export function lightIn(d) {
  const c = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) { const w = (d[i] * .3 + d[i + 1] * .59 + d[i + 2] * .11) ** 3; for (const j of [0, 1, 2]) c[j] += d[i + j] * w; }
  const m = Math.max(...c) || 1; return `rgb(${c.map(v => 70 + 185 * (v / m) ** 1.5 | 0).join()})`;
}
// Its strongest hue, at a strength a page can wear.
export function colourIn(d) {
  let x = 0, y = 0, all = 0; const bins = Array.from({ length: 24 }, () => 0);
  const lab = (r, g, b) => { [r, g, b] = [r, g, b].map(v => (v /= 255) <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); const l = Math.cbrt(.4122 * r + .5363 * g + .0815 * b), m = Math.cbrt(.2119 * r + .6807 * g + .1074 * b), s = Math.cbrt(.0883 * r + .2817 * g + .63 * b); return [1.978 * l - 2.4286 * m + .4506 * s, .0259 * l + .7828 * m - .8087 * s]; };
  const px = []; for (let i = 0; i < d.length; i += 4) { const [a, b] = lab(d[i], d[i + 1], d[i + 2]), c = Math.hypot(a, b), h = Math.atan2(b, a); px.push([h, c]); bins[((h + Math.PI) / Math.PI * 12 | 0) % 24] += c * c; }
  const top = bins.indexOf(Math.max(...bins)); for (const [h, c] of px) { const k = ((h + Math.PI) / Math.PI * 12 | 0) % 24, near = Math.min((k - top + 24) % 24, (top - k + 24) % 24); if (near < 2) { x += Math.cos(h) * c * c; y += Math.sin(h) * c * c; } all += c; }
  const h = Math.atan2(y, x), c = Math.min(.13, .03 + all / px.length * 4), L = .8, A = Math.cos(h) * c, B = Math.sin(h) * c, l = (L + .3963 * A + .2158 * B) ** 3, m = (L - .1056 * A - .0639 * B) ** 3, s = (L - .0895 * A - 1.2915 * B) ** 3;
  return '#' + [4.0767 * l - 3.3077 * m + .231 * s, -1.2685 * l + 2.6098 * m - .3413 * s, -.0042 * l - .7034 * m + 1.7076 * s].map(v => Math.round(255 * Math.min(1, Math.max(0, v <= .0031 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - .055))).toString(16).padStart(2, '0')).join('');
}
