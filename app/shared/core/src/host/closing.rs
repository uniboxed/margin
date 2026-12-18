//! A host's close and Margin's quit (HostEngine `closeNow`, `closeBeforeQuit`, `quitApp`, `quitAll`), the same on
//! every OS. Runs the shell drives: at each `next` it gives the host's facts as they are now (close.rs `Facts`, read
//! then: a step before may have changed them) and the answer to the step it was asked last (a read, or what it did),
//! and does what the step says. `Wait` is a cap, never a sleep: the shell reads again `every` (the Mac) or at its next
//! event (Windows), and `until` is always the next moment something is due. Each decision is close.rs's, asked at its
//! point. The OS's own ideas (the Mac's freeze, Spaces, full screen, Accessibility's press) are steps the shell does.
//!
//! One host's close (`CloseRun`), in order:
//! 1. A row's close of an app (close.rs `hides_first`) hides it at once (`Hide`: out of sight, no longer a host, its
//!    app finishing from now when this close quits it) and lets the engine's queue go (`Detach`): the next item's show
//!    never waits for what follows. Everything after runs with Margin's window over it (`covered`): no freeze.
//!
//!    Its app asking something (close.rs `reveals`): never hidden. Its window revealed instead (`Reveal`: in front of
//!    Margin, its keys, no longer a host), the queue let go, and the person answers: the person's app is theirs from
//!    then; one this close quits is pressed once its question is answered (gone meanwhile: the close goes on), or left
//!    to the person still asking at `quit` (`Left`). A hidden row's close whose app asks something after its press
//!    (that press's question: a sheet, an alert), whatever the press said (taken, or not by the OS's word: an alert
//!    run just after the press returned), is revealed at once and never pressed again: the person answers it within
//!    `quit`; its window gone then, the close goes on; still open (cancelled, or unanswered), left. One still open
//!    after its press with nothing asked (something holds it: a prompt the person can't see) is revealed and pressed
//!    once more: gone within `close`, the close goes on; still open, left where the person puts it, its app never
//!    asked to quit. A press not taken is looked at for `close` all the same (its app's answer: a question, or its
//!    window gone) before it counts as not pressed. A window left and gone later finishes its close (close.rs
//!    `left_gone_quits`, the OS side's).
//! 2. Under the freeze when its giving back is seen; what's given back first (its frame, or out of full screen).
//! 3. Its app quits (one Margin started no other host shares). Its window may be closed by its close button first:
//!    asked of its app (does it keep its windows across a quit); if not, brought where it can be pressed (failed: quit
//!    with it open), pressed (retried `close_press` when it was just brought), gone within `close`.
//! 4. Not closed: a window-mode one and the person's go home. Where it goes before the quit (its Desktop, or out of
//!    sight while Margin waits), read whether it's in Margin's place then.
//! 5. A copy's window: a normal window, closed by its copy (not: on the Desktop meanwhile). At Margin's quit both
//!    where it's parked, under the freeze (its exit from full screen is drawn over the Desktop); not closed then, left
//!    there for its Safari's exit (`LeftParked`). A browser
//!    window not Margin's to close: left to the person on the Desktop.
//! 6. Its app's other windows released (no other host shares it), then its app asked to quit by the close's kind:
//!    Margin's quit asks once, a row's close asks and watches in the background, a failed open waits for it within
//!    `quit` (`QuitRun`: not gone then, its window on the Desktop from a private place, and the host failed `quit`).
//! 7. A row's close that asked its app with its window still open (close.rs `watches_answer`: kept, taken home; or its
//!    press didn't close it): its app's answer watched until its exit or `quit` after the ask. Asking something
//!    instead of quitting (a save or keep-this-document question, out of sight where its window went): its window
//!    brought back into Margin's place (`BringToReveal`) and revealed there (`Reveal`), the person's to answer, its
//!    app's quit standing (answered: it quits; cancelled: its window the person's, left). Not brought or not revealed:
//!    left where it is, its exit watched as before.
//! 8. At Margin's quit, what's unfinished for the marker (a window still open), then the host forgotten (`Closed`).
//!
//! Margin's quit (`QuitAllRun`): the operation under way (and a row's close finishing in the background) waited for
//! `quit_held` at most; every host closed at once,
//! the one shown first then the others by id (each its own `CloseRun`, interleaved: never one run for all); the
//! shell's own leftovers; the apps a row's close asked that didn't quit taken back; every app Margin started not asked
//! yet asked, in pid order; the apps that still run with a window out of sight (`QuitAllFacts::parked`) waited for
//! `quit` at most, those still running then having those windows put on the Desktop; the shell's finish.

