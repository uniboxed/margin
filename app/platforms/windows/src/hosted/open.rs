//! One app's open on Windows (the Mac's HostEngine `openNew`, and `bringIn` in window mode): margin-core's runs in their
//! order, driven over what Windows reads and does (`OpenOs`). Its app made ready (host/launch.rs `LaunchRun`: a running
//! instance reused, or started once the keys it reads as it starts are let go), its window found (acquire.rs
//! `AcquireRun`), then shown (show.rs `ShowRun`); each run's rules are the core's, nothing is decided here.
//!
//! Driven at the OS's events and one timer: each `pump` reads afresh, goes as far as the runs let it (their reads and
//! actions done at once: Windows' are plain calls), and ends at a wait (read again at the next event, `until` at the
//! latest; the keys read every `keys_every` only while that step waits) or at the open's outcome. A wait is never a
//! sleep. OS-neutral, tested against a simulated Windows.

use margin_core::host::acquire::{
    AcquireFacts, AcquireFor, AcquireRun, AcquireStep, AcquireWaits, Candidate, quits_given_up, quits_no_window,
};
use margin_core::host::launch::{KeysEnd, LaunchFacts, LaunchFail, LaunchRun, LaunchStep, LaunchWaits};
use margin_core::host::show::{ShowFacts, ShowFail, ShowRun, ShowStep, show_previous_after_open};
use margin_core::host::waits::Waits;
use margin_core::system::ServerWindow;

/// An app's windows as one read gives them (hosting/apps.rs `AppWindows`): the window server's (none hosted) and what
/// the Mac's accessibility would list, with its main and focused window.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct AppRead {
    pub candidates: Vec<ServerWindow>,
    pub listed: Vec<(i64, bool)>,
    pub main: Option<i64>,
    pub focused: Option<i64>,
}

/// What Windows reads and does for an open, one call each.
pub trait OpenOs {
    /// The clock (seconds, monotonic).
    fn now(&self) -> f64;
    /// The open is still wanted (no other item picked in its Margin window since: the session's `open_wanted`).
    fn wanted(&self) -> bool;
    /// The app's processes now, oldest first.
    fn live(&mut self) -> Vec<i64>;
    /// The modifier keys held now (the core's names).
    fn held(&mut self) -> Vec<String>;
    /// Started by its id: whether Windows took it.
    fn launch(&mut self) -> bool;
    /// The windows of these processes.
    fn windows(&mut self, pids: &[i64]) -> AppRead;
    /// Whether this window is minimized (None: not read).
    fn minimized(&mut self, window: i64) -> Option<bool>;
    /// A minimized window Windows would restore for Margin (it's there, minimized, its app not above Margin's
    /// integrity: Windows refuses Margin's calls on an elevated app's windows).
    fn restorable(&mut self, window: i64) -> bool;
    /// Its processes' that are hosted now.
    fn pid_hosted(&self, pid: i64) -> bool;
    /// Hosted (recorded, its placement kept): Err why it can't be (an app running as administrator).
    fn host(&mut self, window: i64, pid: i64, launched_by_margin: bool) -> Result<(), String>;
    /// Another host is shown now, and whether it can be shown again (parked, nothing shown, still hosted).
    fn has_previous(&self) -> bool;
    fn previous_ready(&self) -> bool;
    /// The one shown parked; whether it took.
    fn retire(&mut self) -> bool;
    /// Shown at the page area: whether it's at it (`placed`), and, not, whether it covers the sidebar's share.
    fn place(&mut self, window: i64) -> (bool, bool);
    /// Kept out of sight, hosted still (its next show tries again).
    fn keep_out(&mut self, window: i64);
    /// Given up: given back (`close`: its first open: closed when Margin made it) or parked.
    fn give_up(&mut self, window: i64, close: bool);
    /// Asked to quit, not waited for.
    fn quit(&mut self, pid: i64);
}

