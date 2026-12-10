// The space transitions (Settings › Appearance, ui/space-transitions.ts): the setting read, each switch's pick (shuffle
// one of the app's effects, never the same twice running), every one named.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pickTransition, transitionSetting, usesEffects, COVER_EFFECTS, SPACE_TRANSITIONS, TRANSITION_NAMES, TRANSITION_SETTINGS } from '../app/shared/ui/space-transitions.ts';

test('the setting: one Margin knows, the circle for none or another', () => {
  for (const t of TRANSITION_SETTINGS) assert.equal(transitionSetting(t), t);
  for (const odd of [undefined, null, '', 'Circle', 'fire', 3, {}, '__proto__']) assert.equal(transitionSetting(odd), 'circle', String(odd));
  // (Removed 2026-12-10: one saved before is the circle.)
  for (const gone of ['melt', 'genie', 'curl', 'pixels']) assert.equal(transitionSetting(gone), 'circle', gone);
  assert.deepEqual([...TRANSITION_SETTINGS], ['circle', 'fade', 'off', 'snap', 'cloth', 'shatter', 'burn', 'ripple', 'shuffle']);
  assert.equal(TRANSITION_NAMES.fade, 'Ease-in/out (a fade)');
  assert.equal(TRANSITION_NAMES.off, 'Off');
});

test('the effects\' shaders made ahead only for an effect or shuffle', () => {
  for (const t of ['circle', 'fade', 'off', undefined, 'melt']) assert.equal(usesEffects(t), false, String(t));
  for (const t of ['snap', 'cloth', 'shatter', 'burn', 'ripple', 'shuffle']) assert.equal(usesEffects(t), true, t);
});

test('the one chosen is the one played; shuffle one of the effects, never the one before', () => {
  for (const t of SPACE_TRANSITIONS) assert.equal(pickTransition(t, 'snap', () => 0.5), t);
  assert.equal(pickTransition(undefined), 'circle');
  const seen = new Set<string>();
  let last: string | null = null;
  for (let i = 0; i < 400; i++) {
    const t = pickTransition('shuffle', last, () => ((i * 7919) % 1000) / 1000);
    assert.ok(COVER_EFFECTS.includes(t), `an effect, never the circle, the fade or off: ${t}`);
    assert.notEqual(t, last, `not ${last} twice running`);
    seen.add(t);
    last = t;
  }
  assert.equal(seen.size, COVER_EFFECTS.length, `every effect comes up: ${[...seen]}`);
  // (A random source at its ends, or broken: still one of them.)
  for (const r of [0, 0.999999, 1, -1, NaN]) assert.ok(COVER_EFFECTS.includes(pickTransition('shuffle', null, () => r)), String(r));
});

test('every one has its name', () => {
  for (const t of TRANSITION_SETTINGS) assert.ok(TRANSITION_NAMES[t]?.length > 2, t);
});
