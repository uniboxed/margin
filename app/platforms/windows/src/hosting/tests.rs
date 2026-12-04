//! The Windows adapter against a simulated Windows: windows with Windows' invisible borders, minimum sizes, fixed sizes,
//! the z-order against Margin's window, the taskbar, elevated processes, minimize and maximize, windows that go.

use std::collections::{BTreeMap, BTreeSet};

use margin_core::geometry::Rect;
use margin_core::host::driver::{Applied, Driver};
use margin_core::host::layout::{Edges, Size};
use margin_core::host::reconciler::{Correction, Desired, OFF_SCREEN_AFTER, STRAY_AFTER, Situation, step};

use super::*;
use crate::marker::{Kept, Show};

pub(crate) const MARGIN: Hwnd = 1;
pub(crate) const AREA: Rect = Rect::new(0.0, 0.0, 1920.0, 1040.0);
const PAGE: Rect = Rect::new(300.0, 50.0, 1600.0, 980.0);
/// Windows 10/11's invisible resize borders: 7 px left, right and bottom, none at the top.
const BORDERS: Edges = Edges { left: 7.0, right: 7.0, top: 0.0, bottom: 7.0 };

#[derive(Clone, Debug)]
pub(crate) struct SimWin {
    pub(crate) pid: u32,
    pub(crate) visible: bool,
    pub(crate) minimized: bool,
    pub(crate) maximized: bool,
    /// Its visible frame.
    pub(crate) bounds: Rect,
    pub(crate) resizable: bool,
    pub(crate) min: Option<Size>,
    pub(crate) above_margin: bool,
    /// Another app's window between Margin's and it in the z-order.
    pub(crate) between: bool,
    pub(crate) taskbar: bool,
    /// Its DPI (the monitor it's on): a per-monitor-aware window taken to another is scaled by the ratio as it crosses,
    /// its minimum with it (an app's minimum is in its own units).
    pub(crate) dpi: u32,
    /// Restored and placed in one call, it reads back this much larger once (Windows' restore of a maximized window:
    /// seen on the PC, 4 × 15 px), as if its maximized frame's borders were still in it.
    pub(crate) restore_overhang: Option<Size>,
}

#[derive(Default)]
pub(crate) struct Sim {
    pub(crate) windows: BTreeMap<Hwnd, SimWin>,
    pub(crate) elevated: BTreeSet<u32>,
    pub(crate) calls: Calls,
    /// The z-order front to back, Margin's window (`MARGIN`) among them, where a test models it (empty: each window's
    /// own flags, `above_margin` and `between`).
    pub(crate) order: Vec<Hwnd>,
    /// Two monitors at different DPIs where a test models them: the second's left edge, each one's DPI.
    pub(crate) monitors: Option<(f64, u32, u32)>,
    /// Windows being destroyed (the person closed them): gone by the time a placement asks for them.
    pub(crate) closing: BTreeSet<Hwnd>,
    /// Margin's window on a virtual desktop that isn't the one shown now.
    pub(crate) margin_away: bool,
    /// The windows the adapter said are no longer hosts' (`forget`), in order.
    pub(crate) forgotten: Vec<Hwnd>,
}

impl Sim {
    pub(crate) fn with(window: Hwnd, pid: u32, bounds: Rect) -> Sim {
        let mut s = Sim::default();
        s.add(window, pid, bounds);
        s
    }
    pub(crate) fn add(&mut self, window: Hwnd, pid: u32, bounds: Rect) {
        self.windows.insert(
            window,
            SimWin {
                pid,
                visible: true,
                minimized: false,
                maximized: false,
                bounds,
                resizable: true,
                min: None,
                above_margin: true,
                between: false,
                taskbar: true,
                dpi: 96,
                restore_overhang: None,
            },
        );
    }
    fn count(&mut self, what: &'static str) {
        *self.calls.entry(what).or_default() += 1;
    }
    pub(crate) fn win(&mut self, w: Hwnd) -> &mut SimWin {
        self.windows.get_mut(&w).unwrap_or_else(|| panic!("no window {w}"))
    }
    fn at(&self, w: Hwnd) -> Option<usize> {
        self.order.iter().position(|x| *x == w)
    }
    /// Directly under Margin's window in the modelled order, as SetWindowPos puts it: the ones below move down.
    fn under_margin_now(&mut self, w: Hwnd) {
        self.under_now(w, MARGIN);
    }
    /// Directly under `after` in the modelled order.
    fn under_now(&mut self, w: Hwnd, after: Hwnd) {
        if let Some(i) = self.at(w) {
            self.order.remove(i);
            let m = self.at(after).map_or(0, |m| m + 1);
            self.order.insert(m, w);
        }
    }
}

