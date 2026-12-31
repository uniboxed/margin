//! A private Margin window (⇧⌘N): Margin's own window and its look, over private pages only (private.rs has the pages).
//!
//! **In memory only.** Margin's window is known here and nowhere else: the library is told of none, so there's no space set for
//! it, nothing resumed in it, nothing kept of it once it's closed.
//!
//! - What it draws ([`Core::private_state_text`]) is a text of its own, made of its own pages; never the library's with parts
//!   left out. The space it came from gives its colour, its theme, its browser and its profile, as they were then.
//! - What its page may ask is a list ([`MAY`]): a request added later is refused there until someone puts it in it. Asked by the
//!   platform before anything of its own answers ([`Core::may`]), and again here ([`Core::private_ui`], which answers all of
//!   them itself: none goes on to a normal window's).
//! - What Margin puts into "the window in front" by itself (a link from another app, a stray tab, a notice) never goes to one:
//!   [`Core::normal_window`], and with only private ones open it's as with none.
//! - Each page: asked of the browser's copy as a window of its page alone (`privatePage`), steered through it (`privateAct`) and
//!   told by it (`privatePage`, `privateOpened`, `privateGone`). Whether the person lets that copy into private windows
//!   (`access`) is its word, kept per copy, and it looks again at each page.
//! - A copy gone, or no longer let in: what's known of its pages is dropped at once; they're `lost` until it has them again.

use std::collections::BTreeMap;

use serde::Deserialize;
use serde::de::IgnoredAny;
use serde_json::{Map, Value, json};

use super::private::{ADDRESS_MAX, NOT_ALLOWED, PRIVATE_NAME, Private, why};
use super::requests::link_went_down;
use super::{Core, Until, object, swift_int, ui};
use crate::browsers;
use crate::geometry::Rect;
use crate::json::{self, Object};
use crate::library::commands::{self, PrivateFront};
use crate::library::picks::split_limits_text;
use crate::library::toolbar;

/// Its one space, as its page knows it.
pub const PRIVATE_SPACE: &str = "private";
/// The setting its line's Not Now leaves (`true`: never said again but in Settings › Browsers).
pub const LOOK_ASKED: &str = "privateLookAsked";
/// The answer to what it may not ask.
pub const REFUSED: &str = "Not in a private window.";
/// The longest title and icon (a `data:` address) of a page that are taken.
const TITLE_MAX: usize = 1024;
const ICON_MAX: usize = 64 * 1024;
/// An address asked for in a normal window waits this long for the private one opened for it.
const WANTED_FOR: f64 = 5.0;
/// A page's window asked of its copy: given up then, and closed if it comes after all. (The copy's own waits are shorter.)
const PAGE_WAIT: f64 = 12.0;
/// A page's copy gone for this long: its card says it. (A browser stops and starts its extensions as it likes.)
const LOST_FOR: f64 = 5.0;

/// What a private window's page may ask for, by name: all of it. What each may carry is checked where it's answered.
pub const MAY: &[&str] = &[
    // Its pages.
    "private.open",
    "private.show",
    "private.close",
    "private.act",
    "newTab",
    "search",
    "navigateTab",
    "goBack",
    "goForward",
    "reload",
    "stop",
    "copyUrl",
    "closeTab",
    // The command bar's words as they're typed: no engine asked.
    "search.suggest",
    "where.opens",
    // Its cards' buttons.
    "private.dismiss",
    "private.outside",
    "failed.retry",
    "failed.fix",
    "browser.fix",
    "outside.take",
    "minimized.restore",
    "openLauncher",
    // The line about Margin in its browser's private windows.
    "private.allow",
    "private.notNow",
    // The window itself.
    "newWindow",
    "toggleFullscreen",
    "updateSettings",
    "updateThemeSettings",
];

/// The settings its page may change: how its own sidebar is. The width by either name, kept as the one every theme reads
/// (app/shared/ui/theme-schema.ts `SHARED_SIDEBAR_WIDTH`).
const PINNED_OPEN: &str = "sidebarPinnedOpen";
const WIDTH: &str = "sharedSidebarWidth";
const WIDTH_TOO: &str = "sidebarWidth";

/// One, as Margin knows it. (No `Debug`: nothing of it is printed.)
pub(crate) struct PrivateWindow {
    /// The library's space it came from: its pages' browser and profile.
    from: Option<String>,
    /// Its own space, as its page draws it: that one's colour and theme as they were.
    space: Value,
    /// Until it closes. (Known as private still: what comes late for it is no normal window's.)
    open: bool,
}

/// An address asked for in a normal window with no private one open: `from` that window, `at` when.
pub(crate) struct Wanted {
    from: i64,
    url: Option<String>,
    space: Option<String>,
    at: f64,
}

