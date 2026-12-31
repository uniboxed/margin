//! The session (docs/CORE-REFACTOR.md step 3; HostedSession.swift, HostedPeek.swift): the library's items shown in
//! Margin's windows, its flows as Rust `async fn`s, the same on every OS. One object per app, sans IO:
//!
//! - **Ports** (synchronous, answered during the call): what the session reads of the engine, Margin's windows, the
//!   copies' links and the OS, and the clock ([`Ports`]). The Mac's are C callbacks into Swift (margin-ffi
//!   session.rs); Windows implements them in Rust over its adapter.
//! - **Commands** (asynchronous): what a flow awaits, handed out in the answer's `start` and answered by id
//!   ([`Session::answer`]): a copy's request, a Swift job's turn, an engine's operation.
//! - **The library**'s values read straight from its set ([`LibraryView`]: one item by id, never a collection built),
//!   and its edits made by a direct call ([`LibraryEdit`]: the core's library object, step 4 part 7), whose requests
//!   reach the session inside the call (the session is the library's sink, [`Session::sink`]).
//! - **Inputs** ([`Session::input`]): what happens outside (a request, a window's event, an option changed), and the
//!   Swift facade's reads and writes of the state still shared with Swift flows.
//! - **Time**: the caller's clock through its port; sleeps are deadlines, the earliest in every answer, the caller's
//!   one timer ticks ([`Session::tick`]).
//! - **Log lines** are built here word for word, the last 200 kept (`done`, which the tests read).
//!
//! Re-entrant like the Swift class: every entry takes `&self`, the state is in `Cell`/`RefCell`, no borrow is held
//! across a port call or an await (computed, dropped, then called out), and a call made while the session is
//! already in one (a port's callback calling back in) only changes state and queues tasks: the outer call runs them.
//!
//! Its pure rules (step 3's commit 1), one module each by the part of the design they belong to: a split's room and a
//! drag's line (`layout`), the preview card's rect and a web address (`card`), a web item's profile (`choice`), the
//! item a window showed last and its loader's app (`start`), an item's target (`target`), a search's address (`ui`),
//! the copies' pushes for the page (`push`).

#![deny(clippy::await_holding_refcell_ref)]

pub mod app_keys;
pub mod app_settings;
mod archive;
pub mod bring;
pub mod browser_setup;
mod came_back;
pub mod card;
pub mod choice;
mod copy_set;
mod desks;
pub mod elsewhere;
pub mod engine_op;
pub mod events;
mod exec;
mod failed;
pub mod first_run;
pub mod host_id;
mod hosting;
mod items;
pub mod layout;
mod layouts;
pub mod links;
mod loading;
mod minimized;
mod navigate;
pub mod outside;
mod page_area;
mod page_closed;
mod page_settings;
pub mod pip;
mod presses;
pub mod private;
pub mod private_window;
pub mod push;
pub mod quick;
pub mod quiet_loader;
pub mod quit;
mod relearn;
mod requests;
pub mod restored;
pub mod route;
pub mod screen;
pub mod sign_in;
pub mod start;
pub mod state;
pub mod suggest;
mod tab_opened;
pub mod target;
#[cfg(test)]
mod tests;
pub mod ui;
pub(crate) mod unicode;
mod visits;
mod websites;
pub mod window_source;
mod window_space;

use std::cell::{Cell, RefCell};
use std::collections::{BTreeSet, VecDeque};
use std::future::Future;
use std::pin::Pin;
use std::rc::{Rc, Weak};
use std::task::Poll;

use serde_json::{Map, Value, json};

use crate::browsers;
use crate::geometry::Rect;
use crate::host::layout::{Placement, Size};
use crate::hosted_browser::Role;
use crate::json::{self, Object};
use crate::page::Pace;
use engine_op::EngineOp;
use exec::Exec;
pub use hosting::HostTarget;
pub use items::Split;
pub use page_area::{Frame, PageRect};
pub use requests::{By, Request};
pub use start::{STARTUP_LABEL, STARTUP_NO_LINK, STARTUP_SLOW, StartScreen, Startup};
pub use state::{Card, Extra, Field, Layout, OpenItem, Row, State};
pub use target::Target;
pub use ui::LiveRow;

/// A split as a page lays it out: its id, and each pane's item and box on the screen, in the split's order.
pub type PaneLayout = (String, Vec<(String, Rect)>);

/// The log lines kept (HostedSession `done`).
pub const DONE_KEPT: usize = 200;

/// What the session reads synchronously, answered during the call (HostedSession's protocols' synchronous members:
/// HostedEngine's reads, HostedWindow, HostedLinks' reads, the OS's). Called with no borrow of the session held: an
/// implementation may call back into it.
pub trait Ports {
    /// The monotonic clock, seconds (`ProcessInfo.systemUptime`; a test's own).
    fn now(&self) -> f64;
    /// A Margin window by its id, or (None) the one in front: its id; None: there's none.
    fn window(&self, id: Option<i64>) -> Option<i64>;
    /// Every Margin window's id.
    fn window_ids(&self) -> Vec<i64>;
    /// Which of Margin's Desktops a window is on (macOS: each has one of its own; anywhere else they're all on the one).
    fn desk(&self, _window: i64) -> i64 {
        0
    }
    /// Whether a hosted window can be shown in that Margin window without another one's, on another Desktop, losing its own:
    /// it's on that Desktop, or can be brought there (an app's windows go there together).
    fn comes_along(&self, _host: &str, _window: i64) -> bool {
        true
    }
    /// The engine's host shown in Margin's Space (`HostedEngine.shown`).
    fn engine_shown(&self) -> Option<String>;
    /// Whether the engine shows one (`HostedEngine.shown != nil`: the Safari waker's look, nothing allocated).
    fn engine_shows(&self) -> bool;
    /// Whether the engine hosts it (`HostedEngine.isHosted`).
    fn is_hosted(&self, host: &str) -> bool;
    /// The Safari copies linked now (`HostedLinks.safariProfiles`).
    fn safari_profiles(&self) -> Vec<String>;
    /// A browser's copies linked now (Safari's: `safari_profiles`; Chrome's and Edge's: none unless the platform
    /// hosts them).
    fn profiles(&self, browser: &str) -> Vec<String> {
        if browsers::tabbed(browser) { self.safari_profiles() } else { Vec::new() }
    }
    /// The one of them a page that names no profile opens in: the platform keeps which it was, so it's the same one each time
    /// (the Mac's `BrowserCopyKept`). None: none linked, or the one kept is waited for.
    fn first_profile(&self, browser: &str) -> Option<String> {
        self.profiles(browser).into_iter().min()
    }
    /// The epoch of a profile's link now (`HostedLinks.linkEpoch`), None: not linked.
    fn link_epoch(&self, profile: &str) -> Option<String>;
    /// How long a profile's copy has been slow (`Link::slow`: the age, in seconds, of its oldest request it hasn't
    /// acked: alive but not reading), None: not slow, or not linked. Feedback only: nothing is decided by it.
    fn link_slow(&self, profile: &str) -> Option<f64>;
    /// An installed app's name, the catalog's (`HostedSession.appName`).
    fn app_name(&self, bundle: &str) -> Option<String>;
    /// Whether an app runs at all (`HostedEngine.appRuns`), None: not known.
    fn app_runs(&self, bundle: &str) -> Option<bool>;
    /// The host would be shown today's one-host way (`HostedEngine.showsAlone`).
    fn shows_alone(&self, host: &str) -> bool;
    /// The windows an app opens to wake a profile no longer parked (`HostedEngine.stopHidingWoken`).
    fn stop_hiding_woken(&self, bundle: &str);
    /// A profile's windows as its copy lists them (`HostedLinks.windowIds`).
    fn window_ids_of(&self, profile: &str) -> Vec<i64>;
    /// The wall clock, seconds since 1970 (a request's `notAfter`).
    fn wall(&self) -> f64;
    /// A Margin window told an item is being shown and not ready yet (`HostedWindow.setShowing`; None: it is), and how
    /// long that's expected to take (`pace`: its page's grace, page/mod.rs). The window as the flow had it: one closed
    /// since is still told (Swift's flows held the window).
    fn set_showing(&self, window: i64, label: Option<&str>, app: Option<&str>, pace: Pace);
    /// The browser's copy asked to show a Margin window's item is slow, or no longer (`HostedWindow.setCopySlow`: its
    /// loader says so; the window forgets it with the item). Feedback only.
    fn set_copy_slow(&self, window: i64, on: bool);
    /// One of Margin's own pages in a Margin window's page area, None: the launcher (`HostedWindow.setMarginPage`).
    fn set_margin_page(&self, window: i64, page: Option<&str>);
    /// A message for a Margin window's page (`HostedWindow.push`).
    fn push(&self, window: i64, json: &str);
    /// The page card's loader (`HostedWindow.setLoading`: the label and the app's icon; None: none), a split's pane's
    /// own (`setPaneLoading`: its item, label and icon; None: none), the items loading by the UI's numbers
    /// (`setLoadingTabs`).
    fn set_loading(&self, window: i64, label: Option<&str>, app: Option<&str>);
    fn set_pane_loading(&self, window: i64, item: Option<&str>, label: Option<&str>, app: Option<&str>);
    fn set_loading_tabs(&self, window: i64, numbers: &[i64]);
    /// What the windows draw changed (HostedSession `onChange`).
    fn changed(&self);
    /// A Margin window's card for its item hosted in another window (`HostedWindow.setElsewhere`; None: no card).
    fn set_elsewhere(&self, window: i64, label: Option<&str>, app: Option<&str>, picture: Option<&str>);
    /// A Margin window's card for its item whose app has only minimized windows (`HostedWindow.setMinimized`; None: no
    /// card), and whether its window can be brought back (its click shown).
    fn set_minimized(&self, window: i64, label: Option<&str>, app: Option<&str>, restorable: bool);
    /// A Margin window's card for its item whose app is open outside Margin (`HostedWindow.setOutside`; None: no card),
    /// with what opens it here; `why`: what its quit, asked of it, is waiting for. (An OS whose engine never asks first
    /// draws none.)
    fn set_outside(&self, _window: i64, _label: Option<&str>, _app: Option<&str>, _why: Option<&str>) {}
    /// A Margin window's card for its item that couldn't be shown (`HostedWindow.setFailed`; None: no card), and why
    /// (failed.rs `why`; None: no reason to tell).
    fn set_failed(&self, window: i64, label: Option<&str>, app: Option<&str>, why: Option<&str>);
    /// A Margin window left for another one, that one's item in its place by now (elsewhere.rs `arrived`): it hosts
    /// nothing and has its card (None: its launcher). (The Mac's, whole under the other one, doesn't tell its page: none
    /// of it is seen, and in use again it's there as it was.)
    fn leave_window(&self, window: i64, label: Option<&str>, app: Option<&str>) {
        self.set_elsewhere(window, label, app, None);
        self.set_hosted(window, None);
        self.set_showing(window, None, None, Pace::Usual);
        self.window_set_hosting(window, false);
    }
    /// What the start screen says is wrong now (`HostedWindow.setStartupStuck`; None: nothing).
    fn set_startup_stuck(&self, window: i64, why: Option<&str>);
    /// None of the engine's windows under a Margin window (`cover(nil)`); its page area measured while hosting and at
    /// its launcher (`hostedPlacement`, `idlePlacement` there or not: nothing kept for them).
    fn clear_cover(&self, window: i64);
    fn has_hosted_placement(&self, window: i64) -> bool;
    fn has_idle_placement(&self, window: i64) -> bool;
    /// The engine can make a window ready with nothing seen (`preparesOutOfSight`).
    fn prepares_out_of_sight(&self) -> bool;
    /// Margin the active app (`marginActive`), and made so again (`activateMargin`).
    fn margin_active(&self) -> bool;
    fn activate_margin(&self);
    /// Margin's `window` brought in front, Margin the front app (the person's own open of an app it hosts: outside.rs
    /// `bring_forward`); a platform with no way to front one window: Margin made active.
    fn front_window(&self, _window: i64) {
        self.activate_margin();
    }
    /// The Safari waker's: a profile woken through Safari's menu (`wokenByMenu[p] != nil`), and one its menu has no
    /// item for (`unopenable`).
    fn woken_by_menu(&self, profile: &str) -> bool;
    fn unopenable(&self, profile: &str) -> bool;
    /// The running Safari Margin hosts (HostEngine `safariRun`: its process, whether it has Margin's hosting arguments,
    /// whether Margin hosts any window of it now); None: none runs. Read once a Safari show (outside.rs).
    fn safari_run(&self) -> Option<outside::SafariRun>;
    /// A line for the app's log (Diagnostics), said at once.
    fn log(&self, warn: bool, text: &str);
    /// The profile's settings as Margin's windows draw them (`DataSetWindowSource.drawnSettings`: each theme's own under
    /// `themes`, what was changed in the UI over them), null: none: a search's engine, the favorites' scope. Rare (a UI
    /// request's), JSON.
    fn settings(&self) -> Value;
    /// Where a Margin window's page draws the preview card's page (the theme's `<m-preview-page>`,
    /// `HostedWindow.cardRect`), None: none drawn. The window as the flow had it.
    fn card_rect(&self, window: i64) -> Option<Rect>;
    /// A Margin window's page area while it hosts (`HostedWindow.hostedPlacement`'s page), None: not measured.
    fn hosted_page(&self, window: i64) -> Option<Rect>;
    /// Whether the OS's IDNA (UTS #46) makes a valid ASCII name of a host with letters outside ASCII (the Mac:
    /// Foundation's `URL(string:)`), and a web address's host as the OS's URL says it (its ASCII name: asked only for
    /// such a host).
    fn idna(&self, host: &str) -> bool;
    fn url_host(&self, url: &str) -> Option<String>;
    /// The screen held from a pick until its show is over (screen.rs; the engine's freeze, HostEngine `holdPick`): its
    /// token for `releaseScreen`; None: not held (no freeze to take here).
    fn hold_screen(&self, _window: i64) -> Option<i64> {
        None
    }
    /// The one window of a Safari copy's at the place of a window the engine hosts (`host`: its id), by the copy's own
    /// list of its windows and their bounds and the window server's bounds of the hosted one, within a point, no other
    /// hosted window there too (HostEngine `copyWindowByPlace`): asked only when the copy's background started again and
    /// that window's id was found neither by its pages nor by elimination (relearn.rs). None: none, or more than one, or
    /// not read (a platform that keeps no such list).
    fn safari_window_at(&self, _profile: &str, _host: &str) -> Option<i64> {
        None
    }
    /// A picture of a host's window as it shows now, taken by the OS itself (a JPEG or PNG data address), within
    /// `wait` seconds: asked first for an item's card in another Margin window (elsewhere.rs `page_picture`), the
    /// copy's `hostPicture` asked when it gives none. Windows takes one of any hosted window from its own surface; the
    /// Mac none (an app's window would need Screen Recording): None.
    fn host_picture(&self, _host: &str, _wait: f64) -> Option<String> {
        None
    }

