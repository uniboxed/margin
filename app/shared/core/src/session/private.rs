//! A browser's private window as an item of Margin's (⇧⌘N): one page of it in a private Margin window (private_window.rs), its
//! row, toolbar and keys Margin's own, or a whole window of the browser's own, its toolbar and its tabs in it, over the page area
//! as an app's is.
//!
//! **Kept in memory only.** Its item (`private-<n>`) is never in the library: no title, no address, no icon, no time, nothing
//! on disk and nothing to sync. Only three reads answer for it (items.rs `target_of`, `space_of_item`, `title_of`), so what
//! lists or writes items can't find it; the page is told of it beside the library's state (`private`, [`Core::private_text`]).
//! The log says the browser, the window's number and how long it took, never an address or a title.
//!
//! - `private.open { url? | query?, spaceId? }`: a new one, its row and its loader at once, in the private Margin window used
//!   last (none open, or no address: a new one of those); `private.show { id }`, `private.close { id? }` (its window's own
//!   close: the row stays until the window is gone), `private.dismiss` (its card's OK: the row goes), `private.outside` (its
//!   card's Open in ⟨browser⟩).
//! - Which browser ([`Core::private_browser`]): that of the space its Margin window came from, with its profile, unless Settings
//!   names another.
//! - How it's asked for ([`Core::private_window`], the engine's ask once it holds the browser's turn): of the copy, as a window
//!   of its page alone (`privatePage`: [`Private::bare`]). Margin's extension not let into private windows: the browser's own
//!   whole one, of the copy (`hostPrivateWindow`) or by the browser's own menu, which the platform presses. **Never a normal
//!   window in its place, and never another browser's**: what doesn't work is said by its card ([`why`]).
//! - A window of a browser Margin runs that nobody asked Margin for and no copy lists ([`Core::stray_window`]): an item too, in
//!   the normal windows (`window` none), with the same silence, called by its browser's name. Margin can't tell that it's
//!   private, so it never says so. One that is, by the copies' count of them, come while a private Margin window is in use (a
//!   page's own popup there, whose opener Safari doesn't say): that window's.

use std::rc::Rc;

use serde_json::{Map, Value, json};

use super::engine_op::EngineOp;
use super::failed::why as failed_why;
use super::hosting::{BrowserCopy, Ended, HostTarget};
use super::outside::theirs;
use super::private_window::{Bare, PRIVATE_SPACE, row_name};
use super::state::OpenItem;
use super::{Core, object, swift_int};
use crate::browsers::{self, PrivateWay};
use crate::geometry::Rect;
use crate::json;
use crate::page::Pace;

/// An item's id: this and its number (never one of the library's, which are uuids).
pub const PRIVATE_PREFIX: &str = "private-";
/// Its name, always: never the page's.
pub const PRIVATE_NAME: &str = "Private Window";
/// The setting that names the browser they open in (Settings › Browsers); none, or [`SAME`]: the space's.
pub const PRIVATE_SETTING: &str = "privateBrowser";
pub const SAME: &str = "same";
/// The longest address one is opened at.
pub const ADDRESS_MAX: usize = 8 * 1024;
/// How far a copy's word of a window may be from where the platform sees it (points).
const NEAR: f64 = 4.0;

/// What a copy says that isn't let into its browser's private windows.
pub(super) const NOT_ALLOWED: &str = "notAllowed";
/// A browser only just started has no copy linked yet: one that's expected is waited for this long (Safari's own takes 4 to 12 s
/// from a cold start), then it's asked by its menu.
const COPY_WAIT: f64 = 10.0;

/// Why one has no window, for its card (failed.rs, app/shared/ui/page-card.ts); the others are any page's.
pub mod why {
    /// Turned off in its browser: by whoever manages the Mac; `LIMITED`: by Screen Time.
    pub const OFF: &str = "privateOff";
    pub const LIMITED: &str = "privateLimited";
    /// The address isn't one it opens in private.
    pub const ADDRESS: &str = "privateAddress";
    /// Asked, and none came (or two, and Margin doesn't guess).
    pub const NONE: &str = "privateNone";
    /// Its browser is open outside Margin.
    pub const OUTSIDE: &str = "privateOutside";
    /// Its browser isn't set up yet.
    pub const SET_UP: &str = "privateSetUp";
    /// Margin's extension in its browser went, or isn't let into private windows any more: its page is there, and Margin can't
    /// draw its toolbar or steer it. Its Close.
    pub const LOST: &str = "privateLost";
    pub const ALL: [&str; 7] = [OFF, LIMITED, ADDRESS, NONE, OUTSIDE, SET_UP, LOST];
}

