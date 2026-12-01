//! Margin's window and the windows it hosts (docs/HOSTED-WINDOWS-CHROMIUM.md §4.1, §4.2), the OS-neutral half:
//!
//! - `region`: the part of Margin's window that takes the pointer. The page draws nothing in a hole (its pixels are
//!   transparent, so DWM shows the hosted window under it), but transparent pixels still hit Margin's window: each hole
//!   is cut from its window region (`SetWindowRgn`), so a click there reaches the hosted window natively. A square of the
//!   corner's radius at each of a hole's corners stays Margin's, so the theme's anti-aliased rounded corner is never
//!   clipped (a click in those few pixels is Margin's).
//! - `chrome_hit`: what a point of Margin's window is to Windows (`WM_NCHITTEST`): the theme's drag regions are the title
//!   bar, its window controls the minimize, maximize and close buttons (Windows 11's snap layouts come with the maximize
//!   button), the window's edges resize it unless it's maximized or full screen.
//!
//! Client pixels throughout (Win32's RECT: right and bottom exclusive). Pure, tested on any OS.

use crate::screens::PxRect;

/// `a` less `b`: at most four rectangles, none overlapping, none empty.
fn subtract(a: &PxRect, b: &PxRect) -> Vec<PxRect> {
    let (l, t, r, btm) = (a.left.max(b.left), a.top.max(b.top), a.right.min(b.right), a.bottom.min(b.bottom));
    if l >= r || t >= btm {
        return vec![*a];
    }
    let mut out = Vec::with_capacity(4);
    if a.top < t {
        out.push(PxRect::new(a.left, a.top, a.right, t));
    }
    if btm < a.bottom {
        out.push(PxRect::new(a.left, btm, a.right, a.bottom));
    }
    if a.left < l {
        out.push(PxRect::new(a.left, t, l, btm));
    }
    if r < a.right {
        out.push(PxRect::new(r, t, a.right, btm));
    }
    out
}

/// The window's region: its whole client area (`width` × `height`) less each hole, each hole's corners (`radius`
/// pixels square, clamped to half its sides) kept. Disjoint rectangles, top to bottom. With no hole: the whole window
/// (the caller then sets no region at all).
pub fn region(width: i32, height: i32, holes: &[PxRect], radius: i32) -> Vec<PxRect> {
    let mut parts = vec![PxRect::new(0, 0, width.max(0), height.max(0))];
    for h in holes {
        if h.width() <= 0 || h.height() <= 0 {
            continue;
        }
        let r = radius.clamp(0, (h.width() / 2).min(h.height() / 2));
        // The hole less its corners: a band across its middle rows and a band down its middle columns.
        let across = PxRect::new(h.left, h.top + r, h.right, h.bottom - r);
        let down = PxRect::new(h.left + r, h.top, h.right - r, h.bottom);
        for cut in [across, down] {
            if cut.width() <= 0 || cut.height() <= 0 {
                continue;
            }
            parts = parts.iter().flat_map(|p| subtract(p, &cut)).collect();
        }
    }
    parts.retain(|p| p.width() > 0 && p.height() > 0);
    parts.sort_by_key(|p| (p.top, p.left));
    parts
}

/// The region as `SetWindowRgn` takes it, in the window's own coordinates (from its window rect's top left), for a
/// window whose window rect and client rect on the screen are `window` and `client`, the holes in client pixels:
/// maximized, Windows lets the window overhang the monitor and the client starts inside it.
pub fn window_region(window: PxRect, client: PxRect, pieces: &[(PxRect, [i32; 4])]) -> Vec<PxRect> {
    let (dx, dy) = (client.left - window.left, client.top - window.top);
    let moved: Vec<(PxRect, [i32; 4])> =
        pieces.iter().map(|(h, r)| (PxRect::new(h.left + dx, h.top + dy, h.right + dx, h.bottom + dy), *r)).collect();
    region_of(window.width(), window.height(), &moved)
}

