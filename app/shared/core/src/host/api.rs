//! The hosting core as a host app's shell calls it (Margin.app's Swift today; any shell that isn't Rust): one
//! object, one call that takes a request and returns its answer, both JSON. Sans IO: the caller passes its clock
//! (`now`, seconds, monotonic) and every fact; the core never reads the OS, a file or the time. The layout's hot path
//! (every frame of a drag) has its own typed calls in the FFI crate, with no JSON.

use std::collections::{BTreeMap, BTreeSet};

use serde::{Deserialize, Serialize};
use serde_json::{Value, json};

use super::causes::{Cause, Causes, Change, Event};
use super::choice::{self, ChoiceRule};
use super::driver::{Admit, Driver, Identity};
use super::front::{Look, Others};
use super::guard::Verdict;
use super::kinds::{self, AppFacts, Window};
use super::layout::Placement;
use super::model::{Confirm, LayoutExtra, ModelOptions, Refusal, Role};
use super::reconciler::{self, Correction, Desired, Situation};
use super::routes::{Route, Routes};
use crate::geometry::Rect;
use crate::system::ServerWindow;

/// A window server window as the caller sends it (system.rs `ServerWindow`).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerWin {
    pub number: i64,
    pub pid: u32,
    #[serde(default)]
    pub layer: i32,
    pub bounds: Rect,
    #[serde(default = "yes")]
    pub on_screen: bool,
    #[serde(default = "one")]
    pub alpha: f64,
    #[serde(default)]
    pub order: usize,
}

/// One of an app's windows Margin doesn't host, with the Spaces the window server lists it in (absent or null: unread).
#[derive(Clone, Debug, PartialEq, Serialize, Deserialize)]
pub struct SpacedWin {
    pub number: i64,
    #[serde(default)]
    pub spaces: Option<Vec<u64>>,
}

fn yes() -> bool {
    true
}
fn one() -> f64 {
    1.0
}
fn toolbar_room() -> f64 {
    super::layout::TOOLBAR_ROOM
}
fn returns_max() -> usize {
    super::model::Limits::default().returns_max
}
fn returns_within() -> f64 {
    super::model::Limits::default().returns_within
}

impl From<&ServerWin> for ServerWindow {
    fn from(w: &ServerWin) -> Self {
        ServerWindow {
            number: w.number,
            pid: w.pid,
            layer: w.layer,
            bounds: w.bounds,
            on_screen: w.on_screen,
            alpha: w.alpha,
            order: w.order,
        }
    }
}