/// A card's why for one: a plain step's, said of a private window. (Nothing there ever says "try another way".)
pub(super) fn card_why(why: &'static str) -> &'static str {
    match why {
        failed_why::OUTSIDE => why::OUTSIDE,
        failed_why::NONE | failed_why::WINDOW | failed_why::SILENT | failed_why::ENDED | failed_why::START => why::NONE,
        other => other,
    }
}

/// One, as Margin knows it. (No `Debug`: its address and title are never printed.)
#[derive(Clone, Default, PartialEq)]
pub struct Private {
    pub id: String,
    pub number: u64,
    pub browser: String,
    /// The space's profile of that browser, when it names one; the copy it's asked of once that's known.
    pub profile: Option<String>,
    pub(super) copy: Option<String>,
    /// Its private Margin window (private_window.rs). None: a window nobody asked for, in the normal ones.
    pub window: Option<i64>,
    /// The library's space its row is in, one in the normal windows.
    pub space: Option<String>,
    /// Until its window is there.
    pub(super) url: Option<String>,
    /// Asked of Margin: a private window by the browser's own word. Else one that came by itself: its browser's window.
    pub asked: bool,
    /// The browser was asked for its window: never asked again while that one may come (a show that ended with none: the next
    /// asks anew).
    pub opened: bool,
    /// What its Margin window showed before it: shown again once it's gone.
    pub(super) before: Option<String>,
    /// Its page alone, in a window its browser's copy made for it: Margin's own row, toolbar and keys, as a web page's.
    pub bare: bool,
    /// What that copy says of its page (`privatePage`): here only, and gone as soon as the copy is.
    pub(super) title: String,
    pub(super) address: String,
    pub(super) icon: Option<Rc<str>>,
    pub(super) loading: bool,
    pub(super) audible: bool,
    pub(super) muted: bool,
    /// Whether there's a page to go back or forward to; None: not known.
    pub(super) back: Option<bool>,
    pub(super) forward: Option<bool>,
    /// Its tab, by its copy's number. `offered`: one that a private page opened, to be moved into a window of its own.
    pub(super) tab: Option<i64>,
    pub(super) offered: bool,
    /// Its copy is gone, or no longer let into private windows: nothing is known of its page, nothing can be asked of it.
    pub lost: bool,
    /// Asked to close: one whose page asks something first is shown for that, whatever else.
    pub(super) closing: bool,
}

impl Private {
    pub fn host(&self) -> HostTarget {
        HostTarget::Private(self.browser.clone(), self.number)
    }
    /// What Margin's own words call it (its loader, its cards, its Margin window's title): never its page's name.
    pub fn name(&self) -> String {
        if self.asked { PRIVATE_NAME.into() } else { format!("{} Window", browsers::name(&self.browser)) }
    }
    /// Its page can be steered: gone back in, sent to an address, reloaded.
    pub(super) fn steers(&self) -> bool {
        self.bare && !self.lost
    }
    /// What's known of its page, gone.
    pub(super) fn forget_page(&mut self) {
        self.title.clear();
        self.address.clear();
        self.url = None;
        self.icon = None;
        (self.loading, self.audible, self.muted) = (false, false, false);
        (self.back, self.forward) = (None, None);
    }
    /// Its row, as a page draws it (`active`: in front there). What's of its page: only of one Margin knows the page of.
    /// `opening`: its window isn't there yet, so nobody knows whether it'll be its page alone; whether it's still waited for.
    fn row(&self, active: bool, opening: Option<bool>) -> Value {
        let asked_at = self.url.as_deref().unwrap_or("");
        let name = match opening {
            Some(_) => row_name("", asked_at),
            None if self.bare => row_name(&self.title, &self.address),
            None => self.name(),
        };
        let mut out = json!({
            "id": self.id, "name": name, "browser": browsers::name(&self.browser), "app": browsers::mac_bundle(&self.browser),
            "spaceId": if self.window.is_some() { Some(PRIVATE_SPACE) } else { self.space.as_deref() },
            "active": active, "private": self.asked, "bare": self.bare,
        });
        if let Some(waits) = opening {
            out["opening"] = true.into();
            if waits {
                out["loading"] = true.into();
            }
            if !asked_at.is_empty() {
                out["url"] = asked_at.into();
            }
        }
        if !self.bare {
            return out;
        }
        for (key, text) in [("url", &self.address), ("title", &self.title)] {
            if !text.is_empty() {
                out[key] = text.as_str().into();
            }
        }
        if let Some(icon) = &self.icon {
            out["icon"] = (**icon).into();
        }
        for (key, on) in
            [("loading", self.loading), ("audible", self.audible), ("muted", self.muted), ("lost", self.lost)]
        {
            if on {
                out[key] = true.into();
            }
        }
        for (key, there) in [("back", self.back), ("forward", self.forward)] {
            if let Some(there) = there {
                out[key] = there.into();
            }
        }
        out
    }
}

/// Whether an item is one of these, by its id.
pub fn is_private(item: &str) -> bool {
    item.strip_prefix(PRIVATE_PREFIX).is_some_and(|n| !n.is_empty() && n.bytes().all(|b| b.is_ascii_digit()))
}

/// Whether a host is one of these's (`private:<browser>#<n>`), by its id.
pub fn is_private_host(host: &str) -> bool {
    host.starts_with("private:")
}

/// What a copy said of `hostPrivateWindow`: made, or why not ([`why`], or [`NOT_ALLOWED`]). An answer that isn't one of its own:
/// none came.
pub fn asked_of_copy(result: Option<&Map<String, Value>>) -> Result<(), &'static str> {
    let Some(r) = result else { return Err(why::NONE) };
    if r.get("made").and_then(Value::as_bool) == Some(true) {
        return Ok(());
    }
    Err(match r.get("why").and_then(Value::as_str) {
        Some("off") => why::OFF,
        Some("address") => why::ADDRESS,
        Some(NOT_ALLOWED) => NOT_ALLOWED,
        _ => why::NONE,
    })
}

