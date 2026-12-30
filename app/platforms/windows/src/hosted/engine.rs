//! The hosting engine on Windows (the Mac's HostEngine, the part the session asks of it: margin-core session/mod.rs
//! `Command::Engine`): an app's open driven to its end across the OS's events (`super::open`), a hosted app shown
//! again, parked, given back, placed again when the page area moves; the steady state the core's reconcile driver over
//! the Windows adapter (hosting.rs). Each answer in the core's shapes (`{ shown, placed }`, `{ failed, why }`,
//! `{ placed }`). Close gives the window back as it was found (a row's close asking its app to quit is the core's close,
//! MacPro's step 7). OS-neutral over the adapter's `WinOs` and the apps' calls (`Apps`), tested against both simulated.
//!
//! Coordinates: the session's placements are the page's (CSS pixels of Margin's window's content); Windows' are
//! physical screen pixels: `Frame` turns one into the other.

use std::collections::{HashSet, VecDeque};

use margin_core::browsers;
use margin_core::geometry::Rect;
use margin_core::host::driver::{Applied, Driver, HostAdapter};
use margin_core::host::front::covers_sidebar;
use margin_core::host::layout::{self, Placement};
use margin_core::host::layout_run::{LayoutRun, LayoutStep};
use margin_core::host::show::{ShowFacts, ShowFail, ShowRun, ShowStep};
use margin_core::host::waits::Waits;
use margin_core::session::engine_op::EngineOp;
use serde_json::{Map, Value, json};

use super::close::{self, CloseOs, Closing};
use super::open::{AppRead, OpenOs, OpenRun, Outcome, Pumped, Said, minimized_window};
use crate::hosting::{Event, GaveBack, Hosting, WinHost, WinOs, WinRoute};
use margin_core::host::close::Exit;
use margin_core::host::closing::{QuitAllFacts, QuitAllRun, QuitAllStep};
use margin_core::host::exits::{Exiting, Exits, TakeBack};

/// The apps' calls an open makes (hosting/apps.rs, hosted/apps_win32.rs on Windows).
pub trait Apps {
    /// Started by its id (`shell:AppsFolder\<id>`): whether Windows took it.
    fn launch(&mut self, id: &str) -> bool;
    /// Its processes now, oldest first.
    fn instances(&mut self, id: &str) -> Vec<i64>;
    /// These processes' windows, the hosted ones left out.
    fn windows(&mut self, pids: &[i64], hosted: &[i64]) -> AppRead;
    fn held(&mut self) -> Vec<String>;
    fn minimized(&mut self, window: i64) -> Option<bool>;
    /// Asked to quit (its windows asked to close), not waited for.
    fn quit(&mut self, pid: i64);
    /// Its executable's path (the routes' identity).
    fn exe(&mut self, pid: i64) -> String;
    /// Its process's start, in seconds (None: not read, or none runs as it).
    fn started(&mut self, pid: i64) -> Option<f64>;
    /// The window's own process (a packaged app's frame is ApplicationFrameHost's, not the app's).
    fn owner(&mut self, window: i64) -> Option<u32>;
    /// The window still open; its close button pressed (`WM_CLOSE`: posted); its process still running.
    fn window_open(&mut self, window: i64) -> bool;
    fn press(&mut self, window: i64) -> bool;
    fn runs(&mut self, pid: i64) -> bool;
    /// Its app asks something now: a dialog the window owns is up, the window disabled under it.
    fn asking(&mut self, window: i64) -> bool;
    /// Chrome's and Edge's top-level windows now (chromium.rs `Candidate`s: the binder's read).
    fn browser_windows(&mut self) -> Vec<crate::chromium::Candidate>;
    /// A browser window's top band (its tab strip and toolbar, a popup's title and address): pixels from its visible
    /// frame's top to its page's. None: not read.
    fn band(&mut self, window: i64) -> Option<f64>;
}

/// Margin's window's content on the screen: its top left (physical pixels) and its scale (pixels per CSS pixel).
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Frame {
    pub x: f64,
    pub y: f64,
    pub scale: f64,
}

impl Default for Frame {
    fn default() -> Self {
        Frame { x: 0.0, y: 0.0, scale: 1.0 }
    }
}

impl Frame {
    /// A page rect on the screen, at whole pixels.
    pub fn to_screen(&self, r: &Rect) -> Rect {
        let (x0, y0) = ((self.x + r.x * self.scale).round(), (self.y + r.y * self.scale).round());
        let (x1, y1) =
            ((self.x + (r.x + r.width) * self.scale).round(), (self.y + (r.y + r.height) * self.scale).round());
        Rect::new(x0, y0, x1 - x0, y1 - y0)
    }
    /// A screen rect in the page's coordinates.
    pub fn to_page(&self, r: &Rect) -> Rect {
        let s = if self.scale > 0.0 { self.scale } else { 1.0 };
        Rect::new((r.x - self.x) / s, (r.y - self.y) / s, r.width / s, r.height / s)
    }
}

/// A rect as the session writes it (`[x, y, w, h]`).
fn rect_of(v: Option<&Value>) -> Option<Rect> {
    let a = v?.as_array()?;
    let n = |i: usize| a.get(i).and_then(Value::as_f64);
    Some(Rect::new(n(0)?, n(1)?, n(2)?, n(3)?))
}

/// Whether a browser's pages are hosted on Windows (app/engines/browsers).
pub fn hosts_browser(id: &str) -> bool {
    browsers::get(id).is_some_and(|b| b.windows.is_some())
}

/// A placement as the session sends it (`{ page, area, display, token? }`).
pub fn placement_of(v: Option<&Value>) -> Option<Placement> {
    let o = v?.as_object()?;
    Some(Placement {
        page: rect_of(o.get("page"))?,
        area: rect_of(o.get("area")).unwrap_or(Rect::ZERO),
        display: rect_of(o.get("display")).unwrap_or(Rect::ZERO),
    })
}

/// A log line with each browser window's host id in it as the log says hosts (margin-core `host_id::logged`: never a
/// profile's id): `edge:p-…` becomes `edge:p<number>`; apps' ids and the rest as they are.
pub fn said(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    'scan: while !rest.is_empty() {
        let at_word = out.chars().last().is_none_or(|c| !c.is_alphanumeric());
        for id in margin_core::browsers::ALL.iter().map(|b| b.id) {
            if at_word && let Some(tail) = rest.strip_prefix(id).and_then(|r| r.strip_prefix(':')) {
                let its = id.len() + 1;
                let n = tail
                    .find(|c: char| !(c.is_ascii_alphanumeric() || c == '-' || c == '_' || c == '#'))
                    .unwrap_or(tail.len());
                out.push_str(&margin_core::session::host_id::logged(&rest[..its + n]));
                rest = &tail[n..];
                continue 'scan;
            }
        }
        let c = rest.chars().next().unwrap_or_default();
        out.push(c);
        rest = &rest[c.len_utf8()..];
    }
    out
}

/// How the log says a give-back: a browser window's as its copy's close (never its link's profile id).
pub fn back_said(back: &GaveBack) -> String {
    match back {
        GaveBack::CloseByCopy { window_id, .. } => format!("closed by its copy (its window {window_id})"),
        other => format!("{other:?}"),
    }
}

/// An app's id from its host id (`app:<id>`).
pub fn app_id(host: &str) -> Option<&str> {
    host.strip_prefix("app:").filter(|id| !id.is_empty())
}

/// What the engine tells the shell after a call (the session's inputs, Margin's window's own steps, log lines).
#[derive(Clone, Debug, PartialEq)]
pub enum Told {
    /// A session input (`hostEvent`, `keysHeld`).
    Input(Value),
    MinimizeMargin,
    MaximizeMargin,
    /// A browser window Margin made, given back: closed by its copy (`closeWindow`).
    CloseWindow {
        profile: String,
        window_id: i64,
    },
    /// A browser window wanted of the session (its `requestWindow`: the profile's copy makes it); its answer comes back
    /// through `window_answer`.
    AskWindow {
        host: String,
        profile: String,
        role: String,
        /// The web item whose own window it is (`Options::item_windows`), if it's one.
        item: Option<String>,
        /// For a parked open: made in the background (never the keys or the screen).
        parked: bool,
    },
    Line {
        warn: bool,
        text: String,
    },
}

/// The engine's state the open's runs act on (apart from the open itself, so both can be borrowed).
/// What writes the crash marker as a window is taken (`Parts::journal`).
pub type Journal<O, A> = Box<dyn FnMut(&Parts<O, A>)>;

pub struct Parts<O: WinOs, A: Apps> {
    pub hosting: Hosting<O>,
    pub driver: Driver,
    pub apps: A,
    pub waits: Waits,
    pub frame: Frame,
    /// The page area (the page's coordinates) the shown host is placed at; None: not measured.
    pub placement: Option<Placement>,
    /// The host shown now.
    pub shown: Option<String>,
    pub told: Vec<Told>,
    /// Hosted items' own windows (a sign-in page's, margin-core session/tab_opened.rs `own_window`): each host's, kept
    /// above Margin's window while it's shown, hidden while it isn't; and those still looked for by their evidence.
    pub own: Vec<(String, i64)>,
    pub own_asks: Vec<OwnAsk>,
    /// Several hosts shown at once in Margin's window (a split's panes: `setLayout`), each at its rect (page points);
    /// None: one shown alone at the page area (`shown`).
    pub layout: Option<WinLayout>,
    /// Each host's app process (its window's own may be another's: a packaged app's frame), and the open's app's
    /// processes as last read (the window events heard from them meanwhile).
    pub app_pids: std::collections::HashMap<String, i64>,
    /// The hosts whose app Margin started (their close quits it), the apps Margin started (pids), and those asked to
    /// quit so far (Margin's quit asks each once).
    pub launched: std::collections::HashSet<String>,
    pub launched_pids: Vec<i64>,
    pub asked: Vec<i64>,
    /// The apps a row's close asked to quit (margin-core exits.rs): their exits heard, overdue, taken back, waited for
    /// by the next open of their app.
    pub exits: Exits,
    /// The windows a row's close left to the person (revealed, its question unanswered): each one's host, window, app
    /// process, whether Margin started its app and that launch's start; finished when it closes (`look_left`).
    pub left: Vec<(String, i64, i64, bool, Option<f64>)>,
    pub live: Vec<i64>,
    /// The crash marker written before a window is changed (the runner's: hosted/win32.rs `marker_of`): called with
    /// every host and own window Margin holds now, each time one is taken (never after its window was touched).
    pub journal: Option<Journal<O, A>>,
    now: f64,
}

/// The open under way: the command it answers, its host, its Margin window and item (whether it's still wanted), the
/// one shown before it.
struct Pending {
    command: u64,
    host: String,
    app: String,
    window: i64,
    item: String,
    run: OpenRun,
    previous: Option<String>,
    /// A reopen of a host whose window went (the core's bring-in Start): the window found adopted onto it; none, its
    /// item closed.
    reopen: bool,
}