#[derive(Debug, Deserialize)]
#[serde(tag = "type", rename_all = "camelCase")]
pub enum Request {
    /// Every window's kind (kinds.rs).
    #[serde(rename_all = "camelCase")]
    Classify {
        windows: Vec<Window>,
        app: AppFacts,
        placement: Placement,
    },
    /// The corrections for one host (reconciler.rs).
    Step {
        situation: Situation,
        desired: Desired,
    },
    /// Which window to host (choice.rs): from `server` (all of the app's, front to back), the pid, and the excluded.
    #[serde(rename_all = "camelCase")]
    Choose {
        server: Vec<ServerWin>,
        pid: u32,
        #[serde(default)]
        excluded: Vec<i64>,
        #[serde(default)]
        in_space: Vec<i64>,
        main: Option<i64>,
        focused: Option<i64>,
        #[serde(default)]
        standard: Vec<i64>,
        server_allowed: bool,
    },
    /// A reaction about to be applied (guard.rs).
    React {
        now: f64,
        host: String,
        key: String,
    },
    /// The person acted (on a host, or on everything).
    Person {
        now: f64,
        #[serde(default)]
        host: Option<String>,
    },
    /// A host's route changed, it closed, or it starts again: its stop and counts go.
    Cleared {
        host: String,
    },
    /// Something seen, for the causes.
    Note {
        now: f64,
        event: Event,
    },
    /// Why something changed.
    Explain {
        now: f64,
        change: Change,
    },
    /// The best route for an app (routes.rs).
    Route {
        bundle: String,
        version: String,
        available: Vec<Route>,
    },
    /// An app failed on `from`: held lower.
    #[serde(rename_all = "camelCase")]
    StepDown {
        now: f64,
        bundle: String,
        version: String,
        from: Route,
        available: Vec<Route>,
        why: String,
    },
    /// The routes as saved (read at launch).
    LoadRoutes {
        routes: Routes,
        /// The build of Margin loading them (none: holds kept as saved, the tests' and an older shell's).
        #[serde(default)]
        margin: Option<String>,
    },
    /// The routes to save.
    SaveRoutes,
    /// Every app's kept minimum as read from minimums.json (at launch); `SaveMinimums`: to write.
    LoadMinimums {
        minimums: Value,
    },
    SaveMinimums,
    /// The apps a minimum is kept for (any version).
    MinimumApps,
    /// The apps that go full screen only with their Dock icon, as read from docked.json (at launch); `SaveDocked`: to write.
    LoadDocked {
        docked: Value,
    },
    SaveDocked,
    /// Whether `bundle` (its version on disk, null: unread) is started with its Dock icon (docked.rs); `hideFromDock`:
    /// the person's setting (on unless said).
    #[serde(rename_all = "camelCase")]
    StartsDocked {
        bundle: String,
        #[serde(default)]
        version: Option<String>,
        #[serde(default = "yes")]
        hide_from_dock: bool,
    },
    /// Whether a window that can't go full screen is worth its app's Dock icon (docked.rs's rule).
    GiveDockIcon {
        bundle: String,
        #[serde(default)]
        version: Option<String>,
        facts: super::docked::DockFacts,
    },
    /// What its Dock icon did: its window went full screen with it (`needs`), or still couldn't.
    DockedResult {
        bundle: String,
        version: String,
        needs: bool,
        #[serde(default = "yes", rename = "testedAtLaunch")]
        tested_at_launch: bool,
    },
    /// What the model's decisions read of the engine's options (sent whenever they change).
    #[serde(rename_all = "camelCase")]
    Configure {
        tolerance: f64,
        #[serde(default = "toolbar_room")]
        toolbar_room: f64,
        #[serde(default = "returns_max")]
        returns_max: usize,
        #[serde(default = "returns_within")]
        returns_within: f64,
    },
    /// The visible windows' order: what to raise in what order (model/order.rs `front_plan`), from each wanted host's
    /// bounds (`front_wanted`'s order; null: unread), their windows' order in the window server's, back to front
    /// (null: unread), and the hosts whose window came in with its tile a moment ago.
    FrontPlan {
        bounds: Vec<Option<Rect>>,
        order: Option<Vec<i64>>,
        #[serde(default)]
        fresh: Vec<u32>,
    },
    /// A layout's extras refused before anything is made (model/visible.rs `layout_refuse`).
    LayoutRefuse {
        main: String,
        extras: Vec<LayoutHost>,
    },
    /// A layout's start, its extras accepted (`layout_begin`).
    #[serde(rename_all = "camelCase")]
    LayoutBegin {
        main: String,
        main_rect: Option<Rect>,
        extras: Vec<LayoutHost>,
    },
    /// The layout as it is (the tests' and the log's).
    Layout,
    /// The earliest time the core has something to do on its own (none: wake it with the next event).
    NextWake,
    /// The windows of `pid` Margin could host, front first (choice.rs `candidates`).
    #[serde(rename_all = "camelCase")]
    Candidates {
        server: Vec<ServerWin>,
        pid: u32,
        #[serde(default)]
        excluded: Vec<i64>,
        /// The windows read as ordered out, those in a user Space, and whether the app is hidden: a window drawn nowhere
        /// is never a candidate (choice.rs `drawn_nowhere`). Absent: none read.
        #[serde(default)]
        ordered_out: Vec<i64>,
        #[serde(default)]
        in_space: Vec<i64>,
        #[serde(default)]
        hidden: Option<bool>,
    },
    /// Every correction's budget by its key family, and the reconciler's and the kinds' constants: read once.
    Constants,
    /// Seconds until the engine looks again (schedule.rs).
    NextPoll {
        facts: super::schedule::PollFacts,
    },
    /// The host's next correction of those the loop makes, its tries filled in by the core (driver.rs `decide`).
    #[serde(rename_all = "camelCase")]
    Decide {
        now: f64,
        host: String,
        situation: Situation,
        desired: Desired,
        #[serde(default)]
        put_back: bool,
    },
    /// A correction about to be applied: the guard (when `guarded`), its try counted, a stop's step down (`admit`).
    Admit {
        now: f64,
        host: String,
        correction: Correction,
        guarded: bool,
        identity: Identity,
    },
    /// A try counted outside the loop (`record`); `Tried`: the tries of a key now.
    Record {
        now: f64,
        host: String,
        key: String,
    },
    Tried {
        now: f64,
        host: String,
        key: String,
    },
    /// The host's budgets start again (`reset_tries`); `Forget`: nothing kept of it.
    ResetTries {
        host: String,
    },
    Forget {
        host: String,
    },
    /// The window of the shown app let in front of Margin's window now (front.rs), at a look at rest.
    Front {
        look: Look,
    },
    /// Nothing hosted (`FrontReset`); Margin's Space not at rest (`FrontUnsteady`).
    FrontReset,
    FrontUnsteady,
    /// The apps a row's close asked to quit (exits.rs; asked, heard and taken back by typed calls, their times exact):
    /// the pids of `bundle`'s instances still finishing, in pid order.
    ExitsDying {
        bundle: String,
    },
    /// Every one asked, in pid order.
    Exits,
    /// What's done about Safari's own chrome over each visible host (chrome.rs `decide`), one answer per facts.
    Chrome {
        facts: Vec<super::chrome::Facts>,
    },
    /// The held keys that hold an app's start (keys.rs `holding`), by their names.
    LaunchKeys {
        held: Vec<String>,
    },
    /// An app said to have quit (gone.rs `Doubts::said_quit`): its process read again, whether it's ours, whether an
    /// operation is under way.
    SaidQuit {
        pid: i64,
        runs: bool,
        ours: bool,
        busy: bool,
    },
    /// An app to be made ready (launch.rs): its run begun, over the instances a row's close asked to quit (exits.rs),
    /// with the shell's waits. Answers its run's number.
    #[serde(rename_all = "camelCase")]
    LaunchBegin {
        bundle: String,
        quit_wait: f64,
        keys_wait: f64,
        keys_every: f64,
        launch_wait: f64,
        every: f64,
    },
    /// Its next step from what the shell read now (`LaunchFacts`); a run's last step forgets it.
    LaunchNext {
        run: u64,
        now: f64,
        live: Vec<i64>,
        #[serde(default)]
        held: Vec<String>,
        wanted: bool,
        #[serde(default)]
        asked: Option<bool>,
        /// An instance of the app still being closed in the background (launch.rs `closing`).
        #[serde(default)]
        closing: bool,
    },
    /// A run given up by the shell (its operation ended otherwise).
    LaunchEnd {
        run: u64,
    },
    /// An open's window to be found (acquire.rs): its run begun now. Answers its run's number.
    AcquireBegin {
        of: super::acquire::AcquireFor,
        waits: super::acquire::AcquireWaits,
        now: f64,
    },
    /// Its next step from a read's facts (`AcquireFacts`); a run's last step forgets it.
    AcquireNext {
        run: u64,
        facts: AcquireFactsIn,
    },
    AcquireEnd {
        run: u64,
    },
    /// A host's close (closing.rs `CloseRun`): its run begun with its kind (`waited`, `watched`, `atQuit`) and the
    /// shell's waits. Answers its run's number.
    CloseBegin {
        exit: String,
        waits: super::closing::CloseWaits,
    },
    /// Its next step from the host's facts now (close.rs `Facts` as bits) and the answer to the step asked last; a
    /// run's last step forgets it.
    CloseNext {
        run: u64,
        now: f64,
        facts: u32,
        #[serde(default)]
        answer: Option<bool>,
    },
    CloseEnd {
        run: u64,
    },
    /// An app's quit waited for (closing.rs `QuitRun`). Answers its run's number.
    #[serde(rename_all = "camelCase")]
    QuitAppBegin {
        quit_wait: f64,
        every: f64,
    },
    #[serde(rename_all = "camelCase")]
    QuitAppNext {
        run: u64,
        now: f64,
        #[serde(default)]
        answer: Option<bool>,
        #[serde(default)]
        private_space: bool,
    },
    /// Margin's quit of every host (closing.rs `QuitAllRun`). Answers its run's number.
    #[serde(rename_all = "camelCase")]
    QuitAllBegin {
        quit_held: f64,
        every: f64,
        /// The wait for an app with a window left out of sight (closing.rs `QuitAllRun::with_quit`).
        #[serde(default)]
        quit: f64,
    },
    #[serde(rename_all = "camelCase")]
    QuitAllNext {
        run: u64,
        now: f64,
        ahead_over: bool,
        #[serde(default)]
        shown: Option<String>,
        #[serde(default)]
        hosts: Vec<String>,
        #[serde(default)]
        launched: Vec<i64>,
        #[serde(default)]
        asked: Vec<i64>,
        /// A row's close still going on in the background (closing.rs `QuitAllFacts::closing`).
        #[serde(default)]
        closing: bool,
        /// The apps still running with a window this quit left out of sight (closing.rs `QuitAllFacts::parked`).
        #[serde(default)]
        parked: Vec<i64>,
    },
    /// How far a window slides so its sheet stays inside the page area (sheet.rs `sheet_shift`); `dx` null: inside.
    SheetShift {
        hole: [f64; 4],
        area: [f64; 4],
        tolerance: f64,
    },
    /// A window-mode show (show.rs): its run begun. Answers its run's number.
    #[serde(rename_all = "camelCase")]
    ShowBegin {
        is_new: bool,
        retrying: bool,
        has_previous: bool,
    },
    /// Its next step from the answers so far; a run's last step forgets it.
    #[serde(rename_all = "camelCase")]
    ShowNext {
        run: u64,
        #[serde(default)]
        retired: Option<bool>,
        #[serde(default)]
        moved_in: Option<bool>,
        #[serde(default)]
        placed: Option<bool>,
        #[serde(default)]
        covers_sidebar: bool,
        #[serde(default)]
        previous_ready: bool,
    },
    /// A print or save key in a hosted Safari window (sheet.rs): its run begun, its window's move worked out from its
    /// pane and its frame (`centre_for_sheet`; either unread: not moved). Answers its run's number and `moveTo`.
    #[serde(rename_all = "camelCase")]
    SheetKeyBegin {
        #[serde(default)]
        pane: Option<Rect>,
        #[serde(default)]
        window: Option<Rect>,
        tolerance: f64,
        every: f64,
    },
    /// Its next step from the answers so far; a run's last step forgets it.
    #[serde(rename_all = "camelCase")]
    SheetKeyNext {
        run: u64,
        now: f64,
        #[serde(default)]
        frozen: Option<bool>,
        #[serde(default)]
        moved: Option<bool>,
        #[serde(default)]
        passed: Option<bool>,
        #[serde(default)]
        sheet: bool,
        #[serde(default)]
        hole: bool,
        #[serde(default)]
        shift: Option<f64>,
        #[serde(default)]
        shifted: Option<bool>,
        #[serde(default)]
        covered: bool,
        #[serde(default)]
        drawn: bool,
        #[serde(default)]
        put_back: bool,
        #[serde(default)]
        unfrozen: bool,
    },
    /// A failed first open: the one before shown again (show.rs `show_previous_after_open`); a full screen that
    /// failed: shown in window mode instead (`falls_back_to_window`).
    #[serde(rename_all = "camelCase")]
    ShowRules {
        superseded: bool,
        previous_ready: bool,
        is_app: bool,
        preparing: bool,
        /// The open ended with its app's only windows minimized (its card instead of the one before).
        #[serde(default)]
        minimized: bool,
    },
    /// A read of the shown window in Margin's place (evidence.rs `off_screen_count`): its count after it.
    #[serde(rename_all = "camelCase")]
    OffScreenCount {
        prev: u32,
        at_rest: bool,
        listed: bool,
        own_on_screen: bool,
        minimized: bool,
        #[serde(default)]
        reads_final: bool,
    },
    /// A read of a shown window's place against its page area (evidence.rs `off_page_count`).
    #[serde(rename_all = "camelCase")]
    OffPageCount {
        prev: u32,
        readable: bool,
        at_frame: bool,
        #[serde(default)]
        reads_final: bool,
    },
    /// A look at a visible host against Margin's window (evidence.rs `back_on_screen`): its count, and whether to bring
    /// it back on screen now.
    #[serde(rename_all = "camelCase")]
    BackOnScreen {
        prev: u32,
        window_mode_at_rest: bool,
        readable: bool,
        margin_on: bool,
        host_on: bool,
        own_on_screen: bool,
        fresh: bool,
        #[serde(default)]
        reads_final: bool,
    },
    /// Whether Margin's window opens onto a window being shown now (evidence.rs `reveal_now`).
    #[serde(rename_all = "camelCase")]
    RevealNow {
        early: bool,
        preparing: bool,
        later: bool,
        revealed: bool,
        in_place: bool,
    },
    /// Whether the poll comes back soon (evidence.rs `pending`).
    #[serde(rename_all = "camelCase")]
    PollPending {
        busy: bool,
        finishing: bool,
        late_watch: bool,
        to_confirm: bool,
    },
    /// A window asked to move or resize, its bounds read until settled (evidence.rs `SettleRun`), with the shell's
    /// waits. Answers its run's number.
    #[serde(rename_all = "camelCase")]
    SettleBegin {
        want: Rect,
        from: Rect,
        now: f64,
        window_place: f64,
        place_settle: f64,
        tolerance: f64,
        every: f64,
    },
    SettleNext {
        run: u64,
        now: f64,
        #[serde(default)]
        bounds: Option<Rect>,
    },
    /// Whether a change of layout is a switch between two whose windows all exist (layout_run.rs `switching`).
    Switching {
        was: BTreeSet<String>,
        order: Vec<String>,
        existing: BTreeSet<String>,
    },
    /// Whether a switch's freeze, about to be let go, waits for its page's word that it drew the new holes first
    /// (layout_run.rs `hold_for_drawn`).
    HoldForDrawn {
        mine: bool,
        holds: u32,
        #[serde(default)]
        mark: Option<u64>,
        #[serde(default)]
        drawn: bool,
    },
    /// A layout applied (layout_run.rs): its run begun. Answers its run's number.
    #[serde(rename_all = "camelCase")]
    LayoutRunBegin {
        order: Vec<String>,
        staying: BTreeSet<String>,
        held: BTreeSet<String>,
        was_count: usize,
        /// The keys with an app neither Margin's nor one of the layout's (layout_run.rs `keys_away`).
        #[serde(default)]
        keys_away: bool,
    },
    /// Its next step: `shown`, a Place's or Open's answer; `count`, the layout's count after EndAndFocus.
    LayoutRunNext {
        run: u64,
        #[serde(default)]
        shown: Option<bool>,
        #[serde(default)]
        count: Option<usize>,
    },
    /// The window a browser's copy made (acquire.rs `new_browser_window`).
    NewBrowserWindow {
        server: Vec<CandidateIn>,
        pid: u32,
        before: BTreeSet<i64>,
        hosted: BTreeSet<i64>,
        #[serde(default)]
        near: Option<Rect>,
    },
    /// Where a browser's window is asked into full screen from by its copy (acquire.rs `copy_ask_from`): `fills`,
    /// whether it fills the other full-screen Space it's in (null or absent: unread).
    #[serde(rename_all = "camelCase")]
    CopyAskFrom {
        member: bool,
        in_margin: bool,
        in_other: bool,
        #[serde(default)]
        fills: Option<bool>,
    },
    /// A host's other windows (leftovers.rs): the replacement for its window (`hostedMain`: its window still its app's
    /// main one; `gone`: closed) among its app's other `mains`, and its `leftovers` with whether each may be closed.
    /// `keeps` (its app keeps its windows at quit) null: unread, asked for (`askKeeps`) only when a close turns on it.
    #[serde(rename_all = "camelCase")]
    Leftovers {
        hosted_main: bool,
        gone: bool,
        #[serde(default)]
        mains: Vec<super::leftovers::Main>,
        #[serde(default)]
        leftovers: Vec<super::leftovers::Leftover>,
        margin_current: bool,
        #[serde(default)]
        keeps: Option<bool>,
    },
    /// A crashed Margin's marker as facts (recovery.rs `plan`): which records are ours and each one's action.
    RecoveryPlan {
        marker: super::recovery::Marker,
    },
    /// A kept-active app still that launch: let go now (recovery.rs `releases_kept`)?
    RecoveryKept {
        front: bool,
        #[serde(default)]
        active: Option<bool>,
    },
    /// The apps a crashed Margin started, still that launch, quit together (recovery.rs `QuitRun`): its run begun.
    /// Answers its run's number.
    #[serde(rename_all = "camelCase")]
    RecoveryQuitBegin {
        pids: Vec<i64>,
        quit_wait: f64,
        every: f64,
    },
    /// Its next step from the run's pids still running now; its last step forgets it.
    RecoveryQuitNext {
        run: u64,
        now: f64,
        live: Vec<i64>,
    },
    RecoveryQuitEnd {
        run: u64,
    },
    /// Heard from outside about a host's process (gone.rs `heard`): `openRequest` or `typeChanged`.
    #[serde(rename_all = "camelCase")]
    Heard {
        what: String,
        docked: bool,
        launched_by_margin: bool,
        promoted: bool,
    },
    /// Whether the current app should be revealed after an outside open promotes it.
    #[serde(rename_all = "camelCase")]
    RevealPromoted {
        is_app: bool,
        window_mode: bool,
        launched_by_margin: bool,
        docked: bool,
        promoted: bool,
        opened_from_outside: bool,
    },
    /// The first of an app's windows Margin doesn't host that's outside Margin (gone.rs `outside_window`): its number,
    /// or null. `margin`: Margin's Space and the hosted windows' own full-screen Spaces.
    OutsideWindow {
        windows: Vec<SpacedWin>,
        margin: Vec<u64>,
    },
}

fn quit_end_json(end: super::closing::QuitEnd) -> Value {
    use super::closing::QuitEnd;
    match end {
        QuitEnd::NotListed => json!({ "step": "quitEnd", "end": "notListed" }),
        QuitEnd::Gone => json!({ "step": "quitEnd", "end": "gone" }),
        QuitEnd::NotQuit { to_desktop } => json!({ "step": "quitEnd", "end": "notQuit", "toDesktop": to_desktop }),
    }
}

fn close_step_json(step: super::closing::CloseStep) -> Value {
    use super::close::GiveBack;
    use super::closing::CloseStep as S;
    let plain = |name: &str| json!({ "step": name });
    match step {
        S::Read(what) => json!({ "step": "read", "what": what.name() }),
        S::Wait { until, every } => json!({ "step": "wait", "until": until, "every": every }),
        S::Hide { finishing } => json!({ "step": "hide", "finishing": finishing }),
        S::Detach => plain("detach"),
        S::Freeze => plain("freeze"),
        S::GiveBack(g) => json!({ "step": "giveBack", "what": match g {
            GiveBack::Nothing => "nothing",
            GiveBack::Frame => "frame",
            GiveBack::OutOfFullScreen => "outOfFullScreen",
        } }),
        S::CloseFirst { freeze } => json!({ "step": "closeFirst", "freeze": freeze }),
        S::Bring => plain("bring"),
        S::Press => plain("press"),
        S::ClosedFirst(end) => json!({ "step": "closedFirst", "end": end.name() }),
        S::BringToReveal => plain("bringToReveal"),
        S::Reveal => plain("reveal"),
        S::Left => plain("left"),
        S::Home => plain("home"),
        S::HomeBeforeQuit => plain("homeBeforeQuit"),
        S::OutOfSight => plain("outOfSight"),
        S::ToNormal { in_place } => json!({ "step": "toNormal", "inPlace": in_place }),
        S::CloseByCopy => plain("closeByCopy"),
        S::ToDesktop(why) => json!({ "step": "toDesktop", "why": why.name() }),
        S::LeftParked => plain("leftParked"),
        S::ReleaseOthers => plain("releaseOthers"),
        S::AskQuit => plain("askQuit"),
        S::AskQuitWatched => plain("askQuitWatched"),
        S::Terminate => plain("terminate"),
        S::QuitEnd(end) => quit_end_json(end),
        S::Unfinished { as_member } => json!({ "step": "unfinished", "asMember": as_member }),
        S::Closed => plain("closed"),
    }
}

