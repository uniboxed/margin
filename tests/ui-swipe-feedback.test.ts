import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSwipeFeedback } from '../app/shared/ui/swipe-feedback.ts';

const alignment = 'haptic.alignment', level = 'haptic.level';
const gesture = (origin = 0, previous = true, next = true) =>
  createSwipeFeedback('enhanced', 240, origin, 0, previous, next, 24)!;

test('short swipes tick while fingers are down, including a single merged move', () => {
  for (const width of [160, 260, 500]) {
    for (const side of [-1, 1]) {
      const move = createSwipeFeedback('enhanced', width, 0, 0, true, true, 24)!;
      assert.equal(move(2 * side, 0, 0), null);
      assert.equal(move(4 * side, .8, 5), level);
      assert.equal(move(11 * side, .8, 15), null);
      assert.equal(move(width / 2 * side, .8, 160), null);
      assert.equal(gesture()(6 * side, 0, 0), level);
    }
  }
});

test('small jitters and a touch on a settling sidebar are quiet', () => {
  const move = gesture();
  for (const x of [0, 1, 3, -2, 1, -3, 0]) assert.equal(move(x, 1, 10), null);
  const caught = gesture(28);
  assert.equal(caught(29, 2, 10), null);
  assert.equal(caught(25, 1, 15), null);
  assert.equal(caught(32, 1, 25), level);
});

test('slow swipes cue early and at halfway, with a quiet zone for small reversals', () => {
  for (const side of [-1, 1]) {
    const move = gesture();
    const steps = [1, 5, 6, 62, 58, 61, 119, 120, 125, 119, 110, 105, 101, 120];
    const ticks = steps.map((x, i) => move(side * x, .25, i * 100));
    assert.deepEqual(ticks, [null, null, alignment, null, null, null, null, level, null, null, null, alignment, null, level]);
  }
});

test('a fast swipe gets one cue even if it ends early or skips a threshold', () => {
  for (const width of [160, 260, 500]) {
    const move = createSwipeFeedback(undefined, width, 0, 0, true, true, 24)!;
    assert.equal(move(5, 0, 0), null);
    assert.equal(move(35, 2, 15), level);
    assert.equal(move(width / 4, 2, 30), null);
    assert.equal(move(width / 2, 1, 120), null);
    assert.equal(move(width, 0, 300), null);
  }
  assert.equal(gesture()(75, 0, 0), level, 'one merged move');
  assert.equal(gesture()(-200, 0, 0), level, 'past both cues at once');
});

test('a burst cannot buzz and a change of direction can still give feedback', () => {
  const move = gesture();
  assert.equal(move(60, .3, 250), alignment);
  assert.equal(move(124, 3, 260), null);
  assert.equal(move(119, 0, 500), null);
  assert.equal(move(-2, .4, 700), alignment);
  assert.equal(move(-60, .3, 1000), alignment);
  assert.equal(move(-135, .4, 1200), level);
});

test('the rubber band uses drawn distance, once per pull on either side', () => {
  for (const side of [-1, 1]) {
    const move = gesture(0, side > 0, side < 0);
    assert.equal(move(side * 23, 5, 0), null);
    assert.equal(move(side * 24, 5, 80), alignment);
    assert.equal(move(side * 20, 0, 160), null);
    assert.equal(move(side * 27, 5, 240), null);
    assert.equal(move(side * 140, 5, 350), null);
  }
});

test('a caught settle never repeats a cue already passed', () => {
  const move = gesture(80);
  assert.equal(move(81, .4, 0), null);
  assert.equal(move(125, .4, 180), level);
  assert.equal(gesture(-130)(-134, 1, 40), null);
  assert.equal(gesture(32, true, false)(33, 1, 40), null);
});

test('Off has no tracker and Subtle preserves the original nearest-space crossings', () => {
  assert.equal(createSwipeFeedback('off', 240, 0, 0, true, true, 24), null);
  const move = createSwipeFeedback('subtle', 240, 0, 0, false, true, 24)!;
  assert.deepEqual([-130, 50, 61, 125, 160, 114, 140].map(x => move(x, 1, 0)),
    [null, null, null, alignment, null, alignment, alignment]);
});
