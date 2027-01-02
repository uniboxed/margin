import { DEFAULTS } from '../../../extension/shared/space-swipe.ts';

export const SWIPE_FEEDBACK = { off: 'Off', subtle: 'Subtle', enhanced: 'Enhanced' } as const;
export function swipeFeedbackSetting(value: unknown): keyof typeof SWIPE_FEEDBACK {
  return value === 'off' || value === 'enhanced' ? value : 'subtle';
}

type Tick = 'haptic.alignment' | 'haptic.level';
type Move = (position: number, speed: number, time: number) => Tick | null;

// One tracker for a finger gesture. Position is the signed displacement on
// screen, speed is finger travel in px/ms, signed in the same direction.
// A caught spring starts where it was held, with no replay of earlier cues.
export function createSwipeFeedback(setting: unknown, width: number, origin: number, started: number,
  previous: boolean, next: boolean, edgeDistance: number): Move | null {
  const mode = swipeFeedbackSetting(setting);
  if (mode === 'off') return null;
  const available = (x: number) => x > 0 ? next : previous;
  const crossing = mode === 'subtle' ? 'haptic.alignment' : 'haptic.level';
  const halfway = width / 2;
  let side = Math.sign(origin);
  let crossed = available(origin) && Math.abs(origin) >= halfway;
  let cued = crossed || (!available(origin) && Math.abs(origin) >= edgeDistance);
  let lastTick = -Infinity;
  return (position, speed, time) => {
    const distance = Math.abs(position);
    const direction = Math.sign(position);
    let tick: Tick | null = null;
    if (direction !== side) {
      if (crossed) tick = 'haptic.alignment';
      crossed = cued = false;
      side = direction;
    }
    if (!available(position)) {
      // Use the rubber band's visible distance, including the new-space pull.
      if (distance >= edgeDistance && !cued) {
        cued = true;
        tick = 'haptic.alignment';
      }
    } else if (crossed) {
      // Travel back a little past the boundary before rearming it.
      if (distance <= width * .44) {
        crossed = cued = false;
        tick = 'haptic.alignment';
      }
    } else if (distance >= halfway) {
      crossed = true;
      if (!cued) tick = crossing;
      cued = true;
    } else if (!cued && time - started <= 90 && direction * speed >= DEFAULTS.FLICK_SPEED) {
      // Only an outward flick at the start can preempt the halfway tick.
      // Exclude the spring's offset and tiny, noisy movements. A single
      // wheel event has no measured speed and cannot establish a flick.
      const travel = distance - Math.max(0, direction * origin);
      if (travel >= 6) {
        cued = true;
        tick = crossing;
      }
    }
    // Bursts of coalesced events must not produce a buzz or delayed ticks.
    if (!tick || time - lastTick < 70) return null;
    lastTick = time;
    return tick;
  };
}
