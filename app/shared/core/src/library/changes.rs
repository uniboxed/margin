//! A theme's list of changes, and the themes made here (`madeThemes`: session/app_settings.rs `MADE_THEMES`): what was
//! changed of a theme, by asking or by hand, each kept and switched off or on again. What a page may ask of it
//! (`theme.*`: the page's list is app/shared/ui/theme-edit/messages.ts, compared by tests/ask-messages.test.ts) comes
//! through the page's one door (session/ui.rs `ui_request`). Nothing answers yet.

use serde_json::{Map, Value};

/// What a page may ask of the list.
pub const NAMES: [&str; 7] =
    ["theme.changes", "theme.look", "theme.turn", "theme.back", "theme.name", "theme.make", "theme.delete"];

/// One of [`NAMES`], asked by a page (its window's number, when it said one): where it goes, as `ui_request` says it.
pub fn asked(_name: &str, _payload: &Map<String, Value>, _window: Option<i64>) -> Value {
    crate::chat::not_there_yet()
}
