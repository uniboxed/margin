// The preview card and Quick Tab in Margin's UI (docs/PEEK-SPLIT.md §2, §3). (Not behaviors/peek.ts: that's the
// sidebar's hover reveal, an older use of the word; native code calls this one the card, and the runtime's own state,
// `ui.peek`, keeps its old name: neither is seen by a person or a theme.)
//
// The theme draws it: its guarded `<template m-part="preview">` in `<m-preview>` while `preview` is set, with an
// `<m-preview-page>` where the card's page goes (Margin.app places the card's Safari window exactly there: the element
// is measured as `<m-page>` is, ui/render.ts View.measurePeekPage, and sent with the page's layout) and a bar for its
// buttons (`preview.back`, `preview.forward`, `preview.copyUrl`, `preview.expand`, `preview.close`). The dimmed page
// around it and its frame are the theme's CSS; the theme sees `preview.loading` (its window not in place yet:
// `<m-preview-page>` covered), `preview.ready` (in place: `<m-preview-page>` clear, the page showing through),
// `preview.closing` (going: its open reversed, then gone after CARD_MOTION_MS) and `preview.morphing` (on its way out of
// the clicked link or back into it: its window isn't in place, so the theme dims the whole page area, no hole).
//
// Out of the link and back (ui/card-motion.ts, Arc's Peek as measured): a page's click says where its link is (the
// `peek` push's `from`, the page area's points, with `growing` while the app waits to put the card's window in place).
// The theme's card box (the element with `m-preview-card`) is played from the link to its place as one Web Animation;
// then the app is told (`peek.grown`) and puts the window in place under the card's cover, which clears once it's there
// (`ready`). A person's close (Margin's own, or the app's `peek: null` with `into`) covers the page at once, holds the
// card where it is until the app has taken its window away (its `gone` word, CARD_GONE_MAX_MS at most), then plays it
// back into the link. Reduce Motion, no link, Expand, the card hidden with its opener, or a theme with no
// `m-preview-card`: the theme's own open and close, as before.
//
// What comes from where:
// - Margin.app says what the card is (`show`: its `peek` push; null: it closed it, animated out here).
// - Its buttons go to the app (host.perform `peek.*`, the app's own names); Close and Expand also start the card's
//   going here at once, so the window under `<m-preview-page>` is covered before the app parks or moves it.
// - Quick Tab (⌥⌘N, `quickTab.open`): the card with Margin's own field (`m-input="preview"`) and no page yet. Return
//   takes what's typed as the palette does (shared/search.ts resolveInput: an address, else a search) and asks the app
//   for the card at it (`peek.go`); Escape closes it. A host with no card (no Margin.app): a new tab at it.
// - A palette row taken with ⌥⌘⏎ (`openAt`, Arc's Little Arc from its command bar): the card at its page or search, the
//   same way, with no field first.
// - Escape anywhere in Margin's UI while the card is open (no menu, palette or field of another kind in the way)
//   closes it; ⌘↩ expands it.
import type { Rt } from '../runtime.ts';
import { isBrowserPage, isLocalAddress, NOT_OURS, resolveInput } from '../../../../extension/shared/search.ts';
import { cardKeyframes, openProgress, type Box } from '../card-motion.ts';

/** The card's open and close: about 150 ms (Tirth, 2026-11-21), transform and opacity only. */
export const CARD_MOTION_MS = 150;
/** A close into the link waits this long at most for the app to take the card's window away (a safety net: the app
 *  parks it in about 50 ms). */
export const CARD_GONE_MAX_MS = 400;
/** The largest number a link's box may hold, each way (margin-core card.rs LINK_LIMIT). */
const LINK_LIMIT = 100_000;

