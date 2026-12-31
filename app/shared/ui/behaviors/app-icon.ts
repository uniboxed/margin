// Margin's own icon in the Dock, chosen in Settings › Appearance › App icon (Margin.app on the Mac): the skies there are
// (ui/app-icons.ts), each with its name, in a panel of Margin's under the setting's button (ui/own-surfaces.ts `app-icon`).
// One pressed is kept at once (`settings.appIcon`; the app puts it in the Dock: AppIcon.swift) and the panel stays, to try
// another. The arrow keys go as they lie, Escape or a press outside closes, the keys back on the button.
import { APP_ICONS, appIconOf, appIconPicture } from '../app-icons.ts';
import { panelTheme, panelTokens } from '../easel-style.ts';
import { marginStyle } from '../own-surfaces.ts';
import { followAppearance, panelRoot, placePanel } from '../panel-root.ts';
import { PINNED } from '../picker/panel.ts';
import type { Rt } from '../runtime.ts';

const TAG = 'margin-app-icon', ACROSS = 5;
const CSS = `:host{${PINNED}}:host::before,:host::after,:host::backdrop{display:none!important;content:none!important}
*{box-sizing:border-box}
.panel{all:initial;box-sizing:border-box;display:flex;flex-direction:column;width:min(440px,calc(100vw - 16px));max-height:calc(100vh - 16px);overflow:hidden;color-scheme:light dark;
background:var(--m-paper);color:var(--m-ink);border:var(--m-edge);border-radius:var(--m-r);box-shadow:0 18px 50px rgba(0,0,0,.28),0 0 0 .5px light-dark(rgba(0,0,0,.2),rgba(0,0,0,.65));
font:13px/1.3 -apple-system,BlinkMacSystemFont,system-ui,sans-serif;user-select:none;-webkit-user-select:none;cursor:default}
header{flex:none;display:flex;align-items:center;padding:12px 16px 4px}
header>b{font-weight:600}
.icons{min-height:0;overflow:hidden auto;overscroll-behavior:contain;display:grid;grid-template-columns:repeat(${ACROSS},1fr);gap:2px;padding:6px 10px 10px;scrollbar-width:none}
.icons::-webkit-scrollbar{display:none}
button{all:unset;box-sizing:border-box;display:grid;justify-items:center;gap:1px;min-width:0;padding:5px 2px 7px;border-radius:calc(var(--m-r)*.7);font:inherit;font-size:11.5px;color:inherit;cursor:default}
img{width:60px;height:60px;pointer-events:none}
button:hover{background:color-mix(in srgb,var(--m-ink) 9%,transparent)}
button[aria-checked=true]{background:color-mix(in srgb,var(--m-key) 16%,transparent);box-shadow:inset 0 0 0 1.5px var(--m-key)}
button:focus-visible{outline:2px solid var(--m-key);outline-offset:1px}
${panelTokens('.panel')}`;
export const APP_ICON_TITLE = 'Margin’s icon in the Dock';