/// What it tells the session and the log along the way.
#[derive(Clone, Debug, PartialEq)]
pub enum Said {
    /// The keys its app reads as it starts held (the loader says to let go of them); None: over.
    KeysHeld(Option<Vec<&'static str>>),
    Line(String),
    /// An instance a row's close asked to quit: its exit heard (`Exited`), or still running at its cap: Margin's again.
    Exited(i64),
    TakenBack(i64),
}

/// How the open ended.
#[derive(Clone, Debug, PartialEq)]
pub enum Outcome {
    Shown {
        window: i64,
        pid: i64,
        placed: bool,
    },
    /// `step`: the engine's step names (`superseded`, `launch`, `window`, `park`, `windowMode`, `place`); `previous`:
    /// the one shown before is shown again.
    Failed {
        step: &'static str,
        why: String,
        previous: bool,
    },
    /// Its app has only minimized windows (`window`, the one its card's click restores): not hosted, its app left
    /// running (never quit for it), the one shown before shown again; the session's card says so (core
    /// session/minimized.rs), with a way back when `restorable`.
    Minimized {
        window: i64,
        pid: i64,
        restorable: bool,
        why: String,
        /// The one shown before shown again: never (the core's rule): parked if it's still shown.
        previous: bool,
    },
}

/// An app's minimized window its card's click restores, from one read: its main window if it's minimized, else the
/// first minimized one listed (None: none is).
pub fn minimized_window(read: &AppRead) -> Option<i64> {
    let minimized = |n: &i64| read.listed.iter().any(|(w, m)| w == n && *m);
    read.main.filter(minimized).or_else(|| read.listed.iter().find(|(_, m)| *m).map(|(w, _)| *w))
}

/// What a pump ended at.
#[derive(Clone, Debug, PartialEq)]
pub enum Pumped {
    /// Read again at the next event, `until` at the latest, and `every` meanwhile when it's set (the keys').
    Wait {
        until: f64,
        every: Option<f64>,
    },
    Over(Outcome),
}

enum Phase {
    Ready { run: LaunchRun, asked: Option<bool>, keys: bool },
    Window { run: AcquireRun, started_now: bool },
    Show { run: ShowRun, window: i64, pid: i64, facts: ShowFacts },
    Over,
}

/// One open (an app's id, and what its app is called in its lines).
pub struct OpenRun {
    pub id: String,
    waits: Waits,
    phase: Phase,
    /// The app's process this open hosts (Margin started it, or the person's).
    pid: Option<i64>,
    launched_by_margin: bool,
    pub said: Vec<Said>,
}

/// A pump's reads and steps at most (a run that never waits is a bug: read again soon rather than spin).
const STEPS: usize = 64;

impl OpenRun {
    pub fn new(id: impl Into<String>, waits: Waits) -> Self {
        Self::with_dying(id, waits, Vec::new())
    }

    /// An open of an app whose instances a row's close asked to quit are still finishing (pid, when it was asked): each
    /// waited for first (the core's `LaunchRun`).
    pub fn with_dying(id: impl Into<String>, waits: Waits, dying: Vec<(i64, f64)>) -> Self {
        let launch = LaunchWaits {
            quit: waits.quit,
            keys: waits.keys,
            keys_every: waits.keys_every,
            launch: waits.launch,
            every: waits.every,
        };
        // (No instance finishing yet: a row's close asks its app to quit with the core's close, MacPro's step 7.)
        let run = LaunchRun::new(dying, launch);
        OpenRun {
            id: id.into(),
            waits,
            phase: Phase::Ready { run, asked: None, keys: false },
            pid: None,
            launched_by_margin: false,
            said: Vec::new(),
        }
    }

    /// Margin started its app for this open (its host's close quits it).
    pub fn launched_by_margin(&self) -> bool {
        self.launched_by_margin
    }

    pub fn is_over(&self) -> bool {
        matches!(self.phase, Phase::Over)
    }