/// What a copy said of a page's window asked for (`privatePage`).
pub(super) enum Bare {
    /// Made, there.
    Made(Rect),
    /// Made perhaps, and nobody waits for it any more, or its copy never saw it: the platform finds it there and closes it.
    Unknown,
    /// Not let into private windows, or a copy that knows nothing of them: its browser's own whole window.
    Whole,
    /// Not made, and why (private.rs `why`).
    Not(&'static str),
}

/// The answer to what may not be asked in a private window.
pub(crate) fn refused() -> Value {
    json!({ "route": "answer", "value": { "ok": false, "code": "refused", "error": REFUSED } })
}

fn done(result: Value) -> Value {
    json!({ "route": "answer", "value": { "ok": true, "result": result } })
}

/// The settings and themes of a state's tail (the profile's `"settings":…,"madeThemes":…,"favicons":…`), as they came. The
/// icons of the person's own sites aren't read.
#[derive(Deserialize)]
struct Tail {
    settings: Option<Value>,
    #[serde(rename = "madeThemes")]
    made_themes: Option<Value>,
    #[allow(dead_code)] // (read past)
    favicons: Option<IgnoredAny>,
}

/// A page's address as it may be kept: a web one, else none.
fn page_address(v: Option<&Value>) -> String {
    let web = |u: &&str| u.len() <= ADDRESS_MAX && (starts(u, "https://") || starts(u, "http://"));
    v.and_then(Value::as_str).filter(web).unwrap_or("").to_string()
}

fn starts(text: &str, with: &str) -> bool {
    text.get(..with.len()).is_some_and(|t| t.eq_ignore_ascii_case(with))
}

/// Its name in a row: its title, its address's host while it has none, else what every private window is called.
pub(super) fn row_name(title: &str, address: &str) -> String {
    let title = title.trim();
    if !title.is_empty() {
        return title.to_string();
    }
    let host = url::Url::parse(address).ok().and_then(|u| u.host_str().map(str::to_string));
    host.map(|h| h.strip_prefix("www.").map(str::to_string).unwrap_or(h))
        .filter(|h| !h.is_empty())
        .unwrap_or_else(|| PRIVATE_NAME.into())
}

impl Core {
    // ---- which windows are private ----

    /// Whether `window` is a private Margin window, or was one.
    pub(crate) fn is_private_window(&self, window: i64) -> bool {
        self.private_windows.borrow().contains_key(&window)
    }

    /// Whether `window`'s page may ask `name`: any for a normal one, the list's for a private one.
    pub(crate) fn may(&self, window: i64, name: &str) -> bool {
        !self.is_private_window(window) || MAY.contains(&name)
    }

    /// The Margin window something Margin does by itself goes to: `window` (None: the one in front) when it's a normal one, else
    /// the normal one used last. None: only private ones are open, or none.
    pub(crate) fn normal_window(&self, window: Option<i64>) -> Option<i64> {
        let w = self.ports.window(window)?;
        if !self.is_private_window(w) {
            return Some(w);
        }
        let there: Vec<i64> = self.ports.window_ids().into_iter().filter(|w| !self.is_private_window(*w)).collect();
        let used = self.windows_used.borrow().iter().rev().copied().find(|w| there.contains(w));
        used.or_else(|| there.first().copied())
    }

    /// `window` in front, where a private one is: something Margin does by itself is shown in that normal one.
    pub(crate) fn before_private(&self, window: i64) {
        if self.ports.window(None).is_some_and(|f| f != window && self.is_private_window(f)) {
            self.ports.front_window(window);
        }
    }

    /// The private one used last, open still.
    pub(super) fn last_private_window(&self) -> Option<i64> {
        let there = self.ports.window_ids();
        let windows = self.private_windows.borrow();
        let open = |w: &i64| there.contains(w) && windows.get(w).is_some_and(|p| p.open);
        let used = self.windows_used.borrow().iter().rev().copied().find(open);
        used.or_else(|| windows.keys().rev().copied().find(open))
    }

    /// `window` in use now (opened, or in front again).
    pub(crate) fn window_used(&self, window: i64) {
        let mut used = self.windows_used.borrow_mut();
        used.retain(|w| *w != window);
        used.push(window);
    }

    pub(crate) fn window_not_used(&self, window: i64) {
        self.windows_used.borrow_mut().retain(|w| *w != window);
    }

    /// The library's space a private window came from.
    fn private_from(&self, window: i64) -> Option<String> {
        self.private_windows.borrow().get(&window).and_then(|p| p.from.clone())
    }

    /// Its browser and its profile's name, as its next page is asked for.
    pub(super) fn window_browser(&self, window: i64) -> (String, Option<String>) {
        self.private_browser(self.private_from(window).as_deref())
    }

    // ---- it opens and closes ----

