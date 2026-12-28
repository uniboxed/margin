//! The engine's operations against a simulated Windows (the adapter's, hosting/tests.rs) and simulated apps: an open
//! answered once its runs end, another shown parks the one before, a park, a close giving the window back, the page
//! area moving, a window gone told to the session.

use super::*;
use crate::hosting::tests::{AREA, MARGIN, Sim};
use margin_core::system::ServerWindow;

/// The apps as the tests set them: each app's processes and windows, what's asked of them.
#[derive(Default)]
struct Apps2 {
    running: Vec<(String, i64)>,
    windows: Vec<(i64, i64)>,
    calls: Vec<String>,
    closed: Vec<i64>,
    /// Windows with a dialog of their own up (asking something).
    asking: Vec<i64>,
    /// Windows a press doesn't close (an app asking to save).
    sticky: Vec<i64>,
    /// Chrome's and Edge's top-level windows, as the binder reads them.
    browser: Vec<crate::chromium::Candidate>,
    /// Browser windows' top bands as read (pixels: their frame's top to their page's).
    bands: Vec<(i64, f64)>,
    /// How many times its processes were listed (a snapshot of every process on Windows: 13 ms).
    instance_reads: usize,
    /// Windows minimized as Windows reads them (IsIconic): listed so, never a window server's candidate.
    minimized: Vec<i64>,
}

impl Apps for Apps2 {
    fn launch(&mut self, id: &str) -> bool {
        self.calls.push(format!("launch {id}"));
        true
    }
    fn instances(&mut self, id: &str) -> Vec<i64> {
        self.instance_reads += 1;
        self.running.iter().filter(|(a, _)| a == id).map(|(_, p)| *p).collect()
    }
    fn windows(&mut self, pids: &[i64], hosted: &[i64]) -> AppRead {
        let mut r = AppRead::default();
        for (w, pid) in self.windows.iter().filter(|(w, p)| pids.contains(p) && !hosted.contains(w)) {
            r.candidates.push(ServerWindow {
                number: *w,
                pid: *pid as u32,
                layer: 0,
                bounds: Rect::new(10.0, 10.0, 640.0, 480.0),
                on_screen: !self.minimized.contains(w),
                alpha: 1.0,
                order: 0,
            });
            r.listed.push((*w, self.minimized.contains(w)));
            r.main.get_or_insert(*w);
        }
        r
    }
    fn held(&mut self) -> Vec<String> {
        Vec::new()
    }
    fn minimized(&mut self, window: i64) -> Option<bool> {
        Some(self.minimized.contains(&window))
    }
    fn quit(&mut self, pid: i64) {
        self.calls.push(format!("quit {pid}"));
    }
    fn exe(&mut self, _pid: i64) -> String {
        "C:\\Windows\\System32\\charmap.exe".into()
    }
    fn window_open(&mut self, window: i64) -> bool {
        self.windows.iter().any(|(w, _)| *w == window) && !self.closed.contains(&window)
    }
    fn press(&mut self, window: i64) -> bool {
        self.calls.push(format!("press {window}"));
        if !self.sticky.contains(&window) {
            self.closed.push(window);
        }
        true
    }
    fn started(&mut self, pid: i64) -> Option<f64> {
        self.runs(pid).then_some(pid as f64)
    }
    fn runs(&mut self, pid: i64) -> bool {
        self.running.iter().any(|(_, p)| *p == pid)
    }
    fn owner(&mut self, window: i64) -> Option<u32> {
        self.windows.iter().find(|(w, _)| *w == window).map(|(_, p)| *p as u32)
    }
    fn asking(&mut self, window: i64) -> bool {
        self.asking.contains(&window)
    }
    fn browser_windows(&mut self) -> Vec<crate::chromium::Candidate> {
        self.browser.clone()
    }
    fn band(&mut self, window: i64) -> Option<f64> {
        self.bands.iter().find(|(w, _)| *w == window).map(|(_, b)| *b)
    }
}

const PAGE: [f64; 4] = [280.0, 48.0, 800.0, 600.0];

fn open_args(app: &str, item: &str) -> Map<String, Value> {
    json!({
        "target": { "kind": "app", "bundle": app },
        "placement": { "page": PAGE, "area": [0, 0, 1100, 680], "display": [0, 0, 0, 0] },
        "window": 1, "item": item,
    })
    .as_object()
    .cloned()
    .unwrap()
}

/// Two running apps, each with a window on the simulated Windows.
fn engine() -> Engine<Sim, Apps2> {
    let mut sim = Sim::with(0x10, 10, Rect::new(10.0, 10.0, 640.0, 480.0));
    sim.add(0x20, 20, Rect::new(10.0, 10.0, 640.0, 480.0));
    let apps = Apps2 {
        running: vec![("calc".into(), 10), ("map".into(), 20)],
        windows: vec![(0x10, 10), (0x20, 20)],
        ..Apps2::default()
    };
    let mut e = Engine::new(Hosting::new(sim, MARGIN, AREA), apps);
    e.frame_changed(0.0, Frame { x: 100.0, y: 50.0, scale: 1.5 }, AREA);
    e
}

fn always(_: i64, _: &str) -> bool {
    true
}

// The crash marker is written as a window is taken, before anything's done to it: the journal sees the host listed with
// its window still where it was found, its taskbar button there, nothing hidden (a crash then gives it back as found).
#[test]
fn a_hosts_crash_marker_is_written_before_its_window_is_touched() {
    let mut e = engine();
    use std::cell::RefCell;
    use std::rc::Rc;
    type Seen = Vec<(Vec<String>, Rect, bool, bool)>;
    let seen: Rc<RefCell<Seen>> = Rc::new(RefCell::new(Vec::new()));
    let kept = seen.clone();
    e.parts.journal = Some(Box::new(move |p| {
        let w = &p.hosting.os.windows[&0x10];
        let ids = p.hosting.hosts.iter().map(|h| h.id.clone()).collect();
        kept.borrow_mut().push((ids, w.bounds, w.taskbar, w.visible));
    }));
    e.op(0.0, 7, EngineOp::Open, &open_args("calc", "i1"));
    e.pump(0.0, &always);
    let seen = seen.borrow();
    let first = seen.first().expect("the journal called");
    assert_eq!(first.0, ["app:calc"], "the host in it");
    assert_eq!((first.1, first.2, first.3), (Rect::new(10.0, 10.0, 640.0, 480.0), true, true), "its window untouched");
    let w = &e.parts.hosting.os.windows[&0x10];
    assert!(w.bounds != first.1 && !w.taskbar, "then placed, its taskbar button taken");
}

#[test]
fn an_open_is_answered_when_its_runs_end_shown_at_the_page_area() {
    let mut e = engine();
    assert_eq!(e.op(0.0, 7, EngineOp::Open, &open_args("calc", "i1")), None, "answered by a pump");
    let after = e.pump(0.0, &always);
    assert_eq!(after.answers, vec![(7, json!({ "shown": "app:calc", "placed": true }))]);
    assert_eq!(e.shown(), Some("app:calc"));
    // (At the page area on the screen: its content's origin plus the page rect at its scale.)
    let w = &e.parts.hosting.os.windows[&0x10];
    assert_eq!(w.bounds, Rect::new(100.0 + 280.0 * 1.5, 50.0 + 48.0 * 1.5, 1200.0, 900.0));
    assert!(w.visible && !w.taskbar);
}

#[test]
fn another_shown_parks_the_one_before_and_showing_it_again_parks_that_one() {
    let mut e = engine();
    e.op(0.0, 1, EngineOp::Open, &open_args("calc", "i1"));
    e.pump(0.0, &always);
    e.op(0.1, 2, EngineOp::Open, &open_args("map", "i2"));
    assert_eq!(e.pump(0.1, &always).answers, vec![(2, json!({ "shown": "app:map", "placed": true }))]);
    assert!(!e.parts.hosting.os.windows[&0x10].visible, "the one before parked (hidden)");
    // Shown again by its item: parked one shown, the other parked; no open run (hosted already).
    assert_eq!(
        e.op(0.2, 3, EngineOp::Show, &json!({ "host": "app:calc" }).as_object().cloned().unwrap()),
        Some(json!({ "shown": "app:calc", "placed": true }))
    );
    assert!(!e.parts.hosting.os.windows[&0x20].visible);
    assert!(e.parts.hosting.os.windows[&0x10].visible);
    // (Its open asked again: shown at once, nothing started.)
    e.op(0.3, 4, EngineOp::Open, &open_args("map", "i2"));
    assert_eq!(e.pump(0.3, &always).answers, vec![(4, json!({ "shown": "app:map", "placed": true }))]);
    assert!(e.parts.apps.calls.is_empty(), "{:?}", e.parts.apps.calls);
}

