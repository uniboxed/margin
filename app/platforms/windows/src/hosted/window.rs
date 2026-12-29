//! One Margin window in `--hosted` (MarginWindowController.swift's part the core doesn't decide): it owns margin-core's
//! `Page`, reads its page's ops through the core (`Page::said`), answers its hello with the core's (`Page::hello`),
//! carries out what they say on its OS window (`Surface`), and tells its page what the core's builders write
//! (`page::push`). Nothing is decided here. OS-neutral; the Win32 window is `super::win32`'s.
//!
//! Coordinates: the page's (CSS pixels, the window's content from 0,0), as the page measures.

use std::cell::{Cell, RefCell};

use margin_core::geometry::Rect;
use margin_core::json::Object;
use margin_core::page::fill::{self, Rgba};
use margin_core::page::hello::HelloFacts;
use margin_core::page::said::Said;
use margin_core::page::{Pace, Page, Settled, push};
use serde_json::{Value, json};

/// What the OS's window does for it.
pub trait Surface {
    /// A message for its page (`marginApp.receive`).
    fn push(&self, json: &str);
    /// Shown (its page drawn).
    fn show(&self);
    /// Its content (page coordinates: 0,0 and its size).
    fn content(&self) -> Rect;
    fn full_screen(&self) -> bool;
    fn focused(&self) -> bool;
    /// The theme's window controls and drag regions (page coordinates).
    fn set_chrome(&self, controls: Option<Rect>, drags: &[Rect]);
    /// A field of Margin's wants the keys (true), or let go.
    fn keyboard(&self, on: bool);
    /// The page's grace runs until this time (the session's clock; None: none): its timer then calls `grace_over`.
    fn grace(&self, until: Option<f64>);
    /// The theme's ground, as the core reads it from the page's layout: what the window shows where the page draws
    /// nothing yet (before its first frame, while it loads again).
    fn ground(&self, colour: Rgba);
    /// The holes the hosted window shows through (page coordinates, each with its corners' radii), cut from the
    /// window's region, and what the theme draws over them (`fills`), Margin's again; no holes: Margin's window whole.
    fn holes(&self, holes: &[(Rect, [f64; 4])], fills: &[Rect]);
}

/// Holes in the page's coordinates, each with its corners' radii.
pub type Holes = Vec<(Rect, [f64; 4])>;

/// A split's panes as its page lays them out (`Page::panes`): its id and each pane's item and rect; None: no split.
fn pane_list(page: &Page, content: Rect) -> Option<(String, Vec<(String, Rect)>)> {
    page.panes(content).map(|(s, l)| (s.to_string(), l.map(|(i, r)| (i.to_string(), r)).collect()))
}

/// What an op of its page leaves for the caller.
#[derive(Clone, Debug, PartialEq)]
pub enum Heard {
    /// Carried out here, or nothing to do.
    Done,
    /// Its page drawn for the first time.
    Ready,
    /// A request of its source (the session's UI request), its `windowId` set as the Mac's `ask` sets it.
    Ask { name: String, arg: Object },
    /// Its close asked by the page (the command bar's Close Window), as its close button asks it.
    Close,
    /// Its minimize asked by the page (a theme's button).
    Minimize,
    /// Its own full screen toggled by the page (a theme's button).
    FullScreen,
    /// A line for the log.
    Log { warn: bool, text: String },
    /// Its ground changed (the layout's fills, the core's `fill::ground`): told to its surface, to be kept.
    Ground(Rgba),
    /// The preview card's place (its page's `<m-preview-page>`) moved: the session lays the card out there again.
    CardRect,
}

/// The facts the hello reads that aren't the window's own: the library's state, the themes, the apps (JSON), the
/// theme's package (None: Arcadia, bundled with the page), the browser.
pub struct Facts<'a> {
    pub state: &'a str,
    pub themes: &'a str,
    pub apps: &'a str,
    pub theme: Option<&'a str>,
    pub browser: &'a str,
}

pub struct MarginWindow<S: Surface> {
    pub id: i64,
    pub surface: S,
    page: RefCell<Page>,
    ready: Cell<bool>,
    /// Its page asked for its hello (MarginWindowController `asked`): told from then on.
    asked: Cell<bool>,
    tab_selection: Cell<bool>,
    /// The theme's package its page was last told (MarginWindowController `themeSent`).
    theme_sent: RefCell<Option<String>>,
    /// The theme's ground last known (its page's last layout, or kept from before it).
    ground: Cell<Option<Rgba>>,
    margin_page: RefCell<Option<String>>,
    /// The holes last cut with what's Margin's again over them, and whether its page area moved since the session was
    /// last told (`take_page_moved`).
    holes: RefCell<(Holes, Vec<Rect>)>,
    page_moved: Cell<bool>,
    /// The visible hosts' frames its page was last told while several were (`hostedFrames`; None: none said since one
    /// was shown alone, then `[]` once).
    frames_sent: RefCell<Option<String>>,
    /// The preview card's page box as its page last said it (`peekRect`, page coordinates; None: no card drawn).
    card_rect: Cell<Option<Rect>>,
    /// A web item's page as its window showed it before it left for another Margin window (a data URL): its page
    /// draws it faded under the card's words (`pagePicture`, apart from `pageState`: it's large; the Mac's
    /// `elsewherePicture`). In memory only, never logged.
    elsewhere_picture: RefCell<Option<String>>,
}