/// Whether a copy lists a window where the platform sees one (its `hostWindows`: `windows`, and `others`, the ones with no
/// page): a page's, a popup's of one or any other window its extension may see. A private one never is.
pub fn listed(answer: &Map<String, Value>, at: Rect) -> bool {
    let lists = ["windows", "others"].into_iter().filter_map(|k| answer.get(k)?.as_array());
    lists.flatten().any(|w| {
        let n = |k: &str| json::num(w.get(k)).filter(|v| v.is_finite());
        let near = |k: &str, v: f64| n(k).is_some_and(|x| (x - v).abs() <= NEAR);
        near("left", at.x) && near("top", at.y) && near("width", at.width) && near("height", at.height)
    })
}

impl Core {
    pub(crate) fn private(&self, item: &str) -> Option<Private> {
        self.private.borrow().iter().find(|p| p.id == item).cloned()
    }

    fn private_of_host(&self, host: &str) -> Option<Private> {
        self.private.borrow().iter().find(|p| p.host().id() == host).cloned()
    }

    /// Whether `host` is a private page's alone, under Margin's own toolbar and keys.
    pub(crate) fn private_is_bare(&self, host: &str) -> bool {
        self.private_of_host(host).is_some_and(|p| p.bare)
    }

    pub(super) fn private_edit(&self, item: &str, f: impl FnOnce(&mut Private)) {
        if let Some(p) = self.private.borrow_mut().iter_mut().find(|p| p.id == item) {
            f(p);
        }
    }

    /// An item there still: the library's, or one of these.
    pub(crate) fn item_there(&self, item: &str) -> bool {
        self.item_value(item).is_some() || self.private(item).is_some()
    }

    /// The browser a private window asked for in `space` opens in, and the profile the space names of it: the one Settings
    /// names, else the space's own (Settings' "Same as web pages"; a space with none, the first Margin worked in).
    pub(crate) fn private_browser(&self, space: Option<&str>) -> (String, Option<String>) {
        let of = space.and_then(|s| self.library.item("spaces", s));
        let text = |k: &str| of.as_ref()?.get(k)?.as_str().filter(|t| !t.is_empty()).map(str::to_string);
        let settings = self.ports.settings();
        let default = settings.pointer("/browserSetup/chosen").and_then(Value::as_str).filter(|b| browsers::known(b));
        let its = text("browser")
            .filter(|b| browsers::known(b))
            .unwrap_or_else(|| default.unwrap_or(browsers::DEFAULT).into());
        let chosen = settings.get(PRIVATE_SETTING).and_then(Value::as_str).filter(|b| browsers::known(b));
        match chosen {
            Some(b) if b != its => (b.to_string(), None),
            _ => (its, text("profile")),
        }
    }

    /// The UI's `private.*` (None: not one of them, or not on this platform).
    pub(crate) fn private_press(&self, window: Option<i64>, kind: &str, payload: &Map<String, Value>) -> Option<Value> {
        if !self.options.borrow().private_windows {
            return None;
        }
        let text = |k: &str| payload.get(k).and_then(Value::as_str).filter(|t| !t.is_empty());
        let answer = |id: Option<String>| Some(json!({ "route": "answer", "value": { "ok": true, "result": id } }));
        let w = self.ports.window(window);
        // (A window's own ones alone: a private window's are no other's, whatever id is said.)
        let of = w.filter(|w| self.is_private_window(*w));
        let its = |id: &str| self.private(id).filter(|p| p.window == of);
        match kind {
            "private.open" => Some(match self.private_address(payload) {
                Ok(url) => self.private_elsewhere(w?, url, text("spaceId")),
                Err(refused) => refused,
            }),
            // (Settings' button, for the browser it names.)
            "private.allow" => Some(self.private_switch(text("browser").filter(|b| browsers::known(b))?)),
            "private.show" => {
                let id = text("id").filter(|i| its(i).is_some())?.to_string();
                self.private_pick(w?, &id);
                answer(Some(id))
            }
            "private.close" => {
                let id = text("id").map(str::to_string).or_else(|| w.and_then(|w| self.private_front(w)))?;
                its(&id)?;
                self.close_private(&id);
                answer(Some(id))
            }
            "private.dismiss" => {
                let id = w.and_then(|w| self.card_item(w))?;
                // (Its window there still, one Margin can't steer: closed, not left behind.)
                if self.ports.is_hosted(&its(&id)?.host().id()) {
                    self.close_private(&id);
                } else {
                    self.private_drop(&id);
                }
                answer(None)
            }
            "private.outside" => {
                let w = w?;
                let id = self.card_item(w)?;
                let p = self.private(&id)?;
                self.note(format!("private: one asked of {}, open outside Margin", p.browser));
                let core = self.rc()?;
                let browser = p.browser.clone();
                self.exec.enqueue(async move {
                    let said = core.waker("privateOutside", json!({ "browser": browser })).await;
                    if said.get("made") == Some(&Value::Bool(true)) {
                        core.private_drop(&id);
                    } else if core.card_item(w).as_deref() == Some(&id) {
                        let why = match said.get("why").and_then(Value::as_str) {
                            Some("off") if browsers::tabbed(&browser) => why::LIMITED,
                            Some("off") => why::OFF,
                            _ => why::NONE,
                        };
                        core.show_failed(&id, w, why);
                    }
                });
                answer(None)
            }
            _ => None,
        }
    }

