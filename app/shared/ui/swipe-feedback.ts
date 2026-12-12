import { DEFAULTS } from '../../../extension/shared/space-swipe.ts';

export const SWIPE_FEEDBACK = { off: 'Off', subtle: 'Subtle', enhanced: 'Enhanced' } as const;
export function swipeFeedbackSetting(value: unknown): keyof typeof SWIPE_FEEDBACK {
  return value === 'off' || value === 'subtle' ? value : 'enhanced';
}

type Tick = 'haptic.alignment' | 'haptic.level';
type Move = (position: number, speed: number, time: number) => Tick | null;

// One tracker for a finger gesture. Position is the signed displacement on
// screen, speed is the finger speed in px/ms from the existing wheel samples.
// A caught spring starts where it was held, with no replay of earlier cues.
export function createSwipeFeedback(setting: unknown, width: number, origin: number, started: number,
  previous: boolean, next: boolean, edgeDistance: number): Move | null {
  const mode = swipeFeedbackSetting(setting);
  if (mode === 'off') return null;
  const available = (x: number) => x > 0 ? next : previous;
  const nearest = (x: number) => available(x) ? Math.round(x / width) : 0;
  let selected = nearest(origin);
  if (mode === 'subtle') return position => {
    const near = nearest(position);
    if (near === selected) return null;
    selected = near;
    return 'haptic.alignment';
  };

  const quarter = width * .25;
  const flickDistance = Math.min(32, quarter);
  let side = Math.sign(origin);
  let previewed = Math.abs(origin) >= quarter;
  let confirmed = available(origin) ? selected !== 0 : Math.abs(origin) >= edgeDistance;
  let lastTick = -Infinity;
  return (position, speed, time) => {
    const distance = Math.abs(position);
    const direction = Math.sign(position);
    let tick: Tick | null = null;
    if (direction !== side) {
      if (selected) tick = 'haptic.alignment';
      selected = 0;
      previewed = confirmed = false;
      side = direction;
    }
    if (!available(position)) {
      // Use the rubber band's visible distance, including the new-space pull.
      if (distance >= edgeDistance && !confirmed) {
        confirmed = true;
        tick = 'haptic.alignment';
      }
    } else if (selected) {
      // Travel back a little past the boundary before rearming it.
      if (distance <= width * .44) {
        selected = 0;
        confirmed = false;
        tick = 'haptic.alignment';
      }
    } else if (distance >= width * .5) {
      selected = direction;
      if (!confirmed) tick = 'haptic.level';
      confirmed = previewed = true;
    } else if (!previewed && distance >= flickDistance && distance > Math.abs(origin)
        && (Math.abs(speed) >= DEFAULTS.FLICK_SPEED || (distance >= quarter && time - started < 90))) {
      // A short flick may finish before halfway. Confirm it while the fingers
      // are still down and consume the later crossings for this direction.
      confirmed = previewed = true;
      tick = 'haptic.level';
    } else if (!previewed && distance >= quarter) {
      previewed = true;
      tick = 'haptic.alignment';
    }
    // Bursts of coalesced events must not produce a buzz or delayed ticks.
    if (!tick || time - lastTick < 70) return null;
    lastTick = time;
    return tick;
  };
}