/// `window_region` with what the theme draws over the holes (`fills`, client pixels: margin-core's catch region's hits)
/// Margin's again, each cut to the window. Disjoint rectangles, top to bottom.
pub fn window_region_with(
    window: PxRect,
    client: PxRect,
    pieces: &[(PxRect, [i32; 4])],
    fills: &[PxRect],
) -> Vec<PxRect> {
    let mut parts = window_region(window, client, pieces);
    let (dx, dy) = (client.left - window.left, client.top - window.top);
    let (w, h) = (window.width(), window.height());
    for f in fills {
        let f = PxRect::new((f.left + dx).max(0), (f.top + dy).max(0), (f.right + dx).min(w), (f.bottom + dy).min(h));
        if f.width() <= 0 || f.height() <= 0 {
            continue;
        }
        parts = parts.iter().flat_map(|p| subtract(p, &f)).collect();
        parts.push(f);
    }
    parts.retain(|p| p.width() > 0 && p.height() > 0);
    parts.sort_by_key(|p| (p.top, p.left));
    parts
}

/// The window's region from holes that each have their own corners (margin-core's `GroundHole`s: a hole cut by its
/// window's caption buttons is pieces, rounded only on the outside): the whole window (`width` × `height`) less each
/// piece, each piece's rounded corners (squares of their radius) kept as Margin's. Disjoint rectangles, top to bottom.
pub fn region_of(width: i32, height: i32, pieces: &[(PxRect, [i32; 4])]) -> Vec<PxRect> {
    let mut parts = vec![PxRect::new(0, 0, width.max(0), height.max(0))];
    for (h, radii) in pieces {
        if h.width() <= 0 || h.height() <= 0 {
            continue;
        }
        // The piece less its rounded corners (top-left, top-right, bottom-right, bottom-left), each clamped to half
        // its sides: what's cut from the window.
        let half = (h.width() / 2).min(h.height() / 2);
        let [tl, tr, br, bl] = radii.map(|r| r.clamp(0, half));
        let corners = [
            PxRect::new(h.left, h.top, h.left + tl, h.top + tl),
            PxRect::new(h.right - tr, h.top, h.right, h.top + tr),
            PxRect::new(h.right - br, h.bottom - br, h.right, h.bottom),
            PxRect::new(h.left, h.bottom - bl, h.left + bl, h.bottom),
        ];
        let mut cuts = vec![*h];
        for c in corners.iter().filter(|c| c.width() > 0 && c.height() > 0) {
            cuts = cuts.iter().flat_map(|p| subtract(p, c)).collect();
        }
        for cut in cuts.iter().filter(|c| c.width() > 0 && c.height() > 0) {
            parts = parts.iter().flat_map(|p| subtract(p, cut)).collect();
        }
    }
    parts.retain(|p| p.width() > 0 && p.height() > 0);
    parts.sort_by_key(|p| (p.top, p.left));
    parts
}

/// What Margin's web view is told of a pointer event its own handling (the client's moves and presses, overlay.rs
/// `mouse`) doesn't cover: a move over the window's frame, or a leave of its client area or of its frame.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum FrameMouse {
    /// A move to this point (client pixels): the page hears the pointer over the whole window.
    Move { x: i32, y: i32 },
    /// The pointer left the page.
    Leave,
    /// Another window over the theme's window controls (Windows 11's snap layouts' flyout over the maximize control):
    /// a move to this point for now, the pointer looked at again soon.
    Watch { x: i32, y: i32 },
}

/// A frame's move (`leave` false), or a leave of the client or the frame (`leave` true), with the pointer now at `at`
/// (client pixels) and `on_window`: whether the window under it is Margin's (its frame or its client, not a hole).
pub fn frame_mouse(leave: bool, at: (i32, i32), on_window: bool) -> FrameMouse {
    frame_mouse_over(leave, at, on_window, None)
}

/// The same with the theme's window controls (client pixels; None: none drawn).
pub fn frame_mouse_over(_leave: bool, at: (i32, i32), on_window: bool, controls: Option<PxRect>) -> FrameMouse {
    let (x, y) = at;
    // (A leave into the frame or the client is no leave: the page keeps the pointer, as WebView2 has it over the
    // whole window; so a move there, which also keeps peek's sidebar out and lights what's under it.)
    if on_window {
        return FrameMouse::Move { x, y };
    }
    // (Another window over the controls themselves: the snap layouts' flyout, whose pointer Margin never hears, its
    // sidebar kept out until the pointer is off both.)
    match controls {
        Some(c) if x >= c.left && x < c.right && y >= c.top && y < c.bottom => FrameMouse::Watch { x, y },
        _ => FrameMouse::Leave,
    }
}

