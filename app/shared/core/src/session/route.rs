//! The copies' messages routed (docs/CORE-REFACTOR.md step 3, parts 9 and 10; Shell.swift `linkReceived`'s pushes
//! and `tellDrawn`, HostedSession.swift `copyPush`, `uiNumber`, `copyTabs`): a copy's push as it came (its JSON's
//! bytes, never a Swift dictionary), by its type: the loading bar's, the preview card's (HostedPeek.swift, the Mac's
//! until part 4 moves), the UI's (UIPush's table, push.rs) to the Margin window it belongs in; which of a copy's
//! windows Margin draws; a hosted item's sound (`hostSound`).

use std::collections::{BTreeMap, BTreeSet};

use serde_json::{Value, json};

use super::target::Target;
use super::{Core, Field, object, push, swift_int};
use crate::browsers;
use crate::json::{self, Object};
use crate::library::object::SITE_ICON;

/// A page's word of itself (its toolbar colour, where it can go, that it loaded and its title) said before its tab was known
/// as its item's: the newest of each kind, kept until its copy's answer names the item's tab (`tab_known`).
pub(super) struct EarlyWord {
    pub(super) item: String,
    browser: String,
    profile: String,
    window: i64,
    tab: i64,
    msg: Object,
}
impl EarlyWord {
    fn is(&self, item: &str, kind: &str) -> bool {
        self.item == item && json::string(self.msg.get("type")) == Some(kind)
    }
}
const EARLY_WORDS: usize = 32;
/// The sources read of one window's `media` push (its copy lists eight).
const MEDIA_READ: usize = 16;

/// The tabs a `loading` push names.
fn loading_tabs(msg: &Object) -> Vec<i64> {
    json::array(msg.get("tabIds")).map(|l| l.iter().filter_map(|t| swift_int(Some(t))).collect()).unwrap_or_default()
}

/// What a copy may say of a page in a window Margin hosts (extension/shared/notices.ts has the words).
const COPY_NOTICES: &[&str] = &["not-responding", "updated-while-open"];

/// Which of a copy's windows Margin draws (`drawn`, background/link.ts), as the copy is told on change: true only for
/// the ones in `hosted` (the windows the session hosts for its profile, every role), false for every other (the
/// person's own: their ⌘T and keys stay the browser's). `sent`: what each window was last told, kept for the windows
/// still listed. The changes, in the windows' order.
pub fn drawn(hosted: &[i64], windows: &[i64], sent: &mut BTreeMap<i64, bool>) -> Vec<(i64, bool)> {
    let mut out = Vec::new();
    for &id in windows {
        let on = hosted.contains(&id);
        if sent.get(&id) == Some(&on) {
            continue;
        }
        sent.insert(id, on);
        out.push((id, on));
    }
    sent.retain(|id, _| windows.contains(id));
    out
}

/// ICU's line terminators (NSRegularExpression's `.` stops at them, its `$` matches before one that ends the text).
fn terminator(c: char) -> bool {
    matches!(c, '\n' | '\u{0B}' | '\u{0C}' | '\r' | '\u{85}' | '\u{2028}' | '\u{2029}')
}

/// Whether `rest` is nothing, or one line terminator (CR LF as one): where NSRegularExpression's `$` matches.
fn ends(rest: &str) -> bool {
    let mut c = rest.chars();
    match c.next() {
        None => true,
        Some('\r') => matches!(c.as_str(), "" | "\n"),
        Some(t) if terminator(t) => c.as_str().is_empty(),
        _ => false,
    }
}

