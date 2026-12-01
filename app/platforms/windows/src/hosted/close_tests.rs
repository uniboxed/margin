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
    /// Its app asks something (a dialog of its own up).
    asking: bool,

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
    fn reveal(&mut self, host: &str, window: i64) -> bool {
        self.calls.push(format!("reveal {host} {window}"));
        true
    }
    fn asking(&mut self, _window: i64) -> bool {
        self.asking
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
fn asking_its_window_revealed_never_hidden_then_pressed_once_answered_and_its_app_asked_to_quit() {
    let mut os = Sim { asking: true, ..sim() };
    let mut c = Closing::new("app:notes", 9, 41, Exit::Watched, Known { asking: true, ..known() });
    let Pumped::Wait { until } = c.pump(&mut os) else { panic!("the person answers its dialog") };
    assert_eq!(until, READ_EVERY, "read again soon (no event says its dialog was answered), `quit` at most");
    assert_eq!(os.calls, ["reveal app:notes 9"], "never given back or hidden: its dialog in front, answerable");
    assert!(c.detached, "the row's close answered: the next item's show never waits for the person");
    os.now = 1.0;
    assert!(matches!(c.pump(&mut os), Pumped::Wait { .. }), "still asking: read again");
    os.asking = false;
    os.now = 2.0;
    assert_eq!(c.pump(&mut os), Pumped::Done { forgotten: true });
    assert_eq!(os.calls, ["reveal app:notes 9", "press 9", "ask quit 41"]);
    // The person's app asking: revealed and theirs, nothing pressed or asked.
    let mut os = Sim { asking: true, ..sim() };
    let mut c =
        Closing::new("app:notes", 9, 41, Exit::Watched, Known { asking: true, launched_by_margin: false, ..known() });
    assert_eq!(c.pump(&mut os), Pumped::Done { forgotten: true });
    assert_eq!(os.calls, ["reveal app:notes 9"]);
    // Never answered by `quit`: left to the person, its app not asked.
    let mut os = Sim { asking: true, ..sim() };
    let mut c = Closing::new("app:notes", 9, 41, Exit::Watched, Known { asking: true, ..known() });
    c.pump(&mut os);
    os.now = 6.0;
    assert_eq!(c.pump(&mut os), Pumped::Done { forgotten: true });
    assert_eq!(os.calls, ["reveal app:notes 9"]);
    assert!(c.said.iter().any(|s| matches!(s, Said::Line(l) if l.contains("left to the person"))), "{:?}", c.said);
    // Margin's quit: every host closed as always (nothing revealed).
    let mut os = Sim { asking: true, ..sim() };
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
fn a_window_still_open_after_its_press_is_revealed_then_closed_by_the_persons_answer_or_left_to_them() {
    // Its prompt (up since its press, hidden under Margin's window) answered once revealed, saved or discarded:
    // closed, its app asked to quit.
    let mut os = Sim { closes: false, ..sim() };
    let mut c = Closing::new("app:notes", 9, 41, Exit::Watched, known());
    let Pumped::Wait { until } = c.pump(&mut os) else { panic!("waits for its window to close") };
    assert!(until > 0.0 && until <= READ_EVERY + 1e-9, "read again soon: {until}");
    let mut done = None;
    os.now = until;
    for _ in 0..100 {
        if os.calls.iter().any(|c| c.starts_with("reveal")) {
            os.open = false;
        }
        match c.pump(&mut os) {
            Pumped::Wait { until } => os.now = until,
            d => {
                done = Some(d);
                break;
            }
        }
    }
    assert_eq!(done, Some(Pumped::Done { forgotten: true }));
    assert!(c.said.iter().any(|s| matches!(s, Said::Line(l) if l.contains("stillOpen"))), "{:?}", c.said);
    assert_eq!(os.calls, ["give back app:notes", "press 9", "reveal app:notes 9", "ask quit 41"]);
}
#[test]
fn margins_quit_asks_once_and_its_window_closed_is_done() {
    let mut os = sim();
    let mut c = Closing::new("app:calc", 7, 40, Exit::AtQuit, known());
    assert_eq!(c.pump(&mut os), Pumped::Done { forgotten: true });
    assert_eq!(os.calls.iter().filter(|c| c.starts_with("ask quit")).count(), 1);
}

#[test]
fn a_revealed_window_already_pressed_is_never_pressed_again_its_prompt_from_that_press_kept_up() {
    // (Seen on the PC: Paint's own prompt comes at a close and goes at the next one; the first press brought it up
    // while its window was given back under Margin's, so a press once more after the reveal would take it away.)
    let mut os = Sim { closes: false, ..sim() };
    let mut c = Closing::new("app:notes", 9, 41, Exit::Watched, known());
    for _ in 0..20 {
        match c.pump(&mut os) {
            Pumped::Wait { until } => os.now = until,
            Pumped::Done { .. } => break,
        }
    }
    assert_eq!(os.calls, ["give back app:notes", "press 9", "reveal app:notes 9"], "pressed once only");
    assert!(c.said.iter().any(|s| matches!(s, Said::Line(l) if l.contains("left to the person"))), "{:?}", c.said);
}