use super::close::{
    self, BeforeQuit, Exit, Facts, GiveBack, before_quit, before_quit_asks, close_first_asks, copy_close_in_place,
    copy_window_left_parked, copy_window_to_desktop, home_after, left_to_the_person,
};

/// The waits a close reads (the shell's options).
#[derive(Clone, Copy, Debug, PartialEq, serde::Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CloseWaits {
    /// A failed open's close waits this long for its app's exit.
    pub quit: f64,
    /// A window pressed by its close button: gone by then; its press retried this long when it was just brought.
    pub close: f64,
    pub close_press: f64,
    /// How often an app's exit is read (`every`), a press and its window's close (`look_every`: the Mac's
    /// `lookEvery`).
    pub every: f64,
    pub look_every: f64,
}

/// How often a press and its window's close are looked at (the Mac's `lookEvery`).
pub const LOOK_EVERY: f64 = 0.05;

impl Default for CloseWaits {
    fn default() -> Self {
        let w = super::waits::Waits::default();
        CloseWaits { quit: w.quit, close: w.close, close_press: w.close_press, every: w.every, look_every: LOOK_EVERY }
    }
}

/// What a close asks the shell to read; the answer, a yes or no, comes in the next facts.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum CloseRead {
    /// Its app keeps its windows across a quit (the person's setting, or the app's own).
    KeepsWindows,
    /// Its window is in Margin's place (the Mac: Margin's Space).
    InMargin,
    /// Its window is where its close button can be pressed (the Mac: on the current Space).
    Pressable,
    /// Its window is still open (the window server lists it).
    Open,
    /// Its app's process still runs.
    Runs,
}

impl CloseRead {
    pub fn name(self) -> &'static str {
        match self {
            CloseRead::KeepsWindows => "keepsWindows",
            CloseRead::InMargin => "inMargin",
            CloseRead::Pressable => "pressable",
            CloseRead::Open => "open",
            CloseRead::Runs => "runs",
        }
    }
}

/// How closing a window by its close button ended.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum CloseFirstEnd {
    /// Gone within `close` of its press.
    Closed,
    /// Its press didn't take (within `close_press` when it was just brought).
    NotPressed,
    /// Pressed, still open at `close`.
    StillOpen,
    /// It couldn't be brought where it can be pressed.
    NotBrought,
}

impl CloseFirstEnd {
    pub fn name(self) -> &'static str {
        match self {
            CloseFirstEnd::Closed => "closed",
            CloseFirstEnd::NotPressed => "notPressed",
            CloseFirstEnd::StillOpen => "stillOpen",
            CloseFirstEnd::NotBrought => "notBrought",
        }
    }
}

/// Why a window goes to the Desktop.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum ToDesktop {
    /// A copy's window its copy didn't close: there meanwhile, closed later.
    CopyNotClosed,
    /// A browser window not made by a copy for Margin: not Margin's to close.
    LeftToPerson,
}

impl ToDesktop {
    pub fn name(self) -> &'static str {
        match self {
            ToDesktop::CopyNotClosed => "copyNotClosed",
            ToDesktop::LeftToPerson => "leftToPerson",
        }
    }
}

/// How an app's waited quit ended.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum QuitEnd {
    /// No app runs as it: forgotten, nothing asked.
    NotListed,
    /// Its process gone within `quit`: forgotten.
    Gone,
    /// Still running at `quit`: it didn't quit (said, the host failed `quit`), its window on the Desktop when it was in
    /// a private place (`to_desktop`).
    NotQuit { to_desktop: bool },
}

/// What the shell read now.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct CloseFacts {
    pub now: f64,
    /// The host's facts now (`asking` and `shares_app` included).
    pub host: Facts,
    /// The answer to the step asked last (a read's, or whether what it did took); None for a step with no answer.
    pub answer: Option<bool>,
}