/// Whether a point is in the region.
pub fn contains(parts: &[PxRect], x: i32, y: i32) -> bool {
    parts.iter().any(|p| x >= p.left && x < p.right && y >= p.top && y < p.bottom)
}

/// What a point of Margin's window is, as `WM_NCHITTEST` answers it.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Hit {
    Client,
    Caption,
    Minimize,
    Maximize,
    Close,
    Left,
    Right,
    Top,
    Bottom,
    TopLeft,
    TopRight,
    BottomLeft,
    BottomRight,
}

/// What a press on the theme's window controls does (`WM_SYSCOMMAND`'s): Windows runs none of them itself for a
/// window whose client is the whole window, so Margin's window does.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ButtonCommand {
    Minimize,
    Maximize,
    Restore,
    Close,
}

/// A press (`down`) and its release (`up`) on Margin's window: the command when both are on the same control, as a
/// button does (let go elsewhere: nothing). Maximize while maximized restores.
pub fn button_command(down: Hit, up: Hit, maximized: bool) -> Option<ButtonCommand> {
    if down != up {
        return None;
    }
    match down {
        Hit::Minimize => Some(ButtonCommand::Minimize),
        Hit::Maximize if maximized => Some(ButtonCommand::Restore),
        Hit::Maximize => Some(ButtonCommand::Maximize),
        Hit::Close => Some(ButtonCommand::Close),
        _ => None,
    }
}

/// After a press on Margin's window while the keyboard stays with what it hosts (margin-core's `page::press::keys_stay`,
/// `stay_with` the shown host's window then): the window to give the keyboard back to, when the press moved it. A press
/// on another thread's window moves the foreground even when that window answers `MA_NOACTIVATE`: none is left in front.
pub fn hand_back(stay_with: Option<isize>, foreground: isize) -> Option<isize> {
    stay_with.filter(|host| *host != foreground)
}

/// Where the theme draws the window's controls and its drag regions (the page's `chrome` op, ui/host-app.ts
/// `chromeRects`), in client pixels.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Chrome {
    /// The theme's window controls (`<m-window-controls>`): split in three, minimize, maximize and close, Windows'
    /// order left to right.
    pub controls: Option<PxRect>,
    /// The theme's drag regions (`<m-drag-region>`): the title bar.
    pub drags: Vec<PxRect>,
}

impl Chrome {
    /// From the page's `chrome` op: `controls` [x, y, w, h] or null, `drags` a list of them, CSS pixels, times the
    /// window's scale. At most 32 drag regions (as the page sends); anything not a finite rect is left out.
    pub fn from_op(body: &serde_json::Value, scale: f64) -> Chrome {
        let rect = |v: &serde_json::Value| -> Option<PxRect> {
            let a = v.as_array()?;
            if a.len() != 4 {
                return None;
            }
            let n: Vec<f64> = a.iter().filter_map(|x| x.as_f64()).filter(|x| x.is_finite()).collect();
            if n.len() != 4 || n[2] <= 0.0 || n[3] <= 0.0 || !(scale.is_finite() && scale > 0.0) {
                return None;
            }
            let px = |v: f64| (v * scale).round() as i32;
            Some(PxRect::new(px(n[0]), px(n[1]), px(n[0] + n[2]), px(n[1] + n[3])))
        };
        Chrome {
            controls: body.get("controls").and_then(rect),
            drags: body
                .get("drags")
                .and_then(|d| d.as_array())
                .map(|list| list.iter().take(32).filter_map(rect).collect())
                .unwrap_or_default(),
        }
    }
}

/// `WM_NCHITTEST` as Margin's window answers it, from `chrome_hit`'s answer: the theme's window controls are the
/// window's client (Margin's window presses them itself, `control_at`), never Windows' buttons.
pub fn frame_hit(hit: Hit) -> Hit {
    if control_at(hit).is_some() { Hit::Client } else { hit }
}

/// The theme's window control a press or a release on the window's client is on (`chrome_hit`'s answer), if any.
pub fn control_at(hit: Hit) -> Option<Hit> {
    matches!(hit, Hit::Minimize | Hit::Maximize | Hit::Close).then_some(hit)
}

