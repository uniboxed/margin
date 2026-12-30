//! The choice of host and profile, and the engine's window asks (docs/CORE-REFACTOR.md step 3, part 2; HostedSession
//! `host`, `profileFallback`, `resolve`, `linkWanted`, `requestSafariWindow`, `askAgain`, `closeSafariWindow`,
//! `safariFullScreen`, `safariFocus`), transliterated as requests.rs is. How a profile with no window is woken stays
//! the Mac's (SafariWaker.swift): the session asks it (`ensureLinked`), and it reads `link_wanted` at each look.
//!
//! The flows Swift calls (an engine's ask, a Swift flow's call of `show`, `close`, `profileFallback`; the palette's
//! `openApp`) start at once (`call_flow`) and answer their caller with a `Reply`.

use super::engine_op::EngineOp;
use super::failed::why;
use super::outside::theirs;
use std::collections::BTreeMap;
use std::pin::Pin;
use std::task::Poll;

use serde_json::{Value, json};

use super::state::role_name;
use super::target::Target;
use super::{Command, Core, Field, host_id, object, swift_int};
use crate::browsers;
use crate::geometry::Rect;
use crate::hosted_browser::{Ask, Role, State};
use crate::json;
use crate::protocol::{SpaceWindowAnswer, WindowCallAnswer};

use crate::data::profiles::DEFAULT_PROFILE;

/// How long a window asked for ahead waits for its copy's link to come back (seconds).
const LINK_BACK_WITHIN: f64 = 15.0;

/// What became of the copy a page of a browser with a window per item opens in (`Core::browser_copy`).
#[derive(Clone, Debug, PartialEq, Eq)]
pub(crate) enum BrowserCopy {
    /// Its profile.
    Linked(String),
    /// Its browser is open outside Margin, the person's own.
    Outside,
    /// Not linked nor started: why, for the page's card or its pane's box (failed.rs).
    Unlinked(&'static str),
    /// No longer waited for.
    Ended(Ended),
}

/// Why a page's show in a Margin window stops waiting for its browser's copy.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub(crate) enum Ended {
    /// For good: another item picked there (its show decides what the window has), the window or the page closed, or
    /// Margin quits.
    Overtaken,
    /// Another Margin window in use hosts: the page's card, until its own window is in front again.
    Elsewhere,
}

/// What's hosted (Host.swift `HostTarget`): an app by its bundle id, a Safari profile's window in a role, or a Chrome or
/// Edge profile's (its browser, its profile, its role: on a platform that hosts them, `Options::browsers`).
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum HostTarget {
    App(String),
    Safari(String, Role),
    Browser(String, String, Role),
    /// A Chrome, Edge or Firefox web item's own window (its browser, profile and item: `Options::item_windows`).
    BrowserItem(String, String, String),
    /// A browser's private window, by the number Margin gave it (private.rs).
    Private(String, u64),
}

impl HostTarget {
    /// Its host id (`HostTarget.id`): `app:<bundle>`, `safari:<profile>` and its role's suffix.
    pub fn id(&self) -> String {
        match self {
            HostTarget::App(bundle) => format!("app:{bundle}"),
            HostTarget::Safari(p, Role::Main) => format!("safari:{p}"),
            HostTarget::Safari(p, role) => format!("safari:{p}#{}", role_name(*role)),
            HostTarget::Browser(b, p, Role::Main) => format!("{b}:{p}"),
            HostTarget::Browser(b, p, role) => format!("{b}:{p}#{}", role_name(*role)),
            HostTarget::BrowserItem(b, p, item) => format!("{b}:{p}@{item}"),
            HostTarget::Private(b, n) => format!("private:{b}#{n}"),
        }
    }

    /// As the engine's commands carry it (`{ kind: app, bundle }`, `{ kind: safari, profile, role }`; Chrome's and Edge's
    /// `kind` is their browser).
    pub fn json(&self) -> Value {
        match self {
            HostTarget::App(bundle) => json!({ "kind": "app", "bundle": bundle }),
            HostTarget::Safari(p, role) => json!({ "kind": "safari", "profile": p, "role": role_name(*role) }),
            HostTarget::Browser(b, p, role) => json!({ "kind": b, "profile": p, "role": role_name(*role) }),
            HostTarget::BrowserItem(b, p, item) => json!({ "kind": b, "profile": p, "role": "main", "item": item }),
            HostTarget::Private(b, n) => json!({ "kind": "private", "browser": b, "number": n }),
        }
    }
}

/// A window ask answered so by a copy not in charge, or by a link that went: worth asking again once a link is back
/// (HostedSession `askAgain`).
pub fn ask_again(error: &str) -> bool {
    let e = error.to_lowercase();
    e.contains("newer copy") || e.contains("not linked") || e.contains("down")
}

/// A number as Swift's `Double.description` says it (`1.0`, `0.0001`, `1e-05`, `1e+16`).
pub(crate) fn swift_double(d: f64) -> String {
    if d.is_nan() {
        return "nan".into();
    }
    if d.is_infinite() {
        return if d > 0.0 { "inf".into() } else { "-inf".into() };
    }
    let a = d.abs();
    if a != 0.0 && !(1e-4..1e16).contains(&a) {
        let e = format!("{d:e}");
        let (m, x) = e.split_once('e').unwrap_or((&e, "0"));
        let (sign, digits) = x.strip_prefix('-').map_or(("+", x), |x| ("-", x));
        return format!("{m}e{sign}{digits:0>2}");
    }
    let s = format!("{d}");
    if s.contains('.') { s } else { format!("{s}.0") }
}

