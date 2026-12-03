//! The open's runs in order against a simulated Windows: an app reused or started, its keys let go, its window found
//! (or not, or the open given up), then shown, kept out or given up; each wait's `until` moving on with no event at all.

use super::*;
use margin_core::geometry::Rect;

/// A simulated Windows: the app's processes and windows as the tests set them, and every call made.
#[derive(Default)]
struct Sim {
    now: f64,
    unwanted: bool,
    live: Vec<i64>,
    held: Vec<String>,
    /// A launch: refused, or taken (its process listed once `process_at` is reached).
    refuses: bool,
    process: Option<(i64, f64)>,
    windows: AppRead,
    elevated: bool,
    /// A minimized window Windows wouldn't restore for Margin (its app elevated).
    unrestorable: bool,
    previous: bool,
    previous_parked: bool,
    retire_fails: bool,
    /// What a placing reads back: at the page area, or (not) over the sidebar.
    placed: (bool, bool),
    calls: Vec<String>,
}

impl Sim {
    fn with_app(pid: i64) -> Sim {
        Sim { live: vec![pid], placed: (true, false), ..Sim::default() }
    }
    fn window(&mut self, number: i64, pid: u32) {
        self.windows.candidates.push(ServerWindow {
            number,
            pid,
            layer: 0,
            bounds: Rect::new(100.0, 100.0, 800.0, 600.0),
            on_screen: true,
            alpha: 1.0,
            order: 0,
        });
        self.windows.listed.push((number, false));
        self.windows.main.get_or_insert(number);
    }
    fn call(&mut self, c: impl Into<String>) {
        self.calls.push(c.into());
    }
}

impl OpenOs for Sim {
    fn now(&self) -> f64 {
        self.now
    }
    fn wanted(&self) -> bool {
        !self.unwanted
    }
    fn live(&mut self) -> Vec<i64> {
        if let Some((pid, at)) = self.process
            && self.calls.iter().any(|c| c == "launch")
            && self.now >= at
            && !self.live.contains(&pid)
        {
            self.live.push(pid);
        }
        self.live.clone()
    }
    fn held(&mut self) -> Vec<String> {
        self.held.clone()
    }
    fn launch(&mut self) -> bool {
        self.call("launch");
        !self.refuses
    }
    fn windows(&mut self, _pids: &[i64]) -> AppRead {
        self.windows.clone()
    }
    fn minimized(&mut self, window: i64) -> Option<bool> {
        self.call(format!("minimized {window}"));
        Some(false)
    }
    fn restorable(&mut self, _window: i64) -> bool {
        !self.unrestorable
    }
    fn pid_hosted(&self, _pid: i64) -> bool {
        false
    }
    fn host(&mut self, window: i64, pid: i64, launched_by_margin: bool) -> Result<(), String> {
        self.call(format!("host {window} {pid} {launched_by_margin}"));
        if self.elevated { Err("it runs as administrator".into()) } else { Ok(()) }
    }
    fn has_previous(&self) -> bool {
        self.previous
    }
    fn previous_ready(&self) -> bool {
        self.previous_parked
    }
    fn retire(&mut self) -> bool {
        self.call("retire");
        self.previous_parked = !self.retire_fails;
        !self.retire_fails
    }
    fn place(&mut self, window: i64) -> (bool, bool) {
        self.call(format!("place {window}"));
        self.placed
    }
    fn keep_out(&mut self, window: i64) {
        self.call(format!("keep out {window}"));
    }
    fn give_up(&mut self, window: i64, close: bool) {
        self.call(format!("give up {window} {close}"));
    }
    fn quit(&mut self, pid: i64) {
        self.call(format!("quit {pid}"));
    }
}

fn open() -> OpenRun {
    OpenRun::new("app:calc", Waits::default())
}

fn failed(step: &'static str) -> impl Fn(&Pumped) -> bool {
    move |p| matches!(p, Pumped::Over(Outcome::Failed { step: s, .. }) if *s == step)
}