    /// Opened (⇧⌘N), `from` that window: its own space, dressed as the one it came from. The address asked for in that window
    /// opens in it.
    pub(crate) fn private_window_opened(&self, window: i64, from: Option<i64>) {
        let kept = from.or_else(|| self.normal_window(None));
        let its = kept.and_then(|f| {
            let windows = self.private_windows.borrow();
            windows.get(&f).map(|p| (p.from.clone(), Some(p.space.clone())))
        });
        let (space, look) = its.unwrap_or_else(|| {
            let of = kept.and_then(|w| self.space_of_window(w)).filter(|s| self.library.item("spaces", s).is_some());
            (of.or_else(|| self.spaces().into_iter().next().map(|(id, _)| id)), None)
        });
        let wanted = self.private_wanted.borrow_mut().take();
        let wanted = wanted.filter(|w| from == Some(w.from) && self.ports.now() - w.at <= WANTED_FOR);
        let asked = wanted.as_ref().and_then(|w| w.space.clone()).filter(|s| self.library.item("spaces", s).is_some());
        let look = look.unwrap_or_else(|| self.private_space(space.as_deref()));
        let made = PrivateWindow { from: asked.or(space), space: look, open: true };
        self.private_windows.borrow_mut().insert(window, made);
        self.window_used(window);
        self.note(format!("Margin's window {window}: a private one"));
        if let Some(url) = wanted.and_then(|w| w.url) {
            self.open_private(window, Some(url));
        }
        // (Whether Margin is let into its browser's private windows, before the first page asks: its page says so if not.)
        let (browser, profile) = self.window_browser(window);
        if let Some(copy) = self.private_copy(&browser, profile.as_deref())
            && let Some(c) = self.rc()
        {
            self.exec.spawn(async move { c.asks_access(&browser, &copy).await });
        }
        self.ports.changed();
    }

    /// The one space of a private window opened from `space`.
    fn private_space(&self, space: Option<&str>) -> Value {
        let its = space.and_then(|s| self.library.item("spaces", s));
        let of = |k: &str| its.as_ref().and_then(|s| s.get(k)).filter(|v| !v.is_null()).cloned();
        let mut out = json!({
            "id": PRIVATE_SPACE, "name": "Private", "emoji": "", "color": of("color").unwrap_or(Value::Null), "order": 0,
        });
        if let Some(theme) = of("theme") {
            out["theme"] = theme;
        }
        out
    }

    /// Closed: its pages are gone from here at once, and what's left of their windows closes. Nothing of it is kept.
    pub(crate) fn private_window_closed(&self, window: i64, quitting: bool) {
        if let Some(p) = self.private_windows.borrow_mut().get_mut(&window) {
            p.open = false;
            p.space = Value::Null;
        }
        let mut hosts = Vec::new();
        self.private.borrow_mut().retain(|p| {
            let its = p.window == Some(window);
            if its {
                hosts.push((p.id.clone(), p.host().id()));
            }
            !its
        });
        for (id, _) in &hosts {
            self.set_open(id, None);
        }
        // (Asked for still: its show ends at this.)
        self.exec.notify();
        if quitting || hosts.is_empty() {
            return;
        }
        let Some(c) = self.rc() else { return };
        self.exec.enqueue(async move {
            for (_, host) in hosts {
                c.engine(super::engine_op::EngineOp::Close, json!({ "host": host })).await;
            }
        });
    }

    // ---- what it draws ----

    /// What a private window draws: the state's shape with its one space and its pages. None: a normal window.
    pub(crate) fn private_state_text(&self, window: i64, tail: &str, platform: commands::Platform) -> Option<String> {
        let space = self.private_windows.borrow().get(&window).map(|p| p.space.clone())?;
        let space = if space.is_null() { self.private_space(None) } else { space };
        let mut out = String::with_capacity(4096 + tail.len());
        out.push_str(&format!(
            "{{\"library\":{{\"v\":{},\"imported\":true}},\"spaces\":",
            crate::library::state::FORMAT
        ));
        out.push_str(&Value::Array(vec![space]).to_string());
        for empty in ["pins", "favorites", "airTraffic", "splits", "folders", "archive"] {
            out.push_str(&format!(",\"{empty}\":[]"));
        }
        out.push_str(&format!(
            ",\"openTabs\":{{\"origin\":\"margin-app\",\"since\":0,\"synced\":true,\"tabs\":{{}},\"tabSpace\":{{}},\
             \"activeSpaceByWindow\":{{\"{window}\":\"{PRIVATE_SPACE}\"}},\"awayByWindow\":{{}},\"keptTabs\":{{}}}},\
             \"picks\":{{\"spaces\":{{}},\"afterClear\":{{}},\"afterClose\":{{}},\"splitWith\":{{}}}},{},",
            split_limits_text()
        ));
        let front = self.private_front(window).and_then(|i| self.private(&i));
        let row = front.as_ref().map(|p| match p {
            p if p.steers() => PrivateFront::Page(p.number),
            p if self.private_opening(p).is_some() => PrivateFront::Opening(p.number),
            p => PrivateFront::Whole(&p.id),
        });
        out.push_str(&commands::private_text(row, platform));
        out.push_str(&format!(",\"privateWindow\":{}", self.private_look(window, front.as_ref())));
        if let Some(rows) = self.private_text(Some(window)) {
            out.push(',');
            out.push_str(&rows);
        }
        // (The settings and the themes people made, as every window's page has them. No site's icon.)
        if !tail.is_empty() {
            let its = serde_json::from_str::<Tail>(&format!("{{{tail}}}")).ok();
            let (settings, themes) = its.map_or((None, None), |t| (t.settings, t.made_themes));
            for (key, value) in [("settings", settings), ("madeThemes", themes)] {
                if let Some(v) = value {
                    out.push_str(&format!(",\"{key}\":{v}"));
                }
            }
            out.push_str(",\"favicons\":{}");
        }
        out.push('}');
        Some(out)
    }

