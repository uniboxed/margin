//! The session's ports on Windows (margin-core session/mod.rs `Ports`): what it reads of Margin's windows, the clock
//! and the log, answered during the call. Margin's windows' are theirs (`MarginWindow`); the engine's and the copies'
//! links' as the runner keeps them; the Mac's own (Safari, its waker, its full-screen Spaces) are none here.
//! OS-neutral.
//!
//! Re-entrant as the core asks: no borrow is held across a call out; `changed` only marks the windows to draw again,
//! the runner draws them after the session's call is over (it reads the session).

use std::cell::{Cell, RefCell};
use std::rc::Rc;
use std::time::Instant;

use margin_core::geometry::Rect;
use margin_core::host::layout::{Placement, Size};
use margin_core::library::Library;
use margin_core::page::Pace;
use margin_core::session::{LibraryEdit, LibraryView, PaneLayout, Ports, outside::SafariRun};
use serde_json::{Map, Value, json};

use super::window::{MarginWindow, Surface};

/// A line for the log (warn, its text).
type Say = dyn Fn(bool, &str);

/// The engine's state as the session reads it (kept by the runner after each of the engine's calls: the ports never
/// borrow the engine, which may be in a call of its own).
#[derive(Clone, Debug, Default, PartialEq)]
pub struct EngineView {
    pub shown: Option<String>,
    pub hosted: Vec<String>,
    /// Each host shown now: its window and its page (screen pixels), for its picture (`host_picture`).
    pub pictured: Vec<(String, i64, margin_core::geometry::Rect)>,
}

/// Margin's windows and what the ports tell the runner.
pub struct Desk<S: Surface> {
    pub windows: RefCell<Vec<Rc<MarginWindow<S>>>>,
    /// The one in front (None: none of Margin's).
    pub front: Cell<Option<i64>>,
    /// What the windows draw changed: drawn again once the session's call is over.
    pub dirty: Cell<bool>,
    /// The settings the windows draw (the session's `settings` port), kept by the runner as they change.
    pub settings: RefCell<Value>,
    /// The engine's, as last kept.
    pub engine: RefCell<EngineView>,
    /// Each app's name by its id, as the apps' list has it.
    pub app_names: RefCell<std::collections::HashMap<String, String>>,
    /// The copies' links (None until the runner has them).
    pub links: RefCell<Option<super::links::Links>>,
    started: Instant,
    /// The runner asked for a turn (to draw what changed).
    wake: Box<dyn Fn()>,
    log: Box<Say>,
}

impl<S: Surface> Desk<S> {
    pub fn new(wake: impl Fn() + 'static, log: impl Fn(bool, &str) + 'static) -> Self {
        Desk {
            windows: RefCell::new(Vec::new()),
            front: Cell::new(None),
            dirty: Cell::new(false),
            settings: RefCell::new(json!({})),
            engine: RefCell::new(EngineView::default()),
            app_names: RefCell::new(Default::default()),
            links: RefCell::new(None),
            started: Instant::now(),
            wake: Box::new(wake),
            log: Box::new(log),
        }
    }

    /// The monotonic clock (seconds since the desk was made).
    pub fn now(&self) -> f64 {
        self.started.elapsed().as_secs_f64()
    }

    pub fn window(&self, id: i64) -> Option<Rc<MarginWindow<S>>> {
        self.windows.borrow().iter().find(|w| w.id == id).cloned()
    }

    /// The Margin window in front, else the first (None: none open).
    pub fn front_window(&self) -> Option<Rc<MarginWindow<S>>> {
        self.front.get().and_then(|id| self.window(id)).or_else(|| self.windows.borrow().first().cloned())
    }

    /// The Margin window that hosts (one at a time: the core's `hosting_window`, told by `window_set_hosting`), else
    /// the one in front, else the first: where the engine's frame, holes and the quit prompt go.
    pub fn hosting_window(&self) -> Option<Rc<MarginWindow<S>>> {
        let hosting = self.windows.borrow().iter().find(|w| w.hosting()).cloned();
        hosting.or_else(|| self.front_window())
    }

    /// A window by the id a page's request names, else the one in front.
    pub fn window_or_front(&self, id: Option<i64>) -> Option<Rc<MarginWindow<S>>> {
        id.and_then(|id| self.window(id)).or_else(|| self.front_window())
    }

    pub fn say(&self, warn: bool, text: &str) {
        (self.log)(warn, text);
    }

    /// The window by its id, called with no borrow of the list held.
    fn with(&self, id: i64, f: impl FnOnce(&MarginWindow<S>)) {
        if let Some(w) = self.window(id) {
            f(&w);
        }
    }
}

/// The library as the session reads and edits it (margin-core's library object, shared with the runner).
pub struct LibRef(pub Rc<Library>);

impl LibraryView for LibRef {
    fn item(&self, collection: &str, id: &str) -> Option<Value> {
        self.0.item(collection, id)
    }
    fn collection(&self, collection: &str) -> Map<String, Value> {
        self.0.live(collection)
    }
}

