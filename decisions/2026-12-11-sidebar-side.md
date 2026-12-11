# The sidebar on the left or the right (`feat/sidebar-side`, 2026-12-11)

Tirth (2026-12-11): an option for the sidebar on the right, the left by default, that "would change everything on
right", properly, with nothing broken.

**What assumed the left:** below the themes, almost nothing. Margin.app places pages by `<m-page>`'s box on all four
sides, and the hover-reveal edges, holes, slides and switches all follow that. What did assume it:
- margin-core: `layout::fit` (a window too wide for the page put under the sidebar, on its left) and `front::sidebar`
  (the sidebar as the area left of the page);
- the runtime: the resize drag's sign (from the theme's `layout.reveal`), and the other theme's lights in
  background.ts `paintGround` (left of the card);
- the swipe's ends (Arc's): the Library before the first space, the pull past the last;
- every built-in theme's CSS: the sidebar, the card, the hidden sidebar's slide, the peek zone, the resize handle, the
  grounds' cut-outs, Arcadia's Library.

**Decided:**
- **A setting, `settings.sidebarSide`** (`left` or `right`, left by default), in Settings › Appearance › Sidebar
  position. It's app-wide: every theme draws the same side.
- **A theme says which sides it draws** in theme.json `layout.sides`. Its template is written for its `layout.reveal`
  side, and it draws the other with `window.side` bound on its root (the built-ins: `data-side`). A theme that draws
  one side keeps it, and the field is greyed out with a note while it's on screen. A theme is never asked for a side
  it doesn't draw (ui/sidebar-side.ts `sidebarSide`).
- **Margin turns the theme's edges round itself:** `m-peek="left"` means the sidebar's edge, reported to Margin.app
  as the right one on the right (peek.ts, overlay.ts `reportWant`). The resize handle's drag grows the sidebar toward
  the page either way.
- **The core reads the sidebar's side from the page's place**, not from the setting: `layout::sidebar_right` is true
  when more of the area is beside the page on its right than on its left. `fit` puts a too-wide window's extra under
  the sidebar on that side, and `front::sidebar` is the area on that side. Hidden (the frame alike on both sides),
  it's the left as before, where it makes no difference. One rule, the platforms unchanged.
- **Only the window's layout turns round:** rows, icons and words inside the sidebar read as on the left, and offset
  shadows (Neubrutalism's, Pixel's) keep their light. An icon that points at the sidebar (the toggle) is mirrored.
- **The swipe's ends swap on the right** (swipe.ts `libEnd`). The Library is past the last space and comes in from
  the right with the fingers, and the pull and Create a Space are past the first, the pull's light at the sidebar's
  left edge (Arcadia). The spaces' order, the keys and the swipe's direction between spaces are unchanged.
- **The window buttons (window mode) stay in the sidebar's top bar**, so they're at its top left on the right. The
  notices, toasts and the space editor move with the sidebar where they sat over it.

**Checked:**
- Each theme: new right-side tests in WebKit and Chromium. The page box is mirrored exactly (docked, hidden, peek,
  windowed, the launcher), the sidebar comes out at the right edge from a pointer there and not at the left, the resize
  drag saves the right width, and the grounds' cut-outs sit at the card (dots and lights sampled).
- The left side unchanged, compared before and after: screenshots, or element boxes and computed styles.
- Arcadia's Library from the right past the last space and the pull past the first, by trackpad events.
- The core's `fit` and `sidebar` for both sides; the field, the setting and the theme.json key in unit tests.