#[test]
fn a_running_app_is_hosted_as_it_is_its_window_found_and_shown() {
    let mut os = Sim::with_app(40);
    os.window(0x500, 40);
    let mut r = open();
    assert_eq!(r.pump(&mut os), Pumped::Over(Outcome::Shown { window: 0x500, pid: 40, placed: true }));
    assert_eq!(os.calls, ["host 1280 40 false", "place 1280"], "never started: the person's, hosted as it is");
    assert!(r.is_over());
}

#[test]
fn none_running_it_is_started_its_process_then_its_window_waited_for_at_their_gates() {
    let mut os = Sim { placed: (true, false), process: Some((77, 0.4)), ..Sim::default() };
    let mut r = open();
    // Started (the pump over: read again at once); its process not listed yet: read again by the launch's cap at the
    // latest.
    assert_eq!(r.pump(&mut os), Pumped::Wait { until: 0.0, every: None });
    assert_eq!(r.pump(&mut os), Pumped::Wait { until: 10.0, every: None });
    assert_eq!(os.calls, ["launch"]);
    // Its process listed (its event); no window yet: the acquire run's next gate (its window server's word, 3 s in).
    os.now = 0.5;
    let Pumped::Wait { until, every: None } = r.pump(&mut os) else { panic!("waits") };
    assert!(until > 0.5 && until <= 0.5 + 3.0, "{until}");
    // Its window: chosen, hosted as Margin's, shown.
    os.now = 1.0;
    os.window(0x700, 77);
    assert_eq!(r.pump(&mut os), Pumped::Over(Outcome::Shown { window: 0x700, pid: 77, placed: true }));
    assert!(os.calls.contains(&"host 1792 77 true".to_string()), "{:?}", os.calls);
}

#[test]
fn a_slow_launch_ends_its_pump_so_its_window_wait_starts_after_it_never_launched_twice() {
    // (A pump reads the time once, as the engine's does: a launch that took 2.2 s (a fresh copy of an exe, a cold
    // runner) is seen only by the next pump. Its process is listed at once.)
    let mut os = Sim { process: Some((77, 0.0)), ..Sim::default() };
    let mut r = open();
    assert_eq!(r.pump(&mut os), Pumped::Wait { until: 0.0, every: None }, "read again at once, at its own time");
    assert_eq!(os.calls, ["launch"]);
    os.now = 2.2;
    let Pumped::Wait { until, .. } = r.pump(&mut os) else { panic!("waits for its window") };
    assert!(until > 2.2, "{until}");
    // Half a second on: no window yet, but the reopen's 1.5 s count from after the launch.
    os.now = 2.7;
    r.pump(&mut os);
    assert_eq!(os.calls.iter().filter(|c| *c == "launch").count(), 1, "started once: {:?}", os.calls);
}

#[test]
fn a_wait_with_no_event_at_all_still_moves_on_to_the_end() {
    // (No event ever: only the timer at each `until`, as a shell that reads at its events and the one timer would.)
    let mut os = Sim { process: Some((77, 0.0)), ..Sim::default() };
    let mut r = open();
    let mut wakes = 0;
    let end = loop {
        match r.pump(&mut os) {
            Pumped::Wait { until, .. } => {
                assert!(until > os.now || wakes == 0, "{until} at {}", os.now);
                os.now = until;
                wakes += 1;
                assert!(wakes < 20, "few wakes, each at a gate");
            }
            Pumped::Over(o) => break o,
        }
    };
    assert!(
        matches!(&end, Outcome::Failed { step: "window", why, .. } if why.contains("no window within 12 s")),
        "{end:?}"
    );
    assert!(os.calls.contains(&"quit 77".to_string()), "started for this open: quit: {:?}", os.calls);
    // (Started once: Windows' reopen launches the exe again, so an app this open started is never reopened, neither at
    // the reopen's gate nor as the ladder's correction: core acquire.rs `reopen_starts_again`.)
    assert_eq!(os.calls.iter().filter(|c| *c == "launch").count(), 1, "{:?}", os.calls);
}