    /// The one in front in `w` (its card and its loader too).
    pub(crate) fn private_front(&self, w: i64) -> Option<String> {
        self.front_in(w).filter(|i| self.private(i).is_some())
    }

    /// A new one, in front in the private window `w` at once. (No limit: each is one the person asked for.)
    pub(super) fn open_private(&self, w: i64, url: Option<String>) -> String {
        self.open_private_in(w, url, self.window_browser(w))
    }

    /// The same in the browser (and its profile's name) of the space it's asked for from.
    pub(super) fn open_private_in(
        &self,
        w: i64,
        url: Option<String>,
        (browser, profile): (String, Option<String>),
    ) -> String {
        let p = self.private_new(browser, true);
        let id = p.id.clone();
        self.private.borrow_mut().push(Private { profile, url, window: Some(w), ..p });
        self.private_pick(w, &id);
        id
    }

    pub(super) fn private_new(&self, browser: String, asked: bool) -> Private {
        let number = self.private_made.get() + 1;
        self.private_made.set(number);
        Private { id: format!("{PRIVATE_PREFIX}{number}"), number, browser, asked, ..Private::default() }
    }

    /// Its row right after `from`'s, the page that opened it; the last one with none.
    pub(super) fn private_after(&self, from: Option<&str>, new: Private) {
        let mut rows = self.private.borrow_mut();
        let after = rows.iter().position(|p| Some(p.id.as_str()) == from).map_or(rows.len(), |i| i + 1);
        rows.insert(after, new);
    }

    /// Shown in `w`, as a pick of its row (requests.rs `library_request`).
    pub(crate) fn private_pick(&self, w: i64, id: &str) {
        let before = self.requested_in(w).or_else(|| self.shown_in(w)).filter(|b| b != id);
        if before.is_some() {
            self.private_edit(id, |p| p.before = before);
        }
        self.screen_at_pick(w, id, false);
        self.card_leaving(w, Some(id));
        self.set_requested(w, Some(id));
        self.ports.changed();
        let Some(c) = self.rc() else { return };
        let id = id.to_string();
        self.exec.enqueue(async move {
            if !c.overtaken(&id, Some(w)) && c.private(&id).is_some() {
                c.show(&id, None, None, Some(w)).await;
            }
            c.settle_hosting();
            c.after_pick(w, &id).await;
        });
    }

    /// Its window in `w`'s page area: hosted already, or its browser started, asked for one and that one found. False: not
    /// shown, why kept for its card.
    pub(crate) async fn show_private(&self, w: i64, item: &str) -> bool {
        let Some(p) = self.private(item) else { return false };
        // (In its own window alone.)
        if p.window.is_some_and(|its| its != w) {
            self.failing(w, item, None);
            return false;
        }
        let target = p.host();
        let app = browsers::mac_bundle(&p.browser);
        // (There, and nothing of it known: its card, but for one asked to close that asks something first.)
        if p.lost && !p.closing {
            // (In view until now: put away for its card, failed.rs `show_ended`.)
            if self.shown_in(w).as_deref() == Some(item) {
                self.edit(super::Field::Shown, |s| s.shown.remove(&w));
            }
            self.failing(w, item, Some(why::LOST));
            return false;
        }
        if self.ports.is_hosted(&target.id()) {
            if self.quiet_in(w) {
                self.showing_quiet(w, Some(&p.name()), app, Pace::Quick, &[item.to_string()]);
            } else {
                self.showing(w, Some(&p.name()), app, Pace::Quick);
            }
        } else if p.opened {
            // (Its window went and nobody said so: never another in its place.)
            self.failing(w, item, None);
            self.private_drop(item);
            return false;
        } else {
            // (Another window hosts still, this one a new one's first pick: that one is left before the wait, as for a page's.)
            let loader = || self.showing(w, Some(&p.name()), app, Pace::Usual);
            if self.hosting().is_none_or(|h| h == w) || !self.hosts_waiting(w, loader).await {
                loader();
            }
            if let Err(why) = self.private_ready(w, &p).await {
                if !self.superseded(w, item) {
                    self.showing(w, None, None, Pace::Usual);
                }
                self.failing(w, item, why);
                return false;
            }
        }
        let shown = self.host(&target, w, item).await;
        if !self.superseded(w, item) {
            self.showing(w, None, None, Pace::Usual);
        }
        if self.ports.is_hosted(&target.id()) {
            // (In view, and known of: what was asked of it before is over. One asked to close that stays is a page like any.)
            self.private_edit(item, |p| (p.url, p.closing) = (None, p.closing && p.lost));
            self.set_open(item, Some(OpenItem { host: target.id(), profile: None }));
            // (Its row gone while it came: its close, next in the queue, takes it away. Never in view for that long.)
            return shown && self.private(item).is_some();
        } else {
            // (Its page's window, made and not found here: closed, and the next try makes another.)
            if let Some(q) = self.private(item).filter(|q| q.bare)
                && let Some(copy) = &q.copy
            {
                self.closes_late(&q, copy).await;
            }
            self.private_edit(item, |p| (p.opened, p.bare) = (false, false));
        }
        shown
    }