/// What the shell does now.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum CloseStep {
    /// Read this; give it as the answer.
    Read(CloseRead),
    /// Read again `every` (or at the next event), `until` at the latest.
    Wait {
        until: f64,
        every: f64,
    },
    /// A row's close of an app: out of sight at once, before anything else (the Mac: Margin's window over it, no
    /// longer the window shown in its page area), and no longer a host for anything else (said closed);
    /// `finishing`: the close intends to quit this app, so it is finishing from now
    /// (exits.rs: an open of that app meanwhile waits for it).
    Hide {
        finishing: bool,
    },
    /// The rest of the close goes on in the background: the engine's queue let go (whatever is asked next, the next
    /// item's show first, never waits for the slow part). If the shell finds a second document while
    /// checking an ambiguous exit, it can withdraw a pending quit with an explicit false answer.
    Detach,
    /// Hold the freeze until the run is over (its giving back is seen).
    Freeze,
    /// Give this back first (then it's no longer the one shown).
    GiveBack(GiveBack),
    /// Closing it by its close button begins (`freeze`: under the freeze until `ClosedFirst`, the Mac's, when its
    /// window brought where it's pressed would be seen).
    CloseFirst {
        freeze: bool,
    },
    /// Bring its window where it can be pressed; give whether it came.
    Bring,
    /// Press its close button; give whether it took.
    Press,
    /// Closing it by its close button ended.
    ClosedFirst(CloseFirstEnd),
    /// A row's close of an app asking something, or whose window stayed open after its press: its window in front of
    /// Margin's, the keys given to it, so the person sees and answers what it asks (never hidden or parked again, no
    /// longer a host); give whether it came.
    Reveal,
    /// A row's close's app answered its quit with a question, its window out of sight (taken home first): its window
    /// brought back into Margin's place (the Mac: Margin's Space, while it's the current one), to be revealed there;
    /// give whether it came.
    BringToReveal,
    /// A revealed window still asking at `quit`, or still open at `close` after its press once more (its prompt
    /// cancelled): left where the person puts it, its app never asked to quit. Forgotten next.
    Left,
    /// Take its window home (its Desktop, as it was).
    Home,
    /// Not waiting for its app: its window home before the ask (away meanwhile).
    HomeBeforeQuit,
    /// Waiting for its app, its window in Margin's place: out of sight until its quit is done.
    OutOfSight,
    /// A copy's window back to a normal window (`in_place`: where it's parked, never onto the Desktop first: close.rs
    /// `copy_close_in_place`).
    ToNormal {
        in_place: bool,
    },
    /// Its copy closes it; give whether it confirmed.
    CloseByCopy,
    ToDesktop(ToDesktop),
    /// Margin's quit: its copy didn't close it; left where it's parked, out of sight, for its Safari's exit to take
    /// (close.rs `copy_window_left_parked`): the shell keeps its private Space for `QuitAllRun`'s wait.
    LeftParked,
    /// Its app's leftovers and strips Margin parked released (onto its Desktop).
    ReleaseOthers,
    /// Margin's quit: its app asked to quit once, never waited for.
    AskQuit,
    /// A row's close: its app asked to quit once, its exit watched in the background (exits.rs).
    AskQuitWatched,
    /// A failed open's close: its app asked to quit; give whether an app runs as it (asked).
    Terminate,
    QuitEnd(QuitEnd),
    /// Margin's quit couldn't finish it: kept in the marker (`as_member`: the next launch takes it out of full screen).
    Unfinished {
        as_member: bool,
    },
    /// Forget the host (said closed). The run is over.
    Closed,
}

impl CloseStep {
    /// Whether the run is over with this step.
    pub fn is_last(&self) -> bool {
        matches!(self, CloseStep::Closed)
    }
}

/// Where a close is.
#[derive(Clone, Debug)]
enum Phase {
    Start,
    Detach,
    Freeze,
    GiveBack,
    Quits,
    KeepsWindows,
    CloseFirst,
    Pressable,
    Bring,
    /// Its window revealed (`again`: after a press that left it open, then pressed once more).
    Reveal {
        again: bool,
    },
    /// Revealed while asking: the person answers until `until`; then pressed, or left to them. `pressed`: the question
    /// is this close's press's: answered, never pressed again (its window gone within `close`, or left).
    Answering {
        until: f64,
        pressed: bool,
    },
    /// Its press: pressed again until `until` (set at the first press) when it was just brought.
    Press {
        until: Option<f64>,
    },
    /// Pressed: its window's close looked at until `until`.
    Gone {
        until: f64,
    },
    /// A hidden close's press not taken (the OS's word): its app's answer looked for until `until` all the same (its
    /// question up, or its window gone: the press took after all).
    Unpressed {
        until: f64,
    },
    Home,
    BeforeQuit {
        asked: bool,
    },
    Copy,
    CopyClose,
    Release,
    Quit,
    /// Its app asked to quit with its window open: its answer watched until `until` (`quit` after the ask), its exit
    /// or a question, whichever comes first.
    Watch {
        until: Option<f64>,
    },
    /// Its app answered its quit with a question: its window brought back into Margin's place, then revealed.
    BringToReveal,
    RevealAnswer,
    Quitting(QuitRun),
    /// At Margin's quit: its window still open (read first), then whether it's in Margin's place.
    Unfinished {
        open: bool,
    },
    Forget,
    Done,
}

/// One host's close.
#[derive(Clone, Debug)]
pub struct CloseRun {
    exit: Exit,
    waits: CloseWaits,
    phase: Phase,
    /// Decided at the point its app's quit is (another host sharing its app then; whether its app quits), or as it hid
    /// (`decided`: kept, so what `Hide` said of its finishing is what's done).
    shares: bool,
    quits: bool,
    decided: bool,
    /// Its window closed by its close button; just brought where it can be pressed.
    closed: bool,
    brought: bool,
    /// Hidden first (a row's close of an app); revealed since (in front, the person's to answer).
    hidden: bool,
    revealed: bool,
}