// A parked host shown again: its window still hidden by Margin's own park as the show begins is never taken for one
// its app hid or closed, so its app's processes aren't listed for a replacement (a snapshot of every process, 17 ms of
// a 33 ms switch on the PC).
#[test]
fn a_parked_host_shown_again_never_lists_its_apps_processes() {
    let mut e = engine();
    e.op(0.0, 1, EngineOp::Open, &open_args("calc", "i1"));
    e.pump(0.0, &always);
    e.op(0.1, 2, EngineOp::Open, &open_args("map", "i2"));
    e.pump(0.1, &always);
    e.parts.apps.instance_reads = 0;
    let shown = e.op(0.2, 3, EngineOp::Show, &json!({ "host": "app:calc" }).as_object().cloned().unwrap());
    assert_eq!(shown, Some(json!({ "shown": "app:calc", "placed": true })));
    assert_eq!(e.parts.apps.instance_reads, 0, "its processes listed for a replacement");
}

#[test]
fn parked_then_closed_gives_the_window_back_as_it_was_found() {
    let mut e = engine();
    e.op(0.0, 1, EngineOp::Open, &open_args("calc", "i1"));
    e.pump(0.0, &always);
    assert_eq!(
        e.op(0.1, 2, EngineOp::ParkShown, &json!({ "why": "test" }).as_object().cloned().unwrap()),
        Some(json!({}))
    );
    assert_eq!(e.shown(), None);
    assert!(!e.parts.hosting.os.windows[&0x10].visible);
    assert_eq!(e.op(0.2, 3, EngineOp::Close, &json!({ "host": "app:calc" }).as_object().cloned().unwrap()), None);
    assert_eq!(e.pump(0.2, &always).answers, vec![(3, json!({}))], "answered once its close is over");
    let w = &e.parts.hosting.os.windows[&0x10];
    assert_eq!((w.bounds, w.visible, w.taskbar), (Rect::new(10.0, 10.0, 640.0, 480.0), true, true), "as found");
    assert!(!e.parts.is_hosted("app:calc"));
    assert!(e.parts.apps.calls.is_empty(), "the person's app: never closed or asked to quit");
}

// A split's panes closed with it (⌘W on a split, 2026-12-06): no pane of the engine's layout is kept for a host gone, so
// the same app opened again as an item of its own is at the page area, never at its old pane (the Windows e2e "a window
// that can't be resized": A opened again at its pane of the split closed before).
#[test]
fn a_hosts_pane_goes_with_it_and_the_same_app_opened_again_is_at_the_page_area() {
    let mut e = engine();
    e.op(0.0, 1, EngineOp::Open, &open_args("calc", "i1"));
    e.pump(0.0, &always);
    e.op(0.1, 2, EngineOp::Open, &open_args("map", "i2"));
    e.pump(0.1, &always);
    let half = |y: f64| Rect::new(280.0, y, 800.0, 300.0);
    e.parts.layout = Some(WinLayout {
        rects: vec![("app:calc".into(), half(48.0)), ("app:map".into(), half(348.0))],
        focused: "app:calc".into(),
    });
    for (n, host) in [(3, "app:calc"), (4, "app:map")] {
        e.op(1.0, n, EngineOp::Close, &json!({ "host": host }).as_object().cloned().unwrap());
        e.pump(1.0, &always);
    }
    assert!(e.parts.layout.is_none(), "{:?}", e.parts.layout.as_ref().map(|l| &l.rects));
    e.op(2.0, 5, EngineOp::Open, &open_args("calc", "i3"));
    assert_eq!(e.pump(2.0, &always).answers, vec![(5, json!({ "shown": "app:calc", "placed": true }))]);
    let w = &e.parts.hosting.os.windows[&0x10];
    assert_eq!(w.bounds, Rect::new(100.0 + 280.0 * 1.5, 50.0 + 48.0 * 1.5, 1200.0, 900.0), "at the page area");
}

/// A command's answer, its pumps driven at each wait's end with no event at all.
fn answered(e: &mut Engine<Sim, Apps2>, command: u64, mut now: f64) -> Value {
    // (A restore is read at the engine's pace: a few hundred pumps over the window's wait.)
    for _ in 0..1000 {
        let after = e.pump(now, &always);
        if let Some((_, v)) = after.answers.into_iter().find(|(c, _)| *c == command) {
            return v;
        }
        now = after.until.expect("a wait, or its answer");
    }
    panic!("never answered");
}

fn restore_args(app: &str) -> Map<String, Value> {
    json!({ "target": { "kind": "app", "bundle": app } }).as_object().cloned().unwrap()
}

// Tirth (2026-12-03): an app with only minimized windows isn't a failed open: the card says so, with a way back.
#[test]
fn only_a_minimized_window_is_answered_minimized_never_hosted_or_quit_and_its_cards_click_restores_it() {
    let mut e = engine();
    e.parts.apps.minimized.push(0x10);
    e.parts.hosting.os.windows.get_mut(&0x10).unwrap().minimized = true;
    e.op(0.0, 1, EngineOp::Open, &open_args("calc", "i1"));
    let v = answered(&mut e, 1, 0.0);
    assert_eq!((&v["failed"], &v["restorable"]), (&json!("minimized"), &json!(true)), "{v}");
    assert!(!e.parts.is_hosted("app:calc"));
    assert!(e.parts.apps.calls.iter().all(|c| !c.starts_with("quit")), "{:?}", e.parts.apps.calls);
    assert!(e.parts.hosting.os.windows[&0x10].minimized, "left as it was");
    // The card's click: restored (never activated: Margin's own place follows), waited for until Windows reads it so.
    assert_eq!(e.op(20.0, 2, EngineOp::Restore, &restore_args("calc")), None, "waited for");
    assert!(!e.parts.hosting.os.windows[&0x10].minimized);
    e.parts.apps.minimized.clear();
    assert_eq!(e.pump(20.1, &always).answers, vec![(2, json!({ "restored": true }))]);
    // The session's show that follows: the same window hosted.
    e.op(20.2, 3, EngineOp::Open, &open_args("calc", "i1"));
    assert_eq!(e.pump(20.2, &always).answers, vec![(3, json!({ "shown": "app:calc", "placed": true }))]);
    assert_eq!(e.parts.hosting.hosts.iter().map(|h| h.window).collect::<Vec<_>>(), [0x10]);
}

// Another app shown, then one with only a minimized window picked: the one shown parked (never shown again: the core's
// rule), nothing shown, so the session takes the window off hosting and its page draws the card.
#[test]
fn the_one_shown_before_a_minimized_open_is_parked_for_its_card() {
    let mut e = engine();
    e.op(0.0, 1, EngineOp::Open, &open_args("map", "i1"));
    e.pump(0.0, &always);
    assert_eq!(e.shown(), Some("app:map"));
    e.parts.apps.minimized.push(0x10);
    e.op(1.0, 2, EngineOp::Open, &open_args("calc", "i2"));
    assert_eq!(answered(&mut e, 2, 1.0)["failed"], json!("minimized"));
    assert_eq!(e.shown(), None, "nothing shown");
    assert!(!e.parts.hosting.os.windows[&0x20].visible, "the one before parked (hidden)");
    assert!(e.parts.is_hosted("app:map"), "hosted still: its item shows it again");
}

#[test]
fn an_elevated_apps_minimized_window_is_said_not_restorable_and_never_asked() {
    let mut e = engine();
    e.parts.apps.minimized.push(0x10);
    e.parts.hosting.os.elevated.insert(10);
    e.op(0.0, 1, EngineOp::Open, &open_args("calc", "i1"));
    assert_eq!(answered(&mut e, 1, 0.0)["restorable"], json!(false));
    let v = e.op(20.0, 2, EngineOp::Restore, &restore_args("calc"));
    assert_eq!(v.as_ref().map(|v| &v["restored"]), Some(&json!(false)), "{v:?}");
    assert_eq!(e.parts.hosting.os.calls.get("restore"), None, "never asked of Windows");
}

#[test]
fn a_restore_windows_never_takes_is_answered_at_the_windows_wait() {
    let mut e = engine();
    e.parts.apps.minimized.push(0x10);
    assert_eq!(e.op(0.0, 2, EngineOp::Restore, &restore_args("calc")), None);
    // (Windows still reads it minimized: read at the engine's pace, answered at the open's window wait, 12 s.)
    let v = answered(&mut e, 2, 0.0);
    assert_eq!(v["restored"], json!(false));
    assert!(v["why"].as_str().is_some_and(|w| w.contains("still minimized after 12 s")), "{v}");
    // (No minimized window at all: answered at once.)
    e.parts.apps.minimized.clear();
    let v = e.op(13.0, 3, EngineOp::Restore, &restore_args("calc"));
    assert_eq!(v.as_ref().map(|v| &v["restored"]), Some(&json!(false)), "{v:?}");
}

/// An open of an app not running yet: Margin starts it (its process listed at once, its window there).
fn started(e: &mut Engine<Sim, Apps2>, app: &str, item: &str, command: u64) {
    e.parts.apps.running.retain(|(a, _)| a != app);
    e.op(0.0, command, EngineOp::Open, &open_args(app, item));
    e.pump(0.0, &always);
    let pid = if app == "calc" { 10 } else { 20 };
    e.parts.apps.running.push((app.into(), pid));
    let after = e.pump(0.1, &always);
    assert!(after.answers.iter().any(|(c, v)| *c == command && v.get("shown").is_some()), "{after:?}");
}