    // ---- commit 6's (layouts and splits, the page area moving) ----

    /// A Margin window's facts as the flow reads them (the window as the flow had it): the window server's number,
    /// whether it's in full screen, its full-screen state and why it has no page area (for the log), its page's last
    /// layout's mode.
    fn window_number(&self, window: i64) -> i64;
    fn window_full_screen(&self, window: i64) -> bool;
    fn window_full_screen_state(&self, window: i64) -> String;
    fn window_why_not(&self, window: i64) -> String;
    fn window_layout_mode(&self, window: i64) -> Option<String>;
    /// Where the hosted window goes while hosting (`hostedPlacement`), None until measured; and the caller's token for
    /// it (-1: none), passed back with it to the engine's operations so the caller hands them its own value.
    fn hosted_placement(&self, window: i64) -> Option<(Placement, i64)>;
    /// A split as its page lays it out now (`paneLayout`): its id and each pane's item and box on the screen, in the
    /// split's order; None: none.
    fn pane_layout(&self, window: i64) -> Option<PaneLayout>;
    /// Its page asked to measure again; into full screen; hosting or not; the hosted window shown in it (None: none);
    /// every app's known minimum and a split's panes' (by the page's names: `web`, a bundle id, an item); the hosted
    /// window following a drag; the hosted window placed again (its bounds read again).
    fn remeasure(&self, window: i64);
    fn to_full_screen(&self, window: i64);
    fn window_set_hosting(&self, window: i64, on: bool);
    fn set_hosted(&self, window: i64, number: Option<i64>);
    fn set_app_minimums(&self, window: i64, minimums: &[(String, Size)]);
    fn set_pane_minimums(&self, window: i64, minimums: &[(String, Size)]);
    /// A split's panes' floors (docs/PEEK-SPLIT.md §4c: a window-mode window's own size, which its pane is never laid
    /// out below), by item, told with the minimums; none: `[]`. None on a platform whose splits don't host window mode.
    fn set_pane_floors(&self, _window: i64, _floors: &[(String, Size)]) {}
    /// A split's panes kept in it whose window didn't open (`HostedWindow.setPanesUnopened`), each with why (failed.rs
    /// `why`): their boxes say so, with what helps; none: `[]`.
    fn set_panes_unopened(&self, window: i64, items: &[(String, &str)]);
    /// Whether they do say so here (Windows' don't yet): a split with such panes counts as laid out then (screen.rs
    /// `same_panes`), else it's laid out again as it's picked, each of its panes under its loader.
    fn draws_unopened(&self) -> bool {
        true
    }
    /// A split's panes covered by their own loaders while its windows come (`HostedWindow.setPanesCover`, its page core's
    /// page/cover.rs: each pane's item, loader's words, icon's app, and whether it's held until the cover ends); none:
    /// over.
    fn set_panes_cover(&self, window: i64, panes: &[crate::page::cover::CoverPane]);
    /// Whether Margin's windows here draw a split's panes and their own loaders (the Mac's; not Windows' yet, whose
    /// splits aren't hosted): a split picked with a window to open covers its panes (screen.rs `PickHold::Panes`), else
    /// the page area's one loader as for one item.
    fn draws_panes(&self) -> bool {
        true
    }
    /// The band its page draws above a Chrome or Edge pane stacked below another (page points: their windows' top band,
    /// lying under Margin's window in the gap, the page's `hostBand`); None: none measured (the Mac's:
    /// `Options::item_band`).
    fn pane_band(&self, _window: i64) -> Option<f64> {
        None
    }
    fn follows_page(&self, window: i64, on: bool);
    fn hosted_moved(&self, window: i64);
    /// The engine's: a Margin window's full-screen Space, every app's windows' known minimum (by bundle id), a host's
    /// window's minimum, a drag begun (true: the one shown follows it live) or over, the one shown fills the page area
    /// (a tile), how many visible hosts follow a drag of all visible.
    fn full_screen_space(&self, number: i64) -> Option<u64>;
    fn known_app_minimums(&self) -> Vec<(String, Size)>;
    fn minimum(&self, host: &str) -> Option<Size>;
    /// A host's window's floor in a split's pane (the engine's `floor`: window mode only); None: none.
    fn floor(&self, _host: &str) -> Option<Size> {
        None
    }
    fn dragging(&self, on: bool) -> bool;
    fn shown_fills_page(&self) -> bool;
    fn live_followers(&self) -> (i64, i64);
    /// A frame of a drag the one shown follows (`HostedEngine.follow`): the page area, and the other visible hosts'
    /// rects in it (none: the one shown alone, `follow(placement)`). Per frame: typed, nothing allocated.
    fn follow(&self, placement: &Placement, rects: &[(&str, Rect)]);
}

/// The library's values as its set has them now (the core's library object's reads of its `LibraryStore`).
pub trait LibraryView {
    /// A live item of a collection by its id (`liveValues(collection)[id]`); None: none, or deleted.
    fn item(&self, collection: &str, id: &str) -> Option<Value>;
    /// A collection's live values (`liveValues(collection)`): for the reads that look through one (the splits, the
    /// spaces, a space's items), never per frame.
    fn collection(&self, collection: &str) -> Map<String, Value>;
}

/// The library's edits (`Library::perform`, step 4 part 7): an action run now, its requests given to the session (its
/// sink) inside the call, re-entrantly, after its observers ran (Margin's windows drawing again), before it returns, as
/// Library.swift's delegate had them; then the flow that made it goes on.
pub trait LibraryEdit: LibraryView {
    fn perform(&self, action: &str, payload: &Object) -> Performed;
}

/// What a flow awaits, handed out by id.
#[derive(Clone, Debug, PartialEq)]
pub enum Command {
    /// A request of a profile's copy (`HostedLinks.request`): answered `{ result }` or `{ error }`, in the Swift's
    /// words ("not linked", the scrubbed refusal, the thrown error).
    Ask { profile: String, kind: String, payload: Object },
    /// A Swift job of the session's queue (HostedSession `enqueue`'s body), its turn come: answered when it's over.
    Run { job: u64 },
    /// An engine operation (engine_op.rs): answered when it's over.
    Engine { op: EngineOp, args: Object },
    /// The Safari waker's (Safari's own window mechanics, the Mac's): `ensureLinked` `{ profile }` → `{ linked }`
    /// (woken through Safari's menu if it has no window, `margin_session_link_wanted` read at each look),
    /// `closeWoken` `{ profile, except, why }`. (The launch's preparation's `ensureLinked` says `prepare`: its look
    /// is `margin_session_prepare_wanted`.) Chrome's and Edge's, where a platform hosts them: `ensureLinked`
    /// `{ profile, browser }` → `{ linked, why? }` (the browser started in that profile's folder: host/browser_start.rs;
    /// not linked, `why` `"profile"`, `"start"` or `"outside"`, the person's own browser running: hosting.rs
    /// `browser_copy`).
    Waker { op: String, args: Object },
    /// An `Ask` given up (its pick overtaken): `id` is that ask's command id. Carried out like it (`HostedLinks.cancel`:
    /// the link's `cancel`, the copy told), answered at once; the ask's own answer, if it still comes, is let go.
    Cancel { profile: String, id: u64 },
    /// The answer to a Swift caller (an engine's ask, a Swift flow's call of one of these): its continuation resumed,
    /// and the run goes on once that caller had its turn (the next main-actor turn).
    Reply { to: u64, value: Value },
    /// A Swift callback given with an input (a closing window's `done`), called now: answered at once.
    Done { then: u64 },
}

impl Command {
    pub fn to_json(&self, id: u64) -> Value {
        match self {
            Command::Ask { profile, kind, payload } => {
                json!({ "op": "ask", "id": id, "profile": profile, "kind": kind, "payload": payload })
            }
            Command::Cancel { profile, id: ask } => json!({ "op": "cancel", "id": id, "profile": profile, "ask": ask }),
            Command::Run { job } => json!({ "op": "run", "id": id, "job": job }),
            Command::Engine { op, args } => json!({ "op": "engine", "id": id, "name": op.name(), "args": args }),
            Command::Waker { op, args } => json!({ "op": "waker", "id": id, "name": op, "args": args }),
            Command::Reply { to, value } => json!({ "op": "reply", "id": id, "to": to, "value": value }),
            Command::Done { then } => json!({ "op": "done", "id": id, "then": then }),
        }
    }
}

/// A copy's answer to an `Ask`.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Asked {
    pub result: Option<Object>,
    pub error: Option<String>,
}

impl Asked {
    pub fn read(v: &Value) -> Asked {
        Asked {
            result: v.get("result").and_then(Value::as_object).cloned(),
            error: v.get("error").and_then(Value::as_str).map(str::to_string),
        }
    }
}

/// How a request raced against its pick being overtaken ended (`Core::ask_until`).
#[derive(Clone, Debug, PartialEq)]
pub(crate) enum Until {
    /// The copy's answer.
    Answered(Asked),
    /// Overtaken first: the request cancelled, its answer let go (`asked`: false, overtaken already: never asked).
    Overtaken { asked: bool },
    /// Its `limit` came first (Margin's quit: `quitWait` after it began): cancelled, its answer let go.
    Limit,
}

/// What woke an `ask_until`.
enum Woke {
    Answer(Value),
    Changed,
    Look,
    Limit,
}

/// A library edit's outcome (`LibraryOutcome`: its `ok`, its `result`, its `error`: a refusal's words).
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Performed {
    pub ok: bool,
    pub result: Value,
    pub error: Option<String>,
}

/// A line for the app's log (Diagnostics).
#[derive(Clone, Debug, PartialEq)]
pub struct Line {
    pub warn: bool,
    pub text: String,
}