impl WinOs for Sim {
    fn facts(&self, window: Hwnd, pid: u32, _margin: Hwnd) -> WindowFacts {
        let Some(w) = self.windows.get(&window) else { return WindowFacts::default() };
        WindowFacts {
            exists: w.pid == pid,
            running: w.pid == pid,
            visible: w.visible,
            minimized: w.minimized,
            maximized: w.maximized,
            bounds: w.bounds,
            outer: BORDERS.outset(&w.bounds),
            resizable: w.resizable,
            above_margin: match (self.at(window), self.at(MARGIN)) {
                (Some(i), Some(m)) => i < m && w.visible,
                _ => w.above_margin && w.visible,
            },
            under_margin: match (self.at(window), self.at(MARGIN)) {
                (Some(i), Some(m)) => i == m + 1 && w.visible,
                _ => !w.above_margin && !w.between && w.visible,
            },
            dpi: w.dpi,
        }
    }
    fn place(&mut self, window: Hwnd, outer: Rect, _margin: Hwnd, restore: bool) -> bool {
        self.count("place");
        if self.closing.remove(&window) {
            self.windows.remove(&window);
            return false;
        }
        let elevated = self.windows.get(&window).is_some_and(|w| self.elevated.contains(&w.pid));
        let monitors = self.monitors;
        let Some(w) = self.windows.get_mut(&window) else { return false };
        if elevated {
            return false;
        }
        let overhang = if restore && w.maximized { w.restore_overhang } else { None };
        if restore {
            w.minimized = false;
            w.maximized = false;
        }
        w.visible = true;
        w.above_margin = false;
        w.between = false;
        // SetWindowPos sizes any window, a sizing border or not (seen on Windows 11: Character Map, no WS_THICKFRAME,
        // took the page area's size); only an app's own minimum holds it larger.
        let asked = BORDERS.inset(&outer);
        let dpi = monitors.map_or(w.dpi, |(edge, first, second)| if asked.x >= edge { second } else { first });
        if dpi != w.dpi {
            // Taken across to a monitor at another scale: Windows scales it by the ratio, its minimum with it.
            let k = f64::from(dpi) / f64::from(w.dpi);
            w.dpi = dpi;
            w.min = w.min.map(|m| Size::new(m.width * k, m.height * k));
            w.bounds = Rect::new(asked.x, asked.y, asked.width * k, asked.height * k);
            self.under_margin_now(window);
            return true;
        }
        let min = w.min.unwrap_or_default();
        let over = overhang.unwrap_or_default();
        w.bounds = Rect::new(
            asked.x,
            asked.y,
            asked.width.max(min.width) + over.width,
            asked.height.max(min.height) + over.height,
        );
        self.under_margin_now(window);
        true
    }
    fn hide(&mut self, window: Hwnd) -> bool {
        self.count("hide");
        self.windows.get_mut(&window).map(|w| w.visible = false).is_some()
    }
    fn unhide(&mut self, window: Hwnd) -> bool {
        self.count("unhide");
        self.windows.get_mut(&window).map(|w| w.visible = true).is_some()
    }
    fn restore(&mut self, window: Hwnd) {
        self.count("restore");
        let elevated = self.windows.get(&window).is_some_and(|w| self.elevated.contains(&w.pid));
        if let Some(w) = self.windows.get_mut(&window).filter(|_| !elevated) {
            w.minimized = false;
        }
    }
    fn lift(&mut self, window: Hwnd, _margin: Hwnd) -> bool {
        self.count("lift");
        self.windows
            .get_mut(&window)
            .map(|w| {
                w.visible = true;
                w.above_margin = true;
            })
            .is_some()
    }
    fn under_hosts(&self, window: Hwnd, _margin: Hwnd, hosts: &[Hwnd]) -> bool {
        let (Some(i), Some(m)) = (self.at(window), self.at(MARGIN)) else {
            return self.windows.get(&window).is_some_and(|w| !w.above_margin && !w.between && w.visible);
        };
        i > m && self.order[m + 1..i].iter().all(|x| hosts.contains(x))
    }
    fn restack(&mut self, window: Hwnd, after: Hwnd) -> bool {
        self.count("restack");
        self.under_now(window, after);
        self.windows
            .get_mut(&window)
            .map(|w| {
                w.above_margin = false;
                w.between = false;
            })
            .is_some()
    }
    fn taskbar(&mut self, window: Hwnd, shown: bool) -> bool {
        self.count(if shown { "taskbar on" } else { "taskbar off" });
        self.windows.get_mut(&window).map(|w| w.taskbar = shown).is_some()
    }
    fn placement(&self, window: Hwnd) -> Option<Kept> {
        let w = self.windows.get(&window)?;
        let show = if w.maximized {
            Show::Maximized
        } else if w.minimized {
            Show::Minimized
        } else if w.visible {
            Show::Normal
        } else {
            Show::Hidden
        };
        Some(Kept { normal: w.bounds, show })
    }
    fn set_placement(&mut self, window: Hwnd, kept: &Kept) -> bool {
        self.count("set placement");
        let Some(w) = self.windows.get_mut(&window) else { return false };
        w.bounds = kept.normal;
        w.maximized = kept.show == Show::Maximized;
        w.minimized = kept.show == Show::Minimized;
        w.visible = kept.show != Show::Hidden;
        true
    }
    fn close(&mut self, window: Hwnd) -> bool {
        self.count("close");
        self.windows.remove(&window).is_some()
    }
    fn reveal(&mut self, window: Hwnd) -> bool {
        self.count("reveal");
        self.windows
            .get_mut(&window)
            .map(|w| {
                w.visible = true;
                w.minimized = false;
                w.above_margin = true;
            })
            .is_some()
    }
    fn higher_integrity(&self, pid: u32) -> Option<bool> {
        Some(self.elevated.contains(&pid))
    }
    fn margin_on_desktop(&self, _margin: Hwnd) -> bool {
        !self.margin_away
    }
    fn forget(&mut self, window: Hwnd) {
        self.forgotten.push(window);
    }
    fn started(&self, pid: u32) -> Option<u64> {
        Some(pid as u64 * 1000)
    }
}

fn hosting(sim: Sim) -> Hosting<Sim> {
    Hosting::new(sim, MARGIN, AREA)
}

/// The driver's passes until nothing's left to do (at most 20), the shell's look before each.
fn settle(d: &mut Driver, h: &mut Hosting<Sim>, t: &mut f64) -> Vec<(String, Correction, Applied)> {
    let mut passes = Vec::new();
    for _ in 0..20 {
        h.at(*t);
        h.observe();
        match d.reconcile(*t, h) {
            Some(p) => passes.push(p),
            None => return passes,
        }
        *t += 0.05;
    }
    panic!("never settled: {passes:?}");
}

fn host(id: &str, window: Hwnd, pid: u32) -> WinHost {
    WinHost::new(id, window, pid, "C:\\Windows\\notepad.exe", WinRoute::Window)
}

