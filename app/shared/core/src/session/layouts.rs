//! Layouts and splits (docs/CORE-REFACTOR.md step 3, part 3; HostedSession `showSplit`, `paneRects`,
//! `pageAppMinimums`, `refreshPaneMinimums`, `applyLayout`, `leaveSplit`, `forgetInLayouts`, `prepare`),
//! transliterated as requests.rs is: each decision at the same point between the same awaits, Swift's `defer`s as the
//! after-steps of an inner flow, in reverse order of declaration (`applyLayout`'s are registered part-way: a return
//! before one is registered doesn't run it).
//!
//! - A layout is the window's main item (at the page area, or a split's pane's rect) and the others (a split's panes,
//!   the preview card) each at its rect and role; a profile's first web item uses its main window, a card its card
//!   window, the next ones `#pane1`…`#pane3` (a fourth refused). A web item whose window is there already gets its
//!   tab in front first, out of sight.
//! - A split's panes' rects are the page's `<m-pane>`s, waited for; room is checked before any window moves: a pane just
//!   added that has none leaves the split (layout.rs `no_room`, the library's `removeFromSplit`, the person told by a
//!   toast), one that was in it stays, laid out in what there is; panes whose window didn't open stay in it (their boxes
//!   say so, `set_panes_unopened`); the pane that had the keys keeps them when the one asked for failed.
//! - Margin's window is made ready first (`prepare`): one window hosts at a time (the other's item parked, pictured
//!   and drawn there as a card), in full screen, its page's full-screen layout, hosting, its page area measured.

use super::engine_op::EngineOp;
use super::failed::why;
use std::collections::{BTreeMap, BTreeSet};

use serde_json::{Value, json};

use super::hosting::{Ended, HostTarget};
use super::page_area::{placement_json, rect_json};
use super::state::{Extra, Layout, host_role_name};
use super::target::Target;
use super::{Core, Field, OpenItem, SAFARI_BUNDLE, object, swift_int};
use crate::browsers;
use crate::data::profiles::DEFAULT_PROFILE;
use crate::geometry::{Rect, cg};
use crate::host::layout::Role as HostRole;
use crate::host::layout::{Placement, Size};
use crate::hosted_browser::Role;
use crate::json;

use super::layout::{NO_ROOM_REASON, PANE_LEAST, PaneRoom, band_short, is_no_room, no_room};
use crate::page::Pace;

/// The addresses and items the panes being laid out open at (HostedSession `paneAddress`, `paneItem` by item, kept
/// for `showSplit`'s layout; `paneAddressFor`, `paneItemFor` by profile and role, for `requestSafariWindow`).
#[derive(Debug, Default)]
pub(crate) struct PaneOpens {
    pub(crate) address: BTreeMap<String, Option<String>>,
    item: BTreeMap<String, String>,
    pub(crate) address_for: BTreeMap<(String, Role), String>,
    pub(crate) item_for: BTreeMap<(String, Role), String>,
    /// By Margin window: the split shown there and its panes kept in it whose window didn't open (their boxes say so),
    /// as last told to the window (`set_panes_unopened`).
    unopened: BTreeMap<i64, (String, Vec<String>)>,
    /// The split being shown is asked for as one (`showSplit`), the only ask that adds a pane to it. Shown by an item of
    /// it (`activateTab`: a row clicked, the split put back by an undo) it's whole as the library has it.
    pub(crate) adding: bool,
    /// Why, by item (failed.rs `why`), and what each window was last told of them.
    whys: BTreeMap<String, &'static str>,
    whys_told: BTreeMap<i64, Vec<&'static str>>,
}

/// One part of a layout (HostedSession `LayoutPart`).
#[derive(Clone, Debug)]
struct Part {
    item: String,
    target: HostTarget,
    profile: Option<String>,
    url: String,
    role: HostRole,
    rect: Option<Rect>,
}

/// What the engine answered for a host of a layout: shown, or failed with its step's words and why; and how the
/// Swift writes the result (`"\(result)"`, for the log).
#[derive(Clone, Debug)]
pub(crate) struct Result {
    pub(crate) shown: bool,
    pub(crate) why: Option<String>,
    /// The step it failed at, as the engine names it.
    pub(crate) step: Option<String>,
    pub(crate) said: String,
    /// Its open given up for another item picked meanwhile (HostEngine `openWanted`: an app waiting for keys let go).
    pub(crate) superseded: bool,
}

impl Result {
    pub(crate) fn read(v: &Value) -> Result {
        let shown = v.get("shown").and_then(Value::as_str).is_some();
        let step = v.get("failed").and_then(Value::as_str).map(str::to_string);
        let superseded = step.as_deref() == Some("superseded");
        let why = v.get("why").and_then(Value::as_str).map(str::to_string);
        Result { shown, why, step, said: String::new(), superseded }
    }
}

/// `Int(x)` as the log lines print a CGFloat.
fn int(x: f64) -> i64 {
    x as i64
}

impl Core {
    // ---- the layouts kept ----

    pub(crate) fn layout_of(&self, w: i64) -> Option<Layout> {
        self.read(|s| s.layouts.get(&w).cloned())
    }

    pub(crate) fn has_layout(&self, w: i64) -> bool {
        self.read(|s| s.layouts.contains_key(&w))
    }

    pub(crate) fn set_layout_of(&self, w: i64, l: Option<Layout>) {
        self.edit(Field::Layouts, |s| match l {
            Some(l) => s.layouts.insert(w, l),
            None => s.layouts.remove(&w),
        });
        self.unopened_follow_layouts();
    }

    /// A split's panes kept in it whose window didn't open, in `w` (`split`'s; none: `[]`), each with why (`pane_why`):
    /// told to the window when it changes.
    pub(crate) fn set_unopened(&self, w: i64, split: &str, items: Vec<String>) {
        let mut told = Vec::new();
        {
            let mut p = self.panes.borrow_mut();
            let was = p.unopened.remove(&w).map(|(_, i)| i).unwrap_or_default();
            let whys: Vec<&'static str> = items.iter().map(|i| p.whys.get(i).copied().unwrap_or_default()).collect();
            let as_told = was == items && p.whys_told.get(&w).map_or(items.is_empty(), |t| *t == whys);
            if items.is_empty() {
                p.whys_told.remove(&w);
            } else {
                p.whys_told.insert(w, whys.clone());
                p.unopened.insert(w, (split.to_string(), items.clone()));
            }
            if as_told {
                return;
            }
            told.extend(items.into_iter().zip(whys));
        }
        self.ports.set_panes_unopened(w, &told);
    }

    /// Why `item` has no window in its split, for its pane's box (failed.rs `why`).
    pub(crate) fn pane_why(&self, item: &str, why: &'static str) {
        self.panes.borrow_mut().whys.insert(item.to_string(), why);
    }

