// Margin's own bar over a quick window: its panel's page (docs/LINK-ROUTING.md "Margin's bar over the quick window";
// the panel: app/platforms/macos/shell/QuickBar.swift). The bar itself is app/shared/ui/quick-bar.ts; this is its line
// to the app:
// - asked of the app (webkit.messageHandlers.margin, a promise of the reply): `hello` (the theme's package, its
//   settings, Margin's profiles' names), and said: `ready`, `perform` (the bar's buttons, `quickBar.*`), `size` (the
//   room it needs: its menu open), `keys` (its menu's field wants them, or lets go), `buttons` (where its buttons are,
//   and whether one is its field, 1, or one of its window's own, 2: a press anywhere else drags the window, one on the
//   field once it moves; the window's own act without it coming in front), `log`;
// - told by the app (`marginQuickBar.receive(json)`): `quickBar` (the core's bar; null: gone), `quickBarRoom` (the
//   toolbar's height it covers and the window's corner radius), `quickBarFocus` (its window has the keys or not),
//   `quickBarHover` (the pointer's place on it; none: it left), `quickBarDragged` (the press on it is a drag of the window),
//   `pressOutside` (its menu closes).
import { createQuickBar, type ProfileNames, type QuickBar } from '../ui/quick-bar.ts';
import { loadTheme } from '../ui/theme-loader.ts';
import { ownMenusOnly } from '../ui/own-menus.ts';

ownMenusOnly(document);

const bridge = (globalThis as any).webkit?.messageHandlers?.margin;
const post = (op: string, body: Record<string, unknown> = {}): Promise<any> => {
  try { return Promise.resolve(bridge?.postMessage({ op, ...body })); } catch { return Promise.resolve(null); }
};
const log = (text: string) => { void post('log', { text: text.slice(0, 300) }); };

// Arcadia, bundled beside the page (dist/app/arcadia.js), when the app gives no package.
function fallbackPackage(): Promise<any> {
  return new Promise((resolve) => {
    const read = () => (Object.hasOwn(globalThis, 'marginFallbackTheme') ? (globalThis as any).marginFallbackTheme : null);
    if (read()) return resolve(read());
    const el = document.createElement('script');
    el.src = 'arcadia.js';
    el.onload = () => resolve(read());
    el.onerror = () => resolve(null);
    document.head.append(el);
  });
}

type Bar = ReturnType<typeof createQuickBar>;
let bar: Bar | null = null;
let waiting: string[] = [];
let lastButtons = '';

// Where its buttons are, said when it changes (the app drags the window from anywhere else on the bar).
function sayButtons() {
  const field = bar?.view.actionElements('quickBar.copy') ?? [];
  const own = ['close', 'minimize', 'zoom'].flatMap((name) => bar?.view.actionElements(`quickBar.${name}`) ?? []);
  const rects = [...document.querySelectorAll('m-quick-bar :is(button, [role="menu"])')].map((b) => {
    const r = b.getBoundingClientRect();
    return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height), field.includes(b) ? 1 : own.includes(b) ? 2 : 0];
  }).filter((r) => r[2] > 0 && r[3] > 0);
  const text = JSON.stringify(rects);
  if (text === lastButtons) return;
  lastButtons = text;
  void post('buttons', { rects });
}

function receive(json: string) {
  if (!bar) { waiting.push(json); return; }
  let msg: any;
  try { msg = JSON.parse(json); } catch { return; }
  switch (msg?.type) {
    case 'quickBarHighlights': bar.instantHighlights(msg.instant === true); return;
    case 'quickBar': bar.show(msg.bar && typeof msg.bar === 'object' ? msg.bar as QuickBar : null); break;
    case 'quickBarRoom': {
      if (typeof msg.radius === 'number' && Number.isFinite(msg.radius)) document.documentElement.style.setProperty('--qb-radius', `${Math.max(0, Math.min(40, msg.radius))}px`);
      bar.height(msg.height);
      break;
    }
    case 'quickBarFocus': bar.focus(msg.on === true); break;
    case 'quickBarHover': bar.hoverAt(msg.x, msg.y); return;
    case 'quickBarDragged': bar.dragged(); return;
    case 'pressOutside': bar.pressOutside(); break;
    default: return;
  }
  requestAnimationFrame(sayButtons);
}
(globalThis as any).marginQuickBar = { receive };

void (async () => {
  const hello = await post('hello');
  let said: any = null;
  try { said = typeof hello === 'string' ? JSON.parse(hello) : hello; } catch {}
  let theme: { template: DocumentFragment, sheets: CSSStyleSheet[] } | null = null;
  const pkg = said?.theme && typeof said.theme === 'object' ? said.theme : await fallbackPackage();
  if (pkg) {
    const loaded = await loadTheme(pkg, { document, clean: pkg === said?.theme ? said?.clean ?? null : null, settings: said?.themeSettings ?? null }).catch(() => null);
    if (loaded && (loaded as any).ok) theme = { template: (loaded as any).template, sheets: [(loaded as any).sheet, (loaded as any).settingsSheet] };
    else log(`its theme couldn't be drawn: Margin's own look`);
  }
  bar = createQuickBar({
    doc: document,
    theme,
    perform: (name, arg) => { void post('perform', { name, arg: arg ?? {} }); },
    resize: (height) => { void post('size', { height }); requestAnimationFrame(sayButtons); },
    keys: (on) => { void post('keys', { on }); },
    pictureUrl: (id) => (/^[0-9a-f]{64}$/.test(id) ? `margin-app://app/background/${id}` : null),
  });
  bar.instantHighlights(said?.instantHighlights === true);
  bar.names((said?.profiles ?? null) as ProfileNames);
  const early = waiting;
  waiting = [];
  for (const json of early) receive(json);
  void post('ready');
})();
