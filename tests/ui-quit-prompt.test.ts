// Margin's quit prompt's page (app/shared/ui/quit-prompt.ts): its keys, its message to the app, and its build into
// dist/app (beside the overlay's page). The choices' meaning is margin-core's (session/quit.rs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keyChoice, choiceMessage, sizeMessage, QUESTION } from '../app/shared/ui/quit-prompt.ts';
import { APP_FILES } from '../scripts/build.ts';

test('Enter quits, Escape cancels, nothing else does anything', () => {
  assert.equal(keyChoice('Enter'), 'quit');
  assert.equal(keyChoice('Escape'), 'cancel');
  for (const key of ['a', ' ', 'Tab', 'q', 'F4', '']) assert.equal(keyChoice(key), null, key);
});

test('a choice told to the app by its word, the page never saying "left" (the window does)', () => {
  assert.deepEqual(choiceMessage('quit'), { op: 'quitChoice', choice: 'quit' });
  assert.deepEqual(choiceMessage('always'), { op: 'quitChoice', choice: 'always' });
  assert.deepEqual(choiceMessage('cancel'), { op: 'quitChoice', choice: 'cancel' });
});

test('the question as the Mac asks it, and the page built with the app', () => {
  assert.equal(QUESTION, 'Are you sure you want to quit Margin?');
  assert.ok(APP_FILES.includes('quit-prompt.html') && APP_FILES.includes('quit-prompt.js'));
});

test('its height told to the app, in whole CSS pixels up, so its window fits the card', () => {
  assert.deepEqual(sizeMessage(171.2), { op: 'size', height: 172 });
  assert.deepEqual(sizeMessage(206), { op: 'size', height: 206 });
});