/// An address without its fragment and a last slash, as `uiNumber` compared them: NSRegularExpression's
/// `#.*$` replaced by nothing, then `/$`.
pub fn plain(u: &str) -> String {
    // (`#.*$`: a `#`, then what's up to the line's end, matched only when that end ends the text.)
    let mut out = String::with_capacity(u.len());
    let mut from = 0;
    let mut i = 0;
    while let Some(at) = u[i..].find('#').map(|a| a + i) {
        let line = u[at + 1..].find(terminator).map_or(u.len(), |e| at + 1 + e);
        if ends(&u[line..]) {
            out.push_str(&u[from..at]);
            from = line;
            break;
        }
        i = at + 1;
    }
    out.push_str(&u[from..]);
    // (`/$`: a slash at the end, or before one line terminator that ends the text.)
    let mut cut = String::with_capacity(out.len());
    let mut from = 0;
    for (at, _) in out.match_indices('/') {
        if ends(&out[at + 1..]) {
            cut.push_str(&out[from..at]);
            from = at + 1;
        }
    }
    cut.push_str(&out[from..]);
    cut
}

impl Core {
    /// A Safari copy's push (Shell.linkReceived's `.push`), its message as the copy sent it: the loading bar's
    /// (`loading`); the preview card's (card.rs: a page's click, answered at once, the copy giving up on one, the
    /// card's page as it changes, Esc and ⌘↩ in it: the session's own, never passed to a page as they come); the UI's
    /// (push.rs's table) for the Margin window it belongs in. Any other: left.
    pub(crate) fn copy_message(&self, browser: &str, profile: &str, window: Option<i64>, msg: &Object) {
        // (A private page's: its own window's alone, never what any other push here does: private_window.rs.)
        if self.private_message(browser, profile, msg) {
            return;
        }
        // (Chrome's and Edge's too: a new tab a hosted item's page opened, tab_opened.rs.)
        if json::string(msg.get("type")) == Some("hostTabOpened") {
            return self.tab_opened(browser, profile, msg);
        }
        // (Safari's: an item's tab closed, not by Margin: page_closed.rs.)
        if json::string(msg.get("type")) == Some("hostTabClosed") {
            return self.tab_closed(browser, profile, window, msg);
        }
        // (Any browser's: a page loaded in a tab Margin hosts, for Margin's history: visits.rs.)
        if json::string(msg.get("type")) == Some("visit") {
            return self.visit(browser, profile, window, msg);
        }
        // (Any browser's: a hosted item's sound, as its tab plays or is muted: hosted.ts `hostSound`.)
        if json::string(msg.get("type")) == Some("hostSound") {
            return self.item_sound(profile, msg);
        }
        // (Any browser's: a page's site icon in a window Margin hosts, hosted.ts's `hostIcon`.)
        if json::string(msg.get("type")) == Some("hostIcon") {
            return self.site_icon(profile, window, msg);
        }
        // (Any browser's: a quick window's page, a key in it, its window closed: quick.rs.)
        match json::string(msg.get("type")) {
            Some("quickPage") => return self.quick_page(profile, window, msg),
            Some("quickKey") => return self.quick_key(profile, msg),
            Some("quickClosed") => return self.quick_gone(profile, msg),
            _ => {}
        }
        // (Any browser's: what its copy has to say of the page in front in a window Margin hosts, `copy_notice`.)
        if json::string(msg.get("type")) == Some("notice") {
            return self.copy_notice(profile, window, msg);
        }
        // (Any browser's: a key the person assigned to the copy's navigation command, in a window Margin hosts.)
        if json::string(msg.get("type")) == Some("appCommand") {
            return self.app_command(profile, window, msg);
        }
        if !browsers::tabbed(browser) {
            // (Chrome's and Edge's preview card, where Margin hosts that browser: a page's click in a window Margin
            // draws, the copy giving up on one, the card's page, Esc and ⌘↩ in it (card.rs checks each window); and
            // where an item's page can go, for the toolbar's Back and Forward.)
            if self.hosts_browser(browser) {
                match json::string(msg.get("type")) {
                    Some("peekOpen") => self.peek_open(profile, window, msg),
                    Some("peekCancel") => self.peek_cancel(profile, msg),
                    Some("cardPage") => self.card_page(profile, window, msg),
                    Some("cardKey") => self.card_key(profile, window, json::string(msg.get("key")).unwrap_or("")),
                    Some("pageHistory") => self.copy_push(profile, window, msg),
                    // (What loads and what plays, as a Safari page's: a window for each page here.)
                    Some("loading") => self.copy_loading(browser, profile, window, &loading_tabs(msg)),
                    Some("media") => self.copy_media(browser, profile, window, msg),
                    _ => {}
                }
            }
            return;
        }
        let Some(kind) = json::string(msg.get("type")) else { return };
        match kind {
            "loading" => self.copy_loading(browser, profile, window, &loading_tabs(msg)),
            "media" => self.copy_media(browser, profile, window, msg),
            "gesture" => self.copy_gesture(profile, window, msg),
            "peekOpen" => self.peek_open(profile, window, msg),
            "peekCancel" => self.peek_cancel(profile, msg),
            "cardPage" => self.card_page(profile, window, msg),
            "cardKey" => self.card_key(profile, window, json::string(msg.get("key")).unwrap_or("")),
            // (Picture in picture's frames and its video's state from the page it runs in: pip.rs.)
            "pipFrame" => self.pip_frame(profile, msg),
            "pipState" => self.pip_state(profile, msg),
            k if push::forwarded(k) => self.copy_push(profile, window, msg),
            _ => {}
        }
    }