    /// Whether Margin is let into its browser's private windows, as its page says it (`access`: null, not known), and whether its
    /// line about it is over (`notNow`).
    fn private_look(&self, window: i64, front: Option<&Private>) -> Value {
        let (browser, copy) = match front.filter(|p| p.copy.is_some()) {
            Some(p) => (p.browser.clone(), p.copy.clone()),
            None => {
                let (browser, profile) = self.window_browser(window);
                let copy = self.private_copy(&browser, profile.as_deref());
                (browser, copy)
            }
        };
        let access = {
            let access = self.private_access.borrow();
            let its = copy.and_then(|c| access.get(&(browser.clone(), c)).copied());
            // (Its copy not there now: what it said before.)
            its.or_else(|| access.iter().find(|((b, _), _)| *b == browser).map(|(_, a)| *a))
        };
        let not_now =
            self.private_not_now.get() || self.ports.settings().get(LOOK_ASKED).and_then(Value::as_bool) == Some(true);
        json!({ "access": access, "browser": browsers::name(&browser), "notNow": not_now })
    }

    // ---- what its page asks ----

    /// A request of a private window's page (`MAY`'s), answered here whole.
    pub(crate) fn private_ui(&self, w: i64, kind: &str, payload: &Object) -> Value {
        if !self.may(w, kind) || self.private_windows.borrow().get(&w).is_none_or(|p| !p.open) {
            return refused();
        }
        let text = |k: &str| json::string(payload.get(k)).filter(|t| !t.is_empty());
        let none = || json!({ "route": "none" });
        // (One of its own pages, by its id; none said: the one in front.)
        let named = payload.get("id").is_some_and(|v| !v.is_null());
        let its = |id: &str| self.private(id).filter(|p| p.window == Some(w));
        let page = if named { text("id").and_then(its) } else { self.private_front(w).and_then(|i| its(&i)) };
        if named && page.is_none() {
            return json!({ "route": "answer", "value": { "ok": false, "error": "no such page" } });
        }
        match kind {
            "private.open" | "newTab" | "search" => {
                let address = match self.private_address(payload) {
                    Ok(a) => a,
                    Err(e) => return e,
                };
                match address {
                    Some(url) => done(self.open_private(w, Some(url)).into()),
                    // (New Private Window: another one.)
                    None if kind == "private.open" => json!({ "route": "newWindow", "private": true, "window": w }),
                    None if kind == "newTab" => {
                        self.call_flow(None, "openLauncher", object(json!({ "window": w, "settings": false })));
                        none()
                    }
                    None => none(),
                }
            }
            "navigateTab" => match self.private_address(payload) {
                Err(e) => e,
                Ok(None) => none(),
                Ok(Some(url)) => match page.filter(Private::steers) {
                    Some(p) => done(self.private_act(&p.id, "navigate", Some(url)).into()),
                    None => done(self.open_private(w, Some(url)).into()),
                },
            },
            "goBack" | "goForward" | "reload" | "stop" => {
                let what = match kind {
                    "goBack" => "back",
                    "goForward" => "forward",
                    other => other,
                };
                if let Some(p) = page {
                    self.private_act(&p.id, what, None);
                }
                none()
            }
            "private.act" => {
                let Some(p) = page else { return done(false.into()) };
                match text("do").unwrap_or("") {
                    "navigate" => match self.private_address(payload) {
                        Ok(Some(url)) => done(self.private_act(&p.id, "navigate", Some(url)).into()),
                        Ok(None) => done(false.into()),
                        Err(e) => e,
                    },
                    what @ ("back" | "forward" | "reload" | "stop" | "mute" | "unmute") => {
                        done(self.private_act(&p.id, what, None).into())
                    }
                    "focus" => {
                        self.private_pick(w, &p.id);
                        done(true.into())
                    }
                    "close" => {
                        self.close_private(&p.id);
                        done(true.into())
                    }
                    _ => refused(),
                }
            }
            "closeTab" | "private.close" => {
                if let Some(p) = page {
                    self.close_private(&p.id);
                }
                done(true.into())
            }
            "copyUrl" => {
                let said = text("url").filter(|u| self.web_address(u)).map(str::to_string);
                let its = |p: Private| if p.bare { Some(p.address) } else { p.url };
                let url = said.or_else(|| page.and_then(its).filter(|a| !a.is_empty()));
                let mut out = done(url.is_some().into());
                if let Some(url) = url {
                    out["pasteboard"] = url.into();
                }
                out
            }
            // (The homepage of what's typed, worked out here: no engine is told a letter of it.)
            "search.suggest" => {
                let typed = json::string(payload.get("query")).unwrap_or("");
                let mut result = json!({ "engine": self.engine_json(), "on": false, "items": [] });
                if let Some(host) = super::websites::homepage(ui::trimmed(typed)) {
                    result["website"] = host.into();
                }
                json!({ "route": "suggest", "value": { "ok": true, "result": result } })
            }
            "where.opens" => {
                let (browser, profile) = self.window_browser(w);
                done(json!({
                    "space": PRIVATE_SPACE, "name": "Private", "browser": browser, "profile": profile, "why": "space",
                    "rule": null,
                }))
            }
            // (A normal one, from the normal one used last.)
            "newWindow" => json!({ "route": "newWindow", "window": self.normal_window(None) }),
            "updateSettings" => {
                let fits = |(k, v): (&String, &Value)| match k.as_str() {
                    PINNED_OPEN if v.is_boolean() => Some((PINNED_OPEN.to_string(), v.clone())),
                    WIDTH | WIDTH_TOO if v.is_number() => Some((WIDTH.to_string(), v.clone())),
                    _ => None,
                };
                let patch: Option<Object> =
                    json::object(payload.get("patch")).and_then(|p| p.iter().map(fits).collect::<Option<_>>());
                match patch.filter(|p| !p.is_empty()) {
                    Some(p) => json!({ "route": "settings", "kind": kind, "payload": { "patch": p } }),
                    None => refused(),
                }
            }
            // (Its toolbar shown or hidden, as in any window with its theme.)
            "updateThemeSettings" => {
                let patch = json::object(payload.get("patch"));
                let shown = patch.filter(|p| p.len() == 1).and_then(|p| p.get(toolbar::KEY)).and_then(Value::as_str);
                match (text("themeId"), shown.filter(|v| matches!(*v, "shown" | "hidden"))) {
                    (Some(theme), Some(v)) => json!({
                        "route": "settings", "kind": kind, "payload": { "themeId": theme, "patch": { toolbar::KEY: v } },
                    }),
                    _ => refused(),
                }
            }
            "private.notNow" => {
                self.private_not_now.set(true);
                self.ports.changed();
                json!({ "route": "settings", "kind": "updateSettings", "payload": { "patch": { LOOK_ASKED: true } } })
            }
            "private.allow" => {
                let browser = page.map(|p| p.browser).unwrap_or_else(|| self.window_browser(w).0);
                self.private_switch(&browser)
            }
            "private.show" | "private.dismiss" | "private.outside" => self
                .private_press(Some(w), kind, payload)
                .unwrap_or_else(|| json!({ "route": "answer", "value": { "ok": false, "error": "no such page" } })),
            "failed.retry" => {
                self.retry_failed(w);
                none()
            }
            "outside.take" => {
                self.take_outside(w);
                none()
            }
            "minimized.restore" => {
                self.restore_minimized(w);
                none()
            }
            // (A card's Show in Settings. Settings is a normal window's: the one used last, in front for it.)
            "openLauncher" if json::flag(payload.get("settings")) == Some(true) => match self.normal_window(None) {
                Some(n) => {
                    self.ports.front_window(n);
                    self.call_flow(None, "openLauncher", object(json!({ "window": n, "settings": true })));
                    none()
                }
                None => json!({ "route": "newWindow", "window": null, "settings": true }),
            },
            // (The platform's own: carried out there before they come here.)
            _ => refused(),
        }
    }

