// Two fingers sideways over the sidebar switch space (Arc; themes/arcadia/
// sidebar.js "swipe between spaces", the gesture itself shared/
// space-swipe.ts): `m-swipe="spaces"` marks the part that swipes. While the
// fingers move it has the class `m-swiping` and `--m-swipe-offset` (px, > 0
// toward the previous space; past the first or last space it resists), for
// the theme to move it with; let go past a third of its width, or with a
// flick, and the space that way is shown (as its chip pressed: at once,
// from the top of its list), else it goes back. Then `m-settling` for
// SETTLE_MS, with the offset at its end (a whole width that way, or 0).
// Not with a mouse wheel (or Shift), over something that scrolls sideways,
// with one space (unless the theme has Arc's ends, below), while the sidebar
// is hidden or something is under way (renaming, a menu, a drag).
//
// A theme may ask for Arc's or Dia's own feel (`--m-swipe-feel: arc | dia` on
// the swiping part; shared/space-swipe.ts ARC and FEELS, from their code): the
// sidebar at half the fingers' distance, their choice at the lift (the speed
// over the last 100 ms, else the nearest space), their rubber band, the settle
// their spring (Arc 0.4 s, Dia 0.25 s) played as one CSS animation the system
// runs (`--m-swipe-settle`, its time and the `cubic-bezier()` nearest to it, from
// `--m-swipe-from`, under `m-settling`: the theme's moving part plays its own
// keyframes with them, its end held). For themes that enable trackpad feedback,
// the user selects the cues in Appearance. The trackpad's own phases say when
// the fingers touch and lift (`m-wheel-phase`, app/shared/host/overlay.ts):
// let go at the lift, the momentum after it never moves the space, and fingers
// resting mid-swipe keep it held, as in Arc. With Arc's or Dia's feel, fingers
// touching while it settles catch it where it's drawn (`catchSettle`, as both
// do), the space nearest that place the one swiped from.
//
// A space with a theme of its own slides in as any, in the theme on screen; that theme then comes in over the window
// (ui/next-space.ts), from the last of the settle on (`COMES`).
//
// The space coming in changes the colour as far as it's drawn (Arc: docs/ARC-SIDEBAR.md "The space's colour in a
// switch"): while the fingers move, and frame by frame as it settles (where the moving part is drawn, so the colour
// keeps to the slide's own curve), the runtime's `blendSpace` (its background over this one's, its colour on the
// theme's root); gone as it lands, the space's own then. Its copy beside this one is drawn in its own colours (the
// custom properties its own theme root is drawn with).
//
// The ends, as Arc's (docs/ARC-SIDEBAR.md "The ends of the spaces"), for a theme that asks (`--m-swipe-ends: arc` on
// the swiping part): past the first space its Library comes in (a swipe toward it, or the box button's `slideLibrary`):
// nothing of the space moves with the fingers; Margin gives the theme's root `--m-library-progress` (0 to 1, how far
// it's come) and `m-library-swipe`, and the theme draws it (the Library sliding in, the space going, the sidebar as wide
// as the Library where the page can make room); let go, it settles on the swipe's spring and the Library is open (or
// not). A swipe toward the next space from the Library takes it back the same way. Past the last space, the rubber band
// as before, and Margin gives the swiping part `m-pull`, `--m-pull` (px drawn) and `--m-pull-progress` (0 to 1 of
// PULL_ARM), `m-pull-armed` past it (Arc's lit edge and "+" there, the theme's); let go armed, Create a Space opens
// (ui/behaviors/ends.ts); `m-pull-leaving` while the "+" goes. From Create a Space, a swipe toward the previous space
// (the space it was opened from, drawn beside it) cancels it.
import type { Rt } from '../runtime.ts';
import { sidebarUnder, type ViewModel } from '../view-model.ts';
import { canScrollX } from '../../../../extension/shared/gestures.ts';
import { createSpaceSwipe, settle, rubberBand, settleArc, rubberBandArc, rubberBandArcInverse, springArc, springKeyframes, switchEasing, themedEasing, bezierOf, ARC, FEELS, DEFAULTS as SWIPE } from '../../../../extension/shared/space-swipe.ts';
import { createSwipeFeedback } from '../swipe-feedback.ts';
import { View } from '../render.ts';
import { spaceShowsSplit } from '../picks.ts';
import { closeSlot, createSwaps, openSlot, panesOf, staysOf, swapsOf, type Swap, type SwipeSlot } from '../swipe-slot.ts';

export const SETTLE_MS = 220;
// (A theme's own settle, without Arc's or Dia's feel: about the ease-out themes give it, for what's drawn beside it.)
const EASE_OUT = Array.from({ length: 23 }, (_, i) => Math.round((1 - (1 - i / 22) ** 3) * 1000) / 1000);
// Past the last space, how far the space is drawn (px, its rubber band) before letting go makes a space: Arc's, read
// from a recording (docs/ARC-SIDEBAR.md "The ends of the spaces": its "+" turns white 24–25 pt in).
export const PULL_ARM = 24;
// How long the "+" takes to go once let go (Arc: three frames out of the sidebar's edge).
const PULL_LEAVE_MS = 160;
// A settle's space asked of the app this long after it at the latest (`askShown`: two frames, usually).
const ASK_MS = 80;
const ASK_FRAMES = 1; // (`askAfter`: those two frames)
// A settle this near its end (px) is as good as there: a split is asked for then.
const NEARLY = 4;
// The Library's rows out of view are drawn this long after its slide.
const FILL_MS = 120;
// The spaces beside the one shown are made again once nothing has changed for this long.
const QUIET_MS = 500;
// So long after a space is come to its own changes (its page, its theme) are part of coming to it.
const CAME_MS = 1500;
// With this much of its way to go (of the slot's width) the space's own theme begins to come in: the spring's long end and
// its first, faint frames are one motion. The app is asked no sooner for a space in the other light or dark.
const COMES = 0.05, TURNS = 0.1;
// (Under the app's picture of the window, once the slide is in, its last frames drawn: it's in the picture. Taken with 14 px
// to go, the sidebar stood beside its place until it came apart, 2026-12-28.)
const STILL_MS = 60;
// The space left is kept drawn meanwhile (the slide's end is), at most this long after it.
const THEMED_MS = 1800;
// (A space whose page is one of Margin's own, asked for once its drawing covers what's there: at the latest.)
const COVERS_MS = 1500;
// A slide that waits to be painted where it starts (`slideTo`) goes by itself after this.
const SEEN_MS = 120;
// The ends' places among the neighbours: the Library (before the first space), back from it (the space it covers),
// back from Create a Space (the space it was opened from).
const LIBRARY = '\u0000library', LIBRARY_BACK = '\u0000library-back', BACK = '\u0000back';
const ends = (id: string | null | undefined) => id === LIBRARY || id === LIBRARY_BACK || id === BACK;
// The trackpad's phases known: a swipe whose fingers are down is let go anyway after this long with no event (its
// lift lost: never held for good). Read where it's used: tests whose steps take longer than this under a loaded Mac
// (the theme tests' held swipes) stretch it (`swipeTimes.heldMaxMs`), so their fingers' rest isn't taken for a lift.
export const swipeTimes = { heldMaxMs: 2000 };

// The trackpad's phases (Margin.app tells them: `m-wheel-phase`), the document's: known at all, the fingers down, the
// momentum after a lift under way. Kept past a runtime (a theme drawn anew makes another): a swap to a space's other
// theme lands as the swipe's settle ends, its momentum still coming (told once, as it begins); a new runtime that hadn't
// heard it took that momentum for a swipe and slid on to the next space (2026-12-08, Tirth: "when I swipe one time it
// slowly swipe 2 spaces ahead/behind"). Heard by the document's own listener, added before any runtime's (each
// runtime's sees them already told).
type Phases = { known: boolean, fingers: boolean, momentum: boolean, said: { at: number, phase: string }[] };
const documentPhases = new WeakMap<Document, Phases>();
export function wheelPhases(doc: Document): Phases {
  let phases = documentPhases.get(doc);
  if (phases) return phases;
  const own: Phases = { known: false, fingers: false, momentum: false, said: [] };
  documentPhases.set(doc, own);
  doc.addEventListener('m-wheel-phase', (e) => {
    const phase = (e as CustomEvent).detail?.phase;
    const told = (e as CustomEvent).detail?.at;
    const last = own.said[own.said.length - 1]?.at ?? -Infinity;
    own.said.push({ at: Math.max(last, typeof told === 'number' && Number.isFinite(told) ? told : performance.now()), phase: String(phase) });
    if (own.said.length > 32) own.said.shift();
    own.known = true;
    if (phase === 'mayBegin' || phase === 'began') { own.fingers = true; own.momentum = false; }
    else if (phase === 'momentum') own.momentum = true;
    else if (phase === 'momentumEnd') own.momentum = false;
    else if (phase === 'ended' || phase === 'cancelled') own.fingers = false;
  });
  return own;
}
// Where the trackpad's gesture was at `t` (a wheel event's own time, `timeStamp`, the page's clock): the fingers down
// (`mayBegin`, `began`), lifted (`ended`, `cancelled`, no momentum yet), its momentum under way, or over (`idle`); null:
// no phase ever told. By the phases' own times (the app's, `at`), so a wheel event WebKit hands on after a phase told
// later is placed where it happened: the page busy as a swipe begins, its moves came merged after the lift's message,
// and were taken for its momentum and dropped (2026-12-11, traced: one back-to-back swipe in three sprang back).
// (A touch's own move is the wheel event of the very event it's told with: its time taken a little early, TOUCH_SLACK_MS,
// so that move is the touch's, never one before it.)
const TOUCH_SLACK_MS = 2;
const touchPhase = (phase: string) => phase === 'mayBegin' || phase === 'began';
const saidAt = (s: { at: number, phase: string }) => (touchPhase(s.phase) ? s.at - TOUCH_SLACK_MS : s.at);
export function phaseAt(p: Phases, t: number): 'fingers' | 'lifted' | 'momentum' | 'idle' | null {
  if (!p.known) return null;
  for (let i = p.said.length - 1; i >= 0; i--) {
    const s = p.said[i];
    if (saidAt(s) > t) continue;
    return s.phase === 'mayBegin' || s.phase === 'began' ? 'fingers' : s.phase === 'momentum' ? 'momentum' : s.phase === 'momentumEnd' ? 'idle' : 'lifted';
  }
  return p.fingers ? 'fingers' : p.momentum ? 'momentum' : 'idle';
}
/** A touch told after `from` and by `to` (both the page's clock). */
const touchedBetween = (p: Phases, from: number, to: number) => p.said.some((s) => touchPhase(s.phase) && saidAt(s) > from && saidAt(s) <= to);

