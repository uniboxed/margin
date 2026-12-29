// The Library's pages, in every theme (Spaces has its own checks): what a person learns on one holds on the others. The
// one field to search in and the page's name stand still from page to page; days, rows, their pictures and their names
// begin where the archive's do, one row as high as another; nothing in the bars is cut or in two lines; a page with nothing
// to show has one picture and doesn't scroll; the folder's options come up without moving the filters.
// Drawn as the sheets are (scripts/theme-surfaces.ts), in WebKit alone, over their invented library.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webkit, type Browser } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { themeDir, themesInScope } from './package.ts';
import { PACKAGE_THEMES } from '../../app/shared/ui/themes/packages.ts';
import { SURFACES, Stage } from '../../scripts/theme-surfaces.ts';
import { until } from '../support/wait.ts';

const surface = (id: string) => SURFACES.find((s) => s.id === id)!;
const PAGES = { archive: 'Archived Tabs', media: 'Media', downloads: 'Downloads', easels: 'Easels', routing: 'Link Routing', boosts: 'Boosts' };
/** Where a theme says a page's things otherwise, and why. */
const OTHERWISE: Record<string, Record<string, string>> = {
  easels: { nextstep: 'icons side by side, as its File Viewer has them' },
};

/** What stands on the Library's page now, as numbers. */
const measure = (stage: Stage, label = '') => stage.page.evaluate((label) => {
  const roots = [document, ...(window as any).__roots] as ParentNode[];
  const all = (sel: string) => roots.flatMap((r) => [...r.querySelectorAll<HTMLElement>(sel)]).filter((e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.opacity !== '0'; });
  const at = (e?: Element | null) => { if (!e) return null; const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }; };
  // (The words' own room, whatever box they are in.)
  const words = (e: Node) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect(); };
  const own = (sel: string) => all(sel).filter((e) => (e.getRootNode() as ShadowRoot).host?.matches?.('[data-activity], [data-library-content]'));
  const fields = all('.library .lib-search'), input = fields[0]?.querySelector('input') ?? null;
  const pen = document.createElement('canvas').getContext('2d')!;
  let hint = null;
  if (input) { const s = getComputedStyle(input); pen.font = s.font; hint = { left: input.getBoundingClientRect().left + parseFloat(s.paddingLeft) + parseFloat(s.borderLeftWidth), focus: input.matches(':focus'), needs: pen.measureText(input.placeholder).width, has: input.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) }; }
  const main = all('.library')[0]?.getBoundingClientRect();
  // (The page's name, said by the theme: in its head, not in the rail.)
  const name = all('.library *').find((e) => !e.children.length && !e.closest('button, .lib-rail, [data-library-content]') && e.textContent!.trim() === label);
  const cut = own('footer button, nav button, form button, .empty button, .empty strong, .empty small').filter((e) => words(e).width > e.getBoundingClientRect().width + 1).map((e) => e.textContent!.trim());
  const empty = own('.empty')[0], list = empty?.parentElement;
  const parts = own('form :is(input, select, button)').map((e) => e.getBoundingClientRect());
  const over = parts.some((a, i) => parts.slice(i + 1).some((b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5));
  // What's in one line overlaps on the vertical axis, even with buttons of different heights.
  const lines = (elements: HTMLElement[], column = false) => {
    const boxes = elements.map((e) => e.getBoundingClientRect());
    let edge = -Infinity, count = 0;
    for (const box of boxes) {
      if ((column ? box.left : box.top) >= edge) count++;
      edge = column ? box.right : box.bottom;
    }
    return count;
  };
  const rail = all('.library .lib-rail, .library .lib-sections')[0]?.getBoundingClientRect();
  const cutOff = all('.library .lib-section').filter((e) => {
    const r = e.getBoundingClientRect();
    return rail && (r.bottom > rail.bottom + 1 || r.top < rail.top - 1);
  }).map((e) => e.getAttribute('data-icon'));
  const field = fields[0]?.getBoundingClientRect();
  const covered = field && all('.library .window-controls, .library .window-controls > button').some((e) => {
    const r = e.getBoundingClientRect();
    return r.left < field.right && r.right > field.left && r.top < field.bottom && r.bottom > field.top;
  });
  const day = all('.library .lib-list .lib-day')[0] ?? own('section > h3')[0];
  const rows = [...all('.library .lib-list .lib-row'), ...own('.row, .item, main > section.ui-row')], row = rows[0], title = row?.querySelector('.lib-title, strong') ?? row?.querySelector('span'), picture = row?.querySelector('.fav, .avatar, b, i');
  const pic = picture && !picture.closest('label') ? at(picture) : null, tile = own('.grid > button')[0];
  return {
    fields: fields.length, field: fields[0] ? { ...at(fields[0])!, over: main ? Math.max(at(fields[0])!.left + at(fields[0])!.width - main.right, main.left - at(fields[0])!.left) : 0 } : null, hint,
    name: name ? { left: words(name).left, center: words(name).left + words(name).width / 2, top: words(name).top } : null, cut, cutOff, covered,
    empty: empty && list ? { pictures: own('.empty svg').length + ['::before', '::after'].filter((p) => { const s = getComputedStyle(empty, p); return s.content !== 'none' && parseFloat(s.width) > 24 && parseFloat(s.height) > 24; }).length, scrolls: list.scrollHeight - list.clientHeight } : null,
    foot: own('footer .ui-tab').map((e) => at(e)!), over, footLines: lines(own('footer button')), navLines: lines(own('nav > *')), ranges: lines(all('.library .lib-range'), !!all('.library .nx-lib').length),
    day: day ? words([...day.childNodes].find((n) => n.textContent?.trim()) ?? day).left : null, title: title ? words(title).left : null, letters: title ? ((t) => `${t.fontSize}/${t.fontWeight}`)(getComputedStyle(title)) : null, picture: pic && pic.left + pic.width / 2, tile: tile ? at(tile)!.left : null,
    pitch: rows.slice(1).map((r, i) => r.getBoundingClientRect().top - rows[i].getBoundingClientRect().top).sort((a, b) => a - b)[0] ?? null,
  };
}, label);
type Seen = Awaited<ReturnType<typeof measure>>;
const near = (a: number, b: number, by = 2) => Math.abs(a - b) <= by;

