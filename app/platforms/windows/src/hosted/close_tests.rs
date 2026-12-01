//! A host's close against a simulated Windows: an app Margin started closed by its window then asked to quit, the
//! person's app given back and left running, a window that doesn't close in time, Margin's quit.

use super::*;

#[derive(Default)]
struct Sim {
    now: f64,
    open: bool,
    /// A press closes its window (else it stays open: an app asking to save).
    closes: bool,
    runs: bool,
    calls: Vec<String>,
}

impl CloseOs for Sim {
    fn now(&self) -> f64 {
        self.now
    }
    fn give_back(&mut self, host: &str) {
        self.calls.push(format!("give back {host}"));
    }
    fn open(&mut self, _window: i64) -> bool {
        self.open
    }
    fn press(&mut self, window: i64) -> bool {
        self.calls.push(format!("press {window}"));
        if self.closes {
            self.open = false;
        }
        true
    }
    fn ask_quit(&mut self, pid: i64) {
        self.calls.push(format!("ask quit {pid}"));
    }
    fn runs(&mut self, _pid: i64) -> bool {
        self.runs
    }
}

fn sim() -> Sim {
    Sim { open: true, closes: true, runs: true, ..Sim::default() }
}

/// What's known of a host as its close begins: an app Margin started, its only host, shown, asking nothing.
fn known() -> Known {
    Known { launched_by_margin: true, shares_app: false, shown: true, asking: false }
}

#[test]
fn asking_an_app_margin_started_is_asked_to_quit_at_once_its_window_left_where_it_is() {
    let mut os = sim();
    let mut c = Closing::new("app:notes", 9, 41, Exit::Watched, Known { asking: true, ..known() });
    assert_eq!(c.pump(&mut os), Pumped::Done { forgotten: false }, "the host stays until its app quits");
    assert_eq!(os.calls, ["ask quit 41"], "never given back, never pressed: its dialog stays answerable");
    assert!(c.said.contains(&Said::Asked(41)));
    // The person's app, or another host of the same app: given back as before, its dialog with it.
    let mut os = sim();
    let mut c =
        Closing::new("app:notes", 9, 41, Exit::Watched, Known { asking: true, launched_by_margin: false, ..known() });
    assert_eq!(c.pump(&mut os), Pumped::Done { forgotten: true });
    assert_eq!(os.calls, ["give back app:notes"]);
    // Margin's quit: every host closed as always (nothing kept for later).
    let mut os = sim();
    let mut c = Closing::new("app:notes", 9, 41, Exit::AtQuit, Known { asking: true, ..known() });
    assert_eq!(c.pump(&mut os), Pumped::Done { forgotten: true });
    assert_eq!(os.calls.first().map(String::as_str), Some("give back app:notes"));
}

#[test]
fn an_app_margin_started_given_back_its_window_closed_then_its_app_asked_to_quit() {
    let mut os = sim();
    let mut c = Closing::new("app:calc", 7, 40, Exit::Watched, known());
    assert_eq!(c.pump(&mut os), Pumped::Done { forgotten: true });
    assert_eq!(os.calls, ["give back app:calc", "press 7", "ask quit 40"]);
    assert!(c.said.contains(&Said::Asked(40)));
}

#[test]
fn the_persons_app_given_back_and_left_running() {
    let mut os = sim();
    let mut c = Closing::new("app:calc", 7, 40, Exit::Watched, Known { launched_by_margin: false, ..known() });
    assert_eq!(c.pump(&mut os), Pumped::Done { forgotten: true });
    assert_eq!(os.calls, ["give back app:calc"], "never closed, never asked to quit");
}

#[test]
fn another_host_of_its_app_keeps_it_running() {
    let mut os = sim();
    let mut c = Closing::new("app:calc", 7, 40, Exit::Watched, Known { shares_app: true, shown: false, ..known() });
    c.pump(&mut os);
    assert!(!os.calls.iter().any(|c| c.starts_with("ask quit") || c.starts_with("press")), "{:?}", os.calls);
}

#[test]
fn a_window_still_open_after_its_press_waits_its_cap_then_its_app_is_asked_all_the_same() {
    let mut os = Sim { closes: false, ..sim() };
    let mut c = Closing::new("app:notes", 9, 41, Exit::Watched, known());
    let Pumped::Wait { until } = c.pump(&mut os) else { panic!("waits for its window to close") };
    assert!(until > 0.0 && until <= 0.6 + 1e-9, "{until}");
    os.now = until;
    assert_eq!(c.pump(&mut os), Pumped::Done { forgotten: true });
    assert!(c.said.iter().any(|s| matches!(s, Said::Line(l) if l.contains("stillOpen"))), "{:?}", c.said);
    assert_eq!(os.calls.last().map(String::as_str), Some("ask quit 41"));
}

#[test]
fn margins_quit_asks_once_and_its_window_closed_is_done() {
    let mut os = sim();
    let mut c = Closing::new("app:calc", 7, 40, Exit::AtQuit, known());
    assert_eq!(c.pump(&mut os), Pumped::Done { forgotten: true });
    assert_eq!(os.calls.iter().filter(|c| c.starts_with("ask quit")).count(), 1);
}