fn exiting_json(e: &super::exits::Exiting) -> Value {
    json!({ "pid": e.pid, "bundle": e.bundle, "launchedAt": e.launched_at, "id": e.id, "askedAt": e.asked_at })
}

/// One of a layout's hosts other than main, as the caller sends it: its id, its role ("pane", "card"), its rect,
/// its window's known minimum (a card's).
#[derive(Clone, Debug, Deserialize)]
pub struct LayoutHost {
    pub id: String,
    pub role: String,
    pub rect: Rect,
    #[serde(default)]
    pub min: Option<super::layout::Size>,
}

impl LayoutHost {
    fn extra(&self) -> LayoutExtra {
        let role = match self.role.as_str() {
            "pane" => Role::Pane,
            "card" => Role::Card,
            _ => Role::Main,
        };
        LayoutExtra { id: self.id.clone(), role, rect: self.rect, min: self.min }
    }
}

fn role_name(r: Role) -> &'static str {
    match r {
        Role::Main => "main",
        Role::Pane => "pane",
        Role::Card => "card",
    }
}

/// A read's facts as the shells send them (acquire.rs `AcquireFacts`).
#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct AcquireFactsIn {
    now: f64,
    wanted: bool,
    runs: bool,
    candidates: Vec<CandidateIn>,
    hidden: Option<bool>,
    owners_known: bool,
    listed: Option<Vec<(i64, bool)>>,
    main: Option<i64>,
    focused: Option<i64>,
    /// `ReadOne`'s answer: absent (not read), null (unread), or whether it's minimized.
    #[serde(default, deserialize_with = "some_option")]
    one: Option<Option<bool>>,
    unhid: Option<bool>,
    reopened: Option<bool>,
}