/// A browser window's open (Chrome's or Edge's): its copy makes a window for Margin, found by the mark in its title.
struct BrowserOpen {
    command: u64,
    host: String,
    profile: String,
    role: String,
    /// The web item whose own window it is, if it's one.
    own: Option<String>,
    window: i64,
    item: String,
    /// Opened parked (`open { parked: true }`: a new tab opened in the background): hosted and hidden, never shown.
    parked: bool,
    stage: BrowserStage,
}

/// What a browser window the copy made is found by: Margin's mark in its title (a window made at Margin's new-tab
/// page), or an item's popup's bounds and title (made around the item's own tab: chromium.rs `bind_popup`).
#[derive(Clone, Debug)]
enum Evidence {
    Mark(String),
    Popup(crate::chromium::PopupEvidence),
}

/// A popup's evidence from the copy's answer (`{ type: "popup", bounds: { left, top, width, height }, title? }`,
/// DIPs): None when it isn't one, or its bounds aren't whole.
fn popup_evidence(answer: &Value) -> Option<crate::chromium::PopupEvidence> {
    if answer.get("type").and_then(Value::as_str) != Some("popup") {
        return None;
    }
    let b = answer.get("bounds")?;
    let n = |k: &str| b.get(k).and_then(Value::as_f64).filter(|v| v.is_finite());
    // (The session's reply writes `x`/`y`; the copy's own answer `left`/`top`.)
    let bounds = Rect::new(n("x").or_else(|| n("left"))?, n("y").or_else(|| n("top"))?, n("width")?, n("height")?);
    if bounds.width <= 0.0 || bounds.height <= 0.0 {
        return None;
    }
    let title =
        answer.get("title").and_then(Value::as_str).filter(|t| !t.is_empty()).map(|t| t.chars().take(512).collect());
    Some(crate::chromium::PopupEvidence { bounds, title })
}

/// Several hosts shown at once (a split's panes), each at its rect in the page's points; `focused` has the keys.
#[derive(Clone, Debug, Default, PartialEq)]
pub struct WinLayout {
    pub rects: Vec<(String, Rect)>,
    pub focused: String,
}

impl WinLayout {
    fn rect_of(&self, id: &str) -> Option<Rect> {
        self.rects.iter().find(|(h, _)| h == id).map(|(_, r)| *r)
    }
}

/// A layout being applied (`setLayout`): margin-core's run (host/layout_run.rs) walked, each host's spec (its target as
/// the session wrote it, its rect), the hosts' answers so far, an open of one of its hosts waited for.
struct LayoutJob {
    command: u64,
    run: LayoutRun,
    specs: Vec<(String, Map<String, Value>, Rect)>,
    focused: Option<String>,
    shown: Vec<String>,
    last: Option<bool>,
    count: Option<usize>,
    waiting: Option<String>,
}

/// The command a layout's own open of one of its hosts is answered as (never one of the session's).
const LAYOUT_OPEN: u64 = u64::MAX - 7;

/// A host's id from the session's target (`{ kind, bundle }`, `{ kind, profile, role, item? }`).
fn host_of_target(t: &Value) -> String {
    let s = |k: &str| t.get(k).and_then(Value::as_str).unwrap_or("");
    match s("kind") {
        "app" => format!("app:{}", s("bundle")),
        kind => match t.get("item").and_then(Value::as_str).filter(|i| !i.is_empty()) {
            Some(item) => format!("{kind}:{}@{item}", s("profile")),
            // (Chrome's and Edge's preview card: the profile's card popup, `<browser>:<profile>#card`.)
            None if s("role") == "card" => format!("{kind}:{}#card", s("profile")),
            None => format!("{kind}:{}", s("profile")),
        },
    }
}

/// A hosted item's own window still looked for: its host, what it's found by, until when.
#[derive(Clone, Debug)]
pub struct OwnAsk {
    host: String,
    evidence: crate::chromium::PopupEvidence,
    until: f64,
}

enum BrowserStage {
    /// The session to be asked for the window.
    Ask,
    /// Asked: the browsers' windows there before it, and how long its answer is waited for.
    Asked { before: HashSet<i64>, until: f64 },
    /// Its answer (the copy's window id and the mark), and the browser's main process (the copy's hello's).
    Answered { before: HashSet<i64>, answer: Value, root: Option<u32> },
    /// Its window looked for by its mark until `until` (its title has it once its page is drawn).
    Binding { before: HashSet<i64>, evidence: Evidence, root: Option<u32>, window_id: i64, until: f64 },
}

/// How long the session's window ask is waited for (its copy's own ask has its rules, this caps it), and its window
/// looked for by its mark once it's made (docs/HOSTED-WINDOWS-CHROMIUM.md §4.4: 5 s).
const ASK_WAIT: f64 = 30.0;
const BIND_WAIT: f64 = 5.0;

/// A browser open's pump: waiting (until), or over (the command and its answer).
enum BrowserPumped {
    Wait(Box<BrowserOpen>, f64),
    Over(u64, Value),
}

pub struct Engine<O: WinOs, A: Apps> {
    pub parts: Parts<O, A>,
    open: Option<Pending>,
    browser_open: Option<BrowserOpen>,
    /// The closes under way (the command each answers; None: Margin's quit's), and Margin's quit.
    closes: Vec<(Option<u64>, Closing)>,
    quitting: Option<QuitAllRun>,
    /// Opens asked while another is under way: started once it's over.
    queued: VecDeque<(u64, Map<String, Value>)>,
    /// Layouts asked (`setLayout`), one applied at a time.
    layouts: VecDeque<(u64, Map<String, Value>)>,
    layout_job: Option<LayoutJob>,
    /// Minimized windows asked back (`restore`: a card's click): the command each answers, the window, and until when
    /// it's waited for (the open's window wait).
    restores: Vec<(u64, i64, f64)>,
}

/// What the shell does after a pump: the answers to send, and when to look again (None: at the next event only), with
/// the pace meanwhile (the keys').
#[derive(Clone, Debug, Default, PartialEq)]
pub struct After {
    pub answers: Vec<(u64, Value)>,
    pub until: Option<f64>,
    pub every: Option<f64>,
}

impl<O: WinOs, A: Apps> Parts<O, A> {
    /// A minimized window Windows would restore for Margin: there, minimized, its process (a packaged app's frame's)
    /// not above Margin's integrity (Windows refuses Margin's calls on an elevated app's windows).
    fn restorable(&mut self, window: i64) -> bool {
        self.apps.minimized(window) == Some(true)
            && self.apps.owner(window).is_some_and(|pid| self.hosting.os.higher_integrity(pid) != Some(true))
    }

    /// The crash marker written now, before anything's done to the window just taken (`journal`).
    fn journal(&mut self) {
        if let Some(mut f) = self.journal.take() {
            f(self);
            self.journal = Some(f);
        }
    }

    fn line(&mut self, text: impl Into<String>) {
        self.told.push(Told::Line { warn: false, text: text.into() });
    }

    /// A browser window Margin made, given back: its copy asked to close it.
    fn closed_by_copy(&mut self, back: &GaveBack) {
        if let GaveBack::CloseByCopy { link, window_id } = back {
            self.told.push(Told::CloseWindow { profile: link.clone(), window_id: *window_id });
        }
    }

    /// A host's id changed (Expand: the card's popup now the item's own): its window, place, order and process kept,
    /// the layout's and the shown one's names with it. False: no such host, or the new id taken.
    pub fn rename(&mut self, from: &str, to: &str) -> bool {
        if from == to || to.is_empty() || self.is_hosted(to) {
            return false;
        }
        let Some(h) = self.hosting.hosts.iter_mut().find(|h| h.id == from) else { return false };
        h.id = to.to_string();
        if self.shown.as_deref() == Some(from) {
            self.shown = Some(to.to_string());
        }
        if let Some(l) = &mut self.layout {
            for (id, _) in l.rects.iter_mut().filter(|(id, _)| id == from) {
                *id = to.to_string();
            }
            if l.focused == from {
                l.focused = to.to_string();
            }
        }
        for (id, _) in self.own.iter_mut().filter(|(id, _)| id == from) {
            *id = to.to_string();
        }
        for id in self.hosting.front.iter_mut().filter(|id| *id == from) {
            *id = to.to_string();
        }
        if let Some(pid) = self.app_pids.remove(from) {
            self.app_pids.insert(to.to_string(), pid);
        }
        self.driver.shown(to);
        self.line(format!("host: {from} is {to} now (the same window)"));
        true
    }

    fn host_of(&self, window: i64) -> Option<String> {
        self.hosting.hosts.iter().find(|h| h.window == window).map(|h| h.id.clone())
    }

    fn window_of(&self, host: &str) -> Option<i64> {
        self.hosting.hosts.iter().find(|h| h.id == host).map(|h| h.window)
    }

    pub fn is_hosted(&self, host: &str) -> bool {
        self.hosting.hosts.iter().any(|h| h.id == host)
    }

    /// The one shown parked (nothing shown from now).
    fn retire(&mut self) -> bool {
        if let Some(s) = self.shown.take() {
            self.hosting.set_rect(&s, None);
        }
        // (A layout's other hosts too: one shown alone now.)
        if let Some(l) = self.layout.take() {
            for (id, _) in l.rects {
                self.hosting.set_rect(&id, None);
            }
        }
        self.hosting.front.clear();
        true
    }

    /// Whether `host` can be shown again now: still hosted, parked, nothing shown.
    fn ready_again(&self, host: Option<&str>) -> bool {
        host.is_some_and(|h| self.shown.is_none() && self.hosting.hosts.iter().any(|x| x.id == h && x.rect.is_none()))
    }

    /// Shown at the page area: the adapter's placing through the core's driver (its budgets started again: a show), read
    /// back; not at it, whether it covers the sidebar's share (the core's rule).
    fn place(&mut self, window: i64) -> (bool, bool) {
        let (Some(id), Some(p)) = (self.host_of(window), self.placement) else { return (false, false) };
        let rect = self.frame.to_screen(&self.page_of(&id, &p));
        self.hosting.set_rect(&id, Some(rect));
        self.driver.shown(&id);
        self.settle();
        let placed = self.hosting.situation(&id).at_page == Some(true);
        let covers = !placed && {
            let (pid, margin) =
                (self.hosting.hosts.iter().find(|h| h.id == id).map_or(0, |h| h.pid), self.hosting.margin);
            let bounds = self.frame.to_page(&self.hosting.os.facts(window, pid, margin).bounds);
            covers_sidebar(&bounds, &p, self.waits.sidebar_cover)
        };
        (placed, covers)
    }

    /// A host's page on the screen's terms (page points): the page area, or for a covered window below the core's strip
    /// (host/layout.rs `covered_strip`, its room the placement's: the page's top less its content's). A placement
    /// already below the strip (the page's own, told the band) has room for the band: the same page.
    fn page_of(&self, id: &str, p: &Placement) -> Rect {
        let base = self.layout.as_ref().and_then(|l| l.rect_of(id)).unwrap_or(p.page);
        self.page_at(id, base, p)
    }