export function installAppIcon(rt: Rt) {
  const { container, doc, view } = rt, win = doc.defaultView!;
  let open: { host: HTMLElement, root: ShadowRoot, panel: HTMLElement, buttons: Map<string, HTMLButtonElement>, back: HTMLElement | null, position: () => void } | null = null;
  const chosen = () => appIconOf((rt.state?.settings as { appIcon?: unknown } | undefined)?.appIcon).id;
  const there = () => !!rt.vm?.settingsForm?.fields.some((f) => f.id === 'appIcon');
  // (The setting's button as it's drawn now: the page may have been drawn again since.)
  const opener = () => (view.rootElement() ? [...view.actionElements('settings.run', view.rootElement()!)].find((e) => view.subjectOf(e)?.id === 'appIcon') as HTMLElement | undefined : undefined) ?? null;

  function mark() {
    const now = chosen();
    for (const [id, b] of open?.buttons ?? []) {
      const is = String(id === now);
      if (b.getAttribute('aria-checked') !== is) { b.setAttribute('aria-checked', is); b.tabIndex = id === now ? 0 : -1; }
    }
  }
  function close({ back = false } = {}) {
    const was = open;
    if (!was) return false;
    open = null;
    win.removeEventListener('resize', was.position);
    try { was.host.hidePopover?.(); } catch { /* not shown as one */ }
    was.host.remove();
    if (back) (opener() ?? was.back)?.focus({ preventScroll: true });
    rt.panelChanged();
    return true;
  }
  function pick(id: string) {
    if (id === chosen()) return;
    void Promise.resolve(rt.host.send('updateSettings', { patch: { appIcon: id } })).then(mark, mark);
  }
  function show() {
    if (close({ back: true })) return true; // (pressed again)
    const from = opener();
    if (!from || !there()) return false;
    rt.behaviors.menus?.close();
    rt.behaviors.backgroundPicker?.close();
    rt.behaviors.iconPicker?.close();
    const host = doc.createElement(TAG);
    host.setAttribute('style', PINNED);
    host.setAttribute('popover', 'manual');
    const root = panelRoot(host, rt, 'app-icon', CSS), place = doc.createElement('style'), panel = doc.createElement('div');
    panel.className = 'panel';
    panel.setAttribute('role', 'dialog');
    panel.setAttribute('aria-label', APP_ICON_TITLE);
    followAppearance(panel, rt);
    panelTheme(panel, rt.themeInfo, rt.state?.settings);
    const bar = doc.createElement('header'), title = doc.createElement('b'), icons = doc.createElement('div'), buttons = new Map<string, HTMLButtonElement>();
    title.textContent = APP_ICON_TITLE;
    bar.append(title);
    icons.className = 'icons';
    icons.setAttribute('role', 'radiogroup');
    icons.setAttribute('aria-label', APP_ICON_TITLE);
    for (const { id, name } of APP_ICONS) {
      const b = doc.createElement('button'), img = doc.createElement('img');
      b.type = 'button';
      b.setAttribute('role', 'radio');
      img.src = appIconPicture(id);
      img.alt = '';
      b.append(img, name);
      b.tabIndex = -1;
      b.addEventListener('click', () => pick(id));
      buttons.set(id, b);
      icons.append(b);
    }
    const all = [...buttons.values()];
    panel.addEventListener('keydown', (e) => {
      e.stopPropagation();
      const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -ACROSS, ArrowDown: ACROSS }[e.key];
      if (e.key === 'Escape') { e.preventDefault(); close({ back: true }); } else if (e.key === 'Tab') e.preventDefault(); // (the keys stay in the panel)
      else if (step) {
        e.preventDefault();
        all[all.indexOf(root.activeElement as HTMLButtonElement) + step]?.focus();
      }
    });
    panel.append(bar, icons);
    root.append(place, panel);
    placePanel(host, rt);
    try { host.showPopover?.(); } catch { /* not in a document's top layer: it's fixed and lifted anyway */ }
    // Under the button, over it where there's no room, else beside it: never on it. (In the page's pixels, placed in Margin's,
    // as its menus are: `rt.scale`.)
    const position = () => {
      const k = rt.scale?.() || 1, r = panel.getBoundingClientRect(), at = (opener() ?? from).getBoundingClientRect(), w = r.width * k, h = r.height * k, vw = win.innerWidth * k, vh = win.innerHeight * k;
      const under = at.bottom * k + 6, over = at.top * k - 6 - h, right = (at.left + at.right) * k > vw; // (`right`: the button is in the window's right half)
      const clear = under + h <= vh - 8 || over >= 8;
      const x = clear ? (right ? at.right * k - w : at.left * k) : right ? at.left * k - 8 - w : at.right * k + 8;
      const y = under + h <= vh - 8 ? under : over >= 8 ? over : (at.top + at.bottom) * k / 2 - h / 2;
      place.textContent = marginStyle(`:host{left:${Math.max(8, Math.floor(Math.min(x, vw - w - 8)))}px!important;top:${Math.max(8, Math.floor(Math.min(y, vh - h - 8)))}px!important}`);
    };
    open = { host, root, panel, buttons, back: from, position };
    mark();
    position();
    win.addEventListener('resize', position);
    buttons.get(chosen())!.focus({ preventScroll: true });
    rt.panelChanged();
    return true;
  }

  // (A press on its own button is the button's: it closes it.)
  rt.listen(container, 'pointerdown', (e: PointerEvent) => {
    if (open && e.target !== open.host && !opener()?.contains(e.target as Node)) close();
  }, true);
  rt.listen(doc, 'pointerdown', (e: PointerEvent) => {
    if (open && container.nodeType !== 9 && e.target !== (container as ShadowRoot).host) close();
  }, true);

  return {
    show, close: () => close(),
    get shown() { return !!open; },
    /** Its box in the window's pixels (what Margin.app is told takes the pointer). */
    rect(): number[] | null {
      if (!open?.host.isConnected) return null;
      const r = open.panel.getBoundingClientRect();
      return [r.left, r.top, r.width, r.height].map((v) => Math.round(v * 2) / 2);
    },
    afterRender() { if (open) { if (there()) mark(); else close(); } },
    busy: () => !!open,
    destroy() { close(); },
  };
}