/// `WM_NCHITTEST` for a point (client pixels) of a window `width` × `height`: the resize edges first (within `border`
/// pixels, none while `sizable` is false: maximized or full screen), then the controls, then the drag regions; else
/// the page's.
pub fn chrome_hit(x: i32, y: i32, width: i32, height: i32, border: i32, sizable: bool, chrome: &Chrome) -> Hit {
    let inside = |r: &PxRect| x >= r.left && x < r.right && y >= r.top && y < r.bottom;
    if sizable && border > 0 {
        let (left, right, top, bottom) = (x < border, x >= width - border, y < border, y >= height - border);
        match (left, right, top, bottom) {
            (true, _, true, _) => return Hit::TopLeft,
            (_, true, true, _) => return Hit::TopRight,
            (true, _, _, true) => return Hit::BottomLeft,
            (_, true, _, true) => return Hit::BottomRight,
            (true, ..) => return Hit::Left,
            (_, true, ..) => return Hit::Right,
            (_, _, true, _) => return Hit::Top,
            (.., true) => return Hit::Bottom,
            _ => {}
        }
    }
    if let Some(c) = chrome.controls.filter(|c| inside(c)) {
        let third = (c.width() / 3).max(1);
        return match (x - c.left) / third {
            0 => Hit::Minimize,
            1 => Hit::Maximize,
            _ => Hit::Close,
        };
    }
    if chrome.drags.iter().any(inside) {
        return Hit::Caption;
    }
    Hit::Client
}

/// Where the page's `<m-page>` is (and each `<m-pane>` of a split), from its `layout` op (ui/host.ts `Geometry`: the
/// page's insets from the container, its corner radius, the panes' boxes in the container), in client pixels at
/// `scale`. These are the rects the windows Margin hosts go to (plus the window's client origin on the screen) and the
/// holes cut from Margin's window.
#[derive(Clone, Debug, PartialEq)]
pub struct PageLayout {
    pub page: PxRect,
    pub radius: i32,
    /// A split's panes by item, in its order (empty: no split).
    pub panes: Vec<(String, PxRect)>,
}

impl PageLayout {
    /// The holes: each pane, or the page area when there's no split.
    pub fn holes(&self) -> Vec<PxRect> {
        if self.panes.is_empty() { vec![self.page] } else { self.panes.iter().map(|p| p.1).collect() }
    }
}

/// The page's `layout` op read as untrusted (`{ geometry }`): None if it isn't one, or the page area is empty.
pub fn page_layout(body: &serde_json::Value, scale: f64) -> Option<PageLayout> {
    let g = body.get("geometry")?;
    if !(scale.is_finite() && scale > 0.0) {
        return None;
    }
    let num = |v: Option<&serde_json::Value>| v.and_then(|x| x.as_f64()).filter(|x| x.is_finite());
    let px = |v: f64| (v * scale).round() as i32;
    let insets = g.get("insets")?;
    let container = g.get("container")?;
    let (w, h) = (num(container.get("width"))?, num(container.get("height"))?);
    let (l, t, r, b) =
        (num(insets.get("left"))?, num(insets.get("top"))?, num(insets.get("right"))?, num(insets.get("bottom"))?);
    let page = PxRect::new(px(l), px(t), px(w - r), px(h - b));
    if page.width() <= 0 || page.height() <= 0 {
        return None;
    }
    let panes = g
        .get("panes")
        .and_then(|p| p.as_array())
        .map(|list| {
            list.iter()
                .take(4)
                .filter_map(|p| {
                    let id = p.get("id")?.as_str()?.chars().take(256).collect::<String>();
                    let a = p.get("rect")?.as_array()?;
                    let n: Vec<f64> = a.iter().filter_map(|x| x.as_f64()).filter(|x| x.is_finite()).collect();
                    (n.len() == 4 && n[2] > 0.0 && n[3] > 0.0)
                        .then(|| (id, PxRect::new(px(n[0]), px(n[1]), px(n[0] + n[2]), px(n[1] + n[3]))))
                })
                .collect()
        })
        .unwrap_or_default();
    Some(PageLayout { page, radius: px(num(g.get("radius")).unwrap_or(0.0).clamp(0.0, 64.0)), panes })
}