impl CloseRun {
    pub fn new(exit: Exit, waits: CloseWaits) -> Self {
        CloseRun {
            exit,
            waits,
            phase: Phase::Start,
            shares: false,
            quits: false,
            decided: false,
            closed: false,
            brought: false,
            hidden: false,
            revealed: false,
        }
    }

    pub fn is_done(&self) -> bool {
        matches!(self.phase, Phase::Done)
    }

    /// After its press, a hidden row's close whose app asks something now (that press's question): revealed.
    fn asks_after_press(&self, h: &Facts) -> bool {
        self.hidden && !self.revealed && h.asking
    }

    /// Its close by its close button over (`end`, as the press read), its window revealed next with its press's
    /// question (`Reveal { again }`: answered, never pressed again).
    fn revealed_after(&mut self, end: CloseFirstEnd) -> CloseStep {
        self.phase = Phase::Reveal { again: true };
        CloseStep::ClosedFirst(end)
    }

    /// The next step, from what the shell read now.
    pub fn next(&mut self, f: &CloseFacts) -> CloseStep {
        let w = self.waits;
        let h = &f.host;
        let mut answer = f.answer;
        loop {
            let asks = self.asks_after_press(h);
            match &mut self.phase {
                Phase::Done => return CloseStep::Closed,
                Phase::Start => {
                    if close::hides_first(self.exit, h) {
                        self.shares = h.shares_app;
                        self.quits = close::quits(h);
                        self.decided = true;
                        if close::reveals(self.exit, h) {
                            self.phase = Phase::Reveal { again: false };
                            continue;
                        }
                        self.hidden = true;
                        self.phase = Phase::Detach;
                        return CloseStep::Hide { finishing: self.quits };
                    }
                    self.phase = Phase::Freeze;
                }
                Phase::Reveal { again } => {
                    let again = *again;
                    match answer.take() {
                        None => return CloseStep::Reveal,
                        Some(true) => {
                            self.revealed = true;
                            if again && h.asking {
                                // (Its press's question up: the person's to answer, never pressed again.)
                                self.phase = Phase::Answering { until: f.now + w.quit, pressed: true };
                            } else if again {
                                self.brought = true;
                                self.phase = Phase::Press { until: None };
                            } else {
                                self.phase = Phase::Detach;
                            }
                        }
                        // (Not brought in front: closed as before, hidden first or taken home.)
                        Some(false) if again => self.phase = Phase::Home,
                        Some(false) => {
                            self.hidden = true;
                            self.phase = Phase::Detach;
                            return CloseStep::Hide { finishing: self.quits };
                        }
                    }
                }
                Phase::Detach => {
                    // (Revealed: nothing given back, frozen or taken home; the person answers, or it's theirs.)
                    self.phase = match (self.revealed, self.quits) {
                        (false, _) => Phase::Freeze,
                        (true, true) => Phase::Answering { until: f.now + w.quit, pressed: false },
                        (true, false) => Phase::Forget,
                    };
                    return CloseStep::Detach;
                }
                Phase::Answering { until, pressed } => match answer.take() {
                    None => return CloseStep::Read(CloseRead::Open),
                    // (Its app closed it meanwhile: the close goes on, nothing to press.)
                    Some(false) if *pressed => {
                        self.phase = Phase::Home;
                        self.closed = true;
                        return CloseStep::ClosedFirst(CloseFirstEnd::Closed);
                    }
                    Some(false) => {
                        self.closed = true;
                        self.phase = Phase::Home;
                    }
                    Some(true) if h.asking && f.now >= *until => {
                        self.phase = Phase::Forget;
                        return CloseStep::Left;
                    }
                    Some(true) if h.asking => return CloseStep::Wait { until: *until, every: w.look_every },
                    // (Its press's question answered: its window goes within `close` (saved or discarded), or stays
                    // (cancelled: left). Never pressed again.)
                    Some(true) if *pressed => self.phase = Phase::Gone { until: f.now + w.close },
                    Some(true) => {
                        self.brought = true;
                        self.phase = Phase::Press { until: None };
                    }
                },
                Phase::Freeze => {
                    // Only the first step after a hidden detach can withdraw a quit.
                    // Keep the ordinary give-back and release of parked windows.
                    if self.hidden && self.quits && answer.take() == Some(false) {
                        self.quits = false;
                        self.shares |= h.shares_app;
                    }
                    self.phase = Phase::GiveBack;
                    if close::freeze(h) || close::quit_exit_freeze(self.exit, h) {
                        return CloseStep::Freeze;
                    }
                }
                Phase::GiveBack => {
                    self.phase = Phase::Quits;
                    return CloseStep::GiveBack(close::give_back(h));
                }
                Phase::Quits => {
                    if !self.decided {
                        self.shares = h.shares_app;
                        self.quits = close::quits(h);
                    }
                    self.phase = if close_first_asks(self.quits, h) { Phase::KeepsWindows } else { Phase::Home };
                }
                Phase::KeepsWindows => match answer.take() {
                    None => return CloseStep::Read(CloseRead::KeepsWindows),
                    Some(true) => self.phase = Phase::Home,
                    Some(false) => self.phase = Phase::CloseFirst,
                },
                Phase::CloseFirst => {
                    self.phase = Phase::Pressable;
                    return CloseStep::CloseFirst { freeze: close::press_freeze(h) };
                }
                Phase::Pressable => match answer.take() {
                    None => return CloseStep::Read(CloseRead::Pressable),
                    Some(true) => self.phase = Phase::Press { until: None },
                    Some(false) => self.phase = Phase::Bring,
                },
                Phase::Bring => match answer.take() {
                    None => return CloseStep::Bring,
                    Some(true) => {
                        self.brought = true;
                        self.phase = Phase::Press { until: None };
                    }
                    Some(false) => {
                        self.phase = Phase::Home;
                        return CloseStep::ClosedFirst(CloseFirstEnd::NotBrought);
                    }
                },
                Phase::Press { until } => match (answer.take(), *until) {
                    (None, None) => {
                        *until = Some(f.now + if self.brought { w.close_press } else { 0.0 });
                        return CloseStep::Press;
                    }
                    // (Its press not taken by the OS's word, its app asking since: that press took. Never again.)
                    (None, Some(_)) if asks => return self.revealed_after(CloseFirstEnd::NotPressed),
                    (None, Some(_)) => return CloseStep::Press,
                    (Some(true), _) => self.phase = Phase::Gone { until: f.now + w.close },
                    (Some(false), _) if asks => {
                        return self.revealed_after(CloseFirstEnd::NotPressed);
                    }
                    (Some(false), cap) => {
                        let cap = cap.unwrap_or(f.now);
                        // (Revealed, its press never took: it's the person's all the same, never quit unseen.)
                        if f.now >= cap && self.revealed {
                            self.phase = Phase::Forget;
                            return CloseStep::Left;
                        }
                        // (Hidden: its app's answer looked for all the same, a question just after the press returned.)
                        if f.now >= cap && self.hidden {
                            self.phase = Phase::Unpressed { until: f.now + w.close };
                            return CloseStep::Read(CloseRead::Open);
                        }
                        if f.now >= cap {
                            self.phase = Phase::Home;
                            return CloseStep::ClosedFirst(CloseFirstEnd::NotPressed);
                        }
                        return CloseStep::Wait { until: cap, every: w.look_every };
                    }
                },
                Phase::Unpressed { until } => match answer.take() {
                    None => return CloseStep::Read(CloseRead::Open),
                    Some(false) => {
                        self.closed = true;
                        self.phase = Phase::Home;
                        return CloseStep::ClosedFirst(CloseFirstEnd::Closed);
                    }
                    Some(true) if asks => return self.revealed_after(CloseFirstEnd::NotPressed),
                    Some(true) if f.now >= *until => {
                        self.phase = Phase::Home;
                        return CloseStep::ClosedFirst(CloseFirstEnd::NotPressed);
                    }
                    Some(true) => return CloseStep::Wait { until: *until, every: w.look_every },
                },
                Phase::Gone { until } => match answer.take() {
                    None => return CloseStep::Read(CloseRead::Open),
                    Some(false) => {
                        self.closed = true;
                        self.phase = Phase::Home;
                        return CloseStep::ClosedFirst(CloseFirstEnd::Closed);
                    }
                    // (Its press's question up: revealed at once, never at `close`.)
                    Some(true) if asks => return self.revealed_after(CloseFirstEnd::StillOpen),
                    Some(true) if f.now >= *until => {
                        // (Revealed and pressed in front, still open: its prompt cancelled, or the person still at it.)
                        if self.revealed {
                            self.phase = Phase::Forget;
                            return CloseStep::Left;
                        }
                        // (Hidden with something holding it open, a prompt the person can't see: revealed.)
                        self.phase = if self.hidden { Phase::Reveal { again: true } } else { Phase::Home };
                        return CloseStep::ClosedFirst(CloseFirstEnd::StillOpen);
                    }
                    Some(true) => return CloseStep::Wait { until: *until, every: w.look_every },
                },
                Phase::Home => {
                    self.phase = Phase::BeforeQuit { asked: false };
                    if home_after(self.closed, h) {
                        return CloseStep::Home;
                    }
                }
                Phase::BeforeQuit { asked } => {
                    if !*asked {
                        if !before_quit_asks(self.quits, self.closed, h) {
                            self.phase = Phase::Copy;
                            continue;
                        }
                        *asked = true;
                    }
                    let Some(in_margin) = answer.take() else { return CloseStep::Read(CloseRead::InMargin) };
                    self.phase = Phase::Copy;
                    match before_quit(self.exit, in_margin, h) {
                        BeforeQuit::Home => return CloseStep::HomeBeforeQuit,
                        BeforeQuit::OutOfSight => return CloseStep::OutOfSight,
                        BeforeQuit::Nothing => {}
                    }
                }
                Phase::Copy => {
                    if h.copy_window {
                        self.phase = Phase::CopyClose;
                        return CloseStep::ToNormal { in_place: copy_close_in_place(self.exit) };
                    }
                    self.phase = Phase::Release;
                    if left_to_the_person(&Facts { shares_app: self.shares, ..*h }) {
                        return CloseStep::ToDesktop(ToDesktop::LeftToPerson);
                    }
                }
                Phase::CopyClose => {
                    let Some(closed) = answer.take() else { return CloseStep::CloseByCopy };
                    self.phase = Phase::Release;
                    if copy_window_to_desktop(closed, self.quits, self.exit, h) {
                        return CloseStep::ToDesktop(ToDesktop::CopyNotClosed);
                    }
                    if copy_window_left_parked(closed, self.exit, h) {
                        return CloseStep::LeftParked;
                    }
                }
                Phase::Release => {
                    self.phase = Phase::Quit;
                    if !self.shares {
                        return CloseStep::ReleaseOthers;
                    }
                }
                Phase::Quit => {
                    if !self.quits {
                        self.phase = Phase::Unfinished { open: false };
                        continue;
                    }
                    match self.exit {
                        Exit::AtQuit => {
                            self.phase = Phase::Unfinished { open: false };
                            return CloseStep::AskQuit;
                        }
                        Exit::Watched => {
                            self.phase = if !self.revealed && close::watches_answer(self.exit, self.closed, h) {
                                Phase::Watch { until: None }
                            } else {
                                Phase::Unfinished { open: false }
                            };
                            return CloseStep::AskQuitWatched;
                        }
                        Exit::Waited => self.phase = Phase::Quitting(QuitRun::new(w.quit, w.every)),
                    }
                }
                Phase::Watch { until } => {
                    let cap = *until.get_or_insert(f.now + w.quit);
                    // (A question instead of its exit: the person's to answer, never left out of sight.)
                    if h.asking {
                        answer = None;
                        self.phase = Phase::BringToReveal;
                        continue;
                    }
                    match answer.take() {
                        None => return CloseStep::Read(CloseRead::Runs),
                        // (Gone: its quit taken. Still running at `quit`: its exit watched as before, the shell's.)
                        Some(false) => self.phase = Phase::Forget,
                        Some(true) if f.now >= cap => self.phase = Phase::Forget,
                        Some(true) => return CloseStep::Wait { until: cap, every: w.every },
                    }
                }
                Phase::BringToReveal => match answer.take() {
                    None => return CloseStep::BringToReveal,
                    Some(true) => self.phase = Phase::RevealAnswer,
                    // (Not brought: left where it is, its exit watched as before.)
                    Some(false) => self.phase = Phase::Forget,
                },
                Phase::RevealAnswer => match answer.take() {
                    None => return CloseStep::Reveal,
                    // (Revealed: the person's to answer, its quit standing; the shell follows it from here.)
                    Some(true) => {
                        self.revealed = true;
                        self.phase = Phase::Forget;
                    }
                    // (Brought but not revealed: taken home again, never left in Margin's place unseen.)
                    Some(false) => {
                        self.phase = Phase::Forget;
                        return CloseStep::Home;
                    }
                },
                Phase::Quitting(q) => {
                    let step = q.next(&QuitFacts { now: f.now, answer: answer.take(), private_space: h.private_space });
                    if q.is_done() {
                        self.phase = Phase::Unfinished { open: false };
                    }
                    return match step {
                        QuitStep::Terminate => CloseStep::Terminate,
                        QuitStep::ReadRuns => CloseStep::Read(CloseRead::Runs),
                        QuitStep::Wait { until, every } => CloseStep::Wait { until, every },
                        QuitStep::End(end) => CloseStep::QuitEnd(end),
                    };
                }
                Phase::Unfinished { open } => {
                    // (Asked only at Margin's quit, of a window still open.)
                    if self.exit != Exit::AtQuit {
                        self.phase = Phase::Done;
                        return CloseStep::Closed;
                    }
                    if !*open {
                        match answer.take() {
                            None => return CloseStep::Read(CloseRead::Open),
                            Some(false) => {
                                self.phase = Phase::Done;
                                return CloseStep::Closed;
                            }
                            Some(true) => *open = true,
                        }
                    }
                    let Some(in_margin) = answer.take() else { return CloseStep::Read(CloseRead::InMargin) };
                    match close::unfinished(in_margin, h) {
                        Some(as_member) => {
                            self.phase = Phase::Forget;
                            return CloseStep::Unfinished { as_member };
                        }
                        None => {
                            self.phase = Phase::Done;
                            return CloseStep::Closed;
                        }
                    }
                }
                Phase::Forget => {
                    self.phase = Phase::Done;
                    return CloseStep::Closed;
                }
            }
        }
    }
}