/// (A field present as null: Some(None); absent: None.)
fn some_option<'de, D: serde::Deserializer<'de>>(d: D) -> Result<Option<Option<bool>>, D::Error> {
    Ok(Some(Option::<bool>::deserialize(d)?))
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct CandidateIn {
    number: i64,
    pid: u32,
    layer: i32,
    bounds: Rect,
    on_screen: bool,
    alpha: f64,
    order: usize,
    in_space: bool,
    own_full_screen: bool,
}

impl CandidateIn {
    fn window(self) -> crate::system::ServerWindow {
        crate::system::ServerWindow {
            number: self.number,
            pid: self.pid,
            layer: self.layer,
            bounds: self.bounds,
            on_screen: self.on_screen,
            alpha: self.alpha,
            order: self.order,
        }
    }
}

impl AcquireFactsIn {
    fn facts(self) -> super::acquire::AcquireFacts {
        use super::acquire::{AcquireFacts, Candidate};
        use crate::system::ServerWindow;
        AcquireFacts {
            now: self.now,
            wanted: self.wanted,
            runs: self.runs,
            candidates: self
                .candidates
                .into_iter()
                .map(|c| Candidate {
                    window: ServerWindow {
                        number: c.number,
                        pid: c.pid,
                        layer: c.layer,
                        bounds: c.bounds,
                        on_screen: c.on_screen,
                        alpha: c.alpha,
                        order: c.order,
                    },
                    in_space: c.in_space,
                    own_full_screen: c.own_full_screen,
                })
                .collect(),
            hidden: self.hidden,
            owners_known: self.owners_known,
            listed: self.listed,
            main: self.main,
            focused: self.focused,
            one: self.one,
            unhid: self.unhid,
            reopened: self.reopened,
        }
    }
}

/// The hosting core's state across calls: the loop (its guard, the routes, the corrections' tries), the causes, and
/// the hosts' model (read and written by typed calls: margin-ffi's `margin_model_*`).
#[derive(Debug, Default)]
pub struct HostCore {
    pub driver: Driver,
    pub causes: Causes,
    pub others: Others,
    pub model: super::model::HostModel,
    /// The apps a row's close asked to quit (exits.rs).
    pub exits: super::exits::Exits,
    /// The pids said to have quit whose process still ran (gone.rs).
    pub doubts: super::gone::Doubts,
    /// The apps being made ready (launch.rs), by run number.
    pub launches: BTreeMap<u64, super::launch::LaunchRun>,
    /// The windows settling after a move (evidence.rs), by run number.
    pub settles: BTreeMap<u64, super::evidence::SettleRun>,
    /// The layouts being applied (layout_run.rs), by run number.
    pub layout_runs: BTreeMap<u64, super::layout_run::LayoutRun>,
    /// The window-mode shows under way (show.rs), by run number.
    pub shows: BTreeMap<u64, super::show::ShowRun>,
    /// The print or save keys' runs under way (sheet.rs), by run number.
    pub sheets: BTreeMap<u64, super::sheet::SheetRun>,
    /// The opens' windows being found (acquire.rs), by run number.
    pub acquires: BTreeMap<u64, super::acquire::AcquireRun>,
    /// The hosts' closes under way (closing.rs: one run each, several at once at Margin's quit), the apps' quits
    /// waited for, and Margin's quit, by run number.
    pub closes: BTreeMap<u64, super::closing::CloseRun>,
    pub quits: BTreeMap<u64, super::closing::QuitRun>,
    pub quit_alls: BTreeMap<u64, super::closing::QuitAllRun>,
    /// A crashed Margin's apps being quit together (recovery.rs), by run number.
    pub recoveries: BTreeMap<u64, super::recovery::QuitRun>,
    pub next_run: u64,
}

impl HostCore {
    pub fn new() -> Self {
        Self::default()
    }

    /// One of Margin's own budgets asked before its action (host/model/budget.rs), the action counted toward the loop
    /// guard's per-second hold (`guarded`: the guard on; off, never held). Typed (the FFI's `margin_budget_spend`).
    pub fn spend(
        &mut self,
        h: super::model::Handle,
        kind: super::model::BudgetKind,
        now: f64,
        guarded: bool,
    ) -> super::model::Spend {
        let guard = &mut self.driver.guard;
        self.model.spend(h, kind, now, || if guarded { guard.budgeted(now) } else { None })
    }

    /// A visible host off screen in its turn (host/model/watch.rs `off_screen`), its budget's action counted toward the
    /// loop guard's per-second hold (`guarded`).
    pub fn off_screen(
        &mut self,
        h: super::model::Handle,
        now: f64,
        f: &super::model::OffFacts,
        guarded: bool,
    ) -> super::model::OffScreen {
        let guard = &mut self.driver.guard;
        self.model.off_screen(h, now, f, || if guarded { guard.budgeted(now) } else { None })
    }

    /// One request (JSON) → its answer (JSON). Never panics on bad input: `{"error": …}`.
    pub fn call(&mut self, request: &str) -> String {
        match serde_json::from_str::<Request>(request) {
            Ok(r) => self.handle(r).to_string(),
            Err(e) => json!({ "error": format!("bad request: {e}") }).to_string(),
        }
    }

    pub fn handle(&mut self, r: Request) -> Value {
        match r {
            Request::Classify { windows, app, placement } => {
                let verdicts = kinds::classify(&windows, &app, &placement);
                json!({ "verdicts": verdicts })
            }
            Request::Step { situation, desired } => {
                json!({ "corrections": reconciler::step(&situation, desired) })
            }
            Request::Choose { server, pid, excluded, in_space, main, focused, standard, server_allowed } => {
                let list: Vec<ServerWindow> = server.iter().map(ServerWindow::from).collect();
                let excluded: BTreeSet<i64> = excluded.into_iter().collect();
                let candidates = choice::candidates(&list, pid, |n| excluded.contains(&n));
                let in_space: BTreeSet<i64> = in_space.into_iter().collect();
                let got: Option<(i64, ChoiceRule)> =
                    choice::choose(&candidates, &in_space, main, focused, &standard, server_allowed);
                let numbers: Vec<i64> = candidates.iter().map(|w| w.number).collect();
                json!({
                    "candidates": numbers,
                    "choice": got.map(|(n, rule)| json!({ "number": n, "rule": rule, "text": rule.text() })),
                })
            }
            Request::React { now, host, key } => {
                let v: Verdict = self.driver.guard.react(now, &host, &key);
                serde_json::to_value(v).unwrap_or(Value::Null)
            }
            Request::Person { now, host } => {
                self.driver.guard.person(host.as_deref());
                self.causes.note(now, Event::Person);
                json!({})
            }
            Request::Cleared { host } => {
                self.driver.guard.cleared(&host);
                json!({})
            }
            Request::Note { now, event } => {
                self.causes.note(now, event);
                json!({})
            }
            Request::Explain { now, change } => {
                let c: Cause = self.causes.explain(now, change);
                serde_json::to_value(c).unwrap_or(Value::Null)
            }
            Request::Route { bundle, version, available } => {
                let route = self.driver.routes.route(&bundle, &version, &available);
                let held = self.driver.routes.held_at(&bundle, &version);
                json!({ "route": route, "held": held })
            }
            Request::StepDown { now, bundle, version, from, available, why } => {
                let next = self.driver.routes.step_down(&bundle, &version, from, &available, &why, now);
                json!({ "route": next })
            }
            Request::LoadRoutes { routes, margin } => {
                self.driver.routes = routes;
                if let Some(margin) = margin {
                    self.driver.routes.loaded_by(&margin);
                }
                json!({})
            }
            Request::SaveRoutes => json!({ "routes": self.driver.routes }),
            Request::LoadMinimums { minimums } => match super::minimums::AppMinimums::load(&minimums) {
                Some(m) => {
                    self.model.minimums = m;
                    json!({ "loaded": self.model.minimums.by_app.len() })
                }
                None => json!({ "loaded": null }),
            },
            Request::SaveMinimums => json!({ "minimums": self.model.minimums.to_json() }),
            Request::MinimumApps => json!({ "apps": self.model.minimums.by_app.keys().collect::<Vec<_>>() }),
            Request::LoadDocked { docked } => match super::docked::DockedApps::load(&docked) {
                Some(d) => {
                    self.driver.docked = d;
                    json!({ "loaded": self.driver.docked.by_app.len() })
                }
                None => json!({ "loaded": null }),
            },
            Request::SaveDocked => json!({ "docked": self.driver.docked.to_json() }),
            Request::StartsDocked { bundle, version, hide_from_dock } => {
                let apps = &self.driver.docked;
                json!({ "docked": apps.starts_docked(&bundle, version.as_deref(), hide_from_dock),
                        "trial": hide_from_dock && apps.needs_trial(&bundle, version.as_deref()),
                        "known": apps.known(&bundle, version.as_deref()) })
            }
            Request::GiveDockIcon { bundle, version, facts } => {
                json!({ "give": self.driver.docked.give_dock_icon(&bundle, version.as_deref(), &facts) })
            }
            Request::DockedResult { bundle, version, needs, tested_at_launch } => {
                json!({ "remembered": self.driver.docked.remember(&bundle, &version, needs, tested_at_launch) })
            }
            Request::Configure { tolerance, toolbar_room, returns_max, returns_within } => {
                self.model.opts = ModelOptions { tolerance, toolbar_room };
                self.model.limits = super::model::Limits { returns_max, returns_within };
                json!({})
            }
            Request::LayoutRefuse { main, extras } => {
                let extras: Vec<LayoutExtra> = extras.iter().map(LayoutHost::extra).collect();
                let refused: Vec<Value> = self
                    .model
                    .layout_refuse(&main, &extras)
                    .into_iter()
                    .map(|(i, r)| match r {
                        Refusal::Twice => json!({ "index": i, "why": "twice" }),
                        Refusal::Below(m) => json!({ "index": i, "why": "below", "min": m }),
                    })
                    .collect();
                json!({ "refused": refused })
            }
            Request::FrontPlan { bounds, order, fresh } => {
                let p = self.model.front_plan(&bounds, order.as_deref(), &fresh);
                let raises: Vec<Value> = p.raises.iter().map(|(h, over)| json!({ "host": h, "over": over })).collect();
                let confirm = match p.confirm {
                    Confirm::None => "none",
                    Confirm::Wait => "wait",
                    Confirm::Fresh => "fresh",
                };
                json!({ "wanted": p.wanted, "focused": p.focused, "cutFocused": p.cut_focused, "raises": raises,
                        "keys": p.keys, "confirm": confirm, "belowTop": p.below_top })
            }
            Request::LayoutBegin { main, main_rect, extras } => {
                let extras: Vec<LayoutExtra> = extras.iter().map(LayoutHost::extra).collect();
                let b = self.model.layout_begin(&main, main_rect, &extras);
                json!({ "before": b.before, "arriving": b.arriving, "held": b.held, "deferring": b.deferring })
            }
            Request::Layout => {
                let entries: Vec<Value> = self
                    .model
                    .layout()
                    .map(|(id, v)| json!({ "id": id, "rect": v.rect, "role": role_name(v.role), "z": v.z }))
                    .collect();
                json!({ "entries": entries, "shown": self.model.shown(), "focus": self.model.focus_wanted() })
            }
            Request::NextWake => json!({ "at": self.driver.guard.next_wake() }),
            Request::Candidates { server, pid, excluded, ordered_out, in_space, hidden } => {
                let list: Vec<ServerWindow> = server.iter().map(ServerWindow::from).collect();
                let excluded: BTreeSet<i64> = excluded.into_iter().collect();
                let out: BTreeSet<i64> = ordered_out.into_iter().collect();
                let spaced: BTreeSet<i64> = in_space.into_iter().collect();
                let drawn_nowhere =
                    |n: i64| choice::drawn_nowhere(Some(!out.contains(&n)), spaced.contains(&n), hidden);
                let numbers: Vec<i64> = choice::candidates(&list, pid, |n| excluded.contains(&n) || drawn_nowhere(n))
                    .iter()
                    .map(|w| w.number)
                    .collect();
                json!({ "candidates": numbers })
            }
            Request::NextPoll { facts } => json!({ "after": super::schedule::next_poll(&facts) }),
            Request::Decide { now, host, situation, desired, put_back } => {
                json!({ "correction": self.driver.decide(now, &host, situation, desired, put_back) })
            }
            Request::Admit { now, host, correction, guarded, identity } => {
                let a: Admit = self.driver.admit(now, &host, &correction, guarded, &identity);
                serde_json::to_value(a).unwrap_or(Value::Null)
            }
            Request::Record { now, host, key } => json!({ "tried": self.driver.record(now, &host, &key) }),
            Request::Tried { now, host, key } => json!({ "tried": self.driver.tried(now, &host, &key) }),
            Request::ResetTries { host } => {
                self.driver.reset_tries(&host);
                json!({})
            }
            Request::Forget { host } => {
                self.driver.forget(&host);
                json!({})
            }
            Request::Front { look } => json!({ "front": self.others.look(&look) }),
            Request::FrontReset => {
                self.others.reset();
                json!({})
            }
            Request::FrontUnsteady => {
                self.others.unsteady();
                json!({})
            }
            Request::ExitsDying { bundle } => json!({ "pids": self.exits.dying(&bundle).collect::<Vec<_>>() }),
            Request::Exits => json!({ "exits": self.exits.iter().map(exiting_json).collect::<Vec<_>>() }),
            Request::Chrome { facts } => {
                json!({ "chrome": facts.iter().map(super::chrome::decide).collect::<Vec<_>>() })
            }
            Request::LaunchBegin { bundle, quit_wait, keys_wait, keys_every, launch_wait, every } => {
                use super::launch::{LaunchRun, LaunchWaits};
                let dying: Vec<(i64, f64)> =
                    self.exits.dying(&bundle).filter_map(|p| self.exits.get(p).map(|e| (p, e.asked_at))).collect();
                let waits = LaunchWaits { quit: quit_wait, keys: keys_wait, keys_every, launch: launch_wait, every };
                self.next_run += 1;
                self.launches.insert(self.next_run, LaunchRun::new(dying, waits));
                json!({ "run": self.next_run })
            }
            Request::LaunchNext { run, now, live, held, wanted, asked, closing } => {
                use super::launch::{KeysEnd, LaunchFacts, LaunchFail, LaunchStep};
                let Some(r) = self.launches.get_mut(&run) else { return json!({ "error": "no such run" }) };
                let step = r.next(&LaunchFacts { now, live, held, wanted, asked, closing });
                if r.is_done() {
                    self.launches.remove(&run);
                }
                match step {
                    LaunchStep::Wait { until, every } => json!({ "step": "wait", "until": until, "every": every }),
                    LaunchStep::Exited(pid) => json!({ "step": "exited", "pid": pid }),
                    LaunchStep::TakeBack(pid) => json!({ "step": "takeBack", "pid": pid }),
                    LaunchStep::Reuse(pid) => json!({ "step": "reuse", "pid": pid }),
                    LaunchStep::KeysHeld(keys) => json!({ "step": "keysHeld", "keys": keys }),
                    LaunchStep::KeysDone(end) => json!({ "step": "keysDone", "end": match end {
                        KeysEnd::LetGo => "letGo",
                        KeysEnd::StillHeld => "stillHeld",
                        KeysEnd::GivenUp => "givenUp",
                    } }),
                    LaunchStep::Launch => json!({ "step": "launch" }),
                    LaunchStep::Launched(pid) => json!({ "step": "launched", "pid": pid }),
                    LaunchStep::Failed(why) => json!({ "step": "failed", "why": match why {
                        LaunchFail::Superseded => "superseded",
                        LaunchFail::NotStarted => "notStarted",
                        LaunchFail::NoProcess => "noProcess",
                    } }),
                }
            }
            Request::AcquireBegin { of, waits, now } => {
                self.next_run += 1;
                self.acquires.insert(self.next_run, super::acquire::AcquireRun::new(of, waits, now));
                json!({ "run": self.next_run })
            }
            Request::AcquireNext { run, facts } => {
                use super::acquire::{AcquireStep, Found};
                let Some(r) = self.acquires.get_mut(&run) else { return json!({ "error": "no such run" }) };
                let step = r.next(&facts.facts());
                let reopened = r.reopened();
                if r.is_done() {
                    self.acquires.remove(&run);
                }
                match step {
                    AcquireStep::ReadListed => json!({ "step": "readListed" }),
                    AcquireStep::ReadOne(n) => json!({ "step": "readOne", "window": n }),
                    AcquireStep::Unhide => json!({ "step": "unhide" }),
                    AcquireStep::LadderUnhide => json!({ "step": "unhide", "ladder": true, "reopened": reopened }),
                    AcquireStep::Reopen { ladder } => {
                        json!({ "step": "reopen", "ladder": ladder, "reopened": reopened })
                    }
                    AcquireStep::Wait { until, every } => json!({ "step": "wait", "until": until, "every": every }),
                    AcquireStep::Found { number, how } => {
                        json!({ "step": "found", "window": number, "reopened": reopened, "rule": match how {
                        Found::FullScreen => "fullScreen".to_string(),
                        Found::Choice(r) => serde_json::to_value(r).ok().and_then(|v| v.as_str().map(str::to_string)).unwrap_or_default(),
                    } })
                    }
                    AcquireStep::GivenUp => json!({ "step": "givenUp" }),
                    AcquireStep::NoWindow { minimized_only } => {
                        json!({ "step": "noWindow", "minimizedOnly": minimized_only })
                    }
                }
            }
            Request::SheetShift { hole, area, tolerance } => {
                json!({ "dx": super::sheet::sheet_shift(hole, area, tolerance) })
            }
            Request::ShowBegin { is_new, retrying, has_previous } => {
                self.next_run += 1;
                self.shows.insert(self.next_run, super::show::ShowRun::new(is_new, retrying, has_previous));
                json!({ "run": self.next_run })
            }
            Request::ShowNext { run, retired, moved_in, placed, covers_sidebar, previous_ready } => {
                use super::show::{ShowFacts, ShowStep};
                let Some(r) = self.shows.get_mut(&run) else { return json!({ "error": "no such run" }) };
                let step = r.next(&ShowFacts {
                    retired,
                    moved_in,
                    placed: placed.map(|p| (p, covers_sidebar)),
                    previous_ready,
                });
                if r.is_done() {
                    self.shows.remove(&run);
                }
                match step {
                    ShowStep::Retire => json!({ "step": "retire" }),
                    ShowStep::MoveIn => json!({ "step": "moveIn" }),
                    ShowStep::Place => json!({ "step": "place" }),
                    ShowStep::KeepOut { show_previous } => json!({ "step": "keepOut", "showPrevious": show_previous }),
                    ShowStep::Shown { placed } => json!({ "step": "shown", "placed": placed }),
                    ShowStep::GiveUp { step, close, show_previous } => {
                        json!({ "step": "giveUp", "failed": step.name(), "close": close, "showPrevious": show_previous })
                    }
                }
            }
            Request::SheetKeyBegin { pane, window, tolerance, every } => {
                let move_to = match (pane, window) {
                    (Some(p), Some(w)) => super::sheet::centre_for_sheet(p, w, tolerance),
                    _ => None,
                };
                self.next_run += 1;
                self.sheets.insert(self.next_run, super::sheet::SheetRun::new(move_to, every));
                json!({ "run": self.next_run, "moveTo": move_to })
            }
            Request::SheetKeyNext {
                run,
                now,
                frozen,
                moved,
                passed,
                sheet,
                hole,
                shift,
                shifted,
                covered,
                drawn,
                put_back,
                unfrozen,
            } => {
                use super::sheet::{SheetFacts, SheetStep};
                let Some(r) = self.sheets.get_mut(&run) else { return json!({ "error": "no such run" }) };
                let step = r.next(&SheetFacts {
                    now,
                    frozen,
                    moved,
                    passed,
                    sheet,
                    hole,
                    shift,
                    shifted,
                    covered,
                    drawn,
                    put_back,
                    unfrozen,
                });
                if r.is_done() {
                    self.sheets.remove(&run);
                }
                match step {
                    SheetStep::Freeze => json!({ "step": "freeze" }),
                    SheetStep::Move { x } => json!({ "step": "move", "x": x }),
                    SheetStep::PassKey => json!({ "step": "passKey" }),
                    SheetStep::Wait { until, every } => json!({ "step": "wait", "until": until, "every": every }),
                    SheetStep::Shift { dx } => json!({ "step": "shift", "dx": dx }),
                    SheetStep::Cover => json!({ "step": "cover" }),
                    SheetStep::PutBack => json!({ "step": "putBack" }),
                    SheetStep::Unfreeze => json!({ "step": "unfreeze" }),
                    SheetStep::Done { sheet, moved } => json!({ "step": "done", "sheet": sheet, "moved": moved }),
                }
            }
            Request::ShowRules { superseded, previous_ready, is_app, preparing, minimized } => json!({
                "showPrevious": super::show::show_previous_after_open(superseded, previous_ready, minimized),
                "fallsBack": super::show::falls_back_to_window(is_app, preparing),
            }),
            Request::OffScreenCount { prev, at_rest, listed, own_on_screen, minimized, reads_final } => {
                use super::evidence::{OffScreenRead, off_screen_count};
                let r = OffScreenRead { at_rest, listed, own_on_screen, minimized };
                json!({ "count": off_screen_count(prev, r, reads_final) })
            }
            Request::OffPageCount { prev, readable, at_frame, reads_final } => {
                use super::evidence::{OffPageRead, off_page_count};
                json!({ "count": off_page_count(prev, OffPageRead { readable, at_frame }, reads_final) })
            }
            Request::BackOnScreen {
                prev,
                window_mode_at_rest,
                readable,
                margin_on,
                host_on,
                own_on_screen,
                fresh,
                reads_final,
            } => {
                use super::evidence::{ScreenLook, back_on_screen};
                let l = ScreenLook { window_mode_at_rest, readable, margin_on, host_on, own_on_screen, fresh };
                let (count, act) = back_on_screen(prev, l, reads_final);
                json!({ "count": count, "act": act })
            }
            Request::RevealNow { early, preparing, later, revealed, in_place } => {
                use super::evidence::{RevealRead, reveal_now};
                json!({ "reveal": reveal_now(RevealRead { early, preparing, later, revealed, in_place }) })
            }
            Request::PollPending { busy, finishing, late_watch, to_confirm } => {
                use super::evidence::{Pending, pending};
                json!({ "pending": pending(Pending { busy, finishing, late_watch, to_confirm }) })
            }
            Request::SettleBegin { want, from, now, window_place, place_settle, tolerance, every } => {
                let waits = super::waits::Waits {
                    window_place,
                    place_settle,
                    tolerance,
                    every,
                    ..super::waits::Waits::default()
                };
                self.next_run += 1;
                self.settles.insert(self.next_run, super::evidence::SettleRun::new(want, from, now, &waits));
                json!({ "run": self.next_run })
            }
            Request::SettleNext { run, now, bounds } => {
                use super::evidence::Settle;
                let Some(r) = self.settles.get_mut(&run) else { return json!({ "error": "no such run" }) };
                match r.next(now, bounds) {
                    Settle::Wait { until, every } => json!({ "step": "wait", "until": until, "every": every }),
                    Settle::Done(b) => {
                        self.settles.remove(&run);
                        json!({ "step": "done", "bounds": { "x": b.x, "y": b.y, "width": b.width, "height": b.height } })
                    }
                }
            }
            Request::Switching { was, order, existing } => {
                json!({ "switching": super::layout_run::switching(&was, &order, &existing) })
            }
            Request::HoldForDrawn { mine, holds, mark, drawn } => {
                json!({ "hold": super::layout_run::hold_for_drawn(mine, holds, mark, drawn) })
            }
            Request::LayoutRunBegin { order, staying, held, was_count, keys_away } => {
                self.next_run += 1;
                let run = super::layout_run::LayoutRun::new(order, staying, held, was_count).keys_away(keys_away);
                self.layout_runs.insert(self.next_run, run);
                json!({ "run": self.next_run })
            }
            Request::LayoutRunNext { run, shown, count } => {
                use super::layout_run::LayoutStep;
                let Some(r) = self.layout_runs.get_mut(&run) else { return json!({ "error": "no such run" }) };
                let step = r.next(shown, count);
                let early = r.relayed_early();
                if r.is_done() {
                    self.layout_runs.remove(&run);
                }
                match step {
                    LayoutStep::Place(id) => json!({ "step": "place", "id": id }),
                    LayoutStep::Open(id) => json!({ "step": "open", "id": id }),
                    LayoutStep::Held(id) => json!({ "step": "held", "id": id }),
                    LayoutStep::MainFailed(id) => json!({ "step": "mainFailed", "id": id }),
                    LayoutStep::RelayHeld => json!({ "step": "relayHeld", "early": early }),
                    LayoutStep::ParkDropped => json!({ "step": "parkDropped" }),
                    LayoutStep::EndAndFocus => json!({ "step": "endAndFocus" }),
                    LayoutStep::Front => json!({ "step": "front" }),
                    LayoutStep::Announce => json!({ "step": "announce" }),
                }
            }
            Request::NewBrowserWindow { server, pid, before, hosted, near } => {
                let server: Vec<crate::system::ServerWindow> = server.into_iter().map(CandidateIn::window).collect();
                let (window, fresh) = super::acquire::new_browser_window(&server, pid, &before, &hosted, near);
                let numbers: Vec<i64> = super::acquire::fresh_browser_windows(&server, pid, &before, &hosted)
                    .iter()
                    .map(|w| w.number)
                    .collect();
                json!({ "window": window, "fresh": fresh, "freshWindows": numbers })
            }
            Request::CopyAskFrom { member, in_margin, in_other, fills } => {
                use super::acquire::{CopyAskFrom, copy_ask_from};
                let from = match copy_ask_from(member, in_margin, in_other, fills) {
                    CopyAskFrom::Here => "here",
                    CopyAskFrom::Desktop => "desktop",
                };
                json!({ "from": from })
            }
            Request::CloseBegin { exit, waits } => {
                use super::close::Exit;
                let exit = match exit.as_str() {
                    "watched" => Exit::Watched,
                    "atQuit" => Exit::AtQuit,
                    "waited" => Exit::Waited,
                    other => return json!({ "error": format!("no such exit: {other}") }),
                };
                self.next_run += 1;
                self.closes.insert(self.next_run, super::closing::CloseRun::new(exit, waits));
                json!({ "run": self.next_run })
            }
            Request::CloseNext { run, now, facts, answer } => {
                use super::closing::CloseFacts;
                let Some(r) = self.closes.get_mut(&run) else { return json!({ "error": "no such run" }) };
                let step = r.next(&CloseFacts { now, host: super::close::Facts::from_bits(facts), answer });
                if r.is_done() {
                    self.closes.remove(&run);
                }
                close_step_json(step)
            }
            Request::CloseEnd { run } => {
                self.closes.remove(&run);
                json!({})
            }
            Request::QuitAppBegin { quit_wait, every } => {
                self.next_run += 1;
                self.quits.insert(self.next_run, super::closing::QuitRun::new(quit_wait, every));
                json!({ "run": self.next_run })
            }
            Request::QuitAppNext { run, now, answer, private_space } => {
                use super::closing::{QuitFacts, QuitStep};
                let Some(r) = self.quits.get_mut(&run) else { return json!({ "error": "no such run" }) };
                let step = r.next(&QuitFacts { now, answer, private_space });
                if r.is_done() {
                    self.quits.remove(&run);
                }
                match step {
                    QuitStep::Terminate => json!({ "step": "terminate" }),
                    QuitStep::ReadRuns => json!({ "step": "read", "what": "runs" }),
                    QuitStep::Wait { until, every } => json!({ "step": "wait", "until": until, "every": every }),
                    QuitStep::End(end) => quit_end_json(end),
                }
            }
            Request::QuitAllBegin { quit_held, every, quit } => {
                self.next_run += 1;
                self.quit_alls.insert(self.next_run, super::closing::QuitAllRun::new(quit_held, every).with_quit(quit));
                json!({ "run": self.next_run })
            }
            Request::QuitAllNext { run, now, ahead_over, shown, hosts, launched, asked, closing, parked } => {
                use super::closing::{QuitAllFacts, QuitAllStep};
                let Some(r) = self.quit_alls.get_mut(&run) else { return json!({ "error": "no such run" }) };
                let step = r.next(&QuitAllFacts { now, ahead_over, shown, hosts, launched, asked, closing, parked });
                if r.is_done() {
                    self.quit_alls.remove(&run);
                }
                match step {
                    QuitAllStep::Wait { until, every } => json!({ "step": "wait", "until": until, "every": every }),
                    QuitAllStep::Held { over, after } => json!({ "step": "held", "over": over, "after": after }),
                    QuitAllStep::Close(ids) => json!({ "step": "close", "ids": ids }),
                    QuitAllStep::Tidy => json!({ "step": "tidy" }),
                    QuitAllStep::TakeBackOverdue => json!({ "step": "takeBackOverdue" }),
                    QuitAllStep::AskQuit(pids) => json!({ "step": "askQuit", "pids": pids }),
                    QuitAllStep::ParkedToDesktop(pids) => json!({ "step": "parkedToDesktop", "pids": pids }),
                    QuitAllStep::Finish => json!({ "step": "finish" }),
                }
            }
            Request::AcquireEnd { run } => {
                self.acquires.remove(&run);
                json!({})
            }
            Request::LaunchEnd { run } => {
                self.launches.remove(&run);
                json!({})
            }
            Request::SaidQuit { pid, runs, ours, busy } => match self.doubts.said_quit(pid, runs, ours, busy) {
                super::gone::SaidQuit::Kept { say } => json!({ "kept": true, "say": say }),
                super::gone::SaidQuit::Quit { forget } => json!({ "kept": false, "forget": forget }),
            },
            Request::Heard { what, docked, launched_by_margin, promoted } => {
                use super::gone::{Heard, HeardDo, heard};
                let what = match what.as_str() {
                    "openRequest" => Some(Heard::OpenRequest),
                    "typeChanged" => Some(Heard::TypeChanged),
                    _ => None,
                };
                let act = what.map_or(HeardDo::Nothing, |w| heard(w, docked, launched_by_margin, promoted));
                json!({ "act": match act { HeardDo::OutsideOpen => "outsideOpen", HeardDo::ReadType => "readType", HeardDo::Nothing => "nothing" } })
            }
            Request::RevealPromoted {
                is_app,
                window_mode,
                launched_by_margin,
                docked,
                promoted,
                opened_from_outside,
            } => {
                json!({ "reveal": super::gone::reveal_promoted(is_app, window_mode, launched_by_margin, docked, promoted, opened_from_outside) })
            }
            Request::OutsideWindow { windows, margin } => {
                let list: Vec<(i64, Option<Vec<u64>>)> = windows.into_iter().map(|w| (w.number, w.spaces)).collect();
                json!({ "outside": super::gone::outside_window(&list, &margin) })
            }
            Request::Leftovers { hosted_main, gone, mains, leftovers, margin_current, keeps } => {
                match super::leftovers::leftovers(&leftovers, margin_current, keeps) {
                    Err(super::leftovers::AskKeeps) => json!({ "askKeeps": true }),
                    Ok(list) => json!({
                        "replacement": super::leftovers::replacement(hosted_main, gone, &mains),
                        "leftovers": list.iter().map(|o| json!({ "number": o.number, "closable": o.closable })).collect::<Vec<_>>(),
                    }),
                }
            }
            Request::RecoveryPlan { marker } => json!(super::recovery::plan(&marker)),
            Request::RecoveryKept { front, active } => {
                json!({ "release": super::recovery::releases_kept(front, active) })
            }
            Request::RecoveryQuitBegin { pids, quit_wait, every } => {
                self.next_run += 1;
                self.recoveries.insert(self.next_run, super::recovery::QuitRun::new(pids, quit_wait, every));
                json!({ "run": self.next_run })
            }
            Request::RecoveryQuitNext { run, now, live } => {
                use super::recovery::QuitStep;
                let Some(r) = self.recoveries.get_mut(&run) else { return json!({ "error": "no such run" }) };
                let step = r.next(now, &live);
                if r.is_done() {
                    self.recoveries.remove(&run);
                }
                match step {
                    QuitStep::Quit(pids) => json!({ "step": "quit", "pids": pids }),
                    QuitStep::Wait { until, every } => json!({ "step": "wait", "until": until, "every": every }),
                    QuitStep::Done { quit, running } => json!({ "step": "done", "quit": quit, "running": running }),
                }
            }
            Request::RecoveryQuitEnd { run } => {
                self.recoveries.remove(&run);
                json!({})
            }
            Request::LaunchKeys { held } => json!({ "keys": super::keys::holding(&held) }),
            Request::Constants => {
                use reconciler::{Correction as C, Forward};
                let budgets: BTreeMap<String, u32> = [
                    C::Launch,
                    C::Reopen,
                    C::Unhide,
                    C::Adopt { window: 0 },
                    C::FrameWindow,
                    C::PutBack,
                    C::ParkAgain,
                    C::ParkLeftover { window: 0 },
                    C::ParkStrip { window: 0 },
                    C::PutAway { window: 0, home: None },
                    C::BringForward { rung: Forward::Activate },
                    C::CloseItem,
                    C::PlaceAgain,
                    C::SizeTile,
                ]
                .iter()
                .map(|c| {
                    let family = match c {
                        C::ParkLeftover { .. } => "leftover".to_string(),
                        C::ParkStrip { .. } => "strip".to_string(),
                        C::BringForward { .. } => "bring forward".to_string(),
                        other => other.name(),
                    };
                    (family, c.budget())
                })
                .collect();
                json!({
                    "budgets": budgets,
                    "offScreenAfter": reconciler::OFF_SCREEN_AFTER,
                    "goneGrace": reconciler::GONE_GRACE,
                    "launcherGrace": reconciler::LAUNCHER_GRACE,
                    "offPageAfter": reconciler::OFF_PAGE_AFTER,
                    "tinySide": kinds::TINY_SIDE,
                    "stripMaxHeight": kinds::STRIP_MAX_HEIGHT,
                    "guardLimit": super::guard::LIMIT,
                    "guardWithin": super::guard::WITHIN,
                    "sheetWait": super::sheet::SHEET_WAIT,
                    "sheetDrawnWait": super::sheet::DRAWN_WAIT,
                    "layoutDrawnWait": super::layout_run::LAYOUT_DRAWN_WAIT,
                    "layoutDrawnEvery": super::layout_run::LAYOUT_DRAWN_EVERY,
                    "pickHoldMax": super::layout_run::PICK_HOLD_MAX,
                    "waits": super::waits::Waits::default().json(),
                })
            }
        }
    }
}

/// Verdicts by number with string keys, as JSON objects have them (a helper for callers that want them typed).
pub type Verdicts = BTreeMap<i64, kinds::Verdict>;

#[cfg(test)]
mod tests {
    use super::*;

    fn call(core: &mut HostCore, v: Value) -> Value {
        serde_json::from_str(&core.call(&v.to_string())).unwrap()
    }

    #[test]
    fn the_evidence_through_the_json_door() {
        let mut core = HostCore::new();
        let off = json!({ "type": "offScreenCount", "prev": 1, "atRest": true, "listed": false, "ownOnScreen": false, "minimized": false });
        assert_eq!(call(&mut core, off)["count"], json!(2));
        let final_ = json!({ "type": "offScreenCount", "prev": 0, "atRest": true, "listed": false, "ownOnScreen": false, "minimized": false, "readsFinal": true });
        assert_eq!(call(&mut core, final_)["count"], json!(2));
        let look = json!({ "type": "backOnScreen", "prev": 1, "windowModeAtRest": false, "readable": true, "marginOn": false, "hostOn": false, "ownOnScreen": false, "fresh": false });
        assert_eq!(call(&mut core, look), json!({ "count": 0, "act": true }));
        let run = call(&mut core, json!({ "type": "settleBegin", "want": { "x": 0, "y": 0, "width": 10, "height": 10 }, "from": { "x": 5, "y": 5, "width": 1, "height": 1 }, "now": 0, "windowPlace": 0.6, "placeSettle": 0.1, "tolerance": 1, "every": 0.02 }))["run"].clone();
        let done = call(
            &mut core,
            json!({ "type": "settleNext", "run": run, "now": 0.01, "bounds": { "x": 0, "y": 0, "width": 10, "height": 10 } }),
        );
        assert_eq!(done["step"], json!("done"));
        assert_eq!(
            call(
                &mut core,
                json!({ "type": "pollPending", "busy": false, "finishing": false, "lateWatch": true, "toConfirm": false })
            )["pending"],
            json!(true)
        );
    }

    #[test]
    fn a_copy_s_full_screen_ask_from_through_the_json_door() {
        let mut core = HostCore::new();
        let ask = |m: bool, i: bool, o: bool, f: Value| json!({ "type": "copyAskFrom", "member": m, "inMargin": i, "inOther": o, "fills": f });
        assert_eq!(call(&mut core, ask(false, true, false, Value::Null))["from"], json!("desktop"));
        assert_eq!(call(&mut core, ask(true, true, false, Value::Null))["from"], json!("here"));
        assert_eq!(call(&mut core, ask(false, false, true, json!(false)))["from"], json!("desktop"));
        assert_eq!(call(&mut core, ask(false, false, true, Value::Null))["from"], json!("here"));
        assert_eq!(
            call(&mut core, json!({ "type": "copyAskFrom", "member": false, "inMargin": false, "inOther": false }))["from"],
            json!("here")
        );
    }

    #[test]
    fn a_layout_run_through_the_json_door() {
        let mut core = HostCore::new();
        let s = call(&mut core, json!({ "type": "switching", "was": ["a"], "order": ["b"], "existing": ["a", "b"] }));
        assert_eq!(s["switching"], json!(true));
        let hold = |core: &mut HostCore, v: Value| call(core, v)["hold"].clone();
        assert_eq!(
            hold(&mut core, json!({ "type": "holdForDrawn", "mine": true, "holds": 1, "mark": 4, "drawn": false })),
            json!(true)
        );
        assert_eq!(
            hold(&mut core, json!({ "type": "holdForDrawn", "mine": true, "holds": 1 })),
            json!(false),
            "no page: no wait"
        );
        let k = call(&mut core, json!({ "type": "constants" }));
        assert_eq!((k["layoutDrawnWait"].as_f64(), k["layoutDrawnEvery"].as_f64()), (Some(0.25), Some(0.004)));
        assert_eq!(k["pickHoldMax"].as_f64(), Some(super::super::layout_run::PICK_HOLD_MAX));
        let run = call(
            &mut core,
            json!({ "type": "layoutRunBegin", "order": ["a", "b"], "staying": [], "held": [], "wasCount": 0 }),
        )["run"]
            .clone();
        assert_eq!(
            call(&mut core, json!({ "type": "layoutRunNext", "run": run })),
            json!({ "step": "open", "id": "a" })
        );
        assert_eq!(
            call(&mut core, json!({ "type": "layoutRunNext", "run": run, "shown": false })),
            json!({ "step": "mainFailed", "id": "b" })
        );
    }

    #[test]
    fn an_app_said_quit_and_what_was_heard_through_the_json_door() {
        let mut core = HostCore::new();
        let q = |core: &mut HostCore, runs: bool, busy: bool| {
            call(core, json!({ "type": "saidQuit", "pid": 7, "runs": runs, "ours": true, "busy": busy }))
        };
        assert_eq!(q(&mut core, true, false), json!({ "kept": true, "say": true }));
        assert_eq!(q(&mut core, true, false), json!({ "kept": true, "say": false }));
        assert_eq!(q(&mut core, false, true), json!({ "kept": false, "forget": false }));
        let h = |core: &mut HostCore, what: &str| {
            call(
                core,
                json!({ "type": "heard", "what": what, "docked": false, "launchedByMargin": true, "promoted": false }),
            )["act"]
                .clone()
        };
        assert_eq!(h(&mut core, "openRequest"), json!("outsideOpen"));
        assert_eq!(h(&mut core, "typeChanged"), json!("readType"));
        assert_eq!(h(&mut core, "other"), json!("nothing"));
        let r = |core: &mut HostCore, opened: bool| {
            call(
                core,
                json!({ "type": "revealPromoted", "isApp": true, "windowMode": true, "launchedByMargin": true,
                        "docked": false, "promoted": true, "openedFromOutside": opened }),
            )["reveal"]
                .clone()
        };
        assert_eq!(r(&mut core, true), json!(true));
        assert_eq!(r(&mut core, false), json!(false));
        let o = |core: &mut HostCore, windows: Value| {
            call(core, json!({ "type": "outsideWindow", "windows": windows, "margin": [10, 20] }))["outside"].clone()
        };
        assert_eq!(o(&mut core, json!([])), Value::Null, "no other window");
        assert_eq!(
            o(&mut core, json!([{ "number": 5, "spaces": [] }, { "number": 6, "spaces": [10] }])),
            Value::Null,
            "in no Space, in Margin's"
        );
        assert_eq!(
            o(&mut core, json!([{ "number": 5, "spaces": [] }, { "number": 7, "spaces": [1] }])),
            json!(7),
            "on a Desktop"
        );
        assert_eq!(o(&mut core, json!([{ "number": 8 }])), json!(8), "its Spaces unread");
        assert_eq!(o(&mut core, json!([{ "number": 9, "spaces": null }])), json!(9), "its Spaces unread (null)");
    }

    #[test]
    fn a_close_a_waited_quit_and_margins_quit_through_the_json_door() {
        let mut core = HostCore::new();
        let waits = json!({ "quit": 6.0, "close": 0.6, "closePress": 0.3, "every": 0.02, "lookEvery": 0.05 });
        // (A row closed: a window-mode app Margin started, shown; bits: launched 0, an app 4, shown 5, window mode 6.)
        let facts = 1 | 1 << 4 | 1 << 5 | 1 << 6;
        let run = call(&mut core, json!({ "type": "closeBegin", "exit": "watched", "waits": waits }))["run"].clone();
        let next = |core: &mut HostCore, answer: Value| {
            call(core, json!({ "type": "closeNext", "run": run, "now": 0.0, "facts": facts, "answer": answer }))
        };
        assert_eq!(next(&mut core, Value::Null), json!({ "step": "hide", "finishing": true }));
        assert_eq!(next(&mut core, Value::Null), json!({ "step": "detach" }));
        assert_eq!(next(&mut core, Value::Null), json!({ "step": "freeze" }));
        assert_eq!(next(&mut core, Value::Null), json!({ "step": "giveBack", "what": "frame" }));
        assert_eq!(next(&mut core, Value::Null), json!({ "step": "read", "what": "keepsWindows" }));
        assert_eq!(next(&mut core, json!(true)), json!({ "step": "home" }));
        assert_eq!(next(&mut core, Value::Null), json!({ "step": "read", "what": "inMargin" }));
        assert_eq!(next(&mut core, json!(false)), json!({ "step": "releaseOthers" }));
        assert_eq!(next(&mut core, Value::Null), json!({ "step": "askQuitWatched" }));
        // (Kept, taken home: its app's answer to its quit watched, its exit or a question.)
        assert_eq!(next(&mut core, Value::Null), json!({ "step": "read", "what": "runs" }));
        assert_eq!(next(&mut core, json!(false)), json!({ "step": "closed" }));
        assert!(core.closes.is_empty(), "its last step forgets it");
        assert_eq!(next(&mut core, Value::Null), json!({ "error": "no such run" }));
        assert!(call(&mut core, json!({ "type": "closeBegin", "exit": "later", "waits": waits }))["error"].is_string());
        // A waited quit, not gone within its wait.
        let run = call(&mut core, json!({ "type": "quitAppBegin", "quitWait": 6.0, "every": 0.02 }))["run"].clone();
        let q = |core: &mut HostCore, now: f64, answer: Value| {
            call(core, json!({ "type": "quitAppNext", "run": run, "now": now, "answer": answer, "privateSpace": true }))
        };
        assert_eq!(q(&mut core, 0.0, Value::Null), json!({ "step": "terminate" }));
        assert_eq!(q(&mut core, 0.0, json!(true)), json!({ "step": "read", "what": "runs" }));
        assert_eq!(q(&mut core, 0.0, json!(true)), json!({ "step": "wait", "until": 6.0, "every": 0.02 }));
        assert_eq!(q(&mut core, 6.0, json!(true)), json!({ "step": "quitEnd", "end": "notQuit", "toDesktop": true }));
        assert!(core.quits.is_empty());
        // Margin's quit, nothing under way.
        let run = call(&mut core, json!({ "type": "quitAllBegin", "quitHeld": 8.0, "every": 0.02 }))["run"].clone();
        let a = |core: &mut HostCore| {
            call(
                core,
                json!({ "type": "quitAllNext", "run": run, "now": 0.0, "aheadOver": true, "shown": "app:b",
                        "hosts": ["app:c", "app:b", "app:a"], "launched": [9, 3], "asked": [9] }),
            )
        };
        assert_eq!(a(&mut core), json!({ "step": "held", "over": true, "after": 8.0 }));
        assert_eq!(a(&mut core), json!({ "step": "close", "ids": ["app:b", "app:a", "app:c"] }));
        assert_eq!(a(&mut core), json!({ "step": "tidy" }));
        assert_eq!(a(&mut core), json!({ "step": "takeBackOverdue" }));
        assert_eq!(a(&mut core), json!({ "step": "askQuit", "pids": [3] }));
        assert_eq!(a(&mut core), json!({ "step": "finish" }));
        assert!(core.quit_alls.is_empty());
    }

    #[test]
    fn an_apps_leftovers_and_replacement_through_the_json_door() {
        let mut core = HostCore::new();
        let ask = |core: &mut HostCore, keeps: Value| {
            call(
                core,
                json!({ "type": "leftovers", "hostedMain": false, "gone": false, "marginCurrent": true, "keeps": keeps,
                    "mains": [{ "number": 8, "place": "desktop", "onScreen": true }, { "number": 7, "place": "nowhere" }],
                    "leftovers": [
                        { "number": 3, "place": "margin", "onScreen": true, "madeBefore": true, "accessible": true },
                        { "number": 4, "place": "margin", "madeBefore": true, "accessible": true, "woken": true },
                        { "number": 9, "place": "margin", "madeBefore": false, "accessible": true }
                    ] }),
            )
        };
        assert_eq!(ask(&mut core, Value::Null), json!({ "askKeeps": true }), "its app's own read only when needed");
        assert_eq!(
            ask(&mut core, json!(false)),
            json!({ "replacement": 8, "leftovers": [{ "number": 3, "closable": true }, { "number": 9, "closable": false }] })
        );
        assert_eq!(ask(&mut core, json!(true))["leftovers"][0], json!({ "number": 3, "closable": false }));
        let none =
            call(&mut core, json!({ "type": "leftovers", "hostedMain": true, "gone": false, "marginCurrent": true }));
        assert_eq!(none, json!({ "replacement": null, "leftovers": [] }));
    }

    #[test]
    fn a_crashed_margins_marker_planned_and_its_apps_quit_together_through_the_json_door() {
        let mut core = HostCore::new();
        let marker = json!({
            "pid": 1, "ownPid": 2, "ownBundle": "com.unibox.margin", "safariBundle": "com.apple.Safari",
            "apps": [
                { "pid": 10, "bundle": "com.apple.Notes", "launchedAt": 100.0, "now": { "bundle": "com.apple.Notes", "launchedAt": 100.5 } },
                { "pid": 11, "bundle": "com.apple.Maps", "launchedAt": 100.0, "now": { "bundle": "com.apple.Maps", "launchedAt": 900.0 } },
            ],
            "windows": [
                { "pid": 10, "windowMode": true, "frame": true, "now": { "bundle": "com.apple.Notes" } },
                { "pid": 30, "copyWindow": true, "appLaunchedAt": 5.0, "now": { "bundle": "com.apple.Safari", "launchedAt": 5.0 } },
            ],
            "safariWindows": [{ "pid": 30, "appLaunchedAt": 5.0, "now": { "bundle": "com.apple.Safari", "launchedAt": 6.0 } }],
            "kept": [{ "pid": 40 }],
            "leftSpaces": 0, "tiles": 0,
        });
        let p = call(&mut core, json!({ "type": "recoveryPlan", "marker": marker }));
        assert_eq!(p["anotherMargins"], json!(false));
        assert_eq!(p["alive"], json!([10]), "{p}");
        assert_eq!(p["kept"], json!([false]), "nothing runs as it");
        assert_eq!(p["windows"][0]["giveBack"], json!(true));
        assert_eq!(p["windows"][0]["restoreFrame"], json!(true));
        assert_eq!(p["windows"][1]["closeLater"], json!(true));
        assert_eq!(p["safariWindows"], json!([true]));
        assert_eq!(p["cleanLastQuit"], json!(false));
        assert_eq!(call(&mut core, json!({ "type": "recoveryKept", "front": false }))["release"], json!(true));
        let run = call(
            &mut core,
            json!({ "type": "recoveryQuitBegin", "pids": [10, 12], "quitWait": 6.0, "every": 0.02 }),
        )["run"]
            .clone();
        let next = |core: &mut HostCore, now: f64, live: Value| {
            call(core, json!({ "type": "recoveryQuitNext", "run": run, "now": now, "live": live }))
        };
        assert_eq!(next(&mut core, 0.0, json!([10, 12])), json!({ "step": "quit", "pids": [10, 12] }));
        assert_eq!(next(&mut core, 0.0, json!([10, 12])), json!({ "step": "wait", "until": 6.0, "every": 0.02 }));
        assert_eq!(next(&mut core, 6.0, json!([12])), json!({ "step": "done", "quit": [10], "running": [12] }));
        assert!(core.recoveries.is_empty(), "its last step forgets it");
        assert!(next(&mut core, 7.0, json!([])).get("error").is_some());
        let run = call(&mut core, json!({ "type": "recoveryQuitBegin", "pids": [1], "quitWait": 6.0, "every": 0.02 }))
            ["run"]
            .clone();
        call(&mut core, json!({ "type": "recoveryQuitEnd", "run": run }));
        assert!(core.recoveries.is_empty());
    }

    #[test]
    fn launch_keys_say_which_held_keys_hold_a_start() {
        let mut core = HostCore::new();
        let got = call(&mut core, json!({ "type": "launchKeys", "held": ["command", "option", "fn"] }));
        assert_eq!(got["keys"], json!(["⌥", "⌘"]));
        assert_eq!(call(&mut core, json!({ "type": "launchKeys", "held": [] }))["keys"], json!([]));
    }

    #[test]
    fn chrome_answers_each_hosts_facts_in_order() {
        let mut core = HostCore::new();
        let got = call(
            &mut core,
            json!({ "type": "chrome", "facts": [
                { "safari": true, "visible": true, "focus": "address", "toolbarOut": true, "toolbarHeight": 52 },
                { "safari": true, "visible": true, "focus": "other", "toolbarOut": true, "sheet": true, "windowRaised": true, "toolbarHeight": 52 },
                { "safari": false, "visible": true, "toolbarOut": true }
            ] }),
        );
        assert_eq!(got["chrome"][0]["focusPage"], true);
        assert_eq!(got["chrome"][0]["bar"], 52.0, "covered while the keys are handed back");
        assert_eq!(
            got["chrome"][1]["bar"], 52.0,
            "a sheet's box not read yet: the bar, never a backdrop that hides it"
        );
        assert_eq!(got["chrome"][1]["backdrop"], Value::Null);
        assert_eq!(got["chrome"][1]["lift"], true);
        assert_eq!(
            got["chrome"][2],
            json!({ "focusPage": false, "bar": null, "dialog": null, "find": null, "lift": false, "backdrop": null, "sheet": null, "sheetOver": false, "putBack": false, "triesReset": false })
        );
    }

    #[test]
    fn a_print_or_save_keys_run_through_the_door() {
        let mut core = HostCore::new();
        let begun = call(
            &mut core,
            json!({ "type": "sheetKeyBegin", "pane": { "x": 800, "y": 33, "width": 400, "height": 900 },
                    "window": { "x": 800, "y": 33, "width": 700, "height": 900 }, "tolerance": 1, "every": 0.02 }),
        );
        assert_eq!(begun["moveTo"], 650.0, "a cut pane's window centred on its pane");
        let run = begun["run"].clone();
        let next = |core: &mut HostCore, f: Value| {
            let mut v = json!({ "type": "sheetKeyNext", "run": run, "now": 0 });
            for (k, x) in f.as_object().unwrap() {
                v[k] = x.clone();
            }
            call(core, v)
        };
        assert_eq!(next(&mut core, json!({}))["step"], "freeze");
        assert_eq!(next(&mut core, json!({ "frozen": true })), json!({ "step": "move", "x": 650.0 }));
        assert_eq!(next(&mut core, json!({ "frozen": true, "moved": true }))["step"], "passKey");
        let f = json!({ "frozen": true, "moved": true, "passed": true });
        assert_eq!(next(&mut core, f.clone()), json!({ "step": "wait", "until": 1.0, "every": 0.02 }));
        let f = json!({ "frozen": true, "moved": true, "passed": true, "sheet": true });
        assert_eq!(next(&mut core, f)["step"], "wait", "its box waited for");
        let f = json!({ "frozen": true, "moved": true, "passed": true, "sheet": true, "hole": true });
        assert_eq!(next(&mut core, f)["step"], "cover");
        let f = json!({ "frozen": true, "moved": true, "passed": true, "sheet": true, "hole": true, "covered": true, "drawn": true });
        assert_eq!(next(&mut core, f)["step"], "unfreeze");
        let f = json!({ "frozen": true, "moved": true, "passed": true, "sheet": true, "hole": true, "covered": true, "drawn": true, "unfrozen": true });
        assert_eq!(next(&mut core, f), json!({ "step": "done", "sheet": true, "moved": true }));
        assert_eq!(next(&mut core, json!({}))["error"], "no such run", "forgotten once done");
        // (Its pane or frame unread: not moved.)
        let begun = call(&mut core, json!({ "type": "sheetKeyBegin", "tolerance": 1, "every": 0.02 }));
        assert_eq!(begun["moveTo"], Value::Null);
    }

    #[test]
    fn classify_and_step_round_trip() {
        let mut core = HostCore::new();
        let got = call(
            &mut core,
            json!({
                "type": "classify",
                "windows": [
                    { "number": 5, "bounds": { "x": 260, "y": 41, "width": 1244, "height": 933 }, "place": "margin", "onScreen": true },
                    { "number": 6, "bounds": { "x": 0, "y": 0, "width": 80, "height": 20 }, "layer": 3 }
                ],
                "app": { "launchedByMargin": true, "hosted": [5] },
                "placement": { "page": { "x": 260, "y": 41, "width": 1244, "height": 933 }, "area": { "x": 0, "y": 33, "width": 1512, "height": 949 } }
            }),
        );
        assert_eq!(got["verdicts"]["5"]["kind"], "main");
        assert_eq!(got["verdicts"]["6"]["kind"], "transient");
        let got = call(
            &mut core,
            json!({ "type": "step", "desired": "shown", "situation": { "phase": "shown", "member": true, "window": 5, "place": "nowhere" } }),
        );
        assert_eq!(got["corrections"], json!([{ "type": "putBack" }]));
    }

    #[test]
    fn the_guard_and_the_causes_through_calls() {
        let mut core = HostCore::new();
        let h = "app:com.apple.weather";
        for (i, want) in ["go", "go", "stop"].iter().enumerate() {
            let v = call(
                &mut core,
                json!({ "type": "react", "now": i as f64 * 0.3, "host": h, "key": "tiles laid out again" }),
            );
            assert_eq!(v["verdict"], *want, "{v}");
        }
        call(
            &mut core,
            json!({ "type": "note", "now": 5.0, "event": { "type": "closed", "host": h, "window": 9, "kind": "helper" } }),
        );
        let c = call(&mut core, json!({ "type": "explain", "now": 5.02, "change": "tilesRelaidOut" }));
        assert_eq!(c["host"], h);
        assert_eq!(c["kind"], "helper");
    }

    #[test]
    fn routes_through_calls() {
        let mut core = HostCore::new();
        let all = json!(["tiles", "members", "window"]);
        let r = call(&mut core, json!({ "type": "route", "bundle": "b", "version": "1", "available": all }));
        assert_eq!(r["route"], "tiles");
        let r = call(
            &mut core,
            json!({ "type": "stepDown", "now": 1.0, "bundle": "b", "version": "1", "from": "tiles", "available": all, "why": "loop" }),
        );
        assert_eq!(r["route"], "members");
        let saved = call(&mut core, json!({ "type": "saveRoutes" }));
        let mut fresh = HostCore::new();
        call(&mut fresh, json!({ "type": "loadRoutes", "routes": saved["routes"] }));
        let r = call(&mut fresh, json!({ "type": "route", "bundle": "b", "version": "1", "available": all }));
        assert_eq!(r["route"], "members");
        assert_eq!(r["held"]["why"], "loop");
        // Loaded by a build of Margin: the hold names it, and another build's load tries the best route again.
        let mut built = HostCore::new();
        call(&mut built, json!({ "type": "loadRoutes", "routes": {"held": {}}, "margin": "m1" }));
        call(
            &mut built,
            json!({ "type": "stepDown", "now": 1.0, "bundle": "b", "version": "1", "from": "tiles", "available": all, "why": "loop" }),
        );
        let saved = call(&mut built, json!({ "type": "saveRoutes" }));
        assert_eq!(saved["routes"]["held"]["b"]["margin"], "m1");
        let mut same = HostCore::new();
        call(&mut same, json!({ "type": "loadRoutes", "routes": saved["routes"], "margin": "m1" }));
        assert_eq!(
            call(&mut same, json!({ "type": "route", "bundle": "b", "version": "1", "available": all }))["route"],
            "members"
        );
        let mut next = HostCore::new();
        call(&mut next, json!({ "type": "loadRoutes", "routes": saved["routes"], "margin": "m2" }));
        assert_eq!(
            call(&mut next, json!({ "type": "route", "bundle": "b", "version": "1", "available": all }))["route"],
            "tiles"
        );
    }

    #[test]
    fn minimums_through_calls() {
        // minimums.json as an existing user has it (the Mac's JSONEncoder: whole numbers without a point).
        let today: Value = serde_json::from_str(
            r#"{"com.apple.Notes":{"version":"4.12 (2700)","width":700,"height":400},"com.apple.Safari":{"version":"26.2 (21623.1.14.11.9)","width":500,"height":289}}"#,
        )
        .unwrap();
        let mut core = HostCore::new();
        assert_eq!(call(&mut core, json!({ "type": "loadMinimums", "minimums": today }))["loaded"], 2);
        assert_eq!(
            call(&mut core, json!({ "type": "minimumApps" }))["apps"],
            json!(["com.apple.Notes", "com.apple.Safari"])
        );
        let saved = call(&mut core, json!({ "type": "saveMinimums" }));
        assert_eq!(
            saved["minimums"]["com.apple.Notes"],
            json!({ "version": "4.12 (2700)", "width": 700.0, "height": 400.0 })
        );
        let mut fresh = HostCore::new();
        call(&mut fresh, json!({ "type": "loadMinimums", "minimums": saved["minimums"] }));
        assert_eq!(fresh.model.minimums, core.model.minimums, "written and read back: the same");
        // Not the file's shape: nothing taken, nothing lost.
        assert_eq!(call(&mut fresh, json!({ "type": "loadMinimums", "minimums": [1] }))["loaded"], Value::Null);
        assert_eq!(fresh.model.minimums, core.model.minimums);
    }

    #[test]
    fn docked_apps_through_the_api() {
        let mut core = HostCore::new();
        let facts = json!({"app": true, "launchedByMargin": true, "dockless": true, "canFullScreen": false, "resizable": true, "zoomable": true, "minimized": false});
        let give = |core: &mut HostCore, v: &str| {
            call(core, json!({ "type": "giveDockIcon", "bundle": "com.apple.Music", "version": v, "facts": facts }))["give"].clone()
        };
        assert_eq!(give(&mut core, "1.6"), json!(true));
        assert_eq!(
            call(&mut core, json!({ "type": "startsDocked", "bundle": "com.apple.Music", "version": "1.6" }))["docked"],
            json!(false)
        );
        assert_eq!(
            call(
                &mut core,
                json!({ "type": "dockedResult", "bundle": "com.apple.Music", "version": "1.6", "needs": true })
            )["remembered"],
            json!(true)
        );
        assert_eq!(
            call(&mut core, json!({ "type": "startsDocked", "bundle": "com.apple.Music", "version": "1.6" }))["docked"],
            json!(true)
        );
        assert_eq!(
            call(&mut core, json!({ "type": "startsDocked", "bundle": "com.apple.Music" }))["docked"],
            json!(false),
            "version unread"
        );
        assert_eq!(
            call(&mut core, json!({ "type": "startsDocked", "bundle": "com.apple.Notes", "hideFromDock": false }))["docked"],
            json!(true),
            "apps not hidden: every one"
        );
        let saved = call(&mut core, json!({ "type": "saveDocked" }));
        let mut fresh = HostCore::new();
        assert_eq!(call(&mut fresh, json!({ "type": "loadDocked", "docked": saved["docked"] }))["loaded"], json!(1));
        assert_eq!(
            call(&mut fresh, json!({ "type": "startsDocked", "bundle": "com.apple.Music", "version": "1.6" }))["docked"],
            json!(true)
        );
        assert_eq!(call(&mut fresh, json!({ "type": "loadDocked", "docked": [1] }))["loaded"], Value::Null);
        // Given it and still unable: never again for that version.
        call(
            &mut core,
            json!({ "type": "dockedResult", "bundle": "com.apple.Music", "version": "1.6", "needs": false }),
        );
        assert_eq!(give(&mut core, "1.6"), json!(false));
        let known = |core: &mut HostCore, v: &str| {
            call(core, json!({ "type": "startsDocked", "bundle": "com.apple.Music", "version": v }))["known"].clone()
        };
        assert_eq!(known(&mut core, "1.6"), json!(false), "its docked trial failed: known not to need it");
        assert_eq!(known(&mut core, "1.7"), Value::Null, "another version: nothing known");
        assert_eq!(
            call(&mut fresh, json!({ "type": "startsDocked", "bundle": "com.apple.Music", "version": "1.6" }))["known"],
            json!(true)
        );
    }

    #[test]
    fn choose_through_a_call() {
        let mut core = HostCore::new();
        let w = |n: i64, on: bool, order: usize| json!({ "number": n, "pid": 7, "bounds": { "x": 0, "y": 0, "width": 1292, "height": 888 }, "onScreen": on, "order": order });
        let got = call(
            &mut core,
            json!({ "type": "choose", "server": [w(10, false, 0), w(13, true, 1)], "pid": 7, "main": 10, "focused": null, "serverAllowed": true }),
        );
        assert_eq!(got["choice"]["number"], 13);
        assert_eq!(got["choice"]["rule"], "onScreen");
    }

    #[test]
    fn constants_and_candidates() {
        let mut core = HostCore::new();
        let c = call(&mut core, json!({ "type": "constants" }));
        assert_eq!(c["budgets"]["size its tile"], 3);
        assert_eq!(c["budgets"]["leftover"], 2);
        assert_eq!(c["budgets"]["bring forward"], 1);
        assert_eq!(c["budgets"]["window mode"], 2);
        assert_eq!(c["goneGrace"], 1.0);
        let w = |n: i64, pid: u32, width: f64| json!({ "number": n, "pid": pid, "bounds": { "x": 0, "y": 0, "width": width, "height": 500 }, "order": n });
        let got = call(
            &mut core,
            json!({ "type": "candidates", "server": [w(3, 7, 800.0), w(1, 7, 800.0), w(2, 8, 800.0), w(4, 7, 50.0)], "pid": 7, "excluded": [3] }),
        );
        assert_eq!(got["candidates"], json!([1]));
        // FaceTime's closed windows (ordered out in their Desktop, its app not hidden): never candidates. Ordered out in
        // no Space (the Phone's window until it's activated, a spare): kept, as a hidden app's.
        let got = call(
            &mut core,
            json!({ "type": "candidates", "server": [w(1, 7, 800.0), w(5, 7, 800.0), w(6, 7, 800.0), w(8, 7, 800.0)], "pid": 7,
                    "orderedOut": [5, 6, 8], "inSpace": [1, 5, 6], "hidden": false }),
        );
        assert_eq!(got["candidates"], json!([1, 8]));
        let got = call(
            &mut core,
            json!({ "type": "candidates", "server": [w(5, 7, 800.0), w(6, 7, 800.0)], "pid": 7, "orderedOut": [5, 6], "inSpace": [5, 6], "hidden": true }),
        );
        assert_eq!(got["candidates"], json!([5, 6]));
    }

    #[test]
    fn next_poll_through_a_call() {
        let mut core = HostCore::new();
        let r = call(&mut core, json!({ "type": "nextPoll", "facts": { "hosting": true, "activeFor": 0.3 } }));
        assert_eq!(r["after"], 0.1);
        let r = call(&mut core, json!({ "type": "nextPoll", "facts": {} }));
        assert!(r["after"].is_null());
    }

    #[test]
    fn the_loop_in_parts_through_calls() {
        let mut core = HostCore::new();
        let situation = json!({ "phase": "shown", "member": true, "window": 1, "place": "margin", "onScreen": true,
                                "launchedByMargin": true, "tile": true, "tileStale": true });
        let decide = |core: &mut HostCore, now: f64| {
            call(
                core,
                json!({ "type": "decide", "now": now, "host": "app:w", "situation": situation, "desired": "shown" }),
            )
        };
        assert_eq!(decide(&mut core, 0.0)["correction"], json!({ "type": "sizeTile" }));
        let admit = |core: &mut HostCore, now: f64, guarded: bool| {
            call(
                core,
                json!({ "type": "admit", "now": now, "host": "app:w", "correction": { "type": "sizeTile" }, "guarded": guarded,
                               "identity": { "bundle": "com.apple.weather", "version": "4.1", "from": "tiles", "available": ["tiles", "members", "window"] } }),
            )
        };
        assert_eq!(admit(&mut core, 0.0, true), json!({ "type": "go", "tried": 1 }));
        assert_eq!(admit(&mut core, 0.3, true), json!({ "type": "go", "tried": 2 }));
        let stop = admit(&mut core, 0.6, true);
        assert_eq!(
            (stop["type"].clone(), stop["from"].clone(), stop["to"].clone()),
            (json!("stopped"), json!("tiles"), json!("members")),
            "{stop}"
        );
        assert!(stop["why"].as_str().is_some_and(|w| w.contains("3 times")), "{stop}");
        // Its budget (3 a show) spent: the old way's placing again next; then a show: its budgets anew.
        assert_eq!(admit(&mut core, 0.9, false)["tried"], 3);
        assert_eq!(decide(&mut core, 1.0)["correction"], json!({ "type": "placeAgain" }));
        call(&mut core, json!({ "type": "resetTries", "host": "app:w" }));
        assert_eq!(decide(&mut core, 1.1)["correction"], json!({ "type": "sizeTile" }));
        assert_eq!(
            call(&mut core, json!({ "type": "record", "now": 2.0, "host": "app:w", "key": "bring forward activate" }))
                ["tried"],
            1
        );
        assert_eq!(
            call(&mut core, json!({ "type": "tried", "now": 2.5, "host": "app:w", "key": "bring forward activate" }))["tried"],
            1
        );
        assert_eq!(
            call(&mut core, json!({ "type": "tried", "now": 40.0, "host": "app:w", "key": "bring forward activate" }))
                ["tried"],
            0
        );
        call(&mut core, json!({ "type": "forget", "host": "app:w" }));
        assert_eq!(
            call(
                &mut core,
                json!({ "type": "decide", "now": 41.0, "host": "app:w", "situation": { "phase": "parked" }, "desired": "parked" })
            )["correction"],
            Value::Null
        );
    }

    #[test]
    fn bad_input_is_an_error_never_a_panic() {
        let mut core = HostCore::new();
        for bad in ["", "{", "null", r#"{"type":"nope"}"#, r#"{"type":"step"}"#, r#"{"type":"react","now":"x"}"#] {
            let v: Value = serde_json::from_str(&core.call(bad)).unwrap();
            assert!(v["error"].is_string(), "{bad}: {v}");
        }
    }
}
