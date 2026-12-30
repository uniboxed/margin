//! What the UI asks of the session and what it draws (docs/CORE-REFACTOR.md step 3, part 10; HostedSession.swift
//! `LibraryWindowSource.perform`, `searchUrl`, `live`): a request's route (its tab numbers mapped back to items, the
//! settings' own, the pasteboard's, the session's flows, the library's edits), a search's address, and which open
//! items the UI draws as tabs with what numbers (`live_plan`: the Mac shapes them into the library's snapshot until
//! step 4).

use std::collections::BTreeSet;

use serde_json::{Value, json};

use super::unicode::{COMPOSED_EXTEND, GRAPHEME_EXTEND, contains_characters, has};
use super::{Core, suggest, swift_int};
use crate::json::{self, Object};
use crate::library::{actions::undo, changes};

/// Safari's default engine, Google's.
pub const GOOGLE: &str = "https://www.google.com/search?client=safari&rls=en&q=%s&ie=UTF-8&oe=UTF-8";

/// Whether `text` starts with `prefix` (ASCII) as Swift's `hasPrefix` sees it: as whole characters.
fn has_prefix_characters(text: &str, prefix: &str) -> bool {
    text.starts_with(prefix) && !text[prefix.len()..].chars().next().is_some_and(|c| has(GRAPHEME_EXTEND, c))
}

/// `text` with every `needle` (ASCII) replaced as NSString's `replacingOccurrences(of:with:)` does it: left to right,
/// not where the scalar after it makes one composed sequence with its last.
fn replace_composed(text: &str, needle: &str, with: &str) -> String {
    let mut out = String::with_capacity(text.len() + with.len());
    let mut from = 0;
    for (at, _) in text.match_indices(needle) {
        if text[at + needle.len()..].chars().next().is_some_and(|c| has(COMPOSED_EXTEND, c)) {
            continue;
        }
        out.push_str(&text[from..at]);
        out.push_str(with);
        from = at + needle.len();
    }
    out.push_str(&text[from..]);
    out
}

/// A query percent-encoded as Foundation's `addingPercentEncoding(withAllowedCharacters:)` did with
/// `CharacterSet.alphanumerics` and `-_.!~*'()`: that method ignores whatever of the set isn't ASCII, so ASCII's
/// letters and digits and those marks stay, everything else is its UTF-8 bytes as `%XX` (encodeURIComponent's set).
pub(crate) fn encode(query: &str) -> String {
    const HEX: &[u8; 16] = b"0123456789ABCDEF";
    let mut out = String::with_capacity(query.len());
    for &b in query.as_bytes() {
        if b.is_ascii_alphanumeric() || b"-_.!~*'()".contains(&b) {
            out.push(b as char);
        } else {
            out.push('%');
            out.push(HEX[(b >> 4) as usize] as char);
            out.push(HEX[(b & 15) as usize] as char);
        }
    }
    out
}

/// A search's address: an engine's (`template`: an https address with `%s` in it: suggest.rs ENGINES's, the engine
/// macOS names), else Google's, as Safari's default; every `%s`
/// is the query, encoded.
pub fn search_url(query: &str, template: Option<&str>) -> String {
    let template =
        template.filter(|t| contains_characters(t, "%s") && has_prefix_characters(t, "https://")).unwrap_or(GOOGLE);
    replace_composed(template, "%s", &encode(query))
}

/// A suggestions request for the shell to send (suggest.rs `Fetch`).
fn fetch_json(f: &suggest::Fetch) -> Value {
    json!({ "seq": f.seq, "window": f.window, "url": f.url, "largest": suggest::LARGEST })
}

/// The requests the UI makes that need nothing here (its scroll, the copy's own waking).
pub const QUIET: &[&str] = &["sidebarScroll", "setSidebarScroll", "wakeSleeping", "windowState", "cancelNewTab"];

