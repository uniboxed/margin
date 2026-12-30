// The background mini player (M2.4) in all five built-in themes, in real engines (Playwright's WebKit and Chromium,
// headless, every network request refused), drawn from Margin.app's `media` push as the overlay sets it
// (app/shared/host/overlay.ts: ui.media, the sources by the UI's numbers): shown for a tab playing in the
// background, with its title, artist and artwork, its buttons; never for the tab in front; paused, still there; no
// sources: gone. A real press on Play/Pause sends `mediaControl` for that tab, Mute `muteTab`, its title `activateTab`.
// `npm run test:theme`.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeForPage, themesInScope, ARCADIA, EXAMPLE } from './package.ts';
import { arcadiaBuilt } from '../../app/shared/ui/themes/packages.ts';
import type { Harness } from './harness.ts';

declare const T: Harness;

const ENGINES = enginesInScope([['webkit', webkit], ['chromium', chromium]] as const);
const THEMES = [['arcadia', ARCADIA], ['my-theme', EXAMPLE]] as const;
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const script = harnessScript();

/** How high a look's player is, where it's of its own: at rest, and with the pointer on it (1: its title always there). */
const PLAYERS: Record<string, number[]> = {
  shadcn: [38, 80],
  adwaita: [46, 84, 1],
  crowd: [46, 80, 1],
  carbon: [48, 88, 1],
  'one-ui': [50, 50],
  'liquid-glass': [46, 46],
  omarchy: [46, 78, 1],
  plasma: [46, 46],
  metro: [56, 56],
  aqua: [40, 40],
  beos: [42, 100, 1],
  blocks: [44, 92],
  pixel: [36, 72],
  aero: [46, 80, 1],
  dots: [48, 84, 1],
  duolingo: [48, 92, 1],
  dos: [40, 40],
  material: [48, 92, 1],
  fluent: [50, 90, 1],
  linear: [40, 72, 1],
  airbnb: [48, 88, 1],
  macintosh: [51, 51],
  nextstep: [141, 118],
  platinum: [50, 78, 1],
  ubuntu: [44, 78, 1],
  raycast: [48, 48],
  'teenage-engineering': [44, 79, 1],
  vercel: [52, 80, 1],
};