    pub(crate) fn why_of_pane(&self, item: &str) -> &'static str {
        self.panes.borrow().whys.get(item).copied().unwrap_or_default()
    }

    /// The boxes of `w`'s split told again, a why of theirs another since.
    pub(crate) fn pane_whys_changed(&self, w: i64) {
        let its = self.panes.borrow().unopened.get(&w).cloned();
        if let Some((split, items)) = its {
            self.set_unopened(w, &split, items);
        }
    }

    /// The Margin windows whose split has panes kept unopened, and those.
    pub(crate) fn unopened_panes(&self) -> Vec<(i64, Vec<String>)> {
        self.panes.borrow().unopened.iter().map(|(w, (_, i))| (*w, i.clone())).collect()
    }

    /// The panes of split `split` kept unopened in `w` (their boxes say so), none when it isn't that split there.
    pub(crate) fn unopened_in(&self, w: i64, split: &str) -> Vec<String> {
        self.panes.borrow().unopened.get(&w).filter(|(s, _)| s == split).map(|(_, i)| i.clone()).unwrap_or_default()
    }

    /// The panes marked unopened in a window whose layout is no longer that split's: forgotten, the window told.
    fn unopened_follow_layouts(&self) {
        let stale: Vec<i64> = {
            let p = self.panes.borrow();
            p.unopened
                .iter()
                .filter(|(w, (split, _))| self.layout_of(**w).and_then(|l| l.split).as_deref() != Some(split.as_str()))
                .map(|(w, _)| *w)
                .collect()
        };
        for w in stale {
            {
                let mut p = self.panes.borrow_mut();
                p.unopened.remove(&w);
                p.whys_told.remove(&w);
            }
            self.ports.set_panes_unopened(w, &[]);
        }
    }

    /// The Margin windows whose layout has the item (`layout.filter { $0.value.items.contains(item) }`).
    pub(crate) fn layouts_with(&self, item: &str) -> Vec<i64> {
        self.read(|s| s.layouts.iter().filter(|(_, l)| l.has(item)).map(|(w, _)| *w).collect())
    }

    pub(crate) fn host_of(&self, item: &str) -> Option<String> {
        self.read(|s| s.open.get(item).map(|o| o.host.clone()))
    }

    // ---- split view (docs/PEEK-SPLIT.md §4) ----

    /// A split's item picked in `w`: the whole split shown, `focus` with the keys. Its panes are the split's items
    /// that can be hosted (web pages in Safari, Mac apps: each app once); fewer than two: `Alone` (the item is shown
    /// alone). Main is the pane that keeps its window (`split_main`: the window's layout of this split already: its main;
    /// else the page shown there when it's one of its web panes; else the split's first web pane, which uses its
    /// profile's main window, else its first pane).
    ///
    /// Main not shown is never the end of a split made (Tirth, 2026-11-29: a slow window never ends a split made), nor a
    /// pane of it shown alone under the split's boxes (the page draws the split whenever the item in front is one of its
    /// panes: 2026-12-01 00:12:21, one Safari page across both panes' boxes, the session "one item"):
    /// - its window went while the split was laid out (its host gone: its tab's show answered "Window not found"): laid
    ///   out again once, its window opened again, the panes shown kept;
    /// - else (its window didn't open, or did so again): kept in the split, its box saying so with Try Again
    ///   (`set_panes_unopened`), never asked again this time, and the next pane laid out as main. None left: `Ended`.
    ///
    /// Each pass ends on the engine's and the copy's answers; at most one per pane and one more.
    pub(crate) async fn show_split(&self, split: &super::Split, focus: &str, w: i64) -> SplitShown {
        let (mut panes, mut apps, mut webs) = (Vec::new(), BTreeSet::new(), Vec::new());
        for id in &split.panes {
            match self.target_of(id) {
                Some(Target::App { bundle, .. }) => {
                    if apps.insert(bundle.clone()) {
                        panes.push(id.clone());
                    } else {
                        self.note(format!("split {}: {id}: {bundle} is in it already (an app is one pane)", split.id));
                    }
                }
                Some(Target::Web { browser, .. }) if browsers::tabbed(&browser) => {
                    panes.push(id.clone());
                    webs.push(id.clone());
                }
                // (Chrome's and Edge's: each pane its item's own window, where the platform gives each item one.)
                Some(Target::Web { browser, .. })
                    if self.hosts_browser(&browser) && self.options.borrow().item_windows.contains(&browser) =>
                {
                    panes.push(id.clone());
                    webs.push(id.clone());
                }
                _ => self.note(format!("split {}: {id}: can't be a pane (not hosted beside others)", split.id)),
            }
        }
        if panes.len() < 2 || !panes.iter().any(|p| p == focus) {
            self.note(format!("split {}: fewer than two panes to show: {focus} alone", split.id));
            return SplitShown::Alone;
        }
        if self.requested_in(w).as_deref() != Some(focus) {
            // (The page lays the split out for the item in front.)
            self.set_requested(w, Some(focus));
            self.ports.changed();
        }
        // (The panes kept in the split whose window didn't open as main: not asked again this time, their boxes saying so.
        // First, where a browser is started for its pages, those of one that couldn't be. Picked over while it was waited
        // for, or the window closed: that one's show decides.)
        let hosts = self.hosts_asked.get();
        let ended = || {
            let over =
                self.ports.window(Some(w)).is_none() || self.requested_in(w).is_some_and(|r| !panes.contains(&r));
            self.wait_ended(w, hosts, over)
        };
        let mut kept: Vec<String> = match self.unlinked_browser_items(&webs, &ended).await {
            Ok(asked) => {
                for (item, why) in &asked {
                    self.pane_why(item, why);
                }
                asked.into_iter().map(|(i, _)| i).collect()
            }
            Err(why) => {
                if why == Ended::Elsewhere {
                    self.shows_later(w, focus);
                }
                self.settle_hosting();
                self.ports.changed();
                return SplitShown::Ended;
            }
        };
        let mut main = self.split_main(w, &split.id, &panes, &webs).unwrap_or_else(|| panes[0].clone());
        if !kept.is_empty() {
            let rest: Vec<&String> = panes.iter().filter(|p| !kept.contains(p)).collect();
            let Some(next) = rest.iter().find(|p| webs.contains(p)).or(rest.first()).map(|p| (*p).clone()) else {
                self.note(format!("split {}: its browser isn't linked: not shown", split.id));
                self.split_failed(w, focus).await;
                return SplitShown::Ended;
            };
            if kept.contains(&main) {
                main = next;
            }
        }
        let mut again = false;
        loop {
            // (A web pane's window not made yet is opened at its page, or blank when its tab is open elsewhere (moved in,
            // the blank page closed then): never Safari's empty new-tab page, whose address field keeps Safari's toolbar
            // down over the page. Its tab open elsewhere: the window made around that tab by the copy.)
            for id in &webs {
                let address =
                    if self.open_item(id).is_none() { self.item_url(id) } else { Some("about:blank".to_string()) };
                self.panes.borrow_mut().address.insert(id.clone(), address);
            }
            for id in &webs {
                if self.open_item(id).is_some() {
                    self.panes.borrow_mut().item.insert(id.clone(), id.clone());
                }
            }
            let extras: Vec<Extra> = self
                .split_laid_order(w, &split.id, &panes, &main)
                .iter()
                .filter(|p| **p != main && !kept.contains(p))
                .map(|p| Extra { item: p.clone(), role: host_role_name(HostRole::Pane).into(), rect: Rect::ZERO })
                .collect();
            let asked = Some((split.id.clone(), split.panes.clone()));
            let laid = self.apply_layout_kept(Some(w), &main, None, extras, Some(focus), asked, &kept).await;
            // (Its defers, in reverse: the addresses, then the items.)
            self.panes.borrow_mut().address.clear();
            self.panes.borrow_mut().item.clear();
            // (A page's profile found out only now, by its window's open, to be one Margin can't open: laid out once more,
            // in the default one then, `profile_fallback`. A single page has the same in requests.rs.)
            let still = self.ports.window(Some(w)).is_some() && self.requested_in(w).is_none_or(|r| panes.contains(&r));
            if !again && still && self.options.borrow().ready_ahead && webs.iter().any(|id| self.no_profile_for(id)) {
                again = true;
                self.note(format!(
                    "split {}: a page's profile can't be opened: laid out again in the default one",
                    split.id
                ));
                continue;
            }
            if self.layout_of(w).and_then(|l| l.split).as_deref() == Some(split.id.as_str()) {
                self.refresh_pane_minimums(w);
                return SplitShown::Shown;
            }
            let gone = match laid {
                Laid::MainNotShown { gone } => gone,
                // (Never laid out, nothing moved: the item alone, as before.)
                Laid::Before if kept.is_empty() && !again => return SplitShown::Alone,
                _ => return SplitShown::Ended,
            };
            // (Another item asked for in its window meanwhile, or its window closed: that one's show decides.)
            if self.ports.window(Some(w)).is_none() || self.requested_in(w).is_some_and(|r| !panes.contains(&r)) {
                self.settle_hosting();
                self.ports.changed();
                return SplitShown::Ended;
            }
            if gone && !again {
                again = true;
                self.note(format!(
                    "split {}: {main}: its window went while the split was laid out: laid out again, its window opened again",
                    split.id
                ));
                continue;
            }
            kept.push(main.clone());
            let rest: Vec<&String> = panes.iter().filter(|p| !kept.contains(p)).collect();
            let Some(next) = rest.iter().find(|p| webs.contains(p)).or(rest.first()).map(|p| (*p).clone()) else {
                self.note(format!("split {}: no pane's window opened: not shown", split.id));
                self.split_failed(w, focus).await;
                return SplitShown::Ended;
            };
            self.note(format!(
                "split {}: {main}: its window didn't open as the split's main: kept in the split (its box says so, Try Again); {next} laid out as main",
                split.id
            ));
            main = next;
        }
    }

    /// No pane of a split came: one card for the window, by why the one picked didn't.
    async fn split_failed(&self, w: i64, focus: &str) {
        let why = self.why_of_pane(focus);
        match why {
            why::OUTSIDE | why::QUITTING | why::ASKING => self.browser_outside(w, focus).await,
            _ => self.failing(w, focus, Some(why)),
        }
        self.settle_hosting();
        self.ports.changed();
    }

    /// The top band of a Chrome or Edge pane's window in `w` (page points), which the page's gap above a stacked one must
    /// hold: the one its page draws there (Windows), else the platform's own (`Options::item_band`, the Mac's: its page
    /// leaves at least a title bar above every stacked web pane).
    fn item_band(&self, w: i64) -> Option<f64> {
        self.ports.pane_band(w).or(self.options.borrow().item_band)
    }

    /// A web item not open whose Safari profile Margin can't open.
    fn no_profile_for(&self, item: &str) -> bool {
        let Some(Target::Web { browser, profile }) = self.target_of(item) else { return false };
        let p = self.resolve(profile.as_deref());
        browsers::tabbed(&browser)
            && p != DEFAULT_PROFILE
            && self.open_item(item).is_none()
            && self.ports.unopenable(&p)
    }

    /// The pane split `split`'s layout in `w` keeps in its main window (`show_split`'s main; `panes` the ones it can host,
    /// `webs` its web panes among them): the window's layout of this split already: its main; else the page shown there
    /// now when it's one of its web panes (a row dropped beside it on any side, docs/FLEX-SPLIT.md step 2: the page seen
    /// stays in its window, only the dropped one's window is made, never the page seen moved into a new one); else its
    /// first web pane (its profile's main window); else its first pane. None: no panes. `cover_list` and `pick_hosts` name
    /// the windows by it (`laid_order`).
    pub(crate) fn split_main(&self, w: i64, split: &str, panes: &[String], webs: &[String]) -> Option<String> {
        let had = self
            .layout_of(w)
            .and_then(|l| (l.split.as_deref() == Some(split) && panes.contains(&l.main)).then_some(l.main));
        had.or_else(|| self.shown_in(w).filter(|s| webs.contains(s)))
            .or_else(|| webs.first().cloned())
            .or_else(|| panes.first().cloned())
    }

    /// The order a split's panes `panes` (in the split's order) are laid out in `w`: `main` first, then the panes this
    /// split already has laid out there, in the order they were (so each keeps its profile's window: `#pane1`… go by this
    /// order), then the rest in the split's order. A pane added before one it had (dropped on its left) is never given
    /// that pane's window, which would move the page it showed into a new one (Tirth, 2026-12-20: "it loaded all split
    /// tabs").
    pub(crate) fn split_laid_order(&self, w: i64, split: &str, panes: &[String], main: &str) -> Vec<String> {
        let had: Vec<String> = self
            .layout_of(w)
            .filter(|l| l.split.as_deref() == Some(split))
            .map(|l| l.extras.iter().filter(|e| e.role != "card").map(|e| e.item.clone()).collect())
            .unwrap_or_default();
        let mut out = vec![main.to_string()];
        out.extend(had.into_iter().filter(|i| i != main && panes.contains(i)));
        for p in panes {
            if !out.contains(p) {
                out.push(p.clone());
            }
        }
        out
    }

    /// The split's panes as `w`'s page lays them out now, each pane's rect by its item (`items` in that order: the
    /// split's, as the page has them), waited for (`pageWait`), the page asked to measure again at each look; None:
    /// not laid out so in time.
    async fn pane_rects(&self, w: i64, split: &str, items: &[String]) -> Option<BTreeMap<String, Rect>> {
        let now = || self.pane_rects_now(w, split, items);
        if let Some(r) = now() {
            return Some(r);
        }
        let page_wait = self.options.borrow().page_wait;
        let came = self
            .wait(page_wait, || {
                if now().is_some() {
                    return true;
                }
                self.ports.remeasure(w);
                false
            })
            .await;
        if !came {
            return None;
        }
        now()
    }

    /// Every pane's rect as the page lays split `split` out now, by item (None: another split, or other panes).
    fn pane_rects_now(&self, w: i64, split: &str, items: &[String]) -> Option<BTreeMap<String, Rect>> {
        let (id, panes) = self.ports.pane_layout(w)?;
        if id != split || panes.len() != items.len() || panes.iter().zip(items).any(|(p, i)| &p.0 != i) {
            return None;
        }
        Some(panes.into_iter().collect())
    }

    /// Every app's windows' known minimum as the page names their panes: a web page's (Safari's) as `web`, an app's by
    /// its bundle id, whether a window of it is open or not.
    fn page_app_minimums(&self) -> Vec<(String, Size)> {
        let mut out: BTreeMap<String, Size> = BTreeMap::new();
        for (bundle, m) in self.ports.known_app_minimums() {
            out.insert(if bundle == SAFARI_BUNDLE { "web".into() } else { bundle }, m);
        }
        out.into_iter().collect()
    }

    /// An app's known minimum changed (the engine's `onAppMinimums`): told to the Margin window hosting (none: the
    /// front one, as `window(nil)` is), with its split's panes' floors: an app may say its smallest size only after the
    /// split is laid out (HostsMachine's, 2026-12-24). A split still being laid out says them itself once it is.
    pub(crate) fn app_minimums_changed(&self) {
        if let Some(w) = self.ports.window(self.hosting()) {
            let m = self.page_app_minimums();
            self.ports.set_app_minimums(w, &m);
            let laying = self.read(|s| s.panes_laying.contains_key(&w));
            if !laying && self.layout_of(w).is_some_and(|l| l.split.is_some()) {
                self.refresh_pane_minimums(w);
            }
        }
    }

    /// Each pane's window's minimum told to `w`'s page (the arrow that opens a pane to fit its app): the engine's, as
    /// learnt; and each pane's floor (a window-mode window's own size: its pane never laid out below it, its divider
    /// stopping there), told first so the page lays out once with both.
    pub(crate) fn refresh_pane_minimums(&self, w: i64) {
        let mut out: BTreeMap<String, Size> = BTreeMap::new();
        let mut floors: BTreeMap<String, Size> = BTreeMap::new();
        if let Some(l) = self.layout_of(w).filter(|l| l.split.is_some()) {
            for item in l.items() {
                let Some(h) = self.host_of(item) else { continue };
                if let Some(m) = self.ports.minimum(&h) {
                    out.insert(item.to_string(), m);
                }
                if let Some(f) = self.ports.floor(&h) {
                    floors.insert(item.to_string(), f);
                }
            }
        }
        self.ports.set_pane_floors(w, &floors.into_iter().collect::<Vec<_>>());
        self.ports.set_pane_minimums(w, &out.into_iter().collect::<Vec<_>>());
    }

    // ---- several visible items (docs/PEEK-SPLIT.md §1) ----

    /// A whole layout of a Margin window's page area at once (`applyLayout`): `main` (at the page area, or
    /// `main_rect`: a split's pane), each of `extras` at its rect in its role (back to front), `focused` with the keys
    /// (None: main); a split's panes at its page's `<m-pane>`s.
    pub(crate) async fn apply_layout(
        &self,
        window: Option<i64>,
        main: &str,
        main_rect: Option<Rect>,
        extras: Vec<Extra>,
        focused: Option<&str>,
        split: Option<SplitAsked>,
    ) {
        if let Laid::MainNotShown { .. } =
            self.apply_layout_kept(window, main, main_rect, extras, focused, split, &[]).await
        {
            self.settle_hosting();
            self.ports.changed();
        }
    }

    /// The same, a split's `kept` panes (whose window didn't open as its main) left out of the asks and kept in the split
    /// unopened, their boxes saying so; how it ended for main.
    #[allow(clippy::too_many_arguments)]
    pub(crate) async fn apply_layout_kept(
        &self,
        window: Option<i64>,
        main: &str,
        main_rect: Option<Rect>,
        extras: Vec<Extra>,
        focused: Option<&str>,
        split: Option<SplitAsked>,
        kept: &[String],
    ) -> Laid {
        let Some(w) = self.ports.window(window) else {
            self.note("layout: no Margin window to lay it out in".into());
            return Laid::Before;
        };
        // (Another layout: what was placed before it no longer what's there.)
        self.placed.borrow_mut().remove(&w);
        let mut after = After::default();
        let laid = self.apply_layout_in(w, main, main_rect, extras, focused, split.as_ref(), kept, &mut after).await;
        // (Its defers, in reverse order of declaration, each only if it was reached.)
        if after.reveal {
            self.release_reveal(w);
        }
        if after.laying {
            self.edit(Field::PanesLaying, |s| s.panes_laying.remove(&w));
        }
        if after.pane_opens {
            let mut p = self.panes.borrow_mut();
            p.address_for.clear();
            p.item_for.clear();
        }
        laid
    }

    #[allow(clippy::too_many_arguments)]
    async fn apply_layout_in(
        &self,
        w: i64,
        main: &str,
        main_rect: Option<Rect>,
        extras: Vec<Extra>,
        focused: Option<&str>,
        split: Option<&SplitAsked>,
        kept: &[String],
        after: &mut After,
    ) -> Laid {
        if self.away(w) {
            self.note(format!("layout: w{w}: on another Desktop than the one in use: laid out as it's in front again"));
            return Laid::Before;
        }
        let had = self.layout_of(w);
        let had_items: Vec<String> = had.as_ref().map(|l| l.items().map(str::to_string).collect()).unwrap_or_default();
        let had_focus = had.map(|l| l.focused);
        // (What's on screen as this begins, and the split's panes there whose window didn't open.)
        let before: Vec<String> = had_items
            .iter()
            .cloned()
            .chain(self.shown_in(w))
            .chain(split.map(|(id, _)| self.unopened_in(w, id)).unwrap_or_default())
            .collect();
        let mut parts: Vec<Part> = Vec::new();
        let asked: Vec<(String, HostRole, Option<Rect>)> =
            std::iter::once((main.to_string(), HostRole::Main, main_rect))
                .chain(
                    extras.into_iter().map(|e| (e.host_role(), e.item, e.rect)).map(|(r, i, rect)| (i, r, Some(rect))),
                )
                .collect();
        self.turns_to(w).await;
        self.takes(w, &asked.iter().map(|a| a.0.clone()).collect::<Vec<_>>(), &[]).await;
        let mut roles = self.split_roles(w);
        for (i, (item, role, rect)) in asked.into_iter().enumerate() {
            // (The preview card: its profile's card window at the card's page, HostedPeek.swift.)
            if i > 0 {
                if let Some((p, url)) = self.card_part(&item) {
                    // (Its profile's browser's card window: Safari's, or Chrome's and Edge's own popup.)
                    let target = self.web_target(&p, Role::Card);
                    let label = browsers::name(&self.browser_of(&p)).to_string();
                    self.edit(Field::Labels, |s| s.labels.insert(target.id(), label));
                    parts.push(Part { item, target, profile: Some(p), url, role: HostRole::Card, rect });
                    continue;
                }
            }
            let Some(t) = self.target_of(&item) else {
                self.note(format!("layout: {item}: no target"));
                if i == 0 {
                    return Laid::Before;
                }
                continue;
            };
            let url = self.item_url(&item).unwrap_or_default();
            match t {
                Target::App { bundle, name } => {
                    let id = HostTarget::App(bundle.clone()).id();
                    let label =
                        self.ports.app_name(&bundle).or((!name.is_empty()).then_some(name)).unwrap_or(bundle.clone());
                    self.edit(Field::Labels, |s| s.labels.insert(id, label));
                    parts.push(Part { item, target: HostTarget::App(bundle), profile: None, url, role, rect });
                }
                Target::Web { browser, profile } => {
                    if !browsers::tabbed(&browser) {
                        // (Chrome's and Edge's: each part its item's own window (`BrowserItem`), the item shown in it
                        // once, then moved alone: issue #43. Never a profile's pane window.)
                        let own = self.hosts_browser(&browser) && self.options.borrow().item_windows.contains(&browser);
                        let known = self.browser_profile_now(&item, &browser, profile);
                        let Some(p) = known.filter(|_| own && role != HostRole::Card) else {
                            self.note(format!("layout: {item}: {browser} isn't laid out beside others here"));
                            if i == 0 {
                                return Laid::Before;
                            }
                            continue;
                        };
                        self.edit(Field::SafariWindows, |s| s.web_browsers.insert(p.clone(), browser.clone()));
                        let target = HostTarget::BrowserItem(browser.clone(), p.clone(), item.clone());
                        self.edit(Field::Labels, |s| s.labels.insert(target.id(), browsers::name(&browser).into()));
                        parts.push(Part { item, target, profile: Some(p), url, role, rect });
                        continue;
                    }
                    let space = self.space_of_item(&item);
                    let p = self.profile_opened(&self.resolve(profile.as_deref()), space.as_deref()).await;
                    let safari_role = if role == HostRole::Card {
                        Role::Card
                    } else {
                        let Some(its) = roles.next(&p, &item) else {
                            self.note(format!("layout: {item}: a profile's fourth pane: not laid out (three at most)"));
                            continue;
                        };
                        its
                    };
                    if let Role::Pane(_) = safari_role {
                        let mut o = self.panes.borrow_mut();
                        if let Some(Some(address)) = o.address.get(&item).cloned() {
                            o.address_for.insert((p.clone(), safari_role), address);
                        }
                        match o.item.get(&item).cloned() {
                            Some(at) => o.item_for.insert((p.clone(), safari_role), at),
                            None => o.item_for.remove(&(p.clone(), safari_role)),
                        };
                    }
                    let target = HostTarget::Safari(p.clone(), safari_role);
                    self.edit(Field::Labels, |s| s.labels.insert(target.id(), "Safari".into()));
                    parts.push(Part { item, target, profile: Some(p), url, role, rect });
                }
                Target::Margin { .. } | Target::Private { .. } => {
                    self.note(format!("layout: {item}: never laid out beside others"));
                    if i == 0 {
                        return Laid::Before;
                    }
                }
            }
        }
        if parts.first().is_none_or(|lead| lead.item != main) {
            return Laid::Before;
        }
        // (The panes just added to what's on screen: none of a split shown afresh or put back, which was whole before.)
        let was = |p: &Part| before.contains(&p.item);
        let adding = split.is_some() && self.panes.borrow().adding;
        let new: Vec<String> = match adding && parts.iter().any(was) {
            true => parts.iter().filter(|p| p.role == HostRole::Pane && !was(p)).map(|p| p.item.clone()).collect(),
            false => Vec::new(),
        };
        for p in parts.iter().filter(|p| p.role == HostRole::Card).filter_map(|p| p.profile.clone()) {
            self.card_here(w, &p).await;
        }
        let mut tabbed: BTreeSet<String> = BTreeSet::new();
        // (With the split's panes whose window didn't open: picked still, one of those isn't another item picked since. The
        // rest was left where it lay, no split said, after each start with the pane used last not to be had, 2026-12-24.)
        let items: Vec<String> = parts.iter().map(|p| p.item.clone()).chain(kept.iter().cloned()).collect();
        for part in parts.clone() {
            if part.profile.is_some() && self.ports.is_hosted(&part.target.id()) {
                // (A pick holding the screen: the tab before the windows move, or the page area's loader once it's
                // slow: screen.rs.)
                let label = self.title_of(&part.item).unwrap_or_else(|| "Safari".into());
                if self.tab_under_hold(w, &label, &items, self.show_tab(&part, w, &items)).await {
                    tabbed.insert(part.item.clone());
                } else if let (Some(p), HostTarget::Safari(_, role)) = (&part.profile, &part.target)
                    && let Some(old) = self.safari_window(p, *role).filter(|n| self.window_lost(p, *n))
                    && self.layout_wanted(w, &items)
                {
                    // (Its window's id gone for good, every show there refused: given up, and hosted below as one that
                    // isn't there yet, as `show_web` does for a page alone.)
                    self.give_up_window(p, *role, old, &part.target, &part.item).await;
                }
            }
        }
        // (Picked over meanwhile, a tab's show given up for it: nothing moved, nothing kept; the newer pick lays itself
        // out. Laid out all the same, its windows went where it says with the tabs they had.)
        if !self.layout_wanted(w, &items) {
            let next = self.requested_in(w).unwrap_or_default();
            self.note(format!("layout: {main}: given up for {next} picked since: nothing moved"));
            return Laid::Other;
        }
        after.pane_opens = true;
        let Some((placement, token, space)) = self.prepare(w, &parts[0].target).await else {
            self.settle_hosting();
            return Laid::Before;
        };
        let theirs: Vec<String> = parts.iter().map(|p| p.target.id()).collect();
        self.takes(w, &items, &theirs).await;
        // (A split: every pane's rect as the page lays the split out, docs/PEEK-SPLIT.md §4.)
        if let Some((split_id, items)) = split {
            let Some(mut rects) = self.pane_rects(w, split_id, items).await else {
                let wait = super::hosting::swift_double(self.options.borrow().page_wait);
                self.note(format!(
                    "layout: split {split_id}: Margin's window {w}'s page didn't lay its panes out within {wait} s: not shown"
                ));
                self.settle_hosting();
                return Laid::Before;
            };
            // (The preview card over the split keeps its own rect, its <m-preview-page>'s: it's no pane.)
            for p in parts.iter_mut().filter(|p| p.role != HostRole::Card) {
                p.rect = rects.get(&p.item).copied();
            }
            if parts.iter().any(|p| p.rect.is_none()) {
                self.note(format!("layout: split {split_id}: a pane with no rect from the page: not shown"));
                self.settle_hosting();
                return Laid::Before;
            }
            // (A Chrome or Edge pane below another, stacked: its window's band lies in the gap above it, under Margin's
            // window, once the page draws a band that tall there (`hostBand`); short (the page not told yet), the page
            // asked to lay out again within its wait; never, refused before anything moves, the item alone (MacPro,
            // 2026-12-01: a pane's band never shown).)
            let short_of = |parts: &[Part], rects: &BTreeMap<String, Rect>| {
                let list: Vec<(Rect, bool)> = parts
                    .iter()
                    .filter(|p| p.role != HostRole::Card)
                    .filter_map(|p| Some((*rects.get(&p.item)?, matches!(p.target, HostTarget::BrowserItem(..)))))
                    .collect();
                band_short(&list, self.item_band(w))
            };
            if short_of(&parts, &rects).is_some_and(|(_, band)| band.is_some()) {
                let wait = self.options.borrow().page_wait;
                let drawn = self
                    .wait(wait, || {
                        if self.pane_rects_now(w, split_id, items).is_some_and(|r| short_of(&parts, &r).is_none()) {
                            return true;
                        }
                        self.ports.remeasure(w);
                        false
                    })
                    .await;
                if drawn && let Some(again) = self.pane_rects_now(w, split_id, items) {
                    for p in parts.iter_mut().filter(|p| p.role != HostRole::Card) {
                        p.rect = again.get(&p.item).copied();
                    }
                    rects = again;
                }
            }
            if let Some((gap, band)) = short_of(&parts, &rects) {
                let band = band.map_or("none known".to_string(), |b| format!("band {}", int(b)));
                self.note(format!(
                    "layout: split {split_id}: a Chrome or Edge pane below another (stacked), gap {} above it, {band}: not laid out until the page draws its band between them",
                    int(gap)
                ));
                self.settle_hosting();
                return Laid::Before;
            }
            // (Room, before any window moves: every pane within the page area and at its least, or the ones just added go.)
            let rooms: Vec<PaneRoom<'_>> = parts
                .iter()
                .map(|p| PaneRoom { item: &p.item, role: p.role, rect: p.rect, least: Some(PANE_LEAST) })
                .collect();
            let added: Vec<&str> = new.iter().map(String::as_str).collect();
            if let Some(out) = no_room(&rooms, placement.page, &added) {
                let page = cg::standard(&placement.page);
                let list: Vec<String> = parts
                    .iter()
                    .filter(|p| p.role != HostRole::Card)
                    .map(|p| {
                        let r = p.rect.map(|r| cg::standard(&r)).map_or("-".to_string(), |r| {
                            format!("{}…{}×{}", int(r.min_x()), int(r.max_x()), int(r.height))
                        });
                        format!("{} {r} ", p.item)
                    })
                    .collect();
                self.note(format!(
                    "layout: split {split_id}: no room in the page area {}×{} ({}, each pane 220 at least): nothing moved",
                    int(page.width),
                    int(page.height),
                    list.join(", ")
                ));
                let keep = had_focus
                    .as_ref()
                    .filter(|f| parts.iter().any(|p| &p.item == *f) && !out.contains(f))
                    .cloned()
                    .unwrap_or_else(|| main.to_string());
                let failed: Vec<(String, Option<String>)> =
                    out.into_iter().map(|i| (i, Some(NO_ROOM_REASON.to_string()))).collect();
                self.leave_split(split_id, &failed, &keep, w).await;
                self.settle_hosting();
                return Laid::Other;
            }
        }
        // (The preview card still growing out of its link in the page: its window put in place once that's over, its tab
        // shown in it out of sight meanwhile (above); closed or hidden meanwhile: nothing of it laid out.)
        for part in parts.iter().filter(|p| p.role == HostRole::Card) {
            let Some(p) = &part.profile else { continue };
            if self.card(p).is_some_and(|c| c.open && c.growing) && !self.card_grow_over(p).await {
                self.note(format!("layout: {}: the card closed while it grew: not laid out", part.item));
                return Laid::Other;
            }
        }
        let first = parts[0].clone();
        let wanted: Vec<Value> = parts[1..]
            .iter()
            .filter_map(|p| {
                let r = p.rect?;
                Some(json!({ "target": p.target.json(), "role": host_role_name(p.role), "rect": rect_json(&r) }))
            })
            .collect();
        let focus_part = focused.and_then(|f| parts.iter().find(|p| p.item == f));
        // (A split's pane opened or placed again beside the panes shown: its loader over its own box, not the page
        // area's; main's too when this split is what the window shows already. The loading bar's `paneLoadingStep`.)
        let mut laying = false;
        if let Some((split_id, _)) = split
            && self.ports.engine_shown().is_some()
        {
            let again = self.layout_of(w).and_then(|l| l.split).as_deref() == Some(split_id.as_str());
            // (By host, the first part of a host kept: Swift's `uniquingKeysWith: { a, _ in a }`.)
            let mut list: BTreeMap<String, String> = BTreeMap::new();
            for (i, p) in parts.iter().enumerate() {
                if if i > 0 { p.role == HostRole::Pane } else { again } {
                    list.entry(p.target.id()).or_insert_with(|| p.item.clone());
                }
            }
            self.edit(Field::PanesLaying, |s| s.panes_laying.insert(w, list));
            laying = true;
        }
        after.laying = true;
        // (A pane whose window is made now: its loader kept over its box until its tab is in and its page has the
        // keys: `revealHeld`.)
        let made: Vec<String> = if !laying {
            Vec::new()
        } else {
            let mut made = Vec::new();
            for p in &parts[1..] {
                if p.role == HostRole::Pane && p.profile.is_some() && !self.ports.is_hosted(&p.target.id()) {
                    made.push(p.target.id());
                }
            }
            made
        };
        if !made.is_empty() {
            self.edit(Field::RevealHeld, |s| s.reveal_held.insert(w));
        }
        after.reveal = true;
        let args = json!({
            "main": first.target.json(),
            "mainRect": first.rect.map(|r| rect_json(&r)),
            "extras": wanted,
            "focused": focus_part.map(|p| p.target.id()),
            "placement": placement_json(&placement, token),
            "window": self.ports.window_number(w),
            "space": space,
            // (The item picked in that window as this began: its apps' opens given up once another is picked, HostEngine
            // `openWanted`, an app held for the keys an app reads as it starts (host/keys.rs).)
            "sessionWindow": w,
            "item": self.read(|s| s.requested.get(&w).cloned()),
        });
        // (A page's own window on another Desktop that can't be brought over alone: made again here.)
        let mut emptied = Vec::new();
        for part in parts.iter().filter(|p| matches!(p.target, HostTarget::BrowserItem(..))) {
            emptied.push((part.item.clone(), self.made_again_here(w, &part.item, &part.target.id()).await));
        }
        let hosts: Vec<String> = parts.iter().map(|p| p.target.id()).collect();
        self.opening(&hosts, Some(w));
        let answer = self.engine(EngineOp::SetLayout, args).await;
        self.opening(&hosts, None);
        for (item, was) in emptied {
            self.window_emptied(&item, was);
        }
        let results = read_results(&answer);
        // (Given up for the item picked since: nothing of this layout kept or said; that item's own show lays it out.)
        if results.values().any(|r| r.superseded) {
            self.failing(w, focused.unwrap_or(main), None);
            self.note(format!("layout: {main}: given up for the item picked since"));
            return Laid::Other;
        }
        let mut shown_items: Vec<String> = Vec::new();
        for part in &parts {
            let r = results.get(&part.target.id());
            if !r.is_some_and(|r| r.shown) {
                let said = r.map_or("not laid out".to_string(), |r| r.said.clone());
                self.note(format!("layout: {}: not shown ({said})", part.item));
                self.pane_why(&part.item, r.and_then(|r| r.step.as_deref()).map_or(why::NONE, super::failed::of_step));
                continue;
            }
            if part.profile.is_some() && !tabbed.contains(&part.item) && !self.show_tab(part, w, &items).await {
                self.pane_why(&part.item, why::SILENT);
                continue;
            }
            if part.profile.is_none() {
                let o = OpenItem { host: part.target.id(), profile: None };
                self.edit(Field::Open, |s| s.open.insert(part.item.clone(), o));
            }
            shown_items.push(part.item.clone());
        }
        if !made.is_empty() {
            let new: Vec<&String> = made
                .iter()
                .filter(|id| parts.iter().any(|p| &p.target.id() == *id && shown_items.contains(&p.item)))
                .collect();
            // (Its page given the keys first, under its loader: a window Safari made keeps them in its address field.)
            self.engine(EngineOp::FocusPages, json!({ "hosts": new })).await;
            self.release_reveal(w);
        }
        let main_failed_why = results.get(&first.target.id()).filter(|r| !r.shown).and_then(|r| r.why.clone());
        if !shown_items.iter().any(|i| i == main) {
            if let Some((split_id, _)) = split {
                self.set_unopened(w, split_id, Vec::new());
            }
            // (A split's main not shown for another reason than room (its window didn't open, its tab wasn't shown):
            // `show_split` decides what comes next, and settles hosting only if nothing does. `gone`: the engine showed
            // its window in this layout and it's no longer hosted (it went while its tab was asked for).)
            if split.is_some() && !main_failed_why.as_deref().is_some_and(is_no_room) {
                let id = first.target.id();
                let gone = results.get(&id).is_some_and(|r| r.shown) && !self.ports.is_hosted(&id);
                return Laid::MainNotShown { gone };
            }
            // (A split's main that found no room beside the panes coming in: they go, so main is laid out again alone.)
            if let Some((split_id, _)) = split
                && main_failed_why.as_deref().is_some_and(is_no_room)
            {
                let incoming: Vec<&Part> = parts[1..].iter().filter(|p| new.contains(&p.item)).collect();
                let keep = had_focus
                    .as_ref()
                    .filter(|f| parts.iter().any(|p| &p.item == *f) && !incoming.iter().any(|p| &p.item == *f))
                    .cloned()
                    .unwrap_or_else(|| main.to_string());
                if !incoming.is_empty() {
                    let failed: Vec<(String, Option<String>)> =
                        incoming.iter().map(|p| (p.item.clone(), Some(NO_ROOM_REASON.to_string()))).collect();
                    self.leave_split(split_id, &failed, &keep, w).await;
                }
            }
            self.settle_hosting();
            self.ports.changed();
            return Laid::Other;
        }
        let focus =
            focused.filter(|f| shown_items.iter().any(|i| i == f)).map_or_else(|| main.to_string(), str::to_string);
        // (A split's pane that didn't come. Just added, and no room for it: out of the split, the rest laid out again:
        // `leave_split`.
        // Its window didn't open (Safari slow at a launch, its app not starting): kept in the split, its box saying so
        // with a way to try again (the page's `<m-pane-unopened>`), tried again whenever the split is shown; main keeps
        // its pane's rect (the engine's `layout_end_alone`), never stretched over the box. Tirth, 2026-11-29: a slow
        // window never ends a split made.)
        let mut unopened: Vec<String> = Vec::new();
        if let Some((split_id, _)) = split {
            let why_of = |p: &Part| results.get(&p.target.id()).filter(|r| !r.shown).and_then(|r| r.why.clone());
            let failed: Vec<&Part> =
                parts[1..].iter().filter(|p| p.role == HostRole::Pane && !shown_items.contains(&p.item)).collect();
            let (out, stay): (Vec<&Part>, Vec<&Part>) = failed
                .iter()
                .copied()
                .partition(|p| new.contains(&p.item) && why_of(p).as_deref().is_some_and(is_no_room));
            // (Kept already as main: never asked this time, its box saying so.)
            if let Some((_, order)) = split {
                unopened.extend(order.iter().filter(|i| kept.contains(i)).cloned());
            }
            for p in &stay {
                let why = why_of(p).unwrap_or_else(|| "not laid out".into());
                self.note(format!(
                    "split {split_id}: {}: kept in the split (it didn't open: {why}); its box says so, tried again when it's shown",
                    p.item
                ));
                unopened.push(p.item.clone());
            }
            self.set_unopened(w, split_id, unopened.clone());
            // (The pane that had the keys before keeps them, when the one asked to have them is what failed.)
            let asked_failed = focused.is_some_and(|f| out.iter().any(|p| p.item == f));
            let keep = if asked_failed {
                had_focus.clone().filter(|h| shown_items.contains(h)).unwrap_or_else(|| focus.clone())
            } else {
                focus.clone()
            };
            if !out.is_empty() {
                let failed: Vec<(String, Option<String>)> = out.iter().map(|p| (p.item.clone(), why_of(p))).collect();
                self.leave_split(split_id, &failed, &keep, w).await;
            }
        }
        let others: Vec<&Part> = parts[1..].iter().filter(|p| shown_items.contains(&p.item)).collect();
        // (A split with a pane kept unopened is still this window's split, main alone at its pane's rect: its rects
        // follow the page's panes, its row shows it again.)
        let layout = (!others.is_empty() || (split.is_some() && !unopened.is_empty())).then(|| Layout {
            main: main.to_string(),
            main_rect: first.rect,
            extras: others
                .iter()
                .map(|p| Extra {
                    item: p.item.clone(),
                    role: host_role_name(p.role).into(),
                    rect: p.rect.unwrap_or(Rect::ZERO),
                })
                .collect(),
            focused: focus.clone(),
            split: split.map(|(id, _)| id.clone()),
        });
        let none_left = others.is_empty();
        self.set_layout_of(w, layout);
        if let Some((id, items)) = split
            && self.layout_of(w).and_then(|l| l.split).as_ref() == Some(id)
            && !parts.iter().any(|p| p.role == HostRole::Card)
            && let Some(latest) = self.pane_rects_now(w, id, items)
            && let Some((area, _)) = self.ports.hosted_placement(w)
        {
            // Safari's toolbar band can disappear while setLayout opens the windows. Compare
            // with what we sent, in page order (which needn't be main first).
            let mut sent = super::page_area::HostRects::default();
            let mut changed = area != placement;
            for item in items.iter().filter(|item| shown_items.contains(item)) {
                if let Some(p) = parts.iter().find(|p| &p.item == item)
                    && let Some(rect) = p.rect
                {
                    sent.push(&p.target.id(), rect);
                    changed |= latest.get(item) != Some(&rect);
                }
            }
            if changed {
                self.page_rect_changed(w, &super::page_area::Frame::Ports);
            } else {
                let now = self.ports.now();
                self.placed.borrow_mut().insert(w, (super::page_area::placed_key(&placement, &sent), now));
            }
        }
        if split.is_some() && none_left {
            self.ports.set_pane_floors(w, &[]);
            self.ports.set_pane_minimums(w, &[]);
        }
        if self.read(|s| s.margin_pages.contains_key(&w)) {
            self.edit(Field::MarginPages, |s| s.margin_pages.remove(&w));
            self.ports.set_margin_page(w, None);
        }
        // (A card focused: the item under it stays the window's item shown, the sidebar's highlight (a split's focused
        // pane, as it was); the card isn't one.)
        let next = if self.is_card_item(&focus) {
            self.shown_in(w)
                .filter(|s| shown_items.contains(s) && !self.is_card_item(s))
                .unwrap_or_else(|| main.to_string())
        } else {
            focus.clone()
        };
        self.edit(Field::Shown, |s| s.shown.insert(w, next));
        // (A card the window drew goes: the split is what it shows now, outside.rs `card_item`.)
        self.clear_cards(w);
        if let Some(r) = self.requested_in(w)
            && (r == main || r == focus)
        {
            self.set_requested(w, None);
        }
        self.ports.changed();
        self.note(format!("layout: {} item(s) shown in Margin's window {w}, {focus} focused", shown_items.len()));
        Laid::Other
    }

    fn is_card_item(&self, item: &str) -> bool {
        super::card::is_card_item(item)
    }

    /// A card in a layout (`card:<profile>`, HostedPeek `cardPart`): its profile and its address; None: not a card's,
    /// or no such card.
    fn card_part(&self, item: &str) -> Option<(String, String)> {
        let p = item.strip_prefix(super::card::CARD_PREFIX)?;
        let c = self.card(p)?;
        Some((p.to_string(), c.url))
    }

    /// The copy's hostShow for the card's page (HostedPeek `cardShowPayload`): in the card's window only (`role`), at
    /// its address when it's a new one.
    fn card_show_payload(&self, item: &str, window_id: i64) -> Option<json::Object> {
        let p = item.strip_prefix(super::card::CARD_PREFIX)?;
        let c = self.card(p)?;
        let url = if c.url.is_empty() { "about:blank".to_string() } else { c.url };
        let mut out =
            object(json!({ "windowId": window_id, "itemId": super::card::CARD_TAG, "url": url, "role": "card" }));
        if c.fresh {
            out.insert("fresh".into(), json!(true));
        }
        Some(out)
    }

    /// A web item whose window is there already: its tab in front, out of sight, as a show does (`showTab`). Its copy
    /// asked until it answers, or another item (none of the layout's) is asked for in `w`, or Margin quits with its copy
    /// not reading it (`ask_held`).
    async fn show_tab(&self, part: &Part, w: i64, items: &[String]) -> bool {
        if let (Some(p), HostTarget::BrowserItem(..)) = (&part.profile, &part.target) {
            return self.show_own_tab(part, p, w, items).await;
        }
        let (Some(p), HostTarget::Safari(_, role) | HostTarget::Browser(_, _, role)) = (&part.profile, &part.target)
        else {
            return false;
        };
        let Some(window_id) = self.safari_window(p, *role) else { return false };
        let payload = match self.card_show_payload(&part.item, window_id) {
            Some(o) => o,
            None => {
                let url = if part.url.is_empty() { "about:blank" } else { part.url.as_str() };
                let pinned = self.pinned_or_favorite(&part.item);
                object(json!({ "windowId": window_id, "itemId": part.item, "url": url, "pinned": pinned }))
            }
        };
        let wanted = || self.layout_wanted(w, items);
        let mut shown = self.ask_held(p, "hostShow", payload.clone(), wanted).await;
        // (Its window's id gone, its copy's background started again: its windows found again by their pages and the
        // show asked once more in the one found, relearn.rs.)
        if shown.result.is_none() && shown.error.as_deref().is_some_and(super::relearn::window_not_found) {
            self.relearn_safari_windows(p).await;
            let now = self.window_now(p, window_id);
            if now != window_id && wanted() {
                self.note(format!("layout: {}: its window's id gone, found again: its tab asked for there", part.item));
                let mut again = payload;
                again.insert("windowId".into(), json!(now));
                shown = self.ask_held(p, "hostShow", again, wanted).await;
            }
        }
        let Some(result) = shown.result else {
            let why = shown.error.as_deref().unwrap_or("no answer");
            self.note(format!("layout: {}: its tab wasn't shown ({why})", part.item));
            return false;
        };
        // (Its page's colour, for its next quiet loader: quiet_loader.rs.)
        self.page_color_said(&part.item, &result);
        let o = OpenItem { host: part.target.id(), profile: Some(p.clone()) };
        self.edit(Field::Open, |s| s.open.insert(part.item.clone(), o));
        if let Some(tab) = swift_int(result.get("tabId")) {
            self.tab_known(&part.item, tab);
        }
        true
    }

    /// A Chrome or Edge pane's item in its own window: shown there by its copy the first time (`hostShow`: found in
    /// place when its popup was made around its tab); shown already, nothing asked (window moves alone: issue #43). The
    /// item open in it, used last, its profile's windows kept within the cap.
    async fn show_own_tab(&self, part: &Part, p: &str, w: i64, items: &[String]) -> bool {
        let id = part.target.id();
        let there = self.open_item(&part.item).is_some_and(|o| o.host == id);
        if !there {
            let Some((_, window_id)) = self.read(|s| s.item_windows.get(&part.item).cloned()) else {
                self.note(format!("layout: {}: no window of its own", part.item));
                return false;
            };
            let url = if part.url.is_empty() { "about:blank" } else { part.url.as_str() };
            let pinned = self.pinned_or_favorite(&part.item);
            let payload = object(json!({ "windowId": window_id, "itemId": part.item, "url": url, "pinned": pinned }));
            let wanted = || self.layout_wanted(w, items);
            let shown = self.ask_held(p, "hostShow", payload, wanted).await;
            let Some(result) = shown.result else {
                let why = shown.error.as_deref().unwrap_or("no answer");
                self.note(format!("layout: {}: its page wasn't shown in its window ({why})", part.item));
                return false;
            };
            self.page_color_said(&part.item, &result);
            self.set_open(&part.item, Some(OpenItem { host: id, profile: Some(p.to_string()) }));
            if let Some(tab) = swift_int(result.get("tabId")) {
                self.tab_known(&part.item, tab);
            }
        }
        self.edit(Field::SafariWindows, |s| {
            s.item_used.retain(|i| i != &part.item);
            s.item_used.push(part.item.clone());
        });
        self.keep_item_windows(p).await;
        true
    }

    /// Whether a layout of `items` in Margin window `w` is still wanted: nothing else picked there since, the window
    /// still there.
    fn layout_wanted(&self, w: i64, items: &[String]) -> bool {
        self.requested_in(w).is_none_or(|r| items.contains(&r)) && self.ports.window(Some(w)).is_some()
    }

    /// Panes just added to what's shown in `w` that didn't come for want of room (below a pane's least or its window's
    /// minimum, past the page area; one that was in the split already stays in it, `apply_layout_in`): out of the split at
    /// once, in the library (its `removeFromSplit`), the person told why (a toast), the rest laid out again by the show
    /// the removal asks for, `focus` keeping the keys.
    async fn leave_split(&self, split: &str, failed: &[(String, Option<String>)], focus: &str, w: i64) {
        // (Its next show is on its way: no card for a moment, for the pane picked neither.)
        for item in failed.iter().map(|(i, _)| i.as_str()).chain([focus]) {
            self.failing(w, item, None);
        }
        let mut room = false;
        let mut names: Vec<String> = Vec::new();
        for (item, why) in failed {
            let why = why.clone().unwrap_or_else(|| "not laid out".into());
            let no_room = is_no_room(&why);
            room = room || no_room;
            let title = self.title_of(item).filter(|t| !t.is_empty());
            // (Its 60 Characters counted as Unicode scalars, as step 1's caps.)
            let named = |t: String| format!("“{}”", t.chars().take(60).collect::<String>());
            names.push(title.map_or_else(|| if no_room { "that pane" } else { "a pane" }.into(), named));
            let how = if no_room { "no room for it" } else { "it didn't open" };
            self.note(format!("split {split}: {item}: out of the split ({how}: {why}); the rest laid out again"));
            self.perform("removeFromSplit", object(json!({ "windowId": w, "tabId": item, "focus": focus })));
        }
        let name = if names.len() == 1 { names.remove(0) } else { format!("{} panes", names.len()) };
        let text = if room {
            format!("Not enough room for {name} in Split View")
        } else {
            format!("{name} couldn’t open in Split View")
        };
        self.ports.push(w, &json!({ "type": "toast", "text": text }).to_string());
    }

    /// A host gone, or parked with nothing in its place: out of every layout (one that was main ends that layout).
    ///
    /// A split's pane that's `gone` (its app quit, its window closed by the person) leaves the others as they are: the
    /// split stays this window's, that pane kept in it unopened (its box says so, with Try Again), another its main one.
    /// With its layout gone, the pane left of two stayed at its old place when the sidebar was dragged then.
    pub(crate) fn forget_in_layouts(&self, host: &str, gone: bool) {
        let mut kept: Vec<(i64, String, Vec<String>)> = Vec::new();
        self.edit(Field::Layouts, |s| {
            let open = &s.open;
            let is = |item: &str| open.get(item).is_some_and(|o| o.host == host);
            let mut ended = Vec::new();
            for (w, l) in s.layouts.iter_mut() {
                let its: Vec<String> = l.items().filter(|i| is(i)).map(str::to_string).collect();
                if its.is_empty() {
                    continue;
                }
                let split = l.split.clone().filter(|_| gone);
                l.extras.retain(|e| !is(&e.item));
                if is(&l.main) {
                    // (An app before a page: a page's own window goes with its profile's main one.)
                    let pane = |app: bool| {
                        l.extras.iter().position(|e| {
                            e.host_role() == HostRole::Pane
                                && open.get(&e.item).is_some_and(|o| !app || o.profile.is_none())
                        })
                    };
                    let Some(i) = split.as_ref().and_then(|_| pane(true).or_else(|| pane(false))) else {
                        ended.push(*w);
                        continue;
                    };
                    let next = l.extras.remove(i);
                    l.main = next.item;
                    l.main_rect = Some(next.rect);
                }
                if !l.has(&l.focused.clone()) {
                    l.focused = l.main.clone();
                }
                match split {
                    Some(split) => kept.push((*w, split, its)),
                    None if l.extras.is_empty() => ended.push(*w),
                    None => {}
                }
            }
            for w in ended {
                s.layouts.remove(&w);
            }
        });
        for (w, split, its) in kept {
            let mut all = self.unopened_in(w, &split);
            all.extend(its.into_iter().filter(|i| !all.contains(i)).collect::<Vec<_>>());
            self.set_unopened(w, &split, all);
        }
        self.unopened_follow_layouts();
    }

    // ---- Margin's window ready to host ----

    /// Margin's window ready to host in its page area: in full screen (it always is; asked once more if it isn't, a
    /// safety check), its page drawing its own layout for hosting, its page area measured. None: it couldn't be.
    pub(crate) async fn prepare(&self, w: i64, _target: &HostTarget) -> Option<(Placement, i64, u64)> {
        if self.away(w) {
            self.note(format!("Margin's window {w}: on another Desktop than the one in use: nothing hosted"));
            return None;
        }
        self.turns_to(w).await;
        // (An engine that puts one window in another's place in one step: the other one is left as it is, below.)
        let at_once = self.options.borrow().ready_ahead;
        if !at_once
            && let Some(other) = self.hosting().filter(|o| *o != w)
            && let Some(was) = self.ports.window(Some(other))
        {
            // (One Margin window hosts at a time: the one shown in the other parked first. That window keeps its item
            // as a card, faded, and takes it back once it's in front. A web item's page pictured first, while its
            // window still shows it: its card there is that, faded.)
            let item = self.shown_in(other);
            let mut picture = None;
            if let Some(item) = &item {
                picture = self.page_picture(item).await;
            }
            self.engine(EngineOp::ParkShown, json!({ "why": "another Margin window hosts" })).await;
            self.edit(Field::Shown, |s| s.shown.remove(&other));
            self.set_hosting(None);
            self.ports.set_hosted(was, None);
            self.showing(was, None, None, Pace::Usual);
            self.ports.window_set_hosting(was, false);
            if let Some(item) = item {
                self.show_elsewhere(&item, was, picture.as_deref());
            }
        }
        // (This window's own card stays until it hosts (below): cleared before, its launcher was drawn in between.)
        // (A window that hosts as it is, windowed too: neither the full screen nor its layout waited for.)
        let as_it_is = self.options.borrow().hosts_windowed;
        if !as_it_is && !self.ports.window_full_screen(w) {
            let state = self.ports.window_full_screen_state(w);
            self.note(format!(
                "Margin's window {w} not in full screen (it always is while hosting is on: {state}): asked"
            ));
            self.ports.to_full_screen(w);
            let wait = self.options.borrow().full_screen_wait;
            if !self.wait(wait, || self.ports.window_full_screen(w)).await {
                let state = self.ports.window_full_screen_state(w);
                self.note(format!("Margin's window {w} didn't go full screen ({state}): nothing hosted"));
                return None;
            }
        }
        if !as_it_is && !self.wait(1.5, || self.ports.window_layout_mode(w).as_deref() == Some("fullscreen")).await {
            let mode = self.ports.window_layout_mode(w).unwrap_or_else(|| "none".into());
            self.note(format!(
                "Margin's window {w}: no full-screen layout from its page in 1.5 s ({mode}): its last one is used"
            ));
        }
        // (The other one stays as it is, and this one's card too, until what it shows is there: elsewhere.rs `arrived`.)
        if at_once && let Some(other) = self.hosting().filter(|o| *o != w && self.ports.window(Some(*o)).is_some()) {
            self.leaves(other);
        }
        self.ports.window_set_hosting(w, true);
        self.set_hosting(Some(w));
        let m = self.page_app_minimums();
        self.ports.set_app_minimums(w, &m);
        // (Its card, if it had one, goes now that it hosts: straight to the loader, never its launcher for a frame.)
        if !at_once {
            self.clear_elsewhere(w);
        }
        // (Asked to measure again at every look: a size the window took may not have been drawn yet.)
        let wait = self.options.borrow().page_wait;
        let measured = self
            .wait(wait, || {
                if self.ports.hosted_placement(w).is_some() {
                    return true;
                }
                self.ports.remeasure(w);
                false
            })
            .await;
        let placement = if measured { self.ports.hosted_placement(w) } else { None };
        let Some((placement, token)) = placement else {
            let why = self.ports.window_why_not(w);
            self.note(format!("Margin's window {w}: no page area ({why})"));
            return None;
        };
        let number = self.ports.window_number(w);
        Some((placement, token, self.ports.full_screen_space(number).unwrap_or(0)))
    }
}