    /// A push of a copy's for its UI (only the types passed on, checked and cut: push.rs), for a window Margin hosts for
    /// that profile, any role (the person's own windows: not Margin's), to the Margin window it belongs in (`to_page`).
    /// Its tab named by the UI's number for its item (`ui_number`); one that isn't an item open in Margin is left out.
    pub(crate) fn copy_push(&self, profile: &str, window: Option<i64>, msg: &Object) {
        let Some(window) = window else { return };
        let ours = self.hosts_copy_window(profile, window);
        let Some(kind) = json::string(msg.get("type")) else { return };
        let of_page = matches!(kind, "toolbarTint" | "pageHistory");
        if !ours && !of_page {
            return;
        }
        // A late word of a page must never reassign a tab by its address (two items may show the same page).
        let page_item = if of_page {
            let Some(item) = json::string(msg.get("itemId")) else { return };
            let Some(tab) = swift_int(msg.get("tabId")) else { return };
            let Some(url) = json::string(msg.get("url")) else { return };
            if url.len() > 8192
                || !(url.starts_with("https://") || url.starts_with("http://"))
                || (kind == "toolbarTint"
                    && msg.get("color") != Some(&Value::Null)
                    && super::quiet_loader::color(msg.get("color")).is_none())
            {
                return;
            }
            self.early_words.borrow_mut().retain(|e| !e.is(item, kind));
            let known = ours
                && self.read(|s| {
                    s.open.get(item).is_some_and(|o| o.profile.as_deref() == Some(profile))
                        && s.safari_tabs.get(item) == Some(&tab)
                });
            if !known {
                self.keep_early(item, "", profile, window, tab, msg.clone());
                return;
            }
            Some(item)
        } else {
            None
        };
        let mut about: Option<String> = page_item.map(str::to_string);
        let Some(page) = push::page(msg, &mut |entry| {
            if let Some(item) = page_item {
                return Some(self.number(item));
            }
            let (item, n) = self.ui_number(profile, entry)?;
            about.get_or_insert(item);
            Some(n)
        }) else {
            return;
        };
        self.to_page(kind, about.as_deref(), page);
    }

