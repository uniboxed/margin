//! A browser's private window as an item of Margin's (⇧⌘N): a whole window of the browser's own, its toolbar and its tabs in
//! it, over the page area as an app's is. Margin only knows which one it is.
//!
//! **Kept in memory only.** Its item (`private-<n>`) is never in the library: no title, no address, no icon, no time, nothing
//! on disk and nothing to sync. Only three reads answer for it (items.rs `target_of`, `space_of_item`, `title_of`), so what
//! lists or writes items can't find it; the page is told of it beside the library's state (`private`, [`Core::private_text`]).
//! The log says the browser, the window's number and how long it took, never an address. An address asked for is held until its
//! window is there, and gone then (or with its row).
//!
//! - `private.open { url? | query?, spaceId? }`: a new one, its row and its loader at once; `private.show { id }`,
//!   `private.close { id? }` (its window's own close: the row stays until the window is gone), `private.dismiss` (its card's
//!   OK: the row goes), `private.outside` (its card's Open in ⟨browser⟩).
//! - Which browser ([`Core::private_browser`]): the space's, with its profile, unless Settings names another.
//! - How it's asked for ([`Core::private_window`], the engine's ask once it holds the browser's turn): of the copy
//!   (`hostPrivateWindow`), or by the browser's own menu, which the platform presses. **Never a normal window in its place, and
//!   never another browser's**: what doesn't work is said by its card ([`why`]).
//! - A window of a browser Margin runs that nobody asked Margin for and no copy lists ([`Core::stray_window`]): an item too, with the
//!   same silence, called by its browser's name. Margin can't tell that it's private, so it never says so.

use serde_json::{Map, Value, json};

use super::engine_op::EngineOp;
use super::failed::why as failed_why;
use super::hosting::{BrowserCopy, Ended, HostTarget};
use super::outside::theirs;
use super::state::OpenItem;
use super::{Core, object};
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
    pub const ALL: [&str; 6] = [OFF, LIMITED, ADDRESS, NONE, OUTSIDE, SET_UP];
}

