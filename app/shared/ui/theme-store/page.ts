// The theme store (docs/THEME-STORE.md): a page of Margin's own in Margin.app's window (margin://themes), as Settings
// is. Every theme on a card of its own: its picture, name and tagline; pointed at, or with the keyboard on it, the
// picture turns over to what the theme is and what can be done with it; pressed, the theme's own page.
//
// It stands in the page area, inside the theme's `<m-launcher>` (empty then), closed to the theme: a theme draws its
// colours and corners here (ui/theme-store/style.ts) and nothing else. It's made when it comes to the front and gone,
// pictures and all, when it leaves. What a person was doing in it is kept by the window (`Kept`), over a change of theme
// too: the theme chosen here is drawn round the page, which comes back at the same place, its pictures still decoded.
import type { Rt } from '../runtime.ts';
import type { LoadedTheme } from '../theme-loader.ts';
import type { ViewModel } from '../view-model.ts';
import { panelAt, panelRoot } from '../panel-root.ts';
import { arranged } from '../own-layout.ts';
import { panelTheme } from '../easel-style.ts';
import { macKeysFor, REMOVE_PREFIX, STORE_REPORT, STORE_TRY, THEME_EXPORT, THEME_SHARE, themeText, UNLINK_PREFIX } from '../settings-form.ts';
import { NEW_SPACE_THEME, newSpaceTheme, spaceThemeId, themeChoices } from '../space-theme.ts';
import { pageAccent, schemeOf } from '../theme-options.ts';
import { wearing, wornId } from '../theme-names.ts';
import { artOf, artSvg } from '../ground-art.ts';
import { wearAgain, wornRoot, type Worn } from './worn.ts';
import { themeActs } from './acts.ts';
import { STORE_STYLE, TRY_STYLE } from './style.ts';
import { createDrawings } from './drawings.ts';
import type { DrawnShot } from './drawing.ts';
import { pictureName, type PictureMode, type PictureShot } from './shots.ts';
import { themeFacts } from './facts.ts';
import { themeOptionsPart, type Child, type Props, type ResetOptions } from './options.ts';
import { FROM_WORDS, peopleWords, groupsOf, shownThemes, sidesWords, spacesByTheme, STORE_SORTS, storeThemes, type SpaceUse, type StoreTheme } from './entries.ts';

/** A picture turns once the pointer is still on it this long, or has been on it, moving, for the longer time: one only
 *  passing over, to a card further on, never turns it. */
const STILL_MS = 110;
const ON_IT_MS = 420;
/** A theme's page waits this long for that theme to be read, to come up in its look; it takes about 0.1 s. */
const READ_MS = 500;
/** ...and is read ahead once its card has turned over. */
const TURNED_MS = 600;
const SHOTS: readonly [PictureShot, string][] = [['window', 'Window'], ['sidebar', 'Sidebar'], ['palette', 'Command bar'], ['split', 'Split'], ['settings', 'Settings']];
/** …and of a theme Margin has no pictures of, drawn here (./drawing.ts). */
const DRAWN = SHOTS.slice(0, 3) as readonly [DrawnShot, string][];

/** What the window keeps of the store between two draws of it (another theme's runtime draws the next). */
type Kept = {
  /** The space the store is for; null: the one shown. */
  space: string | null,
  open: string | null, shot: PictureShot, mode: PictureMode | null,
  group: string, find: string, sort: string,
  /** The group shown before something was typed: what's typed is looked for in every group. Null: nothing typed. */
  before: string | null,
  /** How far the list, and the theme's page, are scrolled. */
  top: number, pageTop: number,
  turned: string | null, focus: string | null,
  /** The themes being tried, by the space each is drawn in: what that space had before (null: none of its own), and
   *  whether the library says it yet. */
  trying: Map<string, { theme: string, before: string | null, seen: boolean, undo: string }>,
  /** Use in Every Space just pressed: the theme, and what each space it was given to had before. */
  every: { theme: string, before: [space: string, theme: string | null][], seen: boolean, undo: string } | null,
  /** A theme's options just put back to its own: what they were, for Undo while its page is open. */
  reset: ResetOptions | null,
  images: Map<string, HTMLImageElement>,
};
const windows = new WeakMap<object, Kept>();
const keptOf = (host: object): Kept => {
  // (A still drawing, on its way in over the page: as the window has it, its own from there. A picture's element is in one place alone.)
  const window = (host as { stillOf?: object }).stillOf;
  if (window && !windows.has(host)) { const kept = keptOf(window); windows.set(host, { ...kept, focus: null, trying: new Map(kept.trying), images: new Map() }); }
  if (!windows.has(host)) windows.set(host, { space: null, open: null, shot: 'window', mode: null, group: 'all', find: '', before: null, sort: 'margin', top: 0, pageTop: 0, turned: null, focus: null, trying: new Map(), every: null, reset: null, images: new Map() });
  return windows.get(host)!;
};

type Card = { theme: StoreTheme, el: HTMLElement, pic: HTMLElement, flip: HTMLElement, front: HTMLElement, back: HTMLElement, acts: HTMLElement, cap: HTMLButtonElement, used: HTMLElement };

