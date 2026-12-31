// What Margin says where a page or an app should be (app/shared/ui/page-card.ts): for every why the core gives
// (margin-core session/failed.rs), words a person understands and at most one button, whose action does something.
import { ACCESS_PROMISE } from '../app/shared/ui/browsers/needs.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { browserOfBundle, pageCard, paneCard, slowWords, type CardAction } from '../app/shared/ui/page-card.ts';
import { browsersOf } from '../app/shared/ui/platform.ts';

const browsers = browsersOf([
  { id: 'safari', name: 'Safari', engine: 'webkit', tabbed: true, bundle: 'com.apple.Safari' },
  { id: 'chrome', name: 'Chrome', engine: 'chromium', tabbed: false, bundle: 'com.google.Chrome' },
]);
const [safari, chrome] = browsers;
const failed = (why: string | null, browser: typeof safari | null = null, name = 'Notes') => pageCard({ state: 'failed', name, browser, why });

test('every why the core can give has words, for an app and for a page of each kind of browser', () => {
  const rust = readFileSync('app/shared/core/src/session/failed.rs', 'utf8');
  const codes = [...rust.slice(rust.indexOf('pub mod why'), rust.indexOf('fn of_step')).matchAll(/&str = "([a-z]*)"/g)].map((m) => m[1]);
  assert.ok(codes.length >= 15, `the core's codes read: ${codes}`);
  const plain = new Set([failed('').detail]);
  for (const code of codes) {
    for (const browser of [null, safari, chrome]) {
      const c = paneCard('GitHub', browser, code);
      const said = `${code}, ${browser?.id ?? 'an app'}: ${JSON.stringify(c)}`;
      assert.ok(c.label && !/undefined|null|\{/.test(c.label + c.detail + c.button), said);
      assert.equal(!!c.button, !!c.action, `a button that does nothing, or none for what there is to do: ${said}`);
      assert.ok(c.button || code === 'quitting', `nothing to press: ${said}`);
      assert.doesNotMatch(c.label + c.detail, /relay|native messaging|host file|copy of Margin/i, said);
      if (browser && !['', 'outside', 'quitting', 'asking', 'quit', 'closed', 'question', 'accessibility', 'protection'].includes(code)) {
        assert.ok(c.label.includes(browser.name) || c.detail.includes(browser.name), `says which browser: ${said}`);
        assert.ok(!plain.has(c.detail), said);
      }
    }
  }
});

test('the cards: what happened, what to do, and the one button', () => {
  const all = (c: ReturnType<typeof pageCard>) => [c.label, c.button, c.action] as [string, string, CardAction | null];
  assert.deepEqual(all(failed('window')), ['Couldn’t open “Notes”', 'Try Again', 'retry']);
  assert.equal(failed('window').detail, 'It didn’t show a window.');
  assert.equal(failed('ended').detail, 'It quit while it was starting.');
  assert.deepEqual(all(failed(null, null, '')), ['Couldn’t open it', 'Try Again', 'retry']);
  assert.deepEqual(all(failed('accessibility')), ['Margin needs your permission to show your apps and pages.', 'Open System Settings', 'fix']);
  assert.match(failed('protection').detail, /every app/, 'allow Margin to place windows');
  assert.ok(failed('protection').detail.endsWith(ACCESS_PROMISE), 'and what becomes of what it sees');
  assert.deepEqual(all(failed('off', safari, 'Docs')), ['Margin is turned off in Safari.', 'Turn On in Safari…', 'fix']);
  // (Not known to be off, it may be all the same: where that's looked at is said, and one press away.)
  const silent = failed('silent', safari, 'Docs');
  assert.deepEqual(all(silent), ['Couldn’t open “Docs”', 'Try Again', 'retry']);
  assert.match(silent.detail, /turned on in Safari’s Extensions settings/);
  assert.deepEqual([silent.other, silent.why], [{ label: 'Open Safari’s Settings…', action: 'fix' }, 'silent']);
  assert.equal(failed('silent', chrome, 'Docs').other, null, 'no such page to open there');
  assert.deepEqual(all(failed('off', chrome, 'Docs')), ['Margin is turned off in Chrome.', 'Set Up Chrome…', 'setup']);
  assert.deepEqual(all(failed('missing', chrome, 'Docs')), ['Margin isn’t added to Chrome yet.', 'Set Up Chrome…', 'setup']);
  assert.deepEqual(all(failed('quit', chrome, 'Docs')), ['Chrome quit.', 'Open Again', 'retry']);
  assert.deepEqual(all(failed('question', safari, 'Docs')), ['Safari is asking you something.', 'Show Safari', 'retry']);
});

test('open outside Margin: an app is taken in; a browser is asked to quit, what that loses said first, then what it waits for', () => {
  const app = pageCard({ state: 'outside', name: 'Notes' });
  assert.deepEqual([app.label, app.button, app.action], ['Notes is open outside Margin.', 'Open in Margin', 'take']);
  assert.equal(pageCard({ state: 'outside', name: 'Notes', activates: true }).button, 'Show on Desktop', 'where it only comes in front');
  for (const b of browsers) {
    const of = (why: string | null) => pageCard({ state: 'outside', name: b.name, browser: b, why });
    assert.deepEqual([of(null).label, of(null).button, of(null).action, of(null).browser], [`${b.name} is open outside Margin.`, `Quit ${b.name}`, 'quit', b.id]);
    assert.match(of(null).detail, /Text you typed there and unfinished downloads are lost\. Your tabs in Margin stay\.$/);
    assert.deepEqual([of('quitting').label, of('quitting').button], [`Waiting for ${b.name} to quit…`, '']);
    assert.deepEqual([of('asking').button, of('asking').action], [`Show ${b.name}`, 'show']);
  }
});

test('minimized: with its way back, or none', () => {
  assert.deepEqual([pageCard({ state: 'minimized', name: 'Notes', restorable: true }).button, pageCard({ state: 'minimized', name: 'Notes' }).button], ['Show It Here', '']);
});

test('the browser by the icon\'s app; the slow words name it, never always Safari', () => {
  assert.equal(browserOfBundle(browsers, 'com.google.Chrome')?.id, 'chrome');
  assert.equal(browserOfBundle(browsers, 'com.apple.Notes'), null);
  assert.equal(browserOfBundle(undefined, 'com.google.Chrome'), null);
  assert.equal(slowWords(chrome), 'Chrome is taking a while…');
  assert.equal(slowWords(null), 'This page is taking a while…');
});
