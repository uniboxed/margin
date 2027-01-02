//! A host's close on Windows (the Mac's HostEngine `closeNow`, `closeBeforeQuit`): margin-core's `CloseRun`
//! (host/closing.rs), driven over what Windows does (`CloseOs`). Every decision is the core's; Windows' meaning of its
//! steps: its window given back as it was found (its placement, its taskbar button), its close button pressed as
//! `WM_CLOSE` (a person's close: its app may ask to save), its app asked to quit as its other windows asked to close,
//! never ended by force. Its window revealed (`Reveal`) where it is: no longer a host, in front of every window, its
//! keys given to its dialog if it has one up (hosting.rs `reveal`); a press after a reveal that came after a press is
//! the first press standing (an app's prompt from it is up). Whether its app asks something (a dialog its window owns)
//! read at each pump of a row's close. `Detach` answers the row's close at once. Windows has no freeze, no Spaces and no
//! full screen of the Mac's kind: those steps do nothing, and `Hide` does nothing yet. Its window is always where it
//! can be pressed and never in a private place. Each pump goes as far as the run lets it and ends at a wait (read again
//! at the next event, or `READ_EVERY`, `until` at the latest) or at its end. OS-neutral, tested against a simulated
//! Windows.

use margin_core::host::close::{Exit, Facts};
use margin_core::host::closing::{CloseFacts, CloseRead, CloseRun, CloseStep, CloseWaits};

/// What Windows does for a close, one call each.
pub trait CloseOs {
    fn now(&self) -> f64;
    /// Its window given back as it was found (placement, taskbar button); nothing hosted of it from now.
    fn give_back(&mut self, host: &str);
    /// Whether the window is still open.
    fn open(&mut self, window: i64) -> bool;
    /// Its close button pressed (`WM_CLOSE`): whether it took (posted).
    fn press(&mut self, window: i64) -> bool;
    /// Its app asked to quit (its windows asked to close), once, not waited for.
    fn ask_quit(&mut self, pid: i64);
    /// Whether its app's process still runs.
    fn runs(&mut self, pid: i64) -> bool;
    /// Its window revealed where it is (hosting.rs `reveal`: no longer a host, in front, its keys): whether it came.
    fn reveal(&mut self, host: &str, window: i64) -> bool;
    /// Its app asks something now (a dialog its window owns up: hosting/apps.rs `asking`).
    fn asking(&mut self, window: i64) -> bool;
}

/// What a close tells the engine along the way.
#[derive(Clone, Debug, PartialEq)]
pub enum Said {
    Line(String),
    /// Its app was asked to quit (Margin's quit asks each app once).
    Asked(i64),
}

/// How a pump ended.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum Pumped {
    Wait {
        until: f64,
    },
    /// The host is forgotten (`false`: its app was asked to quit at once and the host stays).
    Done {
        forgotten: bool,
    },
}

/// What's known of a host as its close begins.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct Known {
    /// Margin started its app.
    pub launched_by_margin: bool,
    /// Another host has the same app.
    pub shares_app: bool,
    /// Shown now.
    pub shown: bool,
    /// Its app is asking something: a dialog its window owns is up, its window disabled under it (hosting/apps.rs
    /// `asking`).
    pub asking: bool,
}

/// One host's close: its host, window and app's process, its facts at the start.
pub struct Closing {
    pub host: String,
    window: i64,
    pid: i64,
    facts: Facts,
    run: CloseRun,
    answer: Option<bool>,
    pub said: Vec<Said>,
    /// The rest goes on in the background (`Detach`): the row's close answered now, the next item's show never waits.
    pub detached: bool,
    /// A row's close (its exit watched).
    watched: bool,
    /// Revealed (in front, its keys given to it); pressed once already (`WM_CLOSE` posted).
    revealed: bool,
    pressed: bool,
    /// Left to the person (`Left`): its window revealed, its question unanswered; finished later if it closes.
    pub left: bool,
}

/// How soon a waiting close is read again at the latest (the run's `every`, never more often): no event says a
/// revealed window's dialog was answered, or that a pressed window closed.
pub const READ_EVERY: f64 = 0.1;

/// A pump's steps at most (a run that never waits is a bug: read again soon rather than spin).
const STEPS: usize = 64;