    /// Margin's own swipe or pull in a page, as the fingers go (`gesture`, content/trackpad.ts): to the Margin window that
    /// shows that very page, alone or in a split; shown in none (left meanwhile), nothing.
    fn copy_gesture(&self, profile: &str, window: Option<i64>, msg: &Object) {
        if !window.is_some_and(|w| self.hosts_copy_window(profile, w)) {
            return;
        }
        let Some(item) = self.entry_item(profile, msg) else { return };
        let Some(w) = self.shown_now().get(&item).copied().filter(|w| self.hosting() == Some(*w)) else { return };
        if let Some(page) = push::page(msg, &mut |_| Some(self.number(&item)))
            && let Some(w) = self.ports.window(Some(w))
        {
            self.ports.push(w, &Value::Object(page).to_string());
        }
    }

    /// What plays in one window of a profile's copy now (its `media` push: background/media.ts), kept, and the mini
    /// player told again (`tell_media`). Only a window Margin hosts; in a browser with a window per item also a tab its
    /// copy names an item of, as a page's window is made anew with its browser's toolbar and speaks before Margin knows it.
    pub(crate) fn copy_media(&self, browser: &str, profile: &str, window: Option<i64>, msg: &Object) {
        let Some(window) = window else { return };
        let ours = self.hosts_copy_window(profile, window);
        let shared = browsers::tabbed(browser);
        if !ours && shared {
            // (Said before Margin found its window again under its new id: relearn.rs.)
            if let Some(early) = self.media_early.borrow_mut().get_mut(profile) {
                early.insert(window, (browser.to_string(), msg.clone()));
            }
            return self.copy_window_gone(profile, window); // (one given back: nothing of it stays)
        }
        let sources: Vec<Object> = json::array(msg.get("sources"))
            .map(|l| l.iter().filter_map(Value::as_object).take(MEDIA_READ).cloned().collect())
            .unwrap_or_default();
        let sources: Vec<Object> =
            sources.into_iter().filter(|e| ours || json::string(e.get("itemId")).is_some()).collect();
        let mut playing: Vec<String> = Vec::new();
        let mut videos: Vec<(String, Option<i64>)> = Vec::new();
        for entry in &sources {
            let Some((item, _)) = self.ui_number(profile, entry) else { continue };
            if json::flag(entry.get("playing")) != Some(true) {
                continue;
            }
            playing.push(item.clone());
            // (With sound only: Safari pauses a muted video as its tab is hidden, docs/PICTURE-IN-PICTURE.md.)
            if json::flag(entry.get("video")) == Some(true) && json::flag(entry.get("muted")) != Some(true) {
                videos.push((item, swift_int(entry.get("tabId"))));
            }
        }
        // (What plays in that window's mini player now: in use, never auto-archived: archive.rs.)
        self.playing_in(profile, window, playing);
        // (What plays a video there: picture in picture's, pip.rs: Safari's pages only so far.)
        if shared {
            self.pip_videos(profile, window, videos);
        }
        let key = (profile.to_string(), window);
        {
            let mut s = self.state.borrow_mut();
            let quiet = sources.is_empty();
            let had = if quiet { s.media.remove(&key) } else { s.media.insert(key, sources) };
            if quiet && had.is_none() {
                return; // (nothing there before either)
            }
        }
        self.tell_media();
    }

    /// The mini player's sources: every window's together, the playing ones first, the newest first, each item once, one
    /// that isn't open any more left out. (Each window's push says that window's only: told as it came, a page paused in
    /// one took the player of another's away.)
    fn tell_media(&self) {
        let kept: Vec<(String, Object)> =
            self.read(|s| s.media.iter().flat_map(|((p, _), l)| l.iter().map(|e| (p.clone(), e.clone()))).collect());
        let mut all: Vec<(String, Object)> =
            kept.into_iter().filter_map(|(p, e)| Some((self.entry_item(&p, &e)?, e))).collect();
        let playing = |e: &Object| json::flag(e.get("playing")) == Some(true);
        let at = |e: &Object| json::num(e.get("updatedAt")).unwrap_or(0.0);
        all.sort_by(|(_, a), (_, b)| playing(b).cmp(&playing(a)).then(at(b).total_cmp(&at(a))));
        let mut seen: BTreeSet<String> = BTreeSet::new();
        all.retain(|(item, _)| seen.insert(item.clone()));
        let about = all.first().map(|(item, _)| item.clone());
        let mut items = all.iter().map(|(item, _)| self.number(item)).collect::<Vec<_>>().into_iter();
        let sources: Vec<Value> = all.into_iter().map(|(_, e)| Value::Object(e)).collect();
        let msg = object(json!({ "type": "media", "sources": sources }));
        // (Asked once for each source, in their order.)
        let Some(page) = push::page(&msg, &mut |_| items.next()) else { return };
        self.to_page("media", about.as_deref(), page);
    }