/// A call's answer: the commands its run handed out (start each at once, in order, then `tick`), whether tasks are
/// ready to run (an input's: `tick` once the caller's code that made them is over, as a main-actor `Task` starts after
/// the code that made it), the earliest deadline, the warnings since the last answer (a bad input's: the notes go out
/// through the `log` port as they're made), and a read's reply or a bad input's error.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct Out {
    pub start: Vec<(u64, Command)>,
    pub ready: bool,
    pub deadline: Option<f64>,
    pub log: Vec<Line>,
    pub reply: Option<Value>,
    pub error: Option<String>,
}

impl Out {
    pub fn to_json(&self) -> Value {
        let mut o = Map::new();
        if !self.start.is_empty() {
            o.insert("start".into(), Value::Array(self.start.iter().map(|(id, c)| c.to_json(*id)).collect()));
        }
        if self.ready {
            o.insert("ready".into(), true.into());
        }
        o.insert("deadline".into(), self.deadline.and_then(crate::protocol::number).unwrap_or(Value::Null));
        if !self.log.is_empty() {
            let log = self.log.iter().map(|l| json!({ "warn": l.warn, "text": l.text })).collect();
            o.insert("log".into(), Value::Array(log));
        }
        if let Some(r) = &self.reply {
            o.insert("reply".into(), r.clone());
        }
        if let Some(e) = &self.error {
            o.insert("error".into(), e.as_str().into());
        }
        Value::Object(o)
    }
}

/// The options the session's flows read (HostedSession `Options`, the Swift struct: sent whole on each change).
#[derive(Clone, Debug, PartialEq)]
pub struct Options {
    /// A wait's step (`every`).
    pub every: f64,
    /// A profile's copy still not linked: said this often.
    pub link_say_every: f64,
    /// A pick this soon after the next/previous-tab key in its window is a cycle's; an app not running yet is held
    /// this long before it's started.
    pub cycle_window: f64,
    pub cycle_hold: f64,
    /// A split's pane window of a profile in no Margin window's layout this long: closed by its copy
    /// (docs/PEEK-SPLIT.md §4, events.rs `sweep_pane_windows`).
    pub pane_idle: f64,
    /// Safari's bundle ids (an app picked that is one: a new web item).
    pub safari_bundles: Vec<String>,
    /// Margin's window into full screen; its page area measured; a placing again that left the window out of full
    /// screen: shown again once, this long after.
    pub full_screen_wait: f64,
    pub page_wait: f64,
    pub refit_retry_after: f64,
    /// A web item's picture for its card in the other window: asked before its window leaves, never waited for longer.
    pub picture_wait: f64,
    /// At launch: the item a window showed last shown again; the default browser made ready first, the start screen
    /// held this long before it says it's taking longer; a Margin window in full screen with its page area this soon.
    pub resumes_last: bool,
    pub prepares_browser: bool,
    pub startup_wait: f64,
    pub prepare_window_wait: f64,
    /// A copy slow this long (`Ports::link_slow`) while a show waits for it: its loader says so (`slow`). Paces the
    /// feedback only: nothing is decided by it.
    pub slow_say: f64,
    /// At Margin's quit, how long after it began a copy's request an engine operation waits for may go unanswered (the
    /// engine's own `quitWait`, sent with these: none until it is, no bound then).
    pub quit_wait: Option<f64>,
    /// At Margin's quit, how long a copy may leave such a request unread (not acked: `Ports::link_slow`) before it's
    /// taken for stalled and given up, and nothing more asked of it at this quit: its windows go with its Safari's
    /// exit (2026-12-10 21:06:23: a copy starved of time read nothing for ~4 s and the quit waited the whole 6 s).
    pub quit_unread: f64,
    /// Margin's windows host as they are, windowed or maximized (Windows: no full screen of the Mac's kind, the theme's
    /// own window buttons kept): a show never asks for full screen or waits for a full-screen layout.
    pub hosts_windowed: bool,
    /// The browsers whose web items this platform hosts (the Mac: Safari; Windows: Chrome and Edge). A web item of
    /// another is said not hosted yet, never handed to the engine.
    pub browsers: Vec<String>,
    /// The browsers whose web items each have a window of their own (Windows: Chrome and Edge), at most `ITEM_WINDOWS` of
    /// a profile: a switch between them moves windows alone, no tab switched in a shared one (issue #43's loader). Safari
    /// keeps one window per profile and role.
    pub item_windows: Vec<String>,
    /// Those windows popups (`itemWindowType: "popup"`, Windows): made by the copy around the item's own tab, with no
    /// tab strip (a band of 29 DIPs, not a normal window's 80: the covered route's strip smaller), found by their
    /// bounds and title (the platform's strict evidence: their title is the page's, never Margin's mark).
    pub item_popups: bool,
    /// A Chrome or Edge web item with no profile (its space names none: the Mac, where Settings picks the browser, not
    /// its profile) opens in its browser's first copy linked, else in the copy its start links (the waker's
    /// `ensureLinked { profile: "", browser }` answering its `profile`). Off (Windows): said, as before ("no … profile").
    pub any_browser_profile: bool,
    /// The top band of a Chrome or Edge item's own window, where it's the same for all and nothing measures it (the
    /// Mac: its popup's title bar): `Session::item_band`.
    pub item_band: Option<f64>,
    /// The platform can open another Margin window (the Mac's ⌘N): the command bar's New Window (library/commands.rs)
    /// runs; Windows has one Margin window yet, so it's greyed there.
    pub new_windows: bool,
    /// Margin's window is always over the display (the Mac): the command bar's Full Page, called Full Screen where the
    /// window can be in full screen (Windows).
    pub page_alone: bool,
    /// Safari's windows made before their pages are asked for (the Mac's Desktop windows, HostSafari.swift): one with no
    /// page yet is a blank one, one asked for is never given up for another pick (it's the next one's), a profile's first
    /// pane window with nothing open in it is kept, and Safari starts behind an app already shown too.
    pub ready_ahead: bool,
    /// The platform opens browsers' private windows as items of Margin's (the Mac: private.rs).
    pub private_windows: bool,
}

impl Default for Options {
    fn default() -> Self {
        Options {
            every: 0.05,
            link_say_every: 5.0,
            cycle_window: 1.0,
            cycle_hold: 0.35,
            pane_idle: 900.0,
            safari_bundles: vec![SAFARI_BUNDLE.into(), "com.apple.SafariTechnologyPreview".into()],
            full_screen_wait: 6.0,
            page_wait: 3.0,
            refit_retry_after: 1.5,
            picture_wait: 0.4,
            resumes_last: true,
            prepares_browser: true,
            startup_wait: 15.0,
            prepare_window_wait: 30.0,
            slow_say: 3.0,
            quit_wait: None,
            quit_unread: 1.0,
            hosts_windowed: false,
            browsers: vec![browsers::DEFAULT.into()],
            item_windows: Vec::new(),
            item_popups: false,
            any_browser_profile: false,
            item_band: None,
            new_windows: true,
            page_alone: true,
            ready_ahead: false,
            private_windows: false,
        }
    }
}

impl Options {
    fn read(v: &Value, was: &Options) -> Options {
        let n = |k: &str, was: f64| json::num(v.get(k)).unwrap_or(was);
        let b = |k: &str, was: bool| v.get(k).and_then(Value::as_bool).unwrap_or(was);
        Options {
            every: n("every", was.every),
            link_say_every: n("linkSayEvery", was.link_say_every),
            cycle_window: n("cycleWindow", was.cycle_window),
            cycle_hold: n("cycleHold", was.cycle_hold),
            pane_idle: n("paneIdle", was.pane_idle),
            safari_bundles: json::array(v.get("safariBundles"))
                .map(|l| l.iter().filter_map(Value::as_str).map(str::to_string).collect())
                .unwrap_or_else(|| was.safari_bundles.clone()),
            full_screen_wait: n("fullScreenWait", was.full_screen_wait),
            page_wait: n("pageWait", was.page_wait),
            refit_retry_after: n("refitRetryAfter", was.refit_retry_after),
            picture_wait: n("pictureWait", was.picture_wait),
            resumes_last: b("resumesLast", was.resumes_last),
            prepares_browser: b("preparesBrowser", was.prepares_browser),
            startup_wait: n("startupWait", was.startup_wait),
            prepare_window_wait: n("prepareWindowWait", was.prepare_window_wait),
            slow_say: n("slowSay", was.slow_say),
            quit_wait: json::num(v.get("quitWait")).filter(|w| w.is_finite() && *w >= 0.0).or(was.quit_wait),
            quit_unread: json::num(v.get("quitUnreadWait"))
                .filter(|w| w.is_finite() && *w > 0.0)
                .unwrap_or(was.quit_unread),
            hosts_windowed: b("hostsWindowed", was.hosts_windowed),
            browsers: json::array(v.get("browsers"))
                .map(|l| l.iter().filter_map(Value::as_str).map(str::to_string).collect())
                .unwrap_or_else(|| was.browsers.clone()),
            item_windows: json::array(v.get("itemWindows"))
                .map(|l| l.iter().filter_map(Value::as_str).map(str::to_string).collect())
                .unwrap_or_else(|| was.item_windows.clone()),
            item_popups: v.get("itemWindowType").and_then(Value::as_str).map_or(was.item_popups, |t| t == "popup"),
            any_browser_profile: b("anyBrowserProfile", was.any_browser_profile),
            item_band: json::num(v.get("itemBand")).filter(|b| b.is_finite() && *b >= 0.0).or(was.item_band),
            new_windows: b("newWindows", was.new_windows),
            page_alone: b("pageAlone", was.page_alone),
            ready_ahead: b("readyAhead", was.ready_ahead),
            private_windows: b("privateWindows", was.private_windows),
        }
    }
}

/// A profile's web items with a window of their own at most (`Options::item_windows`): past it, the window of the one
/// shown least recently whose page may go as sleep would let it (its copy's `hostMayClose`) is closed by its copy; none
/// may: over the cap, said. Measured on Windows 11 (Edge 158, a fresh profile per sample, six distinct pages, all of the
/// profile's processes 12 s after): six tabs in one window +56/+62 MB private, +94/+100 MB working set; six windows shown
/// +248/+233 MB private, +161/+147 MB working set (~30 MB private a window over a tab); six windows, five hidden as
/// Margin parks them, after 20 s: +111 MB private, +43 MB working set (~9 MB private a parked window over a tab, less
/// working set than tabs: hidden windows' pages are backgrounded). Six: ~50 MB a profile at most over tabs.
pub const ITEM_WINDOWS: usize = 6;

/// Safari's bundle id (`safariIdentifier`).
pub const SAFARI_BUNDLE: &str = "com.apple.Safari";