#[test]
fn hosted_at_its_rect_under_margins_window_its_taskbar_button_gone_then_settled() {
    let mut h = hosting(Sim::with(10, 42, Rect::new(100.0, 100.0, 800.0, 600.0)));
    h.host(host("app:notepad", 10, 42)).unwrap_or_else(|e| panic!("{e:?}"));
    h.set_rect("app:notepad", Some(PAGE));
    let (mut d, mut t) = (Driver::new(), 0.0);
    d.shown("app:notepad");
    let passes = settle(&mut d, &mut h, &mut t);
    assert_eq!(passes.iter().map(|p| p.1.clone()).collect::<Vec<_>>(), vec![Correction::FrameWindow]);
    let w = &h.os.windows[&10];
    assert_eq!(w.bounds, PAGE, "its visible frame exactly the page area (its invisible borders outside it)");
    assert!(!w.above_margin && !w.taskbar && w.visible);
    assert_eq!(h.os.calls.get("place"), Some(&1));
    assert_eq!(settle(&mut d, &mut h, &mut t), vec![], "nothing more: no poll, no second placing");
    // As found first, for the give-back.
    assert_eq!(h.hosts[0].kept, Some(Kept { normal: Rect::new(100.0, 100.0, 800.0, 600.0), show: Show::Normal }));
}

#[test]
fn off_screen_by_the_cores_count_one_final_read_past_the_late_watch_never_minimized() {
    let mut h = hosting(Sim::with(10, 42, PAGE));
    h.host(host("app:notepad", 10, 42)).unwrap_or_else(|e| panic!("{e:?}"));
    h.set_rect("app:notepad", Some(PAGE));
    let (mut d, mut t) = (Driver::new(), 0.0);
    settle(&mut d, &mut h, &mut t);
    let off = |h: &mut Hosting<Sim>, at: f64| {
        h.at(at);
        h.observe();
        h.hosts[0].off_screen_reads
    };
    h.os.win(10).visible = false;
    assert_eq!(off(&mut h, 1.0), 0, "within its show's late watch: waited for");
    assert_eq!(off(&mut h, LATE_WATCH + 0.1), OFF_SCREEN_AFTER, "past it: one read is enough (final)");
    h.os.win(10).visible = true;
    assert_eq!(off(&mut h, LATE_WATCH + 0.2), 0, "on screen again: none");
    h.os.win(10).minimized = true;
    assert_eq!(off(&mut h, LATE_WATCH + 0.3), 0, "minimized by the person: never counted");
}

#[test]
fn a_parked_window_seen_on_screen_by_the_cores_count_one_final_read_never_less_than_it_was() {
    let mut h = hosting(Sim::with(10, 42, PAGE));
    h.host(host("app:notepad", 10, 42)).unwrap_or_else(|e| panic!("{e:?}"));
    h.set_rect("app:notepad", Some(PAGE));
    let (mut d, mut t) = (Driver::new(), 0.0);
    settle(&mut d, &mut h, &mut t);
    h.set_rect("app:notepad", None);
    let stray = |h: &mut Hosting<Sim>| {
        h.observe();
        h.hosts[0].stray_reads
    };
    assert_eq!(stray(&mut h), 0, "parked and hidden: none");
    h.os.win(10).visible = true;
    assert_eq!(stray(&mut h), STRAY_AFTER, "seen on screen: one read is enough (final)");
    h.hosts[0].stray_reads = STRAY_AFTER + 3;
    assert_eq!(stray(&mut h), STRAY_AFTER + 3, "never less than it was");
    h.os.win(10).minimized = true;
    assert_eq!(stray(&mut h), 0, "minimized: not on screen, none");
}

#[test]
fn revealed_where_it_is_in_front_its_taskbar_button_back_and_no_longer_a_host() {
    let mut h = hosting(Sim::with(10, 42, PAGE));
    h.host(host("app:notepad", 10, 42)).unwrap_or_else(|e| panic!("{e:?}"));
    h.set_rect("app:notepad", Some(PAGE));
    let (mut d, mut t) = (Driver::new(), 0.0);
    settle(&mut d, &mut h, &mut t);
    assert!(h.reveal("app:notepad", 10));
    let w = &h.os.windows[&10];
    assert_eq!((w.bounds, w.visible, w.above_margin, w.taskbar), (PAGE, true, true, true), "in place, in front");
    assert!(h.get("app:notepad").is_none(), "no longer a host");
    assert_eq!(h.os.forgotten, vec![10], "nothing kept about it");
    assert_eq!(h.os.calls.get("set placement"), None, "never put back where it was found");
    // Nothing of Margin's moves it again: no restack under Margin's window, no stray parked again.
    assert_eq!(h.keep_order(false), 0);
    h.observe();
    assert!(h.os.windows[&10].visible && h.os.windows[&10].above_margin);
    // (Given back already, as a close's give-back does first: revealed all the same.)
    let mut h = hosting(Sim::with(10, 42, PAGE));
    h.os.win(10).visible = false;
    assert!(h.reveal("app:notepad", 10), "not hosted: still revealed");
    assert!(h.os.windows[&10].visible);
}

#[test]
fn parked_hidden_and_shown_again() {
    let mut h = hosting(Sim::with(10, 42, PAGE));
    h.host(host("app:notepad", 10, 42)).unwrap_or_else(|e| panic!("{e:?}"));
    h.set_rect("app:notepad", Some(PAGE));
    let (mut d, mut t) = (Driver::new(), 0.0);
    settle(&mut d, &mut h, &mut t);
    // Parked: hidden at once; a window its app shows again is parked again.
    h.set_rect("app:notepad", None);
    assert_eq!(h.desired("app:notepad"), Desired::Parked);
    assert!(!h.os.windows[&10].visible, "hidden as it's parked, nothing waited for");
    h.os.win(10).visible = true;
    let passes = settle(&mut d, &mut h, &mut t);
    assert_eq!(passes.last().map(|p| p.1.clone()), Some(Correction::ParkAgain), "{passes:?}");
    assert!(!h.os.windows[&10].visible);
    // Shown again at another rect (a pane).
    let pane = Rect::new(300.0, 50.0, 790.0, 980.0);
    h.set_rect("app:notepad", Some(pane));
    d.shown("app:notepad");
    settle(&mut d, &mut h, &mut t);
    assert_eq!(h.os.windows[&10].bounds, pane);
    assert!(h.os.windows[&10].visible);
}

