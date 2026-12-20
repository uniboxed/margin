//! Where a hosted window goes (Host.swift `HostPlacement`, `HostLayout`; SlotEdges.swift): the page area of Margin's
//! window, the display's full-screen area it sits in, and the shapes a hosted window takes there: a full-screen
//! Space's edge reservation, a tile's rect in Margin's Space, a window held at its own minimum size. Top-left
//! coordinates in points, as the window server's bounds. Pure: the same placement always gives the same answer,
//! never read back from windows' bounds (2026-11-15: a plan read from bounds mid-transition counted a reservation
//! twice and grew at every step).

use serde::{Deserialize, Serialize};

use crate::geometry::Rect;

/// A size in points (a window's minimum, a tile's `SizeConstraints`).
#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Size {
    pub width: f64,
    pub height: f64,
}

impl Size {
    pub const fn new(width: f64, height: f64) -> Self {
        Self { width, height }
    }
}

/// Where a hosted window goes: `page`, the page area of Margin's window (its whole width, the theme's frame drawn
/// around it); `area`, the display's full-screen area (its frame below the camera housing), which a full-screen
/// window's own Space lays its window out in; `display`, that display's whole frame (zero: not known), which a tile in
/// Margin's Space is laid out in (from the display's top left, the menu bar's band included).
#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Placement {
    pub page: Rect,
    pub area: Rect,
    #[serde(default)]
    pub display: Rect,
}

impl Placement {
    pub const ZERO: Placement = Placement { page: Rect::ZERO, area: Rect::ZERO, display: Rect::ZERO };

    pub fn text(&self) -> String {
        format!("page {} in {}", whole(&self.page), whole(&self.area))
    }
}

fn whole(r: &Rect) -> String {
    format!("{},{} {}×{}", r.x as i64, r.y as i64, r.width as i64, r.height as i64)
}

/// The edges a full-screen Space reserves (SlotEdges.swift): left, right, top, bottom, in points.
#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Edges {
    pub left: f64,
    pub right: f64,
    pub top: f64,
    pub bottom: f64,
}

impl Edges {
    pub const ZERO: Edges = Edges { left: 0.0, right: 0.0, top: 0.0, bottom: 0.0 };

    pub fn is_zero(&self) -> bool {
        self.left == 0.0 && self.right == 0.0 && self.top == 0.0 && self.bottom == 0.0
    }
    /// Whole points: a fractional reservation makes AppKit leave full screen. (Swift's `rounded()`: half away from
    /// zero, as Rust's `round`.)
    pub fn whole(&self) -> Edges {
        Edges { left: self.left.round(), right: self.right.round(), top: self.top.round(), bottom: self.bottom.round() }
    }
    pub fn usable(&self) -> bool {
        [self.left, self.right, self.top, self.bottom].iter().all(|v| v.is_finite() && *v >= 0.0)
    }
    /// The frame less these edges.
    pub fn inset(&self, frame: &Rect) -> Rect {
        Rect::new(
            frame.x + self.left,
            frame.y + self.top,
            frame.width - self.left - self.right,
            frame.height - self.top - self.bottom,
        )
    }
    /// The frame these edges were taken from.
    pub fn outset(&self, frame: &Rect) -> Rect {
        Rect::new(
            frame.x - self.left,
            frame.y - self.top,
            frame.width + self.left + self.right,
            frame.height + self.top + self.bottom,
        )
    }
    /// left/top/right/bottom, as the log has it.
    pub fn text(&self) -> String {
        format!("{}/{}/{}/{}", self.left as i64, self.top as i64, self.right as i64, self.bottom as i64)
    }
}

/// The page's distances from the area's edges, whole points (negative past them).
fn edges_of(p: &Placement) -> Edges {
    Edges {
        left: p.page.min_x() - p.area.min_x(),
        right: p.area.max_x() - p.page.max_x(),
        top: p.page.min_y() - p.area.min_y(),
        bottom: p.area.max_y() - p.page.max_y(),
    }
    .whole()
}

/// The edges that make a full-screen window the page area (its own Space's reservation): the page's distances from the
/// area's edges, whole points. None: the page can't be reached that way (it passes the area, or leaves less than a
/// point): a reservation is never negative.
pub fn plan(p: &Placement) -> Option<Edges> {
    let edges = edges_of(p);
    if !edges.usable() || p.page.width < 1.0 || p.page.height < 1.0 || p.area.width < 1.0 || p.area.height < 1.0 {
        return None;
    }
    Some(edges)
}

/// `page` inside `area` along its top and bottom; its left and right may pass the area's, at least a point of it on it.
fn across(page: &Rect, area: &Rect) -> bool {
    [page.x, page.y, page.width, page.height].iter().all(|v| v.is_finite())
        && page.min_y() >= area.min_y()
        && page.max_y() <= area.max_y()
        && page.min_x() + 1.0 <= area.max_x()
        && page.max_x() - 1.0 >= area.min_x()
}

/// One fixed base and overlapping full-screen documents. Both divider
/// positions are in global display coordinates. During a live return the
/// protected document leads the pair instead of the base.
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct GroupLayout {
    pub reserved: Edges,
    pub spacing: f64,
    pub base_first_x: f64,
    pub guest_first_x: f64,
}

/// Derive each fit from the requested page, never the preceding reservation.
/// Every gap cancels one base width. One offsets the base itself, the
/// remainder must be reserved at the trailing edge even with a right sidebar.
/// The adapter supplies the observed base width and verified guest count.
///
/// A page may pass the area's left or right edge (a theme's Library sliding the page past the window's edge, its width
/// kept, as Arc's), macOS drawing the members clipped there (the real Mac, 27.3, 2026-12-18, TextEdit's window, a 1710
/// pt display):
/// - past the right: a negative right reservation (-147 put the window at 280, 1577 wide; 10 again, 1420 back);
/// - past the left: the base kept at the area's left, its minimum, and the gap after it as far back as the page starts
///   (a gap of -438 after a 281 pt base put the window at -157, Margin's own window and panel still at 0; -1 again
///   gave it back). Never a negative left reservation, which would move Margin's own tile and its panel with it.
///
/// Never past the top or bottom, and at least a point of the page on the area.
pub fn group(p: &Placement, guests: u32, base: f64) -> Option<GroupLayout> {
    let behind = guests.checked_sub(1)?;
    if !base.is_finite() || base < 1.0 || base.fract() != 0.0 || !across(&p.page, &p.area) {
        return None;
    }
    let mut reserved = edges_of(p);
    if p.page.width < 1.0 || p.page.height < 1.0 || p.area.width < 1.0 || p.area.height < 1.0 {
        return None;
    }
    let page = reserved.inset(&p.area);
    reserved.right += f64::from(behind) * base;
    // (The base's first point after the area's left, or the page's: the gap after it starts the page.)
    let base_first_x = page.min_x().max(p.area.min_x()) + base;
    let spacing = page.min_x() - base_first_x;
    reserved.left = reserved.left.max(0.0);
    let guest_first_x = page.max_x();
    // Never send an impossible reservation or a divider outside the page.
    if ![reserved.left, reserved.top, reserved.bottom].iter().all(|v| v.is_finite() && *v >= 0.0)
        || !reserved.right.is_finite()
        || !base_first_x.is_finite()
        || !guest_first_x.is_finite()
        || !page.height.is_finite()
        || page.height < 1.0
        || page.width - f64::from(behind) * base < base
    {
        return None;
    }
    Some(GroupLayout { reserved, spacing, base_first_x, guest_first_x })
}

