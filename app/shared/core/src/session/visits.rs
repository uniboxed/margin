//! A page loaded in a tab Margin hosts, for Margin's own history (library/history.rs; docs/ARC-COMMAND-BAR.md Part 3
//! step 7): the copy's `visit` push (background/hosted.ts `tabUpdated`, from the tab changes it already hears: a load
//! done, a same-page address change of a page loaded, a title), `{ itemId, tabId, url, title, load }`. The rules of
//! what's recorded are here and in history.rs; the copy only says what it saw, for its tabs tagged as items in the
//! windows Margin hosts, never a private window's.
//!
//! Recorded only when:
//! - "Keep history" is on (`keepHistory`, on unless set false: Settings › Browsing);
//! - the tab is an item open in Margin for that copy's profile: the item the copy names (its tag), else, for Safari
//!   (its tags are lost when the copy starts again), the item whose tab it is (`hostShow`'s answer); none: the
//!   person's own tab, never recorded;
//! - for Safari, it's in one of the windows Margin hosts for that profile (its own windows are the person's);
//! - the item is a web item (never an app's, never one of Margin's own pages);
//! - the address is one history.rs records (http/https, no user name: never about:, data:, blob:, file:, an
//!   extension's page).
//!
//! What the visit says: its address, title, the item, and the item's space now. A redirect's hops never reach here:
//! the copy says a page once its load is done (`complete`), at the address it ended on. A page that sends itself on
//! with a script or a refresh tag once loaded can't be told from a page the person went to: both are recorded.

use serde_json::{Value, json};

use super::target::Target;
use super::{Core, object, swift_int};
use crate::json::{self, Object};
use crate::library::object::HISTORY_VISIT;

impl Core {
    /// A copy's `visit` push (route.rs `copy_message`, any browser).
    pub(crate) fn visit(&self, browser: &str, profile: &str, window: Option<i64>, msg: &Object) {
        if self.ports.settings().get("keepHistory").and_then(Value::as_bool) == Some(false) {
            return;
        }
        let of_profile = |item: &str| self.open_item(item).is_some_and(|o| o.profile.as_deref() == Some(profile));
        let tab = swift_int(msg.get("tabId"));
        let mut item = json::string(msg.get("itemId")).filter(|i| of_profile(i)).map(str::to_string);
        if item.is_none()
            && browser == "safari"
            && let Some(tab) = tab
        {
            let tabs: Vec<String> =
                self.read(|s| s.safari_tabs.iter().filter(|(_, t)| **t == tab).map(|(i, _)| i.clone()).collect());
            item = tabs.into_iter().find(|i| of_profile(i));
        }
        let Some(item) = item else { return };
        if browser == "safari" {
            let hosted = self.read(|s| s.safari_windows.iter().any(|((p, _), id)| p == profile && Some(*id) == window));
            if !hosted {
                return;
            }
        }
        if !matches!(self.target_of(&item), Some(Target::Web { .. })) {
            return;
        }
        let url = json::string(msg.get("url")).unwrap_or("");
        if crate::library::history::address(url).is_none() {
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