#[test]
fn a_click_in_the_hole_is_put_back_under_every_time_an_apps_own_raising_is_a_loop_stopped_at_the_third() {
    let mut h = hosting(Sim::with(10, 42, PAGE));
    h.host(host("app:notepad", 10, 42)).unwrap_or_else(|e| panic!("{e:?}"));
    h.set_rect("app:notepad", Some(PAGE));
    let (mut d, mut t) = (Driver::new(), 0.0);
    settle(&mut d, &mut h, &mut t);
    for i in 0..6 {
        h.os.win(10).above_margin = true;
        h.at(10.0 + i as f64 * 0.3);
        assert_eq!(h.keep_order(true), 1, "the person's click {i}: under Margin's window again");
    }
    assert!(h.events.is_empty());
    assert_eq!(h.keep_order(false), 0, "nothing in front: nothing done");
    for i in 0..4 {
        h.os.win(10).above_margin = true;
        h.at(20.0 + i as f64 * 0.3);
        h.keep_order(false);
    }
    assert_eq!(h.os.calls.get("restack"), Some(&8), "six clicks and two of the app's own, the third stopped");
    assert!(matches!(&h.events[..], [Event::Stopped { host, .. }] if host == "app:notepad"), "{:?}", h.events);
}

#[test]
fn a_host_another_window_came_between_is_put_back_directly_under_margins() {
    // Seen on Windows 11: Notepad's taskbar button raised it over Margin's window and the host, then Margin's own button
    // raised only Margin's: Notepad stayed between them, the host hidden under it.
    let mut h = hosting(Sim::with(10, 42, PAGE));
    h.host(host("app:charmap", 10, 42)).unwrap_or_else(|e| panic!("{e:?}"));
    h.set_rect("app:charmap", Some(PAGE));
    let (mut d, mut t) = (Driver::new(), 0.0);
    settle(&mut d, &mut h, &mut t);
    h.os.win(10).between = true;
    h.at(10.0);
    assert_eq!(h.keep_order(true), 1, "under Margin's window again, directly");
    assert!(!h.os.windows[&10].between);
    assert_eq!(h.keep_order(false), 0, "directly under it: nothing done");
}

// A split's panes shown together: each under Margin's window with only the other between, in order as they are; put
// back one by one (each directly under Margin's), they'd push each other down until the loop guard left one in front
// (seen on the PC, 2026-12-01: "restack 3 times within 5 s: left in front" at every Edge split). Another app's window
// between still puts it back.
#[test]
fn a_splits_panes_one_under_another_under_margins_window_are_in_order() {
    let top = Rect::new(300.0, 50.0, 1600.0, 480.0);
    let bottom = Rect::new(300.0, 560.0, 1600.0, 470.0);
    let mut sim = Sim::with(10, 42, top);
    sim.add(11, 42, bottom);
    let mut h = hosting(sim);
    h.host(host("edge:p@a", 10, 42)).unwrap_or_else(|e| panic!("{e:?}"));
    h.host(host("edge:p@b", 11, 42)).unwrap_or_else(|e| panic!("{e:?}"));
    h.set_rect("edge:p@a", Some(top));
    h.set_rect("edge:p@b", Some(bottom));
    let (mut d, mut t) = (Driver::new(), 0.0);
    settle(&mut d, &mut h, &mut t);
    h.os.order = vec![MARGIN, 11, 10];
    for i in 0..6 {
        h.at(10.0 + f64::from(i));
        assert_eq!(h.keep_order(false), 0, "look {i}: in order, nothing restacked");
    }
    assert!(h.said.iter().all(|s| !s.contains("left in front")), "{:?}", h.said);
    // Another app's window between them: the one under it put back.
    h.os.order = vec![MARGIN, 11, 99, 10];
    assert_eq!(h.keep_order(false), 1);
    assert_eq!(h.os.order, vec![MARGIN, 10, 11, 99]);
}

// The card over its item (a layout's order, `front`: the card's in front): the card under Margin's window, the item
// under the card; the card fallen behind the item put back directly under Margin's, the item left; one put back behind
// goes directly under the one before it, never over it.
#[test]
fn a_card_kept_in_front_of_its_item_under_margins_window() {
    let page = Rect::new(300.0, 50.0, 1600.0, 980.0);
    let card = Rect::new(500.0, 200.0, 900.0, 600.0);
    let mut sim = Sim::with(10, 42, page);
    sim.add(11, 42, card);
    let mut h = hosting(sim);
    h.host(host("edge:p@a", 10, 42)).unwrap_or_else(|e| panic!("{e:?}"));
    h.host(host("edge:p#card", 11, 42)).unwrap_or_else(|e| panic!("{e:?}"));
    h.set_rect("edge:p@a", Some(page));
    h.set_rect("edge:p#card", Some(card));
    let (mut d, mut t) = (Driver::new(), 0.0);
    settle(&mut d, &mut h, &mut t);
    h.front = vec!["edge:p#card".into(), "edge:p@a".into()];
    h.os.order = vec![MARGIN, 10, 11];
    h.at(10.0);
    assert_eq!(h.keep_order(false), 1);
    assert_eq!(h.os.order, vec![MARGIN, 11, 10], "the card in front of its item");
    assert_eq!(h.keep_order(false), 0, "in order: nothing more");
    // (The item fallen in front of Margin's window: put back under the card, never over it.)
    h.os.order = vec![10, MARGIN, 11];
    h.at(11.0);
    assert_eq!(h.keep_order(false), 1);
    assert_eq!(h.os.order, vec![MARGIN, 11, 10]);
}

