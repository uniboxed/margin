//! Margin's page-feature settings told to the browsers' copies (the TS copy's retirement, step e, with MacPro,
//! 2026-12-02): what a copy's own page features read (its content scripts: the trackpad's gestures, a page's
//! full-screen-only rule, auto-preview from pins; its sleep page's never-sleep list) comes from Margin's own settings,
//! told as the theme is, never from the copy's own data set (whose sync goes). Told to a copy at its link, and to every
//! copy linked when they change; the copy keeps them in its own settings (extension background/handlers.ts
//! `pageSettings`), where its pages already read them.

use serde_json::{Map, Value};

use super::{Command, Core, object};
use crate::browsers;

/// The settings a copy's pages read (extension/content/trackpad.ts, core.ts, peek.ts; sleep's never-sleep list; the
/// note about Safari's new tabs, engines/webkit/safari/newtab-hint.ts).
pub const PAGE_SETTINGS: [&str; 7] = [
    "blockGestures",
    "pullToRefresh",
    "swipeNavigation",
    "autoPeekPins",
    "neverSleepSites",
    "siteBoosts",
    "newTabHint",
];

/// The page-feature settings of Margin's (`settings`: the drawn ones), only those it has.
pub fn page_settings(settings: &Value) -> Value {
    let picked: Map<String, Value> =
        PAGE_SETTINGS.iter().filter_map(|k| settings.get(*k).map(|v| ((*k).to_string(), v.clone()))).collect();
    Value::Object(picked)
}

impl Core {
    /// A copy linked: Margin's page-feature settings told to it.
    pub(crate) fn page_settings_to(&self, profile: &str) {
        let now = page_settings(&self.ports.settings());
        *self.page_settings.borrow_mut() = Some(now.clone());
        self.tell_page_settings(profile, now);
    }

    /// Margin's settings changed: its page-feature ones told to every copy linked, when they changed.
    pub(crate) fn page_settings_changed(&self) {
        let now = page_settings(&self.ports.settings());
        if self.page_settings.borrow().as_ref() == Some(&now) {
            return;
        }
        *self.page_settings.borrow_mut() = Some(now.clone());
        let mut profiles: Vec<String> = browsers::ALL.iter().flat_map(|b| self.ports.profiles(b.id)).collect();
        profiles.sort();
        profiles.dedup();
        for p in profiles {
            self.tell_page_settings(&p, now.clone());
        }
    }

    /// One copy told (its answer not waited for: a copy that missed it is told again at its next link).
    fn tell_page_settings(&self, profile: &str, settings: Value) {
        let Some(c) = self.rc() else { return };
        let profile = profile.to_string();
        self.exec.spawn_now(async move {
            let command = Command::Ask { profile, kind: "pageSettings".into(), payload: object(settings) };
            let _ = c.exec.command(command).await;
        });
    }
}