#[test]
fn closing_an_app_margin_started_gives_it_back_closes_its_window_and_asks_it_to_quit() {
    let mut e = engine();
    started(&mut e, "calc", "i1", 1);
    assert_eq!(e.op(1.0, 2, EngineOp::Close, &json!({ "host": "app:calc" }).as_object().cloned().unwrap()), None);
    e.exited(&[10]); // (its exit heard while it closes)
    assert!(
        e.take_told().iter().all(|t| !matches!(t, Told::Input(v) if v["kind"] == "quitByUser")),
        "its close, not its app's quit"
    );
    assert_eq!(e.pump(1.0, &always).answers, vec![(2, json!({}))]);
    let calls = &e.parts.apps.calls;
    assert!(calls.contains(&"press 16".to_string()) && calls.contains(&"quit 10".to_string()), "{calls:?}");
    assert!(!e.parts.is_hosted("app:calc") && e.shown().is_none());
}

#[test]
fn closing_an_app_while_it_asks_something_reveals_it_in_place_answers_at_once_and_nothing_hides_it_again() {
    let mut e = engine();
    started(&mut e, "calc", "i1", 1);
    let placed = e.parts.hosting.os.windows[&0x10].bounds;
    e.parts.apps.asking.push(0x10);
    e.op(1.0, 2, EngineOp::Close, &json!({ "host": "app:calc" }).as_object().cloned().unwrap());
    let after = e.pump(1.0, &always);
    assert_eq!(after.answers, vec![(2, json!({}))], "the row's close answered at once (detached)");
    assert_eq!(after.until, Some(1.0 + close::READ_EVERY), "read again soon while the person answers");
    let w = &e.parts.hosting.os.windows[&0x10];
    assert_eq!((w.bounds, w.visible, w.above_margin, w.taskbar), (placed, true, true, true), "in place, in front");
    assert!(!e.parts.is_hosted("app:calc") && e.shown().is_none(), "no longer a host");
    assert!(
        e.parts.apps.calls.iter().all(|c| !c.starts_with("press") && !c.starts_with("quit")),
        "{:?}",
        e.parts.apps.calls
    );
    // The next item shown meanwhile: never parked or hidden by it, nor by a look.
    e.op(1.5, 3, EngineOp::Open, &open_args("map", "i2"));
    e.pump(1.5, &always);
    e.look(1.6, false);
    assert!(e.parts.hosting.os.windows[&0x10].visible, "revealed: the person's to answer");
    // Answered: pressed, its window gone, its app asked to quit and watched.
    e.parts.apps.asking.clear();
    e.pump(3.0, &always);
    let calls = &e.parts.apps.calls;
    assert!(calls.contains(&"press 16".to_string()) && calls.contains(&"quit 10".to_string()), "{calls:?}");
}

#[test]
fn a_rows_close_is_answered_as_it_detaches_before_its_window_has_closed() {
    let mut e = engine();
    started(&mut e, "calc", "i1", 1);
    e.op(1.0, 2, EngineOp::Close, &json!({ "host": "app:calc" }).as_object().cloned().unwrap());
    // (Its window doesn't close at its press: an app asking to save.)
    e.parts.apps.sticky.push(0x10);
    let after = e.pump(1.0, &always);
    assert_eq!(after.answers, vec![(2, json!({}))], "never waits for its window's close");
    assert!(after.until.is_some(), "its close goes on in the background");
}

#[test]
fn an_app_a_close_asked_to_quit_is_heard_gone_or_taken_back_at_its_cap() {
    // Heard gone: forgotten.
    let mut e = engine();
    started(&mut e, "calc", "i1", 1);
    e.op(1.0, 2, EngineOp::Close, &json!({ "host": "app:calc" }).as_object().cloned().unwrap());
    e.pump(1.0, &always);
    assert!(e.parts.exits.has(10), "its exit watched");
    e.exited(&[10]);
    assert!(e.parts.exits.is_empty());
    // Still running at its cap, the same launch: Margin's again, asked again at Margin's quit.
    let mut e = engine();
    started(&mut e, "calc", "i1", 1);
    e.op(1.0, 2, EngineOp::Close, &json!({ "host": "app:calc" }).as_object().cloned().unwrap());
    let after = e.pump(1.0, &always);
    assert_eq!(after.until, Some(1.0 + 6.0), "read again at its cap");
    e.pump(6.5, &always);
    assert!(e.parts.exits.has(10), "not due yet");
    e.pump(7.0, &always);
    assert!(!e.parts.exits.has(10) && !e.parts.asked.contains(&10), "taken back");
    assert!(e.take_told().iter().any(|t| matches!(t, Told::Line { text, .. } if text.contains("Margin's again"))));
}

#[test]
fn an_open_of_an_app_still_finishing_waits_for_its_exit_first() {
    let mut e = engine();
    started(&mut e, "calc", "i1", 1);
    e.op(1.0, 2, EngineOp::Close, &json!({ "host": "app:calc" }).as_object().cloned().unwrap());
    e.pump(1.0, &always);
    // Opened again while pid 10 still runs: waited for, never reused.
    let launches = |e: &Engine<Sim, Apps2>| e.parts.apps.calls.iter().filter(|c| *c == "launch calc").count();
    let before = launches(&e);
    e.op(1.5, 3, EngineOp::Open, &open_args("calc", "i1"));
    let after = e.pump(1.5, &always);
    assert!(after.answers.is_empty(), "{after:?}");
    assert_eq!(launches(&e), before, "{:?}", e.parts.apps.calls);
    // Its exit heard: then started anew.
    e.parts.apps.running.retain(|(a, _)| a != "calc");
    e.exited(&[10]);
    e.pump(2.0, &always);
    assert_eq!(launches(&e), before + 1, "{:?}", e.parts.apps.calls);
}

#[test]
fn margins_quit_closes_every_host_and_asks_each_app_it_started_once() {
    let mut e = engine();
    started(&mut e, "calc", "i1", 1);
    e.op(1.0, 2, EngineOp::Open, &open_args("map", "i2"));
    e.pump(1.0, &always); // (the person's Character Map: hosted, never quit)
    e.quit_begin();
    let mut t = 1.0;
    while let Some(until) = e.quit_pump(t) {
        assert!(until >= t && t < 10.0, "it ends");
        t = until.max(t + 0.01);
    }
    assert!(e.parts.hosting.hosts.is_empty(), "every host closed");
    assert_eq!(e.parts.apps.calls.iter().filter(|c| *c == "quit 10").count(), 1, "{:?}", e.parts.apps.calls);
    assert!(!e.parts.apps.calls.contains(&"quit 20".to_string()), "the person's app left running");
    assert!(e.parts.hosting.os.windows[&0x20].visible, "given back as found");
}

#[test]
fn the_page_area_moving_places_the_shown_one_again() {
    let mut e = engine();
    e.op(0.0, 1, EngineOp::Open, &open_args("calc", "i1"));
    e.pump(0.0, &always);
    let args =
        json!({ "placement": { "page": [300, 48, 780, 600], "area": [0, 0, 1100, 680], "display": [0, 0, 0, 0] } });
    assert_eq!(e.op(0.5, 2, EngineOp::PageRectChanged, args.as_object().unwrap()), Some(json!({ "placed": true })));
    assert_eq!(e.parts.hosting.os.windows[&0x10].bounds.x, 100.0 + 300.0 * 1.5);
}

#[test]
fn an_open_given_up_for_another_item_answers_superseded_then_the_next_one_runs() {
    let mut e = engine();
    e.parts.apps.running.clear(); // (not running: started, its process awaited)
    e.op(0.0, 1, EngineOp::Open, &open_args("calc", "i1"));
    let after = e.pump(0.0, &always);
    assert!(after.answers.is_empty() && after.until.is_some(), "{after:?}");
    e.parts.apps.running.push(("calc".into(), 10));
    e.op(0.2, 2, EngineOp::Open, &open_args("map", "i2"));
    e.parts.apps.running.push(("map".into(), 20));
    let after = e.pump(0.2, &|_, item| item == "i2");
    assert_eq!(after.answers[0].0, 1);
    assert_eq!(after.answers[0].1["failed"], "superseded");
    assert_eq!(after.answers[1], (2, json!({ "shown": "app:map", "placed": true })));
    assert!(e.parts.apps.calls.contains(&"quit 10".to_string()), "started for it, nothing of it hosted: quit");
}

#[test]
fn a_window_gone_is_told_to_the_session() {
    let mut e = engine();
    e.op(0.0, 1, EngineOp::Open, &open_args("calc", "i1"));
    e.pump(0.0, &always);
    e.take_told();
    e.parts.hosting.os.windows.remove(&0x10);
    for t in [1.0, 2.0, 4.0] {
        e.look(t, false);
    }
    let told = e.take_told();
    assert!(
        told.contains(&Told::Input(json!({ "type": "hostEvent", "kind": "windowClosed", "host": "app:calc" }))),
        "{told:?}"
    );
    assert_eq!(e.shown(), None);
}