    fn line(&mut self, text: String) {
        self.said.push(Said::Line(text));
    }

    fn over(&mut self, o: Outcome) -> Pumped {
        self.phase = Phase::Over;
        Pumped::Over(o)
    }

    fn failed(&mut self, step: &'static str, why: impl Into<String>, previous: bool) -> Pumped {
        self.over(Outcome::Failed { step, why: why.into(), previous })
    }

    /// A first open failed before its show (its app not ready, no window, given up): the one before shown again by the
    /// core's rule (host/show.rs `show_previous_after_open`). (On Windows it was never parked for this open: its show
    /// parks it first, so it's still shown and nothing is shown again.)
    fn open_failed(
        &mut self,
        os: &mut impl OpenOs,
        step: &'static str,
        why: impl Into<String>,
        superseded: bool,
    ) -> Pumped {
        let previous = show_previous_after_open(superseded, os.previous_ready(), false);
        self.failed(step, why, previous)
    }

    /// As far as the runs go now.
    pub fn pump(&mut self, os: &mut impl OpenOs) -> Pumped {
        for _ in 0..STEPS {
            if let Some(p) = self.step(os) {
                return p;
            }
        }
        let now = os.now();
        Pumped::Wait { until: now + self.waits.every, every: None }
    }

    /// One read and what it leads to: Some, the pump is over.
    fn step(&mut self, os: &mut impl OpenOs) -> Option<Pumped> {
        match std::mem::replace(&mut self.phase, Phase::Over) {
            Phase::Ready { run, asked, keys } => self.ready(os, run, asked, keys),
            Phase::Window { run, started_now } => self.window(os, run, started_now),
            Phase::Show { run, window, pid, facts } => self.show(os, run, window, pid, facts),
            Phase::Over => Some(Pumped::Wait { until: os.now(), every: None }),
        }
    }

    fn ready(&mut self, os: &mut impl OpenOs, mut run: LaunchRun, asked: Option<bool>, keys: bool) -> Option<Pumped> {
        let f =
            LaunchFacts { now: os.now(), live: os.live(), held: os.held(), wanted: os.wanted(), asked, closing: false };
        let step = run.next(&f);
        let keep = |s: &mut Self, asked: Option<bool>, keys: bool| s.phase = Phase::Ready { run, asked, keys };
        match step {
            LaunchStep::Wait { until, every } => {
                keep(self, asked, keys);
                Some(Pumped::Wait { until, every: keys.then_some(every) })
            }
            LaunchStep::Exited(pid) => {
                self.line(format!("{}: its last instance (pid {pid}) quit", self.id));
                self.said.push(Said::Exited(pid));
                keep(self, asked, keys);
                None
            }
            LaunchStep::TakeBack(pid) => {
                self.line(format!("{}: pid {pid} didn't quit within its wait: Margin's again", self.id));
                self.said.push(Said::TakenBack(pid));
                keep(self, asked, keys);
                None
            }
            LaunchStep::KeysHeld(held) => {
                self.said.push(Said::KeysHeld(Some(held)));
                keep(self, asked, true);
                None
            }
            LaunchStep::KeysDone(end) => {
                self.said.push(Said::KeysHeld(None));
                if end == KeysEnd::StillHeld {
                    self.line(format!("{}: its keys still held at their wait's end: started all the same", self.id));
                }
                keep(self, asked, false);
                None
            }
            LaunchStep::Launch => {
                let took = os.launch();
                keep(self, Some(took), keys);
                // (A launch taken ends the pump: it may have taken seconds (a fresh copy of an exe scanned, a cold
                // machine), and a pump reads the time once, so what follows is read at the next pump's own time: the
                // launch's cap and the window's waits counted from after it, never a second launch for time it took.)
                took.then(|| Pumped::Wait { until: os.now(), every: None })
            }
            LaunchStep::Reuse(pid) => self.app_ready(pid, false, f.now),
            LaunchStep::Launched(pid) => self.app_ready(pid, true, f.now),
            LaunchStep::Failed(LaunchFail::Superseded) => {
                Some(self.open_failed(os, "superseded", "another item was picked", true))
            }
            LaunchStep::Failed(LaunchFail::NotStarted) => {
                let why = format!("{} couldn't be started", self.id);
                Some(self.open_failed(os, "launch", why, false))
            }
            LaunchStep::Failed(LaunchFail::NoProcess) => {
                let why = format!("{} didn't start within {} s", self.id, self.waits.launch as i64);
                Some(self.open_failed(os, "launch", why, false))
            }
        }
    }