    /// A copy's window gone (its page closed, its browser quit): what was loading and playing in it.
    pub(crate) fn copy_window_gone(&self, profile: &str, window: i64) {
        let key = (profile.to_string(), window);
        self.state.borrow_mut().copy_loading.remove(&key);
        let played = self.state.borrow_mut().media.remove(&key).is_some();
        if played {
            self.playing_in(profile, window, Vec::new());
            self.tell_media();
        }
    }

    /// A push given to the Margin window it belongs in (DECISIONS.md, the mini player): the one showing the space of the
    /// item it's about (`about`), the hosting one or the one in front first among several; none showing it: the hosting
    /// window, else the one in front. A standing push (`media`) is taken back from the window that had it when another
    /// gets it (its empty one).
    fn to_page(&self, kind: &str, about: Option<&str>, page: Object) {
        let ids = self.ports.window_ids();
        let showing: Vec<i64> = match about.and_then(|i| self.space_of_item(i)) {
            Some(space) => {
                ids.into_iter().filter(|w| self.space_of_window(*w).as_deref() == Some(space.as_str())).collect()
            }
            None => Vec::new(),
        };
        // (No private window among them: nothing here is about a page of one's.)
        let normal = |w: &i64| !self.is_private_window(*w);
        let front = self.normal_window(None);
        let hosting = self.read(|s| s.hosting_window).filter(normal);
        let pick = showing
            .iter()
            .find(|w| Some(**w) == hosting)
            .or_else(|| showing.iter().find(|w| Some(**w) == front))
            .copied()
            .or_else(|| showing.iter().min().copied())
            .or(hosting)
            .or(front);
        let Some(pick) = pick else { return };
        let Some(target) = self.ports.window(Some(pick)) else { return };
        let empty = page.values().filter_map(Value::as_array).all(Vec::is_empty);
        let text = Value::Object(page).to_string();
        if push::STANDING.contains(&kind) {
            let had = self.read(|s| s.standing_to.get(kind).copied());
            if let Some(had) = had
                && had != pick
                && let Some(empty) = push::empty(kind)
                && let Some(w) = self.ports.window(Some(had))
            {
                self.ports.push(w, &Value::Object(empty).to_string());
            }
            let mut s = self.state.borrow_mut();
            if empty {
                s.standing_to.remove(kind);
            } else {
                s.standing_to.insert(kind.to_string(), pick);
            }
        }
        self.ports.push(target, &text);
    }

    /// A copy's word about a page of Margin's in front (`notice { kind, tabId }`, background/notices.ts): that Margin in it
    /// doesn't answer any more, or is an older copy's. Told to the Margin window showing that item, by the UI's number for
    /// it; its button comes back as `noticeAction` (`notice_action`). Any other kind is the browser's own windows'.
    fn copy_notice(&self, profile: &str, window: Option<i64>, msg: &Object) {
        let ours = self.read(|s| {
            s.safari_windows.iter().any(|((p, _), id)| p == profile && Some(*id) == window)
                || s.item_windows.values().any(|(p, id)| p == profile && Some(*id) == window)
        });
        let Some(kind) = json::string(msg.get("kind")).filter(|k| COPY_NOTICES.contains(k)) else { return };
        let Some((item, number)) = ours.then(|| self.ui_number(profile, msg)).flatten() else { return };
        let its = self.read(|s| s.shown.iter().find(|(_, i)| **i == item).map(|(w, _)| *w));
        let Some(w) = its.and_then(|w| self.ports.window(Some(w))) else { return };
        self.note(format!("Margin's window {w}: {item}: {kind}, said by its copy"));
        let note = json!({ "type": "notice", "kind": kind, "tabId": number });
        self.ports.push(w, &json!({ "type": "push", "msg": note }).to_string());
    }