/// One of a split's panes as a tile of the group (decisions/2026-12-19-split-panes-as-tiles.md): `pane` its tile's rect
/// (its pane's frame), `p.page` the split's page, which keeps the divider where the page alone puts it, so the base's
/// width never changes. macOS lays out only the base and the tile after it, every other tile keeping the rect it had
/// there; the room it shares out is the layout's width less the gap once per gap between tiles (`guests` of them). So
/// the pane's left comes from the gap after the base (`spacing`, any sign), and the right reservation gives back what
/// the gap takes from every other gap: the pane's distance from the area's right less `spacing` per tile behind it
/// (negative past the display's edge). Its top and bottom are the pane's own. For the page itself (`pane` = `p.page`, a
/// page from the area's left on) it's `group`'s layout.
///
/// Measured in the lab (26C62, a 1400 × 900 display): three and four panes side by side, two stacked, exact to the
/// point, the base's width unchanged throughout.
pub fn group_pane(p: &Placement, pane: &Rect, guests: u32, base: f64) -> Option<GroupLayout> {
    let page = group(p, guests, base)?;
    let behind = f64::from(guests.checked_sub(1)?);
    if !across(pane, &p.area) || pane.width < 1.0 || pane.height < 1.0 {
        return None;
    }
    let edges = edges_of(&Placement { page: *pane, ..*p });
    let at = edges.inset(&p.area);
    let spacing = at.min_x() - page.base_first_x;
    let right = edges.right - spacing * behind;
    if ![spacing, right].iter().all(|v| v.is_finite())
        || ![edges.top, edges.bottom].iter().all(|v| v.is_finite() && *v >= 0.0)
        || at.width < 1.0
        || at.height < 1.0
    {
        return None;
    }
    let reserved = Edges { left: page.reserved.left, right, top: edges.top, bottom: edges.bottom };
    Some(GroupLayout { reserved, spacing, base_first_x: page.base_first_x, guest_first_x: at.max_x() })
}

/// Which of a pane's two writes goes first (`group_pane`), from the layout written now (`now`, None: none written
/// yet, the reservation first): the reservation when that leaves the tile after the base more room in between than the
/// gap would, else the gap. With the gap first the room is the layout's width less the new gap per tile (every tile
/// counted, the base too: `guests` gaps); with the reservation first, the new reservation and the old gap. Never a
/// moment's room below what either end leaves: no tile asked below its minimum on the way (WindowServer takes one out).
pub fn group_reservation_first(now: Option<&GroupLayout>, next: &GroupLayout, guests: u32) -> bool {
    let Some(now) = now else { return true };
    let gaps = f64::from(guests);
    (next.spacing - now.spacing) * gaps >= next.reserved.right - now.reserved.right
}

/// A hosted window's tile rect in Margin's Space that puts its full-screen window at the page area: `home` (Margin's
/// own tile, the display's from its top left, the menu bar's band included) less the page's edges. Measured in the
/// kit (2026-11-17): home 0,0 1512×982, page 248,41 1256×933 in 0,33 1512×949 → tile 248,8 1256×966. A page past the
/// area's edge (a split's cut pane, docs/PEEK-SPLIT.md §4b) gives a tile past the display's, which macOS keeps
/// (2026-11-22); at least a point of it on the display.
pub fn tile(p: &Placement, home: &Rect) -> Option<Rect> {
    let edges = edges_of(p);
    let finite = [edges.left, edges.right, edges.top, edges.bottom].iter().all(|v| v.is_finite());
    if !finite || p.page.width < 1.0 || p.page.height < 1.0 || p.area.width < 1.0 || p.area.height < 1.0 {
        return None;
    }
    if home.width < p.area.width - 1.0 || home.height < p.area.height - 1.0 {
        return None;
    }
    let r = edges.inset(home);
    let on = r.intersection(home);
    (r.width >= 1.0 && r.height >= 1.0 && on.width >= 1.0 && on.height >= 1.0).then_some(r)
}

/// A frame held within the area (moved, never resized, as far as it fits): where a cut pane's window goes while it
/// isn't a tile in Margin's Space (its own Space's reservation can't pass the display: `plan`).
pub fn within(frame: &Rect, area: &Rect) -> Rect {
    let along = |start: f64, size: f64, lo: f64, hi: f64| start.min(hi - size).max(lo);
    Rect::new(
        along(frame.x, frame.width, area.min_x(), area.max_x()),
        along(frame.y, frame.height, area.min_y(), area.max_y()),
        frame.width,
        frame.height,
    )
}

/// Where a window that can't be smaller than `min` goes for a page area: the page area itself when it's at least
/// that big; else that minimum (within the area), its top the page area's and its edge away from Margin's sidebar the
/// page area's, what's wider lying under the sidebar (`sidebar_right`: the side with more of the area beside the page,
/// the sidebar on the left or the right, Settings › Appearance). Never a size the window can't take: a tile narrower than its window's minimum makes the app
/// leave it (2026-11-18: Weather, minimum 1048 wide, into a full-screen Space of its own 24 ms after its tile was sent
/// 1046 wide).
pub fn fit(page: &Rect, min: Option<Size>, area: &Rect) -> Rect {
    let Some(min) = min else { return *page };
    if !(min.width > page.width + 0.5 || min.height > page.height + 0.5) {
        return *page;
    }
    let width = page.width.max(min.width.ceil().min(area.width));
    let height = page.height.max(min.height.ceil().min(area.max_y() - page.min_y()));
    let x = if sidebar_right(page, area) {
        page.min_x().min(area.max_x() - width)
    } else {
        (page.max_x() - width).max(area.min_x())
    };
    Rect::new(x, page.min_y(), width, height)
}

/// Whether Margin's sidebar is right of a page area: more of the area beside the page on its right than on its left
/// (the sidebar's side, Settings › Appearance; hidden, the frame's sides alike: the left, as before).
pub fn sidebar_right(page: &Rect, area: &Rect) -> bool {
    area.max_x() - page.max_x() > page.min_x() - area.min_x() + 0.5
}

