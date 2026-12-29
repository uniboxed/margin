// The Library's pages, in every theme (Spaces has its own checks): what a person learns on one holds on the others. The
// field to search or type in stands at the same place on each, its name too; nothing in the bars is cut; a page with nothing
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
const PAGES = ['archive', 'media', 'downloads', 'easels', 'routing', 'boosts'];
/** Whose search is the command line at the foot: a rule's form has a second line there. */
const AT_THE_FOOT = new Set(['dos']);

/** What stands on the Library's page now, as numbers. */
const measure = (stage: Stage) => stage.page.evaluate(() => {
  const roots = [document, ...(window as any).__roots] as ParentNode[];
  const all = (sel: string) => roots.flatMap((r) => [...r.querySelectorAll<HTMLElement>(sel)]).filter((e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.opacity !== '0'; });
  const at = (e?: Element) => { if (!e) return null; const r = e.getBoundingClientRect(); return { left: r.left, top: r.top, width: r.width, height: r.height }; };
  // (The words' own room, whatever box they are in.)
  const words = (e: Element) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect(); };
  const own = (sel: string) => all(sel).filter((e) => (e.getRootNode() as ShadowRoot).host?.matches?.('[data-activity], [data-library-content]'));
  const field = all('.lib-search')[0] ?? own('input')[0] ?? all('.library input')[0];
  const input = field?.matches('input') ? field as HTMLInputElement : field?.querySelector('input') ?? null;
  const pen = document.createElement('canvas').getContext('2d')!;
  let hint = null;
  if (input) { const s = getComputedStyle(input); pen.font = s.font; hint = { needs: pen.measureText(input.placeholder).width, has: input.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight) }; }
  // Where its words start: a theme may draw its magnifier beside the field or inside its edge.
  const edge = input && getComputedStyle(input);
  const words0 = input && edge ? input.getBoundingClientRect().left + parseFloat(edge.borderLeftWidth) + parseFloat(edge.paddingLeft) : null;
  const name = own('header strong, header > span')[0], main = all('.library')[0]?.getBoundingClientRect();
  const cut = own('header button, footer button, nav button, .empty button, .empty strong, .empty small, nav small').filter((e) => words(e).width > e.getBoundingClientRect().width + 1).map((e) => e.textContent!.trim());
  const empty = own('.empty')[0], list = empty?.parentElement;
  const parts = own('form :is(input, select, button)').map((e) => e.getBoundingClientRect());
  const over = parts.some((a, i) => parts.slice(i + 1).some((b) => Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5));
  return {
    field: field ? { ...at(field)!, words: words0 ?? 0, over: main ? Math.max(at(field)!.left + at(field)!.width - main.right, main.left - at(field)!.left) : 0 } : null, hint, name: name && getComputedStyle(name).clipPath === 'none' ? { left: words(name).left, middle: (words(name).left + words(name).right) / 2, top: words(name).top } : null, cut,
    empty: empty && list ? { pictures: own('.empty svg').length + ['::before', '::after'].filter((p) => { const s = getComputedStyle(empty, p); return s.content !== 'none' && parseFloat(s.width) > 24 && parseFloat(s.height) > 24; }).length, scrolls: list.scrollHeight - list.clientHeight } : null,
    foot: own('footer .ui-tab').map((e) => at(e)!), over, rows: new Set(own('footer button').map((e) => { const r = at(e)!; return Math.round((r.top + r.height / 2) / 4); })).size,
  };
});
const near = (a: number, b: number, by = 2) => Math.abs(a - b) <= by;