/// A layout as a Swift caller asks for it (`applyLayout`'s call: `mainRect` `[x, y, w, h]` or null, `extras`
/// `[[item, role, x, y, w, h]]`, `split` `{ id, items }` or null).
pub(crate) fn layout_args(args: &json::Object) -> (Option<Rect>, Vec<Extra>, Option<SplitAsked>) {
    let rect = |v: &[Value]| match v {
        [x, y, w, h] => {
            Some(Rect::new(json::num(Some(x))?, json::num(Some(y))?, json::num(Some(w))?, json::num(Some(h))?))
        }
        _ => None,
    };
    let main_rect = json::array(args.get("mainRect")).and_then(|r| rect(r));
    let extras = json::array(args.get("extras"))
        .map(|l| {
            l.iter()
                .filter_map(|e| {
                    let e = e.as_array()?;
                    let item = e.first()?.as_str()?.to_string();
                    let role = super::state::host_role_named(e.get(1)?.as_str()?)?;
                    Some(Extra { item, role: host_role_name(role).into(), rect: rect(e.get(2..)?)? })
                })
                .collect()
        })
        .unwrap_or_default();
    let split = json::object(args.get("split")).and_then(|s| {
        let id = s.get("id")?.as_str()?.to_string();
        let items = json::array(s.get("items"))?.iter().filter_map(Value::as_str).map(str::to_string).collect();
        Some((id, items))
    });
    (main_rect, extras, split)
}