/// A string as Swift's `debugDescription` says it (quoted, its escapes).
fn swift_quoted(s: &str) -> String {
    let mut out = String::from("\"");
    for c in s.chars() {
        match c {
            '\0' => out.push_str("\\0"),
            '\t' => out.push_str("\\t"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '"' => out.push_str("\\\""),
            '\'' => out.push_str("\\'"),
            '\\' => out.push_str("\\\\"),
            c if c.is_control() => out.push_str(&format!("\\u{{{:02x}}}", c as u32)),
            c => out.push(c),
        }
    }
    out.push('"');
    out
}

/// A windows call's answer as the Swift log line says it (`WindowCallAnswer`'s description).
fn described(a: &WindowCallAnswer) -> String {
    match a {
        WindowCallAnswer::Asked { window_id, state } => {
            format!("asked(windowId: {window_id}, state: {})", swift_quoted(state))
        }
        WindowCallAnswer::Landed { window_id, state, at } => {
            format!("landed(windowId: {window_id}, state: {}, at: {})", swift_quoted(state), swift_double(*at))
        }
        WindowCallAnswer::TimedOut { window_id, state } => {
            format!("timedOut(windowId: {window_id}, state: {})", swift_quoted(state))
        }
        WindowCallAnswer::Busy => "busy".into(),
        WindowCallAnswer::Refused { why, past_ms } => format!(
            "refused(why: {}, pastMs: {})",
            swift_quoted(why),
            past_ms.map_or("nil".into(), |p| format!("Optional({})", swift_double(p)))
        ),
        WindowCallAnswer::Done { state } => format!(
            "done(state: {})",
            state.as_deref().map_or("nil".into(), |s| format!("Optional({})", swift_quoted(s)))
        ),
    }
}

/// `String(format: "%.1f", …)`.
pub(crate) fn secs(d: f64) -> String {
    format!("{d:.1}")
}

impl Core {
    /// Whether this platform hosts a browser's web items (`Options::browsers`).
    pub(crate) fn hosts_browser(&self, browser: &str) -> bool {
        self.options.borrow().browsers.iter().any(|b| b == browser)
    }

    /// A profile's browser: Chrome's or Edge's as its items said it, else Safari.
    pub(crate) fn browser_of(&self, p: &str) -> String {
        self.read(|s| s.web_browsers.get(p).cloned()).unwrap_or_else(|| browsers::DEFAULT.into())
    }

    /// Whether a profile's web items each have a window of their own (its browser's: `Options::item_windows`).
    pub(crate) fn item_windowed(&self, p: &str) -> bool {
        let b = self.browser_of(p);
        self.options.borrow().item_windows.contains(&b)
    }

    /// A profile's window in a role, as hosted.
    pub(crate) fn web_target(&self, p: &str, role: Role) -> HostTarget {
        let browser = self.browser_of(p);
        if browsers::tabbed(&browser) {
            HostTarget::Safari(p.to_string(), role)
        } else {
            HostTarget::Browser(browser, p.to_string(), role)
        }
    }

    /// The app its loader shows the icon of: its browser's.
    pub(crate) fn browser_app_of(&self, p: &str) -> Option<&'static str> {
        browsers::mac_bundle(&self.browser_of(p))
    }

    /// A web item's Safari profile (choice.rs `resolve`, over the copies linked now).
    pub(crate) fn resolve(&self, profile: Option<&str>) -> String {
        let linked = self.ports.safari_profiles();
        super::choice::resolve(profile, &linked.iter().map(String::as_str).collect::<Vec<_>>())
    }

    /// Whether a show waiting on profile `p`'s link is still wanted: no other item asked for in a Margin window since.
    /// Nothing being shown for it: wanted. (Nothing allocated: the waker reads it at each look.)
    /// Why a show waiting on profile `p`'s link isn't wanted any more (`link_wanted` false): said as a window ask for it
    /// is given up, so the log tells which rule let it go (a window ask given up 80 ms after a link with no other pick
    /// seen: decisions/follow-ups.md, 2026-12-05). None: it's wanted.
    pub(crate) fn link_unwanted_why(&self, p: &str) -> Option<String> {
        if self.link_wanted(p) {
            return None;
        }
        if self.read(|s| s.preparing_profile.as_deref() == Some(p)) {
            let (waiting, resuming, asked) = self
                .read(|s| (s.start.waiting, s.resuming.is_some(), s.requested.values().cloned().collect::<Vec<_>>()));
            return Some(format!(
                "the launch's preparation of it, not wanted (start waiting: {waiting}, resuming: {resuming}, asked for: [{}], the engine shows: {})",
                asked.join(", "),
                self.ports.engine_shows()
            ));
        }
        self.read(|s| {
            let (host, item) = s.showing.iter().find(|(h, _)| {
                h.strip_prefix("safari:") == Some(p)
                    || matches!(crate::hosted_browser::parse_host_id(h), Some((b, q, Role::Main)) if !browsers::tabbed(b) && q == p)
            })?;
            let others: Vec<String> =
                s.requested.iter().filter(|(_, r)| *r != item).map(|(w, r)| format!("{r} in Margin's window {w}")).collect();
            Some(format!("{} shown for {}; asked for since: {}", item, host_id::logged(host), others.join(", ")))
        })
    }

    pub(crate) fn link_wanted(&self, p: &str) -> bool {
        // (The launch's preparation: by the preparation's own rule, `prepare_wanted`, the one the waker reads for it. The
        // start screen's last item is asked for (`requested`) from the first frame, and by `requested` alone the
        // preparation's window ask was given up before it was sent, said by the engine as "no link": 2026-12-01
        // 00:12:04.843.)
        if self.read(|s| s.preparing_profile.as_deref() == Some(p)) {
            return self.prepare_wanted();
        }
        self.read(|s| {
            let main = s.showing.iter().find(|(h, _)| {
                h.strip_prefix("safari:") == Some(p)
                    || matches!(crate::hosted_browser::parse_host_id(h), Some((b, q, Role::Main)) if !browsers::tabbed(b) && q == p)
            });
            let Some((_, item)) = main else { return true };
            s.requested.values().all(|r| r == item)
        })
    }

    /// Whether profile `p`'s copy is expected to link again by itself: a window Margin made of it (any role's) is still
    /// hosted by the engine. A copy that had linked and lost its link (Safari's extension background starting again) comes
    /// back through that window: Safari's menu isn't pressed for it meanwhile (the waker's look; requests.rs `relinked` is
    /// the same rule for a show). A press then opened a window to wake a profile that had one, and the link it brought was
    /// swept as Safari's first: Margin's own hosted window closed (2026-12-01 00:12:06.352-.658).
    pub(crate) fn relink_expected(&self, p: &str) -> bool {
        let roles: Vec<Role> =
            self.read(|s| s.safari_windows.keys().filter(|(q, _)| q == p).map(|(_, r)| *r).collect());
        let ours: Vec<String> = roles.into_iter().map(|r| self.web_target(p, r).id()).collect();
        ours.iter().any(|id| self.ports.is_hosted(id))
    }

    /// The engine's open (the first time) or show, into `w`'s page area, for `item`; Margin's window made ready first.
    /// False: not shown.
    pub(crate) async fn host(&self, target: &HostTarget, w: i64, item: &str) -> bool {
        // (A Safari the person opened: left alone, its card saying so: outside.rs.)
        if matches!(target, HostTarget::Safari(..)) && theirs(self.ports.safari_run()) {
            self.note("Safari was opened outside Margin: its windows aren't Margin's".into());
            self.browser_outside(w, item).await;
            return false;
        }
        self.hosts_asked.set(self.hosts_asked.get() + 1);
        self.clear_cards(w);
        let Some((placement, token, space)) = self.prepare(w, target).await else {
            self.settle_hosting();
            return false;
        };
        self.takes(w, &[item.to_string()], &[target.id()]).await;
        let placement = super::page_area::placement_json(&placement, token);
        // (A new app's open that's waiting for its window is given up as soon as another item is picked in this
        // window, or its window closed: the engine asks `open_wanted`. An app's: the person's own window it finds is
        // left where it is, asked first by its card, unless that card's Open in Margin asked for this open: outside.rs.)
        let mut args =
            json!({ "target": target.json(), "placement": placement, "space": space, "window": w, "item": item });
        if matches!(target, HostTarget::App(..)) {
            let action = if self.open_asks_first(w, item) { "asksFirst" } else { "takeOutside" };
            args[action] = json!(true);
        }
        if self.comes_over.borrow_mut().take_if(|i| i == item).is_some() {
            args["inPlace"] = json!(true);
        }
        let hosts = [target.id()];
        self.opening(&hosts, Some(w));
        let result = self.engine(EngineOp::Open, args).await;
        self.opening(&hosts, None);
        if let Some(id) = result.get("shown").and_then(Value::as_str) {
            if self.ports.window(Some(w)).is_none() {
                // (Shown into a window closed while it opened: parked at once, nothing of it left where it was.)
                self.note(format!("{}: shown as Margin's window {w} closed: parked", host_id::logged(id)));
                self.engine(EngineOp::ParkShown, json!({ "why": "its Margin window closed" })).await;
                if self.hosting() == Some(w) {
                    self.set_hosting(None);
                }
                return false;
            }
            let placed = json::flag(result.get("placed")) == Some(true);
            let how = if placed { "" } else { " (not fitted to the page area)" };
            self.note(format!("{}: shown{how}", host_id::logged(id)));
            return true;
        }
        let step = result.get("failed").and_then(Value::as_str).unwrap_or("?");
        let target_id = host_id::logged(&target.id());
        if step == "superseded" {
            if self.ports.window(Some(w)).is_none() {
                self.note(format!("{target_id}: its open given up: Margin's window {w} closed meanwhile"));
                if self.hosting() == Some(w) {
                    self.set_hosting(None);
                }
                return false;
            }
            // (Its loading bar goes with its show; Margin's window keeps hosting and its loader for the item since.)
            let since = self.requested_in(w).unwrap_or_else(|| "?".into());
            self.note(format!("{target_id}: its open given up for the item picked since ({since})"));
            self.failing(w, item, None);
            return false;
        }
        let why = result.get("why").and_then(Value::as_str).unwrap_or("");
        self.note(format!("{target_id}: {step} failed: {why}"));
        self.failing_step(w, item, step);
        // (Its app has only minimized windows: not a failure the person is left with: the card says so, with a way back
        // when its window can be restored: minimized.rs.)
        if step == "minimized" {
            // (The one shown before stays parked, host/show.rs `show_previous_after_open`: nothing shown now, so
            // `settle_hosting` below takes the window off hosting and its page draws the card.)
            self.show_minimized(item, w, &target.json(), json::flag(result.get("restorable")) == Some(true));
        }
        // (Its app open outside Margin with a window of the person's: nothing taken; the card says so, with Open in
        // Margin: outside.rs. The one shown before stays parked, as for the minimized card.)
        if step == "outside" && !matches!(target, HostTarget::Private(..)) {
            self.show_outside(item, w);
        }
        self.settle_hosting();
        false
    }

    /// The profile a web item opens in, asked before its show: `profile_fallback`'s. With `ready_ahead` one not linked
    /// yet isn't waited for here: its window's open waits for it under the item's loader (nothing was seen of a pick for
    /// as long as its profile took to wake, 2026-12-23).
    pub(crate) async fn profile_opened(&self, p: &str, space: Option<&str>) -> String {
        if self.options.borrow().ready_ahead && !self.ports.unopenable(p) {
            return p.to_string();
        }
        self.profile_fallback(p, space).await
    }

    /// The profile a web item of `space` opens in: `p` when it's linked or can be woken; else the default one, said in
    /// the sidebar with the folder grant's Allow.
    pub(crate) async fn profile_fallback(&self, p: &str, space: Option<&str>) -> String {
        if p == DEFAULT_PROFILE || self.ports.safari_profiles().iter().any(|l| l == p) {
            return p.to_string();
        }
        if !self.ports.unopenable(p) && self.ensure_linked(p).await {
            return p.to_string();
        }
        if !self.ports.unopenable(p) {
            return p.to_string(); // (not woken for another reason: the show goes on and says it)
        }
        self.note("a Safari profile Margin can't open (its name unknown): the default profile used instead".into());
        let name = space.and_then(|id| {
            self.spaces()
                .into_iter()
                .find(|(s, _)| s == id)
                .and_then(|(_, v)| v.get("name")?.as_str().map(str::to_string))
        });
        let near = self.read(|s| s.hosting_window.or(s.preparing_window));
        // (Its 60 Characters counted as Unicode scalars, as step 1's caps.)
        let space: String = name.unwrap_or_default().chars().take(60).collect();
        if let Some(w) = self.normal_window(near).or_else(|| self.normal_window(None)) {
            let note = json!({ "type": "hostNote", "kind": "safari-profile", "space": space });
            self.ports.push(w, &note.to_string());
        }
        DEFAULT_PROFILE.into()
    }

    /// The copy a page of a browser with a window per item opens in: its profile's (`named`), else, none named (empty:
    /// `Options::any_browser_profile`), its browser's one for those (`Ports::first_profile`). Linked already, or its
    /// browser started by the platform (`ensureLinked { profile, browser }`: a named profile's folder learned by launch
    /// evidence, `browser_start`; with none named its answer's `profile`).
    ///
    /// Waited for outside the session's turn: that browser can take many seconds to start, or never link, and a pick
    /// elsewhere went nowhere meanwhile (a start of Margin with its page shown last, 2026-12-28). Given up as soon as
    /// `wanted` says so: another item picked, the window closed, Margin quitting.
    ///
    /// Not linked: why, which the page's card or its pane's box says (failed.rs), as it does of the person's own browser open
    /// outside Margin (outside.rs).
    pub(crate) async fn browser_copy(
        &self,
        browser: &str,
        named: &str,
        ended: &dyn Fn() -> Option<Ended>,
    ) -> BrowserCopy {
        let answer = loop {
            let there = if named.is_empty() {
                self.ports.first_profile(browser)
            } else {
                self.ports.profiles(browser).into_iter().find(|p| p == named)
            };
            if let Some(p) = there {
                return BrowserCopy::Linked(p);
            }
            let args = object(json!({ "profile": named, "browser": browser }));
            let left = self.exec.leave_turn();
            let mut answer = self.exec.command(Command::Waker { op: "ensureLinked".into(), args });
            let mut changed = self.exec.changed();
            let answer = std::future::poll_fn(|cx| {
                while Pin::new(&mut changed).poll(cx).is_ready() {
                    if let Some(why) = ended() {
                        return Poll::Ready(Err(why));
                    }
                }
                Pin::new(&mut answer).poll(cx).map(Ok)
            })
            .await;
            if left {
                self.exec.rejoin().await;
            }
            // (Asked again in turn: a pick made while the turn was waited for counts too. One picked over it is for good:
            // its show is over by the time the turn comes, with nothing asked for there any more. 2026-12-28: read then
            // alone, the page given up drew its card over the app picked instead.)
            let now = ended();
            let over = answer == Err(Ended::Overtaken) || now == Some(Ended::Overtaken);
            if over {
                self.note(format!("{browser}: its start for a page no longer waited for (another item picked, the window or the page closed, or Margin quits)"));
                return BrowserCopy::Ended(Ended::Overtaken);
            }
            if now.is_some() {
                self.note(format!(
                    "{browser}: its start for a page no longer waited for (another Margin window hosts)"
                ));
                return BrowserCopy::Ended(Ended::Elsewhere);
            }
            // (Given up for another window, and the page's own in front again since: waited for on.)
            if let Ok(answer) = answer {
                break answer;
            }
        };
        if answer.get("linked").and_then(Value::as_bool) == Some(true) {
            let its = answer.get("profile").and_then(Value::as_str).unwrap_or("");
            let p = if named.is_empty() { its } else { named };
            if !p.is_empty() {
                return BrowserCopy::Linked(p.to_string());
            }
        }
        let why = match answer.get("why").and_then(Value::as_str) {
            Some("outside") => return BrowserCopy::Outside,
            Some("profile") => why::PROFILE,
            Some("missing") => why::MISSING,
            Some("off") => why::OFF,
            Some("silent") => why::SILENT,
            Some("accessibility") => why::ACCESSIBILITY,
            Some("protection") => why::PROTECTION,
            _ => why::START,
        };
        self.note(format!("{browser}: a space's profile not linked nor started: {why}"));
        BrowserCopy::Unlinked(why)
    }

    /// The profile a Chrome, Edge or Firefox web item opens in as far as it's known now: the one it names, else (where any does,
    /// `Options::any_browser_profile`) the one its own window is in, else its browser's one for those (as
    /// `browser_copy` takes it). None: not known until its browser is linked.
    pub(crate) fn browser_profile_now(&self, item: &str, browser: &str, profile: Option<String>) -> Option<String> {
        if let Some(p) = profile.filter(|p| !p.is_empty()) {
            return Some(p);
        }
        if !self.options.borrow().any_browser_profile {
            return None;
        }
        let linked = self.ports.profiles(browser);
        self.read(|s| s.item_windows.get(item).map(|(p, _)| p.clone()))
            .filter(|p| linked.contains(p))
            .or_else(|| self.ports.first_profile(browser))
    }

    /// The profile a page opened in `space` opens in as far as it's known now (the preview card's, a link's from another
    /// app): the one the space names, else its browser's as a web item's there with none is (`browser_profile_now`; Safari
    /// was started for a space of another browser's, 2026-12-27). None: not known until that browser is linked.
    pub(crate) fn space_profile_now(&self, space: Option<&str>) -> Option<String> {
        let of = space.and_then(|s| self.library.item("spaces", s));
        let text = |k: &str| of.as_ref()?.get(k)?.as_str().filter(|t| !t.is_empty()).map(str::to_string);
        let named = text("profile");
        let own = text("browser").filter(|b| !browsers::tabbed(b) && self.hosts_browser(b));
        let Some(browser) = own.filter(|_| self.options.borrow().any_browser_profile) else {
            return Some(self.resolve(named.as_deref()));
        };
        let p = self.browser_profile_now("", &browser, named)?;
        if self.browser_of(&p) != browser {
            self.edit(Field::SafariWindows, |s| s.web_browsers.insert(p.clone(), browser));
        }
        Some(p)
    }

    /// The pages among `items` whose browser isn't linked and couldn't be (started for them first, once for all of a
    /// browser's), or is the person's own open outside Margin, each with why (its pane's box says it): where any profile does
    /// (`Options::any_browser_profile`), a split's panes ask before their windows, as one page's show does. Elsewhere none.
    /// An error: no longer waited for (`ended`).
    pub(crate) async fn unlinked_browser_items(
        &self,
        items: &[String],
        ended: &dyn Fn() -> Option<Ended>,
    ) -> Result<Vec<(String, &'static str)>, Ended> {
        let mut out = Vec::new();
        if !self.options.borrow().any_browser_profile {
            return Ok(out);
        }
        let mut asked: BTreeMap<(String, String), Option<&'static str>> = BTreeMap::new();
        for id in items {
            let Some(Target::Web { browser, profile }) = self.target_of(id) else { continue };
            if !self.hosts_browser(&browser) {
                continue;
            }
            // (Safari's are tabs of one window: one Safari, whatever their profiles.)
            let safari = browsers::tabbed(&browser);
            let named = profile.filter(|_| !safari).unwrap_or_default();
            let known = asked.get(&(browser.clone(), named.clone())).copied();
            let unlinked = match known {
                Some(why) => why,
                None if safari => theirs(self.ports.safari_run()).then(|| self.outside_why(&browser)),
                None => match self.browser_copy(&browser, &named, ended).await {
                    BrowserCopy::Linked(_) => None,
                    BrowserCopy::Outside => Some(self.outside_why(&browser)),
                    BrowserCopy::Unlinked(why) => Some(why),
                    BrowserCopy::Ended(why) => return Err(why),
                },
            };
            asked.insert((browser, named), unlinked);
            if let Some(why) = unlinked {
                out.push((id.clone(), why));
            }
        }
        Ok(out)
    }

    /// A profile's copy linked, woken through Safari's menu if it has no window (the Mac's SafariWaker).
    async fn ensure_linked(&self, p: &str) -> bool {
        self.ensure_linked_for(p, false).await
    }

    /// The same for the launch's preparation (`prepare`): the waker's look is `prepare_wanted`, not `link_wanted`.
    pub(crate) async fn ensure_linked_for(&self, p: &str, prepare: bool) -> bool {
        let args = if prepare { json!({ "profile": p, "prepare": true }) } else { json!({ "profile": p }) };
        let answer = self.waker("ensureLinked", args).await;
        answer.get("linked").and_then(Value::as_bool) == Some(true)
    }

    /// A window for the engine from a profile's copy (`newWindow`), in its role (`MadeWindow`).
    /// Chrome's and Edge's with the mark the engine finds the window by (`newWindow { hosted, mark }`).
    /// `item`: a web item's own window (`Options::item_windows`), kept as that item's.
    pub(crate) async fn request_window(
        &self,
        profile: Option<&str>,
        role: Role,
        item: Option<&str>,
        background: bool,
    ) -> Option<MadeWindow> {
        let p = self.resolve(profile);
        // (The restored-window sweep leaves this profile alone meanwhile.)
        self.edit(Field::Requesting, |s| s.requesting.insert(p.clone()));
        let made = self.request_window_in(&p, role, item, background).await;
        self.edit(Field::Requesting, |s| s.requesting.remove(&p));
        made
    }

    async fn request_window_in(&self, p: &str, role: Role, item: Option<&str>, background: bool) -> Option<MadeWindow> {
        let browser = self.browser_of(p);
        let safari = browsers::tabbed(&browser);
        let name = browsers::name(&browser);
        // (The window asked for now is Margin's own: never parked as a woken one.)
        if safari && self.ports.woken_by_menu(p) {
            self.ports.stop_hiding_woken(super::SAFARI_BUNDLE);
        }
        // (A card's or a pane's window: Safari's (the Mac, from macOS 27) a normal window, as it's hosted (window mode:
        // only main joins Margin's full-screen group), never asked into full screen only to be taken out of it again
        // (about 400 ms each first open: decisions/2026-12-18-route27-panes.md); another browser's in full screen from
        // the start, in a Space of its own. One made ready out of sight: a blank page.)
        let preparing = self.read(|s| s.preparing_profile.as_deref() == Some(p));
        let mut payload = if preparing {
            // (Made ready at the start for the web item a Margin window waits on (`resume_last`'s gate): at that item's
            // address, so its show takes the window's one tab (background/hosted.ts `showIn`) and its page loads while the
            // window goes into full screen out of sight, never a blank page first swapped for a tab made then (the real
            // screen, 2026-12-10: 0.4 s of that show's 1.3 s). Else a blank page, as before.)
            let url = self.waited_item_url(p, role).unwrap_or_else(|| "about:blank".into());
            object(json!({ "fullscreen": false, "url": url }))
        } else {
            object(json!({ "fullscreen": role != Role::Main && !safari }))
        };
        // (The preview card's window opened at the card's page; a split's pane's at its pane's: never Safari's empty
        // new-tab page, whose address field keeps Safari's toolbar down over the page.)
        if role == Role::Card
            && let Some(url) = self.card_url(p)
        {
            payload.insert("url".into(), json!(url));
        }
        // (A profile's main window asked while one of its items is being shown (not one made ready out of sight): made
        // at that item's address, never Safari's start page first, which showed for a frame as the hole opened before
        // the item's tab replaced it, its address field keeping Safari's toolbar down (2026-12-10, the real screen).
        // The copy's first show there takes that tab: background/hosted.ts `showIn`.)
        if safari && !preparing && role == Role::Main {
            let id = self.web_target(p, Role::Main).id();
            let showing = self.read(|s| s.showing.get(&id).cloned());
            if let Some(url) =
                showing.and_then(|item| self.item_url(&item)).filter(|u| u.to_lowercase().starts_with("http"))
            {
                payload.insert("url".into(), json!(url));
            }
        }
        // (A window of a Margin window's own, on another Desktop than the profile's main one, the same: desks.rs.)
        if let Role::Pane(_) = role {
            let key = (p.to_string(), role);
            let (address, item) = {
                let o = self.panes.borrow();
                (o.address_for.get(&key).cloned(), o.item_for.get(&key).cloned())
            };
            if let Some(address) = address
                && (address == "about:blank" || address.to_lowercase().starts_with("http"))
            {
                payload.insert("url".into(), json!(address));
            }
            if let Some(item) = item {
                payload.insert("itemId".into(), json!(item));
            }
        }
        // (Made before its page is asked for, or for one whose address isn't known: a blank page.)
        let ahead = safari && self.options.borrow().ready_ahead;
        if ahead && !payload.contains_key("url") {
            payload.insert("url".into(), json!("about:blank"));
        }
        // (Chrome's and Edge's: a window of the app's, its new-tab page titled with a mark the engine finds it by.)
        let mark = if safari { None } else { crate::hosted_browser::new_mark() };
        if !safari {
            payload.insert("hosted".into(), json!(true));
            if let Some(m) = &mark {
                payload.insert("mark".into(), json!(m));
            }
        }
        // (An item's own window a popup: made by its copy around the item's own tab (its page kept), or at its address
        // when it has none; no tab strip.)
        let popup = !safari && self.options.borrow().item_popups && item.is_some_and(|_| self.item_windowed(p));
        if let (true, Some(item)) = (popup, item) {
            payload.insert("windowType".into(), json!("popup"));
            self.note(format!("{name} window for an item asked as a popup around its own tab"));
            payload.insert("itemId".into(), json!(item));
            // (The library's address, or the one it's being shown at: a new item's may not be in the library yet.)
            let at =
                self.item_url(item).filter(|u| !u.is_empty()).or_else(|| self.showing_at.borrow().get(item).cloned());
            if let Some(url) = at.filter(|u| u.to_lowercase().starts_with("http") || u == "about:blank") {
                payload.insert("url".into(), json!(url));
            }
        }
        // (Chrome's and Edge's preview card where items are popups: its own popup at the card's page, its tab the
        // card's (never an item's window, never in their cap: kept as the profile's card window).)
        if !safari && role == Role::Card && self.options.borrow().item_popups && self.item_windowed(p) {
            payload.insert("windowType".into(), json!("popup"));
            payload.insert("itemId".into(), json!(super::card::CARD_TAG));
        }
        // (A parked open's window, a new tab opened in the background: made without the keys or the screen.)
        if background {
            payload.insert("background".into(), json!(true));
        }
        // (The link the ask went on: one replaced while it was answered counts as back.)
        let mut asked_epoch = self.ports.link_epoch(p);
        let wanted = || ahead || self.link_wanted(p);
        let mut answer = self.ask_held(p, "newWindow", payload.clone(), wanted).await;
        let made = |a: &super::Asked| {
            a.result
                .as_ref()
                .and_then(SpaceWindowAnswer::from_result)
                .filter(|m| swift_int(Some(&json!(m.window_id))).is_some())
        };
        // (A copy that isn't the one in charge answers `stale`, a copy just starting can drop its link: asked again, at
        // most twice, once the profile's link is back or another copy's replaced it, waited for as long as what it's
        // for is wanted, said every `linkSayEvery`.)
        for attempt in 1..=2 {
            if made(&answer).is_some() {
                break;
            }
            let Some(e) = answer.error.clone().filter(|e| ask_again(e)) else { break };
            let epoch = asked_epoch.clone();
            self.note(format!(
                "{name} window for a profile: not made ({e}): asked again once its copy's link is back or another copy's (try {})",
                attempt + 1
            ));
            let t0 = self.ports.now();
            let mut said_at = t0;
            loop {
                let now = self.ports.link_epoch(p);
                if now.is_some() && now != epoch {
                    break;
                }
                if !wanted() {
                    break;
                }
                // (Nothing else ends an ask made ahead: Safari gone, or no link back, and the page was opening for good.)
                if ahead
                    && (self.ports.app_runs(super::SAFARI_BUNDLE) == Some(false)
                        || self.ports.now() - t0 > LINK_BACK_WITHIN)
                {
                    break;
                }
                let (say_every, every) = {
                    let o = self.options.borrow();
                    (o.link_say_every, o.every)
                };
                if self.ports.now() - said_at >= say_every {
                    said_at = self.ports.now();
                    let since = secs(self.ports.now() - t0);
                    self.note(format!("{name} window for a profile: its copy's link not back yet after {since} s"));
                }
                self.sleep(every).await;
            }
            match self.ports.link_epoch(p) {
                Some(back) if Some(&back) != epoch.as_ref() => {
                    asked_epoch = Some(back);
                    answer = self.ask_held(p, "newWindow", payload.clone(), wanted).await;
                }
                _ => break,
            }
        }
        let Some(m) = made(&answer) else {
            let why = self.link_unwanted_why(p).map(|w| format!(": {w}")).unwrap_or_default();
            self.note(format!(
                "{name} window for a profile: not made ({}){why}",
                answer.error.as_deref().unwrap_or("no answer")
            ));
            return None;
        };
        match item.filter(|_| self.item_windowed(p)) {
            Some(item) => self.edit(Field::SafariWindows, |s| {
                s.item_windows.insert(item.to_string(), (p.to_string(), m.window_id));
            }),
            None => self.edit(Field::SafariWindows, |s| {
                s.safari_windows.insert((p.to_string(), role), m.window_id);
            }),
        }
        self.edit(Field::Made, |s| s.made.insert(m.window_id));
        if role == Role::Main {
            self.window_made(p);
        }
        let its = if role == Role::Main { String::new() } else { format!(" (its {})", role_name(role)) };
        self.note(format!("{name} window {} made for hosting{its}", m.window_id));
        // The window opened only to wake the profile's copy: closed again (Margin opened it; it has no page of the
        // person's). Safari's only: Chrome's and Edge's are never woken by a window.
        if safari {
            self.waker_tell("closeWoken", json!({ "profile": p, "except": m.window_id, "why": "" })).await;
        }
        // (A popup the copy made: its type and its tab's title then, the platform's evidence.)
        let result = answer.result.as_ref();
        let made_popup = result.and_then(|r| r.get("type")).and_then(Value::as_str) == Some("popup");
        let title = result
            .and_then(|r| r.get("title"))
            .and_then(Value::as_str)
            .filter(|t| made_popup && !t.is_empty())
            .map(|t| t.chars().take(512).collect());
        let there = result.and_then(|r| r.get("there")).and_then(Value::as_bool) == Some(true);
        Some(MadeWindow { id: m.window_id, bounds: m.bounds, mark, popup: made_popup, title, there })
    }

    /// The browser's own toolbar in a Chrome or Edge item's window for a moment, or out of it again (`hostToolbar`): its
    /// copy makes a window of the other kind around the item's tab, the item's own from then on. `on` None: only asked how
    /// it is. Its id and bounds, and as the copy says them its page's size there, its colour and whether another tab is
    /// in front of it there; None: no window of its own, or the copy
    /// or its browser refused.
    async fn item_toolbar(
        &self,
        profile: Option<&str>,
        item: &str,
        on: Option<bool>,
        bounds: Option<Rect>,
        background: bool,
    ) -> Option<(i64, Option<Rect>, [Value; 3])> {
        let p = self.resolve(profile);
        let was = self.read(|s| s.item_windows.get(item).filter(|(q, _)| *q == p).map(|(_, id)| *id))?;
        let mut ask = object(json!({ "itemId": item }));
        if let Some(on) = on {
            ask.insert("on".into(), json!(on));
        }
        if background {
            ask.insert("background".into(), json!(true));
        }
        if let Some(b) = bounds {
            let at = json!({ "left": b.x, "top": b.y, "width": b.width, "height": b.height });
            ask.insert("bounds".into(), at);
        }
        let there = || self.read(|s| s.item_windows.contains_key(item));
        let answer = self.ask_held(&p, "hostToolbar", ask, there).await;
        let Some(m) = answer.result.as_ref().and_then(SpaceWindowAnswer::from_result) else {
            let why = answer.error.as_deref().unwrap_or("refused");
            self.note(format!("window {was} of {p}: not made again {} its toolbar ({why})", with(on == Some(true))));
            return None;
        };
        if m.window_id != was {
            self.edit(Field::SafariWindows, |s| {
                if s.item_windows.contains_key(item) {
                    s.item_windows.insert(item.to_string(), (p.clone(), m.window_id));
                }
            });
            self.edit(Field::Made, |s| s.made.insert(m.window_id));
            self.note(format!(
                "window {was} of {p}: made again {} its toolbar: {}",
                with(on == Some(true)),
                m.window_id
            ));
        }
        let said = |key: &str| answer.result.as_ref().and_then(|r| r.get(key)).cloned().unwrap_or(Value::Null);
        Some((m.window_id, m.bounds, ["page", "color", "behind"].map(said)))
    }

    /// What's on the page of a window Margin hosts held in its place on the screen while the browser's toolbar comes in
    /// over it, or goes (`hostHold`, told before each). True: its page heard it. `on` None: it's drawn in that window, one just made.
    async fn hold_page(&self, profile: Option<&str>, window_id: i64, on: Option<bool>) -> bool {
        let p = self.resolve(profile);
        let mut ask = object(json!({ "windowId": self.id_now(&p, window_id) }));
        if let Some(on) = on {
            ask.insert("on".into(), json!(on));
        }
        let answer = self.ask_held(&p, "hostHold", ask, || self.link_wanted(&p)).await;
        answer.result.as_ref().and_then(|r| json::flag(r.get("held"))) == Some(true)
    }

    /// The address of the web item of profile `p` that the Margin window being made ready waits on at the start (its
    /// requested item while the start waits for the browser): Safari's main window only, http(s) addresses only.
    fn waited_item_url(&self, p: &str, role: Role) -> Option<String> {
        if role != Role::Main || !browsers::tabbed(&self.browser_of(p)) || !self.start(|st| st.waiting) {
            return None;
        }
        let item = self.read(|s| s.preparing_window).and_then(|w| self.requested_in(w))?;
        let Some(Target::Web { profile, .. }) = self.target_of(&item) else { return None };
        if self.resolve(profile.as_deref()) != p {
            return None;
        }
        self.item_url(&item).filter(|u| u.to_lowercase().starts_with("http"))
    }

    /// The id the engine asks a profile's window by (its copy's, as it was when the engine was told it), as its copy has it
    /// now (`window_now`): Safari gives every window a new id when the copy's background starts again (relearn.rs), and
    /// the engine keeps the one it was told, so its asks by the old one were refused (`Window not found`: the real
    /// screen, 2026-12-20, a pane's front asked by an id three renames old). Said when it's another.
    fn id_now(&self, p: &str, window_id: i64) -> i64 {
        let now = self.window_now(p, window_id);
        if now != window_id {
            self.note(format!(
                "Safari window {window_id} of {p}: asked by its id from before its copy started again: {now}"
            ));
        }
        now
    }

    /// A window a profile's copy made for Margin, closed by that copy (by the copy's id). True: the copy asked Safari,
    /// and its own list confirms it's gone.
    pub(crate) async fn close_window(&self, profile: Option<&str>, window_id: i64) -> bool {
        let p = self.resolve(profile);
        let window_id = self.id_now(&p, window_id);
        self.edit(Field::SafariWindows, |s| s.safari_windows.retain(|(k, _), id| !(k == &p && *id == window_id)));
        let answer = self.ask_held(&p, "closeWindow", object(json!({ "windowId": window_id })), || true).await;
        let called = answer.result.as_ref().is_some_and(|r| WindowCallAnswer::from_result(r).called());
        if !called {
            let why = answer.error.as_deref().unwrap_or("busy");
            self.note(format!("Safari window {window_id}: not closed by its copy ({why})"));
            return false;
        }
        // (Safari keeps a closed window's window-server window for a while, so the window server can't say it's gone.)
        let gone = self.wait(3.0, || !self.ports.window_ids_of(&p).contains(&window_id)).await;
        if !gone {
            self.note(format!("Safari window {window_id}: closed by its copy, still in its list after 3 s"));
        }
        gone
    }

    /// A window a profile's copy made for Margin, into full screen (focused) or out of it, by that copy
    /// (`setWindowState`). True: Safari was asked. Into full screen it's never given up for a pick that moved on: a window
    /// once on its way finishes in its own full-screen Space, out of sight, and is kept for the profile's next show (its
    /// open given up half-way left it on the Desktop, then closed and opened again: windows seen moving, Tirth,
    /// 2026-12-10); it still ends on the link's evidence and at Margin's quit (`ask_held`). Out of it, as before.
    pub(crate) async fn safari_full_screen(&self, profile: Option<&str>, window_id: i64, on: bool) -> bool {
        let p = self.resolve(profile);
        let window_id = self.id_now(&p, window_id);
        let request = Ask::SetWindowState {
            window_id,
            state: if on { State::Fullscreen } else { State::Normal },
            focused: on,
            // (Into full screen with no `notAfter`: read late by a slow copy it's still done. Refused as 966 ms late, the window was
            // closed and opened again: seen moving twice, 2026-12-10. Out of it, never past 2 s.)
            not_after: if on { None } else { Some((self.ports.wall() + 2.0) * 1000.0) },
            land: false,
        };
        // (A request the copy's checks refuse goes as Swift built it then: no payload.)
        let payload = request.payload().unwrap_or_default();
        let answer = self.ask_held(&p, request.kind(), payload, || on || self.link_wanted(&p)).await;
        let Some(result) = answer.result else {
            let how = if on { "full screen" } else { "normal" };
            let why = answer.error.as_deref().unwrap_or("no answer");
            self.note(format!("Safari window {window_id}: {how} not asked of its copy ({why})"));
            return false;
        };
        let a = WindowCallAnswer::from_result(&result);
        let how = if on { "to full screen" } else { "out of full screen" };
        self.note(format!("Safari window {window_id} {how} by its copy: {}", described(&a)));
        a.called()
    }

    /// A Safari window Margin hosts brought in front of its app's others by its copy (`hostFocusWindow`). True: done.
    pub(crate) async fn safari_focus(&self, profile: Option<&str>, window_id: i64) -> bool {
        let p = self.resolve(profile);
        let window_id = self.id_now(&p, window_id);
        let not_after = (self.ports.wall() + 2.0) * 1000.0;
        let answer = self
            .ask_held(&p, "hostFocusWindow", object(json!({ "windowId": window_id, "notAfter": not_after })), || {
                self.link_wanted(&p)
            })
            .await;
        let how = if answer.result.is_some() { "done" } else { answer.error.as_deref().unwrap_or("no answer") };
        self.note(format!("Safari window {window_id} brought in front by its copy: {how}"));
        answer.result.as_ref().and_then(|r| json::flag(r.get("focused"))) == Some(true)
    }

    /// Margin.app laying a narrowed Safari tile out again after a drag (the Mac's, while its tiles were in full
    /// screen): how Safari lays out the shown page of a window it hosts (`hostPageLayout`, content/page-scale.ts
    /// `layout`): now, or once it's drawn `whole` / laid out `below` a width, by `within` seconds at the latest (the
    /// page's own cap). Its `{ tabId, scale, inner, met }`, or null (no shown page, no answer).
    pub(crate) async fn safari_page_layout(
        &self,
        profile: Option<&str>,
        window_id: i64,
        whole: bool,
        below: Option<f64>,
        within: f64,
    ) -> Value {
        let p = self.resolve(profile);
        // (Asked as often as a drag lays a tile out: its id as its copy has it now, unsaid.)
        let window_id = self.window_now(&p, window_id);
        let not_after = (self.ports.wall() + within.max(0.0)) * 1000.0;
        let payload = object(json!({ "windowId": window_id, "whole": whole, "below": below, "notAfter": not_after }));
        let answer = self.ask_held(&p, "hostPageLayout", payload, || self.link_wanted(&p)).await;
        answer.result.map(Value::Object).unwrap_or(Value::Null)
    }

    /// A flow Swift called: started now, as the Swift call ran its first part at once; its answer, for a caller that
    /// awaits it (`id`), a `Reply`.
    /// Safari's profile names readable now (the folder grant, after `profile_fallback` opened web items in the default
    /// profile only because theirs couldn't be): each such item moved into its own, as the fallback note's Allow says
    /// (2026-11-19: the tab stayed in the default profile's window until it was closed). Its tab there closed, and one
    /// shown in a Margin window shown there again (its own profile woken now that its name is known), unless another
    /// item was asked for in that window since.
    pub(crate) fn profile_names_known(&self) {
        let open: Vec<String> = self.read(|s| {
            s.open
                .iter()
                .filter(|(_, o)| o.profile.as_deref() == Some(DEFAULT_PROFILE))
                .map(|(i, _)| i.clone())
                .collect()
        });
        let moved: Vec<String> = open
            .into_iter()
            .filter(|item| match self.target_of(item) {
                Some(Target::Web { browser, profile }) => {
                    browsers::tabbed(&browser) && self.resolve(profile.as_deref()) != DEFAULT_PROFILE
                }
                _ => false,
            })
            .collect();
        if moved.is_empty() {
            return;
        }
        self.note(format!(
            "Safari's profile names readable: {} item(s) open in the default profile moved into their own",
            moved.len()
        ));
        let Some(c) = self.rc() else { return };
        self.exec.enqueue(async move {
            for item in moved {
                if c.read(|s| s.open.get(&item).map(|o| o.profile.as_deref() != Some(DEFAULT_PROFILE)).unwrap_or(true))
                {
                    continue;
                }
                let windows: Vec<i64> =
                    c.read(|s| s.shown.iter().filter(|(_, i)| **i == item).map(|(w, _)| *w).collect());
                c.close(&item, None).await;
                if let Some(&w) = windows.first()
                    && c.read(|s| !s.requested.contains_key(&w))
                {
                    c.show(&item, None, None, Some(w)).await;
                }
            }
            c.settle_hosting();
        });
    }

    pub(crate) fn call_flow(&self, id: Option<u64>, flow: &str, args: json::Object) {
        const FLOWS: &[&str] = &[
            "show",
            "close",
            "profileFallback",
            "openApp",
            "openLink",
            "askDefaultBrowser",
            "requestWindow",
            "itemToolbar",
            "holdPage",
            "privateWindow",
            "strayWindow",
            "closeWindow",
            "safariFullScreen",
            "safariFocus",
            "safariPageLayout",
            "applyLayout",
            "prepareBrowser",
            "openLauncher",
            "profileAhead",
        ];
        if !FLOWS.contains(&flow) {
            return self.refused("call", &format!("no flow {flow:?}"));
        }
        let Some(c) = self.rc() else { return };
        let flow = flow.to_string();
        self.exec.spawn_now(async move {
            let s = |k: &str| args.get(k).and_then(Value::as_str).map(str::to_string);
            let window = swift_int(args.get("window"));
            let value = match flow.as_str() {
                "show" => {
                    if let Some(item) = s("item") {
                        c.show(&item, s("url").as_deref(), args.get("target").and_then(Target::read), window).await;
                    }
                    Value::Null
                }
                "close" => {
                    if let Some(item) = s("item") {
                        c.close(&item, args.get("target").and_then(Target::read)).await;
                    }
                    Value::Null
                }
                "profileFallback" => {
                    let p = s("profile").unwrap_or_default();
                    json!(c.profile_fallback(&p, s("space").as_deref()).await)
                }
                // (`late`: an app's window come by itself, long after its row was left to rest. Whether it's shown.)
                "openApp" => match s("bundle") {
                    Some(bundle) => {
                        let late = args.get("late").and_then(Value::as_bool) == Some(true);
                        let shown = !late || c.page_left_by(&bundle, window);
                        if shown {
                            c.open_app(&bundle, window).await;
                        }
                        json!(shown)
                    }
                    None => json!(false),
                },
                // (A link another app handed over, and the question whether Margin should be the default browser:
                // links.rs.)
                "openLink" => match s("url") {
                    // (Where the person was and the display area they're on, the platform's word: links.rs.)
                    Some(url) => {
                        let from = super::links::LinkFrom::named(s("front").as_deref());
                        let area = json::object(args.get("area")).and_then(|a| {
                            let n = |k: &str| json::num(a.get(k)).filter(|v| v.is_finite());
                            Some(crate::geometry::Rect::new(n("x")?, n("y")?, n("width")?, n("height")?))
                        });
                        let (way, placed, quick) = c.open_link_from(&url, window, from, area).await;
                        let bounds = placed.map(|r| json!({ "x": r.x, "y": r.y, "width": r.width, "height": r.height }));
                        json!({ "way": way, "bounds": bounds, "quickId": quick })
                    }
                    None => Value::Null,
                },
                "askDefaultBrowser" => {
                    c.ask_default_browser(window);
                    Value::Null
                }
                "requestWindow" => {
                    let role = s("role").and_then(|r| super::state::role_named(&r)).unwrap_or(Role::Main);
                    let background = args.get("background").and_then(Value::as_bool) == Some(true);
                    match c.request_window(s("profile").as_deref(), role, s("item").as_deref(), background).await {
                        Some(made) => {
                            let mut v = json!({
                                "id": made.id,
                                "bounds": made.bounds.map(|b| json!({ "x": b.x, "y": b.y, "width": b.width, "height": b.height })),
                            });
                            if let Some(m) = made.mark {
                                v["mark"] = json!(m);
                            }
                            if made.popup {
                                v["type"] = json!("popup");
                            }
                            if let Some(t) = made.title {
                                v["title"] = json!(t);
                            }
                            if made.there {
                                v["there"] = json!(true);
                            }
                            v
                        }
                        None => Value::Null,
                    }
                }
                "itemToolbar" => {
                    let at = json::object(args.get("bounds")).and_then(|b| {
                        let n = |k: &str| json::num(b.get(k)).filter(|v| v.is_finite());
                        Some(Rect::new(n("x")?, n("y")?, n("width")?, n("height")?))
                    });
                    let on = args.get("on").and_then(Value::as_bool);
                    let background = args.get("background").and_then(Value::as_bool) == Some(true);
                    match s("item") {
                        Some(item) => match c.item_toolbar(s("profile").as_deref(), &item, on, at, background).await {
                            Some((id, b, [page, color, behind])) => {
                                let b = b.map(|b| json!({ "x": b.x, "y": b.y, "width": b.width, "height": b.height }));
                                json!({ "id": id, "bounds": b, "page": page, "color": color, "behind": behind })
                            }
                            None => Value::Null,
                        },
                        None => Value::Null,
                    }
                }
                // (A private window asked for, and one that nobody asked for: private.rs.)
                "privateWindow" => {
                    let at = Core::private_bounds(args.get("bounds"));
                    c.private_window(&s("host").unwrap_or_default(), at).await.unwrap_or(Value::Null)
                }
                "strayWindow" => match (s("browser"), Core::private_bounds(args.get("bounds"))) {
                    (Some(browser), Some(at)) => json!(c.stray_window(&browser, at).await),
                    _ => Value::Null,
                },
                "holdPage" => match swift_int(args.get("windowId")) {
                    Some(n) => {
                        let on = args.get("on").and_then(Value::as_bool);
                        json!(c.hold_page(s("profile").as_deref(), n, on).await)
                    }
                    None => json!(false),
                },
                "closeWindow" => match swift_int(args.get("windowId")) {
                    Some(n) => json!(c.close_window(s("profile").as_deref(), n).await),
                    None => json!(false),
                },
                "safariFullScreen" => match swift_int(args.get("windowId")) {
                    Some(n) => {
                        let on = args.get("on").and_then(Value::as_bool) == Some(true);
                        json!(c.safari_full_screen(s("profile").as_deref(), n, on).await)
                    }
                    None => json!(false),
                },
                "safariFocus" => match swift_int(args.get("windowId")) {
                    Some(n) => json!(c.safari_focus(s("profile").as_deref(), n).await),
                    None => json!(false),
                },
                "safariPageLayout" => match swift_int(args.get("windowId")) {
                    Some(n) => {
                        let whole = args.get("whole").and_then(Value::as_bool) == Some(true);
                        let below = args.get("below").and_then(Value::as_f64);
                        let within = args.get("within").and_then(Value::as_f64).unwrap_or(0.0);
                        c.safari_page_layout(s("profile").as_deref(), n, whole, below, within).await
                    }
                    None => Value::Null,
                },
                "applyLayout" => {
                    if let Some(main) = s("main") {
                        let (main_rect, extras, split) = super::layouts::layout_args(&args);
                        let focused = s("focused");
                        c.apply_layout(window, &main, main_rect, extras, focused.as_deref(), split).await;
                    }
                    Value::Null
                }
                "prepareBrowser" => {
                    c.prepare_browser(s("setting")).await;
                    Value::Null
                }
                // (The Safari profile a Margin window's space opens its pages in: its window made ready ahead.)
                "profileAhead" => {
                    let space = window.and_then(|w| c.space_of_window(w));
                    let named = c.spaces().into_iter().find(|(id, _)| Some(id) == space.as_ref()).and_then(|(_, v)| {
                        v.get("profile").and_then(Value::as_str).filter(|p| !p.is_empty()).map(str::to_string)
                    });
                    json!(c.resolve(named.as_deref()))
                }
                "openLauncher" => {
                    c.open_launcher(window, args.get("settings").and_then(Value::as_bool) == Some(true)).await;
                    Value::Null
                }
                _ => Value::Null,
            };
            if let Some(to) = id {
                c.exec.command(Command::Reply { to, value }).await;
            }
        });
    }
}