    /// A host's page at `base` (the page area, or its pane's rect), below the covered strip as `page_of` says (its
    /// room the base's own top less the content's).
    fn page_at(&self, id: &str, base: Rect, p: &Placement) -> Rect {
        let band = self.hosting.hosts.iter().find(|h| h.id == id && h.route == WinRoute::Covered).map(|h| h.insets.top);
        match band {
            Some(px) => {
                let scale = if self.frame.scale > 0.0 { self.frame.scale } else { 1.0 };
                let strip = layout::covered_strip(px / scale, base.y - p.area.y);
                layout::below_strip(&base, strip)
            }
            None => base,
        }
    }

    /// One of a layout's hosts at its rect (page points): shown there (from parked too), placed by the driver.
    fn place_at(&mut self, id: &str, rect: Rect) -> bool {
        let Some(p) = self.placement else { return false };
        if !self.is_hosted(id) {
            return false;
        }
        let page = self.page_at(id, rect, &p);
        let screen = self.frame.to_screen(&page);
        let band = self.hosting.hosts.iter().find(|h| h.id == id).map(|h| (h.route, h.insets.top));
        self.line(format!(
            "host: {id}: at its pane {},{} {}x{} (its page {},{} {}x{}; {band:?}; page area top {}, content top {})",
            rect.x, rect.y, rect.width, rect.height, page.x, page.y, page.width, page.height, p.page.y, p.area.y
        ));
        self.hosting.set_rect(id, Some(screen));
        self.driver.shown(id);
        self.settle();
        true
    }

    /// Every host shown now (a layout's, or the one alone) placed again where it goes (Margin's window moved, its page
    /// area changed).
    fn place_visible(&mut self) {
        let Some(p) = self.placement else { return };
        let ids: Vec<String> = match &self.layout {
            Some(l) => l.rects.iter().map(|(id, _)| id.clone()).collect(),
            None => self.shown.iter().cloned().collect(),
        };
        for id in ids {
            let rect = self.frame.to_screen(&self.page_of(&id, &p));
            self.hosting.set_rect(&id, Some(rect));
        }
        self.settle();
    }

    /// Every correction the driver makes now, until settled (a few at most).
    fn settle(&mut self) {
        self.hosting.at(self.now);
        self.hosting.observe();
        self.replacements();
        for _ in 0..8 {
            let Some((host, c, applied)) = self.driver.reconcile(self.now, &mut self.hosting) else { break };
            if let Applied::Failed(why) = &applied {
                self.line(format!("host: {host}: {} → {why}", c.text()));
            }
            // (Held: every pass would be held too until the hold ends, when the next look makes it: `held_until`.)
            if self.driver.guard.held_until(self.now).is_some() {
                break;
            }
        }
    }

    /// A shown host's window hidden (not minimized) or gone: its app's main window now, if another, is its replacement
    /// (the core adopts it: an app that replaces its window, a packaged app's first frame swapped for its own).
    fn replacements(&mut self) {
        let margin = self.hosting.margin;
        let hosted: Vec<i64> = self.hosting.hosts.iter().map(|h| h.window).collect();
        for i in 0..self.hosting.hosts.len() {
            let (id, window, pid, shown, placed) = {
                let h = &self.hosting.hosts[i];
                (h.id.clone(), h.window, h.pid, h.rect.is_some(), h.placed)
            };
            let f = self.hosting.os.facts(window, pid, margin);
            // (Hidden as a show begins, not placed since: Margin's own park, about to be undone; not its app's doing.)
            let parked_by_margin = f.exists && !f.visible && !placed;
            let lost = !parked_by_margin && (!f.exists || (!f.visible && !f.minimized));
            let mut found = None;
            if shown
                && lost
                && let Some(app) = app_id(&id)
            {
                let pids = self.apps.instances(app);
                let read = self.apps.windows(&pids, &hosted);
                let main = read.listed.iter().find(|(w, minimized)| !minimized && *w != window).map(|(w, _)| *w);
                found = main.and_then(|w| Some((w, self.apps.owner(w)?)));
            }
            if let Some((w, _)) = found
                && self.hosting.hosts[i].replacement != found
            {
                self.line(format!("host: {id}: its window {window:#x} replaced by its app's {w:#x}"));
            }
            self.hosting.hosts[i].replacement = found;
        }
    }

    fn keep_out(&mut self, window: i64) {
        if let Some(id) = self.host_of(window) {
            self.hosting.set_rect(&id, None);
        }
    }

    /// Given back (its first open: nothing of it kept), or parked.
    fn give_up(&mut self, window: i64, close: bool) {
        let Some(id) = self.host_of(window) else { return };
        if close {
            let back = self.hosting.give_back(&id);
            self.closed_by_copy(&back);
            self.forget(&id);
            self.line(format!("host: {id} given back: {}", back_said(&back)));
        } else {
            self.hosting.set_rect(&id, None);
        }
        if self.shown.as_deref() == Some(id.as_str()) {
            self.shown = None;
        }
    }

    /// Nothing kept of a host given back or gone.
    fn forget(&mut self, id: &str) {
        self.driver.forget(id);
        self.app_pids.remove(id);
        if self.shown.as_deref() == Some(id) {
            self.shown = None;
        }
        // (Its pane in a layout goes with it: the same app hosted again under its id is never placed at that pane, and a
        // layout with no pane left is none. A pane left keeps its rect until the core lays it out again.)
        if let Some(l) = &mut self.layout {
            l.rects.retain(|(r, _)| r != id);
            if l.rects.is_empty() {
                self.layout = None;
            }
        }
    }

    /// A window-mode show of a host already hosted (the core's `ShowRun`, its steps done at once).
    fn show(&mut self, host: &str, is_new: bool, retrying: bool) -> Result<bool, (&'static str, String, bool)> {
        let Some(window) = self.window_of(host) else {
            return Err(("window", format!("{host} isn't hosted"), false));
        };
        // (Shown already: placed again at the page area; one of a layout's (the focused pane, the card just made an
        // item's own) shown alone from it, the others parked, never itself hidden first.)
        if self.shown.as_deref() == Some(host) {
            if let Some(l) = self.layout.take() {
                for (id, _) in l.rects.iter().filter(|(id, _)| id != host) {
                    self.hosting.set_rect(id, None);
                }
                self.hosting.front.clear();
            }
            return Ok(self.place(window).0);
        }
        let previous = self.shown.clone();
        let mut run = ShowRun::new(is_new, retrying, previous.is_some());
        let mut facts = ShowFacts::default();
        loop {
            facts.previous_ready = self.ready_again(previous.as_deref());
            match run.next(&facts) {
                ShowStep::Retire => facts.retired = Some(self.retire()),
                ShowStep::MoveIn => facts.moved_in = Some(true),
                ShowStep::Place => facts.placed = Some(self.place(window)),
                ShowStep::KeepOut { show_previous } => {
                    self.keep_out(window);
                    return Err((ShowFail::Place.name(), "not fitted, over Margin's sidebar".into(), show_previous));
                }
                ShowStep::Shown { placed } => {
                    self.shown = Some(host.to_string());
                    return Ok(placed);
                }
                ShowStep::GiveUp { step, close, show_previous } => {
                    self.give_up(window, close);
                    return Err((step.name(), format!("{host}: its show failed"), show_previous));
                }
            }
        }
    }

    /// The one shown before shown again after a failed show (a retry: it never shows another again).
    fn show_previous(&mut self, previous: Option<&str>) {
        let Some(p) = previous.filter(|p| self.ready_again(Some(p))) else { return };
        let p = p.to_string();
        match self.show(&p, false, true) {
            Ok(_) => self.line(format!("host: {p} shown again")),
            Err((step, why, _)) => self.line(format!("host: {p} not shown again ({step}: {why})")),
        }
    }
}

/// A close's steps over the engine's parts.
struct Closer<'a, O: WinOs, A: Apps> {
    p: &'a mut Parts<O, A>,
}

impl<O: WinOs, A: Apps> CloseOs for Closer<'_, O, A> {
    fn now(&self) -> f64 {
        self.p.now
    }
    fn give_back(&mut self, host: &str) {
        let back = self.p.hosting.give_back(host);
        self.p.closed_by_copy(&back);
        if self.p.shown.as_deref() == Some(host) {
            self.p.shown = None;
        }
        self.p.line(format!("host: {host} given back ({})", back_said(&back)));
    }
    fn open(&mut self, window: i64) -> bool {
        self.p.apps.window_open(window)
    }
    fn press(&mut self, window: i64) -> bool {
        self.p.apps.press(window)
    }
    fn ask_quit(&mut self, pid: i64) {
        self.p.apps.quit(pid)
    }
    fn runs(&mut self, pid: i64) -> bool {
        self.p.apps.runs(pid)
    }
    fn reveal(&mut self, host: &str, window: i64) -> bool {
        let came = self.p.hosting.reveal(host, window);
        if self.p.shown.as_deref() == Some(host) {
            self.p.shown = None;
        }
        self.p.line(format!("host: {host} revealed ({}): the person answers", if came { "in front" } else { "not" }));
        came
    }
    fn asking(&mut self, window: i64) -> bool {
        self.p.apps.asking(window)
    }
}

/// The open's runs over the engine's parts.
struct Ctx<'a, O: WinOs, A: Apps> {
    p: &'a mut Parts<O, A>,
    app: &'a str,
    host: &'a str,
    wanted: bool,
    previous: Option<&'a str>,
}

impl<O: WinOs, A: Apps> OpenOs for Ctx<'_, O, A> {
    fn now(&self) -> f64 {
        self.p.now
    }
    fn wanted(&self) -> bool {
        self.wanted
    }
    fn live(&mut self) -> Vec<i64> {
        let live = self.p.apps.instances(self.app);
        self.p.live.clone_from(&live);
        live
    }
    fn held(&mut self) -> Vec<String> {
        self.p.apps.held()
    }
    fn launch(&mut self) -> bool {
        self.p.apps.launch(self.app)
    }
    fn windows(&mut self, pids: &[i64]) -> AppRead {
        let hosted: Vec<i64> = self.p.hosting.hosts.iter().map(|h| h.window).collect();
        self.p.apps.windows(pids, &hosted)
    }
    fn minimized(&mut self, window: i64) -> Option<bool> {
        self.p.apps.minimized(window)
    }
    fn restorable(&mut self, window: i64) -> bool {
        self.p.restorable(window)
    }
    fn pid_hosted(&self, pid: i64) -> bool {
        self.p.app_pids.values().any(|p| *p == pid)
    }
    fn host(&mut self, window: i64, pid: i64, _launched_by_margin: bool) -> Result<(), String> {
        let exe = self.p.apps.exe(pid);
        let owner = self.p.apps.owner(window).unwrap_or(u32::try_from(pid).unwrap_or(0));
        // (Given back as it was found, whoever started it, until the core's close (MacPro's step 7) says which apps a
        // close quits.)
        // (A reopen: the window its app made again adopted onto the host it replaces.)
        if self.p.is_hosted(self.host) && self.p.hosting.window_gone(self.host) {
            self.p.hosting.adopt(self.host, window, owner);
            self.p.app_pids.insert(self.host.to_string(), pid);
            self.p.journal();
            return Ok(());
        }
        let h = WinHost::new(self.host, window, owner, exe, WinRoute::Window);
        self.p
            .hosting
            .host(h)
            .map(|()| {
                self.p.app_pids.insert(self.host.to_string(), pid);
                // (In the marker before its window is placed, parked or its taskbar button taken.)
                self.p.journal();
            })
            .map_err(|r| match r {
                crate::hosting::Refusal::Elevated => {
                    "it runs as administrator: Windows refuses Margin's calls on it".into()
                }
                crate::hosting::Refusal::AlreadyHosted => "it's hosted already".into(),
            })
    }
    fn has_previous(&self) -> bool {
        self.previous.is_some()
    }
    fn previous_ready(&self) -> bool {
        self.p.ready_again(self.previous)
    }
    fn retire(&mut self) -> bool {
        self.p.retire()
    }
    fn place(&mut self, window: i64) -> (bool, bool) {
        self.p.place(window)
    }
    fn keep_out(&mut self, window: i64) {
        self.p.keep_out(window)
    }
    fn give_up(&mut self, window: i64, close: bool) {
        self.p.give_up(window, close)
    }
    fn quit(&mut self, pid: i64) {
        self.p.apps.quit(pid)
    }
}