    /// Its app ready (`started_now`: Margin started it for this open; the person's own is hosted as it is, never quit):
    /// its window looked for from now.
    fn app_ready(&mut self, pid: i64, started_now: bool, now: f64) -> Option<Pumped> {
        self.pid = Some(pid);
        self.launched_by_margin = started_now;
        // (Windows' reopen launches the exe again: never for an app this open started, the core's rule.)
        let of = AcquireFor {
            is_app: true,
            personal: !started_now,
            checks_wanted: true,
            reopen_starts_again: true,
            fixed_pid: false,
        };
        let w = &self.waits;
        let waits = AcquireWaits {
            window: w.window,
            person_window: w.person_window,
            server_after: w.server_after,
            unhide: w.unhide,
            reopen_after: w.reopen_after,
            reopen: w.reopen,
            every: w.every,
        };
        self.phase = Phase::Window { run: AcquireRun::new(of, waits, now), started_now };
        None
    }

    fn window(&mut self, os: &mut impl OpenOs, mut run: AcquireRun, started_now: bool) -> Option<Pumped> {
        let now = os.now();
        // (Every process of the app: a packaged app's window may be another of its processes', its frame's.)
        let live = os.live();
        let read = os.windows(&live);
        let candidates: Vec<Candidate> = read
            .candidates
            .iter()
            .map(|w| Candidate { window: w.clone(), in_space: true, own_full_screen: false })
            .collect();
        let mut f = AcquireFacts {
            now,
            wanted: os.wanted(),
            runs: !live.is_empty(),
            candidates,
            // (Windows has no app-wide hide.)
            hidden: Some(false),
            owners_known: false,
            ..AcquireFacts::default()
        };
        loop {
            match run.next(&f) {
                AcquireStep::ReadListed => {
                    f.listed = Some(read.listed.clone());
                    f.main = read.main;
                    f.focused = read.focused;
                }
                AcquireStep::ReadOne(n) => {
                    let known = read.listed.iter().find(|(w, _)| *w == n).map(|(_, m)| *m);
                    f.one = Some(known.or_else(|| os.minimized(n)));
                }
                AcquireStep::Unhide | AcquireStep::LadderUnhide => f.unhid = Some(false),
                AcquireStep::Reopen { ladder } => {
                    let sent = os.launch();
                    f.reopened = Some(sent);
                    let how = if ladder { "no window it can host" } else { "running with no window" };
                    self.line(format!("{}: {how} → launched again{}", self.id, if sent { "" } else { " (not taken)" }));
                }
                AcquireStep::Wait { until, .. } => {
                    self.phase = Phase::Window { run, started_now };
                    return Some(Pumped::Wait { until, every: None });
                }
                AcquireStep::Found { number, how } => {
                    let pid = read
                        .candidates
                        .iter()
                        .find(|w| w.number == number)
                        .map(|w| i64::from(w.pid))
                        .or(self.pid)
                        .unwrap_or(0);
                    self.pid = Some(pid);
                    self.line(format!("{}: its window {number:#x} chosen ({how:?})", self.id));
                    if let Err(why) = os.host(number, pid, self.launched_by_margin) {
                        self.quit_if(os, started_now);
                        return Some(self.open_failed(os, "window", why, false));
                    }
                    let run = ShowRun::new(true, false, os.has_previous());
                    self.phase = Phase::Show { run, window: number, pid, facts: ShowFacts::default() };
                    return None;
                }
                AcquireStep::GivenUp => {
                    let pid = self.pid.unwrap_or(0);
                    if quits_given_up(self.launched_by_margin, os.pid_hosted(pid)) {
                        os.quit(pid);
                        self.line(format!("{}: its open given up: pid {pid} asked to quit, not waited for", self.id));
                    }
                    return Some(self.open_failed(os, "superseded", "another item was picked", true));
                }
                AcquireStep::NoWindow { minimized_only } => {
                    // (Only minimized windows: its main one if it's among them, else the first listed; said so, its
                    // app left running, whoever started it: Tirth's card, core session/minimized.rs.)
                    if let Some(window) = minimized_window(&read).filter(|_| minimized_only) {
                        let restorable = os.restorable(window);
                        let way = if restorable { "it can be restored" } else { "Windows won't restore it for Margin" };
                        self.line(format!(
                            "{}: only minimized windows ({window:#x}: {way}): its app left running",
                            self.id
                        ));
                        let why = format!("{} has only minimized windows", self.id);
                        let pid = self.pid.unwrap_or(0);
                        // (Never the one before again: its card takes the page area, the core's rule.)
                        let previous = show_previous_after_open(false, os.previous_ready(), true);
                        return Some(self.over(Outcome::Minimized { window, pid, restorable, why, previous }));
                    }
                    self.quit_if(os, started_now);
                    let why = if !self.launched_by_margin && minimized_only {
                        format!("{} has only minimized windows: left as they are", self.id)
                    } else if !self.launched_by_margin {
                        format!("{} is open with no window Margin can host", self.id)
                    } else {
                        format!("no window within {} s", self.waits.window as i64)
                    };
                    return Some(self.open_failed(os, "window", why, false));
                }
            }
        }
    }