/// An app's quit waited for (a failed open's): asked, its process gone within `quit`, or not.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum QuitStep {
    /// Ask it to quit; give whether an app runs as it (asked).
    Terminate,
    /// Read whether its process runs; give it.
    ReadRuns,
    Wait {
        until: f64,
        every: f64,
    },
    /// The run is over.
    End(QuitEnd),
}

/// What the shell read now for a quit.
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct QuitFacts {
    pub now: f64,
    pub answer: Option<bool>,
    /// The window it was hosted by is in a private place now (none: false).
    pub private_space: bool,
}

#[derive(Clone, Copy, Debug, PartialEq)]
enum QuitPhase {
    Terminate,
    Runs { until: f64 },
    Done,
}

/// An app's quit waited for (HostEngine `quitApp`): a failed open's close, an app started for an open that has no
/// host.
#[derive(Clone, Debug)]
pub struct QuitRun {
    quit: f64,
    every: f64,
    phase: QuitPhase,
}

impl QuitRun {
    pub fn new(quit: f64, every: f64) -> Self {
        QuitRun { quit, every, phase: QuitPhase::Terminate }
    }

    pub fn is_done(&self) -> bool {
        self.phase == QuitPhase::Done
    }

    pub fn next(&mut self, f: &QuitFacts) -> QuitStep {
        let mut answer = f.answer;
        loop {
            match self.phase {
                QuitPhase::Done => return QuitStep::End(QuitEnd::Gone),
                QuitPhase::Terminate => match answer.take() {
                    None => return QuitStep::Terminate,
                    Some(false) => {
                        self.phase = QuitPhase::Done;
                        return QuitStep::End(QuitEnd::NotListed);
                    }
                    Some(true) => self.phase = QuitPhase::Runs { until: f.now + self.quit },
                },
                QuitPhase::Runs { until } => match answer.take() {
                    None => return QuitStep::ReadRuns,
                    Some(false) => {
                        self.phase = QuitPhase::Done;
                        return QuitStep::End(QuitEnd::Gone);
                    }
                    Some(true) if f.now >= until => {
                        self.phase = QuitPhase::Done;
                        return QuitStep::End(QuitEnd::NotQuit { to_desktop: f.private_space });
                    }
                    Some(true) => return QuitStep::Wait { until, every: self.every },
                },
            }
        }
    }
}