/// The first `n` characters of a text as Swift's `prefix(_:)` counts them (whole characters: a scalar that extends the
/// one before it stays with it).
fn prefix_characters(text: &str, n: usize) -> String {
    let mut count = 0;
    for (at, c) in text.char_indices() {
        if at > 0 && (has(GRAPHEME_EXTEND, c) || c == '\u{200D}') {
            continue;
        }
        if count == n {
            return text[..at].to_string();
        }
        count += 1;
    }
    text.to_string()
}

/// An app's bundle id as the catalog takes one (AppCatalog.swift `isBundleId`): 1 to 255 bytes, ASCII letters,
/// digits, `.`, `-` and `_`, a letter or digit first.
pub fn is_bundle_id(id: &str) -> bool {
    (1..=255).contains(&id.len())
        && id.as_bytes()[0].is_ascii_alphanumeric()
        && id.bytes().all(|b| b.is_ascii_alphanumeric() || matches!(b, b'.' | b'-' | b'_'))
}

/// Foundation's `CharacterSet.whitespacesAndNewlines`: the tab, Unicode's space separators and U+200B (its
/// `.whitespaces`, choice.rs's), and the line ends (U+000A–U+000D, U+0085, U+2028, U+2029).
fn white(c: char) -> bool {
    matches!(
        c,
        '\t' | '\n'
            | '\u{0B}'
            | '\u{0C}'
            | '\r'
            | '\u{85}'
            | '\u{2028}'
            | '\u{2029}'
            | ' '
            | '\u{a0}'
            | '\u{1680}'
            | '\u{2000}'..='\u{200b}' | '\u{202f}' | '\u{205f}' | '\u{3000}'
    )
}

/// A typed query as the Swift trimmed it (`trimmingCharacters(in: .whitespacesAndNewlines)`, scalar by scalar).
pub fn trimmed(q: &str) -> &str {
    q.trim_matches(white)
}

/// One open item as the UI draws it (`live`'s tab): its item, the UI's number, its place among them, whether it's
/// the one in front, visible beside it (a split's pane, the card), playing, muted.
#[derive(Clone, Debug, PartialEq, Eq, serde::Serialize, serde::Deserialize)]
pub struct LiveRow {
    pub item: String,
    pub number: i64,
    pub index: i64,
    pub active: bool,
    pub visible: bool,
    pub audible: bool,
    pub muted: bool,
}

