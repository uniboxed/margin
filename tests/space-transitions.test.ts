// The space transitions (Settings › Appearance, ui/space-transitions.ts): the setting read, each switch's pick (shuffle
// never the circle, never the same twice running), every one named.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickTransition, transitionSetting, SPACE_TRANSITIONS, TRANSITION_NAMES, TRANSITION_SETTINGS } from '../app/shared/ui/space-transitions.ts';

test('the setting: one Margin knows, the circle for none or another', () => {
  for (const t of TRANSITION_SETTINGS) assert.equal(transitionSetting(t), t);
  for (const odd of [undefined, null, '', 'Circle', 'fire', 3, {}, '__proto__']) assert.equal(transitionSetting(odd), 'circle', String(odd));
});

test('the one chosen is the one played; shuffle any but the circle and the one before', () => {
  for (const t of SPACE_TRANSITIONS) assert.equal(pickTransition(t, 'snap', () => 0.5), t);
  assert.equal(pickTransition(undefined), 'circle');
  const seen = new Set<string>();
  let last: string | null = null;
  for (let i = 0; i < 400; i++) {
    const t = pickTransition('shuffle', last, () => ((i * 7919) % 1000) / 1000);
    assert.notEqual(t, 'circle');
    assert.notEqual(t, last, `not ${last} twice running`);
    seen.add(t);
    last = t;
  }
  assert.equal(seen.size, SPACE_TRANSITIONS.length - 1, `every effect comes up: ${[...seen]}`);
  // (A random source at its ends, or broken: still one of them.)
  for (const r of [0, 0.999999, 1, -1, NaN]) assert.ok(SPACE_TRANSITIONS.includes(pickTransition('shuffle', null, () => r)), String(r));
});

test('every one has its name', () => {
  for (const t of TRANSITION_SETTINGS) assert.ok(TRANSITION_NAMES[t]?.length > 2, t);
});
