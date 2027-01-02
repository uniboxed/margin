//! Whether the toolbar (the address, Back, Forward, Reload over the page) is shown in a theme: the page's rule
//! (app/shared/ui/toolbar-shown.ts), here for what Ask says of it and changes. The page alone draws it.
//!
//! The choice is the theme's own (its settings' [`KEY`]). None: as the theme starts, shown where its window has a bar of
//! its own for them (the build's table says which: library/fields.rs `own_toolbar`), else hidden.

use serde_json::{Value, json};

use super::Library;
use super::fields;
use crate::session::app_settings::{SETTINGS, THEME_SETTINGS};

/// Where a theme's choice is kept, beside its options.
pub const KEY: &str = "marginToolbar";
/// The setting Ask and Settings call it by. (Until 2026-12-30 one switch for every theme: still what a theme with no choice
/// of its own goes by.)
pub const SETTING: &str = "pageToolbar";

/// What shows or hides it; none: as the theme starts.
pub fn choice(shown: Option<bool>) -> Value {
    shown.map_or(Value::Null, |on| if on { "shown" } else { "hidden" }.into())
}

impl Library {
    /// The choice kept for `theme`, as [`choice`] writes it.
    pub fn toolbar_choice(&self, theme: &str) -> Value {
        let kept = self.live(THEME_SETTINGS).get(theme).and_then(|t| t.get(KEY)).cloned();
        kept.filter(|v| matches!(v.as_str(), Some("shown" | "hidden"))).unwrap_or(Value::Null)
    }

    /// As `theme` starts, with no choice of its own.
    pub fn toolbar_starts(&self, theme: &str) -> bool {
        let every = self.live(SETTINGS).get(SETTING) == Some(&json!(true));
        let of = self.live(THEME_SETTINGS);
        every || fields::now().is_some_and(|t| t.own_toolbar(&self.base_of(theme), of.get(theme)))
    }

    pub fn toolbar_shown(&self, theme: &str) -> bool {
        self.toolbar_choice(theme).as_str().map_or_else(|| self.toolbar_starts(theme), |c| c == "shown")
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::library::changes::tests::World;
    use crate::session::app_settings::perform;

    #[test]
    fn a_theme_starts_with_its_own_toolbar_shown_and_keeps_what_was_chosen_in_it() {
        let w = World::new();
        let set = |kind: &str, payload: Value| perform(&w.lib, kind, &payload, w.now.get());
        let shown = || ["arcadia", "luna", "dos"].map(|t| w.lib.toolbar_shown(t));
        assert_eq!(shown(), [false, true, false], "as each was drawn");
        set("updateThemeSettings", json!({ "themeId": "luna", "patch": { KEY: choice(Some(false)) } }));
        set("updateThemeSettings", json!({ "themeId": "arcadia", "patch": { KEY: choice(Some(true)) } }));
        assert_eq!(shown(), [true, false, false], "each its own");
        // The one switch there was for every theme: for those with no choice of their own.
        set("updateSettings", json!({ "patch": { SETTING: true } }));
        assert_eq!(shown(), [true, false, true]);
        set("updateThemeSettings", json!({ "themeId": "luna", "patch": { KEY: choice(None) } }));
        assert_eq!((w.lib.toolbar_choice("luna"), w.lib.toolbar_shown("luna")), (Value::Null, true));
        // Undo on a card: not over what's been chosen since.
        let undo = json!({ "themeId": "arcadia", "patch": { KEY: null }, "after": { KEY: "hidden" } });
        assert!(!set("updateThemeSettings", undo) && w.lib.toolbar_choice("arcadia") == "shown");
        let undo = json!({ "themeId": "arcadia", "patch": { KEY: null }, "after": { KEY: "shown" } });
        assert!(set("updateThemeSettings", undo) && w.lib.toolbar_choice("arcadia").is_null());
    }

    #[test]
    fn a_made_theme_has_one_of_its_own_in_a_framed_window() {
        let w = World::new();
        let theme = |window: &str| {
            let values = json!({ "window": window });
            let made = w.ask(
                "theme.make",
                json!({ "name": "Mine", "base": "blank", "values": values, "wish": "one", "by": "asked" }),
            );
            made["theme"].as_str().unwrap().to_owned()
        };
        assert!(w.lib.toolbar_shown(&theme("frame")));
        assert!(!w.lib.toolbar_shown(&theme("dock")));
    }
}