    /// Its browser there to be asked: running for Margin, its copy linked where that's the way it's asked. An error: why not,
    /// for its card (None: no longer waited for).
    async fn private_ready(&self, w: i64, p: &Private) -> Result<(), Option<&'static str>> {
        if !self.hosts_browser(&p.browser) {
            return Err(Some(why::SET_UP));
        }
        // A choice stays chosen if a browser goes away or needs setup again. Never substitute another browser.
        let settings = self.ports.settings();
        if let Some(b) = settings
            .pointer("/browserSetup/browsers")
            .and_then(Value::as_array)
            .and_then(|list| list.iter().find(|b| b.get("id").and_then(Value::as_str) == Some(&p.browser)))
        {
            let off = matches!(b.get("extension").and_then(Value::as_str), Some("missing" | "off"))
                && b.get("linked").and_then(Value::as_bool) != Some(true);
            let host = matches!(b.get("hostFile").and_then(Value::as_str), Some("missing" | "other"));
            // (Safari's is opened by its own menu: neither Margin's extension nor its leave for every site has a part in it.)
            let copy = off || host || b.get("sites").and_then(Value::as_bool) == Some(false);
            if b.get("installed").and_then(Value::as_bool) == Some(false) || copy && !browsers::tabbed(&p.browser) {
                return Err(Some(why::SET_UP));
            }
        }
        let way = browsers::private(&p.browser).map(|b| b.way);
        if browsers::tabbed(&p.browser) {
            // (Its menu, and no profile: the one that runs, started by the engine if it doesn't.)
            return if theirs(self.ports.safari_run()) { Err(Some(why::OUTSIDE)) } else { Ok(()) };
        }
        if way != Some(PrivateWay::Extension) {
            // (No copy is needed, but a browser that isn't set up isn't started: said as a page's is.)
            let said = self.waker("setUp", json!({ "browser": p.browser })).await;
            return match said.get("why").and_then(Value::as_str) {
                Some("missing" | "off") => Err(Some(why::SET_UP)),
                _ => Ok(()),
            };
        }
        let hosts = self.hosts_asked.get();
        let ended = || self.wait_ended(w, hosts, self.superseded(w, &p.id) || self.ports.window(Some(w)).is_none());
        match self.browser_copy(&p.browser, p.profile.as_deref().unwrap_or(""), &ended).await {
            BrowserCopy::Linked(copy) => {
                self.private_edit(&p.id, |p| p.copy = Some(copy));
                Ok(())
            }
            BrowserCopy::Outside => Err(Some(why::OUTSIDE)),
            // (It runs, its copy silent: its own menu then.)
            BrowserCopy::Unlinked(failed_why::SILENT) => Ok(()),
            BrowserCopy::Unlinked(failed_why::MISSING | failed_why::OFF | failed_why::PROFILE) => {
                Err(Some(why::SET_UP))
            }
            BrowserCopy::Unlinked(other) => Err(Some(other)),
            BrowserCopy::Ended(Ended::Elsewhere) => {
                self.waits_for_front(w, &p.id);
                Err(None)
            }
            BrowserCopy::Ended(Ended::Overtaken) => Err(None),
        }
    }

    /// The engine's ask, its browser's turn taken and its windows noted (`privateWindow { host, bounds }`): `{ made }`, asked of
    /// the copy and made there; `{ menu, address? }`, for the platform to ask by the browser's menu; `{ why }`, not made. None:
    /// not one that's waited for (asked already, or gone). In a private Margin window its copy is asked for a window of the page
    /// alone first: `{ bare, window: { left, top, width, height } }` is where it is; `unknown` with it: perhaps, and the
    /// platform closes it if it comes.
    pub(crate) async fn private_window(&self, host: &str, at: Option<Rect>) -> Option<Value> {
        let p = self.private_of_host(host).filter(|p| !p.opened)?;
        self.private_edit(&p.id, |p| p.opened = true);
        let copy = match p.copy.clone().or_else(|| self.private_copy(&p.browser, p.profile.as_deref())) {
            None if p.window.is_some() && at.is_some() => self.private_copy_waited(&p).await,
            there => there,
        };
        // (Closed while it was waited for, or Margin quits.)
        self.private(&p.id).filter(|_| self.quit_at.get().is_none())?;
        if let (Some(_), Some(at), Some(copy)) = (p.window, at, copy) {
            let its = |at: Rect| json!({ "left": at.x, "top": at.y, "width": at.width, "height": at.height });
            let asked = self.ports.now();
            let bare = self.private_bare(&p, &copy, at).await;
            let ms = ((self.ports.now() - asked) * 1000.0).max(0.0).round();
            let said = match bare {
                Bare::Made(at) => {
                    self.note(format!("{host}: its page's own window, {ms} ms"));
                    return Some(json!({ "bare": true, "window": its(at) }));
                }
                Bare::Unknown => json!({ "bare": true, "unknown": true, "window": its(at) }),
                Bare::Not(why) => json!({ "why": why }),
                // (A tab that's there already is no whole window.)
                Bare::Whole if p.offered => json!({ "why": why::NONE }),
                Bare::Whole => Value::Null,
            };
            // (Tried again, it's a page like any: at its address.)
            self.private_edit(&p.id, |p| (p.offered, p.tab) = (false, None));
            if !said.is_null() {
                return Some(said);
            }
            self.private(&p.id)?;
        }
        let url = p.url.clone();
        // (Its browser's own whole window: of the copy where that's the way, else by its menu.)
        let of_copy = browsers::private(&p.browser).is_some_and(|b| b.way == PrivateWay::Extension);
        let copy = p.copy.clone().filter(|_| of_copy);
        let Some(copy) = copy else { return Some(json!({ "menu": true, "address": url })) };
        let mut ask = json!({});
        if let Some(b) = at {
            ask = json!({ "left": b.x.round(), "top": b.y.round(), "width": b.width.round(), "height": b.height.round() });
        }
        if let Some(url) = &url {
            ask["url"] = json!(url);
        }
        let id = p.id.clone();
        let answer = self.ask_held(&copy, "hostPrivateWindow", object(ask), || self.private(&id).is_some()).await;
        Some(match asked_of_copy(answer.result.as_ref()) {
            Ok(()) => json!({ "made": true }),
            // (A browser that makes an extension none it isn't let in: its own menu does.)
            Err(NOT_ALLOWED) => {
                self.private_access_is(&p.browser, &copy, false);
                json!({ "menu": true, "address": url })
            }
            // A missing reply is not the browser's empty success. Never label a window private on that guess.
            // One that comes late can still be taken in as an unnamed browser window.
            Err(why) => json!({ "why": why }),
        })
    }

    /// The copy of a browser that needs none to be asked by its menu (Safari, Firefox), where one is expected: its extension is
    /// on, and it hasn't linked yet, as its browser was only just started. The others' is waited for already ([`Core::browser_copy`]).
    async fn private_copy_waited(&self, p: &Private) -> Option<String> {
        let settings = self.ports.settings();
        let list = settings.pointer("/browserSetup/browsers").and_then(Value::as_array);
        let its = list.and_then(|l| l.iter().find(|b| b.get("id").and_then(Value::as_str) == Some(&p.browser)));
        let on = its.is_some_and(|b| b.get("extension").and_then(Value::as_str) == Some("on"));
        if !on || browsers::private(&p.browser).is_none_or(|b| b.way == PrivateWay::Extension) {
            return None;
        }
        let from = self.ports.now();
        let copy = || self.private_copy(&p.browser, p.profile.as_deref());
        self.wait(COPY_WAIT, || copy().is_some() || self.private(&p.id).is_none() || self.quit_at.get().is_some())
            .await;
        let copy = copy();
        let ms = ((self.ports.now() - from) * 1000.0).max(0.0).round();
        self.note(format!(
            "{}: its copy {} after {ms} ms",
            p.host().id(),
            if copy.is_some() { "linked" } else { "not there" }
        ));
        copy
    }

    /// Closed: its window's own close button, by the engine; its row stays until the window is gone (a page in it may ask
    /// first). One with no window yet: its row goes, and the engine closes the window if one comes after all.
    pub(crate) fn close_private(&self, id: &str) {
        let Some(p) = self.private(id) else { return };
        let host = p.host().id();
        self.private_edit(id, |p| p.closing = true);
        if !self.ports.is_hosted(&host) {
            self.private_drop(id);
        }
        let Some(c) = self.rc() else { return };
        self.exec.enqueue(async move {
            c.engine(EngineOp::Close, json!({ "host": host })).await;
        });
    }

    /// Its row gone, and what its window showed before it there again.
    fn private_drop(&self, id: &str) {
        let Some(p) = self.private(id) else { return };
        self.private.borrow_mut().retain(|q| q.id != id);
        self.exec.notify(); // (asked for still: given up)
        self.set_open(id, None);
        let windows = self.private_front_windows(id);
        self.private_left(&p, windows);
    }

    /// Its page gone, by its copy's word: its row at once, and its window if it's there still.
    pub(super) fn private_page_gone(&self, id: &str) {
        let Some(p) = self.private(id) else { return };
        let host = p.host().id();
        self.note(format!("{host}: its page gone: its row with it"));
        self.private_drop(id);
        let Some(c) = self.rc().filter(|c| c.ports.is_hosted(&host)) else { return };
        self.exec.enqueue(async move {
            if c.ports.is_hosted(&host) {
                c.engine(EngineOp::Close, json!({ "host": host })).await;
            }
        });
    }

    /// Its copy made its page a window: what's known of it until the copy says more.
    pub(super) fn private_made_page(&self, id: &str, copy: &str, tab: i64) {
        self.private_edit(id, |p| {
            p.copy = Some(copy.to_string());
            (p.bare, p.offered, p.lost) = (true, false, false);
            p.tab = Some(tab);
            p.loading = p.url.is_some();
            p.address = p.url.clone().unwrap_or_default();
        });
        self.ports.changed();
    }

    /// Its host gone (its last tab closed, its close button, its browser quit): `windows`, the Margin windows that showed it.
    pub(crate) fn private_gone(&self, host: &str, mut windows: Vec<i64>) {
        let Some(p) = self.private_of_host(host) else { return };
        self.private.borrow_mut().retain(|q| q.id != p.id);
        self.note(format!("{host}: its window gone: its row with it"));
        // (By the screen's word: its tab may live on, moved into a window of the person's. Its copy follows it no more.)
        if p.bare && !p.closing && !p.lost {
            self.private_forgotten(&p);
        }
        windows.extend(self.private_front_windows(&p.id));
        windows.sort_unstable();
        windows.dedup();
        self.private_left(&p, windows);
    }

    /// The windows that show it, wait for it or have its card.
    fn private_front_windows(&self, id: &str) -> Vec<i64> {
        let mut windows: Vec<i64> = self.read(|s| {
            let its = s.shown.iter().chain(s.requested.iter()).filter(|(_, i)| i.as_str() == id);
            its.map(|(w, _)| *w).collect()
        });
        windows.extend(self.card_windows(id));
        windows.sort_unstable();
        windows.dedup();
        windows
    }

    /// What `windows` show now that `p` is gone: what they showed before it, else the space's newest page that's open; in a
    /// private window, its own last page. None: the empty page.
    fn private_left(&self, p: &Private, windows: Vec<i64>) {
        // (Its card in a window another one took it from.)
        let waits = self.elsewhere_windows(&p.id);
        self.forget_elsewhere(None, Some(&p.id));
        let last_of = |w: i64| {
            let its = |q: &&Private| q.window == Some(w);
            let before = self
                .private
                .borrow()
                .iter()
                .filter(its)
                .find(|q| p.before.as_ref() == Some(&q.id))
                .map(|q| q.id.clone());
            before.or_else(|| self.private.borrow().iter().rev().find(its).map(|q| q.id.clone()))
        };
        for w in waits.into_iter().filter(|w| p.window == Some(*w) && !windows.contains(w)) {
            if let Some(next) = last_of(w).filter(|_| self.requested_in(w).is_none() && self.quit_at.get().is_none()) {
                self.show_elsewhere(&next, w, None);
            }
        }
        for w in windows {
            self.clear_cards(w);
            if self.requested_in(w).is_some_and(|r| r == p.id) {
                self.set_requested(w, None);
            }
            if self.shown_in(w).is_some_and(|i| i == p.id) {
                self.edit(super::Field::Shown, |s| s.shown.remove(&w));
            }
            if self.ports.window(Some(w)).is_none() || self.requested_in(w).is_some() || self.quit_at.get().is_some() {
                continue;
            }
            if p.window.is_some() {
                match last_of(w) {
                    Some(next) if self.hosting().is_none_or(|h| h == w) => self.private_pick(w, &next),
                    Some(next) => self.show_elsewhere(&next, w, None),
                    None => {}
                }
                continue;
            }
            let here = self.space_of_window(w);
            let of = |i: &String| self.item_there(i) && (here.is_none() || self.space_of_item(i) == here);
            let next = p.before.clone().filter(of).or_else(|| {
                let open = |(i, _): &(String, Map<String, Value>)| self.open_item(i).is_some();
                self.items_of_space(here.as_deref()).into_iter().find(open).map(|(i, _)| i)
            });
            match next {
                Some(next) if self.private(&next).is_some() => self.private_pick(w, &next),
                // Returning to what was there is no new visit. Don't write a last-used time to the library.
                Some(next) => self.pick_again(w, next),
                None => {}
            }
        }
        self.ports.changed();
        let Some(c) = self.rc() else { return };
        self.exec.enqueue(async move { c.settle_hosting() });
    }

    /// The library's spaces changed: the ones of a space that's gone close with it.
    pub(crate) fn private_spaces_changed(&self) {
        let gone: Vec<String> = self
            .private
            .borrow()
            .iter()
            .filter(|p| p.space.as_deref().is_some_and(|s| self.library.item("spaces", s).is_none()))
            .map(|p| p.id.clone())
            .collect();
        for id in gone {
            self.close_private(&id);
        }
    }

    /// A window of a browser Margin runs, at `at`, that's no page's and stands there (the engine's `strayWindow`): the host it
    /// is from now on, unless one of that browser's copies lists it. Its row in the space on the screen, and it in front.
    pub(crate) async fn stray_window(&self, browser: &str, at: Rect) -> Option<String> {
        if !self.options.borrow().private_windows || !browsers::known(browser) || self.quit_at.get().is_some() {
            return None;
        }
        let mut privately = 0;
        for copy in self.ports.profiles(browser) {
            let until = self.ports.now() + 2.0;
            let answer = self.ask_held(&copy, "hostWindows", object(json!({})), || self.ports.now() < until).await;
            // (Not said: not known, so left alone. Asked again at the engine's next look.)
            let report = answer.result.as_ref()?;
            // An older copy may know its tabs but not the windows' positions. It can't rule this one out.
            let windows = report.get("windows")?.as_array()?;
            if windows.iter().any(|w| ["left", "top", "width", "height"].iter().any(|k| json::num(w.get(*k)).is_none()))
                || listed(report, at)
            {
                return None;
            }
            privately += swift_int(report.get("private")).unwrap_or(0);
        }
        // (One more private window than the ones here: this one. With a page of that browser's in view in the private window in use, a
        // page opened it, as a rule: never the person taken out of there for it.)
        let ours = |p: &&Private| p.browser == browser && self.ports.is_hosted(&p.host().id());
        let known = self.private.borrow().iter().filter(ours).count() as i64;
        let from = self.key_window().filter(|w| privately > known && self.is_private_window(*w));
        let from = from.and_then(|w| Some((w, self.private(&self.private_front(w)?).filter(|p| ours(&p))?.id)));
        let private = from.as_ref().map(|(w, _)| *w);
        // (Else in a normal window, brought in front for it. None open: left where it is, and looked at again.)
        let w = private.or_else(|| self.normal_window(self.key_window()))?;
        let mut p = self.private_new(browser.to_string(), private.is_some());
        (p.window, p.opened) = (private, true);
        if private.is_none() {
            p.space = self.space_of_window(w);
        }
        let (id, host) = (p.id.clone(), p.host().id());
        self.private_after(from.as_ref().map(|(_, id)| id.as_str()), p);
        self.note(format!("{host}: a window nobody asked Margin for: its row"));
        self.ports.changed();
        // (The engine takes it at this answer: shown once it has.)
        let c = self.rc()?;
        let waits = host.clone();
        self.exec.spawn(async move {
            for _ in 0..40 {
                c.sleep(0.05).await;
                if c.ports.is_hosted(&waits) {
                    if private.is_none() {
                        c.before_private(w);
                    }
                    return c.private_pick(w, &id);
                }
            }
            c.private_drop(&id);
        });
        Some(host)
    }

    /// The page's list, spliced into its state (`"private":[…]`; empty: nothing said, the state as ever): each one's row
    /// ([`Private::row`]), whether it's in front in `window`. A private window's are its own; any other's, the ones nobody asked
    /// for: never a private window's, not that there are any.
    pub(crate) fn private_text(&self, window: Option<i64>) -> Option<String> {
        let of = window.filter(|w| self.is_private_window(*w));
        let its: Vec<Private> = self.private.borrow().iter().filter(|p| p.window == of).cloned().collect();
        if its.is_empty() {
            return None;
        }
        let front =
            window.or_else(|| self.hosting()).or_else(|| self.ports.window(None)).and_then(|w| self.private_front(w));
        let rows: Vec<Value> =
            its.iter().map(|p| p.row(front.as_deref() == Some(p.id.as_str()), self.private_opening(p))).collect();
        Some(format!("\"private\":{}", Value::Array(rows)))
    }

    /// `p` has no window yet, in its private Margin window: whether one's waited for still (its card says why there's none; one
    /// opened behind has none till it's picked).
    pub(super) fn private_opening(&self, p: &Private) -> Option<bool> {
        let there = p.window.is_none() || p.bare || self.ports.is_hosted(&p.host().id());
        let picked = || p.opened || p.window.and_then(|w| self.requested_in(w)).as_ref() == Some(&p.id);
        (!there).then(|| picked() && self.card_windows(&p.id).is_empty())
    }

    /// The engine's word of a place (`{ x, y, width, height }`).
    pub(crate) fn private_bounds(v: Option<&Value>) -> Option<Rect> {
        let b = json::object(v)?;
        let n = |k: &str| json::num(b.get(k)).filter(|v| v.is_finite());
        Some(Rect::new(n("x")?, n("y")?, n("width")?, n("height")?))
    }

    /// The ones there now: their ids, their hosts, whether an address is still held.
    #[cfg(test)]
    pub(crate) fn privates(&self) -> Vec<(String, String, bool)> {
        self.private.borrow().iter().map(|p| (p.id.clone(), p.host().id(), p.url.is_some())).collect()
    }
}