impl Closing {
    pub fn new(host: &str, window: i64, pid: i64, exit: Exit, known: Known) -> Self {
        // (Windows' facts: an app's window in window mode, its frame Margin's while hosted; never a copy's, a member,
        // in a private place or refused its frame.)
        let facts = Facts {
            launched_by_margin: known.launched_by_margin,
            shares_app: known.shares_app,
            asking: known.asking,
            an_app: true,
            shown: known.shown,
            window_mode: true,
            frame_changed: true,
            person: !known.launched_by_margin,
            ..Facts::default()
        };
        Closing {
            host: host.to_string(),
            window,
            pid,
            facts,
            run: CloseRun::new(exit, CloseWaits::default()),
            answer: None,
            said: Vec::new(),
            detached: false,
            watched: exit == Exit::Watched,
            revealed: false,
            pressed: false,
            left: false,
        }
    }

    /// Its window, its app's process, and whether Margin started its app (a window left to the person, kept).
    pub fn left_window(&self) -> Option<(i64, i64, bool)> {
        self.left.then_some((self.window, self.pid, self.facts.launched_by_margin))
    }

    /// A row's close (not Margin's quit's): its app's exit watched once it's asked.
    pub fn watched(&self) -> bool {
        self.watched
    }

    fn line(&mut self, text: String) {
        self.said.push(Said::Line(format!("{}: {text}", self.host)));
    }

    fn ask(&mut self, os: &mut impl CloseOs) {
        os.ask_quit(self.pid);
        self.said.push(Said::Asked(self.pid));
    }

    /// As far as the run goes now.
    pub fn pump(&mut self, os: &mut impl CloseOs) -> Pumped {
        // (Whether its app asks something, read again at each pump of a row's close: a revealed window's dialog
        // answered is what lets its press come.)
        if self.watched {
            self.facts.asking = os.asking(self.window);
        }

        for _ in 0..STEPS {
            let f = CloseFacts { now: os.now(), host: self.facts, answer: self.answer.take() };
            match self.run.next(&f) {
                CloseStep::Read(CloseRead::KeepsWindows) => self.answer = Some(false),
                CloseStep::Read(CloseRead::InMargin) => self.answer = Some(false),
                CloseStep::Read(CloseRead::Pressable) => self.answer = Some(true),
                CloseStep::Read(CloseRead::Open) => self.answer = Some(os.open(self.window)),
                CloseStep::Read(CloseRead::Runs) => self.answer = Some(os.runs(self.pid)),
                CloseStep::Wait { until, every } => {
                    return Pumped::Wait { until: until.min(f.now + every.max(READ_EVERY)) };
                }
                CloseStep::Reveal => {
                    self.revealed = os.reveal(&self.host, self.window);
                    self.answer = Some(self.revealed);
                }
                CloseStep::Detach => self.detached = true,
                CloseStep::Left => {
                    self.left = true;
                    self.line("left to the person (in front, its app not asked to quit)".into());
                }
                CloseStep::GiveBack(_) => os.give_back(&self.host),
                CloseStep::Bring => self.answer = Some(true),
                // (No Spaces: its window is where the person is, revealed where it is.)
                CloseStep::BringToReveal => self.answer = Some(true),
                // (Revealed after a press: that press stands, never another. An app's prompt from it is up (only hidden
                // under Margin's window until the reveal), and Paint's own prompt goes at the next close as it came at
                // the first (seen on the PC): a press once more would take away what the person is to answer.)
                CloseStep::Press if self.revealed && self.pressed => self.answer = Some(true),
                CloseStep::Press => {
                    let took = os.press(self.window);
                    self.pressed |= took;
                    self.answer = Some(took);
                }
                CloseStep::ClosedFirst(end) => self.line(format!("its window closed first: {}", end.name())),
                CloseStep::CloseByCopy => self.answer = Some(false),
                CloseStep::AskQuit | CloseStep::AskQuitWatched => self.ask(os),
                CloseStep::Terminate => {
                    self.ask(os);
                    self.answer = Some(os.runs(self.pid));
                }
                CloseStep::QuitEnd(end) => self.line(format!("its app's quit: {end:?}")),
                CloseStep::Unfinished { .. } => self.line("its window still open as Margin quits".into()),
                CloseStep::Closed => return Pumped::Done { forgotten: true },
                CloseStep::Freeze
                | CloseStep::Hide { .. }
                | CloseStep::CloseFirst { .. }
                | CloseStep::Home
                | CloseStep::HomeBeforeQuit
                | CloseStep::OutOfSight
                | CloseStep::ToNormal { .. }
                | CloseStep::ToDesktop(_)
                | CloseStep::LeftParked
                | CloseStep::ReleaseOthers => {}
            }
        }
        Pumped::Wait { until: os.now() + 0.05 }
    }
}

#[cfg(test)]
#[path = "close_tests.rs"]
mod tests;