/// Where Margin's window first opens: `width` × `height` points at its monitor's `scale`, no larger than the monitor's
/// work area, centred in it (physical pixels).
pub fn first_place(width: f64, height: f64, scale: f64, work: PxRect) -> PxRect {
    let s = |pt: f64| (pt * scale).round() as i32;
    let (w, h) = (s(width).min(work.width()), s(height).min(work.height()));
    let (left, top) = (work.left + (work.width() - w) / 2, work.top + (work.height() - h) / 2);
    PxRect::new(left, top, left + w, top + h)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_press_while_the_keys_stay_gives_them_back_to_the_host_when_it_lost_them() {
        // Seen on Windows 11: a press on Margin's window left no foreground window at all (0).
        assert_eq!(hand_back(Some(0x1700e2), 0), Some(0x1700e2));
        assert_eq!(hand_back(Some(0x1700e2), 0x2905f8), Some(0x1700e2), "Margin's own window in front");
        assert_eq!(hand_back(Some(0x1700e2), 0x1700e2), None, "the host has them still");
        assert_eq!(hand_back(None, 0), None, "keys not staying (a field of Margin's wants them, nothing hosted)");
    }

    #[test]
    fn the_themes_window_controls_act_on_a_press_and_release_on_the_same_one() {
        use ButtonCommand::*;
        assert_eq!(button_command(Hit::Minimize, Hit::Minimize, false), Some(Minimize));
        assert_eq!(button_command(Hit::Maximize, Hit::Maximize, false), Some(Maximize));
        assert_eq!(button_command(Hit::Maximize, Hit::Maximize, true), Some(Restore));
        assert_eq!(button_command(Hit::Close, Hit::Close, true), Some(Close));
        assert_eq!(button_command(Hit::Close, Hit::Maximize, false), None, "let go on another control");
        assert_eq!(button_command(Hit::Minimize, Hit::Caption, false), None, "dragged off it");
        assert_eq!(button_command(Hit::Caption, Hit::Caption, false), None, "not a control");
    }

    #[test]
    fn the_region_from_pieces_with_their_own_corners() {
        let hole = PxRect::new(840, 144, 3810, 1986);
        // One piece rounded all round: today's region.
        let one = region_of(3840, 2016, &[(hole, [30; 4])]);
        assert!((0..2016).step_by(7).all(|y| {
            (0..3840).step_by(7).all(|x| contains(&one, x, y) == contains(&region(3840, 2016, &[hole], 30), x, y))
        }));
        // A hole less its buttons at the top right (the core's pieces): the notch Margin's, the pieces the window's,
        // only the outside corners kept.
        let left = PxRect::new(840, 144, 3394, 1986);
        let below = PxRect::new(3394, 228, 3810, 1986);
        let parts = region_of(3840, 2016, &[(left, [30, 30, 0, 30]), (below, [0, 30, 30, 0])]);
        assert!(contains(&parts, 3500, 180), "the notch: Margin's");
        assert!(!contains(&parts, 2000, 1000) && !contains(&parts, 3500, 1000), "both pieces: the window's");
        assert!(contains(&parts, 842, 146), "the card's top-left corner: Margin's");
        assert!(contains(&parts, 3392, 146), "the notch's convex corner (rounded): Margin's");
        assert!(!contains(&parts, 3392, 1984), "where the pieces meet at the bottom (square): the window's");
        assert!(!contains(&parts, 3396, 230), "the notch's inner corner (square): the window's");
        assert!(contains(&parts, 100, 100) && contains(&parts, 3839, 2015), "outside the hole: Margin's");
    }

    #[test]
    fn the_region_is_in_the_windows_own_coordinates_also_when_maximized() {
        let hole = PxRect::new(840, 144, 3810, 1986);
        // Windowed: the client is the whole window, both the same.
        let at = PxRect::new(270, 0, 3570, 2016);
        assert_eq!(window_region(at, at, &[(hole, [30; 4])]), region_of(3300, 2016, &[(hole, [30; 4])]));
        // Maximized on a 3840 × 2016 work area at 300 %: the window overhangs it by 18 px each side.
        let window = PxRect::new(-18, -18, 3858, 2034);
        let client = PxRect::new(0, 0, 3840, 2016);
        let parts = window_region(window, client, &[(hole, [30; 4])]);
        assert_eq!(parts, region_of(3876, 2052, &[(PxRect::new(858, 162, 3828, 2004), [30; 4])]));
        assert!(contains(&parts, 3875, 1000), "the window's right edge, past the hole: Margin's");
        assert!(!contains(&parts, 2000, 1000), "the page area: the hole");
        assert!(contains(&parts, 845, 1000), "the sidebar's edge, left of the hole: Margin's");
    }

    #[test]
    fn what_the_theme_draws_over_a_hole_is_margins_again() {
        // Maximized as above: the sidebar slid out over the hole (client pixels) filled again, where the client is.
        let (window, client) = (PxRect::new(-18, -18, 3858, 2034), PxRect::new(0, 0, 3840, 2016));
        let hole = PxRect::new(30, 30, 3810, 1986);
        let sidebar = PxRect::new(0, 0, 840, 2016);
        let parts = window_region_with(window, client, &[(hole, [30; 4])], &[sidebar]);
        assert!(contains(&parts, 18 + 400, 18 + 1000), "over the sidebar: Margin's");
        assert!(!contains(&parts, 18 + 2000, 18 + 1000), "the hole beside it: the window's");
        assert!(contains(&parts, 18 + 839, 18 + 1985) && !contains(&parts, 18 + 840, 18 + 1000));
        assert_eq!(
            window_region_with(window, client, &[(hole, [30; 4])], &[]),
            window_region(window, client, &[(hole, [30; 4])])
        );
        let past = window_region_with(window, client, &[(hole, [30; 4])], &[PxRect::new(-500, -500, 10, 10)]);
        assert!(past.iter().all(|p| p.left >= 0 && p.top >= 0), "a fill past the window cut to it: {past:?}");
    }

    #[test]
    fn the_page_hears_the_pointer_over_the_whole_window_and_its_leaving_only_once_off_it() {
        assert_eq!(frame_mouse(false, (6, 700), true), FrameMouse::Move { x: 6, y: 700 }, "the resize edge");
        assert_eq!(frame_mouse(false, (102, 64), true), FrameMouse::Move { x: 102, y: 64 }, "the window controls");
        // (From the sidebar onto its window controls: the client's leave, the pointer still over Margin's window.)
        assert_eq!(frame_mouse(true, (102, 64), true), FrameMouse::Move { x: 102, y: 64 });
        // (From the frame into the client: its moves follow, the page keeps the pointer.)
        assert_eq!(frame_mouse(true, (40, 700), true), FrameMouse::Move { x: 40, y: 700 });
        // (Into a hole, or off the window: gone.)
        assert_eq!(frame_mouse(true, (900, 700), false), FrameMouse::Leave);
        assert_eq!(frame_mouse(true, (-5, 700), false), FrameMouse::Leave);
        // (A frame's move read with another window there already: nothing to say but that it left.)
        assert_eq!(frame_mouse(false, (900, 700), false), FrameMouse::Leave);
    }

    #[test]
    fn windows_snap_layouts_flyout_over_the_maximize_control_isnt_a_leave_until_the_pointer_is_off_both() {
        // Seen at 200 %: resting on the theme's maximize control, Windows 11 opens its snap layouts' flyout
        // (`Xaml_WindowedPopupClass`, explorer's) over the control's bottom; the pointer then is over that window.
        let controls = Some(PxRect::new(40, 48, 164, 80));
        assert_eq!(
            frame_mouse_over(true, (102, 64), false, controls),
            FrameMouse::Watch { x: 102, y: 64 },
            "over another window, still on the controls: kept, looked at again"
        );
        assert_eq!(frame_mouse_over(true, (102, 300), false, controls), FrameMouse::Leave, "off them: gone");
        assert_eq!(frame_mouse_over(true, (102, 64), true, controls), FrameMouse::Move { x: 102, y: 64 });
        assert_eq!(frame_mouse_over(true, (102, 64), false, None), FrameMouse::Leave, "no controls drawn");
    }

    #[test]
    fn margins_window_opens_its_size_in_points_on_its_monitor_centred_in_the_work_area() {
        let work = PxRect::new(0, 0, 3840, 2088);
        assert_eq!(first_place(1000.0, 600.0, 3.0, work), PxRect::new(420, 144, 3420, 1944), "300 %: three times");
        assert_eq!(first_place(1400.0, 900.0, 3.0, work), work, "larger than the work area: the work area");
        assert_eq!(
            first_place(1400.0, 900.0, 1.5, PxRect::new(-1920, 0, 0, 1040)),
            PxRect::new(-1920, 0, 0, 1040),
            "a monitor left of the primary"
        );
        assert_eq!(first_place(1000.0, 600.0, 1.25, PxRect::new(0, 0, 1920, 1032)), PxRect::new(335, 141, 1585, 891));
    }

    #[test]
    fn the_pages_layout_in_client_pixels() {
        let body = serde_json::json!({ "geometry": {
            "insets": { "left": 260, "top": 40, "right": 8, "bottom": 8 }, "radius": 10, "radii": [],
            "outer": { "left": 0, "top": 0, "right": 0, "bottom": 0, "radius": 0 },
            "container": { "width": 1280, "height": 800 },
        } });
        let l = page_layout(&body, 1.5).unwrap_or_else(|| panic!("a layout"));
        assert_eq!(l.page, PxRect::new(390, 60, 1908, 1188));
        assert_eq!(l.radius, 15);
        assert_eq!(l.holes(), vec![l.page]);
        let split = serde_json::json!({ "geometry": {
            "insets": { "left": 260, "top": 40, "right": 8, "bottom": 8 }, "radius": 10,
            "container": { "width": 1280, "height": 800 },
            "panes": [{ "id": "t-a", "rect": [260, 40, 500, 752] }, { "id": "t-b", "rect": [766, 40, 506, 752] }, { "id": "x", "rect": [0, 0, -1, 4] }],
        } });
        let s = page_layout(&split, 1.0).unwrap_or_else(|| panic!("a split"));
        assert_eq!(
            s.panes,
            vec![("t-a".into(), PxRect::new(260, 40, 760, 792)), ("t-b".into(), PxRect::new(766, 40, 1272, 792))]
        );
        assert_eq!(s.holes().len(), 2);
        assert_eq!(page_layout(&serde_json::json!({ "geometry": { "insets": {}, "container": {} } }), 1.0), None);
        assert_eq!(page_layout(&serde_json::json!({}), 1.0), None);
        assert_eq!(page_layout(&body, 0.0), None);
    }

    fn area(parts: &[PxRect]) -> i64 {
        parts.iter().map(|p| p.width() as i64 * p.height() as i64).sum()
    }
    fn disjoint(parts: &[PxRect]) -> bool {
        for (i, a) in parts.iter().enumerate() {
            for b in &parts[i + 1..] {
                if a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom {
                    return false;
                }
            }
        }
        true
    }

    #[test]
    fn no_hole_is_the_whole_window() {
        assert_eq!(region(1200, 800, &[], 10), vec![PxRect::new(0, 0, 1200, 800)]);
    }

    #[test]
    fn a_hole_passes_the_pointer_through_but_its_corners_stay_margins() {
        let hole = PxRect::new(260, 40, 1190, 790);
        let parts = region(1200, 800, &[hole], 12);
        assert!(disjoint(&parts), "{parts:?}");
        // The area: the window less the hole, plus its four corner squares.
        assert_eq!(area(&parts), 1200 * 800 - (930 * 750) + 4 * 12 * 12);
        assert!(contains(&parts, 10, 10), "the sidebar");
        assert!(!contains(&parts, 700, 400), "the page area's middle");
        assert!(!contains(&parts, 260, 400), "its left edge, away from a corner");
        assert!(!contains(&parts, 700, 40), "its top edge, away from a corner");
        assert!(contains(&parts, 260, 40), "its top-left corner: the theme's rounded corner");
        assert!(contains(&parts, 1189, 789), "its bottom-right corner");
        assert!(!contains(&parts, 272, 52), "just past the corner square");
        assert!(contains(&parts, 1195, 400), "the frame to its right");
    }

    #[test]
    fn several_holes_and_a_radius_larger_than_a_hole() {
        let a = PxRect::new(100, 100, 500, 700);
        let b = PxRect::new(510, 100, 900, 700);
        let parts = region(1000, 800, &[a, b], 8);
        assert!(disjoint(&parts));
        assert!(!contains(&parts, 300, 400) && !contains(&parts, 700, 400));
        assert!(contains(&parts, 505, 400), "the gap between two panes is Margin's (the divider)");
        let tiny = PxRect::new(10, 10, 16, 20);
        let small = region(100, 100, &[tiny], 50);
        assert_eq!(area(&small), 100 * 100 - 6 * 10 + 4 * 3 * 3, "the radius held to half the hole's short side");
        let empty = region(100, 100, &[PxRect::new(5, 5, 5, 50)], 4);
        assert_eq!(empty, vec![PxRect::new(0, 0, 100, 100)], "an empty hole cuts nothing");
    }

    #[test]
    fn a_hole_past_the_window_cuts_only_what_is_in_it() {
        let parts = region(800, 600, &[PxRect::new(400, -50, 900, 300)], 0);
        assert!(disjoint(&parts));
        assert_eq!(area(&parts), 800 * 600 - 400 * 300);
    }

    #[test]
    fn the_frame_answers_windows_hit_test() {
        let chrome =
            Chrome { controls: Some(PxRect::new(1080, 0, 1200, 40)), drags: vec![PxRect::new(0, 0, 1080, 40)] };
        let hit = |x, y| chrome_hit(x, y, 1200, 800, 8, true, &chrome);
        assert_eq!(hit(2, 2), Hit::TopLeft);
        assert_eq!(hit(1199, 799), Hit::BottomRight);
        assert_eq!(hit(2, 400), Hit::Left);
        assert_eq!(hit(600, 2), Hit::Top);
        assert_eq!(hit(600, 20), Hit::Caption);
        assert_eq!(hit(1090, 20), Hit::Minimize);
        assert_eq!(hit(1130, 20), Hit::Maximize);
        assert_eq!(hit(1170, 20), Hit::Close);
        assert_eq!(hit(600, 400), Hit::Client);
        // Maximized or full screen: no resize edges.
        assert_eq!(chrome_hit(2, 2, 1200, 800, 8, false, &chrome), Hit::Caption);
        assert_eq!(chrome_hit(2, 400, 1200, 800, 8, false, &chrome), Hit::Client);
    }

    #[test]
    fn the_window_controls_are_the_windows_client_pressed_by_margin_so_no_snap_layouts_flyout_covers_them() {
        // Seen at 200 %: a rest on the maximize control (Windows' HTMAXBUTTON) opened Windows 11's snap layouts' flyout
        // at the bottom of Windows' own caption band, over the controls' lower part; a press there reached the flyout.
        let chrome =
            Chrome { controls: Some(PxRect::new(40, 48, 164, 80)), drags: vec![PxRect::new(238, 32, 320, 96)] };
        let at = |x, y| chrome_hit(x, y, 2200, 1360, 16, true, &chrome);
        assert_eq!(frame_hit(at(102, 64)), Hit::Client, "the controls: the window's client, the page's own :hover");
        assert_eq!((frame_hit(at(60, 64)), frame_hit(at(150, 64))), (Hit::Client, Hit::Client));
        assert_eq!(frame_hit(at(250, 64)), Hit::Caption, "the drag region: the title bar");
        assert_eq!(frame_hit(at(4, 700)), Hit::Left, "the resize edge");
        assert_eq!(frame_hit(at(600, 700)), Hit::Client);
        // (A press on the client: on a control, Margin's window's own, as a button: `button_command`.)
        assert_eq!(control_at(at(60, 64)), Some(Hit::Minimize));
        assert_eq!(control_at(at(102, 64)), Some(Hit::Maximize));
        assert_eq!(control_at(at(150, 64)), Some(Hit::Close));
        assert_eq!((control_at(at(250, 64)), control_at(at(600, 700)), control_at(at(4, 700))), (None, None, None));
    }

    #[test]
    fn the_pages_chrome_op_read_as_untrusted() {
        let body = serde_json::json!({ "controls": [540, 0, 60, 20], "drags": [[0, 0, 540, 20], [1, 2], "x", [0, 0, -1, 5], [0, 0, null, 5]] });
        let c = Chrome::from_op(&body, 2.0);
        assert_eq!(c.controls, Some(PxRect::new(1080, 0, 1200, 40)));
        assert_eq!(c.drags, vec![PxRect::new(0, 0, 1080, 40)]);
        assert_eq!(Chrome::from_op(&serde_json::json!({ "controls": null }), 1.0), Chrome::default());
        assert_eq!(Chrome::from_op(&body, f64::NAN), Chrome::default());
    }
}
