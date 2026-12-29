// What a person can change about each built-in theme (docs/THEME-STORE.md §4; ui/theme-options.ts), drawn in both engines:
// every value of every option, a theme's own ones too (ui/theme-own-options.ts), changes what its theme draws, by as much as it says; the biggest type fits the lowest rows;
// what's written stays as easy to read, whatever the accent and however much of a space's color; and with all of it put
// back the theme is drawn exactly as it was. An option that does nothing: said with the name it finds a theme's numbers by,
// and first of all which of a look's own parts lost it (scripts/look-options.ts). What's kept, and of what: tests/theme-options.test.ts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium, webkit, type Page } from 'playwright';
import { absent, enginesInScope } from './engines.ts';
import { harnessScript, themeDir, themeForPage, themesInScope } from './package.ts';
import { PACKAGE_THEMES } from '../../app/shared/ui/themes/packages.ts';
import { optionKey, themeOptions, type OptionId } from '../../app/shared/ui/theme-options.ts';
import { ownOptions } from '../../app/shared/ui/theme-own-options.ts';
import { builtinThemeCss } from '../../scripts/build.ts';
import { findsFor, optionsLostBy } from '../../scripts/look-options.ts';
import { sampleState } from '../../app/shared/ui/theme-store/sample.ts';
import { scaled } from '../support/wait.ts';
import type { Harness } from './harness.ts';
declare const T: Harness;

const ENGINES = [['webkit', webkit], ['chromium', chromium]] as const;
const script = harnessScript();
const EVERY = PACKAGE_THEMES.map((id) => [id] as const);
type Values = Partial<Record<OptionId, string | number>>;
/** One theme's own, which are drawn in what floats too (ui/theme-own-options.ts). */
const COLORED = ['palette', 'daylight', 'front', 'tilecolor', 'glass', 'sites', 'button', 'header'];
type Drawn = {
  /** Everything drawn: where, how big, in what color, type and corners. */
  all: string,
  rows: { top: number, height: number, radius: number }[], titles: { size: number, face: string, cut: number }[],
  tiles: number[], page: { left: number, right: number, top: number, bottom: number }, ground: string,
};

/** The theme's window with the sample library in it: rows, a folder, favorites, something playing. */
async function windowOf(page: Page, id: string) {
  await page.evaluate(([pkg, name]) => T.loadBuiltin(pkg, name), [themeForPage(themeDir(id)), id] as const);
  await page.evaluate((state) => {
    T.mountRuntime({ container: 'document', width: innerWidth, height: innerHeight, mode: 'windowed', appWindow: true,
      platform: { browser: 'safari', os: 'mac', app: true, features: { spaceThemes: true, nestedTabs: true } }, prepare: (m: any) => { m.state = state; } } as any);
  }, sampleState(id));
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}
/** The window once it has stopped changing: a color fades, a face comes in. */
async function still(page: Page): Promise<Drawn> {
  let was = await drawn(page);
  for (let i = 0; i < 40; i++) {
    await page.evaluate(() => new Promise<void>((done) => { requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(() => done()))); }));
    const now = await drawn(page);
    if (now.all === was.all) return now;
    was = now;
  }
  return was;
}
/** The library's answer to options changed on the theme's page: its settings, and the space's color if one's given. */
const give = (page: Page, id: string, values: Values, color?: string) => page.evaluate(([theme, own, c]) => {
  const { host } = (window as any).__rt;
  const s = host.getState();
  host.setState({ ...s, settings: { ...s.settings, themes: { [theme]: own } }, spaces: c ? s.spaces.map((x: any) => ({ ...x, color: c })) : s.spaces });
  return new Promise<void>((done) => { requestAnimationFrame(() => requestAnimationFrame(() => done())); });
}, [id, Object.fromEntries(Object.entries(values).map(([k, v]) => [optionKey(k as OptionId), v])), color ?? null] as const);