async function check(browser: Browser, id: string) {
  const stage = await Stage.open(browser, id, 'light'), off: string[] = [];
  const on = async (which: string) => { await surface(`library-${which}`).draw(stage); await stage.still(1); return measure(stage, PAGES[which as keyof typeof PAGES]); };
  try {
    const seen = new Map<string, Seen>();
    for (const page of Object.keys(PAGES)) seen.set(page, await on(page));
    const first = seen.get('archive')!, field = first.field!;
    assert.ok(field, 'the archive\'s search');
    for (const [page, m] of seen) {
      const f = m.field, says = (what: string, is: number | null | undefined, was: number | null | undefined, by = 1.5) => { if (is != null && was != null && !near(is, was, by)) off.push(`${page}: ${what} at ${is}, the archive's at ${was}`); };
      if (m.footLines > 1) off.push(`${page}: the foot's buttons are in ${m.footLines} rows`);
      if (m.over) off.push(`${page}: a rule's fields are on one another`);
      if (m.fields !== 1 || !f) { off.push(`${page}: ${m.fields} fields`); continue; }
      says('the field starts', f.left, field.left, 0.6);
      says('the field\'s top is', f.top, field.top, 0.6);
      says('the field\'s foot is', f.top + f.height, field.top + field.height, 0.6);
      // (The archive's has its Filter beside it.)
      if (page !== 'archive') { const file = seen.get('downloads')!.field!; if (!near(f.left + f.width, file.left + file.width, 0.6)) off.push(`${page}: the field ends at ${f.left + f.width}, the downloads' at ${file.left + file.width}`); }
      if (f.over > 0.5) off.push(`${page}: the field goes ${f.over} px past the Library's edge`);
      if (!m.hint?.focus) off.push(`${page}: search lacks focus`);
      says('the search text starts', m.hint?.left, first.hint?.left, 0.6);
      if (m.hint && m.hint.needs > m.hint.has + 0.5) off.push(`${page}: its hint needs ${m.hint.needs}, has ${m.hint.has}`);
      if (!m.name !== !first.name) off.push(`${page}: its name is ${m.name ? '' : 'not '}said, the archive's is${first.name ? '' : 'n\'t'}`);
      const anchor = ['adwaita', 'one-ui', 'nextstep', 'platinum', 'dos'].includes(id) ? 'center' : 'left';
      says('its name is', m.name?.[anchor], first.name?.[anchor], 0.6);
      says('its name\'s top is', m.name?.top, first.name?.top, 0.6);
      if (OTHERWISE[page]?.[id]) continue;
      // (Over pictures a day may begin where they do.)
      if (!(m.tile !== null && near(m.day ?? 0, m.tile, 1.5))) says('a day\'s words begin', m.day, first.day);
      if (m.letters && m.letters !== first.letters) off.push(`${page}: a row's name is ${m.letters}, the archive's ${first.letters}`);
      // (A rule has no picture: its words begin where the others' pictures or days do.)
      if (page !== 'routing') { says('a row\'s words begin', m.title, first.title); if (!['duolingo', 'linear'].includes(id)) says('a row\'s picture is', m.picture, first.picture); }
      else if (m.title !== null && (m.title < Math.min(first.picture!, first.day!) - 20 || m.title > first.title! + 1)) off.push(`routing: a rule's words begin at ${m.title}, the archive's pictures at ${first.picture}`);
      if (['easels', 'boosts'].includes(page) && m.pitch !== null) { const file = seen.get('downloads')!.pitch!; if (!near(m.pitch, file, 10)) off.push(`${page}: a row is ${m.pitch} high, a download ${file}`); }
    }
    for (const page of ['media', 'downloads', 'easels', 'routing', 'boosts'].map((p) => `${p}-empty`).concat('media-ask', 'downloads-ask', 'downloads-refused', 'downloads-none')) {
      const m = await on(page);
      seen.set(page, m);
      if (!m.empty) off.push(`${page}: no words for it`);
      else { if (m.empty.pictures > 1) off.push(`${page}: ${m.empty.pictures} pictures`); if (m.empty.scrolls > 0) off.push(`${page}: scrolls by ${m.empty.scrolls}`); }
    }
    const small = await on('downloads-low');
    if (small.cutOff.length) off.push(`low window: ${small.cutOff.join(', ')} outside the rail`);
    const right = await on('media-right');
    if (right.covered) off.push('the window buttons cover the search at the right');
    await on('archive-one');
    const round = await stage.page.evaluate(() => {
      const s = getComputedStyle([document, ...(window as any).__roots].flatMap((r) => [...r.querySelectorAll('.lib-list .lib-row')])[0]);
      return [s.borderTopLeftRadius, s.borderTopRightRadius, s.borderBottomRightRadius, s.borderBottomLeftRadius];
    });
    if (new Set(round).size > 1) off.push(`archive: a day's only row has corners of ${round.join(', ')}`);
    await on('archive-keys');
    if (!await stage.page.evaluate(() => document.activeElement?.matches('.lib-link') || [...(window as any).__roots].some((r) => r.activeElement?.matches('.lib-link')))) off.push('archive: the arrows find no row');
    await on('archive-hover');
    const under = await stage.page.evaluate(() => {
      const row = [document, ...(window as any).__roots].flatMap((r) => [...r.querySelectorAll('.lib-list .lib-row')] as HTMLElement[]).find((r) => r.matches(':hover'))!, tools = row.querySelector('.lib-tools');
      if (!tools) return '';
      const edge = tools.getBoundingClientRect().left;
      return [...row.querySelectorAll<HTMLElement>('.lib-title, .lib-sub')].filter((e) => {
        const r = document.createRange(), box = e.getBoundingClientRect(), s = getComputedStyle(e);
        r.selectNodeContents(e);
        const w = r.getBoundingClientRect(), t = tools.getBoundingClientRect();
        return box.width > 0 && s.visibility !== 'hidden' && w.bottom > t.top && w.top < t.bottom && Math.min(w.right, box.right - parseFloat(s.paddingRight)) > edge + 1;
      }).map((e) => e.className).join(' ');
    });
    if (under) off.push(`archive: a row's buttons are over its ${under}`);
    const options = await on('downloads-options');
    seen.set('downloads-options', options);
    if (JSON.stringify(options.foot) !== JSON.stringify(seen.get('downloads')!.foot)) off.push('the folder\'s options move the filters');
    if (options.navLines !== 1) off.push(`the folder's options are in ${options.navLines} lines`);
    const { ranges } = await on('archive-filter');
    if (ranges !== 1) off.push(`the archive's days to choose from are in ${ranges} lines`);
    for (const [page, m] of seen) if (m.cut.length) off.push(`${page}: cut: ${m.cut.join(', ')}`);
    assert.deepEqual(off, []);
  } finally { await stage.close(); }
}