#[test]
fn the_person_minimizing_or_maximizing_the_hosted_window_is_margins_to_follow() {
    let mut h = hosting(Sim::with(10, 42, PAGE));
    h.host(host("app:notepad", 10, 42)).unwrap_or_else(|e| panic!("{e:?}"));
    h.set_rect("app:notepad", Some(PAGE));
    let (mut d, mut t) = (Driver::new(), 0.0);
    settle(&mut d, &mut h, &mut t);
    h.os.win(10).minimized = true;
    h.observe();
    h.observe();
    assert_eq!(h.events, vec![Event::MinimizeMargin { host: "app:notepad".into() }], "said once");
    // Margin's window minimizes too: parked, nothing brought back meanwhile.
    h.margin_minimized(true);
    assert_eq!(settle(&mut d, &mut h, &mut t), vec![]);
    // Restored: shown again, out of its minimize.
    h.margin_minimized(false);
    d.shown("app:notepad");
    settle(&mut d, &mut h, &mut t);
    assert!(!h.os.windows[&10].minimized && h.os.windows[&10].visible);
    assert_eq!(h.os.windows[&10].bounds, PAGE);
    // Maximized by the person: said; placed back (restored first) until the shell maximizes Margin's window.
    h.events.clear();
    h.os.win(10).maximized = true;
    h.os.win(10).bounds = AREA;
    let passes = settle(&mut d, &mut h, &mut t);
    assert_eq!(h.events, vec![Event::MaximizeMargin { host: "app:notepad".into() }]);
    assert_eq!(passes.iter().map(|p| p.1.clone()).collect::<Vec<_>>(), vec![Correction::FrameWindow]);
    assert!(!h.os.windows[&10].maximized);
    assert_eq!(h.os.windows[&10].bounds, PAGE);
}

// Maximized by the person (Win+↑), placed back restored first: the restore's read-back is a few pixels larger than
// asked, never its minimum. Placed again from what it reads restored, and nothing learned: a smaller place later (a
// split's pane) takes.
#[test]
fn a_maximized_window_restored_and_placed_learns_no_minimum_from_its_restore() {
    let mut sim = Sim::with(10, 42, PAGE);
    sim.win(10).restore_overhang = Some(Size::new(4.0, 15.0));
    let mut h = hosting(sim);
    let mut d = Driver::new();
    let mut t = 0.0;
    h.host(host("app:notepad", 10, 42)).unwrap_or_else(|e| panic!("{e:?}"));
    h.set_rect("app:notepad", Some(PAGE));
    d.shown("app:notepad");
    settle(&mut d, &mut h, &mut t);
    h.os.win(10).maximized = true;
    h.os.win(10).bounds = AREA;
    settle(&mut d, &mut h, &mut t);
    assert_eq!(h.os.windows[&10].bounds, PAGE, "at its place, the restore's overhang gone");
    assert_eq!(h.get("app:notepad").and_then(|x| x.min), None, "no minimum learned from the restore");
    let pane = Rect::new(PAGE.x, PAGE.y, PAGE.width / 2.0, PAGE.height);
    h.set_rect("app:notepad", Some(pane));
    d.shown("app:notepad");
    settle(&mut d, &mut h, &mut t);
    assert_eq!(h.os.windows[&10].bounds, pane, "a smaller place takes");
}

// A minimum learned on the try after a restore says the restore came first (the first try's, not the loop's last).
#[test]
fn a_minimum_learned_after_a_restore_says_so() {
    let mut sim = Sim::with(10, 42, PAGE);
    sim.win(10).min = Some(Size::new(1700.0, 500.0));
    let mut h = hosting(sim);
    let mut d = Driver::new();
    let mut t = 0.0;
    h.host(host("app:wide", 10, 42)).unwrap_or_else(|e| panic!("{e:?}"));
    h.os.win(10).maximized = true;
    h.os.win(10).bounds = AREA;
    h.set_rect("app:wide", Some(PAGE));
    d.shown("app:wide");
    settle(&mut d, &mut h, &mut t);
    let said: Vec<&String> = h.said.iter().filter(|l| l.contains("its minimum learned")).collect();
    assert!(said.len() == 1 && said[0].contains("restored first: true"), "{:?}", h.said);
}

#[test]
fn a_window_that_cant_be_that_small_at_its_minimum_and_one_that_cant_be_resized_centred() {
    let mut sim = Sim::with(10, 42, PAGE);
    sim.win(10).min = Some(Size::new(1800.0, 500.0));
    sim.add(20, 43, Rect::new(0.0, 0.0, 400.0, 300.0));
    sim.win(20).resizable = false;
    let mut h = hosting(sim);
    h.host(host("app:wide", 10, 42)).unwrap_or_else(|e| panic!("{e:?}"));
    h.host(host("app:calc", 20, 43)).unwrap_or_else(|e| panic!("{e:?}"));
    h.set_rect("app:wide", Some(PAGE));
    h.set_rect("app:calc", Some(PAGE));
    let (mut d, mut t) = (Driver::new(), 0.0);
    let passes = settle(&mut d, &mut h, &mut t);
    assert!(passes.len() <= 4, "learned from one read back each, placed again once: {passes:?}");
    let wide = h.os.windows[&10].bounds;
    assert_eq!(
        (wide.width, wide.max_x(), wide.y),
        (1800.0, PAGE.max_x(), PAGE.y),
        "right edge and top the page area's"
    );
    let calc = h.os.windows[&20].bounds;
    assert_eq!((calc.width, calc.height), (400.0, 300.0), "its own size");
    assert_eq!((calc.x, calc.y), (PAGE.x + 600.0, PAGE.y + 340.0), "centred in the page area");
    assert_eq!(settle(&mut d, &mut h, &mut t), vec![], "settled: no fight with what it holds");
}