/// A split laid out: its id and its panes as the library has them (the page's `<m-pane>` order).
pub(crate) type SplitAsked = (String, Vec<String>);

/// How a split's show ended (`show_split`).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum SplitShown {
    /// The split shown (some panes perhaps kept unopened, their boxes saying so).
    Shown,
    /// It can't be one (fewer than two panes that can be hosted): the item is shown alone.
    Alone,
    /// Not shown, and never a pane of it alone instead (main's window didn't open, another item picked, no room…).
    Ended,
}

/// How a layout ended for its main (`apply_layout_kept`).
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Laid {
    /// A split's main not shown (its window didn't open, or its tab wasn't shown), not for want of room; `gone`: its
    /// window was shown in this layout and went before its tab was (not hosted now). Nothing settled yet: the caller
    /// decides.
    MainNotShown { gone: bool },
    /// Not laid out at all, nothing asked of the engine and nothing moved (no target for main, no Margin window to
    /// host, the page's panes not laid out in time): settled by the layout itself.
    Before,
    /// Anything else (laid out, given up for another pick, no room): settled by the layout itself.
    Other,
}

/// Which of `apply_layout`'s defers were reached.
#[derive(Default)]
struct After {
    pane_opens: bool,
    laying: bool,
    reveal: bool,
}