impl<O: WinOs, A: Apps> Engine<O, A> {
    pub fn new(hosting: Hosting<O>, apps: A) -> Self {
        Engine {
            parts: Parts {
                hosting,
                driver: Driver::new(),
                apps,
                waits: Waits::default(),
                frame: Frame::default(),
                placement: None,
                shown: None,
                told: Vec::new(),
                own: Vec::new(),
                own_asks: Vec::new(),
                journal: None,
                layout: None,
                app_pids: Default::default(),
                live: Vec::new(),
                launched: Default::default(),
                launched_pids: Vec::new(),
                asked: Vec::new(),
                exits: Exits::default(),
                left: Vec::new(),
                now: 0.0,
            },
            open: None,
            browser_open: None,
            queued: VecDeque::new(),
            layouts: VecDeque::new(),
            layout_job: None,
            closes: Vec::new(),
            quitting: None,
            restores: Vec::new(),
        }
    }

    pub fn shown(&self) -> Option<&str> {
        self.parts.shown.as_deref()
    }

    /// An open is under way.
    pub fn opening(&self) -> bool {
        self.open.is_some() || self.browser_open.is_some()
    }

    /// The session's answer to a browser window's ask (`requestWindow`'s `{ id, bounds, mark }`, null: none made), and
    /// the browser's main process (its copy's hello's pid, None: unknown).
    pub fn window_answer(&mut self, now: f64, host: &str, answer: &Value, root: Option<u32>) {
        self.parts.now = now;
        let Some(b) = self.browser_open.as_mut().filter(|b| b.host == host) else { return };
        if let BrowserStage::Asked { before, .. } = &mut b.stage {
            let before = std::mem::take(before);
            b.stage = BrowserStage::Answered { before, answer: answer.clone(), root };
        }
    }

    /// What it told since the last call.
    pub fn take_told(&mut self) -> Vec<Told> {
        std::mem::take(&mut self.parts.told)
    }

    /// When the loop guard's per-second hold in force ends (None: none at the last look): a correction it held is made
    /// by a look then, which nothing else may bring (the guard's own word: wait for it, never ask again at once).
    pub fn held_until(&self) -> Option<f64> {
        self.parts.driver.guard.held_until(self.parts.now)
    }

    /// One of the session's engine operations: its answer now, or None (an open: answered by a later pump).
    pub fn op(&mut self, now: f64, command: u64, op: EngineOp, args: &Map<String, Value>) -> Option<Value> {
        self.parts.now = now;
        let host = || args.get("host").and_then(Value::as_str).unwrap_or("").to_string();
        Some(match op {
            EngineOp::Open => {
                self.queued.push_back((command, args.clone()));
                return None;
            }
            EngineOp::Show => {
                let host = host();
                match self.parts.show(&host, false, false) {
                    Ok(placed) => json!({ "shown": host, "placed": placed }),
                    Err((step, why, previous)) => {
                        let before = self.parts.shown.clone();
                        if previous {
                            self.parts.show_previous(before.as_deref());
                        }
                        json!({ "failed": step, "why": why })
                    }
                }
            }
            // (A hosted item's own window, a sign-in page's: looked for at the next looks, then kept with its item.)
            EngineOp::OwnWindow => {
                let ask = args.get("bounds").and_then(|b| {
                    let n = |k: &str| b.get(k).and_then(Value::as_f64).filter(|v| v.is_finite());
                    Some(Rect::new(n("x")?, n("y")?, n("width")?, n("height")?))
                });
                if let Some(bounds) = ask.filter(|b| b.width > 0.0 && b.height > 0.0) {
                    let title = args.get("title").and_then(Value::as_str).filter(|t| !t.is_empty()).map(str::to_string);
                    let evidence = crate::chromium::PopupEvidence { bounds, title };
                    self.parts.own_asks.push(OwnAsk { host: host(), evidence, until: now + BIND_WAIT });
                    self.look(now, false);
                }
                json!({})
            }
            // (The card's popup taken as the new item's own (Expand in place): the same window under the item's id,
            // nothing moved or asked of Windows.)
            EngineOp::Rename => {
                let s = |k: &str| args.get(k).and_then(Value::as_str).unwrap_or("").to_string();
                let renamed = self.parts.rename(&s("from"), &s("to"));
                json!({ "renamed": renamed })
            }
            EngineOp::ParkShown => {
                if let Some(s) = self.parts.shown.clone() {
                    let why = args.get("why").and_then(Value::as_str).unwrap_or("");
                    self.parts.line(format!("host: {s} parked ({why})"));
                    self.parts.retire();
                }
                json!({})
            }
            EngineOp::Close => {
                let host = host();
                let Some(c) = self.closing(&host, Exit::Watched) else { return Some(json!({})) };
                self.closes.push((Some(command), c));
                return None;
            }
            EngineOp::PageRectChanged => {
                if let Some(p) = placement_of(args.get("placement")) {
                    self.parts.placement = Some(p);
                }
                if let Some(l) = &mut self.parts.layout {
                    // (A split's panes as the page lays them out now (the session's `rects`: `[host, x, y, w, h]`, page
                    // points), turned or resized: each window at its pane again.)
                    for row in args.get("rects").and_then(Value::as_array).into_iter().flatten() {
                        let n = |i: usize| row.get(i).and_then(Value::as_f64);
                        let (Some(host), Some(x), Some(y), Some(w), Some(h)) =
                            (row.get(0).and_then(Value::as_str), n(1), n(2), n(3), n(4))
                        else {
                            continue;
                        };
                        for (id, r) in l.rects.iter_mut().filter(|(id, _)| id == host) {
                            let _ = id;
                            *r = Rect::new(x, y, w, h);
                        }
                    }
                    self.parts.place_visible();
                    return Some(json!({ "placed": true }));
                }
                let window = self.parts.shown.clone().and_then(|s| self.parts.window_of(&s));
                let placed = window.is_some_and(|w| self.parts.place(w).0);
                json!({ "placed": placed })
            }
            EngineOp::Prepare => json!({ "failed": "window", "why": "Windows makes nothing ready out of sight" }),
            EngineOp::SetLayout => {
                self.layouts.push_back((command, args.clone()));
                return None;
            }
            EngineOp::Start => json!({ "started": false }),
            // (The minimized card's click, core session/minimized.rs: its app's minimized window restored, then waited
            // for (IsIconic false), the open's window wait at most; the session's show that follows hosts it.)
            EngineOp::Restore => {
                let target = args.get("target");
                let s = |k: &str| target.and_then(|t| t.get(k)).and_then(Value::as_str).unwrap_or("").to_string();
                let bundle = s("bundle");
                if s("kind") != "app" || bundle.is_empty() {
                    return Some(json!({ "restored": false, "why": "only an app's window is restored on Windows" }));
                }
                let pids = self.parts.apps.instances(&bundle);
                let hosted: Vec<i64> = self.parts.hosting.hosts.iter().map(|h| h.window).collect();
                let read = self.parts.apps.windows(&pids, &hosted);
                let Some(window) = minimized_window(&read) else {
                    self.parts.line(format!("host: app:{bundle}: asked back, none of its windows is minimized"));
                    return Some(json!({ "restored": false, "why": "none of its windows is minimized" }));
                };
                if !self.parts.restorable(window) {
                    self.parts.line(format!("host: app:{bundle}: its minimized window {window:#x} can't be restored"));
                    return Some(json!({ "restored": false, "why": "Windows won't restore it for Margin" }));
                }
                self.parts
                    .line(format!("host: app:{bundle}: its minimized window {window:#x} restored (its card's click)"));
                self.parts.hosting.os.restore(window);
                let until = now + self.parts.waits.window;
                // (Answered at once when it took, else by a later pump.)
                let answer = self.restore_read(window, until);
                if answer.is_none() {
                    self.restores.push((command, window, until));
                }
                return answer;
            }
            // (The keyboard: Windows gives it with the window itself. Safari, and a pick's screen kept: the Mac's alone.)
            // (Nor a Desktop for each of Margin's windows.)
            EngineOp::Focus
            | EngineOp::FocusPages
            | EngineOp::ActivateShown
            | EngineOp::ReleaseScreen
            | EngineOp::Turn
            | EngineOp::Leave
            | EngineOp::Forget => json!({}),
        })
    }

    /// The restores asked (`restore`): each answered once its window isn't minimized, or at its wait's end; the next
    /// read due set on `after` while one waits.
    fn pump_restores(&mut self, after: &mut After) {
        let now = self.parts.now;
        let every = self.parts.waits.every;
        for (command, window, until) in std::mem::take(&mut self.restores) {
            match self.restore_read(window, until) {
                Some(answer) => after.answers.push((command, answer)),
                None => {
                    let next = until.min(now + every);
                    after.until = Some(after.until.map_or(next, |u| u.min(next)));
                    self.restores.push((command, window, until));
                }
            }
        }
    }

    /// A restore's answer now (None: its window still minimized, its wait not over).
    fn restore_read(&mut self, window: i64, until: f64) -> Option<Value> {
        // (IsIconic reads false for a window gone: whether it's there is read first.)
        let read = if self.parts.apps.window_open(window) { self.parts.apps.minimized(window) } else { None };
        match read {
            Some(false) => Some(json!({ "restored": true })),
            None => Some(json!({ "restored": false, "why": "its window went" })),
            Some(true) if self.parts.now >= until => {
                let why = format!("still minimized after {} s", self.parts.waits.window as i64);
                self.parts.line(format!("host: its window {window:#x} {why}"));
                Some(json!({ "restored": false, "why": why }))
            }
            Some(true) => None,
        }
    }