/// What happens outside, and the facade's reads and writes.
#[derive(Clone, Debug, PartialEq)]
pub enum Input {
    /// The options changed (the Swift struct's every field).
    Options(Value),
    /// The facade's read of fields (`get`) and its edit of them (`set`: each field's `put` and `del`).
    State {
        get: Vec<String>,
        set: Option<Object>,
    },
    /// A Swift flow's log line.
    Note(String),
    /// A Swift job enqueued (its body the facade's, run when its turn comes).
    Enqueue {
        job: u64,
    },
    /// The page's history for the item shown in a Margin window (`goBack`, `goForward`, `reload`).
    Navigate {
        kind: String,
        window: Option<i64>,
    },
    /// A library request (the library's sink takes them inside its `perform`, [`Session::sink`]; as an input, an
    /// adapter's or a test's with no library object): its item drawn in front at once, then handled in the session's
    /// queue.
    Library(Object),
    /// A library edit Swift made itself, outside a call of the session's (a UI request, a test): its requests reached the
    /// session inside it, as the sink's; this answers what they left (their lines, what they made ready: run at the
    /// caller's tick), as the `library` input answered them for the delegate.
    Edited,
    /// A flow called by Swift (an engine's ask, a Swift flow's call; `openApp` from the palette): run now, as Swift's
    /// call ran its first part at once, its answer (`id`: a caller that awaits it) a `Reply`.
    Call {
        id: Option<u64>,
        flow: String,
        args: Object,
    },
    /// A show overtaken before it started (a Swift flow's check), answered in `reply`.
    Overtaken {
        item: String,
        window: Option<i64>,
    },
    /// The next/previous-tab key pressed in a Margin window (each press and repeat).
    Cycled {
        window: i64,
    },
    /// The preview card's and Quick Tab's word (the copy's pushes, the page's `peek.*`, ⌘W, a host gone, the poll):
    /// card.rs `peek_input`, its reply for the ones that answer.
    Peek {
        kind: String,
        args: Object,
    },
    /// macOS's web search record as the shell read it (at launch and at each change macOS posts): the engine of the
    /// palette's searches and suggestions (suggest.rs). Its reply: the engine (`{ id, name }`, null: none).
    SearchEngine {
        identifier: Option<String>,
        name: Option<String>,
    },
    /// A suggestions request's answer (the shell sent the `fetch` a `search.suggest` or an answer gave): `status` 0
    /// for none. Its reply: what to push to the window's page (`push`) and the next request (`fetch`).
    SuggestAnswer {
        window: i64,
        seq: u64,
        status: i64,
        body: String,
    },
    /// A request the UI makes (`LibraryWindowSource.perform`), its route in `reply`.
    Ui {
        kind: String,
        payload: Object,
    },
    /// What the loading bar kept for a Margin window gone (`standing`: its standing pushes' window; `said`: what it
    /// was told), or for a profile's copy whose main window went.
    LoadingForget {
        window: Option<i64>,
        standing: bool,
        said: bool,
        profile: Option<String>,
    },
    /// A change of a Margin window's sidebar's width began (a drag of its edge, or of a split's divider) or is over.
    SidebarResizing {
        window: i64,
        on: bool,
        divider: bool,
        /// The largest page area during a theme switch, in points. None for an ordinary drag.
        keep: Option<(f64, f64)>,
    },
    /// A Margin window's page area changed, read through the ports (a window with no page in the core: the tests').
    PageRect {
        window: i64,
    },
    /// A host gone, or parked with nothing in its place: out of every layout.
    /// An event of the hosting engine's (events.rs): its kind (`events::KINDS`), its host.
    HostEvent {
        kind: String,
        host: String,
    },
    /// The keys an app reads as it starts held as the engine is to start it (events.rs `keys_held`): answered.
    KeysHeld {
        host: Option<String>,
        bundle: String,
        keys: Option<Vec<String>>,
    },
    /// A key of Margin's pressed while it hosts, and a hosted app's own window key (app_keys.rs): answered.
    RunKey {
        name: String,
        repeat: bool,
    },
    AppKey {
        key: usize,
        at: app_keys::KeyWindow,
    },
    /// A press's meaning for what a window hosts, once routed (presses.rs).
    FieldClosed {
        window: i64,
    },
    PagePressed {
        window: i64,
        at: Option<(f64, f64)>,
        under: Option<String>,
    },
    CaughtPress {
        window: i64,
    },
    PressedHost {
        window: i64,
        host: String,
        fronted: bool,
    },
    /// The library opened (first_run.rs), and a Margin window's page drawn.
    FirstRun,
    PageDrawn {
        window: i64,
    },
    /// Margin's window about to lose its page area, lost it, and has it again (events.rs).
    PageAreaLeaving {
        window: i64,
    },
    PageAreaGone {
        window: i64,
    },
    PageAreaBack {
        window: i64,
    },
    /// Which Margin window an engine notice goes to (events.rs `notice`): answered.
    Notice {
        kind: String,
    },
    /// A profile's split-pane window given back (events.rs `close_pane_window`).
    ClosePaneWindow {
        profile: String,
        role: String,
    },
    /// The shell's poll: the pane windows unused for `pane_idle` closed (events.rs `sweep_pane_windows`).
    SweepPaneWindows,
    /// Safari's profile names readable now: web items held in the default profile moved into their own (hosting.rs
    /// `profile_names_known`).
    ProfileNamesKnown,
    ForgetInLayouts {
        host: String,
    },
    /// The one shown's minimum changed (each pane's told to the hosting window's page) and an app's known minimum
    /// changed (every app's told).
    RefreshPaneMinimums {
        window: i64,
    },
    AppMinimumsChanged,
    /// A Margin window made, before its page loads (the first of a run: the item it showed last, the start screen),
    /// `from` the window it was made from (New Window's: window_space.rs), `private`: a private one (private_window.rs).
    /// Back after a restart: `space` the one it was on; `more`: others come after it, and the last alone shows again what
    /// it showed.
    WindowOpened {
        window: i64,
        from: Option<i64>,
        private: bool,
        space: Option<String>,
        more: bool,
    },
    /// A Margin window brought in front (its item from another window shown here again).
    WindowFocused {
        window: i64,
    },
    /// A Margin window closing (its close button), `then` Swift's `done`: answered in `reply`, true when it's called
    /// later (what it shows parked first), false: close it now.
    WindowClosing {
        window: i64,
        then: u64,
    },
    /// A Margin window closed: by the person, or (`quitting`) as Margin quits (window_space.rs).
    WindowClosed {
        window: i64,
        quitting: bool,
    },
    /// The start screen's Try again and Continue without Safari; the preparation over (ready, or not done).
    StartupRetry,
    StartupSkip,
    PreparationOver,
    /// The item a Margin window showed last (a read: `reply` `{ item, name, target }`, or null).
    LastItem {
        window: i64,
    },
    /// A browser copy's link came up or went down (the shell's `linkUp`/`linkDown`): the waits for a profile's link
    /// look again (a show waiting for its copy to come back: evidence, never a look on a timer).
    Linked {
        profile: String,
        /// Its browser, when the shell says it at a link that came up: the copy's set asked for once for the import
        /// (copy_set.rs). None: a link gone, or a shell that doesn't say it.
        browser: Option<String>,
        /// Whether that copy is let into its browser's private windows, as its hello says it (None: not said).
        private_access: Option<bool>,
    },
    /// The pages' windows the last Margin left as it ended, taken back by the platform (came_back.rs).
    CameBack(Vec<came_back::Page>),
    /// Margin quits (the engine's `quitAll` began): a copy's request made for it isn't waited for once its copy isn't
    /// reading it (`ask_held`).
    Quitting,
    /// Margin's own settings changed (a Settings change kept): its page-feature ones told to the copies linked when
    /// they changed (page_settings.rs).
    SettingsChanged,
    /// The platform's facts for whether the person sees Margin's windows: the app in front and the Margin windows on a
    /// Space shown now (pip.rs `Presence`).
    Presence(pip::Presence),
}

impl Input {
    pub fn read(v: &Value) -> Result<Input, String> {
        let o = v.as_object().ok_or("not an object")?;
        let s = |k: &str| o.get(k).and_then(Value::as_str);
        match s("type").unwrap_or("") {
            "options" => Ok(Input::Options(o.get("options").cloned().unwrap_or(Value::Null))),
            "state" => Ok(Input::State {
                get: json::array(o.get("get"))
                    .map(|l| l.iter().filter_map(Value::as_str).map(str::to_string).collect())
                    .unwrap_or_default(),
                set: json::object(o.get("set")).cloned(),
            }),
            "note" => Ok(Input::Note(s("line").ok_or("a note with no line")?.to_string())),
            "enqueue" => Ok(Input::Enqueue { job: o.get("job").and_then(Value::as_u64).ok_or("no job")? }),
            "navigate" => Ok(Input::Navigate {
                kind: s("kind").ok_or("no kind")?.to_string(),
                window: json::int(o.get("window")),
            }),
            "library" => Ok(Input::Library(json::object(o.get("request")).ok_or("no request")?.clone())),
            "edited" => Ok(Input::Edited),
            "call" => Ok(Input::Call {
                id: o.get("id").and_then(Value::as_u64),
                flow: s("flow").ok_or("no flow")?.to_string(),
                args: json::object(o.get("args")).cloned().unwrap_or_default(),
            }),
            "overtaken" => Ok(Input::Overtaken {
                item: s("item").ok_or("no item")?.to_string(),
                window: swift_int(o.get("window")),
            }),
            "cycled" => Ok(Input::Cycled { window: swift_int(o.get("window")).ok_or("no window")? }),
            "peek" => Ok(Input::Peek { kind: s("kind").ok_or("no kind")?.to_string(), args: o.clone() }),
            "searchEngine" => Ok(Input::SearchEngine {
                identifier: s("identifier").map(str::to_string),
                name: s("name").map(str::to_string),
            }),
            "suggestAnswer" => Ok(Input::SuggestAnswer {
                window: swift_int(o.get("window")).ok_or("no window")?,
                seq: o.get("seq").and_then(Value::as_u64).ok_or("no seq")?,
                status: swift_int(o.get("status")).unwrap_or(0),
                body: s("body").unwrap_or("").to_string(),
            }),
            "ui" => Ok(Input::Ui {
                kind: s("kind").ok_or("no kind")?.to_string(),
                payload: json::object(o.get("payload")).cloned().unwrap_or_default(),
            }),
            "loadingForget" => Ok(Input::LoadingForget {
                window: json::int(o.get("window")),
                standing: o.get("standing").and_then(Value::as_bool) == Some(true),
                said: o.get("said").and_then(Value::as_bool) == Some(true),
                profile: s("profile").map(str::to_string),
            }),
            "sidebarResizing" => Ok(Input::SidebarResizing {
                window: swift_int(o.get("window")).ok_or("no window")?,
                on: o.get("on").and_then(Value::as_bool).ok_or("no on")?,
                divider: o.get("divider").and_then(Value::as_bool) == Some(true),
                keep: json::object(o.get("keep")).and_then(|k| {
                    let (w, h) = (json::num(k.get("width"))?, json::num(k.get("height"))?);
                    (w.is_finite() && h.is_finite() && w > 0.0 && h > 0.0).then_some((w, h))
                }),
            }),
            "pageRect" => Ok(Input::PageRect { window: swift_int(o.get("window")).ok_or("no window")? }),
            "forgetInLayouts" => Ok(Input::ForgetInLayouts { host: s("host").ok_or("no host")?.to_string() }),
            "hostEvent" => Ok(Input::HostEvent {
                kind: s("kind").ok_or("no kind")?.to_string(),
                host: s("host").ok_or("no host")?.to_string(),
            }),
            "runKey" => Ok(Input::RunKey {
                name: s("name").ok_or("no name")?.to_string(),
                repeat: o.get("repeat").and_then(Value::as_bool) == Some(true),
            }),
            "appKey" => Ok(Input::AppKey {
                key: o.get("key").and_then(Value::as_u64).ok_or("no key")? as usize,
                at: app_keys::KeyWindow::read(o.get("at")),
            }),
            "fieldClosed" => Ok(Input::FieldClosed { window: swift_int(o.get("window")).ok_or("no window")? }),
            "pagePressed" => Ok(Input::PagePressed {
                window: swift_int(o.get("window")).ok_or("no window")?,
                at: o
                    .get("at")
                    .and_then(Value::as_array)
                    .and_then(|a| Some((a.first()?.as_f64()?, a.get(1)?.as_f64()?))),
                under: s("under").map(str::to_string),
            }),
            "caughtPress" => Ok(Input::CaughtPress { window: swift_int(o.get("window")).ok_or("no window")? }),
            "pressedHost" => Ok(Input::PressedHost {
                window: swift_int(o.get("window")).ok_or("no window")?,
                host: s("host").ok_or("no host")?.to_string(),
                fronted: o.get("fronted").and_then(Value::as_bool) == Some(true),
            }),
            "firstRun" => Ok(Input::FirstRun),
            "pageDrawn" => Ok(Input::PageDrawn { window: swift_int(o.get("window")).ok_or("no window")? }),
            "pageAreaLeaving" => Ok(Input::PageAreaLeaving { window: swift_int(o.get("window")).ok_or("no window")? }),
            "pageAreaGone" => Ok(Input::PageAreaGone { window: swift_int(o.get("window")).ok_or("no window")? }),
            "pageAreaBack" => Ok(Input::PageAreaBack { window: swift_int(o.get("window")).ok_or("no window")? }),
            "notice" => Ok(Input::Notice { kind: s("kind").ok_or("no kind")?.to_string() }),
            "keysHeld" => Ok(Input::KeysHeld {
                host: s("host").map(str::to_string),
                bundle: s("bundle").unwrap_or("").to_string(),
                keys: o
                    .get("keys")
                    .and_then(Value::as_array)
                    .map(|l| l.iter().filter_map(Value::as_str).map(str::to_string).collect()),
            }),
            "closePaneWindow" => Ok(Input::ClosePaneWindow {
                profile: s("profile").ok_or("no profile")?.to_string(),
                role: s("role").ok_or("no role")?.to_string(),
            }),
            "sweepPaneWindows" => Ok(Input::SweepPaneWindows),
            "profileNamesKnown" => Ok(Input::ProfileNamesKnown),
            "refreshPaneMinimums" => {
                Ok(Input::RefreshPaneMinimums { window: swift_int(o.get("window")).ok_or("no window")? })
            }
            "appMinimumsChanged" => Ok(Input::AppMinimumsChanged),
            "windowOpened" => Ok(Input::WindowOpened {
                window: swift_int(o.get("window")).ok_or("no window")?,
                from: swift_int(o.get("from")),
                private: json::flag(o.get("private")) == Some(true),
                space: s("space").map(str::to_string),
                more: json::flag(o.get("more")) == Some(true),
            }),
            "windowFocused" => Ok(Input::WindowFocused { window: swift_int(o.get("window")).ok_or("no window")? }),
            "windowClosing" => Ok(Input::WindowClosing {
                window: swift_int(o.get("window")).ok_or("no window")?,
                then: o.get("then").and_then(Value::as_u64).ok_or("no then")?,
            }),
            "windowClosed" => Ok(Input::WindowClosed {
                window: swift_int(o.get("window")).ok_or("no window")?,
                quitting: o.get("quitting").and_then(Value::as_bool).unwrap_or(false),
            }),
            "startupRetry" => Ok(Input::StartupRetry),
            "startupSkip" => Ok(Input::StartupSkip),
            "preparationOver" => Ok(Input::PreparationOver),
            "lastItem" => Ok(Input::LastItem { window: swift_int(o.get("window")).ok_or("no window")? }),
            "linked" => Ok(Input::Linked {
                profile: s("profile").ok_or("no profile")?.to_string(),
                browser: s("browser").map(str::to_string),
                private_access: json::flag(o.get("privateAccess")),
            }),
            "cameBack" => Ok(Input::CameBack(
                json::array(o.get("pages")).ok_or("no pages")?.iter().filter_map(came_back::Page::read).collect(),
            )),
            "quitting" => Ok(Input::Quitting),
            "settingsChanged" => Ok(Input::SettingsChanged),
            "presence" => Ok(Input::Presence(pip::Presence {
                front: s("front").and_then(pip::FrontApp::read).ok_or("no front")?,
                shown: json::array(o.get("shown"))
                    .ok_or("no shown")?
                    .iter()
                    .filter_map(|v| swift_int(Some(v)))
                    .collect(),
                preparing: json::flag(o.get("preparing")) == Some(true),
            })),
            other => Err(format!("{other:?} isn't an input")),
        }
    }