    /// `private.allow`: the browser whose switch the platform is to show, that lets Margin into its private windows.
    pub(super) fn private_switch(&self, browser: &str) -> Value {
        json!({ "route": "answer", "browser": browser, "value": { "ok": true, "result": null } })
    }

    /// The address a request names (`url`), or a search for its words (`query`). None: neither; an error: no address one opens.
    pub(super) fn private_address(&self, payload: &Object) -> Result<Option<String>, Value> {
        let text = |k: &str| json::string(payload.get(k)).map(ui::trimmed).filter(|t| !t.is_empty());
        let url = text("url").filter(|u| u.len() <= ADDRESS_MAX && self.web_address(u)).map(str::to_string);
        let url = url.or_else(|| text("query").map(|q| self.search_address(q)));
        // (An address no private window opens, one of Margin's own or a browser's: said, never an empty window that looks as if
        // it had worked.)
        if url.is_none()
            && ["url", "query"].iter().any(|k| json::string(payload.get(*k)).is_some_and(|t| !t.is_empty()))
        {
            return Err(json!({ "route": "answer", "value": { "ok": false, "error": "no address" } }));
        }
        Ok(url)
    }

    /// `private.open` in a normal window: an address in the private Margin window used last, in front, by the browser of the space
    /// it's asked for from; none open, or no address (New Private Window): a new one, the address held for it.
    pub(super) fn private_elsewhere(&self, w: i64, url: Option<String>, space: Option<&str>) -> Value {
        if let (Some(url), Some(its)) = (&url, self.last_private_window()) {
            let of = space.map(str::to_string).filter(|s| self.library.item("spaces", s).is_some());
            let of = of.or_else(|| self.space_of_window(w));
            // (In front before its page is picked: a window coming in front asks for the one it had again, and that would be
            // the later pick.)
            self.ports.front_window(its);
            return done(self.open_private_in(its, Some(url.clone()), self.private_browser(of.as_deref())).into());
        }
        let opens = url.is_some();
        let wanted = Wanted { from: w, url, space: space.map(str::to_string), at: self.ports.now() };
        self.private_wanted.replace(Some(wanted));
        let mut out = json!({ "route": "newWindow", "private": true, "window": w });
        if opens {
            out["opens"] = true.into(); // (a page is on its way: no command bar over it)
        }
        out
    }