/** The link's box from the app's word (`from`: [x, y, width, height], the page area's points), or null. */
export function linkFrom(v: unknown): Box | null {
  if (!Array.isArray(v) || v.length !== 4 || !v.every((x) => typeof x === 'number' && Number.isFinite(x) && Math.abs(x) <= LINK_LIMIT)) return null;
  if (v[2] < 1 || v[3] < 1) return null;
  return { x: v[0], y: v[1], width: v[2], height: v[3] };
}

export function installCard(rt: Rt) {
  const { view, container } = rt;
  let closing: ReturnType<typeof setTimeout> | null = null;
  let focusField = false;
  const isField = (el: EventTarget | null) => !!el && view.inputs.get(el as Element) === 'preview';
  const spaceNow = () => rt.vm?.space?.id ?? null;

  function stopClosing() { if (closing) { rt.cancel(closing); closing = null; } }

  // ---- out of the link and back into it (ui/card-motion.ts) ----
  // `motion` the animation playing (the open's or the close's), `hold` the close's card held where it is while its window
  // goes, `growWanted` an open to start once the card is drawn, `shrinkWanted` a close waiting for the window to go.
  type Motion = { kind: 'grow' | 'shrink', el: HTMLElement, anim: Animation, started: number, timer: ReturnType<typeof setTimeout>, near?: Animation, told?: boolean };
  let motion: Motion | null = null;
  let hold: Animation | null = null;
  let growWanted = false;
  let shrinkWanted: { el: HTMLElement, frames: Keyframe[], ms: number, timer: ReturnType<typeof setTimeout> } | null = null;
  const now = () => rt.win.performance?.now?.() ?? Date.now();
  const reduced = () => rt.win.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
  const canMove = () => !reduced() && typeof (rt.win as any).Element?.prototype?.animate === 'function';
  /** The theme's card box (Margin's default card's too). */
  const cardEl = () => (view.rootElement()?.querySelector('[m-preview-card]') as HTMLElement | null) ?? null;
  /** An element's box as laid out (offsets: no transform, so a card mid-motion measures where it rests), in the
   *  container's coordinates, as View.measurePeekPage measures `<m-preview-page>`. */
  function laidBox(el: HTMLElement): Box | null {
    if (!el.isConnected || typeof el.offsetWidth !== 'number' || el.offsetWidth <= 0 || el.offsetHeight <= 0) return null;
    let x = 0, y = 0;
    for (let n: HTMLElement | null = el; n; n = n.offsetParent as HTMLElement | null) {
      x += n.offsetLeft;
      y += n.offsetTop;
      const p = n.offsetParent as HTMLElement | null;
      if (p) { x += p.clientLeft; y += p.clientTop; }
    }
    const c = container.nodeType === 9 ? { left: 0, top: 0 } : (container as ShadowRoot).host.getBoundingClientRect();
    return { x: x - c.left, y: y - c.top, width: el.offsetWidth, height: el.offsetHeight };
  }
  /** The link's box in the container's coordinates (`from` is the page area's). */
  function linkBox(from: Box | null | undefined): Box | null {
    const g = from ? view.measure() : null;
    return g && from ? { x: g.insets.left + from.x, y: g.insets.top + from.y, width: from.width, height: from.height } : null;
  }
  const radiusOf = (el: HTMLElement) => parseFloat(rt.win.getComputedStyle(el).borderBottomLeftRadius) || 0;
  /** A line for Margin.app's log (Diagnostics), what the card's motion did. */
  const say = (text: string) => { (rt.host as { note?: (t: string) => void }).note?.(`preview card: ${text}`); };
  /** The app told the card's grow is over (or that there's none to wait for): its window may come. */
  const grown = () => { rt.host.perform?.('peek.grown', {}); };

  function stopMotion() {
    growWanted = false;
    if (shrinkWanted) { rt.cancel(shrinkWanted.timer); shrinkWanted = null; }
    if (motion) { rt.cancel(motion.timer); motion.anim.cancel(); motion.near?.cancel(); motion = null; }
    if (hold) { hold.cancel(); hold = null; }
  }

  /** The open, once the card is drawn: from the link to its place, then the app told. */
  function startGrow() {
    growWanted = false;
    const cur = rt.ui.peek;
    const el = cur?.growing ? cardEl() : null;
    const card = el ? laidBox(el) : null;
    const link = linkBox(cur?.from);
    const kf = el && card && link ? cardKeyframes(link, card, { radius: radiusOf(el) }) : null;
    if (!el || !kf || !link) { say('opened without growing (no card box or link to grow from)'); return endGrow(); }
    const anim = el.animate(kf.frames, { duration: kf.ms, easing: 'linear', fill: 'both' });
    say(`out of its link (${Math.round(link.width)}×${Math.round(link.height)} at ${Math.round(link.x)},${Math.round(link.y)}), ${kf.ms} ms, near its place at ${kf.nearMs}`);
    // (The app told as soon as the card is near enough its place for good, on the same timeline (an empty animation
    // as long): its window comes under the card while the spring's last pixel settles, its cover cleared after.)
    const near = el.animate([], { duration: kf.nearMs });
    const m: Motion = { kind: 'grow', el, anim, near, started: now(), timer: rt.later(() => { if (motion === m) endGrow(); }, kf.ms + 300) };
    motion = m;
    near.finished.then(() => { if (motion === m && !m.told) { m.told = true; grown(); } }, () => {});
    anim.finished.then(() => { if (motion === m) endGrow(); }, () => {});
  }
  function endGrow() {
    const m = motion?.kind === 'grow' ? motion : null;
    if (m) { rt.cancel(m.timer); m.anim.cancel(); m.near?.cancel(); motion = null; }
    growWanted = false;
    const cur = rt.ui.peek;
    if (cur?.growing) rt.setUi({ peek: { ...cur, growing: false } });
    if (!m?.told) grown();
  }

  function startShrink(why = `its window's word not come in ${CARD_GONE_MAX_MS} ms`) {
    const w = shrinkWanted;
    if (!w) return;
    say(`into its link (${why})`);
    shrinkWanted = null;
    rt.cancel(w.timer);
    // (The hold kept under it until it's gone: a new animation applies only from its first frame, and the frame
    // between would show the card as the theme's own close has it by then.)
    const anim = w.el.animate(w.frames, { duration: w.ms, easing: 'linear', fill: 'forwards' });
    const m: Motion = { kind: 'shrink', el: w.el, anim, started: now(), timer: rt.later(() => { if (motion === m) endShrink(); }, w.ms + 300) };
    motion = m;
    anim.finished.then(() => { if (motion === m) endShrink(); }, () => {});
  }
  function endShrink() {
    const m = motion?.kind === 'shrink' ? motion : null;
    if (m) { rt.cancel(m.timer); motion = null; }
    if (rt.ui.peek?.closing) rt.setUi({ peek: null });
    m?.anim.cancel();
    if (hold) { hold.cancel(); hold = null; }
  }

  /** The app's word on the card (its `peek` push): shown as it says; null: it's gone (animated out: back into its link
   *  when `into`, a person closed it). `gone`: the app took a closed card's window away (out of sight now): a card
   *  held over it closes into its link (nothing else changes). */
  function show(next: any, { into = false, gone = false }: { into?: boolean, gone?: boolean } = {}) {
    if (gone) { if (shrinkWanted) startShrink('its window gone'); return true; }
    if (!next || typeof next !== 'object') return close({ tell: false, into });
    stopClosing();
    const cur = rt.ui.peek;
    const url = typeof next.url === 'string' ? next.url : '';
    const littleArc = next.littleArc === true;
    if (!url && !littleArc && next.loading === false) return close({ tell: false });
    // (A card coming where none is, or over one going: a new one, out of its link if it says where that is; the app
    // waits for `peek.grown` only when it says `growing`, told at once when it won't grow here.)
    const fresh = !cur || !!cur.closing;
    if (cur?.closing && (motion || hold || shrinkWanted)) say('a card over one still going: its close stopped');
    if (fresh) { stopMotion(); pageColor = null; }
    const from = linkFrom(next.from);
    let growing = !fresh && !!cur?.growing;
    if (next.growing === true && fresh && from && !littleArc && canMove()) { growing = true; growWanted = true; }
    else if (next.growing === true && !growing) grown();
    // (Quick Tab's field keeps what's typed while the app's word comes.)
    const query = littleArc && cur?.littleArc ? cur.query ?? '' : '';
    if (littleArc && !cur?.littleArc) focusField = true;
    rt.setUi({
      peek: {
        url, title: typeof next.title === 'string' ? next.title : '', spaceId: typeof next.spaceId === 'string' ? next.spaceId : cur?.spaceId ?? spaceNow(),
        littleArc, loading: next.loading !== false, closing: false, query,
        canGoBack: typeof next.canGoBack === 'boolean' ? next.canGoBack : null, canGoForward: typeof next.canGoForward === 'boolean' ? next.canGoForward : null,
        from: fresh ? from : cur?.from ?? from, growing, intoLink: false,
      },
    });
    return true;
  }

  /** The card closed: animated out, then gone; `tell`: the app told (a press here), not when it said so itself;
   *  `into`: back into the link it came from when there's one (Expand: not). */
  function close({ tell = true, into = true }: { tell?: boolean, into?: boolean } = {}) {
    const cur = rt.ui.peek;
    if (!cur) return false;
    if (tell) rt.host.perform?.('peek.close', {});
    if (cur.closing) return true;
    // (Closed on its way out: back from where it got to.)
    const from = motion?.kind === 'grow' ? openProgress(now() - motion.started) : 1;
    const el = cardEl();
    const card = el ? laidBox(el) : null;
    const link = into && !cur.littleArc && canMove() ? linkBox(cur.from) : null;
    const kf = el && card && link ? cardKeyframes(link, card, { close: true, from, radius: radiusOf(el) }) : null;
    stopMotion();
    stopClosing();
    if (el && kf) {
      // (Held where it is, its page covered, while the app takes its window away; then into the link.)
      const first = { ...kf.frames[0] };
      delete first.offset;
      // (A running animation, not a finished one's fill: WebKit plays the theme's own close on the compositor over a
      // finished animation's fill (the real screen, 2026-12-05: the card faded while held), never over a running one.
      // Cancelled once the close into the link is over; its length only has to outlast that.)
      hold = el.animate([first, first], { duration: 60_000, fill: 'both' });
      rt.setUi({ peek: { ...cur, closing: true, growing: false, intoLink: true } });
      shrinkWanted = { el, frames: kf.frames, ms: kf.ms, timer: rt.later(() => startShrink(), CARD_GONE_MAX_MS) };
      say(`closing, held over its window${from < 1 ? ` (closed on its way out, ${Math.round(from * 100)}%)` : ''}`);
      // (Nothing of Margin.app's to wait for in a browser's own window: no card window there.)
      if (!(rt.host as { appWindow?: boolean }).appWindow) startShrink('no window of the app\'s');
      return true;
    }
    rt.setUi({ peek: { ...cur, closing: true, growing: false, intoLink: false } });
    closing = rt.later(() => { closing = null; if (rt.ui.peek?.closing) rt.setUi({ peek: null }); }, CARD_MOTION_MS);
    return true;
  }

  let splitting = false;
  async function split() {
    const card = rt.ui.peek;
    if (splitting || !card?.url || card.littleArc || card.closing) return false;
    const why = rt.behaviors.split?.refusesNewPane?.(card.url);
    if (why) { rt.showToast(why); return false; }
    splitting = true;
    try {
      const opened = await rt.host.send('peek.split', { windowId: rt.windowId() });
      if (opened === true && rt.ui.peek === card) close({ tell: false, into: false });
      if (opened !== true) rt.showToast('Couldn’t open this preview in Split View');
      return opened === true;
    } finally { splitting = false; }
  }

  function expand(destination?: string) {
    const cur = rt.ui.peek;
    if (!cur || cur.littleArc || !cur.url) return false;
    const spaceId = destination ?? cur.spaceId ?? spaceNow();
    if (rt.host.perform?.('peek.expand', { url: cur.url, spaceId })) { close({ tell: false, into: false }); return true; }
    // (No card host: the page in a new tab of the space, as before.)
    void rt.send('newTab', { windowId: rt.windowId() ?? undefined, url: cur.url, spaceId: spaceId ?? undefined });
    close({ tell: false, into: false });
    return true;
  }

  function openLittleArc() {
    if (rt.vm?.prompt) return false; // (under a question of Margin's its field would take the keys unseen)
    rt.behaviors.menus?.close?.();
    if (rt.ui.palette?.open) rt.dispatch('palette.close', undefined, 'behavior');
    stopClosing();
    stopMotion();
    focusField = true;
    const spaceId = spaceNow();
    rt.setUi({ peek: { url: '', title: '', spaceId, littleArc: true, loading: false, closing: false, query: '' } });
    rt.host.perform?.('peek.littleArc', { spaceId });
    return true;
  }

  function pick(index: number) {
    const row = rt.vm?.preview?.suggestions[index];
    return !!row && go(row.url);
  }

  /** Quick Tab's field taken (Return): the card at that address or search. */
  function go(text: string) {
    const cur = rt.ui.peek;
    if (cur?.littleArc && isLocalAddress(text)) {
      if (!rt.runQuery(text)) return false;
      return close({ into: false });
    }
    const target = resolveInput(text);
    if (cur?.littleArc && isBrowserPage(text)) rt.showToast(NOT_OURS);
    if (!cur?.littleArc || !target) return false;
    const spaceId = cur.spaceId ?? spaceNow();
    const payload = target.kind === 'url' ? { url: target.url, spaceId } : { query: target.query, spaceId };
    if (rt.host.perform?.('peek.go', payload)) {
      // (A search's address is the app's to make, from the engine Safari searches with: shown as its word comes.)
      rt.setUi({ peek: { ...cur, littleArc: false, loading: true, url: target.kind === 'url' ? target.url : '', title: target.kind === 'url' ? '' : target.query } });
      return true;
    }
    rt.setUi({ peek: null });
    if (target.kind === 'url') void rt.send('newTab', { windowId: rt.windowId() ?? undefined, url: target.url, spaceId: spaceId ?? undefined });
    else void rt.send('search', { windowId: rt.windowId() ?? undefined, query: target.query });
    return true;
  }

  /**
   * A page or a search opened straight in the card, as Quick Tab's Return opens one without its field first: a palette
   * row taken with ⌥⌘⏎ (Arc's: its Little Arc at the row's page). A host with no card (no Margin.app): a new tab at it.
   */
  function openAt(target: { url?: unknown, query?: unknown } | null | undefined) {
    const url = typeof target?.url === 'string' && /^https?:\/\//i.test(target.url) ? target.url : null;
    const query = typeof target?.query === 'string' && target.query.trim() ? target.query.trim() : null;
    if (!url && !query) return false;
    rt.behaviors.menus?.close?.();
    stopClosing();
    const spaceId = spaceNow();
    if (rt.host.perform?.('peek.go', url ? { url, spaceId } : { query, spaceId })) {
      // (A search's address is the app's to make, from the engine Safari searches with: shown as its word comes.)
      rt.setUi({ peek: { url: url ?? '', title: url ? '' : query ?? '', spaceId, littleArc: false, loading: true, closing: false, query: '' } });
      return true;
    }
    if (url) void rt.send('newTab', { windowId: rt.windowId() ?? undefined, url, spaceId: spaceId ?? undefined });
    else void rt.send('search', { windowId: rt.windowId() ?? undefined, query });
    return true;
  }

  rt.listen(container, 'keydown', (e: KeyboardEvent) => {
    const cur = rt.ui.peek;
    if (!cur || e.isComposing || e.defaultPrevented) return;
    if (isField(e.target)) {
      const rows = rt.vm?.preview?.suggestions ?? [];
      const index = rows.findIndex(row => row.selected);
      if (rows.length && !e.metaKey && !e.ctrlKey && !e.altKey && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
        e.preventDefault();
        const choice = e.key === 'ArrowDown' ? (index + 1) % rows.length : index <= 0 ? rows.length - 1 : index - 1;
        rt.setUi({ peek: { ...cur, choice } });
        cardEl()?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
        return;
      }
      if (e.key === 'Enter' && !e.metaKey && !e.ctrlKey && !e.altKey) {
        e.preventDefault();
        if (index >= 0) pick(index); else go((e.target as HTMLInputElement).value);
        return;
      }
      if (e.key === 'Escape') { e.preventDefault(); close(); return; }
      return;
    }
    // (Another of Margin's things open over it has its own Escape: a menu, the palette, a field being edited.)
    if (rt.ui.menu || rt.ui.palette?.open || rt.ui.editor || rt.ui.editing) return;
    if (e.key === 'Escape') { e.preventDefault(); close(); }
    else if (e.key === 'Enter' && e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey) { e.preventDefault(); expand(); }
  });

  // ---- the page area, for the theme's CSS (and Margin's default card) ----
  // While a card is up, the page's place (`<m-page>`'s content box, as the view measures it) is on the theme's root as
  // `--m-page-left`, `--m-page-top`, `--m-page-right`, `--m-page-bottom` (px from the window's edges) and
  // `--m-page-radius`: a theme's `<m-preview>` lays its dim over the page area alone with them. And its page's own colour, if
  // that's known (`m-page-under`, `--m-page-under`: ui/render.ts): a first card has the page behind it covered while Safari
  // makes its window, and that cover in the theme's loader's white was a flash round the card over a dark page.
  // And the colour of the card's own page as it said it, while the card is at that site (`--m-peek-color`): what covers the page
  // as the card closes. Without it a dark page turned into a light sheet for that moment.
  let pageColor: { site: string, color: string } | null = null;
  const siteOf = (url: unknown) => { try { return new URL(String(url)).origin; } catch { return ''; } };
  function color(url: unknown, said: unknown) {
    if (!rt.ui.peek || rt.ui.peek.littleArc || !siteOf(url) || typeof said !== 'string' || !/^#[0-9a-f]{6}$/.test(said)) return;
    pageColor = { site: siteOf(url), color: said };
    placePage();
  }
  let placedKey = '';
  function placePage() {
    const root = view.rootElement() as HTMLElement | null;
    if (!root?.style) return;
    const g = rt.ui.peek ? view.measure() : null;
    const tab = g ? rt.vm?.tab : null;
    const under = tab?.id != null && tab.url ? rt.host.toolbarTints?.get(tab.id, tab.url, false) ?? null : null;
    const its = g && pageColor?.site === siteOf(rt.ui.peek?.url) ? pageColor.color : null;
    const key = g ? JSON.stringify([g.insets, g.radius, under, its]) : '';
    if (key === placedKey) return;
    placedKey = key;
    const names = ['left', 'top', 'right', 'bottom'] as const;
    for (const n of names) {
      if (g) root.style.setProperty(`--m-page-${n}`, `${g.insets[n]}px`); else root.style.removeProperty(`--m-page-${n}`);
    }
    if (g) root.style.setProperty('--m-page-radius', `${g.radius}px`); else root.style.removeProperty('--m-page-radius');
    if (under) root.style.setProperty('--m-page-under', under); else root.style.removeProperty('--m-page-under');
    root.toggleAttribute('m-page-under', !!under);
    if (its) root.style.setProperty('--m-peek-color', its); else root.style.removeProperty('--m-peek-color');
  }

  // ---- nothing of the page's place painted inside the card's page ----
  // `<m-preview-page>` is see-through once the card's window is in place, so whatever Margin's page draws in `<m-page>`
  // under it (a split's dividers and toolbar bands, a pane's loader, a theme's pane ring) would show across the card's
  // page (the real screen, 2026-11-21: a stacked split's band drawn as a stripe through the card). While a card is up,
  // `<m-page>` is clipped to everything but the card's page box (`m-card-clip`, an even-odd path in its own border box,
  // its outer edge far outside it so a theme's frame or shadow on it is never cut), so nothing of it paints or takes a
  // press there; the dividers aren't reported as taking the pointer meanwhile either (host-app.ts hitRects: the dim
  // around the card is Margin's, the card's page the card's). Not cut while the card is on its way out of its link or
  // going: it's opaque then and not over all of its place, and a hole stood there in the page's toolbar.
  let clipped: HTMLElement | null = null;
  let clipKey = '';
  function clipPage() {
    const pageEl = view.pageEl as HTMLElement | null;
    const cur = rt.ui.peek;
    const box = cur ? view.measurePeekPage() : null;
    const g = box && pageEl?.isConnected ? view.measure() : null;
    let key = '';
    if (box && g && box.width > 0 && box.height > 0) {
      const n = (v: number) => Math.round(v * 100) / 100;
      const x = n(box.x - g.outer.left), y = n(box.y - g.outer.top), far = 100000, w = n(box.width), h = n(box.height);
      // (Round where the card is: its lower corners, and its upper ones, which lie over the toolbar, where the theme has no bar over its page.)
      const r = n(Math.min(box.radius, w / 2, h / 2)), up = box.top ? r : 0;
      const corner = (by: number, dx: number, dy: number) => (by ? `a${by} ${by} 0 0 1 ${dx * by} ${dy * by}` : '');
      const hole = `M${n(x + up)} ${y}h${n(w - 2 * up)}${corner(up, 1, 1)}v${n(h - up - r)}${corner(r, -1, 1)}h${n(2 * r - w)}${corner(r, -1, -1)}v${n(up + r - h)}${corner(up, 1, -1)}Z`;
      key = cur!.growing || cur!.closing ? 'none' : `path(evenodd, "M${-far} ${-far}H${far}V${far}H${-far}Z ${hole}")`;
    }
    if (clipped && clipped !== pageEl) { clipped.style.removeProperty('clip-path'); clipped.removeAttribute('m-card-clip'); clipped = null; clipKey = ''; }
    if (!pageEl?.style || key === clipKey) return;
    clipKey = key;
    if (key) {
      pageEl.style.setProperty('clip-path', key, 'important');
      pageEl.setAttribute('m-card-clip', '');
      clipped = pageEl;
    } else {
      pageEl.style.removeProperty('clip-path');
      pageEl.removeAttribute('m-card-clip');
      clipped = null;
    }
  }

  // ---- Margin's default card (a theme with no `preview` part of its own) ----
  // Centred in the page area, 8% of it each side and 7% above and below (at least 420×320), a 52 pt bar over its page
  // (back, forward, the address, Copy URL, Open in Space, Close; Quick Tab: the field), the page area around it dimmed
  // (ui/render.ts BASE_CSS `m-preview[m-default]`, which a theme's CSS can restyle). Margin's own elements, its own words.
  let dflt: { el: HTMLElement, host: HTMLElement, field: HTMLInputElement } | null = null;
  function ownPreview(root: Element) {
    const slot = root.querySelector('m-preview:not([m-default])');
    return !!slot && slot.childElementCount > 0;
  }
  function makeDefault() {
    const doc = rt.doc;
    const el = doc.createElement('m-preview');
    el.setAttribute('m-default', '');
    const card = doc.createElement('div');
    card.setAttribute('m-preview-card', '');
    card.setAttribute('role', 'dialog');
    const bar = doc.createElement('div');
    bar.setAttribute('m-preview-bar', '');
    const button = (action: string, label: string, text: string) => {
      const b = doc.createElement('button');
      b.type = 'button';
      b.setAttribute('m-preview-button', action);
      b.setAttribute('aria-label', label);
      b.textContent = text;
      b.addEventListener('click', (e) => { e.preventDefault(); if (e.isTrusted) rt.dispatch(action, undefined, 'behavior'); });
      return b;
    };
    const host = doc.createElement('span');
    host.setAttribute('m-preview-host', '');
    const field = doc.createElement('input');
    field.setAttribute('m-preview-field', '');
    field.type = 'text';
    field.spellcheck = false;
    field.autocomplete = 'off';
    field.placeholder = 'Search or enter address';
    field.addEventListener('keydown', (e) => {
      if (e.isComposing) return;
      if (e.key === 'Enter') { e.preventDefault(); go(field.value); } else if (e.key === 'Escape') { e.preventDefault(); close(); }
    });
    bar.append(button('preview.back', 'Back', '\u2039'), button('preview.forward', 'Forward', '\u203a'), host, field,
      button('preview.copyUrl', 'Copy URL', 'Copy URL'), button('preview.expand', 'Open in Space', 'Open in Space'), button('preview.close', 'Close', '\u2715'));
    const page = doc.createElement('m-preview-page');
    card.append(bar, page);
    el.append(card);
    // (A press on the dimmed page around it while it takes the pointer, Quick Tab's or one loading: closed. Once its
    // window is in place, Margin.app catches that press itself: docs/PEEK-SPLIT.md §2.)
    el.addEventListener('click', (e) => { if (e.isTrusted && e.target === el) close(); });
    return { el, host, field };
  }
  function followDefault() {
    const root = view.rootElement() as HTMLElement | null;
    const cur = rt.vm?.preview ?? null;
    if (!root || !cur || ownPreview(root)) { dflt?.el.remove(); if (!cur) dflt = null; return; }
    dflt ??= makeDefault();
    const { el, host, field } = dflt;
    el.toggleAttribute('m-loading', cur.loading);
    el.toggleAttribute('m-closing', cur.closing);
    el.toggleAttribute('m-morphing', cur.morphing);
    el.toggleAttribute('m-quick-tab', cur.quickTab);
    if (host.textContent !== cur.host) host.textContent = cur.host;
    el.querySelector('[m-preview-card]')?.setAttribute('aria-label', cur.title);
    if (el.parentNode !== root) root.appendChild(el);
    if (cur.quickTab && focusField) { focusField = false; field.value = cur.query; field.focus(); }
  }

  return {
    show, color, close, expand, split, pick, openLittleArc, go, openAt,
    onInput(name: string, value: string) {
      if (name !== 'preview' || !rt.ui.peek?.littleArc) return;
      const query = String(value).slice(0, 2048);
      if (dflt) { rt.ui.peek.query = query; return; }
      rt.setUi({ peek: { ...rt.ui.peek, query, choice: -1 } });
    },
    afterRender() {
      placePage();
      followDefault();
      clipPage();
      if (growWanted) startGrow();
      if (!focusField || !rt.ui.peek?.littleArc) return;
      const field = view.input('preview');
      if (!field) return;
      focusField = false;
      field.focus();
      field.select?.();
    },
    /** The page's place changed (a resize, the sidebar): the page area's variables follow. */
    layout() { placePage(); clipPage(); },
    destroy() {
      stopClosing(); stopMotion(); dflt?.el.remove(); dflt = null;
      if (clipped) { clipped.style.removeProperty('clip-path'); clipped.removeAttribute('m-card-clip'); clipped = null; }
    },
  };
}