    /// The open under way (and those queued after it) driven as far as they go now; `wanted`: the session's word
    /// whether an open for (its Margin window, its item) is still wanted.
    pub fn pump(&mut self, now: f64, wanted: &dyn Fn(i64, &str) -> bool) -> After {
        self.parts.now = now;
        let mut after = After::default();
        loop {
            if self.open.is_none() && self.browser_open.is_none() {
                // (A layout first: its own opens run as any open, answered to it.)
                if self.layout_job.is_none()
                    && let Some((command, args)) = self.layouts.pop_front()
                {
                    self.layout_job = Some(self.begin_layout(command, &args));
                }
                if self.layout_job.is_some() {
                    self.drive_layout(&mut after);
                    if self.open.is_some() || self.browser_open.is_some() {
                        continue;
                    }
                    if self.layout_job.is_some() {
                        break;
                    }
                    continue;
                }
                let Some((command, args)) = self.queued.pop_front() else { break };
                let kind = args.get("target").and_then(|t| t.get("kind")).and_then(Value::as_str).unwrap_or("");
                if hosts_browser(kind) {
                    match self.begin_browser(command, &args) {
                        Ok(b) => self.browser_open = Some(b),
                        Err(answer) => {
                            after.answers.push((command, answer));
                            continue;
                        }
                    }
                } else {
                    match self.begin(command, &args) {
                        Ok(p) => self.open = Some(p),
                        Err(answer) => {
                            after.answers.push((command, answer));
                            continue;
                        }
                    }
                }
            }
            if let Some(b) = self.browser_open.take() {
                match self.pump_browser(b, wanted) {
                    BrowserPumped::Wait(b, until) => {
                        after.until = Some(until);
                        self.browser_open = Some(*b);
                        break;
                    }
                    BrowserPumped::Over(command, answer) => {
                        if command == LAYOUT_OPEN {
                            self.layout_opened(&answer);
                        } else {
                            after.answers.push((command, answer));
                        }
                        continue;
                    }
                }
            }
            let Some(mut o) = self.open.take() else { break };
            let mut ctx = Ctx {
                p: &mut self.parts,
                app: &o.app,
                host: &o.host,
                wanted: wanted(o.window, &o.item),
                previous: o.previous.as_deref(),
            };
            let pumped = o.run.pump(&mut ctx);
            for s in std::mem::take(&mut o.run.said) {
                match s {
                    Said::Line(text) => self.parts.line(format!("host: {text}")),
                    Said::Exited(pid) => {
                        self.parts.exits.exited(pid);
                    }
                    Said::TakenBack(pid) => {
                        self.parts.exits.exited(pid);
                        self.parts.asked.retain(|p| *p != pid);
                    }
                    Said::KeysHeld(keys) => self.parts.told.push(Told::Input(json!({
                        "type": "keysHeld", "host": o.host, "bundle": o.app, "keys": keys,
                    }))),
                }
            }
            match pumped {
                Pumped::Wait { until, every } => {
                    after.until = Some(until);
                    after.every = every;
                    self.open = Some(o);
                    break;
                }
                Pumped::Over(outcome) => {
                    let answer = match outcome {
                        Outcome::Shown { window, pid, placed } => {
                            self.parts.shown = Some(o.host.clone());
                            if o.run.launched_by_margin() {
                                self.parts.launched.insert(o.host.clone());
                                if !self.parts.launched_pids.contains(&pid) {
                                    self.parts.launched_pids.push(pid);
                                }
                            }
                            self.parts.line(format!("host: {} opened (pid {pid}, window {window:#x})", o.host));
                            json!({ "shown": o.host, "placed": placed })
                        }
                        Outcome::Failed { step, why, previous } => {
                            if previous {
                                self.parts.show_previous(o.previous.as_deref());
                            }
                            // (A reopen that brought no window: gone as a closed window, its item closed.)
                            if o.reopen && self.parts.is_hosted(&o.host) && self.parts.hosting.window_gone(&o.host) {
                                self.parts.hosting.hosts.retain(|h| h.id != o.host);
                                self.parts.forget(&o.host);
                                self.parts.line(format!(
                                    "host: {}: no window came of its reopen: told (windowClosed)",
                                    o.host
                                ));
                                let event = json!({ "type": "hostEvent", "kind": "windowClosed", "host": o.host });
                                self.parts.told.push(Told::Input(event));
                            }
                            json!({ "failed": step, "why": why })
                        }
                        // (Only minimized windows: not hosted, its app left running; Margin's still when it started
                        // it (its host's close, once the card's click hosts it, quits it); the card says so: core
                        // session/minimized.rs.)
                        Outcome::Minimized { window, pid, restorable, why, previous } => {
                            // (The one before never shown again (the core's rule): still shown, since this open
                            // never reached its show (which parks it first), it's parked now, nothing shown, so
                            // the session takes the window off hosting and its page draws the card.)
                            if previous {
                                self.parts.show_previous(o.previous.as_deref());
                            } else if let Some(s) = self.parts.shown.clone() {
                                self.parts
                                    .line(format!("host: {s} parked: the card for {} takes the page area", o.host));
                                self.parts.retire();
                            }
                            if o.run.launched_by_margin() {
                                self.parts.launched.insert(o.host.clone());
                                if pid != 0 && !self.parts.launched_pids.contains(&pid) {
                                    self.parts.launched_pids.push(pid);
                                }
                            }
                            let way = if restorable { "restorable" } else { "not restorable" };
                            self.parts.line(format!("host: {}: only minimized windows ({window:#x}, {way})", o.host));
                            json!({ "failed": "minimized", "why": why, "restorable": restorable })
                        }
                    };
                    if o.command == LAYOUT_OPEN {
                        self.layout_opened(&answer);
                    } else {
                        after.answers.push((o.command, answer));
                    }
                }
            }
        }
        self.pump_closes(&mut after);
        self.pump_restores(&mut after);
        self.take_back_overdue();
        // (The next ask to come due: read then at the latest.)
        let quit = self.parts.waits.quit;
        if let Some(due) = self.parts.exits.iter().map(|e| e.asked_at + quit).reduce(f64::min) {
            after.until = Some(after.until.map_or(due, |u| u.min(due)));
        }
        after
    }

    /// The windows left to the person, looked at: its app quit, forgotten; its window gone (the person answered it later,
    /// or closed it), its row's close finished as it would have (margin-core `left_gone_quits`): its app asked to quit
    /// and its exit watched when Margin started it (the same launch), no host has its app now, and no other window of
    /// its app is open (the person's work in it). Else left running, the person's.
    fn look_left(&mut self) {
        let mut i = 0;
        while i < self.parts.left.len() {
            let (host, window, pid, launched, launch) = self.parts.left[i].clone();
            if !self.parts.apps.runs(pid) {
                self.parts.left.remove(i);
                self.parts.line(format!("host: {host}: the window left to the person: its app quit"));
                continue;
            }
            if self.parts.apps.window_open(window) {
                i += 1;
                continue;
            }
            self.parts.left.remove(i);
            let same = launched && launch.is_some() && self.parts.apps.started(pid) == launch;
            let shares = self.parts.app_pids.values().any(|p| *p == pid)
                || self.parts.hosting.hosts.iter().any(|h| i64::from(h.pid) == pid)
                || self.parts.left.iter().any(|l| l.2 == pid);
            let hosted: Vec<i64> = self.parts.hosting.hosts.iter().map(|h| h.window).collect();
            let others = self.parts.apps.windows(&[pid], &hosted).listed.iter().any(|(w, _)| *w != window);
            let f = margin_core::host::close::Facts {
                an_app: true,
                launched_by_margin: same,
                shares_app: shares,
                ..margin_core::host::close::Facts::default()
            };
            if !margin_core::host::close::left_gone_quits(&f, others) {
                self.parts.line(format!("host: {host}: the window left to the person closed: its app left running"));
                continue;
            }
            self.parts.line(format!("host: {host}: the window left to the person closed: its app asked to quit"));
            self.parts.apps.quit(pid);
            self.parts.asked.push(pid);
            let e = Exiting {
                pid,
                bundle: self.parts.apps.exe(pid),
                launched_at: self.parts.apps.started(pid),
                id: host,
                asked_at: self.parts.now,
            };
            self.parts.exits.asked(e);
        }
    }

