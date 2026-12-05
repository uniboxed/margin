// The preview card growing out of the clicked link and closing back into it (docs/PEEK-SPLIT.md §2), as Arc's Peek
// does it, measured frame by frame on the real screen (docs/ARC-MOTION.md "The preview card (Arc's Peek)"):
//
// - One progress `p` from 0 (the link) to 1 (the card in its place) on a spring, response 0.245 s, damping 0.87 (Arc's,
//   fitted over 30 frames of three opens to 0.0016 RMS), for the open; the close the same spring the other way.
// - The card scaled uniformly by the link's width over its own (Arc's WindowExpansionAnimator: one scale, from the
//   widths), its centre carried from the link's centre to its own, both on `p`.
// - Its height cropped from the bottom while the link is wider than the card is (the shown part `lerp(link height /
//   first scale, card height, p)` in the card's own units, never more than the card): the card's top, its bar, always
//   shown, its first frame the link's own box.
// - Its opacity `1 - (1 - p)³` (Arc's page crossfading in over the link's picture), so it comes out of the link; the
//   close is gone once `p` is back to 0.1 (Arc's last frame of it).
//
// Played as one Web Animation of sampled keyframes (`transform` with `transform-origin: 0 0`, `opacity`, and the crop
// as a `clip-path` that keeps the card's rounded bottom corners and its shadow on the other sides), so the theme's own
// card box is what moves: nothing of the theme is redrawn but the crop.
import { springAt, springRest } from './spring.ts';

/** Arc's Peek spring (measured): its response and damping ratio. */
export const CARD_SPRING = { response: 0.245, damping: 0.87 } as const;
/** The close is over (the card gone) once it's this close to the link (Arc's last frame of it, measured). */
export const CARD_GONE_AT = 0.1;
/** The open is near enough its place for the card's window to come under it once it's within this of it for good
 *  (0.2%: a point or two on a card; the spring's overshoot after that is the card a little bigger, still over it). */
export const CARD_NEAR = 0.002;
/** Keyframes per second: a frame on a 120 Hz display. */
const HZ = 120;
/** Room kept outside the card's top and sides by the crop (its shadow, a theme's offset shadow). */
const SHADOW_ROOM = 200;

export type Box = { x: number, y: number, width: number, height: number };

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const finiteBox = (b: Box | null | undefined): b is Box => !!b && [b.x, b.y, b.width, b.height].every((v) => typeof v === 'number' && Number.isFinite(v));

/** The card at progress `p` (0: the link, 1: its place): its scale, the top left it's drawn at, how much of its height
 *  (its own units) is cropped from its bottom, and its opacity. */
export function cardAt(link: Box, card: Box, p: number) {
  const s0 = Math.min(1, Math.max(0.01, link.width / card.width));
  const s = lerp(s0, 1, p);
  const shown = Math.min(card.height, Math.max(0, lerp(link.height / s0, card.height, p)));
  const cx = lerp(link.x + link.width / 2, card.x + card.width / 2, p);
  const cy = lerp(link.y + link.height / 2, card.y + card.height / 2, p);
  const open = Math.min(1, Math.max(0, p));
  return { scale: s, x: cx - (s * card.width) / 2, y: cy - (s * shown) / 2, cut: card.height - shown, opacity: 1 - (1 - open) ** 3 };
}

/** The crop as a `clip-path` in the card's own box: its top and sides open by SHADOW_ROOM, its bottom at `shown`
 *  with the card's corners rounded there. */
function crop(width: number, shown: number, radius: number) {
  const r = Math.max(0, Math.min(radius, shown / 2, width / 2));
  const n = (v: number) => Math.round(v * 100) / 100;
  const e = SHADOW_ROOM;
  return `path("M ${-e} ${-e} H ${n(width + e)} V ${n(shown - r)} H ${n(width)} A ${n(r)} ${n(r)} 0 0 1 ${n(width - r)} ${n(shown)} H ${n(r)} A ${n(r)} ${n(r)} 0 0 1 0 ${n(shown - r)} H ${-e} Z")`;
}

/**
 * The keyframes of the card's open (`nearMs`: how far into it the card is near enough its place for its window to come
 * under it, CARD_NEAR) (`close` false: from the link to its place) or close (back into the link, from
 * progress `from`: 1 at rest, less when it closes on its way out), sampled at HZ, and how long they last (ms). `card`
 * is the card's laid out box (no transform), `link` the link's, both in the same coordinates; `radius` the card's
 * corner. Null when the boxes aren't boxes.
 */
export function cardKeyframes(link: Box, card: Box, { close = false, from = 1, radius = 0, spring = CARD_SPRING }: { close?: boolean, from?: number, radius?: number, spring?: { response: number, damping: number } } = {}) {
  if (!finiteBox(link) || !finiteBox(card) || !(card.width >= 1 && card.height >= 1) || !(link.width >= 0 && link.height >= 0)) return null;
  const { response, damping } = spring;
  // (Open: the spring's progress until it rests. Close: from `from` toward 0 on the same spring, over once it's back
  // to CARD_GONE_AT.)
  const progress = (t: number) => (close ? from * (1 - springAt(response, damping, t)) : springAt(response, damping, t));
  let seconds = springRest(response, damping);
  if (close) {
    seconds = 0;
    while (seconds < 3 && progress(seconds) > CARD_GONE_AT) seconds += 1 / HZ;
  }
  const steps = Math.max(1, Math.round(seconds * HZ));
  // (The open's moment from which it stays within CARD_NEAR of its place, never short of it by more.)
  let near = 0;
  if (!close) for (let i = 0; i <= steps; i++) if (progress(i / HZ) < 1 - CARD_NEAR) near = i + 1;
  // (Cropped most at the link: no crop there, none on the way.)
  const cropped = cardAt(link, card, 0).cut > 0.5;
  const n = (v: number) => Math.round(v * 1000) / 1000;
  const frames: Keyframe[] = [];
  for (let i = 0; i <= steps; i++) {
    const p = !close && i === steps ? 1 : progress(i / HZ);
    const at = cardAt(link, card, p);
    const f: Keyframe = {
      offset: i / steps,
      transformOrigin: '0 0',
      transform: `translate(${n(at.x - card.x)}px, ${n(at.y - card.y)}px) scale(${n(at.scale)})`,
      opacity: n(at.opacity),
    };
    if (cropped) f.clipPath = crop(card.width, card.height - at.cut, radius);
    frames.push(f);
  }
  const ms = Math.round((steps / HZ) * 1000);
  return { frames, ms, nearMs: close ? ms : Math.min(ms, Math.round((near / HZ) * 1000)) };
}

/** The open's progress `ms` into it (where a close that interrupts it starts from). */
export function openProgress(ms: number, spring = CARD_SPRING) {
  return Math.min(1, Math.max(0, springAt(spring.response, spring.damping, ms / 1000)));
}