    // ---- its browser's copy ----

    /// The linked copy a private page is asked of: the profile's named, else the browser's own first one. (Safari's private windows
    /// are of no profile: any of its copies.)
    pub(super) fn private_copy(&self, browser: &str, profile: Option<&str>) -> Option<String> {
        let linked = self.ports.profiles(browser);
        if let Some(p) = profile.filter(|p| linked.iter().any(|l| l == p)) {
            return Some(p.to_string());
        }
        let any = !linked.is_empty() && (browsers::tabbed(browser) || profile.is_none_or(str::is_empty));
        if any { self.ports.first_profile(browser).or_else(|| linked.into_iter().min()) } else { None }
    }

    /// `p`'s page asked of `copy` as a window of its page alone, over `at`.
    pub(super) async fn private_bare(&self, p: &Private, copy: &str, at: Rect) -> Bare {
        if self.private_whole.borrow().contains(copy) {
            return Bare::Whole;
        }
        let epoch = self.ports.link_epoch(copy);
        let began = self.ports.now();
        let mut ask = json!({
            "id": p.id, "left": at.x.round(), "top": at.y.round(), "width": at.width.round(), "height": at.height.round(),
        });
        if let Some(tab) = p.tab.filter(|_| p.offered) {
            ask["tabId"] = tab.into();
        } else if let Some(url) = &p.url {
            ask["url"] = url.as_str().into();
        }
        let gone = || self.private(&p.id).is_none();
        let limit = || {
            let quit = self.quit_at.get().zip(self.options.borrow().quit_wait).map(|(at, wait)| at + wait);
            Some(quit.map_or(began + PAGE_WAIT, |q| q.min(began + PAGE_WAIT)))
        };
        let answer = match self.ask_until(copy, "privatePage", object(ask), gone, |_| {}, limit).await {
            Until::Overtaken { asked: false } => return Bare::Unknown,
            Until::Overtaken { .. } | Until::Limit => {
                self.closes_late(p, copy).await;
                return Bare::Unknown;
            }
            Until::Answered(a) => a,
        };
        let tabbed = browsers::tabbed(&p.browser);
        let Some(r) = answer.result else {
            // (Its copy there all along: one that doesn't know these pages. Else what it did isn't known.)
            let there = epoch.is_some() && self.ports.link_epoch(copy) == epoch;
            self.note(format!("{}: its copy {}", p.id, if there { "makes no page's window" } else { "went" }));
            return if there { Bare::Whole } else { Bare::Unknown };
        };
        if let Some(tab) = swift_int(r.get("tabId"))
            && swift_int(r.get("windowId")).is_some()
        {
            self.private_access_is(&p.browser, copy, true);
            if gone() {
                self.closes_late(p, copy).await;
                return Bare::Unknown;
            }
            self.private_made_page(&p.id, copy, tab);
            let n = |k: &str| json::num(r.get(k)).filter(|v| v.is_finite());
            let place = (|| Some(Rect::new(n("left")?, n("top")?, n("width")?, n("height")?)))();
            return Bare::Made(place.filter(|r| r.width > 0.0 && r.height > 0.0).unwrap_or(at));
        }
        if r.get("unknown").and_then(Value::as_bool) == Some(true) {
            return Bare::Unknown;
        }
        match json::string(r.get("why")) {
            Some(NOT_ALLOWED) => {
                self.private_access_is(&p.browser, copy, false);
                Bare::Whole
            }
            // (Safari said yes and gave no private window: its own menu says whether that's Screen Time's doing.)
            Some("off") if tabbed && !p.offered => {
                self.private_whole.borrow_mut().insert(copy.to_string());
                Bare::Whole
            }
            Some("off") => Bare::Not(why::OFF),
            Some("address") => Bare::Not(why::ADDRESS),
            _ => Bare::Not(why::NONE),
        }
    }

    /// A page's window nobody waits for now, or that was made and never found here: closed by its copy once it's there.
    pub(super) async fn closes_late(&self, p: &Private, copy: &str) {
        self.tell(copy, "privateAct", object(json!({ "id": p.id, "do": "close" }))).await;
    }

    /// A page whose window is gone from the screen, not by Margin's asking: its copy, if it's there, follows its tab no more.
    /// (Told to forget it, never to close it.)
    pub(super) fn private_forgotten(&self, p: &Private) {
        let there = |c: &String| self.ports.profiles(&p.browser).contains(c);
        let Some((copy, c)) = p.copy.clone().filter(there).zip(self.rc()) else { return };
        let ask = json!({ "id": p.id, "do": "forget" });
        self.exec.spawn(async move { c.tell(&copy, "privateAct", object(ask)).await });
    }

    /// Something done to a page through its copy. False: one Margin can't steer.
    pub(super) fn private_act(&self, id: &str, what: &str, url: Option<String>) -> bool {
        let Some((p, c)) = self.private(id).filter(Private::steers).zip(self.rc()) else { return false };
        let Some(copy) = p.copy else { return false };
        let mut ask = json!({ "id": p.id, "do": what });
        if let Some(url) = url {
            ask["url"] = url.into();
        }
        self.exec.spawn(async move {
            let said = c.ask(&copy, "privateAct", object(ask)).await;
            if said.error.is_some_and(|e| link_went_down(&e)) {
                c.private_unlinked(&copy);
            }
        });
        true
    }

