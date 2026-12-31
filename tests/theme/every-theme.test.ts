// What a person must be able to read or press in every theme, whoever draws it (Arcadia's HTML, or a look's own part):
// a space's name over what's above its button, a muted tab's speaker, a menu's folders and spaces with their icons, a
// space's card in the Library, the Brief, a notice and the window's buttons, the row a key brings in front, and the window's top.
// Drawn as the sheets are (scripts/theme-surfaces.ts), in WebKit alone, over their invented library.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webkit } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { themeDir, themesInScope } from './package.ts';
import { PACKAGE_THEMES } from '../../app/shared/ui/themes/packages.ts';
import { SURFACES, Stage } from '../../scripts/theme-surfaces.ts';
import { decodePng } from './page-card.ts';
import { eventually } from '../support/wait.ts';

const surface = (id: string) => SURFACES.find((s) => s.id === id)!;

/** The themes whose menus have no icons. */
const WORDS_ALONE = new Set(['metro', 'adwaita', 'macintosh', 'dos', 'ubuntu', 'nextstep', 'beos']);
/** … and those whose list of folders is names alone too. */
const FOLDERS_BY_NAME = new Set(['ubuntu']);

for (const [, engine] of enginesInScope([['webkit', webkit]] as const)) {
  test('in every theme: a space\'s name on top, a muted tab\'s speaker, a menu\'s folders and spaces, a space\'s card, the Brief, a notice', { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    try {
      for (const [id] of themesInScope(PACKAGE_THEMES.map((id) => [id, themeDir(id)] as const))) {
        await t.test(id, async () => {
          const stage = await Stage.open(browser, id, 'light');
          const { page } = stage;
          try {
            // ---- a space's name, the player over its button ----
            for (const state of ['space-tip', 'space-tip-over']) {
              await surface(state).draw(stage);
              await stage.still();
              const tip = await page.locator('.chip[data-space-id="s5"] > .chip-tip').evaluate((e) => {
                const r = e.getBoundingClientRect();
                const at = (x: number, y: number) => {
                  // (The name takes no click, so it isn't what's found under a point: for this, it does.)
                  (e as HTMLElement).style.pointerEvents = 'auto';
                  // (Nor is the sidebar's edge to drag it by, which has nothing drawn, over it.)
                  (e.getRootNode() as ShadowRoot).querySelectorAll<HTMLElement>('[m-resize]').forEach((x) => { x.style.pointerEvents = 'none'; });
                  return e.contains((e.getRootNode() as ShadowRoot).elementFromPoint(x, y));
                };
                return { words: e.textContent!.trim(), inside: r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, seen: getComputedStyle(e).visibility === 'visible' && getComputedStyle(e).opacity === '1',
                  onTop: [[r.left + 6, r.top + r.height / 2], [r.left + r.width / 2, r.top + 4], [r.left + r.width / 2, r.bottom - 4], [r.right - 6, r.top + r.height / 2]].every(([x, y]) => at(x, y)) };
              });
              assert.ok(tip.words.startsWith('Garden'), tip.words);
              assert.deepEqual([tip.inside, tip.seen, tip.onTop], [true, true, true], `${state}, the name whole, over the player: ${JSON.stringify(tip)}`);
            }

            // ---- the speakers: a tab's, a pin's, a split's part, the player's ----
            await surface('sidebar-sound').draw(stage);
            await stage.still();
            const speakers = await page.locator('[aria-label="Mute Tab"], [aria-label="Unmute Tab"]').evaluateAll((all) => all.map((e) => {
              const shapes = [...e.querySelectorAll('path, rect, circle, line, polyline, polygon, use')].filter((s) => s.getClientRects().length && getComputedStyle(s).display !== 'none');
              return { name: e.getAttribute('aria-label'), help: e.getAttribute('data-help'), row: e.matches('.row-sound'), drawn: e.getBoundingClientRect().width > 0 && shapes.length > 0, shape: shapes.map((s) => s.getAttribute('d') ?? s.outerHTML).join(' ') };
            }));
            for (const s of speakers) assert.ok(s.drawn && s.help === s.name, JSON.stringify(s));
            const rows = speakers.filter((s) => s.row), one = (name: string) => new Set(rows.filter((s) => s.name === name).map((s) => s.shape));
            assert.deepEqual([rows.filter((s) => s.name === 'Mute Tab').length, rows.filter((s) => s.name === 'Unmute Tab').length], [3, 3], 'a tab, a pin and a split\'s part of each');
            assert.deepEqual([one('Mute Tab').size, one('Unmute Tab').size], [1, 1], 'the same speaker in every row');
            assert.notDeepEqual(one('Mute Tab'), one('Unmute Tab'), 'a muted one is another shape');
            assert.deepEqual([...new Set(speakers.filter((s) => !s.row).map((s) => s.name))].sort(), ['Mute Tab', 'Unmute Tab'], 'the player\'s cards');

            // ---- what a screen reader is told: every row a button by its name (its own buttons beside it), the open one said ----
            const said = await page.evaluate(() => {
              const { view } = (window as any).__rt.runtime;
              return ['tab.activate', 'pin.open', 'favorite.open', 'split.focus'].flatMap((action) => (view.actionElements(action) as HTMLElement[]).filter((e) => e.getClientRects().length).map((e) => {
                const b = e.matches('[role=button]') ? e : e.querySelector('[role=button]');
                return { action, name: (b?.getAttribute('aria-label') || b?.textContent || '').trim(), hides: b === e && !!e.querySelector('button') && action !== 'favorite.open', open: b?.getAttribute('aria-current') === 'true', away: !b?.getClientRects().length || !!b.closest('[aria-hidden=true]') };
              }));
            });
            for (const action of ['tab.activate', 'pin.open', 'favorite.open', 'split.focus']) assert.ok(said.some((r) => r.action === action), `${action} drawn`);
            assert.deepEqual(said.filter((r) => !r.name || r.hides || r.away), [], 'each a button by its name that a screen reader finds, none hiding its ×');
            assert.equal(said.filter((r) => r.open).length, 1, `one said to be open: ${JSON.stringify(said.filter((r) => r.open))}`);
            // (The command bar: the keys stay in its field, which names the row chosen.)
            await surface('palette-results').draw(stage);
            const chosen = () => page.locator('[m-input=palette]').first().evaluate((e) => { const id = e.getAttribute('aria-activedescendant'), row = id ? (e.getRootNode() as ShadowRoot).getElementById(id) : null; return row?.getAttribute('aria-selected') === 'true' ? id : null; });
            const first = await chosen();
            await page.keyboard.press('ArrowDown');
            await stage.still(1);
            const next = await chosen();
            assert.ok(first && next && first !== next, `the chosen row named, and the next one: ${first}, ${next}`);

            // ---- a menu's folders and spaces ----
            const items = () => page.locator('m-menu .menu-item').evaluateAll((all) => all.map((e) => {
              const icon = e.querySelector('.menu-icon svg'), said = e.cloneNode(true) as Element;
              said.querySelectorAll('[aria-hidden=true], .menu-icon').forEach((x) => x.remove());
              return { words: said.textContent!.replace(/\s+/g, ' ').trim(), emoji: icon?.querySelector('text')?.textContent ?? null, shape: icon && !icon.querySelector('text') ? icon.innerHTML : null, there: !!icon && icon.getBoundingClientRect().width > 0, does: (e as HTMLElement).dataset.icon };
            }));
            const named = (list: Awaited<ReturnType<typeof items>>, name: string) => { const i = list.find((x) => x.words.endsWith(name)); assert.ok(i?.there, `${name} with its icon: ${JSON.stringify(i)}`); return i; };
            await surface('menu-tab-group').draw(stage);
            const folders = await items();
            assert.ok(!folders.some((i) => i.words.includes('📁') || i.emoji === '📁'));
            if (!FOLDERS_BY_NAME.has(id)) {
            const plain = named(folders, 'Trip');
            // (Windows Phone's, GNOME's, MS-DOS's, NeXTSTEP's and BeOS's menus are words alone, but for lists of what has an icon of its own.)
            const asked = WORDS_ALONE.has(id) ? plain : named(folders, 'Pin to Folder');
            assert.ok(plain.shape && plain.shape === named(folders, 'Type').shape && plain.shape === asked.shape, 'the theme\'s own folder');
            assert.equal(named(folders, 'Dinner').emoji, '🍲', 'the icon it was given');
            } else assert.deepEqual(['Trip', 'Type', 'Dinner'].filter((n) => !folders.some((i) => i.words === n)), [], 'every folder by its name');
            await surface('menu-tab-spaces').draw(stage);
            const spaces = await items();
            assert.deepEqual([named(spaces, 'Kitchen').words, named(spaces, 'Kitchen').emoji], ['Kitchen', '🍋']);
            assert.deepEqual([named(spaces, 'Running').words, named(spaces, 'Running').emoji], ['Running', null], 'a space with no icon: a dot, no empty words');
            await surface('menu-space').draw(stage);
            const own = await items();
            assert.equal(new Set(own.map((i) => i.shape)).size, new Set(own.map((i) => i.does)).size, `a space's menu: no two commands with the same icon (${own.map((i) => `${i.words}: ${i.does}`)})`);

            // ---- a menu's words whole, a long site's name shortened ----
            await stage.mount({ size: [1280, 1100] });
            await page.evaluate(() => {
              const { mock, host } = (window as any).__rt;
              const tab = { ...mock.state.tabs[101], url: 'https://mammoth-workshop.example/x' };
              mock.state = { ...mock.state, tabs: { ...mock.state.tabs, 101: tab } };
              host.setState(mock.state);
            });
            await stage.menu('tab', 101);
            await stage.click('menu.run', 'group-more');
            const always = page.locator('m-menu .menu-item', { hasText: /Always Open/i });
            await always.waitFor();
            const cut = await always.evaluate((e) => { const l = e.querySelector('.menu-label') ?? e; return [l.textContent!.trim(), l.scrollWidth - l.clientWidth] as const; });
            assert.match(cut[0], /^Always Open \S+…\S+ in This Space$/i);
            assert.ok(cut[1] <= 1, `whole: ${cut.join(', ')} too long`);
            await page.keyboard.press('Escape');
            await page.keyboard.press('Escape');

            // ---- a space's card in the Library: an open folder open, every name under the one above ----
            await surface('library-spaces').draw(stage);
            await stage.still();
            const card = await page.locator('.lib-card').first().locator('.lc-row').evaluateAll((all) => all.map((e) => ({
              name: e.querySelector('.lc-title')!.textContent!.trim(), left: Math.round(e.querySelector('.lc-title')!.getBoundingClientRect().left),
              nested: getComputedStyle(e).getPropertyValue('--depth').trim() > '0',
              folder: [...e.querySelectorAll('.folder-icon i, .folder-icon svg')].map((i) => { const c = getComputedStyle(i); return [c.transform, c.opacity, c.display, c.visibility, i.localName === 'svg' ? i.innerHTML : ''].join(''); }).join(' '),
            })));
            if (card.length) {
              const row = (name: string) => card.find((r) => r.name === name)!;
              assert.notEqual(row('Trip').folder, row('Type').folder, 'the folder whose pins are under it is drawn open');
              assert.deepEqual([...new Set(card.filter((r) => !r.nested).map((r) => r.left))], [row('This week').left], `the names in one line: ${JSON.stringify(card)}`);
            }

            // ---- the Brief: its words on a ground of its own ----
            await surface('brief').draw(stage);
            await stage.still();
            const brief = await page.locator('.brief-page h1').evaluate((e) => {
              const parts = (c: string) => { const ctx = new OffscreenCanvas(1, 1).getContext('2d')!; ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); return [...ctx.getImageData(0, 0, 1, 1).data]; };
              const light = (c: number[]) => { const [r, g, b] = c.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
              let ground: number[] | null = null;
              for (let n: Element | null = e; n && !ground; n = n.parentElement) { const c = parts(getComputedStyle(n).backgroundColor); if (c[3] === 255) ground = c; }
              const [a, b] = [light(parts(getComputedStyle(e).color)), ground ? light(ground) : NaN];
              return { ground, contrast: (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05) };
            });
            assert.ok(brief.ground && brief.contrast >= 4.5, `the Brief's title on its page: ${JSON.stringify(brief)}`);

            // ---- the ground Margin.app paints over the window's first points: what the theme draws there, or nothing (its
            // `--m-own-top`, `--m-own-top-hidden`). It ends short of a page card's own line, and past the fourth row it's faded. ----
            for (const at of ['window', 'window-hidden']) {
              await surface(at).draw(stage);
              await stage.still();
              const ground = await page.evaluate(() => (window as any).__rt.runtime.topGround(34, 8, null)) as { cols: number, rows: number, colors: number[], below: number };
              const { width } = page.viewportSize()!, dots = await page.evaluate(() => devicePixelRatio);
              // (Liquid Glass's silk goes up as a picture as large as the strip: that's what's compared then, column by column.)
              const silk = await page.evaluate(async ([cols, below]) => {
                const url = ((window as any).__rt.runtime.topGround(34, 8, null).textures as { url: string, side: number, opacity: number }[]).find((x) => x.side === 0 && x.opacity === 1)?.url;
                if (!url) return null;
                const img = Object.assign(new Image(), { src: url });
                await img.decode();
                const g = Object.assign(document.createElement('canvas'), { width: innerWidth, height: 34 + below }).getContext('2d')!;
                g.drawImage(img, 0, 0, innerWidth, 34 + below);
                return Array.from({ length: Math.min(below, 5) }, (_, y) => Array.from({ length: cols }, (_, i) => {
                  const from = Math.ceil(i * innerWidth / cols), to = Math.floor((i + 1) * innerWidth / cols), d = g.getImageData(from, 34 + y, to - from, 1).data;
                  return [0, 1, 2].map((c) => { let sum = 0; for (let at = c; at < d.length; at += 4) sum += d[at]; return sum / (to - from); });
                }));
              }, [ground.cols, ground.below] as const);
              assert.equal(!!silk, id === 'liquid-glass', 'a picture of the ground: Liquid Glass alone');
              for (let y = 0; y < Math.min(ground.below, 5); y++) {
                const strip = decodePng(await page.screenshot({ clip: { x: 0, y, width, height: 1 } }));
                const off = Array.from({ length: ground.cols }, (_, i) => {
                  const want = silk ? silk[y][i] : ground.colors.slice(3 * ((ground.rows - 1) * ground.cols + i));
                  const from = Math.ceil(i * width * dots / ground.cols), to = Math.floor((i + 1) * width * dots / ground.cols), sum = [0, 0, 0];
                  for (let x = from; x < to; x++) { const got = strip(x, 0); for (const c of [0, 1, 2]) sum[c] += got[c]; }
                  return Math.max(...[0, 1, 2].map((c) => Math.round(Math.abs(want[c] - sum[c] / (to - from)))));
                });
                assert.ok(Math.max(...off) <= 16, `${at}: the ground over the window's first ${ground.below} points isn't what's drawn in row ${y}: ${off}`);
              }
            }

            // ---- a tab brought in front by a key, far down the list and up again: scrolled clear of what lies over the list ----
            await surface('window-small').draw(stage);
            const clear = () => page.evaluate(() => {
              const root = (window as any).__rt.runtime.view.rootElement().getRootNode() as ShadowRoot;
              const row = [...root.querySelectorAll<HTMLElement>('.tabs-section :is(.tab, .split-row).active')].find((r) => r.offsetHeight);
              if (!row) return 'no row';
              const r = row.getBoundingClientRect(), x = r.left + r.width * 0.4;
              return [r.top + 3, r.top + r.height / 2, r.bottom - 3].map((y) => root.elementFromPoint(x, y)).map((e) => (row.contains(e) ? 'row' : e?.className ?? 'nothing')).join(', ');
            });
            for (const nth of [-1, 1]) {
              await page.evaluate((n) => { const { mock, host, runtime } = (window as any).__rt; mock.activate(runtime.vm.space.today.at(n).id); host.setState(mock.state); }, nth);
              await eventually(async () => assert.equal(await clear(), 'row, row, row', nth < 0 ? 'the last tab' : 'the second tab'), { timeout: 3000 });
            }

            // ---- a row the keyboard goes to at either end of the list: its name seen as in the middle, nothing the theme draws over the
            // list's ends on it (their `scroll-padding`; the round arrow to the tab in front floats there, as in Arc) ----
            await page.evaluate(() => { const { mock, host, runtime } = (window as any).__rt; mock.activate(runtime.vm.space.today.at(1).id); host.setState(mock.state); });
            // (Liquid Glass on its plain colour: a fold of its silk under the one place and not the other isn't the name's.)
            if (id === 'liquid-glass') await page.evaluate(() => { const { mock, host } = (window as any).__rt; mock.state = { ...mock.state, settings: { ...mock.state.settings, themes: { ...mock.state.settings?.themes, 'liquid-glass': { marginLights: 'off' } } } }; host.setState(mock.state); });
            const apart = (a: number[], b: number[]) => Math.max(...[0, 1, 2].map((c) => Math.abs(a[c] - b[c]))) > 60;
            for (const [end, nth] of [['start', 1], ['end', -2]] as const) { // (one with enough of the list on its other side to get there)
              const name = await page.evaluateHandle((nth) => {
                const root = (window as any).__rt.runtime.view.rootElement().getRootNode() as ShadowRoot;
                return [...root.querySelectorAll<HTMLElement>('.tabs-section .tab:not(.active) .title')].filter((e) => e.getBoundingClientRect().width > 40).at(nth)!;
              }, nth);
              const drawn = async (block: ScrollLogicalPosition) => {
                await name.evaluate((e, block) => e.closest('.tab')!.scrollIntoView({ block, behavior: 'instant' }), block);
                await stage.still();
                const { x, y, height } = (await name.asElement()!.boundingBox())!, size = { width: 40, height: Math.floor(height) }, dots = await page.evaluate(() => devicePixelRatio);
                const at = decodePng(await page.screenshot({ clip: { x: Math.ceil(x), y: Math.round(y), ...size }, style: '.scroll-jump { visibility: hidden !important; }' }));
                return Array.from({ length: size.height * size.width * dots * dots }, (_, i) => [...at(i % (size.width * dots), Math.floor(i / (size.width * dots)))].slice(0, 3));
              };
              const middle = await drawn('center'), ink = middle.filter((c) => apart(c, middle[0])).length;
              assert.ok(ink > 40, `a name drawn: ${ink} points`);
              const off = (await drawn(end)).filter((c, i) => apart(c, middle[i])).length / ink;
              assert.ok(off < 0.1, `a row at the list's ${end}: ${Math.round(off * 100)} % of its name isn't as in the middle`);
            }

            // ---- the command bar opened over a preview card: over it whole, its field and its rows (Ubuntu's lay under the card) ----
            for (const how of [{ address: true }, { newTab: true }]) {
              await stage.mount({ ui: { peek: { url: 'https://harbor.example/boats', title: 'Boats', loading: false } } });
              await stage.still();
              await page.evaluate((h) => (window as any).__rt.runtime.openPalette(h), how);
              await stage.still();
              const bar = await page.evaluate(() => {
                const root = (window as any).__rt.runtime.view.rootElement().getRootNode() as ShadowRoot;
                const layer = root.querySelector('.palette-layer')!, field = layer.querySelector('[m-input="palette"], input')!;
                const rows = [...layer.querySelectorAll('.result')].filter((r) => r.checkVisibility() && r.getBoundingClientRect().height > 0);
                // (Of a row, what its own list shows.)
                const at = [field, ...rows].flatMap((e) => { const b = e.getBoundingClientRect(), l = e === field ? b : e.closest('[role="listbox"]')?.getBoundingClientRect() ?? b, y = b.top + b.height / 2; return y > l.top && y < l.bottom ? [0.02, 0.5, 0.98].map((k) => root.elementFromPoint(b.left + b.width * k, y)) : []; });
                return { rows: rows.length, points: at.length, off: [...new Set(at.filter((e) => !layer.contains(e)).map((e) => e?.className || e?.localName))] };
              });
              assert.ok(bar.rows >= 1 && bar.points >= 6, `its rows: ${JSON.stringify(bar)}`);
              assert.deepEqual(bar.off, [], `the command bar over a preview card, ${Object.keys(how)[0]}`);
            }

            // ---- a notice: whole, its words and buttons on top, and never on the window's own three ----
            const notice = { id: 'n', text: 'Safari has a new window open outside Margin.', actions: [{ id: 'show', label: 'Show it here' }, { id: 'leave', label: 'Leave it' }] };
            const over = { sidebarPinnedOpen: false };
            for (const [where, settings, size, act] of [
              ['beside the sidebar', {}, [1280, 800], null], ['the sidebar on the right', { sidebarSide: 'right' }, [1280, 800], null], ['in a small window', {}, [640, 480], null],
              ['with the toolbar shown', { themes: { [id]: { marginToolbar: 'shown' } } }, [1280, 800], null], ['with the toolbar hidden', { themes: { [id]: { marginToolbar: 'hidden' } } }, [1280, 800], null],
              ['with the Library', {}, [1280, 800], () => stage.run('library.open')],
              ['the sidebar out over the page', over, [1280, 800], async () => { await stage.host({ sidebarDocked: false }); await stage.ui({ sidebar: 'peek' }); }],
              ['a window as wide as the sidebar', {}, [268, 700], async () => {
                await stage.host({ pageOutside: true, sidebarDocked: true });
                await page.locator('.notice').evaluate((e) => e.closest('.arcadia')!.setAttribute('m-sidebar-fixed', '')); // (as the app marks it: host/overlay.ts followOutside)
              }],
            ] as const) {
              await stage.mount({ settings, size: [...size], ui: { notice } });
              await act?.();
              await stage.still();
              const it = await page.locator('.notice').evaluate((e) => {
                const root = e.getRootNode() as ShadowRoot, r = e.getBoundingClientRect();
                const top = (el: Element, whole = el) => { const b = el.getBoundingClientRect(); return whole.contains(root.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)); };
                const buttons = [...root.querySelectorAll('m-window-controls')].flatMap((c) => [...c.querySelectorAll('button')]).filter((b) => b.checkVisibility({ visibilityProperty: true }) && b.getBoundingClientRect().width > 0);
                const bar = root.querySelector('m-page-toolbar')?.getBoundingClientRect();
                return { inside: r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight, own: [...e.querySelectorAll('button')].length >= 2 && [e.querySelector('.text')!, ...e.querySelectorAll('button')].every((x) => top(x, e)),
                  window: buttons.map((b) => { const q = b.getBoundingClientRect(); return top(b) && (q.right <= r.left || q.left >= r.right || q.bottom <= r.top || q.top >= r.bottom); }),
                  underBar: !bar?.height || r.top >= bar.bottom };
              });
              assert.deepEqual(it, { inside: true, own: true, window: [true, true, true], underBar: true }, `${where}: ${JSON.stringify(it)}`);
            }
            assert.deepEqual(stage.errors, []);
          } finally { await stage.close(); }
        });
      }
    } finally { await browser.close(); }
  });
}
