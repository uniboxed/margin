import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSwipeFeedback } from '../app/shared/ui/swipe-feedback.ts';

const alignment = 'haptic.alignment', level = 'haptic.level';
const patterns = { enhanced: level, subtle: alignment };

for (const [mode, tick] of Object.entries(patterns)) {
  const gesture = (origin = 0, previous = true, next = true, width = 240) =>
    createSwipeFeedback(mode, width, origin, 0, previous, next, 24)!;

  test(mode + ' waits for halfway in either direction on a steady swipe', () => {
    for (const width of [160, 261, 500]) {
      for (const side of [-1, 1]) {
        const move = gesture(0, true, true, width);
        assert.equal(move(6 * side, 0, 0), null, 'one sample cannot establish speed');
        assert.equal(move(10 * side, .4 * side, 20), null);
        assert.equal(move((width / 2 - 1) * side, .4 * side, 600), null);
        assert.equal(move(width / 2 * side, .4 * side, 605), tick);
        assert.equal(move(width * side, .4 * side, 1200), null);
      }
    }
  });

  test(mode + ' gives a short flick its single tick before lift, even if it continues', () => {
    for (const side of [-1, 1]) {
      const move = gesture();
      assert.equal(move(2 * side, 0, 0), null);
      assert.equal(move(6 * side, 1 * side, 8), tick);
      assert.equal(move(25 * side, 2 * side, 27), null);
      assert.equal(move(120 * side, .4 * side, 400), null);
      assert.equal(move(160 * side, 0, 800), null);
      assert.equal(gesture()(135 * side, 0, 0), tick, 'one event past halfway');
    }
  });

  test(mode + ' ignores jitter, inward motion, and a late burst during a drag', () => {
    const move = gesture();
    for (const x of [0, 1, 3, -2, 1, -3, 0]) assert.equal(move(x, Math.sign(x), 10), null);
    assert.equal(move(12, .4, 70), null);
    assert.equal(move(8, -1, 78), null);
    assert.equal(move(50, 2, 120), null);
    assert.equal(move(126, 2, 196), tick);
  });

  test(mode + ' rearms after a deliberate reversal and filters rapid crossings', () => {
    const move = gesture();
    const steps = [119, 120, 125, 119, 110, 105, 101, 120, -2, -135];
    assert.deepEqual(steps.map((x, i) => move(x, .25, i * 100)),
      [null, tick, null, null, null, alignment, null, tick, alignment, tick]);
    assert.equal(move(-100, 1, 930), null);
    assert.equal(move(-135, -1, 960), null);
    assert.equal(move(-140, 0, 1100), null);
  });

  test(mode + ' uses only fresh travel when catching a spring', () => {
    const move = gesture(28);
    assert.equal(move(29, 2, 10), null);
    assert.equal(move(25, -1, 15), null);
    assert.equal(move(34, 1, 33), tick);
    assert.equal(gesture(-130)(-134, -1, 40), null);
    assert.equal(gesture(32, true, false)(33, 1, 40), null);
  });

  test(mode + ' gives a single light edge cue on either side', () => {
    for (const side of [-1, 1]) {
      const move = gesture(0, side > 0, side < 0);
      assert.equal(move(side * 23, side * 5, 0), null);
      assert.equal(move(side * 24, side * 5, 80), alignment);
      assert.equal(move(side * 20, 0, 160), null);
      assert.equal(move(side * 27, side * 5, 240), null);
      assert.equal(move(side * 140, side * 5, 350), null);
    }
  });
}

test('Off has no tracker and the default is Subtle', () => {
  assert.equal(createSwipeFeedback('off', 240, 0, 0, true, true, 24), null);
  assert.equal(createSwipeFeedback(undefined, 240, 0, 0, true, true, 24)!(120, .3, 500), alignment);
});