for (const [name, engine] of ENGINES) {
  for (const [id, dir] of themesInScope(THEMES)) {
    test(`${id}: the background mini player in ${name}`, { skip: absent(engine) }, async () => {
      const browser = await engine.launch({ headless: true });
      try {
        const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
        const page = await context.newPage();
        const errors: string[] = [];
        page.on('pageerror', (e) => errors.push(e.message));
        await context.route('**/*', (route) => route.abort());
        await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
        await page.addScriptTag({ content: script });
        const ev = <R, const A>(fn: (arg: A) => R | Promise<R>, arg?: A) => page.evaluate(fn as (arg: unknown) => R | Promise<R>, arg);
        assert.equal((await ev(({ p, i }) => T.loadBuiltin(p, i), { p: themeForPage(dir), i: id })).ok, true);
        await ev(() => T.mountRuntime({ width: 1280, height: 800, mode: 'fullscreen', closed: false, appWindow: true, hosted: true }));
        await page.waitForFunction(() => T.rtLayouts().length > 0);
        const { front, today } = await ev(() => T.rtMedia());
        const bg = today.find((t) => t !== front) as number;
        assert.ok(Number.isInteger(bg), 'a tab not in front');
        // (The fixture has a tab Safari says is audible, not in front: the extension's own UI shows it from the state.)
        assert.equal(await ev(() => T.rtCount('.mini-player')), 1, 'an audible tab in the background (the state\'s): shown');
        // While its room closes only a picture can remain, out of reach of a press or VoiceOver. Then that goes too.
        const gone = async () => {
          assert.equal(await ev(() => T.rtCount('.mini-player:not([inert][aria-hidden="true"])')), 0);
          await page.locator('.mini-player').waitFor({ state: 'detached' });
        };
        await ev(() => T.rtSilence());
        await gone();
        assert.equal(await ev(() => T.rtCount('.mini-player')), 0, 'nothing playing: no mini player');

        const source = (tabId: unknown, extra = {}) => ({ id: `tab:${tabId}`, source: 'tab', tabId, title: 'Background Song', subtitle: 'The Band', artwork: PNG, playing: true, muted: false, canPrev: true, canNext: true, updatedAt: Date.now(), pausedAt: null, ...extra });
        await ev((m) => T.rtSetUi({ media: m as any }), [source(bg)]);
        assert.equal(await ev(() => T.rtCount('.mini-player')), 1, 'a tab playing in the background: shown');
        await page.waitForFunction(() => {
          const root = (window as any).__rt.runtime.view.rootElement().getRootNode() as ShadowRoot | Document;
          return !root.querySelector('.mini-player')!.getAnimations().some((a) => a.id === 'player');
        });
        assert.equal(await ev(() => T.rtVisible('.mini-player')), true, 'on screen');
        if (arcadiaBuilt(id)) {
          // (A look's player can be of its own height, and one whose title is always there no taller under the pointer: at rest, open.)
          // (Its title: there at rest too, where it's as high then; Windows 11's always, its other buttons coming up over it.)
          const [strip, open] = PLAYERS[id] ?? [33, 66];
          assert.equal(await page.locator('.mini-title').isVisible(), strip >= open || !!PLAYERS[id]?.[2]);
          const controls = () => page.locator('.mini-info, .mini-btn').evaluateAll(els => els.map(el => {
            const { x, y, width, height } = el.getBoundingClientRect();
            return [x, y, width, height];
          }));
          const compact = await controls();
          assert.equal(compact.length, 5);
          assert.equal((await page.locator('.mini-player').boundingBox())!.height, strip);
          await page.locator('.mini-player').hover();
          assert.equal((await page.locator('.mini-card').boundingBox())!.height, open);
          assert.deepEqual(await controls(), compact, 'expanding the title leaves every control under the pointer');
        }
        assert.equal(await ev(() => T.rtVisible('.mini-title')), true);
        assert.deepEqual(await ev(() => T.rtText('.mini-title')), ['Background Song']);
        assert.deepEqual(await ev(() => T.rtText('.mini-sub')), ['The Band']);
        assert.equal(await ev(() => T.rtCount('img.mini-art')), 1, 'its artwork');
        for (const label of ['Previous track', 'Play or pause', 'Next track', 'Mute Tab', 'Jump to playing media']) {
          assert.equal(await ev((l) => T.rtCount(`.mini-player [aria-label="${l}"]`), label), 1, label);
        }
        const r = (await ev(() => T.rtRect('.mini-player')))!;
        assert.ok(r.width > 60 && r.height > 20 && r.left >= 0 && r.right <= 1280 && r.bottom <= 800, `inside the window: ${JSON.stringify(r)}`);

        // A real press on each button: the request for that tab.
        // (Open first, as for a hand: it takes Chromium a frame or two, Windows 11's 25 ms, to give the presses to what comes out.)
        const press = async (label: string) => {
          await page.locator('.mini-player').hover();
          await page.waitForFunction((l) => {
            const root = (window as any).__rt.runtime.view.rootElement().getRootNode() as ShadowRoot | Document;
            const button = root.querySelector(`.mini-player [aria-label="${l}"]`)!, r = button.getBoundingClientRect();
            return button.contains(root.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
          }, label);
          const at = (await ev((l) => T.rtRect(`.mini-player [aria-label="${l}"]`), label))!;
          await page.mouse.click(at.x, at.y);
        };
        const sentBefore = (await ev(() => T.rtSent())).length;
        await press('Play or pause');
        await press('Next track');
        await press('Mute Tab');
        const sent = (await ev(() => T.rtSent())).slice(sentBefore);
        assert.deepEqual(sent.map(([type, p]) => [type, p.command ?? null, p.tabId]), [['mediaControl', 'toggle', bg], ['mediaControl', 'next', bg], ['muteTab', null, bg]]);

        await ev((m) => T.rtSetUi({ media: m as any }), [source(front), source(bg, { playing: false, pausedAt: Date.now() - 1000 })]);
        assert.equal((await ev(() => T.rtMedia())).media?.tabId, bg, 'the tab in front never: the paused one in the background instead');
        assert.equal(await ev(() => T.rtCount('.mini-player.paused')), 1, 'paused: still there, drawn paused');
        await ev((m) => T.rtSetUi({ media: m as any }), [source(front)]);
        await gone();
        assert.equal(await ev(() => T.rtCount('.mini-player')), 0, 'only the tab in front plays: none');
        await ev((m) => T.rtSetUi({ media: m as any }), [source(bg, { playing: false, pausedAt: Date.now() - 31_000 })]);
        assert.equal(await ev(() => T.rtCount('.mini-player')), 0, 'paused over 30 s ago: gone');
        await ev((m) => T.rtSetUi({ media: m as any }), [source(bg), source(bg + 1000, { artwork: 'https://evil.example/a.jpg' })]);
        assert.equal(await ev(() => T.rtCount('.mini-player')), 1);
        if (arcadiaBuilt(id)) {
          await page.locator('.mini-player').hover();
          const cards = page.locator('.mini-card');
          assert.equal(await cards.count(), 2);
          const second = cards.locator('[aria-label="Mute Tab"]').nth(1);
          const target = await cards.nth(1).getAttribute('data-media-id');
          await second.click();
          const command = (await ev(() => T.rtSent())).at(-1)!;
          assert.equal(command[0], 'muteTab');
          assert.equal('tab:' + command[1].tabId, target);
          await cards.nth(1).getByRole('button', { name: 'Hide player' }).click();
          assert.equal(await cards.count(), 1);
          assert.deepEqual((await ev(() => T.rtSent())).at(-1), command, 'dismissing leaves playback and the tab alone');
        }
        await ev(() => T.rtSetUi({ media: [] }));
        await gone();
        assert.equal(await ev(() => T.rtCount('.mini-player')), 0, 'no sources: gone');
        assert.deepEqual(errors, []);
      } finally {
        await browser.close();
      }
    });
  }
}