    fn kind(v: &Value) -> String {
        v.get("type").and_then(Value::as_str).unwrap_or("?").to_string()
    }

    /// What it makes ready runs in the call: a flow Swift called (its first part ran at once, as a Swift call).
    fn runs_now(&self) -> bool {
        matches!(self, Input::Call { .. }) || matches!(self, Input::Ui { kind, .. } if kind == "app.open")
    }
}

/// A JSON object's fields (none for another value).
pub(crate) fn object(v: Value) -> Object {
    match v {
        Value::Object(o) => o,
        _ => Object::new(),
    }
}

/// A whole number as Swift's `int(_:)` reads JSONSerialization's numbers (LinkMessage.swift): a number (never a bool)
/// that's whole, under 9e15 either way.
pub(crate) fn swift_int(v: Option<&Value>) -> Option<i64> {
    let d = json::num(v)?;
    (d.round() == d && d.abs() < 9e15).then_some(d as i64)
}

pub(crate) struct Core {
    me: Weak<Core>,
    ports: Box<dyn Ports>,
    library: Box<dyn LibraryEdit>,
    exec: Exec,
    state: RefCell<State>,
    revs: [Cell<u64>; Field::COUNT],
    done: RefCell<VecDeque<String>>,
    log: RefCell<Vec<Line>>,
    options: RefCell<Options>,
    errors_said: RefCell<BTreeSet<String>>,
    depth: Cell<u32>,
    /// Commit 6's (layouts and splits, the page area moving): the addresses and items the panes being laid out open
    /// at (`paneAddress`, `paneItem` by item; `paneAddressFor`, `paneItemFor` by profile and role); the Margin window
    /// whose sidebar's edge is dragged, whether the one shown follows it live, a placing queued.
    panes: RefCell<layouts::PaneOpens>,
    /// The address a web item is being shown at (`show_in`'s), by item: its own popup made there when the library has
    /// none for it yet (`request_window`).
    showing_at: RefCell<std::collections::HashMap<String, String>>,
    resizing: Cell<Option<i64>>,
    following: Cell<bool>,
    /// How the host uses a theme switch's largest page area. None for a drag.
    keeping: Cell<Option<page_area::FollowSize>>,
    placing: Cell<bool>,
    /// By Margin window: the page area and the hosts' rects just placed there (a split's layout, a placing: what
    /// `place_again` would send, its token aside) and when, so the one placing queued behind them that would send the
    /// same, within `PLACED_FOR`, is skipped (page_area.rs `placed_key`; fix/split-drop-smooth).
    placed: RefCell<std::collections::BTreeMap<i64, (Value, f64)>>,
    /// Hosts asked for (`host`, any window's), counted: a show that waited for its copy outside the queue reads
    /// whether another window's show took the engine meanwhile.
    hosts_asked: Cell<u64>,
    /// By Margin window: the row asked for there last (requests.rs `asked`).
    asks: RefCell<std::collections::BTreeMap<i64, requests::Ask>>,
    /// By Margin window: its card's item whose app has only minimized windows, and the host target its click restores
    /// (minimized.rs).
    minimized: RefCell<std::collections::BTreeMap<i64, (String, Value)>>,
    /// By Margin window: its card's item whose app is open outside Margin (outside.rs); and the opens its Open in
    /// Margin asked for (Margin window, item), each used up by that open.
    outside: RefCell<std::collections::BTreeMap<i64, String>>,
    /// The browsers open outside Margin asked to quit, and what that waits for (outside.rs `outside_stage`).
    outside_whys: RefCell<std::collections::BTreeMap<String, &'static str>>,
    /// By Margin window: its card's item that couldn't be shown, and why; and what each show under way ended with, by its
    /// window and item (failed.rs).
    failed: RefCell<std::collections::BTreeMap<i64, (String, &'static str)>>,
    failing: RefCell<std::collections::BTreeMap<(i64, String), Option<&'static str>>>,
    outside_taken: RefCell<std::collections::BTreeSet<(i64, String)>>,
    /// The row closed while an app was opening, and the windows that need its successor.
    closing_apps: RefCell<std::collections::BTreeMap<String, Vec<i64>>>,
    /// When Margin began to quit (`Input::Quitting`), on the caller's clock.
    quit_at: Cell<Option<f64>>,
    /// The profiles whose copy was found stalled at this quit (`ask_held`): nothing more asked of them.
    quit_stalled: RefCell<std::collections::BTreeSet<String>>,
    /// The palette's search: the engine macOS names, the suggestions asked and kept (suggest.rs).
    suggest: RefCell<suggest::Suggest>,
    /// Margin's page-feature settings as the linked copies were last told them (page_settings.rs).
    page_settings: RefCell<Option<Value>>,
    /// The link from another app a rule moved to another space, the `link-routed` notice is about (links.rs).
    link_routed: RefCell<Option<links::Routed>>,
    // One local return point for the last outside link, for this session only.
    before_link: RefCell<Option<(i64, String)>>,
    /// The window whose space is set quietly as it opens (window_space.rs): its `setSpace` ask let go.
    quiet_space: Cell<Option<i64>>,
    /// The last Margin window the person closed this run, none other open then: the next window shows its space.
    last_closed: Cell<Option<i64>>,
    /// The Margin window left for the one being shown its item, as it was until that's in its place (elsewhere.rs).
    left: Cell<Option<i64>>,
    /// The Desktop the session works on, and by each of the others the Margin window that hosts there (desks.rs).
    desk: Cell<i64>,
    desks: RefCell<std::collections::BTreeMap<i64, i64>>,
    /// Whether Margin asked this start to be the default browser (links.rs).
    browser_asked: Cell<bool>,
    /// Links from other apps kept while there's no Margin window, opened once one opens (links.rs).
    links_waiting: RefCell<Vec<String>>,
    /// The quick windows open now, and how many were ever made (quick.rs).
    quick_windows: RefCell<Vec<quick::Quick>>,
    quick_made: Cell<u64>,
    /// The browsers' private windows that are items now, and how many were ever made (private.rs): in memory only.
    private: RefCell<Vec<private::Private>>,
    private_made: Cell<u64>,
    /// Margin's own private windows (private_window.rs), closed ones known as such still; an address asked for before its
    /// window is there; whether each copy is let into its browser's private windows (browser, copy), as it said; the copies that
    /// are and get none all the same; whether the line about it was put off. In memory only.
    private_windows: RefCell<private_window::PrivateWindows>,
    private_wanted: RefCell<Option<private_window::Wanted>>,
    private_access: RefCell<std::collections::BTreeMap<(String, String), bool>>,
    private_whole: RefCell<BTreeSet<String>>,
    private_not_now: Cell<bool>,
    /// Margin's windows in the order they were last in use, the one used last at the end.
    windows_used: RefCell<Vec<i64>>,
    /// The Margin window each host's open or layout under way is for (events.rs `keys_held`), and the window last told
    /// of keys held.
    opening_in: RefCell<std::collections::BTreeMap<String, i64>>,
    keys_told: Cell<Option<i64>>,
    /// Each pane window of Safari's in no Margin window's layout: since when, on the caller's clock (events.rs
    /// `sweep_pane_windows`).
    pane_idle_since: RefCell<std::collections::BTreeMap<(String, crate::hosted_browser::Role), f64>>,
    /// Each Safari window's id its copy no longer has and the one it was found again as, per profile (relearn.rs): a show
    /// asked with the old one goes to the new.
    window_renames: RefCell<std::collections::BTreeMap<(String, i64), i64>>,
    /// Each Safari window's id its copy no longer has and that wasn't found again among its copy's windows, per profile
    /// (relearn.rs): a show refused there makes a new one (requests.rs `show_web`).
    windows_lost: RefCell<std::collections::BTreeSet<(String, i64)>>,
    /// Per profile whose windows are looked for after its copy linked again (relearn.rs): the last word on what plays in
    /// each window Margin doesn't know (yet), said again once it turns out to be one of its own.
    media_early: RefCell<std::collections::BTreeMap<String, relearn::Early>>,
    /// A pane-window check queued (events.rs `pane_check_soon`): the changes before it run, taken by that one.
    pane_check_due: Cell<bool>,
    /// Each web item's page colour as its copy last said it, and the Margin windows whose page was told a quiet
    /// loader's fill (quiet_loader.rs).
    page_colors: RefCell<quiet_loader::Colors>,
    /// What pages said of themselves before their tabs were known as their items' (route.rs `tab_known`).
    early_words: RefCell<Vec<route::EarlyWord>>,
    /// The items of pages a site made itself (a PDF, tab_opened.rs): gone with their tab, never opened again.
    made_pages: RefCell<BTreeSet<String>>,
    quiet_loader_in: RefCell<std::collections::BTreeSet<i64>>,
    /// The first run's space, until a window's page opens its editor (first_run.rs).
    first_space: RefCell<Option<String>>,
    /// The pick holds of the screen held, and the windows a pick covered (screen.rs).
    holds: RefCell<screen::Holds>,
    /// The item a page's new tab was just made, its window there in the page's place already (tab_opened.rs `there`).
    comes_over: RefCell<Option<String>>,
    /// Auto-archive's (archive.rs): the items in use at the last change of what's in use; those that left it, their
    /// use not yet written; when this run first saw an item never used (wall seconds); the items each Safari copy's
    /// window plays in its mini player (its last `media` push); its passes' run (0: not begun).
    in_view: RefCell<std::collections::BTreeSet<String>>,
    leaving: RefCell<std::collections::BTreeSet<String>>,
    first_seen: RefCell<std::collections::BTreeMap<String, f64>>,
    playing: RefCell<std::collections::BTreeMap<(String, i64), Vec<String>>>,
    archive_run: Cell<u64>,
    /// Auto-archive's passes stopped while the start screen is held up (archive.rs: started again once it isn't).
    archive_held: Cell<bool>,
    /// Picture in picture (pip.rs): the one shown, the items playing a video, what was on screen at its last look.
    pip: RefCell<pip::PipState>,
}

/// The session: one per app. Every entry takes `&self` (re-entrant).
pub struct Session(Rc<Core>);

impl Drop for Session {
    fn drop(&mut self) {
        // (The tasks hold the session; let them go so it goes.)
        self.0.exec.clear();
    }
}

impl Session {
    pub fn new(ports: Box<dyn Ports>, library: Box<dyn LibraryEdit>, options: &Value) -> Session {
        let options = Options::read(options, &Options::default());
        let s = Session(Rc::new_cyclic(|me| Core {
            me: me.clone(),
            ports,
            library,
            exec: Exec::default(),
            state: RefCell::default(),
            revs: Default::default(),
            done: RefCell::default(),
            log: RefCell::default(),
            options: RefCell::new(options),
            errors_said: RefCell::default(),
            depth: Cell::new(0),
            panes: RefCell::default(),
            showing_at: RefCell::default(),
            resizing: Cell::new(None),
            following: Cell::new(false),
            keeping: Cell::new(None),
            placing: Cell::new(false),
            placed: RefCell::default(),
            hosts_asked: Cell::new(0),
            asks: RefCell::default(),
            minimized: RefCell::new(std::collections::BTreeMap::new()),
            outside: RefCell::new(std::collections::BTreeMap::new()),
            outside_whys: RefCell::default(),
            failed: RefCell::default(),
            failing: RefCell::default(),
            outside_taken: RefCell::new(std::collections::BTreeSet::new()),
            closing_apps: RefCell::default(),
            quit_at: Cell::new(None),
            quit_stalled: RefCell::new(std::collections::BTreeSet::new()),
            suggest: RefCell::new(suggest::Suggest::default()),
            page_settings: RefCell::new(None),
            link_routed: RefCell::new(None),
            before_link: RefCell::new(None),
            quiet_space: Cell::new(None),
            last_closed: Cell::new(None),
            left: Cell::new(None),
            desk: Cell::new(0),
            desks: RefCell::default(),
            browser_asked: Cell::new(false),
            links_waiting: RefCell::new(Vec::new()),
            quick_windows: RefCell::new(Vec::new()),
            quick_made: Cell::new(0),
            private: RefCell::new(Vec::new()),
            private_made: Cell::new(0),
            private_windows: RefCell::default(),
            private_wanted: RefCell::default(),
            private_access: RefCell::default(),
            private_whole: RefCell::default(),
            private_not_now: Cell::new(false),
            windows_used: RefCell::default(),
            opening_in: RefCell::new(std::collections::BTreeMap::new()),
            keys_told: Cell::new(None),
            pane_idle_since: RefCell::new(std::collections::BTreeMap::new()),
            window_renames: RefCell::new(std::collections::BTreeMap::new()),
            windows_lost: RefCell::default(),
            media_early: RefCell::default(),
            pane_check_due: Cell::new(false),
            page_colors: RefCell::default(),
            early_words: RefCell::default(),
            made_pages: RefCell::default(),
            quiet_loader_in: RefCell::default(),
            first_space: RefCell::new(None),
            holds: RefCell::default(),
            comes_over: RefCell::default(),
            in_view: RefCell::default(),
            leaving: RefCell::default(),
            first_seen: RefCell::default(),
            playing: RefCell::default(),
            archive_run: Cell::new(0),
            archive_held: Cell::new(false),
            pip: RefCell::default(),
        }));
        s.0.archive_with_nothing_to_prepare();
        s
    }