for (const [, engine] of enginesInScope([['webkit', webkit]] as const)) {
  test('in every theme: the Library\'s pages have their field, their name and their rows at one place, nothing cut, one picture where there is nothing', { skip: absent(engine), concurrency: 2 }, async (t) => {
    const browser = await engine.launch({ headless: true });
    try {
      // (Two at a time: over twenty pages for each theme.)
      const themes = [...themesInScope(PACKAGE_THEMES.map((id) => [id, themeDir(id)] as const))];
      await Promise.all(themes.map(([id]) => t.test(id, () => check(browser, id))));
    } finally { await browser.close(); }
  });
  test('the Library by the keys: Enter opens what was found, the arrows walk the rows, Delete takes one out and offers it back', { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const stage = await Stage.open(browser, 'arcadia', 'light'), { page } = stage;
      const on = async (which: string) => { await surface(`library-${which}`).draw(stage); await stage.still(); await page.evaluate(() => { (window as any).__rt.host.sent.length = 0; }); };
      const sent = (type: string) => page.evaluate((type) => (window as any).__rt.host.sent.filter((s: any) => s.type === type).map((s: any) => s.payload), type);
      // The words of what has the keys, or its name.
      const keysAt = () => page.evaluate(() => { let e = document.activeElement; for (const r of (window as any).__roots) if (r.activeElement && !r.activeElement.shadowRoot) e = r.activeElement; return e?.getAttribute('aria-label') || e?.textContent?.trim() || ''; });

      // ---- the archive ----
      await on('archive');
      const [first, second] = await page.locator('.library .lib-link').evaluateAll((all) => all.slice(0, 2).map((e) => e.textContent!.trim()));
      await page.keyboard.press('Enter');
      assert.deepEqual(await sent('restoreArchive'), [], 'nothing typed: Enter opens nothing');
      await page.keyboard.press('ArrowDown');
      assert.equal(await keysAt(), first);
      await page.keyboard.press('ArrowDown');
      assert.equal(await keysAt(), second);
      await page.keyboard.press('ArrowUp');
      await page.keyboard.press('Delete');
      assert.equal((await sent('removeArchive')).length, 1, 'taken out');
      assert.equal(await keysAt(), second, 'the keys go to the next one');
      await page.keyboard.press('Enter');
      assert.equal((await sent('restoreArchive')).length, 1, 'opened');
      await on('archive');
      await page.keyboard.insertText('ferry');
      await until(async () => await page.locator('.library .lib-link').count() === 1, { what: 'the one found' });
      await page.keyboard.press('Enter');
      assert.equal((await sent('restoreArchive')).length, 1, 'Enter opens the first found');

      // ---- the rules ----
      await on('routing');
      assert.equal(await keysAt(), 'Find or add a site…', 'the field has the keys at once');
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Delete');
      assert.deepEqual((await sent('removeAirTrafficRule')).map((p: any) => [p.ruleId, p.undo.words]), [['r1', 'Removed Rule for *.forge.example']]);

      // ---- a file: there to open, never to delete ----
      await on('downloads');
      await page.keyboard.press('ArrowDown');
      const file = await keysAt();
      await page.keyboard.press('Delete');
      assert.equal(await keysAt(), file);
      await stage.close();
    } finally { await browser.close(); }
  });
  test('the Library keeps the keys where they are: in its field as a section comes, on a file as the folder is read again', { skip: absent(engine) }, async () => {
    const browser = await engine.launch({ headless: true });
    try {
      const stage = await Stage.open(browser, 'arcadia', 'light'), { page } = stage;
      const on = async (which: string) => { await surface(`library-${which}`).draw(stage); await stage.still(); };
      const keysAt = () => page.evaluate(() => { let e = document.activeElement; for (const r of (window as any).__roots) if (r.activeElement && !r.activeElement.shadowRoot) e = r.activeElement; return e?.getAttribute('aria-label') || e?.querySelector('strong')?.textContent || e?.textContent?.trim() || ''; });
      const said = () => page.evaluate(() => [...(window as any).__roots].map((r) => r.querySelector('.docked footer output')?.textContent).find(Boolean) ?? '');

      // ---- its first section: the field has the keys before the folders have answered, and what's typed stays in it ----
      await on('media');
      assert.equal(await keysAt(), 'Search Media…');
      await page.keyboard.insertText('tram');
      await until(() => page.evaluate(() => [...(window as any).__roots].some((r) => r.querySelectorAll('.grid > button').length === 1)), { what: 'the one found' });
      assert.equal(await keysAt(), 'Search Media…');

      // ---- a picture that's gone since: said, and still said once the folders are read again ----
      await on('media');
      await page.evaluate(() => { const { host } = (window as any).__rt, send = host.send; host.send = async (type: string, p: any) => (type === 'media' && p?.open ? { ok: false } : send(type, p)); });
      await page.locator('.library').first().hover({ position: { x: 5, y: 5 } });
      await page.evaluate(() => [...(window as any).__roots].map((r) => r.querySelector('.grid > button')).find(Boolean).click());
      await until(async () => await said() === 'That file isn\u2019t there any more.', { what: 'the words for it' });

      // ---- the folder read again with a new file in it: the keys stay on the one they were on ----
      await on('downloads');
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('ArrowDown');
      const file = await keysAt();
      assert.match(file, /\.(pdf|zip|wav|png)$/);
      await page.evaluate(() => {
        const w = window as any, { host } = w.__rt, send = host.send;
        host.send = async (type: string, p: any) => { const res = await send(type, p); return type === 'downloads' && res?.rows ? { ...res, rows: [{ ...res.rows[0], id: 'new', title: 'Just come.pdf' }, ...res.rows] } : res; };
        const later = Date.now() + 2100; // past the folder's two-second refresh interval on the sheet's held clock
        Date.now = () => later;
        window.dispatchEvent(new Event('focus'));
      });
      await until(() => page.evaluate(() => [...(window as any).__roots].some((r) => /Just come/.test(r.querySelector('.docked section')?.textContent ?? ''))), { what: 'the new file' });
      assert.equal(await keysAt(), file);

      await on('downloads-many');
      assert.match(await page.locator('.docked [data-coming]').first().innerText(), /37%/);
      await page.keyboard.press('ArrowDown');
      assert.match(await keysAt(), /\.(pdf|zip|wav|png)$/, 'skip a file that cannot be opened yet');

      // ---- a long archive scrolled: the arrow goes to what can be seen, not back to its start ----
      await on('archive-many');
      const top = await page.locator('.library .lib-list').first().evaluate((list) => { list.scrollTop = 900; return list.scrollTop; });
      assert.ok(top > 800, 'it scrolls');
      await stage.still();
      await page.locator('.library .lib-search input').first().focus();
      await page.keyboard.press('ArrowDown');
      const row = await page.evaluate(() => { const e = document.activeElement!.getRootNode() === document ? [...(window as any).__roots].map((r) => r.activeElement).find((e) => e?.matches('.lib-link')) ?? document.activeElement! : document.activeElement!, list = e.closest('.lib-list')!; return { link: e.matches('.lib-link'), at: e.getBoundingClientRect().top - list.getBoundingClientRect().top, scrolled: list.scrollTop }; });
      assert.ok(row.link && row.at > -2 && row.at < 90 && row.scrolled > top - 60, JSON.stringify(row));
      await stage.close();
    } finally { await browser.close(); }
  });
}
