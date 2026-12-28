//! The pages a Margin that ended without its quit left open, taken back by the platform with the windows they're in (the
//! Mac's HostEngine `takesBack`, from its crash record). This session is a new one: it's told whose each window is, as
//! their copies number them, and which items are open in it, as if it had made them. So a pick shows the page as it was
//! left, nothing loaded again, and a row's close closes its tab. The copies may have started again meanwhile: their
//! windows are found again as after any restart of theirs (relearn.rs, once they link).

use serde_json::Value;

use super::state::{Field, OpenItem, role_named};
use super::{Core, swift_int};
use crate::hosted_browser::Role;
use crate::json;

/// One window taken back.
#[derive(Clone, Debug, PartialEq)]
pub struct Page {
    /// The engine's id of it.
    pub host: String,
    pub profile: Option<String>,
    /// The item whose own window it is (a browser with a window per item), else its profile's in `role`.
    pub item: Option<String>,
    pub role: Role,
    /// Its copy's id of it.
    pub window: i64,
    /// The items open in it.
    pub items: Vec<String>,
}

impl Page {
    pub(super) fn read(v: &Value) -> Option<Page> {
        let text = |k: &str| json::string(v.get(k)).filter(|s| !s.is_empty()).map(str::to_string);
        Some(Page {
            host: text("host")?,
            profile: text("profile"),
            item: text("item"),
            role: role_named(json::string(v.get("role"))?)?,
            window: swift_int(v.get("windowId"))?,
            items: json::array(v.get("items"))?.iter().filter_map(Value::as_str).map(str::to_string).collect(),
        })
    }
}

impl Core {
    pub(super) fn came_back(&self, pages: Vec<Page>) {
        for page in pages {
            let p = self.resolve(page.profile.as_deref());
            // (An item closed on another Mac meanwhile has no row to pick it by: its page goes when its browser quits.)
            let there = |item: &String| self.library.item("tabs", item).is_some();
            self.edit(Field::SafariWindows, |s| match &page.item {
                Some(item) => {
                    s.item_windows.insert(item.clone(), (p.clone(), page.window));
                    s.item_used.retain(|i| i != item);
                    s.item_used.push(item.clone());
                }
                None => {
                    s.safari_windows.insert((p.clone(), page.role), page.window);
                }
            });
            self.edit(Field::Made, |s| s.made.insert(page.window));
            let open: Vec<&String> = page.items.iter().filter(|i| there(i)).collect();
            for item in &open {
                self.set_open(item, Some(OpenItem { host: page.host.clone(), profile: Some(p.clone()) }));
            }
            self.note(format!(
                "window {} of the last Margin's taken back, {} item(s) open in it",
                page.window,
                open.len()
            ));
        }
        self.ports.changed();
    }
}
