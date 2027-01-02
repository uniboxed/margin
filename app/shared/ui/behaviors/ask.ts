// Ask's panel (`ask.toggle`, `theme.edit`, `theme.changes`): a box of Margin's own over the page, on the side opposite the
// sidebar. The page isn't resized for it and stays in use beside it: it's no dialog, a press on the page is the page's, and
// the keys are the panel's only while something in it has them. The same key, its button or Escape closes it, which ends
// nothing: what it shows is the app's. It stays open over a change of space, of tab and of theme (`ui.ask`).
//
// Here: the box, its place, its keys. What's in it is a script of its own (ui/ask/), read the first time it's opened.
import { panelTheme, panelTokens } from '../easel-style.ts';
import { followAppearance, panelRoot, placePanel } from '../panel-root.ts';
import { smartState } from '../brief-settings.ts';
import { readOwnLook, ownVars } from '../own-tokens.ts';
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
.panel{all:initial;box-sizing:border-box;display:flex;flex-direction:column;width:100%;max-height:inherit;overflow:hidden;color-scheme:light dark;
background:var(--m-paper);color:var(--m-ink);border:var(--m-edge);border-radius:var(--m-r);box-shadow:var(--m-lift);
font:13px/1.4 -apple-system,BlinkMacSystemFont,system-ui,sans-serif;cursor:default}
.panel:focus{outline:0}
${panelTokens('.panel')}`;

const NAMES: Readonly<Record<Face, string>> = { talk: 'Ask', edit: 'Edit Theme', changes: 'Theme Changes' };

export type AskFocus = boolean | { start: number, end: number, direction: 'forward' | 'backward' | 'none' };

export function installAsk(rt: Rt, firstFocus: AskFocus = true) {
  const { doc, view } = rt;
  type Open = { host: HTMLElement, root: ShadowRoot, panel: HTMLElement, place: HTMLStyleElement, face: Face, in: AskPanel | null, small: boolean, resized: ResizeObserver };
  let open: Open | null = null, draft = '';
  let settings: { mount: HTMLElement, off?: () => void } | null = null;
  function leaveSettings() {
    settings?.off?.();
    settings?.mount.remove();
    settings = null;
  }
  function settingsPane() {
    const tab = rt.vm?.settingsTab;
    const pane = tab && !rt.ui.briefPage && ['brief', 'ai'].includes(tab.current.id) && has('talk')
      ? view.rootElement()?.querySelector('.settings-pane .settings-slot') : null;
    if (settings && pane?.parentElement === settings.mount.parentElement && settings.mount.isConnected) return;
    if (settings) leaveSettings();
    if (!pane) return;
    const mount = doc.createElement('margin-ai');
    pane.after(mount);
    settings = { mount };
    void rt.host.askScript?.().then((script) => {
      if (settings?.mount === mount && script?.settingsAI) settings.off = script.settingsAI(rt, mount);
    });
  }
  /** The app has it (an OS's list of features), in Margin.app's own window. */
  const has = (face: Face) => {
    if (!rt.host.appWindow) return false;
    if (face !== 'talk') return !!rt.host.platform.features?.themeChanges;
    const smart = smartState(rt.state?.settings);
    return !!rt.host.platform.features?.ask && smart.on && smart.ask;
  };

  function toggle(face: Face) {
    if (!has(face)) return false;
    if (open?.in && (open.face === face || face === 'talk' && !open.small)) {
      if (open.small) open.in.show(open.face);
      else open.in.close();
    } else rt.setUi({ ask: rt.ui.ask === face ? null : face });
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
      if (open?.in || e.key !== 'Escape' || e.isComposing) return;
      e.preventDefault();
      close();
    });
    root.append(place, panel);
    const resized = new rt.win.ResizeObserver(() => { if (host.isConnected) rt.panelChanged(); });
    const at: Open = open = { host, root, panel, place, face, in: null, small: false, resized };
    resized.observe(host);
    follow();
    placePanel(host, rt);
    // A theme change recreates the panel even when the person is typing elsewhere.
    const focus = firstFocus;
    firstFocus = true;
    if (focus) panel.focus({ preventScroll: true });
    rt.panelChanged();
    void rt.host.askScript?.().then((script) => {
      if (open !== at) return;
      if (!script) { close(); rt.showToast('Couldn’t open the panel. Try again.'); return; }
      // The same checked light and dark colors Margin uses for the windows it draws outside this page.
      const source = view.rootElement(), look = source && readOwnLook(source, rt.themeInfo.id);
      if (look) for (const [name, value] of Object.entries(ownVars(look))) {
        if (['--own-muted', '--own-ink', '--own-on-button', '--own-on-main'].includes(name)) panel.style.setProperty(name, value);
      }
      at.in = script.askPanel({ box: panel, face: at.face, rt, close, enabled: has('talk'),
        change: (ask) => { if (has(ask)) rt.setUi({ ask }); },
        size(small, dot) {
          at.small = small;
          follow();
          if (!!rt.ui.askDot !== dot) rt.setUi({ askDot: dot });
        },
      });
      if (draft) { at.in.show('talk', draft); draft = ''; }
      // (The person may have gone elsewhere with the keys while it was read.)
      if (root.activeElement === panel) {
        const field = at.in.field();
        field?.focus({ preventScroll: true });
        if (field instanceof HTMLTextAreaElement && typeof focus === 'object') field.setSelectionRange(focus.start, focus.end, focus.direction);
      }
      rt.panelChanged();
    });
  }
  function hide() {
    const at = open!;
    open = null;
    at.resized.disconnect();
    const ease = !!at.in && !rt.win.matchMedia('(prefers-reduced-motion: reduce)').matches && !rt.ui.fullPage;
    at.in?.destroy(ease);
    if (ease) {
      at.host.inert = true;
      at.host.style.setProperty('pointer-events', 'none', 'important');
      const fade = at.panel.animate([{ opacity: 1 }, { opacity: 0, transform: 'translateY(9px) scale(.95)' }], { duration: 175, easing: 'ease-in', fill: 'forwards' });
      void fade.finished.then(() => at.host.remove(), () => at.host.remove());
    } else at.host.remove();
    rt.panelChanged();
  }

  /** Where the page is, on the side away from the sidebar: as wide as it is, or the page where that's narrower. */
  function follow() {
    const g = open && view.measure();
    if (!open || !g) return;
    const { insets, container } = g, page = container.width - insets.left - insets.right;
    const wide = !open.small && container.width < 700, edge = wide ? 0 : GAP;
    const size = open.small ? 280 : wide ? page : WIDTH;
    const width = Math.max(0, Math.min(size, page - 2 * edge));
    const left = rt.vm?.window.side === 'right' ? insets.left + edge : container.width - insets.right - edge - width;
    let bottom = insets.bottom + GAP;
    if (open.small) {
      // The corner is shared with a download, an Undo, a notice or a floating video. Use only what's visible there.
      const obstacles = view.rootElement()?.querySelectorAll('m-toast:not([hidden]),m-notice,m-pip') ?? [];
      for (const el of obstacles) {
        const r = (el.firstElementChild ?? el).getBoundingClientRect();
        if (r.width && r.height && r.right > left && r.left < left + width && r.bottom > container.height - bottom - 54 &&
            r.top > insets.top + 60) bottom = Math.max(bottom, container.height - r.top + GAP);
      }
    }
    const height = Math.max(0, container.height - insets.top - GAP - bottom);
    const css = marginStyle(`:host{left:${Math.round(left)}px!important;top:auto!important;bottom:${Math.round(bottom)}px!important;max-height:${Math.floor(height)}px!important;width:${Math.round(width)}px!important}
      .panel{transform-origin:${rt.vm?.window.side === 'right' ? 'left' : 'right'} bottom}
      ${rt.ui.fullPage ? ':host{display:none!important}' : ''}`);
    if (open.place.textContent !== css) { open.place.textContent = css; if (open.host.isConnected) rt.panelChanged(); }
  }

  return {
    toggle,
    compose(text: string) {
      if (!has('talk')) return false;
      draft = text;
      rt.setUi({ ask: 'talk' });
      if (open?.in) { open.in.show('talk', draft); draft = ''; }
      return true;
    },
    afterRender() {
      settingsPane();
      const face = rt.ui.ask && has(rt.ui.ask) ? rt.ui.ask : null;
      if (!face) {
        draft = '';
        if (open) hide();
        // Private windows only hide the talk. Turning Ask off closes it so enabling it won't take the keys.
        if (rt.ui.ask === 'talk') {
          const smart = smartState(rt.state?.settings);
          if (!smart.on || !smart.ask) close();
        }
        return;
      }
      if (!open) return show(face);
      open.in?.update(has('talk'));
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
    focusOnRedraw(): AskFocus {
      const field = open?.root.activeElement;
      return field instanceof HTMLTextAreaElement && field === open?.in?.field()
        ? { start: field.selectionStart, end: field.selectionEnd, direction: field.selectionDirection }
        : !open || !!field;
    },
    destroy: () => { leaveSettings(); if (open) { open.resized.disconnect(); open.in?.destroy(); open.host.remove(); open = null; } },
  };
}