/// Two monitors, the second (from x 1000) at 300%, the first at 200%.
fn two_scales(bounds: Rect) -> Sim {
    let mut sim = Sim::with(10, 42, bounds);
    sim.monitors = Some((1000.0, 192, 288));
    sim.win(10).dpi = 192;
    sim
}

#[test]
fn a_window_taken_to_a_monitor_at_another_scale_isnt_held_at_the_size_windows_scaled_it_to() {
    let mut h = hosting(two_scales(Rect::new(100.0, 100.0, 400.0, 300.0)));
    h.host(host("app:b", 10, 42)).unwrap_or_else(|e| panic!("{e:?}"));
    let (mut d, mut t) = (Driver::new(), 0.0);
    let there = Rect::new(1100.0, 100.0, 600.0, 400.0);
    h.set_rect("app:b", Some(there));
    d.shown("app:b");
    settle(&mut d, &mut h, &mut t);
    assert_eq!(h.os.windows[&10].bounds, there, "at its rect on the other monitor");
    assert_eq!(h.get("app:b").and_then(|x| x.min), None, "the crossing's scaled size isn't its minimum");
    let back = Rect::new(100.0, 100.0, 600.0, 200.0);
    h.set_rect("app:b", Some(back));
    d.shown("app:b");
    settle(&mut d, &mut h, &mut t);
    assert_eq!(h.os.windows[&10].bounds, back, "back on the first, at a rect smaller than the crossing's");
}

#[test]
fn a_minimum_learned_at_one_scale_follows_the_window_to_another() {
    let mut sim = two_scales(Rect::new(100.0, 100.0, 600.0, 500.0));
    sim.win(10).min = Some(Size::new(500.0, 400.0));
    let mut h = hosting(sim);
    h.host(host("app:b", 10, 42)).unwrap_or_else(|e| panic!("{e:?}"));
    let (mut d, mut t) = (Driver::new(), 0.0);
    h.set_rect("app:b", Some(Rect::new(100.0, 100.0, 300.0, 200.0)));
    d.shown("app:b");
    settle(&mut d, &mut h, &mut t);
    let b = h.os.windows[&10].bounds;
    assert_eq!((b.width, b.height), (500.0, 400.0), "at its minimum on the first");
    // (Wide enough that its minimum, kept to the pane's right edge, stays on the second monitor.)
    h.set_rect("app:b", Some(Rect::new(1100.0, 100.0, 800.0, 200.0)));
    d.shown("app:b");
    settle(&mut d, &mut h, &mut t);
    let b = h.os.windows[&10].bounds;
    assert_eq!((b.x, b.width, b.height), (1100.0, 800.0, 600.0), "its minimum height at 300%");
    h.set_rect("app:b", Some(Rect::new(100.0, 100.0, 300.0, 200.0)));
    d.shown("app:b");
    settle(&mut d, &mut h, &mut t);
    let b = h.os.windows[&10].bounds;
    assert_eq!((b.width, b.height), (500.0, 400.0), "its minimum at 200% again, not the one learned at 300%");
}

#[test]
fn a_browser_on_the_covered_route_its_toolbar_under_margins_window() {
    let mut h = hosting(Sim::with(10, 42, PAGE));
    let mut b = WinHost::new("chrome:p-1", 10, 42, "chrome.exe", WinRoute::Covered);
    b.insets = Edges { left: 0.0, right: 0.0, top: 86.0, bottom: 0.0 };
    b.made_by_margin = true;
    b.browser_window = Some(("chrome:p-1".into(), 77));
    h.host(b).unwrap_or_else(|e| panic!("{e:?}"));
    h.set_rect("chrome:p-1", Some(PAGE));
    let (mut d, mut t) = (Driver::new(), 0.0);
    settle(&mut d, &mut h, &mut t);
    assert_eq!(h.os.windows[&10].bounds, Rect::new(PAGE.x, PAGE.y - 86.0, PAGE.width, PAGE.height + 86.0));
    assert_eq!(h.hosts[0].kept, None, "Margin made it: nothing to put back");
    assert_eq!(h.give_back("chrome:p-1"), GaveBack::CloseByCopy { link: "chrome:p-1".into(), window_id: 77 });
    assert!(h.os.windows[&10].taskbar, "its taskbar button back");
}

#[test]
fn framed_placements_that_dont_hold_step_down_to_covered_which_holds() {
    // Chromium refitting its full-screen window to its monitor after each placing (the real-PC question, §4.4): two
    // placings that didn't hold by the next look, then the covered route, which holds (no full screen to refit).
    let mut h = hosting(Sim::with(10, 42, PAGE));
    h.host(WinHost::new("chrome:p-1", 10, 42, "chrome.exe", WinRoute::Framed)).unwrap_or_else(|e| panic!("{e:?}"));
    h.set_rect("chrome:p-1", Some(PAGE));
    let mut d = Driver::new();
    d.shown("chrome:p-1");
    let mut placings = 0;
    for i in 0..12 {
        let t = i as f64 * 0.3;
        h.at(t);
        h.observe();
        // (The shell, on a step down: a new route, so the guard's counts and the budgets start again, as the core's
        // own route change does: `guard.cleared`.)
        if h.events.iter().any(|e| matches!(e, Event::SteppedDown { .. })) && h.hosts[0].misses == 0 && placings == 2 {
            d.guard.cleared("chrome:p-1");
            d.reset_tries("chrome:p-1");
        }
        if let Some((_, _, Applied::Done)) = d.reconcile(t, &mut h) {
            placings += 1;
            if h.hosts[0].route == WinRoute::Framed {
                h.os.win(10).bounds = AREA; // (it went back to the whole monitor)
            }
        }
    }
    assert_eq!(h.hosts[0].route, WinRoute::Covered, "{:?}", h.said);
    assert!(matches!(&h.events[..], [Event::SteppedDown { host, .. }] if host == "chrome:p-1"), "{:?}", h.events);
    assert_eq!(placings, 3, "two that didn't hold, one that did");
    assert_eq!(h.os.windows[&10].bounds, PAGE);
}

