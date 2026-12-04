//! Links from other apps (docs/LINK-ROUTING.md; Tirth's "air traffic control", 2026-11-30): with Margin the Mac's
//! default browser, every link clicked in another app reaches Margin, and its Link Rules (the library's `airTraffic`)
//! decide where it lands, as for a new tab opened in Margin.
//!
//! - `open_link`: an `http`/`https` address only; a new item in the front Margin window, the library's `newTab` (which
//!   puts it in the space of the rule it matches, else the window's own: where it was opened from), shown there. A rule
//!   that moved it to another space says so: the `link-routed` notice (the space's name, the rule's pattern), whose
//!   Open Here Instead is `link_here`.
//! - With no Margin window yet (a link that started Margin, or one handed over before its window is made), the link is
//!   kept, at most `LINKS_WAITING_MAX`, and opened once a window opens (`release_links`): one copy of that rule for
//!   every platform, which only hands addresses over.
//! - `link_here`: that item moved to the space it was opened from and shown there; nothing once it's gone.
//! - `ask_default_browser`: Margin asks once whether it should be the default browser (the `default-browser` notice),
//!   once its start is over (`preparation_over`), while the platform says it isn't (the `defaultBrowser` setting, read
//!   from the OS) and it was never asked (`defaultBrowserAsked`, a setting the notice's answer keeps), once a start.
//!
//! The platform hands the addresses over (the Mac: AppDelegate `application(_:open:)`), reads and sets macOS's default
//! browser and keeps the settings; nothing of these rules is its own.

use serde_json::{Value, json};

use super::{Core, object};
use crate::json;

/// The longest address taken from another app.
pub const LINK_MAX: usize = 8 * 1024;
/// The most links kept while there's no Margin window (a link that started Margin, links before its window is made);
/// more are refused, said.
pub const LINKS_WAITING_MAX: usize = 20;

/// An address another app handed over, as Margin opens it: trimmed, `http` or `https` (as the browsers parse it), at
/// most `LINK_MAX`; else none (refused: a `file:`, `javascript:` or anything else is never opened from outside).
pub fn link_address(raw: &str) -> Option<String> {
    let url = raw.trim();
    if url.is_empty() || url.len() > LINK_MAX {
        return None;
    }
    let parts = crate::library::js::rules_url(url)?;
    (parts.protocol == "http:" || parts.protocol == "https:").then(|| url.to_string())
}

/// Whether to ask now if Margin should be the default browser: only while the platform says it isn't one (`None`: a
/// platform that doesn't say, never asked), never again once asked (whatever the answer), and once a start at most.
pub fn should_ask_default_browser(is_default: Option<bool>, asked: bool, asked_this_start: bool) -> bool {
    is_default == Some(false) && !asked && !asked_this_start
}

/// The link a rule moved to another space, the `link-routed` notice is about: its window, its item, the space it was
/// opened from.
#[derive(Clone, Debug, PartialEq)]
pub(crate) struct Routed {
    pub window: i64,
    pub item: String,
    pub from: String,
}

impl Core {
    /// A link another app handed over, opened in a Margin window (None: the front one).
    pub(crate) fn open_link(&self, raw: &str, window: Option<i64>) {
        let Some(url) = link_address(raw) else {
            return self.note(format!("link: refused (not an http(s) address, {} characters)", raw.chars().count()));
        };
        let Some(w) = self.ports.window(window) else { return self.keep_link(url) };
        let here = self.space_of_window(w);
        let route = self.perform("routeUrl", object(json!({ "url": url })));
        let rule = route.ok.then_some(&route.result).and_then(Value::as_object).and_then(|r| {
            Some((
                json::string(r.get("spaceId"))?.to_string(),
                json::string(r.get("pattern")).unwrap_or("").to_string(),
            ))
        });
        let out = self.perform("newTab", object(json!({ "windowId": w, "url": url })));
        let item = if out.ok { out.result.get("tabId").and_then(Value::as_str).map(str::to_string) } else { None };
        let Some(item) = item else {
            return self.note(format!("link: no item made ({})", out.error.as_deref().unwrap_or("?")));
        };
        let moved = match (&rule, &here) {
            (Some((space, _)), Some(here)) => space != here,
            _ => false,
        };
        if !moved {
            self.note(format!("link: {item} opened in Margin's window {w}, in the space it was opened from"));
            return;
        }
        let (space, pattern) = rule.unwrap_or_default();
        let from = here.unwrap_or_default();
        let name = self.space_name(&space);
        self.note(format!(
            "link: {item} opened in {space} (its rule {pattern}), not in {from}: said, with Open Here Instead"
        ));
        self.link_routed.replace(Some(Routed { window: w, item, from }));
        let note = json!({ "type": "hostNote", "kind": "link-routed", "space": name, "rule": pattern });
        self.ports.push(w, &note.to_string());
    }

