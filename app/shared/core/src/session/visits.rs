//! A page loaded in a tab Margin hosts, for Margin's own history (library/history.rs; docs/ARC-COMMAND-BAR.md Part 3
//! step 7): the copy's `visit` push (background/hosted.ts `tabUpdated`, from the tab changes it already hears: a load
//! done, a same-page address change of a page loaded, a title), `{ itemId, tabId, url, title, load }`. The rules of
//! what's recorded are here and in history.rs; the copy only says what it saw, for its tabs tagged as items in the
//! windows Margin hosts, never a private window's.
//!
//! Recorded only when:
//! - "Keep history" is on (`keepHistory`, on unless set false: Settings › Browsing);
//! - the tab is an item open in Margin for that copy's profile: the item the copy names (its tag; said before its show is
//!   answered: once it is, route.rs `early_visit`), else, for Safari (its tags are lost when the copy starts again), the
//!   item whose tab it is (`hostShow`'s answer); none: the person's own tab, never recorded; for Chrome and Edge, the item the copy names is that copy's when its target is
//!   that browser and profile, even before its show is answered (a page can finish loading first);
//! - for Safari, it's in one of the windows Margin hosts for that profile (its own windows are the person's);
//! - the item is a web item (never an app's, never one of Margin's own pages);
//! - the address is one history.rs records (http/https, no user name: never about:, data:, blob:, file:, an
//!   extension's page).
//!
//! The item's row follows its page too (MacPro, 2026-12-02, as in Arc), history kept or not: the address and title it
//! shows now taken by the library's `updateItem`, the person's own name for it (`customTitle`, a rename) kept over them.
//!
//! What the visit says: its address, title, the item, and the item's space now. A redirect's hops never reach here:
//! the copy says a page once its load is done (`complete`), at the address it ended on. A page that sends itself on
//! with a script or a refresh tag once loaded can't be told from a page the person went to: both are recorded.

use serde_json::{Value, json};

use super::target::Target;
use super::{Core, object, swift_int};
use crate::browsers;
use crate::json::{self, Object};
use crate::library::object::HISTORY_VISIT;

impl Core {
    /// Only completed, non-private loads of a known card or quick window. Keep the
    /// source on the visit so retention, removal and clearing use the same store.
    pub(super) fn auxiliary_visit(&self, msg: &Object, surface: &str, space: Option<&str>) {
        if json::flag(msg.get("loaded")) != Some(true)
            || self.ports.settings().get("keepHistory").and_then(Value::as_bool) == Some(false)
        {
            return;
        }
        let Some(url) = json::string(msg.get("url")) else { return };
        if crate::library::history::address(url).is_none() {
            return;
        }
        self.perform(
            HISTORY_VISIT,
            object(json!({
                "url": url, "title": json::string(msg.get("title")).unwrap_or(""),
                "surface": surface, "space": space, "load": true,
            })),
        );
    }

    /// A copy's `visit` push (route.rs `copy_message`, any browser).
    pub(crate) fn visit(&self, browser: &str, profile: &str, window: Option<i64>, msg: &Object) {
        let of_profile = |item: &str| self.open_item(item).is_some_and(|o| o.profile.as_deref() == Some(profile));
        // (Chrome's and Edge's: the item the copy names, its own window's, may be a show not answered yet, its page
        // loaded first: that copy's item all the same when it's that browser's and profile's, the one it names or, naming
        // none, the one it opens in.)
        let its_own = |item: &str| {
            let Some(Target::Web { browser: b, profile: named }) = self.target_of(item) else { return false };
            !browsers::tabbed(browser)
                && b == browser
                && self.browser_profile_now(item, browser, named).as_deref() == Some(profile)
        };
        let tab = swift_int(msg.get("tabId"));
        let mut item = json::string(msg.get("itemId")).filter(|i| of_profile(i) || its_own(i)).map(str::to_string);
        if item.is_none()
            && browsers::tabbed(browser)
            && let Some(tab) = tab
        {
            let tabs: Vec<String> =
                self.read(|s| s.safari_tabs.iter().filter(|(_, t)| **t == tab).map(|(i, _)| i.clone()).collect());
            item = tabs.into_iter().find(|i| of_profile(i));
        }
        let Some(item) = item else {
            if browsers::tabbed(browser) {
                self.early_visit(browser, profile, window, msg);
            }
            return;
        };
        if browsers::tabbed(browser) {
            let hosted = self.read(|s| s.safari_windows.iter().any(|((p, _), id)| p == profile && Some(*id) == window));
            if !hosted {
                return;
            }
        }
        if !matches!(self.target_of(&item), Some(Target::Web { .. })) {
            return;
        }
        let url = json::string(msg.get("url")).unwrap_or("");
        if self.made_pages.borrow().contains(&item) && url.is_empty() {
            let title = json::string(msg.get("title")).unwrap_or("");
            if !title.is_empty() {
                self.perform("updateItem", object(json!({ "tabId": item, "title": title })));
            }
            return;
        }
        if crate::library::history::address(url).is_none() {
            return;
        }
        self.made_pages.borrow_mut().remove(&item); // (gone on to a page at an address: one like any other)
        if let Some(kind) = json::string(msg.get("activity")) {
            // (A download link pressed: said to the window its page is in, for the platform's downloads.)
            if kind == "download"
                && let Some(w) = self.ports.window(self.read(|s| s.hosting_window))
            {
                self.ports.push(w, r#"{"type":"downloadAsked"}"#);
            }
            if self.ports.settings().get("keepHistory").and_then(Value::as_bool) != Some(false) {
                self.perform(HISTORY_VISIT, object(json!({"item":item,"url":url,"activity":kind})));
            }
            return;
        }
        // (Its row follows its page, as in Arc: the address and title it shows now (the library's `updateItem`, its
        // rule); the person's own name for it, a rename (`customTitle`), kept over them. History kept or not.)
        let mut page = json!({ "tabId": item, "url": url });
        if let Some(title) = json::string(msg.get("title")).filter(|t| !t.is_empty()) {
            page["title"] = json!(title);
        }
        self.perform("updateItem", object(page));
        if self.ports.settings().get("keepHistory").and_then(Value::as_bool) == Some(false) {
            return;
        }
        let payload = json!({
            "url": url,
            "title": json::string(msg.get("title")).unwrap_or(""),
            "item": item,
            "space": self.space_of_item(&item),
            "load": json::flag(msg.get("load")) == Some(true),
        });
        self.perform(HISTORY_VISIT, object(payload));
    }
}