#[test]
fn an_elevated_app_is_never_hosted() {
    let mut sim = Sim::with(10, 42, PAGE);
    sim.elevated.insert(42);
    let mut h = hosting(sim);
    assert_eq!(h.host(host("app:regedit", 10, 42)), Err(Refusal::Elevated));
    assert!(h.hosts.is_empty());
    assert_eq!(h.os.calls.get("place"), None, "nothing asked of it");
}

#[test]
fn its_window_gone_its_item_closes_after_the_grace() {
    let mut h = hosting(Sim::with(10, 42, PAGE));
    h.host(host("app:notepad", 10, 42)).unwrap_or_else(|e| panic!("{e:?}"));
    h.set_rect("app:notepad", Some(PAGE));
    let (mut d, mut t) = (Driver::new(), 0.0);
    settle(&mut d, &mut h, &mut t);
    h.os.windows.remove(&10);
    let first = settle(&mut d, &mut h, &mut t);
    assert!(
        first.iter().all(|p| matches!(p.1, Correction::Wait { .. })),
        "within the grace: waited for another: {first:?}"
    );
    t += 1.5;
    let later = settle(&mut d, &mut h, &mut t);
    assert!(later.iter().any(|p| p.1 == Correction::CloseItem), "{later:?}");
    assert!(h.events.contains(&Event::Closed { host: "app:notepad".into() }));
}

// The person closed a shown window (seen on the PC, 2026-12-04, a close 0.2 s after the show): Windows hides it first
// and destroys it a moment later, so the look sees it hidden and asks for it back, and the placement finds it gone. It
// was shown: its item closes after the grace, as for any shown window that went, never "no window to host".
#[test]
fn a_shown_window_gone_while_being_put_back_is_closed_by_the_person_not_lost() {
    let mut h = hosting(Sim::with(10, 42, PAGE));
    h.host(host("app:notepad", 10, 42)).unwrap_or_else(|e| panic!("{e:?}"));
    h.set_rect("app:notepad", Some(PAGE));
    let (mut d, mut t) = (Driver::new(), 0.0);
    settle(&mut d, &mut h, &mut t);
    h.os.win(10).visible = false;
    h.os.closing.insert(10);
    let first = settle(&mut d, &mut h, &mut t);
    assert!(
        !first.iter().any(|p| matches!(p.1, Correction::Fallback { .. } | Correction::Reopen)),
        "never taken for a lost window: {first:?}"
    );
    t += 1.5;
    let later = settle(&mut d, &mut h, &mut t);
    assert!(later.iter().any(|p| p.1 == Correction::CloseItem), "{later:?}");
    assert!(h.events.contains(&Event::Closed { host: "app:notepad".into() }), "{:?}", h.events);
    assert!(!h.events.iter().any(|e| matches!(e, Event::Fallback { .. })), "{:?}", h.events);
    assert_eq!(h.os.forgotten, vec![10], "its item closed: nothing kept about its window");
}

#[test]
fn a_window_replaced_by_another_is_forgotten() {
    let mut sim = Sim::with(10, 42, PAGE);
    sim.add(11, 42, PAGE);
    let mut h = hosting(sim);
    h.host(host("app:notepad", 10, 42)).unwrap_or_else(|e| panic!("{e:?}"));
    h.set_rect("app:notepad", Some(PAGE));
    let (mut d, mut t) = (Driver::new(), 0.0);
    settle(&mut d, &mut h, &mut t);
    assert!(h.adopt("app:notepad", 11, 42));
    assert_eq!(h.os.forgotten, vec![10], "the window it held before");
    assert!(h.adopt("app:notepad", 11, 42));
    assert_eq!(h.os.forgotten, vec![10], "the same window again: nothing forgotten");
}

#[test]
fn given_back_as_found_and_its_record_for_a_crash() {
    let mut sim = Sim::with(10, 42, Rect::new(10.0, 10.0, 500.0, 400.0));
    sim.win(10).maximized = true;
    let mut h = hosting(sim);
    h.host(host("app:notepad", 10, 42)).unwrap_or_else(|e| panic!("{e:?}"));
    h.set_rect("app:notepad", Some(PAGE));
    let (mut d, mut t) = (Driver::new(), 0.0);
    settle(&mut d, &mut h, &mut t);
    assert!(!h.os.windows[&10].maximized, "restored to be placed");
    let records = h.records();
    assert_eq!(records.len(), 1);
    assert_eq!((records[0].hwnd, records[0].pid, records[0].started), (10, 42, 42_000));
    assert!(records[0].taskbar_removed && !records[0].hidden);
    assert_eq!(records[0].kept.map(|k| k.show), Some(Show::Maximized));
    assert_eq!(h.give_back("app:notepad"), GaveBack::Restored);
    let w = &h.os.windows[&10];
    assert!(w.maximized && w.taskbar, "maximized again, its taskbar button back");
    assert_eq!(w.bounds, Rect::new(10.0, 10.0, 500.0, 400.0));
    assert!(h.hosts.is_empty());
    assert_eq!(h.os.forgotten, vec![10], "nothing kept about it once given back");
    assert_eq!(h.give_back("app:notepad"), GaveBack::NotHosted);
    assert_eq!(h.os.forgotten, vec![10], "a host not there: nothing to forget");
}

#[test]
fn an_app_window_margin_made_is_closed_when_given_back() {
    let mut h = hosting(Sim::with(10, 42, PAGE));
    let mut made = host("app:notepad", 10, 42);
    made.made_by_margin = true;
    h.host(made).unwrap_or_else(|e| panic!("{e:?}"));
    assert_eq!(h.give_back_all(), vec![("app:notepad".to_string(), GaveBack::Closed)]);
    assert_eq!(h.os.calls.get("close"), Some(&1));
}

