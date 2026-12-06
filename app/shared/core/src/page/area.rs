//! The page area (MarginWindow.swift's `MarginWindowGeometry.measuredAt`/`pageRect`, MarginWindowController's
//! `narrowed`, `hostedPlacement`, `idlePlacement`, `paneLayout`; docs/CORE-REFACTOR.md step 3 parts 7 and 11): where
//! `<m-page>` sits on the screen, from the page's layout and the window's content (top left, the window server's
//! points), with CGRect's edges.

use crate::geometry::Rect;
use crate::host::layout::Placement;
use crate::passthrough::{Cg, Edges, PassThrough, SlotInsets};
use crate::protocol::PageLayout;

/// The layout's insets and radius as the slot reads them.
pub fn insets(l: &PageLayout) -> SlotInsets {
    SlotInsets { left: l.left, top: l.top, right: l.right, bottom: l.bottom, radius: l.radius }
}

/// Whether a layout was measured at the content's present size (`measuredAt`: one from before a resize is followed by
/// the right one): within a point each way.
pub fn measured_at(width: f64, height: f64, content: &Rect) -> bool {
    (width - content.width).abs() < 1.0 && (height - content.height).abs() < 1.0
}

/// The page area on the screen (`pageRect`): the content less the layout's insets; None until the layout is one
/// measured at the content's size, or if it leaves no area.
pub fn page_rect(insets: SlotInsets, width: f64, height: f64, content: Rect) -> Option<Rect> {
    if !measured_at(width, height, &content) {
        return None;
    }
    let r = PassThrough::slot_rect::<Cg>(content, insets);
    (r.width > 0.0 && r.height > 0.0).then_some(r)
}

/// In full screen and narrower than its display (`narrowed`: laid out as a split's half for a moment by a tile change
/// in its Space).
pub fn narrowed(full_screen: bool, content: &Rect, display: Option<&Rect>) -> bool {
    let Some(d) = display.filter(|_| full_screen) else { return false };
    Cg::standard(content).width < Cg::standard(d).width - 2.0
}

/// A split's panes on the screen (`paneLayout`): each `<m-pane>` box moved into the content, at whole points, each
/// edge rounded on its own (a window is placed at whole points, and the gap stays the gap).
pub fn pane_rect(pane: &Rect, content: &Rect) -> Rect {
    let c = Cg::standard(content);
    let r = Cg::offset(pane, c.min_x(), c.min_y());
    let (x0, y0) = (r.min_x().round(), r.min_y().round());
    Rect::new(x0, y0, r.max_x().round() - x0, r.max_y().round() - y0)
}

/// A pane's rect held with at least a point on the content: one wholly past its edge (the Library's slide moves the
/// page area right, keeping its width, and a split's later panes with it) moved back until a point of it is on, its
/// size kept. A full-screen window's tile in Margin's Space can't be wholly off the display (host/layout.rs `tile`):
/// sent there, Music's pane fell out of full screen into window mode and its own Space's end showed the Desktop
/// (2026-12-06 17:07:52). The point it keeps lies under Margin's window, outside the page area's hole.
pub fn held_on(r: &Rect, content: &Rect) -> Rect {
    let c = Cg::standard(content);
    let along = |start: f64, size: f64, lo: f64, hi: f64| start.min(hi - 1.0).max(lo - size + 1.0);
    Rect::new(along(r.x, r.width, c.min_x(), c.max_x()), along(r.y, r.height, c.min_y(), c.max_y()), r.width, r.height)
}

/// Where the hosted window goes while hosting (`hostedPlacement`): the page area from a layout its page measured
/// hosting (or with the sidebar alone), in full screen at its size, and the display's frame its own Space lays it
/// out in (`display`: none, the zero rect). None until then, and while the window is narrowed.
pub fn hosted_placement(
    hosting: bool,
    full_screen: bool,
    layout: Option<&PageLayout>,
    content: Rect,
    display: Option<Rect>,
) -> Option<Placement> {
    let l = layout?;
    if !hosting || !full_screen || l.mode != "fullscreen" || !(l.hosted || l.outside) {
        return None;
    }
    if narrowed(full_screen, &content, display.as_ref()) {
        return None;
    }
    let page = page_rect(insets(l), l.width, l.height, content)?;
    Some(Placement { page, area: content, display: display.unwrap_or(Rect::ZERO) })
}

/// Where the hosted window goes in a window that hosts as it is (Windows: windowed or maximized, its theme's own window
/// buttons kept; there's no full screen of the Mac's kind to wait for): the page area from a layout its page measured
/// hosting (or with the sidebar alone) at the content's size, in whatever mode. None until then.
pub fn hosted_placement_as_it_is(hosting: bool, layout: Option<&PageLayout>, content: Rect) -> Option<Placement> {
    let l = layout?;
    if !hosting || !(l.hosted || l.outside) {
        return None;
    }
    let page = page_rect(insets(l), l.width, l.height, content)?;
    Some(Placement { page, area: content, display: Rect::ZERO })
}