    /// An input (`{ type, … }`); a bad one is an `error`, logged once a kind. What it makes ready doesn't run in
    /// the call (`ready`: the caller ticks once its own code is over).
    pub fn input(&self, input: &Value) -> Out {
        match Input::read(input) {
            Ok(i) => self.0.call(i.runs_now(), |c| c.input(i)),
            Err(why) => self.0.call(false, |c| {
                c.refused(&Input::kind(input), &why);
                (None, Some(format!("bad input: {why}")))
            }),
        }
    }

    /// A page's click for a preview (the copy's `peekOpen` push, card.rs `peek_open`), its parts typed: the id and
    /// the address (empty: none), its time (0: none). As the `peek` input's `open`.
    pub fn peek_open(&self, profile: &str, window: Option<i64>, id: &str, url: &str, not_after: f64) -> Out {
        self.0.call(false, |c| {
            c.peek_open_click(profile, window, id, url, not_after, None);
            (None, None)
        })
    }

    /// The session as the library's requests' sink (`Library::set_sink`, held weakly: the session holds the library).
    pub fn sink(&self) -> Weak<dyn crate::library::RequestSink> {
        let me: Weak<Core> = Rc::downgrade(&self.0);
        me
    }

    /// Whether a show waiting on profile `p`'s link is still wanted (HostedSession `linkWanted`; the Safari waker
    /// reads it at each look: typed, nothing allocated).
    pub fn link_wanted(&self, profile: &str) -> bool {
        self.0.link_wanted(profile)
    }

    /// Whether a profile's copy will link again by itself (a window Margin made of it is still hosted): the Safari
    /// waker's look before it presses Safari's menu (hosting.rs `relink_expected`).
    pub fn relink_expected(&self, profile: &str) -> bool {
        self.0.relink_expected(profile)
    }

    /// Whether an item is a pin's or a favourite's tab (card.rs `pinned_or_favorite`: typed, read by Swift's layout).
    pub fn pinned_or_favorite(&self, item: &str) -> bool {
        self.0.pinned_or_favorite(item)
    }

    /// A private Margin window (private_window.rs): typed, read by the shell per window, nothing allocated.
    pub fn is_private_window(&self, window: i64) -> bool {
        self.0.is_private_window(window)
    }

    /// Whether a Margin window's page may ask `name` (private_window.rs, its list): true for every normal window.
    pub fn may(&self, window: i64, name: &str) -> bool {
        self.0.may(window, name)
    }

    /// A new app's open, awaiting its window, still wanted for `item` in Margin window `window` (the engine's
    /// `wanted`): no other item asked for there since, and the window still there.
    pub fn open_wanted(&self, window: i64, item: &str) -> bool {
        !self.0.closing_apps.borrow().contains_key(item)
            && !self.0.superseded(window, item)
            && self.0.ports.window(Some(window)).is_some()
    }

    // ---- commit 9's typed entries (the loading bar, the copies' messages, the UI's numbers and rows) ----

    /// The engine's slow step for a host started (None: over): the page card's loader, a split's pane's, the bar.
    pub fn loading(&self, host: Option<&str>) -> Out {
        self.0.call(false, |c| {
            c.loading(host);
            (None, None)
        })
    }

    /// The loading bar told again (a Swift flow of a later part changed what it reads).
    pub fn refresh_loading(&self) -> Out {
        self.0.call(false, |c| {
            c.refresh_loading();
            (None, None)
        })
    }

    /// A copy's push as it came (`msg`: its JSON), routed (the loading bar's, the preview card's, the UI's).
    pub fn copy_message(&self, browser: &str, profile: &str, window: Option<i64>, msg: &[u8]) -> Out {
        self.0.call(false, |c| {
            match serde_json::from_slice::<Value>(msg) {
                Ok(Value::Object(m)) => c.copy_message(browser, profile, window, &m),
                _ => c.refused("push", "a push that isn't an object"),
            }
            (None, None)
        })
    }

    /// The UI's number for an item (given now if it has none), the item of a number, an open item's row.
    pub fn number(&self, item: &str) -> i64 {
        self.0.number(item)
    }
    pub fn item_of_tab(&self, n: i64) -> Option<String> {
        self.0.item_of_tab(n)
    }
    pub fn open_row(&self, item: &str) -> Option<i64> {
        self.0.open_row(item)
    }

    /// A previous item can be closed or hidden. Ask rechecks it against the current library.
    pub fn before_link(&self, window: i64) -> Option<String> {
        self.0.before_link.borrow().as_ref().filter(|(w, _)| *w == window).map(|(_, id)| id.clone())
    }

    /// The open items the UI draws (`kept`: the library's snapshot keeps it as a tab in a space).
    pub fn live_plan(&self, of: Option<i64>, kept: &mut dyn FnMut(&str) -> bool) -> Option<(i64, Vec<LiveRow>)> {
        self.0.live_plan(of, kept)
    }

    /// What a Margin window draws (step 4 part 6, one call a draw): `library`'s kept snapshot with the items this
    /// session has open as the window's open tabs (`live_plan`), `tail` (the profile's `"settings":…,"favicons":…`)
    /// spliced in. Nothing of the library is parsed or written again.
    /// `window`: the one that draws it (its own item in front); None: the one hosting.
    pub fn state_text(&self, library: &crate::library::Library, tail: &str, window: Option<i64>) -> String {
        let platform = {
            let o = self.0.options.borrow();
            crate::library::commands::Platform {
                new_windows: o.new_windows,
                page_alone: o.page_alone,
                private_windows: o.private_windows,
            }
        };
        // (A private window's: a text of its own, nothing of the library read for it: private_window.rs.)
        if let Some(w) = window
            && let Some(own) = self.0.reading(|c| c.private_state_text(w, tail, platform))
        {
            return own;
        }
        let plan = self.0.live_plan(window, &mut |item| library.keeps(item));
        // (The private windows nobody asked for, beside the library's state and never in it: private.rs.)
        let own = self.0.private_text(window);
        let with = own.map(|own| if tail.is_empty() { own } else { format!("{own},{tail}") });
        let tail = with.as_deref().unwrap_or(tail);
        library.state_text_for(plan.as_ref().map(|(w, rows)| (*w, rows.as_slice())), tail, platform)
    }

    /// The windows of a copy's Margin draws (`drawn`'s `hosted`).
    pub fn drawn_windows(&self, browser: &str, profile: &str) -> Vec<i64> {
        self.0.drawn_windows(browser, profile)
    }

    /// A command's answer (its id from `start`): its task goes on. One no task waits for is let go.
    pub fn answer(&self, id: u64, answer: Value) -> Out {
        self.0.call(true, |c| {
            c.exec.answer(id, answer);
            (None, None)
        })
    }

    /// The commands handed out are started, and the deadlines up to `due` are over (the caller's timer, at the
    /// earliest deadline: the later of its clock and that deadline; 0 to say the commands are started, or to run
    /// what an input made ready); then what's ready runs.
    pub fn tick(&self, due: f64) -> Out {
        self.0.call(true, |c| {
            c.exec.release();
            c.exec.tick(due);
            (None, None)
        })
    }

    /// The log lines kept, oldest first.
    pub fn done(&self) -> Vec<String> {
        self.0.done.borrow().iter().cloned().collect()
    }

    /// Margin's window hosts only while the engine shows something in it (HostedSession `settleHosting`, called by
    /// the Swift flows of later parts and the engine's events).
    pub fn settle(&self) -> Out {
        self.0.call(false, |c| {
            c.settle_hosting();
            (None, None)
        })
    }

    /// The start screen is up: nothing of Margin's usable (read per key press and menu check: nothing allocated).
    pub fn start_screen(&self) -> bool {
        self.0.state.try_borrow().is_ok_and(|s| s.start.shown)
    }

    /// The launch's preparation may still wake its profile (the Safari waker's look, every 0.05 s: nothing allocated).
    pub fn prepare_wanted(&self) -> bool {
        self.0.prepare_wanted()
    }

    /// Tasks are ready to run (a facade's edit woke one: tick in the next turn).
    pub fn ready(&self) -> bool {
        self.0.exec.has_ready()
    }

    /// Nothing enqueued is left to do.
    pub fn idle(&self) -> bool {
        self.0.exec.idle()
    }

    /// A field's revision (a change of it since: read it again).
    pub fn rev(&self, f: Field) -> u64 {
        self.0.revs[f as usize].get()
    }

    /// A field's rows, typed (the facade's read, no JSON). `emit` must not call back into the session (it's given
    /// each row while the state is read); a read made during an edit of the state gives none.
    pub fn rows(&self, f: Field, emit: &mut dyn FnMut(&Row)) {
        if let Ok(state) = self.0.state.try_borrow() {
            state.rows(f, emit);
        }
    }