    /// The left windows' app processes (their events heard while they're open).
    pub fn left_pids(&self) -> impl Iterator<Item = i64> + '_ {
        self.parts.left.iter().map(|l| l.2)
    }
    /// The apps a row's close asked to quit `quit` ago or more: gone (unheard), forgotten; still that launch, Margin's
    /// again (said, and asked again at Margin's quit).
    pub fn take_back_overdue(&mut self) {
        let mut due = [0i64; 16];
        let n = self.parts.exits.overdue(self.parts.now, self.parts.waits.quit, &mut due).min(due.len());
        for &pid in &due[..n] {
            let runs = self.parts.apps.runs(pid);
            let now = runs.then(|| (self.parts.apps.exe(pid), self.parts.apps.started(pid)));
            match self.parts.exits.take_back(pid, now.as_ref().map(|(b, l)| (b.as_str(), *l))) {
                TakeBack::Back(e) => {
                    self.parts.asked.retain(|p| *p != pid);
                    self.parts.line(format!("host: {}: pid {pid} didn't quit within its wait: Margin's again", e.id));
                }
                TakeBack::Exited(e) => self.parts.line(format!("host: {}: pid {pid} gone", e.id)),
                TakeBack::None => {}
            }
        }
    }

    /// A browser window's open: hosted already (parked), shown again at once; else its window asked of the session.
    fn begin_browser(&mut self, command: u64, args: &Map<String, Value>) -> Result<BrowserOpen, Value> {
        let target = args.get("target").and_then(Value::as_object);
        let s = |k: &str| target.and_then(|t| t.get(k)).and_then(Value::as_str).unwrap_or("").to_string();
        let (browser, profile, role) = (s("kind"), s("profile"), s("role"));
        let role = if role.is_empty() { "main".to_string() } else { role };
        if profile.is_empty() || (role != "main" && role != "card") {
            return Err(
                json!({ "failed": "window", "why": "only a profile's main window and its card are hosted on Windows yet" }),
            );
        }
        if let Some(p) = placement_of(args.get("placement")) {
            self.parts.placement = Some(p);
        }
        // (An item's own window: the core's `<browser>:<profile>@<item>`.)
        let own =
            target.and_then(|t| t.get("item")).and_then(Value::as_str).filter(|i| !i.is_empty()).map(str::to_string);
        let host = match &own {
            Some(item) => format!("{browser}:{profile}@{item}"),
            None if role == "card" => format!("{browser}:{profile}#card"),
            None => format!("{browser}:{profile}"),
        };
        let parked = args.get("parked").and_then(Value::as_bool) == Some(true);
        if parked && self.parts.is_hosted(&host) {
            return Err(json!({ "parked": host }));
        }
        // (Hosted already: shown again at once; its window gone while its app runs: reopened, its app's window asked for
        // again by the open's own runs, the one found adopted onto this host.)
        let reopen = self.parts.is_hosted(&host) && self.parts.hosting.window_gone(&host);
        if reopen {
            self.parts.line(format!("host: {host}: its window gone, its app running: reopened"));
        } else if self.parts.is_hosted(&host) {
            return Err(match self.parts.show(&host, false, false) {
                Ok(placed) => json!({ "shown": host, "placed": placed }),
                Err((step, why, _)) => json!({ "failed": step, "why": why }),
            });
        }
        Ok(BrowserOpen {
            command,
            host,
            profile,
            role,
            own,
            window: args.get("window").and_then(Value::as_i64).unwrap_or(0),
            item: args.get("item").and_then(Value::as_str).unwrap_or("").to_string(),
            parked,
            stage: BrowserStage::Ask,
        })
    }

    /// A browser open driven as far as it goes now: its window asked of the session, its answer read, its window found
    /// by its mark among the browser's windows that weren't there before the ask, then hosted and shown (the window
    /// route: as any app's, until the framed route).
    fn pump_browser(&mut self, mut b: BrowserOpen, wanted: &dyn Fn(i64, &str) -> bool) -> BrowserPumped {
        let now = self.parts.now;
        let logged = margin_core::session::host_id::logged(&b.host);
        let fail = |why: String| json!({ "failed": "window", "why": why });
        if !wanted(b.window, &b.item) {
            return BrowserPumped::Over(b.command, json!({ "failed": "superseded", "why": "another item asked for" }));
        }
        loop {
            match std::mem::replace(&mut b.stage, BrowserStage::Ask) {
                BrowserStage::Ask => {
                    let before = self.parts.apps.browser_windows().iter().map(|c| c.hwnd).collect();
                    self.parts.told.push(Told::AskWindow {
                        host: b.host.clone(),
                        profile: b.profile.clone(),
                        role: b.role.clone(),
                        item: b.own.clone(),
                        parked: b.parked,
                    });
                    let until = now + ASK_WAIT;
                    b.stage = BrowserStage::Asked { before, until };
                    return BrowserPumped::Wait(Box::new(b), until);
                }
                BrowserStage::Asked { before, until } => {
                    if now >= until {
                        return BrowserPumped::Over(
                            b.command,
                            fail(format!("{logged}: no window within {ASK_WAIT} s")),
                        );
                    }
                    b.stage = BrowserStage::Asked { before, until };
                    return BrowserPumped::Wait(Box::new(b), until);
                }
                BrowserStage::Answered { before, answer, root } => {
                    let id = answer.get("id").and_then(Value::as_i64);
                    let mark = answer
                        .get("mark")
                        .and_then(Value::as_str)
                        .filter(|m| margin_core::hosted_browser::valid_mark(m));
                    // (An item's popup: its bounds and title, and only its own browser's: its process known.)
                    let evidence = match (popup_evidence(&answer), mark) {
                        (Some(_), _) if root.is_none() => {
                            return BrowserPumped::Over(
                                b.command,
                                fail(format!(
                                    "{logged}: its popup's browser process unknown: never bound by bounds alone"
                                )),
                            );
                        }
                        (Some(p), _) => Some(Evidence::Popup(p)),
                        (None, Some(m)) => Some(Evidence::Mark(m.to_string())),
                        (None, None) => None,
                    };
                    let (Some(window_id), Some(evidence)) = (id, evidence) else {
                        return BrowserPumped::Over(b.command, fail(format!("{logged}: its copy made no window")));
                    };
                    b.stage = BrowserStage::Binding { before, evidence, root, window_id, until: now + BIND_WAIT };
                }
                BrowserStage::Binding { before, evidence, root, window_id, until } => {
                    let windows = self.parts.apps.browser_windows();
                    let found = match (&evidence, root) {
                        (Evidence::Popup(p), Some(r)) => crate::chromium::bind_popup(&windows, r, &before, p),
                        (Evidence::Popup(_), None) => crate::chromium::Binding::NotYet,
                        (Evidence::Mark(mark), Some(r)) => crate::chromium::bind(&windows, r, mark, &before, None),
                        // (Its browser's process unknown: the mark alone, whichever browser has it.)
                        (Evidence::Mark(mark), None) => {
                            let roots: HashSet<u32> = windows.iter().map(|w| w.root).collect();
                            roots
                                .into_iter()
                                .map(|r| crate::chromium::bind(&windows, r, mark, &before, None))
                                .find(|f| !matches!(f, crate::chromium::Binding::NotYet))
                                .unwrap_or(crate::chromium::Binding::NotYet)
                        }
                    };
                    match found {
                        crate::chromium::Binding::Found(hwnd) => {
                            let answer = self.host_browser(&b, hwnd, window_id, root);
                            return BrowserPumped::Over(b.command, answer);
                        }
                        crate::chromium::Binding::Ambiguous(_) if matches!(evidence, Evidence::Mark(_)) => {
                            return BrowserPumped::Over(
                                b.command,
                                fail(format!("{logged}: several windows have its mark")),
                            );
                        }
                        // (A popup's: several candidates may be one too many for a moment, never a guess: waited for.)
                        crate::chromium::Binding::Ambiguous(found) if now >= until => {
                            let n = found.len();
                            return BrowserPumped::Over(
                                b.command,
                                fail(format!(
                                    "{logged}: its popup not told apart within {BIND_WAIT} s ({n} candidates)"
                                )),
                            );
                        }
                        crate::chromium::Binding::NotYet if now >= until => {
                            let why = match evidence {
                                Evidence::Mark(_) => format!("its window not found by its mark within {BIND_WAIT} s"),
                                Evidence::Popup(_) => {
                                    format!("its popup not found within {BIND_WAIT} s (0 candidates)")
                                }
                            };
                            return BrowserPumped::Over(b.command, fail(format!("{logged}: {why}")));
                        }
                        crate::chromium::Binding::NotYet | crate::chromium::Binding::Ambiguous(_) => {
                            let next = until.min(now + self.parts.waits.every);
                            b.stage = BrowserStage::Binding { before, evidence, root, window_id, until };
                            return BrowserPumped::Wait(Box::new(b), next);
                        }
                    }
                }
            }
        }
    }

    /// The browser window found: hosted as Margin's (its copy closes it when it's given back), then shown.
    fn host_browser(&mut self, b: &BrowserOpen, hwnd: i64, window_id: i64, root: Option<u32>) -> Value {
        let logged = margin_core::session::host_id::logged(&b.host);
        let pid = self.parts.apps.owner(hwnd).or(root).unwrap_or(0);
        let exe = self.parts.apps.exe(i64::from(pid));
        // (Its top band read: covered, the band under Margin's window; not read: as it is, its toolbar shown.)
        let band = self.parts.apps.band(hwnd).filter(|b| b.is_finite() && *b > 0.0);
        let mut h = WinHost::new(b.host.clone(), hwnd, pid, exe, band.map_or(WinRoute::Window, |_| WinRoute::Covered));
        if let Some(top) = band {
            h.insets.top = top;
        }
        h.made_by_margin = true;
        h.browser_window = Some((b.profile.clone(), window_id));
        if let Err(r) = self.parts.hosting.host(h) {
            return json!({ "failed": "window", "why": format!("{logged}: not hosted ({r:?})") });
        }
        // (In the marker before its window is hidden, placed or its taskbar button taken.)
        self.parts.journal();
        // (Opened parked: hidden at once, never shown, the host shown before left as it is.)
        if b.parked {
            self.parts.hosting.os.hide(hwnd);
            self.parts.line(format!("host: {} opened parked (window {hwnd:#x}, its copy's {window_id})", b.host));
            return json!({ "parked": b.host });
        }
        match self.parts.show(&b.host, true, false) {
            Ok(placed) => {
                // (Its lines are said by the shell, each host id as the log says it: `said`.)
                self.parts.line(format!("host: {} opened (window {hwnd:#x}, its copy's {window_id})", b.host));
                json!({ "shown": b.host, "placed": placed })
            }
            Err((step, why, _)) => json!({ "failed": step, "why": why }),
        }
    }
    /// An open's start: its app's id, its Margin window and item.
    fn begin(&mut self, command: u64, args: &Map<String, Value>) -> Result<Pending, Value> {
        let target = args.get("target").and_then(Value::as_object);
        let bundle = target.and_then(|t| t.get("bundle")).and_then(Value::as_str).unwrap_or("");
        if target.and_then(|t| t.get("kind")).and_then(Value::as_str) != Some("app") || bundle.is_empty() {
            return Err(json!({ "failed": "window", "why": "only apps are hosted on Windows yet" }));
        }
        if let Some(p) = placement_of(args.get("placement")) {
            self.parts.placement = Some(p);
        }
        let host = format!("app:{bundle}");
        // (Hosted already, parked: shown again, its open over at once.)
        let parked = args.get("parked").and_then(Value::as_bool) == Some(true);
        if parked && self.parts.is_hosted(&host) {
            return Err(json!({ "parked": host }));
        }
        // (Hosted already: shown again at once; its window gone while its app runs: reopened, its app's window asked for
        // again by the open's own runs, the one found adopted onto this host.)
        let reopen = self.parts.is_hosted(&host) && self.parts.hosting.window_gone(&host);
        if reopen {
            self.parts.line(format!("host: {host}: its window gone, its app running: reopened"));
        } else if self.parts.is_hosted(&host) {
            return Err(match self.parts.show(&host, false, false) {
                Ok(placed) => json!({ "shown": host, "placed": placed }),
                Err((step, why, _)) => json!({ "failed": step, "why": why }),
            });
        }
        Ok(Pending {
            command,
            host: host.clone(),
            app: bundle.to_string(),
            window: args.get("window").and_then(Value::as_i64).unwrap_or(0),
            item: args.get("item").and_then(Value::as_str).unwrap_or("").to_string(),
            // (Its instances a row's close asked to quit, still finishing: waited for first.)
            run: OpenRun::with_dying(
                host.clone(),
                self.parts.waits,
                self.parts.exits.iter().filter(|e| e.id == host).map(|e| (e.pid, e.asked_at)).collect(),
            ),
            // (A reopen's host is the one shown: never parked as the one before it.)
            previous: self.parts.shown.clone().filter(|p| !(reopen && *p == host)),
            reopen,
        })
    }

    /// A look after Windows said something changed: what the person did to a shown host, the order under Margin's
    /// window (`person`: their input just came before), every correction until settled, and what to tell the session.
    pub fn look(&mut self, now: f64, person: bool) {
        self.parts.now = now;
        self.parts.hosting.at(now);
        self.parts.hosting.observe();
        self.parts.hosting.keep_order(person);
        self.parts.settle();
        self.look_left();
        self.take_back_overdue();
        self.keep_own();
        for line in std::mem::take(&mut self.parts.hosting.said) {
            self.parts.line(format!("host: {line}"));
        }
        for e in std::mem::take(&mut self.parts.hosting.events) {
            match e {
                Event::MinimizeMargin { .. } => self.parts.told.push(Told::MinimizeMargin),
                Event::MaximizeMargin { .. } => self.parts.told.push(Told::MaximizeMargin),
                Event::Closed { host } => {
                    self.parts.line(format!("host: {host}: its window closed, its app running: told (windowClosed)"));
                    self.parts.forget(&host);
                    let event = json!({ "type": "hostEvent", "kind": "windowClosed", "host": host });
                    self.parts.told.push(Told::Input(event));
                }
                Event::Fallback { host, .. } => {
                    if self.parts.shown.as_deref() == Some(host.as_str()) {
                        self.parts.shown = None;
                    }
                    self.parts.told.push(Told::Input(json!({ "type": "hostEvent", "kind": "unshown", "host": host })));
                }
                Event::OtherDesktop { host } => self.parts.line(format!("host: {host} is on another virtual desktop")),
                // (Said already, with the adapter's lines.)
                Event::SteppedDown { .. } | Event::Stopped { .. } => {}
            }
        }
    }

    /// These processes ended: the hosts of their apps are gone (nothing to give back), told to the session as the
    /// app quit (`quitByUser`: its items closed, the core's).
    pub fn exited(&mut self, pids: &[u32]) {
        for pid in pids {
            if let Some(e) = self.parts.exits.exited(i64::from(*pid)) {
                self.parts.line(format!("host: {}: pid {pid} quit as its close asked", e.id));
            }
        }
        let gone: Vec<String> = self
            .parts
            .app_pids
            .iter()
            .filter(|(_, p)| u32::try_from(**p).is_ok_and(|p| pids.contains(&p)))
            // (One closing: its close is over the exit, never told as the app's own quit.)
            .filter(|(h, _)| !self.closes.iter().any(|(_, c)| c.host == **h))
            .map(|(h, _)| h.clone())
            .collect();
        for host in gone {
            self.parts.hosting.hosts.retain(|h| h.id != host);
            self.parts.forget(&host);
            self.parts.line(format!("host: {host}: its app quit"));
            self.parts.told.push(Told::Input(json!({ "type": "hostEvent", "kind": "quitByUser", "host": host })));
        }
    }

    /// Margin's window minimized or shown again: every host parked, or shown again at its rect.
    pub fn margin_minimized(&mut self, now: f64, on: bool) {
        self.parts.hosting.margin_minimized(on);
        if !on && let Some(s) = self.parts.shown.clone() {
            self.parts.driver.shown(&s);
        }
        self.look(now, false);
    }

    /// Margin's window moved, sized or its scale changed: the shown host placed again at the page area.
    pub fn frame_changed(&mut self, now: f64, frame: Frame, area: Rect) {
        self.parts.now = now;
        self.parts.frame = frame;
        self.parts.hosting.area = area;
        self.parts.place_visible();
    }

    /// The shown window's top band lying under Margin's window, page points (the covered route; None: none): the page's
    /// strip (margin-core `Page::set_band`).
    pub fn shown_band(&self) -> Option<f64> {
        // (A layout's panes side by side, each below the page area's top: the strip as tall as the tallest band among
        // them; one shown alone: its own.)
        let visible: Vec<&str> = match &self.parts.layout {
            Some(l) => l.rects.iter().map(|(id, _)| id.as_str()).collect(),
            None => self.parts.shown.as_deref().into_iter().collect(),
        };
        let scale = if self.parts.frame.scale > 0.0 { self.parts.frame.scale } else { 1.0 };
        self.parts
            .hosting
            .hosts
            .iter()
            .filter(|h| visible.contains(&h.id.as_str()) && h.route == WinRoute::Covered && h.rect.is_some())
            .map(|h| h.insets.top / scale)
            .reduce(f64::max)
    }

    /// The band above a stacked Chrome or Edge pane (page points; None: no covered window hosted): the tallest top band
    /// among Margin's covered windows, shown or not (margin-core `Page::set_pane_band`, the page's `hostBand`), so a pane
    /// opened into a stacked split has its band's room drawn before it's placed.
    pub fn pane_band(&self) -> Option<f64> {
        let scale = if self.parts.frame.scale > 0.0 { self.parts.frame.scale } else { 1.0 };
        self.parts
            .hosting
            .hosts
            .iter()
            .filter(|h| h.route == WinRoute::Covered && h.insets.top > 0.0)
            .map(|h| h.insets.top / scale)
            .reduce(f64::max)
    }

    /// A layout asked (`setLayout { main, mainRect, extras: [{ target, role, rect }], focused, placement }`): main first,
    /// then the others back to front (margin-core's order), each its spec.
    fn begin_layout(&mut self, command: u64, args: &Map<String, Value>) -> LayoutJob {
        if let Some(p) = placement_of(args.get("placement")) {
            self.parts.placement = Some(p);
        }
        let rect = |v: Option<&Value>| rect_of(v).unwrap_or(Rect::ZERO);
        let spec = |t: &Value, r: Rect| -> (String, Map<String, Value>, Rect) {
            let mut a = args.clone();
            a.insert("target".into(), t.clone());
            a.remove("extras");
            (host_of_target(t), a, r)
        };
        // (Main with no rect of its own (a card over one item, no split): the page area's.)
        let page = self.parts.placement.map_or(Rect::ZERO, |p| p.page);
        let main_rect = rect_of(args.get("mainRect")).unwrap_or(page);
        let mut specs = vec![spec(args.get("main").unwrap_or(&Value::Null), main_rect)];
        let extras: Vec<Value> = args.get("extras").and_then(Value::as_array).cloned().unwrap_or_default();
        for e in extras.iter().rev() {
            specs.push(spec(e.get("target").unwrap_or(&Value::Null), rect(e.get("rect"))));
        }
        let order: Vec<String> = specs.iter().map(|(id, _, _)| id.clone()).collect();
        let visible: Vec<String> = match &self.parts.layout {
            Some(l) => l.rects.iter().map(|(id, _)| id.clone()).collect(),
            None => self.parts.shown.iter().cloned().collect(),
        };
        let staying = order.iter().filter(|id| visible.contains(id)).cloned().collect();
        let run = LayoutRun::new(order, staying, Default::default(), visible.len());
        let focused = args.get("focused").and_then(Value::as_str).map(str::to_string);
        LayoutJob { command, run, specs, focused, shown: Vec::new(), last: None, count: None, waiting: None }
    }

    /// The layout driven as far as it goes now: each step carried out; an open of one of its hosts started (answered
    /// later: `layout_opened`), or its answer given once its run is over.
    fn drive_layout(&mut self, after: &mut After) {
        let Some(mut job) = self.layout_job.take() else { return };
        if job.waiting.is_some() {
            self.layout_job = Some(job);
            return;
        }
        loop {
            match job.run.next(job.last.take(), job.count) {
                LayoutStep::Place(id) | LayoutStep::Open(id) if self.parts.is_hosted(&id) => {
                    let rect = job.specs.iter().find(|(h, _, _)| *h == id).map_or(Rect::ZERO, |(_, _, r)| *r);
                    let shown = self.parts.place_at(&id, rect);
                    if shown {
                        job.shown.push(id);
                    }
                    job.last = Some(shown);
                }
                LayoutStep::Open(id) => {
                    // (Not hosted yet: opened as any open is, a browser's parked (never the keys or the screen), then
                    // placed at its rect with the rest.)
                    let Some((_, mut args, _)) = job.specs.iter().find(|(h, _, _)| *h == id).cloned() else {
                        job.last = Some(false);
                        continue;
                    };
                    let kind = args.get("target").and_then(|t| t.get("kind")).and_then(Value::as_str).unwrap_or("");
                    let started = if hosts_browser(kind) {
                        args.insert("parked".into(), json!(true));
                        self.begin_browser(LAYOUT_OPEN, &args).map(|b| self.browser_open = Some(b))
                    } else {
                        self.begin(LAYOUT_OPEN, &args).map(|o| self.open = Some(o))
                    };
                    match started {
                        Ok(()) => {
                            job.waiting = Some(id);
                            self.layout_job = Some(job);
                            return;
                        }
                        Err(answer) => {
                            let opened = answer.get("parked").is_some() || answer.get("shown").is_some();
                            let rect = job.specs.iter().find(|(h, _, _)| *h == id).map_or(Rect::ZERO, |(_, _, r)| *r);
                            let shown = opened && self.parts.place_at(&id, rect);
                            if shown {
                                job.shown.push(id);
                            }
                            job.last = Some(shown);
                        }
                    }
                }
                LayoutStep::Place(_) => job.last = Some(false),
                LayoutStep::Held(_) | LayoutStep::MainFailed(_) | LayoutStep::RelayHeld | LayoutStep::Front => {}
                LayoutStep::ParkDropped => {
                    let keep: Vec<&String> = job.shown.iter().collect();
                    let shown_now: Vec<String> =
                        self.parts.hosting.hosts.iter().filter(|h| h.rect.is_some()).map(|h| h.id.clone()).collect();
                    for id in shown_now.into_iter().filter(|id| !keep.contains(&id)) {
                        self.parts.hosting.set_rect(&id, None);
                    }
                }
                LayoutStep::EndAndFocus => {
                    let rects: Vec<(String, Rect)> = job
                        .specs
                        .iter()
                        .filter(|(id, _, _)| job.shown.contains(id))
                        .map(|(id, _, r)| (id.clone(), *r))
                        .collect();
                    let focused = job
                        .focused
                        .clone()
                        .filter(|f| job.shown.contains(f))
                        .or_else(|| rects.first().map(|(id, _)| id.clone()));
                    job.count = Some(rects.len());
                    if rects.len() > 1 {
                        // (Their order front to back: the card's in front of the panes, then the focused one.)
                        let mut front: Vec<String> = rects.iter().map(|(id, _)| id.clone()).collect();
                        front.sort_by_key(|id| (!id.ends_with("#card"), Some(id) != focused.as_ref()));
                        self.parts.hosting.front = front;
                        self.parts.layout = Some(WinLayout { rects, focused: focused.clone().unwrap_or_default() });
                    } else {
                        self.parts.hosting.front.clear();
                        // (One left alone: at the page area, as any shown alone.)
                        self.parts.layout = None;
                        if let Some(p) = self.parts.placement {
                            for (id, _) in &rects {
                                let r = self.parts.frame.to_screen(&self.parts.page_of(id, &p));
                                self.parts.hosting.set_rect(id, Some(r));
                            }
                            self.parts.settle();
                        }
                    }
                    self.parts.shown = focused;
                }
                LayoutStep::Announce => {
                    let results: Vec<Value> = job
                        .specs
                        .iter()
                        .map(|(id, _, _)| {
                            if job.shown.contains(id) {
                                json!([id, { "shown": id, "placed": true }, format!("shown({id}, placed: true)")])
                            } else {
                                let why = if job.run.failed().contains(id) { "not shown" } else { "main wasn't shown" };
                                json!([id, { "failed": "place", "why": why }, format!("failed(place, {why:?})")])
                            }
                        })
                        .collect();
                    after.answers.push((job.command, json!({ "results": results })));
                    return;
                }
            }
        }
    }

    /// A layout's own open of one of its hosts answered: placed at its rect when it opened, the run driven on.
    fn layout_opened(&mut self, answer: &Value) {
        let Some(job) = self.layout_job.as_mut() else { return };
        let Some(id) = job.waiting.take() else { return };
        let opened = answer.get("parked").is_some() || answer.get("shown").is_some();
        let rect = job.specs.iter().find(|(h, _, _)| *h == id).map_or(Rect::ZERO, |(_, _, r)| *r);
        let shown = opened && self.parts.place_at(&id, rect);
        let job = self.layout_job.as_mut().expect("the layout under way");
        if shown {
            job.shown.push(id);
        }
        job.last = Some(shown);
    }

    /// A layout's hosts shown now, back to front (main first): each one's window, its rect in the page's points (below
    /// the covered strip: its hole never over the strip), whether it has the keys, its page role (main, pane). Empty:
    /// one shown alone (the hole is the page area's: `shown_window`).
    pub fn visible_layout(&self) -> Vec<(i64, Rect, bool, u8)> {
        let (Some(l), Some(p)) = (&self.parts.layout, self.parts.placement) else { return Vec::new() };
        l.rects
            .iter()
            .enumerate()
            .filter_map(|(i, (id, r))| {
                let h = self.parts.hosting.hosts.iter().find(|h| h.id == *id && h.rect.is_some())?;
                let role = if id.ends_with("#card") {
                    margin_core::page::role::CARD
                } else if i == 0 {
                    margin_core::page::role::MAIN
                } else {
                    margin_core::page::role::PANE
                };
                Some((h.window, self.parts.page_at(id, *r, &p), *id == l.focused, role))
            })
            .collect()
    }

    /// Every host shown now (a layout's panes, or the one alone): its id, window and process (the holes).
    pub fn visible_hosts(&self) -> Vec<(String, i64, u32)> {
        self.parts.hosting.hosts.iter().filter(|h| h.rect.is_some()).map(|h| (h.id.clone(), h.window, h.pid)).collect()
    }

    /// Hosted items' own windows: those looked for found (exactly one candidate each, never a guess; none by the cap:
    /// given up), then each kept with its item: above Margin's window while it's shown (lifted when it fell behind),
    /// hidden while it isn't; never moved, sized or closed; gone, forgotten.
    fn keep_own(&mut self) {
        let now = self.parts.now;
        if !self.parts.own_asks.is_empty() {
            let windows = self.parts.apps.browser_windows();
            let mut taken: HashSet<i64> = self.parts.hosting.hosts.iter().map(|h| h.window).collect();
            taken.extend(self.parts.own.iter().map(|(_, w)| *w));
            for ask in std::mem::take(&mut self.parts.own_asks) {
                let root = self.parts.hosting.hosts.iter().find(|h| h.id == ask.host).map(|h| h.pid);
                let Some(root) = root else { continue };
                match crate::chromium::bind_popup(&windows, root, &taken, &ask.evidence) {
                    crate::chromium::Binding::Found(w) => {
                        taken.insert(w);
                        self.parts.line(format!("host: {}: its page's own window {w:#x} kept with it", ask.host));
                        self.parts.own.push((ask.host, w));
                        // (In the marker before it's lifted or hidden with its item.)
                        self.parts.journal();
                    }
                    found if now >= ask.until => {
                        let n = if let crate::chromium::Binding::Ambiguous(l) = found { l.len() } else { 0 };
                        self.parts
                            .line(format!("host: {}: its page's own window not found ({n} candidates)", ask.host));
                    }
                    _ => self.parts.own_asks.push(ask),
                }
            }
        }
        let visible: Vec<String> = match &self.parts.layout {
            Some(l) => l.rects.iter().map(|(id, _)| id.clone()).collect(),
            None => self.parts.shown.iter().cloned().collect(),
        };
        let margin = self.parts.hosting.margin;
        let own = std::mem::take(&mut self.parts.own);
        for (host, w) in own {
            let pid = self.parts.hosting.hosts.iter().find(|h| h.id == host).map(|h| h.pid);
            let f = self.parts.hosting.os.facts(w, pid.unwrap_or(0), margin);
            if !f.exists || pid.is_none() {
                continue; // (gone, or its item no longer hosted: forgotten)
            }
            if visible.contains(&host) {
                if !f.visible || !f.above_margin {
                    let lifted = self.parts.hosting.os.lift(w, margin);
                    let why = if f.visible { "behind Margin's window" } else { "hidden" };
                    self.parts.line(format!("host: {host}: its page's own window {w:#x} lifted ({why}; {lifted})"));
                }
            } else if f.visible {
                self.parts.hosting.os.hide(w);
            }
            self.parts.own.push((host, w));
        }
    }

    /// The shown host's window and process (for the hole and the keys).
    pub fn shown_window(&self) -> Option<(i64, u32)> {
        let s = self.parts.shown.as_deref()?;
        self.parts.hosting.hosts.iter().find(|h| h.id == s).map(|h| (h.window, h.pid))
    }

    /// A host's close, its facts now (None: not hosted).
    fn closing(&mut self, host: &str, exit: Exit) -> Option<Closing> {
        let p = &mut self.parts;
        let window = p.window_of(host)?;
        let pid = p.app_pids.get(host).copied().unwrap_or(0);
        let shares = p.app_pids.iter().any(|(h, x)| h != host && *x == pid);
        let shown = p.shown.as_deref() == Some(host);
        // (Asking read only for a row's close: Margin's quit closes every host as always.)
        let asking = exit == Exit::Watched && p.apps.asking(window);
        let known = close::Known { launched_by_margin: p.launched.contains(host), shares_app: shares, shown, asking };
        Some(Closing::new(host, window, pid, exit, known))
    }

    /// The closes under way driven as far as they go now: the answers of those over, and the soonest wait.
    fn pump_closes(&mut self, after: &mut After) {
        let mut i = 0;
        while i < self.closes.len() {
            let pumped = {
                let (_, c) = &mut self.closes[i];
                let mut os = Closer { p: &mut self.parts };
                c.pump(&mut os)
            };
            for s in std::mem::take(&mut self.closes[i].1.said) {
                match s {
                    close::Said::Line(text) => self.parts.line(format!("host: {text}")),
                    close::Said::Asked(pid) => {
                        self.parts.asked.push(pid);
                        // (A row's close: its exit watched, overdue at `quit`; Margin's own quit asks once, never.)
                        // (Gone already, closed by its window's press: nothing to watch.)
                        if self.closes[i].1.watched() && self.parts.apps.runs(pid) {
                            let e = Exiting {
                                pid,
                                bundle: self.parts.apps.exe(pid),
                                launched_at: self.parts.apps.started(pid),
                                id: self.closes[i].1.host.clone(),
                                asked_at: self.parts.now,
                            };
                            self.parts.exits.asked(e);
                        }
                    }
                }
            }
            // (Detached: the row's close answered now, its slow part going on; the next item's show never waits.)
            if self.closes[i].1.detached
                && let Some(command) = self.closes[i].0.take()
            {
                after.answers.push((command, json!({})));
            }
            match pumped {
                close::Pumped::Wait { until } => {
                    after.until = Some(after.until.map_or(until, |u| u.min(until)));
                    i += 1;
                }
                close::Pumped::Done { forgotten } => {
                    let (command, c) = self.closes.remove(i);
                    if let Some((window, pid, launched)) = c.left_window() {
                        let launch = self.parts.apps.started(pid);
                        self.parts.left.push((c.host.clone(), window, pid, launched, launch));
                    }
                    if forgotten {
                        self.parts.forget(&c.host);
                        self.parts.launched.remove(&c.host);
                        self.parts.line(format!("host: {} closed", c.host));
                    }
                    if let Some(command) = command {
                        after.answers.push((command, json!({})));
                    }
                }
            }
        }
    }

    /// Margin's quit begins (the core's `QuitAllRun`): the open under way waited for, every host closed, the apps
    /// Margin started asked to quit.
    pub fn quit_begin(&mut self) {
        // (Hosted items' own windows Margin hid, a sign-in page's: shown again, never left hidden; forgotten.)
        for (host, w) in std::mem::take(&mut self.parts.own) {
            if self.parts.hosting.os.unhide(w) {
                self.parts.line(format!("host: {host}: its page's own window {w:#x} shown again as Margin quits"));
            }
        }
        self.parts.own_asks.clear();
        let w = self.parts.waits;
        self.quitting.get_or_insert_with(|| QuitAllRun::new(w.quit_held, w.every));
    }

    /// Margin's quit driven as far as it goes now: None, it's over; Some(until), read again then at the latest.
    pub fn quit_pump(&mut self, now: f64) -> Option<f64> {
        self.parts.now = now;
        let mut run = self.quitting.take()?;
        for _ in 0..64 {
            // (Its hosts' closes first: every one done before the quit's next step.)
            if !self.closes.is_empty() {
                let mut after = After::default();
                self.pump_closes(&mut after);
                if !self.closes.is_empty() {
                    self.quitting = Some(run);
                    return Some(after.until.unwrap_or(now + self.parts.waits.every));
                }
            }
            let p = &self.parts;
            let f = QuitAllFacts {
                now,
                ahead_over: self.open.is_none(),
                shown: p.shown.clone(),
                hosts: p.hosting.hosts.iter().map(|h| h.id.clone()).collect(),
                launched: p.launched_pids.clone(),
                asked: p.asked.clone(),
                // (Windows' closes are pumped to their end before the quit's run: none in the background.)
                closing: false,
                // (No window is left out of sight for an app's exit here: no copy's windows, no private places.)
                parked: Vec::new(),
            };
            match run.next(&f) {
                QuitAllStep::Wait { until, .. } => {
                    self.quitting = Some(run);
                    return Some(until);
                }
                QuitAllStep::Held { over, after } => {
                    if !over {
                        self.parts.line(format!("host: Margin quits without the open under way ({after} s)"));
                        self.open = None;
                    }
                }
                QuitAllStep::Close(hosts) => {
                    for h in hosts {
                        if let Some(c) = self.closing(&h, Exit::AtQuit) {
                            self.closes.push((None, c));
                        }
                    }
                }
                QuitAllStep::Tidy => {}
                QuitAllStep::TakeBackOverdue => self.take_back_overdue(),
                QuitAllStep::AskQuit(pids) => {
                    for pid in pids {
                        self.parts.apps.quit(pid);
                        self.parts.asked.push(pid);
                        self.parts.line(format!("host: pid {pid} (started by Margin) asked to quit"));
                    }
                }
                // (Never with `parked` empty, as here.)
                QuitAllStep::ParkedToDesktop(_) => {}
                QuitAllStep::Finish => return None,
            }
        }
        self.quitting = Some(run);
        Some(now + self.parts.waits.every)
    }

    /// Every host given back (Margin's quit).
    pub fn give_back_all(&mut self) -> Vec<(String, GaveBack)> {
        self.parts.shown = None;
        self.parts.hosting.give_back_all()
    }
}

#[cfg(test)]
#[path = "engine_tests.rs"]
mod tests;