    /// A button of such a notice, chosen: told to the copy of the page it's about, by that copy's own tab.
    pub(crate) fn notice_action(&self, payload: &Object) {
        // (`tabId`: its item by now, `ui_request`.)
        let Some(item) = json::string(payload.get("tabId")) else { return };
        let Some(p) = self.open_item(item).and_then(|o| o.profile) else { return };
        let Some(tab) = self.read(|s| s.safari_tabs.get(item).copied()) else { return };
        let text = |k: &str| json::string(payload.get(k)).unwrap_or("").to_string();
        let ask = object(json!({ "notice": text("notice"), "action": text("action"), "tabId": tab }));
        let Some(c) = self.rc() else { return };
        self.exec.spawn(async move { c.tell(&p, "noticeAction", ask).await });
    }

    fn keep_early(&self, item: &str, browser: &str, profile: &str, window: i64, tab: i64, msg: Object) {
        let mut early = self.early_words.borrow_mut();
        if early.len() >= EARLY_WORDS {
            early.remove(0);
        }
        early.push(EarlyWord { item: item.into(), browser: browser.into(), profile: profile.into(), window, tab, msg });
    }

    /// A Safari page loaded, or its title, before its item is open (its show not answered yet: the first page after a start,
    /// 2026-12-27): said once its tab is known. A title that follows its load keeps it one.
    pub(super) fn early_visit(&self, browser: &str, profile: &str, window: Option<i64>, msg: &Object) {
        let (Some(item), Some(tab), Some(window)) =
            (json::string(msg.get("itemId")), swift_int(msg.get("tabId")), window)
        else {
            return;
        };
        let of_profile = matches!(self.target_of(item), Some(Target::Web { browser: b, profile: p }) if b == browser && p.as_deref().is_none_or(|p| p == profile));
        if !of_profile || self.open_item(item).is_some() || msg.contains_key("activity") {
            return;
        }
        let mut msg = msg.clone();
        let mut early = self.early_words.borrow_mut();
        let same = |e: &EarlyWord| {
            e.tab == tab && e.msg.get("url") == msg.get("url") && e.msg.get("load") == Some(&json!(true))
        };
        if early.iter().any(|e| e.is(item, "visit") && same(e)) {
            msg.insert("load".into(), json!(true));
        }
        early.retain(|e| !e.is(item, "visit"));
        drop(early);
        self.keep_early(item, browser, profile, window, tab, msg);
    }

    /// An item's tab as its copy answered it (every one kept is kept here), and what its page said before that: a page
    /// speaks as it starts, often before its show's answer has had its turn, or before its window is found again after
    /// its copy's background started again. Another tab's words are dropped.
    pub(crate) fn tab_known(&self, item: &str, tab: i64) {
        self.edit(Field::SafariTabs, |s| s.safari_tabs.insert(item.to_string(), tab));
        let said: Vec<EarlyWord> = {
            let mut early = self.early_words.borrow_mut();
            if early.iter().all(|e| e.item != item) {
                return;
            }
            let (its, rest) = early.drain(..).partition(|e| e.item == item);
            *early = rest;
            its
        };
        for e in said.into_iter().filter(|e| e.tab == tab) {
            if e.is(item, "visit") {
                self.visit(&e.browser, &e.profile, Some(e.window), &e.msg);
            } else {
                self.copy_push(&e.profile, Some(e.window), &e.msg);
            }
        }
    }