impl Core {
    /// A request the UI makes (`LibraryWindowSource.perform`): its route, as the reply (`{ route, … }`): `answer`
    /// (`value`, the request's answer), `none` (nothing to answer), `perform` (`action`, `payload`: a library edit,
    /// answered as the library answers), `settings` (`kind`, `payload`: the profile source's), with `pasteboard` (a
    /// text to put there) beside an answer. The session's flows it asks for run here (openApp at once, the history's
    /// in the queue, the start screen's, the launcher's, the preview card's); the settings a search and `addFavorite`
    /// read through the `settings` port.
    pub(crate) fn ui_request(&self, kind: &str, mut payload: Object) -> Value {
        payload.remove("hint");
        let window = swift_int(payload.get("windowId"));
        // (A private Margin window's page: its own list, answered whole there: private_window.rs.)
        if let Some(w) = window.filter(|w| self.is_private_window(*w)) {
            return self.private_ui(w, kind, &payload);
        }
        // (An open item's row: the UI's number for it, the item's id here.)
        for key in ["tabId", "nextTo"] {
            if let Some(item) = swift_int(payload.get(key)).and_then(|n| self.item_of_tab(n)) {
                payload.insert(key.into(), item.into());
            }
        }
        let ok = || json!({ "route": "answer", "value": { "ok": true, "result": true } });
        let none = || json!({ "route": "none" });
        // (An edit the person asked for, marked as theirs with its window: it can be undone, library/actions/undo.rs. What
        // the session does by itself never is. `words`, `group`: the page's own, for one of its own that spans requests.)
        let said = payload.remove("undo");
        let mark = |action: &str| -> Option<Value> {
            let word = |k: &str| said.as_ref().and_then(|u| json::string(u.get(k))).filter(|w| !w.is_empty());
            let words = word("words");
            if words.is_none() && !undo::TAKEN.contains(&action) {
                return None;
            }
            let mut out = json!({ "window": window });
            for (key, value) in [("words", words), ("group", word("group"))] {
                if let Some(value) = value {
                    out[key] = value.into();
                }
            }
            if said.as_ref().is_some_and(|u| u["quiet"] == true) {
                out["words"] = "".into();
            }
            Some(out)
        };
        let perform = |action: &str, mut p: Object| {
            if let Some(mark) = mark(action) {
                p.insert("undo".into(), mark);
            }
            json!({ "route": "perform", "action": action, "payload": p })
        };
        // The host, never a saved step, identifies what is in front. Private rows live outside the library.
        if matches!(kind, "addOn.run" | "addOn.next" | "ask.send")
            && let Some(w) = window
        {
            if self.private_front(w).is_some() {
                payload.insert("private".into(), true.into());
            }
            if kind != "ask.send" {
                let live = self.live_plan(window, &mut |_| true).map(|(_, rows)| rows).unwrap_or_default();
                payload.insert("live".into(), json!(live));
            }
        }
        match kind {
            "where.opens" => {
                let result = payload
                    .get("url")
                    .and_then(Value::as_str)
                    .and_then(|url| self.where_opens(url, window, payload.get("space").and_then(Value::as_str)));
                return json!({ "route": "answer", "value": { "ok": true, "result": result } });
            }
            "updateSettings" | "updateThemeSettings" => {
                return json!({ "route": "settings", "kind": kind, "payload": payload });
            }
            name if super::bring::NAMES.contains(&name) => {
                return json!({ "route": "bring", "name": name, "payload": payload, "window": window });
            }
            // The themes a person imports or links (docs/THEME-STORE.md §1; the shell's ShellThemes.swift: its pickers,
            // a linked folder followed) and the theme store's (§3, §4: its list, a theme tried, reported or shared; one saved
            // as a file): the shell's, for the window that asked. Never the library's.
            "theme.import" | "theme.link" | "theme.save" | "theme.remove" | "theme.unlink" | "theme.store.open"
            | "theme.store.try" | "theme.store.report" | "theme.share" | "theme.export" => {
                return json!({ "route": "theme", "name": kind, "payload": payload, "window": window });
            }
            // Settings › Brief (docs/BRIEF.md §5): the Brief's AI chosen, a model, port or key asked for in the app's own
            // prompt (a key never comes from a page), one removed, a tier tested: the shell's, for the window that asked.
            "brief.activity" | "brief.page" | "brief.open" | "brief.morning" | "brief.calendar" | "brief.digest"
            | "brief.source" | "brief.preview" | "brief.ai.open" | "brief.ai.set" | "brief.ai.ask"
            | "brief.ai.forget" | "brief.ai.test" => {
                return json!({ "route": "brief", "name": kind, "payload": payload, "window": window });
            }
            // Ask and the AIs (chat/mod.rs), and a theme's list of changes (library/changes.rs): their own modules say
            // where each goes, on every OS the same.
            name if crate::chat::NAMES.contains(&name) => {
                // A private window's loader and card count too, even before its browser opens.
                if window.is_some_and(|w| self.private_front(w).is_some()) {
                    return json!({ "route": "answer", "value": { "ok": false, "code": "refused", "error": "Ask isn’t available in a private window." } });
                }
                return crate::chat::asked(name, &payload, window);
            }
            name if changes::NAMES.contains(&name) => return changes::asked(name, &payload, window),
            "copyUrl" => {
                let mut out = ok();
                if let Some(url) = json::string(payload.get("url")).filter(|u| !u.is_empty()) {
                    out["pasteboard"] = url.into();
                }
                return out;
            }
            "app.open" => {
                let Some(id) = json::string(payload.get("bundleId")).filter(|b| is_bundle_id(b)) else {
                    return json!({ "route": "answer", "value": { "ok": false, "error": "not a bundle id" } });
                };
                let args = json!({ "bundle": id, "window": window }).as_object().cloned().unwrap_or_default();
                self.call_flow(None, "openApp", args);
                return none();
            }
            "search" => {
                let query = trimmed(json::string(payload.get("query")).unwrap_or("")).to_string();
                if query.is_empty() {
                    return none();
                }
                let url = self.search_address(&query);
                let mut p = json!({ "windowId": window, "url": url, "title": query });
                // (The command bar's ⌘⏎ and ⌥⏎, Arc's: the search behind, or in a split: the library's `newTab`.)
                for flag in ["background", "split"] {
                    if json::flag(payload.get(flag)) == Some(true) {
                        p[flag] = true.into();
                    }
                }
                return perform("newTab", p.as_object().cloned().unwrap_or_default());
            }
            // (The page's address edited, ⌘L: to an address, or a search's, in the page's own tab.)
            "navigateTab" => {
                let query = payload.remove("query");
                let query = trimmed(json::string(query.as_ref()).unwrap_or(""));
                if !query.is_empty() {
                    payload.insert("url".into(), self.search_address(query).into());
                    payload.insert("title".into(), query.into());
                }
            }
            // What's typed in the palette (each change): the engine's suggestions for it (suggest.rs), known at once
            // in the answer, else asked of the engine by the shell (`fetch`) and pushed to the page when it answers.
            "search.suggest" => {
                let typed = json::string(payload.get("query")).unwrap_or("");
                let on = self.ports.settings().get("searchSuggestions").and_then(Value::as_bool) != Some(false);
                let Some(window) = window else { return none() };
                self.engine_in_use();
                let ask = self.suggest.borrow_mut().ask(window, typed, on);
                let mut result = json!({ "engine": self.engine_json(), "on": on });
                // Independent of history and online suggestions. Only the local
                // answer carries a homepage, never the engine's later push.
                if let Some(host) = super::websites::homepage(trimmed(typed)) {
                    result["website"] = host.into();
                }
                let mut out = json!({ "route": "suggest" });
                match ask {
                    suggest::Ask::Clear => result["items"] = json!([]),
                    suggest::Ask::Known(query, items) => {
                        result["query"] = query.into();
                        result["items"] = items.into();
                    }
                    suggest::Ask::Fetch(f) => out["fetch"] = fetch_json(&f),
                    suggest::Ask::Held => {}
                }
                out["value"] = json!({ "ok": true, "result": result });
                return out;
            }
            // The command bar's New Window (library/commands.rs `new-window`): a Margin window of its own, as ⌘N makes it
            // (app_keys.rs `{ newWindow }`): the platform's (the Mac's MarginWindows.open; Windows has one yet).
            "newWindow" => {
                return json!({ "route": "newWindow", "window": window });
            }
            // A row picked in the command bar, and Settings' "Clear what the command bar learned": the library
            // object's (library/learned.rs, beside its files, never in its set), through the edits' path.
            "palettePicked" | "paletteForget" => {}
            // The person's last change undone (library/actions/undo.rs): the library object's too.
            "undo" => {}
            // Margin's history (library/history.rs): the command bar's search of it, a row's ✕, Settings' Clear
            // History…: the library object's, through the edits' path. A visit is the session's only (visits.rs,
            // from a copy's push under its rules): never a page's.
            // ("Keep history" off: no rows at all, `off` said so the page drops the ones it kept; the store stays
            // until it's cleared.)
            "history.search" | "history.activity"
                if self.ports.settings().get("keepHistory").and_then(Value::as_bool) == Some(false) =>
            {
                let query = json::string(payload.get("query")).unwrap_or("");
                return json!({ "route": "answer", "value": { "ok": true, "result": { "query": query, "rows": [], "off": true } } });
            }
            "history.search" | "history.activity" | "historyDelete" | "historyClear" => {}
            // (A site icon, as a visit, is the session's only: from a copy's push, route.rs `site_icon`.)
            "historyVisit" | "siteIconSeen" | "copySetImport" | "copyBrowserIs" => {
                return json!({ "route": "answer", "value": { "ok": false, "error": "not the page's" } });
            }
            "goBack" | "goForward" | "reload" | "stop" => {
                self.navigate(kind, window);
                return none();
            }
            "startup.retry" => {
                self.startup_retry();
                return none();
            }
            // (The minimized card's click: its app's window brought back, its item shown again: minimized.rs.)
            "minimized.restore" => {
                if let Some(w) = self.ports.window(window) {
                    self.restore_minimized(w);
                }
                return none();
            }
            // (The outside card's Open in Margin: its item shown again, its app's window taken in: outside.rs.)
            "outside.take" => {
                if let Some(w) = self.ports.window(window) {
                    self.take_outside(w);
                }
                return none();
            }
            // (A browser of the person's asked to quit as they chose, and gone, said by the platform: outside.rs.)
            "outside.quitting" => {
                self.outside_stage(
                    json::string(payload.get("browser")).unwrap_or(""),
                    json::string(payload.get("why")),
                );
                return none();
            }
            "outside.gone" => {
                self.outside_gone(json::string(payload.get("browser")).unwrap_or(""));
                return none();
            }
            // (The card of an item that couldn't be shown: asked for again by its button, or by the platform once what was
            // in the way, `why`, is put right: failed.rs.)
            "failed.retry" => {
                if let Some(w) = self.ports.window(window) {
                    self.retry_failed(w);
                }
                return none();
            }
            "failed.over" => {
                self.failed_over(json::string(payload.get("why")).unwrap_or(""), json::string(payload.get("browser")));
                return none();
            }
            // (A button of a notice a copy said about a page: route.rs `copy_notice`.)
            "noticeAction" => {
                self.notice_action(&payload);
                return none();
            }
            // (The link-routed notice's Open Here Instead: links.rs.)
            "linkHere" => {
                self.link_here();
                return ok();
            }
            "startup.skip" => {
                self.startup_skip();
                return none();
            }
            "openLauncher" => {
                let settings = json::flag(payload.get("settings")) == Some(true);
                let args = json!({ "window": window, "settings": settings }).as_object().cloned().unwrap_or_default();
                self.call_flow(None, "openLauncher", args);
                return none();
            }
            "addFavorite" | "clearToday" => {
                // (Which favorites it joins: the person's setting, whatever the page sent; the library takes the
                // scope from it and the window's space (library.ts addFavorite), never a scope a page names. Clear: the
                // ones the sidebar shows, whose pages it leaves.)
                let settings = self.ports.settings();
                let scope = if settings.get("favoritesScope").and_then(Value::as_str) == Some("profile") {
                    "profile"
                } else {
                    "global"
                };
                payload.insert("favoritesScope".into(), scope.into());
                payload.remove("scope");
            }
            // (The preview card and Quick Tab, ui/behaviors/card.ts: card.rs's.)
            "peek.close" => {
                self.close_card(window, "its close", false);
                return ok();
            }
            "peek.split" => {
                let opened = self.split_card(window);
                return json!({ "route": "answer", "value": { "ok": true, "result": opened } });
            }
            "peek.expand" => {
                self.expand_card(window, json::string(payload.get("spaceId")));
                return ok();
            }
            "peek.grown" => {
                self.card_grown(window);
                return ok();
            }
            "peek.back" | "peek.forward" | "peek.reload" => {
                self.card_navigate(window, &kind["peek.".len()..]);
                return ok();
            }
            "peek.littleArc" => {
                self.little_arc_opened(window, json::string(payload.get("spaceId")));
                return ok();
            }
            "peek.go" => {
                // (An address as it was typed, or a search: its address from the engine Safari searches with.)
                let query = trimmed(json::string(payload.get("query")).unwrap_or("")).to_string();
                let typed = json::string(payload.get("url")).filter(|u| self.web_address(u)).map(str::to_string);
                let url = typed
                    .or_else(|| (!query.is_empty()).then(|| self.search_address(&prefix_characters(&query, 1000))));
                let Some(url) = url else {
                    self.little_arc_refused(window);
                    return json!({ "route": "answer", "value": { "ok": false, "error": "no address" } });
                };
                self.little_arc_go(window, &url, json::string(payload.get("spaceId")));
                return ok();
            }
            // (Picture in picture, app/shared/ui/pip.ts: the person's buttons on it, and its word to open one: pip.rs.)
            k if k.starts_with("pip.") => {
                let ok = self.pip_press(window, k, &payload);
                return json!({ "route": "answer", "value": { "ok": ok, "result": ok } });
            }
            // (A browser's private window, an item of Margin's in memory only: private.rs.)
            k if k.starts_with("private.") => {
                return self.private_press(window, k, &payload).unwrap_or_else(
                    || json!({ "route": "answer", "value": { "ok": false, "error": "no private window" } }),
                );
            }
            // (A quick window's bar, Margin's own over its Safari window: quick.rs `quick_press`; one that's gone: nothing.)
            k if k.starts_with("quick.") => {
                return self.quick_press(k, &payload).unwrap_or_else(
                    || json!({ "route": "answer", "value": { "ok": false, "error": "no such quick window" } }),
                );
            }
            "closeTab" if !payload.contains_key("tabId") && !payload.contains_key("selection") => {
                // (⌘W: the card in that window (or Quick Tab's field), never the item under it; else the item shown.)
                if self.close_card_for_key(window) {
                    return ok();
                }
                // (One on its way, or whose card the window draws, already has the highlighted row: never the page before it,
                // out of sight behind it. With nothing shown yet ⌘W did nothing while a first page loaded, 2026-12-29.)
                let Some(w) = window else { return none() };
                let Some(item) = self.front_in(w) else { return none() };
                if self.private(&item).is_some() {
                    self.close_private(&item);
                    return ok();
                }
                // (A split shown is one row of the tab list: ⌘W closes the whole of it, Tirth 2026-12-06.)
                let split = if self.shown_in(w).as_ref() == Some(&item) {
                    self.layout_of(w).is_some_and(|l| l.split.is_some())
                } else {
                    self.split_of_item(&item).is_some()
                };
                if split {
                    payload.insert("split".into(), true.into());
                }
                payload.insert("tabId".into(), item.into());
            }
            k if QUIET.contains(&k) => {
                return json!({ "route": "answer", "value": { "ok": true, "result": null } });
            }
            _ => {}
        }
        perform(kind, payload)
    }

