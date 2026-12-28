// Margin.app's picture in picture panel's page (docs/PICTURE-IN-PICTURE.md; the panel: app/platforms/macos/shell/
// PipPanel.swift). The picture in picture itself is app/shared/ui/pip.ts; this is its line to the app:
// - asked of the app (webkit.messageHandlers.margin, a promise of the reply): `appearance` (the system's materials on,
//   before its style sheet is made: its glass), `hello` (each display's visible frame, and the place the last one rested
//   at: `place`; the theme's `look`, ui/own-tokens.ts), `themePackage` (that theme's, for its type), and said: `frame` (the
//   panel put at a box, every frame it moves), `shown` (the panel ordered in or out), `place` (where it rests now, kept by
//   the app for the next one), `perform` (the person's buttons, `pip.*`, for the core), `log`;
// - told by the app (`marginPip.receive(json)`): `pip` (what it is; null: gone), `pipFrame` (a frame), `pipScreens` (the
//   displays changed), `pipPinch` (the trackpad's magnify on it, as a scale since it began, `phase`, the fingers' place
//   on screen), `pipDrag` (a press on it, its moves and its release: the pointer on screen and on the panel),
//   `wheelPhase` (the trackpad's phases on it), `pipHover` (the pointer's place on it; none: it left), `pipLook` (the
//   theme's look, changed).
import { createPip, type PipFrame, type PipView } from '../ui/pip.ts';
import { lookFrom, type OwnLook } from '../ui/own-tokens.ts';
import { type Box, type Place, placeFrom, screensFrom } from '../ui/pip-motion.ts';
import { ownMenusOnly } from '../ui/own-menus.ts';

ownMenusOnly(document);

const bridge = (globalThis as any).webkit?.messageHandlers?.margin;
const post = (op: string, body: Record<string, unknown> = {}): Promise<any> => {
  try { return Promise.resolve(bridge?.postMessage({ op, ...body })); } catch { return Promise.resolve(null); }
};

const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

let screens: Box[] = [];
let place: Place | null = null;
const pip = createPip({
  doc: document,
  perform: (name, arg) => { void post('perform', { name, arg: arg ?? {} }); },
  screens: () => screens,
  moveTo: (b) => { void post('frame', { rect: [b.left, b.top, b.width, b.height] }); },
  shown: (on) => { void post('shown', { on }); },
  place: () => place,
  keep: (p) => { place = p; void post('place', { place: p }); },
});

// The theme's look, and its own type (its package's file of it: asked of the app once a theme).
const typed = new Set<string>();
function dress(look: OwnLook | null) {
  pip.look(look);
  const family = look?.font[0];
  if (!look || !family || typed.has(look.theme)) return;
  typed.add(look.theme);
  void post('themePackage', { id: look.theme }).then((text) => {
    const pkg = typeof text === 'string' ? JSON.parse(text) : null;
    const own = typeof pkg?.manifest === 'string' ? JSON.parse(pkg.manifest) : null; // (its theme.json, as text)
    for (const f of own?.fonts ?? []) {
      if (f.family !== family || !pkg.files?.[f.file]) continue;
      const bytes = Uint8Array.from(atob(pkg.files[f.file]), (c) => c.charCodeAt(0));
      document.fonts.add(new FontFace(family, bytes, { weight: f.weight, style: f.style, ...(f.unicodeRange ? { unicodeRange: f.unicodeRange } : {}) }));
    }
  }).catch(() => {});
}

(globalThis as any).marginPip = {
  receive(json: string) {
    let msg: any;
    try { msg = JSON.parse(json); } catch { return; }
    switch (msg?.type) {
      case 'pipFrame': return pip.frame(msg as PipFrame);
      case 'pip': return pip.show(msg.pip && typeof msg.pip === 'object' ? msg.pip as PipView : null);
      case 'pipLook': return dress(lookFrom(msg.look));
      case 'pipScreens': screens = screensFrom(msg.screens); return pip.screensChanged();
      case 'pipPinch': {
        const phase = msg.phase === 'began' || msg.phase === 'changed' || msg.phase === 'ended' ? msg.phase : null;
        const scale = num(msg.scale);
        if (!phase || scale == null) return;
        const x = num(msg.x), y = num(msg.y);
        return pip.pinch(phase, scale, x != null && y != null ? { x, y } : null);
      }
      case 'pipDrag': {
        const phase = msg.phase === 'began' || msg.phase === 'moved' || msg.phase === 'ended' ? msg.phase : null;
        const x = num(msg.x), y = num(msg.y), lx = num(msg.lx), ly = num(msg.ly);
        if (!phase || x == null || y == null) return;
        return pip.drag(phase, { x, y }, lx != null && ly != null ? { x: lx, y: ly } : null);
      }
      case 'wheelPhase': return pip.wheelPhase(msg.phase);
      case 'pipHover': return pip.hoverAt(msg.x, msg.y);
      default:
    }
  },
};

// The system's materials first (its glass is in the style sheet made at its first show), then the displays.
void (async () => {
  await post('appearance', { system: true });
  const hello = await post('hello');
  let said: any = null;
  try { said = typeof hello === 'string' ? JSON.parse(hello) : hello; } catch {}
  screens = screensFrom(said?.screens);
  place = placeFrom(said?.place);
  dress(lookFrom(said?.look));
  void post('ready');
})();