    /// The item a copy's tab shows: the item the copy names (its tag: background/hosted.ts), else the item whose tab it is
    /// (hostShow's answer), else the open item of that profile at its address (a copy started again knows no tags until
    /// the next hostShow, and Safari's tab ids change as it restarts). None: not one of Margin's items open in that
    /// profile. (Several items with that tab: the first by id, where Swift took its dictionary's first.)
    fn entry_item(&self, profile: &str, entry: &Object) -> Option<String> {
        let tab = swift_int(entry.get("tabId"));
        let of_profile =
            |item: &str| self.read(|s| s.open.get(item).is_some_and(|o| o.profile.as_deref() == Some(profile)));
        let mut item = json::string(entry.get("itemId")).filter(|i| of_profile(i)).map(str::to_string);
        if item.is_none()
            && let Some(tab) = tab
        {
            let tabs: Vec<String> =
                self.read(|s| s.safari_tabs.iter().filter(|(_, t)| **t == tab).map(|(i, _)| i.clone()).collect());
            item = tabs.into_iter().find(|i| of_profile(i));
        }
        if item.is_none()
            && let Some(url) = json::string(entry.get("url")).filter(|u| !u.is_empty())
        {
            let want = plain(url);
            let open: Vec<String> = self.read(|s| s.open.keys().cloned().collect());
            item =
                open.into_iter().find(|i| of_profile(i) && self.item_url(i).map(|u| plain(&u)) == Some(want.clone()));
        }
        item
    }

    /// That item and the UI's number for it, the tab kept as that item's (`hostMedia` names it).
    fn ui_number(&self, profile: &str, entry: &Object) -> Option<(String, i64)> {
        let item = self.entry_item(profile, entry)?;
        if let Some(tab) = swift_int(entry.get("tabId")) {
            self.tab_known(&item, tab);
        }
        let n = self.number(&item);
        Some((item, n))
    }

    /// A page's site icon as its copy fetched it (`hostIcon { origin, data, href }`, background/site-icons.ts: a page in a
    /// window Margin hosts; any browser): only from a window Margin hosts for that copy's profile (a role's, an item's
    /// own), into the library's `siteIcons` by its rules (the library object's `siteIconSeen`). (Until 2026-12-02 the
    /// copy kept it in its own state, `favicons`, which the Mac merged from its set; a copy no longer keeps any.)
    pub(crate) fn site_icon(&self, profile: &str, window: Option<i64>, msg: &Object) {
        let (Some(origin), Some(data)) = (json::string(msg.get("origin")), json::string(msg.get("data"))) else {
            return;
        };
        if !window.is_some_and(|w| self.hosts_copy_window(profile, w)) {
            return;
        }
        let href = json::string(msg.get("href")).unwrap_or("");
        self.perform(SITE_ICON, object(json!({ "origin": origin, "data": data, "href": href })));
    }

    /// Whether a copy's window is one Margin hosts for its profile: a role's (`safari_windows`, any browser's profile
    /// window) or an item's own (`item_windows`).
    pub(crate) fn hosts_copy_window(&self, profile: &str, window: i64) -> bool {
        self.read(|s| {
            s.safari_windows.iter().any(|((p, _), id)| p == profile && *id == window)
                || s.item_windows.values().any(|(p, id)| p == profile && *id == window)
        })
    }

    /// A navigation command of the copy's (`appCommand { name }`, background.ts: a key the person assigned at
    /// chrome://extensions/shortcuts, next/previous tab or space) in a window Margin hosts for its profile: what Margin's
    /// own key does ([`Self::run_key`]: its page told, a tab key's picks a cycle's), so the library's order rules, never the
    /// copy's own tabs (the TS copy's retirement, step d). Anything else (the person's own window, a name that isn't a
    /// key of Margin's, one the shell runs itself as New Window, the start screen up): nothing.
    pub(crate) fn app_command(&self, profile: &str, window: Option<i64>, msg: &Object) {
        let Some(name) = json::string(msg.get("name")) else { return };
        if !window.is_some_and(|w| self.hosts_copy_window(profile, w)) {
            return;
        }
        let ran = self.run_key(name, false);
        if let (Some(w), Some(push)) = (swift_int(ran.get("window")), json::string(ran.get("push"))) {
            self.ports.push(w, push);
        }
    }