impl<S: Surface> MarginWindow<S> {
    /// `startup_label`: the loader's words while Margin starts (the session's `STARTUP_LABEL`).
    pub fn new(id: i64, surface: S, startup_label: &str) -> Self {
        MarginWindow {
            id,
            surface,
            page: RefCell::new({
                // (Windows' Margin window hosts as it is, windowed or maximized: its theme's own buttons kept.)
                let mut p = Page::new(margin_core::page::LOADER_GRACE, startup_label);
                p.set_hosts_windowed(true);
                p
            }),
            ready: Cell::new(false),
            asked: Cell::new(false),
            tab_selection: Cell::new(false),
            theme_sent: RefCell::new(None),
            ground: Cell::new(None),
            margin_page: RefCell::new(None),
            holes: RefCell::new((Vec::new(), Vec::new())),
            page_moved: Cell::new(false),
            frames_sent: RefCell::new(None),
            card_rect: Cell::new(None),
            elsewhere_picture: RefCell::new(None),
        }
    }

    pub fn ready(&self) -> bool {
        self.ready.get()
    }

    /// The ground known before its page's first layout (kept from the last run).
    pub fn with_ground(self, colour: Option<Rgba>) -> Self {
        self.ground.set(colour);
        self
    }

    pub fn ground(&self) -> Option<Rgba> {
        self.ground.get()
    }

    /// The windows' list its page reads (this one).
    pub fn windows_json(&self) -> String {
        push::windows_list(self.id, self.surface.full_screen(), self.surface.focused())
    }

    /// The reply to its page's `{ op: 'hello' }` (a page loaded, or loaded again: its state comes with it).
    pub fn hello(&self, f: &Facts) -> String {
        self.asked.set(true);
        self.tab_selection.set(false);
        *self.theme_sent.borrow_mut() = f.theme.map(str::to_owned);
        let windows = self.windows_json();
        let margin_page = self.margin_page.borrow();
        let picture = self.elsewhere_picture.borrow();
        let facts = HelloFacts {
            window_id: self.id,
            browser: f.browser,
            os: margin_core::shortcuts::Os::Windows,
            features: crate::features::FEATURES,
            mode: if self.surface.full_screen() { "fullscreen" } else { "windowed" },
            state: f.state,
            windows: &windows,
            themes: f.themes,
            apps: f.apps,
            margin_page: margin_page.as_deref(),
            page_minimum: None,
            pane_min: "{}",
            app_min: "{}",
            pane_loading: "null",
            picture: picture.as_deref(),
            hosted_frame: "null",
            hosted_frames: "[]",
            theme: f.theme,
            pane_unopened: "[]",
            outside_activates: false,
            pane_tiles: false,
        };
        self.page.borrow().hello(&facts)
    }

    /// An op its page said (its body's JSON as the page sent it), read by the core and carried out.
    pub fn said(&self, op: &str, body: &[u8]) -> Heard {
        if op == "tabSelection" {
            let active = serde_json::from_slice::<Value>(body).is_ok_and(|v| v["active"] == true);
            self.tab_selection.set(active);
            return Heard::Done;
        }
        let content = self.surface.content();
        // (The core's answer taken, the page let go, before the window is called: it may call back in.)
        let (said, rects, laid) = {
            let mut page = self.page.borrow_mut();
            // (A split's panes as laid out before a new layout: one that moves them places their windows again.)
            let laid = if op == "layout" { pane_list(&page, content) } else { None };
            let said = page.said(op, body, content);
            (said, page.said_rects().to_vec(), laid)
        };
        match said {
            Said::Ready => {
                if self.ready.replace(true) {
                    return Heard::Done;
                }
                self.surface.show();
                Heard::Ready
            }
            Said::Chrome { controls } => {
                self.surface.set_chrome(controls, &rects);
                Heard::Done
            }
            Said::Focus { on, was } => {
                if on != was {
                    self.surface.keyboard(on);
                }
                Heard::Done
            }
            Said::Ask { name, .. } if name == "window.close" => Heard::Close,
            Said::Ask { name, .. } if name == "window.minimize" => Heard::Minimize,
            Said::FullScreen => Heard::FullScreen,
            Said::Ask { name, mut arg } => {
                arg.entry("windowId").or_insert(Value::from(self.id));
                Heard::Ask { name, arg }
            }
            Said::Log { warn, text } => Heard::Log { warn, text },
            // (The card's page box: kept for the session (`card_rect`), a change told.)
            Said::PeekRect { rect: r, .. } => {
                if self.card_rect.replace(r) != r && r.is_some() {
                    Heard::CardRect
                } else {
                    Heard::Done
                }
            }
            // (What takes the pointer over the page area: the holes cut again around it.)
            Said::Hits { .. } => {
                self.cut();
                Heard::Done
            }
            // (The page area kept by the core; its ground, the colour most of its corners have, the last one known.)
            Said::Layout(_) => {
                // (Its page area kept by the core; a move while hosting told to the session, `take_page_moved`.)
                // (A split's panes laid out anew (turned, resized) count as a move too: their windows placed again.)
                let moved = {
                    let mut page = self.page.borrow_mut();
                    let before = page.page_rect();
                    page.update_page(content, None);
                    page.hosting() && (page.page_rect() != before || pane_list(&page, content) != laid)
                };
                if moved {
                    self.page_moved.set(true);
                }
                let colour = self.page.borrow().layout().and_then(|l| fill::ground(&l.fills));
                match colour {
                    Some(c) if Some(c) != self.ground.get() => {
                        self.ground.set(Some(c));
                        self.surface.ground(c);
                        Heard::Ground(c)
                    }
                    _ => Heard::Done,
                }
            }
            // (The positions the page wants: kept by the core, none told, as the page hears the pointer over the whole
            // window itself: appwindow.rs. The sidebar's drag, a haptic tick: not carried out yet, and not offered to the
            // page: features.rs.)
            Said::None
            | Said::Counts { .. }
            | Said::Want { .. }
            | Said::Resizing { .. }
            | Said::Haptic { .. }
            | Said::Drawn { .. } => Heard::Done,
        }
    }