export function installThemeStore(rt: Rt) {
  const { doc, win, view } = rt;
  const kept = keptOf(rt.host);
  let mount: HTMLElement | null = null;
  let root: ShadowRoot | null = null;
  // The look a theme's page has on, when that isn't the window's (./worn.ts), and the page before it, fading away.
  let worn: Worn | null = null, wornFor = '';
  let leaving: { el: HTMLElement, store: HTMLElement } | null = null;
  let store: HTMLElement;
  let body: HTMLElement;
  let live: HTMLOutputElement;
  let cards = new Map<string, Card>();
  let refresh: () => void = () => {};
  let drawnFor = '';
  let away = false; // (taken down with its theme: what was kept isn't this page's to clear)

  const h = <K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...kids: Child[]): HTMLElementTagNameMap[K] => {
    const el = doc.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (typeof v === 'function') el.addEventListener(k, v);
      else if (v != null && v !== false) el.setAttribute(k, v === true ? '' : String(v));
    }
    // (Reached with Tab whether or not the Mac's Keyboard Navigation is on: WebKit skips a button otherwise.)
    if (tag === 'button') el.tabIndex = 0;
    el.append(...(kids.flat(9) as Child[]).filter((x): x is Node | string => x != null && x !== false && x !== ''));
    return el;
  };
  const svg = (d: string, size = 14) => {
    const el = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
    el.setAttribute('viewBox', '0 0 14 14');
    el.setAttribute('width', String(size));
    el.setAttribute('height', String(size));
    el.setAttribute('aria-hidden', 'true');
    const p = doc.createElementNS('http://www.w3.org/2000/svg', 'path');
    p.setAttribute('d', d);
    el.append(p);
    return el;
  };
  const tick = () => svg('M2.5 7.6 5.6 10.6 11.5 3.8', 12);
  const down = () => svg('M3.5 5.2 7 8.8 10.5 5.2', 11);

  const acts = themeActs(rt);
  const features = () => (rt.host.platform as { features?: Record<string, any> }).features ?? null;
  const spaces = () => rt.state?.spaces ?? [];
  /** The space the store is for: the one chosen in it while it's there, else the one shown. */
  const target = () => spaces().find((s) => s.id === kept.space) ?? spaces().find((s) => s.id === rt.vm?.space?.id) ?? spaces()[0] ?? null;
  const themeOf = (space: { theme?: string } | null) => spaceThemeId(space, rt.state?.settings, features());
  const nameOf = (space: { name?: string } | null | undefined) => themeText(space?.name, 40) || 'Space';
  const appearance = (): PictureMode => {
    const own = view.rootElement()?.getAttribute('m-appearance');
    if (own === 'light' || own === 'dark') return own;
    // (The page's own, never the system's: a theme given a light or dark is drawn in it, and Margin.app's web view with it.)
    return win.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  };
  /** The light or dark a theme is drawn in: the one its owner chose for it, else the window's. */
  const modeOf = (id: string | null): PictureMode => schemeOf(rt.state?.settings, id ? wearing(id, features()) : null) ?? appearance();
  const mode = () => kept.mode ?? (kept.open ? modeOf(kept.open) : appearance());
  const say = (text: string) => { live.textContent = text; };

  function picture(t: StoreTheme, shot: PictureShot, alt: string, eager = false): HTMLImageElement {
    const name = pictureName(t.id, shot, mode());
    // (The same element for the same picture: one already read and decoded is drawn at once.)
    const had = eager ? null : kept.images.get(name);
    const img = had ?? h('img', { width: 16, height: 10, decoding: 'async', ...(eager ? {} : { loading: 'lazy' }) });
    if (!had) {
      img.src = `pictures/${name}`;
      if (!eager) kept.images.set(name, img);
    }
    img.alt = alt;
    return img;
  }
  // A theme without pictures is drawn here, if it's here to be drawn; else its picture's place says why there's none.
  const drawings = createDrawings(rt);
  const drawable = (t: StoreTheme) => !t.pictures && t.here && drawings.can();
  const noPicture = (t: StoreTheme) => h('div', { class: 'plain' }, t.here ? drawings.can() ? 'Margin couldn’t draw a picture of it.' : 'No picture of it.' : 'Margin draws its picture once it’s here.');
  function drawInto(box: HTMLElement, t: StoreTheme, shot: DrawnShot, says = true) {
    drawings.put(box, t, shot, mode(), () => { if (says) box.replaceChildren(noPicture(t)); });
  }
  const colors = (el: HTMLElement, t: StoreTheme) => {
    const c = t.pictures?.[mode()];
    if (!c) return;
    el.style.setProperty('--m-tp', c.paper);
    el.style.setProperty('--m-ti', c.ink);
  };

  // (One put back that isn't there any more goes to none: the space was drawn with the profile's already.)
  // (`undo`: what ⌘Z takes back in one go, the same for all it's one step of.)
  const setTheme = (space: string, theme: string | null, undo?: string) => rt.dispatch('space.setTheme', { space, theme: themeChoices(features()).some((c) => c.id === theme) ? theme : null }, 'behavior', undo ? { undo: { group: undo } } : undefined) !== false;
  const oneStep = () => `themes:${Date.now()}:${steps++}`;
  function use(t: StoreTheme, space: { id: string, name?: string } | null = target(), undo?: string) {
    if (!space || !t.here) return;
    kept.trying.delete(space.id);
    if (themeOf(spaces().find((s) => s.id === space.id) ?? null) === t.id || setTheme(space.id, t.id, undo)) say(`${nameOf(space)} uses ${t.name} now.`);
    tryBar();
  }

  // ---- a theme tried ---------------------------------------------------------------------------------------------
  // It's used for real, so that a person can work in it: every page, as long as they like. Margin's own bar stays at the
  // window's foot in that space until they keep it or put the one from before back. Each space has its own; one tried in
  // a space not shown brings that space in front, where it's seen. Used in every space, the same bar offers Undo.
  let bar: HTMLElement | null = null;
  let barSays = '', steps = 0;
  function tryIt(t: StoreTheme, space = target()) {
    if (!space || !t.here) return;
    // (Another tried after it, and Put Back, are the same step: put back, there's nothing left for ⌘Z.)
    const before = hadBefore(space), undo = kept.trying.get(space.id)?.undo ?? oneStep();
    if (!setTheme(space.id, t.id, undo)) return;
    kept.trying.set(space.id, { theme: t.id, before, seen: false, undo });
    kept.every = null;
    say(`Trying ${t.name} in ${nameOf(space)}.`);
    if (space.id !== rt.vm?.space?.id) {
      kept.space = space.id;
      rt.dispatch('space.switch', space.id, 'behavior');
    }
    tryBar();
  }
  /** The theme a space had of its own before the one it's trying, if it's trying one (null: none of its own). */
  const hadBefore = (space: { id: string }) => (kept.trying.has(space.id) ? kept.trying.get(space.id)!.before : ownOf(space.id));
  const ownOf = (space: string) => (spaces().find((s) => s.id === space) as { theme?: string } | undefined)?.theme ?? null;
  function endTry(space: string, keep: boolean) {
    const was = kept.trying.get(space);
    if (!was) return;
    kept.trying.delete(space);
    if (!keep) setTheme(space, was.before, was.undo);
    tryBar();
    refresh();
  }
  /** Light or dark as the sidebar is: its own choice, else the system's. */
  const scheme = () => {
    const own = view.rootElement()?.getAttribute('m-appearance');
    return own === 'light' || own === 'dark' ? own : 'light dark';
  };
  function useEverywhere(t: StoreTheme) {
    const others = spaces().filter((s) => themeOf(s) !== t.id || kept.trying.has(s.id));
    const before = others.map((s): [string, string | null] => [s.id, hadBefore(s)]);
    // A theme tried here is already on this space. Include that first change when ⌘Z puts them all back.
    const here = target(), trial = here && kept.trying.get(here.id);
    const undo = trial?.theme === t.id ? trial.undo : oneStep();
    for (const s of others) use(t, s, undo);
    kept.every = { theme: t.id, before, seen: false, undo };
    say(`Every space uses ${t.name} now.`);
    tryBar();
  }
  function endEvery(keep: boolean) {
    const was = kept.every;
    kept.every = null;
    // (Not one given another theme since. One the library hasn't told of yet still says what it had.)
    if (was && !keep) for (const [space, before] of was.before) if (spaces().some((s) => s.id === space) && [was.theme, before].includes(ownOf(space))) setTheme(space, before, was.undo);
    tryBar();
    refresh();
  }
  /** What the bar at the window's foot says and does now; null: no bar. */
  function barNow() {
    const named = (id: string) => storeThemes(features()).find((x) => x.id === id)?.name ?? id;
    for (const [id, t] of kept.trying) {
      // (Its space gone, or another theme chosen for it elsewhere: there's nothing to put back.)
      const its = ownOf(id) === t.theme;
      if (!spaces().some((s) => s.id === id) || (t.seen && !its)) kept.trying.delete(id); else t.seen ||= its;
    }
    // (Taken back with ⌘Z: its Undo has nothing to do any more.)
    if (kept.every) {
      const { theme, before, seen } = kept.every, its = before.some(([id]) => ownOf(id) === theme);
      if (seen && !its) kept.every = null; else kept.every.seen ||= its;
    }
    const space = spaces().find((s) => s.id === rt.vm?.space?.id);
    const trying = space && kept.trying.get(space.id);
    if (trying) return { of: space.id, words: `Trying ${named(trying.theme)} in ${nameOf(space)}`, back: 'Put Back', keep: 'Keep It', end: (keep: boolean) => endTry(space.id, keep) };
    return kept.every ? { of: '', words: `Every space uses ${named(kept.every.theme)} now`, back: 'Undo', keep: 'Done', end: endEvery } : null;
  }
  function tryBar() {
    const now = barNow();
    const words = now ? `${now.of}:${now.words}` : '';
    // (The bar is over the page's foot: its last line is scrolled clear of it.)
    if (mount) store.classList.toggle('trying', !!words);
    if (words === barSays && (!words || bar?.isConnected)) return placeBar();
    barSays = words;
    bar?.remove();
    bar = null;
    if (!now) return rt.panelChanged();
    bar = h('div', { 'data-theme-try': '' });
    bar.style.cssText = 'all:initial!important;position:fixed!important;width:max-content!important;transform:translateX(-50%)!important;z-index:2147483000!important;display:block!important;pointer-events:auto!important';
    panelRoot(bar, rt, 'try-bar', TRY_STYLE).append(h('div', { class: 'try', role: 'group', 'aria-label': now.words, style: `color-scheme:${scheme()}` },
      h('span', { role: 'status' }, now.words),
      h('div', {}, h('button', { click: () => now.end(false) }, now.back), h('button', { class: 'go', click: () => now.end(true) }, now.keep))));
    view.rootElement()?.append(bar);
    placeBar();
  }
  /** Centered over the page, clear of the sidebar on either side and the theme's dock, taskbar or row of keys. */
  function placeBar() {
    if (!bar) return;
    const page = view.rootElement()?.querySelector('m-page')?.getBoundingClientRect();
    const width = Math.round(page?.width || win.innerWidth);
    const left = Math.round((page?.width ? page.left : 0) + width / 2);
    const foot = page && page.height > bar.offsetHeight ? win.innerHeight - page.bottom : 0;
    const at = { left, 'max-width': Math.max(0, width - 24), bottom: Math.max(18, Math.round(foot) + 10) };
    let moved = false;
    for (const [key, px] of Object.entries(at)) {
      if (bar.style.getPropertyValue(key) === `${px}px`) continue;
      bar.style.setProperty(key, `${px}px`, 'important');
      moved = true;
    }
    if (moved) rt.panelChanged();
  }
  rt.listen(win, 'resize', placeBar);

  // ---- a card, and its turning over ------------------------------------------------------------------------------
  let pointed: Card | null = null;
  let turned: Card | null = null;
  let resting: ReturnType<typeof setTimeout> | null = null;
  const cardAt = (el: Element | null) => {
    const id = el?.closest?.('.pic')?.closest<HTMLElement>('.card')?.dataset.id;
    return id ? cards.get(id) ?? null : null;
  };
  /** A card drawn flat again once it's back on its front. */
  const flatten = (c: Card) => { if (c !== turned) c.el.classList.remove('live'); };
  function turn(c: Card | null, at?: number) {
    rt.cancel(resting);
    resting = null;
    if (c === turned) return;
    const from = turned;
    turned = c;
    drawings.quiet(480);
    kept.turned = c?.theme.id ?? null;
    if (from) { from.el.classList.remove('turned'); rt.later(() => flatten(from), 600); }
    if (!c) return;
    if (at != null && !c.el.classList.contains('live')) {
      const r = c.pic.getBoundingClientRect();
      c.el.style.setProperty('--m-way', at < r.left + r.width / 2 ? '-1' : '1');
    }
    // (Its page likely next: its look read once the card has turned.)
    if (c.theme.here && c.theme.id !== rt.themeInfo.worn) rt.later(() => { if (turned === c && mount && !kept.open) void rt.host.wearTheme?.(c.theme.id); }, TURNED_MS);
    c.el.classList.add('live');
    void c.flip.offsetWidth; // (its front as it stands first: the turn starts from it)
    c.el.classList.add('turned');
  }
  let since = 0; // (when the pointer came onto the card it's on)
  let lastX = NaN;
  /** The pointer's place, however the window has it (ui/behaviors/hover.ts). `moved` false: what's under it changed. */
  function pointAt(el: Element | null, moved: boolean) {
    if (!mount) return;
    const c = cardAt(el);
    const now = performance.now();
    if (c !== pointed) {
      pointed = c;
      since = now;
      rt.cancel(resting);
      resting = null;
      if (turned && turned !== c && !turned.el.contains(root!.activeElement)) turn(null);
    }
    if (!c || !moved || c === turned) return;
    rt.cancel(resting);
    resting = rt.later(() => turn(c, lastX), Math.max(0, Math.min(STILL_MS, since + ON_IT_MS - now)));
  }

  function makeCard(t: StoreTheme): Card {
    const words = `about-${t.id}`;
    const front = h('div', { class: 'face front' });
    const acts = h('div', { class: 'acts' });
    const few = t.facts
      ? [`Icons: ${t.facts.icons}`, t.facts.sides.length < 2 && `Sidebar: ${sidesWords(t.facts).toLowerCase()}`]
      : [t.author && `By ${t.author}`, t.version && `Version ${t.version}`];
    const back = h('div', { class: `face back${t.pictures ? '' : ' bare'}` },
      h('p', { id: words }, t.description || 'Its author wrote no description.'), h('div', { class: 'few' }, few.map((x) => x && h('span', {}, x))), acts);
    const flip = h('div', { class: 'flip' }, front, back);
    const pic = h('div', { class: 'pic', click: (e: MouseEvent) => { if (!(e.target as Element).closest('button')) open(t.id); } }, flip);
    const used = h('span', { class: 'used' });
    const cap = h('button', { class: 'cap', 'data-key': `cap:${t.id}`, 'aria-describedby': words, click: () => open(t.id) },
      h('b', {}, t.name), used, h('span', { class: 'line' }, t.tagline || (t.author ? `By ${t.author}` : FROM_WORDS[t.from])));
    // (The caption first for the keyboard, then what's on the back; the picture is drawn over it.)
    const el = h('li', { class: 'card', 'data-id': t.id }, cap, pic);
    const card: Card = { theme: t, el, pic, flip, front, back, acts, cap, used };
    el.addEventListener('focusin', (e) => { if ((e.target as Element).matches(':focus-visible')) turn(card); });
    el.addEventListener('focusout', (e) => { if (!el.contains(e.relatedTarget as Node) && pointed !== card) turn(null); });
    flip.addEventListener('transitionend', (e) => { if (e.target === flip) flatten(card); });
    return card;
  }
  /** A card's picture for the light or dark shown, who uses it, what its back can do. */
  function drawCard(c: Card, used: ReadonlyMap<string, SpaceUse[]>, forSpace: SpaceUse | null) {
    const t = c.theme;
    colors(c.el, t);
    const now = t.pictures ? picture(t, 'card', '') : null;
    if (now ? c.front.firstChild !== now : !c.front.firstChild && !drawable(t)) c.front.replaceChildren(now ?? noPicture(t));
    const by = used.get(t.id) ?? [];
    const mine = !!forSpace && by.some((s) => s.id === forSpace.id);
    const key = JSON.stringify([by, mine, forSpace?.name, t.row?.state]);
    if (c.el.dataset.key === key) return;
    c.el.dataset.key = key;
    c.used.className = `used${mine ? ' now' : ''}`;
    c.used.replaceChildren(...(mine ? [tick(), 'In use'] : by.slice(0, 1).flatMap((s) => [spaceMark(s), by.length > 1 ? `${nameOf(s)} and ${by.length - 1} more` : nameOf(s)])));
    // (Rebuilt with the keyboard on one of them: it stays on the button in its place.)
    const had = [...c.acts.children].indexOf(root!.activeElement as Element);
    c.acts.replaceChildren(...actions(t, mine, forSpace, false));
    if (had >= 0) (c.acts.children[Math.min(had, c.acts.children.length - 1)] as HTMLElement | undefined)?.focus({ preventScroll: true });
  }
  const spaceMark = (s: { emoji?: string, color?: string }) => {
    if (s.emoji) return h('span', { 'aria-hidden': 'true' }, themeText(s.emoji, 8));
    const dot = h('i', { class: 'dot' });
    if (/^#[0-9a-f]{3,8}$/i.test(s.color ?? '')) dot.style.setProperty('--m-c', s.color!);
    return dot;
  };
  /** What can be done with a theme, its main one first: on a card's back, and at the head of the theme's page. */
  function actions(t: StoreTheme, mine: boolean, space: SpaceUse | null, page: boolean): HTMLElement[] {
    const out: HTMLElement[] = [];
    const where = nameOf(space);
    const go = (key: string, label: string, name: string, click: () => void, main = false) => out.push(h('button', { class: main ? 'b go' : 'b', 'data-key': `${key}:${t.id}`, 'aria-label': name, click }, label));
    const trying = !!space && kept.trying.get(space.id)?.theme === t.id;
    if (t.here && (!mine || trying)) go('use', trying ? 'Keep It' : `Use in ${where}`, `Use ${t.name} in ${where}`, () => use(t), true);
    if (trying) go('back', 'Put Back', `Put back the theme ${where} had`, () => endTry(space!.id, false));
    if (t.here && mine && !trying && page) out.push(h('span', { class: 'used now' }, tick(), `In use in ${where}`));
    if (t.here && !mine && page) go('try', 'Try It', `Try ${t.name} in ${where}`, () => tryIt(t));
    // (One of the store's not here yet is only ever tried first: Margin.app downloads it and draws it, and Use Theme in
    // its bar installs it.)
    if (!t.here) go('get', 'Try It', `Try ${t.name}`, () => act(`${STORE_TRY}${t.id}`), true);
    if (t.row?.state === 'update' && page) go('update', `Update to ${t.row.version}`, `Update ${t.name} to ${t.row.version}`, () => act(`${STORE_TRY}${t.id}`));
    if (!page) go('more', 'More', `More about ${t.name}`, () => open(t.id), mine && t.here);
    return out;
  }
  /** One of the things only a theme from outside has (ui/theme-store/acts.ts): `still` while its page, or the list, shows. */
  function act(key: string) {
    acts.pressed();
    const at = kept.open;
    acts.run(key, () => !!mount && kept.open === at);
  }
  const said = (key: string) => (rt.ui.settingsStatus ?? {})[key] ?? null;
  /** What came of it, on a line of its own. */
  const line = (...keys: string[]) => {
    const what = keys.map(said).filter((x) => x?.text);
    return what.map((x) => h('p', { class: x!.error ? 'line no' : 'line', role: 'status' }, themeText(x!.text, 400)));
  };

  // ---- the list of them ------------------------------------------------------------------------------------------
  function drawList() {
    const list = storeThemes(features());
    cards = new Map(list.map((t) => [t.id, makeCard(t)]));
    const grid = h('ul', { class: 'grid', 'aria-label': 'Themes', keydown: arrows });
    const nothing = h('div', { class: 'say', role: 'status' });
    const offered = groupsOf(list);
    const groups = h('div', { class: 'groups', role: 'group', 'aria-label': 'Show' }, offered.map((g) =>
      h('button', { 'data-group': g.id, 'data-key': `group:${g.id}`, click: () => { kept.group = g.id; if (kept.before != null) kept.before = g.id; kept.top = body.scrollTop = 0; refresh(); } }, g.name)));
    const field = h('input', { type: 'search', placeholder: 'Search themes', 'aria-label': 'Search themes', 'data-key': 'find', spellcheck: 'false', autocomplete: 'off', maxlength: 80,
      input: () => { typed(field.value); body.scrollTop = 0; refresh(); } });
    field.value = kept.find;
    const picker = h('select', { 'aria-label': 'The space the theme is for', 'data-key': 'space', change: () => { kept.space = picker.value; refresh(); } });
    const sort = h('select', { 'aria-label': 'Order', 'data-key': 'sort', change: () => { kept.sort = sort.value; refresh(); } }, STORE_SORTS.map((s) => h('option', { value: s.id }, s.name)));
    sort.value = kept.sort;
    const modes = modeSwitch();
    const top = h('header', { class: 'top' });
    const title = h('h1', { tabindex: -1 }, 'Themes'), done = doneButton();
    const space = h('span', { class: 'pick' }, h('i', { 'aria-hidden': 'true' }, 'for'), picker, down()), order = h('span', { class: 'pick' }, sort, down());
    const find = h('span', { class: 'find' }, svg('M9.2 9.2 12.5 12.5M10 6A4 4 0 1 1 2 6 4 4 0 0 1 10 6'), field);
    const foot = h('section', { class: 'foot', 'aria-label': 'Add a theme' });
    const names = h('p', { class: 'names soft' }, 'The themes are Margin\u2019s own drawings, in the style of the things they\u2019re named after. Those names belong to their owners, and Margin isn\u2019t connected with them.');
    body = h('div', { class: 'body', tabindex: -1, scroll: () => { kept.top = body.scrollTop; top.classList.toggle('under', kept.top > 0); drawings.quiet(); } }, grid, nothing, foot, names);
    store.replaceChildren(...arranged(rt.theme?.own, 'theme-store', doc, { title, space, find, modes, done, groups, sort: order, body }, () => {
      top.append(h('div', { class: 'bar' }, title, space, h('span', { class: 'gap' }), find, modes, done), h('div', { class: 'bar second' }, groups, h('span', { class: 'gap' }), order));
      return [top, body];
    }), live);
    drawings.begin(body, 200);

    let choices = '';
    refresh = () => {
      const used = spacesByTheme(rt.state, features());
      const at = target();
      const forSpace = at && { id: at.id, name: at.name ?? '', emoji: at.emoji ?? '', color: at.color ?? '' };
      const named = JSON.stringify(spaces().map((s) => [s.id, s.name, s.emoji]));
      if (named !== choices) {
        choices = named;
        picker.replaceChildren(...spaces().map((s) => h('option', { value: s.id }, `${s.emoji ? `${themeText(s.emoji, 8)} ` : ''}${nameOf(s)}`)));
      }
      if (at) picker.value = at.id;
      drawMode(modes);
      for (const b of groups.children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.group === kept.group));
      const shown = shownThemes(list, { group: kept.group, find: kept.find, sort: kept.sort, used });
      for (const t of shown) drawCard(cards.get(t.id)!, used, forSpace);
      const rows = shown.map((t) => cards.get(t.id)!.el);
      if (rows.length !== grid.children.length || rows.some((el, i) => grid.children[i] !== el)) grid.replaceChildren(...rows);
      for (const t of shown) if (drawable(t)) drawInto(cards.get(t.id)!.front, t, 'card');
      const people = kept.group === 'people' && !kept.find.trim() ? peopleWords(features()) : '';
      nothing.hidden = !!shown.length && !people;
      // (Looked for in one group alone, chosen since it was typed: what the others have is a press away.)
      const find = kept.find.trim(), within = find && kept.group !== 'all' ? offered.find((g) => g.id === kept.group)?.name : null;
      const more = !shown.length && within ? shownThemes(list, { group: 'all', find, used }).length : 0;
      const words = shown.length ? people : people || (find ? `No theme${within ? ` in “${within}”` : ''} matches “${find}”.` : kept.group === 'used' ? 'No space uses one of these.' : 'No themes here.');
      const says = `${words}${more}`;
      if (nothing.dataset.says !== says) {
        nothing.dataset.says = says;
        nothing.replaceChildren(h('p', {}, words), more ? h('button', { class: 'b', 'data-key': 'find:all', click: () => { kept.group = 'all'; refresh(); field.focus({ preventScroll: true }); } }, more === 1 ? 'Show the One in Another Group' : `Show ${more} in Other Groups`) : '');
      }
      drawFoot(foot);
    };
    refresh();
    body.scrollTop = kept.top;
    const again = kept.turned ? cards.get(kept.turned) : null;
    if (again?.el.isConnected) { again.el.classList.add('live', 'turned'); turned = pointed = again; }
  }
  /** As far down as before parts of the page were made anew: WebKit moves one scrolled to its end up by what's gone meanwhile. */
  function backTo(top: number) { if (top && body.scrollTop !== top) body.scrollTop = top; }
  /** Under the cards: a theme of one's own added, and what came of it. */
  let footSays = '';
  function drawFoot(foot: HTMLElement) {
    const f = features();
    foot.hidden = !f?.importThemes;
    const says = JSON.stringify([said('themeImport'), said('themeLink'), said('storeRefresh'), f?.themeStore?.state]);
    if (foot.hidden || (foot.firstChild && says === footSays)) return;
    footSays = says;
    const had = (root!.activeElement as HTMLElement | null)?.dataset.key, top = body.scrollTop;
    const add = (key: string, label: string, about: string) => h('div', { class: 'add' }, h('button', { class: 'b', 'data-key': key, click: () => act(key) }, label), h('p', {}, about), line(key));
    foot.replaceChildren(h('h2', {}, 'Add a theme'),
      add('themeImport', 'Import Theme…', 'A copy of a theme, from a .margintheme file or a folder. A theme runs no code and loads nothing from outside itself.'),
      // (With the store: only the Mac's app follows a folder. page/features.rs ThemeStore)
      ...(f?.themeStore ? [add('themeLink', 'Load Unpacked…', 'For making a theme: Margin follows its folder and draws it again each time you save.'),
        add('storeRefresh', 'Refresh', 'Asks again for the themes other people made.')] : []));
    if (had) foot.querySelector<HTMLElement>(`[data-key="${had}"]`)?.focus({ preventScroll: true });
    backTo(top);
  }
  /** The arrow keys, from card to card as they lie. */
  function arrows(e: KeyboardEvent) {
    const from = (e.target as Element).closest('.cap');
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!from || !step || e.metaKey || e.altKey || e.ctrlKey) return;
    e.preventDefault();
    const caps = [...(e.currentTarget as Element).querySelectorAll<HTMLElement>('.cap')];
    const top = caps[0].offsetTop;
    const across = Math.max(1, caps.findIndex((c) => c.offsetTop > top) < 0 ? caps.length : caps.findIndex((c) => c.offsetTop > top));
    const next = caps[caps.indexOf(from as HTMLElement) + step[0] + step[1] * across];
    next?.focus();
    next?.closest('.card')?.scrollIntoView({ block: 'nearest' });
  }

  /** What's typed in the search field: looked for in every group; emptied, the group from before is back. */
  function typed(text: string) {
    if (text.trim()) { if (kept.before == null) { kept.before = kept.group; kept.group = 'all'; } }
    else if (kept.before != null) { kept.group = kept.before; kept.before = null; }
    kept.find = text;
  }
  /** The search field, its text selected. */
  function toFind() {
    const field = store.querySelector<HTMLInputElement>('input[type=search]');
    field?.focus({ preventScroll: true });
    field?.select();
  }

  /** The store closed, as its tab is: the person's back on what they had before it. */
  function doneButton() {
    return h('button', { class: 'b', 'data-key': 'done', click: () => {
      const tab = rt.vm?.tab?.id ?? rt.vm?.space?.today.find((x) => x.active)?.id;
      if (tab != null) rt.dispatch('tab.close', tab, 'behavior');
    } }, 'Done');
  }
  const modeSwitch = (label = 'Pictures in') => h('div', { class: 'seg', role: 'group', 'aria-label': label }, (['light', 'dark'] as const).map((m) =>
    h('button', { 'data-mode': m, 'data-key': `mode:${m}`, click: () => { kept.mode = m === (kept.open ? modeOf(kept.open) : appearance()) ? null : m; if (!wear('over')) refresh(); } }, m === 'light' ? 'Light' : 'Dark')));
  const drawMode = (el: HTMLElement) => { for (const b of el.children) b.setAttribute('aria-pressed', String((b as HTMLElement).dataset.mode === mode())); };

  // ---- one theme's own page --------------------------------------------------------------------------------------
  function open(id: string | null, find = false) {
    const back = kept.open, card = id && !back ? cards.get(id)?.pic : null;
    kept.open = id;
    kept.reset = null;
    without = '';
    kept.shot = 'window';
    kept.pageTop = 0;
    const then = () => {
      if (id) {
        grow(from);
        store.querySelector<HTMLElement>('.one h1')?.focus({ preventScroll: true });
      } else if (find) toFind();
      else if (back) cards.get(back)?.cap.focus({ preventScroll: true });
    };
    let from: DOMRect | null = null;
    const now = () => { from = card?.isConnected ? card.getBoundingClientRect() : null; turn(null); };
    if (!wear(id ? 'in' : 'out', then, now)) { now(); draw(); then(); }
  }

  // A theme's page is drawn in that theme's own look (./worn.ts), whatever the window is in: it comes in over the list as
  // its picture grows out of its card, and goes from over it. The window's own look stays all round it.
  let asking = 0, asks = '';
  let without = ''; // the look its page does without: that theme can't be read, or takes longer than READ_MS
  let wornAt = 0; // when the theme it has on was saved (a folder's is read again with each save)
  /** The look the page should have, when that isn't the window's. */
  function wanted(): { id: string, mode: PictureMode, at: number } | null {
    const id = kept.open, its = id && rt.host.wearTheme ? storeThemes(features()).find((t) => t.id === id && t.here) : null;
    if (!id || !its) return null;
    return id === rt.themeInfo.worn && mode() === appearance() ? null : { id, mode: mode(), at: its.savedAt };
  }
  /** That look put on, now or as soon as the theme is read; false: the page has the look it should have. `now`: just before
   *  it's drawn; `then`: once it is. */
  function wear(way: 'in' | 'out' | 'over', then: () => void = () => {}, now: () => void = () => {}): boolean {
    const want = wanted(), key = want ? `${want.id}:${want.mode}:${want.at}` : '';
    if (key === (worn ? `${wornId(worn.theme)}:${worn.mode}:${wornAt}` : '')) { asking++; asks = ''; return false; }
    if (key && key === asks) return true;
    // (Asked for again with each change of the state, its page was made anew each time, the keys on none of it.)
    if (key && key === without && !worn) return false;
    const mine = ++asking;
    asks = key;
    const go = (theme: LoadedTheme | null) => {
      if (mine !== asking || !mount) return;
      asks = '';
      without = theme ? '' : key;
      now();
      // (In the window's look as it was: the parts that changed, the keys left where they are.)
      if (!theme && !worn) { if (way === 'over') refresh(); else draw(); } else change(theme && want ? { theme, mode: want.mode } : null, way, want?.at);
      then();
    };
    const theme = rt.host.wearTheme?.(want?.id ?? null) ?? null;
    if (!(theme instanceof Promise)) { go(theme); return true; }
    let late = false;
    const wait = rt.later(() => { late = true; go(null); }, READ_MS);
    void theme.catch(() => null).then((read) => {
      rt.cancel(wait);
      if (!late) go(read);
      else if (read && mine === asking && mount) { without = ''; wear('over'); }
    });
    return true;
  }
  /** The page made anew in look `next` (null: the window's), over the one there or under it (`out`), and that one gone. */
  function change(next: Worn | null, way: 'in' | 'out' | 'over', at = 0) {
    const was = { el: mount!, store }, slot = was.el.parentElement!, held = !!leaving;
    const had = way === 'over' ? root!.activeElement as HTMLElement | null : null;
    gone();
    // (Where the page lies in its place's flow: out of it, where it is, and the one before it in the page then above it.)
    if (win.getComputedStyle(was.el).position === 'relative') {
      const { offsetWidth: w, offsetHeight: tall } = was.el;
      for (const [name, value] of Object.entries({ position: 'absolute', width: `${w}px`, height: `${tall}px`, 'margin-top': way === 'out' ? `${-tall}px` : '0' })) was.el.style.setProperty(name, value, 'important');
    }
    worn = next;
    wornAt = at;
    make(slot, way === 'out' ? was.el : null);
    draw();
    was.el.removeAttribute('data-theme-store');
    was.el.setAttribute('aria-hidden', 'true');
    was.el.inert = true;
    was.el.style.setProperty('pointer-events', 'none', 'important');
    leaving = was;
    // (The keys stay where they were.)
    if (had) store.querySelector<HTMLElement>(had.dataset.key ? `[data-key="${win.CSS.escape(had.dataset.key)}"]` : had.localName === 'h1' ? '.one h1' : '.body')?.focus({ preventScroll: true });
    if (held || win.matchMedia('(prefers-reduced-motion: reduce)').matches) gone();
    else {
      const moves = way === 'out' ? was.store : store;
      moves.classList.add(way === 'out' ? 'goes' : 'comes');
      const over = (e?: AnimationEvent) => { if (e && e.target !== moves) return; moves.classList.remove('comes'); if (leaving === was) gone(); };
      moves.addEventListener('animationend', over);
      rt.later(() => over(), 700);
    }
    rt.panelChanged();
  }
  function gone() { leaving?.el.remove(); leaving = null; }
  /** The theme's picture grown out of its card, as far as it's a picture there. */
  function grow(from: DOMRect | null) {
    const big = store.querySelector<HTMLElement>('.big');
    if (!from?.width || !big || win.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const to = big.getBoundingClientRect();
    big.style.transform = `translate(${from.left - to.left}px,${from.top - to.top}px) scale(${from.width / to.width})`;
    void big.offsetWidth;
    big.classList.add('grow');
    big.style.transform = 'none';
    big.addEventListener('transitionend', () => { big.classList.remove('grow'); big.style.transform = ''; }, { once: true });
  }
  function drawTheme(t: StoreTheme) {
    cards = new Map();
    const acts = h('div', { class: 'acts' });
    const big = h('div', { class: 'big' });
    const modes = modeSwitch(rt.host.wearTheme ? 'Shown in' : undefined);
    const shots = t.pictures ? SHOTS : drawable(t) ? DRAWN : [];
    if (!shots.some(([s]) => s === kept.shot)) kept.shot = 'window';
    const thumbs = shots.map(([shot, label]) => {
      const box = h('span', {});
      return { shot, box, el: h('button', { class: 'th', 'data-key': `shot:${shot}`, click: () => { kept.shot = shot; refresh(); } }, box, label) };
    });
    const facts = h('dl', { class: 'facts' });
    const lines = h('div', { class: 'lines' });
    const where = h('section', { 'aria-label': 'Where it’s used' });
    const more = h('div', { class: 'acts more' });
    const shownSpace = () => spaces().find((s) => s.id === rt.vm?.space?.id);
    const options = t.here ? themeOptionsPart(rt, h, t, { say, tryIt: () => tryIt(t, shownSpace()), kept }) : null;
    body = h('div', { class: 'body', tabindex: -1, scroll: () => { kept.pageTop = body.scrollTop; drawings.quiet(); } }, h('article', { class: 'one', 'aria-label': t.name },
      h('div', { class: 'head' }, h('div', {}, h('h1', { tabindex: -1 }, t.name), t.tagline && h('p', {}, t.tagline)), acts), lines,
      h('div', { class: 'stage' }, h('div', {}, shots.length ? [big, h('div', { class: 'strip' }, thumbs.map((x) => x.el), modes)] : h('p', { class: 'say' }, `${noPicture(t).textContent} ${t.here ? '' : 'Try It shows it in your own window.'}`)),
        h('aside', {}, facts, more)),
      h('p', { class: 'lead' }, t.description || 'Its author wrote no description.'), options?.el, t.here && where));
    const back = h('button', { class: 'crumb', 'data-key': 'back', click: () => open(null) }, svg('M8.8 3 4.8 7l4 4'), 'Themes'), done = doneButton();
    store.replaceChildren(...arranged(worn ? worn.theme.own : rt.theme?.own, 'theme-store', doc, { back, done, body },
      () => [h('header', { class: 'top' }, h('div', { class: 'bar' }, back, h('span', { class: 'gap' }), done)), body]), live);
    drawings.begin(body, 420);
    let at = '';
    refresh = () => {
      const f = features();
      const by = spacesByTheme(rt.state, f);
      const used = by.get(t.id) ?? [];
      const space = target(), front = shownSpace();
      options?.draw(front && used.some((s) => s.id === front.id) ? null : nameOf(front));
      const mine = !!space && used.some((s) => s.id === space.id);
      const keys = [`${STORE_TRY}${t.id}`, `${THEME_SHARE}${t.id}`, `${THEME_EXPORT}${t.id}`, `${STORE_REPORT}${t.id}`, ...(t.from === 'folder' ? ['themeLink'] : [])];
      const fresh = newSpaceTheme(rt.state?.settings, f);
      const key = JSON.stringify([[...by], space?.id, mode(), kept.shot, t.row, keys.map(said), fresh, [...kept.trying]]);
      if (key === at) return;
      const top = at ? body.scrollTop : 0;
      at = key;
      const had = (root!.activeElement as HTMLElement | null)?.dataset.key ?? null;
      acts.replaceChildren(...actions(t, mine, space && { id: space.id, name: space.name ?? '', emoji: space.emoji ?? '', color: space.color ?? '' }, true));
      lines.replaceChildren(...line(...keys));
      if (t.pictures) {
        colors(big, t);
        const label = SHOTS.find(([s]) => s === kept.shot)![1].toLowerCase();
        big.replaceChildren(picture(t, kept.shot, `${t.name}, ${mode()}: ${label}`, true));
        for (const x of thumbs) {
          colors(x.box, t);
          x.box.replaceChildren(picture(t, x.shot, ''));
          x.el.setAttribute('aria-pressed', String(x.shot === kept.shot));
        }
        drawMode(modes);
      }
      if (drawable(t)) {
        drawInto(big, t, kept.shot as DrawnShot);
        for (const x of thumbs) {
          drawInto(x.box, t, x.shot as DrawnShot, false);
          x.el.setAttribute('aria-pressed', String(x.shot === kept.shot));
        }
        drawMode(modes);
      }
      drawWhere(where, t, by, fresh);
      facts.replaceChildren(...themeFacts(t, used.map(nameOf), features()).flatMap(([k, v]) => [h('dt', {}, k), h('dd', {}, v)]));
      drawMore(more, t);
      if (had && !root!.activeElement) (store.querySelector<HTMLElement>(`[data-key="${win.CSS.escape(had)}"]`) ?? acts.querySelector('button') ?? store.querySelector<HTMLElement>('.one h1'))?.focus({ preventScroll: true });
      backTo(top);
    };
    refresh();
    body.scrollTop = kept.pageTop;
  }
  /** Every space, with what it uses now: this theme given to any of them, or to all, or to the ones made from now on. */
  function drawWhere(el: HTMLElement, t: StoreTheme, by: ReadonlyMap<string, SpaceUse[]>, fresh: string | null) {
    const names = new Map(storeThemes(features()).map((x) => [x.id, x.name]));
    const all = [...by].flatMap(([id, list]) => list.map((s) => ({ ...s, theme: id })));
    const order = spaces().map((s) => all.find((x) => x.id === s.id)!).filter(Boolean);
    const others = order.filter((s) => s.theme !== t.id);
    const everywhere = others.length > 1 && h('button', { class: 'b', 'data-key': 'every', click: () => useEverywhere(t) }, 'Use in Every Space');
    const box = h('input', { type: 'checkbox', 'data-key': 'fresh', change: () => saveFresh(box.checked ? t.id : '') });
    box.checked = fresh === t.id;
    el.replaceChildren(h('h2', {}, 'Your spaces'),
      h('ul', { class: 'spaces' }, order.map((s) => h('li', {}, spaceMark(s), h('b', {}, nameOf(s)),
        s.theme === t.id ? h('span', { class: 'used now' }, tick(), 'In use') : [h('span', { class: 'used' }, names.get(s.theme) ?? ''), h('button', { class: 'b', 'data-key': `space:${s.id}`, 'aria-label': `Use ${t.name} in ${nameOf(s)}`, click: () => use(t, s) }, 'Use')]))),
      h('div', { class: 'acts' }, everywhere, h('label', { class: 'check' }, box, 'Use it for new spaces')));
  }
  function saveFresh(id: string) {
    void rt.host.send('updateSettings', { patch: { [NEW_SPACE_THEME]: id } });
  }
  /** What a theme from outside has besides: shared, reported, followed no more, removed. */
  function drawMore(el: HTMLElement, t: StoreTheme) {
    const f = features();
    const out: HTMLElement[] = [];
    const go = (key: string, label: string, bad = false) => out.push(h('button', { class: bad ? 'b no' : 'b', 'data-key': key, click: () => act(key) }, label));
    if (f?.themeStore && t.here && (t.from === 'copy' || t.from === 'folder')) go(`${THEME_SHARE}${t.id}`, 'Share…');
    if (f?.themeStore && t.here && t.from !== 'margin' && t.from !== 'made') go(`${THEME_EXPORT}${t.id}`, 'Save a Copy…');
    if (t.row && t.row.state !== 'yours') go(`${STORE_REPORT}${t.id}`, 'Report…');
    if (t.from === 'folder') go(`${UNLINK_PREFIX}${t.id}`, 'Unlink');
    if (t.here && t.from !== 'margin' && t.from !== 'made') go(`${REMOVE_PREFIX}${t.id}`, 'Remove…', true);
    el.hidden = !out.length;
    el.replaceChildren(...out);
  }

  // ---- its place in the window -----------------------------------------------------------------------------------
  function draw() {
    pointed = turned = null;
    const list = storeThemes(features());
    const one = kept.open ? list.find((t) => t.id === kept.open) : null;
    if (one) drawTheme(one); else { kept.open = null; drawList(); }
  }
  /** The accent chosen for the theme it's drawn in: the page's own too. */
  function dress() {
    const theme = worn?.theme ?? rt.themeInfo, saved = rt.state?.settings?.themes?.[wornId(theme)];
    // (An option of the theme's changed on its own page, or the space's color: its look follows.)
    if (worn && mount) {
      const now = JSON.stringify([saved ?? null, rt.vm?.space?.color ?? null]);
      if (now !== wornFor) { if (wornFor) { worn.theme.setSettings(saved); wearAgain(rt, mount, worn); } wornFor = now; }
    }
    // (Each time: the Mac's light or dark may have turned since it was made.)
    const as = worn?.mode ?? scheme();
    if (store.style.colorScheme !== as) store.style.colorScheme = as;
    panelTheme(store, theme, rt.state?.settings);
    const key = pageAccent(theme.id, saved, rt.vm?.space?.color);
    if (key) store.style.setProperty('--m-key', key); // (else the theme's, or its scheme's: `panelTheme`)
    // What the theme draws under itself lies under its page too (a theme says it: `background: var(--m-drawn)`).
    const art = rt.drawingUnder(theme), shade = worn?.mode ?? appearance(), drawing = art ? JSON.stringify([art, shade]) : '';
    if (drawing !== (store.dataset.drawn ?? '')) {
      store.dataset.drawn = drawing;
      if (art) store.style.setProperty('--m-drawn', `url("data:image/svg+xml,${encodeURIComponent(artSvg(artOf(art, shade), art.right))}")`); else store.style.removeProperty('--m-drawn');
    }
  }
  /** What the page is made for: anything else that changes is drawn into it as it stands. */
  const madeFor = () => { const f = features(); return JSON.stringify([f?.userThemes ?? null, f?.madeThemes ?? null, f?.themeStore ?? null]); };

  function make(slot: HTMLElement, under: HTMLElement | null) {
    mount = h('div', { 'data-theme-store': '' });
    mount.style.cssText = `all:initial!important;display:block!important;contain:strict!important;overflow:hidden!important;border-radius:inherit!important;${
      win.getComputedStyle(slot).position === 'static' ? 'position:relative!important;height:100%!important;width:100%!important' : 'position:absolute!important;inset:0!important'}`;
    slot.insertBefore(mount, under);
    const its = worn && wornRoot(rt, mount, STORE_STYLE, worn);
    if (!its) worn = null;
    wornFor = '';
    root = its ?? panelRoot(mount, rt, 'theme-store', STORE_STYLE);
    live = h('output', { class: 'sr', 'aria-live': 'polite' });
    store = h('main', { class: barSays ? 'store trying' : 'store', 'aria-label': 'Themes', keydown: keys, pointermove: (e: PointerEvent) => { lastX = e.clientX; } });
    // (Which part has the keyboard, for the page's next draw in another theme. The page is held still while that theme
    // comes, and lets go of the keys by itself: still this one's.)
    store.addEventListener('focusin', (e) => { kept.focus = (e.target as HTMLElement).dataset?.key ?? null; });
    store.addEventListener('focusout', (e) => { if (!e.relatedTarget && !slot.inert && !away) kept.focus = null; });
    dress();
    root.append(store);
  }
  function show(slot: HTMLElement) {
    const want = wanted(), theme = want && rt.host.wearTheme!(want.id);
    worn = want && theme && !(theme instanceof Promise) ? { theme, mode: want.mode } : null;
    wornAt = want?.at ?? 0;
    without = '';
    make(slot, null);
    const focus = kept.focus;
    drawnFor = madeFor();
    draw();
    const active = doc.activeElement;
    if (focus && (!active || active === doc.body)) store.querySelector<HTMLElement>(`[data-key="${win.CSS.escape(focus)}"]`)?.focus({ preventScroll: true });
    rt.host.perform?.('theme.store.open');
    rt.panelChanged();
  }
  function hide(leaving: boolean) {
    if (!mount) return;
    away = !leaving;
    rt.cancel(resting);
    drawings.forget();
    gone();
    mount.remove();
    mount = root = worn = null;
    asking++;
    asks = '';
    void rt.host.wearTheme?.(null);
    cards = new Map();
    pointed = turned = null;
    refresh = () => {};
    // (Another tab in front: its pictures given back. Come back to, it's on the page it was on; asked for anew, on its
    // list: `aim`.)
    if (leaving) { kept.images.clear(); kept.turned = kept.focus = null; }
  }
  function keys(e: KeyboardEvent) {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    const field = e.target as HTMLInputElement;
    if (field.type === 'search' && field.value) { e.preventDefault(); field.value = ''; typed(''); refresh(); return; }
    if (kept.open) { e.preventDefault(); open(null); }
  }

  // ⌘F (Ctrl F), wherever the keys are: the search field, back on the list from a theme's page.
  const macKeys = () => macKeysFor(rt.host.platform?.os);
  function lookFor(e: KeyboardEvent) {
    if (!mount || e.defaultPrevented || e.isComposing || e.altKey || e.shiftKey || e.code !== 'KeyF' || rt.ui.palette?.open || rt.ui.prompt) return;
    if (macKeys() ? !e.metaKey || e.ctrlKey : !e.ctrlKey || e.metaKey) return;
    e.preventDefault();
    if (kept.open) open(null, true); else toFind();
  }
  rt.listen(rt.container, 'keydown', lookFor);
  if (rt.host.appWindow && rt.container !== doc) rt.listen(doc, 'keydown', lookFor);

  return {
    pointAt,
    /** The space the store is for: where a theme added from it is used (host/overlay.ts). */
    space: () => target()?.id ?? null,
    /** The store asked for, for space `id` (none: the one shown): it opens on its list. */
    aim(id: string | null, find = '') {
      Object.assign(kept, { space: id, open: null, group: 'all', find, before: null, reset: null, top: 0, turned: null, focus: null });
      if (mount) draw();
    },
    afterRender(vm: ViewModel) {
      tryBar();
      // (Held still while the theme just chosen is on its way: ui/render.ts holdLauncher.)
      if (view.holdLauncher) return;
      const slot = vm.launcher?.themes ? view.rootElement()?.querySelector<HTMLElement>('m-launcher') ?? null : null;
      if (!slot) { hide(true); if (!vm.launcher?.themes && kept.images.size) kept.images.clear(); return; }
      if (mount && mount.parentNode !== slot) hide(false);
      if (!mount) return show(slot);
      dress();
      if (madeFor() === drawnFor) { if (!wear('over')) refresh(); return; }
      // Its lists changed. The theme whose page is open may be gone from them (back on the list, in the window's look), or saved
      // again (its look read anew).
      drawnFor = madeFor();
      without = '';
      const left = !!kept.open && !storeThemes(features()).some((t) => t.id === kept.open), was = mount;
      if (left) kept.open = null;
      if (!wear(left ? 'out' : 'over') || mount === was) draw();
      if (left) store.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true });
    },
    destroy: () => { hide(false); bar?.remove(); },
    /** Its pictures in view decoded (what's drawn in its place may go), or the page not shown. */
    async drawn() {
      const size = root ? { width: win.innerWidth, height: win.innerHeight } : null;
      const seen = size ? [...root!.querySelectorAll('img')].filter((img) => { const r = img.getBoundingClientRect(); return r.width > 0 && r.bottom > 0 && r.top < size.height && r.right > 0 && r.left < size.width; }) : [];
      await Promise.all(seen.map((img) => img.decode().catch(() => {})));
    },
    /** For the tests: its parts are closed to the page. */
    parts: () => root,
    drawings: () => drawings.count(),
    tryParts: () => (bar && panelAt(bar)) ?? null,
  };
}