// A correction held by the loop guard's per-second hold (a burst: Win+↑, a restore, full screen in and out within a
// second) is waited for, then made: the engine says when it wants its next look (the hold's end), and that look places
// the window. Said once, not at every pass.
#[test]
fn a_correction_held_by_the_guard_is_made_once_its_hold_ends() {
    let mut e = engine();
    e.op(0.0, 1, EngineOp::Open, &open_args("calc", "i1"));
    e.pump(0.0, &always);
    let placed = e.parts.hosting.os.windows[&0x10].bounds;
    // (The hold in force: every reaction this second spent.)
    let until = (0..64).find_map(|_| e.parts.driver.guard.budgeted(5.0)).expect("held");
    e.parts.hosting.os.win(0x10).bounds = Rect::new(0.0, 0.0, 640.0, 480.0);
    e.take_told();
    e.look(5.1, false);
    assert_eq!(e.parts.hosting.os.windows[&0x10].bounds, Rect::new(0.0, 0.0, 640.0, 480.0), "held, not placed");
    assert_eq!(e.held_until(), Some(until), "its next look asked for at the hold's end");
    let lines: Vec<String> = e
        .take_told()
        .into_iter()
        .filter_map(|t| if let Told::Line { text, .. } = t { Some(text) } else { None })
        .collect();
    assert_eq!(lines.iter().filter(|l| l.contains("too many reactions")).count(), 1, "said once: {lines:?}");
    e.look(until, false);
    assert_eq!(e.parts.hosting.os.windows[&0x10].bounds, placed, "placed once the hold is over");
    assert_eq!(e.held_until(), None);
}

// Picked again while its window is gone (within the grace, its app still running): the core's bring-in Start says
// reopen. Windows' reopen is a launch again (a single-instance app hands over to its first process, which makes a new
// window); the window found is adopted onto the same host, and only then is the open answered shown.
#[test]
fn an_open_of_a_host_whose_window_went_reopens_its_app_and_adopts_the_new_window() {
    let mut e = engine();
    e.op(0.0, 1, EngineOp::Open, &open_args("calc", "i1"));
    e.pump(0.0, &always);
    e.parts.hosting.os.windows.remove(&0x10);
    e.parts.apps.windows = vec![(0x20, 20)];
    e.look(0.2, false);
    e.take_told();
    e.op(0.3, 2, EngineOp::Open, &open_args("calc", "i1"));
    let after = e.pump(0.3, &always);
    assert!(after.answers.is_empty(), "never answered shown with its window gone: {after:?}");
    // (No window of its app's: launched again, the reopen.)
    let mut t = 0.3;
    while !e.parts.apps.calls.iter().any(|c| c == "launch calc") && t < 20.0 {
        t += 0.1;
        let a = e.pump(t, &always);
        assert!(a.answers.is_empty(), "answered before its reopen: {a:?}");
    }
    // (The hand-over: the first process makes its window again.)
    e.parts.hosting.os.add(0x11, 10, Rect::new(500.0, 500.0, 300.0, 400.0));
    e.parts.apps.windows = vec![(0x11, 10), (0x20, 20)];
    let mut answers = Vec::new();
    while answers.is_empty() && t < 20.0 {
        t += 0.1;
        answers = e.pump(t, &always).answers;
    }
    assert_eq!(answers, vec![(2, json!({ "shown": "app:calc", "placed": true }))]);
    assert!(e.parts.apps.calls.iter().any(|c| c == "launch calc"), "reopened by a launch: {:?}", e.parts.apps.calls);
    let h: Vec<_> = e.parts.hosting.hosts.iter().filter(|h| h.id == "app:calc").collect();
    assert_eq!((h.len(), h[0].window), (1, 0x11), "the same host, its new window adopted");
    assert!(!e.take_told().iter().any(|t| matches!(t, Told::Input(v) if v["kind"] == "windowClosed")), "its item kept");
}

// The same, no window coming of the reopen: the open fails and the host's item is closed (`windowClosed`), as the
// grace's end would have.
#[test]
fn a_reopen_that_brings_no_window_closes_the_hosts_item() {
    let mut e = engine();
    e.op(0.0, 1, EngineOp::Open, &open_args("calc", "i1"));
    e.pump(0.0, &always);
    e.parts.hosting.os.windows.remove(&0x10);
    e.parts.apps.windows = vec![(0x20, 20)];
    e.look(0.2, false);
    e.take_told();
    e.op(0.3, 2, EngineOp::Open, &open_args("calc", "i1"));
    let mut t = 0.3;
    let mut answers = Vec::new();
    while answers.is_empty() && t < 60.0 {
        t += 0.5;
        answers = e.pump(t, &always).answers;
    }
    assert_eq!(answers.len(), 1);
    assert!(answers[0].1.get("failed").is_some(), "{answers:?}");
    assert!(!e.parts.is_hosted("app:calc"));
    let told = e.take_told();
    assert!(
        told.contains(&Told::Input(json!({ "type": "hostEvent", "kind": "windowClosed", "host": "app:calc" }))),
        "{told:?}"
    );
}

#[test]
fn an_app_that_replaces_its_window_has_the_new_one_hosted() {
    // (A packaged app's first frame swapped for its own as it starts: Calculator, on the PC.)
    let mut e = engine();
    e.op(0.0, 1, EngineOp::Open, &open_args("calc", "i1"));
    e.pump(0.0, &always);
    e.parts.hosting.os.windows.remove(&0x10);
    e.parts.hosting.os.add(0x11, 10, Rect::new(500.0, 500.0, 300.0, 400.0));
    e.parts.apps.windows = vec![(0x11, 10), (0x20, 20)];
    e.look(0.5, false);
    let h = &e.parts.hosting.hosts[0];
    assert_eq!((h.id.as_str(), h.window), ("app:calc", 0x11), "the new one hosted");
    let w = &e.parts.hosting.os.windows[&0x11];
    assert_eq!(w.bounds, Rect::new(100.0 + 280.0 * 1.5, 50.0 + 48.0 * 1.5, 1200.0, 900.0), "at the page area");
    assert_eq!(e.shown(), Some("app:calc"));
}

#[test]
fn a_shown_window_off_screen_in_its_late_watch_is_waited_for() {
    let mut e = engine();
    e.op(0.0, 1, EngineOp::Open, &open_args("calc", "i1"));
    e.pump(0.0, &always);
    e.parts.apps.windows = vec![(0x20, 20)]; // (no other window of its app's yet)
    e.parts.hosting.os.win(0x10).visible = false;
    e.look(0.2, false);
    assert!(e.take_told().iter().all(|t| !matches!(t, Told::Input(_))), "nothing told: its start-up waited out");
    assert_eq!(e.shown(), Some("app:calc"));
}

#[test]
fn an_apps_exit_ends_its_host_told_as_the_app_quit() {
    let mut e = engine();
    e.op(0.0, 1, EngineOp::Open, &open_args("calc", "i1"));
    e.pump(0.0, &always);
    e.take_told();
    e.exited(&[99]);
    assert!(e.parts.is_hosted("app:calc"), "another process: nothing");
    e.exited(&[10]);
    assert!(!e.parts.is_hosted("app:calc") && e.shown().is_none());
    assert!(
        e.take_told().contains(&Told::Input(json!({ "type": "hostEvent", "kind": "quitByUser", "host": "app:calc" })))
    );
}

#[test]
fn only_apps_and_nothing_made_ready_out_of_sight() {
    let mut e = engine();
    let web = json!({ "target": { "kind": "safari", "profile": "p" }, "window": 1, "item": "w" });
    e.op(0.0, 1, EngineOp::Open, web.as_object().unwrap());
    assert_eq!(e.pump(0.0, &always).answers[0].1["failed"], "window");
    assert_eq!(e.op(0.0, 2, EngineOp::Prepare, &Map::new()).unwrap()["failed"], "window");
}

// ---- Chrome's and Edge's windows (step 6c): made by the profile's copy, found by their mark ----

fn edge_args(item: &str) -> Map<String, Value> {
    json!({
        "target": { "kind": "edge", "profile": "p-e1", "role": "main" },
        "placement": { "page": PAGE, "area": [0, 0, 1100, 680], "display": [0, 0, 0, 0] },
        "window": 1, "item": item,
    })
    .as_object()
    .cloned()
    .unwrap()
}

fn edge_window(hwnd: i64, title: &str) -> crate::chromium::Candidate {
    crate::chromium::Candidate {
        hwnd,
        root: 30,
        class: crate::chromium::WINDOW_CLASS.into(),
        title: title.into(),
        owned: false,
        visible: true,
        bounds: Rect::new(10.0, 10.0, 640.0, 480.0),
        outer: Rect::new(5.0, 5.0, 320.0, 240.0),
    }
}