const drawn = (page: Page): Promise<Drawn> => page.evaluate(() => {
  const all = (s: string): HTMLElement[] => [document, ...[...document.querySelectorAll('*')].flatMap((e) => (e.shadowRoot ? [e.shadowRoot] : []))].flatMap((r) => [...r.querySelectorAll<HTMLElement>(s)]).filter((e) => e.getClientRects().length);
  const box = (e: Element) => e.getBoundingClientRect();
  const n = (v: number) => Math.round(v * 10) / 10;
  const says = (c: CSSStyleDeclaration) => [c.fontSize, c.fontFamily, c.color, c.backgroundColor, c.backgroundImage, c.borderTopColor, c.borderTopLeftRadius, c.boxShadow, c.fill].join('|');
  const rows = all('.margin-sidebar .tab, .sidebar .tab, m-sidebar .tab, .tab').filter((e) => box(e).height > 0);
  const page = all('m-page')[0];
  const root = page.closest<HTMLElement>('[data-sidebar]') ?? page.parentElement!;
  const p = box(page);
  return {
    all: all('*').map((e) => { const r = box(e); return [e.localName, n(r.left), n(r.top), n(r.width), n(r.height), says(getComputedStyle(e)), says(getComputedStyle(e, '::before')), says(getComputedStyle(e, '::after'))].join(); })
      // (What Margin draws under it, Liquid Glass's silk, by the colors of its folds: they have more of the space's with more of it chosen.)
      .concat(T.rtBackground().sets.map((s) => s.art.join())).join('\n'),
    rows: rows.map((e) => ({ top: box(e).top, height: n(box(e).height), radius: parseFloat(getComputedStyle(e).borderTopLeftRadius) })),
    titles: rows.map((e) => e.querySelector<HTMLElement>('.title') ?? e).map((e) => { const c = getComputedStyle(e); return { size: parseFloat(c.fontSize), face: c.fontFamily, cut: (parseFloat(c.lineHeight) || parseFloat(c.fontSize) * 1.2) - box(e).height }; }),
    // (One UI's are apps on a taskbar as high as ever: wider, with a bigger icon.)
    tiles: all('.favorite-tile, .fav').map((e) => n(e.closest('.one-ui') ? box(e).width : box(e).height)).filter((h) => h > 20),
    page: { left: n(p.left), right: n(innerWidth - p.right), top: n(p.top), bottom: n(innerHeight - p.bottom) },
    ground: [root, ...root.querySelectorAll<HTMLElement>('.frame, .margin-sidebar, .ground')].map((e) => getComputedStyle(e).backgroundColor).join(),
  };
});
/** Something that shows the accent on top: the command bar, then Margin's question with its main button. */
const showing = (page: Page, what: 'palette' | 'prompt' | null) => page.evaluate((w) => {
  const { runtime } = (window as any).__rt;
  runtime.closePalette();
  runtime.setUi({ prompt: w === 'prompt' ? { id: 'x', title: 'Remove theme', text: 'Remove it?', actions: [{ id: 'go', label: 'Use Theme', primary: true }, { id: 'cancel', label: 'Cancel' }] } : null });
  if (w === 'palette') runtime.openPalette({ newTab: false });
  return new Promise<void>((done) => { requestAnimationFrame(() => requestAnimationFrame(() => done())); });
}, what);

/** Every line of words on screen, with how far its color is from what's painted behind it (WCAG's ratio). */
async function contrasts(page: Page, what: 'palette' | 'prompt' | null): Promise<Record<string, number>> {
  const shot = (await page.screenshot({ type: 'png' })).toString('base64');
  return page.evaluate(async ([data, over]) => {
    const img = await createImageBitmap(await (await fetch(`data:image/png;base64,${data}`)).blob());
    const canvas = document.createElement('canvas');
    canvas.width = img.width; canvas.height = img.height;
    const g = canvas.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(img, 0, 0);
    const lum = (p: ArrayLike<number>) => { const [r, gr, b] = [p[0], p[1], p[2]].map((v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * gr + 0.0722 * b; };
    const dot = document.createElement('canvas').getContext('2d', { willReadFrequently: true })!;
    const all = (s: string): HTMLElement[] => [document, ...[...document.querySelectorAll('*')].flatMap((e) => (e.shadowRoot ? [e.shadowRoot] : []))].flatMap((r) => [...r.querySelectorAll<HTMLElement>(s)]);
    const out: Record<string, number> = {};
    for (const e of all('.title, .label, button, [role=option] *')) {
      const words = [...e.childNodes].filter((x) => x.nodeType === 3 && x.nodeValue!.trim());
      if (!words.length || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true } as never)) continue;
      const range = document.createRange();
      range.selectNodeContents(words[0]);
      const r = range.getBoundingClientRect(), x = Math.max(0, Math.round(r.left)), y = Math.max(0, Math.round(r.top)), w = Math.min(Math.round(r.width), innerWidth - x), h = Math.min(Math.round(r.height), innerHeight - y);
      if (w < 8 || h < 8 || e.closest('[disabled],[aria-disabled=true]')) continue;
      const seen = (at: number) => { const top = document.elementFromPoint(at, y + h / 2), in_ = top?.shadowRoot?.elementFromPoint(at, y + h / 2) ?? top; return !in_ || e.contains(in_) || in_.contains(e); };
      if (![x + 2, x + w / 2, x + w - 2].every(seen)) continue; // (behind what's on top)
      if (over && !e.closest(over)) continue; // (beside it, under its dim)
      // The color painted most there is what the words are on (near ones as one: over a soft light no two are the same, and
      // the words' own would be the most).
      const px = g.getImageData(x, y, w, h).data, count = new Map<number, number[]>();
      for (let i = 0; i < px.length; i += 4) {
        const k = ((px[i] >> 4) << 8) | ((px[i + 1] >> 4) << 4) | (px[i + 2] >> 4), c = count.get(k) ?? [0, 0, 0, 0];
        c[0]++; c[1] += px[i]; c[2] += px[i + 1]; c[3] += px[i + 2];
        count.set(k, c);
      }
      const [n, ...sum] = [...count.values()].sort((a, b) => b[0] - a[0])[0], paper = sum.map((v) => Math.round(v / n));
      dot.fillStyle = `rgb(${paper.join()})`; dot.fillRect(0, 0, 1, 1);
      dot.fillStyle = getComputedStyle(e).webkitTextFillColor || getComputedStyle(e).color; dot.fillRect(0, 0, 1, 1);
      const a = lum(dot.getImageData(0, 0, 1, 1).data), b = lum(paper);
      out[`${e.className || e.localName} “${words[0].nodeValue!.trim().slice(0, 24)}”`] = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    }
    return out;
  }, [shot, what && `.${what}`] as const);
}