/// What the shell read now for Margin's quit.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct QuitAllFacts {
    pub now: f64,
    /// The operation under way before the quit is over (none: true).
    pub ahead_over: bool,
    /// The host shown now, and every host's id.
    pub shown: Option<String>,
    pub hosts: Vec<String>,
    /// The apps Margin started (pids), and those asked to quit by a close so far.
    pub launched: Vec<i64>,
    pub asked: Vec<i64>,
    /// A row's close still going on in the background (its window out of sight already, `Detach`).
    pub closing: bool,
    /// The apps Margin started, asked to quit, that still run with a window this quit left out of sight (a copy's
    /// window its copy didn't close: `CloseStep::LeftParked`; a window opened only to wake a profile or ordered in at
    /// its start, still parked): waited for (`QuitAllStep::Wait`), their windows going with them.
    pub parked: Vec<i64>,
}

/// What the shell does now for Margin's quit.
#[derive(Clone, Debug, PartialEq)]
pub enum QuitAllStep {
    Wait {
        until: f64,
        every: f64,
    },
    /// The wait for the operation under way is over: it was (`over`), or it's gone on without it, `after` (the cap).
    Held {
        over: bool,
        after: f64,
    },
    /// Close these hosts, each in a run of its own, all at once (Margin's quit's kind); every one done before `next`.
    Close(Vec<String>),
    /// The shell's own leftovers given back (the Mac: tiles, the browser windows its copies didn't close).
    Tidy,
    /// The apps a row's close asked to quit still running `quit` later taken back (exits.rs `overdue`, `take_back`).
    TakeBackOverdue,
    /// Ask these apps Margin started to quit, once each, in pid order.
    AskQuit(Vec<i64>),
    /// These apps still run `quit` after they were asked, a window of theirs out of sight (`QuitAllFacts::parked`):
    /// those windows onto the Desktop, the person's (an app that doesn't quit is asking something), never left in a
    /// private Space Margin's going takes down.
    ParkedToDesktop(Vec<i64>),
    /// The shell's own finish (the marker saved, said). The run is over.
    Finish,
}

