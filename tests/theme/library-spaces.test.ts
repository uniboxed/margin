// The Library's Spaces and its Archived Tabs as a person uses them: a space edited on its card, opened from it, cleared,
// put in order by its handle, its menu under its •••; an archived tab deleted; Escape and the keys. In Arcadia, both engines.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeForPage, ARCADIA } from './package.ts';
import { cardGround } from '../../app/shared/ui/theme-grounds.ts';
import type { Harness } from './harness.ts';

declare const T: Harness;
const script = harnessScript();
for (const [name, engine] of enginesInScope([['webkit', webkit], ['chromium', chromium]] as const)) {
  test('the Library\'s Spaces and Archived Tabs in ' + name, { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    try {
      const page = await browser.newPage({ viewport: { width: 1180, height: 720 }, colorScheme: 'light', reducedMotion: 'reduce' });
      page.setDefaultTimeout(4000);
      const errors: string[] = [];
      page.on('pageerror', (e) => errors.push(e.message));
      await page.route('**/*', (route) => route.abort());
      await page.setContent('<!doctype html><body style="margin:0"></body>');
      await page.addScriptTag({ content: script });
      await page.evaluate((pkg) => T.loadBuiltin(pkg, 'arcadia'), themeForPage(ARCADIA));
      await page.evaluate(() => {
        T.mountRuntime({ width: 1180, height: 720, container: 'document', hosted: true, appWindow: true, mode: 'fullscreen', platform: { browser: 'safari', os: 'mac', app: true } });
        const rt = (window as any).__rt;
        rt.mock.state = { ...rt.mock.state, archive: [
          { id: 'a1', title: 'One', url: 'https://one.example/', spaceId: 'personal', closedAt: Date.now() - 60_000 },
          { id: 'a2', title: 'Two', url: 'https://two.example/', spaceId: 'personal', closedAt: Date.now() - 120_000 },
        ] };
        rt.host.setState(rt.mock.state);
      });
      const ev = page.evaluate.bind(page);
      const sent = (type: string) => ev((type) => T.rtSent().filter(([k]) => k === type).map(([, p]) => p), type);
      const vm = () => ev(() => { const v = (window as any).__rt.runtime.vm; return { open: v.library.open, section: v.library.section, editor: v.editor?.id ?? null, menu: v.menu ? { kind: v.menu.kind, id: v.menu.id } : null, space: v.space.id, spaces: v.spaces.map((s: any) => s.id) as string[], palette: v.palette?.open ?? false, query: v.palette?.query ?? '' }; });
      const focused = () => ev(() => { const a = document.activeElement as HTMLElement | null; return a?.getAttribute('m-input') ?? a?.className ?? null; });
      const openAt = async (section: string) => {
        await ev((s) => { if (!(window as any).__rt.runtime.vm.library.open) T.rtDispatch('library.open'); T.rtDispatch('library.section', s); T.rtSentClear(); }, section);
        await page.waitForFunction((s) => { const l = (window as any).__rt.runtime.vm.library; return l.open && l.section === s; }, section);
      };

      await t.test('opened by its button, the archive\'s search has the keys; Escape clears it, then closes the Library', async () => {
        await page.locator('.bar-button.archive').click();
        assert.equal(await focused(), 'library-search');
        await page.keyboard.type('two');
        assert.equal(await page.locator('.lib-row').count(), 1);
        await page.keyboard.press('Escape');
        assert.equal(await page.locator('.lib-row').count(), 2);
        await page.keyboard.press('Escape');
        assert.equal((await vm()).open, false);
        // One with no field of its own: Escape all the same.
        await openAt('spaces');
        assert.equal(await focused(), 'lib-main');
        await page.keyboard.press('Escape');
        assert.equal((await vm()).open, false);
      });

      await t.test('an archived tab\'s ✕ deletes it, never opens it; its menu; a search with nothing goes on in the command bar', async () => {
        await openAt('archive');
        const row = page.locator('.lib-row').first();
        await row.hover();
        await row.getByRole('button', { name: 'Delete' }).click();
        assert.deepEqual([await sent('removeArchive'), await sent('restoreArchive')], [[{ archiveId: 'a1' }], []]);
        await row.locator('.lib-link').click();
        assert.deepEqual((await sent('restoreArchive')).map((p: any) => p.archiveId), ['a1']);
        await row.click({ button: 'right' });
        const item = page.locator('m-menu .menu-item');
        assert.deepEqual(await item.locator('.menu-label').allTextContents(), ['Restore Tab', 'Delete', 'Clear Archive']);
        await item.last().click();
        assert.equal((await sent('removeArchive')).length, 1, 'all of it: asked first');
        await item.last().click();
        assert.deepEqual((await sent('removeArchive')).at(-1), { all: true });
        await page.fill('.lib-search input', 'kestrel');
        await page.locator('.lib-further').click();
        const v = await vm();
        assert.deepEqual([v.open, v.palette, v.query], [false, true, 'kestrel']);
        await ev(() => T.rtDispatch('palette.close'));
      });

      await t.test('the pencil edits the space on its card, in sight, its name with the keys; Save; another section takes it away', async () => {
        await openAt('spaces');
        const card = page.locator('.lib-card').nth(1), id = (await vm()).spaces[1];
        await card.locator('.lc-edit').click();
        const editor = page.locator('.editor');
        assert.equal(await editor.count(), 1, 'one editor: none in the sidebar behind');
        assert.equal(await card.locator('.editor').evaluate((el) => getComputedStyle(el).visibility), 'visible');
        assert.equal(await focused(), 'space-name');
        const inside = await card.evaluate((c) => { const a = c.getBoundingClientRect(), b = c.querySelector('.editor')!.getBoundingClientRect(); return b.left >= a.left && b.right <= a.right && b.bottom <= a.bottom; });
        assert.ok(inside, 'inside the card');
        await page.keyboard.type('Renamed');
        await page.keyboard.press('Enter');
        assert.deepEqual((await sent('renameSpace')).map((p: any) => [p.spaceId, p.name]), [[id, 'Renamed']]);
        await card.locator('.lc-edit').click();
        await openAt('archive');
        assert.equal((await vm()).editor, null);
      });

      await t.test('its ••• opens that space\'s menu, Rename Space types on the card; Clear is that space\'s', async () => {
        await openAt('spaces');
        const card = page.locator('.lib-card').nth(1), id = (await vm()).spaces[1];
        await card.getByRole('button', { name: 'Space options' }).click();
        assert.deepEqual((await vm()).menu, { kind: 'space', id });
        await page.locator('m-menu .menu-item').filter({ hasText: 'Rename Space' }).click();
        assert.ok(await card.locator('.lc-name.m-renaming').isVisible());
        await page.keyboard.press('Escape');
        assert.equal((await vm()).open, true, 'Escape ends the name first');
        await card.locator('.lc-clear').click();
        assert.deepEqual((await sent('clearToday')).map((p: any) => p.spaceId), [id]);
      });

      await t.test('a card dragged by its handle goes where it\'s let go; Escape puts it back; Move Left does the same', async () => {
        await openAt('spaces');
        const { spaces } = await vm();
        const center = async (i: number, sel = '.lc-move') => { const b = (await page.locator('.lib-card').nth(i).locator(sel).boundingBox())!; return { x: b.x + b.width / 2, y: b.y + b.height / 2 }; };
        const drag = async (from: number, by: number) => { const p = await center(from); await page.mouse.move(p.x, p.y); await page.mouse.down(); await page.mouse.move(p.x + by, p.y, { steps: 6 }); };
        await drag(0, 300);
        assert.equal(await page.locator('.arcadia.m-drag-space').count(), 1);
        assert.match(await page.locator('.lib-card').nth(1).evaluate((el) => (el as HTMLElement).style.transform), /translateX\(-/, 'the next one makes room');
        await page.keyboard.press('Escape');
        await page.mouse.up();
        assert.deepEqual([await sent('orderSpaces'), (await vm()).open], [[], true]);
        assert.equal(await page.locator('.lib-card').nth(1).evaluate((el) => (el as HTMLElement).style.transform), '');
        await drag(0, 300);
        await page.mouse.up();
        assert.deepEqual(await sent('orderSpaces'), [{ spaceIds: [spaces[1], spaces[0], ...spaces.slice(2)] }]);
        await page.locator('.lib-card').nth(1).locator('.lc-more').click();
        await page.locator('m-menu .menu-item').filter({ hasText: 'Move Left' }).click();
        assert.deepEqual((await sent('orderSpaces')).at(-1), { spaceIds: [spaces[1], spaces[0], ...spaces.slice(2)] });
      });

      await t.test('a card let go slides on from under the pointer to its place, the others from where they made room; put back, home the same way', async () => {
        await page.setViewportSize({ width: 1700, height: 720 });
        await openAt('spaces');
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        const { spaces } = await vm();
        // (The order asked for comes back as Margin.app answers it: a moment later, in the state.)
        await ev(() => {
          const rt = (window as any).__rt, { sent } = rt.host, push = sent.push;
          sent.push = (m: any) => {
            if (m.type === 'orderSpaces') setTimeout(() => {
              const s = rt.mock.state;
              rt.mock.state = { ...s, spaces: m.payload.spaceIds.map((id: string) => s.spaces.find((x: any) => x.id === id)) };
              rt.host.setState(rt.mock.state);
            }, 30);
            return push.call(sent, m);
          };
        });
        // Start on the release itself, before the document handles it. Until then a neighbour can still
        // be moving out of the way, the opposite direction to its way home when Escape arrives.
        const film = (release: 'pointerup' | 'keydown') => ev((release) => {
          const lefts = () => Object.fromEntries([...document.querySelectorAll<HTMLElement>('.lib-card')].map((c) => [c.dataset.spaceId!, c.getBoundingClientRect().left]));
          const record = async () => {
            const out = [lefts()];
            const root = document.querySelector('.arcadia')!;
            for (let still = 0; still < 6 && out.length < 400;) {
              await new Promise(requestAnimationFrame);
              out.push(lefts());
              still = root.classList.contains('m-drag-space') || Object.entries(out.at(-1)!).some(([id, x]) => x !== out.at(-2)![id]) || [...document.querySelectorAll('.lib-card')].some((c) => c.getAnimations().length) ? 0 : still + 1;
            }
            return out;
          };
          window.addEventListener(release, () => { (window as any).filmed = record(); }, { capture: true, once: true });
        }, release);
        const filmed = () => ev(() => (window as any).filmed as Promise<Record<string, number>[]>);
        const grab = async (by: number) => { const b = (await page.locator('.lib-card').first().locator('.lc-move').boundingBox())!, x = b.x + b.width / 2, y = b.y + b.height / 2; await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + by, y, { steps: 6 }); };
        /** Each card's way from the frame it was let go in: to `end`, never past it nor back. */
        const oneWay = (frames: Record<string, number>[], end: Record<string, number>, what: string) => {
          for (const id of Object.keys(end)) {
            const way = frames.map((f) => Math.round(f[id])), down = way[0] >= end[id];
            assert.equal(way.at(-1), Math.round(end[id]), `${what}: ${id} at its place (${way.join(' ')})`);
            assert.ok(way.every((x, i) => !i || (down ? x <= way[i - 1] + 1 : x >= way[i - 1] - 1)), `${what}: ${id} one way (${way.join(' ')})`);
          }
        };
        const at = () => ev(() => Object.fromEntries([...document.querySelectorAll<HTMLElement>('.lib-card')].map((c) => [c.dataset.spaceId!, c.getBoundingClientRect().left])));
        // (At rest first: the last one let go is back at its place, and what's on its way in has motion now too.)
        const rest = () => ev(async () => { while ([...document.querySelectorAll('.library, .library .lib-card')].some((e) => e.getAnimations().length) || document.querySelector('.arcadia:is([m-library-wide-slide], .m-drag-space)')) await T.rtFrames(1); });
        await rest();
        const home = await at();

        await grab(300); // (past the next one's middle, short of the one after it)
        await film('pointerup');
        await page.mouse.up();
        const dropped = await filmed();
        assert.equal(Math.round(dropped[0][spaces[0]] - home[spaces[0]]), 300, 'under the pointer');
        oneWay(dropped, { ...home, [spaces[0]]: home[spaces[1]], [spaces[1]]: home[spaces[0]] }, 'dropped');
        assert.ok(new Set(dropped.map((f) => Math.round(f[spaces[0]]))).size > 2, 'it slides, no jump');
        assert.deepEqual((await vm()).spaces, [spaces[1], spaces[0], ...spaces.slice(2)]);

        const now = await at();
        await grab(300);
        await film('keydown');
        await page.keyboard.press('Escape');
        const back = await filmed();
        await page.mouse.up();
        oneWay(back, now, 'put back');
        assert.deepEqual((await vm()).spaces, [spaces[1], spaces[0], ...spaces.slice(2)]);
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.setViewportSize({ width: 1180, height: 720 });
      });

      await t.test('a tab, a pin or a space picked on a card: asked for, and the Library goes', async () => {
        for (const [row, type] of [['a.lc-row', null], ['.lc-split ~ .lc-row', 'activateTab'], ['.lc-open', null]] as const) {
          await openAt('spaces');
          await page.locator('.lib-card.active').locator(row).first().click();
          if (type) assert.equal((await sent(type)).length, 1);
          await page.waitForFunction(() => !(window as any).__rt.runtime.vm.library.open);
        }
        await openAt('spaces');
        const { spaces } = await vm();
        await page.locator('.lib-card').nth(1).locator('.lc-open').click();
        assert.deepEqual((await sent('setSpace')).map((p: any) => p.spaceId), [spaces[1]]);
        assert.equal((await vm()).open, false);
      });

      await t.test('a new space after the last card: made there, its name with the keys; the page as wide as the cards need, its edge and the window\'s page sliding together, the cards after one deleted closing up', async () => {
        await page.setViewportSize({ width: 1700, height: 720 });
        await openAt('spaces');
        await page.locator('.lc-add').click();
        assert.equal((await sent('createSpace')).length, 1);
        await page.emulateMedia({ reducedMotion: 'no-preference' });
        await ev(() => { const r = document.querySelector('.arcadia')!; r.setAttribute('m-page-state', 'shown'); r.setAttribute('m-page-slides', ''); });
        const change = (kind: 'add' | 'remove') => ev(async (kind) => {
          const rt = (window as any).__rt, root = document.querySelector<HTMLElement>('.arcadia')!, s = rt.mock.state, box = (e: Element) => e.getBoundingClientRect();
          const out: { panel: number, page: number, cards: number[], scroll: number }[] = [];
          const look = () => out.push({ panel: box(document.querySelector('.library')!).right, page: box(document.querySelector('.card-edge')!).left, cards: [...document.querySelectorAll('.lib-card')].map((c) => Math.round(box(c).left)), scroll: document.querySelector('.lib-spaces')!.scrollLeft });
          const told = T.rtResizing().length;
          look();
          rt.mock.state = { ...s, spaces: kind === 'add' ? [...s.spaces, { id: 'fresh', name: 'Fresh', color: '#e07aa8', emoji: '' }] : s.spaces.filter((_: unknown, i: number) => i !== 1) };
          rt.host.setState(rt.mock.state);
          look();
          for (let i = 0; i < 300 && root.hasAttribute('m-library-wide-slide'); i++) { await new Promise(requestAnimationFrame); look(); }
          return { out, told: T.rtResizing().slice(told).map(([on]) => on), left: [root.getAttribute('m-library-wide-slide'), root.style.getPropertyValue('--m-library-cards')], own: [...document.querySelectorAll<HTMLElement>('.lib-card')].at(-1)!.dataset.spaceId };
        }, kind);
        const count = (await vm()).spaces.length, wide = (n: number) => 200 + n * 264;
        for (const [kind, to] of [['add', count + 1], ['remove', count]] as const) {
          const { out, told, left, own } = await change(kind);
          const edges = out.map((f) => f.panel);
          assert.deepEqual([edges[0], edges[1], edges.at(-1)], [wide(kind === 'add' ? count : count + 1), edges[0], wide(to)], `${kind}: from where it was to what the cards need (${edges.join(' ')})`);
          assert.ok(edges.every((e, i) => !i || (kind === 'add' ? e >= edges[i - 1] : e <= edges[i - 1])), `${kind}: one way (${edges.join(' ')})`);
          assert.deepEqual(out.filter((f) => Math.abs(f.panel - f.page) > 1), [], `${kind}: the page at its edge in every frame`);
          assert.deepEqual([told, left], [[true, false], [null, '']], `${kind}: the app told it moves, then that it's over; nothing left on the root`);
          assert.ok(out.every((f) => f.scroll === 0), `${kind}: nothing scrolls`);
          assert.equal(own, 'fresh');
          // (The cards after the one deleted: where they were in the first frame, closed up in the last.)
          if (kind === 'remove') assert.deepEqual([out[1].cards.at(-1), out.at(-1)!.cards.at(-1)], [out[0].cards.at(-1), out[0].cards.at(-1)! - 264], 'closes up from where it was');
        }
        await ev(() => { const r = document.querySelector('.arcadia')!; r.removeAttribute('m-page-state'); r.removeAttribute('m-page-slides'); });
        await page.emulateMedia({ reducedMotion: 'reduce' });
        await page.setViewportSize({ width: 1180, height: 720 });
      });

      await t.test('twenty-five spaces: the ones in sight on their ground at once, those past the edge a few a frame, none once it closes', async () => {
        await openAt('media');
        const r = await ev(async () => {
          const rt = (window as any).__rt, s = rt.mock.state, root = document.querySelector('.arcadia')!;
          const background = { colors: ['#6c5ce7', '#e07aa8'], wheel: 'analogous', intensity: 0.6, texture: 'grain', amount: 0.2, appearance: 'dark', image: null };
          rt.mock.state = { ...s, spaces: Array.from({ length: 25 }, (_, i) => ({ ...(s.spaces[i] ?? { id: `n${i}`, name: `Space ${i}`, color: '#3fa58a', emoji: '' }), background })) };
          rt.host.setState(rt.mock.state);
          const cards = () => [...root.querySelectorAll('.lib-card')].map((c) => ({ on: c.hasAttribute('m-grounded'), past: c.getBoundingClientRect().left > innerWidth || c.getBoundingClientRect().right < 0 }));
          T.rtDispatch('library.section', 'spaces');
          const first = cards(), on = [];
          for (let i = 0; i < 12; i++) { await T.rtFrames(1); on.push(cards().filter((c) => c.on).length); }
          T.rtDispatch('library.close');
          await T.rtFrames(3);
          const closed = document.querySelectorAll('.lib-card, .lib-card margin-background').length;
          rt.mock.state = s; rt.host.setState(s);
          return { first, on, closed };
        });
        assert.equal(r.first.length, 25);
        assert.ok(r.first.filter((c) => !c.past).every((c) => c.on) && r.first.filter((c) => c.on).length <= 10, `in sight first: ${JSON.stringify(r.first)}`);
        assert.ok(r.on.at(-1) === 25 && r.on.every((n, i) => !i || n - r.on[i - 1] <= 4), `then a few a frame: ${r.on}`);
        assert.equal(r.closed, 0);
      });

      await t.test('nothing on it that does nothing', async () => {
        await openAt('spaces');
        assert.equal(await page.locator('.library .inert, .library [title*="not in Margin"]').count(), 0);
        await ev(() => T.rtDispatch('library.close'));
        assert.deepEqual(errors, []);
      });

      await t.test("another space's card uses its own theme and leaves the last background's color behind", async () => {
        const colors = await ev(async () => {
          const features = { spaceThemes: true, themeScheme: true, madeThemes: [{ id: 'made-rain', name: 'Rain', base: 'arcadia' }] };
          T.mountRuntime({ width: 1180, height: 720, container: 'document', hosted: true, appWindow: true, mode: 'fullscreen', platform: { browser: 'safari', os: 'mac', app: true, features } });
          const rt = (window as any).__rt, s = rt.mock.state, other = s.spaces.find((sp: any) => sp.id !== rt.runtime.vm.space.id).id;
          const settings = { ...s.settings, theme: 'arcadia', themes: { 'made-rain': { marginScheme: 'dark' } } };
          T.rtDispatch('library.open');
          T.rtDispatch('library.section', 'spaces');
          const colors = [];
          for (const theme of ['arcadia', 'made-rain']) {
            const spaces = s.spaces.map((sp: any) => sp.id === other ? { ...sp, theme, color: '#ff7a1a', painted: true, background: null } : sp);
            rt.mock.state = { ...s, settings, spaces };
            rt.host.setState(rt.mock.state);
            await T.rtFrames(3);
            const card = [...document.querySelectorAll<HTMLElement>('.lib-card')].find((c) => c.dataset.spaceId === other)!;
            colors.push(card.style.getPropertyValue('--m-bg'));
          }
          return colors;
        });
        assert.deepEqual(colors, (['light', 'dark'] as const).map((scheme) => cardGround('arcadia', '', scheme)!.vars['--m-bg']));
        assert.deepEqual(errors, []);
      });
    } finally { await browser.close(); }
  });
}