    /// No window hosted: its app quit when this open started it, or when Margin started it and nothing of it is hosted.
    fn quit_if(&mut self, os: &mut impl OpenOs, started_now: bool) {
        let pid = self.pid.unwrap_or(0);
        if pid != 0 && quits_no_window(started_now, self.launched_by_margin, true, os.pid_hosted(pid)) {
            os.quit(pid);
            self.line(format!("{}: pid {pid} asked to quit", self.id));
        }
    }

    fn show(
        &mut self,
        os: &mut impl OpenOs,
        mut run: ShowRun,
        window: i64,
        pid: i64,
        mut facts: ShowFacts,
    ) -> Option<Pumped> {
        loop {
            facts.previous_ready = os.previous_ready();
            match run.next(&facts) {
                ShowStep::Retire => facts.retired = Some(os.retire()),
                // (Windows has no Spaces: a window is where Margin shows windows already.)
                ShowStep::MoveIn => facts.moved_in = Some(true),
                ShowStep::Place => facts.placed = Some(os.place(window)),
                ShowStep::KeepOut { show_previous } => {
                    os.keep_out(window);
                    let why = "not fitted to the page area, and it would cover Margin's sidebar: kept out of sight";
                    return Some(self.failed(ShowFail::Place.name(), why, show_previous));
                }
                ShowStep::Shown { placed } => return Some(self.over(Outcome::Shown { window, pid, placed })),
                ShowStep::GiveUp { step, close, show_previous } => {
                    os.give_up(window, close);
                    let why = match step {
                        ShowFail::Park => "the one shown before couldn't be parked",
                        ShowFail::WindowMode => "its window couldn't be brought in",
                        ShowFail::Place => "it couldn't be placed",
                    };
                    return Some(self.failed(step.name(), why, show_previous));
                }
            }
        }
    }
}

#[cfg(test)]
#[path = "open_tests.rs"]
mod tests;