#[test]
fn held_keys_said_read_at_their_pace_only_while_held_then_started() {
    let mut os = Sim { held: vec!["control".into(), "shift".into()], process: Some((9, 0.0)), ..Sim::default() };
    let mut r = open();
    assert_eq!(r.pump(&mut os), Pumped::Wait { until: 30.0, every: Some(0.05) });
    assert!(matches!(&r.said[..], [Said::KeysHeld(Some(k))] if k.len() == 2), "{:?}", r.said);
    assert!(os.calls.is_empty(), "never started while they're held");
    os.now = 0.3;
    os.held.clear();
    let p = r.pump(&mut os);
    assert!(matches!(p, Pumped::Wait { every: None, .. }), "the keys' pace over: {p:?}");
    assert_eq!(r.said.last(), Some(&Said::KeysHeld(None)));
    assert_eq!(os.calls, ["launch"]);
}

#[test]
fn another_item_picked_gives_it_up_and_quits_what_it_started() {
    // (While its keys are held: never started.)
    let mut os = Sim { held: vec!["option".into()], ..Sim::default() };
    let mut r = open();
    r.pump(&mut os);
    os.unwanted = true;
    assert!(failed("superseded")(&r.pump(&mut os)));
    assert!(os.calls.is_empty());
    // (While its window is awaited, Margin having started it: asked to quit, not waited for.)
    let mut os = Sim { process: Some((5, 0.0)), ..Sim::default() };
    let mut r = open();
    r.pump(&mut os);
    os.now = 0.2;
    os.unwanted = true;
    let p = r.pump(&mut os);
    assert!(failed("superseded")(&p), "{p:?}");
    assert_eq!(os.calls, ["launch", "quit 5"]);
    assert!(matches!(p, Pumped::Over(Outcome::Failed { previous: false, .. })), "that item's open is next");
}

#[test]
fn not_started_or_no_process_in_time_fails_its_launch() {
    let mut os = Sim { refuses: true, ..Sim::default() };
    let p = open().pump(&mut os);
    assert!(
        matches!(&p, Pumped::Over(Outcome::Failed { step: "launch", why, previous: false }) if why.contains("couldn't be started")),
        "{p:?}"
    );
    let mut os = Sim::default();
    let mut r = open();
    r.pump(&mut os);
    r.pump(&mut os);
    os.now = 10.0;
    let p = r.pump(&mut os);
    assert!(
        matches!(&p, Pumped::Over(Outcome::Failed { step: "launch", why, .. }) if why.contains("within 10 s")),
        "{p:?}"
    );
}

#[test]
fn the_one_shown_before_parked_first_and_a_window_over_the_sidebar_kept_out() {
    let mut os = Sim::with_app(40);
    os.window(3, 40);
    os.previous = true;
    os.placed = (false, true);
    let p = open().pump(&mut os);
    assert_eq!(os.calls, ["host 3 40 false", "retire", "place 3", "keep out 3"]);
    assert!(matches!(p, Pumped::Over(Outcome::Failed { step: "place", previous: true, .. })), "{p:?}");
    // (Not fitted, beside the sidebar: shown so.)
    let mut os = Sim::with_app(40);
    os.window(3, 40);
    os.placed = (false, false);
    assert_eq!(open().pump(&mut os), Pumped::Over(Outcome::Shown { window: 3, pid: 40, placed: false }));
    // (The one before couldn't be parked: given up, closed, nothing shown again.)
    let mut os = Sim::with_app(40);
    os.window(3, 40);
    os.previous = true;
    os.retire_fails = true;
    let p = open().pump(&mut os);
    assert_eq!(os.calls.last().map(String::as_str), Some("give up 3 true"));
    assert!(matches!(p, Pumped::Over(Outcome::Failed { step: "park", previous: false, .. })), "{p:?}");
}