/// An engine with the person's own Edge window open (pid 30), and an Edge open asked: its window asked of the session.
fn edge_open() -> Engine<Sim, Apps2> {
    let mut e = engine();
    e.parts.hosting.os.add(0x30, 30, Rect::new(10.0, 10.0, 640.0, 480.0));
    e.parts.apps.windows.push((0x30, 30));
    e.parts.apps.browser.push(edge_window(0x30, "Inbox - Personal - Microsoft Edge"));
    assert_eq!(e.op(0.0, 7, EngineOp::Open, &edge_args("w1")), None, "answered by a pump");
    let after = e.pump(0.0, &always);
    assert!(after.answers.is_empty());
    let told = e.take_told();
    assert!(
        told.contains(&Told::AskWindow {
            host: "edge:p-e1".into(),
            profile: "p-e1".into(),
            role: "main".into(),
            item: None,
            parked: false,
        }),
        "{told:?}"
    );
    e
}

#[test]
fn an_edge_window_its_copy_made_for_margin_found_by_its_mark_and_hosted() {
    let mut e = edge_open();
    // (The copy's window opens, titled with the mark once its page is drawn.)
    e.parts.hosting.os.add(0x40, 30, Rect::new(10.0, 10.0, 640.0, 480.0));
    e.parts.apps.windows.push((0x40, 30));
    e.parts.apps.browser.push(edge_window(0x40, "Margin abcdEFGH1234 - Personal - Microsoft Edge"));
    e.window_answer(0.2, "edge:p-e1", &json!({ "id": 91, "mark": "abcdEFGH1234", "bounds": null }), Some(30));
    let after = e.pump(0.2, &always);
    assert_eq!(after.answers, vec![(7, json!({ "shown": "edge:p-e1", "placed": true }))]);
    assert_eq!(e.shown(), Some("edge:p-e1"));
    let h = e.parts.hosting.hosts.iter().find(|h| h.id == "edge:p-e1").unwrap();
    assert_eq!(h.window, 0x40, "the marked one, never the person's own window");
    assert_eq!(h.browser_window, Some(("p-e1".into(), 91)), "closed by its copy when given back");
    assert!(h.made_by_margin);
    assert!(e.parts.hosting.os.windows[&0x30].visible, "the person's window untouched");
}

#[test]
fn an_edge_window_never_found_by_its_mark_fails_at_its_cap() {
    let mut e = edge_open();
    e.window_answer(0.2, "edge:p-e1", &json!({ "id": 91, "mark": "abcdEFGH1234" }), Some(30));
    let after = e.pump(0.2, &always);
    assert!(after.answers.is_empty(), "waited for: its title comes as its page draws");
    let until = after.until.unwrap();
    assert!(until > 0.2 && until <= 5.2, "{until}");
    let after = e.pump(5.3, &always);
    assert_eq!(after.answers.len(), 1);
    assert_eq!(after.answers[0].1["failed"], "window");
    assert!(e.parts.hosting.hosts.is_empty() && !e.opening());
}

#[test]
fn an_edge_window_its_copy_didnt_make_fails_at_once() {
    let mut e = edge_open();
    e.window_answer(0.2, "edge:p-e1", &Value::Null, Some(30));
    let after = e.pump(0.2, &always);
    assert_eq!(after.answers.len(), 1);
    assert_eq!(after.answers[0].1["failed"], "window");
    assert!(!e.opening());
}