#[derive(Clone, Copy, Debug, PartialEq)]
enum QuitAllPhase {
    Hold {
        until: Option<f64>,
    },
    Close,
    Tidy,
    TakeBack,
    Ask,
    /// The apps with a window out of sight waited for until `until` (`quit` after the asks).
    Parked {
        until: Option<f64>,
    },
    Finish,
    Done,
}

/// Margin's quit of every host (HostEngine `quitAll`).
#[derive(Clone, Debug)]
pub struct QuitAllRun {
    quit_held: f64,
    every: f64,
    /// The apps with a window left out of sight: their exit waited for this long after they were asked.
    quit: f64,
    phase: QuitAllPhase,
}

impl QuitAllRun {
    pub fn new(quit_held: f64, every: f64) -> Self {
        QuitAllRun { quit_held, every, quit: 0.0, phase: QuitAllPhase::Hold { until: None } }
    }

    /// The wait for an app with a window left out of sight (`QuitAllFacts::parked`); none (0): those windows onto the
    /// Desktop at once.
    pub fn with_quit(mut self, quit: f64) -> Self {
        self.quit = quit;
        self
    }

    pub fn is_done(&self) -> bool {
        self.phase == QuitAllPhase::Done
    }

    pub fn next(&mut self, f: &QuitAllFacts) -> QuitAllStep {
        loop {
            match &mut self.phase {
                QuitAllPhase::Hold { until } => {
                    // (A row's close still finishing in the background is under way too: its app asked by its own
                    // close, its window where it belongs, before every host is closed.)
                    let cap = *until.get_or_insert(f.now + self.quit_held);
                    let over = f.ahead_over && !f.closing;
                    if over || f.now >= cap {
                        self.phase = QuitAllPhase::Close;
                        return QuitAllStep::Held { over, after: self.quit_held };
                    }
                    return QuitAllStep::Wait { until: cap, every: self.every };
                }
                QuitAllPhase::Close => {
                    self.phase = QuitAllPhase::Tidy;
                    return QuitAllStep::Close(quit_order(f.shown.as_deref(), &f.hosts));
                }
                QuitAllPhase::Tidy => {
                    self.phase = QuitAllPhase::TakeBack;
                    return QuitAllStep::Tidy;
                }
                QuitAllPhase::TakeBack => {
                    self.phase = QuitAllPhase::Ask;
                    return QuitAllStep::TakeBackOverdue;
                }
                QuitAllPhase::Ask => {
                    self.phase = QuitAllPhase::Parked { until: None };
                    // (An app asked already by its window's close isn't asked again: one polite quit each.)
                    let mut pids: Vec<i64> = f.launched.iter().copied().filter(|p| !f.asked.contains(p)).collect();
                    pids.sort_unstable();
                    pids.dedup();
                    if !pids.is_empty() {
                        return QuitAllStep::AskQuit(pids);
                    }
                }
                QuitAllPhase::Parked { until } => {
                    // (Nothing out of sight, or all of it gone with its app: no wait at all.)
                    if f.parked.is_empty() {
                        self.phase = QuitAllPhase::Finish;
                        continue;
                    }
                    let cap = *until.get_or_insert(f.now + self.quit);
                    if f.now >= cap {
                        self.phase = QuitAllPhase::Finish;
                        let mut pids = f.parked.clone();
                        pids.sort_unstable();
                        pids.dedup();
                        return QuitAllStep::ParkedToDesktop(pids);
                    }
                    return QuitAllStep::Wait { until: cap, every: self.every };
                }
                QuitAllPhase::Finish | QuitAllPhase::Done => {
                    self.phase = QuitAllPhase::Done;
                    return QuitAllStep::Finish;
                }
            }
        }
    }
}

/// The hosts in the order Margin's quit closes them: the one shown first, then the others by id.
pub fn quit_order(shown: Option<&str>, hosts: &[String]) -> Vec<String> {
    let mut rest: Vec<String> = hosts.iter().filter(|h| Some(h.as_str()) != shown).cloned().collect();
    rest.sort();
    shown.map(str::to_string).into_iter().chain(rest).collect()
}

#[cfg(test)]
mod tests;