async function check(browser: Browser, id: string) {
  const stage = await Stage.open(browser, id, 'light'), off: string[] = [];
  const on = async (which: string) => { await surface(`library-${which}`).draw(stage); await stage.still(); return measure(stage); };
  try {
    const seen = new Map<string, Awaited<ReturnType<typeof measure>>>();
    for (const page of PAGES) seen.set(page, await on(page));
    const first = seen.get('archive')!.field!;
    assert.ok(first, 'the archive\'s search');
    for (const [page, m] of seen) {
      const f = m.field;
      if (m.rows > 1) off.push(`${page}: the foot's buttons are in ${m.rows} rows`);
      if (m.over) off.push(`${page}: a rule's fields are on one another`);
      if (page !== 'boosts' && !f) off.push(`${page}: no field`);
      if (f && !near(f.left, first.left) && !near(f.words, first.words)) off.push(`${page}: the field starts at ${f.left}, the archive's at ${first.left}`);
      if (f && !(AT_THE_FOOT.has(id) && page === 'routing') && !near(f.top + f.height / 2, first.top + first.height / 2)) off.push(`${page}: the field's middle is at ${f.top + f.height / 2}, the archive's at ${first.top + first.height / 2}`);
      if (f && f.over > 0.5) off.push(`${page}: the field goes ${f.over} px past the Library's edge`);
      // (The archive's has its Filter beside it, a rule's is a form.)
      const file = seen.get('downloads')!.field;
      if (f && file && !['archive', 'routing'].includes(page) && !near(f.left + f.width, file.left + file.width)) off.push(`${page}: the field ends at ${f.left + f.width}, the downloads' at ${file.left + file.width}`);
      if (m.hint && m.hint.needs > m.hint.has + 0.5) off.push(`${page}: its hint needs ${m.hint.needs}, has ${m.hint.has}`);
    }
    const names = [...seen].filter(([, m]) => m.name);
    for (const [page, m] of names) if (!(near(m.name!.left, names[0][1].name!.left) || near(m.name!.middle, names[0][1].name!.middle)) || !near(m.name!.top, names[0][1].name!.top)) off.push(`${page}: its name is at ${m.name!.left}, ${m.name!.top}, ${names[0][0]}'s at ${names[0][1].name!.left}, ${names[0][1].name!.top}`);
    for (const page of ['media', 'downloads', 'easels', 'routing', 'boosts'].map((p) => `${p}-empty`).concat('media-ask', 'downloads-ask', 'downloads-refused', 'downloads-none')) {
      const m = await on(page);
      seen.set(page, m);
      if (!m.empty) off.push(`${page}: no words for it`);
      else { if (m.empty.pictures > 1) off.push(`${page}: ${m.empty.pictures} pictures`); if (m.empty.scrolls > 0) off.push(`${page}: scrolls by ${m.empty.scrolls}`); }
    }
    await on('archive-one');
    const round = await stage.page.evaluate(() => {
      const s = getComputedStyle([document, ...(window as any).__roots].flatMap((r) => [...r.querySelectorAll('.lib-row')])[0]);
      return [s.borderTopLeftRadius, s.borderTopRightRadius, s.borderBottomRightRadius, s.borderBottomLeftRadius];
    });
    if (new Set(round).size > 1) off.push(`archive: a day's only row has corners of ${round.join(', ')}`);
    await on('archive-keys');
    if (!await stage.page.evaluate(() => document.activeElement?.matches('.lib-link') || [...(window as any).__roots].some((r) => r.activeElement?.matches('.lib-link')))) off.push('archive: the arrows find no row');
    await on('archive-hover');
    const under = await stage.page.evaluate(() => {
      const row = [document, ...(window as any).__roots].flatMap((r) => [...r.querySelectorAll('.lib-row')] as HTMLElement[]).find((r) => r.matches(':hover'))!, tools = row.querySelector('.lib-tools');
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
    for (const [page, m] of seen) if (m.cut.length) off.push(`${page}: cut: ${m.cut.join(', ')}`);
    assert.deepEqual(off, []);
  } finally { await stage.close(); }
}

for (const [, engine] of enginesInScope([['webkit', webkit]] as const)) {
  test('in every theme: the Library\'s pages have their field and their name at one place, nothing cut, one picture where there is nothing', { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch({ headless: true });
    try {
      // (Three at a time: twenty pages for each theme.)
      const themes = [...themesInScope(PACKAGE_THEMES.map((id) => [id, themeDir(id)] as const))];
      await Promise.all([0, 1, 2].map(async () => {
        for (let next = themes.shift(); next; next = themes.shift()) { const [id] = next; await t.test(id, () => check(browser, id)); };
      }));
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
      assert.equal(await keysAt(), 'Link pattern', 'the field has the keys at once');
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
}
