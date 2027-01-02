//! Where a hosted window goes (Host.swift `HostPlacement`): the page area of Margin's
//! window, the display's area it sits in, and where a window goes that can't be its page's size. Top-left
//! coordinates in points, as the window server's bounds. Pure: the same placement always gives the same answer,
//! never read back from windows' bounds.

use serde::{Deserialize, Serialize};

use crate::geometry::Rect;

/// A visible host's role in Margin's page area (docs/PEEK-SPLIT.md "Words").
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub enum Role {
    #[default]
    Main,
    Pane,
    Card,
}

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
/// around it); `area`, the display's full-screen area (its frame below the camera housing); `display`, that display's
/// whole frame (zero: not known).
#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Placement {
    pub page: Rect,
    pub area: Rect,
    #[serde(default)]
    pub display: Rect,
}

impl Placement {
    pub const ZERO: Placement = Placement { page: Rect::ZERO, area: Rect::ZERO, display: Rect::ZERO };
}

/// Four edges, in points: a window's own borders, what of it lies past its page (Windows: hosting.rs).
#[derive(Clone, Copy, Debug, Default, PartialEq, Serialize, Deserialize)]
pub struct Edges {
    pub left: f64,
    pub right: f64,
    pub top: f64,
    pub bottom: f64,
}

impl Edges {
    pub const ZERO: Edges = Edges { left: 0.0, right: 0.0, top: 0.0, bottom: 0.0 };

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
}

/// Where a window that can't be smaller than `min` goes for a page area: the page area itself when it's at least
/// that big; else that minimum (within the area), its top the page area's and its edge away from Margin's sidebar the
/// page area's, what's wider lying under the sidebar (`sidebar_right`: the side with more of the area beside the page,
/// the sidebar on the left or the right, Settings › Appearance). Never a size the window can't take.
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
    fn a_window_in_its_page_area() {
        let page = Rect::new(240.0, 41.0, 1264.0, 933.0);
        // Centred at whole points (half away from zero), never past the page's top left.
        assert_eq!(inside(&page, Size::new(600.0, 400.0)), Rect::new(572.0, 308.0, 600.0, 400.0));
        assert_eq!(inside(&page, Size::new(601.0, 401.0)), Rect::new(572.0, 307.0, 601.0, 401.0), "571.5 → 572, 307.0");
        assert_eq!(inside(&page, Size::new(2000.0, 1000.0)), Rect::new(240.0, 41.0, 2000.0, 1000.0));
        assert_eq!(inside(&Rect::ZERO, Size::new(0.0, 0.0)), Rect::ZERO);
    }

    fn kit() -> Placement {
        Placement {
            page: Rect::new(248.0, 41.0, 1256.0, 933.0),
            area: Rect::new(0.0, 33.0, 1512.0, 949.0),
            display: Rect::new(0.0, 0.0, 1512.0, 982.0),
        }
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
    }
}