/// A card's why for one: a plain step's, said of a private window. (Nothing there ever says "try another way".)
pub(super) fn card_why(why: &'static str) -> &'static str {
    match why {
        failed_why::OUTSIDE => why::OUTSIDE,
        failed_why::NONE | failed_why::WINDOW | failed_why::SILENT | failed_why::ENDED | failed_why::START => why::NONE,
        other => other,
    }
}

/// One, as Margin knows it. (No `Debug`: its address is never printed.)
#[derive(Clone, PartialEq)]
pub struct Private {
    pub id: String,
    pub number: u64,
    pub browser: String,
    /// The space's profile of that browser, when it names one; the copy it's asked of once that's known.
    pub profile: Option<String>,
    copy: Option<String>,
    pub space: Option<String>,
    /// Until its window is there.
    url: Option<String>,
    /// Asked of Margin: a private window by the browser's own word. Else one that came by itself: its browser's window.
    pub asked: bool,
    /// The browser was asked for its window: never asked again while that one may come (a show that ended with none: the next
    /// asks anew).
    pub opened: bool,
    /// What its Margin window showed before it: shown again once it's gone.
    before: Option<String>,
}

impl Private {
    pub fn host(&self) -> HostTarget {
        HostTarget::Private(self.browser.clone(), self.number)
    }
    /// Its row's words.
    pub fn name(&self) -> String {
        if self.asked { PRIVATE_NAME.into() } else { format!("{} Window", browsers::name(&self.browser)) }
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

/// What a copy said of `hostPrivateWindow`: made, or why not ([`why`]). An answer that isn't one of its own: none came.
pub fn asked_of_copy(result: Option<&Map<String, Value>>) -> Result<(), &'static str> {
    let Some(r) = result else { return Err(why::NONE) };
    if r.get("made").and_then(Value::as_bool) == Some(true) {
        return Ok(());
    }
    Err(match r.get("why").and_then(Value::as_str) {
        Some("off") => why::OFF,
        Some("address") => why::ADDRESS,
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

    fn private_edit(&self, item: &str, f: impl FnOnce(&mut Private)) {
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
        match kind {
            "private.open" => {
                let w = w?;
                let query = text("query").map(super::ui::trimmed).filter(|q| !q.is_empty());
                let url = text("url")
                    .filter(|u| u.len() <= ADDRESS_MAX && self.web_address(u))
                    .map(str::to_string)
                    .or_else(|| query.map(|q| self.search_address(q)));
                // (An address no private window opens, one of Margin's own or a browser's: said by its card, never an empty
                // window that looks as if it had worked.)
                if url.is_none() && (text("url").is_some() || text("query").is_some()) {
                    return Some(json!({ "route": "answer", "value": { "ok": false, "error": "no address" } }));
                }
                answer(Some(self.open_private(w, text("spaceId"), url)))
            }
            "private.show" => {
                let id = text("id").filter(|i| self.private(i).is_some())?.to_string();
                self.private_pick(w?, &id);
                answer(Some(id))
            }
            "private.close" => {
                let id = text("id").map(str::to_string).or_else(|| w.and_then(|w| self.private_front(w)))?;
                self.private(&id)?;
                self.close_private(&id);
                answer(Some(id))
            }
            "private.dismiss" => {
                let id = w.and_then(|w| self.card_item(w)).filter(|i| self.private(i).is_some())?;
                self.private_drop(&id);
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

    /// A new one, in front in `w` at once. (No limit: each is a window the person asked for.)
    fn open_private(&self, w: i64, space: Option<&str>, url: Option<String>) -> String {
        let there = |s: &String| self.library.item("spaces", s).is_some();
        let space = space
            .map(str::to_string)
            .filter(there)
            .or_else(|| self.space_of_window(w).filter(there))
            .or_else(|| self.spaces().into_iter().next().map(|(id, _)| id));
        let (browser, profile) = self.private_browser(space.as_deref());
        let p = self.private_new(browser, space, true);
        let id = p.id.clone();
        self.private.borrow_mut().push(Private { profile, url, ..p });
        self.private_pick(w, &id);
        id
    }

    fn private_new(&self, browser: String, space: Option<String>, asked: bool) -> Private {
        let number = self.private_made.get() + 1;
        self.private_made.set(number);
        let id = format!("{PRIVATE_PREFIX}{number}");
        Private { id, number, browser, profile: None, copy: None, space, url: None, asked, opened: false, before: None }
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
        let target = p.host();
        let app = browsers::mac_bundle(&p.browser);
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
            self.private_edit(item, |p| p.url = None);
            self.set_open(item, Some(OpenItem { host: target.id(), profile: None }));
        } else {
            self.private_edit(item, |p| p.opened = false);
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
    /// not one that's waited for (asked already, or gone).
    pub(crate) async fn private_window(&self, host: &str, at: Option<Rect>) -> Option<Value> {
        let p = self.private_of_host(host).filter(|p| !p.opened)?;
        let url = p.url.clone();
        let copy = p.copy.clone();
        self.private_edit(&p.id, |p| p.opened = true);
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
            // A missing reply is not the browser's empty success. Never label a window private on that guess.
            // One that comes late can still be taken in as an unnamed browser window.
            Err(why) => json!({ "why": why }),
        })
    }

    /// Closed: its window's own close button, by the engine; its row stays until the window is gone (a page in it may ask
    /// first). One with no window yet: its row goes, and the engine closes the window if one comes after all.
    pub(crate) fn close_private(&self, id: &str) {
        let Some(p) = self.private(id) else { return };
        let host = p.host().id();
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
        self.set_open(id, None);
        let mut windows: Vec<i64> = self.read(|s| {
            let of = |m: &std::collections::BTreeMap<i64, String>| {
                m.iter().filter(|(_, i)| i.as_str() == id).map(|(w, _)| *w).collect::<Vec<_>>()
            };
            [of(&s.shown), of(&s.requested)].concat()
        });
        windows.extend(self.card_windows(id));
        windows.sort_unstable();
        windows.dedup();
        self.private_left(&p, windows);
    }

    /// Its host gone (its last tab closed, its close button, its browser quit): `windows`, the Margin windows that showed it.
    pub(crate) fn private_gone(&self, host: &str, windows: Vec<i64>) {
        let Some(p) = self.private_of_host(host) else { return };
        self.private.borrow_mut().retain(|q| q.id != p.id);
        self.note(format!("{host}: its window gone: its row with it"));
        self.private_left(&p, windows);
    }

    /// What `windows` show now that `p` is gone: what they showed before it, else the space's newest page that's open. None:
    /// the empty page.
    fn private_left(&self, p: &Private, windows: Vec<i64>) {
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
        }
        let w = self.key_window()?;
        let mut p = self.private_new(browser.to_string(), self.space_of_window(w), false);
        p.opened = true;
        let (id, host) = (p.id.clone(), p.host().id());
        self.private.borrow_mut().push(p);
        self.note(format!("{host}: a window nobody asked Margin for: its row"));
        self.ports.changed();
        // (The engine takes it at this answer: shown once it has.)
        let c = self.rc()?;
        let waits = host.clone();
        self.exec.spawn(async move {
            for _ in 0..40 {
                c.sleep(0.05).await;
                if c.ports.is_hosted(&waits) {
                    return c.private_pick(w, &id);
                }
            }
            c.private_drop(&id);
        });
        Some(host)
    }

    /// The page's list, spliced into its state (`"private":[…]`; empty: nothing said, the state as ever): each one's id, name,
    /// browser, icon and space, whether it's in front in `window`, whether Margin knows it's private. Never what's in it.
    pub(crate) fn private_text(&self, window: Option<i64>) -> Option<String> {
        if self.private.borrow().is_empty() {
            return None;
        }
        let front =
            window.or_else(|| self.hosting()).or_else(|| self.ports.window(None)).and_then(|w| self.private_front(w));
        let rows: Vec<Value> = self.private.borrow()
            .iter()
            .map(|p| {
                json!({
                    "id": p.id, "name": p.name(), "browser": browsers::name(&p.browser), "app": browsers::mac_bundle(&p.browser),
                    "spaceId": p.space, "active": front.as_deref() == Some(p.id.as_str()), "private": p.asked,
                })
            })
            .collect();
        Some(format!("\"private\":{}", Value::Array(rows)))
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