#[test]
fn a_browser_windows_host_id_said_as_the_log_says_hosts_never_its_profiles() {
    assert_eq!(said("host: edge:s-default opened (window 0x40)"), "host: edge:p8010 opened (window 0x40)");
    assert_eq!(said("edge:s-default#card: shown, chrome:s-default"), "edge:p8010#card: shown, chrome:p8010");
    assert_eq!(said("firefox:s-default, brave:s-default#pane2"), "firefox:p8010, brave:p8010#pane2", "every browser's");
    assert_eq!(said(r#"{"shown":"edge:s-default"}"#), r#"{"shown":"edge:p8010"}"#);
    assert_eq!(
        said("host: app:calc parked (nodge:x)"),
        "host: app:calc parked (nodge:x)",
        "apps', and not a word's start"
    );
}

#[test]
fn margins_quit_has_a_browser_window_it_made_closed_by_its_copy() {
    let mut e = edge_open();
    e.parts.hosting.os.add(0x40, 30, Rect::new(10.0, 10.0, 640.0, 480.0));
    e.parts.apps.windows.push((0x40, 30));
    e.parts.apps.browser.push(edge_window(0x40, "Margin abcdEFGH1234 - Personal - Microsoft Edge"));
    e.window_answer(0.2, "edge:p-e1", &json!({ "id": 91, "mark": "abcdEFGH1234" }), Some(30));
    e.pump(0.2, &always);
    e.take_told();
    e.quit_begin();
    let mut t = 1.0;
    while let Some(until) = e.quit_pump(t) {
        assert!(until >= t && t < 10.0, "it ends");
        t = until.max(t + 0.01);
    }
    assert!(e.parts.hosting.hosts.is_empty());
    let told = e.take_told();
    assert!(told.contains(&Told::CloseWindow { profile: "p-e1".into(), window_id: 91 }), "{told:?}");
}

/// Calculator (Margin started it) closed by its row while it asks something, never answered: left to the person.
fn left_calc(e: &mut Engine<Sim, Apps2>) -> f64 {
    started(e, "calc", "i1", 1);
    e.parts.apps.asking.push(0x10);
    e.op(1.0, 2, EngineOp::Close, &json!({ "host": "app:calc" }).as_object().cloned().unwrap());
    let mut t = 1.0;
    while let Some(until) = e.pump(t, &always).until {
        assert!(t < 60.0, "it ends");
        t = until.max(t + 0.01);
    }
    let left =
        e.take_told().iter().any(|l| matches!(l, Told::Line { text, .. } if text.contains("left to the person")));
    assert!(left, "left to the person");
    assert!(e.parts.apps.calls.iter().all(|c| !c.starts_with("quit")), "{:?}", e.parts.apps.calls);
    t
}

#[test]
fn a_window_left_to_the_person_closed_later_has_the_app_margin_started_asked_to_quit() {
    let mut e = engine();
    let t = left_calc(&mut e);
    e.look(t + 1.0, false);
    assert!(e.parts.apps.calls.iter().all(|c| !c.starts_with("quit")), "still open: the person's to answer");
    // (The person answered it later, or closed it: its window gone.)
    e.parts.apps.closed.push(0x10);
    e.look(t + 2.0, false);
    assert_eq!(e.parts.apps.calls.iter().filter(|c| *c == "quit 10").count(), 1, "{:?}", e.parts.apps.calls);
    assert!(e.parts.exits.iter().any(|x| x.pid == 10), "its exit watched, as a row's close's");
    e.look(t + 3.0, false);
    assert_eq!(e.parts.apps.calls.iter().filter(|c| *c == "quit 10").count(), 1, "finished once");
}

#[test]
fn a_window_left_to_the_person_closed_later_leaves_another_open_window_of_its_app_running() {
    let mut e = engine();
    let t = left_calc(&mut e);
    // (Another window of its app open: the person's work in it.)
    e.parts.hosting.os.add(0x11, 10, Rect::new(10.0, 10.0, 640.0, 480.0));
    e.parts.apps.windows.push((0x11, 10));
    e.parts.apps.closed.push(0x10);
    e.look(t + 2.0, false);
    assert!(e.parts.apps.calls.iter().all(|c| !c.starts_with("quit")), "{:?}", e.parts.apps.calls);
}

#[test]
fn an_edge_items_own_window_asked_for_that_item_and_hosted_by_its_id() {
    let mut e = engine();
    let mut args = edge_args("w1");
    args["target"]["item"] = json!("w1");
    e.op(0.0, 7, EngineOp::Open, &args);
    e.pump(0.0, &always);
    let told = e.take_told();
    let asked = Told::AskWindow {
        host: "edge:p-e1@w1".into(),
        profile: "p-e1".into(),
        role: "main".into(),
        item: Some("w1".into()),
        parked: false,
    };
    assert!(told.contains(&asked), "{told:?}");
    e.parts.hosting.os.add(0x40, 30, Rect::new(10.0, 10.0, 640.0, 480.0));
    e.parts.apps.windows.push((0x40, 30));
    e.parts.apps.browser.push(edge_window(0x40, "Margin abcdEFGH1234 - Personal - Microsoft Edge"));
    e.window_answer(0.2, "edge:p-e1@w1", &json!({ "id": 91, "mark": "abcdEFGH1234" }), Some(30));
    assert_eq!(e.pump(0.2, &always).answers, vec![(7, json!({ "shown": "edge:p-e1@w1", "placed": true }))]);
}

// Chrome's and Edge's preview card: the profile's card popup asked for (role card, no item) and hosted as
// `<browser>:<profile>#card`; Expand renames it the new item's own, the same window, nothing moved; its id in a
// layout is the card's role on the page.
#[test]
fn an_edge_card_popup_hosted_by_its_id_then_renamed_the_items_own() {
    let mut e = engine();
    let mut args = edge_args("w1");
    args["target"]["role"] = json!("card");
    e.op(0.0, 7, EngineOp::Open, &args);
    e.pump(0.0, &always);
    let asked = Told::AskWindow {
        host: "edge:p-e1#card".into(),
        profile: "p-e1".into(),
        role: "card".into(),
        item: None,
        parked: false,
    };
    assert!(e.take_told().contains(&asked));
    e.parts.hosting.os.add(0x40, 30, Rect::new(10.0, 10.0, 640.0, 480.0));
    e.parts.apps.windows.push((0x40, 30));
    e.parts.apps.browser.push(edge_window(0x40, "Margin abcdEFGH1234 - Personal - Microsoft Edge"));
    e.window_answer(0.2, "edge:p-e1#card", &json!({ "id": 95, "mark": "abcdEFGH1234" }), Some(30));
    assert_eq!(e.pump(0.2, &always).answers, vec![(7, json!({ "shown": "edge:p-e1#card", "placed": true }))]);
    let bounds = e.parts.hosting.os.windows[&0x40].bounds;
    let rename = json!({ "from": "edge:p-e1#card", "to": "edge:p-e1@t-new" });
    assert_eq!(e.op(1.0, 8, EngineOp::Rename, rename.as_object().unwrap()), Some(json!({ "renamed": true })));
    assert!(e.parts.is_hosted("edge:p-e1@t-new") && !e.parts.is_hosted("edge:p-e1#card"));
    assert_eq!(e.shown(), Some("edge:p-e1@t-new"));
    assert_eq!(e.parts.hosting.os.windows[&0x40].bounds, bounds, "never moved");
    assert_eq!(e.op(1.0, 9, EngineOp::Rename, rename.as_object().unwrap()), Some(json!({ "renamed": false })), "gone");
}

// The covered route (docs/HOSTED-WINDOWS-CHROMIUM.md §4.4): a browser window whose top band is read is hosted with it
// lying under Margin's window, its page at the page area. The band past the room above the page area (the
// placement's page top less its area's, the content's) is the core's strip (host/layout.rs `covered_strip`): the
// window's page below it from its first placing, never its band showing past Margin's window; a placement already
// below the strip (the page's own, once told the band) is the same place. The engine says the shown window's band in
// page points for the page.
#[test]
fn an_edge_window_with_its_band_read_is_covered_its_band_under_margins_window() {
    let mut e = edge_open();
    e.parts.hosting.os.add(0x40, 30, Rect::new(10.0, 10.0, 640.0, 480.0));
    e.parts.apps.windows.push((0x40, 30));
    e.parts.apps.browser.push(edge_window(0x40, "Margin abcdEFGH1234 - Personal - Microsoft Edge"));
    e.parts.apps.bands.push((0x40, 120.0));
    e.window_answer(0.2, "edge:p-e1", &json!({ "id": 91, "mark": "abcdEFGH1234" }), Some(30));
    let after = e.pump(0.2, &always);
    assert_eq!(after.answers, vec![(7, json!({ "shown": "edge:p-e1", "placed": true }))]);
    let h = e.parts.hosting.hosts.iter().find(|h| h.id == "edge:p-e1").unwrap();
    assert_eq!((h.route, h.insets.top), (WinRoute::Covered, 120.0));
    assert_eq!(e.shown_band(), Some(80.0), "page points (the tests' scale 1.5)");
    assert_eq!(e.pane_band(), Some(80.0), "the band above a stacked pane: the covered windows' tallest");
    // (PAGE's top 48 leaves 48 above it: a strip of 32, the window's page below it (80 points: 50 + 120 pixels), its
    // band from the content's top (50).)
    let b = e.parts.hosting.os.windows[&0x40].bounds;
    assert_eq!((b.y, b.height), (50.0, 568.0 * 1.5 + 120.0), "{b:?}");
    // The page's own placement, below its strip: the same place.
    let below = json!({ "placement": { "page": [280.0, 80.0, 800.0, 568.0], "area": [0, 0, 1100, 680], "display": [0, 0, 0, 0] } });
    assert_eq!(e.op(1.0, 8, EngineOp::PageRectChanged, below.as_object().unwrap()), Some(json!({ "placed": true })));
    assert_eq!(e.parts.hosting.os.windows[&0x40].bounds, b);
}

#[test]
fn a_browser_window_whose_band_isnt_read_is_shown_as_it_is() {
    let mut e = edge_open();
    e.parts.hosting.os.add(0x40, 30, Rect::new(10.0, 10.0, 640.0, 480.0));
    e.parts.apps.windows.push((0x40, 30));
    e.parts.apps.browser.push(edge_window(0x40, "Margin abcdEFGH1234 - Personal - Microsoft Edge"));
    e.window_answer(0.2, "edge:p-e1", &json!({ "id": 91, "mark": "abcdEFGH1234" }), Some(30));
    e.pump(0.2, &always);
    let h = e.parts.hosting.hosts.iter().find(|h| h.id == "edge:p-e1").unwrap();
    assert_eq!(h.route, WinRoute::Window, "its toolbar shown: better than a guess");
    assert_eq!(e.shown_band(), None);
}

// An item's popup (feat/item-popups): made around the item's own tab, so its title is the page's, never the mark; bound
// only by MacPro's strict evidence (chromium.rs `bind_popup`): exactly one new popup of that browser at the bounds the
// copy answered, titled as its tab was. Several, or none by the cap: never a guess, the open fails saying how many.
fn popup_window(hwnd: i64, title: &str, outer: Rect) -> crate::chromium::Candidate {
    crate::chromium::Candidate { outer, ..edge_window(hwnd, title) }
}

#[test]
fn an_items_popup_bound_by_its_bounds_and_title_never_a_guess() {
    let at = Rect::new(20.0, 20.0, 1050.0, 732.0);
    let answer = json!({ "id": 92, "type": "popup", "bounds": { "x": 20.0, "y": 20.0, "width": 1050.0, "height": 732.0 }, "title": "Example Domain" });
    // Exactly one: hosted.
    let mut e = edge_open();
    e.parts.hosting.os.add(0x40, 30, Rect::new(10.0, 10.0, 640.0, 480.0));
    e.parts.apps.windows.push((0x40, 30));
    e.parts.apps.browser.push(popup_window(0x40, "Example Domain", at));
    e.window_answer(0.2, "edge:p-e1", &answer, Some(30));
    let after = e.pump(0.2, &always);
    assert_eq!(after.answers, vec![(7, json!({ "shown": "edge:p-e1", "placed": true }))]);
    assert_eq!(e.parts.hosting.hosts[0].window, 0x40);
    // Two: waited for (one may go), then failed at the cap with the count.
    let mut e = edge_open();
    for w in [0x40, 0x41] {
        e.parts.hosting.os.add(w, 30, Rect::new(10.0, 10.0, 640.0, 480.0));
        e.parts.apps.windows.push((w, 30));
        e.parts.apps.browser.push(popup_window(w, "Example Domain", at));
    }
    e.window_answer(0.2, "edge:p-e1", &answer, Some(30));
    assert!(e.pump(0.2, &always).answers.is_empty(), "several: never a guess, waited for");
    let after = e.pump(5.3, &always);
    assert_eq!(after.answers.len(), 1);
    let why = after.answers[0].1["why"].as_str().unwrap_or_default().to_string();
    assert!(after.answers[0].1["failed"] == "window" && why.contains("2 candidates"), "{why}");
    // None (its title otherwise, a normal window at its bounds): failed at the cap, 0 said.
    let mut e = edge_open();
    e.parts.hosting.os.add(0x40, 30, Rect::new(10.0, 10.0, 640.0, 480.0));
    e.parts.apps.windows.push((0x40, 30));
    e.parts.apps.browser.push(popup_window(0x40, "Example Domain - Personal - Microsoft Edge", at));
    e.window_answer(0.2, "edge:p-e1", &answer, Some(30));
    assert!(e.pump(0.2, &always).answers.is_empty());
    let after = e.pump(5.3, &always);
    assert!(after.answers[0].1["why"].as_str().unwrap_or_default().contains("0 candidates"));
    // Its browser's process unknown: no evidence of whose it is.
    let mut e = edge_open();
    e.window_answer(0.2, "edge:p-e1", &answer, None);
    let after = e.pump(0.2, &always);
    assert_eq!(after.answers[0].1["failed"], "window");
}

// The engine's own words name a host as the log says it (its failures: `logged`), and the shell says every line again
// (`said`): the same host, the same way, never hashed twice (seen: `edge:p2586@t-…` and `edge:p1850@t-…` for one open).
#[test]
fn a_host_named_the_same_in_the_engines_lines_and_the_shells() {
    let mut e = edge_open();
    e.window_answer(0.2, "edge:p-e1", &json!({ "id": 91, "mark": "abcdEFGH1234" }), Some(30));
    e.pump(0.2, &always);
    let after = e.pump(5.3, &always);
    let why = after.answers[0].1["why"].as_str().unwrap_or_default().to_string();
    let host = margin_core::session::host_id::logged("edge:p-e1");
    assert!(why.starts_with(&host), "{why}");
    assert_eq!(said(&why), why, "said again: as it was");
    assert_eq!(said("host: edge:p-e1 opened"), format!("host: {host} opened"), "the shell's own: the same name");
    // An item's own window: its profile hashed once, its item's id as it is.
    let raw = "edge:p-abcdef0123456789abcd@t-xyz";
    let once = margin_core::session::host_id::logged(raw);
    assert!(once.ends_with("@t-xyz") && !once.contains("abcdef"), "{once}");
    assert_eq!(said(&format!("{once}: failed")), said(&format!("{raw}: failed")));
}

// A new tab opened in the background (feat/new-tab-items): its item's window opened parked (`open { parked: true }`):
// asked of the session as a background window (never the keys or the screen), bound as any item's popup, hosted and
// hidden at once, never shown; the host shown before stays shown. Asked again for a window hosted already: parked as it is.
#[test]
fn an_items_window_opened_parked_is_hosted_hidden_never_shown() {
    let mut e = engine();
    let mut args = edge_args("t-new");
    args["target"]["item"] = json!("t-new");
    args.insert("parked".into(), json!(true));
    assert_eq!(e.op(0.0, 7, EngineOp::Open, &args), None);
    e.pump(0.0, &always);
    let told = e.take_told();
    assert!(
        told.iter().any(|t| matches!(t, Told::AskWindow { item: Some(i), parked: true, .. } if i == "t-new")),
        "{told:?}"
    );
    let at = Rect::new(20.0, 20.0, 1050.0, 732.0);
    e.parts.hosting.os.add(0x50, 30, Rect::new(10.0, 10.0, 640.0, 480.0));
    e.parts.apps.windows.push((0x50, 30));
    e.parts.apps.browser.push(popup_window(0x50, "New page", at));
    let answer =
        json!({ "id": 95, "type": "popup", "bounds": { "x": 20.0, "y": 20.0, "width": 1050.0, "height": 732.0 } });
    e.window_answer(0.2, "edge:p-e1@t-new", &answer, Some(30));
    let after = e.pump(0.2, &always);
    assert_eq!(after.answers, vec![(7, json!({ "parked": "edge:p-e1@t-new" }))]);
    assert_eq!(e.shown(), None, "never shown");
    let h = e.parts.hosting.hosts.iter().find(|h| h.id == "edge:p-e1@t-new").unwrap();
    assert_eq!((h.window, h.rect), (0x50, None), "hosted, parked");
    assert!(!e.parts.hosting.os.windows[&0x50].visible, "hidden at once");
    assert_eq!(e.op(0.3, 8, EngineOp::Open, &args), None, "answered by a pump");
    assert_eq!(
        e.pump(0.3, &always).answers,
        vec![(8, json!({ "parked": "edge:p-e1@t-new" }))],
        "hosted already: as it is"
    );
    assert_eq!(e.shown(), None);
}

// A hosted item's own window (a sign-in page's `window.open` with features: feat/item-own-popups): found by its bounds and
// title among its browser's windows (exactly one, never a guess), then kept above Margin's window while its item is
// shown (lifted when it falls behind: a click back into Margin), hidden while it isn't and back with it, never moved or
// sized, never closed; gone: forgotten.
#[test]
fn an_items_own_window_kept_above_margin_while_it_is_shown_hidden_with_it_never_moved() {
    let mut e = edge_open();
    e.parts.hosting.os.add(0x40, 30, Rect::new(10.0, 10.0, 640.0, 480.0));
    e.parts.apps.windows.push((0x40, 30));
    e.parts.apps.browser.push(edge_window(0x40, "Margin abcdEFGH1234 - Personal - Microsoft Edge"));
    e.window_answer(0.2, "edge:p-e1", &json!({ "id": 91, "mark": "abcdEFGH1234" }), Some(30));
    e.pump(0.2, &always);
    assert_eq!(e.shown(), Some("edge:p-e1"));
    // The sign-in window, opened by the page: in front as Chromium opens it.
    let at = Rect::new(300.0, 200.0, 500.0, 400.0);
    let frame = Rect::new(611.0, 400.0, 978.0, 789.0);
    e.parts.hosting.os.add(0x60, 30, frame);
    e.parts.apps.browser.push(popup_window(0x60, "Sign in", at));
    let args = json!({ "host": "edge:p-e1", "bounds": { "x": 300.0, "y": 200.0, "width": 500.0, "height": 400.0 }, "title": "Sign in" });
    assert_eq!(e.op(1.0, 9, EngineOp::OwnWindow, args.as_object().unwrap()), Some(json!({})));
    e.look(1.1, false);
    let lifts = |e: &Engine<Sim, Apps2>| e.parts.hosting.os.calls.get("lift").copied().unwrap_or(0);
    let w = |e: &Engine<Sim, Apps2>| e.parts.hosting.os.windows[&0x60].clone();
    assert!(w(&e).above_margin && w(&e).visible, "kept above Margin");
    // A click back into Margin: it fell behind; lifted again, where it was.
    e.parts.hosting.os.windows.get_mut(&0x60).unwrap().above_margin = false;
    let before = lifts(&e);
    e.look(1.5, false);
    assert!(w(&e).above_margin && lifts(&e) > before, "lifted again");
    assert_eq!(w(&e).bounds, frame, "never moved or sized");
    // Its item parked: hidden with it; shown again: back with it.
    e.op(2.0, 10, EngineOp::ParkShown, json!({ "why": "a test" }).as_object().unwrap());
    e.look(2.1, false);
    assert!(!w(&e).visible, "hidden with its item");
    e.op(3.0, 11, EngineOp::Show, json!({ "host": "edge:p-e1" }).as_object().unwrap());
    e.look(3.1, false);
    assert!(w(&e).visible && w(&e).above_margin, "back with its item");
    // Gone (signed in): forgotten, nothing done to it again.
    e.parts.hosting.os.windows.remove(&0x60);
    e.parts.apps.browser.retain(|c| c.hwnd != 0x60);
    let before = lifts(&e);
    e.look(4.0, false);
    assert_eq!(lifts(&e), before);
    assert_eq!(e.parts.hosting.os.calls.get("close"), None, "never closed by Margin");
}

// Margin's quit with an item's own window hidden (its item not shown): shown again, never left hidden; forgotten.
#[test]
fn margins_quit_shows_an_items_own_window_again() {
    let mut e = edge_open();
    e.parts.hosting.os.add(0x40, 30, Rect::new(10.0, 10.0, 640.0, 480.0));
    e.parts.apps.windows.push((0x40, 30));
    e.parts.apps.browser.push(edge_window(0x40, "Margin abcdEFGH1234 - Personal - Microsoft Edge"));
    e.window_answer(0.2, "edge:p-e1", &json!({ "id": 91, "mark": "abcdEFGH1234" }), Some(30));
    e.pump(0.2, &always);
    e.parts.hosting.os.add(0x60, 30, Rect::new(611.0, 400.0, 978.0, 789.0));
    e.parts.own.push(("edge:p-e1".into(), 0x60));
    e.op(1.0, 10, EngineOp::ParkShown, json!({ "why": "a test" }).as_object().unwrap());
    e.look(1.1, false);
    assert!(!e.parts.hosting.os.windows[&0x60].visible, "hidden with its item");
    e.quit_begin();
    assert!(e.parts.hosting.os.windows[&0x60].visible, "shown again as Margin quits");
    assert!(e.parts.own.is_empty());
}

// ---- a layout of several hosts (a split's panes, margin-core session/layouts.rs: feat/windows-splits) ----

/// An Edge item's window hosted and parked (its copy's, made for Margin).
fn edge_item_host(e: &mut Engine<Sim, Apps2>, item: &str, hwnd: i64) {
    e.parts.hosting.os.add(hwnd, 30, Rect::new(10.0, 10.0, 640.0, 480.0));
    e.parts.apps.windows.push((hwnd, 30));
    let mut h = WinHost::new(format!("edge:p-e1@{item}"), hwnd, 30, "msedge.exe", WinRoute::Window);
    h.made_by_margin = true;
    h.browser_window = Some(("p-e1".into(), hwnd));
    e.parts.hosting.host(h).unwrap_or_else(|r| panic!("{r:?}"));
    e.parts.hosting.os.hide(hwnd);
}

fn item_target(item: &str) -> Value {
    json!({ "kind": "edge", "profile": "p-e1", "role": "main", "item": item })
}

fn layout_args(main: &str, main_rect: [f64; 4], extras: &[(&str, [f64; 4])], focused: &str) -> Map<String, Value> {
    let extras: Vec<Value> =
        extras.iter().map(|(i, r)| json!({ "target": item_target(i), "role": "pane", "rect": r })).collect();
    json!({
        "main": item_target(main), "mainRect": main_rect, "extras": extras, "focused": focused,
        "placement": { "page": PAGE, "area": [0, 0, 1100, 680], "display": [0, 0, 0, 0] },
        "window": 1, "item": main,
    })
    .as_object()
    .cloned()
    .unwrap()
}

fn results(after: &After) -> Vec<(String, bool)> {
    after.answers[0].1["results"]
        .as_array()
        .unwrap()
        .iter()
        .map(|r| (r[0].as_str().unwrap_or("").to_string(), r[1].get("shown").is_some()))
        .collect()
}

#[test]
fn a_split_of_two_edge_items_each_window_at_its_pane_the_focused_one_shown() {
    let mut e = engine();
    edge_item_host(&mut e, "w1", 0x41);
    edge_item_host(&mut e, "w2", 0x42);
    let args = layout_args("w1", [280.0, 48.0, 396.0, 600.0], &[("w2", [684.0, 48.0, 396.0, 600.0])], "edge:p-e1@w2");
    assert_eq!(e.op(0.0, 7, EngineOp::SetLayout, &args), None, "answered by a pump");
    let after = e.pump(0.0, &always);
    assert_eq!(after.answers[0].0, 7);
    assert_eq!(results(&after), [("edge:p-e1@w1".to_string(), true), ("edge:p-e1@w2".to_string(), true)]);
    // (The tests' frame: x 100, y 50, scale 1.5.)
    let w1 = e.parts.hosting.os.windows[&0x41].clone();
    let w2 = e.parts.hosting.os.windows[&0x42].clone();
    assert!(w1.visible && w2.visible, "both in");
    assert_eq!((w1.bounds.x, w1.bounds.width), (100.0 + 280.0 * 1.5, 396.0 * 1.5), "at its pane");
    assert_eq!((w2.bounds.x, w2.bounds.width), (100.0 + 684.0 * 1.5, 396.0 * 1.5));
    assert_eq!(e.shown(), Some("edge:p-e1@w2"), "the focused one has the keys");
    let mut visible: Vec<String> = e.visible_hosts().into_iter().map(|(id, _, _)| id).collect();
    visible.sort();
    assert_eq!(visible, ["edge:p-e1@w1", "edge:p-e1@w2"]);
    // One shown alone after it: the other parked, at the page area.
    assert_eq!(
        e.op(1.0, 8, EngineOp::Show, json!({ "host": "edge:p-e1@w1" }).as_object().unwrap()).unwrap()["shown"],
        "edge:p-e1@w1"
    );
    assert!(!e.parts.hosting.os.windows[&0x42].visible, "the other pane parked");
    assert_eq!(e.visible_hosts().len(), 1);
    // The focused one of a layout shown alone (a card just made an item's own): at the page area, the others parked,
    // never hidden itself.
    let args = layout_args("w1", [280.0, 48.0, 396.0, 600.0], &[("w2", [684.0, 48.0, 396.0, 600.0])], "edge:p-e1@w2");
    e.op(2.0, 9, EngineOp::SetLayout, &args);
    e.pump(2.0, &always);
    assert_eq!(e.shown(), Some("edge:p-e1@w2"));
    let shown = e.op(3.0, 10, EngineOp::Show, json!({ "host": "edge:p-e1@w2" }).as_object().unwrap()).unwrap();
    assert_eq!(shown["shown"], "edge:p-e1@w2");
    let w2 = e.parts.hosting.os.windows[&0x42].clone();
    assert!(w2.visible && !e.parts.hosting.os.windows[&0x41].visible, "alone, the other parked");
    assert_eq!((w2.bounds.x, w2.bounds.width), (100.0 + 280.0 * 1.5, 800.0 * 1.5), "at the page area");
    assert!(e.visible_layout().is_empty(), "no layout any more");
}

// A split's panes laid out anew (the session's `pageRectChanged` with each host's rect): each window at its new pane.
#[test]
fn a_splits_panes_moved_by_the_page_each_window_placed_again() {
    let mut e = engine();
    edge_item_host(&mut e, "w1", 0x41);
    edge_item_host(&mut e, "w2", 0x42);
    let args = layout_args("w1", [280.0, 48.0, 396.0, 600.0], &[("w2", [684.0, 48.0, 396.0, 600.0])], "edge:p-e1@w2");
    e.op(0.0, 7, EngineOp::SetLayout, &args);
    e.pump(0.0, &always);
    let moved = json!({
        "placement": { "page": PAGE, "area": [0, 0, 1100, 680], "display": [0, 0, 0, 0] },
        "rects": [["edge:p-e1@w1", 280.0, 48.0, 800.0, 296.0], ["edge:p-e1@w2", 280.0, 352.0, 800.0, 296.0]],
    });
    assert_eq!(e.op(1.0, 8, EngineOp::PageRectChanged, moved.as_object().unwrap()), Some(json!({ "placed": true })));
    let (w1, w2) = (e.parts.hosting.os.windows[&0x41].clone(), e.parts.hosting.os.windows[&0x42].clone());
    assert_eq!((w1.bounds.width, w2.bounds.width), (800.0 * 1.5, 800.0 * 1.5), "each as wide as the page area");
    assert!(w2.bounds.y > w1.bounds.y + 296.0 * 1.5 - 1.0, "stacked: {:?} {:?}", w1.bounds, w2.bounds);
}

// A layout with no rect for main (a card over one item, no split): main at the page area, the card in front of it.
#[test]
fn a_card_over_one_item_main_at_the_page_area_the_card_in_front() {
    let mut e = engine();
    edge_item_host(&mut e, "w1", 0x41);
    edge_item_host(&mut e, "w2", 0x42);
    let mut args = layout_args("w1", [0.0, 0.0, 0.0, 0.0], &[("w2", [400.0, 150.0, 300.0, 300.0])], "edge:p-e1@w2");
    args.insert("mainRect".into(), Value::Null);
    e.op(0.0, 7, EngineOp::SetLayout, &args);
    e.pump(0.0, &always);
    let w1 = e.parts.hosting.os.windows[&0x41].clone();
    assert_eq!((w1.bounds.x, w1.bounds.width), (100.0 + 280.0 * 1.5, 800.0 * 1.5), "main at the page area");
    assert_eq!(e.parts.hosting.front.first().map(String::as_str), Some("edge:p-e1@w2"), "the focused one in front");
}

#[test]
fn a_layouts_pane_not_hosted_yet_opens_parked_then_is_placed() {
    let mut e = engine();
    edge_item_host(&mut e, "w1", 0x41);
    let args = layout_args("w1", [280.0, 48.0, 396.0, 600.0], &[("w2", [684.0, 48.0, 396.0, 600.0])], "edge:p-e1@w1");
    e.op(0.0, 7, EngineOp::SetLayout, &args);
    let after = e.pump(0.0, &always);
    assert!(after.answers.is_empty(), "its pane's window asked for");
    let told = e.take_told();
    assert!(
        told.iter().any(|t| matches!(t, Told::AskWindow { item: Some(i), parked: true, .. } if i == "w2")),
        "{told:?}"
    );
    let at = Rect::new(20.0, 20.0, 1050.0, 732.0);
    e.parts.hosting.os.add(0x50, 30, Rect::new(10.0, 10.0, 640.0, 480.0));
    e.parts.apps.windows.push((0x50, 30));
    e.parts.apps.browser.push(popup_window(0x50, "B", at));
    let answer =
        json!({ "id": 95, "type": "popup", "bounds": { "x": 20.0, "y": 20.0, "width": 1050.0, "height": 732.0 } });
    e.window_answer(0.2, "edge:p-e1@w2", &answer, Some(30));
    let after = e.pump(0.2, &always);
    assert_eq!(results(&after), [("edge:p-e1@w1".to_string(), true), ("edge:p-e1@w2".to_string(), true)]);
    let w2 = e.parts.hosting.os.windows[&0x50].clone();
    assert!(w2.visible && w2.bounds.x == 100.0 + 684.0 * 1.5, "opened, then at its pane: {w2:?}");
}

#[test]
fn a_host_out_of_the_layout_is_parked_one_left_alone_at_the_page_area() {
    let mut e = engine();
    edge_item_host(&mut e, "w1", 0x41);
    edge_item_host(&mut e, "w2", 0x42);
    let both = layout_args("w1", [280.0, 48.0, 396.0, 600.0], &[("w2", [684.0, 48.0, 396.0, 600.0])], "edge:p-e1@w1");
    e.op(0.0, 7, EngineOp::SetLayout, &both);
    e.pump(0.0, &always);
    let alone = layout_args("w1", [280.0, 48.0, 800.0, 600.0], &[], "edge:p-e1@w1");
    e.op(1.0, 8, EngineOp::SetLayout, &alone);
    let after = e.pump(1.0, &always);
    assert_eq!(results(&after), [("edge:p-e1@w1".to_string(), true)]);
    assert!(!e.parts.hosting.os.windows[&0x42].visible, "out of the layout: parked");
    assert_eq!(e.parts.hosting.os.windows[&0x41].bounds.width, 800.0 * 1.5, "alone: the page area");
    assert_eq!(e.visible_hosts().len(), 1);
}