    /// One row of a field put or taken out (the facade's write, no JSON): whether it was one, and the field's
    /// revision after it.
    pub fn edit_row(&self, f: Field, del: bool, row: &Row) -> (bool, u64) {
        let ok = match self.0.state.try_borrow_mut() {
            Ok(mut state) => state.edit_row(f, del, row),
            Err(_) => false,
        };
        if ok {
            self.0.bump(f);
        }
        (ok, self.rev(f))
    }

    /// Whether an answer has more than its readiness and deadline to say (commands to start, warnings, a reply, an
    /// error): the Mac reads its JSON only then.
    pub fn has_more(out: &Out) -> bool {
        !out.start.is_empty() || !out.log.is_empty() || out.reply.is_some() || out.error.is_some()
    }

    /// A Margin window's page area changed (MarginWindow `setPageRect`'s, a split's panes laid out again): a drag's
    /// frame the one shown follows goes to the engine at once (`Ports::follow`); else one placing per burst, queued.
    /// Per frame of a drag: nothing allocated, no JSON; what it queued runs at the caller's next tick (`ready`), as an
    /// input's.
    pub fn page_rect(&self, window: i64, frame: &Frame<'_>) -> PageRect {
        let c = &self.0;
        let depth = c.depth.get() + 1;
        c.depth.set(depth);
        let r = c.page_rect_changed(window, frame);
        c.depth.set(depth - 1);
        r
    }

    /// The Margin window whose sidebar's edge is being dragged, and whether the one shown follows it live.
    pub fn drag(&self) -> (Option<i64>, bool) {
        (self.0.resizing.get(), self.0.following.get())
    }

    #[cfg(test)]
    fn core(&self) -> &Rc<Core> {
        &self.0
    }
}

impl Core {
    fn rc(&self) -> Option<Rc<Core>> {
        self.me.upgrade()
    }

    /// One entry: what it does, then (`run`, the outermost call only) what's ready runs, then its answer.
    fn call(&self, run: bool, f: impl FnOnce(&Core) -> (Option<Value>, Option<String>)) -> Out {
        let depth = self.depth.get() + 1;
        self.depth.set(depth);
        let (reply, error) = f(self);
        if run && depth == 1 {
            self.exec.run();
        }
        self.depth.set(depth - 1);
        Out {
            start: if depth == 1 { self.exec.take_started() } else { Vec::new() },
            ready: self.exec.has_ready(),
            deadline: self.exec.deadline(),
            log: std::mem::take(&mut *self.log.borrow_mut()),
            reply,
            error,
        }
    }

    /// A read that asks the shell for something (a port): a call of its that comes back in meanwhile hands nothing out, as in
    /// any entry's.
    fn reading<T>(&self, f: impl FnOnce(&Core) -> T) -> T {
        self.depth.set(self.depth.get() + 1);
        let read = f(self);
        self.depth.set(self.depth.get() - 1);
        read
    }

    fn input(&self, input: Input) -> (Option<Value>, Option<String>) {
        match input {
            Input::Options(v) => {
                let next = Options::read(&v, &self.options.borrow());
                *self.options.borrow_mut() = next;
                self.archive_with_nothing_to_prepare();
            }
            Input::State { get, set } => {
                let mut bad = 0;
                if let Some(set) = set {
                    for (name, edit) in &set {
                        let (f, n) = self.state.borrow_mut().edit(name, edit);
                        bad += n;
                        if let Some(f) = f {
                            self.bump(f);
                        }
                    }
                }
                if bad > 0 {
                    self.refused("state", &format!("{bad} entr(ies) not one"));
                }
                let mut reply = Map::new();
                let state = self.state.borrow();
                for name in &get {
                    let Some(f) = Field::of(name) else { continue };
                    reply.insert(name.clone(), state.field_json(f));
                }
                drop(state);
                reply.insert("revs".into(), json!(self.revs.iter().map(Cell::get).collect::<Vec<_>>()));
                return (Some(Value::Object(reply)), None);
            }
            Input::Note(line) => self.note(line),
            Input::Enqueue { job } => {
                if let Some(c) = self.rc() {
                    self.exec.enqueue(async move {
                        c.exec.command(Command::Run { job }).await;
                    });
                }
            }
            Input::Navigate { kind, window } => self.navigate(&kind, window),
            Input::Library(request) => self.library_request(&request),
            Input::Edited => {}
            Input::Call { id, flow, args } => self.call_flow(id, &flow, args),
            Input::Overtaken { item, window } => return (Some(json!(self.overtaken(&item, window))), None),
            Input::Cycled { window } => self.cycled(window),
            Input::Peek { kind, args } => match self.peek_input(&kind, &args) {
                Ok(reply) => return (reply, None),
                Err(why) => {
                    self.refused("peek", &why);
                    return (None, Some(format!("bad input: {why}")));
                }
            },
            Input::SearchEngine { identifier, name } => {
                return (Some(self.search_engine(identifier.as_deref(), name.as_deref())), None);
            }
            Input::SuggestAnswer { window, seq, status, body } => {
                return (Some(self.suggest_answer(window, seq, status, body.as_bytes())), None);
            }
            Input::Ui { kind, payload } => return (Some(self.ui_request(&kind, payload)), None),
            Input::LoadingForget { window, standing, said, profile } => {
                self.loading_forget(window, standing, said, profile.as_deref());
            }
            Input::SidebarResizing { window, on, divider, keep } => self.sidebar_resizing(window, on, divider, keep),
            Input::PageRect { window } => {
                self.page_rect_changed(window, &Frame::Ports);
            }
            Input::HostEvent { kind, host } => self.host_event(&kind, &host),
            Input::RunKey { name, repeat } => return (Some(self.run_key(&name, repeat)), None),
            Input::AppKey { key, at } => {
                let reply = match crate::shortcuts::AppKey::ALL.get(key) {
                    Some(k) => self.app_key(*k, &at),
                    None => json!({ "done": "no such key: nothing" }),
                };
                return (Some(reply), None);
            }
            Input::FieldClosed { window } => self.field_closed(window),
            Input::PagePressed { window, at, under } => self.page_pressed(window, at, under.as_deref()),
            Input::CaughtPress { window } => self.caught_press(window),
            Input::PressedHost { window, host, fronted } => self.pressed_host(window, &host, fronted),
            Input::FirstRun => self.first_run(),
            Input::PageDrawn { window } => self.first_space_edit(window),
            Input::PageAreaLeaving { window } => self.page_area_leaving(window),
            Input::PageAreaGone { window } => self.page_area_gone(window),
            Input::PageAreaBack { window } => self.page_area_back(window),
            Input::Notice { kind } => return (Some(self.notice(&kind)), None),
            Input::KeysHeld { host, bundle, keys } => {
                return (Some(self.keys_held(host.as_deref(), &bundle, keys)), None);
            }
            Input::ClosePaneWindow { profile, role } => match state::role_named(&role) {
                Some(r @ crate::hosted_browser::Role::Pane(_)) => self.close_pane_window(&profile, r),
                _ => self.refused("closePaneWindow", &format!("not a pane's role: {role:?}")),
            },
            Input::SweepPaneWindows => self.sweep_pane_windows(),
            Input::ProfileNamesKnown => self.profile_names_known(),
            Input::ForgetInLayouts { host } => {
                self.forget_in_layouts(&host, false);
                // (A host gone: a show waiting for its window's copy looks again.)
                self.exec.notify();
            }
            Input::RefreshPaneMinimums { window } => self.refresh_pane_minimums(window),
            Input::AppMinimumsChanged => self.app_minimums_changed(),
            Input::WindowOpened { window, from, private: true, .. } => self.private_window_opened(window, from),
            Input::WindowOpened { window, from, private: false, space, more } => {
                self.private_windows.borrow_mut().remove(&window);
                self.window_used(window);
                self.window_space_at_open(window, from, space);
                if !more {
                    self.resume_last(window);
                    // (Links kept until a Margin window is there: links.rs.)
                    self.release_links(window);
                }
            }
            Input::WindowFocused { window } => {
                self.window_used(window);
                self.focused(window);
            }
            Input::WindowClosing { window, then } => return (Some(json!(self.window_closing(window, then))), None),
            Input::WindowClosed { window, quitting } => {
                self.suggest.borrow_mut().forget(window);
                self.window_not_used(window);
                if self.is_private_window(window) {
                    self.private_window_closed(window, quitting);
                } else {
                    self.window_space_at_close(window, quitting);
                }
                self.window_closed(window);
                self.pip_window_closed(window);
            }
            Input::StartupRetry => self.startup_retry(),
            Input::StartupSkip => self.startup_skip(),
            Input::PreparationOver => self.preparation_over(),
            Input::LastItem { window } => {
                let last = self
                    .last_item_of(window)
                    .filter(|_| !self.is_private_window(window))
                    .map(|(item, target, name)| json!({ "item": item, "name": name, "target": target.json() }));
                return (Some(last.unwrap_or(Value::Null)), None);
            }
            Input::Linked { profile, browser, private_access } => {
                self.exec.notify();
                self.private_unlinked(&profile);
                if let Some(browser) = browser {
                    self.private_linked(&browser, &profile, private_access);
                    self.page_settings_to(&profile);
                    self.copy_linked(&browser, &profile);
                    // (Its windows found again: Safari's ids for them are new if its background started again,
                    // relearn.rs.)
                    if browsers::tabbed(&browser) {
                        self.relearn_soon(&profile);
                    }
                }
            }
            Input::CameBack(pages) => self.came_back(pages),
            Input::SettingsChanged => {
                self.page_settings_changed();
                self.archive_settings_changed();
            }
            Input::Presence(presence) => self.presence(presence),
            Input::Quitting => {
                // (Every wait's bound read again at once: `ask_held`'s `quitWait` from now.)
                if self.quit_at.get().is_none() {
                    self.quit_at.set(Some(self.ports.now()));
                }
                self.archive_quitting();
                self.made_pages_gone(|_| true);
                self.exec.notify();
            }
        }
        (None, None)
    }

    /// A field changed by a flow: its revision bumped (the facade reads it again).
    pub(crate) fn edit<R>(&self, f: Field, change: impl FnOnce(&mut State) -> R) -> R {
        let r = change(&mut self.state.borrow_mut());
        self.bump(f);
        r
    }

    /// A read of the state (the borrow dropped before it returns).
    pub(crate) fn read<R>(&self, f: impl FnOnce(&State) -> R) -> R {
        f(&self.state.borrow())
    }

    fn bump(&self, f: Field) {
        let r = &self.revs[f as usize];
        r.set(r.get() + 1);
        // (A card's address and freshness are read on their own, typed: `cards`' changes are theirs.)
        if f == Field::Cards {
            self.bump(Field::CardPages);
        }
        // (What the start screen held up reads: its own state and a window's item asked for. Every change of them is
        // made here, in an input, an answer, a tick or the facade's edit: it re-checks then, never on a look.)
        if matches!(f, Field::Start | Field::Requested) {
            self.exec.notify();
        }
        // (What's in use: each item that left it counted as used until then, auto-archive's: archive.rs.)
        if matches!(f, Field::Shown | Field::Layouts | Field::Requested | Field::SafariAudio) {
            self.view_changed();
        }
        // (What's on screen: picture in picture starts as a playing video leaves it, ends as its item comes back: pip.rs.)
        if matches!(f, Field::Shown | Field::Layouts | Field::Open) {
            self.pip_view_changed();
        }
        // (A window's layout changed: a pane window it left may be needed by no split now: events.rs.)
        if f == Field::Layouts {
            self.pane_check_soon();
        }
    }

    /// A bad input or edit, said once a kind.
    fn refused(&self, kind: &str, why: &str) {
        if self.errors_said.borrow_mut().insert(kind.to_string()) {
            let text = format!("session: a {kind} input refused: {why} (said once a kind)");
            self.log.borrow_mut().push(Line { warn: true, text });
        }
    }

    /// A line of what was done (HostedSession `note`): kept (the last 200) and logged at once, so it's in the app's
    /// log among the lines of what the flow called meanwhile, in the Swift's order.
    pub(crate) fn note(&self, line: String) {
        let text = format!("hosted: {line}");
        let mut done = self.done.borrow_mut();
        done.push_back(line);
        while done.len() > DONE_KEPT {
            done.pop_front();
        }
        drop(done);
        self.bump(Field::Done);
        self.ports.log(false, &text);
    }

    // ---- the state's reads (each borrow dropped before it returns) ----