    /// What it draws: the library's state (the session's `state_text`), and its theme's package again if that changed
    /// (another chosen, or a space with its own: MarginWindowController `stateChanged`).
    pub fn draw(&self, state: &str, theme: Option<&str>) {
        if !self.asked.get() {
            return;
        }
        self.surface.push(&push::state(state, &self.windows_json()));
        if let Some(theme) = theme
            && self.theme_sent.borrow().as_deref() != Some(theme)
        {
            *self.theme_sent.borrow_mut() = Some(theme.to_owned());
            self.surface.push(&push::envelope("theme", "theme", theme));
        }
    }

    /// Its list of windows again: whether it's the one in front changed (its buttons' look: the theme's).
    pub fn say_windows(&self) {
        self.tell(&push::envelope("windows", "list", &self.windows_json()));
    }

    /// A message for its page, once it has asked for its hello (before, its hello says it).
    pub fn tell(&self, json: &str) {
        if self.asked.get() {
            self.surface.push(json);
        }
    }

    /// While a group is selected, only the page can identify the items to close.
    pub fn close_selection(&self) -> bool {
        if !self.tab_selection.get() {
            return false;
        }
        self.tell(r#"{"type":"command","name":"close-selection"}"#);
        true
    }

    /// Margin's own page in its page area (None: the launcher): told once each change.
    pub fn set_margin_page(&self, page: Option<&str>) {
        if self.margin_page.borrow().as_deref() == page {
            return;
        }
        *self.margin_page.borrow_mut() = page.map(str::to_owned);
        if self.asked.get() {
            self.surface.push(&push::margin_page(page));
        }
    }

    // ---- hosting (the session's ports; MarginWindowController's `setHosting`, `setHosted`, `remeasure`) ----

    /// Hosting in its page area, or not (its launcher there again): its page told (`pageHosted`), its page area again.
    pub fn set_hosting(&self, on: bool, now: f64) {
        if self.page.borrow_mut().set_hosting(on).is_none() {
            return;
        }
        self.tell(&push::page_hosted(on));
        self.slides();
        let content = self.surface.content();
        self.page.borrow_mut().update_page(content, None);
        self.settle(now);
    }

    pub fn hosting(&self) -> bool {
        self.page.borrow().hosting()
    }

    /// The hosted window shown in its page area (its handle; None: none).
    pub fn set_hosted(&self, number: Option<i64>, now: f64) {
        if self.page.borrow_mut().set_hosted(number) == margin_core::page::HostedSaid::Changed {
            self.slides();
            self.settle(now);
        }
    }

    pub fn hosted(&self) -> Option<i64> {
        self.page.borrow().hosted()
    }

    fn slides(&self) {
        let change = self.page.borrow().slides_change();
        if let Some(on) = change {
            self.tell(&push::page_slides(on));
        }
    }

    /// The shown window's top band lying under Margin's window (the covered route, page points; None: none): its strip
    /// told to its page (`hostStrip`) and its holes cut again when it changed. Whether it did (the shown window is
    /// then placed again: `pageRect`).
    pub fn set_band(&self, band: Option<f64>) -> bool {
        if !self.page.borrow_mut().set_band(band) {
            return false;
        }
        let strip = self.page.borrow().strip();
        self.tell(&push::host_strip(strip));
        self.cut();
        true
    }

    /// The band its page draws above a stacked Chrome or Edge pane (margin-core `Page::set_pane_band`): told to its page
    /// (`hostBand`) when it changed, which lays its split out again with that band.
    pub fn set_pane_band(&self, band: Option<f64>) {
        if self.page.borrow_mut().set_pane_band(band) {
            let height = self.page.borrow().pane_band().unwrap_or(0.0);
            self.tell(&push::host_band(height));
        }
    }

    /// The preview card's page box as its page last said it (page coordinates); None: none drawn.
    pub fn card_rect(&self) -> Option<Rect> {
        self.card_rect.get()
    }

    /// The band its page draws above a stacked Chrome or Edge pane; None: none told.
    pub fn pane_band(&self) -> Option<f64> {
        self.page.borrow().pane_band()
    }

    /// Where the hosted window goes (the core's, from its page's layout drawn hosting); None: not measured yet.
    pub fn hosted_placement(&self) -> Option<margin_core::host::layout::Placement> {
        self.page.borrow().hosted_placement(self.surface.content(), None)
    }

    /// Its page asked to measure again (hosting, once it has asked for its hello).
    pub fn remeasure(&self) {
        if self.page.borrow().hosting() && self.asked.get() {
            self.surface.push(r#"{"type":"measure"}"#);
        }
    }

    /// Whether its page area moved while hosting since the last call.
    pub fn take_page_moved(&self) -> bool {
        self.page_moved.replace(false)
    }

    /// The holes as the core cuts them (`Page::place_hole`): the hosted window's frame and its caption buttons (page
    /// coordinates; None: unread), the page card's state deciding whether there's a hole at all. Told to its surface
    /// only when they changed.
    pub fn place_hole(&self, frame: Option<Rect>, buttons: Option<Rect>) {
        {
            let mut p = self.page.borrow_mut();
            p.set_visible(&[]);
            p.set_hosted_frame(frame);
            p.set_hosted_buttons(buttons);
        }
        self.cut();
        // (One again: its page told once that several no longer are.)
        if self.frames_sent.borrow_mut().take().is_some() {
            self.tell(r#"{"type":"hostedFrames","frames":[]}"#);
        }
    }

    /// A split's panes as its page lays them out now (margin-core `Page::panes`): the split and each pane's rect by its
    /// item, in the page's points; None: no split laid out (or not hosting).
    pub fn pane_layout(&self) -> Option<(String, Vec<(String, Rect)>)> {
        let p = self.page.borrow();
        let (split, panes) = p.panes(self.surface.content())?;
        Some((split.to_string(), panes.map(|(i, r)| (i.to_string(), r)).collect()))
    }

    /// Several hosts visible (a split's panes): each one's window, rect and role (`Page::set_visible`), their frames as
    /// Windows reads them; the holes cut for them all (`Page::place_holes`).
    pub fn place_visible(&self, list: &[margin_core::page::Shown], frames: Vec<(i64, Rect)>) {
        {
            let mut p = self.page.borrow_mut();
            p.set_visible(list);
            p.set_frames(frames);
        }
        self.cut();
        // (Their frames to its page as they change, the Mac's `hostedFrames`: a split's own drawing shows once a window
        // is in each pane, behaviors/split.ts `placedIn`, never after its 1.5 s fallback.)
        let json = self.page.borrow().hosted_frames_json(self.surface.content());
        if self.asked.get() && self.frames_sent.borrow().as_deref() != Some(json.as_str()) {
            self.tell(&format!(r#"{{"type":"hostedFrames","frames":{json}}}"#));
            *self.frames_sent.borrow_mut() = Some(json);
        }
    }

    /// A split's panes covered pane by pane while they open (margin-core page/cover.rs, `PickHold::Panes`): its page
    /// told the panes still loading, the holes cut again (each window within its pane once it's in).
    pub fn set_panes_cover(&self, panes: Vec<margin_core::page::cover::CoverPane>) {
        if self.page.borrow_mut().set_panes_cover(panes) {
            let message = self.page.borrow().panes_cover_message();
            self.tell(&message);
            self.cut();
        }
    }

    /// The holes cut again (`place_hole`'s, its frame and buttons as they were): the core's catch region over them,
    /// what the theme draws there (its `hits`) Margin's again, the whole window when the page asked for it.
    fn cut(&self) {
        let content = self.surface.content();
        let (holes, fills): (Holes, Vec<Rect>) = {
            let mut p = self.page.borrow_mut();
            let holes = match p.place_hole(content).ground {
                margin_core::page::Ground::None => Vec::new(),
                margin_core::page::Ground::One => vec![(p.ground_hole().rect, p.ground_hole().radii)],
                margin_core::page::Ground::Several => {
                    p.ground_holes().iter().map(|g| (g.rect, if g.has_radii { g.radii } else { [0.0; 4] })).collect()
                }
            };
            if p.pointer.slot().is_some_and(|s| s.capture_all) {
                (Vec::new(), Vec::new())
            } else {
                let region = p.pointer.region();
                let fills = if region.all || holes.is_empty() { Vec::new() } else { region.hits.to_vec() };
                (holes, fills)
            }
        };
        let now = (holes, fills);
        if *self.holes.borrow() != now {
            self.surface.holes(&now.0, &now.1);
            *self.holes.borrow_mut() = now;
        }
    }

    // ---- the page card's state (the session's ports): the Page's, settled, its page told ----

    pub fn set_showing(&self, label: Option<&str>, app: Option<&str>, pace: Pace, now: f64) {
        let new = self.page.borrow_mut().set_showing(label, app, pace);
        if new {
            self.settle(now);
        }
    }

    pub fn set_loading(&self, label: Option<&str>, app: Option<&str>, now: f64) {
        let new = self.page.borrow_mut().set_loading(label, app);
        if new {
            self.settle(now);
        }
    }

    pub fn set_copy_slow(&self, on: bool, now: f64) {
        let new = self.page.borrow_mut().set_copy_slow(on);
        if new {
            self.settle(now);
            self.tell_state();
        }
    }

    /// Its card (another Margin window's item, or none), and that item's page's picture: told its page first, apart.
    pub fn set_elsewhere(&self, label: Option<&str>, app: Option<&str>, picture: Option<&str>, now: f64) {
        let picture = label.and(picture);
        if picture != self.elsewhere_picture.borrow().as_deref() {
            *self.elsewhere_picture.borrow_mut() = picture.map(str::to_owned);
            if self.asked.get() {
                self.surface.push(&json!({ "type": "pagePicture", "data": picture }).to_string());
            }
        }
        let new = self.page.borrow_mut().set_elsewhere(label, app);
        if new {
            self.settle(now);
        }
    }

    /// Its card for an item whose app has only minimized windows (none: no card), and whether its window can be
    /// brought back.
    pub fn set_minimized(&self, label: Option<&str>, app: Option<&str>, restorable: bool, now: f64) {
        let new = self.page.borrow_mut().set_minimized(label, app, restorable);
        if new {
            self.settle(now);
        }
    }

    /// Its card for an item that couldn't be shown (none: no card), and why.
    pub fn set_failed(&self, label: Option<&str>, app: Option<&str>, why: Option<&str>, now: f64) {
        let new = self.page.borrow_mut().set_failed(label, app, why);
        if new {
            self.settle(now);
        }
    }

    pub fn set_stuck(&self, why: Option<&str>) {
        let new = self.page.borrow_mut().set_stuck(why);
        if new {
            self.tell_state();
        }
    }

    /// The grace is over (its timer): the loader, if the item still isn't in place.
    pub fn grace_over(&self) {
        let applied = self.page.borrow_mut().grace_over();
        self.surface.grace(None);
        if applied.changed {
            self.tell_state();
        }
    }

    fn settle(&self, now: f64) {
        let s = self.page.borrow_mut().settle(now);
        match s {
            Settled::Grace { .. } => {
                let until = self.page.borrow().grace_until();
                self.surface.grace(until);
            }
            Settled::Applied(a) => {
                self.surface.grace(None);
                if a.changed {
                    self.tell_state();
                }
            }
        }
    }

    fn tell_state(&self) {
        if self.asked.get() {
            let message = self.page.borrow().state_message();
            self.surface.push(&message);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[derive(Default)]
    struct Fake {
        pushed: RefCell<Vec<String>>,
        shown: Cell<u32>,
        chrome: RefCell<Option<(Option<Rect>, Vec<Rect>)>>,
        keys: RefCell<Vec<bool>>,
        grace: Cell<Option<f64>>,
        grounds: RefCell<Vec<Rgba>>,
        holes: RefCell<Vec<(Holes, Vec<Rect>)>>,
    }

    impl Surface for Fake {
        fn push(&self, json: &str) {
            self.pushed.borrow_mut().push(json.to_owned());
        }
        fn show(&self) {
            self.shown.set(self.shown.get() + 1);
        }
        fn content(&self) -> Rect {
            Rect { x: 0.0, y: 0.0, width: 1100.0, height: 680.0 }
        }
        fn full_screen(&self) -> bool {
            false
        }
        fn focused(&self) -> bool {
            true
        }
        fn set_chrome(&self, controls: Option<Rect>, drags: &[Rect]) {
            *self.chrome.borrow_mut() = Some((controls, drags.to_vec()));
        }
        fn keyboard(&self, on: bool) {
            self.keys.borrow_mut().push(on);
        }
        fn grace(&self, until: Option<f64>) {
            self.grace.set(until);
        }
        fn ground(&self, colour: Rgba) {
            self.grounds.borrow_mut().push(colour);
        }
        fn holes(&self, holes: &[(Rect, [f64; 4])], fills: &[Rect]) {
            self.holes.borrow_mut().push((holes.to_vec(), fills.to_vec()));
        }
    }

    fn window() -> MarginWindow<Fake> {
        MarginWindow::new(1, Fake::default(), "Getting you started")
    }

    fn said(w: &MarginWindow<Fake>, op: &str, v: Value) -> Heard {
        w.said(op, v.to_string().as_bytes())
    }

    const FACTS: Facts = Facts { state: "{\"spaces\":[]}", themes: "[]", apps: "[]", theme: None, browser: "" };

    #[test]
    fn close_selection_stays_in_its_window_and_ends_on_reload() {
        let w = window();
        w.hello(&FACTS);
        assert!(!w.close_selection());
        said(&w, "tabSelection", json!({ "active": true }));
        assert!(w.close_selection());
        assert!(!window().close_selection());
        assert_eq!(*w.surface.pushed.borrow(), [r#"{"type":"command","name":"close-selection"}"#]);
        said(&w, "tabSelection", json!({ "active": false }));
        assert!(!w.close_selection());
        said(&w, "tabSelection", json!({ "active": true }));
        w.hello(&FACTS);
        assert!(!w.close_selection());
    }

    #[test]
    fn its_hello_is_the_cores_with_its_own_facts() {
        let w = window();
        let v: Value = serde_json::from_str(&w.hello(&FACTS)).unwrap();
        assert_eq!(v["windowId"], 1);
        assert_eq!(v["host"], "app-window");
        assert_eq!(v["platform"]["os"], "windows");
        assert_eq!(v["mode"], "windowed");
        assert_eq!(v["state"], json!({ "spaces": [] }));
        assert_eq!(v["windows"], json!([{ "windowId": 1, "id": 1, "state": "normal", "focused": true }]));
        assert_eq!(v["pageState"], "empty");
        assert_eq!(v["theme"], Value::Null, "Arcadia, bundled with the page");
    }

    /// Its page's layout as the theme reports it windowed: a sidebar of 280, a title band of 48, 10 around.
    fn windowed_layout(hosted: bool) -> Value {
        json!({ "json": json!({
            "insets": { "left": 280, "top": 48, "right": 10, "bottom": 10 }, "radius": 10, "radii": [10, 10, 10, 10],
            "container": { "width": 1100, "height": 680 }, "mode": "windowed", "pageHosted": hosted,
        }).to_string() })
    }

    // A split's panes laid out anew (turned stacked, a divider moved) with the page area as it was: a move all the same,
    // so the session places their windows again (found by the end-to-end checks: a split turned stayed side by side).
    #[test]
    fn a_splits_panes_laid_out_anew_are_a_move_of_the_page_area() {
        let (w, _) = hosting_shown();
        let split = |panes: Value| {
            let mut v: Value = serde_json::from_str(windowed_layout(true)["json"].as_str().unwrap()).unwrap();
            v["split"] = json!("sp");
            v["panes"] = panes;
            w.said("layout", v.to_string().as_bytes())
        };
        split(json!([{ "id": "a", "rect": [280, 48, 400, 622] }, { "id": "b", "rect": [690, 48, 400, 622] }]));
        let _ = w.take_page_moved();
        split(json!([{ "id": "a", "rect": [280, 48, 400, 622] }, { "id": "b", "rect": [690, 48, 400, 622] }]));
        assert!(!w.take_page_moved(), "the same panes: nothing");
        split(json!([{ "id": "a", "rect": [280, 48, 810, 307] }, { "id": "b", "rect": [280, 363, 810, 307] }]));
        assert!(w.take_page_moved(), "turned stacked: a move");
    }

    #[test]
    fn hosting_windowed_its_page_area_then_the_hole_once_its_window_is_shown() {
        let w = window();
        w.hello(&FACTS);
        let said = |v: Value| w.said("layout", v["json"].as_str().unwrap().as_bytes());
        said(windowed_layout(false));
        assert_eq!(w.hosted_placement(), None, "not hosting");
        w.set_hosting(true, 0.0);
        assert!(w.surface.pushed.borrow().iter().any(|p| p == r#"{"type":"pageHosted","on":true}"#));
        assert_eq!(w.hosted_placement(), None, "the launcher's layout, from before");
        said(windowed_layout(true));
        let page = Rect::new(280.0, 48.0, 810.0, 622.0);
        assert_eq!(w.hosted_placement().map(|p| p.page), Some(page), "windowed: Windows hosts as it is");
        assert!(w.take_page_moved() && !w.take_page_moved(), "its page area moved while hosting: said once");
        // Nothing shown yet: no hole. Shown: its frame within the page area, the page's corners.
        w.place_hole(None, None);
        assert!(w.surface.holes.borrow().is_empty(), "nothing cut while nothing's shown");
        w.set_hosted(Some(0x10), 0.0);
        w.place_hole(Some(page), None);
        let holes = w.surface.holes.borrow().last().cloned().unwrap_or_default();
        assert_eq!(holes, (vec![(page, [10.0; 4])], vec![]));
        w.place_hole(Some(page), None);
        assert_eq!(w.surface.holes.borrow().len(), 1, "the same holes: not told again");
        w.set_hosting(false, 0.0);
        w.place_hole(None, None);
        assert_eq!(w.surface.holes.borrow().last(), Some(&(vec![], vec![])), "hosting nothing: whole again");
    }

    /// Hosting windowed with its window shown at the page area (the hole cut).
    fn hosting_shown() -> (MarginWindow<Fake>, Rect) {
        let w = window();
        w.hello(&FACTS);
        let said = |v: Value| w.said("layout", v["json"].as_str().unwrap().as_bytes());
        w.set_hosting(true, 0.0);
        said(windowed_layout(true));
        let page = Rect::new(280.0, 48.0, 810.0, 622.0);
        w.set_hosted(Some(0x10), 0.0);
        w.place_hole(Some(page), None);
        (w, page)
    }

    // The covered route: the shown window's band past the title band (48) a strip its page draws (`hostStrip`), the
    // window's page and its hole below it; none, the strip gone.
    #[test]
    fn a_covered_windows_band_is_a_strip_its_page_draws_the_hole_below_it() {
        let (w, page) = hosting_shown();
        let pushed = |w: &MarginWindow<Fake>| {
            w.surface.pushed.borrow().iter().filter(|p| p.contains("hostStrip")).cloned().collect::<Vec<_>>()
        };
        assert!(w.set_band(Some(80.0)), "past the title band: a strip");
        assert_eq!(pushed(&w), [r#"{"type":"hostStrip","height":32}"#]);
        let below = Rect::new(280.0, 80.0, 810.0, 590.0);
        assert_eq!(w.hosted_placement().map(|p| p.page), Some(below));
        assert_eq!(w.surface.holes.borrow().last().map(|h| h.0[0].0), Some(below), "cut again below the strip");
        assert!(!w.set_band(Some(80.0)), "the same: nothing told");
        assert!(w.set_band(None));
        assert_eq!(pushed(&w).last().map(String::as_str), Some(r#"{"type":"hostStrip","height":0}"#));
        assert_eq!(w.surface.holes.borrow().last().map(|h| h.0[0].0), Some(page));
    }

    // The card's page box (`peekRect`): kept for the session, a change told once; none drawn: none.
    #[test]
    fn the_cards_page_box_is_kept_and_a_change_told() {
        let (w, _) = hosting_shown();
        let rect = |r: Value| w.said("peekRect", json!({ "rect": r }).to_string().as_bytes());
        assert_eq!(rect(json!([360, 150, 1044, 700])), Heard::CardRect);
        assert_eq!(w.card_rect(), Some(Rect::new(360.0, 150.0, 1044.0, 700.0)));
        assert_eq!(rect(json!([360, 150, 1044, 700])), Heard::Done, "the same: nothing told");
        assert_eq!(rect(Value::Null), Heard::Done);
        assert_eq!(w.card_rect(), None);
    }

    // The band above a stacked Chrome or Edge pane: told its page (`hostBand`) at a whole point, once a change.
    #[test]
    fn a_stacked_panes_band_is_told_its_page_once_a_change() {
        let (w, _) = hosting_shown();
        let pushed = |w: &MarginWindow<Fake>| {
            w.surface.pushed.borrow().iter().filter(|p| p.contains("hostBand")).cloned().collect::<Vec<_>>()
        };
        w.set_pane_band(Some(69.6));
        w.set_pane_band(Some(70.0));
        assert_eq!(pushed(&w), [r#"{"type":"hostBand","height":70}"#]);
        assert_eq!(w.pane_band(), Some(70.0));
    }

    #[test]
    fn what_the_theme_draws_over_the_hole_takes_the_pointer_and_the_whole_window_when_it_asks() {
        let (w, page) = hosting_shown();
        // (The sidebar slid out over the page area: the core's catch region fills it again over the hole.)
        let sidebar = Rect::new(0.0, 0.0, 300.0, 680.0);
        said(&w, "hits", json!({ "rects": [[0, 0, 300, 680]], "all": false }));
        assert_eq!(w.surface.holes.borrow().last(), Some(&(vec![(page, [10.0; 4])], vec![sidebar])));
        said(&w, "hits", json!({ "rects": [[0, 0, 300, 680]], "all": false }));
        assert_eq!(w.surface.holes.borrow().len(), 2, "the same: not told again");
        // (More than it could list: Margin's whole window.)
        said(&w, "hits", json!({ "rects": [], "all": true }));
        assert_eq!(w.surface.holes.borrow().last(), Some(&(vec![], vec![])));
        said(&w, "hits", json!({ "rects": [], "all": false }));
        assert_eq!(w.surface.holes.borrow().last(), Some(&(vec![(page, [10.0; 4])], vec![])), "back to the hole");
    }

    #[test]
    fn ready_shows_it_once() {
        let w = window();
        assert_eq!(said(&w, "ready", json!({})), Heard::Ready);
        assert_eq!(said(&w, "ready", json!({})), Heard::Done);
        assert_eq!(w.surface.shown.get(), 1);
    }

    #[test]
    fn the_chrome_and_the_keys_carried_out() {
        let w = window();
        said(&w, "chrome", json!({ "controls": [900, 0, 138, 40], "drags": [[0, 0, 900, 40]] }));
        let (controls, drags) = w.surface.chrome.borrow().clone().unwrap();
        assert_eq!(controls, Some(Rect { x: 900.0, y: 0.0, width: 138.0, height: 40.0 }));
        assert_eq!(drags, vec![Rect { x: 0.0, y: 0.0, width: 900.0, height: 40.0 }]);
        said(&w, "focus", json!({ "on": true }));
        said(&w, "focus", json!({ "on": true }));
        said(&w, "focus", json!({ "on": false }));
        assert_eq!(*w.surface.keys.borrow(), vec![true, false], "each change once");
    }

    // The minimized card (core session/minimized.rs): set, its state pushed to the page at once with its way back; set
    // again the same, nothing new; taken off, the page back to its launcher.
    #[test]
    fn the_minimized_card_is_pushed_with_its_way_back_and_taken_off() {
        let w = window();
        w.hello(&FACTS);
        let count = |w: &MarginWindow<Fake>| w.surface.pushed.borrow().len();
        w.set_minimized(Some("Calculator"), Some("win.calc"), true, 1.0);
        let last = w.surface.pushed.borrow().last().cloned().unwrap();
        assert!(last.starts_with(r#"{"type":"pageState","state":"minimized""#), "{last}");
        assert!(last.contains(r#""restorable":true"#), "{last}");
        let n = count(&w);
        w.set_minimized(Some("Calculator"), Some("win.calc"), true, 1.5);
        assert_eq!(count(&w), n, "nothing new: nothing pushed");
        w.set_minimized(None, None, false, 2.0);
        assert_eq!(w.surface.pushed.borrow().last().unwrap(), r#"{"type":"pageState","state":"empty","label":null}"#);
    }

    #[test]
    fn a_request_of_its_source_carries_its_window() {
        let w = window();
        match said(&w, "perform", json!({ "name": "tab.select", "arg": { "id": "t-1" } })) {
            Heard::Ask { name, arg } => {
                assert_eq!(name, "tab.select");
                assert_eq!((arg["id"].clone(), arg["windowId"].clone()), (json!("t-1"), json!(1)));
            }
            other => panic!("{other:?}"),
        }
        // (The minimized card's Show it here, posted with no arg: asked of the session with its window, which routes it
        // to the core's `minimized.restore`.)
        match said(&w, "perform", json!({ "name": "minimized.restore" })) {
            Heard::Ask { name, arg } => {
                assert_eq!((name.as_str(), arg["windowId"].clone()), ("minimized.restore", json!(1)))
            }
            other => panic!("{other:?}"),
        }
        // (Its own window's close, minimize and full screen: carried out here, never asked of the library.)
        assert_eq!(said(&w, "perform", json!({ "name": "window.close" })), Heard::Close);
        assert_eq!(said(&w, "perform", json!({ "name": "window.minimize" })), Heard::Minimize);
        assert_eq!(said(&w, "perform", json!({ "name": "window.fullscreen" })), Heard::FullScreen);
        assert_eq!(
            said(&w, "log", json!({ "level": "warn", "text": "x" })),
            Heard::Log { warn: true, text: "x".into() }
        );
    }

    #[test]
    fn its_page_told_once_it_asked_and_each_change_once() {
        let w = window();
        w.set_margin_page(Some("settings"));
        w.draw("{}", None);
        assert!(w.surface.pushed.borrow().is_empty(), "no page yet: its hello says it");
        let v: Value = serde_json::from_str(&w.hello(&FACTS)).unwrap();
        assert_eq!(v["marginPage"], "settings");
        // (Asked, not drawn yet: told all the same, as the Mac's `asked`; a page with no space draws only once told
        // the state that has one.)
        w.set_margin_page(Some("settings"));
        w.set_margin_page(None);
        w.draw("{\"spaces\":[]}", None);
        assert_eq!(
            *w.surface.pushed.borrow(),
            vec![
                r#"{"type":"marginPage","page":null}"#.to_string(),
                r#"{"type":"state","state":{"spaces":[]},"windows":[{"windowId":1,"id":1,"state":"normal","focused":true}]}"#
                    .to_string(),
            ]
        );
        w.say_windows();
        assert_eq!(
            w.surface.pushed.borrow().last().map(String::as_str),
            Some(r#"{"type":"windows","list":[{"windowId":1,"id":1,"state":"normal","focused":true}]}"#)
        );
    }

    #[test]
    fn its_theme_told_again_only_when_it_changed() {
        let w = window();
        w.hello(&Facts { theme: Some("{\"id\":\"arcadia\"}"), ..FACTS });
        w.draw("{}", Some("{\"id\":\"arcadia\"}"));
        w.draw("{}", Some("{\"id\":\"pixel\"}"));
        w.draw("{}", Some("{\"id\":\"pixel\"}"));
        let themes: Vec<String> =
            w.surface.pushed.borrow().iter().filter(|m| m.starts_with("{\"type\":\"theme\"")).cloned().collect();
        assert_eq!(themes, vec![r#"{"type":"theme","theme":{"id":"pixel"}}"#.to_string()], "the hello's said it first");
    }

    fn layout(fills: &str) -> Value {
        serde_json::from_str(&format!(
            r#"{{"json":"{{\"insets\":{{\"left\":248,\"top\":8,\"right\":8,\"bottom\":8}},\"radius\":10,\"container\":{{\"width\":1100,\"height\":680}},\"mode\":\"windowed\",\"fills\":{fills}}}"}}"#
        ))
        .unwrap()
    }

    #[test]
    fn its_ground_is_the_cores_from_the_layouts_fills_told_once_each_change() {
        let w = window();
        let cream = r#"[\"rgb(240, 236, 228)\",\"rgb(240, 236, 228)\",\"rgb(17, 17, 17)\",\"rgb(240, 236, 228)\"]"#;
        let said = |v: Value| w.said("layout", v["json"].as_str().unwrap().as_bytes());
        let c = Rgba { r: 240.0 / 255.0, g: 236.0 / 255.0, b: 228.0 / 255.0, a: 1.0 };
        assert_eq!(said(layout(cream)), Heard::Ground(c), "the colour most corners have: the core's");
        assert_eq!(said(layout(cream)), Heard::Done, "the same: not again");
        assert_eq!(said(layout(r#"[]"#)), Heard::Done, "none said: the last one known stays");
        assert_eq!(*w.surface.grounds.borrow(), vec![c]);
        assert_eq!(w.ground(), Some(c));
    }

    #[test]
    fn a_ground_known_before_its_first_layout_is_its_own_until_then() {
        let c = Rgba { r: 0.1, g: 0.2, b: 0.3, a: 1.0 };
        let w = MarginWindow::new(1, Fake::default(), "Getting you started").with_ground(Some(c));
        assert_eq!(w.ground(), Some(c));
    }

    #[test]
    fn the_cards_state_settled_and_said() {
        let w = window();
        w.hello(&FACTS);
        // (Not hosting: its item in another window, its card at once.)
        w.set_elsewhere(Some("Notes"), Some("notes"), None, 1.0);
        assert_eq!(
            w.surface.pushed.borrow().last().unwrap(),
            r#"{"type":"pageState","state":"elsewhere","label":"Notes","bundleId":"notes"}"#
        );
        w.set_elsewhere(None, None, None, 2.0);
        assert_eq!(w.surface.pushed.borrow().last().unwrap(), r#"{"type":"pageState","state":"empty","label":null}"#);
        assert_eq!(w.surface.grace.get(), None);
    }

    #[test]
    fn a_web_items_card_takes_its_pages_picture_apart_from_its_state() {
        let w = window();
        w.hello(&FACTS);
        let pic = "data:image/jpeg;base64,QUJD";
        w.set_elsewhere(Some("A page"), Some("edge"), Some(pic), 1.0);
        let pushed = w.surface.pushed.borrow().clone();
        assert_eq!(
            pushed[pushed.len() - 2],
            format!(r#"{{"type":"pagePicture","data":"{pic}"}}"#),
            "its picture first"
        );
        assert!(pushed[pushed.len() - 1].starts_with(r#"{"type":"pageState","state":"elsewhere""#));
        let hello: Value = serde_json::from_str(&w.hello(&FACTS)).unwrap();
        assert_eq!(hello["pagePicture"], json!(pic), "a page loaded again has it");
        // The same again: nothing new; the card gone: its picture with it.
        let n = w.surface.pushed.borrow().len();
        w.set_elsewhere(Some("A page"), Some("edge"), Some(pic), 2.0);
        assert_eq!(w.surface.pushed.borrow().len(), n);
        w.set_elsewhere(None, None, Some(pic), 3.0);
        let pushed = w.surface.pushed.borrow().clone();
        assert!(pushed.contains(&r#"{"type":"pagePicture","data":null}"#.to_string()));
        assert!(!w.hello(&FACTS).contains("pagePicture"));
    }

    // A split's panes (several hosts visible): each one's hole within its own pane, the gap between them Margin's.
    #[test]
    fn several_hosts_visible_each_one_its_hole_within_its_pane() {
        let (w, _page) = hosting_shown();
        let left = Rect::new(280.0, 48.0, 400.0, 622.0);
        let right = Rect::new(690.0, 48.0, 400.0, 622.0);
        let list = [
            margin_core::page::Shown {
                window: 0x10,
                rect: left,
                z: 0,
                role: margin_core::page::role::MAIN,
                focused: false,
            },
            margin_core::page::Shown {
                window: 0x11,
                rect: right,
                z: 1,
                role: margin_core::page::role::PANE,
                focused: true,
            },
        ];
        w.place_visible(&list, vec![(0x10, left), (0x11, right)]);
        let (holes, _) = w.surface.holes.borrow().last().cloned().unwrap_or_default();
        let rects: Vec<Rect> = holes.iter().map(|h| h.0).collect();
        assert_eq!(rects.len(), 2, "{rects:?}");
        assert!(rects.contains(&left) && rects.contains(&right), "{rects:?}");
        // Their frames told its page (`hostedFrames`), once each change.
        let frames = |w: &MarginWindow<Fake>| {
            w.surface.pushed.borrow().iter().filter(|p| p.contains("hostedFrames")).cloned().collect::<Vec<_>>()
        };
        w.place_visible(&list, vec![(0x10, left), (0x11, right)]);
        assert_eq!(
            frames(&w),
            [
                r#"{"type":"hostedFrames","frames":[{"role":"main","focused":false,"z":0,"rect":[280,48,400,622]},{"role":"pane","focused":true,"z":1,"rect":[690,48,400,622]}]}"#
            ]
        );
        // Back to one alone: one hole again, its page told once that several no longer are.
        w.place_hole(Some(left), None);
        assert_eq!(w.surface.holes.borrow().last().map(|h| h.0.len()), Some(1));
        w.place_hole(Some(left), None);
        assert_eq!(frames(&w).last().map(String::as_str), Some(r#"{"type":"hostedFrames","frames":[]}"#));
        assert_eq!(frames(&w).len(), 2);
    }
}