export function installSwipe(rt: Rt) {
  const { view, doc, container } = rt;
  const tracker = createSpaceSwipe();
  // The theme selects the distance, spring response and whether the gesture supports feedback.
  // Each new touch gets fresh feedback state, even when catching an ongoing settle.
  // `anchor`: the space drawn (the swipe's own); `origin`: the offset the gesture started from (where a settle was
  // caught; else 0), `rebase` its next event its base; `caught`: a caught settle, its gesture not started or let go
  // yet; `requested`: the space asked of the copy for it (at the lift, before the slide is in), `asked` that request
  // (its own switch as it lands takes it, never asking again: ui/runtime.ts switchSpace); `spring` and
  // `settledAt`: the settle under way (its curve, when it began, its `token`: a caught one's end never comes).
  let swiping: { el: HTMLElement, neighbours: Record<string, string | undefined>, width: number, base: { offset: number, events: number }, settling: boolean, frame: number, offset: number, panes: HTMLElement[], bases: { left: number, top: number, width: number, height: number }[], ghosts: Record<string, HTMLElement[] | null>, swaps: Record<string, Map<string, HTMLElement>>, turned: Turned | null, slot: SwipeSlot, target: string | null, dispatched: boolean, arc: boolean, scale: number, response: number, haptics: boolean, shown: number, feedback: ReturnType<typeof createSwipeFeedback>,
    anchor: string | null, origin: number, rebase: boolean, caught: boolean, requested: string | null, asked: Promise<unknown> | null, spring: ReturnType<typeof springArc> | null, settledAt: number, token: number, blendFrame: number,
    /** The ends (Arc's): `endsArc` the theme asks for them, `libEnd` the Library's end (-1: before the first space; 1,
     *  the sidebar on the right: past the last, the pull then past the first), `libOpen` swiped from the Library, `creating` from Create a Space; `armed` the pull past PULL_ARM; `libFrame` the Library's settle, `libTo` whether it's open once that's over; `libBase` the page's place before the Library moved it (its insets' left and right), `resizing` the host told the page area is moving (`setLibrary`). */
    endsArc: boolean, libEnd: -1 | 1, libOpen: boolean, creating: boolean, armed: boolean, peeked: boolean, libFrame: number, libTo: boolean | null, libBase: [number, number] | null, resizing: boolean,
    // (A click's or a key's slide, `slideTo`: not a swipe's, its switch not told as one: `switched`.)
    slid: boolean } | null = null;
  // The trackpad's phases (the document's, `wheelPhases`), and when the last wheel event here happened: a touch since,
  // the next one starts a new gesture. Only a wheel event can be the previous
  // move. A touch delivered during mount can predate the view, especially
  // with TOUCH_SLACK_MS. The new tracker has no gesture to continue.
  const phases = wheelPhases(doc);
  let lastWheel = -Infinity;
  // What of the window has turned to the space coming in (`turn`): its parts that stay, and what's put in the place of its own words.
  type Turned = { id: string, stays: HTMLElement[], swaps: Swap[] };
  // The page moved by a slide of ours (the Library's, into Spaces or out), told to the host once for all of them:
  // `sidebar.resizing` on as the first starts moving it, off as the last is over. Each slide said its own before, and
  // the host keeps one: two at once (a trackpad swipe begun during Spaces' slide), the first over turned the live follow
  // off while the other still moved the page, and the hosted window was placed partway instead of following it.
  let moving = 0;
  function pageMoving(on: boolean) {
    if (on) {
      if (++moving > 1) return;
      rt.next?.still();
    } else if (moving === 0 || --moving > 0) return;
    rt.slidePage(on);
    rt.host.perform?.('sidebar.resizing', { on, slide: true });
  }

  // The neighbouring spaces drawn beside the one shown, as Arc does (requested 2026-11-07): the theme's own sidebar
  // rendered off screen with that space shown (rt.spaceView), its moving part (`data-swipe-pane`, else
  // `.space-pane` or `.swipes`) copied, inert, beside the real one, so the theme's own swipe rule moves both.
  // (A theme may move several parts: the space's head and its list, each `.swipes`.)
  // A space drawn as its neighbour's copy would be (the theme's own sidebar rendered off screen with that space shown,
  // its moving parts copied, and its theme root's custom properties as drawn for it, its colour among them); null: it
  // can't be. The page's work of a swipe's first move (10-18 ms on the Mac, 2026-12-11), so done ahead where it can be
  // (`prepare`).
  // (`swaps`: what the window says of its space outside of them, a name in its title bar: `data-swipe-swap`.)
  type Made = { sources: HTMLElement[], swaps: Map<string, HTMLElement>, props: [string, string][] };
  const words = createSwaps(rt.win);
  function render(id: string): Made | null {
    const model = rt.spaceView?.(id);
    if (!model) return null;
    try {
      const holder = doc.createElement('div');
      const root = holder.attachShadow({ mode: 'open' });
      const v = new View(root, view);
      v.update(model);
      const top = v.rootElement() as HTMLElement | null;
      const props = top ? [...top.style].filter((name) => name.startsWith('--')).map((name) => [name, top.style.getPropertyValue(name)] as [string, string]) : [];
      // The preview is disposable. Take the panes themselves, without keeping
      // the rest of the tree alive or deep-copying every row a second time.
      // Nested panes must remain intact in the outer pane as well.
      const panes = panesOf(root);
      const nested = panes.some((p) => p.parentElement?.closest('[data-swipe-pane], .space-pane, .swipes'));
      const sources = nested ? panes.map((p) => p.cloneNode(true) as HTMLElement) : panes;
      const swaps = swapsOf(root);
      v.destroy();
      if (!nested) for (const p of panes) p.remove();
      for (const el of swaps.values()) el.remove();
      return { sources, swaps, props };
    } catch { return null; }
  }
  // The neighbours' copies made ahead, as Dia keeps its neighbour pages loaded (PagingContainerViewController's
  // `loadedPages`): as the fingers touch the trackpad (`mayBegin`, before any move), so
  // the first move only places them. Each good while nothing it's drawn from changed (the model and the app's state,
  // the very same objects: the runtime keeps its model while nothing in it changes), and taken once.
  let prepared: { vm: unknown, state: unknown, made: Map<string, Made | null> } | null = null;
  const freshPrepared = () => prepared && prepared.vm === rt.vm && prepared.state === rt.host.getState() ? prepared : null;
  function made(id: string): Made | null {
    const p = freshPrepared();
    if (p?.made.has(id)) { const m = p.made.get(id)!; p.made.delete(id); return m; }
    return render(id);
  }
  // Ahead, while nothing goes on: after the sidebar is drawn, once that frame is on screen and no swipe, slide or other
  // gesture is under way, the two spaces beside the one shown are made, so the touch finds them ready (made at the
  // touch, they took the page 11-25 ms then: 2026-12-11, Tirth: "sure", to making them while Margin is idle). Asked
  // once however many drawings come before that frame; nothing made again while they're still good (`prepareNeighbours`). A theme
  // with no space swipe (no `m-swipe="spaces"`): nothing. In a space just come to (CAME_MS), at once: the next swipe may follow. After
  // any other change once nothing has changed for QUIET_MS: each one throws the copies away, and a page whose title goes on
  // changing had both made again for every one (4 ms each). The touch makes what isn't there.
  let aheadFrame = 0, quietAt = 0, drawnSpace: unknown, cameAt = 0;
  function prepareAhead() {
    if (aheadFrame || swiping || rt.still) return;
    const wait = () => Math.max(0, holdUntil - Date.now(), quietAt - Date.now());
    aheadFrame = requestAnimationFrame(() => {
      rt.later(() => {
        aheadFrame = 0;
        if (swiping || rt.busy(api)) return;
        if (wait()) return prepareAhead();
        if (!view.rootElement()?.querySelector('[m-swipe="spaces"]')) return;
        prepareNeighbours(true);
        bezierOf(switchEasing().points); // (a click's curve, worked out before the first one asks for it)
      }, wait());
    });
  }
  // The Library's end of the spaces (Arc's ends): before the first space, toward the sidebar on the left; past the last
  // with the sidebar on the right (ui/sidebar-side.ts), so it comes in from its side with the fingers.
  const libEnd = (): -1 | 1 => (rt.vm?.window.side === 'right' ? 1 : -1);
  // Before a swipe (the fingers down, none under way): the two spaces beside the one shown.
  function prepareNeighbours(ahead = false) {
    const spaces = rt.vm?.spaces ?? [];
    const at = spaces.findIndex((sp) => sp.id === rt.vm?.space?.id);
    // (The sidebar hidden: no slide, only its own theme, below.)
    const hidden = rt.vm?.window.sidebar === 'hidden';
    if (at < 0 || spaces.length < 2 || !rt.vm?.ready || (hidden && !ahead) || rt.ui.library?.open || rt.ui.newSpace) return;
    prepared = freshPrepared() ?? { vm: rt.vm, state: rt.host.getState(), made: new Map() };
    const { made } = prepared, beside = [spaces[at - 1]?.id, spaces[at + 1]?.id];
    let drew = false;
    for (const id of beside) {
      if (hidden || !id || ends(id) || made.has(id)) continue;
      // At rest, at most one sidebar between paints. If a touch intervenes,
      // it only needs to make the missing side.
      if (ahead && drew) return prepareAhead();
      made.set(id, render(id));
      drew = true;
    }
    // (Then each of another theme in its own, to come in over this one: ui/next-space.ts. Not at the touch: it isn't seen
    // until the slide is nearly over.)
    if (ahead) for (const id of beside) {
      if (!id || ends(id)) continue;
      if (drew) return prepareAhead();
      drew = !!rt.next?.early(id, beside);
    }
    if (ahead) rt.next?.warmUp();
    if (ahead) rt.next?.readThemes(spaces.map((sp, i) => ({ id: sp.id, far: Math.abs(i - at) })).sort((a, b) => a.far - b.far).map((sp) => sp.id));
  }
  // A copy is only a picture of its space, in that space's own colours.
  function dressed(el: HTMLElement, props: [string, string][]) {
    el.removeAttribute('id');
    el.setAttribute('aria-hidden', 'true');
    el.setAttribute('inert', '');
    for (const [name, value] of props) el.style.setProperty(name, value);
    return el;
  }
  function ghost(s: NonNullable<typeof swiping>, dir: string) {
    if (s.ghosts[dir] !== undefined) return;
    s.ghosts[dir] = null;
    // (The Library is the theme's own, never a copy; back from Create a Space, the space it was opened from.)
    const id = s.neighbours[dir] === BACK ? s.anchor : s.neighbours[dir];
    if (!id || ends(id) || !s.panes.length) return;
    const m = made(id);
    if (!m || m.sources.length !== s.panes.length) return;
    const { sources, props } = m;
    const copies: HTMLElement[] = [];
    for (const el of (s.swaps[dir] = m.swaps).values()) dressed(el, props);
    s.panes.forEach((p, i) => {
      const copy = sources[i];
      if (!p.parentNode) return;
      dressed(copy, props).classList.add('m-swipe-ghost');
      const b = s.bases[i];
      // (Its whole box the part's, `b` its border box: a part sized by its content box, padded, drawn as wide.)
      Object.assign(copy.style, { position: 'absolute', top: `${b.top}px`, left: `${b.left + Number(dir) * s.width}px`, width: `${b.width}px`, height: `${b.height}px`, boxSizing: 'border-box', margin: '0', pointerEvents: 'none', visibility: '' });
      s.slot.holders[i].append(copy);
      copies.push(copy);
    });
    s.ghosts[dir] = copies;
  }
  let endTimer: Timer | null = null;
  // The swipe's own switches (a settle's end, back to the space swiped from, a caught settle's): never taken as another
  // switch coming while it settles (`cancelSettle`).
  let own = false;
  function switchOwn(spaceId: string) {
    switched(spaceId);
    own = true;
    try { rt.dispatch('space.switch', spaceId, 'behavior'); } finally { own = false; }
  }
  // Each space a swipe asks for or switches to, told on the document (`m-swipe-switch`): Margin's page holds the theme of
  // a space a swipe landed on while the fingers may swipe on (app/shared/host/overlay.ts), then draws it with the
  // transition chosen.
  // (Not a click's or a key's slide, `slideTo`: nothing to hold for. Told as a swipe's, a slide landed before its theme
  // came was held and faded as a swipe's then was: 2026-12-11, Tirth, "it just fades now".)
  function switched(spaceId: string) {
    if (swiping?.slid) return;
    doc.dispatchEvent(new CustomEvent('m-swipe-switch', { detail: { spaceId } }));
  }

  // A mouse wheel, not a trackpad (sidebar.js mouseWheel): WebKit and
  // Chromium report a wheel's notches as multiples of 120 in the old
  // wheelDelta, a trackpad's as about 3× its pixel delta.
  const mouseWheel = (e: WheelEvent) => {
    const legacy = (e as any).wheelDeltaX ?? 0;
    return legacy !== 0 && legacy % 120 === 0 && Math.abs(Math.abs(legacy) - Math.abs(e.deltaX) * 3) > 3;
  };
  // Something between the pointer and the swipe's part scrolls sideways that way.
  const scrollsSideways = (e: WheelEvent, stop: HTMLElement) => {
    for (let n = (e.target as any); n && n !== stop.parentNode; n = n.parentNode) {
      if (n.nodeType === 1 && canScrollX(n, e.deltaX, null)) return true;
      if (n === stop) break;
    }
    return false;
  };

  // `blend`: the colour follows it now (false for a settle's end, which the colour reaches with the slide: followBlend).
  function draw(s: NonNullable<typeof swiping>, shown: number, blend = true) {
    s.shown = shown;
    // The Library coming in (or going): the theme draws it from its progress; nothing of the space moves with it.
    const lib = libraryProgress(s, shown);
    s.el.style.setProperty('--m-swipe-offset', `${lib !== null ? 0 : Math.round(shown * 10) / 10}px`);
    // How far toward the neighbour (0 to 1).
    s.el.style.setProperty('--m-swipe-progress', `${Math.round(Math.min(1, Math.abs(shown) / s.width) * 1000) / 1000}`);
    setLibrary(s, lib);
    // Past the last space (none that way, nor from the Library or Create a Space): the pull, armed past PULL_ARM. (The
    // sidebar on the right: past the first space, the Library past the last: `libEnd`.)
    const pull = s.libEnd * shown;
    setPull(s, s.endsArc && !s.libOpen && !s.creating && !s.neighbours[-s.libEnd] && pull > 0 ? pull : 0);
    if (blend && lib === null) { blendAt(s, shown); markAt(s, shown); }
  }
  // The space marked where they're listed (the bar's icons): the one that has most of the sidebar, as the fingers move it over the middle
  // and back; a click's and a key's from the press on (`mark`). (It was marked as it landed, its colours then still turning.)
  function markAt(s: NonNullable<typeof swiping>, x: number) { const id = nearest(s, x); mark(id); turn(s, id); }
  function mark(id: string | null) { rt.markSpace(id && !ends(id) ? id : null); }
  function nearest(s: NonNullable<typeof swiping>, x: number) { return Math.abs(x) * 2 >= s.width ? s.neighbours[x > 0 ? -1 : 1] ?? null : null; }
  // The rest of the window's, from half way on, as its light or dark does (`m-space-blend-past`): what stays in that space's colours
  // (`m-space-coming`, for the theme's rules of the copy sliding in), and what the window says of its space outside of what slides in
  // place of its own words (`data-swipe-swap`: a name in a title bar).
  function turn(s: NonNullable<typeof swiping>, to: string | null) {
    const id = to && !ends(to) ? to : null;
    if ((s.turned?.id ?? null) === id) return;
    if (s.turned) turnBack(s, !id);
    if (!id) return;
    const dir = s.neighbours[1] === id ? '1' : '-1';
    const stays = staysOf(s.el, s.panes);
    rt.behaviors.scroll?.coming(s.ghosts[dir]?.map((g) => g.querySelector('[m-scroll="tabs"]')).find(Boolean) ?? null);
    const swaps = swapped(s, id);
    words.cross(swaps);
    for (const el of stays) el.classList.add('m-space-coming');
    s.turned = { id, stays, swaps };
  }
  const swapped = (s: NonNullable<typeof swiping>, id: string) => {
    const copies = s.swaps[s.neighbours[1] === id ? '1' : '-1'];
    return [...swapsOf(s.el)].flatMap(([name, was]) => { const copy = copies?.get(name); return copy ? [{ was, copy }] : []; });
  };
  // Drawn anew since: its site in front is the coming space's from half way on (none there: a title bar has the space's name then, still
  // this one's).
  function turnMore(s: NonNullable<typeof swiping>) {
    const at = s.turned;
    if (!at) return;
    for (const el of staysOf(s.el, s.panes)) if (!at.stays.includes(el) && !el.classList.contains('m-swapped')) { el.classList.add('m-space-coming'); at.stays.push(el); }
    at.swaps = at.swaps.filter((pair) => {
      if (pair.was.isConnected) return true;
      words.remove(pair);
      return false;
    });
    const added = swapped(s, at.id).filter(({ was }) => !at.swaps.some((p) => p.was === was));
    words.cross(added, false, true);
    at.swaps.push(...added);
  }
  // A turn back under the fingers fades too. At landing the view already says the same words.
  function turnBack(s: NonNullable<typeof swiping>, softly = false) {
    const { stays, swaps } = s.turned ?? { stays: [], swaps: [] };
    s.turned = null;
    for (const el of stays) el.classList.remove('m-space-coming');
    rt.behaviors.scroll?.coming(null);
    if (softly) words.cross(swaps, true);
    else {
      for (const pair of swaps) words.remove(pair);
      words.clear();
    }
  }
  // The Library's progress drawn at `shown` (null: it isn't involved): 0 to 1 toward it before the first space, 1 to 0
  // back from it.
  function libraryProgress(s: NonNullable<typeof swiping>, shown: number) {
    if (s.libOpen) return 1 - Math.min(1, Math.max(0, s.libEnd * shown) / s.width);
    if (s.neighbours[s.libEnd] === LIBRARY && -s.libEnd * shown > 0) return Math.min(1, -s.libEnd * shown / s.width);
    return null;
  }
  // The sidebar hidden, or brought out over the page: the Library slides in from there too, and back. It's docked for as
  // long as it shows, so the page would first jump beside a sidebar that isn't there: the theme has it set out (and end)
  // where it is with the sidebar hidden instead. `m-library-over` on the root (`peek`, brought out: it goes as the Library
  // comes; `hidden`), `--m-library-home` how far the page is then from its place beside the sidebar, `--m-library-more`
  // how much wider it is, `--m-library-y` how far down it has to go (under bars the Library's window has) and
  // `--m-library-tall` how much taller it is (its size kept all the way: a hosted window only moves).
  // Closed with the pointer where the sidebar is when it's out (or one its key brought out): it stands there from the first
  // frame, as it does once the Library has gone, and the Library slides off it (`back`, `ontoSidebar`). With the pointer
  // anywhere else it's put away as the Library begins to go, and nothing comes after it.
  let alone: { near: number, far: number, top: number, bottom: number, theme: string } | null = null; // the page's insets with the sidebar hidden, as last seen
  function ontoSidebar(root: HTMLElement) {
    const shelf = root.querySelector<HTMLElement>('.library'), was = view.pageEl?.getBoundingClientRect();
    // (The Library as it is: what a theme says of its place goes by the sidebar that's docked for it.)
    if (shelf) {
      const its = getComputedStyle(shelf), kept = Object.fromEntries(['display', 'top', 'width', 'height', 'background', 'box-shadow'].map((k) => [k, its.getPropertyValue(k)]));
      for (const [k, v] of Object.entries({ ...kept, bottom: 'auto' })) shelf.style.setProperty(k, v);
    }
    root.setAttribute('m-library-over', 'back');
    rt.behaviors.ends?.leave(true);
    const now = view.pageEl?.getBoundingClientRect();
    if (was && now) for (const [k, by] of [['x', libEnd() < 0 ? was.left - now.left : was.right - now.right], ['y', was.top - now.top]] as const) root.style.setProperty(`--m-library-${k}`, `${by}px`);
  }
  const edges = (s: NonNullable<typeof swiping>) => { const o = view.measure()?.outer; return o ? { ...(s.libEnd < 0 ? { near: o.left, far: o.right } : { near: o.right, far: o.left }), top: o.top, bottom: o.bottom } : null; };
  function overPage(s: NonNullable<typeof swiping>, root: HTMLElement, under: string) {
    root.setAttribute('m-library-over', under);
    root.style.setProperty('--m-library-progress', '0');
    const docked = edges(s);
    if (!docked) return;
    // (Never seen so in this theme: as far from both edges as it is from the far one now.)
    const to = alone?.theme === rt.themeInfo.id ? alone : { ...docked, near: docked.far };
    root.style.setProperty('--m-library-home', `${to.near - docked.near}px`);
    root.style.setProperty('--m-library-more', `${docked.near + docked.far - to.near - to.far}px`);
    root.style.setProperty('--m-library-y', `${docked.top - to.top}px`);
    root.style.setProperty('--m-library-tall', `${docked.top + docked.bottom - to.top - to.bottom}px`);
  }
  function setLibrary(s: NonNullable<typeof swiping>, p: number | null) {
    const root = view.rootElement() as HTMLElement | null;
    if (!root) return;
    if (p === null) {
      if (root.hasAttribute('m-library-swipe')) {
        root.removeAttribute('m-library-swipe');
        if (root.getAttribute('m-library-over') === 'back') for (const k of ['display', 'top', 'width', 'height', 'background', 'box-shadow', 'bottom']) root.querySelector<HTMLElement>('.library')?.style.removeProperty(k);
        root.removeAttribute('m-library-over');
        for (const v of ['progress', 'home', 'more', 'tall', 'x', 'y']) root.style.removeProperty(`--m-library-${v}`);
        view.flushLayout();
      }
      return;
    }
    const begins = !root.hasAttribute('m-library-swipe');
    if (begins && s.libOpen && rt.behaviors.peek?.reason() === 'hover') {
      const width = (view.marked('m-swipe', 'spaces')[0] as HTMLElement | undefined)?.offsetWidth ?? 0;
      if (!rt.behaviors.peek.overSidebar(width)) rt.behaviors.peek.hide();
    }
    const under = begins ? sidebarUnder(rt.ui, rt.state) : 'open';
    if (under !== 'open' && !s.libOpen) { const at = edges(s); if (at) alone = { ...at, theme: rt.themeInfo.id }; }
    // (The page's place before the Library moves it: measured once, before its first progress, and before its rows are drawn, or
    // the page is laid out twice in that frame.)
    const place = () => { const g = view.measure(); return g ? [g.insets.left, g.insets.right] as [number, number] : null; };
    if (!s.resizing && !s.libBase) s.libBase = place();
    // (Its rows drawn while it can be seen: `peek`. Those in view: the rest once it's there, `fill`.)
    if (!s.peeked) { s.peeked = true; view.seenOnly = true; rt.behaviors.ends?.peek(true); }
    if (begins) root.setAttribute('m-library-swipe', '');
    if (s.libOpen && under === 'peek') { root.style.setProperty('--m-library-progress', '1'); ontoSidebar(root); }
    else if (under !== 'open') overPage(s, root, under);
    root.style.setProperty('--m-library-progress', String(Math.round(Math.max(0, Math.min(1, p)) * 1000) / 1000));
    // (The page moved with it (Arcadia's Library slides the page right in Margin's window, as Arc's): the host told
    // once, as a drag of the sidebar's edge tells it, before the page's moved place is reported (just below), so
    // Margin.app's hosted window follows it live, moved, never placed again at every frame; over in `finish`. A theme
    // whose page stays (a tile beside the app) never tells it: nothing to follow, nothing to place again.)
    if (!s.resizing && s.libBase) {
      const now = place();
      // (Any move at all: a first frame's move under half a point reported unbracketed was placed the slow way, Safari
      // resized at the start of a swipe back, 2026-11-26.)
      if (now && (now[0] !== s.libBase[0] || now[1] !== s.libBase[1])) {
        s.resizing = true;
        pageMoving(true);
      }
    }
    // (The page's place measured and reported now, in this frame, before it's painted: the slide moves the card without
    // resizing it, so nothing else tells the view, and what follows the page's place (the space's background cut out of
    // it, the card's layers, the host) stayed at the old place until the slide's end: 2026-11-26, a band of background
    // over the page. A frame later (scheduleLayout) it trailed the card by a frame.)
    view.flushLayout();
  }
  function setPull(s: NonNullable<typeof swiping>, px: number) {
    const el = s.el;
    if (el.hasAttribute('m-pull-leaving')) return;
    if (px <= 0) {
      s.armed = false;
      if (el.hasAttribute('m-pull')) { el.removeAttribute('m-pull'); el.removeAttribute('m-pull-armed'); el.style.removeProperty('--m-pull'); el.style.removeProperty('--m-pull-progress'); }
      return;
    }
    s.armed = px >= PULL_ARM;
    if (!el.hasAttribute('m-pull')) el.setAttribute('m-pull', '');
    el.toggleAttribute('m-pull-armed', s.armed);
    el.style.setProperty('--m-pull', `${Math.round(px * 10) / 10}px`);
    el.style.setProperty('--m-pull-progress', String(Math.round(Math.min(1, px / PULL_ARM) * 1000) / 1000));
  }
  // The "+" going out of the sidebar's edge (Arc's, once let go, armed or not; and back from Create a Space, Arc's flash
  // of it): `m-pull-leaving` for PULL_LEAVE_MS, then nothing of the pull left. `full`: drawn all the way in first.
  function pullLeave(el: HTMLElement, full = false) {
    if (full) {
      el.setAttribute('m-pull', '');
      el.setAttribute('m-pull-armed', '');
      el.style.setProperty('--m-pull', `${PULL_ARM}px`);
      el.style.setProperty('--m-pull-progress', '1');
    }
    if (!el.hasAttribute('m-pull')) return;
    el.setAttribute('m-pull-leaving', '');
    rt.later(() => {
      el.removeAttribute('m-pull-leaving');
      if (swiping?.el === el) return; // (a new pull already: its own)
      el.removeAttribute('m-pull'); el.removeAttribute('m-pull-armed'); el.style.removeProperty('--m-pull'); el.style.removeProperty('--m-pull-progress');
    }, PULL_LEAVE_MS);
  }
  // The space that way coming in, as far as it's drawn at `x` (none past the first or last space).
  function blendAt(s: NonNullable<typeof swiping>, x: number) {
    if (!rt.blendsSpaces?.()) return;
    // (Back from Create a Space: toward the space it was opened from; the Library: no space's colour. A click's, not begun yet: its own.)
    const id = x ? s.neighbours[x > 0 ? -1 : 1] : s.settling ? s.target : null;
    const to = id === BACK ? s.anchor : !id || ends(id) ? null : id;
    rt.blendSpace(to, to ? Math.abs(x) / s.width : 0);
  }
  // As it settles: the colour where the moving part is drawn, each frame, till it lands or is caught.
  function followBlend(s: NonNullable<typeof swiping>, token: number) {
    cancelAnimationFrame(s.blendFrame);
    s.blendFrame = 0;
    // The final fraction of a pixel can last several frames. Keep following
    // the full transform, but don't restyle the entire window for a colour
    // change smaller than one step in 255. Always paint the endpoints.
    let last: number | null = null;
    const step = () => {
      s.blendFrame = 0;
      if (swiping !== s || s.token !== token || !s.settling) return;
      const x = drawnNow(s);
      if (last === null || Math.abs(x - last) >= Math.min(1, s.width / 255)
          || x === 0 || Math.abs(x) >= s.width || x * last < 0
          || (Math.abs(x) >= s.width / 2) !== (Math.abs(last) >= s.width / 2)) {
        blendAt(s, x);
        turn(s, nearest(s, x));
        last = x;
      }
      s.blendFrame = requestAnimationFrame(step);
    };
    step();
  }
  // Where the offset is drawn: as far as the neighbour that way, past the first or last space the rubber band.
  function shownFor(s: NonNullable<typeof swiping>, offset: number) {
    const toward = offset > 0 ? -1 : 1;
    return s.neighbours[toward] ? Math.max(-s.width, Math.min(s.width, offset)) : s.arc ? rubberBandArc(offset) : rubberBand(offset, s.width * 0.2);
  }
  function place(offset: number) {
    const s = swiping;
    if (!s) return;
    const toward = offset > 0 ? -1 : 1;
    if (s.neighbours[toward]) ghost(s, String(toward));
    draw(s, shownFor(s, offset));
  }
  function begin(el: HTMLElement) {
    const spaces = rt.vm?.spaces ?? [];
    const at = spaces.findIndex((s) => s.id === rt.vm?.space?.id);
    const slot = openSlot(el);
    const { panes, bases, width } = slot;
    const feel = FEELS[getComputedStyle(el).getPropertyValue('--m-swipe-feel').trim()] ?? null;
    const arc = !!feel;
    const endsArc = arc && getComputedStyle(el).getPropertyValue('--m-swipe-ends').trim() === 'arc';
    const libOpen = endsArc && !!rt.ui.library?.open;
    const creating = endsArc && !libOpen && !!rt.ui.newSpace;
    swiping = { el, neighbours: { [-1]: spaces[at - 1]?.id, [1]: spaces[at + 1]?.id }, width, base: { offset: 0, events: 0 }, settling: false, frame: 0, offset: 0,
      slot, panes, bases, ghosts: {}, swaps: {}, turned: null, target: null, dispatched: false, arc, scale: arc ? ARC.SCALE : 1, response: feel?.response ?? ARC.RESPONSE, haptics: feel?.haptics ?? false, shown: 0, feedback: null,
      anchor: typeof rt.vm?.space?.id === 'string' ? rt.vm.space.id : null, origin: 0, rebase: false, caught: false, requested: null, asked: null, spring: null, settledAt: 0, token: 0, blendFrame: 0,
      endsArc, libEnd: libEnd(), libOpen, creating, armed: false, peeked: false, libFrame: 0, libTo: null, libBase: null, resizing: false, slid: false };
    // (The ends: from the Library, the space it covers the way back; from Create a Space, the space it was opened from;
    // else before the first space the Library.)
    const l = swiping.libEnd;
    if (libOpen) swiping.neighbours = { [l]: undefined, [-l]: LIBRARY_BACK };
    else if (creating) swiping.neighbours = { [l]: BACK, [-l]: undefined };
    else if (endsArc && !swiping.neighbours[l]) swiping.neighbours[l] = LIBRARY;
    el.classList.add('m-swiping');
    rt.next?.slides(true);
  }
  // Still "active" this long after a switch it sent (the runtime keeps the space it asked for shown meanwhile:
  // runtime.ts viewState), as it was when the switch went at the settle's start.
  let holdUntil = 0;
  const fill = () => { if (!swiping) view.fillLists(); }; // (another slide: once that's over)
  function finish() {
    const s = swiping;
    if (!s) return;
    swiping = null;
    if (s.dispatched) holdUntil = Date.now() + SETTLE_MS;
    cancelAnimationFrame(s.frame);
    cancelAnimationFrame(s.blendFrame);
    cancelAnimationFrame(s.libFrame);
    rt.next?.slides(false);
    turnBack(s);
    rt.markSpace(null);
    rt.blendSpace?.(null, 0);
    setLibrary(s, null);
    if (rt.ui.library?.leaving) rt.behaviors.ends?.closeLibrary();
    else if (s.peeked && !rt.ui.library?.open) rt.behaviors.ends?.peek(false);
    if (s.peeked) rt.behaviors.scroll?.settled?.();
    if (view.seenOnly) rt.later(fill, FILL_MS); // (one the swipe before this one asked for too: it waited for this)
    if (!s.el.hasAttribute('m-pull-leaving')) setPull(s, 0);
    s.el.classList.remove('m-swiping', 'm-settling');
    s.el.style.removeProperty('--m-swipe-offset');
    s.el.style.removeProperty('--m-swipe-progress');
    s.el.style.removeProperty('--m-swipe-settle');
    s.el.style.removeProperty('--m-swipe-from');
    closeSlot(s.slot);
    for (const list of Object.values(s.ghosts)) for (const g of list ?? []) g.remove();
    // (The Library's move of the page over: told after the page's place at its end is measured and reported, now, so
    // what the host does then is done once, for that place: behaviors/resize.ts's order.)
    if (s.resizing) { view.flushLayout?.(); pageMoving(false); }
  }
  // `time`: when it was let go (a lift's, from the trackpad's phases or by its momentum's first event: `lifted`), for
  // Arc's speed; `overrun`: the offset momentum added before it was told apart (Arc's feel takes it back out);
  // `cancelled`: the trackpad cancelled the gesture.
  // `precise`: a trackpad's gesture, its touch told: no notch rule (MIN_EVENTS), as Arc has none.
  function release({ offset, speed, events, time, lifted, overrun = 0, cancelled = false, precise = false, told = null }: { offset: number, speed: number, events: number, time?: number, lifted?: number, overrun?: number, cancelled?: boolean, precise?: boolean, told?: { offset: number, velocity: number | null, n: number } | null }) {
    const s = swiping;
    if (!s || s.settling) return;
    cancelAnimationFrame(s.frame);
    // (The app saw more of the gesture's moves than came here: its sum and its speed instead.)
    const fuller = !!told && told.n > events - s.base.events;
    if (s.arc) {
      const at = lifted ?? time ?? performance.now();
      const raw = s.origin + (fuller ? told!.offset : offset - overrun - s.base.offset) * s.scale;
      const velocity = (told?.velocity ?? tracker.velocity(at, ARC.VELOCITY_MS)) * 1000 * s.scale; // px/s of the sidebar
      // (A caught settle's gesture: no notch rule, it was a swipe already.)
      return settleTo(s, settleArc({ offset: raw, velocity, width: s.width, events: s.caught || precise ? Infinity : events - s.base.events, cancelled, has: (d) => !!s.neighbours[d] }) as -1 | 0 | 1, velocity);
    }
    settleTo(s, settle({ offset: fuller ? told!.offset : offset - s.base.offset, speed: told?.velocity ?? speed, events: precise || fuller ? Infinity : events - s.base.events, width: s.width, has: (d) => !!s.neighbours[d] }) as -1 | 0 | 1, 0);
  }

  // Arc's or Dia's settle as the theme plays it: its time and curve (`--m-swipe-settle`, e.g. `250ms cubic-bezier(…)`; none:
  // at once) and where it starts (`--m-swipe-from`, the offset drawn now), the offset its end, under `m-settling`. The
  // theme's moving part plays its own keyframes from there, its end held (`forwards`) until the settle is over. A CSS
  // animation, not a transition, which can't hold its end: in WebKit one that just ended put the moving part near its
  // start for its last frame, within 1 ms of its end (…−259.04, −259.52, −259.17, −260), read and followed by the
  // colour; held, never (DECISIONS.md "An animation's last millisecond in WebKit").
  function playSettle(s: NonNullable<typeof swiping>, timing: string | null, to: number) {
    // (One under way already: taken away first, so this one starts afresh; the same keyframes again wouldn't.)
    if (s.el.classList.contains('m-settling')) { s.el.classList.remove('m-settling'); void getComputedStyle(s.panes[0] ?? s.el).animationName; }
    s.el.style.setProperty('--m-swipe-from', s.el.style.getPropertyValue('--m-swipe-offset') || '0px');
    if (timing) s.el.style.setProperty('--m-swipe-settle', timing); else s.el.style.removeProperty('--m-swipe-settle');
    s.settling = true;
    s.el.classList.add('m-settling');
    draw(s, to, false);
  }

  // When a settle from `from`, `duration` long on `points`, has less than `left` px to go (ms from its start).
  function nearlyAt(s: NonNullable<typeof swiping>, from: number, duration: number, points: readonly number[], left: number) {
    const last = points.length - 1;
    let i = last;
    while (i > 0 && Math.abs(1 - points[i - 1]) * Math.abs(s.shown - from) <= left) i--;
    return last > 0 ? duration * i / last : duration;
  }

  // The space a settle goes to, asked of the app once the settle is on screen: its first frame drawn, then handed over
  // (the next one begins). Margin.app puts the web view's pictures up on the thread it moves windows on: asked in the
  // same frame, the slide stood still until the space's windows were placed (a split's: 130 to 180 ms of a click's 250,
  // 2026-12-27), then jumped to where it should have been. Up already, the system plays it by itself. At once in the
  // extension's own pages (their switch leaves them), and before anything else is asked (`sendNow`).
  // Once it's as good as in where the app's answer would be seen in it (ms, `askAfter`):
  // - to or from a split: the app holds the whole screen still while it lays one out (margin-core session/screen.rs),
  //   the slide with it;
  // - to a space of another theme in the other light or dark: the window turns to it all at once (where the app can't wait).
  function askAfter(s: NonNullable<typeof swiping>, spaceId: string, from: number, duration: number, points: readonly number[]) {
    let after = ASK_FRAMES;
    if (rt.next?.turnsBefore(spaceId)) after = Math.max(after, nearlyAt(s, from, duration, points, s.width * TURNS));
    if (rt.host.layout?.panes || spaceShowsSplit(rt.host.getState(), spaceId)) after = Math.max(after, nearlyAt(s, from, duration, points, NEARLY));
    return after;
  }
  let unsent: (() => void) | null = null;
  const sendNow = () => unsent?.();
  // Not asked after all (its settle caught, short of the middle, before it was).
  let unsentTimer: ReturnType<typeof setTimeout> | null = null;
  function dropUnsent() {
    if (!unsent) return false;
    unsent = null;
    clearTimeout(unsentTimer!);
    return true;
  }
  function askShown(send: () => unknown, after: number): Promise<unknown> {
    sendNow();
    if (!after || !rt.host.appWindow || doc.hidden) return Promise.resolve(send());
    return new Promise((resolve, reject) => {
      const go = () => {
        if (unsent !== go) return;
        unsent = null;
        clearTimeout(unsentTimer!);
        try { resolve(send()); } catch (e) { reject(e); }
      };
      unsent = go;
      unsentTimer = setTimeout(go, Math.max(ASK_MS, after)); // (the frames' own time; none now: a window covered)
      if (after <= ASK_FRAMES) requestAnimationFrame(() => requestAnimationFrame(go));
    });
  }

  // The settle toward the space `dir` that way (0: back), at `velocity` (px/s) for Arc's and Dia's spring; `curve`, a
  // fixed easing instead (a click's or a key's switch: Arc's own, `slideTo`).
  function settleTo(s: NonNullable<typeof swiping>, dir: -1 | 0 | 1, velocity: number, curve: { duration: number, points: number[] } | null = null) {
    let duration = SETTLE_MS;
    s.caught = false;
    // The Library (toward it, or back from it): its own settle.
    if (s.arc && (s.libOpen || (s.neighbours[s.libEnd] === LIBRARY && (dir === s.libEnd || -s.libEnd * s.shown > 0)))) return settleLibrary(s, dir, velocity, curve);
    // Past the last space (the first, the sidebar on the right), let go armed: Create a Space, at once, as Arc's; the
    // "+" goes either way.
    if (s.endsArc && !s.libOpen && !s.creating && !s.neighbours[-s.libEnd] && s.libEnd * s.shown > 0 && dir === 0) {
      const armed = s.armed;
      pullLeave(s.el);
      if (armed) { s.token++; finish(); rt.behaviors.ends?.openNewSpace(); return; }
    }
    // A quick reversal can be decided from the native lift before the page
    // drew a move in that direction. Make just the side the settle needs.
    if (dir) ghost(s, String(dir));
    s.token++;
    const token = s.token;
    const at = s.shown;
    let curved: readonly number[] = curve?.points ?? EASE_OUT;
    if (s.arc && curve) {
      duration = curve.duration;
      s.spring = null;
      s.settledAt = performance.now();
      playSettle(s, `${duration}ms ${bezierOf(curve.points)}`, dir ? -dir * s.width : 0);
      s.el.style.setProperty('--m-swipe-progress', dir ? '1' : '0');
    } else if (s.arc) {
      // From where it's drawn (rubber band and all), at the lift's speed only when that heads where it goes (Arc).
      const to = dir ? -dir * s.width : 0;
      const v0 = Math.sign(velocity) === Math.sign(to - s.shown) ? velocity : 0;
      const reduced = !!doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      const spring = springArc(s.shown, v0, to, s.response);
      const points = reduced ? null : springKeyframes(spring, s.shown, to);
      duration = points ? Math.round(spring.duration * 1000) : 0;
      if (points) curved = points;
      s.spring = points ? spring : null;
      s.settledAt = performance.now();
      // As Dia plays it (Core Animation moves it, not the app each frame): one animation of the moving part, from where it's
      // drawn to where it goes, its easing the spring's; the system runs it, whatever the page does (`bezierOf`).
      playSettle(s, points ? `${duration}ms ${bezierOf(points)}` : null, to);
      s.el.style.setProperty('--m-swipe-progress', dir ? '1' : '0');
    } else {
      s.settling = true;
      s.el.classList.add('m-settling');
      s.el.style.setProperty('--m-swipe-offset', `${dir ? -dir * s.width : 0}px`);
      s.el.style.setProperty('--m-swipe-progress', dir ? '1' : '0');
      s.shown = dir ? -dir * s.width : 0;
    }
    s.target = dir ? s.neighbours[dir] ?? null : null;
    mark(s.target);
    followBlend(s, token);
    // (The colour by the same curve, the system's to play as the slide is: not where it turns round on its way.)
    if (s.arc && duration && at * -dir >= 0) rt.playSpace({ ms: duration, easing: bezierOf(curved), to: dir ? 1 : 0 });
    // Asked for as it settles, not once the slide is in (reported 2026-11-07: "it takes a while for me to see that space
    // is switching"): its tab asked of the copy now, Safari bringing it while the slide comes in; drawn here as before,
    // in the frame the slide ends (the space left kept shown till then, holdSpace), so nothing jumps. One asked for
    // already (a settle caught, then on to the same one): not asked again. Back to the space swiped from after another
    // was asked for: that one asked back at once.
    const themed = !!duration && !!s.target && !ends(s.target) && !!rt.next?.otherTheme(s.target);
    // (A split is laid out here as it lands, or the app never puts its windows in it, which its theme waits for.)
    const held = themed && !spaceShowsSplit(rt.host.getState(), s.target!), still = held && rt.next!.pictures;
    let covers = false;
    if (s.target && s.anchor && !ends(s.target)) {
      rt.holdSpace(s.anchor, duration + (held ? THEMED_MS : 100));
      if (s.requested !== s.target) {
        s.requested = s.target;
        switched(s.target);
        const spaceId = s.target;
        // (One of Margin's own pages in its own theme: once that covers what's there, below.)
        covers = held && !!rt.next?.ownPage(spaceId);
        s.asked = askShown(() => rt.send('setSpace', { windowId: rt.windowId(), spaceId }), covers ? COVERS_MS : duration && askAfter(s, spaceId, at, duration, curved));
        s.asked.catch(() => {});
      }
      // Its own theme: drawn once the settle is on screen (the browser moves it, whatever the page does), and on its way in
      // with the last of it. (With no settle, as it's switched to: ui/runtime.ts.)
      const id = s.target, on = () => swiping === s && s.token === token;
      if (themed) {
        rt.later(() => { if (on()) requestAnimationFrame(() => { if (on()) rt.next?.arm(id); }); }, 32);
        // (A split's: as it's switched to. The colour as it is by then, all but its end: each step of it is a style change of the whole theme, 8 to 16 ms of
        // the page's, 2026-12-28.)
        if (held) rt.later(() => {
          if (!on()) return;
          cancelAnimationFrame(s.blendFrame);
          s.blendFrame = 0;
          if (rt.next?.come(id)) {
            if (covers) void rt.next.arrived().then((whole) => { if (whole && s.requested === id) sendNow(); });
          } else if (covers) sendNow();
        }, still ? duration + STILL_MS : nearlyAt(s, at, duration, curved, s.width * COMES));
      }
    } else if (!s.target && s.requested && s.anchor) {
      s.requested = null;
      s.asked = null;
      switchOwn(s.anchor);
    }
    // The neighbour slides fully in first; then the space is switched to, and the copy goes in the same frame the
    // real sidebar shows it (afterRender), so nothing jumps.
    // (Its own theme on its way in: this one is drawn no more, its end held under it; it goes as that theme is drawn, or a
    // moment after. Drawn anew in the middle of it, the card stood still for as long.)
    const land = () => {
      if (swiping !== s || s.token !== token) return;
      if (held && rt.next?.theme && !rt.next.whole) return void rt.next.arrived().then(() => rt.later(land, 60));
      if (!s.target) return finish();
      // Back from Create a Space: cancelled, nothing made (and Arc's "+" going out of the edge).
      if (s.target === BACK) { const el = s.el; finish(); rt.behaviors.ends?.cancelNewSpace({ left: true }); pullLeave(el, true); return; }
      // (Deleted meanwhile: what's shown now, at once.)
      if (!rt.host.getState()?.spaces?.some((sp) => sp.id === s.target)) { rt.holdSpace(s.anchor ?? '', 0); return finish(); }
      s.dispatched = true;
      switchOwn(s.target);
      if (swiping === s && rt.vm?.space?.id === s.target) finish();
      rt.later(() => { if (swiping === s && s.token === token) finish(); }, 1500);
    };
    rt.later(land, still ? duration + STILL_MS + 1 : duration);
  }

  // The Library's settle: toward it (open), back from it (closed), or back where it was, on the swipe's spring from
  // where it's drawn (`curve`: a fixed easing instead, the box button's and the back arrow's: Arc's switch); its
  // progress each frame (the theme draws it), then the Library open or closed (ui/behaviors/ends.ts) and the swipe done.
  function settleLibrary(s: NonNullable<typeof swiping>, dir: -1 | 0 | 1, velocity: number, curve: { duration: number, points: number[] } | null) {
    s.token++;
    cancelAnimationFrame(s.libFrame);
    const token = s.token;
    const target = dir ? s.neighbours[dir] ?? null : null;
    const open = s.libTo = s.libOpen ? target !== LIBRARY_BACK : target === LIBRARY;
    const to = s.libOpen ? (open ? 0 : s.libEnd * s.width) : (open ? -s.libEnd * s.width : 0);
    const from = s.shown;
    const reduced = !!doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const v0 = Math.sign(velocity) === Math.sign(to - from) ? velocity : 0;
    const spring = curve || reduced ? null : springArc(from, v0, to, s.response);
    const duration = reduced ? 0 : curve ? curve.duration : Math.round(spring!.duration * 1000);
    s.spring = null;
    s.target = null;
    s.settling = true;
    s.settledAt = performance.now();
    s.el.classList.add('m-settling');
    const done = () => {
      if (swiping !== s || s.token !== token) return;
      draw(s, to, false);
      if (open && !s.libOpen) rt.behaviors.ends?.openLibrary({ keys: !!curve });
      else if (open) rt.behaviors.ends?.leave(false);
      else if (s.libOpen) rt.behaviors.ends?.closeLibrary();
      finish();
    };
    if (!duration) return done();
    const step = () => {
      s.libFrame = 0;
      if (swiping !== s || s.token !== token) return;
      const t = performance.now() - s.settledAt;
      if (t >= duration) return done();
      const x = curve ? from + (to - from) * easeAt(curve.points, t / duration) : spring!.at(t / 1000).x;
      draw(s, x, false);
      s.libFrame = requestAnimationFrame(step);
    };
    step();
  }
  // A `linear()` easing's value at `t` (0 to 1): its points evenly spaced in time.
  function easeAt(points: number[], t: number) {
    if (!points.length) return t;
    const at = Math.max(0, Math.min(1, t)) * (points.length - 1);
    const i = Math.floor(at), f = at - i;
    return i >= points.length - 1 ? points[points.length - 1] : points[i] + (points[i + 1] - points[i]) * f;
  }

  // Where the moving part is drawn now, mid-settle: its transform as the browser has it this instant; unread, the
  // spring's own position at this time.
  function drawnNow(s: NonNullable<typeof swiping>) {
    // (The Library's settle: where it's drawn is the swipe's own, each frame.)
    if (s.libFrame || libraryProgress(s, s.shown) !== null) return s.shown;
    const m = /matrix\(([^)]+)\)/.exec(getComputedStyle(s.panes[0] ?? s.el).transform);
    const x = m ? parseFloat(m[1].split(',')[4]) : NaN;
    if (Number.isFinite(x)) return x;
    if (!s.spring) return s.shown;
    return s.spring.at(Math.min(s.spring.duration, (performance.now() - s.settledAt) / 1000)).x;
  }

  // Fingers on the trackpad while Arc's or Dia's settle is under way (as both do: Arc's PageSwipeController adopts the
  // presentation's position at `mayBegin`): held where it's drawn, the space nearest there the one swiped from. Still
  // nearest the space it set out from: that one, from there (the space asked for, if it ends back here, asked back).
  // Nearer the one it headed for (or past it): that one is shown now, in the same frame, the swipe on from there.
  function catchSettle() {
    const s = swiping;
    if (!s || !s.settling || !s.arc) return;
    const x = drawnNow(s);
    s.token++; // (its end never comes)
    s.settling = false;
    rt.playSpace(null);
    // Stop where it's drawn. On a switch, begin() reads the new panes' geometry
    // synchronously, so there's no need to flush styles on the outgoing rows too.
    draw(s, x);
    s.el.classList.remove('m-settling');
    s.el.style.removeProperty('--m-swipe-settle');
    s.el.style.removeProperty('--m-swipe-from');
    const near = Math.round(-x / s.width);
    const dir = near > 0 ? 1 : near < 0 ? -1 : 0;
    const to = dir ? s.neighbours[dir] : undefined;
    // (An end's place, the Library's or back from it or from Create a Space: on from where it's held.)
    if (to && !ends(to)) {
      const asked = s.requested === to ? s.asked : null;
      s.slid = false; // (a click's slide the fingers caught: a swipe's from here)
      switchOwn(to);
      if (rt.vm?.space?.id === to) {
        const el = s.el;
        finish();
        begin(el);
        const n = swiping!;
        n.origin = x + dir * s.width;
        n.requested = to;
        n.asked = asked;
        n.caught = true;
        n.rebase = true;
        n.offset = n.origin;
        place(n.origin);
        holdWhileCaught(n);
        return;
      }
    }
    // (Not asked for yet: nor is it now, the fingers may well go back.)
    if (dropUnsent()) s.requested = s.asked = null;
    // Keeping the same panes. Finish cancelling their animation before another settle can start.
    void getComputedStyle(s.panes[0] ?? s.el).transform;
    // (Nearest where it set out from, or that switch not drawn: from here, as it is. Past the first or last space, drawn
    // with the rubber band: the offset it stands for, so the band isn't applied twice.)
    const raw = s.neighbours[x > 0 ? -1 : 1] ? x : rubberBandArcInverse(x);
    s.origin = raw;
    s.offset = raw;
    s.caught = true;
    s.rebase = true;
    s.target = null;
    draw(s, x);
    holdWhileCaught(s);
  }
  // A caught settle's space kept drawn while the fingers decide (another asked of the copy meanwhile), and settled again
  // from where it's held if no swipe comes of the touch (a lift, a vertical scroll, nothing for HELD_MAX_MS).
  function holdWhileCaught(s: NonNullable<typeof swiping>) {
    if (s.requested && s.anchor && s.requested !== s.anchor) rt.holdSpace(s.anchor, swipeTimes.heldMaxMs + 500);
    clearTimeout(endTimer);
    endTimer = setTimeout(() => { if (swiping === s && s.caught && !s.settling) settleAgain(s); }, swipeTimes.heldMaxMs);
  }
  function settleAgain(s: NonNullable<typeof swiping>) {
    settleTo(s, settleArc({ offset: s.shown, velocity: 0, width: s.width, has: (d) => !!s.neighbours[d] }) as -1 | 0 | 1, 0);
  }

  // The trackpad's phases, from Margin.app (app/shared/host/overlay.ts): the fingers touched (`mayBegin`, `began`),
  // lifted (`ended`) or the gesture was cancelled; its momentum began or ended.
  rt.listen(doc, 'm-wheel-phase', (e: CustomEvent) => {
    // (`phases` told already, by the document's listener.)
    const phase = e.detail?.phase;
    if (phase === 'mayBegin' || phase === 'began') {
      // (A touch that comes after the gesture's first events, which were already tracked: the same gesture.)
      // (Its own theme on its way in over it already: only a swipe takes that back, below, never fingers that rest or scroll.)
      if (swiping?.settling && swiping.arc && !rt.next?.theme) catchSettle();
      // A caught settle already placed the visible side. Leave the opposite
      // one detached until the gesture actually moves or settles toward it.
      if (!swiping) prepareNeighbours();
      rt.next?.seen();
    } else if (phase === 'ended' || phase === 'cancelled') {
      // (When the fingers lifted: the app's own time of it, as the wheel events' are; else as it's told. And their moves
      // as the app saw them, when it says.)
      const told = e.detail?.at;
      lift = { at: typeof told === 'number' && Number.isFinite(told) ? told : performance.now(), cancelled: phase === 'cancelled', moves: e.detail?.moves ?? null };
      // (The lift can be told before the last of its moves is drawn here: let go a frame later, as of the lift.)
      requestAnimationFrame(letGoAtLift);
    }
  });
  // The fingers' last lift (`at`, the page's clock), and their moves since their touch as Margin.app saw them (null:
  // not told): WebKit merges a busy page's wheel events and hands them on after a lift told meanwhile, so a short flick's
  // came here as one or two, or after the lift. Its swipe decided from the app's (its sideways sum, and its speed over
  // its last ARC.VELOCITY_MS, Arc's) when the page saw fewer of its moves than the app did (2026-12-11, traced: one
  // back-to-back swipe in three sprang back, its speed read as 0 from a single merged event).
  let lift: { at: number, cancelled: boolean, moves: { dx: number, dy: number, n: number, up: number, tail: [number, number][] } | null } | null = null;
  function toldMoves(l: NonNullable<typeof lift>) {
    const m = l.moves;
    if (!m || m.n < 1 || Math.abs(m.dx) < Math.abs(m.dy)) return null;
    const run = m.tail.filter(([t]) => t <= m.up && t >= m.up - ARC.VELOCITY_MS);
    const first = run[0], last = run[run.length - 1];
    // (Offset px/ms, signed as the swipe's: its wheel deltaX taken away.)
    const velocity = run.length >= 2 && last[0] > first[0] ? -(last[1] - first[1]) / (last[0] - first[0]) : null;
    return { offset: -m.dx, velocity, n: m.n };
  }
  // Let go as of the lift: the swipe tracked (its moves as the app saw them where the page saw fewer), or a caught
  // settle's gesture the app saw move though none of its moves came here yet; else a caught settle settled again.
  function letGoAtLift() {
    const s = swiping, l = lift;
    if (!s || s.settling || !l) return;
    const r = tracker.lift(l.at);
    const told = toldMoves(l);
    if (r.phase !== 'release') {
      if (!s.caught) return;
      clearTimeout(endTimer);
      // (A caught settle's gesture, sideways as the app saw it: from where it's held.)
      if (told) return release({ offset: s.base.offset, speed: 0, events: s.base.events, time: l.at, cancelled: l.cancelled, told });
      return settleAgain(s);
    }
    clearTimeout(endTimer);
    release({ ...r, cancelled: l.cancelled, told });
  }

  rt.listen(container, 'wheel', (e: WheelEvent) => {
    const hit = view.behaviorAt(e.target, 'm-swipe', 'spaces');
    const el = ((hit?.el ?? swiping?.el ?? null) as HTMLElement | null);
    if (!el) return;
    const vm = rt.vm;
    // Where the gesture was as this event happened (its own time; one from an engine whose time isn't the page's clock:
    // as it comes).
    const now = performance.now();
    const t = e.timeStamp > now - 1000 && e.timeStamp <= now + 1 ? e.timeStamp : now;
    const at = phaseAt(phases, t);
    // After a lift (the trackpad's phases), its momentum or anything before it: never a swipe's input (one taken for a
    // new gesture's start was never let go, and the next swipe's own was let go as it: sprang back, 2026-12-11, traced);
    // a swipe's keeps the list still.
    if (at === 'momentum' || at === 'lifted') {
      if (tracker.isSwipe() && e.cancelable) e.preventDefault(); // (its whole momentum: it isn't fed to the tracker)
      return;
    }
    // (One space: nothing to swipe to, unless the theme has Arc's ends: its Library and Create a Space are still there.)
    const ends = vm?.spaces.length === 1 && getComputedStyle(el).getPropertyValue('--m-swipe-ends').trim() === 'arc';
    const usable = !!vm?.ready && (vm.spaces.length > 1 || ends) && vm.window.sidebar !== 'hidden' && !rt.busy(api) && !!hit && !scrollsSideways(e, el);
    // (Phases known: a touch starts a new gesture, fingers still down continue it however long they rested.)
    const fresh = phases.known ? (touchedBetween(phases, lastWheel, t) ? true : at === 'fingers' ? false : undefined) : undefined;
    lastWheel = Math.max(lastWheel, t);
    // (The fingers down on a trackpad, told: decided as Arc's, its first move, and no notch rule at its release.)
    const result = tracker.wheel({ deltaX: e.deltaX, deltaY: e.deltaY, deltaMode: e.deltaMode, ctrlKey: e.ctrlKey, shiftKey: e.shiftKey, mouse: mouseWheel(e), time: e.timeStamp, usable, fresh, decay: !phases.known, precise: phases.known && at === 'fingers' });
    if (tracker.swiping(e.timeStamp) && e.cancelable) e.preventDefault(); // not the list, not the browser's back/forward
    if (swiping?.settling && rt.next?.theme && swiping.arc && at === 'fingers' && result.phase === 'tracking') catchSettle(); // (the next swipe)
    if (swiping?.settling) return; // its momentum is still that gesture
    // (A move from before the lift come after it: tracked, and let go as of the lift once it's placed, never held for the
    // fingers' rest, HELD_MAX_MS.)
    if (result.phase === 'tracking' && at === 'fingers' && lift && lift.at > t && !touchedBetween(phases, t, lift.at)) requestAnimationFrame(letGoAtLift);
    if (result.phase === 'tracking') {
      clearTimeout(endTimer);
      if (!swiping || swiping.rebase) {
        if (!swiping) begin(el);
        // Before this event (if it counted): 0 for a gesture that starts here, or where a caught settle was held.
        const s = swiping!;
        s.base = result.counted ? { offset: result.offset + e.deltaX, events: result.events - 1 } : { offset: result.offset, events: result.events };
        s.rebase = false;
        s.feedback = s.haptics ? createSwipeFeedback(rt.state?.settings?.swipeFeedback, s.width,
          -shownFor(s, s.origin), t, !!s.neighbours[-1], !!s.neighbours[1], PULL_ARM) : null;
      }
      const s = swiping!;
      s.offset = s.origin + (result.offset - s.base.offset) * s.scale;
      // A move delivered after lift can still decide the switch. Never
      // play its feedback against a later touch or during momentum.
      if (result.counted && s.feedback && (!phases.known || (phases.fingers && !phases.momentum && (!lift || t > lift.at)))) {
        const tick = s.feedback(-shownFor(s, s.offset), -result.speed, t);
        if (tick) rt.host.perform?.(tick);
      }
      if (!s.frame) s.frame = requestAnimationFrame(() => { if (!swiping) return; swiping.frame = 0; place(swiping.offset); });
      // No events for the gap: the fingers stopped (let go now: no speed at the lift). Phases known, only a lift lets
      // go (fingers resting mid-swipe keep it held, as in Arc); a lift never told, after HELD_MAX_MS.
      endTimer = setTimeout(() => {
        const end = tracker.end(performance.now());
        if (end.phase === 'release') release(end);
        else if (swiping && !swiping.settling) { if (swiping.caught) settleAgain(swiping); else release({ offset: swiping.base.offset, speed: 0, events: swiping.base.events }); }
      }, phases.known ? swipeTimes.heldMaxMs : SWIPE.GAP_MS + 20);
    } else if (result.phase === 'release') {
      // (A touch's first move letting go a gesture still tracked: one before the settle it caught, let go already at
      // its own lift. Never this swipe's: it's held, its own gesture tracked from its next move. Handed to it, it sprang
      // back with that one's distance, 0: 2026-12-11, traced, five back-to-back swipes in 69.)
      if (fresh === true && swiping?.rebase && !swiping.settling) return;
      clearTimeout(endTimer);
      release(result);
    }
  }, { passive: false });
  // The page hidden mid-swipe (another tab came to the front): put it back.
  rt.listen(doc, 'visibilitychange', () => {
    if (!doc.hidden || !swiping) return;
    clearTimeout(endTimer);
    tracker.reset();
    finish();
  });

  // A space switched to by a click or a key, slid in as Arc does (M2.10, docs/ARC-SIDEBAR.md "Motion", measured: its page
  // beside this one, on the side it lies in the list, both sliding together on Arc's switch spring, about 251 ms;
  // its tab asked for at once and the space drawn as it lands, as a swipe's settle does): for a theme that moves its
  // space with a feel (`--m-swipe-feel`: Arcadia), the sidebar docked or out over the page, nothing under way, motion allowed. From rest instead
  // (`themedEasing`) for one that asks (`--m-swipe-click: soft`), and to a space of another theme. False:
  // nothing slid (the caller switches at once, as before).
  function slideTo(target: string) {
    // A switch while the Library or Create a Space is open (a key's: their chips can't be clicked then): they go, and
    // the space is drawn at once (false: the caller switches as without a slide), never taken for one of their settles.
    if (rt.ui.library?.open || rt.ui.newSpace) {
      // (The space in front picked on its card: only the Library to slide away.)
      if (target === rt.vm?.space?.id && !rt.ui.newSpace && slideLibrary(false)) return true;
      rt.behaviors.ends?.closeLibrary();
      rt.behaviors.ends?.cancelNewSpace({ left: true });
      return false;
    }
    const vm = rt.vm;
    const from = vm?.space?.id;
    if (swiping || !vm?.ready || !from || target === from || vm.window.sidebar === 'hidden' || rt.busy(api)) return false;
    const el = view.marked('m-swipe', 'spaces')[0] as HTMLElement | undefined;
    const its = el && getComputedStyle(el);
    if (!its || !FEELS[its.getPropertyValue('--m-swipe-feel').trim()]) return false;
    const soft = its.getPropertyValue('--m-swipe-click').trim() === 'soft' || !!rt.next?.otherTheme(target);
    if (doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
    const ids = vm.spaces.map((sp) => sp.id);
    const a = ids.indexOf(from), b = ids.indexOf(target);
    if (a < 0 || b < 0) return false;
    const dir = b > a ? 1 : -1;
    begin(el);
    const s = swiping!;
    s.slid = true;
    s.neighbours[dir] = target; // (Arc: the space it goes to beside this one, however far it is in the list)
    ghost(s, String(dir));
    if (!s.ghosts[String(dir)]) { finish(); return false; }
    if (!soft) { settleTo(s, dir, 0, switchEasing()); return true; }
    rt.next?.hurry(target);
    // (The space takes more than a frame to paint: drawn where it starts first, moved once that's on screen. In the one frame,
    // the slide was four tenths to half over by the time it was seen, 2026-12-29.)
    const token = ++s.token, go = () => { if (swiping === s && s.token === token) settleTo(s, dir, 0, themedEasing(s.width)); };
    s.settling = true;
    s.target = target;
    mark(target);
    blendAt(s, 0);
    requestAnimationFrame(() => requestAnimationFrame(go));
    rt.later(go, SEEN_MS); // (a window given no frames)
    return true;
  }

  // The Library opened or closed by a click (the sidebar's box button, its back arrow), slid as a swipe's would be on
  // Arc's switch spring, from any space; for a theme with Arc's ends, nothing under way, motion allowed (the sidebar
  // hidden or brought out too: `overPage`). False: nothing slid (the caller opens or closes it at once).
  function slideLibrary(open: boolean) {
    const vm = rt.vm;
    // (Asked back while it slides: from where it is.)
    if (swiping?.settling && swiping.libTo !== null) {
      if (swiping.libTo !== open) settleLibrary(swiping, open === swiping.libOpen ? 0 : (open ? swiping.libEnd : -swiping.libEnd) as -1 | 1, 0, switchEasing());
      return true;
    }
    if (swiping || !vm?.ready || rt.busy(api) || !!rt.ui.library?.open === open) return false;
    const el = view.marked('m-swipe', 'spaces')[0] as HTMLElement | undefined;
    if (!el) return false;
    const cs = getComputedStyle(el);
    if (!FEELS[cs.getPropertyValue('--m-swipe-feel').trim()] || cs.getPropertyValue('--m-swipe-ends').trim() !== 'arc') return false;
    if (doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
    begin(el);
    const s = swiping!;
    if (open) { s.creating = false; s.neighbours[s.libEnd] = LIBRARY; }
    settleLibrary(s, (open ? s.libEnd : -s.libEnd) as -1 | 1, 0, switchEasing());
    return true;
  }

  // Spaces (Arc's space manager across the window, the view model's `library.wide`) opened or left while the Library is
  // open: the panel and the page beside it slide to their new place on Arc's switch curve (Tirth, 2026-11-26: "Arc does
  // that"), not at once. Started before the section changes (the runtime's `library.section`), from where it is drawn,
  // so nothing jumps: the root's `m-library-wide-slide` and `--m-library-wide-progress` (0 a section beside the page,
  // 1 Spaces) frame by frame, read by the theme for both; each frame the page's place reported in it and the host told
  // once that it moves, as the Library's own slide (`setLibrary`), so a hosted window follows it live; over, both taken
  // off (the theme's `library-wide` says where it rests). At once with less motion, or while a swipe is under way.
  // A card more or less in Spaces moves the same edge, by the same slide (`slideCards`, `m-library-wide-slide="cards"`):
  // the progress stays 1 and `--m-library-cards` is how many cards wide it is, on its way from one count to the other.
  type Wide = { cards: boolean, from: number, to: number, drawn: number, at: number, curve: { duration: number, points: number[] }, frame: number, base: [number, number] | null, resizing: boolean, each?: (k: number) => void };
  let wide: Wide | null = null;
  const placeNow = () => { const g = view.measure(); return g ? [g.insets.left, g.insets.right] as [number, number] : null; };
  function wideAt(w: Wide, now: number) {
    // (Its clock from its first frame: the section's own first draw (Spaces' cards) can take a frame or more, and a
    // clock started before it had the hosted window run ahead of the panel still drawing the old section: Tirth's
    // screen, 2026-11-26, a frame with Maps at ~1100 pt and the Archive still drawn at 417.)
    if (!w.at) return w.from;
    const t = (now - w.at) / Math.max(1, w.curve.duration);
    return t >= 1 ? w.to : w.from + (w.to - w.from) * easeAt(w.curve.points, t);
  }
  function drawWide(w: Wide, q: number) {
    const root = view.rootElement() as HTMLElement | null;
    if (!root) return;
    w.drawn = Math.round((w.cards ? Math.max(0, q) : Math.max(0, Math.min(1, q))) * 1000) / 1000;
    if (w.cards) root.style.setProperty('--m-library-cards', String(w.drawn));
    root.style.setProperty('--m-library-wide-progress', w.cards ? '1' : String(w.drawn));
    w.each?.(w.to === w.from ? 1 : (q - w.from) / (w.to - w.from));
    if (!w.resizing && w.base) {
      const now = placeNow();
      if (now && (now[0] !== w.base[0] || now[1] !== w.base[1])) { w.resizing = true; pageMoving(true); }
    }
    view.flushLayout();
  }
  function endWide() {
    const w = wide;
    if (!w) return;
    wide = null;
    cancelAnimationFrame(w.frame);
    const root = view.rootElement() as HTMLElement | null;
    root?.removeAttribute('m-library-wide-slide');
    root?.style.removeProperty('--m-library-wide-progress');
    root?.style.removeProperty('--m-library-cards');
    view.flushLayout();
    if (w.resizing) pageMoving(false);
  }
  const wideStill = () => !!swiping || !rt.ui.library?.open || !!doc.defaultView?.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  function startWide(kind: 'in' | 'out' | 'cards', from: number, to: number, keep: Pick<Wide, 'base' | 'resizing'> | null, each?: Wide['each']) {
    const w: Wide = { cards: kind === 'cards', from, drawn: from, to, at: 0, curve: switchEasing(), frame: 0, base: keep ? keep.base : placeNow(), resizing: keep?.resizing ?? false, each };
    wide = w;
    view.rootElement()?.setAttribute('m-library-wide-slide', kind);
    drawWide(w, from);
    const step = (now: number) => {
      if (wide !== w) return;
      if (!rt.ui.library?.open) return endWide();
      // (The first frame after the section is drawn: the clock starts here, the slide from where it is drawn; each frame
      // read at its own time, not at whatever this frame's other work took.)
      if (!w.at) w.at = now;
      const q = wideAt(w, now);
      drawWide(w, q);
      if (q === w.to) return endWide();
      w.frame = requestAnimationFrame(step);
    };
    w.frame = requestAnimationFrame(step);
  }
  function slideWide(to: boolean) {
    const target = to ? 1 : 0;
    // A reversal can arrive between paints. Start at the drawn edge, without
    // taking another step in the old direction while switching sections.
    // (Out of a slide of the cards': from the width it has come to, `--m-library-cards` left where it is.)
    const was = wide, from = was && !was.cards ? was.drawn : 1 - target;
    const keep = was ? { base: was.base, resizing: was.resizing } : null;
    if (was) { cancelAnimationFrame(was.frame); wide = null; }
    if (!view.rootElement() || wideStill()) {
      if (keep) { wide = { cards: false, from, drawn: from, to: target, at: 0, curve: { duration: 0, points: [] }, frame: 0, ...keep }; endWide(); }
      return false;
    }
    startWide(target ? 'in' : 'out', from, target, keep);
    return true;
  }
  // Spaces `from` cards wide, drawn with `to` next: called before they are drawn, so its edge slides from where it is.
  // `each`: called with how far it has come (0 to 1) as each frame is drawn. False, nothing slid: it's as wide at once.
  function slideCards(from: number, to: number, each?: (k: number) => void) {
    if (wide && !wide.cards || from === to || !view.rootElement() || wideStill()) return false;
    const was = wide;
    if (was) cancelAnimationFrame(was.frame);
    startWide('cards', was?.drawn ?? from, to, was, each);
    return true;
  }

  const api = {
    slideTo,
    /** The neighbours made ahead (another space's theme read since: host/overlay.ts). */
    prepareAhead,
    /** A settle's space not asked for yet (`askShown`): asked now, before another request. */
    sendNow,
    slideLibrary,
    slideWide,
    /** The Library sliding by itself: whether it's open once that's over (null: it isn't). */
    libraryTo: () => (swiping?.settling ? swiping.libTo : null),
    slideCards,
    /** The request its own switch (`switchOwn`) to `spaceId` is: the one its settle already sent (that space asked of
     *  the copy as it slid in, Margin.app showing its item), which the switch takes rather than asking again (each ask
     *  shows the item again: a second Safari show of the same tab a slide later). Null for any other switch. */
    askedFor(spaceId: string) {
      const s = swiping;
      return own && s && s.requested === spaceId ? s.asked : null;
    },
    /** Another switch while a settle (a swipe's or a slide's) is still coming in: its own switch at the end dropped
     *  and the copy beside it gone (the new switch is drawn at once). Its own end's switch is never dropped. */
    cancelSettle() {
      const s = swiping;
      if (own || !s || !s.settling || s.dispatched) return false;
      s.token++;
      finish();
      return true;
    },
    busy: () => swiping != null && !swiping.settling,
    /** Moving or settling (or just switched space by a swipe). */
    active: () => swiping != null || Date.now() < holdUntil,
    destroy() { sendNow(); clearTimeout(endTimer); cancelAnimationFrame(aheadFrame); prepared = null; finish(); endWide(); },
    /** The space switched to after a settle is drawn: the copy beside it goes, the offset with it. */
    afterRender(vm: ViewModel) {
      if (swiping?.dispatched && vm?.space?.id === swiping.target) finish(); else if (swiping) turnMore(swiping);
      if (!freshPrepared()) prepared = null;
      const at = vm?.space?.id, now = Date.now();
      if (at !== drawnSpace) { drawnSpace = at; cameAt = now; }
      quietAt = now - cameAt < CAME_MS ? 0 : now + QUIET_MS;
      prepareAhead();
    },
  };
  return api;
}