#[test]
fn an_elevated_apps_window_isnt_hosted() {
    let mut os = Sim::with_app(40);
    os.window(3, 40);
    os.elevated = true;
    let p = open().pump(&mut os);
    assert!(
        matches!(&p, Pumped::Over(Outcome::Failed { step: "window", why, .. }) if why.contains("administrator")),
        "{p:?}"
    );
    assert!(!os.calls.iter().any(|c| c.starts_with("place")));
}

/// The open driven to its end, each wait's `until` reached with no event.
fn to_the_end(r: &mut OpenRun, os: &mut Sim) -> Pumped {
    let mut p = r.pump(os);
    while let Pumped::Wait { until, .. } = p {
        os.now = until;
        p = r.pump(os);
    }
    p
}

#[test]
fn the_persons_app_with_only_minimized_windows_is_left_as_it_is_and_said_minimized() {
    let mut os = Sim::with_app(40);
    os.window(3, 40);
    os.windows.listed = vec![(3, true)];
    os.windows.main = None;
    let p = to_the_end(&mut open(), &mut os);
    assert!(
        matches!(&p, Pumped::Over(Outcome::Minimized { window: 3, pid: 40, restorable: true, why, .. }) if why.contains("only minimized")),
        "{p:?}"
    );
    assert!(!os.calls.iter().any(|c| c.starts_with("quit")), "the person's: never quit");
    assert!(!os.calls.iter().any(|c| c.starts_with("host") || c.starts_with("restore")), "{:?}", os.calls);
}

#[test]
fn an_app_margin_started_whose_only_window_opens_minimized_is_said_minimized_never_quit() {
    // (Tirth, 2026-12-03: the card says so, with a way back; its app isn't quit for it.)
    let mut os = Sim { process: Some((77, 0.0)), ..Sim::default() };
    let mut r = open();
    r.pump(&mut os);
    os.now = 0.3;
    os.window(0x900, 77);
    os.windows.listed = vec![(0x900, true)];
    os.windows.main = None;
    let p = to_the_end(&mut r, &mut os);
    assert!(matches!(&p, Pumped::Over(Outcome::Minimized { window: 0x900, pid: 77, restorable: true, .. })), "{p:?}");
    assert!(!os.calls.iter().any(|c| c.starts_with("quit")), "never quit: {:?}", os.calls);
    assert!(r.launched_by_margin(), "Margin's still: its host's close quits it");
}

// The one before is never shown again for a minimized one (its card takes the page area), even ready; a failure
// before the show shows it again only when it's ready (the core's `show_previous_after_open`).
#[test]
fn the_one_before_follows_the_cores_rule_never_again_for_a_minimized_one() {
    let mut os = Sim::with_app(40);
    os.window(3, 40);
    os.windows.listed = vec![(3, true)];
    os.windows.main = None;
    (os.previous, os.previous_parked) = (true, true);
    let p = to_the_end(&mut open(), &mut os);
    assert!(matches!(&p, Pumped::Over(Outcome::Minimized { previous: false, .. })), "{p:?}");
    let mut os = Sim { refuses: true, previous: true, previous_parked: true, ..Sim::default() };
    let p = open().pump(&mut os);
    assert!(matches!(&p, Pumped::Over(Outcome::Failed { step: "launch", previous: true, .. })), "{p:?}");
}

#[test]
fn a_minimized_window_that_cant_be_restored_is_said_so() {
    let mut os = Sim::with_app(40);
    os.window(3, 40);
    os.windows.listed = vec![(3, true)];
    os.windows.main = None;
    os.unrestorable = true;
    let p = to_the_end(&mut open(), &mut os);
    assert!(matches!(&p, Pumped::Over(Outcome::Minimized { window: 3, restorable: false, .. })), "{p:?}");
}
