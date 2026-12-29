// Ask's panel (`ask.toggle`, `theme.edit`, `theme.changes`): a box of Margin's own over the page, on the side opposite the
// sidebar. The page isn't resized for it and stays in use beside it: it's no dialog, a press on the page is the page's, and
// the keys are the panel's only while something in it has them. The same key, its button or Escape closes it, which ends
// nothing: what it shows is the app's. It stays open over a change of space, of tab and of theme (`ui.ask`).
//
// Here: the box, its place, its keys. What's in it is a script of its own (ui/ask/), read the first time it's opened.
import { panelTheme, panelTokens } from '../easel-style.ts';
import { followAppearance, panelRoot, placePanel } from '../panel-root.ts';
import { marginStyle } from '../own-surfaces.ts';
import type { AskPanel, Face } from '../ask/panel.ts';
import type { Rt } from '../runtime.ts';

const TAG = 'margin-ask';
const WIDTH = 360, GAP = 8;
// (Over the page and what a theme draws there; under the command bar, menus and Margin's other panels.)
const PINNED = 'all:initial!important;position:fixed!important;margin:0!important;padding:0!important;border:0!important;display:block!important;'
  + 'background:transparent!important;opacity:1!important;visibility:visible!important;pointer-events:auto!important;transform:none!important;filter:none!important;';
const CSS = `:host{${PINNED}z-index:50!important}:host::before,:host::after{display:none!important;content:none!important}
*{box-sizing:border-box}[hidden]{display:none!important}
.panel{all:initial;box-sizing:border-box;display:flex;flex-direction:column;width:100%;height:100%;overflow:hidden;color-scheme:light dark;
background:var(--m-paper);color:var(--m-ink);border:var(--m-edge);border-radius:var(--m-r);box-shadow:var(--m-lift);
font:13px/1.4 -apple-system,BlinkMacSystemFont,system-ui,sans-serif;cursor:default}
.panel:focus{outline:0}
textarea{all:unset;box-sizing:border-box;margin:auto 10px 10px;min-height:34px;padding:7px 10px;border-radius:calc(var(--m-r)*.6);background:var(--m-surface);box-shadow:inset 0 0 0 1px var(--m-line);cursor:text;overflow-wrap:anywhere}
textarea:focus{box-shadow:inset 0 0 0 1.5px var(--m-key)}
${panelTokens('.panel')}`;

const NAMES: Readonly<Record<Face, string>> = { talk: 'Ask', edit: 'Edit Theme', changes: 'Theme Changes' };

export function installAsk(rt: Rt) {
  const { doc, view } = rt;
  type Open = { host: HTMLElement, root: ShadowRoot, panel: HTMLElement, place: HTMLStyleElement, face: Face, in: AskPanel | null };
  let open: Open | null = null;
  /** The app has it (an OS's list of features), in Margin.app's own window. */
  const has = (face: Face) => !!rt.host.appWindow && !!rt.host.platform.features?.[face === 'talk' ? 'ask' : 'themeChanges'];

  function toggle(face: Face) {
    if (!has(face)) return false;
    rt.setUi({ ask: rt.ui.ask === face ? null : face });
    return true;
  }
  const close = () => { if (rt.ui.ask) rt.setUi({ ask: null }); };

  function show(face: Face) {
    const el = <K extends keyof HTMLElementTagNameMap>(tag: K) => doc.createElement(tag);
    const host = doc.createElement(TAG);
    host.setAttribute('style', PINNED);
    const root = panelRoot(host, rt, 'ask', CSS);
    const place = el('style'), panel = el('div');
    panel.className = 'panel';
    panel.setAttribute('role', 'complementary');
    panel.setAttribute('aria-label', NAMES[face]);
    panel.tabIndex = -1;
    panelTheme(panel, rt.themeInfo, rt.state?.settings);
    followAppearance(panel, rt);
    // (Its keys are its own: neither the page's shortcuts nor the theme hear them.)
    panel.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key !== 'Escape' || e.isComposing) return;
      e.preventDefault();
      close();
    });
    root.append(place, panel);
    const at: Open = open = { host, root, panel, place, face, in: null };
    follow();
    placePanel(host, rt);
    panel.focus({ preventScroll: true });
    rt.panelChanged();
    void rt.host.askScript?.().then((script) => {
      if (open !== at || !script) return;
      at.in = script.askPanel({ box: panel, face: at.face, host: { ask: rt.host.ask, onAsk: rt.host.onAsk }, close });
      // (The person may have gone elsewhere with the keys while it was read.)
      if (root.activeElement === panel) at.in.field()?.focus({ preventScroll: true });
      rt.panelChanged();
    });
  }
  function hide() {
    const at = open!;
    open = null;
    at.in?.destroy();
    at.host.remove();
    rt.panelChanged();
  }

  /** Where the page is, on the side away from the sidebar: as wide as it is, or the page where that's narrower. */
  function follow() {
    const g = open && view.measure();
    if (!open || !g) return;
    const { insets, container } = g, page = container.width - insets.left - insets.right;
    const width = Math.max(0, Math.min(WIDTH, page - 2 * GAP)), left = rt.vm?.window.side === 'right' ? insets.left + GAP : container.width - insets.right - GAP - width;
    const css = marginStyle(`:host{left:${Math.round(left)}px!important;top:${Math.round(insets.top + GAP)}px!important;bottom:${Math.round(insets.bottom + GAP)}px!important;width:${Math.round(width)}px!important}`);
    if (open.place.textContent !== css) { open.place.textContent = css; if (open.host.isConnected) rt.panelChanged(); }
  }

  return {
    toggle,
    minimizeRunning() {
      const panel = open?.in as (AskPanel & { small?: boolean, close?(): void }) | null;
      if (open?.face === 'talk' && !panel?.small) panel?.close?.();
    },
    afterRender() {
      const face = rt.ui.ask && has(rt.ui.ask) ? rt.ui.ask : null;
      if (!face) { if (open) hide(); return; }
      if (!open) return show(face);
      if (open.face !== face) {
        open.face = face;
        open.panel.setAttribute('aria-label', NAMES[face]);
        open.in?.show(face);
      }
      follow();
    },
    follow,
    /** The box in the page's pixels, null while it's closed: the pointer is the panel's there, over a hosted window too. */
    rect: (): number[] | null => {
      const r = open?.host.getBoundingClientRect();
      return r && r.width > 0 && r.height > 0 ? [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 2) / 2) : null;
    },
    /** What's in it, for the tests (closed to the page). */
    parts: () => open?.root ?? null,
    destroy: () => { if (open) { open.in?.destroy(); open.host.remove(); open = null; } },
  };
}