    /// Whether a copy is let into its browser's private windows, asked of it and kept.
    async fn asks_access(&self, browser: &str, copy: &str) {
        let answer = self.ask(copy, "privateAccess", Object::new()).await;
        if let Some(allowed) = answer.result.as_ref().and_then(|r| json::flag(r.get("allowed"))) {
            self.private_access_is(browser, copy, allowed);
        }
    }

    /// The copy's word: kept while Margin runs. Not let in: the pages it had are lost, said at once.
    pub(super) fn private_access_is(&self, browser: &str, copy: &str, allowed: bool) {
        let was = self.private_access.borrow_mut().insert((browser.to_string(), copy.to_string()), allowed);
        if was == Some(allowed) {
            return;
        }
        self.note(format!("private windows: Margin in {browser} is {}", if allowed { "let in" } else { "not let in" }));
        if !allowed {
            let its = self.private_of_copy(copy);
            for id in &its {
                self.private_loses(id);
                self.private_lost_card(id);
            }
        }
        self.ports.changed();
        // (Settings › Browsers has a line about it. One profile's copy let in is enough there: a private window of another's
        // says it itself.)
        let any = self.private_access.borrow().iter().any(|((b, _), let_in)| b == browser && *let_in);
        let Some(c) = self.rc() else { return };
        let said = json!({ "browser": browser, "allowed": any });
        self.exec.spawn(async move { c.waker_tell("privateAccess", said).await });
    }

    /// The pages of a copy's that are open.
    fn private_of_copy(&self, copy: &str) -> Vec<String> {
        let rows = self.private.borrow();
        rows.iter().filter(|p| p.bare && p.copy.as_deref() == Some(copy)).map(|p| p.id.clone()).collect()
    }

    /// A copy linked: which of its pages Margin still has (the others it closes, of a Margin that ended without its quit too), and
    /// whether it's let in (`said` with its hello, or asked).
    pub(crate) fn private_linked(&self, browser: &str, copy: &str, said: Option<bool>) {
        if !self.options.borrow().private_windows {
            return;
        }
        self.private_whole.borrow_mut().remove(copy);
        if let Some(allowed) = said {
            self.private_access_is(browser, copy, allowed);
        }
        let keep: Vec<String> = {
            let rows = self.private.borrow();
            let its = |p: &&Private| p.opened && p.window.is_some() && p.copy.as_deref() == Some(copy);
            rows.iter().filter(its).map(|p| p.id.clone()).collect()
        };
        let Some(c) = self.rc() else { return };
        let (browser, copy) = (browser.to_string(), copy.to_string());
        self.exec.spawn(async move {
            if said.is_none() {
                c.asks_access(&browser, &copy).await;
            }
            let answer = c.ask(&copy, "privatePages", object(json!({ "keep": keep }))).await;
            let Some(ids) = answer.result.as_ref().and_then(|r| json::array(r.get("ids")).cloned()) else { return };
            for id in keep {
                if ids.iter().any(|i| i.as_str() == Some(&id)) {
                    c.private_found(&id);
                } else if c.private(&id).is_some_and(|p| p.bare) {
                    c.private_loses(&id);
                    c.private_lost_card(&id);
                }
            }
        });
    }

    /// A copy's link is down: what its pages said is gone at once. Down for good: their card.
    pub(crate) fn private_unlinked(&self, copy: &str) {
        let its = self.private_of_copy(copy);
        let browser = its.first().and_then(|i| self.private(i)).map(|p| p.browser);
        let Some(browser) = browser.filter(|b| !self.ports.profiles(b).iter().any(|p| p == copy)) else { return };
        let its: Vec<String> = its.into_iter().filter(|id| self.private_loses(id)).collect();
        if its.is_empty() {
            return;
        }
        self.note(format!("private windows: Margin in {browser} went: its {} page(s) known by nothing now", its.len()));
        let Some(c) = self.rc() else { return };
        self.exec.spawn(async move {
            c.sleep(LOST_FOR).await;
            for id in its {
                c.private_lost_card(&id);
            }
        });
    }

    /// Nothing is known of `id`'s page any more, and nothing can be asked of it. False: it was so already.
    fn private_loses(&self, id: &str) -> bool {
        let mut lost = false;
        self.private_edit(id, |p| {
            lost = !p.lost;
            p.forget_page();
            p.closing &= p.lost; // (asked before: it stayed, or its window goes yet)
            p.lost = true;
        });
        if lost {
            self.ports.changed();
        }
        lost
    }

    /// `id`'s page in view and lost still: its card, with its Close. One asked to close is left to be answered.
    fn private_lost_card(&self, id: &str) {
        let Some(p) = self.private(id).filter(|p| p.lost && !p.closing) else { return };
        let Some(w) = p.window.filter(|w| self.shown_in(*w).as_deref() == Some(id) && self.hosting() == Some(*w))
        else {
            return; // (as it's shown again: `show_private`)
        };
        if self.card_item(w).is_none() && self.requested_in(w).is_none() {
            self.pick_again(w, id.to_string());
        }
    }