/// A split pane's window frame when the pane is narrower (or, stacked, lower) than its window can be
/// (docs/PEEK-SPLIT.md §4b): the pane itself when the window can be that small; else the window at its own minimum, the
/// rest of it past its pane: past the display's edge, under Margin's window (the sidebar, the frame) or under a
/// neighbour pane (Margin's hole stays the pane). Along each axis its start (left, top) at the pane's start (`end`
/// false), or its end (right, bottom) at the pane's end (true); `None`, away from the other panes, `page` (the split's
/// whole page area) telling where they are: a pane at the page's end puts the rest past it (its start at the pane's),
/// any other (at the page's start, or between two panes) puts it before the pane (its end at the pane's), so a pane at
/// either edge lies under no other pane and a pane between two lies under the one before it only (a chain, never two
/// panes over each other's). Never held within the display: macOS keeps a full-screen window's tile past the display's
/// edge, drawn clipped there (2026-11-22, an 800 wide tile 388 past the right edge, 300 past the left, 400 past the
/// bottom and 300 past the top, each held with no eject; AppKit takes a window out of its tile only when it can't take
/// the tile's size). Its size never past the area's (a window wider than the display isn't laid out so).
pub fn cut(pane: &Rect, min: Option<Size>, area: &Rect, page: &Rect, end_x: Option<bool>, end_y: Option<bool>) -> Rect {
    let Some(min) = min else { return *pane };
    let width = pane.width.max(min.width.ceil().min(area.width));
    let height = pane.height.max(min.height.ceil().min(area.height));
    if width <= pane.width + 0.5 && height <= pane.height + 0.5 {
        return *pane;
    }
    // (Not asked: the end alignment unless the pane is at the page's end; within a point of it.)
    let along = |start: f64, end: f64, size: f64, page_end: f64, at_end: Option<bool>| {
        if at_end.unwrap_or(end < page_end - 1.0) { end - size } else { start }
    };
    let x = along(pane.min_x(), pane.max_x(), width, page.max_x(), end_x);
    let y = along(pane.min_y(), pane.max_y(), height, page.max_y(), end_y);
    Rect::new(x, y, width, height)
}

/// Margin's own tile: the display's whole frame from its top left (None: the display isn't known).
pub fn home(p: &Placement) -> Option<Rect> {
    (p.display.width >= 1.0 && p.display.height >= 1.0).then(|| Rect::new(0.0, 0.0, p.display.width, p.display.height))
}

/// A full-screen window's room above it for its own toolbar window (Safari's, resting just above its window: 52 pt,
/// measured on the real screen), counted in two visible hosts' overlap. A stacked split's band above a Safari pane is
/// as tall (app/shared/ui/behaviors/split.ts `SAFARI_TOOLBAR`, a copy until the build writes the core's constants).
pub const TOOLBAR_ROOM: f64 = 52.0;

/// Each of x, y, width and height within `within` points (the edge itself included).
pub fn near(a: &Rect, b: &Rect, within: f64) -> bool {
    (a.x - b.x).abs() <= within
        && (a.y - b.y).abs() <= within
        && (a.width - b.width).abs() <= within
        && (a.height - b.height).abs() <= within
}

/// A rect narrower or lower than a window's minimum, past the tolerance (a card never laid out so).
pub fn below(r: &Rect, min: Size, tolerance: f64) -> bool {
    r.width < min.width - tolerance || r.height < min.height - tolerance
}

/// A window of `size` centred in `page`, its top left at whole points (Swift's `rounded()`: half away from zero, as
/// Rust's `round`), never left of or above the page's own (a window bigger than the page: at its top left).
pub fn inside(page: &Rect, size: Size) -> Rect {
    Rect::new(
        (page.x + ((page.width - size.width) / 2.0).max(0.0)).round(),
        (page.y + ((page.height - size.height) / 2.0).max(0.0)).round(),
        size.width,
        size.height,
    )
}

/// How far off its page area's centre (pt, along each axis) a window that keeps a frame of its own may sit and still be
/// in its place. FaceTime (a UIKit app keeping its video's aspect ratio, the real Mac 2026-12-07): asked for its page
/// area 1254×933 it took 1253×783 centred, then nudged itself to 1250×781 two points off; at 1 pt that was "not at its
/// page area", the page area was asked again, it fitted itself again (animated), and the two went on for seconds.
pub const OWN_FRAME_SLACK: f64 = 6.0;

/// Whether a resizable window keeps a frame of its own in `page`: learnt there (`own_for`, `learn_own_frame`; another
/// page area since: asked again), within it and centred within `OWN_FRAME_SLACK`.
fn own_frame_holds(b: &Rect, page: &Rect, own_for: Option<&Rect>, tolerance: f64) -> bool {
    own_for.is_some_and(|o| near(o, page, tolerance))
        && b.width <= page.width + tolerance
        && b.height <= page.height + tolerance
        && (b.mid_x() - page.mid_x()).abs() <= OWN_FRAME_SLACK
        && (b.mid_y() - page.mid_y()).abs() <= OWN_FRAME_SLACK
}

/// A resizable window asked for its page area (`page`, `want` its size) that settled at `got`: it keeps a frame of its
/// own there (Some(page)) when it took less than asked along an axis (past `tolerance`) and more along none (an aspect
/// ratio, a maximum: its own size, never asked of it again in that page area); took it as asked: none. Anything else
/// (a minimum along an axis, `learn_window_min`'s; another ask than the page area's): what was learnt before.
pub fn learn_own_frame(before: Option<Rect>, page: &Rect, want: Size, got: Size, tolerance: f64) -> Option<Rect> {
    if (want.width - page.width).abs() > tolerance || (want.height - page.height).abs() > tolerance {
        return before;
    }
    let less = got.width < want.width - tolerance || got.height < want.height - tolerance;
    let more = got.width > want.width + tolerance || got.height > want.height + tolerance;
    match (less, more) {
        (true, false) => Some(*page),
        (false, false) => None,
        _ => before,
    }
}

/// A window-mode window's frame in its page area, from where it is now (`now`): resizable, the page area; a fixed
/// size, its own centred. None: it's there already, or (placed by Margin before, `placed_before`) at its own limits
/// centred within it (a switch to it sets nothing). A resizable one that keeps a frame of its own there (`own_for`):
/// within the page area and centred within `OWN_FRAME_SLACK`, nothing; else its own size centred (moved, never sized).
pub fn window_frame(
    page: &Rect,
    now: &Rect,
    resizable: bool,
    own_for: Option<&Rect>,
    placed_before: bool,
    tolerance: f64,
) -> Option<Rect> {
    let size = Size::new(now.width, now.height);
    if resizable
        && own_for.is_some_and(|o| near(o, page, tolerance))
        && now.width <= page.width + tolerance
        && now.height <= page.height + tolerance
    {
        return (!own_frame_holds(now, page, own_for, tolerance)).then(|| inside(page, size));
    }
    let want = if resizable { *page } else { inside(page, size) };
    if near(now, &want, tolerance) {
        return None;
    }
    if placed_before
        && now.width <= page.width + tolerance
        && now.height <= page.height + tolerance
        && near(now, &inside(page, size), tolerance)
    {
        return None;
    }
    Some(want)
}