/// The page area as its page draws it now, not hosting (`idlePlacement`: the launcher's layout), in full screen at its
/// size: where a browser's window made ready out of sight is placed. None until measured.
pub fn idle_placement(full_screen: bool, layout: Option<&PageLayout>, content: Rect) -> Option<Placement> {
    let l = layout?;
    if !full_screen || l.mode != "fullscreen" || !measured_at(l.width, l.height, &content) {
        return None;
    }
    let page = page_rect(insets(l), l.width, l.height, content)?;
    Some(Placement { page, area: content, display: Rect::ZERO })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn layout(l: f64, t: f64, r: f64, b: f64, w: f64, h: f64) -> PageLayout {
        PageLayout {
            left: l,
            top: t,
            right: r,
            bottom: b,
            radius: 10.0,
            radii: vec![10.0; 4],
            width: w,
            height: h,
            mode: "fullscreen".into(),
            hosted: true,
            ..PageLayout::default()
        }
    }

    #[test]
    fn the_page_area() {
        // (margin-window-tests.swift's.)
        let windowed = Rect::new(100.0, 200.0, 1200.0, 800.0);
        let sidebar = layout(260.0, 8.0, 8.0, 8.0, 1200.0, 800.0);
        assert_eq!(page_rect(insets(&sidebar), 1200.0, 800.0, windowed), Some(Rect::new(360.0, 208.0, 932.0, 784.0)));
        let display = Rect::new(0.0, 0.0, 1512.0, 982.0);
        assert_eq!(page_rect(insets(&sidebar), 1200.0, 800.0, display), None, "a layout from before: no area yet");
        assert!(page_rect(insets(&sidebar), 1200.4, 799.6, windowed).is_some(), "half a point off still counts");
        assert_eq!(page_rect(insets(&layout(700.0, 0.0, 600.0, 0.0, 1200.0, 800.0)), 1200.0, 800.0, windowed), None);
        let full = layout(248.0, 8.0, 8.0, 8.0, 1512.0, 982.0);
        let p = hosted_placement(true, true, Some(&full), display, Some(display));
        assert_eq!(p.map(|p| (p.page, p.display)), Some((Rect::new(248.0, 8.0, 1256.0, 966.0), display)));
        assert_eq!(hosted_placement(false, true, Some(&full), display, Some(display)), None, "not hosting");
        assert_eq!(hosted_placement(true, false, Some(&full), display, Some(display)), None, "windowed");
        let launcher = PageLayout { hosted: false, ..full.clone() };
        assert_eq!(
            hosted_placement(true, true, Some(&launcher), display, Some(display)),
            None,
            "the launcher's layout"
        );
        let half = Rect::new(0.0, 0.0, 756.0, 982.0);
        assert_eq!(hosted_placement(true, true, Some(&full), half, Some(display)), None, "narrowed");
        assert_eq!(hosted_placement(true, true, Some(&full), display, None).map(|p| p.display), Some(Rect::ZERO));
        assert_eq!(
            idle_placement(true, Some(&launcher), display).map(|p| p.page),
            Some(Rect::new(248.0, 8.0, 1256.0, 966.0))
        );
        assert_eq!(idle_placement(true, Some(&launcher), windowed), None, "measured at another size");
        assert_eq!(
            pane_rect(&Rect::new(0.4, 0.5, 620.4, 965.5), &Rect::new(248.0, 8.0, 1.0, 1.0)),
            Rect::new(248.0, 9.0, 621.0, 965.0)
        );
        // The Library's slide, 2026-12-06: Reminders' pane at 1456 (partly on: as it is), Music's at 1730 (wholly past
        // the display's 1512: moved back to keep a point on, its size kept).
        let screen = Rect::new(0.0, 0.0, 1512.0, 982.0);
        let on = Rect::new(1456.0, 41.0, 266.0, 933.0);
        assert_eq!(held_on(&on, &screen), on, "partly on: as it is");
        assert_eq!(held_on(&Rect::new(1730.0, 41.0, 980.0, 933.0), &screen), Rect::new(1511.0, 41.0, 980.0, 933.0));
        assert_eq!(held_on(&Rect::new(-1200.0, 41.0, 980.0, 933.0), &screen), Rect::new(-979.0, 41.0, 980.0, 933.0));
        assert_eq!(held_on(&Rect::new(100.0, 1200.0, 500.0, 400.0), &screen), Rect::new(100.0, 981.0, 500.0, 400.0));
        assert_eq!(held_on(&Rect::new(1512.0, 41.0, 980.0, 933.0), &screen).x, 1511.0, "at the edge: off, held");
        assert_eq!(held_on(&Rect::new(1511.0, 41.0, 980.0, 933.0), &screen).x, 1511.0, "a point on: as it is");
    }

    #[test]
    fn a_window_that_hosts_as_it_is_has_its_page_area_in_any_mode() {
        // (Windows: Margin's window hosts windowed or maximized, the theme's own window buttons kept.)
        let windowed = Rect::new(0.0, 0.0, 1200.0, 800.0);
        let l = PageLayout { mode: "windowed".into(), ..layout(260.0, 48.0, 8.0, 8.0, 1200.0, 800.0) };
        assert_eq!(hosted_placement(true, false, Some(&l), windowed, None), None, "the Mac's: full screen only");
        let p = hosted_placement_as_it_is(true, Some(&l), windowed);
        assert_eq!(
            p.map(|p| (p.page, p.area, p.display)),
            Some((Rect::new(260.0, 48.0, 932.0, 744.0), windowed, Rect::ZERO))
        );
        assert_eq!(hosted_placement_as_it_is(false, Some(&l), windowed), None, "not hosting");
        let launcher = PageLayout { hosted: false, ..l.clone() };
        assert_eq!(hosted_placement_as_it_is(true, Some(&launcher), windowed), None, "the launcher's layout");
        let before = Rect::new(0.0, 0.0, 1000.0, 800.0);
        assert_eq!(hosted_placement_as_it_is(true, Some(&l), before), None, "measured at another size");
    }
}
