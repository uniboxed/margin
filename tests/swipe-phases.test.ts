// ui/behaviors/swipe.ts: the trackpad's phases placed by their own times (Margin.app's), not as they come.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { phaseAt } from '../app/shared/ui/behaviors/swipe.ts';

const said = (...list: [number, string][]) => ({ known: true, fingers: false, momentum: false, said: list.map(([at, phase]) => ({ at, phase })) });

test('phaseAt: a wheel event placed where it happened, its phases told later or not', () => {
  const p = said([100, 'began'], [200, 'ended'], [210, 'momentum'], [400, 'momentumEnd']);
  // (A busy page: the swipe's moves came merged after the lift's message; by their own times, the fingers'.)
  assert.equal(phaseAt(p, 150), 'fingers');
  assert.equal(phaseAt(p, 205), 'lifted');
  assert.equal(phaseAt(p, 300), 'momentum');
  assert.equal(phaseAt(p, 500), 'idle');
  // (The touch's own move, told with it, a little before it: the touch's, never one before it.)
  assert.equal(phaseAt(p, 99), 'fingers');
  // Before anything kept: as the document says now.
  assert.equal(phaseAt(p, 10), 'idle');
  assert.equal(phaseAt({ ...p, fingers: true }, 10), 'fingers');
  // Never told: unknown.
  assert.equal(phaseAt({ known: false, fingers: false, momentum: false, said: [] }, 150), null);
});