/// A window-mode window's floor in a split's pane (docs/PEEK-SPLIT.md §4c): the least its pane is laid out at. Its
/// window can't be made smaller than this, so a narrower pane would cut it, and a window-mode window doesn't lie under
/// the next pane as a full-screen one does (it's drawn over it, or past the display's edge). A fixed-size window: its
/// size now (`size`). A resizable one: its own minimum as learnt (`learnt`, `learn_window_min`); none learnt: none
/// (it takes any pane's size). Whole points, rounded up; a size not read (zero, not finite): none.
pub fn window_floor(resizable: bool, size: Size, learnt: Option<Size>) -> Option<Size> {
    let m = if resizable { learnt? } else { size };
    let ok = |v: f64| v.is_finite() && v > 0.0;
    (ok(m.width) || ok(m.height)).then(|| {
        Size::new(if ok(m.width) { m.width.ceil() } else { 0.0 }, if ok(m.height) { m.height.ceil() } else { 0.0 })
    })
}

/// A resizable window-mode window's own minimum as learnt from one placing: asked for `want`, it took `got`. Along each
/// axis it took more than asked (past `tolerance`): that's its minimum there; else what was learnt before is kept (a
/// size it took as asked says nothing of its minimum). None: nothing learnt yet.
pub fn learn_window_min(learnt: Option<Size>, want: Size, got: Size, tolerance: f64) -> Option<Size> {
    let before = learnt.unwrap_or_default();
    let width = if got.width > want.width + tolerance { got.width.ceil() } else { before.width };
    let height = if got.height > want.height + tolerance { got.height.ceil() } else { before.height };
    (width > 0.0 || height > 0.0).then(|| Size::new(width, height))
}

/// Whether a window-mode window (its bounds `b`) is where `window_frame` puts it: within its page area, at it or
/// its own size centred in it; one that keeps a frame of its own there (`own_for`), centred within `OWN_FRAME_SLACK`.
pub fn at_page_area(b: &Rect, area: &Rect, own_for: Option<&Rect>, tolerance: f64) -> bool {
    b.width <= area.width + tolerance
        && b.height <= area.height + tolerance
        && (near(b, area, tolerance)
            || near(b, &inside(area, Size::new(b.width, b.height)), tolerance)
            || own_frame_holds(b, area, own_for, tolerance))
}

/// The covered route (docs/HOSTED-WINDOWS-CHROMIUM.md §4.4, Windows' Chrome and Edge): a window whose own top band (its
/// tab strip and toolbar; a popup's title and address) lies under Margin's window, above its page area, its web page
/// in the page area. The room above the page area in Margin's window is its top inset (`room`); a band taller than
/// that would show past Margin's window, so what doesn't fit is a strip at the page area's top that Margin's page draws
/// (themable), the window's page below it. In whole points (a strip of a fraction would leave a line of the band).
pub fn covered_strip(band: f64, room: f64) -> f64 {
    if !(band.is_finite() && band > 0.0) {
        return 0.0;
    }
    (band - room.max(0.0)).max(0.0).ceil()
}