    pub(crate) fn shown_in(&self, window: i64) -> Option<String> {
        self.state.borrow().shown.get(&window).cloned()
    }

    pub(crate) fn open_item(&self, item: &str) -> Option<OpenItem> {
        self.state.borrow().open.get(item).cloned()
    }

    pub(crate) fn safari_window(&self, profile: &str, role: Role) -> Option<i64> {
        self.state.borrow().safari_windows.get(&(profile.to_string(), role)).copied()
    }

    /// An item's address as the library has it (`library.items().first { $0.id == item }?.value["url"] as? String`).
    pub(crate) fn item_url(&self, item: &str) -> Option<String> {
        let v = self.library.item("tabs", item)?;
        v.as_object()?.get("url")?.as_str().map(str::to_string)
    }

    // ---- what a flow awaits ----

    /// A request of a profile's copy.
    pub(crate) async fn ask(&self, profile: &str, kind: &str, payload: Object) -> Asked {
        let command = Command::Ask { profile: profile.to_string(), kind: kind.to_string(), payload };
        Asked::read(&self.exec.command(command).await)
    }

    /// How near two reads of a request's bound count as the same (`ask_until`): they're taken from clocks read apart.
    const LIMIT_SLACK: f64 = 0.005;

    /// A request of a profile's copy that ends on its answer, or once `overtaken` (docs/LINK-RESILIENCE.md §1 rule 7),
    /// with no time limit of its own: the link ends it when it goes down. `overtaken` is read each time what the
    /// session's flows read changes (`exec.changed()`, never on a look); true, the request is cancelled
    /// (`Command::Cancel`) and its answer, if it still comes, does nothing (rule 10); true already, it isn't asked.
    /// Meanwhile how slow the copy is (`Ports::link_slow`) is looked at `slowSay` after the ask, then once a `slowSay`
    /// or when it would reach it, and `slow` told each change (true: slow for `slowSay` at least): feedback only,
    /// nothing is decided by it (rule 8).
    pub(crate) async fn ask_until(
        &self,
        profile: &str,
        kind: &str,
        payload: Object,
        overtaken: impl Fn() -> bool,
        slow: impl Fn(bool),
        limit: impl Fn() -> Option<f64>,
    ) -> Until {
        if overtaken() {
            return Until::Overtaken { asked: false };
        }
        // (The time it may not outlast, on the caller's clock, read again at each wake: Margin's quit begins later.)
        let mut bound: Option<(f64, exec::Sleep<'_>)> = None;
        let mut answer =
            self.exec.command(Command::Ask { profile: profile.to_string(), kind: kind.to_string(), payload });
        let mut changed = self.exec.changed();
        let say = self.options.borrow().slow_say;
        let paced = say.is_finite() && say > 0.0;
        let mut look = paced.then(|| self.sleep(say));
        let mut said = false;
        loop {
            let at = limit();
            // (Read again as nearly the same (two clocks read apart): the sleep set kept.)
            let kept = match (at, bound.as_ref()) {
                (Some(a), Some((t, _))) => (a - t).abs() < Self::LIMIT_SLACK,
                (None, None) => true,
                _ => false,
            };
            if !kept {
                bound = at.map(|t| (t, self.sleep((t - self.ports.now()).max(0.0))));
            }
            let woke = std::future::poll_fn(|cx| {
                if let Poll::Ready(v) = Pin::new(&mut answer).poll(cx) {
                    return Poll::Ready(Woke::Answer(v));
                }
                if let Some((_, b)) = bound.as_mut()
                    && Pin::new(b).poll(cx).is_ready()
                {
                    return Poll::Ready(Woke::Limit);
                }
                if Pin::new(&mut changed).poll(cx).is_ready() {
                    return Poll::Ready(Woke::Changed);
                }
                if let Some(l) = look.as_mut()
                    && Pin::new(l).poll(cx).is_ready()
                {
                    return Poll::Ready(Woke::Look);
                }
                Poll::Pending
            })
            .await;
            match woke {
                Woke::Answer(v) => return Until::Answered(Asked::read(&v)),
                Woke::Changed if overtaken() => {
                    // (Its wait let go first: an answer that comes now is no task's.)
                    let id = answer.id();
                    drop(answer);
                    if let Some(id) = id {
                        self.exec.command(Command::Cancel { profile: profile.to_string(), id }).await;
                    }
                    return Until::Overtaken { asked: true };
                }
                Woke::Limit => {
                    // (Its bound read again first: one that moved later since it was set (a copy that has read its
                    // request meanwhile: `ask_held`) is waited for anew, a fresh sleep for it.)
                    if limit().is_some_and(|t| t > self.ports.now() + Self::LIMIT_SLACK) {
                        bound = None;
                        continue;
                    }
                    let id = answer.id();
                    drop(answer);
                    if let Some(id) = id {
                        self.exec.command(Command::Cancel { profile: profile.to_string(), id }).await;
                    }
                    return Until::Limit;
                }
                Woke::Changed => {}
                Woke::Look => {
                    let age = self.ports.link_slow(profile);
                    let now = age.is_some_and(|a| a >= say);
                    if now != said {
                        said = now;
                        slow(now);
                    }
                    let next = match age {
                        Some(a) if a < say => say - a,
                        _ => say,
                    };
                    look = Some(self.sleep(next));
                }
            }
        }
    }

    /// A copy's request whose answer nothing needs: handed out now, in order with what the flow asks next on the same
    /// link (the socket keeps it), waited for by nothing (its answer, when it comes, let go). It ends on the link's own
    /// evidence (its reply, the link down, lost).
    pub(crate) async fn tell(&self, profile: &str, kind: &str, payload: Object) {
        let mut answer =
            self.exec.command(Command::Ask { profile: profile.to_string(), kind: kind.to_string(), payload });
        exec::begin(&mut answer).await;
    }

    /// A copy's request made from the session's queue whose answer only its own flow needs: the queue's turn given up
    /// while the copy works on it (what's queued behind goes on), taken again for what the flow does with the answer.
    pub(crate) async fn ask_aside(&self, profile: &str, kind: &str, payload: Object) -> Asked {
        let left = self.exec.leave_turn();
        let answer = self.ask(profile, kind, payload).await;
        if left {
            self.exec.rejoin().await;
        }
        answer
    }

    /// A copy's request an engine operation waits for (a window made, put in full screen, brought in front, closed):
    /// given up (cancelled, a `given up` error) once it's no longer `wanted`, judged when what the flows read changes (a
    /// pick, Margin's quit, the link down); never on a timer (the feedback's pace only paces words). Otherwise it ends on
    /// the link's evidence (its reply, the link down, lost: read past twice), and at Margin's quit no later than
    /// `quitWait` after the quit began, the engine's own bound. A request not acked yet as Margin quits isn't given up
    /// for that alone: one sent a moment before may be read the next (the merge review, 2026-11-25). Left unread
    /// `quit_unread` during the quit (`Ports::link_slow`: the age of the link's oldest request not acked), its copy is
    /// taken for stalled: given up then, and nothing more is asked of that copy at this quit (its windows go with its
    /// Safari's exit, host/close.rs `copy_window_left_parked`). The one decision taken on how slow a copy is (rule 8's
    /// exception): at Margin's quit nothing waits for a copy to catch up.
    pub(crate) async fn ask_held(
        &self,
        profile: &str,
        kind: &str,
        payload: Object,
        wanted: impl Fn() -> bool,
    ) -> Asked {
        let left = if kind == "closeWindow" { "left in the marker" } else { "given up" };
        // (Its copy found stalled at this quit already: not asked again.)
        if self.quit_at.get().is_some() && self.quit_stalled.borrow().contains(profile) {
            self.note(format!("at quit: {kind} for {profile} not asked (its copy stalled at this quit): {left}"));
            return Asked { result: None, error: Some("given up (its copy stalled at Margin's quit)".into()) };
        }
        let gone = || !wanted();
        // (At Margin's quit, as the engine's own quit decides: no longer than `quitWait` after it began, nor
        // `quit_unread` after its copy's oldest request it hasn't read.)
        let limit = || {
            let began = self.quit_at.get()?;
            let o = self.options.borrow();
            let mut at = began + o.quit_wait?;
            if let Some(age) = self.ports.link_slow(profile) {
                at = at.min(self.ports.now() - age + o.quit_unread);
            }
            Some(at)
        };
        match self.ask_until(profile, kind, payload, gone, |_| {}, limit).await {
            Until::Answered(a) => a,
            Until::Overtaken { .. } => Asked { result: None, error: Some("given up (no longer wanted)".into()) },
            Until::Limit => {
                let (wait, unread) = {
                    let o = self.options.borrow();
                    (o.quit_wait.unwrap_or(0.0), o.quit_unread)
                };
                let began = self.quit_at.get().unwrap_or(f64::NEG_INFINITY);
                if self.ports.now() < began + wait {
                    self.quit_stalled.borrow_mut().insert(profile.to_string());
                    self.note(format!(
                        "at quit: {kind} for {profile} unread by its copy for {} s (stalled): {left}, nothing more asked of it at this quit",
                        hosting::secs(unread)
                    ));
                    return Asked { result: None, error: Some("given up (its copy stalled at Margin's quit)".into()) };
                }
                self.note(format!(
                    "at quit: {kind} for {profile} unanswered after quitWait ({} s): {left}",
                    hosting::secs(wait)
                ));
                Asked { result: None, error: Some("given up (unanswered at Margin's quit)".into()) }
            }
        }
    }

    /// A library edit, made now (its requests reach the session, the library's sink, before the flow goes on).
    pub(crate) fn perform(&self, action: &str, payload: Object) -> Performed {
        self.library.perform(action, &payload)
    }

    /// An engine operation, or the Safari waker's, answered when it's over.
    pub(crate) async fn engine(&self, op: EngineOp, args: Value) -> Value {
        let command = Command::Engine { op, args: object(args) };
        self.exec.command(command).await
    }

    /// The Safari waker's operation handed out now and waited for by nothing (`closeWoken`: its own closes end on their
    /// links' evidence; one left is tried again by its poll): nothing of the session's held for a copy's answer.
    pub(crate) async fn waker_tell(&self, op: &str, args: Value) {
        let mut command = self.exec.command(Command::Waker { op: op.to_string(), args: object(args) });
        exec::begin(&mut command).await;
    }

    pub(crate) async fn waker(&self, op: &str, args: Value) -> Value {
        let command = Command::Waker { op: op.to_string(), args: object(args) };
        self.exec.command(command).await
    }

    /// A sleep (HostedSession `sleep`): a deadline the caller's timer ticks.
    pub(crate) fn sleep(&self, seconds: f64) -> exec::Sleep<'_> {
        self.exec.sleep(self.ports.now(), seconds)
    }

    /// HostedSession `wait`: `done` read at each step of `every` until true (true) or `seconds` are used up (false),
    /// the steps counted, not the clock read: the same number of looks as the Swift. Read again too as soon as what the
    /// session reads changes (`Exec::notify`: a page's new layout, a host's event), the step's rest still waited out
    /// after: a split's panes laid out 10 ms after a close were seen at the next step, 50 ms on (2026-12-06, ⌘W back to
    /// a split: 65 ms before a window moved).
    pub(crate) async fn wait(&self, seconds: f64, mut done: impl FnMut() -> bool) -> bool {
        let every = self.options.borrow().every;
        let mut left = seconds;
        let mut step = every;
        loop {
            if done() {
                return true;
            }
            if left <= 0.0 {
                return false;
            }
            let from = self.ports.now();
            // (Woken by a change with some of the step left: looked again, the rest waited; its time used up, whatever
            // woke it, the step counted, so changes never stretch the bound.)
            if let exec::Either::A(()) = exec::first_of(self.exec.changed(), self.sleep(step)).await {
                step -= self.ports.now() - from;
                if step > 0.0 {
                    continue;
                }
            }
            left -= every;
            step = every;
        }
    }
}

/// Swift's `min` (`y < x ? y : x`) and `max` (`y >= x ? y : x`), which CGFloat's arithmetic in the Swift used: the
/// same answer to the bit, a zero's sign included (Rust's `f64::min`/`max` may pick either zero).
pub(crate) fn swift_min(x: f64, y: f64) -> f64 {
    if y < x { y } else { x }
}
pub(crate) fn swift_max(x: f64, y: f64) -> f64 {
    if y >= x { y } else { x }
}