    /// Its copy has it again: shown again where its card stood.
    fn private_found(&self, id: &str) {
        let Some(p) = self.private(id).filter(|p| p.lost) else { return };
        let not_let_in = p.copy.and_then(|c| self.private_access.borrow().get(&(p.browser, c)).copied()) == Some(false);
        if not_let_in {
            return;
        }
        self.private_edit(id, |p| (p.lost, p.closing) = (false, false));
        self.note(format!("{id}: its copy has it again"));
        let its = |f: &(String, &'static str)| f.0 == id && f.1 == why::LOST;
        let cards: Vec<i64> = self.failed.borrow().iter().filter(|(_, f)| its(f)).map(|(w, _)| *w).collect();
        for w in cards {
            if self.ports.window(None) == Some(w) {
                self.pick_again(w, id.to_string());
            } else {
                self.clear_failed(w);
                self.show_elsewhere(id, w, None);
            }
        }
        self.ports.changed();
    }

    // ---- what a copy says of them ----

    /// A copy's push about a private page (route.rs `copy_message`): whether it was one.
    pub(crate) fn private_message(&self, browser: &str, copy: &str, m: &Map<String, Value>) -> bool {
        let id = |k: &str| json::string(m.get(k)).unwrap_or("");
        match json::string(m.get("type")).unwrap_or("") {
            "privatePage" => self.private_page(browser, copy, id("id"), m),
            "privateOpened" => self.private_opened(browser, copy, id("from"), m),
            "privateGone" => {
                if self.private_its(browser, copy, id("id")).is_some() {
                    self.private_page_gone(id("id"));
                }
            }
            _ => return false,
        }
        true
    }

    /// A page of that copy's, by its id. (Another's word is no word.)
    fn private_its(&self, browser: &str, copy: &str, id: &str) -> Option<Private> {
        self.private(id).filter(|p| p.bare && p.browser == browser && p.copy.as_deref() == Some(copy))
    }

    /// `privatePage`: what its page is now, whole.
    fn private_page(&self, browser: &str, copy: &str, id: &str, m: &Map<String, Value>) {
        let Some(was) = self.private_its(browser, copy, id) else { return };
        if was.lost {
            self.private_found(id);
            if self.private(id).is_none_or(|p| p.lost) {
                return;
            }
        }
        let on = |k: &str| json::flag(m.get(k)) == Some(true);
        let address = page_address(m.get("url"));
        let icon = json::string(m.get("icon")).filter(|i| i.len() <= ICON_MAX && starts(i, "data:image/"));
        let mut changed = false;
        self.private_edit(id, |p| {
            let before = p.clone();
            p.title = json::string(m.get("title")).unwrap_or("").chars().take(TITLE_MAX).collect();
            p.address = address;
            if p.icon.as_deref() != icon {
                p.icon = icon.map(Into::into);
            }
            p.loading = on("loading");
            p.audible = on("audible");
            p.muted = on("muted");
            p.back = json::flag(m.get("back"));
            p.forward = json::flag(m.get("forward"));
            p.tab = swift_int(m.get("tabId")).or(p.tab);
            changed = *p != before;
        });
        if changed {
            self.ports.changed();
        }
    }

    /// `privateOpened`: a page opened a tab or a window. A page of its own, right after it and in front, moved into a window of
    /// its own as it's asked for. Not in view: left where its browser put it. No tab: a link there not opened yet (Safari never
    /// says which page opened one), a new page at its address; `behind`: its row alone, opened as it's picked.
    fn private_opened(&self, browser: &str, copy: &str, from: &str, m: &Map<String, Value>) {
        let Some(opener) = self.private_its(browser, copy, from).filter(|p| !p.lost) else { return };
        let (tab, address) = (swift_int(m.get("tabId")), page_address(m.get("url")));
        let Some(w) = opener.window.filter(|_| tab.is_some() || !address.is_empty()) else { return };
        let there =
            |p: &Private| tab.is_some() && p.tab == tab && p.copy.as_deref() == Some(copy) && p.browser == browser;
        if self.private.borrow().iter().any(there) {
            return;
        }
        let front = self.hosting() == Some(w) || self.ports.window(None) == Some(w);
        if !front || self.private_front(w).as_deref() != Some(from) || self.ports.window(Some(w)).is_none() {
            return self.note(format!("{from}: a page it opened, itself not in view: left as its browser's"));
        }
        let new = self.private_new(browser.to_string(), true);
        let id = new.id.clone();
        let new = Private {
            profile: opener.profile,
            copy: opener.copy,
            window: Some(w),
            url: (!address.is_empty()).then(|| address.clone()),
            tab,
            offered: tab.is_some(),
            ..new
        };
        self.private_after(Some(from), new);
        self.note(format!("{from}: a page it opened: {id}"));
        if tab.is_none() && json::flag(m.get("behind")) == Some(true) {
            return self.ports.changed();
        }
        self.private_pick(w, &id);
    }
}

/// The private windows by their id, and what's kept of them all.
pub(crate) type PrivateWindows = BTreeMap<i64, PrivateWindow>;