/// The page area less a strip at its top (`covered_strip`): where the covered window's page goes, and its hole.
pub fn below_strip(page: &Rect, strip: f64) -> Rect {
    let strip = strip.clamp(0.0, page.height);
    Rect::new(page.x, page.y + strip, page.width, page.height - strip)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn group_reservations_follow_the_page_in_both_orders_and_on_either_side() {
        for (x, y, width, left, right, top) in [
            (0.0, 0.0, 1400.0, 260.0, 8.0, 40.0),
            (-2560.0, -220.0, 2560.0, 8.0, 364.0, 8.0),
            (1512.0, 33.0, 1728.0, 8.0, 8.0, 78.0),
        ] {
            let area = Rect::new(x, y, width, 900.0);
            let page = Rect::new(x + left, y + top, width - left - right, 892.0 - top);
            let p = Placement { page, area, display: area };
            for guests in [1, 2, 3, 4, 5, 4, 3, 2, 1] {
                let g = group(&p, guests, 48.0).unwrap();
                let other = f64::from(guests - 1) * 48.0;
                assert_eq!(g.reserved, Edges { left, right: right + other, top, bottom: 8.0 });
                assert_eq!(g.base_first_x + g.spacing, page.min_x());
                assert_eq!(g.guest_first_x, page.max_x());
                assert_eq!(g.reserved.inset(&area).width + other, page.width);
            }
        }
    }

    #[test]
    fn group_rejects_missing_base_impossible_count_and_invalid_coordinates() {
        let area = Rect::new(0.0, 0.0, 1400.0, 900.0);
        let p = Placement { area, display: area, page: Rect::new(260.0, 40.0, 1132.0, 852.0) };
        assert_eq!(group(&p, 5, 48.0).unwrap().reserved.right, 200.0);
        for w in [0.0, -1.0, 0.5, 48.5, 400.0, f64::NAN, f64::INFINITY] {
            assert!(group(&p, 5, w).is_none());
        }
        for n in [0, u32::MAX] {
            assert!(group(&p, n, 48.0).is_none());
        }
        for x in [-1132.0, 1400.0, f64::INFINITY, f64::NAN] {
            assert!(group(&Placement { page: Rect { x, ..p.page }, ..p }, 1, 48.0).is_none());
        }
        for y in [-0.1, 60.0] {
            assert!(group(&Placement { page: Rect { y, ..p.page }, ..p }, 1, 48.0).is_none(), "past the top or bottom");
        }
    }

    // The lab's split (decisions/2026-12-19-split-panes-as-tiles.md): a 1400 × 900 display at -1400, the page 260 from
    // its left, 42 from its top, 8 from its right and bottom, a 1 pt base, five guests. Tile 1's room, as WindowServer
    // shares it out: the layout's width less the gap per tile after the base, less the base's own width.
    fn lab() -> Placement {
        let area = Rect::new(-1400.0, 0.0, 1400.0, 900.0);
        Placement { area, display: area, page: Rect::new(-1140.0, 42.0, 1132.0, 850.0) }
    }
    fn laid(p: &Placement, g: &GroupLayout, guests: u32) -> Rect {
        let width = p.area.width - g.reserved.right - g.reserved.left.min(0.0);
        let base = g.base_first_x - p.area.min_x();
        let room = width - g.spacing * f64::from(guests) - base;
        Rect::new(
            g.base_first_x + g.spacing,
            p.area.min_y() + g.reserved.top,
            room,
            p.area.height - g.reserved.top - g.reserved.bottom,
        )
    }

    #[test]
    fn a_pane_is_laid_at_its_rect_with_the_base_kept_whatever_its_place() {
        let p = lab();
        let w3 = ((1132.0f64 - 16.0) / 3.0).floor();
        let panes = [
            Rect::new(-1140.0, 42.0, w3, 850.0),
            Rect::new(-1140.0 + w3 + 8.0, 42.0, w3, 850.0),
            Rect::new(-1140.0 + 2.0 * (w3 + 8.0), 42.0, 1132.0 - 2.0 * (w3 + 8.0), 850.0),
            Rect::new(-1140.0, 42.0, 1132.0, 421.0),
            Rect::new(-1140.0, 471.0, 1132.0, 421.0),
            Rect::new(-500.0, 42.0, 1132.0, 850.0),
        ];
        let page = group(&p, 5, 1.0).unwrap();
        for pane in panes {
            let g = group_pane(&p, &pane, 5, 1.0).unwrap();
            assert_eq!(g.base_first_x, page.base_first_x, "the divider the page's");
            assert_eq!(laid(&p, &g, 5), pane, "{pane:?}");
            assert_eq!(g.guest_first_x, pane.max_x());
        }
        // (The middle of three panes, 372 wide at -760: the gap from the base's first point, the right reservation its
        // 388 from the area's right less that gap for each of the four tiles behind it.)
        let middle = group_pane(&p, &panes[1], 5, 1.0).unwrap();
        assert_eq!(middle.spacing, -760.0 - (-1139.0));
        assert_eq!(middle.reserved.right, (0.0 - (-388.0)) - middle.spacing * 4.0);
    }

    #[test]
    fn the_page_as_its_own_pane_is_the_group_layout() {
        let area = Rect::new(0.0, 34.0, 1710.0, 1073.0);
        let past = Placement { area, display: area, page: Rect::new(437.0, 42.0, 1420.0, 1055.0) };
        for p in [lab(), past] {
            for guests in 1..=5 {
                assert_eq!(group_pane(&p, &p.page, guests, 1.0), group(&p, guests, 1.0));
            }
        }
    }

    #[test]
    fn a_pane_off_the_area_or_past_its_top_or_bottom_is_refused() {
        let p = lab();
        for pane in [
            Rect::new(-1140.0, 41.0 - 42.0, 500.0, 850.0),
            Rect::new(-1140.0, 42.0, 500.0, 900.0),
            Rect::new(0.0, 42.0, 500.0, 850.0),
            Rect::new(-1140.0, 42.0, 0.5, 850.0),
            Rect::new(f64::NAN, 42.0, 500.0, 850.0),
        ] {
            assert!(group_pane(&p, &pane, 5, 1.0).is_none(), "{pane:?}");
        }
        assert!(group_pane(&p, &p.page, 0, 1.0).is_none());
    }

    #[test]
    fn the_write_that_leaves_more_room_goes_first() {
        let p = lab();
        let full = group(&p, 5, 1.0).unwrap();
        let right = group_pane(&p, &Rect::new(-570.0, 42.0, 562.0, 850.0), 5, 1.0).unwrap();
        // (From the whole page to the right half: the gap grows by 569, four times over the reservation's change.)
        assert!(group_reservation_first(None, &right, 5));
        let first = group_reservation_first(Some(&full), &right, 5);
        let next = |a: &GroupLayout, b: &GroupLayout, reservation: bool| {
            let mid = if reservation {
                GroupLayout { reserved: b.reserved, ..*a }
            } else {
                GroupLayout { spacing: b.spacing, ..*a }
            };
            laid(&p, &mid, 5).width
        };
        assert!(next(&full, &right, first) >= next(&full, &right, !first));
        let back = group_reservation_first(Some(&right), &full, 5);
        assert!(next(&right, &full, back) >= next(&right, &full, !back));
        assert!(next(&right, &full, back) >= 562.0, "never below either end");
    }

    #[test]
    fn a_page_past_the_right_edge_keeps_its_width_by_a_negative_right_reservation() {
        // (The real Mac, 2026-12-18: the Library opened, Arcadia's card 157 pt right, its width kept.)
        let area = Rect::new(0.0, 34.0, 1710.0, 1073.0);
        let p = Placement { area, display: area, page: Rect::new(437.0, 42.0, 1420.0, 1055.0) };
        let g = group(&p, 1, 1.0).unwrap();
        assert_eq!(g.reserved, Edges { left: 437.0, right: -147.0, top: 8.0, bottom: 10.0 });
        assert_eq!(g.base_first_x + g.spacing, 437.0, "the divider at the page's left");
        assert_eq!(g.guest_first_x, 1857.0, "its right past the display's");
        assert_eq!(g.reserved.inset(&area).width, 1420.0, "its width kept");
        let two = group(&p, 2, 48.0).unwrap();
        assert_eq!(two.reserved.right, -147.0 + 48.0, "the other members' room still reserved after it");
        let edge = Placement { page: Rect::new(1709.0, 42.0, 1420.0, 1055.0), ..p };
        assert!(group(&edge, 1, 1.0).is_some(), "a point of it on the display");
    }

    #[test]
    fn a_page_past_the_left_edge_keeps_its_width_by_the_gap_after_the_base_never_a_left_reservation() {
        // (The sidebar on the right: the Library in from the right, the page 157 pt left past the window's edge.)
        let area = Rect::new(0.0, 34.0, 1710.0, 1073.0);
        let p = Placement { area, display: area, page: Rect::new(-147.0, 42.0, 1420.0, 1055.0) };
        let g = group(&p, 1, 1.0).unwrap();
        assert_eq!(g.reserved, Edges { left: 0.0, right: 437.0, top: 8.0, bottom: 10.0 }, "Margin's tile never moved");
        assert_eq!(g.base_first_x, 1.0, "the base at the area's left, its minimum");
        assert_eq!(g.base_first_x + g.spacing, -147.0, "the gap after it back to the page's left");
        assert_eq!(g.guest_first_x, 1273.0);
        // At rest (the page beside a right sidebar): the base's minimum past the page's left, as before.
        let rest = group(&Placement { page: Rect::new(10.0, 42.0, 1420.0, 1055.0), ..p }, 1, 1.0).unwrap();
        assert_eq!((rest.base_first_x, rest.spacing, rest.reserved.left), (11.0, -1.0, 10.0));
        let edge = Placement { page: Rect::new(-1419.0, 42.0, 1420.0, 1055.0), ..p };
        assert!(group(&edge, 1, 1.0).is_some(), "a point of it on the display");
    }

    #[test]
    fn a_covered_windows_band_past_the_room_above_its_page_is_a_strip_of_whole_points() {
        assert_eq!(covered_strip(80.0, 8.0), 72.0, "a normal window's band over a theme's small top inset");
        assert_eq!(covered_strip(29.0, 8.0), 21.0, "a popup's");
        assert_eq!(covered_strip(29.5, 8.0), 22.0, "whole points: never a line of the band left");
        assert_eq!(covered_strip(29.0, 40.0), 0.0, "room enough above: none");
        assert_eq!(covered_strip(29.0, -3.0), 29.0, "no room (a negative inset is none)");
        assert_eq!(covered_strip(f64::NAN, 8.0), 0.0);
        assert_eq!(covered_strip(0.0, 8.0), 0.0, "no band: none");
        let page = Rect::new(248.0, 8.0, 1256.0, 966.0);
        assert_eq!(below_strip(&page, 72.0), Rect::new(248.0, 80.0, 1256.0, 894.0));
        assert_eq!(below_strip(&page, 0.0), page);
        assert_eq!(below_strip(&page, 2000.0).height, 0.0, "never past the page area");
    }

    #[test]
    fn a_window_mode_windows_floor_in_a_pane() {
        // A fixed size: its size now, whole points (VoiceOver Utility, 2026-12-06: 857×553 in a pane of 665).
        assert_eq!(window_floor(false, Size::new(857.0, 552.4), None), Some(Size::new(857.0, 553.0)));
        assert_eq!(
            window_floor(false, Size::new(857.0, 553.0), Some(Size::new(1.0, 1.0))),
            Some(Size::new(857.0, 553.0)),
            "its size, never a learnt one"
        );
        assert_eq!(window_floor(false, Size::new(0.0, 0.0), None), None, "not read");
        assert_eq!(window_floor(false, Size::new(f64::NAN, 400.0), None), Some(Size::new(0.0, 400.0)));
        // Resizable: its own minimum as learnt; none learnt: none.
        assert_eq!(window_floor(true, Size::new(900.0, 700.0), None), None);
        assert_eq!(
            window_floor(true, Size::new(900.0, 700.0), Some(Size::new(640.0, 0.0))),
            Some(Size::new(640.0, 0.0))
        );
        // Learnt: an axis it took more of than asked; the rest kept.
        let want = Size::new(500.0, 900.0);
        assert_eq!(
            learn_window_min(None, want, Size::new(500.0, 900.0), 1.0),
            None,
            "took what was asked: nothing learnt"
        );
        assert_eq!(learn_window_min(None, want, Size::new(640.4, 900.0), 1.0), Some(Size::new(641.0, 0.0)));
        assert_eq!(
            learn_window_min(Some(Size::new(641.0, 0.0)), Size::new(800.0, 300.0), Size::new(800.0, 420.0), 1.0),
            Some(Size::new(641.0, 420.0)),
            "the width kept, the height learnt"
        );
        assert_eq!(
            learn_window_min(Some(Size::new(641.0, 420.0)), want, Size::new(500.5, 900.0), 1.0),
            Some(Size::new(641.0, 420.0)),
            "within the tolerance: kept"
        );
    }

    #[test]
    fn a_window_in_its_page_area() {
        let page = Rect::new(240.0, 41.0, 1264.0, 933.0);
        // Centred at whole points (half away from zero), never past the page's top left.
        assert_eq!(inside(&page, Size::new(600.0, 400.0)), Rect::new(572.0, 308.0, 600.0, 400.0));
        assert_eq!(inside(&page, Size::new(601.0, 401.0)), Rect::new(572.0, 307.0, 601.0, 401.0), "571.5 → 572, 307.0");
        assert_eq!(inside(&page, Size::new(2000.0, 1000.0)), Rect::new(240.0, 41.0, 2000.0, 1000.0));
        assert_eq!(inside(&Rect::ZERO, Size::new(0.0, 0.0)), Rect::ZERO);
        // Resizable: the page area; a fixed size: its own, centred; there already: nothing to set.
        let off = Rect::new(10.0, 10.0, 800.0, 600.0);
        assert_eq!(window_frame(&page, &off, true, None, false, 1.0), Some(page));
        assert_eq!(window_frame(&page, &off, false, None, false, 1.0), Some(inside(&page, Size::new(800.0, 600.0))));
        assert_eq!(
            window_frame(&page, &Rect::new(241.0, 40.0, 1263.0, 934.0), true, None, false, 1.0),
            None,
            "within 1"
        );
        assert!(window_frame(&page, &Rect::new(241.5, 41.0, 1264.0, 933.0), true, None, false, 1.0).is_some());
        // At its own limits centred, placed before: left so; never placed: the page area asked.
        let limits = inside(&page, Size::new(1000.0, 700.0));
        assert_eq!(window_frame(&page, &limits, true, None, true, 1.0), None);
        assert_eq!(window_frame(&page, &limits, true, None, false, 1.0), Some(page));
        let big = inside(&page, Size::new(1266.0, 700.0));
        assert_eq!(
            window_frame(&page, &big, true, None, true, 1.0),
            Some(page),
            "wider than the page: not at its limits"
        );
        assert!(at_page_area(&page, &page, None, 1.0) && at_page_area(&limits, &page, None, 1.0));
        assert!(!at_page_area(&big, &page, None, 1.0) && !at_page_area(&off, &page, None, 1.0));
        assert!(at_page_area(&Rect::new(240.0, 41.0, 1265.0, 934.0), &page, None, 1.0), "the edge itself");
        assert!(below(&Rect::new(0.0, 0.0, 698.9, 400.0), Size::new(700.0, 400.0), 1.0));
        assert!(!below(&Rect::new(0.0, 0.0, 699.0, 399.0), Size::new(700.0, 400.0), 1.0), "within 1");
        assert!(!below(&Rect::ZERO, Size::new(0.0, 0.0), 1.0));
    }

    #[test]
    fn a_window_that_keeps_a_frame_of_its_own_is_never_asked_its_page_area_again_there() {
        // FaceTime, the real Mac 2026-12-07 01:14:43: its page area 250,41 1254×933; asked for it, it took 1253×783
        // (its video's aspect ratio) centred at 251,116, then nudged itself to 254,118 1250×781.
        let page = Rect::new(250.0, 41.0, 1254.0, 933.0);
        let want = Size::new(page.width, page.height);
        let own = learn_own_frame(None, &page, want, Size::new(1253.0, 783.0), 1.0);
        assert_eq!(own, Some(page), "less than asked along an axis, more along none: a frame of its own");
        let nudged = Rect::new(254.0, 118.0, 1250.0, 781.0);
        // Before: not at its page area at 1 pt, the page area asked again (the fight).
        assert!(!at_page_area(&nudged, &page, None, 1.0));
        assert_eq!(window_frame(&page, &nudged, true, None, true, 1.0), Some(page));
        // Learnt: in its place, nothing asked.
        assert!(at_page_area(&nudged, &page, own.as_ref(), 1.0));
        assert_eq!(window_frame(&page, &nudged, true, own.as_ref(), true, 1.0), None);
        // Moved off its centre past the slack (a drag): centred again at its own size, never sized.
        let dragged = Rect::new(150.0, 60.0, 1100.0, 688.0);
        assert!(!at_page_area(&dragged, &page, own.as_ref(), 1.0));
        assert_eq!(
            window_frame(&page, &dragged, true, own.as_ref(), true, 1.0),
            Some(inside(&page, Size::new(1100.0, 688.0)))
        );
        // Bigger than its page area: the page area asked again.
        let big = Rect::new(240.0, 30.0, 1300.0, 813.0);
        assert_eq!(window_frame(&page, &big, true, own.as_ref(), true, 1.0), Some(page));
        // Another page area (the sidebar hidden, a split): asked again there.
        let wider = Rect::new(8.0, 41.0, 1496.0, 933.0);
        assert_eq!(window_frame(&wider, &nudged, true, own.as_ref(), true, 1.0), Some(wider));
        // A fixed-size window: as before.
        assert_eq!(
            window_frame(&page, &nudged, false, own.as_ref(), true, 1.0),
            Some(inside(&page, Size::new(1250.0, 781.0)))
        );
    }

    #[test]
    fn a_frame_of_its_own_learnt_only_from_a_page_area_ask() {
        let page = Rect::new(250.0, 41.0, 1254.0, 933.0);
        let want = Size::new(page.width, page.height);
        assert_eq!(
            learn_own_frame(Some(page), &page, want, Size::new(1254.0, 933.0), 1.0),
            None,
            "took it as asked: none"
        );
        assert_eq!(learn_own_frame(None, &page, want, Size::new(1253.5, 932.5), 1.0), None, "within the tolerance");
        assert_eq!(
            learn_own_frame(None, &page, want, Size::new(1300.0, 700.0), 1.0),
            None,
            "a minimum along one axis: not learnt"
        );
        assert_eq!(
            learn_own_frame(Some(page), &page, want, Size::new(1300.0, 700.0), 1.0),
            Some(page),
            "...what was learnt kept"
        );
        assert_eq!(
            learn_own_frame(None, &page, Size::new(1000.0, 700.0), Size::new(900.0, 700.0), 1.0),
            None,
            "a position-only placing (its own size asked) teaches nothing"
        );
    }

    fn kit() -> Placement {
        Placement {
            page: Rect::new(248.0, 41.0, 1256.0, 933.0),
            area: Rect::new(0.0, 33.0, 1512.0, 949.0),
            display: Rect::new(0.0, 0.0, 1512.0, 982.0),
        }
    }

    #[test]
    fn the_kit_tile() {
        let p = kit();
        let home = home(&p).unwrap();
        assert_eq!(home, Rect::new(0.0, 0.0, 1512.0, 982.0));
        assert_eq!(plan(&p), Some(Edges { left: 248.0, right: 8.0, top: 8.0, bottom: 8.0 }));
        assert_eq!(tile(&p, &home), Some(Rect::new(248.0, 8.0, 1256.0, 966.0)));
    }

    #[test]
    fn plan_whole_points_and_refusals() {
        let mut p = kit();
        p.page.x = 248.4;
        assert_eq!(plan(&p).unwrap().left, 248.0);
        p.page.x = 248.5;
        assert_eq!(plan(&p).unwrap().left, 249.0, "half away from zero, as Swift's rounded()");
        let mut out = kit();
        out.page.width = 2000.0; // passes the area
        assert_eq!(plan(&out), None);
        let mut thin = kit();
        thin.page.height = 0.5;
        assert_eq!(plan(&thin), None);
        assert_eq!(home(&Placement { display: Rect::ZERO, ..kit() }), None);
        // A home smaller than the area: no tile.
        assert_eq!(tile(&kit(), &Rect::new(0.0, 0.0, 1000.0, 982.0)), None);
        // A page past the area (a cut pane's window past the display's edge): no plan (a reservation), but a tile past
        // the display's edge; none wholly off it.
        let home = Rect::new(0.0, 0.0, 1512.0, 982.0);
        let past = Placement { page: Rect::new(876.0, 41.0, 701.0, 933.0), ..kit() };
        assert_eq!(plan(&past), None);
        assert_eq!(tile(&past, &home), Some(Rect::new(876.0, 8.0, 701.0, 966.0)));
        let left = Placement { page: Rect::new(-300.0, -159.0, 800.0, 600.0), ..kit() };
        assert_eq!(tile(&left, &home), Some(Rect::new(-300.0, -192.0, 800.0, 633.0)));
        assert_eq!(
            tile(&Placement { page: Rect::new(1600.0, 41.0, 700.0, 933.0), ..kit() }, &home),
            None,
            "off the display"
        );
        assert_eq!(tile(&Placement { page: Rect::new(f64::NAN, 41.0, 700.0, 933.0), ..kit() }, &home), None);
        // Held within the area: moved, never resized.
        let area = kit().area;
        assert_eq!(within(&past.page, &area), Rect::new(811.0, 41.0, 701.0, 933.0));
        assert_eq!(within(&Rect::new(-73.0, -10.0, 701.0, 600.0), &area), Rect::new(0.0, 33.0, 701.0, 600.0));
        assert_eq!(within(&Rect::new(240.0, 41.0, 701.0, 933.0), &area), Rect::new(240.0, 41.0, 701.0, 933.0));
    }

    #[test]
    fn cut_keeps_a_pane_window_at_its_minimum_away_from_the_other_panes() {
        let area = Rect::new(0.0, 33.0, 1512.0, 949.0);
        let page = Rect::new(240.0, 41.0, 1264.0, 933.0);
        // Two side by side in a 1264 page area at 240: 628 each.
        let left = Rect::new(240.0, 41.0, 628.0, 933.0);
        let right = Rect::new(876.0, 41.0, 628.0, 933.0);
        let notes = Some(Size::new(701.0, 53.0));
        assert_eq!(cut(&left, None, &area, &page, None, None), left, "no minimum: the pane");
        assert_eq!(cut(&left, Some(Size::new(500.0, 300.0)), &area, &page, None, None), left, "fits: the pane");
        // Not asked: the left pane's rest goes left (under the sidebar), the right pane's right (past the display's edge),
        // each under no other pane.
        assert_eq!(cut(&left, notes, &area, &page, None, None), Rect::new(167.0, 41.0, 701.0, 933.0));
        assert_eq!(
            cut(&right, notes, &area, &page, None, None),
            Rect::new(876.0, 41.0, 701.0, 933.0),
            "876…1577: past 1512"
        );
        // Asked: either alignment, never held within the display (a slide at the display's edge).
        assert_eq!(cut(&left, notes, &area, &page, Some(false), None), Rect::new(240.0, 41.0, 701.0, 933.0));
        assert_eq!(cut(&right, notes, &area, &page, Some(true), None), Rect::new(803.0, 41.0, 701.0, 933.0));
        assert_eq!(cut(&right, notes, &area, &page, Some(false), None), Rect::new(876.0, 41.0, 701.0, 933.0));
        // The sidebar hidden, the left pane at the display's edge: past it (-73).
        let full = Rect::new(8.0, 41.0, 1496.0, 933.0);
        let edge = Rect::new(8.0, 41.0, 620.0, 933.0);
        assert_eq!(cut(&edge, notes, &area, &full, None, None), Rect::new(-73.0, 41.0, 701.0, 933.0));
        // Three: the middle one's rest before it (under the left pane), the right one's past the display.
        let a = Rect::new(240.0, 41.0, 416.0, 933.0);
        let b = Rect::new(664.0, 41.0, 416.0, 933.0);
        let c = Rect::new(1088.0, 41.0, 416.0, 933.0);
        assert_eq!(cut(&a, notes, &area, &page, None, None).max_x(), a.max_x());
        assert_eq!(cut(&b, notes, &area, &page, None, None), Rect::new(379.0, 41.0, 701.0, 933.0));
        assert_eq!(cut(&c, notes, &area, &page, None, None), Rect::new(1088.0, 41.0, 701.0, 933.0));
        // A pane as wide as the page (stacked): at its start along x.
        let top = Rect::new(240.0, 41.0, 1264.0, 400.0);
        assert_eq!(cut(&top, Some(Size::new(1300.0, 0.0)), &area, &page, None, None).x, 240.0);
        // A fractional minimum: whole points up.
        assert_eq!(cut(&left, Some(Size::new(700.2, 0.0)), &area, &page, Some(false), None).width, 701.0);
        // Never wider than the area itself.
        assert_eq!(cut(&left, Some(Size::new(4000.0, 0.0)), &area, &page, Some(false), None).width, 1512.0);
        // Stacked (a pane 400 tall, the window's least 600): the top one's rest up (past the display's top), the bottom
        // one's down (past its bottom); asked, either.
        let bottom = Rect::new(240.0, 449.0, 1264.0, 525.0);
        let tall = Some(Size::new(0.0, 600.0));
        assert_eq!(cut(&top, tall, &area, &page, None, None), Rect::new(240.0, -159.0, 1264.0, 600.0));
        assert_eq!(
            cut(&bottom, Some(Size::new(0.0, 700.0)), &area, &page, None, None),
            Rect::new(240.0, 449.0, 1264.0, 700.0)
        );
        assert_eq!(cut(&top, tall, &area, &page, None, Some(false)), Rect::new(240.0, 41.0, 1264.0, 600.0));
    }

    #[test]
    fn fit_holds_a_minimum_right_aligned() {
        let p = kit();
        assert_eq!(fit(&p.page, None, &p.area), p.page);
        assert_eq!(fit(&p.page, Some(Size::new(1000.0, 600.0)), &p.area), p.page, "smaller than the page: the page");
        assert_eq!(fit(&p.page, Some(Size::new(1256.4, 933.0)), &p.area), p.page, "within half a point: the page");
        // Weather, 1048×640, in a page area 1000 wide: 1048 wide, the right edge the page's.
        let page = Rect::new(504.0, 41.0, 1000.0, 933.0);
        assert_eq!(fit(&page, Some(Size::new(1048.0, 640.0)), &p.area), Rect::new(456.0, 41.0, 1048.0, 933.0));
        // A minimum wider than the area: the area's width, from its left.
        assert_eq!(fit(&page, Some(Size::new(1600.2, 640.0)), &p.area), Rect::new(0.0, 41.0, 1512.0, 933.0));
        // Taller: down to the area's bottom at most.
        assert_eq!(fit(&page, Some(Size::new(900.0, 2000.0)), &p.area).height, 941.0);
        // The sidebar on the right (more of the area right of the page): the left edge the page's, what's wider under
        // the sidebar; wider than the area, the area's width from its left still.
        let right = Rect::new(8.0, 41.0, 1000.0, 933.0);
        assert!(sidebar_right(&right, &p.area) && !sidebar_right(&page, &p.area));
        assert_eq!(fit(&right, Some(Size::new(1048.0, 640.0)), &p.area), Rect::new(8.0, 41.0, 1048.0, 933.0));
        assert_eq!(fit(&right, Some(Size::new(1600.2, 640.0)), &p.area), Rect::new(0.0, 41.0, 1512.0, 933.0));
        // Hidden (the frame's sides alike): as before, the right edge the page's.
        let even = Rect::new(8.0, 41.0, 1496.0, 933.0);
        assert!(!sidebar_right(&even, &p.area));
    }

    #[test]
    fn near_holds_each_side_within_the_tolerance_the_edge_included() {
        let a = Rect::new(248.0, 41.0, 1256.0, 933.0);
        assert!(near(&a, &a, 0.0), "the same rect, no tolerance");
        // Exactly at the tolerance on each side: near; a hair past it, either way: not.
        for (dx, dy, dw, dh) in [(1.0, 0.0, 0.0, 0.0), (0.0, 1.0, 0.0, 0.0), (0.0, 0.0, 1.0, 0.0), (0.0, 0.0, 0.0, 1.0)]
        {
            let at = Rect::new(a.x + dx, a.y + dy, a.width + dw, a.height + dh);
            assert!(near(&a, &at, 1.0) && near(&at, &a, 1.0), "{at:?} at the edge");
            let past = Rect::new(a.x + dx * 1.01, a.y + dy * 1.01, a.width + dw * 1.01, a.height + dh * 1.01);
            assert!(!near(&a, &past, 1.0), "{past:?} past the edge");
            let below = Rect::new(a.x - dx * 1.01, a.y - dy * 1.01, a.width - dw * 1.01, a.height - dh * 1.01);
            assert!(!near(&a, &below, 1.0), "{below:?} past the edge the other way");
        }
        // The tolerances the Mac uses: 1 (the default), 2 (Margin's window's corners), 4 (a twin).
        let b = Rect::new(250.0, 43.0, 1254.0, 931.0);
        assert!(!near(&a, &b, 1.0) && near(&a, &b, 2.0) && near(&a, &b, 4.0));
        // Zero-size rects: each side compared as it is, nothing dropped.
        assert!(near(&Rect::ZERO, &Rect::ZERO, 0.0));
        assert!(near(&Rect::ZERO, &Rect::new(1.0, 1.0, 1.0, 1.0), 1.0));
        assert!(!near(&Rect::ZERO, &Rect::new(0.0, 0.0, 0.0, 1.5), 1.0));
        assert!(near(&Rect::new(10.0, 10.0, 0.0, 0.0), &Rect::new(10.5, 9.5, 0.0, 0.0), 1.0), "two points");
        // Touching rects (one's max edge the other's min): apart by their origins.
        let left = Rect::new(0.0, 0.0, 100.0, 100.0);
        assert!(!near(&left, &Rect::new(100.0, 0.0, 100.0, 100.0), 4.0));
        assert!(!near(&left, &Rect::new(0.0, 100.0, 100.0, 100.0), 4.0));
        // A negative tolerance: nothing is near, not even itself; NaN: never near.
        assert!(!near(&a, &a, -1.0));
        assert!(!near(&a, &Rect::new(f64::NAN, 41.0, 1256.0, 933.0), 1.0));
    }

    // The UI's copy (a stacked split's band above a Safari pane) kept equal until the build writes it out.
    #[test]
    fn the_uis_toolbar_room_is_the_cores() {
        let split = include_str!("../../../ui/behaviors/split.ts");
        assert!(split.contains(&format!("export const SAFARI_TOOLBAR = {};", TOOLBAR_ROOM as i64)));
    }

    #[test]
    fn edges_round_trip() {
        let e = Edges { left: 248.0, right: 8.0, top: 8.0, bottom: 8.0 };
        let frame = Rect::new(0.0, 33.0, 1512.0, 949.0);
        assert_eq!(e.outset(&e.inset(&frame)), frame);
        assert_eq!(e.text(), "248/8/8/8");
        assert!(!Edges { left: -1.0, ..Edges::ZERO }.usable());
        assert!(!Edges { top: f64::NAN, ..Edges::ZERO }.usable());
    }
}