    /// A link with no Margin window to open in: kept until one is opened (`release_links`), at most
    /// `LINKS_WAITING_MAX`.
    fn keep_link(&self, url: String) {
        let mut waiting = self.links_waiting.borrow_mut();
        if waiting.len() >= LINKS_WAITING_MAX {
            drop(waiting);
            return self.note(format!("link: no Margin window, {LINKS_WAITING_MAX} links kept already: refused"));
        }
        waiting.push(url);
        let n = waiting.len();
        drop(waiting);
        self.note(format!("link: no Margin window yet: kept until one is opened ({n} kept)"));
    }

    /// A Margin window opened: the links kept meanwhile opened in it, in the order they came.
    pub(crate) fn release_links(&self, window: i64) {
        let links = std::mem::take(&mut *self.links_waiting.borrow_mut());
        if links.is_empty() {
            return;
        }
        self.note(format!("link: Margin's window {window} opened: {} link(s) kept until now opened", links.len()));
        for url in links {
            self.open_link(&url, Some(window));
        }
    }

    /// The `link-routed` notice's Open Here Instead: its item moved to the space it was opened from and shown there.
    pub(crate) fn link_here(&self) {
        let Some(r) = self.link_routed.take() else {
            return self.note("link: Open Here Instead: no link to move".into());
        };
        if self.library.item("tabs", &r.item).is_none() {
            return self.note(format!("link: Open Here Instead: {} is gone", r.item));
        }
        let moved = self.perform("moveTabToSpace", object(json!({ "tabId": r.item, "spaceId": r.from })));
        if !moved.ok {
            return self.note(format!("link: {} not moved ({})", r.item, moved.error.as_deref().unwrap_or("?")));
        }
        self.perform("activateTab", object(json!({ "windowId": r.window, "tabId": r.item })));
        self.note(format!("link: {} moved to {} and shown there (Open Here Instead)", r.item, r.from));
    }

    /// Asked once whether Margin should be the default browser (the settings say whether it is, and whether it was
    /// asked): the `default-browser` notice in a Margin window (None: the front one).
    pub(crate) fn ask_default_browser(&self, window: Option<i64>) {
        let settings = self.ports.settings();
        let is_default = settings.get("defaultBrowser").and_then(Value::as_bool);
        let asked = settings.get("defaultBrowserAsked").and_then(Value::as_bool) == Some(true);
        if !should_ask_default_browser(is_default, asked, self.browser_asked.get()) {
            return;
        }
        let Some(w) = self.ports.window(window) else { return };
        self.browser_asked.set(true);
        self.note("link: asked whether Margin should open links from other apps (the default browser)".into());
        self.ports.push(w, &json!({ "type": "hostNote", "kind": "default-browser" }).to_string());
    }

    /// A space's name (its id when it has none).
    fn space_name(&self, space: &str) -> String {
        self.spaces()
            .into_iter()
            .find(|(id, _)| id == space)
            .and_then(|(_, v)| json::string(v.get("name")).filter(|n| !n.is_empty()).map(str::to_string))
            .unwrap_or_else(|| space.to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_http_and_https_addresses_are_opened_from_another_app() {
        assert_eq!(link_address("  https://github.com/x  ").as_deref(), Some("https://github.com/x"));
        assert_eq!(link_address("http://a.example/").as_deref(), Some("http://a.example/"));
        for refused in
            ["file:///etc/hosts", "javascript:alert(1)", "mailto:a@b.c", "ftp://a.example/", "", "   ", "not a url"]
        {
            assert_eq!(link_address(refused), None, "{refused}");
        }
        assert_eq!(link_address(&format!("https://a.example/{}", "x".repeat(LINK_MAX))), None, "too long");
    }

    #[test]
    fn margin_asks_to_be_the_default_browser_once_and_only_while_it_isnt() {
        assert!(should_ask_default_browser(Some(false), false, false));
        assert!(!should_ask_default_browser(Some(true), false, false), "already the default");
        assert!(!should_ask_default_browser(None, false, false), "a platform that doesn't say");
        assert!(!should_ask_default_browser(Some(false), true, false), "asked before, whatever was answered");
        assert!(!should_ask_default_browser(Some(false), false, true), "once a start");
    }
}