/// The engine's results of a layout, by host.
fn read_results(answer: &Value) -> BTreeMap<String, Result> {
    let mut out = BTreeMap::new();
    for row in json::array(answer.get("results")).map_or(&[][..], Vec::as_slice) {
        let Some([host, result, said]) =
            row.as_array().map(Vec::as_slice).and_then(|r| <&[Value; 3]>::try_from(r).ok())
        else {
            continue;
        };
        let Some(host) = host.as_str() else { continue };
        let mut r = Result::read(result);
        r.said = said.as_str().unwrap_or("").to_string();
        out.insert(host.to_string(), r);
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_engines_results_read() {
        let r = read_results(&json!({ "results": [
            ["safari:p", { "shown": "safari:p", "placed": true }, "shown(safari:p1, placed: true)"],
            ["app:x", { "failed": "place", "why": "below its window's minimum" }, "failed(M.HostStep.place, \"below\")"],
            ["bad"], [1, {}, ""],
        ] }));
        assert_eq!(r.len(), 2);
        assert!(r["safari:p"].shown && r["safari:p"].why.is_none());
        assert!(!r["app:x"].shown && r["app:x"].why.as_deref() == Some("below its window's minimum"));
        assert_eq!(r["app:x"].said, "failed(M.HostStep.place, \"below\")");
    }
}