    /// A hosted item's sound as its copy says it (`hostSound { itemId, audible, muted }`, hosted.ts: its tab's own, at a
    /// show and on each change; any browser): whether it plays sound and is muted, for an item open in Margin in that
    /// copy's profile; quiet and not muted, nothing kept of it. The windows draw again when that changed. (Until
    /// 2026-12-02 read from a Safari copy's own state, its `openTabs`, which a copy no longer keeps.)
    pub(crate) fn item_sound(&self, profile: &str, msg: &Object) {
        let Some(item) = json::string(msg.get("itemId")) else { return };
        if !self.read(|s| s.open.get(item).is_some_and(|o| o.profile.as_deref() == Some(profile))) {
            return;
        }
        let now = (json::flag(msg.get("audible")) == Some(true), json::flag(msg.get("muted")) == Some(true));
        let now = (now.0 || now.1).then_some(now);
        if self.read(|s| s.safari_audio.get(item).copied()) == now {
            return;
        }
        self.edit(Field::SafariAudio, |s| match now {
            Some(n) => s.safari_audio.insert(item.to_string(), n),
            None => s.safari_audio.remove(item),
        });
        self.ports.changed();
    }

    /// The windows Margin draws of a copy's (`drawn`'s `hosted`): a Safari copy's every role's hosted window for its
    /// profile; a Chrome or Edge copy's (Windows) its profile's window and its items' own windows (`item_windows`), its
    /// profile that browser's; none of another browser's. Sorted.
    pub(crate) fn drawn_windows(&self, browser: &str, profile: &str) -> Vec<i64> {
        if !browsers::tabbed(browser) && self.browser_of(profile) != browser {
            return Vec::new();
        }
        let mut out: Vec<i64> = self.read(|s| {
            let roles = s.safari_windows.iter().filter(|((p, _), _)| p == profile).map(|(_, id)| *id);
            let items = s.item_windows.values().filter(|(p, _)| p == profile).map(|(_, id)| *id);
            roles.chain(items).collect()
        });
        out.sort_unstable();
        out.dedup();
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn an_address_plain() {
        for (u, want) in [
            ("https://a.example/", "https://a.example"),
            ("https://a.example/#t=3", "https://a.example"),
            ("https://a.example/x#a#b", "https://a.example/x"),
            ("https://a.example//", "https://a.example/"),
            ("https://a.example/\n", "https://a.example\n"),
            ("https://a.example/#x\n", "https://a.example\n"),
            ("https://a.example/#x\r\n", "https://a.example\r\n"),
            ("a#b\nc#d", "a#b\nc"),
            ("a#b\n\n", "a#b\n\n"),
            ("a/\n\n", "a/\n\n"),
            ("a/\u{2029}", "a\u{2029}"),
            ("#", ""),
            ("/", ""),
            ("", ""),
        ] {
            assert_eq!(plain(u), want, "{u:?}");
        }
    }

    #[test]
    fn drawn_only_on_change_for_the_windows_listed() {
        let mut sent = BTreeMap::new();
        assert_eq!(drawn(&[90], &[90, 91, 91], &mut sent), [(90, true), (91, false)]);
        assert!(drawn(&[90], &[90, 91], &mut sent).is_empty());
        assert_eq!(drawn(&[], &[90], &mut sent), [(90, false)]);
        assert_eq!(sent.len(), 1, "a window no longer listed forgotten");
        assert_eq!(drawn(&[91], &[91], &mut sent), [(91, true)], "told again once it's back");
    }
}