#[test]
fn a_hosts_situation_as_the_core_reads_it() {
    let h = WinHost { rect: Some(PAGE), ..WinHost::new("app:x", 1, 1, "x", WinRoute::Window) };
    let at = WindowFacts {
        exists: true,
        running: true,
        visible: true,
        bounds: PAGE,
        resizable: true,
        ..WindowFacts::default()
    };
    let s: Situation = situation(&h, &at, &AREA);
    assert_eq!(step(&s, Desired::Shown), vec![Correction::FrameWindow], "not placed yet: placed once");
    let placed = WinHost { placed: true, ..h.clone() };
    assert_eq!(step(&situation(&placed, &at, &AREA), Desired::Shown), vec![]);
    let off = WindowFacts { bounds: Rect::new(0.0, 0.0, 100.0, 100.0), ..at };
    assert_eq!(step(&situation(&placed, &off, &AREA), Desired::Shown), vec![Correction::FrameWindow]);
}

#[test]
fn a_browsers_own_full_screen_has_no_sizing_border_and_still_follows_the_page_area() {
    // (Chromium's full-screen window is WS_POPUP: no WS_THICKFRAME, yet SetWindowPos sizes it. Taking it for a
    // fixed-size window would keep it at its first size when Margin's window is resized.)
    let mut sim = Sim::with(10, 42, AREA);
    sim.win(10).resizable = false;
    let mut h = hosting(sim);
    h.host(WinHost::new("chrome:p-1", 10, 42, "chrome.exe", WinRoute::Framed)).unwrap_or_else(|e| panic!("{e:?}"));
    h.set_rect("chrome:p-1", Some(PAGE));
    let (mut d, mut t) = (Driver::new(), 0.0);
    settle(&mut d, &mut h, &mut t);
    assert_eq!(h.os.windows[&10].bounds, PAGE);
    assert_eq!(h.hosts[0].fixed, None);
    let narrower = Rect::new(500.0, 50.0, 1400.0, 980.0);
    h.set_rect("chrome:p-1", None);
    h.set_rect("chrome:p-1", Some(narrower));
    d.shown("chrome:p-1");
    settle(&mut d, &mut h, &mut t);
    assert_eq!(h.os.windows[&10].bounds, narrower, "at the new page area, not its first size");
}

// Shown, then being placed again (its `placed` cleared: a miss, Margin's window restored), its window gone meanwhile:
// it was shown this show, so the person closed it (the core's `was_shown`): the grace, then its item closed, never a
// reopen or "no window to host".
#[test]
fn a_shown_host_being_placed_again_whose_window_goes_is_closed_not_lost() {
    let mut h = hosting(Sim::with(10, 42, PAGE));
    h.host(host("app:notepad", 10, 42)).unwrap_or_else(|e| panic!("{e:?}"));
    h.set_rect("app:notepad", Some(PAGE));
    let (mut d, mut t) = (Driver::new(), 0.0);
    settle(&mut d, &mut h, &mut t);
    h.get_mut("app:notepad").unwrap().placed = false;
    h.os.windows.remove(&10);
    let s = h.situation("app:notepad");
    assert!(s.was_shown && s.phase == Phase::Preparing && s.window_gone, "{s:?}");
    let first = settle(&mut d, &mut h, &mut t);
    assert!(first.iter().all(|p| matches!(p.1, Correction::Wait { .. })), "within the grace: {first:?}");
    t += 1.5;
    let later = settle(&mut d, &mut h, &mut t);
    assert!(later.iter().any(|p| p.1 == Correction::CloseItem), "{later:?}");
    assert!(!h.events.iter().any(|e| matches!(e, Event::Fallback { .. })), "{:?}", h.events);
    // A new show: not shown yet with it, so not said.
    let mut h = hosting(Sim::with(11, 43, PAGE));
    h.host(host("app:charmap", 11, 43)).unwrap_or_else(|e| panic!("{e:?}"));
    h.set_rect("app:charmap", Some(PAGE));
    assert!(!h.situation("app:charmap").was_shown, "never placed this show");
}

// Another virtual desktop made current (seen on the PC, 2026-12-04): Margin's window stays on its own, but a hosted
// window, its taskbar button removed, is shown on every desktop by Windows (and read as on the current one). Margin's own
// window says where Margin is: away, its hosts are hidden with it and said once; back, they're shown at the page area.
#[test]
fn margin_on_another_virtual_desktop_its_hosts_go_with_it_and_come_back() {
    let mut h = hosting(Sim::with(10, 42, PAGE));
    h.host(host("app:notepad", 10, 42)).unwrap_or_else(|e| panic!("{e:?}"));
    h.set_rect("app:notepad", Some(PAGE));
    let (mut d, mut t) = (Driver::new(), 0.0);
    settle(&mut d, &mut h, &mut t);
    assert!(h.os.windows[&10].visible);
    h.os.margin_away = true;
    settle(&mut d, &mut h, &mut t);
    assert!(!h.os.windows[&10].visible, "hidden with Margin's window, never left on the other desktop alone");
    settle(&mut d, &mut h, &mut t);
    let said = h.events.iter().filter(|e| matches!(e, Event::OtherDesktop { .. })).count();
    assert_eq!(said, 1, "said once: {:?}", h.events);
    h.os.margin_away = false;
    settle(&mut d, &mut h, &mut t);
    let w = &h.os.windows[&10];
    assert!(w.visible, "shown again with Margin");
    assert_eq!(w.bounds, PAGE, "at the page area");
    // Away again later: said again (a new time).
    h.os.margin_away = true;
    settle(&mut d, &mut h, &mut t);
    assert_eq!(h.events.iter().filter(|e| matches!(e, Event::OtherDesktop { .. })).count(), 2);
}