for (const [name, engine] of enginesInScope(ENGINES)) {
  test(`each built-in theme's options, drawn, in ${name}`, { skip: absent(engine) }, async (t) => {
    const browser = await engine.launch();
    t.after(() => browser.close());
    const themes = themesInScope(EVERY).map(([id]) => id);
    // (Four at a time, each in a page of its own: a window drawn some fifty times is most of the time it takes.)
    const queue = [...themes], found = new Map<string, string[]>();
    await Promise.all(Array.from({ length: Math.min(4, queue.length) }, async () => {
      const page = await browser.newPage({ viewport: { width: 1000, height: 700 }, reducedMotion: 'reduce', colorScheme: 'light' });
      page.setDefaultTimeout(scaled(8000));
      page.on('pageerror', (e) => found.get(now)?.push(`an error: ${e.message}`));
      await page.route('**/*', (r) => r.abort());
      await page.setContent('<!doctype html><html><head><meta charset="utf-8"></head><body style="margin:0"></body></html>');
      await page.addScriptTag({ content: script });
      let now = '';
      for (let id = queue.shift(); id; id = queue.shift()) {
        now = id;
        const wrong: string[] = [];
        found.set(id, wrong);
        const ok = (is: unknown, says: string) => { if (!is) wrong.push(says); };
        wrong.push(...optionsLostBy(id, builtinThemeCss(id)));
        await page.emulateMedia({ colorScheme: 'light' });
        await windowOf(page, id);
        await give(page, id, {});
        const own = await still(page);
        if (own.rows.length < 3 || own.page.right < 0) { wrong.push(`its window isn't drawn, or its rows have lost the class "tab": ${own.rows.length} rows, the page ${JSON.stringify(own.page)} from the edges`); continue; }
        const options = themeOptions(id);
        // (Transit's rows get thinner from the seventeenth tab on: enough of them to see.)
        const many = (on: boolean) => page.evaluate((x) => {
          const { host } = (window as any).__rt, s = host.getState(), tabs = { ...s.tabs }, tabSpace = { ...s.tabSpace };
          for (let id = 900; id < 924; id++) if (x) { tabs[id] = { ...tabs[101], id, index: id }; tabSpace[id] = 'home'; } else { delete tabs[id]; delete tabSpace[id]; }
          host.setState({ ...s, tabs, tabSpace });
        }, on);
        const note = ok;
        for (const o of options) {
          const ok = (is: unknown, says: string) => note(is, `${says}. “${o.name}” finds ${findsFor(id, o.id)}`);
          const values = o.kind === 'px' ? [o.min!, o.max!] : o.kind === 'accent' ? [] : o.choices!.map((c) => c.value).filter((v) => v !== null);
          if (o.id === 'thinner') await many(true);
          // (Omarchy's tiles have a border of 2 round them, the room outside it.)
          if (o.id === 'gap') ok(Math.abs(own.page.right - (String(id) === 'omarchy' ? 2 : 0) - o.own!) <= 1, `gap: the page is ${own.page.right} from the window's edge, and theme-options.ts GAPS says ${o.own}`);
          // (A palette for the dark, Omarchy's, is seen in the dark; Mac OS 9's highlight, the color of what's chosen in a list, in the command bar's.)
          const night = /when it’s dark$/.test(o.name);
          if (night) await page.emulateMedia({ colorScheme: 'dark' });
          if (o.id === 'highlight') await showing(page, 'palette');
          // (A big name is a small one already in a window under 820 px high, as this one is: chosen in a higher one.)
          const high = o.id === 'name';
          if (high) await page.setViewportSize({ width: 1000, height: 860 });
          const before = night || high ? (await give(page, id, {}), await still(page)) : ['thinner', 'highlight'].includes(o.id) ? (await give(page, id, {}), await drawn(page)) : own;
          // (Macintosh's desktop has its pattern from the space's color, the sample's gray: each one over a space with another.)
          const patterned = String(id) === 'macintosh' && o.id === 'pattern';
          for (const value of values) {
            const other = patterned ? (await give(page, id, {}, value === 'rain' ? '#0984e3' : '#e17055'), await drawn(page)) : before;
            await give(page, id, { [o.id]: value });
            const it = await drawn(page), at = `${o.id} ${value}`;
            // (macOS's own clear glass is drawn by the system: nothing to see in an engine without it, but its rule is found, optionsLostBy above.)
            const theirs = at === 'glass clear' && !await page.evaluate(() => CSS.supports('-apple-visual-effect', '-apple-system-glass-material'));
            if (value !== o.own && !theirs) ok(it.all !== other.all, `${at}: nothing changed`);
            if (o.id === 'thinner') ok(it.rows[0].height > before.rows[0].height * 1.2, `${at}: a row of many ${before.rows[0].height} → ${it.rows[0].height}`);
            const times = (a: number, b: number) => a / b;
            if (o.id === 'text') {
              const k = { small: 0.92, large: 1.1, larger: 1.2 }[value as 'small'];
              const least = (d: Drawn) => Math.min(...d.titles.map((x) => x.size)); // (Mondrian's first page is a title)
              ok(Math.abs(least(it) - least(own) * k) < 0.11, `${at}: a row's words ${least(own)} → ${least(it)}`);
            }
            if (o.id === 'rows') ok(value === 'compact' ? times(it.rows[0].height, own.rows[0].height) < 0.93 : times(it.rows[0].height, own.rows[0].height) > 1.1, `${at}: a row ${own.rows[0].height} → ${it.rows[0].height}`);
            if (o.id === 'tiles') ok(value === 'small' ? times(it.tiles[0], own.tiles[0]) < 0.9 : times(it.tiles[0], own.tiles[0]) > 1.15, `${at}: a favorite ${own.tiles[0]} → ${it.tiles[0]}`);
            if (o.id === 'corners' && value === 'square') ok(it.rows.every((r) => r.radius === 0), `${at}: a row's corner ${it.rows[0].radius}`);
            if (o.id === 'font') ok(it.titles[0].face !== own.titles[0].face, `${at}: still in ${it.titles[0].face}`);
            // (Where Margin.app puts the web page's window: told, not only drawn.)
            if (o.id === 'gap') {
              const told = await page.evaluate(() => { const l = T.rtLayouts().at(-1); return l ? { left: l.left, right: l.right, top: l.top, bottom: l.bottom } : null; });
              ok(told && (['left', 'right', 'top', 'bottom'] as const).every((k) => Math.abs(told[k]! - it.page[k]) <= 2), `${at}: the app was told ${JSON.stringify(told)}, the page is ${JSON.stringify(it.page)} from the edges`);
            }
            // (Over a look's bar along the window's bottom, Windows 7's taskbar.)
            const foot = o.id === 'gap' ? parseFloat(await page.evaluate(() => T.rtVars(['--k-foot'])?.['--k-foot'] ?? '')) || 0 : 0;
            if (o.id === 'gap') ok(Math.abs(it.page.right - Number(value)) <= 2 && Math.abs(it.page.bottom - foot - Number(value)) <= 4, `${at}: the page is ${JSON.stringify(it.page)} from the window's edges`);
            if (o.id === 'tint') ok(it.all !== own.all, `${at}: the same ground`);
          }
          if (patterned) { await windowOf(page, id); await give(page, id, {}); }
          if (o.id === 'thinner') await many(false);
          if (high) await page.setViewportSize({ width: 1000, height: 700 });
          if (night) await page.emulateMedia({ colorScheme: 'light' });
          if (o.id === 'highlight') await showing(page, null);
        }
        // The accent: seen in the command bar or on a main button, if not on the window itself.
        const seen: Record<string, string[]> = {};
        for (const accent of [null, ...(options.find((o) => o.id === 'accent')!.choices!.some((c) => c.value === 'space') ? ['space'] : []), '#d63031']) {
          await give(page, id, accent ? { accent } : {}, '#0a8f5b');
          for (const what of [null, 'palette', 'prompt'] as const) { await showing(page, what); (seen[String(accent)] ??= []).push((await drawn(page)).all); }
          await showing(page, null);
        }
        for (const [accent, all] of Object.entries(seen)) if (accent !== 'null') ok(all.some((x, i) => x !== seen.null[i]), `accent ${accent}: nothing changed. It finds ${findsFor(id, 'accent')}`);
        // The biggest type in the lowest rows, and all of them together: a row's words whole, no row over the next.
        for (const values of [{ text: 'larger', rows: 'compact', tiles: 'small', font: 'serif' }, { text: 'larger', rows: 'roomy', tiles: 'large', font: 'mono', corners: 'more', gap: 28, shadow: 'deep', tint: 'most' }, { text: 'small', rows: 'compact', corners: 'square', gap: 6, shadow: 'none', tint: 'more' }] as Values[]) {
          await give(page, id, values);
          const it = await drawn(page), at = JSON.stringify(values);
          const line = Math.min(...it.rows.map((r) => r.height));
          ok(it.titles.every((x) => x.cut <= 2 && x.size * 1.15 <= line), `${at}: words cut: ${JSON.stringify(it.titles)} in ${line}`);
          const down = it.rows.sort((a, b) => a.top - b.top);
          ok(down.every((r, i) => !i || r.top >= down[i - 1].top + down[i - 1].height - 1.5 || r.top === down[i - 1].top), `${at}: a row over the next: ${JSON.stringify(down)}`);
        }
        // All put back: as it was, to the last number.
        await windowOf(page, id);
        const mine = options.filter((o) => o.id !== 'scheme' && ownOptions(id).some((x) => x.id === o.id)), last = Object.fromEntries(mine.map((o) => [o.id, o.choices!.filter((c) => c.value !== null).at(-1)!.value!])) as Values;
        await give(page, id, { text: 'larger', gap: 20, tint: 'most', accent: '#d63031', corners: 'less', shadow: 'soft', rows: 'roomy', ...last });
        await give(page, id, {});
        const back = await still(page);
        // (All but a look's own clock, NeXTSTEP's and Windows XP's: that has gone on meanwhile.)
        const lines = (d: Drawn) => d.all.split('\n').filter((x) => !x.startsWith('time,'));
        if (lines(back).join('\n') !== lines(own).join('\n')) { const a = lines(own), b = lines(back), i = a.findIndex((x, n) => x !== b[n]); wrong.push(`put back, it isn't as it was: ${a[i]} → ${b[i]}`); }
        // Still read as easily, in light and dark, over a light and a dark space's color.
        for (const mode of ['light', 'dark'] as const) {
          await page.emulateMedia({ colorScheme: mode });
          for (const color of ['#ffd23f', '#1b2a6b']) {
            await give(page, id, {}, color);
            const before: Record<string, Record<string, number>> = {};
            for (const what of ['palette', 'prompt', null] as const) { await showing(page, what); before[String(what)] = await contrasts(page, what); }
            const ours = mine.filter((o) => COLORED.includes(o.id)).flatMap((o) => o.choices!.filter((c) => c.value !== null).map((c) => ({ [o.id]: c.value }) as Values));
            for (const values of [{ tint: 'most' }, { accent: '#fdcb6e' }, { accent: '#6c5ce7', tint: 'more' }, ...ours, ...(last.palette ? [{ ...last, tint: 'most' as const }] : [])] as Values[]) {
              await give(page, id, values, color);
              for (const what of values.accent || (values.palette && !values.tint) ? ['palette', 'prompt', null] as const : [null]) {
                await showing(page, what);
                const it = await contrasts(page, what);
                for (const [words, ratio] of Object.entries(it)) {
                  const was = before[String(what)][words] ?? 4.5;
                  if (ratio < Math.min(4.5, was - 0.35)) wrong.push(`${mode}, a space of ${color}, ${JSON.stringify(values)}, ${what ?? 'the window'}: ${words} ${ratio.toFixed(2)}, ${was.toFixed(2)} before`);
                }
              }
              await showing(page, null);
            }
          }
        }
      }
      await page.close();
    }));
    for (const id of themes) await t.test(id, () => assert.deepEqual(found.get(id), []));
  });
}