fn with(on: bool) -> &'static str {
    if on { "with" } else { "without" }
}

/// A window a profile's copy made for Margin (`request_window`): its id and bounds as the browser gave them, the mark
/// it was asked with (Chrome's and Edge's), and for an item's popup (`Options::item_popups`) that it is one and its
/// tab's title then (the platform's evidence for a window whose title isn't the mark).
pub(crate) struct MadeWindow {
    pub id: i64,
    pub bounds: Option<Rect>,
    pub mark: Option<String>,
    pub popup: bool,
    pub title: Option<String>,
    /// Open before it was asked for: made as its page opened it.
    pub there: bool,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn host_ids_and_the_swifts_words() {
        assert_eq!(HostTarget::App("com.a".into()).id(), "app:com.a");
        assert_eq!(HostTarget::Safari("p".into(), Role::Main).id(), "safari:p");
        assert_eq!(HostTarget::Safari("p".into(), Role::Pane(2)).id(), "safari:p#pane2");
        assert_eq!(HostTarget::Safari("".into(), Role::Card).id(), "safari:#card");
        for (e, again) in [
            ("a newer copy of Margin is running", true),
            ("Not Linked", true),
            ("its link went down", true),
            ("refused", false),
            ("", false),
        ] {
            assert_eq!(ask_again(e), again, "{e}");
        }
        // (Swift's own descriptions, Swift 6.4, 2026-11-23.)
        for (d, swift) in [
            (1.0, "1.0"),
            (0.0, "0.0"),
            (1_800_000_000_000.5, "1800000000000.5"),
            (0.0001, "0.0001"),
            (0.00001, "1e-05"),
            (1e16, "1e+16"),
            (9_007_199_254_740_992.0, "9007199254740992.0"),
            (1e15, "1000000000000000.0"),
            (-3.25, "-3.25"),
            (1.2345678901234568e17, "1.2345678901234568e+17"),
        ] {
            assert_eq!(swift_double(d), swift, "{d}");
        }
        assert_eq!(described(&WindowCallAnswer::Busy), "busy");
        assert_eq!(
            described(&WindowCallAnswer::Refused { why: "late".into(), past_ms: Some(3.0) }),
            r#"refused(why: "late", pastMs: Optional(3.0))"#
        );
        assert_eq!(described(&WindowCallAnswer::Done { state: None }), "done(state: nil)");
        assert_eq!(
            described(&WindowCallAnswer::Asked { window_id: 90, state: "a\"b'c".into() }),
            r#"asked(windowId: 90, state: "a\"b\'c")"#
        );
        assert_eq!(
            (secs(0.25), secs(0.35), secs(1.05), secs(12.0)),
            ("0.2".into(), "0.3".into(), "1.1".into(), "12.0".into())
        );
    }
}