    /// The engine searches go to: the one Settings names (`searchWith`), else the one macOS's record does (suggest.rs).
    fn engine_in_use(&self) -> Option<&'static suggest::Engine> {
        let settings = self.ports.settings();
        let chosen = settings.get("searchWith").and_then(Value::as_str).and_then(suggest::engine_named);
        let mut suggest = self.suggest.borrow_mut();
        suggest.choose(chosen);
        suggest.engine()
    }

    /// A search's address: that engine's, else Google's, as Safari's default (`search_url`). Never guessed.
    pub(crate) fn search_address(&self, query: &str) -> String {
        search_url(query, self.engine_in_use().map(|e| e.search))
    }

    /// The palette's engine as the page takes it (`{ id, name }`; null: none known).
    pub(super) fn engine_json(&self) -> Value {
        self.engine_in_use().map_or(Value::Null, |e| json!({ "id": e.id, "name": e.name }))
    }

    /// macOS's web search record read (`Input::SearchEngine`): the engine it names, logged when it changes.
    pub(crate) fn search_engine(&self, identifier: Option<&str>, name: Option<&str>) -> Value {
        let engine = suggest::engine_of_record(identifier, name);
        if self.suggest.borrow_mut().set_engine(engine) {
            self.note(match engine {
                Some(e) => format!("search: the engine macOS names is {} (its suggestions shown as the palette is typed in)", e.name),
                None => "search: macOS names no engine of Safari's (no suggestions; searches go to Google's, Safari's default)".to_string(),
            });
        }
        json!({ "engine": self.engine_json() })
    }

    /// A suggestions request's answer (`Input::SuggestAnswer`): what the window's page is told, the next request.
    pub(crate) fn suggest_answer(&self, window: i64, seq: u64, status: i64, body: &[u8]) -> Value {
        let (shown, next) = self.suggest.borrow_mut().answered(window, seq, status, body);
        let mut out = json!({});
        if let Some((query, items)) = shown {
            out["push"] =
                json!({ "type": "suggestions", "query": query, "items": items, "engine": self.engine_json() });
        }
        if let Some(f) = next {
            out["fetch"] = fetch_json(&f);
        }
        out
    }

    /// Which open items the UI draws as open tabs of the Margin window hosting them (`live`): the items with a page,
    /// Margin's own pages shown, and the one in front (asked for and not shown yet, else the one whose card the window
    /// draws: outside.rs `card_item`, else the one shown), by their ids;
    /// of them each the library keeps as a tab in a space (`kept`, the Mac's snapshot's), numbered then. The window
    /// they're drawn in, and its rows; None: none listed (the snapshot drawn as it is). Each Margin window draws the one
    /// list as its own (`of`: that window, its own item in front, kept on its card while another hosts too: so its row stays
    /// highlighted, its split laid out, ready for when it's in front again); without one, the window hosting.
    pub(crate) fn live_plan(&self, of: Option<i64>, kept: &mut dyn FnMut(&str) -> bool) -> Option<(i64, Vec<LiveRow>)> {
        let carded: Option<i64> = {
            let (outside, minimized, failed) = (self.outside.borrow(), self.minimized.borrow(), self.failed.borrow());
            let all = outside.keys().chain(minimized.keys()).chain(failed.keys());
            all.filter(|w| !self.is_private_window(**w)).min().copied()
        };
        // (Never a private one's: its pages are no rows of the library's.)
        let normal = |w: &i64| !self.is_private_window(*w);
        let (window, mut listed) = self.read(|s| {
            let window = of
                .or(s.hosting_window.filter(normal))
                .or_else(|| s.shown.keys().copied().find(normal))
                .or_else(|| s.requested.keys().copied().find(normal))
                .or(carded)
                .unwrap_or(1);
            let mut listed: BTreeSet<String> = s.open.keys().cloned().collect();
            listed.extend(s.margin_open.iter().cloned());
            (window, listed)
        });
        // (A card is what its window draws: anything shown since takes it off, host.rs `host` and requests.rs `show_in`.)
        let front = self.front_in(window);
        listed.extend(front.iter().cloned());
        if listed.is_empty() {
            return None;
        }
        let beside: Vec<String> =
            self.layout_of(window).map(|l| l.items().map(str::to_string).collect()).unwrap_or_default();
        let mut rows = Vec::new();
        for item in listed {
            if super::private::is_private(&item) || !kept(&item) {
                continue;
            }
            let number = self.number(&item);
            let (audio, muted) = self.read(|s| (s.safari_audio.get(&item).copied(), s.safari_muted.contains(&item)));
            let active = front.as_deref() == Some(item.as_str());
            rows.push(LiveRow {
                visible: !active && beside.contains(&item),
                index: rows.len() as i64,
                number,
                active,
                audible: audio.is_some_and(|a| a.0),
                muted: audio.map_or(muted, |a| a.1),
                item,
            });
        }
        Some((window, rows))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bundle_ids_and_trimming() {
        for (id, ok) in [
            ("com.apple.Notes", true),
            ("a", true),
            ("9-x_y", true),
            ("", false),
            (".a", false),
            ("a b", false),
            ("café", false),
            ("a/b", false),
        ] {
            assert_eq!(is_bundle_id(id), ok, "{id:?}");
        }
        assert!(is_bundle_id(&"a".repeat(255)) && !is_bundle_id(&"a".repeat(256)));
        assert_eq!(trimmed(" \t\n\u{3000}a b\u{2029}\u{85}\u{200b}"), "a b");
        assert_eq!(trimmed("\u{301}a"), "\u{301}a");
    }

    fn q(query: &str) -> String {
        search_url(query, None)
            .replace("https://www.google.com/search?client=safari&rls=en&q=", "")
            .replace("&ie=UTF-8&oe=UTF-8", "")
    }

    // ---- T/session-rules-tests.swift searchUrlTests, T/hosted-tests.swift 1902-1905 ----

    #[test]
    fn a_search_address() {
        assert_eq!(search_url("x", None), GOOGLE.replace("%s", "x"));
        assert!(search_url("a b&c", None).contains("q=a%20b%26c"));
        assert_eq!(q("aZ09-_.!~*'()"), "aZ09-_.!~*'()");
        assert_eq!(
            q(" &=+/?#%:@\"<>[]\\^`{|}$,;"),
            "%20%26%3D%2B%2F%3F%23%25%3A%40%22%3C%3E%5B%5D%5C%5E%60%7B%7C%7D%24%2C%3B"
        );
        assert_eq!(q("\t\n\u{7f}"), "%09%0A%7F");
        assert_eq!(q("café"), "caf%C3%A9");
        assert_eq!(q("e\u{301}"), "e%CC%81");
        assert_eq!(q("١٢"), "%D9%A1%D9%A2");
        assert_eq!(q("😀"), "%F0%9F%98%80");
        assert_eq!(q("%s"), "%25s");
        assert_eq!(q(""), "");
    }

    #[test]
    fn an_engines_template() {
        assert_eq!(
            search_url("a b", Some("https://e.example/?q=%s&again=%s")),
            "https://e.example/?q=a%20b&again=a%20b"
        );
        for t in ["https://e.example/?q=", "http://e.example/?q=%s", "javascript:%s", ""] {
            assert!(search_url("x", Some(t)).starts_with("https://www.google.com/"), "{t:?}");
        }
        assert_eq!(search_url("x", Some("https://duckduckgo.com/?q=%s")), "https://duckduckgo.com/?q=x");
    }

    // ---- what Swift and NSString make of marks beside a template's "%s" and "https://" (probed, macOS 27.2) ----

    #[test]
    fn marks_beside_the_template_as_the_swift() {
        let t = |s: &str| search_url("Q", Some(s));
        assert_eq!(
            t("https://e/?q=%s\u{301}"),
            GOOGLE.replace("%s", "Q"),
            "a mark on its s: not a %s (Swift's characters)"
        );
        assert_eq!(t("https://e/?q=\u{301}%s"), "https://e/?q=\u{301}Q");
        assert_eq!(t("https://\u{301}e/?q=%s"), GOOGLE.replace("%s", "Q"), "a mark on the prefix's last /");
        assert_eq!(t("https://e/?q=\u{600}%s"), GOOGLE.replace("%s", "Q"), "a prepended mark before its %");
        assert_eq!(t("https://e/?q=%s%s\u{301}%s"), "https://e/?q=Q%s\u{301}Q", "NSString's: not the one a mark joins");
        assert_eq!(
            t("https://e/?q=%s\u{200D}x%s"),
            "https://e/?q=Q\u{200D}xQ",
            "a joiner: Swift's character, not NSString's"
        );
        assert_eq!(t("https://e/?q=\r\n%s"), "https://e/?q=\r\nQ");
        assert_eq!(t("https://e/?q=%S"), GOOGLE.replace("%s", "Q"));
    }
}