impl LibraryEdit for LibRef {
    fn perform(&self, action: &str, payload: &Map<String, Value>) -> margin_core::session::Performed {
        let out = LibraryEdit::perform(&*self.0, action, payload);
        // (The library's own lines, said in Margin's log as the Mac's FFI says them after each call: an import's
        // counts, a set that's nothing of the person's, the command bar's learning.)
        for n in self.0.take_log() {
            if n.warn {
                crate::log::warn(format!("hosted: {}", n.text));
            } else {
                crate::log::note(format!("hosted: {}", n.text));
            }
        }
        out
    }
}

/// The ports over the desk.
pub struct WinPorts<S: Surface>(pub Rc<Desk<S>>);

impl<S: Surface> Ports for WinPorts<S> {
    fn now(&self) -> f64 {
        self.0.now()
    }
    fn window(&self, id: Option<i64>) -> Option<i64> {
        match id {
            Some(id) => self.0.window(id).map(|w| w.id),
            None => self.0.front.get().or_else(|| self.0.windows.borrow().first().map(|w| w.id)),
        }
    }
    fn window_ids(&self) -> Vec<i64> {
        self.0.windows.borrow().iter().map(|w| w.id).collect()
    }
    // (The engine's, as the runner keeps it.)
    fn engine_shown(&self) -> Option<String> {
        self.0.engine.borrow().shown.clone()
    }
    fn engine_shows(&self) -> bool {
        self.0.engine.borrow().shown.is_some()
    }
    fn is_hosted(&self, host: &str) -> bool {
        self.0.engine.borrow().hosted.iter().any(|h| h == host)
    }
    // (Safari's: none on Windows.)
    fn safari_profiles(&self) -> Vec<String> {
        Vec::new()
    }
    // (Chrome's and Edge's: the copies linked now.)
    fn profiles(&self, browser: &str) -> Vec<String> {
        self.0.links.try_borrow().ok().and_then(|l| l.as_ref().map(|l| l.profiles(browser))).unwrap_or_default()
    }
    // (The copies' links, as the runner keeps them: none while they're in a call of their own.)
    fn link_epoch(&self, profile: &str) -> Option<String> {
        self.0.links.try_borrow().ok()?.as_ref()?.epoch(profile)
    }
    fn link_slow(&self, profile: &str) -> Option<f64> {
        let now = self.0.now();
        self.0.links.try_borrow().ok()?.as_ref()?.slow(profile, now)
    }
    // (The apps' list's names; whether one runs: the engine's open reads it.)
    fn app_name(&self, bundle: &str) -> Option<String> {
        self.0.app_names.borrow().get(bundle).cloned()
    }
    fn app_runs(&self, _bundle: &str) -> Option<bool> {
        None
    }
    fn shows_alone(&self, _host: &str) -> bool {
        true
    }
    fn stop_hiding_woken(&self, _bundle: &str) {}
    fn window_ids_of(&self, _profile: &str) -> Vec<i64> {
        Vec::new()
    }
    fn wall(&self) -> f64 {
        std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map_or(0.0, |d| d.as_secs_f64())
    }
    fn set_showing(&self, window: i64, label: Option<&str>, app: Option<&str>, pace: Pace) {
        let now = self.0.now();
        self.0.with(window, |w| w.set_showing(label, app, pace, now));
    }
    fn set_copy_slow(&self, window: i64, on: bool) {
        let now = self.0.now();
        self.0.with(window, |w| w.set_copy_slow(on, now));
    }
    fn set_margin_page(&self, window: i64, page: Option<&str>) {
        self.0.with(window, |w| w.set_margin_page(page));
    }
    fn push(&self, window: i64, json: &str) {
        self.0.with(window, |w| w.surface.push(json));
    }
    fn set_loading(&self, window: i64, label: Option<&str>, app: Option<&str>) {
        let now = self.0.now();
        self.0.with(window, |w| w.set_loading(label, app, now));
    }
    // (A split's panes: with the engine.)
    fn set_pane_loading(&self, _window: i64, _item: Option<&str>, _label: Option<&str>, _app: Option<&str>) {}
    fn set_loading_tabs(&self, _window: i64, _numbers: &[i64]) {}
    fn changed(&self) {
        if !self.0.dirty.replace(true) {
            (self.0.wake)();
        }
    }
    fn set_elsewhere(&self, window: i64, label: Option<&str>, app: Option<&str>, picture: Option<&str>) {
        let now = self.0.now();
        self.0.with(window, |w| w.set_elsewhere(label, app, picture, now));
    }
    fn set_minimized(&self, window: i64, label: Option<&str>, app: Option<&str>, restorable: bool) {
        let now = self.0.now();
        self.0.with(window, |w| w.set_minimized(label, app, restorable, now));
    }
    fn set_failed(&self, window: i64, label: Option<&str>, app: Option<&str>, why: Option<&str>) {
        let now = self.0.now();
        self.0.with(window, |w| w.set_failed(label, app, why, now));
    }
    fn host_picture(&self, host: &str, wait: f64) -> Option<String> {
        let (window, page) =
            self.0.engine.borrow().pictured.iter().find(|(h, _, _)| h == host).map(|(_, w, p)| (*w, *p))?;
        let t = std::time::Instant::now();
        let picture = crate::window_picture::taken(window, page, std::time::Duration::from_secs_f64(wait.max(0.0)));
        // (Its time and whether it came: never the picture, nor the host.)
        let ms = t.elapsed().as_millis();
        self.0.say(
            false,
            &format!(
                "hosted: a hosted window pictured from its own surface: {} in {ms} ms",
                if picture.is_some() { "taken" } else { "none" }
            ),
        );
        picture
    }
    fn set_startup_stuck(&self, window: i64, why: Option<&str>) {
        self.0.with(window, |w| w.set_stuck(why));
    }
    fn clear_cover(&self, _window: i64) {}
    fn has_hosted_placement(&self, window: i64) -> bool {
        self.0.window(window).is_some_and(|w| w.hosted_placement().is_some())
    }
    fn has_idle_placement(&self, _window: i64) -> bool {
        false
    }
    fn prepares_out_of_sight(&self) -> bool {
        false
    }
    fn margin_active(&self) -> bool {
        self.0.front.get().is_some()
    }
    fn activate_margin(&self) {}
    fn woken_by_menu(&self, _profile: &str) -> bool {
        false
    }
    fn unopenable(&self, _profile: &str) -> bool {
        false
    }
    fn safari_run(&self) -> Option<SafariRun> {
        None
    }
    fn log(&self, warn: bool, text: &str) {
        self.0.say(warn, text);
    }
    // (The settings the windows draw: margin-core's window source's, kept by the runner.)
    fn settings(&self) -> Value {
        self.0.settings.borrow().clone()
    }
    fn card_rect(&self, window: i64) -> Option<Rect> {
        self.0.window(window).and_then(|w| w.card_rect())
    }
    fn hosted_page(&self, window: i64) -> Option<Rect> {
        self.0.window(window).and_then(|w| w.hosted_placement()).map(|p| p.page)
    }
    // (Windows' IDNA: with the palette's addresses; until then a name outside ASCII isn't taken as a web address.)
    fn idna(&self, _host: &str) -> bool {
        false
    }
    fn url_host(&self, _url: &str) -> Option<String> {
        None
    }
    fn window_number(&self, window: i64) -> i64 {
        window
    }
    fn window_full_screen(&self, window: i64) -> bool {
        self.0.window(window).is_some_and(|w| w.surface.full_screen())
    }
    fn window_full_screen_state(&self, window: i64) -> String {
        if self.window_full_screen(window) { "full screen" } else { "windowed" }.into()
    }
    fn window_why_not(&self, _window: i64) -> String {
        "its page hasn't reported a layout drawn hosting yet".into()
    }
    fn window_layout_mode(&self, _window: i64) -> Option<String> {
        None
    }
    fn hosted_placement(&self, window: i64) -> Option<(Placement, i64)> {
        self.0.window(window).and_then(|w| w.hosted_placement()).map(|p| (p, -1))
    }
    fn pane_layout(&self, window: i64) -> Option<PaneLayout> {
        self.0.window(window).and_then(|w| w.pane_layout())
    }
    fn remeasure(&self, window: i64) {
        self.0.with(window, |w| w.remeasure());
    }
    fn to_full_screen(&self, _window: i64) {}
    fn window_set_hosting(&self, window: i64, on: bool) {
        let now = self.0.now();
        self.0.with(window, |w| w.set_hosting(on, now));
        self.changed();
    }
    fn set_hosted(&self, window: i64, number: Option<i64>) {
        let now = self.0.now();
        self.0.with(window, |w| w.set_hosted(number, now));
        self.changed();
    }
    fn set_app_minimums(&self, _window: i64, _minimums: &[(String, Size)]) {}
    fn set_pane_minimums(&self, _window: i64, _minimums: &[(String, Size)]) {}
    fn set_panes_unopened(&self, _window: i64, _items: &[(String, &str)]) {}
    fn draws_unopened(&self) -> bool {
        false
    }
    // (A split's panes covered pane by pane while they open: Margin's window's page told, its holes cut again.)
    fn set_panes_cover(&self, window: i64, panes: &[margin_core::page::cover::CoverPane]) {
        self.0.with(window, |w| w.set_panes_cover(panes.to_vec()));
    }
    fn draws_panes(&self) -> bool {
        true
    }
    fn pane_band(&self, window: i64) -> Option<f64> {
        self.0.window(window).and_then(|w| w.pane_band())
    }
    fn follows_page(&self, _window: i64, _on: bool) {}
    fn hosted_moved(&self, _window: i64) {}
    fn full_screen_space(&self, _number: i64) -> Option<u64> {
        None
    }
    fn known_app_minimums(&self) -> Vec<(String, Size)> {
        Vec::new()
    }
    fn minimum(&self, _host: &str) -> Option<Size> {
        None
    }
    fn dragging(&self, _on: bool) -> bool {
        false
    }
    fn shown_fills_page(&self) -> bool {
        false
    }
    fn live_followers(&self) -> (i64, i64) {
        (0, 0)
    }
    fn follow(&self, _placement: &Placement, _rects: &[(&str, Rect)]) {}
}
